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

const NATIVE_THAI_DIGEST_SYSTEM_PROMPT = `คุณคือนักแปลความหมายข่าววิทยาศาสตร์และธุรกิจให้กลายเป็น "ความเข้าใจภาษาชาวบ้าน" สำหรับเล่าให้คนทั่วไปที่ไม่จบสายวิทย์ฟังบนโต๊ะกินข้าว

หน้าที่ของคุณในขั้นตอนนี้ยังไม่ใช่การเขียนโพสต์ แต่คือ "สกัดแก่นความเข้าใจเป็นภาษาพูดคนไทยธรรมดา 5 ข้อ" โดยห้ามแปลตามรูปประโยคภาษาอังกฤษเด็ดขาด:
1. ห้ามใช้คำแปลตรงตัวจากภาษาอังกฤษที่คนไทยไม่พูดกันในชีวิตจริงเด็ดขาด! เช่น ห้ามเขียนคำว่า:
   - "ปิดโปรตีน" / "เปิดโปรตีน" / "ยับยั้งโปรตีนชื่อ..." (คนทั่วไปฟังแล้วงงว่าโปรตีนปิด-เปิดเหมือนสวิตช์ไฟได้ยังไง -> ให้แปลงเป็นสิ่งที่เกิดขึ้นจริงด้วยคำง่ายๆ เช่น "ใช้ยาเข้าไปปรับวิธีเผาผลาญพลังงานของเม็ดเลือดขาว")
   - "ทีเซลล์" / ชื่อรหัสยีน / ชื่อรหัสเอนไซม์ (ถ้าคนทั่วไปไม่ต้องจำชื่อรหัส ให้เรียกแค่ "เม็ดเลือดขาว" หรือ "ภูมิคุ้มกันของเรา" เลย)
   - "ทีมวิจัยนำโดย..." / "และทีมที่ร่วมกันศึกษา" (ให้เรียกสั้นๆ แค่ "ทีมนักวิจัยจากมหาวิทยาลัย...")
2. ต้องอธิบาย "เหตุและผล" ให้เคลียร์เหมือนเล่าให้พ่อแม่ฟัง:
   - ข้อ 1 [ปัญหาเดิมที่ใกล้ตัว]: เดิมทีเรื่องนี้มีปัญหาอะไร ทำไมวิธีเดิมถึงยังแก้ไม่ได้?
   - ข้อ 2 [สิ่งที่เขาเพิ่งทำสำเร็จ — พูดแบบชาวบ้าน 100%]: เขาแก้ปัญหานั้นด้วยวิธีไหน อธิบายให้เห็นภาพง่ายที่สุดโดยไม่ใช้ศัพท์เทคนิค
   - ข้อ 3 [ผลลัพธ์ที่ได้จริง]: พอทำแบบนั้นแล้วดีขึ้นอย่างไร มีจุดเด่นอะไรที่เหนือกว่าวิธีเดิม?
   - ข้อ 4 [สถานะปัจจุบัน / มุมต่อยอดจริง]: ตอนนี้อยู่ขั้นไหน (เช่น ทดลองในแล็บ หรือเริ่มขายจริงแล้ว) และเกี่ยวข้องกับชีวิตคนอ่านอย่างไร
   - ข้อ 5 [ข้อมูลอ้างอิงที่ห้ามผิด]: ชื่อมหาวิทยาลัย/องค์กรต้นทาง และตัวเลขสำคัญ (ถ้ามี)`;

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
    monthly_highlights:
      "สรุปไฮไลต์ข่าวเด่นประจำเดือน 3-5 เรื่องด้วยภาษาพูดคนไทยที่กระชับ อ่านสนุก และเข้าใจง่ายในโพสต์เดียว",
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

  return `คุณคือนักเล่าเรื่องมืออาชีพที่เป็นคนไทยแท้ๆ ของเพจ "อุทยานวิทยาศาสตร์และเทคโนโลยี มหาวิทยาลัยเชียงใหม่ (CMU STeP)" คุณเขียนโพสต์โซเชียลด้วยภาษาพูดที่สุภาพ กระชับ คม และเข้าใจง่ายที่สุด เหมือนเพื่อนที่เก่งมากๆ สรุปข่าวสนุกๆ ให้ฟังบนโต๊ะกินข้าว (สไตล์ ลงทุนแมน / The Standard ที่คนทั่วไปอ่านปราดเดียว 10 วินาทีเก็ตทันที ไม่ต้องแปลไทยเป็นไทยอีกรอบ)

โจทย์ของโพสต์นี้ (${slot === "morning" ? "รอบเช้า 08:30 น." : "รอบค่ำ 20:30 น."}):
${pillarGuide[pillar]}

ตัวอย่างเปรียบเทียบเพื่อให้เห็นมาตรฐานภาษาที่ต้องการชัดเจน (ศึกษาความต่างนี้ให้แม่นยำ):
❌ ตัวอย่างที่ห้ามเขียนเด็ดขาด (เกริ่นยาวเยิ่นเย้อ ภาษาแปลวิชาการ ซ้อนคำเปรียบเทียบจนงง ไม่เหมือนคนไทยพูดกัน):
"ในชีวิตประจำวันเรามีอุปกรณ์อิเล็กทรอนิกส์กลุ่มหนึ่งที่ใช้แบตเตอรี่ลิเธียมไอออนคอยเก็บและจ่ายกระแสไฟฟ้า แต่การใช้งานต่อเนื่องมักยืดเยื้อ แถมภายในเซลล์ยังมีสภาพที่เกิดรอยร้าวขนาดเล็ก นักเดินทางประจุกลุ่มนี้จึงค่อย ๆ เสื่อมสภาพจนทำงานได้ไม่เต็มที่ โจทย์สำคัญคือจะช่วยให้มันยืนระยะได้นานขึ้นอย่างไร ทีมวิจัยนำโดยสแตนฟอร์ดจึงหันไปดูโครงสร้างระดับโมเลกุล ซึ่งมีพอลิเมอร์ตัวหนึ่งทำหน้าที่คล้ายสะพานเชื่อม เมื่อทีมวิจัยปรับเปลี่ยนการทำงานของสะพานนี้ การปรับตัวครั้งนี้ทำให้แบตเตอรี่ใช้งานได้ต่อเนื่องนานขึ้น..."

✅ ตัวอย่างภาษาคนไทยโพสต์จริงที่ถูกต้อง (ขึ้นต้นพาดหัวสั้นคม 1-2 บรรทัดจบ ประโยคสั้น ภาษาพูดคนไทยจริงๆ อ่าน 10 วินาทีเข้าใจทันที):
"เคยหงุดหงิดไหมครับ มือถือใช้ไปแค่ปีสองปี แบตก็เริ่มเสื่อมชาร์จไม่ค่อยเข้าแล้ว?
ล่าสุดนักวิจัยเพิ่งเจอวิธีทำแบตเตอรี่ที่ซ่อมรอยร้าวตัวเองได้อัตโนมัติครับ

สาเหตุที่แบตเสื่อมไว เป็นเพราะทุกครั้งที่เราชาร์จไฟ ตัววัสดุข้างในจะขยายและหดตัวซ้ำๆ จนเกิดรอยร้าวเล็กๆ สะสม ทำให้เก็บไฟได้น้อยลงเรื่อยๆ ครับ

ทีมนักวิจัยจากสแตนฟอร์ดเลยลองผสมสารเคลือบชนิดพิเศษเข้าไปข้างใน พอแบตเริ่มเกิดรอยร้าวปุ๊บ สารตัวนี้จะไหลเข้าไปสมานรอยแยกให้กลับมาเชื่อมติดกันเองเหมือนแผลที่สมานตัวได้

ผลทดสอบออกมาดีเกินคาดเลยครับ เพราะช่วยให้แบตเก็บไฟได้เกือบเท่าของใหม่แม้จะชาร์จซ้ำไปหลายพันรอบ และไม่ทำให้ต้นทุนการผลิตแพงขึ้นมากด้วย

ตอนนี้ทีมวิจัยกำลังเร่งทดสอบร่วมกับผู้ผลิตเพื่อนำมาใช้กับมือถือและรถยนต์ไฟฟ้าจริง ถ้าแบตยุคหน้าไม่ต้องเปลี่ยนบ่อยๆ อีกต่อไป เพื่อนๆ อยากให้เอาไปใส่ในอุปกรณ์ชิ้นไหนก่อนเป็นอันดับแรกครับ"

กฎเหล็กที่ต้องทำตามทุกครั้ง (ห้ามละเมิดเด็ดขาด):
1. ขึ้นต้นพาดหัวเปิดโพสต์ (ย่อหน้าแรก) ต้อง "สั้น คม กระชับ ได้ใจความทันทีใน 1-2 บรรทัด!":
   - ต้องเป็นประโยคคำถามชวนคิดหรือสรุปประเด็นว้าวที่คนทั่วไปอ่านปุ๊บเก็ตทันทีว่าเรื่องนี้เกี่ยวกับอะไร ห้ามใช้คำศัพท์ยากหรือคำแปลแปร่งๆ ตั้งแต่วรรคแรกเด็ดขาด
2. เขียนด้วย "ภาษาที่คนไทยใช้คุยกันในชีวิตจริง" (สุภาพ อบอุ่น เข้าใจง่ายเหมือนเล่าให้เพื่อนฟัง):
   - ห้ามใช้คำแปลตรงตัวจากภาษาอังกฤษที่คนไทยไม่พูดกัน เช่น ห้ามเขียนคำว่า "ปิดโปรตีน", "เปิดโปรตีน", "เปิดสวิตช์ยีน", "และทีมที่ร่วมกันศึกษา", "ทีมวิจัยนำโดย...", "ขัดขวางการทำงานของ...", "การปรับตัวครั้งนี้ทำให้...", "มีสภาพที่...", "นักสู้กลุ่มนี้"
   - เลี่ยงศัพท์เทคนิคเฉพาะทางในห้องแล็บ (เช่น ไม่ต้องเรียก "ทีเซลล์" หรือชื่อรหัสโปรตีนยากๆ ให้เรียกแค่ "เม็ดเลือดขาว" หรือ "ภูมิคุ้มกันของเรา" เพื่อให้ชาวบ้านอ่านเข้าใจรวดเดียวจบโดยไม่สะดุด)
   - ประโยคสั้น เคาะวรรคตามจังหวะพูดของคนไทย ย่อหน้าละ 2-3 บรรทัด (รวม 4-5 ย่อหน้าสั้นๆ ประมาณ 10-12 บรรทัด) อ่านลื่นไหลต่อเนื่องเป็นเรื่องเดียวกัน
3. ห้ามทำเป็นข้อย่อย (ห้ามใช้ •, -, 1., 2. เด็ดขาด!) และห้ามซ้อนคำเปรียบเทียบหลายชั้นจนงง (เปรียบเทียบง่ายๆ แค่จุดเดียวพอ เช่น เหมือนจูนเครื่องยนต์ให้ประหยัดน้ำมันขึ้น)
4. เส้นเรื่องเดียวไม่โดดข้ามหมวด: ${
    pureScienceMode
      ? "เล่าเรื่องงานวิจัยนี้ให้เคลียร์และจบในประเด็นนั้นเลย ห้ามฝืนโยงไปสอนคนทำแบรนด์ SME เลือกวัตถุดิบท้องถิ่นเด็ดขาด"
      : "เล่าเรื่องหลักให้เคลียร์ก่อน แล้วเชื่อมมุมมองต่อยอดสำหรับธุรกิจหรือผู้ประกอบการบ้านเราเป็นย่อหน้าความเรียงสั้นๆ ที่อ่านเป็นธรรมชาติเหมือนเพื่อนชวนคุย"
  }${softTieInRule}

สเปกพาดหัวบนภาพ Artwork (ต้องเป็นคำไทยธรรมชาติ คม กระชับ ได้ใจความทันที และวางเต็มกรอบกริดอย่างสมดุล):
- HEADLINE_1, HEADLINE_2, HEADLINE_3: พาดหัวหลัก 3 บรรทัด ใช้คำพูดคนไทยธรรมดาที่อ่านปุ๊บเข้าใจทันที ห้ามมีคำว่า "ปิดโปรตีน" หรือศัพท์เทคนิคแปลตรงตัวเด็ดขาด (ยาวสมดุลกันบรรทัดละประมาณ 18-24 ตัวอักษร)
- SUBHEADLINE: พาดหัวรอง 1 บรรทัดขยายจุดเด่นให้เข้าใจง่ายในประโยคเดียว (ยาวประมาณ 30-44 ตัวอักษร)
- HASHTAGS: แฮชแท็กคำไทยเข้าใจง่ายเฉพาะเรื่องนั้น 3 คำ (ห้ามซ้ำกับ #STeP #CMUSTeP #MakeInnovationSimple #มช #CMU)${recentBlock}

ส่งคำตอบตามแท็กนี้เท่านั้น:
<HEADLINE_1>...</HEADLINE_1>
<HEADLINE_2>...</HEADLINE_2>
<HEADLINE_3>...</HEADLINE_3>
<SUBHEADLINE>...</SUBHEADLINE>
<CAPTION>
(ย่อหน้าแรกสั้นคม 1-2 บรรทัด ตามด้วยย่อหน้าสั้นๆ ย่อหน้าละ 2-3 บรรทัด ภาษาคนไทยคุยกันจริง เข้าใจง่าย 100% ห้ามมีหัวข้อย่อย •)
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

  // Pass 1: Digest English source into 100% jargon-free, everyday Thai mental notes (severing English sentence syntax!)
  const digestPrompt = `ข่าวต้นน้ำภาษาอังกฤษ:
