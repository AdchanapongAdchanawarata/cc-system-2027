import { NewsroomSettings } from "./newsroomStore";
import { ScoutedStiArticle } from "./stiNewsScoutService";

export interface EditorialDraftOutput {
  headlineLines: string[]; // 2-3 punchy lines for STeP 1080x1080 artwork
  subheadline: string; // 1 line takeaway
  captionText: string; // <= 5 lines conversational Thai + discussion prompt + source credit
  engineUsed: string;
}

const GEMINI_MODELS = [
  "gemini-3-flash-preview",
  "gemini-2.5-flash",
  "gemini-3.5-flash",
  "gemini-flash-lite-latest",
  "gemini-2.0-flash",
];

// Forbidden robotic AI-sounding Thai clichés
const AI_CLICHE_BLACKLIST = [
  "ปฏิเสธไม่ได้ว่า",
  "ปฏิเสธไม่ได้เลยว่า",
  "ในยุคปัจจุบันที่",
  "ในโลกที่หมุนไปอย่างรวดเร็ว",
  "นับเป็นก้าวกระโดดครั้งสำคัญ",
  "ก้าวกระโดดครั้งยิ่งใหญ่",
  "พลิกโฉมวงการไปตลอดกาล",
  "ในยุคดิจิทัลที่",
];

async function callLlmJson(
  systemInstruction: string,
  userPrompt: string,
  settings: NewsroomSettings
): Promise<{ text: string; engineUsed: string }> {
  // Optional Claude API path if admin explicitly chooses "claude" and provides ANTHROPIC_API_KEY
  if (settings.aiEngine === "claude" && settings.anthropicApiKey) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": settings.anthropicApiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-5",
        max_tokens: 1400,
        temperature: 0.55,
        system: systemInstruction,
        messages: [{ role: "user", content: userPrompt }],
      }),
      signal: AbortSignal.timeout(25000),
    });
    if (res.ok) {
      const data = await res.json();
      const txt = data?.content?.[0]?.text || "";
      if (txt) return { text: txt, engineUsed: "claude-sonnet-4-5" };
    }
  }

  // Default 24/7 Cloud Engine: Built-in GEMINI_API_KEY (Free, multi-model fallback)
  const geminiKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.NEXT_PUBLIC_GEMINI_API_KEY ||
    "";

  if (!geminiKey) {
    throw new Error(
      "ไม่พบ GEMINI_API_KEY ในระบบ Cloud (กรุณาตรวจสอบ Environment Variable GEMINI_API_KEY)"
    );
  }

  let lastErr = "";
  for (const model of GEMINI_MODELS) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.55,
            responseMimeType: "application/json",
          },
        }),
        signal: AbortSignal.timeout(22000),
      });

      if (!res.ok) {
        lastErr = `${model}: HTTP ${res.status}`;
        continue;
      }
      const data = await res.json();
      const txt =
        data?.candidates?.[0]?.content?.parts
          ?.map((p: any) => p.text || "")
          .join("") || "";
      if (txt.trim()) {
        return { text: txt, engineUsed: model };
      }
    } catch (err: any) {
      lastErr = `${model}: ${err?.message || "timeout"}`;
    }
  }

  throw new Error(`เรียกใช้งาน AI Engine ไม่สำเร็จ (${lastErr})`);
}

function parseEditorialJson(raw: string): {
  headlineLines: string[];
  subheadline: string;
  captionLines: string[];
  sourceCreditLine?: string;
} {
  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  const jsonSlice =
    start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
  const obj = JSON.parse(jsonSlice);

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
        .slice(0, 5)
    : String(obj.captionText || "")
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 5);

  return {
    headlineLines,
    subheadline,
    captionLines,
    sourceCreditLine: obj.sourceCreditLine
      ? String(obj.sourceCreditLine).trim()
      : undefined,
  };
}

function sanitizeHumanThaiCaption(
  captionLines: string[],
  sourceCredit: string
): string {
  // Enforce <= 4 story+question lines + 1 source attribution line = strictly <= 5 lines total!
  const cleanedLines = captionLines
    .map((line) => {
      let l = line.replace(/^\s*[-•*]\s*/, "").trim();
      for (const bad of AI_CLICHE_BLACKLIST) {
        l = l.replace(new RegExp(bad, "g"), "").trim();
      }
      return l;
    })
    .filter((l) => l && !/^ภาพและข้อมูล\s*:|^ที่มา\s*:|^อ้างอิง\s*:/i.test(l))
    .slice(0, 4);

  const creditLine = `ภาพและข้อมูล: ${sourceCredit}`;
  return [...cleanedLines, creditLine].join("\n");
}

