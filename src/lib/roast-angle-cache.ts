import "server-only";

import { and, desc, eq, gte, lt, notInArray, or } from "drizzle-orm";
import { db } from "@/db";
import { recentRoastAngles } from "@/db/schema";
import type { AppLocale } from "./i18n";

const FETCH_LIMIT = 12;
const MAX_STORED_ANGLES = 20;
const TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

/**
 * Fetches the last 12 recent roast angles (within 24 hours) for the active language
 * from PostgreSQL. Fails open (returns []) so roast generation never breaks.
 */
export async function getRecentRoastAngles(
  locale: AppLocale
): Promise<string[]> {
  try {
    const cutoff = new Date(Date.now() - TTL_MS);
    const rows = await db
      .select({ angle: recentRoastAngles.angle })
      .from(recentRoastAngles)
      .where(
        and(
          eq(recentRoastAngles.language, locale),
          gte(recentRoastAngles.createdAt, cutoff)
        )
      )
      .orderBy(desc(recentRoastAngles.createdAt), desc(recentRoastAngles.id))
      .limit(FETCH_LIMIT);

    return rows
      .map((r) => r.angle.trim())
      .filter((angle) => angle.length > 0);
  } catch (error) {
    console.warn(
      "[roast-angle-cache] Failed to read recent roast angles from PostgreSQL; failing open:",
      error
    );
    return [];
  }
}

/**
 * Inserts the chosen roast angle (angles[2]) into PostgreSQL and prunes rows
 * older than 24 hours or beyond the newest 20 entries for that language.
 * Fails open so roast generation never breaks.
 */
export async function recordRecentRoastAngle(
  locale: AppLocale,
  angle: string | null | undefined
): Promise<void> {
  const cleaned = angle?.trim();
  if (!cleaned) return;

  try {
    await db.insert(recentRoastAngles).values({
      language: locale,
      angle: cleaned,
    });

    // Keep only the newest 20 entries from the last 24 hours for this language.
    const cutoff = new Date(Date.now() - TTL_MS);
    const keepRows = await db
      .select({ id: recentRoastAngles.id })
      .from(recentRoastAngles)
      .where(eq(recentRoastAngles.language, locale))
      .orderBy(desc(recentRoastAngles.createdAt), desc(recentRoastAngles.id))
      .limit(MAX_STORED_ANGLES);

    const keepIds = keepRows.map((r) => r.id);
    if (keepIds.length > 0) {
      await db
        .delete(recentRoastAngles)
        .where(
          and(
            eq(recentRoastAngles.language, locale),
            or(
              lt(recentRoastAngles.createdAt, cutoff),
              notInArray(recentRoastAngles.id, keepIds)
            )
          )
        );
    }
  } catch (error) {
    console.warn(
      "[roast-angle-cache] Failed to record roast angle in PostgreSQL; continuing:",
      error
    );
  }
}
