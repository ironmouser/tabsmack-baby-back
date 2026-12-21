import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { receipts, roasts } from "@/db/schema";
import { getAudioObject } from "@/lib/s3";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const roastId = req.nextUrl.searchParams.get("roastId")?.trim() || null;

  if (roastId && !UUID_REGEX.test(roastId)) {
    return NextResponse.json({ error: "Invalid roastId" }, { status: 400 });
  }

  const [receipt] = await db
    .select({
      id: receipts.id,
      tier: receipts.tier,
      roastAudioUrl: receipts.roastAudioUrl,
    })
    .from(receipts)
    .where(eq(receipts.slug, slug))
    .limit(1);

  if (!receipt) {
    return NextResponse.json({ error: "Roast audio not found" }, { status: 404 });
  }

  const range = req.headers.get("range");
  let audio: Awaited<ReturnType<typeof getAudioObject>> = null;

  if (roastId) {
    const [roast] = await db
      .select({
        id: roasts.id,
        tier: roasts.tier,
        status: roasts.status,
        audioUrl: roasts.audioUrl,
      })
      .from(roasts)
      .where(and(eq(roasts.id, roastId), eq(roasts.sessionId, receipt.id)))
      .limit(1);

    if (!roast || roast.tier !== "audio" || !roast.audioUrl) {
      return NextResponse.json(
        { error: "Roast audio not found" },
        { status: 404 }
      );
    }

    audio =
      (await getAudioObject(`roasts/${slug}/${roast.id}.mp3`, range)) ??
      (await getAudioObject(`roasts/${slug}.mp3`, range));
  } else {
    // Legacy single-roast proxy path: prefer latest ready audio roast, then legacy column
    const [latestAudioRoast] = await db
      .select({
        id: roasts.id,
        audioUrl: roasts.audioUrl,
      })
      .from(roasts)
      .where(
        and(
          eq(roasts.sessionId, receipt.id),
          eq(roasts.tier, "audio"),
          eq(roasts.status, "ready")
        )
      )
      .orderBy(desc(roasts.roundNumber))
      .limit(1);

    if (latestAudioRoast?.audioUrl) {
      audio =
        (await getAudioObject(
          `roasts/${slug}/${latestAudioRoast.id}.mp3`,
          range
        )) ?? (await getAudioObject(`roasts/${slug}.mp3`, range));
    } else if (receipt.tier === "audio_upgrade" && receipt.roastAudioUrl) {
      audio = await getAudioObject(`roasts/${slug}.mp3`, range);
    } else {
      return NextResponse.json(
        { error: "Roast audio not found" },
        { status: 404 }
      );
    }
  }

  if (!audio) {
    return NextResponse.json({ error: "Audio unavailable" }, { status: 404 });
  }

  const headers: Record<string, string> = {
    "Content-Type": audio.contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=31536000, immutable",
  };
  if (audio.contentLength !== undefined) {
    headers["Content-Length"] = String(audio.contentLength);
  }
  if (audio.contentRange) {
    headers["Content-Range"] = audio.contentRange;
  }

  return new NextResponse(audio.body, {
    status: audio.status,
    headers,
  });
}
