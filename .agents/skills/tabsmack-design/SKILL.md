---
name: tabsmack-design
description: Enforces TabSmack's mobile-first Threads / IG Reels-inspired warm off-white, crisp card, and dark media visual design system.
---

# TabSmack Design System Skill

## Visual Identity & Brand Assets
TabSmack pairs a breathable, high-contrast **Threads-inspired warm off-white canvas** (`#FAF9F6`) with crisp `#FFFFFF` cards (`1px solid #EBE8E2`), **TabSmack Red** (`#D92D20`) headers, **Vibrant Coral-Orange** (`#F04E23`) high-priority CTAs, near-black (`#111111`) primary controls, and **IG Reels-inspired dark charcoal glassmorphic cards** (`#18181B` -> `#27272A`) for audio players, RoastReels/SmackShots studio, and media overlays.

- **Canonical Logos (`public/logos/`):**
  - Primary header/hero logo: `/logos/logo-default-full-color.png` (`1908x868`), rendered via `next/image` with `priority` on primary headers.
  - Compact mark (mobile breadcrumb bar, badges, QR code center mark): `/logos/icon-small-single-color.png` (`436x412`) or `/logos/icon-small-white-on-coral.svg`.
  - Additional variants available: `icon-full-color.png`, `icon-single-color.png`, `logo-single-color.png`, `logo-text-only-full-color.png`.
- **Favicons & PWA Manifest (`public/favicons/`):**
  - Configured in `src/app/layout.tsx` via `manifest: "/favicons/site.webmanifest"`, `icons.icon` (`favicon.ico`, `16x16`, `32x32`, `96x96`), `icons.apple` (`apple-touch-icon.png` + `120x120`, `152x152`, `167x167`, `180x180`), and `viewport.themeColor: "#D92D20"`.

## Native Polish Stack
- **UI Primitives (`shadcn/ui`):** `drawer` (Vaul), `button`, `badge`, `switch`, `slider`, `separator`, and `sonner`.
- **Bottom Sheets (`Vaul`):** Use draggable Vaul `Drawer` sheets (`src/components/ui/drawer.tsx`) with top drag handles for `+ Guest QR` sharing, the `1-Turn Clap Back` composer, and the full-screen `Server Cheat Sheet`.
- **Motion (`motion/react`):** Use `layoutId` spring pills for the `#111111` segmented control, `AnimatePresence` spring pop-ins for circular friend claim chips and Banter Theater roasts, and smooth CSS `grid-rows` / Motion height transitions for collapsible sections.
- **Animated Currency (`@number-flow/react`):** Wrap all dynamic dollar amounts (totals, line items, individual shares, and Server Cheat Sheet rows) in `<NumberFlow format={{ style: "currency", currency: "USD" }} />` with `tabular-nums`.
- **Live Toasts (`Sonner`):** Global `<Toaster position="top-center" richColors />` in `src/app/layout.tsx` surfaces incoming SSE events as crisp, swipeable top pills.

## Color Palette & Surface Tokens
- **Brand Header / Primary Accent:** TabSmack Red `#D92D20` (hover `#E5392A`)
- **Vibrant Coral-Orange CTA:** `#F04E23` for high-priority CTAs (`Text the Table`, `Interrogate`, `Play`, `Build RoastReel`)
- **App Canvas Background:** `#FAF9F6` (or `#F6F5F1` subtle warm tint) — avoid stark cold `#FFFFFF` page backgrounds
- **Elevated Cards:** `#FFFFFF` with `border: 1px solid #EBE8E2`, generous `16px–20px` border radius (`rounded-2xl` / `rounded-[20px]`), and ultra-light elevation (`shadow-[0_1px_3px_rgba(24,24,27,0.04)]`) — no heavy drop shadows or redundant nested gray boxes
- **Segmented Track / Soft Warm Fill:** `#EFECE6` (segmented control track, inactive chips) and `#F5F3EF` (Threads-style borderless message blocks)
- **Primary Dark Controls:** `#111111` for active segmented tabs (`Claim & Roast`) and sticky bottom CTAs (`PROCEED TO SETTLE UP`)
- **Rich Media / Audio Surfaces:** Dark charcoal glassmorphic card (`bg-gradient-to-br from-[#18181B] to-[#27272A]` with `border border-white/10`, `rounded-[20px]`) for audio players, Reels/SmackShots studio, and media overlays
- **Unclaimed / Alert Surface:** Soft red-tinted bar `#FEF2F2` with `#D92D20` text and `#F04E23` pill CTA
- **Settled / Paid Accent:** `#16A34A` (crisp green `✓ PAID` and `Settled` badges)
- **Dividers:** Clean horizontal hairline dividers `#F0EDE8`

