"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, animate, motion, useMotionValue, type PanInfo } from "motion/react";
import NumberFlow from "@number-flow/react";
import { ArrowRight, LogOut, Receipt, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { LocaleToggle, useLocale } from "@/components/LocaleProvider";
import { signOut } from "@/lib/auth-client";
import {
  ReceiptScannerForm,
  type WizardStep,
} from "@/components/ReceiptScannerForm";
import {
  PaymentHandlesDrawer,
  type PaymentHandlesValue,
} from "@/components/PaymentHandlesDrawer";
import type { GroupWithMembers } from "@/lib/groups-data";
import type { RecentReceiptSummary } from "@/lib/receipt-data";

const CURRENCY_FORMAT = { style: "currency", currency: "USD" } as const;
const SWIPE_OPEN_OFFSET = -92;
const SWIPE_ACTIVATION_THRESHOLD = 18;
const SWIPE_SPRING = { type: "spring", stiffness: 420, damping: 36 } as const;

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
  const router = useRouter();
  const [handlesOpen, setHandlesOpen] = useState(false);
  const [handles, setHandles] = useState<PaymentHandlesValue>(initialHandles);
  const [receipts, setReceipts] = useState<RecentReceiptSummary[]>(recentReceipts);
  const [swipedSlug, setSwipedSlug] = useState<string | null>(null);
  const [deletingSlug, setDeletingSlug] = useState<string | null>(null);
  const [scannerStep, setScannerStep] = useState<WizardStep>("capture");
  const { t } = useLocale();

  useEffect(() => {
    setReceipts(recentReceipts);
  }, [recentReceipts]);

  async function handleDeleteReceipt(slug: string) {
    setDeletingSlug(slug);
    try {
      const res = await fetch(`/api/receipts/${slug}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || t.home.deleteErrorToast);
      }
      setReceipts((prev) => prev.filter((item) => item.slug !== slug));
      setSwipedSlug((prev) => (prev === slug ? null : prev));
      toast.success(t.home.deletedToast);
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t.home.deleteErrorToast
      );
    } finally {
      setDeletingSlug(null);
    }
  }

  const hasAnyHandle = Boolean(
    handles.venmoHandle || handles.cashappHandle || handles.zelleContact
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Sticky Coral Safe-Area Strip Framing Floating White Control Pill */}
      <header className="sticky top-0 z-30 w-full bg-[#d33b30] shadow-xs">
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
        initialHandles={handles}
        onHandlesUpdated={setHandles}
        onStepChange={setScannerStep}
      />

      {scannerStep === "capture" && receipts.length > 0 && (
        <>
          <div aria-hidden="true" className="section-band" />
          <section className="flex flex-col gap-2.5">
            <div className="flex items-baseline justify-between gap-2 px-0.5">
              <h2 className="section-title">{t.home.recentTabsTitle}</h2>
              <span className="text-[12px] font-medium text-[#6B6860]">
                {t.home.recentCount(receipts.length)}
              </span>
            </div>
            <div className="elev-1 overflow-hidden rounded-2xl px-4 py-3">
              <div className="flex flex-col divide-y divide-black/[0.06]">
                <AnimatePresence initial={false}>
                  {receipts.map((tab) => (
                    <SwipeableTabRow
                      key={tab.id}
                      tab={tab}
                      isSwiped={swipedSlug === tab.slug}
                      isDeleting={deletingSlug === tab.slug}
                      onSwipeChange={setSwipedSlug}
                      onDelete={handleDeleteReceipt}
                    />
                  ))}
                </AnimatePresence>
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

interface SwipeableTabRowProps {
  tab: RecentReceiptSummary;
  isSwiped: boolean;
  isDeleting: boolean;
  onSwipeChange: (slug: string | null) => void;
  onDelete: (slug: string) => Promise<void>;
}

/**
 * Recent tab row with a horizontal swipe deadzone so light touches and vertical
 * scrolling do not shift the item before an intentional swipe begins.
 */
function SwipeableTabRow({
  tab,
  isSwiped,
  isDeleting,
  onSwipeChange,
  onDelete,
}: SwipeableTabRowProps) {
  const { t } = useLocale();
  const x = useMotionValue(isSwiped ? SWIPE_OPEN_OFFSET : 0);
  const panActiveRef = useRef(false);
  const panCancelledRef = useRef(false);
  const didDragRef = useRef(false);
  const baseXRef = useRef(0);

  useEffect(() => {
    const controls = animate(x, isSwiped ? SWIPE_OPEN_OFFSET : 0, SWIPE_SPRING);
    return () => controls.stop();
  }, [isSwiped, x]);

  const allSettled = tab.dinerCount > 0 && tab.settledCount >= tab.dinerCount;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.18 }}
      className="relative overflow-hidden"
    >
      <div className="absolute inset-y-1 right-0 flex items-center justify-end">
        <button
          type="button"
          disabled={isDeleting}
          onClick={() => void onDelete(tab.slug)}
          aria-label={`${t.home.deleteBtn} ${tab.restaurantName}`}
          className="flex h-full min-h-[44px] min-w-[84px] items-center justify-center gap-1 rounded-xl bg-[#DC2626] px-3 text-[12px] font-bold text-white shadow-xs active:scale-[0.97] transition-transform disabled:opacity-60"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isDeleting ? t.home.deletingBtn : t.home.deleteBtn}</span>
        </button>
      </div>

      <motion.div
        style={{ x }}
        onPanStart={() => {
          panActiveRef.current = false;
          panCancelledRef.current = false;
          didDragRef.current = false;
          baseXRef.current = isSwiped ? SWIPE_OPEN_OFFSET : 0;
        }}
        onPan={(
          _event: MouseEvent | TouchEvent | PointerEvent,
          info: PanInfo
        ) => {
          if (panCancelledRef.current) return;

          if (!panActiveRef.current) {
            if (
              Math.abs(info.offset.y) > 12 &&
              Math.abs(info.offset.y) > Math.abs(info.offset.x)
            ) {
              panCancelledRef.current = true;
              return;
            }
            if (Math.abs(info.offset.x) < SWIPE_ACTIVATION_THRESHOLD) {
              return;
            }
            panActiveRef.current = true;
            didDragRef.current = true;
          }

          const effectiveDelta =
            info.offset.x - Math.sign(info.offset.x) * SWIPE_ACTIVATION_THRESHOLD;
          const rawX = baseXRef.current + effectiveDelta;

          if (rawX > 0) {
            x.set(rawX * 0.05);
          } else if (rawX < SWIPE_OPEN_OFFSET) {
            x.set(SWIPE_OPEN_OFFSET + (rawX - SWIPE_OPEN_OFFSET) * 0.15);
          } else {
            x.set(rawX);
          }
        }}
        onPanEnd={(
          _event: MouseEvent | TouchEvent | PointerEvent,
          info: PanInfo
        ) => {
          if (!panActiveRef.current) return;

          const currentX = x.get();
          const effectiveDelta =
            info.offset.x - Math.sign(info.offset.x) * SWIPE_ACTIVATION_THRESHOLD;

          if (isSwiped) {
            if (
              info.offset.x > 20 ||
              info.velocity.x > 180 ||
              currentX > SWIPE_OPEN_OFFSET / 2
            ) {
              onSwipeChange(null);
            } else {
              animate(x, SWIPE_OPEN_OFFSET, SWIPE_SPRING);
            }
          } else if (
            effectiveDelta < -36 ||
            info.velocity.x < -220 ||
            currentX < SWIPE_OPEN_OFFSET / 2
          ) {
            onSwipeChange(tab.slug);
          } else {
            animate(x, 0, SWIPE_SPRING);
          }
        }}
        className="relative bg-[#fcfbf9] touch-pan-y select-none"
      >
        <Link
          href={`/s/${tab.slug}`}
          draggable={false}
          onClick={(e) => {
            if (didDragRef.current) {
              e.preventDefault();
              didDragRef.current = false;
              return;
            }
            if (isSwiped) {
              e.preventDefault();
              onSwipeChange(null);
            }
          }}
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
                    allSettled ? "font-semibold text-[#16A34A]" : ""
                  }
                >
                  {t.home.settledFraction(tab.settledCount, tab.dinerCount)}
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
      </motion.div>
    </motion.div>
  );
}
