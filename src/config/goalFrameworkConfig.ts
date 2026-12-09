/**
 * ============================================================================
 * GOAL FRAMEWORK CONFIGURATION (KPI • TR01–TR03 • R01–R08)
 * ============================================================================
 * Single Source of Truth สำหรับโครงสร้างเป้าหมายใหม่ทั้งหมดของทีม CC:
 * - ยกเลิกระบบ KR1–KR4, R1–R9 และ TIP1–TIP10 เดิมทั้งหมด
 * - ใช้ระบบ 3 ระดับ: KPI องค์กร (KPI 1, 2, 4, 5, 14) ➔ TR ทีม (TR01–TR03) ➔ R ย่อย (R01–R08)
 * - ทุกตัวชี้วัดมีหน่วยเป็น "บาท (THB)" และเชื่อมโยงกับใบงาน (Task) และรายบุคคล (Individual) โดยตรง
 */

export type TRCode = "TR01" | "TR02" | "TR03";
export type RCode = "R01" | "R02" | "R03" | "R04" | "R05" | "R06" | "R07" | "R08";
export type KPICode = "KPI1" | "KPI2" | "KPI4" | "KPI5" | "KPI14";
export type PmRevenueSector = "private" | "government" | "cmu";

export interface KPIDefinition {
  code: KPICode;
  label: string;
  shortLabel: string;
  trCode: TRCode;
  rCodes: RCode[];
  baseTarget: number;
  unit: string;
  isPerPersonMetric?: boolean;
  description: string;
}

export interface CanonicalRDefinition {
  code: RCode;
  trCode: TRCode;
  kpiCode: KPICode;
  kpiLabel: string;
  name: string;
  shortName: string;
  targetValue: number;
  unit: string;
  isCurrency: boolean;
  metricCategory: "revenue" | "save_cost" | "profit";
  sectorKey: "private" | "government" | "cmu" | "step" | "cmu_rsp";
}

export interface CanonicalTRDefinition {
  code: TRCode;
  kpiCodes: KPICode[];
  kpiLines: string[];
  name: string;
  baseTarget: number;
  unit: string;
  isCurrency: boolean;
  weightPercent: number;
  rCodes: RCode[];
}

export const CANONICAL_KPIS: KPIDefinition[] = [
  {
    code: "KPI1",
    label: "KPI 1 รายได้ที่มาจากภาคเอกชน",
    shortLabel: "KPI 1 รายได้ภาคเอกชน",
    trCode: "TR01",
    rCodes: ["R01"],
    baseTarget: 500000,
    unit: "บาท",
    description: "รายรับโครงการบริหารจัดการและบริการของทีมที่มาจากภาคเอกชน (ผูกกับ TR01 • R01)",
  },
  {
    code: "KPI2",
    label: "KPI 2 รายได้ที่มาจากภาครัฐบาล",
    shortLabel: "KPI 2 รายได้ภาครัฐบาล",
    trCode: "TR01",
    rCodes: ["R02"],
    baseTarget: 9000000,
    unit: "บาท",
    description: "รายรับโครงการบริหารจัดการและบริการของทีมที่มาจากภาครัฐบาล (ผูกกับ TR01 • R02)",
  },
  {
    code: "KPI4",
    label: "KPI 4 รายได้ที่มาจาก มช.",
    shortLabel: "KPI 4 รายได้จาก มช.",
    trCode: "TR01",
    rCodes: ["R03"],
    baseTarget: 1000000,
    unit: "บาท",
    description: "รายรับโครงการบริหารจัดการและบริการของทีมที่มาจากมหาวิทยาลัยเชียงใหม่ (ผูกกับ TR01 • R03)",
  },
  {
    code: "KPI5",
    label: "KPI 5 รายจ่ายที่ลดลง ( บาท )",
    shortLabel: "KPI 5 รายจ่ายที่ลดลง",
    trCode: "TR02",
    rCodes: ["R04", "R05"],
    baseTarget: 5000000,
    unit: "บาท",
    description: "มูลค่ารายจ่ายที่ลดลงจากการผลิตสื่อและให้บริการเองภายในทีม (Save Cost รวม R04 + R05)",
  },
  {
    code: "KPI14",
    label: "KPI 14 กำไร/คน ( บาท )",
    shortLabel: "KPI 14 กำไร/คน",
    trCode: "TR03",
    rCodes: ["R06", "R07", "R08"],
    baseTarget: 500000,
    unit: "บาท",
    isPerPersonMetric: true,
    description: "กำไรสุทธิที่มาจากการให้บริการของทีม (รวม R06 + R07 + R08 = 500,000 บาท คิดสัดส่วนกำไรเฉลี่ยต่อคนตามจำนวนสมาชิกทีมปฏิบัติการ)",
  },
];

