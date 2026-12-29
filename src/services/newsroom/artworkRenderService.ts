import fs from "fs";
import path from "path";
import puppeteer from "puppeteer-core";
import chromium from "@sparticuz/chromium";
import { loadMasterStepLogoDataUri } from "./newsroomStore";
import { cleanSingleGraphicLine } from "./editorialAiService";

export interface RenderStepArtworkParams {
  photoDataUri: string;
  thaiDateShort: string;
  headlineLines: string[];
  subheadline: string;
  accentColor?: string;
  photoPosition?: string;
  customLogoDataUri?: string;
}

export interface MonthlyHighlightPhotoCard {
  photoDataUri: string;
  badgeTagThai: string;
  sourceLabel: string; // e.g. "28 ธ.ค. • ความร่วมมือองค์กร"
  subCaptionThai?: string; // e.g. "ลงนาม MOU พัฒนาเศรษฐกิจฐานรากระดับอำเภอ"
}

export interface RenderMonthlyHighlightsParams {
  monthYearEnUpper: string; // e.g. "DECEMBER 2026"
  thaiDateShort: string; // e.g. "31 ธ.ค. 2569"
  items: MonthlyHighlightPhotoCard[]; // 3 to 5 real news photos
  accentColor?: string; // STeP CI "#FFC509"
  customLogoDataUri?: string;
}

function readPublicFileAsDataUri(relPathFromPublic: string, mime: string): string {
  const fullPath = path.join(process.cwd(), "public", relPathFromPublic);
  const b64 = fs.readFileSync(fullPath).toString("base64");
  return `data:${mime};base64,${b64}`;
}

