// src/utils/okrSettings.ts
// ระบบจัดการและคำนวณตัวชี้วัดใหม่ทั้งหมด: KPI (1, 2, 4, 5, 14) • TR (TR01–TR03) • R (R01–R08)
// ยกเลิกตัวชี้วัด KR1–KR4, R1–R9 และ TIP1–TIP10 เดิมทั้งหมด
import { createClient } from "./supabase/client";
import { callServerAdminAction } from "./adminApiClient";
import { getStandardPriceForTask, isQuotationTask } from "./pricing";
import {
  ALL_CANONICAL_R_CODES,
  CANONICAL_KPIS,
  CANONICAL_R_DEFINITIONS,
  CANONICAL_TR_DEFINITIONS,
  KPIDefinition,
  KPICode,
  PmRevenueSector,
  RCode,
  TRCode,
  distributeEqualPercentages,
  isPmRevenueProject,
  isR05CmuOrRspSaveCostTask,
  resolvePmRevenueSector,
  resolveTaskGoalMapping,
} from "@/config/goalFrameworkConfig";

export {
  CANONICAL_KPIS,
  CANONICAL_R_DEFINITIONS,
  CANONICAL_TR_DEFINITIONS,
  ALL_CANONICAL_R_CODES,
  distributeEqualPercentages,
  isPmRevenueProject,
  isR05CmuOrRspSaveCostTask,
  resolvePmRevenueSector,
  resolveTaskGoalMapping,
};
export type { KPIDefinition, KPICode, RCode, TRCode, PmRevenueSector };

export interface RMetric {
  code: string;              // R01 .. R08
  krCode: string;            // TR01, TR02, TR03 (คงชื่อฟิลด์ krCode ไว้รองรับความเข้ากันได้ของ Type)
  trCode?: string;           // TR01, TR02, TR03
  kpiCode?: string;          // KPI1, KPI2, KPI4, KPI5, KPI14
  kpiLabel?: string;         // เช่น "KPI 1 รายได้ที่มาจากภาคเอกชน"
  name: string;              // เช่น "รายได้ที่มาจากภาคเอกชน"
  weightDescription: string; // คำอธิบายสัดส่วน/ความเชื่อมโยง KPI
  weightPercent: number;     // สัดส่วนเทียบใน TR
  targetValue: number;       // เป้า R (บาท)
  unit: string;              // "บาท"
  isCurrency?: boolean;
  isPercentage?: boolean;
  manualInput?: boolean;
  manualValue?: number;
}

export interface KRMetric {
  code: string;              // TR01, TR02, TR03
  kpiCodes?: string[];       // ["KPI1", "KPI2", "KPI4"], ["KPI5"], ["KPI14"]
  kpiLines?: string[];       // รายการ KPI ที่ผูกกับ TR นี้
  name: string;              // หัวข้อ TR
  weightPercent: number;     // น้ำหนักความสำคัญรวม 100%
  baseTarget: number;        // เป้า TR (บาท): 10,500,000 | 5,000,000 | 500,000
  unit: string;              // "บาท"
  isCurrency?: boolean;
  rMetrics: RMetric[];
}

export type TRMetric = KRMetric;

export interface TIPMetric {
  code: string;
  name: string;
  description: string;
  weightPercent: number;
  baseTarget: number;
  unit: string;
  isCurrency?: boolean;
  isPercentage?: boolean;
}

export interface MemberMetricResponsibility {
  memberId: string;
  memberName: string;
  // % ความรับผิดชอบของแต่ละ R01 - R08 (0 - 100)
  rResponsibilities: Record<string, number>;
  // คงไว้เป็น {} เพื่อความเข้ากันได้ของโครงสร้างข้อมูล
  tipResponsibilities: Record<string, number>;
}

export type SurveyStatus = "sent" | "completed" | "declined";

export interface SatisfactionScores {
  accuracy: number;
  timeliness: number;
  quality: number;
  attentiveness: number;
  ownership: number;
  averagePercent: number;
  gender?: string;
  stakeholderRole?: string;
  department?: string;
  needs?: string;
  expectations?: string;
  suggestions?: string;
  comment?: string;
  evaluatedBy?: string;
  evaluatedAt?: string;
  status?: SurveyStatus;
}

export interface SatisfactionAnalytics {
  overallAverage: number;
  totalCompletedTasks: number;
  evaluatedCount: number;
  sentCount: number;
  declinedCount: number;
  responseRate: number;
  dimensions: {
    accuracy: number;
    timeliness: number;
    quality: number;
    attentiveness: number;
    ownership: number;
  };
  byUnit: Record<string, { count: number; average: number }>;
}

export interface MemberPacingMetric {
  code: string;
  trCode?: string;
  kpiLabel?: string;
  name: string;
  type: "TR" | "R" | "KR" | "TIP";
  unit: string;
  isCurrency: boolean;
  isSatisfaction: boolean;
  allocationPct: number;
  annualTarget: number;
  quarterlyTarget: number;
  monthlyTarget: number;
  weeklyTarget: number;
  actualAchieved: number;
  pipelineAchieved?: number;
  actualThisWeek: number;
  actualThisMonth: number;
  actualThisQuarter: number;
  weeklyExpected: number;
  monthlyExpected: number;
  quarterlyExpected: number;
  weeklyStatus: "on_track" | "at_risk" | "behind";
  monthlyStatus: "on_track" | "at_risk" | "behind";
  quarterlyStatus: "on_track" | "at_risk" | "behind";
  weeklyPacingPct: number;
  monthlyPacingPct: number;
  quarterlyPacingPct: number;
  alertNote?: string;
}

export interface MemberPacingSummary {
  memberId: string;
  memberName: string;
  fiscalYear: number;
  thaiFiscalYear: number;
  currentQuarter: number;
  currentWeekOfYear: number;
  currentMonthOfYear: number;
  currentWeekOfQuarter: number;
  fiscalPeriodLabel: string;
  totalMetricsCount: number;
  totalTasksThisWeek: number;
  totalTasksThisMonth: number;
  totalTasksThisQuarter: number;
  monthlyAtRiskCount: number;
  monthlyBehindCount: number;
  quarterlyAtRiskCount: number;
  quarterlyBehindCount: number;
  weeklyAtRiskCount?: number;
  weeklyBehindCount?: number;
  metrics: MemberPacingMetric[];
}

export interface QuarterlyRecord {
  id: string;
  year: number;
  quarter: "Q1" | "Q2" | "Q3" | "Q4";
  reach: number;
  engagement: number;
  reachValueBaht: number;
  engagementValueBaht: number;
  totalValueBaht: number;
  recordedAt: string;
  note?: string;
}

export interface QuarterGrowthResult {
  qoqReachPercent: number | null;
  qoqEngagePercent: number | null;
  qoqValuePercent: number | null;
  yoyReachPercent: number | null;
  yoyEngagePercent: number | null;
  yoyValuePercent: number | null;
}

export interface OKRSettingsState {
  schemaVersion?: number;
  krs: KRMetric[]; // เก็บรายการ TR01, TR02, TR03 (และ R01–R08 ภายในแต่ละ TR)
  tips: TIPMetric[]; // ยกเลิก TIP เดิมแล้ว (เป็น [])
  memberResponsibilities: MemberMetricResponsibility[];
  manualMetrics?: {
    r5Reach: number;
    r6Engagement: number;
  };
  quarterlyRecords?: QuarterlyRecord[];
  lastUpdated?: string;
}

// -------------------------------------------------------------
// DEFAULT DATA DEFINITION: KPI • TR01–TR03 • R01–R08
// -------------------------------------------------------------
export const DEFAULT_TRS: KRMetric[] = CANONICAL_TR_DEFINITIONS.map((tr) => {
  const childRs: RMetric[] = CANONICAL_R_DEFINITIONS.filter((r) => r.trCode === tr.code).map((r) => ({
    code: r.code,
    krCode: tr.code,
    trCode: tr.code,
    kpiCode: r.kpiCode,
    kpiLabel: r.kpiLabel,
    name: r.name,
    weightDescription: `${r.kpiLabel} • เป้าหมาย ฿${r.targetValue.toLocaleString()}`,
    weightPercent: tr.baseTarget > 0 ? Math.round((r.targetValue / tr.baseTarget) * 1000) / 10 : 0,
    targetValue: r.targetValue,
    unit: "บาท",
    isCurrency: true,
    isPercentage: false,
  }));

  return {
    code: tr.code,
    kpiCodes: [...tr.kpiCodes],
    kpiLines: [...tr.kpiLines],
    name: tr.name,
    weightPercent: tr.weightPercent,
    baseTarget: tr.baseTarget,
    unit: "บาท",
    isCurrency: true,
    rMetrics: childRs,
  };
});

export const DEFAULT_KRS: KRMetric[] = DEFAULT_TRS;
export const DEFAULT_TIPS: TIPMetric[] = [];

const CORE_MEMBER_ROSTER: Array<{ memberId: string; memberName: string }> = [
  { memberId: "18c2cc99-e677-43fd-bbaf-fcb83e23210e", memberName: "จ๊อบ AA" },
  { memberId: "daca31a4-5efd-475e-80ee-b9f38dd381cb", memberName: "วา WK" },
  { memberId: "fa87becd-45b3-4590-b381-ded430ce7975", memberName: "ก้อง IK" },
  { memberId: "d99de87a-eb50-4383-a050-1f24a52b4620", memberName: "จอย RL" },
  { memberId: "47adfbc2-8d0e-4dc7-87ad-98895be82026", memberName: "พิม AC" },
  { memberId: "7800682c-8aed-45cf-ab31-45473fd16e3d", memberName: "เยียร์ LLP" },
  { memberId: "82faa669-a2b6-4497-88cf-8556a867176f", memberName: "นิน MTN" },
  { memberId: "e2c2672d-81c4-411d-89e9-bcbb6eb374f5", memberName: "โอ๊ต CNB" },
  { memberId: "a2cf6e47-fc1c-4c19-b080-fe4b57f4a66a", memberName: "เอ็นจอย SLR" },
  { memberId: "3ab19406-29cc-4430-b4bf-2cfe9a1c29b7", memberName: "แก้ว KYK" },
  { memberId: "6984154a-2975-4040-a557-aec9d090377f", memberName: "ต้า TTY" },
  { memberId: "2971fb2a-26b3-41ce-a595-c27cfe4a3f41", memberName: "เตนท์ TC" },
];

