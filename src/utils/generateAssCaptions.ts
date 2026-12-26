import type { ElevenLabsAlignment } from "@/db/schema";
import { collapseSpokenCurrencyWords } from "@/lib/currency-tts";
import { maskProfanityText } from "@/lib/profanity-censor";

export interface TimedWord {
  word: string;
  start: number;
  end: number;
}

export type CaptionSpeakerStyle = "RoastStyle" | "ClapBackStyle";

export interface AssCaptionSegment {
  style: CaptionSpeakerStyle;
  alignment: ElevenLabsAlignment;
  offsetSeconds?: number;
  socialSafe?: boolean;
}

export interface AssTrimWindow {
  startSec: number;
  endSec: number;
}

/**
 * Strips `{`, `}`, `\`, and control characters from user/AI text so user-typed
 * clap backs can NEVER break or inject ASS override tags (`{\...}` or `\N`).
 */
export function sanitizeAssText(raw: string): string {
  return raw
    .replace(/[{}\\]/g, "")
    .replace(/[\r\n\t]+/g, " ")
    .trim();
}

/**
 * Groups ElevenLabs character-level timestamps into word-level `{ word, start, end }` tokens,
 * applying `offsetSeconds`, ASS tag sanitization, and optional Social-Safe profanity masking
 * while preserving exact word start/end timestamps.
 */
export function groupCharactersIntoWords(
  alignment: ElevenLabsAlignment,
  options?: { offsetSeconds?: number; socialSafe?: boolean }
): TimedWord[] {
  const offset = options?.offsetSeconds ?? 0;
  const socialSafe = Boolean(options?.socialSafe);
  const chars = alignment.characters ?? [];
  const starts = alignment.character_start_times_seconds ?? [];
  const ends = alignment.character_end_times_seconds ?? [];

  const words: TimedWord[] = [];
  let currentChars = "";
  let wordStart: number | null = null;
  let wordEnd = 0;

  const flushWord = () => {
    if (!currentChars) return;
    let cleaned = sanitizeAssText(currentChars);
    if (socialSafe && cleaned) {
      cleaned = maskProfanityText(cleaned);
    }
    if (cleaned && wordStart !== null) {
      const start = Math.max(0, wordStart + offset);
      const end = Math.max(start + 0.06, wordEnd + offset);
      words.push({ word: cleaned, start, end });
    }
    currentChars = "";
    wordStart = null;
    wordEnd = 0;
  };

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i] ?? "";

    // Strip SSML <break .../> tags injected for TTS pacing so they never appear in captions
    if (ch === "<") {
      const lookahead = chars.slice(i, i + 48).join("");
      const ssmlMatch = lookahead.match(/^<break\b[^>]*\/?>/i);
      if (ssmlMatch) {
        flushWord();
        i += ssmlMatch[0].length - 1;
        continue;
      }
    }

    const chStart = Number.isFinite(starts[i]) ? starts[i] : wordEnd;
    const chEnd = Number.isFinite(ends[i]) ? ends[i] : chStart + 0.05;

    if (/\s/.test(ch)) {
      flushWord();
      continue;
    }

    if (wordStart === null) {
      wordStart = chStart;
    }
    currentChars += ch;
    wordEnd = Math.max(wordEnd, chEnd);
  }

  flushWord();
  return collapseSpokenCurrencyWords(words);
}

/**
 * Chunks timed words into punchy 3-4 word lines (~18-24 chars per line) so kinetic
 * captions stay bold and readable inside the 9:16 center safe zone.
 */
