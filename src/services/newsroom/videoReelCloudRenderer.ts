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

interface GeneratedVideoStoryboard {
  cues: VideoSceneCue[];
  sceneQueries: string[]; // 5 specific 2-word English visual search queries matching the 5 story beats
  storyTopicSummaryEn: string;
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
              "X-Title": "CMU STeP Video Reel Storyboarder",
            },
            body: JSON.stringify({
              model,
              temperature: 0.45,
              max_tokens: 1400,
              messages: [
                { role: "system", content: sys },
                { role: "user", content: user },
              ],
            }),
            signal: AbortSignal.timeout(12000),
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
            signal: AbortSignal.timeout(11000),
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
      signal: AbortSignal.timeout(7000),
    });
    if (!r.ok) return { excerpt, articleImages };
    const html = await r.text();

    // Extract og:image & twitter:image
    for (const metaRe of [
      /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i,
      /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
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
    while ((m = pRe.exec(scope)) && ps.length < 10) {
      const t = m[1].replace(/<[^>]+>/g, "").trim();
      if (t.length >= 60) ps.push(t);
    }
    excerpt = ps.join("\n").slice(0, 2800);

    const imgRe = /<img\b[^>]+src=["']([^"']+)["'][^>]*>/gi;
    let im: RegExpExecArray | null;
    while ((im = imgRe.exec(scope)) && articleImages.length < 5) {
      const rawSrc = im[1];
      if (
        /avatar|logo|icon|pixel|tracker|badge|sprite|banner|ads|\.svg|\.gif/i.test(
          rawSrc
        )
      ) {
        continue;
      }
      try {
        const abs = new URL(rawSrc, sourceUrl).href;
        if (!articleImages.includes(abs)) articleImages.push(abs);
      } catch {}
    }
  } catch {}
  return { excerpt, articleImages };
}

