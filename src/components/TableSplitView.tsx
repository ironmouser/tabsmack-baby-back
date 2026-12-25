"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Image from "next/image";
import { QRCodeSVG } from "qrcode.react";
import { AnimatePresence, motion } from "motion/react";
import NumberFlow from "@number-flow/react";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  ExternalLink,
  MessageSquare,
  Copy,
  Maximize2,
  ArrowRight,
  Gavel,
  UserPlus,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Film,
  Lock,
  MessageSquareHeart,
  Play,
  Target,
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
import { StageBackdrop } from "@/components/StageBackdrop";
import { AmmoComposerSheet } from "@/components/AmmoComposerSheet";
import { BanterTheater } from "@/components/BanterTheater";
import {
  RoastAccordionFeed,
  type RoastAudioProgress,
} from "@/components/RoastAccordionFeed";
import type { HydratedRoast } from "@/lib/receipt-data";
import { useLocale } from "@/components/LocaleProvider";
import { analytics } from "@/lib/analytics";
import { MissingHandlesToast } from "@/components/MissingHandlesToast";
import {
  PaymentHandlesDrawer,
  type PaymentHandlesValue,
} from "@/components/PaymentHandlesDrawer";
import { PostSettlementCard } from "@/components/PostSettlementCard";
import { FeedbackDrawer } from "@/components/FeedbackDrawer";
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
import type { AppLocale } from "@/lib/i18n";
import type { HydratedReceiptState } from "@/lib/receipt-data";
import type { PaymentMethod } from "@/lib/split-math";

type TableTab = "claim" | "settle" | "roast" | "summary";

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

