/**
 * Google Sheets (R & TR/KR) Synchronization Utility
 * Supports ALL_KR2026_PROD Google Spreadsheet for Team T18 (CC TEAM)
 *
 * Target Google Sheet URL:
 * https://docs.google.com/spreadsheets/d/1fjfd7oPCqmfARPjf3XDy1QhcwSbQddMA2C1r0GzxjL0/edit
 * - Settings_Teams   (gid=1936899980): T18 = CC
 * - Settings_Members (gid=90348230):   CC01..CC12 (CC07 = TC; all historical/current STK values transfer 100% to CC07 TC)
 * - Settings_R       (gid=420771824):  T18R1..T18R8 (NO leading zero)
 * - Settings_KR      (gid=1966485521): T18TR1..T18TR3 (NO leading zero)
 * - Data_R           (gid=1435414436): Strictly non-overlapping weekly buckets (W1..W4) within each month
 * - Data_KR          (gid=1942308549): Monthly team totals (T18TR1..T18TR3) strictly matching SUM(Data_R) of that month
 */

import {
  computeTaskGoalBreakdown,
  RCode,
} from "@/utils/okrSettings";

export interface TeamMemberConfig {
  memberId: string;        // CC01 - CC12 (matches Settings_Members gid=90348230 exactly)
  code: string;            // AA, WK, IK, RL, AC, LLP, TC, MTN, CNB, SRL, KYK, TTY
  displayName: string;     // จ๊อบ AA, วา WK, ...
  email: string;           // adchanapong@step.cmu.ac.th, ...
  unit: string;
  primaryUuid?: string;    // Canonical Supabase assignees.id
  aliasUuids?: string[];   // Transferred/historical UUIDs (e.g. STK -> CC07 TC)
  aliasCodes?: string[];   // Transferred/alternate codes (e.g. STK, ลูกอิน -> CC07; SLR -> CC10)
  aliasEmails?: string[];  // Transferred/historical emails
}

export const GOOGLE_SHEET_ID = "1fjfd7oPCqmfARPjf3XDy1QhcwSbQddMA2C1r0GzxjL0";
export const DATA_R_GID = "1435414436";
export const DATA_KR_GID = "1942308549";

export const TEAM_ID = "T18";
export const TARGET_FY = 2570;

/**
 * Official 12 members matching Settings_Members (gid=90348230) 100%.
 * Rule #1: All R values of STK (ลูกอิน STK, b04669b5-6e86-4629-9e66-57d464881653)
 * transfer 100% to TC (เตนท์ TC) under memberId CC07.
 */
export const TEAM_MEMBERS: TeamMemberConfig[] = [
  {
    memberId: "CC01",
    code: "AA",
    displayName: "จ๊อบ AA",
    email: "adchanapong@step.cmu.ac.th",
    unit: "management",
    primaryUuid: "18c2cc99-e677-43fd-bbaf-fcb83e23210e",
  },
  {
    memberId: "CC02",
    code: "WK",
    displayName: "วา WK",
    email: "wasita@step.cmu.ac.th",
    unit: "creative",
    primaryUuid: "daca31a4-5efd-475e-80ee-b9f38dd381cb",
  },
  {
    memberId: "CC03",
    code: "IK",
    displayName: "ก้อง IK",
    email: "itsara@step.cmu.ac.th",
    unit: "creative",
    primaryUuid: "fa87becd-45b3-4590-b381-ded430ce7975",
  },
  {
    memberId: "CC04",
    code: "RL",
    displayName: "จอย RL",
    email: "ratiporn@step.cmu.ac.th",
    unit: "creative",
    primaryUuid: "d99de87a-eb50-4383-a050-1f24a52b4620",
  },
  {
    memberId: "CC05",
    code: "AC",
    displayName: "พิม AC",
    email: "autcharaporn@step.cmu.ac.th",
    unit: "creative",
    primaryUuid: "47adfbc2-8d0e-4dc7-87ad-98895be82026",
  },
  {
    memberId: "CC06",
    code: "LLP",
    displayName: "เยียร์ LLP",
    email: "lalipat@step.cmu.ac.th",
    unit: "creative",
    primaryUuid: "7800682c-8aed-45cf-ab31-45473fd16e3d",
  },
  {
    memberId: "CC07",
    code: "TC",
    displayName: "เตนท์ TC",
    email: "thanchanok@step.cmu.ac.th",
    unit: "pr",
    primaryUuid: "2971fb2a-26b3-41ce-a595-c27cfe4a3f41",
    aliasUuids: ["b04669b5-6e86-4629-9e66-57d464881653"],
    aliasCodes: ["STK", "ลูกอิน"],
    aliasEmails: ["suthiarpa@step.cmu.ac.th"],
  },
  {
    memberId: "CC08",
    code: "MTN",
    displayName: "นิน MTN",
    email: "matanin@step.cmu.ac.th",
    unit: "creative",
    primaryUuid: "82faa669-a2b6-4497-88cf-8556a867176f",
  },
  {
    memberId: "CC09",
    code: "CNB",
    displayName: "โอ๊ต CNB",
    email: "chonnikarn@step.cmu.ac.th",
    unit: "pr",
    primaryUuid: "e2c2672d-81c4-411d-89e9-bcbb6eb374f5",
  },
  {
    memberId: "CC10",
    code: "SRL",
    displayName: "เอ็นจอย SLR",
    email: "siriluk@step.cmu.ac.th",
    unit: "content",
    primaryUuid: "a2cf6e47-fc1c-4c19-b080-fe4b57f4a66a",
    aliasCodes: ["SLR"],
  },
  {
    memberId: "CC11",
    code: "KYK",
    displayName: "แก้ว KYK",
    email: "kanyakorn@step.cmu.ac.th",
    unit: "content",
    primaryUuid: "3ab19406-29cc-4430-b4bf-2cfe9a1c29b7",
  },
  {
    memberId: "CC12",
    code: "TTY",
    displayName: "ต้า TTY",
    email: "thitiya@step.cmu.ac.th",
    unit: "pr",
    primaryUuid: "6984154a-2975-4040-a557-aec9d090377f",
  },
];