## Typography & Spacing Rules
- **Font Family:** Clean geometric sans-serif (`Inter`) across all UI text, headings, micro-labels, and `tabular-nums` prices.
- **Hierarchy:**
  - Section headers: `18px–20px`, `font-bold` (`700`), `tracking-tight`, `#18181B`
  - Body text: `14px–15px`, `leading-[1.45]`, `#18181B`
  - Muted metadata: `12px`, `#71717A`
- **De-clutter:** Remove redundant nested borders. Use clean horizontal dividers (`#F0EDE8`) and generous padding (`16px` card padding, `12px–16px` vertical rhythm) so every screen feels breathable like Threads.
- **Pills & Chips:** Use `rounded-full` pills for status badges, diner selectors, and reaction counts.
- **Avatar Scroll Containers:** Always add `pt-2 px-1 pb-1` inside horizontal `overflow-x-auto` avatar rows so `ring-2` borders and top-right badges are never clipped.
- **Touch Targets & Feedback:** Minimum `44px` hit area (`min-h-[44px]`) on all interactive rows, pills, avatars, and buttons, with `active:scale-[0.98] transition-transform duration-150`.
- **Safe Area:** Always respect `env(safe-area-inset-bottom)` on sticky bottom CTAs and drawers (`pb-[max(0.75rem,env(safe-area-inset-bottom))]`).
- **Mandatory Bilingual UI Parity (`en` + `es`):** Never hardcode English-only copy in components. Pull all user-facing strings from `useLocale()` (`src/lib/i18n.ts`) and always add/update both `en` and `es` translations together. Never use em-dashes (`—`) in static UI copy or AI text.

## Key Component Patterns
1. **Top Bar & Segmented Navigation:**
   - Compact TabSmack Red (`#D92D20`) bar with `TS` receipt logo, restaurant name + table code (`MCDONALD'S • #E5...`), `EN | ES` pill switch, and white `Guest QR` pill button.
   - Full-width segmented pill bar (`Claim & Roast` | `Settle Up` | `Summary`) on `#EFECE6` track with solid `#111111` active pill.
2. **Compact Table Invite Strip:**
   - Single-row `#FFFFFF` card (`border-[#EBE8E2]`, `rounded-2xl`) with invite icon, `TABLE INVITE / Invite Table`, `#F04E23` `Text the Table` pill button, and overlapping circular diner avatars with count badge.
3. **Table Banter (Collapsible, Collapsed by Default):**
   - **Collapsed State (Default on Load):** Sleek tappable header bar (`Table Banter` on left; `● Live Audio Roast Feed`, `Chat (N)` pill badge, and rotating chevron on right). Tapping anywhere on the header bar smoothly expands/collapses the body.
   - **Expanded State:**
     - **Dark Media Audio Player Card (`#18181B` -> `#27272A`):** Optional `18+ EXPLICIT AUDIO • Check Volume` top pill, prominent circular `#F04E23` Play button, `Play Table Roast` label, clean audio waveform graphic + duration, and bottom translucent dark utility pills (`🔥`, `💀`, `🏆 Awards`, `SmackShot / Reel`, `Share`).
     - **Threads-Style Roast Feed:** Circular persona avatars on left, bold author name + metadata above, soft warm-tinted `#F5F3EF` borderless message blocks.
     - **Full-Width Clap Back CTA:** Outlined white pill/rounded button directly below the feed (`💬 Clap Back at [Persona Name]`).
4. **Claim Your Items & Receipt Card:**
   - Section header (`Claim Your Items` + `[Restaurant Name] Receipt`), horizontal scrollable diner pills (`rounded-full`, active `#D92D20` border + `You` micro-badge, `+ Add Diner`), crisp `#FFFFFF` itemized receipt card with `#FEF2F2` Unclaimed Alert Banner + `#F04E23` `Interrogate` pill, 2-line items with claimed diner chips or soft red `Tap to Claim` pill + `Table Split` button, `#F0EDE8` totals footer, and sticky `#111111` bottom CTA (`PROCEED TO SETTLE UP ($XX.XX) →`).
5. **Settle Up & Summary:**
   - Same `#FAF9F6` canvas, `#FFFFFF` cards with `1px solid #EBE8E2`, `#F0EDE8` dividers, `#111111` / `#F04E23` pill buttons, and `Server Cheat Sheet` high-contrast drawer.
