"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  CheckCircle2,
  Clock,
  Mail,
  ExternalLink,
  Copy,
  Download,
  Send,
  RefreshCw,
  AlertCircle,
  UserCheck,
  Users,
  Code2,
  Check,
  Calendar,
  History,
  Star,
  MessageSquare,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  TEAM_MEMBERS,
  R_DEFINITIONS,
  KR_DEFINITIONS,
  calculateAllRRows,
  calculateAllKRRows,
  computeMonthlySheetMatrix,
  rRowsToTSV,
  rRowsToCSV,
  krRowsToTSV,
  krRowsToCSV,
  getMonthCode,
  getWeekCode,
  getFiscalYear,
  GOOGLE_APPS_SCRIPT_TEMPLATE,
  SheetDataRRow,
  SheetDataKRRow,
} from "@/utils/googleSheetsSync";
import {
  computeCustomerFeedback18CCData,
  feedbackScoresToTSV,
  feedbackCommentsToTSV,
  feedback18CCToCSV,
  CUSTOMER_FEEDBACK_SHEET_URL,
  CUSTOMER_FEEDBACK_18CC_APPS_SCRIPT,
  FeedbackQuarterCode,
} from "@/utils/customerFeedbackSheetSync";

interface GoogleSheetsSyncHubProps {
  tasks?: any[];
  assignees?: any[];
}