export interface RDefinition {
  rId: string;           // Exact Settings_R ID: T18R1 .. T18R8
  canonicalCode: RCode;  // Internal canonical code: R01 .. R08
  trId: string;          // Exact Settings_KR ID: T18TR1 .. T18TR3
  name: string;
  unit: string;
  target: number;
  fy: number;
  description: string;
}

export const R_DEFINITIONS: RDefinition[] = [
  {
    rId: "T18R1",
    canonicalCode: "R01",
    trId: "T18TR1",
    name: "รายได้ที่มาจากภาคเอกชน",
    unit: "บาท",
    target: 500000,
    fy: 2570,
    description: "รายรับโครงการบริหารจัดการและบริการของทีมจากภาคเอกชน ประจำเดือน (KPI 1 • TR01)",
  },
  {
    rId: "T18R2",
    canonicalCode: "R02",
    trId: "T18TR1",
    name: "รายได้ที่มาจากภาครัฐ",
    unit: "บาท",
    target: 9000000,
    fy: 2570,
    description: "รายรับโครงการบริหารจัดการและบริการของทีมจากภาครัฐบาล ประจำเดือน (KPI 2 • TR01)",
  },
  {
    rId: "T18R3",
    canonicalCode: "R03",
    trId: "T18TR1",
    name: "รายได้ที่มาจาก มช.",
    unit: "บาท",
    target: 1000000,
    fy: 2570,
    description: "รายรับโครงการบริหารจัดการและบริการของทีมจากมหาวิทยาลัยเชียงใหม่ ประจำเดือน (KPI 4 • TR01)",
  },
  {
    rId: "T18R4",
    canonicalCode: "R04",
    trId: "T18TR2",
    name: "รายจ่ายที่ลดลงจากการให้บริการภายใน STeP",
    unit: "บาท",
    target: 4000000,
    fy: 2570,
    description: "มูลค่า Save Cost จากงานบริการภายในองค์กร STeP ประจำเดือน (KPI 5 • TR02)",
  },
  {
    rId: "T18R5",
    canonicalCode: "R05",
    trId: "T18TR2",
    name: "รายจ่ายที่ลดลงจากการให้บริการภายใน CMU และ RSP",
    unit: "บาท",
    target: 1000000,
    fy: 2570,
    description: "มูลค่า Save Cost จากงานบริการภายใน CMU และเครือข่าย RSP (รวม NMCO) ประจำเดือน (KPI 5 • TR02)",
  },
  {
    rId: "T18R6",
    canonicalCode: "R06",
    trId: "T18TR3",
    name: "กำไรที่มาจากรายได้ที่มาจากภาคเอกชน",
    unit: "บาท",
    target: 100000,
    fy: 2570,
    description: "กำไรสุทธิโครงการบริหารจัดการจากภาคเอกชน ประจำเดือน (KPI 14 • TR03)",
  },
  {
    rId: "T18R7",
    canonicalCode: "R07",
    trId: "T18TR3",
    name: "กำไรที่มาจากรายได้ที่มาจากภาครัฐ",
    unit: "บาท",
    target: 300000,
    fy: 2570,
    description: "กำไรสุทธิโครงการบริหารจัดการจากภาครัฐ ประจำเดือน (KPI 14 • TR03)",
  },
  {
    rId: "T18R8",
    canonicalCode: "R08",
    trId: "T18TR3",
    name: "กำไรที่มาจากรายได้ที่มาจาก มช.",
    unit: "บาท",
    target: 100000,
    fy: 2570,
    description: "กำไรสุทธิโครงการบริหารจัดการจากมหาวิทยาลัยเชียงใหม่ ประจำเดือน (KPI 14 • TR03)",
  },
];

export interface KRDefinition {
  krId: string; // Exact Settings_KR ID: T18TR1, T18TR2, T18TR3
  name: string;
  unit: string;
  target: number;
  fy: number;
  description: string;
}

export const KR_DEFINITIONS: KRDefinition[] = [
  {
    krId: "T18TR1",
    name: "รายได้ที่มาจากการให้บริการของทีม",
    unit: "บาท",
    target: 10500000,
    fy: 2570,
    description: "รายรับรวมจากการให้บริการของทีมประจำเดือน (T18R1 + T18R2 + T18R3)",
  },
  {
    krId: "T18TR2",
    name: "รายจ่ายที่ลดลงจากการให้บริการของทีม",
    unit: "บาท",
    target: 5000000,
    fy: 2570,
    description: "มูลค่ารายจ่ายที่ลดลงรวมจากการให้บริการของทีมประจำเดือน (T18R4 + T18R5)",
  },
  {
    krId: "T18TR3",
    name: "กำไรที่มาจากการให้บริการของทีม",
    unit: "บาท",
    target: 500000,
    fy: 2570,
    description: "กำไรสุทธิรวมจากการให้บริการของทีมประจำเดือน (T18R6 + T18R7 + T18R8)",
  },
];

