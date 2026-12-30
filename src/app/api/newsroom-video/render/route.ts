import { NextResponse } from "next/server";
import { renderAndDeliverQueuedVideoReel } from "@/services/newsroom/videoReelCloudRenderer";
import { loadNewsroomPosts } from "@/services/newsroom/newsroomStore";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const appOrigin =
      new URL(request.url).origin ||
      process.env.NEXT_PUBLIC_APP_URL ||
      "https://ccteam.vercel.app";

    let targetPostId = String(body.postId || "").trim();
    if (!targetPostId) {
      const posts = await loadNewsroomPosts();
      const pending = posts.find((p) => p.status === "video_rendering");
      if (!pending) {
        return NextResponse.json({
          success: true,
          skipped: true,
          message: "No queued video_rendering jobs",
        });
      }
      targetPostId = pending.id;
    }

    const res = await renderAndDeliverQueuedVideoReel({
      postId: targetPostId,
      appOrigin,
    });

    return NextResponse.json(
      {
        success: res.ok,
        postId: targetPostId,
        videoFileId: res.videoFileId,
        durationSec: res.durationSec,
        movingVideoScenesCount: res.movingVideoScenesCount,
        totalScenesCount: res.totalScenesCount,
        error: res.error,
      },
      { status: res.ok ? 200 : 500 }
    );
  } catch (err: any) {
    console.error("[Cloud Video Reel Renderer Error]:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Cloud video render error" },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  return POST(request);
}
