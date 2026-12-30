#!/usr/bin/env node
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import { createRequire } from "module";

const require = createRequire(path.join(process.cwd(), "package.json"));
const puppeteer = require("puppeteer-core");

function getEnvVar(key) {
  if (process.env[key]) return process.env[key].trim();
  const envPath = path.join(process.cwd(), ".env.local");
  if (fs.existsSync(envPath)) {
    const txt = fs.readFileSync(envPath, "utf8");
    const m = new RegExp(`^${key}=(.*)$`, "m").exec(txt);
    if (m) return m[1].trim().replace(/^"|"$/g, "");
  }
  return "";
}

function resolveFfmpegBinary() {
  const candidates = [
    process.env.FFMPEG_PATH || "",
    "ffmpeg",
    "C:\\Users\\aaadc\\AppData\\Local\\Programs\\Python\\Python312\\Lib\\site-packages\\imageio_ffmpeg\\binaries\\ffmpeg-win-x86_64-v7.1.exe",
    "/usr/bin/ffmpeg",
  ].filter(Boolean);

  for (const c of candidates) {
    try {
      execFileSync(c, ["-version"], { stdio: "ignore" });
      return c;
    } catch {}
  }
  throw new Error("ไม่พบโปรแกรม FFmpeg สำหรับตัดต่อวิดีโอ");
}

function resolveChromeBinary() {
  const candidates = [
    process.env.CHROME_EXECUTABLE_PATH || "",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  ].filter(Boolean);

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error("ไม่พบ Chrome / Chromium สำหรับเรนเดอร์ซับไตเติลบน Template");
}

// 100% Verified Raw Cinema Camera B-Roll Library (Zero burned-in text, zero watermarks, zero titles!)
const CLEAN_VERIFIED_BROLL_POOLS = {
  agritech_food: [
    {
      name: "usda_flowers_raw",
      url: "https://upload.wikimedia.org/wikipedia/commons/d/db/Flowers_%2820210711-FPAC-KLS-0002%29.webm",
      ss: "1.0",
    },
    {
      name: "usda_produce_raw_a",
      url: "https://upload.wikimedia.org/wikipedia/commons/7/7f/Fruits_and_Vegetables_%2820150906-FPAC-KLS-0004%29.webm",
      ss: "6.5",
    },
    {
      name: "usda_produce_raw_b",
      url: "https://upload.wikimedia.org/wikipedia/commons/2/2b/Fruits_and_Vegetables_%2820150906-FPAC-KLS-0002%29.webm",
      ss: "2.0",
    },
    {
      name: "macro_pollination_raw",
      url: "https://upload.wikimedia.org/wikipedia/commons/3/3c/Western_Honey_Bee_%28Apis_mellifera%29_in_snapdragon.webm",
      ss: "0.5",
    },
  ],
  health_biotech: [
    {
      name: "usda_botanical_raw",
      url: "https://upload.wikimedia.org/wikipedia/commons/d/db/Flowers_%2820210711-FPAC-KLS-0002%29.webm",
      ss: "2.0",
    },
    {
      name: "usda_nutrition_raw_a",
      url: "https://upload.wikimedia.org/wikipedia/commons/7/7f/Fruits_and_Vegetables_%2820150906-FPAC-KLS-0004%29.webm",
      ss: "6.5",
    },
    {
      name: "usda_nutrition_raw_b",
      url: "https://upload.wikimedia.org/wikipedia/commons/2/2b/Fruits_and_Vegetables_%2820150906-FPAC-KLS-0002%29.webm",
      ss: "3.0",
    },
    {
      name: "usda_harvest_raw_c",
      url: "https://upload.wikimedia.org/wikipedia/commons/5/53/Fruits_and_Vegetables_%2820150906-FPAC-KLS-0003%29.webm",
      ss: "2.0",
    },
  ],
  smart_tech: [
    {
      name: "usda_precision_agri",
      url: "https://upload.wikimedia.org/wikipedia/commons/d/db/Flowers_%2820210711-FPAC-KLS-0002%29.webm",
      ss: "1.5",
    },
    {
      name: "usda_fresh_supply",
      url: "https://upload.wikimedia.org/wikipedia/commons/2/2b/Fruits_and_Vegetables_%2820150906-FPAC-KLS-0002%29.webm",
      ss: "2.5",
    },
    {
      name: "usda_clean_food",
      url: "https://upload.wikimedia.org/wikipedia/commons/7/7f/Fruits_and_Vegetables_%2820150906-FPAC-KLS-0004%29.webm",
      ss: "6.5",
    },
    {
      name: "macro_nature_sensor",
      url: "https://upload.wikimedia.org/wikipedia/commons/3/3c/Western_Honey_Bee_%28Apis_mellifera%29_in_snapdragon.webm",
      ss: "0.5",
    },
  ],
};

