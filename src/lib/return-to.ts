import { cookies } from "next/headers";

export const NEXT_COOKIE = "scos_next";

/** Only a page inside SCOS: never another site, a sign-in page or an API route. */
export function safePath(value: string | null | undefined): string | null {
  if (!value || value.length > 500 || !value.startsWith("/") || /[\\\u0000-\u001f]/.test(value)) return null;
  let url: URL;
  try {
    url = new URL(value, "http://scos.invalid");
  } catch {
    return null;
  }
  if (url.origin !== "http://scos.invalid" || /^\/(login|auth|api)(\/|$)/.test(url.pathname)) return null;
  // "/.//elsewhere.com" tidies up into "//elsewhere.com", which a browser reads as another site.
  if (url.pathname.startsWith("//")) return null;
  return `${url.pathname}${url.search}`;
}

/** Where someone was heading when they were asked to sign in. Used once. */
export async function takeReturnPath(): Promise<string | null> {
  const jar = await cookies();
  const path = safePath(jar.get(NEXT_COOKIE)?.value);
  if (jar.has(NEXT_COOKIE)) jar.delete(NEXT_COOKIE);
  return path;
}
