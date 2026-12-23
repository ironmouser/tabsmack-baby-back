"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  ArrowUp,
  AudioLines,
  Camera,
  ChevronDown,
  CornerDownRight,
  Flame,
  MessageCircle,
  Pause,
  Play,
  Send,
  SmilePlus,
  Target,
  Trophy,
  Volume2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useLocale } from "@/components/LocaleProvider";
import { analytics } from "@/lib/analytics";
import { ModerationMemeModal } from "@/components/ModerationMemeModal";
import { PersonaAvatar } from "@/components/PersonaAvatar";
import { InChatLockedAudioBar } from "@/components/UpgradePlacements";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import type { AppLocale } from "@/lib/i18n";
import { getPersonaMetaById } from "@/lib/personas";
import { handlePlainTextPaste } from "@/lib/paste-guard";
import { useVisualViewportHeight } from "@/lib/use-keyboard-offset";
import type {
  BanterReactionSummary,
  HydratedBanterEvent,
  HydratedDiner,
  HydratedRoast,
} from "@/lib/receipt-data";
import type { TableSuperlative } from "@/db/schema";

const REACTION_EMOJIS = ["💀", "🔥", "😂", "🧢"] as const;
type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

const WAVEFORM_BARS = [
  24, 42, 68, 34, 82, 54, 92, 46, 74, 30, 64, 88, 52, 76, 38, 90, 58, 70, 32,
  84, 48, 62, 40, 28,
];

