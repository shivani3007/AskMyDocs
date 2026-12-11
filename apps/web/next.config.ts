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
  // Local dev: proxy /api/* to the Express server (strips the /api prefix).
  // Production/Vercel: vercel.json routes /api/* to the Express service,
  // so no proxy here (a proxy back to our own domain causes 508 loops).
  const apiInternalUrl =
    process.env.API_INTERNAL_URL ??
    (process.env.NODE_ENV === "development" ? "http://localhost:4000" : undefined);

  if (!apiInternalUrl) return [];

  return [
    {
      source: "/api/:path*",
      destination: `${apiInternalUrl.replace(/\/$/, "")}/:path*`,
    },
  ];
},
};

export default nextConfig;
