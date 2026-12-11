import { NextRequest, NextResponse } from "next/server";
import { getBaseUrl, setSessionCookie, signInDevTestUser } from "@/lib/auth";
import { safeRedirectUrl } from "@/lib/auth-shared";

export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json(
      { ok: false, error: "AccessDenied" },
      { status: 403 }
    );
  }

  let callbackUrl = "/";
  try {
    const body = (await req.json()) as { callbackUrl?: string };
    if (body?.callbackUrl) callbackUrl = body.callbackUrl;
  } catch {
    // Optional JSON body
  }

  const result = await signInDevTestUser();
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: 403 }
    );
  }

  const baseUrl = getBaseUrl(req.url);
  const destination = safeRedirectUrl(callbackUrl, baseUrl);
  const response = NextResponse.json({ ok: true, url: destination });
  setSessionCookie(response, result.user);
  return response;
}