export default function GoogleSheetsSyncHub({ tasks = [], assignees = [] }: GoogleSheetsSyncHubProps) {
  const [activeTab, setActiveTab] = useState<"R" | "KR" | "FEEDBACK_18CC" | "guide">("R");
  const [isSyncing, setIsSyncing] = useState(false);
  const [isBackfilling, setIsBackfilling] = useState(false);
  const [syncStatus, setSyncStatus] = useState<{ success?: boolean; message?: string; syncedAt?: string } | null>(null);
  const [copiedType, setCopiedType] = useState<string | null>(null);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [isSavingUrl, setIsSavingUrl] = useState(false);

  // Customer Feedback (18-CC) Cloud Webhook State
  const [feedbackWebhookUrl, setFeedbackWebhookUrl] = useState("");
  const [isSavingFeedbackUrl, setIsSavingFeedbackUrl] = useState(false);
  const [feedbackLastSyncedAt, setFeedbackLastSyncedAt] = useState<string | null>(null);
  const [closedQuarterCutoffs, setClosedQuarterCutoffs] = useState<Record<string, string>>({});
  const [showFeedbackScript, setShowFeedbackScript] = useState(false);

  // Month selector for monthly reporting
  const monthOptions = useMemo(() => {
    const list = [];
    const base = new Date();
    for (let i = 0; i < 12; i++) {
      // เดือนปัจจุบันใช้วันที่จริง ณ ปัจจุบัน ส่วนเดือนย้อนหลังที่จบเดือนแล้วใช้วันสุดท้ายของเดือนนั้น
      const d =
        i === 0
          ? new Date(base.getTime())
          : new Date(base.getFullYear(), base.getMonth() - i + 1, 0, 18, 0, 0);
      const mCode = getMonthCode(d);
      const yCE = d.getFullYear();
      const yBE = yCE + 543;
      const thMonthName = d.toLocaleDateString("th-TH", { month: "long" });
      list.push({
        label: i === 0 ? `เดือนปัจจุบัน: ${thMonthName} ${yBE} (${mCode})` : `${thMonthName} ${yBE} (${mCode})`,
        monthCode: mCode,
        monthIndex: d.getMonth(),
        year: yCE,
        date: d,
        isCurrent: i === 0,
      });
    }
    return list;
  }, []);

  const [selectedMonthIdx, setSelectedMonthIdx] = useState(0);
  const selectedDate = monthOptions[selectedMonthIdx]?.date || new Date();

  const currentWeek = getWeekCode(selectedDate);
  const currentMonth = getMonthCode(selectedDate);
  const currentFY = getFiscalYear(selectedDate);

  const monthlyMatrix = useMemo(() => {
    return computeMonthlySheetMatrix(tasks, assignees, selectedDate);
  }, [tasks, assignees, selectedDate]);

  // Non-overlapping weekly Data_R rows (including 0s for all elapsed weeks) for Google Sheet push / TSV / CSV export
  const rRows: SheetDataRRow[] = useMemo(() => {
    return calculateAllRRows(tasks, assignees, selectedDate, undefined, { mode: "weekly_all_with_zeros" });
  }, [tasks, assignees, selectedDate]);

  const krRows: SheetDataKRRow[] = useMemo(() => {
    return calculateAllKRRows(tasks, selectedDate, undefined, assignees);
  }, [tasks, assignees, selectedDate]);

  const feedbackData = useMemo(() => {
    return computeCustomerFeedback18CCData(tasks, selectedDate, {
      assignees,
      closedQuarterCutoffs,
    });
  }, [tasks, assignees, selectedDate, closedQuarterCutoffs]);

  useEffect(() => {
    const saved = localStorage.getItem("cc_google_sheets_webhook_url");
    if (saved) setWebhookUrl(saved);
    const savedFb = localStorage.getItem("cc_customer_feedback_18cc_webhook_url");
    if (savedFb) setFeedbackWebhookUrl(savedFb);

    // โหลดค่า Webhook URL และจุดตัดปิดยอดไตรมาสของแท็บ 18-CC จากฐานข้อมูลกลาง Supabase
    fetch("/api/sheets-sync", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json?.feedback18CCConfig) {
          if (json.feedback18CCConfig.webhookUrl) {
            setFeedbackWebhookUrl(json.feedback18CCConfig.webhookUrl);
            localStorage.setItem("cc_customer_feedback_18cc_webhook_url", json.feedback18CCConfig.webhookUrl);
          }
          if (json.feedback18CCConfig.lastSyncedAt) {
            setFeedbackLastSyncedAt(json.feedback18CCConfig.lastSyncedAt);
          }
          if (json.feedback18CCConfig.closedQuarterCutoffs) {
            setClosedQuarterCutoffs(json.feedback18CCConfig.closedQuarterCutoffs);
          }
        }
      })
      .catch(() => {});
  }, []);

  const handleSaveWebhookUrl = () => {
    setIsSavingUrl(true);
    localStorage.setItem("cc_google_sheets_webhook_url", webhookUrl.trim());
    setTimeout(() => {
      setIsSavingUrl(false);
      alert("บันทึก Google Apps Script Webhook URL (ALL_KR2026_PROD) เรียบร้อยแล้ว!");
    }, 400);
  };

  const handleSaveFeedbackWebhookUrl = async () => {
    setIsSavingFeedbackUrl(true);
    setSyncStatus(null);
    const cleanUrl = feedbackWebhookUrl.trim();
    localStorage.setItem("cc_customer_feedback_18cc_webhook_url", cleanUrl);
    try {
      const res = await fetch("/api/sheets-sync", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feedbackWebhookUrl: cleanUrl }),
      });
      const json = await res.json();
      if (res.ok && json.status === "success") {
        const foundTab = json.healthCheck?.foundTargetTab;
        const healthMsg =
          foundTab === true
            ? " • ตรวจสอบพบแท็บ 18-CC พร้อมซิงค์ทันที!"
            : foundTab === false
            ? " • คำเตือน: ไม่พบแท็บชื่อ 18-CC ในไฟล์ปลายทาง กรุณาตรวจสอบชื่อแท็บ"
            : "";
        setSyncStatus({
          success: true,
          message: `${json.message}${healthMsg}`,
          syncedAt: new Date().toLocaleTimeString("th-TH"),
        });
      } else {
        setSyncStatus({
          success: false,
          message: json.message || "ไม่สามารถบันทึก Webhook URL สำหรับแท็บ 18-CC ได้",
          syncedAt: new Date().toLocaleTimeString("th-TH"),
        });
      }
    } catch (err: any) {
      setSyncStatus({
        success: false,
        message: err.message || "เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์",
        syncedAt: new Date().toLocaleTimeString("th-TH"),
      });
    } finally {
      setIsSavingFeedbackUrl(false);
    }
  };

  const handleCopyTSV = (type: "R" | "KR" | "FB_SCORES" | "FB_COMMENTS") => {
    let text = "";
    if (type === "R") text = rRowsToTSV(rRows);
    else if (type === "KR") text = krRowsToTSV(krRows);
    else if (type === "FB_SCORES") text = feedbackScoresToTSV(feedbackData);
    else if (type === "FB_COMMENTS") text = feedbackCommentsToTSV(feedbackData.commentRows);
    navigator.clipboard.writeText(text);
    setCopiedType(type);
    setTimeout(() => setCopiedType(null), 2500);
  };

  const handleDownloadCSV = (type: "R" | "KR" | "FEEDBACK_18CC") => {
    const csv =
      type === "R"
        ? rRowsToCSV(rRows)
        : type === "KR"
        ? krRowsToCSV(krRows)
        : feedback18CCToCSV(feedbackData);
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute(
      "download",
      type === "FEEDBACK_18CC"
        ? `CC_Team_18-CC_Customer_Feedback_${currentMonth}_FY${currentFY}.csv`
        : `CC_Team_T18_${type}_Data_${currentMonth}_FY${currentFY}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleTriggerSync = async (
    type: "R" | "KR" | "both" | "FEEDBACK_18CC",
    closeActiveQuarterNow: boolean = false
  ) => {
    setIsSyncing(true);
    setSyncStatus(null);
    try {
      const res = await fetch("/api/sheets-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          force: true,
          updatedBy: "admin_manual_hub",
          asOfDate: selectedDate.toISOString(),
          ...(type === "FEEDBACK_18CC"
            ? { closeActiveQuarterNow, includeActiveQuarter: closeActiveQuarterNow }
            : {}),
          ...(type === "FEEDBACK_18CC" && feedbackWebhookUrl.trim()
            ? { webhookUrlOverride: feedbackWebhookUrl.trim() }
            : {}),
        }),
      });
      const data = await res.json();
      if (data.status === "success") {
        if (type === "FEEDBACK_18CC") {
          setFeedbackLastSyncedAt(data.syncedAt || new Date().toISOString());
          if (closeActiveQuarterNow) {
            fetch("/api/sheets-sync", { cache: "no-store" })
              .then((r) => (r.ok ? r.json() : null))
              .then((j) => {
                if (j?.feedback18CCConfig?.closedQuarterCutoffs) {
                  setClosedQuarterCutoffs(j.feedback18CCConfig.closedQuarterCutoffs);
                }
              })
              .catch(() => {});
          }
          const completedQs: string[] = Array.isArray(data.completedQuarters) ? data.completedQuarters : [];
          const scoreSyncNote =
            completedQs.length > 0
              ? `กรอกตารางคะแนนครบทุกช่อง (V–AD) สำหรับไตรมาสที่ปิดยอดแล้ว: ${completedQs.join(", ")} (งานที่ตามมาหลังปิดยอดจะถูกยกยอดเข้าไตรมาสถัดไปอัตโนมัติ)`
              : `ตารางคะแนน Q1–Q4 รอปิดยอดไตรมาส`;
          setSyncStatus({
            success: true,
            message: `นำส่งผลประเมินเข้าแท็บ "18-CC" สำเร็จ! บันทึกรายการงานที่ส่งประเมินครบทั้ง ${data.commentsCount} งาน (คอลัมน์ F–S) • ${scoreSyncNote}`,
            syncedAt: new Date().toLocaleTimeString("th-TH"),
          });
        } else {
          setSyncStatus({
            success: true,
            message: `นำส่งข้อมูลเฉพาะเดือน ${currentMonth} (FY${currentFY}) สำเร็จ! ซิงค์ทั้ง Data_R (T18R1–T18R8 แบบรายสัปดาห์ไม่ซ้ำซ้อน) และ Data_KR (T18TR1–T18TR3) โดยผลรวม R ทุกคนตรงกับ TR 100%`,
            syncedAt: new Date().toLocaleTimeString("th-TH"),
          });
        }
      } else if (data.status === "skipped") {
        setSyncStatus({
          success: true,
          message: data.message || "รอบนี้ได้ถูกนำส่งไปแล้วเรียบร้อย",
          syncedAt: new Date().toLocaleTimeString("th-TH"),
        });
      } else {
        setSyncStatus({
          success: false,
          message: data.message || "เกิดข้อผิดพลาดในการนำส่งข้อมูล",
          syncedAt: new Date().toLocaleTimeString("th-TH"),
        });
      }
    } catch (err: any) {
      setSyncStatus({
        success: false,
        message: err.message || "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้",
        syncedAt: new Date().toLocaleTimeString("th-TH"),
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleBackfillOctToDec = async () => {
    setIsBackfilling(true);
    setSyncStatus(null);
    try {
      const now = new Date();
      const fyStartYear = now.getMonth() >= 9 ? now.getFullYear() : now.getFullYear() - 1;
      const res = await fetch("/api/sheets-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          backfillMonths: [
            { year: fyStartYear, monthIndex: 9 },  // OCT
            { year: fyStartYear, monthIndex: 10 }, // NOV
            { year: fyStartYear, monthIndex: 11 }, // DEC
          ],
          force: true,
          skipEmail: true,
          updatedBy: "adchanapong@step.cmu.ac.th",
        }),
      });
      const data = await res.json();
      if (data.status === "success") {
        setSyncStatus({
          success: true,
          message: `ซิงค์ย้อนหลัง ต.ค.–ธ.ค. (OCT, NOV, DEC • FY${currentFY}) สำเร็จ! นำส่ง Data_R ${data.totalRRows} แถว และ Data_KR ${data.totalKRRows} แถว (โอนค่า R ของ STK เข้า CC07 TC ครบถ้วน และผลรวม R = TR ตรง 100%)`,
          syncedAt: new Date().toLocaleTimeString("th-TH"),
        });
      } else {
        setSyncStatus({
          success: false,
          message: data.message || "เกิดข้อผิดพลาดในการซิงค์ย้อนหลัง",
          syncedAt: new Date().toLocaleTimeString("th-TH"),
        });
      }
    } catch (err: any) {
      setSyncStatus({
        success: false,
        message: err.message || "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้",
        syncedAt: new Date().toLocaleTimeString("th-TH"),
      });
    } finally {
      setIsBackfilling(false);
    }
  };

  // Monthly member summary across W1..W4 for the selected month
  const memberRSummary = useMemo(() => {
    return TEAM_MEMBERS.map((member) => ({
      member,
      valuesMap: monthlyMatrix.monthlyByMemberR[member.memberId] || {},
    }));
  }, [monthlyMatrix]);

  return (
    <div className="w-full space-y-6 animate-premium-fade">
      {/* Top Banner & Status */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-6 border-b border-slate-100">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#18181B] text-white">
                Team T18 • ALL_KR2026_PROD &amp; Customer Feedback (18-CC)
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                ซิงค์อัตโนมัติทุกสัปดาห์/สิ้นเดือน (Data_R • Data_TR • แท็บ 18-CC)
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-2">
              ศูนย์เชื่อมต่อและนำส่งข้อมูล Google Sheet อัตโนมัติ (T18 &amp; 18-CC)
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-3xl">
              นำส่งผลงานรายสัปดาห์/รายเดือนเข้าชีต <strong>ALL_KR2026_PROD</strong> (ผลรวม R 12 คน = TR 100%) และนำส่งคะแนนความพึงพอใจ 5 มิติ พร้อมข้อคิดเห็นลูกค้าเข้าชีต <strong>Customer Feedback เฉพาะแท็บ 18-CC</strong> ทุกสิ้นเดือนอัตโนมัติ
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {activeTab === "FEEDBACK_18CC" ? (
              <>
                <a
                  href={CUSTOMER_FEEDBACK_SHEET_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="px-4 py-2.5 rounded-full border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-100 flex items-center gap-1.5 transition-all shadow-2xs"
                >
                  <ExternalLink size={14} />
                  <span>เปิดชีต 18-CC</span>
                </a>
                <button
                  onClick={() => handleTriggerSync("FEEDBACK_18CC", false)}
                  disabled={isSyncing || isBackfilling}
                  className="px-5 py-2.5 rounded-full bg-[#18181B] text-white font-bold text-xs hover:bg-slate-800 disabled:opacity-50 flex items-center gap-2 shadow-xs transition-all cursor-pointer"
                >
                  {isSyncing ? <RefreshCw size={14} className="animate-spin" /> : <Send size={14} />}
                  <span>{isSyncing ? "กำลังซิงค์เข้า 18-CC..." : `ซิงค์ผลประเมินเข้าแท็บ 18-CC (${currentMonth})`}</span>
                </button>
              </>
            ) : (
              <>
                <a
                  href="https://docs.google.com/spreadsheets/d/1fjfd7oPCqmfARPjf3XDy1QhcwSbQddMA2C1r0GzxjL0/edit"
                  target="_blank"
                  rel="noreferrer"
                  className="px-4 py-2.5 rounded-full border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-100 flex items-center gap-1.5 transition-all shadow-2xs"
                >
                  <ExternalLink size={14} />
                  <span>เปิด Google Sheet (KR/TR)</span>
                </a>
                <button
                  onClick={handleBackfillOctToDec}
                  disabled={isSyncing || isBackfilling}
                  className="px-4 py-2.5 rounded-full border border-emerald-300 bg-emerald-50 text-emerald-900 font-bold text-xs hover:bg-emerald-100 disabled:opacity-50 flex items-center gap-1.5 transition-all cursor-pointer"
                  title="อัพเดทย้อนหลังเดือนตุลาคม–ธันวาคม ทั้ง Data_R และ Data_KR ให้ตรงกัน 100%"
                >
                  {isBackfilling ? <RefreshCw size={14} className="animate-spin" /> : <History size={14} />}
                  <span>{isBackfilling ? "กำลังซิงค์ ต.ค.–ธ.ค...." : "ซิงค์ย้อนหลัง ต.ค.–ธ.ค."}</span>
                </button>
                <button
                  onClick={() => handleTriggerSync(activeTab === "KR" ? "KR" : "R")}
                  disabled={isSyncing || isBackfilling}
                  className="px-5 py-2.5 rounded-full bg-[#18181B] text-white font-bold text-xs hover:bg-slate-800 disabled:opacity-50 flex items-center gap-2 shadow-xs transition-all cursor-pointer"
                >
                  {isSyncing ? <RefreshCw size={14} className="animate-spin" /> : <Send size={14} />}
                  <span>{isSyncing ? "กำลังนำส่งข้อมูล..." : `ซิงค์เข้าชีต Data_${activeTab === "KR" ? "TR" : "R"} (${currentMonth})`}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* 4 Metric Summary Pill Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-6">
          <div className="bg-slate-50/80 rounded-2xl p-4 border border-slate-200/80">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider">
              <Clock size={14} className="text-amber-600" />
              <span>1. Data_R (T18R1–T18R8)</span>
            </div>
            <div className="text-base font-black text-slate-900 mt-1">ทุกวันศุกร์ 17.00 น.</div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              เดือน <strong>{currentMonth} (FY{currentFY})</strong> • {rRows.length} แถวรายสัปดาห์ (รวมค่า 0 ไม่เบิ้ลยอด)
            </p>
          </div>

          <div className="bg-slate-50/80 rounded-2xl p-4 border border-slate-200/80">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider">
              <Clock size={14} className="text-emerald-600" />
              <span>2. Data_TR (T18TR1–T18TR3)</span>
            </div>
            <div className="text-base font-black text-slate-900 mt-1">ทุกสิ้นเดือน 17.00 น.</div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              ผลงานเดือน <strong>{currentMonth}</strong>: <strong>฿{((monthlyMatrix.trTotals.T18TR1 || 0) + (monthlyMatrix.trTotals.T18TR2 || 0) + (monthlyMatrix.trTotals.T18TR3 || 0)).toLocaleString()}</strong> ({monthlyMatrix.completedTaskCount} งานเสร็จ)
            </p>
          </div>

          <div className="bg-slate-50/80 rounded-2xl p-4 border border-slate-200/80">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider">
              <Star size={14} className="text-amber-500" />
              <span>3. ความพึงพอใจ (แท็บ 18-CC)</span>
            </div>
            <div className="text-base font-black text-slate-900 mt-1">ทุกสิ้นเดือน 17.00 น.</div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              <strong>{feedbackData.overallAveragePercent}%</strong> (ประเมินแล้ว {feedbackData.totalEvaluatedCount} งาน • เป้าหมาย ≥ 85% • กรอกครบทุก Task ทั้ง 2 ตาราง)
            </p>
          </div>

          <div className="bg-slate-50/80 rounded-2xl p-4 border border-slate-200/80">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider">
              <ShieldCheck size={14} className="text-blue-600" />
              <span>4. มาตรฐานความถูกต้อง</span>
            </div>
            <div className="text-base font-black text-emerald-700 mt-1">ล็อกเฉพาะแท็บ 18-CC</div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              SUM(R 12 คน) = TR 100% • ไม่กระทบแท็บทีมอื่น (1-GA ถึง 22.2)
            </p>
          </div>
        </div>

        {/* Month Selector Bar */}
        <div className="mt-6 pt-5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50/50 p-4 rounded-2xl border border-slate-200/60">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-slate-900 flex items-center justify-center text-white shrink-0 shadow-2xs">
              <Calendar size={17} />
            </div>
            <div>
              <div className="text-xs font-bold text-slate-900 flex flex-wrap items-center gap-2">
                <span>เลือกเดือนอ้างอิงที่ต้องการตรวจสอบ / นำส่ง Google Sheet</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                  {activeTab === "FEEDBACK_18CC"
                    ? `สะสมตามไตรมาสปีงบฯ พ.ศ. ${feedbackData.fiscalYearBE} (ถึงสิ้นเดือน ${currentMonth})`
                    : "ไม่สะสมข้ามเดือน & ไม่เบิ้ลรายสัปดาห์"}
                </span>
              </div>
              <div className="text-[11px] text-slate-500">
                {activeTab === "FEEDBACK_18CC"
                  ? `นับครบทุก Task ชิ้นงานย่อยที่แบบประเมินถูกตอบกลับในปีงบฯ ${feedbackData.fiscalYearBE} จำนวน ${feedbackData.totalEvaluatedCount} งาน (ปิดยอด Q1 วันนี้เลย และยกยอดงานที่ส่งตามมาทีหลังเข้าไตรมาสถัดไปอัตโนมัติ)`
                  : `คำนวณเฉพาะงานที่ส่งมอบสำเร็จในเดือน ${currentMonth} (${monthlyMatrix.completedTaskCount} งาน) แบ่งตามสัปดาห์ W1–W4 แบบไม่ซ้ำซ้อน`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              value={selectedMonthIdx}
              onChange={(e) => setSelectedMonthIdx(Number(e.target.value))}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900 shadow-2xs focus:outline-none focus:border-slate-900 cursor-pointer hover:border-slate-400 transition-colors"
            >
              {monthOptions.map((opt, idx) => (
                <option key={opt.monthCode + opt.year} value={idx}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {syncStatus && (
          <div
            className={`mt-5 p-4 rounded-2xl flex items-center gap-3 text-xs font-semibold ${
              syncStatus.success
                ? "bg-emerald-50 text-emerald-900 border border-emerald-200"
                : "bg-rose-50 text-rose-900 border border-rose-200"
            }`}
          >
            {syncStatus.success ? (
              <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle size={18} className="text-rose-600 shrink-0" />
            )}
            <div>
              <div>{syncStatus.message}</div>
              <div className="text-[10px] text-slate-500 font-normal mt-0.5">บันทึกเวลา: {syncStatus.syncedAt}</div>
            </div>
          </div>
        )}
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setActiveTab("R")}
            className={`px-4 py-2.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === "R"
                ? "bg-[#18181B] text-white shadow-xs"
                : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
            }`}
          >
            <UserCheck size={14} />
            <span>1. Data_R รายบุคคล ({rRows.length} แถว)</span>
          </button>

          <button
            onClick={() => setActiveTab("KR")}
            className={`px-4 py-2.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === "KR"
                ? "bg-[#18181B] text-white shadow-xs"
                : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
            }`}
          >
            <Users size={14} />
            <span>2. Data_TR รายทีม ({krRows.length} ตัวชี้วัด)</span>
          </button>

          <button
            onClick={() => setActiveTab("FEEDBACK_18CC")}
            className={`px-4 py-2.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === "FEEDBACK_18CC"
                ? "bg-[#18181B] text-white shadow-xs"
                : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
            }`}
          >
            <Star size={14} className={activeTab === "FEEDBACK_18CC" ? "text-amber-400" : "text-amber-500"} />
            <span>3. ผลประเมินความพึงพอใจ (18-CC • {feedbackData.totalEvaluatedCount} งาน)</span>
          </button>

          <button
            onClick={() => setActiveTab("guide")}
            className={`px-4 py-2.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === "guide"
                ? "bg-[#18181B] text-white shadow-xs"
                : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
            }`}
          >
            <Code2 size={14} />
            <span>4. คู่มือ &amp; Webhook Script</span>
          </button>
        </div>

        {(activeTab === "R" || activeTab === "KR") && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleCopyTSV(activeTab)}
              className="px-4 py-2 rounded-full bg-white border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-50 flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
              title="คัดลอกตารางแล้วนำไปวาง (Ctrl+V) ลงท้ายตาราง Google Sheet ได้ทันที"
            >
              {copiedType === activeTab ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
              <span>{copiedType === activeTab ? "คัดลอกเรียบร้อยแล้ว!" : "คัดลอกข้อมูลวางลง Sheet"}</span>
            </button>
            <button
              onClick={() => handleDownloadCSV(activeTab)}
              className="px-4 py-2 rounded-full bg-white border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-50 flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
            >
              <Download size={14} />
              <span>ดาวน์โหลด CSV</span>
            </button>
          </div>
        )}

        {activeTab === "FEEDBACK_18CC" && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => handleCopyTSV("FB_SCORES")}
              className="px-3.5 py-2 rounded-full bg-white border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-50 flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
              title="คัดลอกตารางคะแนน 5 มิติ (คอลัมน์ V–AD) เพื่อวางในแท็บ 18-CC"
            >
              {copiedType === "FB_SCORES" ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
              <span>{copiedType === "FB_SCORES" ? "คัดลอกคะแนนแล้ว!" : "คัดลอกตารางคะแนน"}</span>
            </button>
            <button
              onClick={() => handleCopyTSV("FB_COMMENTS")}
              className="px-3.5 py-2 rounded-full bg-white border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-50 flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
              title="คัดลอกรายการความเห็นลูกค้า (คอลัมน์ F–S) เพื่อวางตั้งแต่แถว 6 ในแท็บ 18-CC"
            >
              {copiedType === "FB_COMMENTS" ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
              <span>{copiedType === "FB_COMMENTS" ? "คัดลอกความเห็นแล้ว!" : "คัดลอกความเห็น"}</span>
            </button>
            <button
              onClick={() => handleDownloadCSV("FEEDBACK_18CC")}
              className="px-3.5 py-2 rounded-full bg-white border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-50 flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
            >
              <Download size={14} />
              <span>ดาวน์โหลด CSV (18-CC)</span>
            </button>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: T18R1–T18R8 METRICS TABLE                                      */}
      {/* ===================================================================== */}
      {activeTab === "R" && (
        <div className="space-y-4">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-2xs overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  ตารางสรุปผลงานประจำเดือนรายบุคคล (T18R1 – T18R8 • หน่วย: บาท)
                </h3>
                <p className="text-xs text-slate-500">
                  รอบประจำเดือน: {currentMonth} FY{currentFY} • รวมผลงานทุกสัปดาห์ (W1–W4) ในเดือน {currentMonth} ({monthlyMatrix.completedTaskCount} งานเสร็จ • โอนค่า R ของ STK เข้า CC07 เตนท์ TC แล้ว)
                </p>
              </div>
              <div className="text-xs text-slate-500">
                พร้อมนำส่งเข้าชีต: <strong className="text-slate-800">Data_R ({rRows.length} แถว)</strong>
              </div>
            </div>

            <div className="overflow-x-auto mt-4 -mx-6 px-6">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-900 text-white font-bold text-[11px] uppercase tracking-wider">
                    <th className="py-3 px-3 rounded-l-xl">รหัส</th>
                    <th className="py-3 px-3">ชื่อบุคลากร</th>
                    <th className="py-3 px-2 text-right" title="T18R1: รายได้ภาคเอกชน">T18R1 (รายได้เอกชน)</th>
                    <th className="py-3 px-2 text-right" title="T18R2: รายได้ภาครัฐ">T18R2 (รายได้รัฐ)</th>
                    <th className="py-3 px-2 text-right" title="T18R3: รายได้ มช.">T18R3 (รายได้ มช.)</th>
                    <th className="py-3 px-2 text-right" title="T18R4: ลดรายจ่าย STeP">T18R4 (ลดจ่าย STeP)</th>
                    <th className="py-3 px-2 text-right" title="T18R5: ลดรายจ่าย CMU/RSP">T18R5 (ลดจ่าย CMU/RSP)</th>
                    <th className="py-3 px-2 text-right" title="T18R6: กำไรภาคเอกชน">T18R6 (กำไรเอกชน)</th>
                    <th className="py-3 px-2 text-right" title="T18R7: กำไรภาครัฐ">T18R7 (กำไรรัฐ)</th>
                    <th className="py-3 px-3 text-right rounded-r-xl" title="T18R8: กำไร มช.">T18R8 (กำไร มช.)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {memberRSummary.map(({ member, valuesMap }) => (
                    <tr key={member.memberId} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-3 font-bold font-mono text-slate-900">{member.memberId}</td>
                      <td className="py-3 px-3 font-semibold text-slate-800">
                        <div className="flex items-center gap-1.5">
                          <span>{member.displayName}</span>
                          {member.memberId === "CC07" && (
                            <span className="px-1.5 py-0.5 rounded-md text-[9px] font-bold bg-amber-100 text-amber-800">
                              รวมโอนจาก STK
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 font-normal">{member.email}</div>
                      </td>
                      <td className="py-3 px-2 text-right font-mono font-bold text-emerald-700">฿{(valuesMap["T18R1"] || 0).toLocaleString()}</td>
                      <td className="py-3 px-2 text-right font-mono font-bold text-emerald-700">฿{(valuesMap["T18R2"] || 0).toLocaleString()}</td>
                      <td className="py-3 px-2 text-right font-mono font-bold text-emerald-700">฿{(valuesMap["T18R3"] || 0).toLocaleString()}</td>
                      <td className="py-3 px-2 text-right font-mono font-bold text-blue-700">฿{(valuesMap["T18R4"] || 0).toLocaleString()}</td>
                      <td className="py-3 px-2 text-right font-mono font-bold text-indigo-700">฿{(valuesMap["T18R5"] || 0).toLocaleString()}</td>
                      <td className="py-3 px-2 text-right font-mono font-bold text-amber-700">฿{(valuesMap["T18R6"] || 0).toLocaleString()}</td>
                      <td className="py-3 px-2 text-right font-mono font-bold text-amber-700">฿{(valuesMap["T18R7"] || 0).toLocaleString()}</td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-amber-700">฿{(valuesMap["T18R8"] || 0).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-900 text-white font-black text-xs">
                    <td className="py-3 px-3 rounded-l-xl font-mono">SUM</td>
                    <td className="py-3 px-3">รวมทั้งทีม (= ค่า T18TR1–T18TR3 100%)</td>
                    <td className="py-3 px-2 text-right font-mono text-emerald-300">฿{(monthlyMatrix.rTotals["T18R1"] || 0).toLocaleString()}</td>
                    <td className="py-3 px-2 text-right font-mono text-emerald-300">฿{(monthlyMatrix.rTotals["T18R2"] || 0).toLocaleString()}</td>
                    <td className="py-3 px-2 text-right font-mono text-emerald-300">฿{(monthlyMatrix.rTotals["T18R3"] || 0).toLocaleString()}</td>
                    <td className="py-3 px-2 text-right font-mono text-sky-300">฿{(monthlyMatrix.rTotals["T18R4"] || 0).toLocaleString()}</td>
                    <td className="py-3 px-2 text-right font-mono text-indigo-300">฿{(monthlyMatrix.rTotals["T18R5"] || 0).toLocaleString()}</td>
                    <td className="py-3 px-2 text-right font-mono text-amber-300">฿{(monthlyMatrix.rTotals["T18R6"] || 0).toLocaleString()}</td>
                    <td className="py-3 px-2 text-right font-mono text-amber-300">฿{(monthlyMatrix.rTotals["T18R7"] || 0).toLocaleString()}</td>
                    <td className="py-3 px-3 text-right font-mono text-amber-300 rounded-r-xl">฿{(monthlyMatrix.rTotals["T18R8"] || 0).toLocaleString()}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* R Legend */}
            <div className="mt-6 pt-5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-4 gap-3 text-[11px] text-slate-500">
              {R_DEFINITIONS.map((rDef) => (
                <div key={rDef.rId} className="bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                  <div className="font-bold text-slate-800">{rDef.rId}: {rDef.name}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">เป้าหมายทั้งปี: ฿{rDef.target.toLocaleString()} {rDef.unit}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: T18TR1–T18TR3 METRICS TABLE                                    */}
      {/* ===================================================================== */}
      {activeTab === "KR" && (
        <div className="space-y-4">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  ตารางตัวชี้วัดความสำเร็จหลักของทีม (T18TR1 – T18TR3)
                </h3>
                <p className="text-xs text-slate-500">
                  รอบประจำเดือน: {currentMonth} FY{currentFY} • ข้อมูลเฉพาะเดือน {currentMonth} เท่านั้น (ตรงกับผลรวม R ทุกคน 100%)
                </p>
              </div>
              <div className="text-xs text-slate-500">
                พร้อมนำส่งเข้าชีต: <strong className="text-slate-800">Data_TR</strong>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6">
              {krRows.map((r) => {
                const def = KR_DEFINITIONS.find((k) => k.krId === r.krId);
                const isMoney = def?.unit === "บาท";
                const percent = def && def.target > 0 ? Math.min(100, Math.round((r.value / def.target) * 1000) / 10) : 0;

                return (
                  <div key={r.krId} className="bg-slate-50 border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-[#18181B] text-white">
                        {r.krId}
                      </span>
                      <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                        สัดส่วนเดือนนี้ {percent}%
                      </span>
                    </div>

                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">{def?.name}</h4>
                      <p className="text-xs text-slate-500 mt-1">{r.reference}</p>
                    </div>

                    <div className="pt-2 border-t border-slate-200/80 flex items-baseline justify-between">
                      <div>
                        <div className="text-[10px] text-slate-400 font-bold uppercase">ผลงานเฉพาะเดือนนี้</div>
                        <div className="text-2xl font-black font-mono text-emerald-700">
                          {isMoney ? `฿${r.value.toLocaleString()}` : `${r.value.toLocaleString()} ${def?.unit}`}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] text-slate-400 font-bold uppercase">เป้าหมายประจำปี</div>
                        <div className="text-sm font-bold font-mono text-slate-700">
                          {isMoney ? `฿${def?.target.toLocaleString()}` : `${def?.target.toLocaleString()} ${def?.unit}`}
                        </div>
                      </div>
                    </div>

                    <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden mt-1">
                      <div style={{ width: `${percent}%` }} className="bg-emerald-500 h-full rounded-full transition-all" />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: CUSTOMER FEEDBACK (18-CC) MONTHLY SYNC                         */}
      {/* ===================================================================== */}
      {activeTab === "FEEDBACK_18CC" && (
        <div className="space-y-6">
          {/* Card 1: Cloud Webhook Configuration & Safety Guard */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-2xs space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 flex items-center gap-1">
                    <ShieldCheck size={13} />
                    <span>Hard-Lock เฉพาะแท็บ 18-CC เท่านั้น</span>
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
                    ซิงค์อัตโนมัติทุกสิ้นเดือน 17.00 น.
                  </span>
                  {feedbackLastSyncedAt && (
                    <span className="text-[11px] text-slate-500">
                      ซิงค์ล่าสุด: {new Date(feedbackLastSyncedAt).toLocaleString("th-TH")}
                    </span>
                  )}
                </div>
                <h3 className="text-base font-black text-slate-900 mt-2">
                  การเชื่อมต่อไฟล์ &ldquo;ปี {feedbackData.fiscalYearShort} quarter-1 Customer Feedback&rdquo; (เฉพาะแท็บ 18-CC)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  ล็อกตายตัวเฉพาะ <code>TARGET_TAB_NAME = &quot;18-CC&quot;</code> • นับครบทุก Task ชิ้นงานย่อยที่แบบประเมินถูกตอบกลับทั้ง <strong>ตารางซ้าย (F–S)</strong> และ <strong>ตารางขวา (V–AD)</strong> ตรงกัน 100% • ปิดยอดไตรมาสได้ทันทีโดยไม่ต้องรอสิ้นเดือน และยกยอดงานที่ส่งประเมินตามมาทีหลังเข้าไตรมาสถัดไปอัตโนมัติ
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href={CUSTOMER_FEEDBACK_SHEET_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="px-4 py-2 rounded-full border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50 flex items-center gap-1.5 transition-all"
                >
                  <ExternalLink size={13} />
                  <span>เปิดแท็บ 18-CC</span>
                </a>
                <button
                  onClick={() => handleTriggerSync("FEEDBACK_18CC", false)}
                  disabled={isSyncing}
                  className="px-4 py-2 rounded-full border border-slate-300 bg-white text-slate-800 font-bold text-xs hover:bg-slate-50 disabled:opacity-50 flex items-center gap-1.5 transition-all cursor-pointer"
                  title="ซิงค์อัปเดตข้อมูลตามจุดตัดไตรมาสปัจจุบัน"
                >
                  {isSyncing ? <RefreshCw size={13} className="animate-spin" /> : <Send size={13} />}
                  <span>ซิงค์ข้อมูลเข้า 18-CC</span>
                </button>
                <button
                  onClick={() => handleTriggerSync("FEEDBACK_18CC", true)}
                  disabled={isSyncing}
                  className="px-4 py-2 rounded-full bg-[#18181B] text-white font-bold text-xs hover:bg-slate-800 disabled:opacity-50 flex items-center gap-1.5 transition-all cursor-pointer"
                  title="ปิดยอดไตรมาสปัจจุบันวันนี้เลยโดยไม่ต้องรอสิ้นเดือน และยกยอดงานที่ประเมินหลังจากวันนี้เข้าไตรมาสถัดไป"
                >
                  {isSyncing ? <RefreshCw size={13} className="animate-spin" /> : <Send size={13} />}
                  <span>{isSyncing ? "กำลังปิดยอด..." : "ปิดยอดกรอกไตรมาสนี้วันนี้เลย (ไม่ต้องรอสิ้นเดือน)"}</span>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Webhook URL ของไฟล์ Customer Feedback (บันทึกบนฐานข้อมูลกลาง Supabase เพื่อซิงค์อัตโนมัติทุกสิ้นเดือน)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={feedbackWebhookUrl}
                  onChange={(e) => setFeedbackWebhookUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec (Web App URL จากไฟล์ Customer Feedback)"
                  className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-mono focus:outline-none focus:border-[#18181B]"
                />
                <button
                  onClick={handleSaveFeedbackWebhookUrl}
                  disabled={isSavingFeedbackUrl || !feedbackWebhookUrl.trim()}
                  className="px-5 py-2.5 rounded-xl bg-emerald-700 text-white font-bold text-xs hover:bg-emerald-800 disabled:opacity-50 transition-all cursor-pointer shrink-0"
                >
                  {isSavingFeedbackUrl ? "กำลังบันทึก & ทดสอบ..." : "บันทึก & ทดสอบ URL (18-CC)"}
                </button>
              </div>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowFeedbackScript((prev) => !prev)}
                className="text-xs font-bold text-slate-700 hover:text-slate-900 flex items-center gap-1.5 cursor-pointer py-1"
              >
                <Code2 size={14} className="text-slate-600" />
                <span>
                  {showFeedbackScript
                    ? "ซ่อนโค้ด Google Apps Script (สำหรับไฟล์ Customer Feedback • แท็บ 18-CC)"
                    : "ดูโค้ด Google Apps Script & วิธีติดตั้ง 3 ขั้นตอน (สำหรับไฟล์ Customer Feedback • แท็บ 18-CC)"}
                </span>
                {showFeedbackScript ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>

              {showFeedbackScript && (
                <div className="mt-3 p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="text-xs text-slate-600 space-y-0.5">
                      <div className="font-bold text-slate-900">วิธีติดตั้งครั้งเดียวในไฟล์ &ldquo;ปี 70 quarter-1 Customer Feedback&rdquo;:</div>
                      <div>1. เปิดไฟล์ Google Sheet ➔ เมนู <strong>Extensions (ส่วนขยาย)</strong> ➔ <strong>Apps Script</strong> แล้ววางโค้ดนี้ทับทั้งหมด</div>
                      <div>2. กด <strong>Deploy ➔ New deployment ➔ Web app</strong> (Execute as: <strong>Me</strong>, Who has access: <strong>Anyone</strong>)</div>
                      <div>3. คัดลอก Web App URL มาวางในช่องด้านบน แล้วกด <strong>&ldquo;บันทึก &amp; ทดสอบ URL (18-CC)&rdquo;</strong></div>
                    </div>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(CUSTOMER_FEEDBACK_18CC_APPS_SCRIPT);
                        setCopiedType("FB_SCRIPT");
                        setTimeout(() => setCopiedType(null), 2500);
                      }}
                      className="px-4 py-2 rounded-full bg-slate-900 text-white font-bold text-xs flex items-center gap-1.5 hover:bg-slate-800 transition-all cursor-pointer shrink-0"
                    >
                      {copiedType === "FB_SCRIPT" ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                      <span>{copiedType === "FB_SCRIPT" ? "คัดลอกสคริปต์ 18-CC แล้ว!" : "คัดลอกสคริปต์ 18-CC"}</span>
                    </button>
                  </div>
                  <pre className="bg-slate-900 text-slate-200 p-4 rounded-2xl text-[11px] font-mono overflow-x-auto max-h-80">
                    <code>{CUSTOMER_FEEDBACK_18CC_APPS_SCRIPT}</code>
                  </pre>
                </div>
              )}
            </div>
          </div>

          {/* Card 2: Table 2 Preview (Columns U–AD: 5-Dimension SERVQUAL Scores) */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-2xs space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900">
                    กรอกลง Google Sheet เฉพาะไตรมาสที่ครบกำหนดแล้วเท่านั้น • กรอกยาวครบทุกช่อง (V–AD) ทั้ง 4 ตาราง
                  </span>
                </div>
                <h3 className="text-base font-black text-slate-900">
                  ตารางที่ 1: คะแนนความพึงพอใจทีม CC 5 มิติ SERVQUAL (คอลัมน์ U–AD • แถว 7–35)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  ภาพรวมสะสมในระบบปีงบฯ {feedbackData.fiscalYearBE}:{" "}
                  <strong className="text-emerald-700">
                    {feedbackData.overallAveragePercent}% (ประเมินแล้ว {feedbackData.totalEvaluatedCount} งาน • เป้าหมาย ≥ 85% •{" "}
                    {feedbackData.overallAveragePercent >= 85 ? "บรรลุตามเกณฑ์" : "รอผลประเมิน/ต่ำกว่าเกณฑ์"})
                  </strong>
                  {" "}• ไตรมาสที่ปิดยอดกรอกลงชีตแล้ว:{" "}
                  <strong>
                    {feedbackData.completedQuarters.length > 0
                      ? `${feedbackData.completedQuarters.join(", ")} (ส่วนที่ส่งประเมินตามมาทีหลังจะยกยอดเข้าไตรมาสถัดไปอัตโนมัติ)`
                      : "ยังไม่มี"}
                  </strong>
                </p>
              </div>
              <div className="text-[11px] text-slate-500 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
                รวมหมวดย่อย = ภาพรวม 100% (ออกแบบ {Object.values(feedbackData.scoresBySection.design).reduce((s, r) => s + r.respondents, 0)} + ประชาสัมพันธ์ {Object.values(feedbackData.scoresBySection.pr).reduce((s, r) => s + r.respondents, 0)} + คอนเทนต์ {Object.values(feedbackData.scoresBySection.content).reduce((s, r) => s + r.respondents, 0)} = {feedbackData.totalEvaluatedCount} งาน)
              </div>
            </div>

            {/* 5-Dimension Mapping Legend */}
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-[11px]">
              <div className="bg-emerald-50/70 border border-emerald-200/70 rounded-xl p-2.5">
                <div className="font-black text-emerald-900">Col W • Tangibility</div>
                <div className="text-emerald-700 mt-0.5">← ความถูกต้องสมบูรณ์ตามบรีฟ (accuracy)</div>
              </div>
              <div className="bg-amber-50/70 border border-amber-200/70 rounded-xl p-2.5">
                <div className="font-black text-amber-900">Col X • Reliability</div>
                <div className="text-amber-700 mt-0.5">← ความตรงต่อเวลาตามข้อตกลง (timeliness)</div>
              </div>
              <div className="bg-purple-50/70 border border-purple-200/70 rounded-xl p-2.5">
                <div className="font-black text-purple-900">Col Y • Responsiveness</div>
                <div className="text-purple-700 mt-0.5">← การประสานงานรวดเร็ว เอาใจใส่ (attentiveness)</div>
              </div>
              <div className="bg-sky-50/70 border border-sky-200/70 rounded-xl p-2.5">
                <div className="font-black text-sky-900">Col Z • Assurance</div>
                <div className="text-sky-700 mt-0.5">← งานมีคุณภาพ ประณีต เชี่ยวชาญ (quality)</div>
              </div>
              <div className="bg-indigo-50/70 border border-indigo-200/70 rounded-xl p-2.5">
                <div className="font-black text-indigo-900">Col AA • Empathy</div>
                <div className="text-indigo-700 mt-0.5">← ความใส่ใจและความเป็นเจ้าของงาน (ownership)</div>
              </div>
            </div>

            {(
              [
                {
                  key: "overall" as const,
                  title: "1. คะแนนความพึงพอใจทีม CC (ภาพรวมทั้งหมด)",
                  rangeLabel: "U7:AD10",
                },
                {
                  key: "design" as const,
                  title: "2. งานออกแบบ (บริการงานออกแบบ Creative Designer)",
                  rangeLabel: "U16:AD19",
                },
                {
                  key: "pr" as const,
                  title: "3. งานประชาสัมพันธ์ (บริการงานประชาสัมพันธ์ PR & ข่าว RSP)",
                  rangeLabel: "U24:AD27",
                },
                {
                  key: "content" as const,
                  title: "4. งานคอนเทนต์ (บริการงานคอนเทนต์ Content Creator)",
                  rangeLabel: "U32:AD35",
                },
              ]
            ).map((section) => {
              const qMap = feedbackData.scoresBySection[section.key];
              const quarters: FeedbackQuarterCode[] = ["Q1", "Q2", "Q3", "Q4"];
              return (
                <div key={section.key} className="border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-black text-slate-900">{section.title}</span>
                    <span className="text-[11px] font-mono font-bold text-slate-500">พิกัดชีต 18-CC: {section.rangeLabel}</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-900 text-white font-bold text-[10px] uppercase tracking-wider">
                          <th className="py-2.5 px-3">ไตรมาส (U)</th>
                          <th className="py-2.5 px-2 text-right">จำนวนคนตอบ (V)</th>
                          <th className="py-2.5 px-2 text-right">Tangibility (W)</th>
                          <th className="py-2.5 px-2 text-right">Reliability (X)</th>
                          <th className="py-2.5 px-2 text-right">Responsiveness (Y)</th>
                          <th className="py-2.5 px-2 text-right">Assurance (Z)</th>
                          <th className="py-2.5 px-2 text-right">Empathy (AA)</th>
                          <th className="py-2.5 px-2 text-right">รวมคะแนน (AB)</th>
                          <th className="py-2.5 px-2 text-right">คะแนนเต็ม (AC)</th>
                          <th className="py-2.5 px-3 text-right">ร้อยละความพึงพอใจ (AD)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {quarters.map((q) => {
                          const row = qMap[q];
                          const hasData = row.respondents > 0;
                          return (
                            <tr
                              key={q}
                              className={
                                row.isQuarterCompleted
                                  ? "bg-white hover:bg-emerald-50/40"
                                  : hasData
                                  ? "bg-amber-50/20 hover:bg-amber-50/40"
                                  : "bg-slate-50/40 text-slate-400"
                              }
                            >
                              <td className="py-2.5 px-3 font-mono font-black text-slate-900 whitespace-nowrap">
                                <div className="flex items-center gap-2">
                                  <span>{row.quarter}</span>
                                  {row.isQuarterCompleted ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-sans font-bold bg-emerald-100 text-emerald-800">
                                      ครบไตรมาส • กรอกลงชีตครบ V–AD
                                    </span>
                                  ) : hasData ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-sans font-bold bg-amber-100 text-amber-800">
                                      สะสมในระบบ • รอกรอก {row.quarterEndLabel}
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-sans font-medium bg-slate-100 text-slate-500">
                                      รอครบไตรมาส ({row.quarterEndLabel})
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono font-bold">{row.respondents}</td>
                              <td className="py-2.5 px-2 text-right font-mono">
                                <div className="font-bold">{row.tangibility}</div>
                                {hasData && <div className="text-[10px] text-slate-400">({row.avgTangibility.toFixed(2)}/5)</div>}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono">
                                <div className="font-bold">{row.reliability}</div>
                                {hasData && <div className="text-[10px] text-slate-400">({row.avgReliability.toFixed(2)}/5)</div>}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono">
                                <div className="font-bold">{row.responsiveness}</div>
                                {hasData && <div className="text-[10px] text-slate-400">({row.avgResponsiveness.toFixed(2)}/5)</div>}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono">
                                <div className="font-bold">{row.assurance}</div>
                                {hasData && <div className="text-[10px] text-slate-400">({row.avgAssurance.toFixed(2)}/5)</div>}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono">
                                <div className="font-bold">{row.empathy}</div>
                                {hasData && <div className="text-[10px] text-slate-400">({row.avgEmpathy.toFixed(2)}/5)</div>}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono font-bold text-slate-800">{row.totalPoints}</td>
                              <td className="py-2.5 px-2 text-right font-mono text-slate-600">{row.maxPoints}</td>
                              <td className="py-2.5 px-3 text-right font-mono font-black">
                                {hasData ? (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                                    {row.percentage.toFixed(2)}%
                                  </span>
                                ) : (
                                  <span>0.00%</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Card 3: Table 1 Preview (Columns F–S: Customer Feedback Comments starting at Row 6) */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-2xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <MessageSquare size={16} className="text-emerald-600" />
                  <span>ตารางที่ 2: การตอบสนองต่อความเห็นของลูกค้าทีม CC (คอลัมน์ F–S • เริ่มแถวที่ 6)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  แสดงครบทุกชิ้นงานย่อยที่แบบประเมินถูกตอบกลับ ({feedbackData.commentRows.length} งาน) ข้ามแถวตัวอย่างที่ 5 (<code>E5=&quot;ตัวอย่าง&quot;</code>) และใช้ระบบ Smart Upsert อ้างอิงรหัสงาน (<code>[REF:xxxxxxxx]</code>) โดยไม่เขียนทับคอลัมน์การตอบสนอง (<code>L–S</code>) ที่ทีมงานบันทึกไว้แล้วในชีต
                </p>
              </div>
              <div className="text-xs font-bold text-slate-600 shrink-0">
                รวม {feedbackData.commentRows.length} งานที่ตอบแบบประเมินแล้ว
              </div>
            </div>

            {feedbackData.commentRows.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                ยังไม่มีข้อความข้อเสนอแนะหรือความคิดเห็นเพิ่มเติมในช่วงเวลานี้
              </div>
            ) : (
              <div className="overflow-x-auto -mx-6 px-6">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-900 text-white font-bold text-[10px] uppercase tracking-wider">
                      <th className="py-2.5 px-3 rounded-l-xl">ไตรมาส (F)</th>
                      <th className="py-2.5 px-2 text-center">ลำดับ (G)</th>
                      <th className="py-2.5 px-3">วัน-เวลา (H)</th>
                      <th className="py-2.5 px-3">ประเภทพนักงาน (I)</th>
                      <th className="py-2.5 px-3">ประเภทบริการ (J)</th>
                      <th className="py-2.5 px-3">ความคิดเห็นลูกค้า (K)</th>
                      <th className="py-2.5 px-3">ระดับความเห็น (L)</th>
                      <th className="py-2.5 px-3 rounded-r-xl">หมายเหตุอ้างอิงงาน (S)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {feedbackData.commentRows.map((c) => (
                      <tr key={c.briefId} className="hover:bg-slate-50/80 transition-colors align-top">
                        <td className="py-3 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">{c.quarterTag}</td>
                        <td className="py-3 px-2 text-center font-mono font-bold text-slate-700">{c.seq}</td>
                        <td className="py-3 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">{c.timeStr}</td>
                        <td className="py-3 px-3 text-slate-700 whitespace-nowrap">{c.employeeType}</td>
                        <td className="py-3 px-3 font-semibold text-slate-800 whitespace-nowrap">{c.serviceType}</td>
                        <td className="py-3 px-3 text-slate-900 font-medium min-w-[220px]">{c.comment}</td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              c.feedbackLevel === "คำชมเชย"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {c.feedbackLevel}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-[11px] text-slate-500 min-w-[200px]">{c.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: SETUP GUIDE & APPS SCRIPT                                      */}
      {/* ===================================================================== */}
      {activeTab === "guide" && (
        <div className="space-y-6">
          {/* Connector 1: ALL_KR2026_PROD */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-2xs space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-900 text-white">
                  Connector #1 • ไฟล์ ALL_KR2026_PROD (Data_R &amp; Data_TR)
                </span>
                <h3 className="text-base font-black text-slate-900 mt-1.5">
                  1. ตั้งค่า Webhook URL สำหรับชีต ALL_KR2026_PROD
                </h3>
              </div>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              สำหรับซิงค์ค่า T18R1–T18R8 (ทุกวันศุกร์ 17.00 น.) และ T18TR1–T18TR3 (ทุกสิ้นเดือน 17.00 น.)
            </p>

            <div className="flex gap-2">
              <input
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-mono focus:outline-none focus:border-[#18181B]"
              />
              <button
                onClick={handleSaveWebhookUrl}
                disabled={isSavingUrl || !webhookUrl}
                className="px-5 py-2.5 rounded-xl bg-[#18181B] text-white font-bold text-xs hover:bg-slate-800 disabled:opacity-50 transition-all cursor-pointer"
              >
                {isSavingUrl ? "กำลังบันทึก..." : "บันทึก URL"}
              </button>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-black text-slate-900">
                    Google Apps Script สำหรับไฟล์ ALL_KR2026_PROD
                  </h4>
                  <p className="text-xs text-slate-500">
                    คัดลอกไปวางในไฟล์ ALL_KR2026_PROD &gt; Extensions &gt; Apps Script &gt; Deploy as Web App
                  </p>
                </div>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_TEMPLATE);
                    alert("คัดลอกโค้ด Google Apps Script (ALL_KR2026_PROD) เรียบร้อยแล้ว!");
                  }}
                  className="px-4 py-2 rounded-full bg-slate-900 text-white font-bold text-xs flex items-center gap-1.5 hover:bg-slate-800 transition-all cursor-pointer"
                >
                  <Copy size={13} />
                  <span>คัดลอกสคริปต์ (KR/TR)</span>
                </button>
              </div>

              <pre className="bg-slate-900 text-slate-200 p-4 rounded-2xl text-[11px] font-mono overflow-x-auto max-h-72">
                <code>{GOOGLE_APPS_SCRIPT_TEMPLATE}</code>
              </pre>
            </div>
          </div>

          {/* Connector 2: Customer Feedback 18-CC */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-2xs space-y-4">
            <div>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-700 text-white">
                Connector #2 • ไฟล์ Customer Feedback (ล็อกเฉพาะแท็บ 18-CC)
              </span>
              <h3 className="text-base font-black text-slate-900 mt-1.5">
                2. ตั้งค่า Webhook URL สำหรับชีต Customer Feedback (เฉพาะแท็บ 18-CC)
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed mt-0.5">
                สำหรับซิงค์คะแนนความพึงพอใจ 5 มิติ (คอลัมน์ U–AD) และข้อคิดเห็นลูกค้า (คอลัมน์ F–S เริ่มแถว 6) เข้าเฉพาะแท็บ <strong>18-CC</strong> ทุกสิ้นเดือน เวลา 17.00 น. โดยบันทึก URL ไว้บนฐานข้อมูลกลาง Supabase
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={feedbackWebhookUrl}
                onChange={(e) => setFeedbackWebhookUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec (Web App URL ของไฟล์ Customer Feedback)"
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-mono focus:outline-none focus:border-[#18181B]"
              />
              <button
                onClick={handleSaveFeedbackWebhookUrl}
                disabled={isSavingFeedbackUrl || !feedbackWebhookUrl.trim()}
                className="px-5 py-2.5 rounded-xl bg-emerald-700 text-white font-bold text-xs hover:bg-emerald-800 disabled:opacity-50 transition-all cursor-pointer shrink-0"
              >
                {isSavingFeedbackUrl ? "กำลังบันทึก & ทดสอบ..." : "บันทึก & ทดสอบ URL (18-CC)"}
              </button>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-black text-slate-900">
                    Google Apps Script สำหรับไฟล์ Customer Feedback (Hard-Locked แท็บ 18-CC)
                  </h4>
                  <p className="text-xs text-slate-500">
                    คัดลอกไปวางในไฟล์ &ldquo;ปี 70 quarter-1 Customer Feedback&rdquo; &gt; Extensions &gt; Apps Script &gt; Deploy as Web App
                  </p>
                </div>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(CUSTOMER_FEEDBACK_18CC_APPS_SCRIPT);
                    alert("คัดลอกโค้ด Google Apps Script (ล็อกแท็บ 18-CC) เรียบร้อยแล้ว!");
                  }}
                  className="px-4 py-2 rounded-full bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 hover:bg-emerald-800 transition-all cursor-pointer"
                >
                  <Copy size={13} />
                  <span>คัดลอกสคริปต์ (18-CC)</span>
                </button>
              </div>

              <pre className="bg-slate-900 text-slate-200 p-4 rounded-2xl text-[11px] font-mono overflow-x-auto max-h-72">
                <code>{CUSTOMER_FEEDBACK_18CC_APPS_SCRIPT}</code>
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
