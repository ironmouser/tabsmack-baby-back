import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { receipts } from "@/db/schema";
import { getReceiptImage } from "@/lib/s3";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;

  const [receipt] = await db
    .select({ imageKey: receipts.imageKey })
    .from(receipts)
    .where(eq(receipts.slug, slug))
    .limit(1);

  if (!receipt || !receipt.imageKey) {
    return NextResponse.json({ error: "Receipt image not found" }, { status: 404 });
  }

  const object = await getReceiptImage(receipt.imageKey);
  if (!object) {
    return NextResponse.json({ error: "Image unavailable" }, { status: 404 });
  }

  return new NextResponse(object.body, {
    status: 200,
    headers: {
      "Content-Type": object.contentType,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
