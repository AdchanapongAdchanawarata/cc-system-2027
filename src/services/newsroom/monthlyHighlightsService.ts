import {
  MonthlyHighlightStoryItem,
  NewsroomPostRecord,
  NewsroomSettings,
  formatEnglishMonthYearUpper,
  formatThaiFullMonthYear,
  recordClaudeTokenUsage,
} from "./newsroomStore";
import {
  fetchAndVerifyRealPressPhoto,
  scoutTopGlobalStiStory,
} from "./stiNewsScoutService";
import { MonthlyHighlightPhotoCard } from "./artworkRenderService";

export interface PreparedMonthlyHighlightsBundle {
  monthYearEnUpper: string;
  monthYearThai: string;
  items: MonthlyHighlightStoryItem[];
  photoCards: MonthlyHighlightPhotoCard[];
  headlineLines: string[];
  subheadline: string;
  captionText: string;
  engineUsed: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
}

interface CandidateStoryWithPhoto {
  titleEn: string;
  summaryContext: string;
  existingThaiHeadline?: string;
  sourceName: string;
  photoCredit: string;
  sourceUrl: string;
  imageUrl: string;
  photoDataUri: string;
  engagementScore: number;
}

const OPENROUTER_CLAUDE_MODELS = [
  "anthropic/claude-sonnet-5.6",
  "anthropic/claude-sonnet-5.5",
  "anthropic/claude-haiku-5.5",
];

const MANDATORY_MONTHLY_HASHTAGS = [
  "#STeP",
  "#CMUSTeP",
  "#MakeInnovationSimple",
  "#มช",
  "#CMU",
  "#MonthlyHighlights",
];

