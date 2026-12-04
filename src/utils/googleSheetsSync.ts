/**
 * Google Sheets (R & KR) Synchronization Utility
 * Supports ALL_KR2026_PROD Google Spreadsheet for Team T18
 * 
 * Target Google Sheet URL:
 * https://docs.google.com/spreadsheets/d/1fjfd7oPCqmfARPjf3XDy1QhcwSbQddMA2C1r0GzxjL0/edit
 * - Tab Data_R (gid=1435414436): Weekly every Friday at 17:00 (Cumulative current total per member)
 * - Tab Data_KR (gid=1942308549): Monthly every last day of month at 17:00 (Cumulative current total for team)
 */

import {
  isPmRevenueProject,
  resolvePmRevenueSector,
  isR05CmuOrRspSaveCostTask,
} from '@/utils/okrSettings';
import { getBriefSaveCost } from '@/utils/stats';

export interface TeamMemberConfig {
  memberId: string;       // CC01 - CC12
  code: string;           // AA, WK, IK, ...
  displayName: string;    // จ๊อบ AA, วา WK, ...
  email: string;          // adchanapong@step.cmu.ac.th, ...
  unit: string;
}

export const TEAM_ID = "T18";
export const TARGET_FY = 2570;

export const TEAM_MEMBERS: TeamMemberConfig[] = [
  { memberId: "CC01", code: "AA", displayName: "จ๊อบ AA", email: "adchanapong@step.cmu.ac.th", unit: "management" },
  { memberId: "CC02", code: "WK", displayName: "วา WK", email: "wasita@step.cmu.ac.th", unit: "creative" },
  { memberId: "CC03", code: "IK", displayName: "ก้อง IK", email: "itsara@step.cmu.ac.th", unit: "creative" },
  { memberId: "CC04", code: "RL", displayName: "จอย RL", email: "ratiporn@step.cmu.ac.th", unit: "creative" },
  { memberId: "CC05", code: "AC", displayName: "พิม AC", email: "autcharaporn@step.cmu.ac.th", unit: "creative" },
  { memberId: "CC06", code: "LLP", displayName: "เยียร์ LLP", email: "lalipat@step.cmu.ac.th", unit: "creative" },
  { memberId: "CC07", code: "STK", displayName: "ลูกอิน STK", email: "suthiarpa@step.cmu.ac.th", unit: "content" },
  { memberId: "CC08", code: "MTN", displayName: "นิน MTN", email: "matanin@step.cmu.ac.th", unit: "creative" },
  { memberId: "CC09", code: "CNB", displayName: "โอ๊ต CNB", email: "chonnikarn@step.cmu.ac.th", unit: "pr" },
  { memberId: "CC10", code: "SRL", displayName: "เอ็นจอย SLR", email: "siriluk@step.cmu.ac.th", unit: "content" },
  { memberId: "CC11", code: "KYK", displayName: "แก้ว KYK", email: "kanyakorn@step.cmu.ac.th", unit: "content" },
  { memberId: "CC12", code: "TTY", displayName: "ต้า TTY", email: "thitiya@step.cmu.ac.th", unit: "pr" },
];

export interface RDefinition {
  rId: string;
  name: string;
  unit: string;
  target: number;
  fy: number;
  description: string;
}

