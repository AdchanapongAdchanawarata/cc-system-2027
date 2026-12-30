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
  beatIdx: number; // 0..6 (locks each spoken cue 1-to-1 to its exact visual beat!)
  line1: string;
  line2: string;
  spoken: string;
}

interface CoupledStoryBeatPlan {
  beatIdx: number;
  primaryQueryEn: string;
  backupQueryEn: string;
  narrationContextThai: string;
}

interface GeneratedVideoStoryboard {
  cues: VideoSceneCue[]; // ~12-14 cues (~45s total)
  beats: CoupledStoryBeatPlan[]; // 7 distinct audio-visual beats locked to spoken timestamps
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
              max_tokens: 1950,
              messages: [
                { role: "system", content: sys },
                { role: "user", content: user },
              ],
            }),
            signal: AbortSignal.timeout(13000),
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
    const models = [
      "gemini-3-flash-preview",
      "gemini-2.5-flash-lite",
      "gemini-flash-lite-latest",
      "gemini-3.1-flash-lite-preview",
    ];
    for (let pass = 0; pass < 2; pass++) {
      if (pass === 1) await new Promise((r) => setTimeout(r, 2200));
      for (const gModel of models) {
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
              signal: AbortSignal.timeout(12000),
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
  }

  throw new Error("AI Storyboard Engine ไม่ตอบสนองในขณะนี้");
}

async function fetchArticleExcerpt(sourceUrl: string): Promise<string> {
  try {
    const r = await fetch(sourceUrl, {
      headers: { "User-Agent": "Mozilla/5.0 Chrome/131.0" },
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) return "";
    const html = await r.text();
    const scope =
      /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html)?.[1] || html;
    const ps: string[] = [];
    const pRe = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
    let m: RegExpExecArray | null;
    while ((m = pRe.exec(scope)) && ps.length < 12) {
      const t = m[1].replace(/<[^>]+>/g, "").trim();
      if (t.length >= 60) ps.push(t);
    }
    return ps.join("\n").slice(0, 3400);
  } catch {
    return "";
  }
}

/**
 * Generates 7 Coupled Audio-Visual Story Beats (~45 seconds total):
 * Every Beat pairs its exact 2 spoken Thai subtitle cues (`B1_CUE1`, `B1_CUE2`)
 * WITH the exact concrete 2-word cinema visual noun (`B1_VIS`) showing on screen while those exact words are spoken!
 */
