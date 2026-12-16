/**
 * CLI script to generate ElevenLabs audio samples (and optionally Voice Design voices)
 * for the `deadpan_confused` persona across EN and ES and all 5 intensity levels.
 *
 * Usage:
 *   npx tsx scripts/generate-deadpan-samples.ts
 *   npx tsx scripts/generate-deadpan-samples.ts --create-voices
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

// Deadpan Confused stays calm, flat, and conversational across all 5 levels
const VOICE_SETTINGS_BY_LEVEL: Record<SampleLevel, VoiceSettings> = {
  mild: {
    stability: 0.62,
    similarity_boost: 0.78,
    style: 0.22,
    use_speaker_boost: true,
  },
  spicy: {
    stability: 0.6,
    similarity_boost: 0.78,
    style: 0.25,
    use_speaker_boost: true,
  },
  ruthless: {
    stability: 0.58,
    similarity_boost: 0.78,
    style: 0.28,
    use_speaker_boost: true,
  },
  unhinged: {
    stability: 0.56,
    similarity_boost: 0.78,
    style: 0.32,
    use_speaker_boost: true,
  },
  after_dark: {
    stability: 0.58,
    similarity_boost: 0.78,
    style: 0.3,
    use_speaker_boost: true,
  },
};

const VOICE_DESIGN_PROMPTS: Record<Locale, string> = {
  en: "Native American English. Male comedian in his late 30s with a subtle, warm Southern drawl. Calm, unhurried, deadpan conversational delivery—flat, polite tone with natural pauses and mild bewilderment, never shouting.",
  es: "Español latinoamericano neutro. Comediante masculino de unos 38 años con tono tranquilo, pausado y inexpresivo. Entrega conversacional seca y educada, con pausas naturales y ligera perplejidad, sin gritar.",
};

const SAMPLE_LINES: Record<Locale, Record<SampleLevel, string>> = {
  en: {
    mild: "I don't know, man... I'm not great at math, so maybe you can help me out. How did Devon eat a $62 ribeye and end up suggesting an even split?",
    spicy:
      "I'm just trying to follow the logic here. You ordered two top-shelf Old Fashioneds, and now you're confused why your total is higher than my iced tea.",
    ruthless:
      "It's wild how Devon ordered surf-and-turf like he owns the restaurant, and the second the check arrived he suddenly started acting like a struggling artist.",
    unhinged:
      "I'm not angry, I'm just amazed. You ordered a $62 steak, two cocktails, and a dessert, and you looked me dead in the eye and said 'let's just split it evenly.' Wow—wish I had that kind of lack of empathy.",
    after_dark:
      "I don't know how to tell you this gently, Devon, so I won't—you ordered a $62 ribeye and two drinks, and there is no fucking way I'm splitting that evenly with you.",
  },
  es: {
    mild: "No soy muy bueno para las matemáticas, pero tal vez me puedas ayudar... ¿cómo fue que Diego se comió un ribeye de $62 y terminó proponiendo dividir en partes iguales?",
    spicy:
      "Solo trato de seguir la lógica aquí. Pediste dos Old Fashioneds de los caros, y ahora te sorprende que tu total sea más alto que mi té helado.",
    ruthless:
      "Qué curioso cómo Diego pidió mar y tierra como si fuera dueño del restaurante, y en cuanto llegó la cuenta empezó a actuar como artista en quiebra.",
    unhinged:
      "No estoy enojado, solo sorprendido. Pediste un ribeye de $62, dos cocteles y un postre, me viste directo a los ojos y dijiste 'dividámoslo parejo'. Qué envidia esa falta de empatía.",
    after_dark:
      "No sé cómo decírtelo con tacto, Diego, así que no lo haré—pediste un ribeye de $62 y dos tragos, y ni de puta broma voy a dividir eso en partes iguales contigo.",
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
        voice_name: `TabSmack Deadpan Confused (${locale.toUpperCase()})`,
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
    process.env.ELEVENLABS_VOICE_DEADPAN_CONFUSED_EN?.trim() || "";
  let esVoiceId =
    process.env.ELEVENLABS_VOICE_DEADPAN_CONFUSED_ES?.trim() || enVoiceId;

  if (shouldCreateVoices) {
    console.log("Creating EN Voice Design voice...");
    enVoiceId = await createVoiceFromDesign(apiKey, "en");
    console.log(`ELEVENLABS_VOICE_DEADPAN_CONFUSED_EN="${enVoiceId}"`);

    console.log("Creating ES Voice Design voice...");
    esVoiceId = await createVoiceFromDesign(apiKey, "es");
    console.log(`ELEVENLABS_VOICE_DEADPAN_CONFUSED_ES="${esVoiceId}"`);
  }

  if (!enVoiceId) {
    console.error(
      "Missing ELEVENLABS_VOICE_DEADPAN_CONFUSED_EN (or run with --create-voices)."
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
        "public/samples/deadpan-confused",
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
    "public/previews/deadpan_confused.mp3"
  );
  const esPreviewDest = path.resolve(
    process.cwd(),
    "public/previews/es/deadpan_confused.mp3"
  );
  fs.copyFileSync(
    path.resolve(process.cwd(), "public/samples/deadpan-confused/en/spicy.mp3"),
    enPreviewDest
  );
  fs.copyFileSync(
    path.resolve(process.cwd(), "public/samples/deadpan-confused/es/spicy.mp3"),
    esPreviewDest
  );
  console.log("Updated persona preview MP3s in public/previews/");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
