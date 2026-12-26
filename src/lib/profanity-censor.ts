/**
 * Shared client/server profanity censoring helper for SmackShot 4:5 and RoastReel 9:16.
 *
 * - Masks harsh English and Spanish profanity with asterisks (`fucking` -> `f***ing`,
 *   `FUCKING` -> `F***ING`, `shit` -> `s***`, `bitch` -> `b****`, `asshole` -> `a******`)
 *   while preserving original casing and leading/trailing punctuation.
 * - Detects word-level profanity timestamp spans with small padding so exported MP4s
 *   and studio preview playback can cleanly replace swear words with a 1000 Hz bleep tone.
 */

export interface TimedWordInput {
  word: string;
  startSec: number;
  endSec: number;
}

export interface ProfanitySpan {
  startSec: number;
  endSec: number;
}

type MaskReplacer = (match: string) => string;

function applyCase(template: string, source: string): string {
  // All uppercase source -> uppercase output (keeping asterisks)
  if (source === source.toUpperCase() && source !== source.toLowerCase()) {
    return template.toUpperCase();
  }
  // Title case or first letter uppercase -> preserve first letter case
  if (source[0] === source[0]?.toUpperCase() && source[0] !== source[0]?.toLowerCase()) {
    return template[0].toUpperCase() + template.slice(1);
  }
  return template;
}

function maskKeepEdges(match: string, keepPrefix: number, keepSuffix: number): string {
  const prefix = match.slice(0, keepPrefix);
  const suffix = keepSuffix > 0 ? match.slice(match.length - keepSuffix) : "";
  const starsLen = Math.max(1, match.length - keepPrefix - keepSuffix);
  return `${prefix}${"*".repeat(starsLen)}${suffix}`;
}

function maskExact(word: string, keepPrefix = 1, keepSuffix = 0): MaskReplacer {
  return (match: string) => {
    const out = maskKeepEdges(match.toLowerCase(), keepPrefix, keepSuffix);
    return applyCase(out, match);
  };
}

/**
 * Curated English + Spanish profanity rules.
 * Ordered from longer/compound words to shorter roots so matches stay exact.
 */
const PROFANITY_RULES: Array<[RegExp, MaskReplacer]> = [
  // English compounds
  [/\bmotherfuck(er|ers|ing|in)?\b/gi, (m) => {
    if (m.toLowerCase().endsWith("ing")) return applyCase(`m***f***${m.slice(10).toLowerCase()}`, m);
    if (m.toLowerCase().endsWith("ers")) return maskKeepEdges(m, 1, 2);
    if (m.toLowerCase().endsWith("er")) return maskKeepEdges(m, 1, 2);
    return maskKeepEdges(m, 1, 0);
  }],
  [/\bbullshit(s|ting|ted|ter|ters)?\b/gi, (m) => {
    const lower = m.toLowerCase();
    const rest = lower.slice(8);
    return applyCase(`bulls***${rest}`, m);
  }],
  [/\bgoddamn(ed|it)?\b/gi, (m) => {
    const lower = m.toLowerCase();
    const rest = lower.slice(7);
    return applyCase(`g**d***${rest}`, m);
  }],
  [/\basshole(s)?\b/gi, maskExact("asshole", 1, 0)],
  [/\bdipshit(s)?\b/gi, (m) => applyCase(`dips***${m.slice(7).toLowerCase()}`, m)],
  [/\bdumbass(es)?\b/gi, (m) => applyCase(`dumb***${m.slice(7).toLowerCase()}`, m)],
  [/\bbadass(es)?\b/gi, (m) => applyCase(`bad***${m.slice(6).toLowerCase()}`, m)],

  // English roots + common inflections
  [/\bfuck(ing|in|ed|er|ers|s|wit|tard|boy|boys|head|heads|face)?\b/gi, (m) => {
    const lower = m.toLowerCase();
    if (lower.startsWith("fucking")) return applyCase(`f***${m.slice(4)}`, m);
    if (lower.startsWith("fuckin")) return applyCase(`f***${m.slice(4)}`, m);
    if (lower.startsWith("fucked")) return applyCase(`f***${m.slice(4)}`, m);
    if (lower.startsWith("fucker")) return applyCase(`f***${m.slice(4)}`, m);
    if (lower === "fuck" || lower === "fucks") return applyCase(`f***${m.slice(4)}`, m);
    return maskKeepEdges(m, 1, 0);
  }],
  [/\bshit(ty|ting|ted|head|heads|show|load|loads|storm|hole|holes|s)?\b/gi, (m) => {
    const lower = m.toLowerCase();
    if (lower === "shit") return applyCase("s***", m);
    if (lower === "shits") return applyCase("s***s", m);
    if (lower === "shitty") return applyCase("s***ty", m);
    if (lower === "shitting") return applyCase("s***ting", m);
    if (lower === "shitted") return applyCase("s***ted", m);
    return maskKeepEdges(m, 1, 0);
  }],
  [/\bbitch(es|ing|ed|y)?\b/gi, (m) => {
    const lower = m.toLowerCase();
    if (lower === "bitch") return applyCase("b****", m);
    if (lower === "bitches") return applyCase("b****es", m);
    if (lower === "bitching") return applyCase("b****ing", m);
    if (lower === "bitched") return applyCase("b****ed", m);
    if (lower === "bitchy") return applyCase("b****y", m);
    return maskKeepEdges(m, 1, 0);
  }],
  [/\bbastard(s)?\b/gi, maskExact("bastard", 1, 0)],
  [/\bdamn(ed|it|s)?\b/gi, (m) => {
    const lower = m.toLowerCase();
    if (lower === "damn") return applyCase("d***", m);
    if (lower === "damned") return applyCase("d***ed", m);
    if (lower === "damnit") return applyCase("d***it", m);
    return applyCase(`d***${m.slice(4)}`, m);
  }],
  [/\bcrap(py|s)?\b/gi, (m) => {
    const lower = m.toLowerCase();
    if (lower === "crap") return applyCase("c***", m);
    return applyCase(`c***${m.slice(4)}`, m);
  }],
  [/\bass\b/gi, maskExact("ass", 1, 0)],
  [/\basses\b/gi, maskExact("asses", 1, 0)],

  // Spanish profanity (roots + common inflections, accented and unaccented)
  [/\bmierda(s)?\b/gi, maskExact("mierda", 1, 0)],
  [/\bcarajo(s)?\b/gi, maskExact("carajo", 1, 0)],
  [/\bput(a|as|o|os|ead[oa]s?|azo|azos)\b/gi, (m) => {
    const lower = m.toLowerCase();
    if (lower.length <= 5) return maskKeepEdges(m, 1, 0);
    return maskKeepEdges(m, 1, 0);
  }],
  [/\bjod(er|id[oa]s?|iendo|ieron|iste|en|e)\b/gi, maskExact("joder", 1, 0)],
  [/\bverga(s)?\b/gi, maskExact("verga", 1, 0)],
  [/\bchinga(r|da|das|do|dos|n|s|mela|melo|te)?\b/gi, maskExact("chingar", 1, 0)],
  [/\bpendej(o|os|a|as|ada|adas|erías?|erias?)\b/gi, maskExact("pendejo", 1, 0)],
  [/\bcabr[oó]n(a|as|es)?\b/gi, maskExact("cabron", 1, 0)],
  [/\bmamada(s)?\b/gi, maskExact("mamada", 1, 0)],
  [/\bculero(s|a|as)?\b/gi, maskExact("culero", 1, 0)],
  [/\bpinche(s)?\b/gi, maskExact("pinche", 1, 0)],
  [/\bhijueputa(s)?\b/gi, maskExact("hijueputa", 1, 0)],
];