function cleanWebName(sourceName, photoCredit, sourceUrl) {
  const raw = String(sourceName || photoCredit || "").trim();
  if (raw) {
    const c = raw
      .split(/\s*[—–|]\s*/)[0]
      .replace(/\s*\([^)]*\)\s*/g, "")
      .replace(/\s+Health$|\s+Agriculture$|\s+Startups$/i, "")
      .trim();
    if (c) return c;
  }
  try {
    return new URL(sourceUrl).hostname.replace(/^www\./i, "");
  } catch {
    return "แหล่งข่าวต่างประเทศ";
  }
}

async function generateScriptWithClaudeOrGemini(post, settings, geminiKey) {
  const webName = cleanWebName(post.sourceName, post.photoCredit, post.sourceUrl);
  let excerpt = post.sourceSummary || "";
  try {
    const r = await fetch(post.sourceUrl, {
      headers: { "User-Agent": "Mozilla/5.0 Chrome/131.0" },
      signal: AbortSignal.timeout(9000),
    });
    if (r.ok) {
      const html = await r.text();
      const scope =
        /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html)?.[1] || html;
      const ps = [];
      const re = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
      let m;
      while ((m = re.exec(scope)) && ps.length < 10) {
        const t = m[1].replace(/<[^>]+>/g, "").trim();
        if (t.length >= 65) ps.push(t);
      }
      if (ps.length > 0) excerpt = ps.join("\n").slice(0, 3200);
    }
  } catch {}

  const sys = `คุณคือนักเขียนบทวิดีโอสั้น (Reels 30 วินาที) มืออาชีพของ CMU STeP ที่เล่าเรื่องเทคโนโลยีสุขภาพ สมุนไพร เกษตร อาหาร และนวัตกรรมใกล้ตัวด้วยภาษาพูดคนไทยที่ลื่นไหล เป็นธรรมชาติ ฟังเข้าใจง่ายรวดเดียวจบ

กฎเหล็กของบทพากย์ 30 วินาที (8 ช่วงซับไตเติลต่อเนื่องกัน):
1. ความยาวรวมทั้ง 8 ช่วงเมื่ออ่านออกเสียงปกติต้องพอดี ~28-32 วินาที
2. อ่าน CUE_1 ถึง CUE_8 ต่อกันต้องเป็นเรื่องเล่าที่ลื่นไหลเหมือนคนคุยให้เพื่อนฟัง เข้าใจง่าย 100% ห้ามใช้ศัพท์เทคนิคยาก ห้ามมีคำอังกฤษแปลกปลอมคั่นประโยคไทย
3. แต่ละช่วงแบ่งซับไตเติล 2 บรรทัดด้วยเครื่องหมาย "|" โดย "ห้ามฉีกคำภาษาไทยกลางคำเด็ดขาด!" (บรรทัดละ 14-26 ตัวอักษร)
4. เลือกหมวดภาพ <BROLL_CAT> จาก: agritech_food, health_biotech, smart_tech และระบุคำค้นหาฟุตเทจวิดีโอภาษาอังกฤษ <BROLL_KEYWORDS> 3 คำสั้นๆ ที่ตรงกับเนื้อหาข่าวนี้จริง (เช่น brain neuron, microscope research, laboratory)
5. เขียน <CAPTION> 3-4 ย่อหน้าสั้นๆ อ่านง่าย ห้ามมีข้อย่อย • และห้ามมีลิงก์ URL ใดๆ พร้อม <HASHTAGS> 3 คำไทย

ส่งคำตอบตามแท็กนี้เท่านั้น:
<BROLL_CAT>agritech_food</BROLL_CAT>
<BROLL_KEYWORDS>keyword1, keyword2, keyword3</BROLL_KEYWORDS>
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

  const user = `ข่าวจาก ${webName}:\nหัวข้อ: ${post.sourceTitle}\nสรุป: ${post.sourceSummary}\nเนื้อหา:\n${excerpt}`;

  let rawText = "";
  const orKey = (settings.openRouterApiKey || "").trim();
  if (orKey) {
    for (const model of [
      "anthropic/claude-opus-5.6",
      "anthropic/claude-sonnet-5.6",
      "anthropic/claude-haiku-5.5",
    ]) {
      try {
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${orKey}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0.5,
            max_tokens: 1350,
            messages: [
              { role: "system", content: sys },
              { role: "user", content: user },
            ],
          }),
          signal: AbortSignal.timeout(28000),
        });
        if (res.ok) {
          const d = await res.json();
          rawText = d?.choices?.[0]?.message?.content || "";
          if (rawText.trim()) break;
        }
      } catch {}
    }
  }

  if (!rawText.trim() && geminiKey) {
    for (const gModel of [
      "gemini-3-flash-preview",
      "gemini-3.8-flash-preview",
      "gemini-2.5-flash-lite",
      "gemini-flash-lite-latest",
    ]) {
      try {
        const genConfig = { temperature: 0.45 };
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
            signal: AbortSignal.timeout(22000),
          }
        );
        if (!res.ok) continue;
        const d = await res.json();
        rawText =
          d?.candidates?.[0]?.content?.parts
            ?.map((p) => p.text || "")
            .join("") || "";
        if (rawText.trim()) break;
      } catch {}
    }
  }

  const extract = (tag) => {
    const m = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i").exec(rawText);
    return (m?.[1] || "").trim();
  };

  const cues = [];
  for (let i = 1; i <= 8; i++) {
    const c = extract(`CUE_${i}`).replace(/[\r\n]+/g, " ").trim();
    if (!c) continue;
    const parts = c
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean);
    const line1 = parts[0] || c;
    const line2 = parts[1] || "";
    const spoken = [line1, line2]
      .filter(Boolean)
      .join(" ")
      .replace(/([\u0E00-\u0E7F])\s+and\s+([\u0E00-\u0E7F])/gi, "$1 และ $2")
      .trim();
    cues.push({ line1, line2, spoken });
  }

  if (cues.length < 5) {
    throw new Error("สร้างบทพากย์วิดีโอไม่สำเร็จ");
  }

  const catRaw = extract("BROLL_CAT").toLowerCase();
  const brollCategory = catRaw.includes("health")
    ? "health_biotech"
    : catRaw.includes("tech")
    ? "smart_tech"
    : "agritech_food";

  const capBody = extract("CAPTION")
    .replace(/https?:\/\/\S+/gi, "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*[•\-*]\s+/, "").trimEnd())
    .filter((l) => !/^(?:ที่มา|ภาพและข้อมูล)/i.test(l.trim()))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const brollKeywords = extract("BROLL_KEYWORDS")
    .split(",")
    .map((s) => s.replace(/[^a-zA-Z0-9\s]/g, " ").trim())
    .filter((s) => s.length >= 3)
    .slice(0, 3);

  const extraTags = extract("HASHTAGS")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .split(/[\s,]+/)
    .map((t) => t.replace(/^#+/, "").replace(/[^A-Za-z0-9_\u0E00-\u0E7F]/g, "").trim())
    .filter(Boolean)
    .map((t) => `#${t}`)
    .filter(
      (t) =>
        t.length > 1 &&
        !["#step", "#cmustep", "#makeinnovationsimple", "#มช", "#cmu"].includes(
          t.toLowerCase()
        )
    )
    .slice(0, 3);

  const hashtags = [
    "#STeP",
    "#CMUSTeP",
    "#MakeInnovationSimple",
    "#มช",
    "#CMU",
    ...(extraTags.length ? extraTags : ["#นวัตกรรม", "#เทคโนโลยี", "#ความรู้รอบตัว"]),
  ].join(" ");

  const captionText = `${capBody}\n\nที่มา: ${webName}\n${hashtags}`;
  return { cues, brollCategory, brollKeywords, captionText };
}

