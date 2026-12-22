"use client";

import { useEffect, useRef, useState } from "react";
import { loadStripe } from "@stripe/stripe-js";
import {
  Elements,
  ExpressCheckoutElement,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import {
  Check,
  Flame,
  Globe,
  Loader2,
  Play,
  ShieldAlert,
  Sparkles,
  Square,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";
import { ExplicitModeConfirmModal } from "@/components/ExplicitModeConfirmModal";
import { PersonaAvatar } from "@/components/PersonaAvatar";
import { useLocale } from "@/components/LocaleProvider";
import { useTheme } from "@/components/ThemeProvider";
import { analytics, toUpgradeType } from "@/lib/analytics";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import type { AppLocale } from "@/lib/i18n";
import { getPersonasForLocale, type TableTier } from "@/lib/personas";
import {
  resolveRoundPricing,
  resolveUpgradePricing,
  toRoastTier,
} from "@/lib/upgrade-pricing";

const publishableKey =
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() || "";
const stripePromise = publishableKey ? loadStripe(publishableKey) : null;

interface TableUpgradeDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slug: string;
  hostName: string;
  upgradedByDinerId?: number | null;
  currentTier: TableTier;
  initialPersonaId?: string;
  initialRoastLocale?: AppLocale;
  initialExplicitMode?: boolean;
  initialSmackLevel?: number;
  lockedToFullUpgrade?: boolean;
  partySize?: number;
  roundNumber?: number;
  usedAmmo?: boolean;
  isRunback?: boolean;
  playedPersonaIds?: string[];
  dinerClientId?: string;
  onUpgraded: (result: {
    tier: "text_upgrade" | "audio_upgrade";
    personaId: string;
    locale: AppLocale;
    explicitMode: boolean;
    smackLevel: number;
  }) => void | Promise<void>;
}

function StripeCheckoutForm({
  amountLabel,
  promoInput,
  onPromoInputChange,
  appliedPromoCode,
  discountCents,
  applyingPromo,
  promoError,
  onApplyPromo,
  onRemovePromo,
  onPaymentSucceeded,
  onBack,
}: {
  amountLabel: string;
  promoInput: string;
  onPromoInputChange: (val: string) => void;
  appliedPromoCode: string | null;
  discountCents: number;
  applyingPromo: boolean;
  promoError: string | null;
  onApplyPromo: () => void;
  onRemovePromo: () => void;
  onPaymentSucceeded: (paymentIntentId: string) => Promise<void>;
  onBack: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const { t } = useLocale();
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function confirmStripePayment() {
    if (!stripe || !elements) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const result = await stripe.confirmPayment({
        elements,
        redirect: "if_required",
        confirmParams: {
          return_url: window.location.href,
        },
      });

      if (result.error) {
        setErrorMsg(result.error.message || "Payment failed. Try again.");
        return;
      }

      if (result.paymentIntent?.status === "succeeded") {
        await onPaymentSucceeded(result.paymentIntent.id);
      } else {
        setErrorMsg(
          "Payment is still processing. Please check back in a moment."
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Payment failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Promo Code Input */}
      <div className="rounded-xl bg-[#FAF9F6] p-2.5 ring-1 ring-black/[0.06] dark:bg-white/[0.05] dark:ring-white/[0.1]">
        {appliedPromoCode ? (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-bold text-[#16A34A] dark:text-[#4ADE80]">
              {t.upgrade.promoApplied(
                appliedPromoCode,
                `$${(discountCents / 100).toFixed(2)}`
              )}
            </span>
            <button
              type="button"
              disabled={applyingPromo || submitting}
              onClick={onRemovePromo}
              className="text-[12px] font-semibold text-[#71717A] hover:text-[#18181B] dark:text-[#E4DFDB]/70 dark:hover:text-[#FAF9F6] disabled:opacity-50"
            >
              {t.upgrade.promoRemove}
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={promoInput}
              onChange={(e) => onPromoInputChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onApplyPromo();
                }
              }}
              placeholder={t.upgrade.promoPlaceholder}
              disabled={applyingPromo || submitting}
              className="min-h-[38px] min-w-0 flex-1 rounded-lg bg-white px-3 text-base text-[#18181B] ring-1 ring-black/[0.08] placeholder:text-[#71717A] focus:ring-2 focus:ring-[#F04E23] focus:outline-none dark:bg-[#18181B] dark:text-[#FAF9F6] dark:ring-white/[0.12] dark:placeholder:text-[#E4DFDB]/45 sm:text-[13px]"
            />
            <button
              type="button"
              disabled={applyingPromo || submitting || !promoInput.trim()}
              onClick={onApplyPromo}
              className="min-h-[38px] shrink-0 rounded-lg bg-[#18181B] px-3.5 text-[12px] font-bold text-white dark:bg-[#F04E23] disabled:opacity-50 active:scale-[0.98]"
            >
              {applyingPromo ? t.upgrade.promoApplying : t.upgrade.promoApply}
            </button>
          </div>
        )}
        {promoError && (
          <p className="mt-1.5 text-[11.5px] font-medium text-[#F04E23]">
            {promoError}
          </p>
        )}
      </div>

      <ExpressCheckoutElement
        onConfirm={() => {
          void confirmStripePayment();
        }}
      />

      <div className="flex items-center gap-2">
        <div className="h-px flex-1 bg-black/[0.08] dark:bg-white/[0.1]" />
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#71717A] dark:text-[#E4DFDB]/60">
          {t.upgrade.orPayCard}
        </span>
        <div className="h-px flex-1 bg-black/[0.08] dark:bg-white/[0.1]" />
      </div>

      <PaymentElement />

      {errorMsg && (
        <p className="rounded-xl bg-[#FEF2F2] dark:bg-[#F04E23]/15 px-3 py-2 text-[12px] font-medium text-[#F04E23]">
          {errorMsg}
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          disabled={submitting}
          onClick={onBack}
          className="min-h-[46px] rounded-xl bg-[#FAF9F6] px-4 text-[13px] font-semibold text-[#71717A] ring-1 ring-black/[0.08] dark:bg-white/[0.06] dark:text-[#E4DFDB]/80 dark:ring-white/[0.12]"
        >
          {t.common.back}
        </button>
        <button
          type="button"
          disabled={submitting || !stripe || !elements}
          onClick={() => void confirmStripePayment()}
          className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#F04E23] px-4 text-[14px] font-bold text-white shadow-sm disabled:opacity-60 active:scale-[0.98] transition-transform"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>
            {submitting
              ? t.upgrade.processing
              : t.upgrade.payBtn(amountLabel)}
          </span>
        </button>
      </div>
    </div>
  );
}

export function TableUpgradeDrawer({
  open,
  onOpenChange,
  slug,
  hostName,
  upgradedByDinerId = null,
  currentTier,
  initialPersonaId = "east_coast",
  initialRoastLocale,
  initialExplicitMode = false,
  initialSmackLevel = 2,
  lockedToFullUpgrade = false,
  partySize = 1,
  roundNumber = 1,
  usedAmmo = false,
  isRunback = false,
  playedPersonaIds = [],
  dinerClientId,
  onUpgraded,
}: TableUpgradeDrawerProps) {
  const { locale: uiLocale, t } = useLocale();
  const { theme } = useTheme();
  const [selectedTier, setSelectedTier] = useState<
    "text_upgrade" | "audio_upgrade"
  >("audio_upgrade");
  const [selectedPersona, setSelectedPersona] =
    useState<string>(initialPersonaId);
  const [roastLocale, setRoastLocale] = useState<AppLocale>(
    initialRoastLocale ?? uiLocale
  );
  const [explicitMode, setExplicitMode] = useState<boolean>(
    initialExplicitMode
  );
  const [smackLevel, setSmackLevel] = useState<number>(initialSmackLevel);
  const [confirm18Open, setConfirm18Open] = useState(false);
  const [playingPreviewId, setPlayingPreviewId] = useState<string | null>(null);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [loadingIntent, setLoadingIntent] = useState(false);
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromoCode, setAppliedPromoCode] = useState<string | null>(null);
  const [discountCents, setDiscountCents] = useState(0);
  const [effectiveAmountCents, setEffectiveAmountCents] = useState<
    number | null
  >(null);
  const [applyingPromo, setApplyingPromo] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);

  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.onended = null;
        previewAudioRef.current.onerror = null;
        previewAudioRef.current.src = "";
        previewAudioRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (open) {
      setRoastLocale(initialRoastLocale ?? uiLocale);
      setExplicitMode(initialExplicitMode);
      setSmackLevel(initialSmackLevel);
      if (currentTier === "text_upgrade" || lockedToFullUpgrade) {
        setSelectedTier("audio_upgrade");
      }
    }
  }, [
    open,
    initialRoastLocale,
    initialExplicitMode,
    initialSmackLevel,
    uiLocale,
    currentTier,
    lockedToFullUpgrade,
  ]);

  useEffect(() => {
    if (!open && previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
      setPlayingPreviewId(null);
    }
    if (!open) {
      setClientSecret(null);
      setPromoInput("");
      setAppliedPromoCode(null);
      setDiscountCents(0);
      setEffectiveAmountCents(null);
      setPromoError(null);
    }
  }, [open]);

  function stopPreview() {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    setPlayingPreviewId(null);
  }

  function handleChangeRoastLocale(next: AppLocale) {
    stopPreview();
    setRoastLocale(next);
  }

  function handleTogglePreview(personaId: string, previewUrl: string | null) {
    if (playingPreviewId === personaId && previewAudioRef.current) {
      stopPreview();
      return;
    }

    stopPreview();

    if (!previewUrl) {
      toast(
        roastLocale === "es"
          ? "Vista previa de voz aún no disponible."
          : "Persona voice preview MP3 is not configured yet."
      );
      return;
    }

    const audio = new Audio(previewUrl);
    previewAudioRef.current = audio;
    setPlayingPreviewId(personaId);

    audio.onended = () => {
      setPlayingPreviewId(null);
      previewAudioRef.current = null;
    };
    audio.onerror = () => {
      setPlayingPreviewId(null);
      previewAudioRef.current = null;
      toast(
        roastLocale === "es"
          ? "No se pudo cargar el audio de muestra."
          : "Could not load preview audio yet."
      );
    };

    void audio.play().catch(() => {
      setPlayingPreviewId(null);
      previewAudioRef.current = null;
      toast(
        roastLocale === "es"
          ? "Toca otra vez para escuchar."
          : "Tap again to play preview."
      );
    });
  }

  async function completeUpgradeSuccess() {
    toast.success(t.upgrade.upgradedToast);
    onOpenChange(false);
    await onUpgraded({
      tier: selectedTier,
      personaId: selectedPersona,
      locale: roastLocale,
      explicitMode,
      smackLevel,
    });
  }

  async function requestUpgradeIntent(promoCodeOverride?: string | null) {
    const res = await fetch("/api/stripe/create-intent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slug,
        tier: selectedTier,
        personaId: selectedPersona,
        locale: roastLocale,
        hostName,
        upgradedByDinerId,
        ...(dinerClientId ? { dinerClientId } : {}),
        explicitMode,
        smackLevel,
        ...(promoCodeOverride ? { promoCode: promoCodeOverride } : {}),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Could not start checkout");
    }
    return data as {
      freeUpgrade?: boolean;
      clientSecret?: string;
      amountCents: number;
      discountCents?: number;
      appliedPromoCode?: string | null;
    };
  }

  async function handleStartCheckout() {
    if (!stripePromise) {
      toast.error(
        "Stripe is not configured yet (missing NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY)."
      );
      return;
    }

    stopPreview();
    setLoadingIntent(true);
    setPromoError(null);
    const upgradeType = toUpgradeType(selectedTier);
    analytics.upgradeSelected({
      upgradeType,
      persona: selectedPersona,
      smackLevel,
      isRunback,
      roundNumber,
      partySize,
      is18Plus: explicitMode,
    });
    try {
      const data = await requestUpgradeIntent(appliedPromoCode);
      if (data.freeUpgrade) {
        analytics.promoUpgradeRedeemed({
          coupon: data.appliedPromoCode || appliedPromoCode || "promo_100",
          upgradeType,
          persona: selectedPersona,
          smackLevel,
          partySize,
          is18Plus: explicitMode,
        });
        await completeUpgradeSuccess();
        return;
      }
      setEffectiveAmountCents(data.amountCents);
      setDiscountCents(data.discountCents ?? 0);
      setAppliedPromoCode(data.appliedPromoCode ?? null);
      setClientSecret(data.clientSecret ?? null);
      analytics.beginCheckout({
        value: data.amountCents / 100,
        upgradeType,
        persona: selectedPersona,
        smackLevel,
        isRunback,
        roundNumber,
        usedAmmo,
        partySize,
        is18Plus: explicitMode,
      });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not start checkout"
      );
    } finally {
      setLoadingIntent(false);
    }
  }

  async function handleApplyPromo() {
    const code = promoInput.trim();
    if (!code) return;
    setApplyingPromo(true);
    setPromoError(null);
    try {
      const data = await requestUpgradeIntent(code);
      if (data.freeUpgrade) {
        analytics.promoUpgradeRedeemed({
          coupon: data.appliedPromoCode || code,
          upgradeType: toUpgradeType(selectedTier),
          persona: selectedPersona,
          smackLevel,
          partySize,
          is18Plus: explicitMode,
        });
        await completeUpgradeSuccess();
        return;
      }
      setEffectiveAmountCents(data.amountCents);
      setDiscountCents(data.discountCents ?? 0);
      setAppliedPromoCode(data.appliedPromoCode ?? code);
      setClientSecret(data.clientSecret ?? null);
    } catch (err) {
      setPromoError(
        err instanceof Error ? err.message : t.upgrade.promoInvalid
      );
    } finally {
      setApplyingPromo(false);
    }
  }

  async function handleRemovePromo() {
    setApplyingPromo(true);
    setPromoError(null);
    try {
      const data = await requestUpgradeIntent(null);
      setPromoInput("");
      setAppliedPromoCode(null);
      setDiscountCents(0);
      setEffectiveAmountCents(data.amountCents);
      setClientSecret(data.clientSecret ?? null);
    } catch (err) {
      setPromoError(
        err instanceof Error ? err.message : "Could not update checkout"
      );
    } finally {
      setApplyingPromo(false);
    }
  }

  async function handlePaymentSucceeded(paymentIntentId: string) {
    const confirmRes = await fetch("/api/stripe/confirm-intent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paymentIntentId }),
    });
    if (!confirmRes.ok) {
      const err = await confirmRes.json().catch(() => ({}));
      throw new Error(err.error || "Could not confirm upgrade");
    }

    if (displayAmountCents > 0) {
      analytics.purchase({
        value: displayAmountCents / 100,
        upgradeType: toUpgradeType(selectedTier),
        persona: selectedPersona,
        smackLevel,
        isRunback,
        roundNumber,
        usedAmmo,
        partySize,
        is18Plus: explicitMode,
        transactionId: paymentIntentId,
      });
    }

    await completeUpgradeSuccess();
  }

  const activePricing = resolveUpgradePricing(currentTier, selectedTier);
  const audioPricing = resolveUpgradePricing(currentTier, "audio_upgrade");
  const encorePricing = resolveRoundPricing(
    isRunback ? 1 : 0,
    toRoastTier(selectedTier)
  );
  const basePriceCents = isRunback
    ? encorePricing.amountCents
    : activePricing.amountCents || 399;
  const displayAmountCents = effectiveAmountCents ?? basePriceCents;
  const priceLabel = `$${(displayAmountCents / 100).toFixed(2)}`;
  const personas = getPersonasForLocale(roastLocale);
  const playedPersonaSet = new Set(playedPersonaIds);
  const activeSmack =
    t.scanner.smackLevels.find((s) => s.level === smackLevel) ??
    t.scanner.smackLevels[1];

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      shouldScaleBackground={false}
      repositionInputs={false}
    >
      <DrawerContent className="max-h-[90dvh]">
        <DrawerHeader className="shrink-0">
          <span className="inline-flex items-center justify-center gap-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#F04E23]">
            <Flame className="h-3.5 w-3.5" aria-hidden="true" />
            {isRunback ? t.upgrade.encoreEyebrow : t.upgrade.eyebrow}
          </span>
          <DrawerTitle className="text-lg font-extrabold tracking-tight text-[#18181B] dark:text-[#FAF9F6]">
            {isRunback ? t.upgrade.encoreTitle : t.upgrade.title}
          </DrawerTitle>
          <DrawerDescription className="text-[13px] text-[#71717A] dark:text-[#E4DFDB]/70">
            {isRunback ? t.upgrade.encoreDesc : t.upgrade.desc}
          </DrawerDescription>
        </DrawerHeader>

        <div className="min-h-0 flex-1 flex flex-col gap-4 overflow-y-auto overscroll-contain px-4 pt-3 pb-6">
          {clientSecret && stripePromise ? (
            <Elements
              key={`${clientSecret}-${theme}`}
              stripe={stripePromise}
              options={{
                clientSecret,
                appearance:
                  theme === "dark"
                    ? {
                        theme: "night",
                        variables: {
                          colorPrimary: "#F04E23",
                          colorBackground: "#1C1B1A",
                          colorText: "#FAF9F6",
                          colorTextSecondary: "#A1A1AA",
                          colorDanger: "#F04E23",
                          borderRadius: "12px",
                        },
                      }
                    : {
                        theme: "stripe",
                        variables: {
                          colorPrimary: "#F04E23",
                          colorBackground: "#FFFFFF",
                          colorText: "#18181B",
                          colorDanger: "#D92D20",
                          borderRadius: "12px",
                        },
                      },
              }}
            >
              <StripeCheckoutForm
                amountLabel={priceLabel}
                promoInput={promoInput}
                onPromoInputChange={setPromoInput}
                appliedPromoCode={appliedPromoCode}
                discountCents={discountCents}
                applyingPromo={applyingPromo}
                promoError={promoError}
                onApplyPromo={() => void handleApplyPromo()}
                onRemovePromo={() => void handleRemovePromo()}
                onPaymentSucceeded={handlePaymentSucceeded}
                onBack={() => {
                  setClientSecret(null);
                  setEffectiveAmountCents(null);
                  setAppliedPromoCode(null);
                  setDiscountCents(0);
                  setPromoError(null);
                }}
              />
            </Elements>
          ) : (
            <>
              {/* Two-Tier Comparison */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={
                    (!isRunback && currentTier === "text_upgrade") ||
                    lockedToFullUpgrade
                  }
                  onClick={() => setSelectedTier("text_upgrade")}
                  className={`flex flex-col justify-between rounded-2xl p-3.5 text-left transition-all active:scale-[0.98] disabled:opacity-50 ${
                    selectedTier === "text_upgrade"
                      ? "bg-[#18181B] text-white ring-2 ring-[#F04E23] dark:bg-[#231917]"
                      : "bg-[#FAF9F6] text-[#18181B] ring-1 ring-black/[0.08] dark:bg-white/[0.05] dark:text-[#E4DFDB] dark:ring-white/[0.1]"
                  }`}
                >
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider opacity-70">
                      {t.upgrade.textRoastLabel}
                    </span>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <p className="text-xl font-extrabold tabular-nums">
                        {isRunback ? "$0.99" : "$1.99"}
                      </p>
                      {isRunback && (
                        <span className="text-xs font-semibold tabular-nums line-through opacity-60">
                          $1.99
                        </span>
                      )}
                    </div>
                  </div>
                  <ul className="mt-2.5 space-y-1 text-[11px] leading-snug opacity-85">
                    <li className="flex items-center gap-1">
                      <Check className="h-3 w-3 shrink-0" />
                      {t.upgrade.fivePersonasBullet}
                    </li>
                    <li className="flex items-center gap-1">
                      <Check className="h-3 w-3 shrink-0" />
                      {t.upgrade.unhingedAdFreeBullet}
                    </li>
                  </ul>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedTier("audio_upgrade")}
                  className={`relative flex flex-col justify-between rounded-2xl p-3.5 text-left transition-all active:scale-[0.98] ${
                    selectedTier === "audio_upgrade"
                      ? "bg-[#18181B] text-white ring-2 ring-[#F04E23] dark:bg-[#231917]"
                      : "bg-[#FAF9F6] text-[#18181B] ring-1 ring-black/[0.08] dark:bg-white/[0.05] dark:text-[#E4DFDB] dark:ring-white/[0.1]"
                  }`}
                >
                  <span className="absolute -top-2.5 right-2.5 rounded-full bg-[#F04E23] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                    {isRunback
                      ? t.upgrade.encoreBadge
                      : audioPricing.isPayTheDifference
                        ? t.upgrade.payTheDifferenceBadge
                        : t.upgrade.bestForTable}
                  </span>
                  <div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider opacity-70">
                      <Volume2 className="h-3 w-3" />
                      {t.upgrade.audioTextLabel}
                    </span>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <p className="text-xl font-extrabold tabular-nums">
                        {isRunback
                          ? "$2.99"
                          : audioPricing.isPayTheDifference
                            ? "$1.99"
                            : "$3.99"}
                      </p>
                      {(isRunback || audioPricing.isPayTheDifference) && (
                        <span className="text-xs font-semibold tabular-nums line-through opacity-60">
                          $3.99
                        </span>
                      )}
                    </div>
                  </div>
                  <ul className="mt-2.5 space-y-1 text-[11px] leading-snug opacity-85">
                    <li className="flex items-center gap-1">
                      <Check className="h-3 w-3 shrink-0 text-[#F04E23]" />
                      {t.upgrade.voiceMp3Bullet}
                    </li>
                    <li className="flex items-center gap-1">
                      <Check className="h-3 w-3 shrink-0 text-[#F04E23]" />
                      {t.upgrade.roastReelIncludedBullet}
                    </li>
                  </ul>
                </button>
              </div>

              {/* Roast & Voice Language Override (EN | ES) */}
              <div className="surface-recessed flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#71717A] dark:text-[#E4DFDB]/65">
                  <Globe className="h-3.5 w-3.5 text-[#F04E23]" aria-hidden="true" />
                  <span>{t.upgrade.roastLanguageLabel}</span>
                </div>
                <div
                  role="group"
                  aria-label={t.upgrade.roastLanguageLabel}
                  className="inline-flex items-center rounded-full bg-white dark:bg-[#18181B] p-0.5 ring-1 ring-black/[0.08] dark:ring-white/[0.1]"
                >
                  {(
                    [
                      { code: "en", label: "English" },
                      { code: "es", label: "Español" },
                    ] as const
                  ).map((opt) => {
                    const active = roastLocale === opt.code;
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleChangeRoastLocale(opt.code)}
                        className={`min-h-[30px] rounded-full px-3 text-[12px] font-bold transition-colors active:scale-95 ${
                          active
                            ? "bg-[#18181B] text-white dark:bg-[#F04E23] dark:text-white"
                            : "text-[#71717A] dark:text-[#E4DFDB]/65 hover:text-[#18181B] dark:hover:text-white"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 5 Personas Selector with Free Voice Previews */}
              <div>
                <span className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#71717A] dark:text-[#E4DFDB]/65">
                  {t.upgrade.choosePersonaLabel}
                </span>
                <div className="mt-2 flex flex-col gap-2">
                  {personas.map((persona) => {
                    const isSelected = selectedPersona === persona.id;
                    const isPlaying = playingPreviewId === persona.id;
                    return (
                      <div
                        key={persona.id}
                        className={`flex items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 transition-all ${
                          isSelected
                            ? "bg-[#F04E23]/[0.08] dark:bg-[#F04E23]/[0.16] ring-2 ring-[#F04E23]"
                            : "bg-[#FAF9F6] dark:bg-white/[0.04] ring-1 ring-black/[0.06] dark:ring-white/[0.08]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedPersona(persona.id)}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <PersonaAvatar
                            personaId={persona.id}
                            avatarUrl={persona.avatarUrl}
                            name={persona.name}
                            size="lg"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate text-[13px] font-bold text-[#18181B] dark:text-[#FAF9F6]">
                                {persona.name}
                              </span>
                              {playedPersonaSet.has(persona.id) && (
                                <span className="inline-flex shrink-0 items-center rounded-full bg-[#EFECE6] dark:bg-white/[0.12] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#71717A] dark:text-[#E4DFDB]/80">
                                  {t.upgrade.playedBadge}
                                </span>
                              )}
                            </span>
                            <p className="truncate text-[12px] text-[#71717A] dark:text-[#E4DFDB]/65">
                              {persona.tagline}
                            </p>
                          </span>
                          <span
                            aria-hidden="true"
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors ${
                              isSelected
                                ? "bg-[#F04E23] text-white"
                                : "border border-black/15 dark:border-white/20 bg-transparent"
                            }`}
                          >
                            {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleTogglePreview(
                              persona.id,
                              persona.previewAudioUrl
                            )
                          }
                          aria-label={
                            isPlaying
                              ? `Stop ${persona.name} preview`
                              : `Play ${persona.name} preview`
                          }
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
                            isPlaying
                              ? "bg-[#F04E23] text-white"
                              : "bg-white text-[#18181B] ring-1 ring-black/[0.1] dark:bg-white/[0.1] dark:text-[#FAF9F6] dark:ring-white/[0.15]"
                          }`}
                        >
                          {isPlaying ? (
                            <Square className="h-3.5 w-3.5 fill-current" />
                          ) : (
                            <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Smack Level Slider */}
              <div className="surface-recessed rounded-2xl px-3.5 py-3">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#71717A] dark:text-[#E4DFDB]/65">
                  {t.scanner.smackSliderLabel}
                </span>

                <div className="mt-3 px-2" data-vaul-no-drag>
                  <Slider
                    min={1}
                    max={4}
                    step={1}
                    value={[smackLevel]}
                    onValueChange={(val) => {
                      const next = Array.isArray(val) ? val[0] : val;
                      if (typeof next === "number") setSmackLevel(next);
                    }}
                    aria-label={t.scanner.smackSliderLabel}
                    className="[&_[data-slot=slider-track]]:h-1.5 [&_[data-slot=slider-track]]:bg-[#E2DFD7] dark:[&_[data-slot=slider-track]]:bg-white/15 [&_[data-slot=slider-range]]:bg-[#F04E23] [&_[data-slot=slider-thumb]]:size-5 [&_[data-slot=slider-thumb]]:border-2 [&_[data-slot=slider-thumb]]:border-[#F04E23] [&_[data-slot=slider-thumb]]:bg-[#F04E23] [&_[data-slot=slider-thumb]]:ring-4 [&_[data-slot=slider-thumb]]:ring-[#F04E23]/20"
                  />
                </div>

                <div className="mt-2 grid grid-cols-4 gap-1">
                  {t.scanner.smackLevels.map((item) => {
                    const isSelected = smackLevel === item.level;
                    return (
                      <button
                        key={item.level}
                        type="button"
                        onClick={() => setSmackLevel(item.level)}
                        className={`min-h-[34px] text-center text-[12.5px] transition-colors active:scale-[0.98] ${
                          isSelected
                            ? "font-bold text-[#F04E23]"
                            : "font-medium text-[#71717A] dark:text-[#E4DFDB]/65"
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                <p className="mt-1 text-center text-[11.5px] leading-snug text-[#71717A] dark:text-[#E4DFDB]/65">
                  {activeSmack.vibe}
                </p>
              </div>

              {/* Optional 18+ After Dark Mode Toggle */}
              <div className="surface-recessed flex items-center justify-between gap-3 rounded-2xl px-3.5 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <ShieldAlert
                      className="h-3.5 w-3.5 shrink-0 text-[#F04E23]"
                      aria-hidden="true"
                    />
                    <span className="text-[12px] font-bold text-[#18181B] dark:text-[#FAF9F6]">
                      {t.explicitMode.toggleLabel}
                    </span>
                    <span className="rounded-full bg-[#18181B] dark:bg-[#F04E23] px-1.5 py-0.5 text-[9.5px] font-extrabold tracking-wider text-white">
                      {t.explicitMode.badgeShort}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#71717A] dark:text-[#E4DFDB]/65">
                    {t.explicitMode.toggleSublabel}
                  </p>
                </div>
                <Switch
                  checked={explicitMode}
                  aria-label={t.explicitMode.toggleLabel}
                  onCheckedChange={(checked) => {
                    if (checked) {
                      setConfirm18Open(true);
                    } else {
                      setExplicitMode(false);
                    }
                  }}
                />
              </div>

              {!stripePromise && (
                <p className="rounded-xl bg-[#EFECE5] dark:bg-white/[0.06] px-3 py-2 text-[12px] text-[#71717A] dark:text-[#E4DFDB]/70">
                  Stripe Checkout activates once{" "}
                  <code>NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY</code> is added.
                </p>
              )}

              <button
                type="button"
                disabled={loadingIntent}
                onClick={handleStartCheckout}
                className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#F04E23] px-4 text-[14px] font-bold text-white shadow-sm disabled:opacity-60 active:scale-[0.98] transition-transform"
              >
                {loadingIntent ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{t.upgrade.processing}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {selectedTier === "audio_upgrade"
                        ? activePricing.isPayTheDifference
                          ? t.upgrade.upgradeDiffCta(priceLabel)
                          : t.upgrade.unlockAudioCta(priceLabel)
                        : t.upgrade.unlockTextCta(priceLabel)}
                    </span>
                  </>
                )}
              </button>
            </>
          )}
        </div>
        <ExplicitModeConfirmModal
          open={confirm18Open}
          onConfirm={() => {
            setExplicitMode(true);
            setConfirm18Open(false);
          }}
          onCancel={() => {
            setExplicitMode(false);
            setConfirm18Open(false);
          }}
        />
      </DrawerContent>
    </Drawer>
  );
}
