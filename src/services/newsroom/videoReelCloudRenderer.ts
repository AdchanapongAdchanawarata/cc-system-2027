import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import { Resvg } from "@resvg/resvg-js";
import ffmpegStatic from "ffmpeg-static";
import {
  NewsroomPostRecord,
  NewsroomSettings,
  formatThaiShortDateFromIso,
  getNewsroomPostById,
  loadNewsroomSettings,
  upsertNewsroomPost,
} from "./newsroomStore";
import { formatCleanWebsiteSourceName } from "./editorialAiService";
import { formatCaptionHtmlForTelegramPreview } from "./telegramApprovalService";

const MANDATORY_STEP_HASHTAGS = [
  "#STeP",
  "#CMUSTeP",
  "#MakeInnovationSimple",
  "#มช",
  "#CMU",
];

function resolveFfmpegPath(): string {
  const candidates = [
    process.env.FFMPEG_PATH || "",
    typeof ffmpegStatic === "string" ? ffmpegStatic : "",
    path.join(
      process.cwd(),
      "node_modules",
      "ffmpeg-static",
      process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg"
    ),
    "C:\\Users\\aaadc\\AppData\\Local\\Programs\\Python\\Python312\\Lib\\site-packages\\imageio_ffmpeg\\binaries\\ffmpeg-win-x86_64-v7.1.exe",
    "/usr/bin/ffmpeg",
    "ffmpeg",
  ].filter(Boolean);

  for (const bin of candidates) {
    try {
      if (bin !== "ffmpeg" && !fs.existsSync(bin)) continue;
      execFileSync(bin, ["-version"], { stdio: "ignore" });
      return bin;
    } catch {}
  }
  throw new Error("ไม่พบไบนารี FFmpeg บนเซิร์ฟเวอร์ (ffmpeg-static)");
}

function escapeXml(text: string): string {
  return String(text || "")
    .replace(/\u0E33/g, "\u0E4D\u0E32") // Decompose Thai sara-am for crisp HarfBuzz kerning in Resvg
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function countVisibleBaseChars(text: string): number {
  return String(text || "")
    .replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\u200B-\u200D\uFEFF]/g, "")
    .trim().length;
}

interface VideoSceneCue {
  line1: string;
  line2: string;
  spoken: string;
}

interface SceneVisualPlan {
  primaryQueryEn: string;
  backupQueryEn: string;
  narrationContextThai: string;
}

interface GeneratedVideoStoryboard {
  cues: VideoSceneCue[]; // 11-12 cues (~45 seconds total)
  scenes: SceneVisualPlan[]; // 7 distinct scenes (~6.4s each = ~45s)
  storyTopicSummaryEn: string;
  isAnimalStory: boolean;
  captionText: string;
}

let openRouter402CircuitTrippedAt = 0;
function isOpenRouterAvailable(orKey: string): boolean {
  if (!orKey) return false;
  if (
    openRouter402CircuitTrippedAt > 0 &&
    Date.now() - openRouter402CircuitTrippedAt < 5 * 60 * 1000
  ) {
    return false;
  }
  return true;
}

async function callEditorialLlm(
  sys: string,
  user: string,
  settings: NewsroomSettings
): Promise<string> {
  const orKey = (settings.openRouterApiKey || "").trim();
  if (isOpenRouterAvailable(orKey)) {
    for (const model of [
      "anthropic/claude-opus-5.6",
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
              "X-Title": "CMU STeP 45s Video Reel Storyboarder",
            },
            body: JSON.stringify({
              model,
              temperature: 0.45,
              max_tokens: 1850,
              messages: [
                { role: "system", content: sys },
                { role: "user", content: user },
              ],
            }),
            signal: AbortSignal.timeout(14000),
          }
        );
        if (res.status === 402) {
          openRouter402CircuitTrippedAt = Date.now();
          break;
        }
        if (res.ok) {
          const d = await res.json();
          const txt = d?.choices?.[0]?.message?.content || "";
          if (txt.trim()) return txt;
        }
      } catch {}
    }
  }

  const geminiKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    "";
  if (geminiKey) {
    for (const gModel of [
      "gemini-2.5-flash-lite",
      "gemini-flash-lite-latest",
      "gemini-3-flash-preview",
    ]) {
      try {
        const genConfig: Record<string, any> = { temperature: 0.45 };
        if (gModel.startsWith("gemini-3")) {
          genConfig.thinkingConfig = { thinkingLevel: "LOW" };
        }
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${gModel}:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: sys }] },
              contents: [{ role: "user", parts: [{ text: user }] }],
              generationConfig: genConfig,
            }),
            signal: AbortSignal.timeout(13000),
          }
        );
        if (!res.ok) continue;
        const d = await res.json();
        const txt =
          d?.candidates?.[0]?.content?.parts
            ?.map((p: any) => p.text || "")
            .join("") || "";
        if (txt.trim()) return txt;
      } catch {}
    }
  }

  throw new Error("AI Storyboard Engine ไม่ตอบสนองในขณะนี้");
}

async function fetchArticleExcerptAndPressImages(sourceUrl: string): Promise<{
  excerpt: string;
  articleImages: string[];
}> {
  const articleImages: string[] = [];
  let excerpt = "";
  try {
    const r = await fetch(sourceUrl, {
      headers: { "User-Agent": "Mozilla/5.0 Chrome/131.0" },
      signal: AbortSignal.timeout(6500),
    });
    if (!r.ok) return { excerpt, articleImages };
    const html = await r.text();

    for (const metaRe of [
      /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i,
    ]) {
      const mm = metaRe.exec(html);
      if (mm?.[1]) {
        try {
          articleImages.push(new URL(mm[1], sourceUrl).href);
        } catch {}
      }
    }

    const scope =
      /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html)?.[1] || html;
    const ps: string[] = [];
    const pRe = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
    let m: RegExpExecArray | null;
    while ((m = pRe.exec(scope)) && ps.length < 12) {
      const t = m[1].replace(/<[^>]+>/g, "").trim();
      if (t.length >= 60) ps.push(t);
    }
    excerpt = ps.join("\n").slice(0, 3400);
  } catch {}
  return { excerpt, articleImages };
}

