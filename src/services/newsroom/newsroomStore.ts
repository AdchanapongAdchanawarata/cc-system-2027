import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "";

export function getNewsroomSupabase() {
  if (!supabaseUrl || !supabaseKey) return null;
  return createClient(supabaseUrl, supabaseKey);
}

export type NewsroomPostStatus =
  | "pending_topic_selection"
  | "video_rendering"
  | "draft_pending_approval"
  | "approved_scheduled"
  | "published"
  | "rejected"
  | "failed";

export type NewsroomSlot =
  | "morning"
  | "evening"
  | "video_noon"
  | "monthly_highlights";

export type NewsroomMediaFormat = "image" | "video";

export interface TopicCandidateOption {
  titleEn: string;
  titleThai: string;
  summaryThai: string;
  sourceName: string;
  sourceUrl: string;
  sourceSummary: string;
  imageUrl: string;
  photoCredit: string;
  pillar: ContentPillarKey;
}

export type ContentPillarKey =
  | "global_viral_sti"
  | "cosmetic_health_food"
  | "agritech_value"
  | "regional_economy"
  | "startup_playbook"
  | "monthly_highlights";

export interface MonthlyHighlightStoryItem {
  titleEn: string;
  badgeTagThai: string;
  subCaptionThai?: string;
  summaryLineThai: string;
  sourceName: string;
  photoCredit: string;
  sourceUrl: string;
  imageUrl: string;
}

export interface PostEngagementStats {
  fbLikes: number;
  fbComments: number;
  fbShares: number;
  igLikes: number;
  igComments: number;
  totalScore: number;
  syncedAt: string;
}