function buildDefaultEqualResponsibilities(
  roster: Array<{ memberId: string; memberName: string }> = CORE_MEMBER_ROSTER
): MemberMetricResponsibility[] {
  const equalShares = distributeEqualPercentages(roster.length);
  return roster.map((m, idx) => {
    const pct = equalShares[idx] ?? 0;
    const rResponsibilities: Record<string, number> = {};
    ALL_CANONICAL_R_CODES.forEach((rCode) => {
      rResponsibilities[rCode] = pct;
    });
    return {
      memberId: m.memberId,
      memberName: m.memberName,
      rResponsibilities,
      tipResponsibilities: {},
    };
  });
}

export const DEFAULT_MEMBER_RESPONSIBILITIES: MemberMetricResponsibility[] =
  buildDefaultEqualResponsibilities(CORE_MEMBER_ROSTER);

export function findMemberResponsibility(
  list: MemberMetricResponsibility[] | undefined,
  memberId: string,
  memberName?: string
): MemberMetricResponsibility | undefined {
  const hasExplicitList = Boolean(list && list.length > 0);
  const source = hasExplicitList ? list! : DEFAULT_MEMBER_RESPONSIBILITIES;
  const byId = source.find((r) => r.memberId === memberId);
  if (byId) return byId;
  if (memberName) {
    const cleanTarget = memberName.trim().toLowerCase();
    const targetFirst = cleanTarget.split(/\s+/)[0];
    const byName = source.find((r) => {
      const cleanR = (r.memberName || "").trim().toLowerCase();
      return (
        cleanR === cleanTarget ||
        (targetFirst.length >= 2 && cleanR.split(/\s+/)[0] === targetFirst)
      );
    });
    if (byName) return byName;
  }
  // หากมีรายการที่บันทึกไว้แล้วและไม่พบชื่อสมาชิกในรายการ ให้คืนค่า undefined (0%) ทันที ไม่ดึงค่า Default กลับมาซ้ำ
  if (hasExplicitList) return undefined;
  return undefined;
}

export const SATISFACTION_CRITERIA = [
  {
    id: "accuracy",
    key: "accuracy",
    name: "ความถูกต้องสมบูรณ์ (Accuracy)",
    description: "ประเมินความสมบูรณ์และถูกต้องของงานตามบรีฟที่ส่งเข้ามา",
  },
  {
    id: "timeliness",
    key: "timeliness",
    name: "ความตรงต่อเวลา (Timeliness)",
    description: "ประเมินการส่งมอบงานตรงตามกรอบเวลาที่ได้ตกลงกันไว้",
  },
  {
    id: "ownership",
    key: "ownership",
    name: "มีความเป็นเจ้าของงานและความรับผิดชอบ (Ownership)",
    description: "ประเมินในแง่ Sense of Ownership และทัศนคติที่ดีต่อการดูแลโครงการ",
  },
  {
    id: "quality",
    key: "quality",
    name: "งานมีคุณภาพตรงตามบรีฟ (Quality)",
    description: "ประเมินในแง่ความสวยงาม ความประณีต และความตรงโจทย์ของชิ้นงาน",
  },
  {
    id: "attentiveness",
    key: "attentiveness",
    name: "มีมนุษยสัมพันธ์ดี เอาใจใส่ต่องาน (Attentiveness)",
    description: "ประเมินเรื่องการประสานงานและความกระตือรือร้นของทีมงาน",
  },
];

// -------------------------------------------------------------
// LOCAL STORAGE KEY & SCHEMA MIGRATION GUARD (v3: TR01–TR03 / R01–R08)
// -------------------------------------------------------------
const STORAGE_KEY = "cc_tr_r_kpi_settings_v4_fy70";
const CURRENT_SCHEMA_VERSION = 3;

export function computeReachEngagementValues(
  reach: number,
  engagement: number,
  targetReach: number = 6000000,
  targetEngagement: number = 60000
) {
  const reachRate = targetReach > 0 ? 700000 / targetReach : 0.1166667;
  const engageRate = targetEngagement > 0 ? 300000 / targetEngagement : 5.0;
  const reachValueBaht = Math.round(reach * reachRate);
  const engagementValueBaht = Math.round(engagement * engageRate);
  return {
    reachRate,
    engageRate,
    reachValueBaht,
    engagementValueBaht,
    totalValueBaht: reachValueBaht + engagementValueBaht,
  };
}

/**
 * คำนวณเป้าหมาย TR อัตโนมัติจากผลรวมของ R ย่อยในหมวดนั้น
 * - TR01 = R01 + R02 + R03 (10,500,000 บาท)
 * - TR02 = R04 + R05 (5,000,000 บาท)
 * - TR03 = R06 + R07 + R08 (500,000 บาท)
 */
export function computeTRTargetFromR(tr: KRMetric): number {
  if (!tr.rMetrics || tr.rMetrics.length === 0) return tr.baseTarget || 0;
  return tr.rMetrics.reduce((sum, r) => sum + (Number(r.targetValue) || 0), 0);
}

export const computeKRTargetFromR = computeTRTargetFromR;

export function calculateQuarterGrowth(
  current: QuarterlyRecord,
  allRecords: QuarterlyRecord[]
): QuarterGrowthResult {
  const quarterOrder = ["Q1", "Q2", "Q3", "Q4"] as const;
  const currentQIndex = quarterOrder.indexOf(current.quarter);
  let prevYear = current.year;
  let prevQIndex = currentQIndex - 1;
  if (prevQIndex < 0) {
    prevQIndex = 3;
    prevYear = current.year - 1;
  }
  const prevQuarter = quarterOrder[prevQIndex];
  const prevRecord = allRecords.find(
    (r) => r.year === prevYear && r.quarter === prevQuarter && r.id !== current.id
  );
  const yoyRecord = allRecords.find(
    (r) => r.year === current.year - 1 && r.quarter === current.quarter && r.id !== current.id
  );
  const calcPercent = (curr: number, prev: number | undefined): number | null => {
    if (prev === undefined || prev === null || prev === 0) return null;
    return Math.round(((curr - prev) / prev) * 1000) / 10;
  };
  return {
    qoqReachPercent: prevRecord ? calcPercent(current.reach, prevRecord.reach) : null,
    qoqEngagePercent: prevRecord ? calcPercent(current.engagement, prevRecord.engagement) : null,
    qoqValuePercent: prevRecord ? calcPercent(current.totalValueBaht, prevRecord.totalValueBaht) : null,
    yoyReachPercent: yoyRecord ? calcPercent(current.reach, yoyRecord.reach) : null,
    yoyEngagePercent: yoyRecord ? calcPercent(current.engagement, yoyRecord.engagement) : null,
    yoyValuePercent: yoyRecord ? calcPercent(current.totalValueBaht, yoyRecord.totalValueBaht) : null,
  };
}

/**
 * ตรวจสอบว่าโครงสร้าง krs ที่อ่านมาจากฐานข้อมูลหรือ cache เป็นระบบใหม่ (TR01–TR03) แล้วหรือยัง
 */
function isValidNewTRList(krs?: KRMetric[]): boolean {
  if (!Array.isArray(krs) || krs.length === 0) return false;
  return krs.some((k) => k.code === "TR01" || k.code === "TR02" || k.code === "TR03");
}

function normalizeTRList(stored?: KRMetric[]): KRMetric[] {
  if (!isValidNewTRList(stored)) {
    return DEFAULT_TRS.map((t) => ({
      ...t,
      kpiCodes: t.kpiCodes ? [...t.kpiCodes] : undefined,
      kpiLines: t.kpiLines ? [...t.kpiLines] : undefined,
      rMetrics: t.rMetrics.map((r) => ({ ...r })),
    }));
  }

  // Enrich stored TRs with canonical KPI metadata while keeping any custom target edits
  return stored!.map((tr) => {
    const canonicalTr = CANONICAL_TR_DEFINITIONS.find((c) => c.code === tr.code);
    const rMetrics = (tr.rMetrics || []).map((r) => {
      const canonicalR = CANONICAL_R_DEFINITIONS.find((cr) => cr.code === r.code);
      return {
        ...r,
        krCode: tr.code,
        trCode: tr.code,
        kpiCode: r.kpiCode || canonicalR?.kpiCode,
        kpiLabel: r.kpiLabel || canonicalR?.kpiLabel,
        unit: "บาท",
        isCurrency: true,
        isPercentage: false,
      };
    });
    return {
      ...tr,
      kpiCodes: tr.kpiCodes || (canonicalTr ? [...canonicalTr.kpiCodes] : undefined),
      kpiLines: tr.kpiLines || (canonicalTr ? [...canonicalTr.kpiLines] : undefined),
      unit: "บาท",
      isCurrency: true,
      baseTarget: rMetrics.reduce((s, r) => s + (Number(r.targetValue) || 0), 0) || tr.baseTarget,
      rMetrics,
    };
  });
}

