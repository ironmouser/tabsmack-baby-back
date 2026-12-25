"use client";

import { useState, type FormEvent } from "react";
import { Loader2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { useLocale } from "@/components/LocaleProvider";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";

export interface PaymentHandlesValue {
  venmoHandle: string | null;
  cashappHandle: string | null;
  zelleContact: string | null;
}

interface PaymentHandlesDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialHandles: PaymentHandlesValue;
  onSaved?: (handles: PaymentHandlesValue) => void;
  showMissingHandlesCallout?: boolean;
  onSkip?: () => void;
}

export function PaymentHandlesDrawer({
  open,
  onOpenChange,
  initialHandles,
  onSaved,
  showMissingHandlesCallout = false,
  onSkip,
}: PaymentHandlesDrawerProps) {
  const [venmo, setVenmo] = useState(initialHandles.venmoHandle ?? "");
  const [cashapp, setCashapp] = useState(initialHandles.cashappHandle ?? "");
  const [zelle, setZelle] = useState(initialHandles.zelleContact ?? "");
  const [saving, setSaving] = useState(false);
  const { t } = useLocale();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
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
      const saved: PaymentHandlesValue = await res.json();
      toast.success(t.handles.savedToast);
      onSaved?.(saved);
      onOpenChange(false);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t.handles.saveFailedToast
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <DrawerHeader className="shrink-0">
          <DrawerTitle className="flex items-center justify-center gap-2 text-base font-extrabold tracking-tight text-[#18181B] dark:text-white">
            <Wallet className="h-4 w-4 text-[#F04E23]" />
            {t.handles.drawerTitle}
          </DrawerTitle>
          <DrawerDescription className="text-[13px] text-[#71717A] dark:text-[#A1A1AA]">
            {t.handles.drawerDesc}
          </DrawerDescription>
        </DrawerHeader>

        <form
          onSubmit={handleSubmit}
          data-vaul-no-drag=""
          className="min-h-0 flex-1 flex flex-col gap-3 overflow-y-auto overscroll-contain px-4 pb-6"
        >
          {showMissingHandlesCallout && (
            <div className="rounded-xl bg-[#f0ece920] px-3.5 py-2.5 text-[12.5px] leading-relaxed font-medium text-[#18181B] dark:text-white ring-1 ring-[oklab(0.53_0.07_0.04/0.29)]">
              {t.handles.missingHandlesCallout}
            </div>
          )}
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#71717A] dark:text-[#A1A1AA]">
              {t.handles.venmoLabel}
            </span>
            <input
              type="text"
              maxLength={120}
              placeholder="@username"
              value={venmo}
              onChange={(e) => setVenmo(e.target.value)}
              className="min-h-[44px] rounded-xl bg-[#FAF9F6] dark:bg-[#18181F] px-3.5 text-base text-[#18181B] dark:text-white ring-1 ring-black/[0.08] dark:ring-white/[0.1] placeholder:text-[#71717A] focus:ring-2 focus:ring-[#F04E23] focus:outline-none sm:text-sm"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#71717A] dark:text-[#A1A1AA]">
              {t.handles.cashappLabel}
            </span>
            <input
              type="text"
              maxLength={120}
              placeholder="$cashtag"
              value={cashapp}
              onChange={(e) => setCashapp(e.target.value)}
              className="min-h-[44px] rounded-xl bg-[#FAF9F6] dark:bg-[#18181F] px-3.5 text-base text-[#18181B] dark:text-white ring-1 ring-black/[0.08] dark:ring-white/[0.1] placeholder:text-[#71717A] focus:ring-2 focus:ring-[#F04E23] focus:outline-none sm:text-sm"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#71717A] dark:text-[#A1A1AA]">
              {t.handles.zelleLabel}
            </span>
            <input
              type="text"
              maxLength={80}
              placeholder={t.handles.zellePlaceholder}
              value={zelle}
              onChange={(e) => setZelle(e.target.value)}
              className="min-h-[44px] rounded-xl bg-[#FAF9F6] dark:bg-[#18181F] px-3.5 text-base text-[#18181B] dark:text-white ring-1 ring-black/[0.08] dark:ring-white/[0.1] placeholder:text-[#71717A] focus:ring-2 focus:ring-[#F04E23] focus:outline-none sm:text-sm"
            />
          </label>

          <button
            type="submit"
            disabled={saving}
            className="mt-1 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#F04E23] text-sm font-bold text-white shadow-sm disabled:opacity-60 active:scale-[0.98] transition-transform duration-150"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{saving ? t.common.saving : t.handles.saveBtn}</span>
          </button>

          {onSkip && (
            <button
              type="button"
              disabled={saving}
              onClick={onSkip}
              className="flex min-h-[42px] w-full items-center justify-center rounded-xl text-[13px] font-semibold text-[#71717A] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white disabled:opacity-50 transition-colors"
            >
              {t.handles.skipForNowBtn}
            </button>
          )}
        </form>
      </DrawerContent>
    </Drawer>
  );
}
