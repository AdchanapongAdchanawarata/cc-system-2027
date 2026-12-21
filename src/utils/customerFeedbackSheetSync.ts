import { normalizeThaiTextSpacing } from "@/utils/thaiTypography";

export const CUSTOMER_FEEDBACK_SHEET_ID = "1B3ll0iPhpbJTCgWKAREZFsd1pjMXg5gzuWzV79Woi4g";
export const CUSTOMER_FEEDBACK_18CC_GID = "893900484";
export const CUSTOMER_FEEDBACK_TAB_NAME = "18-CC";
export const CUSTOMER_FEEDBACK_SHEET_URL = `https://docs.google.com/spreadsheets/d/${CUSTOMER_FEEDBACK_SHEET_ID}/edit?gid=${CUSTOMER_FEEDBACK_18CC_GID}#gid=${CUSTOMER_FEEDBACK_18CC_GID}`;

export type FeedbackQuarterCode = "Q1" | "Q2" | "Q3" | "Q4";
export type FeedbackUnitCategory = "design" | "pr" | "content";

export interface FeedbackQuarterScoreRow {
  quarter: FeedbackQuarterCode;
  isQuarterCompleted: boolean; // กรอกลง Google Sheet เฉพาะไตรมาสที่ครบกำหนดแล้วเท่านั้น เพื่อไม่ให้ผู้ใช้งานสับสน
  quarterEndLabel: string;     // เช่น "31 ธ.ค. 2569", "31 มี.ค. 2570"
  respondents: number;         // Col V: จำนวนคนตอบ
  tangibility: number;         // Col W: Tangibility (ผลรวมคะแนนด้านความถูกต้องสมบูรณ์ตามบรีฟ - accuracy)
  reliability: number;         // Col X: Reliability (ผลรวมคะแนนด้านความตรงต่อเวลา - timeliness)
  responsiveness: number;      // Col Y: Responsiveness (ผลรวมคะแนนด้านการตอบสนอง/ประสานงาน - attentiveness)
  assurance: number;           // Col Z: Assurance (ผลรวมคะแนนด้านความเชี่ยวชาญ/คุณภาพงาน - quality)
  empathy: number;             // Col AA: Empathy (ผลรวมคะแนนด้านความใส่ใจ/ความเป็นเจ้าของงาน - ownership)
  totalPoints: number;         // Col AB: รวมคะแนน (= SUM(W:AA))
  maxPoints: number;           // Col AC: คะแนนเต็ม (= V * 25)
  percentage: number;          // Col AD: ร้อยละ คะแนนความพึงพอใจ (= AB / AC * 100)
  // ค่าเฉลี่ยเต็ม 5.00 สำหรับแสดงตรวจสอบบนหน้า Dashboard
  avgTangibility: number;
  avgReliability: number;
  avgResponsiveness: number;
  avgAssurance: number;
  avgEmpathy: number;
}

export interface FeedbackCommentSheetRow {
  briefId: string;
  quarterTag: string;        // Col F: เช่น "Q1-70"
  seq: number;               // Col G: ลำดับ 1, 2, 3...
  timeStr: string;           // Col H: M/D/YYYY HH:mm:ss (Asia/Bangkok)
  employeeType: string;      // Col I: ประเภทพนักงาน / ผู้รับบริการ
  serviceType: string;       // Col J: ประเภทบริการ (ตรงตาม B3:B5 ของแท็บ 18-CC)
  comment: string;           // Col K: ความคิดเห็น
  feedbackLevel: string;     // Col L: ระดับความเห็นของลูกค้า (ข้อเสนอแนะ / คำชมเชย)
  responseAction: string;    // Col M: การตอบสนอง (ค่าเริ่มต้นสำหรับแถวใหม่ • ไม่ทับค่าเดิมในชีต)
  nonActionReason: string;   // Col N: เหตุผล กรณีไม่ดำเนินการ
  method: string;            // Col O: วิธีการดำเนินงาน
  dueDate: string;           // Col P: กำหนดแล้วเสร็จ
  status: string;            // Col Q: สถานะการดำเนินงาน
  result: string;            // Col R: ผลการดำเนินงาน
  note: string;              // Col S: หมายเหตุ (อ้างอิงชื่องาน + รหัสอ้างอิงป้องกันข้อมูลซ้ำ)
  projectName: string;
  evaluatedBy: string;
  averagePercent: number;
}

export interface CustomerFeedback18CCPayload {
  tabName: "18-CC";
  fiscalYearBE: number;            // เช่น 2570
  fiscalYearShort: string;         // เช่น "70"
  asOfMonthCode: string;           // เช่น "DEC"
  asOfIso: string;
  completedQuarters: FeedbackQuarterCode[]; // ไตรมาสที่ครบกำหนดแล้ว ณ วันอ้างอิง (จะถูกกรอกลงตารางคะแนน U–AD)
  totalEvaluatedCount: number;     // จำนวนคนกรอกแบบประเมินจริง (Deduplicated Survey Submissions • ไม่นับเบิ้ลตามชิ้นงานใน Bundle)
  totalEvaluatedTasksCount: number;// จำนวนชิ้นงานทั้งหมดที่ได้รับการประเมิน
  overallAveragePercent: number;
  scoresBySection: {
    overall: Record<FeedbackQuarterCode, FeedbackQuarterScoreRow>;
    design: Record<FeedbackQuarterCode, FeedbackQuarterScoreRow>;
    pr: Record<FeedbackQuarterCode, FeedbackQuarterScoreRow>;
    content: Record<FeedbackQuarterCode, FeedbackQuarterScoreRow>;
  };
  commentRows: FeedbackCommentSheetRow[];
}

const PLACEHOLDER_COMMENTS = new Set([
  "",
  "-",
  "--",
  "ไม่มี",
  "ไม่มีครับ",
  "ไม่มีค่ะ",
  "ไม่ได้ระบุ",
  "ไม่ระบุ",
  "ไม่มีข้อเสนอแนะ",
  "ไม่มีข้อเสนอแนะเพิ่มเติม",
  "พึงพอใจต่อการให้บริการ",
  "พึงพอใจระดับดีเยี่ยม",
  "n/a",
  "none",
]);

function toBangkokParts(rawDate: Date | string): {
  year: number;
  monthIndex: number; // 0..11
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const dt = rawDate instanceof Date ? rawDate : new Date(rawDate);
  const validDt = Number.isNaN(dt.getTime()) ? new Date() : dt;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(validDt);

  const year = Number(parts.find((p) => p.type === "year")?.value || 2026);
  const monthIndex = Number(parts.find((p) => p.type === "month")?.value || 1) - 1;
  const day = Number(parts.find((p) => p.type === "day")?.value || 1);
  let hour = Number(parts.find((p) => p.type === "hour")?.value || 0);
  if (hour === 24) hour = 0;
  const minute = Number(parts.find((p) => p.type === "minute")?.value || 0);
  const second = Number(parts.find((p) => p.type === "second")?.value || 0);

  return { year, monthIndex, day, hour, minute, second };
}

