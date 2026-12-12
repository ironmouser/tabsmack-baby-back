"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Image from "next/image";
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
  Gavel,
  UserPlus,
  ChevronDown,
  ChevronUp,
  Lock,
  Flame,
  Headphones,
  Pause,
  Share2,
  Sparkles,
  Trophy,
  Volume2,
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
import { MissingHandlesToast } from "@/components/MissingHandlesToast";
import { PostSettlementCard } from "@/components/PostSettlementCard";
import { TableUpgradeDrawer } from "@/components/TableUpgradeDrawer";
import { getPersonaMetaById } from "@/lib/personas";
import { Separator } from "@/components/ui/separator";
import type { HydratedReceiptState } from "@/lib/receipt-data";
import type { PaymentMethod } from "@/lib/split-math";

type TableTab = "claim" | "settle" | "summary";

const CURRENCY_FORMAT = { style: "currency", currency: "USD" } as const;

function buildSmsHref(
  shareUrl: string,
  restaurantName: string,
  customBody?: string
): string {
  const body =
    customBody ??
    `Claim your items on the ${restaurantName} tab before TabSmack roasts you: ${shareUrl}`;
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
  isHostView = false,
  initialShareOpen = false,
  initialTab = "claim",
  collectionsSent = false,
}: {
  initialState: HydratedReceiptState;
  isHostView?: boolean;
  initialShareOpen?: boolean;
  initialTab?: TableTab;
  collectionsSent?: boolean;
}) {
  const [state, setState] = useState<HydratedReceiptState>(initialState);
  const prevStateRef = useRef<HydratedReceiptState>(initialState);

  const [activeTab, setActiveTab] = useState<TableTab>(initialTab);
  const [activeDinerId, setActiveDinerId] = useState<number>(
    initialState.diners[0]?.id ?? 0
  );
  const [newDinerName, setNewDinerName] = useState("");
  const [clapBackText, setClapBackText] = useState("");
  const [shareOpen, setShareOpen] = useState(initialShareOpen);
  const [clapBackOpen, setClapBackOpen] = useState(false);
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);
  const [cheatSheetExpanded, setCheatSheetExpanded] = useState(false);
  const [banterExpanded, setBanterExpanded] = useState(false);
  const [evenItemsExpanded, setEvenItemsExpanded] = useState(false);
  const [whoAreYouOpen, setWhoAreYouOpen] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [isPlayingRoast, setIsPlayingRoast] = useState(false);
  const [sharingAudio, setSharingAudio] = useState(false);
  const [generatingRoast, setGeneratingRoast] = useState(false);
  const [customTipInput, setCustomTipInput] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const roastAudioRef = useRef<HTMLAudioElement | null>(null);

  // Phase 5 Join Group state
  const [joinFirstName, setJoinFirstName] = useState(
    initialState.diners[0]?.firstName ?? ""
  );
  const [joinPhone, setJoinPhone] = useState("");
  const [joinedGroup, setJoinedGroup] = useState(false);

  const slug = state.receipt.slug;

  useEffect(() => {
    if (isHostView) return;
    try {
      const saved = window.localStorage.getItem(`tabsmack:diner:${slug}`);
      const parsedId = saved ? Number(saved) : NaN;
      if (
        Number.isInteger(parsedId) &&
        initialState.diners.some((d) => d.id === parsedId)
      ) {
        setActiveDinerId(parsedId);
        return;
      }
    } catch {
      // ignore storage access issues
    }
    if (initialState.diners.length > 0) {
      setWhoAreYouOpen(true);
    }
  }, [isHostView, slug, initialState.diners]);

  function selectActiveDiner(dinerId: number) {
    setActiveDinerId(dinerId);
    setWhoAreYouOpen(false);
    if (!isHostView) {
      try {
        window.localStorage.setItem(`tabsmack:diner:${slug}`, String(dinerId));
      } catch {
        // ignore storage access issues
      }
    }
  }

  useEffect(() => {
    if (collectionsSent) {
      toast.success("Petty Collections ($0.99) notice sent!");
    }
  }, [collectionsSent]);

  const activeDiner = state.diners.find((d) => d.id === activeDinerId);
  useEffect(() => {
    if (activeDiner?.firstName) {
      setJoinFirstName(activeDiner.firstName);
    }
  }, [activeDiner?.firstName]);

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
      } else if (isHostView && sseType === "payment_updated") {
        const changed = next.diners.find((d) => {
          const old = prev.diners.find((p) => p.id === d.id);
          return (
            old &&
            (old.paymentMethod !== d.paymentMethod ||
              old.paymentStatus !== d.paymentStatus)
          );
        });
        if (changed?.paymentMethod === "cash" && changed.paymentStatus === "paid") {
          toast.success(`💵 Cash confirmed from ${changed.firstName}`);
        } else if (changed?.paymentMethod === "cash") {
          toast(`💵 ${changed.firstName} is paying cash`);
        } else if (changed?.paymentMethod) {
          toast(`✅ ${changed.firstName} chose ${changed.paymentMethod}`);
        }
      } else if (sseType === "table_upgraded") {
        const upgrader = next.receipt.upgradedByName || "The host";
        const tierLabel =
          next.receipt.tier === "audio_upgrade"
            ? "Unhinged Audio"
            : "Unhinged Text";
        toast(`🔥 ${upgrader} just upgraded the table to ${tierLabel}!`);
      } else if (sseType === "roast_ready") {
        toast("🔥 Custom table roast is ready!");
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
    [slug, isHostView]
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
        selectActiveDiner(diner.id);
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

  async function handleLaunchPaymentApp(
    method: "venmo" | "cashapp" | "zelle",
    amountCents: number
  ) {
    const amountDecimal = (amountCents / 100).toFixed(2);
    const handles = state.hostPaymentHandles;

    if (method === "venmo") {
      if (handles.venmoHandle) {
        const note = encodeURIComponent(
          `TabSmack: ${state.receipt.restaurantName}`
        );
        const recipient = encodeURIComponent(handles.venmoHandle);
        window.location.href = `venmo://paycharge?txn=pay&recipients=${recipient}&amount=${amountDecimal}&note=${note}`;
      } else {
        toast("Host hasn't added a Venmo handle yet.");
      }
      return;
    }

    if (method === "cashapp") {
      if (handles.cashappHandle) {
        const tag = encodeURIComponent(handles.cashappHandle);
        window.open(
          `https://cash.app/$${tag}/${amountDecimal}`,
          "_blank",
          "noopener,noreferrer"
        );
      } else {
        toast("Host hasn't added a Cash App tag yet.");
      }
      return;
    }

    const formatted = `$${amountDecimal}`;
    try {
      await navigator.clipboard.writeText(formatted);
      toast.success(
        handles.zelleContact
          ? `Copied ${formatted}. Send via Zelle to ${handles.zelleContact}`
          : `Copied ${formatted} for Zelle!`
      );
    } catch {
      // ignore clipboard denial
    }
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

  async function handleUpdateDinerTip(tipPercentOverride: number | null) {
    if (!activeDinerId) return;
    setBusyAction("update-tip");
    try {
      const res = await fetch(`/api/receipts/${slug}/payment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dinerId: activeDinerId,
          tipPercentOverride,
        }),
      });
      if (res.ok) {
        setCustomTipInput("");
        await refreshState();
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleConfirmCash(dinerId: number, firstName: string) {
    setBusyAction(`confirm-cash-${dinerId}`);
    try {
      const res = await fetch(`/api/receipts/${slug}/payment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dinerId,
          paymentMethod: "cash",
          paymentStatus: "paid",
        }),
      });
      if (res.ok) {
        toast.success(`Got Cash ✓ confirmed for ${firstName}`);
        await refreshState();
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleMarkPaid(
    dinerId: number,
    firstName: string,
    paymentMethod: Exclude<PaymentMethod, null> | null
  ) {
    setBusyAction(`mark-paid-${dinerId}`);
    try {
      const res = await fetch(`/api/receipts/${slug}/payment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dinerId,
          paymentMethod: paymentMethod ?? "cash",
          paymentStatus: "paid",
        }),
      });
      if (res.ok) {
        toast.success(`${firstName} marked paid`);
        await refreshState();
      }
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

  async function handleJoinGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!joinFirstName.trim() || !joinPhone.trim()) return;
    setBusyAction("join-group");
    try {
      const res = await fetch(`/api/receipts/${slug}/join-group`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dinerId: activeDinerId || undefined,
          firstName: joinFirstName.trim(),
          phone: joinPhone.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not join group");
      }
      setJoinedGroup(true);
      setJoinPhone("");
      toast.success("Joined group for future dinners!");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to join group"
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleTriggerCollections(
    dinerId: number,
    dinerFirstName: string,
    owedCents: number
  ) {
    setBusyAction(`collections-${dinerId}`);
    try {
      const res = await fetch(`/api/receipts/${slug}/collections`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dinerId }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not send reminder");
      }
      const owedFormatted = `$${(owedCents / 100).toFixed(2)}`;
      const reminderBody = `Hey ${dinerFirstName}, quick TabSmack reminder: you still owe ${owedFormatted} for ${state.receipt.restaurantName}. Settle up here: ${shareUrl}`;
      window.location.href = buildSmsHref(
        shareUrl,
        state.receipt.restaurantName,
        reminderBody
      );
      await refreshState();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to send reminder"
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleGenerateUpgradedRoast() {
    setGeneratingRoast(true);
    try {
      const res = await fetch("/api/roast/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not generate roast");
      }
      await refreshState();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not generate roast"
      );
    } finally {
      setGeneratingRoast(false);
    }
  }

  function handleToggleRoastAudio() {
    const audioUrl = state.receipt.roastAudioUrl;
    if (!audioUrl) return;

    if (isPlayingRoast && roastAudioRef.current) {
      roastAudioRef.current.pause();
      setIsPlayingRoast(false);
      return;
    }

    if (!roastAudioRef.current || roastAudioRef.current.src !== audioUrl) {
      const audio = new Audio(audioUrl);
      roastAudioRef.current = audio;
      audio.onended = () => setIsPlayingRoast(false);
      audio.onerror = () => {
        setIsPlayingRoast(false);
        toast.error("Could not play roast audio");
      };
    }

    setIsPlayingRoast(true);
    void roastAudioRef.current.play().catch(() => {
      setIsPlayingRoast(false);
      toast.error("Tap again to play audio");
    });
  }

  async function handleShareAudio() {
    const audioUrl = state.receipt.roastAudioUrl;
    if (!audioUrl) return;
    setSharingAudio(true);
    try {
      const res = await fetch(audioUrl);
      const blob = await res.blob();
      const file = new File([blob], `tabsmack-${slug}.mp3`, {
        type: "audio/mpeg",
      });
      if (
        typeof navigator !== "undefined" &&
        navigator.canShare &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          files: [file],
          title: `TabSmack Roast: ${state.receipt.restaurantName}`,
        });
        return;
      }
    } catch {
      // Fallback to clipboard below
    } finally {
      setSharingAudio(false);
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Roast link copied to share!");
    } catch {
      toast.error("Could not share roast");
    }
  }

  const hasHostPaymentHandles = Boolean(
    state.hostPaymentHandles.venmoHandle ||
      state.hostPaymentHandles.cashappHandle ||
      state.hostPaymentHandles.zelleContact
  );

  async function executeShareAction(action: "sms" | "copy") {
    if (action === "sms") {
      window.location.href = buildSmsHref(
        shareUrl,
        state.receipt.restaurantName
      );
      return;
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Table link copied!");
    } catch {
      toast.error("Could not copy link");
    }
  }

  function promptHandlesThenShare(action: "sms" | "copy") {
    toast.custom(
      (t) => (
        <MissingHandlesToast
          toastId={t}
          onSaved={refreshState}
          onResume={() => executeShareAction(action)}
        />
      ),
      { duration: Infinity }
    );
  }

  function handleSmsShareClick(e: React.MouseEvent<HTMLAnchorElement>) {
    if (isHostView && !hasHostPaymentHandles) {
      e.preventDefault();
      setShareOpen(false);
      promptHandlesThenShare("sms");
    }
  }

  async function handleCopyLink() {
    if (isHostView && !hasHostPaymentHandles) {
      setShareOpen(false);
      promptHandlesThenShare("copy");
      return;
    }
    await executeShareAction("copy");
  }

  const cardPayers = state.split.diners.filter(
    (d) => d.paymentMethod === "card"
  );
  const pendingCashDiners = state.split.diners.filter((d) => {
    const meta = state.diners.find((x) => x.id === d.dinerId);
    return d.paymentMethod === "cash" && meta?.paymentStatus !== "paid";
  });
  const unpaidDiners = state.split.diners
    .map((d) => ({
      ...d,
      paymentStatus:
        state.diners.find((x) => x.id === d.dinerId)?.paymentStatus ?? "unpaid",
    }))
    .filter((d) => d.paymentStatus !== "paid");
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
      <header className="flex items-center justify-between gap-2 border-b border-black/[0.08] pb-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <Image
            src="/logos/icon-small-single-color.png"
            alt="TabSmack"
            width={436}
            height={412}
            className="h-4 w-auto shrink-0"
          />
          <span className="truncate text-[12px] font-semibold uppercase tracking-[0.1em] text-[#6B6860]">
            TABSMACK &bull;{" "}
            {activeTab === "settle"
              ? "SETTLE UP"
              : activeTab === "summary"
                ? "SUMMARY"
                : `${state.receipt.restaurantName} • #${slug}`}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setShareOpen(true)}
          className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-full bg-white px-2.5 text-[12px] font-semibold text-[#141416] ring-1 ring-black/[0.08] active:scale-[0.98] transition-transform duration-150"
        >
          <QrCode className="h-3.5 w-3.5 text-[#FF4D2E]" aria-hidden="true" />
          <span>+ Guest QR</span>
        </button>
      </header>

      {/* 3-Tab Phase Switcher */}
      <nav
        aria-label="Table phases"
        className="grid grid-cols-3 rounded-full bg-[#EAE8E1] p-1"
      >
        {(
          [
            { id: "claim", label: "Claim & Roast" },
            { id: "settle", label: "Settle Up" },
            { id: "summary", label: "Summary" },
          ] as const
        ).map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className="relative z-10 flex min-h-[38px] items-center justify-center rounded-full px-2 text-[13px] font-semibold transition-colors duration-150 active:scale-[0.98]"
            >
              {isActive && (
                <motion.span
                  layoutId="table-tab-pill"
                  transition={{
                    type: "spring",
                    stiffness: 420,
                    damping: 32,
                  }}
                  className="absolute inset-0 -z-10 rounded-full bg-[#141416] shadow-xs"
                />
              )}
              <span className={isActive ? "text-white" : "text-[#6B6860]"}>
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Diner "Who Are You?" Identity Prompt (Non-Host) */}
      {!isHostView && whoAreYouOpen && (
        <section className="rounded-2xl bg-[#141416] p-4 text-[#F7F6F2] shadow-lg ring-1 ring-white/10">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#FF4D2E]">
                WHO ARE YOU?
              </span>
              <p className="mt-0.5 text-[13px] font-medium text-[#F7F6F2]">
                Tap your name before claiming items or paying
              </p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {state.diners.map((diner) => (
              <button
                key={diner.id}
                type="button"
                onClick={() => selectActiveDiner(diner.id)}
                className="min-h-[38px] rounded-full bg-white px-3.5 text-[13px] font-semibold text-[#141416] active:scale-[0.98] transition-transform"
              >
                {diner.firstName}
              </button>
            ))}
          </div>

          <form
            onSubmit={handleJoinDiner}
            className="mt-3 flex items-center gap-2"
          >
            <input
              type="text"
              maxLength={32}
              placeholder="Not listed? Enter your first name..."
              value={newDinerName}
              onChange={(e) => setNewDinerName(e.target.value)}
              className="min-h-[40px] flex-1 rounded-xl bg-white/[0.08] px-3 text-[13px] text-[#F7F6F2] ring-1 ring-white/15 placeholder:text-[#F7F6F2]/45 focus:ring-2 focus:ring-[#FF4D2E] focus:outline-none"
            />
            <button
              type="submit"
              disabled={busyAction === "join" || !newDinerName.trim()}
              className="min-h-[40px] rounded-xl bg-[#FF4D2E] px-3.5 text-[13px] font-bold text-white disabled:opacity-50"
            >
              Join
            </button>
          </form>
        </section>
      )}

      {/* ==================== TAB 1: CLAIM & ROAST ==================== */}
      {activeTab === "claim" && (
        <>
          {/* Share Strip (Host Only — diners still have the QR icon in header) */}
          {isHostView && (
            <section className="flex items-center justify-between gap-2 rounded-2xl bg-white p-3 shadow-[0_2px_12px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06]">
              <div className="min-w-0">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6B6860]">
                  SHARE TABLE
                </span>
                <p className="truncate text-[13px] font-medium text-[#141416]">
                  Send link via Messages or flash QR
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <a
                  href={buildSmsHref(shareUrl, state.receipt.restaurantName)}
                  onClick={handleSmsShareClick}
                  className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#FF4D2E] px-3 text-[13px] font-bold text-white shadow-xs active:scale-[0.98] transition-transform duration-150"
                >
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Text the Table</span>
                </a>
                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  aria-label="Open Guest QR Drawer"
                  className="flex min-h-[38px] items-center justify-center rounded-xl bg-[#F7F6F2] px-2.5 text-[13px] font-semibold text-[#141416] ring-1 ring-black/[0.08] active:scale-[0.98] transition-transform duration-150"
                >
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </section>
          )}

          {/* Pinned Dark Banter Theater (#141416) */}
          <section
            className={`${
              banterExpanded ? "" : "sticky top-2 z-30"
            } rounded-2xl bg-[#141416] p-4 text-[#F7F6F2] shadow-lg ring-1 ring-white/10`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Image
                  src="/logos/icon-full-color.png"
                  alt=""
                  width={436}
                  height={412}
                  className="h-3.5 w-auto"
                />
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9C988F]">
                  TABLE ROAST
                </span>
              </div>

              {state.banter.length > 2 && (
                <button
                  type="button"
                  onClick={() => setBanterExpanded((v) => !v)}
                  className="inline-flex min-h-[28px] items-center gap-1 rounded-full bg-white/[0.08] px-2.5 text-[11px] font-semibold text-[#F7F6F2]/85 transition-colors hover:bg-white/[0.14] active:scale-[0.98]"
                >
                  <span>
                    {banterExpanded
                      ? "Collapse"
                      : `Show all (${state.banter.length})`}
                  </span>
                  {banterExpanded ? (
                    <ChevronUp className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3 w-3" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>

            {/* Upgraded Table Social Credit, Audio Player & Superlatives */}
            {state.receipt.tier !== "free" && (
              <div className="mt-2.5 flex flex-col gap-2.5 border-b border-white/10 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#FF4D2E]/20 px-2.5 py-0.5 text-[11px] font-bold text-[#FF4D2E]">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    {getPersonaMetaById(state.receipt.selectedPersona).name}
                  </span>
                  {state.receipt.upgradedByName && (
                    <span className="text-[11px] font-medium text-[#F7F6F2]/70">
                      Upgraded by {state.receipt.upgradedByName}
                    </span>
                  )}
                </div>

                {state.receipt.tier === "audio_upgrade" &&
                  state.receipt.roastAudioUrl && (
                    <div className="flex flex-col gap-2">
                      {isHostView ? (
                        <button
                          type="button"
                          onClick={handleToggleRoastAudio}
                          className={`flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF4D2E] px-4 text-[13px] font-bold text-white shadow-md active:scale-[0.98] transition-transform ${
                            isPlayingRoast ? "" : "animate-pulse"
                          }`}
                        >
                          {isPlayingRoast ? (
                            <>
                              <Pause className="h-4 w-4 fill-current" />
                              <span>Pause Table Roast</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="h-4 w-4" />
                              <span>Play Table Roast (Turn Volume Up)</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleToggleRoastAudio}
                          className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-white/10 px-4 text-[13px] font-semibold text-[#F7F6F2] ring-1 ring-white/15 active:scale-[0.98] transition-transform"
                        >
                          {isPlayingRoast ? (
                            <>
                              <Pause className="h-4 w-4 fill-current" />
                              <span>Pause Audio</span>
                            </>
                          ) : (
                            <>
                              <Headphones className="h-4 w-4" />
                              <span>Listen on My Phone</span>
                            </>
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={sharingAudio}
                        onClick={handleShareAudio}
                        className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] px-3 text-[12px] font-semibold text-[#F7F6F2]/90 ring-1 ring-white/10 active:scale-[0.98] transition-transform"
                      >
                        <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {sharingAudio ? "Preparing MP3..." : "Drop in Group Chat"}
                        </span>
                      </button>
                    </div>
                  )}

                {state.receipt.tier === "audio_upgrade" &&
                  !state.receipt.roastAudioUrl &&
                  isHostView && (
                    <button
                      type="button"
                      disabled={generatingRoast}
                      onClick={handleGenerateUpgradedRoast}
                      className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF4D2E] px-4 text-[13px] font-bold text-white disabled:opacity-60"
                    >
                      <Volume2 className="h-4 w-4" />
                      <span>
                        {generatingRoast
                          ? "Generating Voice Roast..."
                          : "Generate Voice Roast"}
                      </span>
                    </button>
                  )}

                {state.receipt.roastScript && (
                  <p className="rounded-xl bg-white/[0.05] p-3 text-[13px] leading-relaxed text-[#F7F6F2]">
                    {state.receipt.roastScript}
                  </p>
                )}

                {state.receipt.superlatives.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    {state.receipt.superlatives.map((award, idx) => (
                      <div
                        key={`${award.dinerName}-${idx}`}
                        className="flex items-start gap-2 rounded-xl bg-white/[0.06] px-3 py-2 text-[12px]"
                      >
                        <Trophy
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF4D2E]"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-[#F7F6F2]">
                            {award.awardTitle}: {award.dinerName}
                          </p>
                          <p className="text-[#F7F6F2]/75">{award.reason}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="mt-2 flex flex-col gap-2">
              <AnimatePresence initial={false}>
                {(banterExpanded
                  ? state.banter
                  : state.banter.slice(0, 2)
                ).map((event, index) => (
                  <motion.div
                    key={event.id}
                    layout
                    initial={{ opacity: 0, y: -6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{
                      type: "spring",
                      stiffness: 420,
                      damping: 28,
                    }}
                    className={
                      index === 0
                        ? "text-[13px] leading-relaxed text-[#F7F6F2]"
                        : "rounded-xl bg-white/[0.06] px-3 py-2 text-[13px] leading-snug text-[#F7F6F2]/85"
                    }
                  >
                    {index > 0 && (
                      <span className="mr-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#FF4D2E]">
                        {event.authorName}:
                      </span>
                    )}
                    <span>{event.content}</span>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              {isHostView && state.receipt.tier === "free" ? (
                <button
                  type="button"
                  onClick={() => setUpgradeOpen(true)}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-md bg-white/10 px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#F7F6F2] ring-1 ring-white/15 active:scale-[0.98]"
                >
                  <Flame className="h-3 w-3 text-[#FF4D2E]" aria-hidden="true" />
                  <span>Spice Up Tab</span>
                </button>
              ) : (
                <span />
              )}

              {activeDiner && !activeDiner.clapBackUsed && (
                <button
                  type="button"
                  onClick={() => setClapBackOpen(true)}
                  className="min-h-[34px] rounded-md bg-[#FF4D2E] px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-white shadow-xs active:scale-[0.98] transition-transform duration-150"
                >
                  1 CLAP BACK LEFT
                </button>
              )}
            </div>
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
                    onClick={() => selectActiveDiner(diner.id)}
                    className={`flex min-h-[38px] items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-all duration-150 active:scale-[0.98] ${
                      isSelected
                        ? "bg-[#141416] text-white shadow-xs"
                        : "bg-white text-[#141416] ring-1 ring-black/[0.08]"
                    }`}
                  >
                    <span>{diner.firstName}</span>
                    {diner.paymentStatus === "paid" && (
                      <Check className="h-3 w-3 stroke-[3] text-[#16A34A]" />
                    )}
                  </button>
                );
              })}

              <form
                onSubmit={handleJoinDiner}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  maxLength={32}
                  placeholder="+ Add diner..."
                  value={newDinerName}
                  onChange={(e) => setNewDinerName(e.target.value)}
                  className="min-h-[38px] w-28 rounded-full bg-white px-3 text-[13px] text-[#141416] ring-1 ring-black/[0.08] placeholder:text-[#9C988F] focus:w-36 focus:ring-2 focus:ring-[#FF4D2E] focus:outline-none transition-all"
                />
                {newDinerName.trim() && (
                  <button
                    type="submit"
                    disabled={busyAction === "join"}
                    className="min-h-[38px] rounded-full bg-[#FF4D2E] px-3 text-[13px] font-semibold text-white active:scale-[0.98] transition-transform duration-150"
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
              <h1 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#6B6860]">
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
                  <span className="text-[13px] font-semibold tabular-nums text-[#FF4D2E]">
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
                    className="min-h-[36px] rounded-lg bg-[#FF4D2E] px-2.5 text-[12px] font-bold text-white active:scale-[0.98] transition-transform duration-150"
                  >
                    {busyAction === "interrogate"
                      ? "Roasting..."
                      : "Interrogate"}
                  </button>
                </div>
              )}

            {/* Even Split Summary Banner or Itemized Rows */}
            {state.receipt.splitMode === "even" && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-[#F7F6F2] px-3.5 py-2.5 ring-1 ring-black/[0.06]">
                <span className="text-[13px] font-medium text-[#141416]">
                  Split evenly across {state.diners.length} diners
                </span>
                <button
                  type="button"
                  onClick={() => setEvenItemsExpanded((v) => !v)}
                  className="shrink-0 text-[12px] font-semibold text-[#FF4D2E] hover:underline"
                >
                  {evenItemsExpanded
                    ? "Hide items"
                    : `View items (${state.items.length})`}
                </button>
              </div>
            )}

            {/* 2-Line Receipt Item Rows */}
            {(state.receipt.splitMode !== "even" || evenItemsExpanded) && (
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
                      item.isSharedEvenly
                        ? "rounded-lg bg-[#F7F6F2]/70 px-1.5"
                        : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        disabled={state.receipt.splitMode === "even"}
                        onClick={() => handleToggleClaim(item.id)}
                        className="flex min-h-[24px] flex-1 flex-col items-start text-left active:scale-[0.99] transition-transform duration-150"
                      >
                        <span className="text-[14px] font-medium text-[#141416]">
                          {item.name}
                        </span>
                      </button>
                      <span className="shrink-0 text-[14px] font-medium tabular-nums text-[#141416]">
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
                            className={`text-[12px] ${
                              isClaimedByActive
                                ? "font-semibold text-[#141416]"
                                : "text-[#9C988F]"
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
                                className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold ${
                                  diner.id === activeDinerId
                                    ? "bg-[#141416] text-white"
                                    : "bg-[#EAE8E1] text-[#141416]"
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
                        className={`flex min-h-[32px] shrink-0 items-center gap-1 rounded-md px-2 text-[12px] font-semibold transition-colors active:scale-[0.98] ${
                          item.isSharedEvenly
                            ? "bg-[#FF4D2E]/12 text-[#FF4D2E]"
                            : "bg-[#F7F6F2] text-[#6B6860] ring-1 ring-black/[0.06]"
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
            )}

            {/* Receipt Totals */}
            <div className="mt-2 space-y-1.5 border-t border-black/[0.08] pt-3 text-[13px] text-[#6B6860]">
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
                <span>Tax</span>
                <NumberFlow
                  value={state.receipt.taxCents / 100}
                  format={CURRENCY_FORMAT}
                />
              </div>
              {state.receipt.surchargeCents > 0 && (
                <div className="flex justify-between tabular-nums">
                  <span>
                    {state.receipt.hasAutoGratuity
                      ? `Automatic gratuities (${state.split.autoGratuityPercent}%)`
                      : "Service & Fees"}
                  </span>
                  <NumberFlow
                    value={state.receipt.surchargeCents / 100}
                    format={CURRENCY_FORMAT}
                  />
                </div>
              )}
              <div className="flex justify-between tabular-nums">
                <span>
                  {state.receipt.hasAutoGratuity
                    ? "Extra Tip"
                    : `Tip (${state.receipt.tipPercent}%)`}
                </span>
                <NumberFlow
                  value={state.split.tipCents / 100}
                  format={CURRENCY_FORMAT}
                />
              </div>
              <Separator className="my-1.5 bg-black/[0.08]" />
              <div className="flex justify-between text-[15px] font-bold tabular-nums text-[#141416]">
                <span>Total</span>
                <NumberFlow
                  value={state.split.grandTotalCents / 100}
                  format={CURRENCY_FORMAT}
                />
              </div>
            </div>
          </section>

          {/* Proceed to Settle CTA with Live Running Share */}
          <button
            type="button"
            onClick={() => setActiveTab("settle")}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#141416] px-4 text-[13px] font-bold uppercase tracking-[0.08em] text-white shadow-sm active:scale-[0.98] transition-transform duration-150"
          >
            <span>
              Proceed to Settle Up
              {activeBreakdown ? " (" : ""}
              {activeBreakdown && (
                <NumberFlow
                  value={activeBreakdown.totalWithTipCents / 100}
                  format={CURRENCY_FORMAT}
                />
              )}
              {activeBreakdown ? ")" : ""}
            </span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </>
      )}

      {/* ==================== TAB 2: SETTLE UP (PHASE 4) ==================== */}
      {activeTab === "settle" && (
        <>
          {/* SERVER CHEAT SHEET Card (#FFFFFF) - Host Only */}
          {isHostView && (
            <section className="rounded-2xl bg-[#FFFFFF] p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-[18px] font-extrabold tracking-tight text-[#141416]">
                    SERVER CHEAT SHEET
                  </h2>
                  <p className="mt-0.5 text-[13px] text-[#6B6860]">
                    {cheatSheetExpanded
                      ? "Hand cards to server for exact amounts:"
                      : "Show the server the exact amount to charge on each card"}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {cheatSheetExpanded && (
                    <button
                      type="button"
                      onClick={() => setCheatSheetOpen(true)}
                      className="flex min-h-[36px] items-center gap-1 rounded-lg bg-[#F7F6F2] px-2.5 text-[12px] font-semibold text-[#141416] ring-1 ring-black/[0.08] active:scale-[0.98] transition-transform duration-150"
                    >
                      <Maximize2 className="h-3 w-3" aria-hidden="true" />
                      <span>Full View</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setCheatSheetExpanded((v) => !v)}
                    aria-expanded={cheatSheetExpanded}
                    className="flex min-h-[36px] items-center gap-1 rounded-lg bg-[#F7F6F2] px-2.5 text-[12px] font-semibold text-[#141416] ring-1 ring-black/[0.08] active:scale-[0.98] transition-transform duration-150"
                  >
                    <span>
                      {cheatSheetExpanded
                        ? "Hide"
                        : `Show (${cardPayers.length})`}
                    </span>
                    {cheatSheetExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {cheatSheetExpanded && (
                <>
                  <div className="mt-4 flex flex-col divide-y divide-black/[0.06]">
                    {cardPayers.length === 0 ? (
                      <p className="py-2 text-[13px] text-[#6B6860]">
                        Tap &ldquo;Card at Table&rdquo; below to add a card to
                        the server split.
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
                              <p className="text-[14px] font-semibold text-[#141416]">
                                {isMain
                                  ? `Main Card (${diner.firstName} - Remainder)`
                                  : `${diner.firstName} (Card)`}
                              </p>
                              {isMain && (
                                <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#16A34A]">
                                  <Check className="h-3 w-3 stroke-[3]" />
                                  PAID
                                </span>
                              )}
                            </div>
                            <span className="text-[14px] font-bold tabular-nums text-[#141416]">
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

                  <p className="mt-3 border-t border-black/[0.06] pt-2.5 text-[12px] text-[#9C988F]">
                    Cards cover food &amp; tax. Server tips on slips.
                  </p>

                  {state.split.cardLimitWarning && (
                    <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#FF4D2E]/10 px-3 py-2 text-[13px] font-medium text-[#FF4D2E] ring-1 ring-[#FF4D2E]/25">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>
                        {state.split.cardPayerCount} cards at the table. Many
                        restaurants cap split cards at 4!
                      </span>
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {/* Host Cash Confirmations ("Got Cash ✓") */}
          {isHostView && pendingCashDiners.length > 0 && (
            <section className="rounded-2xl bg-[#FFFFFF] p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06]">
              <span className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#6B6860]">
                CASH HANDOFFS TO CONFIRM
              </span>
              <div className="mt-2.5 flex flex-col gap-2">
                {pendingCashDiners.map((diner) => (
                  <div
                    key={diner.dinerId}
                    className="flex items-center justify-between gap-3 rounded-xl bg-[#F7F6F2] px-3.5 py-2.5 ring-1 ring-black/[0.06]"
                  >
                    <div>
                      <p className="text-[14px] font-semibold text-[#141416]">
                        {diner.firstName}
                      </p>
                      <p className="text-[13px] tabular-nums text-[#6B6860]">
                        Paying{" "}
                        <NumberFlow
                          value={diner.totalWithTipCents / 100}
                          format={CURRENCY_FORMAT}
                        />{" "}
                        cash
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyAction === `confirm-cash-${diner.dinerId}`}
                      onClick={() =>
                        handleConfirmCash(diner.dinerId, diner.firstName)
                      }
                      className="flex min-h-[40px] items-center gap-1 rounded-xl bg-[#16A34A] px-3.5 text-[13px] font-bold text-white shadow-xs active:scale-[0.98] transition-transform duration-150"
                    >
                      <span>Got Cash</span>
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Active Diner Selector for Settlement (Host Only) */}
          {isHostView && (
            <div className="flex flex-wrap items-center gap-1.5">
              {state.diners.map((diner) => {
                const isSelected = diner.id === activeDinerId;
                return (
                  <button
                    key={diner.id}
                    type="button"
                    onClick={() => setActiveDinerId(diner.id)}
                    className={`flex min-h-[36px] items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-all duration-150 active:scale-[0.98] ${
                      isSelected
                        ? "bg-[#141416] text-white shadow-xs"
                        : "bg-white text-[#141416] ring-1 ring-black/[0.08]"
                    }`}
                  >
                    <span>{diner.firstName}</span>
                    {diner.paymentStatus === "paid" && (
                      <Check className="h-3 w-3 stroke-[3] text-[#16A34A]" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* SETTLE UP WITH HOST */}
          {activeBreakdown && (
            <section className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#6B6860]">
                  SETTLE UP WITH {(hostDiner?.firstName ?? "HOST").toUpperCase()}
                </span>
                <span className="text-[13px] font-bold tabular-nums text-[#141416]">
                  {activeBreakdown.firstName}:{" "}
                  <NumberFlow
                    value={activeAmountCents / 100}
                    format={CURRENCY_FORMAT}
                  />
                </span>
              </div>

              {state.receipt.hasAutoGratuity && (
                <div className="flex items-center justify-between rounded-xl bg-[#EFECE5] px-3.5 py-2.5 text-[12px] ring-1 ring-black/[0.06]">
                  <div className="flex items-center gap-1.5 font-semibold text-[#141416]">
                    <Lock className="h-3.5 w-3.5 text-[#6B6860]" aria-hidden="true" />
                    <span>
                      Automatic gratuities ({state.split.autoGratuityPercent}%)
                    </span>
                  </div>
                  <span className="font-bold tabular-nums text-[#141416]">
                    <NumberFlow
                      value={activeBreakdown.autoGratuityCents / 100}
                      format={CURRENCY_FORMAT}
                    />
                  </span>
                </div>
              )}

              <div className="flex flex-col gap-2">
                {(
                  [
                    {
                      id: "venmo",
                      label: "Venmo",
                      sub: state.hostPaymentHandles.venmoHandle
                        ? `@${state.hostPaymentHandles.venmoHandle}`
                        : "Host handle not set",
                      missingHandle: !state.hostPaymentHandles.venmoHandle,
                      badge: "V",
                      badgeClass: "bg-[#008CFF] text-white",
                      amountCents: activeBreakdown.totalWithTipCents,
                      showAmountInTitle: true,
                    },
                    {
                      id: "cashapp",
                      label: "Cash App",
                      sub: state.hostPaymentHandles.cashappHandle
                        ? `$${state.hostPaymentHandles.cashappHandle}`
                        : "Host handle not set",
                      missingHandle: !state.hostPaymentHandles.cashappHandle,
                      badge: "$",
                      badgeClass: "bg-[#00D632] text-white",
                      amountCents: activeBreakdown.totalWithTipCents,
                      showAmountInTitle: false,
                    },
                    {
                      id: "zelle",
                      label: "Zelle",
                      sub: state.hostPaymentHandles.zelleContact
                        ? "Tap to copy exact amount"
                        : "Host handle not set",
                      missingHandle: !state.hostPaymentHandles.zelleContact,
                      badge: "Z",
                      badgeClass: "bg-[#6D1ED4] text-white",
                      amountCents: activeBreakdown.totalWithTipCents,
                      showAmountInTitle: false,
                    },
                    {
                      id: "cash",
                      label: "Paying Cash",
                      sub: "Triggers cash roast",
                      missingHandle: false,
                      badge: "💵",
                      badgeClass: "bg-[#EAE8E1] text-[#141416]",
                      amountCents: activeBreakdown.totalWithTipCents,
                      showAmountInTitle: false,
                    },
                    {
                      id: "card",
                      label: "Card at Table",
                      sub: "Pre-tip server split",
                      missingHandle: false,
                      badge: "💳",
                      badgeClass: "bg-[#EAE8E1] text-[#141416]",
                      amountCents: activeBreakdown.cardAtTableCents,
                      showAmountInTitle: false,
                    },
                  ] as const
                ).map((option) => {
                  const isSelected = activeBreakdown.paymentMethod === option.id;
                  const isDisabled =
                    option.missingHandle || busyAction === `pay-${option.id}`;
                  const tipPresets = state.receipt.hasAutoGratuity
                    ? [0, 2, 5, 10]
                    : [0, 15, 18, 20, 25];

                  return (
                    <div
                      key={option.id}
                      className={`rounded-xl transition-all duration-150 ${
                        option.missingHandle
                          ? "bg-[#F2F0EA] opacity-45 ring-1 ring-black/[0.04]"
                          : isSelected
                            ? "bg-white shadow-[0_1px_6px_rgba(0,0,0,0.03)] ring-2 ring-[#141416]"
                            : "bg-white shadow-[0_1px_6px_rgba(0,0,0,0.03)] ring-1 ring-black/[0.06]"
                      }`}
                    >
                      <button
                        type="button"
                        disabled={isDisabled}
                        onClick={() => handleSelectPayment(option.id)}
                        className={`flex min-h-[50px] w-full items-center justify-between px-3.5 py-2.5 text-left ${
                          option.missingHandle
                            ? "cursor-not-allowed"
                            : "active:scale-[0.99] transition-transform duration-150"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[13px] font-extrabold ${option.badgeClass} ${
                              option.missingHandle ? "grayscale" : ""
                            }`}
                          >
                            {option.badge}
                          </span>
                          <div>
                            <p className="text-[14px] font-semibold text-[#141416]">
                              {option.label}
                              {option.showAmountInTitle && (
                                <span className="ml-1 font-medium tabular-nums text-[#6B6860]">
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
                              <p className="text-[12px] text-[#6B6860]">
                                {option.sub}
                              </p>
                            )}
                          </div>
                        </div>

                        {isSelected ? (
                          <Badge className="gap-1 rounded-full bg-[#16A34A] px-2 py-0.5 text-[11px] font-bold text-white hover:bg-[#16A34A]">
                            <Check className="h-3 w-3 stroke-[3]" />
                            Selected
                          </Badge>
                        ) : (
                          <span className="text-[13px] font-medium tabular-nums text-[#9C988F]">
                            <NumberFlow
                              value={option.amountCents / 100}
                              format={CURRENCY_FORMAT}
                            />
                          </span>
                        )}
                      </button>

                      {isSelected && (
                        <div className="border-t border-black/[0.06] px-3.5 pt-2.5 pb-3">
                          {state.receipt.hasAutoGratuity && (
                            <div className="mb-2 flex items-center justify-between text-[12px] text-[#6B6860]">
                              <span className="inline-flex items-center gap-1">
                                <Lock className="h-3 w-3" aria-hidden="true" />
                                Automatic gratuities ({state.split.autoGratuityPercent}%)
                              </span>
                              <span className="font-semibold tabular-nums text-[#141416]">
                                <NumberFlow
                                  value={activeBreakdown.autoGratuityCents / 100}
                                  format={CURRENCY_FORMAT}
                                />
                              </span>
                            </div>
                          )}

                          <div className="flex items-center justify-between text-[12px]">
                            <span className="font-semibold text-[#141416]">
                              {state.receipt.hasAutoGratuity
                                ? "Add extra tip"
                                : "Tip"}
                              :{" "}
                              <span className="tabular-nums">
                                {state.receipt.hasAutoGratuity
                                  ? `+${activeBreakdown.effectiveTipPercent}%`
                                  : `${activeBreakdown.effectiveTipPercent}%`}
                              </span>{" "}
                              (
                              <NumberFlow
                                value={activeBreakdown.tipCents / 100}
                                format={CURRENCY_FORMAT}
                              />
                              )
                            </span>
                            {!state.receipt.hasAutoGratuity &&
                              (activeBreakdown.isTipOverridden ? (
                                <button
                                  type="button"
                                  disabled={busyAction === "update-tip"}
                                  onClick={() => handleUpdateDinerTip(null)}
                                  className="font-semibold text-[#FF4D2E] hover:underline"
                                >
                                  Reset ({state.receipt.tipPercent}%)
                                </button>
                              ) : (
                                <span className="text-[11px] font-medium text-[#6B6860]">
                                  Host default
                                </span>
                              ))}
                          </div>

                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            {tipPresets.map((pct) => {
                              const activePct =
                                activeBreakdown.effectiveTipPercent === pct;
                              return (
                                <button
                                  key={pct}
                                  type="button"
                                  disabled={busyAction === "update-tip"}
                                  onClick={() => handleUpdateDinerTip(pct)}
                                  className={`min-h-[34px] rounded-lg px-2.5 text-[12px] font-semibold tabular-nums transition-colors active:scale-[0.98] ${
                                    activePct
                                      ? "bg-[#FF4D2E] text-white"
                                      : "bg-[#F7F6F2] text-[#141416] ring-1 ring-black/[0.08]"
                                  }`}
                                >
                                  {state.receipt.hasAutoGratuity && pct > 0
                                    ? `+${pct}%`
                                    : `${pct}%`}
                                </button>
                              );
                            })}
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                const parsed = Number(customTipInput);
                                if (
                                  Number.isFinite(parsed) &&
                                  parsed >= 0 &&
                                  parsed <= 100
                                ) {
                                  handleUpdateDinerTip(Math.round(parsed));
                                }
                              }}
                              className="flex items-center gap-1"
                            >
                              <input
                                type="number"
                                min={0}
                                max={100}
                                inputMode="numeric"
                                placeholder="%"
                                value={customTipInput}
                                onChange={(e) => setCustomTipInput(e.target.value)}
                                className="h-[34px] w-14 rounded-lg bg-[#F7F6F2] px-2 text-center text-[12px] tabular-nums text-[#141416] ring-1 ring-black/[0.08] placeholder:text-[#9C988F] focus:ring-2 focus:ring-[#FF4D2E] focus:outline-none"
                              />
                              {customTipInput.trim() !== "" && (
                                <button
                                  type="submit"
                                  disabled={busyAction === "update-tip"}
                                  className="h-[34px] rounded-lg bg-[#141416] px-2.5 text-[12px] font-semibold text-white"
                                >
                                  Set
                                </button>
                              )}
                            </form>
                          </div>

                          {(option.id === "venmo" ||
                            option.id === "cashapp" ||
                            option.id === "zelle") && (
                            <button
                              type="button"
                              onClick={() =>
                                handleLaunchPaymentApp(
                                  option.id,
                                  option.amountCents
                                )
                              }
                              className="mt-2.5 flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#141416] px-3 text-[13px] font-bold text-white active:scale-[0.98] transition-transform duration-150"
                            >
                              <span>
                                {option.id === "zelle"
                                  ? "Copy"
                                  : `Open ${option.label}`}
                                {" ("}
                                <NumberFlow
                                  value={option.amountCents / 100}
                                  format={CURRENCY_FORMAT}
                                />
                                {")"}
                              </span>
                              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Post-Settlement Contextual Affiliate Card (Free tables only) */}
          {state.receipt.tier === "free" && (
            <PostSettlementCard
              receiptId={state.receipt.id}
              offer={state.offer}
            />
          )}
        </>
      )}

      {/* ==================== TAB 3: SUMMARY & RETENTION (PHASE 5) ==================== */}
      {activeTab === "summary" && (
        <>
          {/* Unpaid Balances & $0.99 Petty Collections (Host Only) vs Diner Summary */}
          {isHostView ? (
            <section className="rounded-2xl bg-[#FFFFFF] p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06]">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-[18px] font-extrabold tracking-tight text-[#141416]">
                    POST-DINNER BALANCES
                  </h2>
                  <p className="mt-0.5 text-[13px] text-[#6B6860]">
                    Unpaid balances. Send a free Petty Collections text reminder anytime.
                  </p>
                </div>
                <Gavel className="h-5 w-5 shrink-0 text-[#FF4D2E]" aria-hidden="true" />
              </div>

              <div className="mt-4 flex flex-col gap-2.5">
                {unpaidDiners.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-xl bg-[#16A34A]/10 px-3.5 py-3 text-[13px] font-semibold text-[#16A34A]">
                    <Check className="h-4 w-4 stroke-[3]" />
                    <span>Everyone at the table is settled!</span>
                  </div>
                ) : (
                  unpaidDiners.map((diner) => (
                    <div
                      key={diner.dinerId}
                      className="flex items-center justify-between gap-3 rounded-xl bg-[#F7F6F2] px-3.5 py-3 ring-1 ring-black/[0.06]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-[14px] font-bold text-[#141416]">
                            {diner.firstName}
                          </p>
                          <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B6860] ring-1 ring-black/[0.06]">
                            {diner.paymentStatus}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[13px] tabular-nums text-[#6B6860]">
                          Owes{" "}
                          <NumberFlow
                            value={diner.totalWithTipCents / 100}
                            format={CURRENCY_FORMAT}
                          />
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyAction === `mark-paid-${diner.dinerId}`}
                          onClick={() =>
                            handleMarkPaid(
                              diner.dinerId,
                              diner.firstName,
                              diner.paymentMethod
                            )
                          }
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-[#16A34A] px-2.5 text-[12px] font-bold text-white shadow-xs active:scale-[0.98] transition-transform duration-150 disabled:opacity-60"
                        >
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                          <span>
                            {busyAction === `mark-paid-${diner.dinerId}`
                              ? "Saving..."
                              : "Paid"}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={busyAction === `collections-${diner.dinerId}`}
                          onClick={() =>
                            handleTriggerCollections(
                              diner.dinerId,
                              diner.firstName,
                              diner.totalWithTipCents
                            )
                          }
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-[#FF4D2E] px-2.5 text-[12px] font-bold text-white shadow-xs active:scale-[0.98] transition-transform duration-150 disabled:opacity-60"
                        >
                          <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {busyAction === `collections-${diner.dinerId}`
                              ? "Opening..."
                              : "Remind"}
                          </span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          ) : (
            <section className="rounded-2xl bg-[#FFFFFF] p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06]">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-[18px] font-extrabold tracking-tight text-[#141416]">
                    YOUR TAB SUMMARY
                  </h2>
                  <p className="mt-0.5 text-[13px] text-[#6B6860]">
                    {settledCount} of {state.diners.length} diners settled
                  </p>
                </div>
                {activeDiner && (
                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${
                      activeDiner.paymentStatus === "paid"
                        ? "bg-[#16A34A]/15 text-[#16A34A]"
                        : "bg-[#F7F6F2] text-[#6B6860] ring-1 ring-black/[0.06]"
                    }`}
                  >
                    {activeDiner.paymentStatus}
                  </span>
                )}
              </div>

              {activeBreakdown && (
                <div className="mt-4 flex items-center justify-between rounded-xl bg-[#F7F6F2] px-4 py-3 ring-1 ring-black/[0.06]">
                  <div>
                    <p className="text-[14px] font-bold text-[#141416]">
                      {activeBreakdown.firstName}
                    </p>
                    <p className="text-[12px] text-[#6B6860]">
                      {activeBreakdown.paymentMethod
                        ? `Method: ${activeBreakdown.paymentMethod}`
                        : "No payment method selected yet"}
                    </p>
                  </div>
                  <span className="text-[16px] font-extrabold tabular-nums text-[#141416]">
                    <NumberFlow
                      value={activeAmountCents / 100}
                      format={CURRENCY_FORMAT}
                    />
                  </span>
                </div>
              )}

              {(!activeDiner || activeDiner.paymentStatus === "unpaid") && (
                <button
                  type="button"
                  onClick={() => setActiveTab("settle")}
                  className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#FF4D2E] px-4 text-[13px] font-bold text-white shadow-xs active:scale-[0.98] transition-transform duration-150"
                >
                  <span>Go to Settle Up</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </section>
          )}

          {/* 1-Field "Join Group" Diner Opt-In */}
          <section className="rounded-2xl bg-[#FFFFFF] p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06]">
            <div className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-[#FF4D2E]" aria-hidden="true" />
              <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#6B6860]">
                JOIN GROUP FOR FUTURE DINNERS
              </span>
            </div>
            <h3 className="mt-1 text-base font-extrabold tracking-tight text-[#141416]">
              Skip typing next time
            </h3>
            <p className="mt-0.5 text-[13px] text-[#6B6860]">
              Save your info for 1-tap tagging next time.
            </p>

            {joinedGroup ? (
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#16A34A]/10 px-3.5 py-3 text-[13px] font-semibold text-[#16A34A]">
                <Check className="h-4 w-4 stroke-[3]" />
                <span>You&apos;re in the group for future dinners!</span>
              </div>
            ) : (
              <form
                onSubmit={handleJoinGroup}
                className="mt-3 flex flex-col gap-2.5"
              >
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    maxLength={40}
                    placeholder="First name"
                    value={joinFirstName}
                    onChange={(e) => setJoinFirstName(e.target.value)}
                    className="min-h-[44px] rounded-xl bg-[#F7F6F2] px-3 text-sm text-[#141416] ring-1 ring-black/[0.08] placeholder:text-[#9C988F] focus:ring-2 focus:ring-[#FF4D2E] focus:outline-none"
                  />
                  <input
                    type="tel"
                    required
                    maxLength={24}
                    placeholder="Mobile number"
                    value={joinPhone}
                    onChange={(e) => setJoinPhone(e.target.value)}
                    className="min-h-[44px] rounded-xl bg-[#F7F6F2] px-3 text-sm text-[#141416] ring-1 ring-black/[0.08] placeholder:text-[#9C988F] focus:ring-2 focus:ring-[#FF4D2E] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={
                    busyAction === "join-group" ||
                    !joinFirstName.trim() ||
                    !joinPhone.trim()
                  }
                  className="min-h-[46px] w-full rounded-xl bg-[#141416] text-[13px] font-bold uppercase tracking-[0.08em] text-white disabled:opacity-50 active:scale-[0.98] transition-transform duration-150"
                >
                  {busyAction === "join-group" ? "Saving..." : "Join Group"}
                </button>
              </form>
            )}
          </section>

          {/* Post-Settlement Contextual Affiliate Card on Summary Tab (Free tables only) */}
          {state.receipt.tier === "free" && (
            <PostSettlementCard
              receiptId={state.receipt.id}
              offer={state.offer}
            />
          )}
        </>
      )}

      {/* Bottom Settlement Summary */}
      <footer className="border-t border-black/[0.08] pt-3 text-center text-[13px] font-bold tabular-nums text-[#141416]">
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
            <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#6B6860]">
              INVITE TABLE // /s/{slug}
            </span>
            <DrawerTitle>Scan or text the table link</DrawerTitle>
            <DrawerDescription>
              No login required. Live item claiming.
            </DrawerDescription>
          </DrawerHeader>

          <div className="flex flex-col items-center gap-4 px-5 py-3">
            <div className="rounded-2xl bg-[#FFFFFF] p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06]">
              <QRCodeSVG
                value={shareUrl}
                size={172}
                level="M"
                imageSettings={{
                  src: "/logos/icon-small-single-color.png",
                  height: 30,
                  width: 32,
                  excavate: true,
                }}
              />
            </div>

            <div className="flex w-full gap-2">
              <a
                href={buildSmsHref(shareUrl, state.receipt.restaurantName)}
                onClick={handleSmsShareClick}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#FF4D2E] px-4 text-sm font-bold text-white shadow-sm active:scale-[0.98] transition-transform duration-150"
              >
                <MessageSquare className="h-4 w-4" aria-hidden="true" />
                Text the Table
              </a>
              <button
                type="button"
                onClick={handleCopyLink}
                className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-[#F7F6F2] px-4 text-sm font-semibold text-[#141416] ring-1 ring-black/[0.08] active:scale-[0.98] transition-transform duration-150"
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
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#F7F6F2] px-3 text-[13px] font-semibold text-[#6B6860] ring-1 ring-black/[0.06] active:scale-[0.98] transition-transform duration-150"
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
            <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#FF4D2E]">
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
            <div className="flex items-center justify-between text-[12px] font-semibold text-[#F7F6F2]/50">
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
            <span className="text-[13px] font-bold uppercase tracking-[0.1em] text-[#000000]">
              SERVER CHEAT SHEET (PRE-TIP)
            </span>
            <DrawerTitle className="text-xl font-extrabold text-[#000000]">
              Show this screen to your server
            </DrawerTitle>
          </DrawerHeader>

          <div className="flex flex-col gap-4 px-5 py-5">
            {cardPayers.length === 0 ? (
              <p className="text-base font-semibold text-[#6B6860]">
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
      {/* Vaul Drawer: Two-Tier Table Roast Upgrade */}
      <TableUpgradeDrawer
        open={upgradeOpen}
        onOpenChange={setUpgradeOpen}
        slug={slug}
        hostName={hostDiner?.firstName ?? "Host"}
        currentTier={state.receipt.tier}
        initialPersonaId={state.receipt.selectedPersona}
        onUpgraded={async () => {
          await refreshState();
          await handleGenerateUpgradedRoast();
        }}
      />
    </main>
  );
}
