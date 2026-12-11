import { NextRequest, NextResponse } from "next/server";
import {
  getBaseUrl,
  setSessionCookie,
  verifyMagicLinkToken,
} from "@/lib/auth";
import { safeRedirectUrl } from "@/lib/auth-shared";

export async function GET(req: NextRequest) {
  const baseUrl = getBaseUrl(req.url);
  const { searchParams } = new URL(req.url);
  const token = searchParams.get("token");
  const email = searchParams.get("email");
  const callbackUrl = searchParams.get("callbackUrl");

  if (!token || !email) {
    return NextResponse.redirect(`${baseUrl}/login?error=Verification`);
  }

  const result = await verifyMagicLinkToken(email, token);
  if (!result.ok) {
    return NextResponse.redirect(`${baseUrl}/login?error=${result.error}`);
  }

  const destination = safeRedirectUrl(callbackUrl ?? "/", baseUrl);
  const response = NextResponse.redirect(destination);
  setSessionCookie(response, result.user);
  return response;
}
