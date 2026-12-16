import html2canvas from "html2canvas-pro";

// แคชไฟล์ฟอนต์และรูปภาพที่แปลงเป็น Base64 แล้วในหน่วยความจำ เพื่อให้กดแคปครั้งถัดไปทำงานได้ทันทีในระดับเสี้ยววินาที
const assetBase64Cache = new Map<string, string>();

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...Array.from(sub));
  }
  return btoa(binary);
}

function guessMimeFromUrl(url: string, fallback = "application/octet-stream"): string {
  const clean = url.split("?")[0].split("#")[0].toLowerCase();
  if (clean.endsWith(".woff2")) return "font/woff2";
  if (clean.endsWith(".woff")) return "font/woff";
  if (clean.endsWith(".ttf")) return "font/ttf";
  if (clean.endsWith(".otf")) return "font/otf";
  if (clean.endsWith(".png")) return "image/png";
  if (clean.endsWith(".jpg") || clean.endsWith(".jpeg")) return "image/jpeg";
  if (clean.endsWith(".svg")) return "image/svg+xml";
  if (clean.endsWith(".webp")) return "image/webp";
  return fallback;
}

async function fetchAsDataUrl(rawUrl: string, origin: string): Promise<string | null> {
  if (!rawUrl || rawUrl.startsWith("data:")) return rawUrl;
  let absUrl = rawUrl;
  if (rawUrl.startsWith("/")) {
    absUrl = `${origin}${rawUrl}`;
  } else if (!/^https?:\/\//i.test(rawUrl)) {
    absUrl = `${origin}/${rawUrl}`;
  }

  // โหลดเฉพาะไฟล์ใน Origin เดียวกันเพื่อไม่ให้ติด CORS และทำงานได้รวดเร็วจาก Browser Cache
  if (!absUrl.startsWith(origin)) {
    return null;
  }

  if (assetBase64Cache.has(absUrl)) {
    return assetBase64Cache.get(absUrl)!;
  }

  try {
    const res = await fetch(absUrl, { cache: "force-cache" });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || guessMimeFromUrl(absUrl);
    const buf = await res.arrayBuffer();
    const b64 = arrayBufferToBase64(buf);
    const dataUrl = `data:${contentType};base64,${b64}`;
    assetBase64Cache.set(absUrl, dataUrl);
    return dataUrl;
  } catch {
    return null;
  }
}

/**
 * รวบรวม CSS ทั้งหมดจากหน่วยความจำ พร้อมฝังไฟล์ฟอนต์ @font-face (IBM Plex Sans Thai / Inter / Geist Mono)
 * เป็น Base64 Data URI ลงใน CSS โดยตรง เพื่อให้ SVG <foreignObject> เรนเดอร์ฟอนต์ไทยด้วย HarfBuzz ของเบราว์เซอร์ได้ 100%
 */
async function buildSelfContainedCssWithEmbeddedFonts(sourceDoc: Document): Promise<string> {
  const origin = sourceDoc.defaultView?.location?.origin || "";
  const rawCssBlocks: string[] = [];

  for (const sheet of Array.from(sourceDoc.styleSheets)) {
    try {
      const rules = sheet.cssRules;
      if (!rules) continue;
      for (let i = 0; i < rules.length; i++) {
        const rule = rules[i];
        // ข้าม @import ภายนอกเพื่อป้องกัน SVG foreignObject บล็อกหรือทำให้ Canvas Tainted
        if (rule.type === CSSRule.IMPORT_RULE) continue;
        rawCssBlocks.push(rule.cssText);
      }
    } catch {
      // ข้าม Cross-origin stylesheet
    }
  }

  let combinedCss = rawCssBlocks.join("\n");

  // ค้นหาทุก url(...) ใน CSS (โดยเฉพาะ @font-face woff2 ของ Next.js) เพื่อแปลงเป็น Base64 Data URL
  const urlRegex = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;
  const uniqueUrls = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = urlRegex.exec(combinedCss)) !== null) {
    const u = (match[2] || "").trim();
    if (u && !u.startsWith("data:") && !u.startsWith("#")) {
      uniqueUrls.add(u);
    }
  }

  const resolvedMap = new Map<string, string>();
  await Promise.all(
    Array.from(uniqueUrls).map(async (u) => {
      const dataUrl = await fetchAsDataUrl(u, origin);
      if (dataUrl) {
        resolvedMap.set(u, dataUrl);
      }
    })
  );

  combinedCss = combinedCss.replace(urlRegex, (full, _q, rawU) => {
    const u = (rawU || "").trim();
    if (u.startsWith("data:") || u.startsWith("#")) return full;
    const embedded = resolvedMap.get(u);
    if (embedded) {
      return `url("${embedded}")`;
    }
    // ป้องกัน URL ภายนอกทำให้ SVG <foreignObject> Tainted
    return "none";
  });

  // บังคับกฎการจัดช่องไฟภาษาไทยมาตรฐานในภาพที่ส่งออก (ห้ามบีบ letter-spacing ติดลบจนตัวอักษรเกยกัน)
  combinedCss += `
    * {
      font-kerning: normal !important;
      font-feature-settings: "kern" 1, "liga" 1, "ccmp" 1 !important;
      -webkit-font-smoothing: antialiased !important;
      text-rendering: geometricPrecision !important;
    }
    h1, h2, h3, h4, h5, h6, p, span, div, td, th {
      letter-spacing: 0px;
    }
    .font-mono {
      letter-spacing: 0px;
    }
  `;

  return combinedCss;
}

