import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { LocaleToggle } from "@/components/LocaleProvider";
import { resolveServerLocale } from "@/lib/i18n-server";

export const metadata: Metadata = {
  title: "Terms of Use — TabSmack",
  description:
    "Terms of Use for TabSmack mobile restaurant bill splitting, AI roasts, and partner offers.",
};

export default async function TermsPage() {
  const locale = await resolveServerLocale();
  const isEs = locale === "es";

  return (
    <main className="flex flex-col gap-4 pb-10">
      <div className="flex items-center justify-between border-b border-black/[0.08] pb-3">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] font-semibold text-[#6B6860] hover:text-[#141416] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{isEs ? "Volver a TabSmack" : "Back to TabSmack"}</span>
        </Link>
        <div className="flex items-center gap-2">
          <LocaleToggle />
          <Image
            src="/logos/icon-small-single-color.png"
            alt="TabSmack"
            width={436}
            height={412}
            className="h-5 w-auto opacity-80"
          />
        </div>
      </div>

      <header className="pt-1">
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#FF4D2E]">
          {isEs ? "TÉRMINOS DE SERVICIO" : "TERMS OF SERVICE"}
        </span>
        <h1 className="mt-1 text-[22px] font-extrabold tracking-tight text-[#141416]">
          {isEs ? "Términos de Uso" : "Terms of Use"}
        </h1>
        <p className="mt-1 text-[12px] text-[#6B6860]">
          {isEs ? "Vigente desde: Diciembre 2026" : "Effective Date: December 2026"}
        </p>
      </header>

      <section className="elev-2 flex flex-col gap-4 rounded-2xl p-5">
        <div>
          <h2 className="text-[15px] font-extrabold text-[#141416]">
            {isEs ? "1. División de cuenta y lectura OCR" : "1. Bill-Splitting & Receipt OCR"}
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B6860]">
            {isEs
              ? "TabSmack usa reconocimiento óptico (OCR) para leer tickets y calcular impuestos y propinas proporcionales. Verifica siempre los montos extraídos contra tu ticket físico antes de pagar."
              : "TabSmack uses automated optical character recognition (OCR) to parse uploaded restaurant receipts and calculate proportional tax, tip, and item shares. Always verify extracted line items and totals against your physical restaurant check before paying your server or reimbursing your host."}
          </p>
        </div>

        <div>
          <h2 className="text-[15px] font-extrabold text-[#141416]">
            {isEs ? "2. Roasts cómicos con IA" : "2. AI Comedy Roasts"}
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B6860]">
            {isEs
              ? "Los roasts de mesa, alertas de efectivo y respuestas son sátira generada por IA pensada para entretenimiento ligero entre amigos según el nivel elegido por el anfitrión."
              : "Table roasts, cash-payer roasts, and Clap Back replies are AI-generated satire intended for light-hearted entertainment among friends based on the Smack Level chosen by the host. Do not upload unlawful, abusive, or sensitive personal documents."}
          </p>
        </div>

        <div>
          <h2 className="text-[15px] font-extrabold text-[#141416]">
            {isEs
              ? "3. Mejoras opcionales y pagos entre amigos"
              : "3. Optional Upgrades & Third-Party Settlement"}
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B6860]">
            {isEs
              ? "Los pagos de la cuenta ocurren fuera de TabSmack mediante apps externas (Venmo, Cash App, Zelle) o en la mesa. Las mejoras digitales opcionales de roast son consumibles únicos procesados por Stripe."
              : "Peer-to-peer reimbursements occur outside TabSmack via third-party apps (Venmo, Cash App, Zelle) or cash/card at the table. Optional digital table upgrades (such as upgraded text or audio roasts) are one-time digital consumables billed via Stripe."}
          </p>
        </div>

        <div>
          <h2 className="text-[15px] font-extrabold text-[#141416]">
            {isEs ? "4. Ofertas de socios externos" : "4. Third-Party Partner Offers"}
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B6860]">
            {isEs ? (
              <>
                TabSmack muestra enlaces contextuales a socios externos y puede
                recibir compensación por referencias válidas. Consulta nuestro{" "}
                <Link
                  href="/privacy#affiliate-disclosure"
                  className="font-semibold text-[#FF4D2E] hover:underline"
                >
                  Aviso de Afiliados FTC
                </Link>
                .
              </>
            ) : (
              <>
                TabSmack displays contextual links to third-party dining,
                rewards, delivery, and rideshare partners and may receive
                compensation from qualifying referrals. See our{" "}
                <Link
                  href="/privacy#affiliate-disclosure"
                  className="font-semibold text-[#FF4D2E] hover:underline"
                >
                  FTC Affiliate Disclosure
                </Link>{" "}
                for full details.
              </>
            )}
          </p>
        </div>
      </section>

      <footer className="pt-2 text-center text-[12px] text-[#6B6860]">
        <Link href="/privacy" className="font-semibold hover:text-[#141416] hover:underline">
          {isEs ? "Privacidad y Aviso de Afiliados" : "Privacy & Partner Disclosure"}
        </Link>
        {" • "}
        <Link href="/" className="font-semibold hover:text-[#141416] hover:underline">
          {isEs ? "Inicio" : "Home"}
        </Link>
      </footer>
    </main>
  );
}
