"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, type PanInfo } from "motion/react";
import { Flame, MessageCircle } from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";
import type { HydratedBanterEvent } from "@/lib/receipt-data";

const MIN_DURATION_MS = 4000;
const MAX_DURATION_MS = 8000;
const MS_PER_WORD = 280;
const RESUME_MIN_MS = 1500;
const COALESCED_DURATION_MS = 4000;
const BURST_WINDOW_MS = 2000;
const UNSUPPRESS_FLUSH_DELAY_MS = 500;

export function calculateRoastToastDurationMs(content: string): number {
  const wordCount = content.trim().split(/\s+/).filter(Boolean).length;
  return Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, wordCount * MS_PER_WORD));
}

export type ActiveRoastToast =
  | {
      kind: "single";
      key: string;
      event: HydratedBanterEvent;
      durationMs: number;
    }
  | {
      kind: "coalesced";
      key: string;
      count: number;
      durationMs: number;
    };

interface UseRoastPopUpQueueOptions {
  chatOpen: boolean;
  suppressed: boolean;
  onOpenChat: () => void;
}

export function useRoastPopUpQueue({
  chatOpen,
  suppressed,
  onOpenChat,
}: UseRoastPopUpQueueOptions) {
  const [activeToast, setActiveToast] = useState<ActiveRoastToast | null>(null);
  const [queuedCount, setQueuedCount] = useState(0);

  const activeToastRef = useRef<ActiveRoastToast | null>(null);
  const queuedCountRef = useRef(0);
  const suppressedQueueRef = useRef<HydratedBanterEvent[]>([]);
  const burstTimestampsRef = useRef<number[]>([]);

  const timerRef = useRef<number | null>(null);
  const flushTimerRef = useRef<number | null>(null);
  const deadlineRef = useRef<number>(0);
  const remainingMsRef = useRef<number>(0);
  const isPausedRef = useRef<boolean>(false);
  const pointerDownRef = useRef<boolean>(false);
  const mouseHoverRef = useRef<boolean>(false);

  const clearAutoTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const clearFlushTimer = useCallback(() => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
  }, []);

  const syncActiveToast = useCallback((next: ActiveRoastToast | null) => {
    activeToastRef.current = next;
    setActiveToast(next);
  }, []);

  const syncQueuedCount = useCallback((next: number) => {
    queuedCountRef.current = next;
    setQueuedCount(next);
  }, []);

  const dismiss = useCallback(() => {
    clearAutoTimer();
    isPausedRef.current = false;
    pointerDownRef.current = false;
    mouseHoverRef.current = false;
    remainingMsRef.current = 0;
    burstTimestampsRef.current = [];
    syncQueuedCount(0);
    syncActiveToast(null);
  }, [clearAutoTimer, syncActiveToast, syncQueuedCount]);

  const scheduleAutoAdvance = useCallback(
    (ms: number) => {
      clearAutoTimer();
      remainingMsRef.current = ms;
      deadlineRef.current = performance.now() + ms;
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        const current = activeToastRef.current;
        if (current?.kind === "single" && queuedCountRef.current > 0) {
          const count = queuedCountRef.current;
          syncQueuedCount(0);
          burstTimestampsRef.current = [];
          const coalesced: ActiveRoastToast = {
            kind: "coalesced",
            key: `coalesced-${Date.now()}-${count}`,
            count,
            durationMs: COALESCED_DURATION_MS,
          };
          syncActiveToast(coalesced);
          scheduleAutoAdvance(COALESCED_DURATION_MS);
          return;
        }
        syncQueuedCount(0);
        burstTimestampsRef.current = [];
        syncActiveToast(null);
      }, ms);
    },
    [clearAutoTimer, syncActiveToast, syncQueuedCount]
  );

  const showSingleRoast = useCallback(
    (event: HydratedBanterEvent) => {
      const durationMs = calculateRoastToastDurationMs(event.content);
      isPausedRef.current = false;
      pointerDownRef.current = false;
      mouseHoverRef.current = false;
      syncQueuedCount(0);
      syncActiveToast({
        kind: "single",
        key: `single-${event.id}-${Date.now()}`,
        event,
        durationMs,
      });
      scheduleAutoAdvance(durationMs);
    },
    [scheduleAutoAdvance, syncActiveToast, syncQueuedCount]
  );

  const showCoalescedPill = useCallback(
    (count: number) => {
      isPausedRef.current = false;
      pointerDownRef.current = false;
      mouseHoverRef.current = false;
      syncQueuedCount(0);
      burstTimestampsRef.current = [];
      syncActiveToast({
        kind: "coalesced",
        key: `coalesced-${Date.now()}-${count}`,
        count,
        durationMs: COALESCED_DURATION_MS,
      });
      scheduleAutoAdvance(COALESCED_DURATION_MS);
    },
    [scheduleAutoAdvance, syncActiveToast, syncQueuedCount]
  );

  const enqueueRoasts = useCallback(
    (events: HydratedBanterEvent[]) => {
      if (events.length === 0) return;

      // Never queue or show pop-ups while RoastChatDrawer is already open.
      if (chatOpen) return;

      // Queue incoming roasts while in suppressed view/input states.
      if (suppressed) {
        suppressedQueueRef.current.push(...events);
        return;
      }

      const now = performance.now();
      const current = activeToastRef.current;

      if (!current) {
        if (events.length === 1) {
          burstTimestampsRef.current = [now];
          showSingleRoast(events[0]);
        } else {
          showCoalescedPill(events.length);
        }
        return;
      }

      if (current.kind === "single") {
        const nextQueued = queuedCountRef.current + events.length;
        syncQueuedCount(nextQueued);

        const freshTimestamps = burstTimestampsRef.current.filter(
          (ts) => now - ts <= BURST_WINDOW_MS
        );
        for (let i = 0; i < events.length; i++) {
          freshTimestamps.push(now);
        }
        burstTimestampsRef.current = freshTimestamps;

        // Swap to coalesced summary pill immediately if 2+ arrive within 2000ms.
        if (nextQueued >= 2 && freshTimestamps.length >= 2) {
          showCoalescedPill(nextQueued);
        }
        return;
      }

      // Already showing coalesced summary pill: accumulate count and refresh timer.
      const updatedCount = current.count + events.length;
      const nextCoalesced: ActiveRoastToast = {
        kind: "coalesced",
        key: current.key,
        count: updatedCount,
        durationMs: COALESCED_DURATION_MS,
      };
      syncActiveToast(nextCoalesced);
      if (!isPausedRef.current) {
        scheduleAutoAdvance(COALESCED_DURATION_MS);
      } else {
        remainingMsRef.current = Math.max(remainingMsRef.current, COALESCED_DURATION_MS);
      }
    },
    [
      chatOpen,
      suppressed,
      scheduleAutoAdvance,
      showCoalescedPill,
      showSingleRoast,
      syncActiveToast,
      syncQueuedCount,
    ]
  );

  // Clear everything when RoastChatDrawer opens.
  useEffect(() => {
    if (chatOpen) {
      clearFlushTimer();
      suppressedQueueRef.current = [];
      dismiss();
    }
  }, [chatOpen, clearFlushTimer, dismiss]);

  // Pause active toast when entering a suppressed state; resume or flush 500ms after leaving it.
  useEffect(() => {
    clearFlushTimer();
    if (chatOpen) return;

    if (suppressed) {
      if (activeToastRef.current && !isPausedRef.current) {
        isPausedRef.current = true;
        remainingMsRef.current = Math.max(
          RESUME_MIN_MS,
          deadlineRef.current - performance.now()
        );
        clearAutoTimer();
      }
      return;
    }

    const hasPending = suppressedQueueRef.current.length > 0;
    const hasPausedToast = Boolean(activeToastRef.current && isPausedRef.current);
    if (!hasPending && !hasPausedToast) return;

    flushTimerRef.current = window.setTimeout(() => {
      flushTimerRef.current = null;
      const pending = suppressedQueueRef.current.splice(0);
      const current = activeToastRef.current;

      if (pending.length > 0) {
        if (!current) {
          if (pending.length === 1) {
            showSingleRoast(pending[0]);
          } else {
            showCoalescedPill(pending.length);
          }
        } else if (current.kind === "single") {
          const totalQueued = queuedCountRef.current + pending.length;
          if (totalQueued >= 2) {
            showCoalescedPill(totalQueued);
          } else {
            syncQueuedCount(totalQueued);
            isPausedRef.current = false;
            scheduleAutoAdvance(Math.max(RESUME_MIN_MS, remainingMsRef.current));
          }
        } else {
          showCoalescedPill(current.count + pending.length);
        }
        return;
      }

      if (current && isPausedRef.current) {
        isPausedRef.current = false;
        scheduleAutoAdvance(Math.max(RESUME_MIN_MS, remainingMsRef.current));
      }
    }, UNSUPPRESS_FLUSH_DELAY_MS);

    return clearFlushTimer;
  }, [
    chatOpen,
    suppressed,
    clearAutoTimer,
    clearFlushTimer,
    scheduleAutoAdvance,
    showCoalescedPill,
    showSingleRoast,
    syncQueuedCount,
  ]);

  useEffect(() => {
    return () => {
      clearAutoTimer();
      clearFlushTimer();
    };
  }, [clearAutoTimer, clearFlushTimer]);

  const pauseTimer = useCallback(() => {
    if (!activeToastRef.current || isPausedRef.current) return;
    isPausedRef.current = true;
    const left = Math.max(0, deadlineRef.current - performance.now());
    remainingMsRef.current = left;
    clearAutoTimer();
  }, [clearAutoTimer]);

  const resumeTimer = useCallback(() => {
    if (!activeToastRef.current || !isPausedRef.current) return;
    if (pointerDownRef.current || mouseHoverRef.current) return;
    isPausedRef.current = false;
    const nextMs = Math.max(RESUME_MIN_MS, remainingMsRef.current);
    scheduleAutoAdvance(nextMs);
  }, [scheduleAutoAdvance]);

  const handlePointerDown = useCallback(() => {
    pointerDownRef.current = true;
    pauseTimer();
  }, [pauseTimer]);

  const handlePointerRelease = useCallback(() => {
    if (!pointerDownRef.current) return;
    pointerDownRef.current = false;
    resumeTimer();
  }, [resumeTimer]);

  const handleMouseEnter = useCallback(() => {
    mouseHoverRef.current = true;
    pauseTimer();
  }, [pauseTimer]);

  const handleMouseLeave = useCallback(() => {
    if (!mouseHoverRef.current) return;
    mouseHoverRef.current = false;
    resumeTimer();
  }, [resumeTimer]);

  const handleSeeChat = useCallback(() => {
    suppressedQueueRef.current = [];
    dismiss();
    onOpenChat();
  }, [dismiss, onOpenChat]);

  return {
    activeToast: suppressed || chatOpen ? null : activeToast,
    queuedCount,
    enqueueRoasts,
    dismiss,
    handleSeeChat,
    handlePointerDown,
    handlePointerRelease,
    handleMouseEnter,
    handleMouseLeave,
  };
}