function mergeMemberResponsibilities(
  stored?: MemberMetricResponsibility[]
): MemberMetricResponsibility[] {
  if (!Array.isArray(stored) || stored.length === 0) {
    return buildDefaultEqualResponsibilities(CORE_MEMBER_ROSTER);
  }

  // หากยังเป็นโครงสร้างเก่า (R1..R9) ที่ไม่มีคีย์ R01..R08 ให้รีเซ็ตเป็นหารเท่ากันตามโครงสร้าง R01..R08 ใหม่
  const hasNewRKeys = stored.some(
    (m) =>
      m.rResponsibilities &&
      ALL_CANONICAL_R_CODES.some((code) => typeof m.rResponsibilities[code] === "number")
  );
  if (!hasNewRKeys) {
    return buildDefaultEqualResponsibilities(CORE_MEMBER_ROSTER);
  }

  const merged: MemberMetricResponsibility[] = stored.map((s) => {
    const cleanR: Record<string, number> = {};
    Object.entries(s.rResponsibilities || {}).forEach(([k, v]) => {
      if (k.startsWith("R0") || ALL_CANONICAL_R_CODES.includes(k as RCode)) {
        cleanR[k] = Number(v) || 0;
      }
    });
    return {
      memberId: s.memberId,
      memberName: s.memberName,
      rResponsibilities: cleanR,
      tipResponsibilities: {},
    };
  });

  // ไม่ยัดรายชื่อคงที่กลับเข้าไปอัตโนมัติ เพื่อให้คนที่ถูกลบออกจาก Manage Team หายออกจากตารางแบ่งค่า R ถาวร
  return merged;
}

export function getStoredOKRSettings(): OKRSettingsState {
  if (typeof window === "undefined") {
    return {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      krs: normalizeTRList(undefined),
      tips: [],
      memberResponsibilities: mergeMemberResponsibilities([]),
      manualMetrics: { r5Reach: 0, r6Engagement: 0 },
      quarterlyRecords: [],
    };
  }

  try {
    const cached = localStorage.getItem(STORAGE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (isValidNewTRList(parsed?.krs)) {
        return {
          schemaVersion: CURRENT_SCHEMA_VERSION,
          krs: normalizeTRList(parsed.krs),
          tips: [],
          memberResponsibilities: mergeMemberResponsibilities(parsed.memberResponsibilities),
          manualMetrics: { r5Reach: 0, r6Engagement: 0 },
          quarterlyRecords: [],
          lastUpdated: parsed.lastUpdated,
        };
      }
    }
  } catch (e) {
    console.warn("Failed to read TR/R settings from cache:", e);
  }

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    krs: normalizeTRList(undefined),
    tips: [],
    memberResponsibilities: mergeMemberResponsibilities([]),
    manualMetrics: { r5Reach: 0, r6Engagement: 0 },
    quarterlyRecords: [],
  };
}

