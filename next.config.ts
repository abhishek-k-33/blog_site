import type { NextConfig } from "next";

// The Content-Security-Policy is not here: it needs a fresh nonce per request (proxy.ts).
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Browsers ignore this one on plain http, so it does not affect localhost.
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Do not let `next dev` write an AGENTS.md into the repository.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Addresses of the old site.
  redirects: async () => [
    { source: "/explore", destination: "/", permanent: true },
    { source: "/new", destination: "/write", permanent: true },
    { source: "/profile", destination: "/me", permanent: true },
  ],
  // Puts the title and the preview tags in the head for everybody. Next.js would send them
  // later to browsers and guess who is a link-preview robot.
  htmlLimitedBots: /.*/,
  headers: async () => [{ source: "/(.*)", headers: securityHeaders }],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
