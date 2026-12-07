import type { NextConfig } from "next";

// Fully static site (out/). Cache Components and Partial Prefetching are not supported with
// `output: 'export'` (see node_modules/next/dist/docs/app/guides/static-exports.md).
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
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
