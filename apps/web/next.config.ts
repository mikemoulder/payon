import type { NextConfig } from "next";

const config: NextConfig = {
  agentRules: false,
  transpilePackages: ["@devpack/contracts"],
  poweredByHeader: false,
  // The homepage is the PayOn app's page (public/app.html). The PayOn Business homepage, a static page built
  // with the taste-skill kit (public/index.html and public/assets), lives at /business. Its scripts reshape the
  // DOM (headline entrance, moments, card loops), so both are served as plain HTML instead of being rendered by React.
  async rewrites() {
    return { beforeFiles: [{ source: "/", destination: "/app.html" }, { source: "/business", destination: "/index.html" }], afterFiles: [], fallback: [] };
  },
  async redirects() {
    return [
      { source: "/merchants", destination: "/business", permanent: false },
      // The latest PayOn Android build, from its GitHub release.
      { source: "/download", destination: "https://github.com/mikemoulder/payon/releases/download/seeker-v1.0.0/payon-seeker-1.0.0.apk", permanent: false },
    ];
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
