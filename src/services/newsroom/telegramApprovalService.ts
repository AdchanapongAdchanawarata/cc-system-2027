import {
  ContentPillarKey,
  NewsroomPostRecord,
  formatThaiShortDateFromIso,
  getEveningPillarForDate,
} from "./newsroomStore";

const PILLAR_BADGE_LABELS: Record<ContentPillarKey, string> = {
  global_viral_sti: "ข่าววิทย์-เทค-นวัตกรรมโลก",
  cosmetic_health_food: "นวัตกรรมสุขภาพ • เครื่องสำอาง • อาหารอนาคต",
  agritech_value: "นวัตกรรมเกษตรมูลค่าสูง & แปรรูปเพิ่มรายได้",
  regional_economy: "เศรษฐกิจ & โอกาสธุรกิจภูมิภาคเหนือ",
  startup_playbook: "สตาร์ทอัพ & เคล็ดลับทำธุรกิจ SME",
  monthly_highlights: "MONTHLY HIGHLIGHTS • สรุปข่าวเด่นประจำเดือน",
};
import { OpenRouterBudgetStatus } from "./editorialAiService";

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

function formatCaptionHtmlForTelegramPreview(
  rawCaption: string,
  sourceUrl: string
): string {
  const lines = String(rawCaption || "").split(/\r?\n/);
  return lines
    .map((line) => {
      const trimmed = line.trim();
      // 1. Make "ที่มา: ..." or "ภาพและข้อมูลต้นฉบับ: ..." line clickable in Telegram preview ONLY (while FB/IG caption stays 100% URL-free!)
      if (/^(?:ที่มา|ภาพและข้อมูลต้นฉบับ|ภาพและข้อมูล)\s*:/i.test(trimmed) && sourceUrl) {
        const prefixMatch = /^((?:ที่มา|ภาพและข้อมูลต้นฉบับ|ภาพและข้อมูล)\s*:)\s*(.*)$/i.exec(
          trimmed
        );
        const prefix = prefixMatch ? prefixMatch[1] : "ที่มา:";
        const labelPart = (prefixMatch ? prefixMatch[2] : trimmed)
          .replace(/\s*\(https?:\/\/[^)]+\)\s*$/, "")
          .trim();
        return `${escapeTelegramHtml(prefix)} <a href="${escapeTelegramHtml(
          sourceUrl
        )}">${escapeTelegramHtml(labelPart || "เปิดอ่านต้นฉบับ")}</a>`;
      }

      // 1B. Make per-item "👉 อ่านข่าวเต็ม: https://..." lines clickable links in Telegram preview!
      const readMoreMatch = /^(👉\s*อ่านข่าวเต็ม\s*:\s*)(https?:\/\/\S+)\s*$/i.exec(
        trimmed
      );
      if (readMoreMatch) {
        return `${escapeTelegramHtml(
          readMoreMatch[1]
        )}<a href="${escapeTelegramHtml(
          readMoreMatch[2]
        )}">${escapeTelegramHtml(readMoreMatch[2])}</a>`;
      }

      // 2. Fix Telegram's Thai vowel hashtag highlighting bug (e.g. สระอู / ไม้หันอากาศ breaking purple highlight mid-word)
      // so every Thai & English hashtag renders 100% full clickable link from start to finish!
      if (trimmed.includes("#")) {
        return escapeTelegramHtml(line).replace(
          /#([\p{L}\p{M}\p{N}_]+)/gu,
          (_full, tagBody) =>
            `<a href="https://www.facebook.com/hashtag/${encodeURIComponent(
              tagBody
            )}">#${tagBody}</a>`
        );
      }

      return escapeTelegramHtml(line);
    })
    .join("\n");
}

