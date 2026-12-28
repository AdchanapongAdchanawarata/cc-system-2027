import {
  ContentPillarKey,
  NewsroomPostRecord,
  NewsroomSlot,
  formatThaiShortDateFromIso,
  getBangkokDateParts,
  getEveningPillarForDate,
  getNewsroomPostById,
  loadNewsroomPosts,
  loadNewsroomSettings,
  loadRenderedArtworkBuffer,
  saveRenderedArtworkBuffer,
  upsertNewsroomPost,
} from "./newsroomStore";
import {
  fetchAndVerifyRealPressPhoto,
  fetchArticleFullBodyExcerpt,
  scoutTopGlobalStiStory,
} from "./stiNewsScoutService";
import {
  composeHumanStiEditorial,
  fetchOpenRouterBudgetStatus,
  reviseEditorialWithFeedback,
} from "./editorialAiService";
import { renderStepArtworkJpegBuffer } from "./artworkRenderService";
import {
  escapeTelegramHtml,
  sendTelegramApprovalCard,
  sendTelegramTextMessage,
} from "./telegramApprovalService";
import {
  deleteScheduledFacebookPost,
  publishApprovedPostToMeta,
  schedulePhotoPostToFacebookPlanner,
} from "./metaSocialPublishService";
import { syncSocialEngagementAndLearn } from "./engagementLearningService";