export const CANONICAL_R_DEFINITIONS: CanonicalRDefinition[] = [
  {
    code: "R01",
    trCode: "TR01",
    kpiCode: "KPI1",
    kpiLabel: "KPI 1 รายได้ที่มาจากภาคเอกชน",
    name: "รายได้ที่มาจากภาคเอกชน",
    shortName: "รายได้ภาคเอกชน",
    targetValue: 500000,
    unit: "บาท",
    isCurrency: true,
    metricCategory: "revenue",
    sectorKey: "private",
  },
  {
    code: "R02",
    trCode: "TR01",
    kpiCode: "KPI2",
    kpiLabel: "KPI 2 รายได้ที่มาจากภาครัฐบาล",
    name: "รายได้ที่มาจากภาครัฐ",
    shortName: "รายได้ภาครัฐ",
    targetValue: 9000000,
    unit: "บาท",
    isCurrency: true,
    metricCategory: "revenue",
    sectorKey: "government",
  },
  {
    code: "R03",
    trCode: "TR01",
    kpiCode: "KPI4",
    kpiLabel: "KPI 4 รายได้ที่มาจาก มช.",
    name: "รายได้ที่มาจาก มช.",
    shortName: "รายได้จาก มช.",
    targetValue: 1000000,
    unit: "บาท",
    isCurrency: true,
    metricCategory: "revenue",
    sectorKey: "cmu",
  },
  {
    code: "R04",
    trCode: "TR02",
    kpiCode: "KPI5",
    kpiLabel: "KPI 5 รายจ่ายที่ลดลง ( บาท )",
    name: "รายจ่ายที่ลดลงจากการให้บริการภายใน STeP",
    shortName: "ลดรายจ่ายภายใน STeP",
    targetValue: 4000000,
    unit: "บาท",
    isCurrency: true,
    metricCategory: "save_cost",
    sectorKey: "step",
  },
  {
    code: "R05",
    trCode: "TR02",
    kpiCode: "KPI5",
    kpiLabel: "KPI 5 รายจ่ายที่ลดลง ( บาท )",
    name: "รายจ่ายที่ลดลงจากการให้บริการภายใน CMU และ RSP",
    shortName: "ลดรายจ่าย CMU & RSP",
    targetValue: 1000000,
    unit: "บาท",
    isCurrency: true,
    metricCategory: "save_cost",
    sectorKey: "cmu_rsp",
  },
  {
    code: "R06",
    trCode: "TR03",
    kpiCode: "KPI14",
    kpiLabel: "KPI 14 กำไร/คน ( บาท )",
    name: "กำไรที่มาจากรายได้ที่มาจากภาคเอกชน",
    shortName: "กำไรจากภาคเอกชน",
    targetValue: 100000,
    unit: "บาท",
    isCurrency: true,
    metricCategory: "profit",
    sectorKey: "private",
  },
  {
    code: "R07",
    trCode: "TR03",
    kpiCode: "KPI14",
    kpiLabel: "KPI 14 กำไร/คน ( บาท )",
    name: "กำไรที่มาจากรายได้ที่มาจากภาครัฐ",
    shortName: "กำไรจากภาครัฐ",
    targetValue: 300000,
    unit: "บาท",
    isCurrency: true,
    metricCategory: "profit",
    sectorKey: "government",
  },
  {
    code: "R08",
    trCode: "TR03",
    kpiCode: "KPI14",
    kpiLabel: "KPI 14 กำไร/คน ( บาท )",
    name: "กำไรที่มาจากรายได้ที่มาจาก มช.",
    shortName: "กำไรจาก มช.",
    targetValue: 100000,
    unit: "บาท",
    isCurrency: true,
    metricCategory: "profit",
    sectorKey: "cmu",
  },
];

