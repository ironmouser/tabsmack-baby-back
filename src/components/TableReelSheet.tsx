"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { domToBlob } from "modern-screenshot";
import { AnimatePresence, motion } from "motion/react";
import { downsampleImageFile } from "@/lib/image-downsample";
import {
  Aperture,
  AudioLines,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  Download,
  Film,
  Flame,
  Image as ImageIcon,
  Link2,
  Loader2,
  MessageSquare,
  Pause,
  Play,
  Receipt,
  RefreshCw,
  Share2,
  Shield,
  Sparkles,
  Trophy,
  Video,
  Volume2,
  VolumeX,
  X,
  Zap,
  ZapOff,
} from "lucide-react";
import { toast } from "sonner";
import { useLocale } from "@/components/LocaleProvider";
import { analytics } from "@/lib/analytics";
import { RoastReelBackdrop } from "@/components/RoastReelBackdrop";
import { SmackShotCard } from "@/components/SmackShotCard";
import { getPersonaMetaById, type TableTier } from "@/lib/personas";
import type { BeatTiming } from "@/db/schema";
import type { TranscriptWordTiming } from "@/lib/beat-timings";
import type { HydratedBanterEvent, HydratedRoast } from "@/lib/receipt-data";
import { resolveUpgradePricing } from "@/lib/upgrade-pricing";
import {
  containsProfanity,
  findProfanitySpans,
  maskProfanityText,
} from "@/lib/profanity-censor";
import {
  buildReelQuoteCatalog,
  capRoastWords,
  formatClipTimestamp,
  type ReelMomentPreset,
  type ReelQuoteOption,
} from "@/utils/reelQuotes";

export type ReelMediaMode = "smackshot" | "roastreel";
export type ReelStudioStep = "camera" | "studio" | "handoff";
type MomentContentTab = "audio" | "text" | "awards" | "clapbacks";
type SelectedMomentKind = "audio" | "text" | "award" | "clapback";

interface RoundMomentClapBackOption extends ReelQuoteOption {
  isMicDrop: boolean;
  banterId: number | null;
}

interface RoundMomentAwardOption {
  id: string;
  dinerName: string;
  awardTitle: string;
  reason: string;
}

interface PendingMomentSelection {
  kind: SelectedMomentKind;
  roastOptionId: string | null;
  preset: ReelMomentPreset;
  awardId: string | null;
  clapBackId: string | null;
  beatIndex?: number | null;
}

const WAVEFORM_BAR_COUNT = 44;
const HIGH_RES_PEAK_COUNT = 360;
const BRAND_ORANGE = "#F04E23";

const MAX_GROUP_PHOTO_BYTES = 7.5 * 1024 * 1024; // safely under 8MB backend limit

/**
 * Downscales high-megapixel mobile camera photos (12MP-48MP) to <= 1620px long edge
 * and <= 7.5MB as a local `blob:` URL so iOS Safari `<canvas>` stays fast and within limits.
 */
async function fileToSafeBlobUrl(file: File, maxDim = 1620): Promise<string> {
  const safeFile = await downsampleImageFile(file, {
    maxBytes: MAX_GROUP_PHOTO_BYTES,
    maxDim,
  });
  return URL.createObjectURL(safeFile);
}

function triggerFileDownload(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Generates deterministic high-energy speech waveform heights (0.18..1.0) from quote text
 * when raw decoded Web Audio PCM peaks are not yet loaded.
 */
function buildSyntheticWaveform(seedText: string, bars = WAVEFORM_BAR_COUNT): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const out: number[] = [];
  for (let b = 0; b < bars; b++) {
    hash ^= b * 2654435761;
    hash = Math.imul(hash, 1597334677);
    const norm = ((hash >>> 0) % 1000) / 1000;
    const envelope = Math.sin((Math.PI * (b + 1)) / (bars + 1)) * 0.35 + 0.65;
    out.push(Math.max(0.2, Math.min(1, (0.28 + norm * 0.72) * envelope)));
  }
  return out;
}

/**
 * Splits a preview script into 3-4 word kinetic caption chunks for live studio previewing.
 */
function buildPreviewCaptionChunks(
  roastText: string,
  clapBackText: string | null,
  socialSafe: boolean
): Array<{ words: string[]; isClapBack: boolean }> {
  const cleanRoast = socialSafe ? maskProfanityText(roastText) : roastText;
  const cleanClap =
    clapBackText && clapBackText.trim()
      ? socialSafe
        ? maskProfanityText(clapBackText.trim())
        : clapBackText.trim()
      : null;

  const chunks: Array<{ words: string[]; isClapBack: boolean }> = [];

  const pushTokens = (text: string, isClapBack: boolean) => {
    const tokens = text.split(/\s+/).filter(Boolean);
    let current: string[] = [];
    let chars = 0;
    for (const tok of tokens) {
      const nextChars = current.length === 0 ? tok.length : chars + 1 + tok.length;
      if (current.length >= 4 || (current.length > 0 && nextChars > 22)) {
        chunks.push({ words: current, isClapBack });
        current = [tok];
        chars = tok.length;
      } else {
        current.push(tok);
        chars = nextChars;
      }
      if (current.length >= 2 && /[.!?]["')]*$/.test(tok)) {
        chunks.push({ words: current, isClapBack });
        current = [];
        chars = 0;
      }
    }
    if (current.length > 0) {
      chunks.push({ words: current, isClapBack });
    }
  };

  pushTokens(cleanRoast, false);
  if (cleanClap) {
    pushTokens(cleanClap, true);
  }

  return chunks.length > 0
    ? chunks
    : [{ words: ["TABSMACK", "TABLE", "ROAST"], isClapBack: false }];
}

export interface TableReelStickyPromptProps {
  banter: HydratedBanterEvent[];
  roastReelUrl: string | null;
  roastReelCreatedBy: string | null;
  onOpenCapture: () => void;
  onOpenGrabReel: () => void;
}

/**
 * Sticky bottom trigger card ("Capture the Table Reel") once a roast drops and at least
 * one clap back receives a 🔥 or 💀 reaction, OR live broadcast banner when a diner
 * drops the Table Reel for everyone at the table.
 */
export function TableReelStickyPrompt({
  banter,
  roastReelUrl,
  roastReelCreatedBy,
  onOpenCapture,
  onOpenGrabReel,
}: TableReelStickyPromptProps) {
  const { t } = useLocale();
  const catalog = useMemo(() => buildReelQuoteCatalog(banter), [banter]);

  if (roastReelUrl) {
    return (
      <div className="sticky bottom-3 z-30 mx-auto w-full max-w-md px-0.5">
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#18181B] px-3.5 py-3 text-[#FAF9F6] shadow-[0_12px_32px_rgba(0,0,0,0.28)] ring-1 ring-[#F04E23]/50">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F04E23]/20 text-[#F04E23]">
              <Film className="h-4 w-4" aria-hidden="true" />
            </span>
            <p className="truncate text-[12.5px] font-bold leading-snug text-[#FAF9F6]">
              {t.reels.droppedBanner(roastReelCreatedBy || "Host")}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenGrabReel}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full bg-[#F04E23] px-3.5 text-[12px] font-bold text-white shadow-xs active:scale-[0.97] transition-transform"
          >
            <Video className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.reels.grabBtn}</span>
          </button>
        </div>
      </div>
    );
  }

  if (!catalog.shouldShowStickyTrigger) {
    return null;
  }

  const topRoast = catalog.roasts[0];
  const topClapBack = catalog.clapBacks[0];

  return (
    <div className="sticky bottom-3 z-30 mx-auto w-full max-w-md px-0.5">
      <button
        type="button"
        onClick={onOpenCapture}
        className="flex w-full items-center justify-between gap-3 rounded-2xl bg-[#18181B] px-3.5 py-3 text-left text-[#FAF9F6] shadow-[0_12px_32px_rgba(0,0,0,0.26)] ring-1 ring-white/15 active:scale-[0.99] transition-transform"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <Flame className="h-3.5 w-3.5 shrink-0 text-[#F04E23]" aria-hidden="true" />
            <span className="text-[12.5px] font-extrabold tracking-tight text-white">
              {t.reels.stickyTitle}
            </span>
          </div>
          {topRoast && (
            <p className="mt-0.5 truncate text-[11px] text-[#FAF9F6]/75">
              &ldquo;{capRoastWords(topRoast.text, 12)}&rdquo;
            </p>
          )}
          {topClapBack && (
            <p className="truncate text-[11px] font-semibold text-[#F04E23]">
              {topClapBack.authorName}: &ldquo;{capRoastWords(topClapBack.text, 10)}&rdquo;{" "}
              {topClapBack.reactionCount > 0
                ? `${topClapBack.reactionEmoji} ${topClapBack.reactionCount}`
                : ""}
            </p>
          )}
        </div>

        <span className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full bg-[#F04E23] px-3.5 text-[12px] font-bold text-white shadow-xs">
          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t.reels.stickyCta}</span>
        </span>
      </button>
    </div>
  );
}

export interface TableReelSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialMode?: ReelMediaMode;
  initialStep?: ReelStudioStep;
  skipPhotoPromptInitially?: boolean;
  slug: string;
  restaurantName: string;
  tier: TableTier;
  explicitMode: boolean;
  banter: HydratedBanterEvent[];
  creatorName: string;
  dinersCount?: number;
  roastScript?: string | null;
  roastAudioUrl?: string | null;
  roasts?: HydratedRoast[];
  initialRoastId?: string | null;
  initialBanterId?: number | null;
  existingReelUrl: string | null;
  persona?: string;
  smackLevel?: number;
  onRequestFullUpgrade: () => void;
  onReelGenerated: () => Promise<void>;
}

