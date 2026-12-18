/**
 * Shared client/server profanity masker for "Social-Safe (Mask Profanity)" mode.
 * Masks harsh English and Spanish swear words (`f***`, `s***`, `m*****`) while
 * preserving surrounding punctuation and word length/cadence so ElevenLabs
 * word-level timestamps remain 1:1 aligned.
 */

const PROFANITY_PATTERNS: Array<[RegExp, (match: string) => string]> = [
  [/\bmotherfuck(er|ers|ing)?\b/gi, (m) => `${m[0]}***f***${m.slice(10)}`],
  [/\bbullshit(s|ting)?\b/gi, (m) => `${m.slice(0, 4)}s***${m.slice(8)}`],
  [/\bfuck(ed|er|ers|ing|s)?\b/gi, (m) => `${m[0]}***${m.slice(4)}`],
  [/\bshit(s|ty|ting|head|heads)?\b/gi, (m) => `${m[0]}***${m.slice(4)}`],
  [/\basshole(s)?\b/gi, (m) => `${m[0]}**hole${m.slice(7)}`],
  [/\bbitch(es|ing|y)?\b/gi, (m) => `${m[0]}****${m.slice(5)}`],
  [/\bbastard(s)?\b/gi, (m) => `${m[0]}******${m.slice(7)}`],
  [/\bdamn(ed|it)?\b/gi, (m) => `${m[0]}***${m.slice(4)}`],
  [/\bass\b/gi, (m) => `${m[0]}**`],
  // Spanish profanity
  [/\bmierda(s)?\b/gi, (m) => `${m[0]}*****${m.slice(6)}`],
  [/\bcabr[oó]n(es|a|as)?\b/gi, (m) => `${m[0]}*****${m.slice(6)}`],
  [/\bpendej(o|os|a|as|ada|adas)\b/gi, (m) => `${m[0]}*****${m.slice(6)}`],
  [/\bcarajo(s)?\b/gi, (m) => `${m[0]}*****${m.slice(6)}`],
  [/\bjoder\b/gi, (m) => `${m[0]}****`],
  [/\bmamada(s)?\b/gi, (m) => `${m[0]}*****${m.slice(6)}`],
  [/\bput(a|as|o|os)\b/gi, (m) => `${m[0]}***${m.slice(4)}`],
  [/\bchinga(da|das|do|dos|r|n)?\b/gi, (m) => `${m[0]}*****${m.slice(6)}`],
];

export function maskProfanity(input: string): string {
  let out = input;
  for (const [pattern, replacer] of PROFANITY_PATTERNS) {
    out = out.replace(pattern, replacer);
  }
  return out;
}
