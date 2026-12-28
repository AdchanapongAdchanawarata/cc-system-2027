import {
  ContentPillarKey,
  LearnedEngagementWeights,
  PostEngagementStats,
  loadNewsroomPosts,
  loadNewsroomSettings,
  saveEngagementWeights,
  upsertNewsroomPost,
} from "./newsroomStore";

const META_GRAPH_VERSION = "v21.0";

const TRACKED_TOPIC_KEYWORDS = [
  "ai",
  "robot",
  "plastic",
  "recycle",
  "battery",
  "solar",
  "energy",
  "skin",
  "cosmetic",
  "collagen",
  "anti-aging",
  "protein",
  "food",
  "gut",
  "health",
  "cancer",
  "brain",
  "sleep",
  "coffee",
  "crop",
  "farm",
  "soil",
  "agriculture",
  "packaging",
  "startup",
  "pricing",
  "brand",
  "customer",
  "tourism",
  "wellness",
];

/**
 * Queries real Likes, Comments, and Shares from Facebook Page (cmustep) & Instagram (@cmustep)
 * for published posts and updates AI topic/pillar selection weights automatically.
 */
export async function syncSocialEngagementAndLearn(): Promise<{
  syncedCount: number;
  weights: LearnedEngagementWeights;
}> {
  const settings = await loadNewsroomSettings();
  const token = settings.metaPageAccessToken || "";
  const posts = await loadNewsroomPosts();

  const published = posts.filter(
    (p) => p.status === "published" && (p.fbPostId || p.igMediaId)
  );

  let syncedCount = 0;
  const scoredPosts: Array<{
    headline: string;
    titleAndSummary: string;
    pillar: ContentPillarKey;
    score: number;
  }> = [];

  for (const post of published.slice(0, 25)) {
    let fbLikes = post.engagementStats?.fbLikes || 0;
    let fbComments = post.engagementStats?.fbComments || 0;
    let fbShares = post.engagementStats?.fbShares || 0;
    let igLikes = post.engagementStats?.igLikes || 0;
    let igComments = post.engagementStats?.igComments || 0;

    if (token && post.fbPostId) {
      try {
        const fbUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${post.fbPostId}?fields=likes.summary(true),comments.summary(true),shares&access_token=${encodeURIComponent(
          token
        )}`;
        const fbRes = await fetch(fbUrl, { signal: AbortSignal.timeout(8000) });
        const fbData = await fbRes.json();
        if (!fbData?.error) {
          fbLikes = Number(fbData?.likes?.summary?.total_count || 0);
          fbComments = Number(fbData?.comments?.summary?.total_count || 0);
          fbShares = Number(fbData?.shares?.count || 0);
        }
      } catch {}
    }

    if (token && post.igMediaId) {
      try {
        const igUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${post.igMediaId}?fields=like_count,comments_count&access_token=${encodeURIComponent(
          token
        )}`;
        const igRes = await fetch(igUrl, { signal: AbortSignal.timeout(8000) });
        const igData = await igRes.json();
        if (!igData?.error) {
          igLikes = Number(igData?.like_count || 0);
          igComments = Number(igData?.comments_count || 0);
        }
      } catch {}
    }

    // Shares & comments carry higher viral weight than passive likes
    const totalScore =
      fbLikes * 1 +
      igLikes * 1 +
      (fbComments + igComments) * 4 +
      fbShares * 6;

    const stats: PostEngagementStats = {
      fbLikes,
      fbComments,
      fbShares,
      igLikes,
      igComments,
      totalScore,
      syncedAt: new Date().toISOString(),
    };

    await upsertNewsroomPost({
      ...post,
      engagementStats: stats,
    });
    syncedCount++;

    scoredPosts.push({
      headline: post.headlineLines.join(" "),
      titleAndSummary: `${post.sourceTitle} ${post.sourceSummary}`.toLowerCase(),
      pillar: post.pillar || "global_viral_sti",
      score: totalScore,
    });
  }

  // Also seed baseline weights from page's recent organic posts if AI posts haven't accumulated metrics yet
  if (token && settings.metaPageId && scoredPosts.length < 3) {
    try {
      const feedUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${settings.metaPageId}/posts?fields=message,likes.summary(true),comments.summary(true),shares&limit=15&access_token=${encodeURIComponent(
        token
      )}`;
      const feedRes = await fetch(feedUrl, {
        signal: AbortSignal.timeout(10000),
      });
      const feedData = await feedRes.json();
      if (Array.isArray(feedData?.data)) {
        for (const item of feedData.data) {
          const msg = String(item.message || "");
          if (!msg) continue;
          const l = Number(item?.likes?.summary?.total_count || 0);
          const c = Number(item?.comments?.summary?.total_count || 0);
          const s = Number(item?.shares?.count || 0);
          const sc = l + c * 4 + s * 6;
          let inferredPillar: ContentPillarKey = "global_viral_sti";
          if (/เครื่องสำอาง|สมุนไพร|อาหาร|สุขภาพ|สกินแคร์/i.test(msg)) {
            inferredPillar = "cosmetic_health_food";
          } else if (/เกษตร|กาแฟ|แปรรูป|พืช/i.test(msg)) {
            inferredPillar = "agritech_value";
          } else if (/ภาคเหนือ|เชียงใหม่|เศรษฐกิจ|ท่องเที่ยว/i.test(msg)) {
            inferredPillar = "regional_economy";
          } else if (/สตาร์ทอัพ|ธุรกิจ|SME|ผู้ประกอบการ/i.test(msg)) {
            inferredPillar = "startup_playbook";
          }
          scoredPosts.push({
            headline: msg.split("\n")[0].slice(0, 70),
            titleAndSummary: msg.toLowerCase(),
            pillar: inferredPillar,
            score: sc,
          });
        }
      }
    } catch {}
  }

  // Compute normalized boosts (0 .. +25 bonus points)
  const pillarTotals: Record<string, { sum: number; count: number }> = {};
  const kwTotals: Record<string, { sum: number; count: number }> = {};

  for (const sp of scoredPosts) {
    if (!pillarTotals[sp.pillar]) pillarTotals[sp.pillar] = { sum: 0, count: 0 };
    pillarTotals[sp.pillar].sum += sp.score;
    pillarTotals[sp.pillar].count += 1;

    for (const kw of TRACKED_TOPIC_KEYWORDS) {
      if (sp.titleAndSummary.includes(kw)) {
        if (!kwTotals[kw]) kwTotals[kw] = { sum: 0, count: 0 };
        kwTotals[kw].sum += sp.score;
        kwTotals[kw].count += 1;
      }
    }
  }

  const maxPillarAvg = Math.max(
    1,
    ...Object.values(pillarTotals).map((v) => v.sum / v.count)
  );
  const pillarBoosts: Partial<Record<ContentPillarKey, number>> = {};
  for (const [k, v] of Object.entries(pillarTotals)) {
    pillarBoosts[k as ContentPillarKey] = Math.round(
      ((v.sum / v.count) / maxPillarAvg) * 20
    );
  }

  const maxKwAvg = Math.max(
    1,
    ...Object.values(kwTotals).map((v) => v.sum / v.count)
  );
  const keywordBoosts: Record<string, number> = {};
  for (const [kw, v] of Object.entries(kwTotals)) {
    keywordBoosts[kw] = Math.round(((v.sum / v.count) / maxKwAvg) * 18);
  }

  const topPerformingExamples = scoredPosts
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((p) => ({
      headline: p.headline,
      pillar: p.pillar,
      score: p.score,
    }));

  const weights: LearnedEngagementWeights = {
    pillarBoosts,
    keywordBoosts,
    topPerformingExamples,
    lastSyncedAt: new Date().toISOString(),
  };

  await saveEngagementWeights(weights);
  return { syncedCount, weights };
}
