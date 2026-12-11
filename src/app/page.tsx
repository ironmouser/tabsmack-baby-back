import { ReceiptScannerForm } from "@/components/ReceiptScannerForm";

export default function HomePage() {
  return (
    <main className="flex flex-col gap-5 pb-20">
      {/* Editorial Wordmark Header */}
      <header className="pt-1 text-center">
        <h1 className="text-xl font-black uppercase tracking-[0.04em] text-[#141416]">
          TABSMACK
        </h1>
        <p className="mt-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-500">
          SETUP NEW SPLIT
        </p>
      </header>

      <ReceiptScannerForm />
    </main>
  );
}
