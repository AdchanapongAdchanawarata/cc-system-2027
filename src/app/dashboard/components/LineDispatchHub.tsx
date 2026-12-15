"use client";

import { useState, useEffect } from "react";
import {
  Send, CalendarCheck, AlertCircle, CheckCircle2,
  Clock, Sparkles, RefreshCw, Play, Users,
  MessageSquare, ShieldCheck, AlertTriangle,
  Info, Zap, Layers, Ban
} from "lucide-react";

interface QuotaPlanData {
  total: number;
  used: number;
  remaining: number;
  notyMembers: number;
  execMembers: number;
  todayStr: string;
  quotaGuard: number;
  upcomingWeeklyDates: string[];
  unrecoveredMissedWeeklyDates: string[];
  upcomingMonthlyDate: string | null;
  remainingExecReportsCount: number;
  reservedForExecutive: number;
  quotaForMorningBrief: number;
  maxAffordableDispatches: number;
  sentMorningBriefDates: string[];
  remainingCandidateDates: string[];
  plannedMorningBriefDates: string[];
  skippedCandidateDates: string[];
  projectedMorningBriefUsage: number;
  projectedTotalMonthEndUsage: number;
  projectedEndMonthBuffer: number;
  weeksLeft: number;
  isTodayScheduled: boolean;
  isTodayAlreadySent: boolean;
  scheduleDesc: string;
}

interface CronStatusData {
  success: boolean;
  bangkokTime: string;
  dateStr: string;
  todayStatus: Record<string, any>;
  tracker: Record<string, Record<string, any>>;
  quota: {
    total: number;
    used: number;
    remaining: number;
    notyMembers: number;
    execMembers: number;
  } | null;
  quotaPlan?: QuotaPlanData | null;
  pacing: {
    allowed: boolean;
    reason: string;
    allowedDays: number[];
  } | null;
  upcomingEvents: Array<{
    action: string;
    name: string;
    targetGroup: string;
    targetMembers: number;
    scheduledDate?: string;
    scheduledTime: string;
    isNextEvent?: boolean;
    note: string;
  }>;
  missedDetections: Array<{
    date: string;
    type: string;
    reason: string;
    errorType?: "api_error" | "missed_trigger";
    rawError?: string;
  }>;
}

function formatThaiDateShort(ymd?: string | null): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd || "-";
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const days = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
  const months = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  return `${days[dt.getUTCDay()]} ${d} ${months[m - 1]} ${y}`;
}

