"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { QRCodeSVG } from "qrcode.react";
import { AnimatePresence, motion } from "motion/react";
import NumberFlow from "@number-flow/react";
import { toast } from "sonner";
import {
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
  Mail,
  ArrowLeftRight,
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
import { AppHeader } from "@/components/AppHeader";
import { BanterTheater } from "@/components/BanterTheater";
import { useLocale } from "@/components/LocaleProvider";
import { MissingHandlesToast } from "@/components/MissingHandlesToast";
import {
  PaymentHandlesDrawer,
  type PaymentHandlesValue,
} from "@/components/PaymentHandlesDrawer";
import { PostSettlementCard } from "@/components/PostSettlementCard";
import { SettingsMenuDrawer } from "@/components/SettingsMenuDrawer";
import {
  RoastPopUpToast,
  useRoastPopUpQueue,
} from "@/components/RoastPopUpToast";
import {
  TableReelSheet,
  TableReelStickyPrompt,
  type ReelMediaMode,
  type ReelStudioStep,
} from "@/components/TableReelSheet";
import { TableUpgradeDrawer } from "@/components/TableUpgradeDrawer";
import {
  PostSettlementUpgradeCard,
  SlimPrePaymentUpgradeBanner,
  SmsPaymentNudgeDrawer,
  type NudgeTarget,
} from "@/components/UpgradePlacements";
import { Separator } from "@/components/ui/separator";
import { useUpgradePromptState } from "@/lib/upgrade-prompt-state";
import type { HydratedReceiptState } from "@/lib/receipt-data";
import type { PaymentMethod } from "@/lib/split-math";

type TableTab = "claim" | "settle" | "summary";

const CURRENCY_FORMAT = { style: "currency", currency: "USD" } as const;

function buildSmsHref(body: string): string {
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
  currentUser = null,
  initialHandles = { venmoHandle: null, cashappHandle: null, zelleContact: null },
}: {
  initialState: HydratedReceiptState;
  isHostView?: boolean;
  initialShareOpen?: boolean;
  initialTab?: TableTab;
  collectionsSent?: boolean;
  currentUser?: { id: number; name: string } | null;
  initialHandles?: PaymentHandlesValue;
}) {
  const { locale: uiLocale, t } = useLocale();
  const [state, setState] = useState<HydratedReceiptState>(initialState);
  const prevStateRef = useRef<HydratedReceiptState>(initialState);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [handlesOpen, setHandlesOpen] = useState(false);
  const [handles, setHandles] = useState<PaymentHandlesValue>(initialHandles);

  const [activeTab, setActiveTab] = useState<TableTab>(initialTab);
  const [activeDinerId, setActiveDinerId] = useState<number>(
    initialState.diners[0]?.id ?? 0
  );
  const [newDinerName, setNewDinerName] = useState("");
  const [addDinerOpen, setAddDinerOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(initialShareOpen);
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);
  const [cheatSheetExpanded, setCheatSheetExpanded] = useState(false);
  const [evenItemsExpanded, setEvenItemsExpanded] = useState(false);
  const [whoAreYouOpen, setWhoAreYouOpen] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeLockedToFull, setUpgradeLockedToFull] = useState(false);
  const [reelOpen, setReelOpen] = useState(false);
  const [reelInitialMode, setReelInitialMode] =
    useState<ReelMediaMode>("smackshot");
  const [reelInitialStep, setReelInitialStep] =
    useState<ReelStudioStep>("camera");
  const [reelSkipPhotoPrompt, setReelSkipPhotoPrompt] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [customTipFocused, setCustomTipFocused] = useState(false);
  const [nudgeTarget, setNudgeTarget] = useState<NudgeTarget | null>(null);
  const pendingNudgeAfterUpgradeRef = useRef<NudgeTarget | null>(null);
  const pendingReelAfterUpgradeRef = useRef(false);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const [headerBottomPx, setHeaderBottomPx] = useState(58);
  const [isPlayingRoast, setIsPlayingRoast] = useState(false);
  const [sharingAudio, setSharingAudio] = useState(false);
  const [generatingRoast, setGeneratingRoast] = useState(false);
  const [customTipInput, setCustomTipInput] = useState("");
  const [launchedAppMethod, setLaunchedAppMethod] = useState<
    "venmo" | "cashapp" | "zelle" | null
  >(null);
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
      toast.success(t.table.toasts.collectionsSent);
    }
  }, [collectionsSent, t.table.toasts.collectionsSent]);

  useEffect(() => {
    setState((prev) =>
      prev.offer === initialState.offer
        ? prev
        : { ...prev, offer: initialState.offer }
    );
  }, [initialState.offer]);

  const activeDiner = state.diners.find((d) => d.id === activeDinerId);
  useEffect(() => {
    if (activeDiner?.firstName) {
      setJoinFirstName(activeDiner.firstName);
    }
  }, [activeDiner?.firstName]);

  const {
    isUpgraded,
    showSummaryBanner,
    showPostSettlementCard,
    dismissPrePayment,
    markSawSummaryBanner,
    markUpgraded,
  } = useUpgradePromptState(slug, state.receipt.tier);

  const openUpgradeDrawer = useCallback((forNudgeTarget: NudgeTarget | null = null) => {
    pendingNudgeAfterUpgradeRef.current = forNudgeTarget;
    pendingReelAfterUpgradeRef.current = false;
    setUpgradeLockedToFull(false);
    if (forNudgeTarget) {
      setNudgeTarget(null);
    }
    setUpgradeOpen(true);
  }, []);

  useEffect(() => {
    if (activeTab === "claim" && showSummaryBanner) {
      markSawSummaryBanner();
    }
  }, [activeTab, showSummaryBanner, markSawSummaryBanner]);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.bottom > 0) {
        setHeaderBottomPx(Math.round(rect.bottom));
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const popUpSuppressed =
    upgradeOpen || reelOpen || customTipFocused || Boolean(nudgeTarget);
  const roastPopup = useRoastPopUpQueue({
    chatOpen,
    suppressed: popUpSuppressed,
    onOpenChat: () => setChatOpen(true),
  });
  const enqueueRoastsRef = useRef(roastPopup.enqueueRoasts);
  useEffect(() => {
    enqueueRoastsRef.current = roastPopup.enqueueRoasts;
  }, [roastPopup.enqueueRoasts]);

  const refreshState = useCallback(
    async (sseType?: string) => {
      const res = await fetch(`/api/receipts/${slug}`, { cache: "no-store" });
      if (!res.ok) return;
      const next: HydratedReceiptState = await res.json();
      const prev = prevStateRef.current;

      const prevLatest = prev.banter[prev.banter.length - 1];
      const nextLatest = next.banter[next.banter.length - 1];

      if (
        sseType === "banter_posted" &&
        nextLatest &&
        nextLatest.id !== prevLatest?.id
      ) {
        const newEvents = prevLatest
          ? next.banter.filter((b) => b.id > prevLatest.id)
          : [nextLatest];
        enqueueRoastsRef.current(newEvents);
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
          toast.success(t.table.toasts.cashConfirmed(changed.firstName));
        } else if (changed?.paymentMethod === "cash") {
          toast(t.table.toasts.payingCash(changed.firstName));
        } else if (changed?.paymentMethod) {
          toast(
            t.table.toasts.choseMethod(
              changed.firstName,
              t.table.paymentMethods[changed.paymentMethod]
            )
          );
        }
      } else if (sseType === "table_upgraded") {
        const upgrader =
          next.receipt.upgradedByName || t.table.toasts.theHost;
        const tierLabel =
          next.receipt.tier === "audio_upgrade"
            ? t.table.toasts.tierAudio
            : t.table.toasts.tierText;
        toast(t.table.toasts.tableUpgraded(upgrader, tierLabel));
      } else if (sseType === "roast_ready") {
        toast(t.table.toasts.roastReady);
      } else if (sseType === "reel_ready") {
        toast.success(
          t.reels.droppedBanner(
            next.receipt.roastReelCreatedBy || t.table.toasts.theHost
          )
        );
      } else if (
        sseType === "diner_joined" &&
        next.diners.length > prev.diners.length
      ) {
        const newest = next.diners[next.diners.length - 1];
        if (newest) {
          toast(t.table.toasts.dinerJoined(newest.firstName));
        }
      }

      prevStateRef.current = next;
      setState(next);
    },
    [slug, isHostView, t.table, t.reels]
  );

  useEffect(() => {
    void refreshState();
  }, [uiLocale, refreshState]);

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
    setLaunchedAppMethod(method);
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
        toast(t.table.toasts.missingVenmo);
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
        toast(t.table.toasts.missingCashapp);
      }
      return;
    }

    const formatted = `$${amountDecimal}`;
    try {
      await navigator.clipboard.writeText(formatted);
      toast.success(
        handles.zelleContact
          ? t.table.toasts.copiedZelleTo(formatted, handles.zelleContact)
          : t.table.toasts.copiedZelle(formatted)
      );
    } catch {
      // ignore clipboard denial
    }
  }

  async function handleSelectPayment(method: Exclude<PaymentMethod, null>) {
    if (!activeDinerId) return;
    setLaunchedAppMethod(null);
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
        toast.success(t.table.toasts.gotCashConfirmed(firstName));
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
        toast.success(t.table.toasts.markedPaid(firstName));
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
        throw new Error(data.error || t.table.toasts.joinGroupError);
      }
      setJoinedGroup(true);
      setJoinPhone("");
      toast.success(t.table.toasts.joinedFutureGroup);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t.table.toasts.joinGroupError
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleTriggerCollections(
    dinerId: number,
    dinerFirstName: string,
    owedCents: number,
    includeRoastTeaser = false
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
        throw new Error(data.error || t.table.toasts.sendReminderError);
      }
      const owedFormatted = `$${(owedCents / 100).toFixed(2)}`;
      const baseBody = t.table.smsReminderBody(
        dinerFirstName,
        owedFormatted,
        state.receipt.restaurantName,
        shareUrl
      );
      const reminderBody = includeRoastTeaser
        ? `${baseBody}${t.table.nudgeModal.smsRoastTeaser(shareUrl)}`
        : baseBody;
      setNudgeTarget(null);
      window.location.href = buildSmsHref(reminderBody);
      await refreshState();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t.table.toasts.sendReminderError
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
        throw new Error(data.error || t.table.toasts.generateRoastError);
      }
      await refreshState();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t.table.toasts.generateRoastError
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
        toast.error(t.table.toasts.playAudioError);
      };
    }

    setIsPlayingRoast(true);
    void roastAudioRef.current.play().catch(() => {
      setIsPlayingRoast(false);
      toast.error(t.table.toasts.tapAgainAudio);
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
      toast.success(t.table.toasts.roastLinkCopied);
    } catch {
      toast.error(t.table.toasts.shareRoastError);
    }
  }

  const hasHostPaymentHandles = Boolean(
    state.hostPaymentHandles.venmoHandle ||
      state.hostPaymentHandles.cashappHandle ||
      state.hostPaymentHandles.zelleContact
  );

  const inviteSmsHref = buildSmsHref(
    t.table.smsInviteBody(state.receipt.restaurantName, shareUrl)
  );

  async function executeShareAction(action: "sms" | "copy") {
    if (action === "sms") {
      window.location.href = inviteSmsHref;
      return;
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success(t.table.toasts.tableLinkCopied);
    } catch {
      toast.error(t.table.toasts.copyLinkError);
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
  const otherUnpaidDiners = unpaidDiners.filter(
    (d) => d.dinerId !== activeDinerId
  );
  const dinerHasSettledOrPending = Boolean(
    activeDiner &&
      (activeDiner.paymentStatus === "paid" ||
        activeDiner.paymentStatus === "pending")
  );
  const shouldShowPostSettlementUpgrade =
    showPostSettlementCard &&
    dinerHasSettledOrPending &&
    otherUnpaidDiners.length >= 1;
  const settledCount = state.diners.filter(
    (d) => d.paymentMethod !== null || d.paymentStatus === "paid"
  ).length;

  const activeAmountCents = activeBreakdown
    ? activeBreakdown.paymentMethod === "card"
      ? activeBreakdown.cardAtTableCents
      : activeBreakdown.totalWithTipCents
    : 0;

  return (
    <main className="flex flex-col pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div ref={headerRef}>
        <AppHeader
          title="TabSmack"
          subtitle={
            activeTab === "settle"
              ? t.table.breadcrumbSettle
              : activeTab === "summary"
                ? t.table.breadcrumbSummary
                : `${state.receipt.restaurantName} • #${slug}`
          }
          userName={currentUser?.name}
          showGuestQr
          onGuestQrClick={() => setShareOpen(true)}
          onMenuClick={() => setSettingsOpen(true)}
        />
      </div>

      <RoastPopUpToast
        toast={roastPopup.activeToast}
        explicitMode={state.receipt.explicitMode}
        topOffsetPx={headerBottomPx + 12}
        onSeeChat={roastPopup.handleSeeChat}
        onSwipeUpDismiss={roastPopup.dismiss}
        onPointerDown={roastPopup.handlePointerDown}
        onPointerRelease={roastPopup.handlePointerRelease}
        onMouseEnter={roastPopup.handleMouseEnter}
        onMouseLeave={roastPopup.handleMouseLeave}
      />

      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pt-3">
        {/* Top Chrome Group (Segmented Navigation + Compact Table Invite Strip) */}
        <div className="flex flex-col gap-3">
          {/* 3-Tab Phase Switcher */}
          <nav
            aria-label="Table phases"
            className="grid grid-cols-3 rounded-full bg-[#EFECE6] dark:bg-[#18181F] p-1 border border-[#EBE8E2] dark:border-white/[0.08]"
          >
            {(
              [
                { id: "claim", label: t.table.tabClaim },
                { id: "settle", label: t.table.tabSettle },
                { id: "summary", label: t.table.tabSummary },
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
                      className="absolute inset-0 -z-10 rounded-full bg-[#111111] dark:bg-white shadow-xs"
                    />
                  )}
                  <span
                    className={
                      isActive
                        ? "text-white dark:text-black"
                        : "text-[#71717A] dark:text-[#A1A1AA]"
                    }
                  >
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Compact Table Invite Strip */}
          {activeTab === "claim" && isHostView && (
            <section className="flex items-center justify-between gap-2.5 rounded-2xl bg-white dark:bg-[#121216] px-3.5 py-2.5 border border-[#EBE8E2] dark:border-white/[0.08] shadow-[0_1px_2px_rgba(24,24,27,0.03)]">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FAF9F6] dark:bg-[#18181F] border border-[#EBE8E2] dark:border-white/[0.08] text-[#18181B] dark:text-white">
                  <Mail className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <span className="block text-[10px] font-bold uppercase tracking-[0.08em] text-[#71717A] dark:text-[#A1A1AA]">
                    {t.table.shareTableLabel}
                  </span>
                  <p className="truncate text-[13px] font-semibold text-[#18181B] dark:text-white">
                    {t.table.shareTableSub}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <a
                  href={inviteSmsHref}
                  onClick={handleSmsShareClick}
                  className="flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#F04E23] hover:bg-[#E5392A] px-3.5 text-[12px] font-bold text-white shadow-xs active:scale-[0.98] transition-transform duration-150"
                >
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.table.textTableBtn}</span>
                </a>

                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  aria-label={t.table.guestQrBtn}
                  className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl bg-[#FAF9F6] dark:bg-[#18181F] border border-[#EBE8E2] dark:border-white/[0.08] text-[#18181B] dark:text-white hover:bg-[#EFECE6] dark:hover:bg-white/[0.08] active:scale-[0.98] transition-all duration-150"
                >
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </section>
          )}
        </div>

      {/* Diner "Who Are You?" Identity Prompt (Floating Dark Elevation) */}
      {!isHostView && whoAreYouOpen && (
        <section className="elev-floating-dark rounded-2xl p-4 text-[#FAF9F6]">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#F04E23]">
                {t.table.whoAreYouLabel}
              </span>
              <p className="mt-0.5 text-[13px] font-medium text-[#FAF9F6]">
                {t.table.whoAreYouSub}
              </p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {state.diners.map((diner) => (
              <button
                key={diner.id}
                type="button"
                onClick={() => selectActiveDiner(diner.id)}
                className="min-h-[38px] rounded-full bg-white px-3.5 text-[13px] font-semibold text-[#18181B] active:scale-[0.98] transition-transform"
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
              placeholder={t.table.notListedPlaceholder}
              value={newDinerName}
              onChange={(e) => setNewDinerName(e.target.value)}
              className="min-h-[40px] flex-1 rounded-xl bg-white/[0.08] px-3 text-[13px] text-[#FAF9F6] ring-1 ring-white/15 placeholder:text-[#FAF9F6]/45 focus:ring-2 focus:ring-[#F04E23] focus:outline-none"
            />
            <button
              type="submit"
              disabled={busyAction === "join" || !newDinerName.trim()}
              className="min-h-[40px] rounded-xl bg-[#F04E23] px-3.5 text-[13px] font-bold text-white disabled:opacity-50"
            >
              {t.table.joinBtn}
            </button>
          </form>
        </section>
      )}

      {/* ==================== TAB 1: CLAIM & ROAST ==================== */}
      {activeTab === "claim" && (
        <>
          {/* Section 1: Collapsible Table Banter */}
          <BanterTheater
            slug={slug}
            tier={state.receipt.tier}
            roastLocale={state.receipt.locale}
            selectedPersona={state.receipt.selectedPersona}
            upgradedByName={state.receipt.upgradedByName}
            explicitMode={state.receipt.explicitMode}
            roastAudioUrl={state.receipt.roastAudioUrl}
            superlatives={state.receipt.superlatives}
            banter={state.banter}
            activeDiner={activeDiner}
            isHostView={isHostView}
            isPlayingRoast={isPlayingRoast}
            sharingAudio={sharingAudio}
            generatingRoast={generatingRoast}
            onToggleRoastAudio={handleToggleRoastAudio}
            onShareAudio={handleShareAudio}
            onGenerateUpgradedRoast={handleGenerateUpgradedRoast}
            onOpenUpgrade={() => openUpgradeDrawer(null)}
            onOpenReelBuilder={() => {
              setReelInitialMode("smackshot");
              setReelInitialStep("camera");
              setReelSkipPhotoPrompt(false);
              setReelOpen(true);
            }}
            onPromptSelectDiner={() => setWhoAreYouOpen(true)}
            chatOpen={chatOpen}
            onChatOpenChange={setChatOpen}
            onRefreshState={async () => {
              await refreshState();
            }}
          />

          {/* Section 2: Claim Your Items & Receipt Card */}
          <section className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-2 px-0.5">
              <h2 className="section-title">
                {state.receipt.splitMode === "even"
                  ? t.table.billBreakdownTitle
                  : t.table.claimItemsTitle}
              </h2>
              <span className="truncate text-[12px] font-medium text-[#71717A] dark:text-[#A1A1AA]">
                {t.table.receiptSuffix(state.receipt.restaurantName)}
              </span>
            </div>

            {/* Horizontal Scrollable Diner Selector Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pt-2 px-1 pb-2.5 no-scrollbar">
              {state.diners.map((diner) => {
                const isSelected = diner.id === activeDinerId;
                return (
                  <button
                    key={diner.id}
                    type="button"
                    onClick={() => selectActiveDiner(diner.id)}
                    className={`relative flex min-h-[38px] shrink-0 items-center gap-2 rounded-full pl-3 pr-1.5 text-[13px] font-semibold transition-all duration-150 active:scale-[0.98] ${
                      isSelected
                        ? "bg-white dark:bg-[#18181F] text-[#18181B] dark:text-white border-2 border-[#D92D20] dark:border-[#F04E23] shadow-xs"
                        : "bg-white dark:bg-[#121216] text-[#18181B] dark:text-white border border-[#EBE8E2] dark:border-white/[0.08]"
                    }`}
                  >
                    <span>{diner.firstName}</span>
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                        isSelected
                          ? "bg-[#111111] text-white dark:bg-white dark:text-black"
                          : "bg-[#EFECE6] text-[#18181B] dark:bg-white/[0.1] dark:text-white"
                      }`}
                    >
                      {getInitial(diner.firstName)}
                    </span>
                    {diner.paymentStatus === "paid" && (
                      <Check className="h-3 w-3 stroke-[3] text-[#16A34A]" />
                    )}
                    {isSelected && (
                      <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-[#D92D20] dark:bg-[#F04E23] px-1.5 py-[1px] text-[9px] font-bold leading-none text-white">
                        {t.table.youMicroBadge}
                      </span>
                    )}
                  </button>
                );
              })}

              {addDinerOpen ? (
                <form
                  onSubmit={(e) => {
                    void handleJoinDiner(e);
                    setAddDinerOpen(false);
                  }}
                  className="flex shrink-0 items-center gap-1.5"
                >
                  <input
                    type="text"
                    autoFocus
                    maxLength={32}
                    placeholder={t.table.addDinerPlaceholder}
                    value={newDinerName}
                    onChange={(e) => setNewDinerName(e.target.value)}
                    onBlur={() => {
                      if (!newDinerName.trim()) setAddDinerOpen(false);
                    }}
                    className="min-h-[38px] w-32 rounded-full bg-white dark:bg-[#18181F] px-3 text-[13px] text-[#18181B] dark:text-white border border-[#EBE8E2] dark:border-white/[0.12] placeholder:text-[#71717A] focus:border-[#D92D20] dark:focus:border-[#F04E23] focus:outline-none"
                  />
                  {newDinerName.trim() && (
                    <button
                      type="submit"
                      disabled={busyAction === "join"}
                      className="min-h-[38px] rounded-full bg-[#F04E23] px-3.5 text-[12px] font-bold text-white active:scale-[0.98]"
                    >
                      {t.table.joinBtn}
                    </button>
                  )}
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddDinerOpen(true)}
                  className="flex min-h-[38px] shrink-0 items-center rounded-full bg-white dark:bg-[#121216] px-3.5 text-[13px] font-semibold text-[#18181B] dark:text-white border border-[#EBE8E2] dark:border-white/[0.08] hover:bg-[#FAF9F6] dark:hover:bg-[#18181F] active:scale-[0.98] transition-transform"
                >
                  {t.table.addDinerBtn}
                </button>
              )}
            </div>

            {/* Itemized Receipt Card */}
            <div className="rounded-[20px] bg-white dark:bg-[#121216] p-4 border border-[#EBE8E2] dark:border-white/[0.08] shadow-[0_1px_3px_rgba(24,24,27,0.04)]">
              {/* Unclaimed Alert Banner */}
              {state.receipt.splitMode === "itemized" &&
                state.split.unclaimedItemIds.length > 0 && (
                  <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl bg-[#FEF2F2] dark:bg-[#F04E23]/12 border border-transparent dark:border-[#F04E23]/25 px-3.5 py-2.5">
                    <span className="text-[13px] font-semibold tabular-nums text-[#D92D20] dark:text-[#FCA5A5]">
                      {t.table.unclaimedCount(state.split.unclaimedItemIds.length)} (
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
                      className="min-h-[34px] shrink-0 rounded-full bg-[#F04E23] hover:bg-[#E5392A] px-3.5 text-[12px] font-bold text-white active:scale-[0.98] transition-transform duration-150"
                    >
                      {busyAction === "interrogate"
                        ? t.table.roastingBtn
                        : t.table.interrogateBtn}
                    </button>
                  </div>
                )}

              {/* Even Split Summary Banner */}
              {state.receipt.splitMode === "even" && (
                <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl bg-[#FAF9F6] dark:bg-[#18181F] px-3.5 py-2.5 border border-[#EBE8E2] dark:border-white/[0.08]">
                  <span className="text-[13px] font-medium text-[#18181B] dark:text-white">
                    {t.table.splitEvenlyBanner(state.diners.length)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEvenItemsExpanded((v) => !v)}
                    className="shrink-0 text-[12px] font-semibold text-[#F04E23] hover:underline"
                  >
                    {evenItemsExpanded
                      ? t.table.hideItems
                      : t.table.viewItems(state.items.length)}
                  </button>
                </div>
              )}

              {/* 2-Line Receipt Item Rows */}
              {(state.receipt.splitMode !== "even" || evenItemsExpanded) && (
                <div className="flex flex-col divide-y divide-[#F0EDE8] dark:divide-white/[0.08]">
                  {state.items.map((item) => {
                    const claimers = item.claimedByDinerIds
                      .map((id) => state.diners.find((d) => d.id === id))
                      .filter((d): d is NonNullable<typeof d> => Boolean(d));

                    return (
                      <div
                        key={item.id}
                        className={`py-3 transition-colors duration-200 ${
                          item.isSharedEvenly
                            ? "rounded-xl bg-[#FAF9F6] dark:bg-[#18181F] px-2"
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
                            <span className="text-[15px] font-semibold leading-[1.35] text-[#18181B] dark:text-white">
                              {item.name}
                            </span>
                          </button>
                          <span className="shrink-0 text-[15px] font-bold tabular-nums text-[#18181B] dark:text-white">
                            <NumberFlow
                              value={item.priceCents / 100}
                              format={CURRENCY_FORMAT}
                            />
                          </span>
                        </div>

                        {/* Bottom Sub-row: Circular Claimer Chips + Table Split Pill */}
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            disabled={state.receipt.splitMode === "even"}
                            onClick={() => handleToggleClaim(item.id)}
                            className="flex min-h-[32px] flex-1 flex-wrap items-center gap-1 text-left"
                          >
                            {claimers.length === 0 && !item.isSharedEvenly ? (
                              <span className="inline-flex min-h-[30px] items-center rounded-full bg-[#FEF2F2] dark:bg-[#F04E23]/15 px-3 text-[12px] font-semibold text-[#D92D20] dark:text-[#FCA5A5] active:scale-[0.98] transition-transform duration-150">
                                {t.table.tapToClaim}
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
                                    className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[11px] font-bold ${
                                      diner.id === activeDinerId
                                        ? "bg-[#111111] text-white dark:bg-white dark:text-black"
                                        : "bg-[#EFECE6] text-[#18181B] dark:bg-[#18181F] dark:text-white/90"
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
                            className={`flex min-h-[30px] shrink-0 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-colors active:scale-[0.98] ${
                              item.isSharedEvenly
                                ? "bg-[#FEF2F2] dark:bg-[#F04E23]/15 text-[#D92D20] dark:text-[#FCA5A5] border border-[#D92D20]/20 dark:border-[#F04E23]/30"
                                : "bg-[#FAF9F6] dark:bg-[#18181F] text-[#18181B] dark:text-white/90 border border-[#EBE8E2] dark:border-white/[0.1]"
                            }`}
                          >
                            <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                            <span>{t.table.tableSplitPill}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Receipt Totals Footer */}
              <div className="mt-3 space-y-1.5 border-t border-[#F0EDE8] dark:border-white/[0.08] pt-3.5 text-[13px] text-[#71717A] dark:text-[#A1A1AA]">
                <div className="flex justify-between tabular-nums">
                  <span>{t.scanner.subtotal}</span>
                  <NumberFlow
                    value={state.receipt.subtotalCents / 100}
                    format={CURRENCY_FORMAT}
                  />
                </div>
                {state.receipt.discountCents > 0 && (
                  <div className="flex justify-between tabular-nums text-[#16A34A]">
                    <span>{t.scanner.discount}</span>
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
                  <span>{t.scanner.tax}</span>
                  <NumberFlow
                    value={state.receipt.taxCents / 100}
                    format={CURRENCY_FORMAT}
                  />
                </div>
                {state.receipt.surchargeCents > 0 && (
                  <div className="flex justify-between tabular-nums">
                    <span>
                      {state.receipt.hasAutoGratuity
                        ? t.scanner.autoGratLine(state.split.autoGratuityPercent)
                        : t.scanner.serviceFees}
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
                      ? t.table.extraTipShort
                      : t.scanner.tipLine(state.receipt.tipPercent)}
                  </span>
                  <NumberFlow
                    value={state.split.tipCents / 100}
                    format={CURRENCY_FORMAT}
                  />
                </div>
                <Separator className="my-2 bg-[#F0EDE8] dark:bg-white/[0.08]" />
                <div className="flex justify-between text-[16px] font-bold tabular-nums text-[#18181B] dark:text-white">
                  <span>{t.table.total}</span>
                  <NumberFlow
                    value={state.split.grandTotalCents / 100}
                    format={CURRENCY_FORMAT}
                  />
                </div>
              </div>
            </div>

            {/* Placement 2: Bill Summary Slim Dismissible Upgrade Banner */}
            {showSummaryBanner && (
              <SlimPrePaymentUpgradeBanner
                headline={t.upgradePlacements.summary.headline}
                body={t.upgradePlacements.summary.body}
                cta={t.upgradePlacements.summary.cta}
                onUpgrade={() => openUpgradeDrawer(null)}
                onDismiss={dismissPrePayment}
              />
            )}
          </section>

          {/* Sticky Bottom CTA with Safe-Area Padding */}
          <div className="sticky bottom-0 z-20 -mx-4 bg-gradient-to-t from-[#FAF9F6] via-[#FAF9F6]/95 dark:from-[#0A0A0C] dark:via-[#0A0A0C]/95 to-transparent px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={() => setActiveTab("settle")}
              className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-[#111111] text-white dark:bg-[#FFFFFF] dark:text-[#000000] px-5 text-[13px] font-extrabold uppercase tracking-[0.06em] shadow-[0_8px_20px_-6px_rgba(0,0,0,0.35)] active:scale-[0.98] transition-transform duration-150"
            >
              <span>
                {t.table.proceedSettleBtn}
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
          </div>
        </>
      )}

      {/* ==================== TAB 2: SETTLE UP (PHASE 4) ==================== */}
      {activeTab === "settle" && (
        <>
          {/* Section 1: Host At-Table Tools (Cheat Sheet & Cash Handoffs) */}
          {isHostView && (
            <>
          <section className="flex flex-col gap-3 pt-1">
            <div className="px-0.5">
              <h2 className="section-title">{t.table.hostToolsTitle}</h2>
              <p className="mt-0.5 text-[13px] text-[#71717A]">
                {t.table.hostToolsSub}
              </p>
            </div>

                {/* Host Cash Confirmations ("Got Cash ✓") */}
                {pendingCashDiners.length > 0 && (
                  <div className="rounded-[20px] bg-white p-4 border border-[#EBE8E2] shadow-[0_1px_3px_rgba(24,24,27,0.04)]">
                  <span className="block text-[11px] font-bold uppercase tracking-[0.08em] text-[#16A34A]">
                    {t.table.cashHandoffsLabel}
                  </span>
                  <div className="mt-2.5 flex flex-col gap-2">
                    {pendingCashDiners.map((diner) => (
                      <div
                        key={diner.dinerId}
                        className="flex items-center justify-between gap-3 rounded-2xl bg-[#FAF9F6] px-3.5 py-2.5 border border-[#EBE8E2]"
                      >
                        <div>
                          <p className="text-[14px] font-semibold text-[#18181B]">
                            {diner.firstName}
                          </p>
                          <p className="text-[13px] tabular-nums text-[#71717A]">
                            {t.table.payingCashLine}{" "}
                            <NumberFlow
                              value={diner.totalWithTipCents / 100}
                              format={CURRENCY_FORMAT}
                            />{" "}
                            {t.table.cashWord}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyAction === `confirm-cash-${diner.dinerId}`}
                          onClick={() =>
                            handleConfirmCash(diner.dinerId, diner.firstName)
                          }
                          className="flex min-h-[38px] items-center gap-1 rounded-full bg-[#16A34A] px-3.5 text-[12px] font-bold text-white shadow-xs active:scale-[0.98] transition-transform duration-150"
                        >
                          <span>{t.table.gotCashBtn}</span>
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                        </button>
                      </div>
                    ))}
                  </div>
                  </div>
                )}

                {/* SERVER CHEAT SHEET Card */}
                <div className="rounded-[20px] bg-white p-4 border border-[#EBE8E2] shadow-[0_1px_3px_rgba(24,24,27,0.04)]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-[16px] font-bold tracking-tight text-[#18181B]">
                        {t.table.serverCheatTitle}
                      </h3>
                    <p className="mt-0.5 text-[13px] text-[#71717A]">
                      {cheatSheetExpanded
                        ? t.table.serverCheatExpandedSub
                        : t.table.serverCheatCollapsedSub}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {cheatSheetExpanded && (
                      <button
                        type="button"
                        onClick={() => setCheatSheetOpen(true)}
                        className="flex min-h-[34px] items-center gap-1 rounded-full bg-[#FAF9F6] px-3 text-[12px] font-semibold text-[#18181B] border border-[#EBE8E2] active:scale-[0.98] transition-transform duration-150"
                      >
                        <Maximize2 className="h-3 w-3" aria-hidden="true" />
                        <span>{t.table.fullViewBtn}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setCheatSheetExpanded((v) => !v)}
                      aria-expanded={cheatSheetExpanded}
                      className="flex min-h-[34px] items-center gap-1 rounded-full bg-[#FAF9F6] px-3 text-[12px] font-semibold text-[#18181B] border border-[#EBE8E2] active:scale-[0.98] transition-transform duration-150"
                    >
                      <span>
                        {cheatSheetExpanded
                          ? t.table.hideBtn
                          : t.table.showCountBtn(cardPayers.length)}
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
                        <p className="py-2 text-[13px] text-[#71717A]">
                          {t.table.noCardAtTableHint}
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
                                <p className="text-[14px] font-semibold text-[#18181B]">
                                  {isMain
                                    ? t.table.mainCardRemainder(diner.firstName)
                                    : t.table.cardSuffix(diner.firstName)}
                                </p>
                                {isMain && (
                                  <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#16A34A]">
                                    <Check className="h-3 w-3 stroke-[3]" />
                                    {t.table.paidBadge}
                                  </span>
                                )}
                              </div>
                              <span className="text-[14px] font-bold tabular-nums text-[#18181B]">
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

                    <p className="mt-3 border-t border-black/[0.06] pt-2.5 text-[12px] text-[#71717A]">
                      {t.table.cardsCoverHint}
                    </p>

                    {state.split.cardLimitWarning && (
                      <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#F04E23]/10 px-3 py-2 text-[13px] font-medium text-[#F04E23] ring-1 ring-[#F04E23]/25">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>
                          {t.table.cardLimitWarn(state.split.cardPayerCount)}
                        </span>
                      </div>
                    )}
                  </>
                )}
                </div>
              </section>

              <div aria-hidden="true" className="section-band" />
            </>
          )}

          {/* Section 2: Individual Settlement Zone */}
          <section className="flex flex-col gap-3 pt-1">
            <div className="flex items-baseline justify-between gap-2 px-0.5">
              <h2 className="section-title">
                {t.table.payHostTitle(hostDiner?.firstName ?? t.table.hostFallback)}
              </h2>
              {activeBreakdown && (
                <span className="text-[15px] font-extrabold tabular-nums text-[#18181B]">
                  <NumberFlow
                    value={activeAmountCents / 100}
                    format={CURRENCY_FORMAT}
                  />
                </span>
              )}
            </div>

            {/* Active Diner Selector for Settlement (Host Only — Recessed Tray) */}
            {isHostView && (
              <div className="surface-recessed flex flex-col gap-1.5 rounded-2xl p-2.5">
                <span className="px-1 text-[10px] font-semibold uppercase tracking-[0.09em] text-[#71717A]">
                  {t.table.viewingShareLabel}
                </span>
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
                            ? "bg-[#18181B] text-white shadow-sm"
                            : "bg-white/90 text-[#18181B] ring-1 ring-black/[0.07]"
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
              </div>
            )}

            {/* SETTLE UP WITH HOST */}
            {activeBreakdown && (
              <div className="flex flex-col gap-2.5">
                <p className="px-0.5 text-[13px] text-[#71717A]">
                  {t.table.chooseSettlingSub(activeBreakdown.firstName)}
                </p>

                {state.receipt.hasAutoGratuity && (
                  <div className="surface-recessed flex items-center justify-between rounded-xl px-3.5 py-2.5 text-[12px]">
                    <div className="flex items-center gap-1.5 font-semibold text-[#18181B]">
                      <Lock className="h-3.5 w-3.5 text-[#71717A]" aria-hidden="true" />
                      <span>
                        {t.scanner.autoGratLine(state.split.autoGratuityPercent)}
                      </span>
                    </div>
                    <span className="font-bold tabular-nums text-[#18181B]">
                      <NumberFlow
                        value={activeBreakdown.autoGratuityCents / 100}
                        format={CURRENCY_FORMAT}
                      />
                    </span>
                  </div>
                )}

                <div className="flex flex-col gap-2.5">
                {(
                  [
                    {
                      id: "venmo",
                      label: "Venmo",
                      sub: state.hostPaymentHandles.venmoHandle
                        ? `@${state.hostPaymentHandles.venmoHandle}`
                        : t.table.hostHandleNotSet,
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
                        : t.table.hostHandleNotSet,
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
                        ? t.table.zelleCopyHint
                        : t.table.hostHandleNotSet,
                      missingHandle: !state.hostPaymentHandles.zelleContact,
                      badge: "Z",
                      badgeClass: "bg-[#6D1ED4] text-white",
                      amountCents: activeBreakdown.totalWithTipCents,
                      showAmountInTitle: false,
                    },
                    {
                      id: "cash",
                      label: t.table.payingCashOption,
                      sub: t.table.triggersCashRoast,
                      missingHandle: false,
                      badge: "💵",
                      badgeClass: "bg-[#EFECE6] text-[#18181B]",
                      amountCents: activeBreakdown.totalWithTipCents,
                      showAmountInTitle: false,
                    },
                    {
                      id: "card",
                      label: t.table.cardAtTableOption,
                      sub: t.table.preTipServerSplit,
                      missingHandle: false,
                      badge: "💳",
                      badgeClass: "bg-[#EFECE6] text-[#18181B]",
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
                        className={`rounded-[20px] transition-all duration-150 ${
                          option.missingHandle
                            ? "bg-[#EFECE6]/60 border border-[#EBE8E2] opacity-55"
                            : isSelected
                              ? "bg-white border-2 border-[#111111] shadow-[0_2px_10px_rgba(24,24,27,0.06)]"
                              : "bg-white border border-[#EBE8E2] hover:border-[#D4D1CA]"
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
                            <p className="text-[14px] font-semibold text-[#18181B]">
                              {option.label}
                              {option.showAmountInTitle && (
                                <span className="ml-1 font-medium tabular-nums text-[#71717A]">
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
                              <p className="text-[12px] text-[#71717A]">
                                {option.sub}
                              </p>
                            )}
                          </div>
                        </div>

                        {isSelected ? (
                          <Badge className="gap-1 rounded-full bg-[#16A34A] px-2 py-0.5 text-[11px] font-bold text-white hover:bg-[#16A34A]">
                            <Check className="h-3 w-3 stroke-[3]" />
                            {t.table.selectedBadge}
                          </Badge>
                        ) : (
                          <span className="text-[13px] font-medium tabular-nums text-[#71717A]">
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
                            <div className="mb-2 flex items-center justify-between text-[12px] text-[#71717A]">
                              <span className="inline-flex items-center gap-1">
                                <Lock className="h-3 w-3" aria-hidden="true" />
                                {t.scanner.autoGratLine(state.split.autoGratuityPercent)}
                              </span>
                              <span className="font-semibold tabular-nums text-[#18181B]">
                                <NumberFlow
                                  value={activeBreakdown.autoGratuityCents / 100}
                                  format={CURRENCY_FORMAT}
                                />
                              </span>
                            </div>
                          )}

                          <div className="flex items-center justify-between text-[12px]">
                            <span className="font-semibold text-[#18181B]">
                              {state.receipt.hasAutoGratuity
                                ? t.table.addExtraTip
                                : t.table.tipLabel}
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
                                  className="font-semibold text-[#F04E23] hover:underline"
                                >
                                  {t.table.resetTip(state.receipt.tipPercent)}
                                </button>
                              ) : (
                                <span className="text-[11px] font-medium text-[#71717A]">
                                  {t.table.hostDefault}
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
                                  className={`min-h-[34px] rounded-full px-3 text-[12px] font-semibold tabular-nums transition-colors active:scale-[0.98] ${
                                    activePct
                                      ? "bg-[#F04E23] text-white"
                                      : "bg-[#FAF9F6] text-[#18181B] border border-[#EBE8E2]"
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
                                onFocus={() => setCustomTipFocused(true)}
                                onBlur={() => setCustomTipFocused(false)}
                                onChange={(e) => setCustomTipInput(e.target.value)}
                                className="h-[34px] w-14 rounded-lg bg-[#FAF9F6] px-2 text-center text-[12px] tabular-nums text-[#18181B] ring-1 ring-black/[0.08] placeholder:text-[#71717A] focus:ring-2 focus:ring-[#F04E23] focus:outline-none"
                              />
                              {customTipInput.trim() !== "" && (
                                <button
                                  type="submit"
                                  disabled={busyAction === "update-tip"}
                                  className="h-[34px] rounded-lg bg-[#18181B] px-2.5 text-[12px] font-semibold text-white"
                                >
                                  {t.table.setBtn}
                                </button>
                              )}
                            </form>
                          </div>

                          {(option.id === "venmo" ||
                            option.id === "cashapp" ||
                            option.id === "zelle") && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleLaunchPaymentApp(
                                    option.id,
                                    option.amountCents
                                  )
                                }
                                className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-[#111111] px-4 text-[13px] font-bold text-white active:scale-[0.98] transition-transform duration-150"
                              >
                                <span>
                                  {option.id === "zelle"
                                    ? t.common.copy
                                    : t.table.openAppBtn(option.label)}
                                  {" ("}
                                  <NumberFlow
                                    value={option.amountCents / 100}
                                    format={CURRENCY_FORMAT}
                                  />
                                  {")"}
                                </span>
                                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>

                              {activeDiner &&
                                (launchedAppMethod === option.id ||
                                  activeDiner.paymentStatus === "paid") && (
                                  <button
                                    type="button"
                                    disabled={
                                      activeDiner.paymentStatus === "paid" ||
                                      busyAction === `mark-paid-${activeDiner.id}`
                                    }
                                    onClick={() =>
                                      void handleMarkPaid(
                                        activeDiner.id,
                                        activeDiner.firstName,
                                        option.id
                                      )
                                    }
                                    className={`mt-2 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl px-3 text-[13px] font-bold transition-transform duration-150 active:scale-[0.98] ${
                                      activeDiner.paymentStatus === "paid"
                                        ? "bg-[#16A34A] text-white"
                                        : "bg-[#FAF9F6] text-[#18181B] ring-1 ring-black/[0.12] hover:bg-[#EFECE6]"
                                    }`}
                                  >
                                    {activeDiner.paymentStatus === "paid" ? (
                                      <>
                                        <Check
                                          className="h-4 w-4 stroke-[3]"
                                          aria-hidden="true"
                                        />
                                        <span>{t.table.alreadyPaidDoneBtn}</span>
                                      </>
                                    ) : (
                                      <span>{t.table.alreadyPaidBtn}</span>
                                    )}
                                  </button>
                                )}
                            </>
                          )}

                          {(option.id === "cash" || option.id === "card") &&
                            activeDiner && (
                              <button
                                type="button"
                                disabled={
                                  activeDiner.paymentStatus === "paid" ||
                                  busyAction === `mark-paid-${activeDiner.id}`
                                }
                                onClick={() =>
                                  void handleMarkPaid(
                                    activeDiner.id,
                                    activeDiner.firstName,
                                    option.id
                                  )
                                }
                                className={`mt-2.5 flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl px-3 text-[13px] font-bold transition-transform duration-150 active:scale-[0.98] ${
                                  activeDiner.paymentStatus === "paid"
                                    ? "bg-[#16A34A] text-white"
                                    : "bg-[#18181B] text-white"
                                }`}
                              >
                                {activeDiner.paymentStatus === "paid" ? (
                                  <>
                                    <Check
                                      className="h-4 w-4 stroke-[3]"
                                      aria-hidden="true"
                                    />
                                    <span>{t.table.alreadyPaidDoneBtn}</span>
                                  </>
                                ) : (
                                  <span>{t.table.alreadyPaidBtn}</span>
                                )}
                              </button>
                            )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          </section>

          {/* Section 3: Post-Settlement Contextual Affiliate Card (Tier 0 Recessed) */}
          {state.receipt.tier === "free" && (
            <>
              <div aria-hidden="true" className="section-band" />
              <section className="flex flex-col gap-2.5">
                <div className="flex items-baseline justify-between gap-2 px-0.5">
                  <h2 className="section-title">{t.table.tonightsPerkTitle}</h2>
                  <span className="text-[12px] font-medium text-[#71717A]">
                    {t.common.sponsored}
                  </span>
                </div>
                <PostSettlementCard
                  receiptId={state.receipt.id}
                  offer={state.offer}
                />
              </section>
            </>
          )}
        </>
      )}

      {/* ==================== TAB 3: SUMMARY & RETENTION (PHASE 5) ==================== */}
      {activeTab === "summary" && (
        <>
          {/* Section 1: Primary Balance Summary (Tier 3 Hero Card) */}
          <section className="flex flex-col gap-2.5 pt-1">
            <div className="flex items-baseline justify-between gap-2 px-0.5">
              <h2 className="section-title">
                {isHostView
                  ? t.table.tableBalancesTitle
                  : t.table.yourTabSummaryTitle}
              </h2>
              <span className="text-[12px] font-medium text-[#71717A]">
                {t.table.settledOfTotal(settledCount, state.diners.length)}
              </span>
            </div>

            {isHostView ? (
              <div className="flex flex-col gap-3">
                {shouldShowPostSettlementUpgrade && (
                  <PostSettlementUpgradeCard
                    onUpgrade={() => openUpgradeDrawer(null)}
                  />
                )}
                <div className="rounded-[20px] bg-white p-5 border border-[#EBE8E2] shadow-[0_1px_3px_rgba(24,24,27,0.04)]">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-[16px] font-bold text-[#18181B]">
                        {t.table.unpaidDinersHeading}
                      </h3>
                      <p className="mt-0.5 text-[13px] text-[#71717A]">
                        {t.table.unpaidDinersSub}
                      </p>
                    </div>
                    <Gavel className="h-5 w-5 shrink-0 text-[#F04E23]" aria-hidden="true" />
                  </div>

                <div className="mt-4 flex flex-col gap-2.5">
                  {unpaidDiners.length === 0 ? (
                    <div className="flex items-center gap-2 rounded-xl bg-[#16A34A]/10 px-3.5 py-3 text-[13px] font-semibold text-[#16A34A]">
                      <Check className="h-4 w-4 stroke-[3]" />
                      <span>{t.table.everyoneSettled}</span>
                    </div>
                  ) : (
                    unpaidDiners.map((diner) => (
                      <div
                        key={diner.dinerId}
                        className="flex items-center justify-between gap-3 rounded-xl bg-[#FAF9F6] px-3.5 py-3 ring-1 ring-black/[0.06]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-[14px] font-bold text-[#18181B]">
                              {diner.firstName}
                            </p>
                            <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#71717A] ring-1 ring-black/[0.06]">
                              {t.table.paymentStatuses[diner.paymentStatus]}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[13px] tabular-nums text-[#71717A]">
                            {t.table.owesPrefix}{" "}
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
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-full bg-[#16A34A] px-3 text-[12px] font-bold text-white shadow-xs active:scale-[0.98] transition-transform duration-150 disabled:opacity-60"
                          >
                            <Check className="h-3.5 w-3.5 stroke-[3]" />
                            <span>
                              {busyAction === `mark-paid-${diner.dinerId}`
                                ? t.common.saving
                                : t.table.paidBtn}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={busyAction === `collections-${diner.dinerId}`}
                            onClick={() =>
                              setNudgeTarget({
                                dinerId: diner.dinerId,
                                firstName: diner.firstName,
                                owedCents: diner.totalWithTipCents,
                              })
                            }
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-full bg-[#F04E23] px-3 text-[12px] font-bold text-white shadow-xs active:scale-[0.98] transition-transform duration-150 disabled:opacity-60"
                          >
                            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {busyAction === `collections-${diner.dinerId}`
                                ? t.table.openingBtn
                                : t.table.remindBtn}
                            </span>
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="rounded-[20px] bg-white p-5 border border-[#EBE8E2] shadow-[0_1px_3px_rgba(24,24,27,0.04)]">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-[16px] font-bold text-[#18181B]">
                        {t.table.yourShareHeading}
                      </h3>
                      <p className="mt-0.5 text-[13px] text-[#71717A]">
                        {t.table.liveProgressSub(state.diners.length)}
                      </p>
                    </div>
                  {activeDiner && (
                    <span
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${
                        activeDiner.paymentStatus === "paid"
                          ? "bg-[#16A34A]/15 text-[#16A34A]"
                          : "bg-[#FAF9F6] text-[#71717A] ring-1 ring-black/[0.06]"
                      }`}
                    >
                      {t.table.paymentStatuses[activeDiner.paymentStatus]}
                    </span>
                  )}
                </div>

                {activeBreakdown && (
                  <div className="mt-4 flex items-center justify-between rounded-xl bg-[#FAF9F6] px-4 py-3 ring-1 ring-black/[0.06]">
                    <div>
                      <p className="text-[14px] font-bold text-[#18181B]">
                        {activeBreakdown.firstName}
                      </p>
                      <p className="text-[12px] text-[#71717A]">
                        {activeBreakdown.paymentMethod
                          ? t.table.methodPrefix(
                              t.table.paymentMethods[activeBreakdown.paymentMethod]
                            )
                          : t.table.noMethodYet}
                      </p>
                    </div>
                    <span className="text-[16px] font-extrabold tabular-nums text-[#18181B]">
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
                    className="mt-3 flex min-h-[46px] w-full items-center justify-center gap-1.5 rounded-full bg-[#F04E23] px-4 text-[13px] font-bold text-white shadow-xs active:scale-[0.98] transition-transform duration-150"
                  >
                    <span>{t.table.goToSettleBtn}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
                </div>

                {/* Placement 4: Highlighted Post-Settlement Card above "Waiting on others" */}
                {shouldShowPostSettlementUpgrade && (
                  <PostSettlementUpgradeCard
                    onUpgrade={() => openUpgradeDrawer(null)}
                  />
                )}

                {/* Guest Read-Only "Waiting on others" Unpaid Diners List */}
                {dinerHasSettledOrPending && (
                  <div className="elev-1 rounded-2xl p-4">
                    <h3 className="text-[14px] font-bold text-[#18181B]">
                      {t.table.waitingOnOthers.heading}
                    </h3>
                    <p className="mt-0.5 text-[12px] text-[#71717A]">
                      {t.table.waitingOnOthers.sub}
                    </p>
                    <div className="mt-3 flex flex-col gap-2">
                      {otherUnpaidDiners.length === 0 ? (
                        <div className="flex items-center gap-2 rounded-xl bg-[#16A34A]/10 px-3 py-2.5 text-[12.5px] font-semibold text-[#16A34A]">
                          <Check className="h-4 w-4 stroke-[3]" />
                          <span>{t.table.waitingOnOthers.allPaid}</span>
                        </div>
                      ) : (
                        otherUnpaidDiners.map((diner) => (
                          <div
                            key={diner.dinerId}
                            className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF9F6] px-3 py-2.5 ring-1 ring-black/[0.06]"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="truncate text-[13.5px] font-semibold text-[#18181B]">
                                {diner.firstName}
                              </span>
                              <span className="rounded-full bg-white px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#71717A] ring-1 ring-black/[0.06]">
                                {t.table.paymentStatuses[diner.paymentStatus]}
                              </span>
                            </div>
                            <span className="shrink-0 text-[13px] font-bold tabular-nums text-[#71717A]">
                              <NumberFlow
                                value={diner.totalWithTipCents / 100}
                                format={CURRENCY_FORMAT}
                              />
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          <div aria-hidden="true" className="section-band" />

          {/* Section 2: 1-Field "Join Group" Diner Opt-In (Tier 1 Grounded Utility Card) */}
          <section className="flex flex-col gap-2.5">
            <div className="px-0.5">
              <h2 className="section-title">{t.table.saveFutureTitle}</h2>
              <p className="mt-0.5 text-[13px] text-[#71717A]">
                {t.table.saveFutureSub}
              </p>
            </div>
            <div className="elev-1 rounded-2xl p-5">
              <div className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-[#F04E23]" aria-hidden="true" />
                <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#71717A]">
                  {t.table.oneTapOptInLabel}
                </span>
              </div>

            {joinedGroup ? (
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#16A34A]/10 px-3.5 py-3 text-[13px] font-semibold text-[#16A34A]">
                <Check className="h-4 w-4 stroke-[3]" />
                <span>{t.table.inGroupSuccess}</span>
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
                    placeholder={t.table.firstNamePlaceholder}
                    value={joinFirstName}
                    onChange={(e) => setJoinFirstName(e.target.value)}
                    className="min-h-[44px] rounded-xl bg-[#FAF9F6] px-3 text-sm text-[#18181B] ring-1 ring-black/[0.08] placeholder:text-[#71717A] focus:ring-2 focus:ring-[#F04E23] focus:outline-none"
                  />
                  <input
                    type="tel"
                    required
                    maxLength={24}
                    placeholder={t.table.mobilePlaceholder}
                    value={joinPhone}
                    onChange={(e) => setJoinPhone(e.target.value)}
                    className="min-h-[44px] rounded-xl bg-[#FAF9F6] px-3 text-sm text-[#18181B] ring-1 ring-black/[0.08] placeholder:text-[#71717A] focus:ring-2 focus:ring-[#F04E23] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={
                    busyAction === "join-group" ||
                    !joinFirstName.trim() ||
                    !joinPhone.trim()
                  }
                  className="min-h-[46px] w-full rounded-full bg-[#111111] text-[13px] font-bold uppercase tracking-[0.08em] text-white disabled:opacity-50 active:scale-[0.98] transition-transform duration-150"
                >
                  {busyAction === "join-group"
                    ? t.common.saving
                    : t.table.joinGroupBtn}
                </button>
              </form>
            )}
            </div>
          </section>

          {/* Section 3: Post-Settlement Contextual Affiliate Card on Summary Tab (Tier 0 Recessed) */}
          {state.receipt.tier === "free" && (
            <>
              <div aria-hidden="true" className="section-band" />
              <section className="flex flex-col gap-2.5">
                <div className="flex items-baseline justify-between gap-2 px-0.5">
                  <h2 className="section-title">{t.table.tonightsPerkTitle}</h2>
                  <span className="text-[12px] font-medium text-[#71717A]">
                    {t.common.sponsored}
                  </span>
                </div>
                <PostSettlementCard
                  receiptId={state.receipt.id}
                  offer={state.offer}
                />
              </section>
            </>
          )}
        </>
      )}

      {/* Step A Sticky Bottom Card: Capture the Table Reel / Dropped Reel Broadcast */}
      <TableReelStickyPrompt
        banter={state.banter}
        roastReelUrl={state.receipt.roastReelUrl}
        roastReelCreatedBy={state.receipt.roastReelCreatedBy}
        onOpenCapture={() => {
          setReelInitialMode("smackshot");
          setReelInitialStep("camera");
          setReelSkipPhotoPrompt(false);
          setReelOpen(true);
        }}
        onOpenGrabReel={() => {
          setReelInitialMode("roastreel");
          setReelInitialStep("handoff");
          setReelSkipPhotoPrompt(true);
          setReelOpen(true);
        }}
      />

      {/* Bottom Settlement Summary */}
      <footer className="border-t border-black/[0.08] pt-3 text-center text-[13px] font-bold tabular-nums text-[#18181B]">
        {t.table.footerSettled(settledCount, state.diners.length)} &bull;{" "}
        <NumberFlow
          value={state.split.grandTotalCents / 100}
          format={CURRENCY_FORMAT}
        />{" "}
        {t.table.footerTotalSuffix}
      </footer>
      </div>

      {/* Vaul Drawer: + Guest QR & Share */}
      <Drawer open={shareOpen} onOpenChange={setShareOpen}>
        <DrawerContent>
          <DrawerHeader>
            <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#71717A]">
              {t.table.inviteEyebrow(slug)}
            </span>
            <DrawerTitle>{t.table.inviteTitle}</DrawerTitle>
            <DrawerDescription>
              {t.table.inviteDesc}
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
                href={inviteSmsHref}
                onClick={handleSmsShareClick}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-[#F04E23] px-4 text-sm font-bold text-white shadow-sm active:scale-[0.98] transition-transform duration-150"
              >
                <MessageSquare className="h-4 w-4" aria-hidden="true" />
                {t.table.textTableBtn}
              </a>
              <button
                type="button"
                onClick={handleCopyLink}
                className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-full bg-[#FAF9F6] px-4 text-sm font-semibold text-[#18181B] border border-[#EBE8E2] active:scale-[0.98] transition-transform duration-150"
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                {t.common.copy}
              </button>
            </div>

            {state.receipt.hasImage && (
              <a
                href={`/api/receipts/${slug}/image`}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#FAF9F6] px-3 text-[13px] font-semibold text-[#71717A] ring-1 ring-black/[0.06] active:scale-[0.98] transition-transform duration-150"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                {t.table.viewReceiptPhoto}
              </a>
            )}
          </div>

          <DrawerFooter>
            <DrawerClose asChild>
              <button
                type="button"
                className="min-h-[48px] w-full rounded-full bg-[#111111] text-sm font-bold text-white active:scale-[0.98] transition-transform duration-150"
              >
                {t.common.done}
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
              {t.table.cheatDrawerEyebrow}
            </span>
            <DrawerTitle className="text-xl font-extrabold text-[#000000]">
              {t.table.cheatDrawerTitle}
            </DrawerTitle>
          </DrawerHeader>

          <div className="flex flex-col gap-4 px-5 py-5">
            {cardPayers.length === 0 ? (
              <p className="text-base font-semibold text-[#71717A]">
                {t.table.noCardSelectedYet}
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
                      {isMain ? t.table.mainCardSuffix : ""}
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
                {t.common.done}
              </button>
            </DrawerClose>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
      {/* Vaul Drawer: SMS Payment Nudge */}
      <SmsPaymentNudgeDrawer
        target={nudgeTarget}
        onOpenChange={(open) => {
          if (!open) setNudgeTarget(null);
        }}
        isUpgraded={isUpgraded}
        busy={
          Boolean(nudgeTarget) &&
          busyAction === `collections-${nudgeTarget?.dinerId}`
        }
        onRequestUpgrade={() => {
          openUpgradeDrawer(nudgeTarget);
        }}
        onSendReminder={(target, includeRoastTeaser) =>
          handleTriggerCollections(
            target.dinerId,
            target.firstName,
            target.owedCents,
            includeRoastTeaser
          )
        }
      />

      {/* Full-Screen 4-Step Studio: SmackShots (4:5 Free PNG) & RoastReels (9:16 Paid MP4) */}
      <TableReelSheet
        open={reelOpen}
        onOpenChange={setReelOpen}
        initialMode={reelInitialMode}
        initialStep={reelInitialStep}
        skipPhotoPromptInitially={reelSkipPhotoPrompt}
        slug={slug}
        restaurantName={state.receipt.restaurantName}
        tier={state.receipt.tier}
        explicitMode={state.receipt.explicitMode}
        banter={state.banter}
        creatorName={
          isHostView
            ? hostDiner?.firstName ?? t.table.hostFallback
            : activeDiner?.firstName ??
              hostDiner?.firstName ??
              t.table.hostFallback
        }
        dinersCount={state.diners.length}
        roastScript={state.receipt.roastScript}
        roastAudioUrl={state.receipt.roastAudioUrl}
        existingReelUrl={state.receipt.roastReelUrl}
        onRequestFullUpgrade={() => {
          setReelOpen(false);
          pendingNudgeAfterUpgradeRef.current = null;
          pendingReelAfterUpgradeRef.current = true;
          setUpgradeLockedToFull(true);
          setUpgradeOpen(true);
        }}
        onReelGenerated={async () => {
          await refreshState();
        }}
      />

      {/* Vaul Drawer: Two-Tier Table Roast Upgrade */}
      <TableUpgradeDrawer
        open={upgradeOpen}
        onOpenChange={(nextOpen) => {
          setUpgradeOpen(nextOpen);
          if (!nextOpen) {
            setUpgradeLockedToFull(false);
          }
        }}
        slug={slug}
        hostName={
          isHostView
            ? hostDiner?.firstName ?? t.table.hostFallback
            : activeDiner?.firstName ??
              hostDiner?.firstName ??
              t.table.hostFallback
        }
        upgradedByDinerId={isHostView ? null : (activeDiner?.id ?? null)}
        currentTier={state.receipt.tier}
        initialPersonaId={state.receipt.selectedPersona}
        initialRoastLocale={state.receipt.locale}
        initialExplicitMode={state.receipt.explicitMode}
        initialSmackLevel={state.receipt.smackLevel}
        lockedToFullUpgrade={upgradeLockedToFull}
        onUpgraded={async ({ tier }) => {
          markUpgraded();
          const pendingNudge = pendingNudgeAfterUpgradeRef.current;
          pendingNudgeAfterUpgradeRef.current = null;
          const pendingReel = pendingReelAfterUpgradeRef.current;
          pendingReelAfterUpgradeRef.current = false;
          setUpgradeLockedToFull(false);
          await refreshState();
          if (pendingReel) {
            setReelInitialMode("roastreel");
            setReelInitialStep("studio");
            setReelSkipPhotoPrompt(true);
            setReelOpen(true);
            void handleGenerateUpgradedRoast();
            return;
          }
          setTimeout(() => {
            const initialTarget =
              (tier === "audio_upgrade"
                ? document.getElementById("table-roast-audio-section")
                : null) ?? document.getElementById("table-chat-section");
            initialTarget?.scrollIntoView({
              behavior: "smooth",
              block: "center",
            });
          }, 120);
          await handleGenerateUpgradedRoast();
          if (tier === "audio_upgrade") {
            setTimeout(() => {
              const playTarget =
                document.getElementById("play-table-roast-btn") ??
                document.getElementById("table-roast-audio-section");
              playTarget?.scrollIntoView({
                behavior: "smooth",
                block: "center",
              });
            }, 80);
          }
          if (pendingNudge) {
            setNudgeTarget(pendingNudge);
          }
        }}
      />

      <SettingsMenuDrawer
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        userName={currentUser?.name}
        handles={handles}
        onOpenHandles={currentUser ? () => setHandlesOpen(true) : undefined}
        isAuthenticated={Boolean(currentUser)}
      />

      {currentUser && (
        <PaymentHandlesDrawer
          open={handlesOpen}
          onOpenChange={setHandlesOpen}
          initialHandles={handles}
          onSaved={setHandles}
        />
      )}
    </main>
  );
}
