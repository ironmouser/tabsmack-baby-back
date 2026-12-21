import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { feedback } from "@/db/schema";
import { getCopy, normalizeLocale } from "@/lib/i18n";
import { checkKeyRateLimit, getClientIp } from "@/lib/rate-limit";

const MAX_BODY_BYTES = 2048;
const FEEDBACK_RATE_LIMIT = 3;
const FEEDBACK_RATE_WINDOW_MS = 60 * 60 * 1000;

function sanitizeComment(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  // Strip null bytes and non-printable control characters while preserving \n and \r.
  return raw.replace(/[\x00-\x09\x0B\x0C\x0E-\x1F\x7F]/g, "").trim();
}

const FeedbackSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z
    .preprocess(
      sanitizeComment,
      z.string().max(500).optional().nullable()
    )
    .transform((val) => (val && val.length > 0 ? val : null)),
  source: z.enum(["menu", "summary_screen"]),
  locale: z.enum(["en", "es"]),
  theme: z.enum(["dark", "light"]),
  tableId: z
    .string()
    .trim()
    .max(64)
    .optional()
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null)),
  website: z.string().optional(),
});

function getIpSalt(): string {
  const salt =
    process.env.FEEDBACK_IP_SALT?.trim() ||
    process.env.NEXTAUTH_SECRET?.trim();
  if (salt) return salt;
  if (process.env.NODE_ENV !== "production") {
    return "tabsmack-dev-only-feedback-salt";
  }
  throw new Error(
    "FEEDBACK_IP_SALT or NEXTAUTH_SECRET environment variable is required in production"
  );
}

function hashIp(ip: string): string {
  return crypto
    .createHash("sha256")
    .update(`${ip}:${getIpSalt()}`)
    .digest("hex");
}

function normalizeOrigin(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    return new URL(raw).origin.toLowerCase();
  } catch {
    return null;
  }
}

function isAllowedOrigin(req: NextRequest): boolean {
  if (process.env.NODE_ENV !== "production") {
    return true;
  }

  const allowedOrigins = new Set<string>();
  const appUrlOrigin = normalizeOrigin(process.env.NEXT_PUBLIC_APP_URL);
  if (appUrlOrigin) allowedOrigins.add(appUrlOrigin);

  const nextAuthOrigin = normalizeOrigin(process.env.NEXTAUTH_URL);
  if (nextAuthOrigin) allowedOrigins.add(nextAuthOrigin);

  const host =
    req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    req.headers.get("host")?.trim();
  if (host) {
    const proto =
      req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
    const hostOrigin = normalizeOrigin(`${proto}://${host}`);
    if (hostOrigin) allowedOrigins.add(hostOrigin);
  }

  if (allowedOrigins.size === 0) {
    return false;
  }

  const requestOrigin =
    normalizeOrigin(req.headers.get("origin")) ||
    normalizeOrigin(req.headers.get("referer"));

  if (!requestOrigin) {
    return false;
  }

  return allowedOrigins.has(requestOrigin);
}

export async function POST(req: NextRequest) {
  try {
    if (!isAllowedOrigin(req)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const contentLengthHeader = req.headers.get("content-length");
    if (contentLengthHeader) {
      const contentLength = Number(contentLengthHeader);
      if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
        return NextResponse.json(
          { error: "Payload too large" },
          { status: 413 }
        );
      }
    }

    const rawBody = await req.text();
    if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
      return NextResponse.json(
        { error: "Payload too large" },
        { status: 413 }
      );
    }

    let jsonBody: unknown;
    try {
      jsonBody = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    if (
      typeof jsonBody === "object" &&
      jsonBody !== null &&
      "website" in jsonBody &&
      typeof (jsonBody as { website?: unknown }).website === "string" &&
      (jsonBody as { website: string }).website.trim().length > 0
    ) {
      return NextResponse.json({ ok: true }, { status: 200 });
    }

    const parsed = FeedbackSchema.safeParse(jsonBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid feedback payload",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { rating, comment, source, locale, theme, tableId } = parsed.data;
    const ipHash = hashIp(getClientIp(req));
    const copy = getCopy(normalizeLocale(locale));

    const ipRate = checkKeyRateLimit(`feedback:ip:${ipHash}`, {
      limit: FEEDBACK_RATE_LIMIT,
      windowMs: FEEDBACK_RATE_WINDOW_MS,
    });
    if (!ipRate.allowed) {
      return NextResponse.json(
        {
          errorKey: "rateLimited",
          error: copy.feedback.rateLimitedError,
        },
        {
          status: 429,
          headers: { "Retry-After": String(ipRate.retryAfterSec) },
        }
      );
    }

    if (tableId) {
      const tableRate = checkKeyRateLimit(`feedback:table:${tableId}`, {
        limit: FEEDBACK_RATE_LIMIT,
        windowMs: FEEDBACK_RATE_WINDOW_MS,
      });
      if (!tableRate.allowed) {
        return NextResponse.json(
          {
            errorKey: "rateLimited",
            error: copy.feedback.rateLimitedError,
          },
          {
            status: 429,
            headers: { "Retry-After": String(tableRate.retryAfterSec) },
          }
        );
      }
    }

    const rawUserAgent = req.headers.get("user-agent")?.trim() ?? null;
    const userAgent = rawUserAgent ? rawUserAgent.slice(0, 256) : null;

    await db.insert(feedback).values({
      rating,
      comment,
      source,
      locale,
      theme,
      userAgent,
      tableId,
      ipHash,
    });

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    console.error("[POST /api/feedback] Error:", error);
    return NextResponse.json(
      { error: "Failed to save feedback" },
      { status: 500 }
    );
  }
}