export interface SheetDataRRow {
  month: string;       // e.g. "OCT", "NOV", "DEC"
  week: string;        // Strictly "W1" | "W2" | "W3" | "W4"
  teamId: string;      // "T18"
  memberId: string;    // "CC01" - "CC12"
  rId: string;         // "T18R1" - "T18R8"
  value: number;       // Strictly non-overlapping weekly value in Baht
  timestamp: string;   // M/D/YYYY
  updatedBy: string;   // member email
  fy: number;          // 2570
}

export interface SheetDataKRRow {
  month: string;       // e.g. "OCT", "NOV", "DEC"
  teamId: string;      // "T18"
  krId: string;        // "T18TR1" - "T18TR3"
  value: number;       // Monthly team total in Baht (=== SUM of all members' R in that month)
  timestamp: string;   // M/D/YYYY
  updatedBy: string;   // lead email
  fy: number;          // 2570
  reference: string;
}

const CANONICAL_R_TO_SHEET_RID: Record<RCode, string> = {
  R01: "T18R1",
  R02: "T18R2",
  R03: "T18R3",
  R04: "T18R4",
  R05: "T18R5",
  R06: "T18R6",
  R07: "T18R7",
  R08: "T18R8",
};

export const VALID_SHEET_WEEKS = ["W1", "W2", "W3", "W4"] as const;
export type SheetWeekCode = (typeof VALID_SHEET_WEEKS)[number];

// -------------------------------------------------------------
// Date Formatting Helpers (Asia/Bangkok Timezone Safe)
// -------------------------------------------------------------

const MONTH_NAMES = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

export function toBangkokDate(date: Date = new Date()): Date {
  return new Date(date.toLocaleString("en-US", { timeZone: "Asia/Bangkok" }));
}

export function getMonthCode(date: Date = new Date()): string {
  const bkk = toBangkokDate(date);
  return MONTH_NAMES[bkk.getMonth()];
}

/**
 * ALL_KR2026_PROD Data_R uses strictly W1..W4:
 * - W1: days 1–7
 * - W2: days 8–14
 * - W3: days 15–21
 * - W4: days 22–end of month (28/29/30/31)
 */
export function getWeekCode(date: Date = new Date()): SheetWeekCode {
  const bkk = toBangkokDate(date);
  const day = bkk.getDate();
  const weekNum = Math.max(1, Math.min(4, Math.ceil(day / 7)));
  return `W${weekNum}` as SheetWeekCode;
}

export function getFiscalYear(date: Date = new Date()): number {
  // Standard Fiscal Year for CC System is 2570 (October 2569 - September 2570 / 2026-2027)
  const bkk = toBangkokDate(date);
  const month = bkk.getMonth();
  const yearCE = bkk.getFullYear();
  const fyCE = month >= 9 ? yearCE + 1 : yearCE;
  const calculatedFY = fyCE + 543;
  return Math.max(TARGET_FY, calculatedFY);
}

export function formatTimestamp(date: Date = new Date()): string {
  const bkk = toBangkokDate(date);
  const m = bkk.getMonth() + 1;
  const d = bkk.getDate();
  const y = bkk.getFullYear();
  return `${m}/${d}/${y}`;
}

export function getEndOfMonthTimestamp(yearCE: number, monthIndex: number, capAtNow: boolean = true): string {
  const nowBkk = toBangkokDate(new Date());
  if (capAtNow && nowBkk.getFullYear() === yearCE && nowBkk.getMonth() === monthIndex) {
    return `${monthIndex + 1}/${nowBkk.getDate()}/${yearCE}`;
  }
  const lastDay = new Date(yearCE, monthIndex + 1, 0).getDate();
  return `${monthIndex + 1}/${lastDay}/${yearCE}`;
}

export function getWeekEndTimestamp(yearCE: number, monthIndex: number, week: SheetWeekCode, capAtNow: boolean = true): string {
  const lastDayOfMonth = new Date(yearCE, monthIndex + 1, 0).getDate();
  const nominalEndDay =
    week === "W1" ? 7 : week === "W2" ? 14 : week === "W3" ? 21 : lastDayOfMonth;
  const nowBkk = toBangkokDate(new Date());
  if (capAtNow && nowBkk.getFullYear() === yearCE && nowBkk.getMonth() === monthIndex) {
    const day = Math.min(nominalEndDay, nowBkk.getDate());
    return `${monthIndex + 1}/${day}/${yearCE}`;
  }
  return `${monthIndex + 1}/${Math.min(nominalEndDay, lastDayOfMonth)}/${yearCE}`;
}

