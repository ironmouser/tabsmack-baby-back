import type { AppLocale } from "./i18n";

export type TableTier = "free" | "text_upgrade" | "audio_upgrade";

export interface RoastPersonaMeta {
  id: string;
  name: string;
  tagline: string;
  previewAudioUrl: string;
  previewScript: string;
}

interface BilingualPersonaEntry {
  id: string;
  en: Omit<RoastPersonaMeta, "id">;
  es: Omit<RoastPersonaMeta, "id">;
}

const PERSONA_CATALOG: BilingualPersonaEntry[] = [
  {
    id: "east_coast",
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
    id: "hype_man",
    en: {
      name: "The High-Energy Hype-Man",
      tagline: "Loud, animated, dramatic call-outs.",
      previewAudioUrl: "/previews/hype_man.mp3",
      previewScript:
        "Hold up, hold up! Who ordered two steaks and a water with lemon?! Expose them right now!",
    },
    es: {
      name: "El Hype-Man Escandaloso",
      tagline: "Ruidoso, exagerado y balconeando a toda la mesa.",
      previewAudioUrl: "/previews/es/hype_man.mp3",
      previewScript:
        "¡Aguanta, aguanta, aguanta! ¿¡Quién pidió dos cortes de carne y un vasito de agua con limón!? ¡Que dé la cara ahora mismo!",
    },
  },
  {
    id: "auntie",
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
  ...p.en,
}));

export function getPersonasForLocale(
  locale: AppLocale = "en"
): RoastPersonaMeta[] {
  return PERSONA_CATALOG.map((p) => ({
    id: p.id,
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
    ...(locale === "es" ? entry.es : entry.en),
  };
}
