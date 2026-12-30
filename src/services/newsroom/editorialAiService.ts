import {
  ContentPillarKey,
  NewsroomMediaFormat,
  NewsroomSettings,
  NewsroomSlot,
  TopicCandidateOption,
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
  walletCreditsDepleted?: boolean;
  resetsAt?: string;
  monthlyTokensUsed: number;
  monthlyPromptTokens: number;
  monthlyCompletionTokens: number;
  generationsCount: number;
  modelActive: string;
  error?: string;
}

// Flagship Claude Opus 5.6 -> Sonnet 5.6 -> Haiku 5.5 (100% real Anthropic Claude 5.x on AWS even when prepaid wallet is low!)
const OPENROUTER_CLAUDE_FLAGSHIP_MODELS = [
  "anthropic/claude-opus-5.6",
  "anthropic/claude-sonnet-5.6",
  "anthropic/claude-haiku-5.5",
];

const OPENROUTER_CLAUDE_DIGEST_MODELS = [
  "anthropic/claude-sonnet-5.6",
  "anthropic/claude-haiku-5.5",
];

const GEMINI_FALLBACK_MODELS = [
  "gemini-3-flash-preview",
  "gemini-2.5-flash-lite",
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
  "นิ่งไว้ตอนว่าง",
  "ตื่นเฉพาะตอนมีเรื่อง",
  "แต่ยังรอการพิสูจน์",
  "ยังรอการพิสูจน์",
  "ยังรอพิสูจน์",
];

const NATIVE_THAI_DIGEST_SYSTEM_PROMPT = `คุณคือบรรณาธิการอาวุโสสายวิทยาศาสตร์ เทคโนโลยี และธุรกิจ ที่เก่งที่สุดในการย่อยข่าวภาษาอังกฤษให้กลายเป็น "ความเข้าใจภาษาคนไทยธรรมดา" ที่ชัดเจน แม่นยำ และเป็นธรรมชาติ 100%

หน้าที่ของคุณในขั้นตอนนี้คือ "สกัดแก่นข้อเท็จจริงเป็นภาษาพูดคนไทยที่เข้าใจง่าย 5 ข้อ" โดยห้ามแปลตามโครงสร้างประโยคภาษาอังกฤษเด็ดขาด:
1. ห้ามใช้คำแปลแปร่งๆ คำประดิษฐ์แปลกๆ หรือสำนวนที่คนไทยทั่วไปไม่พูดกันในชีวิตจริง เช่น ห้ามเขียนคำว่า:
   - "ปิดโปรตีน" / "เปิดโปรตีน" / "ยับยั้งโปรตีนชื่อ..." -> ให้อธิบายสิ่งที่เกิดขึ้นจริงด้วยคำธรรมดา เช่น "ใช้ยาช่วยปรับวิธีสร้างพลังงานของเม็ดเลือดขาว"
   - "นิ่งไว้ตอนว่าง" / "ตื่นเฉพาะตอนมีเรื่อง" -> ใช้คำปกติ เช่น "พักการใช้ไฟไว้ตอนไม่มีเหตุการณ์ แล้วทำงานเฉพาะตอนที่ตรวจจับเสียงหรือการเคลื่อนไหวได้"
   - "เข้าบ้านเราปี 2027" / "อาจเข้าบ้านเรา" / "กำลังจะเข้าบ้านเรา" -> ใช้คำปกติที่คนพูดจริง เช่น "เตรียมวางขายจริงในปี 2027" หรือ "เตรียมนำมาใช้ในอุปกรณ์ใกล้ตัวภายในปี 2027"
   - "ผู้ผลิตอ้าง..." / "แต่ยังรอการพิสูจน์" / "ยังรอพิสูจน์" -> ห้ามใช้สำนวนคลิกเบตที่พูดให้ความหวังแล้วตบหักล้างตอนท้าย! ให้ระบุสถานะตามความจริงอย่างตรงไปตรงมาและให้เกียรติคนอ่าน เช่น "ผลทดสอบของทีมวิจัยช่วยลดการใช้ไฟได้หลายร้อยเท่า และเตรียมนำไปใส่ในอุปกรณ์จริงปี 2027" หรือ "ขณะนี้เป็นผลสำเร็จในห้องปฏิบัติการ ขั้นต่อไปคือการขยายสเกลทดสอบใช้งานจริง"
   - "ทีเซลล์" / รหัสยีนยากๆ -> เรียกแค่ "เม็ดเลือดขาว" หรือ "ภูมิคุ้มกันของร่างกาย"
2. สรุปเหตุและผล 5 ข้อให้เคลียร์:
   - ข้อ 1 [ปัญหาเดิมที่คนทั่วไปนึกภาพออก]: เดิมทีเรื่องนี้มีข้อจำกัดอะไร?
   - ข้อ 2 [สิ่งที่ทำสำเร็จจริง]: เขาแก้ปัญหานั้นด้วยหลักการอะไร อธิบายให้คนทั่วไปเข้าใจในประโยคเดียว
   - ข้อ 3 [ผลลัพธ์ที่จับต้องได้]: ดีขึ้นกว่าเดิมอย่างไร มีตัวเลขหรือตัวอย่างใช้งานจริงอะไรบ้าง?
   - ข้อ 4 [สถานะปัจจุบันอย่างตรงไปตรงมา]: ตอนนี้อยู่ขั้นงานวิจัยในแล็บ กำลังทดสอบ หรือเตรียมวางขายเมื่อไหร่?
   - ข้อ 5 [ชื่อองค์กร/มหาวิทยาลัยต้นทาง]: ระบุชื่อหน่วยงานวิจัยหรือบริษัทให้แม่นยำ`;

