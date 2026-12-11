export interface AuthUser {
  id: number;
  name: string;
  email: string | null;
  image: string | null;
  role: string;
  plan: string;
  disabled: boolean;
  onboardingCompleted: boolean;
}

export interface AuthSession {
  user: AuthUser;
  expires: string;
}

/**
 * Only allow relative paths (e.g. "/dashboard") or same-origin URLs.
 * Rejects protocol-relative URLs ("//evil.com") and external origins.
 */
export function safeRedirectUrl(
  url: string | null | undefined,
  baseUrl: string
): string {
  if (!url) return baseUrl;

  // Relative path check: must start with "/" and not "//" or "/\"
  if (url.startsWith("/") && !url.startsWith("//") && !url.startsWith("/\\")) {
    return new URL(url, baseUrl).toString();
  }

  try {
    const parsedUrl = new URL(url);
    const parsedBase = new URL(baseUrl);
    if (parsedUrl.origin === parsedBase.origin) {
      return parsedUrl.toString();
    }
  } catch {
    // Invalid URL falls back to baseUrl
  }

  return baseUrl;
}

export const AUTH_ERROR_MESSAGES: Record<string, string> = {
  AccessDenied:
    "Access denied. Your account may be disabled or you cancelled sign-in.",
  EmailSignin:
    "Unable to send the magic sign-in link. Please verify your email address and try again.",
  OAuthCallback:
    "Google sign-in could not be completed. Please try again.",
  Callback:
    "Authentication callback failed. Please try signing in again.",
  OAuthAccountNotLinked:
    "This email is already associated with another sign-in method.",
  Verification:
    "Your magic link is invalid or has expired. Please request a new one.",
  Configuration:
    "Authentication is not configured properly on the server.",
  Default:
    "Something went wrong while signing you in. Please try again.",
};

export function getAuthErrorMessage(
  errorCode: string | null,
  reason: string | null
): string | null {
  if (reason === "timeout") {
    return "Your session expired due to inactivity. Please sign in again.";
  }
  if (!errorCode) return null;
  return AUTH_ERROR_MESSAGES[errorCode] ?? AUTH_ERROR_MESSAGES.Default;
}
