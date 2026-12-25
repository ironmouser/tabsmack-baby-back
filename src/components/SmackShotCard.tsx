"use client";

import { forwardRef, useLayoutEffect, useRef, useState } from "react";
import { maskProfanity } from "@/utils/profanityMask";

const ROAST_CARD_PADDING_TOP = 36;
const ROAST_CARD_PADDING_BOTTOM = 58;
const ROAST_CARD_MAX_HEIGHT = 540; // ~2x the original 3-line card (~270px)
const ROAST_TEXT_MAX_HEIGHT =
  ROAST_CARD_MAX_HEIGHT - ROAST_CARD_PADDING_TOP - ROAST_CARD_PADDING_BOTTOM;
const MIN_ROAST_FONT_SIZE = 16;

export interface SmackShotCardProps {
  restaurantName: string;
  photoUrl: string | null;
  roastAuthor: string;
  roastText: string;
  clapBackAuthor?: string | null;
  clapBackText?: string | null;
  clapBackEmoji?: string;
  clapBackReactionCount?: number;
  socialSafe?: boolean;
  stampText?: string;
  attributionText?: string;
}

/**
 * Locked 4:5 (`1080px × 1350px`) static PNG card rendered via `modern-screenshot`.
 * Uses local Blob URLs or pure CSS receipt-paper backdrop so iOS Safari `<canvas>`
 * never encounters CORS tainting or WebKit memory crashes.
 */
