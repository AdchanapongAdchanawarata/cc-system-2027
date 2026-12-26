"use client";

import React, { useEffect, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  Lock,
  RefreshCw,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Upload,
  Wand2,
  XCircle,
} from "lucide-react";

interface NewsroomPost {
  id: string;
  targetPublishDate: string;
  status:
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
  approvedBy?: string;
  approvedAt?: string;
  fbPermalink?: string;
  igPermalink?: string;
  publishedAt?: string;
  errorMessage?: string;
}

export default function AiNewsroomSandboxHub() {
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  const [hasGeminiKey, setHasGeminiKey] = useState(false);
  const [settings, setSettings] = useState<any>({
    enabled: false,
    aiEngine: "gemini",
    draftTimeBkk: "10:00",
    publishTimeBkk: "08:30",
    accentColor: "#FFC509",
    postSourceInFirstComment: true,
    publishToFacebook: true,
    publishToInstagram: true,
    enableCcKpiIntegration: false,
    telegramChatId: "",
    metaAppId: "",
    metaPageId: "",
    metaPageName: "",
    metaIgBusinessId: "",
    metaIgUsername: "",
  });

  // Token inputs (kept empty unless user pastes a new secret)
  const [tgTokenInput, setTgTokenInput] = useState("");
  const [metaAppSecretInput, setMetaAppSecretInput] = useState("");
  const [metaRawTokenInput, setMetaRawTokenInput] = useState("");
  const [topicHint, setTopicHint] = useState("");

  const [posts, setPosts] = useState<NewsroomPost[]>([]);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);

  // Live Studio Editor fields for selected post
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
        setHasGeminiKey(Boolean(data.hasGeminiKey));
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

  const renderStatusBadge = (status: NewsroomPost["status"]) => {
    switch (status) {
      case "draft_pending_approval":
        return (
          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
            ⏳ รอกด OK ใน Telegram
          </span>
        );
      case "approved_scheduled":
        return (
          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
            ✅ อนุมัติแล้ว (รอโพสต์ {settings.publishTimeBkk} น.)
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
    <div className="space-y-6 pb-8">
      {/* Top Sandbox Isolation Header */}
      <div className="bg-slate-900 text-white rounded-2xl p-5 sm:p-6 border border-slate-800 shadow-lg flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FFC509] text-slate-950">
              <Bot size={13} /> CMU STeP Agentic AI Creator
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-800 text-amber-300 border border-amber-500/30">
              <Lock size={11} /> Admin Sandbox (ซ่อนจากหน้าบ้าน • ไม่นับรวม KPI / Save Cost)
            </span>
          </div>
          <h3 className="text-lg sm:text-xl font-bold tracking-tight">
            ระบบพนักงาน AI ข่าววิทยาศาสตร์ เทคโนโลยี &amp; นวัตกรรมโลก (Cloud 24 ชม.)
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            คัดข่าวต่างประเทศน่าเชื่อถือ + ภาพถ่ายจริง + เรียบเรียงสำนวนมนุษย์ ≤ 5 บรรทัดด้วย{" "}
            <strong className="text-[#FFC509]">Gemini Cloud (ฟรี)</strong> + เรนเดอร์ Artwork{" "}
            <strong className="text-white">1080×1080 ฟอนต์ LINE Seed Sans TH</strong> ส่งตรวจล่วงหน้า 1 วันใน{" "}
            <strong className="text-sky-300">Telegram ({settings.draftTimeBkk} น.)</strong> ก่อนโพสต์จริงลง{" "}
            <strong className="text-emerald-300">FB Page (cmustep) &amp; IG ({settings.publishTimeBkk} น.)</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              callAction("toggle_auto", {
                action: "save_settings",
                settings: { enabled: !settings.enabled },
              })
            }
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 border ${
              settings.enabled
                ? "bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-400 shadow-md"
                : "bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700"
            }`}
          >
            <Clock size={15} />
            <span>
              {settings.enabled
                ? "🟢 เปิดรันอัตโนมัติทุกวัน (10:00 → 08:30)"
                : "⚪ ปิดรันอัตโนมัติชั่วคราว (โหมดทดสอบมือ)"}
            </span>
          </button>
        </div>
      </div>

      {/* Status Toast */}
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

      {/* Quick Action Bar: Generate New Draft Immediately */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-2.5">
          <input
            type="text"
            value={topicHint}
            onChange={(e) => setTopicHint(e.target.value)}
            placeholder="ระบุหัวข้อที่อยากเน้น (เว้นว่างเพื่อให้ AI เลือกข่าววิทย์/เทคโลกที่กำลังเป็นกระแสสูงสุดอัตโนมัติ)"
            className="flex-1 text-xs border border-slate-200 rounded-xl px-3.5 py-2.5 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              callAction("generate_draft_now", {
                action: "generate_draft_now",
                preferredTopicHint: topicHint.trim() || undefined,
                sendToTelegram: true,
              })
            }
            className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold text-xs flex items-center gap-2 shadow-xs cursor-pointer disabled:opacity-50"
          >
            {busyAction === "generate_draft_now" ? (
              <RefreshCw size={14} className="animate-spin" />
            ) : (
              <Sparkles size={14} />
            )}
            <span>
              {busyAction === "generate_draft_now"
                ? "กำลังค้นข่าวต่างประเทศ + เรนเดอร์ภาพ STeP..."
                : "⚡ ทดลองคัดข่าว + สร้าง Artwork ส่ง Telegram ทันที"}
            </span>
          </button>
          <button
            type="button"
            onClick={fetchState}
            disabled={loading || busyAction !== null}
            className="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
            title="รีเฟรชข้อมูล"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* Live Artwork & Editorial Studio */}
      {selectedPost && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Rendered 1080x1080 STeP Artwork */}
          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <ImageIcon size={14} className="text-amber-500" />
                ตัวอย่างภาพจริง 1080×1080 (LINE Seed Sans TH)
              </span>
              {renderStatusBadge(selectedPost.status)}
            </div>

            <div className="aspect-square w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-950 shadow-md">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={selectedPost.artworkPublicUrl}
                alt={selectedPost.sourceTitle}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="text-[11px] text-slate-500 flex items-center justify-between gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
              <span className="truncate">
                แหล่งข่าว: <strong className="text-slate-700">{selectedPost.sourceName}</strong>
              </span>
              <a
                href={selectedPost.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="text-blue-600 hover:underline font-semibold inline-flex items-center gap-1 shrink-0"
              >
                ต้นฉบับ <ExternalLink size={11} />
              </a>
            </div>

            {(selectedPost.fbPermalink || selectedPost.igPermalink) && (
              <div className="flex flex-wrap gap-2 pt-1">
                {selectedPost.fbPermalink && (
                  <a
                    href={selectedPost.fbPermalink}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-bold px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 inline-flex items-center gap-1"
                  >
                    📘 ดูโพสต์จริงบน Facebook <ExternalLink size={12} />
                  </a>
                )}
                {selectedPost.igPermalink && (
                  <a
                    href={selectedPost.igPermalink}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-bold px-3 py-1.5 rounded-lg bg-pink-50 text-pink-700 border border-pink-200 inline-flex items-center gap-1"
                  >
                    📸 ดูโพสต์จริงบน IG <ExternalLink size={12} />
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Right: Headline, 5-Line Caption & Interactive Controls */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <div className="text-xs font-bold text-slate-800">
                  กำหนดโพสต์วันที่: {selectedPost.targetPublishDate} (เวลา {settings.publishTimeBkk} น.)
                </div>
                <div className="text-[11px] text-slate-500">
                  ปรับแก้ข้อความหรือจุดโฟกัสรูปด้านล่าง แล้วกดเรนเดอร์ใหม่ได้ทันที
                </div>
              </div>

              {posts.length > 1 && (
                <select
                  value={selectedPost.id}
                  onChange={(e) => {
                    const found = posts.find((p) => p.id === e.target.value) || null;
                    setSelectedPostId(e.target.value);
                    syncEditorWithPost(found);
                  }}
                  className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-slate-50 font-semibold text-slate-700"
                >
                  {posts.slice(0, 12).map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.targetPublishDate}] {p.headlineLines?.[0] || p.sourceTitle.slice(0, 28)}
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
                  <option value="50% 15%">เน้นส่วนบน (ใบหน้าคนยืน)</option>
                  <option value="50% 20%">ค่ามาตรฐาน (50% 20%)</option>
                  <option value="50% 45%">กึ่งกลางภาพ (50% 45%)</option>
                  <option value="25% 25%">ชิดซ้าย (25% 25%)</option>
                  <option value="75% 25%">ชิดขวา (75% 25%)</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold text-slate-600">
                  แคปชันโพสต์ FB &amp; IG (กฎเหล็ก ≤ 5 บรรทัด • สำนวนเป็นกันเอง • ชวนคุย)
                </label>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                    captionLineCount <= 5
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-rose-100 text-rose-800"
                  }`}
                >
                  {captionLineCount} / 5 บรรทัด
                </span>
              </div>
              <textarea
                rows={5}
                value={editCaption}
                onChange={(e) => setEditCaption(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-xl p-3 leading-relaxed"
              />
            </div>

            {/* AI Instruction Bar */}
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={aiFeedbackPrompt}
                onChange={(e) => setAiFeedbackPrompt(e.target.value)}
                placeholder="หรือสั่ง AI แก้สำนวน เช่น 'ขอพาดหัวตื่นเต้นขึ้น' / 'ชวนคุยเรื่องผลกระทบในไทย'"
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
                <span>เรนเดอร์ใหม่ &amp; ส่ง Telegram</span>
              </button>
            </div>

            {/* Approval & Direct Publish Buttons */}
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
                  <span>✅ OK อนุมัติรอโพสต์ {settings.publishTimeBkk} น.</span>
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
                      "ยืนยันโพสต์ข่าวและภาพ Artwork นี้ขึ้นเพจ Facebook (cmustep) และ Instagram ทันทีใช่หรือไม่?"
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

      {/* Configuration Grid: 1) Telegram Bot  2) Facebook (cmustep) & IG  3) Brand Logo & Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Card 1: Telegram Approval Bot */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <Send size={16} className="text-sky-500" />
              1. ตั้งค่า Telegram ตรวจข่าว (D-1)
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
                Telegram Bot Token (จาก @BotFather)
              </label>
              <input
                type="password"
                value={tgTokenInput}
                onChange={(e) => setTgTokenInput(e.target.value)}
                placeholder={
                  settings.telegramBotTokenMasked || "วางรหัส เช่น 78123456:AAF..."
                }
                className="w-full border border-slate-200 rounded-lg px-3 py-2 font-mono text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-600 mb-1">
                Telegram Chat ID ผู้ตรวจ / กลุ่มตรวจข่าว
              </label>
              <input
                type="text"
                value={settings.telegramChatId || ""}
                onChange={(e) =>
                  setSettings({ ...settings, telegramChatId: e.target.value })
                }
                placeholder="เช่น 123456789 หรือ -100123456789"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 font-mono text-xs"
              />
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={async () => {
                  const patch: Record<string, any> = {
                    telegramChatId: settings.telegramChatId,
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
                💾 บันทึก &amp; ส่งข้อความทดสอบเข้า Telegram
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
                <span>ผูกปุ่มกด OK อัตโนมัติ (Register Webhook)</span>
              </button>
            </div>
          </div>
        </div>

        {/* Card 2: Meta Graph API (Facebook Page cmustep + Instagram) */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <ShieldCheck size={16} className="text-blue-600" />
              2. เชื่อมเพจ FB (cmustep) &amp; IG
            </h4>
            {settings.metaPageName && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 truncate max-w-[140px]">
                {settings.metaPageName}
              </span>
            )}
          </div>

          <div className="space-y-2 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">
                  Meta App ID (ถ้ามี)
                </label>
                <input
                  type="text"
                  value={settings.metaAppId || ""}
                  onChange={(e) =>
                    setSettings({ ...settings, metaAppId: e.target.value })
                  }
                  placeholder="App ID"
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">
                  App Secret (แปลง Token ถาวร)
                </label>
                <input
                  type="password"
                  value={metaAppSecretInput}
                  onChange={(e) => setMetaAppSecretInput(e.target.value)}
                  placeholder={settings.metaAppSecretMasked || "App Secret"}
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-600 mb-1">
                วาง Access Token (ระบบแปลงเป็น Token ถาวร + ดึง ID เพจ/IG ให้อัตโนมัติ)
              </label>
              <input
                type="password"
                value={metaRawTokenInput}
                onChange={(e) => setMetaRawTokenInput(e.target.value)}
                placeholder={
                  settings.metaPageAccessTokenMasked || "EAABwzLixnjYBO..."
                }
                className="w-full border border-slate-200 rounded-lg px-3 py-2 font-mono text-xs"
              />
            </div>

            {settings.metaPageId && (
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-[11px] space-y-0.5 text-slate-700">
                <div>
                  📘 <strong>FB Page:</strong> {settings.metaPageName || "-"}{" "}
                  <span className="font-mono text-slate-400">
                    ({settings.metaPageId})
                  </span>
                </div>
                <div>
                  📸 <strong>Instagram:</strong>{" "}
                  {settings.metaIgUsername
                    ? `@${settings.metaIgUsername} (${settings.metaIgBusinessId})`
                    : "ยังไม่พบ IG Business ผูกกับเพจ"}
                </div>
              </div>
            )}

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
                🪄 แปลงเป็น Token ถาวร &amp; ดึงเพจ cmustep + IG อัตโนมัติ
              </button>

              <button
                type="button"
                disabled={busyAction !== null || !settings.metaPageId}
                onClick={() => callAction("test_meta", { action: "test_meta" })}
                className="w-full py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer disabled:opacity-40"
              >
                🔍 ตรวจสอบสถานะการเชื่อมต่อ FB &amp; IG
              </button>
            </div>
          </div>
        </div>

        {/* Card 3: AI Engine, Official STeP Logo & Schedule */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3.5">
          <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <Settings size={16} className="text-amber-500" />
            3. โลโก้ STeP, เวลาโพสต์ &amp; AI Engine
          </h4>

          <div className="space-y-2.5 text-xs">
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center justify-between">
              <span>
                🧠 <strong>Gemini Cloud Engine:</strong>
              </span>
              <span className="font-bold">
                {hasGeminiKey ? "พร้อมใช้งาน (ฟรี 0 บาท)" : "รอตั้งค่า GEMINI_API_KEY"}
              </span>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-900 flex items-center justify-between gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={
                  settings.customLogoDataUri || "/step_artwork_logo_white.png"
                }
                alt="STeP Logo"
                className="h-8 w-auto object-contain"
              />
              <label className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 shrink-0">
                <Upload size={12} />
                <span>เปลี่ยนโลโก้</span>
                <input
                  type="file"
                  accept="image/png,image/svg+xml"
                  onChange={handleLogoFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">
                  ส่งตรวจ (D-1)
                </label>
                <input
                  type="time"
                  value={settings.draftTimeBkk || "10:00"}
                  onChange={(e) =>
                    setSettings({ ...settings, draftTimeBkk: e.target.value })
                  }
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">
                  โพสต์จริง (Day D)
                </label>
                <input
                  type="time"
                  value={settings.publishTimeBkk || "08:30"}
                  onChange={(e) =>
                    setSettings({ ...settings, publishTimeBkk: e.target.value })
                  }
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                />
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settings.publishToFacebook)}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      publishToFacebook: e.target.checked,
                    })
                  }
                />
                <span>โพสต์ลง Facebook Page (cmustep)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settings.publishToInstagram)}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      publishToInstagram: e.target.checked,
                    })
                  }
                />
                <span>โพสต์ลง Instagram Business คู่ขนาน</span>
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
                <span>วางลิงก์ข่าวต้นฉบับใน First Comment (รักษา Reach)</span>
              </label>
            </div>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                callAction("save_prefs", {
                  action: "save_settings",
                  settings: {
                    draftTimeBkk: settings.draftTimeBkk,
                    publishTimeBkk: settings.publishTimeBkk,
                    publishToFacebook: settings.publishToFacebook,
                    publishToInstagram: settings.publishToInstagram,
                    postSourceInFirstComment: settings.postSourceInFirstComment,
                  },
                })
              }
              className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs cursor-pointer"
            >
              💾 บันทึกเวลาและช่องทางโพสต์
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