async function generate45SecCoupledStoryboard(
  post: NewsroomPostRecord,
  settings: NewsroomSettings
): Promise<GeneratedVideoStoryboard> {
  const webName = formatCleanWebsiteSourceName(
    post.sourceName,
    post.photoCredit,
    post.sourceUrl
  );
  const excerpt = await fetchArticleExcerpt(post.sourceUrl);

  const sys = `คุณคือนักเขียนบทและผู้กำกับภาพสารคดีสั้นความยาว 45 วินาที (Reels 45s) มืออาชีพของ CMU STeP
หน้าที่ของคุณคือวางโครงเรื่องเป็น "7 ช่วงจังหวะ (7 Story Beats)" โดยในแต่ละ Beat จะผูก "ภาพฟุตเทจวิดีโอที่เห็นบนจอ" เข้ากับ "ประโยคเสียงพากย์ที่ได้ยินในวินาทีนั้น" แบบ 1 ต่อ 1 เพื่อให้ภาพตรงกับคำพูดทุกวินาที 100%!

กฎเหล็กของบทพากย์ 45 วินาที (7 Beats × Beat ละ 2 ประโยคสั้น = 14 ช่วงซับไตเติล):
1. เมื่ออ่าน B1_CUE1 ถึง B7_CUE2 ต่อเนื่องกัน ต้องเป็นเรื่องเล่าภาษาพูดคนไทยที่ลื่นไหล เป็นธรรมชาติ สุภาพ เข้าใจง่ายรวดเดียวจบ ความยาวเสียงพากย์รวม ~42-47 วินาที:
   - Beat 1 (เปิดเรื่องใกล้ตัว): ชวนตั้งคำถามที่คนทั่วไปเห็นภาพทันที
   - Beat 2 (ปัญหาที่เคยเจอ): ทำไมเรื่องนี้ถึงแก้ยากหรือคนมักเข้าใจผิด
   - Beat 3 (จุดเริ่มต้นการค้นพบ): ทีมวิจัยจากที่ไหนเข้าไปศึกษาเรื่องอะไร
   - Beat 4 (สิ่งที่ค้นพบจริง): เจอกลไกหรือตัวแปรสำคัญอะไร (อธิบายด้วยคำคนทั่วไป 100% ไม่ใช้ศัพท์เทคนิคยาก)
   - Beat 5 (หลักการทำงาน): กลไกนั้นทำงานหรือส่งผลอย่างไรให้เห็นภาพชัด
   - Beat 6 (ผลลัพธ์และหลักฐาน): ผลการศึกษานี้ชี้ชัดอะไร เปลี่ยนความเข้าใจเดิมอย่างไร
   - Beat 7 (ประโยชน์ต่อผู้คน): ต่อยอดสู่การรักษา สุขภาพ เกษตร หรือชีวิตจริงในอนาคตอย่างไร
2. ในแต่ละ CUE แบ่งซับไตเติล 2 บรรทัดด้วย "|" โดย "ห้ามฉีกคำภาษาไทยกลางคำเด็ดขาด!" (บรรทัดละ 13-22 ตัวอักษร กระชับอ่านง่าย) และห้ามมีคำอังกฤษแปลกปลอมคั่นประโยคไทย

กฎเหล็กของการเลือกคำค้นฟุตเทจวิดีโอ <B1_VIS> ถึง <B7_VIS> (สำคัญที่สุด!):
1. ในแต่ละ Beat ให้เขียนคำค้น Stock Video ภาษาอังกฤษแบบ "คำนามรูปธรรม 2 คำที่เห็นเป็นภาพชัดเจน" จำนวน 2 ทางเลือกคั่นด้วย "|" ("คำค้นหลัก 2 คำ | คำค้นสำรอง 2 คำ") ที่ **แสดงภาพตรงกับประโยคที่กำลังพูดใน Beat นั้นทันที!**
   ตัวอย่างข่าวสมองกับการดื่มแอลกอฮอล์:
   - พูดเรื่องดื่มสุรา/เลิกเหล้า -> "pouring wine | whiskey glass" (ห้ามใช้คำนามธรรมอย่าง addiction หรือ habit เพราะจะได้คลิปคนยืนข้างประตูบ้านที่ไม่เกี่ยว!)
   - พูดเรื่องอาการโหยหา/ความเครียด -> "stressed man | headache man"
   - พูดเรื่องสมองคนดื่มสุรา -> "brain scan | mri hospital"
   - พูดเรื่องทีมนักวิจัยศึกษาโปรตีน -> "scientist pipette | medical researcher"
   - พูดเรื่องจุดเชื่อมต่อเซลล์ประสาท -> "neurons brain | microscope lab"
   - พูดเรื่องการวิเคราะห์ระดับโมเลกุล -> "dna research | laboratory microscope"
   - พูดเรื่องแนวทางบำบัดรักษาผู้ป่วย -> "doctor patient | medical consultation"
2. ทั้ง 7 Beats ต้องใช้คำค้นที่แตกต่างกันทั้งหมด ห้ามซ้ำภาพเดิม และห้ามใช้ภาพ "หนูทดลอง (rat/mouse)" หรือสัตว์ไม่เกี่ยวข้องในข่าวสุขภาพมนุษย์เด็ดขาด!

ส่งคำตอบตามแท็กนี้เท่านั้น:
<TOPIC_EN>1-sentence concrete English summary of the human-centric story</TOPIC_EN>
<IS_ANIMAL_STORY>NO</IS_ANIMAL_STORY>
<B1_VIS>concrete 2 words | backup 2 words</B1_VIS>
<B1_CUE1>บรรทัดบน | บรรทัดล่าง</B1_CUE1>
<B1_CUE2>บรรทัดบน | บรรทัดล่าง</B1_CUE2>
<B2_VIS>concrete 2 words | backup 2 words</B2_VIS>
<B2_CUE1>บรรทัดบน | บรรทัดล่าง</B2_CUE1>
<B2_CUE2>บรรทัดบน | บรรทัดล่าง</B2_CUE2>
<B3_VIS>concrete 2 words | backup 2 words</B3_VIS>
<B3_CUE1>บรรทัดบน | บรรทัดล่าง</B3_CUE1>
<B3_CUE2>บรรทัดบน | บรรทัดล่าง</B3_CUE2>
<B4_VIS>concrete 2 words | backup 2 words</B4_VIS>
<B4_CUE1>บรรทัดบน | บรรทัดล่าง</B4_CUE1>
<B4_CUE2>บรรทัดบน | บรรทัดล่าง</B4_CUE2>
<B5_VIS>concrete 2 words | backup 2 words</B5_VIS>
<B5_CUE1>บรรทัดบน | บรรทัดล่าง</B5_CUE1>
<B5_CUE2>บรรทัดบน | บรรทัดล่าง</B5_CUE2>
<B6_VIS>concrete 2 words | backup 2 words</B6_VIS>
<B6_CUE1>บรรทัดบน | บรรทัดล่าง</B6_CUE1>
<B6_CUE2>บรรทัดบน | บรรทัดล่าง</B6_CUE2>
<B7_VIS>concrete 2 words | backup 2 words</B7_VIS>
<B7_CUE1>บรรทัดบน | บรรทัดล่าง</B7_CUE1>
<B7_CUE2>บรรทัดบน | บรรทัดล่าง</B7_CUE2>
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

  const isAnimalStory =
    extract("IS_ANIMAL_STORY").toUpperCase() === "YES" ||
    /\b(bee|bees|dog|cat|wildlife|bird|whale|fish|elephant|animal|livestock|cattle)\b/i.test(
      post.sourceTitle
    );

  const cues: VideoSceneCue[] = [];
  const beats: CoupledStoryBeatPlan[] = [];

  for (let b = 1; b <= 7; b++) {
    const beatIdx = b - 1;
    const rawVis = extract(`B${b}_VIS`);
    const [pRaw, bRaw] = rawVis.split("|").map((x) =>
      String(x || "")
        .replace(/[^a-zA-Z0-9\s]/g, " ")
        .replace(/\s{2,}/g, " ")
        .trim()
    );

    const beatSpokenParts: string[] = [];
    for (const sub of [1, 2]) {
      const rawCue = extract(`B${b}_CUE${sub}`)
        .replace(/[\r\n]+/g, " ")
        .trim();
      if (!rawCue) continue;
      const parts = rawCue
        .split("|")
        .map((s) => s.trim())
        .filter(Boolean);
      const line1 = parts[0] || rawCue;
      const line2 = parts[1] || "";
      const spoken = [line1, line2]
        .filter(Boolean)
        .join(" ")
        .replace(/([\u0E00-\u0E7F])\s+and\s+([\u0E00-\u0E7F])/gi, "$1 และ $2")
        .replace(/\s{2,}/g, " ")
        .trim();
      cues.push({ beatIdx, line1, line2, spoken });
      beatSpokenParts.push(spoken);
    }

    beats.push({
      beatIdx,
      primaryQueryEn: pRaw || "scientist laboratory",
      backupQueryEn: bRaw || "medical research",
      narrationContextThai: beatSpokenParts.join(" "),
    });
  }

  if (cues.length < 8) {
    throw new Error("สร้างบทพากย์วิดีโอ 45 วินาทีไม่ครบถ้วน");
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
    cues,
    beats,
    storyTopicSummaryEn: extract("TOPIC_EN") || post.sourceTitle,
    isAnimalStory,
    captionText: `${capBody}\n\nที่มา: ${webName}\n${hashtags}`,
  };
}

interface VisualCandidate {
  assetKey: string;
  kind: "video" | "photo";
  downloadUrl: string;
  thumbnailUrl?: string;
  tags?: string;
  popularityScore: number;
  label: string;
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
      )}&video_type=film&safesearch=true&per_page=10`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (!r.ok) return [];
    const j = await r.json();
    const queryWords = queryEn
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 3);

    for (const hit of j?.hits || []) {
      const tags = String(hit?.tags || "").toLowerCase();
      // Reject amateur low-view home clips & unrelated animals/costumes/horror
      if ((hit?.views || 0) < 400 && (hit?.downloads || 0) < 50) continue;
      if (
        !isAnimalStory &&
        /\b(rat|rats|mouse|mice|rodent|hamster|guinea pig|insect|spider|worm|cat|dog|monkey|halloween|horror|costume)\b/i.test(
          tags
        )
      ) {
        continue;
      }

      // Boost clips whose tags explicitly contain our concrete query nouns!
      const tagMatches = queryWords.filter((w) => tags.includes(w)).length;
      const popularityScore =
        tagMatches * 10000 + Math.min(9000, Number(hit?.downloads || 0));

      const vids = hit?.videos || {};
      const chosenStream =
        [vids.tiny, vids.small, vids.medium].find(
          (s) => s?.url && (s.width || 0) >= 960 && (s.width || 0) <= 1366
        ) ||
        vids.small ||
        vids.tiny ||
        vids.medium;
      const thumb =
        chosenStream?.thumbnail ||
        vids.small?.thumbnail ||
        vids.tiny?.thumbnail;
      if (chosenStream?.url) {
        list.push({
          assetKey: `pixabay_vid:${hit.id}`,
          kind: "video",
          downloadUrl: chosenStream.url,
          thumbnailUrl: thumb,
          tags,
          popularityScore,
          label: `pixabay_video:${hit.id}:${queryEn}`,
        });
      }
    }
  } catch {}
  return list.sort((a, b) => b.popularityScore - a.popularityScore);
}

