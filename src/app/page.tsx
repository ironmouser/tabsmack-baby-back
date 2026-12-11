import { Flame } from "lucide-react";
import { ReceiptScannerForm } from "@/components/ReceiptScannerForm";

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

      <ReceiptScannerForm />
    </main>
  );
}