/**
 * คำนวณปีงบประมาณ พ.ศ. และไตรมาส (ต.ค.–ธ.ค. = Q1, ม.ค.–มี.ค. = Q2, เม.ย.–มิ.ย. = Q3, ก.ค.–ก.ย. = Q4)
 */
export function resolveThaiFiscalQuarter(rawDate: Date | string): {
  fyBE: number;
  fyShort: string;
  quarter: FeedbackQuarterCode;
  quarterTag: string;
  formattedTime: string;
} {
  const { year, monthIndex, day, hour, minute, second } = toBangkokParts(rawDate);
  const fyCE = monthIndex >= 9 ? year + 1 : year;
  const fyBE = fyCE + 543;
  const fyShort = String(fyBE).slice(-2);

  let quarter: FeedbackQuarterCode = "Q1";
  if (monthIndex >= 9 && monthIndex <= 11) quarter = "Q1";
  else if (monthIndex >= 0 && monthIndex <= 2) quarter = "Q2";
  else if (monthIndex >= 3 && monthIndex <= 5) quarter = "Q3";
  else quarter = "Q4";

  const pad2 = (n: number) => String(n).padStart(2, "0");
  // ใช้ฟอร์แมตมาตรฐานไทย DD/MM/YYYY HH:mm:ss แบบเติม 0 ครบทุกหลัก (19 ตัวอักษรเท่ากันทุกแถว) เพื่อให้ Google Sheet (Thai Locale) แปลเป็น DateTime เดียวกันและจัดแนวตรงกัน 100%
  const formattedTime = `${pad2(day)}/${pad2(monthIndex + 1)}/${year} ${pad2(hour)}:${pad2(minute)}:${pad2(second)}`;

  return {
    fyBE,
    fyShort,
    quarter,
    quarterTag: `${quarter}-${fyShort}`,
    formattedTime,
  };
}

/**
 * จำแนกสายงานของชิ้นงานให้เข้ากับ 3 หมวดบริการมาตรฐานในแท็บ 18-CC แบบครบ 100% (ไม่มีตกหล่น)
 * ผลรวม (งานออกแบบ + งานประชาสัมพันธ์ + งานคอนเทนต์) = ภาพรวมทีม CC 100%
 */
export function resolveFeedbackServiceUnit(brief: any): {
  unitKey: FeedbackUnitCategory;
  serviceLabel: string;
} {
  const u = String(brief?.unit || "").trim().toLowerCase();
  const d = brief?.details || {};
  const project = String(brief?.project_name || "").toLowerCase();
  const cat = String(d.category || d.service_name || "").toLowerCase();

  if (
    u === "creative" ||
    u === "design" ||
    Boolean(d.is_idc) ||
    Boolean(d.idc_code) ||
    cat.includes("ออกแบบ") ||
    cat.includes("graphic") ||
    cat.includes("design")
  ) {
    return {
      unitKey: "design",
      serviceLabel: "บริการงานออกแบบ (Creative Designer)",
    };
  }

  if (
    u === "content" ||
    cat.includes("คอนเทนต์") ||
    cat.includes("content") ||
    cat.includes("คลิป") ||
    cat.includes("video") ||
    cat.includes("วิดีโอ")
  ) {
    return {
      unitKey: "content",
      serviceLabel: "บริการงานคอนเทนต์ (Content Creator)",
    };
  }

  // งาน PR รวมถึงข่าวประชาสัมพันธ์ RSP ([RSP] ข่าวประชาสัมพันธ์ / เขียนข่าว) นับเข้าบริการงานประชาสัมพันธ์ (PR)
  if (
    u === "pr" ||
    project.includes("ข่าวประชาสัมพันธ์") ||
    project.includes("[rsp]") ||
    Boolean(d.rsp_code) ||
    cat.includes("ข่าว") ||
    cat.includes("ประชาสัมพันธ์") ||
    cat.includes("pr")
  ) {
    return {
      unitKey: "pr",
      serviceLabel: "บริการงานประชาสัมพันธ์ (PR)",
    };
  }

  return {
    unitKey: "pr",
    serviceLabel: "บริการงานประชาสัมพันธ์ (PR)",
  };
}

export type CcEmployeeCategory = "พนักงานประจำ" | "พนักงานโครงการ" | "พนักงาน OJR";

interface CcMemberEmploymentRule {
  category: CcEmployeeCategory;
  uuids: string[];
  emails: string[];
  tokens: string[]; // ชื่อ-นามสกุล ไทย/อังกฤษ และชื่อเล่น/รหัสย่อ
}

/**
 * กฎการระบุ "ประเภทพนักงาน" (คอลัมน์ I ในแท็บ 18-CC) ตามโครงสร้างบุคลากรทีม CC ที่กำหนด:
 * 1. พนักงานประจำ (9 ท่าน): จ๊อบ AA, วา WK, ก้อง IK, จอย RL, พิม AC, เยียร์ LLP, นิน MTN, โอ๊ต CNB, เอ็นจอย SLR
 * 2. พนักงานโครงการ: แก้ว KYK (และค่าเริ่มต้นสำหรับพนักงานโครงการอื่น)
 * 3. พนักงาน OJR: เตนท์ TC (รวมงานที่โอนจาก STK)
 */
