import { NextResponse } from "next/server";
import {
  formatThaiShortDateFromIso,
  getNewsroomPostById,
  loadNewsroomPosts,
  loadNewsroomSettings,
  upsertNewsroomPost,
} from "@/services/newsroom/newsroomStore";
import {
  answerTelegramCallbackQuery,
  downloadTelegramPhotoBuffer,
  escapeTelegramHtml,
  sendTelegramTextMessage,
} from "@/services/newsroom/telegramApprovalService";
import {
  generateDraftAndDispatchTelegram,
  updateOrReviseDraftPost,
} from "@/services/newsroom/newsroomOrchestrator";

export const maxDuration = 60;

const OK_APPROVAL_REGEX = /^(ok|okay|yes|approve|approved|โอเค|ตกลง|อนุมัติ|ผ่าน|โพสต์เลย|ดีเลย)\s*[!👍✅]*$/i;

export async function POST(request: Request) {
  try {
    const settings = await loadNewsroomSettings();
    if (!settings.telegramBotToken) {
      return NextResponse.json({ ok: true, ignored: "No bot token" });
    }

    // Optional webhook secret verification
    if (settings.telegramWebhookSecret) {
      const headerSecret =
        request.headers.get("x-telegram-bot-api-secret-token") || "";
      if (headerSecret && headerSecret !== settings.telegramWebhookSecret) {
        return NextResponse.json({ ok: false }, { status: 401 });
      }
    }

    const update = await request.json().catch(() => null);
    if (!update) return NextResponse.json({ ok: true });

    const appOrigin =
      new URL(request.url).origin ||
      process.env.NEXT_PUBLIC_APP_URL ||
      "https://ccteam.vercel.app";

    // 1. Handle Inline Keyboard Button Clicks
    if (update.callback_query) {
      const cq = update.callback_query;
      const dataStr = String(cq.data || "");
      const chatId = String(cq.message?.chat?.id || settings.telegramChatId || "");
      const actorName =
        cq.from?.first_name || cq.from?.username || "Telegram Approver";

      // Restrict approval strictly to configured approval chat if set
      if (
        settings.telegramChatId &&
        chatId &&
        chatId !== String(settings.telegramChatId).trim()
      ) {
        await answerTelegramCallbackQuery({
          botToken: settings.telegramBotToken,
          callbackQueryId: cq.id,
          text: "ไม่อนุญาตสำหรับห้องแชทนี้",
        });
        return NextResponse.json({ ok: true });
      }

      const [action, postId] = dataStr.split(":");
      if (!postId) return NextResponse.json({ ok: true });

      const post = await getNewsroomPostById(postId);
      if (!post) {
        await answerTelegramCallbackQuery({
          botToken: settings.telegramBotToken,
          callbackQueryId: cq.id,
          text: "ไม่พบรายการข่าวนี้ในระบบ",
        });
        return NextResponse.json({ ok: true });
      }

      if (action === "nr_ok") {
        const thaiDate = formatThaiShortDateFromIso(post.targetPublishDate);
        const slotTime =
          (post.slot || "morning") === "evening"
            ? settings.eveningPublishTimeBkk || "20:30"
            : settings.publishTimeBkk || "08:30";
        const approved = await upsertNewsroomPost({
          ...post,
          status: "approved_scheduled",
          approvedBy: actorName,
          approvedAt: new Date().toISOString(),
          revisionHistory: [
            ...(post.revisionHistory || []),
            {
              timestamp: new Date().toISOString(),
              actor: actorName,
              note: "กดปุ่ม ✅ OK อนุมัติผ่าน Telegram",
            },
          ],
        });

        await answerTelegramCallbackQuery({
          botToken: settings.telegramBotToken,
          callbackQueryId: cq.id,
          text: `✅ อนุมัติแล้ว! ระบบจะโพสต์วันที่ ${thaiDate} เวลา ${slotTime} น.`,
        });

        await sendTelegramTextMessage({
          botToken: settings.telegramBotToken,
          chatId,
          replyToMessageId: cq.message?.message_id,
          htmlText:
            `✅ <b>อนุมัติข่าวเรียบร้อยแล้วครับ</b> (โดย ${escapeTelegramHtml(actorName)})\n` +
            `📅 กำหนดโพสต์อัตโนมัติลง FB &amp; IG: <b>${thaiDate} เวลา ${slotTime} น.</b>\n` +
            `📌 พาดหัว: <i>${escapeTelegramHtml(approved.headlineLines.join(" "))}</i>`,
        });

        return NextResponse.json({ ok: true });
      }

      if (action === "nr_polish") {
        await answerTelegramCallbackQuery({
          botToken: settings.telegramBotToken,
          callbackQueryId: cq.id,
          text: "✨ กำลังเกลาสำนวนและเรนเดอร์การ์ดใหม่ให้ครับ...",
        });

        await updateOrReviseDraftPost({
          postId: post.id,
          appOrigin,
          feedbackInstruction:
            "เกลาพาดหัวและเนื้อหาใหม่ให้เป็นเรื่องเล่าความเรียงต่อเนื่องลื่นไหล มีใจความชัดเจน อธิบายเหตุและผลให้เข้าใจง่ายรวดเดียวจบ ห้ามแยกเป็นข้อย่อย • และปรับคำถามชวนคุยท้ายโพสต์ให้เชื่อมกับเนื้อหาข่าวอย่างเป็นธรรมชาติ",
          sendToTelegram: true,
          actor: `${actorName} (Telegram Polish)`,
        });
        return NextResponse.json({ ok: true });
      }

      if (action === "nr_next") {
        await answerTelegramCallbackQuery({
          botToken: settings.telegramBotToken,
          callbackQueryId: cq.id,
          text: "🔄 กำลังคัดเลือกข่าวต่างประเทศชิ้นใหม่ให้ครับ...",
        });

        await upsertNewsroomPost({
          ...post,
          status: "rejected",
          revisionHistory: [
            ...(post.revisionHistory || []),
            {
              timestamp: new Date().toISOString(),
              actor: actorName,
              note: "กดปุ่มขอเปลี่ยนข่าวชิ้นใหม่ใน Telegram",
            },
          ],
        });

        await generateDraftAndDispatchTelegram({
          appOrigin,
          targetPublishDate: post.targetPublishDate,
          slot: post.slot || "morning",
          pillarOverride: post.pillar,
          excludeUrls: [post.sourceUrl],
          excludeSourceCredits: [post.photoCredit],
          sendToTelegram: true,
          actor: `${actorName} (Telegram Next Story)`,
        });
        return NextResponse.json({ ok: true });
      }

      if (action === "nr_reject") {
        await upsertNewsroomPost({
          ...post,
          status: "rejected",
          revisionHistory: [
            ...(post.revisionHistory || []),
            {
              timestamp: new Date().toISOString(),
              actor: actorName,
              note: "ยกเลิกข่าวนี้ผ่าน Telegram",
            },
          ],
        });

        await answerTelegramCallbackQuery({
          botToken: settings.telegramBotToken,
          callbackQueryId: cq.id,
          text: "❌ ยกเลิกข่าวนี้เรียบร้อยครับ",
        });

        await sendTelegramTextMessage({
          botToken: settings.telegramBotToken,
          chatId,
          replyToMessageId: cq.message?.message_id,
          htmlText: `❌ <b>ยกเลิกรายการข่าวนี้เรียบร้อยแล้วครับ</b> (ระบบจะไม่โพสต์ข่าวนี้)`,
        });
        return NextResponse.json({ ok: true });
      }
    }

    // 2. Handle Natural Text Replies or Replacement Real Photos in Telegram Chat
    if (update.message) {
      const msg = update.message;
      const chatId = String(msg.chat?.id || "");
      if (
        settings.telegramChatId &&
        chatId !== String(settings.telegramChatId).trim()
      ) {
        return NextResponse.json({ ok: true });
      }

      const actorName =
        msg.from?.first_name || msg.from?.username || "Telegram Approver";
      const text = String(msg.text || msg.caption || "").trim();

      // Auto-bind Chat ID on first /start if not yet configured, and reply with confirmation
      if (/^\/(start|chatid|id)\b/i.test(text) || !settings.telegramChatId) {
        let autoBound = false;
        if (!settings.telegramChatId && chatId) {
          const { saveNewsroomSettings } = await import(
            "@/services/newsroom/newsroomStore"
          );
          await saveNewsroomSettings({ telegramChatId: chatId });
          autoBound = true;
        }
        await sendTelegramTextMessage({
          botToken: settings.telegramBotToken,
          chatId,
          htmlText: autoBound
            ? `✅ <b>เชื่อมต่อห้องตรวจอนุมัติข่าว CMU STeP สำเร็จอัตโนมัติแล้วครับ!</b>\n` +
              `📌 <b>Chat ID:</b> <code>${escapeTelegramHtml(chatId)}</code>\n` +
              `📅 ระบบพร้อมส่งข่าว + Artwork ให้กด <b>"✅ OK อนุมัติ"</b> ล่วงหน้า 1 วันในห้องนี้ทันทีครับ`
            : `🤖 <b>CMU STeP AI Newsroom Bot พร้อมทำงานครับ!</b>\n` +
              `📌 <b>Telegram Chat ID ของห้องนี้คือ:</b> <code>${escapeTelegramHtml(chatId)}</code>`,
        });
        return NextResponse.json({ ok: true });
      }

      // Locate target draft (either matched by reply_to_message_id or latest pending draft)
      const allPosts = await loadNewsroomPosts();
      const repliedMsgId = msg.reply_to_message?.message_id;
      let targetDraft = repliedMsgId
        ? allPosts.find((p) => p.telegramMessageId === repliedMsgId)
        : null;
      if (!targetDraft) {
        targetDraft =
          allPosts.find((p) => p.status === "draft_pending_approval") || null;
      }

      if (!targetDraft) return NextResponse.json({ ok: true });

      // 2A. Quick text "ok" / "อนุมัติ"
      if (text && OK_APPROVAL_REGEX.test(text) && !msg.photo) {
        const thaiDate = formatThaiShortDateFromIso(
          targetDraft.targetPublishDate
        );
        await upsertNewsroomPost({
          ...targetDraft,
          status: "approved_scheduled",
          approvedBy: actorName,
          approvedAt: new Date().toISOString(),
          revisionHistory: [
            ...(targetDraft.revisionHistory || []),
            {
              timestamp: new Date().toISOString(),
              actor: actorName,
              note: `พิมพ์ตอบอนุมัติ "${text}" ใน Telegram`,
            },
          ],
        });

        await sendTelegramTextMessage({
          botToken: settings.telegramBotToken,
          chatId,
          replyToMessageId: msg.message_id,
          htmlText:
            `✅ <b>รับทราบ OK อนุมัติเรียบร้อยครับ!</b>\n` +
            `📅 ระบบล็อกคิวโพสต์อัตโนมัติวันที่ <b>${thaiDate} เวลา ${settings.publishTimeBkk} น.</b> เรียบร้อยครับ`,
        });
        return NextResponse.json({ ok: true });
      }

      // 2B. Photo replacement sent in Telegram (with optional edit instruction in caption)
      if (Array.isArray(msg.photo) && msg.photo.length > 0 && repliedMsgId) {
        const largestPhoto = msg.photo[msg.photo.length - 1];
        const photoBuf = await downloadTelegramPhotoBuffer({
          botToken: settings.telegramBotToken,
          fileId: largestPhoto.file_id,
        });
        if (photoBuf) {
          await sendTelegramTextMessage({
            botToken: settings.telegramBotToken,
            chatId,
            replyToMessageId: msg.message_id,
            htmlText: `🖼️ กำลังนำรูปภาพใหม่ไปจัดวาง Artwork ฟอร์แมต STeP ให้ครับ...`,
          });

          await updateOrReviseDraftPost({
            postId: targetDraft.id,
            appOrigin,
            feedbackInstruction: text || undefined,
            replacementPhotoBuffer: photoBuf,
            replacementPhotoMime: "image/jpeg",
            sendToTelegram: true,
            actor: `${actorName} (Telegram Photo Replace)`,
          });
        }
        return NextResponse.json({ ok: true });
      }

      // 2C. Reply with natural language edit instruction (when replying to bot's draft card)
      if (text && repliedMsgId) {
        await sendTelegramTextMessage({
          botToken: settings.telegramBotToken,
          chatId,
          replyToMessageId: msg.message_id,
          htmlText: `✍️ กำลังปรับแก้พาดหัว/แคปชันและเรนเดอร์ Artwork ใหม่ตามคำสั่งครับ...`,
        });

        await updateOrReviseDraftPost({
          postId: targetDraft.id,
          appOrigin,
          feedbackInstruction: text,
          sendToTelegram: true,
          actor: `${actorName} (Telegram Reply Edit)`,
        });
        return NextResponse.json({ ok: true });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("[Telegram Newsroom Webhook Error]:", err);
    return NextResponse.json({ ok: true, warning: err?.message });
  }
}
