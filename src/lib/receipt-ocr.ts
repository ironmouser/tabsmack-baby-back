import "server-only";

import { z } from "zod";
import { callOpenRouter, getOcrModel, getRoastModel } from "./ai";
import {
  expandLineItems,
  type ExpandedLineItem,
  type SplitMode,
} from "./split-math";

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
}

const ReceiptOcrItemSchema = z.object({
  name: z.string().min(1),
  qty: z.number().int().min(1).default(1),
  total_price_cents: z.number().int(),
});

const ReceiptOcrSchema = z.object({
  restaurant_name: z.string().min(1).default("Restaurant Tab"),
  items: z.array(ReceiptOcrItemSchema).default([]),
  tax_cents: z.number().int().min(0).default(0),
  surcharge_cents: z.number().int().min(0).default(0),
  discount_cents: z.number().int().min(0).default(0),
  has_auto_gratuity: z.boolean().default(false),
  cuisine: z.string().min(1).default("Dining"),
  has_alcohol: z.boolean().default(false),
  ticket_size: z.enum(["small", "medium", "large"]).optional(),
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
  "ticket_size": "small" | "medium" | "large"
}

Rules:
1. Convert all dollar amounts to integer cents (e.g. $14.50 -> 1450).
2. For each ordered food/drink item, set "qty" to the integer quantity and "total_price_cents" to the line's total price in cents. Preserve negative discount lines inside "items" OR sum their positive magnitude into "discount_cents" (do not double-count).
3. Separate mandatory fees (Kitchen Fee, Service Charge, Health Mandate, Auto-Gratuity if mandatory) into "surcharge_cents" and set "has_auto_gratuity" to true if auto-gratuity / mandatory service tip is present.
4. Put any negative discount, promo, or happy hour credit as a positive integer in "discount_cents".
5. Set "cuisine" to a short 1-2 word category (e.g. "Mexican", "Steakhouse", "Sushi", "Italian", "American", "Bar").
6. Set "has_alcohol" to true if any beer, wine, cocktail, or spirits appear.
7. Set "ticket_size" to "small" (<$50), "medium" ($50-$150), or "large" (>$150).`,
          },
        ],
      },
    ],
  });

  const rawText = completion.choices[0]?.message?.content;
  if (!rawText) {
    throw new Error("OpenRouter OCR returned an empty response");
  }

  const parsed = ReceiptOcrSchema.parse(JSON.parse(rawText));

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
  };
}

const SMACK_LEVEL_TONES: Record<number, string> = {
  1: "Level 1 — Mild (Playful Observational, Sinbad energy): Keep it warm, PG-rated, and affectionate—gentle eyebrow-raise teasing safe for coworkers or a first date. Do NOT be harsh or cynical.",
  2: "Level 2 — Spicy (High-Energy Teasing, Kevin Hart / Wanda Sykes energy): Sharp, animated group-chat energy. Call out the obvious elephant at the table with playful disbelief.",
  3: "Level 3 — Ruthless (Cynical Rant, Bill Burr / Sarah Silverman energy): Drop all politeness. Deliver a dry, exasperated, brutally sarcastic roast of bad table etiquette and absurdly overpriced orders—make it sting comedically without crossing into personal/protected attacks.",
  4: "Level 4 — Unhinged (Theatrical Absurdity, Mo'Nique / Soap-Opera energy): Go full unhinged comedy-club heckler. Invent a wildly dramatic, over-the-top conspiracy theory or soap-opera accusation about why they ordered that item or paid cash.",
};

const SMACK_LEVEL_TONES_ES: Record<number, string> = {
  1: "Nivel 1 — Suave (Carrilla ligera y observacional): Tono cálido, amigable y apto para toda la familia o comida de oficina. Bromas ligeras sin nada de sarcasmo duro.",
  2: "Nivel 2 — Picante (Energía de chat grupal entre amigos): Balconeo directo y animado, señalando lo obvio en la mesa con incredulidad divertida.",
  3: "Nivel 3 — Sin Piedad (Stand-up cínico y sin filtro): Cero cortesía. Tono seco, exasperado y brutalmente sarcástico contra la mala etiqueta en la mesa y los platillos absurdamente caros—que duela de risa sin atacar temas personales.",
  4: "Nivel 4 — Desquiciado (Absurdo teatral de telenovela): Show de comedia desatado. Invéntate una teoría conspirativa exagerada o un drama de telenovela sobre por qué alguien pidió eso o pagó en efectivo.",
};

const COMEDY_SYSTEM_PROMPT = `You are the TabSmack table comedian.
Core Philosophy (Benign Violation): Roasts must feel like close friends teasing each other at a dinner table: exaggerated, observational, and zero real-world harm. Never attack body weight, medical/dietary restrictions, race, religion, gender, or genuine financial hardship. Target choices on the receipt (expensive steaks, $22 cocktails, truffle fries, paying in cash, slow payback, unclaimed shots).
Intensity Calibration: Strictly match the requested Smack Level—Level 1 stays gentle and polite, whereas Level 3 (Ruthless) must sound noticeably sharper, drier, and more cynical, and Level 4 (Unhinged) must be wildly theatrical and absurd.
Output Format: Return plain text only (no markdown headers, no quotation marks wrapping the response, no hashtags).`;

const COMEDY_SYSTEM_PROMPT_ES = `Eres el comediante oficial de la mesa en TabSmack.
Filosofía (Carrilla entre amigos): Los roasts deben sonar como amigos cercanos bromeando en la sobremesa: exagerados, observacionales, en español natural e idiomático (jamás traducido literal del inglés) y sin herir de verdad. Nunca ataques peso corporal, restricciones médicas, raza, religión, género ni problemas económicos reales. Ataca las decisiones de la cuenta (cortes caros, cocteles de $22, pagar en efectivo, tardarse en pagar, shots sin dueño).
Calibración de intensidad: Respeta estrictamente el Nivel de Roast pedido—el Nivel 1 es suave y amable, mientras que el Nivel 3 (Sin Piedad) debe sonar mucho más seco, ácido y sarcástico, y el Nivel 4 (Desquiciado) completamente teatral y absurdo.
Formato: Devuelve únicamente texto plano en español (sin encabezados markdown, sin comillas envolviendo la respuesta, sin hashtags).`;

function getToneDescription(
  smackLevel: number,
  locale: "en" | "es" = "en"
): string {
  const map = locale === "es" ? SMACK_LEVEL_TONES_ES : SMACK_LEVEL_TONES;
  return map[smackLevel] ?? map[2];
}

export const EXPLICIT_MODE_PROMPT_BLOCK = `
EXPLICIT MODE (18+ / AFTER DARK) — RULES & GUARDRAILS:
- Tone: Sharp, stand-up comedy roast with natural adult profanity (e.g., damn, shit, hell, ass, fuck) used strictly for comedic emphasis and punchlines.
- Target ONLY dining and bill-splitting behavior: expensive orders, cheap tips, dodging the tab, slow payment, weird food combos, or claiming too few items.
- STRICTLY PROHIBITED:
  * Slurs, hate speech, or attacks based on race, ethnicity, religion, gender, sexual orientation, disability, or national origin.
  * Sexual content, graphic descriptions, or sexually explicit jokes.
  * Body-shaming, eating-disorder jokes, or personal attacks on appearance, health, or family.
  * Threats, violence, self-harm, or defamatory accusations of real-world crimes.
- Delivery: Keep roasts punchy (1–2 sentences, under 35 words) so they land cleanly in text-to-speech audio. Use profanity as seasoning—1 to 2 swear words max per roast, never a string of curses.`;

function getComedySystemPrompt(
  locale: "en" | "es" = "en",
  explicitMode = false
): string {
  const base = locale === "es" ? COMEDY_SYSTEM_PROMPT_ES : COMEDY_SYSTEM_PROMPT;
  return explicitMode ? `${base}\n${EXPLICIT_MODE_PROMPT_BLOCK}` : base;
}

export async function generateTableRoast(params: {
  restaurantName: string;
  items: ExpandedLineItem[];
  subtotalCents: number;
  splitMode: SplitMode;
  smackLevel: number;
  locale?: "en" | "es";
  explicitMode?: boolean;
}): Promise<string> {
  const locale = params.locale === "es" ? "es" : "en";
  const sortedItems = [...params.items].sort(
    (a, b) => b.priceCents - a.priceCents
  );
  const topItems = sortedItems
    .slice(0, 6)
    .map((i) => `${i.name} ($${(i.priceCents / 100).toFixed(2)})`)
    .join(", ");

  const userPrompt =
    locale === "es"
      ? `Tono: ${getToneDescription(params.smackLevel, "es")}
Restaurante: ${params.restaurantName}
Subtotal: $${(params.subtotalCents / 100).toFixed(2)}
Modo de división: ${params.splitMode}
Platillos principales: ${topItems || "varios platillos"}

Escribe UN roast inicial para la mesa en español (1-2 oraciones, máximo 35 palabras). Balconea el platillo o gasto más llamativo${params.splitMode === "even" ? " y búrlate de que la mesa está subsidiando los platillos más caros al dividir en partes iguales" : ""}.`
      : `Tone: ${getToneDescription(params.smackLevel, "en")}
Restaurant: ${params.restaurantName}
Subtotal: $${(params.subtotalCents / 100).toFixed(2)}
Split Mode: ${params.splitMode}
Top items: ${topItems || "various items"}

Write ONE Main Table Roast (1-2 sentences, max 35 words). Call out the biggest outlier item${params.splitMode === "even" ? " and roast the table for subsidizing the highest-ticket items with an even split" : ""}.`;

  const completion = await callOpenRouter({
    model: getRoastModel(),
    temperature: 0.9,
    max_tokens: 130,
    messages: [
      {
        role: "system",
        content: getComedySystemPrompt(locale, Boolean(params.explicitMode)),
      },
      { role: "user", content: userPrompt },
    ],
  });

  const text = (completion.choices[0]?.message?.content ?? "").trim();
  if (text) return text;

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
}): Promise<string> {
  const locale = params.locale === "es" ? "es" : "en";
  const userPrompt =
    locale === "es"
      ? `Tono: ${getToneDescription(params.smackLevel, "es")}
Comensal: ${params.dinerName}
Pagos previos en efectivo en este grupo: ${params.cashPaymentCount}

Escribe UN roast en español porque quiere pagar en efectivo (1-2 oraciones, máximo 30 palabras).${params.cashPaymentCount > 1 ? " Sube el nivel porque ya es costumbre suya pagar siempre en efectivo." : ""}`
      : `Tone: ${getToneDescription(params.smackLevel, "en")}
Diner: ${params.dinerName}
Prior cash payments in this group: ${params.cashPaymentCount}

Write ONE Always-Pays-Cash Roast (1-2 sentences, max 30 words).${params.cashPaymentCount > 1 ? " Escalate with Group Lore because they keep paying cash." : ""}`;

  const completion = await callOpenRouter({
    model: getRoastModel(),
    temperature: 0.9,
    max_tokens: 110,
    messages: [
      {
        role: "system",
        content: getComedySystemPrompt(locale, Boolean(params.explicitMode)),
      },
      { role: "user", content: userPrompt },
    ],
  });

  const text = (completion.choices[0]?.message?.content ?? "").trim();
  if (text) return text;
  return locale === "es"
    ? `${params.dinerName} pagando en efectivo otra vez, como si estuviera huyendo del fisco por unos nachos.`
    : `${params.dinerName} is paying cash again like they're trying to stay off the grid for a $16 appetizer.`;
}

