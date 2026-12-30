import type { Locale } from "./messages";
import { isRtl } from "./messages";

export const LOCALE_COOKIE = "scos_locale";

export async function getRequestLocale(): Promise<Locale> {
  // The pages are only written in English. Until they are translated, a page must not say it is in
  // another language: a screen reader would read English with the wrong voice, and Arabic flips it.
  return "en";
}

export async function getHtmlDir(): Promise<"ltr" | "rtl"> {
  return isRtl(await getRequestLocale()) ? "rtl" : "ltr";
}
