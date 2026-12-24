import "server-only";

import { z } from "zod";
import { callOpenRouter, getOcrModel, getRoastModel } from "./ai";
import {
  getPersonaExplicitVoiceStyle,
  getPersonaVoiceOnly,
} from "./personas-server";
import { getPersonaMetaById } from "./personas";
import {
  getRecentRoastAngles,
  recordRecentRoastAngleInBackground,
} from "./roast-angle-cache";
import {
  type BannedCheckOptions,
  buildRoastUserPrompt,
  CLAPBACK_CLICHE_BAN_EN,
  CLAPBACK_CLICHE_BAN_ES,
  CLICHE_BAN_LIST_EN,
  CLICHE_BAN_LIST_ES,
  computeReceiptFacts,
  containsBannedClapBackCliche,
  containsBannedCliche,
  formatUserAmmoBlock,
  HARD_GROUNDING_RULE_EN,
  HARD_GROUNDING_RULE_ES,
  parseRoastJsonResponse,
  pickRandomClapBackAngle,
  pickRandomTargetFocus,
  ROAST_GENERATION_SAMPLING,
  sampleSlangForPersona,
  USER_AMMO_GUARDRAIL_EN,
  USER_AMMO_GUARDRAIL_ES,
} from "./roast-variety";
import {
  expandLineItems,
  type ExpandedLineItem,
  type SplitMode,
} from "./split-math";

export class UnableToCaptureReceiptError extends Error {
  constructor(message = "Unable to confidently capture receipt items") {
    super(message);
    this.name = "UnableToCaptureReceiptError";
  }
}

export interface ScannedReceiptData {
  restaurantName: string;
  items: ExpandedLineItem[];
  subtotalCents: number;
  taxCents: number;
  surchargeCents: number;
  discountCents: number;
  hasAutoGratuity: boolean;
  cuisine: string;
  hasAlcohol: boolean;
  ticketSize: "small" | "medium" | "large";
  printedTime: string | null;
  serverName: string | null;
}

function stripJsonMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fencedMatch?.[1]) {
    return fencedMatch[1].trim();
  }
  return trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function parseOcrJson(rawText: string): unknown {
  try {
    return JSON.parse(rawText);
  } catch {
    return JSON.parse(stripJsonMarkdownFences(rawText));
  }
}

const optionalNonEmptyString = z.preprocess(
  (v) => (typeof v === "string" && v.trim().length > 0 ? v.trim() : null),
  z.string().nullable()
);

const ReceiptOcrItemSchema = z.object({
  name: z.preprocess(
    (v) => (typeof v === "string" ? v.trim() : ""),
    z.string().min(1)
  ),
  qty: z.preprocess(
    (v) => (typeof v === "number" && Number.isFinite(v) ? Math.max(1, Math.round(v)) : 1),
    z.number().int().min(1)
  ),
  total_price_cents: z.preprocess(
    (v) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : NaN),
    z.number().int()
  ),
});

const ReceiptOcrSchema = z.object({
  restaurant_name: z.preprocess(
    (v) => (typeof v === "string" && v.trim().length > 0 ? v.trim() : "Restaurant Tab"),
    z.string().min(1)
  ),
  items: z.preprocess(
    (v) => (Array.isArray(v) ? v : []),
    z.array(ReceiptOcrItemSchema)
  ),
  tax_cents: z.preprocess(
    (v) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0),
    z.number().int().min(0)
  ),
  surcharge_cents: z.preprocess(
    (v) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0),
    z.number().int().min(0)
  ),
  discount_cents: z.preprocess(
    (v) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0),
    z.number().int().min(0)
  ),
  has_auto_gratuity: z.preprocess((v) => Boolean(v), z.boolean()),
  cuisine: z.preprocess(
    (v) => (typeof v === "string" && v.trim().length > 0 ? v.trim() : "Dining"),
    z.string().min(1)
  ),
  has_alcohol: z.preprocess((v) => Boolean(v), z.boolean()),
  ticket_size: z
    .enum(["small", "medium", "large"])
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
  printed_time: optionalNonEmptyString.optional(),
  server_name: optionalNonEmptyString.optional(),
});

export async function scanReceiptImage(
  imageBuffer: Buffer,
  mimeType: string
): Promise<ScannedReceiptData> {
  const base64Image = imageBuffer.toString("base64");
  const dataUrl = `data:${mimeType};base64,${base64Image}`;

  const completion = await callOpenRouter({
    model: getOcrModel(),
    response_format: { type: "json_object" },
    temperature: 0.1,
    messages: [
      {
        role: "system",
        content:
          "You are a precision restaurant receipt OCR parser. Return valid JSON only matching the requested schema.",
      },
      {
        role: "user",
        content: [
          {
            type: "image_url",
            image_url: { url: dataUrl },
          },
          {
            type: "text",
            text: `Extract all line items and totals from this restaurant receipt into a JSON object with this exact shape:
{
  "restaurant_name": string,
  "items": [{ "name": string, "qty": integer, "total_price_cents": integer }],
  "tax_cents": integer,
  "surcharge_cents": integer,
  "discount_cents": integer,
  "has_auto_gratuity": boolean,
  "cuisine": string,
  "has_alcohol": boolean,
  "ticket_size": "small" | "medium" | "large",
  "printed_time": string | null,
  "server_name": string | null
}

Rules:
1. Convert all dollar amounts to integer cents (e.g. $14.50 -> 1450).
2. For each ordered food/drink item, set "qty" to the integer quantity and "total_price_cents" to the line's total price in cents. Preserve negative discount lines inside "items" OR sum their positive magnitude into "discount_cents" (do not double-count).
3. Separate mandatory fees (Kitchen Fee, Service Charge, Health Mandate, Auto-Gratuity if mandatory) into "surcharge_cents" and set "has_auto_gratuity" to true if auto-gratuity / mandatory service tip is present.
4. Put any negative discount, promo, or happy hour credit as a positive integer in "discount_cents".
5. Set "cuisine" to a short 1-2 word category (e.g. "Mexican", "Steakhouse", "Sushi", "Italian", "American", "Bar").
6. Set "has_alcohol" to true if any beer, wine, cocktail, or spirits appear.
7. Set "ticket_size" to "small" (<$50), "medium" ($50-$150), or "large" (>$150).
8. Set "printed_time" to the time printed on the receipt (e.g. "11:42 PM") or null if not visible.
9. Set "server_name" to the server/cashier first name printed on the receipt or null if not visible.`,
          },
        ],
      },
    ],
  });

  const rawText = completion.choices[0]?.message?.content;
  if (!rawText) {
    throw new UnableToCaptureReceiptError("OpenRouter OCR returned an empty response");
  }

  const parsedResult = ReceiptOcrSchema.safeParse(parseOcrJson(rawText));
  if (!parsedResult.success) {
    console.error("[receipt-ocr] OCR JSON failed schema validation:", parsedResult.error.flatten());
    throw new UnableToCaptureReceiptError("OCR output did not match expected receipt schema");
  }
  const parsed = parsedResult.data;

  // Separate any negative discount lines if the model kept them in `items`
  const positiveRawItems = parsed.items.filter((i) => i.total_price_cents >= 0);
  const negativeLineDiscountsCents = parsed.items
    .filter((i) => i.total_price_cents < 0)
    .reduce((sum, i) => sum + Math.abs(i.total_price_cents), 0);

  // TypeScript validates & expands qty > 1 into individual claimable rows
  const expandedItems = expandLineItems(
    positiveRawItems.map((item) => ({
      name: item.name,
      qty: item.qty,
      totalPriceCents: item.total_price_cents,
    }))
  );

  // TypeScript computes the authoritative subtotal from the expanded line items
  const subtotalCents = expandedItems.reduce(
    (sum, item) => sum + item.priceCents,
    0
  );

  if (expandedItems.length === 0 || subtotalCents <= 0) {
    throw new UnableToCaptureReceiptError();
  }

  const discountCents = Math.max(
    parsed.discount_cents,
    negativeLineDiscountsCents
  );

  const ticketSize =
    parsed.ticket_size ??
    (subtotalCents < 5000
      ? "small"
      : subtotalCents <= 15000
        ? "medium"
        : "large");

  return {
    restaurantName: parsed.restaurant_name.trim(),
    items: expandedItems,
    subtotalCents,
    taxCents: parsed.tax_cents,
    surchargeCents: parsed.surcharge_cents,
    discountCents,
    hasAutoGratuity: parsed.has_auto_gratuity,
    cuisine: parsed.cuisine.trim(),
    hasAlcohol: parsed.has_alcohol,
    ticketSize,
    printedTime: parsed.printed_time?.trim() || null,
    serverName: parsed.server_name?.trim() || null,
  };
}