export function saveStoredOKRSettings(settings: OKRSettingsState): void {
  if (typeof window === "undefined") return;
  try {
    const normalized: OKRSettingsState = {
      ...settings,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      krs: normalizeTRList(settings.krs),
      tips: [],
      memberResponsibilities: mergeMemberResponsibilities(settings.memberResponsibilities),
      lastUpdated: new Date().toISOString(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    window.dispatchEvent(new Event("okr_settings_updated"));
  } catch (e) {
    console.error("Failed to save TR/R settings to cache:", e);
  }
}

export async function fetchOKRSettingsFromSupabase(): Promise<OKRSettingsState> {
  const local = getStoredOKRSettings();

  try {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("okr_settings")
      .select("id, description, target_value")
      .eq("description", "CONFIG_OKR_STATE_JSON")
      .maybeSingle();

    if (!error && data && data.target_value) {
      try {
        const parsed = JSON.parse(data.target_value);
        if (parsed && isValidNewTRList(parsed.krs)) {
          const merged: OKRSettingsState = {
            schemaVersion: CURRENT_SCHEMA_VERSION,
            krs: normalizeTRList(parsed.krs),
            tips: [],
            memberResponsibilities: mergeMemberResponsibilities(parsed.memberResponsibilities),
            manualMetrics: { r5Reach: 0, r6Engagement: 0 },
            quarterlyRecords: [],
            lastUpdated: parsed.lastUpdated || new Date().toISOString(),
          };
          saveStoredOKRSettings(merged);
          return merged;
        }
      } catch (pe) {
        console.warn("Failed to parse CONFIG_OKR_STATE_JSON from Supabase:", pe);
      }
    }
  } catch (e) {
    console.warn("fetchOKRSettingsFromSupabase encountered error:", e);
  }

  return local;
}

export async function saveOKRSettingsToSupabase(
  settings: OKRSettingsState
): Promise<{ success: boolean; error?: string }> {
  const normalized: OKRSettingsState = {
    ...settings,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    krs: normalizeTRList(settings.krs),
    tips: [],
    memberResponsibilities: mergeMemberResponsibilities(settings.memberResponsibilities),
    lastUpdated: new Date().toISOString(),
  };
  saveStoredOKRSettings(normalized);

  // When invoked from browser, enforce Server-Side Admin API Guard
  if (typeof window !== "undefined") {
    const guardRes = await callServerAdminAction("save_okr_allocations", {
      stateJson: normalized,
    });
    if (guardRes.success) {
      return { success: true };
    }
    if (guardRes.error?.includes("403") || guardRes.error?.includes("เฉพาะผู้ดูแลระบบ")) {
      return { success: false, error: guardRes.error };
    }
  }

  try {
    const supabase = createClient();
    const jsonStr = JSON.stringify(normalized);

    const { data: existing } = await supabase
      .from("okr_settings")
      .select("id")
      .eq("description", "CONFIG_OKR_STATE_JSON")
      .maybeSingle();

    if (existing && existing.id) {
      const { error } = await supabase
        .from("okr_settings")
        .update({ target_value: jsonStr, is_active: true })
        .eq("id", existing.id);
      if (error) throw error;
    } else {
      const { error } = await supabase.from("okr_settings").insert([
        {
          type: "KR",
          description: "CONFIG_OKR_STATE_JSON",
          target_value: jsonStr,
          is_active: true,
        },
      ]);
      if (error) throw error;
    }

    return { success: true };
  } catch (err: any) {
    console.error("saveOKRSettingsToSupabase failed:", err);
    return { success: false, error: err?.message || "Failed to persist to Supabase" };
  }
}

/**
 * นำสมาชิกที่ถูกลบใน Manage Team ออกจากตารางจัดสรรค่า R01–R08 โดยไม่รีเซ็ตค่า % ของสมาชิกคนอื่น
 */
export async function removeMemberFromOKRSettings(
  memberId: string,
  memberName?: string
): Promise<OKRSettingsState> {
  const current = await fetchOKRSettingsFromSupabase();
  const cleanName = (memberName || "").trim().toLowerCase();
  const nextResponsibilities = (current.memberResponsibilities || []).filter((m) => {
    if (m.memberId === memberId) return false;
    if (cleanName && (m.memberName || "").trim().toLowerCase() === cleanName) return false;
    return true;
  });
  const nextState: OKRSettingsState = {
    ...current,
    memberResponsibilities: nextResponsibilities,
    lastUpdated: new Date().toISOString(),
  };
  await saveOKRSettingsToSupabase(nextState);
  return nextState;
}

export function computeActiveTarget(
  baseTarget: number,
  allMembersCount: number,
  activeMembersCount: number
): number {
  if (allMembersCount <= 0 || activeMembersCount <= 0) return baseTarget;
  if (activeMembersCount >= allMembersCount) return baseTarget;
  const ratio = Math.min(1, activeMembersCount / allMembersCount);
  return Math.round(baseTarget * ratio);
}

// -------------------------------------------------------------
// REALTIME KPI • TR • R CALCULATION ENGINE
// -------------------------------------------------------------
export interface LinkedRTaskAssistantShare {
  assigneeId: string;
  historicalName?: string;
  percentage: number;
  baht: number;
}

export interface LinkedRTaskItem {
  id: string;
  projectName: string;
  unit: string;
  category: string;
  organization: string;
  status: string;
  isCompleted: boolean;
  isPM: boolean;
  rCode: RCode;
  trCode: TRCode;
  kpiCode: KPICode;
  amountBaht: number;
  ownerAssigneeId: string | null;
  historicalOwnerName?: string;
  ownerPercentage: number;
  ownerBaht: number;
  assistantsBaht: number;
  assistantShares: LinkedRTaskAssistantShare[];
  createdAt?: string;
  completedAt?: string;
  deadline?: string;
}

export interface TaskREntryBreakdown {
  rCode: RCode;
  rName: string;
  trCode: TRCode;
  trName: string;
  kpiCode: KPICode;
  kpiLabel: string;
  amountBaht: number;
  ownerBaht: number;
  assistantsBaht: number;
  assistantBreakdown: LinkedRTaskAssistantShare[];
}

export interface TaskGoalFinancialBreakdown {
  isPM: boolean;
  bucket: "completed" | "pipeline" | "excluded";
  primaryTr: TRCode;
  trCodes: TRCode[];
  rCodes: RCode[];
  kpiCodes: KPICode[];
  okrLinks: string[];
  sectorLabel: string;
  ownerAssigneeId: string | null;
  historicalOwnerName?: string;
  ownerPercentage: number;
  rEntries: TaskREntryBreakdown[];
}

export interface RealtimeMetricProgress {
  code: string;              // R01 .. R08
  trCode?: string;           // TR01, TR02, TR03
  kpiCode?: string;          // KPI1, KPI2, KPI4, KPI5, KPI14
  kpiLabel?: string;
  name: string;
  actual: number;            // ยอดสำเร็จจริง (เฉพาะงานสถานะ completed)
  pipeline: number;          // ยอดอยู่ระหว่างดำเนินงาน (pending + in_progress)
  taskCountCompleted?: number;
  taskCountPipeline?: number;
  linkedTasks?: LinkedRTaskItem[]; // รายการ TASK งานแต่ละงานที่ผูกกับค่า R นี้โดยตรง
  target: number;            // เป้า R มาตรฐาน
  activeTarget: number;      // เป้า R ปรับตามจำนวนคน Active
  percentage: number;        // % เทียบยอดสำเร็จจริง
  portfolioPercentage?: number; // % รวม Pipeline
  unit: string;
  isCurrency?: boolean;
  isPercentage?: boolean;
  status: "on_track" | "warning" | "behind";
  breakdownDetail?: string;
}

export interface RealtimeKRResult {
  kr: KRMetric;              // TR01, TR02, TR03
  actualAchieved: number;    // ยอดสำเร็จจริง (completed)
  pipelineAmount: number;    // ยอด Pipeline (pending + in_progress)
  target: number;            // เป้า TR มาตรฐาน (10.5M, 5.0M, 0.5M)
  activeTarget: number;      // เป้า TR ปรับตามขนาดทีม
  percentage: number;        // % บรรลุจริง
  portfolioPercentage: number; // % รวม Pipeline
  perPersonActual?: number;  // เฉพาะ TR03 (KPI 14 กำไร/คน)
  perPersonPipeline?: number;
  perPersonTarget?: number;
  rResults: RealtimeMetricProgress[];
}

export type RealtimeTRResult = RealtimeKRResult;

export interface RealtimeKPIResult {
  kpi: KPIDefinition;
  actual: number;
  pipeline: number;
  target: number;
  activeTarget: number;
  perPersonActual?: number;
  perPersonPipeline?: number;
  perPersonTarget?: number;
  percentage: number;
  status: "on_track" | "warning" | "behind";
}

export interface RealtimeTIPResult {
  tip: TIPMetric;
  actual: number;
  target: number;
  activeTarget: number;
  percentage: number;
  status: "on_track" | "warning" | "behind";
}

export interface RealtimeOKRSummary {
  krs: RealtimeKRResult[];   // รายการ TR01, TR02, TR03
  trs: RealtimeTRResult[];   // Alias ชัดเจนสำหรับ TR01, TR02, TR03
  kpis: RealtimeKPIResult[]; // รายการ KPI 1, 2, 4, 5, 14
  tips: RealtimeTIPResult[]; // [] (ยกเลิก TIP เดิมแล้ว)
  overallKRScore: number;    // คะแนนความสำเร็จถ่วงน้ำหนักของ TR01–TR03
  overallTRScore: number;
  overallTIPScore: number;
  activeMembersCount: number;

  // TR01 Revenue Breakdown (R01, R02, R03)
  totalRevenuePrivate: number;   // R01 Realized
  totalRevenueGov: number;       // R02 Realized
  totalRevenueCmu: number;       // R03 Realized
  totalRevenueAll: number;       // TR01 Realized
  pipelineRevenuePrivate: number;// R01 Pipeline
  pipelineRevenueGov: number;    // R02 Pipeline
  pipelineRevenueCmu: number;    // R03 Pipeline
  pipelineRevenueAll: number;    // TR01 Pipeline

  // TR02 Save Cost Breakdown (R04, R05)
  totalSaveCostStep: number;     // R04 Realized
  totalSaveCostCmuRsp: number;   // R05 Realized
  totalSaveCostAll: number;      // TR02 Realized
  pipelineSaveCostStep: number;  // R04 Pipeline
  pipelineSaveCostCmuRsp: number;// R05 Pipeline
  pipelineSaveCostAll: number;   // TR02 Pipeline

  // TR03 Profit Breakdown (R06, R07, R08 & KPI 14 กำไร/คน)
  totalProfitPrivate: number;    // R06 Realized
  totalProfitGov: number;        // R07 Realized
  totalProfitCmu: number;        // R08 Realized
  totalProfitAll: number;        // TR03 Realized
  pipelineProfitPrivate: number; // R06 Pipeline
  pipelineProfitGov: number;     // R07 Pipeline
  pipelineProfitCmu: number;     // R08 Pipeline
  pipelineProfitAll: number;     // TR03 Pipeline
  profitPerPersonActual: number; // KPI 14 Realized / คน
  profitPerPersonTarget: number; // KPI 14 Target / คน
  profitPerPersonPipeline: number;

  completedPmCount: number;
  pipelinePmCount: number;

  // Task Counts & Quality Survey Tracking (คงไว้สำหรับรายงานภาพรวมและ ISO)
  totalInternalTasks: number;    // จำนวนงาน STeP เสร็จสิ้น (R04)
  totalExternalTasks: number;    // จำนวนงาน CMU & RSP เสร็จสิ้น (R05)
  internalPipelineCount: number;
  externalPipelineCount: number;
  totalEvaluatedBriefs: number;
  averageSatisfactionRate: number;
  avgInternalSatisfaction?: number;
  avgExternalSatisfaction?: number;
  avgServiceSatisfaction?: number;
  totalInternalEvaluated?: number;
  totalExternalEvaluated?: number;
  totalServiceEvaluated?: number;
}

export function isCcPmProject(brief: any): boolean {
  return isPmRevenueProject(brief);
}

/**
 * ตรวจสอบว่าใบงานทั่วไปนับเข้า R05 (ลดรายจ่ายภายใน CMU และ RSP) หรือไม่
 * (คงชื่อ alias isR3Task ไว้เพื่อไม่ให้โค้ดเดิมที่เรียกใช้พัง)
 */
export function isR05Task(b: any): boolean {
  return isR05CmuOrRspSaveCostTask(b);
}

export function isR04Task(b: any): boolean {
  return !isPmRevenueProject(b) && !isR05CmuOrRspSaveCostTask(b);
}

export const isR3Task = isR05Task;
export const isR1Task = isR04Task;

/**
 * คำนวณมูลค่า Save Cost (บาท) สำหรับงานบริการทั่วไป (TR02: R04 / R05)
 * หมายเหตุ: งาน PM โครงการจะไม่ถูกนำมาคิดซ้ำใน TR02 เพราะนับเข้า TR01 (รายได้) และ TR03 (กำไร) แล้ว
 */
export function computeTaskSaveCostBaht(brief: any): number {
  if (!brief) return 0;
  if (isPmRevenueProject(brief)) return 0;
  if (isQuotationTask(brief)) return 100;

  const details = brief.details || {};
  if (details.save_cost !== undefined && details.save_cost !== null && details.save_cost !== "") {
    const stored = Number(details.save_cost);
    if (!isNaN(stored) && (stored > 0 || details.manual_zero_save_cost === true)) {
      return Math.max(0, stored);
    }
  }
  const category = details.category || details.type || details.service;
  const std = getStandardPriceForTask(brief.unit, category, brief.project_name);
  if (std !== null) {
    return Math.max(0, std);
  }
  if (details.revenue !== undefined && details.revenue !== null) {
    return Math.max(0, Number(details.revenue) || 0);
  }
  if (details.project_value !== undefined && details.project_value !== null) {
    return Math.max(0, Number(details.project_value) || 0);
  }
  return 0;
}

/**
 * คำนวณรายรับและกำไรสุทธิของโครงการ PM (สำหรับ TR01 และ TR03)
 */
export function computePmRevenueAndProfit(brief: any): {
  revenue: number;
  cost: number;
  profit: number;
  sector: PmRevenueSector;
} {
  const details = brief?.details || {};
  const revenue = Math.max(0, Number(details.revenue) || 0);
  const cost = Math.max(0, Number(details.cost) || 0);
  const rawProfit =
    details.profit !== undefined && details.profit !== null && details.profit !== ""
      ? Number(details.profit)
      : revenue - cost;
  const profit = Math.max(0, rawProfit || 0);
  const sector = resolvePmRevenueSector(brief);
  return { revenue, cost, profit, sector };
}

/**
 * คำนวณความเชื่อมโยงตัวชี้วัด KPI • TR • R และสัดส่วนยอดเงิน (Owner + Assistants) ของใบงานเดียวแบบสมบูรณ์
 * ใช้ร่วมกันทั้งในหน้าต่างรายละเอียดงาน (BriefDetailsModal), กระดานงาน (AssignmentsView) และหน้าวิเคราะห์ Insights
 */
export function computeTaskGoalBreakdown(brief: any): TaskGoalFinancialBreakdown {
  const mapping = resolveTaskGoalMapping(brief);
  const details = brief?.details || {};
  const rawStatus = String(brief?.status || "").toLowerCase();
  const isExcluded =
    !brief ||
    rawStatus === "cancelled" ||
    rawStatus === "cancel" ||
    rawStatus === "purged" ||
    details.is_deleted === true ||
    details.is_permanently_deleted === true ||
    details.is_test === true;
  const isCompleted = !isExcluded && (rawStatus === "completed" || rawStatus === "complete");
  const bucket: "completed" | "pipeline" | "excluded" = isExcluded
    ? "excluded"
    : isCompleted
    ? "completed"
    : "pipeline";

  const rawAssistants: Array<{ assignee_id?: string; historical_name?: string; name?: string; percentage?: number }> = Array.isArray(details.assistants)
    ? details.assistants.filter((a: any) => a && (a.assignee_id || a.historical_name) && Number(a.percentage) > 0)
    : [];
  const totalAstPct = Math.min(
    100,
    rawAssistants.reduce((sum, a) => sum + (Number(a.percentage) || 0), 0)
  );
  const ownerPercentage = Math.max(0, 100 - totalAstPct);

  const buildEntry = (rCode: RCode, amountBaht: number): TaskREntryBreakdown => {
    const rDef = CANONICAL_R_DEFINITIONS.find((d) => d.code === rCode)!;
    const trDef = CANONICAL_TR_DEFINITIONS.find((t) => t.code === rDef.trCode)!;
    const assistantBreakdown: LinkedRTaskAssistantShare[] = rawAssistants.map((a) => {
      const pct = Number(a.percentage) || 0;
      return {
        assigneeId: String(a.assignee_id || ""),
        historicalName: a.historical_name || a.name || undefined,
        percentage: pct,
        baht: Math.round((amountBaht * pct) / 100),
      };
    });
    const assistantsBaht = assistantBreakdown.reduce((s, a) => s + a.baht, 0);
    const ownerBaht = Math.max(0, amountBaht - assistantsBaht);
    return {
      rCode,
      rName: rDef.name,
      trCode: rDef.trCode,
      trName: trDef.name,
      kpiCode: rDef.kpiCode,
      kpiLabel: rDef.kpiLabel,
      amountBaht,
      ownerBaht,
      assistantsBaht,
      assistantBreakdown,
    };
  };

  let sectorLabel = "ภายใน STeP (R04)";
  const rEntries: TaskREntryBreakdown[] = [];

  if (mapping.isPmProject) {
    const { revenue, profit, sector } = computePmRevenueAndProfit(brief);
    const revCode: RCode = sector === "private" ? "R01" : sector === "cmu" ? "R03" : "R02";
    const profCode: RCode = sector === "private" ? "R06" : sector === "cmu" ? "R08" : "R07";
    sectorLabel =
      sector === "private"
        ? "โครงการ PM • ภาคเอกชน (R01 / R06)"
        : sector === "cmu"
        ? "โครงการ PM • มช. / CMU (R03 / R08)"
        : "โครงการ PM • ภาครัฐ (R02 / R07)";
    rEntries.push(buildEntry(revCode, revenue));
    rEntries.push(buildEntry(profCode, profit));
  } else {
    const saveCost = computeTaskSaveCostBaht(brief);
    const rCode: RCode = mapping.rCodes[0] || (isR05CmuOrRspSaveCostTask(brief) ? "R05" : "R04");
    sectorLabel =
      rCode === "R05"
        ? "งานบริการภายใน CMU & RSP (R05)"
        : "งานบริการภายใน STeP (R04)";
    rEntries.push(buildEntry(rCode, saveCost));
  }

  return {
    isPM: mapping.isPmProject,
    bucket,
    primaryTr: mapping.primaryTr,
    trCodes: mapping.trCodes,
    rCodes: mapping.rCodes,
    kpiCodes: mapping.kpiCodes,
    okrLinks: mapping.okrLinks,
    sectorLabel,
    ownerAssigneeId: brief?.assignee_id || null,
    historicalOwnerName: details.historical_owner_name || details.assignee_name || undefined,
    ownerPercentage,
    rEntries,
  };
}

export function computeRealtimeMetrics(
  briefs: any[],
  settings: OKRSettingsState,
  activeOperationalMembersCount: number = 12,
  totalTeamCapacityCount: number = 12
): RealtimeOKRSummary {
  const safeMembersCount = Math.max(1, activeOperationalMembersCount || 12);
  const safeCapacityCount = Math.max(safeMembersCount, totalTeamCapacityCount || 12);

  // กฎเหล็กข้อ 1: คัดกรองงานที่ถูกลบ งานขยะ และงานทดสอบออกทั้งหมด
  const validBriefs = (briefs || []).filter((b: any) => {
    if (!b || b.status === "purged" || b.status === "cancelled" || b.status === "cancel") {
      return false;
    }
    const d = b.details || {};
    if (d.is_deleted === true || d.is_permanently_deleted === true || d.is_test === true) {
      return false;
    }
    return true;
  });

  // ตัวแปรสะสมยอดสำหรับ R01 - R08 (แยกชัดเจนระหว่าง Realized [completed] กับ Pipeline [pending/in_progress])
  const realizedByR: Record<RCode, number> = {
    R01: 0, R02: 0, R03: 0, R04: 0, R05: 0, R06: 0, R07: 0, R08: 0,
  };
  const pipelineByR: Record<RCode, number> = {
    R01: 0, R02: 0, R03: 0, R04: 0, R05: 0, R06: 0, R07: 0, R08: 0,
  };
  const completedCountByR: Record<RCode, number> = {
    R01: 0, R02: 0, R03: 0, R04: 0, R05: 0, R06: 0, R07: 0, R08: 0,
  };
  const pipelineCountByR: Record<RCode, number> = {
    R01: 0, R02: 0, R03: 0, R04: 0, R05: 0, R06: 0, R07: 0, R08: 0,
  };
  const linkedTasksByR: Record<RCode, LinkedRTaskItem[]> = {
    R01: [], R02: [], R03: [], R04: [], R05: [], R06: [], R07: [], R08: [],
  };

  let completedPmCount = 0;
  let pipelinePmCount = 0;
  let internalCompletedCount = 0;
  let externalCompletedCount = 0;
  let internalPipelineCount = 0;
  let externalPipelineCount = 0;

  let allSatisfactionSum = 0;
  let allSatisfactionCount = 0;
  let internalSatisfactionSum = 0;
  let internalSatisfactionCount = 0;
  let externalSatisfactionSum = 0;
  let externalSatisfactionCount = 0;
  let serviceSatisfactionSum = 0;
  let serviceSatisfactionCount = 0;

  validBriefs.forEach((b: any) => {
    const isCompleted = b.status === "completed" || b.status === "complete";
    const details = b.details || {};
    const breakdown = computeTaskGoalBreakdown(b);
    const isPM = breakdown.isPM;

    breakdown.rEntries.forEach((entry) => {
      const code = entry.rCode;
      if (isCompleted) {
        realizedByR[code] += entry.amountBaht;
        completedCountByR[code]++;
      } else {
        pipelineByR[code] += entry.amountBaht;
        pipelineCountByR[code]++;
      }

      linkedTasksByR[code].push({
        id: b.id,
        projectName: b.project_name || "ไม่ระบุชื่องาน",
        unit: b.unit || "creative",
        category: details.category || details.type || details.service || "-",
        organization: details.organization || b.decision_maker || "STeP",
        status: b.status || "pending",
        isCompleted,
        isPM,
        rCode: code,
        trCode: entry.trCode,
        kpiCode: entry.kpiCode,
        amountBaht: entry.amountBaht,
        ownerAssigneeId: breakdown.ownerAssigneeId,
        historicalOwnerName: breakdown.historicalOwnerName,
        ownerPercentage: breakdown.ownerPercentage,
        ownerBaht: entry.ownerBaht,
        assistantsBaht: entry.assistantsBaht,
        assistantShares: entry.assistantBreakdown,
        createdAt: b.created_at,
        completedAt: b.completed_at,
        deadline: b.deadline || details.usage_date || details.publish_date,
      });
    });

    if (isPM) {
      if (isCompleted) completedPmCount++;
      else pipelinePmCount++;
    } else {
      const isExtCmuRsp = breakdown.rCodes.includes("R05");
      if (isCompleted) {
        if (isExtCmuRsp) externalCompletedCount++;
        else internalCompletedCount++;
      } else {
        if (isExtCmuRsp) externalPipelineCount++;
        else internalPipelineCount++;
      }
    }

    // ประมวลผลคะแนนแบบประเมินความพึงพอใจจริง (คงไว้สำหรับรายงานภาพรวมคุณภาพบริการ)
    if (isCompleted) {
      const scores = details.satisfaction_scores;
      let realSatScore: number | null = null;
      if (typeof scores?.averagePercent === "number" && details.survey_status !== "declined") {
        realSatScore = scores.averagePercent;
      } else if (typeof scores?.accuracy === "number" && details.survey_status !== "declined") {
        const sum =
          scores.accuracy +
          (scores.timeliness || scores.accuracy) +
          (scores.quality || scores.accuracy) +
          (scores.attentiveness || scores.accuracy) +
          (scores.ownership || scores.accuracy);
        realSatScore = Math.round((sum / 25) * 100);
      } else if (
        (details.survey_status === "completed" ||
          (typeof details.satisfaction_rate === "number" && details.satisfaction_rate > 0)) &&
        details.survey_status !== "declined"
      ) {
        realSatScore = Number(details.satisfaction_rate);
      }

      if (realSatScore !== null) {
        allSatisfactionSum += realSatScore;
        allSatisfactionCount++;
        if (isPM) {
          serviceSatisfactionSum += realSatScore;
          serviceSatisfactionCount++;
        } else if (isR05CmuOrRspSaveCostTask(b)) {
          externalSatisfactionSum += realSatScore;
          externalSatisfactionCount++;
        } else {
          internalSatisfactionSum += realSatScore;
          internalSatisfactionCount++;
        }
      }
    }
  });

  // เรียงลำดับรายการ Task ในแต่ละค่า R: งาน Completed ขึ้นก่อน ตามด้วย Pipeline เรียงจากยอดเงินมากไปน้อย
  ALL_CANONICAL_R_CODES.forEach((code) => {
    linkedTasksByR[code].sort((a, b) => {
      if (a.isCompleted !== b.isCompleted) return a.isCompleted ? -1 : 1;
      return b.amountBaht - a.amountBaht;
    });
  });

  const avgOverallSatisfaction =
    allSatisfactionCount > 0 ? Math.round((allSatisfactionSum / allSatisfactionCount) * 10) / 10 : 0;
  const avgInternalSatisfaction =
    internalSatisfactionCount > 0
      ? Math.round((internalSatisfactionSum / internalSatisfactionCount) * 10) / 10
      : 0;
  const avgExternalSatisfaction =
    externalSatisfactionCount > 0
      ? Math.round((externalSatisfactionSum / externalSatisfactionCount) * 10) / 10
      : 0;
  const avgServiceSatisfaction =
    serviceSatisfactionCount > 0
      ? Math.round((serviceSatisfactionSum / serviceSatisfactionCount) * 10) / 10
      : 0;

  const scaleTarget = (base: number) =>
    computeActiveTarget(base, safeCapacityCount, safeMembersCount);

  const normalizedTRs = normalizeTRList(settings?.krs);

  const trResults: RealtimeTRResult[] = normalizedTRs.map((trConfig) => {
    const rResults: RealtimeMetricProgress[] = trConfig.rMetrics.map((rCfg) => {
      const code = rCfg.code as RCode;
      const actual = realizedByR[code] ?? 0;
      const pipeline = pipelineByR[code] ?? 0;
      const completedCnt = completedCountByR[code] ?? 0;
      const pipelineCnt = pipelineCountByR[code] ?? 0;
      const baseTarget = Number(rCfg.targetValue) || 0;
      const activeTarget = scaleTarget(baseTarget);
      const pct = activeTarget > 0 ? Math.min(100, Math.round((actual / activeTarget) * 1000) / 10) : 0;
      const portfolioPct =
        activeTarget > 0
          ? Math.min(100, Math.round(((actual + pipeline) / activeTarget) * 1000) / 10)
          : 0;

      const status: "on_track" | "warning" | "behind" =
        actual >= activeTarget
          ? "on_track"
          : actual + pipeline >= activeTarget * 0.5 || pct >= 50
          ? "warning"
          : "behind";

      const detailParts: string[] = [
        `รับรู้จริง ฿${actual.toLocaleString()} (${completedCnt} งานเสร็จ)`,
      ];
      if (pipeline > 0 || pipelineCnt > 0) {
        detailParts.push(`Pipeline ฿${pipeline.toLocaleString()} (${pipelineCnt} งานกำลังทำ)`);
      }
      detailParts.push(`เป้า ฿${activeTarget.toLocaleString()}`);

      return {
        code: rCfg.code,
        trCode: trConfig.code,
        kpiCode: rCfg.kpiCode,
        kpiLabel: rCfg.kpiLabel,
        name: rCfg.name,
        actual,
        pipeline,
        taskCountCompleted: completedCnt,
        taskCountPipeline: pipelineCnt,
        linkedTasks: linkedTasksByR[code] || [],
        target: baseTarget,
        activeTarget,
        percentage: Math.round(pct),
        portfolioPercentage: Math.round(portfolioPct),
        unit: "บาท",
        isCurrency: true,
        isPercentage: false,
        status,
        breakdownDetail: detailParts.join(" • "),
      };
    });

    const trActual = rResults.reduce((s, r) => s + r.actual, 0);
    const trPipeline = rResults.reduce((s, r) => s + r.pipeline, 0);
    const trRawTarget = computeTRTargetFromR(trConfig);
    const trActiveTarget = scaleTarget(trRawTarget);
    const trPct =
      trActiveTarget > 0 ? Math.min(100, Math.round((trActual / trActiveTarget) * 100)) : 0;
    const trPortfolioPct =
      trActiveTarget > 0
        ? Math.min(100, Math.round(((trActual + trPipeline) / trActiveTarget) * 100))
        : 0;

    const isTR03 = trConfig.code === "TR03";

    return {
      kr: trConfig,
      actualAchieved: trActual,
      pipelineAmount: trPipeline,
      target: trRawTarget,
      activeTarget: trActiveTarget,
      percentage: trPct,
      portfolioPercentage: trPortfolioPct,
      ...(isTR03
        ? {
            perPersonActual: Math.round(trActual / safeMembersCount),
            perPersonPipeline: Math.round(trPipeline / safeMembersCount),
            perPersonTarget: Math.round(trActiveTarget / safeMembersCount),
          }
        : {}),
      rResults,
    };
  });

  // คำนวณ KPI 1, 2, 4, 5, 14 จากผลลัพธ์ R01 - R08 โดยตรง
  const allRProgressMap = new Map<string, RealtimeMetricProgress>();
  trResults.forEach((tr) => {
    tr.rResults.forEach((r) => allRProgressMap.set(r.code, r));
  });

  const kpiResults: RealtimeKPIResult[] = CANONICAL_KPIS.map((kpiDef) => {
    const actual = kpiDef.rCodes.reduce(
      (s, code) => s + (allRProgressMap.get(code)?.actual ?? 0),
      0
    );
    const pipeline = kpiDef.rCodes.reduce(
      (s, code) => s + (allRProgressMap.get(code)?.pipeline ?? 0),
      0
    );
    const baseTarget = kpiDef.rCodes.reduce(
      (s, code) => s + (allRProgressMap.get(code)?.target ?? 0),
      0
    ) || kpiDef.baseTarget;
    const activeTarget = kpiDef.rCodes.reduce(
      (s, code) => s + (allRProgressMap.get(code)?.activeTarget ?? 0),
      0
    ) || scaleTarget(baseTarget);

    const pct = activeTarget > 0 ? Math.min(100, Math.round((actual / activeTarget) * 100)) : 0;
    const status: "on_track" | "warning" | "behind" =
      actual >= activeTarget
        ? "on_track"
        : actual + pipeline >= activeTarget * 0.5 || pct >= 50
        ? "warning"
        : "behind";

    return {
      kpi: kpiDef,
      actual,
      pipeline,
      target: baseTarget,
      activeTarget,
      ...(kpiDef.isPerPersonMetric
        ? {
            perPersonActual: Math.round(actual / safeMembersCount),
            perPersonPipeline: Math.round(pipeline / safeMembersCount),
            perPersonTarget: Math.round(activeTarget / safeMembersCount),
          }
        : {}),
      percentage: pct,
      status,
    };
  });

  // คะแนนความสำเร็จรวมถ่วงน้ำหนักของ TR01 - TR03
  const totalWeight = trResults.reduce((s, t) => s + (t.kr.weightPercent || 33.3), 0);
  const overallTRScore =
    totalWeight > 0
      ? Math.round(
          trResults.reduce((s, t) => s + t.percentage * (t.kr.weightPercent || 33.3), 0) /
            totalWeight
        )
      : 0;

  const totalRevenuePrivate = realizedByR.R01;
  const totalRevenueGov = realizedByR.R02;
  const totalRevenueCmu = realizedByR.R03;
  const totalRevenueAll = totalRevenuePrivate + totalRevenueGov + totalRevenueCmu;

  const pipelineRevenuePrivate = pipelineByR.R01;
  const pipelineRevenueGov = pipelineByR.R02;
  const pipelineRevenueCmu = pipelineByR.R03;
  const pipelineRevenueAll = pipelineRevenuePrivate + pipelineRevenueGov + pipelineRevenueCmu;

  const totalSaveCostStep = realizedByR.R04;
  const totalSaveCostCmuRsp = realizedByR.R05;
  const totalSaveCostAll = totalSaveCostStep + totalSaveCostCmuRsp;

  const pipelineSaveCostStep = pipelineByR.R04;
  const pipelineSaveCostCmuRsp = pipelineByR.R05;
  const pipelineSaveCostAll = pipelineSaveCostStep + pipelineSaveCostCmuRsp;

  const totalProfitPrivate = realizedByR.R06;
  const totalProfitGov = realizedByR.R07;
  const totalProfitCmu = realizedByR.R08;
  const totalProfitAll = totalProfitPrivate + totalProfitGov + totalProfitCmu;

  const pipelineProfitPrivate = pipelineByR.R06;
  const pipelineProfitGov = pipelineByR.R07;
  const pipelineProfitCmu = pipelineByR.R08;
  const pipelineProfitAll = pipelineProfitPrivate + pipelineProfitGov + pipelineProfitCmu;

  const tr03Res = trResults.find((t) => t.kr.code === "TR03");
  const tr03ActiveTarget = tr03Res?.activeTarget ?? 500000;

  return {
    krs: trResults,
    trs: trResults,
    kpis: kpiResults,
    tips: [],
    overallKRScore: overallTRScore,
    overallTRScore,
    overallTIPScore: overallTRScore,
    activeMembersCount: safeMembersCount,

    totalRevenuePrivate,
    totalRevenueGov,
    totalRevenueCmu,
    totalRevenueAll,
    pipelineRevenuePrivate,
    pipelineRevenueGov,
    pipelineRevenueCmu,
    pipelineRevenueAll,

    totalSaveCostStep,
    totalSaveCostCmuRsp,
    totalSaveCostAll,
    pipelineSaveCostStep,
    pipelineSaveCostCmuRsp,
    pipelineSaveCostAll,

    totalProfitPrivate,
    totalProfitGov,
    totalProfitCmu,
    totalProfitAll,
    pipelineProfitPrivate,
    pipelineProfitGov,
    pipelineProfitCmu,
    pipelineProfitAll,
    profitPerPersonActual: Math.round(totalProfitAll / safeMembersCount),
    profitPerPersonTarget: Math.round(tr03ActiveTarget / safeMembersCount),
    profitPerPersonPipeline: Math.round(pipelineProfitAll / safeMembersCount),

    completedPmCount,
    pipelinePmCount,
    totalInternalTasks: internalCompletedCount,
    totalExternalTasks: externalCompletedCount,
    internalPipelineCount,
    externalPipelineCount,
    totalEvaluatedBriefs: allSatisfactionCount,
    averageSatisfactionRate: avgOverallSatisfaction,
    avgInternalSatisfaction,
    avgExternalSatisfaction,
    avgServiceSatisfaction,
    totalInternalEvaluated: internalSatisfactionCount,
    totalExternalEvaluated: externalSatisfactionCount,
    totalServiceEvaluated: serviceSatisfactionCount,
  };
}

/**
 * Compute Satisfaction Survey Analytics (5-Dimension Averages for Quality & ISO Reporting)
 */
export function computeSatisfactionAnalytics(briefs: any[]): SatisfactionAnalytics {
  const completedBriefs = (briefs || []).filter(
    (b) => b && (b.status === "completed" || b.status === "complete") && !b.details?.is_deleted && !b.details?.is_permanently_deleted && b.status !== "purged"
  );
  const totalCompletedTasks = completedBriefs.length;

  let evaluatedCount = 0;
  let sentCount = 0;
  let declinedCount = 0;

  let accSum = 0;
  let timeSum = 0;
  let qualSum = 0;
  let attSum = 0;
  let ownSum = 0;
  let dimCount = 0;

  let overallPercentSum = 0;
  const byUnit: Record<string, { count: number; sum: number; average: number }> = {};

  completedBriefs.forEach((b) => {
    const details = b.details || {};
    const unit = (b.unit || "other").toLowerCase();
    const scores = details.satisfaction_scores;

    let taskPercent: number | null = null;
    if (typeof scores?.averagePercent === "number") {
      taskPercent = scores.averagePercent;
    } else if (typeof scores?.accuracy === "number") {
      const sum =
        scores.accuracy +
        (scores.timeliness || scores.accuracy) +
        (scores.quality || scores.accuracy) +
        (scores.attentiveness || scores.accuracy) +
        (scores.ownership || scores.accuracy);
      taskPercent = Math.round((sum / 25) * 100);
    } else if (
      typeof details.satisfaction_rate === "number" &&
      (details.satisfaction_rate > 0 || details.survey_status === "completed")
    ) {
      taskPercent = Number(details.satisfaction_rate);
    }

    const isDeclined = details.survey_status === "declined";
    if (isDeclined) {
      declinedCount += 1;
    }

    const isEvaluated =
      !isDeclined &&
      taskPercent !== null &&
      (details.survey_status === "completed" ||
        Boolean(scores) ||
        (typeof details.satisfaction_rate === "number" && details.satisfaction_rate > 0));

    if (isEvaluated && taskPercent !== null) {
      evaluatedCount += 1;
      overallPercentSum += taskPercent;

      const acc =
        typeof scores?.accuracy === "number"
          ? scores.accuracy
          : Math.round((taskPercent / 100) * 5 * 10) / 10;
      const time = typeof scores?.timeliness === "number" ? scores.timeliness : acc;
      const qual = typeof scores?.quality === "number" ? scores.quality : acc;
      const att = typeof scores?.attentiveness === "number" ? scores.attentiveness : acc;
      const own = typeof scores?.ownership === "number" ? scores.ownership : acc;

      accSum += acc;
      timeSum += time;
      qualSum += qual;
      attSum += att;
      ownSum += own;
      dimCount += 1;

      if (!byUnit[unit]) {
        byUnit[unit] = { count: 0, sum: 0, average: 0 };
      }
      byUnit[unit].count += 1;
      byUnit[unit].sum += taskPercent;
      byUnit[unit].average = Math.round((byUnit[unit].sum / byUnit[unit].count) * 10) / 10;
    } else if (!isDeclined) {
      sentCount += 1;
    }
  });

  const overallAverage =
    evaluatedCount > 0 ? Math.round((overallPercentSum / evaluatedCount) * 10) / 10 : 0;
  const responseRate =
    totalCompletedTasks > 0 ? Math.round((evaluatedCount / totalCompletedTasks) * 100) : 0;

  const dimensions = {
    accuracy: dimCount > 0 ? Math.round((accSum / dimCount) * 10) / 10 : 0,
    timeliness: dimCount > 0 ? Math.round((timeSum / dimCount) * 10) / 10 : 0,
    quality: dimCount > 0 ? Math.round((qualSum / dimCount) * 10) / 10 : 0,
    attentiveness: dimCount > 0 ? Math.round((attSum / dimCount) * 10) / 10 : 0,
    ownership: dimCount > 0 ? Math.round((ownSum / dimCount) * 10) / 10 : 0,
  };

  const formattedByUnit: Record<string, { count: number; average: number }> = {};
  Object.keys(byUnit).forEach((k) => {
    formattedByUnit[k] = { count: byUnit[k].count, average: byUnit[k].average };
  });

  return {
    overallAverage,
    totalCompletedTasks,
    evaluatedCount,
    sentCount,
    declinedCount,
    responseRate,
    dimensions,
    byUnit: formattedByUnit,
  };
}

export interface FiscalYearInfo {
  fiscalYear: number;
  thaiFiscalYear: number;
  fiscalQuarter: number;
  fiscalQuarterName: string;
  fiscalYearStart: Date;
  fiscalYearEnd: Date;
  fiscalQuarterStart: Date;
  fiscalQuarterEnd: Date;
  currentWeekOfFiscalYear: number;
  currentMonthOfFiscalYear: number;
  currentWeekOfQuarter: number;
  label: string;
}

export function getFiscalYearInfo(date: Date = new Date()): FiscalYearInfo {
  const month = date.getMonth();
  const year = date.getFullYear();

  let fiscalYear: number;
  let fiscalQuarter: number;
  let fiscalYearStart: Date;
  let fiscalYearEnd: Date;
  let fiscalQuarterStart: Date;
  let fiscalQuarterEnd: Date;

  if (month >= 9) {
    fiscalYear = year + 1;
    fiscalQuarter = 1;
    fiscalYearStart = new Date(year, 9, 1, 0, 0, 0);
    fiscalYearEnd = new Date(year + 1, 8, 30, 23, 59, 59);
    fiscalQuarterStart = new Date(year, 9, 1, 0, 0, 0);
    fiscalQuarterEnd = new Date(year, 11, 31, 23, 59, 59);
  } else {
    fiscalYear = year;
    fiscalYearStart = new Date(year - 1, 9, 1, 0, 0, 0);
    fiscalYearEnd = new Date(year, 8, 30, 23, 59, 59);

    if (month <= 2) {
      fiscalQuarter = 2;
      fiscalQuarterStart = new Date(year, 0, 1, 0, 0, 0);
      fiscalQuarterEnd = new Date(year, 2, 31, 23, 59, 59);
    } else if (month <= 5) {
      fiscalQuarter = 3;
      fiscalQuarterStart = new Date(year, 3, 1, 0, 0, 0);
      fiscalQuarterEnd = new Date(year, 5, 30, 23, 59, 59);
    } else {
      fiscalQuarter = 4;
      fiscalQuarterStart = new Date(year, 6, 1, 0, 0, 0);
      fiscalQuarterEnd = new Date(year, 8, 30, 23, 59, 59);
    }
  }

  const thaiFiscalYear = fiscalYear + 543;
  const diffTime = Math.max(1, date.getTime() - fiscalYearStart.getTime());
  const diffDays = Math.floor(diffTime / (24 * 3600 * 1000));
  const currentWeekOfFiscalYear = Math.min(52, Math.max(1, Math.ceil(diffDays / 7)));
  const currentMonthOfFiscalYear = month >= 9 ? month - 8 : month + 4;
  const diffQTime = Math.max(1, date.getTime() - fiscalQuarterStart.getTime());
  const diffQDays = Math.floor(diffQTime / (24 * 3600 * 1000));
  const currentWeekOfQuarter = Math.min(13, Math.max(1, Math.ceil(diffQDays / 7)));

  const quarterLabels: Record<number, string> = {
    1: "Q1 (ต.ค. - ธ.ค.)",
    2: "Q2 (ม.ค. - มี.ค.)",
    3: "Q3 (เม.ย. - มิ.ย.)",
    4: "Q4 (ก.ค. - ก.ย.)",
  };

  return {
    fiscalYear,
    thaiFiscalYear,
    fiscalQuarter,
    fiscalQuarterName: quarterLabels[fiscalQuarter] || `Q${fiscalQuarter}`,
    fiscalYearStart,
    fiscalYearEnd,
    fiscalQuarterStart,
    fiscalQuarterEnd,
    currentWeekOfFiscalYear,
    currentMonthOfFiscalYear,
    currentWeekOfQuarter,
    label: `ปีงบประมาณ ${thaiFiscalYear} (1 ต.ค. - 30 ก.ย.)`,
  };
}

/**
 * คำนวณ Pacing และความคืบหน้าของตัวชี้วัดรายบุคคล (R01–R08 และสรุป TR01–TR03)
 * เชื่อมโยงทั้ง % โควต้ารายบุคคล และส่วนแบ่งผลงานจริง (Owner % + Assistant %) จากทุก Task ในระบบ
 */
export function computeMemberPacingAlerts(
  memberId: string,
  memberName: string,
  settings: OKRSettingsState,
  briefs: any[],
  _memberUnit?: string,
  totalOpsCount: number = 12
): MemberPacingSummary {
  const now = new Date();
  const fiscal = getFiscalYearInfo(now);

  const currentQuarter = fiscal.fiscalQuarter;
  const currentWeekOfYear = fiscal.currentWeekOfFiscalYear;
  const currentMonthOfYear = fiscal.currentMonthOfFiscalYear;
  const currentWeekOfQuarter = fiscal.currentWeekOfQuarter;

  const validBriefs = (briefs || []).filter((b: any) => {
    if (!b || b.status === "cancelled" || b.status === "cancel" || b.status === "purged") {
      return false;
    }
    const d = b.details || {};
    if (d.is_deleted === true || d.is_permanently_deleted === true || d.is_test === true) {
      return false;
    }
    return true;
  });

  // คำนวณสัดส่วนการมีส่วนร่วมของสมาชิกในแต่ละใบงาน (Owner % หรือ Assistant %)
  const getMemberSharePct = (b: any): number => {
    const details = b?.details || {};
    const isOwner = b.assignee_id === memberId;
    const assistants = (details.assistants || []).filter(
      (a: any) => a.assignee_id && Number(a.percentage) > 0
    );
    if (assistants.length > 0) {
      if (isOwner) {
        const totalAst = assistants.reduce(
          (s: number, a: any) => s + (Number(a.percentage) || 0),
          0
        );
        return Math.max(0, 100 - totalAst);
      }
      const ast = assistants.find((a: any) => a.assignee_id === memberId);
      return Number(ast?.percentage) || 0;
    }
    return isOwner ? 100 : 0;
  };

  const memberTasks = validBriefs.filter((b: any) => getMemberSharePct(b) > 0);
  const completedMemberTasks = memberTasks.filter(
    (b) => b.status === "completed" || b.status === "complete"
  );
  const pipelineMemberTasks = memberTasks.filter(
    (b) => b.status !== "completed" && b.status !== "complete"
  );

  const getTaskCompletedTime = (b: any): number => {
    if (b.completed_at) return new Date(b.completed_at).getTime();
    if (b.details?.completed_at) return new Date(b.details.completed_at).getTime();
    if (b.updated_at) return new Date(b.updated_at).getTime();
    if (b.created_at) return new Date(b.created_at).getTime();
    return 0;
  };

  const startOfWeek = new Date(now);
  const day = startOfWeek.getDay();
  const diffToMonday = (day === 0 ? -6 : 1) - day;
  startOfWeek.setDate(startOfWeek.getDate() + diffToMonday);
  startOfWeek.setHours(0, 0, 0, 0);
  const startOfWeekTime = startOfWeek.getTime();

  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  const startOfMonthTime = startOfMonth.getTime();
  const startOfQuarterTime = fiscal.fiscalQuarterStart.getTime();

  const tasksThisWeek = completedMemberTasks.filter(
    (b) => getTaskCompletedTime(b) >= startOfWeekTime
  );
  const tasksThisMonth = completedMemberTasks.filter(
    (b) => getTaskCompletedTime(b) >= startOfMonthTime
  );
  const tasksThisQuarter = completedMemberTasks.filter(
    (b) => getTaskCompletedTime(b) >= startOfQuarterTime
  );

  // คำนวณส่วนแบ่งเงินบาทของสมาชิกคนนี้สำหรับรหัส R ที่ระบุจากรายการงานที่ส่งเข้ามา
  const calcMemberBahtForR = (tasksList: any[], rCode: string): number => {
    let sum = 0;
    tasksList.forEach((b) => {
      const sharePct = getMemberSharePct(b);
      if (sharePct <= 0) return;

      const isPM = isPmRevenueProject(b);
      if (isPM) {
        const { revenue, profit, sector } = computePmRevenueAndProfit(b);
        if (rCode === "R01" && sector === "private") {
          sum += Math.round((revenue * sharePct) / 100);
        } else if (rCode === "R02" && sector === "government") {
          sum += Math.round((revenue * sharePct) / 100);
        } else if (rCode === "R03" && sector === "cmu") {
          sum += Math.round((revenue * sharePct) / 100);
        } else if (rCode === "R06" && sector === "private") {
          sum += Math.round((profit * sharePct) / 100);
        } else if (rCode === "R07" && sector === "government") {
          sum += Math.round((profit * sharePct) / 100);
        } else if (rCode === "R08" && sector === "cmu") {
          sum += Math.round((profit * sharePct) / 100);
        }
      } else {
        const saveCost = computeTaskSaveCostBaht(b);
        const isExt = isR05CmuOrRspSaveCostTask(b);
        if (rCode === "R04" && !isExt) {
          sum += Math.round((saveCost * sharePct) / 100);
        } else if (rCode === "R05" && isExt) {
          sum += Math.round((saveCost * sharePct) / 100);
        }
      }
    });
    return sum;
  };

  const normalizedTRs = normalizeTRList(settings?.krs);
  const allRMetrics = normalizedTRs.flatMap((tr) => tr.rMetrics);

  const resp = findMemberResponsibility(
    settings?.memberResponsibilities,
    memberId,
    memberName
  );
  const defaultEqualPct = Math.round((100 / Math.max(1, totalOpsCount || 12)) * 100) / 100;

  const pacingMetrics: MemberPacingMetric[] = [];
  let monthlyAtRiskCount = 0;
  let monthlyBehindCount = 0;
  let quarterlyAtRiskCount = 0;
  let quarterlyBehindCount = 0;

  allRMetrics.forEach((r) => {
    const allocPct =
      typeof resp?.rResponsibilities?.[r.code] === "number"
        ? resp.rResponsibilities[r.code]
        : defaultEqualPct;

    const annualTarget = Math.round((r.targetValue * allocPct) / 100);
    const quarterlyTarget = annualTarget > 0 ? Math.round(annualTarget / 4) : 0;
    const monthlyTarget = annualTarget > 0 ? Math.round(annualTarget / 12) : 0;
    const weeklyTarget = annualTarget > 0 ? Math.round(annualTarget / 52) : 0;

    const actualAchieved = calcMemberBahtForR(completedMemberTasks, r.code);
    const pipelineAchieved = calcMemberBahtForR(pipelineMemberTasks, r.code);
    const actualThisWeek = calcMemberBahtForR(tasksThisWeek, r.code);
    const actualThisMonth = calcMemberBahtForR(tasksThisMonth, r.code);
    const actualThisQuarter = calcMemberBahtForR(tasksThisQuarter, r.code);

    const weeklyExpected =
      annualTarget > 0
        ? Math.min(annualTarget, Math.round((annualTarget * currentWeekOfYear) / 52))
        : 0;
    const monthlyExpected =
      annualTarget > 0
        ? Math.min(annualTarget, Math.round((annualTarget * currentMonthOfYear) / 12))
        : 0;
    const quarterlyExpected =
      annualTarget > 0
        ? Math.min(annualTarget, Math.round(quarterlyTarget * (currentWeekOfQuarter / 13)))
        : 0;

    let weeklyStatus: "on_track" | "at_risk" | "behind" = "on_track";
    let monthlyStatus: "on_track" | "at_risk" | "behind" = "on_track";
    let quarterlyStatus: "on_track" | "at_risk" | "behind" = "on_track";
    let weeklyPacingPct = 100;
    let monthlyPacingPct = 100;
    let quarterlyPacingPct = 100;

    if (allocPct > 0 && annualTarget > 0) {
      weeklyPacingPct =
        weeklyExpected > 0 ? Math.round((actualAchieved / weeklyExpected) * 100) : 100;
      monthlyPacingPct =
        monthlyExpected > 0 ? Math.round((actualAchieved / monthlyExpected) * 100) : 100;
      quarterlyPacingPct =
        quarterlyExpected > 0 ? Math.round((actualAchieved / quarterlyExpected) * 100) : 100;

      weeklyStatus =
        actualAchieved >= weeklyExpected
          ? "on_track"
          : actualAchieved >= weeklyExpected * 0.7
          ? "at_risk"
          : "behind";

      if (actualAchieved >= monthlyExpected) {
        monthlyStatus = "on_track";
      } else if (actualAchieved >= monthlyExpected * 0.7) {
        monthlyStatus = "at_risk";
        monthlyAtRiskCount++;
      } else {
        monthlyStatus = "behind";
        monthlyBehindCount++;
      }

      if (actualAchieved >= quarterlyExpected) {
        quarterlyStatus = "on_track";
      } else if (actualAchieved >= quarterlyExpected * 0.7) {
        quarterlyStatus = "at_risk";
        quarterlyAtRiskCount++;
      } else {
        quarterlyStatus = "behind";
        quarterlyBehindCount++;
      }
    }

    pacingMetrics.push({
      code: r.code,
      trCode: r.trCode || r.krCode,
      kpiLabel: r.kpiLabel,
      name: r.name,
      type: "R",
      unit: "บาท",
      isCurrency: true,
      isSatisfaction: false,
      allocationPct: Math.round(allocPct * 100) / 100,
      annualTarget,
      quarterlyTarget,
      monthlyTarget,
      weeklyTarget,
      actualAchieved,
      pipelineAchieved,
      actualThisWeek,
      actualThisMonth,
      actualThisQuarter,
      weeklyExpected,
      monthlyExpected,
      quarterlyExpected,
      weeklyStatus,
      monthlyStatus,
      quarterlyStatus,
      weeklyPacingPct,
      monthlyPacingPct,
      quarterlyPacingPct,
    });
  });

  return {
    memberId,
    memberName,
    fiscalYear: fiscal.fiscalYear,
    thaiFiscalYear: fiscal.thaiFiscalYear,
    currentQuarter,
    currentWeekOfYear,
    currentMonthOfYear,
    currentWeekOfQuarter,
    fiscalPeriodLabel: fiscal.label,
    totalMetricsCount: pacingMetrics.length,
    totalTasksThisWeek: tasksThisWeek.length,
    totalTasksThisMonth: tasksThisMonth.length,
    totalTasksThisQuarter: tasksThisQuarter.length,
    monthlyAtRiskCount,
    monthlyBehindCount,
    quarterlyAtRiskCount,
    quarterlyBehindCount,
    metrics: pacingMetrics,
  };
}
