import { createServerClient } from "@supabase/ssr";
import { cookieOptions } from "@/lib/supabase/cookie-options";
import { NEXT_COOKIE } from "@/lib/return-to";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PREFIXES = [
  "/login",
  "/auth/callback",
  "/about",
  "/features",
  "/committees",
  "/contact",
  "/help",
  "/privacy",
  "/terms",
  "/roles",
  "/journal",
  "/outreach",
  "/internships",
  "/webinars",
  "/events",
  "/demo",
  "/impact",
  "/map",
  "/verify",
  "/judge",
  "/install",
];
const MEMBERSHIP_PATHS = ["/membership"];

function isActiveMember(profile: {
  membership_status?: string | null;
  committee_id?: string | null;
}) {
  return profile.membership_status === "active" && Boolean(profile.committee_id);
}

function isPublicPath(pathname: string) {
  if (pathname === "/") return true;
  return PUBLIC_PREFIXES.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
}

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions,
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const publicPath = isPublicPath(pathname);
  const isMembershipPath = MEMBERSHIP_PATHS.some((path) => pathname.startsWith(path));
  const isAsset =
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.startsWith("/vendor/") ||
    pathname.startsWith("/brand/") ||
    pathname.startsWith("/map/") ||
    /^\/[\w-]+\.(?:js|txt|xml|webmanifest|ico)$/.test(pathname);
  const isApiRoute = pathname.startsWith("/api/");

  if (!user && !publicPath && !isAsset && !isApiRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    const toLogin = NextResponse.redirect(url);
    // Remember where they were heading (a QR code, a link in an email) for after they sign in.
    if (request.method === "GET" && request.headers.get("sec-fetch-dest") === "document" && pathname !== "/dashboard") {
      toLogin.cookies.set(NEXT_COOKIE, `${pathname}${request.nextUrl.search}`.slice(0, 500), { httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", maxAge: 600, path: "/" });
    }
    return toLogin;
  }

  if (user && pathname === "/login") {
    const { data: profile } = await supabase
      .from("profiles")
      .select("membership_status, committee_id, orientation_completed_at, details_confirmed_at")
      .eq("id", user.id)
      .single();

    const url = request.nextUrl.clone();
    if (!profile || !isActiveMember(profile)) {
      url.pathname = "/membership";
    } else if (!profile.orientation_completed_at) {
      url.pathname = "/orientation";
    } else if (!profile.details_confirmed_at) {
      url.pathname = "/onboarding";
    } else {
      url.pathname = "/dashboard";
    }
    return NextResponse.redirect(url);
  }

  // A judge's link works whoever is signed in on that device, and wherever their own joining stands.
  if (pathname.startsWith("/judge/")) return response;

  if (user && !isAsset && !isApiRoute) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("membership_status, committee_id, orientation_completed_at, details_confirmed_at")
      .eq("id", user.id)
      .single();

    if (!profile || !isActiveMember(profile)) {
      if (!publicPath && !isMembershipPath) {
        const url = request.nextUrl.clone();
        url.pathname = "/membership";
        return NextResponse.redirect(url);
      }
      return response;
    }

    if (!profile.orientation_completed_at && !pathname.startsWith("/orientation")) {
      const url = request.nextUrl.clone();
      url.pathname = "/orientation";
      return NextResponse.redirect(url);
    }

    if (
      profile.orientation_completed_at &&
      !profile.details_confirmed_at &&
      !pathname.startsWith("/onboarding")
    ) {
      const url = request.nextUrl.clone();
      url.pathname = "/onboarding";
      return NextResponse.redirect(url);
    }

    // Orientation stays open afterwards: it is in the menu, to read again.
    const detailsDone = Boolean(profile.details_confirmed_at);
    if ((pathname.startsWith("/onboarding") && detailsDone) || isMembershipPath) {
      const url = request.nextUrl.clone();
      url.pathname = "/dashboard";
      return NextResponse.redirect(url);
    }
  }

  return response;
}
