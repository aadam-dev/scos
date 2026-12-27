import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/security/csp";

const nextConfig: NextConfig = {
  // Read from disk while a PDF is made, so they have to travel with that route.
  outputFileTracingIncludes: { "/api/exports/certificate": ["./src/lib/pdf/fonts/*.woff"] },
  experimental: {
    // Photos are compressed in the browser first; Vercel caps a request at about 4.5 MB.
    serverActions: { bodySizeLimit: "4mb" },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders({
          isDev: process.env.NODE_ENV === "development",
          supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
          livekitUrl: process.env.NEXT_PUBLIC_LIVEKIT_URL,
        }),
      },
    ];
  },
};

export default nextConfig;
