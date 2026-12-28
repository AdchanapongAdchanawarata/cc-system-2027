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
