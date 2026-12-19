import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getSession, resolveRequestUserId } from "@/lib/auth";
import { resolveServerLocale } from "@/lib/i18n-server";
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
  const viewerLocale = await resolveServerLocale();
  const [resolvedSearch, state, callerUserId, { session }] = await Promise.all([
    searchParams,
    getReceiptStateBySlug(slug, viewerLocale),
    resolveRequestUserId(),
    getSession(),
  ]);

  if (!state) {
    notFound();
  }

  const userRow = session
    ? await db
        .select({
          venmoHandle: users.venmoHandle,
          cashappHandle: users.cashappHandle,
          zelleContact: users.zelleContact,
        })
        .from(users)
        .where(eq(users.id, session.user.id))
        .limit(1)
    : [];

  const initialHandles = userRow[0] ?? {
    venmoHandle: null,
    cashappHandle: null,
    zelleContact: null,
  };

  const isHostView =
    resolvedSearch.diner !== "1" &&
    callerUserId !== null &&
    callerUserId === state.receipt.ownerId;

  const initialTab =
    resolvedSearch.tab === "settle" ||
    resolvedSearch.tab === "roast" ||
    resolvedSearch.tab === "summary"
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
      currentUser={
        session
          ? { id: session.user.id, name: session.user.name }
          : null
      }
      initialHandles={initialHandles}
    />
  );
}
