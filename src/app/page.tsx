import { Receipt, Flame, Camera } from "lucide-react";

export default function HomePage() {
  return (
    <main className="flex flex-col gap-5">
      {/* Dark Banter Theater Header */}
      <section className="rounded-2xl bg-[#141416] p-5 text-[#F7F6F2] shadow-sm">
        <div className="flex items-center justify-between">
          <span className="font-mono text-xs uppercase tracking-wider text-[#FF4D2E]">
            TABSMACK // LIVE STAGE
          </span>
          <Flame className="h-4 w-4 text-[#FF4D2E]" aria-hidden="true" />
        </div>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">
          Split the tab. Roast the table.
        </h1>
        <p className="mt-1.5 text-sm text-[#F7F6F2]/75">
          Snap the receipt, share the link, and let the table claim their items
          while AI calls out the $22 cocktails and cash-only suspects.
        </p>
      </section>

      {/* Thermal Receipt Card */}
      <section className="rounded-2xl border border-[#E5E2D9] bg-[#FFFFFF] p-5 shadow-xs">
        <div className="flex items-center justify-between border-b border-dashed border-[#E5E2D9] pb-3">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-[#6B6860]" aria-hidden="true" />
            <span className="font-mono text-xs uppercase tracking-wider text-[#6B6860]">
              NEW RECEIPT // READY
            </span>
          </div>
          <span className="font-mono text-xs tabular-nums text-[#6B6860]">
            $0.00
          </span>
        </div>

        <div className="mt-5 flex flex-col gap-3">
          <label
            htmlFor="receipt-upload"
            className="flex min-h-[52px] cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-[#FF4D2E] px-4 py-3 text-base font-semibold text-white transition active:scale-[0.99]"
          >
            <Camera className="h-5 w-5" aria-hidden="true" />
            <span>Snap Receipt to Start</span>
            <input
              id="receipt-upload"
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
            />
          </label>

          <p className="text-center text-xs text-[#6B6860]">
            Zero login for diners. Works over native SMS &amp; QR code.
          </p>
        </div>
      </section>
    </main>
  );
}