export async function generateUnclaimedInterrogation(params: {
  unclaimedItems: Array<{ name: string; priceCents: number }>;
  smackLevel: number;
  locale?: "en" | "es";
  explicitMode?: boolean;
}): Promise<string> {
  const locale = params.locale === "es" ? "es" : "en";
  const summary = params.unclaimedItems
    .slice(0, 4)
    .map((i) => `${i.name} ($${(i.priceCents / 100).toFixed(2)})`)
    .join(", ");

  const userPrompt =
    locale === "es"
      ? `Tono: ${getToneDescription(params.smackLevel, "es")}
Platillos sin reclamar: ${summary}

Escribe UN interrogatorio cómico en español por los platillos sin dueño (1-2 oraciones, máximo 30 palabras). NUNCA amenaces con dividirlos entre todos. Usa pura presión social.`
      : `Tone: ${getToneDescription(params.smackLevel, "en")}
Unclaimed items: ${summary}

Write ONE Unclaimed Item Interrogation (1-2 sentences, max 30 words). NEVER threaten an automatic even split. Use pure social pressure.`;

  const completion = await callOpenRouter({
    model: getRoastModel(),
    temperature: 0.9,
    max_tokens: 110,
    messages: [
      {
        role: "system",
        content: getComedySystemPrompt(locale, Boolean(params.explicitMode)),
      },
      { role: "user", content: userPrompt },
    ],
  });

  const text = (completion.choices[0]?.message?.content ?? "").trim();
  if (text) return text;
  return locale === "es"
    ? `Sigue ${summary} sin dueño en la cuenta. Estoy bastante seguro de que las servilletas no lo pidieron.`
    : `We still have ${summary} sitting unclaimed on the tab. Pretty sure the napkins didn't order it.`;
}

