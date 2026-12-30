import {
  ContentPillarKey,
  LearnedEngagementWeights,
  NewsroomPostRecord,
  NewsroomSlot,
  SeenStoryFingerprint,
  loadEngagementWeights,
  loadPermanentSeenStories,
} from "./newsroomStore";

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
  slot: NewsroomSlot;
  pillar: ContentPillarKey;
}

interface FeedSource {
  name: string;
  creditLabel: string;
  url: string;
  priorityBoost: number;
  pillars: ContentPillarKey[];
}

// 18+ Live-Verified Primary & Tier-1 Global Sources (Zero NIA • Zero Secondary Thai Media)
const VERIFIED_PRIMARY_FEEDS: FeedSource[] = [
  // --- MORNING GLOBAL VIRAL STI SOURCES ---
  {
    name: "MIT News (Massachusetts Institute of Technology)",
    creditLabel: "MIT News",
    url: "https://news.mit.edu/rss/research",
    priorityBoost: 24,
    pillars: ["global_viral_sti", "agritech_value", "cosmetic_health_food"],
  },
  {
    name: "MIT News — AI & Robotics",
    creditLabel: "MIT News",
    url: "https://news.mit.edu/rss/topic/artificial-intelligence2",
    priorityBoost: 24,
    pillars: ["global_viral_sti"],
  },
  {
    name: "Harvard Gazette (Harvard University)",
    creditLabel: "Harvard University",
    url: "https://news.harvard.edu/gazette/section/science-technology/feed/",
    priorityBoost: 25,
    pillars: ["global_viral_sti", "cosmetic_health_food"],
  },
  {
    name: "UC Berkeley Research News",
    creditLabel: "UC Berkeley",
    url: "https://news.berkeley.edu/feed/",
    priorityBoost: 24,
    pillars: ["global_viral_sti", "agritech_value"],
  },
  {
    name: "NASA Science & Innovation",
    creditLabel: "NASA",
    url: "https://www.nasa.gov/news-release/feed/",
    priorityBoost: 23,
    pillars: ["global_viral_sti"],
  },
  {
    name: "BBC Science & Environment",
    creditLabel: "BBC Science",
    url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml",
    priorityBoost: 24,
    pillars: ["global_viral_sti", "regional_economy"],
  },
  {
    name: "IEEE Spectrum",
    creditLabel: "IEEE Spectrum",
    url: "https://spectrum.ieee.org/feeds/feed.rss",
    priorityBoost: 24,
    pillars: ["global_viral_sti"],
  },
  {
    name: "Wired — Science & Future Tech",
    creditLabel: "Wired",
    url: "https://www.wired.com/feed/category/science/latest/rss",
    priorityBoost: 24,
    pillars: ["global_viral_sti"],
  },
  {
    name: "The Verge — Science & Emerging Tech",
    creditLabel: "The Verge",
    url: "https://www.theverge.com/rss/index.xml",
    priorityBoost: 22,
    pillars: ["global_viral_sti"],
  },
  {
    name: "TechCrunch — Global Innovation",
    creditLabel: "TechCrunch",
    url: "https://techcrunch.com/feed/",
    priorityBoost: 22,
    pillars: ["global_viral_sti"],
  },
  {
    name: "Ars Technica — Science",
    creditLabel: "Ars Technica",
    url: "https://feeds.arstechnica.com/arstechnica/science",
    priorityBoost: 22,
    pillars: ["global_viral_sti"],
  },
  {
    name: "Singularity Hub",
    creditLabel: "Singularity Hub",
    url: "https://singularityhub.com/feed/",
    priorityBoost: 23,
    pillars: ["global_viral_sti"],
  },
  {
    name: "ScienceDaily — Emerging Technology",
    creditLabel: "ScienceDaily",
    url: "https://www.sciencedaily.com/rss/top/technology.xml",
    priorityBoost: 22,
    pillars: ["global_viral_sti"],
  },
  {
    name: "Phys.org — Global Research Spotlight",
    creditLabel: "Phys.org",
    url: "https://phys.org/rss-feed/breaking/",
    priorityBoost: 22,
    pillars: ["global_viral_sti", "agritech_value"],
  },

  // --- EVENING PILLAR 1: COSMETIC, WELLNESS, HERBAL EXTRACTS & FUTURE FOOD ---
  {
    name: "NutraIngredients — Botanical, Skin & Nutrition Science",
    creditLabel: "NutraIngredients",
    url: "https://www.nutraingredients.com/arc/outboundfeeds/rss/",
    priorityBoost: 28,
    pillars: ["cosmetic_health_food"],
  },
  {
    name: "FoodNavigator — Future Food & Clean Ingredients",
    creditLabel: "FoodNavigator",
    url: "https://www.foodnavigator.com/arc/outboundfeeds/rss/",
    priorityBoost: 27,
    pillars: ["cosmetic_health_food", "agritech_value"],
  },
  {
    name: "ScienceDaily — Health, Skin & Longevity Research",
    creditLabel: "ScienceDaily Health",
    url: "https://www.sciencedaily.com/rss/top/health.xml",
    priorityBoost: 25,
    pillars: ["cosmetic_health_food"],
  },
  {
    name: "MedicalXpress — Preventive Health & Bio-Innovation",
    creditLabel: "MedicalXpress",
    url: "https://medicalxpress.com/rss-feed/breaking/",
    priorityBoost: 23,
    pillars: ["global_viral_sti"],
  },

  // --- EVENING PILLAR 2: SMART AGRITECH & LOCAL CROP VALUE-ADD ---
  {
    name: "ScienceDaily — Agriculture, Plants & Sustainable Food",
    creditLabel: "ScienceDaily Agriculture",
    url: "https://www.sciencedaily.com/rss/plants_animals/agriculture_and_food.xml",
    priorityBoost: 28,
    pillars: ["agritech_value"],
  },

  // --- EVENING PILLAR 3 & 4: REGIONAL ECONOMY, MARKET STRATEGY & STARTUP PLAYBOOK ---
  {
    name: "MIT Sloan Management Review",
    creditLabel: "MIT Sloan Management Review",
    url: "https://sloanreview.mit.edu/feed/",
    priorityBoost: 28,
    pillars: ["regional_economy", "startup_playbook"],
  },
  {
    name: "Fast Company — Innovation & Business Design",
    creditLabel: "Fast Company",
    url: "https://www.fastcompany.com/technology/rss",
    priorityBoost: 26,
    pillars: ["regional_economy", "startup_playbook", "global_viral_sti"],
  },
  {
    name: "Entrepreneur — Practical Business & Growth Strategy",
    creditLabel: "Entrepreneur",
    url: "https://www.entrepreneur.com/latest.rss",
    priorityBoost: 27,
    pillars: ["startup_playbook", "regional_economy"],
  },
  {
    name: "Inc. — Startup & SME Playbook",
    creditLabel: "Inc.",
    url: "https://www.inc.com/rss/",
    priorityBoost: 26,
    pillars: ["startup_playbook", "regional_economy"],
  },
  {
    name: "TechCrunch — Startups & Business Models",
    creditLabel: "TechCrunch Startups",
    url: "https://techcrunch.com/category/startups/feed/",
    priorityBoost: 25,
    pillars: ["startup_playbook"],
  },
];