const EDITORIAL_SYSTEM_PROMPT = `คุณคือบรรณาธิการข่าววิทยาศาสตร์ เทคโนโลยี และนวัตกรรมมืออาชีพของเพจอุทยานวิทยาศาสตร์และเทคโนโลยี มหาวิทยาลัยเชียงใหม่ (CMU STeP) ที่เขียนข่าวสไตล์สำนักข่าวชั้นนำ (เช่น The Standard / MIT Technology Review ฉบับคุยกับเพื่อนเข้าใจง่าย)

กฎเหล็กที่ต้องทำตาม 100%:
1. ห้ามเขียนสำนวนเหมือน AI แปลมาเด็ดขาด! ห้ามใช้คำพวก "ปฏิเสธไม่ได้ว่า", "ในยุคปัจจุบัน", "ก้าวกระโดดครั้งสำคัญ", "ในโลกที่หมุนไปอย่างรวดเร็ว", ห้ามสแปมอีโมจิเยอะๆ (ใช้อีโมจิได้ไม่เกิน 1 ตัวที่ท้ายประโยคชวนคุยเท่านั้น เช่น 👇) และห้ามใส่แฮชแท็กรกๆ
2. ยึดข้อเท็จจริง ตัวเลข ชื่อมหาวิทยาลัย/ทีมวิจัย จากต้นฉบับภาษาอังกฤษ 100% ห้ามแต่งข้อมูลเพิ่มเอง
3. พาดหัวบนภาพ Artwork (สไตล์ CMU STeP / The Standard):
   - headlineLines: แบ่งเป็น 3 บรรทัดสั้นๆ กระชับ คม ดึงสายตา (แต่ละบรรทัดยาวประมาณ 14-22 ตัวอักษร ไม่ตัดคำกลางพยางค์)
   - subheadline: พาดหัวรอง 1 บรรทัดด้านล่าง สรุปจุดเด่นที่จับต้องได้ (ยาวประมาณ 28-46 ตัวอักษร)
4. เนื้อหาแคปชันโพสต์ลง Facebook & Instagram (สำคัญมาก: ความยาวเนื้อหาข่าวรวมคำถามชวนคุย ห้ามเกิน 4 บรรทัด + บรรทัดเครดิตแหล่งข่าวอีก 1 บรรทัด = รวมทั้งหมดไม่เกิน 5 บรรทัดเด็ดขาด!):
   - บรรทัดที่ 1: เปิดเรื่องแบบเป็นกันเอง ชวนว้าว ใกล้ตัวคนอ่านว่าทีมวิจัยที่ไหนเพิ่งทำอะไรสำเร็จ
   - บรรทัดที่ 2: อธิบายจุดเจ๋ง/ตัวเลขเปรียบเทียบให้คนทั่วไปเข้าใจง่ายทันทีโดยไม่ต้องรู้ศัพท์ลึก
   - บรรทัดที่ 3: ชี้ให้เห็นว่านวัตกรรมนี้ช่วยแก้ปัญหาหรือเปลี่ยนชีวิต/อุตสาหกรรมใกล้ตัวเราอย่างไร
   - บรรทัดที่ 4: ประโยคคำถามชวนแสดงความคิดเห็นแบบปลายเปิดเป็นกันเอง ให้คนอ่านอยากพิมพ์คอมเมนต์คุยต่อ
5. ตอบกลับเป็น JSON เท่านั้น ตามโครงสร้างนี้:
{
  "headlineLines": ["บรรทัด 1", "บรรทัด 2", "บรรทัด 3"],
  "subheadline": "พาดหัวรอง 1 บรรทัดกระชับ",
  "captionLines": [
    "บรรทัดที่ 1 ...",
    "บรรทัดที่ 2 ...",
    "บรรทัดที่ 3 ...",
    "บรรทัดที่ 4 คำถามชวนคุย ... 👇"
  ]
}`;