export function getElapsedSheetWeeksForMonth(
  yearCE: number,
  monthIndex: number,
  maxCompletedTaskWeekNum: number = 0
): SheetWeekCode[] {
  const nowBkk = toBangkokDate(new Date());
  const nowYear = nowBkk.getFullYear();
  const nowMonth = nowBkk.getMonth();

  if (yearCE < nowYear || (yearCE === nowYear && monthIndex < nowMonth)) {
    return ["W1", "W2", "W3", "W4"];
  }
  if (yearCE === nowYear && monthIndex === nowMonth) {
    const nowWeekNum = Math.max(1, Math.min(4, Math.ceil(nowBkk.getDate() / 7)));
    const limitWeek = Math.max(nowWeekNum, Math.min(4, maxCompletedTaskWeekNum));
    return VALID_SHEET_WEEKS.slice(0, limitWeek);
  }
  // Future month
  if (maxCompletedTaskWeekNum > 0) {
    return VALID_SHEET_WEEKS.slice(0, Math.min(4, maxCompletedTaskWeekNum));
  }
  return [];
}

// -------------------------------------------------------------
// Task Completion Date & Member Resolution Helpers
// -------------------------------------------------------------

export function getTaskCompletionBangkokDate(task: any): Date | null {
  if (!task) return null;

  let dateRaw: string | number | null =
    task.completed_at ||
    task.details?.completed_at ||
    task.details?.delivery_date;

  if (!dateRaw && (task.status === "completed" || task.status === "complete") && task.updated_at) {
    dateRaw = task.updated_at;
  }
  if (!dateRaw) {
    dateRaw = task.deadline || task.created_at;
  }
  if (!dateRaw) return null;

  const d = new Date(dateRaw);
  if (isNaN(d.getTime())) return null;
  return toBangkokDate(d);
}

/**
 * ตรวจสอบว่าภารกิจหรือผลงานนี้เสร็จสมบูรณ์ในเดือนเป้าหมาย (asOfDate) หรือไม่
 * กฎเหล็ก: คิดเฉพาะข้อมูลของเดือนนั้นๆ เท่านั้น ไม่รวมสะสมข้ามเดือน
 */
export function isTaskInTargetMonth(task: any, asOfDate: Date = new Date()): boolean {
  const taskBkk = getTaskCompletionBangkokDate(task);
  if (!taskBkk) return false;
  const asOfBkk = toBangkokDate(asOfDate);
  return taskBkk.getFullYear() === asOfBkk.getFullYear() && taskBkk.getMonth() === asOfBkk.getMonth();
}

export function getTaskSheetWeekCode(task: any): SheetWeekCode {
  const taskBkk = getTaskCompletionBangkokDate(task);
  if (!taskBkk) return "W4";
  const day = taskBkk.getDate();
  const weekNum = Math.max(1, Math.min(4, Math.ceil(day / 7)));
  return `W${weekNum}` as SheetWeekCode;
}

/**
 * Resolves any assignee UUID, name, code, or email to its official Settings_Members ID (CC01 - CC12).
 * Transfers 100% of STK (ลูกอิน STK) to CC07 (เตนท์ TC).
 */
export function resolveSheetMemberConfig(
  assigneeId?: string | null,
  nameOrEmailHint?: string | null,
  assignees: any[] = []
): TeamMemberConfig {
  const cleanId = (assigneeId || "").toString().trim();

  // 1. Direct primary/alias UUID or CCxx match
  if (cleanId) {
    for (const m of TEAM_MEMBERS) {
      if (
        m.memberId === cleanId ||
        m.primaryUuid === cleanId ||
        (m.aliasUuids && m.aliasUuids.includes(cleanId))
      ) {
        return m;
      }
    }

    // Lookup in DB assignees table if a new UUID was created
    const dbAssignee = (assignees || []).find((a) => a && a.id === cleanId);
    if (dbAssignee) {
      const dbEmail = (dbAssignee.email || "").toString().trim().toLowerCase();
      const dbName = (dbAssignee.name || dbAssignee.full_name || "").toString().trim();
      for (const m of TEAM_MEMBERS) {
        if (dbEmail && (m.email.toLowerCase() === dbEmail || m.aliasEmails?.some((e) => e.toLowerCase() === dbEmail))) {
          return m;
        }
        if (
          dbName &&
          (dbName.includes(m.code) ||
            dbName.includes(m.displayName) ||
            m.aliasCodes?.some((ac) => dbName.includes(ac)))
        ) {
          return m;
        }
      }
    }
  }

  // 2. Fallback match by historical name / code / email hint
  const hint = (nameOrEmailHint || "").toString().trim();
  if (hint) {
    const hintLower = hint.toLowerCase();
    for (const m of TEAM_MEMBERS) {
      if (m.email.toLowerCase() === hintLower || m.aliasEmails?.some((e) => e.toLowerCase() === hintLower)) {
        return m;
      }
      if (
        hint.includes(m.code) ||
        hint.includes(m.displayName) ||
        m.aliasCodes?.some((ac) => hint.includes(ac))
      ) {
        return m;
      }
    }
  }

  // 3. Defensive fallback to Team Lead (CC01) so zero Baht is ever lost outside CC01..CC12
  return TEAM_MEMBERS[0];
}

// -------------------------------------------------------------
// Core Computation Engine: Non-Overlapping Weekly R & Exact Monthly TR
// -------------------------------------------------------------

function filterValidCompletedTasksForMonth(tasks: any[], asOfDate: Date): any[] {
  return (tasks || []).filter((t) => {
    if (!t) return false;
    const rawStatus = String(t.status || "").toLowerCase();
    if (rawStatus !== "completed" && rawStatus !== "complete") return false;
    const d = t.details || {};
    if (d.is_deleted === true || d.is_permanently_deleted === true || d.is_test === true) return false;
    const title = String(t.project_name || t.title || "").toLowerCase();
    if (title.includes("stress-test") || title.includes("benchmark_test")) return false;
    return isTaskInTargetMonth(t, asOfDate);
  });
}

