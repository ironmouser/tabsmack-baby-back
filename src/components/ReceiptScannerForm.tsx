"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Loader2, Plus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { Slider } from "@/components/ui/slider";
import type { SplitMode } from "@/lib/split-math";

const SMACK_LEVELS = [
  {
    level: 1,
    label: "Mild",
    vibe: "Playful table banter — safe for work lunches",
  },
  {
    level: 2,
    label: "Spicy",
    vibe: "Kevin Hart / Wanda Sykes energy",
  },
  {
    level: 3,
    label: "Ruthless",
    vibe: "Bill Burr / Nikki Glaser energy",
  },
  {
    level: 4,
    label: "Unhinged",
    vibe: "Zero mercy — close friends only",
  },
] as const;

const TIP_OPTIONS = [15, 18, 20, 25] as const;

const DEFAULT_GROUPS = ["Friday Crew", "Work Lunch", "Golf Guys"] as const;

const DEFAULT_CREW = [
  { id: "kurt", name: "Kurt", initials: "KC" },
  { id: "sarah", name: "Sarah", initials: "S" },
  { id: "devon", name: "Devon", initials: "D" },
  { id: "marcus", name: "Marcus", initials: "M" },
  { id: "julia", name: "Julia", initials: "J" },
  { id: "tom", name: "Tom", initials: "T" },
] as const;

