import html2canvas from "html2canvas-pro";

const ESSENTIAL_COMPUTED_PROPS = [
  "boxSizing",
  "display",
  "flexDirection",
  "flexWrap",
  "flexGrow",
  "flexShrink",
  "flexBasis",
  "alignItems",
  "alignSelf",
  "justifyContent",
  "gap",
  "rowGap",
  "columnGap",
  "gridTemplateColumns",
  "gridTemplateRows",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "marginTop",
  "marginRight",
  "marginBottom",
  "marginLeft",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "borderTopStyle",
  "borderRightStyle",
  "borderBottomStyle",
  "borderLeftStyle",
  "borderTopColor",
  "borderRightColor",
  "borderBottomColor",
  "borderLeftColor",
  "borderTopLeftRadius",
  "borderTopRightRadius",
  "borderBottomRightRadius",
  "borderBottomLeftRadius",
  "backgroundColor",
  "backgroundImage",
  "color",
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "lineHeight",
  "letterSpacing",
  "textAlign",
  "textTransform",
  "textDecorationLine",
  "whiteSpace",
  "wordBreak",
  "overflowWrap",
  "overflow",
  "opacity",
] as const;

/**
 * แปลง URL สัมพัทธ์ใน CSS (เช่น @font-face url(/_next/static/media/...)) ให้เป็น Absolute URL
 * เพื่อให้เอกสารจำลอง (about:blank iframe) โหลดฟอนต์ไทย/อังกฤษจากแคชเบราว์เซอร์ได้ทันที 100%
 */