interface RoastPopUpToastProps {
  toast: ActiveRoastToast | null;
  explicitMode?: boolean;
  topOffsetPx: number;
  onSeeChat: () => void;
  onSwipeUpDismiss: () => void;
  onPointerDown: () => void;
  onPointerRelease: () => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}

export function RoastPopUpToast({
  toast,
  explicitMode = false,
  topOffsetPx,
  onSeeChat,
  onSwipeUpDismiss,
  onPointerDown,
  onPointerRelease,
  onMouseEnter,
  onMouseLeave,
}: RoastPopUpToastProps) {
  const { t } = useLocale();

  function handleDragEnd(
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) {
    if (info.offset.y < -20 || info.velocity.y < -240) {
      onSwipeUpDismiss();
    }
  }

  return (
    <div
      style={{ top: `${topOffsetPx}px` }}
      className="pointer-events-none fixed inset-x-0 z-40 flex justify-center px-3"
      aria-live="polite"
      aria-atomic="true"
    >
      <AnimatePresence mode="wait">
        {toast && (
          <motion.div
            key={toast.key}
            role="status"
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 460, damping: 32 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.45, bottom: 0.05 }}
            onDragEnd={handleDragEnd}
            onPointerDown={onPointerDown}
            onPointerUp={onPointerRelease}
            onPointerCancel={onPointerRelease}
            onMouseEnter={onMouseEnter}
            onMouseLeave={onMouseLeave}
            className={`pointer-events-auto touch-pan-x select-none bg-[#18181B] text-[#FAF9F6] shadow-[0_12px_32px_rgba(20,20,22,0.34)] ring-1 ring-white/15 ${
              toast.kind === "coalesced"
                ? "inline-flex max-w-[calc(100vw-24px)] items-center gap-2 rounded-full py-1.5 pr-1.5 pl-3 sm:max-w-[420px]"
                : "flex w-full max-w-[calc(100vw-24px)] items-center gap-2.5 rounded-2xl px-3 py-2.5 sm:max-w-[420px]"
            }`}
          >
            {toast.kind === "coalesced" ? (
              <>
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F04E23]/20 text-[#F04E23]">
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                {explicitMode && (
                  <span className="shrink-0 rounded-full bg-[#F04E23] px-1.5 py-0.5 text-[9.5px] font-extrabold tracking-wider text-white">
                    {t.explicitMode.badgeShort}
                  </span>
                )}
                <span className="truncate text-[13px] font-semibold text-[#FAF9F6]">
                  {t.table.roastPopup.coalescedRoasts(toast.count)}
                </span>
                <span className="text-white/40" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={onSeeChat}
                  className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-full bg-[#F04E23] px-2.5 text-[12px] font-bold text-white active:scale-[0.97] transition-transform"
                >
                  <span>{t.table.roastPopup.seeChat}</span>
                </button>
              </>
            ) : (
              <>
                {toast.event.type === "clap_back" ? (
                  <span
                    aria-hidden="true"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-[12px] font-bold uppercase text-white ring-1 ring-white/20"
                  >
                    {toast.event.authorName.trim().slice(0, 1) || "?"}
                  </span>
                ) : (
                  <span
                    aria-hidden="true"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F04E23]/20 text-[#F04E23] ring-1 ring-[#F04E23]/35"
                  >
                    <Flame className="h-4 w-4" aria-hidden="true" />
                  </span>
                )}

                <p className="min-w-0 flex-1 text-[13px] leading-snug font-medium text-[#FAF9F6] line-clamp-3 break-words">
                  {explicitMode && toast.event.type !== "clap_back" && (
                    <span className="mr-1.5 inline-block rounded-full bg-[#F04E23] px-1.5 py-0.5 align-middle text-[9.5px] font-extrabold tracking-wider text-white">
                      {t.explicitMode.badgeShort}
                    </span>
                  )}
                  {toast.event.content}
                </p>

                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={onSeeChat}
                  className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-full bg-white px-2.5 text-[11.5px] font-bold text-[#18181B] shadow-xs active:scale-[0.97] transition-transform"
                >
                  <MessageCircle
                    className="h-3 w-3 text-[#F04E23]"
                    aria-hidden="true"
                  />
                  <span>{t.table.roastPopup.seeChat}</span>
                </button>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
