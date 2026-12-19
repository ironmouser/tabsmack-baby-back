import "server-only";

import { and, desc, eq, gte, sql } from "drizzle-orm";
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
 * older than 24 hours or beyond the newest 20 entries for that language in a
 * single SQL statement. Fails open so roast generation never breaks.
 */
export async function recordRecentRoastAngle(
  locale: AppLocale,
  angle: string | null | undefined
): Promise<void> {
  const cleaned = angle?.trim();
  if (!cleaned) return;

  try {
    const cutoff = new Date(Date.now() - TTL_MS);
    await db.execute(sql`
      WITH inserted AS (
        INSERT INTO recent_roast_angles (language, angle)
        VALUES (${locale}, ${cleaned})
        RETURNING id
      ),
      keep_ids AS (
        SELECT id FROM recent_roast_angles
        WHERE language = ${locale} AND created_at >= ${cutoff}
        ORDER BY created_at DESC, id DESC
        LIMIT ${MAX_STORED_ANGLES}
      )
      DELETE FROM recent_roast_angles
      WHERE language = ${locale}
        AND id NOT IN (SELECT id FROM keep_ids)
    `);
  } catch (error) {
    console.warn(
      "[roast-angle-cache] Failed to record roast angle in PostgreSQL; continuing:",
      error
    );
  }
}

/**
 * Fire-and-forget wrapper so recording/pruning never adds latency to the
 * critical path before ElevenLabs TTS or HTTP response.
 */
export function recordRecentRoastAngleInBackground(
  locale: AppLocale,
  angle: string | null | undefined
): void {
  void recordRecentRoastAngle(locale, angle);
}
