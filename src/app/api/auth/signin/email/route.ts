import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createMagicLinkToken, getBaseUrl } from "@/lib/auth";
import { safeRedirectUrl } from "@/lib/auth-shared";
import { sendMagicLinkEmail } from "@/lib/smtp";

const emailSignInSchema = z.object({
  email: z.string().trim().email(),
  callbackUrl: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = emailSignInSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "EmailSignin" },
        { status: 400 }
      );
    }

    const baseUrl = getBaseUrl(req.url);
    const email = parsed.data.email.toLowerCase();
    const callbackUrl = safeRedirectUrl(parsed.data.callbackUrl ?? "/", baseUrl);
    const token = await createMagicLinkToken(email);

    const verifyUrl = new URL("/api/auth/callback/email", baseUrl);
    verifyUrl.searchParams.set("token", token);
    verifyUrl.searchParams.set("email", email);
    verifyUrl.searchParams.set("callbackUrl", callbackUrl);

    await sendMagicLinkEmail({
      to: email,
      url: verifyUrl.toString(),
    });

    return NextResponse.json({
      ok: true,
      url: `${baseUrl}/login?verify=true`,
    });
  } catch (err) {
    console.error("[auth/signin/email] Failed to send magic link:", err);
    return NextResponse.json(
      { ok: false, error: "EmailSignin" },
      { status: 500 }
    );
  }
}
