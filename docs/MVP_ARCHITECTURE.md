# TabSmack — MVP Architecture (Railway + Next.js)

## 1. System Topology
- **Single Railway Project:** Hosts the Next.js standalone container and a managed PostgreSQL 16 instance connected over Railway's private network (`DATABASE_URL`).
- **Pre-Deploy Migrations:** Railway runs `npx drizzle-kit migrate` automatically before deploying new builds.
- **Image Handling:** Receipt photos are uploaded via `<input type="file" accept="image/*" capture="environment">`, processed in-memory by **DeepSeek V4.1 Flash** (`deepseek/deepseek-v4.1-flash`) via OpenRouter (`src/lib/ai.ts`), and discarded after line items are persisted (zero storage cost for MVP).
- **AI & Privacy Routing:** All OpenRouter calls use `OPENROUTER_API_KEY` (with optional `AI_OCR_MODEL` and `AI_ROAST_MODEL` overrides defaulting to `deepseek/deepseek-v4.1-flash`), disable reasoning (`reasoning: { enabled: false }`) for ~1–2s table latency, and enforce US-hosted Zero Data Retention (`provider: { only: ["DeepInfra", "Together", "Baseten"], data_collection: "deny", zdr: true, allow_fallbacks: false }`).

## 2. Database Schema (`src/db/schema.ts`)
- **`users`** (Main Users only — lightweight HTTP-only session cookie):
  - `id`, `name`, `venmo_handle`, `cashapp_handle`, `zelle_contact`, `created_at`
- **`groups`**:
  - `id`, `owner_id` (FK → `users`), `name` (e.g., "Friday Crew"), `created_at`
- **`group_members`**:
  - `id`, `group_id` (FK → `groups`), `first_name`, `phone`, `cash_payment_count` (int, default 0), `created_at`
- **`receipts`**:
  - `id`, `slug` (short URL code, e.g., `x8k2p`), `owner_id`, `group_id` (nullable), `restaurant_name`, `subtotal_cents`, `tax_cents`, `surcharge_cents`, `discount_cents`, `tip_percent`, `has_auto_gratuity` (bool), `split_mode` (`'itemized' | 'even'`), `smack_level` (`1 | 2 | 3 | 4`), `status` (`'open' | 'settled'`), `cuisine`, `has_alcohol`, `ticket_size`, `created_at`
- **`receipt_diners`**:
  - `id`, `receipt_id`, `group_member_id` (nullable), `first_name`, `payment_method` (`'venmo' | 'cashapp' | 'zelle' | 'cash' | 'card' | null`), `payment_status` (`'unpaid' | 'pending' | 'paid'`), `clap_back_used` (bool, default false)
- **`line_items`**:
  - `id`, `receipt_id`, `name`, `price_cents` (already expanded so `qty > 1` becomes individual rows), `is_shared_evenly` (bool, default false)
- **`item_claims`**:
  - `id`, `line_item_id`, `diner_id` (composite unique)
- **`banter_events`** (Shared Table Feed):
  - `id`, `receipt_id`, `type` (`'table_roast' | 'cash_roast' | 'unclaimed_interrogation' | 'clap_back' | 'mic_drop'`), `author_name`, `content`, `created_at`

## 3. Core Flows & API Routes
1. **`POST /api/receipts/scan`**:
   - Accepts receipt image → sends base64 `image_url` to `deepseek/deepseek-v4.1-flash` via OpenRouter (`src/lib/ai.ts`) with `response_format: { type: "json_object" }` and Zod schema validation.
   - Extraction & math rules: expand `qty > 1` into separate unit rows, preserve negative discount lines, separate mandatory surcharges (e.g., Kitchen Fee) into `surcharge_cents`, detect `has_auto_gratuity`, and extract contextual ad tags (`cuisine`, `has_alcohol`, `ticket_size`). TypeScript performs all final math.
2. **`GET /api/receipts/[slug]/stream` (SSE)**:
   - Streams live updates (`claim_toggled`, `item_shared_toggled`, `diner_joined`, `payment_updated`, `banter_posted`) to all phones at the table.
3. **Proxy Claiming & Unclaimed Interrogation**:
   - Main User can select any `diner_id` to claim items on their behalf.
   - Main User can trigger `POST /api/receipts/[slug]/interrogate` when unclaimed items remain; OpenRouter (`deepseek/deepseek-v4.1-flash`) posts an interrogation roast to `banter_events`.
4. **Settlement & Server Cheat Sheet**:
   - **P2P / Cash:** `Food + Proportional Tax/Surcharge + Tip`. Tapping `cash` immediately triggers a `cash_roast` and increments `cash_payment_count`.
   - **Card at Table:** `Food + Proportional Tax/Surcharge` (**Pre-Tip**, unless `has_auto_gratuity === true`).
   - **Main User Card Remainder:** `Grand Total - Sum(Other Card Payers)` so rounding pennies never break POS settlement.
   - **Card Limit Warning:** If 5+ diners pick `card`, display a warning/roast about restaurant card limits.
5. **Monetization Hooks**:
   - Programmatic web ad container below the itemized total on `/s/[slug]` routed via `src/config/offers.ts`.
   - Self-serve dining cashback/credit card affiliate card on the "All Settled" summary view.
   - `POST /api/collections/checkout`: Stripe Checkout ($0.99) for generating a shareable "Petty Collections" notice for unpaid diners.
