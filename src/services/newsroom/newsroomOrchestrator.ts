import {
  ContentPillarKey,
  NewsroomPostRecord,
  NewsroomSlot,
  formatEnglishMonthYearUpper,
  formatThaiShortDateFromIso,
  getBangkokDateParts,
  getEveningPillarForDate,
  getLastDayOfMonthIso,
  getNewsroomPostById,
  isLastDayOfMonthIso,
  loadNewsroomPosts,
  loadNewsroomSettings,
  loadRenderedArtworkBuffer,
  saveRenderedArtworkBuffer,
  upsertNewsroomPost,
} from "./newsroomStore";
import {
  fetchAndVerifyRealPressPhoto,
  fetchArticleFullBodyExcerpt,
  scoutSpecificStiArticleByUrl,
  scoutTopGlobalStiStory,
} from "./stiNewsScoutService";
import {
  composeHumanStiEditorial,
  detectPhotoSubjectFocalSpec,
  fetchOpenRouterBudgetStatus,
  reviseEditorialWithFeedback,
  sanitizeCaptionRemoveAllLinks,
} from "./editorialAiService";
import {
  MonthlyHighlightPhotoCard,
  renderMonthlyHighlightsArtworkJpegBuffer,
  renderStepArtworkJpegBuffer,
} from "./artworkRenderService";
import {
  buildWholeWordSubCaption,
  prepareMonthlyHighlightsBundle,
} from "./monthlyHighlightsService";
import {
  escapeTelegramHtml,
  sendTelegramApprovalCard,
  sendTelegramTextMessage,
} from "./telegramApprovalService";
import {
  deleteScheduledFacebookPost,
  publishApprovedPostToMeta,
  schedulePhotoPostToFacebookPlanner,
  updateExistingFacebookPostMessage,
} from "./metaSocialPublishService";
import { syncSocialEngagementAndLearn } from "./engagementLearningService";

