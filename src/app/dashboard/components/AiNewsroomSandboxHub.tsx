"use client";

import React, { useEffect, useState } from "react";
import {
  BarChart3,
  Bot,
  CheckCircle2,
  Clock,
  DollarSign,
  ExternalLink,
  Heart,
  Image as ImageIcon,
  Link2,
  Lock,
  MessageCircle,
  Moon,
  RefreshCw,
  Send,
  Settings,
  Share2,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
  Upload,
  Wand2,
  XCircle,
} from "lucide-react";

type ContentPillarKey =
  | "global_viral_sti"
  | "cosmetic_health_food"
  | "agritech_value"
  | "regional_economy"
  | "startup_playbook"
  | "monthly_highlights";

const PILLAR_LABELS: Record<ContentPillarKey, string> = {
  global_viral_sti: "🌍 ข่าววิทย์-เทค & นวัตกรรมโลก",
  cosmetic_health_food: "🧴 สุขภาพ • เครื่องสำอาง • อาหารอนาคต",
  agritech_value: "🌱 เกษตรมูลค่าสูง & แปรรูปเพิ่มรายได้",
  regional_economy: "📈 เศรษฐกิจภูมิภาค & ธุรกิจภาคเหนือ",
  startup_playbook: "💡 สตาร์ทอัพ & เคล็ดลับทำธุรกิจ SME",
  monthly_highlights: "🌟 MONTHLY HIGHLIGHTS (สรุปข่าวเด่นเที่ยงวันสิ้นเดือน)",
};

interface AnalyzedSocialPostItem {
  id: string;
  platform: "facebook" | "instagram" | "both";
  publishedAt: string;
  headline: string;
  permalink: string;
  pillar: ContentPillarKey;
  pillarLabel: string;
  likes: number;
  comments: number;
  shares: number;
  engagementScore: number;
  isAiNewsroomPost: boolean;
}

interface PillarEngagementSummary {
  pillar: ContentPillarKey;
  pillarLabel: string;
  postCount: number;
  totalLikes: number;
  totalComments: number;
  totalShares: number;
  avgEngagementScore: number;
  learnedWeightBoost: number;
}

interface NewsroomPost {
  id: string;
  targetPublishDate: string;
  slot?: "morning" | "evening" | "video_noon" | "monthly_highlights";
  mediaFormat?: "image" | "video";
  pillar?: ContentPillarKey;
  status:
    | "pending_topic_selection"
    | "video_rendering"
    | "draft_pending_approval"
    | "approved_scheduled"
    | "published"
    | "rejected"
    | "failed";
  sourceName: string;
  sourceUrl: string;
  sourceTitle: string;
  photoCredit: string;
  photoPosition: string;
  headlineLines: string[];
  subheadline: string;
  captionText: string;
  artworkPublicUrl: string;
  totalTokens?: number;
  estimatedCostUsd?: number;
  approvedBy?: string;
  fbPermalink?: string;
  igPermalink?: string;
}

interface ClaudeBudgetStatus {
  connected: boolean;
  limitUsd: number;
  spendUsd: number;
  remainingUsd: number;
  walletCreditsDepleted?: boolean;
  resetsAt?: string;
  monthlyTokensUsed: number;
  monthlyPromptTokens: number;
  monthlyCompletionTokens: number;
  generationsCount: number;
  modelActive: string;
  error?: string;
}

