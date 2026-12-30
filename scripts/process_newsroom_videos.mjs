#!/usr/bin/env node
/**
 * Thin Cloud Trigger for Autonomous Video Reel Rendering
 * Invokes the Vercel Serverless Cloud Video Renderer (`/api/newsroom-video/render`),
 * which uses `vdo_template/16_9_frame.png` + ElevenLabs `Mart` + AI Vision Topic-Verified Visuals + `ffmpeg-static`.
 */
const appOrigin =
  process.env.NEXT_PUBLIC_APP_URL || "https://ccteam.vercel.app";
const postId = process.argv[2] || process.env.VIDEO_POST_ID || "";

const res = await fetch(
  `${appOrigin.replace(/\/$/, "")}/api/newsroom-video/render`,
  {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(postId ? { postId } : {}),
    signal: AbortSignal.timeout(62000),
  }
);

const json = await res.json().catch(() => ({}));
console.log("Cloud Video Renderer Response:", res.status, JSON.stringify(json));
if (!res.ok) {
  process.exit(1);
}