export async function generateClapBackMicDrop(params: {
  dinerName: string;
  defenseText: string;
  smackLevel: number;
  locale?: "en" | "es";
  explicitMode?: boolean;
}): Promise<string> {
  const locale = params.locale === "es" ? "es" : "en";
  const userPrompt =
    locale === "es"
      ? `Tono: ${getToneDescription(params.smackLevel, "es")}
${params.dinerName} se defendió diciendo: "${params.defenseText.slice(0, 140)}"

Escribe UN remate final estilo Mic-Drop en español. REGLA ESTRICTA: Menos de 15 palabras. Cierra con broche de oro.`
      : `Tone: ${getToneDescription(params.smackLevel, "en")}
${params.dinerName} clapped back: "${params.defenseText.slice(0, 140)}"

Write ONE 1-Turn Clap Back Mic-Drop closer. STRICT RULE: Under 15 words. Land the laugh and end the round.`;

  const completion = await callOpenRouter({
    model: getRoastModel(),
    temperature: 0.9,
    max_tokens: 70,
    messages: [
      {
        role: "system",
        content: getComedySystemPrompt(locale, Boolean(params.explicitMode)),
      },
      { role: "user", content: userPrompt },
    ],
  });

  const text = (completion.choices[0]?.message?.content ?? "").trim();
  if (text) return text;
  return locale === "es"
    ? `Buen intento, ${params.dinerName}, pero el ticket no miente.`
    : `Bold defense, ${params.dinerName}, still doesn't explain the receipt.`;
}
