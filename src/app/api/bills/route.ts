import { NextRequest, NextResponse } from "next/server";
import {
  getBillById,
  loadKhunThongStore,
  verifyWebUploadedSlip,
  attachWebPromptPayQr,
} from "@/services/lineBillSplitService";
import { getLineQuotaStatus } from "@/utils/lineBotConfig";
import { recordBotActivity, recordBotMessageId } from "@/utils/lineMemoryService";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = (searchParams.get("id") || "").trim();
    const qrBillId = (searchParams.get("qrBillId") || "").trim();

    if (qrBillId) {
      const bill = await getBillById(qrBillId);
      if (bill?.qrDataUrl && bill.qrDataUrl.startsWith("data:image/")) {
        const [meta, b64] = bill.qrDataUrl.split(",");
        const mime = meta.match(/data:(image\/[^;]+)/)?.[1] || "image/jpeg";
        return new NextResponse(Buffer.from(b64, "base64"), {
          status: 200,
          headers: {
            "Content-Type": mime,
            "Cache-Control": "public, max-age=3600",
          },
        });
      }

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

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, billId, itemId, imageBase64, mimeType, qrDataUrl } = body || {};

    if (!billId) {
      return NextResponse.json(
        { success: false, error: "กรุณาระบุรหัสบิล" },
        { status: 400 }
      );
    }

    if (action === "attach_qr") {
      const res = await attachWebPromptPayQr({ billId, qrDataUrl });
      if (!res.ok) {
        return NextResponse.json(
          { success: false, error: res.error || "แนบ QR ไม่สำเร็จ" },
          { status: 400 }
        );
      }
      return NextResponse.json({ success: true, bill: res.bill });
    }

    if (action === "verify_slip") {
      if (!imageBase64) {
        return NextResponse.json(
          { success: false, error: "กรุณาเลือกรูปสลิปโอนเงิน" },
          { status: 400 }
        );
      }

      const result = await verifyWebUploadedSlip({
        billId,
        itemId,
        imageBase64,
        mimeType,
      });

      if (!result.ok) {
        return NextResponse.json(
          {
            success: false,
            error: result.error || "ตรวจสอบสลิปไม่ผ่าน",
            requireSelectPerson: Boolean(result.requireSelectPerson),
          },
          { status: 400 }
        );
      }

      // When the FINAL person pays via web and completes the bill ("จ่ายครบแล้ว 🎉"),
      // announce completion to the LINE group if safe quota buffer (>= 50) is available!
      const completedBill = result.bill;
      if (
        completedBill &&
        completedBill.status === "completed" &&
        completedBill.groupId &&
        completedBill.groupId !== "direct" &&
        result.lineMessages &&
        result.lineMessages.length > 0
      ) {
        const lineToken = process.env.LINE_CHANNEL_ACCESS_TOKEN || "";
        if (lineToken) {
          try {
            const quota = await getLineQuotaStatus();
            if (quota.remaining >= 50) {
              const pushRes = await fetch("https://api.line.me/v2/bot/message/push", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${lineToken}`,
                },
                body: JSON.stringify({
                  to: completedBill.groupId,
                  messages: result.lineMessages.slice(0, 2),
                }),
              });
              if (pushRes.ok) {
                const pData = await pushRes.json().catch(() => ({}));
                await recordBotActivity(
                  completedBill.groupId,
                  `บิล "${completedBill.title}" จ่ายครบแล้ว`
                );
                if (Array.isArray(pData?.sentMessages)) {
                  for (const m of pData.sentMessages) {
                    if (m?.id) {
                      await recordBotMessageId(
                        m.id,
                        completedBill.groupId,
                        `บิล "${completedBill.title}" จ่ายครบแล้ว`
                      );
                    }
                  }
                }
              }
            }
          } catch {}
        }
      }

      return NextResponse.json({
        success: true,
        bill: result.bill,
        paidItem: result.paidItem,
      });
    }

    return NextResponse.json(
      { success: false, error: "ไม่รู้จักคำสั่ง" },
      { status: 400 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "เกิดข้อผิดพลาดในระบบ" },
      { status: 500 }
    );
  }
}
