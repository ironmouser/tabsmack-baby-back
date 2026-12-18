import type { HydratedBanterEvent } from "@/lib/receipt-data";

export interface ReelQuoteOption {
  id: string;
  authorName: string;
  text: string;
  reactionEmoji: string;
  reactionCount: number;
  hotScore: number;
}

const ROAST_EVENT_TYPES = new Set([
  "table_roast",
  "cash_roast",
  "unclaimed_interrogation",
  "mic_drop",
]);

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
 * standalone quotes (~12-26 words) so every Quote Swapper option fits both SmackShot and RoastReel.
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

  return chunks.slice(0, 6);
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
 * Extracts and ranks swappable Roast quotes and Clap Back quotes from table banter,
 * plus whether the Step A sticky trigger ("Capture the Table Reel") condition is met.
 */
export function buildReelQuoteCatalog(banter: HydratedBanterEvent[]): {
  roasts: ReelQuoteOption[];
  clapBacks: ReelQuoteOption[];
  shouldShowStickyTrigger: boolean;
} {
  const roasts: ReelQuoteOption[] = [];
  const clapBacks: ReelQuoteOption[] = [];
  let hasAnyRoast = false;
  let hasFireOrSkullClapBack = false;

  for (const event of banter) {
    const rx = summarizeReactions(event);

    if (ROAST_EVENT_TYPES.has(event.type)) {
      hasAnyRoast = true;
      const snippets = splitLongRoastIntoQuotes(event.content);
      snippets.forEach((snippet, idx) => {
        roasts.push({
          id: `roast-${event.id}-${idx}`,
          authorName: event.authorName,
          text: snippet,
          reactionEmoji: rx.emoji,
          reactionCount: rx.totalCount,
          hotScore: rx.fireSkullCount * 3 + rx.totalCount + (idx === 0 ? 1 : 0),
        });
      });
    } else if (event.type === "clap_back") {
      if (rx.fireSkullCount > 0) {
        hasFireOrSkullClapBack = true;
      }
      clapBacks.push({
        id: `clap-${event.id}`,
        authorName: event.authorName,
        text: event.content.trim(),
        reactionEmoji: rx.emoji,
        reactionCount: rx.totalCount,
        hotScore: rx.fireSkullCount * 3 + rx.totalCount,
      });
    }
  }

  roasts.sort((a, b) => b.hotScore - a.hotScore);
  clapBacks.sort((a, b) => b.hotScore - a.hotScore);

  return {
    roasts,
    clapBacks,
    shouldShowStickyTrigger: hasAnyRoast && hasFireOrSkullClapBack,
  };
}