async function generate45SecVideoStoryboard(
  post: NewsroomPostRecord,
  settings: NewsroomSettings
): Promise<{ storyboard: GeneratedVideoStoryboard; articleImages: string[] }> {
  const webName = formatCleanWebsiteSourceName(
    post.sourceName,
    post.photoCredit,
    post.sourceUrl
  );
  const { excerpt, articleImages } = await fetchArticleExcerptAndPressImages(
    post.sourceUrl
  );
  if (post.sourceImageUrl && !articleImages.includes(post.sourceImageUrl)) {
    articleImages.unshift(post.sourceImageUrl);
  }

  const sys = `คุณคือนักเขียนบทและผู้กำกับภาพวิดีโอสั้นความยาว 45 วินาที (Reels 45s) มืออาชีพของ CMU STeP
หน้าที่ของคุณคือเขียนบทพากย์ภาษาไทย 12 ช่วงซับไตเติล (CUE_1 ถึง CUE_12) ที่เล่าเรื่องอย่างครบถ้วน สมบูรณ์ ลึกซึ้งแต่เข้าใจง่ายมากเหมือนเพื่อนเล่าให้ฟังในเทคเดียว (~43-47 วินาที) พร้อมออกแบบ "ฟุตเทจวิดีโอเคลื่อนไหว 7 ฉากที่ไม่ซ้ำกันเลย (SCENE_1 ถึง SCENE_7)" ให้ตรงกับเนื้อหาที่กำลังพูดในแต่ละช่วง 100%

กฎเหล็กบทพากย์ 45 วินาที (12 ช่วงซับไตเติล):
1. ความยาวรวมทั้ง 12 ช่วงเมื่อผู้บรรยายอ่านออกเสียงปกติ ต้องพอดี ~43-47 วินาที (แต่ละ CUE เป็น 1 ประโยคที่สมบูรณ์ มีเนื้อหาสาระชัดเจน ยาวประมาณ 28-44 ตัวอักษร แบ่งเป็น 2 บรรทัดด้วย "|")
2. โครงสร้างการเล่าเรื่อง 12 ช่วงให้สมบูรณ์ครบถ้วน:
   - CUE 1-2: เปิดประเด็นชวนสงสัยที่เชื่อมกับชีวิตจริงของคนฟังทันที
   - CUE 3-4: อธิบายปัญหาเดิมที่คนส่วนใหญ่เผชิญหรือเข้าใจผิดมาตลอด
   - CUE 5-7: เจาะลึกสิ่งที่ทีมวิจัยค้นพบใหม่ (ที่ไหน ค้นพบกลไกอะไร อธิบายด้วยภาษามนุษย์ 100% ไม่ใช้ศัพท์เทคนิคยาก)
   - CUE 8-10: อธิบายว่ากลไกนี้ส่งผลอย่างไร ทำไมถึงเปลี่ยนความเข้าใจเดิม และมีหลักฐาน/ผลลัพธ์ชัดเจนอย่างไร
   - CUE 11-12: สรุปประโยชน์ต่อผู้คน การแพทย์ เกษตรกร หรืออนาคตการรักษา/ประยุกต์ใช้จริงอย่างอบอุ่นน่าติดตาม
3. ในแต่ละ CUE แบ่งซับไตเติล 2 บรรทัดด้วย "|" โดย "ห้ามฉีกคำภาษาไทยกลางคำเด็ดขาด!" (บรรทัดละ 14-24 ตัวอักษร) และห้ามมีคำอังกฤษแปลกปลอมคั่นประโยคไทย

กฎเหล็กการกำกับฟุตเทจวิดีโอ 7 ฉาก (SCENE_1..SCENE_7 — ห้ามซ้ำกันเด็ดขาด!):
1. แต่ละฉากให้ระบุคำค้นหาคลิปวิดีโอสต็อกภาษาอังกฤษ 2 ชุดคั่นด้วย "|" คือ: "คำค้นหลัก 2-3 คำ | คำค้นสำรอง 2 คำ"
2. คำค้นต้องเป็นภาพคนจริง/สถานที่จริง/อุปกรณ์จริงในคลัง Stock Video ระดับมืออาชีพที่สื่อความหมายตรงกับประโยคที่พูดในฉากนั้น เช่น:
   - "pouring wine glass | whiskey glass bar"
   - "man stressed headache | person thinking night"
   - "brain mri scan | neurology brain"
   - "scientist laboratory pipette | researcher test tube"
   - "microscope laboratory | biology cell microscope"
   - "medical technology screen | dna research lab"
   - "doctor talking patient | happy healthy person"
3. ห้ามค้นหาหรือใช้ภาพ "หนูทดลอง (rat/mouse)", แมลง, หรือสัตว์ทดลองในข่าวสุขภาพ/สมองของมนุษย์เด็ดขาด! (ยกเว้นข่าวนั้นเป็นข่าวสัตว์โดยตรงเท่านั้น) และทั้ง 7 ฉากต้องเป็นมุมภาพที่แตกต่างกันทั้งหมด ห้ามซ้ำคำค้นเดียวกัน!
4. เขียน <CAPTION> 4 ย่อหน้าสั้นๆ อ่านง่าย ได้ใจความครบถ้วน ห้ามมีข้อย่อย • ห้ามมีลิงก์ URL และ <HASHTAGS> คำไทย 3 คำ

ส่งคำตอบตามแท็กนี้เท่านั้น:
<TOPIC_EN>1-sentence English summary of the human-centric story topic</TOPIC_EN>
<IS_ANIMAL_STORY>NO</IS_ANIMAL_STORY>
<SCENE_1>primary 2-3 English words | backup 2 English words</SCENE_1>
<SCENE_2>primary 2-3 English words | backup 2 English words</SCENE_2>
<SCENE_3>primary 2-3 English words | backup 2 English words</SCENE_3>
<SCENE_4>primary 2-3 English words | backup 2 English words</SCENE_4>
<SCENE_5>primary 2-3 English words | backup 2 English words</SCENE_5>
<SCENE_6>primary 2-3 English words | backup 2 English words</SCENE_6>
<SCENE_7>primary 2-3 English words | backup 2 English words</SCENE_7>
<CUE_1>บรรทัดบน | บรรทัดล่าง</CUE_1>
<CUE_2>บรรทัดบน | บรรทัดล่าง</CUE_2>
<CUE_3>บรรทัดบน | บรรทัดล่าง</CUE_3>
<CUE_4>บรรทัดบน | บรรทัดล่าง</CUE_4>
<CUE_5>บรรทัดบน | บรรทัดล่าง</CUE_5>
<CUE_6>บรรทัดบน | บรรทัดล่าง</CUE_6>
<CUE_7>บรรทัดบน | บรรทัดล่าง</CUE_7>
<CUE_8>บรรทัดบน | บรรทัดล่าง</CUE_8>
<CUE_9>บรรทัดบน | บรรทัดล่าง</CUE_9>
<CUE_10>บรรทัดบน | บรรทัดล่าง</CUE_10>
<CUE_11>บรรทัดบน | บรรทัดล่าง</CUE_11>
<CUE_12>บรรทัดบน | บรรทัดล่าง</CUE_12>
<CAPTION>...</CAPTION>
<HASHTAGS>#แท็ก1 #แท็ก2 #แท็ก3</HASHTAGS>`;

  const user = `ข่าวต้นน้ำจาก ${webName}:
หัวข้อ: ${post.sourceTitle}
สรุป: ${post.sourceSummary}
รายละเอียดเต็ม:
${excerpt || post.sourceSummary}`;

  const rawText = await callEditorialLlm(sys, user, settings);
  const extract = (tag: string) => {
    const m = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i").exec(rawText);
    return (m?.[1] || "").trim();
  };

  const cues: VideoSceneCue[] = [];
  for (let i = 1; i <= 12; i++) {
    const raw = extract(`CUE_${i}`).replace(/[\r\n]+/g, " ").trim();
    if (!raw) continue;
    const parts = raw
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean);
    const line1 = parts[0] || raw;
    const line2 = parts[1] || "";
    const spoken = [line1, line2]
      .filter(Boolean)
      .join(" ")
      .replace(/([\u0E00-\u0E7F])\s+and\s+([\u0E00-\u0E7F])/gi, "$1 และ $2")
      .replace(/\s{2,}/g, " ")
      .trim();
    cues.push({ line1, line2, spoken });
  }

  if (cues.length < 8) {
    throw new Error("สร้างบทพากย์วิดีโอ 45 วินาทีไม่ครบถ้วน");
  }

  const isAnimalStory =
    extract("IS_ANIMAL_STORY").toUpperCase() === "YES" ||
    /\b(bee|bees|dog|cat|wildlife|bird|whale|fish|elephant|animal|livestock|cattle)\b/i.test(
      post.sourceTitle
    );

  const scenes: SceneVisualPlan[] = [];
  for (let s = 1; s <= 7; s++) {
    const rawScene = extract(`SCENE_${s}`);
    const [pRaw, bRaw] = rawScene.split("|").map((x) =>
      String(x || "")
        .replace(/[^a-zA-Z0-9\s]/g, " ")
        .replace(/\s{2,}/g, " ")
        .trim()
    );
    const cueStartIdx = Math.min(
      cues.length - 1,
      Math.floor(((s - 1) * cues.length) / 7)
    );
    scenes.push({
      primaryQueryEn: pRaw || "scientist laboratory",
      backupQueryEn: bRaw || "medical research",
      narrationContextThai: cues
        .slice(cueStartIdx, cueStartIdx + 2)
        .map((c) => c.spoken)
        .join(" "),
    });
  }

  const capBody = extract("CAPTION")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/([\u0E00-\u0E7F])\s+and\s+([\u0E00-\u0E7F])/gi, "$1 และ $2")
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[•▪▸\-*]|(?:\d+[.)]))\s+/, "").trimEnd())
    .filter((l) => !/^(?:ที่มา|ภาพและข้อมูล)/i.test(l.trim()))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const extraTags = extract("HASHTAGS")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .split(/[\s,]+/)
    .map((t) =>
      t
        .replace(/^#+/, "")
        .replace(/[^A-Za-z0-9_\u0E00-\u0E7F]/g, "")
        .trim()
    )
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

  const hashtags = [
    ...MANDATORY_STEP_HASHTAGS,
    ...(extraTags.length
      ? extraTags
      : ["#นวัตกรรม", "#เทคโนโลยี", "#ความรู้รอบตัว"]),
  ].join(" ");

  return {
    storyboard: {
      cues,
      scenes,
      storyTopicSummaryEn: extract("TOPIC_EN") || post.sourceTitle,
      isAnimalStory,
      captionText: `${capBody}\n\nที่มา: ${webName}\n${hashtags}`,
    },
    articleImages,
  };
}

