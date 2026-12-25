"use client";

import { forwardRef } from "react";

export interface RoastReelBackdropProps {
  restaurantName: string;
  photoUrl: string | null;
  stampText?: string;
  attributionText?: string;
}

/**
 * Locked 9:16 (`1080px × 1920px`) clean background PNG (`bg_9x16.png`) for RoastReels.
 * - Subtle restaurant pill placed below the top 250px safe zone (`paddingTop: 268px`).
 * - Subtle low-opacity `Roasted by TabSmack.com` attribution tucked in the bottom-right safe area (`paddingBottom: 344px`).
 * - Darkened center/lower-middle scrim so FFmpeg burned-in `.ass` kinetic captions pop.
 * - Contains ZERO baked-in quote text.
 */
export const RoastReelBackdrop = forwardRef<
  HTMLDivElement,
  RoastReelBackdropProps
>(function RoastReelBackdrop(
  {
    restaurantName,
    photoUrl,
    attributionText = "Roasted by TabSmack.com",
  },
  ref
) {
  return (
    <div
      ref={ref}
      style={{
        width: 1080,
        height: 1920,
        fontFamily:
          'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      }}
      className="relative flex flex-col justify-between overflow-hidden bg-[#18181B] text-[#FAF9F6] select-none"
    >
      {photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photoUrl}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(circle at 50% 30%, rgba(255,77,46,0.3) 0%, rgba(20,20,22,0.95) 55%, #0B0B0D 100%)",
          }}
        >
          {/* Decorative Receipt Backdrop Frame */}
          <div
            style={{
              position: "absolute",
              top: 430,
              left: "50%",
              transform: "translateX(-50%) rotate(-2deg)",
              width: 780,
              borderRadius: 42,
              border: "2px dashed rgba(247,246,242,0.14)",
              background: "rgba(247,246,242,0.03)",
              padding: "56px 60px",
            }}
          >
            <div
              style={{
                fontSize: 26,
                fontWeight: 800,
                letterSpacing: "0.18em",
                textTransform: "uppercase",
                color: "rgba(247,246,242,0.24)",
                textAlign: "center",
              }}
            >
              {restaurantName}
            </div>
            <div
              style={{
                marginTop: 36,
                borderTop: "2px dashed rgba(247,246,242,0.1)",
                paddingTop: 32,
                display: "flex",
                flexDirection: "column",
                gap: 24,
              }}
            >
              {[82, 65, 90, 58, 74].map((w, idx) => (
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
                      height: 16,
                      width: `${w}%`,
                      borderRadius: 999,
                      background: "rgba(247,246,242,0.07)",
                    }}
                  />
                  <span
                    style={{
                      height: 16,
                      width: 84,
                      borderRadius: 999,
                      background: "rgba(255,77,46,0.15)",
                    }}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* High-Contrast Center & Lower-Middle Scrim for Kinetic Captions */}
      <div
        className="absolute inset-0"
        style={{
          background: photoUrl
            ? "linear-gradient(180deg, rgba(10,10,12,0.58) 0%, rgba(10,10,12,0.34) 24%, rgba(10,10,12,0.78) 54%, rgba(10,10,12,0.88) 78%, rgba(10,10,12,0.72) 100%)"
            : "linear-gradient(180deg, rgba(10,10,12,0.28) 0%, rgba(10,10,12,0.68) 56%, rgba(10,10,12,0.88) 100%)",
        }}
      />

      {/* Top Safe-Zone Restaurant Pill (strictly below top 250px) */}
      <div
        className="relative z-10 flex justify-end"
        style={{ paddingTop: 268, paddingLeft: 64, paddingRight: 64 }}
      >
        <div
          style={{
            maxWidth: 480,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            borderRadius: 999,
            background: "rgba(247, 246, 242, 0.12)",
            border: "1.5px solid rgba(255, 255, 255, 0.14)",
            padding: "12px 26px",
            fontSize: 22,
            fontWeight: 700,
            color: "#FAF9F6",
          }}
        >
          {restaurantName}
        </div>
      </div>

      {/* Bottom Safe-Zone Subtle Attribution (strictly above bottom 320px) */}
      <div
        className="relative z-10 flex justify-end"
        style={{ paddingBottom: 344, paddingLeft: 64, paddingRight: 64 }}
      >
        <span
          style={{
            fontSize: 24,
            fontWeight: 400,
            letterSpacing: "0.02em",
            color: "rgba(255, 255, 255, 0.38)",
          }}
        >
          {attributionText}
        </span>
      </div>
    </div>
  );
});
