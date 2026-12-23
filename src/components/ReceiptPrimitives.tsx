"use client";

import React from "react";

/**
 * Crisp inline SVG flame icon for selected states and heat indicators.
 */
export function FlameIcon({ className = "h-3 w-3" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12.9 2.2c.3 2.7-.8 4.9-2.4 6.6-1.1 1.1-1.9 2.3-1.9 3.9 0 1.4.8 2.6 2 3.2-.5-1.1-.4-2.4.4-3.4.5-.6 1.2-1.1 1.7-1.7.7 1.2 1.8 2.1 2.2 3.5.3 1.1.1 2.4-.5 3.3 2.4-.9 4.1-3.2 4.1-6 0-3.3-2.1-6.1-5.6-9.4ZM12 22c-4.4 0-8-3.4-8-7.7 0-2.6 1.2-4.9 3-6.7 1.5-1.5 3.1-3 3.7-5.2.1-.4.6-.5.9-.2 3.9 3.4 8.4 7 8.4 12.1 0 4.3-3.6 7.7-8 7.7Z" />
    </svg>
  );
}

/**
 * Circular orange-red badge pinned to the top-right corner of selected items.
 */
export function FlameBadge({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute -top-1.5 -right-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-[#FF4D1C] text-white shadow-[0_2px_8px_rgba(255,77,28,0.55)] ring-2 ring-white dark:ring-[#121010] ${className}`}
    >
      <FlameIcon className="h-3 w-3" />
    </span>
  );
}

/**
 * Horizontal dashed receipt perforation line with optional ticket-stub side notches.
 */
export function ReceiptPerforation({
  withNotches = true,
  notchBgClass = "bg-[#FAF9F6] dark:bg-[#000000]",
  className = "",
}: {
  withNotches?: boolean;
  notchBgClass?: string;
  className?: string;
}) {
  return (
    <div className={`relative my-3 flex items-center ${className}`}>
      {withNotches && (
        <span
          aria-hidden="true"
          className={`-ml-5 h-4 w-4 shrink-0 rounded-full ${notchBgClass} border-r border-black/10 dark:border-white/10`}
        />
      )}
      <div className="w-full border-t border-dashed border-black/15 dark:border-white/[0.16]" />
      {withNotches && (
        <span
          aria-hidden="true"
          className={`-mr-5 h-4 w-4 shrink-0 rounded-full ${notchBgClass} border-l border-black/10 dark:border-white/10`}
        />
      )}
    </div>
  );
}

/**
 * Faded receipt container with serrated top & bottom edges and subtle paper texture.
 */
export function ReceiptCard({
  children,
  className = "",
  bodyClassName = "",
}: {
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <div className={`relative receipt-paper-surface rounded-none ${className}`}>
      <div className="receipt-serrated-top bg-[#FAF9F6] dark:bg-[#000000]" />
      <div
        className={`relative overflow-hidden border-x border-black/[0.08] dark:border-white/[0.08] px-4 py-4 ${bodyClassName}`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.03] dark:opacity-[0.04]"
          style={{
            backgroundImage:
              "radial-gradient(rgba(128,128,128,0.8) 0.5px, transparent 0.5px)",
            backgroundSize: "6px 6px",
          }}
        />
        <div className="relative z-10">{children}</div>
      </div>
      <div className="receipt-serrated-bottom bg-[#FAF9F6] dark:bg-[#000000]" />
    </div>
  );
}

/**
 * Monospace dotted receipt leader line row (name left, amount right).
 */
export function DottedLeaderRow({
  label,
  value,
  labelClassName = "",
  valueClassName = "",
  className = "",
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  labelClassName?: string;
  valueClassName?: string;
  className?: string;
}) {
  return (
    <div
      className={`flex items-baseline gap-1.5 font-mono text-xs ${className}`}
    >
      <span className={`shrink-0 ${labelClassName}`}>{label}</span>
      <span
        aria-hidden="true"
        className="mb-1 min-w-[12px] flex-1 border-b border-dotted border-black/20 dark:border-white/20"
      />
      <span className={`shrink-0 tabular-nums ${valueClassName}`}>
        {value}
      </span>
    </div>
  );
}
