"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import NumberFlow from "@number-flow/react";
import { ArrowRight, LogOut, Receipt, Wallet } from "lucide-react";
import { LocaleToggle, useLocale } from "@/components/LocaleProvider";
import { signOut } from "@/lib/auth-client";
import { ReceiptScannerForm } from "@/components/ReceiptScannerForm";
import {
  PaymentHandlesDrawer,
  type PaymentHandlesValue,
} from "@/components/PaymentHandlesDrawer";
import type { GroupWithMembers } from "@/lib/groups-data";
import type { RecentReceiptSummary } from "@/lib/receipt-data";

const CURRENCY_FORMAT = { style: "currency", currency: "USD" } as const;

interface HomeWorkspaceProps {
  user: {
    id: number;
    name: string;
    email: string | null;
  };
  initialGroups: GroupWithMembers[];
  initialHandles: PaymentHandlesValue;
  recentReceipts: RecentReceiptSummary[];
}

export function HomeWorkspace({
  user,
  initialGroups,
  initialHandles,
  recentReceipts,
}: HomeWorkspaceProps) {
  const [handlesOpen, setHandlesOpen] = useState(false);
  const [handles, setHandles] = useState<PaymentHandlesValue>(initialHandles);
  const { t } = useLocale();

  const hasAnyHandle = Boolean(
    handles.venmoHandle || handles.cashappHandle || handles.zelleContact
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Sticky Coral Safe-Area Strip Framing Floating White Control Pill */}
      <header className="sticky top-0 z-30 w-full bg-[#ED5F4A] shadow-xs">
        <div className="mx-auto max-w-md px-3 pb-3 pt-[max(env(safe-area-inset-top),10px)]">
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-white px-3 py-2 shadow-sm">
            <div className="flex min-w-0 items-center gap-2.5">
              <Image
                src="/logos/icon-full-color.png"
                alt="TabSmack"
                width={436}
                height={412}
                className="h-7 w-auto shrink-0"
              />
              <div className="min-w-0 leading-tight">
                <p className="truncate text-[13px] font-bold text-[#141416]">
                  {t.home.hey}, {user.name}
                </p>
                <p className="truncate text-[11px] text-[#6B6860]">
                  {hasAnyHandle
                    ? [
                        handles.venmoHandle && `Venmo @${handles.venmoHandle}`,
                        handles.cashappHandle && `$${handles.cashappHandle}`,
                      ]
                        .filter(Boolean)
                        .join(" • ") || t.home.zelleConfigured
                    : t.home.setHandlesHint}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <LocaleToggle />
              <button
                type="button"
                onClick={() => setHandlesOpen(true)}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-full bg-[#F7F6F2] px-2.5 text-[12px] font-semibold text-[#141416] ring-1 ring-black/[0.08] active:scale-[0.98] transition-transform"
              >
                <Wallet className="h-3 w-3 text-[#FF4D2E]" aria-hidden="true" />
                <span>
                  {hasAnyHandle ? t.home.handlesBtn : t.home.addHandlesBtn}
                </span>
              </button>
              <button
                type="button"
                onClick={() => signOut()}
                aria-label={t.home.signOutAria}
                className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-full bg-[#F7F6F2] text-[#6B6860] ring-1 ring-black/[0.08] hover:text-[#141416] active:scale-[0.98] transition-transform"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4">
      <ReceiptScannerForm
        currentUser={{ id: user.id, name: user.name }}
        initialGroups={initialGroups}
      />

      {recentReceipts.length > 0 && (
        <>
          <div aria-hidden="true" className="section-band" />
          <section className="flex flex-col gap-2.5">
            <div className="flex items-baseline justify-between gap-2 px-0.5">
              <h2 className="section-title">{t.home.recentTabsTitle}</h2>
              <span className="text-[12px] font-medium text-[#6B6860]">
                {t.home.recentCount(recentReceipts.length)}
              </span>
            </div>
            <div className="elev-1 rounded-2xl px-4 py-3">
              <div className="flex flex-col divide-y divide-black/[0.06]">
                {recentReceipts.map((tab) => {
                  const allSettled =
                    tab.dinerCount > 0 && tab.settledCount >= tab.dinerCount;
                  return (
                    <Link
                      key={tab.id}
                      href={`/s/${tab.slug}`}
                      className="flex min-h-[48px] items-center justify-between gap-3 py-2.5 transition-colors hover:bg-[#F7F6F2]/60 active:scale-[0.99]"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F7F6F2] text-[#FF4D2E] ring-1 ring-black/[0.06]">
                          <Receipt className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[14px] font-semibold text-[#141416]">
                            {tab.restaurantName}
                          </p>
                          <p className="text-[12px] text-[#6B6860]">
                            <span
                              className={
                                allSettled
                                  ? "font-semibold text-[#16A34A]"
                                  : ""
                              }
                            >
                              {t.home.settledFraction(
                                tab.settledCount,
                                tab.dinerCount
                              )}
                            </span>
                            {" • "}
                            <span>#{tab.slug}</span>
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5 text-[14px] font-bold tabular-nums text-[#141416]">
                        <NumberFlow
                          value={tab.grandTotalCents / 100}
                          format={CURRENCY_FORMAT}
                        />
                        <ArrowRight
                          className="h-3.5 w-3.5 text-[#9C988F]"
                          aria-hidden="true"
                        />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          </section>
        </>
      )}

      <PaymentHandlesDrawer
        open={handlesOpen}
        onOpenChange={setHandlesOpen}
        initialHandles={handles}
        onSaved={setHandles}
      />

      <footer className="pt-2 text-center text-[11px] font-medium text-[#9C988F]">
        <Link href="/privacy" className="hover:text-[#6B6860] hover:underline">
          {t.common.privacy}
        </Link>
        {" • "}
        <Link href="/terms" className="hover:text-[#6B6860] hover:underline">
          {t.common.terms}
        </Link>
        {" • "}
        <Link
          href="/privacy#affiliate-disclosure"
          className="hover:text-[#6B6860] hover:underline"
        >
          {t.common.partnerDisclosure}
        </Link>
      </footer>
      </div>
    </div>
  );
}