function sanitizeVenmoHandle(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/(?:www\.)?(?:account\.)?venmo\.com\/(?:u\/)?/i, "")
    .replace(/^(?:www\.)?(?:account\.)?venmo\.com\/(?:u\/)?/i, "")
    .split(/[/?#]/)[0]
    ?.replace(/^@+/, "")
    .trim();
  return cleaned && cleaned.length > 0 ? cleaned : null;
}

function sanitizeCashAppHandle(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/(?:www\.)?cash\.app\//i, "")
    .replace(/^(?:www\.)?cash\.app\//i, "")
    .split(/[/?#]/)[0]
    ?.replace(/^\$+|@+/g, "")
    .trim();
  return cleaned && cleaned.length > 0 ? cleaned : null;
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to legacy textarea selection below
    }
  }
  if (typeof document === "undefined") return false;
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const copied = document.execCommand("copy");
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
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
  const [lastSeenBanterId, setLastSeenBanterId] = useState<number>(() => {
    if (initialTab !== "roast") return 0;
    return initialState.banter.reduce((max, b) => (b.id > max ? b.id : max), 0);
  });
  const latestBanterId = state.banter.reduce(
    (max, b) => (b.id > max ? b.id : max),
    0
  );
  const unreadBanterCount =
    activeTab === "roast"
      ? 0
      : state.banter.filter((b) => b.id > lastSeenBanterId).length;
  useEffect(() => {
    if (activeTab === "roast" && latestBanterId > lastSeenBanterId) {
      setLastSeenBanterId(latestBanterId);
    }
  }, [activeTab, latestBanterId, lastSeenBanterId]);
  useEffect(() => {
    setAmmoOpen(false);
    setChatOpen(false);
  }, [activeTab]);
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
  const [focusedPaymentMethod, setFocusedPaymentMethod] = useState<Exclude<
    PaymentMethod,
    null
  > | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [ammoOpen, setAmmoOpen] = useState(false);
  const [ammoTargetDinerId, setAmmoTargetDinerId] = useState<number | null>(null);
  const [ammoCountOverride, setAmmoCountOverride] = useState<number | null>(null);
  const [playingRoastId, setPlayingRoastId] = useState<string | null>(null);
  const [audioProgress, setAudioProgress] = useState<RoastAudioProgress | null>(
    null
  );
  const [roastDurations, setRoastDurations] = useState<Record<string, number>>(
    {}
  );
  const [activeTargetRoast, setActiveTargetRoast] =
    useState<HydratedRoast | null>(
      () =>
        initialState.roasts.find((r) => r.status === "ready") ??
        initialState.roasts[0] ??
        null
    );
  const [reelTargetRoast, setReelTargetRoast] = useState<HydratedRoast | null>(
    null
  );
  const [reelInitialBanterId, setReelInitialBanterId] = useState<number | null>(
    null
  );
  const [selectedDroppedReelUrl, setSelectedDroppedReelUrl] = useState<
    string | null
  >(null);
  const reelsSectionRef = useRef<HTMLElement | null>(null);
  const [newReelTabVisible, setNewReelTabVisible] = useState<boolean>(
    () => (initialState.reels?.length ?? 0) > 0
  );
  const lastSeenReelIdRef = useRef<string | null>(
    initialState.reels?.[0]?.id ?? null
  );
  const isScrollingToReelsRef = useRef(false);
  const [dinerClientId] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    const key = `tabsmack_client_id_${initialState.receipt.slug}`;
    const existing = window.sessionStorage.getItem(key);
    if (existing) return existing;
    const generated =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `diner_${Math.random().toString(36).slice(2, 12)}`;
    window.sessionStorage.setItem(key, generated);
    return generated;
  });
  const ammoInputRef = useRef<HTMLInputElement | null>(null);
  const openAmmoOverlay = useCallback((targetDinerId: number | null = null) => {
    setAmmoTargetDinerId(targetDinerId);
    ammoInputRef.current?.focus({ preventScroll: true });
    setAmmoOpen(true);
  }, []);
  const roastAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (roastAudioRef.current) {
        roastAudioRef.current.pause();
        roastAudioRef.current.onended = null;
        roastAudioRef.current.onerror = null;
        roastAudioRef.current.src = "";
        roastAudioRef.current = null;
      }
    };
  }, []);

  // Phase 5 Join Group state
  const [joinFirstName, setJoinFirstName] = useState(
    initialState.diners[0]?.firstName ?? ""
  );
  const [joinPhone, setJoinPhone] = useState("");
  const [joinedGroup, setJoinedGroup] = useState(false);

  const [summaryFeedbackOpen, setSummaryFeedbackOpen] = useState(false);
  const [summaryFeedbackSubmitted, setSummaryFeedbackSubmitted] =
    useState(false);

  const slug = state.receipt.slug;

  useEffect(() => {
    try {
      const submittedFlag = window.sessionStorage.getItem(
        `tabsmack_summary_feedback_${slug}`
      );
      if (submittedFlag === "1") {
        setSummaryFeedbackSubmitted(true);
      }
    } catch {
      // ignore storage errors
    }
  }, [slug]);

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
    onOpenChat: () => {
      setActiveTab("roast");
      setChatOpen(true);
    },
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
      } else if (
        sseType === "ammo_added" &&
        next.receipt.ammoCount > prev.receipt.ammoCount
      ) {
        toast(t.ammo.ammoUpdatedToast);
      }

      setAmmoCountOverride(null);
      prevStateRef.current = next;
      setState(next);

      const newestReelId = next.reels?.[0]?.id ?? null;
      if (newestReelId && newestReelId !== lastSeenReelIdRef.current) {
        lastSeenReelIdRef.current = newestReelId;
        setNewReelTabVisible(true);
      }
    },
    [slug, isHostView, t.table, t.reels, t.ammo]
  );

  useEffect(() => {
    void refreshState();
  }, [uiLocale, refreshState]);

  const handledRedirectPiRef = useRef<string | null>(null);
  const autoResumedRoastIdsRef = useRef<Set<string>>(new Set());

  // Handle full-page Stripe redirects (Cash App Pay, Link, 3DS) returning with ?payment_intent=pi_...
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const paymentIntentId = url.searchParams.get("payment_intent");
    const redirectStatus = url.searchParams.get("redirect_status");
    if (
      !paymentIntentId ||
      handledRedirectPiRef.current === paymentIntentId
    ) {
      return;
    }
    handledRedirectPiRef.current = paymentIntentId;

    url.searchParams.delete("payment_intent");
    url.searchParams.delete("payment_intent_client_secret");
    url.searchParams.delete("redirect_status");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);

    if (redirectStatus === "failed") {
      toast.error(t.upgrade.redirectFailedToast);
      return;
    }

    setActiveTab("roast");
    void (async () => {
      setGeneratingRoast(true);
      try {
        const retryDelaysMs = [1500, 2000, 2500, 3000];
        let confirmRes: Response | null = null;
        let confirmData: {
          ok?: boolean;
          roastId?: string;
          roundNumber?: number;
          roastTier?: "text" | "audio";
          personaId?: string;
          locale?: AppLocale;
          explicitMode?: boolean;
          smackLevel?: number;
          paymentStatus?: string;
          message?: string;
          error?: string;
        } = {};

        for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
          confirmRes = await fetch("/api/stripe/confirm-intent", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ paymentIntentId }),
          });
          confirmData = (await confirmRes.json().catch(() => ({}))) as typeof confirmData;

          if (
            confirmRes.status === 402 &&
            confirmData.paymentStatus === "processing" &&
            attempt < retryDelaysMs.length
          ) {
            await new Promise((resolve) =>
              window.setTimeout(resolve, retryDelaysMs[attempt])
            );
            continue;
          }
          break;
        }

        if (confirmRes?.status === 402) {
          toast(t.upgrade.redirectProcessingToast);
          await refreshState();
          return;
        }

        if (confirmRes?.status === 409) {
          if (confirmData.message) {
            toast.info(confirmData.message);
          }
          await refreshState();
          return;
        }

        if (!confirmRes || !confirmRes.ok) {
          throw new Error(
            confirmData.error || t.table.toasts.generateRoastError
          );
        }

        if (confirmData.roastId) {
          autoResumedRoastIdsRef.current.add(confirmData.roastId);
        }
        markUpgraded();
        toast.success(t.upgrade.upgradedToast);
        await refreshState();

        const genRes = await fetch("/api/roast/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            slug,
            ...(confirmData.roastId ? { roastId: confirmData.roastId } : {}),
          }),
        });
        if (!genRes.ok) {
          const genErr = (await genRes.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(genErr.error || t.table.toasts.generateRoastError);
        }

        const roundNumber = confirmData.roundNumber ?? 1;
        const usedAmmo = (ammoCountOverride ?? state.receipt.ammoCount) > 0;
        const partySize = Math.max(1, state.diners.length);
        analytics.roastGenerated({
          persona: confirmData.personaId ?? state.receipt.selectedPersona,
          language: confirmData.locale ?? state.receipt.locale,
          smackLevel: confirmData.smackLevel ?? state.receipt.smackLevel,
          roundNumber,
          usedAmmo,
          partySize,
          is18Plus: confirmData.explicitMode ?? state.receipt.explicitMode,
        });

        await refreshState();
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : t.table.toasts.generateRoastError
        );
      } finally {
        setGeneratingRoast(false);
      }
    })();
  }, [
    slug,
    markUpgraded,
    refreshState,
    ammoCountOverride,
    state.diners.length,
    state.receipt.ammoCount,
    state.receipt.explicitMode,
    state.receipt.locale,
    state.receipt.selectedPersona,
    state.receipt.smackLevel,
    t.table.toasts.generateRoastError,
    t.upgrade.redirectFailedToast,
    t.upgrade.redirectProcessingToast,
    t.upgrade.upgradedToast,
  ]);

  // Auto-recover any round stuck in "generating" (e.g. after a mobile app switch/redirect or server restart)
  useEffect(() => {
    if (generatingRoast) return;
    const generatingRound = state.roasts.find(
      (r) =>
        r.status === "generating" && !autoResumedRoastIdsRef.current.has(r.id)
    );
    if (!generatingRound) return;

    const updatedMs = Date.parse(generatingRound.updated_at);
    const ageMs = Number.isFinite(updatedMs) ? Date.now() - updatedMs : 30_000;
    const STALE_THRESHOLD_MS = 15_000;

    const resumeRound = () => {
      if (autoResumedRoastIdsRef.current.has(generatingRound.id)) return;
      autoResumedRoastIdsRef.current.add(generatingRound.id);
      void (async () => {
        try {
          await fetch("/api/roast/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ slug, roastId: generatingRound.id }),
          });
          await refreshState();
        } catch {
          // If it fails, the server marks status = "failed" and exposes the Retry button
        }
      })();
    };

    if (ageMs >= STALE_THRESHOLD_MS) {
      resumeRound();
      return;
    }

    const timer = window.setTimeout(
      resumeRound,
      STALE_THRESHOLD_MS - Math.max(0, ageMs) + 500
    );
    return () => window.clearTimeout(timer);
  }, [state.roasts, generatingRoast, slug, refreshState]);

  useEffect(() => {
    if (activeTab !== "roast" || !newReelTabVisible) return;
    const target = reelsSectionRef.current;
    if (!target || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          isScrollingToReelsRef.current = false;
          setNewReelTabVisible(false);
        }
      },
      { threshold: 0.25 }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [activeTab, newReelTabVisible, state.reels.length]);

  const handleClickNewReelTab = useCallback(() => {
    isScrollingToReelsRef.current = true;
    const alreadyOnRoast = activeTab === "roast";
    if (!alreadyOnRoast) {
      setActiveTab("roast");
    }
    window.setTimeout(() => {
      reelsSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "end",
      });
      window.setTimeout(() => {
        if (isScrollingToReelsRef.current) {
          isScrollingToReelsRef.current = false;
          setNewReelTabVisible(false);
        }
      }, 750);
    }, alreadyOnRoast ? 20 : 120);
  }, [activeTab]);

  useEffect(() => {
    const es = new EventSource(`/api/receipts/${slug}/stream`);
    es.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data);
        if (parsed.type === "roast_duplicate_refunded") {
          if (
            !parsed.diner_client_id ||
            parsed.diner_client_id === dinerClientId
          ) {
            toast.info(
              parsed.message ||
                "Already unlocked by another diner: your charge was refunded."
            );
          }
          void refreshState(parsed.type);
        } else if (parsed.type && parsed.type !== "connected") {
          if (
            parsed.type === "settings_updated" &&
            !isHostView &&
            (parsed.splitMode === "even" || parsed.splitMode === "itemized")
          ) {
            toast.info(
              parsed.splitMode === "even"
                ? t.table.hostSwitchedEvenToast
                : t.table.hostSwitchedItemizedToast
            );
          }
          void refreshState(parsed.type);
        }
      } catch {
        // ignore keepalive/malformed
      }
    };
    return () => {
      es.close();
    };
  }, [
    slug,
    refreshState,
    dinerClientId,
    isHostView,
    t.table.hostSwitchedEvenToast,
    t.table.hostSwitchedItemizedToast,
  ]);

  const activeBreakdown = state.split.diners.find(
    (d) => d.dinerId === activeDinerId
  );
  const hostDiner = state.diners[0];

  const shareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/s/${slug}`
      : `/s/${slug}`;

  async function handleToggleSplitMode(nextMode: "itemized" | "even") {
    if (
      !isHostView ||
      nextMode === state.receipt.splitMode ||
      busyAction === "split-mode"
    ) {
      return;
    }
    const prevMode = state.receipt.splitMode;
    setBusyAction("split-mode");
    setState((prev) => ({
      ...prev,
      receipt: { ...prev.receipt, splitMode: nextMode },
    }));
    try {
      const res = await fetch(`/api/receipts/${slug}/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ splitMode: nextMode }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Could not update split mode");
      }
      await refreshState();
    } catch (err) {
      setState((prev) => ({
        ...prev,
        receipt: { ...prev.receipt, splitMode: prevMode },
      }));
      toast.error(
        err instanceof Error ? err.message : "Could not update split mode"
      );
    } finally {
      setBusyAction(null);
    }
  }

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
      const cleanVenmo = sanitizeVenmoHandle(handles.venmoHandle);
      if (cleanVenmo) {
        const note = encodeURIComponent(
          `TabSmack: ${state.receipt.restaurantName}`
        );
        const recipient = encodeURIComponent(cleanVenmo);
        const webUrl = `https://venmo.com/${recipient}?txn=pay&amount=${amountDecimal}&note=${note}`;
        const isMobile =
          typeof navigator !== "undefined" &&
          /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

        if (!isMobile) {
          const win = window.open(webUrl, "_blank", "noopener,noreferrer");
          if (!win) {
            window.location.href = webUrl;
          }
          return;
        }

        const deepLink = `venmo://paycharge?txn=pay&recipients=${recipient}&amount=${amountDecimal}&note=${note}`;
        const launchedAt = Date.now();
        window.location.href = deepLink;
        window.setTimeout(() => {
          if (
            document.visibilityState === "visible" &&
            Date.now() - launchedAt < 2500
          ) {
            window.location.href = webUrl;
          }
        }, 1200);
      } else {
        toast(t.table.toasts.missingVenmo);
      }
      return;
    }

    if (method === "cashapp") {
      const cleanCashTag = sanitizeCashAppHandle(handles.cashappHandle);
      if (cleanCashTag) {
        const tag = encodeURIComponent(cleanCashTag);
        const cashUrl = `https://cash.app/$${tag}/${amountDecimal}`;
        const win = window.open(cashUrl, "_blank", "noopener,noreferrer");
        if (!win) {
          window.location.href = cashUrl;
        }
      } else {
        toast(t.table.toasts.missingCashapp);
      }
      return;
    }

    const formatted = `$${amountDecimal}`;
    const copied = await copyTextWithFallback(formatted);
    if (copied) {
      toast.success(
        handles.zelleContact
          ? t.table.toasts.copiedZelleTo(formatted, handles.zelleContact)
          : t.table.toasts.copiedZelle(formatted)
      );
    } else {
      toast(
        handles.zelleContact
          ? `${formatted} · Zelle: ${handles.zelleContact}`
          : `Zelle: ${formatted}`
      );
    }
  }

  async function handleCopyZelleHandle() {
    const contact = state.hostPaymentHandles.zelleContact;
    if (!contact) {
      toast(t.table.hostHandleNotSet);
      return;
    }
    const copied = await copyTextWithFallback(contact);
    if (copied) {
      toast.success(t.table.toasts.copiedZelleHandle(contact));
    } else {
      toast(`Zelle: ${contact}`);
    }
  }

  useEffect(() => {
    setFocusedPaymentMethod(null);
  }, [activeTab, activeDinerId]);

  useEffect(() => {
    if (!focusedPaymentMethod) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFocusedPaymentMethod(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [focusedPaymentMethod]);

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
      analytics.groupOptIn(true, 1, Math.max(1, state.diners.length));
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

  async function handleGenerateUpgradedRoast(
    roastId?: string,
    analyticsOverrides?: {
      personaId?: string;
      locale?: AppLocale;
      smackLevel?: number;
      explicitMode?: boolean;
    }
  ) {
    setGeneratingRoast(true);
    const previousRoast = state.roasts[0] ?? null;
    const isRunback = state.roasts.length >= 1;
    const roundNumber = isRunback ? state.roasts.length + 1 : 1;
    const usedAmmo = (ammoCountOverride ?? state.receipt.ammoCount) > 0;
    const partySize = Math.max(1, state.diners.length);
    const effectivePersona =
      analyticsOverrides?.personaId ?? state.receipt.selectedPersona;
    const effectiveLocale =
      analyticsOverrides?.locale ?? state.receipt.locale;
    const effectiveSmackLevel =
      analyticsOverrides?.smackLevel ?? state.receipt.smackLevel;
    const effectiveExplicitMode =
      analyticsOverrides?.explicitMode ?? state.receipt.explicitMode;
    try {
      const res = await fetch("/api/roast/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          ...(roastId ? { roastId } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t.table.toasts.generateRoastError);
      }
      analytics.roastGenerated({
        persona: effectivePersona,
        language: effectiveLocale,
        smackLevel: effectiveSmackLevel,
        roundNumber,
        usedAmmo,
        partySize,
        is18Plus: effectiveExplicitMode,
      });
      if (isRunback) {
        analytics.roastRunback({
          roundNumber,
          persona: effectivePersona,
          changedPersona:
            previousRoast !== null &&
            previousRoast.persona_id !== effectivePersona,
          smackLevel: effectiveSmackLevel,
          usedAmmo,
          partySize,
          is18Plus: effectiveExplicitMode,
        });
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

  function handleTogglePlayRoast(roast: HydratedRoast) {
    const audioUrl = roast.audio_url;
    if (!audioUrl) return;

    // Shared playback controller: tapping Play on the active round pauses it;
    // tapping Play on a different round pauses the previous one first.
    if (playingRoastId === roast.id && roastAudioRef.current) {
      roastAudioRef.current.pause();
      setPlayingRoastId(null);
      setIsPlayingRoast(false);
      return;
    }

    if (roastAudioRef.current) {
      roastAudioRef.current.pause();
      roastAudioRef.current.onended = null;
      roastAudioRef.current.onerror = null;
      roastAudioRef.current.onloadedmetadata = null;
      roastAudioRef.current.ontimeupdate = null;
      roastAudioRef.current.src = "";
    }

    const audio = new Audio(audioUrl);
    roastAudioRef.current = audio;
    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setRoastDurations((prev) => ({
          ...prev,
          [roast.id]: audio.duration,
        }));
        setAudioProgress({
          roastId: roast.id,
          currentTime: audio.currentTime || 0,
          duration: audio.duration,
        });
      }
    };
    audio.ontimeupdate = () => {
      const dur =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : 0;
      if (dur > 0) {
        setRoastDurations((prev) =>
          prev[roast.id] === dur ? prev : { ...prev, [roast.id]: dur }
        );
      }
      setAudioProgress({
        roastId: roast.id,
        currentTime: audio.currentTime || 0,
        duration: dur,
      });
    };
    audio.onended = () => {
      setPlayingRoastId(null);
      setIsPlayingRoast(false);
      setAudioProgress(null);
    };
    audio.onerror = () => {
      setPlayingRoastId(null);
      setIsPlayingRoast(false);
      setAudioProgress(null);
      toast.error(t.table.toasts.playAudioError);
    };

    setAmmoOpen(false);
    setChatOpen(false);
    setPlayingRoastId(roast.id);
    setIsPlayingRoast(true);
    void audio.play().catch(() => {
      setPlayingRoastId(null);
      setIsPlayingRoast(false);
      toast.error(t.table.toasts.tapAgainAudio);
    });
  }

  async function handleShareRoastAudio(roast: HydratedRoast) {
    const audioUrl = roast.audio_url;
    if (!audioUrl) return;
    setSharingAudio(true);
    try {
      const res = await fetch(audioUrl);
      const blob = await res.blob();
      const file = new File(
        [blob],
        `tabsmack-${slug}-r${roast.round_number}.mp3`,
        { type: "audio/mpeg" }
      );
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `${state.receipt.restaurantName} Roast (Round ${roast.round_number})`,
          text: `${state.receipt.restaurantName} TabSmack Roast`,
          files: [file],
        });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `tabsmack-${slug}-r${roast.round_number}.mp3`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch {
      // user cancelled share
    } finally {
      setSharingAudio(false);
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
      if (roastAudioRef.current) {
        roastAudioRef.current.pause();
        roastAudioRef.current.onended = null;
        roastAudioRef.current.onerror = null;
        roastAudioRef.current.src = "";
      }
      const audio = new Audio(audioUrl);
      roastAudioRef.current = audio;
      audio.onended = () => setIsPlayingRoast(false);
      audio.onerror = () => {
        setIsPlayingRoast(false);
        toast.error(t.table.toasts.playAudioError);
      };
    }

    setAmmoOpen(false);
    setChatOpen(false);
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
        analytics.share({
          method: "native_share",
          contentType: "audio_clip",
          persona: state.receipt.selectedPersona,
          smackLevel: state.receipt.smackLevel,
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
      analytics.share({
        method: "copy_link",
        contentType: "audio_clip",
        persona: state.receipt.selectedPersona,
        smackLevel: state.receipt.smackLevel,
      });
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
      analytics.share({
        method: "sms",
        contentType: "bill_split",
        persona: state.receipt.selectedPersona,
        smackLevel: state.receipt.smackLevel,
      });
      window.location.href = inviteSmsHref;
      return;
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      analytics.share({
        method: "copy_link",
        contentType: "bill_split",
        persona: state.receipt.selectedPersona,
        smackLevel: state.receipt.smackLevel,
      });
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
      return;
    }
    analytics.share({
      method: "sms",
      contentType: "bill_split",
      persona: state.receipt.selectedPersona,
      smackLevel: state.receipt.smackLevel,
    });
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
  const hasUserClaimedOrSplitItem =
    state.receipt.splitMode === "even" ||
    state.items.some(
      (item) =>
        item.isSharedEvenly ||
        item.claimedByDinerIds.length > 1 ||
        (activeDinerId !== null && item.claimedByDinerIds.includes(activeDinerId))
    );

  return (
    <main className="relative flex min-h-dvh flex-col [overflow-x:clip]">
      <StageBackdrop
        variant={
          activeTab === "roast"
            ? "brick"
            : activeTab === "summary"
              ? "bokeh"
              : "mic"
        }
      />
      <div ref={headerRef} className="sticky top-0 z-30 shrink-0">
        <AppHeader
          title="TabSmack"
          subtitle={
            activeTab === "settle"
              ? t.table.breadcrumbSettle
              : activeTab === "roast"
                ? t.table.breadcrumbRoast
                : activeTab === "summary"
                  ? t.table.breadcrumbSummary
                  : state.receipt.restaurantName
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

      <div className="relative z-10 flex-1">
      <div className="mx-auto flex w-full max-w-md flex-col gap-3.5 pt-3">
        {/* Segmented Pill 4-Tab Phase Switcher */}
        <div className="px-4">
          <nav
            aria-label="Table phases"
            className="grid grid-cols-4 rounded-full bg-[color-mix(in_oklab,var(--color-white)_55%,transparent)] dark:bg-[oklab(15.0064%_.00668417_.00216696/0.55)] p-1 border border-black/[0.08] dark:border-white/[0.1]"
          >
            {(
              [
                { id: "claim", label: t.table.tabClaim },
                { id: "settle", label: t.table.tabSettle },
                { id: "roast", label: t.table.tabRoast },
                { id: "summary", label: t.table.tabSummary },
              ] as const
            ).map((tab) => {
              const isActive = activeTab === tab.id;
              const isRoast = tab.id === "roast";
              const hasBanter = state.banter.length > 0;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className="relative z-10 flex min-h-[38px] min-w-0 items-center justify-center rounded-full px-1 text-[12px] sm:text-[13px] font-semibold whitespace-nowrap transition-colors duration-150 active:scale-[0.98]"
                >
                  {isActive && (
                    <motion.span
                      layoutId="table-tab-pill"
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 32,
                      }}
                      className="absolute inset-0 -z-10 rounded-full bg-[#000000] dark:bg-[#FFFFFF] shadow-xs"
                    />
                  )}
                  <span
                    className={`inline-flex items-center gap-0.5 sm:gap-1 ${
                      isActive
                        ? "text-[#FFFFFF] dark:text-[#000000]"
                        : "text-[#71717A] dark:text-[#A1A1AA]"
                    }`}
                  >
                    <span>{tab.label}</span>
                    {isRoast && hasBanter && (
                      <span
                        className={`inline-flex items-center gap-0.5 text-[11px] sm:text-[12px] tabular-nums ${
                          unreadBanterCount > 0
                            ? "opacity-100"
                            : "opacity-75"
                        }`}
                      >
                        <span aria-hidden="true">🔥</span>
                        {unreadBanterCount > 0 && (
                          <span>{unreadBanterCount}</span>
                        )}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </nav>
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

      {/* ==================== TAB 1: CLAIM ==================== */}
      {activeTab === "claim" && (
        <>
          {/* Claim Your Items & Receipt Cards */}
          <section className="flex flex-col gap-3.5 px-4 pt-1 pb-4">
            <div className="flex items-baseline justify-between gap-2 px-0.5">
              <h2 className="section-title">
                {state.receipt.splitMode === "even"
                  ? t.table.billBreakdownTitle
                  : t.table.whosHereTitle}
              </h2>
              <span className="truncate text-[12px] font-medium text-[#71717A] dark:text-[#E4DFDB]/60">
                {t.table.receiptSuffix(state.receipt.restaurantName)}
              </span>
            </div>

            {/* Waiting Room Card (Primary Ammo Discovery while others are claiming) */}
            {state.receipt.status === "open" &&
              (state.split.unclaimedItemIds.length > 0 ||
                state.diners.some(
                  (d) =>
                    !state.items.some((i) =>
                      i.claimedByDinerIds.includes(d.id)
                    )
                )) && (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/65 dark:border-white/[0.14] bg-white/52 dark:bg-[#120D0C]/46 px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.78),0_10px_28px_-10px_rgba(24,24,27,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_10px_30px_-10px_rgba(0,0,0,0.45)]">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <Image
                      src="/images/tabsmack-ui-icons/light/roast-mic-light.png"
                      alt=""
                      width={64}
                      height={64}
                      className="h-10 w-10 shrink-0 object-contain dark:hidden"
                    />
                    <Image
                      src="/images/tabsmack-ui-icons/dark/roast-mic-dark.png"
                      alt=""
                      width={64}
                      height={64}
                      className="hidden h-10 w-10 shrink-0 object-contain dark:block"
                    />
                    <p className="text-[12.5px] font-medium leading-snug text-[#18181B] dark:text-[#E4DFDB]">
                      {t.ammo.waitingCardTitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openAmmoOverlay(null)}
                    className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-full bg-[#F04E23] hover:bg-[#E5392A] px-3.5 text-[12px] font-bold text-white transition-transform active:scale-[0.97]"
                  >
                    <span>{t.ammo.waitingCardCta}</span>
                    <Target className="h-3.5 w-3.5 shrink-0 text-white" aria-hidden="true" />
                  </button>
                </div>
              )}

            {/* Horizontal Diner Selector Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
              {state.diners.map((diner) => {
                const isSelected = diner.id === activeDinerId;
                return (
                  <button
                    key={diner.id}
                    type="button"
                    onClick={() => selectActiveDiner(diner.id)}
                    className={`flex min-h-[38px] shrink-0 items-center gap-2 rounded-full px-3 text-[13px] font-semibold transition-all duration-150 active:scale-[0.98] ${
                      isSelected
                        ? "bg-white/75 dark:bg-[#120D0C]/70 text-[#18181B] dark:text-[#E4DFDB] border border-[#f04e2399]"
                        : "bg-white/52 dark:bg-[#120D0C]/46 text-[#71717A] dark:text-[#E4DFDB]/75 border border-white/65 dark:border-white/[0.12]"
                    }`}
                  >
                    <span>{diner.firstName}</span>
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full text-[10.5px] font-bold ${
                        isSelected
                          ? "bg-[#18181B] text-white dark:bg-white/[0.14] dark:text-[#E4DFDB]"
                          : "bg-black/[0.06] text-[#18181B] dark:bg-white/[0.1] dark:text-[#E4DFDB]/80"
                      }`}
                    >
                      {getInitial(diner.firstName)}
                    </span>
                    {(isSelected || diner.paymentStatus === "paid") && (
                      <span
                        aria-hidden="true"
                        className={`h-2 w-2 rounded-full ${
                          diner.paymentStatus === "paid"
                            ? "bg-[#16A34A]"
                            : "bg-[#F04E23]"
                        }`}
                      />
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
                    className="min-h-[38px] w-32 rounded-full bg-white/60 dark:bg-white/[0.06] px-3 text-[13px] text-[#18181B] dark:text-[#E4DFDB] border border-black/[0.08] dark:border-white/[0.12] placeholder:text-[#71717A] focus:border-[#F04E23] focus:outline-none"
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
                  className="flex min-h-[38px] shrink-0 items-center rounded-full px-3.5 text-[13px] font-medium text-[#71717A] dark:text-[#E4DFDB]/80 border border-dashed border-black/20 dark:border-white/[0.2] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] active:scale-[0.98] transition-all"
                >
                  {t.table.addDinerBtn}
                </button>
              )}
            </div>

            {/* Claim your items Section Header + Host Split-Mode Toggle */}
            <div
              aria-hidden="true"
              className="mt-[10px] h-[4px] w-full bg-[#f0ece9] dark:bg-[#1f1a19]"
            />
            <div className="flex items-center justify-between gap-2 px-0.5 pt-1">
              <h2 className="section-title min-w-0 truncate">
                {t.table.claimItemsTitle}
              </h2>
              {isHostView ? (
                <div
                  role="group"
                  aria-label={t.scanner.splitModeLabel}
                  className="inline-flex shrink-0 items-center rounded-full border border-black/[0.08] dark:border-white/[0.12] bg-black/[0.08] dark:bg-white/[0.08] p-0.5"
                >
                  {(["itemized", "even"] as const).map((mode) => {
                    const isActive = state.receipt.splitMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        disabled={busyAction === "split-mode"}
                        onClick={() => void handleToggleSplitMode(mode)}
                        className={`min-h-[28px] rounded-full px-2.5 text-[11.5px] font-bold whitespace-nowrap transition-all active:scale-[0.97] disabled:opacity-60 ${
                          isActive
                            ? "bg-white text-[#18181B] shadow-xs"
                            : "text-[#71717A] dark:text-white/60 hover:text-[#18181B] dark:hover:text-white"
                        }`}
                      >
                        {mode === "itemized"
                          ? t.table.splitToggleItemized
                          : t.table.splitToggleEven}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <span className="shrink-0 font-mono text-[11px] font-bold uppercase tracking-wider text-black/55 dark:text-white/55">
                  {state.receipt.splitMode === "even"
                    ? t.table.splitStatusEven
                    : t.table.splitStatusItemized}
                </span>
              )}
            </div>

            {/* Unclaimed Alert Banner */}
            {state.receipt.splitMode === "itemized" &&
              state.split.unclaimedItemIds.length > 0 && (
                <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#FEF2F2]/65 dark:bg-[#23120F]/55 border border-[oklab(0.53_0.07_0.04/0.29)] px-3.5 py-2.5">
                  <span className="whitespace-nowrap text-[13px] font-semibold tabular-nums text-[#D92D20] dark:text-[#E4DFDB]">
                    {t.table.unclaimedCount(state.split.unclaimedItemIds.length)} ·{" "}
                    <NumberFlow
                      value={state.split.unclaimedFoodCents / 100}
                      format={CURRENCY_FORMAT}
                    />
                  </span>
                  <button
                    type="button"
                    disabled={busyAction === "interrogate"}
                    onClick={handleInterrogate}
                    className="min-h-[32px] shrink-0 rounded-full bg-[#F04E23] hover:bg-[#E5392A] px-3.5 text-[12px] font-bold text-white active:scale-[0.97] transition-all disabled:opacity-50"
                  >
                    {busyAction === "interrogate"
                      ? t.table.roastingBtn
                      : t.table.interrogateBtn}
                  </button>
                </div>
              )}

            {/* Even Split Summary Card */}
            {state.receipt.splitMode === "even" && (
              <div className="rounded-[20px] bg-white/52 dark:bg-[#120D0C]/46 border border-white/65 dark:border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.78),0_10px_28px_-10px_rgba(24,24,27,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_10px_30px_-10px_rgba(0,0,0,0.45)] p-4">
                <span className="block font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-black/55 dark:text-white/55">
                  {t.table.splitEvenActiveEyebrow}
                </span>

                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="font-mono text-2xl font-extrabold tabular-nums text-[#18181B] dark:text-[#FAF9F6]">
                    <NumberFlow
                      value={
                        (state.diners.length > 0
                          ? Math.round(
                              state.split.grandTotalCents / state.diners.length
                            )
                          : state.split.grandTotalCents) / 100
                      }
                      format={CURRENCY_FORMAT}
                    />
                  </span>
                  <span className="text-[13px] font-medium text-[#71717A] dark:text-white/60">
                    {t.table.perPersonSuffix}
                  </span>
                </div>

                <p className="mt-0.5 text-[12.5px] text-[#71717A] dark:text-white/65">
                  {t.table.dinersTaxTipIncluded(state.diners.length)}
                </p>

                <div className="mt-3.5 space-y-1.5 border-t border-dashed border-black/15 dark:border-white/[0.14] pt-3 text-[12.5px] text-[#71717A] dark:text-[#E4DFDB]/70">
                  <div className="flex justify-between tabular-nums">
                    <span>{t.scanner.subtotal}</span>
                    <NumberFlow
                      value={state.receipt.subtotalCents / 100}
                      format={CURRENCY_FORMAT}
                    />
                  </div>
                  <div className="flex justify-between tabular-nums">
                    <span>
                      {t.scanner.tax} &amp;{" "}
                      {state.receipt.hasAutoGratuity
                        ? t.table.extraTipShort
                        : t.scanner.tipLine(state.receipt.tipPercent)}
                    </span>
                    <NumberFlow
                      value={
                        (state.receipt.taxCents +
                          state.receipt.surchargeCents +
                          state.split.tipCents) /
                        100
                      }
                      format={CURRENCY_FORMAT}
                    />
                  </div>
                  <div className="flex justify-between pt-1 text-[14px] font-bold tabular-nums text-[#18181B] dark:text-[#FAF9F6]">
                    <span>{t.table.total}</span>
                    <NumberFlow
                      value={state.split.grandTotalCents / 100}
                      format={CURRENCY_FORMAT}
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setEvenItemsExpanded((v) => !v)}
                  aria-expanded={evenItemsExpanded}
                  className="mt-3.5 flex min-h-[38px] w-full items-center justify-between rounded-xl border border-black/[0.08] dark:border-white/[0.12] bg-black/[0.03] dark:bg-white/[0.04] px-3 text-[12.5px] font-semibold text-[#18181B] dark:text-[#E4DFDB] transition-colors hover:bg-black/[0.05] dark:hover:bg-white/[0.07]"
                >
                  <span>
                    {evenItemsExpanded
                      ? t.table.hideReceiptBreakdown
                      : t.table.showReceiptBreakdown(state.items.length)}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-[#71717A] dark:text-white/60 transition-transform duration-200 ${
                      evenItemsExpanded ? "rotate-180" : ""
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {evenItemsExpanded && (
                  <div className="mt-2.5 divide-y divide-dashed divide-black/15 dark:divide-white/[0.12] border-t border-dashed border-black/15 dark:border-white/[0.12] pt-2">
                    {state.items.map((item) => (
                      <div
                        key={`even-readonly-${item.id}`}
                        className="flex items-center justify-between gap-2 py-2 text-[13px]"
                      >
                        <span className="min-w-0 truncate text-[#18181B] dark:text-[#E4DFDB]">
                          {item.name}
                        </span>
                        <span className="shrink-0 font-mono font-semibold tabular-nums text-[#71717A] dark:text-white/75">
                          <NumberFlow
                            value={item.priceCents / 100}
                            format={CURRENCY_FORMAT}
                          />
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Receipt Item List Card (Itemized Mode Only) */}
            {state.receipt.splitMode !== "even" && (
              <div className="receipt-paper-surface overflow-hidden rounded-none">
                <div className="receipt-serrated-top bg-transparent" />
                <div className="border-x border-black/[0.08] dark:border-white/[0.08] px-4 py-1">
                  <div className="flex flex-col divide-y divide-dashed divide-black/15 dark:divide-white/[0.14]">
                  {state.items.map((item) => {
                    const claimers = item.claimedByDinerIds
                      .map((id) => state.diners.find((d) => d.id === id))
                      .filter((d): d is NonNullable<typeof d> => Boolean(d));

                    return (
                      <div
                        key={item.id}
                        className={`py-3.5 transition-colors duration-200 ${
                          item.isSharedEvenly
                            ? "bg-[#f0ece920] dark:bg-[#1B110F] -mx-4 px-4"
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
                            <span className="text-[15px] font-semibold leading-[1.35] text-[#18181B] dark:text-[#E4DFDB]">
                              {item.name}
                            </span>
                          </button>
                          <span className="shrink-0 text-[15px] font-bold tabular-nums text-[#18181B] dark:text-[#E4DFDB]">
                            <NumberFlow
                              value={item.priceCents / 100}
                              format={CURRENCY_FORMAT}
                            />
                          </span>
                        </div>

                        {/* Bottom Action Pills: + Claim & Table Split */}
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={state.receipt.splitMode === "even"}
                            onClick={() => handleToggleClaim(item.id)}
                            className="flex min-h-[30px] flex-wrap items-center gap-1.5 text-left active:scale-[0.98] transition-transform"
                          >
                            {claimers.length === 0 && !item.isSharedEvenly ? (
                              <span className="inline-flex min-h-[30px] items-center rounded-full bg-[#F04E23]/12 border border-[oklab(0.53_0.07_0.04/0.29)] px-3 text-[12px] font-semibold text-[#F04E23]">
                                + {t.table.tapToClaim}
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
                                        ? "bg-[#111111] text-white dark:bg-[#E4DFDB] dark:text-[#000000]"
                                        : "bg-black/[0.08] text-[#18181B] dark:bg-white/[0.12] dark:text-[#E4DFDB]"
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
                            className={`inline-flex min-h-[30px] shrink-0 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold border transition-colors active:scale-[0.98] ${
                              item.isSharedEvenly
                                ? "bg-[#F04E23]/15 text-[#F04E23] border-[#F04E23]/30"
                                : "bg-black/[0.04] dark:bg-white/[0.06] text-[#71717A] dark:text-[#E4DFDB]/80 border-[#EBE8E2] dark:border-white/[0.1]"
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
                </div>
                <div className="receipt-serrated-bottom bg-transparent" />
              </div>
            )}

            {/* Receipt Totals Footer Card */}
            <div className="space-y-1.5 rounded-2xl bg-white/52 dark:bg-[#120D0C]/46 border border-white/65 dark:border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.78),0_10px_28px_-10px_rgba(24,24,27,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_10px_30px_-10px_rgba(0,0,0,0.45)] px-4 py-3.5 text-[13px] text-[#71717A] dark:text-[#E4DFDB]/65">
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
              <Separator className="my-2 bg-black/[0.06] dark:bg-white/[0.06]" />
              <div className="flex justify-between text-[15.5px] font-bold tabular-nums text-[#18181B] dark:text-[#E4DFDB]">
                <span>{t.table.total}</span>
                <NumberFlow
                  value={state.split.grandTotalCents / 100}
                  format={CURRENCY_FORMAT}
                />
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
          {hasUserClaimedOrSplitItem && (
            <div className={`sticky bottom-0 z-20 border-t border-black/[0.06] dark:border-white/[0.08] bg-white/85 dark:bg-[#0E0A0A]/82 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] ${ammoOpen ? "hidden" : ""}`}>
              <button
                type="button"
                onClick={() => setActiveTab("settle")}
                className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-[#111111] text-white dark:bg-[#F04E23] dark:text-white px-5 text-[14px] font-bold active:scale-[0.98] transition-transform duration-150"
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
          )}
        </>
      )}

      {/* ==================== TAB 2: SETTLE UP (PHASE 4) ==================== */}
      {activeTab === "settle" && (
        <>
          {/* Section 1: Host At-Table Tools (Cheat Sheet & Cash Handoffs) */}
          {isHostView && (
          <section className="flex flex-col gap-3.5 px-4">
            <div className="px-0.5">
              <h2 className="section-title">{t.table.hostToolsTitle}</h2>
              <p className="mt-0.5 text-[13px] text-[#71717A] dark:text-[#E4DFDB]/60">
                {t.table.hostToolsSub}
              </p>
            </div>
            <div className="overflow-hidden rounded-[20px] bg-white/52 dark:bg-[#120D0C]/46 border border-white/65 dark:border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.78),0_10px_28px_-10px_rgba(24,24,27,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_10px_30px_-10px_rgba(0,0,0,0.45)] p-4 flex flex-col gap-4">

                {/* Host Cash Confirmations ("Got Cash ✓") */}
                {pendingCashDiners.length > 0 && (
                  <div className="border-t border-black/[0.06] dark:border-white/[0.06] pt-3">
                  <span className="block text-[11px] font-bold uppercase tracking-[0.08em] text-[#16A34A]">
                    {t.table.cashHandoffsLabel}
                  </span>
                  <div className="mt-2 flex flex-col divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                    {pendingCashDiners.map((diner) => (
                      <div
                        key={diner.dinerId}
                        className="flex items-center justify-between gap-3 py-2.5"
                      >
                        <div>
                          <p className="text-[14px] font-semibold text-[#18181B] dark:text-[#E4DFDB]">
                            {diner.firstName}
                          </p>
                          <p className="text-[13px] tabular-nums text-[#71717A] dark:text-[#E4DFDB]/60">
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
                          className="flex min-h-[36px] items-center gap-1 rounded-full bg-[#16A34A] px-3.5 text-[12px] font-bold text-white active:scale-[0.98] transition-transform duration-150"
                        >
                          <span>{t.table.gotCashBtn}</span>
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                        </button>
                      </div>
                    ))}
                  </div>
                  </div>
                )}

                {/* SERVER CHEAT SHEET */}
                <div className="border-t border-black/[0.06] dark:border-white/[0.06] pt-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <Image
                        src="/images/tabsmack-ui-icons/light/credit-card-light.png"
                        alt=""
                        width={64}
                        height={64}
                        className="h-14 w-auto shrink-0 object-contain dark:hidden"
                      />
                      <Image
                        src="/images/tabsmack-ui-icons/dark/credit-card-dark.png"
                        alt=""
                        width={64}
                        height={64}
                        className="hidden h-14 w-auto shrink-0 object-contain dark:block"
                      />
                      <div className="min-w-0 flex-1">
                        <h3 className="text-[15.5px] font-bold tracking-tight text-[#18181B] dark:text-[#E4DFDB]">
                          {t.table.serverCheatTitle}
                        </h3>
                        <p className="mt-0.5 text-[12.5px] leading-snug text-[#71717A] dark:text-[#E4DFDB]/60">
                          {cheatSheetExpanded
                            ? t.table.serverCheatExpandedSub
                            : t.table.serverCheatCollapsedSub}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {cheatSheetExpanded && (
                        <button
                          type="button"
                          onClick={() => setCheatSheetOpen(true)}
                          className="flex min-h-[32px] items-center gap-1 text-[12px] font-semibold text-[#F04E23] active:scale-[0.98] transition-transform"
                        >
                          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.table.fullViewBtn}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setCheatSheetExpanded((v) => !v)}
                        aria-expanded={cheatSheetExpanded}
                        className="flex min-h-[32px] items-center gap-1 rounded-full bg-black/[0.05] dark:bg-[#1a2b33] px-3 text-[12px] font-semibold text-[#18181B] dark:text-[#E4DFDB] active:scale-[0.98] transition-transform duration-150"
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
                    <div className="mt-3 flex flex-col divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                      {cardPayers.length === 0 ? (
                        <p className="py-2 text-[13px] text-[#71717A] dark:text-[#E4DFDB]/60">
                          {t.table.noCardAtTableHint}
                        </p>
                      ) : (
                        cardPayers.map((diner) => {
                          const isMain = diner.dinerId === hostDiner?.id;
                          const amount = isMain
                            ? state.split.mainUserCardRemainderCents
                            : diner.cardAtTableCents;
                          return (
                            <div
                              key={diner.dinerId}
                              className="flex items-start justify-between py-2.5"
                            >
                              <div>
                                <p className="text-[14px] font-semibold text-[#18181B] dark:text-[#E4DFDB]">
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
                              <span className="text-[14px] font-bold tabular-nums text-[#18181B] dark:text-[#E4DFDB]">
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

                    <p className="mt-3 border-t border-black/[0.06] dark:border-white/[0.06] pt-2.5 text-[12px] text-[#71717A] dark:text-[#E4DFDB]/55">
                      {t.table.cardsCoverHint}
                    </p>

                    {state.split.cardLimitWarning && (
                      <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#F04E23]/12 px-3 py-2 text-[13px] font-medium text-[#F04E23]">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>
                          {t.table.cardLimitWarn(state.split.cardPayerCount)}
                        </span>
                      </div>
                    )}
                  </>
                )}
                </div>
            </div>
          </section>
          )}

          {/* Section 2: Individual Settlement Zone */}
          <section className="flex flex-col gap-3.5 px-4">
            <div className="flex items-baseline justify-between gap-2 px-0.5">
              <h2 className="section-title">
                {t.table.payHostTitle(hostDiner?.firstName ?? t.table.hostFallback)}
              </h2>
              {activeBreakdown && (
                <span className="text-[15.5px] font-bold tabular-nums text-[#18181B] dark:text-[#E4DFDB]">
                  <NumberFlow
                    value={activeAmountCents / 100}
                    format={CURRENCY_FORMAT}
                  />
                </span>
              )}
            </div>

            {/* Active Diner Selector for Settlement (Host Only) */}
            {isHostView && (
              <div className="flex flex-col gap-1.5">
                <span className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[#71717A] dark:text-[#E4DFDB]/55">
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
                        className={`flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 text-[13px] font-semibold transition-all duration-150 active:scale-[0.98] ${
                          isSelected
                            ? "bg-[#18181B] text-white dark:bg-white/[0.12] dark:text-[#E4DFDB]"
                            : "bg-transparent text-[#71717A] dark:text-[#E4DFDB]/65 border border-black/10 dark:border-white/[0.1]"
                        }`}
                      >
                        <span>{diner.firstName}</span>
                        {(isSelected || diner.paymentStatus === "paid") && (
                          <span
                            aria-hidden="true"
                            className={`h-2 w-2 rounded-full ${
                              diner.paymentStatus === "paid"
                                ? "bg-[#16A34A]"
                                : "bg-[#E4DFDB]/75"
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* SETTLE UP WITH HOST */}
            {activeBreakdown && (
              <div className="flex flex-col gap-2">
                <p className="text-[13px] text-[#71717A] dark:text-[#E4DFDB]/60">
                  {t.table.chooseSettlingSub(activeBreakdown.firstName)}
                </p>

                {state.receipt.hasAutoGratuity && (
                  <div className="flex items-center justify-between rounded-xl bg-black/[0.03] dark:bg-white/[0.05] px-3.5 py-2.5 text-[12px]">
                    <div className="flex items-center gap-1.5 font-semibold text-[#18181B] dark:text-[#E4DFDB]">
                      <Lock className="h-3.5 w-3.5 text-[#71717A] dark:text-[#E4DFDB]/60" aria-hidden="true" />
                      <span>
                        {t.scanner.autoGratLine(state.split.autoGratuityPercent)}
                      </span>
                    </div>
                    <span className="font-bold tabular-nums text-[#18181B] dark:text-[#E4DFDB]">
                      <NumberFlow
                        value={activeBreakdown.autoGratuityCents / 100}
                        format={CURRENCY_FORMAT}
                      />
                    </span>
                  </div>
                )}

                {(() => {
                  const paymentOptions = [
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
                  ] as const;

                  const focusedOption = focusedPaymentMethod
                    ? paymentOptions.find((o) => o.id === focusedPaymentMethod) ??
                      null
                    : null;
                  const tipPresets = state.receipt.hasAutoGratuity
                    ? [0, 2, 5, 10]
                    : [0, 15, 18, 20, 25];

                  return (
                    <>
                      <div className="overflow-hidden rounded-[20px] bg-white/52 dark:bg-[#120D0C]/46 border border-white/65 dark:border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.78),0_10px_28px_-10px_rgba(24,24,27,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_10px_30px_-10px_rgba(0,0,0,0.45)] px-4 py-1">
                        <div className="flex flex-col divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                          {paymentOptions.map((option) => {
                            const isSelected =
                              activeBreakdown.paymentMethod === option.id;
                            const isDisabled =
                              option.missingHandle ||
                              busyAction === `pay-${option.id}`;

                            return (
                              <div
                                key={option.id}
                                className={`transition-all duration-150 ${
                                  option.missingHandle
                                    ? "opacity-45"
                                    : isSelected
                                      ? "bg-black/[0.03] dark:bg-white/[0.04] -mx-4 px-4"
                                      : ""
                                }`}
                              >
                                <button
                                  type="button"
                                  disabled={isDisabled}
                                  onClick={() => {
                                    setFocusedPaymentMethod(option.id);
                                    if (!isSelected) {
                                      void handleSelectPayment(option.id);
                                    }
                                  }}
                                  className={`flex min-h-[52px] w-full items-center justify-between gap-3 py-3 text-left transition-colors ${
                                    option.missingHandle
                                      ? "cursor-not-allowed"
                                      : "hover:bg-[#FAF9F6]/60 dark:hover:bg-white/[0.03] active:scale-[0.99]"
                                  }`}
                                >
                                  <div className="flex min-w-0 items-center gap-3">
                                    <span
                                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[14px] font-extrabold ${option.badgeClass} ${
                                        option.missingHandle ? "grayscale" : ""
                                      }`}
                                    >
                                      {option.badge}
                                    </span>
                                    <div className="min-w-0">
                                      <p className="truncate text-[14.5px] font-semibold text-[#18181B] dark:text-[#E4DFDB]">
                                        {option.label}
                                        {option.showAmountInTitle && (
                                          <span className="ml-1 font-medium tabular-nums text-[#71717A] dark:text-[#E4DFDB]/60">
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
                                        <p className="truncate text-[12px] text-[#71717A] dark:text-[#E4DFDB]/60">
                                          {option.sub}
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  {isSelected ? (
                                    <Badge className="gap-1 rounded-full bg-[#16A34A] px-2.5 py-0.5 text-[11px] font-bold text-white hover:bg-[#16A34A]">
                                      <Check className="h-3 w-3 stroke-[3]" />
                                      {t.table.selectedBadge}
                                    </Badge>
                                  ) : (
                                    <div className="flex shrink-0 items-center gap-1.5 text-[14.5px] font-semibold tabular-nums text-[#18181B] dark:text-[#E4DFDB]">
                                      <NumberFlow
                                        value={option.amountCents / 100}
                                        format={CURRENCY_FORMAT}
                                      />
                                      <ChevronRight
                                        className="h-4 w-4 text-[#71717A] dark:text-[#E4DFDB]/45"
                                        aria-hidden="true"
                                      />
                                    </div>
                                  )}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <AnimatePresence>
                        {focusedOption && (
                          <motion.div
                            key="payment-focus-overlay"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.18 }}
                            onClick={() => setFocusedPaymentMethod(null)}
                            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
                            role="dialog"
                            aria-modal="true"
                            aria-label={focusedOption.label}
                          >
                            <motion.div
                              initial={{ opacity: 0, scale: 0.94, y: 12 }}
                              animate={{ opacity: 1, scale: 1, y: 0 }}
                              exit={{ opacity: 0, scale: 0.95, y: 8 }}
                              transition={{
                                type: "spring",
                                stiffness: 380,
                                damping: 30,
                              }}
                              onClick={(e) => e.stopPropagation()}
                              className="w-full max-w-md rounded-[24px] border border-[#EBE8E2] bg-white p-5 shadow-2xl dark:border-white/[0.1] dark:bg-[#18181B]"
                            >
                              <div className="flex items-center justify-between gap-3">
                                <div className="flex min-w-0 items-center gap-3">
                                  <span
                                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[15px] font-extrabold ${focusedOption.badgeClass}`}
                                  >
                                    {focusedOption.badge}
                                  </span>
                                  <div className="min-w-0">
                                    <p className="truncate text-[16px] font-bold text-[#18181B] dark:text-[#E4DFDB]">
                                      {focusedOption.label}
                                      {focusedOption.showAmountInTitle && (
                                        <span className="ml-1.5 font-medium tabular-nums text-[#71717A] dark:text-[#E4DFDB]/60">
                                          (
                                          <NumberFlow
                                            value={focusedOption.amountCents / 100}
                                            format={CURRENCY_FORMAT}
                                          />
                                          )
                                        </span>
                                      )}
                                    </p>
                                    {focusedOption.sub && (
                                      <p className="truncate text-[12.5px] text-[#71717A] dark:text-[#E4DFDB]/60">
                                        {focusedOption.sub}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                <Badge className="shrink-0 gap-1 rounded-full bg-[#16A34A] px-2.5 py-0.5 text-[11px] font-bold text-white hover:bg-[#16A34A]">
                                  <Check className="h-3 w-3 stroke-[3]" />
                                  {t.table.selectedBadge}
                                </Badge>
                              </div>

                              <div className="mt-4 border-t border-black/[0.06] pt-3.5 dark:border-white/[0.08]">
                                {state.receipt.hasAutoGratuity && (
                                  <div className="mb-2.5 flex items-center justify-between text-[12px] text-[#71717A] dark:text-[#E4DFDB]/60">
                                    <span className="inline-flex items-center gap-1">
                                      <Lock className="h-3 w-3" aria-hidden="true" />
                                      {t.scanner.autoGratLine(
                                        state.split.autoGratuityPercent
                                      )}
                                    </span>
                                    <span className="font-semibold tabular-nums text-[#18181B] dark:text-[#E4DFDB]">
                                      <NumberFlow
                                        value={
                                          activeBreakdown.autoGratuityCents / 100
                                        }
                                        format={CURRENCY_FORMAT}
                                      />
                                    </span>
                                  </div>
                                )}

                                <div className="flex items-center justify-between text-[12.5px]">
                                  <span className="font-semibold text-[#18181B] dark:text-[#E4DFDB]">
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
                                      <span className="text-[11px] font-medium text-[#71717A] dark:text-[#E4DFDB]/55">
                                        {t.table.hostDefault}
                                      </span>
                                    ))}
                                </div>

                                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                  {tipPresets.map((pct) => {
                                    const activePct =
                                      activeBreakdown.effectiveTipPercent === pct;
                                    return (
                                      <button
                                        key={pct}
                                        type="button"
                                        disabled={busyAction === "update-tip"}
                                        onClick={() => handleUpdateDinerTip(pct)}
                                        className={`min-h-[36px] rounded-full px-3 text-[12px] font-semibold tabular-nums transition-colors active:scale-[0.98] ${
                                          activePct
                                            ? "bg-[#F04E23] text-white"
                                            : "bg-black/[0.04] dark:bg-white/[0.07] text-[#18181B] dark:text-[#E4DFDB]"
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
                                      onChange={(e) =>
                                        setCustomTipInput(e.target.value)
                                      }
                                      className="h-[36px] w-14 rounded-lg bg-black/[0.04] dark:bg-white/[0.07] px-2 text-center text-[12px] tabular-nums text-[#18181B] dark:text-[#E4DFDB] placeholder:text-[#71717A] focus:ring-2 focus:ring-[#F04E23] focus:outline-none"
                                    />
                                    {customTipInput.trim() !== "" && (
                                      <button
                                        type="submit"
                                        disabled={busyAction === "update-tip"}
                                        className="h-[36px] rounded-lg bg-[#18181B] dark:bg-[#E4DFDB] px-2.5 text-[12px] font-semibold text-white dark:text-black"
                                      >
                                        {t.table.setBtn}
                                      </button>
                                    )}
                                  </form>
                                </div>

                                {(focusedOption.id === "venmo" ||
                                  focusedOption.id === "cashapp" ||
                                  focusedOption.id === "zelle") && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleLaunchPaymentApp(
                                        focusedOption.id,
                                        focusedOption.amountCents
                                      )
                                    }
                                    className="mt-4 flex min-h-[46px] w-full items-center justify-center gap-1.5 rounded-full bg-[#111111] dark:bg-[#E4DFDB] px-4 text-[13.5px] font-bold text-white dark:text-[#000000] active:scale-[0.98] transition-transform duration-150"
                                  >
                                    <span>
                                      {focusedOption.id === "zelle"
                                        ? t.common.copy
                                        : t.table.openAppBtn(focusedOption.label)}
                                      {" ("}
                                      <NumberFlow
                                        value={focusedOption.amountCents / 100}
                                        format={CURRENCY_FORMAT}
                                      />
                                      {")"}
                                    </span>
                                    <ArrowRight
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                  </button>
                                )}

                                {focusedOption.id === "zelle" && (
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyZelleHandle()}
                                    className="mt-2.5 flex min-h-[46px] w-full items-center justify-center gap-1.5 rounded-full bg-[#111111] dark:bg-[#E4DFDB] px-4 text-[13.5px] font-bold text-white dark:text-[#000000] active:scale-[0.98] transition-transform duration-150"
                                  >
                                    <span>{t.table.copyZelleHandleBtn}</span>
                                    <Copy
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                  </button>
                                )}

                                {activeDiner && (
                                  <button
                                    type="button"
                                    disabled={
                                      busyAction === `mark-paid-${activeDiner.id}`
                                    }
                                    onClick={() => {
                                      setFocusedPaymentMethod(null);
                                      if (activeDiner.paymentStatus !== "paid") {
                                        void handleMarkPaid(
                                          activeDiner.id,
                                          activeDiner.firstName,
                                          focusedOption.id
                                        );
                                      }
                                    }}
                                    className={`flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full px-3 text-[13px] font-bold transition-transform duration-150 active:scale-[0.98] ${
                                      focusedOption.id === "cash" ||
                                      focusedOption.id === "card"
                                        ? "mt-4"
                                        : "mt-2.5"
                                    } ${
                                      activeDiner.paymentStatus === "paid"
                                        ? "bg-[#16A34A] text-white"
                                        : focusedOption.id === "cash" ||
                                            focusedOption.id === "card"
                                          ? "bg-[#18181B] dark:bg-[#E4DFDB] text-white dark:text-[#000000]"
                                          : "bg-black/[0.05] dark:bg-white/[0.08] text-[#18181B] dark:text-[#E4DFDB]"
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
                            </motion.div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </>
                  );
                })()}
            </div>
          )}
          </section>

          {/* Roast Upgrade Banner below payments section */}
          {!isUpgraded && activeDiner?.paymentStatus === "paid" && (
            <section className="px-4 pb-4">
              <PostSettlementUpgradeCard
                onUpgrade={() => openUpgradeDrawer(null)}
              />
            </section>
          )}

          {/* Section 3: Post-Settlement Contextual Affiliate Card */}
          {state.receipt.tier === "free" && (
              <section className="flex flex-col gap-3.5 px-4 pb-4">
                <div className="flex items-baseline justify-between gap-2 px-0.5">
                  <h2 className="section-title">{t.table.tonightsPerkTitle}</h2>
                  <span className="text-[12px] font-medium text-[#71717A] dark:text-[#E4DFDB]/55">
                    {t.common.sponsored}
                  </span>
                </div>
                <PostSettlementCard
                  receiptId={state.receipt.id}
                  offer={state.offer}
                />
              </section>
          )}

          {/* Sticky Bottom CTA routing to Roast tab */}
          {activeDiner?.paymentStatus === "paid" && (
            <div className={`sticky bottom-0 z-20 border-t border-black/[0.06] dark:border-white/[0.08] bg-white/85 dark:bg-[#0E0A0A]/82 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] ${ammoOpen ? "hidden" : ""}`}>
              <button
                type="button"
                onClick={() => setActiveTab("roast")}
                className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-[#111111] text-white dark:bg-[#F04E23] dark:text-white px-5 text-[14px] font-bold active:scale-[0.98] transition-transform duration-150"
              >
                <span>{t.table.proceedRoastBtn}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </>
      )}

      {/* ==================== TAB 3: ROAST ==================== */}
      {activeTab === "roast" && (
        <>
          <div className="flex items-baseline justify-between gap-2 px-4 mb-2">
            <h2 className="section-title">{t.table.verdictSectionTitle}</h2>
            {(() => {
              const roastCount =
                state.roasts.length > 0
                  ? state.roasts.length
                  : state.banter.filter((b) => b.type !== "clap_back").length;
              return roastCount > 0 ? (
                <span className="shrink-0 font-mono text-[12px] font-bold text-[#FF4D1C]">
                  {t.table.roastCountLabel(roastCount)}
                </span>
              ) : null;
            })()}
          </div>

          {/* Top Action Row: Dual Action Pills (+ Add Ammo & + Run It Back · $0.99+) */}
          <div className="mb-3 flex flex-col gap-2 px-4">
            <div className="flex items-center gap-2">
              <motion.button
                type="button"
                initial={{ opacity: 0, x: -24 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ type: "spring", stiffness: 420, damping: 30 }}
                onClick={() => openAmmoOverlay(null)}
                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-full bg-[#F04E23] hover:bg-[#E5392A] px-3.5 text-[12.5px] font-bold leading-none text-white whitespace-nowrap transition-transform active:scale-[0.97]"
              >
                <span>{t.ammo.addAmmoCompact}</span>
              </motion.button>

              {state.roasts.length >= 1 && (
                <motion.button
                  type="button"
                  initial={{ opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ type: "spring", stiffness: 420, damping: 30 }}
                  onClick={() => openUpgradeDrawer(null)}
                  className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-full border border-[#18181B]/20 dark:border-white/20 bg-white/55 dark:bg-white/[0.05] hover:bg-white/75 dark:hover:bg-white/[0.08] px-3.5 text-[12.5px] font-bold leading-none text-[#18181B] dark:text-[#FAF9F6] whitespace-nowrap transition-transform active:scale-[0.97]"
                >
                  <span>
                    {state.freeEncoreTextCredits > 0
                      ? t.banter.runItBackFreePill
                      : t.banter.runItBackPill}
                  </span>
                </motion.button>
              )}
            </div>

            {(ammoCountOverride ?? state.receipt.ammoCount) > 0 && (
              <div className="flex items-center">
                <span className="inline-flex min-h-[26px] shrink-0 items-center rounded-full bg-[#F04E23]/12 dark:bg-[#F04E23]/20 px-2.5 text-[11px] font-bold leading-none text-[#F04E23] tabular-nums">
                  {t.ammo.loadedBadge(ammoCountOverride ?? state.receipt.ammoCount)}
                </span>
              </div>
            )}
          </div>

          {state.roasts.length >= 1 && (
            <div className="mb-3">
              <RoastAccordionFeed
                roasts={state.roasts}
                banter={state.banter}
                activeDiner={activeDiner}
                playingRoastId={playingRoastId}
                audioProgress={audioProgress}
                roastDurations={roastDurations}
                sharingAudio={sharingAudio}
                onTogglePlayRoast={handleTogglePlayRoast}
                onShareRoastAudio={(roast) => {
                  void handleShareRoastAudio(roast);
                }}
                onOpenReelForRoast={(roast) => {
                  setReelTargetRoast(roast);
                  setReelInitialBanterId(null);
                  setReelInitialMode(
                    roast.tier === "audio" ? "roastreel" : "smackshot"
                  );
                  setReelInitialStep("camera");
                  setReelSkipPhotoPrompt(false);
                  setReelOpen(true);
                }}
                onOpenReelForBanterEvent={(roast, event) => {
                  setReelTargetRoast(roast);
                  setReelInitialBanterId(event.id);
                  setReelInitialMode("smackshot");
                  setReelInitialStep("camera");
                  setReelSkipPhotoPrompt(false);
                  setReelOpen(true);
                }}
                onRetryRoast={(roast) => {
                  void handleGenerateUpgradedRoast(roast.id);
                }}
                onActiveRoastChange={setActiveTargetRoast}
              />
            </div>
          )}

          <BanterTheater
            standalone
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
            onOpenAmmo={() => openAmmoOverlay(null)}
            onOpenReelBuilder={() => {
              setSelectedDroppedReelUrl(null);
              setReelInitialMode("smackshot");
              setReelInitialStep("camera");
              setReelSkipPhotoPrompt(false);
              setReelOpen(true);
            }}
            onPromptSelectDiner={() => setWhoAreYouOpen(true)}
            dockHidden={ammoOpen}
            chatOpen={chatOpen}
            onChatOpenChange={setChatOpen}
            roundNumber={Math.max(1, state.roasts.length)}
            partySize={Math.max(1, state.diners.length)}
            smackLevel={state.receipt.smackLevel}
            targetRoastId={activeTargetRoast?.id ?? state.roasts[0]?.id ?? null}
            roastsPresent={state.roasts.length >= 1}
            targetRoast={activeTargetRoast}
            roasts={state.roasts}
            onOpenEncore={() => openUpgradeDrawer(null)}
            onRefreshState={async () => {
              await refreshState();
            }}
          />

          {/* Dropped Roast Reels List (Banter Tab Only) */}
          {state.reels.length > 0 ? (
            <section
              ref={reelsSectionRef}
              id="table-banter-reels"
              className="mt-4 px-4"
            >
              <div className="flex items-baseline justify-between gap-2 px-0.5 mb-2.5">
                <h2 className="section-title">{t.table.rollTheTapeTitle}</h2>
                <span className="shrink-0 font-mono text-[12px] font-bold text-[#FF4D1C]">
                  {t.table.reelCountLabel(state.reels.length)}
                </span>
              </div>
              <div className="rounded-[20px] bg-[#120D0C]/58 p-4 text-[#FAF9F6] shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_8px_28px_rgba(0,0,0,0.28)] ring-1 ring-white/[0.14]">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#F04E23]/20 text-[#F04E23]">
                      <Film className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="font-mono text-[12px] font-bold uppercase tracking-wider text-white/85">
                      {t.reels.banterReelsHeading}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDroppedReelUrl(null);
                      setReelInitialMode("roastreel");
                      setReelInitialStep("camera");
                      setReelSkipPhotoPrompt(false);
                      setReelOpen(true);
                    }}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-full bg-white/10 px-3 text-[11.5px] font-bold text-white hover:bg-white/15 active:scale-95 transition-transform"
                  >
                    <span>+ {t.reels.stickyCta}</span>
                  </button>
                </div>

                <div className="mt-3 flex flex-col gap-2.5">
                  {state.reels.map((reel, idx) => (
                    <div
                      key={reel.id}
                      className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.06] px-3.5 py-3 ring-1 ring-white/10"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[12px] font-bold text-white">
                            {reel.createdBy}
                          </span>
                          {idx === 0 && (
                            <span className="rounded-full bg-[#F04E23] px-1.5 py-0.5 text-[9px] font-black uppercase leading-none tracking-wider text-white">
                              {t.reels.newBadge}
                            </span>
                          )}
                        </div>
                        {reel.quoteText && (
                          <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-white/70">
                            &ldquo;{reel.quoteText}&rdquo;
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDroppedReelUrl(reel.videoUrl);
                          setReelInitialMode("roastreel");
                          setReelInitialStep("handoff");
                          setReelSkipPhotoPrompt(true);
                          setReelOpen(true);
                        }}
                        className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full bg-[#F04E23] px-3.5 text-[12px] font-bold text-white shadow-xs active:scale-[0.97] transition-transform"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        <span>{t.reels.grabBtn}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          ) : (
            <div className="mt-3 px-4">
              <TableReelStickyPrompt
                banter={state.banter}
                roastReelUrl={null}
                roastReelCreatedBy={null}
                onOpenCapture={() => {
                  setSelectedDroppedReelUrl(null);
                  setReelInitialMode("smackshot");
                  setReelInitialStep("camera");
                  setReelSkipPhotoPrompt(false);
                  setReelOpen(true);
                }}
                onOpenGrabReel={() => {}}
              />
            </div>
          )}
        </>
      )}

      {/* ==================== TAB 3: SUMMARY & RETENTION (PHASE 5) ==================== */}
      {activeTab === "summary" && (
        <>
          {/* Section 1: Primary Balance Summary */}
          <section className="flex flex-col gap-3.5 px-4">
            <div className="flex items-baseline justify-between gap-2 px-0.5">
              <h2 className="section-title">
                {isHostView
                  ? t.table.tableBalancesTitle
                  : t.table.yourTabSummaryTitle}
              </h2>
              <span className="shrink-0 font-mono text-[12px] font-bold text-[#FF4D1C]">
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
                <div className="border-t border-black/[0.06] dark:border-white/[0.06] pt-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display-heading text-[18px] text-[#18181B] dark:text-[#E4DFDB]">
                        {t.table.unpaidDinersHeading}
                      </h3>
                      <p className="mt-0.5 text-[12.5px] text-[#71717A] dark:text-[#E4DFDB]/60">
                        {t.table.unpaidDinersSub}
                      </p>
                    </div>
                    <Gavel className="h-5 w-5 shrink-0 text-[#F04E23]" aria-hidden="true" />
                  </div>

                {unpaidDiners.length === 0 ? (
                  <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#16A34A]/12 px-3.5 py-3 text-[13px] font-semibold text-[#16A34A]">
                    <Check className="h-4 w-4 stroke-[3]" />
                    <span>{t.table.everyoneSettled}</span>
                  </div>
                ) : (
                  <div className="mt-3 overflow-hidden rounded-[20px] bg-white/52 dark:bg-[#120D0C]/46 border border-white/65 dark:border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.78),0_10px_28px_-10px_rgba(24,24,27,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_10px_30px_-10px_rgba(0,0,0,0.45)] px-4 py-1">
                    <div className="flex flex-col divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                      {unpaidDiners.map((diner) => (
                        <div
                          key={diner.dinerId}
                          className="flex min-h-[52px] items-center justify-between gap-3 py-3"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              aria-hidden="true"
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-black/[0.04] dark:bg-white/[0.05] text-[13px] font-bold text-[#71717A] dark:text-[#E4DFDB]/75"
                            >
                              {diner.firstName.charAt(0).toUpperCase()}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="truncate text-[14.5px] font-semibold text-[#18181B] dark:text-[#E4DFDB]">
                                  {diner.firstName}
                                </p>
                                <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-[#71717A] dark:text-[#E4DFDB]/55">
                                  · {t.table.paymentStatuses[diner.paymentStatus]}
                                </span>
                              </div>
                              <p className="text-[12px] tabular-nums text-[#71717A] dark:text-[#E4DFDB]/60">
                                {t.table.owesPrefix}{" "}
                                <NumberFlow
                                  value={diner.totalWithTipCents / 100}
                                  format={CURRENCY_FORMAT}
                                />
                              </p>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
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
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[#16A34A] px-3 text-[12px] font-bold text-white active:scale-[0.98] transition-transform duration-150 disabled:opacity-60"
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
                              className="inline-flex min-h-[36px] items-center gap-1 text-[12.5px] font-bold text-[#F04E23] hover:opacity-80 active:scale-[0.98] transition-all disabled:opacity-60"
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
                      ))}
                    </div>
                  </div>
                )}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="border-t border-black/[0.06] dark:border-white/[0.06] pt-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-[15.5px] font-bold text-[#18181B] dark:text-[#E4DFDB]">
                        {t.table.yourShareHeading}
                      </h3>
                      <p className="mt-0.5 text-[12.5px] text-[#71717A] dark:text-[#E4DFDB]/60">
                        {t.table.liveProgressSub(state.diners.length)}
                      </p>
                    </div>
                  {activeDiner && (
                    <span
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${
                        activeDiner.paymentStatus === "paid"
                          ? "bg-[#16A34A]/15 text-[#16A34A]"
                          : "bg-black/[0.05] dark:bg-white/[0.08] text-[#71717A] dark:text-[#E4DFDB]/70"
                      }`}
                    >
                      {t.table.paymentStatuses[activeDiner.paymentStatus]}
                    </span>
                  )}
                </div>

                {activeBreakdown && (
                  <div className="mt-3 flex items-center justify-between rounded-xl bg-black/[0.03] dark:bg-white/[0.05] px-4 py-3">
                    <div>
                      <p className="text-[14px] font-bold text-[#18181B] dark:text-[#E4DFDB]">
                        {activeBreakdown.firstName}
                      </p>
                      <p className="text-[12px] text-[#71717A] dark:text-[#E4DFDB]/60">
                        {activeBreakdown.paymentMethod
                          ? t.table.methodPrefix(
                              t.table.paymentMethods[activeBreakdown.paymentMethod]
                            )
                          : t.table.noMethodYet}
                      </p>
                    </div>
                    <span className="text-[16px] font-extrabold tabular-nums text-[#18181B] dark:text-[#E4DFDB]">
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
                    className="mt-3 flex min-h-[46px] w-full items-center justify-center gap-1.5 rounded-full bg-[#F04E23] px-4 text-[13.5px] font-bold text-white active:scale-[0.98] transition-transform duration-150"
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
                  <div className="border-t border-black/[0.06] dark:border-white/[0.06] pt-3">
                    <h3 className="text-[14px] font-bold text-[#18181B] dark:text-[#E4DFDB]">
                      {t.table.waitingOnOthers.heading}
                    </h3>
                    <p className="mt-0.5 text-[12px] text-[#71717A] dark:text-[#E4DFDB]/60">
                      {t.table.waitingOnOthers.sub}
                    </p>
                    {otherUnpaidDiners.length === 0 ? (
                      <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-[#16A34A]/12 px-3 py-2.5 text-[12.5px] font-semibold text-[#16A34A]">
                        <Check className="h-4 w-4 stroke-[3]" />
                        <span>{t.table.waitingOnOthers.allPaid}</span>
                      </div>
                    ) : (
                      <div className="mt-2.5 overflow-hidden rounded-[20px] bg-white/52 dark:bg-[#120D0C]/46 border border-white/65 dark:border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.78),0_10px_28px_-10px_rgba(24,24,27,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_10px_30px_-10px_rgba(0,0,0,0.45)] px-4 py-1">
                        <div className="flex flex-col divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                          {otherUnpaidDiners.map((diner) => (
                            <div
                              key={diner.dinerId}
                              className="flex min-h-[52px] items-center justify-between gap-3 py-3"
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <span
                                  aria-hidden="true"
                                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-black/[0.04] dark:bg-white/[0.05] text-[13px] font-bold text-[#71717A] dark:text-[#E4DFDB]/75"
                                >
                                  {diner.firstName.charAt(0).toUpperCase()}
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate text-[14.5px] font-semibold text-[#18181B] dark:text-[#E4DFDB]">
                                    {diner.firstName}
                                  </p>
                                  <p className="text-[12px] text-[#71717A] dark:text-[#E4DFDB]/60">
                                    {t.table.paymentStatuses[diner.paymentStatus]}
                                  </p>
                                </div>
                              </div>
                              <span className="shrink-0 text-[14.5px] font-semibold tabular-nums text-[#18181B] dark:text-[#E4DFDB]">
                                <NumberFlow
                                  value={diner.totalWithTipCents / 100}
                                  format={CURRENCY_FORMAT}
                                />
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Section 2: 1-Field "Join Group" Diner Opt-In */}
          <section className="flex flex-col gap-3.5 px-4">
            <div className="flex items-center justify-between gap-3 px-0.5">
              <div className="min-w-0 flex-1">
                <h2 className="section-title">{t.table.saveFutureTitle}</h2>
                <p className="mt-0.5 text-[13px] text-[#71717A] dark:text-[#E4DFDB]/60">
                  {t.table.saveFutureSub}
                </p>
              </div>
              <Image
                src="/images/tabsmack-ui-icons/light/clinking-glasses-light.png"
                alt=""
                width={64}
                height={64}
                className="h-12 w-auto shrink-0 object-contain dark:hidden"
              />
              <Image
                src="/images/tabsmack-ui-icons/dark/clinking-glasses-dark.png"
                alt=""
                width={64}
                height={64}
                className="hidden h-12 w-auto shrink-0 object-contain dark:block"
              />
            </div>
            <div className="overflow-hidden rounded-[20px] bg-white/52 dark:bg-[#120D0C]/46 border border-dashed border-black/20 dark:border-white/20 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.78),0_10px_28px_-10px_rgba(24,24,27,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_10px_30px_-10px_rgba(0,0,0,0.45)]">
              <div className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-[#F04E23]" aria-hidden="true" />
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#71717A] dark:text-[#E4DFDB]/60">
                  {t.table.oneTapOptInLabel}
                </span>
              </div>

            {joinedGroup ? (
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#16A34A]/12 px-3.5 py-3 text-[13px] font-semibold text-[#16A34A]">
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
                    className="min-h-[44px] rounded-xl bg-black/[0.04] dark:bg-white/[0.06] px-3 text-sm text-[#18181B] dark:text-[#E4DFDB] placeholder:text-[#71717A] focus:ring-2 focus:ring-[#F04E23] focus:outline-none"
                  />
                  <input
                    type="tel"
                    required
                    maxLength={24}
                    placeholder={t.table.mobilePlaceholder}
                    value={joinPhone}
                    onChange={(e) => setJoinPhone(e.target.value)}
                    className="min-h-[44px] rounded-xl bg-black/[0.04] dark:bg-white/[0.06] px-3 text-sm text-[#18181B] dark:text-[#E4DFDB] placeholder:text-[#71717A] focus:ring-2 focus:ring-[#F04E23] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={
                    busyAction === "join-group" ||
                    !joinFirstName.trim() ||
                    !joinPhone.trim()
                  }
                  className="min-h-[46px] w-full rounded-full bg-[#111111] dark:bg-[#E4DFDB] text-[13px] font-bold text-white dark:text-[#000000] disabled:opacity-50 active:scale-[0.98] transition-transform duration-150"
                >
                  {busyAction === "join-group"
                    ? t.common.saving
                    : t.table.joinGroupBtn}
                </button>
              </form>
            )}
            </div>
          </section>

          {/* Section 3: Post-Settlement Contextual Affiliate Card on Summary Tab */}
          {state.receipt.tier === "free" && (
              <section className="flex flex-col gap-3.5 px-4">
                <div className="flex items-baseline justify-between gap-2 px-0.5">
                  <h2 className="section-title">{t.table.tonightsPerkTitle}</h2>
                  <span className="text-[12px] font-medium text-[#71717A] dark:text-[#E4DFDB]/55">
                    {t.common.sponsored}
                  </span>
                </div>
                <PostSettlementCard
                  receiptId={state.receipt.id}
                  offer={state.offer}
                />
              </section>
          )}

          {/* Section 4: Subtle Summary Screen Feedback CTA */}
          <section className="px-4">
            {summaryFeedbackSubmitted ? (
              <div className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-[#16A34A]/10 px-4 py-2.5 text-[13px] font-semibold text-[#16A34A] border border-[#16A34A]/20">
                <Check className="h-4 w-4 stroke-[2.75]" aria-hidden="true" />
                <span>{t.feedback.summarySubmittedBadge}</span>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/52 dark:bg-[#120D0C]/46 px-4 py-3 border border-white/65 dark:border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.78),0_10px_28px_-10px_rgba(24,24,27,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_10px_30px_-10px_rgba(0,0,0,0.45)]">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F04E23]/12 text-[#F04E23]">
                    <MessageSquareHeart
                      className="h-4 w-4"
                      aria-hidden="true"
                    />
                  </span>
                  <span className="truncate text-[13px] font-semibold text-[#18181B] dark:text-[#E4DFDB]">
                    {t.feedback.summaryCtaPrompt}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSummaryFeedbackOpen(true)}
                  className="shrink-0 rounded-full bg-black/[0.05] dark:bg-white/[0.08] px-3.5 py-2 text-[12px] font-bold text-[#18181B] dark:text-[#E4DFDB] hover:bg-black/[0.08] dark:hover:bg-white/[0.14] active:scale-[0.98] transition-all"
                >
                  {t.feedback.summaryCtaBtn}
                </button>
              </div>
            )}
          </section>
        </>
      )}

      {/* Bottom Settlement Summary */}
      <footer className="relative z-10 border-t border-dashed border-black/15 dark:border-white/[0.14] bg-white/85 dark:bg-[#0E0A0A]/82 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] text-center font-mono text-[12px] font-bold uppercase tracking-wider tabular-nums text-[#18181B] dark:text-[#E4DFDB]">
        {t.table.footerSettled(settledCount, state.diners.length)} &middot;{" "}
        <NumberFlow
          value={state.split.grandTotalCents / 100}
          format={CURRENCY_FORMAT}
        />{" "}
        {t.table.footerTotalSuffix}
      </footer>
      <AmmoComposerSheet
        open={ammoOpen}
        onOpenChange={setAmmoOpen}
        inputRef={ammoInputRef}
        sessionId={state.receipt.id}
        diners={state.diners}
        activeDinerId={activeDinerId}
        initialTargetDinerId={ammoTargetDinerId}
        roundNumber={Math.max(1, state.roasts.length)}
        onAmmoAdded={(newCount) => {
          setAmmoCountOverride(newCount);
        }}
      />
      </div>
      </div>

      {/* Sticky Side "NEW" Reel Tab (appears for everyone when a reel is dropped; auto-hides after scroll) */}
      <AnimatePresence>
        {newReelTabVisible && state.reels.length > 0 && !reelOpen && (
          <motion.button
            type="button"
            initial={{ x: 64, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 64, opacity: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            onClick={handleClickNewReelTab}
            aria-label={t.reels.newReelSideTabAria}
            className="fixed right-0 top-[56%] z-40 flex -translate-y-1/2 flex-col items-center gap-1 rounded-l-2xl border border-r-0 border-white/15 bg-[#fef102e0] px-2.5 py-2.5 text-white shadow-[0_8px_24px_rgba(0,0,0,0.3)] active:scale-95 transition-transform"
          >
            <span className="rounded-full bg-[#F04E23] px-1.5 py-0.5 text-[9px] font-black uppercase leading-none tracking-wider text-white">
              {t.reels.newBadge}
            </span>
            <Film className="h-4 w-4 text-[#F04E23]" aria-hidden="true" />
          </motion.button>
        )}
      </AnimatePresence>

      {/* Vaul Drawer: + Guest QR & Share */}
      <Drawer open={shareOpen} onOpenChange={setShareOpen}>
        <DrawerContent>
          <DrawerHeader>
            <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#71717A] dark:text-[#E4DFDB]/60">
              {t.table.inviteEyebrow(slug)}
            </span>
            <DrawerTitle className="dark:text-[#E4DFDB]">{t.table.inviteTitle}</DrawerTitle>
            <DrawerDescription className="dark:text-[#E4DFDB]/65">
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
                className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-full bg-[#FAF9F6] dark:bg-white/[0.08] px-4 text-sm font-semibold text-[#18181B] dark:text-[#E4DFDB] border border-[#EBE8E2] dark:border-white/[0.1] active:scale-[0.98] transition-transform duration-150"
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
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#FAF9F6] dark:bg-white/[0.06] px-3 text-[13px] font-semibold text-[#71717A] dark:text-[#E4DFDB]/75 ring-1 ring-black/[0.06] dark:ring-white/[0.08] active:scale-[0.98] transition-transform duration-150"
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
                className="min-h-[48px] w-full rounded-full bg-[#111111] dark:bg-[#E4DFDB] text-sm font-bold text-white dark:text-[#000000] active:scale-[0.98] transition-transform duration-150"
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
          className="bg-[#FFFFFF] dark:bg-[#110c0b] text-[#000000] dark:text-[#E4DFDB] ring-black/15 dark:ring-white/10"
          handleClassName="bg-black/25 dark:bg-white/25"
        >
          <DrawerHeader className="border-b-2 border-[#000000] dark:border-white/[0.15] pb-4">
            <span className="text-[13px] font-bold uppercase tracking-[0.1em] text-[#000000] dark:text-[#E4DFDB]/70">
              {t.table.cheatDrawerEyebrow}
            </span>
            <DrawerTitle className="text-xl font-extrabold text-[#000000] dark:text-[#E4DFDB]">
              {t.table.cheatDrawerTitle}
            </DrawerTitle>
          </DrawerHeader>

          <div className="flex flex-col gap-4 px-5 py-5">
            {cardPayers.length === 0 ? (
              <p className="text-base font-semibold text-[#71717A] dark:text-[#E4DFDB]/60">
                {t.table.noCardSelectedYet}
              </p>
            ) : (
              cardPayers.map((diner) => {
                const isMain = diner.dinerId === hostDiner?.id;
                const amount = isMain
                  ? state.split.mainUserCardRemainderCents
                  : diner.cardAtTableCents;
                return (
                  <div
                    key={diner.dinerId}
                    className="flex items-baseline justify-between border-b border-dashed border-black/30 dark:border-white/20 pb-3 text-[24px] font-extrabold tracking-tight tabular-nums text-[#000000] dark:text-[#E4DFDB]"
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
                className="min-h-[54px] w-full rounded-full bg-[#000000] dark:bg-[#E4DFDB] text-lg font-bold text-[#FFFFFF] dark:text-[#000000] active:scale-[0.98] transition-transform duration-150"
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
        onOpenChange={(nextOpen) => {
          setReelOpen(nextOpen);
          if (!nextOpen) {
            setReelTargetRoast(null);
            setReelInitialBanterId(null);
          }
        }}
        initialMode={reelInitialMode}
        initialStep={reelInitialStep}
        skipPhotoPromptInitially={reelSkipPhotoPrompt}
        roasts={state.roasts}
        initialRoastId={reelTargetRoast?.id ?? null}
        initialBanterId={reelInitialBanterId}
        slug={slug}
        restaurantName={state.receipt.restaurantName}
        tier={
          reelTargetRoast
            ? reelTargetRoast.tier === "audio"
              ? "audio_upgrade"
              : "text_upgrade"
            : state.receipt.tier
        }
        explicitMode={
          reelTargetRoast
            ? reelTargetRoast.explicit_mode
            : state.receipt.explicitMode
        }
        banter={state.banter}
        creatorName={
          isHostView
            ? hostDiner?.firstName ?? t.table.hostFallback
            : activeDiner?.firstName ??
              hostDiner?.firstName ??
              t.table.hostFallback
        }
        dinersCount={state.diners.length}
        roastScript={reelTargetRoast?.script ?? state.receipt.roastScript}
        roastAudioUrl={reelTargetRoast?.audio_url ?? state.receipt.roastAudioUrl}
        existingReelUrl={selectedDroppedReelUrl ?? state.receipt.roastReelUrl}
        persona={reelTargetRoast?.persona_id ?? state.receipt.selectedPersona}
        smackLevel={
          reelTargetRoast?.smack_level ?? state.receipt.smackLevel
        }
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
        partySize={Math.max(1, state.diners.length)}
        roundNumber={Math.max(1, state.roasts.length)}
        usedAmmo={(ammoCountOverride ?? state.receipt.ammoCount) > 0}
        isRunback={state.roasts.length >= 1}
        freeEncoreTextCredits={state.freeEncoreTextCredits}
        playedPersonaIds={Array.from(
          new Set(state.roasts.map((r) => r.persona_id))
        )}
        dinerClientId={dinerClientId}
        returnUrlPath={`/s/${encodeURIComponent(slug)}?tab=roast${
          !isHostView &&
          typeof window !== "undefined" &&
          new URLSearchParams(window.location.search).get("diner") === "1"
            ? "&diner=1"
            : ""
        }`}
        onUpgraded={async ({
          tier,
          personaId: upgradedPersonaId,
          locale: upgradedLocale,
          explicitMode: upgradedExplicitMode,
          smackLevel: upgradedSmackLevel,
          roastId: upgradedRoastId,
        }) => {
          if (upgradedRoastId) {
            autoResumedRoastIdsRef.current.add(upgradedRoastId);
          }
          const analyticsOverrides = {
            personaId: upgradedPersonaId,
            locale: upgradedLocale,
            smackLevel: upgradedSmackLevel,
            explicitMode: upgradedExplicitMode,
          };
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
            void handleGenerateUpgradedRoast(
              upgradedRoastId,
              analyticsOverrides
            );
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
          await handleGenerateUpgradedRoast(
            upgradedRoastId,
            analyticsOverrides
          );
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
        tableId={slug}
      />

      <FeedbackDrawer
        open={summaryFeedbackOpen}
        onOpenChange={setSummaryFeedbackOpen}
        source="summary_screen"
        tableId={slug}
        onSubmitted={() => {
          setSummaryFeedbackSubmitted(true);
          try {
            window.sessionStorage.setItem(
              `tabsmack_summary_feedback_${slug}`,
              "1"
            );
          } catch {
            // ignore storage errors
          }
        }}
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
