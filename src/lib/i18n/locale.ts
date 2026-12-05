import { cookies } from "next/headers";
import type { Locale } from "./messages";
import { isRtl } from "./messages";

export const LOCALE_COOKIE = "scos_locale";

export async function getRequestLocale(): Promise<Locale> {
  const jar = await cookies();
  const raw = jar.get(LOCALE_COOKIE)?.value;
  if (raw === "fr" || raw === "ar" || raw === "en") return raw;
  return "en";
}

export async function getHtmlDir(): Promise<"ltr" | "rtl"> {
  return isRtl(await getRequestLocale()) ? "rtl" : "ltr";
}
