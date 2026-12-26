import { NewsroomPostRecord } from "./newsroomStore";

export interface ScoutedStiArticle {
  sourceName: string;
  sourceUrl: string;
  title: string;
  summary: string;
  fullBodyExcerpt: string;
  imageUrl: string;
  imageBuffer: Buffer;
  imageMimeType: string;
  photoCredit: string;
  publishedAt?: string;
  buzzScore: number;
}

interface FeedSource {
  name: string;
  creditLabel: string;
  url: string;
  priorityBoost: number;
}

const TRUSTED_GLOBAL_STI_FEEDS: FeedSource[] = [
  {
    name: "MIT News (Massachusetts Institute of Technology)",
    creditLabel: "MIT News",
    url: "https://news.mit.edu/rss/research",
    priorityBoost: 25,
  },
  {
    name: "MIT News — Robotics & AI",
    creditLabel: "MIT News",
    url: "https://news.mit.edu/rss/topic/robotics",
    priorityBoost: 26,
  },
  {
    name: "MIT News — Artificial Intelligence",
    creditLabel: "MIT News",
    url: "https://news.mit.edu/rss/topic/artificial-intelligence2",
    priorityBoost: 24,
  },
  {
    name: "MIT Technology Review",
    creditLabel: "MIT Technology Review",
    url: "https://www.technologyreview.com/feed/",
    priorityBoost: 24,
  },
  {
    name: "NASA Science & Innovation",
    creditLabel: "NASA",
    url: "https://www.nasa.gov/news-release/feed/",
    priorityBoost: 22,
  },
  {
    name: "ScienceDaily — Emerging Technology",
    creditLabel: "ScienceDaily",
    url: "https://www.sciencedaily.com/rss/top/technology.xml",
    priorityBoost: 18,
  },
  {
    name: "Ars Technica — Science & Future Tech",
    creditLabel: "Ars Technica",
    url: "https://feeds.arstechnica.com/arstechnica/science",
    priorityBoost: 18,
  },
];

const HIGH_INTEREST_KEYWORDS = [
  "robot",
  "ai ",
  "artificial intelligence",
  "quantum",
  "battery",
  "solar",
  "clean energy",
  "plastic",
  "recycle",
  "biotech",
  "cancer",
  "brain",
  "medical",
  "wearable",
  "sensor",
  "drone",
  "space",
  "mars",
  "moon",
  "material",
  "3d print",
  "nanofiber",
  "chip",
  "semiconductor",
  "fusion",
  "climate",
  "carbon",
  "food",
  "protein",
  "gene",
  "autonomous",
];

const EXCLUDED_TOPIC_KEYWORDS = [
  "lawsuit",
  "union",
  "wage inequality",
  "murder",
  "election",
  "partisan",
  "obituary",
  "named head of",
  "appointed",
  "music ensemble",
  "vulnerability",
  "ransomware",
  "podcast",
  "newsletter",
];

// Signatures embedded in C2PA / IPTC / EXIF of AI-generated synthetic images
const AI_IMAGE_METADATA_MARKERS = [
  "trainedalgorithmicmedia",
  "compositewithtrainedalgorithmicmedia",
  "midjourney",
  "dall-e",
  "dalle",
  "firefly",
  "stable diffusion",
  "stablediffusion",
  "imagen",
  "synthid",
  "openai",
];

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function stripTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