async function callClaudeForMonthlyRecap(
  systemPrompt: string,
  userPrompt: string,
  settings: NewsroomSettings
): Promise<{
  text: string;
  engineUsed: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number;
}> {
  const orKey = (settings.openRouterApiKey || "").trim();
  if (orKey) {
    const models = settings.claudeModel
      ? [
          settings.claudeModel,
          ...OPENROUTER_CLAUDE_MODELS.filter((m) => m !== settings.claudeModel),
        ]
      : OPENROUTER_CLAUDE_MODELS;

    for (const model of models) {
      try {
        const res = await fetch(
          "https://openrouter.ai/api/v1/chat/completions",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${orKey}`,
              "HTTP-Referer": "https://ccteam.vercel.app",
              "X-Title": "CMU STeP Monthly Highlights",
            },
            body: JSON.stringify({
              model,
              temperature: 0.55,
              max_tokens: 2400,
              messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: userPrompt },
              ],
            }),
            signal: AbortSignal.timeout(28000),
          }
        );
        if (!res.ok) continue;
        const data = await res.json();
        const txt = data?.choices?.[0]?.message?.content || "";
        if (txt.trim()) {
          const pTok = Number(data?.usage?.prompt_tokens || 0);
          const cTok = Number(data?.usage?.completion_tokens || 0);
          const tTok = Number(data?.usage?.total_tokens || pTok + cTok);
          const cost =
            typeof data?.usage?.cost === "number"
              ? data.usage.cost
              : (pTok * 3 + cTok * 15) / 1_000_000;
          return {
            text: txt,
            engineUsed: model,
            promptTokens: pTok,
            completionTokens: cTok,
            totalTokens: tTok,
            costUsd: cost,
          };
        }
      } catch {}
    }
  }

  const geminiKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    "";
  if (!geminiKey) {
    throw new Error("ไม่พบ API Key สำหรับเรียบเรียงสรุปข่าวเด่นประจำเดือน");
  }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig: { temperature: 0.55 },
      }),
      signal: AbortSignal.timeout(22000),
    }
  );
  const data = await res.json();
  const txt =
    data?.candidates?.[0]?.content?.parts
      ?.map((p: any) => p.text || "")
      .join("") || "";
  return {
    text: txt,
    engineUsed: "gemini-2.5-flash (fallback)",
    promptTokens: Number(data?.usageMetadata?.promptTokenCount || 0),
    completionTokens: Number(data?.usageMetadata?.candidatesTokenCount || 0),
    totalTokens: Number(data?.usageMetadata?.totalTokenCount || 0),
    costUsd: 0,
  };
}

/**
 * Selects 3 to 5 top verified stories with real press photos for the target month (YYYY-MM).
 * 1) Prioritizes published & approved stories in that month sorted by real engagement score.
 * 2) Automatically tops up to 5 real stories from verified global STI primary feeds if the month has fewer than 5 queued items.
 */
export async function prepareMonthlyHighlightsBundle(params: {
  targetPublishDate: string; // YYYY-MM-DD (typically last day of month)
  existingPosts: NewsroomPostRecord[];
  settings: NewsroomSettings;
  desiredCount?: number; // 3..5, defaults to 5
}): Promise<PreparedMonthlyHighlightsBundle> {
  const desiredCount = Math.min(5, Math.max(3, params.desiredCount || 5));
  const targetMonthKey = params.targetPublishDate.slice(0, 7); // YYYY-MM
  const monthYearEnUpper = formatEnglishMonthYearUpper(params.targetPublishDate);
  const monthYearThai = formatThaiFullMonthYear(params.targetPublishDate);

  // 1. Gather candidate stories from this month's queue (published > approved_scheduled > draft_pending_approval)
  const statusRank: Record<string, number> = {
    published: 3,
    approved_scheduled: 2,
    draft_pending_approval: 1,
  };

  const monthQueueCandidates = params.existingPosts
    .filter(
      (p) =>
        p.slot !== "monthly_highlights" &&
        (p.status === "published" || p.status === "approved_scheduled") &&
        p.sourceUrl &&
        p.sourceImageUrl &&
        !/news bites|weekly roundup|what's next for/i.test(p.sourceTitle) &&
        p.targetPublishDate.startsWith(targetMonthKey)
    )
    .sort((a, b) => {
      const rDiff = (statusRank[b.status] || 0) - (statusRank[a.status] || 0);
      if (rDiff !== 0) return rDiff;
      const eDiff =
        (b.engagementStats?.totalScore || 0) -
        (a.engagementStats?.totalScore || 0);
      if (eDiff !== 0) return eDiff;
      return b.updatedAt.localeCompare(a.updatedAt);
    });

  const selected: CandidateStoryWithPhoto[] = [];
  const usedUrls = new Set<string>();
  const usedCredits: string[] = [];

  for (const p of monthQueueCandidates) {
    if (selected.length >= desiredCount) break;
    const cleanUrl = p.sourceUrl.split("?")[0].replace(/\/$/, "").toLowerCase();
    if (usedUrls.has(cleanUrl)) continue;

    const photoRes = await fetchAndVerifyRealPressPhoto(p.sourceImageUrl);
    if (!photoRes.ok || !photoRes.buffer || !photoRes.mimeType) continue;

    usedUrls.add(cleanUrl);
    usedCredits.push(p.photoCredit || p.sourceName);
    selected.push({
      titleEn: p.sourceTitle,
      summaryContext: p.sourceSummary || p.captionText.slice(0, 320),
      existingThaiHeadline: p.headlineLines.join(" "),
      sourceName: p.sourceName,
      photoCredit: p.photoCredit || p.sourceName,
      sourceUrl: p.sourceUrl,
      imageUrl: p.sourceImageUrl,
      photoDataUri: `data:${photoRes.mimeType};base64,${photoRes.buffer.toString(
        "base64"
      )}`,
      engagementScore: p.engagementStats?.totalScore || 0,
    });
  }

  // 2. Top up to desiredCount (up to 5) from verified primary global STI feeds so the collage always has 3-5 rich real photos
  const topUpPillars = [
    "global_viral_sti",
    "cosmetic_health_food",
    "agritech_value",
    "global_viral_sti",
  ] as const;

  let attempts = 0;
  while (selected.length < desiredCount && attempts < 5) {
    const pillar = topUpPillars[attempts % topUpPillars.length];
    attempts++;
    try {
      const scouted = await scoutTopGlobalStiStory({
        existingPosts: [],
        slot: pillar === "global_viral_sti" ? "morning" : "evening",
        pillar,
        excludeUrls: Array.from(usedUrls),
        excludeSourceCredits: usedCredits,
      });
      const cleanUrl = scouted.sourceUrl
        .split("?")[0]
        .replace(/\/$/, "")
        .toLowerCase();
      if (usedUrls.has(cleanUrl)) continue;

      usedUrls.add(cleanUrl);
      usedCredits.push(scouted.photoCredit);
      selected.push({
        titleEn: scouted.title,
        summaryContext: `${scouted.summary}\n${scouted.fullBodyExcerpt.slice(
          0,
          500
        )}`,
        sourceName: scouted.sourceName,
        photoCredit: scouted.photoCredit,
        sourceUrl: scouted.sourceUrl,
        imageUrl: scouted.imageUrl,
        photoDataUri: `data:${
          scouted.imageMimeType
        };base64,${scouted.imageBuffer.toString("base64")}`,
        engagementScore: 0,
      });
    } catch {
      break;
    }
  }

  if (selected.length < 3) {
    throw new Error(
      `รวบรวมภาพจริงสำหรับ Monthly Highlights ได้ไม่ครบ 3 ข่าว (พบ ${selected.length} ข่าว)`
    );
  }

  // 3. Compose punchy Thai sticker badges for each photo + warm spoken-Thai Monthly Highlights roundup caption via Claude
  const sysPrompt = `คุณคือนักเล่าเรื่องมืออาชีพที่เป็นคนไทยแท้ๆ ของเพจ "อุทยานวิทยาศาสตร์และเทคโนโลยี มหาวิทยาลัยเชียงใหม่ (CMU STeP)"
หน้าที่ของคุณคือเขียนโพสต์พิเศษ "MONTHLY HIGHLIGHTS (${monthYearEnUpper})" สรุปข่าวเด่นวิทย์ เทคโนโลยี และนวัตกรรมประจำเดือน ${monthYearThai} สำหรับโพสต์เที่ยงวันของวันสิ้นเดือน

กฎเหล็กด้านภาษา:
1. ใช้ภาษาพูดคนไทยที่สุภาพ กระชับ คม อ่านสนุกและเข้าใจง่ายทันที (สไตล์ The Standard / ลงทุนแมน) ห้ามใช้สำนวนแปลแข็งๆ ห้ามใช้คำว่า "ปิดโปรตีน" หรือศัพท์เทคนิคเข้าใจยาก
2. สำหรับป้ายสติกเกอร์บนภาพคอลลาจ (<BADGE_1> ถึง <BADGE_${selected.length}>):
   - ต้องเป็น "คำนามหรือวลีใจความสมบูรณ์ในตัวเอง" ความยาวสั้นกระชับ 14-22 ตัวอักษร อ่านป้ายเดียวรู้เรื่องทันทีว่าคือข่าวอะไร (เช่น "เปลี่ยนขยะพลาสติกเป็นอาหาร", "ปลุกเม็ดเลือดขาวสู้มะเร็ง", "แบตซ่อมตัวเองอัตโนมัติ") ห้ามตัดคำห้วนๆ หรือขึ้นต้นลอยๆ อย่าง "ให้อึดขึ้น" หรือ "อาจได้ไปต่อ" เด็ดขาด
3. สำหรับเนื้อหาโพสต์ (<CAPTION>):
   - ย่อหน้าเปิด 1-2 บรรทัดสั้นคม ชวนทบทวนไฮไลต์นวัตกรรมเด่นประจำเดือน ${monthYearThai} แบบอบอุ่นเป็นกันเอง
   - ถัดมาสรุปข่าวเด่นทั้ง ${selected.length} เรื่อง (ใช้เลข 1. ถึง ${selected.length}. นำหน้าแต่ละข่าว เว้นบรรทัดให้อ่านสบายตา ข่าวละ 2 บรรทัดสั้นๆ เล่าใจความสำคัญให้คนทั่วไปอ่านปราดเดียวเก็ตทันที)
   - ย่อหน้าปิดท้าย 1-2 บรรทัด ชวนลูกเพจคุยว่าใน ${selected.length} ข่าวเด่นของเดือนนี้ ประทับใจหรืออยากเห็นเรื่องไหนเกิดขึ้นใกล้ตัวเรามากที่สุด
   - ไม่ต้องใส่เครดิตภาพและแฮชแท็กใน <CAPTION> (ระบบจะต่อท้ายให้อัตโนมัติ)

ส่งคำตอบตามแท็กนี้เท่านั้น:
${selected.map((_, i) => `<BADGE_${i + 1}>...</BADGE_${i + 1}>`).join("\n")}
<CAPTION>
...
</CAPTION>
<HASHTAGS>#แท็ก1 #แท็ก2</HASHTAGS>`;

  const storiesBlock = selected
    .map(
      (s, idx) =>
        `ข่าวที่ ${idx + 1}:
- แหล่งที่มา: ${s.photoCredit} (${s.sourceName})
- หัวข้อต้นฉบับ: ${s.titleEn}
${s.existingThaiHeadline ? `- พาดหัวไทยที่เคยลง: ${s.existingThaiHeadline}\n` : ""}- สาระสำคัญ: ${s.summaryContext}`
    )
    .join("\n\n");

  const llmRes = await callClaudeForMonthlyRecap(
    sysPrompt,
    `รายชื่อข่าวเด่นประจำเดือน ${monthYearThai} (${monthYearEnUpper}) ทั้ง ${selected.length} ข่าว:\n\n${storiesBlock}`,
    params.settings
  );

  await recordClaudeTokenUsage({
    promptTokens: llmRes.promptTokens,
    completionTokens: llmRes.completionTokens,
    totalTokens: llmRes.totalTokens,
    costUsd: llmRes.costUsd,
  });

  const extractTag = (tag: string) => {
    const m = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i").exec(
      llmRes.text
    );
    return (m?.[1] || "").trim();
  };

  const items: MonthlyHighlightStoryItem[] = [];
  const photoCards: MonthlyHighlightPhotoCard[] = [];

  selected.forEach((s, idx) => {
    const rawBadge =
      extractTag(`BADGE_${idx + 1}`) ||
      s.existingThaiHeadline?.slice(0, 22) ||
      s.titleEn.slice(0, 24);
    const cleanBadge = rawBadge.replace(/^#\d+\s*/, "").slice(0, 26);

    items.push({
      titleEn: s.titleEn,
      badgeTagThai: cleanBadge,
      summaryLineThai: cleanBadge,
      sourceName: s.sourceName,
      photoCredit: s.photoCredit,
      sourceUrl: s.sourceUrl,
      imageUrl: s.imageUrl,
    });

    photoCards.push({
      photoDataUri: s.photoDataUri,
      badgeTagThai: cleanBadge,
      sourceLabel: s.photoCredit,
    });
  });

  const captionBody = extractTag("CAPTION")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const extraTags = extractTag("HASHTAGS")
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => (t.startsWith("#") ? t : `#${t}`))
    .filter(
      (t) =>
        !MANDATORY_MONTHLY_HASHTAGS.some(
          (m) => m.toLowerCase() === t.toLowerCase()
        )
    )
    .slice(0, 2);

  const uniqueCredits = Array.from(
    new Set(selected.map((s) => s.photoCredit).filter(Boolean))
  ).join(", ");
  const creditLine = `ภาพและข้อมูลต้นฉบับ: ${uniqueCredits}`;
  const hashtagLine = [...MANDATORY_MONTHLY_HASHTAGS, ...extraTags].join(" ");

  const captionText = `${captionBody}\n\n${creditLine}\n${hashtagLine}`;

  return {
    monthYearEnUpper,
    monthYearThai,
    items,
    photoCards,
    headlineLines: ["MONTHLY", "HIGHLIGHTS", monthYearEnUpper],
    subheadline: `สรุป ${selected.length} ข่าวเด่นนวัตกรรมประจำเดือน ${monthYearThai}`,
    captionText,
    engineUsed: llmRes.engineUsed,
    promptTokens: llmRes.promptTokens,
    completionTokens: llmRes.completionTokens,
    totalTokens: llmRes.totalTokens,
    estimatedCostUsd: Number(llmRes.costUsd.toFixed(6)),
  };
}
