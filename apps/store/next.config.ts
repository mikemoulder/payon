import type { NextConfig } from "next";
const config: NextConfig = { agentRules: false, poweredByHeader: false, transpilePackages: ["@devpack/checkout-sdk", "@devpack/contracts"] };
export default config;
