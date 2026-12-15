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
    <main className="flex flex-col pb-10">
      <header className="sticky top-0 z-30 w-full bg-[#d33b30] text-white shadow-xs">
        <div className="mx-auto flex max-w-md items-center justify-between gap-2 px-4 pb-2.5 pt-[max(env(safe-area-inset-top),10px)]">
          <div className="flex min-w-0 items-center gap-2">
            <Image
              src="/logos/icon-small-white-on-coral.svg"
              alt="TabSmack"
              width={96}
              height={96}
              unoptimized
              className="h-7 w-7 shrink-0"
            />
            <Link
              href="/"
              className="inline-flex min-h-[34px] items-center gap-1.5 text-[13px] font-bold text-white hover:text-white/85 transition-colors"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{isEs ? "Volver a TabSmack" : "Back to TabSmack"}</span>
            </Link>
          </div>
          <LocaleToggle variant="coral" />
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pt-4">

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

        <div>
          <h2 className="text-[15px] font-extrabold text-[#141416]">
            {isEs
              ? "5. Sátira, Contenido Generado por IA y Modo Explícito"
              : "5. Satire, AI-Generated Content & Explicit Mode"}
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B6860]">
            {isEs
              ? "Todo el humor de TabSmack es sátira generada por IA sobre pedidos y división de cuentas, no asesoría real ni ataques personales. El Modo Nocturno (18+) es estrictamente opcional en mesas mejoradas, requiere confirmación explícita de mayoría de edad (18+) y agrega lenguaje adulto únicamente con fines cómicos; nunca genera discursos de odio, contenido sexual ni amenazas."
              : "All TabSmack roasts are AI-generated satire about dining choices and bill-splitting, not factual claims or personal attacks. Optional After Dark Mode (18+) is available only on upgraded tables, requires explicit 18+ age confirmation, and adds adult profanity strictly for comedic emphasis—never hate speech, sexually explicit content, or threats. The host or upgrade purchaser may toggle it off at any time."}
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
      </div>
    </main>
  );
}