/**
 * แปลงรูปภาพ <img> และ <canvas> ย่อยภายในการ์ดให้เป็น Base64 Data URL ทั้งหมด
 */
async function inlineImagesInClone(liveRoot: HTMLElement, clonedRoot: HTMLElement, origin: string) {
  const liveImgs = Array.from(liveRoot.querySelectorAll("img"));
  const cloneImgs = Array.from(clonedRoot.querySelectorAll("img"));

  await Promise.all(
    cloneImgs.map(async (cImg, idx) => {
      cImg.removeAttribute("srcset");
      cImg.removeAttribute("loading");
      const src = cImg.getAttribute("src") || liveImgs[idx]?.currentSrc || liveImgs[idx]?.src || "";
      if (!src || src.startsWith("data:")) return;

      const dataUrl = await fetchAsDataUrl(src, origin);
      if (dataUrl) {
        cImg.setAttribute("src", dataUrl);
        return;
      }

      // Fallback วาดจาก live <img> ลง Canvas ย่อย
      const liveImg = liveImgs[idx];
      if (liveImg && liveImg.complete && liveImg.naturalWidth > 0) {
        try {
          const tmp = liveRoot.ownerDocument.createElement("canvas");
          tmp.width = liveImg.naturalWidth;
          tmp.height = liveImg.naturalHeight;
          const ctx = tmp.getContext("2d");
          if (ctx) {
            ctx.drawImage(liveImg, 0, 0);
            cImg.setAttribute("src", tmp.toDataURL("image/png"));
          }
        } catch {
          cImg.removeAttribute("src");
        }
      }
    })
  );
}

/**
 * เรนเดอร์องค์ประกอบ DOM ด้วย Native Browser SVG <foreignObject> Engine
 * ใช้เอ็นจิ้นจัดวางตัวอักษร HarfBuzz ของเบราว์เซอร์โดยตรง 100% (ไม่ใช้การตัดคำทีละชิ้นของ html2canvas)
 * จึงไม่มีปัญหาช่องไฟภาษาไทยห่างผิดปกติหรือสระ/พยัญชนะซ้อนทับกันอย่างเด็ดขาด
 */
