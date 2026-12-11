---
name: railway-drizzle-practices
description: Enforces Next.js App Router, Drizzle ORM, and Railway PostgreSQL best practices for TabSmack.
---

# Railway + Drizzle ORM Best Practices

## Database Connection (`src/db/index.ts`)
- Always add `import "server-only";` at line 1 of `src/db/index.ts`.
- Use the `postgres` (`postgres.js`) driver with `DATABASE_URL` injected by Railway's internal network.
- Cache the `db` instance on `globalThis` in development to prevent connection exhaustion during Next.js HMR.

## Migrations Workflow
- **Local Dev:** Run `npx drizzle-kit generate` after editing `src/db/schema.ts`, then `npx drizzle-kit migrate`.
- **Production (Railway):** NEVER run `drizzle-kit push` in production. Configure Railway's **Pre-deploy Command** to `npx drizzle-kit migrate` so SQL migrations apply safely before traffic shifts.

## Query & Transaction Safety
- Store all monetary values as **integer cents** (`integer("price_cents")`), never floats or `real`.
- Inside `db.transaction(async (tx) => { ... })`, execute every query on `tx`, never the global `db`.
- Pass explicit `null` when clearing nullable columns in `.set()` (Drizzle ignores `undefined`).

## Real-Time SSE on Railway
- Set `export const dynamic = "force-dynamic";` on the SSE Route Handler (`src/app/api/receipts/[slug]/stream/route.ts`).
- Include headers: `Content-Type: text/event-stream`, `Cache-Control: no-cache, no-transform`, and `Connection: keep-alive`.
- Send a `: keepalive\n\n` comment every 25 seconds to prevent proxy timeouts.
