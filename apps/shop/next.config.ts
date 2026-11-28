import type { NextConfig } from "next";

const config: NextConfig = {
  agentRules: false,
  transpilePackages: ["@devpack/contracts", "@devpack/checkout-sdk"],
  poweredByHeader: false,
  // The shop front is a static page built with the taste-skill kit (public/index.html and public/assets);
  // its scripts reshape the DOM, so it is served as plain HTML. Orders and the order page are Next routes.
  async rewrites() {
    return { beforeFiles: [{ source: "/", destination: "/index.html" }], afterFiles: [], fallback: [] };
  },
};
export default config;