export function chunkTimedWords(
  words: TimedWord[],
  maxWords = 4,
  targetMaxChars = 22
): TimedWord[][] {
  const chunks: TimedWord[][] = [];
  let current: TimedWord[] = [];
  let currentLen = 0;

  for (const token of words) {
    const nextLen =
      current.length === 0
        ? token.word.length
        : currentLen + 1 + token.word.length;

    const exceedsLimits =
      current.length >= maxWords ||
      (current.length > 0 && nextLen > targetMaxChars);

    if (exceedsLimits) {
      chunks.push(current);
      current = [token];
      currentLen = token.word.length;
    } else {
      current.push(token);
      currentLen = nextLen;
    }

    // Break naturally after strong sentence-ending punctuation if >= 2 words
    if (current.length >= 2 && /[.!?]["')]*$/.test(token.word)) {
      chunks.push(current);
      current = [];
      currentLen = 0;
    }
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks;
}

/**
 * Formats seconds into ASS timestamp `H:MM:SS.CC` (centiseconds).
 */
export function formatAssTime(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const totalCs = Math.round(clamped * 100);
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const sec = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const min = totalMin % 60;
  const hr = Math.floor(totalMin / 60);

  return `${hr}:${String(min).padStart(2, "0")}:${String(sec).padStart(
    2,
    "0"
  )}.${String(cs).padStart(2, "0")}`;
}

/**
 * Generates a full 1080x1920 `.ass` subtitle script with TikTok-style word-by-word
 * kinetic highlights synced to ElevenLabs timestamps.
 *
 * - `RoastStyle`: Bold white text, thick black outline (Outline=6, Shadow=2),
 *   active-word highlight in bright yellow (`&H0000E5FF&` BGR)
 * - `ClapBackStyle`: Bold white text, thick black outline (Outline=6, Shadow=2),
 *   active-word highlight in vibrant coral (`&H006B6BFF&` BGR)
 * - Positioned safely inside the 9:16 center safe zone (`Alignment=2, MarginV=520`,
 *   well clear of top 250px and bottom 320px overlays).
 */
export function generateAssCaptions(
  segments: AssCaptionSegment[],
  fontFamily = "Montserrat ExtraBold",
  trimWindow?: AssTrimWindow
): string {
  const hasValidTrim =
    Boolean(trimWindow) &&
    Number.isFinite(trimWindow!.startSec) &&
    Number.isFinite(trimWindow!.endSec) &&
    trimWindow!.endSec > Math.max(0, trimWindow!.startSec) + 0.2;
  const trimStart = hasValidTrim ? Math.max(0, trimWindow!.startSec) : 0;
  const trimEnd = hasValidTrim ? trimWindow!.endSec : Infinity;
  const trimDuration = hasValidTrim ? trimEnd - trimStart : Infinity;

  const header = `[Script Info]
Title: TabSmack RoastReel Kinetic Captions
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: RoastStyle,${fontFamily},74,&H00FFFFFF,&H0000E5FF,&H00000000,&H80000000,-1,0,0,0,100,100,1,0,1,6,2,2,96,96,520,1
Style: ClapBackStyle,${fontFamily},70,&H00FFFFFF,&H006B6BFF,&H00000000,&H80000000,-1,0,0,0,100,100,1,0,1,6,2,2,96,96,520,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text`;

  const dialogueLines: string[] = [];

  const preparedChunks: Array<{
    style: CaptionSpeakerStyle;
    highlightBgr: string;
    words: TimedWord[];
  }> = [];

  for (const seg of segments) {
    const rawWords = groupCharactersIntoWords(seg.alignment, {
      offsetSeconds: seg.offsetSeconds ?? 0,
      socialSafe: seg.socialSafe,
    });
    const words = hasValidTrim
      ? rawWords
          .filter((w) => w.end > trimStart + 0.03 && w.start < trimEnd - 0.03)
          .map((w) => {
            const start = Math.max(0, w.start - trimStart);
            const end = Math.min(
              trimDuration,
              Math.max(start + 0.06, w.end - trimStart)
            );
            return { word: w.word, start, end };
          })
      : rawWords;

    const chunks = chunkTimedWords(words);
    const highlightBgr =
      seg.style === "ClapBackStyle" ? "&H006B6BFF&" : "&H0000E5FF&";

    for (const chunk of chunks) {
      if (chunk.length > 0) {
        preparedChunks.push({
          style: seg.style,
          highlightBgr,
          words: chunk,
        });
      }
    }
  }

  for (let c = 0; c < preparedChunks.length; c++) {
    const chunk = preparedChunks[c];
    const nextChunkStart = Math.min(
      preparedChunks[c + 1]?.words[0]?.start ?? Infinity,
      trimDuration
    );

    for (let w = 0; w < chunk.words.length; w++) {
      const current = chunk.words[w];
      const nextWordInChunk = chunk.words[w + 1];

      const intervalStart = current.start;
      let intervalEnd = nextWordInChunk
        ? Math.max(current.end, nextWordInChunk.start)
        : Math.min(current.end + 0.16, nextChunkStart);

      if (intervalEnd <= intervalStart) {
        intervalEnd = intervalStart + 0.08;
      }
      if (intervalEnd > nextChunkStart) {
        intervalEnd = nextChunkStart;
      }
      if (intervalEnd <= intervalStart) {
        continue;
      }

      const renderedLine = chunk.words
        .map((token, idx) => {
          const upper = token.word.toUpperCase();
          if (idx === w) {
            return `{\\1c${chunk.highlightBgr}\\fscx112\\fscy112}${upper}{\\r}`;
          }
          return upper;
        })
        .join(" ");

      dialogueLines.push(
        `Dialogue: 0,${formatAssTime(intervalStart)},${formatAssTime(
          intervalEnd
        )},${chunk.style},,0,0,0,,${renderedLine}`
      );
    }
  }

  return `${header}\n${dialogueLines.join("\n")}\n`;
}
