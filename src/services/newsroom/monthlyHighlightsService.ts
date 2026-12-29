import {
  MonthlyHighlightStoryItem,
  NewsroomPostRecord,
  NewsroomSettings,
  formatEnglishMonthYearUpper,
  formatThaiFullMonthYear,
  formatThaiShortDateFromIso,
  recordClaudeTokenUsage,
} from "./newsroomStore";
import { fetchAndVerifyRealPressPhoto } from "./stiNewsScoutService";
import { MonthlyHighlightPhotoCard } from "./artworkRenderService";

const META_GRAPH_VERSION = "v21.0";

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

interface RawCmuStepOrgPost {
  fbPostId: string;
  createdDateIso: string; // YYYY-MM-DD
  thaiShortDate: string; // e.g. "14 ธ.ค."
  message: string;
  permalinkUrl: string;
  candidatePhotoUrls: string[];
  albumPhotoCount: number;
  likes: number;
  comments: number;
  shares: number;
  engagementScore: number;
  orgMilestoneScore: number;
}

const OPENROUTER_CLAUDE_MODELS = [
  "anthropic/claude-opus-5.6",
  "anthropic/claude-sonnet-5.6",
  "anthropic/claude-opus-5.5",
  "anthropic/claude-sonnet-5.5",
];

const MANDATORY_MONTHLY_HASHTAGS = [
  "#STeP",
  "#CMUSTeP",
  "#MakeInnovationSimple",
  "#มช",
  "#CMU",
  "#MonthlyHighlights",
];

// Hard-exclude non-milestone posts: external news, open-application flyers, free-course ads, holiday cards, gift catalogs, warnings
const NON_HIGHLIGHT_POST_PATTERNS = [
  /ภาพและข้อมูลต้นฉบับ\s*:/i,
  /#MonthlyHighlights/i,
  /เปิดรับสมัคร/,
  /รับสมัครแล้ว/,
  /สมัครได้ตั้งแต่วันนี้/,
  /ขยายเวลารับสมัคร/,
  /โค้งสุดท้าย/,
  /เริ่มเรียนได้แล้ววันนี้/,
  /พัฒนาทักษะ.*เรียนฟรี/,
  /ฟรี!\s*FREE!/i,
  /จดคุ้มครองทรัพย์สินทางปัญญา.*ฟรี/,
  /งานนี้ห้ามพลาด/,
  /#Batch\d/i,
  /Merry Christmas/i,
  /สวัสดีปีใหม่/,
  /New Year Gift Set/i,
  /NSP Inno Store/i,
  /ชวนเที่ยวงาน/,
  /ชวนมาร่วมสนุก/,
  /ขอแจ้งเตือนกรณีการแอบอ้าง/,
];

/**
 * Scores a Facebook post from `facebook.com/cmustep` specifically on whether it represents
 * a genuine CMU STeP Organizational Milestone (awards, new buildings/infrastructure, executive partnerships/MOUs, flagship events).
 * Returns < 0 if the post is a flyer, ad, holiday greeting, or external news share.
 */
function scoreCmuStepOrganizationalMilestone(params: {
  message: string;
  albumPhotoCount: number;
  engagementScore: number;
}): number {
  const msg = params.message.trim();
  if (msg.length < 40) return -999;

  for (const pat of NON_HIGHLIGHT_POST_PATTERNS) {
    if (pat.test(msg)) return -999;
  }

  // Must mention STeP or อุทยานวิทย์ / อุทยานวิทยาศาสตร์
  if (!/\bstep\b|อุทยานวิทย/i.test(msg)) {
    return -500;
  }

  let score = 20;

  // Multi-photo event album (real DSLR photos from an actual STeP ceremony/meeting/event)
  if (params.albumPhotoCount >= 4) score += 35;
  else if (params.albumPhotoCount >= 2) score += 20;

  // Official STeP PR release formatting marker (-------)
  if (/------/.test(msg)) score += 20;

  // Tier 1: Organizational Awards & Recognition
  if (/คว้ารางวัล|ได้รับรางวัล|รางวัล|award|เชิดชูเกียรติ/i.test(msg)) {
    score += 75;
  }

  // Tier 1: New Buildings, Groundbreaking, Facility & Service Expansion
  if (
    /วางศิลาฤกษ์|อาคาร|โครงสร้างพื้นฐาน|เปิดศูนย์|เปิดสำนักงาน|สร้างตึก|ขยายการบริการ|พิธีเปิด/.test(
      msg
    )
  ) {
    score += 70;
  }

  // Tier 2: Executive Strategic Collaborations, MOUs, High-Level Industry/Global Partnerships
  if (
    /ผนึกกำลัง|ลงนาม|mou|ความร่วมมือ|หารือแนวทางความร่วมมือ|หารือความก้าวหน้า|ร่วมขับเคลื่อน|ร่วมแสดงความยินดี/i.test(
      msg
    )
  ) {
    score += 55;
  }

  // Tier 2: Flagship Conferences, Regional Missions & Large Training Events organized by STeP
  if (/จัดอบรม|จัดงาน|ลงพื้นที่|ปลุกเมือง|ผลักดันงานวิจัย|symposium|forum/i.test(msg)) {
    score += 45;
  }

  // Tier 3: Hosting University / Institutional Delegations
  if (/ต้อนรับคณะ|ต้อนรับผู้บริหาร|ต้อนรับ/.test(msg)) {
    score += 25;
  }

  // Add gentle tie-breaker from real audience engagement
  score += Math.min(35, Math.round(params.engagementScore * 0.35));
  return score;
}

