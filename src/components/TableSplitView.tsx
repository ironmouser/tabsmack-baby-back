"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { QRCodeSVG } from "qrcode.react";
import { AnimatePresence, motion } from "motion/react";
import NumberFlow from "@number-flow/react";
import { toast } from "sonner";
import {
  Users,
  QrCode,
  AlertTriangle,
  Check,
  ExternalLink,
  MessageSquare,
  Copy,
  Maximize2,
  ArrowRight,
} from "lucide-react";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
  DrawerFooter,
  DrawerClose,
} from "@/components/ui/drawer";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import type { HydratedReceiptState } from "@/lib/receipt-data";
import type { PaymentMethod } from "@/lib/split-math";

const CURRENCY_FORMAT = { style: "currency", currency: "USD" } as const;

function buildSmsHref(shareUrl: string, restaurantName: string): string {
  const body = `Claim your items on the ${restaurantName} tab before TabSmack roasts you: ${shareUrl}`;
  const encoded = encodeURIComponent(body);
  if (
    typeof navigator !== "undefined" &&
    /iPhone|iPad|iPod/i.test(navigator.userAgent)
  ) {
    return `sms://open?addresses=&body=${encoded}`;
  }
  return `sms:?body=${encoded}`;
}

function getInitial(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || "?";
}

