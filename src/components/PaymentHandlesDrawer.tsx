"use client";

import { useState, type FormEvent } from "react";
import { Loader2, Wallet } from "lucide-react";
import { toast } from "sonner";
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
}

export function PaymentHandlesDrawer({
  open,
  onOpenChange,
  initialHandles,
  onSaved,
}: PaymentHandlesDrawerProps) {
  const [venmo, setVenmo] = useState(initialHandles.venmoHandle ?? "");
  const [cashapp, setCashapp] = useState(initialHandles.cashappHandle ?? "");
  const [zelle, setZelle] = useState(initialHandles.zelleContact ?? "");
  const [saving, setSaving] = useState(false);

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
        throw new Error(err.error || "Could not save payout handles");
      }
      const saved: PaymentHandlesValue = await res.json();
      toast.success("Payout handles saved!");
      onSaved?.(saved);
      onOpenChange(false);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to save payout handles"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle className="flex items-center justify-center gap-2 text-base font-extrabold tracking-tight text-[#141416]">
            <Wallet className="h-4 w-4 text-[#FF4D2E]" />
            YOUR PAYOUT HANDLES
          </DrawerTitle>
          <DrawerDescription className="text-[13px] text-[#6B6860]">
            Diners tap Venmo, Cash App, or Zelle to pay you directly.
          </DrawerDescription>
        </DrawerHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3 px-4 pb-6">
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#6B6860]">
              Venmo Username
            </span>
            <input
              type="text"
              maxLength={40}
              placeholder="@username"
              value={venmo}
              onChange={(e) => setVenmo(e.target.value)}
              className="min-h-[44px] rounded-xl bg-[#F7F6F2] px-3.5 text-sm text-[#141416] ring-1 ring-black/[0.08] placeholder:text-[#9C988F] focus:ring-2 focus:ring-[#FF4D2E] focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#6B6860]">
              Cash App $Cashtag
            </span>
            <input
              type="text"
              maxLength={40}
              placeholder="$cashtag"
              value={cashapp}
              onChange={(e) => setCashapp(e.target.value)}
              className="min-h-[44px] rounded-xl bg-[#F7F6F2] px-3.5 text-sm text-[#141416] ring-1 ring-black/[0.08] placeholder:text-[#9C988F] focus:ring-2 focus:ring-[#FF4D2E] focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#6B6860]">
              Zelle Phone or Email
            </span>
            <input
              type="text"
              maxLength={80}
              placeholder="you@example.com or 555-123-4567"
              value={zelle}
              onChange={(e) => setZelle(e.target.value)}
              className="min-h-[44px] rounded-xl bg-[#F7F6F2] px-3.5 text-sm text-[#141416] ring-1 ring-black/[0.08] placeholder:text-[#9C988F] focus:ring-2 focus:ring-[#FF4D2E] focus:outline-none"
            />
          </label>

          <button
            type="submit"
            disabled={saving}
            className="mt-1 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF4D2E] text-sm font-bold text-white shadow-sm disabled:opacity-60 active:scale-[0.98] transition-transform duration-150"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{saving ? "Saving..." : "Save Payout Handles"}</span>
          </button>
        </form>
      </DrawerContent>
    </Drawer>
  );
}
