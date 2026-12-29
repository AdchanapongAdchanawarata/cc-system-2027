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
      // Top-Left Polaroid
      posCss: "left: 150px; top: 184px;",
      cardWidth: 364,
      photoHeight: 282,
      tiltDeg: 3.6,
      zIndex: 12,
      pinColor: "#E0312D",
      pinLeftPct: 52,
    },
    {
      // Top-Right Polaroid (overlaps #1's right edge organically)
      posCss: "left: 514px; top: 218px;",
      cardWidth: 372,
      photoHeight: 286,
      tiltDeg: -4.8,
      zIndex: 14,
      pinColor: ciYellow,
      pinLeftPct: 45,
    },
    {
      // Bottom-Left Polaroid
      posCss: "left: 50px; top: 718px;",
      cardWidth: 326,
      photoHeight: 252,
      tiltDeg: -3.2,
      zIndex: 13,
      pinColor: ciYellow,
      pinLeftPct: 48,
    },
    {
      // Bottom-Center Polaroid (stepped slightly lower & overlapping #3 and #5)
      posCss: "left: 376px; top: 794px;",
      cardWidth: 328,
      photoHeight: 254,
      tiltDeg: 3.8,
      zIndex: 16,
      pinColor: "#1E96E0",
      pinLeftPct: 52,
    },
    {
      // Bottom-Right Polaroid
      posCss: "right: 48px; top: 704px;",
      cardWidth: 326,
      photoHeight: 252,
      tiltDeg: -5.2,
      zIndex: 14,
      pinColor: "#E0312D",
      pinLeftPct: 48,
    },
  ];

  const fourSlots: PolaroidSlot[] = [
    {
      posCss: "left: 118px; top: 192px;",
      cardWidth: 392,
      photoHeight: 296,
      tiltDeg: 3.2,
      zIndex: 12,
      pinColor: "#E0312D",
      pinLeftPct: 50,
    },
    {
      posCss: "right: 114px; top: 224px;",
      cardWidth: 392,
      photoHeight: 296,
      tiltDeg: -4.2,
      zIndex: 14,
      pinColor: ciYellow,
      pinLeftPct: 46,
    },
    {
      posCss: "left: 118px; top: 742px;",
      cardWidth: 392,
      photoHeight: 296,
      tiltDeg: -3.4,
      zIndex: 13,
      pinColor: ciYellow,
      pinLeftPct: 48,
    },
    {
      posCss: "right: 114px; top: 766px;",
      cardWidth: 392,
      photoHeight: 296,
      tiltDeg: 3.6,
      zIndex: 15,
      pinColor: "#1E96E0",
      pinLeftPct: 52,
    },
  ];

  const threeSlots: PolaroidSlot[] = [
    {
      posCss: "left: 334px; top: 186px;",
      cardWidth: 412,
      photoHeight: 306,
      tiltDeg: 2.8,
      zIndex: 14,
      pinColor: "#E0312D",
      pinLeftPct: 50,
    },
    {
      posCss: "left: 114px; top: 734px;",
      cardWidth: 396,
      photoHeight: 296,
      tiltDeg: -3.6,
      zIndex: 13,
      pinColor: ciYellow,
      pinLeftPct: 48,
    },
    {
      posCss: "right: 110px; top: 748px;",
      cardWidth: 396,
      photoHeight: 296,
      tiltDeg: 3.8,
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
      const rawSource = String(item.sourceLabel || "CMU STeP");
      const [dateTagPart, catTagPart] = rawSource.includes("•")
        ? rawSource.split("•").map((s) => s.trim())
        : [rawSource, "ภารกิจองค์กร"];
      const subText = (item.subCaptionThai || "").trim();

      return `
      <article class="polaroid-unit" data-maxw="${
        slot.cardWidth + 14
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

        <!-- Typography anchored on the Polaroid bottom chin & flowing below (0% photo overlap!) -->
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

          <div class="pol-meta-line">
            <span class="pol-meta-underlined">${escapeHtml(dateTagPart)}</span>
            ${
              catTagPart
                ? `<span class="pol-meta-cat">(${escapeHtml(catTagPart)})</span>`
                : ""
            }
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

    /* Top Magazine Header Bar: Black STeP Logo at Top-Left + Editorial Masthead */
    .brand-logo-black {
      position: absolute;
      top: 42px;
      left: 48px;
      width: 162px;
      max-height: 58px;
      height: auto;
      object-fit: contain;
      display: block;
      filter: brightness(0);
      z-index: 35;
    }

    .masthead {
      position: absolute;
      top: 38px;
      left: 55%;
      transform: translateX(-50%);
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      z-index: 30;
    }

    .masthead-title {
      font-family: 'LINE Seed Sans TH', sans-serif;
      font-weight: 800;
      font-size: 38px;
      line-height: 1.05;
      letter-spacing: 3.2px;
      color: #18181B;
      white-space: nowrap;
    }

    .masthead-accent-dot {
      color: ${escapeHtml(ciYellow)};
    }

    .masthead-subrow {
      margin-top: 8px;
      display: inline-flex;
      align-items: center;
      gap: 10px;
    }

    .masthead-month-pill {
      background: ${escapeHtml(ciYellow)};
      color: #18181B;
      font-weight: 800;
      font-size: 16px;
      letter-spacing: 2.2px;
      padding: 4px 18px;
      border-radius: 999px;
      box-shadow: 0 3px 10px rgba(255, 197, 9, 0.25);
    }

    .masthead-edition {
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 1.4px;
      color: #57534E;
      text-transform: uppercase;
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
      font-size: 33px;
      line-height: 1.28;
      letter-spacing: 0.2px;
      white-space: nowrap;
      font-feature-settings: "kern" 1, "mark" 1, "mkmk" 1;
    }

    .pol-meta-line {
      margin-top: 6px;
      font-size: 15px;
      font-weight: 700;
      color: #1C1917;
      line-height: 1.3;
      white-space: nowrap;
    }

    .pol-meta-underlined {
      text-decoration: underline;
      text-underline-offset: 3px;
      text-decoration-thickness: 1.2px;
    }

    .pol-meta-cat {
      margin-left: 4px;
      font-weight: 400;
      color: #44403C;
    }

    .pol-sub-desc {
      margin-top: 2px;
      font-size: 14.5px;
      font-weight: 700;
      color: #292524;
      line-height: 1.34;
      max-width: 264px;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
  </style>
</head>
<body>
  <div class="canvas">
    <!-- Top-Left Official STeP Logo in Solid Black -->
    <img class="brand-logo-black" src="${resolvedLogoUri}" alt="STeP CMU" />

    <!-- Clean Editorial Magazine Masthead -->
    <header class="masthead">
      <div class="masthead-title">MONTHLY HIGHLIGHTS<span class="masthead-accent-dot">.</span></div>
      <div class="masthead-subrow">
        <span class="masthead-month-pill">${escapeHtml(params.monthYearEnUpper)}</span>
        <span class="masthead-edition">CMU STeP • OFFICIAL RECAP</span>
      </div>
    </header>

    <!-- 3 to 5 Vintage Polaroid Cards Pinned to Editorial Board -->
    ${polaroidsHtml}
  </div>

  <script>
    function fitPolaroidTitles() {
      const units = Array.from(document.querySelectorAll('.polaroid-unit'));
      for (const u of units) {
        const maxW = Number(u.getAttribute('data-maxw') || 340);
        const wrap = u.querySelector('.pol-title-wrap');
        const lines = Array.from(u.querySelectorAll('.pol-tline'));
        let sz = 33;
        lines.forEach((l) => (l.style.fontSize = sz + 'px'));
        while (sz > 23 && wrap.getBoundingClientRect().width > maxW) {
          sz -= 1;
          lines.forEach((l) => (l.style.fontSize = sz + 'px'));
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