export interface MonthlyComputedMatrix {
  yearCE: number;
  monthIndex: number;
  month: string;
  fy: number;
  timestamp: string;
  elapsedWeeks: SheetWeekCode[];
  completedTaskCount: number;
  /** week -> memberId -> rId -> Baht */
  weeklyByMemberR: Record<SheetWeekCode, Record<string, Record<string, number>>>;
  /** memberId -> rId -> Baht (sum across W1..W4) */
  monthlyByMemberR: Record<string, Record<string, number>>;
  /** krId (T18TR1..T18TR3) -> Baht (exact sum across all 12 members) */
  trTotals: Record<string, number>;
  /** rId (T18R1..T18R8) -> Baht (exact sum across all 12 members) */
  rTotals: Record<string, number>;
}

/**
 * Single Source of Truth monthly computation:
 * - Partitions completed tasks of the target month into disjoint W1..W4 buckets
 * - Transfers 100% of STK shares to CC07 (เตนท์ TC)
 * - Uses Exact Remainder Attribution from computeTaskGoalBreakdown so SUM(R across CC01..CC12) === TR to the exact single Baht
 */
export function computeMonthlySheetMatrix(
  tasks: any[] = [],
  assignees: any[] = [],
  asOfDate: Date = new Date()
): MonthlyComputedMatrix {
  const bkk = toBangkokDate(asOfDate);
  const yearCE = bkk.getFullYear();
  const monthIndex = bkk.getMonth();
  const month = getMonthCode(asOfDate);
  const fy = getFiscalYear(asOfDate);
  const timestamp = getEndOfMonthTimestamp(yearCE, monthIndex, true);

  const weeklyByMemberR: Record<SheetWeekCode, Record<string, Record<string, number>>> = {
    W1: {},
    W2: {},
    W3: {},
    W4: {},
  };
  const monthlyByMemberR: Record<string, Record<string, number>> = {};
  const rTotals: Record<string, number> = {};

  for (const rDef of R_DEFINITIONS) {
    rTotals[rDef.rId] = 0;
  }

  for (const m of TEAM_MEMBERS) {
    monthlyByMemberR[m.memberId] = {};
    for (const w of VALID_SHEET_WEEKS) {
      weeklyByMemberR[w][m.memberId] = {};
      for (const rDef of R_DEFINITIONS) {
        weeklyByMemberR[w][m.memberId][rDef.rId] = 0;
      }
    }
    for (const rDef of R_DEFINITIONS) {
      monthlyByMemberR[m.memberId][rDef.rId] = 0;
    }
  }

  const completedTasks = filterValidCompletedTasksForMonth(tasks, asOfDate);
  let maxCompletedTaskWeekNum = 0;

  for (const task of completedTasks) {
    const week = getTaskSheetWeekCode(task);
    const weekNum = Number(week.slice(1)) || 1;
    if (weekNum > maxCompletedTaskWeekNum) maxCompletedTaskWeekNum = weekNum;
    const breakdown = computeTaskGoalBreakdown(task);
    if (breakdown.bucket !== "completed") continue;

    const ownerMember = resolveSheetMemberConfig(
      breakdown.ownerAssigneeId,
      breakdown.historicalOwnerName || task.assignee_name,
      assignees
    );

    for (const entry of breakdown.rEntries) {
      const sheetRId = CANONICAL_R_TO_SHEET_RID[entry.rCode];
      if (!sheetRId || entry.amountBaht <= 0) continue;

      let allocatedAstBaht = 0;
      for (const ast of entry.assistantBreakdown) {
        if (ast.baht <= 0) continue;
        const astMember = resolveSheetMemberConfig(ast.assigneeId, ast.historicalName, assignees);
        weeklyByMemberR[week][astMember.memberId][sheetRId] += ast.baht;
        monthlyByMemberR[astMember.memberId][sheetRId] += ast.baht;
        allocatedAstBaht += ast.baht;
      }

      const exactOwnerBaht = Math.max(0, entry.amountBaht - allocatedAstBaht);
      if (exactOwnerBaht > 0) {
        weeklyByMemberR[week][ownerMember.memberId][sheetRId] += exactOwnerBaht;
        monthlyByMemberR[ownerMember.memberId][sheetRId] += exactOwnerBaht;
      }

      rTotals[sheetRId] += allocatedAstBaht + exactOwnerBaht;
    }
  }

  const trTotals: Record<string, number> = {
    T18TR1: (rTotals.T18R1 || 0) + (rTotals.T18R2 || 0) + (rTotals.T18R3 || 0),
    T18TR2: (rTotals.T18R4 || 0) + (rTotals.T18R5 || 0),
    T18TR3: (rTotals.T18R6 || 0) + (rTotals.T18R7 || 0) + (rTotals.T18R8 || 0),
  };

  const elapsedWeeks = getElapsedSheetWeeksForMonth(yearCE, monthIndex, maxCompletedTaskWeekNum);

  return {
    yearCE,
    monthIndex,
    month,
    fy,
    timestamp,
    elapsedWeeks,
    completedTaskCount: completedTasks.length,
    weeklyByMemberR,
    monthlyByMemberR,
    trTotals,
    rTotals,
  };
}