export interface NewsroomPostRecord {
  id: string;
  targetPublishDate: string; // YYYY-MM-DD (Bangkok date)
  slot?: NewsroomSlot; // "morning" (08:30) | "evening" (20:30) | "video_noon" (12:00 Wed/Sat/Sun) | "monthly_highlights"
  mediaFormat?: NewsroomMediaFormat; // "image" (default) | "video" (30s Reel)
  pillar?: ContentPillarKey;
  status: NewsroomPostStatus;
  topicCandidates?: TopicCandidateOption[];
  selectedCandidateIndex?: number;
  telegramVideoFileId?: string;
  videoPublicUrl?: string;
  videoDurationSec?: number;
  sourceName: string;
  sourceUrl: string;
  sourceTitle: string;
  sourceSummary: string;
  sourceImageUrl: string;
  photoCredit: string;
  photoPosition: string;
  headlineLines: string[];
  subheadline: string;
  captionText: string;
  artworkPublicUrl: string;
  monthlyHighlightItems?: MonthlyHighlightStoryItem[];
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  estimatedCostUsd?: number;
  engagementStats?: PostEngagementStats;
  telegramMessageId?: number;
  telegramChatId?: string;
  approvedBy?: string;
  approvedAt?: string;
  fbPostId?: string;
  fbNativeScheduled?: boolean;
  fbPermalink?: string;
  igMediaId?: string;
  igPermalink?: string;
  igPublishingClaimedAt?: string;
  igPublishingClaimToken?: string;
  publishedAt?: string;
  errorMessage?: string;
  revisionHistory?: Array<{
    timestamp: string;
    actor: string;
    note: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface NewsroomSettings {
  enabled: boolean;
  aiEngine: "claude" | "gemini";
  openRouterApiKey?: string;
  claudeModel?: string; // default "anthropic/claude-sonnet-5.6"
  anthropicApiKey?: string;
  draftTimeBkk: string; // default "10:00"
  publishTimeBkk: string; // default "08:30" (Morning Global STI)
  eveningPublishTimeBkk: string; // default "20:30" (Evening Practical Innovation)
  enableEveningSlot: boolean; // default true
  enableVideoReels: boolean; // default true (Wed, Sat, Sun 12:00; approved Fri 10:00)
  videoPublishTimeBkk: string; // default "12:00"
  requireTopicSelectionFirst: boolean; // default true (send topic menu before rendering image/video)
  enableMonthlyHighlights: boolean; // default true
  monthlyHighlightsPublishTimeBkk: string; // default "12:00" (Noon on Last Day of Month)
  approvalScheduleMode: "weekday_plus_friday_weekend_batch" | "daily"; // default Option B
  enableEngagementLearning: boolean; // default true
  enableSoftStepTieIn: boolean; // default true
  accentColor: string; // default "#FFC509"
  customLogoDataUri?: string;
  postSourceInFirstComment: boolean;
  publishToFacebook: boolean;
  publishToInstagram: boolean;
  enableCcKpiIntegration: boolean;
  telegramBotToken?: string;
  telegramChatId?: string;
  telegramWebhookSecret?: string;
  metaAppId?: string;
  metaAppSecret?: string;
  metaPageId?: string;
  metaPageName?: string;
  metaIgBusinessId?: string;
  metaIgUsername?: string;
  metaPageAccessToken?: string;
  metaTokenUpdatedAt?: string;
  elevenLabsApiKey?: string;
  elevenLabsVoiceId?: string;
  elevenLabsVoiceName?: string;
  elevenLabsModelId?: string;
  pexelsApiKey?: string;
  pixabayApiKey?: string;
}

export const DEFAULT_NEWSROOM_SETTINGS: NewsroomSettings = {
  enabled: false,
  aiEngine: "claude",
  claudeModel: "anthropic/claude-opus-5.6",
  draftTimeBkk: "10:00",
  publishTimeBkk: "08:30",
  eveningPublishTimeBkk: "20:30",
  enableEveningSlot: true,
  enableVideoReels: true,
  videoPublishTimeBkk: "12:00",
  requireTopicSelectionFirst: true,
  enableMonthlyHighlights: true,
  monthlyHighlightsPublishTimeBkk: "12:00",
  approvalScheduleMode: "weekday_plus_friday_weekend_batch",
  enableEngagementLearning: true,
  enableSoftStepTieIn: true,
  accentColor: "#FFC509",
  postSourceInFirstComment: false,
  publishToFacebook: true,
  publishToInstagram: true,
  enableCcKpiIntegration: false,
  elevenLabsVoiceId: "2rg92Q2u0RWu8LiUcLQA",
  elevenLabsVoiceName: "Mart - Podcast (Official STeP)",
  elevenLabsModelId: "eleven_v4",
};

export interface SeenStoryFingerprint {
  url: string;
  title: string;
  sourceName: string;
  date: string;
}

export interface ClaudeTokenLedger {
  monthKey: string; // YYYY-MM
  totalPromptTokens: number;
  totalCompletionTokens: number;
  totalTokens: number;
  totalEstimatedCostUsd: number;
  generationsCount: number;
  updatedAt: string;
}

export interface LearnedEngagementWeights {
  pillarBoosts: Partial<Record<ContentPillarKey, number>>;
  keywordBoosts: Record<string, number>;
  topPerformingExamples: Array<{
    headline: string;
    pillar: ContentPillarKey;
    score: number;
  }>;
  lastSyncedAt?: string;
}

const SETTINGS_KEY = "CONFIG_AI_NEWSROOM_SETTINGS_JSON";
const QUEUE_KEY = "CONFIG_AI_NEWSROOM_QUEUE_JSON";
const SEEN_LEDGER_KEY = "CONFIG_AI_NEWSROOM_SEEN_LEDGER_JSON";
const TOKEN_LEDGER_KEY = "CONFIG_AI_NEWSROOM_TOKEN_LEDGER_JSON";
const ENGAGEMENT_WEIGHTS_KEY = "CONFIG_AI_NEWSROOM_ENGAGEMENT_WEIGHTS_JSON";
const MASTER_LOGO_KEY = "CONFIG_AI_NEWSROOM_MASTER_LOGO_URI";
const ARTWORK_PREFIX = "CONFIG_AI_NEWSROOM_IMG_";

let cachedMasterLogoUri: string | null = null;

export function getBangkokDateParts(offsetDays = 0) {
  const base = new Date(Date.now() + offsetDays * 86400000);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(base);

  const yyyy = Number(parts.find((p) => p.type === "year")?.value || "2026");
  const mmNum = Number(parts.find((p) => p.type === "month")?.value || "1");
  const ddNum = Number(parts.find((p) => p.type === "day")?.value || "1");
  let hours = Number(parts.find((p) => p.type === "hour")?.value || "0");
  if (hours === 24) hours = 0;
  const minutes = Number(parts.find((p) => p.type === "minute")?.value || "0");

  const mm = String(mmNum).padStart(2, "0");
  const dd = String(ddNum).padStart(2, "0");
  const dateStr = `${yyyy}-${mm}-${dd}`;
  const monthKey = `${yyyy}-${mm}`;
  const timeStr = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  const dayOfWeek = new Date(Date.UTC(yyyy, mmNum - 1, ddNum)).getUTCDay(); // 0=Sun..6=Sat

  const thaiShortMonths = [
    "ม.ค.",
    "ก.พ.",
    "มี.ค.",
    "เม.ย.",
    "พ.ค.",
    "มิ.ย.",
    "ก.ค.",
    "ส.ค.",
    "ก.ย.",
    "ต.ค.",
    "พ.ย.",
    "ธ.ค.",
  ];
  const thaiDateShort = `${ddNum} ${thaiShortMonths[mmNum - 1]} ${yyyy + 543}`;

  return {
    yyyy,
    mmNum,
    ddNum,
    hours,
    minutes,
    dayOfWeek,
    dateStr,
    monthKey,
    timeStr,
    thaiDateShort,
  };
}

export function getEveningPillarForDate(yyyyMmDd: string): {
  pillar: ContentPillarKey;
  labelThai: string;
} {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(yyyyMmDd.trim());
  const dow = m
    ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay()
    : getBangkokDateParts(1).dayOfWeek;

  // 4-Pillar Weekly Rotation for 20:30 Evening Practical Slot
  // Mon (1) & Thu (4): Cosmetic, Wellness & Future Food
  // Tue (2) & Sat (6): Smart AgriTech & Local Crop Value-Add
  // Wed (3) & Sun (0): Regional Economy & Northern Thailand Business
  // Fri (5): Startup & SME Practical Business Playbook
  if (dow === 1 || dow === 4) {
    return {
      pillar: "cosmetic_health_food",
      labelThai: "นวัตกรรมสุขภาพ • เครื่องสำอาง • อาหารอนาคต",
    };
  }
  if (dow === 2 || dow === 6) {
    return {
      pillar: "agritech_value",
      labelThai: "นวัตกรรมเกษตรมูลค่าสูง & แปรรูปเพิ่มรายได้",
    };
  }
  if (dow === 3 || dow === 0) {
    return {
      pillar: "regional_economy",
      labelThai: "เศรษฐกิจภูมิภาค & โอกาสธุรกิจภาคเหนือ",
    };
  }
  return {
    pillar: "startup_playbook",
    labelThai: "ความรู้สตาร์ทอัพ & เคล็ดลับทำธุรกิจใช้ได้จริง",
  };
}

export function formatThaiShortDateFromIso(yyyyMmDd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(yyyyMmDd.trim());
  if (!m) return getBangkokDateParts(1).thaiDateShort;
  const yyyy = Number(m[1]);
  const mmIdx = Number(m[2]) - 1;
  const dd = Number(m[3]);
  const thaiShortMonths = [
    "ม.ค.",
    "ก.พ.",
    "มี.ค.",
    "เม.ย.",
    "พ.ค.",
    "มิ.ย.",
    "ก.ค.",
    "ส.ค.",
    "ก.ย.",
    "ต.ค.",
    "พ.ย.",
    "ธ.ค.",
  ];
  return `${dd} ${thaiShortMonths[mmIdx] || "ม.ค."} ${yyyy + 543}`;
}

export function getLastDayOfMonthNumber(year: number, month1to12: number): number {
  return new Date(Date.UTC(year, month1to12, 0)).getUTCDate();
}

export function getLastDayOfMonthIso(year: number, month1to12: number): string {
  const lastDay = getLastDayOfMonthNumber(year, month1to12);
  return `${year}-${String(month1to12).padStart(2, "0")}-${String(
    lastDay
  ).padStart(2, "0")}`;
}

export function isLastDayOfMonthIso(yyyyMmDd: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(yyyyMmDd.trim());
  if (!m) return false;
  const yyyy = Number(m[1]);
  const mm = Number(m[2]);
  const dd = Number(m[3]);
  return dd === getLastDayOfMonthNumber(yyyy, mm);
}

export function formatEnglishMonthYearUpper(yyyyMmOrIso: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(yyyyMmOrIso.trim());
  const now = getBangkokDateParts(0);
  const yyyy = m ? Number(m[1]) : now.yyyy;
  const mmIdx = m ? Number(m[2]) - 1 : now.mmNum - 1;
  const enMonths = [
    "JANUARY",
    "FEBRUARY",
    "MARCH",
    "APRIL",
    "MAY",
    "JUNE",
    "JULY",
    "AUGUST",
    "SEPTEMBER",
    "OCTOBER",
    "NOVEMBER",
    "DECEMBER",
  ];
  return `${enMonths[mmIdx] || "DECEMBER"} ${yyyy}`;
}

export function formatThaiFullMonthYear(yyyyMmOrIso: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(yyyyMmOrIso.trim());
  const now = getBangkokDateParts(0);
  const yyyy = m ? Number(m[1]) : now.yyyy;
  const mmIdx = m ? Number(m[2]) - 1 : now.mmNum - 1;
  const thaiMonths = [
    "มกราคม",
    "กุมภาพันธ์",
    "มีนาคม",
    "เมษายน",
    "พฤษภาคม",
    "มิถุนายน",
    "กรกฎาคม",
    "สิงหาคม",
    "กันยายน",
    "ตุลาคม",
    "พฤศจิกายน",
    "ธันวาคม",
  ];
  return `${thaiMonths[mmIdx] || "ธันวาคม"} ${yyyy + 543}`;
}

async function readOkrSettingRaw(key: string): Promise<string | null> {
  const supabase = getNewsroomSupabase();
  if (!supabase) return null;
  try {
    const { data } = await supabase
      .from("okr_settings")
      .select("target_value")
      .eq("description", key)
      .maybeSingle();
    return data?.target_value || null;
  } catch {
    return null;
  }
}

async function readOkrSettingJson<T>(key: string, fallback: T): Promise<T> {
  const raw = await readOkrSettingRaw(key);
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(fallback)) {
      return (Array.isArray(parsed) ? parsed : fallback) as T;
    }
    return { ...fallback, ...parsed };
  } catch {
    return fallback;
  }
}

