import "server-only";

import type { ElevenLabsAlignment } from "@/db/schema";
import type { AppLocale } from "@/lib/i18n";
import type { ElevenLabsVoiceSettings } from "@/lib/personas-server";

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

/**
 * Calls ElevenLabs `eleven_turbo_v2_5` via `/with-timestamps` so we obtain both
 * the MP3 audio buffer and character-level alignment timestamps in a single API call.
 */
export async function synthesizeElevenLabsWithTimestamps(params: {
  voiceId: string;
  text: string;
  locale: AppLocale;
  voiceSettings: ElevenLabsVoiceSettings;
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

  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${params.voiceId}/with-timestamps?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: {
        "xi-api-key": elevenLabsKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        text: params.text,
        model_id: "eleven_turbo_v2_5",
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
