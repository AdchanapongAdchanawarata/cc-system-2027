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

export interface AnalyzedSocialPostItem {
  id: string;
  platform: "facebook" | "instagram" | "both";
  publishedAt: string;
  headline: string;
  permalink: string;
  pillar: ContentPillarKey;
  pillarLabel: string;
  likes: number;
  comments: number;
  shares: number;
  engagementScore: number;
  isAiNewsroomPost: boolean;
}

export interface PillarEngagementSummary {
  pillar: ContentPillarKey;
  pillarLabel: string;
  postCount: number;
  totalLikes: number;
  totalComments: number;
  totalShares: number;
  avgEngagementScore: number;
  learnedWeightBoost: number; // +0 .. +25 pts automatically applied to next week's AI Scout
}

export interface ExtendedLearnedEngagementWeights
  extends LearnedEngagementWeights {
  analyzedPosts?: AnalyzedSocialPostItem[];
  pillarSummaries?: PillarEngagementSummary[];
  weeklyInsightSummaryThai?: string;
}

const PILLAR_LABELS_THAI: Record<ContentPillarKey, string> = {
  global_viral_sti: "ข่าววิทย์-เทค & นวัตกรรมโลก",
  cosmetic_health_food: "สุขภาพ • เครื่องสำอาง • อาหารอนาคต",
  agritech_value: "นวัตกรรมเกษตร & แปรรูปเพิ่มมูลค่า",
  regional_economy: "เศรษฐกิจภูมิภาค & ธุรกิจภาคเหนือ",
  startup_playbook: "สตาร์ทอัพ & เคล็ดลับทำธุรกิจ SME",
  monthly_highlights: "MONTHLY HIGHLIGHTS (สรุปข่าวเด่นสิ้นเดือน)",
};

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
  "protein",
  "food",
  "health",
  "coffee",
  "crop",
  "farm",
  "agriculture",
  "packaging",
  "startup",
  "pricing",
  "brand",
  "customer",
  "tourism",
  "wellness",
];

function inferPillarFromThaiOrEnglishText(text: string): ContentPillarKey {
  const t = text.toLowerCase();
  if (
    /เครื่องสำอาง|สกินแคร์|สมุนไพร|อาหาร|สุขภาพ|เวชสำอาง|โปรตีน|วิตามิน|ชะลอวัย|skin|cosmetic|food|health|nutrition/.test(
      t
    )
  ) {
    return "cosmetic_health_food";
  }
  if (
    /เกษตร|แปรรูป|กาแฟ|สวน|พืช|ปุ๋ย|ผลผลิต|ลำไย|ข้าวโพด|ชีวมวล|agri|crop|farm/.test(
      t
    )
  ) {
    return "agritech_value";
  }
  if (
    /สตาร์ทอัพ|ธุรกิจ|ผู้ประกอบการ|sme|แบรนด์|การตลาด|ตั้งราคา|บ่มเพาะ|rdee|pitching|startup|business|enterprise/.test(
      t
    )
  ) {
    return "startup_playbook";
  }
  if (
    /ภาคเหนือ|เชียงใหม่|ลำปาง|ลำพูน|เชียงราย|ภูมิภาค|พื้นที่|เศรษฐกิจ|ท่องเที่ยว|ชุมชน|area-based|regional|wellness/.test(
      t
    )
  ) {
    return "regional_economy";
  }
  return "global_viral_sti";
}

/**
 * Fetches REAL Likes/Reactions, Comments, and Shares per post from Facebook Page `cmustep`
 * and Instagram `@cmustep`, stores the full per-post analytics table, and automatically updates
 * next week's AI topic/pillar selection weights!
 */