function normalizeFingerprint(text: string): string {
  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function isDuplicateStory(
  url: string,
  title: string,
  existingPosts: NewsroomPostRecord[],
  extraExcludedUrls: string[] = []
): boolean {
  const cleanUrl = url.split("?")[0].replace(/\/$/, "").toLowerCase();
  if (
    extraExcludedUrls.some(
      (u) => u.split("?")[0].replace(/\/$/, "").toLowerCase() === cleanUrl
    )
  ) {
    return true;
  }

  const candTokens = new Set(
    normalizeFingerprint(title)
      .split(" ")
      .filter((w) => w.length >= 4)
  );

  for (const p of existingPosts) {
    const prevUrl = (p.sourceUrl || "")
      .split("?")[0]
      .replace(/\/$/, "")
      .toLowerCase();
    if (prevUrl && prevUrl === cleanUrl) return true;

    const prevTokens = normalizeFingerprint(p.sourceTitle || "")
      .split(" ")
      .filter((w) => w.length >= 4);
    if (candTokens.size >= 4 && prevTokens.length >= 4) {
      let overlap = 0;
      for (const t of prevTokens) {
        if (candTokens.has(t)) overlap++;
      }
      if (overlap / Math.min(candTokens.size, prevTokens.length) >= 0.65) {
        return true;
      }
    }
  }
  return false;
}

function parseRssItems(xml: string): Array<{
  title: string;
  link: string;
  description: string;
  pubDate: string;
  enclosureImg: string;
}> {
  const items: Array<{
    title: string;
    link: string;
    description: string;
    pubDate: string;
    enclosureImg: string;
  }> = [];

  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    const extractTag = (tag: string) => {
      const m = new RegExp(
        `<${tag}[^>]*>(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([\\s\\S]*?))<\\/${tag}>`,
        "i"
      ).exec(block);
      return decodeHtmlEntities((m?.[1] ?? m?.[2] ?? "").trim());
    };

    const title = stripTags(extractTag("title"));
    const link = extractTag("link").replace(/\s+/g, "");
    const description = stripTags(extractTag("description"));
    const pubDate = extractTag("pubDate");

    let enclosureImg = "";
    const encMatch =
      /<(?:enclosure|media:content|media:thumbnail)\b[^>]*url=["']([^"']+)["']/i.exec(
        block
      );
    if (encMatch?.[1]) {
      enclosureImg = decodeHtmlEntities(encMatch[1]);
    }

    if (title && link.startsWith("http")) {
      items.push({ title, link, description, pubDate, enclosureImg });
    }
  }
  return items;
}

function computeBuzzScore(
  title: string,
  description: string,
  pubDate: string,
  priorityBoost: number
): number {
  const text = `${title} ${description}`.toLowerCase();
  for (const bad of EXCLUDED_TOPIC_KEYWORDS) {
    if (text.includes(bad)) return -100;
  }

  let score = priorityBoost;
  for (const kw of HIGH_INTEREST_KEYWORDS) {
    if (text.includes(kw)) score += 9;
  }

  // Prefer fresh news from the last 1-7 days
  if (pubDate) {
    const ts = Date.parse(pubDate);
    if (!Number.isNaN(ts)) {
      const ageHours = Math.max(0, (Date.now() - ts) / 3600000);
      if (ageHours <= 36) score += 22;
      else if (ageHours <= 96) score += 14;
      else if (ageHours <= 240) score += 6;
      else score -= 12;
    }
  }

  return score;
}

/**
 * Verifies image is a genuine high-res press photograph (JPEG/PNG >= 28 KB)
 * and contains ZERO C2PA / IPTC generative-AI metadata tags.
 */
export async function fetchAndVerifyRealPressPhoto(imageUrl: string): Promise<{
  ok: boolean;
  buffer?: Buffer;
  mimeType?: string;
  reason?: string;
}> {
  try {
    if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) {
      return { ok: false, reason: "Invalid image URL" };
    }
    if (/\.(svg|gif|ico)(\?|$)/i.test(imageUrl)) {
      return { ok: false, reason: "Vector/GIF skipped (requires real photo)" };
    }

    const res = await fetch(imageUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; STePNewsroomEditorialScout/1.0)",
        Accept: "image/jpeg,image/png,image/webp,image/*;q=0.8",
      },
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) {
      return { ok: false, reason: `HTTP ${res.status}` };
    }

    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (
      !contentType.includes("jpeg") &&
      !contentType.includes("jpg") &&
      !contentType.includes("png") &&
      !contentType.includes("webp")
    ) {
      return { ok: false, reason: `Unsupported mime: ${contentType}` };
    }

    const arrayBuf = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);

    // Reject low-resolution thumbnails
    if (buffer.byteLength < 28 * 1024) {
      return { ok: false, reason: "Image too small (< 28 KB)" };
    }

    // Inspect EXIF / XMP / C2PA header window (first 64 KB) for generative-AI tags
    const headerAscii = buffer
      .subarray(0, Math.min(65536, buffer.byteLength))
      .toString("latin1")
      .toLowerCase();
    for (const marker of AI_IMAGE_METADATA_MARKERS) {
      if (headerAscii.includes(marker)) {
        return {
          ok: false,
          reason: `Rejected synthetic AI image metadata (${marker})`,
        };
      }
    }

    const mimeType = contentType.includes("png")
      ? "image/png"
      : contentType.includes("webp")
      ? "image/webp"
      : "image/jpeg";

    return { ok: true, buffer, mimeType };
  } catch (err: any) {
    return { ok: false, reason: err?.message || "Photo fetch error" };
  }
}