const CC_EMPLOYEE_CATEGORY_RULES: CcMemberEmploymentRule[] = [
  {
    category: "พนักงานประจำ",
    uuids: [
      "18c2cc99-e677-43fd-bbaf-fcb83e23210e", // จ๊อบ AA
      "daca31a4-5efd-475e-80ee-b9f38dd381cb", // วา WK
      "fa87becd-45b3-4590-b381-ded430ce7975", // ก้อง IK
      "d99de87a-eb50-4383-a050-1f24a52b4620", // จอย RL
      "47adfbc2-8d0e-4dc7-87ad-98895be82026", // พิม AC
      "7800682c-8aed-45cf-ab31-45473fd16e3d", // เยียร์ LLP
      "82faa669-a2b6-4497-88cf-8556a867176f", // นิน MTN
      "e2c2672d-81c4-411d-89e9-bcbb6eb374f5", // โอ๊ต CNB
      "a2cf6e47-fc1c-4c19-b080-fe4b57f4a66a", // เอ็นจอย SLR
    ],
    emails: [
      "adchanapong@step.cmu.ac.th",
      "wasita@step.cmu.ac.th",
      "itsara@step.cmu.ac.th",
      "ratiporn@step.cmu.ac.th",
      "autcharaporn@step.cmu.ac.th",
      "lalipat@step.cmu.ac.th",
      "matanin@step.cmu.ac.th",
      "chonnikarn@step.cmu.ac.th",
      "siriluk@step.cmu.ac.th",
    ],
    tokens: [
      "อัจชนะพงษ์ อัจชนะวราทา",
      "adchanapong adchanawarata",
      "จ๊อบ aa",
      "วาสิตา กอบธัญกิจ",
      "wasita kobtanyakit",
      "วา wk",
      "อิศรา แก้วเรือง",
      "itsara kaewruang",
      "ก้อง ik",
      "รติพร กัลปพฤกษ์",
      "ratiporn kanlapaphuk",
      "จอย rl",
      "อัจฉราภรณ์ ศักดาวงศ์เสรี",
      "autcharaporn sakdawongsaree",
      "พิม ac",
      "ลลิต์ภัทร เลิศลักขณาวัฒน์",
      "lalipat lertlukkanawat",
      "เยียร์ llp",
      "เบียร์ llp",
      "มัทนิน ยงค์ไสว",
      "matanin yongsawai",
      "นิน mtn",
      "ชนนิกานต์ บุญแก้ว",
      "chonnikarn bunkaew",
      "โอ๊ต cnb",
      "ศิริลักษณ์ กันจะนะ",
      "siriluk kanchana",
      "เอ็นจอย slr",
      "เอ็นจอย srl",
    ],
  },
  {
    category: "พนักงาน OJR",
    uuids: [
      "2971fb2a-26b3-41ce-a595-c27cfe4a3f41", // เตนท์ TC
      "b04669b5-6e86-4629-9e66-57d464881653", // STK (โอนเข้า CC07 TC)
    ],
    emails: [
      "thanchanok@step.cmu.ac.th",
      "suthiarpa@step.cmu.ac.th",
    ],
    tokens: [
      "ธัญชนก หน่วยเดชา",
      "thanchanok nuaydecha",
      "เตนท์ tc",
      "เต็น tc",
    ],
  },
  {
    category: "พนักงานโครงการ",
    uuids: [
      "3ab19406-29cc-4430-b4bf-2cfe9a1c29b7", // แก้ว KYK
      "6984154a-2975-4040-a557-aec9d090377f", // ต้า TTY
    ],
    emails: [
      "kanyakorn@step.cmu.ac.th",
      "thitiya@step.cmu.ac.th",
    ],
    tokens: [
      "กัลยกร อภิวงศ์",
      "kanyakorn aphiwong",
      "แก้ว kyk",
      "ต้า tty",
    ],
  },
];

export function resolveCcEmployeeCategoryForBrief(brief: any, assignees: any[] = []): CcEmployeeCategory {
  const candidateIds: string[] = [];
  if (brief?.assignee_id) candidateIds.push(String(brief.assignee_id).trim());
  const d = brief?.details || {};
  if (Array.isArray(d.helper_assignee_ids)) {
    for (const hid of d.helper_assignee_ids) {
      if (hid) candidateIds.push(String(hid).trim());
    }
  }
  if (Array.isArray(d.co_assignees)) {
    for (const cid of d.co_assignees) {
      if (cid) candidateIds.push(String(cid).trim());
    }
  }

  for (const id of candidateIds) {
    for (const rule of CC_EMPLOYEE_CATEGORY_RULES) {
      if (rule.uuids.includes(id)) return rule.category;
    }
    const dbAssignee = (assignees || []).find((a) => a && String(a.id) === id);
    if (dbAssignee) {
      const email = String(dbAssignee.email || "").trim().toLowerCase();
      const nameBlob = `${dbAssignee.name || ""} ${dbAssignee.full_name || ""}`.trim().toLowerCase();
      for (const rule of CC_EMPLOYEE_CATEGORY_RULES) {
        if (email && rule.emails.includes(email)) return rule.category;
        if (nameBlob && rule.tokens.some((tk) => nameBlob.includes(tk))) return rule.category;
      }
    }
  }

  const textHint = `${d.assignee_name || ""} ${d.owner_name || ""} ${d.responsible_person || ""}`
    .trim()
    .toLowerCase();
  if (textHint) {
    for (const rule of CC_EMPLOYEE_CATEGORY_RULES) {
      if (rule.emails.some((em) => textHint.includes(em))) return rule.category;
      if (rule.tokens.some((tk) => textHint.includes(tk))) return rule.category;
    }
  }

  return "พนักงานประจำ";
}

function extractMeaningfulComment(brief: any): string {
  const sc = brief?.details?.satisfaction_scores || {};
  const candidates = [sc.suggestions, sc.comment, sc.needs, sc.expectations, brief?.details?.satisfaction_feedback]
    .map((v) => normalizeThaiTextSpacing(String(v || "")))
    .filter((s) => s.length > 0 && !PLACEHOLDER_COMMENTS.has(s.toLowerCase()));

  if (candidates.length === 0) return "";

  // รวมข้อความที่ไม่ซ้ำกัน (เช่น กรณีกรอกทั้งความต้องการและข้อเสนอแนะคนละข้อความ)
  const unique: string[] = [];
  for (const text of candidates) {
    if (!unique.some((existing) => existing.includes(text) || text.includes(existing))) {
      unique.push(text);
    }
  }
  return unique.join(" • ");
}

function classifyFeedbackLevel(comment: string, averagePercent: number): string {
  const c = comment.toLowerCase();
  const suggestionKeywords = [
    "อยากให้",
    "ต้องการให้",
    "ควร",
    "แนะนำให้",
    "เสนอ",
    "ปรับปรุง",
    "เร็วขึ้น",
    "ล่วงหน้า",
    "แนบลิ้ง",
    "แนบลิงก์",
    "calendar",
  ];
  if (suggestionKeywords.some((kw) => c.includes(kw))) {
    return "ข้อเสนอแนะเพื่อพัฒนา";
  }
  if (averagePercent >= 85) {
    return "คำชมเชย";
  }
  return "ข้อคิดเห็นทั่วไป";
}

export const DEFAULT_CLOSED_QUARTER_CUTOFFS: Record<string, string> = {
  // ปิดยอดไตรมาส Q1 ปีงบฯ 2570 วันที่ 21 ธ.ค. 2026 ทันทีโดยไม่ต้องรอสิ้นเดือน (งานที่ส่งประเมินหลังจากนี้จะถูกยกยอดเข้า Q2-70 อัตโนมัติ)
  "2570_Q1": "2026-12-21T23:59:59+07:00",
};