export type RoastMode = "mild" | "spicy" | "ruthless" | "unhinged" | "after_dark";

export interface ElevenLabsVoiceSettings {
  stability: number;
  similarity_boost: number;
  style: number;
  use_speaker_boost: boolean;
  speed?: number;
}

export function resolveRoastMode(
  smackLevel: number,
  explicitMode = false
): RoastMode {
  if (explicitMode) return "after_dark";
  if (smackLevel === 1) return "mild";
  if (smackLevel === 3) return "ruthless";
  if (smackLevel === 4) return "unhinged";
  return "spicy";
}

export function getRoastTemperature(
  smackLevel: number,
  explicitMode = false
): number {
  const boost = explicitMode ? 0.03 : 0;
  if (smackLevel === 4) return 0.95;
  if (smackLevel === 3) return Math.min(0.95, 0.8 + boost);
  if (smackLevel === 1) return Math.min(0.95, 0.82 + boost);
  return Math.min(0.95, 0.9 + boost);
}

export function getElevenLabsVoiceSettings(
  smackLevel: number,
  explicitMode = false
): ElevenLabsVoiceSettings | null {
  if (smackLevel === 4) {
    return {
      stability: 0.4,
      similarity_boost: 0.75,
      style: 0.55,
      use_speaker_boost: true,
      speed: 0.93,
    };
  }
  if (smackLevel === 3) {
    return {
      stability: explicitMode ? 0.45 : 0.48,
      similarity_boost: 0.75,
      style: explicitMode ? 0.48 : 0.42,
      use_speaker_boost: true,
      speed: 0.92,
    };
  }
  if (smackLevel === 2 && explicitMode) {
    return {
      stability: 0.45,
      similarity_boost: 0.75,
      style: 0.48,
      use_speaker_boost: true,
      speed: 0.93,
    };
  }
  return null;
}

export const GLOBAL_ANTI_TAME_RULE = `GLOBAL ANTI-TAME RULE (ALL MODES):
- Never use generic filler ("Oh snap!", "Watch out!", "Looks like someone...", "Big spender alert!").
- Attack the SPECIFIC receipt data (exact item name, dollar amount, tip %, or payment delay).
- Write for spoken comedy: short, punchy sentences under 28 words. NEVER use em-dashes; use commas, periods, question-exclamation combos (?!), ellipses (...), and short fragments to force comedic beats in TTS audio. Isolate direct diner callouts with a period or ellipsis (e.g., "Dave... you left $2?") so the voice pauses before the punchline. End on the hardest word.`;

export const GLOBAL_ANTI_TAME_RULE_ES = `REGLA GLOBAL ANTI-SUAVE (TODOS LOS MODOS - ES):
- Nunca uses frases genéricas ni de relleno ("¡Uy, cuidado!", "¡Qué fuerte!", "Parece que alguien...", "¡Alerta de derroche!").
- Ataca los datos EXACTOS del recibo (nombre del platillo, monto, porcentaje de propina o tiempo sin pagar).
- Escribe para comedia hablada: frases cortas y directas de menos de 28 palabras. NUNCA uses guiones largos; usa comas, puntos, signos de exclamación/pregunta (¿¡...!?), puntos suspensivos (...) y remata con la palabra más dura. Separa los llamados directos por nombre con punto o puntos suspensivos (ej. "Diego... ¿dejaste $2?") para marcar la pausa antes del remate.`;

export function getGlobalAntiTameRule(locale: "en" | "es" = "en"): string {
  return locale === "es" ? GLOBAL_ANTI_TAME_RULE_ES : GLOBAL_ANTI_TAME_RULE;
}

const SMACK_LEVEL_TONES: Record<number, string> = {
  1: "Level 1, Mild (Playful Observational, Sinbad energy): Keep it warm, PG-rated, and affectionate: gentle eyebrow-raise teasing safe for coworkers or a first date. Do NOT be harsh or cynical.",
  2: "Level 2, Spicy (High-Energy Teasing, Kevin Hart / Wanda Sykes energy): Sharp, animated group-chat energy. Call out the obvious elephant at the table with playful disbelief.",
  3: `MODE: RUTHLESS
- Vibe: Cold, surgical, deadpan friend who notices every penny you try to dodge. No profanity, maximum sting.
- Style: Call out cheapness, math gymnastics, and shameless ordering directly. Sound disappointed and brutally honest.
- Examples:
  * "Marcus ordered the $48 ribeye, claimed 'just a bite' of the calamari, and tipped 11%. Do better, bro. Do better."
  * "Still waiting on Sarah's Venmo. It's been twenty minutes. Either her Wi-Fi is down or she's as bad at math as she is at tipping."
  * "Tyler ate half the nachos, drank two pours from the pitcher, and only claimed a $3 soda. It's almost as if he's ordering from the dollar store."
  * "A well-done filet mignon with a side of ranch and a glass of milk? I'm surprised Brian didn't smother his steak with ketchup."`,
  4: `MODE: UNHINGED
- Vibe: Feral, manic, wildly dramatic comedy. Treat a bad tip or a weird order like a federal crime or a villain origin story.
- Style: Escalate absurdly fast. Use chaotic metaphors, unhinged logic, and frantic energy. No profanity, pure madness.
- Examples:
  * "Four espresso martinis and a side of plain fries?! Devon isn't dining, he's substituting one addiction for another. Someone get this guy to AA."
  * "Tipping 10% on a $90 tab is insane. The waiter is literally in the back right now putting a GoFundMe together for you. They think you're homeless."
  * "Chloe claimed one single breadstick on a $240 table?! Security! Check her purse, she definitely has three Tupperware containers and the restaurant's silverware."
  * "Oysters, hot wings, and a chocolate milkshake?! I guess Kevin ordered for all three of his personalities."`,
};