async function gatherCandidatesForBeat(params: {
  beat: CoupledStoryBeatPlan;
  isAnimalStory: boolean;
  settings: NewsroomSettings;
}): Promise<VisualCandidate[]> {
  const candidates: VisualCandidate[] = [];
  const pixabayKey = (
    params.settings.pixabayApiKey ||
    process.env.PIXABAY_API_KEY ||
    ""
  ).trim();

  const [pxPrimary, pxBackup] = await Promise.all([
    searchPixabayMovingVideos(
      params.beat.primaryQueryEn,
      pixabayKey,
      params.isAnimalStory
    ),
    params.beat.backupQueryEn &&
    params.beat.backupQueryEn !== params.beat.primaryQueryEn
      ? searchPixabayMovingVideos(
          params.beat.backupQueryEn,
          pixabayKey,
          params.isAnimalStory
        )
      : Promise.resolve([]),
  ]);
  candidates.push(...pxPrimary, ...pxBackup);

  // Deduplicate within this beat's pool
  const seen = new Set<string>();
  return candidates.filter((c) => {
    if (seen.has(c.assetKey)) return false;
    seen.add(c.assetKey);
    return true;
  });
}

interface VerifiedBeatVisualChoice {
  beatIdx: number;
  candidate: VisualCandidate;
  cx: number;
  cy: number;
}

