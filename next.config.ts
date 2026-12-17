import type { NextConfig } from "next";

// Changes on every deploy. The client bundle and /api/version both get this value baked in at build
// time, so a phone that still runs an older build can notice that a newer one is live.
const appBuildId = process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || "dev";

const nextConfig: NextConfig = {
  env: { APP_BUILD_ID: appBuildId },
};

export default nextConfig;
