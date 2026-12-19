import "server-only";

import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { accounts, users, verificationTokens } from "@/db/schema";
import type { AuthSession, AuthUser } from "./auth-shared";

export const SESSION_MAX_AGE_SECONDS = 24 * 60 * 60; // 24 hours
export const SESSION_UPDATE_AGE_SECONDS = 15 * 60; // 15 minutes
export const OAUTH_STATE_COOKIE_NAME = "tabsmack.oauth-state";

export function getSessionCookieName(): string {
  return process.env.NODE_ENV === "production"
    ? "__Secure-tabsmack.session-token"
    : "tabsmack.session-token";
}

function getAuthSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV !== "production") {
    return "tabsmack-dev-only-secret-change-in-production";
  }
  throw new Error("NEXTAUTH_SECRET environment variable is required in production");
}

function normalizeBaseUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim().replace(/\/$/, "");
  if (!trimmed) return null;
  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : trimmed.startsWith("localhost") || trimmed.startsWith("127.0.0.1")
      ? `http://${trimmed}`
      : `https://${trimmed}`;
  try {
    return new URL(withProtocol).origin;
  } catch {
    return null;
  }
}

export function getBaseUrl(requestUrl?: string): string {
  const fromNextAuth = normalizeBaseUrl(process.env.NEXTAUTH_URL);
  if (fromNextAuth) return fromNextAuth;

  const fromPublicUrl = normalizeBaseUrl(process.env.NEXT_PUBLIC_APP_URL);
  if (fromPublicUrl) return fromPublicUrl;

  if (requestUrl) {
    try {
      return new URL(requestUrl).origin;
    } catch {
      // Fall through to default
    }
  }
  return "http://localhost:2000";
}

interface JwtPayload {
  sub: string;
  name: string;
  email: string | null;
  image: string | null;
  role: string;
  plan: string;
  disabled: boolean;
  onboardingCompleted: boolean;
  iat: number;
  exp: number;
  refreshedAt: number;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8");
}

export function signSessionJwt(user: AuthUser): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload: JwtPayload = {
    sub: String(user.id),
    name: user.name,
    email: user.email,
    image: user.image,
    role: user.role,
    plan: user.plan,
    disabled: user.disabled,
    onboardingCompleted: user.onboardingCompleted,
    iat: now,
    exp: now + SESSION_MAX_AGE_SECONDS,
    refreshedAt: now,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const data = `${header}.${encodedPayload}`;
  const signature = crypto
    .createHmac("sha256", getAuthSecret())
    .update(data)
    .digest("base64url");
  return `${data}.${signature}`;
}

export function verifySessionJwt(token: string): JwtPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [header, encodedPayload, signature] = parts;
    const data = `${header}.${encodedPayload}`;
    const expectedSig = crypto
      .createHmac("sha256", getAuthSecret())
      .update(data)
      .digest("base64url");

    const sigBuf = Buffer.from(signature);
    const expectedBuf = Buffer.from(expectedSig);
    if (
      sigBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(sigBuf, expectedBuf)
    ) {
      return null;
    }

    const payload = JSON.parse(base64UrlDecode(encodedPayload)) as JwtPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!payload.sub || typeof payload.exp !== "number" || payload.exp <= now) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function toAuthUser(row: typeof users.$inferSelect): AuthUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    image: row.image,
    role: row.role,
    plan: row.plan,
    disabled: row.disabled,
    onboardingCompleted: row.onboardingCompleted,
  };
}

