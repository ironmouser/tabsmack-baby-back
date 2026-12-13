import { NextRequest, NextResponse } from "next/server";
import { ROAST_PERSONAS } from "@/lib/personas";
import { getAudioObject } from "@/lib/s3";

const VALID_IDS = new Set(ROAST_PERSONAS.map((p) => p.id));

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!VALID_IDS.has(id)) {
    return NextResponse.json({ error: "Unknown persona" }, { status: 404 });
  }

  const range = req.headers.get("range");
  const locale = req.nextUrl.searchParams.get("locale") === "es" ? "es" : "en";
  const s3Key =
    locale === "es" ? `previews/es/${id}.mp3` : `previews/${id}.mp3`;
  const audio = await getAudioObject(s3Key, range);
  if (!audio) {
    return NextResponse.json(
      { error: "Preview audio not uploaded yet" },
      { status: 404 }
    );
  }

  const headers: Record<string, string> = {
    "Content-Type": audio.contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=86400",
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