export const CANONICAL_TR_DEFINITIONS: CanonicalTRDefinition[] = [
  {
    code: "TR01",
    kpiCodes: ["KPI1", "KPI2", "KPI4"],
    kpiLines: [
      "KPI 1 รายได้ที่มาจากภาคเอกชน",
      "KPI 2 รายได้ที่มาจากภาครัฐบาล",
      "KPI 4 รายได้ที่มาจาก มช.",
    ],
    name: "รายได้ที่มาจากการให้บริการของทีม",
    baseTarget: 10500000,
    unit: "บาท",
    isCurrency: true,
    weightPercent: 40,
    rCodes: ["R01", "R02", "R03"],
  },
  {
    code: "TR02",
    kpiCodes: ["KPI5"],
    kpiLines: ["KPI 5 รายจ่ายที่ลดลง ( บาท )"],
    name: "รายจ่ายที่ลดลงจากการให้บริการของทีม",
    baseTarget: 5000000,
    unit: "บาท",
    isCurrency: true,
    weightPercent: 35,
    rCodes: ["R04", "R05"],
  },
  {
    code: "TR03",
    kpiCodes: ["KPI14"],
    kpiLines: ["KPI 14 กำไร/คน ( บาท )"],
    name: "กำไรที่มาจากการให้บริการของทีม",
    baseTarget: 500000,
    unit: "บาท",
    isCurrency: true,
    weightPercent: 25,
    rCodes: ["R06", "R07", "R08"],
  },
];

export const ALL_CANONICAL_R_CODES: RCode[] = [
  "R01",
  "R02",
  "R03",
  "R04",
  "R05",
  "R06",
  "R07",
  "R08",
];

/**
 * คำนวณการกระจาย % ความรับผิดชอบเริ่มต้นให้เท่ากันทุกคน โดยให้ผลรวมเท่ากับ 100.00% พอดีเป๊ะ
 */
export function distributeEqualPercentages(memberCount: number): number[] {
  if (memberCount <= 0) return [];
  if (memberCount === 1) return [100];
  const base = Math.floor((100 / memberCount) * 100) / 100; // เช่น 12 คน -> 8.33
  const arr = Array(memberCount).fill(base);
  const currentSum = Math.round(base * (memberCount - 1) * 100) / 100;
  arr[0] = Math.round((100 - currentSum) * 100) / 100; // เช่น คนแรก 8.37, ที่เหลือ 8.33 -> รวม 100.00% พอดี
  return arr;
}

/**
 * ตรวจสอบว่าใบงานเป็นโครงการบริหารจัดการและสร้างรายได้ของทีม CC (PM Project) หรือไม่
 */
export function isPmRevenueProject(brief: any): boolean {
  if (!brief) return false;
  const details = brief.details || {};
  const cat = (details.category || brief.category || "").toString();
  const srv = (details.service || brief.service || details.type || "").toString();
  const pName = (brief.project_name || "").toString();
  return (
    details.is_pm_project === true ||
    cat.trim() === "PM โครงการของ CC" ||
    cat.includes("PM โครงการ") ||
    srv.includes("PM โครงการ") ||
    pName.includes("PM โครงการ") ||
    pName.startsWith("[PM]")
  );
}

/**
 * จำแนกแหล่งที่มาของรายได้และกำไรสำหรับโครงการ PM (TR01 & TR03):
 * - 'private'    ➔ R01 (รายได้เอกชน) & R06 (กำไรเอกชน) | KPI 1 & KPI 14
 * - 'cmu'        ➔ R03 (รายได้ มช.) & R08 (กำไร มช.) | KPI 4 & KPI 14
 * - 'government' ➔ R02 (รายได้ภาครัฐ) & R07 (กำไรภาครัฐ) | KPI 2 & KPI 14
 */
