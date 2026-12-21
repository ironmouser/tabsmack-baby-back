import "server-only";

import type { NextRequest } from "next/server";

interface Bucket {
  timestamps: number[];
}

const globalForRateLimit = globalThis as unknown as {
  tabsmackRateLimitBuckets: Map<string, Bucket> | undefined;
};

const buckets =
  globalForRateLimit.tabsmackRateLimitBuckets ?? new Map<string, Bucket>();

if (process.env.NODE_ENV !== "production") {
  globalForRateLimit.tabsmackRateLimitBuckets = buckets;
}

const MAX_BUCKETS = 5000;

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

/**
 * Bounded in-memory sliding-window rate limiter for single-instance deployments.
 */
export function checkKeyRateLimit(
  key: string,
  options: { limit: number; windowMs: number }
): { allowed: true } | { allowed: false; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - options.windowMs;

  if (buckets.size >= MAX_BUCKETS && !buckets.has(key)) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey) buckets.delete(oldestKey);
  }

  const bucket = buckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

  if (bucket.timestamps.length >= options.limit) {
    const oldestInWindow = bucket.timestamps[0] ?? now;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldestInWindow + options.windowMs - now) / 1000)
    );
    buckets.set(key, bucket);
    return { allowed: false, retryAfterSec };
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);
  return { allowed: true };
}

/**
 * Bounded in-memory sliding-window rate limiter keyed by prefix + client IP.
 */
export function checkRateLimit(
  req: NextRequest,
  options: { keyPrefix: string; limit: number; windowMs: number }
): { allowed: true } | { allowed: false; retryAfterSec: number } {
  const ip = getClientIp(req);
  return checkKeyRateLimit(`${options.keyPrefix}:${ip}`, options);
}
