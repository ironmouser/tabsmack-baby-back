import { notFound } from "next/navigation";
import { getReceiptStateBySlug } from "@/lib/receipt-data";
import { TableSplitView } from "@/components/TableSplitView";

export const dynamic = "force-dynamic";

export default async function ReceiptPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    host?: string;
    share?: string;
    tab?: string;
    collections?: string;
  }>;
}) {
  const { slug } = await params;
  const resolvedSearch = await searchParams;
  const state = await getReceiptStateBySlug(slug);

  if (!state) {
    notFound();
  }

  const initialTab =
    resolvedSearch.tab === "settle" || resolvedSearch.tab === "summary"
      ? resolvedSearch.tab
      : "claim";

  return (
    <TableSplitView
      initialState={state}
      isHostView={resolvedSearch.host === "1"}
      initialShareOpen={resolvedSearch.share === "1"}
      initialTab={initialTab}
      collectionsSent={resolvedSearch.collections === "sent"}
    />
  );
}