export function resolvePmRevenueSector(brief: any): PmRevenueSector {
  if (!brief) return "government";
  const details = brief.details || {};
  const okrLinks: string[] = Array.isArray(brief.okr_links)
    ? brief.okr_links
    : Array.isArray(details.okr_links)
    ? details.okr_links
    : [];
  const rMetrics: string[] = Array.isArray(details.r_metrics) ? details.r_metrics : [];

  const sectorRaw = (details.client_sector || details.sector || details.organization_type || "")
    .toString()
    .trim()
    .toLowerCase();
  const orgRaw = (details.organization || details.work_organization || brief.organization || "")
    .toString()
    .trim();
  const orgUpper = orgRaw.toUpperCase();
  const dmUpper = (brief.decision_maker || details.decision_maker || details.team || "")
    .toString()
    .trim()
    .toUpperCase();

  // 1. Explicit sector / organization check first
  if (
    sectorRaw === "private" ||
    sectorRaw === "เอกชน" ||
    sectorRaw === "ภาคเอกชน" ||
    orgRaw === "ภาคเอกชน" ||
    orgRaw === "เอกชน"
  ) {
    return "private";
  }

  if (
    sectorRaw === "cmu" ||
    sectorRaw === "มช" ||
    sectorRaw === "มช." ||
    orgUpper === "CMU" ||
    orgRaw.includes("มหาวิทยาลัยเชียงใหม่") ||
    orgRaw === "มช." ||
    orgRaw === "มช" ||
    dmUpper === "CMU"
  ) {
    return "cmu";
  }

  if (sectorRaw === "government" || sectorRaw === "ภาครัฐ" || orgRaw === "ภาครัฐ") {
    return "government";
  }

  // 2. Fallback to explicit R tags if already tagged
  if (okrLinks.includes("R01") || okrLinks.includes("R06") || rMetrics.includes("R01") || rMetrics.includes("R06")) {
    return "private";
  }
  if (okrLinks.includes("R03") || okrLinks.includes("R08") || rMetrics.includes("R03") || rMetrics.includes("R08")) {
    return "cmu";
  }

  return "government";
}

/**
 * ตรวจสอบว่าใบงานบริการทั่วไป (Save Cost) นับเข้า R05 (ลดรายจ่าย CMU & RSP) หรือไม่
 * กฎเหล็ก: งานของ NMCO คืองานของ RSP เสมอ -> นับเข้า TR02 • R05 เสมอ
 * หากไม่ใช่ R05 จะนับเข้า R04 (ลดรายจ่ายภายใน STeP)
 */
export function isR05CmuOrRspSaveCostTask(brief: any): boolean {
  if (!brief) return false;
  if (isPmRevenueProject(brief)) return false;

  const details = brief.details || {};
  const okrLinks: string[] = Array.isArray(brief.okr_links)
    ? brief.okr_links
    : Array.isArray(details.okr_links)
    ? details.okr_links
    : [];
  const rMetrics: string[] = Array.isArray(details.r_metrics) ? details.r_metrics : [];

  if (okrLinks.includes("R05") || rMetrics.includes("R05")) {
    return true;
  }
  if (okrLinks.includes("R04") || rMetrics.includes("R04")) {
    // Still double check NMCO rule below
  }

  const org = (details.organization || brief.organization || details.work_organization || "")
    .toString()
    .trim()
    .toUpperCase();
  const orgKey = (details.organization_key || "").toString().trim().toUpperCase();
  const clientSector = (details.client_sector || "").toString().trim().toUpperCase();
  const team = (brief.decision_maker || details.decision_maker || details.team || brief.team || "")
    .toString()
    .trim()
    .toUpperCase();
  const unit = (brief.unit || "").toString().trim().toUpperCase();

  // กฎเหล็ก: งานของ NMCO คืองานของ RSP เสมอ -> TR02 • R05
  if (
    team === "NMCO" ||
    team.includes("NMCO") ||
    org === "NMCO" ||
    org.includes("NMCO") ||
    orgKey === "NMCO" ||
    orgKey.includes("NMCO")
  ) {
    return true;
  }

  if (
    org === "CMU" ||
    org === "RSP" ||
    orgKey === "CMU" ||
    orgKey === "RSP" ||
    clientSector === "CMU" ||
    clientSector === "RSP" ||
    unit === "RSP" ||
    org.includes("CMU") ||
    org.includes("RSP") ||
    org.includes("มช") ||
    org.includes("มหาวิทยาลัยเชียงใหม่") ||
    org.includes("อุทยานวิทยาศาสตร์ภาคเหนือ") ||
    org.includes("อุทยานวิทยาศาสตร์ภูมิภาค") ||
    team === "CMU" ||
    team === "RSP" ||
    team.includes("CMU") ||
    team.includes("RSP") ||
    team.includes("มช")
  ) {
    return true;
  }

  // Legacy migration fallback if old KR2/R3 tag existed and org wasn't explicitly STeP
  if (
    org !== "STEP" &&
    (okrLinks.includes("KR2") || okrLinks.includes("R3") || rMetrics.includes("R3"))
  ) {
    return true;
  }

  return false;
}