export default function AiNewsroomSandboxHub() {
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  const [claudeBudget, setClaudeBudget] = useState<ClaudeBudgetStatus | null>(
    null
  );
  const [elevenLabsQuota, setElevenLabsQuota] = useState<{
    connected: boolean;
    tier?: string;
    characterCount?: number;
    characterLimit?: number;
    remainingChars?: number;
    nextResetAt?: string;
    voiceName?: string;
    modelId?: string;
  } | null>(null);
  const [engagementWeights, setEngagementWeights] = useState<{
    analyzedPosts?: AnalyzedSocialPostItem[];
    pillarSummaries?: PillarEngagementSummary[];
    weeklyInsightSummaryThai?: string;
    lastSyncedAt?: string;
  } | null>(null);
  const [engagementSortBy, setEngagementSortBy] = useState<"score" | "date">(
    "score"
  );

  const [settings, setSettings] = useState<any>({
    enabled: false,
    aiEngine: "claude",
    claudeModel: "anthropic/claude-opus-5.6",
    draftTimeBkk: "10:00",
    publishTimeBkk: "08:30",
    eveningPublishTimeBkk: "20:30",
    enableEveningSlot: true,
    approvalScheduleMode: "weekday_plus_friday_weekend_batch",
    enableEngagementLearning: true,
    enableSoftStepTieIn: true,
    accentColor: "#FFC509",
    postSourceInFirstComment: false,
    publishToFacebook: true,
    publishToInstagram: true,
    telegramChatId: "",
    metaAppId: "",
    metaPageId: "",
    metaPageName: "",
    metaIgBusinessId: "",
    metaIgUsername: "",
  });

  const [openRouterKeyInput, setOpenRouterKeyInput] = useState("");
  const [elevenLabsKeyInput, setElevenLabsKeyInput] = useState("");
  const [pixabayKeyInput, setPixabayKeyInput] = useState("");
  const [tgTokenInput, setTgTokenInput] = useState("");
  const [metaAppSecretInput, setMetaAppSecretInput] = useState("");
  const [metaRawTokenInput, setMetaRawTokenInput] = useState("");
  const [topicHint, setTopicHint] = useState("");
  const [testPillar, setTestPillar] = useState<string>("auto");

  const [posts, setPosts] = useState<NewsroomPost[]>([]);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);

  const [editLine1, setEditLine1] = useState("");
  const [editLine2, setEditLine2] = useState("");
  const [editLine3, setEditLine3] = useState("");
  const [editSubheadline, setEditSubheadline] = useState("");
  const [editCaption, setEditCaption] = useState("");
  const [editPhotoPos, setEditPhotoPos] = useState("50% 20%");
  const [aiFeedbackPrompt, setAiFeedbackPrompt] = useState("");

  const selectedPost =
    posts.find((p) => p.id === selectedPostId) || posts[0] || null;

  const syncEditorWithPost = (p: NewsroomPost | null) => {
    if (!p) return;
    setEditLine1(p.headlineLines?.[0] || "");
    setEditLine2(p.headlineLines?.[1] || "");
    setEditLine3(p.headlineLines?.[2] || "");
    setEditSubheadline(p.subheadline || "");
    setEditCaption(p.captionText || "");
    setEditPhotoPos(p.photoPosition || "50% 20%");
  };

  const fetchState = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/newsroom");
      const data = await res.json();
      if (data.success) {
        setClaudeBudget(data.claudeBudget || null);
        setElevenLabsQuota(data.elevenLabsQuota || null);
        setEngagementWeights(data.engagementWeights || null);
        setSettings((prev: any) => ({ ...prev, ...data.settings }));
        const list: NewsroomPost[] = data.posts || [];
        setPosts(list);
        if (list.length > 0) {
          const target =
            list.find((p) => p.id === selectedPostId) || list[0];
          setSelectedPostId(target.id);
          syncEditorWithPost(target);
        }
      }
    } catch (err: any) {
      setToast({
        type: "error",
        text: err?.message || "โหลดข้อมูล AI Newsroom ไม่สำเร็จ",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const callAction = async (
    actionKey: string,
    payload: Record<string, any>
  ) => {
    setBusyAction(actionKey);
    setToast(null);
    try {
      const res = await fetch("/api/newsroom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appOrigin:
            typeof window !== "undefined" ? window.location.origin : undefined,
          ...payload,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        setToast({
          type: "error",
          text: data.error || data.message || "ดำเนินการไม่สำเร็จ",
        });
        return null;
      }
      if (data.message) {
        setToast({ type: "success", text: data.message });
      }
      await fetchState();
      if (data.post) {
        setSelectedPostId(data.post.id);
        syncEditorWithPost(data.post);
      }
      return data;
    } catch (err: any) {
      setToast({
        type: "error",
        text: err?.message || "เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์",
      });
      return null;
    } finally {
      setBusyAction(null);
    }
  };

  const handleLogoFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUri = String(reader.result || "");
      if (dataUri.startsWith("data:image/")) {
        await callAction("save_logo", {
          action: "save_settings",
          settings: { customLogoDataUri: dataUri },
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const captionLineCount = editCaption
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean).length;

  const budgetPercent = claudeBudget
    ? Math.min(
        100,
        Math.round(
          (claudeBudget.spendUsd / Math.max(0.01, claudeBudget.limitUsd)) * 100
        )
      )
    : 0;

  const sortedAnalyzedPosts = [...(engagementWeights?.analyzedPosts || [])].sort(
    (a, b) => {
      if (engagementSortBy === "date") {
        return b.publishedAt.localeCompare(a.publishedAt);
      }
      return b.engagementScore - a.engagementScore;
    }
  );

  const renderStatusBadge = (p: NewsroomPost) => {
    const slotTime =
      p.slot === "monthly_highlights"
        ? settings.monthlyHighlightsPublishTimeBkk || "12:00"
        : p.slot === "video_noon" || p.mediaFormat === "video"
        ? settings.videoPublishTimeBkk || "12:00"
        : p.slot === "evening"
        ? settings.eveningPublishTimeBkk || "20:30"
        : settings.publishTimeBkk || "08:30";
    switch (p.status) {
      case "pending_topic_selection":
        return (
          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-purple-100 text-purple-800 border border-purple-300">
            👆 รอเลือกหัวข้อ 1-3 ใน Telegram ({slotTime} น.)
          </span>
        );
      case "video_rendering":
        return (
          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-sky-100 text-sky-800 border border-sky-300">
            🎬 กำลังพากย์เสียง Mart &amp; เรนเดอร์ .mp4 ({slotTime} น.)
          </span>
        );
      case "draft_pending_approval":
        return (
          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
            ⏳ รอกด OK ใน Telegram ({slotTime} น.)
          </span>
        );
      case "approved_scheduled":
        return (
          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
            ✅ อนุมัติแล้ว • รอโพสต์ FB + IG ({slotTime} น.)
          </span>
        );
      case "published":
        return (
          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800 border border-blue-300">
            🚀 โพสต์ขึ้น FB / IG แล้ว
          </span>
        );
      case "rejected":
        return (
          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-300">
            ยกเลิกข่าวนี้
          </span>
        );
      case "failed":
        return (
          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-300">
            ⚠️ โพสต์ขัดข้อง
          </span>
        );
    }
  };

  return (
    <div className="space-y-5 pb-8">
      {/* Top Sandbox Header */}
      <div className="bg-slate-900 text-white rounded-2xl p-5 sm:p-6 border border-slate-800 shadow-lg flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FFC509] text-slate-950">
              <Bot size={13} /> CMU STeP Agentic AI Creator v2.1
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-800 text-amber-300 border border-amber-500/30">
              <Lock size={11} /> Admin Sandbox (ซ่อนจากหน้าบ้าน • ไม่กระทบ KPI)
            </span>
          </div>
          <h3 className="text-lg sm:text-xl font-bold tracking-tight">
            ระบบพนักงาน AI ข่าววิทย์-เทคโลก (08:30 น.) &amp; นวัตกรรมประยุกต์ใช้จริง 4 แกน (20:30 น.)
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            เขียนด้วย <strong className="text-[#FFC509]">Claude API (ภาษามนุษย์สละสลวย แบ่งย่อหน้า &amp; หัวข้ออ่านง่าย)</strong> • ภาพจริงเรนเดอร์{" "}
            <strong className="text-white">@2x Ultra-HD (2160×2160) โลโก้ STeP คมกริบ</strong> • เรียนรู้ยอด Engagement จริงจากเพจทุกสัปดาห์
          </p>
        </div>

        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() =>
            callAction("toggle_auto", {
              action: "save_settings",
              settings: { enabled: !settings.enabled },
            })
          }
          className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 border shrink-0 ${
            settings.enabled
              ? "bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-400 shadow-md"
              : "bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700"
          }`}
        >
          <Clock size={15} />
          <span>
            {settings.enabled
              ? "🟢 เปิดรันอัตโนมัติ (08:30 & 20:30)"
              : "⚪ ปิดรันอัตโนมัติชั่วคราว"}
          </span>
        </button>
      </div>

      {/* Real-Time Claude $10/Month Budget & Token Usage Meter */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <DollarSign size={16} />
            </div>
            <div>
              <div className="text-xs font-bold text-slate-800">
                มาตรวัดโควต้า Claude API รายเดือน ($
                {(claudeBudget?.limitUsd ?? 10).toFixed(2)} / เดือน)
              </div>
              <div className="text-[11px] text-slate-500">
                โมเดลปัจจุบัน:{" "}
                <span className="font-mono font-semibold text-slate-700">
                  {claudeBudget?.modelActive || "anthropic/claude-opus-5.6"}
                </span>
              </div>
            </div>
          </div>

          <span
            className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${
              claudeBudget?.connected
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-amber-50 text-amber-700 border-amber-200"
            }`}
          >
            {claudeBudget?.connected
              ? `คงเหลือ $${claudeBudget.remainingUsd.toFixed(4)} / $${claudeBudget.limitUsd.toFixed(2)}`
              : "สำรอง Gemini พร้อมทำงาน"}
          </span>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-600 font-medium">
              ยอดเงินที่ใช้ไปเดือนนี้:{" "}
              <strong className="text-slate-900 font-mono">
                ${(claudeBudget?.spendUsd || 0).toFixed(4)}
              </strong>{" "}
              / ${(claudeBudget?.limitUsd || 10).toFixed(2)}
            </span>
            <span className="font-mono font-bold text-slate-700">
              {budgetPercent}%
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                budgetPercent >= 85
                  ? "bg-rose-500"
                  : budgetPercent >= 60
                  ? "bg-amber-500"
                  : "bg-emerald-500"
              }`}
              style={{ width: `${Math.max(2, budgetPercent)}%` }}
            />
          </div>
          {claudeBudget?.walletCreditsDepleted && (
            <div className="mt-2 p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-[11px] text-amber-900 leading-relaxed">
              ⚠️ <strong>ตั้งเพดานคีย์ ${claudeBudget.limitUsd.toFixed(2)} สำเร็จแล้ว</strong> แต่ยอดเครดิตคงเหลือจริงในกระเป๋าหลัก OpenRouter (
              <a
                href="https://openrouter.ai/settings/credits"
                target="_blank"
                rel="noreferrer"
                className="underline font-bold"
              >
                openrouter.ai/settings/credits
              </a>
              ) หมดลงชั่วคราว — เมื่อเติมเครดิตเข้ากระเป๋าหลักแล้ว ระบบจะสลับกลับมาใช้ <strong>Claude Opus 5.6 / Sonnet 5.6</strong> เต็มประสิทธิภาพทันทีอัตโนมัติครับ
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
            <div className="text-slate-500">Tokens รวมเดือนนี้</div>
            <div className="font-mono font-bold text-slate-900 text-xs">
              {(claudeBudget?.monthlyTokensUsed || 0).toLocaleString()}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
            <div className="text-slate-500">Prompt / Completion</div>
            <div className="font-mono font-bold text-slate-900 text-xs">
              {(claudeBudget?.monthlyPromptTokens || 0).toLocaleString()} /{" "}
              {(claudeBudget?.monthlyCompletionTokens || 0).toLocaleString()}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
            <div className="text-slate-500">จำนวนครั้งที่เขียน/แก้</div>
            <div className="font-mono font-bold text-slate-900 text-xs">
              {claudeBudget?.generationsCount || 0} ครั้ง
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
            <div className="text-slate-500">รีเซ็ตงบรอบถัดไป</div>
            <div className="font-mono font-bold text-slate-900 text-xs">
              {claudeBudget?.resetsAt
                ? claudeBudget.resetsAt.slice(0, 10)
                : "วันที่ 1 ของเดือน"}
            </div>
          </div>
        </div>

        {elevenLabsQuota?.connected && (
          <div className="mt-2 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="text-slate-700">
              🎙️ <strong>ElevenLabs Voiceover ({elevenLabsQuota.modelId || "eleven_v4"}):</strong>{" "}
              <span className="font-semibold text-indigo-700">
                {elevenLabsQuota.voiceName || "Ohm - Thai Storyteller"}
              </span>
            </div>
            <div className="font-mono text-[11px] px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold">
              คงเหลือ {(elevenLabsQuota.remainingChars || 0).toLocaleString()} /{" "}
              {(elevenLabsQuota.characterLimit || 10000).toLocaleString()} ตัวอักษร
              {elevenLabsQuota.nextResetAt
                ? ` (รีเซ็ต ${elevenLabsQuota.nextResetAt})`
                : ""}
            </div>
          </div>
        )}
      </div>

      {/* Toast */}
      {toast && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            toast.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : toast.type === "error"
              ? "bg-rose-50 border-rose-200 text-rose-900"
              : "bg-blue-50 border-blue-200 text-blue-900"
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-slate-700 font-bold px-2"
          >
            ✕
          </button>
        </div>
      )}

      {/* Dual-Slot Manual Test Generator */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row gap-2.5">
          <input
            type="text"
            value={topicHint}
            onChange={(e) => setTopicHint(e.target.value)}
            placeholder="ระบุคีย์เวิร์ดที่อยากเน้น (เว้นว่างให้ AI เลือกข่าวต้นน้ำที่มีโอกาสไวรัลสูงสุดและไม่ซ้ำอัตโนมัติ)"
            className="flex-1 text-xs border border-slate-200 rounded-xl px-3.5 py-2.5 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
          <select
            value={testPillar}
            onChange={(e) => setTestPillar(e.target.value)}
            className="text-xs border border-slate-200 rounded-xl px-3 py-2.5 bg-slate-50 font-semibold text-slate-700"
          >
            <option value="auto">หมวดรอบค่ำ: หมุนเวียนตามวันอัตโนมัติ</option>
            <option value="cosmetic_health_food">
              🧴 แกน 1: สุขภาพ • เครื่องสำอาง • อาหารอนาคต
            </option>
            <option value="agritech_value">
              🌱 แกน 2: เกษตรมูลค่าสูง &amp; แปรรูป
            </option>
            <option value="regional_economy">
              📈 แกน 3: เศรษฐกิจ &amp; ธุรกิจภาคเหนือ
            </option>
            <option value="startup_playbook">
              💡 แกน 4: สตาร์ทอัพ &amp; เคล็ดลับทำธุรกิจ
            </option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              callAction("prop_img_morning", {
                action: "propose_topics_now",
                mediaFormat: "image",
                slot: "morning",
                sendToTelegram: true,
              })
            }
            className="px-3.5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
          >
            <Sun size={14} />
            <span>🌅 ส่ง 3 หัวข้อภาพนิ่งรอบเช้า (08:30) ให้เลือกใน Telegram</span>
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              callAction("prop_img_evening", {
                action: "propose_topics_now",
                mediaFormat: "image",
                slot: "evening",
                pillarOverride:
                  testPillar !== "auto" ? testPillar : undefined,
                sendToTelegram: true,
              })
            }
            className="px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
          >
            <Moon size={14} />
            <span>🌙 ส่ง 3 หัวข้อภาพนิ่งรอบค่ำ (20:30) ให้เลือกใน Telegram</span>
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              callAction("prop_vid_noon", {
                action: "propose_topics_now",
                mediaFormat: "video",
                slot: "video_noon",
                sendToTelegram: true,
              })
            }
            className="px-3.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
          >
            <Sparkles size={14} />
            <span>🎬 ส่ง 3 หัวข้อคลิปวิดีโอ 30 วิ (พุธ/ส./อา. 12:00) ให้เลือกใน Telegram</span>
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              callAction("gen_monthly", {
                action: "generate_monthly_highlights_now",
                sendToTelegram: true,
              })
            }
            className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-black text-[#FFC509] border border-[#FFC509]/40 font-bold text-xs flex items-center gap-2 shadow-xs cursor-pointer disabled:opacity-50"
          >
            {busyAction === "gen_monthly" ? (
              <RefreshCw size={14} className="animate-spin" />
            ) : (
              <Sparkles size={14} />
            )}
            <span>
              {busyAction === "gen_monthly"
                ? "กำลังสร้างคอลลาจ Monthly Highlights (3-5 ข่าวเด่น)..."
                : "🌟 สร้าง Monthly Highlights สิ้นเดือน (12:00 น.) ส่ง Telegram"}
            </span>
          </button>

          <button
            type="button"
            onClick={fetchState}
            disabled={loading || busyAction !== null}
            className="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer ml-auto"
            title="รีเฟรชข้อมูล"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* Live Artwork & Editorial Studio */}
      {selectedPost && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <ImageIcon size={14} className="text-amber-500" />
                Artwork @2x Retina (2160×2160 • โลโก้ STeP ต้นฉบับ)
              </span>
              {renderStatusBadge(selectedPost)}
            </div>

            <div
              className={`${
                selectedPost.slot === "monthly_highlights"
                  ? "aspect-[4/5]"
                  : "aspect-square"
              } w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-950 shadow-md`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={selectedPost.artworkPublicUrl}
                alt={selectedPost.sourceTitle}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="text-[11px] text-slate-600 space-y-1 bg-slate-50 p-3 rounded-xl border border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-800">
                  {selectedPost.pillar
                    ? PILLAR_LABELS[selectedPost.pillar]
                    : "🌍 ข่าววิทย์-เทคโลก"}
                </span>
                {selectedPost.totalTokens ? (
                  <span className="font-mono text-[10px] text-slate-500">
                    {selectedPost.totalTokens.toLocaleString()} tok (~$
                    {(selectedPost.estimatedCostUsd || 0).toFixed(4)})
                  </span>
                ) : null}
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate">
                  ต้นน้ำ: <strong>{selectedPost.sourceName}</strong>
                </span>
                <a
                  href={selectedPost.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-600 hover:underline font-semibold inline-flex items-center gap-1 shrink-0"
                >
                  เปิดต้นฉบับ <ExternalLink size={11} />
                </a>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <div className="text-xs font-bold text-slate-800">
                  คิวโพสต์: {selectedPost.targetPublishDate} •{" "}
                  {selectedPost.slot === "monthly_highlights"
                    ? `🌟 Monthly Highlights สิ้นเดือน ${
                        settings.monthlyHighlightsPublishTimeBkk || "12:00"
                      } น.`
                    : selectedPost.slot === "evening"
                    ? `🌙 รอบค่ำ ${settings.eveningPublishTimeBkk} น.`
                    : `🌅 รอบเช้า ${settings.publishTimeBkk} น.`}
                </div>
                <div className="text-[11px] text-slate-500">
                  ปรับแก้ข้อความหรือจุดโฟกัสรูปด้านล่าง แล้วกดเรนเดอร์ใหม่ได้ทันที
                </div>
              </div>

              {posts.length > 1 && (
                <select
                  value={selectedPost.id}
                  onChange={(e) => {
                    const found =
                      posts.find((p) => p.id === e.target.value) || null;
                    setSelectedPostId(e.target.value);
                    syncEditorWithPost(found);
                  }}
                  className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-slate-50 font-semibold text-slate-700 max-w-[290px]"
                >
                  {posts.slice(0, 16).map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.targetPublishDate}{" "}
                      {p.slot === "monthly_highlights"
                        ? "12:00 🌟"
                        : p.slot === "evening"
                        ? "20:30"
                        : "08:30"}
                      ]{" "}
                      {p.slot === "monthly_highlights"
                        ? `MONTHLY HIGHLIGHTS (${p.headlineLines?.[2] || ""})`
                        : p.headlineLines?.[0] || p.sourceTitle.slice(0, 26)}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  พาดหัวหลัก บรรทัด 1
                </label>
                <input
                  type="text"
                  value={editLine1}
                  onChange={(e) => setEditLine1(e.target.value)}
                  className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  พาดหัวหลัก บรรทัด 2
                </label>
                <input
                  type="text"
                  value={editLine2}
                  onChange={(e) => setEditLine2(e.target.value)}
                  className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  พาดหัวหลัก บรรทัด 3
                </label>
                <input
                  type="text"
                  value={editLine3}
                  onChange={(e) => setEditLine3(e.target.value)}
                  className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  พาดหัวรอง (1 บรรทัดด้านล่าง)
                </label>
                <input
                  type="text"
                  value={editSubheadline}
                  onChange={(e) => setEditSubheadline(e.target.value)}
                  className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  จุดโฟกัสภาพถ่ายจริง
                </label>
                <select
                  value={editPhotoPos}
                  onChange={(e) => setEditPhotoPos(e.target.value)}
                  className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2 bg-white"
                >
                  {editPhotoPos?.startsWith("focal:") && (
                    <option value={editPhotoPos}>
                      🎯 AI จัดจุดโฟกัสกึ่งกลาง ({editPhotoPos})
                    </option>
                  )}
                  <option value="auto">🎯 AI วิเคราะห์จุดโฟกัสวัตถุกึ่งกลางใหม่</option>
                  <option value="50% 15%">เน้นส่วนบน (ใบหน้าคนยืน)</option>
                  <option value="50% 35%">กึ่งกลางช่วงบน (50% 35%)</option>
                  <option value="50% 45%">กึ่งกลางภาพ (50% 45%)</option>
                  <option value="25% 25%">ดึงวัตถุฝั่งซ้ายเข้ากลาง</option>
                  <option value="75% 25%">ดึงวัตถุฝั่งขวาเข้ากลาง</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold text-slate-600">
                  เนื้อหาแคปชัน (ภาษามนุษย์สละสลวย • แบ่งย่อหน้า &amp; หัวข้อ • ปลอดวงเล็บอังกฤษพร่ำเพรื่อ)
                </label>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                  {captionLineCount} บรรทัดข้อความ
                </span>
              </div>
              <textarea
                rows={10}
                value={editCaption}
                onChange={(e) => setEditCaption(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-xl p-3 leading-relaxed"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={aiFeedbackPrompt}
                onChange={(e) => setAiFeedbackPrompt(e.target.value)}
                placeholder="สั่ง Claude เกลาเพิ่ม เช่น 'ขอภาษาพูดที่อบอุ่นขึ้นอีก' หรือ 'ยกตัวอย่างธุรกิจกาแฟเชียงใหม่'"
                className="flex-1 text-xs border border-slate-200 rounded-xl px-3 py-2 bg-slate-50"
              />
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={async () => {
                  await callAction("revise_draft", {
                    action: "revise_draft",
                    postId: selectedPost.id,
                    feedbackInstruction: aiFeedbackPrompt.trim() || undefined,
                    headlineLines: [editLine1, editLine2, editLine3].filter(
                      (s) => s.trim().length > 0
                    ),
                    subheadline: editSubheadline,
                    captionText: editCaption,
                    photoPosition: editPhotoPos,
                    sendToTelegram: true,
                  });
                  setAiFeedbackPrompt("");
                }}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
              >
                {busyAction === "revise_draft" ? (
                  <RefreshCw size={13} className="animate-spin" />
                ) : (
                  <Wand2 size={13} />
                )}
                <span>เรนเดอร์ @2x ใหม่ &amp; ส่ง Telegram</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={
                    busyAction !== null ||
                    selectedPost.status === "approved_scheduled" ||
                    selectedPost.status === "published"
                  }
                  onClick={() =>
                    callAction("approve_draft", {
                      action: "approve_draft",
                      postId: selectedPost.id,
                    })
                  }
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <CheckCircle2 size={14} />
                  <span>✅ OK อนุมัติเข้าคิวโพสต์</span>
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() =>
                    callAction("reject_draft", {
                      action: "reject_draft",
                      postId: selectedPost.id,
                    })
                  }
                  className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-rose-50 hover:text-rose-700 text-slate-600 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <XCircle size={14} />
                  <span>ยกเลิก</span>
                </button>
              </div>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => {
                  if (
                    confirm(
                      "ยืนยันโพสต์ข่าวและภาพ Artwork นี้ขึ้นเพจ Facebook (cmustep) และ Instagram (@cmustep) ทันทีใช่หรือไม่?"
                    )
                  ) {
                    callAction("publish_now", {
                      action: "publish_now",
                      postId: selectedPost.id,
                    });
                  }
                }}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {busyAction === "publish_now" ? (
                  <RefreshCw size={13} className="animate-spin" />
                ) : (
                  <Send size={13} />
                )}
                <span>🚀 โพสต์จริงลง FB + IG ทันที</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FULL REAL ENGAGEMENT ANALYTICS & WEEKLY AI SELF-LEARNING TABLE */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <TrendingUp size={17} className="text-indigo-600" />
              ตารางวิเคราะห์ยอด Engagement จริงรายโพสต์ (เพจ cmustep &amp; IG) &amp; การปรับน้ำหนักหัวข้ออัตโนมัติรายสัปดาห์
            </h4>
            <p className="text-xs text-slate-500">
              ซิงค์อัตโนมัติทุกวันอาทิตย์ 10:00 น. • สูตรคำนวณความสนใจเชิงลึก:{" "}
              <code className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                คะแนนความสนใจ = (Like × 1) + (Comment × 4) + (Share × 6)
              </code>
              {engagementWeights?.lastSyncedAt && (
                <span className="ml-2 text-slate-400">
                  (อัปเดตล่าสุด:{" "}
                  {new Date(engagementWeights.lastSyncedAt).toLocaleString(
                    "th-TH"
                  )}
                  )
                </span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              value={engagementSortBy}
              onChange={(e) =>
                setEngagementSortBy(e.target.value as "score" | "date")
              }
              className="text-xs border border-slate-200 rounded-xl px-3 py-2 bg-slate-50 font-semibold text-slate-700"
            >
              <option value="score">เรียงตามคะแนน Engagement สูงสุด</option>
              <option value="date">เรียงตามวันที่โพสต์ล่าสุด</option>
            </select>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                callAction("sync_engagement", { action: "sync_engagement" })
              }
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {busyAction === "sync_engagement" ? (
                <RefreshCw size={13} className="animate-spin" />
              ) : (
                <BarChart3 size={13} />
              )}
              <span>ดึงยอด Like / Comment / Share ล่าสุด</span>
            </button>
          </div>
        </div>

        {/* AI Weekly Learning Insight Banner */}
        {engagementWeights?.weeklyInsightSummaryThai && (
          <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 text-xs text-indigo-950 leading-relaxed">
            <strong>🧠 สรุปการเรียนรู้ของ AI สัปดาห์นี้:</strong>{" "}
            {engagementWeights.weeklyInsightSummaryThai}
          </div>
        )}

        {/* Table 1: Per-Pillar Weight Boost Summary */}
        {engagementWeights?.pillarSummaries &&
          engagementWeights.pillarSummaries.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="py-2.5 px-3.5 font-bold">
                      หมวดเนื้อหา (Content Pillar)
                    </th>
                    <th className="py-2.5 px-3 font-bold text-center">
                      จำนวนโพสต์ที่วิเคราะห์
                    </th>
                    <th className="py-2.5 px-3 font-bold text-right">
                      👍 รวม Likes
                    </th>
                    <th className="py-2.5 px-3 font-bold text-right">
                      💬 รวม Comments
                    </th>
                    <th className="py-2.5 px-3 font-bold text-right">
                      🔁 รวม Shares
                    </th>
                    <th className="py-2.5 px-3 font-bold text-right">
                      คะแนนเฉลี่ย / โพสต์
                    </th>
                    <th className="py-2.5 px-3.5 font-bold text-right">
                      น้ำหนักโบนัสที่ AI ปรับเพิ่มอัตโนมัติ
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {engagementWeights.pillarSummaries.map((s) => (
                    <tr key={s.pillar} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3.5 font-bold text-slate-800">
                        {s.pillarLabel}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-slate-600">
                        {s.postCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                        {s.totalLikes.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                        {s.totalComments.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                        {s.totalShares.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-indigo-700">
                        {s.avgEngagementScore.toFixed(1)}
                      </td>
                      <td className="py-2.5 px-3.5 text-right">
                        {s.postCount > 0 ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 font-mono">
                            +{s.learnedWeightBoost} คะแนนคัดข่าว
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-500 border border-slate-200 font-mono">
                            +0 (รอเก็บสถิติโพสต์แรก)
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

        {/* Table 2: Per-Post Real Engagement Table (cmustep FB & IG) */}
        {sortedAnalyzedPosts.length > 0 ? (
          <div className="overflow-x-auto rounded-xl border border-slate-200 max-h-[420px] overflow-y-auto custom-scrollbar relative">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-100 text-slate-700 shadow-xs z-20">
                <tr>
                  <th className="py-2.5 px-3.5 font-bold whitespace-nowrap">
                    วันที่โพสต์
                  </th>
                  <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                    ช่องทาง
                  </th>
                  <th className="py-2.5 px-3 font-bold min-w-[260px]">
                    เนื้อหา / หัวข้อโพสต์จริงบนเพจ cmustep
                  </th>
                  <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                    หมวดที่ AI จัดกลุ่ม
                  </th>
                  <th className="py-2.5 px-3 font-bold text-right whitespace-nowrap">
                    <span className="inline-flex items-center gap-1">
                      <Heart size={12} className="text-rose-500" /> Likes
                    </span>
                  </th>
                  <th className="py-2.5 px-3 font-bold text-right whitespace-nowrap">
                    <span className="inline-flex items-center gap-1">
                      <MessageCircle size={12} className="text-sky-600" />{" "}
                      Comments
                    </span>
                  </th>
                  <th className="py-2.5 px-3 font-bold text-right whitespace-nowrap">
                    <span className="inline-flex items-center gap-1">
                      <Share2 size={12} className="text-emerald-600" /> Shares
                    </span>
                  </th>
                  <th className="py-2.5 px-3.5 font-bold text-right whitespace-nowrap">
                    ⚡ คะแนนรวม
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedAnalyzedPosts.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-3.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {item.publishedAt.slice(0, 10)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {item.platform === "facebook" ? (
                        <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 font-bold text-[10px]">
                          📘 FB Page
                        </span>
                      ) : item.platform === "instagram" ? (
                        <span className="px-2 py-0.5 rounded-md bg-pink-50 text-pink-700 border border-pink-200 font-bold text-[10px]">
                          📸 IG
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200 font-bold text-[10px]">
                          📘+📸 FB &amp; IG
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-800 font-medium">
                      <div className="flex items-center justify-between gap-2">
                        <span className="line-clamp-1">{item.headline}</span>
                        <a
                          href={item.permalink}
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-600 hover:underline shrink-0 inline-flex items-center gap-0.5 text-[11px]"
                        >
                          ดูโพสต์ <ExternalLink size={10} />
                        </a>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold">
                        {item.pillarLabel}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-800">
                      {item.likes.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-800">
                      {item.comments.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-800">
                      {item.shares.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono font-bold text-indigo-700">
                      {item.engagementScore.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">
            คลิกปุ่ม{" "}
            <strong>&ldquo;ดึงยอด Like / Comment / Share ล่าสุด&rdquo;</strong>{" "}
            ด้านขวาบนเพื่อโหลดตารางวิเคราะห์รายโพสต์จากเพจ cmustep &amp; IG
          </div>
        )}
      </div>

      {/* Configuration Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Card 1: Telegram Bot */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <Send size={16} className="text-sky-500" />
              1. Telegram ตรวจข่าว (แบบ B)
            </h4>
            {settings.telegramBotTokenMasked && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                เชื่อมแล้ว
              </span>
            )}
          </div>

          <div className="space-y-2.5 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">
                Telegram Bot Token
              </label>
              <input
                type="password"
                value={tgTokenInput}
                onChange={(e) => setTgTokenInput(e.target.value)}
                placeholder={
                  settings.telegramBotTokenMasked || "วางรหัส Bot Token"
                }
                className="w-full border border-slate-200 rounded-lg px-3 py-2 font-mono text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-600 mb-1">
                Telegram Chat ID
              </label>
              <input
                type="text"
                value={settings.telegramChatId || ""}
                onChange={(e) =>
                  setSettings({ ...settings, telegramChatId: e.target.value })
                }
                className="w-full border border-slate-200 rounded-lg px-3 py-2 font-mono text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-600 mb-1">
                ตารางส่งตรวจใน Telegram
              </label>
              <select
                value={
                  settings.approvalScheduleMode ||
                  "weekday_plus_friday_weekend_batch"
                }
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    approvalScheduleMode: e.target.value,
                  })
                }
                className="w-full border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-semibold bg-white"
              >
                <option value="weekday_plus_friday_weekend_batch">
                  แบบ B: จ.–พฤ. รายวัน + ศุกร์รวบยอดเสาร์–อาทิตย์
                </option>
                <option value="daily">
                  แบบ A: ส่งตรวจทุกวัน (จ.–อา.) ล่วงหน้า 1 วัน
                </option>
              </select>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={async () => {
                  const patch: Record<string, any> = {
                    telegramChatId: settings.telegramChatId,
                    approvalScheduleMode: settings.approvalScheduleMode,
                  };
                  if (tgTokenInput.trim()) {
                    patch.telegramBotToken = tgTokenInput.trim();
                  }
                  await callAction("save_tg", {
                    action: "save_settings",
                    settings: patch,
                  });
                  await callAction("test_tg", {
                    action: "test_telegram",
                    telegramBotToken: tgTokenInput.trim() || undefined,
                    telegramChatId: settings.telegramChatId,
                  });
                  setTgTokenInput("");
                }}
                className="w-full py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs cursor-pointer"
              >
                💾 บันทึก &amp; ทดสอบ Telegram
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  callAction("reg_tg_wh", {
                    action: "register_telegram_webhook",
                    telegramBotToken: tgTokenInput.trim() || undefined,
                  })
                }
                className="w-full py-2 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Link2 size={13} />
                <span>ผูก Webhook รับปุ่มกด OK</span>
              </button>
            </div>
          </div>
        </div>

        {/* Card 2: Meta Graph API */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <ShieldCheck size={16} className="text-blue-600" />
              2. เพจ FB (cmustep) &amp; IG
            </h4>
            {settings.metaPageId && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                Token ถาวรพร้อมใช้
              </span>
            )}
          </div>

          <div className="space-y-2 text-xs">
            {settings.metaPageId && (
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-[11px] space-y-0.5 text-slate-700">
                <div className="truncate">
                  📘 <strong>FB:</strong> {settings.metaPageName}
                </div>
                <div>
                  📸 <strong>IG:</strong>{" "}
                  {settings.metaIgUsername
                    ? `@${settings.metaIgUsername}`
                    : "-"}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={settings.metaAppId || ""}
                onChange={(e) =>
                  setSettings({ ...settings, metaAppId: e.target.value })
                }
                placeholder="Meta App ID"
                className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 font-mono text-xs"
              />
              <input
                type="password"
                value={metaAppSecretInput}
                onChange={(e) => setMetaAppSecretInput(e.target.value)}
                placeholder={settings.metaAppSecretMasked || "App Secret"}
                className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 font-mono text-xs"
              />
            </div>

            <input
              type="password"
              value={metaRawTokenInput}
              onChange={(e) => setMetaRawTokenInput(e.target.value)}
              placeholder={
                settings.metaPageAccessTokenMasked || "วาง Token ใหม่หากต้องการเปลี่ยน"
              }
              className="w-full border border-slate-200 rounded-lg px-3 py-2 font-mono text-xs"
            />

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                disabled={busyAction !== null || !metaRawTokenInput.trim()}
                onClick={async () => {
                  await callAction("exchange_meta", {
                    action: "exchange_meta_token",
                    inputAccessToken: metaRawTokenInput.trim(),
                    metaAppId: settings.metaAppId,
                    metaAppSecret: metaAppSecretInput.trim() || undefined,
                  });
                  setMetaRawTokenInput("");
                  setMetaAppSecretInput("");
                }}
                className="w-full py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer disabled:opacity-40"
              >
                🪄 แปลงเป็น Token ถาวร &amp; ผูกเพจ/IG
              </button>

              <button
                type="button"
                disabled={busyAction !== null || !settings.metaPageId}
                onClick={() => callAction("test_meta", { action: "test_meta" })}
                className="w-full py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer disabled:opacity-40"
              >
                🔍 ตรวจสอบการเชื่อมต่อ FB &amp; IG
              </button>
            </div>
          </div>
        </div>

        {/* Card 3: Claude Key, Master STeP Logo & Dual Schedule */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <Settings size={16} className="text-amber-500" />
            3. Claude API, โลโก้ &amp; เวลาโพสต์ 2 รอบ
          </h4>

          <div className="space-y-2 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">
                Claude API Key (OpenRouter sk-or-v1-...)
              </label>
              <input
                type="password"
                value={openRouterKeyInput}
                onChange={(e) => setOpenRouterKeyInput(e.target.value)}
                placeholder={
                  settings.openRouterApiKeyMasked || "sk-or-v1-..."
                }
                className="w-full border border-slate-200 rounded-lg px-3 py-1.5 font-mono text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-600 mb-1">
                ElevenLabs API Key (เสียงพากย์ไทย Reels • sk_...)
              </label>
              <input
                type="password"
                value={elevenLabsKeyInput}
                onChange={(e) => setElevenLabsKeyInput(e.target.value)}
                placeholder={
                  settings.elevenLabsApiKeyMasked || "sk_..."
                }
                className="w-full border border-slate-200 rounded-lg px-3 py-1.5 font-mono text-xs mb-1.5"
              />
              <select
                value={settings.elevenLabsVoiceId || "2rg92Q2u0RWu8LiUcLQA"}
                onChange={(e) => {
                  const vMap: Record<string, string> = {
                    "2rg92Q2u0RWu8LiUcLQA": "Mart - Podcast (Official STeP)",
                    tKtPl8obOBs5uPMei6yN: "Ohm - Thai Storyteller & Explainer",
                    bcdIY58WBBzAMmef52NW: "Zie - Friendly Thai Tech Narrator",
                    "7XW5JhaNn90bnFojQ5DA": "Mali - Natural & Clear Thai (หญิง)",
                    JTfQv1rq84UdcXVunY5m: "Ake - Podcast Friendly",
                    UjBxWv1V7fV0cO58n675: "Beam - Thai Social Media (หญิง)",
                  };
                  setSettings({
                    ...settings,
                    elevenLabsVoiceId: e.target.value,
                    elevenLabsVoiceName: vMap[e.target.value] || "Mart - Podcast",
                  });
                }}
                className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold bg-slate-50"
              >
                <option value="2rg92Q2u0RWu8LiUcLQA">
                  🎙️ Mart - Podcast — เสียงหลักที่กำหนด (2rg92Q2u0RWu8LiUcLQA)
                </option>
                <option value="tKtPl8obOBs5uPMei6yN">
                  🎙️ Ohm — นักเล่าเรื่องสารคดีไทย (ชาย)
                </option>
                <option value="bcdIY58WBBzAMmef52NW">
                  🎙️ Zie — ผู้บรรยายเทคโนโลยีนุ่มนวล (ชาย)
                </option>
                <option value="7XW5JhaNn90bnFojQ5DA">
                  🎙️ Mali — ผู้บรรยายความรู้ชัดเจนอบอุ่น (หญิง)
                </option>
                <option value="JTfQv1rq84UdcXVunY5m">
                  🎙️ Ake — โทนพอดแคสต์เป็นกันเอง (ชาย)
                </option>
                <option value="UjBxWv1V7fV0cO58n675">
                  🎙️ Beam — โทนโซเชียลสดใส (หญิง)
                </option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-600 mb-1">
                Pixabay Video API Key (ฟุตเทจวิดีโอ HD ฟรี • แทน Pexels)
              </label>
              <input
                type="password"
                value={pixabayKeyInput}
                onChange={(e) => setPixabayKeyInput(e.target.value)}
                placeholder={
                  settings.pixabayApiKeyMasked ||
                  "วาง Pixabay API Key จาก pixabay.com/api/docs/"
                }
                className="w-full border border-slate-200 rounded-lg px-3 py-1.5 font-mono text-xs"
              />
            </div>

            <div className="p-2.5 rounded-xl bg-slate-900 flex items-center justify-between gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={
                  settings.customLogoDataUri || "/step_artwork_logo_white.png"
                }
                alt="STeP Master Logo"
                className="h-8 w-auto object-contain"
              />
              <label className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 shrink-0">
                <Upload size={12} />
                <span>อัปโหลดโลโก้ใหม่</span>
                <input
                  type="file"
                  accept="image/png,image/svg+xml"
                  onChange={handleLogoFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <div>
                <label className="block font-semibold text-slate-600 mb-1 text-[11px]">
                  ส่งตรวจ
                </label>
                <input
                  type="time"
                  value={settings.draftTimeBkk || "10:00"}
                  onChange={(e) =>
                    setSettings({ ...settings, draftTimeBkk: e.target.value })
                  }
                  className="w-full border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1 text-[11px]">
                  โพสต์เช้า
                </label>
                <input
                  type="time"
                  value={settings.publishTimeBkk || "08:30"}
                  onChange={(e) =>
                    setSettings({ ...settings, publishTimeBkk: e.target.value })
                  }
                  className="w-full border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1 text-[11px]">
                  โพสต์ค่ำ
                </label>
                <input
                  type="time"
                  value={settings.eveningPublishTimeBkk || "20:30"}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      eveningPublishTimeBkk: e.target.value,
                    })
                  }
                  className="w-full border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold"
                />
              </div>
            </div>

            <div className="space-y-1 pt-0.5 text-[11px]">
              <label className="flex items-center gap-2 cursor-pointer font-semibold text-emerald-800">
                <input
                  type="checkbox"
                  checked={settings.publishToFacebook !== false}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      publishToFacebook: e.target.checked,
                    })
                  }
                />
                <span>📘 โพสต์ลงเพจ Facebook (cmustep)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer font-semibold text-pink-700">
                <input
                  type="checkbox"
                  checked={settings.publishToInstagram !== false}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      publishToInstagram: e.target.checked,
                    })
                  }
                />
                <span>📸 โพสต์คู่ลง Instagram (@cmustep) ทุกโพสต์อัตโนมัติ</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.enableEveningSlot !== false}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      enableEveningSlot: e.target.checked,
                    })
                  }
                />
                <span>เปิดรอบค่ำ 20:30 น. (4 แกนประยุกต์ใช้ในไทย/ภาคเหนือ)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.enableMonthlyHighlights !== false}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      enableMonthlyHighlights: e.target.checked,
                    })
                  }
                />
                <span>
                  เปิดโพสต์ MONTHLY HIGHLIGHTS เที่ยงวัน (12:00 น.) ของวันสิ้นเดือนอัตโนมัติ
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.enableSoftStepTieIn !== false}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      enableSoftStepTieIn: e.target.checked,
                    })
                  }
                />
                <span>แทรกประโยคเชื่อมบริการ STeP แบบสุภาพในรอบค่ำที่ตรงสาย</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settings.postSourceInFirstComment)}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      postSourceInFirstComment: e.target.checked,
                    })
                  }
                />
                <span>วางลิงก์ต้นฉบับใน First Comment บน Facebook</span>
              </label>
            </div>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={async () => {
                const patch: Record<string, any> = {
                  publishToFacebook: settings.publishToFacebook !== false,
                  publishToInstagram: settings.publishToInstagram !== false,
                  draftTimeBkk: settings.draftTimeBkk,
                  publishTimeBkk: settings.publishTimeBkk,
                  eveningPublishTimeBkk: settings.eveningPublishTimeBkk,
                  enableEveningSlot: settings.enableEveningSlot,
                  enableMonthlyHighlights:
                    settings.enableMonthlyHighlights !== false,
                  monthlyHighlightsPublishTimeBkk:
                    settings.monthlyHighlightsPublishTimeBkk || "12:00",
                  enableSoftStepTieIn: settings.enableSoftStepTieIn,
                  postSourceInFirstComment: settings.postSourceInFirstComment,
                };
                if (openRouterKeyInput.trim()) {
                  patch.openRouterApiKey = openRouterKeyInput.trim();
                  patch.aiEngine = "claude";
                }
                if (elevenLabsKeyInput.trim()) {
                  patch.elevenLabsApiKey = elevenLabsKeyInput.trim();
                }
                if (pixabayKeyInput.trim()) {
                  patch.pixabayApiKey = pixabayKeyInput.trim();
                }
                if (settings.elevenLabsVoiceId) {
                  patch.elevenLabsVoiceId = settings.elevenLabsVoiceId;
                  patch.elevenLabsVoiceName = settings.elevenLabsVoiceName;
                }
                await callAction("save_prefs", {
                  action: "save_settings",
                  settings: patch,
                });
                setOpenRouterKeyInput("");
                setElevenLabsKeyInput("");
                setPixabayKeyInput("");
              }}
              className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs cursor-pointer"
            >
              💾 บันทึกการตั้งค่าทั้งหมด
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