interface VisualCandidate {
  assetKey: string; // Unique dedup key (e.g. "pixabay_vid:257265" or URL)
  kind: "video" | "photo";
  downloadUrl: string;
  thumbnailUrl?: string; // Fast ~25KB preview JPEG for instant AI Vision audit + focal crop BEFORE downloading .mp4!
  tags?: string;
  label: string;
}

interface VisionAuditAndFocalResult {
  pass: boolean;
  cx: number; // 0..100 horizontal center of main subject so 9:16 crop centers the glass/face/device perfectly!
  cy: number; // 0..100 vertical center of main subject
}

/**
 * Combined AI Multimodal Vision Relevance Judge + Smart Focal-Center Locator:
 * 1) Rejects burned-in text/subtitles/watermarks/charts
 * 2) Rejects lab rats/mice/animals on human stories & rejects visually unrelated clips
 * 3) Returns exact `(cx, cy)` (0-100) center of the primary visual subject (e.g. wine/whiskey glass, face, brain, microscope)
 *    so `16:9 -> 9:16` cropping NEVER slices the subject off on the left or right edge!
 */
async function auditVisualAndDetectFocalCenter(params: {
  imageBuffer: Buffer;
  mimeType: string;
  storyTopicEn: string;
  sceneQueryEn: string;
  narrationThai: string;
  isAnimalStory: boolean;
  settings: NewsroomSettings;
}): Promise<VisionAuditAndFocalResult> {
  const b64 = params.imageBuffer.toString("base64");
  const animalBanRule = params.isAnimalStory
    ? ""
    : "\n- IMMEDIATELY REJECT (pass: false) if the image shows lab rats, mice, rodents, insects, or animals!";

  const prompt = `Audit this candidate visual frame for a 9:16 vertical news video Reel and locate its main focal subject.
Story topic: "${params.storyTopicEn}"
Current spoken narration: "${params.narrationThai}"
Expected visual subject: "${params.sceneQueryEn}"

Reject rules (set "pass": false if ANY apply):
- Has overlaid words, subtitles, title cards, watermarks, charts/graphs with text labels, or website UI.
- Visually unrelated to the story or spoken narration (e.g. cartoons, 3D abstract sci-fi slop, random unrelated plants/food, maps, book covers).${animalBanRule}
- Main object is so blurry or cut off that it makes a poor visual.

If valid ("pass": true), locate the exact center of the SINGLE most important focal object (e.g. the glass/drink itself, the brain scan, the scientist/microscope, the person's face) as percentages 0..100 ("cx": 0=left..100=right, "cy": 0=top..100=bottom).
Return ONLY valid JSON:
{"pass": true, "cx": 50, "cy": 45}`;

  const parseAuditJson = (raw: string): VisionAuditAndFocalResult | null => {
    const m = /\{[\s\S]*?\}/.exec(raw || "");
    if (!m) return null;
    try {
      const obj = JSON.parse(m[0]);
      const pass = Boolean(obj.pass);
      const cx = Number.isFinite(Number(obj.cx))
        ? Math.min(92, Math.max(8, Math.round(Number(obj.cx))))
        : 50;
      const cy = Number.isFinite(Number(obj.cy))
        ? Math.min(88, Math.max(12, Math.round(Number(obj.cy))))
        : 45;
      return { pass, cx, cy };
    } catch {
      return null;
    }
  };

  const orKey = (params.settings.openRouterApiKey || "").trim();
  if (isOpenRouterAvailable(orKey)) {
    for (const vModel of [
      "anthropic/claude-haiku-5.5",
      "anthropic/claude-sonnet-5.6",
    ]) {
      try {
        const res = await fetch(
          "https://openrouter.ai/api/v1/chat/completions",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${orKey}`,
            },
            body: JSON.stringify({
              model: vModel,
              temperature: 0,
              max_tokens: 60,
              messages: [
                {
                  role: "user",
                  content: [
                    { type: "text", text: prompt },
                    {
                      type: "image_url",
                      image_url: {
                        url: `data:${params.mimeType};base64,${b64}`,
                      },
                    },
                  ],
                },
              ],
            }),
            signal: AbortSignal.timeout(4500),
          }
        );
        if (res.status === 402) {
          openRouter402CircuitTrippedAt = Date.now();
          break;
        }
        if (res.ok) {
          const d = await res.json();
          const parsed = parseAuditJson(
            String(d?.choices?.[0]?.message?.content || "")
          );
          if (parsed) return parsed;
        }
      } catch {}
    }
  }

  const geminiKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    "";
  if (geminiKey) {
    for (const gModel of [
      "gemini-2.5-flash-lite",
      "gemini-flash-lite-latest",
      "gemini-3-flash-preview",
    ]) {
      try {
        const genConfig: Record<string, any> = { temperature: 0 };
        if (gModel.startsWith("gemini-3")) {
          genConfig.thinkingConfig = { thinkingLevel: "LOW" };
        }
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${gModel}:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [
                {
                  role: "user",
                  parts: [
                    { text: prompt },
                    {
                      inlineData: {
                        mimeType: params.mimeType,
                        data: b64,
                      },
                    },
                  ],
                },
              ],
              generationConfig: genConfig,
            }),
            signal: AbortSignal.timeout(5000),
          }
        );
        if (!res.ok) continue;
        const d = await res.json();
        const txt =
          d?.candidates?.[0]?.content?.parts
            ?.map((p: any) => p.text || "")
            .join("") || "";
        const parsed = parseAuditJson(txt);
        if (parsed) return parsed;
      } catch {}
    }
  }

  return { pass: true, cx: 50, cy: 45 };
}

async function searchPixabayMovingVideos(
  queryEn: string,
  pixabayKey: string,
  isAnimalStory: boolean
): Promise<VisualCandidate[]> {
  if (!pixabayKey || !queryEn) return [];
  const list: VisualCandidate[] = [];
  try {
    const r = await fetch(
      `https://pixabay.com/api/videos/?key=${encodeURIComponent(
        pixabayKey
      )}&q=${encodeURIComponent(
        queryEn
      )}&video_type=film&safesearch=true&per_page=7`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (!r.ok) return [];
    const j = await r.json();
    for (const hit of j?.hits || []) {
      const tags = String(hit?.tags || "");
      if (
        !isAnimalStory &&
        /\b(rat|rats|mouse|mice|rodent|hamster|guinea pig|insect|spider|worm)\b/i.test(
          tags
        )
      ) {
        continue;
      }
      const vids = hit?.videos || {};
      // Prefer fast HD small/medium stream (960x540..1920x1080, 0.5MB..8MB) so all 7 moving clips download in <2.5s!
      const chosenStream =
        vids.small?.url && (vids.small?.width || 0) >= 960
          ? vids.small
          : vids.medium?.url
          ? vids.medium
          : vids.small;
      const thumb =
        chosenStream?.thumbnail ||
        vids.small?.thumbnail ||
        vids.medium?.thumbnail;
      if (chosenStream?.url) {
        list.push({
          assetKey: `pixabay_vid:${hit.id}`,
          kind: "video",
          downloadUrl: chosenStream.url,
          thumbnailUrl: thumb,
          tags,
          label: `pixabay_video:${hit.id}:${queryEn}`,
        });
      }
    }
  } catch {}
  return list;
}

async function gatherCandidatesForScenePlan(params: {
  plan: SceneVisualPlan;
  isAnimalStory: boolean;
  settings: NewsroomSettings;
}): Promise<VisualCandidate[]> {
  const candidates: VisualCandidate[] = [];
  const pixabayKey = (
    params.settings.pixabayApiKey ||
    process.env.PIXABAY_API_KEY ||
    ""
  ).trim();
  const pexelsKey = (
    params.settings.pexelsApiKey ||
    process.env.PEXELS_API_KEY ||
    ""
  ).trim();

  // 1. Primary & Backup Moving Cinema Videos from Pixabay Film API (Real Camera Footage!)
  const [pxPrimary, pxBackup] = await Promise.all([
    searchPixabayMovingVideos(
      params.plan.primaryQueryEn,
      pixabayKey,
      params.isAnimalStory
    ),
    params.plan.backupQueryEn &&
    params.plan.backupQueryEn !== params.plan.primaryQueryEn
      ? searchPixabayMovingVideos(
          params.plan.backupQueryEn,
          pixabayKey,
          params.isAnimalStory
        )
      : Promise.resolve([]),
  ]);
  candidates.push(...pxPrimary, ...pxBackup);

  // If primary 3-word query was too narrow on Pixabay, also try the last 2 core words so moving video coverage is ~100%!
  if (candidates.length < 3 && pixabayKey) {
    const words = params.plan.primaryQueryEn.split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      const broader = await searchPixabayMovingVideos(
        words.slice(-2).join(" "),
        pixabayKey,
        params.isAnimalStory
      );
      candidates.push(...broader);
    }
  }

  // 2. Optional Pexels Moving Video API (if key ever present)
  if (pexelsKey) {
    try {
      const r = await fetch(
        `https://api.pexels.com/videos/search?query=${encodeURIComponent(
          params.plan.primaryQueryEn
        )}&orientation=portrait&size=medium&per_page=4`,
        {
          headers: { Authorization: pexelsKey },
          signal: AbortSignal.timeout(4000),
        }
      );
      if (r.ok) {
        const j = await r.json();
        for (const v of j?.videos || []) {
          const files: any[] = Array.isArray(v?.video_files)
            ? v.video_files
            : [];
          const best =
            files.find(
              (f) =>
                f.file_type === "video/mp4" &&
                (f.height || 0) >= 720 &&
                (f.height || 0) <= 1920
            ) || files.find((f) => f.file_type === "video/mp4");
          if (best?.link) {
            candidates.push({
              assetKey: `pexels_vid:${v.id}`,
              kind: "video",
              downloadUrl: best.link,
              thumbnailUrl: v.image,
              label: `pexels_video:${v.id}`,
            });
          }
        }
      }
    } catch {}
  }

  // 3. Wikimedia Commons HD Videos & High-Res Photography Fallback (only if moving stock videos didn't match)
  const coreWords = params.plan.primaryQueryEn
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 2)
    .join(" ");
  if (candidates.length < 3 && coreWords) {
    try {
      const pu = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        `filetype:bitmap ${coreWords}`
      )}&gsrnamespace=6&gsrlimit=5&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=1280&format=json`;
      const pr = await fetch(pu, {
        headers: {
          "User-Agent":
            "CmuStepEduReelBot/1.0 (https://step.cmu.ac.th; contact: info@step.cmu.ac.th)",
        },
        signal: AbortSignal.timeout(3000),
      });
      if (pr.ok) {
        const pj = await pr.json();
        for (const p of Object.values<any>(pj?.query?.pages || {})) {
          const title = String(p?.title || "");
          if (
            !params.isAnimalStory &&
            /\b(rat|rats|mouse|mice|rodent)\b/i.test(title)
          ) {
            continue;
          }
          const ii = (p?.imageinfo || [])[0] || {};
          const fastUrl = String(ii.thumburl || ii.url || "");
          if (
            fastUrl &&
            /^image\/(jpeg|png|webp)$/i.test(ii.mime || "") &&
            (ii.width || 0) >= 850 &&
            (ii.height || 0) >= 550 &&
            !/diagram|chart|graph|map|logo|icon|page|text|table|poster|document/i.test(
              title
            )
          ) {
            candidates.push({
              assetKey: `wiki_img:${title}`,
              kind: "photo",
              downloadUrl: fastUrl,
              thumbnailUrl: fastUrl,
              label: `wikimedia_photo:${title.slice(0, 40)}`,
            });
          }
        }
      }
    } catch {}
  }

  return candidates;
}

