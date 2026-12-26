import { NextResponse } from "next/server";
import {
  formatThaiShortDateFromIso,
  getBangkokDateParts,
  getNewsroomPostById,
  loadNewsroomPosts,
  loadNewsroomSettings,
  saveNewsroomSettings,
  upsertNewsroomPost,
} from "@/services/newsroom/newsroomStore";
import {
  registerTelegramWebhook,
  sendTelegramTextMessage,
  verifyTelegramBot,
} from "@/services/newsroom/telegramApprovalService";
import {
  exchangeAndDiscoverMetaAccounts,
  verifyMetaConnection,
} from "@/services/newsroom/metaSocialPublishService";
import {
  executePublishForApprovedPost,
  generateDraftAndDispatchTelegram,
  updateOrReviseDraftPost,
} from "@/services/newsroom/newsroomOrchestrator";

export const maxDuration = 60;

function maskToken(t?: string): string {
  if (!t) return "";
  if (t.length <= 10) return "••••••••";
  return `${t.slice(0, 6)}••••••${t.slice(-4)}`;
}

export async function GET() {
  try {
    const [settings, posts] = await Promise.all([
      loadNewsroomSettings(),
      loadNewsroomPosts(),
    ]);
    const hasGeminiKey = Boolean(
      process.env.GEMINI_API_KEY ||
        process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
        process.env.NEXT_PUBLIC_GEMINI_API_KEY
    );

    return NextResponse.json({
      success: true,
      bangkokNow: getBangkokDateParts(0),
      bangkokTomorrow: getBangkokDateParts(1),
      hasGeminiKey,
      settings: {
        ...settings,
        telegramBotTokenMasked: maskToken(settings.telegramBotToken),
        metaPageAccessTokenMasked: maskToken(settings.metaPageAccessToken),
        metaAppSecretMasked: maskToken(settings.metaAppSecret),
        anthropicApiKeyMasked: maskToken(settings.anthropicApiKey),
      },
      posts,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to load newsroom state" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const action = String(body.action || "");
    const appOrigin =
      body.appOrigin ||
      new URL(request.url).origin ||
      process.env.NEXT_PUBLIC_APP_URL ||
      "https://ccteam.vercel.app";

    if (action === "save_settings") {
      const patch = body.settings || {};
      const saved = await saveNewsroomSettings(patch);
      return NextResponse.json({
        success: true,
        message: "บันทึกการตั้งค่า Agentic AI Newsroom เรียบร้อยแล้ว",
        settings: saved,
      });
    }

    if (action === "test_telegram") {
      const current = await loadNewsroomSettings();
      const token = (body.telegramBotToken || current.telegramBotToken || "").trim();
      const chatId = (body.telegramChatId || current.telegramChatId || "").trim();

      const botCheck = await verifyTelegramBot(token);
      if (!botCheck.ok) {
        return NextResponse.json(
          { success: false, error: botCheck.error },
          { status: 400 }
        );
      }

      let chatSent = false;
      if (chatId) {
        chatSent = await sendTelegramTextMessage({
          botToken: token,
          chatId,
          htmlText:
            `✅ <b>เชื่อมต่อ Telegram สำเร็จ!</b>\n` +
            `🤖 บอท: <b>@${botCheck.username}</b>\n` +
            `📅 รอบส่งข่าวตรวจล่วงหน้า: ทุกวัน <b>${current.draftTimeBkk} น.</b>\n` +
            `🚀 รอบโพสต์จริงวันถัดไป: <b>${current.publishTimeBkk} น.</b>`,
        });
      }

      return NextResponse.json({
        success: true,
        botUsername: botCheck.username,
        chatSent,
        message: chatId
          ? chatSent
            ? `เชื่อมต่อ @${botCheck.username} และส่งข้อความทดสอบเข้าแชทสำเร็จ!`
            : `พบ @${botCheck.username} แต่ส่งเข้า Chat ID ${chatId} ไม่สำเร็จ (กรุณากด Start บอทใน Telegram ก่อน)`
          : `ตรวจสอบ Token สำเร็จ (@${botCheck.username}) — กรุณาระบุ Chat ID`,
      });
    }

    if (action === "register_telegram_webhook") {
      const current = await loadNewsroomSettings();
      const token = (body.telegramBotToken || current.telegramBotToken || "").trim();
      const webhookUrl = `${appOrigin.replace(/\/$/, "")}/api/newsroom/telegram-webhook`;
      const secret =
        current.telegramWebhookSecret ||
        `step_nr_${Math.random().toString(36).slice(2, 12)}`;

      const reg = await registerTelegramWebhook({
        botToken: token,
        webhookUrl,
        secretToken: secret,
      });

      if (reg.ok) {
        await saveNewsroomSettings({
          telegramBotToken: token,
          telegramWebhookSecret: secret,
        });
      }

      return NextResponse.json({
        success: reg.ok,
        webhookUrl,
        message: reg.message,
      });
    }

    if (action === "exchange_meta_token") {
      const ex = await exchangeAndDiscoverMetaAccounts({
        inputAccessToken: String(body.inputAccessToken || ""),
        appId: body.metaAppId ? String(body.metaAppId) : undefined,
        appSecret: body.metaAppSecret ? String(body.metaAppSecret) : undefined,
      });

      if (!ex.ok || !ex.pages?.length) {
        return NextResponse.json(
          { success: false, error: ex.error || "ไม่พบเพจในระบบ Meta" },
          { status: 400 }
        );
      }

      // Prefer CMU STeP page automatically if multiple pages are managed
      const chosen =
        ex.pages.find((p) =>
          /step|science and technology park|อุทยานวิทยาศาสตร์/i.test(p.pageName)
        ) || ex.pages[0];

      const saved = await saveNewsroomSettings({
        metaAppId: body.metaAppId || undefined,
        metaAppSecret: body.metaAppSecret || undefined,
        metaPageId: chosen.pageId,
        metaPageName: chosen.pageName,
        metaPageAccessToken: chosen.pageAccessToken,
        metaIgBusinessId: chosen.igBusinessId || "",
        metaIgUsername: chosen.igUsername || "",
        metaTokenUpdatedAt: new Date().toISOString(),
      });

      return NextResponse.json({
        success: true,
        pages: ex.pages,
        selectedPage: chosen,
        settings: saved,
        message: chosen.igUsername
          ? `เชื่อมต่อเพจ "${chosen.pageName}" และ IG "@${chosen.igUsername}" พร้อมสร้าง Never-Expiring Token สำเร็จ!`
          : `เชื่อมต่อเพจ "${chosen.pageName}" สำเร็จ! (ยังไม่พบบัญชี IG Business ที่ผูกกับเพจนี้)`,
      });
    }

    if (action === "test_meta") {
      const current = await loadNewsroomSettings();
      const check = await verifyMetaConnection(current);
      return NextResponse.json({
        success: check.ok,
        pageName: check.pageName,
        igUsername: check.igUsername,
        error: check.error,
        message: check.ok
          ? `เชื่อมต่อเพจ "${check.pageName}"${
              check.igUsername ? ` + IG @${check.igUsername}` : ""
            } พร้อมใช้งาน 100%`
          : check.error,
      });
    }

    if (action === "generate_draft_now") {
      const res = await generateDraftAndDispatchTelegram({
        appOrigin,
        targetPublishDate: body.targetPublishDate || undefined,
        preferredTopicHint: body.preferredTopicHint || undefined,
        sendToTelegram: body.sendToTelegram !== false,
        actor: "Admin Sandbox Manual Run",
      });

      return NextResponse.json({
        success: true,
        post: res.post,
        telegramSent: res.telegramSent,
        telegramError: res.telegramError,
        engineUsed: res.engineUsed,
        message: res.telegramSent
          ? "คัดข่าว + เรนเดอร์ Artwork STeP + ส่งเข้า Telegram ให้ตรวจเรียบร้อยแล้ว!"
          : "คัดข่าวและเรนเดอร์ Artwork STeP สำเร็จแล้ว! (ยังไม่ได้ส่ง Telegram เนื่องจากยังไม่ตั้งค่าบอท)",
      });
    }

    if (action === "revise_draft") {
      const res = await updateOrReviseDraftPost({
        postId: String(body.postId || ""),
        appOrigin,
        feedbackInstruction: body.feedbackInstruction || undefined,
        manualHeadlineLines: Array.isArray(body.headlineLines)
          ? body.headlineLines
          : undefined,
        manualSubheadline: body.subheadline,
        manualCaptionText: body.captionText,
        manualPhotoPosition: body.photoPosition,
        sendToTelegram: Boolean(body.sendToTelegram),
        actor: "Admin Sandbox Studio",
      });
      return NextResponse.json({
        success: true,
        post: res.post,
        telegramSent: res.telegramSent,
        message: "อัปเดตพาดหัว/แคปชันและเรนเดอร์ Artwork ใหม่สำเร็จแล้ว",
      });
    }

    if (action === "approve_draft") {
      const post = await getNewsroomPostById(String(body.postId || ""));
      if (!post) {
        return NextResponse.json(
          { success: false, error: "ไม่พบรายการข่าว" },
          { status: 404 }
        );
      }
      const thaiDate = formatThaiShortDateFromIso(post.targetPublishDate);
      const saved = await upsertNewsroomPost({
        ...post,
        status: "approved_scheduled",
        approvedBy: "Admin Sandbox",
        approvedAt: new Date().toISOString(),
        revisionHistory: [
          ...(post.revisionHistory || []),
          {
            timestamp: new Date().toISOString(),
            actor: "Admin Sandbox",
            note: "กดอนุมัติจากหน้าจัดการหลังบ้าน",
          },
        ],
      });
      return NextResponse.json({
        success: true,
        post: saved,
        message: `อนุมัติเรียบร้อย! เตรียมโพสต์อัตโนมัติวันที่ ${thaiDate}`,
      });
    }

    if (action === "reject_draft") {
      const post = await getNewsroomPostById(String(body.postId || ""));
      if (!post) {
        return NextResponse.json(
          { success: false, error: "ไม่พบรายการข่าว" },
          { status: 404 }
        );
      }
      const saved = await upsertNewsroomPost({
        ...post,
        status: "rejected",
      });
      return NextResponse.json({
        success: true,
        post: saved,
        message: "ยกเลิกรายการข่าวนี้เรียบร้อยแล้ว",
      });
    }

    if (action === "publish_now") {
      const post = await getNewsroomPostById(String(body.postId || ""));
      if (!post) {
        return NextResponse.json(
          { success: false, error: "ไม่พบรายการข่าว" },
          { status: 404 }
        );
      }
      if (post.status === "draft_pending_approval") {
        await upsertNewsroomPost({
          ...post,
          status: "approved_scheduled",
          approvedBy: "Admin Direct Publish",
          approvedAt: new Date().toISOString(),
        });
      }
      const pub = await executePublishForApprovedPost(post.id);
      return NextResponse.json({
        success: pub.ok,
        post: pub.post,
        errors: pub.errors,
        message: pub.ok
          ? "โพสต์ขึ้น Facebook Page และ Instagram สำเร็จเรียบร้อยแล้ว!"
          : `โพสต์บางช่องทางไม่สำเร็จ: ${pub.errors.join(" | ")}`,
      });
    }

    return NextResponse.json(
      { success: false, error: `Unknown action: ${action}` },
      { status: 400 }
    );
  } catch (err: any) {
    console.error("[Newsroom Admin API Error]:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}
