---
name: tabsmack-design
description: Enforces TabSmack's mobile-first receipt-paper and dark banter-theater visual design system.
---

# TabSmack Design System Skill

## Visual Identity & Brand Assets
TabSmack pairs a clean, editorial **warm receipt-paper canvas** (`#F7F6F2`) with a high-contrast **dark comedy club stage** (`#141416`) for AI roasts, crisp `#FFFFFF` receipt & settlement cards, and `#FF4D2E` Smack Orange-Red accents.

- **Canonical Logos (`public/logos/`):**
  - Primary header/hero logo: `/logos/logo-default-full-color.png` (`1908x868`), rendered via `next/image` with `priority` on primary headers.
  - Compact mark (mobile breadcrumb bar, badges, QR code center mark): `/logos/icon-small-single-color.png` (`436x412`).
  - Additional variants available: `icon-full-color.png`, `icon-single-color.png`, `logo-single-color.png`, `logo-text-only-full-color.png`.
- **Favicons & PWA Manifest (`public/favicons/`):**
  - Configured in `src/app/layout.tsx` via `manifest: "/favicons/site.webmanifest"`, `icons.icon` (`favicon.ico`, `16x16`, `32x32`, `96x96`), `icons.apple` (`apple-touch-icon.png` + `120x120`, `152x152`, `167x167`, `180x180`), and `viewport.themeColor: "#FF4D2E"`.

## Native Polish Stack
- **UI Primitives (`shadcn/ui`):** `drawer` (Vaul), `button`, `badge`, `switch`, `slider`, `separator`, and `sonner`.
- **Bottom Sheets (`Vaul`):** Use draggable Vaul `Drawer` sheets (`src/components/ui/drawer.tsx`) with top drag handles for `+ Guest QR` sharing, the `1-Turn Clap Back` composer, and the full-screen `Server Cheat Sheet`.
- **Motion (`motion/react`):** Use `layoutId` spring pills for the `#FF4D2E` segmented control, `AnimatePresence` spring pop-ins for circular friend claim chips and Banter Theater roasts, and spring scale + `#141416` checkmark transitions on friend presence avatars.
- **Animated Currency (`@number-flow/react`):** Wrap all dynamic dollar amounts (totals, line items, individual shares, and Server Cheat Sheet rows) in `<NumberFlow format={{ style: "currency", currency: "USD" }} />` with `tabular-nums`.
- **Live Toasts (`Sonner`):** Global `<Toaster position="top-center" richColors />` in `src/app/layout.tsx` surfaces incoming SSE events as crisp, swipeable top pills.

## Surface Layering & Color Tokens
- **Receipt Canvas (Base Background):** `#F7F6F2` (warm receipt paper)
- **Elevated Card Surface:** `#FFFFFF` with `rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06]`
- **Muted / Secondary Surface:** `#EAE8E1` (segmented control track, inactive avatar/chip fills) and `#F2F0EA` (partner offer chrome)
- **Banter Theater (Roast Container):** `#141416` with `#F7F6F2` text, `rounded-2xl ring-1 ring-white/10 shadow-lg`
- **Primary Action Accent:** `#FF4D2E` (Smack Orange-Red — active group chips, active split-mode pill, Smack Slider track/thumb, `LAUNCH SPLIT →`, `1 CLAP BACK LEFT` pill)
- **Settled / Paid Accent:** `#16A34A` (crisp green `✓ PAID` and `Settled` badges)
- **Muted Metadata:** `text-neutral-500` / `#6B6860`

## Typography Scale & Tactile Rules
- **Font Family:** Clean geometric sans-serif (`Inter`) across all UI text, headings, micro-labels, and `tabular-nums` prices (avoid monospace overrides on labels and prices).
- **Warm Color Contrast:** Primary ink `#141416`, warm muted labels `#6B6860`, secondary/inactive `#9C988F`.
- **App Wordmark (Setup Header):** `text-xl font-black tracking-[0.04em] uppercase text-[#141416]` with centered `SETUP NEW SPLIT` subtitle in `text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6860]`.
- **Top Breadcrumb Header (Live & Settle):** Centered `text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6B6860]` (`TABSMACK • [GROUP] • #[SLUG]`) above a subtle hairline `border-b border-black/[0.08]`.
- **Section Micro-Labels:** `text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B6860]`
- **Card Titles:** `text-[18px] font-extrabold tracking-tight text-[#141416]` (e.g., `SERVER CHEAT SHEET`)
- **Receipt Item Names & Prices:** `text-[14px] font-medium text-[#141416]` with `tabular-nums` prices; receipt totals `text-[15px] font-bold tabular-nums`.
- **Avatar Scroll Containers:** Always add `pt-2 px-1 pb-1` inside horizontal `overflow-x-auto` avatar rows so `ring-2` borders and top-right checkmark badges are never clipped.
- **Touch Targets & Feedback:** Minimum `44px` hit area (`min-h-[44px]`) on all interactive rows, pills, avatars, and buttons, with `active:scale-[0.98] transition-transform duration-150`.
- **Mandatory Bilingual UI Parity (`en` + `es`):** Never hardcode English-only copy in components. Pull all user-facing strings from `useLocale()` (`src/lib/i18n.ts`) and always add/update both `en` and `es` translations together. Ensure buttons, segmented pills, and badges accommodate slightly longer Spanish labels without clipping or layout shift.

## Key Component Patterns
1. **Setup Screen:** Centered `TABSMACK / SETUP NEW SPLIT` editorial header directly on `#F7F6F2` (no heavy hero box). Sections flow cleanly on the canvas: `SELECT GROUP` pill chips (`#FF4D2E` active), `WHO'S HERE TONIGHT?` horizontal circular avatars (`2px` `#141416` ring + top-right `#141416` checkmark badge), pill `SPLIT MODE` segmented control (`#FF4D2E` sliding pill), 4-stop `SMACK SLIDER` with `#FF4D2E` track and centered 2-line comedian-energy subtitle, dominant `LAUNCH SPLIT →` CTA, and sticky bottom `AD` strip.
2. **Live Split & Banter Theater:** Top breadcrumb bar + `#141416` `TABLE ROAST` card with inline `#FF4D2E` `1 CLAP BACK LEFT` button. Below it, `#FFFFFF` itemized receipt card with 2-line item rows (item name + price on top; compact circular initial chips + `👥 Table Split` pill badge below), dashed totals block, and `SPONSORED` native ad card.
3. **Settlement & Server Cheat Sheet:** Inline `SERVER CHEAT SHEET` card (`#FFFFFF`) listing cardholders + `(Main Card - Remainder)` with green `✓ PAID` micro-badge and a button to expand into the ultra-high-contrast `24px+` `#000000` Vaul Drawer for dim restaurants. Below it: `SETTLE UP WITH [HOST]` elevated payment rows (**Venmo**, **Cash App**, **Zelle**, **Paying Cash**, **Card at Table**), muted `PARTNER OFFER` card with `Compare →` pill, and sticky/bottom `X of Y Settled • $Total` status bar.