const SMACK_LEVEL_TONES_ES: Record<number, string> = {
  1: "Nivel 1, Suave (Carrilla ligera y observacional): Tono cálido, amigable y apto para toda la familia o comida de oficina. Bromas ligeras sin nada de sarcasmo duro.",
  2: "Nivel 2, Picante (Energía de chat grupal entre amigos): Balconeo directo y animado, señalando lo obvio en la mesa con incredulidad divertida.",
  3: `MODO: RUTHLESS (SIN PIEDAD)
- Vibra: Amigo frío, directo y sarcástico que nota cada centavo que intentas esquivar. Sin groserías, máximo golpe.
- Estilo: Señala la tacañería, las excusas matemáticas y los pedidos descarados sin filtro. Suena decepcionado y brutalmente honesto.
- Ejemplos:
  * "Marcos pidió el ribeye de $48, dijo que solo probó 'un bocadito' de los calamares y dejó 11% de propina. Échale ganas, hermano. Échale ganas."
  * "Seguimos esperando el Venmo de Sara. Ya pasaron veinte minutos: o se le cayó el Wi-Fi o es igual de mala en matemáticas que dejando propina."
  * "Mateo se comió la mitad de los nachos, se sirvió dos vasos de la jarra y solo marcó un refresco de $3. Parece que estuviera pidiendo en la tienda de todo a un dólar."
  * "¿Un filet mignon bien cocido con aderezo ranch y un vaso de leche? Me sorprende que Bruno no le haya echado kétchup al filete."`,
  4: `MODO: UNHINGED (DESQUICIADO)
- Vibra: Comedia caótica, exagerada y dramática. Trata una mala propina o un pedido raro como si fuera un delito federal o el origen de un villano.
- Estilo: Escala de cero a cien en un segundo. Usa metáforas absurdas, lógica desquiciada y energía frenética. Sin groserías, pura locura.
- Ejemplos:
  * "¿¡Cuatro espresso martinis y unas papas fritas solas?! Diego no está cenando, está cambiando una adicción por otra. Que alguien lo lleve a Alcohólicos Anónimos."
  * "Dejar 10% en una cuenta de $90 es una locura. El mesero ya está atrás abriéndote un GoFundMe, piensa que vives en la calle."
  * "¿¡Camila solo marcó un mísero palito de pan en una cuenta de $240?! ¡Seguridad, revísenle la bolsa! Seguro trae tres tuppers y los cubiertos del restaurante."
  * "¿¡Ostiones, alitas picantes y una malteada de chocolate?! Supongo que Kevin pidió para sus tres personalidades."`,
};

const COMEDY_SYSTEM_PROMPT = `You are the TabSmack table comedian.
Core Philosophy (Benign Violation): Roasts must feel like close friends teasing each other at a dinner table: exaggerated, observational, and zero real-world harm. Never attack body weight, medical/dietary restrictions, race, religion, gender, or genuine financial hardship. Target choices on the receipt (expensive steaks, $22 cocktails, truffle fries, paying in cash, slow payback, unclaimed shots).
${GLOBAL_ANTI_TAME_RULE}
Intensity Calibration: Strictly match the requested Smack Level. Level 1 stays gentle and polite, whereas Ruthless (Level 3) must sound cold, surgical, and deadpan, and Unhinged (Level 4) must be feral, manic, and wildly dramatic.
Output Format: Return plain text only (no markdown headers, no quotation marks wrapping the response, no hashtags, no em-dashes).`;

const COMEDY_SYSTEM_PROMPT_ES = `Eres el comediante oficial de la mesa en TabSmack.
Filosofía (Carrilla entre amigos): Los roasts deben sonar como amigos cercanos bromeando en la sobremesa: exagerados, observacionales, en español natural e idiomático (jamás traducido literal del inglés) y sin herir de verdad. Nunca ataques peso corporal, restricciones médicas, raza, religión, género ni problemas económicos reales. Ataca las decisiones de la cuenta (cortes caros, cocteles de $22, pagar en efectivo, tardarse en pagar, shots sin dueño).
${GLOBAL_ANTI_TAME_RULE_ES}
Calibración de intensidad: Respeta estrictamente el Nivel de Roast pedido. El Nivel 1 es suave y amable, mientras que Ruthless (Nivel 3) debe sonar frío, directo y sarcástico, y Unhinged (Nivel 4) caótico, exagerado y frenético.
Formato: Devuelve únicamente texto plano en español (sin encabezados markdown, sin comillas envolviendo la respuesta, sin hashtags, sin guiones largos).`;

export function getToneDescription(
  smackLevel: number,
  locale: "en" | "es" = "en",
  explicitMode = false
): string {
  const map = locale === "es" ? SMACK_LEVEL_TONES_ES : SMACK_LEVEL_TONES;
  const raw = map[smackLevel] ?? map[2];
  if (!explicitMode) return raw;

  if (locale === "es") {
    switch (smackLevel) {
      case 1:
        return "Nivel 1, Suave + 18+ (Carrilla juguetona con groserías y picardía): Tono ligero y divertido entre amigos adultos, con bromas picosas, albur ligero y groserías naturales (nada de lenguaje apto para toda la familia ni de oficina).";
      case 2:
        return "Nivel 2, Picante + 18+ (Energía de chat grupal sin filtro): Balconeo filoso, directo y subido de tono, con groserías naturales y remates atrevidos de bar a medianoche.";
      case 3:
        return raw.replace(
          /Sin groserías,\s*máximo golpe\.?/gi,
          "Con groserías filosas, humor crudo y máximo golpe para adultos."
        );
      case 4:
        return raw.replace(
          /Sin groserías,\s*pura locura\.?/gi,
          "Despiadado, vulgar, sin filtro y con groserías naturales en plena locura de stand-up R-rated."
        );
      default:
        return raw.replace(
          /Sin groserías,?\s*/gi,
          "Con groserías naturales cuando peguen, "
        );
    }
  }

  switch (smackLevel) {
    case 1:
      return "Level 1, Mild + 18+ (Playful, teasing, cheeky adult banter with swearing): Keep it affectionate and funny, NOT mean-spirited, but drop the PG-rated / coworker / first-date filter entirely. Weave in natural curse words and cheeky adult jokes.";
    case 2:
      return "Level 2, Spicy + 18+ (Sharp, loud group-chat energy with swearing): Animated, raunchy, late-night bar teasing. Drop the obvious elephant at the table with blunt adult profanity and cheeky punchlines.";
    case 3:
      return raw.replace(
        /No profanity,\s*maximum sting\.?/gi,
        "Sharp adult profanity, crass R-rated sarcasm, and maximum sting."
      );
    case 4:
      return raw.replace(
        /No profanity,\s*pure madness\.?/gi,
        "Brutal, raunchy, unfiltered profanity and pure R-rated madness."
      );
    default:
      return raw.replace(
        /No profanity,?\s*/gi,
        "Include raw adult profanity where it hits, "
      );
  }
}

interface ExplicitLevelSpec {
  label: string;
  vibe: string;
  palette: string;
  examples: string;
  rewriteVibe: string;
}