export interface CalculateRRowsOptions {
  /**
   * - "weekly_all_with_zeros" (default for Data_R sheet sync & TSV/CSV):
   *   Emits all 96 rows (12 members × 8 Rs) for every elapsed week (W1..W4) of the target month,
   *   explicitly recording value = 0 when a member has no progress in that week so consecutive 0 weeks are tracked clearly.
   * - "weekly_nonzero":
   *   Emits only value > 0 rows (plus resets for existingSheetKeys).
   * - "monthly_summary":
   *   96 rows = 12 members × 8 Rs aggregated across the entire month.
   */
  mode?: "weekly_all_with_zeros" | "weekly_nonzero" | "monthly_summary";
  existingSheetKeys?: Set<string>;
}

/**
 * Generates Data_R rows for the target month without intra-month weekly double-counting.
 * Summing the returned rows across the month ALWAYS equals calculateAllKRRows() 100% to the exact Baht.
 */
export function calculateAllRRows(
  tasks: any[] = [],
  assignees: any[] = [],
  asOfDate: Date = new Date(),
  updatedBy: string = "adchanapong@step.cmu.ac.th",
  options: CalculateRRowsOptions = {}
): SheetDataRRow[] {
  const mode = options.mode || "weekly_all_with_zeros";
  const existingKeys = options.existingSheetKeys;
  const matrix = computeMonthlySheetMatrix(tasks, assignees, asOfDate);
  const rows: SheetDataRRow[] = [];

  if (mode === "monthly_summary") {
    const summaryWeek = getWeekCode(asOfDate);
    for (const member of TEAM_MEMBERS) {
      for (const rDef of R_DEFINITIONS) {
        rows.push({
          month: matrix.month,
          week: summaryWeek,
          teamId: TEAM_ID,
          memberId: member.memberId,
          rId: rDef.rId,
          value: matrix.monthlyByMemberR[member.memberId]?.[rDef.rId] ?? 0,
          timestamp: matrix.timestamp,
          updatedBy: member.email || updatedBy,
          fy: matrix.fy,
        });
      }
    }
    return rows;
  }

  if (mode === "weekly_nonzero") {
    for (const week of VALID_SHEET_WEEKS) {
      const weekTs = getWeekEndTimestamp(matrix.yearCE, matrix.monthIndex, week, true);
      for (const member of TEAM_MEMBERS) {
        for (const rDef of R_DEFINITIONS) {
          const val = matrix.weeklyByMemberR[week]?.[member.memberId]?.[rDef.rId] ?? 0;
          const compositeKey = `${matrix.month}_${week}_${TEAM_ID}_${member.memberId}_${rDef.rId}`;
          if (val > 0 || (existingKeys && existingKeys.has(compositeKey))) {
            rows.push({
              month: matrix.month,
              week,
              teamId: TEAM_ID,
              memberId: member.memberId,
              rId: rDef.rId,
              value: val,
              timestamp: weekTs,
              updatedBy: member.email || updatedBy,
              fy: matrix.fy,
            });
          }
        }
      }
    }
    return rows;
  }

  // Default: "weekly_all_with_zeros" — 96 rows (12 members × 8 Rs, including 0s) per elapsed week
  for (const week of matrix.elapsedWeeks) {
    const weekTs = getWeekEndTimestamp(matrix.yearCE, matrix.monthIndex, week, true);
    for (const member of TEAM_MEMBERS) {
      for (const rDef of R_DEFINITIONS) {
        const val = matrix.weeklyByMemberR[week]?.[member.memberId]?.[rDef.rId] ?? 0;
        rows.push({
          month: matrix.month,
          week,
          teamId: TEAM_ID,
          memberId: member.memberId,
          rId: rDef.rId,
          value: val,
          timestamp: weekTs,
          updatedBy: member.email || updatedBy,
          fy: matrix.fy,
        });
      }
    }
  }

  // If any future week in this month somehow previously had a non-zero row in the sheet that is now 0, zero it out
  if (existingKeys && existingKeys.size > 0) {
    const elapsedSet = new Set(matrix.elapsedWeeks);
    for (const week of VALID_SHEET_WEEKS) {
      if (elapsedSet.has(week)) continue;
      const weekTs = getWeekEndTimestamp(matrix.yearCE, matrix.monthIndex, week, true);
      for (const member of TEAM_MEMBERS) {
        for (const rDef of R_DEFINITIONS) {
          const compositeKey = `${matrix.month}_${week}_${TEAM_ID}_${member.memberId}_${rDef.rId}`;
          if (existingKeys.has(compositeKey)) {
            rows.push({
              month: matrix.month,
              week,
              teamId: TEAM_ID,
              memberId: member.memberId,
              rId: rDef.rId,
              value: 0,
              timestamp: weekTs,
              updatedBy: member.email || updatedBy,
              fy: matrix.fy,
            });
          }
        }
      }
    }
  }

  return rows;
}