export async function sendTelegramApprovalCard(params: {
  botToken: string;
  chatId: string;
  post: NewsroomPostRecord;
  jpegBuffer: Buffer;
  publishTimeBkk: string;
  budgetStatus?: OpenRouterBudgetStatus;
  notePrefix?: string;
}): Promise<{ ok: boolean; messageId?: number; error?: string }> {
  try {
    const thaiDate = formatThaiShortDateFromIso(params.post.targetPublishDate);
    const slot = params.post.slot || "morning";
    const pillarLabel =
      (params.post.pillar && PILLAR_BADGE_LABELS[params.post.pillar]) ||
      getEveningPillarForDate(params.post.targetPublishDate).labelThai;
    const slotBadge =
      slot === "monthly_highlights"
        ? `🌟 <b>รอบเที่ยงวันสิ้นเดือน ${params.publishTimeBkk} น. (MONTHLY HIGHLIGHTS)</b>`
        : slot === "evening"
        ? `🌙 <b>รอบค่ำ ${params.publishTimeBkk} น. (${pillarLabel})</b>`
        : `🌅 <b>รอบเช้า ${params.publishTimeBkk} น. (${
            PILLAR_BADGE_LABELS[params.post.pillar || "global_viral_sti"]
          })</b>`;

    const headerNote = params.notePrefix ? `${params.notePrefix}\n\n` : "";

    const budgetLine = params.budgetStatus
      ? `\n💳 <b>งบ Claude เดือนนี้:</b> ใช้ไป <code>$${params.budgetStatus.spendUsd.toFixed(
          4
        )} / $${params.budgetStatus.limitUsd.toFixed(2)}</code> (คงเหลือ <code>$${params.budgetStatus.remainingUsd.toFixed(
          3
        )}</code> • ข่าวนี้ <code>${(
          params.post.totalTokens || 0
        ).toLocaleString()} tokens</code>)`
      : "";

    const formattedCaptionHtml = formatCaptionHtmlForTelegramPreview(
      params.post.captionText,
      params.post.sourceUrl
    );

    const previewText =
      `${headerNote}🗞️ <b>ตรวจข่าวล่วงหน้า — กำหนดโพสต์ ${thaiDate}</b>\n` +
      `${slotBadge}\n` +
      `📲 <b>ช่องทางโพสต์อัตโนมัติ:</b> 📘 Facebook Page (cmustep) + 📸 Instagram (@cmustep)\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `${formattedCaptionHtml}\n` +
      `━━━━━━━━━━━━━━━━━━` +
      `${budgetLine}\n\n` +
      `💡 <i>กด <b>"✅ OK อนุมัติ"</b> ด้านล่าง หรือกด Reply ข้อความนี้เพื่อสั่งแก้สำนวน/ส่งรูปใหม่มาแทนได้เลยครับ</i>`;

    const replyMarkup = {
      inline_keyboard: [
        [
          {
            text: `✅ OK อนุมัติ (${thaiDate} • ${params.publishTimeBkk} น.)`,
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

    const sendPhotoWithRetry = async (
      captionHtml: string,
      withMarkup: boolean
    ) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const f = new FormData();
          f.append("chat_id", params.chatId.trim());
          f.append(
            "photo",
            new Blob([new Uint8Array(params.jpegBuffer)], {
              type: "image/jpeg",
            }),
            `step_${slot}_${params.post.targetPublishDate}.jpg`
          );
          f.append("caption", captionHtml);
          f.append("parse_mode", "HTML");
          if (withMarkup) {
            f.append("reply_markup", JSON.stringify(replyMarkup));
          }
          const r = await fetch(
            `https://api.telegram.org/bot${params.botToken.trim()}/sendPhoto`,
            {
              method: "POST",
              body: f,
              signal: AbortSignal.timeout(35000),
            }
          );
          const d = await r.json();
          if (d?.ok) return d;
          if (attempt === 1) return d;
        } catch (e: any) {
          if (attempt === 1) throw e;
        }
        await new Promise((res) => setTimeout(res, 1200));
      }
      return { ok: false, description: "Telegram sendPhoto retry exhausted" };
    };

    if (previewText.length <= 980) {
      const data = await sendPhotoWithRetry(previewText, true);
      if (!data?.ok) {
        return {
          ok: false,
          error: data?.description || "ส่งรูปเข้า Telegram ไม่สำเร็จ",
        };
      }
      return { ok: true, messageId: data.result?.message_id };
    }

    // For full captions (> 980 chars), send Retina Artwork photo first, then reply with full caption + buttons
    const shortPhotoCaption = `🖼️ <b>Artwork ${thaiDate} (${
      slot === "monthly_highlights"
        ? "Monthly Highlights"
        : slot === "evening"
        ? "รอบค่ำ"
        : "รอบเช้า"
    } ${params.publishTimeBkk} น. • FB + IG)</b> — ${escapeTelegramHtml(
      params.post.headlineLines.join(" ")
    )}`;

    const photoData = await sendPhotoWithRetry(shortPhotoCaption, false);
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
          disable_web_page_preview: true,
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
