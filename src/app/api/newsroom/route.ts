import { NextResponse, after } from "next/server";
import {
  formatThaiShortDateFromIso,
  getBangkokDateParts,
  getNewsroomPostById,
  loadEngagementWeights,
  loadNewsroomPosts,
  loadNewsroomSettings,
  loadRenderedArtworkBuffer,
  saveMasterStepLogoDataUri,
  saveNewsroomSettings,
  upsertNewsroomPost,
} from "@/services/newsroom/newsroomStore";
import { fetchOpenRouterBudgetStatus } from "@/services/newsroom/editorialAiService";
import {
  registerTelegramWebhook,
  sendTelegramApprovalCard,
  sendTelegramTextMessage,
  verifyTelegramBot,
} from "@/services/newsroom/telegramApprovalService";
import {
  exchangeAndDiscoverMetaAccounts,
  verifyMetaConnection,
} from "@/services/newsroom/metaSocialPublishService";
import {
  approvePostAndSyncFacebookPlanner,
  executePublishForApprovedPost,
  generateDraftAndDispatchTelegram,
  generateMonthlyHighlightsAndDispatchTelegram,
  proposeTopicMenuAndDispatchTelegram,
  rejectPostAndCancelFacebookSchedule,
  selectCandidateTopicAndProduceDraft,
  updateOrReviseDraftPost,
} from "@/services/newsroom/newsroomOrchestrator";
import { syncSocialEngagementAndLearn } from "@/services/newsroom/engagementLearningService";

export const maxDuration = 60;

function maskToken(t?: string): string {
  if (!t) return "";
  if (t.length <= 10) return "••••••••";
  return `${t.slice(0, 8)}••••••${t.slice(-4)}`;
}