export function calculateAllKRRows(
  tasks: any[] = [],
  asOfDate: Date = new Date(),
  updatedBy: string = "adchanapong@step.cmu.ac.th",
  assignees: any[] = []
): SheetDataKRRow[] {
  const matrix = computeMonthlySheetMatrix(tasks, assignees, asOfDate);

  const tr1 = matrix.trTotals.T18TR1 || 0;
  const tr2 = matrix.trTotals.T18TR2 || 0;
  const tr3 = matrix.trTotals.T18TR3 || 0;

  const valuesMap: Record<string, { value: number; ref: string }> = {
    T18TR1: {
      value: tr1,
      ref: `รายได้ที่มาจากการให้บริการของทีม CC ประจำเดือน ${matrix.month} ${matrix.fy} (T18R1 ฿${(matrix.rTotals.T18R1 || 0).toLocaleString()} + T18R2 ฿${(matrix.rTotals.T18R2 || 0).toLocaleString()} + T18R3 ฿${(matrix.rTotals.T18R3 || 0).toLocaleString()} = ฿${tr1.toLocaleString()})`,
    },
    T18TR2: {
      value: tr2,
      ref: `รายจ่ายที่ลดลงจากการให้บริการของทีม CC ประจำเดือน ${matrix.month} ${matrix.fy} (T18R4 ฿${(matrix.rTotals.T18R4 || 0).toLocaleString()} + T18R5 ฿${(matrix.rTotals.T18R5 || 0).toLocaleString()} = ฿${tr2.toLocaleString()})`,
    },
    T18TR3: {
      value: tr3,
      ref: `กำไรที่มาจากการให้บริการของทีม CC ประจำเดือน ${matrix.month} ${matrix.fy} (T18R6 ฿${(matrix.rTotals.T18R6 || 0).toLocaleString()} + T18R7 ฿${(matrix.rTotals.T18R7 || 0).toLocaleString()} + T18R8 ฿${(matrix.rTotals.T18R8 || 0).toLocaleString()} = ฿${tr3.toLocaleString()})`,
    },
  };

  return KR_DEFINITIONS.map((krDef) => ({
    month: matrix.month,
    teamId: TEAM_ID,
    krId: krDef.krId,
    value: valuesMap[krDef.krId]?.value ?? 0,
    timestamp: matrix.timestamp,
    updatedBy,
    fy: matrix.fy,
    reference: valuesMap[krDef.krId]?.ref ?? "",
  }));
}

// -------------------------------------------------------------
// Formatters for Google Sheet Paste (TSV) & Download (CSV)
// -------------------------------------------------------------

export function rRowsToTSV(rows: SheetDataRRow[]): string {
  return rows
    .map((r) => `${r.month}\t${r.week}\t${r.teamId}\t${r.memberId}\t${r.rId}\t${r.value}\t${r.timestamp}\t${r.updatedBy}\t${r.fy}`)
    .join("\n");
}

export function rRowsToCSV(rows: SheetDataRRow[]): string {
  const header = "Month,Week,TeamID,MemberID,R_ID,Value,Timestamp,UpdatedBy,FY";
  const lines = rows.map(
    (r) => `"${r.month}","${r.week}","${r.teamId}","${r.memberId}","${r.rId}",${r.value},"${r.timestamp}","${r.updatedBy}",${r.fy}`
  );
  return [header, ...lines].join("\n");
}

export function krRowsToTSV(rows: SheetDataKRRow[]): string {
  return rows
    .map((r) => `${r.month}\t${r.teamId}\t${r.krId}\t${r.value}\t${r.timestamp}\t${r.updatedBy}\t${r.fy}\t${r.reference.replace(/\t/g, " ")}`)
    .join("\n");
}

export function krRowsToCSV(rows: SheetDataKRRow[]): string {
  const header = "Month,TeamID,KR_ID,Value,Timestamp,UpdatedBy,FY,Reference";
  const lines = rows.map(
    (r) => `"${r.month}","${r.teamId}","${r.krId}",${r.value},"${r.timestamp}","${r.updatedBy}",${r.fy},"${r.reference.replace(/"/g, '""')}"`
  );
  return [header, ...lines].join("\n");
}

// -------------------------------------------------------------
// Ready-to-deploy Google Apps Script Code
// -------------------------------------------------------------