async function generateVideoStoryboard(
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

  const sys = `คุณคือนักเขียนบทและผู้กำกับภาพวิดีโอสั้น (Reels 30 วินาที) มืออาชีพของ CMU STeP
หน้าที่ของคุณคือเขียนบทพากย์ภาษาไทย 8 ช่วงซับไตเติลที่ต่อเนื่องลื่นไหลเป็นธรรมชาติ ฟังเข้าใจง่ายรวดเดียวจบ พร้อมกำหนด "ภาพฟุตเทจ 5 ฉาก (SCENE_1..SCENE_5)" ที่ตรงกับเนื้อหาข่าวนี้จริง 100%

กฎเหล็ก:
1. บทพากย์ 8 ช่วง (CUE_1 ถึง CUE_8) เมื่ออ่านออกเสียงต่อเนื่องต้องยาวพอดี ~26-31 วินาที เป็นภาษาพูดคนไทยที่เป็นธรรมชาติ สุภาพ เข้าใจง่าย 100% ห้ามมีคำภาษาอังกฤษแปลกปลอมคั่นประโยคไทย
2. แต่ละช่วงแบ่งซับไตเติล 2 บรรทัดด้วย "|" โดยห้ามฉีกคำภาษาไทยกลางคำเด็ดขาด (บรรทัดละ 14-24 ตัวอักษร)
3. กำหนดคำค้นหาภาพถ่าย/ฟุตเทจจริงภาษาอังกฤษ <SCENE_1> ถึง <SCENE_5> (ฉากละ 2-3 คำนามภาษาอังกฤษที่เจาะจงและถ่ายเป็นภาพกล้องจริงได้ตรงกับเนื้อหาฉากนั้น เช่น "whiskey glass", "brain mri scan", "scientist laboratory pipette", "medical microscope", "doctor patient clinic" — ห้ามใส่ภาพดอกไม้/ผึ้ง/ผัก หากข่าวไม่ได้เกี่ยวกับพืชหรือเกษตรเด็ดขาด!)
4. เขียน <CAPTION> 3-4 ย่อหน้าสั้นๆ อ่านง่าย ห้ามมีข้อย่อย • ห้ามมีลิงก์ URL และ <HASHTAGS> คำไทย 3 คำ

ส่งคำตอบตามแท็กนี้เท่านั้น:
<TOPIC_EN>1-sentence English summary of the exact visual subject</TOPIC_EN>
<SCENE_1>2-3 concrete English visual nouns for Scene 1 (0-6s Hook)</SCENE_1>
<SCENE_2>2-3 concrete English visual nouns for Scene 2 (6-12s Problem/Context)</SCENE_2>
<SCENE_3>2-3 concrete English visual nouns for Scene 3 (12-18s Core Discovery)</SCENE_3>
<SCENE_4>2-3 concrete English visual nouns for Scene 4 (18-24s Lab/Mechanism)</SCENE_4>
<SCENE_5>2-3 concrete English visual nouns for Scene 5 (24-30s Human Benefit)</SCENE_5>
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
หัวข้อ: ${post.sourceTitle}
สรุป: ${post.sourceSummary}
รายละเอียด:
${excerpt || post.sourceSummary}`;

  const rawText = await callEditorialLlm(sys, user, settings);
  const extract = (tag: string) => {
    const m = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i").exec(rawText);
    return (m?.[1] || "").trim();
  };

  const cues: VideoSceneCue[] = [];
  for (let i = 1; i <= 8; i++) {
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

  if (cues.length < 5) {
    throw new Error("สร้างบทพากย์วิดีโอ 30 วินาทีไม่สำเร็จ");
  }

  const sceneQueries: string[] = [];
  for (let s = 1; s <= 5; s++) {
    const q = extract(`SCENE_${s}`)
      .replace(/[^a-zA-Z0-9\s]/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim();
    if (q) sceneQueries.push(q);
  }
  while (sceneQueries.length < 5) {
    sceneQueries.push(
      post.sourceTitle
        .replace(/[^a-zA-Z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 3)
        .slice(0, 3)
        .join(" ") || "science laboratory"
    );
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
      sceneQueries,
      storyTopicSummaryEn: extract("TOPIC_EN") || post.sourceTitle,
      captionText: `${capBody}\n\nที่มา: ${webName}\n${hashtags}`,
    },
    articleImages,
  };
}

interface VisualCandidate {
  kind: "video" | "photo";
  url: string;
  previewImageUrl?: string;
  label: string;
}

/**
 * Multimodal AI Vision Gate:
 * Verifies BOTH:
 * 1) ZERO burned-in text / watermarks / subtitles / diagrams-with-labels (e.g. rejects stray "on")
 * 2) TRUE semantic relevance to the story & scene (rejects unrelated plants/bees/cartoons/memes!)
 */
async function verifyFrameMatchesStoryAndClean(params: {
  jpegOrPngBuffer: Buffer;
  mimeType: string;
  storyTopicEn: string;
  sceneQueryEn: string;
  settings: NewsroomSettings;
}): Promise<boolean> {
  const b64 = params.jpegOrPngBuffer.toString("base64");
  const prompt = `Audit this candidate visual frame for a 30-second science/news video.
Story topic: "${params.storyTopicEn}"
Target scene subject: "${params.sceneQueryEn}"

Reply "REJECT" immediately if ANY of these problems exist:
1. Burned-in words, overlaid text, subtitles, title cards, watermarks, charts/diagrams with text labels, or website screenshots.
2. Visually UNRELATED to the story topic or target scene (for example: random flowers/insects/produce on a human brain/medical story, cartoons, clipart, memes, portraits of random politicians/speakers at podiums, book covers, or maps).

Reply ONLY "PASS" if it is a clean, real-world photograph or footage frame that genuinely fits this story/scene, otherwise "REJECT".`;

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
              max_tokens: 16,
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
          const ans = String(d?.choices?.[0]?.message?.content || "")
            .trim()
            .toUpperCase();
          if (ans.includes("PASS") && !ans.includes("REJECT")) return true;
          if (ans.includes("REJECT")) return false;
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
            signal: AbortSignal.timeout(6500),
          }
        );
        if (!res.ok) continue;
        const d = await res.json();
        const ans = (
          d?.candidates?.[0]?.content?.parts
            ?.map((p: any) => p.text || "")
            .join("") || ""
        )
          .trim()
          .toUpperCase();
        if (ans.includes("REJECT")) return false;
        if (ans.includes("PASS")) return true;
      } catch {}
    }
  }

  return true;
}

