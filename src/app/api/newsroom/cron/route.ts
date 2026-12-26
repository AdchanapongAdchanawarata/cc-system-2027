import { NextResponse } from "next/server";
import { runNewsroomScheduledCycle } from "@/services/newsroom/newsroomOrchestrator";

export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const jobParam = url.searchParams.get("job");
    const forceJob =
      jobParam === "publish" || jobParam === "draft" || jobParam === "reminder"
        ? jobParam
        : undefined;

    const result = await runNewsroomScheduledCycle({
      appOrigin:
        url.origin ||
        process.env.NEXT_PUBLIC_APP_URL ||
        "https://ccteam.vercel.app",
      forceJob,
    });

    return NextResponse.json(result);
  } catch (err: any) {
    console.error("[Newsroom Cron Error]:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Cron execution error" },
      { status: 500 }
    );
  }
}