export function setSessionCookie(response: NextResponse, user: AuthUser): void {
  const token = signSessionJwt(user);
  response.cookies.set(getSessionCookieName(), token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(getSessionCookieName(), "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

/**
 * Reads the current JWT session cookie and refreshes key user fields from PostgreSQL
 * whenever `SESSION_UPDATE_AGE_SECONDS` (15m) has elapsed.
 */
export async function getSession(): Promise<{
  session: AuthSession | null;
  refreshedUser: AuthUser | null;
}> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(getSessionCookieName())?.value;
  if (!rawToken) return { session: null, refreshedUser: null };

  const payload = verifySessionJwt(rawToken);
  if (!payload) return { session: null, refreshedUser: null };

  const userId = Number(payload.sub);
  if (!Number.isInteger(userId) || userId <= 0) {
    return { session: null, refreshedUser: null };
  }

  const now = Math.floor(Date.now() / 1000);
  const needsRefresh = now - payload.refreshedAt >= SESSION_UPDATE_AGE_SECONDS;

  if (needsRefresh) {
    const [freshRow] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!freshRow || freshRow.disabled) {
      return { session: null, refreshedUser: null };
    }

    const freshUser = toAuthUser(freshRow);
    return {
      session: {
        user: freshUser,
        expires: new Date(
          (now + SESSION_MAX_AGE_SECONDS) * 1000
        ).toISOString(),
      },
      refreshedUser: freshUser,
    };
  }

  if (payload.disabled) {
    return { session: null, refreshedUser: null };
  }

  return {
    session: {
      user: {
        id: userId,
        name: payload.name,
        email: payload.email,
        image: payload.image,
        role: payload.role,
        plan: payload.plan,
        disabled: payload.disabled,
        onboardingCompleted: payload.onboardingCompleted,
      },
      expires: new Date(payload.exp * 1000).toISOString(),
    },
    refreshedUser: null,
  };
}

export async function completeSignInForOAuth(params: {
  provider: string;
  providerAccountId: string;
  email: string;
  emailVerified: boolean;
  name?: string | null;
  image?: string | null;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
  tokenType?: string;
  scope?: string;
  idToken?: string;
}): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const normalizedEmail = params.email.trim().toLowerCase();
  if (!normalizedEmail || !params.emailVerified) {
    return { ok: false, error: "AccessDenied" };
  }

  return db.transaction(async (tx) => {
    // 1. Check if this OAuth account is already linked
    const [existingAccount] = await tx
      .select()
      .from(accounts)
      .where(
        and(
          eq(accounts.provider, params.provider),
          eq(accounts.providerAccountId, params.providerAccountId)
        )
      )
      .limit(1);

    let userRow: typeof users.$inferSelect | undefined;

    if (existingAccount) {
      const [found] = await tx
        .select()
        .from(users)
        .where(eq(users.id, existingAccount.userId))
        .limit(1);
      userRow = found;
    } else {
      // 2. Auto-link by verified email so email magic-link users can sign in with Google seamlessly
      const [foundByEmail] = await tx
        .select()
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);
      userRow = foundByEmail;
    }

    if (userRow?.disabled) {
      return { ok: false, error: "AccessDenied" as const };
    }

    const now = new Date();

    if (!userRow) {
      const displayName =
        params.name?.trim() || normalizedEmail.split("@")[0] || "Diner";
      const [inserted] = await tx
        .insert(users)
        .values({
          name: displayName,
          email: normalizedEmail,
          emailVerified: now,
          image: params.image ?? null,
          lastLoginAt: now,
        })
        .returning();
      userRow = inserted;
    } else {
      const [updated] = await tx
        .update(users)
        .set({
          lastLoginAt: now,
          emailVerified: userRow.emailVerified ?? now,
          image: userRow.image ?? params.image ?? null,
          name:
            userRow.name ||
            params.name?.trim() ||
            normalizedEmail.split("@")[0],
        })
        .where(eq(users.id, userRow.id))
        .returning();
      userRow = updated;
    }

    if (!existingAccount) {
      await tx.insert(accounts).values({
        userId: userRow.id,
        type: "oauth",
        provider: params.provider,
        providerAccountId: params.providerAccountId,
        accessToken: params.accessToken ?? null,
        refreshToken: params.refreshToken ?? null,
        expiresAt: params.expiresAt ?? null,
        tokenType: params.tokenType ?? null,
        scope: params.scope ?? null,
        idToken: params.idToken ?? null,
      });
    }

    return { ok: true as const, user: toAuthUser(userRow) };
  });
}

function hashVerificationToken(rawToken: string): string {
  return crypto
    .createHmac("sha256", getAuthSecret())
    .update(rawToken)
    .digest("hex");
}

export async function createMagicLinkToken(email: string): Promise<string> {
  const normalizedEmail = email.trim().toLowerCase();
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const hashedToken = hashVerificationToken(rawToken);
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);

  await db.insert(verificationTokens).values({
    identifier: normalizedEmail,
    token: hashedToken,
    expires,
  });

  return rawToken;
}

