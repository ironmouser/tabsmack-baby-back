"use client";

export interface SignInOptions {
  email?: string;
  callbackUrl?: string;
  redirect?: boolean;
}

export interface SignInResult {
  ok: boolean;
  error?: string;
  url?: string;
}

export async function signIn(
  provider: "email" | "google" | "credentials",
  options: SignInOptions = {}
): Promise<SignInResult> {
  const callbackUrl = options.callbackUrl ?? "/";

  if (provider === "google") {
    const url = `/api/auth/signin/google?callbackUrl=${encodeURIComponent(callbackUrl)}`;
    if (options.redirect !== false) {
      window.location.assign(url);
    }
    return { ok: true, url };
  }

  if (provider === "email") {
    const res = await fetch("/api/auth/signin/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: options.email,
        callbackUrl,
      }),
    });
    const data = (await res.json()) as SignInResult;
    if (data.ok && options.redirect !== false && data.url) {
      window.location.assign(data.url);
    }
    return data;
  }

  if (provider === "credentials") {
    const res = await fetch("/api/auth/signin/credentials", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ callbackUrl }),
    });
    const data = (await res.json()) as SignInResult;
    if (data.ok && options.redirect !== false && data.url) {
      window.location.assign(data.url);
    }
    return data;
  }

  return { ok: false, error: "Configuration" };
}

export async function signOut(options: { redirect?: boolean; callbackUrl?: string } = {}): Promise<void> {
  await fetch("/api/auth/signout", { method: "POST" });
  if (options.redirect !== false) {
    window.location.assign(options.callbackUrl ?? "/login");
  }
}
