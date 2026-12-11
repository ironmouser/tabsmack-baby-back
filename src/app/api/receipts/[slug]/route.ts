import { NextRequest, NextResponse } from "next/server";
import { getReceiptStateBySlug } from "@/lib/receipt-data";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const state = await getReceiptStateBySlug(slug);

  if (!state) {
    return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  }

  return NextResponse.json(state);
}
