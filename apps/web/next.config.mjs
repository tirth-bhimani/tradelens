import { isPublicKey } from "./lib/supabase/public-key.mjs";

for (const key of [process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY]) {
  if (key && !isPublicKey(key)) throw new Error("Expected a Supabase anon or publishable key");
}

const isDev = process.env.NODE_ENV === "development" || process.argv.includes("dev");

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Isolate dev server build artifacts from production next build so running dev server never corrupts
  distDir: isDev ? ".next-dev" : ".next",
  poweredByHeader: false,
  reactStrictMode: true,
  experimental: {
    optimizePackageImports: ["lucide-react", "framer-motion"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          ...(!isDev ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "no-referrer",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), usb=(), payment=(), display-capture=()",
          },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
          { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
        ],
      },
    ];
  },
};

export default nextConfig;
