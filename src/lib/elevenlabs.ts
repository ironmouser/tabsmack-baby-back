import "server-only";

import type { ElevenLabsAlignment } from "@/db/schema";
import { normalizeCurrencyForTts, type TtsLocale } from "@/lib/currency-tts";
import type { AppLocale } from "@/lib/i18n";
import type { ElevenLabsVoiceSettings } from "@/lib/personas-server";

export { normalizeCurrencyForTts };

interface ElevenLabsWithTimestampsResponse {
  audio_base64: string;
  alignment?: ElevenLabsAlignment | null;
  normalized_alignment?: ElevenLabsAlignment | null;
}

function buildFallbackAlignment(
  text: string,
  approxDurationSec = 3.5
): ElevenLabsAlignment {
  const chars = Array.from(text);
  if (chars.length === 0) {
    return {
      characters: [],
      character_start_times_seconds: [],
      character_end_times_seconds: [],
    };
  }
  const step = Math.max(0.03, approxDurationSec / chars.length);
  const starts: number[] = [];
  const ends: number[] = [];
  for (let i = 0; i < chars.length; i++) {
    starts.push(Number((i * step).toFixed(3)));
    ends.push(Number(((i + 1) * step).toFixed(3)));
  }
  return {
    characters: chars,
    character_start_times_seconds: starts,
    character_end_times_seconds: ends,
  };
}

const DEFAULT_ELEVENLABS_MODEL_ID = "eleven_turbo_v2_5";
const DINER_CALLOUT_BREAK_TAG = '<break time="0.35s" />';
const LIST_CONJUNCTIONS = new Set(["and", "or", "y", "o", "e", "u", "ni"]);

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Formats roast text for ElevenLabs TTS by adding a short SSML pause after
 * direct diner-name callouts followed by a comma (e.g., "Dave, you..." ->
 * "Dave, <break time=\"0.35s\" /> you...") while skipping comma-separated lists
 * of names and keeping the UI-stored script clean.
 */
export function formatTextForElevenLabsTts(
  text: string,
  dinerNames?: string[]
): string {
  const cleaned = text.replace(/\s*\u2014\s*/g, ", ").trim();
  if (!cleaned || !dinerNames || dinerNames.length === 0) {
    return cleaned;
  }

  const uniqueNames = Array.from(
    new Set(
      dinerNames
        .map((name) => name.trim())
        .filter((name) => name.length >= 2)
    )
  ).sort((a, b) => b.length - a.length);

  if (uniqueNames.length === 0) {
    return cleaned;
  }

  const lowerNames = new Set(uniqueNames.map((n) => n.toLowerCase()));
  const namesPattern = uniqueNames.map(escapeRegExp).join("|");
  const calloutRegex = new RegExp(
    `(^|[\\s"'(\u00BF\u00A1])(${namesPattern}),\\s+(?!<break\\b)([^\\s,.;:!?]+)`,
    "giu"
  );

  return cleaned.replace(
    calloutRegex,
    (fullMatch, prefix: string, matchedName: string, nextWord: string) => {
      const normalizedNext = nextWord
        .toLowerCase()
        .replace(/^["'(\u00BF\u00A1]+|["'),.;:!?]+$/g, "");
      if (
        !normalizedNext ||
        LIST_CONJUNCTIONS.has(normalizedNext) ||
        lowerNames.has(normalizedNext)
      ) {
        return fullMatch;
      }
      return `${prefix}${matchedName}, ${DINER_CALLOUT_BREAK_TAG} ${nextWord}`;
    }
  );
}

/**
 * Converts a beats array (or a transcript string with \n\n paragraph breaks) into
 * spoken beat pauses and appends a trailing pause token to the TTS payload only
 * (never stored in the DB or displayed in the UI) so ElevenLabs paces diner
 * pivots and finishes with natural vocal decay.
 */
export function prepareTtsScript(
  scriptOrBeats: string | string[],
  modelId: string,
  locale: TtsLocale = "en"
): string {
  const rawBeats = Array.isArray(scriptOrBeats)
    ? scriptOrBeats
    : scriptOrBeats.replace(/\r\n?/g, "\n").split(/\n{2,}/);

  const beats = rawBeats
    .map((beat) =>
      normalizeCurrencyForTts(
        beat
          .replace(/\r\n?/g, "\n")
          .replace(/\n/g, " ")
          .replace(/ {2,}/g, " ")
          .trim(),
        locale
      )
    )
    .filter((beat) => beat.length > 0);

  if (beats.length === 0) {
    return "";
  }

  const normalizedModel = modelId.trim().toLowerCase();
  const isV3 =
    normalizedModel === "eleven_v3" || normalizedModel.startsWith("eleven_v3_");

  const beatPause = isV3 ? " [pause] " : ' <break time="0.6s" /> ';
  let prepared = beats.join(beatPause);

  if (!/[.!?]$/.test(prepared)) {
    prepared += ".";
  }

  if (isV3) {
    return `${prepared} [pause]`;
  }

  return `${prepared} <break time="0.8s" />`;
}

/**
 * Calls ElevenLabs (`eleven_turbo_v2_5` by default) via `/with-timestamps` so we obtain
 * both the MP3 audio buffer and character-level alignment timestamps in a single API call.
 */
export async function synthesizeElevenLabsWithTimestamps(params: {
  voiceId: string;
  text: string;
  locale: AppLocale;
  voiceSettings: ElevenLabsVoiceSettings;
  dinerNames?: string[];
}): Promise<{
  buffer: Buffer;
  alignment: ElevenLabsAlignment;
  estimatedDurationSec: number;
}> {
  const elevenLabsKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!elevenLabsKey || !params.voiceId) {
    throw new Error(
      "ElevenLabs voice generation is not configured (missing ELEVENLABS_API_KEY or voice ID)."
    );
  }

  const modelId =
    process.env.ELEVENLABS_MODEL_ID?.trim() || DEFAULT_ELEVENLABS_MODEL_ID;
  const formattedText = formatTextForElevenLabsTts(
    params.text,
    params.dinerNames
  );
  const ttsText = prepareTtsScript(formattedText, modelId, params.locale);

  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${params.voiceId}/with-timestamps?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: {
        "xi-api-key": elevenLabsKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        text: ttsText,
        model_id: modelId,
        language_code: params.locale,
        voice_settings: params.voiceSettings,
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`ElevenLabs failed (${res.status}): ${errText}`);
  }

  const payload = (await res.json()) as ElevenLabsWithTimestampsResponse;
  if (!payload.audio_base64) {
    throw new Error("ElevenLabs returned empty audio_base64");
  }

  const buffer = Buffer.from(payload.audio_base64, "base64");
  // 128kbps MP3 = 16,000 bytes/sec approximate duration fallback
  const approxDurationFromBytes = Math.max(1, buffer.byteLength / 16_000);
  const alignment =
    payload.alignment && payload.alignment.characters?.length > 0
      ? payload.alignment
      : payload.normalized_alignment &&
          payload.normalized_alignment.characters?.length > 0
        ? payload.normalized_alignment
        : buildFallbackAlignment(params.text, approxDurationFromBytes);

  const lastCharEnd =
    alignment.character_end_times_seconds[
      alignment.character_end_times_seconds.length - 1
    ] ?? approxDurationFromBytes;

  return {
    buffer,
    alignment,
    estimatedDurationSec: Math.max(lastCharEnd, 0.5),
  };
}
