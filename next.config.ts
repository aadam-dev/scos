import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/security/csp";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Read from disk while a PDF is made, so they travel with every route: a forgotten one would only fail once deployed.
  outputFileTracingIncludes: { "/**": ["./src/lib/pdf/fonts/*.woff"] },
  // Loaded by Node as it is: its unzip library names an optional Amazon package that SCOS neither uses nor installs.
  serverExternalPackages: ["exceljs"],
  experimental: {
    // Photos are compressed in the browser first; Vercel caps a request at about 4.5 MB.
    serverActions: { bodySizeLimit: "4mb" },
  },
  // The first address forwards to the current one. Vercel's scheduled jobs may still call it and don't follow
  // redirects, so /api stays; so does a sign-in already on its way back.
  async redirects() {
    return [
      { source: "/demo/see-who-is-falling-away", destination: "/demo/member-engagement", permanent: true },
      {
        source: "/:path((?!api/|auth/|_next/|sw\\.js).*)",
        has: [{ type: "host", value: "scos-ten.vercel.app" }],
        destination: "https://scos.aadambuilds.dev/:path",
        permanent: false,
      },
    ];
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
