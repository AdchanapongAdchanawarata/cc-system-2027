import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
  outputFileTracingIncludes: {
    "/api/newsroom/**": [
      "./node_modules/@sparticuz/chromium/bin/**",
      "./public/fonts/lineseed/**",
      "./public/step_artwork_logo_white.png",
    ],
    "/api/cron": [
      "./node_modules/@sparticuz/chromium/bin/**",
      "./public/fonts/lineseed/**",
      "./public/step_artwork_logo_white.png",
    ],
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
