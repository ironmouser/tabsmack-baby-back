---
name: tabsmack-design
description: Enforces TabSmack's mobile-first receipt-paper and dark banter-theater visual design system.
---

# TabSmack Design System Skill

## Visual Identity
TabSmack blends a tactile, physical **thermal receipt aesthetic** for the bill with a high-contrast **dark comedy club stage** for the AI banter.

## Color Tokens
- **Receipt Canvas (Primary Background):** `#F7F6F2` (warm receipt paper)
- **Card Surface:** `#FFFFFF` with `1px solid #E5E2D9` borders
- **Banter Theater (Roast & Clap Back Container):** `#141416` (deep charcoal/black) with `#F7F6F2` text
- **Primary Action Accent:** `#FF4D2E` (Smack Orange-Red — CTAs, active Smack Slider, Clap Back button)
- **Settled / Paid Accent:** `#16A34A` (crisp green checkmarks)
- **Muted Metadata:** `#6B6860`

## Typography & Alignment
- **Numbers & Prices:** ALWAYS apply `tabular-nums` (`font-variant-numeric: tabular-nums`) on every dollar amount, tax line, and split total so columns align cleanly.
- **Receipt Header:** Monospace uppercase accent (`font-mono tracking-wider uppercase text-xs`) for restaurant name, date, and receipt slug.
- **Touch Targets:** Minimum `44px × 44px` height on all item-claim rows, `👥 Table Split` toggles, and payment buttons for dim-restaurant thumb usability.

## Key Component Patterns
1. **Shared Banter Theater:** Pinned at the top of `/s/[slug]` in `#141416`. Shows the Table Roast, live Cash/Interrogation roasts, and stacked 3-line Clap Back exchanges. When scrolled past, show a compact floating pill (`🔥 [Name] clapped back — Tap to view`).
2. **Server Cheat Sheet:** Full-screen, ultra-high-contrast modal (`#FFFFFF` background, `#000000` 24px+ bold text) listing `[Cardholder Name] — $[Pre-Tip Amount]` and `[Main Card (Remainder)] — $[Remainder]` so a server can read it in a dark restaurant in 2 seconds.
3. **Ad & Affiliate Placement:** Keep programmatic ad containers visually separated below the itemized total with a subtle `Sponsored` label so they never interfere with claiming items or tapping payment buttons.