export async function syncSocialEngagementAndLearn(): Promise<{
  syncedCount: number;
  weights: ExtendedLearnedEngagementWeights;
}> {
  const settings = await loadNewsroomSettings();
  const token = settings.metaPageAccessToken || "";
  const posts = await loadNewsroomPosts();

  const analyzedMap = new Map<string, AnalyzedSocialPostItem>();
  const knownFbIds = new Set<string>();
  const knownIgIds = new Set<string>();

  // 1. Sync AI Newsroom's own published posts first
  const publishedAiPosts = posts.filter(
    (p) => p.status === "published" && (p.fbPostId || p.igMediaId)
  );

  for (const post of publishedAiPosts.slice(0, 25)) {
    let fbLikes = post.engagementStats?.fbLikes || 0;
    let fbComments = post.engagementStats?.fbComments || 0;
    let fbShares = post.engagementStats?.fbShares || 0;
    let igLikes = post.engagementStats?.igLikes || 0;
    let igComments = post.engagementStats?.igComments || 0;

    if (token && post.fbPostId) {
      knownFbIds.add(post.fbPostId);
      try {
        const fbUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${post.fbPostId}?fields=reactions.summary(total_count),likes.summary(true),comments.summary(true),shares,permalink_url&access_token=${encodeURIComponent(
          token
        )}`;
        const fbRes = await fetch(fbUrl, { signal: AbortSignal.timeout(8000) });
        const fbData = await fbRes.json();
        if (!fbData?.error) {
          fbLikes = Number(
            fbData?.reactions?.summary?.total_count ??
              fbData?.likes?.summary?.total_count ??
              0
          );
          fbComments = Number(fbData?.comments?.summary?.total_count || 0);
          fbShares = Number(fbData?.shares?.count || 0);
        }
      } catch {}
    }

    if (token && post.igMediaId) {
      knownIgIds.add(post.igMediaId);
      try {
        const igUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${post.igMediaId}?fields=like_count,comments_count,permalink&access_token=${encodeURIComponent(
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

    const totalLikes = fbLikes + igLikes;
    const totalComments = fbComments + igComments;
    const totalScore = totalLikes * 1 + totalComments * 4 + fbShares * 6;

    const stats: PostEngagementStats = {
      fbLikes,
      fbComments,
      fbShares,
      igLikes,
      igComments,
      totalScore,
      syncedAt: new Date().toISOString(),
    };

    await upsertNewsroomPost({ ...post, engagementStats: stats });

    const pillar: ContentPillarKey = post.pillar || "global_viral_sti";
    analyzedMap.set(post.id, {
      id: post.id,
      platform:
        post.fbPostId && post.igMediaId
          ? "both"
          : post.igMediaId
          ? "instagram"
          : "facebook",
      publishedAt: post.publishedAt || post.createdAt,
      headline: post.headlineLines.join(" "),
      permalink: post.fbPermalink || post.igPermalink || "https://www.facebook.com/cmustep",
      pillar,
      pillarLabel: PILLAR_LABELS_THAI[pillar],
      likes: totalLikes,
      comments: totalComments,
      shares: fbShares,
      engagementScore: totalScore,
      isAiNewsroomPost: true,
    });
  }

  // 2. Fetch latest 20 real posts directly from Facebook Page `cmustep`
  if (token && settings.metaPageId) {
    try {
      const feedUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${settings.metaPageId}/posts?fields=id,message,created_time,permalink_url,reactions.summary(total_count),likes.summary(true),comments.summary(true),shares&limit=20&access_token=${encodeURIComponent(
        token
      )}`;
      const feedRes = await fetch(feedUrl, {
        signal: AbortSignal.timeout(12000),
      });
      const feedData = await feedRes.json();
      if (Array.isArray(feedData?.data)) {
        for (const item of feedData.data) {
          const pid = String(item.id || "");
          if (!pid || knownFbIds.has(pid)) continue;
          const msg = String(item.message || "").trim();
          if (!msg) continue;

          const likes = Number(
            item?.reactions?.summary?.total_count ??
              item?.likes?.summary?.total_count ??
              0
          );
          const comments = Number(item?.comments?.summary?.total_count || 0);
          const shares = Number(item?.shares?.count || 0);
          const score = likes * 1 + comments * 4 + shares * 6;
          const pillar = inferPillarFromThaiOrEnglishText(msg);
          const firstLine =
            msg
              .split(/\r?\n/)
              .map((s: string) => s.trim())
              .find((s: string) => s.length > 4) || msg.slice(0, 80);

          analyzedMap.set(`fb_${pid}`, {
            id: `fb_${pid}`,
            platform: "facebook",
            publishedAt: item.created_time || new Date().toISOString(),
            headline: firstLine.slice(0, 95),
            permalink:
              item.permalink_url || `https://www.facebook.com/${pid}`,
            pillar,
            pillarLabel: PILLAR_LABELS_THAI[pillar],
            likes,
            comments,
            shares,
            engagementScore: score,
            isAiNewsroomPost: false,
          });
        }
      }
    } catch {}
  }

  // 3. Fetch latest 10 real posts directly from Instagram `@cmustep`
  if (token && settings.metaIgBusinessId) {
    try {
      const igFeedUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${settings.metaIgBusinessId}/media?fields=id,caption,timestamp,permalink,like_count,comments_count&limit=10&access_token=${encodeURIComponent(
        token
      )}`;
      const igFeedRes = await fetch(igFeedUrl, {
        signal: AbortSignal.timeout(10000),
      });
      const igFeedData = await igFeedRes.json();
      if (Array.isArray(igFeedData?.data)) {
        for (const m of igFeedData.data) {
          const mid = String(m.id || "");
          if (!mid || knownIgIds.has(mid)) continue;
          const cap = String(m.caption || "").trim();
          if (!cap) continue;

          const likes = Number(m.like_count || 0);
          const comments = Number(m.comments_count || 0);
          const score = likes * 1 + comments * 4;
          const pillar = inferPillarFromThaiOrEnglishText(cap);
          const firstLine =
            cap
              .split(/\r?\n/)
              .map((s: string) => s.trim())
              .find((s: string) => s.length > 4) || cap.slice(0, 80);

          analyzedMap.set(`ig_${mid}`, {
            id: `ig_${mid}`,
            platform: "instagram",
            publishedAt: m.timestamp || new Date().toISOString(),
            headline: firstLine.slice(0, 95),
            permalink: m.permalink || "https://www.instagram.com/cmustep/",
            pillar,
            pillarLabel: PILLAR_LABELS_THAI[pillar],
            likes,
            comments,
            shares: 0,
            engagementScore: score,
            isAiNewsroomPost: false,
          });
        }
      }
    } catch {}
  }

  const analyzedPosts = Array.from(analyzedMap.values()).sort(
    (a, b) => b.engagementScore - a.engagementScore
  );

  // 4. Aggregate per-pillar engagement stats & compute automatic AI selection weight boosts
  const allPillars: ContentPillarKey[] = [
    "global_viral_sti",
    "cosmetic_health_food",
    "agritech_value",
    "regional_economy",
    "startup_playbook",
  ];

  const rawSummaries = allPillars.map((pillar) => {
    const items = analyzedPosts.filter((p) => p.pillar === pillar);
    const postCount = items.length;
    const totalLikes = items.reduce((s, x) => s + x.likes, 0);
    const totalComments = items.reduce((s, x) => s + x.comments, 0);
    const totalShares = items.reduce((s, x) => s + x.shares, 0);
    const totalScore = items.reduce((s, x) => s + x.engagementScore, 0);
    const avgEngagementScore =
      postCount > 0 ? Number((totalScore / postCount).toFixed(1)) : 0;

    return {
      pillar,
      pillarLabel: PILLAR_LABELS_THAI[pillar],
      postCount,
      totalLikes,
      totalComments,
      totalShares,
      avgEngagementScore,
      learnedWeightBoost: 0,
    };
  });

  const maxAvg = Math.max(
    1,
    ...rawSummaries.map((s) => s.avgEngagementScore)
  );

  const pillarBoosts: Partial<Record<ContentPillarKey, number>> = {};
  const pillarSummaries: PillarEngagementSummary[] = rawSummaries
    .map((s) => {
      const boost =
        s.postCount > 0 && maxAvg > 0
          ? Math.round((s.avgEngagementScore / maxAvg) * 22)
          : 0;
      pillarBoosts[s.pillar] = boost;
      return { ...s, learnedWeightBoost: boost };
    })
    .sort((a, b) => b.avgEngagementScore - a.avgEngagementScore);

  // Keyword boosts
  const kwTotals: Record<string, { sum: number; count: number }> = {};
  for (const p of analyzedPosts) {
    const lower = p.headline.toLowerCase();
    for (const kw of TRACKED_TOPIC_KEYWORDS) {
      if (lower.includes(kw)) {
        if (!kwTotals[kw]) kwTotals[kw] = { sum: 0, count: 0 };
        kwTotals[kw].sum += p.engagementScore;
        kwTotals[kw].count += 1;
      }
    }
  }
  const maxKw = Math.max(
    1,
    ...Object.values(kwTotals).map((v) => v.sum / v.count)
  );
  const keywordBoosts: Record<string, number> = {};
  for (const [kw, v] of Object.entries(kwTotals)) {
    keywordBoosts[kw] = Math.round(((v.sum / v.count) / maxKw) * 18);
  }

  const topPillar = pillarSummaries[0];
  const secondPillar = pillarSummaries[1];
  const weeklyInsightSummaryThai =
    analyzedPosts.length > 0 && topPillar
      ? `วิเคราะห์จาก ${analyzedPosts.length} โพสต์จริงล่าสุดของเพจ cmustep & IG: ผู้ติดตามมีส่วนร่วมสูงสุดในหมวด "${topPillar.pillarLabel}" (เฉลี่ย ${topPillar.avgEngagementScore} คะแนน/โพสต์ → AI ปรับเพิ่มน้ำหนักคัดข่าว +${topPillar.learnedWeightBoost} คะแนน)${
          secondPillar && secondPillar.postCount > 0
            ? ` รองลงมาคือ "${secondPillar.pillarLabel}" (เฉลี่ย ${secondPillar.avgEngagementScore} คะแนน → +${secondPillar.learnedWeightBoost} คะแนน)`
            : ""
        } โดยระบบจะอัปเดตฐานคะแนนและปรับน้ำหนักคัดข่าวให้อัตโนมัติทุกสัปดาห์`
      : "พร้อมซิงค์ข้อมูล Engagement จริงจากเพจ cmustep & IG";

  const topPerformingExamples = analyzedPosts.slice(0, 5).map((p) => ({
    headline: p.headline,
    pillar: p.pillar,
    score: p.engagementScore,
  }));

  const weights: ExtendedLearnedEngagementWeights = {
    pillarBoosts,
    keywordBoosts,
    topPerformingExamples,
    analyzedPosts: analyzedPosts.slice(0, 30),
    pillarSummaries,
    weeklyInsightSummaryThai,
    lastSyncedAt: new Date().toISOString(),
  };

  await saveEngagementWeights(weights);
  return { syncedCount: analyzedPosts.length, weights };
}
