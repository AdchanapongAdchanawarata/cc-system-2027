import {
  ContentPillarKey,
  NewsroomMediaFormat,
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
  scoutCandidateTopicOptions,
  scoutSpecificStiArticleByUrl,
  scoutTopGlobalStiStory,
} from "./stiNewsScoutService";
import {
  composeHumanStiEditorial,
  detectPhotoSubjectFocalSpec,
  fetchOpenRouterBudgetStatus,
  reviseEditorialWithFeedback,
  sanitizeCaptionRemoveAllLinks,
  summarizeCandidateTopicsForTelegramMenu,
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
  sendTelegramTopicSelectionCard,
} from "./telegramApprovalService";
import {
  deleteScheduledFacebookPost,
  publishApprovedPostToMeta,
  schedulePhotoPostToFacebookPlanner,
  scheduleVideoPostToFacebookPlanner,
  updateExistingFacebookPostMessage,
} from "./metaSocialPublishService";
import { syncSocialEngagementAndLearn } from "./engagementLearningService";

/**
 * Stage 1 (Topic-First Workflow):
 * Scouts 3 top candidate stories and sends an interactive Topic Selection Menu to Telegram
 * BEFORE rendering artwork or synthesizing ElevenLabs voiceover!
 */
export async function proposeTopicMenuAndDispatchTelegram(options: {
  appOrigin: string;
  targetPublishDate?: string;
  slot?: NewsroomSlot;
  mediaFormat?: NewsroomMediaFormat;
  pillarOverride?: ContentPillarKey;
  excludeUrls?: string[];
  existingPostIdToReplace?: string;
  sendToTelegram?: boolean;
  actor?: string;
}): Promise<{
  post: NewsroomPostRecord;
  telegramSent: boolean;
  telegramError?: string;
}> {
  const settings = await loadNewsroomSettings();
  const existingPosts = await loadNewsroomPosts();
  const tomorrowBkk = getBangkokDateParts(1).dateStr;
  const targetPublishDate = options.targetPublishDate || tomorrowBkk;
  const mediaFormat: NewsroomMediaFormat =
    options.mediaFormat ||
    (options.slot === "video_noon" ? "video" : "image");
  const slot: NewsroomSlot =
    options.slot || (mediaFormat === "video" ? "video_noon" : "morning");
  const pillar: ContentPillarKey =
    options.pillarOverride ||
    (mediaFormat === "video"
      ? "cosmetic_health_food"
      : slot === "evening"
      ? getEveningPillarForDate(targetPublishDate).pillar
      : "global_viral_sti");

  const slotTimeBkk =
    slot === "video_noon"
      ? settings.videoPublishTimeBkk || "12:00"
      : slot === "evening"
      ? settings.eveningPublishTimeBkk || "20:30"
      : settings.publishTimeBkk || "08:30";

  const rawCandidates = await scoutCandidateTopicOptions({
    existingPosts,
    slot,
    pillar,
    count: 3,
    excludeUrls: options.excludeUrls,
    isVideoReel: mediaFormat === "video",
  });

  const topicCandidates = await summarizeCandidateTopicsForTelegramMenu({
    rawCandidates,
    mediaFormat,
    settings,
  });

  const postId =
    options.existingPostIdToReplace ||
    `sti_${targetPublishDate}_${slot}_${Date.now().toString(36)}`;
  const nowIso = new Date().toISOString();
  const first = topicCandidates[0];

  let post: NewsroomPostRecord = {
    id: postId,
    targetPublishDate,
    slot,
    mediaFormat,
    pillar,
    status: "pending_topic_selection",
    topicCandidates,
    sourceName: first.sourceName,
    sourceUrl: first.sourceUrl,
    sourceTitle: first.titleEn,
    sourceSummary: first.sourceSummary,
    sourceImageUrl: first.imageUrl,
    photoCredit: first.photoCredit,
    photoPosition: "auto",
    headlineLines: [first.titleThai],
    subheadline: "รอผู้ตรวจเลือกหัวข้อเพื่อผลิตจริง",
    captionText: "",
    artworkPublicUrl: first.imageUrl,
    revisionHistory: [
      {
        timestamp: nowIso,
        actor: options.actor || "AI Topic Scout",
        note: `ส่งตัวเลือก ${topicCandidates.length} หัวข้อ (${
          mediaFormat === "video" ? "คลิปวิดีโอ 30 วิ" : "ภาพนิ่ง"
        }) ให้เลือกก่อนเรนเดอร์`,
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
    const tgRes = await sendTelegramTopicSelectionCard({
      botToken: settings.telegramBotToken,
      chatId: settings.telegramChatId,
      post,
      publishTimeBkk: slotTimeBkk,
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
  return { post, telegramSent, telegramError };
}

/**
 * Stage 2 (After Approver Picks Topic 1, 2, or 3 in Telegram):
 * - For Still Image: writes Claude editorial + Smart Vision Focal Crop + renders @2x Artwork + sends for OK!
 * - For Video Reel: transitions post to `video_rendering` and dispatches cloud video worker!
 */
export async function selectCandidateTopicAndProduceDraft(params: {
  postId: string;
  candidateIndex: number;
  appOrigin: string;
  actorName: string;
}): Promise<{
  post: NewsroomPostRecord;
  mode: "image_rendered" | "video_queued";
  telegramSent: boolean;
}> {
  const settings = await loadNewsroomSettings();
  const post = await getNewsroomPostById(params.postId);
  if (!post || !post.topicCandidates?.length) {
    throw new Error("ไม่พบรายการหัวข้อข่าวที่เลือก");
  }

  const idx = Math.max(
    0,
    Math.min(post.topicCandidates.length - 1, params.candidateIndex)
  );
  const chosen = post.topicCandidates[idx];
  const nowIso = new Date().toISOString();

  if (post.mediaFormat === "video" || post.slot === "video_noon") {
    const queued: NewsroomPostRecord = {
      ...post,
      status: "video_rendering",
      selectedCandidateIndex: idx,
      sourceName: chosen.sourceName,
      sourceUrl: chosen.sourceUrl,
      sourceTitle: chosen.titleEn,
      sourceSummary: chosen.sourceSummary,
      sourceImageUrl: chosen.imageUrl,
      photoCredit: chosen.photoCredit,
      headlineLines: [chosen.titleThai],
      subheadline: chosen.summaryThai,
      revisionHistory: [
        ...(post.revisionHistory || []),
        {
          timestamp: nowIso,
          actor: params.actorName,
          note: `เลือกหัวข้อวิดีโอที่ ${idx + 1}: "${chosen.titleThai}" — เข้าคิวพากย์เสียง Mart (ElevenLabs) & เรนเดอร์ .mp4`,
        },
      ],
    };
    const saved = await upsertNewsroomPost(queued);

    // Optional instant GitHub Actions dispatch if GITHUB_WORKFLOW_PAT is configured in env
    const ghToken =
      process.env.GITHUB_WORKFLOW_PAT || process.env.GITHUB_PAT || "";
    if (ghToken) {
      await fetch(
        "https://api.github.com/repos/AdchanapongAdchanawarata/cc-system-2027/actions/workflows/ai-newsroom-video-worker.yml/dispatches",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${ghToken}`,
            Accept: "application/vnd.github+json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ref: "master",
            inputs: { post_id: saved.id },
          }),
        }
      ).catch(() => {});
    }

    return { post: saved, mode: "video_queued", telegramSent: true };
  }

  // Still-Image Production on Chosen Topic
  const existingPosts = await loadNewsroomPosts();
  const [fullBodyExcerpt, photoCheck] = await Promise.all([
    fetchArticleFullBodyExcerpt(chosen.sourceUrl, chosen.sourceSummary),
    fetchAndVerifyRealPressPhoto(chosen.imageUrl),
  ]);

  if (!photoCheck.ok || !photoCheck.buffer || !photoCheck.mimeType) {
    throw new Error("โหลดภาพถ่ายต้นฉบับของหัวข้อที่เลือกไม่สำเร็จ กรุณาลองเลือกหัวข้ออื่น");
  }

  const slot = post.slot || "morning";
  const pillar = post.pillar || chosen.pillar || "global_viral_sti";
  const recentHeadlines = existingPosts
    .filter((p) => p.id !== post.id && p.status !== "pending_topic_selection")
    .slice(0, 20)
    .map((p) => p.headlineLines.join(" "));

  const [editorial, smartFocalSpec] = await Promise.all([
    composeHumanStiEditorial(
      {
        sourceName: chosen.sourceName,
        sourceUrl: chosen.sourceUrl,
        title: chosen.titleEn,
        summary: chosen.sourceSummary,
        fullBodyExcerpt,
        imageUrl: chosen.imageUrl,
        imageBuffer: photoCheck.buffer,
        imageMimeType: photoCheck.mimeType,
        photoCredit: chosen.photoCredit,
        buzzScore: 95,
        slot,
        pillar,
      },
      settings,
      recentHeadlines
    ),
    detectPhotoSubjectFocalSpec({
      imageBuffer: photoCheck.buffer,
      imageMimeType: photoCheck.mimeType,
      articleTitle: chosen.titleEn,
      settings,
    }),
  ]);

  const thaiDateShort = formatThaiShortDateFromIso(post.targetPublishDate);
  const photoDataUri = `data:${photoCheck.mimeType};base64,${photoCheck.buffer.toString(
    "base64"
  )}`;
  const jpegBuffer = await renderStepArtworkJpegBuffer({
    photoDataUri,
    thaiDateShort,
    headlineLines: editorial.headlineLines,
    subheadline: editorial.subheadline,
    accentColor: settings.accentColor,
    photoPosition: smartFocalSpec,
    customLogoDataUri: settings.customLogoDataUri,
  });

  const artworkPublicUrl = await saveRenderedArtworkBuffer(
    post.id,
    jpegBuffer,
    params.appOrigin
  );

  const slotTimeBkk =
    slot === "evening"
      ? settings.eveningPublishTimeBkk || "20:30"
      : settings.publishTimeBkk || "08:30";

  let updated: NewsroomPostRecord = {
    ...post,
    status: "draft_pending_approval",
    selectedCandidateIndex: idx,
    sourceName: chosen.sourceName,
    sourceUrl: chosen.sourceUrl,
    sourceTitle: chosen.titleEn,
    sourceSummary: chosen.sourceSummary,
    sourceImageUrl: chosen.imageUrl,
    photoCredit: chosen.photoCredit,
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
      ...(post.revisionHistory || []),
      {
        timestamp: nowIso,
        actor: params.actorName,
        note: `เลือกหัวข้อที่ ${idx + 1} -> เรนเดอร์ Artwork @2x สำเร็จ`,
      },
    ],
  };

  let telegramSent = false;
  if (settings.telegramBotToken && settings.telegramChatId) {
    const budgetStatus = await fetchOpenRouterBudgetStatus(settings).catch(
      () => undefined
    );
    const tgRes = await sendTelegramApprovalCard({
      botToken: settings.telegramBotToken,
      chatId: settings.telegramChatId,
      post: updated,
      jpegBuffer,
      publishTimeBkk: slotTimeBkk,
      budgetStatus,
      notePrefix: `🎯 <b>ผลิตดราฟต์จากหัวข้อที่ ${idx + 1} ที่เลือกเรียบร้อยครับ</b>`,
    });
    if (tgRes.ok) {
      telegramSent = true;
      updated.telegramMessageId = tgRes.messageId;
    }
  }

  updated = await upsertNewsroomPost(updated);
  return { post: updated, mode: "image_rendered", telegramSent };
}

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
  const isVideo = post.mediaFormat === "video" || slot === "video_noon";
  const slotTimeBkk =
    slot === "monthly_highlights"
      ? settings.monthlyHighlightsPublishTimeBkk || "12:00"
      : isVideo
      ? settings.videoPublishTimeBkk || "12:00"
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
    if (isVideo && post.videoPublicUrl) {
      const vidSched = await scheduleVideoPostToFacebookPlanner({
        pageId: settings.metaPageId,
        pageAccessToken: settings.metaPageAccessToken,
        videoPublicUrl: post.videoPublicUrl,
        captionText: cleanCaptionText,
        scheduledUnix,
      });
      if (vidSched.ok && vidSched.postId) {
        fbPostId = vidSched.postId;
        fbNativeScheduled = true;
        fbPermalink = vidSched.permalink;
        fbPlannerSynced = true;
      } else {
        fbPlannerError = vidSched.error;
      }
    } else {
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

export async function executePublishForApprovedPost(
  postId: string,
  options?: { bypassClaimCheck?: boolean; manualImmediatePublish?: boolean }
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
    return { ok: post.status === "published", post, errors: [] };
  }

  // Layer 1: Hard Schedule-Time Gate — NEVER allow any cron/background job to publish before targetPublishDate + slotTime!
  if (!options?.manualImmediatePublish) {
    const pSlot = post.slot || "morning";
    const pTimeStr =
      pSlot === "monthly_highlights"
        ? settings.monthlyHighlightsPublishTimeBkk || "12:00"
        : pSlot === "video_noon" || post.mediaFormat === "video"
        ? settings.videoPublishTimeBkk || "12:00"
        : pSlot === "evening"
        ? settings.eveningPublishTimeBkk || "20:30"
        : settings.publishTimeBkk || "08:30";
    const dueMs = new Date(
      `${post.targetPublishDate}T${pTimeStr}:00+07:00`
    ).getTime();
    if (!Number.isNaN(dueMs) && Date.now() < dueMs - 45_000) {
      return {
        ok: false,
        post,
        errors: [
          `ป้องกันการโพสต์ก่อนเวลาอัตโนมัติ (กำหนดเวลาจริง: ${post.targetPublishDate} ${pTimeStr} น.)`,
        ],
      };
    }
  }

  // Layer 2: Distributed Serverless Atomic Claim Token + Verification Read (prevents concurrent Vercel Lambdas from double-posting!)
  if (!options?.bypassClaimCheck) {
    if (post.igPublishingClaimedAt) {
      const claimedAgeMs =
        Date.now() - new Date(post.igPublishingClaimedAt).getTime();
      if (
        !Number.isNaN(claimedAgeMs) &&
        claimedAgeMs >= 0 &&
        claimedAgeMs < 110_000
      ) {
        return { ok: true, post, errors: [] };
      }
    }
    const claimToken = `claim_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 10)}`;
    post.igPublishingClaimedAt = new Date().toISOString();
    post.igPublishingClaimToken = claimToken;
    await upsertNewsroomPost(post);

    // Wait 1.1s and re-read from Supabase to verify THIS Lambda instance won the claim
    await new Promise((r) => setTimeout(r, 1100));
    const verifyPost = await getNewsroomPostById(postId);
    if (
      !verifyPost ||
      verifyPost.status === "published" ||
      Boolean(verifyPost.igMediaId) ||
      verifyPost.igPublishingClaimToken !== claimToken
    ) {
      return { ok: true, post: verifyPost || post, errors: [] };
    }
  }

  const isVideo =
    post.mediaFormat === "video" || post.slot === "video_noon";
  let jpegBuffer = isVideo ? null : await loadRenderedArtworkBuffer(post.id);
  // Self-healing fallback: if artwork buffer was ever cleared, re-render @2x on the fly so IG & FB NEVER fail!
  if (!isVideo && !jpegBuffer) {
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
  if (!isVideo && !jpegBuffer) {
    throw new Error("ไม่พบไฟล์ภาพ Artwork ที่เรนเดอร์ไว้ในระบบ");
  }
  if (isVideo && !post.videoPublicUrl) {
    throw new Error("ไม่พบ URL ไฟล์วิดีโอ .mp4 สำหรับโพสต์ขึ้น FB / IG Reels");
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
    igPublishingClaimedAt: allTargetsDone ? post.igPublishingClaimedAt : undefined,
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
  enableVideoReels: boolean;
  enableMonthlyHighlights: boolean;
}): Array<{
  targetDate: string;
  slot: NewsroomSlot;
  mediaFormat: NewsroomMediaFormat;
}> {
  const dailyImageSlots: NewsroomSlot[] = params.enableEveningSlot
    ? ["morning", "evening"]
    : ["morning"];

  const buildImageTargetsForDate = (ds: string) => {
    const list: Array<{
      targetDate: string;
      slot: NewsroomSlot;
      mediaFormat: NewsroomMediaFormat;
    }> = dailyImageSlots.map((slot) => ({
      targetDate: ds,
      slot,
      mediaFormat: "image",
    }));
    if (params.enableMonthlyHighlights && isLastDayOfMonthIso(ds)) {
      list.push({
        targetDate: ds,
        slot: "monthly_highlights",
        mediaFormat: "image",
      });
    }
    return list;
  };

  if (params.approvalScheduleMode === "daily") {
    return buildImageTargetsForDate(getBangkokDateParts(1).dateStr);
  }

  // Option B: Weekday daily + Friday batch
  if (params.dayOfWeek === 6 || params.dayOfWeek === 0) {
    return []; // Weekend rest!
  }

  if (params.dayOfWeek === 5) {
    // Friday 10:00:
    // 1) Video Reels batch (Requirement 6: Saturday 12:00 [+1], Sunday 12:00 [+2], and upcoming Wednesday 12:00 [+5] — all sent for topic pick & approval Friday 10:00!)
    // 2) Weekend + Monday Still-Image batch (Sat [+1], Sun [+2], Mon [+3])
    const targets: Array<{
      targetDate: string;
      slot: NewsroomSlot;
      mediaFormat: NewsroomMediaFormat;
    }> = [];

    if (params.enableVideoReels) {
      for (const vidOff of [1, 2, 5]) {
        targets.push({
          targetDate: getBangkokDateParts(vidOff).dateStr,
          slot: "video_noon",
          mediaFormat: "video",
        });
      }
    }

    for (const off of [1, 2, 3]) {
      targets.push(
        ...buildImageTargetsForDate(getBangkokDateParts(off).dateStr)
      );
    }
    return targets;
  }

  // Mon..Thu -> Prepare tomorrow (+1) Still Images
  return buildImageTargetsForDate(getBangkokDateParts(1).dateStr);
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
    // Strictly enforces `nowMs >= dueMs` (never publishes future-scheduled posts early!),
    // sorts oldest-due first, and caps at 1 publish per serverless HTTP pass so Vercel never hits 60s timeout!
    const nowMs = Date.now();
    const dueApprovedCandidates: Array<{ post: NewsroomPostRecord; slot: NewsroomSlot; dueMs: number }> = [];
    for (const p of posts) {
      if (p.status !== "approved_scheduled") continue;
      const pSlot = p.slot || "morning";
      const pTimeStr =
        pSlot === "monthly_highlights"
          ? settings.monthlyHighlightsPublishTimeBkk || "12:00"
          : pSlot === "video_noon" || p.mediaFormat === "video"
          ? settings.videoPublishTimeBkk || "12:00"
          : pSlot === "evening"
          ? settings.eveningPublishTimeBkk || "20:30"
          : settings.publishTimeBkk || "08:30";
      const dueMs = new Date(
        `${p.targetPublishDate}T${pTimeStr}:00+07:00`
      ).getTime();

      if (
        !Number.isNaN(dueMs) &&
        nowMs >= dueMs &&
        nowMs - dueMs <= 72 * 3600 * 1000
      ) {
        dueApprovedCandidates.push({ post: p, slot: pSlot, dueMs });
      }
    }

    dueApprovedCandidates.sort((a, b) => a.dueMs - b.dueMs);

    if (
      dueApprovedCandidates.length > 0 &&
      (!params.forceJob || params.forceJob === "publish")
    ) {
      const target = dueApprovedCandidates[0];
      const pubRes = await executePublishForApprovedPost(target.post.id);
      actionsRun.push(`published_${target.slot}:${target.post.id}:ok=${pubRes.ok}`);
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
        enableVideoReels: settings.enableVideoReels !== false,
        enableMonthlyHighlights: settings.enableMonthlyHighlights !== false,
      });

      const topicFirst = settings.requireTopicSelectionFirst !== false;

      let generatedInThisCall = 0;
      for (const t of targets) {
        // Topic menus take only ~9s (can dispatch up to 2 per pass safely), whereas full @2x render takes ~32s (1 per pass)
        const maxPerCall =
          topicFirst && t.slot !== "monthly_highlights" ? 2 : 1;
        if (generatedInThisCall >= maxPerCall) break;

        const alreadyExists = posts.some(
          (p) =>
            p.targetPublishDate === t.targetDate &&
            (p.slot || "morning") === t.slot &&
            (p.status === "pending_topic_selection" ||
              p.status === "video_rendering" ||
              p.status === "draft_pending_approval" ||
              p.status === "approved_scheduled" ||
              p.status === "published")
        );
        if (!alreadyExists) {
          if (t.slot === "monthly_highlights") {
            const gen = await generateMonthlyHighlightsAndDispatchTelegram({
              appOrigin: params.appOrigin,
              targetPublishDate: t.targetDate,
              sendToTelegram: true,
              actor: "Cloud End-of-Month Highlights Scheduler",
            });
            posts.unshift(gen.post);
            generatedInThisCall++;
            actionsRun.push(
              `drafted_${t.slot}:${t.targetDate}:${gen.post.id}:tg=${gen.telegramSent}`
            );
          } else if (topicFirst || t.mediaFormat === "video") {
            const prop = await proposeTopicMenuAndDispatchTelegram({
              appOrigin: params.appOrigin,
              targetPublishDate: t.targetDate,
              slot: t.slot,
              mediaFormat: t.mediaFormat,
              sendToTelegram: true,
              actor:
                today.dayOfWeek === 5
                  ? "Cloud Friday 10:00 Topic Scheduler"
                  : "Cloud Daily 10:00 Topic Scheduler",
            });
            posts.unshift(prop.post);
            generatedInThisCall++;
            actionsRun.push(
              `drafted_topics_${t.slot}:${t.targetDate}:${prop.post.id}:tg=${prop.telegramSent}`
            );
          } else {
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