async function writeOkrSettingRaw(key: string, rawString: string): Promise<void> {
  const supabase = getNewsroomSupabase();
  if (!supabase) return;
  const { data: existing } = await supabase
    .from("okr_settings")
    .select("id")
    .eq("description", key)
    .maybeSingle();

  if (existing?.id) {
    await supabase
      .from("okr_settings")
      .update({ target_value: rawString, is_active: true })
      .eq("id", existing.id);
  } else {
    await supabase.from("okr_settings").insert({
      type: "KR",
      description: key,
      target_value: rawString,
      is_active: true,
    });
  }
}

export async function loadMasterStepLogoDataUri(): Promise<string | null> {
  if (cachedMasterLogoUri) return cachedMasterLogoUri;
  const raw = await readOkrSettingRaw(MASTER_LOGO_KEY);
  if (raw && raw.startsWith("data:image/")) {
    cachedMasterLogoUri = raw;
    return raw;
  }
  return null;
}

export async function saveMasterStepLogoDataUri(dataUri: string): Promise<void> {
  cachedMasterLogoUri = dataUri;
  await writeOkrSettingRaw(MASTER_LOGO_KEY, dataUri);
}

export async function loadNewsroomSettings(): Promise<NewsroomSettings> {
  const stored = await readOkrSettingJson<NewsroomSettings>(
    SETTINGS_KEY,
    DEFAULT_NEWSROOM_SETTINGS
  );

  return {
    ...DEFAULT_NEWSROOM_SETTINGS,
    ...stored,
    openRouterApiKey:
      stored.openRouterApiKey || process.env.OPENROUTER_API_KEY || "",
    anthropicApiKey:
      stored.anthropicApiKey || process.env.ANTHROPIC_API_KEY || "",
    telegramBotToken:
      stored.telegramBotToken || process.env.TELEGRAM_BOT_TOKEN || "",
    telegramChatId:
      stored.telegramChatId || process.env.TELEGRAM_APPROVAL_CHAT_ID || "",
    telegramWebhookSecret:
      stored.telegramWebhookSecret ||
      process.env.TELEGRAM_WEBHOOK_SECRET ||
      "",
    metaAppId: stored.metaAppId || process.env.META_APP_ID || "",
    metaAppSecret: stored.metaAppSecret || process.env.META_APP_SECRET || "",
    metaPageId: stored.metaPageId || process.env.META_PAGE_ID || "",
    metaIgBusinessId:
      stored.metaIgBusinessId || process.env.META_IG_BUSINESS_ID || "",
    metaPageAccessToken:
      stored.metaPageAccessToken || process.env.META_PAGE_ACCESS_TOKEN || "",
    elevenLabsApiKey:
      stored.elevenLabsApiKey || process.env.ELEVENLABS_API_KEY || "",
    pexelsApiKey: stored.pexelsApiKey || process.env.PEXELS_API_KEY || "",
    pixabayApiKey: stored.pixabayApiKey || process.env.PIXABAY_API_KEY || "",
  };
}

