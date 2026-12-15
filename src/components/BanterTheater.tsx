"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUp,
  CornerDownRight,
  Flame,
  Headphones,
  MessageCircle,
  Pause,
  Share2,
  ShieldAlert,
  SmilePlus,
  Sparkles,
  Trophy,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";
import { ExplicitModeConfirmModal } from "@/components/ExplicitModeConfirmModal";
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
  upgradedByDinerId: number | null;
  explicitMode: boolean;
  smackLevel: number;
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
  upgradedByDinerId,
  explicitMode,
  smackLevel,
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
  onPromptSelectDiner,
  onRefreshState,
  chatOpen,
  onChatOpenChange,
}: BanterTheaterProps) {
  const { t } = useLocale();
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
  const [confirm18Open, setConfirm18Open] = useState(false);
  const [updatingExplicitMode, setUpdatingExplicitMode] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);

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

  function renderMessageRow(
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
          <div className="flex items-center gap-1 pr-2 text-[11px] font-medium text-[#6E6E73]">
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
              className="max-w-[82%] rounded-[18px] rounded-br-[4px] bg-[#29292f] px-3.5 py-2 text-left text-[14px] leading-snug text-white wrap-break-word [text-wrap:pretty] active:opacity-90"
            >
              {event.content}
            </button>
          ) : (
            <div className="max-w-[82%] rounded-[18px] rounded-br-[4px] bg-[#29292f] px-3.5 py-2 text-[14px] leading-snug text-white wrap-break-word [text-wrap:pretty]">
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
                    className={`inline-flex min-h-[26px] items-center gap-1 rounded-full px-2 text-[11px] font-medium tabular-nums transition-transform active:scale-95 ${
                      mine
                        ? "bg-[#29292f] text-white shadow-2xs"
                        : "bg-[#F2F2F7] text-[#1C1C1E] ring-1 ring-black/[0.08]"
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
                  className="inline-flex min-h-[26px] min-w-[26px] items-center justify-center rounded-full bg-[#F2F2F7] text-[#6E6E73] ring-1 ring-black/[0.06] hover:text-[#141416] active:scale-95"
                >
                  <SmilePlus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {pickerOpen && (
            <div className="flex items-center gap-0.5 rounded-full bg-white px-1.5 py-1 shadow-[0_4px_20px_rgba(0,0,0,0.12)] ring-1 ring-black/[0.08]">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  aria-label={`${t.banter.reactBtn} ${emoji}`}
                  onClick={() => void handleToggleReaction(event, emoji)}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-lg transition-transform hover:bg-[#F2F2F7] active:scale-90"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </motion.div>
      );
    }

    const metaParts = [event.authorName, contextLabel, relTime].filter(Boolean);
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
        className={`flex flex-col gap-1 ${
          replyToAuthor ? "ml-2 border-l-2 border-[#D1D1D6] pl-2.5" : ""
        }`}
      >
        {replyToAuthor && (
          <div className="flex items-center gap-1 pl-9 text-[11px] font-medium text-[#6E6E73]">
            <CornerDownRight className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>{t.banter.replyingTo(replyTargetLabel)}</span>
          </div>
        )}

        <div className="pl-9 text-[11px] font-medium text-[#6E6E73]">
          {metaParts.join(" · ")}
        </div>

        <div className="flex items-end gap-2">
          {isHuman ? (
            <span
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#D1D1D6] text-[11px] font-semibold uppercase text-[#3A3A3C]"
            >
              {event.authorName.slice(0, 1)}
            </span>
          ) : (
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F2F2F7] ring-1 ring-black/[0.08]">
              <Image
                src="/logos/icon-full-color.png"
                alt=""
                width={436}
                height={412}
                className="h-3.5 w-auto"
              />
            </span>
          )}

          <div className="min-w-0 max-w-[85%]">
            {mode === "preview" ? (
              <button
                type="button"
                onClick={() => openChatDrawer(false)}
                className="block w-full rounded-[18px] rounded-bl-[4px] bg-[#E9E9EB] px-3.5 py-2 text-left text-[14px] leading-snug text-[#141416] line-clamp-3 wrap-break-word [text-wrap:pretty] active:bg-[#DEDEE1]"
              >
                {event.content}
              </button>
            ) : (
              <div className="rounded-[18px] rounded-bl-[4px] bg-[#E9E9EB] px-3.5 py-2 text-[14px] leading-snug text-[#141416] wrap-break-word [text-wrap:pretty]">
                {event.content}
              </div>
            )}
          </div>
        </div>

        {(reactions.length > 0 || mode === "full") && (
          <div className="mt-0.5 flex flex-wrap items-center gap-1 pl-9">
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
                  className={`inline-flex min-h-[26px] items-center gap-1 rounded-full px-2 text-[11px] font-medium tabular-nums transition-transform active:scale-95 ${
                    mine
                      ? "bg-[#29292f] text-white shadow-2xs"
                      : "bg-[#F2F2F7] text-[#1C1C1E] ring-1 ring-black/[0.08]"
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
                className="inline-flex min-h-[26px] min-w-[26px] items-center justify-center rounded-full bg-[#F2F2F7] text-[#6E6E73] ring-1 ring-black/[0.06] hover:text-[#141416] active:scale-95"
              >
                <SmilePlus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {pickerOpen && (
          <div className="mt-1 ml-9 inline-flex self-start items-center gap-0.5 rounded-full bg-white px-1.5 py-1 shadow-[0_4px_20px_rgba(0,0,0,0.12)] ring-1 ring-black/[0.08]">
            {REACTION_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                aria-label={`${t.banter.reactBtn} ${emoji}`}
                onClick={() => void handleToggleReaction(event, emoji)}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-lg transition-transform hover:bg-[#F2F2F7] active:scale-90"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}
      </motion.div>
    );
  }

  const personaName =
    tier !== "free"
      ? getPersonaMetaById(selectedPersona, roastLocale).name
      : null;

  const canEditRoastSettings =
    isHostView ||
    (activeDiner !== undefined &&
      upgradedByDinerId !== null &&
      activeDiner.id === upgradedByDinerId);
  const canToggleExplicitMode = tier !== "free" && canEditRoastSettings;

  async function saveExplicitModeSetting(nextValue: boolean) {
    if (updatingExplicitMode) return;
    setUpdatingExplicitMode(true);
    try {
      const res = await fetch(`/api/receipts/${slug}/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          explicitMode: nextValue,
          dinerId: activeDiner?.id ?? null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not update 18+ mode");
      }
      toast.success(
        nextValue
          ? t.explicitMode.enabledToast
          : t.explicitMode.disabledToast
      );
      await onRefreshState();
      if (data.shouldRegenerateAudio) {
        onGenerateUpgradedRoast();
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not update 18+ mode"
      );
    } finally {
      setUpdatingExplicitMode(false);
    }
  }

  async function saveSmackLevelSetting(nextLevel: number) {
    if (updatingExplicitMode || nextLevel === smackLevel) return;
    setUpdatingExplicitMode(true);
    try {
      const res = await fetch(`/api/receipts/${slug}/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          smackLevel: nextLevel,
          dinerId: activeDiner?.id ?? null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not update roast level");
      }
      await onRefreshState();
      if (data.shouldRegenerateAudio) {
        onGenerateUpgradedRoast();
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not update roast level"
      );
    } finally {
      setUpdatingExplicitMode(false);
    }
  }

  return (
    <>
      <section className="elev-chat overflow-hidden rounded-2xl text-[#141416]">
        <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] bg-[#F8F8FA] px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              className="inline-block h-2 w-2 shrink-0 rounded-full bg-[#16A34A]"
              aria-hidden="true"
            />
            <span className="text-[12px] font-semibold text-[#6E6E73]">
              {t.banter.liveFeedLabel}
            </span>
            {personaName && (
              <span className="inline-flex items-center gap-1 truncate rounded-full bg-[#E9E9EB] px-2 py-0.5 text-[10px] font-medium text-[#3A3A3C]">
                <Sparkles
                  className="h-2.5 w-2.5 shrink-0 text-[#D94126]"
                  aria-hidden="true"
                />
                <span className="truncate">{personaName}</span>
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => openChatDrawer(false)}
            className="inline-flex min-h-[30px] shrink-0 items-center gap-1.5 rounded-full bg-white px-3 text-[12px] font-semibold text-[#ff4c2d] ring-1 ring-black/[0.08] transition-colors hover:bg-[#F2F2F7] active:scale-[0.98]"
          >
            <MessageCircle
              className="h-3.5 w-3.5 text-[#ff4c2d]"
              aria-hidden="true"
            />
            <span>{t.banter.chatBtn(chronological.length)}</span>
            {unreadCount > 0 && (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#ff4c2d] px-1 text-[10px] font-bold text-white">
                {unreadCount}
              </span>
            )}
          </button>
        </div>

        {tier === "audio_upgrade" && (
          <div className="flex flex-col gap-2 border-b border-black/[0.06] bg-[#F8F8FA]/60 px-4 py-2.5">
            {roastAudioUrl ? (
              <div className="flex flex-col gap-1.5">
                {explicitMode && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#141416] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                      <ShieldAlert
                        className="h-3 w-3 text-[#FF4D2E]"
                        aria-hidden="true"
                      />
                      <span>{t.explicitMode.audioWarningBadge}</span>
                    </span>
                    <span className="text-[11px] text-[#6E6E73]">
                      {t.explicitMode.audioVolumeHint}
                    </span>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onToggleRoastAudio}
                    className="flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-full bg-[#ff4c2d12] px-3.5 text-[13px] font-semibold text-[#ff4c2d] shadow-[0_0_2px_#ff4c2d] transition-transform active:scale-[0.98]"
                  >
                    {isPlayingRoast ? (
                      <>
                        <Pause className="h-4 w-4 fill-current" />
                        <span>{t.banter.pauseAudio}</span>
                      </>
                    ) : isHostView ? (
                      <>
                        <Volume2 className="h-4 w-4" />
                        <span>{t.banter.playTableRoast}</span>
                      </>
                    ) : (
                      <>
                        <Headphones className="h-4 w-4" />
                        <span>{t.banter.listenOnPhone}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={sharingAudio}
                    aria-label={t.banter.shareBtn}
                    onClick={onShareAudio}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#E9E9EB] px-3 text-[12px] font-medium text-[#141416] active:scale-[0.98]"
                  >
                    <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{sharingAudio ? "..." : t.banter.shareBtn}</span>
                  </button>
                </div>
              </div>
            ) : (
              isHostView && (
                <button
                  type="button"
                  disabled={generatingRoast}
                  onClick={onGenerateUpgradedRoast}
                  className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full bg-[#ff4c2d12] px-4 text-[13px] font-semibold text-[#ff4c2d] shadow-[0_0_2px_#ff4c2d] disabled:opacity-60"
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

        <div className="flex flex-col gap-2.5 px-4 py-3.5 text-left">
          {chronological.length > 2 && (
            <button
              type="button"
              onClick={() => openChatDrawer(false)}
              className="self-start pl-9 text-left text-[11px] font-medium text-[#6E6E73] hover:text-[#141416]"
            >
              {t.banter.viewEarlier(chronological.length - 2)}
            </button>
          )}

          <AnimatePresence initial={false}>
            {previewItems.map((item) => renderMessageRow(item, "preview"))}
          </AnimatePresence>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] bg-[#F8F8FA] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {tier === "free" && (
              <button
                type="button"
                onClick={onOpenUpgrade}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-white px-3 text-[12px] font-medium text-[#141416] ring-1 ring-black/[0.08] hover:bg-[#F2F2F7] active:scale-[0.98]"
              >
                <Flame className="h-3.5 w-3.5 text-[#D94126]" aria-hidden="true" />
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
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-white px-3 text-[12px] font-medium text-[#141416] ring-1 ring-black/[0.08] hover:bg-[#F2F2F7] active:scale-[0.98]"
              >
                <Trophy className="h-3.5 w-3.5 text-[#6E6E73]" aria-hidden="true" />
                <span>{t.banter.awardsCount(superlatives.length)}</span>
              </button>
            )}
          </div>

          {activeDiner && !activeDiner.clapBackUsed ? (
            <button
              type="button"
              onClick={() => openChatDrawer(true)}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[#ff4c2d12] px-3.5 text-[12px] font-semibold text-[#ff4c2d] shadow-[0_0_2px_#ff4c2d] active:scale-[0.98] transition-transform duration-150"
            >
              <span>{t.banter.clapBackBtn}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openChatDrawer(false)}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-white px-3 text-[12px] font-medium text-[#141416] ring-1 ring-black/[0.08] hover:bg-[#F2F2F7] active:scale-[0.98]"
            >
              <SmilePlus className="h-3.5 w-3.5 text-[#6E6E73]" aria-hidden="true" />
              <span>{t.banter.reactBtn}</span>
            </button>
          )}
        </div>
      </section>

      <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DrawerContent
          className="h-[85dvh] max-h-[88dvh] bg-white text-[#141416] ring-black/[0.08]"
          handleClassName="bg-[#C7C7CC]"
        >
          <DrawerHeader className="shrink-0 border-b border-black/[0.07] bg-[#F8F8FA] pb-3 text-center">
            <div className="flex items-center justify-center gap-2">
              <DrawerTitle className="text-[15px] font-semibold text-[#141416] [text-wrap:balance]">
                {t.banter.drawerTitle}
              </DrawerTitle>
              {canToggleExplicitMode ? (
                <button
                  type="button"
                  role="switch"
                  aria-checked={explicitMode}
                  aria-label={t.explicitMode.toggleLabel}
                  disabled={updatingExplicitMode}
                  onClick={() => {
                    if (explicitMode) {
                      void saveExplicitModeSetting(false);
                    } else {
                      setConfirm18Open(true);
                    }
                  }}
                  className={`inline-flex min-h-[26px] items-center gap-1 rounded-full px-2.5 text-[11px] font-extrabold tracking-wider transition-colors active:scale-95 disabled:opacity-60 ${
                    explicitMode
                      ? "bg-[#FF4D2E] text-white shadow-xs"
                      : "bg-[#E9E9EB] text-[#6E6E73] ring-1 ring-black/[0.08]"
                  }`}
                >
                  <span>{t.explicitMode.badgeShort}</span>
                </button>
              ) : (
                tier !== "free" &&
                explicitMode && (
                  <span className="inline-flex min-h-[24px] items-center gap-1 rounded-full bg-[#141416] px-2 text-[10.5px] font-extrabold tracking-wider text-white">
                    {t.explicitMode.badgeShort}
                  </span>
                )
              )}
            </div>
            <DrawerDescription className="text-[12px] text-[#6E6E73]">
              {t.banter.messagesCount(chronological.length)}
              {upgradedByName ? ` · ${t.banter.upgradedBy(upgradedByName)}` : ""}
            </DrawerDescription>

            {canEditRoastSettings && (
              <div className="mt-2.5 flex flex-col gap-2 rounded-2xl bg-white p-2.5 text-left ring-1 ring-black/[0.07]">
                <div className="grid grid-cols-4 gap-1">
                  {t.scanner.smackLevels.map((item) => {
                    const active = smackLevel === item.level;
                    return (
                      <button
                        key={item.level}
                        type="button"
                        disabled={updatingExplicitMode || generatingRoast}
                        onClick={() => void saveSmackLevelSetting(item.level)}
                        className={`min-h-[30px] rounded-full px-1.5 text-[11px] font-bold transition-colors active:scale-95 disabled:opacity-60 ${
                          active
                            ? "bg-[#FF4D2E] text-white"
                            : "bg-[#F2F2F7] text-[#6E6E73] hover:text-[#141416]"
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-black/[0.06] pt-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <ShieldAlert
                        className={`h-3.5 w-3.5 shrink-0 ${
                          tier === "free" ? "text-[#9C988F]" : "text-[#FF4D2E]"
                        }`}
                        aria-hidden="true"
                      />
                      <span
                        className={`text-[11.5px] font-bold ${
                          tier === "free" ? "text-[#6E6E73]" : "text-[#141416]"
                        }`}
                      >
                        {t.explicitMode.toggleLabel}
                      </span>
                      <span className="rounded-full bg-[#141416] px-1.5 py-0.5 text-[9px] font-extrabold tracking-wider text-white">
                        {t.explicitMode.badgeShort}
                      </span>
                    </div>
                    {tier === "free" && (
                      <p className="mt-0.5 text-[10.5px] text-[#6E6E73]">
                        {t.explicitMode.requiresUpgrade}
                      </p>
                    )}
                  </div>
                  {tier === "free" ? (
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerOpen(false);
                        onOpenUpgrade();
                      }}
                      className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-full bg-[#FF4D2E] px-2.5 text-[11px] font-bold text-white shadow-xs transition-transform active:scale-95"
                    >
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      <span>{t.explicitMode.upgradeBtn}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={explicitMode}
                      aria-label={t.explicitMode.toggleLabel}
                      disabled={updatingExplicitMode}
                      onClick={() => {
                        if (explicitMode) {
                          void saveExplicitModeSetting(false);
                        } else {
                          setConfirm18Open(true);
                        }
                      }}
                      className={`inline-flex min-h-[26px] shrink-0 items-center rounded-full px-2.5 text-[11px] font-extrabold tracking-wider transition-colors active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 ${
                        explicitMode
                          ? "bg-[#FF4D2E] text-white shadow-xs"
                          : "bg-[#E9E9EB] text-[#6E6E73] ring-1 ring-black/[0.08]"
                      }`}
                    >
                      {explicitMode ? "ON" : "OFF"}
                    </button>
                  )}
                </div>
              </div>
            )}

            {superlatives.length > 0 && (
              <div className="mt-2 flex flex-col items-center">
                <button
                  type="button"
                  onClick={() => setSuperlativesOpen((v) => !v)}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-white px-3 text-[12px] font-medium text-[#141416] ring-1 ring-black/[0.08] active:scale-[0.98]"
                >
                  <Trophy className="h-3.5 w-3.5 text-[#6E6E73]" aria-hidden="true" />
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
                        className="flex items-start gap-2 rounded-2xl bg-white px-3 py-2 text-[12px] ring-1 ring-black/[0.06]"
                      >
                        <Trophy
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6E6E73]"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-[#141416]">
                            {award.awardTitle}: {award.dinerName}
                          </p>
                          <p className="text-[#6E6E73]">{award.reason}</p>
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
            className="flex-1 overflow-y-auto overscroll-contain bg-white px-4 py-4"
          >
            <div className="flex flex-col gap-3">
              {threadedItems.map((item) => renderMessageRow(item, "full"))}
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

          <div className="shrink-0 border-t border-black/[0.07] bg-[#F8F8FA] px-4 pt-2.5 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
            {!activeDiner ? (
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onPromptSelectDiner();
                }}
                className="flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#29292f] px-4 text-[13px] font-semibold text-white active:scale-[0.98]"
              >
                {t.banter.pickNameBtn}
              </button>
            ) : activeDiner.clapBackUsed ? (
              <div className="flex items-center justify-between gap-2 rounded-full bg-[#E9E9EB] px-4 py-2 text-[12px] text-[#6E6E73]">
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
                    className="h-auto max-h-[5lh] min-h-[40px] w-full resize-none rounded-[20px] bg-white px-3.5 py-2 text-[14px] leading-snug text-[#141416] ring-1 ring-[#D1D1D6] [field-sizing:content] placeholder:text-[#8E8E93] focus:ring-[#8E8E93] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={submittingClapBack || !clapBackText.trim()}
                    aria-label={t.banter.clapBackBtn}
                    className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full bg-[#29292f] text-white transition-transform active:scale-95 disabled:bg-[#D1D1D6] disabled:text-white"
                  >
                    <ArrowUp className="h-4 w-4 stroke-[2.75]" aria-hidden="true" />
                  </button>
                </div>
                <div className="flex items-center justify-between px-2 text-[11px] text-[#6E6E73]">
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
          <ExplicitModeConfirmModal
            open={confirm18Open}
            onConfirm={() => {
              setConfirm18Open(false);
              void saveExplicitModeSetting(true);
            }}
            onCancel={() => {
              setConfirm18Open(false);
            }}
          />
        </DrawerContent>
      </Drawer>
    </>
  );
}
