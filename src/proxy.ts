import { NextResponse, type NextRequest } from "next/server";
import { LIMIT_WINDOW_SECONDS, limitFor } from "@/lib/security/limits";
import { allowRequest } from "@/lib/security/rate-limit";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  // An address cut off in the middle of a letter ("%E0%A4") can't be read, and would crash the page.
  try {
    decodeURIComponent(request.nextUrl.pathname);
  } catch {
    return NextResponse.redirect(new URL("/", request.nextUrl.origin));
  }
  const limit = limitFor(request.nextUrl.pathname);
  if (limit) {
    const ip = request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (!(await allowRequest(`${limit.name}:ip:${ip}`, limit.hits, LIMIT_WINDOW_SECONDS))) {
      return new NextResponse("Too many requests. Wait a few minutes, then try again.", { status: 429, headers: { "Retry-After": "300", "Content-Type": "text/plain; charset=utf-8" } });
    }
  }
  return updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|films/[a-z-]+\\.(?:mp4|vtt)$|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
