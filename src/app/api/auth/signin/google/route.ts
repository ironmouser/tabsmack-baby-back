import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getBaseUrl, OAUTH_STATE_COOKIE_NAME } from "@/lib/auth";
import { safeRedirectUrl } from "@/lib/auth-shared";

export async function GET(req: NextRequest) {
  const baseUrl = getBaseUrl(req.url);
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

    if (!clientId || !clientSecret) {
      return NextResponse.redirect(`${baseUrl}/login?error=Configuration`);
    }

    const { searchParams } = new URL(req.url);
    const callbackUrl = safeRedirectUrl(
      searchParams.get("callbackUrl") ?? "/",
      baseUrl
    );
    const state = crypto.randomBytes(24).toString("base64url");

    const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authUrl.searchParams.set("client_id", clientId);
    authUrl.searchParams.set("redirect_uri", `${baseUrl}/api/auth/callback/google`);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("scope", "openid email profile");
    authUrl.searchParams.set("state", state);
    authUrl.searchParams.set("prompt", "select_account");

    const response = NextResponse.redirect(authUrl.toString());
    response.cookies.set(
      OAUTH_STATE_COOKIE_NAME,
      JSON.stringify({ state, callbackUrl }),
      {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 10 * 60,
      }
    );
    return response;
  } catch (err) {
    console.error("[auth/signin/google] Unexpected error:", err);
    return NextResponse.redirect(`${baseUrl}/login?error=Configuration`);
  }
}
