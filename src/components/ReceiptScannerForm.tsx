"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { Camera, Check, Loader2, Plus, Receipt } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { Slider } from "@/components/ui/slider";
import { Separator } from "@/components/ui/separator";
import type { SplitMode } from "@/lib/split-math";

const SMACK_LEVELS = [
  {
    level: 1,
    label: "Mild",
    vibe: "Playful table banter — safe for work lunches & first dates.",
  },
  {
    level: 2,
    label: "Spicy",
    vibe: "Sharp group-chat energy — calls out $22 cocktails & cash dodgers.",
  },
  {
    level: 3,
    label: "Ruthless",
    vibe: "Zero mercy — roasts every truffle fry and side-salad freeloader.",
  },
  {
    level: 4,
    label: "Unhinged",
    vibe: "Full comedy-club heckle — close friends only, no survivors.",
  },
] as const;

const TIP_OPTIONS = [15, 18, 20, 25] as const;

const DEFAULT_CREW = [
  { id: "alex", name: "Alex", initials: "AL" },
  { id: "devon", name: "Devon", initials: "DE" },
  { id: "marcus", name: "Marcus", initials: "MA" },
  { id: "priya", name: "Priya", initials: "PR" },
] as const;

export function ReceiptScannerForm() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [ownerName, setOwnerName] = useState("");
  const [tipPercent, setTipPercent] = useState<number>(20);
  const [splitMode, setSplitMode] = useState<SplitMode>("itemized");
  const [smackLevel, setSmackLevel] = useState<number>(2);
  const [selectedCrew, setSelectedCrew] = useState<string[]>([]);
  const [customCrew, setCustomCrew] = useState<
    Array<{ id: string; name: string; initials: string }>
  >([]);
  const [newFriendName, setNewFriendName] = useState("");
  const [showAddFriend, setShowAddFriend] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const allCrew = [...DEFAULT_CREW, ...customCrew];
  const activeSmack =
    SMACK_LEVELS.find((s) => s.level === smackLevel) ?? SMACK_LEVELS[1];

  function toggleCrewMember(name: string) {
    setSelectedCrew((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  }

  function handleAddCustomFriend(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newFriendName.trim();
    if (!trimmed) return;
    const initials = trimmed.slice(0, 2).toUpperCase();
    const id = `custom-${Date.now()}`;
    setCustomCrew((prev) => [...prev, { id, name: trimmed, initials }]);
    setSelectedCrew((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
    setNewFriendName("");
    setShowAddFriend(false);
  }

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

      if (selectedCrew.length > 0) {
        await Promise.allSettled(
          selectedCrew.map((firstName) =>
            fetch(`/api/receipts/${data.slug}/diners`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ firstName }),
            })
          )
        );
      }

      toast.success("Receipt scanned! Opening live table...");
      router.push(`/s/${data.slug}`);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to scan receipt. Try again.";
      setError(message);
      toast.error(message);
      setIsScanning(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  return (
    <>
      <section className="rounded-2xl bg-[#FFFFFF] p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06]">
        <div className="flex items-center justify-between pb-3">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-neutral-500" aria-hidden="true" />
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500">
              NEW RECEIPT // HOST SETUP
            </span>
          </div>
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] tabular-nums text-neutral-500">
            {tipPercent}% TIP
          </span>
        </div>

        <Separator className="bg-black/[0.06]" />

        <div className="mt-4 flex flex-col gap-5">
          {/* Host Name */}
          <div>
            <label
              htmlFor="owner-name"
              className="block font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500"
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
              className="mt-1.5 min-h-[44px] w-full rounded-xl bg-[#F7F6F2] px-3.5 text-base font-medium text-neutral-950 ring-1 ring-black/[0.08] placeholder:text-neutral-400 focus:ring-2 focus:ring-[#FF4D2E] focus:outline-none"
            />
          </div>

          {/* Animated Segmented Control: Itemized vs Split Evenly */}
          <div>
            <span className="block font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500">
              Split Mode
            </span>
            <div className="mt-1.5 grid grid-cols-2 rounded-xl bg-[#F7F6F2] p-1 ring-1 ring-black/[0.06]">
              {(
                [
                  { id: "itemized", label: "Itemized" },
                  { id: "even", label: "Split Evenly" },
                ] as const
              ).map((option) => {
                const isActive = splitMode === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    disabled={isScanning}
                    onClick={() => setSplitMode(option.id)}
                    className="relative z-10 flex min-h-[44px] items-center justify-center rounded-lg px-3 text-sm font-semibold transition-colors duration-150 active:scale-[0.98]"
                  >
                    {isActive && (
                      <motion.span
                        layoutId="split-mode-pill"
                        transition={{
                          type: "spring",
                          stiffness: 420,
                          damping: 32,
                        }}
                        className="absolute inset-0 -z-10 rounded-lg bg-[#141416] shadow-sm"
                      />
                    )}
                    <span
                      className={
                        isActive ? "text-[#F7F6F2]" : "text-neutral-700"
                      }
                    >
                      {option.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Friend Presence Avatars */}
          <div>
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500">
                Who&apos;s at the table?
              </span>
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-400">
                {selectedCrew.length > 0
                  ? `${selectedCrew.length} tagged`
                  : "Optional"}
              </span>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2.5">
              {allCrew.map((friend) => {
                const isSelected = selectedCrew.includes(friend.name);
                return (
                  <motion.button
                    key={friend.id}
                    type="button"
                    disabled={isScanning}
                    onClick={() => toggleCrewMember(friend.name)}
                    whileTap={{ scale: 0.94 }}
                    className="group flex min-h-[44px] flex-col items-center gap-1 focus:outline-none"
                  >
                    <motion.div
                      animate={{
                        scale: isSelected ? 1.05 : 1,
                      }}
                      transition={{
                        type: "spring",
                        stiffness: 500,
                        damping: 26,
                      }}
                      className={`relative flex h-11 w-11 items-center justify-center rounded-full text-xs font-bold tracking-tight transition-colors ${
                        isSelected
                          ? "bg-[#141416] text-[#F7F6F2] ring-2 ring-[#FF4D2E] ring-offset-2 ring-offset-white"
                          : "bg-[#F7F6F2] text-neutral-700 ring-1 ring-black/[0.08]"
                      }`}
                    >
                      {friend.initials}
                      <AnimatePresence>
                        {isSelected && (
                          <motion.span
                            initial={{ scale: 0, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0, opacity: 0 }}
                            transition={{
                              type: "spring",
                              stiffness: 550,
                              damping: 24,
                            }}
                            className="absolute -right-0.5 -bottom-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#16A34A] text-white ring-2 ring-white"
                          >
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </motion.div>
                    <span
                      className={`text-[11px] font-medium ${
                        isSelected ? "text-neutral-950" : "text-neutral-500"
                      }`}
                    >
                      {friend.name}
                    </span>
                  </motion.button>
                );
              })}

              <button
                type="button"
                disabled={isScanning}
                onClick={() => setShowAddFriend((v) => !v)}
                className="flex min-h-[44px] flex-col items-center gap-1 active:scale-[0.98] transition-transform duration-150"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#F7F6F2] text-neutral-600 ring-1 ring-dashed ring-black/20">
                  <Plus className="h-4 w-4" />
                </span>
                <span className="text-[11px] font-medium text-neutral-500">
                  Add
                </span>
              </button>
            </div>

            <AnimatePresence>
              {showAddFriend && (
                <motion.form
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  onSubmit={handleAddCustomFriend}
                  className="mt-2.5 flex gap-2 overflow-hidden"
                >
                  <input
                    type="text"
                    maxLength={24}
                    placeholder="Friend's first name..."
                    value={newFriendName}
                    onChange={(e) => setNewFriendName(e.target.value)}
                    className="min-h-[44px] flex-1 rounded-xl bg-[#F7F6F2] px-3 text-sm text-neutral-950 ring-1 ring-black/[0.08] placeholder:text-neutral-400 focus:ring-2 focus:ring-[#FF4D2E] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] rounded-xl bg-[#141416] px-4 text-xs font-semibold text-[#F7F6F2] active:scale-[0.98] transition-transform duration-150"
                  >
                    Tag
                  </button>
                </motion.form>
              )}
            </AnimatePresence>
          </div>

          {/* Tip Percentage */}
          <div>
            <span className="block font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500">
              Tip Percentage
            </span>
            <div className="mt-1.5 grid grid-cols-4 gap-2">
              {TIP_OPTIONS.map((tip) => (
                <button
                  key={tip}
                  type="button"
                  disabled={isScanning}
                  onClick={() => setTipPercent(tip)}
                  className={`min-h-[44px] rounded-xl font-mono text-sm font-semibold tabular-nums transition-all duration-150 active:scale-[0.98] ${
                    tipPercent === tip
                      ? "bg-[#141416] text-[#F7F6F2] shadow-sm ring-1 ring-[#141416]"
                      : "bg-[#F7F6F2] text-neutral-800 ring-1 ring-black/[0.06]"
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
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500">
                Smack Slider
              </span>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#FF4D2E]">
                LVL {smackLevel} {"//"} {activeSmack.label}
              </span>
            </div>

            <div className="mt-3 px-1">
              <Slider
                min={1}
                max={4}
                step={1}
                disabled={isScanning}
                value={[smackLevel]}
                onValueChange={(val) => {
                  const next = Array.isArray(val) ? val[0] : val;
                  if (typeof next === "number") setSmackLevel(next);
                }}
                aria-label="Smack Slider level"
                className="[&_[data-slot=slider-track]]:h-2 [&_[data-slot=slider-track]]:bg-[#F7F6F2] [&_[data-slot=slider-track]]:ring-1 [&_[data-slot=slider-track]]:ring-black/[0.08] [&_[data-slot=slider-range]]:bg-[#FF4D2E] [&_[data-slot=slider-thumb]]:size-5 [&_[data-slot=slider-thumb]]:border-2 [&_[data-slot=slider-thumb]]:border-[#FF4D2E] [&_[data-slot=slider-thumb]]:bg-white [&_[data-slot=slider-thumb]]:shadow-md"
              />
            </div>

            {/* Clear Snap Stops */}
            <div className="mt-2.5 grid grid-cols-4 gap-1">
              {SMACK_LEVELS.map((item) => {
                const isSelected = smackLevel === item.level;
                return (
                  <button
                    key={item.level}
                    type="button"
                    disabled={isScanning}
                    onClick={() => setSmackLevel(item.level)}
                    className={`min-h-[44px] rounded-xl px-1 text-xs font-semibold transition-all duration-150 active:scale-[0.98] ${
                      isSelected
                        ? "bg-[#FF4D2E]/10 text-[#FF4D2E] ring-1 ring-[#FF4D2E]/30"
                        : "text-neutral-500 hover:bg-[#F7F6F2]"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {/* Animated Vibe Subtitle */}
            <div className="mt-1.5 min-h-[20px] overflow-hidden">
              <AnimatePresence mode="wait">
                <motion.p
                  key={activeSmack.level}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                  className="text-xs font-medium text-neutral-600"
                >
                  {activeSmack.vibe}
                </motion.p>
              </AnimatePresence>
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-[#FF4D2E]/10 px-3.5 py-2.5 text-sm font-medium text-[#FF4D2E] ring-1 ring-[#FF4D2E]/25"
            >
              {error}
            </p>
          )}

          {/* Primary Launch Split CTA */}
          <label
            htmlFor="receipt-upload"
            className={`flex min-h-[54px] cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-[#FF4D2E] px-5 py-3.5 text-base font-bold tracking-tight text-white shadow-[0_6px_20px_rgba(255,77,46,0.32)] transition-transform duration-150 active:scale-[0.98] ${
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
                <span>Launch Split</span>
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

          <p className="text-center text-xs text-neutral-500">
            Zero login for diners. Works over native SMS &amp; QR code.
          </p>
        </div>
      </section>

      {/* Sticky 320x50 Bottom Ad Container */}
      <aside
        aria-label="Sponsored dining offer"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-black/[0.06] bg-[#F7F6F2]/95 px-4 py-2 backdrop-blur-md"
      >
        <div className="mx-auto flex h-[50px] w-full max-w-[320px] items-center justify-between rounded-xl bg-white px-3 shadow-xs ring-1 ring-black/[0.06]">
          <div className="flex flex-col">
            <span className="font-mono text-[9px] font-medium uppercase tracking-[0.14em] text-neutral-400">
              SPONSORED
            </span>
            <span className="text-xs font-semibold text-neutral-800">
              4x points on dining tabs tonight
            </span>
          </div>
          <span className="rounded-lg bg-[#F7F6F2] px-2.5 py-1 text-[11px] font-semibold text-neutral-700 ring-1 ring-black/[0.06]">
            View
          </span>
        </div>
      </aside>
    </>
  );
}
