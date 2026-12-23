import { NextRequest, NextResponse } from "next/server";
import { getBillById, loadKhunThongStore } from "@/services/lineBillSplitService";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = (searchParams.get("id") || "").trim();
    const qrBillId = (searchParams.get("qrBillId") || "").trim();

    // Stream uploaded PromptPay QR image directly from LINE Content API (zero DB bloat!)
    if (qrBillId) {
      const bill = await getBillById(qrBillId);
      const lineToken = process.env.LINE_CHANNEL_ACCESS_TOKEN || "";
      if (!bill?.qrLineMessageId || !lineToken) {
        return new NextResponse("QR not found", { status: 404 });
      }
      const imgRes = await fetch(
        `https://api-data.line.me/v2/bot/message/${bill.qrLineMessageId}/content`,
        {
          headers: { Authorization: `Bearer ${lineToken}` },
        }
      );
      if (!imgRes.ok) {
        return new NextResponse("QR expired on LINE", { status: 404 });
      }
      const contentType = imgRes.headers.get("content-type") || "image/jpeg";
      const buf = await imgRes.arrayBuffer();
      return new NextResponse(buf, {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "public, max-age=86400",
        },
      });
    }

    if (id) {
      const bill = await getBillById(id);
      if (!bill) {
        return NextResponse.json(
          { success: false, error: "ไม่พบบิลนี้ในระบบ" },
          { status: 404 }
        );
      }
      return NextResponse.json({ success: true, bill });
    }

    const store = await loadKhunThongStore();
    return NextResponse.json({
      success: true,
      bills: store.bills.slice(0, 25),
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Internal error" },
      { status: 500 }
    );
  }
}
