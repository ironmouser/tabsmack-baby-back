"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import {
  Camera,
  ChevronDown,
  Clapperboard,
  CornerDownRight,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  Trophy,
} from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";
import { getPersonaMetaById } from "@/lib/personas";
import type {
  HydratedBanterEvent,
  HydratedDiner,
  HydratedRoast,
} from "@/lib/receipt-data";

const WAVEFORM_BARS = [
  24, 42, 68, 34, 82, 54, 92, 46, 74, 30, 64, 88, 52, 76, 38, 90, 58, 70, 32,
  84, 48, 62, 40, 66, 36, 78, 44, 28,
];

function formatAudioTime(seconds: number | undefined): string | null {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }
  const totalSec = Math.floor(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export interface RoastAudioProgress {
  roastId: string;
  currentTime: number;
  duration: number;
}

export interface RoastAccordionFeedProps {
  roasts: HydratedRoast[];
  banter: HydratedBanterEvent[];
  activeDiner: HydratedDiner | undefined;
  playingRoastId: string | null;
  audioProgress: RoastAudioProgress | null;
  roastDurations: Record<string, number>;
  sharingAudio: boolean;
  onTogglePlayRoast: (roast: HydratedRoast) => void;
  onShareRoastAudio: (roast: HydratedRoast) => void;
  onOpenReelForRoast: (roast: HydratedRoast) => void;
  onOpenReelForBanterEvent?: (
    roast: HydratedRoast,
    event: HydratedBanterEvent
  ) => void;
  onRetryRoast: (roast: HydratedRoast) => void;
  onActiveRoastChange?: (roast: HydratedRoast | null) => void;
}

export function RoastAccordionFeed({
  roasts,
  banter,
  activeDiner,
  playingRoastId,
  audioProgress,
  roastDurations,
  sharingAudio,
  onTogglePlayRoast,
  onShareRoastAudio,
  onOpenReelForRoast,
  onOpenReelForBanterEvent,
  onRetryRoast,
  onActiveRoastChange,
}: RoastAccordionFeedProps) {
  const { t } = useLocale();
  const newestId = roasts[0]?.id ?? null;
  const [expandedId, setExpandedId] = useState<string | null>(() => newestId);
  const prevNewestIdRef = useRef<string | null>(newestId);

  // Auto-collapse previous rounds and expand the newest round as soon as it arrives (even while generating)
  useEffect(() => {
    if (!newestId) {
      prevNewestIdRef.current = null;
      return;
    }
    if (prevNewestIdRef.current !== newestId) {
      prevNewestIdRef.current = newestId;
      setExpandedId(newestId);
    }
  }, [newestId]);

  // Notify parent of the active target round for the context-aware sticky Clap Back bar.
  // Falls back to the newest ready round (or newest round) if all cards are collapsed.
  useEffect(() => {
    if (!onActiveRoastChange) return;
    const expanded = expandedId
      ? roasts.find((r) => r.id === expandedId) ?? null
      : null;
    const fallback =
      roasts.find((r) => r.status === "ready") ?? roasts[0] ?? null;
    onActiveRoastChange(expanded ?? fallback);
  }, [expandedId, roasts, onActiveRoastChange]);

  const toggleExpand = (roastId: string) => {
    setExpandedId((prev) => (prev === roastId ? null : roastId));
  };

  if (roasts.length === 0) return null;

  return (
    <div className="space-y-2.5 px-4">
      {roasts.map((roast) => {
        const persona = getPersonaMetaById(roast.persona_id);
        const isExpanded = expandedId === roast.id;
        const isPlaying = playingRoastId === roast.id;
        const isAudio = roast.tier === "audio";
        const canQuickPlay =
          isAudio && roast.status === "ready" && Boolean(roast.audio_url);

        const activeProgress =
          audioProgress && audioProgress.roastId === roast.id
            ? audioProgress
            : null;
        const knownDuration =
          activeProgress?.duration && activeProgress.duration > 0
            ? activeProgress.duration
            : roastDurations[roast.id];
        const durationLabel = formatAudioTime(knownDuration);
        const currentLabel =
          isPlaying && activeProgress
            ? formatAudioTime(activeProgress.currentTime)
            : null;
        const displayTimeLabel = currentLabel ?? durationLabel;

        const progressRatio =
          isPlaying &&
          activeProgress &&
          knownDuration &&
          knownDuration > 0
            ? Math.min(1, Math.max(0, activeProgress.currentTime / knownDuration))
            : 0;

        // Replies scoped to this round (with legacy fallback for pre-migration Round 1 events with roastId === null)
        const roundReplies = banter.filter(
          (b) =>
            (b.type === "clap_back" || b.type === "mic_drop") &&
            (b.roastId === roast.id ||
              (b.roastId === null && roast.round_number === 1))
        );

        if (!isExpanded) {
          return (
            <div
              key={roast.id}
              className="flex min-h-[48px] items-center justify-between gap-2 rounded-2xl border border-[#EBE8E2] dark:border-white/[0.1] bg-white dark:bg-[#1C1B1A] px-3.5 py-2 shadow-[0_1px_3px_rgba(24,24,27,0.04)]"
            >
              {canQuickPlay ? (
                <button
                  type="button"
                  onClick={() => onTogglePlayRoast(roast)}
                  aria-label={
                    isPlaying ? t.banter.pauseAudio : t.banter.playTableRoast
                  }
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F04E23] text-white transition-transform active:scale-95"
                >
                  {isPlaying ? (
                    <Pause className="h-3.5 w-3.5 fill-current" />
                  ) : (
                    <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                  )}
                </button>
              ) : (
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F04E23]/12 text-[11px] font-extrabold text-[#F04E23]">
                  R{roast.round_number}
                </span>
              )}

              <button
                type="button"
                onClick={() => toggleExpand(roast.id)}
                aria-expanded={false}
                className="flex min-h-[36px] min-w-0 flex-1 items-center justify-between gap-2 text-left"
              >
                <span className="min-w-0 truncate text-[13.5px] font-semibold text-[#18181B] dark:text-[#FAF9F6]">
                  {t.banter.roundLabel(roast.round_number)} · {persona.name}
                  {durationLabel && (
                    <span className="font-normal text-[#71717A] dark:text-[#E4DFDB]/60 tabular-nums">
                      {" "}
                      · {durationLabel}
                    </span>
                  )}
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 text-[#71717A] dark:text-[#E4DFDB]/65" />
              </button>
            </div>
          );
        }

        return (
          <div
            key={roast.id}
            className="overflow-hidden rounded-[20px] border border-[#EBE8E2] dark:border-white/[0.1] bg-white dark:bg-[#1C1B1A] shadow-[0_1px_3px_rgba(24,24,27,0.04)]"
          >
            {/* Unified Card Header */}
            <button
              type="button"
              onClick={() => toggleExpand(roast.id)}
              aria-expanded={true}
              className="flex w-full min-h-[48px] items-center justify-between gap-2 px-4 py-3 text-left"
            >
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                <span className="truncate text-[12.5px] font-extrabold tracking-wide text-[#18181B] dark:text-[#FAF9F6]">
                  {t.banter.roundHeaderUpper(roast.round_number, persona.name)}
                </span>
                {roast.explicit_mode && (
                  <span className="inline-flex shrink-0 items-center rounded-full border border-[#F04E23]/35 bg-[#F04E23]/12 px-2 py-0.5 text-[10.5px] font-extrabold leading-none text-[#F04E23]">
                    {t.explicitMode.badgeShort}
                  </span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <span className="max-w-[120px] truncate text-[11.5px] font-medium text-[#71717A] dark:text-[#E4DFDB]/60">
                  {t.banter.unlockedBy(roast.unlocked_by)}
                </span>
                <ChevronDown className="h-4 w-4 rotate-180 text-[#71717A] dark:text-[#E4DFDB]/65 transition-transform duration-200" />
              </div>
            </button>

            {/* Expanded Card Body */}
            <div className="space-y-3 border-t border-[#F0EDE8] dark:border-white/[0.08] px-4 py-3.5">
              {roast.status === "generating" && (
                <div className="flex items-center gap-2.5 rounded-2xl bg-[#FAF9F6] dark:bg-white/[0.04] px-3.5 py-3 text-[13px] font-medium text-[#71717A] dark:text-[#E4DFDB]/80">
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#F04E23]" />
                  <span>{t.banter.generatingRoundStatus(persona.name)}</span>
                </div>
              )}

              {roast.status === "failed" && (
                <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#FEF2F2] dark:bg-[#D92D20]/15 px-3.5 py-3 text-[13px] font-medium text-[#D92D20] dark:text-[#FCA5A5]">
                  <span>{t.banter.failedRound}</span>
                  <button
                    type="button"
                    onClick={() => onRetryRoast(roast)}
                    className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full bg-[#D92D20] px-3 text-[12px] font-bold text-white active:scale-95"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {t.banter.retryRoastBtn}
                  </button>
                </div>
              )}

              {roast.status === "ready" && (
                <>
                  {/* Compact Dark Media Audio Player + Action Row */}
                  {isAudio && roast.audio_url && (
                    <div className="space-y-2.5">
                      <div className="rounded-[18px] border border-white/10 bg-gradient-to-br from-[#18181B] to-[#27272A] px-3 py-2.5 text-white">
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => onTogglePlayRoast(roast)}
                            aria-label={
                              isPlaying
                                ? t.banter.pauseAudio
                                : t.banter.playTableRoast
                            }
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F04E23] text-white shadow-md hover:bg-[#E5392A] transition-transform active:scale-95"
                          >
                            {isPlaying ? (
                              <Pause className="h-3.5 w-3.5 fill-current" />
                            ) : (
                              <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                            )}
                          </button>

                          {/* CSS Waveform driven by HTMLAudioElement progress */}
                          <div
                            aria-hidden="true"
                            className="flex h-6 flex-1 items-center justify-between gap-[2px] overflow-hidden"
                          >
                            {WAVEFORM_BARS.map((heightPct, idx) => {
                              const barRatio =
                                (idx + 1) / WAVEFORM_BARS.length;
                              const isFilled =
                                isPlaying &&
                                (progressRatio > 0
                                  ? barRatio <= progressRatio
                                  : idx % 2 === 0);
                              return (
                                <span
                                  key={idx}
                                  style={{ height: `${heightPct}%` }}
                                  className={`w-[2.5px] rounded-full transition-colors duration-150 ${
                                    isFilled
                                      ? "bg-[#F04E23]"
                                      : isPlaying && progressRatio === 0
                                        ? "bg-white/75 animate-pulse"
                                        : "bg-white/75"
                                  }`}
                                />
                              );
                            })}
                          </div>

                          {displayTimeLabel && (
                            <span className="shrink-0 text-[12px] font-medium tabular-nums text-white/75">
                              {displayTimeLabel}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Promoted Studio Trio CTA + Neutral Share Action Row */}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenReelForRoast(roast)}
                          className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-2 rounded-full border border-orange-400/60 bg-orange-50 px-3.5 text-[12.5px] font-bold text-neutral-900 transition-colors hover:bg-orange-100/80 active:scale-[0.98] dark:border-orange-500/50 dark:bg-orange-500/10 dark:text-white dark:hover:bg-orange-500/20"
                        >
                          <span
                            aria-hidden="true"
                            className="relative h-[18px] w-[18px] shrink-0 overflow-hidden text-[#F04E23]"
                          >
                            {isPlaying ? (
                              <Clapperboard className="h-[18px] w-[18px]" />
                            ) : (
                              <>
                                <Clapperboard className="studio-trio-1 absolute inset-0 h-[18px] w-[18px]" />
                                <Camera className="studio-trio-2 absolute inset-0 h-[18px] w-[18px]" />
                                <Sparkles className="studio-trio-3 absolute inset-0 h-[18px] w-[18px]" />
                              </>
                            )}
                          </span>
                          <span>{t.banter.smackShotBtn}</span>
                        </button>

                        <button
                          type="button"
                          disabled={sharingAudio}
                          onClick={() => onShareRoastAudio(roast)}
                          className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-full border border-[#EBE8E2] bg-white px-4 text-[12.5px] font-semibold text-[#18181B] transition-colors hover:bg-[#FAF9F6] active:scale-[0.98] disabled:opacity-50 dark:border-white/15 dark:bg-white/[0.06] dark:text-[#FAF9F6] dark:hover:bg-white/[0.1]"
                        >
                          <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {sharingAudio ? "..." : t.banter.shareBtn}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Roast Script */}
                  {roast.script && (
                    <div className="rounded-2xl bg-[#F5F3EF] dark:bg-white/[0.06] px-3.5 py-3">
                      <div className="mb-1.5 flex items-center gap-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#EBE8E2] dark:border-white/[0.1] bg-white dark:bg-[#231313]">
                          <Image
                            src="/logos/icon-full-color.png"
                            alt=""
                            width={436}
                            height={412}
                            className="h-3.5 w-auto"
                          />
                        </span>
                        <span className="text-[12.5px] font-bold text-[#18181B] dark:text-[#FAF9F6]">
                          {persona.name}
                        </span>
                      </div>
                      <p className="text-[14px] leading-[1.5] text-[#18181B] dark:text-[#FAF9F6]">
                        {roast.script}
                      </p>
                    </div>
                  )}

                  {/* Text-Only Round Action Pill (SmackShot) */}
                  {!isAudio && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenReelForRoast(roast)}
                        className="inline-flex min-h-[38px] items-center justify-center gap-2 rounded-full border border-orange-400/60 bg-orange-50 px-4 text-[12.5px] font-bold text-neutral-900 transition-colors hover:bg-orange-100/80 active:scale-[0.98] dark:border-orange-500/50 dark:bg-orange-500/10 dark:text-white dark:hover:bg-orange-500/20"
                      >
                        <span
                          aria-hidden="true"
                          className="relative h-[18px] w-[18px] shrink-0 overflow-hidden text-[#F04E23]"
                        >
                          <Clapperboard className="studio-trio-1 absolute inset-0 h-[18px] w-[18px]" />
                          <Camera className="studio-trio-2 absolute inset-0 h-[18px] w-[18px]" />
                          <Sparkles className="studio-trio-3 absolute inset-0 h-[18px] w-[18px]" />
                        </span>
                        <span>{t.banter.smackShotBtn}</span>
                      </button>
                    </div>
                  )}

                  {/* Superlatives */}
                  {roast.superlatives.length > 0 && (
                    <div className="space-y-1.5">
                      {roast.superlatives.map((award, idx) => (
                        <div
                          key={`${roast.id}-award-${idx}`}
                          className="flex items-start gap-2 rounded-xl bg-[#FAF9F6] dark:bg-white/[0.04] px-3 py-2 text-[12.5px]"
                        >
                          <Trophy className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F04E23]" />
                          <div>
                            <span className="font-bold text-[#18181B] dark:text-[#FAF9F6]">
                              {award.dinerName}
                            </span>{" "}
                            <span className="font-semibold text-[#F04E23]">
                              · {award.awardTitle}
                            </span>
                            <p className="text-[#71717A] dark:text-[#E4DFDB]/70">
                              {award.reason}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Round-Scoped Clap Backs & Mic Drops */}
                  {roundReplies.length > 0 && (
                    <div className="space-y-2 border-t border-[#F0EDE8] dark:border-white/[0.08] pt-2.5">
                      {roundReplies.map((event, replyIdx) => {
                        const prev =
                          replyIdx > 0 ? roundReplies[replyIdx - 1] : null;
                        const isHuman = event.type === "clap_back";
                        const replyToAuthor =
                          event.type === "mic_drop" &&
                          prev?.type === "clap_back"
                            ? prev.authorName
                            : null;
                        const replyTargetLabel =
                          replyToAuthor &&
                          activeDiner &&
                          replyToAuthor.trim().toLowerCase() ===
                            activeDiner.firstName.trim().toLowerCase()
                            ? t.banter.youPronoun
                            : (replyToAuthor ?? "");
                        const displayAuthor =
                          event.authorName === "TabSmack AI"
                            ? persona.name
                            : event.authorName;
                        const displayContent =
                          event.type === "mic_drop" &&
                          !event.content.trimEnd().endsWith("[mic drop]🖐️🎤")
                            ? `${event.content.trimEnd()} [mic drop]🖐️🎤`
                            : event.content;

                        return (
                          <div
                            key={event.id}
                            className={`flex items-start gap-2.5 ${
                              !isHuman
                                ? "ml-4 border-l-2 border-[#EBE8E2] dark:border-white/[0.1] pl-3"
                                : ""
                            }`}
                          >
                            {isHuman ? (
                              <span
                                aria-hidden="true"
                                className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#EFECE6] dark:bg-white/[0.1] text-[11px] font-bold uppercase text-[#18181B] dark:text-[#E4DFDB]"
                              >
                                {event.authorName.slice(0, 1)}
                              </span>
                            ) : (
                              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#EBE8E2] dark:border-white/[0.1] bg-white dark:bg-[#231313]">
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
                              {replyToAuthor && (
                                <div className="mb-0.5 flex items-center gap-1 text-[11px] font-medium text-[#71717A] dark:text-[#E4DFDB]/55">
                                  <CornerDownRight
                                    className="h-3 w-3 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    {t.banter.replyingTo(replyTargetLabel)}
                                  </span>
                                </div>
                              )}
                              <div className="flex items-start gap-1.5">
                                <div className="inline-block max-w-full rounded-2xl bg-[#F0F2F5] dark:bg-white/[0.07] px-3 py-2 text-[13.5px] leading-[1.4] text-[#18181B] dark:text-[#FAF9F6] wrap-break-word">
                                  <span className="block text-[12px] font-bold">
                                    {displayAuthor}
                                  </span>
                                  <span className="mt-0.5 block">
                                    {displayContent}
                                  </span>
                                </div>
                                {onOpenReelForBanterEvent && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onOpenReelForBanterEvent(roast, event)
                                    }
                                    aria-label={t.reels.shareQuoteLabel}
                                    title={t.reels.shareQuoteLabel}
                                    className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#71717A] transition-colors hover:bg-[#EFECE6] hover:text-[#18181B] active:scale-95 dark:text-[#E4DFDB]/60 dark:hover:bg-white/[0.1] dark:hover:text-white"
                                  >
                                    <Share2
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