function applyQuarterRolloverCutoffs(
  baseInfo: {
    fyBE: number;
    fyShort: string;
    quarter: FeedbackQuarterCode;
    quarterTag: string;
    formattedTime: string;
  },
  evalTimestampMs: number,
  cutoffs: Record<string, string>
): {
  fyBE: number;
  fyShort: string;
  quarter: FeedbackQuarterCode;
  quarterTag: string;
  formattedTime: string;
} {
  let { fyBE, quarter } = baseInfo;
  const order: FeedbackQuarterCode[] = ["Q1", "Q2", "Q3", "Q4"];

  for (let step = 0; step < 4; step++) {
    const key = `${fyBE}_${quarter}`;
    const cutoffIso = cutoffs[key];
    if (!cutoffIso) break;
    const cutoffMs = new Date(cutoffIso).getTime();
    if (Number.isNaN(cutoffMs) || evalTimestampMs <= cutoffMs) break;

    const idx = order.indexOf(quarter);
    if (idx < 3) {
      quarter = order[idx + 1];
    } else {
      quarter = "Q1";
      fyBE += 1;
    }
  }

  const fyShort = String(fyBE).slice(-2);
  return {
    fyBE,
    fyShort,
    quarter,
    quarterTag: `${quarter}-${fyShort}`,
    formattedTime: baseInfo.formattedTime,
  };
}

function getQuarterCompletionStatus(
  targetFyCE: number,
  refYear: number,
  refMonthIndex: number,
  refDay: number,
  cutoffs: Record<string, string>
): Record<FeedbackQuarterCode, { isCompleted: boolean; endLabel: string }> {
  const fyBE = targetFyCE + 543;
  const isOnOrAfter = (y: number, m: number, d: number) => {
    if (refYear !== y) return refYear > y;
    if (refMonthIndex !== m) return refMonthIndex > m;
    return refDay >= d;
  };

  const resolveStatus = (q: FeedbackQuarterCode, defY: number, defM: number, defD: number, defLabel: string) => {
    const cutoffIso = cutoffs[`${fyBE}_${q}`];
    if (cutoffIso) {
      const dt = new Date(cutoffIso);
      const labelDate = !Number.isNaN(dt.getTime())
        ? dt.toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "numeric" })
        : defLabel;
      return {
        isCompleted: true,
        endLabel: `ปิดยอดแล้ว (${labelDate})`,
      };
    }
    return {
      isCompleted: isOnOrAfter(defY, defM, defD),
      endLabel: defLabel,
    };
  };

  return {
    Q1: resolveStatus("Q1", targetFyCE - 1, 11, 31, `31 ธ.ค. ${fyBE - 1}`),
    Q2: resolveStatus("Q2", targetFyCE, 2, 31, `31 มี.ค. ${fyBE}`),
    Q3: resolveStatus("Q3", targetFyCE, 5, 30, `30 มิ.ย. ${fyBE}`),
    Q4: resolveStatus("Q4", targetFyCE, 8, 30, `30 ก.ย. ${fyBE}`),
  };
}

function createEmptyQuarterRow(
  quarter: FeedbackQuarterCode,
  isQuarterCompleted: boolean,
  quarterEndLabel: string
): FeedbackQuarterScoreRow {
  return {
    quarter,
    isQuarterCompleted,
    quarterEndLabel,
    respondents: 0,
    tangibility: 0,
    reliability: 0,
    responsiveness: 0,
    assurance: 0,
    empathy: 0,
    totalPoints: 0,
    maxPoints: 25,
    percentage: 0,
    avgTangibility: 0,
    avgReliability: 0,
    avgResponsiveness: 0,
    avgAssurance: 0,
    avgEmpathy: 0,
  };
}

function createEmptyQuarterMap(
  completionMap: Record<FeedbackQuarterCode, { isCompleted: boolean; endLabel: string }>
): Record<FeedbackQuarterCode, FeedbackQuarterScoreRow> {
  return {
    Q1: createEmptyQuarterRow("Q1", completionMap.Q1.isCompleted, completionMap.Q1.endLabel),
    Q2: createEmptyQuarterRow("Q2", completionMap.Q2.isCompleted, completionMap.Q2.endLabel),
    Q3: createEmptyQuarterRow("Q3", completionMap.Q3.isCompleted, completionMap.Q3.endLabel),
    Q4: createEmptyQuarterRow("Q4", completionMap.Q4.isCompleted, completionMap.Q4.endLabel),
  };
}

function finalizeQuarterMap(map: Record<FeedbackQuarterCode, FeedbackQuarterScoreRow>) {
  (["Q1", "Q2", "Q3", "Q4"] as FeedbackQuarterCode[]).forEach((q) => {
    const row = map[q];
    row.maxPoints = 25;
    if (row.respondents > 0) {
      // แปลงผลรวมคะแนนดิบเป็นคะแนนเฉลี่ยเต็ม 5.00 ต่อด้าน (รวมคะแนนเต็ม 25.00 ตามฟอร์แมตมาตรฐานแท็บ 18-CC)
      const exactW = row.tangibility / row.respondents;
      const exactX = row.reliability / row.respondents;
      const exactY = row.responsiveness / row.respondents;
      const exactZ = row.assurance / row.respondents;
      const exactAA = row.empathy / row.respondents;
      const exactTotal25 = exactW + exactX + exactY + exactZ + exactAA;

      row.avgTangibility = Math.round(exactW * 100) / 100;
      row.avgReliability = Math.round(exactX * 100) / 100;
      row.avgResponsiveness = Math.round(exactY * 100) / 100;
      row.avgAssurance = Math.round(exactZ * 100) / 100;
      row.avgEmpathy = Math.round(exactAA * 100) / 100;

      // เก็บทศนิยมละเอียด 6 ตำแหน่งสำหรับส่งเข้าชีต (แสดงผล 0.00 ในชีต) เพื่อให้สูตร =SUM(W:AA) และ =ROUND(AB/25*100,2) แม่นยำตรง 100%
      row.tangibility = Math.round(exactW * 1000000) / 1000000;
      row.reliability = Math.round(exactX * 1000000) / 1000000;
      row.responsiveness = Math.round(exactY * 1000000) / 1000000;
      row.assurance = Math.round(exactZ * 1000000) / 1000000;
      row.empathy = Math.round(exactAA * 1000000) / 1000000;

      row.totalPoints = Math.round(exactTotal25 * 100) / 100;
      row.percentage = Math.round((exactTotal25 / 25) * 10000) / 100;
    }
  });
}

/**
 * คำนวณข้อมูลความพึงพอใจและข้อคิดเห็นลูกค้าทั้งหมดของปีงบประมาณนั้น (สะสมถึงสิ้นเดือน asOfDate)
 * สำหรับกรอกลงแท็บ 18-CC ทั้งตารางคะแนน 5 มิติ (U–AD) และตารางการตอบสนองความเห็นลูกค้า (F–S)
 */
export interface ComputeFeedback18CCOptions {
  assignees?: any[];
  includeActiveQuarter?: boolean;
  closedQuarterCutoffs?: Record<string, string>; // จุดตัดปิดยอดรายไตรมาส (งานที่ประเมินหลังจุดตัดจะถูกยกยอดเข้าไตรมาสถัดไปอัตโนมัติ)
}