export const SmackShotCard = forwardRef<HTMLDivElement, SmackShotCardProps>(
  function SmackShotCard(
    {
      restaurantName,
      photoUrl,
      roastText,
      clapBackAuthor,
      clapBackText,
      clapBackEmoji = "🔥",
      clapBackReactionCount = 0,
      socialSafe = false,
      attributionText = "Roasted by TabSmack.com",
    },
    ref
  ) {
    const trimmedRoast = roastText.trim();
    const displayRoast = socialSafe ? maskProfanity(trimmedRoast) : trimmedRoast;
    const displayClapBack =
      clapBackText && clapBackText.trim()
        ? socialSafe
          ? maskProfanity(clapBackText.trim())
          : clapBackText.trim()
        : null;

    const roastWordCount = displayRoast.split(/\s+/).filter(Boolean).length;
    const clapBackWordCount = displayClapBack
      ? displayClapBack.split(/\s+/).filter(Boolean).length
      : 0;
    const baseRoastFontSize = roastWordCount <= 12 ? 48 : 44;
    const clapBackFontSizePx =
      clapBackWordCount <= 18 ? 32 : clapBackWordCount <= 36 ? 28 : 24;

    const roastTextRef = useRef<HTMLParagraphElement | null>(null);
    const [roastFontSizePx, setRoastFontSizePx] = useState(baseRoastFontSize);

    // Keep the base font size while the card expands up to 2x its original height.
    // Only start reducing the font size once the text would exceed ROAST_TEXT_MAX_HEIGHT.
    useLayoutEffect(() => {
      let cancelled = false;

      const fitText = () => {
        if (cancelled) return;
        const el = roastTextRef.current;
        if (!el) return;

        let size = baseRoastFontSize;
        el.style.fontSize = `${size}px`;
        while (
          size > MIN_ROAST_FONT_SIZE &&
          el.scrollHeight > ROAST_TEXT_MAX_HEIGHT
        ) {
          size -= 2;
          el.style.fontSize = `${size}px`;
        }
        setRoastFontSizePx((prev) => (prev === size ? prev : size));
      };

      fitText();
      if (typeof document !== "undefined" && document.fonts?.ready) {
        void document.fonts.ready.then(fitText);
      }

      return () => {
        cancelled = true;
      };
    }, [displayRoast, baseRoastFontSize]);

    return (
      <div
        ref={ref}
        style={{
          width: 1080,
          height: 1350,
          fontFamily:
            'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        }}
        className="relative flex flex-col justify-between overflow-hidden bg-[#18181B] text-[#FAF9F6] select-none"
      >
        {/* Photo (blurred ambient backdrop + uncropped foreground) or Stylized Dark Receipt-Paper Stage */}
        {photoUrl ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photoUrl}
              alt=""
              className="absolute inset-0 h-full w-full scale-110 object-cover opacity-35 blur-2xl"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photoUrl}
              alt=""
              className="absolute inset-0 h-full w-full object-contain"
            />
          </>
        ) : (
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(circle at 50% 24%, rgba(255,77,46,0.28) 0%, rgba(20,20,22,0.96) 58%, #0E0E10 100%)",
            }}
          >
            {/* Subtle Receipt Paper Ghost Card Texture */}
            <div
              style={{
                position: "absolute",
                top: 150,
                left: "50%",
                transform: "translateX(-50%) rotate(-2.5deg)",
                width: 720,
                borderRadius: 36,
                border: "2px dashed rgba(247,246,242,0.14)",
                background: "rgba(247,246,242,0.035)",
                padding: "44px 52px",
              }}
            >
              <div
                style={{
                  fontSize: 22,
                  fontWeight: 800,
                  letterSpacing: "0.18em",
                  textTransform: "uppercase",
                  color: "rgba(247,246,242,0.26)",
                  textAlign: "center",
                }}
              >
                {restaurantName}
              </div>
              <div
                style={{
                  marginTop: 28,
                  borderTop: "2px dashed rgba(247,246,242,0.1)",
                  paddingTop: 24,
                  display: "flex",
                  flexDirection: "column",
                  gap: 18,
                }}
              >
                {[78, 62, 85, 54].map((w, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <span
                      style={{
                        height: 14,
                        width: `${w}%`,
                        borderRadius: 999,
                        background: "rgba(247,246,242,0.08)",
                      }}
                    />
                    <span
                      style={{
                        height: 14,
                        width: 72,
                        borderRadius: 999,
                        background: "rgba(255,77,46,0.16)",
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Dark Gradient Scrim for High-Contrast Typography */}
        <div
          className="absolute inset-0"
          style={{
            background: photoUrl
              ? "linear-gradient(180deg, rgba(12,12,14,0.62) 0%, rgba(12,12,14,0.22) 34%, rgba(12,12,14,0.84) 64%, rgba(12,12,14,0.96) 100%)"
              : "linear-gradient(180deg, rgba(12,12,14,0.25) 0%, rgba(12,12,14,0.45) 48%, rgba(12,12,14,0.95) 100%)",
          }}
        />

        {/* Top Bar: Subtle Restaurant Pill in Top-Right */}
        <div
          className="relative z-10 flex items-center justify-end"
          style={{ padding: "56px 56px 0 56px" }}
        >
          <div
            style={{
              maxWidth: 380,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              borderRadius: 999,
              background: "rgba(247, 246, 242, 0.12)",
              border: "1.5px solid rgba(255, 255, 255, 0.14)",
              padding: "12px 24px",
              fontSize: 20,
              fontWeight: 700,
              color: "#FAF9F6",
            }}
          >
            {restaurantName}
          </div>
        </div>

        {/* Bottom Stack: Quote Card(s) Anchored Near Bottom with Card-Integrated Attribution */}
        <div
          className="relative z-10 flex flex-col"
          style={{ padding: "0 56px 56px 56px", gap: 22 }}
        >
          {/* Top Roast Bubble */}
          <div
            style={{
              position: "relative",
              borderRadius: 36,
              background: "rgba(20, 20, 22, 0.75)",
              border: "2px solid rgba(255, 77, 46, 0.55)",
              boxShadow: "0 24px 60px rgba(0, 0, 0, 0.55)",
              maxHeight: ROAST_CARD_MAX_HEIGHT,
              padding: `${ROAST_CARD_PADDING_TOP}px 44px ${ROAST_CARD_PADDING_BOTTOM}px 44px`,
            }}
          >
            <p
              ref={roastTextRef}
              style={{
                fontSize: roastFontSizePx,
                lineHeight: 1.24,
                fontWeight: 800,
                letterSpacing: "-0.02em",
                color: "#FFFFFF",
                overflowWrap: "break-word",
                whiteSpace: "pre-wrap",
              }}
            >
              &ldquo;{displayRoast}&rdquo;
            </p>

            {/* Card-Integrated Attribution */}
            <span
              style={{
                position: "absolute",
                right: 36,
                bottom: 20,
                fontSize: 22,
                fontWeight: 400,
                letterSpacing: "0.02em",
                color: "rgba(255, 255, 255, 0.40)",
              }}
            >
              {attributionText}
            </span>
          </div>

          {/* Winning Clap Back Bubble */}
          {displayClapBack && (
            <div
              style={{
                alignSelf: "flex-end",
                width: "90%",
                borderRadius: 32,
                background: "#FAF9F6",
                color: "#18181B",
                boxShadow: "0 18px 44px rgba(0, 0, 0, 0.45)",
                padding: "28px 36px",
                position: "relative",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 16,
                  marginBottom: 10,
                }}
              >
                <span
                  style={{
                    fontSize: 20,
                    fontWeight: 800,
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                    color: "#F04E23",
                  }}
                >
                  {clapBackAuthor || "Diner"} • CLAP BACK
                </span>

                {clapBackReactionCount > 0 && (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 8,
                      borderRadius: 999,
                      background: "#18181B",
                      color: "#FFFFFF",
                      padding: "6px 18px",
                      fontSize: 22,
                      fontWeight: 800,
                    }}
                  >
                    <span>{clapBackEmoji}</span>
                    <span>{clapBackReactionCount}</span>
                  </span>
                )}
              </div>

              <p
                style={{
                  fontSize: clapBackFontSizePx,
                  lineHeight: 1.28,
                  fontWeight: 700,
                  letterSpacing: "-0.01em",
                  color: "#18181B",
                  overflowWrap: "break-word",
                  whiteSpace: "pre-wrap",
                }}
              >
                &ldquo;{displayClapBack}&rdquo;
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }
);
