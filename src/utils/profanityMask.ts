/**
 * Backwards-compatible wrapper delegating to `src/lib/profanity-censor.ts`.
 */
import { maskProfanityText } from "@/lib/profanity-censor";

export function maskProfanity(input: string): string {
  return maskProfanityText(input);
}