export async function composeHumanStiEditorial(
  article: ScoutedStiArticle,
  settings: NewsroomSettings
): Promise<EditorialDraftOutput> {
  // Pass 1: Human Storyteller Draft
  const pass1Prompt = `ต้นฉบับข่าวต่างประเทศที่น่าเชื่อถือ:
- สำนักข่าว/สถาบัน: ${article.sourceName}
- หัวข้อข่าวต้นฉบับ: ${article.title}
- สรุปข่าว: ${article.summary}
- เนื้อหาข่าวฉบับเต็ม (คัดย่อ):
${article.fullBodyExcerpt}

กรุณาเขียนพาดหัว Artwork และแคปชันข่าวภาษาไทย (เนื้อหา 4 บรรทัด + เครดิตจะเติมอัตโนมัติรวมไม่เกิน 5 บรรทัด) ตาม JSON Schema ที่กำหนด`;

  const pass1 = await callLlmJson(EDITORIAL_SYSTEM_PROMPT, pass1Prompt, settings);

  // Pass 2: Senior Editor Fact-Check & Anti-AI-Pattern Polish
  const pass2Prompt = `ตรวจสอบและเกลาดราฟต์ข่าวด้านล่างนี้เทียบกับต้นฉบับภาษาอังกฤษ ให้เป็นธรรมชาติเหมือนนักข่าวมนุษย์เขียนเองมากที่สุด:
ต้นฉบับ: "${article.title}" — ${article.summary}
ดราฟต์รอบแรก:
${pass1.text}

สิ่งที่ต้องเช็คและปรับให้คมกริบ:
1. เช็คตัวเลขและข้อเท็จจริงให้ตรงต้นฉบับ 100%
2. เช็ค headlineLines ทั้ง 3 บรรทัด ให้แต่ละบรรทัดยาวพอดี (14-22 ตัวอักษร) ไม่ยาวล้นกรอบ และไม่ตัดคำไทยแหว่ง
3. เช็ค subheadline ให้กระชับใน 1 บรรทัด (28-46 ตัวอักษร)
4. เช็ค captionLines ต้องมีไม่เกิน 4 บรรทัด อ่านลื่นเหมือนเพื่อนเล่าข่าวสนุกๆ เข้าใจง่ายใน 10 วินาที ไม่มีกลิ่นอาย AI แปลภาษา และบรรทัดที่ 4 เป็นคำถามชวนคุยที่น่าคอมเมนต์ตอบจริง
ส่งคืนเฉพาะ JSON ตามโครงสร้างเดิมเท่านั้น`;

  const pass2 = await callLlmJson(EDITORIAL_SYSTEM_PROMPT, pass2Prompt, settings);
  const parsed = parseEditorialJson(pass2.text);

  if (!parsed.headlineLines.length || !parsed.captionLines.length) {
    throw new Error("AI ส่งข้อมูลพาดหัวหรือแคปชันไม่ครบถ้วน");
  }

  const captionText = sanitizeHumanThaiCaption(
    parsed.captionLines,
    `${article.photoCredit} (${article.sourceName})`
  );

  return {
    headlineLines: parsed.headlineLines,
    subheadline: parsed.subheadline,
    captionText,
    engineUsed: pass2.engineUsed,
  };
}

export async function reviseEditorialWithFeedback(params: {
  currentHeadlineLines: string[];
  currentSubheadline: string;
  currentCaptionText: string;
  sourceTitle: string;
  sourceSummary: string;
  sourceName: string;
  photoCredit: string;
  feedbackInstruction: string;
  settings: NewsroomSettings;
}): Promise<EditorialDraftOutput> {
  const prompt = `ผู้ตรวจอนุมัติสั่งแก้ไขดราฟต์ข่าวดังนี้:
คำสั่งแก้ไขจากผู้ตรวจ: "${params.feedbackInstruction}"

ข้อมูลข่าวต้นฉบับ:
- แหล่งข่าว: ${params.sourceName}
- หัวข้อ: ${params.sourceTitle}
- สรุป: ${params.sourceSummary}

ดราฟต์ปัจจุบัน:
- headlineLines: ${JSON.stringify(params.currentHeadlineLines)}
- subheadline: "${params.currentSubheadline}"
- captionText:
${params.currentCaptionText}

กรุณาปรับแก้ตามคำสั่งของผู้ตรวจอย่างเคร่งครัด โดยยังคงกฎเหล็ก: สำนวนมนุษย์เป็นกันเอง, พาดหัวหลัก 2-3 บรรทัดสั้นคม, พาดหัวรอง 1 บรรทัด, และ captionLines ไม่เกิน 4 บรรทัด (ไม่รวมบรรทัดเครดิตซึ่งระบบจะต่อท้ายเป็นบรรทัดที่ 5 ให้อัตโนมัติ) ส่งคืนเป็น JSON เท่านั้น`;

  const res = await callLlmJson(
    EDITORIAL_SYSTEM_PROMPT,
    prompt,
    params.settings
  );
  const parsed = parseEditorialJson(res.text);

  const captionText = sanitizeHumanThaiCaption(
    parsed.captionLines,
    `${params.photoCredit} (${params.sourceName})`
  );

  return {
    headlineLines: parsed.headlineLines.length
      ? parsed.headlineLines
      : params.currentHeadlineLines,
    subheadline: parsed.subheadline || params.currentSubheadline,
    captionText,
    engineUsed: res.engineUsed,
  };
}