export function TableReelSheet({
  open,
  onOpenChange,
  initialMode = "smackshot",
  initialStep,
  skipPhotoPromptInitially = false,
  slug,
  restaurantName,
  tier,
  explicitMode,
  banter,
  creatorName,
  dinersCount = 4,
  roastScript = null,
  roastAudioUrl = null,
  roasts = [],
  initialRoastId = null,
  initialBanterId = null,
  existingReelUrl,
  persona,
  smackLevel,
  onRequestFullUpgrade,
  onReelGenerated,
}: TableReelSheetProps) {
  const { t } = useLocale();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const readyRoasts = useMemo(() => {
    const ready = roasts.filter((r) => r.status === "ready");
    return ready.length > 0 ? ready : roasts;
  }, [roasts]);

  const [activeRoastId, setActiveRoastId] = useState<string | null>(
    () => initialRoastId ?? readyRoasts[0]?.id ?? null
  );

  const activeRoast = useMemo(() => {
    if (readyRoasts.length === 0) return null;
    return (
      (activeRoastId
        ? readyRoasts.find((r) => r.id === activeRoastId)
        : undefined) ?? readyRoasts[0]
    );
  }, [readyRoasts, activeRoastId]);

  const effectiveTier: TableTier = activeRoast
    ? activeRoast.tier === "audio"
      ? "audio_upgrade"
      : "text_upgrade"
    : tier;
  const effectiveExplicitMode = activeRoast
    ? activeRoast.explicit_mode
    : explicitMode;
  const effectiveRoastAudioUrl = activeRoast
    ? activeRoast.audio_url
    : roastAudioUrl;
  const effectivePersona = activeRoast ? activeRoast.persona_id : persona;
  const effectiveSmackLevel = activeRoast
    ? activeRoast.smack_level
    : smackLevel;
  const effectiveHasAudio = activeRoast
    ? activeRoast.tier === "audio" && Boolean(activeRoast.audio_url)
    : Boolean(roastAudioUrl);

  const getRoundCatalogData = useCallback(
    (roastObj: HydratedRoast | null) => {
      const roundId = roastObj?.id ?? null;
      const scopedBanter = roundId
        ? banter.filter(
            (b) =>
              b.roastId === roundId || (!b.roastId && readyRoasts.length <= 1)
          )
        : banter;
      const script = roastObj ? roastObj.script : roastScript;
      const built = buildReelQuoteCatalog(scopedBanter, script);

      // Include both human Clap Backs and AI Mic Drops for the round's Clap Backs tab
      const replies: RoundMomentClapBackOption[] = [];
      for (const ev of scopedBanter) {
        if (ev.type !== "clap_back" && ev.type !== "mic_drop") continue;
        const cleanText = ev.content.trim();
        if (!cleanText) continue;
        let totalCount = 0;
        let topEmoji = "🔥";
        let topEmojiCount = 0;
        for (const r of ev.reactions) {
          totalCount += r.count;
          if (r.count > topEmojiCount) {
            topEmojiCount = r.count;
            topEmoji = r.emoji;
          }
        }
        const words = cleanText.split(/\s+/).filter(Boolean).length;
        const estSec = Math.max(3, Math.min(25, Math.round(words / 2.45 + 0.6)));
        const isMicDrop = ev.type === "mic_drop";
        const personaDisplay =
          ev.authorName === "TabSmack AI" && roastObj
            ? getPersonaMetaById(roastObj.persona_id).name
            : ev.authorName;
        replies.push({
          id: `banter-${ev.id}`,
          banterId: ev.id,
          authorName: personaDisplay,
          text: cleanText,
          reactionEmoji: topEmoji,
          reactionCount: totalCount,
          hotScore: totalCount,
          estimatedDurationSec: estSec,
          approxStartOffsetSec: 0,
          isMicDrop,
        });
      }

      if (replies.length === 0 && built.clapBacks.length > 0) {
        for (const cb of built.clapBacks) {
          replies.push({
            ...cb,
            isMicDrop: false,
            banterId: null,
          });
        }
      }

      const awards: RoundMomentAwardOption[] = (
        roastObj?.superlatives ?? []
      ).map((aw, idx) => ({
        id: `award-${roundId ?? "default"}-${idx}`,
        dinerName: aw.dinerName,
        awardTitle: aw.awardTitle,
        reason: aw.reason,
      }));

      return {
        catalog: built,
        replies,
        awards,
      };
    },
    [banter, readyRoasts.length, roastScript]
  );

  const activeRoundData = useMemo(
    () => getRoundCatalogData(activeRoast),
    [getRoundCatalogData, activeRoast]
  );
  const catalog = activeRoundData.catalog;
  const activeRoundReplies = activeRoundData.replies;
  const activeRoundAwards = activeRoundData.awards;

  const resolveOpeningStep = useCallback((): ReelStudioStep => {
    if (initialStep) return initialStep;
    if (skipPhotoPromptInitially) {
      if (existingReelUrl && initialMode === "roastreel") {
        return "handoff";
      }
      return "studio";
    }
    return "camera";
  }, [initialStep, skipPhotoPromptInitially, existingReelUrl, initialMode]);

  const [studioStep, setStudioStep] = useState<ReelStudioStep>(resolveOpeningStep);
  const [momentSheetOpen, setMomentSheetOpen] = useState(false);
  const [mediaMode, setMediaMode] = useState<ReelMediaMode>(initialMode);
  const [photoBlobUrl, setPhotoBlobUrl] = useState<string | null>(null);

  // Moment & quote selection state
  const [selectedMomentKind, setSelectedMomentKind] =
    useState<SelectedMomentKind>("audio");

  // Lock background document scrolling only while the full-screen studio overlay is open
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);
  const [browsingRoastId, setBrowsingRoastId] = useState<string | null>(null);
  const [momentTab, setMomentTab] = useState<MomentContentTab>("audio");
  const [pendingMoment, setPendingMoment] =
    useState<PendingMomentSelection | null>(null);

  const browsingRoast = useMemo(() => {
    if (readyRoasts.length === 0) return null;
    return (
      (browsingRoastId
        ? readyRoasts.find((r) => r.id === browsingRoastId)
        : undefined) ??
      activeRoast ??
      readyRoasts[0]
    );
  }, [readyRoasts, browsingRoastId, activeRoast]);

  const browsingHasAudio = browsingRoast
    ? browsingRoast.tier === "audio" && Boolean(browsingRoast.audio_url)
    : Boolean(roastAudioUrl);
  const previewAudioSrc =
    momentSheetOpen && momentTab === "audio" && browsingRoast?.audio_url
      ? browsingRoast.audio_url
      : effectiveRoastAudioUrl;

  const browsingData = useMemo(
    () => getRoundCatalogData(browsingRoast),
    [getRoundCatalogData, browsingRoast]
  );
  const [activePreset, setActivePreset] = useState<ReelMomentPreset>("highlight");
  const [selectedRoastId, setSelectedRoastId] = useState<string | null>(null);
  const [selectedBeatIndex, setSelectedBeatIndex] = useState<number | null>(0);
  const [selectedAwardId, setSelectedAwardId] = useState<string | null>(null);
  const [selectedClapBackId, setSelectedClapBackId] = useState<string | null>(
    null
  );
  const [clapBackEnabled, setClapBackEnabled] = useState(true);
  const [censorProfanity, setCensorProfanity] = useState(false);
  const socialSafe = censorProfanity;

  // Audio waveform & trimmer state (seconds)
  const [decodedAudioDuration, setDecodedAudioDuration] = useState<number | null>(
    null
  );
  const [decodedPeaks, setDecodedPeaks] = useState<number[] | null>(null);
  const [trimStartSec, setTrimStartSec] = useState(0);
  const [trimEndSec, setTrimEndSec] = useState(15);

  // Studio live audio/caption preview player state
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [previewCurrentSec, setPreviewCurrentSec] = useState(0);
  const [draggingMode, setDraggingMode] = useState<
    "start" | "end" | "window" | null
  >(null);
  const autoPreviewTimerRef = useRef<number | null>(null);

  // Camera state (Step 1)
  const [facingMode, setFacingMode] = useState<"environment" | "user">(
    "environment"
  );
  const [flashOn, setFlashOn] = useState(false);
  const [shutterFlashActive, setShutterFlashActive] = useState(false);
  const [liveCameraReady, setLiveCameraReady] = useState(false);

  // Cached SmackShot PNG File + Preview URL for synchronous iOS Safari navigator.share()
  const [smackShotFile, setSmackShotFile] = useState<File | null>(null);
  const [smackShotPreviewUrl, setSmackShotPreviewUrl] = useState<string | null>(
    null
  );
  const [renderingShot, setRenderingShot] = useState(false);

  // Cached RoastReel MP4 File + Object URL for two-step iOS Safari navigator.share()
  const [reelFile, setReelFile] = useState<File | null>(null);
  const [reelObjectUrl, setReelObjectUrl] = useState<string | null>(null);
  const [reelSignature, setReelSignature] = useState<string | null>(null);
  const [buildingStage, setBuildingStage] = useState<
    "idle" | "syncing" | "rendering"
  >("idle");
  const [preloadingExistingReel, setPreloadingExistingReel] = useState(false);

  // Step 4 Handoff controls
  const [handoffMuted, setHandoffMuted] = useState(false);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">(
    "idle"
  );
  const [copyAnnouncement, setCopyAnnouncement] = useState("");

  // Scaled 4:5 preview container measurement
  const [shotFrameWidth, setShotFrameWidth] = useState(340);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const libraryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const handoffVideoRef = useRef<HTMLVideoElement | null>(null);
  const smackShotCaptureRef = useRef<HTMLDivElement | null>(null);
  const reelBackdropCaptureRef = useRef<HTMLDivElement | null>(null);
  const shotFrameRef = useRef<HTMLDivElement | null>(null);
  const waveformTrackRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const lastCopyMsgRef = useRef("");

  const activePhotoUrlRef = useRef<string | null>(null);
  const activeReelUrlRef = useRef<string | null>(null);
  const activeShotPreviewUrlRef = useRef<string | null>(null);
  const loadedExistingReelUrlRef = useRef<string | null>(null);
  const bleepAudioCtxRef = useRef<AudioContext | null>(null);
  const bleepOscRef = useRef<OscillatorNode | null>(null);
  const bleepGainRef = useRef<GainNode | null>(null);
  const isBleepActiveRef = useRef(false);

  const fallbackRoast: ReelQuoteOption = useMemo(
    () => ({
      id: "fallback-roast",
      authorName: "TabSmack AI",
      text: `Somebody at ${restaurantName} ordered like the check was optional.`,
      reactionEmoji: "🔥",
      reactionCount: 0,
      hotScore: 0,
      estimatedDurationSec: 5,
      approxStartOffsetSec: 0,
    }),
    [restaurantName]
  );

  const allRoastOptions = useMemo(() => {
    const list: ReelQuoteOption[] = [];
    if (catalog.fullRoast && catalog.fullRoast.isFullRoast) {
      list.push(catalog.fullRoast);
    }
    list.push(...catalog.roasts);
    return list.length > 0 ? list : [fallbackRoast];
  }, [catalog.fullRoast, catalog.roasts, fallbackRoast]);

  const selectedRoast: ReelQuoteOption = useMemo(() => {
    if (selectedRoastId) {
      const match = allRoastOptions.find((r) => r.id === selectedRoastId);
      if (match) return match;
    }
    return catalog.roasts[0] ?? allRoastOptions[0] ?? fallbackRoast;
  }, [selectedRoastId, allRoastOptions, catalog.roasts, fallbackRoast]);

  const selectedClapBack: RoundMomentClapBackOption | null = useMemo(() => {
    if (!clapBackEnabled || activeRoundReplies.length === 0) {
      return null;
    }
    if (selectedClapBackId) {
      const match = activeRoundReplies.find((c) => c.id === selectedClapBackId);
      if (match) return match;
    }
    return activeRoundReplies[0] ?? null;
  }, [clapBackEnabled, activeRoundReplies, selectedClapBackId]);

  const selectedAward: RoundMomentAwardOption | null = useMemo(() => {
    if (selectedMomentKind !== "award" || activeRoundAwards.length === 0) {
      return null;
    }
    if (selectedAwardId) {
      const match = activeRoundAwards.find((a) => a.id === selectedAwardId);
      if (match) return match;
    }
    return activeRoundAwards[0] ?? null;
  }, [selectedMomentKind, activeRoundAwards, selectedAwardId]);

  const activeBeats: BeatTiming[] = useMemo(
    () => activeRoast?.beat_timings ?? [],
    [activeRoast]
  );
  const selectedBeat: BeatTiming | null = useMemo(() => {
    if (
      selectedMomentKind !== "audio" ||
      activePreset === "full" ||
      selectedBeatIndex === null ||
      activeBeats.length === 0
    ) {
      return null;
    }
    return (
      activeBeats.find((b) => b.index === selectedBeatIndex) ??
      activeBeats[0] ??
      null
    );
  }, [selectedMomentKind, activePreset, selectedBeatIndex, activeBeats]);

  // Hero quote displayed on the 4:5 SmackShot card (spotlight Award or Clap Back when selected)
  const smackShotDisplayAuthor =
    selectedMomentKind === "award" && selectedAward
      ? `${selectedAward.dinerName} · ${selectedAward.awardTitle}`
      : selectedMomentKind === "clapback" && selectedClapBack
        ? selectedClapBack.authorName
        : selectedRoast.authorName;
  const previewAudioRoast =
    momentSheetOpen && momentTab === "audio" && browsingRoast
      ? browsingRoast
      : activeRoast;

  const slicedClipWords: TranscriptWordTiming[] = useMemo(() => {
    const isAudioMode =
      (momentSheetOpen && momentTab === "audio" && browsingHasAudio) ||
      selectedMomentKind === "audio";
    if (!isAudioMode) return [];
    const words = previewAudioRoast?.word_timings ?? [];
    if (words.length === 0) return [];
    return words.filter(
      (w) => w.endSec > trimStartSec + 0.03 && w.startSec < trimEndSec - 0.03
    );
  }, [
    momentSheetOpen,
    momentTab,
    browsingHasAudio,
    selectedMomentKind,
    previewAudioRoast?.word_timings,
    trimStartSec,
    trimEndSec,
  ]);

  const smackShotDisplayText = useMemo(() => {
    if (selectedMomentKind === "award" && selectedAward) {
      return selectedAward.reason;
    }
    if (selectedMomentKind === "clapback" && selectedClapBack) {
      return selectedClapBack.text;
    }
    if (slicedClipWords.length > 0) {
      return slicedClipWords.map((w) => w.word).join(" ");
    }
    if (selectedBeat) {
      return selectedBeat.text;
    }
    return selectedRoast.text;
  }, [
    selectedMomentKind,
    selectedAward,
    selectedClapBack,
    slicedClipWords,
    selectedBeat,
    selectedRoast.text,
  ]);
  const smackShotSecondaryAuthor =
    selectedMomentKind === "clapback" || selectedMomentKind === "award"
      ? null
      : selectedClapBack?.authorName;
  const smackShotSecondaryText =
    selectedMomentKind === "clapback" || selectedMomentKind === "award"
      ? null
      : selectedClapBack?.text;

  // Total untrimmed duration for the currently selected roast + clap back
  const totalClipDurationSec = useMemo(() => {
    const isBrowsingAudio =
      momentSheetOpen && momentTab === "audio" && browsingHasAudio;
    if (
      (selectedRoast.isFullRoast || isBrowsingAudio) &&
      decodedAudioDuration &&
      decodedAudioDuration > 1
    ) {
      return Number(
        (
          decodedAudioDuration +
          (!isBrowsingAudio && selectedClapBack
            ? selectedClapBack.estimatedDurationSec + 0.4
            : 0)
        ).toFixed(2)
      );
    }
    const base =
      selectedRoast.estimatedDurationSec +
      (selectedClapBack ? selectedClapBack.estimatedDurationSec + 0.4 : 0);
    return Math.max(4, Math.round(base));
  }, [
    momentSheetOpen,
    momentTab,
    browsingHasAudio,
    selectedRoast,
    selectedClapBack,
    decodedAudioDuration,
  ]);

  // Reset trim window sensibly whenever clip duration or preset changes
  useEffect(() => {
    if (activePreset === "highlight") {
      if (selectedBeat) {
        setTrimStartSec(selectedBeat.startSec);
        setTrimEndSec(selectedBeat.endSec);
        setPreviewCurrentSec(0);
      } else {
        const win = Math.min(15, totalClipDurationSec);
        setTrimStartSec(0);
        setTrimEndSec(win);
        setPreviewCurrentSec(0);
      }
    } else if (activePreset === "full") {
      setTrimStartSec(0);
      setTrimEndSec(totalClipDurationSec);
      setPreviewCurrentSec(0);
    } else if (activePreset === "clapback") {
      const win = Math.min(15, totalClipDurationSec);
      setTrimStartSec(Math.max(0, totalClipDurationSec - win));
      setTrimEndSec(totalClipDurationSec);
      setPreviewCurrentSec(0);
    } else {
      // Preserve user's custom cropped window; only clamp if total duration shrank
      setTrimStartSec((prev) =>
        Math.max(0, Math.min(prev, Math.max(0, totalClipDurationSec - 1.5)))
      );
      setTrimEndSec((prev) =>
        Math.max(
          Math.min(prev, totalClipDurationSec),
          Math.min(totalClipDurationSec, 1.5)
        )
      );
    }
  }, [totalClipDurationSec, activePreset, selectedBeat]);

  const exactClipDurationSec = Math.max(0.5, trimEndSec - trimStartSec);
  const selectedDurationSec = Math.max(
    1,
    Math.round(Math.max(exactClipDurationSec, 1))
  );
  const isTrimmedWindow =
    trimStartSec > 0.08 || trimEndSec < totalClipDurationSec - 0.15;

  const currentSelectionSignature = `${activeRoast?.id ?? "default"}|${photoBlobUrl ?? "receipt"}|${selectedMomentKind}|${selectedRoast.id}|${selectedBeat?.index ?? "none"}|${selectedAward?.id ?? "none"}|${selectedClapBack?.id ?? "none"}|${socialSafe}|${trimStartSec.toFixed(2)}-${trimEndSec.toFixed(2)}`;

  const replacePhotoBlobUrl = useCallback((nextUrl: string | null) => {
    if (activePhotoUrlRef.current && activePhotoUrlRef.current !== nextUrl) {
      URL.revokeObjectURL(activePhotoUrlRef.current);
    }
    activePhotoUrlRef.current = nextUrl;
    setPhotoBlobUrl(nextUrl);
  }, []);

  const replaceReelObjectUrl = useCallback((nextUrl: string | null) => {
    if (activeReelUrlRef.current && activeReelUrlRef.current !== nextUrl) {
      URL.revokeObjectURL(activeReelUrlRef.current);
    }
    activeReelUrlRef.current = nextUrl;
    setReelObjectUrl(nextUrl);
  }, []);

  const replaceShotPreviewUrl = useCallback((nextUrl: string | null) => {
    if (
      activeShotPreviewUrlRef.current &&
      activeShotPreviewUrlRef.current !== nextUrl
    ) {
      URL.revokeObjectURL(activeShotPreviewUrlRef.current);
    }
    activeShotPreviewUrlRef.current = nextUrl;
    setSmackShotPreviewUrl(nextUrl);
  }, []);

  const stopCameraStream = useCallback(() => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    }
    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = null;
    }
    setLiveCameraReady(false);
  }, []);

  const dragCleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, []);

  const wasOpenRef = useRef(false);

  // Initialize studio state on open (only on false -> true transition so state refreshes don't reset active work)
  useEffect(() => {
    const wasOpen = wasOpenRef.current;
    wasOpenRef.current = open;

    if (open) {
      if (wasOpen) return;
      const targetRoast =
        (initialRoastId
          ? readyRoasts.find((r) => r.id === initialRoastId)
          : undefined) ??
        readyRoasts[0] ??
        null;
      const targetRoundId = targetRoast?.id ?? null;
      const targetData = getRoundCatalogData(targetRoast);
      const targetHasAudio = targetRoast
        ? targetRoast.tier === "audio" && Boolean(targetRoast.audio_url)
        : Boolean(roastAudioUrl);

      setActiveRoastId(targetRoundId);
      setBrowsingRoastId(targetRoundId);
      setStudioStep(resolveOpeningStep());
      setMomentSheetOpen(false);
      setIsPreviewPlaying(false);
      setCopyStatus("idle");
      setCopyAnnouncement("");

      if (initialBanterId) {
        const targetReply = targetData.replies.find(
          (r) => r.banterId === initialBanterId
        );
        setMediaMode("smackshot");
        setSelectedMomentKind("clapback");
        setClapBackEnabled(true);
        setSelectedClapBackId(
          targetReply?.id ?? targetData.replies[0]?.id ?? null
        );
        if (targetData.catalog.roasts[0]) {
          setSelectedRoastId(targetData.catalog.roasts[0].id);
        }
      } else if (targetHasAudio && initialMode === "roastreel") {
        setMediaMode("roastreel");
        setSelectedMomentKind("audio");
        setActivePreset("highlight");
        setClapBackEnabled(false);
        setSelectedRoastId(
          targetData.catalog.fullRoast?.id ??
            targetData.catalog.roasts[0]?.id ??
            null
        );
      } else if (targetHasAudio) {
        setMediaMode(initialMode);
        setSelectedMomentKind("audio");
        setActivePreset("highlight");
        setClapBackEnabled(false);
        setSelectedRoastId(
          targetData.catalog.fullRoast?.id ??
            targetData.catalog.roasts[0]?.id ??
            null
        );
      } else {
        setMediaMode("smackshot");
        setSelectedMomentKind("text");
        setActivePreset("highlight");
        setClapBackEnabled(false);
        setSelectedRoastId(targetData.catalog.roasts[0]?.id ?? null);
      }
    } else {
      stopCameraStream();
      setIsPreviewPlaying(false);
      previewAudioRef.current?.pause();
    }
  }, [
    open,
    initialMode,
    initialRoastId,
    initialBanterId,
    readyRoasts,
    roastAudioUrl,
    getRoundCatalogData,
    resolveOpeningStep,
    stopCameraStream,
  ]);

  // Cleanup object URLs and media streams on unmount
  useEffect(() => {
    return () => {
      stopCameraStream();
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (activePhotoUrlRef.current) {
        URL.revokeObjectURL(activePhotoUrlRef.current);
      }
      if (activeReelUrlRef.current) {
        URL.revokeObjectURL(activeReelUrlRef.current);
      }
      if (activeShotPreviewUrlRef.current) {
        URL.revokeObjectURL(activeShotPreviewUrlRef.current);
      }
    };
  }, [stopCameraStream]);

  // Escape key handling (closes Step 3 sheet first, otherwise closes studio)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (momentSheetOpen) {
          setMomentSheetOpen(false);
        } else {
          onOpenChange(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, momentSheetOpen, onOpenChange]);

  // Measure 4:5 SmackShot studio frame width for crisp responsive scaling
  useEffect(() => {
    if (!open || studioStep !== "studio" || mediaMode !== "smackshot") return;
    const el = shotFrameRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 80) {
        setShotFrameWidth(rect.width);
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, studioStep, mediaMode]);

  // Step 1 Live WebRTC Camera Stream
  useEffect(() => {
    if (!open || studioStep !== "camera") {
      stopCameraStream();
      return;
    }

    let cancelled = false;
    setLiveCameraReady(false);

    (async () => {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        cameraStreamRef.current = stream;
        if (cameraVideoRef.current) {
          cameraVideoRef.current.srcObject = stream;
          await cameraVideoRef.current.play().catch(() => {});
          if (!cancelled) {
            setLiveCameraReady(true);
          }
        }
      } catch {
        // User denied camera permission or non-HTTPS dev context; shutter falls back to native file input
        if (!cancelled) {
          setLiveCameraReady(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [open, studioStep, facingMode, stopCameraStream]);

  // Hardware torch control when flashOn toggles on supported mobile rear cameras
  useEffect(() => {
    const track = cameraStreamRef.current?.getVideoTracks()?.[0];
    if (!track || typeof track.getCapabilities !== "function") return;
    const capabilities = track.getCapabilities() as MediaTrackCapabilities & {
      torch?: boolean;
    };
    if (capabilities?.torch) {
      track
        .applyConstraints({
          advanced: [{ torch: flashOn } as MediaTrackConstraintSet],
        })
        .catch(() => {});
    }
  }, [flashOn, liveCameraReady]);

  // Decode real ElevenLabs MP3 waveform peaks & duration when previewAudioSrc exists
  useEffect(() => {
    if (!open || !previewAudioSrc) {
      setDecodedAudioDuration(null);
      setDecodedPeaks(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(previewAudioSrc);
        if (!res.ok) return;
        const buf = await res.arrayBuffer();
        if (cancelled) return;
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        try {
          const audioBuffer = await ctx.decodeAudioData(buf.slice(0));
          if (cancelled) return;
          setDecodedAudioDuration(audioBuffer.duration);
          const channel = audioBuffer.getChannelData(0);
          const blockSize = Math.max(
            1,
            Math.floor(channel.length / HIGH_RES_PEAK_COUNT)
          );
          const rawPeaks: number[] = [];
          let maxPeak = 0.01;
          for (let i = 0; i < HIGH_RES_PEAK_COUNT; i++) {
            const start = i * blockSize;
            let sum = 0;
            let count = 0;
            for (
              let j = start;
              j < Math.min(channel.length, start + blockSize);
              j += 8
            ) {
              sum += Math.abs(channel[j]);
              count++;
            }
            const avg = count > 0 ? sum / count : 0.1;
            rawPeaks.push(avg);
            if (avg > maxPeak) maxPeak = avg;
          }
          setDecodedPeaks(
            rawPeaks.map((p) => Math.max(0.18, Math.min(1, p / maxPeak)))
          );
        } finally {
          void ctx.close().catch(() => {});
        }
      } catch {
        // Fallback to synthetic waveform
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, previewAudioSrc]);

  const activeClipText = useMemo(() => {
    const parts = [smackShotDisplayText];
    if (smackShotSecondaryText) {
      parts.push(smackShotSecondaryText);
    }
    return parts.filter(Boolean).join(" ");
  }, [smackShotDisplayText, smackShotSecondaryText]);

  const clipHasProfanity = useMemo(
    () => containsProfanity(activeClipText),
    [activeClipText]
  );

  const activeClipBleepSpans = useMemo(() => {
    const words = previewAudioRoast?.word_timings ?? [];
    if (words.length === 0) return [];
    return findProfanitySpans(words, 0.04);
  }, [previewAudioRoast?.word_timings]);

  const stopPreviewBleep = useCallback(() => {
    if (bleepOscRef.current) {
      try {
        bleepOscRef.current.stop();
        bleepOscRef.current.disconnect();
      } catch {
        // Ignore already-stopped oscillator
      }
      bleepOscRef.current = null;
    }
    if (bleepGainRef.current) {
      try {
        bleepGainRef.current.disconnect();
      } catch {
        // ignore
      }
      bleepGainRef.current = null;
    }
    isBleepActiveRef.current = false;
    if (previewAudioRef.current) {
      previewAudioRef.current.muted = false;
    }
  }, []);

  const setPreviewBleepActive = useCallback(
    (active: boolean) => {
      if (active === isBleepActiveRef.current) return;
      if (!active) {
        stopPreviewBleep();
        return;
      }
      try {
        if (previewAudioRef.current) {
          previewAudioRef.current.muted = true;
        }
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return;
        if (!bleepAudioCtxRef.current || bleepAudioCtxRef.current.state === "closed") {
          bleepAudioCtxRef.current = new AudioCtx();
        }
        const ctx = bleepAudioCtxRef.current;
        if (ctx.state === "suspended") {
          void ctx.resume().catch(() => {});
        }
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = 1000;
        gain.gain.value = 0.14;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        bleepOscRef.current = osc;
        bleepGainRef.current = gain;
        isBleepActiveRef.current = true;
      } catch {
        // Fallback: audio stays muted over the word if Web Audio is blocked
      }
    },
    [stopPreviewBleep]
  );

  // Live audio / caption preview playback timer in Steps 2 & 3
  useEffect(() => {
    if (!open || !isPreviewPlaying || studioStep !== "studio") {
      previewAudioRef.current?.pause();
      stopPreviewBleep();
      return;
    }

    const audioEl = previewAudioRef.current;
    const isBrowsingAudio =
      momentSheetOpen && momentTab === "audio" && browsingHasAudio;
    const canUseRealAudio =
      Boolean(previewAudioSrc && audioEl) &&
      (isBrowsingAudio ||
        selectedRoast.isFullRoast ||
        selectedRoast.approxStartOffsetSec === 0);

    if (canUseRealAudio && audioEl) {
      const startAt =
        isBrowsingAudio || selectedRoast.isFullRoast
          ? trimStartSec
          : selectedRoast.approxStartOffsetSec + trimStartSec;
      const endAt = startAt + exactClipDurationSec;
      const desiredTime = Math.min(
        Math.max(startAt, endAt - 0.05),
        Math.max(startAt, startAt + previewCurrentSec)
      );

      // Always seek to the exact trimmed start (+ current relative playhead) when starting playback
      if (
        audioEl.currentTime < startAt - 0.04 ||
        audioEl.currentTime >= endAt - 0.04 ||
        Math.abs(audioEl.currentTime - desiredTime) > 0.08
      ) {
        try {
          audioEl.currentTime = desiredTime;
        } catch {
          // Ignore if metadata not yet loaded
        }
      }
      void audioEl.play().catch(() => {});

      const id = window.setInterval(() => {
        const curAbs = audioEl.currentTime;
        const rel = Math.max(0, curAbs - startAt);
        if (censorProfanity && activeClipBleepSpans.length > 0) {
          const inBleep = activeClipBleepSpans.some(
            (s) => curAbs >= s.startSec && curAbs <= s.endSec
          );
          setPreviewBleepActive(inBleep);
        } else {
          setPreviewBleepActive(false);
        }
        if (curAbs >= endAt - 0.02 || rel >= exactClipDurationSec - 0.02) {
          setPreviewBleepActive(false);
          if (autoPreviewTimerRef.current) {
            window.clearTimeout(autoPreviewTimerRef.current);
            autoPreviewTimerRef.current = null;
            audioEl.pause();
            try {
              audioEl.currentTime = startAt;
            } catch {
              // ignore
            }
            setPreviewCurrentSec(0);
            setIsPreviewPlaying(false);
          } else {
            try {
              audioEl.currentTime = startAt;
            } catch {
              // ignore
            }
            setPreviewCurrentSec(0);
          }
        } else {
          setPreviewCurrentSec(rel);
        }
      }, 40);

      return () => {
        window.clearInterval(id);
        audioEl.pause();
        stopPreviewBleep();
      };
    }

    // Simulated word-by-word kinetic caption preview when MP3 isn't synthesized yet
    const startedAt = performance.now() - previewCurrentSec * 1000;
    const id = window.setInterval(() => {
      const elapsed = (performance.now() - startedAt) / 1000;
      if (elapsed >= exactClipDurationSec) {
        setPreviewCurrentSec(0);
        setIsPreviewPlaying(false);
      } else {
        setPreviewCurrentSec(elapsed);
      }
    }, 80);

    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    open,
    isPreviewPlaying,
    studioStep,
    momentSheetOpen,
    momentTab,
    browsingHasAudio,
    previewAudioSrc,
    selectedRoast.id,
    selectedRoast.isFullRoast,
    selectedRoast.approxStartOffsetSec,
    trimStartSec,
    exactClipDurationSec,
    stopPreviewBleep,
    setPreviewBleepActive,
    censorProfanity,
    activeClipBleepSpans,
  ]);

  // Pre-fetch existing table reel MP4 into a client File when opening a dropped reel
  useEffect(() => {
    if (!open || !existingReelUrl) {
      return;
    }
    if (studioStep !== "handoff") {
      return;
    }
    if (loadedExistingReelUrlRef.current === existingReelUrl) {
      return;
    }
    let cancelled = false;
    setPreloadingExistingReel(true);
    setReelFile(null);
    replaceReelObjectUrl(null);
    (async () => {
      try {
        const res = await fetch(existingReelUrl);
        if (!res.ok) return;
        const blob = await res.blob();
        if (cancelled) return;
        const file = new File([blob], `tabsmack-reel-${slug}.mp4`, {
          type: "video/mp4",
        });
        loadedExistingReelUrlRef.current = existingReelUrl;
        setReelFile(file);
        replaceReelObjectUrl(URL.createObjectURL(blob));
        setReelSignature(currentSelectionSignature);
      } catch {
        // User can rebuild in studio if preload fails
      } finally {
        if (!cancelled) {
          setPreloadingExistingReel(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    studioStep,
    existingReelUrl,
    slug,
    currentSelectionSignature,
    replaceReelObjectUrl,
  ]);

  // Silently render & cache 1080x1350 SmackShot PNG File in the background
  useEffect(() => {
    if (!open || studioStep === "camera") return;
    let cancelled = false;
    setRenderingShot(true);

    const timer = window.setTimeout(async () => {
      const node = smackShotCaptureRef.current;
      if (!node || cancelled) {
        setRenderingShot(false);
        return;
      }
      try {
        const blob = await domToBlob(node, {
          width: 1080,
          height: 1350,
          scale: 1,
          type: "image/png",
        });
        if (cancelled || !blob) return;
        const file = new File([blob], `tabsmack-shot-${slug}.png`, {
          type: "image/png",
        });
        setSmackShotFile(file);
        replaceShotPreviewUrl(URL.createObjectURL(blob));
      } catch (err) {
        console.error("[SmackShot] domToBlob failed:", err);
      } finally {
        if (!cancelled) {
          setRenderingShot(false);
        }
      }
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    open,
    studioStep,
    slug,
    photoBlobUrl,
    selectedRoast.id,
    selectedRoast.text,
    selectedClapBack?.id,
    selectedClapBack?.text,
    socialSafe,
    replaceShotPreviewUrl,
  ]);

  async function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const safeUrl = await fileToSafeBlobUrl(file);
    replacePhotoBlobUrl(safeUrl);
    setStudioStep("studio");
    e.target.value = "";
  }

  async function handleShutterCapture() {
    const video = cameraVideoRef.current;
    if (liveCameraReady && video && video.videoWidth > 0 && video.videoHeight > 0) {
      if (flashOn) {
        setShutterFlashActive(true);
        window.setTimeout(() => setShutterFlashActive(false), 180);
      }
      const maxDim = 1620;
      const ratio = Math.min(
        1,
        maxDim / Math.max(video.videoWidth, video.videoHeight)
      );
      const targetW = Math.round(video.videoWidth * ratio);
      const targetH = Math.round(video.videoHeight * ratio);
      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        if (facingMode === "user") {
          ctx.translate(targetW, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(video, 0, 0, targetW, targetH);
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", 0.92)
        );
        if (blob) {
          if (typeof navigator !== "undefined" && "vibrate" in navigator) {
            navigator.vibrate?.(30);
          }
          replacePhotoBlobUrl(URL.createObjectURL(blob));
          setStudioStep("studio");
          return;
        }
      }
    }
    // Fallback to native mobile camera file picker
    cameraInputRef.current?.click();
  }

  function handleSelectReceiptBackdrop() {
    replacePhotoBlobUrl(null);
    setStudioStep("studio");
  }

  function openMomentSheet(preferredTab?: MomentContentTab) {
    const startRoundId = activeRoast?.id ?? null;
    setBrowsingRoastId(startRoundId);

    let nextTab: MomentContentTab;
    if (preferredTab === "clapbacks") {
      nextTab = "clapbacks";
    } else if (preferredTab === "awards") {
      nextTab = "awards";
    } else if (preferredTab === "audio" && effectiveHasAudio) {
      nextTab = "audio";
    } else if (preferredTab === "text") {
      nextTab = "text";
    } else {
      nextTab = effectiveHasAudio ? "audio" : "text";
    }
    setMomentTab(nextTab);

    setPendingMoment({
      kind: selectedMomentKind,
      roastOptionId: selectedRoast.id,
      preset: activePreset,
      awardId: selectedAward?.id ?? null,
      clapBackId: clapBackEnabled ? selectedClapBack?.id ?? null : null,
      beatIndex: selectedBeatIndex,
    });
    setMomentSheetOpen(true);
  }

  function handleSelectBrowsingRound(nextRoast: HydratedRoast) {
    setBrowsingRoastId(nextRoast.id);
    const nextHasAudio =
      nextRoast.tier === "audio" && Boolean(nextRoast.audio_url);
    const nextData = getRoundCatalogData(nextRoast);
    const nextTab: MomentContentTab =
      momentTab === "audio" && !nextHasAudio ? "text" : momentTab;
    setMomentTab(nextTab);

    if (nextTab === "audio" && nextHasAudio) {
      const nextBeats = nextRoast.beat_timings ?? [];
      setPendingMoment({
        kind: "audio",
        roastOptionId:
          nextData.catalog.fullRoast?.id ??
          nextData.catalog.roasts[0]?.id ??
          null,
        preset: "highlight",
        awardId: null,
        clapBackId: null,
        beatIndex: nextBeats.length > 0 ? nextBeats[0].index : null,
      });
    } else if (nextTab === "awards") {
      setPendingMoment({
        kind: "award",
        roastOptionId: nextData.catalog.roasts[0]?.id ?? null,
        preset: "highlight",
        awardId: nextData.awards[0]?.id ?? null,
        clapBackId: null,
      });
    } else if (nextTab === "clapbacks") {
      setPendingMoment({
        kind: "clapback",
        roastOptionId: nextData.catalog.roasts[0]?.id ?? null,
        preset: "clapback",
        awardId: null,
        clapBackId: nextData.replies[0]?.id ?? null,
      });
    } else {
      setPendingMoment({
        kind: "text",
        roastOptionId: nextData.catalog.roasts[0]?.id ?? null,
        preset: "highlight",
        awardId: null,
        clapBackId: null,
      });
    }
  }

  function handleApplyMoment() {
    const targetRoast =
      (browsingRoastId
        ? readyRoasts.find((r) => r.id === browsingRoastId)
        : undefined) ?? activeRoast;
    const targetData = getRoundCatalogData(targetRoast);
    const targetRoundChanged =
      (targetRoast?.id ?? null) !== (activeRoast?.id ?? null);

    if (targetRoundChanged) {
      setActiveRoastId(targetRoast?.id ?? null);
      // Invalidate cached exports on round switch while preserving photoBlobUrl & socialSafe
      setReelFile(null);
      replaceReelObjectUrl(null);
      setReelSignature(null);
      setSmackShotFile(null);
    }

    const choice = pendingMoment;
    if (choice) {
      if (choice.kind === "audio") {
        const keepCustomTrim =
          !targetRoundChanged &&
          choice.preset !== "full" &&
          activePreset === "custom";
        setSelectedMomentKind("audio");
        if (!keepCustomTrim) {
          setActivePreset(choice.preset);
        }
        setSelectedBeatIndex(
          choice.preset === "full" ? null : (choice.beatIndex ?? 0)
        );
        setSelectedRoastId(
          choice.roastOptionId ??
            targetData.catalog.fullRoast?.id ??
            targetData.catalog.roasts[0]?.id ??
            null
        );
        setClapBackEnabled(false);
      } else if (choice.kind === "text") {
        setSelectedMomentKind("text");
        setActivePreset("highlight");
        setSelectedRoastId(
          choice.roastOptionId ?? targetData.catalog.roasts[0]?.id ?? null
        );
        setClapBackEnabled(false);
        if (mediaMode === "roastreel") {
          setMediaMode("smackshot");
          toast(t.reels.switchedToSmackShotToast);
        }
      } else if (choice.kind === "award") {
        setSelectedMomentKind("award");
        setActivePreset("highlight");
        setSelectedAwardId(
          choice.awardId ?? targetData.awards[0]?.id ?? null
        );
        setClapBackEnabled(false);
        if (mediaMode === "roastreel") {
          setMediaMode("smackshot");
          toast(t.reels.switchedToSmackShotToast);
        }
      } else if (choice.kind === "clapback") {
        setSelectedMomentKind("clapback");
        setActivePreset("clapback");
        setClapBackEnabled(true);
        setSelectedClapBackId(
          choice.clapBackId ?? targetData.replies[0]?.id ?? null
        );
        if (mediaMode === "roastreel") {
          setMediaMode("smackshot");
          toast(t.reels.switchedToSmackShotToast);
        }
      }
    }

    setIsPreviewPlaying(false);
    setMomentSheetOpen(false);
  }

  function handleSelectTopMode(mode: ReelMediaMode) {
    if (mode === mediaMode) return;
    if (mode === "smackshot") {
      setMediaMode("smackshot");
      return;
    }

    // Switching to RoastReel 9:16 requires audio
    if (!effectiveHasAudio) {
      toast.info(t.reels.noAudioInRoundToast);
      openMomentSheet("text");
      return;
    }

    if (selectedMomentKind !== "audio") {
      setSelectedMomentKind("audio");
      setActivePreset("highlight");
      setClapBackEnabled(false);
      setSelectedRoastId(
        catalog.fullRoast?.id ?? catalog.roasts[0]?.id ?? null
      );
      toast(t.reels.switchedToAudioForReelToast);
    }
    setMediaMode("roastreel");
  }

  function handleToggleCensorProfanity() {
    const next = !censorProfanity;
    setCensorProfanity(next);
    // Invalidate cached SmackShot PNG and RoastReel MP4 exports so next share/finalize reflects new state
    setSmackShotFile(null);
    replaceShotPreviewUrl(null);
    setReelFile(null);
    replaceReelObjectUrl(null);
    setReelSignature(null);
    loadedExistingReelUrlRef.current = null;
    if (!next) {
      stopPreviewBleep();
    }
    if (effectiveExplicitMode && !next) {
      toast.info(t.reels.afterDarkWarning);
    } else {
      toast(next ? t.reels.censorOnToast : t.reels.censorOffToast);
    }
  }

  function triggerBriefPreview(seekAbsSec: number, nextStartSec: number, durationMs = 2200) {
    if (autoPreviewTimerRef.current) {
      window.clearTimeout(autoPreviewTimerRef.current);
      autoPreviewTimerRef.current = null;
    }
    const audioEl = previewAudioRef.current;
    if (audioEl) {
      try {
        audioEl.currentTime = seekAbsSec;
      } catch {
        // Ignore if metadata not yet loaded
      }
    }
    setPreviewCurrentSec(Math.max(0, seekAbsSec - nextStartSec));
    setIsPreviewPlaying(true);
    autoPreviewTimerRef.current = window.setTimeout(() => {
      setIsPreviewPlaying(false);
      autoPreviewTimerRef.current = null;
    }, durationMs);
  }

  // Draggable waveform bracket pointer handler
  function startWaveformDrag(
    e: React.PointerEvent,
    mode: "start" | "end" | "window",
    viewStartSec: number,
    viewSpanSec: number
  ) {
    e.preventDefault();
    e.stopPropagation();
    const track = waveformTrackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;

    if (autoPreviewTimerRef.current) {
      window.clearTimeout(autoPreviewTimerRef.current);
      autoPreviewTimerRef.current = null;
    }

    const startX = e.clientX;
    const initStart = trimStartSec;
    const initEnd = trimEndSec;
    const windowLen = Math.max(2, initEnd - initStart);
    const minWindow = Math.min(2, totalClipDurationSec);
    let latestStart = initStart;
    let latestEnd = initEnd;

    setActivePreset("custom");
    setIsPreviewPlaying(false);
    setDraggingMode(mode);

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dSec = (dx / rect.width) * viewSpanSec;

      if (mode === "window") {
        const clampedStart = Math.max(
          viewStartSec,
          Math.min(
            Math.min(totalClipDurationSec, viewStartSec + viewSpanSec) - windowLen,
            initStart + dSec
          )
        );
        latestStart = Number(clampedStart.toFixed(2));
        latestEnd = Number((clampedStart + windowLen).toFixed(2));
        setTrimStartSec(latestStart);
        setTrimEndSec(latestEnd);
        setPreviewCurrentSec(0);
      } else if (mode === "start") {
        const nextStart = Math.max(
          0,
          Math.min(initEnd - minWindow, initStart + dSec)
        );
        latestStart = Number(nextStart.toFixed(2));
        setTrimStartSec(latestStart);
        setPreviewCurrentSec(0);
      } else {
        const nextEnd = Math.min(
          totalClipDurationSec,
          Math.max(initStart + minWindow, initEnd + dSec)
        );
        latestEnd = Number(nextEnd.toFixed(2));
        setTrimEndSec(latestEnd);
        setPreviewCurrentSec(0);
      }
    };

    dragCleanupRef.current?.();

    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      setDraggingMode(null);
      if (dragCleanupRef.current === cleanup) {
        dragCleanupRef.current = null;
      }
    };

    const onUp = () => {
      cleanup();
      if (mode === "start") {
        triggerBriefPreview(latestStart, latestStart);
      } else if (mode === "end") {
        const seekAt = Math.max(latestStart, latestEnd - 2);
        triggerBriefPreview(seekAt, latestStart);
      }
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  // SYNCHRONOUS tap handler for iOS Safari SmackShot share
  function handleShareSmackShot(advanceToHandoff = false) {
    if (!smackShotFile) return;
    setIsPreviewPlaying(false);
    if (advanceToHandoff) {
      setStudioStep("handoff");
    }
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      (!navigator.canShare || navigator.canShare({ files: [smackShotFile] }))
    ) {
      void navigator
        .share({
          files: [smackShotFile],
          title: `TabSmack: ${restaurantName}`,
        })
        .then(() => {
          analytics.share({
            method: "native_share",
            contentType: "smackshot",
            persona: effectivePersona,
            smackLevel: effectiveSmackLevel,
          });
        })
        .catch(() => {
          // User dismissed share sheet; Step 4 fallback remains visible
        });
      return;
    }
    if (!advanceToHandoff) {
      triggerFileDownload(smackShotFile);
      toast.success(t.reels.shotSavedToast);
    }
  }

  function handleSaveCurrentMedia() {
    const file = mediaMode === "smackshot" ? smackShotFile : reelFile;
    if (!file) return;

    // On mobile (especially iOS Safari), `<a download>` saves to the Files app, not Photos.
    // Opening the native share sheet synchronously exposes "Save Image" / "Save Video" to Photos.
    const canNativeShareFile =
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [file] });

    const isTouchMobile =
      typeof window !== "undefined" &&
      (window.matchMedia?.("(pointer: coarse)").matches ||
        /iPhone|iPad|iPod|Android/i.test(navigator.userAgent));

    if (canNativeShareFile && isTouchMobile) {
      toast.info(
        mediaMode === "smackshot"
          ? t.reels.saveToPhotosHintShot
          : t.reels.saveToPhotosHintVideo
      );
      void navigator
        .share({
          files: [file],
          title:
            mediaMode === "smackshot"
              ? `TabSmack: ${restaurantName}`
              : `TabSmack RoastReel: ${restaurantName}`,
        })
        .catch(() => {
          // User dismissed share sheet
        });
      return;
    }

    triggerFileDownload(file);
    toast.success(
      mediaMode === "smackshot"
        ? t.reels.shotSavedToast
        : t.reels.videoSavedToast
    );
  }

  // Tap 1: Build RoastReel (captures bg_9x16.png, calls FFmpeg API with -ss/-to, advances to Step 4)
  async function handleBuildRoastReel() {
    setIsPreviewPlaying(false);

    if (effectiveTier !== "audio_upgrade") {
      onRequestFullUpgrade();
      return;
    }

    if (hasReadyReelForSelection) {
      setStudioStep("handoff");
      return;
    }

    const bgNode = reelBackdropCaptureRef.current;
    if (!bgNode) return;

    setBuildingStage("syncing");
    const stageTimer = window.setTimeout(() => {
      setBuildingStage((prev) => (prev === "syncing" ? "rendering" : prev));
    }, 1400);

    try {
      const bgBlob = await domToBlob(bgNode, {
        width: 1080,
        height: 1920,
        scale: 1,
        type: "image/png",
      });
      if (!bgBlob) {
        throw new Error("Could not capture 9:16 backdrop");
      }

      const formData = new FormData();
      formData.append("slug", slug);
      if (activeRoast?.id) {
        formData.append("roastId", activeRoast.id);
      }
      formData.append("background", bgBlob, "bg_9x16.png");
      formData.append("roastText", selectedRoast.text);
      const displayClipQuote = censorProfanity
        ? maskProfanityText(smackShotDisplayText)
        : smackShotDisplayText;
      formData.append("displayQuoteText", displayClipQuote);
      formData.append(
        "useFullRoastAudio",
        selectedRoast.isFullRoast || selectedMomentKind === "audio"
          ? "true"
          : "false"
      );
      if (selectedClapBack) {
        formData.append("clapBackText", selectedClapBack.text);
      }
      formData.append("censorProfanity", censorProfanity ? "true" : "false");
      formData.append("socialSafe", censorProfanity ? "true" : "false");
      formData.append("creatorName", creatorName);
      if (isTrimmedWindow) {
        formData.append("trimStart", trimStartSec.toFixed(3));
        formData.append("trimEnd", trimEndSec.toFixed(3));
      }

      const res = await fetch("/api/reels/generate", {
        method: "POST",
        body: formData,
      });

      if (res.status === 402) {
        onRequestFullUpgrade();
        return;
      }

      const data = (await res.json().catch(() => ({}))) as {
        videoUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.videoUrl) {
        throw new Error(data.error || t.reels.reelErrorToast);
      }

      const videoRes = await fetch(data.videoUrl);
      if (!videoRes.ok) {
        throw new Error(t.reels.reelErrorToast);
      }
      const mp4Blob = await videoRes.blob();
      const mp4File = new File([mp4Blob], `tabsmack-reel-${slug}.mp4`, {
        type: "video/mp4",
      });

      setReelFile(mp4File);
      replaceReelObjectUrl(URL.createObjectURL(mp4Blob));
      setReelSignature(currentSelectionSignature);
      setHandoffMuted(false);
      setStudioStep("handoff");

      toast.success(t.reels.reelDroppedToast);
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        navigator.vibrate?.(50);
      }
      await onReelGenerated();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t.reels.reelErrorToast
      );
    } finally {
      window.clearTimeout(stageTimer);
      setBuildingStage("idle");
    }
  }

  // Tap 2 (Step 4): SYNCHRONOUS tap handler for iOS Safari MP4 share
  function handleShareRoastReel() {
    if (!reelFile) return;
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      (!navigator.canShare || navigator.canShare({ files: [reelFile] }))
    ) {
      void navigator
        .share({
          files: [reelFile],
          title: `TabSmack RoastReel: ${restaurantName}`,
        })
        .then(() => {
          analytics.share({
            method: "native_share",
            contentType: "roastreel",
            persona: effectivePersona,
            smackLevel: effectiveSmackLevel,
          });
        })
        .catch(() => {
          // User cancelled share sheet
        });
      return;
    }
    triggerFileDownload(reelFile);
    toast.success(t.reels.videoSavedToast);
  }

  async function handleCopyTableLink() {
    const shareUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/s/${slug}`
        : `https://tabsmack.com/s/${slug}`;

    const announce = (ok: boolean) => {
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
      setCopyStatus(ok ? "copied" : "failed");
      let msg = ok ? t.reels.copiedLinkBtn : t.reels.copyFailedBtn;
      if (msg === lastCopyMsgRef.current) {
        msg += "\u00A0";
      }
      lastCopyMsgRef.current = msg;
      setCopyAnnouncement(msg);
      if (ok) {
        toast.success(t.reels.linkCopiedToast);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopyStatus("idle");
        setCopyAnnouncement("");
      }, 2200);
    };

    try {
      await navigator.clipboard.writeText(shareUrl);
      analytics.share({
        method: "copy_link",
        contentType: "bill_split",
        persona,
        smackLevel,
      });
      announce(true);
    } catch {
      announce(false);
    }
  }

  const fullUpgradePricing = resolveUpgradePricing(tier, "audio_upgrade");
  const upgradePriceFormatted = `$${(
    fullUpgradePricing.amountCents / 100
  ).toFixed(2)}`;

  const hasReadyReelForSelection =
    Boolean(reelFile && reelObjectUrl) &&
    reelSignature === currentSelectionSignature;

  // Compute active kinetic caption chunk & highlighted word index for live Step 2 & Step 3 preview
  const previewChunks = useMemo(
    () =>
      buildPreviewCaptionChunks(
        smackShotDisplayText,
        selectedClapBack?.text ?? null,
        socialSafe
      ),
    [smackShotDisplayText, selectedClapBack?.text, socialSafe]
  );

  const activePreviewState = useMemo(() => {
    const totalWords = previewChunks.reduce((acc, c) => acc + c.words.length, 0);
    let targetGlobalWord = 0;

    if (
      slicedClipWords.length > 0 &&
      !selectedClapBack &&
      slicedClipWords.length === totalWords
    ) {
      const absSec = trimStartSec + previewCurrentSec;
      let matchedWordIdx = 0;
      for (let i = 0; i < slicedClipWords.length; i++) {
        if (absSec >= slicedClipWords[i].startSec - 0.03) {
          matchedWordIdx = i;
        } else {
          break;
        }
      }
      targetGlobalWord = matchedWordIdx;
    } else {
      const progress =
        exactClipDurationSec > 0
          ? Math.max(
              0,
              Math.min(0.999, previewCurrentSec / exactClipDurationSec)
            )
          : 0;
      targetGlobalWord = Math.floor(progress * Math.max(1, totalWords));
    }

    let seen = 0;
    for (const chunk of previewChunks) {
      if (targetGlobalWord < seen + chunk.words.length) {
        return {
          chunk,
          activeWordIdx: targetGlobalWord - seen,
        };
      }
      seen += chunk.words.length;
    }
    const first = previewChunks[0];
    return { chunk: first, activeWordIdx: 0 };
  }, [
    previewChunks,
    slicedClipWords,
    selectedClapBack,
    trimStartSec,
    previewCurrentSec,
    exactClipDurationSec,
  ]);

  const browsingSelectedBeat: BeatTiming | null = useMemo(() => {
    if (
      momentTab !== "audio" ||
      pendingMoment?.kind !== "audio" ||
      pendingMoment.preset === "full"
    ) {
      return null;
    }
    const beats = browsingRoast?.beat_timings ?? [];
    if (beats.length === 0) return null;
    return (
      beats.find((b) => b.index === (pendingMoment.beatIndex ?? 0)) ??
      beats[0] ??
      null
    );
  }, [momentTab, pendingMoment, browsingRoast?.beat_timings]);

  const { zoomStartSec, zoomSpanSec } = useMemo(() => {
    const total = Math.max(4, totalClipDurationSec);
    if (!browsingSelectedBeat) {
      return { zoomStartSec: 0, zoomSpanSec: total };
    }
    const beatLen = Math.max(
      4,
      browsingSelectedBeat.endSec - browsingSelectedBeat.startSec
    );
    const buffer = Math.max(2, beatLen * 0.25);
    const start = Math.max(
      0,
      Math.min(browsingSelectedBeat.startSec, trimStartSec) - buffer
    );
    const end = Math.min(
      total,
      Math.max(browsingSelectedBeat.endSec, trimEndSec) + buffer
    );
    return {
      zoomStartSec: start,
      zoomSpanSec: Math.max(2, end - start),
    };
  }, [browsingSelectedBeat, totalClipDurationSec, trimStartSec, trimEndSec]);

  const waveformBars = useMemo(() => {
    if (
      !decodedPeaks ||
      decodedPeaks.length === 0 ||
      !decodedAudioDuration ||
      decodedAudioDuration <= 0
    ) {
      return buildSyntheticWaveform(
        `${selectedRoast.text}|${selectedClapBack?.text ?? ""}`
      );
    }
    const out: number[] = [];
    for (let b = 0; b < WAVEFORM_BAR_COUNT; b++) {
      const segStartSec = zoomStartSec + (b / WAVEFORM_BAR_COUNT) * zoomSpanSec;
      const segEndSec =
        zoomStartSec + ((b + 1) / WAVEFORM_BAR_COUNT) * zoomSpanSec;
      const idxStart = Math.max(
        0,
        Math.min(
          decodedPeaks.length - 1,
          Math.floor((segStartSec / decodedAudioDuration) * decodedPeaks.length)
        )
      );
      const idxEnd = Math.max(
        idxStart + 1,
        Math.min(
          decodedPeaks.length,
          Math.ceil((segEndSec / decodedAudioDuration) * decodedPeaks.length)
        )
      );
      let peakMax = 0.18;
      for (let k = idxStart; k < idxEnd; k++) {
        if (decodedPeaks[k] > peakMax) {
          peakMax = decodedPeaks[k];
        }
      }
      out.push(peakMax);
    }
    return out;
  }, [
    decodedPeaks,
    decodedAudioDuration,
    zoomStartSec,
    zoomSpanSec,
    selectedRoast.text,
    selectedClapBack?.text,
  ]);

  const trimLeftPct =
    zoomSpanSec > 0
      ? Math.max(
          0,
          Math.min(92, ((trimStartSec - zoomStartSec) / zoomSpanSec) * 100)
        )
      : 0;
  const trimRightPct =
    zoomSpanSec > 0
      ? Math.max(
          trimLeftPct + 8,
          Math.min(100, ((trimEndSec - zoomStartSec) / zoomSpanSec) * 100)
        )
      : 100;
  const playheadPct =
    zoomSpanSec > 0
      ? Math.max(
          trimLeftPct,
          Math.min(
            trimRightPct,
            ((trimStartSec + previewCurrentSec - zoomStartSec) / zoomSpanSec) *
              100
          )
        )
      : trimLeftPct;

  const dragCalloutText = useMemo(() => {
    if (draggingMode !== "start" && draggingMode !== "end") return null;
    const words: TranscriptWordTiming[] = browsingRoast?.word_timings ?? [];
    if (words.length === 0) {
      return draggingMode === "start"
        ? formatClipTimestamp(trimStartSec)
        : formatClipTimestamp(trimEndSec);
    }
    if (draggingMode === "start") {
      const near = words
        .filter((w) => w.endSec > trimStartSec - 0.05)
        .slice(0, 3)
        .map((w) => w.word);
      const raw = near.join(" ");
      return t.reels.startsCallout(socialSafe ? maskProfanityText(raw) : raw);
    }
    const near = words
      .filter((w) => w.startSec < trimEndSec + 0.05)
      .slice(-3)
      .map((w) => w.word);
    const raw = near.join(" ");
    return t.reels.endsCallout(socialSafe ? maskProfanityText(raw) : raw);
  }, [
    draggingMode,
    browsingRoast?.word_timings,
    trimStartSec,
    trimEndSec,
    socialSafe,
    t.reels,
  ]);

  const smackShotScale = shotFrameWidth / 1080;

  if (!open || !mounted) {
    return null;
  }

  return createPortal(
    <>
      {/* Hidden file inputs for Fallback Camera & Photo Library */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture={facingMode === "user" ? "user" : "environment"}
        onChange={handlePhotoSelected}
        className="hidden"
      />
      <input
        ref={libraryInputRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoSelected}
        className="hidden"
      />
      {previewAudioSrc && (
        <audio
          ref={previewAudioRef}
          src={previewAudioSrc}
          preload="metadata"
        />
      )}

      {/* Offscreen 1:1 Export Capture Surfaces (1080x1350 & 1080x1920) */}
      <div
        aria-hidden="true"
        style={{
          position: "fixed",
          left: -12000,
          top: 0,
          pointerEvents: "none",
          zIndex: -1,
        }}
      >
        <SmackShotCard
          ref={smackShotCaptureRef}
          restaurantName={restaurantName}
          photoUrl={photoBlobUrl}
          roastAuthor={smackShotDisplayAuthor}
          roastText={smackShotDisplayText}
          clapBackAuthor={smackShotSecondaryAuthor}
          clapBackText={smackShotSecondaryText}
          clapBackEmoji={selectedClapBack?.reactionEmoji}
          clapBackReactionCount={selectedClapBack?.reactionCount}
          socialSafe={socialSafe}
          stampText={t.reels.friendsOnlyStamp}
          attributionText={t.reels.attributionText}
        />
        <RoastReelBackdrop
          ref={reelBackdropCaptureRef}
          restaurantName={restaurantName}
          photoUrl={photoBlobUrl}
          stampText={t.reels.friendsOnlyStamp}
          attributionText={t.reels.attributionText}
        />
      </div>

      {/* Edge-to-Edge 100dvh Dark Full-Screen Studio Overlay */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.reels.sheetTitle}
        className="fixed inset-0 z-50 flex h-dvh w-screen flex-col overflow-hidden bg-black text-white select-none overscroll-contain"
      >
        {/* Screen flash burst when taking a selfie/table shot with Flash ON */}
        {shutterFlashActive && (
          <div className="pointer-events-none fixed inset-0 z-50 bg-white transition-opacity" />
        )}

        {/* ================================================================
            STEP 1: FULL-SCREEN CAMERA & BACKDROP ENTRY
           ================================================================ */}
        {studioStep === "camera" && (
          <div className="relative flex h-full w-full flex-col justify-between bg-black">
            {/* Camera Viewfinder Stage */}
            <div className="relative flex-1 overflow-hidden rounded-b-[30px] bg-[#111114]">
              <video
                ref={cameraVideoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full object-cover transition-opacity duration-300 ${
                  liveCameraReady ? "opacity-100" : "opacity-0"
                } ${facingMode === "user" ? "scale-x-[-1]" : ""}`}
              />

              {/* Ambient Fallback Viewfinder when browser blocks getUserMedia */}
              {!liveCameraReady && (
                <div
                  className="absolute inset-0 flex flex-col items-center justify-center px-8 text-center"
                  style={{
                    background:
                      "radial-gradient(circle at 50% 35%, rgba(240,78,35,0.24) 0%, rgba(18,18,22,0.96) 62%, #09090B 100%)",
                  }}
                >
                  {photoBlobUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={photoBlobUrl}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover opacity-55"
                    />
                  ) : null}
                  <div className="relative z-10 flex flex-col items-center gap-3">
                    <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20">
                      <Camera className="h-7 w-7 text-white/90" aria-hidden="true" />
                    </span>
                    <p className="max-w-[260px] text-[13px] font-semibold leading-snug text-white/80">
                      {t.reels.cameraFallbackHint}
                    </p>
                  </div>
                </div>
              )}

              {/* Top Camera Bar: Close (left), Flash (center), Receipt Backdrop Pill (right) */}
              <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),14px)] pb-3 bg-gradient-to-b from-black/65 to-transparent">
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  aria-label={t.reels.closeStudioLabel}
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white ring-1 ring-white/18 active:scale-95 transition-transform"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => setFlashOn((prev) => !prev)}
                  aria-label={t.reels.flashToggleLabel}
                  aria-pressed={flashOn}
                  className={`flex h-11 w-11 items-center justify-center rounded-full transition-all active:scale-95 ${
                    flashOn
                      ? "bg-[#FFE500]/20 text-[#FFE500] ring-1 ring-[#FFE500]/50"
                      : "bg-black/35 text-white/85 ring-1 ring-white/15"
                  }`}
                >
                  {flashOn ? (
                    <Zap className="h-5 w-5 fill-current" aria-hidden="true" />
                  ) : (
                    <ZapOff className="h-5 w-5" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleSelectReceiptBackdrop}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-black/48 px-3.5 text-[12.5px] font-bold text-white ring-1 ring-white/22 active:scale-95 transition-transform"
                >
                  <Receipt className="h-3.5 w-3.5 text-white/90" aria-hidden="true" />
                  <span>{t.reels.receiptBackdropPill}</span>
                </button>
              </div>

              {/* Bottom Shutter Controls inside Viewfinder */}
              <div className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-between px-7 pb-6 pt-10 bg-gradient-to-t from-black/80 via-black/35 to-transparent">
                {/* Photo Library Thumbnail */}
                <button
                  type="button"
                  onClick={() => libraryInputRef.current?.click()}
                  aria-label={t.reels.openLibraryLabel}
                  className="relative flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl bg-white/12 ring-2 ring-white/80 active:scale-95 transition-transform"
                >
                  {photoBlobUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={photoBlobUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="h-5 w-5 text-white" aria-hidden="true" />
                  )}
                </button>

                {/* Large Circular Shutter Button */}
                <button
                  type="button"
                  onClick={() => void handleShutterCapture()}
                  aria-label={t.reels.shutterLabel}
                  className="flex h-[76px] w-[76px] items-center justify-center rounded-full border-[4px] border-white/55 p-1 active:scale-90 transition-transform"
                >
                  <span className="h-full w-full rounded-full bg-white shadow-[0_0_20px_rgba(255,255,255,0.45)]" />
                </button>

                {/* Flip Camera Button */}
                <button
                  type="button"
                  onClick={() =>
                    setFacingMode((prev) =>
                      prev === "environment" ? "user" : "environment"
                    )
                  }
                  aria-label={t.reels.flipCameraLabel}
                  className="flex h-12 w-12 items-center justify-center rounded-full bg-white/14 text-white ring-1 ring-white/20 active:scale-95 transition-transform"
                >
                  <RefreshCw className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Minimal Bottom Mode Switcher Tabs (SmackShot | RoastReel) */}
            <div className="flex items-center justify-center gap-9 pt-3 pb-[max(env(safe-area-inset-bottom),16px)] bg-black">
              {(["smackshot", "roastreel"] as const).map((mode) => {
                const active = mediaMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setMediaMode(mode)}
                    className="flex min-h-[38px] flex-col items-center justify-center gap-1 px-2 active:scale-95 transition-transform"
                  >
                    <span
                      className={`text-[13.5px] font-bold tracking-tight transition-colors ${
                        active ? "text-[#F04E23]" : "text-white/55"
                      }`}
                    >
                      {mode === "smackshot"
                        ? t.reels.modeSmackShotShort
                        : t.reels.modeRoastReelShort}
                    </span>
                    <span
                      className={`h-1.5 w-1.5 rounded-full transition-opacity ${
                        active ? "bg-[#F04E23] opacity-100" : "opacity-0"
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ================================================================
            STEP 2: FULL-SCREEN STUDIO CANVAS (+ STEP 3 MOMENT BOTTOM SHEET)
           ================================================================ */}
        {studioStep === "studio" && (
          <div className="relative flex h-full w-full flex-col justify-between overflow-hidden bg-black">
            {/* Ambient Background Layer (uncropped foreground for RoastReel) */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[#08080A]">
              {photoBlobUrl ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photoBlobUrl}
                    alt=""
                    className="h-full w-full scale-110 object-cover opacity-35 blur-2xl"
                  />
                  {mediaMode === "roastreel" && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={photoBlobUrl}
                      alt=""
                      className="absolute inset-0 h-full w-full object-contain"
                    />
                  )}
                </>
              ) : (
                <div
                  className="h-full w-full"
                  style={{
                    background:
                      "radial-gradient(circle at 50% 28%, rgba(240,78,35,0.32) 0%, rgba(18,18,22,0.96) 56%, #08080A 100%)",
                  }}
                />
              )}
              {mediaMode === "roastreel" && (
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(180deg, rgba(8,8,10,0.62) 0%, rgba(8,8,10,0.18) 30%, rgba(8,8,10,0.72) 64%, rgba(8,8,10,0.92) 100%)",
                  }}
                />
              )}
            </div>

            {/* Decorative Receipt Ghost Frame when using Receipt Backdrop in 9:16 mode */}
            {mediaMode === "roastreel" && !photoBlobUrl && (
              <div className="pointer-events-none absolute inset-x-8 top-[22%] mx-auto max-w-[320px] -rotate-2 rounded-3xl border border-dashed border-white/15 bg-white/[0.03] p-6">
                <p className="text-center text-[11px] font-extrabold uppercase tracking-[0.18em] text-white/30">
                  {restaurantName}
                </p>
                <div className="mt-4 space-y-2.5 border-t border-dashed border-white/10 pt-4">
                  {[78, 62, 86, 54].map((w, idx) => (
                    <div key={idx} className="flex items-center justify-between">
                      <span
                        style={{ width: `${w}%` }}
                        className="h-2 rounded-full bg-white/10"
                      />
                      <span className="h-2 w-10 rounded-full bg-[oklab(0.53_0.07_0.04/0.29)]" />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Top Floating Bar: Close Button + Segmented 4:5 / 9:16 Pill + Friends Only Stamp */}
            <div className="relative z-20 flex flex-col items-center px-4 pt-[max(env(safe-area-inset-top),12px)]">
              <div className="flex w-full items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  aria-label={t.reels.closeStudioLabel}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/50 text-white ring-1 ring-white/18 active:scale-95 transition-transform"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>

                {!momentSheetOpen && (
                  <div
                    role="tablist"
                    className="relative flex items-center rounded-full bg-black/55 p-1 ring-1 ring-white/16"
                  >
                    {(["smackshot", "roastreel"] as const).map((mode) => {
                      const active = mediaMode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => handleSelectTopMode(mode)}
                          className="relative z-10 min-h-[34px] rounded-full px-3.5 text-[12px] font-extrabold tracking-tight text-white transition-colors"
                        >
                          {active && (
                            <motion.span
                              layoutId="reel-studio-mode-pill"
                              transition={{
                                type: "spring",
                                stiffness: 440,
                                damping: 34,
                              }}
                              style={{ backgroundColor: BRAND_ORANGE }}
                              className="absolute inset-0 -z-10 rounded-full shadow-sm"
                            />
                          )}
                          <span className={active ? "text-white" : "text-white/65"}>
                            {mode === "smackshot"
                              ? t.reels.pillSmackShot
                              : t.reels.pillRoastReel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <span className="w-10 shrink-0" aria-hidden="true" />
              </div>

              {/* Interactive Round Switcher Pill (or static label if single round) */}
              {activeRoast && !momentSheetOpen && (
                readyRoasts.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => openMomentSheet()}
                    className="mt-2 inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-black/52 px-3.5 py-1 text-[11.5px] font-bold text-white/95 ring-1 ring-white/16 active:scale-95 transition-transform"
                  >
                    <span
                      style={{ backgroundColor: BRAND_ORANGE }}
                      className="h-2 w-2 shrink-0 rounded-full"
                      aria-hidden="true"
                    />
                    <span>
                      {t.reels.roundPillLabel(
                        activeRoast.round_number,
                        getPersonaMetaById(activeRoast.persona_id).name
                      )}
                    </span>
                    <ChevronDown
                      className="h-3.5 w-3.5 text-white/70"
                      aria-hidden="true"
                    />
                  </button>
                ) : (
                  <div className="mt-2 inline-flex min-h-[30px] items-center gap-1.5 rounded-full bg-black/45 px-3.5 py-1 text-[11.5px] font-bold text-white/90 ring-1 ring-white/14">
                    <span
                      style={{ backgroundColor: BRAND_ORANGE }}
                      className="h-2 w-2 shrink-0 rounded-full"
                      aria-hidden="true"
                    />
                    <span>
                      {t.reels.roundPillLabel(
                        activeRoast.round_number,
                        getPersonaMetaById(activeRoast.persona_id).name
                      )}
                    </span>
                  </div>
                )
              )}

              {/* Prominent PREVIEW vs REEL READY Indicator for RoastReel */}
              {mediaMode === "roastreel" && !momentSheetOpen && (
                <div className="mt-2 flex items-center justify-center">
                  {hasReadyReelForSelection ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#16A34A]/20 px-3 py-1 text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[#4ADE80] ring-1 ring-[#16A34A]/45">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#4ADE80]" />
                      <span>{t.reels.reelReadyBadge}</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-black/65 px-3 py-1 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#FBBF24] ring-1 ring-[#FBBF24]/45">
                      <span>{t.reels.previewBadge}</span>
                    </span>
                  )}
                </div>
              )}

            </div>

            {/* Center Canvas Stage (Morphs between 4:5 SmackShot Card and 9:16 Live Kinetic Captions) */}
            <div
              onClick={() => {
                if (momentSheetOpen) {
                  setMomentSheetOpen(false);
                }
              }}
              className={`relative z-10 flex flex-1 flex-col items-center px-4 transition-all duration-300 ${
                momentSheetOpen ? "justify-start pt-1" : "justify-center"
              }`}
            >
              {mediaMode === "smackshot" && !momentSheetOpen ? (
                <motion.div
                  layout
                  ref={shotFrameRef}
                  transition={{ type: "spring", stiffness: 360, damping: 32 }}
                  className="relative aspect-[4/5] w-[min(84vw,360px)] max-h-[62dvh] overflow-hidden rounded-3xl bg-[#18181B] shadow-[0_24px_64px_rgba(0,0,0,0.75)] ring-1 ring-white/20"
                >
                  <div
                    style={{
                      width: 1080,
                      height: 1350,
                      transform: `scale(${smackShotScale})`,
                      transformOrigin: "top left",
                    }}
                  >
                    <SmackShotCard
                      restaurantName={restaurantName}
                      photoUrl={photoBlobUrl}
                      roastAuthor={smackShotDisplayAuthor}
                      roastText={smackShotDisplayText}
                      clapBackAuthor={smackShotSecondaryAuthor}
                      clapBackText={smackShotSecondaryText}
                      clapBackEmoji={selectedClapBack?.reactionEmoji}
                      clapBackReactionCount={selectedClapBack?.reactionCount}
                      socialSafe={socialSafe}
                      stampText={t.reels.friendsOnlyStamp}
                      attributionText={t.reels.attributionText}
                    />
                  </div>
                </motion.div>
              ) : hasReadyReelForSelection && reelObjectUrl && !momentSheetOpen ? (
                /* Actual Rendered Looping MP4 with Mute/Unmute Toggle */
                <div className="relative flex aspect-[9/16] h-[62dvh] max-h-full items-center justify-center overflow-hidden rounded-3xl bg-[#111114] shadow-[0_24px_64px_rgba(0,0,0,0.75)] ring-1 ring-white/20">
                  <video
                    src={reelObjectUrl}
                    autoPlay
                    loop
                    playsInline
                    muted={handoffMuted}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setHandoffMuted((prev) => !prev)}
                    aria-label={t.reels.muteToggleLabel}
                    aria-pressed={handoffMuted}
                    className="absolute top-3 right-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white ring-1 ring-white/20 active:scale-95 transition-transform"
                  >
                    {handoffMuted ? (
                      <VolumeX className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <Volume2 className="h-5 w-5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              ) : (
                /* 9:16 Live Kinetic Caption Preview Overlay */
                <div
                  className={`pointer-events-none flex w-full max-w-md flex-col justify-end transition-all duration-300 ${
                    momentSheetOpen
                      ? "h-[15dvh] pb-1.5 pr-2"
                      : "h-full pb-10 pr-14 pl-2"
                  }`}
                >
                  {!momentSheetOpen && (
                    <p
                      className="mb-2.5 text-center text-[11px] font-medium leading-snug text-white/70"
                      style={{ textShadow: "0 1px 6px rgba(0,0,0,0.85)" }}
                    >
                      {t.reels.previewSyncNote}
                    </p>
                  )}
                  <p
                    className="text-center text-[24px] sm:text-[28px] font-black uppercase leading-[1.12] tracking-tight text-white"
                    style={{
                      textShadow:
                        "0 3px 0 #000, 0 -2px 0 #000, 2px 0 0 #000, -2px 0 0 #000, 0 8px 22px rgba(0,0,0,0.9)",
                    }}
                  >
                    {activePreviewState.chunk.words.map((word, idx) => {
                      const isActive = idx === activePreviewState.activeWordIdx;
                      const highlightColor = activePreviewState.chunk.isClapBack
                        ? "#FF6B6B"
                        : "#FFE500";
                      return (
                        <span
                          key={`${word}-${idx}`}
                          style={isActive ? { color: highlightColor } : undefined}
                          className={`inline-block transition-transform duration-100 ${
                            isActive ? "scale-108" : ""
                          }`}
                        >
                          {word.toUpperCase()}
                          {idx < activePreviewState.chunk.words.length - 1
                            ? "\u00A0"
                            : ""}
                        </span>
                      );
                    })}
                  </p>

                  {/* Subtle bottom-right attribution in 9:16 live preview matching exported MP4 */}
                  {!momentSheetOpen && (
                    <span className="mt-3 self-end text-[11px] font-normal tracking-wide text-white/40">
                      {t.reels.attributionText}
                    </span>
                  )}

                  {/* Mini Scrubber Bar visible in top preview while Step 3 sheet is open */}
                  {momentSheetOpen && (
                    <div className="mt-3 flex items-center gap-2.5 px-2">
                      <div className="relative h-1 flex-1 overflow-hidden rounded-full bg-white/25">
                        <div
                          style={{
                            width: `${Math.min(
                              100,
                              (previewCurrentSec /
                                Math.max(1, selectedDurationSec)) *
                                100
                            )}%`,
                          }}
                          className="h-full rounded-full bg-white transition-all duration-100"
                        />
                      </div>
                      <span className="rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-white/90 ring-1 ring-white/15">
                        {formatClipTimestamp(previewCurrentSec)} /{" "}
                        {formatClipTimestamp(selectedDurationSec)}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right-Side Vertical Tool Rail (IG Stories / TikTok Muscle Memory) */}
            {!momentSheetOpen && (
              <div className="absolute right-3.5 top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-3.5">
                {/* 1. Photo */}
                <button
                  type="button"
                  onClick={() => {
                    setIsPreviewPlaying(false);
                    setStudioStep("camera");
                  }}
                  className="group flex flex-col items-center gap-1 active:scale-95 transition-transform"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/48 text-white ring-1 ring-white/22">
                    <Aperture className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="text-[10.5px] font-bold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                    {t.reels.railPhoto}
                  </span>
                </button>

                {/* 2. Clips ("Pick Your Moment") */}
                <button
                  type="button"
                  onClick={() => openMomentSheet()}
                  className="group flex flex-col items-center gap-1 active:scale-95 transition-transform"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/48 text-white ring-1 ring-white/22">
                    <AudioLines className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="text-[10.5px] font-bold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                    {t.reels.railClips}
                  </span>
                </button>

                {/* 3. Clap Back ("Pick Your Moment" pre-filtered to Clap Backs tab) */}
                <button
                  type="button"
                  onClick={() => openMomentSheet("clapbacks")}
                  className="group flex flex-col items-center gap-1 active:scale-95 transition-transform"
                >
                  <span
                    className={`relative flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
                      selectedMomentKind === "clapback" || selectedClapBack
                        ? "bg-white/20 text-white ring-1 ring-white/40"
                        : "bg-black/48 text-white/75 ring-1 ring-white/18"
                    }`}
                  >
                    <MessageSquare className="h-5 w-5" aria-hidden="true" />
                    {(selectedMomentKind === "clapback" ||
                      selectedClapBack) && (
                      <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#F04E23] ring-2 ring-black" />
                    )}
                  </span>
                  <span className="text-[10.5px] font-bold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                    {t.reels.railClapBack}
                  </span>
                </button>
              </div>
            )}

            {/* Social-Safe Profanity Censor Toggle Pill */}
            {!momentSheetOpen && (
              <div
                className={`relative z-20 mx-3.5 mb-2 flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 backdrop-blur-md transition-colors ${
                  clipHasProfanity
                    ? "border-white/12 bg-[#16161A]/88"
                    : "border-white/8 bg-[#16161A]/65 opacity-65"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                      censorProfanity && clipHasProfanity
                        ? "bg-[#FF5500]/18 text-[#FF5500] ring-1 ring-[#FF5500]/35"
                        : "bg-white/8 text-white/50 ring-1 ring-white/10"
                    }`}
                  >
                    {mediaMode === "roastreel" ? (
                      <VolumeX className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <>
                        <Shield className="h-4.5 w-4.5" aria-hidden="true" />
                        <span className="pointer-events-none absolute text-[11px] font-black leading-none translate-y-[0.5px]">
                          *
                        </span>
                      </>
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-bold leading-tight text-white">
                      {mediaMode === "roastreel"
                        ? t.reels.censorReelTitle
                        : t.reels.censorShotTitle}
                    </p>
                    <p className="truncate text-[11px] font-medium leading-tight text-white/55">
                      {!clipHasProfanity
                        ? t.reels.censorCleanSub
                        : mediaMode === "roastreel"
                          ? t.reels.censorReelSub
                          : t.reels.censorShotSub}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={censorProfanity}
                  aria-label={
                    mediaMode === "roastreel"
                      ? t.reels.censorReelTitle
                      : t.reels.censorShotTitle
                  }
                  disabled={!clipHasProfanity && !censorProfanity}
                  onClick={handleToggleCensorProfanity}
                  className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5500] disabled:cursor-not-allowed disabled:opacity-50 ${
                    censorProfanity
                      ? "border-[#FF5500] bg-[#FF5500]"
                      : "border-white/20 bg-white/15"
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5.5 w-5.5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                      censorProfanity ? "translate-x-[22px]" : "translate-x-[2px]"
                    }`}
                  />
                </button>
              </div>
            )}

            {/* Bottom Sticky Dock: Play/Pause Preview + Primary Build/Share CTA */}
            <div className="relative z-20 mx-3.5 mb-[max(env(safe-area-inset-bottom),12px)] flex items-center justify-between gap-3 rounded-[26px] bg-[#16161A]/90 px-3.5 py-2.5 ring-1 ring-white/12">
              {/* Left: Play / Pause + Timestamp */}
              <button
                type="button"
                onClick={() => setIsPreviewPlaying((prev) => !prev)}
                className="flex min-h-[44px] items-center gap-2.5 rounded-full pr-2 text-left active:scale-95 transition-transform"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/12 text-white ring-1 ring-white/15">
                  {isPreviewPlaying ? (
                    <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                  ) : (
                    <Play
                      className="h-4 w-4 translate-x-0.5 fill-current"
                      aria-hidden="true"
                    />
                  )}
                </span>
                <div className="flex flex-col">
                  <span className="text-[13px] font-extrabold tabular-nums leading-tight text-white">
                    {formatClipTimestamp(previewCurrentSec)} /{" "}
                    {formatClipTimestamp(selectedDurationSec)}
                  </span>
                  <span className="text-[11px] font-medium leading-tight text-white/55">
                    {isPreviewPlaying ? t.reels.pauseLabel : t.reels.playLabel}
                  </span>
                </div>
              </button>

              {/* Right: Primary Orange-Red Action Pill */}
              {mediaMode === "smackshot" ? (
                <button
                  type="button"
                  disabled={!smackShotFile || renderingShot}
                  onClick={() => handleShareSmackShot(true)}
                  style={{ backgroundColor: BRAND_ORANGE }}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full px-5 text-[13.5px] font-extrabold text-white shadow-[0_6px_22px_rgba(240,78,35,0.42)] disabled:opacity-60 active:scale-[0.98] transition-transform"
                >
                  {renderingShot || !smackShotFile ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{t.reels.preparingShot}</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                      <span>{t.reels.shareSmackShotBtn}</span>
                    </>
                  )}
                </button>
              ) : effectiveTier !== "audio_upgrade" ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsPreviewPlaying(false);
                    onRequestFullUpgrade();
                  }}
                  style={{ backgroundColor: BRAND_ORANGE }}
                  className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-full px-4 text-[12.5px] font-extrabold text-white shadow-[0_6px_22px_rgba(240,78,35,0.42)] active:scale-[0.98] transition-transform"
                >
                  <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {effectiveTier === "text_upgrade"
                      ? t.reels.upgradeDiffReelBtn(upgradePriceFormatted)
                      : t.reels.unlockFullReelBtn(upgradePriceFormatted)}
                  </span>
                </button>
              ) : hasReadyReelForSelection ? (
                <button
                  type="button"
                  onClick={handleShareRoastReel}
                  style={{ backgroundColor: BRAND_ORANGE }}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full px-5 text-[13.5px] font-extrabold text-white shadow-[0_6px_22px_rgba(240,78,35,0.42)] active:scale-[0.98] transition-transform"
                >
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                  <span>{t.reels.shareReelBtn}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={buildingStage !== "idle"}
                  onClick={() => void handleBuildRoastReel()}
                  style={{ backgroundColor: BRAND_ORANGE }}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full px-5 text-[13.5px] font-extrabold text-white shadow-[0_6px_22px_rgba(240,78,35,0.42)] disabled:opacity-75 active:scale-[0.98] transition-transform"
                >
                  {buildingStage !== "idle" ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>
                        {buildingStage === "syncing"
                          ? t.reels.syncingCaptions
                          : t.reels.renderingReel}
                      </span>
                    </>
                  ) : (
                    <>
                      <Film className="h-4 w-4" aria-hidden="true" />
                      <span>{t.reels.buildRoastReelBtn}</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {/* ==============================================================
                STEP 3: "PICK YOUR MOMENT" DARK GLASSMORPHIC BOTTOM SHEET
               ============================================================== */}
            <AnimatePresence>
              {momentSheetOpen && (
                <motion.div
                  initial={{ y: "100%" }}
                  animate={{ y: 0 }}
                  exit={{ y: "100%" }}
                  transition={{ type: "spring", stiffness: 380, damping: 34 }}
                  className="absolute inset-x-0 bottom-0 z-30 flex h-[70dvh] flex-col overflow-hidden rounded-t-[28px] bg-[#141418]/88 ring-1 ring-white/15 backdrop-blur-[20px]"
                >
                  {/* Drag Handle + Title */}
                  <div className="shrink-0 px-4 pt-2.5 pb-2 text-center">
                    <button
                      type="button"
                      onClick={() => setMomentSheetOpen(false)}
                      aria-label={t.common.done}
                      className="mx-auto mb-2 block h-1 w-10 rounded-full bg-white/25"
                    />
                    <h2 className="font-display-heading text-xl text-white">
                      {t.reels.pickMomentTitle}
                    </h2>
                  </div>

                  {/* Level 1: Horizontal Round Switcher Pills */}
                  {readyRoasts.length > 0 && (
                    <div className="flex shrink-0 items-center gap-2 overflow-x-auto px-4 pb-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      {readyRoasts.map((r) => {
                        const isRoundActive =
                          (browsingRoast?.id ?? null) === r.id;
                        const personaLabel = getPersonaMetaById(
                          r.persona_id
                        ).name;
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => handleSelectBrowsingRound(r)}
                            className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[12px] font-bold transition-all ${
                              isRoundActive
                                ? "bg-white/10 text-white ring-1.5 ring-white/80"
                                : "bg-white/[0.04] text-white/60 ring-1 ring-white/14 hover:bg-white/[0.08]"
                            }`}
                          >
                            {isRoundActive && (
                              <span
                                style={{ backgroundColor: BRAND_ORANGE }}
                                className="h-2 w-2 shrink-0 rounded-full"
                                aria-hidden="true"
                              />
                            )}
                            <span>
                              {t.reels.roundPillLabel(
                                r.round_number,
                                personaLabel
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Level 2: Strict Content Type Tabs (Audio | Text | Awards | Clap Backs (N)) */}
                  <div className="mx-4 mb-2.5 flex shrink-0 items-center gap-1 rounded-full bg-white/[0.06] p-1 ring-1 ring-white/10">
                    <button
                      type="button"
                      onClick={() => {
                        setMomentTab("audio");
                        if (browsingHasAudio && pendingMoment?.kind !== "audio") {
                          const browsingBeats =
                            browsingRoast?.beat_timings ?? [];
                          setPendingMoment({
                            kind: "audio",
                            roastOptionId:
                              browsingData.catalog.fullRoast?.id ??
                              browsingData.catalog.roasts[0]?.id ??
                              null,
                            preset: "highlight",
                            awardId: null,
                            clapBackId: null,
                            beatIndex:
                              browsingBeats.length > 0
                                ? browsingBeats[0].index
                                : null,
                          });
                        }
                      }}
                      className={`flex min-h-[34px] flex-1 items-center justify-center rounded-full px-2 text-[11.5px] font-extrabold whitespace-nowrap transition-colors ${
                        momentTab === "audio"
                          ? "bg-white text-[#18181B] shadow-sm"
                          : "text-white/70 hover:text-white"
                      }`}
                    >
                      {t.reels.tabAudio}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMomentTab("text");
                        if (pendingMoment?.kind !== "text") {
                          setPendingMoment({
                            kind: "text",
                            roastOptionId:
                              browsingData.catalog.roasts[0]?.id ?? null,
                            preset: "highlight",
                            awardId: null,
                            clapBackId: null,
                          });
                        }
                      }}
                      className={`flex min-h-[34px] flex-1 items-center justify-center rounded-full px-2 text-[11.5px] font-extrabold whitespace-nowrap transition-colors ${
                        momentTab === "text"
                          ? "bg-white text-[#18181B] shadow-sm"
                          : "text-white/70 hover:text-white"
                      }`}
                    >
                      {t.reels.tabText}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMomentTab("awards");
                        if (pendingMoment?.kind !== "award") {
                          setPendingMoment({
                            kind: "award",
                            roastOptionId:
                              browsingData.catalog.roasts[0]?.id ?? null,
                            preset: "highlight",
                            awardId: browsingData.awards[0]?.id ?? null,
                            clapBackId: null,
                          });
                        }
                      }}
                      className={`flex min-h-[34px] flex-1 items-center justify-center rounded-full px-2 text-[11.5px] font-extrabold whitespace-nowrap transition-colors ${
                        momentTab === "awards"
                          ? "bg-white text-[#18181B] shadow-sm"
                          : "text-white/70 hover:text-white"
                      }`}
                    >
                      {t.reels.tabAwards}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMomentTab("clapbacks");
                        if (pendingMoment?.kind !== "clapback") {
                          setPendingMoment({
                            kind: "clapback",
                            roastOptionId:
                              browsingData.catalog.roasts[0]?.id ?? null,
                            preset: "clapback",
                            awardId: null,
                            clapBackId:
                              browsingData.replies[0]?.id ?? null,
                          });
                        }
                      }}
                      className={`flex min-h-[34px] shrink-0 items-center justify-center rounded-full px-2.5 text-[11.5px] font-extrabold whitespace-nowrap transition-colors ${
                        momentTab === "clapbacks"
                          ? "bg-white text-[#18181B] shadow-sm"
                          : "text-white/70 hover:text-white"
                      }`}
                    >
                      {t.reels.tabClapBacks(browsingData.replies.length)}
                    </button>
                  </div>

                  {/* Audio Waveform Trimmer + Play/Pause Button (when Audio tab is active and round has audio) */}
                  {momentTab === "audio" && browsingHasAudio && (
                    <div className="shrink-0 px-4 pb-2.5">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            if (autoPreviewTimerRef.current) {
                              window.clearTimeout(autoPreviewTimerRef.current);
                              autoPreviewTimerRef.current = null;
                            }
                            setIsPreviewPlaying((prev) => !prev);
                          }}
                          aria-label={
                            isPreviewPlaying
                              ? t.reels.pauseLabel
                              : t.reels.playLabel
                          }
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-[#18181B] shadow-md active:scale-95 transition-transform"
                        >
                          {isPreviewPlaying ? (
                            <Pause
                              className="h-4.5 w-4.5 fill-current"
                              aria-hidden="true"
                            />
                          ) : (
                            <Play
                              className="h-4.5 w-4.5 translate-x-0.5 fill-current"
                              aria-hidden="true"
                            />
                          )}
                        </button>

                        <div
                          ref={waveformTrackRef}
                          className="relative flex h-14 min-w-0 flex-1 items-center justify-between gap-[3px] rounded-xl bg-black/35 px-2.5 ring-1 ring-white/10 touch-none"
                        >
                        {waveformBars.map((peak, idx) => {
                          const barTimeSec =
                            zoomStartSec +
                            ((idx + 0.5) / waveformBars.length) * zoomSpanSec;
                          const inWindow =
                            barTimeSec >= trimStartSec &&
                            barTimeSec <= trimEndSec;
                          return (
                            <span
                              key={idx}
                              style={{
                                height: `${Math.round(peak * 34 + 6)}px`,
                                backgroundColor: inWindow
                                  ? "rgba(255,255,255,0.95)"
                                  : "rgba(255,255,255,0.20)",
                              }}
                              className="flex-1 rounded-full transition-colors duration-75"
                            />
                          );
                        })}

                        {/* Vertical Coral-Orange Playhead */}
                        {isPreviewPlaying && (
                          <span
                            aria-hidden="true"
                            style={{
                              left: `${playheadPct}%`,
                              backgroundColor: BRAND_ORANGE,
                            }}
                            className="pointer-events-none absolute inset-y-1.5 z-10 w-[2px] -translate-x-1/2 rounded-full shadow-[0_0_8px_rgba(240,78,35,0.65)]"
                          />
                        )}

                        {/* Floating Drag Callout Tooltip */}
                        {dragCalloutText && (
                          <div
                            style={{
                              left: `${
                                draggingMode === "start"
                                  ? trimLeftPct
                                  : trimRightPct
                              }%`,
                            }}
                            className="pointer-events-none absolute -top-9 z-30 -translate-x-1/2 whitespace-nowrap rounded-lg bg-[#18181B] px-2.5 py-1 text-[11px] font-semibold text-white shadow-xl ring-1 ring-white/15"
                          >
                            {dragCalloutText}
                          </div>
                        )}

                        {/* Minimal iOS-Style White Trim Slider */}
                        <div
                          style={{
                            left: `${trimLeftPct}%`,
                            width: `${Math.max(8, trimRightPct - trimLeftPct)}%`,
                          }}
                          onPointerDown={(e) =>
                            startWaveformDrag(
                              e,
                              "window",
                              zoomStartSec,
                              zoomSpanSec
                            )
                          }
                          className="absolute inset-y-1 flex cursor-grab items-center justify-between rounded-md border-y-2 border-white bg-white/[0.06] touch-none active:cursor-grabbing"
                        >
                          <button
                            type="button"
                            aria-label="Trim start"
                            onPointerDown={(e) =>
                              startWaveformDrag(
                                e,
                                "start",
                                zoomStartSec,
                                zoomSpanSec
                              )
                            }
                            className="relative flex h-full w-2.5 -ml-0.5 shrink-0 items-center justify-center rounded-l-md bg-white touch-none cursor-ew-resize"
                          >
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute -inset-x-4 inset-y-0"
                            />
                            <span
                              aria-hidden="true"
                              className="h-4 w-[1.5px] rounded-full bg-[#18181B]/65"
                            />
                          </button>
                          <button
                            type="button"
                            aria-label="Trim end"
                            onPointerDown={(e) =>
                              startWaveformDrag(
                                e,
                                "end",
                                zoomStartSec,
                                zoomSpanSec
                              )
                            }
                            className="relative flex h-full w-2.5 -mr-0.5 shrink-0 items-center justify-center rounded-r-md bg-white touch-none cursor-ew-resize"
                          >
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute -inset-x-4 inset-y-0"
                            />
                            <span
                              aria-hidden="true"
                              className="h-4 w-[1.5px] rounded-full bg-[#18181B]/65"
                            />
                          </button>
                        </div>
                        </div>
                      </div>

                      <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] font-medium tabular-nums text-white/50">
                        <span>{formatClipTimestamp(trimStartSec)}</span>
                        <span>
                          {t.reels.selectedDurationLabel(selectedDurationSec)}
                        </span>
                        <span>{formatClipTimestamp(trimEndSec)}</span>
                      </div>
                    </div>
                  )}

                  {/* Tab-Filtered Moment List */}
                  <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-4 py-1">
                    {momentTab === "audio" && !browsingHasAudio && (
                      <div className="flex flex-col items-center justify-center gap-3 rounded-2xl bg-white/[0.05] px-5 py-7 text-center ring-1 ring-white/10">
                        <p className="text-[13.5px] font-medium leading-relaxed text-white/80">
                          {t.reels.noAudioClipsAvailable}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setIsPreviewPlaying(false);
                            setMomentSheetOpen(false);
                            onRequestFullUpgrade();
                          }}
                          style={{ backgroundColor: BRAND_ORANGE }}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-5 text-[13.5px] font-extrabold text-white shadow-[0_6px_22px_rgba(240,78,35,0.42)] active:scale-[0.98] transition-transform"
                        >
                          <Sparkles
                            className="h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{t.reels.upgradeRoastBtn}</span>
                        </button>
                      </div>
                    )}

                    {momentTab === "audio" && browsingHasAudio && (
                      <>
                        {(() => {
                          const audioOption =
                            browsingData.catalog.fullRoast ??
                            browsingData.catalog.roasts[0] ??
                            fallbackRoast;
                          const browsingBeats =
                            browsingRoast?.beat_timings ?? [];
                          const highlightSec = Math.min(
                            15,
                            audioOption.estimatedDurationSec || 15
                          );
                          const isHighlightSelected =
                            pendingMoment?.kind === "audio" &&
                            pendingMoment.preset === "highlight";
                          const isFullSelected =
                            pendingMoment?.kind === "audio" &&
                            pendingMoment.preset === "full";

                          return (
                            <>
                              {browsingBeats.length > 0 ? (
                                browsingBeats.map((beat, idx) => {
                                  const isBeatSelected =
                                    pendingMoment?.kind === "audio" &&
                                    pendingMoment.preset !== "full" &&
                                    (pendingMoment.beatIndex ?? 0) ===
                                      beat.index;
                                  const isCustomTrimmed =
                                    isBeatSelected &&
                                    (Math.abs(trimStartSec - beat.startSec) >
                                      0.15 ||
                                      Math.abs(trimEndSec - beat.endSec) >
                                        0.15);
                                  const beatWords = (
                                    browsingRoast?.word_timings ?? []
                                  ).filter(
                                    (w) =>
                                      w.endSec > beat.startSec + 0.02 &&
                                      w.startSec < beat.endSec - 0.02
                                  );
                                  const absPlaySec =
                                    trimStartSec + previewCurrentSec;
                                  const minWindow = Math.min(
                                    2,
                                    totalClipDurationSec
                                  );

                                  return (
                                    <div
                                      key={`beat-${beat.index}`}
                                      role="button"
                                      tabIndex={0}
                                      onClick={() => {
                                        if (isBeatSelected) return;
                                        setPendingMoment({
                                          kind: "audio",
                                          roastOptionId: audioOption.id,
                                          preset: "highlight",
                                          awardId: null,
                                          clapBackId: null,
                                          beatIndex: beat.index,
                                        });
                                        setActivePreset("custom");
                                        setTrimStartSec(beat.startSec);
                                        setTrimEndSec(beat.endSec);
                                        setPreviewCurrentSec(0);
                                        setIsPreviewPlaying(false);
                                      }}
                                      onKeyDown={(e) => {
                                        if (
                                          (e.key === "Enter" || e.key === " ") &&
                                          !isBeatSelected
                                        ) {
                                          e.preventDefault();
                                          setPendingMoment({
                                            kind: "audio",
                                            roastOptionId: audioOption.id,
                                            preset: "highlight",
                                            awardId: null,
                                            clapBackId: null,
                                            beatIndex: beat.index,
                                          });
                                          setActivePreset("custom");
                                          setTrimStartSec(beat.startSec);
                                          setTrimEndSec(beat.endSec);
                                          setPreviewCurrentSec(0);
                                          setIsPreviewPlaying(false);
                                        }
                                      }}
                                      className={`w-full rounded-2xl p-3.5 text-left transition-all ${
                                        isBeatSelected
                                          ? "border border-white/25 bg-white/[0.08]"
                                          : "cursor-pointer border border-white/10 bg-white/[0.04] hover:bg-white/[0.07] active:scale-[0.99]"
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-white/55">
                                          {isCustomTrimmed
                                            ? t.reels.audioBeatCustomTag(
                                                idx + 1,
                                                formatClipTimestamp(
                                                  trimStartSec
                                                ),
                                                formatClipTimestamp(trimEndSec)
                                              )
                                            : t.reels.audioBeatTag(
                                                idx + 1,
                                                formatClipTimestamp(
                                                  beat.startSec
                                                ),
                                                formatClipTimestamp(beat.endSec)
                                              )}
                                        </span>

                                        <div className="flex shrink-0 items-center gap-2.5">
                                          {isCustomTrimmed && (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setTrimStartSec(beat.startSec);
                                                setTrimEndSec(beat.endSec);
                                                setPreviewCurrentSec(0);
                                                setIsPreviewPlaying(false);
                                              }}
                                              className="text-[11.5px] font-semibold text-white/55 hover:text-white transition-colors"
                                            >
                                              {t.reels.resetBtn}
                                            </button>
                                          )}
                                          <span
                                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors ${
                                              isBeatSelected
                                                ? "bg-white text-[#18181B]"
                                                : "border border-white/25 text-transparent"
                                            }`}
                                          >
                                            <Check className="h-3.5 w-3.5 stroke-[3]" />
                                          </span>
                                        </div>
                                      </div>

                                      {isBeatSelected ? (
                                        <>
                                          <p className="mt-2 text-[14px] leading-[1.55]">
                                            {beatWords.length > 0 ? (
                                              beatWords.map((w, wIdx) => {
                                                const inTrim =
                                                  w.endSec >
                                                    trimStartSec + 0.03 &&
                                                  w.startSec <
                                                    trimEndSec - 0.03;
                                                const isSpoken =
                                                  isPreviewPlaying &&
                                                  inTrim &&
                                                  absPlaySec >=
                                                    w.startSec - 0.05 &&
                                                  absPlaySec <= w.endSec + 0.05;
                                                const displayWord = socialSafe
                                                  ? maskProfanityText(w.word)
                                                  : w.word;
                                                return (
                                                  <span key={`${w.startSec}-${wIdx}`}>
                                                    <button
                                                      type="button"
                                                      onClick={(e) => {
                                                        e.stopPropagation();
                                                        setActivePreset(
                                                          "custom"
                                                        );
                                                        const mid =
                                                          (trimStartSec +
                                                            trimEndSec) /
                                                          2;
                                                        if (w.startSec < mid) {
                                                          const paddedStart =
                                                            Math.max(
                                                              0,
                                                              w.startSec - 0.04
                                                            );
                                                          const nextStart =
                                                            Number(
                                                              Math.max(
                                                                0,
                                                                Math.min(
                                                                  trimEndSec -
                                                                    minWindow,
                                                                  paddedStart
                                                                )
                                                              ).toFixed(2)
                                                            );
                                                          setTrimStartSec(
                                                            nextStart
                                                          );
                                                          triggerBriefPreview(
                                                            nextStart,
                                                            nextStart
                                                          );
                                                        } else {
                                                          const paddedEnd =
                                                            Math.min(
                                                              totalClipDurationSec,
                                                              w.endSec + 0.08
                                                            );
                                                          const nextEnd =
                                                            Number(
                                                              Math.min(
                                                                totalClipDurationSec,
                                                                Math.max(
                                                                  trimStartSec +
                                                                    minWindow,
                                                                  paddedEnd
                                                                )
                                                              ).toFixed(2)
                                                            );
                                                          setTrimEndSec(
                                                            nextEnd
                                                          );
                                                          const seekAt =
                                                            Math.max(
                                                              trimStartSec,
                                                              nextEnd - 1.8
                                                            );
                                                          triggerBriefPreview(
                                                            seekAt,
                                                            trimStartSec
                                                          );
                                                        }
                                                      }}
                                                      className={`inline rounded px-0.5 transition-colors ${
                                                        isSpoken
                                                          ? "bg-[#F04E23]/30 font-semibold text-white"
                                                          : inTrim
                                                            ? "font-medium text-white hover:bg-white/10"
                                                            : "text-white/35 hover:text-white/65"
                                                      }`}
                                                    >
                                                      {displayWord}
                                                    </button>{" "}
                                                  </span>
                                                );
                                              })
                                            ) : (
                                              <span className="text-white/95">
                                                &ldquo;
                                                {socialSafe
                                                  ? maskProfanityText(beat.text)
                                                  : beat.text}
                                                &rdquo;
                                              </span>
                                            )}
                                          </p>
                                          <p className="mt-2.5 text-center text-[11px] font-medium text-white/40">
                                            {t.reels.tapWordsHelper}
                                          </p>
                                        </>
                                      ) : (
                                        <p className="mt-1.5 line-clamp-2 text-[13px] font-medium leading-snug text-white/80">
                                          &ldquo;
                                          {socialSafe
                                            ? maskProfanityText(beat.text)
                                            : beat.text}
                                          &rdquo;
                                        </p>
                                      )}
                                    </div>
                                  );
                                })
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPendingMoment({
                                      kind: "audio",
                                      roastOptionId: audioOption.id,
                                      preset: "highlight",
                                      awardId: null,
                                      clapBackId: null,
                                    });
                                    setActivePreset("highlight");
                                    setTrimStartSec(0);
                                    setTrimEndSec(highlightSec);
                                  }}
                                  className={`flex w-full items-center justify-between gap-3 rounded-2xl p-3 text-left transition-all active:scale-[0.99] ${
                                    isHighlightSelected
                                      ? "bg-white/12 ring-1 ring-[#F04E23]/80"
                                      : "bg-white/[0.05] ring-1 ring-white/10 hover:bg-white/[0.08]"
                                  }`}
                                >
                                  <div className="min-w-0 flex-1">
                                    <span
                                      style={{ backgroundColor: BRAND_ORANGE }}
                                      className="inline-block rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white"
                                    >
                                      {t.reels.audioHighlightTag(
                                        formatClipTimestamp(highlightSec)
                                      )}
                                    </span>
                                    <p className="mt-1.5 line-clamp-2 text-[13px] font-semibold leading-snug text-white/95">
                                      &ldquo;
                                      {socialSafe
                                        ? maskProfanityText(audioOption.text)
                                        : audioOption.text}
                                      &rdquo;
                                    </p>
                                  </div>
                                  <span
                                    style={
                                      isHighlightSelected
                                        ? { backgroundColor: BRAND_ORANGE }
                                        : undefined
                                    }
                                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors ${
                                      isHighlightSelected
                                        ? "text-white"
                                        : "border border-white/25 text-transparent"
                                    }`}
                                  >
                                    <Check className="h-3.5 w-3.5 stroke-[3]" />
                                  </span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  setPendingMoment({
                                    kind: "audio",
                                    roastOptionId: audioOption.id,
                                    preset: "full",
                                    awardId: null,
                                    clapBackId: null,
                                  });
                                  setActivePreset("full");
                                  setTrimStartSec(0);
                                  setTrimEndSec(
                                    decodedAudioDuration && decodedAudioDuration > 2
                                      ? Math.ceil(decodedAudioDuration)
                                      : audioOption.estimatedDurationSec || totalClipDurationSec
                                  );
                                }}
                                className={`flex w-full items-center justify-between gap-3 rounded-2xl p-3 text-left transition-all active:scale-[0.99] ${
                                  isFullSelected
                                    ? "bg-white/12 ring-1 ring-[#F04E23]/80"
                                    : "bg-white/[0.05] ring-1 ring-white/10 hover:bg-white/[0.08]"
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <span
                                    style={{ backgroundColor: BRAND_ORANGE }}
                                    className="inline-block rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white"
                                  >
                                    {t.reels.fullAudioTag(
                                      formatClipTimestamp(
                                        audioOption.estimatedDurationSec
                                      )
                                    )}
                                  </span>
                                  <p className="mt-1.5 line-clamp-2 text-[13px] font-semibold leading-snug text-white/95">
                                    &ldquo;
                                    {socialSafe
                                      ? maskProfanityText(audioOption.text)
                                      : audioOption.text}
                                    &rdquo;
                                  </p>
                                </div>
                                <span
                                  style={
                                    isFullSelected
                                      ? { backgroundColor: BRAND_ORANGE }
                                      : undefined
                                  }
                                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors ${
                                    isFullSelected
                                      ? "text-white"
                                      : "border border-white/25 text-transparent"
                                  }`}
                                >
                                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                                </span>
                              </button>
                            </>
                          );
                        })()}
                      </>
                    )}

                    {momentTab === "text" && (
                      <>
                        {browsingData.catalog.roasts.length === 0 ? (
                          <p className="py-8 text-center text-[13px] font-medium text-white/50">
                            {t.reels.noTextClipsInRound}
                          </p>
                        ) : (
                          browsingData.catalog.roasts.map((roastOpt) => {
                            const isSelected =
                              pendingMoment?.kind === "text" &&
                              pendingMoment.roastOptionId === roastOpt.id;
                            const tagText = t.reels.roastCardTag(
                              formatClipTimestamp(
                                roastOpt.approxStartOffsetSec
                              )
                            );
                            return (
                              <button
                                key={roastOpt.id}
                                type="button"
                                onClick={() =>
                                  setPendingMoment({
                                    kind: "text",
                                    roastOptionId: roastOpt.id,
                                    preset: "highlight",
                                    awardId: null,
                                    clapBackId: null,
                                  })
                                }
                                className={`flex w-full items-center justify-between gap-3 rounded-2xl p-3 text-left transition-all active:scale-[0.99] ${
                                  isSelected
                                    ? "bg-white/12 ring-1 ring-[#F04E23]/80"
                                    : "bg-white/[0.05] ring-1 ring-white/10 hover:bg-white/[0.08]"
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <span
                                    style={{ backgroundColor: BRAND_ORANGE }}
                                    className="inline-block rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white"
                                  >
                                    {tagText}
                                  </span>
                                  <p className="mt-1.5 line-clamp-2 text-[13px] font-semibold leading-snug text-white/95">
                                    &ldquo;
                                    {socialSafe
                                      ? maskProfanityText(roastOpt.text)
                                      : roastOpt.text}
                                    &rdquo;
                                  </p>
                                </div>
                                <span
                                  style={
                                    isSelected
                                      ? { backgroundColor: BRAND_ORANGE }
                                      : undefined
                                  }
                                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors ${
                                    isSelected
                                      ? "text-white"
                                      : "border border-white/25 text-transparent"
                                  }`}
                                >
                                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                                </span>
                              </button>
                            );
                          })
                        )}
                      </>
                    )}

                    {momentTab === "awards" && (
                      <>
                        {browsingData.awards.length === 0 ? (
                          <p className="py-8 text-center text-[13px] font-medium text-white/50">
                            {t.reels.noAwardsInRound}
                          </p>
                        ) : (
                          browsingData.awards.map((awardOpt) => {
                            const isSelected =
                              pendingMoment?.kind === "award" &&
                              pendingMoment.awardId === awardOpt.id;
                            return (
                              <button
                                key={awardOpt.id}
                                type="button"
                                onClick={() =>
                                  setPendingMoment({
                                    kind: "award",
                                    roastOptionId:
                                      browsingData.catalog.roasts[0]?.id ??
                                      null,
                                    preset: "highlight",
                                    awardId: awardOpt.id,
                                    clapBackId: null,
                                  })
                                }
                                className={`flex w-full items-center justify-between gap-3 rounded-2xl p-3 text-left transition-all active:scale-[0.99] ${
                                  isSelected
                                    ? "bg-white/12 ring-1 ring-[#F04E23]/80"
                                    : "bg-white/[0.05] ring-1 ring-white/10 hover:bg-white/[0.08]"
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <span
                                    style={{ backgroundColor: BRAND_ORANGE }}
                                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white"
                                  >
                                    <Trophy className="h-3 w-3" aria-hidden="true" />
                                    {awardOpt.dinerName} · {awardOpt.awardTitle}
                                  </span>
                                  <p className="mt-1.5 line-clamp-2 text-[13px] font-semibold leading-snug text-white/95">
                                    {socialSafe
                                      ? maskProfanityText(awardOpt.reason)
                                      : awardOpt.reason}
                                  </p>
                                </div>
                                <span
                                  style={
                                    isSelected
                                      ? { backgroundColor: BRAND_ORANGE }
                                      : undefined
                                  }
                                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors ${
                                    isSelected
                                      ? "text-white"
                                      : "border border-white/25 text-transparent"
                                  }`}
                                >
                                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                                </span>
                              </button>
                            );
                          })
                        )}
                      </>
                    )}

                    {momentTab === "clapbacks" && (
                      <>
                        {browsingData.replies.length === 0 ? (
                          <p className="py-8 text-center text-[13px] font-medium text-white/50">
                            {t.reels.noClapBackYet}
                          </p>
                        ) : (
                          browsingData.replies.map((clapOpt) => {
                            const isSelected =
                              pendingMoment?.kind === "clapback" &&
                              pendingMoment.clapBackId === clapOpt.id;
                            return (
                              <button
                                key={clapOpt.id}
                                type="button"
                                onClick={() =>
                                  setPendingMoment({
                                    kind: "clapback",
                                    roastOptionId:
                                      browsingData.catalog.roasts[0]?.id ??
                                      null,
                                    preset: "clapback",
                                    awardId: null,
                                    clapBackId: clapOpt.id,
                                  })
                                }
                                className={`flex w-full items-center justify-between gap-3 rounded-2xl p-3 text-left transition-all active:scale-[0.99] ${
                                  isSelected
                                    ? "bg-white/12 ring-1 ring-[#F04E23]/80"
                                    : "bg-white/[0.05] ring-1 ring-white/10 hover:bg-white/[0.08]"
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <span className="inline-flex items-center gap-1 rounded-md bg-white/12 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white/85">
                                      {clapOpt.isMicDrop
                                        ? t.reels.micDropCardTag
                                        : t.reels.clapBackCardTag}{" "}
                                      · {clapOpt.authorName}
                                      {clapOpt.reactionCount > 0
                                        ? ` · ${clapOpt.reactionEmoji} ${clapOpt.reactionCount}`
                                        : ""}
                                    </span>
                                  </div>
                                  <p className="mt-1.5 line-clamp-2 text-[13px] font-medium leading-snug text-white/90">
                                    &ldquo;
                                    {socialSafe
                                      ? maskProfanityText(clapOpt.text)
                                      : clapOpt.text}
                                    &rdquo;
                                  </p>
                                </div>
                                <span
                                  style={
                                    isSelected
                                      ? { backgroundColor: BRAND_ORANGE }
                                      : undefined
                                  }
                                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors ${
                                    isSelected
                                      ? "text-white"
                                      : "border border-white/25 text-transparent"
                                  }`}
                                >
                                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                                </span>
                              </button>
                            );
                          })
                        )}
                      </>
                    )}
                  </div>

                  {/* Confirm CTA: Full-width #F04E23 Apply Moment button */}
                  <div className="shrink-0 px-4 pt-2.5 pb-[max(env(safe-area-inset-bottom),14px)]">
                    <button
                      type="button"
                      onClick={handleApplyMoment}
                      style={{ backgroundColor: BRAND_ORANGE }}
                      className="flex min-h-[48px] w-full items-center justify-center rounded-2xl px-5 text-[14.5px] font-extrabold text-white shadow-[0_6px_22px_rgba(240,78,35,0.42)] active:scale-[0.98] transition-transform"
                    >
                      <span>{t.reels.applyMomentBtn}</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* ================================================================
            STEP 4: READY-TO-SHARE HANDOFF (TWO-STEP IOS SAFARI FIX)
           ================================================================ */}
        {studioStep === "handoff" && (
          <div className="relative flex h-full w-full flex-col justify-between bg-black">
            {/* Top Stories Progress Bars + Back / Stamp / Close Header */}
            <div className="shrink-0 px-4 pt-[max(env(safe-area-inset-top),10px)]">
              <div className="grid grid-cols-4 gap-1.5 pb-2.5">
                {[0, 1, 2, 3].map((idx) => (
                  <span
                    key={idx}
                    className="h-1 rounded-full bg-white/85"
                  />
                ))}
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setStudioStep("studio")}
                  aria-label={t.reels.backToEditorLabel}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white ring-1 ring-white/15 active:scale-95 transition-transform"
                >
                  <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                </button>

                <div className="flex min-w-0 flex-col items-center text-center">
                  <span className="truncate rounded-full bg-[#F04E23]/20 px-3 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#FF8A6B] ring-1 ring-[#F04E23]/45">
                    {t.reels.friendsOnlyStamp}
                  </span>
                  <span className="mt-0.5 font-mono text-[11px] font-semibold tracking-wide text-white/75">
                    {mediaMode === "roastreel"
                      ? t.reels.reelReadyStepSub
                      : t.reels.shotReadyStepSub}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  aria-label={t.reels.closeStudioLabel}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white ring-1 ring-white/15 active:scale-95 transition-transform"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Looping Media Stage (9:16 MP4 Video with Mute/Unmute OR 4:5 PNG) */}
            <div className="relative mx-3.5 my-2 flex min-h-0 flex-1 items-center justify-center overflow-hidden">
              {mediaMode === "roastreel" ? (
                <div className="relative flex aspect-[9/16] h-full max-h-full items-center justify-center overflow-hidden rounded-3xl bg-[#111114] shadow-2xl ring-1 ring-white/15">
                  {reelObjectUrl || existingReelUrl ? (
                    <>
                      <video
                        ref={handoffVideoRef}
                        src={reelObjectUrl ?? existingReelUrl ?? undefined}
                        autoPlay
                        loop
                        playsInline
                        muted={handoffMuted}
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setHandoffMuted((prev) => !prev)}
                        aria-label={t.reels.muteToggleLabel}
                        aria-pressed={handoffMuted}
                        className="absolute top-3.5 right-3.5 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white ring-1 ring-white/20 active:scale-95 transition-transform"
                      >
                        {handoffMuted ? (
                          <VolumeX className="h-5 w-5" aria-hidden="true" />
                        ) : (
                          <Volume2 className="h-5 w-5" aria-hidden="true" />
                        )}
                      </button>
                    </>
                  ) : (
                    <div className="flex flex-col items-center gap-2.5 px-6 text-center">
                      <Loader2 className="h-7 w-7 animate-spin text-[#F04E23]" />
                      <span className="text-[13px] font-semibold text-white/75">
                        {t.reels.loadingReelPreview}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="relative flex aspect-[4/5] max-h-full w-[min(86vw,380px)] items-center justify-center overflow-hidden rounded-3xl bg-[#18181B] shadow-2xl ring-1 ring-white/18">
                  {smackShotPreviewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={smackShotPreviewUrl}
                      alt=""
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <Loader2 className="h-7 w-7 animate-spin text-[#F04E23]" />
                  )}
                </div>
              )}
            </div>

            {/* Bottom Dock: Table Broadcast Pill + Synchronous Share CTA + Save / Copy Row */}
            <div className="flex shrink-0 flex-col items-center gap-2.5 px-4 pt-1 pb-[max(env(safe-area-inset-bottom),16px)]">
              {/* Table Broadcast Pill */}
              <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-[12px] font-semibold text-white/90 ring-1 ring-white/15">
                <span className="h-2 w-2 rounded-full bg-[#22C55E] shadow-[0_0_8px_#22C55E]" />
                <span>
                  {mediaMode === "roastreel"
                    ? t.reels.sharedWithTablePill(dinersCount)
                    : t.reels.shotReadyTablePill(dinersCount)}
                </span>
              </div>

              {/* Primary CTA: Synchronous navigator.share() */}
              {mediaMode === "roastreel" ? (
                <button
                  type="button"
                  disabled={!reelFile || preloadingExistingReel}
                  onClick={handleShareRoastReel}
                  style={{ backgroundColor: BRAND_ORANGE }}
                  className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl px-5 text-[15px] font-extrabold text-white shadow-[0_8px_26px_rgba(240,78,35,0.42)] disabled:opacity-60 active:scale-[0.98] transition-transform"
                >
                  {preloadingExistingReel && !reelFile ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{t.reels.loadingReelPreview}</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                      <span>{t.reels.tapToShareReelBtn}</span>
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!smackShotFile || renderingShot}
                  onClick={() => handleShareSmackShot(false)}
                  style={{ backgroundColor: BRAND_ORANGE }}
                  className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl px-5 text-[15px] font-extrabold text-white shadow-[0_8px_26px_rgba(240,78,35,0.42)] disabled:opacity-60 active:scale-[0.98] transition-transform"
                >
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                  <span>{t.reels.tapToShareShotBtn}</span>
                </button>
              )}

              {/* Secondary Row: Side-by-side Save to Photos & Copy Link */}
              <div className="grid w-full grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={
                    mediaMode === "roastreel" ? !reelFile : !smackShotFile
                  }
                  onClick={handleSaveCurrentMedia}
                  className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-[#18181C] px-3 text-[13px] font-bold text-white ring-1 ring-white/14 disabled:opacity-50 active:scale-[0.98] transition-transform"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>{t.reels.saveToPhotosBtn}</span>
                </button>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => void handleCopyTableLink()}
                    className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#18181C] px-3 text-[13px] font-bold text-white ring-1 ring-white/14 active:scale-[0.98] transition-transform"
                  >
                    {copyStatus === "copied" ? (
                      <Check
                        className="h-4 w-4 text-[#22C55E]"
                        aria-hidden="true"
                      />
                    ) : (
                      <Link2 className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>
                      {copyStatus === "copied"
                        ? t.reels.copiedLinkBtn
                        : copyStatus === "failed"
                          ? t.reels.copyFailedBtn
                          : t.reels.copyLinkBtn}
                    </span>
                  </button>
                  <span role="status" className="sr-only">
                    {copyAnnouncement}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </>,
    document.body
  );
}