async function renderViaNativeSvgForeignObject(
  liveElement: HTMLElement,
  scale: number,
  backgroundColor: string,
  fixedWidthPx?: number
): Promise<HTMLCanvasElement> {
  const doc = liveElement.ownerDocument;
  const win = doc.defaultView || window;
  const origin = win.location?.origin || "";

  if (doc.fonts?.ready) {
    try {
      await doc.fonts.ready;
    } catch {}
  }

  const liveRect = liveElement.getBoundingClientRect();
  const exactWidth = Math.round(fixedWidthPx || liveRect.width || liveElement.offsetWidth || 560);

  // 1. วัดความสูงจริงแบบไม่ถูกจำกัดด้วย Scroll Container ในพื้นที่จำลองนอกจอของหน้าเว็บจริง
  const measureStage = doc.createElement("div");
  measureStage.style.position = "fixed";
  measureStage.style.left = "-99999px";
  measureStage.style.top = "0";
  measureStage.style.width = `${exactWidth}px`;
  measureStage.style.padding = "0";
  measureStage.style.margin = "0";
  measureStage.style.background = backgroundColor;
  measureStage.style.pointerEvents = "none";
  measureStage.style.zIndex = "-1";
  measureStage.setAttribute("data-theme", "light");

  const clonedCard = liveElement.cloneNode(true) as HTMLElement;
  clonedCard.style.width = `${exactWidth}px`;
  clonedCard.style.minWidth = `${exactWidth}px`;
  clonedCard.style.maxWidth = `${exactWidth}px`;
  clonedCard.style.height = "auto";
  clonedCard.style.maxHeight = "none";
  clonedCard.style.margin = "0";
  clonedCard.style.boxShadow = "none";
  clonedCard.style.overflow = "visible";

  measureStage.appendChild(clonedCard);
  doc.body.appendChild(measureStage);

  let exactHeight = Math.ceil(liveElement.scrollHeight);
  let selfContainedCss = "";

  try {
    await inlineImagesInClone(liveElement, clonedCard, origin);
    selfContainedCss = await buildSelfContainedCssWithEmbeddedFonts(doc);

    // รอ 1 เฟรมให้เบราว์เซอร์คำนวณความสูงที่แท้จริงหลังจัดบรรทัดครบทุกย่อหน้า
    await new Promise<void>((resolve) => win.requestAnimationFrame(() => resolve()));
    const measuredRect = clonedCard.getBoundingClientRect();
    exactHeight = Math.max(
      Math.ceil(measuredRect.height),
      Math.ceil(clonedCard.scrollHeight),
      Math.ceil(clonedCard.offsetHeight)
    );
  } finally {
    measureStage.parentNode?.removeChild(measureStage);
  }

  // 2. สร้างโครงสร้าง XHTML + Embedded CSS/Fonts ภายใน SVG <foreignObject>
  const rootCs = win.getComputedStyle(doc.documentElement);
  const bodyCs = win.getComputedStyle(doc.body);
  const fontVarNames = ["--font-inter", "--font-thai", "--font-geist-mono", "--background", "--foreground"];
  const varDecls = fontVarNames
    .map((name) => {
      const val = rootCs.getPropertyValue(name) || bodyCs.getPropertyValue(name);
      return val ? `${name}: ${val};` : "";
    })
    .filter(Boolean)
    .join(" ");

  const svgNS = "http://www.w3.org/2000/svg";
  const xhtmlNS = "http://www.w3.org/1999/xhtml";

  const svgEl = doc.createElementNS(svgNS, "svg");
  svgEl.setAttribute("xmlns", svgNS);
  svgEl.setAttribute("width", String(exactWidth));
  svgEl.setAttribute("height", String(exactHeight));
  svgEl.setAttribute("viewBox", `0 0 ${exactWidth} ${exactHeight}`);

  const foreignObj = doc.createElementNS(svgNS, "foreignObject");
  foreignObj.setAttribute("x", "0");
  foreignObj.setAttribute("y", "0");
  foreignObj.setAttribute("width", "100%");
  foreignObj.setAttribute("height", "100%");

  const xhtmlRoot = doc.createElementNS(xhtmlNS, "div");
  xhtmlRoot.setAttribute("xmlns", xhtmlNS);
  xhtmlRoot.setAttribute("data-theme", "light");
  xhtmlRoot.className = `${doc.documentElement.className} ${doc.body.className}`.trim();
  xhtmlRoot.setAttribute(
    "style",
    `${varDecls} margin: 0; padding: 0; width: ${exactWidth}px; height: ${exactHeight}px; background: ${backgroundColor}; color: ${bodyCs.color}; font-family: ${bodyCs.fontFamily}; box-sizing: border-box; overflow: hidden;`
  );

  const styleEl = doc.createElementNS(xhtmlNS, "style");
  styleEl.textContent = selfContainedCss;
  xhtmlRoot.appendChild(styleEl);
  xhtmlRoot.appendChild(clonedCard);

  foreignObj.appendChild(xhtmlRoot);
  svgEl.appendChild(foreignObj);

  const serializedSvg = new XMLSerializer().serializeToString(svgEl);
  const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serializedSvg)}`;

  // 3. วาด SVG ลงบน High-DPI Canvas
  const img = new Image();
  img.decoding = "sync";

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = (e) => reject(e);
    img.src = svgDataUrl;
  });

  if (typeof img.decode === "function") {
    try {
      await img.decode();
    } catch {}
  }

  const canvas = doc.createElement("canvas");
  canvas.width = Math.round(exactWidth * scale);
  canvas.height = Math.round(exactHeight * scale);

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Cannot acquire 2D canvas context");

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = backgroundColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0, exactWidth, exactHeight);

  // ทดสอบอ่านพิกเซล 1 จุดเพื่อยืนยันว่า Canvas ไม่ติดสถานะ Tainted
  ctx.getImageData(0, 0, 1, 1);

  return canvas;
}

/**
 * แคปองค์ประกอบ DOM เป็น HTMLCanvasElement ความคมชัดสูง ตรงตามรูปแบบและช่องไฟตัวอักษรบนหน้าจอ 100%
 */
export async function captureElementAsStyledCanvas(
  liveElement: HTMLElement,
  options?: {
    scale?: number;
    backgroundColor?: string;
    fixedWidthPx?: number;
  }
): Promise<HTMLCanvasElement> {
  const scale = options?.scale ?? 2.5;
  const backgroundColor = options?.backgroundColor ?? "#FFFFFF";

  try {
    return await renderViaNativeSvgForeignObject(
      liveElement,
      scale,
      backgroundColor,
      options?.fixedWidthPx
    );
  } catch (svgErr) {
    console.warn("[captureDomToCanvas] SVG foreignObject fallback to html2canvas:", svgErr);
    return html2canvas(liveElement, {
      scale,
      useCORS: true,
      backgroundColor,
      logging: false,
    });
  }
}
