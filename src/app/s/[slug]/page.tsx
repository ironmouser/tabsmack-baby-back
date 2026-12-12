import { notFound } from "next/navigation";
import { resolveRequestUserId } from "@/lib/auth";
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
    diner?: string;
    share?: string;
    tab?: string;
    collections?: string;
  }>;
}) {
  const { slug } = await params;
  const [resolvedSearch, state, callerUserId] = await Promise.all([
    searchParams,
    getReceiptStateBySlug(slug),
    resolveRequestUserId(),
  ]);

  if (!state) {
    notFound();
  }

  const isHostView =
    resolvedSearch.diner !== "1" &&
    callerUserId !== null &&
    callerUserId === state.receipt.ownerId;

  const initialTab =
    resolvedSearch.tab === "settle" || resolvedSearch.tab === "summary"
      ? resolvedSearch.tab
      : resolvedSearch.tab === "claim"
        ? "claim"
        : state.receipt.splitMode === "even" && !isHostView
          ? "settle"
          : "claim";

  return (
    <TableSplitView
      initialState={state}
      isHostView={isHostView}
      initialShareOpen={isHostView && resolvedSearch.share === "1"}
      initialTab={initialTab}
      collectionsSent={resolvedSearch.collections === "sent"}
    />
  );
}
