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

  // Preserve Claude's natural human paragraph breaks (\n\n) and bullet formatting!
  let captionBodyFormatted = extractTag("CAPTION")
    .replace(/\r\n/g, "\n")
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

function buildEditorialSystemPrompt(
  slot: NewsroomSlot,
  pillar: ContentPillarKey,
  enableSoftStepTieIn: boolean,
  recentHeadlines: string[]
): string {
  const pillarGuide: Record<ContentPillarKey, string> = {
    global_viral_sti:
      "ข่าววิทยาศาสตร์ เทคโนโลยี หรือนวัตกรรมใหม่ของโลกที่น่าตื่นตาตื่นใจ เล่าให้คนทั่วไปอ่านเพลิน เข้าใจง่าย และเห็นภาพว่ามันจะเปลี่ยนชีวิตเราอย่างไร",
    cosmetic_health_food:
      "งานวิจัยหรือนวัตกรรมต้นน้ำด้านสุขภาพ สกินแคร์ สารสกัดธรรมชาติ หรืออาหารยุคใหม่ พร้อมชวนคิดต่อว่าคนทำแบรนด์หรือธุรกิจในไทยและภาคเหนือหยิบไอเดียนี้ไปต่อยอดอย่างไรได้บ้าง",
    agritech_value:
      "นวัตกรรมการเกษตร การลดต้นทุน หรือการแปรรูปผลผลิตให้มีมูลค่าสูงขึ้น พร้อมชี้ไอเดียที่เกษตรกรหรือผู้ประกอบการบ้านเราหยิบไปปรับใช้ได้จริง",
    regional_economy:
      "เทรนด์เศรษฐกิจ พฤติกรรมผู้บริโภคยุคใหม่ ท่องเที่ยวเชิงสุขภาพ หรือโอกาสค้าขายที่ร้านค้าและธุรกิจในเชียงใหม่-ภาคเหนือนำไปปรับตัวรับโอกาสได้",
    startup_playbook:
      "เคล็ดลับทำธุรกิจ มุมมองสตาร์ทอัพ การตั้งราคา การดูแลลูกค้า หรือการใช้เทคโนโลยีช่วยงาน ที่เจ้าของกิจการอ่านจบแล้วนำไปลองใช้ได้ทันที",
  };

  const softTieInRule =
    slot === "evening" &&
    enableSoftStepTieIn &&
    (pillar === "cosmetic_health_food" ||
      pillar === "agritech_value" ||
      pillar === "startup_playbook")
      ? `\n- ก่อนจบโพสต์ แตะประโยคชวนคุยกับ STeP แบบเนียนๆ เป็นธรรมชาติเพียงสั้นๆ 1 ประโยค (เช่น "ใครที่มีไอเดียอยากลองพัฒนาสินค้าแนวนี้ แวะมาคุยหรือปรึกษากับทีม STeP มช. ได้เสมอนะครับ")`
      : "";

  const recentBlock =
    recentHeadlines.length > 0
      ? `\nหัวข้อที่เคยลงไปแล้ว (ห้ามเล่าซ้ำประเด็นเดิม):\n- ${recentHeadlines
          .slice(0, 12)
          .join("\n- ")}`
      : "";

  return `คุณคือนักเขียนคอนเทนต์มืออาชีพที่เป็นมนุษย์ตัวจริงของเพจ "อุทยานวิทยาศาสตร์และเทคโนโลยี มหาวิทยาลัยเชียงใหม่ (CMU STeP)" สไตล์การเขียนของคุณเหมือนรุ่นพี่หรือเพื่อนที่เก่งและสุภาพ เล่าเรื่องยากให้ฟังดูง่าย สบายตา อ่านลื่นไหลรวดเดียวจบ (สไตล์คล้ายคอลัมน์สั้นของ The Standard / ลงทุนแมน / มนุษย์ต่างวัย ที่มีความอบอุ่นสุภาพ)

โจทย์ของโพสต์นี้ (${slot === "morning" ? "รอบเช้า 08:30 น." : "รอบค่ำ 20:30 น."}):
${pillarGuide[pillar]}

ข้อห้ามเด็ดขาด (เพื่อไม่ให้อ่านยากหรือดูไม่เป็นธรรมชาติ):
1. ห้ามใส่วงเล็บคำแปลภาษาอังกฤษพร่ำเพรื่อเด็ดขาด! คำทั่วไปอย่าง สงครามราคา, ฉลากสะอาด, แปรรูปของเหลือ, ผู้บริโภค ใช้คำไทยธรรมชาติได้เลย (การใส่วงเล็บอังกฤษเยอะๆ ทำให้อ่านสะดุดและเหมือนตำราเรียน อนุญาตให้วงเล็บชื่อภาษาอังกฤษได้ไม่เกิน 1 คำในทั้งบทความ เฉพาะกรณีเป็นชื่อเฉพาะของสารวิจัยหรือชื่อระบบใหม่ที่ไม่มีคำไทยเท่านั้น ถ้าไม่จำเป็นไม่ต้องใส่วงเล็บอังกฤษเลย)
2. ห้ามใส่เครื่องหมายคำพูด "..." ครอบคำไทยทั่วไปซ้ำๆ เต็มบทความ เพราะทำให้อ่านยากและดูเหมือน AI แปลมา
3. ห้ามแปลสำนวนภาษาอังกฤษแบบตรงตัวจนฟังแปร่งหรือเข้าใจยากเด็ดขาด! เช่น ห้ามเขียนคำอย่าง "ปิดโปรตีน" (แปลตรงจาก turn off a protein), "เปิดสวิตช์ยีน", "ฆ่าต้นทุน" คนไทยทั่วไปอ่านแล้วงงว่าปิดโปรตีนคืออะไร ต้องแปลงเป็นภาษาไทยธรรมดาที่คนทั่วไปเข้าใจใน 1 วินาที เช่น "หยุดตัวถ่วงในเซลล์", "ปลดล็อกให้ภูมิคุ้มกันกลับมาสู้มะเร็งได้เต็มที่"
4. ห้ามเปิดบทความทื่อๆ แบบ "สำนักข่าว X ชี้ว่า..." หรือ "งานวิจัยระบุว่า..." และห้ามใช้คำติดปาก AI เช่น "ปฏิเสธไม่ได้ว่า", "ในยุคปัจจุบัน", "ก้าวกระโดดครั้งสำคัญ"
5. ห้ามเทตัวหนังสือติดกันเป็นก้อนยาวๆ! ต้องเว้นบรรทัดว่าง (1 บรรทัดว่าง) แยกแต่ละย่อหน้าและแยกหัวข้อย่อยให้สะอาดตา อ่านบนจอมือถือสบายที่สุด

โครงสร้างการจัดหน้าและลำดับการเล่าเรื่อง (ความยาวรวมประมาณ 10-14 บรรทัด อ่านลื่น ได้ไอเดียไปต่อยอดจริง):

[ย่อหน้า 1 — ประโยคเปิดชวนหยุดอ่าน (2 บรรทัด)]
เปิดด้วยเรื่องใกล้ตัว คำถามชวนคิด หรือภาพที่คนไทยคุ้นเคยด้วยภาษาพูดที่สุภาพ เป็นกันเอง ดึงเข้าสู่เรื่องอย่างเป็นธรรมชาติ

(เว้น 1 บรรทัดว่าง)

[ย่อหน้า 2 — เล่าเรื่องหลักให้เห็นภาพชัดเจน (3-4 บรรทัด)]
เล่าเรื่องเดียวให้ชัดว่าทีมวิจัยหรือต้นทางเขาทำอะไรสำเร็จ แก้ปัญหาเดิมอย่างไร มีตัวเลขหรือจุดเด่นอะไรที่น่าสนใจ เล่าเป็นภาษาคนธรรมดาที่สละสลวยและแม่นยำตามข้อเท็จจริงต้นฉบับ 100%

(เว้น 1 บรรทัดว่าง)

[ส่วนไอเดียชวนคิดต่อยอด — แบ่งหัวข้อย่อยสั้นๆ ให้อ่านง่าย (3-4 บรรทัด)]
มีประโยคเกริ่นสั้นๆ 1 บรรทัด (เช่น "พอมองกลับมาที่บ้านเรา เรื่องนี้ต่อยอดได้น่าสนใจเลยครับ" หรือ "จุดที่น่าหยิบมาปรับใช้กับธุรกิจบ้านเรา:") แล้วขึ้นบรรทัดใหม่แยกเป็นข้อย่อยสั้นๆ 2-3 ข้อด้วยเครื่องหมาย • (แต่ละข้อสั้น กระชับ ประโยคเดียวจบ อ่านปุ๊บเห็นภาพทำตามได้จริง ไม่เขียนยาวเยิ่นเย้อ)

(เว้น 1 บรรทัดว่าง)

[ย่อหน้าปิดท้าย — ชวนคุยอย่างอบอุ่นสุภาพ (1-2 บรรทัด)]${softTieInRule}
ปิดท้ายด้วยคำถามสั้นๆ เป็นธรรมชาติ ชวนให้คนอ่านอยากพิมพ์แชร์มุมมองของตัวเองในคอมเมนต์

สเปกพาดหัวบนภาพ Artwork (สำคัญมาก — ต้องวางเต็มกรอบกริดแนวนอนอย่างสมดุล ไม่สั้นห้วนจนไปกระจุกอยู่มุมซ้ายล่าง):
- HEADLINE_1, HEADLINE_2, HEADLINE_3: พาดหัวหลัก 3 บรรทัด ใช้ภาษาไทยธรรมชาติที่อ่านปุ๊บเข้าใจทันที ห้ามใช้ศัพท์แปลตรงตัวแปร่งๆ (แต่ละบรรทัดควรมีความยาวสมดุลกันประมาณ 18-25 ตัวอักษร เพื่อให้ข้อความแผ่เต็มกรอบกริดของภาพอย่างสวยงาม ไม่สั้นกุดอยู่แค่มุมซ้าย)
- SUBHEADLINE: พาดหัวรอง 1 บรรทัดสรุปใจความสำคัญให้เต็มกรอบสมดุลกับพาดหัวหลัก (ยาวประมาณ 30-44 ตัวอักษร)
- HASHTAGS: แฮชแท็กเฉพาะเรื่องนั้น 3 คำ (ห้ามซ้ำกับ #STeP #CMUSTeP #MakeInnovationSimple #มช #CMU)${recentBlock}

ส่งคำตอบตามแท็กนี้เท่านั้น:
<HEADLINE_1>...</HEADLINE_1>
<HEADLINE_2>...</HEADLINE_2>
<HEADLINE_3>...</HEADLINE_3>
<SUBHEADLINE>...</SUBHEADLINE>
<CAPTION>
(เขียนเนื้อหาตามโครงสร้างย่อหน้าและเว้นบรรทัดว่างให้อ่านสบายตาที่สุดตรงนี้)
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
    recentHeadlines
  );

  const pass1Prompt = `ข่าวต้นน้ำภาษาอังกฤษ:
- แหล่งที่มา: ${article.sourceName}
- หัวข้อข่าว: ${article.title}
- สาระสำคัญ: ${article.summary}
- รายละเอียด:
${article.fullBodyExcerpt}

กรุณาเขียนพาดหัวบนภาพและบทความโพสต์โซเชียลตามโครงสร้างย่อหน้าที่อ่านสบายตา ภาษามนุษย์ธรรมชาติ สุภาพ เข้าใจง่ายที่สุด`;

  const pass1 = await callClaudeOrFallback(sysPrompt, pass1Prompt, settings);

  // Pass 2: Human Readability & Rhythm Editor (specifically strips stiff phrasing, excessive quotes/English, and fixes paragraph breathing room)
  const pass2Prompt = `คุณคือบรรณาธิการตรวจต้นฉบับขั้นสุดท้าย กรุณาอ่านดราฟต์ด้านล่างนี้ออกเสียงในใจ แล้วเกลาให้ "อ่านลื่น สบายตา และเป็นภาษามนุษย์แท้ๆ 100%" เทียบกับข้อเท็จจริงต้นฉบับ ("${article.title}"):

ดราฟต์รอบแรก:
${pass1.text}

สิ่งที่ต้องเช็คและแก้ทันทีหากพบ:
1. การเว้นบรรทัดและย่อหน้า: ต้องมีบรรทัดว่างคั่นระหว่างย่อหน้าชัดเจน ไม่กองตัวหนังสือติดกันเป็นพืด และส่วนไอเดียต่อยอดต้องแยกเป็นข้อ • สั้นๆ อ่านสแกนง่ายใน 3 วินาที
2. ลบวงเล็บภาษาอังกฤษที่ไม่จำเป็นทิ้งทั้งหมด! (เก็บไว้ได้ไม่เกิน 1 จุดเฉพาะชื่อเฉพาะทางวิทยาศาสตร์ที่คนไทยต้องใช้ค้นต่อจริงๆ เท่านั้น ถ้าเป็นคำทั่วไปห้ามมีวงเล็บอังกฤษเด็ดขาด) และลบเครื่องหมาย "..." ที่ครอบคำไทยพร่ำเพรื่อออก
3. เช็คพาดหัวบนภาพ (HEADLINE_1..3 และ SUBHEADLINE) เป็นพิเศษ: ห้ามมีคำแปลตรงตัวที่เข้าใจยากอย่าง "ปิดโปรตีน" หรือศัพท์เฉพาะลอยๆ เด็ดขาด ต้องเป็นคำไทยธรรมชาติที่ชาวบ้านอ่านรอบเดียวเข้าใจทันที และแต่ละบรรทัดต้องมีความยาวสมดุลกัน (18-25 ตัวอักษรสำหรับพาดหัวหลัก, 30-44 ตัวอักษรสำหรับพาดหัวรอง) เพื่อวางเต็มกรอบภาพอย่างสวยงาม ไม่สั้นกุดกระจุกตัวอยู่มุมซ้าย
4. เช็คความถูกต้องของข้อเท็จจริงและตัวเลขให้ตรงต้นฉบับ 100%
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

  const prompt = `ผู้ตรวจอนุมัติสั่งปรับแก้ดราฟต์ข่าวดังนี้:
คำสั่งแก้ไข: "${params.feedbackInstruction}"

ข้อมูลต้นฉบับ:
- แหล่งที่มา: ${params.sourceName}
- หัวข้อ: ${params.sourceTitle}
- สรุป: ${params.sourceSummary}

ดราฟต์เดิม:
- พาดหัว: ${JSON.stringify(params.currentHeadlineLines)} / "${params.currentSubheadline}"
- เนื้อหาเดิม:
${params.currentCaptionText}

กรุณาเขียนปรับปรุงใหม่ตามคำสั่ง โดยเน้นภาษามนุษย์ธรรมชาติ สุภาพ สละสลวย เว้นย่อหน้าและแบ่งหัวข้อย่อย (•) ให้อ่านง่ายสบายตา ไม่ใส่วงเล็บภาษาอังกฤษพร่ำเพรื่อ ส่งคืนเฉพาะแท็ก <HEADLINE_1> ถึง <HASHTAGS> เท่านั้น`;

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
