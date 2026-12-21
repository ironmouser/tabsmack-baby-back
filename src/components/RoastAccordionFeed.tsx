"use client";

import { useEffect, useState } from "react";
import {
  ChevronDown,
  Flame,
  Loader2,
  MessageSquareReply,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  Trophy,
  Video,
  Volume2,
} from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";
import { getPersonaMetaById } from "@/lib/personas";
import type { HydratedRoast } from "@/lib/receipt-data";

export interface RoastAccordionFeedProps {
  roasts: HydratedRoast[];
  playingRoastId: string | null;
  sharingAudio: boolean;
  onTogglePlayRoast: (roast: HydratedRoast) => void;
  onShareRoastAudio: (roast: HydratedRoast) => void;
  onClapBackRoast: (roast: HydratedRoast) => void;
  onOpenReelForRoast: (roast: HydratedRoast) => void;
  onRetryRoast: (roast: HydratedRoast) => void;
  onOpenRunItBack: () => void;
}

export function RoastAccordionFeed({
  roasts,
  playingRoastId,
  sharingAudio,
  onTogglePlayRoast,
  onShareRoastAudio,
  onClapBackRoast,
  onOpenReelForRoast,
  onRetryRoast,
  onOpenRunItBack,
}: RoastAccordionFeedProps) {
  const { t } = useLocale();
  const newestId = roasts[0]?.id ?? null;
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() =>
    newestId ? { [newestId]: true } : {}
  );

  // Auto-expand the newest round whenever a new round arrives
  useEffect(() => {
    if (!newestId) return;
    setExpandedIds((prev) => {
      if (prev[newestId] !== undefined) return prev;
      return { [newestId]: true };
    });
  }, [newestId]);

  const toggleExpand = (roastId: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [roastId]: !prev[roastId],
    }));
  };

  if (roasts.length === 0) return null;

  return (
    <div className="space-y-3">
      {/* Stacked Accordion Rounds (newest-first) */}
      {roasts.map((roast, index) => {
        const isExpanded = expandedIds[roast.id] ?? index === 0;
        const persona = getPersonaMetaById(roast.persona_id, roast.locale);
        const isPlaying = playingRoastId === roast.id;
        const isAudio = roast.tier === "audio";
        const canQuickPlay =
          isAudio && roast.status === "ready" && Boolean(roast.audio_url);

        return (
          <div
            key={roast.id}
            className="overflow-hidden rounded-[20px] border border-[#EBE8E2] dark:border-white/[0.1] bg-white dark:bg-[#1C1B1A] shadow-[0_1px_3px_rgba(24,24,27,0.04)]"
          >
            {/* Slim Header Bar */}
            <div className="flex items-center justify-between gap-2 px-4 py-3">
              <button
                type="button"
                onClick={() => toggleExpand(roast.id)}
                aria-expanded={isExpanded}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left min-h-[44px]"
              >
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F04E23]/12 text-[12px] font-extrabold text-[#F04E23]">
                  R{roast.round_number}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-bold text-[#18181B] dark:text-[#FAF9F6]">
                    {t.banter.roundLabel(roast.round_number)} · {persona.name}
                  </span>
                  <span className="block truncate text-[12px] text-[#71717A] dark:text-[#E4DFDB]/65">
                    {t.banter.unlockedBy(roast.unlocked_by)}
                    {roast.explicit_mode ? " · 18+" : ""}
                  </span>
                </span>
              </button>

              <div className="flex shrink-0 items-center gap-1.5">
                {canQuickPlay && (
                  <button
                    type="button"
                    onClick={() => onTogglePlayRoast(roast)}
                    aria-label={
                      isPlaying
                        ? t.banter.pauseAudio
                        : t.banter.playTableRoast
                    }
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#F04E23] text-white transition-transform active:scale-95"
                  >
                    {isPlaying ? (
                      <Pause className="h-4 w-4 fill-current" />
                    ) : (
                      <Play className="ml-0.5 h-4 w-4 fill-current" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => toggleExpand(roast.id)}
                  aria-label={isExpanded ? t.banter.closeCardBtn : t.banter.openCardBtn}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[#71717A] hover:bg-[#F5F3EF] dark:text-[#E4DFDB]/70 dark:hover:bg-white/[0.06] transition-transform active:scale-95"
                >
                  <ChevronDown
                    className={`h-4 w-4 transition-transform duration-200 ${
                      isExpanded ? "rotate-180" : ""
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Expanded Card Body */}
            {isExpanded && (
              <div className="border-t border-[#F0EDE8] dark:border-white/[0.08] px-4 py-3.5 space-y-3">
                {roast.status === "generating" && (
                  <div className="flex items-center gap-2.5 rounded-2xl bg-[#FAF9F6] dark:bg-white/[0.04] px-3.5 py-3 text-[13px] font-medium text-[#71717A] dark:text-[#E4DFDB]/80">
                    <Loader2 className="h-4 w-4 animate-spin text-[#F04E23]" />
                    <span>{t.banter.generatingRound}</span>
                  </div>
                )}

                {roast.status === "failed" && (
                  <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#FEF2F2] px-3.5 py-3 text-[13px] font-medium text-[#D92D20]">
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
                    {/* Dark Media Audio Player Card (for Audio rounds) */}
                    {isAudio && roast.audio_url && (
                      <div className="rounded-[18px] border border-white/10 bg-gradient-to-br from-[#18181B] to-[#27272A] p-3.5 text-white">
                        <div className="flex items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => onTogglePlayRoast(roast)}
                            className="inline-flex min-h-[44px] items-center gap-2.5 rounded-full bg-[#F04E23] hover:bg-[#E5392A] px-4 py-2 text-[13px] font-bold text-white transition-transform active:scale-[0.98]"
                          >
                            {isPlaying ? (
                              <Pause className="h-4 w-4 fill-current" />
                            ) : (
                              <Play className="h-4 w-4 fill-current" />
                            )}
                            <span>
                              {isPlaying
                                ? t.banter.pauseAudio
                                : t.banter.playTableRoast}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={sharingAudio}
                            onClick={() => onShareRoastAudio(roast)}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/15 px-3 text-[12px] font-semibold text-white/90 transition-transform active:scale-95 disabled:opacity-50"
                          >
                            <Share2 className="h-3.5 w-3.5" />
                            <span>{t.banter.shareBtn}</span>
                          </button>
                        </div>

                        <div className="mt-2.5 flex items-center gap-2 text-[11.5px] text-white/65">
                          <Volume2 className="h-3.5 w-3.5 text-[#F04E23]" />
                          <span>
                            {persona.name} ·{" "}
                            {roast.explicit_mode ? "18+ After Dark" : "Audio Roast"}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Roast Script */}
                    {roast.script && (
                      <div className="rounded-2xl bg-[#F5F3EF] dark:bg-white/[0.06] px-3.5 py-3 text-[14px] leading-[1.5] text-[#18181B] dark:text-[#FAF9F6]">
                        {roast.script}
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

                    {/* Per-Round Scoped Actions: Clap Back + SmackShot/RoastReel */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onClapBackRoast(roast)}
                        className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full border border-[#EBE8E2] dark:border-white/[0.12] bg-white dark:bg-white/[0.04] px-3.5 text-[12.5px] font-bold text-[#18181B] dark:text-[#FAF9F6] transition-transform active:scale-[0.98]"
                      >
                        <MessageSquareReply className="h-3.5 w-3.5 text-[#F04E23]" />
                        <span>{t.banter.clapBackAt(persona.name)}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenReelForRoast(roast)}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full bg-[#111111] dark:bg-white/15 px-3.5 text-[12.5px] font-bold text-white transition-transform active:scale-[0.98]"
                      >
                        <Video className="h-3.5 w-3.5 text-[#F04E23]" />
                        <span>{t.banter.smackShotBtn}</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* Run It Back CTA (Encore Pricing for any diner at the table) */}
      <button
        type="button"
        onClick={onOpenRunItBack}
        className="flex w-full min-h-[56px] items-center justify-between gap-3 rounded-[20px] bg-gradient-to-r from-[#18181B] to-[#27272A] px-4 py-3 text-left text-white shadow-sm ring-1 ring-white/10 transition-transform active:scale-[0.99]"
      >
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F04E23] text-white">
            <Flame className="h-5 w-5" />
          </span>
          <div>
            <p className="text-[14px] font-extrabold tracking-tight">
              {t.banter.runItBackBtn}
            </p>
            <p className="text-[12px] text-white/75">{t.banter.runItBackSub}</p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F04E23] px-3 py-1.5 text-[12px] font-bold text-white">
          <Sparkles className="h-3.5 w-3.5" />
          <span>$0.99+</span>
        </span>
      </button>
    </div>
  );
}
