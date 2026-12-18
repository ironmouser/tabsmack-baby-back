import type { HydratedBanterEvent } from "@/lib/receipt-data";

export interface ReelQuoteOption {
  id: string;
  authorName: string;
  text: string;
  reactionEmoji: string;
  reactionCount: number;
  hotScore: number;
  estimatedDurationSec: number;
  approxStartOffsetSec: number;
  isFullRoast?: boolean;
}

export type ReelMomentPreset = "highlight" | "full" | "clapback" | "custom";

const ROAST_EVENT_TYPES = new Set([
  "table_roast",
  "cash_roast",
  "unclaimed_interrogation",
  "mic_drop",
]);

/**
 * Estimates spoken duration in whole seconds for ElevenLabs comedy cadence (~2.45 words/sec).
 */
export function estimateSpeechSeconds(
  text: string,
  minSec = 3,
  maxSec = 55
): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words === 0) return minSec;
  const raw = Math.round(words / 2.45 + 0.6);
  return Math.max(minSec, Math.min(maxSec, raw));
}

/**
 * Formats seconds as `M:SS` (e.g., `0:04`, `0:15`, `0:45`).
 */
export function formatClipTimestamp(seconds: number): string {
  const clamped = Math.max(0, Math.round(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

/**
 * Caps a roast quote at `maxWords` words for clean 3-line display on 1080x1350 SmackShot cards.
 */
export function capRoastWords(text: string, maxWords = 22): string {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length <= maxWords) {
    return tokens.join(" ");
  }
  const sliced = tokens.slice(0, maxWords).join(" ").replace(/[,:;]+$/, "");
  return `${sliced}...`;
}

/**
 * Splits a long multi-sentence persona roast (100-130 words) into punchy 1-2 sentence
 * standalone quotes (~12-26 words) so every scannable quote card fits both SmackShot and RoastReel.
 */
function splitLongRoastIntoQuotes(content: string): string[] {
  const trimmed = content.trim();
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  if (wordCount <= 28) {
    return trimmed ? [trimmed] : [];
  }

  const sentences = trimmed
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  if (sentences.length <= 1) {
    return [capRoastWords(trimmed, 24)];
  }

  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    const combined = current ? `${current} ${sentence}` : sentence;
    const combinedWords = combined.split(/\s+/).length;
    if (current && combinedWords > 24) {
      chunks.push(current);
      current = sentence;
    } else {
      current = combined;
    }
  }
  if (current) {
    chunks.push(current);
  }

  return chunks.slice(0, 8);
}

function summarizeReactions(event: HydratedBanterEvent): {
  emoji: string;
  totalCount: number;
  fireSkullCount: number;
} {
  let totalCount = 0;
  let fireSkullCount = 0;
  let topEmoji = "🔥";
  let topEmojiCount = 0;

  for (const r of event.reactions) {
    totalCount += r.count;
    if (r.emoji === "🔥" || r.emoji === "💀") {
      fireSkullCount += r.count;
    }
    if (r.count > topEmojiCount) {
      topEmojiCount = r.count;
      topEmoji = r.emoji;
    }
  }

  return { emoji: topEmoji, totalCount, fireSkullCount };
}

/**
 * Extracts and ranks scannable Roast punchline cards, Full Roast option, and Clap Back cards
 * from table banter, plus whether the sticky trigger ("Capture the Table Reel") condition is met.
 */
export function buildReelQuoteCatalog(
  banter: HydratedBanterEvent[],
  fullRoastScript?: string | null
): {
  roasts: ReelQuoteOption[];
  fullRoast: ReelQuoteOption | null;
  clapBacks: ReelQuoteOption[];
  shouldShowStickyTrigger: boolean;
} {
  const roasts: ReelQuoteOption[] = [];
  const clapBacks: ReelQuoteOption[] = [];
  let hasAnyRoast = false;
  let hasFireOrSkullClapBack = false;
  let longestRoastEvent: {
    authorName: string;
    text: string;
    emoji: string;
    totalCount: number;
    hotScore: number;
  } | null = null;

  for (const event of banter) {
    const rx = summarizeReactions(event);

    if (ROAST_EVENT_TYPES.has(event.type)) {
      hasAnyRoast = true;
      const cleanEventText = event.content.trim();
      const hotBase = rx.fireSkullCount * 3 + rx.totalCount;

      if (
        cleanEventText &&
        (!longestRoastEvent ||
          cleanEventText.length > longestRoastEvent.text.length)
      ) {
        longestRoastEvent = {
          authorName: event.authorName,
          text: cleanEventText,
          emoji: rx.emoji,
          totalCount: rx.totalCount,
          hotScore: hotBase,
        };
      }

      const snippets = splitLongRoastIntoQuotes(cleanEventText);
      let cumulativeSec = 0;
      snippets.forEach((snippet, idx) => {
        const dur = estimateSpeechSeconds(snippet, 4, 22);
        roasts.push({
          id: `roast-${event.id}-${idx}`,
          authorName: event.authorName,
          text: snippet,
          reactionEmoji: rx.emoji,
          reactionCount: rx.totalCount,
          hotScore: hotBase + (idx === 0 ? 1 : 0),
          estimatedDurationSec: dur,
          approxStartOffsetSec: cumulativeSec,
        });
        cumulativeSec += dur;
      });
    } else if (event.type === "clap_back") {
      if (rx.fireSkullCount > 0) {
        hasFireOrSkullClapBack = true;
      }
      const text = event.content.trim();
      clapBacks.push({
        id: `clap-${event.id}`,
        authorName: event.authorName,
        text,
        reactionEmoji: rx.emoji,
        reactionCount: rx.totalCount,
        hotScore: rx.fireSkullCount * 3 + rx.totalCount,
        estimatedDurationSec: estimateSpeechSeconds(text, 3, 14),
        approxStartOffsetSec: 0,
      });
    }
  }

  roasts.sort((a, b) => b.hotScore - a.hotScore);
  clapBacks.sort((a, b) => b.hotScore - a.hotScore);

  const candidateFullText =
    (fullRoastScript && fullRoastScript.trim()) ||
    longestRoastEvent?.text ||
    "";
  const candidateWordCount = candidateFullText
    .split(/\s+/)
    .filter(Boolean).length;

  const fullRoast: ReelQuoteOption | null =
    candidateWordCount > 24
      ? {
          id: "full-table-roast",
          authorName: longestRoastEvent?.authorName ?? "TabSmack AI",
          text: candidateFullText,
          reactionEmoji: longestRoastEvent?.emoji ?? "🔥",
          reactionCount: longestRoastEvent?.totalCount ?? 0,
          hotScore: (longestRoastEvent?.hotScore ?? 0) + 2,
          estimatedDurationSec: estimateSpeechSeconds(candidateFullText, 18, 52),
          approxStartOffsetSec: 0,
          isFullRoast: true,
        }
      : roasts[0] ?? null;

  return {
    roasts,
    fullRoast,
    clapBacks,
    shouldShowStickyTrigger: hasAnyRoast && hasFireOrSkullClapBack,
  };
}