/**
 * Safely returns a 100% complete Thai/English phrase without EVER cutting mid-word!
 */
export function buildWholeWordSubCaption(
  rawSub: string,
  fallbackFullSummary: string
): string {
  const cleanSub = String(rawSub || "")
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleanSub.length >= 6) {
    return cleanSub;
  }

  const cleanFallback = String(fallbackFullSummary || "")
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleanFallback) return "";

  // Split ONLY along whitespace boundaries so no Thai or English word is ever sliced in half!
  const tokens = cleanFallback.split(" ").filter(Boolean);
  let acc = "";
  for (const token of tokens) {
    const candidate = acc ? `${acc} ${token}` : token;
    if (acc.length >= 20 && candidate.length > 56) {
      break;
    }
    acc = candidate;
    if (acc.length >= 34) break;
  }
  return acc || tokens[0] || "";
}

function formatDayMonthThaiOnly(yyyyMmDd: string): string {
  const full = formatThaiShortDateFromIso(yyyyMmDd); // e.g. "14 ธ.ค. 2569"
  return full.replace(/\s+\d{4}$/, "").trim(); // "14 ธ.ค."
}

/**
 * Fetches 100% REAL CMU STeP Organizational Posts directly from `facebook.com/cmustep`
 * for the target month (YYYY-MM). Never touches external news sites!
 */