export interface TaskGoalMappingResult {
  isPmProject: boolean;
  pmSector?: PmRevenueSector;
  primaryTr: TRCode;
  trCodes: TRCode[];
  rCodes: RCode[];
  kpiCodes: KPICode[];
  okrLinks: string[];
  badgeLabel: string;
  descriptionLabel: string;
}

/**
 * คำนวณความเชื่อมโยงระหว่างใบงาน (Task) กับตัวชี้วัดชุดใหม่ (KPI / TR / R) แบบอัตโนมัติครบวงจร
 */
export function resolveTaskGoalMapping(brief: any): TaskGoalMappingResult {
  const isPM = isPmRevenueProject(brief);
  if (isPM) {
    const sector = resolvePmRevenueSector(brief);
    if (sector === "private") {
      return {
        isPmProject: true,
        pmSector: "private",
        primaryTr: "TR01",
        trCodes: ["TR01", "TR03"],
        rCodes: ["R01", "R06"],
        kpiCodes: ["KPI1", "KPI14"],
        okrLinks: ["TR01", "R01", "TR03", "R06", "KPI1", "KPI14"],
        badgeLabel: "TR01 (R01) • TR03 (R06) • KPI 1 & 14",
        descriptionLabel: "โครงการภาคเอกชน: รายรับเชื่อมเข้า R01 (รายได้เอกชน) และกำไรเชื่อมเข้า R06 (กำไรเอกชน)",
      };
    }
    if (sector === "cmu") {
      return {
        isPmProject: true,
        pmSector: "cmu",
        primaryTr: "TR01",
        trCodes: ["TR01", "TR03"],
        rCodes: ["R03", "R08"],
        kpiCodes: ["KPI4", "KPI14"],
        okrLinks: ["TR01", "R03", "TR03", "R08", "KPI4", "KPI14"],
        badgeLabel: "TR01 (R03) • TR03 (R08) • KPI 4 & 14",
        descriptionLabel: "โครงการ มช. (CMU): รายรับเชื่อมเข้า R03 (รายได้จาก มช.) และกำไรเชื่อมเข้า R08 (กำไรจาก มช.)",
      };
    }
    return {
      isPmProject: true,
      pmSector: "government",
      primaryTr: "TR01",
      trCodes: ["TR01", "TR03"],
      rCodes: ["R02", "R07"],
      kpiCodes: ["KPI2", "KPI14"],
      okrLinks: ["TR01", "R02", "TR03", "R07", "KPI2", "KPI14"],
      badgeLabel: "TR01 (R02) • TR03 (R07) • KPI 2 & 14",
      descriptionLabel: "โครงการภาครัฐ: รายรับเชื่อมเข้า R02 (รายได้ภาครัฐ) และกำไรเชื่อมเข้า R07 (กำไรภาครัฐ)",
    };
  }

  const isR05 = isR05CmuOrRspSaveCostTask(brief);
  if (isR05) {
    return {
      isPmProject: false,
      primaryTr: "TR02",
      trCodes: ["TR02"],
      rCodes: ["R05"],
      kpiCodes: ["KPI5"],
      okrLinks: ["TR02", "R05", "KPI5"],
      badgeLabel: "TR02 • R05 • KPI 5",
      descriptionLabel: "ภาระงาน CMU & RSP: มูลค่า Save Cost เชื่อมเข้า TR02 • R05 (รายจ่ายที่ลดลงจากการให้บริการภายใน CMU และ RSP)",
    };
  }

  return {
    isPmProject: false,
    primaryTr: "TR02",
    trCodes: ["TR02"],
    rCodes: ["R04"],
    kpiCodes: ["KPI5"],
    okrLinks: ["TR02", "R04", "KPI5"],
    badgeLabel: "TR02 • R04 • KPI 5",
    descriptionLabel: "ภาระงานภายใน STeP: มูลค่า Save Cost เชื่อมเข้า TR02 • R04 (รายจ่ายที่ลดลงจากการให้บริการภายใน STeP)",
  };
}