export function TableSplitView({
  initialState,
}: {
  initialState: HydratedReceiptState;
}) {
  const [state, setState] = useState<HydratedReceiptState>(initialState);
  const prevStateRef = useRef<HydratedReceiptState>(initialState);

  const [activeDinerId, setActiveDinerId] = useState<number>(
    initialState.diners[0]?.id ?? 0
  );
  const [newDinerName, setNewDinerName] = useState("");
  const [clapBackText, setClapBackText] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const [clapBackOpen, setClapBackOpen] = useState(false);
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const slug = state.receipt.slug;

  const refreshState = useCallback(
    async (sseType?: string) => {
      const res = await fetch(`/api/receipts/${slug}`, { cache: "no-store" });
      if (!res.ok) return;
      const next: HydratedReceiptState = await res.json();
      const prev = prevStateRef.current;

      if (
        sseType === "banter_posted" &&
        next.banter[0]?.id !== prev.banter[0]?.id
      ) {
        const latest = next.banter[0];
        if (latest) {
          if (latest.type === "clap_back") {
            toast(`🔥 ${latest.authorName} just clapped back`);
          } else if (latest.type === "cash_roast") {
            toast(`💵 ${latest.authorName} triggered a cash roast`);
          } else {
            toast(`🎤 New table roast dropped`);
          }
        }
      } else if (sseType === "payment_updated") {
        const changed = next.diners.find((d) => {
          const old = prev.diners.find((p) => p.id === d.id);
          return old && old.paymentMethod !== d.paymentMethod && d.paymentMethod;
        });
        if (changed?.paymentMethod === "cash") {
          toast(`💵 ${changed.firstName} is paying cash`);
        } else if (changed?.paymentMethod) {
          toast(`✅ ${changed.firstName} chose ${changed.paymentMethod}`);
        }
      } else if (
        sseType === "diner_joined" &&
        next.diners.length > prev.diners.length
      ) {
        const newest = next.diners[next.diners.length - 1];
        if (newest) {
          toast(`👋 ${newest.firstName} joined the table`);
        }
      }

      prevStateRef.current = next;
      setState(next);
    },
    [slug]
  );

  useEffect(() => {
    const es = new EventSource(`/api/receipts/${slug}/stream`);
    es.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data);
        if (parsed.type && parsed.type !== "connected") {
          void refreshState(parsed.type);
        }
      } catch {
        // ignore keepalive/malformed
      }
    };
    return () => {
      es.close();
    };
  }, [slug, refreshState]);

  const activeDiner = state.diners.find((d) => d.id === activeDinerId);
  const activeBreakdown = state.split.diners.find(
    (d) => d.dinerId === activeDinerId
  );
  const hostDiner = state.diners[0];

  const shareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/s/${slug}`
      : `/s/${slug}`;

  async function handleJoinDiner(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newDinerName.trim();
    if (!trimmed) return;
    setBusyAction("join");
    try {
      const res = await fetch(`/api/receipts/${slug}/diners`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ firstName: trimmed }),
      });
      if (res.ok) {
        const { diner } = await res.json();
        setNewDinerName("");
        setActiveDinerId(diner.id);
        await refreshState();
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleToggleClaim(lineItemId: number) {
    if (!activeDinerId) return;
    await fetch(`/api/receipts/${slug}/claims`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lineItemId, dinerId: activeDinerId }),
    });
    await refreshState();
  }

  async function handleToggleShared(lineItemId: number) {
    await fetch(`/api/receipts/${slug}/claims`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lineItemId, toggleShared: true }),
    });
    await refreshState();
  }

  async function handleSelectPayment(method: Exclude<PaymentMethod, null>) {
    if (!activeDinerId) return;
    setBusyAction(`pay-${method}`);
    try {
      await fetch(`/api/receipts/${slug}/payment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dinerId: activeDinerId, paymentMethod: method }),
      });
      await refreshState();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleInterrogate() {
    setBusyAction("interrogate");
    try {
      await fetch(`/api/receipts/${slug}/interrogate`, { method: "POST" });
      await refreshState();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleClapBack(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDinerId || !clapBackText.trim()) return;
    setBusyAction("clapback");
    try {
      const res = await fetch(`/api/receipts/${slug}/clapback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dinerId: activeDinerId,
          content: clapBackText.trim(),
        }),
      });
      if (res.ok) {
        setClapBackText("");
        setClapBackOpen(false);
        await refreshState();
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Table link copied!");
    } catch {
      toast.error("Could not copy link");
    }
  }

  const cardPayers = state.split.diners.filter(
    (d) => d.paymentMethod === "card"
  );
  const settledCount = state.diners.filter(
    (d) => d.paymentMethod !== null || d.paymentStatus === "paid"
  ).length;

  const activeAmountCents = activeBreakdown
    ? activeBreakdown.paymentMethod === "card"
      ? activeBreakdown.cardAtTableCents
      : activeBreakdown.totalWithTipCents
    : 0;

  return (
    <main className="flex flex-col gap-4 pb-12">
      {/* Editorial Top Breadcrumb Bar */}
      <header className="flex items-center justify-between border-b border-black/[0.08] pb-2.5">
        <span className="truncate font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500">
          TABSMACK &bull; {state.receipt.restaurantName} &bull; #{slug}
        </span>
        <button
          type="button"
          onClick={() => setShareOpen(true)}
          className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-full bg-white px-2.5 text-[11px] font-semibold text-neutral-800 ring-1 ring-black/[0.08] active:scale-[0.98] transition-transform duration-150"
        >
          <QrCode className="h-3.5 w-3.5 text-[#FF4D2E]" aria-hidden="true" />
          <span>+ Guest QR</span>
        </button>
      </header>

      {/* Pinned Dark Banter Theater (#141416) */}
      <section className="sticky top-2 z-30 rounded-2xl bg-[#141416] p-4 text-[#F7F6F2] shadow-lg ring-1 ring-white/10">
        <span className="block font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-neutral-400">
          TABLE ROAST
        </span>

        <div className="mt-2 flex flex-col gap-2">
          <AnimatePresence initial={false}>
            {state.banter.slice(0, 2).map((event, index) => (
              <motion.div
                key={event.id}
                layout
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ type: "spring", stiffness: 420, damping: 28 }}
                className={
                  index === 0
                    ? "text-[13px] leading-relaxed text-[#F7F6F2]"
                    : "rounded-xl bg-white/[0.06] px-3 py-2 text-xs leading-snug text-[#F7F6F2]/85"
                }
              >
                {index > 0 && (
                  <span className="mr-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#FF4D2E]">
                    {event.authorName}:
                  </span>
                )}
                <span>{event.content}</span>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        {activeDiner && !activeDiner.clapBackUsed && (
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={() => setClapBackOpen(true)}
              className="min-h-[34px] rounded-md bg-[#FF4D2E] px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-white shadow-xs active:scale-[0.98] transition-transform duration-150"
            >
              1 CLAP BACK LEFT
            </button>
          </div>
        )}
      </section>

      {/* Active Diner Selector / Join */}
      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {state.diners.map((diner) => {
            const isSelected = diner.id === activeDinerId;
            return (
              <button
                key={diner.id}
                type="button"
                onClick={() => setActiveDinerId(diner.id)}
                className={`flex min-h-[38px] items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-all duration-150 active:scale-[0.98] ${
                  isSelected
                    ? "bg-[#141416] text-white shadow-xs"
                    : "bg-white text-neutral-700 ring-1 ring-black/[0.08]"
                }`}
              >
                <span>{diner.firstName}</span>
                {diner.paymentStatus === "paid" && (
                  <Check className="h-3 w-3 stroke-[3] text-[#16A34A]" />
                )}
              </button>
            );
          })}

          <form onSubmit={handleJoinDiner} className="flex items-center gap-1.5">
            <input
              type="text"
              maxLength={32}
              placeholder="+ Add diner..."
              value={newDinerName}
              onChange={(e) => setNewDinerName(e.target.value)}
              className="min-h-[38px] w-28 rounded-full bg-white px-3 text-xs text-neutral-950 ring-1 ring-black/[0.08] placeholder:text-neutral-400 focus:w-36 focus:ring-2 focus:ring-[#FF4D2E] focus:outline-none transition-all"
            />
            {newDinerName.trim() && (
              <button
                type="submit"
                disabled={busyAction === "join"}
                className="min-h-[38px] rounded-full bg-[#FF4D2E] px-3 text-xs font-semibold text-white active:scale-[0.98] transition-transform duration-150"
              >
                Join
              </button>
            )}
          </form>
        </div>
      </section>

      {/* Itemized Receipt Card (#FFFFFF) */}
      <section className="rounded-2xl bg-[#FFFFFF] p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06]">
        <div className="border-b border-black/[0.08] pb-2.5">
          <h1 className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-600">
            {state.receipt.restaurantName} &bull;{" "}
            {state.receipt.splitMode === "even"
              ? "EVEN SPLIT"
              : "ITEMIZED RECEIPT"}
          </h1>
        </div>

        {/* Unclaimed Alert */}
        {state.receipt.splitMode === "itemized" &&
          state.split.unclaimedItemIds.length > 0 && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-[#FF4D2E]/10 px-3 py-2 ring-1 ring-[#FF4D2E]/20">
              <span className="text-xs font-semibold tabular-nums text-[#FF4D2E]">
                {state.split.unclaimedItemIds.length} unclaimed (
                <NumberFlow
                  value={state.split.unclaimedFoodCents / 100}
                  format={CURRENCY_FORMAT}
                />
                )
              </span>
              <button
                type="button"
                disabled={busyAction === "interrogate"}
                onClick={handleInterrogate}
                className="min-h-[36px] rounded-lg bg-[#FF4D2E] px-2.5 text-[11px] font-bold text-white active:scale-[0.98] transition-transform duration-150"
              >
                {busyAction === "interrogate" ? "Roasting..." : "Interrogate"}
              </button>
            </div>
          )}

        {/* 2-Line Receipt Item Rows */}
        <div className="mt-2 flex flex-col divide-y divide-black/[0.05]">
          {state.items.map((item) => {
            const isClaimedByActive =
              item.claimedByDinerIds.includes(activeDinerId);
            const claimers = item.claimedByDinerIds
              .map((id) => state.diners.find((d) => d.id === id))
              .filter((d): d is NonNullable<typeof d> => Boolean(d));

            return (
              <div
                key={item.id}
                className={`py-3 transition-colors duration-200 ${
                  item.isSharedEvenly ? "rounded-lg bg-[#F7F6F2]/70 px-1.5" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    disabled={state.receipt.splitMode === "even"}
                    onClick={() => handleToggleClaim(item.id)}
                    className="flex min-h-[24px] flex-1 flex-col items-start text-left active:scale-[0.99] transition-transform duration-150"
                  >
                    <span className="text-[14px] font-medium text-neutral-950">
                      {item.name}
                    </span>
                  </button>
                  <span className="shrink-0 font-mono text-[14px] font-medium tabular-nums text-neutral-950">
                    <NumberFlow
                      value={item.priceCents / 100}
                      format={CURRENCY_FORMAT}
                    />
                  </span>
                </div>

                {/* Bottom Sub-row: Circular Claimer Chips + Table Split Pill */}
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={state.receipt.splitMode === "even"}
                    onClick={() => handleToggleClaim(item.id)}
                    className="flex min-h-[28px] flex-1 flex-wrap items-center gap-1 text-left"
                  >
                    {claimers.length === 0 && !item.isSharedEvenly ? (
                      <span
                        className={`text-[11px] ${
                          isClaimedByActive
                            ? "font-semibold text-[#141416]"
                            : "text-neutral-400"
                        }`}
                      >
                        Tap to claim
                      </span>
                    ) : (
                      <AnimatePresence initial={false}>
                        {claimers.map((diner) => (
                          <motion.span
                            key={diner.id}
                            initial={{ scale: 0.5, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.5, opacity: 0 }}
                            transition={{
                              type: "spring",
                              stiffness: 520,
                              damping: 24,
                            }}
                            title={diner.firstName}
                            className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold ${
                              diner.id === activeDinerId
                                ? "bg-[#141416] text-white"
                                : "bg-[#EAE8E1] text-neutral-700"
                            }`}
                          >
                            {getInitial(diner.firstName)}
                          </motion.span>
                        ))}
                      </AnimatePresence>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleShared(item.id)}
                    className={`flex min-h-[32px] shrink-0 items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition-colors active:scale-[0.98] ${
                      item.isSharedEvenly
                        ? "bg-[#FF4D2E]/12 text-[#FF4D2E]"
                        : "bg-[#F7F6F2] text-neutral-500 ring-1 ring-black/[0.06]"
                    }`}
                  >
                    <Users className="h-3 w-3" aria-hidden="true" />
                    <span>Table Split</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Receipt Totals */}
        <div className="mt-2 space-y-1.5 border-t border-black/[0.08] pt-3 text-[13px] text-neutral-600">
          <div className="flex justify-between tabular-nums">
            <span>Subtotal</span>
            <NumberFlow
              value={state.receipt.subtotalCents / 100}
              format={CURRENCY_FORMAT}
            />
          </div>
          {state.receipt.discountCents > 0 && (
            <div className="flex justify-between tabular-nums text-[#16A34A]">
              <span>Discount</span>
              <span>
                -
                <NumberFlow
                  value={state.receipt.discountCents / 100}
                  format={CURRENCY_FORMAT}
                />
              </span>
            </div>
          )}
          <div className="flex justify-between tabular-nums">
            <span>Tax &amp; Fees</span>
            <NumberFlow
              value={
                (state.receipt.taxCents + state.receipt.surchargeCents) / 100
              }
              format={CURRENCY_FORMAT}
            />
          </div>
          <div className="flex justify-between tabular-nums">
            <span>Tip ({state.receipt.tipPercent}%)</span>
            <NumberFlow
              value={state.split.tipCents / 100}
              format={CURRENCY_FORMAT}
            />
          </div>
          <Separator className="my-1.5 bg-black/[0.08]" />
          <div className="flex justify-between text-[15px] font-bold tabular-nums text-neutral-950">
            <span>Total</span>
            <NumberFlow
              value={state.split.grandTotalCents / 100}
              format={CURRENCY_FORMAT}
            />
          </div>
        </div>
      </section>

      {/* SPONSORED Native Ad Card */}
      <section className="flex items-center gap-3 rounded-2xl bg-[#FFFFFF] p-3.5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06]">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#EAE8E1] text-lg">
          🍰
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-neutral-400">
              SPONSORED
            </span>
            <span className="rounded bg-[#F7F6F2] px-1.5 py-0.5 font-mono text-[9px] text-neutral-400 ring-1 ring-black/[0.06]">
              Ad
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs font-semibold text-neutral-900">
            {state.offer.title}
          </p>
          <p className="truncate text-[11px] text-neutral-500">
            {state.offer.description}
          </p>
        </div>
      </section>

      {/* SERVER CHEAT SHEET Card (#FFFFFF) */}
      <section className="rounded-2xl bg-[#FFFFFF] p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-[18px] font-extrabold tracking-tight text-neutral-950">
              SERVER CHEAT SHEET
            </h2>
            <p className="mt-0.5 text-xs text-neutral-500">
              Hand cards to server for exact amounts:
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCheatSheetOpen(true)}
            className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg bg-[#F7F6F2] px-2.5 text-[11px] font-semibold text-neutral-800 ring-1 ring-black/[0.08] active:scale-[0.98] transition-transform duration-150"
          >
            <Maximize2 className="h-3 w-3" aria-hidden="true" />
            <span>Full View</span>
          </button>
        </div>

        <div className="mt-4 flex flex-col divide-y divide-black/[0.06]">
          {cardPayers.length === 0 ? (
            <p className="py-2 text-xs text-neutral-500">
              Tap &ldquo;Card at Table&rdquo; below to add a card to the server
              split.
            </p>
          ) : (
            cardPayers.map((diner, idx) => {
              const isMain = idx === 0;
              const amount = isMain
                ? state.split.mainUserCardRemainderCents
                : diner.cardAtTableCents;
              return (
                <div
                  key={diner.dinerId}
                  className="flex items-start justify-between py-2.5"
                >
                  <div>
                    <p className="text-[14px] font-semibold text-neutral-950">
                      {isMain
                        ? `Main Card (${diner.firstName} - Remainder)`
                        : `${diner.firstName} (Card)`}
                    </p>
                    {isMain && (
                      <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#16A34A]">
                        <Check className="h-3 w-3 stroke-[3]" />
                        PAID
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[14px] font-bold tabular-nums text-neutral-950">
                    <NumberFlow
                      value={amount / 100}
                      format={CURRENCY_FORMAT}
                    />
                  </span>
                </div>
              );
            })
          )}
        </div>

        <p className="mt-3 border-t border-black/[0.06] pt-2.5 text-[11px] text-neutral-400">
          Cards cover food &amp; tax. Server tips on slips.
        </p>

        {state.split.cardLimitWarning && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#FF4D2E]/10 px-3 py-2 text-xs font-medium text-[#FF4D2E] ring-1 ring-[#FF4D2E]/25">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              {state.split.cardPayerCount} cards at the table — many restaurants
              cap split cards at 4!
            </span>
          </div>
        )}
      </section>

      {/* SETTLE UP WITH HOST */}
      {activeBreakdown && (
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500">
              SETTLE UP WITH {(hostDiner?.firstName ?? "HOST").toUpperCase()}
            </span>
            <span className="font-mono text-xs font-bold tabular-nums text-neutral-950">
              {activeBreakdown.firstName}:{" "}
              <NumberFlow
                value={activeAmountCents / 100}
                format={CURRENCY_FORMAT}
              />
            </span>
          </div>

          <div className="flex flex-col gap-2">
            {(
              [
                {
                  id: "venmo",
                  label: "Venmo",
                  sub: null,
                  badge: "V",
                  badgeClass: "bg-[#008CFF] text-white",
                  amountCents: activeBreakdown.totalWithTipCents,
                  showAmountInTitle: true,
                },
                {
                  id: "cashapp",
                  label: "Cash App",
                  sub: null,
                  badge: "$",
                  badgeClass: "bg-[#00D632] text-white",
                  amountCents: activeBreakdown.totalWithTipCents,
                  showAmountInTitle: false,
                },
                {
                  id: "zelle",
                  label: "Zelle",
                  sub: null,
                  badge: "Z",
                  badgeClass: "bg-[#6D1ED4] text-white",
                  amountCents: activeBreakdown.totalWithTipCents,
                  showAmountInTitle: false,
                },
                {
                  id: "cash",
                  label: "Paying Cash",
                  sub: "Triggers cash roast",
                  badge: "💵",
                  badgeClass: "bg-[#EAE8E1] text-neutral-900",
                  amountCents: activeBreakdown.totalWithTipCents,
                  showAmountInTitle: false,
                },
                {
                  id: "card",
                  label: "Card at Table",
                  sub: "Pre-tip server split",
                  badge: "💳",
                  badgeClass: "bg-[#EAE8E1] text-neutral-900",
                  amountCents: activeBreakdown.cardAtTableCents,
                  showAmountInTitle: false,
                },
              ] as const
            ).map((option) => {
              const isSelected = activeBreakdown.paymentMethod === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  disabled={busyAction === `pay-${option.id}`}
                  onClick={() => handleSelectPayment(option.id)}
                  className={`flex min-h-[50px] w-full items-center justify-between rounded-xl bg-white px-3.5 py-2.5 text-left shadow-[0_1px_6px_rgba(0,0,0,0.03)] transition-all duration-150 active:scale-[0.98] ${
                    isSelected
                      ? "ring-2 ring-[#141416]"
                      : "ring-1 ring-black/[0.06]"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold ${option.badgeClass}`}
                    >
                      {option.badge}
                    </span>
                    <div>
                      <p className="text-[14px] font-semibold text-neutral-950">
                        {option.label}
                        {option.showAmountInTitle && (
                          <span className="ml-1 font-mono font-medium tabular-nums text-neutral-600">
                            (
                            <NumberFlow
                              value={option.amountCents / 100}
                              format={CURRENCY_FORMAT}
                            />
                            )
                          </span>
                        )}
                      </p>
                      {option.sub && (
                        <p className="text-[11px] text-neutral-500">
                          {option.sub}
                        </p>
                      )}
                    </div>
                  </div>

                  {isSelected ? (
                    <Badge className="gap-1 rounded-full bg-[#16A34A] px-2 py-0.5 text-[10px] font-bold text-white hover:bg-[#16A34A]">
                      <Check className="h-3 w-3 stroke-[3]" />
                      Settled
                    </Badge>
                  ) : (
                    <span className="font-mono text-xs font-medium tabular-nums text-neutral-400">
                      <NumberFlow
                        value={option.amountCents / 100}
                        format={CURRENCY_FORMAT}
                      />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* PARTNER OFFER Card */}
      <section className="flex items-center justify-between gap-3 rounded-2xl bg-[#EFECE5] p-3.5 ring-1 ring-black/[0.05]">
        <div className="min-w-0">
          <span className="block font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-neutral-500">
            💳 PARTNER OFFER
          </span>
          <p className="mt-0.5 text-xs font-semibold leading-snug text-neutral-800">
            Earn 4% Back on Dining — $0 Annual Fee
          </p>
        </div>
        <a
          href="#dining-cashback-partner"
          className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg bg-white px-3 text-[11px] font-semibold text-neutral-900 ring-1 ring-black/[0.08] active:scale-[0.98] transition-transform duration-150"
        >
          <span>Compare</span>
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </a>
      </section>

      {/* Bottom Settlement Summary */}
      <footer className="border-t border-black/[0.08] pt-3 text-center text-[13px] font-bold tabular-nums text-neutral-950">
        {settledCount} of {state.diners.length} Settled &bull;{" "}
        <NumberFlow
          value={state.split.grandTotalCents / 100}
          format={CURRENCY_FORMAT}
        />{" "}
        Total
      </footer>

      {/* Vaul Drawer: + Guest QR & Share */}
      <Drawer open={shareOpen} onOpenChange={setShareOpen}>
        <DrawerContent>
          <DrawerHeader>
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500">
              INVITE TABLE // /s/{slug}
            </span>
            <DrawerTitle>Scan or text the table link</DrawerTitle>
            <DrawerDescription>
              Zero login required. Diners tap their items in real time.
            </DrawerDescription>
          </DrawerHeader>

          <div className="flex flex-col items-center gap-4 px-5 py-3">
            <div className="rounded-2xl bg-[#FFFFFF] p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06]">
              <QRCodeSVG value={shareUrl} size={172} />
            </div>

            <div className="flex w-full gap-2">
              <a
                href={buildSmsHref(shareUrl, state.receipt.restaurantName)}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#FF4D2E] px-4 text-sm font-bold text-white shadow-sm active:scale-[0.98] transition-transform duration-150"
              >
                <MessageSquare className="h-4 w-4" aria-hidden="true" />
                Text Link (SMS)
              </a>
              <button
                type="button"
                onClick={handleCopyLink}
                className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-[#F7F6F2] px-4 text-sm font-semibold text-neutral-900 ring-1 ring-black/[0.08] active:scale-[0.98] transition-transform duration-150"
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                Copy
              </button>
            </div>

            {state.receipt.hasImage && (
              <a
                href={`/api/receipts/${slug}/image`}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#F7F6F2] px-3 text-xs font-semibold text-neutral-700 ring-1 ring-black/[0.06] active:scale-[0.98] transition-transform duration-150"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                View Original Receipt Photo
              </a>
            )}
          </div>

          <DrawerFooter>
            <DrawerClose asChild>
              <button
                type="button"
                className="min-h-[48px] w-full rounded-xl bg-[#141416] text-sm font-bold text-[#F7F6F2] active:scale-[0.98] transition-transform duration-150"
              >
                Done
              </button>
            </DrawerClose>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      {/* Vaul Drawer: 1-Turn Clap Back Composer */}
      <Drawer open={clapBackOpen} onOpenChange={setClapBackOpen}>
        <DrawerContent
          className="bg-[#141416] text-[#F7F6F2] ring-white/10"
          handleClassName="bg-white/25"
        >
          <DrawerHeader>
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#FF4D2E]">
              1-TURN CLAP BACK // {activeDiner?.firstName ?? "DINER"}
            </span>
            <DrawerTitle className="text-[#F7F6F2]">
              Defend your honor at the table
            </DrawerTitle>
            <DrawerDescription className="text-[#F7F6F2]/60">
              One shot per diner. TabSmack AI will reply with a &lt;15-word
              closer.
            </DrawerDescription>
          </DrawerHeader>

          <form
            onSubmit={handleClapBack}
            className="flex flex-col gap-3 px-5 py-3"
          >
            <textarea
              rows={3}
              maxLength={140}
              placeholder={`Clap back as ${activeDiner?.firstName ?? "Diner"}...`}
              value={clapBackText}
              onChange={(e) => setClapBackText(e.target.value)}
              className="w-full rounded-2xl bg-white/[0.06] p-3.5 text-base text-[#F7F6F2] ring-1 ring-white/15 placeholder:text-[#F7F6F2]/35 focus:ring-2 focus:ring-[#FF4D2E] focus:outline-none"
            />
            <div className="flex items-center justify-between font-mono text-[11px] text-[#F7F6F2]/50">
              <span>MAX 140 CHARS</span>
              <span className="tabular-nums">{clapBackText.length}/140</span>
            </div>

            <button
              type="submit"
              disabled={busyAction === "clapback" || !clapBackText.trim()}
              className="min-h-[52px] w-full rounded-2xl bg-[#FF4D2E] text-base font-bold text-white shadow-[0_6px_20px_rgba(255,77,46,0.35)] disabled:opacity-50 active:scale-[0.98] transition-transform duration-150"
            >
              {busyAction === "clapback" ? "Sending..." : "Send Clap Back"}
            </button>
          </form>

          <DrawerFooter>
            <DrawerClose asChild>
              <button
                type="button"
                className="min-h-[44px] w-full rounded-xl bg-white/10 text-sm font-semibold text-[#F7F6F2] active:scale-[0.98] transition-transform duration-150"
              >
                Cancel
              </button>
            </DrawerClose>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      {/* Vaul Drawer: Ultra-High-Contrast Server Cheat Sheet */}
      <Drawer open={cheatSheetOpen} onOpenChange={setCheatSheetOpen}>
        <DrawerContent
          className="bg-[#FFFFFF] text-[#000000] ring-black/15"
          handleClassName="bg-black/25"
        >
          <DrawerHeader className="border-b-2 border-[#000000] pb-4">
            <span className="font-mono text-xs font-bold uppercase tracking-[0.12em] text-[#000000]">
              SERVER CHEAT SHEET (PRE-TIP)
            </span>
            <DrawerTitle className="text-xl font-extrabold text-[#000000]">
              Show this screen to your server
            </DrawerTitle>
          </DrawerHeader>

          <div className="flex flex-col gap-4 px-5 py-5">
            {cardPayers.length === 0 ? (
              <p className="text-base font-semibold text-neutral-600">
                No diners have selected &ldquo;Card at Table&rdquo; yet.
              </p>
            ) : (
              cardPayers.map((diner, idx) => {
                const isMain = idx === 0;
                const amount = isMain
                  ? state.split.mainUserCardRemainderCents
                  : diner.cardAtTableCents;
                return (
                  <div
                    key={diner.dinerId}
                    className="flex items-baseline justify-between border-b border-dashed border-black/30 pb-3 text-[24px] font-extrabold tracking-tight tabular-nums text-[#000000]"
                  >
                    <span>
                      {diner.firstName}
                      {isMain ? " (Main Card)" : ""}
                    </span>
                    <span>
                      <NumberFlow
                        value={amount / 100}
                        format={CURRENCY_FORMAT}
                      />
                    </span>
                  </div>
                );
              })
            )}
          </div>

          <DrawerFooter>
            <DrawerClose asChild>
              <button
                type="button"
                className="min-h-[54px] w-full rounded-2xl bg-[#000000] text-lg font-bold text-[#FFFFFF] active:scale-[0.98] transition-transform duration-150"
              >
                Done
              </button>
            </DrawerClose>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    </main>
  );
}