export const R_DEFINITIONS: RDefinition[] = [
  {
    rId: "T18R01",
    name: "รายได้ที่มาจากภาคเอกชน (KPI 1 • TR01)",
    unit: "บาท",
    target: 500000,
    fy: 2570,
    description: "รายรับโครงการบริหารจัดการและบริการของทีมจากภาคเอกชน ประจำเดือน"
  },
  {
    rId: "T18R02",
    name: "รายได้ที่มาจากภาครัฐ (KPI 2 • TR01)",
    unit: "บาท",
    target: 9000000,
    fy: 2570,
    description: "รายรับโครงการบริหารจัดการและบริการของทีมจากภาครัฐบาล ประจำเดือน"
  },
  {
    rId: "T18R03",
    name: "รายได้ที่มาจาก มช. (KPI 4 • TR01)",
    unit: "บาท",
    target: 1000000,
    fy: 2570,
    description: "รายรับโครงการบริหารจัดการและบริการของทีมจากมหาวิทยาลัยเชียงใหม่ ประจำเดือน"
  },
  {
    rId: "T18R04",
    name: "รายจ่ายที่ลดลงจากการให้บริการภายใน STeP (KPI 5 • TR02)",
    unit: "บาท",
    target: 4000000,
    fy: 2570,
    description: "มูลค่า Save Cost จากงานบริการภายในองค์กร STeP ประจำเดือน"
  },
  {
    rId: "T18R05",
    name: "รายจ่ายที่ลดลงจากการให้บริการภายใน CMU และ RSP (KPI 5 • TR02)",
    unit: "บาท",
    target: 1000000,
    fy: 2570,
    description: "มูลค่า Save Cost จากงานบริการภายใน CMU และเครือข่าย RSP (รวม NMCO) ประจำเดือน"
  },
  {
    rId: "T18R06",
    name: "กำไรที่มาจากรายได้ที่มาจากภาคเอกชน (KPI 14 • TR03)",
    unit: "บาท",
    target: 100000,
    fy: 2570,
    description: "กำไรสุทธิโครงการบริหารจัดการจากภาคเอกชน ประจำเดือน"
  },
  {
    rId: "T18R07",
    name: "กำไรที่มาจากรายได้ที่มาจากภาครัฐ (KPI 14 • TR03)",
    unit: "บาท",
    target: 300000,
    fy: 2570,
    description: "กำไรสุทธิโครงการบริหารจัดการจากภาครัฐ ประจำเดือน"
  },
  {
    rId: "T18R08",
    name: "กำไรที่มาจากรายได้ที่มาจาก มช. (KPI 14 • TR03)",
    unit: "บาท",
    target: 100000,
    fy: 2570,
    description: "กำไรสุทธิโครงการบริหารจัดการจากมหาวิทยาลัยเชียงใหม่ ประจำเดือน"
  }
];

export interface KRDefinition {
  krId: string;
  name: string;
  unit: string;
  target: number;
  fy: number;
  description: string;
}

export const KR_DEFINITIONS: KRDefinition[] = [
  {
    krId: "T18TR01",
    name: "รายได้ที่มาจากการให้บริการของทีม (KPI 1, 2, 4)",
    unit: "บาท",
    target: 10500000,
    fy: 2570,
    description: "รายรับรวมจากการให้บริการของทีมประจำเดือน (R01 + R02 + R03)"
  },
  {
    krId: "T18TR02",
    name: "รายจ่ายที่ลดลงจากการให้บริการของทีม (KPI 5)",
    unit: "บาท",
    target: 5000000,
    fy: 2570,
    description: "มูลค่ารายจ่ายที่ลดลงรวมจากการให้บริการของทีมประจำเดือน (R04 + R05)"
  },
  {
    krId: "T18TR03",
    name: "กำไรที่มาจากการให้บริการของทีม (KPI 14 กำไร/คน)",
    unit: "บาท",
    target: 500000,
    fy: 2570,
    description: "กำไรสุทธิรวมจากการให้บริการของทีมประจำเดือน (R06 + R07 + R08)"
  }
];

export interface SheetDataRRow {
  month: string;       // e.g. "SEP"
  week: string;        // e.g. "W4"
  teamId: string;      // "T18"
  memberId: string;    // "CC01" - "CC12"
  rId: string;         // "T18R1" - "T18R9"
  value: number;       // Current cumulative total or 0
  timestamp: string;   // e.g. "9/23/2026 17:00:00"
  updatedBy: string;   // e.g. "adchanapong@step.cmu.ac.th"
  fy: number;          // 2570
}

export interface SheetDataKRRow {
  month: string;       // e.g. "SEP"
  teamId: string;      // "T18"
  krId: string;        // "T18KR1" - "T18KR4"
  value: number;       // Current cumulative total or 0
  timestamp: string;   // e.g. "9/30/2026 17:00:00"
  updatedBy: string;   // e.g. "adchanapong@step.cmu.ac.th"
  fy: number;          // 2570
  reference: string;   // e.g. "รายงานผลการดำเนินงาน CC TEAM ประจำเดือน SEP 2570"
}

// -------------------------------------------------------------
// Date Formatting Helpers
// -------------------------------------------------------------

const MONTH_NAMES = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

export function getMonthCode(date: Date = new Date()): string {
  return MONTH_NAMES[date.getMonth()];
}

