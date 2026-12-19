"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, EyeOff, Target } from "lucide-react";
import { toast } from "sonner";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Switch } from "@/components/ui/switch";
import { handlePlainTextPaste } from "@/lib/paste-guard";
import type { HydratedDiner } from "@/lib/receipt-data";
import { useLocale } from "./LocaleProvider";
import { ModerationMemeModal } from "./ModerationMemeModal";

const GUEST_STORAGE_KEY = "tabsmack_ammo_guest_id";

function getOrCreateGuestId(): string {
  if (typeof window === "undefined") return "guest-ssr";
  try {
    const existing = window.sessionStorage.getItem(GUEST_STORAGE_KEY);
    if (existing) return existing;
    const created =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID().slice(0, 16)
        : `g-${Math.random().toString(36).slice(2, 12)}`;
    window.sessionStorage.setItem(GUEST_STORAGE_KEY, created);
    return created;
  } catch {
    return "guest-fallback";
  }
}

interface AmmoComposerSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessionId: number;
  diners: HydratedDiner[];
  activeDinerId: number | null;
  initialTargetDinerId?: number | null;
  onAmmoAdded: (newCount: number) => void;
}

export function AmmoComposerSheet({
  open,
  onOpenChange,
  sessionId,
  diners,
  activeDinerId,
  initialTargetDinerId = null,
  onAmmoAdded,
}: AmmoComposerSheetProps) {
  const { locale, t } = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);

  const [targetDinerId, setTargetDinerId] = useState<number | null>(
    initialTargetDinerId
  );
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [text, setText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  const [dinerAmmoUsed, setDinerAmmoUsed] = useState(0);

  const [memeRejection, setMemeRejection] = useState<{
    open: boolean;
    memeUrl: string | null;
    message: string;
    isQuota: boolean;
  }>({ open: false, memeUrl: null, message: "", isQuota: false });

  useEffect(() => {
    if (open) {
      setTargetDinerId(initialTargetDinerId ?? null);
      setInlineError(null);
      setPlaceholderIdx((prev) => (prev + 1) % t.ammo.placeholders.length);
      const guestId = activeDinerId ? "" : getOrCreateGuestId();
      const qs = new URLSearchParams({ sessionId: String(sessionId) });
      if (activeDinerId) qs.set("dinerId", String(activeDinerId));
      else if (guestId) qs.set("guestId", guestId);

      void fetch(`/api/ammo?${qs.toString()}`)
        .then((r) => r.json())
        .then((d) => {
          if (typeof d?.count === "number") setDinerAmmoUsed(d.count);
        })
        .catch(() => {});

      setTimeout(() => {
        inputRef.current?.focus();
      }, 150);
    }
  }, [open, initialTargetDinerId, t.ammo.placeholders.length, sessionId, activeDinerId]);

  const currentPlaceholder = useMemo(
    () => t.ammo.placeholders[placeholderIdx % t.ammo.placeholders.length] ?? "",
    [t.ammo.placeholders, placeholderIdx]
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || submitting) return;

    setSubmitting(true);
    setInlineError(null);

    try {
      const guestId = activeDinerId ? undefined : getOrCreateGuestId();
      const res = await fetch("/api/ammo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          dinerId: activeDinerId,
          guestId,
          targetDinerId,
          scope: targetDinerId === null ? "table" : "diner",
          text: trimmed,
          isAnonymous: activeDinerId ? isAnonymous : true,
          language: locale,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || t.ammo.submitError);
      }

      if (data.allowed === false) {
        if (typeof data.dinerAmmoCount === "number") {
          setDinerAmmoUsed(data.dinerAmmoCount);
        }
        if ((data.tier === "meme" || data.tier === "quota") && data.memeUrl) {
          setMemeRejection({
            open: true,
            memeUrl: data.memeUrl,
            message: data.message,
            isQuota: data.tier === "quota",
          });
        } else {
          setInlineError(data.message || t.ammo.plainBlocked);
        }
        return;
      }

      setText("");
      const nextUsed =
        typeof data.dinerAmmoCount === "number"
          ? data.dinerAmmoCount
          : Math.min(3, dinerAmmoUsed + 1);
      setDinerAmmoUsed(nextUsed);
      onAmmoAdded(typeof data.ammoCount === "number" ? data.ammoCount : 1);
      toast.success(t.ammo.droppedToast);

      if (nextUsed >= 3) {
        onOpenChange(false);
      } else {
        setTimeout(() => {
          inputRef.current?.focus();
        }, 60);
      }
    } catch (err) {
      setInlineError(
        err instanceof Error ? err.message : t.ammo.submitError
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleTryAgainFromMeme() {
    const wasQuota = memeRejection.isQuota;
    setMemeRejection({ open: false, memeUrl: null, message: "", isQuota: false });
    if (wasQuota) {
      onOpenChange(false);
      return;
    }
    setText("");
    setInlineError(null);
    setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
  }

  return (
    <>
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent className="mx-auto max-w-md border-[#EBE8E2] dark:border-white/10 bg-[#FAF9F6]/95 dark:bg-[#110c0b]/95 backdrop-blur-xl pb-[max(1rem,env(safe-area-inset-bottom))]">
          <DrawerHeader className="px-5 pt-2 pb-1 text-left">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F04E23]/15 text-[#F04E23]">
                <Target className="h-4 w-4" aria-hidden="true" />
              </span>
              <DrawerTitle className="text-[18px] font-extrabold tracking-tight text-[#18181B] dark:text-[#FAF9F6]">
                {t.ammo.composerTitle}
              </DrawerTitle>
              <span className="ml-auto rounded-full bg-[#EFECE6] dark:bg-white/[0.08] px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-[#71717A] dark:text-[#E4DFDB]/75">
                {t.ammo.quotaBadge(dinerAmmoUsed)}
              </span>
            </div>
            <DrawerDescription className="text-[13px] text-[#71717A] dark:text-[#E4DFDB]/65">
              {t.ammo.composerSubtitle}
            </DrawerDescription>
          </DrawerHeader>

          <form onSubmit={handleSubmit} className="flex flex-col gap-3.5 px-5 pt-2">
            {/* Target Selector */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#71717A] dark:text-[#E4DFDB]/55">
                {t.ammo.targetLabel}
              </span>
              <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                <button
                  type="button"
                  onClick={() => setTargetDinerId(null)}
                  className={`min-h-[36px] shrink-0 rounded-full px-3.5 text-[13px] font-semibold transition-all active:scale-[0.98] ${
                    targetDinerId === null
                      ? "bg-[#111111] text-white dark:bg-[#F04E23] dark:text-white"
                      : "bg-white dark:bg-white/[0.06] text-[#18181B] dark:text-[#E4DFDB]/80 border border-[#EBE8E2] dark:border-white/10"
                  }`}
                >
                  {t.ammo.wholeTablePill}
                </button>
                {diners.map((diner) => {
                  const selected = targetDinerId === diner.id;
                  return (
                    <button
                      key={diner.id}
                      type="button"
                      onClick={() => setTargetDinerId(diner.id)}
                      className={`min-h-[36px] shrink-0 rounded-full px-3.5 text-[13px] font-semibold transition-all active:scale-[0.98] ${
                        selected
                          ? "bg-[#111111] text-white dark:bg-[#F04E23] dark:text-white"
                          : "bg-white dark:bg-white/[0.06] text-[#18181B] dark:text-[#E4DFDB]/80 border border-[#EBE8E2] dark:border-white/10"
                      }`}
                    >
                      {diner.firstName}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* One-Tap Quick Chips */}
            <div className="flex flex-wrap gap-1.5">
              {t.ammo.quickChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => {
                    setText(chip.slice(0, 80));
                    setInlineError(null);
                    inputRef.current?.focus();
                  }}
                  className="rounded-full bg-[#EFECE6] dark:bg-white/[0.08] px-3 py-1.5 text-[12px] font-medium text-[#18181B] dark:text-[#E4DFDB] transition-transform hover:bg-[#E5E1D8] dark:hover:bg-white/[0.14] active:scale-[0.97]"
                >
                  {chip}
                </button>
              ))}
            </div>

            {/* 1-Line 80-Char Input */}
            <div className="flex flex-col gap-1">
              <div className="relative">
                <input
                  ref={inputRef}
                  type="text"
                  maxLength={80}
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    if (inlineError) setInlineError(null);
                  }}
                  onPaste={(e) =>
                    handlePlainTextPaste({
                      event: e,
                      currentValue: text,
                      maxLength: 80,
                      onChange: (next) => {
                        setText(next);
                        if (inlineError) setInlineError(null);
                      },
                      onNonTextRejected: () =>
                        setInlineError(t.ammo.textOnlyPasteError),
                    })
                  }
                  onDrop={(e) => e.preventDefault()}
                  placeholder={currentPlaceholder}
                  className="min-h-[46px] w-full rounded-2xl border border-[#EBE8E2] dark:border-white/15 bg-white dark:bg-[#18181B] px-3.5 pr-14 text-[15px] text-[#18181B] dark:text-[#FAF9F6] placeholder:text-[#71717A] dark:placeholder:text-[#E4DFDB]/45 focus:border-[#F04E23] focus:outline-none"
                />
                <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[11px] font-medium tabular-nums text-[#71717A] dark:text-[#E4DFDB]/50">
                  {text.length}/80
                </span>
              </div>
              {inlineError && (
                <p className="px-1 text-[12px] font-medium text-[#D92D20] dark:text-[#FF7A59]">
                  {inlineError}
                </p>
              )}
            </div>

            {/* Secret Snitch Toggle */}
            <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[#EBE8E2] dark:border-white/10 bg-white/80 dark:bg-white/[0.04] px-3.5 py-2">
              <span className="flex items-center gap-2 text-[13px] font-medium text-[#18181B] dark:text-[#E4DFDB]">
                <EyeOff
                  className="h-4 w-4 text-[#71717A] dark:text-[#E4DFDB]/60"
                  aria-hidden="true"
                />
                <span>{t.ammo.secretSnitchLabel}</span>
              </span>
              <Switch
                checked={activeDinerId ? isAnonymous : true}
                disabled={!activeDinerId}
                onCheckedChange={setIsAnonymous}
              />
            </label>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={submitting || !text.trim()}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#F04E23] px-5 text-[15px] font-bold text-white transition-all hover:bg-[#E5392A] active:scale-[0.98] disabled:bg-[#D4D1CA] dark:disabled:bg-white/10 disabled:text-white/70"
            >
              {submitting && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>{t.ammo.dropAmmoBtn}</span>
            </button>
          </form>
        </DrawerContent>
      </Drawer>

      <ModerationMemeModal
        open={memeRejection.open}
        memeUrl={memeRejection.memeUrl}
        message={memeRejection.message}
        tryAgainLabel={
          memeRejection.isQuota ? t.ammo.gotItBtn : t.ammo.tryAgainBtn
        }
        onTryAgain={handleTryAgainFromMeme}
        onClose={() => {
          const wasQuota = memeRejection.isQuota;
          setMemeRejection({
            open: false,
            memeUrl: null,
            message: "",
            isQuota: false,
          });
          if (wasQuota) {
            onOpenChange(false);
          }
        }}
      />
    </>
  );
}
