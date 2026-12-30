/**
 * Security headers for every response (gap G-01).
 *
 * No nonces: pages stay statically renderable. Scripts are limited to this origin,
 * frames are refused, and connections are limited to the services SCOS really uses.
 */

function origin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/** http(s)://host -> ws(s)://host, for Supabase Realtime and LiveKit signalling. */
function socketOrigin(httpOrigin: string | null): string | null {
  if (!httpOrigin) return null;
  return httpOrigin.replace(/^http/, "ws");
}

export interface CspInput {
  isDev: boolean;
  supabaseUrl?: string;
  livekitUrl?: string;
}

export function buildCsp({ isDev, supabaseUrl, livekitUrl }: CspInput): string {
  const supabase = origin(supabaseUrl);
  const livekit = origin(livekitUrl?.replace(/^ws/, "http"));
  const connect = [
    "'self'",
    supabase,
    socketOrigin(supabase),
    livekit,
    socketOrigin(livekit),
    // LiveKit Cloud regional servers are discovered at connect time.
    livekit ? "https://*.livekit.cloud" : null,
    livekit ? "wss://*.livekit.cloud" : null,
    "https://tiles.openfreemap.org",
    // Visit counts go to the owner's back office (src/lib/visit.ts).
    "https://aadambuilds.dev",
    isDev ? "ws://localhost:*" : null,
    isDev ? "http://localhost:*" : null,
  ].filter(Boolean);

  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", ...(isDev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "blob:", "data:", ...(supabase ? [supabase] : []), "https://lh3.googleusercontent.com", "https://tiles.openfreemap.org"],
    "font-src": ["'self'", "data:", "https://tiles.openfreemap.org"],
    "media-src": ["'self'", "blob:", "mediastream:"],
    "connect-src": connect as string[],
    "worker-src": ["'self'", "blob:"],
    "frame-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'", ...(supabase ? [supabase] : []), "https://accounts.google.com"],
    "frame-ancestors": ["'none'"],
  };

  const body = Object.entries(directives)
    .map(([key, values]) => `${key} ${values.join(" ")}`)
    .join("; ");
  return isDev ? body : `${body}; upgrade-insecure-requests`;
}

export function securityHeaders(input: CspInput) {
  return [
    { key: "Content-Security-Policy", value: buildCsp(input) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // Camera, microphone and screen capture stay available to SCOS itself for meetings.
    { key: "Permissions-Policy", value: "camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=()" },
    ...(input.isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
  ];
}