export default function LineDispatchHub() {
  const [data, setData] = useState<CronStatusData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionResult, setActionResult] = useState<{ success: boolean; message: string } | null>(null);

  const fetchStatus = async () => {
    try {
      setRefreshing(true);
      const res = await fetch("/api/cron?mode=status", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch (err) {
      console.error("Failed to fetch cron status:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  const handleForceDispatch = async (targetAction: string, targetDate?: string) => {
    const label = targetDate ? `${targetAction} (ชดเชยรอบวันที่ ${targetDate})` : targetAction;
    const isConfirm = window.confirm(
      `ยืนยันการสั่งส่ง "${label}" เข้ากลุ่ม LINE ทันทีหรือไม่?\n\nข้อความจะถูกส่งเข้ากลุ่มจริง (แบ่งบอลลูนอัตโนมัติใน 1 Push Request) และคิดโควต้า LINE OA 1× ตามจำนวนสมาชิกในกลุ่ม`
    );
    if (!isConfirm) return;

    const loadingKey = targetDate ? `${targetAction}_${targetDate}` : targetAction;
    setActionLoading(loadingKey);
    setActionResult(null);

    try {
      const res = await fetch("/api/cron", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "force_run",
          targetAction,
          targetDate: targetDate || undefined,
          extra: { force: true },
        }),
      });

      const resJson = await res.json();
      if (res.ok && resJson.success) {
        setActionResult({
          success: true,
          message: `จัดส่งรายงานสำเร็จ! (${resJson.message || label})`,
        });
        await fetchStatus();
      } else {
        setActionResult({
          success: false,
          message: `ส่งไม่สำเร็จ: ${resJson.message || "เกิดข้อผิดพลาดในการเชื่อมต่อ LINE API"}`,
        });
      }
    } catch (err: any) {
      setActionResult({
        success: false,
        message: `เกิดข้อผิดพลาด: ${err.message}`,
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleAcknowledgeSkip = async (targetAction: string, targetDate: string) => {
    const execCount = data?.quota?.execMembers || 16;
    const isConfirm = window.confirm(
      `ยืนยันการ "ข้ามรอบเก่าวันที่ ${targetDate}" หรือไม่?\n\nระบบจะเคลียร์แจ้งเตือนตกหล่นของวันที่ ${targetDate} และคืนโควต้าสำรอง ${execCount} ข้อความกลับเข้าแผนจัดสรรของเดือนนี้ทันที (โดยไม่ส่งข้อความย้อนหลังเข้ากลุ่มผู้บริหาร)`
    );
    if (!isConfirm) return;

    const loadingKey = `skip_${targetDate}`;
    setActionLoading(loadingKey);
    setActionResult(null);

    try {
      const res = await fetch("/api/cron", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "acknowledge_skip",
          targetAction,
          targetDate,
        }),
      });
      const resJson = await res.json();
      if (res.ok && resJson.success) {
        setActionResult({
          success: true,
          message: resJson.message || `บันทึกข้ามรอบ ${targetDate} เรียบร้อยแล้ว`,
        });
        await fetchStatus();
      } else {
        setActionResult({
          success: false,
          message: resJson.message || "ไม่สามารถบันทึกสถานะได้",
        });
      }
    } catch (err: any) {
      setActionResult({
        success: false,
        message: `เกิดข้อผิดพลาด: ${err.message}`,
      });
    } finally {
      setActionLoading(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex flex-col items-center justify-center p-12 space-y-4">
        <RefreshCw className="animate-spin text-primary" size={32} />
        <p className="text-sm font-medium text-slate-500">กำลังเชื่อมต่อข้อมูลสถานะ LINE Scheduler & Quota...</p>
      </div>
    );
  }

  const tracker = data?.tracker || {};
  const sortedDates = Object.keys(tracker).sort().reverse();
  const quota = data?.quota;
  const plan = data?.quotaPlan;
  const missedList = data?.missedDetections || [];
  const upcomingList = data?.upcomingEvents || [];
  const notyMembers = quota?.notyMembers || 14;
  const execMembers = quota?.execMembers || 16;

  const weeklyUpcoming = upcomingList.find((e) => e.action === "weekly_executive_report");
  const monthlyUpcoming = upcomingList.find((e) => e.action === "monthly_performance_summary");
  const primaryExecEvent =
    weeklyUpcoming?.isNextEvent ? weeklyUpcoming : monthlyUpcoming || weeklyUpcoming;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-emerald-600 via-teal-600 to-indigo-700 rounded-3xl p-6 text-white shadow-lg relative overflow-hidden">
        <div className="absolute -right-6 -bottom-6 w-40 h-40 bg-white/10 rounded-full blur-2xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/20 text-white backdrop-blur-sm border border-white/30 flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse" />
                LINE Automation &amp; Smart Quota Pacing
              </span>
              <span className="text-xs text-white/80">เวลาปัจจุบัน (BKK): {data?.bangkokTime || "..."}</span>
            </div>
            <h2 className="text-xl md:text-2xl font-black tracking-tight">
              LINE Dispatch &amp; Scheduler Monitor
            </h2>
            <p className="text-xs md:text-sm text-emerald-100 mt-1 max-w-2xl leading-relaxed">
              ศูนย์ควบคุมการส่งรายงานอัตโนมัติเข้ากลุ่ม LINE OA (Creative step {notyMembers} ท่าน &amp; CC TEAM {execMembers} ท่าน)
              พร้อมระบบตัดแบ่งบอลลูนอัตโนมัติไม่เกิน 5,000 ตัวอักษร และเกลี่ยโควต้าพอดีทั้งเดือน
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={fetchStatus}
              disabled={refreshing}
              className="px-4 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold flex items-center gap-2 backdrop-blur-sm transition-all"
            >
              <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
              {refreshing ? "กำลังรีเฟรช..." : "รีเฟรชสถานะ"}
            </button>
          </div>
        </div>
      </div>

      {/* Action Notification Alert */}
      {actionResult && (
        <div
          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 text-sm font-semibold animate-in fade-in ${
            actionResult.success
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {actionResult.success ? <CheckCircle2 size={18} className="text-emerald-600" /> : <AlertCircle size={18} className="text-rose-600" />}
            <span>{actionResult.message}</span>
          </div>
          <button
            onClick={() => setActionResult(null)}
            className="text-xs opacity-60 hover:opacity-100"
          >
            ✕ ปิด
          </button>
        </div>
      )}

      {/* WARNING BANNER: Dynamic Missed Dispatches */}
      {missedList.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-3xl p-5 shadow-sm space-y-3">
          {missedList.map((m) => {
            const forceKey = `${m.type}_${m.date}`;
            const skipKey = `skip_${m.date}`;
            return (
              <div key={`${m.date}_${m.type}`} className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-2xl bg-amber-500 text-white shadow-md shadow-amber-500/20 shrink-0">
                    <AlertTriangle size={20} />
                  </div>
                  <div>
                    <h4 className="text-sm font-black text-amber-900 flex flex-wrap items-center gap-2">
                      ตรวจพบรายงานรอบ {formatThaiDateShort(m.date)} ยังไม่ถูกจัดส่ง
                      <span className="px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 text-[10px] font-bold">
                        {m.errorType === "api_error" ? "แก้ไขข้อจำกัด 5,000 ตัวอักษรแล้ว" : "ตกหล่น"}
                      </span>
                    </h4>
                    <p className="text-xs text-amber-800 mt-1 leading-relaxed">
                      <strong>สาเหตุ:</strong> {m.reason}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleAcknowledgeSkip(m.type, m.date)}
                    disabled={actionLoading === skipKey || actionLoading === forceKey}
                    className="px-3.5 py-2.5 rounded-2xl bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 font-bold text-xs flex items-center gap-1.5 transition-all disabled:opacity-50"
                  >
                    {actionLoading === skipKey ? (
                      <RefreshCw size={13} className="animate-spin" />
                    ) : (
                      <Ban size={13} />
                    )}
                    ข้ามรอบเก่า (คืนโควต้า {execMembers})
                  </button>
                  <button
                    onClick={() => handleForceDispatch(m.type, m.date)}
                    disabled={actionLoading === forceKey || actionLoading === skipKey}
                    className="px-4 py-2.5 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-md shadow-amber-600/20 flex items-center gap-2 transition-all disabled:opacity-50"
                  >
                    {actionLoading === forceKey ? (
                      <>
                        <RefreshCw size={14} className="animate-spin" />
                        กำลังส่งรายงาน...
                      </>
                    ) : (
                      <>
                        <Send size={14} />
                        ยิงชดเชยรอบ {m.date}
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* UPCOMING SCHEDULES */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-2xl bg-indigo-50 text-indigo-600 border border-indigo-200">
              <CalendarCheck size={18} />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">กำหนดการส่งรายงานรอบสำคัญถัดไป (Upcoming Schedules)</h3>
              <p className="text-xs text-slate-500">คำนวณอัตโนมัติตามปฏิทินจริงและระบบเกลี่ยโควต้า LINE OA แบบเรียลไทม์</p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold border border-indigo-100 flex items-center gap-1.5">
            <ShieldCheck size={13} />
            Auto-Chunking &amp; Watchdog Active
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Executive Report Card (Dynamic Weekly & Monthly) */}
          <div className="p-5 rounded-3xl bg-gradient-to-br from-indigo-50/80 via-blue-50/50 to-white border border-indigo-200 shadow-sm relative overflow-hidden flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="px-2.5 py-1 rounded-xl bg-indigo-600 text-white text-[11px] font-black uppercase tracking-wider flex items-center gap-1 shadow-sm">
                  <Sparkles size={12} />
                  {primaryExecEvent?.action === "monthly_performance_summary"
                    ? "รายงานผู้บริหารสิ้นเดือน"
                    : "รายงานผู้บริหารประจำสัปดาห์"}
                </span>
                <span className="text-xs font-bold text-indigo-900">
                  {formatThaiDateShort(primaryExecEvent?.scheduledDate)} • {primaryExecEvent?.scheduledTime || "16:30 น."}
                </span>
              </div>

              <div>
                <h4 className="text-sm font-black text-slate-900">
                  {primaryExecEvent?.name || "Weekly / Monthly Executive Report"}
                </h4>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {primaryExecEvent?.note}
                </p>
              </div>

              <div className="p-3 rounded-2xl bg-white/80 border border-indigo-100 text-[11px] text-slate-600 space-y-1">
                <div className="flex items-center justify-between font-semibold text-slate-800">
                  <span>ผู้รับ: กลุ่ม CC TEAM (Executive)</span>
                  <span className="text-indigo-600">ใช้ {execMembers} ข้อความ/ครั้ง</span>
                </div>
                {monthlyUpcoming && primaryExecEvent?.action !== "monthly_performance_summary" && (
                  <div className="text-slate-600 pt-1 border-t border-slate-100">
                    📅 <strong>รอบสรุปสิ้นเดือนถัดไป:</strong> {formatThaiDateShort(monthlyUpcoming.scheduledDate)} เวลา {monthlyUpcoming.scheduledTime}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-indigo-100 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">
                สำรองโควต้าผู้บริหารเดือนนี้: <strong>{plan?.remainingExecReportsCount ?? 1} รอบ ({(plan?.remainingExecReportsCount ?? 1) * execMembers} ข้อความ)</strong>
              </span>
              <button
                onClick={() => handleForceDispatch(primaryExecEvent?.action || "weekly_executive_report")}
                disabled={Boolean(actionLoading)}
                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm disabled:opacity-50"
              >
                {actionLoading === primaryExecEvent?.action ? (
                  <RefreshCw size={12} className="animate-spin" />
                ) : (
                  <Play size={12} />
                )}
                ส่งตอนนี้
              </button>
            </div>
          </div>

          {/* Morning Brief Card */}
          <div className="p-5 rounded-3xl bg-gradient-to-br from-emerald-50/70 via-teal-50/40 to-white border border-emerald-200 shadow-sm flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="px-2.5 py-1 rounded-xl bg-emerald-600 text-white text-[11px] font-black uppercase tracking-wider flex items-center gap-1 shadow-sm">
                  <MessageSquare size={12} />
                  Morning Brief (จันทร์ - พฤหัสฯ)
                </span>
                <span className="text-xs font-bold text-emerald-900">
                  {plan?.plannedMorningBriefDates?.[0]
                    ? `รอบถัดไป: ${formatThaiDateShort(plan.plannedMorningBriefDates[0])} • 09:00 น.`
                    : "09:00 น."}
                </span>
              </div>

              <div>
                <h4 className="text-sm font-black text-slate-900">
                  Morning Brief สรุปงานประจำวัน &amp; เกลี่ยภารกิจ
                </h4>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  ส่งงานรอมอบหมาย, งานด่วน, งานเกินกำหนด และตาราง To-Do เข้ากลุ่ม <strong>Creative step ({notyMembers} ท่าน)</strong>{" "}
                  โดยคำนวณเกลี่ยวันส่งอัตโนมัติแบบ Water-Filling ไม่ให้ยิงติดกันเกินโควต้าและไม่ให้โควต้าหมดก่อนสิ้นเดือน
                </p>
              </div>

              <div className="p-3 rounded-2xl bg-white/80 border border-emerald-100 text-[11px] text-slate-600 space-y-1">
                <div className="flex items-center justify-between font-semibold text-slate-800">
                  <span>ผู้รับ: กลุ่ม Creative step (NOTY)</span>
                  <span className="text-emerald-700">ใช้ {notyMembers} ข้อความ/ครั้ง</span>
                </div>
                <div className="text-slate-600 pt-1 border-t border-slate-100">
                  แผนเกลี่ยโควต้า: <strong>{plan?.scheduleDesc || data?.pacing?.reason || "เกลี่ยสมดุลตลอดเดือน"}</strong>
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-emerald-100 flex items-center justify-between">
              <span className="text-[11px] text-slate-500">
                วันนี้:{" "}
                {data?.todayStatus?.morning_brief
                  ? String(data.todayStatus.morning_brief).startsWith("SKIPPED")
                    ? "⏸️ ข้ามเพื่อเกลี่ยโควต้า"
                    : "✅ ส่งแล้ว"
                  : "รอดำเนินการ"}
              </span>
              <button
                onClick={() => handleForceDispatch("morning_brief")}
                disabled={Boolean(actionLoading)}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm disabled:opacity-50"
              >
                {actionLoading === "morning_brief" ? (
                  <RefreshCw size={12} className="animate-spin" />
                ) : (
                  <Play size={12} />
                )}
                ส่งตอนนี้
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* LINE OA QUOTA & EXACT MONTHLY ALLOCATION PLAN */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200">
              <Zap size={18} />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">สถานะโควต้า LINE OA &amp; แผนเฉลี่ยการส่งตลอดเดือน (Quota Integrity Guard)</h3>
              <p className="text-xs text-slate-500">คิดโควต้าตามจำนวนสมาชิกจริงในกลุ่ม (1 Push Request แบ่งสูงสุด 5 บอลลูน = กินโควต้า 1× สมาชิก)</p>
            </div>
          </div>
          <span className="text-xs font-bold text-slate-500">
            โควต้าคงเหลือจริง: <strong className="text-emerald-600 font-black">{quota?.remaining ?? 300}</strong> / {quota?.total ?? 300} ข้อความ
          </span>
        </div>

        {/* Stacked Budget Progress Bar */}
        <div className="space-y-2">
          {(() => {
            const total = plan?.total || quota?.total || 300;
            const used = plan?.used ?? quota?.used ?? 0;
            const execReserved = plan ? plan.remainingExecReportsCount * execMembers : execMembers * 2;
            const mbPlanned = plan?.projectedMorningBriefUsage ?? 0;
            const usedPct = Math.min(100, (used / total) * 100);
            const execPct = Math.min(100 - usedPct, (execReserved / total) * 100);
            const mbPct = Math.min(100 - usedPct - execPct, (mbPlanned / total) * 100);

            return (
              <>
                <div className="w-full bg-slate-100 h-3.5 rounded-full overflow-hidden flex border border-slate-200/70">
                  <div
                    className="bg-slate-600 h-full transition-all duration-500"
                    style={{ width: `${usedPct}%` }}
                    title={`ใช้ไปแล้ว: ${used} ข้อความ`}
                  />
                  <div
                    className="bg-indigo-500 h-full transition-all duration-500"
                    style={{ width: `${execPct}%` }}
                    title={`สำรองรายงานผู้บริหาร: ${execReserved} ข้อความ`}
                  />
                  <div
                    className="bg-emerald-500 h-full transition-all duration-500"
                    style={{ width: `${mbPct}%` }}
                    title={`จัดสรร Morning Brief ที่เหลือ: ${mbPlanned} ข้อความ`}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-slate-600" />
                      ใช้แล้ว: <strong>{used}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
                      สำรองผู้บริหาร ({plan?.remainingExecReportsCount ?? 0} รอบ): <strong>{execReserved}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                      Morning Brief อีก {plan?.plannedMorningBriefDates.length ?? 0} รอบ: <strong>{mbPlanned}</strong>
                    </span>
                  </div>
                  <span>
                    รวมคาดการณ์สิ้นเดือน: <strong>{plan?.projectedTotalMonthEndUsage ?? used}/{total}</strong> (เหลือ Safety Guard{" "}
                    <strong className="text-emerald-700">{plan?.projectedEndMonthBuffer ?? 20}</strong> ข้อความ ≥ 20)
                  </span>
                </div>
              </>
            );
          })()}
        </div>

        {/* Planned Remaining Morning Brief Calendar Chips */}
        {plan && plan.remainingCandidateDates.length > 0 && (
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/70 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-800">
                ตารางวันส่ง Morning Brief ที่เหลือในเดือนนี้ (เกลี่ยอัตโนมัติ {plan.plannedMorningBriefDates.length} จาก {plan.remainingCandidateDates.length} วันทำการ):
              </span>
              <span className="text-[11px] text-slate-500">
                สีเขียว = รอบส่งตามแผน ({notyMembers} ข้อความ) • สีเทา = วันพักเกลี่ยโควต้า
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {plan.remainingCandidateDates.map((dt) => {
                const isPlanned = plan.plannedMorningBriefDates.includes(dt);
                return (
                  <span
                    key={dt}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border inline-flex items-center gap-1 ${
                      isPlanned
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-white border-slate-200 text-slate-400 line-through"
                    }`}
                  >
                    {isPlanned ? <CheckCircle2 size={11} className="text-emerald-600" /> : <Clock size={11} />}
                    {formatThaiDateShort(dt)}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {/* Group Member Breakdown Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-black">
                <Users size={18} />
              </div>
              <div>
                <div className="text-xs font-bold text-slate-800">กลุ่ม Creative step (NOTY)</div>
                <div className="text-[11px] text-slate-500">สำหรับ Morning Brief ประจำวัน</div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-sm font-black text-slate-900">{notyMembers} สมาชิก</div>
              <div className="text-[10px] text-emerald-600 font-semibold">= {notyMembers} ข้อความ/ครั้ง</div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center font-black">
                <Users size={18} />
              </div>
              <div>
                <div className="text-xs font-bold text-slate-800">กลุ่ม CC TEAM (Executive)</div>
                <div className="text-[11px] text-slate-500">สำหรับ Weekly / Monthly Report</div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-sm font-black text-slate-900">{execMembers} สมาชิก</div>
              <div className="text-[10px] text-indigo-600 font-semibold">= {execMembers} ข้อความ/ครั้ง</div>
            </div>
          </div>
        </div>
      </div>

      {/* DISPATCH HISTORY & TRACKER AUDIT TABLE */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-2xl bg-slate-100 text-slate-700 border border-slate-200">
              <Layers size={18} />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">ประวัติการบันทึกสถานะการส่ง (Cron Dispatch Tracker Audit)</h3>
              <p className="text-xs text-slate-500">ข้อมูลจริงจากฐานข้อมูล Supabase ตาราง okr_settings (CONFIG_LINE_CRON_TRACKER_JSON)</p>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600 border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-400 font-bold text-[11px]">
                <th className="py-2.5 px-3">วันที่ (Date)</th>
                <th className="py-2.5 px-3">รอบ 09:00 น. (Morning Brief)</th>
                <th className="py-2.5 px-3">รอบ 16:30 น. (Weekly Report)</th>
                <th className="py-2.5 px-3">รอบสิ้นเดือน (Monthly Report)</th>
                <th className="py-2.5 px-3 text-right">การจัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedDates.slice(0, 12).map((d) => {
                const rec = tracker[d] || {};
                const isToday = d === data?.dateStr;
                const missedItem = missedList.find((m) => m.date === d);
                const isMissedFriday = Boolean(missedItem);
                const mbVal = rec.morning_brief || rec.morning_brief_manual || rec.morning_brief_recovered;

                return (
                  <tr key={d} className={`hover:bg-slate-50/80 transition-colors ${isToday ? "bg-emerald-50/30" : ""}`}>
                    <td className="py-3 px-3 font-bold text-slate-800 flex items-center gap-1.5">
                      <span>{d}</span>
                      {isToday && (
                        <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[9px] font-extrabold">
                          วันนี้
                        </span>
                      )}
                      {isMissedFriday && (
                        <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 text-[9px] font-extrabold">
                          รอดำเนินการ
                        </span>
                      )}
                    </td>

                    {/* Morning Brief */}
                    <td className="py-3 px-3">
                      {mbVal ? (
                        String(mbVal).startsWith("SKIPPED") ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-medium" title={String(mbVal)}>
                            <Clock size={11} className="text-slate-400" />
                            ข้าม (เกลี่ยโควต้า)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                            <CheckCircle2 size={11} className="text-emerald-600" />
                            {new Date(mbVal).toLocaleTimeString("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" })} น.
                          </span>
                        )
                      ) : rec.morning_brief_error ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-semibold" title={String(rec.morning_brief_error)}>
                          <AlertCircle size={11} className="text-rose-600" />
                          ส่งไม่สำเร็จ
                        </span>
                      ) : (
                        <span className="text-slate-300">-</span>
                      )}
                    </td>

                    {/* Weekly Executive Report */}
                    <td className="py-3 px-3">
                      {rec.weekly_executive_report || rec.weekly_executive_report_manual || rec.weekly_executive_report_recovered ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-semibold">
                          <CheckCircle2 size={11} className="text-indigo-600" />
                          {rec.weekly_executive_report_recovered || rec.weekly_executive_report_manual ? "ส่งชดเชยสำเร็จ" : "ส่งสำเร็จ"}
                        </span>
                      ) : rec.weekly_executive_report_skipped ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-medium">
                          <Clock size={11} className="text-slate-400" />
                          ข้ามรอบเก่า (คืนโควต้า)
                        </span>
                      ) : isMissedFriday ? (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold"
                          title={missedItem?.reason}
                        >
                          <AlertTriangle size={11} className="text-amber-600" />
                          {missedItem?.errorType === "api_error" ? "ข้อความยาวเกิน 5,000 ตัวอักษร (แก้แล้ว)" : "ไม่มีการ Trigger"}
                        </span>
                      ) : (
                        <span className="text-slate-300">-</span>
                      )}
                    </td>

                    {/* Monthly Performance Summary */}
                    <td className="py-3 px-3">
                      {rec.monthly_performance_summary || rec.monthly_performance_summary_manual || rec.monthly_performance_summary_recovered ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[10px] font-semibold">
                          <CheckCircle2 size={11} className="text-purple-600" />
                          ส่งสำเร็จ
                        </span>
                      ) : (
                        <span className="text-slate-300">-</span>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="py-3 px-3 text-right">
                      {isMissedFriday && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => handleAcknowledgeSkip("weekly_executive_report", d)}
                            disabled={Boolean(actionLoading)}
                            className="px-2 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[10px] transition-all disabled:opacity-50"
                          >
                            ข้ามรอบเก่า
                          </button>
                          <button
                            onClick={() => handleForceDispatch("weekly_executive_report", d)}
                            disabled={Boolean(actionLoading)}
                            className="px-2.5 py-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] shadow-sm transition-all disabled:opacity-50"
                          >
                            ยิงชดเชย
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* WATCHDOG ARCHITECTURE DETAILS */}
      <div className="bg-slate-50 rounded-3xl p-5 border border-slate-200/80 text-xs text-slate-600 space-y-2">
        <div className="flex items-center gap-2 font-bold text-slate-800">
          <Info size={15} className="text-indigo-600" />
          <span>มาตรการป้องกันความผิดพลาดและควบคุมโควต้า 100% (Zero-Overflow &amp; Triple Redundancy)</span>
        </div>
        <ul className="list-disc pl-5 space-y-1 text-slate-600 text-[11px] leading-relaxed">
          <li><strong>Auto-Chunking Guard (≤ 4,400 ตัวอักษร/บอลลูน • สูงสุด 5 บอลลูนใน 1 Push):</strong> ป้องกันข้อผิดพลาด LINE API ปฏิเสธข้อความยาวเกิน 5,000 ตัวอักษรแบบ 100% และรวมส่งในคำขอเดียวเพื่อไม่ให้กินโควต้าเบิ้ล</li>
          <li><strong>Water-Filling Quota Planner:</strong> หักสำรองโควต้ารายงานผู้บริหาร (Weekly + Monthly + Safety Guard 20 ข้อความ) ก่อนเสมอ แล้วเกลี่ยวันส่ง Morning Brief ให้กระจายสมดุลทุกสัปดาห์จนถึงสิ้นเดือน</li>
          <li><strong>3-Tier Watchdog &amp; Auto-Catchup:</strong> Vercel Cron + Client Passive Watchdog (เช็กซ้ำหลังรอบส่ง 5 นาที) + ระบบส่งชดเชยอัตโนมัติเช้าวันจันทร์หากวันศุกร์เกิดเหตุขัดข้อง</li>
        </ul>
      </div>
    </div>
  );
}
