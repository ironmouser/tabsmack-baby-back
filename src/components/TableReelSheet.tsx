"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { domToBlob } from "modern-screenshot";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  Film,
  Flame,
  Image as ImageIcon,
  Loader2,
  Receipt,
  Share2,
  ShieldAlert,
  Sparkles,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import { useLocale } from "@/components/LocaleProvider";
import { RoastReelBackdrop } from "@/components/RoastReelBackdrop";
import { SmackShotCard } from "@/components/SmackShotCard";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Switch } from "@/components/ui/switch";
import type { TableTier } from "@/lib/personas";
import type { HydratedBanterEvent } from "@/lib/receipt-data";
import { resolveUpgradePricing } from "@/lib/upgrade-pricing";
import { maskProfanity } from "@/utils/profanityMask";
import { buildReelQuoteCatalog, capRoastWords } from "@/utils/reelQuotes";

export type ReelMediaMode = "smackshot" | "roastreel";
type SheetStep = "photo" | "preview";

/**
 * Downscales high-megapixel mobile camera photos (12MP-48MP) to <= 1620px long edge
 * as a local `blob:` URL so iOS Safari `<canvas>` stays fast and well under WebKit memory limits.
 */
async function fileToSafeBlobUrl(file: File, maxDim = 1620): Promise<string> {
  const rawUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Image decode failed"));
      el.src = rawUrl;
    });

    const { naturalWidth: w, naturalHeight: h } = img;
    if (!w || !h || Math.max(w, h) <= maxDim) {
      return rawUrl;
    }

    const ratio = maxDim / Math.max(w, h);
    const targetW = Math.round(w * ratio);
    const targetH = Math.round(h * ratio);

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return rawUrl;
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.9)
    );
    if (!blob) {
      return rawUrl;
    }

    URL.revokeObjectURL(rawUrl);
    return URL.createObjectURL(blob);
  } catch {
    return rawUrl;
  }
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

export interface TableReelStickyPromptProps {
  banter: HydratedBanterEvent[];
  roastReelUrl: string | null;
  roastReelCreatedBy: string | null;
  onOpenCapture: () => void;
  onOpenGrabReel: () => void;
}

