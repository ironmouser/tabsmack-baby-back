import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { LocaleToggle } from "@/components/LocaleProvider";
import { resolveServerLocale } from "@/lib/i18n-server";

export const metadata: Metadata = {
  title: "Privacy Policy & Affiliate Disclosure | TabSmack",
  description:
    "How TabSmack handles receipt splitting data, Zero Data Retention AI processing, and FTC affiliate partner disclosures.",
};

export default async function PrivacyPage() {
  const locale = await resolveServerLocale();
  const isEs = locale === "es";

  return (
    <main className="flex flex-col pb-10">
      <header className="sticky top-0 z-30 w-full bg-[#D92D20] text-white shadow-xs">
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
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#F04E23]">
          {isEs ? "LEGAL Y TRANSPARENCIA" : "LEGAL & TRANSPARENCY"}
        </span>
        <h1 className="mt-1 text-[22px] font-extrabold tracking-tight text-[#18181B]">
          {isEs
            ? "Política de Privacidad y Aviso de Afiliados"
            : "Privacy Policy & Partner Disclosure"}
        </h1>
        <p className="mt-1 text-[12px] text-[#71717A]">
          {isEs ? "Vigente desde: Diciembre 2026" : "Effective Date: December 2026"}
        </p>
      </header>

      <section
        id="affiliate-disclosure"
        className="surface-recessed rounded-2xl p-5"
      >
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#F04E23]">
          {isEs ? "AVISO DE AFILIADOS (FTC)" : "FTC AFFILIATE DISCLOSURE"}
        </span>
        <h2 className="mt-1 text-[16px] font-extrabold tracking-tight text-[#18181B]">
          {isEs
            ? "Cómo las ofertas aliadas financian TabSmack"
            : "How Partner Offers Support TabSmack"}
        </h2>
        <p className="mt-2 text-[13px] leading-relaxed text-[#18181B]">
          {isEs ? (
            <>
              TabSmack es gratuito para dividir cuentas de restaurante. En
              cumplimiento con las guías de la Comisión Federal de Comercio
              (FTC, 16 CFR Parte 255), las mesas gratuitas pueden mostrar
              tarjetas contextuales marcadas como <strong>Oferta Aliada</strong>{" "}
              o <strong>Patrocinado</strong> (como apps de recompensas,
              tarjetas gastronómicas, delivery o viajes).
            </>
          ) : (
            <>
              TabSmack is free to use for splitting restaurant bills. In
              compliance with the Federal Trade Commission (FTC) guidelines (16
              CFR Part 255), please note that free-tier table pages may display
              contextual <strong>Partner Offer</strong> cards (such as dining
              cashback apps, restaurant credit cards, food delivery, or
              rideshare promotions).
            </>
          )}
        </p>
        <p className="mt-2 text-[13px] leading-relaxed text-[#71717A]">
          {isEs ? (
            <>
              Cuando haces clic en un enlace aliado y te registras o completas
              una acción válida, TabSmack puede recibir una comisión{" "}
              <strong>sin costo adicional para ti</strong>.
            </>
          ) : (
            <>
              When you click a partner link marked <strong>Partner Offer</strong>{" "}
              or <strong>Sponsored</strong> and sign up or complete a qualifying
              action on the partner&apos;s site, TabSmack may earn an affiliate
              commission or referral fee at{" "}
              <strong>no extra cost to you</strong>.
            </>
          )}
        </p>
      </section>

      <section className="elev-2 flex flex-col gap-4 rounded-2xl p-5">
        <div>
          <h2 className="text-[15px] font-extrabold text-[#18181B]">
            {isEs ? "1. Información que recopilamos" : "1. Information We Collect"}
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#71717A]">
            {isEs
              ? "Los invitados que abren un enlace de mesa (/s/[slug]) no necesitan cuenta: solo ingresan su nombre (y celular opcional si deciden guardarse en un grupo). Los anfitriones que inician sesión guardan su nombre, correo y usuarios opcionales de Venmo, Cash App o Zelle."
              : "Guests joining a shared table link (/s/[slug]) require no account and only enter a first name (and optional phone number if they opt into a saved dinner group). Hosts who sign in provide their name, email address, and optional Venmo, Cash App, or Zelle handles so friends can settle directly with them."}
          </p>
        </div>

        <div>
          <h2 className="text-[15px] font-extrabold text-[#18181B]">
            {isEs
              ? "2. Fotos de tickets e IA sin retención de datos"
              : "2. Receipt Photos & Zero Data Retention AI"}
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#71717A]">
            {isEs
              ? "Las fotos de los tickets se guardan en almacenamiento privado únicamente para que tu mesa verifique platillos e impuestos. La lectura OCR y los roasts cómicos se procesan mediante proveedores de IA con Cero Retención de Datos (ZDR)."
              : "Uploaded receipt images are stored in private object storage solely so diners at your table can verify line items, tax, and tip. Receipt text extraction and comedic table roasts are processed through Zero Data Retention (ZDR) AI inference providers so your receipt contents are not used to train third-party models."}
          </p>
        </div>

        <div>
          <h2 className="text-[15px] font-extrabold text-[#18181B]">
            {isEs ? "3. Pagos y datos financieros" : "3. Payments & Financial Data"}
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#71717A]">
            {isEs
              ? "TabSmack no custodia ni procesa transferencias entre amigos; los enlaces abren Venmo, Cash App o copian Zelle directamente en tu teléfono. Las mejoras opcionales de roast se procesan de forma segura con Stripe."
              : "TabSmack does not custody or process peer-to-peer restaurant bill funds; settlement links open Venmo, Cash App, or copy Zelle details directly on your device. Optional paid table upgrades are processed securely by Stripe, and TabSmack never stores your credit card numbers."}
          </p>
        </div>

        <div>
          <h2 className="text-[15px] font-extrabold text-[#18181B]">
            {isEs ? "4. Analítica agregada de uso" : "4. Aggregated Usage Analytics"}
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#71717A]">
            {isEs
              ? "Usamos Google Analytics 4 para medir eventos agregados del producto (como tickets escaneados, tamaño de la mesa, mejoras y enlaces compartidos) y así mejorar TabSmack. Nunca enviamos nombres de amigos, texto de tickets ni notas de roast (ammo) a herramientas de analítica."
              : "We use Google Analytics 4 to measure aggregated product events (such as receipts scanned, table size, upgrades, and shared links) so we can improve TabSmack. We never send friend names, receipt text, or custom roast ammo notes to analytics tools."}
          </p>
        </div>

        <div>
          <h2 className="text-[15px] font-extrabold text-[#18181B]">
            {isEs ? "5. Contacto y eliminación de datos" : "5. Contact & Data Deletion"}
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#71717A]">
            {isEs
              ? "Para solicitar la eliminación de tu cuenta o tickets, escríbenos a "
              : "To request deletion of your host account, saved groups, or uploaded receipts, email "}
            <a
              href="mailto:support@tabsmack.app"
              className="font-semibold text-[#F04E23] hover:underline"
            >
              support@tabsmack.app
            </a>
            .
          </p>
        </div>
      </section>

      <footer className="pt-2 text-center text-[12px] text-[#71717A]">
        <Link href="/terms" className="font-semibold hover:text-[#18181B] hover:underline">
          {isEs ? "Términos de Uso" : "Terms of Use"}
        </Link>
        {" • "}
        <Link href="/" className="font-semibold hover:text-[#18181B] hover:underline">
          {isEs ? "Inicio" : "Home"}
        </Link>
      </footer>
      </div>
    </main>
  );
}
