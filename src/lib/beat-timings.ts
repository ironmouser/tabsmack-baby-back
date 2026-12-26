import type { BeatTiming, ElevenLabsAlignment } from "@/db/schema";
import { normalizeCurrencyForTts, type TtsLocale } from "@/lib/currency-tts";

export interface TranscriptWordTiming {
  word: string;
  startSec: number;
  endSec: number;
}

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

  const flush = () => {
    if (buf.length > 0 && wordStart !== null) {
      const norm = normalizeWord(buf);
      if (norm.length > 0) {
        words.push({ norm, startSec: wordStart, endSec: wordEnd });
      }
    }
    buf = "";
    wordStart = null;
  };

  for (let i = 0; i < characters.length; i++) {
    const ch = characters[i] ?? "";

    // Strip injected SSML <break .../> tags so they never pollute word matching
    if (ch === "<") {
      const lookahead = characters.slice(i, i + 48).join("");
      const ssmlMatch = lookahead.match(/^<break\b[^>]*\/?>/i);
      if (ssmlMatch) {
        flush();
        i += ssmlMatch[0].length - 1;
        continue;
      }
    }

    const st = starts[i] ?? wordEnd;
    const en = ends[i] ?? st;

    if (/\s/.test(ch)) {
      flush();
    } else {
      if (wordStart === null) wordStart = st;
      wordEnd = Math.max(wordEnd, en);
      buf += ch;
    }
  }

  flush();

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
 * Matches against currency-normalized beat text while storing the original
 * display text (`$29.32`) in `beat.text`.
 */
export function computeBeatTimings(
  script: string,
  alignment: ElevenLabsAlignment | null | undefined,
  locale: TtsLocale = "en"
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
  const alignmentHasLiteralCurrency = Boolean(
    alignment?.characters?.includes("$")
  );
  const rawBeats: Array<{ index: number; text: string; startSec: number; endSec: number }> = [];

  for (let index = 0; index < paragraphs.length; index++) {
    const text = paragraphs[index];
    const spokenText = alignmentHasLiteralCurrency
      ? text
      : normalizeCurrencyForTts(text, locale);
    const pWords = spokenText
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
          Math.min(
            alignedWords.length - 1,
            startIdx + Math.max(0, pWords.length - 8)
          )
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

/**
 * Maps every whitespace-delimited word in `script` to `[startSec, endSec]`
 * using ElevenLabs character alignment (with beat-bounded proportional fallback).
 * Expands display currency tokens (`$29.32`) into spoken words when matching
 * alignment so timestamps remain accurately synced across expanded amounts.
 */
export function computeTranscriptWordTimings(
  script: string,
  alignment: ElevenLabsAlignment | null | undefined,
  beatTimings?: BeatTiming[] | null,
  locale: TtsLocale = "en"
): TranscriptWordTiming[] {
  const paragraphs = script
    .split(/\n\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) return [];

  const alignedWords = alignment ? extractAlignedWords(alignment) : [];
  const beats =
    beatTimings && beatTimings.length > 0
      ? beatTimings
      : computeBeatTimings(script, alignment, locale);

  const result: TranscriptWordTiming[] = [];
  let alignedCursor = 0;

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const pText = paragraphs[pIdx];
    const beat = beats[pIdx];
    const beatStart = beat?.startSec ?? 0;
    const beatEnd = beat?.endSec ?? Math.max(beatStart + 1, 4);
    const beatDur = Math.max(0.2, beatEnd - beatStart);

    const rawWords = pText.split(/\s+/).filter(Boolean);
    if (rawWords.length === 0) continue;

    if (alignedWords.length === 0) {
      const step = beatDur / rawWords.length;
      for (let wIdx = 0; wIdx < rawWords.length; wIdx++) {
        const s = beatStart + wIdx * step;
        const e =
          wIdx === rawWords.length - 1 ? beatEnd : beatStart + (wIdx + 1) * step;
        result.push({
          word: rawWords[wIdx],
          startSec: roundSec(s),
          endSec: roundSec(Math.max(s + 0.05, e)),
        });
      }
      continue;
    }

    // Advance alignedCursor to the start of this beat window
    while (
      alignedCursor < alignedWords.length - 1 &&
      alignedWords[alignedCursor].endSec < beatStart - 0.15
    ) {
      alignedCursor++;
    }

    for (let wIdx = 0; wIdx < rawWords.length; wIdx++) {
      const rawWord = rawWords[wIdx];
      const rawNorm = normalizeWord(rawWord);
      const expandedNorms = normalizeCurrencyForTts(rawWord, locale)
        .split(/\s+/)
        .map(normalizeWord)
        .filter(Boolean);
      const isExpandedCurrency =
        expandedNorms.length > 1 ||
        (expandedNorms.length === 1 && expandedNorms[0] !== rawNorm);

      let matchedStartIdx = -1;
      let matchedEndIdx = -1;
      const searchLimit = Math.min(alignedWords.length, alignedCursor + 14);

      if (isExpandedCurrency && expandedNorms.length > 0) {
        // Support both currency-normalized TTS alignments ("28 dollars and 58 cents")
        // and pre-existing literal currency alignments ("$28.58" -> "2858").
        for (let k = alignedCursor; k < searchLimit; k++) {
          if (
            expandedNorms.length >= 2 &&
            k + 1 < alignedWords.length &&
            alignedWords[k].norm === expandedNorms[0] &&
            alignedWords[k + 1].norm === expandedNorms[1]
          ) {
            matchedStartIdx = k;
            matchedEndIdx = k + 1;
            let probe = k + 2;
            for (let eIdx = 2; eIdx < expandedNorms.length; eIdx++) {
              if (
                probe < alignedWords.length &&
                alignedWords[probe].norm === expandedNorms[eIdx]
              ) {
                matchedEndIdx = probe;
                probe++;
              } else {
                break;
              }
            }
            break;
          }
          if (rawNorm.length > 0 && alignedWords[k].norm === rawNorm) {
            matchedStartIdx = k;
            matchedEndIdx = k;
            break;
          }
        }
      } else if (rawNorm.length > 0) {
        for (let k = alignedCursor; k < searchLimit; k++) {
          if (alignedWords[k].norm === rawNorm) {
            matchedStartIdx = k;
            matchedEndIdx = k;
            break;
          }
        }
      }

      if (matchedStartIdx !== -1 && matchedEndIdx !== -1) {
        const startWord = alignedWords[matchedStartIdx];
        const endWord = alignedWords[matchedEndIdx];
        result.push({
          word: rawWord,
          startSec: roundSec(Math.max(0, startWord.startSec)),
          endSec: roundSec(Math.max(startWord.startSec + 0.05, endWord.endSec)),
        });
        alignedCursor = matchedEndIdx + 1;
      } else {
        const frac = wIdx / rawWords.length;
        const nextFrac = (wIdx + 1) / rawWords.length;
        const s = beatStart + frac * beatDur;
        const e = beatStart + nextFrac * beatDur;
        result.push({
          word: rawWord,
          startSec: roundSec(s),
          endSec: roundSec(Math.max(s + 0.05, e)),
        });
      }
    }
  }

  return result;
}
