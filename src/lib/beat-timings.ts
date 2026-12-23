import type { BeatTiming, ElevenLabsAlignment } from "@/db/schema";

interface AlignedWord {
  norm: string;
  startSec: number;
  endSec: number;
}

function normalizeWord(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function extractAlignedWords(alignment: ElevenLabsAlignment): AlignedWord[] {
  const {
    characters,
    character_start_times_seconds: starts,
    character_end_times_seconds: ends,
  } = alignment;

  const words: AlignedWord[] = [];
  let buf = "";
  let wordStart: number | null = null;
  let wordEnd = 0;

  for (let i = 0; i < characters.length; i++) {
    const ch = characters[i] ?? "";
    const st = starts[i] ?? wordEnd;
    const en = ends[i] ?? st;

    if (/\s/.test(ch)) {
      if (buf.length > 0 && wordStart !== null) {
        const norm = normalizeWord(buf);
        if (norm.length > 0) {
          words.push({ norm, startSec: wordStart, endSec: wordEnd });
        }
        buf = "";
        wordStart = null;
      }
    } else {
      if (wordStart === null) wordStart = st;
      wordEnd = Math.max(wordEnd, en);
      buf += ch;
    }
  }

  if (buf.length > 0 && wordStart !== null) {
    const norm = normalizeWord(buf);
    if (norm.length > 0) {
      words.push({ norm, startSec: wordStart, endSec: wordEnd });
    }
  }

  return words;
}

function roundSec(val: number): number {
  return Math.round(val * 100) / 100;
}

function findSequenceStart(
  aligned: AlignedWord[],
  targetWords: string[],
  minIdx: number
): number {
  if (targetWords.length === 0 || minIdx >= aligned.length) return -1;
  const anchor = targetWords[0];
  const second = targetWords[1];

  for (let i = minIdx; i < aligned.length; i++) {
    if (aligned[i].norm === anchor) {
      if (!second || (i + 1 < aligned.length && aligned[i + 1].norm === second)) {
        return i;
      }
    }
  }
  // Fallback: single first-word match
  for (let i = minIdx; i < aligned.length; i++) {
    if (aligned[i].norm === anchor) return i;
  }
  return -1;
}

/**
 * Splits a roast script on `\n\n` paragraph breaks and maps each beat
 * to its `[startSec, endSec]` window in the ElevenLabs character alignment.
 */
export function computeBeatTimings(
  script: string,
  alignment: ElevenLabsAlignment | null | undefined
): BeatTiming[] {
  const paragraphs = script
    .split(/\n\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) return [];

  const totalChars = paragraphs.reduce((acc, p) => acc + p.length, 0) || 1;
  const alignedWords = alignment ? extractAlignedWords(alignment) : [];
  const totalDuration =
    alignment?.character_end_times_seconds?.[
      alignment.character_end_times_seconds.length - 1
    ] ??
    alignedWords[alignedWords.length - 1]?.endSec ??
    Math.max(4, Math.round(totalChars / 15));

  if (alignedWords.length === 0) {
    let cursorSec = 0;
    return paragraphs.map((text, index) => {
      const share = (text.length / totalChars) * totalDuration;
      const startSec = roundSec(cursorSec);
      const endSec = roundSec(
        index === paragraphs.length - 1
          ? totalDuration
          : Math.min(totalDuration, cursorSec + share)
      );
      cursorSec = endSec;
      return {
        index,
        text,
        startSec,
        endSec: Math.max(roundSec(startSec + 0.5), endSec),
      };
    });
  }

  let wordCursor = 0;
  let charCursor = 0;
  const rawBeats: Array<{ index: number; text: string; startSec: number; endSec: number }> = [];

  for (let index = 0; index < paragraphs.length; index++) {
    const text = paragraphs[index];
    const pWords = text
      .split(/\s+/)
      .map(normalizeWord)
      .filter(Boolean);

    const isFirst = index === 0;
    const isLast = index === paragraphs.length - 1;

    let startIdx = isFirst
      ? 0
      : findSequenceStart(alignedWords, pWords.slice(0, 3), wordCursor);

    if (startIdx === -1) {
      startIdx = Math.min(
        alignedWords.length - 1,
        Math.floor((charCursor / totalChars) * alignedWords.length)
      );
    }

    const expectedEndChar = charCursor + text.length;
    let endIdx = isLast
      ? alignedWords.length - 1
      : findSequenceStart(
          alignedWords,
          pWords.slice(-2),
          Math.min(alignedWords.length - 1, startIdx + Math.max(0, pWords.length - 4))
        );

    if (endIdx === -1 || endIdx < startIdx) {
      endIdx = Math.min(
        alignedWords.length - 1,
        Math.max(
          startIdx,
          Math.round((expectedEndChar / totalChars) * alignedWords.length) - 1
        )
      );
    } else if (pWords.length >= 2 && endIdx + 1 < alignedWords.length && alignedWords[endIdx + 1]?.norm === pWords[pWords.length - 1]) {
      endIdx += 1;
    }

    const startWord = alignedWords[startIdx];
    const endWord = alignedWords[endIdx];

    const startSec = isFirst
      ? 0
      : Math.max(0, (startWord?.startSec ?? 0) - 0.1);
    const endSec = isLast
      ? totalDuration
      : Math.min(totalDuration, (endWord?.endSec ?? totalDuration) + 0.15);

    rawBeats.push({
      index,
      text,
      startSec,
      endSec: Math.max(startSec + 0.5, endSec),
    });

    wordCursor = Math.min(alignedWords.length - 1, endIdx + 1);
    charCursor = expectedEndChar;
  }

  // Ensure monotonic non-overlapping boundaries between beats
  for (let i = 1; i < rawBeats.length; i++) {
    const prev = rawBeats[i - 1];
    const curr = rawBeats[i];
    if (curr.startSec < prev.endSec) {
      const mid = (prev.endSec + curr.startSec) / 2;
      prev.endSec = mid;
      curr.startSec = mid;
    }
  }

  return rawBeats.map((b) => ({
    index: b.index,
    text: b.text,
    startSec: roundSec(b.startSec),
    endSec: roundSec(b.endSec),
  }));
}
