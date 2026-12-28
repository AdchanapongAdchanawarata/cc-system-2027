import {
  ContentPillarKey,
  NewsroomSettings,
  NewsroomSlot,
  loadClaudeTokenLedger,
  recordClaudeTokenUsage,
} from "./newsroomStore";
import { ScoutedStiArticle } from "./stiNewsScoutService";

export interface EditorialDraftOutput {
  headlineLines: string[];
  subheadline: string;
  captionText: string;
  engineUsed: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
}

export interface OpenRouterBudgetStatus {
  connected: boolean;
  limitUsd: number;
  spendUsd: number;
  remainingUsd: number;
  resetsAt?: string;
  monthlyTokensUsed: number;
  monthlyPromptTokens: number;
  monthlyCompletionTokens: number;
  generationsCount: number;
  modelActive: string;
  error?: string;
}

const OPENROUTER_CLAUDE_MODELS = [
  "anthropic/claude-sonnet-5.6",
  "anthropic/claude-sonnet-5.5",
  "anthropic/claude-haiku-5.5",
];

const GEMINI_FALLBACK_MODELS = [
  "gemini-3-flash-preview",
  "gemini-2.5-flash",
  "gemini-flash-lite-latest",
];

const MANDATORY_STEP_HASHTAGS = [
  "#STeP",
  "#CMUSTeP",
  "#MakeInnovationSimple",
  "#มช",
  "#CMU",
];

const AI_CLICHE_BLACKLIST = [
  "ปฏิเสธไม่ได้ว่า",
  "ปฏิเสธไม่ได้เลยว่า",
  "ในยุคปัจจุบันที่",
  "ในโลกที่หมุนไปอย่างรวดเร็ว",
  "นับเป็นก้าวกระโดดครั้งสำคัญ",
  "ก้าวกระโดดครั้งยิ่งใหญ่",
  "พลิกโฉมวงการไปตลอดกาล",
  "ในยุคดิจิทัลที่",
  "สำนักงานนวัตกรรมแห่งชาติ",
];

export async function fetchOpenRouterBudgetStatus(
  settings: NewsroomSettings
): Promise<OpenRouterBudgetStatus> {
  const tokenLedger = await loadClaudeTokenLedger();
  const orKey = (settings.openRouterApiKey || "").trim();
  const modelActive = settings.claudeModel || OPENROUTER_CLAUDE_MODELS[0];

  if (!orKey) {
    return {
      connected: false,
      limitUsd: 5,
      spendUsd: tokenLedger.totalEstimatedCostUsd,
      remainingUsd: Math.max(0, 5 - tokenLedger.totalEstimatedCostUsd),
      monthlyTokensUsed: tokenLedger.totalTokens,
      monthlyPromptTokens: tokenLedger.totalPromptTokens,
      monthlyCompletionTokens: tokenLedger.totalCompletionTokens,
      generationsCount: tokenLedger.generationsCount,
      modelActive: "gemini-3-flash-preview (Fallback)",
      error: "ยังไม่ได้ระบุ OpenRouter Claude API Key",
    };
  }

  try {
    const res = await fetch("https://openrouter.ai/api/v1/auth/key", {
      headers: { Authorization: `Bearer ${orKey}` },
      signal: AbortSignal.timeout(8000),
    });
    const json = await res.json();
    const d = json?.data || {};
    const eb = d.effective_budget || {};
    const limitUsd = Number(eb.limit_usd ?? d.limit ?? 5);
    const spendUsd = Number(eb.spend_usd ?? d.usage_monthly ?? d.usage ?? 0);
    const remainingUsd = Number(
      eb.remaining_usd ?? d.limit_remaining ?? Math.max(0, limitUsd - spendUsd)
    );

    return {
      connected: Boolean(res.ok && d),
      limitUsd,
      spendUsd,
      remainingUsd,
      resetsAt: eb.resets_at || undefined,
      monthlyTokensUsed: tokenLedger.totalTokens,
      monthlyPromptTokens: tokenLedger.totalPromptTokens,
      monthlyCompletionTokens: tokenLedger.totalCompletionTokens,
      generationsCount: tokenLedger.generationsCount,
      modelActive,
    };
  } catch (err: any) {
    return {
      connected: false,
      limitUsd: 5,
      spendUsd: tokenLedger.totalEstimatedCostUsd,
      remainingUsd: Math.max(0, 5 - tokenLedger.totalEstimatedCostUsd),
      monthlyTokensUsed: tokenLedger.totalTokens,
      monthlyPromptTokens: tokenLedger.totalPromptTokens,
      monthlyCompletionTokens: tokenLedger.totalCompletionTokens,
      generationsCount: tokenLedger.generationsCount,
      modelActive,
      error: err?.message || "เชื่อมต่อ OpenRouter ไม่สำเร็จ",
    };
  }
}