export function getWeekCode(date: Date = new Date()): string {
  const day = date.getDate();
  const weekNum = Math.min(5, Math.ceil(day / 7));
  return `W${weekNum}`;
}

export function getFiscalYear(date: Date = new Date()): number {
  // Standard Fiscal Year for CC System is 2570 (October 2569 - September 2570 / 2026-2027)
  const month = date.getMonth();
  const yearCE = date.getFullYear();
  const fyCE = month >= 9 ? yearCE + 1 : yearCE;
  const calculatedFY = fyCE + 543;
  return Math.max(TARGET_FY, calculatedFY);
}

export function formatTimestamp(date: Date = new Date()): string {
  // Format matching ALL_KR2026_PROD: M/D/YYYY (no time)
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const y = date.getFullYear();
  return `${m}/${d}/${y}`;
}

// -------------------------------------------------------------
// Computation Engine: Calculate R (Individual) & KR (Team)
// -------------------------------------------------------------

/**
 * ตรวจสอบว่าภารกิจหรือผลงานนี้เกิดขึ้นและแล้วเสร็จในเดือนเป้าหมาย (asOfDate) หรือไม่
 * ตามกฎเหล็ก: คิดเฉพาะข้อมูลของเดือนนั้นๆ เท่านั้น ไม่รวมสะสมข้ามเดือน
 */
export function isTaskInTargetMonth(task: any, asOfDate: Date = new Date()): boolean {
  if (!task) return false;

  // แปลง asOfDate เป็นเวลาตามเขตประเทศไทย (Asia/Bangkok)
  const asOfBkk = new Date(asOfDate.toLocaleString("en-US", { timeZone: "Asia/Bangkok" }));
  const targetYear = asOfBkk.getFullYear();
  const targetMonth = asOfBkk.getMonth(); // 0 to 11

  // สำหรับงานที่เสร็จสิ้น ใช้วันที่ส่งมอบ/เสร็จสิ้นจริงเป็นเกณฑ์สูงสุด
  let dateRaw: string | number | null = 
    task.completed_at || 
    task.details?.completed_at || 
    task.details?.delivery_date;

  if (!dateRaw && task.status === "completed" && task.updated_at) {
    dateRaw = task.updated_at;
  }

  // หากไม่มี timestamp การเสร็จสิ้น ให้ใช้ deadline หรือ created_at
  if (!dateRaw) {
    dateRaw = task.deadline || task.created_at;
  }

  if (!dateRaw) return false;

  const d = new Date(dateRaw);
  if (isNaN(d.getTime())) return false;

  const taskBkk = new Date(d.toLocaleString("en-US", { timeZone: "Asia/Bangkok" }));
  return taskBkk.getFullYear() === targetYear && taskBkk.getMonth() === targetMonth;
}