async function enrichArticleAndVerifyPhoto(candidate: {
  source: FeedSource;
  title: string;
  link: string;
  description: string;
  pubDate: string;
  enclosureImg: string;
  buzzScore: number;
}): Promise<ScoutedStiArticle | null> {
  try {
    const res = await fetch(candidate.link, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const html = await res.text();

    const extractMeta = (prop: string) => {
      const m1 = new RegExp(
        `<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`,
        "i"
      ).exec(html);
      if (m1?.[1]) return decodeHtmlEntities(m1[1]);
      const m2 = new RegExp(
        `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`,
        "i"
      ).exec(html);
      return m2?.[1] ? decodeHtmlEntities(m2[1]) : "";
    };

    let ogImage =
      extractMeta("og:image") ||
      extractMeta("twitter:image") ||
      candidate.enclosureImg;
    if (ogImage && ogImage.startsWith("/")) {
      const u = new URL(candidate.link);
      ogImage = `${u.origin}${ogImage}`;
    }

    if (!ogImage) return null;

    // Filter out generic site logo cards
    if (/logo|default-share|placeholder|avatar/i.test(ogImage)) {
      return null;
    }

    const photoCheck = await fetchAndVerifyRealPressPhoto(ogImage);
    if (!photoCheck.ok || !photoCheck.buffer || !photoCheck.mimeType) {
      return null;
    }

    const ogDesc = extractMeta("og:description") || candidate.description;

    // Extract clean paragraph excerpts from article body for grounded factual writing
    const paragraphs: string[] = [];
    const pRegex = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
    let pm: RegExpExecArray | null;
    while ((pm = pRegex.exec(html)) !== null && paragraphs.length < 8) {
      const txt = stripTags(pm[1]);
      if (
        txt.length >= 70 &&
        !/cookie|subscribe|newsletter|copyright|all rights reserved/i.test(txt)
      ) {
        paragraphs.push(txt);
      }
    }

    const fullBodyExcerpt = paragraphs.join("\n").slice(0, 2600) || ogDesc;

    return {
      sourceName: candidate.source.name,
      sourceUrl: candidate.link,
      title: candidate.title,
      summary: ogDesc || candidate.description,
      fullBodyExcerpt,
      imageUrl: ogImage,
      imageBuffer: photoCheck.buffer,
      imageMimeType: photoCheck.mimeType,
      photoCredit: candidate.source.creditLabel,
      publishedAt: candidate.pubDate,
      buzzScore: candidate.buzzScore,
    };
  } catch {
    return null;
  }
}

export async function scoutTopGlobalStiStory(options: {
  existingPosts: NewsroomPostRecord[];
  excludeUrls?: string[];
  preferredTopicHint?: string;
}): Promise<ScoutedStiArticle> {
  const feedResults = await Promise.allSettled(
    TRUSTED_GLOBAL_STI_FEEDS.map(async (source) => {
      const res = await fetch(source.url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; STePNewsroomScout/1.0)",
        },
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) return [];
      const xml = await res.text();
      return parseRssItems(xml)
        .slice(0, 10)
        .map((item) => ({
          source,
          ...item,
          buzzScore: computeBuzzScore(
            item.title,
            item.description,
            item.pubDate,
            source.priorityBoost
          ),
        }));
    })
  );

  const rawCandidates: Array<{
    source: FeedSource;
    title: string;
    link: string;
    description: string;
    pubDate: string;
    enclosureImg: string;
    buzzScore: number;
  }> = [];

  for (const r of feedResults) {
    if (r.status === "fulfilled") {
      rawCandidates.push(...r.value);
    }
  }

  const hint = (options.preferredTopicHint || "").trim().toLowerCase();
  const filtered = rawCandidates
    .filter(
      (c) =>
        c.buzzScore > 0 &&
        !isDuplicateStory(
          c.link,
          c.title,
          options.existingPosts,
          options.excludeUrls || []
        )
    )
    .map((c) => {
      if (
        hint &&
        `${c.title} ${c.description}`.toLowerCase().includes(hint)
      ) {
        return { ...c, buzzScore: c.buzzScore + 40 };
      }
      return c;
    })
    .sort((a, b) => b.buzzScore - a.buzzScore);

  // Test top ranked candidates in order until one passes the Real-Photo Authenticity Gate
  for (const cand of filtered.slice(0, 14)) {
    const enriched = await enrichArticleAndVerifyPhoto(cand);
    if (enriched) {
      return enriched;
    }
  }

  throw new Error(
    "ไม่พบข่าววิทยาศาสตร์/เทคโนโลยีใหม่ที่มีภาพถ่ายข่าวจริงผ่านเกณฑ์ในรอบนี้ กรุณาลองใหม่อีกครั้ง"
  );
}
