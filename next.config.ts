import type { NextConfig } from "next";

const files = "https://*.supabase.co"; // short-lived links to pictures, films and recordings
const policy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`, // Next.js starts pages with inline scripts
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${files}`,
  `media-src 'self' data: blob: ${files}`,
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const config: NextConfig = {
  serverExternalPackages: ["postgres"],
  poweredByHeader: false,
  headers: async () => [{
    source: "/:path*",
    headers: [
      { key: "Content-Security-Policy", value: policy },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" }, // the practice call uses the microphone
    ],
  }],
};

export default config;
