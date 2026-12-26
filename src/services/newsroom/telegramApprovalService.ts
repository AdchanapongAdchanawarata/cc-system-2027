import { NewsroomPostRecord, formatThaiShortDateFromIso } from "./newsroomStore";

export interface TelegramBotProfile {
  ok: boolean;
  username?: string;
  firstName?: string;
  error?: string;
}

export async function verifyTelegramBot(
  botToken: string
): Promise<TelegramBotProfile> {
  try {
    const clean = botToken.trim();
    if (!clean) return { ok: false, error: "ยังไม่ได้ระบุ Telegram Bot Token" };
    const res = await fetch(`https://api.telegram.org/bot${clean}/getMe`, {
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json();
    if (!data?.ok) {
      return { ok: false, error: data?.description || "Bot Token ไม่ถูกต้อง" };
    }
    return {
      ok: true,
      username: data.result?.username,
      firstName: data.result?.first_name,
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || "เชื่อมต่อ Telegram API ไม่ได้" };
  }
}

export async function registerTelegramWebhook(params: {
  botToken: string;
  webhookUrl: string;
  secretToken?: string;
}): Promise<{ ok: boolean; message: string }> {
  try {
    const body: Record<string, any> = {
      url: params.webhookUrl,
      allowed_updates: ["message", "callback_query"],
    };
    if (params.secretToken) {
      body.secret_token = params.secretToken;
    }

    const res = await fetch(
      `https://api.telegram.org/bot${params.botToken.trim()}/setWebhook`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(12000),
      }
    );
    const data = await res.json();
    if (!data?.ok) {
      return {
        ok: false,
        message: data?.description || "ตั้งค่า Telegram Webhook ไม่สำเร็จ",
      };
    }
    return {
      ok: true,
      message: `ผูก Telegram Webhook สำเร็จ (${params.webhookUrl})`,
    };
  } catch (err: any) {
    return { ok: false, message: err?.message || "เกิดข้อผิดพลาดในการตั้ง Webhook" };
  }
}

export async function sendTelegramApprovalCard(params: {
  botToken: string;
  chatId: string;
  post: NewsroomPostRecord;
  jpegBuffer: Buffer;
  publishTimeBkk: string;
  notePrefix?: string;
}): Promise<{ ok: boolean; messageId?: number; error?: string }> {
  try {
    const thaiDate = formatThaiShortDateFromIso(params.post.targetPublishDate);
    const headerNote = params.notePrefix
      ? `${params.notePrefix}\n\n`
      : "";

    const previewText =
      `${headerNote}🗞️ <b>ตรวจข่าวล่วงหน้า 1 วัน (สำหรับโพสต์ ${thaiDate} เวลา ${params.publishTimeBkk} น.)</b>\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `${escapeTelegramHtml(params.post.captionText)}\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `🔗 <b>ต้นฉบับ:</b> <a href="${escapeTelegramHtml(params.post.sourceUrl)}">${escapeTelegramHtml(params.post.sourceName)}</a>\n\n` +
      `💡 <i>กด <b>"✅ OK อนุมัติ"</b> ด้านล่าง หรือพิมพ์ตอบกลับ (Reply) ข้อความนี้เพื่อสั่งแก้พาดหัว/แคปชัน หรือส่งรูปจริงใบใหม่มาแทนได้เลยครับ</i>`;

    const replyMarkup = {
      inline_keyboard: [
        [
          {
            text: `✅ OK อนุมัติ (โพสต์ ${thaiDate} ${params.publishTimeBkk} น.)`,
            callback_data: `nr_ok:${params.post.id}`,
          },
        ],
        [
          {
            text: "✨ เกลาสำนวนใหม่",
            callback_data: `nr_polish:${params.post.id}`,
          },
          {
            text: "🔄 เปลี่ยนข่าวใหม่",
            callback_data: `nr_next:${params.post.id}`,
          },
        ],
        [
          {
            text: "❌ ยกเลิกข่าวนี้",
            callback_data: `nr_reject:${params.post.id}`,
          },
        ],
      ],
    };

    // First send the 1080x1080 Artwork Photo directly via multipart FormData
    const form = new FormData();
    form.append("chat_id", params.chatId.trim());
    form.append(
      "photo",
      new Blob([new Uint8Array(params.jpegBuffer)], { type: "image/jpeg" }),
      `step_sti_${params.post.targetPublishDate}.jpg`
    );

    // Telegram photo captions allow up to 1,024 chars; our 5-line caption + header fits comfortably!
    if (previewText.length <= 1000) {
      form.append("caption", previewText);
      form.append("parse_mode", "HTML");
      form.append("reply_markup", JSON.stringify(replyMarkup));

      const res = await fetch(
        `https://api.telegram.org/bot${params.botToken.trim()}/sendPhoto`,
        {
          method: "POST",
          body: form,
          signal: AbortSignal.timeout(20000),
        }
      );
      const data = await res.json();
      if (!data?.ok) {
        return {
          ok: false,
          error: data?.description || "ส่งรูปเข้า Telegram ไม่สำเร็จ",
        };
      }
      return { ok: true, messageId: data.result?.message_id };
    }

    // Fallback if caption exceeds 1,000 chars: send photo first, then interactive caption card
    const photoRes = await fetch(
      `https://api.telegram.org/bot${params.botToken.trim()}/sendPhoto`,
      {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(20000),
      }
    );
    const photoData = await photoRes.json();
    if (!photoData?.ok) {
      return {
        ok: false,
        error: photoData?.description || "ส่งรูปเข้า Telegram ไม่สำเร็จ",
      };
    }

    const msgRes = await fetch(
      `https://api.telegram.org/bot${params.botToken.trim()}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: params.chatId.trim(),
          text: previewText,
          parse_mode: "HTML",
          reply_to_message_id: photoData.result?.message_id,
          reply_markup: replyMarkup,
        }),
        signal: AbortSignal.timeout(15000),
      }
    );
    const msgData = await msgRes.json();
    return {
      ok: Boolean(msgData?.ok),
      messageId: msgData?.result?.message_id || photoData.result?.message_id,
      error: msgData?.ok ? undefined : msgData?.description,
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Telegram send error" };
  }
}

export async function sendTelegramTextMessage(params: {
  botToken: string;
  chatId: string;
  htmlText: string;
  replyToMessageId?: number;
}): Promise<boolean> {
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${params.botToken.trim()}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: params.chatId.trim(),
          text: params.htmlText,
          parse_mode: "HTML",
          disable_web_page_preview: true,
          ...(params.replyToMessageId
            ? { reply_to_message_id: params.replyToMessageId }
            : {}),
        }),
        signal: AbortSignal.timeout(12000),
      }
    );
    const data = await res.json();
    return Boolean(data?.ok);
  } catch {
    return false;
  }
}

export async function answerTelegramCallbackQuery(params: {
  botToken: string;
  callbackQueryId: string;
  text: string;
}): Promise<void> {
  try {
    await fetch(
      `https://api.telegram.org/bot${params.botToken.trim()}/answerCallbackQuery`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          callback_query_id: params.callbackQueryId,
          text: params.text,
          show_alert: false,
        }),
        signal: AbortSignal.timeout(8000),
      }
    );
  } catch {}
}

export async function downloadTelegramPhotoBuffer(params: {
  botToken: string;
  fileId: string;
}): Promise<Buffer | null> {
  try {
    const token = params.botToken.trim();
    const infoRes = await fetch(
      `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(
        params.fileId
      )}`,
      { signal: AbortSignal.timeout(10000) }
    );
    const info = await infoRes.json();
    const filePath = info?.result?.file_path;
    if (!filePath) return null;

    const binRes = await fetch(
      `https://api.telegram.org/file/bot${token}/${filePath}`,
      { signal: AbortSignal.timeout(15000) }
    );
    if (!binRes.ok) return null;
    return Buffer.from(await binRes.arrayBuffer());
  } catch {
    return null;
  }
}

export function escapeTelegramHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