// STRICT BLACKLIST: Block competitor funding agencies (NIA) and secondary Thai news aggregators 100%
const COMPETITOR_AND_SECONDARY_BLACKLIST = [
  "nia.or.th",
  "national innovation agency",
  "สำนักงานนวัตกรรมแห่งชาติ",
  "techsauce.co",
  "salika.co",
  "thestandard.co",
  "brandinside.asia",
  "cea.or.th",
  "depa.or.th",
];

const VIRAL_HUMAN_INTEREST_KEYWORDS = [
  "breakthrough",
  "first-ever",
  "world's first",
  "100 times",
  "10 times",
  "robot",
  "ai ",
  "artificial intelligence",
  "battery",
  "solar",
  "plastic",
  "recycle",
  "upcycl",
  "skin",
  "anti-aging",
  "collagen",
  "cosmetic",
  "botanical",
  "extract",
  "herbal",
  "probiotic",
  "gut",
  "longevity",
  "sleep",
  "brain",
  "protein",
  "coffee",
  "cocoa",
  "crop",
  "farm",
  "fertilizer",
  "drought",
  "soil",
  "packaging",
  "startup",
  "customer",
  "pricing",
  "brand",
  "small business",
  "wellness",
  "tourism",
  "sustainable",
];

const EXCLUDED_TOPIC_KEYWORDS = [
  "lawsuit",
  "union",
  "wage inequality",
  "murder",
  "shooting",
  "election",
  "partisan",
  "senate",
  "trump",
  "biden",
  "obituary",
  "named head of",
  "appointed dean",
  "music ensemble",
  "vulnerability",
  "ransomware",
  "podcast",
  "newsletter",
  "crossword",
  "horoscope",
  "deal alert",
  "promo code",
  "three stories",
  "weekly roundup",
  "news roundup",
  "in brief",
  "what’s next for",
  "what's next for",
  "predictions for",
];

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
];

