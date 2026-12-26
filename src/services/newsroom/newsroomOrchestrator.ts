import {
  NewsroomPostRecord,
  formatThaiShortDateFromIso,
  getBangkokDateParts,
  getNewsroomPostById,
  loadNewsroomPosts,
  loadNewsroomSettings,
  loadRenderedArtworkBuffer,
  saveRenderedArtworkBuffer,
  upsertNewsroomPost,
} from "./newsroomStore";
import {
  fetchAndVerifyRealPressPhoto,
  scoutTopGlobalStiStory,
} from "./stiNewsScoutService";
import {
  composeHumanStiEditorial,
  reviseEditorialWithFeedback,
} from "./editorialAiService";
import { renderStepArtworkJpegBuffer } from "./artworkRenderService";
import {
  escapeTelegramHtml,
  sendTelegramApprovalCard,
  sendTelegramTextMessage,
} from "./telegramApprovalService";
import { publishApprovedPostToMeta } from "./metaSocialPublishService";

/**
 * Generates D-1 STI News Draft (Real Photo + 2-Pass Human Copy + STeP 1080x1080 Artwork)
 * and sends to Telegram for approval if Telegram credentials are configured.
 */
export async function generateDraftAndDispatchTelegram(options: {
  appOrigin: string;
  targetPublishDate?: string; // defaults to tomorrow (Bangkok D+1)
  preferredTopicHint?: string;
  excludeUrls?: string[];
  sendToTelegram?: boolean;
  actor?: string;
}): Promise<{
  post: NewsroomPostRecord;
  telegramSent: boolean;
  telegramError?: string;
  engineUsed: string;
}> {
  const settings = await loadNewsroomSettings();
  const existingPosts = await loadNewsroomPosts();
  const tomorrowBkk = getBangkokDateParts(1).dateStr;
  const targetPublishDate = options.targetPublishDate || tomorrowBkk;
  const thaiDateShort = formatThaiShortDateFromIso(targetPublishDate);

  // 1. Scout verified global STI story + real press photograph (blocks C2PA/AI images)
  const article = await scoutTopGlobalStiStory({
    existingPosts,
    excludeUrls: options.excludeUrls,
    preferredTopicHint: options.preferredTopicHint,
  });

  // 2. Compose human-grade <= 5-line Thai copy via 2-Pass Editorial Engine
  const editorial = await composeHumanStiEditorial(article, settings);

  // 3. Render 1080x1080 CMU STeP HTML/CSS + LINE Seed Sans TH JPEG
  const photoDataUri = `data:${article.imageMimeType};base64,${article.imageBuffer.toString(
    "base64"
  )}`;
  const jpegBuffer = await renderStepArtworkJpegBuffer({
    photoDataUri,
    thaiDateShort,
    headlineLines: editorial.headlineLines,
    subheadline: editorial.subheadline,
    accentColor: settings.accentColor,
    photoPosition: "50% 20%",
    customLogoDataUri: settings.customLogoDataUri,
  });

  // 4. Persist artwork & draft record
  const postId = `sti_${targetPublishDate}_${Date.now().toString(36)}`;
  const artworkPublicUrl = await saveRenderedArtworkBuffer(
    postId,
    jpegBuffer,
    options.appOrigin
  );

  const nowIso = new Date().toISOString();
  let post: NewsroomPostRecord = {
    id: postId,
    targetPublishDate,
    status: "draft_pending_approval",
    sourceName: article.sourceName,
    sourceUrl: article.sourceUrl,
    sourceTitle: article.title,
    sourceSummary: article.summary,
    sourceImageUrl: article.imageUrl,
    photoCredit: article.photoCredit,
    photoPosition: "50% 20%",
    headlineLines: editorial.headlineLines,
    subheadline: editorial.subheadline,
    captionText: editorial.captionText,
    artworkPublicUrl,
    revisionHistory: [
      {
        timestamp: nowIso,
        actor: options.actor || `AI Editor (${editorial.engineUsed})`,
        note: `สร้างดราฟต์ข่าวจาก ${article.sourceName}`,
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  let telegramSent = false;
  let telegramError: string | undefined;

  // 5. Dispatch interactive D-1 approval card to Telegram
  if (
    options.sendToTelegram !== false &&
    settings.telegramBotToken &&
    settings.telegramChatId
  ) {
    const tgRes = await sendTelegramApprovalCard({
      botToken: settings.telegramBotToken,
      chatId: settings.telegramChatId,
      post,
      jpegBuffer,
      publishTimeBkk: settings.publishTimeBkk,
    });
    if (tgRes.ok) {
      telegramSent = true;
      post.telegramMessageId = tgRes.messageId;
      post.telegramChatId = settings.telegramChatId;
    } else {
      telegramError = tgRes.error;
    }
  }

  post = await upsertNewsroomPost(post);
  return {
    post,
    telegramSent,
    telegramError,
    engineUsed: editorial.engineUsed,
  };
}

/**
 * Re-renders an existing post after text edit, AI feedback revision, or custom photo replacement,
 * and optionally sends the updated preview card back to Telegram.
 */
export async function updateOrReviseDraftPost(params: {
  postId: string;
  appOrigin: string;
  feedbackInstruction?: string;
  manualHeadlineLines?: string[];
  manualSubheadline?: string;
  manualCaptionText?: string;
  manualPhotoPosition?: string;
  replacementPhotoBuffer?: Buffer;
  replacementPhotoMime?: string;
  sendToTelegram?: boolean;
  actor?: string;
}): Promise<{ post: NewsroomPostRecord; telegramSent: boolean }> {
  const settings = await loadNewsroomSettings();
  const existing = await getNewsroomPostById(params.postId);
  if (!existing) {
    throw new Error("ไม่พบรายการข่าวที่ต้องการแก้ไข");
  }

  let headlineLines = params.manualHeadlineLines || existing.headlineLines;
  let subheadline =
    params.manualSubheadline !== undefined
      ? params.manualSubheadline
      : existing.subheadline;
  let captionText =
    params.manualCaptionText !== undefined
      ? params.manualCaptionText
      : existing.captionText;
  const photoPosition = params.manualPhotoPosition || existing.photoPosition;

  if (params.feedbackInstruction) {
    const revised = await reviseEditorialWithFeedback({
      currentHeadlineLines: headlineLines,
      currentSubheadline: subheadline,
      currentCaptionText: captionText,
      sourceTitle: existing.sourceTitle,
      sourceSummary: existing.sourceSummary,
      sourceName: existing.sourceName,
      photoCredit: existing.photoCredit,
      feedbackInstruction: params.feedbackInstruction,
      settings,
    });
    headlineLines = revised.headlineLines;
    subheadline = revised.subheadline;
    captionText = revised.captionText;
  }

  // Resolve background photo buffer
  let photoBuf = params.replacementPhotoBuffer;
  let photoMime = params.replacementPhotoMime || "image/jpeg";
  if (!photoBuf) {
    const fetched = await fetchAndVerifyRealPressPhoto(existing.sourceImageUrl);
    if (!fetched.ok || !fetched.buffer) {
      throw new Error(
        `ไม่สามารถโหลดภาพข่าวต้นฉบับเพื่อเรนเดอร์ใหม่ได้ (${fetched.reason})`
      );
    }
    photoBuf = fetched.buffer;
    photoMime = fetched.mimeType || "image/jpeg";
  }

  const thaiDateShort = formatThaiShortDateFromIso(existing.targetPublishDate);
  const photoDataUri = `data:${photoMime};base64,${photoBuf.toString("base64")}`;

  const jpegBuffer = await renderStepArtworkJpegBuffer({
    photoDataUri,
    thaiDateShort,
    headlineLines,
    subheadline,
    accentColor: settings.accentColor,
    photoPosition,
    customLogoDataUri: settings.customLogoDataUri,
  });

  const artworkPublicUrl = await saveRenderedArtworkBuffer(
    existing.id,
    jpegBuffer,
    params.appOrigin
  );

  const updated: NewsroomPostRecord = {
    ...existing,
    status: "draft_pending_approval",
    headlineLines,
    subheadline,
    captionText,
    photoPosition,
    artworkPublicUrl,
    revisionHistory: [
      ...(existing.revisionHistory || []),
      {
        timestamp: new Date().toISOString(),
        actor: params.actor || "Editor",
        note: params.feedbackInstruction
          ? `สั่งแก้ไข: ${params.feedbackInstruction}`
          : params.replacementPhotoBuffer
          ? "เปลี่ยนภาพถ่ายพื้นหลังใหม่"
          : "แก้ไขข้อความ/ตำแหน่งภาพใน Studio",
      },
    ],
  };

  let telegramSent = false;
  if (
    params.sendToTelegram &&
    settings.telegramBotToken &&
    (existing.telegramChatId || settings.telegramChatId)
  ) {
    const tgRes = await sendTelegramApprovalCard({
      botToken: settings.telegramBotToken,
      chatId: existing.telegramChatId || settings.telegramChatId || "",
      post: updated,
      jpegBuffer,
      publishTimeBkk: settings.publishTimeBkk,
      notePrefix: "✏️ <b>อัปเดตฉบับแก้ไขตามคำสั่งเรียบร้อยครับ</b>",
    });
    if (tgRes.ok) {
      telegramSent = true;
      updated.telegramMessageId = tgRes.messageId;
    }
  }

  const saved = await upsertNewsroomPost(updated);
  return { post: saved, telegramSent };
}

/**
 * Publishes an APPROVED post (`status === 'approved_scheduled'`) to Facebook Page + Instagram,
 * and sends live permalink confirmation back to Telegram.
 */
export async function executePublishForApprovedPost(
  postId: string
): Promise<{
  ok: boolean;
  post: NewsroomPostRecord;
  errors: string[];
}> {
  const settings = await loadNewsroomSettings();
  const post = await getNewsroomPostById(postId);
  if (!post) {
    throw new Error("ไม่พบรายการข่าวที่ต้องการโพสต์");
  }

  if (post.status !== "approved_scheduled") {
    throw new Error(
      `ไม่อนุญาตให้โพสต์ข่าวที่ยังไม่ได้อนุมัติ (สถานะปัจจุบัน: ${post.status})`
    );
  }

  const jpegBuffer = await loadRenderedArtworkBuffer(post.id);
  if (!jpegBuffer) {
    throw new Error("ไม่พบไฟล์ภาพ Artwork ที่เรนเดอร์ไว้ในระบบ");
  }

  const pubRes = await publishApprovedPostToMeta({
    post,
    jpegBuffer,
    settings,
  });

  const anySuccess = Boolean(pubRes.fbPostId || pubRes.igMediaId);
  const updated: NewsroomPostRecord = {
    ...post,
    status: anySuccess ? "published" : "failed",
    fbPostId: pubRes.fbPostId || post.fbPostId,
    fbPermalink: pubRes.fbPermalink || post.fbPermalink,
    igMediaId: pubRes.igMediaId || post.igMediaId,
    igPermalink: pubRes.igPermalink || post.igPermalink,
    publishedAt: anySuccess ? new Date().toISOString() : post.publishedAt,
    errorMessage:
      pubRes.errors.length > 0 ? pubRes.errors.join(" | ") : undefined,
  };

  const saved = await upsertNewsroomPost(updated);

  if (settings.telegramBotToken && (post.telegramChatId || settings.telegramChatId)) {
    const links: string[] = [];
    if (saved.fbPermalink) {
      links.push(`📘 <b>Facebook:</b> <a href="${escapeTelegramHtml(saved.fbPermalink)}">ดูโพสต์บนเพจ</a>`);
    }
    if (saved.igPermalink) {
      links.push(`📸 <b>Instagram:</b> <a href="${escapeTelegramHtml(saved.igPermalink)}">ดูโพสต์บน IG</a>`);
    }
    const errNote =
      pubRes.errors.length > 0
        ? `\n⚠️ <i>หมายเหตุ: ${escapeTelegramHtml(pubRes.errors.join(" | "))}</i>`
        : "";

    const msg = anySuccess
      ? `🚀 <b>โพสต์ข่าวขึ้นโซเชียลมีเดียอัตโนมัติสำเร็จแล้วครับ!</b>\n` +
        `📌 ${escapeTelegramHtml(saved.headlineLines.join(" "))}\n` +
        links.join("\n") +
        errNote
      : `❌ <b>โพสต์ข่าวอัตโนมัติไม่สำเร็จ</b>\nสาเหตุ: ${escapeTelegramHtml(
          pubRes.errors.join(" | ")
        )}`;

    await sendTelegramTextMessage({
      botToken: settings.telegramBotToken,
      chatId: post.telegramChatId || settings.telegramChatId || "",
      htmlText: msg,
      replyToMessageId: post.telegramMessageId,
    });
  }

  return {
    ok: anySuccess && pubRes.errors.length === 0,
    post: saved,
    errors: pubRes.errors,
  };
}

let isNewsroomCronRunning = false;

export async function runNewsroomScheduledCycle(params: {
  appOrigin: string;
  forceJob?: "publish" | "draft" | "reminder";
}) {
  if (isNewsroomCronRunning) {
    return { skipped: true, reason: "Newsroom cron already executing" };
  }

  isNewsroomCronRunning = true;
  try {
    const settings = await loadNewsroomSettings();
    if (!settings.enabled && !params.forceJob) {
      return {
        skipped: true,
        reason: "AI Newsroom auto-schedule is currently disabled in Sandbox",
      };
    }

    const today = getBangkokDateParts(0);
    const tomorrow = getBangkokDateParts(1);
    const posts = await loadNewsroomPosts();
    const actionsRun: string[] = [];

    const [pubH, pubM] = (settings.publishTimeBkk || "08:30")
      .split(":")
      .map((n) => Number(n || 0));
    const [draftH, draftM] = (settings.draftTimeBkk || "10:00")
      .split(":")
      .map((n) => Number(n || 0));

    const nowMinutes = today.hours * 60 + today.minutes;
    const pubMinutes = pubH * 60 + pubM;
    const draftMinutes = draftH * 60 + draftM;

    // 1. DAY D (08:30 น. BKK): Publish today's APPROVED post automatically to FB + IG
    if (
      params.forceJob === "publish" ||
      (!params.forceJob && nowMinutes >= pubMinutes)
    ) {
      const dueApproved = posts.find(
        (p) =>
          p.targetPublishDate === today.dateStr &&
          p.status === "approved_scheduled"
      );
      if (dueApproved) {
        const pubRes = await executePublishForApprovedPost(dueApproved.id);
        actionsRun.push(`published:${dueApproved.id}:ok=${pubRes.ok}`);
      }
    }

    // 2. DAY D-1 (10:00 น. BKK): Prepare tomorrow's draft & send to Telegram for approval
    if (
      params.forceJob === "draft" ||
      (!params.forceJob && nowMinutes >= draftMinutes)
    ) {
      const hasTomorrowActive = posts.some(
        (p) =>
          p.targetPublishDate === tomorrow.dateStr &&
          (p.status === "draft_pending_approval" ||
            p.status === "approved_scheduled" ||
            p.status === "published")
      );
      if (!hasTomorrowActive) {
        const gen = await generateDraftAndDispatchTelegram({
          appOrigin: params.appOrigin,
          targetPublishDate: tomorrow.dateStr,
          sendToTelegram: true,
          actor: "Cloud Daily 10:00 Scheduler",
        });
        actionsRun.push(`drafted:${gen.post.id}:tg=${gen.telegramSent}`);
      }
    }

    // 3. DAY D-1 (17:00 น. BKK): Gentle 1-time reminder if tomorrow's post is still awaiting OK
    if (
      params.forceJob === "reminder" ||
      (!params.forceJob && today.hours >= 17 && today.hours < 20)
    ) {
      const pendingTomorrow = posts.find(
        (p) =>
          p.targetPublishDate === tomorrow.dateStr &&
          p.status === "draft_pending_approval"
      );
      const alreadyReminded = pendingTomorrow?.revisionHistory?.some((h) =>
        h.note.includes("REMINDER_1700")
      );

      if (
        pendingTomorrow &&
        !alreadyReminded &&
        settings.telegramBotToken &&
        settings.telegramChatId
      ) {
        const thaiTomorrow = formatThaiShortDateFromIso(tomorrow.dateStr);
        await sendTelegramTextMessage({
          botToken: settings.telegramBotToken,
          chatId: settings.telegramChatId,
          replyToMessageId: pendingTomorrow.telegramMessageId,
          htmlText:
            `⏰ <b>แจ้งเตือนรอบเย็น:</b> ข่าวสำหรับโพสต์พรุ่งนี้ (<b>${thaiTomorrow} เวลา ${settings.publishTimeBkk} น.</b>) ยังรอกดปุ่ม <b>"✅ OK อนุมัติ"</b> อยู่นะครับ\n` +
            `📌 <i>${escapeTelegramHtml(pendingTomorrow.headlineLines.join(" "))}</i>\n` +
            `(หากยังไม่ได้อนุมัติ ระบบจะไม่โพสต์เองโดยพลการครับ)`,
        });

        await upsertNewsroomPost({
          ...pendingTomorrow,
          revisionHistory: [
            ...(pendingTomorrow.revisionHistory || []),
            {
              timestamp: new Date().toISOString(),
              actor: "System Reminder",
              note: "REMINDER_1700: แจ้งเตือนรออนุมัติรอบ 17:00 น.",
            },
          ],
        });
        actionsRun.push(`reminded:${pendingTomorrow.id}`);
      }
    }

    return {
      success: true,
      bangkokTime: `${today.dateStr} ${today.timeStr}`,
      actionsRun,
    };
  } finally {
    isNewsroomCronRunning = false;
  }
}