/**
 * Step A sticky bottom card ("Capture the Table Reel") once a roast drops and at least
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
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#141416] px-3.5 py-3 text-[#F7F6F2] shadow-[0_12px_32px_rgba(0,0,0,0.28)] ring-1 ring-[#FF4D2E]/50">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FF4D2E]/20 text-[#FF4D2E]">
              <Film className="h-4 w-4" aria-hidden="true" />
            </span>
            <p className="truncate text-[12.5px] font-bold leading-snug text-[#F7F6F2]">
              {t.reels.droppedBanner(roastReelCreatedBy || "Host")}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenGrabReel}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full bg-[#FF4D2E] px-3.5 text-[12px] font-bold text-white shadow-xs active:scale-[0.97] transition-transform"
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
        className="flex w-full items-center justify-between gap-3 rounded-2xl bg-[#141416] px-3.5 py-3 text-left text-[#F7F6F2] shadow-[0_12px_32px_rgba(0,0,0,0.26)] ring-1 ring-white/15 active:scale-[0.99] transition-transform"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <Flame className="h-3.5 w-3.5 shrink-0 text-[#FF4D2E]" aria-hidden="true" />
            <span className="text-[12.5px] font-extrabold tracking-tight text-white">
              {t.reels.stickyTitle}
            </span>
          </div>
          {topRoast && (
            <p className="mt-0.5 truncate text-[11px] text-[#F7F6F2]/75">
              &ldquo;{capRoastWords(topRoast.text, 12)}&rdquo;
            </p>
          )}
          {topClapBack && (
            <p className="truncate text-[11px] font-semibold text-[#FF4D2E]">
              {topClapBack.authorName}: &ldquo;{capRoastWords(topClapBack.text, 10)}&rdquo;{" "}
              {topClapBack.reactionCount > 0
                ? `${topClapBack.reactionEmoji} ${topClapBack.reactionCount}`
                : ""}
            </p>
          )}
        </div>

        <span className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full bg-[#FF4D2E] px-3.5 text-[12px] font-bold text-white shadow-xs">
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
  skipPhotoPromptInitially?: boolean;
  slug: string;
  restaurantName: string;
  tier: TableTier;
  explicitMode: boolean;
  banter: HydratedBanterEvent[];
  creatorName: string;
  existingReelUrl: string | null;
  onRequestFullUpgrade: () => void;
  onReelGenerated: () => Promise<void>;
}

export function TableReelSheet({
  open,
  onOpenChange,
  initialMode = "smackshot",
  skipPhotoPromptInitially = false,
  slug,
  restaurantName,
  tier,
  explicitMode,
  banter,
  creatorName,
  existingReelUrl,
  onRequestFullUpgrade,
  onReelGenerated,
}: TableReelSheetProps) {
  const { t } = useLocale();
  const catalog = useMemo(() => buildReelQuoteCatalog(banter), [banter]);

  const [step, setStep] = useState<SheetStep>(
    skipPhotoPromptInitially ? "preview" : "photo"
  );
  const [mediaMode, setMediaMode] = useState<ReelMediaMode>(initialMode);
  const [photoBlobUrl, setPhotoBlobUrl] = useState<string | null>(null);
  const [roastIdx, setRoastIdx] = useState(0);
  const [clapBackIdx, setClapBackIdx] = useState(0);
  const [socialSafe, setSocialSafe] = useState(false);

  // Cached SmackShot PNG File for synchronous iOS Safari navigator.share()
  const [smackShotFile, setSmackShotFile] = useState<File | null>(null);
  const [renderingShot, setRenderingShot] = useState(false);

  // Cached RoastReel MP4 File + Object URL for two-step iOS Safari navigator.share()
  const [reelFile, setReelFile] = useState<File | null>(null);
  const [reelObjectUrl, setReelObjectUrl] = useState<string | null>(null);
  const [reelSignature, setReelSignature] = useState<string | null>(null);
  const [buildingStage, setBuildingStage] = useState<
    "idle" | "syncing" | "rendering"
  >("idle");

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const libraryInputRef = useRef<HTMLInputElement | null>(null);
  const smackShotCaptureRef = useRef<HTMLDivElement | null>(null);
  const reelBackdropCaptureRef = useRef<HTMLDivElement | null>(null);
  const activePhotoUrlRef = useRef<string | null>(null);
  const activeReelUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (open) {
      setMediaMode(initialMode);
      setStep(skipPhotoPromptInitially ? "preview" : "photo");
      setRoastIdx(0);
      setClapBackIdx(0);
    }
  }, [open, initialMode, skipPhotoPromptInitially]);

  useEffect(() => {
    return () => {
      if (activePhotoUrlRef.current) {
        URL.revokeObjectURL(activePhotoUrlRef.current);
      }
      if (activeReelUrlRef.current) {
        URL.revokeObjectURL(activeReelUrlRef.current);
      }
    };
  }, []);

  const selectedRoast =
    catalog.roasts[roastIdx % Math.max(1, catalog.roasts.length)] ?? {
      id: "fallback-roast",
      authorName: "TabSmack AI",
      text: `Somebody at ${restaurantName} ordered like the check was optional.`,
      reactionEmoji: "🔥",
      reactionCount: 0,
      hotScore: 0,
    };

  const selectedClapBack =
    catalog.clapBacks.length > 0
      ? catalog.clapBacks[clapBackIdx % catalog.clapBacks.length]
      : null;

  const currentSelectionSignature = `${photoBlobUrl ?? "receipt"}|${selectedRoast.id}|${selectedClapBack?.id ?? "none"}|${socialSafe}`;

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

  // Pre-fetch existing table reel MP4 into a client File when opening "Grab Reel"
  useEffect(() => {
    if (!open || !skipPhotoPromptInitially || !existingReelUrl || reelFile) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(existingReelUrl);
        if (!res.ok) return;
        const blob = await res.blob();
        if (cancelled) return;
        const file = new File([blob], `tabsmack-reel-${slug}.mp4`, {
          type: "video/mp4",
        });
        setReelFile(file);
        replaceReelObjectUrl(URL.createObjectURL(blob));
        setReelSignature(currentSelectionSignature);
      } catch {
        // Ignore preload error; user can rebuild if needed
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    skipPhotoPromptInitially,
    existingReelUrl,
    reelFile,
    slug,
    currentSelectionSignature,
    replaceReelObjectUrl,
  ]);

  // Silently render & cache 1080x1350 SmackShot PNG File in the background
  useEffect(() => {
    if (!open || step !== "preview") return;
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
    step,
    slug,
    photoBlobUrl,
    selectedRoast.id,
    selectedRoast.text,
    selectedClapBack?.id,
    selectedClapBack?.text,
    socialSafe,
  ]);

  async function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const safeUrl = await fileToSafeBlobUrl(file);
    replacePhotoBlobUrl(safeUrl);
    setStep("preview");
    e.target.value = "";
  }

  function handleSkipToReceiptBackdrop() {
    replacePhotoBlobUrl(null);
    setStep("preview");
  }

  // SYNCHRONOUS tap handler for iOS Safari SmackShot share
  function handleShareSmackShot() {
    if (!smackShotFile) return;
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
        .catch(() => {
          // User cancelled share sheet
        });
      return;
    }
    triggerFileDownload(smackShotFile);
    toast.success(t.reels.shotSavedToast);
  }

  function handleSaveSmackShot() {
    if (!smackShotFile) return;
    triggerFileDownload(smackShotFile);
    toast.success(t.reels.shotSavedToast);
  }

  // Tap 1: Build RoastReel (captures bg_9x16.png, calls FFmpeg API, preloads MP4 File)
  async function handleBuildRoastReel() {
    if (tier !== "audio_upgrade") {
      onRequestFullUpgrade();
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
      formData.append("background", bgBlob, "bg_9x16.png");
      formData.append("roastText", selectedRoast.text);
      if (selectedClapBack) {
        formData.append("clapBackText", selectedClapBack.text);
      }
      formData.append("socialSafe", socialSafe ? "true" : "false");
      formData.append("creatorName", creatorName);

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
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        navigator.vibrate?.(50);
      }
      toast.success(t.reels.reelReadyToast);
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

  // Tap 2: SYNCHRONOUS tap handler for iOS Safari MP4 share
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
        .catch(() => {
          // User cancelled share sheet
        });
      return;
    }
    triggerFileDownload(reelFile);
    toast.success(t.reels.videoSavedToast);
  }

  function handleSaveRoastReel() {
    if (!reelFile) return;
    triggerFileDownload(reelFile);
    toast.success(t.reels.videoSavedToast);
  }

  const fullUpgradePricing = resolveUpgradePricing(tier, "audio_upgrade");
  const upgradePriceFormatted = `$${(
    fullUpgradePricing.amountCents / 100
  ).toFixed(2)}`;

  const hasReadyReelForSelection =
    Boolean(reelFile && reelObjectUrl) &&
    reelSignature === currentSelectionSignature;

  const previewRoastCaption = socialSafe
    ? maskProfanity(capRoastWords(selectedRoast.text, 14))
    : capRoastWords(selectedRoast.text, 14);

  return (
    <>
      {/* Hidden file inputs for Camera & Photo Library */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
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

      {/* Offscreen 1:1 Capture Surfaces (1080x1350 & 1080x1920) */}
      {open && (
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
            roastAuthor={selectedRoast.authorName}
            roastText={selectedRoast.text}
            clapBackAuthor={selectedClapBack?.authorName}
            clapBackText={selectedClapBack?.text}
            clapBackEmoji={selectedClapBack?.reactionEmoji}
            clapBackReactionCount={selectedClapBack?.reactionCount}
            socialSafe={socialSafe}
            stampText={t.reels.friendsOnlyStamp}
          />
          <RoastReelBackdrop
            ref={reelBackdropCaptureRef}
            restaurantName={restaurantName}
            photoUrl={photoBlobUrl}
            stampText={t.reels.friendsOnlyStamp}
          />
        </div>
      )}

      <Drawer
        open={open}
        onOpenChange={onOpenChange}
        shouldScaleBackground={false}
        repositionInputs={false}
      >
        <DrawerContent className="max-h-[92dvh]">
          <DrawerHeader className="shrink-0 pb-1">
            <span className="inline-flex items-center justify-center gap-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#FF4D2E]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {t.reels.sheetEyebrow}
            </span>
            <DrawerTitle className="text-lg font-extrabold tracking-tight text-[#141416]">
              {step === "photo" ? t.reels.photoPromptTitle : t.reels.sheetTitle}
            </DrawerTitle>
            <DrawerDescription className="text-[12.5px] text-[#6B6860]">
              {step === "photo" ? t.reels.photoPromptDesc : t.reels.sheetDesc}
            </DrawerDescription>
          </DrawerHeader>

          <div
            data-vaul-no-drag=""
            className="min-h-0 flex-1 flex flex-col gap-3.5 overflow-y-auto overscroll-contain px-4 pt-2 pb-6"
          >
            {step === "photo" ? (
              <div className="flex flex-col gap-2.5 py-2">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-2xl bg-[#FF4D2E] px-4 text-[14px] font-bold text-white shadow-sm active:scale-[0.98] transition-transform"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>{t.reels.takePhotoBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={() => libraryInputRef.current?.click()}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#141416] px-4 text-[13.5px] font-bold text-white active:scale-[0.98] transition-transform"
                >
                  <ImageIcon className="h-4 w-4" aria-hidden="true" />
                  <span>{t.reels.chooseLibraryBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSkipToReceiptBackdrop}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#F7F6F2] px-4 text-[13px] font-semibold text-[#6B6860] ring-1 ring-black/[0.08] hover:text-[#141416] active:scale-[0.98] transition-all"
                >
                  <Receipt className="h-4 w-4" aria-hidden="true" />
                  <span>{t.reels.skipPhotoBtn}</span>
                </button>
              </div>
            ) : (
              <>
                {/* Media Type Toggle (Locked Ratios: 4:5 SmackShot vs 9:16 RoastReel) */}
                <div
                  role="tablist"
                  className="grid grid-cols-2 gap-1 rounded-2xl bg-[#EAE8E1] p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mediaMode === "smackshot"}
                    onClick={() => setMediaMode("smackshot")}
                    className={`min-h-[38px] rounded-xl px-2.5 text-[11.5px] font-bold transition-all active:scale-[0.98] ${
                      mediaMode === "smackshot"
                        ? "bg-[#141416] text-white shadow-xs"
                        : "text-[#6B6860] hover:text-[#141416]"
                    }`}
                  >
                    {t.reels.smackShotTab}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mediaMode === "roastreel"}
                    onClick={() => setMediaMode("roastreel")}
                    className={`min-h-[38px] rounded-xl px-2.5 text-[11.5px] font-bold transition-all active:scale-[0.98] ${
                      mediaMode === "roastreel"
                        ? "bg-[#FF4D2E] text-white shadow-xs"
                        : "text-[#6B6860] hover:text-[#141416]"
                    }`}
                  >
                    {t.reels.roastReelTab}
                  </button>
                </div>

                {/* Live Scaled WYSIWYG Preview Stage */}
                <div className="flex flex-col items-center gap-2 rounded-2xl bg-[#F7F6F2] py-3 ring-1 ring-black/[0.06]">
                  {mediaMode === "smackshot" ? (
                    <div
                      style={{ width: 238, height: 297.5 }}
                      className="relative overflow-hidden rounded-xl shadow-md ring-1 ring-black/15"
                    >
                      <div
                        style={{
                          width: 1080,
                          height: 1350,
                          transform: "scale(0.22037)",
                          transformOrigin: "top left",
                        }}
                      >
                        <SmackShotCard
                          restaurantName={restaurantName}
                          photoUrl={photoBlobUrl}
                          roastAuthor={selectedRoast.authorName}
                          roastText={selectedRoast.text}
                          clapBackAuthor={selectedClapBack?.authorName}
                          clapBackText={selectedClapBack?.text}
                          clapBackEmoji={selectedClapBack?.reactionEmoji}
                          clapBackReactionCount={selectedClapBack?.reactionCount}
                          socialSafe={socialSafe}
                          stampText={t.reels.friendsOnlyStamp}
                        />
                      </div>
                    </div>
                  ) : (
                    <div
                      style={{ width: 198, height: 352 }}
                      className="relative overflow-hidden rounded-xl bg-[#141416] shadow-md ring-1 ring-black/15"
                    >
                      {hasReadyReelForSelection && reelObjectUrl ? (
                        <video
                          src={reelObjectUrl}
                          controls
                          playsInline
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <>
                          <div
                            style={{
                              width: 1080,
                              height: 1920,
                              transform: "scale(0.18333)",
                              transformOrigin: "top left",
                            }}
                          >
                            <RoastReelBackdrop
                              restaurantName={restaurantName}
                              photoUrl={photoBlobUrl}
                              stampText={t.reels.friendsOnlyStamp}
                            />
                          </div>
                          {/* Non-baked kinetic caption preview overlay */}
                          <div className="pointer-events-none absolute inset-x-3 top-1/2 -translate-y-1/2 text-center">
                            <p className="text-[12px] font-black uppercase leading-tight tracking-wide text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                              <span className="text-[#FFE500]">
                                {previewRoastCaption.split(" ")[0]}
                              </span>{" "}
                              {previewRoastCaption
                                .split(" ")
                                .slice(1, 7)
                                .join(" ")}
                            </p>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* Quick Backdrop Actions */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => libraryInputRef.current?.click()}
                      className="inline-flex min-h-[30px] items-center gap-1 rounded-full bg-white px-3 text-[11px] font-semibold text-[#141416] ring-1 ring-black/[0.08] active:scale-95"
                    >
                      <Camera className="h-3 w-3 text-[#FF4D2E]" aria-hidden="true" />
                      <span>{t.reels.changePhotoBtn}</span>
                    </button>
                    {photoBlobUrl && (
                      <button
                        type="button"
                        onClick={() => replacePhotoBlobUrl(null)}
                        className="inline-flex min-h-[30px] items-center gap-1 rounded-full bg-white px-3 text-[11px] font-semibold text-[#6B6860] ring-1 ring-black/[0.08] active:scale-95"
                      >
                        <Receipt className="h-3 w-3" aria-hidden="true" />
                        <span>{t.reels.useReceiptBtn}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Quote Swapper (Roast & Clap Back Left/Right Arrows) */}
                <div className="flex flex-col gap-2 rounded-2xl bg-[#F7F6F2] p-3 ring-1 ring-black/[0.06]">
                  {/* Roast Swapper */}
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={catalog.roasts.length <= 1}
                      onClick={() =>
                        setRoastIdx(
                          (prev) =>
                            (prev - 1 + catalog.roasts.length) %
                            Math.max(1, catalog.roasts.length)
                        )
                      }
                      aria-label="Previous roast"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#141416] ring-1 ring-black/[0.08] disabled:opacity-35 active:scale-95"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <div className="min-w-0 flex-1 text-center">
                      <span className="block text-[10px] font-extrabold uppercase tracking-wider text-[#FF4D2E]">
                        {t.reels.roastQuoteLabel(
                          (roastIdx % Math.max(1, catalog.roasts.length)) + 1,
                          Math.max(1, catalog.roasts.length)
                        )}
                      </span>
                      <p className="truncate text-[12px] font-semibold text-[#141416]">
                        {selectedRoast.text}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={catalog.roasts.length <= 1}
                      onClick={() =>
                        setRoastIdx(
                          (prev) =>
                            (prev + 1) % Math.max(1, catalog.roasts.length)
                        )
                      }
                      aria-label="Next roast"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#141416] ring-1 ring-black/[0.08] disabled:opacity-35 active:scale-95"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Clap Back Swapper */}
                  {catalog.clapBacks.length > 0 && (
                    <div className="flex items-center justify-between gap-2 border-t border-black/[0.06] pt-2">
                      <button
                        type="button"
                        disabled={catalog.clapBacks.length <= 1}
                        onClick={() =>
                          setClapBackIdx(
                            (prev) =>
                              (prev - 1 + catalog.clapBacks.length) %
                              catalog.clapBacks.length
                          )
                        }
                        aria-label="Previous clap back"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#141416] ring-1 ring-black/[0.08] disabled:opacity-35 active:scale-95"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <div className="min-w-0 flex-1 text-center">
                        <span className="block text-[10px] font-extrabold uppercase tracking-wider text-[#6B6860]">
                          {t.reels.clapBackQuoteLabel(
                            (clapBackIdx % catalog.clapBacks.length) + 1,
                            catalog.clapBacks.length
                          )}{" "}
                          • {selectedClapBack?.authorName}
                        </span>
                        <p className="truncate text-[12px] font-medium text-[#141416]">
                          {selectedClapBack?.text}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={catalog.clapBacks.length <= 1}
                        onClick={() =>
                          setClapBackIdx(
                            (prev) => (prev + 1) % catalog.clapBacks.length
                          )
                        }
                        aria-label="Next clap back"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#141416] ring-1 ring-black/[0.08] disabled:opacity-35 active:scale-95"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* After Dark (18+) Guardrails: Social-Safe Mask Toggle & Platform Warning */}
                {explicitMode && (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#F7F6F2] px-3.5 py-2.5 ring-1 ring-black/[0.06]">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <ShieldAlert
                            className="h-3.5 w-3.5 shrink-0 text-[#FF4D2E]"
                            aria-hidden="true"
                          />
                          <span className="text-[12px] font-bold text-[#141416]">
                            {t.reels.socialSafeLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#6B6860]">
                          {t.reels.socialSafeSub}
                        </p>
                      </div>
                      <Switch
                        checked={socialSafe}
                        onCheckedChange={setSocialSafe}
                        aria-label={t.reels.socialSafeLabel}
                      />
                    </div>

                    <p className="rounded-xl bg-[#141416] px-3 py-2 text-[11px] font-medium leading-snug text-[#F7F6F2]/90">
                      {t.reels.afterDarkWarning}
                    </p>
                  </div>
                )}

                {/* Action Buttons: Synchronous SmackShot Share OR Two-Step RoastReel Build & Share */}
                {mediaMode === "smackshot" ? (
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={!smackShotFile || renderingShot}
                      onClick={handleShareSmackShot}
                      className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF4D2E] px-4 text-[14px] font-bold text-white shadow-sm disabled:opacity-60 active:scale-[0.98] transition-transform"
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

                    <button
                      type="button"
                      disabled={!smackShotFile || renderingShot}
                      onClick={handleSaveSmackShot}
                      className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#F7F6F2] px-4 text-[13px] font-semibold text-[#141416] ring-1 ring-black/[0.08] disabled:opacity-50 active:scale-[0.98] transition-transform"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.reels.saveToPhotosBtn}</span>
                    </button>
                  </div>
                ) : tier !== "audio_upgrade" ? (
                  <button
                    type="button"
                    onClick={onRequestFullUpgrade}
                    className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF4D2E] px-4 text-center text-[13.5px] font-bold text-white shadow-sm active:scale-[0.98] transition-transform"
                  >
                    <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {tier === "text_upgrade"
                        ? t.reels.upgradeDiffReelBtn(upgradePriceFormatted)
                        : t.reels.unlockFullReelBtn(upgradePriceFormatted)}
                    </span>
                  </button>
                ) : hasReadyReelForSelection ? (
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={handleShareRoastReel}
                      className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 text-[14px] font-bold text-white shadow-sm active:scale-[0.98] transition-transform"
                    >
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                      <span>{t.reels.tapToShareReelBtn}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSaveRoastReel}
                      className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#F7F6F2] px-4 text-[13px] font-semibold text-[#141416] ring-1 ring-black/[0.08] active:scale-[0.98] transition-transform"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.reels.saveVideoBtn}</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={buildingStage !== "idle"}
                    onClick={() => void handleBuildRoastReel()}
                    className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF4D2E] px-4 text-[14px] font-bold text-white shadow-sm disabled:opacity-70 active:scale-[0.98] transition-transform"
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
              </>
            )}
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}