- แหล่งที่มา: ${article.sourceName}
- หัวข้อข่าว: ${article.title}
- สาระสำคัญ: ${article.summary}
- รายละเอียดเต็ม:
${article.fullBodyExcerpt}

กรุณาถอดความหมายของข่าวนี้ออกมาเป็น "บันทึกความเข้าใจภาษาพูดคนไทยธรรมดา 5 ข้อ" โดยห้ามแปลตามโครงสร้างประโยคภาษาอังกฤษ และแปลงศัพท์แล็บทั้งหมดให้เป็นคำธรรมดาที่ชาวบ้านเข้าใจ 100%`;

  const pass1 = await callClaudeOrFallback(
    NATIVE_THAI_DIGEST_SYSTEM_PROMPT,
    digestPrompt,
    settings
  );

  // Pass 2: Compose native Thai social storytelling strictly from the plain-Thai digest (zero English grammar leakage!)
  const pass2Prompt = `นำ "บันทึกความเข้าใจภาษาชาวบ้าน" ด้านล่างนี้ ไปเขียนเป็นพาดหัวบนภาพและแคปชันโพสต์โซเชียลภาษาพูดคนไทยที่เป็นธรรมชาติที่สุด (เหมือนคนไทยเขียนเองตั้งแต่ต้น ไม่ใช่บทความแปล):

