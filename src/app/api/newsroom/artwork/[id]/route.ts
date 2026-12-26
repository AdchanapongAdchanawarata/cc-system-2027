import { NextResponse } from "next/server";
import { loadRenderedArtworkBuffer } from "@/services/newsroom/newsroomStore";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const buf = await loadRenderedArtworkBuffer(id);
  if (!buf) {
    return new NextResponse("Artwork not found", { status: 404 });
  }

  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(buf.byteLength),
      "Cache-Control": "public, max-age=86400, s-maxage=86400",
    },
  });
}
