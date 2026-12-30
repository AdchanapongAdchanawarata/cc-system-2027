import { NextResponse } from "next/server";
import {
  getNewsroomPostById,
  loadNewsroomSettings,
} from "@/services/newsroom/newsroomStore";

export const maxDuration = 60;

export async function GET(
  _request: Request,
  context: { params: Promise<{ postId: string }> }
) {
  try {
    const { postId: rawParam } = await context.params;
    const cleanId = String(rawParam || "").replace(/\.mp4$/i, "");
    const [post, settings] = await Promise.all([
      getNewsroomPostById(cleanId),
      loadNewsroomSettings(),
    ]);

    if (!post || !post.telegramVideoFileId || !settings.telegramBotToken) {
      return NextResponse.json(
        { error: "Video reel not found" },
        { status: 404 }
      );
    }

    const fileMetaRes = await fetch(
      `https://api.telegram.org/bot${settings.telegramBotToken.trim()}/getFile?file_id=${encodeURIComponent(
        post.telegramVideoFileId
      )}`,
      { signal: AbortSignal.timeout(10000) }
    );
    const fileMeta = await fileMetaRes.json();
    const filePath = fileMeta?.result?.file_path;
    if (!filePath) {
      return NextResponse.json(
        { error: "Unable to resolve video file path" },
        { status: 404 }
      );
    }

    const tgFileUrl = `https://api.telegram.org/file/bot${settings.telegramBotToken.trim()}/${filePath}`;
    const vidRes = await fetch(tgFileUrl, {
      signal: AbortSignal.timeout(45000),
    });
    if (!vidRes.ok || !vidRes.body) {
      return NextResponse.json(
        { error: "Upstream video fetch failed" },
        { status: 502 }
      );
    }

    const headers = new Headers();
    headers.set("Content-Type", "video/mp4");
    headers.set("Cache-Control", "public, max-age=86400");
    const cl = vidRes.headers.get("content-length");
    if (cl) headers.set("Content-Length", cl);

    return new Response(vidRes.body, {
      status: 200,
      headers,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Video stream error" },
      { status: 500 }
    );
  }
}
