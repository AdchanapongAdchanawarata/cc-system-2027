"use client";

import React, { Suspense, useEffect, useState } from "react";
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

function BillReceiptContent() {
  const searchParams = useSearchParams();
  const billId = searchParams.get("id") || "";

  const [bill, setBill] = useState<BillDetail | null>(null);
  const [recentBills, setRecentBills] = useState<BillDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedPhone, setCopiedPhone] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      if (billId) {
        const res = await fetch(`/api/bills?id=${encodeURIComponent(billId)}`);
        const json = await res.json();
        if (json.success && json.bill) {
          setBill(json.bill);
        }
      } else {
        const res = await fetch("/api/bills");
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
    bill.totalAmount > 0 ? Math.min(100, Math.round((paidAmount / bill.totalAmount) * 100)) : 100;
  const cleanPromptPayDigits = (bill.collectorPhone || "").replace(/\D/g, "");

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#E6F7F4] via-[#F6FBFB] to-white py-8 px-4">
      <div className="max-w-md mx-auto space-y-4">
        {/* KhunThong Mint Header Card */}
        <div className="bg-white rounded-3xl shadow-xl border border-teal-100 overflow-hidden">
          <div className="bg-[#5EC5B2] px-6 py-6 text-white relative">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-white text-[11px] font-bold mb-2">
                  <Sparkles size={12} />
                  <span>น้อง CC ขุนทอง • Gemini Vision Slip Check</span>
                </div>
                <p className="text-sm font-bold text-teal-50">{bill.title}</p>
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

            <div className="mt-4 pt-3 border-t border-white/25 flex items-center justify-between text-xs text-teal-50">
              <span>จ่ายให้: <strong className="text-white">{bill.collectorName}</strong></span>
              <span className="font-mono font-bold text-white text-sm">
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
              <span>เก็บได้แล้ว ฿{formatMoney(paidAmount)} ({pct}%)</span>
              <span>
                {paidItems.length}/{bill.items.length} คน
              </span>
            </div>
          </div>

          {/* PromptPay QR / Payment Box (when open) */}
          {bill.status === "open" && (
            <div className="px-6 py-5 bg-teal-50/40 border-b border-slate-100 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                  <QrCode size={15} className="text-[#5EC5B2]" />
                  <span>ช่องทางโอนจ่ายให้ {bill.collectorName}</span>
                </span>
                {bill.expectedReceiverName && (
                  <span className="text-[11px] text-slate-500 font-medium">
                    บัญชี: {bill.expectedReceiverName}
                  </span>
                )}
              </div>

              {bill.qrLineMessageId && (
                <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs flex flex-col items-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/bills?qrBillId=${encodeURIComponent(bill.id)}`}
                    alt="PromptPay QR"
                    className="max-h-64 w-auto rounded-xl object-contain"
                  />
                  <span className="text-[11px] text-slate-400 mt-2">
                    บันทึกภาพหรือสแกน QR เพื่อชำระเงิน
                  </span>
                </div>
              )}

              {cleanPromptPayDigits && (
                <div className="flex items-center justify-between gap-2 bg-white px-3.5 py-2.5 rounded-2xl border border-slate-200">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold text-slate-400 uppercase">
                      เบอร์โทรศัพท์ / PromptPay ({bill.collectorName})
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
                    className={`h-8 px-3 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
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

              <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200/80 text-[11px] text-amber-900 leading-relaxed">
                📸 <strong>วิธีตัดยอดอัตโนมัติ:</strong> เมื่อโอนเงินเสร็จแล้ว{" "}
                <strong>ส่งรูปสลิปโอนเงินลงในกลุ่ม LINE</strong> ได้เลย น้อง CC
                จะอ่านยอดเงินและเลขอ้างอิงสลิปเพื่อตัดยอดให้ทันทีค่ะ!
              </div>
            </div>
          )}

          {/* Participant Checklist */}
          <div className="p-6 space-y-3">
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
                      className="py-3 flex items-center justify-between gap-3"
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

                      <div className="text-right shrink-0">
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
                      rb.status === "completed" ? "text-emerald-600" : "text-rose-600"
                    }`}
                  >
                    ฿{formatMoney(rb.totalAmount)} •{" "}
                    {rb.status === "completed" ? "ครบแล้ว" : "กำลังเก็บ"}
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
