import fs from "fs";
import path from "path";
import puppeteer from "puppeteer-core";
import chromium from "@sparticuz/chromium";
import { loadMasterStepLogoDataUri } from "./newsroomStore";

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
  sourceLabel: string;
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
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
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
  const photoPosition = params.photoPosition || "50% 20%";
  const safeLines = (params.headlineLines || [])
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 3);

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

    /* Layer 1: Real Press Photograph */
    .bg-photo {
      position: absolute;
      inset: 0;
      width: 1080px;
      height: 1080px;
      object-fit: cover;
      object-position: ${escapeHtml(photoPosition)};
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
      <p class="headline-sub" id="subHeadline">${escapeHtml(params.subheadline)}</p>
    </section>
  </div>

  <script>
    /**
     * Scales headline & subheadline to fill the 960px horizontal Editorial Grid harmoniously
     * (target ~84%-95% width, max total block height 430px) so short lines don't huddle in the bottom-left corner
     * and long lines never overflow the right edge.
     */
    function fitToEditorialGrid() {
      const gridMaxWidth = 956;
      const gridTargetMinWidth = 815;
      const maxTotalBlockHeight = 435;

      const blockEl = document.querySelector('.headline-block');
      const mainEl = document.getElementById('mainHeadline');
      const subEl = document.getElementById('subHeadline');
      const lines = Array.from(mainEl.querySelectorAll('.line'));

      const maxLineWidth = () =>
        lines.reduce((m, l) => Math.max(m, l.getBoundingClientRect().width), 0);

      // Step 1: Scale UP up to 96px if headline lines are short so they span the grid box nicely
      let mainSize = 84;
      mainEl.style.fontSize = mainSize + 'px';
      while (
        mainSize < 96 &&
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

      // Step 2: Scale DOWN if any line overflows 956px or total height exceeds 435px
      while (
        mainSize > 48 &&
        (maxLineWidth() > gridMaxWidth ||
          blockEl.getBoundingClientRect().height > maxTotalBlockHeight)
      ) {
        mainSize -= 1;
        mainEl.style.fontSize = mainSize + 'px';
      }

      // Step 3: Scale subheadline harmoniously (~56% of mainSize, clamped 36..52px, never exceeding 956px)
      let subSize = Math.min(52, Math.max(38, Math.round(mainSize * 0.56)));
      subEl.style.fontSize = subSize + 'px';
      while (subSize < 52 && subEl.getBoundingClientRect().width < 760) {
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
    document.fonts.ready.then(fitToEditorialGrid);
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
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    await new Promise((r) => setTimeout(r, 180));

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

  const ciYellow = params.accentColor || "#FFC509";
  const items = (params.items || []).slice(0, 5);
  const count = items.length;

  /**
   * Splits a short Thai highlight phrase cleanly into 2 big, punchy display lines
   * (matching Reference 2: "หิว / ไม่ต้องรอ", "OLAH / RAGA")
   */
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
    // Natural Thai compound split near midpoint if no space/pipe was provided
    if (cleaned.length >= 10) {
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
        if (idx >= 4 && idx <= cleaned.length - 4) {
          return [cleaned.slice(0, idx), cleaned.slice(idx)];
        }
      }
      const half = Math.ceil(cleaned.length / 2);
      return [cleaned.slice(0, half), cleaned.slice(half)];
    }
    return [cleaned, ""];
  }

  // Larger, gently overlapping collage layout (Point 1) + Frameless 2-line big floating display text (Point 2)
  // Top-left (x:46..234, y:38..102) stays clean for the Black STeP Logo.
  type CardSlotStyle = {
    boxCss: string;
    tiltDeg: number;
    zIndex: number;
    textColor: string;
    accentLineColor: string;
    captionPosCss: string;
    captionAlign: "left" | "right" | "center";
  };

  const fiveSlots: CardSlotStyle[] = [
    {
      // 1: Large Upper-Left
      boxCss: "left: 20px; top: 112px; width: 368px; height: 262px;",
      tiltDeg: -4.4,
      zIndex: 12,
      textColor: "#163B88",
      accentLineColor: "#1D4ED8",
      captionPosCss: "left: 10px; bottom: -36px; transform: rotate(-1.5deg);",
      captionAlign: "left",
    },
    {
      // 2: Large Top-Center
      boxCss: "left: 348px; top: 20px; width: 384px; height: 268px;",
      tiltDeg: 1.8,
      zIndex: 15,
      textColor: "#0F5E3E",
      accentLineColor: "#0D7A4E",
      captionPosCss:
        "left: 50%; bottom: -38px; transform: translateX(-50%) rotate(-1.2deg);",
      captionAlign: "center",
    },
    {
      // 3: Large Upper-Right
      boxCss: "right: 18px; top: 86px; width: 368px; height: 262px;",
      tiltDeg: 4.2,
      zIndex: 13,
      textColor: "#4A259D",
      accentLineColor: "#5B21B6",
      captionPosCss: "right: 10px; bottom: -36px; transform: rotate(1.5deg);",
      captionAlign: "right",
    },
    {
      // 4: Extra-Large Bottom-Left (raised slightly so larger 48px 2-line title has clean bottom margin)
      boxCss: "left: 20px; bottom: 66px; width: 526px; height: 310px;",
      tiltDeg: -2.8,
      zIndex: 13,
      textColor: "#1E293B",
      accentLineColor: "#B45309",
      captionPosCss: "left: 16px; bottom: -30px; transform: rotate(-1.2deg);",
      captionAlign: "left",
    },
    {
      // 5: Extra-Large Bottom-Right
      boxCss: "right: 18px; bottom: 62px; width: 526px; height: 310px;",
      tiltDeg: 2.5,
      zIndex: 14,
      textColor: "#18181B",
      accentLineColor: "#1E3A8A",
      captionPosCss: "right: 16px; bottom: -30px; transform: rotate(1.2deg);",
      captionAlign: "right",
    },
  ];

  const fourSlots: CardSlotStyle[] = [
    {
      boxCss: "left: 26px; top: 110px; width: 516px; height: 272px;",
      tiltDeg: -3.2,
      zIndex: 13,
      textColor: "#163B88",
      accentLineColor: "#1D4ED8",
      captionPosCss: "left: 16px; bottom: -34px; transform: rotate(-1.5deg);",
      captionAlign: "left",
    },
    {
      boxCss: "right: 24px; top: 50px; width: 524px; height: 286px;",
      tiltDeg: 3.2,
      zIndex: 14,
      textColor: "#0F5E3E",
      accentLineColor: "#0D7A4E",
      captionPosCss: "right: 16px; bottom: -34px; transform: rotate(1.5deg);",
      captionAlign: "right",
    },
    {
      boxCss: "left: 22px; bottom: 64px; width: 526px; height: 312px;",
      tiltDeg: -2.6,
      zIndex: 13,
      textColor: "#1E293B",
      accentLineColor: "#B45309",
      captionPosCss: "left: 16px; bottom: -30px; transform: rotate(-1.2deg);",
      captionAlign: "left",
    },
    {
      boxCss: "right: 20px; bottom: 60px; width: 526px; height: 312px;",
      tiltDeg: 2.6,
      zIndex: 14,
      textColor: "#4A259D",
      accentLineColor: "#5B21B6",
      captionPosCss: "right: 16px; bottom: -30px; transform: rotate(1.2deg);",
      captionAlign: "right",
    },
  ];

  const threeSlots: CardSlotStyle[] = [
    {
      boxCss: "right: 36px; top: 44px; width: 620px; height: 304px;",
      tiltDeg: 2.2,
      zIndex: 14,
      textColor: "#163B88",
      accentLineColor: "#1D4ED8",
      captionPosCss: "right: 20px; bottom: -32px; transform: rotate(1.2deg);",
      captionAlign: "right",
    },
    {
      boxCss: "left: 22px; bottom: 64px; width: 526px; height: 314px;",
      tiltDeg: -2.8,
      zIndex: 13,
      textColor: "#0F5E3E",
      accentLineColor: "#0D7A4E",
      captionPosCss: "left: 16px; bottom: -30px; transform: rotate(-1.2deg);",
      captionAlign: "left",
    },
    {
      boxCss: "right: 20px; bottom: 60px; width: 526px; height: 314px;",
      tiltDeg: 2.6,
      zIndex: 14,
      textColor: "#1E293B",
      accentLineColor: "#B45309",
      captionPosCss: "right: 16px; bottom: -30px; transform: rotate(1.2deg);",
      captionAlign: "right",
    },
  ];

  const activeSlots =
    count >= 5 ? fiveSlots : count === 4 ? fourSlots : threeSlots;

  const cardsHtml = items
    .map((item, idx) => {
      const slot = activeSlots[idx] || fiveSlots[idx % fiveSlots.length];
      const [line1, line2] = splitBadgeIntoTwoDisplayLines(item.badgeTagThai);
      const maxWidthPx = count >= 5 && idx < 3 ? 358 : 492;
      return `
      <div class="photo-cutout" style="${slot.boxCss} z-index: ${slot.zIndex}; transform: rotate(${slot.tiltDeg}deg);">
        <div class="photo-frame">
          <img src="${item.photoDataUri}" alt="STeP Highlight ${idx + 1}" />
        </div>
        <div class="floating-wordart" data-maxw="${maxWidthPx}" style="${slot.captionPosCss} text-align: ${slot.captionAlign};">
          <!-- Back unified white die-cut sticker contour layer (never overlaps front colored glyphs!) -->
          <div class="wa-layer wa-stroke-back" aria-hidden="true">
            <span class="wa-line1">${escapeHtml(line1)}</span>
            ${line2 ? `<span class="wa-line2">${escapeHtml(line2)}</span>` : ""}
          </div>
          <!-- Front crisp colored fill layer (100% untouched vowels & tone marks!) -->
          <div class="wa-layer wa-fill-front" style="color: ${slot.textColor};">
            <span class="wa-line1">${escapeHtml(line1)}</span>
            ${
              line2
                ? `<span class="wa-line2" style="color: ${slot.accentLineColor};">${escapeHtml(
                    line2
                  )}</span>`
                : ""
            }
          </div>
        </div>
      </div>`;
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

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    html, body {
      width: 1080px;
      height: 1080px;
      overflow: hidden;
      background: #FFFFFF;
      font-family: 'LINE Seed Sans TH', sans-serif;
      -webkit-font-smoothing: antialiased;
      text-rendering: geometricPrecision;
    }

    .canvas {
      position: relative;
      width: 1080px;
      height: 1080px;
      overflow: hidden;
      background: radial-gradient(circle at 50% 50%, #FFFFFF 60%, #F8FAFC 100%);
    }

    /* Top-Left Black STeP Master Logo */
    .brand-logo-black {
      position: absolute;
      top: 38px;
      left: 44px;
      width: 184px;
      max-height: 64px;
      height: auto;
      object-fit: contain;
      display: block;
      filter: brightness(0);
      z-index: 35;
    }

    .sparkle {
      position: absolute;
      user-select: none;
      pointer-events: none;
      z-index: 22;
    }

    /* Large, gently overlapping Polaroid/Magazine photo cutouts */
    .photo-cutout {
      position: absolute;
    }

    .photo-frame {
      position: relative;
      width: 100%;
      height: 100%;
      background: #FFFFFF;
      padding: 8px;
      border-radius: 26px;
      box-shadow:
        0 20px 44px rgba(15, 23, 42, 0.15),
        0 4px 12px rgba(15, 23, 42, 0.08);
      border: 1px solid rgba(15, 23, 42, 0.06);
      overflow: hidden;
    }

    .photo-frame img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: 50% 24%;
      border-radius: 19px;
      display: block;
    }

    /* Point 2: Large, non-overlapping 2-line floating die-cut display words (Ref 2 style: NO box frame!) */
    .floating-wordart {
      position: absolute;
      z-index: 28;
      pointer-events: none;
      filter:
        drop-shadow(0 6px 14px rgba(15, 23, 42, 0.24))
        drop-shadow(0 1px 3px rgba(15, 23, 42, 0.16));
    }

    .wa-layer {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .wa-stroke-back {
      position: absolute;
      inset: 0;
      z-index: 1;
      color: #FFFFFF;
    }

    .wa-stroke-back .wa-line1,
    .wa-stroke-back .wa-line2 {
      color: #FFFFFF;
      paint-order: stroke fill;
      -webkit-text-stroke: 15px #FFFFFF;
      stroke-linejoin: round;
    }

    .wa-fill-front {
      position: relative;
      z-index: 2;
    }

    .wa-line1,
    .wa-line2 {
      display: block;
      font-family: 'LINE Seed Sans TH', sans-serif;
      font-weight: 900;
      font-size: 48px;
      /* 1.34 + 4px flex gap guarantees Thai lower vowels (ุ / ู) NEVER collide with upper vowels + tone marks (ั้ / ี้ / ื้)! */
      line-height: 1.34;
      letter-spacing: -0.2px;
      white-space: nowrap;
      font-feature-settings: "kern" 1, "mark" 1, "mkmk" 1;
    }

    .wa-line2 {
      font-size: 45px;
    }

    /* Point 3: Soft, Airy, Relaxed Editorial Centerpiece (no rigid bricks, no stretched text, no hard borders) */
    .center-stage {
      position: absolute;
      left: 50%;
      top: 51.5%;
      transform: translate(-50%, -50%);
      z-index: 26;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      padding: 14px 36px;
      border-radius: 48px;
      background: radial-gradient(
        ellipse at center,
        rgba(255, 255, 255, 0.96) 52%,
        rgba(255, 255, 255, 0.78) 78%,
        rgba(255, 255, 255, 0) 100%
      );
    }

    .mh-title-monthly {
      font-family: 'LINE Seed Sans TH', sans-serif;
      font-weight: 800;
      font-size: 76px;
      line-height: 0.96;
      letter-spacing: 1.5px;
      color: #F5B400;
      paint-order: stroke fill;
      -webkit-text-stroke: 8px #FFFFFF;
      filter: drop-shadow(0 4px 14px rgba(245, 180, 0, 0.16));
    }

    .mh-title-highlights {
      margin-top: 2px;
      font-family: 'LINE Seed Sans TH', sans-serif;
      font-weight: 800;
      font-size: 74px;
      line-height: 0.98;
      letter-spacing: 0.5px;
      color: #1E293B;
      paint-order: stroke fill;
      -webkit-text-stroke: 8px #FFFFFF;
    }

    .mh-dot-accent {
      color: ${escapeHtml(ciYellow)};
    }

    .mh-soft-month-badge {
      margin-top: 12px;
      display: inline-flex;
      align-items: center;
      gap: 10px;
      background: ${escapeHtml(ciYellow)};
      color: #1E293B;
      padding: 7px 26px;
      border-radius: 999px;
      font-family: 'LINE Seed Sans TH', sans-serif;
      font-weight: 800;
      font-size: 22px;
      letter-spacing: 2.2px;
      box-shadow: 0 6px 18px rgba(255, 197, 9, 0.30);
    }

    .mh-soft-subtext {
      margin-top: 9px;
      font-family: 'LINE Seed Sans TH', sans-serif;
      font-weight: 700;
      font-size: 17px;
      color: #64748B;
      letter-spacing: 0.2px;
    }
  </style>
</head>
<body>
  <div class="canvas">
    <!-- Top-Left Official STeP Logo in Solid Black -->
    <img class="brand-logo-black" src="${resolvedLogoUri}" alt="STeP CMU" />

    <!-- Subtle Vector Sparkle Accents -->
    <svg class="sparkle" style="left: 318px; top: 54px; width: 22px; height: 22px;" viewBox="0 0 24 24" fill="${escapeHtml(ciYellow)}"><path d="M12 0L14.8 9.2L24 12L14.8 14.8L12 24L9.2 14.8L0 12L9.2 9.2Z"/></svg>
    <svg class="sparkle" style="right: 332px; top: 48px; width: 18px; height: 18px;" viewBox="0 0 24 24" fill="#3B82F6"><path d="M12 0L14.8 9.2L24 12L14.8 14.8L12 24L9.2 14.8L0 12L9.2 9.2Z"/></svg>
    <svg class="sparkle" style="left: 196px; top: 446px; width: 20px; height: 20px;" viewBox="0 0 24 24" fill="${escapeHtml(ciYellow)}"><path d="M12 1.5L15.1 8.2L22.5 9.1L17 14.2L18.5 21.5L12 17.9L5.5 21.5L7 14.2L1.5 9.1L8.9 8.2Z"/></svg>
    <svg class="sparkle" style="right: 188px; top: 438px; width: 20px; height: 20px;" viewBox="0 0 24 24" fill="#8B5CF6"><path d="M12 0L14.8 9.2L24 12L14.8 14.8L12 24L9.2 14.8L0 12L9.2 9.2Z"/></svg>
    <svg class="sparkle" style="left: 175px; top: 642px; width: 16px; height: 16px;" viewBox="0 0 24 24" fill="#10B981"><path d="M10 3H14V10H21V14H14V21H10V14H3V10H10Z"/></svg>
    <svg class="sparkle" style="right: 176px; top: 640px; width: 22px; height: 22px;" viewBox="0 0 24 24" fill="${escapeHtml(ciYellow)}"><path d="M12 1.5L15.1 8.2L22.5 9.1L17 14.2L18.5 21.5L12 17.9L5.5 21.5L7 14.2L1.5 9.1L8.9 8.2Z"/></svg>

    <!-- 3 to 5 Large, Gently Overlapping Real STeP Organizational Photos -->
    ${cardsHtml}

    <!-- Airy, Easy-on-the-Eyes Centerpiece Lockup -->
    <section class="center-stage">
      <div class="mh-title-monthly">MONTHLY</div>
      <div class="mh-title-highlights">HIGHLIGHTS<span class="mh-dot-accent">.</span></div>
      <div class="mh-soft-month-badge">${escapeHtml(params.monthYearEnUpper)}</div>
      <div class="mh-soft-subtext">ไฮไลต์ภารกิจและความสำเร็จประจำเดือน • CMU STeP</div>
    </section>
  </div>

  <script>
    /**
     * Keeps every 2-line floating wordart as HUGE as possible (48px / 45px target, ~40% bigger than before!)
     * while gently clamping only if an unusually long Thai word would exceed its photo card width.
     */
    function fitFloatingWordarts() {
      const blocks = Array.from(document.querySelectorAll('.floating-wordart'));
      for (const block of blocks) {
        const maxW = Number(block.getAttribute('data-maxw') || 420);
        const l1Els = Array.from(block.querySelectorAll('.wa-line1'));
        const l2Els = Array.from(block.querySelectorAll('.wa-line2'));
        let sz1 = 48;
        let sz2 = 45;
        const apply = () => {
          l1Els.forEach((el) => (el.style.fontSize = sz1 + 'px'));
          l2Els.forEach((el) => (el.style.fontSize = sz2 + 'px'));
        };
        apply();
        while (sz1 > 38 && block.getBoundingClientRect().width > maxW) {
          sz1 -= 1;
          sz2 = Math.round(sz1 * 0.94);
          apply();
        }
      }
    }
    document.fonts.ready.then(fitFloatingWordarts);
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
    await page.setViewport({ width: 1080, height: 1080, deviceScaleFactor: 2 });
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
