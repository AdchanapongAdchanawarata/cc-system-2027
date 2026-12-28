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

  // Dynamic perimeter slots around the centered MONTHLY HIGHLIGHTS! lockup
  // Top-left (x:48..242, y:40..108) is strictly reserved for the Black STeP Logo!
  // Center stage (x:205..875, y:392..676) is strictly reserved for MONTHLY HIGHLIGHTS!
  type CardSlotStyle = {
    boxCss: string;
    tiltDeg: number;
    stickerTheme: "yellow" | "black" | "blue" | "violet" | "emerald";
    stickerPosCss: string;
    sourcePosCss: string;
  };

  const fiveSlots: CardSlotStyle[] = [
    {
      // 1: Upper-Left (cleanly below Black STeP Logo)
      boxCss: "left: 44px; top: 132px; width: 294px; height: 224px;",
      tiltDeg: -4.2,
      stickerTheme: "blue",
      stickerPosCss: "left: -8px; bottom: -16px; transform: rotate(-3deg);",
      sourcePosCss: "right: 10px; top: 10px;",
    },
    {
      // 2: Top-Center
      boxCss: "left: 388px; top: 38px; width: 304px; height: 228px;",
      tiltDeg: 2.4,
      stickerTheme: "emerald",
      stickerPosCss: "right: -10px; bottom: -16px; transform: rotate(2.5deg);",
      sourcePosCss: "left: 10px; top: 10px;",
    },
    {
      // 3: Upper-Right
      boxCss: "right: 44px; top: 112px; width: 294px; height: 224px;",
      tiltDeg: 4.4,
      stickerTheme: "violet",
      stickerPosCss: "right: -6px; bottom: -16px; transform: rotate(-2.5deg);",
      sourcePosCss: "left: 10px; top: 10px;",
    },
    {
      // 4: Bottom-Left
      boxCss: "left: 52px; bottom: 52px; width: 452px; height: 274px;",
      tiltDeg: -2.8,
      stickerTheme: "yellow",
      stickerPosCss: "left: -6px; bottom: -18px; transform: rotate(2deg);",
      sourcePosCss: "left: 12px; top: 12px;",
    },
    {
      // 5: Bottom-Right
      boxCss: "right: 52px; bottom: 52px; width: 452px; height: 274px;",
      tiltDeg: 3.0,
      stickerTheme: "black",
      stickerPosCss: "right: -6px; bottom: -18px; transform: rotate(-2deg);",
      sourcePosCss: "right: 12px; top: 12px;",
    },
  ];

  const fourSlots: CardSlotStyle[] = [
    {
      boxCss: "left: 54px; top: 128px; width: 432px; height: 232px;",
      tiltDeg: -3.2,
      stickerTheme: "blue",
      stickerPosCss: "left: -6px; bottom: -16px; transform: rotate(-2deg);",
      sourcePosCss: "right: 12px; top: 12px;",
    },
    {
      boxCss: "right: 54px; top: 76px; width: 438px; height: 254px;",
      tiltDeg: 3.4,
      stickerTheme: "emerald",
      stickerPosCss: "right: -6px; bottom: -16px; transform: rotate(2.5deg);",
      sourcePosCss: "left: 12px; top: 12px;",
    },
    {
      boxCss: "left: 54px; bottom: 54px; width: 448px; height: 274px;",
      tiltDeg: -2.6,
      stickerTheme: "yellow",
      stickerPosCss: "left: -6px; bottom: -18px; transform: rotate(2deg);",
      sourcePosCss: "left: 12px; top: 12px;",
    },
    {
      boxCss: "right: 54px; bottom: 54px; width: 448px; height: 274px;",
      tiltDeg: 2.8,
      stickerTheme: "black",
      stickerPosCss: "right: -6px; bottom: -18px; transform: rotate(-2deg);",
      sourcePosCss: "right: 12px; top: 12px;",
    },
  ];

  const threeSlots: CardSlotStyle[] = [
    {
      boxCss: "right: 68px; top: 62px; width: 540px; height: 272px;",
      tiltDeg: 2.6,
      stickerTheme: "blue",
      stickerPosCss: "right: -6px; bottom: -16px; transform: rotate(-2deg);",
      sourcePosCss: "left: 12px; top: 12px;",
    },
    {
      boxCss: "left: 54px; bottom: 54px; width: 448px; height: 280px;",
      tiltDeg: -3.0,
      stickerTheme: "yellow",
      stickerPosCss: "left: -6px; bottom: -18px; transform: rotate(2deg);",
      sourcePosCss: "left: 12px; top: 12px;",
    },
    {
      boxCss: "right: 54px; bottom: 54px; width: 448px; height: 280px;",
      tiltDeg: 3.0,
      stickerTheme: "black",
      stickerPosCss: "right: -6px; bottom: -18px; transform: rotate(-2deg);",
      sourcePosCss: "right: 12px; top: 12px;",
    },
  ];

  const activeSlots =
    count >= 5 ? fiveSlots : count === 4 ? fourSlots : threeSlots;

  const cardsHtml = items
    .map((item, idx) => {
      const slot = activeSlots[idx] || fiveSlots[idx % fiveSlots.length];
      const numStr = String(idx + 1).padStart(2, "0");
      return `
      <div class="photo-cutout theme-${slot.stickerTheme}" style="${slot.boxCss} transform: rotate(${slot.tiltDeg}deg);">
        <div class="photo-frame">
          <img src="${item.photoDataUri}" alt="Highlight ${numStr}" />
          <div class="source-chip" style="${slot.sourcePosCss}">${escapeHtml(
            item.sourceLabel
          )}</div>
        </div>
        <div class="sticker-tag sticker-${slot.stickerTheme}" style="${slot.stickerPosCss}">
          <span class="sticker-num">#${numStr}</span>
          <span class="sticker-text">${escapeHtml(item.badgeTagThai)}</span>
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
      background: radial-gradient(circle at 50% 50%, #FFFFFF 55%, #FAFAFA 100%);
    }

    /* Top-Left Black STeP Master Logo (exact same top-left corner position as daily cards) */
    .brand-logo-black {
      position: absolute;
      top: 44px;
      left: 54px;
      width: 192px;
      max-height: 68px;
      height: auto;
      object-fit: contain;
      display: block;
      /* Converts pure white master STeP logo PNG into crisp solid Jet Black (#000000) */
      filter: brightness(0);
      z-index: 30;
    }

    /* Subtle playful editorial sparkles inspired by Reference Image 1 */
    .sparkle {
      position: absolute;
      font-weight: 900;
      user-select: none;
      pointer-events: none;
      z-index: 5;
    }

    /* Die-cut real press photo cards around perimeter */
    .photo-cutout {
      position: absolute;
      z-index: 12;
    }

    .photo-frame {
      position: relative;
      width: 100%;
      height: 100%;
      background: #FFFFFF;
      padding: 9px;
      border-radius: 24px;
      box-shadow:
        0 16px 36px rgba(15, 23, 42, 0.14),
        0 3px 10px rgba(15, 23, 42, 0.08);
      border: 1.5px solid rgba(15, 23, 42, 0.07);
      overflow: hidden;
    }

    .photo-frame img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: 50% 25%;
      border-radius: 16px;
      display: block;
    }

    .source-chip {
      position: absolute;
      background: rgba(15, 15, 15, 0.78);
      backdrop-filter: blur(6px);
      color: #FFFFFF;
      font-size: 13px;
      font-weight: 700;
      padding: 4px 10px;
      border-radius: 999px;
      letter-spacing: 0.2px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.22);
    }

    /* Vibrant editorial sticker badges overlapping photo corners (inspired by Own It. badges) */
    .sticker-tag {
      position: absolute;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 7px 14px;
      border-radius: 14px;
      font-weight: 800;
      font-size: 17px;
      line-height: 1.25;
      white-space: nowrap;
      max-width: 106%;
      box-shadow: 0 8px 20px rgba(15, 23, 42, 0.18);
      border: 3px solid #FFFFFF;
      z-index: 16;
      font-feature-settings: "kern" 1, "mark" 1, "mkmk" 1;
    }

    .sticker-num {
      font-size: 13px;
      font-weight: 900;
      padding: 2px 7px;
      border-radius: 999px;
      letter-spacing: 0.3px;
    }

    .sticker-yellow {
      background: ${escapeHtml(ciYellow)};
      color: #0F0F0F;
    }
    .sticker-yellow .sticker-num {
      background: #0F0F0F;
      color: ${escapeHtml(ciYellow)};
    }

    .sticker-black {
      background: #111111;
      color: #FFFFFF;
    }
    .sticker-black .sticker-num {
      background: ${escapeHtml(ciYellow)};
      color: #111111;
    }

    .sticker-blue {
      background: #1D63ED;
      color: #FFFFFF;
    }
    .sticker-blue .sticker-num {
      background: #FFFFFF;
      color: #1D63ED;
    }

    .sticker-violet {
      background: #6D3DF7;
      color: #FFFFFF;
    }
    .sticker-violet .sticker-num {
      background: #FFFFFF;
      color: #6D3DF7;
    }

    .sticker-emerald {
      background: #109856;
      color: #FFFFFF;
    }
    .sticker-emerald .sticker-num {
      background: #FFFFFF;
      color: #109856;
    }

    /* Center Stage Lockup (MONTHLY HIGHLIGHTS ! + DECEMBER 2026 in STeP CI Yellow & Jet Black) */
    .center-stage {
      position: absolute;
      left: 50%;
      top: 50.5%;
      transform: translate(-50%, -50%);
      z-index: 25;
      display: flex;
      flex-direction: column;
      align-items: center;
      background: rgba(255, 255, 255, 0.96);
      padding: 20px 32px 18px 32px;
      border-radius: 32px;
      box-shadow: 0 10px 38px rgba(255, 255, 255, 0.95);
    }

    .mh-lockup {
      display: flex;
      align-items: stretch;
      gap: 16px;
    }

    .mh-left-stack {
      width: 576px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
    }

    .mh-word-monthly {
      font-family: 'LINE Seed Sans TH', 'Arial Black', sans-serif;
      font-weight: 900;
      font-size: 110px;
      line-height: 0.86;
      color: ${escapeHtml(ciYellow)};
      filter: drop-shadow(0 2px 3px rgba(15, 15, 15, 0.08));
      text-transform: uppercase;
      white-space: nowrap;
      display: block;
      transform-origin: left center;
    }

    .mh-word-highlights {
      margin-top: 6px;
      font-family: 'LINE Seed Sans TH', 'Arial Black', sans-serif;
      font-weight: 900;
      font-size: 86px;
      line-height: 0.88;
      color: #0D0D0D;
      text-transform: uppercase;
      white-space: nowrap;
      display: block;
      transform-origin: left center;
    }

    .mh-month-bar {
      margin-top: 10px;
      width: 576px;
      height: 48px;
      background: ${escapeHtml(ciYellow)};
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 16px;
      border-radius: 4px;
    }

    .mh-month-text {
      font-family: 'LINE Seed Sans TH', 'Arial Black', sans-serif;
      font-weight: 900;
      font-size: 34px;
      line-height: 1;
      letter-spacing: 0.8px;
      color: #0D0D0D;
      text-transform: uppercase;
    }

    .mh-month-sub {
      font-family: 'LINE Seed Sans TH', sans-serif;
      font-weight: 800;
      font-size: 17px;
      color: #0D0D0D;
      opacity: 0.88;
    }

    /* Giant Right Exclamation Mark ! matching Reference Image 2 */
    .mh-bang-col {
      width: 52px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      align-items: center;
    }

    .mh-bang-stem {
      width: 50px;
      flex: 1;
      background: ${escapeHtml(ciYellow)};
      filter: drop-shadow(0 2px 3px rgba(15, 15, 15, 0.08));
      clip-path: polygon(0% 0%, 100% 0%, 86% 100%, 14% 100%);
      margin-bottom: 10px;
    }

    .mh-bang-dot {
      width: 48px;
      height: 48px;
      border-radius: 50%;
      background: ${escapeHtml(ciYellow)};
      filter: drop-shadow(0 2px 3px rgba(15, 15, 15, 0.08));
      flex-shrink: 0;
    }

    /* Clean editorial caption pill under lockup (echoing Own It. bottom pill) */
    .mh-caption-row {
      margin-top: 14px;
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .mh-pill {
      border: 2px solid #111111;
      border-radius: 999px;
      padding: 5px 20px;
      font-size: 17px;
      font-weight: 800;
      color: #111111;
      background: #FFFFFF;
      letter-spacing: 0.1px;
    }
  </style>
</head>
<body>
  <div class="canvas">
    <!-- Top-Left Official STeP Logo in Solid Black -->
    <img class="brand-logo-black" src="${resolvedLogoUri}" alt="STeP CMU" />

    <!-- Crisp Inline SVG Vector Sparkle Accents (100% OS/Linux-font independent!) -->
    <svg class="sparkle" style="left: 340px; top: 96px; width: 24px; height: 24px;" viewBox="0 0 24 24" fill="${escapeHtml(ciYellow)}"><path d="M12 0L14.8 9.2L24 12L14.8 14.8L12 24L9.2 14.8L0 12L9.2 9.2Z"/></svg>
    <svg class="sparkle" style="left: 712px; top: 82px; width: 20px; height: 20px;" viewBox="0 0 24 24" fill="#1D63ED"><path d="M12 0L14.8 9.2L24 12L14.8 14.8L12 24L9.2 14.8L0 12L9.2 9.2Z"/></svg>
    <svg class="sparkle" style="left: 148px; top: 386px; width: 22px; height: 22px;" viewBox="0 0 24 24" fill="${escapeHtml(ciYellow)}"><path d="M12 1.5L15.1 8.2L22.5 9.1L17 14.2L18.5 21.5L12 17.9L5.5 21.5L7 14.2L1.5 9.1L8.9 8.2Z"/></svg>
    <svg class="sparkle" style="right: 136px; top: 374px; width: 22px; height: 22px;" viewBox="0 0 24 24" fill="#6D3DF7"><path d="M12 0L14.8 9.2L24 12L14.8 14.8L12 24L9.2 14.8L0 12L9.2 9.2Z"/></svg>
    <svg class="sparkle" style="left: 522px; bottom: 294px; width: 18px; height: 18px;" viewBox="0 0 24 24" fill="#109856"><path d="M10 3H14V10H21V14H14V21H10V14H3V10H10Z"/></svg>
    <svg class="sparkle" style="left: 138px; top: 688px; width: 18px; height: 18px;" viewBox="0 0 24 24" fill="#1D63ED"><path d="M10 3H14V10H21V14H14V21H10V14H3V10H10Z"/></svg>
    <svg class="sparkle" style="right: 144px; top: 682px; width: 24px; height: 24px;" viewBox="0 0 24 24" fill="${escapeHtml(ciYellow)}"><path d="M12 1.5L15.1 8.2L22.5 9.1L17 14.2L18.5 21.5L12 17.9L5.5 21.5L7 14.2L1.5 9.1L8.9 8.2Z"/></svg>

    <!-- 3 to 5 Real News Highlight Photos Mixed Around Center -->
    ${cardsHtml}

    <!-- Centerpiece MONTHLY HIGHLIGHTS! Lockup -->
    <section class="center-stage">
      <div class="mh-lockup">
        <div class="mh-left-stack" id="mhStack">
          <span class="mh-word-monthly" id="wordMonthly">MONTHLY</span>
          <span class="mh-word-highlights" id="wordHighlights">HIGHLIGHTS</span>
          <div class="mh-month-bar">
            <span class="mh-month-text">${escapeHtml(params.monthYearEnUpper)}</span>
            <span class="mh-month-sub">CMU STeP</span>
          </div>
        </div>
        <div class="mh-bang-col">
          <div class="mh-bang-stem"></div>
          <div class="mh-bang-dot"></div>
        </div>
      </div>

      <div class="mh-caption-row">
        <div class="mh-pill">สรุปไฮไลต์ภารกิจและความสำเร็จองค์กรประจำเดือน</div>
      </div>
    </section>
  </div>

  <script>
    /**
     * Exact Flush-Left & Flush-Right Typographic Lockup Fitter:
     * Ensures MONTHLY and HIGHLIGHTS match the 576px month bar width pixel-for-pixel,
     * reproducing Reference Image 2's tight architectural block lockup!
     */
    function fitMonthlyHighlightsLockup() {
      const targetWidth = 576;
      const fitWord = (el, startSize) => {
        let sz = startSize;
        el.style.fontSize = sz + 'px';
        while (sz < 140 && el.getBoundingClientRect().width < targetWidth - 4) {
          sz += 0.5;
          el.style.fontSize = sz + 'px';
        }
        while (sz > 40 && el.getBoundingClientRect().width > targetWidth + 2) {
          sz -= 0.5;
          el.style.fontSize = sz + 'px';
        }
        // Fine horizontal scaleX within 2% for razor-exact flush right alignment
        const actualW = el.getBoundingClientRect().width;
        if (actualW > 0) {
          el.style.transform = 'scaleX(' + (targetWidth / actualW).toFixed(4) + ')';
        }
      };

      fitWord(document.getElementById('wordMonthly'), 108);
      fitWord(document.getElementById('wordHighlights'), 86);
    }
    document.fonts.ready.then(fitMonthlyHighlightsLockup);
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
