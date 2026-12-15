"use client";

import { useEffect, useId } from "react";
import { ShieldAlert } from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";

interface ExplicitModeConfirmModalProps {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * 18+ age and content confirmation gate required before enabling After Dark Mode.
 */
export function ExplicitModeConfirmModal({
  open,
  onConfirm,
  onCancel,
}: ExplicitModeConfirmModalProps) {
  const { t } = useLocale();
  const titleId = useId();
  const bodyId = useId();

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onCancel();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-[80] flex items-center justify-center bg-black/60 px-4 backdrop-blur-[2px]"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-white p-5 text-[#141416] shadow-2xl ring-1 ring-black/[0.08]"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FF4D2E]/12 text-[#FF4D2E]">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="rounded-full bg-[#141416] px-2 py-0.5 text-[11px] font-extrabold tracking-wider text-white">
            {t.explicitMode.badgeShort}
          </span>
        </div>

        <h3
          id={titleId}
          className="mt-3 text-[17px] font-extrabold tracking-tight text-[#141416]"
        >
          {t.explicitMode.modalTitle}
        </h3>
        <p
          id={bodyId}
          className="mt-1.5 text-[13px] leading-relaxed text-[#6B6860]"
        >
          {t.explicitMode.modalBody}
        </p>

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={onConfirm}
            className="flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[#FF4D2E] px-4 text-[13px] font-bold text-white shadow-sm active:scale-[0.98] transition-transform"
          >
            {t.explicitMode.confirmCta}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#F7F6F2] px-4 text-[13px] font-semibold text-[#6B6860] ring-1 ring-black/[0.08] active:scale-[0.98] transition-transform"
          >
            {t.explicitMode.cancelCta}
          </button>
        </div>
      </div>
    </div>
  );
}
