"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { ArrowUp, Eye, EyeOff, Loader2, Target, X } from "lucide-react";
import { toast } from "sonner";
import { analytics } from "@/lib/analytics";
import { handlePlainTextPaste } from "@/lib/paste-guard";
import { useVisualViewportHeight } from "@/lib/use-keyboard-offset";
import type { HydratedDiner } from "@/lib/receipt-data";
import { useLocale } from "./LocaleProvider";
import { ModerationMemeModal } from "./ModerationMemeModal";

interface AmmoComposerSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessionId: number;
  diners: HydratedDiner[];
  activeDinerId: number | null;
  initialTargetDinerId?: number | null;
  roundNumber?: number;
  onAmmoAdded: (newCount: number) => void;
  /** Optional external ref so callers can focus synchronously in onClick for iOS Safari keyboard. */
  inputRef?: RefObject<HTMLInputElement | null>;
}

export function AmmoComposerSheet({
  open,
  onOpenChange,
  sessionId,
  diners,
  activeDinerId,
  initialTargetDinerId = null,
  roundNumber = 1,
  onAmmoAdded,
  inputRef: externalInputRef,
}: AmmoComposerSheetProps) {
  const { locale, t } = useLocale();
  const { bottomOffset } = useVisualViewportHeight(open);
  const internalInputRef = useRef<HTMLInputElement | null>(null);
  const inputRef = externalInputRef ?? internalInputRef;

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

  const prevOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;

    if (justOpened) {
      setTargetDinerId(initialTargetDinerId ?? null);
      setInlineError(null);
      setPlaceholderIdx((prev) => (prev + 1) % t.ammo.placeholders.length);

      // Ensure focus for non-iOS or programmatic opens (iOS uses synchronous focus in onClick).
      if (document.activeElement !== inputRef.current) {
        inputRef.current?.focus({ preventScroll: true });
      }
    } else if (!open && document.activeElement === inputRef.current) {
      inputRef.current?.blur();
    }
  }, [
    open,
    initialTargetDinerId,
    t.ammo.placeholders.length,
    inputRef,
  ]);

  useEffect(() => {
    if (!open) return;
    const qs = new URLSearchParams({ sessionId: String(sessionId) });
    if (activeDinerId) qs.set("dinerId", String(activeDinerId));

    void fetch(`/api/ammo?${qs.toString()}`)
      .then((r) => r.json())
      .then((d) => {
        if (typeof d?.count === "number") setDinerAmmoUsed(d.count);
      })
      .catch(() => {});
  }, [open, sessionId, activeDinerId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  const currentPlaceholder = useMemo(
    () =>
      t.ammo.placeholders[placeholderIdx % t.ammo.placeholders.length] ?? "",
    [t.ammo.placeholders, placeholderIdx]
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || submitting) return;

    setSubmitting(true);
    setInlineError(null);

    // If user left target on Whole Table but unambiguously named a single diner, lock onto that diner.
    let resolvedTargetDinerId = targetDinerId;
    if (resolvedTargetDinerId === null) {
      const matchedDiners = diners.filter((d) => {
        const name = d.firstName.trim();
        if (name.length < 2) return false;
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "iu").test(
          trimmed
        );
      });
      if (matchedDiners.length === 1) {
        resolvedTargetDinerId = matchedDiners[0].id;
      }
    }

    try {
      const res = await fetch("/api/ammo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          dinerId: activeDinerId,
          targetDinerId: resolvedTargetDinerId,
          scope: resolvedTargetDinerId === null ? "table" : "diner",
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
      const nextAmmoCount =
        typeof data.ammoCount === "number" ? data.ammoCount : 1;
      analytics.ammoSubmitted(nextAmmoCount, trimmed.length, roundNumber);
      onAmmoAdded(nextAmmoCount);
      toast.success(t.ammo.droppedToast);

      if (nextUsed >= 3) {
        onOpenChange(false);
      } else {
        inputRef.current?.focus({ preventScroll: true });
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
    setMemeRejection({
      open: false,
      memeUrl: null,
      message: "",
      isQuota: false,
    });
    if (wasQuota) {
      onOpenChange(false);
      return;
    }
    setText("");
    setInlineError(null);
    setTimeout(() => {
      inputRef.current?.focus({ preventScroll: true });
    }, 60);
  }

  const effectiveAnonymous = activeDinerId ? isAnonymous : true;

  return (
    <>
      {open && (
        <div
          aria-hidden="true"
          onClick={() => onOpenChange(false)}
          className="fixed inset-0 z-30 bg-black/70 backdrop-blur-[4px]"
        />
      )}

      {/* Always-mounted composer anchored flush above iOS visualViewport with solid bottom skirt */}
      <form
        onSubmit={handleSubmit}
        role={open ? "dialog" : undefined}
        aria-modal={open ? true : undefined}
        aria-label={open ? t.ammo.composerTitle : undefined}
        aria-hidden={!open}
        style={
          open
            ? {
                bottom: `${bottomOffset}px`,
              }
            : undefined
        }
        className={
          open
            ? `fixed inset-x-0 z-40 ${
                bottomOffset > 0
                  ? "pb-2.5"
                  : "pb-[max(0.65rem,env(safe-area-inset-bottom))]"
              } mx-auto flex w-full max-w-md shrink-0 flex-col gap-2 rounded-t-[20px] border-t border-x border-[#EBE8E2] dark:border-white/12 bg-[#FAF9F6] dark:bg-[#110c0b] px-3 pt-2.5 shadow-[0_-8px_28px_rgba(0,0,0,0.22)] after:pointer-events-none after:fixed after:left-0 after:right-0 after:top-full after:h-[100vh] after:bg-[#FAF9F6] dark:after:bg-[#110c0b] after:content-['']`
            : "h-0 w-full max-w-md shrink-0 [overflow:clip] opacity-0 pointer-events-none"
        }
      >
        {open && (
          <>
            {/* Compact header + Target Chips row */}
            <div className="flex items-center gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto overflow-y-hidden touch-pan-x no-scrollbar">
                <span
                  aria-hidden="true"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F04E23]/15 text-[#F04E23]"
                >
                  <Target className="h-3.5 w-3.5" />
                </span>
                <button
                  type="button"
                  onPointerDown={(e) => e.preventDefault()}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setTargetDinerId(null);
                    inputRef.current?.focus({ preventScroll: true });
                  }}
                  className={`min-h-[30px] shrink-0 rounded-full px-3 text-[12px] font-semibold transition-all active:scale-[0.97] ${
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
                      onPointerDown={(e) => e.preventDefault()}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setTargetDinerId(diner.id);
                        inputRef.current?.focus({ preventScroll: true });
                      }}
                      className={`min-h-[30px] shrink-0 rounded-full px-3 text-[12px] font-semibold transition-all active:scale-[0.97] ${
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

              <span className="shrink-0 rounded-full bg-[#EFECE6] dark:bg-white/[0.08] px-2 py-0.5 text-[10.5px] font-bold tabular-nums text-[#71717A] dark:text-[#E4DFDB]/75">
                {t.ammo.quotaBadge(dinerAmmoUsed)}
              </span>

              <button
                type="button"
                aria-label="Close"
                onClick={() => onOpenChange(false)}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#71717A] hover:bg-black/[0.05] dark:text-[#E4DFDB]/65 dark:hover:bg-white/[0.08] active:scale-95"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Single-row scrollable quick chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto overflow-y-hidden touch-pan-x no-scrollbar">
              {t.ammo.quickChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onPointerDown={(e) => e.preventDefault()}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setText(chip.slice(0, 80));
                    setInlineError(null);
                    inputRef.current?.focus({ preventScroll: true });
                  }}
                  className="shrink-0 rounded-full bg-[#EFECE6] dark:bg-white/[0.08] px-2.5 py-1 text-[11.5px] font-medium text-[#18181B] dark:text-[#E4DFDB] transition-transform hover:bg-[#E5E1D8] dark:hover:bg-white/[0.14] active:scale-[0.97]"
                >
                  {chip}
                </button>
              ))}
            </div>
          </>
        )}

        {/* Slim input bar */}
        <div className="flex items-center gap-1.5">
          {open && (
            <button
              type="button"
              disabled={!activeDinerId}
              aria-label={t.ammo.secretSnitchLabel}
              aria-pressed={effectiveAnonymous}
              title={t.ammo.secretSnitchLabel}
              onPointerDown={(e) => e.preventDefault()}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setIsAnonymous((prev) => !prev);
                inputRef.current?.focus({ preventScroll: true });
              }}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-all active:scale-95 ${
                effectiveAnonymous
                  ? "border-[#18181B]/15 bg-[#18181B] text-white dark:border-white/15 dark:bg-white/15 dark:text-[#FAF9F6]"
                  : "border-[#EBE8E2] bg-white text-[#71717A] dark:border-white/10 dark:bg-white/[0.04] dark:text-[#E4DFDB]/60"
              } disabled:opacity-60`}
            >
              {effectiveAnonymous ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          )}

          <div className="relative min-w-0 flex-1">
            <input
              ref={inputRef}
              type="text"
              maxLength={80}
              tabIndex={open ? 0 : -1}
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
              className="min-h-[40px] w-full rounded-full border border-[#EBE8E2] dark:border-white/15 bg-white dark:bg-[#18181B] px-3.5 pr-12 text-[16px] sm:text-[14px] text-[#18181B] dark:text-[#FAF9F6] placeholder:text-[#71717A] dark:placeholder:text-[#E4DFDB]/45 focus:border-[#F04E23] focus:outline-none"
            />
            {open && (
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10.5px] font-medium tabular-nums text-[#71717A] dark:text-[#E4DFDB]/50">
                {text.length}/80
              </span>
            )}
          </div>

          {open && (
            <button
              type="submit"
              disabled={submitting || !text.trim()}
              aria-label={t.ammo.dropAmmoBtn}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F04E23] text-white transition-all hover:bg-[#E5392A] active:scale-95 disabled:bg-[#D4D1CA] dark:disabled:bg-white/10 disabled:text-white/70"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ArrowUp className="h-4 w-4 stroke-[2.75]" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        {open && inlineError && (
          <p className="px-2 text-[12px] font-medium text-[#D92D20] dark:text-[#FF7A59]">
            {inlineError}
          </p>
        )}
      </form>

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