export function calculateAllRRows(
  tasks: any[] = [],
  assignees: any[] = [],
  asOfDate: Date = new Date(),
  updatedBy: string = "adchanapong@step.cmu.ac.th"
): SheetDataRRow[] {
  const month = getMonthCode(asOfDate);
  const week = getWeekCode(asOfDate);
  const fy = getFiscalYear(asOfDate);
  const timestamp = formatTimestamp(asOfDate);

  const rows: SheetDataRRow[] = [];
  const validTasks = (tasks || []).filter(
    t => t && t.status !== "purged" && !t.details?.is_deleted && !t.details?.is_permanently_deleted && !t.details?.is_test && t.status !== "cancelled"
  );

  // Match tasks for each of the 12 members
  for (const member of TEAM_MEMBERS) {
    const dbAssignee = assignees.find(a => 
      (a.email && member.email && a.email.toLowerCase().trim() === member.email.toLowerCase().trim()) ||
      a.id === member.memberId || 
      (a.name && (a.name.includes(member.code) || a.name.includes(member.displayName)))
    );
    const targetAssigneeId = dbAssignee ? dbAssignee.id : null;

    // Filter member's completed tasks strictly belonging to this target month
    const completedTasks = validTasks.filter(t => {
      if (!t || t.status !== "completed") return false;
      if (!isTaskInTargetMonth(t, asOfDate)) return false;
      const isOwner = targetAssigneeId ? t.assignee_id === targetAssigneeId : false;
      const isNameOwner = t.assignee_name && (t.assignee_name.includes(member.code) || t.assignee_name.includes(member.displayName));
      const isAssistant = Array.isArray(t.details?.assistants) && t.details.assistants.some((ast: any) => 
        (targetAssigneeId && ast.assignee_id === targetAssigneeId) ||
        (ast.name && ast.name.includes(member.code))
      );
      return isOwner || isNameOwner || isAssistant;
    });

    const valuesMap: Record<string, number> = {
      T18R01: 0,
      T18R02: 0,
      T18R03: 0,
      T18R04: 0,
      T18R05: 0,
      T18R06: 0,
      T18R07: 0,
      T18R08: 0,
    };

    completedTasks.forEach(t => {
      const details = t.details || {};
      const isOwner = targetAssigneeId
        ? t.assignee_id === targetAssigneeId
        : Boolean(t.assignee_name && (t.assignee_name.includes(member.code) || t.assignee_name.includes(member.displayName)));
      const assistants = (details.assistants || []).filter((a: any) => (a.assignee_id || a.name) && Number(a.percentage) > 0);

      let sharePct = 100;
      if (assistants.length > 0) {
        if (isOwner) {
          const totalAst = assistants.reduce((s: number, a: any) => s + (Number(a.percentage) || 0), 0);
          sharePct = Math.max(0, 100 - totalAst);
        } else {
          const ast = assistants.find((a: any) =>
            (targetAssigneeId && a.assignee_id === targetAssigneeId) ||
            (a.name && a.name.includes(member.code))
          );
          sharePct = Number(ast?.percentage) || 0;
        }
      } else if (!isOwner) {
        sharePct = 0;
      }

      if (sharePct <= 0) return;

      if (isPmRevenueProject(t)) {
        const rev = Math.max(0, Number(details.revenue) || 0);
        const cost = Math.max(0, Number(details.cost) || 0);
        const profit = details.profit !== undefined && details.profit !== null && details.profit !== ""
          ? Math.max(0, Number(details.profit))
          : Math.max(0, rev - cost);
        const revShare = Math.round((rev * sharePct) / 100);
        const profShare = Math.round((profit * sharePct) / 100);
        const sector = resolvePmRevenueSector(t);

        if (sector === "private") {
          valuesMap.T18R01 += revShare;
          valuesMap.T18R06 += profShare;
        } else if (sector === "cmu") {
          valuesMap.T18R03 += revShare;
          valuesMap.T18R08 += profShare;
        } else {
          valuesMap.T18R02 += revShare;
          valuesMap.T18R07 += profShare;
        }
      } else {
        const saveCost = getBriefSaveCost(t);
        const saveShare = Math.round((saveCost * sharePct) / 100);
        if (isR05CmuOrRspSaveCostTask(t)) {
          valuesMap.T18R05 += saveShare;
        } else {
          valuesMap.T18R04 += saveShare;
        }
      }
    });

    // Push 8 rows (R01-R08) for this member
    for (const rDef of R_DEFINITIONS) {
      rows.push({
        month,
        week,
        teamId: TEAM_ID,
        memberId: member.memberId,
        rId: rDef.rId,
        value: valuesMap[rDef.rId] ?? 0,
        timestamp,
        updatedBy: member.email || updatedBy,
        fy,
      });
    }
  }

  return rows;
}

