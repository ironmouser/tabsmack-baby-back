"use client";

import { useState, useEffect, useCallback } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Flame,
  Users,
  Share2,
  Receipt,
  CreditCard,
  X,
  AlertTriangle,
  Check,
  ExternalLink,
  MessageSquare,
} from "lucide-react";
import type { HydratedReceiptState } from "@/lib/receipt-data";
import type { PaymentMethod } from "@/lib/split-math";

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function buildSmsHref(shareUrl: string, restaurantName: string): string {
  const body = `Claim your items on the ${restaurantName} tab before TabSmack roasts you: ${shareUrl}`;
  const encoded = encodeURIComponent(body);
  if (typeof navigator !== "undefined" && /iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    return `sms://open?addresses=&body=${encoded}`;
  }
  return `sms:?body=${encoded}`;
}

export function TableSplitView({
  initialState,
}: {
  initialState: HydratedReceiptState;
}) {
  const [state, setState] = useState<HydratedReceiptState>(initialState);
  const [activeDinerId, setActiveDinerId] = useState<number>(
    initialState.diners[0]?.id ?? 0
  );
  const [newDinerName, setNewDinerName] = useState("");
  const [clapBackText, setClapBackText] = useState("");
  const [showShare, setShowShare] = useState(false);
  const [showCheatSheet, setShowCheatSheet] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const slug = state.receipt.slug;

  const refreshState = useCallback(async () => {
    const res = await fetch(`/api/receipts/${slug}`, { cache: "no-store" });
    if (res.ok) {
      const next: HydratedReceiptState = await res.json();
      setState(next);
    }
  }, [slug]);

  useEffect(() => {
    const es = new EventSource(`/api/receipts/${slug}/stream`);
    es.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data);
        if (parsed.type && parsed.type !== "connected") {
          void refreshState();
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
        await refreshState();
      }
    } finally {
      setBusyAction(null);
    }
  }

  const cardPayers = state.split.diners.filter(
    (d) => d.paymentMethod === "card"
  );

  return (
    <main className="flex flex-col gap-4 pb-10">
      {/* Shared Banter Theater (#141416) */}
      <section className="rounded-2xl bg-[#141416] p-4 text-[#F7F6F2] shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-[#FF4D2E]" aria-hidden="true" />
            <span className="font-mono text-xs uppercase tracking-wider text-[#FF4D2E]">
              BANTER THEATER // LVL {state.receipt.smackLevel}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowShare((s) => !s)}
            className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-white/10 px-2.5 text-xs font-semibold text-[#F7F6F2]"
          >
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            Share Table
          </button>
        </div>

        <div className="mt-3 flex flex-col gap-2.5">
          {state.banter.slice(0, 4).map((event) => (
            <div
              key={event.id}
              className={`rounded-xl px-3 py-2 text-sm leading-snug ${
                event.type === "clap_back"
                  ? "border border-[#FF4D2E]/40 bg-[#FF4D2E]/10"
                  : "bg-white/5"
              }`}
            >
              <span className="mr-1.5 font-mono text-[11px] uppercase tracking-wider text-[#FF4D2E]">
                {event.authorName}:
              </span>
              <span>{event.content}</span>
            </div>
          ))}
        </div>

        {activeDiner && !activeDiner.clapBackUsed && (
          <form onSubmit={handleClapBack} className="mt-3 flex gap-2">
            <input
              type="text"
              maxLength={140}
              placeholder={`Clap back as ${activeDiner.firstName} (140 chars)...`}
              value={clapBackText}
              onChange={(e) => setClapBackText(e.target.value)}
              className="min-h-[44px] flex-1 rounded-xl border border-white/15 bg-white/5 px-3 text-sm text-[#F7F6F2] placeholder:text-[#F7F6F2]/40 focus:border-[#FF4D2E] focus:outline-none"
            />
            <button
              type="submit"
              disabled={busyAction === "clapback" || !clapBackText.trim()}
              className="min-h-[44px] rounded-xl bg-[#FF4D2E] px-3.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              Clap Back
            </button>
          </form>
        )}
      </section>

      {/* Share / QR / SMS Drawer */}
      {showShare && (
        <section className="rounded-2xl border border-[#E5E2D9] bg-[#FFFFFF] p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs uppercase tracking-wider text-[#6B6860]">
              INVITE TABLE // /s/{slug}
            </span>
            <button
              type="button"
              onClick={() => setShowShare(false)}
              className="p-1 text-[#6B6860]"
              aria-label="Close share panel"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 flex flex-col items-center gap-3">
            <div className="rounded-xl border border-[#E5E2D9] bg-white p-3">
              <QRCodeSVG value={shareUrl} size={148} />
            </div>
            <div className="flex w-full gap-2">
              <a
                href={buildSmsHref(shareUrl, state.receipt.restaurantName)}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#141416] px-3 text-sm font-semibold text-[#F7F6F2]"
              >
                <MessageSquare className="h-4 w-4" aria-hidden="true" />
                Text Link (SMS)
              </a>
              {state.receipt.hasImage && (
                <a
                  href={`/api/receipts/${slug}/image`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#E5E2D9] bg-[#F7F6F2] px-3 text-sm font-semibold text-[#141416]"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  Receipt
                </a>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Active Diner Selector / Join */}
      <section className="rounded-2xl border border-[#E5E2D9] bg-[#FFFFFF] p-4 shadow-xs">
        <div className="flex flex-wrap gap-2">
          {state.diners.map((diner) => {
            const isSelected = diner.id === activeDinerId;
            return (
              <button
                key={diner.id}
                type="button"
                onClick={() => setActiveDinerId(diner.id)}
                className={`min-h-[44px] rounded-xl border px-3.5 text-sm font-semibold transition ${
                  isSelected
                    ? "border-[#FF4D2E] bg-[#FF4D2E] text-white"
                    : "border-[#E5E2D9] bg-[#F7F6F2] text-[#141416]"
                }`}
              >
                {diner.firstName}
                {diner.paymentStatus === "paid" && " ✓"}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleJoinDiner} className="mt-3 flex gap-2">
          <input
            type="text"
            maxLength={32}
            placeholder="Add diner first name..."
            value={newDinerName}
            onChange={(e) => setNewDinerName(e.target.value)}
            className="min-h-[44px] flex-1 rounded-xl border border-[#E5E2D9] bg-[#F7F6F2] px-3 text-sm text-[#141416] placeholder:text-[#6B6860] focus:border-[#FF4D2E] focus:outline-none"
          />
          <button
            type="submit"
            disabled={busyAction === "join" || !newDinerName.trim()}
            className="min-h-[44px] rounded-xl bg-[#141416] px-4 text-sm font-semibold text-[#F7F6F2] disabled:opacity-50"
          >
            Join
          </button>
        </form>
      </section>

      {/* Thermal Receipt Card */}
      <section className="rounded-2xl border border-[#E5E2D9] bg-[#FFFFFF] p-4 shadow-xs">
        <div className="flex items-center justify-between border-b border-dashed border-[#E5E2D9] pb-3">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-[#6B6860]" aria-hidden="true" />
            <div>
              <h1 className="font-mono text-xs font-bold uppercase tracking-wider text-[#141416]">
                {state.receipt.restaurantName}
              </h1>
              <p className="font-mono text-[11px] uppercase tracking-wider text-[#6B6860]">
                #{slug} {"//"} {state.receipt.splitMode}
              </p>
            </div>
          </div>
          <span className="font-mono text-sm font-bold tabular-nums text-[#141416]">
            {formatCents(state.split.grandTotalCents)}
          </span>
        </div>

        {/* Unclaimed Alert */}
        {state.receipt.splitMode === "itemized" &&
          state.split.unclaimedItemIds.length > 0 && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#FF4D2E]/30 bg-[#FF4D2E]/10 px-3 py-2">
              <span className="text-xs font-semibold text-[#FF4D2E] tabular-nums">
                {state.split.unclaimedItemIds.length} unclaimed (
                {formatCents(state.split.unclaimedFoodCents)})
              </span>
              <button
                type="button"
                disabled={busyAction === "interrogate"}
                onClick={handleInterrogate}
                className="min-h-[36px] rounded-lg bg-[#FF4D2E] px-2.5 text-xs font-semibold text-white"
              >
                {busyAction === "interrogate" ? "Roasting..." : "Interrogate"}
              </button>
            </div>
          )}

        {/* Line Items */}
        <div className="mt-3 flex flex-col divide-y divide-dashed divide-[#E5E2D9]">
          {state.items.map((item) => {
            const isClaimedByActive = item.claimedByDinerIds.includes(
              activeDinerId
            );
            const claimerNames = item.claimedByDinerIds
              .map(
                (id) => state.diners.find((d) => d.id === id)?.firstName ?? "?"
              )
              .join(", ");

            return (
              <div
                key={item.id}
                className="flex min-h-[52px] items-center justify-between gap-2 py-2.5"
              >
                <button
                  type="button"
                  disabled={state.receipt.splitMode === "even"}
                  onClick={() => handleToggleClaim(item.id)}
                  className="flex min-h-[44px] flex-1 items-center gap-2.5 text-left"
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
                      isClaimedByActive || item.isSharedEvenly
                        ? "border-[#16A34A] bg-[#16A34A] text-white"
                        : "border-[#E5E2D9] bg-[#F7F6F2]"
                    }`}
                  >
                    {(isClaimedByActive || item.isSharedEvenly) && (
                      <Check className="h-3.5 w-3.5" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[#141416]">
                      {item.name}
                    </p>
                    <p className="text-xs text-[#6B6860]">
                      {item.isSharedEvenly
                        ? "Shared evenly by table"
                        : claimerNames || "Unclaimed"}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleShared(item.id)}
                  title="Toggle Table Split"
                  className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border px-2 text-xs ${
                    item.isSharedEvenly
                      ? "border-[#141416] bg-[#141416] text-white"
                      : "border-[#E5E2D9] bg-[#F7F6F2] text-[#6B6860]"
                  }`}
                >
                  <Users className="h-4 w-4" aria-hidden="true" />
                </button>

                <span className="w-16 text-right font-mono text-sm font-semibold tabular-nums text-[#141416]">
                  {formatCents(item.priceCents)}
                </span>
              </div>
            );
          })}
        </div>

        {/* Receipt Totals */}
        <div className="mt-3 space-y-1 border-t border-dashed border-[#E5E2D9] pt-3 text-xs text-[#6B6860]">
          <div className="flex justify-between tabular-nums">
            <span>Subtotal</span>
            <span>{formatCents(state.receipt.subtotalCents)}</span>
          </div>
          {state.receipt.discountCents > 0 && (
            <div className="flex justify-between tabular-nums text-[#16A34A]">
              <span>Discount</span>
              <span>-{formatCents(state.receipt.discountCents)}</span>
            </div>
          )}
          <div className="flex justify-between tabular-nums">
            <span>Tax</span>
            <span>{formatCents(state.receipt.taxCents)}</span>
          </div>
          {state.receipt.surchargeCents > 0 && (
            <div className="flex justify-between tabular-nums">
              <span>Surcharge / Fees</span>
              <span>{formatCents(state.receipt.surchargeCents)}</span>
            </div>
          )}
          <div className="flex justify-between tabular-nums">
            <span>Tip ({state.receipt.tipPercent}%)</span>
            <span>{formatCents(state.split.tipCents)}</span>
          </div>
          <div className="flex justify-between pt-1 text-sm font-bold tabular-nums text-[#141416]">
            <span>Grand Total</span>
            <span>{formatCents(state.split.grandTotalCents)}</span>
          </div>
        </div>
      </section>

      {/* Active Diner Settlement */}
      {activeBreakdown && (
        <section className="rounded-2xl border border-[#E5E2D9] bg-[#FFFFFF] p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs uppercase tracking-wider text-[#6B6860]">
              {activeBreakdown.firstName}&apos;S SHARE
            </span>
            <span className="font-mono text-xl font-bold tabular-nums text-[#141416]">
              {activeBreakdown.paymentMethod === "card"
                ? formatCents(activeBreakdown.cardAtTableCents)
                : formatCents(activeBreakdown.totalWithTipCents)}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[#6B6860] tabular-nums">
            Food {formatCents(activeBreakdown.foodCents)} + Tax/Fees{" "}
            {formatCents(
              activeBreakdown.taxCents + activeBreakdown.surchargeCents
            )}
            {activeBreakdown.paymentMethod === "card"
              ? " (Pre-Tip Card)"
              : ` + Tip ${formatCents(activeBreakdown.tipCents)}`}
          </p>

          <div className="mt-3 grid grid-cols-5 gap-1.5">
            {(["venmo", "cashapp", "zelle", "cash", "card"] as const).map(
              (method) => (
                <button
                  key={method}
                  type="button"
                  disabled={busyAction === `pay-${method}`}
                  onClick={() => handleSelectPayment(method)}
                  className={`min-h-[44px] rounded-xl border text-xs font-semibold capitalize transition ${
                    activeBreakdown.paymentMethod === method
                      ? "border-[#141416] bg-[#141416] text-white"
                      : "border-[#E5E2D9] bg-[#F7F6F2] text-[#141416]"
                  }`}
                >
                  {method}
                </button>
              )
            )}
          </div>

          {state.split.cardLimitWarning && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#FF4D2E]/30 bg-[#FF4D2E]/10 px-3 py-2 text-xs font-medium text-[#FF4D2E]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {state.split.cardPayerCount} cards at the table — many
                restaurants cap split cards at 4!
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowCheatSheet(true)}
            className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[#141416] bg-[#F7F6F2] text-sm font-bold text-[#141416]"
          >
            <CreditCard className="h-4 w-4" aria-hidden="true" />
            Server Cheat Sheet ({cardPayers.length} Card
            {cardPayers.length === 1 ? "" : "s"})
          </button>
        </section>
      )}

      {/* Contextual Offer Slot */}
      <section className="rounded-2xl border border-[#E5E2D9] bg-[#FFFFFF] p-4 shadow-xs">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase tracking-wider text-[#6B6860]">
            Sponsored
          </span>
          <span className="font-mono text-[10px] uppercase tracking-wider text-[#6B6860]">
            {state.offer.category.replace("_", " ")}
          </span>
        </div>
        <h2 className="mt-1 text-sm font-bold text-[#141416]">
          {state.offer.title}
        </h2>
        <p className="mt-0.5 text-xs text-[#6B6860]">
          {state.offer.description}
        </p>
        <a
          href={state.offer.href}
          className="mt-2.5 inline-flex min-h-[40px] items-center rounded-xl bg-[#F7F6F2] px-3 text-xs font-semibold text-[#141416]"
        >
          {state.offer.ctaLabel}
        </a>
      </section>

      {/* Full-Screen High-Contrast Server Cheat Sheet Modal */}
      {showCheatSheet && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Server Cheat Sheet"
          className="fixed inset-0 z-50 flex flex-col justify-between bg-[#FFFFFF] p-6 text-[#000000]"
        >
          <div>
            <div className="flex items-center justify-between border-b-2 border-[#000000] pb-4">
              <span className="font-mono text-sm font-bold uppercase tracking-wider">
                SERVER CHEAT SHEET (PRE-TIP)
              </span>
              <button
                type="button"
                onClick={() => setShowCheatSheet(false)}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border-2 border-[#000000]"
                aria-label="Close cheat sheet"
              >
                <X className="h-6 w-6" />
              </button>
            </div>

            <div className="mt-6 flex flex-col gap-5">
              {cardPayers.map((diner, idx) => {
                const isMain = idx === 0;
                const amount = isMain
                  ? state.split.mainUserCardRemainderCents
                  : diner.cardAtTableCents;
                return (
                  <div
                    key={diner.dinerId}
                    className="flex items-baseline justify-between border-b border-dashed border-black/30 pb-3 text-2xl font-extrabold tabular-nums"
                  >
                    <span>
                      {diner.firstName}
                      {isMain ? " (Main)" : ""}
                    </span>
                    <span>{formatCents(amount)}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowCheatSheet(false)}
            className="min-h-[56px] w-full rounded-2xl bg-[#000000] text-lg font-bold text-[#FFFFFF]"
          >
            Done
          </button>
        </div>
      )}
    </main>
  );
}
