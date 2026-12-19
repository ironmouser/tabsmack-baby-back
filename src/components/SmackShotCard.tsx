"use client";

import { forwardRef } from "react";
import { maskProfanity } from "@/utils/profanityMask";
import { capRoastWords } from "@/utils/reelQuotes";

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
      roastAuthor,
      roastText,
      clapBackAuthor,
      clapBackText,
      clapBackEmoji = "🔥",
      clapBackReactionCount = 0,
      socialSafe = false,
      stampText = "TABSMACK ROAST • FRIENDS ONLY",
    },
    ref
  ) {
    const cappedRoast = capRoastWords(roastText, 22);
    const displayRoast = socialSafe ? maskProfanity(cappedRoast) : cappedRoast;
    const displayClapBack =
      clapBackText && clapBackText.trim()
        ? socialSafe
          ? maskProfanity(clapBackText.trim())
          : clapBackText.trim()
        : null;

    const roastWordCount = displayRoast.split(/\s+/).filter(Boolean).length;
    const roastFontSizePx =
      roastWordCount <= 12 ? 48 : roastWordCount <= 17 ? 44 : 40;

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

        {/* Top Bar: Consensual Comedy Stamp + Restaurant Pill */}
        <div
          className="relative z-10 flex items-center justify-between"
          style={{ padding: "56px 64px 0 64px" }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 14,
              borderRadius: 999,
              background: "rgba(20, 20, 22, 0.84)",
              border: "1.5px solid rgba(255, 255, 255, 0.16)",
              padding: "14px 26px",
            }}
          >
            <span
              style={{
                width: 12,
                height: 12,
                borderRadius: 999,
                background: "#F04E23",
                boxShadow: "0 0 14px #F04E23",
              }}
            />
            <span
              style={{
                fontSize: 20,
                fontWeight: 800,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                color: "#FAF9F6",
              }}
            >
              {stampText}
            </span>
          </div>

          <div
            style={{
              maxWidth: 360,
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

        {/* Bottom Stack: Top Roast Bubble + Winning Clap Back Bubble + Footer */}
        <div
          className="relative z-10 flex flex-col"
          style={{ padding: "0 64px 54px 64px", gap: 28 }}
        >
          {/* Top Roast Bubble */}
          <div
            style={{
              borderRadius: 36,
              background: "rgba(20, 20, 22, 0.92)",
              border: "2px solid rgba(255, 77, 46, 0.55)",
              boxShadow: "0 24px 60px rgba(0, 0, 0, 0.55)",
              padding: "38px 44px",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                marginBottom: 16,
              }}
            >
              <span
                style={{
                  borderRadius: 999,
                  background: "#F04E23",
                  padding: "6px 16px",
                  fontSize: 18,
                  fontWeight: 900,
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  color: "#FFFFFF",
                }}
              >
                TABLE ROAST
              </span>
              <span
                style={{
                  fontSize: 22,
                  fontWeight: 700,
                  color: "rgba(247, 246, 242, 0.72)",
                }}
              >
                {roastAuthor}
              </span>
            </div>

            <p
              style={{
                fontSize: roastFontSizePx,
                lineHeight: 1.22,
                fontWeight: 800,
                letterSpacing: "-0.02em",
                color: "#FFFFFF",
                display: "-webkit-box",
                WebkitLineClamp: 3,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }}
            >
              &ldquo;{displayRoast}&rdquo;
            </p>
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
                  fontSize: 32,
                  lineHeight: 1.28,
                  fontWeight: 700,
                  letterSpacing: "-0.01em",
                  color: "#18181B",
                  display: "-webkit-box",
                  WebkitLineClamp: 3,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}
              >
                &ldquo;{displayClapBack}&rdquo;
              </p>
            </div>
          )}

          {/* Brand Footer */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingTop: 8,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span
                style={{
                  fontSize: 28,
                  fontWeight: 900,
                  letterSpacing: "0.04em",
                  color: "#FFFFFF",
                }}
              >
                TABSMACK
              </span>
              <span
                style={{
                  fontSize: 22,
                  fontWeight: 600,
                  color: "rgba(247, 246, 242, 0.65)",
                }}
              >
                Split bills. Roast friends.
              </span>
            </div>

            <span
              style={{
                fontSize: 24,
                fontWeight: 800,
                letterSpacing: "0.04em",
                color: "#F04E23",
              }}
            >
              tabsmack.com
            </span>
          </div>
        </div>
      </div>
    );
  }
);
