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
  | "draft_pending_approval"
  | "approved_scheduled"
  | "published"
  | "rejected"
  | "failed";

export interface NewsroomPostRecord {
  id: string;
  targetPublishDate: string; // YYYY-MM-DD (Bangkok date)
  status: NewsroomPostStatus;
  sourceName: string;
  sourceUrl: string;
  sourceTitle: string;
  sourceSummary: string;
  sourceImageUrl: string;
  photoCredit: string;
  photoPosition: string; // e.g. "50% 20%"
  headlineLines: string[]; // 2-3 punchy lines
  subheadline: string; // 1 line
  captionText: string; // <= 5 lines + source attribution
  artworkPublicUrl: string;
  telegramMessageId?: number;
  telegramChatId?: string;
  approvedBy?: string;
  approvedAt?: string;
  fbPostId?: string;
  fbPermalink?: string;
  igMediaId?: string;
  igPermalink?: string;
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
  aiEngine: "gemini" | "claude";
  anthropicApiKey?: string;
  draftTimeBkk: string; // default "10:00" (D-1)
  publishTimeBkk: string; // default "08:30" (Day D)
  accentColor: string; // default "#FFC509" (STeP Gold)
  customLogoDataUri?: string; // optional override; defaults to /step_artwork_logo_white.png
  postSourceInFirstComment: boolean; // default true
  publishToFacebook: boolean; // default true
  publishToInstagram: boolean; // default true
  enableCcKpiIntegration: boolean; // default false (Admin Sandbox Isolation)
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
}

export const DEFAULT_NEWSROOM_SETTINGS: NewsroomSettings = {
  enabled: false,
  aiEngine: "gemini",
  draftTimeBkk: "10:00",
  publishTimeBkk: "08:30",
  accentColor: "#FFC509",
  postSourceInFirstComment: true,
  publishToFacebook: true,
  publishToInstagram: true,
  enableCcKpiIntegration: false,
};

const SETTINGS_KEY = "CONFIG_AI_NEWSROOM_SETTINGS_JSON";
const QUEUE_KEY = "CONFIG_AI_NEWSROOM_QUEUE_JSON";
const ARTWORK_PREFIX = "CONFIG_AI_NEWSROOM_IMG_";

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
  const timeStr = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;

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

  return { yyyy, mmNum, ddNum, hours, minutes, dateStr, timeStr, thaiDateShort };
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

