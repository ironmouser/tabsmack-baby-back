import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { receipts } from "@/db/schema";
import { getAudioObject } from "@/lib/s3";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;

  const [receipt] = await db
    .select({
      tier: receipts.tier,
      roastAudioUrl: receipts.roastAudioUrl,
    })
    .from(receipts)
    .where(eq(receipts.slug, slug))
    .limit(1);

  if (!receipt || receipt.tier !== "audio_upgrade" || !receipt.roastAudioUrl) {
    return NextResponse.json({ error: "Roast audio not found" }, { status: 404 });
  }

  const range = req.headers.get("range");
  const audio = await getAudioObject(`roasts/${slug}.mp3`, range);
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