interface VerifiedSceneChoice {
  sceneIdx: number;
  durationSec: number;
  candidate: VisualCandidate;
  cx: number;
  cy: number;
}

/**
 * Stage A (Ultra-Fast Single-Call Multimodal Vision Director & Focal-Center Locator):
 * 1) Searches Pixabay Moving Film Videos for all 7 scenes in parallel (~0.9s)
 * 2) Pre-assigns 2 distinct candidate clips (Option A & Option B) per scene so ZERO clip ID is EVER duplicated across the 7 scenes!
 * 3) Downloads their tiny ~25KB preview JPEGs in parallel (~0.6s) and sends ALL candidates in **ONE SINGLE Multimodal AI Vision call** (~2.2s, 1 API request instead of 21 — zero 15-RPM throttling!)
 *    to pick the best topic-matching clip per scene AND locate its exact `(cx, cy)` focal center for centered 9:16 cropping!
 */
async function selectSevenUniqueVerifiedScenes(params: {
  storyboard: GeneratedVideoStoryboard;
  totalDurSec: number;
  settings: NewsroomSettings;
}): Promise<VerifiedSceneChoice[]> {
  const sceneCount = params.storyboard.scenes.length; // 7
  const baseDur = params.totalDurSec / sceneCount;

  const allCandidateLists = await Promise.all(
    params.storyboard.scenes.map((plan) =>
      gatherCandidatesForScenePlan({
        plan,
        isAnimalStory: params.storyboard.isAnimalStory,
        settings: params.settings,
      })
    )
  );

  // Pre-claim up to 2 unique candidates (A & B) per scene so no two scenes can EVER share the same clip!
  const claimedKeys = new Set<string>();
  const sceneOptions: Array<{
    sceneIdx: number;
    durationSec: number;
    plan: SceneVisualPlan;
    options: VisualCandidate[];
  }> = [];

  const allFlattenedMoving = allCandidateLists
    .flat()
    .filter((c) => c.kind === "video");

  for (let sIdx = 0; sIdx < sceneCount; sIdx++) {
    const dur =
      sIdx === sceneCount - 1
        ? Number((params.totalDurSec - baseDur * (sceneCount - 1)).toFixed(3))
        : Number(baseDur.toFixed(3));
    const plan = params.storyboard.scenes[sIdx];
    const avail = allCandidateLists[sIdx]
      .filter((c) => !claimedKeys.has(c.assetKey))
      .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "video" ? -1 : 1));

    const pickedOpts: VisualCandidate[] = [];
    for (const c of avail) {
      if (pickedOpts.length >= 2) break;
      claimedKeys.add(c.assetKey);
      pickedOpts.push(c);
    }
    if (pickedOpts.length === 0) {
      const extra = allFlattenedMoving.find(
        (c) => !claimedKeys.has(c.assetKey)
      );
      if (extra) {
        claimedKeys.add(extra.assetKey);
        pickedOpts.push(extra);
      }
    }
    if (pickedOpts.length > 0) {
      sceneOptions.push({
        sceneIdx: sIdx,
        durationSec: dur,
        plan,
        options: pickedOpts,
      });
    }
  }

  // Fetch all ~25KB preview thumbnails concurrently (~0.6s)
  const thumbMap = new Map<string, { b64: string; mime: string }>();
  await Promise.all(
    sceneOptions
      .flatMap((so) => so.options)
      .map(async (cand) => {
        const tUrl = cand.thumbnailUrl || cand.downloadUrl;
        try {
          const r = await fetch(tUrl, {
            headers: { "User-Agent": "Mozilla/5.0 Chrome/131.0" },
            signal: AbortSignal.timeout(2400),
          });
          if (!r.ok) return;
          const cType =
            (r.headers.get("content-type") || "").split(";")[0].trim() ||
            "image/jpeg";
          if (!cType.startsWith("image/")) return;
          const buf = Buffer.from(await r.arrayBuffer());
          if (buf.length >= 2000 && buf.length <= 1_500_000) {
            thumbMap.set(cand.assetKey, {
              b64: buf.toString("base64"),
              mime: cType,
            });
          }
        } catch {}
      })
  );

  // Build ONE SINGLE Multimodal Vision prompt covering all 7 scenes!
  const geminiParts: any[] = [];
  const animalRule = params.storyboard.isAnimalStory
    ? ""
    : " NEVER pick any option showing lab rats, mice, rodents, or insects!";

  geminiParts.push({
    text: `You are the Visual Director for a 9:16 vertical science news video Reel about: "${params.storyboard.storyTopicSummaryEn}".
For each scene below, choose the better option ("A" or "B") that:
1) Best matches the spoken Thai narration and expected visual subject,
2) Has ZERO burned-in text, watermarks, or charts,${animalRule}
3) And locate the exact center ("cx": 0..100 left-to-right, "cy": 0..100 top-to-bottom) of the main focal object (e.g. the wine/whiskey glass itself, the human face, the brain scan, the pipette/microscope) so our 9:16 vertical crop places that object dead-center without cutting it off!`,
  });

  for (const so of sceneOptions) {
    geminiParts.push({
      text: `\n--- SCENE ${so.sceneIdx + 1} (Narration: "${so.plan.narrationContextThai}" | Subject: "${so.plan.primaryQueryEn}") ---`,
    });
    so.options.forEach((opt, oIdx) => {
      const letter = oIdx === 0 ? "A" : "B";
      const th = thumbMap.get(opt.assetKey);
      if (th) {
        geminiParts.push({ text: `Scene ${so.sceneIdx + 1} Option ${letter}:` });
        geminiParts.push({
          inlineData: { mimeType: th.mime, data: th.b64 },
        });
      }
    });
  }

  geminiParts.push({
    text: `\nReturn ONLY valid JSON array with one object per scene:
[{"scene": 1, "pick": "A", "cx": 50, "cy": 45}, ...]`,
  });

  const decisionMap = new Map<number, { pick: "A" | "B"; cx: number; cy: number }>();
  const geminiKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    "";

  if (geminiKey) {
    for (const gModel of [
      "gemini-2.5-flash-lite",
      "gemini-flash-lite-latest",
      "gemini-3-flash-preview",
    ]) {
      try {
        const genConfig: Record<string, any> = { temperature: 0 };
        if (gModel.startsWith("gemini-3")) {
          genConfig.thinkingConfig = { thinkingLevel: "LOW" };
        }
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${gModel}:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ role: "user", parts: geminiParts }],
              generationConfig: genConfig,
            }),
            signal: AbortSignal.timeout(8500),
          }
        );
        if (!res.ok) continue;
        const d = await res.json();
        const txt =
          d?.candidates?.[0]?.content?.parts
            ?.map((p: any) => p.text || "")
            .join("") || "";
        const arrMatch = /\[[\s\S]*\]/.exec(txt);
        if (arrMatch) {
          const parsed = JSON.parse(arrMatch[0]);
          if (Array.isArray(parsed)) {
            for (const row of parsed) {
              const scNum = Number(row?.scene);
              if (scNum >= 1 && scNum <= 10) {
                decisionMap.set(scNum - 1, {
                  pick: String(row?.pick || "A").toUpperCase() === "B" ? "B" : "A",
                  cx: Number.isFinite(Number(row?.cx))
                    ? Math.min(92, Math.max(8, Math.round(Number(row.cx))))
                    : 50,
                  cy: Number.isFinite(Number(row?.cy))
                    ? Math.min(88, Math.max(12, Math.round(Number(row.cy))))
                    : 45,
                });
              }
            }
            break;
          }
        }
      } catch {}
    }
  }

  return sceneOptions.map((so) => {
    const dec = decisionMap.get(so.sceneIdx);
    const chosenCand =
      dec?.pick === "B" && so.options[1] ? so.options[1] : so.options[0];
    return {
      sceneIdx: so.sceneIdx,
      durationSec: so.durationSec,
      candidate: chosenCand,
      cx: dec?.cx ?? 50,
      cy: dec?.cy ?? 45,
    };
  });
}

