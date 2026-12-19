import "server-only";

import { z } from "zod";
import type { TableSuperlative } from "@/db/schema";
import type { AppLocale } from "./i18n";

export const ROAST_GENERATION_SAMPLING = {
  temperature: 1.25,
  top_p: 0.95,
  presence_penalty: 0.4,
  frequency_penalty: 0.3,
} as const;

export const TARGET_FOCUSES = [
  "The drink-to-food spending ratio",
  "The single most absurdly priced or weirdest side dish/modifier",
  "The person who ordered the cheapest item vs. the most expensive item",
  "The timestamp/time of day of the meal combined with what was ordered",
  "The sheer quantity of one specific item or round of drinks",
  "The contrast between a 'healthy' item and an indulgent item on the same check",
  "The tax, tip, or miscellaneous fees relative to a specific menu item",
  "A conspiracy theory about the server or kitchen based on the exact items ordered",
] as const;

export const TARGET_FOCUSES_ES = [
  "La proporción entre lo gastado en bebidas y lo gastado en comida",
  "El acompañamiento, extra o modificador más caro o más raro de la cuenta",
  "El contraste entre quien pidió lo más barato y quien pidió lo más caro",
  "La hora del día en que comieron combinada con exactamente lo que pidieron",
  "La cantidad exagerada de un mismo platillo o de una ronda específica de tragos",
  "El contraste entre algo 'saludable' y algo súper pecaminoso en el mismo ticket",
  "Los impuestos, la propina o cargos extra comparados con un platillo específico del menú",
  "Una teoría conspirativa sobre el mesero o la cocina basada en los platillos exactos que pidieron",
] as const;

export const HARD_GROUNDING_RULE_EN =
  "HARD GROUNDING RULE: Every punchline MUST reference at least two specific details from the receipt (exact dish names, quantities, drink-to-food ratio, or time of day). If a joke could still work on a different restaurant's receipt, discard it.";

export const HARD_GROUNDING_RULE_ES =
  "REGLA ESTRICTA DE ANCLAJE: Cada remate DEBE mencionar al menos dos detalles específicos del ticket (nombres exactos de los platillos, cantidades, proporción entre bebidas y comida u hora del día). Si un chiste podría funcionar en el recibo de otro restaurante, descártalo.";

export const CLICHE_BAN_LIST_EN =
  "CLICHÉ BAN LIST: NEVER use or paraphrase these overused concepts/words: heist, robbery, condo, mortgage, rent, kidney, bankrupt, firstborn, extortion, daylight robbery (and their Spanish equivalents: robo, atraco, hipoteca, riñón, bancarrota, departamento/condo).";

export const CLICHE_BAN_LIST_ES =
  "LISTA DE CLICHÉS PROHIBIDOS: NUNCA uses ni parafrasees estos conceptos o palabras gastadas: robo, atraco, hipoteca, riñón, bancarrota, departamento, condo (ni sus equivalentes en inglés: heist, robbery, condo, mortgage, rent, kidney, bankrupt, firstborn, extortion, daylight robbery).";

export function pickRandomTargetFocus(locale: AppLocale = "en"): string {
  const list = locale === "es" ? TARGET_FOCUSES_ES : TARGET_FOCUSES;
  const index = Math.floor(Math.random() * list.length);
  return list[index] ?? list[0];
}

export function sanitizeNoEmDashes(text: string): string {
  return text.replace(/\s*\u2014\s*/g, ", ").trim();
}

export function buildRoastUserPrompt(params: {
  locale: AppLocale;
  targetFocus: string;
  recentAngles: string[];
  receiptData: unknown;
  extraInstruction?: string;
}): string {
  const avoidBlock =
    params.recentAngles.length > 0
      ? params.recentAngles.map((a, i) => `${i + 1}. ${a}`).join("\n")
      : params.locale === "es"
        ? "(Ninguno todavía)"
        : "(None yet)";

  const receiptJson = JSON.stringify(params.receiptData);

  if (params.locale === "es") {
    const tail = params.extraInstruction ? `\n\n${params.extraInstruction}` : "";
    return `TARGET_FOCUS: ${params.targetFocus}

RECENT_ANGLES_TO_AVOID (NO repitas, parafrasees ni reutilices las metáforas de estos roasts recientes):
${avoidBlock}

RECEIPT_DATA:
${receiptJson}${tail}`;
  }

  const tail = params.extraInstruction ? `\n\n${params.extraInstruction}` : "";
  return `TARGET_FOCUS: ${params.targetFocus}

RECENT_ANGLES_TO_AVOID (Do NOT repeat, paraphrase, or reuse the metaphors in these recent roasts):
${avoidBlock}

RECEIPT_DATA:
${receiptJson}${tail}`;
}

const RoastResponseSchema = z.object({
  angles: z.array(z.string()).optional(),
  final_roast: z.string().trim().min(1).optional(),
  script: z.string().trim().min(1).optional(),
  superlatives: z
    .array(
      z.object({
        dinerName: z.string().min(1),
        awardTitle: z.string().min(1),
        reason: z.string().min(1),
      })
    )
    .optional(),
});

export interface ParsedRoastResult {
  finalRoast: string;
  chosenAngle: string | null;
  superlatives: TableSuperlative[];
}

function stripMarkdownFences(raw: string): string {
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

function tryParseJson(input: string): unknown {
  return JSON.parse(input);
}

/**
 * Safely parses the 3-angle JSON roast output from DeepSeek V4.1 Flash.
 * If initial JSON.parse fails, strips markdown fences and retries once.
 * Returns null if parsing or validation still fails so callers can fall back gracefully.
 */
export function parseRoastJsonResponse(
  rawText: string
): ParsedRoastResult | null {
  let decoded: unknown;
  try {
    decoded = tryParseJson(rawText);
  } catch {
    try {
      const stripped = stripMarkdownFences(rawText);
      decoded = tryParseJson(stripped);
    } catch (retryErr) {
      console.error(
        "[roast-variety] Failed to parse roast JSON after stripping markdown fences:",
        retryErr
      );
      return null;
    }
  }

  const parsed = RoastResponseSchema.safeParse(decoded);
  if (!parsed.success) {
    console.error(
      "[roast-variety] Roast JSON failed schema validation:",
      parsed.error.flatten()
    );
    return null;
  }

  const rawRoast = parsed.data.final_roast ?? parsed.data.script ?? "";
  const finalRoast = sanitizeNoEmDashes(rawRoast);
  if (!finalRoast) {
    console.error("[roast-variety] Roast JSON contained an empty final_roast");
    return null;
  }

  const angles = parsed.data.angles ?? [];
  const rawAngle = angles[2]?.trim() || angles[angles.length - 1]?.trim() || "";
  const chosenAngle = rawAngle ? sanitizeNoEmDashes(rawAngle) : null;

  const superlatives = (parsed.data.superlatives ?? []).map((s) => ({
    dinerName: sanitizeNoEmDashes(s.dinerName),
    awardTitle: sanitizeNoEmDashes(s.awardTitle),
    reason: sanitizeNoEmDashes(s.reason),
  }));

  return {
    finalRoast,
    chosenAngle,
    superlatives,
  };
}