export function computeCustomerFeedback18CCData(
  briefs: any[],
  asOfDate: Date = new Date(),
  options: ComputeFeedback18CCOptions = {}
): CustomerFeedback18CCPayload {
  const { year: refYear, monthIndex: refMonth, day: refDay } = toBangkokParts(asOfDate);
  const targetFyCE = refMonth >= 9 ? refYear + 1 : refYear;
  const targetFyBE = targetFyCE + 543;
  const targetFyShort = String(targetFyBE).slice(-2);

  const mergedCutoffs: Record<string, string> = {
    ...DEFAULT_CLOSED_QUARTER_CUTOFFS,
    ...(options.closedQuarterCutoffs || {}),
  };

  // วันสิ้นสุดของเดือนที่เลือก (23:59:59 เวลาไทย) เพื่อให้ซิงค์รายเดือนสะสมยอดถึงสิ้นเดือนนั้นอย่างแม่นยำ
  const endOfSelectedMonthUtc = new Date(Date.UTC(refYear, refMonth + 1, 0, 16, 59, 59, 999));
  const monthCodes = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const asOfMonthCode = monthCodes[refMonth] || "DEC";

  // ตรวจสอบว่าไตรมาสใดปิดยอด/ครบกำหนดแล้วบ้าง (ไม่ต้องรอสิ้นเดือนเมื่อมีการปิดยอดไตรมาสแล้ว)
  const completionMap = getQuarterCompletionStatus(targetFyCE, refYear, refMonth, refDay, mergedCutoffs);
  if (options.includeActiveQuarter) {
    const activeQ = applyQuarterRolloverCutoffs(
      resolveThaiFiscalQuarter(asOfDate),
      asOfDate.getTime(),
      mergedCutoffs
    ).quarter;
    completionMap[activeQ].isCompleted = true;
  }
  const completedQuarters = (["Q1", "Q2", "Q3", "Q4"] as FeedbackQuarterCode[]).filter(
    (q) => completionMap[q].isCompleted
  );

  const scoresBySection = {
    overall: createEmptyQuarterMap(completionMap),
    design: createEmptyQuarterMap(completionMap),
    pr: createEmptyQuarterMap(completionMap),
    content: createEmptyQuarterMap(completionMap),
  };

  // กรองตามกฎเหล็ก CC TEAM Rule #1 และ #4 (เฉพาะงานจริงที่ไม่ถูกลบ ไม่ใช่งานทดสอบ และมีผลประเมินจริง)
  const validEvaluated = (briefs || []).filter((b) => {
    if (!b || b.status === "purged" || b.status === "cancelled" || b.status === "cancel") return false;
    const d = b.details || {};
    if (d.is_deleted || d.is_permanently_deleted || d.is_test || d.is_quotation || d.quotation) return false;
    const pName = String(b.project_name || "");
    if (
      /\[(STRESS_TEST|TEST|BENCHMARK)\]/i.test(pName) ||
      /Automated Load Benchmark/i.test(pName) ||
      pName.toLowerCase().startsWith("test")
    ) {
      return false;
    }
    const avgPct = Number(d.satisfaction_scores?.averagePercent || d.satisfaction_rate || 0);
    return avgPct > 0;
  });

  interface EnrichedSurveyItem {
    brief: any;
    evalTimestampMs: number;
    quarter: FeedbackQuarterCode;
    quarterTag: string;
    formattedTime: string;
    unitKey: FeedbackUnitCategory;
    serviceLabel: string;
    tangibility: number;
    reliability: number;
    responsiveness: number;
    assurance: number;
    empathy: number;
    averagePercent: number;
    commentText: string;
  }

  const fyItems: EnrichedSurveyItem[] = [];

  for (const b of validEvaluated) {
    const d = b.details || {};
    const sc = d.satisfaction_scores || {};
    const rawEvalTime = sc.evaluatedAt || d.satisfaction_evaluated_at || b.completed_at || b.created_at;
    const evalDateObj = rawEvalTime ? new Date(rawEvalTime) : new Date();
    const safeEvalDate = Number.isNaN(evalDateObj.getTime()) ? new Date() : evalDateObj;

    if (safeEvalDate.getTime() > endOfSelectedMonthUtc.getTime()) {
      continue;
    }

    const baseQInfo = resolveThaiFiscalQuarter(safeEvalDate);
    const qInfo = applyQuarterRolloverCutoffs(baseQInfo, safeEvalDate.getTime(), mergedCutoffs);
    if (qInfo.fyBE !== targetFyBE) {
      continue;
    }

    const fallbackScore = Math.min(
      5,
      Math.max(1, Math.round(((Number(d.satisfaction_rate || 100) / 100) * 5) * 100) / 100)
    );

    // Mapping 5 มิติตามที่ยืนยัน:
    // W: Tangibility <- accuracy
    // X: Reliability <- timeliness
    // Y: Responsiveness <- attentiveness
    // Z: Assurance <- quality
    // AA: Empathy <- ownership
    const tangibility = Number(sc.accuracy || fallbackScore);
    const reliability = Number(sc.timeliness || fallbackScore);
    const responsiveness = Number(sc.attentiveness || fallbackScore);
    const assurance = Number(sc.quality || fallbackScore);
    const empathy = Number(sc.ownership || fallbackScore);
    const averagePercent =
      Number(sc.averagePercent || d.satisfaction_rate) ||
      Math.round(((tangibility + reliability + responsiveness + assurance + empathy) / 25) * 100);

    const { unitKey, serviceLabel } = resolveFeedbackServiceUnit(b);
    const commentText = extractMeaningfulComment(b);

    fyItems.push({
      brief: b,
      evalTimestampMs: safeEvalDate.getTime(),
      quarter: qInfo.quarter,
      quarterTag: qInfo.quarterTag,
      formattedTime: qInfo.formattedTime,
      unitKey,
      serviceLabel,
      tangibility,
      reliability,
      responsiveness,
      assurance,
      empathy,
      averagePercent,
      commentText,
    });
  }

  // เรียงตามเวลาประเมินจากเก่าไปใหม่เพื่อให้ลำดับ (1..N) คงที่ตรงตามไทม์ไลน์จริง
  fyItems.sort((a, b) => a.evalTimestampMs - b.evalTimestampMs);

  const addScoreToRow = (target: FeedbackQuarterScoreRow, item: EnrichedSurveyItem) => {
    target.respondents += 1;
    target.tangibility += item.tangibility;
    target.reliability += item.reliability;
    target.responsiveness += item.responsiveness;
    target.assurance += item.assurance;
    target.empathy += item.empathy;
  };

  // นับทุก Task ชิ้นงานย่อยที่แบบประเมินถูกตอบกลับครบ 100% (ทั้งตารางขวา V–AD และตารางซ้าย F–S)
  const seqByQuarter: Record<string, number> = {};
  const commentRows: FeedbackCommentSheetRow[] = [];

  for (const item of fyItems) {
    addScoreToRow(scoresBySection.overall[item.quarter], item);
    addScoreToRow(scoresBySection[item.unitKey][item.quarter], item);

    seqByQuarter[item.quarterTag] = (seqByQuarter[item.quarterTag] || 0) + 1;
    const sc = item.brief.details?.satisfaction_scores || {};
    const shortRef = String(item.brief.id || "").slice(0, 8);
    const cleanProj = normalizeThaiTextSpacing(item.brief.project_name || "งานบริการทีม CC").replace(/[\t\r\n]+/g, " ").trim();
    const evaluator = normalizeThaiTextSpacing(
      sc.evaluatedBy || item.brief.coordinator_nickname || "ผู้รับบริการ"
    ).replace(/[\t\r\n]+/g, " ").trim();
    const hasTextComment = Boolean(item.commentText);
    const level = hasTextComment ? classifyFeedbackLevel(item.commentText, item.averagePercent) : "-";

    commentRows.push({
      briefId: String(item.brief.id || ""),
      quarterTag: item.quarterTag,
      seq: seqByQuarter[item.quarterTag],
      timeStr: item.formattedTime,
      employeeType: resolveCcEmployeeCategoryForBrief(item.brief, options.assignees || []),
      serviceType: item.serviceLabel,
      comment: hasTextComment ? item.commentText.replace(/[\r\n]+/g, " ").trim() : "-",
      feedbackLevel: level,
      responseAction: !hasTextComment
        ? "-"
        : level === "คำชมเชย"
        ? "รับทราบและขอบคุณผู้รับบริการ"
        : "ดำเนินการ",
      nonActionReason: !hasTextComment ? "ไม่มีข้อเสนอแนะเพิ่มเติม" : "-",
      method: !hasTextComment
        ? "-"
        : level === "คำชมเชย"
        ? "แจ้งผลชื่นชมแก่ทีมงานเพื่อรักษามาตรฐานการให้บริการ"
        : "นำข้อเสนอแนะเข้าที่ประชุมทีม CC เพื่อปรับปรุงกระบวนการให้บริการ",
      dueDate: "-",
      status: !hasTextComment || level === "คำชมเชย" ? "Done" : "กำลังดำเนินการ",
      result: !hasTextComment
        ? `ส่งมอบงานเรียบร้อย (ผลประเมิน ${item.averagePercent}%)`
        : level === "คำชมเชย"
        ? "ทีมงานรับทราบและรักษามาตรฐานคุณภาพบริการ"
        : "อยู่ระหว่างติดตามผลการปรับปรุงตามข้อเสนอแนะ",
      note: `${cleanProj} (${evaluator}) [REF:${shortRef}]`,
      projectName: cleanProj,
      evaluatedBy: evaluator,
      averagePercent: item.averagePercent,
    });
  }

  finalizeQuarterMap(scoresBySection.overall);
  finalizeQuarterMap(scoresBySection.design);
  finalizeQuarterMap(scoresBySection.pr);
  finalizeQuarterMap(scoresBySection.content);

  const totalRawEarned = fyItems.reduce(
    (s, it) => s + it.tangibility + it.reliability + it.responsiveness + it.assurance + it.empathy,
    0
  );
  const totalRawMax = fyItems.length * 25;
  const overallAveragePercent =
    totalRawMax > 0 ? Math.round((totalRawEarned / totalRawMax) * 10000) / 100 : 0;

  return {
    tabName: "18-CC",
    fiscalYearBE: targetFyBE,
    fiscalYearShort: targetFyShort,
    asOfMonthCode,
    asOfIso: asOfDate.toISOString(),
    completedQuarters,
    totalEvaluatedCount: fyItems.length,
    totalEvaluatedTasksCount: fyItems.length,
    overallAveragePercent,
    scoresBySection,
    commentRows,
  };
}

