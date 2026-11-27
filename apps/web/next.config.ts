import type { NextConfig } from "next";

const config: NextConfig = {
  agentRules: false,
  transpilePackages: ["@devpack/contracts"],
  poweredByHeader: false,
  // The homepage is a static page built with the taste-skill kit (public/index.html and public/assets).
  // Its scripts reshape the DOM (headline entrance, moments, card loops), so it is served as plain HTML
  // instead of being rendered by React.
  async rewrites() {
    return { beforeFiles: [{ source: "/", destination: "/index.html" }], afterFiles: [], fallback: [] };
  },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
      ],
    }];
  },
};
export default config;