/**
 * Stage B: Downloads the winning asset and encodes a 720x1280 (9:16 HD) segment
 * using AI Vision's exact `(cx, cy)` focal-center crop so objects (wine glasses, faces, brain scans, microscopes)
 * are ALWAYS centered inside the vertical frame!
 */
async function downloadAndEncodeFocalCroppedScene(params: {
  choice: VerifiedSceneChoice;
  workDir: string;
  ffmpegBin: string;
}): Promise<string> {
  const { choice, workDir, ffmpegBin } = params;
  const outMp4 = path.join(workDir, `scene_${choice.sceneIdx + 1}.mp4`);

  const res = await fetch(choice.candidate.downloadUrl, {
    headers: { "User-Agent": "Mozilla/5.0 Chrome/131.0" },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) {
    throw new Error(`Download failed for ${choice.candidate.label}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());

  const cxFrac = (choice.cx / 100).toFixed(3);
  const cyFrac = (choice.cy / 100).toFixed(3);
  // Focal-centered 9:16 crop: scales to cover 720x1280, then centers crop window directly on `(iw*cxFrac, ih*cyFrac)` clamped safely in bounds!
  const focalCropFilter = `scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280:'min(max(iw*${cxFrac}-360,0),iw-720)':'min(max(ih*${cyFrac}-640,0),ih-1280)',fps=24,setsar=1,format=yuv420p`;

  if (choice.candidate.kind === "video") {
    const ext = choice.candidate.downloadUrl.toLowerCase().includes(".webm")
      ? "webm"
      : "mp4";
    const rawVid = path.join(workDir, `raw_v_${choice.sceneIdx + 1}.${ext}`);
    fs.writeFileSync(rawVid, buf);

    execFileSync(
      ffmpegBin,
      [
        "-y",
        "-stream_loop",
        "-1",
        "-i",
        rawVid,
        "-t",
        choice.durationSec.toFixed(3),
        "-vf",
        focalCropFilter,
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-crf",
        "20",
        outMp4,
      ],
      { stdio: "ignore" }
    );
    return outMp4;
  }

  // Photo fallback with focal-centered crop + smooth documentary camera zoom
  const rawImg = path.join(workDir, `raw_i_${choice.sceneIdx + 1}.jpg`);
  const croppedImg = path.join(workDir, `crop_i_${choice.sceneIdx + 1}.jpg`);
  fs.writeFileSync(rawImg, buf);

  execFileSync(
    ffmpegBin,
    [
      "-y",
      "-i",
      rawImg,
      "-vf",
      `scale=820:1458:force_original_aspect_ratio=increase,crop=820:1458:'min(max(iw*${cxFrac}-410,0),iw-820)':'min(max(ih*${cyFrac}-729,0),ih-1458)',setsar=1`,
      "-q:v",
      "2",
      croppedImg,
    ],
    { stdio: "ignore" }
  );

  const frames = Math.max(24, Math.ceil(choice.durationSec * 24) + 4);
  const zoomExpr =
    choice.sceneIdx % 2 === 0
      ? `z='min(zoom+0.0007,1.11)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'`
      : `z='if(eq(on,1),1.11,max(zoom-0.0007,1.00))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'`;

  execFileSync(
    ffmpegBin,
    [
      "-y",
      "-loop",
      "1",
      "-i",
      croppedImg,
      "-t",
      choice.durationSec.toFixed(3),
      "-vf",
      `zoompan=${zoomExpr}:d=${frames}:s=720x1280:fps=24,setsar=1,format=yuv420p`,
      "-an",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-crf",
      "20",
      outMp4,
    ],
    { stdio: "ignore" }
  );
  return outMp4;
}

function renderCueOverlayPngWithVdoTemplate(params: {
  preScaledTemplateDataUri: string;
  fontPath: string;
  line1: string;
  line2: string;
}): Buffer {
  const maxBaseLen = Math.max(
    countVisibleBaseChars(params.line1),
    countVisibleBaseChars(params.line2)
  );
  const fontSize =
    maxBaseLen > 28
      ? 25
      : maxBaseLen > 24
      ? 28
      : maxBaseLen > 20
      ? 30
      : 32;
  const strokeW = Math.max(6, Math.round(fontSize * 0.22));

  const hasTwoLines = Boolean(params.line2 && params.line2.trim());
  const y1 = hasTwoLines ? 1041 : 1070;
  const y2 = 1088;

  const textElements = hasTwoLines
    ? `<text x="360" y="${y1}" stroke="#0F172A" stroke-width="${strokeW}" stroke-linejoin="round" paint-order="stroke fill" fill="#FFFFFF">${escapeXml(
        params.line1
      )}</text>
       <text x="360" y="${y2}" stroke="#0F172A" stroke-width="${strokeW}" stroke-linejoin="round" paint-order="stroke fill" fill="#FFFFFF">${escapeXml(
        params.line2
      )}</text>`
    : `<text x="360" y="${y1}" stroke="#0F172A" stroke-width="${strokeW}" stroke-linejoin="round" paint-order="stroke fill" fill="#FFFFFF">${escapeXml(
        params.line1
      )}</text>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280" viewBox="0 0 720 1280">
  <defs>
    <filter id="subShadow" x="-15%" y="-15%" width="130%" height="130%">
      <feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#000000" flood-opacity="0.50" />
    </filter>
  </defs>
  <image href="${params.preScaledTemplateDataUri}" x="0" y="0" width="720" height="1280" preserveAspectRatio="none" />
  <g filter="url(#subShadow)" font-family="LINE Seed Sans TH" font-weight="800" font-size="${fontSize}" text-anchor="middle">
    ${textElements}
  </g>
</svg>`;

  const resvg = new Resvg(svg, {
    font: {
      fontFiles: [params.fontPath],
      loadSystemFonts: false,
      defaultFontFamily: "LINE Seed Sans TH",
    },
  });
  return resvg.render().asPng();
}

export async function renderAndDeliverQueuedVideoReel(params: {
  postId: string;
  appOrigin: string;
}): Promise<{
  ok: boolean;
  post?: NewsroomPostRecord;
  videoFileId?: string;
  durationSec?: number;
  movingVideoScenesCount?: number;
  totalScenesCount?: number;
  error?: string;
}> {
  const settings = await loadNewsroomSettings();
  const post = await getNewsroomPostById(params.postId);
  if (!post) {
    return { ok: false, error: "ไม่พบรายการคลิปวิดีโอในคิว" };
  }

  const elKey = (settings.elevenLabsApiKey || "").trim();
  if (!elKey) {
    return { ok: false, error: "ยังไม่ได้ตั้งค่า ElevenLabs API Key ในระบบ" };
  }

  const templatePath = path.join(
    process.cwd(),
    "vdo_template",
    "16_9_frame.png"
  );
  if (!fs.existsSync(templatePath)) {
    return {
      ok: false,
      error: "ไม่พบไฟล์ต้นฉบับ vdo_template/16_9_frame.png",
    };
  }

  const fontPath = path.join(
    process.cwd(),
    "public",
    "fonts",
    "lineseed",
    "LINESeedSansTH_XBd.ttf"
  );
  const bgmMp3Path = path.join(
    process.cwd(),
    "public",
    "audio",
    "step_innovation_tech_bgm.mp3"
  );
  const ffmpegBin = resolveFfmpegPath();
  const voiceId = settings.elevenLabsVoiceId || "2rg92Q2u0RWu8LiUcLQA";

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "step_cloud_reel45_"));
  try {
    // 1. Pre-scale vdo_template/16_9_frame.png (2688x4778 RGBA) once to exact 720x1280 HD 9:16 RGBA PNG
    const rawTplB64 = fs.readFileSync(templatePath).toString("base64");
    const preScaledPng = new Resvg(
      `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280" viewBox="0 0 720 1280">
        <image href="data:image/png;base64,${rawTplB64}" x="0" y="0" width="720" height="1280" preserveAspectRatio="none" />
      </svg>`
    )
      .render()
      .asPng();
    const preScaledTemplateDataUri = `data:image/png;base64,${preScaledPng.toString(
      "base64"
    )}`;

    // 2. Compose 12-cue (~45s) Thai narration + 7 distinct topic-matched moving scene plans
    const { storyboard } = await generate45SecVideoStoryboard(post, settings);

    // 3. Run ElevenLabs Mart (~45s) TTS AND 7-Scene Pixabay Moving Video Search + AI Vision Focal-Center Audit IN PARALLEL!
    let fullSpoken = "";
    const cueRanges: Array<
      VideoSceneCue & { idx: number; startChar: number }
    > = [];
    for (let i = 0; i < storyboard.cues.length; i++) {
      if (i > 0) fullSpoken += "  ";
      const sIdx = fullSpoken.length;
      fullSpoken += storyboard.cues[i].spoken;
      cueRanges.push({ idx: i, startChar: sIdx, ...storyboard.cues[i] });
    }

    const synthesizeTtsPromise = (async () => {
      for (const modelId of [
        settings.elevenLabsModelId || "eleven_v4",
        "eleven_v3",
        "eleven_multilingual_v2",
      ]) {
        const body: Record<string, any> = {
          text: fullSpoken,
          model_id: modelId,
          voice_settings: {
            stability: 0.5,
            similarity_boost: 0.82,
            style: 0.16,
            use_speaker_boost: true,
          },
        };
        if (modelId !== "eleven_multilingual_v2") body.language_code = "th";

        const r = await fetch(
          `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/with-timestamps?output_format=mp3_44100_128`,
          {
            method: "POST",
            headers: {
              "xi-api-key": elKey,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(22000),
          }
        );
        if (r.ok) return await r.json();
      }
      return null;
    })();

    // Start 7-scene search + Vision focal audit concurrently with TTS (using nominal 45s; exact per-scene duration adjusted right after TTS returns!)
    const [ttsJson, verifiedChoicesNominal] = await Promise.all([
      synthesizeTtsPromise,
      selectSevenUniqueVerifiedScenes({
        storyboard,
        totalDurSec: 45,
        settings,
      }),
    ]);

    if (!ttsJson?.audio_base64) {
      throw new Error("สังเคราะห์เสียงพากย์ ElevenLabs 45 วินาทีไม่สำเร็จ");
    }
    if (verifiedChoicesNominal.length === 0) {
      throw new Error("ไม่พบฟุตเทจวิดีโอที่ตรงกับเนื้อหาข่าวนี้");
    }

    const voiceMp3Path = path.join(workDir, "voice.mp3");
    fs.writeFileSync(voiceMp3Path, Buffer.from(ttsJson.audio_base64, "base64"));

    const probeErr = (() => {
      try {
        execFileSync(ffmpegBin, ["-i", voiceMp3Path], { stdio: "pipe" });
        return "";
      } catch (e: any) {
        return String(e?.stderr || "");
      }
    })();
    const dm = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(probeErr);
    const voiceDurSec = dm
      ? Number(dm[1]) * 3600 + Number(dm[2]) * 60 + Number(dm[3])
      : 45;
    const totalDurSec = Number((voiceDurSec + 0.5).toFixed(3));

    // Re-scale each verified scene's exact duration to match `totalDurSec` seamlessly!
    const actualBaseSceneDur = totalDurSec / verifiedChoicesNominal.length;
    const verifiedChoices = verifiedChoicesNominal.map((ch, idx) => ({
      ...ch,
      durationSec:
        idx === verifiedChoicesNominal.length - 1
          ? Number(
              (
                totalDurSec -
                actualBaseSceneDur * (verifiedChoicesNominal.length - 1)
              ).toFixed(3)
            )
          : Number(actualBaseSceneDur.toFixed(3)),
    }));

    const rStarts: number[] =
      ttsJson?.alignment?.character_start_times_seconds || [];
    const alignedCues = cueRanges.map((cr, idx) => {
      const sSec =
        idx === 0
          ? 0
          : rStarts.length > cr.startChar
          ? rStarts[cr.startChar]
          : (cr.startChar / Math.max(1, fullSpoken.length)) * voiceDurSec;
      return {
        ...cr,
        startSec: Number(sSec.toFixed(3)),
        endSec: 0,
        durationSec: 0,
      };
    });
    for (let i = 0; i < alignedCues.length; i++) {
      alignedCues[i].endSec =
        i < alignedCues.length - 1 ? alignedCues[i + 1].startSec : totalDurSec;
      alignedCues[i].durationSec = Number(
        Math.max(0.4, alignedCues[i].endSec - alignedCues[i].startSec).toFixed(
          3
        )
      );
    }

    // 4. Render all 12 Cue Overlay PNGs using ONLY vdo_template/16_9_frame.png
    const cuePngPaths: string[] = [];
    for (let i = 0; i < alignedCues.length; i++) {
      const pngBuf = renderCueOverlayPngWithVdoTemplate({
        preScaledTemplateDataUri,
        fontPath,
        line1: alignedCues[i].line1,
        line2: alignedCues[i].line2,
      });
      const pPath = path.join(workDir, `cue_${i + 1}.png`);
      fs.writeFileSync(pPath, pngBuf);
      cuePngPaths.push(pPath);
    }

    // 5. Download all 7 winning clips in parallel, then focal-crop encode sequentially on 1 vCPU (~3.5s total)
    const sceneMp4Paths: string[] = [];
    // Pre-fetch binaries concurrently into memory/disk first
    const fetchedBuffers = await Promise.all(
      verifiedChoices.map(async (ch) => {
        try {
          const r = await fetch(ch.candidate.downloadUrl, {
            headers: { "User-Agent": "Mozilla/5.0 Chrome/131.0" },
            signal: AbortSignal.timeout(7500),
          });
          if (!r.ok) return null;
          return Buffer.from(await r.arrayBuffer());
        } catch {
          return null;
        }
      })
    );

    let movingVideoScenesCount = 0;
    for (let i = 0; i < verifiedChoices.length; i++) {
      const ch = verifiedChoices[i];
      const buf = fetchedBuffers[i];
      if (!buf || buf.length < 15_000) continue;

      const outMp4 = path.join(workDir, `scene_${i + 1}.mp4`);
      const cxFrac = (ch.cx / 100).toFixed(3);
      const cyFrac = (ch.cy / 100).toFixed(3);
      const focalCropFilter = `scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280:'min(max(iw*${cxFrac}-360,0),iw-720)':'min(max(ih*${cyFrac}-640,0),ih-1280)',fps=24,setsar=1,format=yuv420p`;

      try {
        if (ch.candidate.kind === "video") {
          const ext = ch.candidate.downloadUrl.toLowerCase().includes(".webm")
            ? "webm"
            : "mp4";
          const rawVid = path.join(workDir, `raw_v_${i + 1}.${ext}`);
          fs.writeFileSync(rawVid, buf);
          execFileSync(
            ffmpegBin,
            [
              "-y",
              "-stream_loop",
              "-1",
              "-i",
              rawVid,
              "-t",
              ch.durationSec.toFixed(3),
              "-vf",
              focalCropFilter,
              "-an",
              "-c:v",
              "libx264",
              "-preset",
              "ultrafast",
              "-crf",
              "20",
              outMp4,
            ],
            { stdio: "ignore" }
          );
          if (fs.existsSync(outMp4)) {
            movingVideoScenesCount++;
            sceneMp4Paths.push(outMp4);
          }
        } else {
          const rawImg = path.join(workDir, `raw_i_${i + 1}.jpg`);
          const croppedImg = path.join(workDir, `crop_i_${i + 1}.jpg`);
          fs.writeFileSync(rawImg, buf);
          execFileSync(
            ffmpegBin,
            [
              "-y",
              "-i",
              rawImg,
              "-vf",
              `scale=820:1458:force_original_aspect_ratio=increase,crop=820:1458:'min(max(iw*${cxFrac}-410,0),iw-820)':'min(max(ih*${cyFrac}-729,0),ih-1458)',setsar=1`,
              "-q:v",
              "2",
              croppedImg,
            ],
            { stdio: "ignore" }
          );
          const frames = Math.max(24, Math.ceil(ch.durationSec * 24) + 4);
          const zoomExpr =
            i % 2 === 0
              ? `z='min(zoom+0.0007,1.11)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'`
              : `z='if(eq(on,1),1.11,max(zoom-0.0007,1.00))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'`;
          execFileSync(
            ffmpegBin,
            [
              "-y",
              "-loop",
              "1",
              "-i",
              croppedImg,
              "-t",
              ch.durationSec.toFixed(3),
              "-vf",
              `zoompan=${zoomExpr}:d=${frames}:s=720x1280:fps=24,setsar=1,format=yuv420p`,
              "-an",
              "-c:v",
              "libx264",
              "-preset",
              "ultrafast",
              "-crf",
              "20",
              outMp4,
            ],
            { stdio: "ignore" }
          );
          if (fs.existsSync(outMp4)) {
            sceneMp4Paths.push(outMp4);
          }
        }
      } catch {}
    }

    if (sceneMp4Paths.length === 0) {
      throw new Error("เข้ารหัสฉากวิดีโอไม่สำเร็จ");
    }

    const scListPath = path.join(workDir, "scenes.txt");
    fs.writeFileSync(
      scListPath,
      sceneMp4Paths.map((p) => `file '${p.replace(/\\/g, "/")}'`).join("\n")
    );

    const cuesConcatLines: string[] = [];
    for (let i = 0; i < alignedCues.length; i++) {
      const p = cuePngPaths[i].replace(/\\/g, "/");
      cuesConcatLines.push(`file '${p}'`);
      cuesConcatLines.push(`duration ${alignedCues[i].durationSec.toFixed(3)}`);
    }
    cuesConcatLines.push(
      `file '${cuePngPaths[alignedCues.length - 1].replace(/\\/g, "/")}'`
    );
    const cuesListPath = path.join(workDir, "cues_track.txt");
    fs.writeFileSync(cuesListPath, cuesConcatLines.join("\n"));

    // 6. Final Single-Overlay 45s FFmpeg Composite (Moving Cinema Footage + vdo_template/16_9_frame.png + Mart Voice + Innovation & Tech BGM!)
    const finalMp4 = path.join(workDir, "final_step_reel45.mp4");
    const fadeOutStart = Math.max(1, totalDurSec - 1.5).toFixed(2);

    execFileSync(
      ffmpegBin,
      [
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        scListPath,
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        cuesListPath,
        "-i",
        voiceMp3Path,
        "-stream_loop",
        "-1",
        "-i",
        bgmMp3Path,
        "-filter_complex",
        `[0:v][1:v]overlay=0:0:format=auto,fps=24,setsar=1,format=yuv420p[vout];[2:a]aresample=44100,volume=1.06,apad=pad_dur=0.5[va];[3:a]aresample=44100,volume=0.17,afade=t=in:st=0:d=0.6,afade=t=out:st=${fadeOutStart}:d=1.4[bgm];[va][bgm]amix=inputs=2:duration=first:dropout_transition=0[aout]`,
        "-map",
        "[vout]",
        "-map",
        "[aout]",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-crf",
        "21",
        "-maxrate",
        "2800k",
        "-bufsize",
        "5600k",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-ar",
        "44100",
        "-t",
        totalDurSec.toFixed(2),
        "-movflags",
        "+faststart",
        finalMp4,
      ],
      { stdio: "ignore" }
    );

    const thumbJpg = path.join(workDir, "thumb.jpg");
    execFileSync(
      ffmpegBin,
      [
        "-y",
        "-ss",
        "1.2",
        "-i",
        finalMp4,
        "-frames:v",
        "1",
        "-q:v",
        "3",
        thumbJpg,
      ],
      { stdio: "ignore" }
    );

    const mp4Buf = fs.readFileSync(finalMp4);
    const thumbBuf = fs.readFileSync(thumbJpg);

    let remChars: number | undefined;
    try {
      const subAfter = await fetch(
        "https://api.elevenlabs.io/v1/user/subscription",
        {
          headers: { "xi-api-key": elKey },
          signal: AbortSignal.timeout(5000),
        }
      ).then((r) => r.json());
      if (typeof subAfter?.character_limit === "number") {
        remChars = subAfter.character_limit - (subAfter.character_count || 0);
      }
    } catch {}

    const slotTime = settings.videoPublishTimeBkk || "12:00";
    const thaiDate = formatThaiShortDateFromIso(post.targetPublishDate);
    const replyMarkup = {
      inline_keyboard: [
        [
          {
            text: `✅ OK อนุมัติโพสต์คลิป (${thaiDate} • ${slotTime} น.)`,
            callback_data: `nr_ok:${post.id}`,
          },
        ],
        [
          {
            text: "🔄 เลือกหัวข้อใหม่",
            callback_data: `nr_retopic:${post.id}`,
          },
          {
            text: "❌ ยกเลิกคลิปนี้",
            callback_data: `nr_reject:${post.id}`,
          },
        ],
      ],
    };

    const form = new FormData();
    form.append("chat_id", String(settings.telegramChatId || "").trim());
    form.append(
      "video",
      new Blob([new Uint8Array(mp4Buf)], { type: "video/mp4" }),
      `STeP_Reel45s_${post.targetPublishDate}.mp4`
    );
    form.append(
      "thumbnail",
      new Blob([new Uint8Array(thumbBuf)], { type: "image/jpeg" }),
      "thumb.jpg"
    );
    form.append("width", "720");
    form.append("height", "1280");
    form.append("duration", String(Math.round(totalDurSec)));
    form.append("supports_streaming", "true");
    form.append(
      "caption",
      `🎬 <b>คลิปวิดีโอ ${Math.round(
        totalDurSec
      )} วินาทีพร้อมตรวจ (${thaiDate} • ${slotTime} น. • FB + IG Reels)</b>`
    );
    form.append("parse_mode", "HTML");

    const vidSend = await fetch(
      `https://api.telegram.org/bot${String(
        settings.telegramBotToken || ""
      ).trim()}/sendVideo`,
      { method: "POST", body: form, signal: AbortSignal.timeout(50000) }
    ).then((r) => r.json());

    if (!vidSend?.ok) {
      throw new Error(
        `ส่งวิดีโอเข้า Telegram ไม่สำเร็จ: ${vidSend?.description}`
      );
    }

    const videoFileId = vidSend.result?.video?.file_id;
    const formattedCaptionHtml = formatCaptionHtmlForTelegramPreview(
      storyboard.captionText,
      post.sourceUrl
    );

    const msgText =
      `🎬 <b>ตรวจคลิปวิดีโอ ${Math.round(
        totalDurSec
      )} วินาที — กำหนดโพสต์ ${thaiDate} (${slotTime} น.)</b>\n` +
      `📲 <b>ช่องทางโพสต์อัตโนมัติ:</b> 📘 Facebook Reels/Video + 📸 Instagram Reels (@cmustep)\n` +
      `🎞️ <b>ฟุตเทจ:</b> วิดีโอเคลื่อนไหว ${movingVideoScenesCount}/${sceneMp4Paths.length} ฉากไม่ซ้ำ + AI Vision จัดกึ่งกลางภาพอัตโนมัติ\n` +
      `🎙️ <b>เสียงพากย์:</b> คุณ Mart (ElevenLabs) + ดนตรี Innovation &amp; Tech + Template <code>vdo_template/16_9_frame.png</code>\n` +
      (typeof remChars === "number"
        ? `💳 <b>โควต้า ElevenLabs คงเหลือ:</b> <code>${remChars.toLocaleString()} ตัวอักษร</code>\n`
        : "") +
      `━━━━━━━━━━━━━━━━━━\n` +
      formattedCaptionHtml +
      `\n━━━━━━━━━━━━━━━━━━\n` +
      `💡 <i>กด <b>"✅ OK อนุมัติโพสต์คลิป"</b> ด้านล่างเพื่อตั้งเวลาโพสต์ลง FB &amp; IG Reels อัตโนมัติครับ</i>`;

    const msgSend = await fetch(
      `https://api.telegram.org/bot${String(
        settings.telegramBotToken || ""
      ).trim()}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: String(settings.telegramChatId || "").trim(),
          text: msgText,
          parse_mode: "HTML",
          disable_web_page_preview: true,
          reply_to_message_id: vidSend.result?.message_id,
          reply_markup: replyMarkup,
        }),
        signal: AbortSignal.timeout(15000),
      }
    ).then((r) => r.json());

    const updatedPost = await upsertNewsroomPost({
      ...post,
      status: "draft_pending_approval",
      captionText: storyboard.captionText,
      telegramVideoFileId: videoFileId,
      videoPublicUrl: `${params.appOrigin.replace(
        /\/$/,
        ""
      )}/api/newsroom/video/${encodeURIComponent(post.id)}.mp4`,
      videoDurationSec: totalDurSec,
      telegramMessageId:
        msgSend?.result?.message_id || vidSend.result?.message_id,
    });

    return {
      ok: true,
      post: updatedPost,
      videoFileId,
      durationSec: totalDurSec,
      movingVideoScenesCount,
      totalScenesCount: sceneMp4Paths.length,
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Video Reel 45s render error" };
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {}
  }
}