// Standalone single-word test helper (strips surrounding punctuation)
function stripEdgePunctuation(raw: string): string {
  return raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

/**
 * Replaces profanity with asterisk-masked text while preserving original casing
 * and leading/trailing punctuation.
 */
export function maskProfanityText(text: string): string {
  if (!text) return text;
  let out = text;
  for (const [pattern, replacer] of PROFANITY_RULES) {
    pattern.lastIndex = 0;
    out = out.replace(pattern, replacer);
  }
  return out;
}

/**
 * Returns true if the given text contains any matched English or Spanish profanity.
 */
export function containsProfanity(text: string): boolean {
  if (!text) return false;
  for (const [pattern] of PROFANITY_RULES) {
    pattern.lastIndex = 0;
    if (pattern.test(text)) {
      return true;
    }
  }
  return false;
}

/**
 * Given word-level timestamps (`{ word, startSec, endSec }[]`), returns merged
 * `{ startSec, endSec }` windows for every matched swear word, padded on each side
 * so the spoken consonant is cleanly covered by a censor bleep.
 */
export function findProfanitySpans(
  wordsWithTimings: TimedWordInput[],
  paddingSec = 0.04
): ProfanitySpan[] {
  if (!wordsWithTimings || wordsWithTimings.length === 0) return [];

  const rawSpans: ProfanitySpan[] = [];
  for (const entry of wordsWithTimings) {
    const cleanWord = stripEdgePunctuation(entry.word);
    if (!cleanWord) continue;
    if (!containsProfanity(cleanWord)) continue;
    if (!Number.isFinite(entry.startSec) || !Number.isFinite(entry.endSec)) {
      continue;
    }
    const startSec = Math.max(0, entry.startSec - paddingSec);
    const endSec = Math.max(startSec + 0.05, entry.endSec + paddingSec);
    rawSpans.push({
      startSec: Number(startSec.toFixed(3)),
      endSec: Number(endSec.toFixed(3)),
    });
  }

  if (rawSpans.length <= 1) return rawSpans;

  // Sort and merge overlapping/adjacent spans so ffmpeg filter expressions stay clean
  rawSpans.sort((a, b) => a.startSec - b.startSec);
  const merged: ProfanitySpan[] = [{ ...rawSpans[0] }];
  for (let i = 1; i < rawSpans.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = rawSpans[i];
    if (curr.startSec <= prev.endSec + 0.02) {
      prev.endSec = Math.max(prev.endSec, curr.endSec);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}