async function fetchElevenLabsQuotaStatus(settings: {
  elevenLabsApiKey?: string;
  elevenLabsVoiceName?: string;
  elevenLabsModelId?: string;
}) {
  const key = (settings.elevenLabsApiKey || "").trim();
  if (!key) {
    return { connected: false };
  }
  try {
    const res = await fetch("https://api.elevenlabs.io/v1/user/subscription", {
      headers: { "xi-api-key": key },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return { connected: false };
    const sub = await res.json();
    const used = Number(sub?.character_count || 0);
    const limit = Number(sub?.character_limit || 10000);
    return {
      connected: true,
      tier: String(sub?.tier || "active"),
      characterCount: used,
      characterLimit: limit,
      remainingChars: Math.max(0, limit - used),
      nextResetAt: sub?.next_character_count_reset_unix
        ? new Date(Number(sub.next_character_count_reset_unix) * 1000)
            .toISOString()
            .slice(0, 10)
        : undefined,
            voiceName:
        settings.elevenLabsVoiceName || "Mart - Podcast (Official STeP)",
      modelId: settings.elevenLabsModelId || "eleven_v4",
    };
  } catch {
    return { connected: false };
  }
}

export async function GET() {
  try {
    const settings = await loadNewsroomSettings();
    const [posts, claudeBudget, engagementWeights, elevenLabsQuota] =
      await Promise.all([
        loadNewsroomPosts(),
        fetchOpenRouterBudgetStatus(settings),
        loadEngagementWeights(),
        fetchElevenLabsQuotaStatus(settings),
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
      claudeBudget,
      elevenLabsQuota,
      engagementWeights,
      settings: {
        ...settings,
        openRouterApiKey: undefined,
        telegramBotToken: undefined,
        metaPageAccessToken: undefined,
        metaAppSecret: undefined,
        anthropicApiKey: undefined,
        elevenLabsApiKey: undefined,
        pexelsApiKey: undefined,
        pixabayApiKey: undefined,
        openRouterApiKeyMasked: maskToken(settings.openRouterApiKey),
        telegramBotTokenMasked: maskToken(settings.telegramBotToken),
        metaPageAccessTokenMasked: maskToken(settings.metaPageAccessToken),
        metaAppSecretMasked: maskToken(settings.metaAppSecret),
        elevenLabsApiKeyMasked: maskToken(settings.elevenLabsApiKey),
        pexelsApiKeyMasked: maskToken(settings.pexelsApiKey),
        pixabayApiKeyMasked: maskToken(settings.pixabayApiKey),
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
      if (patch.customLogoDataUri) {
        await saveMasterStepLogoDataUri(String(patch.customLogoDataUri));
      }
      const saved = await saveNewsroomSettings(patch);
      return NextResponse.json({
        success: true,
        message: "บันทึกการตั้งค่า Agentic AI Newsroom เรียบร้อยแล้ว",
        settings: saved,
      });
    }

    if (action === "sync_engagement") {
      const res = await syncSocialEngagementAndLearn();
      return NextResponse.json({
        success: true,
        syncedCount: res.syncedCount,
        engagementWeights: res.weights,
        message: `เรียนรู้ยอด Engagement จริงจากเพจสำเร็จ (${res.syncedCount} โพสต์) และปรับน้ำหนักการคัดข่าวอัตโนมัติแล้ว!`,
      });
    }

    if (action === "test_telegram") {
      const current = await loadNewsroomSettings();
      const token = (
        body.telegramBotToken ||
        current.telegramBotToken ||
        ""
      ).trim();
      const chatId = (
        body.telegramChatId ||
        current.telegramChatId ||
        ""
      ).trim();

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
            `📅 รอบส่งตรวจ: <b>จันทร์–พฤหัส รายวัน และศุกร์รวบยอดเสาร์–อาทิตย์ (${current.draftTimeBkk} น.)</b>\n` +
            `🚀 รอบโพสต์จริง: <b>เช้า ${current.publishTimeBkk} น. &amp; ค่ำ ${current.eveningPublishTimeBkk} น.</b>`,
        });
      }

      return NextResponse.json({
        success: true,
        botUsername: botCheck.username,
        chatSent,
        message: chatId
          ? chatSent
            ? `เชื่อมต่อ @${botCheck.username} และส่งข้อความทดสอบเข้าแชทสำเร็จ!`
            : `พบ @${botCheck.username} แต่ส่งเข้า Chat ID ${chatId} ไม่สำเร็จ`
          : `ตรวจสอบ Token สำเร็จ (@${botCheck.username})`,
      });
    }

    if (action === "register_telegram_webhook") {
      const current = await loadNewsroomSettings();
      const token = (
        body.telegramBotToken ||
        current.telegramBotToken ||
        ""
      ).trim();
      const webhookUrl = `${appOrigin.replace(
        /\/$/,
        ""
      )}/api/newsroom/telegram-webhook`;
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
          : `เชื่อมต่อเพจ "${chosen.pageName}" สำเร็จ!`,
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

    if (
      action === "generate_monthly_highlights_now" ||
      (action === "generate_draft_now" && body.slot === "monthly_highlights")
    ) {
      const res = await generateMonthlyHighlightsAndDispatchTelegram({
        appOrigin,
        targetPublishDate: body.targetPublishDate || undefined,
        desiredCount: body.desiredCount ? Number(body.desiredCount) : 5,
        sendToTelegram: body.sendToTelegram !== false,
        actor: "Admin Sandbox Monthly Highlights",
      });

      return NextResponse.json({
        success: true,
        post: res.post,
        telegramSent: res.telegramSent,
        telegramError: res.telegramError,
        engineUsed: res.engineUsed,
        message: res.telegramSent
          ? `สร้างคอลลาจ MONTHLY HIGHLIGHTS (12:00 น. วันสิ้นเดือน) + ส่งตรวจใน Telegram สำเร็จ!`
          : "สร้างคอลลาจ MONTHLY HIGHLIGHTS สำเร็จแล้ว!",
      });
    }

    if (action === "propose_topics_now") {
      const mediaFormat = body.mediaFormat === "video" ? "video" : "image";
      const slot =
        mediaFormat === "video"
          ? "video_noon"
          : body.slot === "evening"
          ? "evening"
          : "morning";
      const res = await proposeTopicMenuAndDispatchTelegram({
        appOrigin,
        slot,
        mediaFormat,
        pillarOverride: body.pillarOverride || undefined,
        targetPublishDate: body.targetPublishDate || undefined,
        sendToTelegram: body.sendToTelegram !== false,
        actor: "Admin Sandbox Topic Proposal",
      });
      return NextResponse.json({
        success: true,
        post: res.post,
        telegramSent: res.telegramSent,
        telegramError: res.telegramError,
        message: res.telegramSent
          ? `ส่งตัวเลือก 3 หัวข้อ (${
              mediaFormat === "video" ? "คลิปวิดีโอ 30 วิ" : "ข่าวภาพนิ่ง"
            }) เข้า Telegram ให้กดเลือกก่อนผลิตจริงเรียบร้อย!`
          : "สร้างรายการตัวเลือกหัวข้อสำเร็จ!",
      });
    }

    if (action === "pick_topic") {
      const res = await selectCandidateTopicAndProduceDraft({
        postId: String(body.postId || ""),
        candidateIndex: Number(body.candidateIndex || 0),
        appOrigin,
        actorName: "Admin Sandbox",
      });
      if (res.mode === "video_queued") {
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
          } catch {}
        });
      }
      return NextResponse.json({
        success: true,
        post: res.post,
        mode: res.mode,
        telegramSent: res.telegramSent,
        message:
          res.mode === "video_queued"
            ? "เริ่มพากย์เสียงคุณ Mart (ElevenLabs) + เรนเดอร์คลิป .mp4 บน Cloud อัตโนมัติแล้ว (~35 วินาทีจะส่งเข้า Telegram)!"
            : "ผลิตภาพข่าวจากหัวข้อที่เลือกและส่งเข้า Telegram สำเร็จ!",
      });
    }

    if (action === "generate_draft_now") {
      const slot = body.slot === "evening" ? "evening" : "morning";
      const res = await generateDraftAndDispatchTelegram({
        appOrigin,
        slot,
        pillarOverride: body.pillarOverride || undefined,
        targetPublishDate: body.targetPublishDate || undefined,
        preferredTopicHint: body.preferredTopicHint || undefined,
        specificArticleUrl: body.specificArticleUrl || undefined,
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
          ? `คัดข่าว (${slot === "evening" ? "รอบค่ำ 20:30" : "รอบเช้า 08:30"}) + เขียนด้วย ${res.engineUsed} + เรนเดอร์ @2x ส่ง Telegram สำเร็จ!`
          : "คัดข่าวและเรนเดอร์ Artwork STeP สำเร็จแล้ว!",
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
        message: "อัปเดตเนื้อหาและเรนเดอร์ Artwork @2x ใหม่สำเร็จแล้ว",
      });
    }

    if (action === "send_existing_to_telegram") {
      const postId = String(body.postId || "");
      const post = await getNewsroomPostById(postId);
      if (!post) {
        return NextResponse.json(
          { success: false, error: "ไม่พบรายการข่าว" },
          { status: 404 }
        );
      }
      const settings = await loadNewsroomSettings();
      const jpegBuffer = await loadRenderedArtworkBuffer(post.id);
      if (!jpegBuffer || !settings.telegramBotToken || !settings.telegramChatId) {
        return NextResponse.json(
          { success: false, error: "ไม่พบไฟล์ภาพหรือการตั้งค่า Telegram" },
          { status: 400 }
        );
      }
      const slot = post.slot || "morning";
      const slotTimeBkk =
        slot === "monthly_highlights"
          ? settings.monthlyHighlightsPublishTimeBkk || "12:00"
          : slot === "evening"
          ? settings.eveningPublishTimeBkk || "20:30"
          : settings.publishTimeBkk || "08:30";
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
        post.telegramMessageId = tgRes.messageId;
        post.telegramChatId = settings.telegramChatId;
        await upsertNewsroomPost(post);
      }
      return NextResponse.json({
        success: tgRes.ok,
        telegramMessageId: tgRes.messageId,
        error: tgRes.error,
      });
    }

    if (action === "approve_draft") {
      const postId = String(body.postId || "");
      const existing = await getNewsroomPostById(postId);
      if (!existing) {
        return NextResponse.json(
          { success: false, error: "ไม่พบรายการข่าว" },
          { status: 404 }
        );
      }
      const thaiDate = formatThaiShortDateFromIso(existing.targetPublishDate);
      const { post: saved, fbPlannerSynced, fbPlannerError } =
        await approvePostAndSyncFacebookPlanner({
          postId,
          actorName: "Admin Sandbox",
          note: "กดอนุมัติจากหน้าจัดการหลังบ้าน",
        });
      return NextResponse.json({
        success: true,
        post: saved,
        fbPlannerSynced,
        fbPlannerError,
        message: fbPlannerSynced
          ? `อนุมัติและซิงค์เข้าแพลนเนอร์ Facebook Page เรียบร้อย! (กำหนดโพสต์ ${thaiDate})`
          : `อนุมัติเรียบร้อย! เตรียมโพสต์อัตโนมัติวันที่ ${thaiDate}`,
      });
    }

    if (action === "sync_approved_to_fb_planner") {
      const allPosts = await loadNewsroomPosts();
      const pendingSync = allPosts.filter(
        (p) => p.status === "approved_scheduled" && !p.fbNativeScheduled
      );
      const results: Array<{
        id: string;
        slot?: string;
        targetPublishDate: string;
        fbPlannerSynced: boolean;
        fbPostId?: string;
        error?: string;
      }> = [];
      for (const p of pendingSync) {
        const syncRes = await approvePostAndSyncFacebookPlanner({
          postId: p.id,
          actorName: p.approvedBy || "System FB Planner Sync",
          note: "ซิงค์รายการที่อนุมัติแล้วเข้า Facebook Meta Business Suite Planner",
        });
        results.push({
          id: p.id,
          slot: p.slot || "morning",
          targetPublishDate: p.targetPublishDate,
          fbPlannerSynced: syncRes.fbPlannerSynced,
          fbPostId: syncRes.post.fbPostId,
          error: syncRes.fbPlannerError,
        });
      }
      return NextResponse.json({
        success: true,
        syncedCount: results.filter((r) => r.fbPlannerSynced).length,
        results,
      });
    }

    if (action === "reject_draft") {
      const postId = String(body.postId || "");
      const existing = await getNewsroomPostById(postId);
      if (!existing) {
        return NextResponse.json(
          { success: false, error: "ไม่พบรายการข่าว" },
          { status: 404 }
        );
      }
      const saved = await rejectPostAndCancelFacebookSchedule({
        postId,
        actorName: "Admin Sandbox",
      });
      return NextResponse.json({
        success: true,
        post: saved,
        message: "ยกเลิกรายการข่าวนี้และนำออกจากแพลนเนอร์เรียบร้อยแล้ว",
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
      const pub = await executePublishForApprovedPost(post.id, {
        manualImmediatePublish: true,
      });
      return NextResponse.json({
        success: pub.ok,
        post: pub.post,
        errors: pub.errors,
        message: pub.ok
          ? "โพสต์ขึ้น Facebook Page (cmustep) และ Instagram (@cmustep) สำเร็จเรียบร้อยแล้ว!"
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
