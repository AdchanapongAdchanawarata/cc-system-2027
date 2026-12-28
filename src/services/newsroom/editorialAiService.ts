import {
  ContentPillarKey,
  NewsroomSettings,
  NewsroomSlot,
  loadClaudeTokenLedger,
  recordClaudeTokenUsage,
} from "./newsroomStore";
import { ScoutedStiArticle } from "./stiNewsScoutService";

export interface EditorialDraftOutput {
  headlineLines: string[]; // 2-3 punchy lines for STeP 2160x2160 Retina artwork
  subheadline: string; // 1 line takeaway
  captionText: string; // ~8-10 polite human Thai lines + credit + #STeP #CMUSTeP #MakeInnovationSimple #มช #CMU + 3 custom hashtags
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
  "NIA",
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

async function callClaudeOrFallbackJson(
  systemInstruction: string,
  userPrompt: string,
  settings: NewsroomSettings
): Promise<LlmCallResult> {
  // 1. Primary Path: Anthropic Claude via OpenRouter (`sk-or-v1-...`)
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
              temperature: 0.55,
              max_tokens: 2600,
              messages: [
                { role: "system", content: systemInstruction },
                { role: "user", content: userPrompt },
              ],
            }),
            signal: AbortSignal.timeout(26000),
          }
        );

        if (!res.ok) continue;
        const data = await res.json();
        const txt = data?.choices?.[0]?.message?.content || "";
        if (txt.trim()) {
          const pTok = Number(data?.usage?.prompt_tokens || 0);
          const cTok = Number(data?.usage?.completion_tokens || 0);
          const tTok = Number(data?.usage?.total_tokens || pTok + cTok);
          // OpenRouter returns exact `usage.cost` when available; otherwise estimate Claude Sonnet ($3/M in, $15/M out)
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

  // 2. Fallback: Built-in Gemini Cloud Key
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
            generationConfig: {
              temperature: 0.55,
            },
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

function parseEditorialJson(raw: string): {
  headlineLines: string[];
  subheadline: string;
  captionLines: string[];
  topicHashtags: string[];
} {
  const extractTag = (tag: string): string => {
    const m = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i").exec(raw);
    return m?.[1]?.trim() || "";
  };

  // Bulletproof XML-tag extraction (immune to unescaped Thai quotes "..." and newlines!)
  if (/<HEADLINE_1>/i.test(raw) && /<CAPTION>/i.test(raw)) {
    const headlineLines = [
      extractTag("HEADLINE_1"),
      extractTag("HEADLINE_2"),
      extractTag("HEADLINE_3"),
    ].filter(Boolean);
    const subheadline = extractTag("SUBHEADLINE");
    const captionLines = extractTag("CAPTION")
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 15);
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

    return { headlineLines, subheadline, captionLines, topicHashtags };
  }

  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  const slice =
    start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
  const obj = JSON.parse(slice);

  const headlineLines: string[] = Array.isArray(obj.headlineLines)
    ? obj.headlineLines
        .map((s: any) => String(s || "").trim())
        .filter(Boolean)
        .slice(0, 3)
    : [];

  const subheadline = String(obj.subheadline || "").trim();

  const captionLines: string[] = Array.isArray(obj.captionLines)
    ? obj.captionLines
        .map((s: any) => String(s || "").trim())
        .filter(Boolean)
        .slice(0, 15)
    : String(obj.captionText || "")
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 15);

  const topicHashtags: string[] = Array.isArray(obj.topicHashtags)
    ? obj.topicHashtags
        .map((t: any) => {
          const clean = String(t || "")
            .trim()
            .replace(/\s+/g, "");
          return clean.startsWith("#") ? clean : clean ? `#${clean}` : "";
        })
        .filter(
          (t: string) =>
            t.length > 1 &&
            !MANDATORY_STEP_HASHTAGS.some(
              (m) => m.toLowerCase() === t.toLowerCase()
            )
        )
        .slice(0, 3)
    : [];

  return { headlineLines, subheadline, captionLines, topicHashtags };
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

function cleanTrackingParams(rawUrl: string): string {
  if (!rawUrl) return "";
  try {
    const u = new URL(rawUrl);
    ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "rss"].forEach((k) =>
      u.searchParams.delete(k)
    );
    return u.toString();
  } catch {
    return rawUrl;
  }
}