export async function saveNewsroomSettings(
  partial: Partial<NewsroomSettings>
): Promise<NewsroomSettings> {
  const current = await readOkrSettingJson<NewsroomSettings>(
    SETTINGS_KEY,
    DEFAULT_NEWSROOM_SETTINGS
  );
  const merged: NewsroomSettings = {
    ...DEFAULT_NEWSROOM_SETTINGS,
    ...current,
    ...partial,
  };
  await writeOkrSettingRaw(SETTINGS_KEY, JSON.stringify(merged));
  return loadNewsroomSettings();
}

export async function loadNewsroomPosts(): Promise<NewsroomPostRecord[]> {
  const raw = await readOkrSettingRaw(QUEUE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.sort((a, b) =>
        `${b.targetPublishDate}_${b.slot || "morning"}_${b.createdAt}`.localeCompare(
          `${a.targetPublishDate}_${a.slot || "morning"}_${a.createdAt}`
        )
      );
    }
  } catch {}
  return [];
}

/**
 * Permanent Zero-Duplicate Ledger (stores up to 1,200 past stories across all months)
 */
export async function loadPermanentSeenStories(): Promise<
  SeenStoryFingerprint[]
> {
  return readOkrSettingJson<SeenStoryFingerprint[]>(SEEN_LEDGER_KEY, []);
}

