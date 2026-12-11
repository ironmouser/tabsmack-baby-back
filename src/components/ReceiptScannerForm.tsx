"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { Camera, Loader2, Receipt } from "lucide-react";
import type { SplitMode } from "@/lib/split-math";

const SMACK_LEVELS = [
  { level: 1, label: "Mild" },
  { level: 2, label: "Spicy" },
  { level: 3, label: "Ruthless" },
  { level: 4, label: "Unhinged" },
] as const;

const TIP_OPTIONS = [15, 18, 20, 25] as const;

export function ReceiptScannerForm() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [ownerName, setOwnerName] = useState("");
  const [tipPercent, setTipPercent] = useState<number>(20);
  const [splitMode, setSplitMode] = useState<SplitMode>("itemized");
  const [smackLevel, setSmackLevel] = useState<number>(2);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setIsScanning(true);

    try {
      const formData = new FormData();
      formData.append("image", file);
      formData.append("tipPercent", String(tipPercent));
      formData.append("smackLevel", String(smackLevel));
      formData.append("splitMode", splitMode);
      if (ownerName.trim()) {
        formData.append("ownerName", ownerName.trim());
      }

      const res = await fetch("/api/receipts/scan", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Could not scan receipt");
      }

      router.push(`/s/${data.slug}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to scan receipt. Try again."
      );
      setIsScanning(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  return (
    <section className="rounded-2xl border border-[#E5E2D9] bg-[#FFFFFF] p-5 shadow-xs">
      <div className="flex items-center justify-between border-b border-dashed border-[#E5E2D9] pb-3">
        <div className="flex items-center gap-2">
          <Receipt className="h-4 w-4 text-[#6B6860]" aria-hidden="true" />
          <span className="font-mono text-xs uppercase tracking-wider text-[#6B6860]">
            NEW RECEIPT // HOST SETUP
          </span>
        </div>
        <span className="font-mono text-xs tabular-nums text-[#6B6860]">
          {tipPercent}% TIP
        </span>
      </div>

      <div className="mt-4 flex flex-col gap-4">
        {/* Host Name */}
        <div>
          <label
            htmlFor="owner-name"
            className="block font-mono text-xs uppercase tracking-wider text-[#6B6860]"
          >
            Your First Name
          </label>
          <input
            id="owner-name"
            type="text"
            maxLength={40}
            placeholder="Host"
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
            disabled={isScanning}
            className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#E5E2D9] bg-[#F7F6F2] px-3.5 text-base text-[#141416] placeholder:text-[#6B6860]/60 focus:border-[#FF4D2E] focus:outline-none"
          />
        </div>

        {/* Split Mode */}
        <div>
          <span className="block font-mono text-xs uppercase tracking-wider text-[#6B6860]">
            Split Mode
          </span>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {(["itemized", "even"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                disabled={isScanning}
                onClick={() => setSplitMode(mode)}
                className={`min-h-[44px] rounded-xl border px-3 text-sm font-semibold transition ${
                  splitMode === mode
                    ? "border-[#141416] bg-[#141416] text-[#F7F6F2]"
                    : "border-[#E5E2D9] bg-[#F7F6F2] text-[#141416]"
                }`}
              >
                {mode === "itemized" ? "Itemized Claim" : "Even Split"}
              </button>
            ))}
          </div>
        </div>

        {/* Tip Percentage */}
        <div>
          <span className="block font-mono text-xs uppercase tracking-wider text-[#6B6860]">
            Tip Percentage
          </span>
          <div className="mt-1.5 grid grid-cols-4 gap-2">
            {TIP_OPTIONS.map((tip) => (
              <button
                key={tip}
                type="button"
                disabled={isScanning}
                onClick={() => setTipPercent(tip)}
                className={`min-h-[44px] rounded-xl border font-mono text-sm font-semibold tabular-nums transition ${
                  tipPercent === tip
                    ? "border-[#141416] bg-[#141416] text-[#F7F6F2]"
                    : "border-[#E5E2D9] bg-[#F7F6F2] text-[#141416]"
                }`}
              >
                {tip}%
              </button>
            ))}
          </div>
        </div>

        {/* 4-Level Smack Slider */}
        <div>
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs uppercase tracking-wider text-[#6B6860]">
              Smack Slider
            </span>
            <span className="font-mono text-xs font-semibold text-[#FF4D2E]">
              LVL {smackLevel} {"//"}{" "}
              {SMACK_LEVELS.find((s) => s.level === smackLevel)?.label.toUpperCase()}
            </span>
          </div>
          <div className="mt-1.5 grid grid-cols-4 gap-1.5">
            {SMACK_LEVELS.map((item) => (
              <button
                key={item.level}
                type="button"
                disabled={isScanning}
                onClick={() => setSmackLevel(item.level)}
                className={`min-h-[44px] rounded-xl border px-1.5 text-xs font-semibold transition ${
                  smackLevel === item.level
                    ? "border-[#FF4D2E] bg-[#FF4D2E] text-white"
                    : "border-[#E5E2D9] bg-[#F7F6F2] text-[#141416]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-[#FF4D2E]/30 bg-[#FF4D2E]/10 px-3.5 py-2.5 text-sm font-medium text-[#FF4D2E]"
          >
            {error}
          </p>
        )}

        {/* Camera / Upload CTA */}
        <label
          htmlFor="receipt-upload"
          className={`flex min-h-[52px] cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-[#FF4D2E] px-4 py-3 text-base font-semibold text-white transition active:scale-[0.99] ${
            isScanning ? "pointer-events-none opacity-80" : ""
          }`}
        >
          {isScanning ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              <span>Scanning receipt &amp; writing roast...</span>
            </>
          ) : (
            <>
              <Camera className="h-5 w-5" aria-hidden="true" />
              <span>Snap Receipt to Start</span>
            </>
          )}
          <input
            ref={fileInputRef}
            id="receipt-upload"
            type="file"
            accept="image/*"
            capture="environment"
            disabled={isScanning}
            onChange={handleFileChange}
            className="sr-only"
          />
        </label>

        <p className="text-center text-xs text-[#6B6860]">
          Zero login for diners. Works over native SMS &amp; QR code.
        </p>
      </div>
    </section>
  );
}