function assembleFinalTenLineCaption(params: {
  captionLines: string[];
  topicHashtags: string[];
  photoCredit: string;
  sourceName: string;
  sourceUrl?: string;
}): string {
  const bodyLines = params.captionLines
    .map((line) => {
      let l = line.replace(/^\s*[-•*]\s*/, "").trim();
      for (const bad of AI_CLICHE_BLACKLIST) {
        l = l.replace(new RegExp(bad, "gi"), "").trim();
      }
      return l;
    })
    .filter(
      (l) =>
        l &&
        !/^ภาพและข้อมูล|^ที่มา\s*:|^อ้างอิง\s*:/i.test(l) &&
        !l.startsWith("#STeP")
    )
    .slice(0, 14);

  // Group into clean 3-4 line paragraphs for effortless mobile reading (up to ~12-15 lines total)
  const paragraphs: string[] = [];
  if (bodyLines.length >= 9) {
    paragraphs.push(bodyLines.slice(0, 3).join("\n"));
    paragraphs.push(bodyLines.slice(3, 7).join("\n"));
    paragraphs.push(bodyLines.slice(7, 10).join("\n"));
    if (bodyLines.length > 10) {
      paragraphs.push(bodyLines.slice(10).join("\n"));
    }
  } else if (bodyLines.length >= 6) {
    paragraphs.push(bodyLines.slice(0, 2).join("\n"));
    paragraphs.push(bodyLines.slice(2, 5).join("\n"));
    paragraphs.push(bodyLines.slice(5).join("\n"));
  } else {
    paragraphs.push(bodyLines.join("\n"));
  }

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

  return `${paragraphs.join("\n\n")}\n\n${creditLine}\n${hashtagLine}`;
}