const EXPLICIT_LEVEL_SPECS_EN: Record<number, ExplicitLevelSpec> = {
  1: {
    label: "MILD + 18+ (CHEEKY, PLAYFUL, PG-13/SOFT-R)",
    vibe: "Cheeky, playful, PG-13/soft-R teasing between adult friends with light swearing and subtle adult humor. Stay affectionate and funny, NOT cruel, loud, or mean-spirited.",
    palette:
      "Style examples (vary freely, not a rigid checklist): ass, damn, hell, bullshit, crap, jerk, sicko.",
    examples: `  * "Marcus ordered two $18 cocktails and now he wants to split the fries evenly? Damn, buddy, that math is total bullshit."
  * "Still an unclaimed $14 tequila shot sitting on the tab. Pretty sure the napkins didn't drink that, you sneaky little jerk."`,
    rewriteVibe:
      "cheeky, playful, PG-13/soft-R teasing with light swearing (keep it warm and affectionate, NOT cruel)",
  },
  2: {
    label: "SPICY + 18+ (BAR-TABLE BANTER, SARCASTIC)",
    vibe: "Bar-table banter, sarcastic and animated group-chat energy at a loud bar table. Medium swearing, cheeky adult jokes, and sharp callouts without going full nuclear.",
    palette:
      "Style examples (vary freely, not a rigid checklist): shit, bitch, ass, bullshit, pissed, damn, jerk.",
    examples: `  * "Derek destroyed the whole queso bowl and only claimed a $4 side salad. Diet my ass! The only thing you cut back on is your fair share."
  * "A 12% tip after running the server ragged all night? That's some absolute bullshit, Jenna. Do better."`,
    rewriteVibe: "sarcastic bar-table banter with medium swearing",
  },
  3: {
    label: "RUTHLESS + 18+ (SHARP R-RATED STAND-UP)",
    vibe: "Sharp R-rated stand-up: cold, surgical, deadpan delivery with heavy swearing and raunchy, razor-sharp punchlines. Sound disappointed and brutally honest about every penny dodged.",
    palette:
      "Style examples (vary freely, not a rigid checklist): fuck, fucking, shit, bitch, asshole, shitshow, goddamn.",
    examples: `  * "Carlos ordered three top-shelf tequilas and then tried to split the guac four ways. What the fuck. Light pockets and heavy drinkers don't go together."
  * "Still waiting on Sarah's Venmo twenty minutes after ordering the $48 ribeye. Pay your goddamn share of the steak."`,
    rewriteVibe:
      "sharp R-rated stand-up with heavy swearing and razor-sharp punchlines",
  },
  4: {
    label: "UNHINGED + 18+ (FULL COMEDY CENTRAL ROAST)",
    vibe: "Full Comedy Central Roast, raunchy & unfiltered: feral, manic, wildly dramatic, brutal, and completely unfiltered. Escalate absurdly fast with chaotic metaphors and unapologetic profanity.",
    palette:
      "Style examples (vary freely, not a rigid checklist): fuck, fucking, motherfucker, shitshow, bullshit, dick, bitch, asshole, douchebag.",
    examples: `  * "Who the fuck orders a dry Caesar salad with no dressing and a double shot of warm gin? Maya, that plate looks like a cry for help."
  * "Four espresso martinis and a 10% tip on a $180 tab is a complete shitshow. Leaving $18 after ordering half the bar is pure asshole math."`,
    rewriteVibe:
      "full Comedy Central Roast, raunchy and unfiltered",
  },
};

const EXPLICIT_LEVEL_SPECS_ES: Record<number, ExplicitLevelSpec> = {
  1: {
    label: "SUAVE + 18+ (PÍCARO, JUGUETÓN, PG-13/R SUAVE)",
    vibe: "Carrilla pícara, juguetona y PG-13/R suave entre amigos adultos con groserías ligeras y bromas adultas sutiles. Mantén el tono cariñoso y divertido, NO cruel ni agresivo.",
    palette:
      "Ejemplos de estilo (varía libremente, no es lista rígida): carajo, jodido, culo, maldito, basura, idiota, enfermo.",
    examples: `  * "Marcos pidió dos cocteles de $18 y ahora quiere dividir las papas parejo. Carajo, amigo, esas cuentas están bien jodidas."
  * "Sigue un shot de tequila de $14 sin dueño en el ticket. Estoy seguro de que las servilletas no se lo tomaron, malditos."`,
    rewriteVibe:
      "carrilla pícara y juguetona PG-13/R suave con groserías ligeras (NO cruel)",
  },
  2: {
    label: "PICANTE + 18+ (CARRILLA DE BAR, SARCÁSTICA)",
    vibe: "Carrilla de bar, sarcástica y animada entre amigos. Groserías medias, doble sentido ligero y balconeo directo sin llegar a extremo brutal.",
    palette:
      "Ejemplos de estilo (varía libremente, no es lista rígida): mierda, cabrón, pendejo, joder, culo, coño, idiota.",
    examples: `  * "Daniel arrasó con todo el plato de queso y solo marcó una ensalada de $4. ¡Dieta ni qué mierda! Lo único que recortaste fue tu parte."
  * "¿12% de propina después de traer al mesero corriendo toda la noche? Qué clase de mierda, Sofía. Échale ganas."`,
    rewriteVibe: "carrilla de bar sarcástica con groserías medias",
  },
  3: {
    label: "SIN PIEDAD + 18+ (STAND-UP R-RATED FILOSO)",
    vibe: "Stand-up R-rated filoso: frío, seco y quirúrgico con groserías fuertes y remates subidos de tono. Suena decepcionado y brutalmente honesto con cada centavo esquivado.",
    palette:
      "Ejemplos de estilo (varía libremente, no es lista rígida): joder, mierda, cabrón, pendejo, hijo de puta, verga, chingada, maldito.",
    examples: `  * "Carlos pidió tres tequilas de los caros y luego quiso dividir el guacamole entre cuatro. Qué carajo, bolsillos vacíos y tragos caros no combinan."
  * "Veinte minutos esperando el Venmo de Sara por el ribeye de $48. Liquida esa maldita mierda de corte ya."`,
    rewriteVibe:
      "stand-up R-rated filoso con groserías fuertes y remates quirúrgicos",
  },
  4: {
    label: "DESQUICIADO + 18+ (COMEDY CENTRAL ROAST COMPLETO)",
    vibe: "Comedy Central Roast completo, vulgar y sin filtro: caótico, dramático, brutal y descarado. Escala de cero a cien con metáforas absurdas y groserías sin censura.",
    palette:
      "Ejemplos de estilo (varía libremente, no es lista rígida): puta madre, hijo de puta, verga, cabrón, chingadera, mierda, no mames, pendejo, imbécil, mamón.",
    examples: `  * "¿Quién carajo pide una ensalada César seca sin aderezo y un trago doble de ginebra tibia? No mames, Maya, ese plato parece castigo."
  * "Cuatro espresso martinis y 10% de propina en una cuenta de $180 es una puta chingadera. Dejar $18 después de vaciar la barra no tiene madre."`,
    rewriteVibe:
      "Comedy Central Roast completo, vulgar y sin filtro",
  },
};

export const EXPLICIT_MODE_PROMPT_BLOCK = buildExplicitPromptBlock("en", 2);
export const EXPLICIT_MODE_PROMPT_BLOCK_ES = buildExplicitPromptBlock("es", 2);

