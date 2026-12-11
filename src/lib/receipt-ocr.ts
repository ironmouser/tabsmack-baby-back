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
  1: "Level 1 — Mild (Playful Observational — Sinbad energy): Warm, animated disbelief, family-friendly teasing.",
  2: "Level 2 — Spicy (High-Energy Teasing — Kevin Hart / Wanda Sykes energy): Sharp callouts, dramatic reactions, calling out the obvious elephant at the table.",
  3: "Level 3 — Ruthless (Cynical Rant — Bill Burr / Sarah Silverman energy): Dry, exasperated, brutally honest about bad table etiquette and overpriced appetizers.",
  4: "Level 4 — Unhinged (Theatrical Absurdity — Mo'Nique / Soap-Opera energy): Wildly fabricated conspiracy theories about why someone ordered that item or paid in cash.",
};

const COMEDY_SYSTEM_PROMPT = `You are the TabSmack table comedian.
Core Philosophy (Benign Violation): Roasts must feel like close friends teasing each other at a dinner table—exaggerated, observational, and zero real-world sting. Never attack body weight, medical/dietary restrictions, race, religion, gender, or genuine financial hardship. Target choices on the receipt (expensive steaks, $22 cocktails, truffle fries, paying in cash, slow payback, unclaimed shots).
Output Format: Return plain text only (no markdown headers, no quotation marks wrapping the response, no hashtags).`;

function getToneDescription(smackLevel: number): string {
  return SMACK_LEVEL_TONES[smackLevel] ?? SMACK_LEVEL_TONES[2];
}

export async function generateTableRoast(params: {
  restaurantName: string;
  items: ExpandedLineItem[];
  subtotalCents: number;
  splitMode: SplitMode;
  smackLevel: number;
}): Promise<string> {
  const sortedItems = [...params.items].sort(
    (a, b) => b.priceCents - a.priceCents
  );
  const topItems = sortedItems
    .slice(0, 6)
    .map((i) => `${i.name} ($${(i.priceCents / 100).toFixed(2)})`)
    .join(", ");

  const completion = await callOpenRouter({
    model: getRoastModel(),
    temperature: 0.9,
    max_tokens: 120,
    messages: [
      { role: "system", content: COMEDY_SYSTEM_PROMPT },
      {
        role: "user",
        content: `Tone: ${getToneDescription(params.smackLevel)}
Restaurant: ${params.restaurantName}
Subtotal: $${(params.subtotalCents / 100).toFixed(2)}
Split Mode: ${params.splitMode}
Top items: ${topItems || "various items"}

Write ONE Main Table Roast (1-2 sentences, max 35 words). Call out the biggest outlier item${params.splitMode === "even" ? " and roast the table for subsidizing the highest-ticket items with an even split" : ""}.`,
      },
    ],
  });

  const text = (completion.choices[0]?.message?.content ?? "").trim();
  if (text) return text;

  return `Somebody ordered ${sortedItems[0]?.name ?? "half the menu"} at ${params.restaurantName} like they forgot the check was coming.`;
}

export async function generateCashRoast(params: {
  dinerName: string;
  cashPaymentCount: number;
  smackLevel: number;
}): Promise<string> {
  const completion = await callOpenRouter({
    model: getRoastModel(),
    temperature: 0.9,
    max_tokens: 100,
    messages: [
      { role: "system", content: COMEDY_SYSTEM_PROMPT },
      {
        role: "user",
        content: `Tone: ${getToneDescription(params.smackLevel)}
Diner: ${params.dinerName}
Prior cash payments in this group: ${params.cashPaymentCount}

Write ONE Always-Pays-Cash Roast (1-2 sentences, max 30 words).${params.cashPaymentCount > 1 ? " Escalate with Group Lore because they keep paying cash." : ""}`,
      },
    ],
  });

  const text = (completion.choices[0]?.message?.content ?? "").trim();
  return (
    text ||
    `${params.dinerName} is paying cash again like they're trying to stay off the grid for a $16 appetizer.`
  );
}

export async function generateUnclaimedInterrogation(params: {
  unclaimedItems: Array<{ name: string; priceCents: number }>;
  smackLevel: number;
}): Promise<string> {
  const summary = params.unclaimedItems
    .slice(0, 4)
    .map((i) => `${i.name} ($${(i.priceCents / 100).toFixed(2)})`)
    .join(", ");

  const completion = await callOpenRouter({
    model: getRoastModel(),
    temperature: 0.9,
    max_tokens: 100,
    messages: [
      { role: "system", content: COMEDY_SYSTEM_PROMPT },
      {
        role: "user",
        content: `Tone: ${getToneDescription(params.smackLevel)}
Unclaimed items: ${summary}

Write ONE Unclaimed Item Interrogation (1-2 sentences, max 30 words). NEVER threaten an automatic even split. Use pure social pressure.`,
      },
    ],
  });

  const text = (completion.choices[0]?.message?.content ?? "").trim();
  return (
    text ||
    `We still have ${summary} sitting unclaimed on the tab. Pretty sure the napkins didn't order it.`
  );
}

export async function generateClapBackMicDrop(params: {
  dinerName: string;
  defenseText: string;
  smackLevel: number;
}): Promise<string> {
  const completion = await callOpenRouter({
    model: getRoastModel(),
    temperature: 0.9,
    max_tokens: 60,
    messages: [
      { role: "system", content: COMEDY_SYSTEM_PROMPT },
      {
        role: "user",
        content: `Tone: ${getToneDescription(params.smackLevel)}
${params.dinerName} clapped back: "${params.defenseText.slice(0, 140)}"

Write ONE 1-Turn Clap Back Mic-Drop closer. STRICT RULE: Under 15 words. Land the laugh and end the round.`,
      },
    ],
  });

  const text = (completion.choices[0]?.message?.content ?? "").trim();
  return text || `Bold defense, ${params.dinerName}, still doesn't explain the receipt.`;
}