// ============================================================================
// PM PROJECT MILESTONE & PROGRESS STAGES (TR01 Revenue & TR03 Profit Pipeline)
// ============================================================================

export type PmMilestoneStageKey =
  | "proposal"
  | "kickoff"
  | "execution"
  | "inspection"
  | "billing"
  | "closed";

export interface PmMilestoneStageDefinition {
  key: PmMilestoneStageKey;
  label: string;
  shortLabel: string;
  defaultPct: number;
}

export const PM_MILESTONE_STAGES: PmMilestoneStageDefinition[] = [
  { key: "proposal", label: "1. เตรียมโครงการ / สัญญา", shortLabel: "เตรียมสัญญา", defaultPct: 10 },
  { key: "kickoff", label: "2. เริ่มดำเนินงาน (Kickoff)", shortLabel: "เริ่มงาน", defaultPct: 25 },
  { key: "execution", label: "3. ดำเนินงาน / ส่งมอบงวดกลาง", shortLabel: "ส่งงวดกลาง", defaultPct: 50 },
  { key: "inspection", label: "4. รอตรวจรับผลงาน", shortLabel: "รอตรวจรับ", defaultPct: 75 },
  { key: "billing", label: "5. วางบิล / รอเบิกจ่ายรายได้", shortLabel: "วางบิล/รอเบิก", defaultPct: 90 },
  { key: "closed", label: "6. ปิดโครงการ / รับรู้รายได้แล้ว", shortLabel: "รับรู้รายได้แล้ว", defaultPct: 100 },
];

export function resolvePmProjectMilestone(brief: any): {
  stageKey: PmMilestoneStageKey;
  stageLabel: string;
  shortLabel: string;
  progressPct: number;
  note: string;
} {
  const status = String(brief?.status || "").toLowerCase();
  const d = brief?.details || {};
  const note = (d.pm_milestone_note || "").toString().trim();

  if (status === "completed" || status === "complete") {
    return {
      stageKey: "closed",
      stageLabel: "6. ปิดโครงการ / รับรู้รายได้แล้ว",
      shortLabel: "รับรู้รายได้แล้ว",
      progressPct: 100,
      note,
    };
  }

  const savedStage = d.pm_milestone_stage as PmMilestoneStageKey | undefined;
  const matchedStage = PM_MILESTONE_STAGES.find((s) => s.key === savedStage);
  const rawPct =
    d.pm_progress_pct !== undefined && d.pm_progress_pct !== null && d.pm_progress_pct !== ""
      ? Math.max(0, Math.min(99, Math.round(Number(d.pm_progress_pct) || 0)))
      : matchedStage
      ? Math.min(99, matchedStage.defaultPct)
      : status === "in_progress"
      ? 25
      : 10;

  const effectiveStage =
    matchedStage ||
    (rawPct >= 85
      ? PM_MILESTONE_STAGES[4]
      : rawPct >= 70
      ? PM_MILESTONE_STAGES[3]
      : rawPct >= 45
      ? PM_MILESTONE_STAGES[2]
      : rawPct >= 20
      ? PM_MILESTONE_STAGES[1]
      : PM_MILESTONE_STAGES[0]);

  return {
    stageKey: effectiveStage.key,
    stageLabel: effectiveStage.label,
    shortLabel: effectiveStage.shortLabel,
    progressPct: rawPct,
    note,
  };
}
