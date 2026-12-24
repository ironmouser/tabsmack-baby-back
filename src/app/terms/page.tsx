import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { LocaleToggle } from "@/components/LocaleProvider";
import { resolveServerLocale } from "@/lib/i18n-server";

export const metadata: Metadata = {
  title: "Terms of Use | TabSmack",
  description:
    "Terms of Use for TabSmack mobile restaurant bill splitting, AI roasts, and partner offers.",
};

export default async function TermsPage() {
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
          {isEs ? "TÉRMINOS DE SERVICIO" : "TERMS OF SERVICE"}
        </span>
        <h1 className="mt-1 text-[22px] font-extrabold tracking-tight text-[#18181B]">
          {isEs ? "Términos de Uso" : "Terms of Use"}
        </h1>
        <p className="mt-1 text-[12px] text-[#71717A]">
          {isEs ? "Vigente desde: Diciembre 2026" : "Effective Date: December 2026"}
        </p>
      </header>

      <section className="elev-2 flex flex-col gap-4 rounded-2xl p-5">
        <div>
          <h2 className="text-[15px] font-extrabold text-[#18181B]">
            {isEs ? "1. División de cuenta y lectura OCR" : "1. Bill-Splitting & Receipt OCR"}
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#71717A]">
            {isEs
              ? "TabSmack usa reconocimiento óptico (OCR) para leer tickets y calcular impuestos y propinas proporcionales. Verifica siempre los montos extraídos contra tu ticket físico antes de pagar."
              : "TabSmack uses automated optical character recognition (OCR) to parse uploaded restaurant receipts and calculate proportional tax, tip, and item shares. Always verify extracted line items and totals against your physical restaurant check before paying your server or reimbursing your host."}
          </p>
        </div>

        <div>
          <h2 className="text-[15px] font-extrabold text-[#18181B]">
            {isEs ? "2. Roasts cómicos" : "2. Comedy Roasts"}
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#71717A]">
            {isEs
              ? "Los roasts de mesa, alertas de efectivo y respuestas son sátira generada por IA pensada para entretenimiento ligero entre amigos según el nivel elegido por el anfitrión."
              : "Table roasts, cash-payer roasts, and Clap Back replies are AI-generated satire intended for light-hearted entertainment among friends based on the Smack Level chosen by the host. Do not upload unlawful, abusive, or sensitive personal documents."}
          </p>
        </div>

        <div>
          <h2 className="text-[15px] font-extrabold text-[#18181B]">
            {isEs
              ? "3. Mejoras opcionales y pagos entre amigos"
              : "3. Optional Upgrades & Third-Party Settlement"}
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#71717A]">
            {isEs
              ? "Los pagos de la cuenta ocurren fuera de TabSmack mediante apps externas (Venmo, Cash App, Zelle) o en la mesa. Las mejoras digitales opcionales de roast son consumibles únicos procesados por Stripe."
              : "Peer-to-peer reimbursements occur outside TabSmack via third-party apps (Venmo, Cash App, Zelle) or cash/card at the table. Optional digital table upgrades (such as upgraded text or audio roasts) are one-time digital consumables billed via Stripe."}
          </p>
        </div>

        <div>
          <h2 className="text-[15px] font-extrabold text-[#18181B]">
            {isEs ? "4. Ofertas de socios externos" : "4. Third-Party Partner Offers"}
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#71717A]">
            {isEs ? (
              <>
                TabSmack muestra enlaces contextuales a socios externos y puede
                recibir compensación por referencias válidas. Consulta nuestro{" "}
                <Link
                  href="/privacy#affiliate-disclosure"
                  className="font-semibold text-[#F04E23] hover:underline"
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
                  className="font-semibold text-[#F04E23] hover:underline"
                >
                  FTC Affiliate Disclosure
                </Link>{" "}
                for full details.
              </>
            )}
          </p>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className="text-[15px] font-extrabold text-[#18181B]">
            {isEs
              ? "5. Sátira, Contenido Generado por IA y Modo Explícito"
              : "5. Satire, AI-Generated Content & Explicit Mode"}
          </h2>

          <div>
            <h3 className="text-[13px] font-bold text-[#18181B]">
              {isEs
                ? "1. Solo entretenimiento y parodia"
                : "1. Entertainment & Parody Only"}
            </h3>
            <p className="mt-1 text-[13px] leading-relaxed text-[#71717A]">
              {isEs
                ? 'TabSmack utiliza inteligencia artificial automatizada para generar comentarios cómicos en texto y audio ("Roasts") basados en los platillos de la cuenta, propinas y actividad de pago. Todos los Roasts tienen fines estrictamente de sátira ligera y parodia para entretenimiento. No representan afirmaciones de hecho, respaldos ni opiniones de TabSmack, y no deben tomarse como declaraciones reales sobre ninguna persona.'
                : 'TabSmack uses automated artificial intelligence to generate comedic text and audio commentary ("Roasts") based on receipt items, tipping, and payment activity. All Roasts are intended strictly as lighthearted satire and parody for entertainment purposes. They do not represent factual statements, endorsements, or the views of TabSmack, and should not be relied upon as real-world assertions about any individual.'}
            </p>
          </div>

          <div>
            <h3 className="text-[13px] font-bold text-[#18181B]">
              {isEs
                ? "2. Modo Explícito Opcional (18+)"
                : "2. Optional Explicit Mode (18+)"}
            </h3>
            <p className="mt-1 text-[13px] leading-relaxed text-[#71717A]">
              {isEs
                ? 'TabSmack está diseñado para adultos y todos los roasts son sátira cómica generada por IA. El Modo "Sin Filtro" / Explícito opcional (18+) incluye groserías fuertes y humor adulto. Al activar el Modo Explícito, declaras y garantizas que:'
                : 'TabSmack is intended for adults, and all roasts are AI-generated satirical comedy. The optional "After Dark" / Explicit Mode (18+) includes strong profanity and mature humor. By enabling After Dark Mode, you represent and warrant that:'}
            </p>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-[13px] leading-relaxed text-[#71717A]">
              <li>
                {isEs
                  ? "Tienes al menos 18 años de edad (o la mayoría de edad en tu jurisdicción); y"
                  : "You are at least 18 years of age (or the age of majority in your jurisdiction); and"}
              </li>
              <li>
                {isEs
                  ? "Todos los participantes en tu mesa o quienes reciban contenido de tu sesión son adultos que consienten ver o escuchar contenido cómico explícito."
                  : "All participants at your table or receiving content from your session are consenting adults who have agreed to view or hear explicit comedic content."}
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-[13px] font-bold text-[#18181B]">
              {isEs
                ? "3. Responsabilidad al reproducir y compartir"
                : "3. User Responsibility for Playback & Sharing"}
            </h3>
            <p className="mt-1 text-[13px] leading-relaxed text-[#71717A]">
              {isEs
                ? "Eres el único responsable de cómo y dónde reproduces, muestras o compartes el contenido de TabSmack, incluyendo reproducir audios en voz alta en lugares públicos o enviar enlaces de Roasts, textos o recordatorios de pago por SMS, apps de mensajería o redes sociales. TabSmack no es responsable por ofensas, molestias o reclamos de terceros derivados de tu decisión de compartir o reproducir contenido generado."
                : "You are solely responsible for how and where you play, display, or share TabSmack content, including playing audio Roasts aloud in public venues or sending Roast links, text, or payment reminders via SMS, messaging apps, or social media. TabSmack is not responsible for any offense, disruption, or third-party claims resulting from your decision to share or play generated content with others."}
            </p>
          </div>

          <div>
            <h3 className="text-[13px] font-bold text-[#18181B]">
              {isEs
                ? "4. Uso prohibido y limitación de responsabilidad"
                : "4. Prohibited Use & Limitation of Liability"}
            </h3>
            <p className="mt-1 text-[13px] leading-relaxed text-[#71717A]">
              {isEs
                ? "Aceptas no usar TabSmack para acosar, intimidar o difamar a ninguna persona. Debido a que los resultados generados por IA son probabilísticos e impredecibles, TabSmack no garantiza el tono ni la idoneidad de ningún resultado específico. En la máxima medida permitida por la ley, asumes todo riesgo asociado con activar y compartir Roasts, y TabSmack se deslinda de cualquier responsabilidad derivada de comentarios generados por IA."
                : "You agree not to use TabSmack to harass, bully, defame, or intimidate any person. Because AI-generated outputs are probabilistic and unpredictable, TabSmack makes no guarantees regarding the tone or appropriateness of any specific output. To the maximum extent permitted by law, you assume all risk associated with enabling and sharing Roasts, and TabSmack disclaims any liability arising from AI-generated commentary."}
            </p>
          </div>
        </div>
      </section>

      <footer className="pt-2 text-center text-[12px] text-[#71717A]">
        <Link href="/privacy" className="font-semibold hover:text-[#18181B] hover:underline">
          {isEs ? "Privacidad y Aviso de Afiliados" : "Privacy & Partner Disclosure"}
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