export async function generateDraftAndDispatchTelegram(options: {
  appOrigin: string;
  targetPublishDate?: string;
  slot?: NewsroomSlot;
  pillarOverride?: ContentPillarKey;
  preferredTopicHint?: string;
  specificArticleUrl?: string;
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

  // 1. Scout verified non-duplicate primary story + real press photograph (or specific requested URL)
  const article = options.specificArticleUrl?.trim()
    ? await scoutSpecificStiArticleByUrl({
        url: options.specificArticleUrl.trim(),
        slot,
        pillar,
        existingPosts,
      })
    : await scoutTopGlobalStiStory({
        existingPosts,
        slot,
        pillar,
        excludeUrls: options.excludeUrls,
        excludeSourceCredits: options.excludeSourceCredits,
        preferredTopicHint: options.preferredTopicHint,
      });

  // 2. Run Flagship Claude Opus 5.6 Editorial Engine AND Multimodal Vision Focal-Point Analyzer in parallel!
  const recentHeadlines = existingPosts
    .slice(0, 25)
    .map((p) => p.headlineLines.join(" "));
  const [editorial, smartFocalSpec] = await Promise.all([
    composeHumanStiEditorial(article, settings, recentHeadlines),
    detectPhotoSubjectFocalSpec({
      imageBuffer: article.imageBuffer,
      imageMimeType: article.imageMimeType,
      articleTitle: article.title,
      settings,
    }),
  ]);

  // 3. Render @2x Ultra-HD Retina (2160x2160) CMU STeP HTML/CSS + Master STeP LOGO.png + Smart Focal Crop
  const photoDataUri = `data:${
    article.imageMimeType
  };base64,${article.imageBuffer.toString("base64")}`;
  const jpegBuffer = await renderStepArtworkJpegBuffer({
    photoDataUri,
    thaiDateShort,
    headlineLines: editorial.headlineLines,
    subheadline: editorial.subheadline,
    accentColor: settings.accentColor,
    photoPosition: smartFocalSpec,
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
    photoPosition: smartFocalSpec,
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

export async function generateMonthlyHighlightsAndDispatchTelegram(options: {
  appOrigin: string;
  targetPublishDate?: string; // defaults to last day of current month (12:00 noon)
  desiredCount?: number;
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
  const nowBkk = getBangkokDateParts(0);

  let defaultLastDay = getLastDayOfMonthIso(nowBkk.yyyy, nowBkk.mmNum);
  // If today is already the last day of the month AND past 13:00, target next month's last day
  if (nowBkk.dateStr === defaultLastDay && nowBkk.hours >= 13) {
    const nextMonth = nowBkk.mmNum === 12 ? 1 : nowBkk.mmNum + 1;
    const nextYear = nowBkk.mmNum === 12 ? nowBkk.yyyy + 1 : nowBkk.yyyy;
    defaultLastDay = getLastDayOfMonthIso(nextYear, nextMonth);
  }

  const targetPublishDate = options.targetPublishDate || defaultLastDay;
  const thaiDateShort = formatThaiShortDateFromIso(targetPublishDate);
  const slotTimeBkk = settings.monthlyHighlightsPublishTimeBkk || "12:00";

  const bundle = await prepareMonthlyHighlightsBundle({
    targetPublishDate,
    existingPosts,
    settings,
    desiredCount: options.desiredCount || 5,
  });

  const jpegBuffer = await renderMonthlyHighlightsArtworkJpegBuffer({
    monthYearEnUpper: bundle.monthYearEnUpper,
    thaiDateShort,
    items: bundle.photoCards,
    accentColor: settings.accentColor || "#FFC509",
    customLogoDataUri: settings.customLogoDataUri,
  });

  const postId = `sti_${targetPublishDate}_monthly_${Date.now().toString(36)}`;
  const artworkPublicUrl = await saveRenderedArtworkBuffer(
    postId,
    jpegBuffer,
    options.appOrigin
  );

  const primaryStory = bundle.items[0];
  const nowIso = new Date().toISOString();
  let post: NewsroomPostRecord = {
    id: postId,
    targetPublishDate,
    slot: "monthly_highlights",
    pillar: "monthly_highlights",
    status: "draft_pending_approval",
    sourceName: `รวม ${bundle.items.length} ข่าวเด่น (${bundle.items
      .map((i) => i.photoCredit)
      .join(", ")})`,
    sourceUrl: primaryStory.sourceUrl,
    sourceTitle: `MONTHLY HIGHLIGHTS — ${bundle.monthYearEnUpper}`,
    sourceSummary: bundle.items.map((i) => i.titleEn).join(" | "),
    sourceImageUrl: primaryStory.imageUrl,
    photoCredit: bundle.items.map((i) => i.photoCredit).join(", "),
    photoPosition: "50% 25%",
    headlineLines: bundle.headlineLines,
    subheadline: bundle.subheadline,
    captionText: bundle.captionText,
    artworkPublicUrl,
    monthlyHighlightItems: bundle.items,
    promptTokens: bundle.promptTokens,
    completionTokens: bundle.completionTokens,
    totalTokens: bundle.totalTokens,
    estimatedCostUsd: bundle.estimatedCostUsd,
    revisionHistory: [
      {
        timestamp: nowIso,
        actor: options.actor || `AI Monthly Editor (${bundle.engineUsed})`,
        note: `สร้างคอลลาจ MONTHLY HIGHLIGHTS (${bundle.monthYearEnUpper} • ${bundle.items.length} ข่าวเด่น)`,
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
    engineUsed: bundle.engineUsed,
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
  let photoPosition = params.manualPhotoPosition || existing.photoPosition;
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

  captionText = sanitizeCaptionRemoveAllLinks({
    captionText,
    sourceName: existing.sourceName,
    photoCredit: existing.photoCredit,
    sourceUrl: existing.sourceUrl,
    isMonthlyHighlights: existing.slot === "monthly_highlights",
  });

  const thaiDateShort = formatThaiShortDateFromIso(existing.targetPublishDate);
  let jpegBuffer: Buffer;

  if (
    existing.slot === "monthly_highlights" &&
    Array.isArray(existing.monthlyHighlightItems) &&
    existing.monthlyHighlightItems.length >= 3
  ) {
    const cards: MonthlyHighlightPhotoCard[] = [];
    for (const item of existing.monthlyHighlightItems) {
      const fetched = await fetchAndVerifyRealPressPhoto(item.imageUrl);
      if (fetched.ok && fetched.buffer && fetched.mimeType) {
        cards.push({
          photoDataUri: `data:${fetched.mimeType};base64,${fetched.buffer.toString(
            "base64"
          )}`,
          badgeTagThai: item.badgeTagThai,
          sourceLabel: item.photoCredit || item.sourceName,
          subCaptionThai: buildWholeWordSubCaption(
            item.subCaptionThai || "",
            item.summaryLineThai || ""
          ),
        });
      }
    }
    const monthEn =
      headlineLines[2] ||
      formatEnglishMonthYearUpper(existing.targetPublishDate);
    jpegBuffer = await renderMonthlyHighlightsArtworkJpegBuffer({
      monthYearEnUpper: monthEn,
      thaiDateShort,
      items: cards,
      accentColor: settings.accentColor || "#FFC509",
      customLogoDataUri: settings.customLogoDataUri,
    });
  } else {
    let photoBuf = params.replacementPhotoBuffer;
    let photoMime = params.replacementPhotoMime || "image/jpeg";
    if (!photoBuf) {
      const fetched = await fetchAndVerifyRealPressPhoto(
        existing.sourceImageUrl
      );
      if (!fetched.ok || !fetched.buffer) {
        throw new Error(
          `ไม่สามารถโหลดภาพข่าวต้นฉบับเพื่อเรนเดอร์ใหม่ได้ (${fetched.reason})`
        );
      }
      photoBuf = fetched.buffer;
      photoMime = fetched.mimeType || "image/jpeg";
    }
    if (
      params.replacementPhotoBuffer ||
      params.manualPhotoPosition === "auto" ||
      !photoPosition ||
      photoPosition === "50% 20%"
    ) {
      photoPosition = await detectPhotoSubjectFocalSpec({
        imageBuffer: photoBuf,
        imageMimeType: photoMime,
        articleTitle: existing.sourceTitle,
        settings,
      });
    }
    const photoDataUri = `data:${photoMime};base64,${photoBuf.toString(
      "base64"
    )}`;
    jpegBuffer = await renderStepArtworkJpegBuffer({
      photoDataUri,
      thaiDateShort,
      headlineLines,
      subheadline,
      accentColor: settings.accentColor,
      photoPosition,
      customLogoDataUri: settings.customLogoDataUri,
    });
  }

  const artworkPublicUrl = await saveRenderedArtworkBuffer(
    existing.id,
    jpegBuffer,
    params.appOrigin
  );

  const slot = existing.slot || "morning";
  const slotTimeBkk =
    slot === "monthly_highlights"
      ? settings.monthlyHighlightsPublishTimeBkk || "12:00"
      : slot === "evening"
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
    slot === "monthly_highlights"
      ? settings.monthlyHighlightsPublishTimeBkk || "12:00"
      : slot === "evening"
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

  const cleanCaptionText = sanitizeCaptionRemoveAllLinks({
    captionText: post.captionText,
    sourceName: post.sourceName,
    photoCredit: post.photoCredit,
    sourceUrl: post.sourceUrl,
    isMonthlyHighlights: post.slot === "monthly_highlights",
  });

  if (
    !fbNativeScheduled &&
    withinMetaScheduleWindow &&
    settings.metaPageId &&
    settings.metaPageAccessToken
  ) {
    const jpegBuffer = await loadRenderedArtworkBuffer(post.id);
    if (jpegBuffer) {
      const schedRes = await schedulePhotoPostToFacebookPlanner({
        pageId: settings.metaPageId,
        pageAccessToken: settings.metaPageAccessToken,
        jpegBuffer,
        captionText: cleanCaptionText,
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
  } else if (
    fbNativeScheduled &&
    fbPostId &&
    settings.metaPageAccessToken &&
    cleanCaptionText !== post.captionText
  ) {
    await updateExistingFacebookPostMessage({
      fbPostId,
      pageAccessToken: settings.metaPageAccessToken,
      captionText: cleanCaptionText,
    });
  }

  const nowIso = new Date().toISOString();
  const saved = await upsertNewsroomPost({
    ...post,
    captionText: cleanCaptionText,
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

  let jpegBuffer = await loadRenderedArtworkBuffer(post.id);
  // Self-healing fallback: if artwork buffer was ever cleared, re-render @2x on the fly so IG & FB NEVER fail!
  if (!jpegBuffer) {
    const thaiDateShort = formatThaiShortDateFromIso(post.targetPublishDate);
    if (
      post.slot === "monthly_highlights" &&
      Array.isArray(post.monthlyHighlightItems) &&
      post.monthlyHighlightItems.length >= 3
    ) {
      const cards: MonthlyHighlightPhotoCard[] = [];
      for (const item of post.monthlyHighlightItems) {
        const fetched = await fetchAndVerifyRealPressPhoto(item.imageUrl);
        if (fetched.ok && fetched.buffer && fetched.mimeType) {
          cards.push({
            photoDataUri: `data:${fetched.mimeType};base64,${fetched.buffer.toString("base64")}`,
            badgeTagThai: item.badgeTagThai,
            sourceLabel: item.photoCredit || item.sourceName,
            subCaptionThai: buildWholeWordSubCaption(
              item.subCaptionThai || "",
              item.summaryLineThai || ""
            ),
          });
        }
      }
      jpegBuffer = await renderMonthlyHighlightsArtworkJpegBuffer({
        monthYearEnUpper:
          post.headlineLines[2] ||
          formatEnglishMonthYearUpper(post.targetPublishDate),
        thaiDateShort,
        items: cards,
        accentColor: settings.accentColor || "#FFC509",
        customLogoDataUri: settings.customLogoDataUri,
      });
    } else if (post.sourceImageUrl) {
      const fetched = await fetchAndVerifyRealPressPhoto(post.sourceImageUrl);
      if (fetched.ok && fetched.buffer) {
        const photoDataUri = `data:${fetched.mimeType || "image/jpeg"};base64,${fetched.buffer.toString("base64")}`;
        jpegBuffer = await renderStepArtworkJpegBuffer({
          photoDataUri,
          thaiDateShort,
          headlineLines: post.headlineLines,
          subheadline: post.subheadline,
          accentColor: settings.accentColor,
          photoPosition: post.photoPosition,
          customLogoDataUri: settings.customLogoDataUri,
        });
      }
    }
    if (jpegBuffer) {
      post.artworkPublicUrl = await saveRenderedArtworkBuffer(
        post.id,
        jpegBuffer,
        process.env.NEXT_PUBLIC_APP_URL || "https://ccteam.vercel.app"
      );
      await upsertNewsroomPost(post);
    }
  }
  if (!jpegBuffer) {
    throw new Error("ไม่พบไฟล์ภาพ Artwork ที่เรนเดอร์ไว้ในระบบ");
  }

  const pubRes = await publishApprovedPostToMeta({
    post,
    jpegBuffer,
    settings,
  });

  // Every scheduled post MUST publish to BOTH FB and IG whenever connected!
  const wantFb = Boolean(settings.metaPageId);
  const wantIg = Boolean(settings.metaIgBusinessId);
  const finalFbId = pubRes.fbPostId || post.fbPostId;
  const finalIgId = pubRes.igMediaId || post.igMediaId;
  const allTargetsDone =
    (!wantFb || Boolean(finalFbId)) && (!wantIg || Boolean(finalIgId));
  const anySuccess = Boolean(finalFbId || finalIgId);

  // Keep status as "approved_scheduled" if FB is scheduled/done but IG failed transiently, so the next cron cycle retries ONLY Instagram!
  const nextStatus = allTargetsDone
    ? "published"
    : anySuccess && wantIg && !finalIgId
    ? "approved_scheduled"
    : "failed";

  const updated: NewsroomPostRecord = {
    ...post,
    status: nextStatus,
    fbPostId: finalFbId,
    fbPermalink: pubRes.fbPermalink || post.fbPermalink,
    igMediaId: finalIgId,
    igPermalink: pubRes.igPermalink || post.igPermalink,
    publishedAt: allTargetsDone ? new Date().toISOString() : post.publishedAt,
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
      saved.slot === "monthly_highlights"
        ? "สรุปเด่นประจำเดือน (Monthly Highlights)"
        : (saved.slot || "morning") === "evening"
        ? "รอบค่ำ"
        : "รอบเช้า";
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
  enableMonthlyHighlights: boolean;
}): Array<{ targetDate: string; slot: NewsroomSlot }> {
  const dailySlots: NewsroomSlot[] = params.enableEveningSlot
    ? ["morning", "evening"]
    : ["morning"];

  const buildTargetsForDate = (ds: string) => {
    const list: Array<{ targetDate: string; slot: NewsroomSlot }> =
      dailySlots.map((slot) => ({ targetDate: ds, slot }));
    if (params.enableMonthlyHighlights && isLastDayOfMonthIso(ds)) {
      list.push({ targetDate: ds, slot: "monthly_highlights" });
    }
    return list;
  };

  if (params.approvalScheduleMode === "daily") {
    return buildTargetsForDate(getBangkokDateParts(1).dateStr);
  }

  // Option B: Weekday daily + Friday weekend batch
  if (params.dayOfWeek === 6 || params.dayOfWeek === 0) {
    return []; // Weekend rest!
  }

  if (params.dayOfWeek === 5) {
    // Friday 10:00 -> Prepare Sat (+1), Sun (+2), and Mon (+3)
    const targets: Array<{ targetDate: string; slot: NewsroomSlot }> = [];
    for (const off of [1, 2, 3]) {
      targets.push(...buildTargetsForDate(getBangkokDateParts(off).dateStr));
    }
    return targets;
  }

  // Mon..Thu -> Prepare tomorrow (+1)
  return buildTargetsForDate(getBangkokDateParts(1).dateStr);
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
    const hasHumanApprovedDue = posts.some(
      (p) =>
        p.targetPublishDate <= today.dateStr &&
        p.status === "approved_scheduled"
    );

    if (!settings.enabled && !params.forceJob && !hasHumanApprovedDue) {
      return {
        skipped: true,
        reason: "AI Newsroom auto-schedule is currently disabled in Sandbox",
      };
    }

    const actionsRun: string[] = [];

    const [draftH, draftM] = (settings.draftTimeBkk || "10:00")
      .split(":")
      .map((n) => Number(n || 0));
    const nowMinutes = today.hours * 60 + today.minutes;
    const draftMinutes = draftH * 60 + draftM;

    // 1. UNIFIED DUAL-CHANNEL (FB + IG @cmustep) PUBLISHER FOR ALL DUE APPROVED POSTS
    // Automatically publishes Instagram @cmustep (+ FB if not pre-scheduled in FB Planner)
    // and retries IG on watchdog passes if IG ever had a transient glitch without double-posting FB!
    const nowMs = Date.now();
    for (const p of posts) {
      if (p.status !== "approved_scheduled") continue;
      const pSlot = p.slot || "morning";
      const pTimeStr =
        pSlot === "monthly_highlights"
          ? settings.monthlyHighlightsPublishTimeBkk || "12:00"
          : pSlot === "evening"
          ? settings.eveningPublishTimeBkk || "20:30"
          : settings.publishTimeBkk || "08:30";
      const dueMs = new Date(
        `${p.targetPublishDate}T${pTimeStr}:00+07:00`
      ).getTime();

      if (
        params.forceJob === "publish" ||
        (!params.forceJob &&
          !Number.isNaN(dueMs) &&
          nowMs >= dueMs &&
          nowMs - dueMs <= 48 * 3600 * 1000)
      ) {
        const pubRes = await executePublishForApprovedPost(p.id);
        actionsRun.push(`published_${pSlot}:${p.id}:ok=${pubRes.ok}`);
      }
    }

    // If we executed live social publishing in this HTTP pass, return now so the next sequential pass gets a fresh 60s budget for drafting!
    if (!params.forceJob && actionsRun.length > 0) {
      return {
        success: true,
        bangkokTime: `${today.dateStr} ${today.timeStr}`,
        actionsRun,
      };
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
        enableMonthlyHighlights: settings.enableMonthlyHighlights !== false,
      });

      // Strictly cap at 1 draft (~32s) per single 60s Vercel serverless HTTP call so it NEVER hits FUNCTION_INVOCATION_TIMEOUT!
      // The GitHub Actions multi-pass loop calls /api/newsroom/cron sequentially until all planned slots for the day/weekend are drafted.
      let generatedInThisCall = 0;
      for (const t of targets) {
        if (generatedInThisCall >= 1) break;
        const alreadyExists = posts.some(
          (p) =>
            p.targetPublishDate === t.targetDate &&
            (p.slot || "morning") === t.slot &&
            (p.status === "draft_pending_approval" ||
              p.status === "approved_scheduled" ||
              p.status === "published")
        );
        if (!alreadyExists) {
          const gen =
            t.slot === "monthly_highlights"
              ? await generateMonthlyHighlightsAndDispatchTelegram({
                  appOrigin: params.appOrigin,
                  targetPublishDate: t.targetDate,
                  sendToTelegram: true,
                  actor: "Cloud End-of-Month Highlights Scheduler",
                })
              : await generateDraftAndDispatchTelegram({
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