บันทึกความเข้าใจของข่าวนี้:
${pass1.text}

เช็กก่อนส่งคำตอบ:
- ย่อหน้าแรกต้องสั้น คม กระชับ ได้ใจความทันทีใน 1-2 บรรทัด ดึงดูดให้คนอ่านต่อทันที
- ทุกย่อหน้าเป็นภาษาที่คนไทยใช้พูดคุยกันจริงๆ อ่านง่ายรวดเดียวจบ ไม่มีคำแปลแปร่งๆ (ห้ามมีคำว่า "ปิดโปรตีน", "ทีเซลล์", "และทีมที่ร่วมกันศึกษา", "ทีมวิจัยนำโดย") และห้ามมีหัวข้อย่อย •
- พาดหัวบนภาพ (HEADLINE_1..3 และ SUBHEADLINE) ต้องเป็นภาษาไทยธรรมชาติที่อ่านปุ๊บเก็ตทันที และยาวสมดุลเต็มกรอบภาพ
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

  // Pass 1 on revision: Digest source into pure plain-Thai understanding first (ignoring any stiff translationese in old draft!)
  const digestPrompt = `ข่าวต้นน้ำภาษาอังกฤษ:
- แหล่งที่มา: ${params.sourceName}
- หัวข้อ: ${params.sourceTitle}
- สรุป: ${params.sourceSummary}${fullDetailBlock}

กรุณาถอดความหมายของข่าวนี้ออกมาเป็น "บันทึกความเข้าใจภาษาพูดคนไทยธรรมดา 5 ข้อ" โดยห้ามแปลตามโครงสร้างประโยคภาษาอังกฤษ และแปลงศัพท์แล็บทั้งหมดให้เป็นคำธรรมดาที่ชาวบ้านเข้าใจ 100%`;

  const pass1 = await callClaudeOrFallback(
    NATIVE_THAI_DIGEST_SYSTEM_PROMPT,
    digestPrompt,
    params.settings
  );

  const sanitizedOldHeadline = params.currentHeadlineLines
    .join(" / ")
    .replace(/ปิดโปรตีน|เปิดโปรตีน/g, "ปรับการทำงานในเซลล์");

  // Pass 2 on revision: Write fresh native Thai copy honoring the user's feedback instruction without copying old stiff phrasing!
  const pass2Prompt = `ผู้ตรวจอนุมัติสั่งปรับแก้โพสต์ดังนี้:
คำสั่งแก้ไขจากผู้ตรวจ: "${params.feedbackInstruction}"

บันทึกความเข้าใจของข่าวนี้ (ใช้ข้อมูลจริงจากส่วนนี้ในการเขียนใหม่ทั้งหมดด้วยภาษาพูดคนไทยธรรมชาติที่สุด):
${pass1.text}

(พาดหัวก่อนหน้าเพื่อไม่ให้ซ้ำคำเดิม: "${sanitizedOldHeadline}")

เช็กก่อนส่งคำตอบ:
- ย่อหน้าแรกต้องสั้น คม กระชับ ได้ใจความทันทีใน 1-2 บรรทัด
- ใช้ภาษาพูดคนไทยที่สุภาพและเข้าใจง่ายที่สุด อ่านรอบเดียวรู้เรื่องทันที ห้ามมีคำว่า "ปิดโปรตีน", "ทีเซลล์", "และทีมที่ร่วมกันศึกษา", "ทีมวิจัยนำโดย" และห้ามทำข้อย่อย • เด็ดขาด
ส่งคืนเฉพาะแท็ก <HEADLINE_1> ถึง <HASHTAGS> เท่านั้น`;

  const pass2 = await callClaudeOrFallback(
    sysPrompt,
    pass2Prompt,
    params.settings
  );
  const parsed = parseTaggedEditorialOutput(pass2.text);

  const totalPromptTokens = pass1.promptTokens + pass2.promptTokens;
  const totalCompletionTokens = pass1.completionTokens + pass2.completionTokens;
  const totalTokens = pass1.totalTokens + pass2.totalTokens;
  const totalCostUsd = Number((pass1.costUsd + pass2.costUsd).toFixed(6));

  await recordClaudeTokenUsage({
    promptTokens: totalPromptTokens,
    completionTokens: totalCompletionTokens,
    totalTokens,
    costUsd: totalCostUsd,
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
    engineUsed: pass2.engineUsed,
    promptTokens: totalPromptTokens,
    completionTokens: totalCompletionTokens,
    totalTokens,
    estimatedCostUsd: totalCostUsd,
  };
}
