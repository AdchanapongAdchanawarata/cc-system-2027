"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  Copy,
  Check,
  Receipt,
  Sparkles,
  QrCode,
  ShieldCheck,
  RefreshCw,
  Upload,
  AlertCircle,
  ImagePlus,
  Loader2,
} from "lucide-react";

interface BillItem {
  id: string;
  memberCode?: string;
  nick: string;
  displayName: string;
  note?: string;
  amount: number;
  paid: boolean;
  paidAt?: string;
  paidOrder?: number;
  paidMethod?: "slip" | "collector_self" | "cash_manual";
  slipRef?: string;
  slipBank?: string;
}

interface BillDetail {
  id: string;
  title: string;
  collectorName: string;
  collectorPhone?: string;
  expectedReceiverName?: string;
  qrLineMessageId?: string;
  qrDataUrl?: string;
  totalAmount: number;
  status: "open" | "completed" | "cancelled";
  createdAt: string;
  completedAt?: string;
  items: BillItem[];
}

function formatMoney(n: number): string {
  return Number.isInteger(n)
    ? n.toLocaleString("en-US")
    : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Resize image client-side so mobile slip screenshots upload in <1s without hitting body limits
 */
async function compressImageToDataUrl(
  file: File,
  maxDim: number = 1280,
  quality: number = 0.84
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("อ่านไฟล์รูปภาพไม่สำเร็จ"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("รูปแบบไฟล์รูปภาพไม่รองรับ"));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function BillReceiptContent() {
  const searchParams = useSearchParams();
  const billId = searchParams.get("id") || "";

  const [bill, setBill] = useState<BillDetail | null>(null);
  const [recentBills, setRecentBills] = useState<BillDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedPhone, setCopiedPhone] = useState(false);

  // Slip Upload State
  const [selectedItemId, setSelectedItemId] = useState<string>("auto");
  const [isVerifyingSlip, setIsVerifyingSlip] = useState(false);
  const [isUploadingQr, setIsUploadingQr] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const slipInputRef = useRef<HTMLInputElement>(null);
  const qrInputRef = useRef<HTMLInputElement>(null);
  const pendingDirectItemRef = useRef<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      if (billId) {
        const res = await fetch(`/api/bills?id=${encodeURIComponent(billId)}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (json.success && json.bill) {
          setBill(json.bill);
        }
      } else {
        const res = await fetch("/api/bills", { cache: "no-store" });
        const json = await res.json();
        if (json.success && Array.isArray(json.bills)) {
          setRecentBills(json.bills);
          const firstOpen = json.bills.find((b: BillDetail) => b.status === "open");
          setBill(firstOpen || json.bills[0] || null);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [billId]);

  const handleSlipFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !bill) return;

    const targetItem = pendingDirectItemRef.current || selectedItemId;
    pendingDirectItemRef.current = null;

    setIsVerifyingSlip(true);
    setFeedback(null);

    try {
      const dataUrl = await compressImageToDataUrl(file, 1280, 0.85);
      const res = await fetch("/api/bills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify_slip",
          billId: bill.id,
          itemId: targetItem,
          imageBase64: dataUrl,
          mimeType: "image/jpeg",
        }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          text: json.error || "ตรวจสอบสลิปไม่ผ่าน กรุณาลองใหม่อีกครั้งค่ะ",
        });
        return;
      }

      if (json.bill) {
        setBill(json.bill);
      }
      setSelectedItemId("auto");
      const pItem = json.paidItem;
      setFeedback({
        type: "success",
        text: pItem
          ? `ยืนยันสลิปสำเร็จ! ตัดยอดของ ${pItem.displayName} (฿${formatMoney(pItem.amount)}) เรียบร้อยแล้วค่ะ 🎉`
          : "ยืนยันสลิปและตัดยอดเรียบร้อยแล้วค่ะ 🎉",
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "เกิดข้อผิดพลาดในการอัปโหลดสลิป",
      });
    } finally {
      setIsVerifyingSlip(false);
    }
  };

  const handleQrFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !bill) return;

    setIsUploadingQr(true);
    setFeedback(null);
    try {
      const qrDataUrl = await compressImageToDataUrl(file, 480, 0.82);
      const res = await fetch("/api/bills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "attach_qr",
          billId: bill.id,
          qrDataUrl,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          text: json.error || "แนบรูป QR ไม่สำเร็จ",
        });
        return;
      }
      if (json.bill) setBill(json.bill);
      setFeedback({
        type: "success",
        text: "แนบรูป QR รับเงินเข้ากับบิลเรียบร้อยแล้วค่ะ 📌",
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "แนบรูป QR ไม่สำเร็จ",
      });
    } finally {
      setIsUploadingQr(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F4FAFA] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <div className="w-9 h-9 rounded-full border-3 border-[#5EC5B2] border-t-transparent animate-spin" />
          <p className="text-sm font-semibold">กำลังโหลดข้อมูลบิลน้อง CC ขุนทอง...</p>
        </div>
      </div>
    );
  }

  if (!bill) {
    return (
      <div className="min-h-screen bg-[#F4FAFA] flex items-center justify-center p-6">
        <div className="bg-white max-w-md w-full rounded-3xl p-8 shadow-xl border border-slate-200 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-teal-50 text-[#5EC5B2] flex items-center justify-center mx-auto">
            <Receipt size={28} />
          </div>
          <h1 className="text-lg font-black text-slate-900">ยังไม่มีบิลที่เปิดอยู่</h1>
          <p className="text-xs text-slate-500 leading-relaxed">
            สามารถเปิดบิลใหม่ในกลุ่ม LINE ได้ทันทีโดยพิมพ์ เช่น
            <br />
            <code className="px-2 py-1 rounded bg-slate-100 text-slate-800 font-mono inline-block mt-1.5">
              น้อง CC เปิดบิล กาแฟ เยียร์ 50 นิน 50 โอ๊ต 45
            </code>
          </p>
        </div>
      </div>
    );
  }

  const paidItems = bill.items.filter((i) => i.paid);
  const unpaidItems = bill.items.filter((i) => !i.paid);
  const paidAmount = paidItems.reduce((s, i) => s + i.amount, 0);
  const pct =
    bill.totalAmount > 0
      ? Math.min(100, Math.round((paidAmount / bill.totalAmount) * 100))
      : 100;
  const cleanPromptPayDigits = (bill.collectorPhone || "").replace(/\D/g, "");
  const hasQrImage = Boolean(bill.qrDataUrl || bill.qrLineMessageId);

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#E6F7F4] via-[#F6FBFB] to-white py-5 sm:py-8 px-3.5 sm:px-4">
      {/* Hidden File Inputs */}
      <input
        ref={slipInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleSlipFileChange}
      />
      <input
        ref={qrInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleQrFileChange}
      />

      <div className="max-w-md mx-auto space-y-4">
        {/* KhunThong Mint Header Card */}
        <div className="bg-white rounded-3xl shadow-xl border border-teal-100 overflow-hidden">
          <div className="bg-[#5EC5B2] px-5 sm:px-6 py-5 sm:py-6 text-white relative">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-white text-[11px] font-bold mb-2">
                  <Sparkles size={12} className="shrink-0" />
                  <span className="truncate">น้อง CC ขุนทอง • Gemini Vision Slip Check</span>
                </div>
                <p className="text-sm font-bold text-teal-50 truncate">{bill.title}</p>
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight mt-0.5">
                  {bill.status === "completed"
                    ? "จ่ายครบแล้ว 🎉"
                    : bill.status === "cancelled"
                    ? "ยกเลิกบิลแล้ว"
                    : `รอชำระอีก ${unpaidItems.length} คน`}
                </h1>
              </div>

              <button
                type="button"
                onClick={loadData}
                className="w-9 h-9 rounded-full bg-white/20 hover:bg-white/30 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title="รีเฟรชสถานะบิล"
              >
                <RefreshCw size={16} />
              </button>
            </div>

            <div className="mt-4 pt-3 border-t border-white/25 flex items-center justify-between gap-2 text-xs text-teal-50">
              <span className="whitespace-nowrap">
                จ่ายให้: <strong className="text-white">{bill.collectorName}</strong>
              </span>
              <span className="font-mono font-bold text-white text-sm whitespace-nowrap">
                ยอดรวม ฿{formatMoney(bill.totalAmount)}
              </span>
            </div>

            <div className="mt-2.5 h-2 rounded-full bg-black/15 overflow-hidden">
              <div
                className="h-full bg-white rounded-full transition-all duration-500"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px] text-teal-50 font-medium">
              <span>
                เก็บได้แล้ว ฿{formatMoney(paidAmount)} ({pct}%)
              </span>
              <span>
                {paidItems.length}/{bill.items.length} คน
              </span>
            </div>
          </div>

          {/* Feedback Alert Banner */}
          {feedback && (
            <div
              className={`mx-5 mt-4 p-3.5 rounded-2xl border text-xs font-semibold flex items-start gap-2.5 animate-in fade-in duration-150 ${
                feedback.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-rose-50 border-rose-200 text-rose-700"
              }`}
            >
              {feedback.type === "success" ? (
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle size={16} className="text-rose-600 shrink-0 mt-0.5" />
              )}
              <span className="leading-relaxed">{feedback.text}</span>
            </div>
          )}

          {/* Payment & Web Slip Upload Section */}
          {bill.status === "open" && (
            <div className="px-5 sm:px-6 py-5 bg-teal-50/35 border-b border-slate-100 space-y-3.5">
              {/* Header + Attach QR Button */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <QrCode size={15} className="text-[#5EC5B2] shrink-0" />
                    <span>
                      ช่องทางโอนจ่ายให้{" "}
                      <span className="whitespace-nowrap">{bill.collectorName}</span>
                    </span>
                  </div>
                  {bill.expectedReceiverName && (
                    <div className="text-[11px] text-slate-500 font-medium mt-0.5 pl-5">
                      บัญชี: {bill.expectedReceiverName}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => qrInputRef.current?.click()}
                  disabled={isUploadingQr}
                  className="h-7 px-2.5 rounded-full text-[11px] font-bold border border-teal-200 bg-white hover:bg-teal-50 text-teal-700 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isUploadingQr ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <ImagePlus size={12} />
                  )}
                  <span>{hasQrImage ? "เปลี่ยน QR" : "แนบ QR รับเงิน"}</span>
                </button>
              </div>

              {/* Display PromptPay QR if uploaded */}
              {hasQrImage && (
                <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs flex flex-col items-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={
                      bill.qrDataUrl ||
                      `/api/bills?qrBillId=${encodeURIComponent(bill.id)}`
                    }
                    alt="PromptPay QR"
                    className="max-h-60 w-auto rounded-xl object-contain"
                  />
                  <span className="text-[11px] text-slate-400 mt-2">
                    บันทึกภาพหรือสแกน QR เพื่อชำระเงิน
                  </span>
                </div>
              )}

              {/* PromptPay Phone Copy Box */}
              {cleanPromptPayDigits && (
                <div className="flex items-center justify-between gap-2.5 bg-white px-3.5 py-2.5 rounded-2xl border border-slate-200">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold text-slate-400 uppercase truncate">
                      เบอร์พร้อมเพย์ ({bill.collectorName})
                    </div>
                    <div className="text-sm font-mono font-black text-slate-900">
                      {bill.collectorPhone}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(cleanPromptPayDigits);
                      setCopiedPhone(true);
                      setTimeout(() => setCopiedPhone(false), 2200);
                    }}
                    className={`h-8 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                      copiedPhone
                        ? "bg-emerald-600 text-white"
                        : "bg-[#5EC5B2] hover:bg-[#4eb5a2] text-white"
                    }`}
                  >
                    {copiedPhone ? <Check size={13} /> : <Copy size={12} />}
                    <span>{copiedPhone ? "คัดลอกแล้ว" : "คัดลอกเบอร์"}</span>
                  </button>
                </div>
              )}

              {/* NEW: Interactive Web Slip Upload Card */}
              <div className="bg-white p-3.5 rounded-2xl border-2 border-[#5EC5B2]/40 shadow-xs space-y-3">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-600 block">
                    1. เลือกชื่อผู้โอน (หรือให้ AI ตรวจชื่อจากสลิปอัตโนมัติ):
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedItemId("auto")}
                      className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                        selectedItemId === "auto"
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      ✨ ตรวจอัตโนมัติ
                    </button>
                    {unpaidItems.map((it) => (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => setSelectedItemId(it.id)}
                        className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                          selectedItemId === it.id
                            ? "bg-[#5EC5B2] text-white border-[#4eb5a2] shadow-2xs"
                            : "bg-white text-slate-700 border-slate-200 hover:border-[#5EC5B2]"
                        }`}
                      >
                        {it.displayName} (฿{formatMoney(it.amount)})
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isVerifyingSlip}
                  onClick={() => {
                    pendingDirectItemRef.current = null;
                    slipInputRef.current?.click();
                  }}
                  className="w-full py-3 px-4 rounded-2xl bg-[#FF6200] hover:bg-[#e55800] disabled:opacity-60 text-white text-sm font-black flex items-center justify-center gap-2 shadow-md shadow-orange-500/15 transition-all cursor-pointer"
                >
                  {isVerifyingSlip ? (
                    <>
                      <Loader2 size={18} className="animate-spin shrink-0" />
                      <span>AI กำลังตรวจสลิปและตัดยอด...</span>
                    </>
                  ) : (
                    <>
                      <Upload size={18} className="shrink-0" />
                      <span>
                        อัปโหลดสลิปโอนเงิน
                        {selectedItemId !== "auto"
                          ? ` (${unpaidItems.find((i) => i.id === selectedItemId)?.displayName || ""})`
                          : ""}
                      </span>
                    </>
                  )}
                </button>
                <p className="text-[11px] text-slate-400 text-center">
                  อัปโหลดที่หน้านี้ได้เลย ไม่ต้องส่งรูปลงแชทกลุ่มให้รกห้อง (หรือส่งในกลุ่ม LINE ก็ได้เช่นกัน)
                </p>
              </div>
            </div>
          )}

          {/* Participant Checklist */}
          <div className="p-5 sm:p-6 space-y-3">
            <h2 className="text-xs font-black uppercase tracking-wider text-slate-400">
              รายชื่อผู้ร่วมหารบิล ({bill.items.length} คน)
            </h2>

            <div className="divide-y divide-slate-100">
              {[...bill.items]
                .sort((a, b) => {
                  if (a.paid && !b.paid) return -1;
                  if (!a.paid && b.paid) return 1;
                  return (a.paidOrder || 999) - (b.paidOrder || 999);
                })
                .map((it) => {
                  const medal =
                    it.paidOrder === 1
                      ? "🥇"
                      : it.paidOrder === 2
                      ? "🥈"
                      : it.paidOrder === 3
                      ? "🥉"
                      : null;

                  return (
                    <div
                      key={it.id}
                      className="py-3 flex items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {it.paid ? (
                            medal ? (
                              <span className="text-base leading-none">{medal}</span>
                            ) : (
                              <CheckCircle2 size={15} className="text-emerald-500 shrink-0" />
                            )
                          ) : (
                            <Clock size={15} className="text-rose-500 shrink-0" />
                          )}
                          <span
                            className={`text-sm font-bold ${
                              it.paid ? "text-slate-900" : "text-rose-600"
                            }`}
                          >
                            {it.displayName}
                          </span>
                          {it.note && (
                            <span className="text-xs text-slate-400">({it.note})</span>
                          )}
                        </div>

                        <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5">
                          {it.paid ? (
                            it.paidMethod === "collector_self" ? (
                              <span className="text-teal-600 font-semibold">
                                เจ้าของบิล (ผู้สำรองจ่าย)
                              </span>
                            ) : it.paidMethod === "cash_manual" ? (
                              <span className="text-emerald-600 font-semibold">
                                ยืนยันรับชำระโดยเจ้าของบิล
                              </span>
                            ) : (
                              <span className="text-emerald-600 font-medium inline-flex items-center gap-1">
                                <ShieldCheck size={12} />
                                ยืนยันสลิปแล้ว
                                {it.slipRef ? ` • Ref ...${it.slipRef.slice(-6)}` : ""}
                              </span>
                            )
                          ) : (
                            <span className="text-rose-500 font-medium">รอส่งสลิปโอนเงิน</span>
                          )}
                        </div>
                      </div>

                      <div className="text-right shrink-0 flex items-center gap-2">
                        <div>
                          <div
                            className={`text-sm font-mono font-black ${
                              it.paid ? "text-emerald-600" : "text-slate-900"
                            }`}
                          >
                            ฿{formatMoney(it.amount)}
                          </div>
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              it.paid
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-rose-50 text-rose-600"
                            }`}
                          >
                            {it.paid ? "จ่ายแล้ว" : "ค้างจ่าย"}
                          </span>
                        </div>

                        {!it.paid && bill.status === "open" && (
                          <button
                            type="button"
                            disabled={isVerifyingSlip}
                            onClick={() => {
                              pendingDirectItemRef.current = it.id;
                              setSelectedItemId(it.id);
                              slipInputRef.current?.click();
                            }}
                            className="h-8 px-3 rounded-full bg-[#5EC5B2] hover:bg-[#4eb5a2] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap shadow-2xs"
                          >
                            <Upload size={12} />
                            <span>แนบสลิป</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>

        {recentBills.length > 1 && (
          <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-2">
            <div className="text-xs font-bold text-slate-500">บิลล่าสุดในระบบ</div>
            <div className="space-y-1.5">
              {recentBills.slice(0, 5).map((rb) => (
                <a
                  key={rb.id}
                  href={`/bill?id=${encodeURIComponent(rb.id)}`}
                  className="flex items-center justify-between px-3 py-2 rounded-xl hover:bg-slate-50 text-xs transition-colors"
                >
                  <span className="font-bold text-slate-800 truncate">
                    {rb.title} ({rb.collectorName})
                  </span>
                  <span
                    className={`font-mono font-bold shrink-0 ${
                      rb.status === "completed"
                        ? "text-emerald-600"
                        : rb.status === "cancelled"
                        ? "text-slate-400"
                        : "text-rose-600"
                    }`}
                  >
                    ฿{formatMoney(rb.totalAmount)} •{" "}
                    {rb.status === "completed"
                      ? "ครบแล้ว"
                      : rb.status === "cancelled"
                      ? "ยกเลิก"
                      : "กำลังเก็บ"}
                  </span>
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function BillPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F4FAFA] flex items-center justify-center p-6 text-sm text-slate-500">
          กำลังโหลดบิล...
        </div>
      }
    >
      <BillReceiptContent />
    </Suspense>
  );
}
