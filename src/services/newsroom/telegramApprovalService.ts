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
import {
  formatCleanWebsiteSourceName,
  OpenRouterBudgetStatus,
} from "./editorialAiService";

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

export function formatCaptionHtmlForTelegramPreview(
  rawCaption: string,
  _sourceUrl: string
): string {
  const lines = String(rawCaption || "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .split(/\r?\n/);
  return lines
    .map((line) => {
      const trimmed = line.trim();
      // Keep "ที่มา: <WebsiteName>" as 100% plain non-clickable text (zero embedded link in final FB/IG post caption!)
      if (/^(?:ที่มา|ภาพและข้อมูลต้นฉบับ|ภาพและข้อมูล)\s*:/i.test(trimmed)) {
        const cleanPlain = trimmed
          .replace(/\s*\(https?:\/\/[^)]+\)\s*$/, "")
          .replace(/https?:\/\/\S+/gi, "")
          .trim();
        return escapeTelegramHtml(cleanPlain);
      }

      // Fix Telegram's Thai vowel/tone-mark hashtag highlighting bug (e.g. #นวัตกรรมเกษตร #ความมั่นคงทางอาหาร #เทคโนโลยีชีวภาพ)
      // Explicit \u0E00-\u0E7F guarantees every Thai consonant, combining vowel, and tone mark stays inside 1 unbroken purple link!
      if (trimmed.includes("#")) {
        return escapeTelegramHtml(line).replace(
          /#([A-Za-z0-9_\u0E00-\u0E7F\p{L}\p{M}\p{N}]+)/gu,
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

export async function sendTelegramTopicSelectionCard(params: {
  botToken: string;
  chatId: string;
  post: NewsroomPostRecord;
  publishTimeBkk: string;
}): Promise<{ ok: boolean; messageId?: number; error?: string }> {
  try {
    const thaiDate = formatThaiShortDateFromIso(params.post.targetPublishDate);
    const isVideo = params.post.mediaFormat === "video";
    const slot = params.post.slot || "morning";
    const candidates = params.post.topicCandidates || [];

    const thaiWeekdays = [
      "วันอาทิตย์",
      "วันจันทร์",
      "วันอังคาร",
      "วันพุธ",
      "วันพฤหัสบดี",
      "วันศุกร์",
      "วันเสาร์",
    ];
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(params.post.targetPublishDate);
    const dowName = m
      ? thaiWeekdays[
          new Date(
            Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
          ).getUTCDay()
        ]
      : "";

    const formatHeader = isVideo
      ? `🎬 <b>เลือกหัวข้อคลิปวิดีโอ 30 วินาที (ก่อนพากย์เสียง &amp; เรนเดอร์จริง)</b>\n📅 กำหนดโพสต์: <b>${dowName}ที่ ${thaiDate} เวลา ${params.publishTimeBkk} น.</b> (FB + IG Reels)`
      : `🖼️ <b>เลือกหัวข้อข่าวภาพนิ่ง (ก่อนเขียน &amp; เรนเดอร์ Artwork จริง)</b>\n📅 กำหนดโพสต์: <b>${dowName}ที่ ${thaiDate} • ${
          slot === "evening" ? "รอบค่ำ" : "รอบเช้า"
        } ${params.publishTimeBkk} น.</b> (FB + IG)`;

    const itemsText = candidates
      .map((c, idx) => {
        const numEmoji = idx === 0 ? "1️⃣" : idx === 1 ? "2️⃣" : "3️⃣";
        const cleanWeb = formatCleanWebsiteSourceName(
          c.sourceName,
          c.photoCredit,
          c.sourceUrl
        );
        const safeUrl = String(c.sourceUrl || "").trim();
        const displayShortUrl =
          safeUrl.length > 64 ? `${safeUrl.slice(0, 61)}...` : safeUrl;
        const sourceRefHtml = /^https?:\/\//i.test(safeUrl)
          ? `   🔗 <b>อ้างอิงต้นทาง (${escapeTelegramHtml(
              cleanWeb
            )}):</b>\n   <a href="${escapeTelegramHtml(
              safeUrl
            )}">${escapeTelegramHtml(displayShortUrl)}</a>`
          : `   <i>(ที่มา: ${escapeTelegramHtml(cleanWeb)})</i>`;

        return (
          `${numEmoji} <b>${escapeTelegramHtml(c.titleThai)}</b>\n` +
          `   ${escapeTelegramHtml(c.summaryThai)}\n` +
          sourceRefHtml
        );
      })
      .join("\n\n");

    const htmlText =
      `${formatHeader}\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `${itemsText}\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `👆 <i>กดเลือกหัวข้อที่สนใจด้านล่าง ระบบจึงจะเริ่ม${
        isVideo
          ? "เขียนบท + พากย์เสียงคุณ Mart (ElevenLabs) + ตัดต่อคลิปตาม Template STeP"
          : "เขียนเนื้อหา + เรนเดอร์ภาพ Artwork @2x"
      } ส่งกลับมาให้กด OK ครับ</i>`;

    const pickButtons = candidates.map((_, idx) => [
      {
        text: `${
          idx === 0 ? "1️⃣" : idx === 1 ? "2️⃣" : "3️⃣"
        } เลือกหัวข้อที่ ${idx + 1} (${
          isVideo ? "สร้างคลิปวิดีโอ" : "สร้างภาพข่าว"
        })`,
        callback_data: `nr_pick${idx}:${params.post.id}`,
      },
    ]);

    const replyMarkup = {
      inline_keyboard: [
        ...pickButtons,
        [
          {
            text: "🔄 สุ่ม 3 หัวข้อชุดใหม่",
            callback_data: `nr_retopic:${params.post.id}`,
          },
          {
            text: "❌ ข้ามรอบนี้",
            callback_data: `nr_reject:${params.post.id}`,
          },
        ],
      ],
    };

    const res = await fetch(
      `https://api.telegram.org/bot${params.botToken.trim()}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: params.chatId.trim(),
          text: htmlText,
          parse_mode: "HTML",
          disable_web_page_preview: true,
          reply_markup: replyMarkup,
        }),
        signal: AbortSignal.timeout(15000),
      }
    );
    const data = await res.json();
    return {
      ok: Boolean(data?.ok),
      messageId: data?.result?.message_id,
      error: data?.ok ? undefined : data?.description,
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Telegram topic menu error" };
  }
}

export async function sendTelegramVideoApprovalCard(params: {
  botToken: string;
  chatId: string;
  post: NewsroomPostRecord;
  mp4Buffer: Buffer;
  thumbnailJpegBuffer?: Buffer;
  durationSec: number;
  publishTimeBkk: string;
  elevenLabsRemainingChars?: number;
}): Promise<{
  ok: boolean;
  messageId?: number;
  videoFileId?: string;
  error?: string;
}> {
  try {
    const thaiDate = formatThaiShortDateFromIso(params.post.targetPublishDate);
    const formattedCaptionHtml = formatCaptionHtmlForTelegramPreview(
      params.post.captionText,
      params.post.sourceUrl
    );
    const quotaLine =
      typeof params.elevenLabsRemainingChars === "number"
        ? `\n🎙️ <b>เสียงพากย์ ElevenLabs (Mart):</b> คงเหลือ <code>${params.elevenLabsRemainingChars.toLocaleString()} ตัวอักษร</code>`
        : "";

    const previewText =
      `🎬 <b>ตรวจคลิปวิดีโอ 30 วินาที — กำหนดโพสต์ ${thaiDate} (${params.publishTimeBkk} น.)</b>\n` +
      `📲 <b>ช่องทางโพสต์อัตโนมัติ:</b> 📘 Facebook Reels/Video + 📸 Instagram Reels (@cmustep)\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `${formattedCaptionHtml}\n` +
      `━━━━━━━━━━━━━━━━━━` +
      `${quotaLine}\n\n` +
      `💡 <i>กด <b>"✅ OK อนุมัติโพสต์คลิป"</b> ด้านล่างเพื่อล็อกคิวโพสต์อัตโนมัติครับ</i>`;

    const replyMarkup = {
      inline_keyboard: [
        [
          {
            text: `✅ OK อนุมัติโพสต์คลิป (${thaiDate} • ${params.publishTimeBkk} น.)`,
            callback_data: `nr_ok:${params.post.id}`,
          },
        ],
        [
          {
            text: "🔄 เลือกหัวข้อใหม่",
            callback_data: `nr_retopic:${params.post.id}`,
          },
          {
            text: "❌ ยกเลิกคลิปนี้",
            callback_data: `nr_reject:${params.post.id}`,
          },
        ],
      ],
    };

    const f = new FormData();
    f.append("chat_id", params.chatId.trim());
    f.append(
      "video",
      new Blob([new Uint8Array(params.mp4Buffer)], { type: "video/mp4" }),
      `step_reel_${params.post.targetPublishDate}.mp4`
    );
    if (params.thumbnailJpegBuffer) {
      f.append(
        "thumbnail",
        new Blob([new Uint8Array(params.thumbnailJpegBuffer)], {
          type: "image/jpeg",
        }),
        "thumb.jpg"
      );
    }
    f.append("width", "1080");
    f.append("height", "1920");
    f.append("duration", String(Math.round(params.durationSec)));
    f.append("supports_streaming", "true");

    if (previewText.length <= 980) {
      f.append("caption", previewText);
      f.append("parse_mode", "HTML");
      f.append("reply_markup", JSON.stringify(replyMarkup));
      const r = await fetch(
        `https://api.telegram.org/bot${params.botToken.trim()}/sendVideo`,
        { method: "POST", body: f, signal: AbortSignal.timeout(55000) }
      );
      const d = await r.json();
      if (!d?.ok) return { ok: false, error: d?.description };
      return {
        ok: true,
        messageId: d.result?.message_id,
        videoFileId: d.result?.video?.file_id,
      };
    }

    f.append(
      "caption",
      `🎬 <b>คลิปวิดีโอ ${thaiDate} (${params.publishTimeBkk} น. • FB + IG Reels)</b>`
    );
    f.append("parse_mode", "HTML");
    const r = await fetch(
      `https://api.telegram.org/bot${params.botToken.trim()}/sendVideo`,
      { method: "POST", body: f, signal: AbortSignal.timeout(55000) }
    );
    const d = await r.json();
    if (!d?.ok) return { ok: false, error: d?.description };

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
          reply_to_message_id: d.result?.message_id,
          reply_markup: replyMarkup,
        }),
        signal: AbortSignal.timeout(15000),
      }
    );
    const msgData = await msgRes.json();
    return {
      ok: Boolean(msgData?.ok),
      messageId: msgData?.result?.message_id || d.result?.message_id,
      videoFileId: d.result?.video?.file_id,
      error: msgData?.ok ? undefined : msgData?.description,
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Telegram sendVideo error" };
  }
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
        : slot === "video_noon"
        ? `🎬 <b>คลิปวิดีโอสั้น 30 วินาที — รอบเที่ยง ${params.publishTimeBkk} น. (FB + IG Reels)</b>`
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
