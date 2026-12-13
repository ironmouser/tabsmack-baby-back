export type TableTier = "free" | "text_upgrade" | "audio_upgrade";

export interface RoastPersonaMeta {
  id: string;
  name: string;
  tagline: string;
  previewAudioUrl: string;
  previewScript: string;
}

export const ROAST_PERSONAS: RoastPersonaMeta[] = [
  {
    id: "east_coast",
    name: "The East Coast Rant",
    tagline: "Fast, raspy, zero patience for cheapskates.",
    previewAudioUrl: "/previews/east_coast.mp3?v=2",
    previewScript:
      "Oh, so Dave had four margaritas and suddenly forgot how basic math works? Unbelievable!",
  },
  {
    id: "hype_man",
    name: "The High-Energy Hype-Man",
    tagline: "Loud, animated, dramatic call-outs.",
    previewAudioUrl: "/previews/hype_man.mp3",
    previewScript:
      "Hold up, hold up! Who ordered two steaks and a water with lemon?! Expose them right now!",
  },
  {
    id: "auntie",
    name: "The Unfiltered Auntie",
    tagline: "Warm, sharp, brutally honest about bad tippers.",
    previewAudioUrl: "/previews/auntie.mp3",
    previewScript:
      "Baby, you ordered top-shelf tequila and left a twelve percent tip? Go sit in the car.",
  },
  {
    id: "sommelier",
    name: "The Snobby Sommelier",
    tagline: "Posh, dry, passive-aggressive judgment.",
    previewAudioUrl: "/previews/sommelier.mp3",
    previewScript:
      "Ah, yes... chicken tenders paired with a well vodka soda. Truly, a triumph of bad taste.",
  },
  {
    id: "disappointed_parent",
    name: "The Disappointed Parent",
    tagline: "Zero yelling, maximum guilt over your $18 cocktails.",
    previewAudioUrl: "/previews/disappointed_parent.mp3",
    previewScript:
      "Eighteen dollars for one drink? We have tap water at home. Your cousin just made partner, and you're splitting a basket of fries four ways.",
  },
];

export function getPersonaMetaById(
  id: string | null | undefined
): RoastPersonaMeta {
  return ROAST_PERSONAS.find((p) => p.id === id) || ROAST_PERSONAS[0];
}