/**
 * แปลงตารางคะแนนความพึงพอใจ 5 มิติ (U–AD) เป็น TSV สำหรับคัดลอกไปวางในแท็บ 18-CC ได้ทันที
 * กฎ: กรอกยาวครบทุกช่อง (V–AD) เฉพาะไตรมาสที่ครบกำหนดแล้วเท่านั้น เพื่อไม่ให้ผู้นำข้อมูลไปใช้เกิดความสับสน
 */
export function feedbackScoresToTSV(payload: CustomerFeedback18CCPayload): string {
  const sections: Array<{ label: string; key: keyof CustomerFeedback18CCPayload["scoresBySection"] }> = [
    { label: "คะแนนความพึงพอใจทีม CC (ภาพรวม)", key: "overall" },
    { label: "งานออกแบบ", key: "design" },
    { label: "งานประชาสัมพันธ์", key: "pr" },
    { label: "งานคอนเทนต์", key: "content" },
  ];

  const lines: string[] = [];
  for (const sec of sections) {
    lines.push(
      [
        sec.label,
        "จำนวนคนตอบ",
        "Tangibility",
        "Reliability",
        "Responsiveness",
        "Assurance",
        "Empathy",
        "รวมคะแนน",
        "คะแนนเต็ม",
        "ร้อยละความพึงพอใจ",
      ].join("\t")
    );
    (["Q1", "Q2", "Q3", "Q4"] as FeedbackQuarterCode[]).forEach((q) => {
      const r = payload.scoresBySection[sec.key][q];
      if (!r.isQuarterCompleted) {
        lines.push([q, "", "", "", "", "", "", "", "", ""].join("\t"));
      } else {
        lines.push(
          [
            q,
            r.respondents,
            r.tangibility,
            r.reliability,
            r.responsiveness,
            r.assurance,
            r.empathy,
            r.totalPoints,
            r.maxPoints,
            `${r.percentage}%`,
          ].join("\t")
        );
      }
    });
    lines.push("");
  }
  return lines.join("\n").trim();
}

/**
 * แปลงตารางความคิดเห็นลูกค้า (F–S) เป็น TSV สำหรับคัดลอกวางตั้งแต่เซลล์ F6 ของแท็บ 18-CC
 */
export function feedbackCommentsToTSV(rows: FeedbackCommentSheetRow[]): string {
  return rows
    .map((r) =>
      [
        r.quarterTag,
        r.seq,
        r.timeStr,
        r.employeeType,
        r.serviceType,
        r.comment.replace(/[\r\n]+/g, " "),
        r.feedbackLevel,
        r.responseAction,
        r.nonActionReason,
        r.method,
        r.dueDate,
        r.status,
        r.result,
        r.note.replace(/[\r\n]+/g, " "),
      ].join("\t")
    )
    .join("\n");
}