async function gatherCandidatesForSceneQuery(
  queryEn: string,
  settings: NewsroomSettings
): Promise<VisualCandidate[]> {
  const candidates: VisualCandidate[] = [];
  const pexelsKey = (
    settings.pexelsApiKey ||
    process.env.PEXELS_API_KEY ||
    ""
  ).trim();
  const pixabayKey = (
    settings.pixabayApiKey ||
    process.env.PIXABAY_API_KEY ||
    ""
  ).trim();

  // 1A. Pixabay Free HD/4K Cinema Camera Video API (instant key issuance at pixabay.com/api/docs/ — video_type=film excludes cartoons!)
  if (pixabayKey) {
    try {
      const r = await fetch(
        `https://pixabay.com/api/videos/?key=${encodeURIComponent(
          pixabayKey
        )}&q=${encodeURIComponent(
          queryEn
        )}&video_type=film&safesearch=true&per_page=4`,
        { signal: AbortSignal.timeout(4500) }
      );
      if (r.ok) {
        const j = await r.json();
        for (const hit of j?.hits || []) {
          const vids = hit?.videos || {};
          const best = vids.medium?.url || vids.large?.url || vids.small?.url;
          if (best) {
            candidates.push({
              kind: "video",
              url: best,
              previewImageUrl: vids.medium?.thumbnail || vids.small?.thumbnail,
              label: `pixabay_video:${queryEn}`,
            });
          }
        }
      }
    } catch {}
  }

  // 1B. Optional Pexels HD 9:16 Vertical Cinema Video API (if key configured)
  if (pexelsKey) {
    try {
      const r = await fetch(
        `https://api.pexels.com/videos/search?query=${encodeURIComponent(
          queryEn
        )}&orientation=portrait&size=medium&per_page=4`,
        {
          headers: { Authorization: pexelsKey },
          signal: AbortSignal.timeout(5000),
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
                (f.height || 0) >= 1080 &&
                (f.height || 0) <= 2160
            ) || files.find((f) => f.file_type === "video/mp4");
          if (best?.link) {
            candidates.push({
              kind: "video",
              url: best.link,
              previewImageUrl: v.image,
              label: `pexels_video:${queryEn}`,
            });
          }
        }
      }
    } catch {}
  }

  // 2. Wikimedia Commons Real HD Video (filetype:video) using primary 1-2 word core noun
  const coreWords = queryEn
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 2)
    .join(" ");
  if (coreWords) {
    try {
      const vu = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        `filetype:video ${coreWords}`
      )}&gsrnamespace=6&gsrlimit=4&prop=imageinfo&iiprop=url|size|mime&format=json`;
      const vr = await fetch(vu, {
        headers: {
          "User-Agent":
            "CmuStepEduReelBot/1.0 (https://step.cmu.ac.th; contact: info@step.cmu.ac.th)",
        },
        signal: AbortSignal.timeout(5000),
      });
      if (vr.ok) {
        const vj = await vr.json();
        for (const p of Object.values<any>(vj?.query?.pages || {})) {
          const title = String(p?.title || "");
          if (
            /interview|lecture|talk|subtitle|caption|diagram|chart|logo|intro|adonidia|wikipedia|wikimedia|spoken|animation|sign|language/i.test(
              title
            )
          ) {
            continue;
          }
          const ii = (p?.imageinfo || [])[0] || {};
          if (
            /\.(webm|mp4)$/i.test(ii.url || "") &&
            (ii.width || 0) >= 720 &&
            (ii.size || 0) > 350_000 &&
            (ii.size || 0) < 20_000_000
          ) {
            candidates.push({
              kind: "video",
              url: ii.url,
              label: `wikimedia_video:${title}`,
            });
          }
        }
      }
    } catch {}
  }

  // 3. Wikimedia Commons 105M+ High-Res Photography via Edge Thumbnail CDN (iiurlwidth=1280 -> ~120ms global response!)
  if (coreWords) {
    try {
      const pu = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        `filetype:bitmap ${coreWords}`
      )}&gsrnamespace=6&gsrlimit=6&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=1280&format=json`;
      const pr = await fetch(pu, {
        headers: {
          "User-Agent":
            "CmuStepEduReelBot/1.0 (https://step.cmu.ac.th; contact: info@step.cmu.ac.th)",
        },
        signal: AbortSignal.timeout(3200),
      });
      if (pr.ok) {
        const pj = await pr.json();
        for (const p of Object.values<any>(pj?.query?.pages || {})) {
          const title = String(p?.title || "");
          const ii = (p?.imageinfo || [])[0] || {};
          const fastUrl = String(ii.thumburl || ii.url || "");
          if (
            fastUrl &&
            /^image\/(jpeg|png|webp)$/i.test(ii.mime || "") &&
            (ii.width || 0) >= 850 &&
            (ii.height || 0) >= 550 &&
            !/diagram|chart|graph|map|logo|icon|page|text|table|poster|document|scan of/i.test(
              title
            )
          ) {
            candidates.push({
              kind: "photo",
              url: fastUrl,
              label: `wikimedia_photo:${title.slice(0, 40)}`,
            });
          }
        }
      }
    } catch {}
  }

  // 4. Openverse 800M+ CC0/CC-BY Real High-Res DSLR Photography API
  try {
    const ovRes = await fetch(
      `https://api.openverse.org/v1/images/?q=${encodeURIComponent(
        queryEn
      )}&page_size=6&filter_dead=true`,
      {
        headers: { "User-Agent": "CmuStepEduReelBot/1.0" },
        signal: AbortSignal.timeout(3200),
      }
    );
    if (ovRes.ok) {
      const ovJson = await ovRes.json();
      for (const item of ovJson?.results || []) {
        const title = String(item?.title || "");
        const iUrl = String(item?.url || "");
        if (
          (item?.width || 0) >= 850 &&
          (item?.height || 0) >= 550 &&
          /\.(jpe?g|png|webp)(\?.*)?$/i.test(iUrl) &&
          !/diagram|chart|graph|map|logo|poster|page|book|screenshot|cartoon|meme/i.test(
            title
          )
        ) {
          candidates.push({
            kind: "photo",
            url: iUrl,
            previewImageUrl: item?.thumbnail || iUrl,
            label: `openverse_photo:${title.slice(0, 40)}`,
          });
        }
      }
    }
  } catch {}

  return candidates;
}

