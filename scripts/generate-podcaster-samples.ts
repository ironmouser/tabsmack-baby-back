/**
 * CLI script to generate ElevenLabs audio samples (and optionally Voice Design voices)
 * for the `conspiracy_podcaster` persona across EN and ES and all 5 intensity levels.
 *
 * Usage:
 *   npx tsx scripts/generate-podcaster-samples.ts
 *   npx tsx scripts/generate-podcaster-samples.ts --create-voices
 */

import fs from "node:fs";
import path from "node:path";

type Locale = "en" | "es";
type SampleLevel = "mild" | "spicy" | "ruthless" | "unhinged" | "after_dark";

interface VoiceSettings {
  stability: number;
  similarity_boost: number;
  style: number;
  use_speaker_boost: boolean;
}

const VOICE_SETTINGS_BY_LEVEL: Record<SampleLevel, VoiceSettings> = {
  mild: {
    stability: 0.45,
    similarity_boost: 0.78,
    style: 0.35,
    use_speaker_boost: true,
  },
  spicy: {
    stability: 0.4,
    similarity_boost: 0.78,
    style: 0.45,
    use_speaker_boost: true,
  },
  ruthless: {
    stability: 0.45,
    similarity_boost: 0.75,
    style: 0.45,
    use_speaker_boost: true,
  },
  unhinged: {
    stability: 0.3,
    similarity_boost: 0.75,
    style: 0.65,
    use_speaker_boost: true,
  },
  after_dark: {
    stability: 0.35,
    similarity_boost: 0.75,
    style: 0.6,
    use_speaker_boost: true,
  },
};

const VOICE_DESIGN_PROMPTS: Record<Locale, string> = {
  en: "Native American English. Male voice in his late 30s to mid 40s, close-mic podcast quality. Deep, slightly raspy baritone with expressive dynamic shifts, conspiratorial side-eye emphasis, and punchy pauses before key punchlines.",
  es: "Español latinoamericano neutro. Locutor masculino de unos 40 años, calidad de micrófono de estudio cercana. Voz grave y ligeramente rasposa con cambios dinámicos de ritmo, tono sospechoso y pausas dramáticas para remarcar cada remate.",
};

const SAMPLE_LINES: Record<Locale, Record<SampleLevel, string>> = {
  en: {
    mild: "I'm not saying Devon ordering the $62 ribeye and then suggesting an even split was a coordinated inside job... I'm just asking questions.",
    spicy:
      "Wake up, people—nobody orders two top-shelf Old Fashioneds and 'forgets' to claim them until the subtotal drops. Follow the money.",
    ruthless:
      "We have the documents, Devon! You ordered surf-and-turf like a billionaire and now you're trying to socialize the losses across five innocent people!",
    unhinged:
      "ARE YOU KIDDING ME?! I guess Bigfoot ordered the chili fries and took off before we could get a photo of him paying for it—come on, Bigfoot, pay up!",
    after_dark:
      "Wake the fuck up—Devon ordered a $62 ribeye and two top-shelf drinks and now this bastard wants to 'split it evenly'? That's a straight-up heist!",
  },
  es: {
    mild: "No digo que Diego pidiendo el ribeye de $62 y luego proponiendo dividir en partes iguales fuera un trabajo interno... solo hago preguntas.",
    spicy:
      "Despierten, gente—nadie pide dos Old Fashioneds de los caros y se le 'olvida' reclamarlos hasta que baja el subtotal. Sigan el dinero.",
    ruthless:
      "¡Tenemos los documentos, Diego! Pediste mar y tierra como millonario y ahora quieres socializar las pérdidas entre cinco inocentes.",
    unhinged:
      "¿¡ME ESTÁS TOMANDO EL PELO?! Supongo que Pie Grande pidió las papas con chili y huyó antes de que le tomáramos foto pagando—¡vamos, Pie Grande, paga!",
    after_dark:
      "Despierta de una puta vez—Diego pidió un ribeye de $62 y dos tragos finos y ahora el cabrón quiere 'dividir parejo'. ¡Eso es un robo a mano armada!",
  },
};

