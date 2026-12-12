"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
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
  SmilePlus,
  Sparkles,
  Trophy,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { getPersonaMetaById } from "@/lib/personas";
import type {
  BanterReactionSummary,
  HydratedBanterEvent,
  HydratedDiner,
} from "@/lib/receipt-data";
import type { TableSuperlative } from "@/db/schema";

const REACTION_EMOJIS = ["💀", "🔥", "😂", "🧢"] as const;
type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

const DINER_AVATAR_PALETTE = [
  "bg-[#F97316] text-white",
  "bg-[#8B5CF6] text-white",
  "bg-[#0EA5E9] text-white",
  "bg-[#10B981] text-white",
  "bg-[#EC4899] text-white",
  "bg-[#EAB308] text-[#141416]",
] as const;

function getDinerAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return DINER_AVATAR_PALETTE[Math.abs(hash) % DINER_AVATAR_PALETTE.length];
}

function getEventBadge(type: HydratedBanterEvent["type"]): {
  label: string;
  className: string;
} {
  switch (type) {
    case "table_roast":
      return {
        label: "🎤 Roast",
        className: "bg-[#FF4D2E]/18 text-[#FF8A75]",
      };
    case "mic_drop":
      return {
        label: "⚡ Mic Drop",
        className: "bg-[#FF4D2E]/25 text-[#FF6B52]",
      };
    case "cash_roast":
      return {
        label: "💵 Cash Alert",
        className: "bg-[#16A34A]/22 text-[#4ADE80]",
      };
    case "unclaimed_interrogation":
      return {
        label: "👀 Unclaimed",
        className: "bg-amber-500/20 text-amber-300",
      };
    case "collections_notice":
      return {
        label: "⚖️ Collections",
        className: "bg-rose-500/20 text-rose-300",
      };
    case "clap_back":
      return {
        label: "💬 Clap Back",
        className: "bg-white/12 text-[#F7F6F2]/85",
      };
  }
}