export function calculateAllKRRows(
  tasks: any[] = [],
  asOfDate: Date = new Date(),
  updatedBy: string = "adchanapong@step.cmu.ac.th"
): SheetDataKRRow[] {
  const month = getMonthCode(asOfDate);
  const fy = getFiscalYear(asOfDate);
  const timestamp = formatTimestamp(asOfDate);
  const validTasks = (tasks || []).filter(
    t => t && t.status !== "purged" && !t.details?.is_deleted && !t.details?.is_permanently_deleted && !t.details?.is_test && t.status !== "cancelled"
  );

  // กรองเฉพาะงานที่ส่งมอบสำเร็จในเดือนเป้าหมาย (asOfDate) เท่านั้น
  const completedTasks = validTasks.filter(t => t.status === "completed" && isTaskInTargetMonth(t, asOfDate));

  let tr01Revenue = 0;
  let tr02SaveCost = 0;
  let tr03Profit = 0;

  for (const t of completedTasks) {
    const details = t.details || {};
    if (isPmRevenueProject(t)) {
      const rev = Math.max(0, Number(details.revenue) || 0);
      const cost = Math.max(0, Number(details.cost) || 0);
      const profit = details.profit !== undefined && details.profit !== null && details.profit !== ""
        ? Math.max(0, Number(details.profit))
        : Math.max(0, rev - cost);
      tr01Revenue += rev;
      tr03Profit += profit;
    } else {
      tr02SaveCost += getBriefSaveCost(t);
    }
  }

  const valuesMap: Record<string, { value: number; ref: string }> = {
    T18TR01: {
      value: tr01Revenue,
      ref: `รายได้ที่มาจากการให้บริการของทีม CC ประจำเดือน ${month} ${fy} (R01+R02+R03: ฿${tr01Revenue.toLocaleString()})`
    },
    T18TR02: {
      value: tr02SaveCost,
      ref: `รายจ่ายที่ลดลงจากการให้บริการของทีม CC ประจำเดือน ${month} ${fy} (R04+R05: ฿${tr02SaveCost.toLocaleString()})`
    },
    T18TR03: {
      value: tr03Profit,
      ref: `กำไรที่มาจากการให้บริการของทีม CC ประจำเดือน ${month} ${fy} (R06+R07+R08: ฿${tr03Profit.toLocaleString()})`
    }
  };

  return KR_DEFINITIONS.map(krDef => ({
    month,
    teamId: TEAM_ID,
    krId: krDef.krId,
    value: valuesMap[krDef.krId]?.value ?? 0,
    timestamp,
    updatedBy,
    fy,
    reference: valuesMap[krDef.krId]?.ref ?? ""
  }));
}

// -------------------------------------------------------------
// Formatters for Google Sheet Paste (TSV) & Download (CSV)
// -------------------------------------------------------------

export function rRowsToTSV(rows: SheetDataRRow[]): string {
  // Google Sheets Tab-Separated Values (no header row for direct paste at the bottom)
  return rows
    .map(r => `${r.month}\t${r.week}\t${r.teamId}\t${r.memberId}\t${r.rId}\t${r.value}\t${r.timestamp}\t${r.updatedBy}\t${r.fy}`)
    .join('\n');
}

export function rRowsToCSV(rows: SheetDataRRow[]): string {
  const header = "Month,Week,TeamID,MemberID,R_ID,Value,Timestamp,UpdatedBy,FY";
  const lines = rows.map(r => 
    `"${r.month}","${r.week}","${r.teamId}","${r.memberId}","${r.rId}",${r.value},"${r.timestamp}","${r.updatedBy}",${r.fy}`
  );
  return [header, ...lines].join('\n');
}

export function krRowsToTSV(rows: SheetDataKRRow[]): string {
  return rows
    .map(r => `${r.month}\t${r.teamId}\t${r.krId}\t${r.value}\t${r.timestamp}\t${r.updatedBy}\t${r.fy}\t${r.reference.replace(/\t/g, ' ')}`)
    .join('\n');
}

export function krRowsToCSV(rows: SheetDataKRRow[]): string {
  const header = "Month,TeamID,KR_ID,Value,Timestamp,UpdatedBy,FY,Reference";
  const lines = rows.map(r => 
    `"${r.month}","${r.teamId}","${r.krId}",${r.value},"${r.timestamp}","${r.updatedBy}",${r.fy},"${r.reference.replace(/"/g, '""')}"`
  );
  return [header, ...lines].join('\n');
}

// -------------------------------------------------------------
// Ready-to-deploy Google Apps Script Code
// -------------------------------------------------------------