export async function generateDraftAndDispatchTelegram(options: {
  appOrigin: string;
  targetPublishDate?: string;
  slot?: NewsroomSlot;
  pillarOverride?: ContentPillarKey;
  preferredTopicHint?: string;
  excludeUrls?: string[];
  excludeSourceCredits?: string[];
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
  const slot: NewsroomSlot = options.slot || "morning";
  const pillar: ContentPillarKey =
    options.pillarOverride ||
    (slot === "evening"
      ? getEveningPillarForDate(targetPublishDate).pillar
      : "global_viral_sti");
  const thaiDateShort = formatThaiShortDateFromIso(targetPublishDate);
  const slotTimeBkk =
    slot === "evening"
      ? settings.eveningPublishTimeBkk || "20:30"
      : settings.publishTimeBkk || "08:30";

  // 1. Scout verified non-duplicate primary story + real press photograph
  const article = await scoutTopGlobalStiStory({
    existingPosts,
    slot,
    pillar,
    excludeUrls: options.excludeUrls,
    excludeSourceCredits: options.excludeSourceCredits,
    preferredTopicHint: options.preferredTopicHint,
  });

  // 2. Compose polite, everyday-readable ~10-line Thai copy via Claude 2-Pass Editorial Engine
  const recentHeadlines = existingPosts
    .slice(0, 25)
    .map((p) => p.headlineLines.join(" "));
  const editorial = await composeHumanStiEditorial(
    article,
    settings,
    recentHeadlines
  );

  // 3. Render @2x Ultra-HD Retina (2160x2160) CMU STeP HTML/CSS + Master STeP LOGO.png
  const photoDataUri = `data:${
    article.imageMimeType
  };base64,${article.imageBuffer.toString("base64")}`;
  const jpegBuffer = await renderStepArtworkJpegBuffer({
    photoDataUri,
    thaiDateShort,
    headlineLines: editorial.headlineLines,
    subheadline: editorial.subheadline,
    accentColor: settings.accentColor,
    photoPosition: "50% 20%",
    customLogoDataUri: settings.customLogoDataUri,
  });

  const postId = `sti_${targetPublishDate}_${slot}_${Date.now().toString(36)}`;
  const artworkPublicUrl = await saveRenderedArtworkBuffer(
    postId,
    jpegBuffer,
    options.appOrigin
  );

  const nowIso = new Date().toISOString();
  let post: NewsroomPostRecord = {
    id: postId,
    targetPublishDate,
    slot,
    pillar,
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
    promptTokens: editorial.promptTokens,
    completionTokens: editorial.completionTokens,
    totalTokens: editorial.totalTokens,
    estimatedCostUsd: editorial.estimatedCostUsd,
    revisionHistory: [
      {
        timestamp: nowIso,
        actor: options.actor || `AI Editor (${editorial.engineUsed})`,
        note: `สร้างดราฟต์ (${slot}) จาก ${article.sourceName}`,
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  let telegramSent = false;
  let telegramError: string | undefined;

  if (
    options.sendToTelegram !== false &&
    settings.telegramBotToken &&
    settings.telegramChatId
  ) {
    const budgetStatus = await fetchOpenRouterBudgetStatus(settings).catch(
      () => undefined
    );
    const tgRes = await sendTelegramApprovalCard({
      botToken: settings.telegramBotToken,
      chatId: settings.telegramChatId,
      post,
      jpegBuffer,
      publishTimeBkk: slotTimeBkk,
      budgetStatus,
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
  let addTokens = 0;
  let addCost = 0;

  if (params.feedbackInstruction) {
    const sourceFullBodyExcerpt = await fetchArticleFullBodyExcerpt(
      existing.sourceUrl,
      existing.sourceSummary
    );
    const revised = await reviseEditorialWithFeedback({
      currentHeadlineLines: headlineLines,
      currentSubheadline: subheadline,
      currentCaptionText: captionText,
      sourceTitle: existing.sourceTitle,
      sourceSummary: existing.sourceSummary,
      sourceFullBodyExcerpt,
      sourceName: existing.sourceName,
      sourceUrl: existing.sourceUrl,
      photoCredit: existing.photoCredit,
      slot: existing.slot,
      pillar: existing.pillar,
      feedbackInstruction: params.feedbackInstruction,
      settings,
    });
    headlineLines = revised.headlineLines;
    subheadline = revised.subheadline;
    captionText = revised.captionText;
    addTokens = revised.totalTokens;
    addCost = revised.estimatedCostUsd;
  }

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

  const slot = existing.slot || "morning";
  const slotTimeBkk =
    slot === "evening"
      ? settings.eveningPublishTimeBkk || "20:30"
      : settings.publishTimeBkk || "08:30";

  // If an already-approved post is edited back into draft mode, remove its old scheduled slot from FB Planner first
  if (
    existing.fbNativeScheduled &&
    existing.fbPostId &&
    settings.metaPageAccessToken
  ) {
    await deleteScheduledFacebookPost({
      fbPostId: existing.fbPostId,
      pageAccessToken: settings.metaPageAccessToken,
    });
  }

  const updated: NewsroomPostRecord = {
    ...existing,
    status: "draft_pending_approval",
    fbPostId: undefined,
    fbNativeScheduled: false,
    fbPermalink: undefined,
    headlineLines,
    subheadline,
    captionText,
    photoPosition,
    artworkPublicUrl,
    totalTokens: (existing.totalTokens || 0) + addTokens,
    estimatedCostUsd: Number(
      ((existing.estimatedCostUsd || 0) + addCost).toFixed(6)
    ),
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
    const budgetStatus = await fetchOpenRouterBudgetStatus(settings).catch(
      () => undefined
    );
    const tgRes = await sendTelegramApprovalCard({
      botToken: settings.telegramBotToken,
      chatId: existing.telegramChatId || settings.telegramChatId || "",
      post: updated,
      jpegBuffer,
      publishTimeBkk: slotTimeBkk,
      budgetStatus,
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

export async function approvePostAndSyncFacebookPlanner(params: {
  postId: string;
  actorName: string;
  note?: string;
}): Promise<{
  post: NewsroomPostRecord;
  fbPlannerSynced: boolean;
  fbPlannerError?: string;
}> {
  const settings = await loadNewsroomSettings();
  const post = await getNewsroomPostById(params.postId);
  if (!post) {
    throw new Error("ไม่พบรายการข่าวที่ต้องการอนุมัติ");
  }

  const slot = post.slot || "morning";
  const slotTimeBkk =
    slot === "evening"
      ? settings.eveningPublishTimeBkk || "20:30"
      : settings.publishTimeBkk || "08:30";

  const scheduledDateObj = new Date(
    `${post.targetPublishDate}T${slotTimeBkk}:00+07:00`
  );
  const scheduledUnix = Math.floor(scheduledDateObj.getTime() / 1000);
  const nowUnix = Math.floor(Date.now() / 1000);

  let fbPostId = post.fbPostId;
  let fbNativeScheduled = Boolean(post.fbNativeScheduled && post.fbPostId);
  let fbPermalink = post.fbPermalink;
  let fbPlannerSynced = fbNativeScheduled;
  let fbPlannerError: string | undefined;

  // Meta allows native scheduled_publish_time between 10 minutes and 30 days in the future
  const withinMetaScheduleWindow =
    !Number.isNaN(scheduledUnix) &&
    scheduledUnix >= nowUnix + 660 &&
    scheduledUnix <= nowUnix + 29 * 86400;

  if (
    !fbNativeScheduled &&
    withinMetaScheduleWindow &&
    settings.publishToFacebook &&
    settings.metaPageId &&
    settings.metaPageAccessToken
  ) {
    const jpegBuffer = await loadRenderedArtworkBuffer(post.id);
    if (jpegBuffer) {
      const schedRes = await schedulePhotoPostToFacebookPlanner({
        pageId: settings.metaPageId,
        pageAccessToken: settings.metaPageAccessToken,
        jpegBuffer,
        captionText: post.captionText,
        scheduledUnix,
      });
      if (schedRes.ok && schedRes.postId) {
        fbPostId = schedRes.postId;
        fbNativeScheduled = true;
        fbPermalink = schedRes.permalink;
        fbPlannerSynced = true;
      } else {
        fbPlannerError = schedRes.error;
      }
    } else {
      fbPlannerError = "ไม่พบไฟล์ภาพ Artwork สำหรับส่งเข้า Facebook Planner";
    }
  }

  const nowIso = new Date().toISOString();
  const saved = await upsertNewsroomPost({
    ...post,
    status: "approved_scheduled",
    approvedBy: params.actorName,
    approvedAt: post.approvedAt || nowIso,
    fbPostId,
    fbNativeScheduled,
    fbPermalink,
    revisionHistory: [
      ...(post.revisionHistory || []),
      {
        timestamp: nowIso,
        actor: params.actorName,
        note:
          params.note ||
          (fbPlannerSynced
            ? `อนุมัติและส่งเข้า Facebook Planner (${slotTimeBkk} น.) สำเร็จ`
            : "อนุมัติเข้าคิวโพสต์อัตโนมัติ"),
      },
    ],
  });

  return {
    post: saved,
    fbPlannerSynced,
    fbPlannerError,
  };
}

export async function rejectPostAndCancelFacebookSchedule(params: {
  postId: string;
  actorName: string;
  note?: string;
}): Promise<NewsroomPostRecord> {
  const settings = await loadNewsroomSettings();
  const post = await getNewsroomPostById(params.postId);
  if (!post) {
    throw new Error("ไม่พบรายการข่าวที่ต้องการยกเลิก");
  }

  if (
    post.fbNativeScheduled &&
    post.fbPostId &&
    settings.metaPageAccessToken
  ) {
    await deleteScheduledFacebookPost({
      fbPostId: post.fbPostId,
      pageAccessToken: settings.metaPageAccessToken,
    });
  }

  return upsertNewsroomPost({
    ...post,
    status: "rejected",
    fbPostId: undefined,
    fbNativeScheduled: false,
    fbPermalink: undefined,
    revisionHistory: [
      ...(post.revisionHistory || []),
      {
        timestamp: new Date().toISOString(),
        actor: params.actorName,
        note: params.note || "ยกเลิกรายการข่าว (ลบออกจากคิวและ Facebook Planner)",
      },
    ],
  });
}

export async function executePublishForApprovedPost(postId: string): Promise<{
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

  if (
    settings.telegramBotToken &&
    (post.telegramChatId || settings.telegramChatId)
  ) {
    const links: string[] = [];
    if (saved.fbPermalink) {
      links.push(
        `📘 <b>Facebook:</b> <a href="${escapeTelegramHtml(
          saved.fbPermalink
        )}">ดูโพสต์บนเพจ cmustep</a>`
      );
    }
    if (saved.igPermalink) {
      links.push(
        `📸 <b>Instagram:</b> <a href="${escapeTelegramHtml(
          saved.igPermalink
        )}">ดูโพสต์บน IG @cmustep</a>`
      );
    }
    const errNote =
      pubRes.errors.length > 0
        ? `\n⚠️ <i>หมายเหตุ: ${escapeTelegramHtml(
            pubRes.errors.join(" | ")
          )}</i>`
        : "";

    const slotLabel =
      (saved.slot || "morning") === "evening" ? "รอบค่ำ" : "รอบเช้า";
    const msg = anySuccess
      ? `🚀 <b>โพสต์ข่าว${slotLabel}ขึ้นโซเชียลอัตโนมัติสำเร็จแล้วครับ!</b>\n` +
        `📌 ${escapeTelegramHtml(saved.headlineLines.join(" "))}\n` +
        links.join("\n") +
        errNote
      : `❌ <b>โพสต์ข่าว${slotLabel}อัตโนมัติไม่สำเร็จ</b>\nสาเหตุ: ${escapeTelegramHtml(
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

/**
 * Computes which (targetPublishDate, slot) pairs should be drafted today under Option B:
 * - Mon..Thu (1..4): Tomorrow (D+1) Morning & Evening
 * - Fri (5): Weekend Batch -> Sat (D+1), Sun (D+2), and Mon (D+3) Morning & Evening (so Sat & Sun are 100% rest days!)
 * - Sat (6) & Sun (0): Rest days (no new Telegram review notifications unless mode === 'daily')
 */
function getPlannedDraftTargetsForToday(params: {
  dayOfWeek: number;
  approvalScheduleMode: "weekday_plus_friday_weekend_batch" | "daily";
  enableEveningSlot: boolean;
}): Array<{ targetDate: string; slot: NewsroomSlot }> {
  const slots: NewsroomSlot[] = params.enableEveningSlot
    ? ["morning", "evening"]
    : ["morning"];

  if (params.approvalScheduleMode === "daily") {
    const d1 = getBangkokDateParts(1).dateStr;
    return slots.map((slot) => ({ targetDate: d1, slot }));
  }

  // Option B: Weekday daily + Friday weekend batch
  if (params.dayOfWeek === 6 || params.dayOfWeek === 0) {
    return []; // Weekend rest!
  }

  if (params.dayOfWeek === 5) {
    // Friday 10:00 -> Prepare Sat (+1), Sun (+2), and Mon (+3)
    const offsets = [1, 2, 3];
    const targets: Array<{ targetDate: string; slot: NewsroomSlot }> = [];
    for (const off of offsets) {
      const ds = getBangkokDateParts(off).dateStr;
      for (const slot of slots) {
        targets.push({ targetDate: ds, slot });
      }
    }
    return targets;
  }

  // Mon..Thu -> Prepare tomorrow (+1)
  const d1 = getBangkokDateParts(1).dateStr;
  return slots.map((slot) => ({ targetDate: d1, slot }));
}

export async function runNewsroomScheduledCycle(params: {
  appOrigin: string;
  forceJob?: "publish" | "draft" | "reminder" | "learn";
}) {
  if (isNewsroomCronRunning) {
    return { skipped: true, reason: "Newsroom cron already executing" };
  }

  isNewsroomCronRunning = true;
  try {
    const settings = await loadNewsroomSettings();
    const today = getBangkokDateParts(0);
    const posts = await loadNewsroomPosts();
    const hasHumanApprovedDueToday = posts.some(
      (p) =>
        p.targetPublishDate === today.dateStr &&
        p.status === "approved_scheduled"
    );

    if (!settings.enabled && !params.forceJob && !hasHumanApprovedDueToday) {
      return {
        skipped: true,
        reason: "AI Newsroom auto-schedule is currently disabled in Sandbox",
      };
    }

    const actionsRun: string[] = [];

    const [pubMH, pubMM] = (settings.publishTimeBkk || "08:30")
      .split(":")
      .map((n) => Number(n || 0));
    const [pubEH, pubEM] = (settings.eveningPublishTimeBkk || "20:30")
      .split(":")
      .map((n) => Number(n || 0));
    const [draftH, draftM] = (settings.draftTimeBkk || "10:00")
      .split(":")
      .map((n) => Number(n || 0));

    const nowMinutes = today.hours * 60 + today.minutes;
    const pubMorningMinutes = pubMH * 60 + pubMM;
    const pubEveningMinutes = pubEH * 60 + pubEM;
    const draftMinutes = draftH * 60 + draftM;

    // 1A. DAY D MORNING (08:30 น. BKK): Publish today's APPROVED morning post
    if (
      params.forceJob === "publish" ||
      (!params.forceJob && nowMinutes >= pubMorningMinutes)
    ) {
      const dueMorning = posts.find(
        (p) =>
          p.targetPublishDate === today.dateStr &&
          (p.slot || "morning") === "morning" &&
          p.status === "approved_scheduled"
      );
      if (dueMorning) {
        const pubRes = await executePublishForApprovedPost(dueMorning.id);
        actionsRun.push(`published_morning:${dueMorning.id}:ok=${pubRes.ok}`);
      }
    }

    // 1B. DAY D EVENING (20:30 น. BKK): Publish today's APPROVED evening post
    if (
      settings.enableEveningSlot &&
      (params.forceJob === "publish" ||
        (!params.forceJob && nowMinutes >= pubEveningMinutes))
    ) {
      const dueEvening = posts.find(
        (p) =>
          p.targetPublishDate === today.dateStr &&
          p.slot === "evening" &&
          p.status === "approved_scheduled"
      );
      if (dueEvening) {
        const pubRes = await executePublishForApprovedPost(dueEvening.id);
        actionsRun.push(`published_evening:${dueEvening.id}:ok=${pubRes.ok}`);
      }
    }

    // 2. DRAFT GENERATION (10:00 น. BKK — Option B Weekday + Friday Weekend Batch)
    // Caps at 2 drafts per single serverless HTTP invocation so Vercel never hits 60s timeout!
    if (
      params.forceJob === "draft" ||
      (!params.forceJob && settings.enabled && nowMinutes >= draftMinutes)
    ) {
      const targets = getPlannedDraftTargetsForToday({
        dayOfWeek: today.dayOfWeek,
        approvalScheduleMode:
          settings.approvalScheduleMode || "weekday_plus_friday_weekend_batch",
        enableEveningSlot: settings.enableEveningSlot !== false,
      });

      let generatedInThisCall = 0;
      for (const t of targets) {
        if (generatedInThisCall >= 2) break;
        const alreadyExists = posts.some(
          (p) =>
            p.targetPublishDate === t.targetDate &&
            (p.slot || "morning") === t.slot &&
            (p.status === "draft_pending_approval" ||
              p.status === "approved_scheduled" ||
              p.status === "published")
        );
        if (!alreadyExists) {
          const gen = await generateDraftAndDispatchTelegram({
            appOrigin: params.appOrigin,
            targetPublishDate: t.targetDate,
            slot: t.slot,
            sendToTelegram: true,
            actor:
              today.dayOfWeek === 5
                ? "Cloud Friday Weekend-Batch Scheduler"
                : "Cloud Daily 10:00 Scheduler",
          });
          posts.unshift(gen.post);
          generatedInThisCall++;
          actionsRun.push(
            `drafted_${t.slot}:${t.targetDate}:${gen.post.id}:tg=${gen.telegramSent}`
          );
        }
      }
    }

    // 3. GENTLE REMINDER (17:00 น. BKK on Mon-Fri if upcoming drafts are still awaiting OK)
    if (
      params.forceJob === "reminder" ||
      (!params.forceJob &&
        today.dayOfWeek >= 1 &&
        today.dayOfWeek <= 5 &&
        today.hours >= 17 &&
        today.hours < 20)
    ) {
      const tomorrowStr = getBangkokDateParts(1).dateStr;
      const pendingList = posts.filter(
        (p) =>
          p.targetPublishDate >= tomorrowStr &&
          p.status === "draft_pending_approval" &&
          !p.revisionHistory?.some((h) => h.note.includes("REMINDER_1700"))
      );

      if (
        pendingList.length > 0 &&
        settings.telegramBotToken &&
        settings.telegramChatId
      ) {
        await sendTelegramTextMessage({
          botToken: settings.telegramBotToken,
          chatId: settings.telegramChatId,
          replyToMessageId: pendingList[0].telegramMessageId,
          htmlText:
            `⏰ <b>แจ้งเตือนรอบเย็น:</b> ยังมีข่าวรอกดปุ่ม <b>"✅ OK อนุมัติ"</b> จำนวน <b>${pendingList.length} ข่าว</b> ครับ\n` +
            pendingList
              .slice(0, 4)
              .map(
                (p) =>
                  `• [${formatThaiShortDateFromIso(p.targetPublishDate)} ${
                    (p.slot || "morning") === "evening"
                      ? settings.eveningPublishTimeBkk
                      : settings.publishTimeBkk
                  }] <i>${escapeTelegramHtml(p.headlineLines.join(" "))}</i>`
              )
              .join("\n") +
            `\n(หากยังไม่ได้กด OK ระบบจะไม่โพสต์เองโดยพลการครับ)`,
        });

        for (const p of pendingList) {
          await upsertNewsroomPost({
            ...p,
            revisionHistory: [
              ...(p.revisionHistory || []),
              {
                timestamp: new Date().toISOString(),
                actor: "System Reminder",
                note: "REMINDER_1700: แจ้งเตือนรออนุมัติรอบ 17:00 น.",
              },
            ],
          });
        }
        actionsRun.push(`reminded_count:${pendingList.length}`);
      }
    }

    // 4. WEEKLY SELF-LEARNING ENGAGEMENT OPTIMIZER (Runs every Sunday or on forceJob='learn')
    if (
      params.forceJob === "learn" ||
      (!params.forceJob &&
        settings.enableEngagementLearning !== false &&
        today.dayOfWeek === 0 &&
        today.hours === 10)
    ) {
      const learnRes = await syncSocialEngagementAndLearn();
      actionsRun.push(`learned_engagement:synced=${learnRes.syncedCount}`);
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
