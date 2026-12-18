"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUp,
  AudioLines,
  Camera,
  ChevronDown,
  CornerDownRight,
  Flame,
  MessageCircle,
  Pause,
  Play,
  Share2,
  ShieldAlert,
  SmilePlus,
  Trophy,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";
import { useLocale } from "@/components/LocaleProvider";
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
import type {
  BanterReactionSummary,
  HydratedBanterEvent,
  HydratedDiner,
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
  onOpenReelBuilder?: () => void;
  onPromptSelectDiner: () => void;
  onRefreshState: () => Promise<void>;
  chatOpen?: boolean;
  onChatOpenChange?: (open: boolean) => void;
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
  onOpenReelBuilder,
  onPromptSelectDiner,
  onRefreshState,
  chatOpen,
  onChatOpenChange,
}: BanterTheaterProps) {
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
  const [nowMs, setNowMs] = useState<number | null>(null);

  const banterBodyId = useId();
  const composerId = useId();
  const formRef = useRef<HTMLFormElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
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

  const primaryRoastEvent = useMemo(
    () =>
      [...chronological]
        .reverse()
        .find((ev) => ev.type !== "clap_back") ?? chronological[0],
    [chronological]
  );

  function openChatDrawer(focusComposer = false) {
    shouldFocusComposerRef.current = focusComposer;
    setLastSeenId(latestId);
    setDrawerOpen(true);
  }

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
    try {
      const res = await fetch(`/api/receipts/${slug}/clapback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dinerId: activeDiner.id,
          content: trimmed,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not send Clap Back");
      }
      setClapBackText("");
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
    event: React.KeyboardEvent<HTMLTextAreaElement>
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

      formRef.current?.requestSubmit();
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
          <div className="flex items-center gap-1 pr-1 text-[12px] font-medium text-[#71717A]">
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
              className="max-w-[85%] rounded-2xl bg-[#18181B] px-3.5 py-2.5 text-left text-[14px] leading-[1.45] text-white wrap-break-word [text-wrap:pretty] active:opacity-90"
            >
              {event.content}
            </button>
          ) : (
            <div className="max-w-[85%] rounded-2xl bg-[#18181B] px-3.5 py-2.5 text-[14px] leading-[1.45] text-white wrap-break-word [text-wrap:pretty]">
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

    return (
      <motion.div
        key={event.id}
        layout={mode === "full"}
        initial={{ opacity: 0, y: 6, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 420, damping: 30 }}
        className={`flex items-start gap-2.5 ${
          replyToAuthor ? "ml-3 border-l-2 border-[#EBE8E2] pl-3" : ""
        }`}
      >
        {isHuman ? (
          <span
            aria-hidden="true"
            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EFECE6] text-[12px] font-bold uppercase text-[#18181B]"
          >
            {event.authorName.slice(0, 1)}
          </span>
        ) : (
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white border border-[#EBE8E2]">
            <Image
              src="/logos/icon-full-color.png"
              alt=""
              width={436}
              height={412}
              className="h-4 w-auto"
            />
          </span>
        )}

        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {replyToAuthor && (
            <div className="flex items-center gap-1 text-[11px] font-medium text-[#71717A]">
              <CornerDownRight className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{t.banter.replyingTo(replyTargetLabel)}</span>
            </div>
          )}

          <div className="flex flex-wrap items-baseline gap-1.5 text-[12px]">
            <span className="font-bold text-[#18181B]">{event.authorName}</span>
            {subtitleParts.length > 0 && (
              <span className="text-[#71717A]">
                · {subtitleParts.join(" · ")}
              </span>
            )}
          </div>

          {mode === "preview" ? (
            <button
              type="button"
              onClick={() => openChatDrawer(false)}
              className="block w-full rounded-2xl bg-[#F5F3EF] px-3.5 py-2.5 text-left text-[14px] leading-[1.45] text-[#18181B] wrap-break-word [text-wrap:pretty] active:bg-[#EFECE6] transition-colors"
            >
              {event.content}
            </button>
          ) : (
            <div className="rounded-2xl bg-[#F5F3EF] px-3.5 py-2.5 text-[14px] leading-[1.45] text-[#18181B] wrap-break-word [text-wrap:pretty]">
              {event.content}
            </div>
          )}

          {(reactions.length > 0 || mode === "full") && (
            <div className="mt-0.5 flex flex-wrap items-center gap-1">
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
      : "TabSmack AI";

  const primaryReactions = primaryRoastEvent
    ? getReactionsForEvent(primaryRoastEvent)
    : [];
  const fireReaction = primaryReactions.find((r) => r.emoji === "🔥");
  const skullReaction = primaryReactions.find((r) => r.emoji === "💀");

  const roastCount = useMemo(() => {
    const aiRoasts = chronological.filter((ev) => ev.type !== "clap_back");
    return aiRoasts.length > 0 ? aiRoasts.length : chronological.length;
  }, [chronological]);

  const collapsedSnippet = useMemo(() => {
    const raw =
      primaryRoastEvent?.content ??
      chronological[chronological.length - 1]?.content ??
      "";
    return raw.replace(/\s+/g, " ").replace(/^["“]+|["”]+$/g, "").trim();
  }, [primaryRoastEvent, chronological]);

  return (
    <>
      <section
        id="table-chat-section"
        className="flex flex-col gap-3"
      >
        {/* Collapsible Table Banter Card (Collapsed by Default) */}
        <button
          type="button"
          aria-expanded={isExpanded}
          aria-controls={banterBodyId}
          onClick={() => setIsExpanded((v) => !v)}
          className="flex w-full flex-col rounded-[20px] bg-white px-4 py-3.5 text-left border border-[#F3B8AB] shadow-[0_6px_22px_-4px_rgba(240,78,35,0.14),0_2px_6px_rgba(240,78,35,0.06)] active:scale-[0.99] transition-all duration-150"
        >
          {/* Top Row: Mascot Avatar + Table Banter + LIVE Pill + Open/Close Pill */}
          <span className="flex w-full items-center justify-between gap-2.5">
            <span className="flex min-w-0 items-center gap-2.5">
              <span
                aria-hidden="true"
                className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-[#F3A0A0] text-[18px] leading-none"
              >
                🤖
              </span>
              <span className="truncate text-[18px] font-extrabold tracking-tight text-[#18181B]">
                {t.banter.tableBanterTitle}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#FDECE9] px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-[0.04em] text-[#E04338]">
                <span
                  className="inline-block h-2 w-2 shrink-0 rounded-full bg-[#E5483B]"
                  aria-hidden="true"
                />
                <span>{t.banter.liveBadge}</span>
              </span>
            </span>

            <span className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-[10px] bg-[#F8F7F4] border border-[#E6E3DB] px-3 py-1 text-[13px] font-semibold text-[#18181B]">
              <span>
                {isExpanded ? t.banter.closeCardBtn : t.banter.openCardBtn}
              </span>
              {!isExpanded && unreadCount > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F04E23] px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 text-[#52525B] transition-transform duration-200 ${
                  isExpanded ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </span>
          </span>

          {/* Bottom Teaser Row (Visible When Collapsed) */}
          {!isExpanded && (
            <>
              <span
                aria-hidden="true"
                className="my-3 block h-px w-full bg-[#EFECE6]"
              />
              <span className="flex w-full items-center justify-between gap-3">
                {collapsedSnippet ? (
                  <span className="flex min-w-0 flex-1 items-baseline text-[14.5px] font-normal text-[#27272A]">
                    <span className="shrink-0">&ldquo;</span>
                    <span className="truncate">{collapsedSnippet}</span>
                    <span className="shrink-0">&rdquo;</span>
                  </span>
                ) : (
                  <span className="min-w-0 flex-1 truncate text-[14px] italic text-[#71717A]">
                    {t.banter.aiTyping}
                  </span>
                )}

                <span className="inline-flex shrink-0 items-center gap-1.5 text-[13px] font-medium tabular-nums text-[#78746C]">
                  <AudioLines
                    className="h-4 w-4 text-[#9A958C]"
                    aria-hidden="true"
                  />
                  <span>{t.banter.roastsCount(roastCount)}</span>
                </span>
              </span>
            </>
          )}
        </button>

        {/* Smooth CSS Grid-Rows Collapsible Body */}
        <div
          id={banterBodyId}
          className={`grid transition-[grid-template-rows] duration-300 ease-out ${
            isExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
          }`}
        >
          <div className="overflow-hidden">
            <div className="flex flex-col gap-3.5 pt-0.5">
              {/* 1. Dark Media Audio Player Card (Reels-Inspired) */}
              {tier === "audio_upgrade" && (
                <div
                  id="table-roast-audio-section"
                  className="elev-dark-media rounded-[20px] p-4 text-white"
                >
                  {roastAudioUrl ? (
                    <div className="flex flex-col gap-3">
                      {explicitMode && (
                        <div className="flex items-center">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-white/90 border border-white/10">
                            <ShieldAlert
                              className="h-3.5 w-3.5 text-[#F04E23]"
                              aria-hidden="true"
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

                          <span className="shrink-0 text-[12px] font-medium tabular-nums text-white/65">
                            1:24
                          </span>
                        </div>
                      </div>

                      {/* Bottom Utility Strip */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {primaryRoastEvent && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                void handleToggleReaction(primaryRoastEvent, "🔥")
                              }
                              className="inline-flex min-h-[30px] items-center gap-1 rounded-full bg-white/10 px-2.5 text-[12px] font-medium text-white/90 border border-white/10 hover:bg-white/15 active:scale-95 transition-transform"
                            >
                              <span>🔥</span>
                              <span className="tabular-nums">
                                {fireReaction?.count ?? 0}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleToggleReaction(primaryRoastEvent, "💀")
                              }
                              className="inline-flex min-h-[30px] items-center gap-1 rounded-full bg-white/10 px-2.5 text-[12px] font-medium text-white/90 border border-white/10 hover:bg-white/15 active:scale-95 transition-transform"
                            >
                              <span>💀</span>
                              <span className="tabular-nums">
                                {skullReaction?.count ?? 0}
                              </span>
                            </button>
                          </>
                        )}

                        {superlatives.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setSuperlativesOpen(true);
                              openChatDrawer(false);
                            }}
                            className="inline-flex min-h-[30px] items-center gap-1 rounded-full bg-white/10 px-2.5 text-[12px] font-medium text-white/90 border border-white/10 hover:bg-white/15 active:scale-95 transition-transform"
                          >
                            <Trophy
                              className="h-3.5 w-3.5 text-amber-400"
                              aria-hidden="true"
                            />
                            <span>
                              {t.banter.awardsCount(superlatives.length)}
                            </span>
                          </button>
                        )}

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
                          aria-label={t.banter.shareBtn}
                          onClick={onShareAudio}
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-full bg-white/10 px-2.5 text-[12px] font-medium text-white/90 border border-white/10 hover:bg-white/15 active:scale-95 transition-transform"
                        >
                          <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {sharingAudio ? "..." : t.banter.shareBtn}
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
              )}

              {/* Utility Pills when not Audio Upgrade (Free / Text Upgrade) */}
              {tier !== "audio_upgrade" && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {tier === "free" && (
                    <button
                      type="button"
                      onClick={onOpenUpgrade}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[#18181B] px-3.5 text-[12px] font-semibold text-white active:scale-[0.98] transition-transform"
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
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-white px-3 text-[12px] font-medium text-[#18181B] border border-[#EBE8E2] active:scale-[0.98] transition-transform"
                    >
                      <Trophy
                        className="h-3.5 w-3.5 text-[#71717A]"
                        aria-hidden="true"
                      />
                      <span>{t.banter.awardsCount(superlatives.length)}</span>
                    </button>
                  )}
                  {onOpenReelBuilder && chronological.length > 0 && (
                    <button
                      type="button"
                      onClick={onOpenReelBuilder}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-white px-3 text-[12px] font-medium text-[#18181B] border border-[#EBE8E2] active:scale-[0.98] transition-transform"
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

              {/* 2. Threads-Style Roast Feed */}
              <div className="flex flex-col gap-3 rounded-[20px] bg-white p-4 border border-[#EBE8E2] shadow-[0_1px_3px_rgba(24,24,27,0.04)]">
                {chronological.length > 2 && (
                  <button
                    type="button"
                    onClick={() => openChatDrawer(false)}
                    className="self-start pl-10 text-left text-[12px] font-medium text-[#71717A] hover:text-[#18181B]"
                  >
                    {t.banter.viewEarlier(chronological.length - 2)}
                  </button>
                )}

                <AnimatePresence initial={false}>
                  {previewItems.map((item) => renderThreadsRow(item, "preview"))}
                </AnimatePresence>

                {/* 3. Full-Width Clap Back CTA */}
                <div className="pt-1">
                  {activeDiner && !activeDiner.clapBackUsed ? (
                    <button
                      type="button"
                      onClick={() => openChatDrawer(true)}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-white px-4 text-[13px] font-semibold text-[#18181B] border border-[#EBE8E2] hover:bg-[#FAF9F6] active:scale-[0.98] transition-transform"
                    >
                      <MessageCircle className="h-4 w-4 text-[#18181B]" aria-hidden="true" />
                      <span>{t.banter.clapBackAt(personaName)}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openChatDrawer(false)}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-white px-4 text-[13px] font-semibold text-[#18181B] border border-[#EBE8E2] hover:bg-[#FAF9F6] active:scale-[0.98] transition-transform"
                    >
                      <SmilePlus className="h-4 w-4 text-[#71717A]" aria-hidden="true" />
                      <span>{t.banter.reactBtn}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DrawerContent
          className="h-[85dvh] max-h-[88dvh] bg-[#FAF9F6] text-[#18181B] border-[#EBE8E2]"
          handleClassName="bg-[#D4D1CA]"
        >
          <DrawerHeader className="shrink-0 border-b border-[#F0EDE8] bg-white pb-3 text-center">
            <div className="flex items-center justify-center gap-2">
              <DrawerTitle className="text-[16px] font-bold text-[#18181B] [text-wrap:balance]">
                {t.banter.drawerTitle}
              </DrawerTitle>
              {tier !== "free" && explicitMode && (
                <span className="inline-flex min-h-[24px] items-center gap-1 rounded-full bg-[#18181B] px-2 text-[10.5px] font-extrabold tracking-wider text-white">
                  {t.explicitMode.badgeShort}
                </span>
              )}
            </div>
            <DrawerDescription className="text-[12px] text-[#71717A]">
              {t.banter.messagesCount(chronological.length)}
              {upgradedByName ? ` · ${t.banter.upgradedBy(upgradedByName)}` : ""}
            </DrawerDescription>

            {superlatives.length > 0 && (
              <div className="mt-2 flex flex-col items-center">
                <button
                  type="button"
                  onClick={() => setSuperlativesOpen((v) => !v)}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-[#FAF9F6] px-3 text-[12px] font-medium text-[#18181B] border border-[#EBE8E2] active:scale-[0.98]"
                >
                  <Trophy className="h-3.5 w-3.5 text-[#71717A]" aria-hidden="true" />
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
                        className="flex items-start gap-2 rounded-2xl bg-[#FAF9F6] px-3 py-2 text-[12px] border border-[#EBE8E2]"
                      >
                        <Trophy
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F04E23]"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-[#18181B]">
                            {award.awardTitle}: {award.dinerName}
                          </p>
                          <p className="text-[#71717A]">{award.reason}</p>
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
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-white px-4 py-4"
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
            className="shrink-0 border-t border-[#F0EDE8] bg-[#FAF9F6] px-4 pt-2.5 pb-[max(1rem,env(safe-area-inset-bottom,0px))]"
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
                    onChange={(e) => setClapBackText(e.target.value)}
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
              </form>
            )}
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}
