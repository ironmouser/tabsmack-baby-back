import "server-only";

import { GoogleGenAI, Type } from "@google/genai";
import { expandLineItems, type ExpandedLineItem, type SplitMode } from "./split-math";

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

interface GeminiReceiptJson {
  restaurant_name: string;
  items: Array<{
    name: string;
    qty: number;
    total_price_cents: number;
  }>;
  tax_cents: number;
  surcharge_cents: number;
  discount_cents: number;
  has_auto_gratuity: boolean;
  cuisine: string;
  has_alcohol: boolean;
  ticket_size: "small" | "medium" | "large";
}

function getGenAI(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY environment variable is not set");
  }
  return new GoogleGenAI({ apiKey });
}

export async function scanReceiptImage(
  imageBuffer: Buffer,
  mimeType: string
): Promise<ScannedReceiptData> {
  const ai = getGenAI();

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [
      {
        inlineData: {
          data: imageBuffer.toString("base64"),
          mimeType,
        },
      },
      {
        text: `Extract all line items and totals from this restaurant receipt into strict JSON.
Rules:
1. Convert all dollar amounts to integer cents (e.g. $14.50 -> 1450).
2. For each ordered food/drink item, set "qty" to the integer quantity and "total_price_cents" to the line's total price in cents.
3. Put mandatory fees (Kitchen Fee, Service Charge, Health Mandate, Auto-Gratuity if mandatory) into "surcharge_cents" and set "has_auto_gratuity" to true if auto-gratuity / mandatory service tip is present.
4. Put any negative discount, promo, or happy hour credit as a positive integer in "discount_cents".
5. Set "cuisine" to a short 1-2 word category (e.g., "Mexican", "Steakhouse", "Sushi", "Italian", "American", "Bar").
6. Set "has_alcohol" to true if any beer, wine, cocktail, or spirits appear.
7. Set "ticket_size" to "small" (<$50), "medium" ($50-$150), or "large" (>$150).`,
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          restaurant_name: { type: Type.STRING },
          items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                qty: { type: Type.INTEGER },
                total_price_cents: { type: Type.INTEGER },
              },
              required: ["name", "qty", "total_price_cents"],
            },
          },
          tax_cents: { type: Type.INTEGER },
          surcharge_cents: { type: Type.INTEGER },
          discount_cents: { type: Type.INTEGER },
          has_auto_gratuity: { type: Type.BOOLEAN },
          cuisine: { type: Type.STRING },
          has_alcohol: { type: Type.BOOLEAN },
          ticket_size: { type: Type.STRING },
        },
        required: [
          "restaurant_name",
          "items",
          "tax_cents",
          "surcharge_cents",
          "discount_cents",
          "has_auto_gratuity",
          "cuisine",
          "has_alcohol",
          "ticket_size",
        ],
      },
    },
  });

  const rawText = response.text;
  if (!rawText) {
    throw new Error("Gemini Vision returned an empty response");
  }

  const parsed = JSON.parse(rawText) as GeminiReceiptJson;

  // TypeScript validates & expands qty > 1 into individual claimable rows
  const expandedItems = expandLineItems(
    (parsed.items ?? []).map((item) => ({
      name: item.name,
      qty: Math.max(1, Math.round(item.qty || 1)),
      totalPriceCents: Math.max(0, Math.round(item.total_price_cents || 0)),
    }))
  );

  // TypeScript computes the authoritative subtotal from the expanded line items
  const subtotalCents = expandedItems.reduce(
    (sum, item) => sum + item.priceCents,
    0
  );

  const ticketSize =
    parsed.ticket_size === "small" ||
    parsed.ticket_size === "medium" ||
    parsed.ticket_size === "large"
      ? parsed.ticket_size
      : subtotalCents < 5000
        ? "small"
        : subtotalCents <= 15000
          ? "medium"
          : "large";

  return {
    restaurantName: (parsed.restaurant_name || "Restaurant Tab").trim(),
    items: expandedItems,
    subtotalCents,
    taxCents: Math.max(0, Math.round(parsed.tax_cents || 0)),
    surchargeCents: Math.max(0, Math.round(parsed.surcharge_cents || 0)),
    discountCents: Math.max(0, Math.round(parsed.discount_cents || 0)),
    hasAutoGratuity: Boolean(parsed.has_auto_gratuity),
    cuisine: (parsed.cuisine || "Dining").trim(),
    hasAlcohol: Boolean(parsed.has_alcohol),
    ticketSize,
  };
}

const SMACK_LEVEL_TONES: Record<number, string> = {
  1: "Level 1 — Mild (Playful Observational — Sinbad energy): Warm, animated disbelief, family-friendly teasing.",
  2: "Level 2 — Spicy (High-Energy Teasing — Kevin Hart / Wanda Sykes energy): Sharp callouts, dramatic reactions, calling out the obvious elephant at the table.",
  3: "Level 3 — Ruthless (Cynical Rant — Bill Burr / Sarah Silverman energy): Dry, exasperated, brutally honest about bad table etiquette and overpriced appetizers.",
  4: "Level 4 — Unhinged (Theatrical Absurdity — Mo'Nique / Soap-Opera energy): Wildly fabricated conspiracy theories about why someone ordered that item.",
};

export async function generateTableRoast(params: {
  restaurantName: string;
  items: ExpandedLineItem[];
  subtotalCents: number;
  splitMode: SplitMode;
  smackLevel: number;
}): Promise<string> {
  const ai = getGenAI();
  const tone = SMACK_LEVEL_TONES[params.smackLevel] ?? SMACK_LEVEL_TONES[2];
  const sortedItems = [...params.items].sort(
    (a, b) => b.priceCents - a.priceCents
  );
  const topItems = sortedItems
    .slice(0, 6)
    .map((i) => `${i.name} ($${(i.priceCents / 100).toFixed(2)})`)
    .join(", ");

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: `You are the TabSmack table comedian.
Philosophy: Benign violation — close friends teasing each other at dinner. Zero real-world sting. Never attack body weight, dietary/medical needs, race, religion, gender, or genuine financial hardship. Target choices on the receipt.
Tone: ${tone}
Restaurant: ${params.restaurantName}
Subtotal: $${(params.subtotalCents / 100).toFixed(2)}
Split Mode: ${params.splitMode}
Top items: ${topItems || "various items"}

Write ONE Main Table Roast (1–2 sentences, max 35 words). Call out the biggest outlier item${params.splitMode === "even" ? " and roast the table for subsidizing the highest-ticket items with an even split" : ""}.
Return plain text only (no markdown, no wrapping quotes, no hashtags).`,
  });

  const text = (response.text ?? "").trim();
  if (text) return text;

  return `Somebody ordered ${sortedItems[0]?.name ?? "half the menu"} at ${params.restaurantName} like they forgot the check was coming.`;
}
