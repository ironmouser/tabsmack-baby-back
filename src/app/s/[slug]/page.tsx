import { notFound } from "next/navigation";
import { getReceiptStateBySlug } from "@/lib/receipt-data";
import { TableSplitView } from "@/components/TableSplitView";

export const dynamic = "force-dynamic";

export default async function ReceiptPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const state = await getReceiptStateBySlug(slug);

  if (!state) {
    notFound();
  }

  return <TableSplitView initialState={state} />;
}
