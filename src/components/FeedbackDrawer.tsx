"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Star } from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";
import { useTheme } from "@/components/ThemeProvider";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { useVisualViewportHeight } from "@/lib/use-keyboard-offset";

export type FeedbackSource = "menu" | "summary_screen";

interface FeedbackDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  source: FeedbackSource;
  tableId?: string | null;
  onSubmitted?: () => void;
}

const MAX_COMMENT_LENGTH = 500;
const WARNING_THRESHOLD = 450;

export function FeedbackDrawer({
  open,
  onOpenChange,
  source,
  tableId,
  onSubmitted,
}: FeedbackDrawerProps) {
  const { locale, t } = useLocale();
  const { theme } = useTheme();
  const { viewportHeight } = useVisualViewportHeight(false);

  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [website, setWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      if (submitted) {
        setRating(null);
        setComment("");
        setWebsite("");
        setSubmitted(false);
        setErrorMsg(null);
      }
    }
    onOpenChange(nextOpen);
  };

  const placeholder =
    rating === null
      ? t.feedback.placeholderDefault
      : rating <= 3
        ? t.feedback.placeholderLow
        : t.feedback.placeholderHigh;

  const isNearLimit = comment.length >= WARNING_THRESHOLD;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rating === null || submitting) return;

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating,
          comment,
          source,
          locale,
          theme,
          tableId: tableId ?? null,
          website,
        }),
      });

      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        errorKey?: string;
        error?: string;
      } | null;

      if (!res.ok) {
        if (res.status === 429 || data?.errorKey === "rateLimited") {
          setErrorMsg(t.feedback.rateLimitedError);
        } else {
          setErrorMsg(t.feedback.genericError);
        }
        return;
      }

      setSubmitted(true);
      onSubmitted?.();

      closeTimerRef.current = window.setTimeout(() => {
        handleOpenChange(false);
      }, 1500);
    } catch {
      setErrorMsg(t.feedback.genericError);
    } finally {
      setSubmitting(false);
    }
  };

  const drawerMaxHeightStyle =
    open && viewportHeight
      ? { maxHeight: `${Math.max(280, viewportHeight - 16)}px` }
      : undefined;

  return (
    <Drawer open={open} onOpenChange={handleOpenChange}>
      <DrawerContent
        style={drawerMaxHeightStyle}
        className="max-h-[100dvh] bg-white/95 dark:bg-[#110c0b] backdrop-blur-md"
      >
        <DrawerHeader className="shrink-0 text-left">
          <DrawerTitle className="text-[18px] font-extrabold tracking-[-0.02em] text-[#18181B] dark:text-[#E4DFDB]">
            {t.feedback.drawerTitle}
          </DrawerTitle>
          <DrawerDescription className="text-[13px] text-[#71717A] dark:text-[#E4DFDB]/60">
            {t.feedback.drawerSubtitle}
          </DrawerDescription>
        </DrawerHeader>

        <div
          data-vaul-no-drag=""
          className="flex-1 overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        >
          {submitted ? (
            <div className="flex flex-col items-center justify-center gap-2.5 py-8 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#16A34A]/15 text-[#16A34A]">
                <Check className="h-6 w-6 stroke-[2.75]" aria-hidden="true" />
              </span>
              <p className="text-[16px] font-bold text-[#18181B] dark:text-[#E4DFDB]">
                {t.feedback.thankYouTitle}
              </p>
              <p className="text-[13px] text-[#71717A] dark:text-[#E4DFDB]/65">
                {t.feedback.thankYouSubtitle}
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              {/* Off-screen honeypot field */}
              <input
                type="text"
                name="website"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="pointer-events-none fixed -left-[9999px] -top-[9999px] h-0 w-0 opacity-0"
              />

              {/* Star Rating */}
              <div
                role="radiogroup"
                aria-label={t.feedback.ratingGroupAria}
                className="flex items-center justify-between gap-1 rounded-2xl bg-[#FAF9F6] dark:bg-[#18181F] px-3 py-2 border border-[#EBE8E2] dark:border-white/[0.08]"
              >
                {[1, 2, 3, 4, 5].map((star) => {
                  const active = rating !== null && star <= rating;
                  const selected = rating === star;
                  return (
                    <button
                      key={star}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={t.feedback.starAria(star)}
                      onClick={() => {
                        setRating(star);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      className="flex min-h-[44px] min-w-[44px] flex-1 items-center justify-center rounded-xl active:scale-95 transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F04E23]"
                    >
                      <Star
                        className={`h-7 w-7 transition-colors duration-150 ${
                          active
                            ? "fill-[#F04E23] text-[#F04E23]"
                            : "fill-transparent text-[#C7C2B8] dark:text-white/25"
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>

              {/* Optional Comment */}
              <div className="flex flex-col gap-1.5">
                <textarea
                  value={comment}
                  onChange={(e) => {
                    setComment(e.target.value.slice(0, MAX_COMMENT_LENGTH));
                    if (errorMsg) setErrorMsg(null);
                  }}
                  maxLength={MAX_COMMENT_LENGTH}
                  rows={3}
                  placeholder={placeholder}
                  aria-label={placeholder}
                  className="w-full resize-none rounded-2xl bg-[#FAF9F6] dark:bg-[#18181F] px-3.5 py-3 text-[15px] leading-[1.45] text-[#18181B] dark:text-[#E4DFDB] placeholder:text-[#71717A] dark:placeholder:text-[#A1A1AA] border border-[#EBE8E2] dark:border-white/[0.08] focus:border-[#F04E23] focus:outline-none focus:ring-2 focus:ring-[#F04E23]/25"
                />
                <div className="flex items-center justify-end px-1">
                  <span
                    className={`text-[11.5px] tabular-nums ${
                      isNearLimit
                        ? "font-bold text-[#D92D20] dark:text-[#F04E23]"
                        : "font-medium text-[#71717A] dark:text-[#A1A1AA]"
                    }`}
                  >
                    {t.feedback.charCounter(comment.length, MAX_COMMENT_LENGTH)}
                  </span>
                </div>
              </div>

              {errorMsg && (
                <p
                  role="alert"
                  className="rounded-xl bg-[#FEF2F2] dark:bg-[#EF4444]/12 px-3.5 py-2.5 text-[13px] font-medium text-[#D92D20] dark:text-[#FCA5A5] border border-[#D92D20]/15 dark:border-[#EF4444]/20"
                >
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={rating === null || submitting}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#111111] dark:bg-[#F04E23] px-5 text-[14px] font-bold text-white disabled:opacity-45 active:scale-[0.98] transition-all duration-150"
              >
                {submitting ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    <span>{t.feedback.submittingBtn}</span>
                  </>
                ) : (
                  <span>{t.feedback.submitBtn}</span>
                )}
              </button>
            </form>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