function buildEditorialSystemPrompt(
  slot: NewsroomSlot,
  pillar: ContentPillarKey,
  enableSoftStepTieIn: boolean,
  recentHeadlines: string[]
): string {
  const pillarGuide: Record<ContentPillarKey, string> = {
    global_viral_sti:
      "ข่าววิทยาศาสตร์ เทคโนโลยี และนวัตกรรมระดับโลกที่น่าตื่นตาตื่นใจ มีแนวโน้มเป็นไวรัล คนทั่วไปอ่านแล้วว้าวและเล่าต่อให้คนรอบข้างฟังได้ทันที",
    cosmetic_health_food:
      "งานวิจัยและนวัตกรรมต้นน้ำด้านสุขภาพ เวชสำอาง สารสกัดธรรมชาติ หรืออาหารแห่งอนาคต โดยต้องชี้ช่องให้เห็นว่าผู้ประกอบการไทยหรือภาคเหนือ (เช่น แบรนด์สกินแคร์ สมุนไพร อาหารสุขภาพ) นำแนวคิดนี้ไปประยุกต์ต่อยอดได้อย่างไร",
    agritech_value:
      "งานวิจัยและนวัตกรรมเกษตรมูลค่าสูง การลดต้นทุนปุ๋ย-น้ำ หรือการแปรรูปวัสดุเหลือใช้ทางการเกษตร (เช่น กาแฟ ข้าวโพด ผลไม้ พืชสมุนไพร) ให้ขายได้ราคาสูงขึ้น โดยยกตัวอย่างการประยุกต์ใช้จริงสำหรับเกษตรกรและธุรกิจเกษตรไทย/ภาคเหนือ",
    regional_economy:
      "ข้อมูลแนวโน้มเศรษฐกิจ พฤติกรรมผู้บริโภคยุคใหม่ การท่องเที่ยวเชิงสุขภาพ (Wellness) หรือโอกาสธุรกิจที่ผู้ประกอบการ SME ในเชียงใหม่และภูมิภาคเหนือสามารถนำไปปรับตัวคว้าโอกาสได้จริง",
    startup_playbook:
      "ความรู้สตาร์ทอัพ เคล็ดลับการบริหารธุรกิจ การตั้งราคา การสร้างแบรนด์ หรือการใช้เทคโนโลยีช่วยลดต้นทุนร้านค้า/SME ที่คนทำธุรกิจในไทยอ่านจบแล้วนำไปปรับใช้ได้จริงทันที",
  };

  const softTieInRule =
    slot === "evening" &&
    enableSoftStepTieIn &&
    (pillar === "cosmetic_health_food" ||
      pillar === "agritech_value" ||
      pillar === "startup_playbook")
      ? `\n- เฉพาะโพสต์รอบค่ำนี้: ในบรรทัดก่อนคำถามท้ายโพสต์ ให้แทรกประโยคเชื่อมบริการแบบสุภาพ นุ่มนวล ไม่ขายตรง 1 บรรทัดสั้นๆ เช่น "ผู้ประกอบการที่สนใจต่อยอดงานวิจัยหรือพัฒนานวัตกรรมสู่ผลิตภัณฑ์จริง สามารถเข้ามาพูดคุยปรึกษาทีม STeP มช. ได้เสมอนะครับ"`
      : "";

  const recentBlock =
    recentHeadlines.length > 0
      ? `\nหัวข้อที่เคยลงไปแล้วล่าสุด (ห้ามเขียนมุมซ้ำเด็ดขาด):\n- ${recentHeadlines
          .slice(0, 15)
          .join("\n- ")}`
      : "";

  return `คุณคือบรรณาธิการอาวุโสประจำเพจ "อุทยานวิทยาศาสตร์และเทคโนโลยี มหาวิทยาลัยเชียงใหม่ (CMU STeP)" ที่เชี่ยวชาญการเล่าเรื่องยากให้เป็นเรื่องง่ายเหมือนคนคุยกันอย่างสุภาพและอบอุ่น (#MakeInnovationSimple)

โจทย์ของรอบนี้ (${slot === "morning" ? "รอบเช้า 08:30 น." : "รอบค่ำ 20:30 น."}):
${pillarGuide[pillar]}

กฎเหล็กสำคัญที่สุด (ต้องปฏิบัติตาม 100%):
1. น้ำเสียงสุภาพ อบอุ่น จริงใจ สมเกียรติองค์กรมหาวิทยาลัยเชียงใหม่ (ใช้คำลงท้ายสุภาพ เช่น "ครับ", ไม่ใช้คำสแลงหยาบ) แต่ต้องอ่านเข้าใจง่ายที่สุดแบบ "ชาวบ้าน แม่ค้า หรือคนทั่วไปที่ไม่ใช่สายวิทย์อ่านรอบเดียวเข้าใจทันที"
2. เมื่อมีคำศัพท์เฉพาะทาง ชื่อเทคโนโลยี ชื่อสารสำคัญ หรือแนวคิดสากล ให้เขียนคำภาษาไทยที่เข้าใจง่าย **พร้อมวงเล็บคำภาษาอังกฤษต้นฉบับกำกับไว้ด้วย** เช่น "อาหารแปรรูปขั้นสูง" (Ultra-Processed Food), "สารสกัดโพลีฟีนอล" (Polyphenols), "การเพิ่มมูลค่าวัสดุเหลือใช้" (Upcycling) แล้วอธิบายต่อด้วยการเปรียบเทียบกับสิ่งคุ้นเคยในชีวิตประจำวัน เพื่อให้ทั้งชาวบ้านเข้าใจทันทีและผู้ประกอบการนำคำศัพท์ไปค้นคว้าต่อยอดได้จริง
3. ห้ามเขียนสำนวนแปลแข็งๆ หรือคำติดปาก AI เด็ดขาด (ห้ามใช้คำว่า "ปฏิเสธไม่ได้ว่า", "ในยุคปัจจุบัน", "ก้าวกระโดดครั้งสำคัญ", "ในโลกที่หมุนไปอย่างรวดเร็ว", ห้ามเรียง Bullet แข็งๆ, ใช้อีโมจิได้ไม่เกิน 1-2 จุดอย่างพอดี และห้ามเอ่ยชื่อหน่วยงาน NIA เด็ดขาด)
4. พาดหัวบนภาพ Artwork (สไตล์ CMU STeP):
   - headlineLines: 3 บรรทัดสั้นๆ คมชัด ดึงดูดสายตา (บรรทัดละประมาณ 14-21 ตัวอักษร ไม่ตัดคำกลางพยางค์)
   - subheadline: พาดหัวรอง 1 บรรทัดสรุปประโยชน์ที่จับต้องได้ (ยาวประมาณ 26-44 ตัวอักษร)
5. ความยาวเนื้อหาข่าว (CAPTION): ความยาวประมาณ 10-13 บรรทัด (เมื่อรวมบรรทัดเครดิตและบรรทัด Hashtag จะรวมเป็น ~12-15 บรรทัด ครอบคลุมเนื้อหาครบถ้วน ไม่ตัดจบสั้นเกินไป จนผู้อ่านได้ไอเดียไปต่อยอดใช้งานได้จริง!):
   - บรรทัด 1-2: เปิดเรื่องอย่างสุภาพน่าสนใจ ชวนให้หยุดอ่านว่าเกิดอะไรขึ้นและเกี่ยวข้องกับชีวิตหรือธุรกิจของเราอย่างไร
   - บรรทัด 3-6: สรุปแก่นเนื้อหาสำคัญ กลไก หรือผลวิจัยจากต้นฉบับ (พร้อมวงเล็บคำศัพท์ภาษาอังกฤษเฉพาะจุดสำคัญ + เปรียบเทียบให้เห็นภาพง่ายๆ + ระบุตัวเลข/ข้อเท็จจริงที่แม่นยำ 100%)
   - บรรทัด 7-10: **ส่วนสำคัญที่สุด — ชี้แนวทางและไอเดียการนำไปประยุกต์ต่อยอดจริง** (เช่น เอาไปปรับใช้กับสินค้าเกษตร เครื่องสำอาง อาหาร ร้านค้า หรือธุรกิจในไทย/ภาคเหนือได้อย่างไรเป็นรูปธรรม)${softTieInRule}
   - บรรทัดสุดท้ายของเนื้อหา: ประโยคคำถามสุภาพชวนให้ผู้อ่านร่วมแลกเปลี่ยนมุมมองหรือไอเดียใต้โพสต์
6. topicHashtags: คิดแฮชแท็กภาษาไทยหรืออังกฤษที่ตรงกับหัวใจของข่าวนั้นโดยเฉพาะ จำนวน 3 คำ (ห้ามซ้ำกับ #STeP #CMUSTeP #MakeInnovationSimple #มช #CMU เพราะระบบจะใส่ 5 คำหลักนี้ให้อัตโนมัติ)${recentBlock}

ตอบกลับในรูปแบบแท็กต่อไปนี้เท่านั้น (ห้ามครอบด้วย JSON เพื่อป้องกันเครื่องหมายอัญประกาศภาษาไทยซ้อนกัน):
<HEADLINE_1>พาดหัวหลักบรรทัดที่ 1</HEADLINE_1>
<HEADLINE_2>พาดหัวหลักบรรทัดที่ 2</HEADLINE_2>
<HEADLINE_3>พาดหัวหลักบรรทัดที่ 3</HEADLINE_3>
<SUBHEADLINE>พาดหัวรอง 1 บรรทัดกระชับ</SUBHEADLINE>
<CAPTION>
บรรทัดที่ 1 ...
บรรทัดที่ 2 ...
บรรทัดที่ 3 ...
บรรทัดที่ 4 ...
บรรทัดที่ 5 ...
บรรทัดที่ 6 ...
บรรทัดที่ 7 ...
บรรทัดที่ 8 คำถามสุภาพชวนแสดงความคิดเห็น ... ครับ
</CAPTION>
<HASHTAGS>#คำเฉพาะ1 #คำเฉพาะ2 #คำเฉพาะ3</HASHTAGS>`;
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
    recentHeadlines
  );

  // Pass 1: Claude Storyteller
  const pass1Prompt = `ข้อมูลต้นน้ำภาษาอังกฤษ:
- แหล่งที่มาต้นฉบับ: ${article.sourceName}
- หัวข้อต้นฉบับ: ${article.title}
- สรุปสาระสำคัญ: ${article.summary}
- เนื้อหาต้นฉบับ:
${article.fullBodyExcerpt}

กรุณาเรียบเรียงพาดหัว Artwork, เนื้อหาข่าวความยาวประมาณ 10-13 บรรทัด (ภาษามนุษย์ สุภาพ วงเล็บคำภาษาอังกฤษเฉพาะคำสำคัญ เปรียบเทียบเข้าใจง่าย และให้ไอเดียนำไปต่อยอดได้จริง) และแฮชแท็กเฉพาะข่าว 3 คำ ตามแท็ก <HEADLINE_1>..<HASHTAGS> ที่กำหนด`;

  const pass1 = await callClaudeOrFallbackJson(sysPrompt, pass1Prompt, settings);

  // Pass 2: Senior Human Editor Polish & Anti-AI Verification
  const pass2Prompt = `ตรวจทานและขัดเกลาดราฟต์ข่าวด้านล่างนี้เทียบกับต้นฉบับภาษาอังกฤษ ให้แนบเนียนเหมือนนักเขียนมนุษย์ตัวจริงของทีมสื่อสารองค์กร มช. เขียนเอง 100% (ไม่มีใครหรือระบบตรวจจับ AI มองออกว่าเป็นข้อความจาก AI):

ต้นฉบับอ้างอิง: "${article.title}" — ${article.summary}
ดราฟต์รอบแรก:
${pass1.text}

เช็คลิสต์ที่ต้องเกลาให้สมบูรณ์:
1. ตรวจสอบตัวเลขและข้อเท็จจริงให้ตรงต้นฉบับ 100%
2. เช็คภาษาให้สุภาพ รื่นหู ไม่มีกลิ่นอายสำนวนแปลจากภาษาอังกฤษ หากประโยคไหนยังดูวิชาการเกินไป ให้เปลี่ยนเป็นการเปรียบเทียบง่ายๆ ที่ชาวบ้านและผู้ประกอบการเข้าใจทันที
3. เช็ค headlineLines 3 บรรทัด (บรรทัดละ 14-21 ตัวอักษร) และ subheadline 1 บรรทัด (26-44 ตัวอักษร) ไม่ให้ยาวล้นกรอบภาพ
4. เช็ค CAPTION ให้มีความยาว 10-13 บรรทัด เนื้อหาครบถ้วนนำไปต่อยอดได้จริง มีวงเล็บคำภาษาอังกฤษสำหรับคำเฉพาะสำคัญ จบด้วยประโยคชวนคุยอย่างสุภาพ และมี HASHTAGS เฉพาะข่าวนั้นครบ 3 คำ
ส่งคืนเฉพาะแท็ก <HEADLINE_1> ถึง <HASHTAGS> เท่านั้น`;

  const pass2 = await callClaudeOrFallbackJson(sysPrompt, pass2Prompt, settings);
  const parsed = parseEditorialJson(pass2.text);

  if (!parsed.headlineLines.length || !parsed.captionLines.length) {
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

  const captionText = assembleFinalTenLineCaption({
    captionLines: parsed.captionLines,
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
    []
  );

  const prompt = `ผู้ตรวจอนุมัติสั่งปรับแก้ไขดราฟต์ข่าวดังนี้:
คำสั่งแก้ไข: "${params.feedbackInstruction}"

ข้อมูลข่าวต้นฉบับ:
- แหล่งที่มา: ${params.sourceName}
- หัวข้อ: ${params.sourceTitle}
- สรุป: ${params.sourceSummary}

ดราฟต์ปัจจุบัน:
- headlineLines: ${JSON.stringify(params.currentHeadlineLines)}
- subheadline: "${params.currentSubheadline}"
- captionText:
${params.currentCaptionText}

กรุณาปรับแก้ตามคำสั่งอย่างเคร่งครัด โดยยังคงภาษาสุภาพ เข้าใจง่าย มีวงเล็บภาษาอังกฤษสำหรับคำเฉพาะ ความยาวเนื้อหาประมาณ 10-13 บรรทัดที่ได้ไอเดียต่อยอดจริง และมีแฮชแท็กเฉพาะข่าว 3 คำ ส่งคืนเฉพาะแท็ก <HEADLINE_1> ถึง <HASHTAGS> เท่านั้น`;

  const res = await callClaudeOrFallbackJson(sysPrompt, prompt, params.settings);
  const parsed = parseEditorialJson(res.text);

  await recordClaudeTokenUsage({
    promptTokens: res.promptTokens,
    completionTokens: res.completionTokens,
    totalTokens: res.totalTokens,
    costUsd: res.costUsd,
  });

  const captionText = assembleFinalTenLineCaption({
    captionLines: parsed.captionLines,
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