export function feedback18CCToCSV(payload: CustomerFeedback18CCPayload): string {
  const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines: string[] = [];

  lines.push("=== ส่วนที่ 1: คะแนนความพึงพอใจทีม CC (แท็บ 18-CC คอลัมน์ U-AD) ===");
  lines.push(
    [
      "หมวดหมู่",
      "ไตรมาส",
      "จำนวนคนตอบ",
      "Tangibility",
      "Reliability",
      "Responsiveness",
      "Assurance",
      "Empathy",
      "รวมคะแนน",
      "คะแนนเต็ม",
      "ร้อยละความพึงพอใจ",
    ]
      .map(esc)
      .join(",")
  );

  const sections: Array<{ label: string; key: keyof CustomerFeedback18CCPayload["scoresBySection"] }> = [
    { label: "ภาพรวมทีม CC", key: "overall" },
    { label: "งานออกแบบ", key: "design" },
    { label: "งานประชาสัมพันธ์", key: "pr" },
    { label: "งานคอนเทนต์", key: "content" },
  ];

  for (const sec of sections) {
    (["Q1", "Q2", "Q3", "Q4"] as FeedbackQuarterCode[]).forEach((q) => {
      const r = payload.scoresBySection[sec.key][q];
      lines.push(
        [
          sec.label,
          q,
          r.respondents,
          r.tangibility,
          r.reliability,
          r.responsiveness,
          r.assurance,
          r.empathy,
          r.totalPoints,
          r.maxPoints,
          r.percentage,
        ]
          .map(esc)
          .join(",")
      );
    });
  }

  lines.push("");
  lines.push("=== ส่วนที่ 2: การตอบสนองต่อความเห็นของลูกค้าทีม CC (แท็บ 18-CC คอลัมน์ F-S) ===");
  lines.push(
    [
      "ไตรมาส",
      "ลำดับ",
      "Time",
      "ประเภทพนักงาน",
      "ประเภทบริการ",
      "ความคิดเห็น",
      "ระดับความเห็นของลูกค้า",
      "การตอบสนอง",
      "เหตุผล กรณีไม่ดำเนินการ",
      "วิธีการดำเนินงาน",
      "กำหนดแล้วเสร็จ",
      "สถานะการดำเนินงาน",
      "ผลการดำเนินงาน",
      "หมายเหตุ",
    ]
      .map(esc)
      .join(",")
  );

  for (const c of payload.commentRows) {
    lines.push(
      [
        c.quarterTag,
        c.seq,
        c.timeStr,
        c.employeeType,
        c.serviceType,
        c.comment,
        c.feedbackLevel,
        c.responseAction,
        c.nonActionReason,
        c.method,
        c.dueDate,
        c.status,
        c.result,
        c.note,
      ]
        .map(esc)
        .join(",")
    );
  }

  return lines.join("\n");
}

/**
 * โค้ด Google Apps Script สำเร็จรูปสำหรับวางในไฟล์ "ปี 70 quarter-1 Customer Feedback"
 * ล็อกสิทธิ์ Hard-Guard ให้เขียนเฉพาะแท็บ "18-CC" เท่านั้น 100% (ไม่แตะแท็บทีมอื่นเด็ดขาด)
 */