interface LlmCallResult {
  text: string;
  engineUsed: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number;
}

async function callClaudeOrFallback(
  systemInstruction: string,
  userPrompt: string,
  settings: NewsroomSettings
): Promise<LlmCallResult> {
  const orKey = (settings.openRouterApiKey || "").trim();
  if (orKey) {
    const modelsToTry = settings.claudeModel
      ? [
          settings.claudeModel,
          ...OPENROUTER_CLAUDE_MODELS.filter((m) => m !== settings.claudeModel),
        ]
      : OPENROUTER_CLAUDE_MODELS;

    for (const model of modelsToTry) {
      try {
        const res = await fetch(
          "https://openrouter.ai/api/v1/chat/completions",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${orKey}`,
              "HTTP-Referer": "https://ccteam.vercel.app",
              "X-Title": "CMU STeP AI Newsroom",
            },
            body: JSON.stringify({
              model,
              temperature: 0.6,
              max_tokens: 2600,
              messages: [
                { role: "system", content: systemInstruction },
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
          const exactCost =
            typeof data?.usage?.cost === "number"
              ? data.usage.cost
              : (pTok * 3 + cTok * 15) / 1_000_000;

          return {
            text: txt,
            engineUsed: model,
            promptTokens: pTok,
            completionTokens: cTok,
            totalTokens: tTok,
            costUsd: exactCost,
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
    throw new Error("ไม่สามารถเชื่อมต่อทั้ง Claude API และ Gemini Fallback ได้");
  }

  for (const model of GEMINI_FALLBACK_MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: [{ role: "user", parts: [{ text: userPrompt }] }],
            generationConfig: { temperature: 0.6 },
          }),
          signal: AbortSignal.timeout(22000),
        }
      );
      if (!res.ok) continue;
      const data = await res.json();
      const txt =
        data?.candidates?.[0]?.content?.parts
          ?.map((p: any) => p.text || "")
          .join("") || "";
      if (txt.trim()) {
        return {
          text: txt,
          engineUsed: `${model} (fallback)`,
          promptTokens: Number(data?.usageMetadata?.promptTokenCount || 0),
          completionTokens: Number(
            data?.usageMetadata?.candidatesTokenCount || 0
          ),
          totalTokens: Number(data?.usageMetadata?.totalTokenCount || 0),
          costUsd: 0,
        };
      }
    } catch {}
  }

  throw new Error("AI Editorial Engine ไม่ตอบสนองในขณะนี้");
}

function parseTaggedEditorialOutput(raw: string): {
  headlineLines: string[];
  subheadline: string;
  captionBodyFormatted: string;
  topicHashtags: string[];
} {
  const extractTag = (tag: string): string => {
    const m = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i").exec(raw);
    return m?.[1]?.trim() || "";
  };

  const headlineLines = [
    extractTag("HEADLINE_1"),
    extractTag("HEADLINE_2"),
    extractTag("HEADLINE_3"),
  ].filter(Boolean);

  const subheadline = extractTag("SUBHEADLINE");

  // Preserve Claude's natural human paragraph breaks (\n\n) and strip any accidental bullet markers
  let captionBodyFormatted = extractTag("CAPTION")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/^\s*(?:[•▪▸\-*]|(?:\d+[.)]))\s+/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  // Strip any accidental credit/hashtag lines inside CAPTION so we append them cleanly once
  captionBodyFormatted = captionBodyFormatted
    .split("\n")
    .filter((line) => {
      const t = line.trim();
      if (/^ภาพและข้อมูล|^ที่มา\s*:|^อ้างอิง\s*:/i.test(t)) return false;
      if (t.startsWith("#STeP")) return false;
      return true;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  for (const bad of AI_CLICHE_BLACKLIST) {
    captionBodyFormatted = captionBodyFormatted.replace(
      new RegExp(bad, "gi"),
      ""
    );
  }

  const topicHashtags = extractTag("HASHTAGS")
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => (t.startsWith("#") ? t : `#${t}`))
    .filter(
      (t) =>
        t.length > 1 &&
        !MANDATORY_STEP_HASHTAGS.some(
          (m) => m.toLowerCase() === t.toLowerCase()
        )
    )
    .slice(0, 3);

  return {
    headlineLines,
    subheadline,
    captionBodyFormatted,
    topicHashtags,
  };
}

function cleanTrackingParams(rawUrl: string): string {
  if (!rawUrl) return "";
  try {
    const u = new URL(rawUrl);
    [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "rss",
    ].forEach((k) => u.searchParams.delete(k));
    return u.toString();
  } catch {
    return rawUrl;
  }
}

function formatCleanSourceCredit(
  photoCredit: string,
  sourceName: string
): string {
  const pc = (photoCredit || "").trim();
  const sn = (sourceName || "").trim();
  if (!pc) return sn;
  if (!sn || sn.toLowerCase().startsWith(pc.toLowerCase())) return sn;
  return `${pc} (${sn})`;
}

function assembleFinalHumanCaption(params: {
  captionBodyFormatted: string;
  topicHashtags: string[];
  photoCredit: string;
  sourceName: string;
  sourceUrl?: string;
}): string {
  const credit = formatCleanSourceCredit(params.photoCredit, params.sourceName);
  const cleanUrl = cleanTrackingParams(params.sourceUrl || "");
  const creditLine = cleanUrl
    ? `ภาพและข้อมูลต้นฉบับ: ${credit} (${cleanUrl})`
    : `ภาพและข้อมูลต้นฉบับ: ${credit}`;

  const customTags =
    params.topicHashtags.length > 0
      ? params.topicHashtags.slice(0, 3)
      : ["#นวัตกรรม", "#เทคโนโลยี", "#ต่อยอดธุรกิจ"];

  const hashtagLine = [...MANDATORY_STEP_HASHTAGS, ...customTags].join(" ");

  return `${params.captionBodyFormatted}\n\n${creditLine}\n${hashtagLine}`;
}

function isPureScienceOrClinicalStory(text: string): boolean {
  return /\b(cancer|tumor|tumour|leukemia|chemotherapy|immunotherapy|oncology|t-cell|t cell|white blood cell|alzheimer|parkinson|stroke|surgery|quantum|astronomy|galaxy|black hole|mars|nasa|nuclear fusion)\b/i.test(
    text
  );
}

function buildEditorialSystemPrompt(
  slot: NewsroomSlot,
  pillar: ContentPillarKey,
  enableSoftStepTieIn: boolean,
  recentHeadlines: string[],
  sourceContextHint = ""
): string {
  const pureScienceMode =
    pillar === "global_viral_sti" ||
    isPureScienceOrClinicalStory(sourceContextHint);

  const pillarGuide: Record<ContentPillarKey, string> = {
    global_viral_sti:
      "เล่าข่าววิทยาศาสตร์ การแพทย์ หรือเทคโนโลยีใหม่ของโลกให้เป็นเรื่องเดียวที่อ่านสนุก เข้าใจทะลุปรุโปร่ง เห็นภาพเหตุและผลชัดเจนว่าเดิมติดปัญหาอะไร ค้นพบอะไร และจะช่วยชีวิตผู้คนในอนาคตอย่างไร",
    cosmetic_health_food: pureScienceMode
      ? "เล่าเรื่องงานวิจัยสุขภาพและการแพทย์ชิ้นนี้ให้เข้าใจง่าย ลึกซึ้ง และต่อเนื่องเป็นเนื้อเดียวกันตั้งแต่ต้นจนจบ ให้คนอ่านเข้าใจกลไกและความหวังใหม่ของการรักษาอย่างชัดเจน (ห้ามฝืนโยงเข้าการทำแบรนด์สินค้าหรือขายของเด็ดขาด)"
      : "เล่าเรื่องนวัตกรรมด้านสุขภาพ อาหาร สารสกัดธรรมชาติ หรือสกินแคร์ให้เห็นภาพชัดเจน แล้วเชื่อมมุมมองอย่างเป็นธรรมชาติว่าธุรกิจหรือผู้ประกอบการบ้านเรานำแนวคิดนี้ไปต่อยอดสร้างมูลค่าอย่างไรได้บ้าง",
    agritech_value:
      "เล่าเรื่องนวัตกรรมการเกษตร การลดต้นทุน หรือการแปรรูปผลผลิตให้เห็นภาพกลไกและผลลัพธ์ชัดเจน พร้อมชวนมองต่ออย่างเป็นธรรมชาติว่าเกษตรกรหรือผู้ประกอบการบ้านเราหยิบแนวคิดนี้ไปปรับใช้อย่างไรได้บ้าง",
    regional_economy:
      "เล่าเทรนด์เศรษฐกิจ พฤติกรรมผู้บริโภคยุคใหม่ หรือโอกาสค้าขายให้เข้าใจที่มาที่ไปชัดเจน เชื่อมโยงให้เห็นภาพว่าธุรกิจในเชียงใหม่และภาคเหนือปรับตัวรับโอกาสนี้ได้อย่างไร",
    startup_playbook:
      "เล่ากรณีศึกษาหรือแนวคิดการทำธุรกิจ การตั้งราคา การดูแลลูกค้า หรือการใช้เทคโนโลยีให้เข้าใจแก่นของเรื่องแบบรวดเดียวจบ อ่านแล้วได้มุมมองไปปรับใช้กับกิจการจริง",
  };

  const softTieInRule =
    !pureScienceMode &&
    slot === "evening" &&
    enableSoftStepTieIn &&
    (pillar === "cosmetic_health_food" ||
      pillar === "agritech_value" ||
      pillar === "startup_playbook")
      ? `\n- หากเนื้อหาเกี่ยวกับการพัฒนาสินค้า อาหาร สารสกัด หรือนวัตกรรมธุรกิจโดยตรง สามารถแตะประโยคชวนคุยกับทีม STeP มช. แบบสุภาพเนียนๆ สั้นๆ 1 ประโยคก่อนคำถามปิดท้ายได้ (แต่ถ้าเนื้อหาไม่เกี่ยวกับการพัฒนาสินค้าผู้ประกอบการ ไม่ต้องใส่เด็ดขาด)`
      : `\n- ห้ามใส่ประโยคขายบริการหรือชวนทำแบรนด์สินค้ากับ STeP เด็ดขาด ให้จบด้วยแง่มุมและคำถามชวนคิดที่ตรงกับเนื้อหาหลักของข่าวนี้ 100%`;

  const recentBlock =
    recentHeadlines.length > 0
      ? `\nหัวข้อที่เคยลงไปแล้ว (ห้ามเล่าซ้ำประเด็นเดิม):\n- ${recentHeadlines
          .slice(0, 12)
          .join("\n- ")}`
      : "";

  return `คุณคือนักเขียนคอนเทนต์มืออาชีพที่เป็นมนุษย์ตัวจริงของเพจ "อุทยานวิทยาศาสตร์และเทคโนโลยี มหาวิทยาลัยเชียงใหม่ (CMU STeP)" งานเขียนของคุณมีเสน่ห์เหมือนคอลัมน์สั้นชั้นดีของ The Standard หรือ ลงทุนแมน คือเล่าเรื่องยากให้เป็น "เรื่องเล่าเรื่องเดียวที่ต่อเนื่อง ลื่นไหล มีใจความชัดเจน อ่านเข้าใจตั้งแต่ประโยคแรกจนจบโดยไม่สะดุด"

โจทย์ของโพสต์นี้ (${slot === "morning" ? "รอบเช้า 08:30 น." : "รอบค่ำ 20:30 น."}):
${pillarGuide[pillar]}

กฎเหล็กด้านสำนวนและความต่อเนื่อง (สำคัญที่สุด):
1. ห้ามทำเนื้อหาเป็นข้อย่อย (ห้ามใช้ •, -, 1., 2. เด็ดขาด!): การแยกเป็นข้อๆ ทำให้บทความดูแข็ง แห้ง และดูจงใจสอนเหมือนบอทสรุปสไลด์ ให้เขียนเป็น "ย่อหน้าความเรียง" ที่ประโยคต่อประโยคร้อยเรียงรับส่งกันอย่างนุ่มนวลเป็นธรรมชาติทั้งหมด
2. ต้องมี "เส้นเรื่องเดียวที่ชัดเจน (Single Cohesive Story)" อ่านแล้วเข้าใจเหตุและผลครบถ้วน:
   - ห้ามโยนชื่อรหัสโปรตีน ยีน หรือศัพท์เทคนิคเฉพาะทางลอยๆ (เช่น "ยับยั้งโปรตีน Ant2", "ทีเซลล์") โดยไม่อธิบายที่มาที่ไปเป็นภาพธรรมดาก่อนเด็ดขาด! หากชื่อรหัสทางวิทยาศาสตร์ไม่ได้จำเป็นต่อคนอ่านทั่วไป ให้เรียกตามหน้าที่ของมันด้วยคำธรรมดาแทน (เช่น "ตัวควบคุมการใช้พลังงานในเม็ดเลือดขาว") หรือเปรียบเทียบกับสิ่งใกล้ตัวให้เห็นภาพทันทีว่าทำไมเดิมมันถึงทำงานไม่ได้ และพอปรับแล้วมันดีขึ้นอย่างไร
   - ห้ามตัดสลับประเด็นข้ามเรื่อง! เช่น ถ้าข่าวเป็นงานวิจัยรักษามะเร็งหรือวิทยาศาสตร์ในห้องแล็บ ห้ามจู่ๆ กระโดดไปสอนคนทำแบรนด์เลือกวัตถุดิบท้องถิ่นหรือพูดเรื่อง อย. เด็ดขาด เพราะคนละเรื่องกันและทำให้คนอ่านงงว่าสรุปอยากเล่าเรื่องอะไร
3. ห้ามใส่วงเล็บคำแปลภาษาอังกฤษพร่ำเพรื่อ และห้ามใส่เครื่องหมายคำพูด "..." ครอบคำไทยทั่วไปซ้ำๆ (อนุญาตให้มีวงเล็บภาษาอังกฤษได้ไม่เกิน 1 จุดในทั้งบทความเฉพาะเมื่อจำเป็นจริงๆ เท่านั้น ถ้าไม่ใส่เลยแล้วอ่านลื่นกว่า ไม่ต้องใส่เลย)
4. ห้ามแปลสำนวนอังกฤษแบบตรงตัวจนฟังแปร่ง เช่น "ปิดโปรตีน", "เปิดสวิตช์ยีน", "ฆ่าต้นทุน" และห้ามใช้คำติดปาก AI เช่น "ปฏิเสธไม่ได้ว่า", "ในยุคปัจจุบัน", "ก้าวกระโดดครั้งสำคัญ"

โครงสร้างการเล่าเรื่องแบบความเรียง 4 ย่อหน้า (ความยาวรวมประมาณ 10-14 บรรทัด เว้น 1 บรรทัดว่างคั่นแต่ละย่อหน้า):

ย่อหน้า 1 — ปูภาพปัญหาให้ชวนติดตามและเชื่อมเข้าเรื่องทันที (2-3 บรรทัด):
เปิดด้วยเรื่องใกล้ตัวหรือข้อเท็จจริงที่น่าสนใจซึ่งพาเข้าสู่ "ปัญหาหลักของข่าวนี้" โดยตรง เพื่อให้คนอ่านเห็นภาพตั้งแต่วินาทีแรกว่าเรื่องนี้กำลังแก้โจทย์สำคัญอะไรอยู่

(เว้น 1 บรรทัดว่าง)

ย่อหน้า 2 — เล่าหัวใจของการค้นพบและกลไกการทำงานให้เห็นภาพชัด (3-4 บรรทัด):
เล่าต่อเนื่องจากย่อหน้าแรกว่าทีมวิจัยหรือต้นทางเขาค้นพบอะไร อธิบายลำดับเหตุและผลให้เข้าใจง่ายที่สุดเหมือนเพื่อนเล่าให้ฟัง (เดิมติดปัญหาตรงไหน → เขาใช้วิธีอะไรเข้าไปแก้ → แล้วกลไกมันเปลี่ยนไปอย่างไร) ใช้คำเปรียบเทียบที่เห็นภาพชัดเจน ไม่ทิ้งปมให้งง

(เว้น 1 บรรทัดว่าง)

ย่อหน้า 3 — ขยายผลลัพธ์ที่ได้จริงและคุณค่าที่มีความหมาย (3-4 บรรทัด):
เล่าผลลัพธ์สำคัญจากการทดลองหรือการใช้งานจริงอย่างซื่อสัตย์ตรงตามต้นฉบับ พร้อมชี้ให้เห็นความหมายของเรื่องนี้อย่างกลมกลืนเป็นเนื้อเดียวกัน (${
    pureScienceMode
      ? "เล่าว่าความก้าวหน้านี้ให้ความหวังใหม่อย่างไรในอนาคต และยังมีก้าวต่อไปที่ต้องพัฒนาต่ออย่างไร โดยไม่ต้องฝืนโยงเข้าเรื่องธุรกิจ SME"
      : "เชื่อมมุมมองแบบความเรียงต่อเนื่องอย่างเป็นธรรมชาติว่าแนวคิดนี้จุดประกายโอกาสอะไรให้คนทำสินค้า เกษตรกร หรือผู้ประกอบการบ้านเราได้บ้าง โดยห้ามแยกเป็นข้อๆ • เด็ดขาด"
  })

(เว้น 1 บรรทัดว่าง)

ย่อหน้า 4 — ขมวดจบอย่างอบอุ่นและชวนคุยในเรื่องเดียวกัน (1-2 บรรทัด):${softTieInRule}
ปิดท้ายด้วยคำถามชวนคุยสั้นๆ 1 ประโยคที่ถามต่อจากใจความหลักของเรื่องที่เพิ่งเล่าจบไปโดยตรง เพื่อให้คนอ่านอินและอยากแลกเปลี่ยนความเห็น

สเปกพาดหัวบนภาพ Artwork (วางเต็มกรอบกริดแนวนอนอย่างสมดุล):
- HEADLINE_1, HEADLINE_2, HEADLINE_3: พาดหัวหลัก 3 บรรทัด ภาษาไทยธรรมชาติ อ่านรอบเดียวเข้าใจทันทีว่าเรื่องนี้เจ๋งอย่างไร ห้ามใช้คำแปลตรงตัวแปร่งๆ (แต่ละบรรทัดยาวสมดุลกันประมาณ 18-25 ตัวอักษร เพื่อวางเต็มกรอบกริดของภาพ ไม่สั้นกุดอยู่มุมซ้าย)
- SUBHEADLINE: พาดหัวรอง 1 บรรทัดขยายใจความสำคัญให้ชัดเจน (ยาวประมาณ 30-44 ตัวอักษร)
- HASHTAGS: แฮชแท็กเฉพาะเรื่องนั้น 3 คำ (ห้ามซ้ำกับ #STeP #CMUSTeP #MakeInnovationSimple #มช #CMU)${recentBlock}

ส่งคำตอบตามแท็กนี้เท่านั้น:
<HEADLINE_1>...</HEADLINE_1>
<HEADLINE_2>...</HEADLINE_2>
<HEADLINE_3>...</HEADLINE_3>
<SUBHEADLINE>...</SUBHEADLINE>
<CAPTION>
(เขียนเนื้อหาความเรียง 4 ย่อหน้าที่ต่อเนื่องลื่นไหล มีบรรทัดว่างคั่นแต่ละย่อหน้า และห้ามมีหัวข้อย่อย • เด็ดขาด)
</CAPTION>
<HASHTAGS>#แท็ก1 #แท็ก2 #แท็ก3</HASHTAGS>`;
}

export async function composeHumanStiEditorial(
  article: ScoutedStiArticle,
  settings: NewsroomSettings,
  recentHeadlines: string[] = []
): Promise<EditorialDraftOutput> {
  const sysPrompt = buildEditorialSystemPrompt(
    article.slot,
    article.pillar,
    settings.enableSoftStepTieIn,
    recentHeadlines,
    `${article.title} ${article.summary}`
  );

  const pass1Prompt = `ข่าวต้นน้ำภาษาอังกฤษ:
- แหล่งที่มา: ${article.sourceName}
- หัวข้อข่าว: ${article.title}
- สาระสำคัญ: ${article.summary}
- รายละเอียดเต็ม:
${article.fullBodyExcerpt}

กรุณาเขียนพาดหัวบนภาพและบทความความเรียง 4 ย่อหน้าที่เล่าเรื่องต่อเนื่องเป็นเนื้อเดียวกัน อธิบายเหตุและผลให้คนทั่วไปเข้าใจง่าย มีใจความชัดเจน ห้ามแยกเป็นข้อย่อย (•) เด็ดขาด`;

  const pass1 = await callClaudeOrFallback(sysPrompt, pass1Prompt, settings);

  // Pass 2: Human Narrative Continuity & Clarity Editor
  const pass2Prompt = `คุณคือบรรณาธิการอาวุโสตรวจต้นฉบับขั้นสุดท้าย กรุณาอ่านดราฟต์ด้านล่างนี้ออกเสียงในใจ แล้วเกลาให้เป็น "เรื่องเล่าภาษามนุษย์ที่อ่านต่อเนื่องลื่นไหล เข้าใจทะลุปรุโปร่ง และมีใจความหลักชัดเจนเรื่องเดียวตั้งแต่ต้นจนจบ" เทียบกับข้อเท็จจริงต้นฉบับ ("${article.title}"):

ดราฟต์รอบแรก:
${pass1.text}

สิ่งที่ต้องตรวจและแก้ไขทันทีหากพบ:
1. ห้ามมีรายการข้อย่อย (•, -, 1., 2.) เด็ดขาด! หากในดราฟต์มีข้อย่อย ให้ร้อยเรียงใหม่เป็นย่อหน้าความเรียงที่สละสลวยต่อเนื่องกันอย่างเป็นธรรมชาติ ไม่ดูแข็งหรือจงใจสอน
2. เช็คความต่อเนื่องและความชัดเจนของเนื้อหา: ย่อหน้า 1 → 2 → 3 → 4 ต้องส่งต่อใจความกันลื่นไหล คนทั่วไปที่ไม่ได้จบสายวิทย์อ่านรอบเดียวต้องเข้าใจชัดเจนว่า "เดิมติดปัญหาอะไร → เขาค้นพบกลไกแก้ปัญหาอย่างไร → ผลลัพธ์ที่ได้มีความหมายอย่างไร" หากมีชื่อรหัสโปรตีนหรือศัพท์เทคนิคโผล่มาแบบไม่อธิบาย ให้เกลาเป็นคำอธิบายหน้าที่ธรรมดาหรือภาพเปรียบเทียบที่เข้าใจทันที
3. ห้ามกระโดดข้ามเรื่อง! หากต้นฉบับเป็นงานวิจัยทางการแพทย์หรือวิทยาศาสตร์บริสุทธิ์ (เช่น รักษามะเร็ง) ให้ตัดประโยคที่ฝืนโยงไปสอนคนทำแบรนด์ SME เลือกวัตถุดิบหรือขายบริการออกทั้งหมด แล้วเล่าคุณค่าของงานวิจัยชิ้นนั้นให้ลึกซึ้งและอิ่มเอมใจแทน พร้อมคำถามท้ายโพสต์ที่เกี่ยวกับเนื้อหาข่าวโดยตรง
4. ลบวงเล็บภาษาอังกฤษที่ไม่จำเป็นและเครื่องหมาย "..." ที่ครอบคำไทยพร่ำเพรื่อออก และเช็คพาดหัวบนภาพ (HEADLINE_1..3 ยาวบรรทัดละ ~18-25 ตัวอักษร, SUBHEADLINE ~30-44 ตัวอักษร) ให้เป็นภาษาไทยธรรมชาติ 100%
ส่งคืนเฉพาะแท็ก <HEADLINE_1> ถึง <HASHTAGS> เท่านั้น`;

  const pass2 = await callClaudeOrFallback(sysPrompt, pass2Prompt, settings);
  const parsed = parseTaggedEditorialOutput(pass2.text);

  if (!parsed.headlineLines.length || !parsed.captionBodyFormatted) {
    throw new Error("Claude ส่งข้อมูลพาดหัวหรือเนื้อหาข่าวไม่ครบถ้วน");
  }

  const totalPromptTokens = pass1.promptTokens + pass2.promptTokens;
  const totalCompletionTokens = pass1.completionTokens + pass2.completionTokens;
  const totalTokens = pass1.totalTokens + pass2.totalTokens;
  const estimatedCostUsd = Number((pass1.costUsd + pass2.costUsd).toFixed(6));

  await recordClaudeTokenUsage({
    promptTokens: totalPromptTokens,
    completionTokens: totalCompletionTokens,
    totalTokens,
    costUsd: estimatedCostUsd,
  });

  const captionText = assembleFinalHumanCaption({
    captionBodyFormatted: parsed.captionBodyFormatted,
    topicHashtags: parsed.topicHashtags,
    photoCredit: article.photoCredit,
    sourceName: article.sourceName,
    sourceUrl: article.sourceUrl,
  });

  return {
    headlineLines: parsed.headlineLines,
    subheadline: parsed.subheadline,
    captionText,
    engineUsed: pass2.engineUsed,
    promptTokens: totalPromptTokens,
    completionTokens: totalCompletionTokens,
    totalTokens,
    estimatedCostUsd,
  };
}

export async function reviseEditorialWithFeedback(params: {
  currentHeadlineLines: string[];
  currentSubheadline: string;
  currentCaptionText: string;
  sourceTitle: string;
  sourceSummary: string;
  sourceFullBodyExcerpt?: string;
  sourceName: string;
  sourceUrl?: string;
  photoCredit: string;
  slot?: NewsroomSlot;
  pillar?: ContentPillarKey;
  feedbackInstruction: string;
  settings: NewsroomSettings;
}): Promise<EditorialDraftOutput> {
  const sysPrompt = buildEditorialSystemPrompt(
    params.slot || "morning",
    params.pillar || "global_viral_sti",
    params.settings.enableSoftStepTieIn,
    [],
    `${params.sourceTitle} ${params.sourceSummary}`
  );

  const fullDetailBlock = params.sourceFullBodyExcerpt
    ? `\n- เนื้อหาต้นฉบับเต็ม:\n${params.sourceFullBodyExcerpt}`
    : "";

  const prompt = `ผู้ตรวจอนุมัติสั่งปรับแก้ดราฟต์ข่าวดังนี้:
คำสั่งแก้ไข: "${params.feedbackInstruction}"

ข้อมูลต้นฉบับ:
- แหล่งที่มา: ${params.sourceName}
- หัวข้อ: ${params.sourceTitle}
- สรุป: ${params.sourceSummary}${fullDetailBlock}

ดราฟต์เดิม:
- พาดหัว: ${JSON.stringify(params.currentHeadlineLines)} / "${params.currentSubheadline}"
- เนื้อหาเดิม:
${params.currentCaptionText}

กรุณาเรียบเรียงใหม่ตามคำสั่ง โดยเขียนเป็น "ย่อหน้าความเรียง 4 ย่อหน้าที่ต่อเนื่องลื่นไหล มีใจความหลักชัดเจนเรื่องเดียวตั้งแต่ต้นจนจบ อธิบายเหตุและผลให้คนทั่วไปอ่านเข้าใจง่ายทันที" ห้ามทำเป็นข้อย่อย (•, -, 1.) เด็ดขาด ห้ามโยนรหัสศัพท์เทคนิคลอยๆ โดยไม่อธิบาย และหากเป็นข่าววิจัยการแพทย์/วิทยาศาสตร์บริสุทธิ์ ห้ามฝืนโยงไปสอนทำแบรนด์สินค้า SME ที่ไม่เกี่ยวกับข่าว ส่งคืนเฉพาะแท็ก <HEADLINE_1> ถึง <HASHTAGS> เท่านั้น`;

  const res = await callClaudeOrFallback(sysPrompt, prompt, params.settings);
  const parsed = parseTaggedEditorialOutput(res.text);

  await recordClaudeTokenUsage({
    promptTokens: res.promptTokens,
    completionTokens: res.completionTokens,
    totalTokens: res.totalTokens,
    costUsd: res.costUsd,
  });

  const captionText = assembleFinalHumanCaption({
    captionBodyFormatted: parsed.captionBodyFormatted,
    topicHashtags: parsed.topicHashtags,
    photoCredit: params.photoCredit,
    sourceName: params.sourceName,
    sourceUrl: params.sourceUrl,
  });

  return {
    headlineLines: parsed.headlineLines.length
      ? parsed.headlineLines
      : params.currentHeadlineLines,
    subheadline: parsed.subheadline || params.currentSubheadline,
    captionText,
    engineUsed: res.engineUsed,
    promptTokens: res.promptTokens,
    completionTokens: res.completionTokens,
    totalTokens: res.totalTokens,
    estimatedCostUsd: Number(res.costUsd.toFixed(6)),
  };
}