/**
 * Single-Call Multimodal AI Vision Visual Director:
 * Evaluates 3 distinct high-grade moving video options (A, B, C) for each of the 7 Spoken Beats
 * so every single beat gets a clip that genuinely matches the spoken Thai words AND gets exact `(cx, cy)` focal cropping!
 */
async function selectSevenBeatSyncedMovingClips(params: {
  storyboard: GeneratedVideoStoryboard;
  settings: NewsroomSettings;
}): Promise<VerifiedBeatVisualChoice[]> {
  const allBeatPools = await Promise.all(
    params.storyboard.beats.map((beat) =>
      gatherCandidatesForBeat({
        beat,
        isAnimalStory: params.storyboard.isAnimalStory,
        settings: params.settings,
      })
    )
  );

  const claimedKeys = new Set<string>();
  const beatOptionGroups: Array<{
    beat: CoupledStoryBeatPlan;
    options: VisualCandidate[];
  }> = [];

  const allFallbackMoving = allBeatPools.flat();

  for (let bIdx = 0; bIdx < params.storyboard.beats.length; bIdx++) {
    const beat = params.storyboard.beats[bIdx];
    const avail = allBeatPools[bIdx].filter(
      (c) => !claimedKeys.has(c.assetKey)
    );
    const opts: VisualCandidate[] = [];
    for (const c of avail) {
      if (opts.length >= 3) break;
      claimedKeys.add(c.assetKey);
      opts.push(c);
    }
    if (opts.length === 0) {
      const extra = allFallbackMoving.find((c) => !claimedKeys.has(c.assetKey));
      if (extra) {
        claimedKeys.add(extra.assetKey);
        opts.push(extra);
      }
    }
    if (opts.length > 0) {
      beatOptionGroups.push({ beat, options: opts });
    }
  }

  // Download tiny ~20KB preview JPEGs concurrently (~0.6s)
  const thumbMap = new Map<string, { b64: string; mime: string }>();
  await Promise.all(
    beatOptionGroups
      .flatMap((g) => g.options)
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
          if (buf.length >= 2000 && buf.length <= 1_200_000) {
            thumbMap.set(cand.assetKey, {
              b64: buf.toString("base64"),
              mime: cType,
            });
          }
        } catch {}
      })
  );

  const geminiParts: any[] = [];
  geminiParts.push({
    text: `You are the TV Documentary Visual Director for a 9:16 vertical news Reel about: "${params.storyboard.storyTopicSummaryEn}".
For each Beat 1..7 below, examine Options A, B, C and pick the ONE option that:
1) Visually matches the exact spoken Thai sentence for that beat (reject amateur home/bedroom clips, clothing brand logos, off-topic stock models, or animals/rats),
2) Has clean professional cinema framing with zero burned-in text,
3) And return the exact center ("cx": 0..100 left-to-right, "cy": 0..100 top-to-bottom) of the main focal object (e.g. the wine/whiskey glass itself, the brain scan, the microscope/pipette, the doctor/patient) so our 9:16 vertical crop places that object dead-center!`,
  });

  const letters = ["A", "B", "C"] as const;
  for (const grp of beatOptionGroups) {
    geminiParts.push({
      text: `\n=== BEAT ${grp.beat.beatIdx + 1} | Spoken Thai: "${grp.beat.narrationContextThai}" | Target visual: "${grp.beat.primaryQueryEn}" ===`,
    });
    grp.options.forEach((opt, idx) => {
      const th = thumbMap.get(opt.assetKey);
      if (th) {
        geminiParts.push({
          text: `Beat ${grp.beat.beatIdx + 1} Option ${letters[idx]} (tags: ${
            opt.tags || ""
          }):`,
        });
        geminiParts.push({
          inlineData: { mimeType: th.mime, data: th.b64 },
        });
      }
    });
  }

  geminiParts.push({
    text: `\nReturn ONLY valid JSON array:
[{"beat": 1, "pick": "A", "cx": 50, "cy": 45}, ...]`,
  });

  const decisionMap = new Map<
    number,
    { pick: "A" | "B" | "C"; cx: number; cy: number }
  >();
  const geminiKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    "";

  if (geminiKey) {
    for (const gModel of [
      "gemini-3-flash-preview",
      "gemini-2.5-flash-lite",
      "gemini-flash-lite-latest",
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
            signal: AbortSignal.timeout(9000),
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
              const bNum = Number(row?.beat);
              const rawPick = String(row?.pick || "A").toUpperCase();
              const pick: "A" | "B" | "C" =
                rawPick === "C" ? "C" : rawPick === "B" ? "B" : "A";
              if (bNum >= 1 && bNum <= 10) {
                decisionMap.set(bNum - 1, {
                  pick,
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

  return beatOptionGroups.map((grp) => {
    const dec = decisionMap.get(grp.beat.beatIdx);
    const pickIdx = dec?.pick === "C" ? 2 : dec?.pick === "B" ? 1 : 0;
    const chosenCand = grp.options[pickIdx] || grp.options[0];
    return {
      beatIdx: grp.beat.beatIdx,
      candidate: chosenCand,
      cx: dec?.cx ?? 50,
      cy: dec?.cy ?? 45,
    };
  });
}

/**
 * Builds the Seamless Feathered Master Frame PNG (720x1280 RGBA) from `vdo_template/16_9_frame.png`:
 * - Keeps the exact top yellow bar & exact bottom STeP CMU black logo from `vdo_template/16_9_frame.png`
 * - Replaces Illustrator's milky-white linear gradient edge with a pure `#FFD300` 16-stop cubic ease-in feather (`t^2.6`)
 *   so there is ZERO harsh border line on dark or bright footage!
 */
function renderSeamlessFeatheredMasterFramePng(templatePath: string): Buffer {
  const rawTplB64 = fs.readFileSync(templatePath).toString("base64");
  const stops: string[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const alpha = i === 16 ? 1 : Math.pow(t, 2.6);
    stops.push(
      `<stop offset="${(t * 100).toFixed(
        1
      )}%" stop-color="#FFD300" stop-opacity="${alpha.toFixed(4)}" />`
    );
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280" viewBox="0 0 720 1280">
  <defs>
    <clipPath id="keepTopAndBottomLogo">
      <rect x="0" y="0" width="720" height="36" />
      <rect x="0" y="1140" width="720" height="140" />
    </clipPath>
    <linearGradient id="seamlessYellowFeather" x1="0" y1="670" x2="0" y2="1140" gradientUnits="userSpaceOnUse">
      ${stops.join("")}
    </linearGradient>
  </defs>
  <rect x="0" y="670" width="720" height="472" fill="url(#seamlessYellowFeather)" />
  <rect x="0" y="1138" width="720" height="142" fill="#FFD300" />
  <image href="data:image/png;base64,${rawTplB64}" x="0" y="0" width="720" height="1280" preserveAspectRatio="none" clip-path="url(#keepTopAndBottomLogo)" />
</svg>`;

  return new Resvg(svg).render().asPng();
}

/**
 * Renders a compact 720x140 RGBA transparent subtitle strip (placed at `y = 985`, right above the STeP CMU logo)
 * overlaid with lossless `format=rgb` so subtitles stay razor-sharp from 0:00 right to the final second 0:45+!
 */
function renderSubtitleStripPng(params: {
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
  const y1 = hasTwoLines ? 56 : 84;
  const y2 = 104;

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

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="140" viewBox="0 0 720 140">
  <defs>
    <filter id="subShadow" x="-15%" y="-15%" width="130%" height="130%">
      <feDropShadow dx="0" dy="3" stdDeviation="3.5" flood-color="#000000" flood-opacity="0.48" />
    </filter>
  </defs>
  <g filter="url(#subShadow)" font-family="LINE Seed Sans TH" font-weight="800" font-size="${fontSize}" text-anchor="middle">
    ${textElements}
  </g>
</svg>`;

  return new Resvg(svg, {
    font: {
      fontFiles: [params.fontPath],
      loadSystemFonts: false,
      defaultFontFamily: "LINE Seed Sans TH",
    },
  })
    .render()
    .asPng();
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
    // 1. Render Seamless Feathered Master Frame PNG once (0.25s)
    const masterFramePath = path.join(workDir, "master_frame.png");
    fs.writeFileSync(
      masterFramePath,
      renderSeamlessFeatheredMasterFramePng(templatePath)
    );

    // 2. Compose 7 Coupled Audio-Visual Story Beats (~45s)
    const storyboard = await generate45SecCoupledStoryboard(post, settings);

    // 3. Run ElevenLabs Mart TTS AND 7-Beat Pixabay Moving Video Selection + Focal-Center Detection IN PARALLEL!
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

    const [ttsJson, verifiedBeats] = await Promise.all([
      synthesizeTtsPromise,
      selectSevenBeatSyncedMovingClips({
        storyboard,
        settings,
      }),
    ]);

    if (!ttsJson?.audio_base64) {
      throw new Error("สังเคราะห์เสียงพากย์ ElevenLabs 45 วินาทีไม่สำเร็จ");
    }
    if (verifiedBeats.length === 0) {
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
    const totalDurSec = Number((voiceDurSec + 0.55).toFixed(3));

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

    // 4. Compute EXACT spoken timestamp duration for each of the 7 Visual Beats so every video clip cuts on the exact spoken sentence boundary!
    const beatDurations = new Map<number, number>();
    for (const vb of verifiedBeats) {
      const beatCues = alignedCues.filter((c) => c.beatIdx === vb.beatIdx);
      if (beatCues.length > 0) {
        const bStart = beatCues[0].startSec;
        const bEnd = beatCues[beatCues.length - 1].endSec;
        beatDurations.set(vb.beatIdx, Math.max(1.5, Number((bEnd - bStart).toFixed(3))));
      } else {
        beatDurations.set(
          vb.beatIdx,
          Number((totalDurSec / verifiedBeats.length).toFixed(3))
        );
      }
    }

    // 5. Render all compact 720x140 RGBA Subtitle Strips (0.2s total)
    const subStripPaths: string[] = [];
    for (let i = 0; i < alignedCues.length; i++) {
      const pngBuf = renderSubtitleStripPng({
        fontPath,
        line1: alignedCues[i].line1,
        line2: alignedCues[i].line2,
      });
      const pPath = path.join(workDir, `sub_${i + 1}.png`);
      fs.writeFileSync(pPath, pngBuf);
      subStripPaths.push(pPath);
    }

    // 6. Download all 7 winning moving clips concurrently (~1.8s)
    const fetchedBuffers = await Promise.all(
      verifiedBeats.map(async (vb) => {
        try {
          const r = await fetch(vb.candidate.downloadUrl, {
            headers: { "User-Agent": "Mozilla/5.0 Chrome/131.0" },
            signal: AbortSignal.timeout(6500),
          });
          if (!r.ok) return null;
          return Buffer.from(await r.arrayBuffer());
        } catch {
          return null;
        }
      })
    );

    const validInputs: Array<{
      rawPath: string;
      durationSec: number;
      cx: number;
      cy: number;
    }> = [];

    let movingVideoScenesCount = 0;
    for (let i = 0; i < verifiedBeats.length; i++) {
      const vb = verifiedBeats[i];
      const buf = fetchedBuffers[i];
      if (!buf || buf.length < 12_000) continue;

      const ext = vb.candidate.downloadUrl.toLowerCase().includes(".webm")
        ? "webm"
        : "mp4";
      const rawVid = path.join(workDir, `raw_v_${i + 1}.${ext}`);
      fs.writeFileSync(rawVid, buf);
      movingVideoScenesCount++;
      validInputs.push({
        rawPath: rawVid,
        durationSec:
          beatDurations.get(vb.beatIdx) ||
          Number((totalDurSec / verifiedBeats.length).toFixed(3)),
        cx: vb.cx,
        cy: vb.cy,
      });
    }

    if (validInputs.length === 0) {
      throw new Error("ดาวน์โหลดไฟล์ฟุตเทจวิดีโอไม่สำเร็จ");
    }

    // Ensure sum of validInputs durations equals totalDurSec down to the millisecond so last seconds never freeze or drop!
    const sumBeforeLast = validInputs
      .slice(0, -1)
      .reduce((acc, x) => acc + x.durationSec, 0);
    validInputs[validInputs.length - 1].durationSec = Math.max(
      1.5,
      Number((totalDurSec - sumBeforeLast + 0.3).toFixed(3))
    );

    // 7. Single-Pass Indestructible FFmpeg Composite:
    // - Beat-synced Focal-Cropped Moving Footage [base]
    // - Permanent Feathered Master Frame (`-loop 1 -framerate 24 -t totalDurSec`) locked from 0:00 to 0:45+ (NEVER disappears!)
    // - All 14 Timed `720x140` Subtitle Strips (`overlay=0:985:eof_action=repeat:format=rgb:enable='between(t,S,E)'`) active from 0:00 to 0:45+!
    // - Seamless Mart Voiceover + Innovation & Tech BGM
    const finalMp4 = path.join(workDir, "final_step_reel45.mp4");
    const fadeOutStart = Math.max(1, totalDurSec - 1.5).toFixed(2);

    const ffArgs: string[] = ["-y"];
    const filterParts: string[] = [];
    const concatLabels: string[] = [];

    for (let i = 0; i < validInputs.length; i++) {
      const inp = validInputs[i];
      ffArgs.push(
        "-stream_loop",
        "-1",
        "-t",
        inp.durationSec.toFixed(3),
        "-i",
        inp.rawPath
      );
      const cxFrac = (inp.cx / 100).toFixed(3);
      const cyFrac = (inp.cy / 100).toFixed(3);
      filterParts.push(
        `[${i}:v]scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280:'min(max(iw*${cxFrac}-360,0),iw-720)':'min(max(ih*${cyFrac}-640,0),ih-1280)',fps=24,setsar=1,format=yuv420p[s${i}]`
      );
      concatLabels.push(`[s${i}]`);
    }

    const frameInputIdx = validInputs.length;
    ffArgs.push(
      "-loop",
      "1",
      "-framerate",
      "24",
      "-t",
      (totalDurSec + 0.5).toFixed(2),
      "-i",
      masterFramePath
    );

    const voiceInputIdx = frameInputIdx + 1;
    ffArgs.push("-i", voiceMp3Path);

    const bgmInputIdx = voiceInputIdx + 1;
    ffArgs.push("-stream_loop", "-1", "-i", bgmMp3Path);

    const firstSubInputIdx = bgmInputIdx + 1;
    for (const sp of subStripPaths) {
      ffArgs.push("-i", sp);
    }

    filterParts.push(
      `${concatLabels.join("")}concat=n=${validInputs.length}:v=1:a=0[base]`,
      `[base][${frameInputIdx}:v]overlay=0:0:format=rgb[vf0]`
    );

    let prevVidLbl = "vf0";
    for (let i = 0; i < alignedCues.length; i++) {
      const c = alignedCues[i];
      const subIdx = firstSubInputIdx + i;
      const nextLbl = `vf${i + 1}`;
      const enableExpr =
        i === alignedCues.length - 1
          ? `gte(t,${c.startSec.toFixed(3)})`
          : `between(t,${c.startSec.toFixed(3)},${c.endSec.toFixed(3)})`;
      filterParts.push(
        `[${prevVidLbl}][${subIdx}:v]overlay=0:985:eof_action=repeat:format=rgb:enable='${enableExpr}'[${nextLbl}]`
      );
      prevVidLbl = nextLbl;
    }

    filterParts.push(
      `[${prevVidLbl}]fps=24,setsar=1,format=yuv420p[vout]`,
      `[${voiceInputIdx}:a]aresample=44100,volume=1.06,apad=pad_dur=0.5[va]`,
      `[${bgmInputIdx}:a]aresample=44100,volume=0.17,afade=t=in:st=0:d=0.6,afade=t=out:st=${fadeOutStart}:d=1.4[bgm]`,
      `[va][bgm]amix=inputs=2:duration=first:dropout_transition=0[aout]`
    );

    ffArgs.push(
      "-filter_complex",
      filterParts.join(";"),
      "-map",
      "[vout]",
      "-map",
      "[aout]",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-crf",
      "20",
      "-maxrate",
      "3000k",
      "-bufsize",
      "6000k",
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
      finalMp4
    );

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
      `🎞️ <b>ฟุตเทจ:</b> วิดีโอเคลื่อนไหว ${movingVideoScenesCount}/${validInputs.length} ฉากซิงค์ตรงจังหวะบทพูด 1:1 + กรอบเกลี่ยไร้รอยต่อครบจนจบคลิป\n` +
      `🎙️ <b>เสียงพากย์:</b> คุณ Mart (ElevenLabs) + ดนตรี Innovation &amp; Tech\n` +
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
      totalScenesCount: validInputs.length,
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Video Reel 45s render error" };
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {}
  }
}