export function ReceiptScannerForm() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [groups, setGroups] = useState<string[]>([...DEFAULT_GROUPS]);
  const [selectedGroup, setSelectedGroup] = useState<string>(DEFAULT_GROUPS[0]);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");

  const [ownerName, setOwnerName] = useState("Kurt");
  const [tipPercent, setTipPercent] = useState<number>(20);
  const [splitMode, setSplitMode] = useState<SplitMode>("itemized");
  const [smackLevel, setSmackLevel] = useState<number>(2);
  const [selectedCrew, setSelectedCrew] = useState<string[]>([
    "Kurt",
    "Sarah",
    "Devon",
    "Marcus",
    "Julia",
  ]);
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

  function handleAddGroup(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newGroupName.trim();
    if (!trimmed) return;
    if (!groups.includes(trimmed)) {
      setGroups((prev) => [...prev, trimmed]);
    }
    setSelectedGroup(trimmed);
    setNewGroupName("");
    setShowNewGroup(false);
  }

  function handleAddCustomFriend(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newFriendName.trim();
    if (!trimmed) return;
    const initials = trimmed.slice(0, 1).toUpperCase();
    const id = `custom-${Date.now()}`;
    setCustomCrew((prev) => [...prev, { id, name: trimmed, initials }]);
    setSelectedCrew((prev) =>
      prev.includes(trimmed) ? prev : [...prev, trimmed]
    );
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

      const extras = selectedCrew.filter(
        (name) => name.toLowerCase() !== ownerName.trim().toLowerCase()
      );
      if (extras.length > 0) {
        await Promise.allSettled(
          extras.map((firstName) =>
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
      <div className="flex flex-col gap-5">
        {/* SELECT GROUP */}
        <section>
          <span className="block font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500">
            SELECT GROUP
          </span>
          <div className="mt-2 flex flex-wrap gap-2">
            {groups.map((group) => {
              const isSelected = selectedGroup === group;
              return (
                <button
                  key={group}
                  type="button"
                  disabled={isScanning}
                  onClick={() => setSelectedGroup(group)}
                  className={`min-h-[40px] rounded-full px-4 text-[13px] font-semibold transition-all duration-150 active:scale-[0.98] ${
                    isSelected
                      ? "bg-[#FF4D2E] text-white shadow-xs"
                      : "bg-white text-neutral-800 ring-1 ring-black/[0.1]"
                  }`}
                >
                  {group}
                </button>
              );
            })}
            <button
              type="button"
              disabled={isScanning}
              onClick={() => setShowNewGroup((v) => !v)}
              className="flex min-h-[40px] items-center gap-1 rounded-full bg-white px-3.5 text-[13px] font-semibold text-neutral-800 ring-1 ring-black/[0.1] active:scale-[0.98] transition-transform duration-150"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New Group
            </button>
          </div>

          <AnimatePresence>
            {showNewGroup && (
              <motion.form
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                onSubmit={handleAddGroup}
                className="mt-2.5 flex gap-2 overflow-hidden"
              >
                <input
                  type="text"
                  maxLength={28}
                  placeholder="Group name (e.g. Supper Club)..."
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  className="min-h-[44px] flex-1 rounded-xl bg-white px-3 text-sm text-neutral-950 ring-1 ring-black/[0.1] placeholder:text-neutral-400 focus:ring-2 focus:ring-[#FF4D2E] focus:outline-none"
                />
                <button
                  type="submit"
                  className="min-h-[44px] rounded-xl bg-[#141416] px-4 text-xs font-semibold text-white active:scale-[0.98] transition-transform duration-150"
                >
                  Add
                </button>
              </motion.form>
            )}
          </AnimatePresence>
        </section>

        {/* WHO'S HERE TONIGHT? */}
        <section>
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500">
              WHO&apos;S HERE TONIGHT? ({selectedCrew.length} PRESENT)
            </span>
          </div>

          <div className="mt-2.5 flex items-start gap-3 overflow-x-auto pb-1">
            {allCrew.map((friend) => {
              const isSelected = selectedCrew.includes(friend.name);
              return (
                <motion.button
                  key={friend.id}
                  type="button"
                  disabled={isScanning}
                  onClick={() => toggleCrewMember(friend.name)}
                  whileTap={{ scale: 0.94 }}
                  className="flex min-h-[44px] shrink-0 flex-col items-center gap-1.5 focus:outline-none"
                >
                  <motion.div
                    animate={{ scale: isSelected ? 1 : 0.96 }}
                    transition={{
                      type: "spring",
                      stiffness: 500,
                      damping: 26,
                    }}
                    className={`relative flex h-12 w-12 items-center justify-center rounded-full text-sm font-bold tracking-tight transition-colors ${
                      isSelected
                        ? "bg-white text-[#141416] ring-2 ring-[#141416]"
                        : "bg-white/60 text-neutral-400 ring-1 ring-black/15"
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
                          className="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#141416] text-white ring-2 ring-[#F7F6F2]"
                        >
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </motion.div>
                  <span
                    className={`text-[11px] font-medium ${
                      isSelected ? "text-neutral-950" : "text-neutral-400"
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
              className="flex min-h-[44px] shrink-0 flex-col items-center gap-1.5 active:scale-[0.98] transition-transform duration-150"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/60 text-neutral-500 ring-1 ring-dashed ring-black/20">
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
                className="mt-2 flex gap-2 overflow-hidden"
              >
                <input
                  type="text"
                  maxLength={24}
                  placeholder="Friend's first name..."
                  value={newFriendName}
                  onChange={(e) => setNewFriendName(e.target.value)}
                  className="min-h-[44px] flex-1 rounded-xl bg-white px-3 text-sm text-neutral-950 ring-1 ring-black/[0.1] placeholder:text-neutral-400 focus:ring-2 focus:ring-[#FF4D2E] focus:outline-none"
                />
                <button
                  type="submit"
                  className="min-h-[44px] rounded-xl bg-[#141416] px-4 text-xs font-semibold text-white active:scale-[0.98] transition-transform duration-150"
                >
                  Tag
                </button>
              </motion.form>
            )}
          </AnimatePresence>
        </section>

        {/* HOST & TIP COMPACT ROW */}
        <section className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="owner-name"
              className="block font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500"
            >
              HOST NAME
            </label>
            <input
              id="owner-name"
              type="text"
              maxLength={40}
              placeholder="Host"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              disabled={isScanning}
              className="mt-1.5 min-h-[44px] w-full rounded-xl bg-white px-3 text-sm font-semibold text-neutral-950 ring-1 ring-black/[0.08] placeholder:text-neutral-400 focus:ring-2 focus:ring-[#FF4D2E] focus:outline-none"
            />
          </div>
          <div>
            <span className="block font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500">
              TIP ({tipPercent}%)
            </span>
            <div className="mt-1.5 grid grid-cols-4 gap-1">
              {TIP_OPTIONS.map((tip) => (
                <button
                  key={tip}
                  type="button"
                  disabled={isScanning}
                  onClick={() => setTipPercent(tip)}
                  className={`min-h-[44px] rounded-xl font-mono text-xs font-semibold tabular-nums transition-all duration-150 active:scale-[0.98] ${
                    tipPercent === tip
                      ? "bg-[#141416] text-white"
                      : "bg-white text-neutral-700 ring-1 ring-black/[0.08]"
                  }`}
                >
                  {tip}%
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* SPLIT MODE */}
        <section>
          <span className="block font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500">
            SPLIT MODE
          </span>
          <div className="mt-2 grid grid-cols-2 rounded-full bg-[#EAE8E1] p-1">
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
                  className="relative z-10 flex min-h-[40px] items-center justify-center rounded-full px-3 text-[13px] font-semibold transition-colors duration-150 active:scale-[0.98]"
                >
                  {isActive && (
                    <motion.span
                      layoutId="split-mode-pill"
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 32,
                      }}
                      className="absolute inset-0 -z-10 rounded-full bg-[#FF4D2E] shadow-xs"
                    />
                  )}
                  <span
                    className={isActive ? "text-white" : "text-neutral-700"}
                  >
                    {option.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* SMACK SLIDER */}
        <section>
          <span className="block font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500">
            SMACK SLIDER
          </span>

          <div className="mt-3 px-2">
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
              className="[&_[data-slot=slider-track]]:h-1.5 [&_[data-slot=slider-track]]:bg-[#E2DFD7] [&_[data-slot=slider-range]]:bg-[#FF4D2E] [&_[data-slot=slider-thumb]]:size-5 [&_[data-slot=slider-thumb]]:border-2 [&_[data-slot=slider-thumb]]:border-[#FF4D2E] [&_[data-slot=slider-thumb]]:bg-[#FF4D2E] [&_[data-slot=slider-thumb]]:ring-4 [&_[data-slot=slider-thumb]]:ring-[#FF4D2E]/20"
            />
          </div>

          <div className="mt-2 grid grid-cols-4 gap-1">
            {SMACK_LEVELS.map((item) => {
              const isSelected = smackLevel === item.level;
              return (
                <button
                  key={item.level}
                  type="button"
                  disabled={isScanning}
                  onClick={() => setSmackLevel(item.level)}
                  className={`min-h-[36px] text-center text-xs transition-colors active:scale-[0.98] ${
                    isSelected
                      ? "font-bold text-[#FF4D2E]"
                      : "font-medium text-neutral-500"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="mt-1 min-h-[24px] text-center">
            <AnimatePresence mode="wait">
              <motion.p
                key={activeSmack.level}
                initial={{ opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -3 }}
                transition={{ duration: 0.16 }}
                className="text-[11px] leading-snug text-neutral-500"
              >
                {activeSmack.vibe}
              </motion.p>
            </AnimatePresence>
          </div>
        </section>

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[#FF4D2E]/10 px-3.5 py-2.5 text-xs font-medium text-[#FF4D2E] ring-1 ring-[#FF4D2E]/25"
          >
            {error}
          </p>
        )}

        {/* Primary LAUNCH SPLIT CTA */}
        <label
          htmlFor="receipt-upload"
          className={`flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#FF4D2E] px-5 py-3 text-sm font-bold uppercase tracking-[0.08em] text-white shadow-[0_6px_20px_rgba(255,77,46,0.28)] transition-transform duration-150 active:scale-[0.98] ${
            isScanning ? "pointer-events-none opacity-80" : ""
          }`}
        >
          {isScanning ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Scanning Receipt...</span>
            </>
          ) : (
            <>
              <span>Launch Split</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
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
      </div>

      {/* Sticky 320x50 Bottom Ad Container */}
      <aside
        aria-label="Sponsored rideshare offer"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-black/[0.06] bg-[#F7F6F2]/95 px-4 py-2 backdrop-blur-md"
      >
        <div className="mx-auto flex h-[50px] w-full max-w-md items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EAE8E1] text-sm">
              🚕
            </span>
            <div className="min-w-0">
              <span className="block font-mono text-[9px] font-medium uppercase tracking-[0.12em] text-neutral-400">
                AD
              </span>
              <span className="block truncate text-xs font-medium text-neutral-800">
                Need a ride home? Get 20% off
              </span>
            </div>
          </div>
          <a
            href="#rideshare-ad"
            className="shrink-0 rounded-lg bg-white px-3 py-1.5 text-[11px] font-semibold text-neutral-900 ring-1 ring-black/[0.12] active:scale-[0.98] transition-transform duration-150"
          >
            Book Now
          </a>
        </div>
      </aside>
    </>
  );
}
