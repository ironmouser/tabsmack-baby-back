"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Loader2,
  Mail,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { LocaleToggle, useLocale } from "@/components/LocaleProvider";
import { signIn, signOut } from "@/lib/auth-client";
import { getAuthErrorMessage } from "@/lib/auth-shared";

interface LoginCardProps {
  isDev: boolean;
  embedded?: boolean;
}

export function LoginCard({ isDev, embedded = false }: LoginCardProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useLocale();

  const urlVerify = searchParams.get("verify") === "true";
  const urlError = searchParams.get("error");
  const urlReason = searchParams.get("reason");
  const callbackUrl = searchParams.get("callbackUrl") || "/";

  const [email, setEmail] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const [verifyView, setVerifyView] = useState(urlVerify);
  const [emailLoading, setEmailLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [devLoading, setDevLoading] = useState(false);
  const [clearingSession, setClearingSession] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const bannerMessage = localError ?? getAuthErrorMessage(urlError, urlReason);
  const isBusy = emailLoading || googleLoading || devLoading || clearingSession;

  async function handleEmailSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) return;

    setLocalError(null);
    setEmailLoading(true);
    try {
      const res = await signIn("email", {
        email: trimmed,
        callbackUrl,
        redirect: false,
      });
      if (!res.ok) {
        setLocalError(getAuthErrorMessage(res.error ?? "EmailSignin", null));
        return;
      }
      setSubmittedEmail(trimmed);
      setVerifyView(true);
    } catch {
      setLocalError(getAuthErrorMessage("EmailSignin", null));
    } finally {
      setEmailLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    setLocalError(null);
    setGoogleLoading(true);
    try {
      await signIn("google", { callbackUrl });
    } catch {
      setLocalError(getAuthErrorMessage("OAuthCallback", null));
      setGoogleLoading(false);
    }
  }

  async function handleDevTestLogin() {
    setLocalError(null);
    setDevLoading(true);
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.includes("onboarding") || key.includes("tour")) {
          localStorage.removeItem(key);
        }
      }
      const res = await signIn("credentials", {
        callbackUrl,
        redirect: false,
      });
      if (!res.ok) {
        setLocalError(getAuthErrorMessage(res.error ?? "AccessDenied", null));
        setDevLoading(false);
        return;
      }
      window.location.assign(res.url || callbackUrl);
    } catch {
      setLocalError(getAuthErrorMessage("Default", null));
      setDevLoading(false);
    }
  }

  async function handleClearSessionAndRetry() {
    setClearingSession(true);
    try {
      localStorage.clear();
      sessionStorage.clear();
      await signOut({ redirect: false });
    } catch {
      // Proceed to reload /login even if signout call fails
    } finally {
      window.location.assign("/login");
    }
  }

  function handleBackToLogin() {
    setVerifyView(false);
    setSubmittedEmail(null);
    setLocalError(null);
    if (urlVerify) {
      router.replace("/login");
    }
  }

  return (
    <div
      className={
        embedded
          ? "flex flex-col items-center"
          : "flex min-h-dvh flex-col items-stretch"
      }
    >
      {!embedded && (
        <header className="sticky top-0 z-30 w-full bg-[#D92D20] text-white shadow-xs">
          <div className="mx-auto max-w-md px-4 pb-5 pt-[max(env(safe-area-inset-top),16px)]">
            <div className="flex items-center justify-between gap-3">
              <Link
                href="/"
                aria-label={t.common.backToTabSmack}
                className="inline-flex items-center rounded-lg active:scale-[0.98] transition-transform"
              >
                <Image
                  src="/logos/logo-default-white-on-coral.svg"
                  alt="TabSmack"
                  width={360}
                  height={96}
                  priority
                  unoptimized
                  className="h-10 w-auto"
                />
              </Link>
              <LocaleToggle variant="coral" />
            </div>
            <p className="mt-2.5 text-center text-[11px] font-bold uppercase tracking-[0.14em] text-white/95">
              {t.login.heroSub}
            </p>
          </div>
        </header>
      )}

      <div
        className={
          embedded
            ? "elev-3 w-full rounded-2xl p-6"
            : "mx-auto my-auto w-full max-w-md px-4 py-6"
        }
      >
        <div className={embedded ? "" : "elev-3 w-full rounded-2xl p-6"}>
        {bannerMessage && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-[#F04E23]/25 bg-[#F04E23]/[0.07] p-3.5 text-sm text-[#18181B]"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F04E23]" />
              <div className="flex-1">
                <p className="font-medium leading-snug">{bannerMessage}</p>
                <button
                  type="button"
                  onClick={handleClearSessionAndRetry}
                  disabled={clearingSession}
                  className="mt-2.5 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#18181B] px-3 py-1.5 text-[13px] font-semibold text-[#FAF9F6] transition-transform duration-150 active:scale-[0.98] disabled:opacity-60"
                >
                  {clearingSession ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      {t.login.clearingSession}
                    </>
                  ) : (
                    t.login.clearSessionRetry
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {verifyView ? (
          <div className="py-2 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#F04E23]/10 text-[#F04E23]">
              <Mail className="h-6 w-6" />
            </div>
            <h1 className="text-[18px] font-extrabold tracking-tight text-[#18181B]">
              {t.login.checkEmailTitle}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#71717A]">
              {submittedEmail ? (
                <>
                  {t.login.checkEmailSentTo}{" "}
                  <span className="font-semibold text-[#18181B]">
                    {submittedEmail}
                  </span>
                </>
              ) : (
                t.login.checkEmailInbox
              )}
              {t.login.checkEmailFinish}
            </p>
            <button
              type="button"
              onClick={handleBackToLogin}
              className="mt-6 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#EFECE6] px-4 text-sm font-semibold text-[#18181B] transition-transform duration-150 active:scale-[0.98]"
            >
              <ArrowLeft className="h-4 w-4" />
              {t.login.backToLogin}
            </button>
          </div>
        ) : (
          <>
            <div className="mb-5 text-center">
              <h1 className="text-[18px] font-extrabold tracking-tight text-[#18181B]">
                {t.login.oneClickTitle}
              </h1>
              <p className="mt-1 text-[13px] text-[#71717A]">
                {t.login.oneClickSub}
              </p>
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="login-email"
                  className="mb-1.5 block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#71717A]"
                >
                  {t.login.emailLabel}
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder={t.login.emailPlaceholder}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={isBusy}
                  className="min-h-[44px] w-full rounded-xl border border-black/10 bg-[#FAF9F6] px-3.5 text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#F04E23] focus:bg-white focus:outline-none disabled:opacity-60"
                />
              </div>

              <button
                type="submit"
                disabled={isBusy}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#F04E23] px-4 text-sm font-bold text-white shadow-sm transition-transform duration-150 hover:brightness-95 active:scale-[0.98] disabled:opacity-60"
              >
                {emailLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t.login.sendingLink}
                  </>
                ) : (
                  <>
                    <Mail className="h-4 w-4" />
                    {t.login.continueWithEmail}
                  </>
                )}
              </button>
            </form>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-black/[0.08]" />
              <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#71717A]">
                {t.login.or}
              </span>
              <div className="h-px flex-1 bg-black/[0.08]" />
            </div>

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={isBusy}
              className="flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-xl border border-black/10 bg-white px-4 text-sm font-semibold text-[#18181B] shadow-xs transition-transform duration-150 hover:bg-[#FAF9F6] active:scale-[0.98] disabled:opacity-60"
            >
              {googleLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-[#71717A]" />
                  {t.login.connectingGoogle}
                </>
              ) : (
                <>
                  <svg
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                  {t.login.google}
                </>
              )}
            </button>

            {isDev && (
              <button
                type="button"
                onClick={handleDevTestLogin}
                disabled={isBusy}
                className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#18181B] px-4 text-sm font-semibold text-[#FAF9F6] transition-transform duration-150 hover:bg-[#18181B]/90 active:scale-[0.98] disabled:opacity-60"
              >
                {devLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t.login.signingInTest}
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4 text-[#F04E23]" />
                    {t.login.devTestAccount}
                  </>
                )}
              </button>
            )}
          </>
        )}

        <div className="mt-6 flex items-center justify-center gap-1.5 border-t border-black/[0.06] pt-4 text-[13px] text-[#71717A]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#16A34A]" />
          <span>{t.login.secureFooter}</span>
        </div>
        </div>
      </div>
    </div>
  );
}
