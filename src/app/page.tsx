import { Flame } from "lucide-react";
import { ReceiptScannerForm } from "@/components/ReceiptScannerForm";

export default function HomePage() {
  return (
    <main className="flex flex-col gap-5 pb-20">
      {/* Dark Banter Theater Header */}
      <section className="rounded-2xl bg-[#141416] p-5 text-[#F7F6F2] shadow-xl ring-1 ring-white/10">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#FF4D2E]">
            TABSMACK // LIVE STAGE
          </span>
          <Flame className="h-4 w-4 text-[#FF4D2E]" aria-hidden="true" />
        </div>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#F7F6F2]">
          Split the tab. Roast the table.
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-[#F7F6F2]/75">
          Snap the receipt, share the link, and let the table claim their items
          while AI calls out the $22 cocktails and cash-only suspects.
        </p>
      </section>

      <ReceiptScannerForm />
    </main>
  );
}