export const GOOGLE_APPS_SCRIPT_TEMPLATE = `/**
 * CC TEAM (T18) Google Sheet Sync Connector (ALL_KR2026_PROD)
 * Spreadsheet ID: 1fjfd7oPCqmfARPjf3XDy1QhcwSbQddMA2C1r0GzxjL0
 *
 * Features:
 * - Smart Upsert: อัปเดตทับแถวเดิมของ T18 ตามคีย์ (ไม่สร้างแถวซ้ำ และไม่กระทบทีมอื่น T01-T23)
 * - Script Lock: ป้องกันคำขอชนกันพร้อมกัน
 * - cleanT18DuplicatesOnly: ล้างแถวซ้ำเฉพาะของทีม T18 เท่านั้น ปลอดภัยต่อชีตองค์กร 100%
 */

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
  } catch (t) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Script lock timeout" }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  try {
    var payload = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    // 1. Data_R - Composite Key: Month_Week_TeamID_MemberID_R_ID
    if (payload.type === "Data_R") {
      var sheet = ss.getSheetByName("Data_R");
      if (!sheet) {
        return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Sheet Data_R not found" }))
          .setMimeType(ContentService.MimeType.JSON);
      }

      var rows = payload.rows || [];
      var lastRow = sheet.getLastRow();
      var keyRowMap = {};

      if (lastRow >= 1) {
        var existingKeys = sheet.getRange(1, 1, lastRow, 5).getValues();
        for (var i = 0; i < existingKeys.length; i++) {
          var k = [
            String(existingKeys[i][0]).trim(),
            String(existingKeys[i][1]).trim(),
            String(existingKeys[i][2]).trim(),
            String(existingKeys[i][3]).trim(),
            String(existingKeys[i][4]).trim()
          ].join("_");
          keyRowMap[k] = i + 1;
        }
      }

      var appendRows = [];
      for (var rIdx = 0; rIdx < rows.length; rIdx++) {
        var r = rows[rIdx];
        var rowData = [r.month, r.week, r.teamId, r.memberId, r.rId, r.value, r.timestamp, r.updatedBy, r.fy];
        var itemKey = [
          String(r.month).trim(),
          String(r.week).trim(),
          String(r.teamId).trim(),
          String(r.memberId).trim(),
          String(r.rId).trim()
        ].join("_");

        if (keyRowMap[itemKey]) {
          sheet.getRange(keyRowMap[itemKey], 1, 1, 9).setValues([rowData]);
        } else {
          appendRows.push(rowData);
          keyRowMap[itemKey] = lastRow + appendRows.length;
        }
      }

      if (appendRows.length > 0) {
        sheet.getRange(sheet.getLastRow() + 1, 1, appendRows.length, 9).setValues(appendRows);
      }

      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        type: "Data_R",
        upserted: rows.length,
        appended: appendRows.length
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 2. Data_TR (or legacy Data_KR) - Composite Key: Month_TeamID_TR_ID
    if (payload.type === "Data_TR" || payload.type === "Data_KR") {
      var sheet = ss.getSheetByName("Data_TR") || ss.getSheetByName("Data_KR");
      if (!sheet) {
        return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Sheet Data_TR / Data_KR not found" }))
          .setMimeType(ContentService.MimeType.JSON);
      }

      var rows = payload.rows || [];
      var lastRow = sheet.getLastRow();
      var keyRowMap = {};

      if (lastRow >= 1) {
        var existingKeys = sheet.getRange(1, 1, lastRow, 3).getValues();
        for (var i = 0; i < existingKeys.length; i++) {
          var k = [
            String(existingKeys[i][0]).trim(),
            String(existingKeys[i][1]).trim(),
            String(existingKeys[i][2]).trim()
          ].join("_");
          keyRowMap[k] = i + 1;
        }
      }

      var appendRows = [];
      for (var rIdx = 0; rIdx < rows.length; rIdx++) {
        var r = rows[rIdx];
        var rowData = [r.month, r.teamId, r.krId, r.value, r.timestamp, r.updatedBy, r.fy, r.reference || ""];
        var itemKey = [
          String(r.month).trim(),
          String(r.teamId).trim(),
          String(r.krId).trim()
        ].join("_");

        if (keyRowMap[itemKey]) {
          sheet.getRange(keyRowMap[itemKey], 1, 1, 8).setValues([rowData]);
        } else {
          appendRows.push(rowData);
          keyRowMap[itemKey] = lastRow + appendRows.length;
        }
      }

      if (appendRows.length > 0) {
        sheet.getRange(sheet.getLastRow() + 1, 1, appendRows.length, 8).setValues(appendRows);
      }

      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        type: "Data_KR",
        upserted: rows.length,
        appended: appendRows.length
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
    status: "ok",
    message: "CC Sync Apps Script is ready (T18-Safe Smart Upsert Enabled)"
  })).setMimeType(ContentService.MimeType.JSON);
}

/**
 * ล้างแถวซ้ำเฉพาะของทีม T18 เท่านั้น (ไม่แตะแถวของทีมอื่น T01-T23 เด็ดขาด)
 */
function cleanT18DuplicatesOnly() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  var rSheet = ss.getSheetByName("Data_R");
  if (rSheet && rSheet.getLastRow() >= 1) {
    var lastRow = rSheet.getLastRow();
    var data = rSheet.getRange(1, 1, lastRow, 9).getValues();
    var seenT18 = {};
    var rowsToDelete = [];
    for (var i = data.length - 1; i >= 0; i--) {
      if (String(data[i][2]).trim() !== "T18") continue;
      var key = [
        String(data[i][0]).trim(),
        String(data[i][1]).trim(),
        "T18",
        String(data[i][3]).trim(),
        String(data[i][4]).trim()
      ].join("_");
      if (seenT18[key]) {
        rowsToDelete.push(i + 1);
      } else {
        seenT18[key] = true;
      }
    }
    for (var d = 0; d < rowsToDelete.length; d++) {
      rSheet.deleteRow(rowsToDelete[d]);
    }
  }

  var krSheet = ss.getSheetByName("Data_TR") || ss.getSheetByName("Data_KR");
  if (krSheet && krSheet.getLastRow() >= 1) {
    var lastRowKR = krSheet.getLastRow();
    var dataKR = krSheet.getRange(1, 1, lastRowKR, 8).getValues();
    var seenT18KR = {};
    var rowsToDeleteKR = [];
    for (var j = dataKR.length - 1; j >= 0; j--) {
      if (String(dataKR[j][1]).trim() !== "T18") continue;
      var keyKR = [String(dataKR[j][0]).trim(), "T18", String(dataKR[j][2]).trim()].join("_");
      if (seenT18KR[keyKR]) {
        rowsToDeleteKR.push(j + 1);
      } else {
        seenT18KR[keyKR] = true;
      }
    }
    for (var k = 0; k < rowsToDeleteKR.length; k++) {
      krSheet.deleteRow(rowsToDeleteKR[k]);
    }
  }
}
`;
