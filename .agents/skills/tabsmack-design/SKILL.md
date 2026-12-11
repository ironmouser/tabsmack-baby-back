---
name: tabsmack-design
description: Enforces TabSmack's mobile-first receipt-paper and dark banter-theater visual design system.
---

# TabSmack Design System Skill

## Visual Identity
TabSmack blends a tactile, physical **thermal receipt aesthetic** for the bill with a high-contrast **dark comedy club stage** for the AI banter, powered by a native-feeling mobile web stack.

## Native Polish Stack
- **UI Primitives (`shadcn/ui`):** `drawer` (Vaul), `button`, `badge`, `switch`, `slider`, `separator`, and `sonner`.
- **Bottom Sheets (`Vaul`):** Use draggable Vaul `Drawer` sheets (`src/components/ui/drawer.tsx`) with top drag handles for `+ Guest QR` sharing, the `1-Turn Clap Back` composer, and the `Server Cheat Sheet` — never flat modals or full-page jumps.
- **Motion (`motion/react`):** Use `layoutId` spring pills for segmented controls, `AnimatePresence` spring pop-ins for friend claim chips and Banter Theater roasts, and spring scale/checkmark transitions on friend presence avatars.
- **Animated Currency (`@number-flow/react`):** Wrap all dynamic dollar amounts (totals, line items, individual shares, and Server Cheat Sheet rows) in `<NumberFlow format={{ style: "currency", currency: "USD" }} />` with `tabular-nums`.
- **Live Toasts (`Sonner`):** Global `<Toaster position="top-center" richColors />` in `src/app/layout.tsx` surfaces incoming SSE events (clap backs, cash roasts, diner joins) as crisp, swipeable top pills.

## Surface Layering & Color Tokens
- **Receipt Canvas (Base Background):** `#F7F6F2` (warm receipt paper)
- **Elevated Card Surface:** `#FFFFFF` with `rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06]` (avoid heavy gray 1px borders)
- **Banter Theater (Roast & Clap Back Container):** `#141416` with `#F7F6F2` text, `ring-1 ring-white/10 shadow-xl`
- **Primary Action Accent:** `#FF4D2E` (Smack Orange-Red — CTAs, active Smack Slider track, Clap Back button)
- **Settled / Paid Accent:** `#16A34A` (crisp green checkmarks & settled badges)
- **Muted Metadata:** `text-neutral-500` / `#6B6860`

## Typography & Tactile Touch Rules
- **Page & Card Titles:** `font-bold tracking-tight text-neutral-950`
- **Receipt & Section Micro-Labels:** `font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500`
- **Numbers & Prices:** ALWAYS apply `tabular-nums` (`font-variant-numeric: tabular-nums`) paired with `<NumberFlow>` so columns align and roll smoothly.
- **Touch Targets & Feedback:** Minimum `44px × 44px` hit area (`min-h-[44px]`) on all interactive rows, pills, toggles, and buttons, with `active:scale-[0.98] transition-transform duration-150`.

## Key Component Patterns
1. **Setup Screen:** `Itemized` vs. `Split Evenly` uses a Motion `layoutId` sliding pill; friend presence avatars use spring scale/checkmark badges; the 4-level Smack Slider (`Mild`, `Spicy`, `Ruthless`, `Unhinged`) uses `#FF4D2E` track styling, clear snap stops, and an animated vibe subtitle above the dominant `Launch Split` CTA and sticky `320×50` bottom ad slot.
2. **Pinned Banter Theater:** Pinned at the top of `/s/[slug]` in `#141416` with `ring-1 ring-white/10 shadow-xl`. Houses live roasts with spring entrances, `+ Guest QR` Vaul trigger, and `1-Turn Clap Back` Vaul trigger.
3. **Server Cheat Sheet:** Dedicated ultra-high-contrast Vaul Drawer (`#FFFFFF` surface, `22px+` bold `#000000` `tabular-nums` rows) listing each cardholder's Pre-Tip share + Main Card remainder for 2-second readability in a dim restaurant.
4. **Settlement & Ads:** P2P options (**Venmo**, **Cash App**, **Zelle**), **Paying Cash**, and **Card at Table** render as elevated interactive cards with `<NumberFlow>` amounts and `#16A34A` `Settled` badges. `SPONSORED` and `PARTNER OFFER` cards sit cleanly below primary totals/payment actions with subtle muted chrome.