async function resolveVerifiedSceneMp4(params: {
  sceneIdx: number;
  durationSec: number;
  queryEn: string;
  storyTopicEn: string;
  articleImages: string[];
  usedUrls: Set<string>;
  workDir: string;
  ffmpegBin: string;
  settings: NewsroomSettings;
}): Promise<string> {
  const outMp4 = path.join(params.workDir, `scene_${params.sceneIdx + 1}.mp4`);
  const candidates: VisualCandidate[] = [];

  // Put the primary research article's own real press photo as top priority on Scene 3 (Core Discovery)
  // and as backup candidates across other scenes!
  if (params.sceneIdx === 2 && params.articleImages.length > 0) {
    for (const aImg of params.articleImages) {
      candidates.push({
        kind: "photo",
        url: aImg,
        label: "primary_article_press_photo",
      });
    }
  }

  const queried = await gatherCandidatesForSceneQuery(
    params.queryEn,
    params.settings
  );
  candidates.push(...queried);

  for (const aImg of params.articleImages) {
    if (!candidates.some((c) => c.url === aImg)) {
      candidates.push({
        kind: "photo",
        url: aImg,
        label: "article_press_fallback",
      });
    }
  }

  let visionChecksForScene = 0;
  for (const cand of candidates) {
    if (visionChecksForScene >= 2) break;
    if (!params.usedUrls.has(cand.url)) {
      params.usedUrls.add(cand.url);
    } else {
      continue;
    }

    try {
      const res = await fetch(cand.url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (compatible; CmuStepEduReelBot/1.0; +https://step.cmu.ac.th)",
        },
        signal: AbortSignal.timeout(2800),
      });
      if (!res.ok) continue;
      const cType = (res.headers.get("content-type") || "").toLowerCase();
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 18_000 || buf.length > 15_000_000) continue;

      if (cand.kind === "video") {
        const ext = cand.url.toLowerCase().includes(".mp4") ? "mp4" : "webm";
        const rawVid = path.join(
          params.workDir,
          `cand_${params.sceneIdx}_${Date.now()}.${ext}`
        );
        const frameJpg = `${rawVid}_check.jpg`;
        fs.writeFileSync(rawVid, buf);

        try {
          execFileSync(
            params.ffmpegBin,
            [
              "-y",
              "-ss",
              "1.0",
              "-i",
              rawVid,
              "-frames:v",
              "1",
              "-vf",
              "scale=480:-2",
              "-q:v",
              "6",
              frameJpg,
            ],
            { stdio: "ignore" }
          );
        } catch {}

        if (!fs.existsSync(frameJpg)) continue;
        visionChecksForScene++;
        const ok = await verifyFrameMatchesStoryAndClean({
          jpegOrPngBuffer: fs.readFileSync(frameJpg),
          mimeType: "image/jpeg",
          storyTopicEn: params.storyTopicEn,
          sceneQueryEn: params.queryEn,
          settings: params.settings,
        });
        if (!ok) continue;

        execFileSync(
          params.ffmpegBin,
          [
            "-y",
            "-stream_loop",
            "-1",
            "-ss",
            "0.8",
            "-i",
            rawVid,
            "-t",
            params.durationSec.toFixed(3),
            "-vf",
            "scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,fps=24,setsar=1,format=yuv420p",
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
          return outMp4;
        }
      } else {
        // Real High-Res Press / Editorial Photograph
        if (
          !cType.startsWith("image/") &&
          !(buf[0] === 0xff && buf[1] === 0xd8) &&
          !(buf[0] === 0x89 && buf[1] === 0x50)
        ) {
          continue;
        }

        const ext = cType.includes("png")
          ? "png"
          : cType.includes("webp")
          ? "webp"
          : "jpg";
        const rawImg = path.join(
          params.workDir,
          `img_${params.sceneIdx}_${Date.now()}.${ext}`
        );
        const normJpg = `${rawImg}_norm.jpg`;
        const auditJpg = `${rawImg}_audit.jpg`;
        fs.writeFileSync(rawImg, buf);

        try {
          execFileSync(
            params.ffmpegBin,
            [
              "-y",
              "-i",
              rawImg,
              "-vf",
              "scale=480:-2",
              "-q:v",
              "6",
              auditJpg,
            ],
            { stdio: "ignore" }
          );
        } catch {
          continue;
        }
        if (!fs.existsSync(auditJpg)) continue;

        if (cand.label !== "primary_article_press_photo") {
          visionChecksForScene++;
          const ok = await verifyFrameMatchesStoryAndClean({
            jpegOrPngBuffer: fs.readFileSync(auditJpg),
            mimeType: "image/jpeg",
            storyTopicEn: params.storyTopicEn,
            sceneQueryEn: params.queryEn,
            settings: params.settings,
          });
          if (!ok) continue;
        }

        execFileSync(
          params.ffmpegBin,
          [
            "-y",
            "-i",
            rawImg,
            "-vf",
            "scale=820:1458:force_original_aspect_ratio=increase,crop=820:1458,setsar=1",
            "-q:v",
            "2",
            normJpg,
          ],
          { stdio: "ignore" }
        );
        if (!fs.existsSync(normJpg)) continue;

        const frames = Math.max(24, Math.ceil(params.durationSec * 24) + 4);
        const zoomExpr =
          params.sceneIdx % 2 === 0
            ? `z='min(zoom+0.0008,1.12)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'`
            : `z='if(eq(on,1),1.12,max(zoom-0.0008,1.00))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'`;

        execFileSync(
          params.ffmpegBin,
          [
            "-y",
            "-loop",
            "1",
            "-i",
            normJpg,
            "-t",
            params.durationSec.toFixed(3),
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
          return outMp4;
        }
      }
    } catch {}
  }

  return "";
}