export const GOOGLE_APPS_SCRIPT_TEMPLATE = `/**
 * Google Apps Script Web App for ALL_KR2026_PROD
 * Spreadsheet ID: 1fjfd7oPCqmfARPjf3XDy1QhcwSbQddMA2C1r0GzxjL0
 * 
 * Features:
 * - Smart Upsert: Updates existing rows in-place by Primary Key (ZERO DUPLICATES!)
 * - Script Lock: Prevents simultaneous writes and race conditions
 * - Deduplicate Tool: Run 'deduplicateSheets()' in Apps Script to clean past duplicates
 * 
 * Instructions:
 * 1. Open your Google Sheet
 * 2. Click Extensions > Apps Script
 * 3. Replace all code with this script
 * 4. Click Deploy > Manage Deployments > Edit (or New Deployment)
 * 5. Select type: "Web app"
 * 6. Set Description: "CC System Sync Webhook (Anti-Duplicate Upsert)"
 * 7. Set "Execute as": "Me"
 * 8. Set "Who has access": "Anyone"
 * 9. Click Deploy and copy the Web App URL into CC System!
 */

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000); // Wait up to 30s
  } catch (t) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Script lock timeout" }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  try {
    var raw = e.postData.contents;
    var payload = JSON.parse(raw);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    
    // ------------------------------------------------------------------
    // 1. Data_R (Weekly 9 metrics per member) - Composite Key: Month_Week_TeamID_MemberID_R_ID
    // ------------------------------------------------------------------
    if (payload.type === "Data_R") {
      var sheet = ss.getSheetByName("Data_R");
      if (!sheet) {
        return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Sheet Data_R not found" }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var rows = payload.rows || [];
      var lastRow = sheet.getLastRow();
      
      // Index existing rows
      var existingMap = {};
      if (lastRow > 1) {
        var existingData = sheet.getRange(2, 1, lastRow - 1, 5).getValues();
        for (var i = 0; i < existingData.length; i++) {
          var k = String(existingData[i][0]).trim() + "_" + 
                  String(existingData[i][1]).trim() + "_" + 
                  String(existingData[i][2]).trim() + "_" + 
                  String(existingData[i][3]).trim() + "_" + 
                  String(existingData[i][4]).trim();
          existingMap[k] = i + 2; // 1-indexed row in sheet
        }
      }

      var rowsToAppend = [];
      var updatedCount = 0;

      for (var j = 0; j < rows.length; j++) {
        var r = rows[j];
        var rowKey = String(r.month).trim() + "_" + 
                     String(r.week).trim() + "_" + 
                     String(r.teamId).trim() + "_" + 
                     String(r.memberId).trim() + "_" + 
                     String(r.rId).trim();

        if (existingMap[rowKey]) {
          // Row already exists! Update in-place (Value, Timestamp, UpdatedBy, FY)
          var targetRow = existingMap[rowKey];
          sheet.getRange(targetRow, 6, 1, 4).setValues([[r.value, r.timestamp, r.updatedBy, r.fy]]);
          updatedCount++;
        } else {
          // New row to append
          rowsToAppend.push([r.month, r.week, r.teamId, r.memberId, r.rId, r.value, r.timestamp, r.updatedBy, r.fy]);
        }
      }

      if (rowsToAppend.length > 0) {
        var startRow = sheet.getLastRow() + 1;
        sheet.getRange(startRow, 1, rowsToAppend.length, 9).setValues(rowsToAppend);
      }

      return ContentService.createTextOutput(JSON.stringify({ 
        status: "success", 
        type: "Data_R", 
        inserted: rowsToAppend.length, 
        updated: updatedCount,
        total: rows.length
      })).setMimeType(ContentService.MimeType.JSON);
    }
    
    // ------------------------------------------------------------------
    // 2. Data_KR (Monthly 4 metrics for team) - Composite Key: Month_TeamID_KR_ID
    // ------------------------------------------------------------------
    if (payload.type === "Data_KR") {
      var sheet = ss.getSheetByName("Data_KR");
      if (!sheet) {
        return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Sheet Data_KR not found" }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var rows = payload.rows || [];
      var lastRow = sheet.getLastRow();
      
      // Index existing rows
      var existingMap = {};
      if (lastRow > 1) {
        var existingData = sheet.getRange(2, 1, lastRow - 1, 3).getValues();
        for (var i = 0; i < existingData.length; i++) {
          var k = String(existingData[i][0]).trim() + "_" + 
                  String(existingData[i][1]).trim() + "_" + 
                  String(existingData[i][2]).trim();
          existingMap[k] = i + 2;
        }
      }

      var rowsToAppend = [];
      var updatedCount = 0;

      for (var j = 0; j < rows.length; j++) {
        var r = rows[j];
        var rowKey = String(r.month).trim() + "_" + 
                     String(r.teamId).trim() + "_" + 
                     String(r.krId).trim();

        if (existingMap[rowKey]) {
          // Row already exists! Update in-place (Value, Timestamp, UpdatedBy, FY, Reference)
          var targetRow = existingMap[rowKey];
          sheet.getRange(targetRow, 4, 1, 5).setValues([[r.value, r.timestamp, r.updatedBy, r.fy, r.reference || ""]]);
          updatedCount++;
        } else {
          // New row to append
          rowsToAppend.push([r.month, r.teamId, r.krId, r.value, r.timestamp, r.updatedBy, r.fy, r.reference || ""]);
        }
      }

      if (rowsToAppend.length > 0) {
        var startRow = sheet.getLastRow() + 1;
        sheet.getRange(startRow, 1, rowsToAppend.length, 8).setValues(rowsToAppend);
      }

      return ContentService.createTextOutput(JSON.stringify({ 
        status: "success", 
        type: "Data_KR", 
        inserted: rowsToAppend.length, 
        updated: updatedCount,
        total: rows.length
      })).setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unknown payload type" }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  return ContentService.createTextOutput(JSON.stringify({
    status: "online",
    system: "CC TEAM Google Sheet Sync Connector",
    spreadsheet: "ALL_KR2026_PROD",
    mode: "Smart Upsert (Anti-Duplicate Enabled)",
    time: new Date().toISOString()
  })).setMimeType(ContentService.MimeType.JSON);
}

/**
 * ฟังก์ชันทำความสะอาดข้อมูลซ้ำซ้อนในชีต Data_R และ Data_KR
 * (เลือกฟังก์ชันนี้แล้วกดปุ่ม Run ได้เลยในหน้า Apps Script)
 */
function deduplicateSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  
  // 1. ทำความสะอาด Data_R
  var sheetR = ss.getSheetByName("Data_R");
  if (sheetR) {
    var lastRowR = sheetR.getLastRow();
    if (lastRowR > 1) {
      var allDataR = sheetR.getRange(2, 1, lastRowR - 1, 9).getValues();
      var seenR = {};
      var uniqueDataR = [];
      // วนลูปจากล่างขึ้นบนเพื่อเก็บแถวล่าสุดไว้
      for (var i = allDataR.length - 1; i >= 0; i--) {
        var r = allDataR[i];
        var k = String(r[0]).trim() + "_" + String(r[1]).trim() + "_" + String(r[2]).trim() + "_" + String(r[3]).trim() + "_" + String(r[4]).trim();
        if (k !== "____" && !seenR[k]) {
          seenR[k] = true;
          uniqueDataR.unshift(r);
        }
      }
      sheetR.getRange(2, 1, lastRowR - 1, 9).clearContent();
      if (uniqueDataR.length > 0) {
        sheetR.getRange(2, 1, uniqueDataR.length, 9).setValues(uniqueDataR);
      }
      Logger.log("Data_R ล้างข้อมูลซ้ำเรียบร้อย: เหลือ " + uniqueDataR.length + " แถวจากเดิม " + allDataR.length);
    }
  }

  // 2. ทำความสะอาด Data_KR
  var sheetKR = ss.getSheetByName("Data_KR");
  if (sheetKR) {
    var lastRowKR = sheetKR.getLastRow();
    if (lastRowKR > 1) {
      var allDataKR = sheetKR.getRange(2, 1, lastRowKR - 1, 8).getValues();
      var seenKR = {};
      var uniqueDataKR = [];
      for (var j = allDataKR.length - 1; j >= 0; j--) {
        var kr = allDataKR[j];
        var kk = String(kr[0]).trim() + "_" + String(kr[1]).trim() + "_" + String(kr[2]).trim();
        if (kk !== "__" && !seenKR[kk]) {
          seenKR[kk] = true;
          uniqueDataKR.unshift(kr);
        }
      }
      sheetKR.getRange(2, 1, lastRowKR - 1, 8).clearContent();
      if (uniqueDataKR.length > 0) {
        sheetKR.getRange(2, 1, uniqueDataKR.length, 8).setValues(uniqueDataKR);
      }
      Logger.log("Data_KR ล้างข้อมูลซ้ำเรียบร้อย: เหลือ " + uniqueDataKR.length + " แถวจากเดิม " + allDataKR.length);
    }
  }
}
`;