function formatRelativeTime(
  iso: string,
  nowMs: number | null,
  nowWord: string
): string {
  if (nowMs === null) return "";
  const createdMs = Date.parse(iso);
  if (!Number.isFinite(createdMs)) return "";
  const diffSec = Math.max(0, Math.floor((nowMs - createdMs) / 1000));
  if (diffSec < 45) return nowWord;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d`;
}

interface ThreadedBanterItem {
  event: HydratedBanterEvent;
  replyToAuthor: string | null;
}

export interface BanterTheaterProps {
  slug: string;
  tier: "free" | "text_upgrade" | "audio_upgrade";
  selectedPersona: string;
  roastLocale: AppLocale;
  upgradedByName: string | null;
  explicitMode: boolean;
  roastAudioUrl: string | null;
  superlatives: TableSuperlative[];
  banter: HydratedBanterEvent[];
  activeDiner: HydratedDiner | undefined;
  isHostView: boolean;
  isPlayingRoast: boolean;
  sharingAudio: boolean;
  generatingRoast: boolean;
  onToggleRoastAudio: () => void;
  onShareAudio: () => void;
  onGenerateUpgradedRoast: () => void;
  onOpenUpgrade: () => void;
  onOpenAmmo?: () => void;
  onOpenReelBuilder?: () => void;
  onPromptSelectDiner: () => void;
  onRefreshState: () => Promise<void>;
  chatOpen?: boolean;
  onChatOpenChange?: (open: boolean) => void;
  /** When true, renders expanded without the collapsible accordion wrapper. */
  standalone?: boolean;
  /** Optional callback to proceed to the Summary tab from the standalone bottom dock. */
  onProceedSummary?: () => void;
  /** Hide the bottom dock (e.g. while the Ammo composer is open). */
  dockHidden?: boolean;
  roundNumber?: number;
  partySize?: number;
  smackLevel?: number;
  targetRoastId?: string | null;
  /** True when RoastAccordionFeed is rendering the paid round cards above. */
  roastsPresent?: boolean;
  /** Currently expanded (or fallback newest ready) roast round for context-aware Clap Backs. */
  targetRoast?: HydratedRoast | null;
  /** All table roast rounds so multi-round chat bubbles can display the speaking persona's avatar. */
  roasts?: HydratedRoast[];
  /** Callback to open the Run It Back / Encore drawer when tapping the used-clapback pill. */
  onOpenEncore?: () => void;
}

export function BanterTheater({
  slug,
  tier,
  selectedPersona,
  roastLocale,
  upgradedByName,
  explicitMode,
  roastAudioUrl,
  superlatives,
  banter,
  activeDiner,
  isHostView,
  isPlayingRoast,
  sharingAudio,
  generatingRoast,
  onToggleRoastAudio,
  onShareAudio,
  onGenerateUpgradedRoast,
  onOpenUpgrade,
  onOpenAmmo,
  onOpenReelBuilder,
  onPromptSelectDiner,
  onRefreshState,
  chatOpen,
  onChatOpenChange,
  standalone = false,
  onProceedSummary,
  dockHidden = false,
  roundNumber = 1,
  partySize = 1,
  smackLevel = 2,
  targetRoastId = null,
  roastsPresent = false,
  targetRoast = null,
  roasts = [],
  onOpenEncore,
}: BanterTheaterProps) {
  const effectiveTargetRoastId = targetRoast?.id ?? targetRoastId;
  const targetPersonaName = targetRoast
    ? getPersonaMetaById(targetRoast.persona_id).name
    : getPersonaMetaById(selectedPersona).name;
  const isTargetGenerating = Boolean(
    roastsPresent && targetRoast && targetRoast.status === "generating"
  );
  const { t } = useLocale();
  const [isExpanded, setIsExpanded] = useState(false);
  const [internalDrawerOpen, setInternalDrawerOpen] = useState(false);
  const drawerOpen = chatOpen ?? internalDrawerOpen;
  const setDrawerOpen = useCallback(
    (next: boolean) => {
      if (onChatOpenChange) {
        onChatOpenChange(next);
      } else {
        setInternalDrawerOpen(next);
      }
    },
    [onChatOpenChange]
  );
  const [superlativesOpen, setSuperlativesOpen] = useState(false);
  const [openPickerEventId, setOpenPickerEventId] = useState<number | null>(
    null
  );
  const [optimisticReactions, setOptimisticReactions] = useState<
    Record<number, BanterReactionSummary[]>
  >({});
  const [clapBackText, setClapBackText] = useState("");
  const [submittingClapBack, setSubmittingClapBack] = useState(false);
  const [clapBackError, setClapBackError] = useState<string | null>(null);
  const [showAllInline, setShowAllInline] = useState(false);
  const [isComposerFocused, setIsComposerFocused] = useState(false);
  const { isKeyboardOpen, bottomOffset } =
    useVisualViewportHeight(isComposerFocused);
  const [memeRejection, setMemeRejection] = useState<{
    open: boolean;
    memeUrl: string | null;
    message: string;
  }>({ open: false, memeUrl: null, message: "" });
  const [nowMs, setNowMs] = useState<number | null>(null);

  const banterBodyId = useId();
  const composerId = useId();
  const formRef = useRef<HTMLFormElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const inlineFormRef = useRef<HTMLFormElement | null>(null);
  const inlineComposerRef = useRef<HTMLTextAreaElement | null>(null);
  const inlineFeedEndRef = useRef<HTMLDivElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const shouldFocusComposerRef = useRef(false);
  const lastCompositionEndRef = useRef<number | null>(null);

  const chronological = useMemo(
    () => [...banter].sort((a, b) => a.id - b.id),
    [banter]
  );

  const latestId = chronological[chronological.length - 1]?.id ?? 0;
  const [lastSeenId, setLastSeenId] = useState<number>(latestId);

  const unreadCount = useMemo(() => {
    if (drawerOpen) return 0;
    return chronological.filter((b) => b.id > lastSeenId).length;
  }, [chronological, drawerOpen, lastSeenId]);

  useEffect(() => {
    setOptimisticReactions({});
  }, [banter]);

  useEffect(() => {
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(interval);
  }, []);

  // Reset any stale Clap Back validation error when an Encore resets clapBackUsed via SSE
  useEffect(() => {
    if (activeDiner && !activeDiner.clapBackUsed) {
      setClapBackError(null);
    }
  }, [activeDiner]);

  useEffect(() => {
    if (!drawerOpen) return;
    setLastSeenId(latestId);
    const scrollToNewest = () => {
      threadEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    };
    const frame = window.requestAnimationFrame(() => {
      scrollToNewest();
      if (shouldFocusComposerRef.current) {
        shouldFocusComposerRef.current = false;
        composerRef.current?.focus();
      }
    });
    const settleTimer = window.setTimeout(scrollToNewest, 180);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(settleTimer);
    };
  }, [drawerOpen, latestId]);

  const threadedItems: ThreadedBanterItem[] = useMemo(
    () =>
      chronological.map((event, idx) => {
        const prev = idx > 0 ? chronological[idx - 1] : null;
        const replyToAuthor =
          event.type === "mic_drop" && prev?.type === "clap_back"
            ? prev.authorName
            : null;
        return { event, replyToAuthor };
      }),
    [chronological]
  );

  const previewItems = useMemo(
    () => threadedItems.slice(-2),
    [threadedItems]
  );

  function openChatDrawer(focusComposer = false) {
    shouldFocusComposerRef.current = focusComposer;
    setLastSeenId(latestId);
    setDrawerOpen(true);
  }

  useEffect(() => {
    if (!standalone || !isComposerFocused) return;
    const timer = window.setTimeout(() => {
      inlineFeedEndRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [standalone, isComposerFocused]);

  function getReactionsForEvent(
    event: HydratedBanterEvent
  ): BanterReactionSummary[] {
    return optimisticReactions[event.id] ?? event.reactions ?? [];
  }

  function getEventContextLabel(
    type: HydratedBanterEvent["type"]
  ): string | null {
    if (type === "clap_back") return null;
    return t.banter.contextLabels[type] ?? null;
  }

  async function handleToggleReaction(
    event: HydratedBanterEvent,
    emoji: ReactionEmoji
  ) {
    if (!activeDiner) {
      toast(t.banter.pickNameToast);
      setDrawerOpen(false);
      onPromptSelectDiner();
      return;
    }

    const dinerId = activeDiner.id;
    const current = getReactionsForEvent(event);
    const existing = current.find((r) => r.emoji === emoji);
    const hasReacted = existing?.dinerIds.includes(dinerId) ?? false;

    let nextList: BanterReactionSummary[];
    if (existing) {
      const nextIds = hasReacted
        ? existing.dinerIds.filter((id) => id !== dinerId)
        : [...existing.dinerIds, dinerId];
      nextList = current
        .map((r) =>
          r.emoji === emoji
            ? { ...r, count: nextIds.length, dinerIds: nextIds }
            : r
        )
        .filter((r) => r.count > 0);
    } else {
      nextList = [...current, { emoji, count: 1, dinerIds: [dinerId] }];
    }

    setOptimisticReactions((prev) => ({ ...prev, [event.id]: nextList }));
    setOpenPickerEventId(null);

    try {
      const res = await fetch(`/api/receipts/${slug}/reactions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          banterEventId: event.id,
          dinerId,
          emoji,
        }),
      });
      if (!res.ok) {
        throw new Error("Reaction failed");
      }
      if (!hasReacted) {
        const totalTableReactions = banter.reduce((sum, item) => {
          const list =
            item.id === event.id
              ? nextList
              : (optimisticReactions[item.id] ?? item.reactions ?? []);
          return sum + list.reduce((s, r) => s + r.count, 0);
        }, 0);
        analytics.banterReaction({
          reactionCount: totalTableReactions,
          roundNumber,
          partySize,
          smackLevel,
        });
      }
      await onRefreshState();
    } catch {
      setOptimisticReactions((prev) => {
        const copy = { ...prev };
        delete copy[event.id];
        return copy;
      });
      toast.error("Could not save reaction");
    }
  }

  async function handleSubmitClapBack(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDiner || activeDiner.clapBackUsed) return;
    const trimmed = clapBackText.trim();
    if (!trimmed || submittingClapBack) return;

    setSubmittingClapBack(true);
    setClapBackError(null);
    try {
      const res = await fetch(`/api/receipts/${slug}/clapback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dinerId: activeDiner.id,
          content: trimmed,
          ...(effectiveTargetRoastId ? { roastId: effectiveTargetRoastId } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not send Clap Back");
      }
      if (data.allowed === false) {
        if (data.tier === "meme" && data.memeUrl) {
          setMemeRejection({
            open: true,
            memeUrl: data.memeUrl,
            message: data.message,
          });
        } else {
          setClapBackError(data.message || t.ammo.plainBlocked);
        }
        return;
      }
      analytics.clapBackSent({
        roundNumber: targetRoast?.round_number ?? roundNumber,
        partySize,
        smackLevel,
      });
      setClapBackText("");
      setIsComposerFocused(false);
      inlineComposerRef.current?.blur();
      await onRefreshState();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not send Clap Back"
      );
    } finally {
      setSubmittingClapBack(false);
    }
  }

  function handleComposerKeyDown(
    event: React.KeyboardEvent<HTMLTextAreaElement>,
    targetForm: HTMLFormElement | null = formRef.current
  ) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();

      if (
        event.nativeEvent.isComposing ||
        event.keyCode === 229 ||
        (lastCompositionEndRef.current !== null &&
          Math.abs(event.timeStamp - lastCompositionEndRef.current) < 50)
      ) {
        return;
      }

      targetForm?.requestSubmit();
    }
  }

  function isOwnDinerMessage(event: HydratedBanterEvent): boolean {
    if (event.type !== "clap_back" || !activeDiner) return false;
    return (
      event.authorName.trim().toLowerCase() ===
      activeDiner.firstName.trim().toLowerCase()
    );
  }

  function renderThreadsRow(
    item: ThreadedBanterItem,
    mode: "preview" | "full"
  ) {
    const { event, replyToAuthor } = item;
    const isHuman = event.type === "clap_back";
    const isSelf = isOwnDinerMessage(event);
    const contextLabel = getEventContextLabel(event.type);
    const relTime = formatRelativeTime(event.createdAt, nowMs, t.banter.now);
    const reactions = getReactionsForEvent(event);
    const pickerOpen = mode === "full" && openPickerEventId === event.id;

    if (isSelf) {
      return (
        <motion.div
          key={event.id}
          layout={mode === "full"}
          initial={{ opacity: 0, y: 6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 420, damping: 30 }}
          className="flex flex-col items-end gap-1"
        >
          <div className="flex items-center gap-1 pr-1 text-[11.5px] font-medium text-[#71717A] dark:text-[#E4DFDB]/55">
            <span>{t.banter.youLabel}</span>
            {relTime && (
              <>
                <span>·</span>
                <span>{relTime}</span>
              </>
            )}
          </div>

          {mode === "preview" ? (
            <button
              type="button"
              onClick={() => openChatDrawer(false)}
              className="max-w-[85%] rounded-2xl bg-[#18181B] dark:bg-[oklab(0.53_0.07_0.04/0.29)] px-3.5 py-2 text-left text-[14px] leading-[1.4] text-white dark:text-[#e8e8e8] wrap-break-word [text-wrap:pretty] active:opacity-90"
            >
              {event.content}
            </button>
          ) : (
            <div className="max-w-[85%] rounded-2xl bg-[#18181B] dark:bg-[oklab(0.53_0.07_0.04/0.29)] px-3.5 py-2 text-[14px] leading-[1.4] text-white dark:text-[#e8e8e8] wrap-break-word [text-wrap:pretty]">
              {event.content}
            </div>
          )}

          {(reactions.length > 0 || mode === "full") && (
            <div className="flex flex-wrap items-center justify-end gap-1 pr-0.5">
              {reactions.map((r) => {
                const mine =
                  activeDiner && r.dinerIds.includes(activeDiner.id);
                return (
                  <button
                    key={r.emoji}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleToggleReaction(
                        event,
                        r.emoji as ReactionEmoji
                      );
                    }}
                    className={`inline-flex min-h-[26px] items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold tabular-nums transition-transform active:scale-95 ${
                      mine
                        ? "bg-[#111111] text-white"
                        : "bg-[#F5F3EF] text-[#18181B]"
                    }`}
                  >
                    <span>{r.emoji}</span>
                    <span>{r.count}</span>
                  </button>
                );
              })}

              {mode === "full" && (
                <button
                  type="button"
                  aria-label={t.banter.reactBtn}
                  onClick={() =>
                    setOpenPickerEventId((prev) =>
                      prev === event.id ? null : event.id
                    )
                  }
                  className="inline-flex min-h-[26px] min-w-[26px] items-center justify-center rounded-full bg-[#F5F3EF] text-[#71717A] hover:text-[#18181B] active:scale-95"
                >
                  <SmilePlus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {pickerOpen && (
            <div className="flex items-center gap-0.5 rounded-full bg-white px-1.5 py-1 shadow-md border border-[#EBE8E2]">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  aria-label={`${t.banter.reactBtn} ${emoji}`}
                  onClick={() => void handleToggleReaction(event, emoji)}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-lg transition-transform hover:bg-[#F5F3EF] active:scale-90"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </motion.div>
      );
    }

    const subtitleParts = [contextLabel, relTime].filter(Boolean);
    const replyTargetLabel =
      replyToAuthor &&
      activeDiner &&
      replyToAuthor.trim().toLowerCase() ===
        activeDiner.firstName.trim().toLowerCase()
        ? t.banter.youPronoun
        : replyToAuthor ?? "";

    const eventRoast = event.roastId
      ? roasts.find((r) => r.id === event.roastId) ?? null
      : null;
    const msgPersonaId =
      event.type === "collections_notice"
        ? null
        : eventRoast?.persona_id ?? (tier !== "free" ? selectedPersona : null);

    const displayAuthorName =
      event.authorName === "TabSmack AI"
        ? msgPersonaId
          ? getPersonaMetaById(msgPersonaId, roastLocale).name
          : "TabSmack"
        : event.authorName;
    const displayContent =
      event.type === "mic_drop" &&
      !event.content.trimEnd().endsWith("[mic drop]🖐️🎤")
        ? `${event.content.trimEnd()} [mic drop]🖐️🎤`
        : event.content;
    const isFreeRoastCallout = !isHuman && tier === "free";
    const roastIdx = isFreeRoastCallout
      ? threadedItems
          .filter((tItem) => tItem.event.type !== "clap_back")
          .findIndex((tItem) => tItem.event.id === event.id) + 1
      : 0;
    const roastTag = `ROAST #${String(Math.max(1, roastIdx)).padStart(2, "0")}`;

    return (
      <motion.div
        key={event.id}
        layout={mode === "full"}
        initial={{ opacity: 0, y: 6, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 420, damping: 30 }}
        className={`flex items-start gap-2.5 ${
          replyToAuthor ? "ml-4 border-l-2 border-[#EBE8E2] dark:border-white/[0.1] pl-3" : ""
        }`}
      >
        {!isFreeRoastCallout &&
          (isHuman ? (
            <span
              aria-hidden="true"
              className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EFECE6] dark:bg-white/[0.1] text-[12px] font-bold uppercase text-[#18181B] dark:text-[#E4DFDB]"
            >
              {event.authorName.slice(0, 1)}
            </span>
          ) : (
            <PersonaAvatar
              personaId={msgPersonaId}
              name={displayAuthorName}
              size="sm"
              className="mt-0.5"
            />
          ))}

        <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
          {replyToAuthor && (
            <div className="flex items-center gap-1 text-[11px] font-medium text-[#71717A] dark:text-[#E4DFDB]/55">
              <CornerDownRight className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{t.banter.replyingTo(replyTargetLabel)}</span>
            </div>
          )}

          {isFreeRoastCallout ? (
            mode === "preview" ? (
              <button
                type="button"
                onClick={() => openChatDrawer(false)}
                className="block w-full rounded-r-xl border border-white/65 dark:border-white/[0.14] border-l-2 border-l-[#FF4D1C] border-dashed bg-white/52 dark:bg-[#120D0C]/46 shadow-[inset_0_1px_0_rgba(255,255,255,0.78),0_10px_28px_-10px_rgba(24,24,27,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_10px_30px_-10px_rgba(0,0,0,0.45)] px-3.5 py-2.5 text-left text-[14px] leading-[1.45] text-[#18181B] dark:text-[#e8e8e8] wrap-break-word [text-wrap:pretty] active:opacity-90 transition-opacity"
              >
                <span className="block font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#FF4D1C]">
                  {roastTag}
                </span>
                <span className="mt-1 block">{displayContent}</span>
              </button>
            ) : (
              <div className="block w-full rounded-r-xl border border-white/65 dark:border-white/[0.14] border-l-2 border-l-[#FF4D1C] border-dashed bg-white/52 dark:bg-[#120D0C]/46 shadow-[inset_0_1px_0_rgba(255,255,255,0.78),0_10px_28px_-10px_rgba(24,24,27,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_10px_30px_-10px_rgba(0,0,0,0.45)] px-3.5 py-2.5 text-[14px] leading-[1.45] text-[#18181B] dark:text-[#e8e8e8] wrap-break-word [text-wrap:pretty]">
                <span className="block font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#FF4D1C]">
                  {roastTag}
                </span>
                <span className="mt-1 block">{displayContent}</span>
              </div>
            )
          ) : mode === "preview" ? (
            <button
              type="button"
              onClick={() => openChatDrawer(false)}
              className="inline-block max-w-full rounded-2xl bg-white/55 dark:bg-[#120D0C]/46 border border-black/[0.06] dark:border-white/[0.10] px-3.5 py-2 text-left text-[14px] leading-[1.4] text-[#18181B] dark:text-[#e8e8e8] wrap-break-word [text-wrap:pretty] active:opacity-90 transition-opacity"
            >
              <span className="block text-[12.5px] font-bold text-[#18181B] dark:text-[#e8e8e8]">
                {displayAuthorName}
              </span>
              <span className="mt-0.5 block">{displayContent}</span>
            </button>
          ) : (
            <div className="inline-block max-w-full rounded-2xl bg-white/55 dark:bg-[#120D0C]/46 border border-black/[0.06] dark:border-white/[0.10] px-3.5 py-2 text-[14px] leading-[1.4] text-[#18181B] dark:text-[#e8e8e8] wrap-break-word [text-wrap:pretty]">
              <span className="block text-[12.5px] font-bold text-[#18181B] dark:text-[#e8e8e8]">
                {displayAuthorName}
              </span>
              <span className="mt-0.5 block">{displayContent}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pl-1.5 text-[11.5px] font-medium text-[#71717A] dark:text-[#E4DFDB]/55">
            {!isFreeRoastCallout && relTime && <span>{relTime}</span>}
            {!isFreeRoastCallout && subtitleParts.length > 0 && !relTime && (
              <span>{subtitleParts[0]}</span>
            )}
            {reactions.map((r) => {
              const mine =
                activeDiner && r.dinerIds.includes(activeDiner.id);
              return (
                <button
                  key={r.emoji}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleToggleReaction(
                      event,
                      r.emoji as ReactionEmoji
                    );
                  }}
                  className={`inline-flex min-h-[22px] items-center gap-1 rounded-full px-2 text-[11px] font-semibold tabular-nums transition-transform active:scale-95 ${
                    mine
                      ? "bg-[#111111] text-white dark:bg-[#E4DFDB] dark:text-[#000000]"
                      : "bg-[#F0F2F5] dark:bg-white/[0.08] text-[#18181B] dark:text-[#E4DFDB]"
                  }`}
                >
                  <span>{r.emoji}</span>
                  <span>{r.count}</span>
                </button>
              );
            })}

            {mode === "full" && (
              <button
                type="button"
                aria-label={t.banter.reactBtn}
                onClick={() =>
                  setOpenPickerEventId((prev) =>
                    prev === event.id ? null : event.id
                  )
                }
                className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#71717A] dark:text-[#E4DFDB]/65 hover:text-[#18181B] dark:hover:text-[#E4DFDB] active:scale-95"
              >
                <SmilePlus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {pickerOpen && (
            <div className="mt-1 inline-flex self-start items-center gap-0.5 rounded-full bg-white px-1.5 py-1 shadow-md border border-[#EBE8E2]">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  aria-label={`${t.banter.reactBtn} ${emoji}`}
                  onClick={() => void handleToggleReaction(event, emoji)}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-lg transition-transform hover:bg-[#F5F3EF] active:scale-90"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>
      </motion.div>
    );
  }

  const personaName =
    tier !== "free"
      ? getPersonaMetaById(selectedPersona, roastLocale).name
      : "TabSmack";

  const roastCount = useMemo(() => {
    const aiRoasts = chronological.filter((ev) => ev.type !== "clap_back");
    return aiRoasts.length > 0 ? aiRoasts.length : chronological.length;
  }, [chronological]);

  const contentBody = (
    <div className={standalone ? "flex flex-col gap-3" : "flex flex-col gap-3.5 pt-0.5"}>
              {/* 1. Audio Player Section (hidden when RoastAccordionFeed renders unified round cards) */}
              {!(standalone && roastsPresent) && tier === "audio_upgrade" && (
                <div className="px-4">
                  <div
                    id="table-roast-audio-section"
                    className="rounded-2xl bg-[#120D0C]/62 px-4 py-3.5 text-white border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_8px_24px_-4px_rgba(0,0,0,0.36)]"
                  >
                    {roastAudioUrl ? (
                      <div className="flex flex-col gap-3">
                        {explicitMode && (
                          <div className="flex items-center">
                            <span className="inline-flex items-center gap-2.5 rounded-full bg-white/10 px-3 py-1.5 text-[11.5px] font-semibold tracking-wide text-white/90 border border-white/10">
                              <Image
                                src="/images/tabsmack-ui-icons/light/warning-shield-light.png"
                                alt=""
                                width={64}
                                height={64}
                                className="h-8 w-8 shrink-0 object-contain dark:hidden"
                              />
                              <Image
                                src="/images/tabsmack-ui-icons/dark/warning-shield-dark.png"
                                alt=""
                                width={64}
                                height={64}
                                className="hidden h-8 w-8 shrink-0 object-contain dark:block"
                              />
                              <span>
                                {t.explicitMode.audioWarningBadge} ·{" "}
                                {t.explicitMode.audioVolumeHint}
                              </span>
                            </span>
                          </div>
                        )}

                        <div className="flex items-center gap-3">
                          <button
                            id="play-table-roast-btn"
                            type="button"
                            onClick={onToggleRoastAudio}
                            aria-label={
                              isPlayingRoast
                                ? t.banter.pauseAudio
                                : t.banter.playTableRoast
                            }
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F04E23] text-white shadow-md hover:bg-[#E5392A] active:scale-95 transition-transform"
                          >
                            {isPlayingRoast ? (
                              <Pause className="h-5 w-5 fill-current" />
                            ) : (
                              <Play className="h-5 w-5 fill-current translate-x-0.5" />
                            )}
                          </button>

                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            <span className="shrink-0 text-[14px] font-semibold text-white">
                              {isPlayingRoast
                                ? t.banter.pauseAudio
                                : isHostView
                                  ? t.banter.playTableRoast
                                  : t.banter.listenOnPhone}
                            </span>

                            {/* Clean Audio Waveform Graphic */}
                            <div
                              aria-hidden="true"
                              className="flex h-6 flex-1 items-center justify-center gap-[2px] overflow-hidden"
                            >
                              {WAVEFORM_BARS.map((heightPct, idx) => (
                                <span
                                  key={idx}
                                  style={{ height: `${heightPct}%` }}
                                  className={`w-[2.5px] rounded-full transition-colors duration-200 ${
                                    isPlayingRoast
                                      ? idx % 2 === 0
                                        ? "bg-[#F04E23] animate-pulse"
                                        : "bg-white/80"
                                      : "bg-white/35"
                                  }`}
                                />
                              ))}
                            </div>

                            <span className="shrink-0 text-[12px] font-medium tabular-nums text-white/70">
                              1:24
                            </span>
                          </div>
                        </div>

                        {/* Bottom Utility Strip */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {onOpenReelBuilder && chronological.length > 0 && (
                            <button
                              type="button"
                              onClick={onOpenReelBuilder}
                              className="inline-flex min-h-[30px] items-center gap-1 rounded-full bg-white/10 px-2.5 text-[12px] font-medium text-white/90 border border-white/10 hover:bg-white/15 active:scale-95 transition-transform"
                            >
                              <Camera
                                className="h-3.5 w-3.5 text-[#F04E23]"
                                aria-hidden="true"
                              />
                              <span>{t.reels.openBuilderTrigger}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={sharingAudio}
                            aria-label={t.banter.sendBtn}
                            onClick={onShareAudio}
                            className="inline-flex min-h-[30px] items-center gap-1 rounded-full bg-white/10 px-2.5 text-[12px] font-medium text-white/90 border border-white/10 hover:bg-white/15 active:scale-95 transition-transform"
                          >
                            <Send className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {sharingAudio ? "..." : t.banter.sendBtn}
                            </span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      isHostView && (
                        <button
                          type="button"
                          disabled={generatingRoast}
                          onClick={onGenerateUpgradedRoast}
                          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#F04E23] px-4 text-[13px] font-bold text-white hover:bg-[#E5392A] disabled:opacity-60 active:scale-[0.98] transition-transform"
                        >
                          <Volume2 className="h-4 w-4" />
                          <span>
                            {generatingRoast
                              ? t.banter.generatingVoice
                              : t.banter.generateVoice}
                          </span>
                        </button>
                      )
                    )}
                  </div>
                </div>
              )}

              {/* Utility Pills when not Audio Upgrade (Free / Text Upgrade) */}
              {!(standalone && roastsPresent) && tier !== "audio_upgrade" && (
                <div className="flex flex-wrap items-center gap-1.5 px-4 pt-1">
                  {tier === "free" && (
                    <button
                      type="button"
                      onClick={onOpenUpgrade}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[#18181B] dark:bg-white/[0.1] px-3.5 text-[12px] font-semibold text-white dark:text-[#E4DFDB] active:scale-[0.98] transition-transform"
                    >
                      <Flame
                        className="h-3.5 w-3.5 text-[#F04E23]"
                        aria-hidden="true"
                      />
                      <span>{t.banter.spiceUpBtn}</span>
                    </button>
                  )}
                  {superlatives.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSuperlativesOpen(true);
                        openChatDrawer(false);
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-transparent px-3 text-[12px] font-medium text-[#18181B] dark:text-[#E4DFDB] border border-[#EBE8E2] dark:border-white/[0.12] active:scale-[0.98] transition-transform"
                    >
                      <Trophy
                        className="h-3.5 w-3.5 text-[#71717A] dark:text-[#E4DFDB]/65"
                        aria-hidden="true"
                      />
                      <span>{t.banter.awardsCount(superlatives.length)}</span>
                    </button>
                  )}
                  {onOpenReelBuilder && chronological.length > 0 && (
                    <button
                      type="button"
                      onClick={onOpenReelBuilder}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-transparent px-3 text-[12px] font-medium text-[#18181B] dark:text-[#E4DFDB] border border-[#EBE8E2] dark:border-white/[0.12] active:scale-[0.98] transition-transform"
                    >
                      <Camera
                        className="h-3.5 w-3.5 text-[#F04E23]"
                        aria-hidden="true"
                      />
                      <span>{t.reels.openBuilderTrigger}</span>
                    </button>
                  )}
                </div>
              )}

              {/* 2. Full-Width Facebook-Style Comment Feed (No Background) */}
              {standalone && roastsPresent ? (
                (() => {
                  const preRoastItems = threadedItems.filter(
                    (item) =>
                      item.event.roastId === null &&
                      item.event.type !== "table_roast"
                  );
                  if (preRoastItems.length === 0) return null;
                  return (
                    <div className="flex flex-col gap-3 bg-transparent px-4 py-1">
                      <button
                        type="button"
                        onClick={() => setShowAllInline((prev) => !prev)}
                        className="self-start text-left text-[12px] font-medium text-[#71717A] dark:text-[#E4DFDB]/60 hover:text-[#18181B] dark:hover:text-[#E4DFDB]"
                      >
                        {showAllInline
                          ? t.banter.closeCardBtn
                          : t.banter.viewEarlier(preRoastItems.length)}
                      </button>

                      {showAllInline && (
                        <AnimatePresence initial={false}>
                          {preRoastItems.map((item) =>
                            renderThreadsRow(item, "full")
                          )}
                        </AnimatePresence>
                      )}
                      <div ref={inlineFeedEndRef} className="h-1" />
                    </div>
                  );
                })()
              ) : (
                <div className="flex flex-col gap-3.5 bg-transparent px-4 py-3">
                  {chronological.length > 2 && !(standalone && showAllInline) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (standalone) {
                          setShowAllInline(true);
                        } else {
                          openChatDrawer(false);
                        }
                      }}
                      className="self-start pl-10 text-left text-[12px] font-medium text-[#71717A] dark:text-[#E4DFDB]/60 hover:text-[#18181B] dark:hover:text-[#E4DFDB]"
                    >
                      {t.banter.viewEarlier(chronological.length - 2)}
                    </button>
                  )}

                  <AnimatePresence initial={false}>
                    {(standalone && showAllInline ? threadedItems : previewItems).map(
                      (item) => renderThreadsRow(item, standalone ? "full" : "preview")
                    )}
                  </AnimatePresence>

                  <div ref={inlineFeedEndRef} className="h-1" />

                  {/* Non-standalone inline triggers (collapsed accordion preview) */}
                  {!standalone && (
                  <div className="flex flex-col gap-2 pt-1">
                    {activeDiner && !activeDiner.clapBackUsed ? (
                      <button
                        type="button"
                        onClick={() => openChatDrawer(true)}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-transparent px-4 text-[13px] font-semibold text-[#18181B] dark:text-[#E4DFDB] border border-[#EBE8E2] dark:border-white/[0.12] hover:bg-black/[0.03] dark:hover:bg-white/[0.05] active:scale-[0.98] transition-transform"
                      >
                        <MessageCircle className="h-4 w-4 text-[#18181B] dark:text-[#E4DFDB]" aria-hidden="true" />
                        <span>{t.banter.clapBackAt(personaName)}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openChatDrawer(false)}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-transparent px-4 text-[13px] font-semibold text-[#18181B] dark:text-[#E4DFDB] border border-[#EBE8E2] dark:border-white/[0.12] hover:bg-black/[0.03] dark:hover:bg-white/[0.05] active:scale-[0.98] transition-transform"
                      >
                        <SmilePlus className="h-4 w-4 text-[#71717A] dark:text-[#E4DFDB]/65" aria-hidden="true" />
                        <span>{t.banter.reactBtn}</span>
                      </button>
                    )}

                    {onOpenAmmo && (
                      <button
                        type="button"
                        onClick={onOpenAmmo}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#111111] dark:bg-white/[0.08] px-4 text-[13px] font-semibold text-white dark:text-[#E4DFDB] border border-black/10 dark:border-white/[0.12] hover:opacity-90 active:scale-[0.98] transition-all"
                      >
                        <Target className="h-4 w-4 text-current" aria-hidden="true" />
                        <span>{t.ammo.waitingCardCta}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
              )}
    </div>
  );

  return (
    <>
      <section
        id="table-chat-section"
        className={standalone ? "flex flex-col gap-3" : "flex flex-col gap-3 pt-[12px]"}
      >
        {standalone ? (
          contentBody
        ) : (
          <>
            {/* Collapsible Table Banter Card (Collapsed by Default) */}
            <div className="px-4">
              <button
                type="button"
                aria-expanded={isExpanded}
                aria-controls={banterBodyId}
                onClick={() => setIsExpanded((v) => !v)}
                className="flex w-full items-center justify-between gap-3 rounded-2xl bg-[#120D0C]/58 px-4 py-3.5 text-left border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_8px_24px_-4px_rgba(0,0,0,0.32)] active:scale-[0.99] transition-all duration-150"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F04E23] text-white shadow-sm"
                  >
                    <Play className="ml-0.5 h-4 w-4 fill-current" />
                  </span>
                  <AudioLines
                    className="h-4 w-4 shrink-0 text-[#F04E23] dark:text-white"
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-bold tracking-[-0.015em] text-white">
                      {t.banter.tableBanterTitle}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12.5px] font-medium text-white/75 dark:text-white">
                      <span>{t.settings.liveAudioRoast}</span>
                      {roastCount > 0 && (
                        <span>
                          · 🔥 {unreadCount > 0 ? unreadCount : roastCount}
                        </span>
                      )}
                    </span>
                  </span>
                </span>

                <span className="inline-flex shrink-0 items-center gap-1 text-[12.5px] font-medium text-white/85 dark:text-white">
                  <span>
                    {isExpanded ? t.settings.collapseLabel : t.settings.expandLabel}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
                      isExpanded ? "rotate-180" : ""
                    }`}
                    aria-hidden="true"
                  />
                </span>
              </button>
            </div>

            {/* Smooth CSS Grid-Rows Collapsible Body (Full Width) */}
            <div
              id={banterBodyId}
              className={`grid transition-[grid-template-rows] duration-300 ease-out ${
                isExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
              }`}
            >
              <div className="overflow-hidden">{contentBody}</div>
            </div>
          </>
        )}
      </section>

      {/* Option A: Persistent IG/Facebook-Style Bottom Composer & Summary Dock */}
      {standalone && (
        <>
          {isComposerFocused && !dockHidden && (
            <div
              aria-hidden="true"
              onClick={() => {
                setIsComposerFocused(false);
                inlineComposerRef.current?.blur();
              }}
              className="fixed inset-0 z-30 bg-black/70 backdrop-blur-[4px]"
            />
          )}
          <div
            style={
              (isComposerFocused || isKeyboardOpen) && !dockHidden
                ? {
                    bottom: `${bottomOffset}px`,
                  }
                : undefined
            }
            className={`${
              isComposerFocused || isKeyboardOpen
                ? `fixed inset-x-0 z-40 mx-auto w-full max-w-md ${
                    bottomOffset > 0
                      ? "pb-2.5"
                      : "pb-[max(0.75rem,env(safe-area-inset-bottom))]"
                  } bg-[#FAF9F6] dark:bg-[#0E0A0A] after:pointer-events-none after:fixed after:left-0 after:right-0 after:top-full after:h-[100vh] after:bg-[#FAF9F6] dark:after:bg-[#0E0A0A] after:content-['']`
                : "sticky bottom-0 z-20 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-white/85 dark:bg-[#0E0A0A]/82 backdrop-blur-md"
            } flex flex-col gap-2.5 border-t border-black/[0.06] dark:border-white/[0.08] px-4 pt-3 ${dockHidden ? "hidden" : ""}`}
          >
          {!activeDiner ? (
            <button
              type="button"
              onClick={onPromptSelectDiner}
              className="flex min-h-[42px] w-full items-center justify-center rounded-full border border-black/[0.08] dark:border-white/12 bg-white/60 dark:bg-white/[0.08] px-4 text-[13px] font-semibold text-[#18181B] dark:text-[#E4DFDB] active:scale-[0.98]"
            >
              {t.banter.pickNameBtn}
            </button>
          ) : isTargetGenerating ? (
            <div className="flex min-h-[42px] items-center justify-center rounded-full border border-[#EBE8E2] dark:border-white/12 bg-white/85 dark:bg-[#18181B]/85 px-4 text-[12.5px] font-medium text-[#71717A] dark:text-[#E4DFDB]/65">
              <span>{t.banter.generatingRoundStatus(targetPersonaName)}</span>
            </div>
          ) : !activeDiner.clapBackUsed ? (
            <form
              ref={inlineFormRef}
              onSubmit={handleSubmitClapBack}
              className="flex flex-col gap-1"
            >
              <div className="flex items-end gap-2">
                <textarea
                  ref={inlineComposerRef}
                  rows={1}
                  maxLength={140}
                  placeholder={
                    roastsPresent && targetRoast
                      ? t.banter.clapBackAtPlaceholder(targetPersonaName)
                      : t.banter.clapBackPlaceholder(activeDiner.firstName)
                  }
                  value={clapBackText}
                  onFocus={() => setIsComposerFocused(true)}
                  onBlur={() => setIsComposerFocused(false)}
                  onChange={(e) => {
                    setClapBackText(e.target.value);
                    if (clapBackError) setClapBackError(null);
                  }}
                  onPaste={(e) =>
                    handlePlainTextPaste({
                      event: e,
                      currentValue: clapBackText,
                      maxLength: 140,
                      onChange: (next) => {
                        setClapBackText(next);
                        if (clapBackError) setClapBackError(null);
                      },
                      onNonTextRejected: () =>
                        setClapBackError(t.ammo.textOnlyPasteError),
                    })
                  }
                  onDrop={(e) => e.preventDefault()}
                  onCompositionEnd={(e) => {
                    lastCompositionEndRef.current = e.timeStamp;
                  }}
                  onKeyDown={(e) =>
                    handleComposerKeyDown(e, inlineFormRef.current)
                  }
                  className="h-auto max-h-[4lh] min-h-[42px] w-full resize-none rounded-full border border-[#FF4D1C]/50 bg-black/[0.04] dark:bg-white/[0.06] px-4 py-2.5 text-[16px] leading-snug text-[#18181B] dark:text-[#FAF9F6] [field-sizing:content] placeholder:text-[#71717A] dark:placeholder:text-[#E4DFDB]/45 focus:border-[#FF4D1C] focus:ring-2 focus:ring-[#FF4D1C]/25 focus:outline-none sm:text-[14px]"
                />
                {isComposerFocused && (
                  <button
                    type="button"
                    aria-label="Close"
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setIsComposerFocused(false);
                      inlineComposerRef.current?.blur();
                    }}
                    className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full border border-[#EBE8E2] dark:border-white/12 bg-white dark:bg-[#18181B] text-[#71717A] dark:text-[#E4DFDB]/75 active:scale-95"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="submit"
                  disabled={submittingClapBack || !clapBackText.trim()}
                  onPointerDown={(e) => e.preventDefault()}
                  onMouseDown={(e) => e.preventDefault()}
                  aria-label={t.banter.clapBackBtn}
                  className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full bg-[#111111] dark:bg-[#F04E23] text-white transition-transform active:scale-95 disabled:bg-[#D4D1CA] dark:disabled:bg-white/10 disabled:text-white/70"
                >
                  <ArrowUp className="h-4 w-4 stroke-[2.75]" aria-hidden="true" />
                </button>
              </div>
              {(isComposerFocused || clapBackText.length > 0 || clapBackError) && (
                <div className="flex items-center justify-between px-2 text-[11px] text-[#71717A] dark:text-[#E4DFDB]/55">
                  <span>
                    {submittingClapBack
                      ? t.banter.aiTyping
                      : t.banter.oneClapBackHint}
                  </span>
                  <span className="tabular-nums">
                    {clapBackText.length}/140
                  </span>
                </div>
              )}
              {clapBackError && (
                <p className="px-2 text-[12px] font-medium text-[#D92D20] dark:text-[#FF7A59]">
                  {clapBackError}
                </p>
              )}
            </form>
          ) : (
            <button
              type="button"
              onClick={onOpenEncore ?? onOpenUpgrade}
              className="flex min-h-[38px] w-full items-center justify-center rounded-full border border-[#EBE8E2] dark:border-white/10 bg-white/80 dark:bg-white/[0.06] px-4 text-[12.5px] font-medium text-[#71717A] dark:text-[#E4DFDB]/70 transition-transform active:scale-[0.98]"
            >
              <span>
                {roastsPresent
                  ? t.banter.clapBackUsedForRound(
                      targetRoast?.round_number ?? roundNumber
                    )
                  : t.banter.clapBackUsedPill}
              </span>
            </button>
          )}

          {onProceedSummary && !isComposerFocused && !isKeyboardOpen && (
            <button
              type="button"
              onClick={onProceedSummary}
              className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-[#111111] text-white dark:bg-[#F04E23] dark:text-white px-5 text-[14px] font-bold active:scale-[0.98] transition-transform duration-150"
            >
              <span>{t.table.proceedSummaryBtn}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
        </>
      )}

      <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DrawerContent
          className="h-[85dvh] max-h-[88dvh] bg-[#FAF9F6] dark:bg-[#000000] text-[#18181B] dark:text-[#E4DFDB] border-[#EBE8E2] dark:border-white/[0.06]"
          handleClassName="bg-[#D4D1CA] dark:bg-white/20"
        >
          <DrawerHeader className="shrink-0 border-b border-[#F0EDE8] dark:border-white/[0.06] bg-white dark:bg-[#110c0b] pb-3 text-center">
            <div className="flex items-center justify-center gap-2">
              <DrawerTitle className="text-[16px] font-bold text-[#18181B] dark:text-[#E4DFDB] [text-wrap:balance]">
                {t.banter.drawerTitle}
              </DrawerTitle>
              {tier !== "free" && explicitMode && (
                <span className="inline-flex min-h-[24px] items-center gap-1 rounded-full bg-[#18181B] dark:bg-[#F04E23] px-2 text-[10.5px] font-extrabold tracking-wider text-white">
                  {t.explicitMode.badgeShort}
                </span>
              )}
            </div>
            <DrawerDescription className="text-[12px] text-[#71717A] dark:text-[#E4DFDB]/60">
              {t.banter.messagesCount(chronological.length)}
              {upgradedByName ? ` · ${t.banter.upgradedBy(upgradedByName)}` : ""}
            </DrawerDescription>

            {superlatives.length > 0 && (
              <div className="mt-2 flex flex-col items-center">
                <button
                  type="button"
                  onClick={() => setSuperlativesOpen((v) => !v)}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-[#FAF9F6] dark:bg-white/[0.08] px-3 text-[12px] font-medium text-[#18181B] dark:text-[#E4DFDB] border border-[#EBE8E2] dark:border-white/[0.1] active:scale-[0.98]"
                >
                  <Trophy className="h-3.5 w-3.5 text-[#71717A] dark:text-[#E4DFDB]/70" aria-hidden="true" />
                  <span>
                    {superlativesOpen
                      ? t.banter.hideSuperlatives
                      : t.banter.showSuperlatives(superlatives.length)}
                  </span>
                </button>

                {superlativesOpen && (
                  <div className="mt-2 flex max-h-40 w-full flex-col gap-1.5 overflow-y-auto pr-1 text-left">
                    {superlatives.map((award, idx) => (
                      <div
                        key={`${award.dinerName}-${idx}`}
                        className="flex items-start gap-2.5 rounded-2xl border border-amber-500/45 bg-amber-500/10 px-3.5 py-2.5 text-[12px]"
                      >
                        <Trophy
                          className="mt-0.5 h-4 w-4 shrink-0 text-amber-400 drop-shadow-[0_0_8px_rgba(245,158,11,0.5)]"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="font-display-heading text-[13px] tracking-wide text-amber-700 dark:text-amber-300">
                            {award.awardTitle}: {award.dinerName}
                          </p>
                          <p className="mt-0.5 text-[#71717A] dark:text-[#E4DFDB]/75">{award.reason}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </DrawerHeader>

          <div
            data-vaul-no-drag=""
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-white dark:bg-[#110c0b] px-4 py-4"
          >
            <div className="flex flex-col gap-4">
              {threadedItems.map((item) => renderThreadsRow(item, "full"))}
              <div ref={threadEndRef} className="h-1" />
            </div>
          </div>

          {tier === "free" && (
            <InChatLockedAudioBar
              onUnlockAudio={() => {
                setDrawerOpen(false);
                onOpenUpgrade();
              }}
            />
          )}

          <div
            data-vaul-no-drag=""
            className="shrink-0 border-t border-[#F0EDE8] dark:border-white/[0.06] bg-[#FAF9F6] dark:bg-[#000000] px-4 pt-2.5 pb-[max(1rem,env(safe-area-inset-bottom,0px))]"
          >
            {!activeDiner ? (
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onPromptSelectDiner();
                }}
                className="flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#111111] px-4 text-[13px] font-semibold text-white active:scale-[0.98]"
              >
                {t.banter.pickNameBtn}
              </button>
            ) : activeDiner.clapBackUsed ? (
              <div className="flex items-center justify-between gap-2 rounded-full bg-[#EFECE6] px-4 py-2 text-[12px] text-[#71717A]">
                <span>{t.banter.clapBackSentStatus(activeDiner.firstName)}</span>
              </div>
            ) : (
              <form
                ref={formRef}
                onSubmit={handleSubmitClapBack}
                className="flex flex-col gap-1"
              >
                <label htmlFor={composerId} className="sr-only">
                  {t.banter.clapBackPlaceholder(activeDiner.firstName)}
                </label>
                <div className="flex items-end gap-2">
                  <textarea
                    ref={composerRef}
                    id={composerId}
                    rows={1}
                    maxLength={140}
                    placeholder={t.banter.clapBackPlaceholder(
                      activeDiner.firstName
                    )}
                    value={clapBackText}
                    onChange={(e) => {
                      setClapBackText(e.target.value);
                      if (clapBackError) setClapBackError(null);
                    }}
                    onPaste={(e) =>
                      handlePlainTextPaste({
                        event: e,
                        currentValue: clapBackText,
                        maxLength: 140,
                        onChange: (next) => {
                          setClapBackText(next);
                          if (clapBackError) setClapBackError(null);
                        },
                        onNonTextRejected: () =>
                          setClapBackError(t.ammo.textOnlyPasteError),
                      })
                    }
                    onDrop={(e) => e.preventDefault()}
                    onCompositionEnd={(e) => {
                      lastCompositionEndRef.current = e.timeStamp;
                    }}
                    onKeyDown={handleComposerKeyDown}
                    className="h-auto max-h-[5lh] min-h-[40px] w-full resize-none rounded-[20px] bg-white px-3.5 py-2 text-[16px] leading-snug text-[#18181B] border border-[#EBE8E2] [field-sizing:content] placeholder:text-[#71717A] focus:border-[#18181B] focus:outline-none sm:text-[14px]"
                  />
                  <button
                    type="submit"
                    disabled={submittingClapBack || !clapBackText.trim()}
                    aria-label={t.banter.clapBackBtn}
                    className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full bg-[#111111] text-white transition-transform active:scale-95 disabled:bg-[#D4D1CA] disabled:text-white"
                  >
                    <ArrowUp className="h-4 w-4 stroke-[2.75]" aria-hidden="true" />
                  </button>
                </div>
                <div className="flex items-center justify-between px-2 text-[11px] text-[#71717A]">
                  <span>
                    {submittingClapBack
                      ? t.banter.aiTyping
                      : t.banter.oneClapBackHint}
                  </span>
                  <span className="tabular-nums">{clapBackText.length}/140</span>
                </div>
                {clapBackError && (
                  <p className="px-2 text-[12px] font-medium text-[#D92D20]">
                    {clapBackError}
                  </p>
                )}
              </form>
            )}
          </div>
        </DrawerContent>
      </Drawer>

      <ModerationMemeModal
        open={memeRejection.open}
        memeUrl={memeRejection.memeUrl}
        message={memeRejection.message}
        tryAgainLabel={t.ammo.tryAgainBtn}
        onTryAgain={() => {
          setMemeRejection({ open: false, memeUrl: null, message: "" });
          analytics.clapBackSent({
        roundNumber: targetRoast?.round_number ?? roundNumber,
        partySize,
        smackLevel,
      });
      setClapBackText("");
          setClapBackError(null);
          setTimeout(() => {
            if (standalone) {
              inlineComposerRef.current?.focus();
            } else {
              composerRef.current?.focus();
            }
          }, 60);
        }}
        onClose={() =>
          setMemeRejection({ open: false, memeUrl: null, message: "" })
        }
      />
    </>
  );
}
