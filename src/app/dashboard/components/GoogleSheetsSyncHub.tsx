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

interface GoogleSheetsSyncHubProps {
  tasks?: any[];
  assignees?: any[];
}

export default function GoogleSheetsSyncHub({ tasks = [], assignees = [] }: GoogleSheetsSyncHubProps) {
  const [activeTab, setActiveTab] = useState<"R" | "KR" | "guide">("R");
  const [isSyncing, setIsSyncing] = useState(false);
  const [isBackfilling, setIsBackfilling] = useState(false);
  const [syncStatus, setSyncStatus] = useState<{ success?: boolean; message?: string; syncedAt?: string } | null>(null);
  const [copiedType, setCopiedType] = useState<string | null>(null);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [isSavingUrl, setIsSavingUrl] = useState(false);

  // Month selector for monthly reporting
  const monthOptions = useMemo(() => {
    const list = [];
    const base = new Date();
    for (let i = 0; i < 12; i++) {
      const d = new Date(base.getFullYear(), base.getMonth() - i, 15, 12, 0, 0);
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

  useEffect(() => {
    const saved = localStorage.getItem("cc_google_sheets_webhook_url");
    if (saved) setWebhookUrl(saved);
  }, []);

  const handleSaveWebhookUrl = () => {
    setIsSavingUrl(true);
    localStorage.setItem("cc_google_sheets_webhook_url", webhookUrl.trim());
    setTimeout(() => {
      setIsSavingUrl(false);
      alert("บันทึก Google Apps Script Webhook URL เรียบร้อยแล้ว!");
    }, 400);
  };

  const handleCopyTSV = (type: "R" | "KR") => {
    const text = type === "R" ? rRowsToTSV(rRows) : krRowsToTSV(krRows);
    navigator.clipboard.writeText(text);
    setCopiedType(type);
    setTimeout(() => setCopiedType(null), 2500);
  };

  const handleDownloadCSV = (type: "R" | "KR") => {
    const csv = type === "R" ? rRowsToCSV(rRows) : krRowsToCSV(krRows);
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `CC_Team_T18_${type}_Data_${currentMonth}_FY${currentFY}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleTriggerSync = async (type: "R" | "KR" | "both") => {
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
        }),
      });
      const data = await res.json();
      if (data.status === "success") {
        setSyncStatus({
          success: true,
          message: `นำส่งข้อมูลเฉพาะเดือน ${currentMonth} (FY${currentFY}) สำเร็จ! ซิงค์ทั้ง Data_R (T18R1–T18R8 แบบรายสัปดาห์ไม่ซ้ำซ้อน) และ Data_KR (T18TR1–T18TR3) โดยผลรวม R ทุกคนตรงกับ TR 100%`,
          syncedAt: new Date().toLocaleTimeString("th-TH"),
        });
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
                Team T18 • ALL_KR2026_PROD
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                ระบบนำส่งอัตโนมัติเปิดใช้งาน (T18R1–T18R8 &amp; T18TR1–T18TR3)
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-2">
              ระบบเชื่อมโยงและนำส่งข้อมูล Google Sheet (T18R1–T18R8 &amp; T18TR1–T18TR3)
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-3xl">
              คำนวณเฉพาะผลงานที่ส่งมอบสำเร็จในแต่ละเดือนแบบแยกสัปดาห์ไม่ซ้ำซ้อน (W1–W4) โอนค่า R ของ STK เข้า CC07 (เตนท์ TC) ทั้งหมด และรับประกันผลรวม R ของสมาชิกทั้ง 12 คนเท่ากับค่า TR ของทีม 100% ทุกบาท
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href="https://docs.google.com/spreadsheets/d/1fjfd7oPCqmfARPjf3XDy1QhcwSbQddMA2C1r0GzxjL0/edit"
              target="_blank"
              rel="noreferrer"
              className="px-4 py-2.5 rounded-full border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-100 flex items-center gap-1.5 transition-all shadow-2xs"
            >
              <ExternalLink size={14} />
              <span>เปิด Google Sheet</span>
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
          </div>
        </div>

        {/* 3 Metric Summary Pill Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6">
          <div className="bg-slate-50/80 rounded-2xl p-4 border border-slate-200/80">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider">
              <Clock size={14} className="text-amber-600" />
              <span>รอบนำส่งค่า T18R1–T18R8 (Data_R)</span>
            </div>
            <div className="text-lg font-black text-slate-900 mt-1">ทุกวันศุกร์ เวลา 17.00 น.</div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              เดือน <strong>{currentMonth} (FY{currentFY})</strong> • {rRows.length} แถวรายสัปดาห์ (รวมค่า 0 ครบ 96 แถว/สัปดาห์ ไม่เบิ้ลยอด)
            </p>
          </div>

          <div className="bg-slate-50/80 rounded-2xl p-4 border border-slate-200/80">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider">
              <Clock size={14} className="text-emerald-600" />
              <span>รอบนำส่งค่า T18TR1–T18TR3 (Data_TR)</span>
            </div>
            <div className="text-lg font-black text-slate-900 mt-1">ทุกสิ้นเดือน เวลา 17.00 น.</div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              รวมผลงานเดือน <strong>{currentMonth}</strong>: <strong>฿{((monthlyMatrix.trTotals.T18TR1 || 0) + (monthlyMatrix.trTotals.T18TR2 || 0) + (monthlyMatrix.trTotals.T18TR3 || 0)).toLocaleString()}</strong> ({monthlyMatrix.completedTaskCount} งานเสร็จ)
            </p>
          </div>

          <div className="bg-slate-50/80 rounded-2xl p-4 border border-slate-200/80">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider">
              <Mail size={14} className="text-blue-600" />
              <span>ความถูกต้องของรหัส &amp; ยอดรวม</span>
            </div>
            <div className="text-lg font-black text-emerald-700 mt-1">SUM(R 12 คน) = TR 100%</div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              CC01–CC12 ตรงชีต Settings_Members (โอน STK ➔ CC07 เตนท์ TC ครบถ้วน)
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
              <div className="text-xs font-bold text-slate-900 flex items-center gap-2">
                <span>เลือกเดือนที่ต้องการดู / นำส่ง Google Sheet (เฉพาะเดือนที่เลือกเท่านั้น)</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                  ไม่สะสมข้ามเดือน &amp; ไม่เบิ้ลรายสัปดาห์
                </span>
              </div>
              <div className="text-[11px] text-slate-500">
                คำนวณเฉพาะงานที่ส่งมอบสำเร็จในเดือน {currentMonth} ({monthlyMatrix.completedTaskCount} งาน) แบ่งตามสัปดาห์ W1–W4 แบบไม่ซ้ำซ้อน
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
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab("R")}
            className={`px-5 py-2.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === "R"
                ? "bg-[#18181B] text-white shadow-xs"
                : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
            }`}
          >
            <UserCheck size={14} />
            <span>1. ค่า T18R1–T18R8 รายบุคคล (Data_R • {rRows.length} แถวสัปดาห์)</span>
          </button>

          <button
            onClick={() => setActiveTab("KR")}
            className={`px-5 py-2.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === "KR"
                ? "bg-[#18181B] text-white shadow-xs"
                : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
            }`}
          >
            <Users size={14} />
            <span>2. ค่า T18TR1–T18TR3 รายทีม (Data_TR • {krRows.length} ตัวชี้วัด)</span>
          </button>

          <button
            onClick={() => setActiveTab("guide")}
            className={`px-5 py-2.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === "guide"
                ? "bg-[#18181B] text-white shadow-xs"
                : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
            }`}
          >
            <Code2 size={14} />
            <span>3. คู่มือ &amp; Webhook Script</span>
          </button>
        </div>

        {activeTab !== "guide" && (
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
      {/* TAB 3: SETUP GUIDE & APPS SCRIPT                                      */}
      {/* ===================================================================== */}
      {activeTab === "guide" && (
        <div className="space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-2xs space-y-4">
            <h3 className="text-base font-black text-slate-900">
              ตั้งค่า Google Apps Script Webhook URL
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              เมื่อคุณนำสคริปต์ด้านล่างไป Deploy เป็น Web App ใน Google Sheet แล้ว ให้นำ URL ที่ได้มาใส่ในช่องนี้ เพื่อให้ระบบสามารถส่งข้อมูลเข้าชีตได้โดยตรงโดยไม่ต้องเปิดหน้าเว็บ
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
          </div>

          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  Google Apps Script (โค้ดเชื่อมต่อสำเร็จรูป)
                </h3>
                <p className="text-xs text-slate-500">
                  คัดลอกโค้ดนี้ไปวางใน Google Sheet &gt; Extensions &gt; Apps Script &gt; Deploy as Web App
                </p>
              </div>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_TEMPLATE);
                  alert("คัดลอกโค้ด Google Apps Script เรียบร้อยแล้ว!");
                }}
                className="px-4 py-2 rounded-full bg-slate-900 text-white font-bold text-xs flex items-center gap-1.5 hover:bg-slate-800 transition-all cursor-pointer"
              >
                <Copy size={13} />
                <span>คัดลอกสคริปต์</span>
              </button>
            </div>

            <pre className="bg-slate-900 text-slate-200 p-4 rounded-2xl text-[11px] font-mono overflow-x-auto max-h-96">
              <code>{GOOGLE_APPS_SCRIPT_TEMPLATE}</code>
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
