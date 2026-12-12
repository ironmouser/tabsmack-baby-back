import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata: Metadata = {
  title: "Terms of Use — TabSmack",
  description:
    "Terms of Use for TabSmack mobile restaurant bill splitting, AI roasts, and partner offers.",
};

export default function TermsPage() {
  return (
    <main className="flex flex-col gap-4 pb-10">
      <div className="flex items-center justify-between border-b border-black/[0.08] pb-3">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] font-semibold text-[#6B6860] hover:text-[#141416] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to TabSmack</span>
        </Link>
        <Image
          src="/logos/icon-small-single-color.png"
          alt="TabSmack"
          width={436}
          height={412}
          className="h-5 w-auto opacity-80"
        />
      </div>

      <header className="pt-1">
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#FF4D2E]">
          TERMS OF SERVICE
        </span>
        <h1 className="mt-1 text-[22px] font-extrabold tracking-tight text-[#141416]">
          Terms of Use
        </h1>
        <p className="mt-1 text-[12px] text-[#6B6860]">
          Effective Date: December 2026
        </p>
      </header>

      <section className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06]">
        <div>
          <h2 className="text-[15px] font-extrabold text-[#141416]">
            1. Bill-Splitting &amp; Receipt OCR
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B6860]">
            TabSmack uses automated optical character recognition (OCR) to parse
            uploaded restaurant receipts and calculate proportional tax, tip,
            and item shares. Always verify extracted line items and totals
            against your physical restaurant check before paying your server or
            reimbursing your host.
          </p>
        </div>

        <div>
          <h2 className="text-[15px] font-extrabold text-[#141416]">
            2. AI Comedy Roasts
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B6860]">
            Table roasts, cash-payer roasts, and Clap Back replies are
            AI-generated satire intended for light-hearted entertainment among
            friends based on the Smack Level chosen by the host. Do not upload
            unlawful, abusive, or sensitive personal documents.
          </p>
        </div>

        <div>
          <h2 className="text-[15px] font-extrabold text-[#141416]">
            3. Optional Upgrades &amp; Third-Party Settlement
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B6860]">
            Peer-to-peer reimbursements occur outside TabSmack via third-party
            apps (Venmo, Cash App, Zelle) or cash/card at the table. Optional
            digital table upgrades (such as upgraded text or audio roasts) are
            one-time digital consumables billed via Stripe.
          </p>
        </div>

        <div>
          <h2 className="text-[15px] font-extrabold text-[#141416]">
            4. Third-Party Partner Offers
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B6860]">
            TabSmack displays contextual links to third-party dining, rewards,
            delivery, and rideshare partners and may receive compensation from
            qualifying referrals. Third-party promotions and card terms are
            governed solely by the respective partner. See our{" "}
            <Link
              href="/privacy#affiliate-disclosure"
              className="font-semibold text-[#FF4D2E] hover:underline"
            >
              FTC Affiliate Disclosure
            </Link>{" "}
            for full details.
          </p>
        </div>
      </section>

      <footer className="pt-2 text-center text-[12px] text-[#6B6860]">
        <Link href="/privacy" className="font-semibold hover:text-[#141416] hover:underline">
          Privacy &amp; Partner Disclosure
        </Link>
        {" • "}
        <Link href="/" className="font-semibold hover:text-[#141416] hover:underline">
          Home
        </Link>
      </footer>
    </main>
  );
}
