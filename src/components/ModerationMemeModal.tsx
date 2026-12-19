"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

interface ModerationMemeModalProps {
  open: boolean;
  memeUrl: string | null;
  message: string;
  tryAgainLabel: string;
  onTryAgain: () => void;
  onClose: () => void;
}

export function ModerationMemeModal({
  open,
  memeUrl,
  message,
  tryAgainLabel,
  onTryAgain,
  onClose,
}: ModerationMemeModalProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!mounted || !open || !memeUrl) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="pointer-events-auto fixed inset-0 z-[9999] flex items-center justify-center bg-black/65 px-4 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[340px] overflow-hidden rounded-[24px] border border-[#EBE8E2] dark:border-white/15 bg-white/95 dark:bg-[#18181B]/95 p-4 shadow-2xl backdrop-blur-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md transition-transform active:scale-95"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="overflow-hidden rounded-2xl border border-[#EBE8E2] dark:border-white/10 bg-[#111111]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={memeUrl}
            alt={message}
            className="h-auto max-h-[300px] w-full object-cover"
          />
        </div>

        <p className="mt-3 text-center text-[14px] font-semibold text-[#18181B] dark:text-[#FAF9F6]">
          {message}
        </p>

        <button
          type="button"
          onClick={onTryAgain}
          className="mt-3.5 flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#F04E23] px-4 text-[14px] font-bold text-white transition-transform hover:bg-[#E5392A] active:scale-[0.98]"
        >
          {tryAgainLabel}
        </button>
      </div>
    </div>,
    document.body
  );
}