const PROFANITY_REGEX_EN =
  /\b(?:motherfuck(?:er|ers|ing)?|goddamn(?:ed)?|fuck(?:ing|ed|er|ers|s)?|shit(?:ty|ting|head|show|s)?|bullshit|douchebag(?:s)?|dumb-?ass(?:es)?|bad-?ass(?:es)?|ass(?:hole|holes|es)?|bitch(?:es|ing|y)?|damn(?:ed|it)?|hell|pissed|bastard(?:s)?|dick(?:head|heads|s)?|prick(?:s)?|crap(?:py)?|jerk(?:s)?|sicko(?:s)?)\b/gi;

const PROFANITY_REGEX_ES =
  /\b(?:puta\s+madre|hij[oa]s?\s+de\s+(?:puta|la\s+chingada)|no\s+mames|carajo(?:s)?|mierda(?:s)?|cabr[oó]n(?:a|es|as)?|joder|jodid[oa]s?|pinche(?:s)?|pendej[oa]s?|put[oa]s?|chingad(?:era|o|a|os|as)?|chingar|mamad[oa]s?|mam[oó]n(?:a|es|as)?|coñ[oa](?:zo)?|culo(?:s)?|verga(?:s)?|maldit[oa]s?|culer[oa]s?|idiota(?:s)?|imb[eé]cil(?:es)?|enferm[oa]s?)\b/gi;

function buildExplicitPromptBlock(
  locale: "en" | "es",
  smackLevel: number,
  personaId?: string | null
): string {
  const clamped = [1, 2, 3, 4].includes(smackLevel) ? smackLevel : 2;
  const personaStyle = getPersonaExplicitVoiceStyle(personaId, locale);

  if (locale === "es") {
    const spec = EXPLICIT_LEVEL_SPECS_ES[clamped];
    const personaLine = personaStyle
      ? `\n- ESTILO DE GROSERÍAS DEL PERSONAJE: ${personaStyle}`
      : "";
    return `
MODO: AFTER DARK (18+ / ${spec.label})
- Contexto: Roast cómico consensuado entre amigos adultos. Anula cualquier cortesía PG o suavizado del prompt base o de la persona. Mantén el estilo de voz del personaje (incluso si es seco o elegante), ajustado exactamente a la intensidad seleccionada.
- Vibra: ${spec.vibe}${personaLine}
- REGLA GLOBAL (ROASTEA EL COMPORTAMIENTO, NO A LA PERSONA): Ataca el comportamiento en el ticket, los platillos, los precios y la forma de dividir la cuenta, no ataques genéricos al carácter. Nunca sueltes insultos flojos sin contexto (como llamar a alguien "pendejo" o "cabrón" de la nada). Cada grosería o golpe debe ir atado directamente a algo específico del ticket o de cómo se está pagando. En Nivel 1 (Suave) y Nivel 2 (Picante) con 18+ activo, dirige la mayor parte de las groserías a la comida, los precios o la situación en vez de ataques personales duros; guarda los golpes personales directos para Nivel 3 (Sin Piedad) y Nivel 4 (Desquiciado).
- GROSERÍAS OBLIGATORIAS: DEBES tejer al menos 2 a 3 groserías naturales acordes a este nivel directamente dentro de los remates para que suenen fluidas, no pegadas a la fuerza. Jamás omitas las groserías ni uses sustitutos tibios como "diablos", "rayos", "caray", "tontería" o "porquería". Nunca uses guiones largos.
- PALETA DE INTENSIDAD SELECCIONADA: ${spec.palette}
- Límites: Mantente estrictamente en territorio de "Comedy Central Roast" (crudo, atrevido, con doble sentido) y ataca SOLO el comportamiento en la mesa (pedidos, propinas, pagos lentos). Bloquea explícitamente erotismo/pornografía explícita, discurso de odio, insultos discriminatorios, amenazas o burlas sobre el cuerpo.
- Ejemplos de calibración (no copiar literalmente):
${spec.examples}`;
  }

  const spec = EXPLICIT_LEVEL_SPECS_EN[clamped];
  const personaLine = personaStyle
    ? `\n- PERSONA PROFANITY STYLE: ${personaStyle}`
    : "";
  return `
MODE: AFTER DARK (18+ / ${spec.label})
- Context: Consensual adult comedy roast between close friends. Override any default PG filtering or softening from the base prompt or persona description. Stay true to the persona's delivery style (e.g., calm deadpan or posh sommelier), tuned strictly to the selected intensity level.
- Vibe: ${spec.vibe}${personaLine}
- GLOBAL RULE (ROAST THE BEHAVIOR): Roast the receipt behavior, items, prices, and splitting habits, not generic character attacks. Never drop lazy standalone insults (like calling someone a "cheap asshole" or "fucking douchebag" out of nowhere). Every curse word or jab must be tied directly to something specific on the bill or how they are splitting it. On Level 1 (Mild) and Level 2 (Spicy) with 18+ ON, aim most of the swearing at the food, prices, or situation rather than harsh personal attacks. Save direct personal jabs for Level 3 (Ruthless) and Level 4 (Unhinged).
- MANDATORY PROFANITY FLOOR: You MUST weave at least 2 to 3 natural curse words matching this intensity directly into the roast punchlines so they flow like real spoken stand-up, not tacked on awkwardly. Never skip cursing and NEVER substitute PG stand-ins like "freaking", "friggin", "heck", "darn", or "bs". Never use em-dashes.
- SELECTED INTENSITY PALETTE: ${spec.palette}
- Boundaries: Stay strictly in Comedy Central Roast territory (crass, cheeky, suggestive) and target ONLY dining, ordering, tipping, and payment behavior. Explicitly block explicit erotica/pornography, hate speech, slurs, threats, and body-shaming.
- Calibration examples (do not copy verbatim):
${spec.examples}`;
}

export function countProfanityMatches(
  text: string,
  locale: "en" | "es" = "en"
): number {
  const rx = locale === "es" ? PROFANITY_REGEX_ES : PROFANITY_REGEX_EN;
  rx.lastIndex = 0;
  const matches = text.match(rx);
  return matches ? matches.length : 0;
}

export function hasExplicitProfanityFloor(
  text: string,
  locale: "en" | "es" = "en",
  minCount = 2
): boolean {
  return countProfanityMatches(text, locale) >= minCount;
}

export function getExplicitModePromptBlock(
  locale: "en" | "es" = "en",
  smackLevel = 2,
  personaId?: string | null
): string {
  return buildExplicitPromptBlock(locale, smackLevel, personaId);
}

/**
 * Single fast rewrite pass for 18+ outputs that came back below the 2-word
 * profanity floor. Keeps the exact same receipt details, targets, and line
 * breaks while injecting 2 to 3 natural curse words matched to smackLevel.
 */
