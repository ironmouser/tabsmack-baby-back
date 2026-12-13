import "server-only";

import { cookies, headers } from "next/headers";
import {
  LOCALE_COOKIE_NAME,
  detectLocaleFromAcceptLanguage,
  type AppLocale,
} from "./i18n";

export async function resolveServerLocale(): Promise<AppLocale> {
  const cookieStore = await cookies();
  const cookieVal = cookieStore.get(LOCALE_COOKIE_NAME)?.value;
  if (cookieVal === "en" || cookieVal === "es") {
    return cookieVal;
  }

  const headerStore = await headers();
  return detectLocaleFromAcceptLanguage(headerStore.get("accept-language"));
}
