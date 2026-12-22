import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { receipts, roastReels } from "@/db/schema";
import { getVideoObject } from "@/lib/s3";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Range, Content-Type",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const reelId = req.nextUrl.searchParams.get("id")?.trim() || null;

  const [receipt] = await db
    .select({
      id: receipts.id,
      tier: receipts.tier,
      roastReelUrl: receipts.roastReelUrl,
    })
    .from(receipts)
    .where(eq(receipts.slug, slug))
    .limit(1);

  if (!receipt || receipt.tier !== "audio_upgrade") {
    return NextResponse.json(
      { error: "RoastReel video not found" },
      { status: 404, headers: CORS_HEADERS }
    );
  }

  let s3Key = `reels/${slug}.mp4`;
  if (reelId) {
    const [reelRow] = await db
      .select({ s3Key: roastReels.s3Key })
      .from(roastReels)
      .where(
        and(eq(roastReels.id, reelId), eq(roastReels.receiptId, receipt.id))
      )
      .limit(1);
    if (!reelRow) {
      return NextResponse.json(
        { error: "RoastReel video not found" },
        { status: 404, headers: CORS_HEADERS }
      );
    }
    s3Key = reelRow.s3Key;
  } else if (!receipt.roastReelUrl) {
    return NextResponse.json(
      { error: "RoastReel video not found" },
      { status: 404, headers: CORS_HEADERS }
    );
  }

  const range = req.headers.get("range");
  const video = await getVideoObject(s3Key, range);
  if (!video) {
    return NextResponse.json(
      { error: "RoastReel video unavailable" },
      { status: 404, headers: CORS_HEADERS }
    );
  }

  const headers: Record<string, string> = {
    ...CORS_HEADERS,
    "Content-Type": "video/mp4",
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=259200",
    "Content-Disposition": `inline; filename="tabsmack-reel-${slug}.mp4"`,
  };
  if (video.contentLength !== undefined) {
    headers["Content-Length"] = String(video.contentLength);
  }
  if (video.contentRange) {
    headers["Content-Range"] = video.contentRange;
  }

  return new NextResponse(video.body, {
    status: video.status,
    headers,
  });
}