async function fetchCmuStepMonthOrganizationalPosts(params: {
  targetMonthKey: string; // YYYY-MM
  settings: NewsroomSettings;
  aiGeneratedFbPostIds: Set<string>;
}): Promise<RawCmuStepOrgPost[]> {
  const pageId = (params.settings.metaPageId || "").trim();
  const token = (params.settings.metaPageAccessToken || "").trim();
  if (!pageId || !token) {
    throw new Error(
      "ยังไม่ได้เชื่อมต่อ Meta Page Access Token ของเพจ cmustep สำหรับดึงข่าวองค์กรประจำเดือน"
    );
  }

  const [yyyyStr, mmStr] = params.targetMonthKey.split("-");
  const yyyy = Number(yyyyStr);
  const mm = Number(mmStr);
  const nextYear = mm === 12 ? yyyy + 1 : yyyy;
  const nextMonth = mm === 12 ? 1 : mm + 1;

  const sinceUnix = Math.floor(
    new Date(`${yyyy}-${String(mm).padStart(2, "0")}-01T00:00:00+07:00`).getTime() /
      1000
  );
  const untilUnix = Math.floor(
    new Date(
      `${nextYear}-${String(nextMonth).padStart(2, "0")}-01T00:00:00+07:00`
    ).getTime() / 1000
  );

  let nextUrl: string | null =
    `https://graph.facebook.com/${META_GRAPH_VERSION}/${pageId}/posts` +
    `?fields=id,message,created_time,permalink_url,full_picture,attachments{type,media_type,media{image{height,width,src}},subattachments{type,media{image{height,width,src}}}},reactions.summary(total_count),comments.summary(true),shares` +
    `&since=${sinceUnix}&until=${untilUnix}&limit=60&access_token=${encodeURIComponent(
      token
    )}`;

  const rawItems: any[] = [];
  let pagesFetched = 0;
  while (nextUrl && pagesFetched < 3) {
    pagesFetched++;
    const res: Response = await fetch(nextUrl, {
      signal: AbortSignal.timeout(15000),
    });
    const data: any = await res.json();
    if (data?.error) {
      throw new Error(`ดึงโพสต์เพจ cmustep ไม่สำเร็จ: ${data.error.message}`);
    }
    if (Array.isArray(data?.data)) {
      rawItems.push(...data.data);
    }
    nextUrl = data?.paging?.next || null;
  }

  const candidates: RawCmuStepOrgPost[] = [];

  for (const item of rawItems) {
    const fbPostId = String(item.id || "");
    if (!fbPostId || params.aiGeneratedFbPostIds.has(fbPostId)) continue;

    const message = String(item.message || "").trim();
    if (!message) continue;

    // Collect high-res real photos from album subattachments first, then main media, then full_picture
    const photoUrls: string[] = [];
    const att = item?.attachments?.data?.[0];
    const subList: any[] = att?.subattachments?.data || [];
    for (const sub of subList) {
      const src = sub?.media?.image?.src;
      if (src && /^https?:\/\//i.test(src)) photoUrls.push(String(src));
    }
    if (att?.media?.image?.src) {
      photoUrls.push(String(att.media.image.src));
    }
    if (item.full_picture && /^https?:\/\//i.test(item.full_picture)) {
      photoUrls.push(String(item.full_picture));
    }

    const uniquePhotoUrls = Array.from(new Set(photoUrls));
    if (uniquePhotoUrls.length === 0) continue;

    const likes = Number(item?.reactions?.summary?.total_count || 0);
    const comments = Number(item?.comments?.summary?.total_count || 0);
    const shares = Number(item?.shares?.count || 0);
    const engagementScore = likes * 1 + comments * 4 + shares * 6;

    const orgMilestoneScore = scoreCmuStepOrganizationalMilestone({
      message,
      albumPhotoCount: subList.length || uniquePhotoUrls.length,
      engagementScore,
    });
    if (orgMilestoneScore < 0) continue;

    // Convert created_time to Bangkok YYYY-MM-DD
    const createdTs = Date.parse(item.created_time || "");
    const bkkDate = !Number.isNaN(createdTs)
      ? new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Bangkok",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date(createdTs))
      : `${params.targetMonthKey}-01`;

    candidates.push({
      fbPostId,
      createdDateIso: bkkDate,
      thaiShortDate: formatDayMonthThaiOnly(bkkDate),
      message,
      permalinkUrl:
        item.permalink_url || `https://www.facebook.com/${fbPostId}`,
      candidatePhotoUrls: uniquePhotoUrls,
      albumPhotoCount: subList.length || 1,
      likes,
      comments,
      shares,
      engagementScore,
      orgMilestoneScore,
    });
  }

  return candidates.sort((a, b) => b.orgMilestoneScore - a.orgMilestoneScore);
}

async function callClaudeForOrgHighlights(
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
              "X-Title": "CMU STeP Organizational Monthly Highlights",
            },
            body: JSON.stringify({
              model,
              temperature: 0.5,
              max_tokens: 3800,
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
    throw new Error("ไม่พบ API Key สำหรับเรียบเรียงสรุปข่าวเด่นองค์กร");
  }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig: { temperature: 0.5 },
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
 * Curates 3 to 5 100% REAL CMU STeP Organizational Milestones of the target month
 * directly from `facebook.com/cmustep` (awards, new buildings/infrastructure, executive collaborations, flagship events).
 * Zero external media stories are ever mixed in!
 */
export async function prepareMonthlyHighlightsBundle(params: {
  targetPublishDate: string; // YYYY-MM-DD (last day of month)
  existingPosts: NewsroomPostRecord[];
  settings: NewsroomSettings;
  desiredCount?: number; // 3..5, default 5
}): Promise<PreparedMonthlyHighlightsBundle> {
  const desiredCount = Math.min(5, Math.max(3, params.desiredCount || 5));
  const targetMonthKey = params.targetPublishDate.slice(0, 7); // YYYY-MM
  const monthYearEnUpper = formatEnglishMonthYearUpper(params.targetPublishDate);
  const monthYearThai = formatThaiFullMonthYear(params.targetPublishDate);

  const aiGeneratedFbPostIds = new Set<string>(
    params.existingPosts
      .map((p) => p.fbPostId || "")
      .filter((id) => id.length > 0)
  );

  // 1. Fetch real CMU STeP organizational posts published on facebook.com/cmustep during targetMonthKey
  const orgCandidates = await fetchCmuStepMonthOrganizationalPosts({
    targetMonthKey,
    settings: params.settings,
    aiGeneratedFbPostIds,
  });

  if (orgCandidates.length < 3) {
    throw new Error(
      `พบข่าวความเคลื่อนไหวองค์กรบนเพจ cmustep ในเดือน ${monthYearThai} เพียง ${orgCandidates.length} ข่าว (ต้องมีอย่างน้อย 3 ข่าวเพื่อทำ Monthly Highlights)`
    );
  }

  const pool = orgCandidates.slice(0, 12);
  const pickTarget = Math.min(desiredCount, pool.length);

  // 2. Ask Claude Chief Editor to pick the most strategic & diverse 3-5 organizational highlights from the pool
  //    AND compose crisp sticker badges + warm proud STeP organizational recap caption!
  const sysPrompt = `คุณคือบรรณาธิการบริหารฝ่ายสื่อสารองค์กรของ "อุทยานวิทยาศาสตร์และเทคโนโลยี มหาวิทยาลัยเชียงใหม่ (CMU STeP)"
หน้าที่ของคุณคือคัดเลือกและสรุป "MONTHLY HIGHLIGHTS (${monthYearEnUpper})" จากข่าวภารกิจจริงขององค์กร STeP เท่านั้น สำหรับโพสต์เวลา 12:00 น. ของวันสิ้นเดือน

เกณฑ์การคัดเลือกข่าวเด่นขององค์กร (${pickTarget} ข่าวจากรายการข่าวจริงของเพจ STeP ด้านล่าง):
1. ให้ความสำคัญสูงสุดกับ:
   - องค์กรได้รับรางวัลหรือความสำเร็จที่น่าภาคภูมิใจ
   - การพัฒนาโครงสร้างพื้นฐาน อาคารใหม่ การวางศิลาฤกษ์ หรือการขยายพื้นที่บริการ
   - ผู้บริหารสร้างความร่วมมือระดับยุทธศาสตร์กับองค์กรเอกชนชั้นนำ (เช่น การบินไทย, มิตรผล ฯลฯ) หน่วยงานระดับประเทศ หรือมหาวิทยาลัยต่างประเทศ
   - การจัดงานใหญ่ของ STeP หรือภารกิจลงพื้นที่ขับเคลื่อนเศรษฐกิจและนวัตกรรมภาคเหนือ (เช่น งาน Cyber Security for All, การลงพื้นที่พัฒนาภูมิภาค ฯลฯ)
2. เลือกให้หลากหลายมุม ไม่เลือกข่าวต้อนรับคณะศึกษาดูงานซ้ำๆ กันหลายข่าวหากมีข่าวความร่วมมือเชิงลึกหรืองานใหญ่ขององค์กรอยู่ด้วย
3. มาตรฐานภาษา:
   - ใช้ภาษาคนไทยที่สุภาพ อบอุ่น กระชับ อ่านง่าย เป็นธรรมชาติ และสะท้อนความภาคภูมิใจของทีม STeP มช.
   - คำพาดหัวเด่นใต้กรอบโพลารอยด์ (<BADGE_1> ถึง <BADGE_${pickTarget}>): เขียนเป็นคำสั้นคม แบ่ง 2 บรรทัดด้วยเครื่องหมาย "|" โดยแต่ละบรรทัดยาว 6-10 ตัวอักษร (เช่น "จับมือไทยเบฟ | ปั้นเศรษฐกิจ", "ผนึกการบินไทย | ต่อยอดอาหาร", "รู้ทันไซเบอร์ | รับมือยุค AI", "ลุยลำปาง | พลังงานใหม่", "เชื่อมวิจัย | มหาลัยโลก")
   - คำโปรยสั้นขยายความใต้พาดหัว (<SUB_1> ถึง <SUB_${pickTarget}>): ต้องเป็นวลีหรือประโยคสั้นที่ "จบความสมบูรณ์ในตัวเอง 100% ห้ามตัดคำค้างเด็ดขาด" ความยาวกระชับประมาณ 22-38 ตัวอักษร (เช่น "ลงนามความร่วมมือพัฒนาเศรษฐกิจฐานราก", "ต่อยอดนวัตกรรมอาหารสู่เที่ยวบินพาณิชย์", "เสริมทักษะรู้เท่าทันภัยไซเบอร์ยุค AI")
   - ป้ายหมวดหมู่สั้นมุมภาพ (<CHIP_1> ถึง <CHIP_${pickTarget}>): บอกประเภทภารกิจสั้นๆ 8-14 ตัวอักษร (เช่น "ความร่วมมือองค์กร", "รางวัลองค์กร", "โครงสร้างพื้นฐาน", "ภารกิจภูมิภาค", "งานบริการวิชาการ")
   - แคปชันโพสต์:
     * <INTRO>: ย่อหน้าเปิด 1-2 บรรทัดสั้นคม ชวนย้อนดูไฮไลต์ภารกิจและความก้าวหน้าสำคัญของ CMU STeP ตลอดเดือน${monthYearThai}
     * <SUMMARY_1> ถึง <SUMMARY_${pickTarget}>: สรุปใจความสำคัญของแต่ละข่าวที่เลือก (ข้อละ 2 บรรทัดสั้นๆ กระชับ ไม่ต้องใส่เลขข้อข้างหน้า และไม่ต้องใส่ลิงก์เองเพราะระบบจะวางลิงก์ข่าวเต็มต่อท้ายแต่ละข้อให้อัตโนมัติ)
     * <OUTRO>: ย่อหน้าปิดท้าย 1-2 บรรทัด ขอบคุณทุกพันธมิตรและผู้ประกอบการที่ร่วมเดินทางกับ STeP พร้อมชวนติดตามก้าวต่อไปในเดือนหน้า

ส่งคำตอบตามแท็กนี้เท่านั้น (ระบุหมายเลขข่าวจากรายการต้นฉบับใน <PICK_IDS> คั่นด้วยคอมมา เช่น 1,3,4,6,8):
<PICK_IDS>...</PICK_IDS>
${Array.from(
  { length: pickTarget },
  (_, i) =>
    `<BADGE_${i + 1}>...</BADGE_${i + 1}>\n<CHIP_${i + 1}>...</CHIP_${
      i + 1
    }>\n<SUB_${i + 1}>...</SUB_${i + 1}>\n<SUMMARY_${i + 1}>...</SUMMARY_${
      i + 1
    }>`
).join("\n")}
<INTRO>...</INTRO>
<OUTRO>...</OUTRO>
<HASHTAGS>#แท็ก1 #แท็ก2</HASHTAGS>`;

  const poolBlock = pool
    .map(
      (c, idx) =>
        `[รหัสข่าว ${idx + 1}] (วันที่โพสต์: ${c.thaiShortDate} • ยอดมีส่วนร่วม: ${
          c.engagementScore
        } • จำนวนภาพถ่ายในอัลบั้ม: ${c.albumPhotoCount} ภาพ)
เนื้อหาโพสต์จริงบนเพจ STeP:
${c.message.slice(0, 520)}`
    )
    .join("\n\n---\n\n");

  const llmRes = await callClaudeForOrgHighlights(
    sysPrompt,
    `รายการข่าวจริงขององค์กรบนเพจ CMU STeP ประจำเดือน${monthYearThai} (${pool.length} ข่าว):\n\n${poolBlock}`,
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

  const pickedIndices = extractTag("PICK_IDS")
    .split(/[\s,]+/)
    .map((s) => Number(s.replace(/\D/g, "")) - 1)
    .filter((idx) => !Number.isNaN(idx) && idx >= 0 && idx < pool.length);

  // Deduplicate picked indices and fill from top-scored pool if Claude returned fewer
  const finalIndices: number[] = [];
  for (const idx of pickedIndices) {
    if (!finalIndices.includes(idx) && finalIndices.length < pickTarget) {
      finalIndices.push(idx);
    }
  }
  for (let idx = 0; idx < pool.length && finalIndices.length < pickTarget; idx++) {
    if (!finalIndices.includes(idx)) finalIndices.push(idx);
  }

  // 3. Download & verify real DSLR event photograph for each selected STeP organizational milestone
  const items: MonthlyHighlightStoryItem[] = [];
  const photoCards: MonthlyHighlightPhotoCard[] = [];

  for (let slotIdx = 0; slotIdx < finalIndices.length; slotIdx++) {
    const cand = pool[finalIndices[slotIdx]];
    let verifiedDataUri: string | null = null;
    let verifiedImgUrl = cand.candidatePhotoUrls[0];

    for (const imgUrl of cand.candidatePhotoUrls.slice(0, 4)) {
      const check = await fetchAndVerifyRealPressPhoto(imgUrl);
      if (check.ok && check.buffer && check.mimeType) {
        verifiedDataUri = `data:${check.mimeType};base64,${check.buffer.toString(
          "base64"
        )}`;
        verifiedImgUrl = imgUrl;
        break;
      }
    }

    if (!verifiedDataUri) continue;

    const firstLineFallback =
      buildWholeWordSubCaption("", cand.message.split(/\r?\n/)[0]) ||
      "ภารกิจเด่น CMU STeP";

    const badgeTag = (extractTag(`BADGE_${slotIdx + 1}`) || firstLineFallback)
      .replace(/^#\d+\s*/, "")
      .trim();

    const chipCategory = (
      extractTag(`CHIP_${slotIdx + 1}`) || "ภารกิจองค์กร"
    ).trim();

    const chipLabel = `${cand.thaiShortDate} • ${chipCategory}`;
    const rawSummary = (
      extractTag(`SUMMARY_${slotIdx + 1}`) ||
      cand.message.split(/\r?\n/).filter(Boolean).slice(0, 2).join(" ")
    )
      .replace(/^\d+[.)]\s*/, "")
      .replace(/^[\p{Extended_Pictographic}\uFE0F\u200D]+\s*/gu, "")
      .replace(/\s*-{4,}[\s\S]*$/g, "")
      .replace(/https?:\/\/\S+/gi, "")
      .trim();
    const subCaptionThai = buildWholeWordSubCaption(
      extractTag(`SUB_${slotIdx + 1}`),
      rawSummary
    );

    items.push({
      titleEn: cand.message.split(/\r?\n/)[0].slice(0, 110),
      badgeTagThai: badgeTag,
      subCaptionThai,
      summaryLineThai: rawSummary,
      sourceName: "CMU STeP Official",
      photoCredit: chipLabel,
      sourceUrl: cand.permalinkUrl,
      imageUrl: verifiedImgUrl,
    });

    photoCards.push({
      photoDataUri: verifiedDataUri,
      badgeTagThai: badgeTag,
      sourceLabel: chipLabel,
      subCaptionThai,
    });
  }

  if (photoCards.length < 3) {
    throw new Error(
      `โหลดภาพถ่ายกิจกรรมจริงจากเพจ cmustep ได้ไม่ครบ 3 ข่าว (โหลดสำเร็จ ${photoCards.length} ภาพ)`
    );
  }

  const introText =
    extractTag("INTRO") ||
    `✨ MONTHLY HIGHLIGHTS | ${monthYearThai}\nชวนย้อนดูภารกิจและก้าวสำคัญของ CMU STeP ตลอดเดือนที่ผ่านมาครับ`;
  const outroText =
    extractTag("OUTRO") ||
    `ขอบคุณทุกพันธมิตรและผู้ประกอบการที่ร่วมขับเคลื่อนนวัตกรรมไปกับ STeP แล้วมาติดตามก้าวต่อไปของพวกเราในเดือนหน้านะครับ`;

  // ZERO URLs inside caption so Facebook never throttles reach and IG stays clean
  const numberedItems = items
    .map((it, idx) => `${idx + 1}. ${it.summaryLineThai}`)
    .join("\n\n");

  const creditLine =
    "ที่มา: เพจอุทยานวิทยาศาสตร์และเทคโนโลยี มหาวิทยาลัยเชียงใหม่ (CMU STeP)";

  const captionBody = `${introText}\n\n${numberedItems}\n\n${outroText}\n\n${creditLine}`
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

  const hashtagLine = [...MANDATORY_MONTHLY_HASHTAGS, ...extraTags].join(" ");
  const captionText = `${captionBody}\n\n${hashtagLine}`;

  return {
    monthYearEnUpper,
    monthYearThai,
    items,
    photoCards,
    headlineLines: ["MONTHLY", "Highlights", monthYearEnUpper],
    subheadline: `ประมวล ${photoCards.length} ภารกิจและความสำเร็จเด่นของ CMU STeP ประจำเดือน${monthYearThai}`,
    captionText,
    engineUsed: llmRes.engineUsed,
    promptTokens: llmRes.promptTokens,
    completionTokens: llmRes.completionTokens,
    totalTokens: llmRes.totalTokens,
    estimatedCostUsd: Number(llmRes.costUsd.toFixed(6)),
  };
}
