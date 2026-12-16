# TabSmack — AI Agent Instructions (GEMINI.md)

## Project Overview
TabSmack is a 100% mobile-first web app for splitting restaurant bills and generating real-time, AI-driven comedic roasts for close-friend groups. It is free for end users, requires zero login for diners, uses native `sms:` deep links (zero SMS API cost) + QR codes for distribution, and monetizes passively via web ads, dining affiliates, and $0.99 Stripe "Petty Collections" notices.

## Tech Stack (Strict)
- **Framework:** Next.js (App Router, TypeScript, `output: "standalone"`)
- **Styling:** Tailwind CSS (mobile-first)
- **Hosting & DB:** Railway (Web Service + PostgreSQL 16)
- **ORM:** Drizzle ORM (`drizzle-orm`, `postgres`, `drizzle-kit`)
- **Real-Time:** Server-Sent Events (SSE) via Next.js Route Handlers
- **AI / Vision:** DeepSeek V4.1 Flash (`deepseek/deepseek-v4.1-flash`) via OpenRouter (`openai` SDK in `src/lib/ai.ts`, `OPENROUTER_API_KEY`), non-reasoning mode (`reasoning: { enabled: false }`), US-hosted Zero Data Retention (ZDR) providers (`DeepInfra`, `Together`, `Baseten`), structured JSON + Zod validation for receipt OCR and comedy generation
- **Payments:** No in-app bill processing. Deep links to Venmo/Cash App, clipboard copy for Zelle, Cash confirmation, and At-Table Card "Server Cheat Sheet." Stripe Checkout ONLY for $0.99 "Petty Collections" consumables.

## Core Architecture Rules
1. **Server-Only DB Access:** Import `server-only` in `src/db/index.ts`. Never import Drizzle or `DATABASE_URL` in Client Components.
2. **Validate All AI Math:** DeepSeek V4.1 Flash (via OpenRouter) extracts receipt lines, tax, surcharges, and discounts, but **TypeScript always performs the final math** (proportional tax/tip, `qty > 1` expansion, and Main User remainder penny absorption).
3. **Zero Paid SMS:** Never integrate Twilio or paid SMS gateways. Build OS-aware `sms:` deep links on the client (`sms://open?addresses=...` for iOS, `sms:...?body=...` for Android).
4. **Skills Enforcement:**
   - Load `.agents/skills/tabsmack-comedy-writer/SKILL.md` for all roast, interrogation, and Clap Back prompts.
   - Load `.agents/skills/tabsmack-design/SKILL.md` for all UI components and layout decisions.
   - Load `.agents/skills/railway-drizzle-practices/SKILL.md` before writing schema changes or migrations.
5. **Contextual Ad Routing:** During receipt OCR, extract lightweight context tags (`cuisine`, `has_alcohol`, `ticket_size`) and pass them to `src/config/offers.ts` so ad and affiliate slots only render dining, rideshare, or cuisine-matched offers—never uncategorized generic banners.
6. **Mandatory Bilingual Content Parity (`en` + `es`):** TabSmack is fully localized in English (`en`) and Spanish (`es`). **Every future change** to UI strings, labels, buttons, toasts, SMS templates, legal pages, comedy prompts, persona metadata/voice previews, or contextual affiliate offers **MUST be added or updated in BOTH English (`en`) and idiomatic Spanish (`es`)** at the same time (`src/lib/i18n.ts`, `src/lib/personas.ts`, `src/lib/personas-server.ts`, `src/lib/receipt-ocr.ts`, `src/config/offers.ts`, `src/app/privacy/page.tsx`, `src/app/terms/page.tsx`). Never introduce hardcoded single-language UI copy.
7. **No Em-Dashes in Static Text or AI Chat Text:** Never use em-dashes (`—`) in any static UI copy, legal text, persona copy, or AI-generated chat/roast prompts and responses. Always use alternate punctuation (commas, periods, colons, parentheses, or ellipses `...`) so written text reads naturally and does not look AI-generated.

## Commands
- `npm run dev` — Start local Next.js dev server on **port 2000** (`http://localhost:2000`)
- `npm run db:generate` — Generate Drizzle SQL migrations
- `npm run db:migrate` — Apply migrations (also configured as Railway Pre-deploy Command)
- `npm run lint && npm run build` — Verify types and production standalone build