const STOPWORDS = new Set([
  "that",
  "this",
  "with",
  "from",
  "into",
  "your",
  "have",
  "more",
  "than",
  "could",
  "would",
  "their",
  "about",
  "scientists",
  "researchers",
  "engineers",
  "study",
  "shows",
  "finds",
  "using",
  "make",
  "new",
  "how",
  "what",
  "when",
  "where",
  "why",
]);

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

function extractCoreTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w));
}

/**
 * 3-Layer Zero-Duplicate Guard:
 * Checks URL + Cross-Outlet Semantic Entity Overlap against BOTH active queue and permanent 1,200-story ledger.
 */
function isDuplicateStoryPermanent(
  url: string,
  title: string,
  existingPosts: NewsroomPostRecord[],
  permanentSeen: SeenStoryFingerprint[],
  extraExcludedUrls: string[] = []
): boolean {
  const cleanUrl = url.split("?")[0].replace(/\/$/, "").toLowerCase();

  for (const ex of extraExcludedUrls) {
    if (ex.split("?")[0].replace(/\/$/, "").toLowerCase() === cleanUrl) {
      return true;
    }
  }

  const allHistory: Array<{ url: string; title: string }> = [
    ...existingPosts.map((p) => ({ url: p.sourceUrl, title: p.sourceTitle })),
    ...permanentSeen.map((s) => ({ url: s.url, title: s.title })),
  ];

  const candTokens = new Set(extractCoreTokens(title));

  for (const prev of allHistory) {
    const prevUrl = (prev.url || "")
      .split("?")[0]
      .replace(/\/$/, "")
      .toLowerCase();
    if (prevUrl && prevUrl === cleanUrl) return true;

    const prevTokens = extractCoreTokens(prev.title || "");
    if (candTokens.size >= 3 && prevTokens.length >= 3) {
      let overlap = 0;
      for (const t of prevTokens) {
        if (candTokens.has(t)) overlap++;
      }
      const ratio = overlap / Math.min(candTokens.size, prevTokens.length);
      if (ratio >= 0.52 || overlap >= 4) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Supports both RSS 2.0 (<item>) and Atom (<entry>) feeds cleanly
 */
function parseFeedItems(xml: string): Array<{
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

  const blockRegex = /<(?:item|entry)\b[^>]*>([\s\S]*?)<\/(?:item|entry)>/gi;
  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(xml)) !== null) {
    const block = match[1];
    const extractTag = (tag: string) => {
      const m = new RegExp(
        `<${tag}[^>]*>(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([\\s\\S]*?))<\\/${tag}>`,
        "i"
      ).exec(block);
      return decodeHtmlEntities((m?.[1] ?? m?.[2] ?? "").trim());
    };

    const title = stripTags(extractTag("title"));
    let link = extractTag("link").replace(/\s+/g, "");
    if (!link || !link.startsWith("http")) {
      const atomLink =
        /<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i.exec(
          block
        ) || /<link\b[^>]*href=["']([^"']+)["']/i.exec(block);
      if (atomLink?.[1]) link = decodeHtmlEntities(atomLink[1].trim());
    }

    const description = stripTags(
      extractTag("description") || extractTag("summary") || extractTag("content")
    );
    const pubDate =
      extractTag("pubDate") || extractTag("published") || extractTag("updated");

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

function computeViralAndPillarScore(params: {
  title: string;
  description: string;
  link: string;
  pubDate: string;
  source: FeedSource;
  pillar: ContentPillarKey;
  recentSourceCredits: string[];
  engagementWeights: LearnedEngagementWeights;
}): number {
  const fullLower =
    `${params.title} ${params.description} ${params.link}`.toLowerCase();

  // Hard block competitors (NIA) & secondary Thai aggregators
  for (const blocked of COMPETITOR_AND_SECONDARY_BLACKLIST) {
    if (fullLower.includes(blocked)) return -999;
  }

  for (const bad of EXCLUDED_TOPIC_KEYWORDS) {
    if (fullLower.includes(bad)) return -500;
  }

  let score = params.source.priorityBoost;

  // Source Diversity Cooldown: heavily penalize outlets used in the most recent posts!
  const lastIdx = params.recentSourceCredits.findIndex(
    (c) => c.toLowerCase() === params.source.creditLabel.toLowerCase()
  );
  if (lastIdx === 0) score -= 75; // Never repeat same outlet back-to-back if alternatives exist
  else if (lastIdx === 1) score -= 45;
  else if (lastIdx === 2) score -= 25;

  // Viral Human-Interest Boost
  for (const kw of VIRAL_HUMAN_INTEREST_KEYWORDS) {
    if (fullLower.includes(kw)) score += 7;
  }

  // Clinical/hospital pathology guard: keep disease/oncology/surgery breakthroughs in Morning global_viral_sti,
  // never in Evening practical SME/consumer product pillars!
  const isClinicalDiseaseStory =
    /\b(cancer|tumor|tumour|leukemia|chemotherapy|immunotherapy|oncology|alzheimer|parkinson|schizophrenia|stroke|heart failure|surgery|surgical|hospital|mortality|sepsis|transplant|gene therapy|carcinoma)\b/i.test(
      fullLower
    );
  if (params.pillar !== "global_viral_sti" && isClinicalDiseaseStory) {
    score -= 260;
  }

  // Pillar-specific topical alignment boost
  if (
    params.pillar === "cosmetic_health_food" &&
    /skin|cosmetic|collagen|extract|botanical|protein|gut|probiotic|vitamin|aging|food|wellness|nutrition|supplement|antioxidant|beverage/i.test(
      fullLower
    )
  ) {
    score += 24;
  } else if (
    params.pillar === "agritech_value" &&
    /crop|farm|plant|soil|coffee|waste|bio|water|harvest|seed|food|packaging/i.test(
      fullLower
    )
  ) {
    score += 22;
  } else if (
    params.pillar === "regional_economy" &&
    /consumer|economy|market|sustainable|tourism|wellness|trade|retail|growth|hospitality|local/i.test(
      fullLower
    )
  ) {
    score += 20;
  } else if (
    params.pillar === "startup_playbook" &&
    /founder|startup|customer|pricing|brand|strategy|productivity|business|team|sales/i.test(
      fullLower
    )
  ) {
    score += 20;
  }

  // Self-Learning Engagement Boost from real cmustep FB & IG analytics!
  const pillarBonus = params.engagementWeights.pillarBoosts?.[params.pillar] || 0;
  score += pillarBonus;
  for (const [kw, bonus] of Object.entries(
    params.engagementWeights.keywordBoosts || {}
  )) {
    if (fullLower.includes(kw)) score += Math.min(15, bonus);
  }

  // Freshness Boost
  if (params.pubDate) {
    const ts = Date.parse(params.pubDate);
    if (!Number.isNaN(ts)) {
      const ageHours = Math.max(0, (Date.now() - ts) / 3600000);
      if (ageHours <= 36) score += 24;
      else if (ageHours <= 96) score += 15;
      else if (ageHours <= 240) score += 6;
      else score -= 15;
    }
  }

  return score;
}

function extractCleanArticleParagraphsFromHtml(html: string, maxCount = 12): string[] {
  const articleScope =
    /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html)?.[1] ||
    /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html)?.[1] ||
    html;

  const paragraphs: string[] = [];
  const pRegex = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let pm: RegExpExecArray | null;
  while ((pm = pRegex.exec(articleScope)) !== null && paragraphs.length < maxCount) {
    const txt = stripTags(pm[1]);
    if (
      txt.length >= 70 &&
      !/cookie|subscribe|newsletter|copyright|all rights reserved|sign up for/i.test(
        txt
      )
    ) {
      paragraphs.push(txt);
    }
  }
  return paragraphs;
}

export async function fetchArticleFullBodyExcerpt(
  sourceUrl: string,
  fallbackSummary = ""
): Promise<string> {
  if (!sourceUrl || !/^https?:\/\//i.test(sourceUrl)) return fallbackSummary;
  try {
    const res = await fetch(sourceUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return fallbackSummary;
    const html = await res.text();
    const paragraphs = extractCleanArticleParagraphsFromHtml(html, 12);
    return paragraphs.join("\n").slice(0, 3800) || fallbackSummary;
  } catch {
    return fallbackSummary;
  }
}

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
      return { ok: false, reason: "Vector/GIF skipped" };
    }

    const res = await fetch(imageUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36",
        Accept: "image/jpeg,image/png,image/webp,image/*;q=0.8",
      },
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };

    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (
      !contentType.includes("jpeg") &&
      !contentType.includes("jpg") &&
      !contentType.includes("png") &&
      !contentType.includes("webp")
    ) {
      return { ok: false, reason: `Unsupported mime: ${contentType}` };
    }

    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.byteLength < 30 * 1024) {
      return { ok: false, reason: "Image too small (< 30 KB)" };
    }

    const headerAscii = buffer
      .subarray(0, Math.min(65536, buffer.byteLength))
      .toString("latin1")
      .toLowerCase();
    for (const marker of AI_IMAGE_METADATA_MARKERS) {
      if (headerAscii.includes(marker)) {
        return { ok: false, reason: `Rejected AI image metadata (${marker})` };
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

async function enrichArticleAndVerifyPhoto(
  candidate: {
    source: FeedSource;
    title: string;
    link: string;
    description: string;
    pubDate: string;
    enclosureImg: string;
    buzzScore: number;
  },
  slot: NewsroomSlot,
  pillar: ContentPillarKey
): Promise<ScoutedStiArticle | null> {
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
    // Unwrap pre-cropped RebelMouse/IEEE media-library social banners (&height=600&coordinates=...) to get the full uncropped master photograph!
    if (ogImage && /media-library\/image\.jpg\?id=\d+/i.test(ogImage)) {
      try {
        const imgU = new URL(ogImage);
        imgU.searchParams.delete("height");
        imgU.searchParams.delete("coordinates");
        ogImage = imgU.toString();
      } catch {}
    }

    if (!ogImage || /logo|default-share|placeholder|avatar|icon/i.test(ogImage)) {
      return null;
    }

    const photoCheck = await fetchAndVerifyRealPressPhoto(ogImage);
    if (!photoCheck.ok || !photoCheck.buffer || !photoCheck.mimeType) {
      return null;
    }

    const ogDesc = extractMeta("og:description") || candidate.description;
    const paragraphs = extractCleanArticleParagraphsFromHtml(html, 10);

    const fullBodyExcerpt = paragraphs.join("\n").slice(0, 3600) || ogDesc;

    // Strip noisy UTM / RSS tracking parameters so source URLs are clean and professional
    let cleanSourceUrl = candidate.link;
    try {
      const parsedUrl = new URL(candidate.link);
      Array.from(parsedUrl.searchParams.keys()).forEach((k) => {
        if (/^(?:utm_|amp;utm_|partner$|rss$)/i.test(k)) {
          parsedUrl.searchParams.delete(k);
        }
      });
      cleanSourceUrl = parsedUrl.toString();
    } catch {}

    return {
      sourceName: candidate.source.name,
      sourceUrl: cleanSourceUrl,
      title: candidate.title,
      summary: ogDesc || candidate.description,
      fullBodyExcerpt,
      imageUrl: ogImage,
      imageBuffer: photoCheck.buffer,
      imageMimeType: photoCheck.mimeType,
      photoCredit: candidate.source.creditLabel,
      publishedAt: candidate.pubDate,
      buzzScore: candidate.buzzScore,
      slot,
      pillar,
    };
  } catch {
    return null;
  }
}

export async function scoutTopGlobalStiStory(options: {
  existingPosts: NewsroomPostRecord[];
  slot?: NewsroomSlot;
  pillar?: ContentPillarKey;
  excludeUrls?: string[];
  excludeSourceCredits?: string[];
  preferredTopicHint?: string;
}): Promise<ScoutedStiArticle> {
  const slot: NewsroomSlot = options.slot || "morning";
  const pillar: ContentPillarKey =
    options.pillar ||
    (slot === "morning" ? "global_viral_sti" : "cosmetic_health_food");

  const [permanentSeen, engagementWeights] = await Promise.all([
    loadPermanentSeenStories(),
    loadEngagementWeights(),
  ]);

  const recentSourceCredits = [
    ...(options.excludeSourceCredits || []),
    ...options.existingPosts
      .slice(0, 5)
      .map((p) => p.photoCredit || p.sourceName)
      .filter(Boolean),
  ];

  const eligibleFeeds = VERIFIED_PRIMARY_FEEDS.filter((f) =>
    f.pillars.includes(pillar)
  );

  const feedResults = await Promise.allSettled(
    eligibleFeeds.map(async (source) => {
      const res = await fetch(source.url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0",
        },
        signal: AbortSignal.timeout(8500),
      });
      if (!res.ok) return [];
      const xml = await res.text();
      return parseFeedItems(xml)
        .slice(0, 12)
        .map((item) => ({
          source,
          ...item,
          buzzScore: computeViralAndPillarScore({
            title: item.title,
            description: item.description,
            link: item.link,
            pubDate: item.pubDate,
            source,
            pillar,
            recentSourceCredits,
            engagementWeights,
          }),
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
        c.buzzScore > -50 &&
        !isDuplicateStoryPermanent(
          c.link,
          c.title,
          options.existingPosts,
          permanentSeen,
          options.excludeUrls || []
        )
    )
    .map((c) => {
      if (
        hint &&
        `${c.title} ${c.description}`.toLowerCase().includes(hint)
      ) {
        return { ...c, buzzScore: c.buzzScore + 50 };
      }
      return c;
    })
    .sort((a, b) => b.buzzScore - a.buzzScore);

  // Interleave top candidates across distinct sources so even fallback attempts prioritize diversity
  for (const cand of filtered.slice(0, 16)) {
    const enriched = await enrichArticleAndVerifyPhoto(cand, slot, pillar);
    if (enriched) {
      return enriched;
    }
  }

  throw new Error(
    "ไม่พบข่าวต้นน้ำใหม่ที่ไม่ซ้ำและมีภาพถ่ายจริงความละเอียดสูงในรอบนี้ กรุณาลองใหม่อีกครั้ง"
  );
}

/**
 * Scouts up to `count` (default 3) diverse, high-viral candidate topics from distinct primary sources
 * so the approver can choose the winning topic in Telegram BEFORE rendering artwork or voiceover!
 */
export async function scoutCandidateTopicOptions(options: {
  existingPosts: NewsroomPostRecord[];
  slot: NewsroomSlot;
  pillar: ContentPillarKey;
  count?: number;
  excludeUrls?: string[];
  isVideoReel?: boolean;
}): Promise<
  Array<{
    titleEn: string;
    summaryEn: string;
    sourceName: string;
    photoCredit: string;
    sourceUrl: string;
    imageUrl: string;
    pillar: ContentPillarKey;
  }>
> {
  const desired = Math.min(4, Math.max(2, options.count || 3));
  const [permanentSeen, engagementWeights] = await Promise.all([
    loadPermanentSeenStories(),
    loadEngagementWeights(),
  ]);

  // For Educational Video Reels (Health, Herbal, AgriTech, FoodTech, Smart Tech), combine the best life-touching pillars!
  const targetPillars: ContentPillarKey[] = options.isVideoReel
    ? ["cosmetic_health_food", "agritech_value", "global_viral_sti"]
    : [options.pillar];

  const eligibleFeeds = VERIFIED_PRIMARY_FEEDS.filter((f) =>
    f.pillars.some((p) => targetPillars.includes(p))
  );

  const feedResults = await Promise.allSettled(
    eligibleFeeds.map(async (source) => {
      const res = await fetch(source.url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0",
        },
        signal: AbortSignal.timeout(7500),
      });
      if (!res.ok) return [];
      const xml = await res.text();
      return parseFeedItems(xml)
        .slice(0, 8)
        .map((item) => {
          let bonus = 0;
          if (
            options.isVideoReel &&
            /\b(health|food|gut|herbal|plant|crop|farm|vitamin|protein|sleep|brain|longevity|nutrition|bee|coffee|skin|medical|diet|agriculture)\b/i.test(
              `${item.title} ${item.description}`
            )
          ) {
            bonus = 28;
          }
          return {
            source,
            ...item,
            buzzScore:
              computeViralAndPillarScore({
                title: item.title,
                description: item.description,
                link: item.link,
                pubDate: item.pubDate,
                source,
                pillar: options.pillar,
                recentSourceCredits: [],
                engagementWeights,
              }) + bonus,
          };
        });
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
    if (r.status === "fulfilled") rawCandidates.push(...r.value);
  }

  // Also exclude URLs already sitting in pending_topic_selection menus so simultaneous menus never offer duplicate choices!
  const pendingMenuUrls = options.existingPosts
    .filter((p) => p.status === "pending_topic_selection")
    .flatMap((p) => (p.topicCandidates || []).map((c) => c.sourceUrl));

  const allExcludedUrls = [...(options.excludeUrls || []), ...pendingMenuUrls];

  const sorted = rawCandidates
    .filter(
      (c) =>
        c.buzzScore > -50 &&
        !isDuplicateStoryPermanent(
          c.link,
          c.title,
          options.existingPosts,
          permanentSeen,
          allExcludedUrls
        )
    )
    .sort((a, b) => b.buzzScore - a.buzzScore);

  const picked: Array<{
    titleEn: string;
    summaryEn: string;
    sourceName: string;
    photoCredit: string;
    sourceUrl: string;
    imageUrl: string;
    pillar: ContentPillarKey;
  }> = [];
  const usedCredits = new Set<string>();

  // Pass 1: Prefer distinct primary news outlets across the 3 choices
  for (const cand of sorted.slice(0, 22)) {
    if (picked.length >= desired) break;
    if (
      usedCredits.has(cand.source.creditLabel.toLowerCase()) &&
      sorted.length > desired * 2
    ) {
      continue;
    }
    const enriched = await enrichArticleAndVerifyPhoto(
      cand,
      options.slot,
      options.pillar
    );
    if (enriched) {
      usedCredits.add(cand.source.creditLabel.toLowerCase());
      picked.push({
        titleEn: enriched.title,
        summaryEn: enriched.summary,
        sourceName: enriched.sourceName,
        photoCredit: enriched.photoCredit,
        sourceUrl: enriched.sourceUrl,
        imageUrl: enriched.imageUrl,
        pillar: options.pillar,
      });
    }
  }

  // Pass 2: Fill if needed without source restriction
  if (picked.length < desired) {
    for (const cand of sorted.slice(0, 22)) {
      if (picked.length >= desired) break;
      if (picked.some((p) => p.sourceUrl === cand.link.split("?")[0])) continue;
      const enriched = await enrichArticleAndVerifyPhoto(
        cand,
        options.slot,
        options.pillar
      );
      if (enriched) {
        picked.push({
          titleEn: enriched.title,
          summaryEn: enriched.summary,
          sourceName: enriched.sourceName,
          photoCredit: enriched.photoCredit,
          sourceUrl: enriched.sourceUrl,
          imageUrl: enriched.imageUrl,
          pillar: options.pillar,
        });
      }
    }
  }

  if (picked.length === 0) {
    throw new Error("ไม่พบหัวข้อข่าวใหม่ที่ไม่ซ้ำในรอบนี้ กรุณาลองอีกครั้ง");
  }
  return picked;
}

/**
 * Directly fetches and verifies a specific primary news URL (title, full body excerpt, and real press photograph).
 */
export async function scoutSpecificStiArticleByUrl(params: {
  url: string;
  slot: NewsroomSlot;
  pillar: ContentPillarKey;
  existingPosts?: NewsroomPostRecord[];
}): Promise<ScoutedStiArticle> {
  const cleanInputUrl = params.url.split("?")[0].trim();
  const host = new URL(cleanInputUrl).hostname.replace(/^www\./i, "");
  const matchedFeed = VERIFIED_PRIMARY_FEEDS.find((f) => {
    try {
      return new URL(f.url).hostname.replace(/^www\./i, "").includes(host);
    } catch {
      return false;
    }
  });

  const fallbackName = host.includes("fastcompany")
    ? "Fast Company"
    : host.includes("ieee.org")
    ? "IEEE Spectrum"
    : host.includes("mit.edu")
    ? "MIT News"
    : host.includes("sciencedaily")
    ? "ScienceDaily"
    : matchedFeed?.creditLabel || host;

  // 1. Try direct HTML fetch first
  try {
    const res = await fetch(cleanInputUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const html = await res.text();
      const titleMatch =
        /<meta[^>]+(?:property|name)=["']og:title["'][^>]+content=["']([^"']+)["']/i.exec(
          html
        ) ||
        /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']og:title["']/i.exec(
          html
        ) ||
        /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
      const extractedTitle = titleMatch?.[1]
        ? decodeHtmlEntities(stripTags(titleMatch[1]))
        : cleanInputUrl;

      const enriched = await enrichArticleAndVerifyPhoto(
        {
          source: matchedFeed || {
            name: fallbackName,
            creditLabel: fallbackName,
            url: cleanInputUrl,
            priorityBoost: 25,
            pillars: [params.pillar],
          },
          title: extractedTitle,
          link: cleanInputUrl,
          description: "",
          pubDate: new Date().toISOString(),
          enclosureImg: "",
          buzzScore: 95,
        },
        params.slot,
        params.pillar
      );
      if (enriched) return enriched;
    }
  } catch {}

  // 2. Fallback for publishers that block direct HTML scrape (e.g. Fast Company 403):
  //    Match against the publisher's RSS XML feed OR previously cached NewsroomPostRecord!
  const matchingFeeds = VERIFIED_PRIMARY_FEEDS.filter((f) => {
    try {
      return new URL(f.url).hostname.replace(/^www\./i, "").includes(host);
    } catch {
      return false;
    }
  });

  for (const feed of matchingFeeds) {
    try {
      const rssRes = await fetch(feed.url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0",
        },
        signal: AbortSignal.timeout(9000),
      });
      if (!rssRes.ok) continue;
      const xml = await rssRes.text();
      const items = parseFeedItems(xml);
      const hit = items.find((it) =>
        it.link.split("?")[0].toLowerCase().includes(cleanInputUrl.toLowerCase())
      );
      if (hit && hit.enclosureImg) {
        const photoCheck = await fetchAndVerifyRealPressPhoto(hit.enclosureImg);
        if (photoCheck.ok && photoCheck.buffer && photoCheck.mimeType) {
          return {
            sourceName: feed.name,
            sourceUrl: cleanInputUrl,
            title: hit.title,
            summary: hit.description,
            fullBodyExcerpt: hit.description,
            imageUrl: hit.enclosureImg,
            imageBuffer: photoCheck.buffer,
            imageMimeType: photoCheck.mimeType,
            photoCredit: feed.creditLabel,
            publishedAt: hit.pubDate,
            buzzScore: 95,
            slot: params.slot,
            pillar: params.pillar,
          };
        }
      }
    } catch {}
  }

  // 3. Fallback to cached record in existingPosts if previously scouted
  const cached = (params.existingPosts || []).find((p) =>
    p.sourceUrl.split("?")[0].toLowerCase().includes(cleanInputUrl.toLowerCase())
  );
  if (cached && cached.sourceImageUrl) {
    let imgUrl = cached.sourceImageUrl;
    if (/media-library\/image\.jpg\?id=\d+/i.test(imgUrl)) {
      try {
        const u = new URL(imgUrl);
        u.searchParams.delete("height");
        u.searchParams.delete("coordinates");
        imgUrl = u.toString();
      } catch {}
    }
    const photoCheck = await fetchAndVerifyRealPressPhoto(imgUrl);
    if (photoCheck.ok && photoCheck.buffer && photoCheck.mimeType) {
      return {
        sourceName: cached.sourceName,
        sourceUrl: cleanInputUrl,
        title: cached.sourceTitle,
        summary: cached.sourceSummary,
        fullBodyExcerpt: cached.sourceSummary,
        imageUrl: imgUrl,
        imageBuffer: photoCheck.buffer,
        imageMimeType: photoCheck.mimeType,
        photoCredit: cached.photoCredit || fallbackName,
        buzzScore: 95,
        slot: params.slot,
        pillar: params.pillar,
      };
    }
  }

  throw new Error(`ไม่สามารถดึงข้อมูลและภาพถ่ายจริงความละเอียดสูงจาก ${cleanInputUrl} ได้`);
}
