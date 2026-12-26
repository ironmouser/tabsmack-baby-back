/**
 * Pure client/server-safe helper to normalize currency amounts for ElevenLabs TTS
 * without mutating stored or displayed UI/caption text.
 *
 * Examples:
 * - en: "$29.32" -> "29 dollars and 32 cents", "$0.56" -> "56 cents", "$20.00" -> "20 dollars"
 * - es: "$29.32" -> "29 dólares con 32 centavos", "$0.56" -> "56 centavos", "$20.00" -> "20 dólares"
 */

export type TtsLocale = "en" | "es";

const CURRENCY_REGEX = /\$(\d{1,3}(?:,\d{3})*|\d+)(?:\.(\d{1,2}))?(?!\d)/g;

export function formatCurrencyAmountForTts(
  dollars: number,
  cents: number,
  locale: TtsLocale
): string {
  if (locale === "es") {
    if (dollars === 0 && cents > 0) {
      return `${cents} ${cents === 1 ? "centavo" : "centavos"}`;
    }
    if (dollars > 0 && cents === 0) {
      return `${dollars} ${dollars === 1 ? "dólar" : "dólares"}`;
    }
    if (dollars > 0 && cents > 0) {
      return `${dollars} ${dollars === 1 ? "dólar" : "dólares"} con ${cents} ${cents === 1 ? "centavo" : "centavos"}`;
    }
    return "0 dólares";
  }

  // English (default)
  if (dollars === 0 && cents > 0) {
    return `${cents} ${cents === 1 ? "cent" : "cents"}`;
  }
  if (dollars > 0 && cents === 0) {
    return `${dollars} ${dollars === 1 ? "dollar" : "dollars"}`;
  }
  if (dollars > 0 && cents > 0) {
    return `${dollars} ${dollars === 1 ? "dollar" : "dollars"} and ${cents} ${cents === 1 ? "cent" : "cents"}`;
  }
  return "0 dollars";
}

/**
 * Replaces `$X`, `$X.Y`, `$X.YY`, and comma-grouped `$1,250.05` amounts with
 * natural spoken currency text for the given locale while preserving surrounding
 * punctuation.
 */
export function normalizeCurrencyForTts(
  text: string,
  locale: TtsLocale = "en"
): string {
  if (!text || !text.includes("$")) {
    return text;
  }

  return text.replace(
    CURRENCY_REGEX,
    (_fullMatch, dollarPart: string, centPart?: string) => {
      const dollars = Number.parseInt(dollarPart.replace(/,/g, ""), 10);
      const cents = centPart
        ? Number.parseInt(centPart.padEnd(2, "0"), 10)
        : 0;
      if (!Number.isFinite(dollars) || !Number.isFinite(cents)) {
        return _fullMatch;
      }
      return formatCurrencyAmountForTts(dollars, cents, locale);
    }
  );
}

/**
 * Collapses spoken currency phrases produced by `normalizeCurrencyForTts` back
 * into compact `$29.32` / `$20` / `$0.56` display tokens for burned-in captions,
 * keeping each token's `[start, end]` spanning the entire spoken phrase.
 */
export function collapseSpokenCurrencyWords<
  T extends { word: string; start: number; end: number },
>(words: T[]): T[] {
  if (words.length === 0) return words;

  const splitPunct = (raw: string) => {
    const leadMatch = raw.match(/^([^\p{L}\p{N}$]+)/u);
    const lead = leadMatch ? leadMatch[1] : "";
    const rest = raw.slice(lead.length);
    const trailMatch = rest.match(/([^\p{L}\p{N}]+)$/u);
    const trail = trailMatch ? trailMatch[1] : "";
    const core = trail ? rest.slice(0, rest.length - trail.length) : rest;
    return { lead, core, trail };
  };

  const isInt = (s: string) => /^\d+$/.test(s);
  const isDollarUnit = (s: string) =>
    /^(dollars?|d[oó]lares|d[oó]lar)$/i.test(s);
  const isCentUnit = (s: string) => /^(cents?|centavos?)$/i.test(s);
  const isAndConj = (s: string) => /^(and|con)$/i.test(s);
  const formatDollars = (dStr: string) => {
    const n = Number.parseInt(dStr, 10);
    return Number.isFinite(n) && n >= 1000 ? n.toLocaleString("en-US") : dStr;
  };

  const out: T[] = [];
  let i = 0;

  while (i < words.length) {
    const w0 = splitPunct(words[i].word);

    // Pattern 1: "<dollars> dollars and <cents> cents" (5 tokens)
    if (i + 4 < words.length && isInt(w0.core)) {
      const w1 = splitPunct(words[i + 1].word);
      const w2 = splitPunct(words[i + 2].word);
      const w3 = splitPunct(words[i + 3].word);
      const w4 = splitPunct(words[i + 4].word);
      if (
        !w0.trail &&
        isDollarUnit(w1.core) &&
        !w1.trail &&
        isAndConj(w2.core) &&
        !w2.trail &&
        isInt(w3.core) &&
        !w3.trail &&
        isCentUnit(w4.core)
      ) {
        const centsPadded = w3.core.padStart(2, "0");
        out.push({
          ...words[i],
          word: `${w0.lead}$${formatDollars(w0.core)}.${centsPadded}${w4.trail}`,
          start: words[i].start,
          end: words[i + 4].end,
        });
        i += 5;
        continue;
      }
    }

    // Pattern 2: "<dollars> dollar(s)" or "<cents> cent(s)" (2 tokens)
    if (i + 1 < words.length && isInt(w0.core) && !w0.trail) {
      const w1 = splitPunct(words[i + 1].word);
      if (isDollarUnit(w1.core)) {
        out.push({
          ...words[i],
          word: `${w0.lead}$${formatDollars(w0.core)}${w1.trail}`,
          start: words[i].start,
          end: words[i + 1].end,
        });
        i += 2;
        continue;
      }
      if (isCentUnit(w1.core)) {
        const centsPadded = w0.core.padStart(2, "0");
        out.push({
          ...words[i],
          word: `${w0.lead}$0.${centsPadded}${w1.trail}`,
          start: words[i].start,
          end: words[i + 1].end,
        });
        i += 2;
        continue;
      }
    }

    out.push(words[i]);
    i++;
  }

  return out;
}
