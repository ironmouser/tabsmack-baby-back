import type { AppLocale } from "./i18n";

export type TableTier = "free" | "text_upgrade" | "audio_upgrade";

export interface RoastPersonaMeta {
  id: string;
  name: string;
  tagline: string;
  previewAudioUrl: string;
  previewScript: string;
  avatarUrl?: string;
}

interface BilingualPersonaEntry {
  id: string;
  avatarUrl?: string;
  en: Omit<RoastPersonaMeta, "id" | "avatarUrl">;
  es: Omit<RoastPersonaMeta, "id" | "avatarUrl">;
}

const PERSONA_CATALOG: BilingualPersonaEntry[] = [
  {
    id: "east_coast",
    avatarUrl: "/avatars/east-coast-hype-man.png",
    en: {
      name: "The East Coast Rant",
      tagline: "Fast, raspy, zero patience for cheapskates.",
      previewAudioUrl: "/previews/east_coast.mp3?v=2",
      previewScript:
        "Oh, so Dave had four margaritas and suddenly forgot how basic math works? Unbelievable!",
    },
    es: {
      name: "El Rant Callejero",
      tagline: "Rápido, rasposo y cero paciencia con los tacaños.",
      previewAudioUrl: "/previews/es/east_coast.mp3",
      previewScript:
        "¿O sea que David se tomó cuatro margaritas y de repente se le olvidó cómo sumar? ¡No me digas esa barbaridad, por favor!",
    },
  },
  {
    id: "deadpan_confused",
    avatarUrl: "/avatars/deadpan-confused.png",
    en: {
      name: "Deadpan Confused",
      tagline: "Calm, polite bewilderment at how dinner math works.",
      previewAudioUrl: "/previews/deadpan_confused.mp3",
      previewScript:
        "I'm just trying to follow the logic here. You ordered two top-shelf Old Fashioneds, and now you're confused why your total is higher than my iced tea.",
    },
    es: {
      name: "Despistado Serio",
      tagline: "Confusión tranquila y educada ante las cuentas de la mesa.",
      previewAudioUrl: "/previews/es/deadpan_confused.mp3",
      previewScript:
        "Solo trato de seguir la lógica aquí. Pediste dos Old Fashioneds de los caros, y ahora te sorprende que tu cuenta sea más alta que mi té helado.",
    },
  },
  {
    id: "auntie",
    avatarUrl: "/avatars/no-nonsense-auntie.png",
    en: {
      name: "The Unfiltered Auntie",
      tagline: "Warm, sharp, brutally honest about bad tippers.",
      previewAudioUrl: "/previews/auntie.mp3",
      previewScript:
        "Baby, you ordered top-shelf tequila and left a twelve percent tip? Go sit in the car.",
    },
    es: {
      name: "La Tía Sin Filtro",
      tagline: "Cariñosa pero letal con los que dejan mala propina.",
      previewAudioUrl: "/previews/es/auntie.mp3",
      previewScript:
        "Mi amor, ¿pediste tequila del caro y dejaste doce por ciento de propina? Mejor vete a sentar al carro, que qué vergüenza.",
    },
  },
  {
    id: "sommelier",
    avatarUrl: "/avatars/sommelier-critic.png",
    en: {
      name: "The Snobby Sommelier",
      tagline: "Posh, dry, passive-aggressive judgment.",
      previewAudioUrl: "/previews/sommelier.mp3",
      previewScript:
        "Ah, yes... chicken tenders paired with a well vodka soda. Truly, a triumph of bad taste.",
    },
    es: {
      name: "El Sommelier Exquisito",
      tagline: "Fino, seco y juzgando tus gustos con desprecio.",
      previewAudioUrl: "/previews/es/sommelier.mp3",
      previewScript:
        "Ah, qué maravilla... deditos de pollo maridados con el vodka más barato de la barra. Verdaderamente, un triunfo del mal gusto.",
    },
  },
  {
    id: "disappointed_parent",
    avatarUrl: "/avatars/disappointed-parent.png",
    en: {
      name: "The Disappointed Parent",
      tagline: "Zero yelling, maximum guilt over your $18 cocktails.",
      previewAudioUrl: "/previews/disappointed_parent.mp3",
      previewScript:
        "Eighteen dollars for one drink? We have tap water at home. Your cousin just made partner, and you're splitting a basket of fries four ways.",
    },
    es: {
      name: "La Mamá Decepcionada",
      tagline: "Cero gritos, pura culpa por tus tragos de $18.",
      previewAudioUrl: "/previews/es/disappointed_parent.mp3",
      previewScript:
        "¿Dieciocho dólares por una sola bebida? En la casa hay agua de la llave. Tu primo ya compró departamento y ustedes dividiendo unas papas entre cuatro.",
    },
  },
];

export const ROAST_PERSONAS: RoastPersonaMeta[] = PERSONA_CATALOG.map((p) => ({
  id: p.id,
  avatarUrl: p.avatarUrl,
  ...p.en,
}));

export function getPersonasForLocale(
  locale: AppLocale = "en"
): RoastPersonaMeta[] {
  return PERSONA_CATALOG.map((p) => ({
    id: p.id,
    avatarUrl: p.avatarUrl,
    ...(locale === "es" ? p.es : p.en),
  }));
}

export function getPersonaMetaById(
  id: string | null | undefined,
  locale: AppLocale = "en"
): RoastPersonaMeta {
  const entry =
    PERSONA_CATALOG.find((p) => p.id === id) ?? PERSONA_CATALOG[0];
  return {
    id: entry.id,
    avatarUrl: entry.avatarUrl,
    ...(locale === "es" ? entry.es : entry.en),
  };
}

export function findPersonaMetaById(
  id: string | null | undefined,
  locale: AppLocale = "en"
): RoastPersonaMeta | null {
  if (!id) return null;
  const entry = PERSONA_CATALOG.find((p) => p.id === id);
  if (!entry) return null;
  return {
    id: entry.id,
    avatarUrl: entry.avatarUrl,
    ...(locale === "es" ? entry.es : entry.en),
  };
}
