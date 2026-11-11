import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Native libSQL bindings must stay outside the server bundle.
  serverExternalPackages: ["@libsql/client", "@node-rs/argon2"],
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