function loadEnvFiles() {
  for (const fileName of [".env.local", ".env"]) {
    const filePath = path.resolve(process.cwd(), fileName);
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

async function createVoiceFromDesign(
  apiKey: string,
  locale: Locale
): Promise<string> {
  const previewText = SAMPLE_LINES[locale].spicy;
  const previewRes = await fetch(
    "https://api.elevenlabs.io/v1/text-to-voice/create-previews",
    {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        voice_description: VOICE_DESIGN_PROMPTS[locale],
        text: previewText,
      }),
    }
  );

  if (!previewRes.ok) {
    throw new Error(
      `ElevenLabs voice preview (${locale}) failed: ${previewRes.status} ${await previewRes.text()}`
    );
  }

  const previewData = (await previewRes.json()) as {
    previews?: Array<{ generated_voice_id: string }>;
  };
  const generatedVoiceId = previewData.previews?.[0]?.generated_voice_id;
  if (!generatedVoiceId) {
    throw new Error(`No generated_voice_id returned for locale ${locale}`);
  }

  const createRes = await fetch(
    "https://api.elevenlabs.io/v1/text-to-voice/create-voice-from-preview",
    {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        voice_name: `TabSmack Conspiracy Podcaster (${locale.toUpperCase()})`,
        voice_description: VOICE_DESIGN_PROMPTS[locale],
        generated_voice_id: generatedVoiceId,
      }),
    }
  );

  if (!createRes.ok) {
    throw new Error(
      `ElevenLabs create-voice (${locale}) failed: ${createRes.status} ${await createRes.text()}`
    );
  }

  const created = (await createRes.json()) as { voice_id: string };
  return created.voice_id;
}

async function synthesizeSample(params: {
  apiKey: string;
  voiceId: string;
  text: string;
  locale: Locale;
  voiceSettings: VoiceSettings;
  modelId: string;
  outPath: string;
}) {
  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${params.voiceId}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: {
        "xi-api-key": params.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        text: params.text,
        model_id: params.modelId,
        language_code: params.locale,
        voice_settings: params.voiceSettings,
      }),
    }
  );

  if (!res.ok) {
    throw new Error(
      `ElevenLabs TTS failed (${res.status}) for ${params.outPath}: ${await res.text()}`
    );
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(params.outPath), { recursive: true });
  fs.writeFileSync(params.outPath, buffer);
}

async function main() {
  loadEnvFiles();
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) {
    console.error("Missing ELEVENLABS_API_KEY in environment or .env.local");
    process.exit(1);
  }

  const shouldCreateVoices = process.argv.includes("--create-voices");
  const modelArg = process.argv.find((a) => a.startsWith("--model="));
  const modelId = modelArg
    ? modelArg.slice("--model=".length)
    : "eleven_multilingual_v2";

  let enVoiceId =
    process.env.ELEVENLABS_VOICE_CONSPIRACY_PODCASTER?.trim() ||
    process.env.ELEVENLABS_VOICE_HYPE_MAN?.trim() ||
    "";
  let esVoiceId =
    process.env.ELEVENLABS_VOICE_CONSPIRACY_PODCASTER_ES?.trim() ||
    process.env.ELEVENLABS_VOICE_HYPE_MAN_ES?.trim() ||
    enVoiceId;

  if (shouldCreateVoices) {
    console.log("Creating EN Voice Design voice...");
    enVoiceId = await createVoiceFromDesign(apiKey, "en");
    console.log(`ELEVENLABS_VOICE_CONSPIRACY_PODCASTER="${enVoiceId}"`);

    console.log("Creating ES Voice Design voice...");
    esVoiceId = await createVoiceFromDesign(apiKey, "es");
    console.log(`ELEVENLABS_VOICE_CONSPIRACY_PODCASTER_ES="${esVoiceId}"`);
  }

  if (!enVoiceId) {
    console.error(
      "Missing ELEVENLABS_VOICE_CONSPIRACY_PODCASTER (or run with --create-voices)."
    );
    process.exit(1);
  }

  const voices: Record<Locale, string> = {
    en: enVoiceId,
    es: esVoiceId || enVoiceId,
  };

  for (const locale of ["en", "es"] as const) {
    for (const level of [
      "mild",
      "spicy",
      "ruthless",
      "unhinged",
      "after_dark",
    ] as const) {
      const outPath = path.resolve(
        process.cwd(),
        "public/samples/conspiracy-podcaster",
        locale,
        `${level}.mp3`
      );
      await synthesizeSample({
        apiKey,
        voiceId: voices[locale],
        text: SAMPLE_LINES[locale][level],
        locale,
        voiceSettings: VOICE_SETTINGS_BY_LEVEL[level],
        modelId,
        outPath,
      });
      console.log(`Generated ${path.relative(process.cwd(), outPath)}`);
    }
  }

  // Copy spicy samples as persona preview audio files
  const enPreviewDest = path.resolve(
    process.cwd(),
    "public/previews/conspiracy_podcaster.mp3"
  );
  const esPreviewDest = path.resolve(
    process.cwd(),
    "public/previews/es/conspiracy_podcaster.mp3"
  );
  fs.copyFileSync(
    path.resolve(process.cwd(), "public/samples/conspiracy-podcaster/en/spicy.mp3"),
    enPreviewDest
  );
  fs.copyFileSync(
    path.resolve(process.cwd(), "public/samples/conspiracy-podcaster/es/spicy.mp3"),
    esPreviewDest
  );
  console.log("Updated persona preview MP3s in public/previews/");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
