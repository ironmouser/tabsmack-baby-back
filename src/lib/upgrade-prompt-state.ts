"use client";

import { useCallback, useEffect, useState } from "react";
import type { TableTier } from "@/lib/personas";

const STORAGE_KEY = "tabsmack:upgrade-prompt-state";
const CHANGE_EVENT = "tabsmack:upgrade-prompt-change";

export interface UpgradePromptStorageState {
  dismissedPrePayment: boolean;
  sawSummaryBanner: boolean;
  upgradedSlugs: Record<string, boolean>;
}

const DEFAULT_STORAGE_STATE: UpgradePromptStorageState = {
  dismissedPrePayment: false,
  sawSummaryBanner: false,
  upgradedSlugs: {},
};

function readStorageState(): UpgradePromptStorageState {
  if (typeof window === "undefined") return DEFAULT_STORAGE_STATE;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STORAGE_STATE;
    const parsed = JSON.parse(raw) as Partial<UpgradePromptStorageState>;
    return {
      dismissedPrePayment: Boolean(parsed.dismissedPrePayment),
      sawSummaryBanner: Boolean(parsed.sawSummaryBanner),
      upgradedSlugs:
        parsed.upgradedSlugs && typeof parsed.upgradedSlugs === "object"
          ? parsed.upgradedSlugs
          : {},
    };
  } catch {
    return DEFAULT_STORAGE_STATE;
  }
}

function writeStorageState(next: UpgradePromptStorageState) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // ignore sessionStorage failures (private mode / quota)
  }
}

/**
 * Tracks per-diner-session upgrade prompt visibility rules in sessionStorage:
 * - isUpgraded: true once receipt.tier !== "free" (or upgraded in this session)
 * - dismissedPrePayment: dismissing Summary or Tip Setup suppresses remaining pre-payment banners
 * - sawSummaryBanner: viewing/dismissing Summary suppresses Tip Setup in the same session
 * Post-Settlement and In-Chat placements remain allowed while !isUpgraded.
 */
export function useUpgradePromptState(slug: string, tier: TableTier) {
  const [hydrated, setHydrated] = useState(false);
  const [stored, setStored] = useState<UpgradePromptStorageState>(
    DEFAULT_STORAGE_STATE
  );

  useEffect(() => {
    setStored(readStorageState());
    setHydrated(true);

    const handleSync = () => {
      setStored(readStorageState());
    };
    window.addEventListener(CHANGE_EVENT, handleSync);
    window.addEventListener("storage", handleSync);
    return () => {
      window.removeEventListener(CHANGE_EVENT, handleSync);
      window.removeEventListener("storage", handleSync);
    };
  }, []);

  const isUpgraded =
    tier !== "free" || Boolean(slug && stored.upgradedSlugs[slug]);

  const dismissPrePayment = useCallback(() => {
    const current = readStorageState();
    const next: UpgradePromptStorageState = {
      ...current,
      dismissedPrePayment: true,
    };
    setStored(next);
    writeStorageState(next);
  }, []);

  const markSawSummaryBanner = useCallback(() => {
    const current = readStorageState();
    if (current.sawSummaryBanner) return;
    const next: UpgradePromptStorageState = {
      ...current,
      sawSummaryBanner: true,
    };
    setStored(next);
    writeStorageState(next);
  }, []);

  const markUpgraded = useCallback(
    (targetSlug = slug) => {
      if (!targetSlug) return;
      const current = readStorageState();
      const next: UpgradePromptStorageState = {
        ...current,
        upgradedSlugs: {
          ...current.upgradedSlugs,
          [targetSlug]: true,
        },
      };
      setStored(next);
      writeStorageState(next);
    },
    [slug]
  );

  const showSummaryBanner =
    hydrated && !isUpgraded && !stored.dismissedPrePayment;

  const showTipSetupBanner =
    hydrated &&
    !isUpgraded &&
    !stored.dismissedPrePayment &&
    !stored.sawSummaryBanner;

  const showPostSettlementCard = !isUpgraded;
  const showInChatUpgradeBar = !isUpgraded;

  return {
    hydrated,
    isUpgraded,
    dismissedPrePayment: stored.dismissedPrePayment,
    sawSummaryBanner: stored.sawSummaryBanner,
    showSummaryBanner,
    showTipSetupBanner,
    showPostSettlementCard,
    showInChatUpgradeBar,
    dismissPrePayment,
    markSawSummaryBanner,
    markUpgraded,
  };
}