function formatRelativeTime(iso: string, nowMs: number | null): string {
  if (nowMs === null) return "";
  const createdMs = Date.parse(iso);
  if (!Number.isFinite(createdMs)) return "";
  const diffSec = Math.max(0, Math.floor((nowMs - createdMs) / 1000));
  if (diffSec < 45) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

interface ThreadedBanterItem {
  event: HydratedBanterEvent;
  replyToAuthor: string | null;
}

export interface BanterTheaterProps {
  slug: string;
  tier: "free" | "text_upgrade" | "audio_upgrade";
  selectedPersona: string;
  upgradedByName: string | null;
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
}

export function BanterTheater({
  slug,
  tier,
  selectedPersona,
  upgradedByName,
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
}: BanterTheaterProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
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

  const composerId = useId();
  const formRef = useRef<HTMLFormElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const shouldFocusComposerRef = useRef(false);
  const lastCompositionEndRef = useRef<number | null>(null);

  // Chronological order (oldest -> newest)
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

  // Clear optimistic reaction overrides whenever server state refreshes
  useEffect(() => {
    setOptimisticReactions({});
  }, [banter]);

  // Client-only relative clock to avoid SSR hydration mismatches
  useEffect(() => {
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(interval);
  }, []);

  // Mark seen and auto-scroll to newest message when drawer opens or new messages arrive
  useEffect(() => {
    if (!drawerOpen) return;
    setLastSeenId(latestId);
    const frame = window.requestAnimationFrame(() => {
      threadEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
      if (shouldFocusComposerRef.current) {
        shouldFocusComposerRef.current = false;
        composerRef.current?.focus();
      }
    });
    return () => window.cancelAnimationFrame(frame);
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

  async function handleToggleReaction(
    event: HydratedBanterEvent,
    emoji: ReactionEmoji
  ) {
    if (!activeDiner) {
      toast("Pick your name below to react to roasts");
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
    const badge = getEventBadge(event.type);
    const relTime = formatRelativeTime(event.createdAt, nowMs);
    const reactions = getReactionsForEvent(event);
    const pickerOpen = mode === "full" && openPickerEventId === event.id;

    // Outgoing bubble ("You" — right-aligned like iMessage)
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
          <div className="flex items-center gap-1.5 pr-1 text-[11px]">
            {relTime && <span className="text-[#9C988F]">{relTime}</span>}
            <span className="font-bold text-[#FF8A75]">You • Clap Back</span>
          </div>

          {mode === "preview" ? (
            <button
              type="button"
              onClick={() => openChatDrawer(false)}
              className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[#FF4D2E] px-3.5 py-2.5 text-left text-[13.5px] font-medium leading-snug text-white shadow-sm wrap-break-word [text-wrap:pretty] active:scale-[0.99]"
            >
              {event.content}
            </button>
          ) : (
            <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[#FF4D2E] px-3.5 py-2.5 text-[13.5px] font-medium leading-snug text-white shadow-sm wrap-break-word [text-wrap:pretty]">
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
                    className={`inline-flex min-h-[28px] items-center gap-1 rounded-full px-2 text-[11px] font-semibold tabular-nums transition-transform active:scale-95 ${
                      mine
                        ? "bg-[#FF4D2E]/30 text-white ring-1 ring-[#FF4D2E]"
                        : "bg-white/[0.08] text-[#F7F6F2]/85 ring-1 ring-white/10"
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
                  aria-label="React to message"
                  onClick={() =>
                    setOpenPickerEventId((prev) =>
                      prev === event.id ? null : event.id
                    )
                  }
                  className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-full bg-white/[0.06] text-[#9C988F] ring-1 ring-white/10 hover:text-[#F7F6F2] active:scale-95"
                >
                  <SmilePlus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {pickerOpen && (
            <div className="flex items-center gap-1 rounded-2xl bg-[#222327] p-1 shadow-lg ring-1 ring-white/15">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  aria-label={`React with ${emoji}`}
                  onClick={() => void handleToggleReaction(event, emoji)}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-lg transition-transform hover:bg-white/10 active:scale-90"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </motion.div>
      );
    }

    // Left-aligned message (TabSmack AI / Persona OR another Friend's Clap Back)
    return (
      <motion.div
        key={event.id}
        layout={mode === "full"}
        initial={{ opacity: 0, y: 6, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 420, damping: 30 }}
        className={`flex flex-col gap-1 ${replyToAuthor ? "pl-3 border-l-2 border-[#FF4D2E]/40" : ""}`}
      >
        {replyToAuthor && (
          <div className="flex items-center gap-1 text-[11px] font-semibold text-[#FF8A75]">
            <CornerDownRight className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>
              Replying to{" "}
              {activeDiner &&
              replyToAuthor.trim().toLowerCase() ===
                activeDiner.firstName.trim().toLowerCase()
                ? "you"
                : replyToAuthor}
            </span>
          </div>
        )}

        <div className="flex items-start gap-2.5">
          {/* Speaker Avatar */}
          {isHuman ? (
            <span
              aria-hidden="true"
              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold uppercase shadow-xs ${getDinerAvatarColor(
                event.authorName
              )}`}
            >
              {event.authorName.slice(0, 1)}
            </span>
          ) : (
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/[0.08] ring-1 ring-white/15">
              <Image
                src="/logos/icon-full-color.png"
                alt=""
                width={436}
                height={412}
                className="h-3.5 w-auto"
              />
            </span>
          )}

          <div className="min-w-0 flex-1">
            {/* Speaker Name + Badge + Relative Time */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-bold text-[#F7F6F2]">
                {event.authorName}
              </span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${badge.className}`}
              >
                {badge.label}
              </span>
              {relTime && <span className="text-[#9C988F]">{relTime}</span>}
            </div>

            {/* Bubble */}
            {mode === "preview" ? (
              <button
                type="button"
                onClick={() => openChatDrawer(false)}
                className={`mt-1 block w-full rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-left text-[13.5px] leading-relaxed wrap-break-word [text-wrap:pretty] active:scale-[0.99] ${
                  isHuman
                    ? "bg-[#272422] text-[#F7F6F2] ring-1 ring-[#FF4D2E]/30"
                    : "bg-white/[0.07] text-[#F7F6F2] ring-1 ring-white/10 line-clamp-3"
                }`}
              >
                {event.content}
              </button>
            ) : (
              <div
                className={`mt-1 rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-[13.5px] leading-relaxed wrap-break-word [text-wrap:pretty] ${
                  isHuman
                    ? "bg-[#272422] text-[#F7F6F2] ring-1 ring-[#FF4D2E]/30"
                    : "bg-white/[0.08] text-[#F7F6F2] ring-1 ring-white/10"
                }`}
              >
                {event.content}
              </div>
            )}

            {/* Reactions Bar */}
            {(reactions.length > 0 || mode === "full") && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1">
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
                      className={`inline-flex min-h-[28px] items-center gap-1 rounded-full px-2 text-[11px] font-semibold tabular-nums transition-transform active:scale-95 ${
                        mine
                          ? "bg-[#FF4D2E]/30 text-white ring-1 ring-[#FF4D2E]"
                          : "bg-white/[0.08] text-[#F7F6F2]/85 ring-1 ring-white/10"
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
                    aria-label="React to message"
                    onClick={() =>
                      setOpenPickerEventId((prev) =>
                        prev === event.id ? null : event.id
                      )
                    }
                    className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-full bg-white/[0.06] text-[#9C988F] ring-1 ring-white/10 hover:text-[#F7F6F2] active:scale-95"
                  >
                    <SmilePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}

            {pickerOpen && (
              <div className="mt-1.5 inline-flex items-center gap-1 rounded-2xl bg-[#222327] p-1 shadow-lg ring-1 ring-white/15">
                {REACTION_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    aria-label={`React with ${emoji}`}
                    onClick={() => void handleToggleReaction(event, emoji)}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-lg transition-transform hover:bg-white/10 active:scale-90"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </motion.div>
    );
  }

  const personaName =
    tier !== "free" ? getPersonaMetaById(selectedPersona).name : null;

  return (
    <>
      {/* Hybrid Non-Scrolling Inline Preview Card */}
      <section className="rounded-2xl bg-[#141416] p-4 text-[#F7F6F2] shadow-lg ring-1 ring-white/10">
        {/* Header Bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <Image
              src="/logos/icon-full-color.png"
              alt=""
              width={436}
              height={412}
              className="h-3.5 w-auto shrink-0"
            />
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9C988F]">
              TABLE ROAST FEED
            </span>
            {personaName && (
              <span className="inline-flex items-center gap-1 truncate rounded-full bg-[#FF4D2E]/20 px-2 py-0.5 text-[10px] font-bold text-[#FF8A75]">
                <Sparkles className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{personaName}</span>
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => openChatDrawer(false)}
            className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-full bg-white/[0.09] px-3 text-[11px] font-bold text-[#F7F6F2] ring-1 ring-white/12 transition-colors hover:bg-white/[0.15] active:scale-[0.98]"
          >
            <MessageCircle className="h-3.5 w-3.5 text-[#FF4D2E]" aria-hidden="true" />
            <span>Open Chat ({chronological.length})</span>
            {unreadCount > 0 && (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FF4D2E] px-1 text-[10px] font-extrabold text-white">
                {unreadCount}
              </span>
            )}
          </button>
        </div>

        {/* Compact Audio Bar on Inline Card (Upgraded Audio Tables) */}
        {tier === "audio_upgrade" && (
          <div className="mt-2.5 flex flex-col gap-2 border-b border-white/10 pb-3">
            {roastAudioUrl ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleRoastAudio}
                  className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-3.5 text-[13px] font-bold transition-transform active:scale-[0.98] ${
                    isHostView
                      ? `bg-[#FF4D2E] text-white shadow-md ${
                          isPlayingRoast ? "" : "animate-pulse"
                        }`
                      : "bg-white/10 text-[#F7F6F2] ring-1 ring-white/15"
                  }`}
                >
                  {isPlayingRoast ? (
                    <>
                      <Pause className="h-4 w-4 fill-current" />
                      <span>Pause Audio</span>
                    </>
                  ) : isHostView ? (
                    <>
                      <Volume2 className="h-4 w-4" />
                      <span>Play Table Roast</span>
                    </>
                  ) : (
                    <>
                      <Headphones className="h-4 w-4" />
                      <span>Listen on Phone</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={sharingAudio}
                  aria-label="Share roast audio"
                  onClick={onShareAudio}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-white/[0.07] px-3 text-[12px] font-semibold text-[#F7F6F2]/90 ring-1 ring-white/10 active:scale-[0.98]"
                >
                  <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{sharingAudio ? "..." : "Share"}</span>
                </button>
              </div>
            ) : (
              isHostView && (
                <button
                  type="button"
                  disabled={generatingRoast}
                  onClick={onGenerateUpgradedRoast}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF4D2E] px-4 text-[13px] font-bold text-white disabled:opacity-60"
                >
                  <Volume2 className="h-4 w-4" />
                  <span>
                    {generatingRoast
                      ? "Generating Voice Roast..."
                      : "Generate Voice Roast"}
                  </span>
                </button>
              )
            )}
          </div>
        )}

        {/* Non-Scrolling 2-Message Chronological Preview */}
        <div className="mt-3 flex flex-col gap-2.5 text-left">
          {chronological.length > 2 && (
            <button
              type="button"
              onClick={() => openChatDrawer(false)}
              className="self-start text-left text-[11px] font-semibold text-[#9C988F] hover:text-[#F7F6F2]"
            >
              ↑ {chronological.length - 2} earlier{" "}
              {chronological.length - 2 === 1 ? "message" : "messages"} • Tap to
              view full thread &amp; react
            </button>
          )}

          <AnimatePresence initial={false}>
            {previewItems.map((item) => renderMessageRow(item, "preview"))}
          </AnimatePresence>
        </div>

        {/* Action Footer Row */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {isHostView && tier === "free" && (
              <button
                type="button"
                onClick={onOpenUpgrade}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-white/10 px-3 text-[11px] font-bold uppercase tracking-[0.08em] text-[#F7F6F2] ring-1 ring-white/15 active:scale-[0.98]"
              >
                <Flame className="h-3.5 w-3.5 text-[#FF4D2E]" aria-hidden="true" />
                <span>Spice Up Tab</span>
              </button>
            )}

            {superlatives.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSuperlativesOpen(true);
                  openChatDrawer(false);
                }}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-white/[0.08] px-3 text-[11px] font-bold text-[#F7F6F2] ring-1 ring-white/12 active:scale-[0.98]"
              >
                <Trophy className="h-3.5 w-3.5 text-[#FF4D2E]" aria-hidden="true" />
                <span>{superlatives.length} Awards</span>
              </button>
            )}
          </div>

          {activeDiner && !activeDiner.clapBackUsed ? (
            <button
              type="button"
              onClick={() => openChatDrawer(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#FF4D2E] px-3.5 text-[11px] font-bold uppercase tracking-[0.08em] text-white shadow-xs active:scale-[0.98] transition-transform duration-150"
            >
              <span>Clap Back (1 Left)</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openChatDrawer(false)}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-white/[0.07] px-3 text-[11px] font-semibold text-[#F7F6F2]/85 ring-1 ring-white/10 active:scale-[0.98]"
            >
              <SmilePlus className="h-3.5 w-3.5 text-[#FF4D2E]" aria-hidden="true" />
              <span>React</span>
            </button>
          )}
        </div>
      </section>

      {/* Vaul Bottom-Sheet: Full iMessage-Style Chronological Chat Drawer */}
      <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DrawerContent
          className="h-[85dvh] max-h-[88dvh] bg-[#141416] text-[#F7F6F2] ring-white/12"
          handleClassName="bg-white/25"
        >
          <DrawerHeader className="shrink-0 border-b border-white/10 pb-3 text-left">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Image
                  src="/logos/icon-full-color.png"
                  alt=""
                  width={436}
                  height={412}
                  className="h-4 w-auto"
                />
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#FF4D2E]">
                  BANTER THEATER // {chronological.length}{" "}
                  {chronological.length === 1 ? "MESSAGE" : "MESSAGES"}
                </span>
              </div>
              {upgradedByName && (
                <span className="text-[11px] font-medium text-[#9C988F]">
                  Upgraded by {upgradedByName}
                </span>
              )}
            </div>
            <DrawerTitle className="text-base font-extrabold text-[#F7F6F2] [text-wrap:balance]">
              Table Roast &amp; Clap Backs
            </DrawerTitle>
            <DrawerDescription className="text-[12px] text-[#9C988F]">
              Tap any message&apos;s reaction icon to drop 💀 🔥 😂 🧢 live.
            </DrawerDescription>

            {/* Collapsible Table Awards Strip inside Drawer */}
            {superlatives.length > 0 && (
              <div className="mt-2">
                <button
                  type="button"
                  onClick={() => setSuperlativesOpen((v) => !v)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-white/[0.07] px-3 text-[12px] font-bold text-[#F7F6F2] ring-1 ring-white/12 active:scale-[0.98]"
                >
                  <Trophy className="h-3.5 w-3.5 text-[#FF4D2E]" aria-hidden="true" />
                  <span>
                    {superlativesOpen
                      ? "Hide Table Superlatives"
                      : `Show ${superlatives.length} Table Superlatives`}
                  </span>
                </button>

                {superlativesOpen && (
                  <div className="mt-2 flex max-h-40 flex-col gap-1.5 overflow-y-auto pr-1">
                    {superlatives.map((award, idx) => (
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
          </DrawerHeader>

          {/* Scrollable Chronological Chat Thread */}
          <div
            data-vaul-no-drag=""
            className="flex-1 overflow-y-auto overscroll-contain px-4 py-4"
          >
            <div className="flex flex-col gap-3.5">
              {threadedItems.map((item) => renderMessageRow(item, "full"))}
              <div ref={threadEndRef} className="h-1" />
            </div>
          </div>

          {/* Docked iMessage-Style Bottom Composer */}
          <div className="shrink-0 border-t border-white/10 bg-[#141416] px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
            {!activeDiner ? (
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onPromptSelectDiner();
                }}
                className="flex min-h-[46px] w-full items-center justify-center rounded-2xl bg-[#FF4D2E] px-4 text-[13px] font-bold text-white active:scale-[0.98]"
              >
                Pick your name at the table to Clap Back &amp; react
              </button>
            ) : activeDiner.clapBackUsed ? (
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-white/[0.06] px-3.5 py-2.5 text-[12px] text-[#9C988F] ring-1 ring-white/10">
                <span>
                  🎤 {activeDiner.firstName}&apos;s 1-turn Clap Back used — tap
                  reactions above!
                </span>
                {isHostView && tier === "free" && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      onOpenUpgrade();
                    }}
                    className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-xl bg-[#FF4D2E] px-2.5 text-[11px] font-bold text-white active:scale-[0.98]"
                  >
                    <Flame className="h-3 w-3" aria-hidden="true" />
                    <span>Spice Up</span>
                  </button>
                )}
              </div>
            ) : (
              <form
                ref={formRef}
                onSubmit={handleSubmitClapBack}
                className="flex flex-col gap-1.5"
              >
                <label htmlFor={composerId} className="sr-only">
                  Clap back as {activeDiner.firstName}
                </label>
                <div className="flex items-end gap-2">
                  <textarea
                    ref={composerRef}
                    id={composerId}
                    rows={1}
                    maxLength={140}
                    placeholder={`Clap back as ${activeDiner.firstName}...`}
                    value={clapBackText}
                    onChange={(e) => setClapBackText(e.target.value)}
                    onCompositionEnd={(e) => {
                      lastCompositionEndRef.current = e.timeStamp;
                    }}
                    onKeyDown={handleComposerKeyDown}
                    className="h-auto max-h-[5lh] min-h-[44px] w-full resize-none rounded-2xl bg-white/[0.08] px-3.5 py-2.5 text-[14px] leading-snug text-[#F7F6F2] ring-1 ring-white/15 [field-sizing:content] placeholder:text-[#9C988F] focus:ring-2 focus:ring-[#FF4D2E] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={submittingClapBack || !clapBackText.trim()}
                    aria-label="Send Clap Back"
                    className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full bg-[#FF4D2E] text-white shadow-[0_4px_14px_rgba(255,77,46,0.35)] transition-transform active:scale-95 disabled:opacity-40"
                  >
                    <ArrowUp className="h-5 w-5 stroke-[2.5]" aria-hidden="true" />
                  </button>
                </div>
                <div className="flex items-center justify-between px-1 text-[11px] text-[#9C988F]">
                  <span>
                    {submittingClapBack
                      ? "TabSmack AI is cooking a Mic Drop..."
                      : "1 shot per diner • TabSmack AI replies in <15 words"}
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