async function readOkrSettingJson<T>(key: string, fallback: T): Promise<T> {
  const supabase = getNewsroomSupabase();
  if (!supabase) return fallback;
  try {
    const { data } = await supabase
      .from("okr_settings")
      .select("target_value")
      .eq("description", key)
      .maybeSingle();
    if (data?.target_value) {
      return { ...fallback, ...JSON.parse(data.target_value) };
    }
  } catch (err) {
    console.warn(`[NewsroomStore] Read warning (${key}):`, err);
  }
  return fallback;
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

export async function loadNewsroomSettings(): Promise<NewsroomSettings> {
  const stored = await readOkrSettingJson<NewsroomSettings>(
    SETTINGS_KEY,
    DEFAULT_NEWSROOM_SETTINGS
  );

  return {
    ...DEFAULT_NEWSROOM_SETTINGS,
    ...stored,
    telegramBotToken: stored.telegramBotToken || process.env.TELEGRAM_BOT_TOKEN || "",
    telegramChatId: stored.telegramChatId || process.env.TELEGRAM_APPROVAL_CHAT_ID || "",
    telegramWebhookSecret:
      stored.telegramWebhookSecret || process.env.TELEGRAM_WEBHOOK_SECRET || "",
    metaAppId: stored.metaAppId || process.env.META_APP_ID || "",
    metaAppSecret: stored.metaAppSecret || process.env.META_APP_SECRET || "",
    metaPageId: stored.metaPageId || process.env.META_PAGE_ID || "",
    metaIgBusinessId: stored.metaIgBusinessId || process.env.META_IG_BUSINESS_ID || "",
    metaPageAccessToken:
      stored.metaPageAccessToken || process.env.META_PAGE_ACCESS_TOKEN || "",
    anthropicApiKey: stored.anthropicApiKey || process.env.ANTHROPIC_API_KEY || "",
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
  const supabase = getNewsroomSupabase();
  if (!supabase) return [];
  try {
    const { data } = await supabase
      .from("okr_settings")
      .select("target_value")
      .eq("description", QUEUE_KEY)
      .maybeSingle();
    if (data?.target_value) {
      const parsed = JSON.parse(data.target_value);
      if (Array.isArray(parsed)) {
        return parsed.sort((a, b) =>
          (b.targetPublishDate + b.createdAt).localeCompare(
            a.targetPublishDate + a.createdAt
          )
        );
      }
    }
  } catch (err) {
    console.warn("[NewsroomStore] Queue read warning:", err);
  }
  return [];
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

  // Keep latest 75 records so JSON stays compact while preserving 60+ days deduplication history
  const trimmed = all
    .sort((a, b) =>
      (b.targetPublishDate + b.createdAt).localeCompare(
        a.targetPublishDate + a.createdAt
      )
    )
    .slice(0, 75);

  await writeOkrSettingRaw(QUEUE_KEY, JSON.stringify(trimmed));

  // Best-effort mirror to dedicated cc_social_posts table if SQL migration was applied
  const supabase = getNewsroomSupabase();
  if (supabase) {
    try {
      await supabase.from("cc_social_posts").upsert({
        id: updatedPost.id,
        target_publish_date: updatedPost.targetPublishDate,
        status: updatedPost.status,
        source_name: updatedPost.sourceName,
        source_url: updatedPost.sourceUrl,
        source_title: updatedPost.sourceTitle,
        source_summary: updatedPost.sourceSummary,
        source_image_url: updatedPost.sourceImageUrl,
        photo_credit: updatedPost.photoCredit,
        photo_position: updatedPost.photoPosition,
        headline_lines: updatedPost.headlineLines,
        subheadline: updatedPost.subheadline,
        caption_text: updatedPost.captionText,
        artwork_public_url: updatedPost.artworkPublicUrl,
        telegram_message_id: updatedPost.telegramMessageId || null,
        telegram_chat_id: updatedPost.telegramChatId || null,
        approved_by: updatedPost.approvedBy || null,
        approved_at: updatedPost.approvedAt || null,
        fb_post_id: updatedPost.fbPostId || null,
        fb_permalink: updatedPost.fbPermalink || null,
        ig_media_id: updatedPost.igMediaId || null,
        ig_permalink: updatedPost.igPermalink || null,
        published_at: updatedPost.publishedAt || null,
        error_message: updatedPost.errorMessage || null,
        revision_history: updatedPost.revisionHistory || [],
        updated_at: nowIso,
      });
    } catch {
      // Optional mirror table; okr_settings primary queue is already persisted
    }
  }

  return updatedPost;
}

export async function getNewsroomPostById(
  id: string
): Promise<NewsroomPostRecord | null> {
  const all = await loadNewsroomPosts();
  return all.find((p) => p.id === id) || null;
}

/**
 * Persist rendered 1080x1080 JPEG buffer so `/api/newsroom/artwork/[id]` can serve it
 * over public HTTPS for Instagram Graph API, Facebook Page API, Telegram, and Back-Office preview.
 */
export async function saveRenderedArtworkBuffer(
  postId: string,
  jpegBuffer: Buffer,
  appOrigin: string
): Promise<string> {
  const b64 = jpegBuffer.toString("base64");
  await writeOkrSettingRaw(`${ARTWORK_PREFIX}${postId}`, b64);

  // Prune old image blobs beyond the 15 most recent posts to save Supabase DB space
  const supabase = getNewsroomSupabase();
  if (supabase) {
    try {
      const { data: rows } = await supabase
        .from("okr_settings")
        .select("id, description")
        .like("description", `${ARTWORK_PREFIX}%`)
        .order("id", { ascending: false });
      if (rows && rows.length > 15) {
        const oldIds = rows.slice(15).map((r) => r.id);
        await supabase.from("okr_settings").delete().in("id", oldIds);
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
  const supabase = getNewsroomSupabase();
  if (!supabase) return null;
  try {
    const cleanId = postId.replace(/\.(jpg|jpeg|png)$/i, "");
    const { data } = await supabase
      .from("okr_settings")
      .select("target_value")
      .eq("description", `${ARTWORK_PREFIX}${cleanId}`)
      .maybeSingle();
    if (data?.target_value) {
      return Buffer.from(data.target_value, "base64");
    }
  } catch (err) {
    console.warn("[NewsroomStore] Image read warning:", err);
  }
  return null;
}