function absolutizeCssUrls(cssText: string, origin: string): string {
  if (!cssText || !origin) return cssText;
  return cssText.replace(/url\(\s*(['"]?)(\/[^'")]+)\1\s*\)/g, (_match, quote, relPath) => {
    const q = quote || '"';
    return `url(${q}${origin}${relPath}${q})`;
  });
}

/**
 * ดึง CSS Rules ทั้งหมดที่โหลดอยู่ในหน่วยความจำของแท็บปัจจุบัน (document.styleSheets)
 * ป้องกันปัญหา 100% กรณี:
 * 1. html2canvas สร้าง about:blank iframe แล้ว <link rel="stylesheet"> โหลดไม่ทัน (Race Condition 50ms)
 * 2. เพิ่งมีการ Deploy เวอร์ชันใหม่ทำให้ไฟล์ .css hash เก่าบน Server กลายเป็น 404 จนภาพกลายเป็นฟอนต์ Times New Roman ไร้สไตล์
 */
function collectLiveDocumentCss(sourceDoc: Document): { cssChunks: string[] } {
  const origin = sourceDoc.defaultView?.location?.origin || "";
  const cssChunks: string[] = [];

  for (const sheet of Array.from(sourceDoc.styleSheets)) {
    try {
      const rules = sheet.cssRules;
      if (!rules) continue;
      let buf = "";
      for (let i = 0; i < rules.length; i++) {
        const rule = rules[i];
        // ข้าม @import ภายนอกเพื่อไม่ให้บล็อกการเรนเดอร์ใน about:blank iframe
        if (rule.type === CSSRule.IMPORT_RULE) continue;
        buf += rule.cssText + "\n";
      }
      if (buf) {
        cssChunks.push(absolutizeCssUrls(buf, origin));
      }
    } catch {
      // ข้าม Cross-origin stylesheet ที่เบราว์เซอร์บล็อกการอ่าน cssRules
    }
  }

  return { cssChunks };
}

/**
 * สำรองสไตล์ที่คำนวณแล้วจาก DOM จริงลงบนโหนดจำลองแบบ 1-ต่อ-1
 * รับประกันว่าแม้ Stylesheet ภายนอกจะโหลดไม่ได้เลย ภาพที่ออกมาก็ยังคงฟอร์แมต สี กรอบ ตาราง และฟอนต์ตรงตามหน้าจอ 100%
 */
function bakeEssentialComputedStyles(liveRoot: HTMLElement, clonedRoot: HTMLElement, sourceWin: Window) {
  const liveNodes: HTMLElement[] = [liveRoot];
  const clonedNodes: HTMLElement[] = [clonedRoot];

  const collectElements = (root: HTMLElement, out: HTMLElement[]) => {
    const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    let curr = walker.nextNode();
    while (curr) {
      if ((curr as HTMLElement).style) {
        out.push(curr as HTMLElement);
      }
      curr = walker.nextNode();
    }
  };

  collectElements(liveRoot, liveNodes);
  collectElements(clonedRoot, clonedNodes);

  const count = Math.min(liveNodes.length, clonedNodes.length);
  for (let i = 0; i < count; i++) {
    const liveEl = liveNodes[i];
    const cloneEl = clonedNodes[i];
    if (!liveEl || !cloneEl || !cloneEl.style) continue;

    const cs = sourceWin.getComputedStyle(liveEl);
    for (const prop of ESSENTIAL_COMPUTED_PROPS) {
      const val = cs[prop as any];
      if (val) {
        try {
          (cloneEl.style as any)[prop] = val;
        } catch {}
      }
    }

    const rect = liveEl.getBoundingClientRect();
    const isEmptyVisualBox =
      liveEl.children.length === 0 && (liveEl.textContent || "").trim().length === 0;

    // ล็อกขนาดองค์ประกอบตกแต่ง เช่น แถบแนวตั้ง w-1 h-4 หรือกล่องหมายเลขวาระคงที่
    if (isEmptyVisualBox && rect.width > 0 && rect.height > 0) {
      cloneEl.style.width = `${rect.width}px`;
      cloneEl.style.height = `${rect.height}px`;
    } else if (cs.flexShrink === "0" && liveEl !== liveRoot && rect.width > 0 && rect.width <= 180) {
      cloneEl.style.width = `${rect.width}px`;
    }
  }
}

/**
 * แคปองค์ประกอบ DOM เป็น HTMLCanvasElement ความคมชัดสูง ตรงตามรูปแบบที่แสดงบนหน้าจอ 100%
 */
export async function captureElementAsStyledCanvas(
  liveElement: HTMLElement,
  options?: {
    scale?: number;
    backgroundColor?: string;
    fixedWidthPx?: number;
  }
): Promise<HTMLCanvasElement> {
  const sourceDoc = liveElement.ownerDocument;
  const sourceWin = sourceDoc.defaultView || window;

  if (sourceDoc.fonts?.ready) {
    try {
      await sourceDoc.fonts.ready;
    } catch {}
  }

  const liveRect = liveElement.getBoundingClientRect();
  const exactWidth = Math.round(options?.fixedWidthPx || liveRect.width || liveElement.offsetWidth || 560);
  const viewportWidth = Math.max(1280, sourceWin.innerWidth || 1280);
  const { cssChunks } = collectLiveDocumentCss(sourceDoc);

  const rootCs = sourceWin.getComputedStyle(sourceDoc.documentElement);
  const bodyCs = sourceWin.getComputedStyle(sourceDoc.body);
  const cardCs = sourceWin.getComputedStyle(liveElement);
  const fontVars = ["--font-inter", "--font-thai", "--font-geist-mono", "--background", "--foreground"];

  return html2canvas(liveElement, {
    scale: options?.scale ?? 2.5,
    useCORS: true,
    backgroundColor: options?.backgroundColor ?? "#FFFFFF",
    windowWidth: viewportWidth,
    windowHeight: Math.max(1200, liveElement.scrollHeight + 200),
    scrollX: 0,
    scrollY: 0,
    logging: false,
    onclone: async (clonedDoc: Document, clonedEl: HTMLElement) => {
      // 1. คัดลอก CSS Variables และฟอนต์หลักไปยัง html/body ของ iframe จำลอง
      clonedDoc.documentElement.className = sourceDoc.documentElement.className;
      clonedDoc.body.className = sourceDoc.body.className;
      for (const v of fontVars) {
        const val = rootCs.getPropertyValue(v) || bodyCs.getPropertyValue(v);
        if (val) {
          clonedDoc.documentElement.style.setProperty(v, val);
          clonedDoc.body.style.setProperty(v, val);
        }
      }
      clonedDoc.documentElement.setAttribute("data-theme", "light");
      clonedDoc.documentElement.style.colorScheme = "light";
      clonedDoc.documentElement.style.background = options?.backgroundColor ?? "#FFFFFF";
      clonedDoc.documentElement.style.margin = "0";
      clonedDoc.documentElement.style.padding = "0";

      // 2. แทนที่ <link rel="stylesheet"> ภายนอกด้วย <style> ที่ดึงจากหน่วยความจำของแท็บปัจจุบันโดยตรง
      const externalLinks = Array.from(clonedDoc.querySelectorAll('link[rel="stylesheet"]'));
      for (const link of externalLinks) {
        link.parentNode?.removeChild(link);
      }
      if (cssChunks.length > 0) {
        const inlineStyle = clonedDoc.createElement("style");
        inlineStyle.setAttribute("data-captured-live-css", "true");
        inlineStyle.textContent = cssChunks.join("\n");
        clonedDoc.head.appendChild(inlineStyle);
      }

      // 3. Bake สไตล์ที่คำนวณจริงจากหน้าจอลงบนโหนดทุกตัวของการ์ด เพื่อการันตีว่าเหมือนหน้าจอก่อนกดปุ่ม 100%
      bakeEssentialComputedStyles(liveElement, clonedEl, sourceWin);

      // 4. ย้ายการ์ดออกจาก Modal Scroll Container มาวางที่ (0, 0) ของ body โดยตรง
      clonedDoc.body.innerHTML = "";
      clonedDoc.body.style.margin = "0";
      clonedDoc.body.style.padding = "0";
      clonedDoc.body.style.background = options?.backgroundColor ?? "#FFFFFF";
      clonedDoc.body.style.fontFamily = cardCs.fontFamily || bodyCs.fontFamily;
      clonedDoc.body.style.width = `${exactWidth}px`;
      clonedDoc.body.style.height = "auto";
      clonedDoc.body.style.overflow = "visible";

      clonedEl.style.width = `${exactWidth}px`;
      clonedEl.style.minWidth = `${exactWidth}px`;
      clonedEl.style.maxWidth = `${exactWidth}px`;
      clonedEl.style.height = "auto";
      clonedEl.style.maxHeight = "none";
      clonedEl.style.margin = "0";
      clonedEl.style.boxShadow = "none";

      clonedDoc.body.appendChild(clonedEl);

      // 5. รอให้ฟอนต์ใน iframe จำลองพร้อมก่อนวัดขนาดและวาดลง Canvas
      if (clonedDoc.fonts?.ready) {
        try {
          await clonedDoc.fonts.ready;
        } catch {}
      }
      const clonedWin = clonedDoc.defaultView;
      if (clonedWin && typeof clonedWin.requestAnimationFrame === "function") {
        await new Promise<void>((resolve) =>
          clonedWin.requestAnimationFrame(() => resolve())
        );
      }
    },
  });
}