export async function verifyMagicLinkToken(
  email: string,
  rawToken: string
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const normalizedEmail = email.trim().toLowerCase();
  const hashedToken = hashVerificationToken(rawToken);
  const now = new Date();

  return db.transaction(async (tx) => {
    const [tokenRow] = await tx
      .select()
      .from(verificationTokens)
      .where(
        and(
          eq(verificationTokens.identifier, normalizedEmail),
          eq(verificationTokens.token, hashedToken),
          gt(verificationTokens.expires, now)
        )
      )
      .limit(1);

    if (!tokenRow) {
      return { ok: false as const, error: "Verification" };
    }

    // Consume single-use token
    await tx
      .delete(verificationTokens)
      .where(eq(verificationTokens.id, tokenRow.id));

    const [existingUser] = await tx
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existingUser?.disabled) {
      return { ok: false as const, error: "AccessDenied" };
    }

    if (!existingUser) {
      const [inserted] = await tx
        .insert(users)
        .values({
          name: normalizedEmail.split("@")[0] || "Diner",
          email: normalizedEmail,
          emailVerified: now,
          lastLoginAt: now,
        })
        .returning();
      return { ok: true as const, user: toAuthUser(inserted) };
    }

    const [updated] = await tx
      .update(users)
      .set({
        emailVerified: existingUser.emailVerified ?? now,
        lastLoginAt: now,
      })
      .where(eq(users.id, existingUser.id))
      .returning();

    return { ok: true as const, user: toAuthUser(updated) };
  });
}

export async function signInDevTestUser(): Promise<
  { ok: true; user: AuthUser } | { ok: false; error: string }
> {
  if (process.env.NODE_ENV !== "development") {
    return { ok: false, error: "AccessDenied" };
  }

  const testEmail = "test@example.com";
  const now = new Date();

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(users)
      .where(eq(users.email, testEmail))
      .limit(1);

    if (existing?.disabled) {
      return { ok: false as const, error: "AccessDenied" };
    }

    if (!existing) {
      const [inserted] = await tx
        .insert(users)
        .values({
          name: "Test Diner",
          email: testEmail,
          emailVerified: now,
          lastLoginAt: now,
        })
        .returning();
      return { ok: true as const, user: toAuthUser(inserted) };
    }

    const [updated] = await tx
      .update(users)
      .set({
        emailVerified: existing.emailVerified ?? now,
        lastLoginAt: now,
      })
      .where(eq(users.id, existing.id))
      .returning();

    return { ok: true as const, user: toAuthUser(updated) };
  });
}

export const GUEST_USER_COOKIE_NAME = "tabsmack_user_id";
export const AMMO_GUEST_COOKIE_NAME = "tabsmack_guest_id";

export function signCookieValue(value: string): string {
  const sig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(`cookie:${value}`)
    .digest("base64url");
  return `${value}.${sig}`;
}

export function verifySignedCookieValue(
  raw: string | undefined
): string | null {
  if (!raw) return null;
  const dotIdx = raw.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === raw.length - 1) return null;
  const value = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(`cookie:${value}`)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;
  return value;
}

export function setSignedUserIdCookie(
  response: NextResponse,
  userId: number
): void {
  response.cookies.set(GUEST_USER_COOKIE_NAME, signCookieValue(String(userId)), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

export function setSignedAmmoGuestCookie(
  response: NextResponse,
  guestId: string
): void {
  response.cookies.set(AMMO_GUEST_COOKIE_NAME, signCookieValue(guestId), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export function parseVerifiedGuestHostUserId(
  rawCookie: string | undefined
): number | null {
  const verified = verifySignedCookieValue(rawCookie);
  if (!verified || !/^\d+$/.test(verified)) return null;
  const num = Number(verified);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

/**
 * Resolves the caller's user ID from the verified JWT session or, for guest hosts,
 * the HMAC-signed `tabsmack_user_id` HTTP-only cookie set when scanning a receipt.
 */
export async function resolveRequestUserId(): Promise<number | null> {
  const { session } = await getSession();
  if (session) return session.user.id;

  const cookieStore = await cookies();
  return parseVerifiedGuestHostUserId(
    cookieStore.get(GUEST_USER_COOKIE_NAME)?.value
  );
}
