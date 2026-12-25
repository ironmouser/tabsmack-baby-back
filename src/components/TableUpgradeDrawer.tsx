"use client";

import { useEffect, useRef, useState } from "react";
import {
  loadStripe,
  type StripeExpressCheckoutElementConfirmEvent,
} from "@stripe/stripe-js";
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
  Mic,
  Play,
  ShieldAlert,
  Square,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";
import { ExplicitModeConfirmModal } from "@/components/ExplicitModeConfirmModal";
import { StageBackdrop } from "@/components/StageBackdrop";
import { PersonaAvatar } from "@/components/PersonaAvatar";
import {
  FlameBadge,
  ReceiptCard,
  ReceiptPerforation,
} from "@/components/ReceiptPrimitives";
import { RoastIntensityGrid } from "@/components/RoastIntensityGrid";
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
  freeEncoreTextCredits?: number;
  playedPersonaIds?: string[];
  dinerClientId?: string;
  returnUrlPath?: string;
  onBeforeCheckout?: () => Promise<void>;
  onUpgraded: (result: {
    tier: "text_upgrade" | "audio_upgrade";
    personaId: string;
    locale: AppLocale;
    explicitMode: boolean;
    smackLevel: number;
    roastId?: string;
  }) => void | Promise<void>;
}

function StripeCheckoutForm({
  amountLabel,
  returnUrlPath,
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
  returnUrlPath: string;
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
  const [hasExpressMethods, setHasExpressMethods] = useState(true);

  async function confirmStripePayment(
    expressEvent?: StripeExpressCheckoutElementConfirmEvent
  ) {
    if (!stripe || !elements) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      if (!expressEvent) {
        const { error: submitError } = await elements.submit();
        if (submitError) {
          setErrorMsg(submitError.message || "Please check your payment details.");
          return;
        }
      }

      const returnUrl = returnUrlPath.startsWith("http")
        ? returnUrlPath
        : `${window.location.origin}${returnUrlPath.startsWith("/") ? "" : "/"}${returnUrlPath}`;
      const result = await stripe.confirmPayment({
        elements,
        redirect: "if_required",
        confirmParams: {
          return_url: returnUrl,
        },
      });

      if (result.error) {
        expressEvent?.paymentFailed({ reason: "fail" });
        setErrorMsg(result.error.message || "Payment failed. Try again.");
        return;
      }

      const status = result.paymentIntent?.status;
      if (
        result.paymentIntent &&
        (status === "succeeded" || status === "processing")
      ) {
        await onPaymentSucceeded(result.paymentIntent.id);
      } else {
        expressEvent?.paymentFailed({ reason: "fail" });
        setErrorMsg(t.upgrade.redirectFailedToast);
      }
    } catch (err) {
      expressEvent?.paymentFailed({ reason: "fail" });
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

      <div className={hasExpressMethods ? "block" : "hidden"}>
        <ExpressCheckoutElement
          onReady={({ availablePaymentMethods }) => {
            const anyAvailable = Boolean(
              availablePaymentMethods &&
                Object.values(availablePaymentMethods).some(Boolean)
            );
            setHasExpressMethods(anyAvailable);
          }}
          onConfirm={(event) => {
            void confirmStripePayment(event);
          }}
        />
      </div>

      {hasExpressMethods && (
        <div className="flex items-center gap-2">
          <div className="h-px flex-1 bg-black/[0.08] dark:bg-white/[0.1]" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#71717A] dark:text-[#E4DFDB]/60">
            {t.upgrade.orPayCard}
          </span>
          <div className="h-px flex-1 bg-black/[0.08] dark:bg-white/[0.1]" />
        </div>
      )}

      <PaymentElement
        options={{
          wallets: {
            applePay: "never",
            googlePay: "never",
          },
        }}
      />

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
  freeEncoreTextCredits = 0,
  playedPersonaIds = [],
  dinerClientId,
  returnUrlPath,
  onBeforeCheckout,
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

  const hasFreeEncoreText = isRunback && freeEncoreTextCredits > 0;
  const isRedeemingFreeEncore =
    hasFreeEncoreText && selectedTier === "text_upgrade";

  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const prevOpenRef = useRef(false);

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
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (justOpened) {
      setRoastLocale(initialRoastLocale ?? uiLocale);
      setExplicitMode(initialExplicitMode);
      setSmackLevel(initialSmackLevel);
      if (currentTier === "text_upgrade" || lockedToFullUpgrade) {
        setSelectedTier("audio_upgrade");
      } else if (isRunback && freeEncoreTextCredits > 0) {
        setSelectedTier("text_upgrade");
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
    isRunback,
    freeEncoreTextCredits,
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

  async function completeUpgradeSuccess(
    roastId?: string | null,
    redeemedFreeCredit = false
  ) {
    toast.success(
      redeemedFreeCredit ? t.upgrade.freeEncoreToast : t.upgrade.upgradedToast
    );
    onOpenChange(false);
    await onUpgraded({
      tier: selectedTier,
      personaId: selectedPersona,
      locale: roastLocale,
      explicitMode,
      smackLevel,
      ...(roastId ? { roastId } : {}),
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
      redeemedFreeCredit?: boolean;
      roastId?: string;
      clientSecret?: string;
      amountCents: number;
      discountCents?: number;
      appliedPromoCode?: string | null;
    };
  }

  async function handleStartCheckout() {
    if (!isRedeemingFreeEncore && !stripePromise) {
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
      if (onBeforeCheckout) {
        await onBeforeCheckout();
      }
      const data = await requestUpgradeIntent(appliedPromoCode);
      if (data.freeUpgrade) {
        if (!data.redeemedFreeCredit) {
          analytics.promoUpgradeRedeemed({
            coupon: data.appliedPromoCode || appliedPromoCode || "promo_100",
            upgradeType,
            persona: selectedPersona,
            smackLevel,
            partySize,
            is18Plus: explicitMode,
          });
        }
        await completeUpgradeSuccess(
          data.roastId,
          Boolean(data.redeemedFreeCredit)
        );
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
        await completeUpgradeSuccess(data.roastId);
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
    const retryDelaysMs = [1500, 2000, 2500, 3000];
    let confirmRes: Response | null = null;
    let confirmData: {
      error?: string;
      roastId?: string;
      paymentStatus?: string;
    } = {};

    for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
      confirmRes = await fetch("/api/stripe/confirm-intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentIntentId }),
      });
      confirmData = (await confirmRes.json().catch(() => ({}))) as {
        error?: string;
        roastId?: string;
        paymentStatus?: string;
      };

      if (
        confirmRes.status === 402 &&
        confirmData.paymentStatus === "processing" &&
        attempt < retryDelaysMs.length
      ) {
        await new Promise((resolve) =>
          window.setTimeout(resolve, retryDelaysMs[attempt])
        );
        continue;
      }
      break;
    }

    if (
      confirmRes?.status === 402 &&
      confirmData.paymentStatus === "processing"
    ) {
      toast(t.upgrade.redirectProcessingToast);
      onOpenChange(false);
      return;
    }

    if (!confirmRes || !confirmRes.ok) {
      throw new Error(confirmData.error || "Could not confirm upgrade");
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

    await completeUpgradeSuccess(confirmData.roastId);
  }

  const activePricing = resolveUpgradePricing(currentTier, selectedTier);
  const audioPricing = resolveUpgradePricing(currentTier, "audio_upgrade");
  const encorePricing = resolveRoundPricing(
    isRunback ? 1 : 0,
    toRoastTier(selectedTier)
  );
  const basePriceCents = isRunback
    ? hasFreeEncoreText && selectedTier === "text_upgrade"
      ? 0
      : encorePricing.amountCents
    : activePricing.amountCents || 299;
  const displayAmountCents = effectiveAmountCents ?? basePriceCents;
  const priceLabel =
    displayAmountCents === 0
      ? t.upgrade.freeLabel
      : `$${(displayAmountCents / 100).toFixed(2)}`;
  const personas = getPersonasForLocale(roastLocale);
  const playedPersonaSet = new Set(playedPersonaIds);

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      shouldScaleBackground={false}
      repositionInputs={false}
    >
      <DrawerContent className="max-h-[90dvh] overflow-hidden">
        <StageBackdrop variant="brick" contained />
        <DrawerHeader className="relative z-10 shrink-0">
          <span className="inline-flex items-center justify-center gap-1 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#FF4D1C]">
            <Flame className="h-3.5 w-3.5" aria-hidden="true" />
            {isRunback ? t.upgrade.encoreEyebrow : t.upgrade.eyebrow}
          </span>
          <DrawerTitle className="font-display-heading text-2xl text-[#18181B] dark:text-[#FAF9F6]">
            {isRunback ? t.upgrade.encoreTitle : t.upgrade.title}
          </DrawerTitle>
          <DrawerDescription className="text-[13px] text-[#71717A] dark:text-[#E4DFDB]/70">
            {isRunback
              ? hasFreeEncoreText
                ? t.upgrade.freeEncoreDesc
                : t.upgrade.encoreDesc
              : t.upgrade.desc}
          </DrawerDescription>
        </DrawerHeader>

        <div className="relative z-10 min-h-0 flex-1 flex flex-col gap-4 overflow-y-auto overscroll-contain px-4 pt-3 pb-6">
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
                returnUrlPath={
                  returnUrlPath ?? `/s/${encodeURIComponent(slug)}?tab=roast`
                }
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
              {/* Two-Tier Ticket-Stub Comparison */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={
                    (!isRunback && currentTier === "text_upgrade") ||
                    lockedToFullUpgrade
                  }
                  onClick={() => setSelectedTier("text_upgrade")}
                  className={`relative flex flex-col justify-between rounded-xl p-3.5 text-left transition-all active:scale-[0.98] disabled:opacity-50 ${
                    selectedTier === "text_upgrade"
                      ? "selected-flame-glow border-2 border-[#FF4D1C] bg-[#18181B] text-white dark:bg-[#231917]"
                      : "border border-black/[0.08] bg-[#FAF9F6] text-[#18181B] dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-[#E4DFDB]"
                  }`}
                >
                  {hasFreeEncoreText && (
                    <span className="absolute -top-2.5 right-2.5 rounded-full bg-[#16A34A] px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-white">
                      {t.upgrade.freeEncoreBadge}
                    </span>
                  )}
                  <div>
                    <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider opacity-70">
                      {t.upgrade.textRoastLabel}
                    </span>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <p className="font-mono text-xl font-extrabold tabular-nums">
                        {isRunback
                          ? hasFreeEncoreText
                            ? t.upgrade.freeLabel
                            : "$0.99"
                          : "$1.99"}
                      </p>
                      {isRunback && (
                        <span className="font-mono text-xs font-semibold tabular-nums line-through opacity-60">
                          {hasFreeEncoreText ? "$0.99" : "$1.99"}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="relative my-2.5 flex items-center">
                    <span
                      aria-hidden="true"
                      className="-ml-4 h-3 w-3 shrink-0 rounded-full bg-white dark:bg-[#110c0b]"
                    />
                    <div className="w-full border-t border-dashed border-current opacity-20" />
                    <span
                      aria-hidden="true"
                      className="-mr-4 h-3 w-3 shrink-0 rounded-full bg-white dark:bg-[#110c0b]"
                    />
                  </div>
                  <ul className="space-y-1 text-[11px] leading-snug opacity-85">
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
                  className={`relative flex flex-col justify-between rounded-xl p-3.5 text-left transition-all active:scale-[0.98] ${
                    selectedTier === "audio_upgrade"
                      ? "selected-flame-glow border-2 border-[#FF4D1C] bg-[#18181B] text-white dark:bg-[#231917]"
                      : "border border-black/[0.08] bg-[#FAF9F6] text-[#18181B] dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-[#E4DFDB]"
                  }`}
                >
                  <span className="absolute -top-2.5 right-2.5 rounded-full bg-[#FF4D1C] px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-white">
                    {isRunback
                      ? t.upgrade.encoreBadge
                      : audioPricing.isPayTheDifference
                        ? t.upgrade.payTheDifferenceBadge
                        : t.upgrade.bestForTable}
                  </span>
                  <div>
                    <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-bold uppercase tracking-wider opacity-70">
                      <Volume2 className="h-3 w-3" />
                      {t.upgrade.audioTextLabel}
                    </span>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <p className="font-mono text-xl font-extrabold tabular-nums">
                        {isRunback
                          ? "$1.99"
                          : audioPricing.isPayTheDifference
                            ? "$1.00"
                            : "$2.99"}
                      </p>
                      {(isRunback || audioPricing.isPayTheDifference) && (
                        <span className="font-mono text-xs font-semibold tabular-nums line-through opacity-60">
                          $2.99
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="relative my-2.5 flex items-center">
                    <span
                      aria-hidden="true"
                      className="-ml-4 h-3 w-3 shrink-0 rounded-full bg-white dark:bg-[#110c0b]"
                    />
                    <div className="w-full border-t border-dashed border-current opacity-20" />
                    <span
                      aria-hidden="true"
                      className="-mr-4 h-3 w-3 shrink-0 rounded-full bg-white dark:bg-[#110c0b]"
                    />
                  </div>
                  <ul className="space-y-1 text-[11px] leading-snug opacity-85">
                    <li className="flex items-center gap-1">
                      <Check className="h-3 w-3 shrink-0 text-[#FF4D1C]" />
                      {t.upgrade.voiceMp3Bullet}
                    </li>
                    <li className="flex items-center gap-1">
                      <Check className="h-3 w-3 shrink-0 text-[#FF4D1C]" />
                      {t.upgrade.roastReelIncludedBullet}
                    </li>
                    {!isRunback && (
                      <li className="flex items-center gap-1 font-bold text-[#16A34A] dark:text-[#4ADE80]">
                        <Check className="h-3 w-3 shrink-0" />
                        {t.upgrade.freeEncoreIncludedBullet}
                      </li>
                    )}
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

              {/* Receipt Container: Intensity + Roastmaster + After Dark */}
              <ReceiptCard>
                <RoastIntensityGrid
                  levels={t.scanner.smackLevels}
                  value={smackLevel}
                  onChange={setSmackLevel}
                  label={t.upgrade.roastIntensityLabel}
                />

                <ReceiptPerforation />

                {/* Pick Your Roastmaster (Horizontal Tile Cards) */}
                <div>
                  <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#71717A] dark:text-[#E4DFDB]/65">
                    {t.upgrade.choosePersonaLabel}
                  </span>
                  <div className="mt-2.5 flex gap-2.5 overflow-x-auto px-1 pt-2 pb-1">
                    {personas.map((persona) => {
                      const isSelected = selectedPersona === persona.id;
                      const isPlaying = playingPreviewId === persona.id;
                      return (
                        <div
                          key={persona.id}
                          className={`relative flex w-[112px] shrink-0 flex-col items-center rounded-xl p-2.5 transition-all ${
                            isSelected
                              ? "selected-flame-glow border-2 border-[#FF4D1C] bg-[#FF4D1C]/[0.08] dark:bg-[#FF4D1C]/[0.16]"
                              : "border border-dashed border-black/15 dark:border-white/15 bg-black/[0.02] dark:bg-white/[0.03]"
                          }`}
                        >
                          {isSelected && <FlameBadge />}
                          <button
                            type="button"
                            onClick={() => setSelectedPersona(persona.id)}
                            className="flex w-full flex-col items-center text-center focus:outline-none"
                          >
                            <PersonaAvatar
                              personaId={persona.id}
                              avatarUrl={persona.avatarUrl}
                              name={persona.name}
                              size="lg"
                            />
                            <span className="mt-2 line-clamp-2 min-h-[28px] text-[11.5px] font-bold leading-tight text-[#18181B] dark:text-[#FAF9F6]">
                              {persona.name}
                            </span>
                            {playedPersonaSet.has(persona.id) && (
                              <span className="mt-1 inline-flex items-center rounded-full bg-black/10 dark:bg-white/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wide text-[#71717A] dark:text-[#E4DFDB]/80">
                                {t.upgrade.playedBadge}
                              </span>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleTogglePreview(
                                persona.id,
                                persona.previewAudioUrl
                              );
                            }}
                            aria-label={
                              isPlaying
                                ? `Stop ${persona.name} preview`
                                : `Play ${persona.name} preview`
                            }
                            className={`mt-1.5 ml-auto flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                              isPlaying
                                ? "bg-[#FF4D1C] text-white"
                                : "bg-white text-[#18181B] ring-1 ring-black/[0.1] dark:bg-white/[0.12] dark:text-[#FAF9F6] dark:ring-white/[0.15]"
                            }`}
                          >
                            {isPlaying ? (
                              <Square className="h-3 w-3 fill-current" />
                            ) : (
                              <Play className="ml-0.5 h-3 w-3 fill-current" />
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <ReceiptPerforation />

                {/* Optional 18+ After Dark Mode Toggle */}
                <div className="flex items-center justify-between gap-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.05] px-3 py-2.5 ring-1 ring-black/[0.06] dark:ring-white/[0.08]">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <ShieldAlert
                        className="h-3.5 w-3.5 shrink-0 text-[#FF4D1C]"
                        aria-hidden="true"
                      />
                      <span className="text-[12px] font-bold text-[#18181B] dark:text-[#FAF9F6]">
                        {t.explicitMode.toggleLabel}
                      </span>
                      <span className="rounded-full bg-[#18181B] dark:bg-[#FF4D1C] px-1.5 py-0.5 font-mono text-[9.5px] font-extrabold tracking-wider text-white">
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
              </ReceiptCard>

              {!stripePromise && !isRedeemingFreeEncore && (
                <p className="rounded-xl bg-[#EFECE5] dark:bg-white/[0.06] px-3 py-2 text-[12px] text-[#71717A] dark:text-[#E4DFDB]/70">
                  Stripe Checkout activates once{" "}
                  <code>NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY</code> is added.
                </p>
              )}

              <button
                type="button"
                disabled={loadingIntent}
                onClick={handleStartCheckout}
                className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF4D1C] px-4 font-mono text-[13px] font-bold uppercase tracking-wider text-white shadow-sm disabled:opacity-60 active:scale-[0.98] transition-transform"
              >
                {loadingIntent ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{t.upgrade.processing}</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {selectedTier === "audio_upgrade"
                        ? !isRunback && activePricing.isPayTheDifference
                          ? t.upgrade.upgradeDiffCta(priceLabel)
                          : t.upgrade.unlockAudioCta(priceLabel)
                        : isRedeemingFreeEncore
                          ? t.upgrade.freeEncoreCta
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