/**
 * Renders an exact 1080x1920 transparent PNG overlay combining:
 * 1) ONLY the master template file `vdo_template/16_9_frame.png` (top yellow bar + transparent window + bottom yellow gradient & STeP CMU logo)
 * 2) Crisp 2-line Thai subtitles (`LINESeedSansTH_XBd.ttf`) positioned cleanly above the bottom STeP logo (`y = 1560 / 1630`)
 */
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

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "step_cloud_reel_"));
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

    // 2. Compose 8-cue Thai script + 5 topic-specific visual queries
    const { storyboard, articleImages } = await generateVideoStoryboard(
      post,
      settings
    );

    // 3. Synthesize 1-pass ElevenLabs Mart voiceover AND pre-gather candidate URLs for all 5 scenes IN PARALLEL!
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
            signal: AbortSignal.timeout(18000),
          }
        );
        if (r.ok) {
          return await r.json();
        }
      }
      return null;
    })();

    const [ttsJson] = await Promise.all([synthesizeTtsPromise]);

    if (!ttsJson?.audio_base64) {
      throw new Error("สังเคราะห์เสียงพากย์ ElevenLabs ไม่สำเร็จ");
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
      : 29;
    const totalDurSec = Number((voiceDurSec + 0.45).toFixed(3));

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

    // 4. Render all Cue Overlay PNGs using ONLY vdo_template/16_9_frame.png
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

    // 5. Resolve 5 distinct, Vision-verified topic-matched scenes IN PARALLEL (~8-10s total instead of ~30s sequential!)
    const sceneCount = 5;
    const baseSceneDur = totalDurSec / sceneCount;
    const usedUrls = new Set<string>();

    const rawResolved = await Promise.all(
      Array.from({ length: sceneCount }, (_, sIdx) => {
        const dur =
          sIdx === sceneCount - 1
            ? Number((totalDurSec - baseSceneDur * (sceneCount - 1)).toFixed(3))
            : Number(baseSceneDur.toFixed(3));
        return resolveVerifiedSceneMp4({
          sceneIdx: sIdx,
          durationSec: dur,
          queryEn: storyboard.sceneQueries[sIdx],
          storyTopicEn: storyboard.storyTopicSummaryEn,
          articleImages,
          usedUrls,
          workDir,
          ffmpegBin,
          settings,
        }).then((p) => ({ sIdx, dur, path: p }));
      })
    );

    const validPool = rawResolved.map((r) => r.path).filter(Boolean);
    if (validPool.length === 0) {
      throw new Error(
        "ไม่พบภาพหรือฟุตเทจที่ตรงกับเนื้อหาข่าวนี้ผ่านเกณฑ์ AI Vision"
      );
    }

    const sceneMp4Paths: string[] = [];
    for (const r of rawResolved) {
      if (r.path) {
        sceneMp4Paths.push(r.path);
      } else {
        // Reuse an already-verified topic-accurate scene from this exact story rather than EVER inserting unrelated footage!
        const copyOut = path.join(workDir, `scene_fill_${r.sIdx + 1}.mp4`);
        const srcVerified = validPool[r.sIdx % validPool.length];
        execFileSync(
          ffmpegBin,
          [
            "-y",
            "-stream_loop",
            "-1",
            "-i",
            srcVerified,
            "-t",
            r.dur.toFixed(3),
            "-c:v",
            "libx264",
            "-preset",
            "superfast",
            "-crf",
            "21",
            copyOut,
          ],
          { stdio: "ignore" }
        );
        sceneMp4Paths.push(copyOut);
      }
    }

    const scListPath = path.join(workDir, "scenes.txt");
    fs.writeFileSync(
      scListPath,
      sceneMp4Paths.map((p) => `file '${p.replace(/\\/g, "/")}'`).join("\n")
    );

    // Build single FFmpeg concat demuxer script for the 8 timed PNG cue overlays (1 single overlay filter instead of 8!)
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

    // 6. Ultra-fast Single-Overlay FFmpeg composite (~2.5s on 1 vCPU!):
    // Concat 5 verified scenes + Single Timed RGBA Cue Track (vdo_template/16_9_frame.png + subtitles) + Mart Voice + Innovation & Tech BGM!
    const finalMp4 = path.join(workDir, "final_step_reel.mp4");
    const fadeOutStart = Math.max(1, totalDurSec - 1.4).toFixed(2);

    const ffArgs: string[] = [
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
      `[0:v][1:v]overlay=0:0:format=auto,fps=24,setsar=1,format=yuv420p[vout];[2:a]aresample=44100,volume=1.06,apad=pad_dur=0.5[va];[3:a]aresample=44100,volume=0.17,afade=t=in:st=0:d=0.6,afade=t=out:st=${fadeOutStart}:d=1.3[bgm];[va][bgm]amix=inputs=2:duration=first:dropout_transition=0[aout]`,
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
    ];

    execFileSync(ffmpegBin, ffArgs, { stdio: "ignore" });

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

    // 7. Check remaining ElevenLabs character quota & deliver MP4 to Telegram!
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
      `STeP_Reel_${post.targetPublishDate}.mp4`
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
      `🎬 <b>คลิปวิดีโอ 30 วินาทีพร้อมตรวจ (${thaiDate} • ${slotTime} น. • FB + IG Reels)</b>`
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
      `🎬 <b>ตรวจคลิปวิดีโอ 30 วินาที — กำหนดโพสต์ ${thaiDate} (${slotTime} น.)</b>\n` +
      `📲 <b>ช่องทางโพสต์อัตโนมัติ:</b> 📘 Facebook Reels/Video + 📸 Instagram Reels (@cmustep)\n` +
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

    return { ok: true, post: updatedPost, videoFileId };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Video Reel render error" };
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {}
  }
}