export async function recordPermanentSeenStory(
  entry: SeenStoryFingerprint
): Promise<void> {
  const list = await loadPermanentSeenStories();
  const cleanUrl = entry.url.split("?")[0].replace(/\/$/, "").toLowerCase();
  if (
    list.some(
      (x) => x.url.split("?")[0].replace(/\/$/, "").toLowerCase() === cleanUrl
    )
  ) {
    return;
  }
  const updated = [entry, ...list].slice(0, 1200);
  await writeOkrSettingRaw(SEEN_LEDGER_KEY, JSON.stringify(updated));
}

export async function loadClaudeTokenLedger(): Promise<ClaudeTokenLedger> {
  const curMonth = getBangkokDateParts(0).monthKey;
  const fallback: ClaudeTokenLedger = {
    monthKey: curMonth,
    totalPromptTokens: 0,
    totalCompletionTokens: 0,
    totalTokens: 0,
    totalEstimatedCostUsd: 0,
    generationsCount: 0,
    updatedAt: new Date().toISOString(),
  };
  const stored = await readOkrSettingJson<ClaudeTokenLedger>(
    TOKEN_LEDGER_KEY,
    fallback
  );
  if (stored.monthKey !== curMonth) {
    return fallback;
  }
  return stored;
}

export async function recordClaudeTokenUsage(usage: {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number;
}): Promise<ClaudeTokenLedger> {
  const ledger = await loadClaudeTokenLedger();
  const updated: ClaudeTokenLedger = {
    ...ledger,
    totalPromptTokens: ledger.totalPromptTokens + (usage.promptTokens || 0),
    totalCompletionTokens:
      ledger.totalCompletionTokens + (usage.completionTokens || 0),
    totalTokens: ledger.totalTokens + (usage.totalTokens || 0),
    totalEstimatedCostUsd: Number(
      (ledger.totalEstimatedCostUsd + (usage.costUsd || 0)).toFixed(6)
    ),
    generationsCount: ledger.generationsCount + 1,
    updatedAt: new Date().toISOString(),
  };
  await writeOkrSettingRaw(TOKEN_LEDGER_KEY, JSON.stringify(updated));
  return updated;
}

