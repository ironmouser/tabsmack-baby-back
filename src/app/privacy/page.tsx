import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata: Metadata = {
  title: "Privacy Policy & Affiliate Disclosure — TabSmack",
  description:
    "How TabSmack handles receipt splitting data, Zero Data Retention AI processing, and FTC affiliate partner disclosures.",
};

export default function PrivacyPage() {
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
          LEGAL &amp; TRANSPARENCY
        </span>
        <h1 className="mt-1 text-[22px] font-extrabold tracking-tight text-[#141416]">
          Privacy Policy &amp; Partner Disclosure
        </h1>
        <p className="mt-1 text-[12px] text-[#6B6860]">
          Effective Date: December 2026
        </p>
      </header>

      <section
        id="affiliate-disclosure"
        className="rounded-2xl bg-[#F2F0EA] p-5 ring-1 ring-black/[0.08]"
      >
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#FF4D2E]">
          FTC AFFILIATE DISCLOSURE
        </span>
        <h2 className="mt-1 text-[16px] font-extrabold tracking-tight text-[#141416]">
          How Partner Offers Support TabSmack
        </h2>
        <p className="mt-2 text-[13px] leading-relaxed text-[#141416]">
          TabSmack is free to use for splitting restaurant bills. In compliance
          with the Federal Trade Commission (FTC) guidelines (16 CFR Part 255),
          please note that free-tier table pages may display contextual{" "}
          <strong>Partner Offer</strong> cards (such as dining cashback apps,
          restaurant credit cards, food delivery, or rideshare promotions).
        </p>
        <p className="mt-2 text-[13px] leading-relaxed text-[#6B6860]">
          When you click a partner link marked <strong>Partner Offer</strong> or{" "}
          <strong>Sponsored</strong> and sign up or complete a qualifying action
          on the partner&apos;s site, TabSmack may earn an affiliate commission
          or referral fee at <strong>no extra cost to you</strong>. Partner
          websites may use standard tracking parameters or cookies to credit the
          referral under their own privacy policies.
        </p>
      </section>

      <section className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06]">
        <div>
          <h2 className="text-[15px] font-extrabold text-[#141416]">
            1. Information We Collect
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B6860]">
            Guests joining a shared table link (<code>/s/[slug]</code>) require
            no account and only enter a first name (and optional phone number if
            they opt into a saved dinner group). Hosts who sign in provide their
            name, email address, and optional Venmo, Cash App, or Zelle handles
            so friends can settle directly with them.
          </p>
        </div>

        <div>
          <h2 className="text-[15px] font-extrabold text-[#141416]">
            2. Receipt Photos &amp; Zero Data Retention AI
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B6860]">
            Uploaded receipt images are stored in private object storage solely
            so diners at your table can verify line items, tax, and tip. Receipt
            text extraction and comedic table roasts are processed through
            Zero Data Retention (ZDR) AI inference providers so your receipt
            contents are not used to train third-party models.
          </p>
        </div>

        <div>
          <h2 className="text-[15px] font-extrabold text-[#141416]">
            3. Payments &amp; Financial Data
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B6860]">
            TabSmack does not custody or process peer-to-peer restaurant bill
            funds; settlement links open Venmo, Cash App, or copy Zelle details
            directly on your device. Optional paid table upgrades are processed
            securely by Stripe, and TabSmack never stores your credit card
            numbers.
          </p>
        </div>

        <div>
          <h2 className="text-[15px] font-extrabold text-[#141416]">
            4. Cookies &amp; First-Party Analytics
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B6860]">
            We use essential session cookies to keep hosts signed in and log
            aggregate, non-identifying click counts on partner offer categories
            (such as dining rewards or rideshare) to measure offer relevance. We
            do not sell personal information to data brokers.
          </p>
        </div>

        <div>
          <h2 className="text-[15px] font-extrabold text-[#141416]">
            5. Contact &amp; Data Deletion
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B6860]">
            To request deletion of your host account, saved groups, or uploaded
            receipts, email{" "}
            <a
              href="mailto:support@tabsmack.app"
              className="font-semibold text-[#FF4D2E] hover:underline"
            >
              support@tabsmack.app
            </a>
            .
          </p>
        </div>
      </section>

      <footer className="pt-2 text-center text-[12px] text-[#6B6860]">
        <Link href="/terms" className="font-semibold hover:text-[#141416] hover:underline">
          Terms of Use
        </Link>
        {" • "}
        <Link href="/" className="font-semibold hover:text-[#141416] hover:underline">
          Home
        </Link>
      </footer>
    </main>
  );
}