export async function fetchOpenRouterBudgetStatus(
  settings: NewsroomSettings
): Promise<OpenRouterBudgetStatus> {
  const tokenLedger = await loadClaudeTokenLedger();
  const orKey = (settings.openRouterApiKey || "").trim();
  const modelActive =
    settings.claudeModel && settings.claudeModel.includes("opus")
      ? settings.claudeModel
      : OPENROUTER_CLAUDE_FLAGSHIP_MODELS[0];

  if (!orKey) {
    return {
      connected: false,
      limitUsd: 10,
      spendUsd: tokenLedger.totalEstimatedCostUsd,
      remainingUsd: Math.max(0, 10 - tokenLedger.totalEstimatedCostUsd),
      monthlyTokensUsed: tokenLedger.totalTokens,
      monthlyPromptTokens: tokenLedger.totalPromptTokens,
      monthlyCompletionTokens: tokenLedger.totalCompletionTokens,
      generationsCount: tokenLedger.generationsCount,
      modelActive: "gemini-2.5-flash (Fallback)",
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
    const limitUsd = Number(eb.limit_usd ?? d.limit ?? 10);
    const spendUsd = Number(eb.spend_usd ?? d.usage_monthly ?? d.usage ?? 0);
    const remainingUsd = Number(
      eb.remaining_usd ?? d.limit_remaining ?? Math.max(0, limitUsd - spendUsd)
    );

    // Quick 1-token pre-auth check to detect if Key Limit is $10 but OpenRouter Account Prepaid Wallet (settings/credits) is $0!
    let walletCreditsDepleted = false;
    try {
      const probe = await fetch(
        "https://openrouter.ai/api/v1/chat/completions",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${orKey}`,
          },
          body: JSON.stringify({
            model: "anthropic/claude-sonnet-5.6",
            max_tokens: 900,
            messages: [{ role: "user", content: "ok" }],
          }),
          signal: AbortSignal.timeout(4500),
        }
      );
      if (probe.status === 402) {
        walletCreditsDepleted = true;
      }
    } catch {}

    return {
      connected: Boolean(res.ok && d),
      limitUsd,
      spendUsd,
      remainingUsd,
      walletCreditsDepleted,
      resetsAt: eb.resets_at || undefined,
      monthlyTokensUsed: tokenLedger.totalTokens,
      monthlyPromptTokens: tokenLedger.totalPromptTokens,
      monthlyCompletionTokens: tokenLedger.totalCompletionTokens,
      generationsCount: tokenLedger.generationsCount,
      modelActive: walletCreditsDepleted
        ? `${modelActive} (รอเติมเครดิตกระเป๋า OpenRouter)`
        : modelActive,
    };
  } catch (err: any) {
    return {
      connected: false,
      limitUsd: 10,
      spendUsd: tokenLedger.totalEstimatedCostUsd,
      remainingUsd: Math.max(0, 10 - tokenLedger.totalEstimatedCostUsd),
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
  settings: NewsroomSettings,
  options?: { preferFlagshipOpus?: boolean; maxTokens?: number; temperature?: number }
): Promise<LlmCallResult> {
  const orKey = (settings.openRouterApiKey || "").trim();
  const preferOpus = options?.preferFlagshipOpus !== false;
  const maxTokens = options?.maxTokens || 2600;
  const temperature = options?.temperature ?? 0.55;

  if (orKey) {
    const baseList = preferOpus
      ? OPENROUTER_CLAUDE_FLAGSHIP_MODELS
      : OPENROUTER_CLAUDE_DIGEST_MODELS;

    const modelsToTry =
      !preferOpus && settings.claudeModel
        ? [
            settings.claudeModel,
            ...baseList.filter((m) => m !== settings.claudeModel),
          ]
        : baseList;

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
              temperature,
              max_tokens: maxTokens,
              messages: [
                { role: "system", content: systemInstruction },
                { role: "user", content: userPrompt },
              ],
            }),
            signal: AbortSignal.timeout(28000),
          }
        );

        if (res.status === 402) {
          // Check if OpenRouter tells us exact remaining affordable tokens (e.g. end-of-wallet)
          const errJson = await res.json().catch(() => ({}));
          const errMsg = String(errJson?.error?.message || "");
          const affordMatch = /can only afford\s+(\d+)/i.exec(errMsg);
          const affordable = affordMatch ? Number(affordMatch[1]) : 0;
          if (affordable >= 650 && maxTokens > affordable - 20) {
            const retryRes = await fetch(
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
                  temperature,
                  max_tokens: affordable - 20,
                  messages: [
                    { role: "system", content: systemInstruction },
                    { role: "user", content: userPrompt },
                  ],
                }),
                signal: AbortSignal.timeout(25000),
              }
            );
            if (retryRes.ok) {
              const rData = await retryRes.json();
              const rTxt = rData?.choices?.[0]?.message?.content || "";
              if (rTxt.trim()) {
                const pTok = Number(rData?.usage?.prompt_tokens || 0);
                const cTok = Number(rData?.usage?.completion_tokens || 0);
                const tTok = Number(rData?.usage?.total_tokens || pTok + cTok);
                return {
                  text: rTxt,
                  engineUsed: model,
                  promptTokens: pTok,
                  completionTokens: cTok,
                  totalTokens: tTok,
                  costUsd: Number(rData?.usage?.cost || 0),
                };
              }
            }
          }
          continue;
        }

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
              : model.includes("opus")
              ? (pTok * 4 + cTok * 20) / 1_000_000
              : (pTok * 2 + cTok * 10) / 1_000_000;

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
      const genConfig: Record<string, any> = { temperature };
      if (model.startsWith("gemini-3")) {
        genConfig.thinkingConfig = { thinkingLevel: "LOW" };
      }
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: [{ role: "user", parts: [{ text: userPrompt }] }],
            generationConfig: genConfig,
          }),
          signal: AbortSignal.timeout(18000),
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

/**
 * Counts visible horizontal base characters in Thai/English text
 * (excludes Thai combining upper/lower vowels and tone marks \p{M} which don't add horizontal width).
 */
export function countVisibleBaseChars(text: string): number {
  return String(text || "")
    .replace(/\p{M}/gu, "")
    .trim().length;
}

/**
 * Cleans a single cover graphic headline/subheadline line:
 * - Removes polite chat particles ("ครับ", "ค่ะ", "นะครับ", "นะคะ", "แล้วครับ", "เลยครับ")
 * - Removes meta-prefixes ("สรุป", "สรุปข่าว", "ชวนดู", "มาดูกัน")
 * - Removes awkward/bait phrases ("แต่ยังรอการพิสูจน์", "ยังรอพิสูจน์", "ผู้ผลิตอ้าง")
 * - Removes trailing question marks or ellipses pasted from article leads
 */
export function cleanSingleGraphicLine(raw: string, isSubheadline = false): string {
  let s = String(raw || "")
    .replace(/[\r\n]+/g, " ")
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "")
    .replace(/^[•▪▸\-*\d.)]+\s*/, "")
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .trim();

  // Strip leading meta summary words ("สรุปภารกิจ..." -> "ภารกิจ...", "สรุปข่าว..." -> "")
  s = s
    .replace(/^(?:สรุปข่าว|สรุปประเด็น|สรุปเรื่องราว|สรุปเรื่อง|สรุป|ชวนส่อง|ชวนดู|มาดูกันว่า|มาดู)\s*/i, "")
    .trim();

  // Strip polite particles anywhere at the end of clauses or end of line ("แล้วครับ" -> "", "ครับ" -> "")
  s = s
    .replace(/(?:แล้วนะครับ|เลยนะครับ|นะครับ|นะคะ|แล้วครับ|แล้วค่ะ|เลยครับ|เลยค่ะ|ด้วยครับ|ด้วยค่ะ|ครับ|ค่ะ|จ้า)\s*[!?.]*$/gi, "")
    .replace(/\s+ครับ(?=\s|$)/g, "")
    .replace(/\s+ค่ะ(?=\s|$)/g, "")
    .trim();

  // Strip bait-and-switch clauses if they ever sneak in
  s = s
    .replace(/[, ]*(?:แต่ยังรอการพิสูจน์|แต่ยังรอพิสูจน์|ยังรอการพิสูจน์|ยังรอพิสูจน์)\s*$/gi, "")
    .replace(/^ผู้ผลิตอ้าง\s*/i, "")
    .trim();

  if (!isSubheadline) {
    s = s.replace(/[?!…]+$/g, "").trim();
  } else {
    s = s.replace(/[?…]+$/g, "").trim();
  }

  return s.replace(/\s{2,}/g, " ").trim();
}

function needsGraphicHeadlineTightening(
  headlineLines: string[],
  subheadline: string,
  captionBody: string
): boolean {
  if (headlineLines.length < 2 || headlineLines.length > 3) return true;
  const firstCaptionLine = (captionBody.split("\n")[0] || "").trim();

  for (const line of headlineLines) {
    const baseLen = countVisibleBaseChars(line);
    if (baseLen > 20 || baseLen < 4) return true;
    // Detect article-lead / conversational hooks pasted onto graphic
    if (
      /^(?:เคยสงสัย|เคยไหม|รู้ไหม|รู้หรือไม่|เตรียมตัวให้พร้อม|เตรียมตัวพบกับ|หลายคนอาจ)/i.test(
        line
      )
    ) {
      return true;
    }
    if (
      /ครับ|ค่ะ|สรุป|นิ่งไว้ตอนว่าง|ตื่นเฉพาะตอนมีเรื่อง|เข้าบ้านเรา|รอการพิสูจน์|รอพิสูจน์/.test(
        line
      )
    ) {
      return true;
    }
    if (firstCaptionLine && line.length > 14 && firstCaptionLine.includes(line)) {
      return true;
    }
  }

  const subLen = countVisibleBaseChars(subheadline);
  if (!subheadline || subLen > 38 || subLen < 8) return true;
  if (
    /ครับ|ค่ะ|^สรุป|นิ่งไว้ตอนว่าง|เข้าบ้านเรา|รอการพิสูจน์|รอพิสูจน์|ผู้ผลิตอ้าง/.test(
      subheadline
    )
  ) {
    return true;
  }

  return false;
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
    cleanSingleGraphicLine(extractTag("HEADLINE_1"), false),
    cleanSingleGraphicLine(extractTag("HEADLINE_2"), false),
    cleanSingleGraphicLine(extractTag("HEADLINE_3"), false),
  ].filter(Boolean);

  const subheadline = cleanSingleGraphicLine(extractTag("SUBHEADLINE"), true);

  // Preserve Claude's natural human paragraph breaks (\n\n), strip bullet markers, fix stray English connector glitches & strip ANY raw URLs
  let captionBodyFormatted = extractTag("CAPTION")
    .replace(/\r\n/g, "\n")
    .replace(/\u2028|\u2029/g, "\n")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/([\u0E00-\u0E7F])\s+and\s+([\u0E00-\u0E7F])/gi, "$1 และ $2")
    .replace(/([\u0E00-\u0E7F])\s+or\s+([\u0E00-\u0E7F])/gi, "$1 หรือ $2")
    .replace(/([\u0E00-\u0E7F])\s+with\s+([\u0E00-\u0E7F])/gi, "$1 กับ $2")
    .split("\n")
    .map((line) => line.replace(/^\s*(?:[•▪▸\-*]|(?:\d+[.)]))\s+/, "").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  // Strip any accidental credit/hashtag lines inside CAPTION so we append them cleanly once
  captionBodyFormatted = captionBodyFormatted
    .split("\n")
    .filter((line) => {
      const t = line.trim();
      if (/^ภาพและข้อมูล|^ที่มา\s*:|^อ้างอิง\s*:|^ข้อมูลจาก\s*:/i.test(t))
        return false;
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
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .split(/[\s,]+/)
    .map((t) => t.replace(/^#+/, "").replace(/[^A-Za-z0-9_\u0E00-\u0E7F]/g, "").trim())
    .filter(Boolean)
    .map((t) => `#${t}`)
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

/**
 * Normalizes verbose RSS source names / URLs into a clean, natural Website / Publication Name
 * (NO URLs attached, so Facebook never throttles organic reach!).
 * e.g. "Fast Company — Innovation & Business Design" -> "Fast Company"
 *      "MIT News (Massachusetts Institute of Technology)" -> "MIT News"
 *      "ScienceDaily — Health, Skin & Longevity Research" -> "ScienceDaily"
 */
export function formatCleanWebsiteSourceName(
  sourceName: string,
  photoCredit?: string,
  sourceUrl?: string
): string {
  const raw = (sourceName || photoCredit || "").trim();
  if (raw) {
    const cleaned = raw
      .split(/\s*[—–|]\s*/)[0]
      .replace(/\s*\([^)]*\)\s*/g, "")
      .replace(/\s+Health$|\s+Agriculture$|\s+Startups$/i, "")
      .trim();
    if (cleaned) return cleaned;
  }

  if (sourceUrl) {
    try {
      const host = new URL(sourceUrl).hostname.replace(/^www\./i, "");
      if (host.includes("fastcompany")) return "Fast Company";
      if (host.includes("ieee.org")) return "IEEE Spectrum";
      if (host.includes("mit.edu")) return "MIT News";
      if (host.includes("harvard.edu")) return "Harvard Gazette";
      if (host.includes("sciencedaily")) return "ScienceDaily";
      if (host.includes("foodnavigator")) return "FoodNavigator";
      if (host.includes("nutraingredients")) return "NutraIngredients";
      return host;
    } catch {}
  }
  return "แหล่งข่าวต่างประเทศ";
}

/**
 * Strips any existing URLs from a stored caption and standardizes the source credit line
 * to clean website-only format ("ที่มา: <WebsiteName>") with zero external links!
 */
export function sanitizeCaptionRemoveAllLinks(params: {
  captionText: string;
  sourceName: string;
  photoCredit?: string;
  sourceUrl?: string;
  isMonthlyHighlights?: boolean;
}): string {
  if (params.isMonthlyHighlights) {
    const cleanedLines = String(params.captionText || "")
      .replace(/\r\n/g, "\n")
      .split("\n")
      .filter((line) => !/^👉\s*อ่านข่าวเต็ม\s*:/i.test(line.trim()))
      .map((line) =>
        line
          .replace(/https?:\/\/\S+/gi, "")
          .replace(/\s*-{4,}\s*/g, "")
          .replace(/^(\d+\.\s*)💡\s*/, "$1")
          .trimEnd()
      );

    let body = cleanedLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    if (!/ที่มา\s*:/i.test(body)) {
      const hashIdx = body.lastIndexOf("\n#STeP");
      const creditLine =
        "ที่มา: เพจอุทยานวิทยาศาสตร์และเทคโนโลยี มหาวิทยาลัยเชียงใหม่ (CMU STeP)";
      if (hashIdx > 0) {
        body = `${body.slice(0, hashIdx).trim()}\n\n${creditLine}\n${body
          .slice(hashIdx + 1)
          .trim()}`;
      } else {
        body = `${body}\n\n${creditLine}`;
      }
    }
    return body;
  }

  const webName = formatCleanWebsiteSourceName(
    params.sourceName,
    params.photoCredit,
    params.sourceUrl
  );

  const lines = String(params.captionText || "")
    .replace(/\r\n/g, "\n")
    .replace(/\u2028|\u2029/g, "\n")
    .split("\n")
    .filter((line) => {
      const t = line.trim();
      // Drop standalone URL lines like "(https://news.mit.edu/...)"
      if (/^\(?https?:\/\/[^\s)]+\)?$/i.test(t)) return false;
      return true;
    })
    .map((line) => {
      const t = line.trim();
      if (/^(?:ภาพและข้อมูลต้นฉบับ|ภาพและข้อมูล|ที่มา)\s*:/i.test(t)) {
        return `ที่มา: ${webName}`;
      }
      return line.replace(/\s*\(https?:\/\/[^)]+\)/gi, "").replace(/https?:\/\/\S+/gi, "").trimEnd();
    });

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function assembleFinalHumanCaption(params: {
  captionBodyFormatted: string;
  topicHashtags: string[];
  photoCredit: string;
  sourceName: string;
  sourceUrl?: string;
}): string {
  const webName = formatCleanWebsiteSourceName(
    params.sourceName,
    params.photoCredit,
    params.sourceUrl
  );
  // ZERO external links anywhere in caption (protects Facebook organic reach 100%)
  const creditLine = `ที่มา: ${webName}`;

  const customTags =
    params.topicHashtags.length > 0
      ? params.topicHashtags.slice(0, 3)
      : ["#นวัตกรรม", "#เทคโนโลยี", "#ความรู้รอบตัว"];

  const hashtagLine = [...MANDATORY_STEP_HASHTAGS, ...customTags].join(" ");

  return `${params.captionBodyFormatted}\n\n${creditLine}\n${hashtagLine}`;
}

function isPureScienceOrClinicalStory(text: string): boolean {
  return /\b(cancer|tumor|tumour|leukemia|chemotherapy|immunotherapy|oncology|t-cell|t cell|white blood cell|alzheimer|parkinson|stroke|surgery|quantum|astronomy|galaxy|black hole|mars|moon|eclipse|nasa|nuclear fusion|neuromorphic)\b/i.test(
    text
  );
}

/**
 * Guarantees ultra-crisp, magazine-cover graphic headlines (8-16 visible base chars per line,
 * zero "ครับ/ค่ะ", zero "สรุป", zero pasted article sentences) via a fast Claude Opus micro-pass if needed.
 */
async function ensureCrispCoverHeadlines(params: {
  headlineLines: string[];
  subheadline: string;
  captionBody: string;
  digestNotes: string;
  settings: NewsroomSettings;
}): Promise<{
  headlineLines: string[];
  subheadline: string;
  addPromptTokens: number;
  addCompletionTokens: number;
  addTotalTokens: number;
  addCostUsd: number;
}> {
  if (
    !needsGraphicHeadlineTightening(
      params.headlineLines,
      params.subheadline,
      params.captionBody
    )
  ) {
    return {
      headlineLines: params.headlineLines,
      subheadline: params.subheadline,
      addPromptTokens: 0,
      addCompletionTokens: 0,
      addTotalTokens: 0,
      addCostUsd: 0,
    };
  }

  const sys = `คุณคือ Art Director & Headline Editor มือหนึ่งสไตล์ปกข่าว The Standard
หน้าที่เดียวของคุณคือเขียน "คำพาดหัวบนภาพกราฟิก 3 บรรทัด + พาดหัวรอง 1 บรรทัด" ให้สั้น คม กระชับ อ่านปราดเดียว 2 วินาทีเข้าใจทันที:
1. HEADLINE_1, HEADLINE_2, HEADLINE_3:
   - แต่ละบรรทัดต้องสั้นกระชับมาก ยาวเพียง 10-16 ตัวอักษรเท่านั้น (ห้ามเกิน 18 ตัวอักษรเด็ดขาด!)
   - เป็นภาษาพาดหัวปก (Cover Headline) ที่หนักแน่น ชัดเจน ไม่นำประโยคเกริ่นในบทความมาวางตรงๆ
   - ห้ามมีคำลงท้าย "ครับ", "ค่ะ", "นะ", "แล้วครับ" บนภาพเด็ดขาด!
   - ห้ามมีคำว่า "สรุป", "ชวนดู", "เคยสงสัยไหม", "เตรียมตัวให้พร้อม", "นิ่งไว้ตอนว่าง", "เข้าบ้านเรา", "รอการพิสูจน์" เด็ดขาด!
2. SUBHEADLINE:
   - วลีขยายใจความสำคัญ 1 บรรทัดสั้นๆ ยาว 18-30 ตัวอักษร (ห้ามขึ้นต้นด้วยคำว่า "สรุป" ห้ามมีคำว่า "ครับ/ค่ะ" และห้ามใช้คำหักล้างคลิกเบตอย่าง "ผู้ผลิตอ้าง... แต่ยังรอการพิสูจน์")

ตัวอย่างที่ถูกต้องยอดเยี่ยม:
- ตัวอย่าง 1 (ข่าวอวกาศ NASA 2027):
<HEADLINE_1>ปีทองอวกาศ 2027</HEADLINE_1>
<HEADLINE_2>มนุษย์กลับดวงจันทร์</HEADLINE_2>
<HEADLINE_3>ในรอบกว่า 50 ปี</HEADLINE_3>
<SUBHEADLINE>จับตาภารกิจใหญ่ NASA และสุริยุปราคาแห่งศตวรรษ</SUBHEADLINE>

- ตัวอย่าง 2 (ข่าวชิปเลียนแบบสมอง):
<HEADLINE_1>ชิปเลียนแบบสมองคน</HEADLINE_1>
<HEADLINE_2>ทำงานจบในตัวเครื่อง</HEADLINE_2>
<HEADLINE_3>ประหยัดไฟกว่าร้อยเท่า</HEADLINE_3>
<SUBHEADLINE>อุปกรณ์อัจฉริยะยุคใหม่ แบตอึดขึ้นโดยไม่ต้องต่อเน็ต</SUBHEADLINE>

- ตัวอย่าง 3 (ข่าวบทเรียนใช้ AI ทำงาน):
<HEADLINE_1>บทเรียนใช้ AI ทำงาน</HEADLINE_1>
<HEADLINE_2>ตอบมั่นใจแต่ข้อมูลพลาด</HEADLINE_2>
<HEADLINE_3>ทำคดีจริงเสียหายในศาล</HEADLINE_3>
<SUBHEADLINE>เหตุการณ์จริงปีนี้ เตือนใจคนทำงานต้องตรวจทานทุกครั้ง</SUBHEADLINE>`;

  const user = `สรุปใจความข่าว:
${params.digestNotes}

พาดหัวเดิมที่ยาวหรือยังไม่กระชับ:
${params.headlineLines.join(" / ")} (รอง: ${params.subheadline})

เขียนใหม่ให้สั้น คม กระชับตรงตามกฎเหล็ก ส่งเฉพาะแท็ก:
<HEADLINE_1>...</HEADLINE_1>
<HEADLINE_2>...</HEADLINE_2>
<HEADLINE_3>...</HEADLINE_3>
<SUBHEADLINE>...</SUBHEADLINE>`;

  try {
    const res = await callClaudeOrFallback(sys, user, params.settings, {
      preferFlagshipOpus: true,
      maxTokens: 450,
      temperature: 0.4,
    });
    const extract = (tag: string) => {
      const m = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i").exec(
        res.text
      );
      return m?.[1]?.trim() || "";
    };
    const hLines = [
      cleanSingleGraphicLine(extract("HEADLINE_1"), false),
      cleanSingleGraphicLine(extract("HEADLINE_2"), false),
      cleanSingleGraphicLine(extract("HEADLINE_3"), false),
    ].filter(Boolean);
    const sub = cleanSingleGraphicLine(extract("SUBHEADLINE"), true);

    if (hLines.length >= 2) {
      return {
        headlineLines: hLines,
        subheadline: sub || params.subheadline,
        addPromptTokens: res.promptTokens,
        addCompletionTokens: res.completionTokens,
        addTotalTokens: res.totalTokens,
        addCostUsd: res.costUsd,
      };
    }
  } catch {}

  return {
    headlineLines: params.headlineLines,
    subheadline: params.subheadline,
    addPromptTokens: 0,
    addCompletionTokens: 0,
    addTotalTokens: 0,
    addCostUsd: 0,
  };
}

/**
 * Multimodal AI Vision Focal-Point Analyzer:
 * Detects the exact primary visual subject center (cx%, cy%) and span (span%) in the real press photograph
 * so `buildStepArtworkHtml` frames the key object (e.g., microchip on fingertip, eclipse sun, product, face)
 * right in the center of the clear visual window instead of clipping it into a corner!
 * Returns format `"focal:CX,CY,SPAN"` (e.g. `"focal:24,20,25"`).
 */
function detectActualImageMime(buf: Buffer, fallbackMime?: string): string {
  if (buf.length >= 12) {
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return "image/jpeg";
    }
    if (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    ) {
      return "image/png";
    }
    if (
      buf.slice(0, 4).toString("ascii") === "RIFF" &&
      buf.slice(8, 12).toString("ascii") === "WEBP"
    ) {
      return "image/webp";
    }
  }
  return fallbackMime && fallbackMime.startsWith("image/")
    ? fallbackMime
    : "image/jpeg";
}

export async function detectPhotoSubjectFocalSpec(params: {
  imageBuffer: Buffer;
  imageMimeType: string;
  articleTitle: string;
  settings: NewsroomSettings;
}): Promise<string> {
  const trueMime = detectActualImageMime(
    params.imageBuffer,
    params.imageMimeType
  );
  const b64 = params.imageBuffer.toString("base64");
  const dataUri = `data:${trueMime};base64,${b64}`;
  const visionPrompt = `Analyze this news photograph for the article "${params.articleTitle}".
Find the SINGLE most important focal hero object itself (for example: lock tightly onto the microchip itself rather than the whole finger/hand; lock onto the glowing solar eclipse sun itself; lock onto the product/device or primary face).
Return ONLY valid JSON with integers 0-100:
{"cx": <exact horizontal center of that focal object 0=left..100=right>, "cy": <exact vertical center of that focal object 0=top..100=bottom>, "span": <tight width/height % of just that focal object 10..90>}
No markdown, no explanation.`;

  const parseFocalJson = (raw: string): string | null => {
    const m = /\{[\s\S]*?\}/.exec(raw || "");
    if (!m) return null;
    try {
      const obj = JSON.parse(m[0]);
      const cx = Math.min(92, Math.max(8, Math.round(Number(obj.cx))));
      const cy = Math.min(90, Math.max(8, Math.round(Number(obj.cy))));
      const span = Math.min(
        90,
        Math.max(12, Math.round(Number(obj.span || 35)))
      );
      if (!Number.isNaN(cx) && !Number.isNaN(cy)) {
        return `focal:${cx},${cy},${span}`;
      }
    } catch {}
    return null;
  };

  // 1. Primary: Claude Vision on OpenRouter (Sonnet 5.6 -> Haiku 5.5, ~$0.00003/image, ultra-accurate spatial grounding!)
  const orKey = (params.settings.openRouterApiKey || "").trim();
  if (orKey) {
    for (const vModel of [
      "anthropic/claude-sonnet-5.6",
      "anthropic/claude-haiku-5.5",
    ]) {
      try {
        const res = await fetch(
          "https://openrouter.ai/api/v1/chat/completions",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${orKey}`,
              "HTTP-Referer": "https://ccteam.vercel.app",
              "X-Title": "CMU STeP AI Vision Focal Framing",
            },
            body: JSON.stringify({
              model: vModel,
              temperature: 0.1,
              max_tokens: 90,
              messages: [
                {
                  role: "user",
                  content: [
                    { type: "text", text: visionPrompt },
                    { type: "image_url", image_url: { url: dataUri } },
                  ],
                },
              ],
            }),
            signal: AbortSignal.timeout(10000),
          }
        );
        if (!res.ok) continue;
        const data = await res.json();
        const txt = data?.choices?.[0]?.message?.content || "";
        const parsed = parseFocalJson(txt);
        if (parsed) return parsed;
      } catch {}
    }
  }

  // 2. Secondary: Gemini 3 Flash Vision
  const geminiKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    "";
  if (geminiKey) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${geminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [
                  { text: visionPrompt },
                  {
                    inlineData: {
                      mimeType: trueMime,
                      data: b64,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.1,
              thinkingConfig: { thinkingLevel: "LOW" },
            },
          }),
          signal: AbortSignal.timeout(9000),
        }
      );
      if (res.ok) {
        const data = await res.json();
        const txt =
          data?.candidates?.[0]?.content?.parts
            ?.map((p: any) => p.text || "")
            .join("") || "";
        const parsed = parseFocalJson(txt);
        if (parsed) return parsed;
      }
    } catch {}
  }

  return "focal:50,35,50";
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
      "เล่าข่าววิทยาศาสตร์ การแพทย์ อวกาศ หรือเทคโนโลยีใหม่ของโลกให้เป็นเรื่องเดียวที่อ่านสนุก เข้าใจทะลุปรุโปร่ง เห็นภาพเหตุและผลชัดเจนว่าเดิมติดปัญหาอะไร ค้นพบอะไร และจะเปลี่ยนอนาคตผู้คนอย่างไร",
    cosmetic_health_food: pureScienceMode
      ? "เล่าเรื่องงานวิจัยสุขภาพและการแพทย์ชิ้นนี้ให้เข้าใจง่าย ลึกซึ้ง และต่อเนื่องเป็นเนื้อเดียวกันตั้งแต่ต้นจนจบ ให้คนอ่านเข้าใจกลไกและความหวังใหม่ของการรักษาอย่างชัดเจน (ห้ามฝืนโยงเข้าการทำแบรนด์สินค้าหรือขายของเด็ดขาด)"
      : "เล่าเรื่องนวัตกรรมด้านสุขภาพ อาหาร สารสกัดธรรมชาติ หรือสกินแคร์ให้เห็นภาพชัดเจน แล้วเชื่อมมุมมองอย่างเป็นธรรมชาติว่าธุรกิจหรือผู้ประกอบการบ้านเรานำแนวคิดนี้ไปต่อยอดสร้างมูลค่าอย่างไรได้บ้าง",
    agritech_value:
      "เล่าเรื่องนวัตกรรมการเกษตร การลดต้นทุน หรือการแปรรูปผลผลิตให้เห็นภาพกลไกและผลลัพธ์ชัดเจน พร้อมชวนมองต่ออย่างเป็นธรรมชาติว่าเกษตรกรหรือผู้ประกอบการบ้านเราหยิบแนวคิดนี้ไปปรับใช้อย่างไรได้บ้าง",
    regional_economy:
      "เล่าเทรนด์เศรษฐกิจ พฤติกรรมผู้บริโภคยุคใหม่ หรือโอกาสค้าขายให้เข้าใจที่มาที่ไปชัดเจน เชื่อมโยงให้เห็นภาพว่าธุรกิจในเชียงใหม่และภาคเหนือปรับตัวรับโอกาสนี้ได้อย่างไร",
    startup_playbook:
      "เล่ากรณีศึกษาหรือแนวคิดการทำงาน การทำธุรกิจ หรือการใช้เทคโนโลยีอย่างรู้เท่าทันให้เข้าใจแก่นของเรื่องแบบรวดเดียวจบ อ่านแล้วได้ข้อคิดไปปรับใช้จริง",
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
      ? `\n- หากเนื้อหาเกี่ยวกับการพัฒนาสินค้า อาหาร สารสกัด หรือต่อยอดงานวิจัยสู่ธุรกิจโดยตรง สามารถแตะประโยคชวนคุยกับทีม STeP มช. แบบสุภาพเนียนๆ 1 ประโยคก่อนคำถามปิดท้ายได้ (แต่ถ้าเนื้อหาเป็นกรณีศึกษาทั่วไปที่ไม่เกี่ยวกับการทำผลิตภัณฑ์วิจัย ไม่ต้องใส่เด็ดขาด)`
      : `\n- ห้ามใส่ประโยคขายบริการหรือชวนทำแบรนด์สินค้ากับ STeP เด็ดขาด ให้จบด้วยแง่มุมและคำถามชวนคิดที่ตรงกับเนื้อหาหลักของข่าวนี้ 100%`;

  const recentBlock =
    recentHeadlines.length > 0
      ? `\nหัวข้อที่เคยลงไปแล้ว (ห้ามเล่าซ้ำประเด็นเดิม):\n- ${recentHeadlines
          .slice(0, 12)
          .join("\n- ")}`
      : "";

  return `คุณคือคอลัมนิสต์และนักเล่าเรื่องชาวไทยมืออาชีพของเพจ "อุทยานวิทยาศาสตร์และเทคโนโลยี มหาวิทยาลัยเชียงใหม่ (CMU STeP)"
จุดเด่นของคุณคือการใช้ภาษาไทยที่เป็นธรรมชาติเหมือนมนุษย์ตัวจริงพูดคุยเล่าเรื่องที่น่าทึ่งให้เพื่อนฟัง — สละสลวย สุภาพ กระชับ ชัดเจน อ่านรวดเดียวเข้าใจทันทีโดยไม่ต้องแปลไทยเป็นไทย

โจทย์ของโพสต์นี้ (${slot === "morning" ? "รอบเช้า 08:30 น." : "รอบค่ำ 20:30 น."}):
${pillarGuide[pillar]}

กฎเหล็กแยกชัดเจนระหว่าง "1. คำพาดหัวบนภาพกราฟิก" กับ "2. เนื้อหาแคปชันโพสต์" (ห้ามปนกันเด็ดขาด!):

【ส่วนที่ 1: กฎเหล็กคำพาดหัวบนภาพกราฟิก (HEADLINE_1..3 และ SUBHEADLINE)】
- ต้องเป็น "ภาษาพาดหัวปก (Cover Headline)" แบบ The Standard ที่สั้น คม กระชับ อ่านจบใน 2 วินาที!
- ห้ามนำประโยคเกริ่นนำหรือประโยคจากบทความมาวางบนกราฟิกตรงๆ เด็ดขาด! (เช่น ห้ามขึ้นต้นบนภาพว่า "เคยสงสัยไหมว่า...", "เตรียมตัวให้พร้อม...", "เตรียมตัวพบกับ...")
- ห้ามมีคำลงท้าย "ครับ", "ค่ะ", "นะครับ", "แล้วครับ" บนภาพกราฟิกเด็ดขาด!
- ห้ามมีคำว่า "สรุป" (เช่น "สรุปภารกิจ...") บนภาพกราฟิกเด็ดขาด!
- ความยาวพาดหัวหลัก (HEADLINE_1, HEADLINE_2, HEADLINE_3): แต่ละบรรทัดสั้นกระชับเพียง 10-16 ตัวอักษรเท่านั้น (ห้ามเกิน 18 ตัวอักษรต่อบรรทัด เพื่อให้อักษรบนภาพใหญ่เต็มตา ไม่เบียดยาวเป็นพรืด)
- ความยาวพาดหัวรอง (SUBHEADLINE): วลีขยายใจความสำคัญ 1 บรรทัด สั้นคม 18-30 ตัวอักษร
- ตัวอย่างพาดหัวบนภาพที่ถูกต้อง:
  * ข่าวอวกาศ 2027 -> HEADLINE_1: "ปีทองอวกาศ 2027" / HEADLINE_2: "มนุษย์กลับดวงจันทร์" / HEADLINE_3: "ในรอบกว่า 50 ปี" / SUBHEADLINE: "จับตาภารกิจใหญ่ NASA และสุริยุปราคาแห่งศตวรรษ"
  * ข่าวชิปเลียนแบบสมอง -> HEADLINE_1: "ชิปเลียนแบบสมองคน" / HEADLINE_2: "ทำงานจบในตัวเครื่อง" / HEADLINE_3: "ประหยัดไฟกว่าร้อยเท่า" / SUBHEADLINE: "อุปกรณ์อัจฉริยะยุคใหม่ แบตอึดขึ้นโดยไม่ต้องต่อเน็ต"

【ส่วนที่ 2: กฎเหล็กเนื้อหาแคปชันโพสต์ (CAPTION)】
1. ย่อหน้าเปิดโพสต์ (1-2 บรรทัดแรก): เปิดเรื่องให้น่าสนใจ กระชับ ได้ใจความทันที ชวนให้คนอยากอ่านต่อ
2. ภาษาคนไทยคุยกันจริง อ่านลื่นไหลเป็นธรรมชาติ 100%:
   - ห้ามใช้คำประดิษฐ์แปลกๆ หรือคำแปลแปร่งๆ ที่คนไทยไม่พูดกัน เช่น ห้ามใช้คำว่า "นิ่งไว้ตอนว่าง", "ตื่นเฉพาะตอนมีเรื่อง", "เข้าบ้านเราปี 2027", "อาจเข้าบ้านเรา", "กำลังจะเข้าบ้านเรา" (ให้ใช้คำธรรมชาติ เช่น "เตรียมวางจำหน่ายจริงในปี 2027" หรือ "เตรียมนำมาใช้กับอุปกรณ์ใกล้ตัวในปี 2027"), "ปิดโปรตีน", "เปิดโปรตีน", "และทีมที่ร่วมกันศึกษา"
   - ห้ามใช้สำนวนคลิกเบตที่พูดให้ความหวังแล้วหักล้างตอนท้าย เช่น ห้ามเขียนว่า "ผู้ผลิตอ้าง... แต่ยังรอการพิสูจน์" หรือ "ยังรอพิสูจน์" เด็ดขาด! ให้เล่าข้อเท็จจริงและขั้นตอนปัจจุบันอย่างตรงไปตรงมาและน่าเชื่อถือ
   - ย่อหน้าสั้นๆ อ่านสบายตา ย่อหน้าละ 2-3 บรรทัด (รวม 4-5 ย่อหน้า ประมาณ 10-12 บรรทัด)
3. ห้ามทำเป็นหัวข้อย่อย (ห้ามใช้ •, -, 1., 2. เด็ดขาด!) และห้ามแปะลิงก์ URL ใดๆ ในเนื้อหาโพสต์เด็ดขาด (ระบบจะใส่ชื่อเว็บไซต์ที่มาให้เองด้านล่าง)${softTieInRule}

- HASHTAGS: แฮชแท็กคำไทยเข้าใจง่ายเฉพาะเรื่องนั้น 3 คำ (ห้ามซ้ำกับ #STeP #CMUSTeP #MakeInnovationSimple #มช #CMU)${recentBlock}

ส่งคำตอบตามแท็กนี้เท่านั้น:
<HEADLINE_1>...</HEADLINE_1>
<HEADLINE_2>...</HEADLINE_2>
<HEADLINE_3>...</HEADLINE_3>
<SUBHEADLINE>...</SUBHEADLINE>
<CAPTION>
(เนื้อหาความเรียงภาษาพูดคนไทยที่สุภาพ สละสลวย เข้าใจง่ายที่สุด 4-5 ย่อหน้าสั้นๆ ห้ามมีข้อย่อย • และห้ามมีลิงก์ URL)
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

  // Pass 1 (Claude Sonnet 5.6): Digest English source into crystal-clear everyday Thai notes
  const digestPrompt = `ข่าวต้นน้ำภาษาอังกฤษ:
- แหล่งที่มา: ${formatCleanWebsiteSourceName(article.sourceName, article.photoCredit, article.sourceUrl)}
- หัวข้อข่าว: ${article.title}
- สาระสำคัญ: ${article.summary}
- รายละเอียดเต็ม:
${article.fullBodyExcerpt}

กรุณาถอดความหมายของข่าวนี้ออกมาเป็น "บันทึกความเข้าใจภาษาคนไทยธรรมดา 5 ข้อ" โดยห้ามแปลตามรูปประโยคภาษาอังกฤษ และแปลงศัพท์เทคนิคทั้งหมดให้คนทั่วไปเข้าใจได้ทันที`;

  const pass1 = await callClaudeOrFallback(
    NATIVE_THAI_DIGEST_SYSTEM_PROMPT,
    digestPrompt,
    settings,
    { preferFlagshipOpus: false, maxTokens: 900, temperature: 0.4 }
  );

  // Pass 2 (Flagship Claude Opus 5.6): Craft crisp cover graphic headline + warm, natural Thai social storytelling
  const pass2Prompt = `นำ "บันทึกความเข้าใจ" ด้านล่างนี้ ไปเขียนเป็นพาดหัวปกกราฟิกและแคปชันโพสต์โซเชียลภาษาคนไทยที่เป็นธรรมชาติและอ่านเข้าใจง่ายที่สุด:

บันทึกความเข้าใจของข่าวนี้:
${pass1.text}

ตรวจทานอย่างเข้มงวดก่อนส่งคำตอบ:
1. บนกราฟิก (HEADLINE_1..3 และ SUBHEADLINE):
   - สั้น คม กระชับ (HEADLINE บรรทัดละ 10-16 ตัวอักษร • SUBHEADLINE 18-30 ตัวอักษร)
   - ห้ามมีคำว่า "ครับ", "ค่ะ", "สรุป" บนภาพกราฟิกเด็ดขาด!
   - ห้ามก๊อปปี้ประโยคจากบทความมาวางบนกราฟิกตรงๆ!
2. ในแคปชัน (CAPTION):
   - ภาษาคนไทยคุยกันจริง สุภาพ สละสลวย อ่านรวดเดียวเข้าใจทะลุปรุโปร่ง
   - ห้ามใช้คำแปร่งๆ ที่คนไม่พูดกัน (เช่น "นิ่งไว้ตอนว่าง", "เข้าบ้านเราปี 2027", "ยังรอการพิสูจน์", "ผู้ผลิตอ้าง", "ปิดโปรตีน")
   - ห้ามทำข้อย่อย • และห้ามมีลิงก์ URL ใดๆ
ส่งคืนเฉพาะแท็ก <HEADLINE_1> ถึง <HASHTAGS> เท่านั้น`;

  const pass2 = await callClaudeOrFallback(sysPrompt, pass2Prompt, settings, {
    preferFlagshipOpus: true,
    maxTokens: 1450,
    temperature: 0.55,
  });
  const parsed = parseTaggedEditorialOutput(pass2.text);

  if (!parsed.headlineLines.length || !parsed.captionBodyFormatted) {
    throw new Error("Claude ส่งข้อมูลพาดหัวหรือเนื้อหาข่าวไม่ครบถ้วน");
  }

  // Pass 3 Guard (runs ONLY if any graphic line is still >20 base chars or has forbidden cover words)
  const tightened = await ensureCrispCoverHeadlines({
    headlineLines: parsed.headlineLines,
    subheadline: parsed.subheadline,
    captionBody: parsed.captionBodyFormatted,
    digestNotes: pass1.text,
    settings,
  });

  const totalPromptTokens =
    pass1.promptTokens + pass2.promptTokens + tightened.addPromptTokens;
  const totalCompletionTokens =
    pass1.completionTokens +
    pass2.completionTokens +
    tightened.addCompletionTokens;
  const totalTokens =
    pass1.totalTokens + pass2.totalTokens + tightened.addTotalTokens;
  const estimatedCostUsd = Number(
    (pass1.costUsd + pass2.costUsd + tightened.addCostUsd).toFixed(6)
  );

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
    headlineLines: tightened.headlineLines,
    subheadline: tightened.subheadline,
    captionText,
    engineUsed: pass2.engineUsed,
    promptTokens: totalPromptTokens,
    completionTokens: totalCompletionTokens,
    totalTokens: totalTokens,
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

  const digestPrompt = `ข่าวต้นน้ำภาษาอังกฤษ:
- แหล่งที่มา: ${formatCleanWebsiteSourceName(params.sourceName, params.photoCredit, params.sourceUrl)}
- หัวข้อ: ${params.sourceTitle}
- สรุป: ${params.sourceSummary}${fullDetailBlock}

กรุณาถอดความหมายของข่าวนี้ออกมาเป็น "บันทึกความเข้าใจภาษาคนไทยธรรมดา 5 ข้อ" โดยห้ามแปลตามรูปประโยคภาษาอังกฤษ และแปลงศัพท์เทคนิคทั้งหมดให้คนทั่วไปเข้าใจได้ทันที`;

  const pass1 = await callClaudeOrFallback(
    NATIVE_THAI_DIGEST_SYSTEM_PROMPT,
    digestPrompt,
    params.settings,
    { preferFlagshipOpus: false, maxTokens: 900, temperature: 0.4 }
  );

  const pass2Prompt = `ผู้ตรวจอนุมัติสั่งปรับแก้โพสต์ดังนี้:
คำสั่งแก้ไขจากผู้ตรวจ: "${params.feedbackInstruction}"

บันทึกความเข้าใจของข่าวนี้ (เขียนใหม่ด้วยภาษาคนไทยที่เป็นธรรมชาติและเข้าใจง่ายที่สุด):
${pass1.text}

ตรวจทานอย่างเข้มงวดก่อนส่งคำตอบ:
- บนกราฟิก (HEADLINE_1..3 บรรทัดละ 10-16 ตัวอักษร, SUBHEADLINE 18-30 ตัวอักษร): ห้ามมีคำว่า "ครับ", "ค่ะ", "สรุป" และห้ามเอาประโยคบทความมาวางตรงๆ
- ในแคปชัน: ใช้ภาษาพูดคนไทยที่สุภาพ สละสลวย เข้าใจง่าย ห้ามใช้คำแปร่งๆ ("นิ่งไว้ตอนว่าง", "เข้าบ้านเรา", "ยังรอการพิสูจน์", "ผู้ผลิตอ้าง", "ปิดโปรตีน") ห้ามทำข้อย่อย • และห้ามมีลิงก์ URL
ส่งคืนเฉพาะแท็ก <HEADLINE_1> ถึง <HASHTAGS> เท่านั้น`;

  const pass2 = await callClaudeOrFallback(
    sysPrompt,
    pass2Prompt,
    params.settings,
    { preferFlagshipOpus: true, maxTokens: 1450, temperature: 0.55 }
  );
  const parsed = parseTaggedEditorialOutput(pass2.text);

  const tightened = await ensureCrispCoverHeadlines({
    headlineLines: parsed.headlineLines.length
      ? parsed.headlineLines
      : params.currentHeadlineLines.map((l) => cleanSingleGraphicLine(l, false)),
    subheadline:
      parsed.subheadline ||
      cleanSingleGraphicLine(params.currentSubheadline, true),
    captionBody: parsed.captionBodyFormatted,
    digestNotes: pass1.text,
    settings: params.settings,
  });

  const totalPromptTokens =
    pass1.promptTokens + pass2.promptTokens + tightened.addPromptTokens;
  const totalCompletionTokens =
    pass1.completionTokens +
    pass2.completionTokens +
    tightened.addCompletionTokens;
  const totalTokens =
    pass1.totalTokens + pass2.totalTokens + tightened.addTotalTokens;
  const totalCostUsd = Number(
    (pass1.costUsd + pass2.costUsd + tightened.addCostUsd).toFixed(6)
  );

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
    headlineLines: tightened.headlineLines,
    subheadline: tightened.subheadline,
    captionText,
    engineUsed: pass2.engineUsed,
    promptTokens: totalPromptTokens,
    completionTokens: totalCompletionTokens,
    totalTokens,
    estimatedCostUsd: totalCostUsd,
  };
}

/**
 * Generates crisp, natural Thai 1-line Titles & 1-line Hooks for 3 scouted candidate topics
 * so the approver can select their favorite topic in Telegram BEFORE rendering artwork or voiceover!
 */
export async function summarizeCandidateTopicsForTelegramMenu(params: {
  rawCandidates: Array<{
    titleEn: string;
    summaryEn: string;
    sourceName: string;
    photoCredit: string;
    sourceUrl: string;
    imageUrl: string;
    pillar: ContentPillarKey;
  }>;
  mediaFormat: NewsroomMediaFormat;
  settings: NewsroomSettings;
}): Promise<TopicCandidateOption[]> {
  const sys = `คุณคือบรรณาธิการข่าววิทยาศาสตร์ เทคโนโลยี และนวัตกรรมของ CMU STeP
หน้าที่ของคุณคือเขียน "ชื่อประเด็นข่าวภาษาไทยสั้นคมเข้าใจง่าย" และ "คำอธิบายจุดน่าสนใจ 1 ประโยคสั้นๆ" ให้ผู้บริหารกดเลือกหัวข้อก่อนสั่งผลิตจริง (${
    params.mediaFormat === "video"
      ? "สำหรับทำคลิปวิดีโอสั้น 30 วินาทีให้ความรู้ประชาชน"
      : "สำหรับทำภาพข่าวและบทความโพสต์หน้าเพจ"
  })
ใช้ภาษาคนไทยธรรมดาที่อ่านปุ๊บเข้าใจทันที ไม่ใช้ศัพท์เทคนิคแปลตรงตัว`;

  const listPrompt = params.rawCandidates
    .map(
      (c, idx) =>
        `[ข่าว ${idx + 1}] (${formatCleanWebsiteSourceName(
          c.sourceName,
          c.photoCredit,
          c.sourceUrl
        )})\nTitle: ${c.titleEn}\nSummary: ${c.summaryEn}`
    )
    .join("\n\n");

  const tagsReq = params.rawCandidates
    .map(
      (_, idx) =>
        `<TITLE_${idx + 1}>ชื่อประเด็นภาษาไทยสั้นคม 1 บรรทัด</TITLE_${
          idx + 1
        }>\n<HOOK_${idx + 1}>จุดเด่นที่น่าสนใจเข้าใจง่าย 1 บรรทัด</HOOK_${
          idx + 1
        }>`
    )
    .join("\n");

  let rawOut = "";
  try {
    const res = await callClaudeOrFallback(
      sys,
      `${listPrompt}\n\nส่งคำตอบตามแท็กนี้เท่านั้น:\n${tagsReq}`,
      params.settings,
      { preferFlagshipOpus: false, maxTokens: 650, temperature: 0.4 }
    );
    rawOut = res.text;
    await recordClaudeTokenUsage({
      promptTokens: res.promptTokens,
      completionTokens: res.completionTokens,
      totalTokens: res.totalTokens,
      costUsd: res.costUsd,
    });
  } catch {}

  const extract = (tag: string) => {
    const m = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i").exec(rawOut);
    return (m?.[1] || "").replace(/[\r\n]+/g, " ").trim();
  };

  return params.rawCandidates.map((c, idx) => ({
    titleEn: c.titleEn,
    titleThai: extract(`TITLE_${idx + 1}`) || c.titleEn,
    summaryThai:
      extract(`HOOK_${idx + 1}`) || c.summaryEn.slice(0, 120),
    sourceName: c.sourceName,
    sourceUrl: c.sourceUrl,
    sourceSummary: c.summaryEn,
    imageUrl: c.imageUrl,
    photoCredit: c.photoCredit,
    pillar: c.pillar,
  }));
}

export interface VideoReelEditorialBundle {
  titleThai: string;
  cues: Array<{
    spokenText: string;
    subtitleLine1: string;
    subtitleLine2: string;
  }>;
  captionText: string;
  brollCategory: "agritech_food" | "health_biotech" | "smart_tech";
  engineUsed: string;
  totalTokens: number;
  estimatedCostUsd: number;
}

/**
 * Writes a 30-second (8-9 cues) fluid Thai voiceover & word-safe 2-line subtitle script
 * tailored for ElevenLabs voice `Mart - Podcast` + clean link-free FB & IG Reels caption.
 */
export async function composeVideoReelScriptAndCaption(params: {
  titleEn: string;
  summaryEn: string;
  fullBodyExcerpt: string;
  sourceName: string;
  photoCredit: string;
  sourceUrl: string;
  settings: NewsroomSettings;
}): Promise<VideoReelEditorialBundle> {
  const webName = formatCleanWebsiteSourceName(
    params.sourceName,
    params.photoCredit,
    params.sourceUrl
  );

  const sys = `คุณคือนักเขียนบทวิดีโอสั้น (Reels 30 วินาที) มืออาชีพของ CMU STeP ที่เล่าเรื่องเทคโนโลยีสุขภาพ สมุนไพร เกษตร อาหาร และนวัตกรรมใกล้ตัวด้วยภาษาพูดคนไทยที่ลื่นไหล เป็นธรรมชาติ ฟังเข้าใจง่ายรวดเดียวจบ (สำหรับให้ผู้บรรยายเสียงคนไทยพากย์ต่อเนื่องในเทคเดียว)

กฎเหล็กของบทพากย์ 30 วินาที (แบ่งเป็น 8 ช่วงซับไตเติลต่อเนื่องกัน):
1. ความยาวรวมทั้ง 8 ช่วงเมื่ออ่านออกเสียงปกติต้องพอดี ~28-32 วินาที (ช่วงละ 1 ประโยคสั้นๆ กระชับ 18-32 ตัวอักษรต่อบรรทัด)
2. เมื่ออ่าน CUE_1 ถึง CUE_8 ต่อกัน ต้องเป็นเรื่องเล่าที่ลื่นไหลเหมือนคนคุยให้เพื่อนฟัง:
   - CUE 1-2: เปิดด้วยคำถามหรือเรื่องใกล้ตัวที่ดึงดูดใจทันที
   - CUE 3-4: ปัญหาเดิมที่เคยติดขัด
   - CUE 5-6: สิ่งที่ทีมวิจัยหรือผู้พัฒนาเพิ่งคิดค้นสำเร็จ (อธิบายด้วยคำชาวบ้าน 100% ไม่ใช้ศัพท์เทคนิคยาก)
   - CUE 7-8: ผลลัพธ์ที่ได้จริงและประโยชน์ต่อผู้คนหรือเกษตรกร/ธุรกิจบ้านเรา ปิดท้ายอย่างอบอุ่นสุภาพ
3. ในแต่ละช่วง ให้แบ่งคำสำหรับแสดงผลซับไตเติล 2 บรรทัดด้วยเครื่องหมาย "|" โดย "ห้ามฉีกคำภาษาไทยกลางคำเด็ดขาด!" (เช่น "รู้ไหมครับ พืชอาหาร | ผลไม้ และกาแฟกว่า 70%") และห้ามมีคำภาษาอังกฤษแปลกปลอมคั่นประโยคไทย
4. เลือกหมวดภาพฟุตเทจ <BROLL_CAT> เพียง 1 ค่าจาก: agritech_food, health_biotech, smart_tech
5. เขียน <CAPTION> สำหรับโพสต์ประกอบคลิป (3-4 ย่อหน้าสั้นๆ อ่านง่าย ห้ามมีข้อย่อย • และห้ามมีลิงก์ URL ใดๆ) และ <HASHTAGS> 3 คำไทย

ส่งคำตอบตามแท็กนี้เท่านั้น:
<TITLE_TH>ชื่อเรื่องสั้นคม</TITLE_TH>
<BROLL_CAT>agritech_food</BROLL_CAT>
<CUE_1>บรรทัดบน | บรรทัดล่าง</CUE_1>
<CUE_2>บรรทัดบน | บรรทัดล่าง</CUE_2>
<CUE_3>บรรทัดบน | บรรทัดล่าง</CUE_3>
<CUE_4>บรรทัดบน | บรรทัดล่าง</CUE_4>
<CUE_5>บรรทัดบน | บรรทัดล่าง</CUE_5>
<CUE_6>บรรทัดบน | บรรทัดล่าง</CUE_6>
<CUE_7>บรรทัดบน | บรรทัดล่าง</CUE_7>
<CUE_8>บรรทัดบน | บรรทัดล่าง</CUE_8>
<CAPTION>...</CAPTION>
<HASHTAGS>#แท็ก1 #แท็ก2 #แท็ก3</HASHTAGS>`;

  const user = `ข่าวต้นน้ำจาก ${webName}:
หัวข้อ: ${params.titleEn}
สรุป: ${params.summaryEn}
รายละเอียด:
${params.fullBodyExcerpt}`;

  const res = await callClaudeOrFallback(sys, user, params.settings, {
    preferFlagshipOpus: true,
    maxTokens: 1450,
    temperature: 0.5,
  });

  await recordClaudeTokenUsage({
    promptTokens: res.promptTokens,
    completionTokens: res.completionTokens,
    totalTokens: res.totalTokens,
    costUsd: res.costUsd,
  });

  const extract = (tag: string) => {
    const m = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i").exec(res.text);
    return (m?.[1] || "").trim();
  };

  const cues: Array<{
    spokenText: string;
    subtitleLine1: string;
    subtitleLine2: string;
  }> = [];

  for (let i = 1; i <= 8; i++) {
    const rawCue = extract(`CUE_${i}`).replace(/[\r\n]+/g, " ").trim();
    if (!rawCue) continue;
    const parts = rawCue
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean);
    const l1 = parts[0] || rawCue;
    const l2 = parts[1] || "";
    const spokenText = [l1, l2]
      .filter(Boolean)
      .join(" ")
      .replace(/([\u0E00-\u0E7F])\s+and\s+([\u0E00-\u0E7F])/gi, "$1 และ $2")
      .replace(/\s{2,}/g, " ")
      .trim();
    cues.push({
      spokenText,
      subtitleLine1: l1,
      subtitleLine2: l2,
    });
  }

  if (cues.length < 5) {
    throw new Error("สร้างบทพากย์วิดีโอ 30 วินาทีไม่ครบถ้วน");
  }

  const rawCat = extract("BROLL_CAT").toLowerCase();
  const brollCategory: "agritech_food" | "health_biotech" | "smart_tech" =
    rawCat.includes("health") || rawCat.includes("bio")
      ? "health_biotech"
      : rawCat.includes("tech") || rawCat.includes("smart")
      ? "smart_tech"
      : "agritech_food";

  const parsedCap = parseTaggedEditorialOutput(
    `<HEADLINE_1>VDO</HEADLINE_1><CAPTION>${extract(
      "CAPTION"
    )}</CAPTION><HASHTAGS>${extract("HASHTAGS")}</HASHTAGS>`
  );

  const captionText = assembleFinalHumanCaption({
    captionBodyFormatted: parsedCap.captionBodyFormatted,
    topicHashtags: parsedCap.topicHashtags,
    photoCredit: params.photoCredit,
    sourceName: params.sourceName,
    sourceUrl: params.sourceUrl,
  });

  return {
    titleThai: extract("TITLE_TH") || cues[0].spokenText,
    cues,
    captionText,
    brollCategory,
    engineUsed: res.engineUsed,
    totalTokens: res.totalTokens,
    estimatedCostUsd: Number(res.costUsd.toFixed(6)),
  };
}