export async function loadEngagementWeights(): Promise<LearnedEngagementWeights> {
  return readOkrSettingJson<LearnedEngagementWeights>(ENGAGEMENT_WEIGHTS_KEY, {
    pillarBoosts: {},
    keywordBoosts: {},
    topPerformingExamples: [],
  });
}

export async function saveEngagementWeights(
  weights: LearnedEngagementWeights
): Promise<void> {
  await writeOkrSettingRaw(ENGAGEMENT_WEIGHTS_KEY, JSON.stringify(weights));
}

export async function upsertNewsroomPost(
  post: NewsroomPostRecord
): Promise<NewsroomPostRecord> {
  const all = await loadNewsroomPosts();
  const nowIso = new Date().toISOString();
  const updatedPost: NewsroomPostRecord = { ...post, updatedAt: nowIso };
  const idx = all.findIndex((p) => p.id === post.id);
  if (idx >= 0) {
    all[idx] = updatedPost;
  } else {
    all.unshift(updatedPost);
  }

  // Record into permanent Zero-Duplicate ledger only once a concrete topic has been selected (not while still in 3-option topic menu!)
  if (
    updatedPost.status !== "pending_topic_selection" &&
    updatedPost.sourceUrl &&
    updatedPost.sourceTitle
  ) {
    await recordPermanentSeenStory({
      url: updatedPost.sourceUrl,
      title: updatedPost.sourceTitle,
      sourceName: updatedPost.sourceName,
      date: updatedPost.targetPublishDate,
    });
  }

  const trimmed = all
    .sort((a, b) =>
      `${b.targetPublishDate}_${b.slot || "morning"}_${b.createdAt}`.localeCompare(
        `${a.targetPublishDate}_${a.slot || "morning"}_${a.createdAt}`
      )
    )
    .slice(0, 90);

  await writeOkrSettingRaw(QUEUE_KEY, JSON.stringify(trimmed));
  return updatedPost;
}

export async function getNewsroomPostById(
  id: string
): Promise<NewsroomPostRecord | null> {
  const all = await loadNewsroomPosts();
  return all.find((p) => p.id === id) || null;
}

export async function saveRenderedArtworkBuffer(
  postId: string,
  jpegBuffer: Buffer,
  appOrigin: string
): Promise<string> {
  const b64 = jpegBuffer.toString("base64");
  await writeOkrSettingRaw(`${ARTWORK_PREFIX}${postId}`, b64);

  // Keep up to 50 artwork buffers and NEVER prune active draft or approved_scheduled posts (protects IG @cmustep publishing 100%)
  const supabase = getNewsroomSupabase();
  if (supabase) {
    try {
      const activePosts = await loadNewsroomPosts();
      const protectedDescriptions = new Set(
        activePosts
          .filter(
            (p) =>
              p.status === "approved_scheduled" ||
              p.status === "draft_pending_approval"
          )
          .map((p) => `${ARTWORK_PREFIX}${p.id}`)
      );
      protectedDescriptions.add(`${ARTWORK_PREFIX}${postId}`);

      const { data: rows } = await supabase
        .from("okr_settings")
        .select("id, description")
        .like("description", `${ARTWORK_PREFIX}%`)
        .order("id", { ascending: false });
      if (rows && rows.length > 50) {
        const prunableIds = rows
          .slice(50)
          .filter((r) => !protectedDescriptions.has(r.description))
          .map((r) => r.id);
        if (prunableIds.length > 0) {
          await supabase.from("okr_settings").delete().in("id", prunableIds);
        }
      }
    } catch {}
  }

  const cleanOrigin = (
    appOrigin ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "https://ccteam.vercel.app"
  ).replace(/\/$/, "");
  return `${cleanOrigin}/api/newsroom/artwork/${encodeURIComponent(postId)}?v=${Date.now()}`;
}

export async function loadRenderedArtworkBuffer(
  postId: string
): Promise<Buffer | null> {
  const cleanId = postId.replace(/\.(jpg|jpeg|png)$/i, "");
  const raw = await readOkrSettingRaw(`${ARTWORK_PREFIX}${cleanId}`);
  if (!raw) return null;
  return Buffer.from(raw, "base64");
}
