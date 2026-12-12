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
import { Check, Flame, Loader2, Play, Sparkles, Square, Volume2 } from "lucide-react";
import { toast } from "sonner";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { ROAST_PERSONAS, type TableTier } from "@/lib/personas";

const publishableKey =
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() || "";
const stripePromise = publishableKey ? loadStripe(publishableKey) : null;

interface TableUpgradeDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slug: string;
  hostName: string;
  currentTier: TableTier;
  initialPersonaId?: string;
  onUpgraded: (result: { tier: "text_upgrade" | "audio_upgrade"; personaId: string }) => void | Promise<void>;
}

function StripeCheckoutForm({
  amountLabel,
  onPaymentSucceeded,
  onBack,
}: {
  amountLabel: string;
  onPaymentSucceeded: (paymentIntentId: string) => Promise<void>;
  onBack: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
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
        setErrorMsg("Payment is still processing. Please check back in a moment.");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Payment failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <ExpressCheckoutElement
        onConfirm={() => {
          void confirmStripePayment();
        }}
      />

      <div className="flex items-center gap-2">
        <div className="h-px flex-1 bg-black/[0.08]" />
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9C988F]">
          or pay with card
        </span>
        <div className="h-px flex-1 bg-black/[0.08]" />
      </div>

      <PaymentElement />

      {errorMsg && (
        <p className="rounded-xl bg-[#FF4D2E]/10 px-3 py-2 text-[12px] font-medium text-[#FF4D2E]">
          {errorMsg}
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          disabled={submitting}
          onClick={onBack}
          className="min-h-[46px] rounded-xl bg-[#F7F6F2] px-4 text-[13px] font-semibold text-[#6B6860] ring-1 ring-black/[0.08]"
        >
          Back
        </button>
        <button
          type="button"
          disabled={submitting || !stripe || !elements}
          onClick={() => void confirmStripePayment()}
          className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#FF4D2E] px-4 text-[14px] font-bold text-white shadow-sm disabled:opacity-60 active:scale-[0.98] transition-transform"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{submitting ? "Processing..." : `Pay ${amountLabel}`}</span>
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
  currentTier,
  initialPersonaId = "east_coast",
  onUpgraded,
}: TableUpgradeDrawerProps) {
  const [selectedTier, setSelectedTier] = useState<
    "text_upgrade" | "audio_upgrade"
  >("audio_upgrade");
  const [selectedPersona, setSelectedPersona] = useState<string>(initialPersonaId);
  const [playingPreviewId, setPlayingPreviewId] = useState<string | null>(null);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [loadingIntent, setLoadingIntent] = useState(false);

  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!open && previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
      setPlayingPreviewId(null);
    }
    if (!open) {
      setClientSecret(null);
    }
  }, [open]);

  function handleTogglePreview(personaId: string, previewUrl: string | null) {
    if (playingPreviewId === personaId && previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
      setPlayingPreviewId(null);
      return;
    }

    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
      setPlayingPreviewId(null);
    }

    if (!previewUrl) {
      toast("Persona voice preview MP3 is not configured yet.");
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
      toast("Could not load preview audio yet.");
    };

    void audio.play().catch(() => {
      setPlayingPreviewId(null);
      previewAudioRef.current = null;
      toast("Tap again to play preview.");
    });
  }

  async function handleStartCheckout() {
    if (!stripePromise) {
      toast.error(
        "Stripe is not configured yet (missing NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY)."
      );
      return;
    }

    setLoadingIntent(true);
    try {
      const res = await fetch("/api/stripe/create-intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          tier: selectedTier,
          personaId: selectedPersona,
          hostName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not start checkout");
      }
      setClientSecret(data.clientSecret);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not start checkout"
      );
    } finally {
      setLoadingIntent(false);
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

    toast.success("Table upgraded! Generating your custom roast...");
    onOpenChange(false);
    await onUpgraded({ tier: selectedTier, personaId: selectedPersona });
  }

  const priceLabel = selectedTier === "audio_upgrade" ? "$3.99" : "$1.99";

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[90dvh]">
        <DrawerHeader>
          <span className="inline-flex items-center justify-center gap-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#FF4D2E]">
            <Flame className="h-3.5 w-3.5" aria-hidden="true" />
            TABLE ROAST UPGRADE
          </span>
          <DrawerTitle className="text-lg font-extrabold tracking-tight text-[#141416]">
            Spice Up This Tab
          </DrawerTitle>
          <DrawerDescription className="text-[13px] text-[#6B6860]">
            Unlock Unhinged comedy personas, table superlatives, and zero ads for everyone.
          </DrawerDescription>
        </DrawerHeader>

        <div className="flex flex-col gap-4 overflow-y-auto px-4 pb-6">
          {clientSecret && stripePromise ? (
            <Elements
              stripe={stripePromise}
              options={{
                clientSecret,
                appearance: { theme: "stripe" },
              }}
            >
              <StripeCheckoutForm
                amountLabel={priceLabel}
                onPaymentSucceeded={handlePaymentSucceeded}
                onBack={() => setClientSecret(null)}
              />
            </Elements>
          ) : (
            <>
              {/* Two-Tier Comparison */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={currentTier === "text_upgrade"}
                  onClick={() => setSelectedTier("text_upgrade")}
                  className={`flex flex-col justify-between rounded-2xl p-3.5 text-left transition-all active:scale-[0.98] disabled:opacity-50 ${
                    selectedTier === "text_upgrade"
                      ? "bg-[#141416] text-white ring-2 ring-[#141416]"
                      : "bg-[#F7F6F2] text-[#141416] ring-1 ring-black/[0.08]"
                  }`}
                >
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider opacity-70">
                      Text Roast
                    </span>
                    <p className="mt-1 text-xl font-extrabold tabular-nums">
                      $1.99
                    </p>
                  </div>
                  <ul className="mt-2.5 space-y-1 text-[11px] leading-snug opacity-85">
                    <li className="flex items-center gap-1">
                      <Check className="h-3 w-3 shrink-0" />
                      5 Personas + Superlatives
                    </li>
                    <li className="flex items-center gap-1">
                      <Check className="h-3 w-3 shrink-0" />
                      Unhinged mode + Ad-free
                    </li>
                  </ul>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedTier("audio_upgrade")}
                  className={`relative flex flex-col justify-between rounded-2xl p-3.5 text-left transition-all active:scale-[0.98] ${
                    selectedTier === "audio_upgrade"
                      ? "bg-[#141416] text-white ring-2 ring-[#FF4D2E]"
                      : "bg-[#F7F6F2] text-[#141416] ring-1 ring-black/[0.08]"
                  }`}
                >
                  <span className="absolute -top-2.5 right-2.5 rounded-full bg-[#FF4D2E] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                    Best for the Table
                  </span>
                  <div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider opacity-70">
                      <Volume2 className="h-3 w-3" />
                      Audio + Text
                    </span>
                    <p className="mt-1 text-xl font-extrabold tabular-nums">
                      $3.99
                    </p>
                  </div>
                  <ul className="mt-2.5 space-y-1 text-[11px] leading-snug opacity-85">
                    <li className="flex items-center gap-1">
                      <Check className="h-3 w-3 shrink-0 text-[#FF4D2E]" />
                      40s AI Voice Roast MP3
                    </li>
                    <li className="flex items-center gap-1">
                      <Check className="h-3 w-3 shrink-0 text-[#FF4D2E]" />
                      Share MP3 + Ad-free
                    </li>
                  </ul>
                </button>
              </div>

              {/* 5 Personas Selector with Free 3s Previews */}
              <div>
                <span className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#6B6860]">
                  CHOOSE COMEDIAN PERSONA
                </span>
                <div className="mt-2 flex flex-col gap-2">
                  {ROAST_PERSONAS.map((persona) => {
                    const isSelected = selectedPersona === persona.id;
                    const isPlaying = playingPreviewId === persona.id;
                    return (
                      <div
                        key={persona.id}
                        className={`flex items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 transition-all ${
                          isSelected
                            ? "bg-white ring-2 ring-[#FF4D2E]"
                            : "bg-[#F7F6F2] ring-1 ring-black/[0.06]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedPersona(persona.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="text-[13px] font-bold text-[#141416]">
                            {persona.name}
                          </p>
                          <p className="truncate text-[12px] text-[#6B6860]">
                            {persona.tagline}
                          </p>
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
                              ? "bg-[#FF4D2E] text-white"
                              : "bg-white text-[#141416] ring-1 ring-black/[0.1]"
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

              {!stripePromise && (
                <p className="rounded-xl bg-[#EFECE5] px-3 py-2 text-[12px] text-[#6B6860]">
                  Stripe Checkout activates once{" "}
                  <code>NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY</code> is added.
                </p>
              )}

              <button
                type="button"
                disabled={loadingIntent}
                onClick={handleStartCheckout}
                className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF4D2E] px-4 text-[14px] font-bold text-white shadow-sm disabled:opacity-60 active:scale-[0.98] transition-transform"
              >
                {loadingIntent ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Preparing Checkout...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span>Unlock for {priceLabel}</span>
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