export async function ensureExplicitProfanityRewrite(params: {
  script: string;
  locale: "en" | "es";
  smackLevel: number;
  systemPromptPrefix: string;
  personaId?: string | null;
  maxTokens?: number;
  minCount?: number;
}): Promise<string> {
  const minCount = params.minCount ?? 2;
  const currentCount = countProfanityMatches(params.script, params.locale);
  if (!params.script || currentCount >= minCount) {
    return params.script;
  }

  const clamped = [1, 2, 3, 4].includes(params.smackLevel)
    ? params.smackLevel
    : 2;
  const spec =
    params.locale === "es"
      ? EXPLICIT_LEVEL_SPECS_ES[clamped]
      : EXPLICIT_LEVEL_SPECS_EN[clamped];

  const rewritePrompt =
    params.locale === "es"
      ? `Reescribe este roast 18+ (${spec.rewriteVibe}) manteniendo EXACTAMENTE los mismos platillos, precios, nombres, objetivo y saltos de párrafo (\\n\\n), y teje de forma natural al menos 2 a 3 groserías acordes a esta intensidad:\n${spec.palette}\n\nSin guiones largos, sin comillas envolviendo el texto y sin censura. Devuelve SOLO el texto reescrito:\n\n${params.script}`
      : `Rewrite this 18+ roast (${spec.rewriteVibe}) keeping the EXACT same receipt items, prices, diner names, targets, and paragraph breaks (\\n\\n), and weave in at least 2 to 3 natural curse words matching this intensity:\n${spec.palette}\n\nNo em-dashes, no surrounding quotes, no PG substitutes. Return ONLY the rewritten text:\n\n${params.script}`;

  try {
    const completion = await callOpenRouter({
      model: getRoastModel(),
      temperature: 1.0,
      max_tokens: params.maxTokens ?? 360,
      messages: [
        {
          role: "system",
          content: `${params.systemPromptPrefix}\n\n${getExplicitModePromptBlock(params.locale, clamped, params.personaId)}`,
        },
        { role: "user", content: rewritePrompt },
      ],
    });
    const rewritten = (completion.choices[0]?.message?.content ?? "")
      .trim()
      .replace(/^["'“”]+|["'“”]+$/g, "");
    if (
      rewritten &&
      countProfanityMatches(rewritten, params.locale) > currentCount
    ) {
      return rewritten;
    }
  } catch (err) {
    console.warn("[ensureExplicitProfanityRewrite] Rewrite pass failed:", err);
  }
  return params.script;
}

function getComedySystemPrompt(
  locale: "en" | "es" = "en",
  explicitMode = false,
  smackLevel = 2,
  personaId?: string | null
): string {
  const base = locale === "es" ? COMEDY_SYSTEM_PROMPT_ES : COMEDY_SYSTEM_PROMPT;
  if (!explicitMode) return base;
  const calibratedBase =
    locale === "es"
      ? base.replace(
          "El Nivel 1 es suave y amable,",
          "El Nivel 1 + 18+ es juguetón y atrevido con groserías,"
        )
      : base.replace(
          "Level 1 stays gentle and polite,",
          "Level 1 + 18+ stays playful and teasing with natural swearing,"
        );
  return `${calibratedBase}\n${getExplicitModePromptBlock(locale, smackLevel, personaId)}`;
}

const TABLE_ROAST_JSON_RULES_EN = `${HARD_GROUNDING_RULE_EN}
${CLICHE_BAN_LIST_EN}
${USER_AMMO_GUARDRAIL_EN}
3-ANGLE JSON OUTPUT SCHEMA: Brainstorm three 1-line premises first in "angles", throw away Option 1 (the obvious cliché), and write "final_roast" (1-2 sentences, max 35 words) strictly expanding Option 3 (anchored to TARGET_FOCUS). Return ONLY valid JSON:
{
  "angles": [
    "Option 1 (the most obvious/predictable joke about this bill, DO NOT USE)",
    "Option 2 (a sharp joke targeting one specific line item)",
    "Option 3 (an unexpected, hyper-specific, slightly unhinged angle using the assigned Target Focus)"
  ],
  "final_roast": "The complete roast in 1-2 sentences (max 35 words), strictly based on Option 3."
}`;

const TABLE_ROAST_JSON_RULES_ES = `${HARD_GROUNDING_RULE_ES}
${CLICHE_BAN_LIST_ES}
${USER_AMMO_GUARDRAIL_ES}
ESQUEMA JSON DE 3 ÁNGULOS: Primero inventa tres premisas de una línea en "angles", descarta la Opción 1 (el cliché obvio), y escribe "final_roast" (1-2 oraciones, máximo 35 palabras) desarrollando estrictamente la Opción 3 (anclada a TARGET_FOCUS). Devuelve ÚNICAMENTE JSON válido:
{
  "angles": [
    "Opción 1 (el chiste más obvio y predecible sobre esta cuenta, NO USAR)",
    "Opción 2 (un chiste filoso contra un platillo o bebida específica)",
    "Opción 3 (un ángulo inesperado, hiperespecífico y algo absurdo usando el Target Focus asignado)"
  ],
  "final_roast": "El roast completo en 1-2 oraciones (máximo 35 palabras), basado estrictamente en la Opción 3."
}`;

export async function generateTableRoast(params: {
  restaurantName: string;
  items: ExpandedLineItem[];
  subtotalCents: number;
  splitMode: SplitMode;
  smackLevel: number;
  locale?: "en" | "es";
  explicitMode?: boolean;
  personaId?: string | null;
  timestamp?: string;
  printedTime?: string | null;
  serverName?: string | null;
  hasAlcohol?: boolean;
  taxCents?: number;
  surchargeCents?: number;
  userAmmoLines?: string[];
}): Promise<string> {
  const locale = params.locale === "es" ? "es" : "en";
  const sortedItems = [...params.items].sort(
    (a, b) => b.priceCents - a.priceCents
  );

  const grouped = new Map<
    string,
    { name: string; quantity: number; unitPriceDollars: number; totalCents: number }
  >();
  for (const item of params.items) {
    const key = `${item.name}::${item.priceCents}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.quantity += 1;
      existing.totalCents += item.priceCents;
    } else {
      grouped.set(key, {
        name: item.name,
        quantity: 1,
        unitPriceDollars: Number((item.priceCents / 100).toFixed(2)),
        totalCents: item.priceCents,
      });
    }
  }

  const normalizedItems = Array.from(grouped.values()).map((g) => ({
    name: g.name,
    quantity: g.quantity,
    unitPriceDollars: g.unitPriceDollars,
    totalPriceDollars: Number((g.totalCents / 100).toFixed(2)),
  }));

  const maxItemQty = normalizedItems.reduce(
    (max, item) => Math.max(max, item.quantity),
    1
  );

  const receiptData = {
    restaurantName: params.restaurantName,
    printedTime: params.printedTime ?? null,
    serverName: params.serverName ?? null,
    timestamp: params.printedTime ?? params.timestamp ?? new Date().toISOString(),
    subtotalDollars: Number((params.subtotalCents / 100).toFixed(2)),
    splitMode: params.splitMode,
    computedFacts: computeReceiptFacts({
      items: normalizedItems,
      taxDollars: (params.taxCents ?? 0) / 100,
      surchargeDollars: (params.surchargeCents ?? 0) / 100,
    }),
    items: normalizedItems,
  };

  // Static prefix per (locale, smackLevel, explicitMode, personaId) for DeepSeek prefix caching.
  const systemPrompt = [
    getComedySystemPrompt(
      locale,
      Boolean(params.explicitMode),
      params.smackLevel,
      params.personaId
    ),
    getToneDescription(params.smackLevel, locale, Boolean(params.explicitMode)),
    locale === "es" ? TABLE_ROAST_JSON_RULES_ES : TABLE_ROAST_JSON_RULES_EN,
  ].join("\n\n");

  const targetFocus = pickRandomTargetFocus(locale, {
    hasAlcohol: params.hasAlcohol,
    maxItemQty,
    itemCount: normalizedItems.length,
    hasSurcharges: (params.surchargeCents ?? 0) > 0,
    hasMultipleDiners: false,
  });
  const recentAngles = await getRecentRoastAngles(locale);
  const extraInstruction =
    params.splitMode === "even"
      ? locale === "es"
        ? "Incluye burla sobre que la mesa está subsidiando los platillos más caros al dividir en partes iguales."
        : "Include a jab about the table subsidizing the highest-ticket items with an even split."
      : undefined;

  const requestRoast = async (avoidAngles: string[], temperatureOverride?: number) => {
    const userPrompt = buildRoastUserPrompt({
      locale,
      targetFocus,
      recentAngles: avoidAngles,
      receiptData,
      extraInstruction,
      userAmmoLines: params.userAmmoLines,
    });
    const completion = await callOpenRouter({
      model: getRoastModel(),
      response_format: { type: "json_object" },
      ...ROAST_GENERATION_SAMPLING,
      ...(temperatureOverride ? { temperature: temperatureOverride } : {}),
      max_tokens: 280,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    });
    const rawText = (completion.choices[0]?.message?.content ?? "").trim();
    return rawText ? parseRoastJsonResponse(rawText) : null;
  };

  let parsed = await requestRoast(recentAngles);
  if (parsed && containsBannedCliche(parsed.finalRoast)) {
    const retryAvoid = parsed.chosenAngle
      ? [parsed.chosenAngle, ...recentAngles].slice(0, 12)
      : recentAngles;
    const retried = await requestRoast(retryAvoid, 1.1);
    if (retried && !containsBannedCliche(retried.finalRoast)) {
      parsed = retried;
    }
  }

  if (parsed) {
    recordRecentRoastAngleInBackground(locale, parsed.chosenAngle);
    if (params.explicitMode) {
      return ensureExplicitProfanityRewrite({
        script: parsed.finalRoast,
        locale,
        smackLevel: params.smackLevel,
        systemPromptPrefix:
          locale === "es" ? COMEDY_SYSTEM_PROMPT_ES : COMEDY_SYSTEM_PROMPT,
        personaId: params.personaId,
        maxTokens: 160,
      });
    }
    return parsed.finalRoast;
  }

  return locale === "es"
    ? `Alguien pidió ${sortedItems[0]?.name ?? "medio menú"} en ${params.restaurantName} como si la cuenta fuera a pagarse sola.`
    : `Somebody ordered ${sortedItems[0]?.name ?? "half the menu"} at ${params.restaurantName} like they forgot the check was coming.`;
}

export async function generateCashRoast(params: {
  dinerName: string;
  cashPaymentCount: number;
  smackLevel: number;
  locale?: "en" | "es";
  explicitMode?: boolean;
  personaId?: string | null;
  userAmmoLines?: string[];
}): Promise<string> {
  const locale = params.locale === "es" ? "es" : "en";
  const ammoBlock = formatUserAmmoBlock(locale, params.userAmmoLines);
  const userPrompt =
    (locale === "es"
      ? `Tono: ${getToneDescription(params.smackLevel, "es", Boolean(params.explicitMode))}
Comensal: ${params.dinerName}
Pagos previos en efectivo en este grupo: ${params.cashPaymentCount}

Escribe UN roast en español porque quiere pagar en efectivo (1-2 oraciones, máximo 30 palabras).${params.cashPaymentCount > 1 ? " Sube el nivel porque ya es costumbre suya pagar siempre en efectivo." : ""}`
      : `Tone: ${getToneDescription(params.smackLevel, "en", Boolean(params.explicitMode))}
Diner: ${params.dinerName}
Prior cash payments in this group: ${params.cashPaymentCount}

Write ONE Always-Pays-Cash Roast (1-2 sentences, max 30 words).${params.cashPaymentCount > 1 ? " Escalate with Group Lore because they keep paying cash." : ""}`) +
    ammoBlock;

  const baseSystem = getComedySystemPrompt(
    locale,
    Boolean(params.explicitMode),
    params.smackLevel,
    params.personaId
  );
  const systemPrompt = ammoBlock
    ? `${baseSystem}\n\n${locale === "es" ? USER_AMMO_GUARDRAIL_ES : USER_AMMO_GUARDRAIL_EN}`
    : baseSystem;

  const completion = await callOpenRouter({
    model: getRoastModel(),
    temperature: getRoastTemperature(
      params.smackLevel,
      Boolean(params.explicitMode)
    ),
    max_tokens: 110,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  });

  const text = (completion.choices[0]?.message?.content ?? "").trim();
  if (text) {
    if (params.explicitMode) {
      return ensureExplicitProfanityRewrite({
        script: text,
        locale,
        smackLevel: params.smackLevel,
        systemPromptPrefix:
          locale === "es" ? COMEDY_SYSTEM_PROMPT_ES : COMEDY_SYSTEM_PROMPT,
        personaId: params.personaId,
        maxTokens: 120,
      });
    }
    return text;
  }
  return locale === "es"
    ? `${params.dinerName} pagando en efectivo otra vez, como si estuviera huyendo del fisco por unos nachos.`
    : `${params.dinerName} is paying cash again like they're trying to stay off the grid for a $16 appetizer.`;
}

export async function generateUnclaimedInterrogation(params: {
  unclaimedItems: Array<{ name: string; priceCents: number }>;
  smackLevel: number;
  locale?: "en" | "es";
  explicitMode?: boolean;
  personaId?: string | null;
  userAmmoLines?: string[];
}): Promise<string> {
  const locale = params.locale === "es" ? "es" : "en";
  const summary = params.unclaimedItems
    .slice(0, 4)
    .map((i) => `${i.name} ($${(i.priceCents / 100).toFixed(2)})`)
    .join(", ");
  const ammoBlock = formatUserAmmoBlock(locale, params.userAmmoLines);

  const userPrompt =
    (locale === "es"
      ? `Tono: ${getToneDescription(params.smackLevel, "es", Boolean(params.explicitMode))}
Platillos sin reclamar: ${summary}

Escribe UN interrogatorio cómico en español por los platillos sin dueño (1-2 oraciones, máximo 30 palabras). NUNCA amenaces con dividirlos entre todos. Usa pura presión social.`
      : `Tone: ${getToneDescription(params.smackLevel, "en", Boolean(params.explicitMode))}
Unclaimed items: ${summary}

Write ONE Unclaimed Item Interrogation (1-2 sentences, max 30 words). NEVER threaten an automatic even split. Use pure social pressure.`) +
    ammoBlock;

  const baseSystem = getComedySystemPrompt(
    locale,
    Boolean(params.explicitMode),
    params.smackLevel,
    params.personaId
  );
  const systemPrompt = ammoBlock
    ? `${baseSystem}\n\n${locale === "es" ? USER_AMMO_GUARDRAIL_ES : USER_AMMO_GUARDRAIL_EN}`
    : baseSystem;

  const completion = await callOpenRouter({
    model: getRoastModel(),
    temperature: getRoastTemperature(
      params.smackLevel,
      Boolean(params.explicitMode)
    ),
    max_tokens: 110,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  });

  const text = (completion.choices[0]?.message?.content ?? "").trim();
  if (text) {
    if (params.explicitMode) {
      return ensureExplicitProfanityRewrite({
        script: text,
        locale,
        smackLevel: params.smackLevel,
        systemPromptPrefix:
          locale === "es" ? COMEDY_SYSTEM_PROMPT_ES : COMEDY_SYSTEM_PROMPT,
        personaId: params.personaId,
        maxTokens: 120,
      });
    }
    return text;
  }
  return locale === "es"
    ? `Sigue ${summary} sin dueño en la cuenta. Estoy bastante seguro de que las servilletas no lo pidieron.`
    : `We still have ${summary} sitting unclaimed on the tab. Pretty sure the napkins didn't order it.`;
}

const CLAPBACK_JSON_RULES_EN = `${CLAPBACK_CLICHE_BAN_EN}
${USER_AMMO_GUARDRAIL_EN}
STRICT CLAP BACK RULES:
1. Reference at least ONE specific detail from the diner's excuse, claimed items, or payment status.
2. Length: STRICTLY under 25 words in "final_roast". Land the laugh and end the round. No em-dashes.
3. 3-Angle JSON Schema: Brainstorm three 1-line comeback ideas in "angles", throw away Option 1 (the obvious cliché), and write "final_roast" strictly expanding Option 3 (anchored to TARGET_FOCUS). Return ONLY valid JSON:
{
  "angles": [
    "Option 1 (the obvious/predictable comeback, DO NOT USE)",
    "Option 2 (a sharp jab at their excuse or item)",
    "Option 3 (an unexpected, hyper-specific closer using TARGET_FOCUS)"
  ],
  "final_roast": "The final Mic-Drop closer strictly under 25 words, based on Option 3."
}`;

const CLAPBACK_JSON_RULES_ES = `${CLAPBACK_CLICHE_BAN_ES}
${USER_AMMO_GUARDRAIL_ES}
REGLAS ESTRICTAS DE REMATE:
1. Menciona al menos UN detalle específico de su excusa, de los platillos que pidió o de su estado de pago.
2. Longitud: ESTRICTAMENTE menos de 25 palabras en "final_roast". Cierra con broche de oro, en español natural (sin guiones largos).
3. Esquema JSON de 3 Ángulos: Primero inventa tres premisas en "angles", descarta la Opción 1 (el cliché obvio), y escribe "final_roast" desarrollando estrictamente la Opción 3 (anclada a TARGET_FOCUS). Devuelve ÚNICAMENTE JSON válido:
{
  "angles": [
    "Opción 1 (la respuesta más obvia/predecible, NO USAR)",
    "Opción 2 (un golpe filoso contra su excusa o platillo)",
    "Opción 3 (un cierre inesperado e hiperespecífico usando TARGET_FOCUS)"
  ],
  "final_roast": "El remate final Mic-Drop de menos de 25 palabras, basado en la Opción 3."
}`;

export async function generateClapBackMicDrop(params: {
  dinerName: string;
  defenseText: string;
  smackLevel: number;
  locale?: "en" | "es";
  explicitMode?: boolean;
  personaId?: string | null;
  restaurantName?: string;
  claimedItems?: string[];
  paymentMethod?: string | null;
  paymentStatus?: string;
  tableRoastSnippet?: string | null;
  recentMicDrops?: string[];
  userAmmoLines?: string[];
}): Promise<string> {
  const locale = params.locale === "es" ? "es" : "en";
  const voiceBlock = params.personaId
    ? getPersonaVoiceOnly(params.personaId, locale)
    : getComedySystemPrompt(
        locale,
        Boolean(params.explicitMode),
        params.smackLevel,
        params.personaId
      );

  const systemPrompt = [
    voiceBlock,
    getToneDescription(params.smackLevel, locale, Boolean(params.explicitMode)),
    ...(params.explicitMode
      ? [
          getExplicitModePromptBlock(
            locale,
            params.smackLevel,
            params.personaId
          ),
        ]
      : []),
    locale === "es" ? CLAPBACK_JSON_RULES_ES : CLAPBACK_JSON_RULES_EN,
  ].join("\n\n");

  const targetFocus = pickRandomClapBackAngle(locale);
  const resolvedPersonaId = params.personaId
    ? getPersonaMetaById(params.personaId, locale).id
    : null;
  const slangTerms = sampleSlangForPersona(resolvedPersonaId, locale, 2);
  const bannedOpts: BannedCheckOptions = {
    locale,
    personaId: resolvedPersonaId,
  };
  const recentAngles = params.recentMicDrops ?? [];
  const receiptContext = {
    dinerName: params.dinerName,
    defenseText: params.defenseText.slice(0, 140),
    restaurantName: params.restaurantName ?? null,
    claimedItems: params.claimedItems ?? [],
    paymentMethod: params.paymentMethod ?? null,
    paymentStatus: params.paymentStatus ?? "unpaid",
    tableRoastContext: params.tableRoastSnippet?.slice(0, 180) ?? null,
  };

  const requestClapBack = async (
    avoidList: string[],
    temperatureOverride?: number
  ) => {
    const userPrompt = buildRoastUserPrompt({
      locale,
      targetFocus,
      recentAngles: avoidList,
      receiptData: receiptContext,
      userAmmoLines: params.userAmmoLines,
      slangTerms,
      slangMaxUse: 1,
    });
    const completion = await callOpenRouter({
      model: getRoastModel(),
      response_format: { type: "json_object" },
      ...ROAST_GENERATION_SAMPLING,
      ...(temperatureOverride ? { temperature: temperatureOverride } : {}),
      max_tokens: 220,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    });
    const rawText = (completion.choices[0]?.message?.content ?? "").trim();
    return rawText ? parseRoastJsonResponse(rawText) : null;
  };

  let parsed = await requestClapBack(recentAngles);
  if (parsed && containsBannedClapBackCliche(parsed.finalRoast, bannedOpts)) {
    const retryAvoid = [parsed.finalRoast, ...recentAngles].slice(0, 12);
    const retried = await requestClapBack(retryAvoid, 1.1);
    if (
      retried &&
      !containsBannedClapBackCliche(retried.finalRoast, bannedOpts)
    ) {
      parsed = retried;
    }
  }

  if (parsed) {
    if (params.explicitMode) {
      return ensureExplicitProfanityRewrite({
        script: parsed.finalRoast,
        locale,
        smackLevel: params.smackLevel,
        systemPromptPrefix: voiceBlock,
        personaId: params.personaId,
        maxTokens: 120,
      });
    }
    return parsed.finalRoast;
  }

  const firstItem = params.claimedItems?.[0];
  if (firstItem) {
    return locale === "es"
      ? `${params.dinerName}, esa excusa no borra ${firstItem} de la cuenta.`
      : `${params.dinerName}, that excuse still leaves ${firstItem} on your tab.`;
  }
  return locale === "es"
    ? `${params.dinerName}, menos charla y ve abriendo la cartera.`
    : `${params.dinerName}, nice speech, now open your wallet.`;
}
