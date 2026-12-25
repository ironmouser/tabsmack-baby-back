"use client";

import { useState, type FormEvent } from "react";
import { Loader2, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { useLocale } from "@/components/LocaleProvider";

interface MissingHandlesToastProps {
  toastId: string | number;
  onSaved: () => Promise<void>;
  onResume: () => void | Promise<void>;
}

export function MissingHandlesToast({
  toastId,
  onSaved,
  onResume,
}: MissingHandlesToastProps) {
  const [venmo, setVenmo] = useState("");
  const [cashapp, setCashapp] = useState("");
  const [zelle, setZelle] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { t } = useLocale();

  const hasInput = Boolean(venmo.trim() || cashapp.trim() || zelle.trim());

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!hasInput) {
      toast.dismiss(toastId);
      await onResume();
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/account/payment-handles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          venmoHandle: venmo.trim() || null,
          cashappHandle: cashapp.trim() || null,
          zelleContact: zelle.trim() || null,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || t.handles.saveFailedToast);
      }
      await onSaved();
      toast.dismiss(toastId);
      toast.success(t.handles.handlesSavedShort);
      await onResume();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.handles.saveFailedToast);
    } finally {
      setSaving(false);
    }
  }

  async function handleSkip() {
    toast.dismiss(toastId);
    await onResume();
  }

  return (
    <div className="w-[min(calc(100vw-2rem),26rem)] rounded-2xl bg-[#FFFFFF] p-4 font-sans text-[#18181B] shadow-xl ring-1 ring-black/10">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <Wallet
            className="mt-0.5 h-4 w-4 shrink-0 text-[#F04E23]"
            aria-hidden="true"
          />
          <p className="text-[13px] font-semibold leading-snug text-[#18181B]">
            {t.handles.missingPrompt}
          </p>
        </div>
        <button
          type="button"
          onClick={() => toast.dismiss(toastId)}
          aria-label={t.handles.dismissAria}
          className="rounded-lg p-1 text-[#71717A] hover:text-[#18181B]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            maxLength={120}
            placeholder="Venmo @username"
            value={venmo}
            onChange={(e) => setVenmo(e.target.value)}
            className="min-h-[40px] rounded-xl bg-[#FAF9F6] px-3 text-[13px] text-[#18181B] ring-1 ring-black/[0.08] placeholder:text-[#71717A] focus:ring-2 focus:ring-[#F04E23] focus:outline-none"
          />
          <input
            type="text"
            maxLength={120}
            placeholder="Cash App $tag"
            value={cashapp}
            onChange={(e) => setCashapp(e.target.value)}
            className="min-h-[40px] rounded-xl bg-[#FAF9F6] px-3 text-[13px] text-[#18181B] ring-1 ring-black/[0.08] placeholder:text-[#71717A] focus:ring-2 focus:ring-[#F04E23] focus:outline-none"
          />
        </div>
        <input
          type="text"
          maxLength={80}
          placeholder={t.handles.zelleLabel}
          value={zelle}
          onChange={(e) => setZelle(e.target.value)}
          className="min-h-[40px] rounded-xl bg-[#FAF9F6] px-3 text-[13px] text-[#18181B] ring-1 ring-black/[0.08] placeholder:text-[#71717A] focus:ring-2 focus:ring-[#F04E23] focus:outline-none"
        />

        {error && (
          <p className="text-[12px] font-medium text-[#F04E23]">{error}</p>
        )}

        <div className="mt-1 flex items-center gap-2">
          <button
            type="submit"
            disabled={saving}
            className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#F04E23] px-3 text-[13px] font-bold text-white shadow-xs disabled:opacity-60 active:scale-[0.98] transition-transform"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>
              {saving
                ? t.common.saving
                : hasInput
                  ? t.handles.saveAndSend
                  : t.handles.sendAnyway}
            </span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSkip}
            className="min-h-[40px] rounded-xl bg-[#FAF9F6] px-3 text-[13px] font-semibold text-[#71717A] ring-1 ring-black/[0.08] active:scale-[0.98] transition-transform"
          >
            {t.common.skip}
          </button>
        </div>
      </form>
    </div>
  );
}