export const CUSTOMER_FEEDBACK_18CC_APPS_SCRIPT = `/**
 * CC TEAM Customer Feedback Sync Connector (เฉพาะแท็บ "18-CC" เท่านั้น)
 * ไฟล์เป้าหมาย: ปี 70 quarter-1 Customer Feedback
 * ความปลอดภัยและกติกาการกรอกข้อมูล:
 * 1. Hard-Locked Tab Guard: เขียนข้อมูลเฉพาะแท็บที่ชื่อ "18-CC" เท่านั้น ไม่แตะแท็บทีมอื่นเด็ดขาด
 * 2. Completed-Quarter-Only Scores: ตารางคะแนน Q1–Q4 (คอลัมน์ V–AD) จะกรอกเฉพาะเมื่อครบไตรมาสแล้วเท่านั้น
 *    (31 ธ.ค. = Q1, 31 มี.ค. = Q2, 30 มิ.ย. = Q3, 30 ก.ย. = Q4) เพื่อป้องกันความสับสนของผู้นำข้อมูลไปใช้
 * 3. Full-Row Fill (V–AD): เมื่อครบไตรมาส จะกรอกยาวครบทุกช่อง (จำนวนคนตอบ, 5 มิติ, รวมคะแนน, คะแนนเต็ม, ร้อยละ) ทั้ง 4 ตาราง
 * 4. Non-Destructive Feedback Upsert: อัปเดตความเห็นลูกค้า (คอลัมน์ F–S เริ่มแถว 6 ข้ามแถวตัวอย่างที่ 5) ทุกเดือน โดยไม่ทับคอลัมน์ L–S ที่ทีมกรอกไว้แล้ว
 */
var TARGET_TAB_NAME = "18-CC";

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
  } catch (err) {
    return jsonOut({ status: "error", message: "Script lock timeout" });
  }

  try {
    var payload = JSON.parse(e.postData.contents);
    if (payload.type !== "Customer_Feedback_18CC") {
      return jsonOut({ status: "error", message: "Unsupported payload type: " + payload.type });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TARGET_TAB_NAME);
    if (!sheet || sheet.getName() !== TARGET_TAB_NAME) {
      return jsonOut({ status: "error", message: "ไม่พบแท็บชื่อ " + TARGET_TAB_NAME + " ในไฟล์นี้" });
    }

    var data = payload.data || {};
    var scoreResult = updateSatisfactionScoreTables_(sheet, data.scoresBySection || {});
    var commentsResult = upsertCustomerCommentsTable_(sheet, data.commentRows || []);

    return jsonOut({
      status: "success",
      tab: TARGET_TAB_NAME,
      scoresUpdated: scoreResult.updatedRows,
      completedQuartersFilled: scoreResult.filledRows,
      commentsUpserted: commentsResult.upserted,
      commentsAppended: commentsResult.appended
    });
  } catch (err) {
    return jsonOut({ status: "error", message: err.toString() });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(TARGET_TAB_NAME);
  return jsonOut({
    status: "ok",
    message: "CC Customer Feedback 18-CC Connector Ready (Completed-Quarter Full-Row Mode)",
    foundTargetTab: Boolean(sheet && sheet.getName() === TARGET_TAB_NAME)
  });
}

/**
 * อัปเดตตารางคะแนนความพึงพอใจ 5 มิติ ยาวครบทุกช่อง (คอลัมน์ V–AD) ทั้งภาพรวมและแยก 3 สายงาน
 * โดยกรอกเฉพาะไตรมาสที่ครบกำหนดแล้ว (qData.isQuarterCompleted === true) เท่านั้น
 */
function updateSatisfactionScoreTables_(sheet, scoresBySection) {
  var uValues = sheet.getRange(1, 21, 50, 1).getValues();
  var currentSection = "overall";
  var updatedRows = 0;
  var filledRows = 0;

  for (var i = 0; i < uValues.length; i++) {
    var rowNum = i + 1;
    var label = String(uValues[i][0] || "").replace(/\\s+/g, "").trim();

    if (label.indexOf("งานออกแบบ") !== -1) {
      currentSection = "design";
      continue;
    } else if (label.indexOf("งานประชาสัมพันธ์") !== -1) {
      currentSection = "pr";
      continue;
    } else if (label.indexOf("งานคอนเทนต์") !== -1) {
      currentSection = "content";
      continue;
    }

    if (label === "Q1" || label === "Q2" || label === "Q3" || label === "Q4") {
      var secObj = scoresBySection[currentSection];
      if (!secObj || !secObj[label]) continue;
      var qData = secObj[label];

      // คอลัมน์ V..AA (col 22..27 = 6 ช่อง) และ AB..AD (col 28..30 = 3 ช่อง รวมยาวครบทุกช่อง V..AD)
      var targetRangeVtoAA = sheet.getRange(rowNum, 22, 1, 6);
      var targetRangeABtoAD = sheet.getRange(rowNum, 28, 1, 3);
      var existingFormulas = targetRangeABtoAD.getFormulas()[0];

      if (Boolean(qData.isQuarterCompleted) && Number(qData.respondents) > 0) {
        targetRangeVtoAA.setValues([[
          Number(qData.respondents) || 0,
          Number(qData.tangibility) || 0,
          Number(qData.reliability) || 0,
          Number(qData.responsiveness) || 0,
          Number(qData.assurance) || 0,
          Number(qData.empathy) || 0
        ]]);
        sheet.getRange(rowNum, 23, 1, 5).setNumberFormat("0.00");

        // คะแนนแต่ละด้านเต็ม 5.00 -> รวมคะแนนเต็ม 25 (AC = 25) และคงสูตรเดิมใน AB / AD ไว้เสมอ
        if (!existingFormulas[0]) {
          sheet.getRange(rowNum, 28).setFormula("=SUM(W" + rowNum + ":AA" + rowNum + ")");
        }
        if (!existingFormulas[1]) {
          sheet.getRange(rowNum, 29).setValue(25);
        }
        if (!existingFormulas[2]) {
          sheet.getRange(rowNum, 30).setFormula("=IF(AC" + rowNum + ">0, ROUND(AB" + rowNum + "/AC" + rowNum + "*100, 2), 0)");
        }
        filledRows++;
      } else {
        // ไตรมาสที่ยังไม่ถึง/ยังไม่มีข้อมูล: เว้นว่างเฉพาะ V..AA โดยคงสูตรและคะแนนเต็ม 25 ใน AB..AD ไว้ตามเทมเพลตชีต
        targetRangeVtoAA.clearContent();
      }
      updatedRows++;
    }
  }
  return { updatedRows: updatedRows, filledRows: filledRows };
}

/**
 * Smart Upsert ตารางความเห็นลูกค้า (คอลัมน์ F–S = col 6..19)
 * เริ่มแถวที่ 6 (ข้ามแถวที่ 5 ที่เป็นแถว "ตัวอย่าง") และไม่เขียนทับคอลัมน์ L–S หากทีมงานบันทึกการตอบสนองไว้แล้ว
 */
function upsertCustomerCommentsTable_(sheet, commentRows) {
  var startRow = 5;
  var e5Val = String(sheet.getRange(5, 5).getValue() || "").trim();
  if (e5Val.indexOf("ตัวอย่าง") !== -1) {
    startRow = 6; // ข้ามแถวตัวอย่างสีเหลือง
  }

  var lastRow = Math.max(sheet.getLastRow(), startRow);
  var scanCount = Math.max(1, lastRow - startRow + 1);
  var existingData = sheet.getRange(startRow, 6, scanCount, 14).getValues(); // F..S (14 คอลัมน์)

  var refRowMap = {};
  var maxUsedRow = startRow - 1;

  for (var i = 0; i < existingData.length; i++) {
    var row = existingData[i];
    var fQuarter = String(row[0] || "").trim();
    var kComment = String(row[5] || "").trim();
    var sNote = String(row[13] || "").trim();
    if (fQuarter || kComment || sNote) {
      maxUsedRow = startRow + i;
      var refMatch = sNote.match(/\\[REF:([a-zA-Z0-9-]+)\\]/);
      if (refMatch && refMatch[1]) {
        refRowMap["REF_" + refMatch[1]] = { rowNum: startRow + i, values: row };
      } else if (kComment && kComment !== "-" && kComment.length >= 5) {
        refRowMap["TXT_" + kComment.slice(0, 80)] = { rowNum: startRow + i, values: row };
      }
    }
  }

  var appended = 0;
  var upserted = 0;
  var appendBuffer = [];

  for (var cIdx = 0; cIdx < commentRows.length; cIdx++) {
    var c = commentRows[cIdx];
    var shortRef = String(c.briefId || "").slice(0, 8);
    var cleanCmt = String(c.comment || "").trim();
    var matchInfo =
      (shortRef && refRowMap["REF_" + shortRef]) ||
      (cleanCmt && cleanCmt !== "-" && cleanCmt.length >= 5 ? refRowMap["TXT_" + cleanCmt.slice(0, 80)] : null);

    if (matchInfo) {
      var prev = matchInfo.values;
      var mergedRow = [
        c.quarterTag,
        c.seq,
        c.timeStr,
        c.employeeType,
        c.serviceType,
        c.comment,
        prev[6] || c.feedbackLevel,
        prev[7] || c.responseAction,
        prev[8] || c.nonActionReason,
        prev[9] || c.method,
        prev[10] || c.dueDate,
        prev[11] || c.status,
        prev[12] || c.result,
        prev[13] || c.note
      ];
      sheet.getRange(matchInfo.rowNum, 6, 1, 14).setValues([mergedRow]);
      upserted++;
    } else {
      appendBuffer.push([
        c.quarterTag,
        c.seq,
        c.timeStr,
        c.employeeType,
        c.serviceType,
        c.comment,
        c.feedbackLevel,
        c.responseAction,
        c.nonActionReason,
        c.method,
        c.dueDate,
        c.status,
        c.result,
        c.note
      ]);
      appended++;
      upserted++;
    }
  }

  if (appendBuffer.length > 0) {
    var appendRange = sheet.getRange(maxUsedRow + 1, 6, appendBuffer.length, 14);
    appendRange.setValues(appendBuffer);
    appendRange.setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  }

  var finalLastUsed = Math.max(maxUsedRow, maxUsedRow + appendBuffer.length);
  if (finalLastUsed >= startRow) {
    var totalRowsCount = finalLastUsed - startRow + 1;
    sheet.getRange(startRow, 6, totalRowsCount, 2).setHorizontalAlignment("center");
    sheet.getRange(startRow, 8, totalRowsCount, 1)
      .setNumberFormat("dd/mm/yyyy hh:mm:ss")
      .setHorizontalAlignment("center");
  }

  return { upserted: upserted, appended: appended };
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
`;
