import type { Viewport } from "next";
import { Suspense } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { getUserGroupsWithMembers } from "@/lib/groups-data";
import { getUserRecentReceipts } from "@/lib/receipt-data";
import { HomeWorkspace } from "@/components/HomeWorkspace";
import { LandingView } from "@/components/LandingView";

export const dynamic = "force-dynamic";

export async function generateViewport(): Promise<Viewport> {
  const { session } = await getSession();
  return {
    width: "device-width",
    initialScale: 1,
    maximumScale: 1,
    viewportFit: "cover",
    themeColor: session ? "#ED5F4A" : "#d33b30",
  };
}

export default async function HomePage() {
  const { session } = await getSession();
  const isDev = process.env.NODE_ENV === "development";

  if (!session) {
    return (
      <main className="flex flex-col gap-5 pb-8">
        <Suspense
          fallback={
            <div className="flex min-h-[calc(100dvh-3rem)] items-center justify-center text-sm text-[#6B6860]">
              Loading...
            </div>
          }
        >
          <LandingView isDev={isDev} />
        </Suspense>
      </main>
    );
  }

  const [initialGroups, userRow, recentReceipts] = await Promise.all([
    getUserGroupsWithMembers(session.user.id),
    db
      .select({
        venmoHandle: users.venmoHandle,
        cashappHandle: users.cashappHandle,
        zelleContact: users.zelleContact,
      })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1),
    getUserRecentReceipts(session.user.id),
  ]);

  const handles = userRow[0] ?? {
    venmoHandle: null,
    cashappHandle: null,
    zelleContact: null,
  };

  return (
    <main className="flex flex-col gap-5 pb-20">
      <HomeWorkspace
        user={{
          id: session.user.id,
          name: session.user.name,
          email: session.user.email,
        }}
        initialGroups={initialGroups}
        initialHandles={handles}
        recentReceipts={recentReceipts}
      />
    </main>
  );
}
