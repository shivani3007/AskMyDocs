import type { NextConfig } from "next";
import { NEXT_PROXY_BODY_LIMIT_MB } from "./src/lib/constants";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Keep Next's request-body buffering above the API limit plus multipart framing.
    proxyClientMaxBodySize: `${NEXT_PROXY_BODY_LIMIT_MB}mb`,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async redirects() {
    return [
      {
        source: "/",
        destination: "/documents",
        permanent: false,
      },
    ];
  },
  async rewrites() {
    // On Vercel, vercel.json routes /api/* to the Express service.
    if (process.env.VERCEL) return [];

    const apiInternalUrl = (
      process.env.API_INTERNAL_URL ?? "http://localhost:4000"
    ).replace(/\/$/, "");

    return [
      // {
      //   source: "/api/:path*",
      //   destination: `${apiInternalUrl}/:path*`,
      // },
    ];
  },
};

export default nextConfig;
