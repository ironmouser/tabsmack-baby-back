import { NextRequest, NextResponse } from "next/server";
import {
  completeSignInForOAuth,
  getBaseUrl,
  OAUTH_STATE_COOKIE_NAME,
  setSessionCookie,
} from "@/lib/auth";
import { safeRedirectUrl } from "@/lib/auth-shared";

interface GoogleTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
  scope?: string;
  id_token?: string;
}

interface GoogleUserInfo {
  sub: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

export async function GET(req: NextRequest) {
  const baseUrl = getBaseUrl(req.url);
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const oauthError = searchParams.get("error");

  const clearStateCookie = (res: NextResponse) => {
    res.cookies.set(OAUTH_STATE_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    return res;
  };

  if (oauthError) {
    return clearStateCookie(
      NextResponse.redirect(
        `${baseUrl}/login?error=${oauthError === "access_denied" ? "AccessDenied" : "OAuthCallback"}`
      )
    );
  }

  const rawStateCookie = req.cookies.get(OAUTH_STATE_COOKIE_NAME)?.value;
  if (!code || !state || !rawStateCookie) {
    return clearStateCookie(
      NextResponse.redirect(`${baseUrl}/login?error=OAuthCallback`)
    );
  }

  let savedState: { state: string; callbackUrl: string } | null = null;
  try {
    savedState = JSON.parse(rawStateCookie);
  } catch {
    savedState = null;
  }

  if (!savedState || savedState.state !== state) {
    return clearStateCookie(
      NextResponse.redirect(`${baseUrl}/login?error=OAuthCallback`)
    );
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return clearStateCookie(
      NextResponse.redirect(`${baseUrl}/login?error=Configuration`)
    );
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${baseUrl}/api/auth/callback/google`,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      return clearStateCookie(
        NextResponse.redirect(`${baseUrl}/login?error=OAuthCallback`)
      );
    }

    const tokens = (await tokenRes.json()) as GoogleTokenResponse;
    if (!tokens.access_token) {
      return clearStateCookie(
        NextResponse.redirect(`${baseUrl}/login?error=OAuthCallback`)
      );
    }

    const userRes = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      }
    );

    if (!userRes.ok) {
      return clearStateCookie(
        NextResponse.redirect(`${baseUrl}/login?error=OAuthCallback`)
      );
    }

    const profile = (await userRes.json()) as GoogleUserInfo;
    if (!profile.sub || !profile.email) {
      return clearStateCookie(
        NextResponse.redirect(`${baseUrl}/login?error=OAuthCallback`)
      );
    }

    const result = await completeSignInForOAuth({
      provider: "google",
      providerAccountId: profile.sub,
      email: profile.email,
      emailVerified: Boolean(profile.email_verified),
      name: profile.name,
      image: profile.picture,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt: tokens.expires_in
        ? Math.floor(Date.now() / 1000) + tokens.expires_in
        : undefined,
      tokenType: tokens.token_type,
      scope: tokens.scope,
      idToken: tokens.id_token,
    });

    if (!result.ok) {
      return clearStateCookie(
        NextResponse.redirect(`${baseUrl}/login?error=${result.error}`)
      );
    }

    const destination = safeRedirectUrl(savedState.callbackUrl, baseUrl);
    const response = NextResponse.redirect(destination);
    setSessionCookie(response, result.user);
    return clearStateCookie(response);
  } catch (err) {
    console.error("[auth/callback/google] Error:", err);
    return clearStateCookie(
      NextResponse.redirect(`${baseUrl}/login?error=Callback`)
    );
  }
}