function escapeHtml(text: string): string {
  // Also strip Unicode emojis/pictographs so Linux serverless Chromium (which lacks color emoji fonts) NEVER renders a ▯ tofu box!
  const cleanNoEmoji = String(text || "")
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleanNoEmoji
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function parsePhotoFocalSpec(rawSpec?: string): {
  fx: number;
  fy: number;
  span: number;
} {
  const spec = String(rawSpec || "").trim();
  const focalMatch =
    /^focal:(\d+(?:\.\d+)?),(\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?))?$/i.exec(spec);
  if (focalMatch) {
    return {
      fx: Math.min(0.92, Math.max(0.08, Number(focalMatch[1]) / 100)),
      fy: Math.min(0.9, Math.max(0.08, Number(focalMatch[2]) / 100)),
      span: focalMatch[3]
        ? Math.min(0.9, Math.max(0.12, Number(focalMatch[3]) / 100))
        : 0.4,
    };
  }
  const pctMatch = /(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%/.exec(spec);
  if (pctMatch) {
    const px = Number(pctMatch[1]) / 100;
    const py = Number(pctMatch[2]) / 100;
    return {
      fx: Math.min(0.9, Math.max(0.1, px)),
      fy: Math.min(0.88, Math.max(0.12, py)),
      span: Math.abs(px - 0.5) > 0.15 || py < 0.18 ? 0.35 : 0.5,
    };
  }
  return { fx: 0.5, fy: 0.35, span: 0.5 };
}

export function buildStepArtworkHtml(
  params: RenderStepArtworkParams,
  resolvedLogoUri: string
): string {
  const fontRgUri = readPublicFileAsDataUri(
    "fonts/lineseed/LINESeedSansTH_Rg.ttf",
    "font/ttf"
  );
  const fontBdUri = readPublicFileAsDataUri(
    "fonts/lineseed/LINESeedSansTH_Bd.ttf",
    "font/ttf"
  );
  const fontXBdUri = readPublicFileAsDataUri(
    "fonts/lineseed/LINESeedSansTH_XBd.ttf",
    "font/ttf"
  );

  const accentColor = params.accentColor || "#FFC509";
  const parsedFocal = parsePhotoFocalSpec(params.photoPosition);
  const safeLines = (params.headlineLines || [])
    .map((l) => cleanSingleGraphicLine(l, false))
    .filter(Boolean)
    .slice(0, 3);
  const safeSubheadline = cleanSingleGraphicLine(params.subheadline || "", true);

  const linesHtml = safeLines
    .map((l) => `<span class="line">${escapeHtml(l)}</span>`)
    .join("\n        ");

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <style>
    @font-face {
      font-family: 'LINE Seed Sans TH';
      src: url('${fontRgUri}') format('truetype');
      font-weight: 400;
      font-style: normal;
    }
    @font-face {
      font-family: 'LINE Seed Sans TH';
      src: url('${fontBdUri}') format('truetype');
      font-weight: 700;
      font-style: normal;
    }
    @font-face {
      font-family: 'LINE Seed Sans TH';
      src: url('${fontXBdUri}') format('truetype');
      font-weight: 800;
      font-style: normal;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    html, body {
      width: 1080px;
      height: 1080px;
      overflow: hidden;
      background: #000000;
      font-family: 'LINE Seed Sans TH', sans-serif;
      -webkit-font-smoothing: antialiased;
      text-rendering: geometricPrecision;
    }

    .canvas {
      position: relative;
      width: 1080px;
      height: 1080px;
      overflow: hidden;
      background: #000000;
    }

    /* Layer 1: Real Press Photograph (Smart Focal Hero Framing via JS + CSS cover fallback) */
    .bg-photo {
      position: absolute;
      left: 0;
      top: 0;
      width: 1080px;
      height: 1080px;
      object-fit: cover;
      object-position: 50% 30%;
      z-index: 1;
    }

    /* Layer 2: CMU STeP Signature Left Vertical Gold Bar (#FFC509, 18px) */
    .left-accent-bar {
      position: absolute;
      left: 0;
      top: 0;
      width: 18px;
      height: 1080px;
      background: ${escapeHtml(accentColor)};
      z-index: 2;
    }

    /* Layer 3A: Enhanced Top Header Contrast Shield so white STeP logo & date are razor-sharp even on bright sky/white photos */
    .top-scrim {
      position: absolute;
      left: 0;
      right: 0;
      top: 0;
      height: 205px;
      background: linear-gradient(
        180deg,
        rgba(0, 0, 0, 0.64) 0%,
        rgba(0, 0, 0, 0.34) 48%,
        rgba(0, 0, 0, 0) 100%
      );
      z-index: 3;
      pointer-events: none;
    }

    /* Layer 3B: Bottom Editorial Dark Gradient Scrim (fades both photo & left gold bar into #000000) */
    .bottom-scrim {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 620px;
      background: linear-gradient(
        180deg,
        rgba(0, 0, 0, 0) 0%,
        rgba(0, 0, 0, 0.48) 26%,
        rgba(0, 0, 0, 0.80) 48%,
        rgba(0, 0, 0, 0.95) 68%,
        #000000 88%,
        #000000 100%
      );
      z-index: 3;
      pointer-events: none;
    }

    /* Layer 4: Top Header (Master STeP White Logo + Thai Date) */
    .top-header {
      position: absolute;
      top: 46px;
      left: 58px;
      right: 58px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      z-index: 4;
    }

    .brand-logo {
      width: 196px;
      max-height: 68px;
      height: auto;
      object-fit: contain;
      display: block;
      image-rendering: -webkit-optimize-contrast;
      filter: drop-shadow(0 2px 10px rgba(0, 0, 0, 0.55));
    }

    .post-date {
      color: #FFFFFF;
      font-family: 'LINE Seed Sans TH', sans-serif;
      font-weight: 700;
      font-size: 38px;
      line-height: 1;
      letter-spacing: 0.2px;
      text-shadow: 0 2px 12px rgba(0, 0, 0, 0.60);
    }

    /* Layer 5: Full-Width Balanced Bottom Editorial Grid Box (x: 60..1020 = 960px wide) */
    .headline-block {
      position: absolute;
      left: 60px;
      right: 60px;
      bottom: 56px;
      width: 960px;
      z-index: 4;
      color: #FFFFFF;
    }

    .headline-main {
      font-family: 'LINE Seed Sans TH', sans-serif;
      font-weight: 700;
      font-size: 84px;
      /* 1.38 prevents Thai lower vowels (ุ / ู) from EVER colliding with stacked upper vowels + tone marks (ึ้ / ี้ / ั้) on the next line */
      line-height: 1.38;
      letter-spacing: -0.2px;
      font-feature-settings: "kern" 1, "mark" 1, "mkmk" 1;
      color: #FFFFFF;
      text-shadow: 0 3px 16px rgba(0, 0, 0, 0.45);
    }

    .headline-main .line {
      display: block;
      width: fit-content;
      white-space: nowrap;
    }

    .headline-sub {
      margin-top: 20px;
      font-family: 'LINE Seed Sans TH', sans-serif;
      font-weight: 700;
      font-size: 46px;
      line-height: 1.38;
      letter-spacing: -0.1px;
      font-feature-settings: "kern" 1, "mark" 1, "mkmk" 1;
      color: #FFFFFF;
      opacity: 0.98;
      width: fit-content;
      white-space: nowrap;
    }
  </style>
</head>
<body>
  <div class="canvas">
    <img class="bg-photo" src="${params.photoDataUri}" alt="News Photograph" />
    <div class="left-accent-bar"></div>
    <div class="top-scrim"></div>
    <div class="bottom-scrim"></div>

    <header class="top-header">
      <img class="brand-logo" src="${resolvedLogoUri}" alt="STeP CMU" />
      <div class="post-date">${escapeHtml(params.thaiDateShort)}</div>
    </header>

    <section class="headline-block">
      <h1 class="headline-main" id="mainHeadline">
        ${linesHtml}
      </h1>
      <p class="headline-sub" id="subHeadline">${escapeHtml(safeSubheadline)}</p>
    </section>
  </div>

  <script>
    const FOCAL_SPEC = ${JSON.stringify(parsedFocal)};

    /**
     * Smart Focal Hero Framing:
     * Places the detected primary visual subject (e.g., microchip, eclipse sun, device, face)
     * cleanly into the open Hero Visual Center (x = 540px [50%], y = 390px [36%], safely between
     * the top STeP header and bottom headline) while preserving exact aspect ratio and zero black bars!
     */
    function frameSubjectInHeroWindow() {
      const img = document.querySelector('.bg-photo');
      if (!img || !img.naturalWidth || !img.naturalHeight) return;

      const natW = img.naturalWidth;
      const natH = img.naturalHeight;
      const fx = FOCAL_SPEC.fx;
      const fy = FOCAL_SPEC.fy;
      const span = FOCAL_SPEC.span;

      const targetX = 540; // Dead-center horizontally (50%)
      const targetY = 390; // Sweet-spot center of upper hero window (36.1%)
      const baseScale = Math.max(1080 / natW, 1080 / natH);

      const maxZoom = span <= 0.36 ? 1.62 : span <= 0.55 ? 1.28 : 1.10;
      const reqW = Math.max(targetX / Math.max(0.08, fx), (1080 - targetX) / Math.max(0.08, 1 - fx));
      const reqH = Math.max(targetY / Math.max(0.08, fy), (1080 - targetY) / Math.max(0.08, 1 - fy));
      const reqZoom = Math.max(1.0, reqW / (natW * baseScale), reqH / (natH * baseScale));
      const zoom = Math.min(maxZoom, reqZoom);

      const exactScale = baseScale * zoom;
      const rw = Math.ceil(natW * exactScale);
      const rh = Math.ceil(natH * exactScale);

      const left = Math.min(0, Math.max(1080 - rw, Math.round(targetX - fx * rw)));
      const top = Math.min(0, Math.max(1080 - rh, Math.round(targetY - fy * rh)));

      img.style.objectFit = 'fill';
      img.style.width = rw + 'px';
      img.style.height = rh + 'px';
      img.style.left = left + 'px';
      img.style.top = top + 'px';
    }

    /**
     * Scales headline & subheadline to fill the 960px horizontal Editorial Grid harmoniously
     * with crisp, bold magazine-cover proportions.
     */
    function fitToEditorialGrid() {
      const gridMaxWidth = 956;
      const gridTargetMinWidth = 750;
      const maxTotalBlockHeight = 425;

      const blockEl = document.querySelector('.headline-block');
      const mainEl = document.getElementById('mainHeadline');
      const subEl = document.getElementById('subHeadline');
      const lines = Array.from(mainEl.querySelectorAll('.line'));

      const maxLineWidth = () =>
        lines.reduce((m, l) => Math.max(m, l.getBoundingClientRect().width), 0);

      // Step 1: Scale UP up to 90px if headline lines are short so they command strong visual presence
      let mainSize = 82;
      mainEl.style.fontSize = mainSize + 'px';
      while (
        mainSize < 90 &&
        maxLineWidth() < gridTargetMinWidth &&
        blockEl.getBoundingClientRect().height < maxTotalBlockHeight - 20
      ) {
        mainSize += 1;
        mainEl.style.fontSize = mainSize + 'px';
        if (
          maxLineWidth() > gridMaxWidth ||
          blockEl.getBoundingClientRect().height > maxTotalBlockHeight
        ) {
          mainSize -= 1;
          mainEl.style.fontSize = mainSize + 'px';
          break;
        }
      }

      // Step 2: Scale DOWN if any line overflows 956px or total height exceeds 425px
      while (
        mainSize > 48 &&
        (maxLineWidth() > gridMaxWidth ||
          blockEl.getBoundingClientRect().height > maxTotalBlockHeight)
      ) {
        mainSize -= 1;
        mainEl.style.fontSize = mainSize + 'px';
      }

      // Step 3: Scale subheadline harmoniously (~54% of mainSize, clamped 36..50px, never exceeding 956px)
      let subSize = Math.min(50, Math.max(36, Math.round(mainSize * 0.54)));
      subEl.style.fontSize = subSize + 'px';
      while (subSize < 48 && subEl.getBoundingClientRect().width < 720) {
        subSize += 1;
        subEl.style.fontSize = subSize + 'px';
        if (subEl.getBoundingClientRect().width > gridMaxWidth) {
          subSize -= 1;
          subEl.style.fontSize = subSize + 'px';
          break;
        }
      }
      while (subSize > 28 && subEl.getBoundingClientRect().width > gridMaxWidth) {
        subSize -= 1;
        subEl.style.fontSize = subSize + 'px';
      }
    }

    async function initArtworkLayout() {
      const img = document.querySelector('.bg-photo');
      if (img && !img.complete) {
        await new Promise((resolve) => {
          img.onload = resolve;
          img.onerror = resolve;
        });
      }
      frameSubjectInHeroWindow();
      await document.fonts.ready;
      fitToEditorialGrid();
      window.__stepArtworkReady = true;
    }
    initArtworkLayout();
  </script>
</body>
</html>`;
}

async function resolveBrowserLaunchOptions() {
  const localCandidates = [
    process.env.CHROME_EXECUTABLE_PATH || "",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);

  for (const candidate of localCandidates) {
    if (fs.existsSync(candidate)) {
      return {
        executablePath: candidate,
        args: [
          "--no-sandbox",
          "--disable-setuid-sandbox",
          "--font-render-hinting=none",
        ],
        headless: true as const,
      };
    }
  }

  const executablePath = await chromium.executablePath();
  return {
    executablePath,
    args: [...chromium.args, "--font-render-hinting=none"],
    headless: true as const,
  };
}

/**
 * Renders @2x Ultra-HD Retina (2160x2160 px) sRGB JPEG buffer using the uploaded master STeP LOGO.png
 * so every letter of the STeP logo and LINE Seed Sans TH typography is razor-sharp on FB, IG, and Telegram.
 */
export async function renderStepArtworkJpegBuffer(
  params: RenderStepArtworkParams
): Promise<Buffer> {
  const cloudMasterLogo =
    params.customLogoDataUri ||
    (await loadMasterStepLogoDataUri()) ||
    readPublicFileAsDataUri("step_artwork_logo_white.png", "image/png");

  const html = buildStepArtworkHtml(params, cloudMasterLogo);
  const launchOpts = await resolveBrowserLaunchOptions();
  const browser = await puppeteer.launch(launchOpts);

  try {
    const page = await browser.newPage();
    // @2x Retina Super-Sampling (2160 x 2160 actual output pixels!)
    await page.setViewport({ width: 1080, height: 1080, deviceScaleFactor: 2 });
    await page.setContent(html, { waitUntil: "load" });
    await page
      .waitForFunction(() => (window as any).__stepArtworkReady === true, {
        timeout: 5000,
      })
      .catch(() => {});
    await new Promise((r) => setTimeout(r, 120));

    const uint8 = await page.screenshot({
      type: "jpeg",
      quality: 93,
    });
    return Buffer.from(uint8);
  } finally {
    await browser.close().catch(() => {});
  }
}

export function buildMonthlyHighlightsArtworkHtml(
  params: RenderMonthlyHighlightsParams,
  resolvedLogoUri: string
): string {
  const fontRgUri = readPublicFileAsDataUri(
    "fonts/lineseed/LINESeedSansTH_Rg.ttf",
    "font/ttf"
  );
  const fontBdUri = readPublicFileAsDataUri(
    "fonts/lineseed/LINESeedSansTH_Bd.ttf",
    "font/ttf"
  );
  const fontXBdUri = readPublicFileAsDataUri(
    "fonts/lineseed/LINESeedSansTH_XBd.ttf",
    "font/ttf"
  );
  const fontHeUri = readPublicFileAsDataUri(
    "fonts/lineseed/LINESeedSansTH_He.ttf",
    "font/ttf"
  );
  const fontBrushUri = readPublicFileAsDataUri(
    "fonts/lineseed/PatrickHand-Regular.ttf",
    "font/ttf"
  );

  const ciYellow = params.accentColor || "#FFC509";
  const items = (params.items || []).slice(0, 5);
  const count = items.length;

  function splitBadgeIntoTwoDisplayLines(raw: string): [string, string] {
    const cleaned = String(raw || "")
      .replace(/^#\d+\s*/, "")
      .trim();
    if (cleaned.includes("|")) {
      const parts = cleaned
        .split("|")
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.length >= 2) return [parts[0], parts[1]];
    }
    if (cleaned.includes(" ")) {
      const words = cleaned.split(/\s+/).filter(Boolean);
      if (words.length >= 2) {
        const mid = Math.ceil(words.length / 2);
        return [words.slice(0, mid).join(" "), words.slice(mid).join(" ")];
      }
    }
    if (cleaned.length >= 9) {
      const breakHints = [
        "กับ",
        "สู่",
        "เพื่อ",
        "ที่",
        "ยุค",
        "ระดับ",
        "ภาค",
        "ด้าน",
        "นวัตกรรม",
        "พลังงาน",
        "อาหาร",
        "ไซเบอร์",
        "ต่างประเทศ",
        "ชุมชน",
      ];
      for (const kw of breakHints) {
        const idx = cleaned.indexOf(kw);
        if (idx >= 3 && idx <= cleaned.length - 3) {
          return [cleaned.slice(0, idx), cleaned.slice(idx)];
        }
      }
      const half = Math.ceil(cleaned.length / 2);
      return [cleaned.slice(0, half), cleaned.slice(half)];
    }
    return [cleaned, ""];
  }

  // Editorial Polaroid Pinboard Layout (1080 x 1350 4:5 Portrait Magazine Canvas)
  // Matches "THE MODERN MUSE" Polaroid Pinboard aesthetic:
  // - Warm off-white magazine paper (#F6F4EE)
  // - Vintage cream Polaroid cards with colored matte pushpin dots (#E0312D, #FFC509, #1E96E0)
  // - Bold 2-line Royal Marker Blue (#1258A0) titles starting on the Polaroid bottom chin (0% photo obstruction!)
  // - Underlined date/category tag + 1-2 line crisp editorial subtitle below each Polaroid
  type PolaroidSlot = {
    posCss: string;
    cardWidth: number;
    photoHeight: number;
    tiltDeg: number;
    zIndex: number;
    pinColor: string;
    pinLeftPct: number;
  };

  const fiveSlots: PolaroidSlot[] = [
    {
      // Top-Left Polaroid — enlarged to fill upper-left stage harmoniously
      posCss: "left: 100px; top: 306px;",
      cardWidth: 428,
      photoHeight: 310,
      tiltDeg: 3.4,
      zIndex: 12,
      pinColor: "#E0312D",
      pinLeftPct: 50,
    },
    {
      // Top-Right Polaroid — enlarged & gently overlapping #1
      posCss: "right: 96px; top: 326px;",
      cardWidth: 432,
      photoHeight: 314,
      tiltDeg: -4.2,
      zIndex: 14,
      pinColor: ciYellow,
      pinLeftPct: 46,
    },
    {
      // Bottom-Left Polaroid — enlarged to fill lower-left stage
      posCss: "left: 28px; top: 820px;",
      cardWidth: 346,
      photoHeight: 264,
      tiltDeg: -3.2,
      zIndex: 13,
      pinColor: ciYellow,
      pinLeftPct: 48,
    },
    {
      // Bottom-Center Polaroid — anchors bottom center cleanly (~46px bottom margin)
      posCss: "left: 366px; top: 866px;",
      cardWidth: 348,
      photoHeight: 266,
      tiltDeg: 3.5,
      zIndex: 16,
      pinColor: "#1E96E0",
      pinLeftPct: 52,
    },
    {
      // Bottom-Right Polaroid — enlarged to fill lower-right stage
      posCss: "right: 26px; top: 810px;",
      cardWidth: 346,
      photoHeight: 264,
      tiltDeg: -4.6,
      zIndex: 14,
      pinColor: "#E0312D",
      pinLeftPct: 48,
    },
  ];

  const fourSlots: PolaroidSlot[] = [
    {
      posCss: "left: 72px; top: 298px;",
      cardWidth: 436,
      photoHeight: 316,
      tiltDeg: 3.2,
      zIndex: 12,
      pinColor: "#E0312D",
      pinLeftPct: 50,
    },
    {
      posCss: "right: 68px; top: 322px;",
      cardWidth: 436,
      photoHeight: 316,
      tiltDeg: -4.0,
      zIndex: 14,
      pinColor: ciYellow,
      pinLeftPct: 46,
    },
    {
      posCss: "left: 72px; top: 826px;",
      cardWidth: 436,
      photoHeight: 316,
      tiltDeg: -3.2,
      zIndex: 13,
      pinColor: ciYellow,
      pinLeftPct: 48,
    },
    {
      posCss: "right: 68px; top: 846px;",
      cardWidth: 436,
      photoHeight: 316,
      tiltDeg: 3.4,
      zIndex: 15,
      pinColor: "#1E96E0",
      pinLeftPct: 52,
    },
  ];

  const threeSlots: PolaroidSlot[] = [
    {
      posCss: "left: 306px; top: 294px;",
      cardWidth: 468,
      photoHeight: 326,
      tiltDeg: 2.6,
      zIndex: 14,
      pinColor: "#E0312D",
      pinLeftPct: 50,
    },
    {
      posCss: "left: 70px; top: 824px;",
      cardWidth: 438,
      photoHeight: 316,
      tiltDeg: -3.4,
      zIndex: 13,
      pinColor: ciYellow,
      pinLeftPct: 48,
    },
    {
      posCss: "right: 68px; top: 840px;",
      cardWidth: 438,
      photoHeight: 316,
      tiltDeg: 3.6,
      zIndex: 15,
      pinColor: "#1E96E0",
      pinLeftPct: 52,
    },
  ];

  const activeSlots =
    count >= 5 ? fiveSlots : count === 4 ? fourSlots : threeSlots;

  const polaroidsHtml = items
    .map((item, idx) => {
      const slot = activeSlots[idx] || fiveSlots[idx % fiveSlots.length];
      const [line1, line2] = splitBadgeIntoTwoDisplayLines(item.badgeTagThai);
      const subText = (item.subCaptionThai || "").trim();

      return `
      <article class="polaroid-unit" data-maxw="${
        slot.cardWidth + 18
      }" style="${slot.posCss} width: ${slot.cardWidth}px; z-index: ${
        slot.zIndex
      }; transform: rotate(${slot.tiltDeg}deg);">
        <!-- Matte Round Pushpin Dot Sticker -->
        <div class="pushpin-dot" style="left: ${
          slot.pinLeftPct
        }%; background: ${escapeHtml(slot.pinColor)};"></div>

        <!-- Vintage Textured Polaroid Card -->
        <div class="polaroid-paper">
          <div class="polaroid-window" style="height: ${slot.photoHeight}px;">
            <img src="${item.photoDataUri}" alt="STeP Highlight ${idx + 1}" />
          </div>
          <div class="polaroid-chin"></div>
        </div>

        <!-- Typography anchored on the Polaroid bottom chin & flowing below (0% photo overlap, no date/month clutter!) -->
        <div class="polaroid-caption-block">
          <div class="pol-title-wrap">
            <div class="pol-title-stroke" aria-hidden="true">
              <span class="pol-tline pol-t1">${escapeHtml(line1)}</span>
              ${
                line2
                  ? `<span class="pol-tline pol-t2">${escapeHtml(line2)}</span>`
                  : ""
              }
            </div>
            <div class="pol-title-fill">
              <span class="pol-tline pol-t1">${escapeHtml(line1)}</span>
              ${
                line2
                  ? `<span class="pol-tline pol-t2">${escapeHtml(line2)}</span>`
                  : ""
              }
            </div>
          </div>
          ${
            subText
              ? `<div class="pol-sub-desc">${escapeHtml(subText)}</div>`
              : ""
          }
        </div>
      </article>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <style>
    @font-face {
      font-family: 'LINE Seed Sans TH';
      src: url('${fontRgUri}') format('truetype');
      font-weight: 400;
    }
    @font-face {
      font-family: 'LINE Seed Sans TH';
      src: url('${fontBdUri}') format('truetype');
      font-weight: 700;
    }
    @font-face {
      font-family: 'LINE Seed Sans TH';
      src: url('${fontXBdUri}') format('truetype');
      font-weight: 800;
    }
    @font-face {
      font-family: 'LINE Seed Sans TH';
      src: url('${fontHeUri}') format('truetype');
      font-weight: 900;
    }
    @font-face {
      font-family: 'PatrickHand';
      src: url('${fontBrushUri}') format('truetype');
      font-weight: 400;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    html, body {
      width: 1080px;
      height: 1350px;
      overflow: hidden;
      background: #F6F4EE;
      font-family: 'LINE Seed Sans TH', sans-serif;
      -webkit-font-smoothing: antialiased;
      text-rendering: geometricPrecision;
    }

    .canvas {
      position: relative;
      width: 1080px;
      height: 1350px;
      overflow: hidden;
      background:
        radial-gradient(circle at 50% 35%, #FAF8F3 0%, #F4F1E8 68%, #EFECE2 100%);
    }

    /* Top-Left Black STeP Logo + Enlarged Custom Iconic MONTHLY Highlights Logo Lockup */
    .brand-logo-black {
      position: absolute;
      top: 36px;
      left: 44px;
      width: 170px;
      max-height: 60px;
      height: auto;
      object-fit: contain;
      display: block;
      filter: brightness(0);
      z-index: 35;
    }

    .top-edition-tag {
      position: absolute;
      top: 48px;
      right: 46px;
      font-size: 14px;
      font-weight: 800;
      letter-spacing: 2px;
      color: #57534E;
      text-transform: uppercase;
      z-index: 35;
    }

    /* Custom Graphic Brand Logo Lockup for MONTHLY Highlights (scaled up to command top stage) */
    .logo-emblem-stage {
      position: absolute;
      top: 56px;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      flex-direction: column;
      align-items: center;
      z-index: 32;
      width: 940px;
    }

    .logo-top-row {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 12px;
      z-index: 3;
      margin-bottom: -8px;
    }

    .logo-monthly-stamp {
      background: ${escapeHtml(ciYellow)};
      color: #141414;
      font-family: 'LINE Seed Sans TH', sans-serif;
      font-weight: 900;
      font-size: 54px;
      line-height: 1.05;
      letter-spacing: 6.5px;
      padding: 7px 34px 5px 40px;
      border-radius: 18px;
      border: 4px solid #141414;
      box-shadow: 6px 6px 0px #141414;
      transform: rotate(-1.8deg);
      text-transform: uppercase;
    }

    .logo-highlights-wrap {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      z-index: 2;
    }

    .logo-highlights-word {
      font-family: 'PatrickHand', cursive, sans-serif;
      font-weight: 400;
      font-size: 154px;
      line-height: 1.0;
      letter-spacing: 2px;
      color: #1F1E1C;
      white-space: nowrap;
      /* Warm cream edge halo + STeP CI Yellow accent shadow */
      paint-order: stroke fill;
      -webkit-text-stroke: 7px #FAF8F3;
      filter:
        drop-shadow(5px 6px 0px ${escapeHtml(ciYellow)});
    }

    .logo-spark-left {
      position: absolute;
      left: -46px;
      top: 14px;
      width: 36px;
      height: 36px;
    }

    .logo-spark-right {
      position: absolute;
      right: -46px;
      bottom: 18px;
      width: 38px;
      height: 38px;
    }

    /* Polaroid Card Unit */
    .polaroid-unit {
      position: absolute;
      display: flex;
      flex-direction: column;
      align-items: center;
    }

    .pushpin-dot {
      position: absolute;
      top: -17px;
      transform: translateX(-50%);
      width: 36px;
      height: 36px;
      border-radius: 50%;
      z-index: 25;
      box-shadow:
        0 4px 8px rgba(28, 25, 23, 0.18),
        inset 0 2px 4px rgba(255, 255, 255, 0.35);
    }

    .polaroid-paper {
      width: 100%;
      padding: 15px 15px 0 15px;
      background: linear-gradient(
        165deg,
        #FCFBF8 0%,
        #F3F0E6 65%,
        #E8E3D5 100%
      );
      border: 1px solid rgba(120, 113, 100, 0.32);
      border-radius: 3px;
      box-shadow:
        0 16px 32px rgba(28, 25, 23, 0.13),
        0 3px 8px rgba(28, 25, 23, 0.07);
    }

    .polaroid-window {
      width: 100%;
      overflow: hidden;
      background: #E7E5E4;
      position: relative;
      box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.10);
    }

    .polaroid-window img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: 50% 24%;
      display: block;
    }

    /* Classic wide Polaroid bottom chin — gives natural resting space for the 1st title line! */
    .polaroid-chin {
      width: 100%;
      height: 66px;
    }

    /* Caption starts inside the blank Polaroid chin (-48px) so 0% of the photograph is covered! */
    .polaroid-caption-block {
      margin-top: -48px;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      z-index: 22;
      width: 112%;
    }

    .pol-title-wrap {
      position: relative;
      display: inline-flex;
      flex-direction: column;
      align-items: center;
    }

    .pol-title-stroke,
    .pol-title-fill {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 1px;
    }

    .pol-title-stroke {
      position: absolute;
      inset: 0;
      z-index: 1;
    }

    .pol-title-stroke .pol-tline {
      color: #F6F4EE;
      paint-order: stroke fill;
      -webkit-text-stroke: 8px #F6F4EE;
      stroke-linejoin: round;
    }

    .pol-title-fill {
      position: relative;
      z-index: 2;
      color: #1258A0;
    }

    .pol-tline {
      display: block;
      font-family: 'LINE Seed Sans TH', sans-serif;
      font-weight: 900;
      font-size: 36px;
      line-height: 1.28;
      letter-spacing: 0.2px;
      white-space: nowrap;
      font-feature-settings: "kern" 1, "mark" 1, "mkmk" 1;
    }

    .pol-sub-desc {
      margin-top: 6px;
      font-size: 15.5px;
      font-weight: 700;
      color: #292524;
      line-height: 1.35;
      max-width: 308px;
      overflow: visible;
      word-break: normal;
      overflow-wrap: break-word;
      text-wrap: balance;
    }
  </style>
</head>
<body>
  <div class="canvas">
    <!-- Top-Left Official STeP Logo in Solid Black -->
    <img class="brand-logo-black" src="${resolvedLogoUri}" alt="STeP CMU" />
    <div class="top-edition-tag">CMU STeP • OFFICIAL RECAP</div>

    <!-- Large Custom Iconic Brand Logo Lockup for MONTHLY Highlights (clean, no top date bar) -->
    <header class="logo-emblem-stage">
      <div class="logo-top-row">
        <div class="logo-monthly-stamp">MONTHLY</div>
      </div>
      <div class="logo-highlights-wrap">
        <svg class="logo-spark-left" viewBox="0 0 24 24" fill="${escapeHtml(ciYellow)}" stroke="#141414" stroke-width="1.5"><path d="M12 1L14.8 9.2L23 12L14.8 14.8L12 23L9.2 14.8L1 12L9.2 9.2Z"/></svg>
        <div class="logo-highlights-word">Highlights</div>
        <svg class="logo-spark-right" viewBox="0 0 24 24" fill="${escapeHtml(ciYellow)}" stroke="#141414" stroke-width="1.5"><path d="M12 1L14.8 9.2L23 12L14.8 14.8L12 23L9.2 14.8L1 12L9.2 9.2Z"/></svg>
      </div>
    </header>

    <!-- 3 to 5 Vintage Polaroid Cards Pinned to Editorial Board (Full Balanced Canvas Fit) -->
    ${polaroidsHtml}
  </div>

  <script>
    function fitPolaroidTitles() {
      const units = Array.from(document.querySelectorAll('.polaroid-unit'));
      for (const u of units) {
        const maxW = Number(u.getAttribute('data-maxw') || 360);
        const wrap = u.querySelector('.pol-title-wrap');
        const lines = Array.from(u.querySelectorAll('.pol-tline'));
        let sz = 36;
        lines.forEach((l) => (l.style.fontSize = sz + 'px'));
        while (sz > 24 && wrap.getBoundingClientRect().width > maxW) {
          sz -= 1;
          lines.forEach((l) => (l.style.fontSize = sz + 'px'));
        }
        const subEl = u.querySelector('.pol-sub-desc');
        if (subEl) {
          let subSz = 15.5;
          subEl.style.fontSize = subSz + 'px';
          while (subSz > 12 && subEl.getBoundingClientRect().height > 46) {
            subSz -= 0.5;
            subEl.style.fontSize = subSz + 'px';
          }
        }
      }
    }
    document.fonts.ready.then(fitPolaroidTitles);
  </script>
</body>
</html>`;
}

export async function renderMonthlyHighlightsArtworkJpegBuffer(
  params: RenderMonthlyHighlightsParams
): Promise<Buffer> {
  const cloudMasterLogo =
    params.customLogoDataUri ||
    (await loadMasterStepLogoDataUri()) ||
    readPublicFileAsDataUri("step_artwork_logo_white.png", "image/png");

  const html = buildMonthlyHighlightsArtworkHtml(params, cloudMasterLogo);
  const launchOpts = await resolveBrowserLaunchOptions();
  const browser = await puppeteer.launch(launchOpts);

  try {
    const page = await browser.newPage();
    // 4:5 Portrait Magazine Canvas @2x Retina (2160 x 2700 px — optimal for both FB & IG!)
    await page.setViewport({ width: 1080, height: 1350, deviceScaleFactor: 2 });
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    await new Promise((r) => setTimeout(r, 200));

    const uint8 = await page.screenshot({
      type: "jpeg",
      quality: 94,
    });
    return Buffer.from(uint8);
  } finally {
    await browser.close().catch(() => {});
  }
}
