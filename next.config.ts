import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [
    "@sparticuz/chromium",
    "puppeteer-core",
    "ffmpeg-static",
    "@resvg/resvg-js",
  ],
  outputFileTracingIncludes: {
    "/api/newsroom/**": [
      "./node_modules/@sparticuz/chromium/bin/**",
      "./public/fonts/lineseed/**",
      "./public/step_artwork_logo_white.png",
    ],
    "/api/newsroom-video/render": [
      "./node_modules/ffmpeg-static/**",
      "./node_modules/@resvg/resvg-js*/**",
      "./vdo_template/16_9_frame.png",
      "./public/fonts/lineseed/**",
      "./public/audio/step_innovation_tech_bgm.mp3",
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