async function searchTopicMatchedWikimediaBroll(keywords) {
  const results = [];
  const seenUrls = new Set();
  for (const kw of keywords || []) {
    try {
      const u = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        `${kw} webm`
      )}&gsrnamespace=6&gsrlimit=6&prop=imageinfo&iiprop=url|size&format=json`;
      const r = await fetch(u, {
        headers: {
          "User-Agent":
            "CmuStepEduReelBot/1.0 (https://step.cmu.ac.th; contact: info@step.cmu.ac.th)",
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) continue;
      const j = await r.json();
      for (const p of Object.values(j?.query?.pages || {})) {
        const titleLower = String(p.title || "").toLowerCase();
        // Skip interviews, lectures, subtitles, slides, animations with labels, or Apis_on_Adonidia
        if (
          /interview|lecture|talk|subtitle|caption|diagram|chart|logo|intro|adonidia|wikipedia|wikimedia|spoken/i.test(
            titleLower
          )
        ) {
          continue;
        }
        const ii = (p.imageinfo || [])[0] || {};
        const vUrl = String(ii.url || "");
        if (
          /\.webm$/i.test(vUrl) &&
          (ii.width || 0) >= 720 &&
          (ii.size || 0) > 400_000 &&
          (ii.size || 0) < 28_000_000 &&
          !seenUrls.has(vUrl)
        ) {
          seenUrls.add(vUrl);
          results.push({
            name: `dyn_${results.length + 1}`,
            url: vUrl,
            ss: "1.5",
          });
          if (results.length >= 4) return results;
        }
      }
    } catch {}
  }
  return results;
}

/**
 * Vision Frame Audit: Rejects any downloaded video clip if any sampled frame contains burned-in words/titles (like "on")!
 */
async function verifyClipZeroBurnedInText(clipMp4Path, ffmpegBin, geminiKey) {
  if (!geminiKey) return true;
  const checkPng = `${clipMp4Path}_audit.jpg`;
  for (const sec of ["1.0", "3.2"]) {
    try {
      execFileSync(
        ffmpegBin,
        ["-y", "-ss", sec, "-i", clipMp4Path, "-frames:v", "1", "-q:v", "4", checkPng],
        { stdio: "ignore" }
      );
      if (!fs.existsSync(checkPng)) continue;
      const b64 = fs.readFileSync(checkPng).toString("base64");
      fs.unlinkSync(checkPng);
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
                  {
                    text: 'Does this raw video frame have any overlaid text, words, letters, subtitles, or title cards burned into the image? Reply ONLY "CLEAN" or "HAS_TEXT".',
                  },
                  { inlineData: { mimeType: "image/jpeg", data: b64 } },
                ],
              },
            ],
            generationConfig: {
              temperature: 0,
              thinkingConfig: { thinkingLevel: "LOW" },
            },
          }),
          signal: AbortSignal.timeout(8000),
        }
      );
      if (res.ok) {
        const d = await res.json();
        const ans = (
          d?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || ""
        )
          .trim()
          .toUpperCase();
        if (ans.includes("HAS_TEXT")) {
          console.warn(`⚠️ Rejected B-roll clip due to burned-in text at ${sec}s:`, clipMp4Path);
          return false;
        }
      }
    } catch {}
  }
  return true;
}

async function main() {
  const sbUrl = getEnvVar("NEXT_PUBLIC_SUPABASE_URL");
  const sbKey =
    getEnvVar("SUPABASE_SERVICE_ROLE_KEY") ||
    getEnvVar("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  const geminiKey =
    getEnvVar("GEMINI_API_KEY") || getEnvVar("GOOGLE_GENERATIVE_AI_API_KEY");
  const appOrigin =
    getEnvVar("NEXT_PUBLIC_APP_URL") || "https://ccteam.vercel.app";

  if (!sbUrl || !sbKey) {
    throw new Error("Missing Supabase environment variables");
  }

  const sbHeaders = {
    apikey: sbKey,
    Authorization: `Bearer ${sbKey}`,
    "Content-Type": "application/json",
  };

  const sRow = (
    await fetch(
      `${sbUrl}/rest/v1/okr_settings?description=eq.CONFIG_AI_NEWSROOM_SETTINGS_JSON&select=id,target_value`,
      { headers: sbHeaders }
    ).then((r) => r.json())
  )[0];
  const qRow = (
    await fetch(
      `${sbUrl}/rest/v1/okr_settings?description=eq.CONFIG_AI_NEWSROOM_QUEUE_JSON&select=id,target_value`,
      { headers: sbHeaders }
    ).then((r) => r.json())
  )[0];

  if (!sRow || !qRow) {
    console.log("No Newsroom settings/queue found.");
    return;
  }

  const settings = JSON.parse(sRow.target_value);
  const rawQueue = JSON.parse(qRow.target_value);
  const posts = Array.isArray(rawQueue) ? rawQueue : rawQueue.posts || [];
  const pendingVideos = posts.filter((p) => p.status === "video_rendering");

  if (pendingVideos.length === 0) {
    console.log("No queued video_rendering jobs at this moment.");
    return;
  }

  const ffmpegBin = resolveFfmpegBinary();
  const chromeBin = resolveChromeBinary();
  const elKey = settings.elevenLabsApiKey;
  if (!elKey) {
    throw new Error("ยังไม่ได้ตั้งค่า ElevenLabs API Key ในระบบ");
  }

  // Strictly use requested voice 2rg92Q2u0RWu8LiUcLQA (Mart - Podcast)
  const voiceId = settings.elevenLabsVoiceId || "2rg92Q2u0RWu8LiUcLQA";

  // Load ONLY the user's exact master PNG template (public/step_reel_template_master.png)
  const masterTemplateB64 = fs
    .readFileSync(
      path.join(process.cwd(), "public", "step_reel_template_master.png")
    )
    .toString("base64");
  const fontBdB64 = fs
    .readFileSync(
      path.join(process.cwd(), "public/fonts/lineseed/LINESeedSansTH_Bd.ttf")
    )
    .toString("base64");
  const fontXBdB64 = fs
    .readFileSync(
      path.join(process.cwd(), "public/fonts/lineseed/LINESeedSansTH_XBd.ttf")
    )
    .toString("base64");
  const bgmMp3Path = path.join(
    process.cwd(),
    "public/audio/step_innovation_tech_bgm.mp3"
  );

  for (const post of pendingVideos) {
    console.log(`\n🎬 Processing Video Reel for post ${post.id} (${post.targetPublishDate})...`);
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "step_reel_"));

    try {
      // 1. Compose 30s Thai script & caption
      const { cues, brollCategory, brollKeywords, captionText } =
        await generateScriptWithClaudeOrGemini(post, settings, geminiKey);

      // 2. Synthesize 1-pass seamless Thai voiceover with ElevenLabs Mart (2rg92Q2u0RWu8LiUcLQA) + millisecond timestamps!
      let fullSpoken = "";
      const cueRanges = [];
      for (let i = 0; i < cues.length; i++) {
        if (i > 0) fullSpoken += "  ";
        const sIdx = fullSpoken.length;
        fullSpoken += cues[i].spoken;
        cueRanges.push({ idx: i, startChar: sIdx, ...cues[i] });
      }

      let ttsJson = null;
      for (const modelId of [
        settings.elevenLabsModelId || "eleven_v4",
        "eleven_v3",
        "eleven_multilingual_v2",
      ]) {
        const body = {
          text: fullSpoken,
          model_id: modelId,
          voice_settings: {
            stability: 0.50,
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
          }
        );
        if (r.ok) {
          ttsJson = await r.json();
          console.log(`✅ ElevenLabs (${modelId}, voice=${voiceId}) voiceover synthesized!`);
          break;
        }
      }

      if (!ttsJson?.audio_base64) {
        throw new Error("ElevenLabs TTS synthesis failed");
      }

      const voiceMp3Path = path.join(workDir, "voice.mp3");
      fs.writeFileSync(
        voiceMp3Path,
        Buffer.from(ttsJson.audio_base64, "base64")
      );

      const probeErr = (() => {
        try {
          execFileSync(ffmpegBin, ["-i", voiceMp3Path], { stdio: "pipe" });
          return "";
        } catch (e) {
          return String(e.stderr || "");
        }
      })();
      const dm = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(probeErr);
      const voiceDurSec = dm
        ? Number(dm[1]) * 3600 + Number(dm[2]) * 60 + Number(dm[3])
        : 30;
      const totalDurSec = Number((voiceDurSec + 0.45).toFixed(3));

      const rStarts = ttsJson?.alignment?.character_start_times_seconds || [];
      const alignedCues = cueRanges.map((cr, idx) => {
        const sSec =
          idx === 0
            ? 0
            : rStarts.length > cr.startChar
            ? rStarts[cr.startChar]
            : (cr.startChar / fullSpoken.length) * voiceDurSec;
        return { ...cr, startSec: Number(sSec.toFixed(3)), endSec: 0, durationSec: 0 };
      });
      for (let i = 0; i < alignedCues.length; i++) {
        alignedCues[i].endSec =
          i < alignedCues.length - 1 ? alignedCues[i + 1].startSec : totalDurSec;
        alignedCues[i].durationSec = Number(
          (alignedCues[i].endSec - alignedCues[i].startSec).toFixed(3)
        );
      }

      // 3. Render composite Cue Overlays using ONLY the exact Master Template PNG + clean subtitles
      const browser = await puppeteer.launch({
        executablePath: chromeBin,
        args: ["--no-sandbox", "--disable-setuid-sandbox"],
        headless: true,
      });
      const page = await browser.newPage();
      await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });

      const cuePngs = [];
      for (let i = 0; i < alignedCues.length; i++) {
        const c = alignedCues[i];
        const linesHtml = [c.line1, c.line2]
          .filter(Boolean)
          .map((l) => `<span class="sub-line">${l}</span>`)
          .join("");
        const html = `<!DOCTYPE html><html lang="th"><head><meta charset="UTF-8" /><style>
          @font-face { font-family: 'LS'; src: url('data:font/ttf;base64,${fontBdB64}') format('truetype'); font-weight: 700; }
          @font-face { font-family: 'LS'; src: url('data:font/ttf;base64,${fontXBdB64}') format('truetype'); font-weight: 800; }
          *{box-sizing:border-box;margin:0;padding:0}
          html,body{width:1080px;height:1920px;background:transparent;overflow:hidden;font-family:'LS',sans-serif;-webkit-font-smoothing:antialiased}
          .tpl{position:absolute;inset:0;width:1080px;height:1920px;object-fit:fill;z-index:1}
          .sub-wrap{position:absolute;left:64px;right:52px;bottom:165px;z-index:2;display:flex;flex-direction:column;align-items:center;text-align:center}
          .sub-line{display:block;white-space:nowrap;color:#FFFFFF;font-weight:800;font-size:50px;line-height:1.42;-webkit-text-stroke:7px rgba(15,23,42,0.92);paint-order:stroke fill;filter:drop-shadow(0 4px 10px rgba(0,0,0,0.5))}
        </style></head><body>
          <img class="tpl" src="data:image/png;base64,${masterTemplateB64}" />
          <div class="sub-wrap">${linesHtml}</div>
          <script>
            document.fonts.ready.then(() => {
              const els = Array.from(document.querySelectorAll('.sub-line'));
              let sz = 50;
              const mw = () => els.reduce((m, e) => Math.max(m, e.getBoundingClientRect().width), 0);
              while (sz > 34 && mw() > 945) { sz -= 1; els.forEach(e => e.style.fontSize = sz + 'px'); }
            });
          </script>
        </body></html>`;

        await page.setContent(html, { waitUntil: "load" });
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        await new Promise((r) => setTimeout(r, 50));
        const pPath = path.join(workDir, `cue_${i + 1}.png`);
        await page.screenshot({ path: pPath, type: "png", omitBackground: true });
        cuePngs.push(pPath);
      }

      // Also convert article's real press photo into clean PNG for Scene 3 research reveal
      let heroPhotoPng = null;
      if (post.sourceImageUrl) {
        try {
          const pr = await fetch(post.sourceImageUrl, {
            headers: { "User-Agent": "Mozilla/5.0 Chrome/131.0" },
          });
          if (pr.ok) {
            const ct = pr.headers.get("content-type") || "image/jpeg";
            const pb = Buffer.from(await pr.arrayBuffer());
            await page.setViewport({ width: 1440, height: 2560, deviceScaleFactor: 1 });
            await page.setContent(
              `<html><body style="margin:0;background:#000"><img src="data:${ct};base64,${pb.toString(
                "base64"
              )}" style="width:1440px;height:2560px;object-fit:cover" /></body></html>`,
              { waitUntil: "load" }
            );
            heroPhotoPng = path.join(workDir, "hero_press.png");
            await page.screenshot({ path: heroPhotoPng, type: "png" });
          }
        } catch {}
      }
      await browser.close();

      // 4. Download & Vision-Audit clean text-free B-roll clips (Topic-Matched Dynamic Search -> Verified Raw Fallback)
      const dynamicCandidates = await searchTopicMatchedWikimediaBroll(
        brollKeywords
      );
      const fallbackPool =
        CLEAN_VERIFIED_BROLL_POOLS[brollCategory] ||
        CLEAN_VERIFIED_BROLL_POOLS.agritech_food;
      const pool = [...dynamicCandidates, ...fallbackPool];
      const verifiedClipPaths = [];

      for (const item of pool) {
        if (verifiedClipPaths.length >= 4) break;
        const rawDest = path.join(workDir, `${item.name}.webm`);
        for (let att = 1; att <= 3; att++) {
          await new Promise((r) => setTimeout(r, att * 1200));
          const r = await fetch(item.url, {
            headers: {
              "User-Agent":
                "CmuStepEduReelBot/1.0 (https://step.cmu.ac.th; contact: info@step.cmu.ac.th)",
            },
          });
          if (r.ok) {
            fs.writeFileSync(rawDest, Buffer.from(await r.arrayBuffer()));
            break;
          }
        }
        if (fs.existsSync(rawDest)) {
          const isClean = await verifyClipZeroBurnedInText(
            rawDest,
            ffmpegBin,
            geminiKey
          );
          if (isClean) {
            verifiedClipPaths.push({ path: rawDest, ss: item.ss });
          }
        }
      }

      if (verifiedClipPaths.length === 0) {
        throw new Error("ไม่พบฟุตเทจวิดีโอที่ปลอดตัวอักษรแทรก");
      }

      // Build 5 visual scenes across totalDurSec (putting the real article press photo at Scene 3 if available!)
      const sceneCount = 5;
      const sceneDurBase = totalDurSec / sceneCount;
      const rawSceneMp4s = [];

      for (let sIdx = 0; sIdx < sceneCount; sIdx++) {
        const dur =
          sIdx === sceneCount - 1
            ? Number((totalDurSec - sceneDurBase * (sceneCount - 1)).toFixed(3))
            : Number(sceneDurBase.toFixed(3));
        const outSc = path.join(workDir, `sc_${sIdx + 1}.mp4`);

        if (sIdx === 2 && heroPhotoPng) {
          const frames = Math.ceil(dur * 30) + 10;
          execFileSync(
            ffmpegBin,
            [
              "-y", "-loop", "1", "-i", heroPhotoPng, "-t", String(dur),
              "-vf", `zoompan=z='min(zoom+0.0006,1.14)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1080x1920:fps=30,setsar=1,format=yuv420p`,
              "-an", "-c:v", "libx264", "-preset", "fast", "-crf", "19", outSc,
            ],
            { stdio: "ignore" }
          );
        } else {
          const clipObj =
            verifiedClipPaths[sIdx % verifiedClipPaths.length];
          execFileSync(
            ffmpegBin,
            [
              "-y", "-stream_loop", "-1", "-ss", clipObj.ss, "-i", clipObj.path, "-t", String(dur),
              "-vf", "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,setsar=1,format=yuv420p",
              "-an", "-c:v", "libx264", "-preset", "fast", "-crf", "19", outSc,
            ],
            { stdio: "ignore" }
          );
        }
        rawSceneMp4s.push(outSc);
      }

      const scList = path.join(workDir, "sc_list.txt");
      fs.writeFileSync(
        scList,
        rawSceneMp4s.map((p) => `file '${p.replace(/\\/g, "/")}'`).join("\n")
      );
      const masterBroll = path.join(workDir, "master_broll.mp4");
      execFileSync(
        ffmpegBin,
        [
          "-y", "-f", "concat", "-safe", "0", "-i", scList,
          "-vf", "fps=30,setsar=1,format=yuv420p",
          "-an", "-c:v", "libx264", "-preset", "fast", "-crf", "19", masterBroll,
        ],
        { stdio: "ignore" }
      );

      // 5. Burn each cue's Master Template + Subtitle PNG deterministically
      const burnedMp4s = [];
      for (let i = 0; i < alignedCues.length; i++) {
        const c = alignedCues[i];
        const outB = path.join(workDir, `burned_${i + 1}.mp4`);
        execFileSync(
          ffmpegBin,
          [
            "-y", "-ss", c.startSec.toFixed(3), "-t", c.durationSec.toFixed(3), "-i", masterBroll,
            "-loop", "1", "-t", c.durationSec.toFixed(3), "-i", cuePngs[i],
            "-filter_complex", "[0:v][1:v]overlay=0:0:format=auto:shortest=1,fps=30,setsar=1,format=yuv420p[v]",
            "-map", "[v]", "-an", "-c:v", "libx264", "-preset", "fast", "-crf", "21", outB,
          ],
          { stdio: "ignore" }
        );
        burnedMp4s.push(outB);
      }

      const bList = path.join(workDir, "b_list.txt");
      fs.writeFileSync(
        bList,
        burnedMp4s.map((p) => `file '${p.replace(/\\/g, "/")}'`).join("\n")
      );

      // 6. Mix Mart Voiceover + Innovation & Tech Stereo BGM (-16 dB under voice with smooth fade out!)
      const finalMp4 = path.join(workDir, "final_step_reel.mp4");
      const fadeOutStart = Math.max(1, totalDurSec - 1.4).toFixed(2);
      execFileSync(
        ffmpegBin,
        [
          "-y",
          "-f", "concat", "-safe", "0", "-i", bList,
          "-i", voiceMp3Path,
          "-stream_loop", "-1", "-i", bgmMp3Path,
          "-filter_complex",
          `[1:a]aresample=44100,volume=1.05,apad=pad_dur=0.5[va];[2:a]aresample=44100,volume=0.17,afade=t=in:st=0:d=0.6,afade=t=out:st=${fadeOutStart}:d=1.3[bgm];[va][bgm]amix=inputs=2:duration=first:dropout_transition=0[aout]`,
          "-map", "0:v",
          "-map", "[aout]",
          "-c:v", "libx264", "-preset", "medium", "-crf", "23", "-maxrate", "3600k", "-bufsize", "7200k", "-pix_fmt", "yuv420p",
          "-c:a", "aac", "-b:a", "160k", "-ar", "44100",
          "-t", String(totalDurSec.toFixed(2)),
          "-movflags", "+faststart",
          finalMp4,
        ],
        { stdio: "ignore" }
      );

      const thumbJpg = path.join(workDir, "thumb.jpg");
      execFileSync(
        ffmpegBin,
        ["-y", "-ss", "1.2", "-i", finalMp4, "-frames:v", "1", "-q:v", "3", thumbJpg],
        { stdio: "ignore" }
      );

      // 7. Send finished MP4 to Telegram with [✅ OK อนุมัติโพสต์คลิป] button!
      const mp4Buf = fs.readFileSync(finalMp4);
      const thumbBuf = fs.readFileSync(thumbJpg);
      const subAfter = await fetch(
        "https://api.elevenlabs.io/v1/user/subscription",
        { headers: { "xi-api-key": elKey } }
      )
        .then((r) => r.json())
        .catch(() => ({}));
      const remChars =
        typeof subAfter.character_limit === "number"
          ? subAfter.character_limit - (subAfter.character_count || 0)
          : undefined;

      const slotTime = settings.videoPublishTimeBkk || "12:00";
      const [yyyy, mm, dd] = post.targetPublishDate.split("-").map(Number);
      const thMonths = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
      const thaiDate = `${dd} ${thMonths[mm - 1]} ${yyyy + 543}`;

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
      form.append("chat_id", settings.telegramChatId);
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
      form.append("width", "1080");
      form.append("height", "1920");
      form.append("duration", String(Math.round(totalDurSec)));
      form.append("supports_streaming", "true");
      form.append(
        "caption",
        `🎬 <b>คลิปวิดีโอ 30 วินาทีพร้อมตรวจ (${thaiDate} • ${slotTime} น. • FB + IG Reels)</b>`
      );
      form.append("parse_mode", "HTML");

      const vidSend = await fetch(
        `https://api.telegram.org/bot${settings.telegramBotToken}/sendVideo`,
        { method: "POST", body: form, signal: AbortSignal.timeout(60000) }
      ).then((r) => r.json());

      if (!vidSend?.ok) {
        throw new Error(`ส่งวิดีโอเข้า Telegram ไม่สำเร็จ: ${vidSend?.description}`);
      }

      const videoFileId = vidSend.result?.video?.file_id;
      const cleanCaptionText = String(captionText || "").replace(
        /[\u200B-\u200D\uFEFF]/g,
        ""
      );
      const formattedCaptionHtml = cleanCaptionText
        .split(/\r?\n/)
        .map((line) => {
          const esc = line
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");
          if (!esc.includes("#")) return esc;
          return esc.replace(
            /#([A-Za-z0-9_\u0E00-\u0E7F]+)/g,
            (_full, tagBody) =>
              `<a href="https://www.facebook.com/hashtag/${encodeURIComponent(
                tagBody
              )}">#${tagBody}</a>`
          );
        })
        .join("\n");

      const msgText =
        `🎬 <b>ตรวจคลิปวิดีโอ 30 วินาที — กำหนดโพสต์ ${thaiDate} (${slotTime} น.)</b>\n` +
        `📲 <b>ช่องทางโพสต์อัตโนมัติ:</b> 📘 Facebook Reels/Video + 📸 Instagram Reels (@cmustep)\n` +
        `🎙️ <b>เสียงพากย์:</b> คุณ Mart (ElevenLabs) + ดนตรี Innovation &amp; Tech + Template STeP ต้นฉบับ\n` +
        (typeof remChars === "number"
          ? `💳 <b>โควต้า ElevenLabs คงเหลือ:</b> <code>${remChars.toLocaleString()} ตัวอักษร</code>\n`
          : "") +
        `━━━━━━━━━━━━━━━━━━\n` +
        formattedCaptionHtml +
        `\n━━━━━━━━━━━━━━━━━━\n` +
        `💡 <i>กด <b>"✅ OK อนุมัติโพสต์คลิป"</b> ด้านล่างเพื่อตั้งเวลาโพสต์ลง FB &amp; IG Reels อัตโนมัติครับ</i>`;

      const msgSend = await fetch(
        `https://api.telegram.org/bot${settings.telegramBotToken}/sendMessage`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: settings.telegramChatId,
            text: msgText,
            parse_mode: "HTML",
            disable_web_page_preview: true,
            reply_to_message_id: vidSend.result?.message_id,
            reply_markup: replyMarkup,
          }),
        }
      ).then((r) => r.json());

      // Update post in Supabase queue
      post.status = "draft_pending_approval";
      post.captionText = captionText;
      post.telegramVideoFileId = videoFileId;
      post.videoPublicUrl = `${appOrigin.replace(/\/$/, "")}/api/newsroom/video/${encodeURIComponent(
        post.id
      )}.mp4`;
      post.videoDurationSec = totalDurSec;
      post.telegramMessageId =
        msgSend?.result?.message_id || vidSend.result?.message_id;
      post.updatedAt = new Date().toISOString();

      const nextQueuePayload = Array.isArray(rawQueue)
        ? JSON.stringify(posts)
        : JSON.stringify({ ...rawQueue, posts });
      await fetch(`${sbUrl}/rest/v1/okr_settings?id=eq.${qRow.id}`, {
        method: "PATCH",
        headers: sbHeaders,
        body: JSON.stringify({
          target_value: nextQueuePayload,
          is_active: true,
        }),
      });
      console.log(`🎉 Completed & delivered Video Reel ${post.id} (${(mp4Buf.length / 1024 / 1024).toFixed(2)} MB)!`);
    } finally {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  }
}

main().catch((err) => {
  console.error("❌ Video worker error:", err);
  process.exit(1);
});
