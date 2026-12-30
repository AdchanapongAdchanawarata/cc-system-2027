import { NextResponse, after } from "next/server";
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
  approvePostAndSyncFacebookPlanner,
  generateDraftAndDispatchTelegram,
  generateMonthlyHighlightsAndDispatchTelegram,
  proposeTopicMenuAndDispatchTelegram,
  rejectPostAndCancelFacebookSchedule,
  selectCandidateTopicAndProduceDraft,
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
        const isVideo =
          post.mediaFormat === "video" || post.slot === "video_noon";
        const slotTime =
          post.slot === "monthly_highlights"
            ? settings.monthlyHighlightsPublishTimeBkk || "12:00"
            : isVideo
            ? settings.videoPublishTimeBkk || "12:00"
            : (post.slot || "morning") === "evening"
            ? settings.eveningPublishTimeBkk || "20:30"
            : settings.publishTimeBkk || "08:30";

        await answerTelegramCallbackQuery({
          botToken: settings.telegramBotToken,
          callbackQueryId: cq.id,
          text: `⏳ กำลังอนุมัติและส่งเข้าแพลนเนอร์เพจ Facebook (${thaiDate} ${slotTime} น.)...`,
        });

        const {
          post: approved,
          fbPlannerSynced,
          fbPlannerError,
        } = await approvePostAndSyncFacebookPlanner({
          postId: post.id,
          actorName,
          note: "กดปุ่ม ✅ OK อนุมัติผ่าน Telegram (ซิงค์เข้า Facebook Planner)",
        });

        const plannerLine = fbPlannerSynced
          ? `📘 <b>Facebook Planner:</b> ซิงค์เข้าแพลนเนอร์เพจ cmustep เรียบร้อยแล้ว! (รหัสโพสต์ตั้งเวลา: <code>${escapeTelegramHtml(
              approved.fbPostId || ""
            )}</code>)\n📸 <b>Instagram (@cmustep):</b> ระบบ Cloud จะโพสต์ขึ้น IG อัตโนมัติตามเวลาเดียวกัน`
          : `📅 <b>คิวโพสต์ Cloud:</b> ล็อกเวลาโพสต์อัตโนมัติเรียบร้อย${
              fbPlannerError
                ? ` <i>(หมายเหตุ FB Planner: ${escapeTelegramHtml(
                    fbPlannerError
                  )})</i>`
                : ""
            }`;

        await sendTelegramTextMessage({
          botToken: settings.telegramBotToken,
          chatId,
          replyToMessageId: cq.message?.message_id,
          htmlText:
            `✅ <b>อนุมัติข่าวเรียบร้อยแล้วครับ</b> (โดย ${escapeTelegramHtml(actorName)})\n` +
            `📅 กำหนดโพสต์ลง FB &amp; IG: <b>${thaiDate} เวลา ${slotTime} น.</b>\n` +
            `${plannerLine}\n` +
            `📌 พาดหัว: <i>${escapeTelegramHtml(approved.headlineLines.join(" "))}</i>`,
        });

        return NextResponse.json({ ok: true });
      }

      if (/^nr_pick[012]$/.test(action)) {
        const pickIdx = Number(action.replace("nr_pick", ""));
        const isVideo =
          post.mediaFormat === "video" || post.slot === "video_noon";

        await answerTelegramCallbackQuery({
          botToken: settings.telegramBotToken,
          callbackQueryId: cq.id,
          text: isVideo
            ? `🎬 เลือกหัวข้อที่ ${pickIdx + 1} แล้ว! กำลังพากย์เสียงคุณ Mart & เรนเดอร์คลิป .mp4...`
            : `🖼️ เลือกหัวข้อที่ ${pickIdx + 1} แล้ว! กำลังเขียนข่าว & เรนเดอร์ Artwork @2x...`,
        });

        if (isVideo) {
          const res = await selectCandidateTopicAndProduceDraft({
            postId: post.id,
            candidateIndex: pickIdx,
            appOrigin,
            actorName,
          });
          const chosenTitle =
            post.topicCandidates?.[pickIdx]?.titleThai ||
            res.post.headlineLines.join(" ");
          await sendTelegramTextMessage({
            botToken: settings.telegramBotToken,
            chatId,
            replyToMessageId: cq.message?.message_id,
            htmlText:
              `🎬 <b>รับทราบหัวข้อวิดีโอที่ ${pickIdx + 1} ครับ!</b>\n` +
              `📌 หัวข้อ: <b>${escapeTelegramHtml(chosenTitle)}</b>\n` +
              `⏳ ระบบ Cloud กำลังเขียนบท 45 วินาที + คัดฟุตเทจวิดีโอเคลื่อนไหว 7 ฉากไม่ซ้ำ + AI Vision จัดกึ่งกลางภาพ + พากย์เสียงคุณ <b>Mart (ElevenLabs)</b> + ใส่ดนตรีคลอ <b>Innovation &amp; Tech</b> และซ้อนกรอบ <code>vdo_template/16_9_frame.png</code> (~40–50 วินาที) ส่งกลับมาให้กด OK อัตโนมัติครับ...`,
          });

          // Trigger 100% autonomous Vercel Cloud Serverless Video Renderer in a dedicated 60s Lambda!
          after(async () => {
            try {
              await fetch(
                `${appOrigin.replace(/\/$/, "")}/api/newsroom-video/render`,
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ postId: res.post.id }),
                  signal: AbortSignal.timeout(58000),
                }
              );
            } catch (e) {
              console.error("[Webhook -> Cloud Video Render Trigger]:", e);
            }
          });

          return NextResponse.json({ ok: true });
        }

        await selectCandidateTopicAndProduceDraft({
          postId: post.id,
          candidateIndex: pickIdx,
          appOrigin,
          actorName,
        });
        return NextResponse.json({ ok: true });
      }

      if (action === "nr_retopic") {
        await answerTelegramCallbackQuery({
          botToken: settings.telegramBotToken,
          callbackQueryId: cq.id,
          text: "🔄 กำลังคัด 3 หัวข้อข่าวชุดใหม่ให้เลือกครับ...",
        });

        const prevUrls = [
          post.sourceUrl,
          ...((post.topicCandidates || []).map((c) => c.sourceUrl) || []),
        ].filter(Boolean);

        await proposeTopicMenuAndDispatchTelegram({
          appOrigin,
          targetPublishDate: post.targetPublishDate,
          slot: post.slot || "morning",
          mediaFormat: post.mediaFormat || "image",
          pillarOverride: post.pillar,
          excludeUrls: prevUrls,
          existingPostIdToReplace: post.id,
          sendToTelegram: true,
          actor: `${actorName} (Telegram Re-pick Topics)`,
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

        await rejectPostAndCancelFacebookSchedule({
          postId: post.id,
          actorName,
          note: "กดปุ่มขอเปลี่ยนข่าวชิ้นใหม่ใน Telegram",
        });

        if (post.slot === "monthly_highlights") {
          await generateMonthlyHighlightsAndDispatchTelegram({
            appOrigin,
            targetPublishDate: post.targetPublishDate,
            sendToTelegram: true,
            actor: `${actorName} (Telegram Regenerate Monthly Highlights)`,
          });
        } else {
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
        }
        return NextResponse.json({ ok: true });
      }

      if (action === "nr_reject") {
        await rejectPostAndCancelFacebookSchedule({
          postId: post.id,
          actorName,
          note: "ยกเลิกข่าวนี้ผ่าน Telegram",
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

      // Locate target draft (either matched by reply_to_message_id or latest pending topic/draft)
      const allPosts = await loadNewsroomPosts();
      const repliedMsgId = msg.reply_to_message?.message_id;
      let targetDraft = repliedMsgId
        ? allPosts.find((p) => p.telegramMessageId === repliedMsgId)
        : null;
      if (!targetDraft) {
        targetDraft =
          allPosts.find(
            (p) =>
              p.status === "pending_topic_selection" ||
              p.status === "draft_pending_approval"
          ) || null;
      }

      if (!targetDraft) return NextResponse.json({ ok: true });

      // 2.0 Quick number reply "1" / "2" / "3" on a pending_topic_selection card
      if (
        targetDraft.status === "pending_topic_selection" &&
        /^[123]$/.test(text) &&
        !msg.photo
      ) {
        const pickIdx = Number(text) - 1;
        const isVideo =
          targetDraft.mediaFormat === "video" ||
          targetDraft.slot === "video_noon";
        const res = await selectCandidateTopicAndProduceDraft({
          postId: targetDraft.id,
          candidateIndex: pickIdx,
          appOrigin,
          actorName,
        });
        if (isVideo) {
          await sendTelegramTextMessage({
            botToken: settings.telegramBotToken,
            chatId,
            replyToMessageId: msg.message_id,
            htmlText:
              `🎬 <b>รับทราบหัวข้อวิดีโอที่ ${pickIdx + 1} ครับ!</b>\n` +
              `📌 <b>${escapeTelegramHtml(res.post.headlineLines.join(" "))}</b>\n` +
              `⏳ กำลังพากย์เสียงคุณ Mart (ElevenLabs) + ผสมดนตรี Innovation &amp; Tech และเรนเดอร์ตาม Template STeP ส่งกลับมาให้กด OK ครับ...`,
          });
        }
        return NextResponse.json({ ok: true });
      }

      // 2A. Quick text "ok" / "อนุมัติ"
      if (text && OK_APPROVAL_REGEX.test(text) && !msg.photo) {
        const thaiDate = formatThaiShortDateFromIso(
          targetDraft.targetPublishDate
        );
        const slotTime =
          targetDraft.slot === "monthly_highlights"
            ? settings.monthlyHighlightsPublishTimeBkk || "12:00"
            : (targetDraft.slot || "morning") === "evening"
            ? settings.eveningPublishTimeBkk || "20:30"
            : settings.publishTimeBkk || "08:30";
        const { fbPlannerSynced } = await approvePostAndSyncFacebookPlanner({
          postId: targetDraft.id,
          actorName,
          note: `พิมพ์ตอบอนุมัติ "${text}" ใน Telegram`,
        });

        await sendTelegramTextMessage({
          botToken: settings.telegramBotToken,
          chatId,
          replyToMessageId: msg.message_id,
          htmlText:
            `✅ <b>รับทราบ OK อนุมัติเรียบร้อยครับ!</b>\n` +
            `📅 กำหนดโพสต์วันที่ <b>${thaiDate} เวลา ${slotTime} น.</b>` +
            (fbPlannerSynced
              ? `\n📘 ซิงค์เข้า <b>Facebook Planner เพจ cmustep</b> เรียบร้อยแล้วครับ!`
              : ""),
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
