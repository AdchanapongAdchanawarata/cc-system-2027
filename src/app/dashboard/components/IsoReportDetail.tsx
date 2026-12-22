"use client";

import { useState, useEffect, useMemo } from "react";
import {
  ShieldCheck,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  TrendingUp,
  FileSpreadsheet,
  Download,
  Users,
  Building2,
  Sparkles,
  ArrowRight,
  Filter,
  Search,
  ChevronRight,
  Eye,
  Info,
  Calendar,
  Layers,
  Award,
  RefreshCw,
  BarChart3,
  FileText,
  Target,
  Lightbulb,
  Compass,
  Zap,
  BookOpen,
  Check,
  ShieldAlert,
  ExternalLink,
  Ban,
  CheckCheck,
  Upload,
  Trash2,
  Paperclip,
  File,
  X,
  Maximize2,
  ChevronDown,
  ChevronUp,
  FileCheck,
  HeartHandshake
} from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { computeSatisfactionAnalytics } from "@/utils/okrSettings";
import WiTrackingView from "./WiTrackingView";
import StakeholdersReportDetail from "./StakeholdersReportDetail";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { getBriefSaveCost } from "@/utils/stats";
import { format, parseISO, isValid } from "date-fns";

// =========================================================================
// TYPES & DATA STRUCTURES (ISO 9001:2015 Standard Structure)
// =========================================================================

export type StockTimeframe = "1D" | "1W" | "1M" | "3M" | "6M" | "1Y" | "YTD" | "ALL" | "CUSTOM";

export type IsoTabType =
  | "risk-analysis"
  | "swot-stakeholders"
  | "risk-register"
  | "wi"
  | "management-review"
  | "requirements-evidence"
  | "stakeholders";

// Risk & Opportunity Item schema according to ISO 9001:2015 Clause 6.1
export interface RiskOpportunityItem {
  id: string;
  context: string;
  subContext: string;
  team: "CC" | "QS";
  type: "O" | "R"; // O: Opportunity, R: Risk
  issue: string;
  rootCause: string;
  strategyType: "ลดความเสี่ยง" | "โอกาสในการพัฒนา";
  strategyDetail: string;
}

// Stakeholders Data according to ISO 9001:2015 Clause 4.2 (รอการสำรวจและบันทึกความต้องการจริง)
export const STAKEHOLDERS_DATA = [
  {
    id: "sh-1",
    group: "ผู้บริหาร",
    avatar: "👔",
    needs: "ยังไม่มีข้อมูล (รอรับฟังความเห็นเข้าสู่ระบบ)",
    expectations: "ยังไม่มีข้อมูล (รอรับฟังความเห็นเข้าสู่ระบบ)",
    systemRole: "Internal Leadership & Policy",
    targetUnit: "internal",
    hasData: false
  },
  {
    id: "sh-2",
    group: "พนักงาน",
    avatar: "👥",
    needs: "ยังไม่มีข้อมูล (รอรับฟังความเห็นเข้าสู่ระบบ)",
    expectations: "ยังไม่มีข้อมูล (รอรับฟังความเห็นเข้าสู่ระบบ)",
    systemRole: "Core Operations & Team CC",
    targetUnit: "internal",
    hasData: false
  },
  {
    id: "sh-3",
    group: "มหาวิทยาลัยเชียงใหม่",
    avatar: "🏛️",
    needs: "ยังไม่มีข้อมูล (รอรับฟังความเห็นเข้าสู่ระบบ)",
    expectations: "ยังไม่มีข้อมูล (รอรับฟังความเห็นเข้าสู่ระบบ)",
    systemRole: "Academic & Institutional Parent",
    targetUnit: "external",
    hasData: false
  },
  {
    id: "sh-4",
    group: "ภาคเอกชน / ภาคอุตสาหกรรม",
    avatar: "🏢",
    needs: "ยังไม่มีข้อมูล (รอรับฟังความเห็นเข้าสู่ระบบ)",
    expectations: "ยังไม่มีข้อมูล (รอรับฟังความเห็นเข้าสู่ระบบ)",
    systemRole: "Commercial & Business Partners",
    targetUnit: "pm_project",
    hasData: false
  }
];

// =========================================================================
// ISO 9001:2015 REQUIREMENTS & EVIDENCE MAPPING DATA
// =========================================================================
export interface IsoClauseMappingItem {
  id: string;
  chapter: string;
  chapterNumber: number;
  clauseNumber: string;
  titleTh: string;
  titleEn: string;
  requirementSummary: string;
  compliancePercent: number;
  status: "full" | "high" | "not_in_field";
  statusLabel: string;
  description: string;
  evidences: {
    label: string;
    targetTab?: IsoTabType;
    targetWi?: "WI-CC-001" | "WI-CC-003" | "WI-CC-004" | "WI-CC-005";
    targetAnchor?: string;
    targetDimension?: "reputation" | "operational";
    linkUrl?: string;
    docRef?: string;
  }[];
  recommendedEvidences?: string[];
  notes?: string;
  inField: boolean;
}

export interface UploadedClauseEvidence {
  id: string;
  clauseNumber: string;
  fileName: string;
  fileSize: string;
  fileType: "pdf" | "word" | "excel" | "image" | "csv" | "other";
  fileData: string;
  uploadedAt: string;
}

export const ISO_CLAUSES_MAPPING_DATA: IsoClauseMappingItem[] = [
  // --- หมวด 4: บริบทขององค์กร ---
  {
    id: "iso-4-1",
    chapter: "หมวด 4: บริบทขององค์กร",
    chapterNumber: 4,
    clauseNumber: "4.1",
    titleTh: "ความเข้าใจองค์กรและบริบท",
    titleEn: "Understanding the organization and its context",
    requirementSummary: "ระบุและวิเคราะห์ประเด็นปัจจัยภายในและภายนอกองค์กรที่มีผลต่อทิศทางเชิงกลยุทธ์และผลลัพธ์ของระบบ QMS",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "ทีม CC ได้ดำเนินการวิเคราะห์สภาพแวดล้อมภายใน (จุดแข็ง จุดอ่อน บุคลากร ระบบงาน) และสภาพแวดล้อมภายนอก (โอกาส อุปสรรค เทคโนโลยี AI และพฤติกรรมผู้รับบริการ) ครอบคลุมทุกมิติ",
    evidences: [
      {
        label: "ดูการวิเคราะห์ SWOT บริบททีม",
        targetTab: "swot-stakeholders",
        targetAnchor: "sec-swot-matrix",
        docRef: "ISO 9001:2015 ข้อกำหนด 4.1 (บริบททีม SWOT)"
      }
    ],
    recommendedEvidences: [
      "รายงานการประชุมทบทวนบริบทองค์กรประจำปี (Annual Context Review Minutes)",
      "รายงานวิเคราะห์สภาพแวดล้อมภายนอกและแนวโน้มเทคโนโลยีสื่อสร้างสรรค์ (Market & Tech Trend Analysis)"
    ],
    inField: true
  },
  {
    id: "iso-4-2",
    chapter: "หมวด 4: บริบทขององค์กร",
    chapterNumber: 4,
    clauseNumber: "4.2",
    titleTh: "ความเข้าใจความต้องการและความคาดหวังของผู้มีส่วนได้ส่วนเสีย",
    titleEn: "Understanding the needs and expectations of interested parties",
    requirementSummary: "ชี้บ่งผู้มีส่วนได้ส่วนเสียที่เกี่ยวข้อง พร้อมระบุความต้องการและความคาดหวังในการรับบริการสื่อสารและผลิตสื่อ",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "ระบุผู้มีส่วนได้ส่วนเสียครบทั้ง 8 กลุ่ม (บุคลากรภายใน, หน่วยงานผู้ขอรับบริการ, ผู้บริหาร, ประชาชนภายนอก, สื่อมวลชน, นักศึกษา, ภาคเอกชน, ศิษย์เก่า) พร้อมวิเคราะห์ความต้องการและการตอบสนอง",
    evidences: [
      {
        label: "ดูตารางวิเคราะห์ผู้มีส่วนได้ส่วนเสีย 8 กลุ่ม",
        targetTab: "swot-stakeholders",
        targetAnchor: "sec-stakeholders-table",
        docRef: "ISO 9001:2015 ข้อกำหนด 4.2 (ทะเบียนผู้มีส่วนได้ส่วนเสีย)"
      }
    ],
    recommendedEvidences: [
      "แบบสำรวจความต้องการและความคาดหวังของผู้มีส่วนได้ส่วนเสียประจำปี (Stakeholder Needs Survey)",
      "ข้อตกลงกำหนดระยะเวลาส่งมอบมาตรฐานร่วมกับหน่วยงานภายใน"
    ],
    inField: true
  },
  {
    id: "iso-4-3",
    chapter: "หมวด 4: บริบทขององค์กร",
    chapterNumber: 4,
    clauseNumber: "4.3",
    titleTh: "การกำหนดขอบเขตของระบบการจัดการคุณภาพ",
    titleEn: "Determining the scope of the quality management system",
    requirementSummary: "กำหนดขอบเขตและความสามารถในการประยุกต์ใช้ข้อกำหนดของระบบ QMS ให้สอดคล้องกับพันธกิจทีม",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "กำหนดขอบเขตครอบคลุมบริการงานสื่อสารองค์กร สื่อประชาสัมพันธ์ (Artwork Graphic, คลิปวิดีโอ, ข่าวสาร Content, สื่อสารกิจกรรมและแคมเปญ) ของหน่วยงาน",
    evidences: [
      {
        label: "ดูขอบเขตงานและตัวชี้วัด KRI ทีม",
        targetTab: "risk-analysis",
        targetAnchor: "sec-tab1-kri",
        targetDimension: "reputation",
        docRef: "ISO 9001:2015 ข้อกำหนด 6.1 (วิเคราะห์ความเสี่ยงและ KRI)"
      }
    ],
    recommendedEvidences: [
      "เอกสารประกาศขอบเขตระบบบริหารคุณภาพ (QMS Scope Statement) ที่ลงนามอนุมัติโดยผู้อำนวยการ",
      "ผังความสัมพันธ์ของกระบวนการทั้งหมดในขอบเขตระบบงาน (QMS Boundary & Process Interactions)"
    ],
    inField: true
  },
  {
    id: "iso-4-4",
    chapter: "หมวด 4: บริบทขององค์กร",
    chapterNumber: 4,
    clauseNumber: "4.4",
    titleTh: "ระบบการจัดการคุณภาพและกระบวนการ",
    titleEn: "Quality management system and its processes",
    requirementSummary: "จัดทำ นำไปปฏิบัติ ดำรงรักษา และปรับปรุงระบบกระบวนการทำงานคุณภาพอย่างต่อเนื่อง",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "กำหนดขั้นตอนมาตรฐานการปฏิบัติงาน (WI) 4 ขั้นตอนหลัก: วางแผน-ผลิต-ตรวจ-เผยแพร่ ควบคุมด้วยระบบดิจิทัล CC System 2027 พร้อม Dashboard ตรวจสอบสถานะงานแบบเรียลไทม์",
    evidences: [
      {
        label: "ดูผังขั้นตอนการปฏิบัติงาน (WI)",
        targetTab: "wi",
        targetAnchor: "sec-wi-flow",
        targetWi: "WI-CC-001",
        docRef: "WI-CC-001 & WI-CC-003"
      }
    ],
    recommendedEvidences: [
      "ผังกระบวนการปฏิสัมพันธ์ของงานภาพรวม (Interaction of Processes / SIPOC Diagram)",
      "รายงานสรุปผลการติดตามดัชนีชี้วัดประสิทธิภาพกระบวนการ (Process Performance Log)"
    ],
    inField: true
  },

  // --- หมวด 5: ภาวะผู้นำ ---
  {
    id: "iso-5-1",
    chapter: "หมวด 5: ภาวะผู้นำ",
    chapterNumber: 5,
    clauseNumber: "5.1",
    titleTh: "ภาวะผู้นำและความมุ่งมั่น",
    titleEn: "Leadership and commitment",
    requirementSummary: "ผู้นำทีมและผู้บริหารแสดงความมุ่งมั่น กำหนดทิศทาง ส่งเสริมความตระหนัก และมุ่งเน้นความพึงพอใจของลูกค้า",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "หัวหน้าทีมและผู้บริหารร่วมกำหนด Risk Appetite, อนุมัติเป้าหมาย KRI ระดับทีม (ความพึงพอใจ >=85%, ส่งมอบตรงเวลา >=80%) และติดตามผลการดำเนินงานอย่างสม่ำเสมอ",
    evidences: [
      {
        label: "ดูบทสรุปผู้บริหารและตัวชี้วัด KRI",
        targetTab: "risk-analysis",
        targetAnchor: "sec-tab1-kri",
        targetDimension: "reputation",
        docRef: "ISO 9001:2015 ข้อกำหนด 6.1 (มาตรการควบคุมความเสี่ยง)"
      }
    ],
    recommendedEvidences: [
      "บันทึกการสื่อสารวิสัยทัศน์ นโยบายคุณภาพ และทิศทางกลยุทธ์ต่อบุคลากรในทีม",
      "บันทึกการอนุมัติการจัดสรรงบประมาณและทรัพยากรด้านเทคโนโลยีสื่อสารสร้างสรรค์จากฝ่ายบริหาร"
    ],
    inField: true
  },
  {
    id: "iso-5-2",
    chapter: "หมวด 5: ภาวะผู้นำ",
    chapterNumber: 5,
    clauseNumber: "5.2",
    titleTh: "นโยบายคุณภาพ",
    titleEn: "Quality policy",
    requirementSummary: "จัดทำ สื่อสาร และนำนโยบายคุณภาพไปปฏิบัติอย่างสอดคล้องกับบริบทองค์กร",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "ยึดมั่นนโยบายส่งมอบงานสื่อสารที่มีคุณภาพ ถูกต้องตามอัตลักษณ์องค์กร รวดเร็วตรงเวลา และสร้างความพึงพอใจสูงสุดแก่ผู้รับบริการทุกระดับ",
    evidences: [
      {
        label: "ดูนโยบายคุณภาพและเป้าหมาย KRI",
        targetTab: "risk-analysis",
        targetAnchor: "sec-tab1-kri",
        targetDimension: "reputation",
        docRef: "นโยบายทีมสื่อสารสร้างสรรค์ 2027"
      }
    ],
    recommendedEvidences: [
      "ประกาศนโยบายคุณภาพทีม CC ที่ลงนามโดยผู้บริหารระดับสูง",
      "หลักฐานการเผยแพร่นโยบายคุณภาพผ่านช่องทางต่างๆ (ป้ายประกาศ, Intranet, อีเมลเวียน)"
    ],
    inField: true
  },
  {
    id: "iso-5-3",
    chapter: "หมวด 5: ภาวะผู้นำ",
    chapterNumber: 5,
    clauseNumber: "5.3",
    titleTh: "บทบาท หน้าที่ความรับผิดชอบ และอำนาจหน้าที่ในองค์กร",
    titleEn: "Organizational roles, responsibilities and authorities",
    requirementSummary: "มอบหมายหน้าที่ ความรับผิดชอบ และอำนาจในการปฏิบัติงานอย่างชัดเจนและสื่อสารทั่วทั้งทีม",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "แบ่งบทบาทชัดเจนในระบบ: ผู้ประสานงาน (Coordinator), ผู้ปฏิบัติงาน (Assignee: Creative, Content, PR), ผู้ตรวจงาน (AD Reviewer), และหัวหน้าทีมผู้อนุมัติขั้นสุดท้าย",
    evidences: [
      {
        label: "ดูขั้นตอนการมอบหมายงานใน WI",
        targetTab: "wi",
        targetAnchor: "sec-wi-flow",
        targetWi: "WI-CC-001",
        docRef: "WI-CC-001 (ขั้นตอนที่ 1-2)"
      }
    ],
    recommendedEvidences: [
      "แผนผังโครงสร้างการบริหารงานทีม (Org Chart) พร้อมคำบรรยายลักษณะงาน (Job Description - JD)",
      "คำสั่งแต่งตั้งคณะทำงานด้านระบบบริหารคุณภาพและผู้ประสานงานหลัก (QMR / Task Force Appoint Order)"
    ],
    inField: true
  },

  // --- หมวด 6: การวางแผน ---
  {
    id: "iso-6-1",
    chapter: "หมวด 6: การวางแผน",
    chapterNumber: 6,
    clauseNumber: "6.1",
    titleTh: "การปฏิบัติการเพื่อระบุความเสี่ยงและโอกาส",
    titleEn: "Actions to address risks and opportunities",
    requirementSummary: "ประเมินความเสี่ยงและโอกาส วางแผนมาตรการจัดการ และประเมินประสิทธิผลของมาตรการ",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "จัดทำทะเบียนความเสี่ยงและโอกาส 11 รายการ, วิเคราะห์กลยุทธ์ TOWS Matrix (SO, ST, WO, WT), คำนวณ Residual Risk Matrix 5x5 และติดตาม Risk Action Plan ต่อเนื่อง",
    evidences: [
      {
        label: "ดูทะเบียนความเสี่ยงและ TOWS Matrix",
        targetTab: "risk-register",
        targetAnchor: "sec-tab3-register",
        docRef: "ISO 9001:2015 ข้อกำหนด 6.1 (ทะเบียนความเสี่ยงและ TOWS)"
      }
    ],
    recommendedEvidences: [
      "แผนปฏิบัติการจัดการความเสี่ยง (Risk Action Plan) พร้อมบันทึกการติดตามผลรอบ 6 เดือน",
      "บันทึกการประเมินความเสี่ยงและโอกาสรอบใหม่เมื่อบริบทหรือกระบวนการมีการเปลี่ยนแปลง"
    ],
    inField: true
  },
  {
    id: "iso-6-2",
    chapter: "หมวด 6: การวางแผน",
    chapterNumber: 6,
    clauseNumber: "6.2",
    titleTh: "วัตถุประสงค์คุณภาพและการวางแผนเพื่อให้บรรลุ",
    titleEn: "Quality objectives and planning to achieve them",
    requirementSummary: "กำหนดวัตถุประสงค์คุณภาพที่สามารถวัดผลได้ สอดคล้องกับนโยบาย และมีการเฝ้าระวังอย่างเป็นรูปธรรม",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "กำหนด KRI 1: ดัชนีความพึงพอใจรวม >=85% (ครอบคลุม 4 มิติ: คุณภาพ, ความตรงต่อเวลา, การสื่อสาร, การประสานงาน) และ KRI 2: อัตราส่งมอบตรงเวลา >=80%",
    evidences: [
      {
        label: "ดูตัวชี้วัด KRI Real-time",
        targetTab: "risk-analysis",
        targetAnchor: "sec-tab1-kri",
        targetDimension: "reputation",
        docRef: "KRI Target vs Actual Dashboard"
      }
    ],
    recommendedEvidences: [
      "ตารางแผนปฏิบัติการเพื่อบรรลุวัตถุประสงค์คุณภาพ (Action Plan for Quality Objectives)",
      "รายงานสรุปผลสัมฤทธิ์ของเป้าหมาย KRI ประจำปีเสนอต่อผู้บริหาร"
    ],
    inField: true
  },
  {
    id: "iso-6-3",
    chapter: "หมวด 6: การวางแผน",
    chapterNumber: 6,
    clauseNumber: "6.3",
    titleTh: "การวางแผนการเปลี่ยนแปลง",
    titleEn: "Planning of changes",
    requirementSummary: "วางแผนและควบคุมเมื่อมีความจำเป็นต้องเปลี่ยนแปลงข้อกำหนด ทรัพยากร หรือกระบวนการทำงาน",
    compliancePercent: 95,
    status: "high",
    statusLabel: "สอดคล้องสูง (95%)",
    description: "ระบบรองรับ Change Request กรณีผู้ขอรับบริการปรับเปลี่ยนข้อมูล Brief หรือแก้ไของค์ประกอบสื่อกลางคัน พร้อมบันทึก Timeline และประเมินผลกระทบต่อ Deadline",
    evidences: [
      {
        label: "ดูการติดตามและปรับปรุงงานใน WI",
        targetTab: "wi",
        targetAnchor: "sec-wi-flow",
        targetWi: "WI-CC-001",
        docRef: "WI-CC Flow Step 2-3"
      }
    ],
    recommendedEvidences: [
      "แบบฟอร์มขอเปลี่ยนแปลงข้อกำหนดหรือระบบงาน (Change Request Form)",
      "บันทึกการประเมินผลกระทบและความเสี่ยงก่อนอนุมัติการเปลี่ยนแปลงงานบรีฟหรือขั้นตอน WI"
    ],
    inField: true
  },

  // --- หมวด 7: การสนับสนุน ---
  {
    id: "iso-7-1",
    chapter: "หมวด 7: การสนับสนุน",
    chapterNumber: 7,
    clauseNumber: "7.1",
    titleTh: "ทรัพยากร (คน เครื่องมือ สภาพแวดล้อม และระบบดิจิทัล)",
    titleEn: "Resources",
    requirementSummary: "จัดสรรบุคลากร อุปกรณ์ ซอฟต์แวร์ และโครงสร้างพื้นฐานที่จำเป็นต่อการปฏิบัติงาน",
    compliancePercent: 95,
    status: "high",
    statusLabel: "สอดคล้องสูง (95%)",
    description: "บริหารจัดการภาระงาน (Workload) เฉลี่ยตามความเชี่ยวชาญของทีมงาน, สนับสนุนซอฟต์แวร์ลิขสิทธิ์สร้างสรรค์ และระบบ Cloud Storage จัดเก็บ Asset คุณภาพสูง",
    evidences: [
      {
        label: "ดูรายงานภาระงานและการกระจายงาน",
        targetTab: "risk-analysis",
        targetAnchor: "sec-tab1-op-kri",
        targetDimension: "operational",
        docRef: "Workload Distribution Analytics"
      }
    ],
    recommendedEvidences: [
      "ทะเบียนควบคุมทรัพย์สิน อุปกรณ์คอมพิวเตอร์ และกล้องถ่ายภาพ (Hardware Asset Inventory)",
      "บันทึกประวัติการบำรุงรักษาอุปกรณ์และใบอนุญาตซอฟต์แวร์ลิขสิทธิ์ (Software License Log)"
    ],
    inField: true
  },
  {
    id: "iso-7-2",
    chapter: "หมวด 7: การสนับสนุน",
    chapterNumber: 7,
    clauseNumber: "7.2",
    titleTh: "ความสามารถของบุคลากร",
    titleEn: "Competence",
    requirementSummary: "มั่นใจว่าบุคลากรมีความรู้ ทักษะ ความสามารถ และได้รับการพัฒนาอย่างต่อเนื่อง",
    compliancePercent: 95,
    status: "high",
    statusLabel: "สอดคล้องสูง (95%)",
    description: "คัดเลือกและมอบหมายงานตรงกับความถนัดของทีมงาน (Graphic 2D, 3D, Motion, Video Editor, Copywriter) พร้อมการอบรมและแบ่งปันความรู้เรื่อง AI Tools",
    evidences: [
      {
        label: "ดูรายชื่อทีมและผู้รับมอบหมายงาน",
        targetTab: "wi",
        targetAnchor: "sec-wi-flow",
        targetWi: "WI-CC-003",
        docRef: "Assignee Management Profiles"
      }
    ],
    recommendedEvidences: [
      "แผนพัฒนาศักยภาพบุคลากรรายบุคคล (Individual Development Plan - IDP)",
      "ใบประกาศนียบัตรหรือประวัติการฝึกอบรม (Training Records & Evaluation) ของบุคลากรในทีม"
    ],
    inField: true
  },
  {
    id: "iso-7-3",
    chapter: "หมวด 7: การสนับสนุน",
    chapterNumber: 7,
    clauseNumber: "7.3",
    titleTh: "ความตระหนัก",
    titleEn: "Awareness",
    requirementSummary: "สร้างความตระหนักต่อมาตรฐานคุณภาพ เป้าหมาย KRI และผลกระทบต่อภาพลักษณ์องค์กร",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "บุคลากรทุกคนรับทราบนโยบายคุณภาพ ทบทวน WI ประจำปี มีระบบ Alert เตือนอัตโนมัติเมื่อตรวจพบงานที่มีแนวโน้มหลุด WI หรือ Overdue ไปยัง Assignee และหัวหน้าทีม",
    evidences: [
      {
        label: "ดูระบบแจ้งเตือน Overdue & WI Compliance",
        targetTab: "wi",
        targetAnchor: "sec-wi-flow",
        targetWi: "WI-CC-001",
        docRef: "Automated WI Alert & Audit System"
      }
    ],
    recommendedEvidences: [
      "ผลการทดสอบความเข้าใจและความตระหนักด้าน QMS (Quality Awareness Quiz)",
      "บันทึกการปฐมนิเทศพนักงานใหม่เกี่ยวกับระเบียบปฏิบัติงานและมาตรฐานคุณภาพ"
    ],
    inField: true
  },
  {
    id: "iso-7-4",
    chapter: "หมวด 7: การสนับสนุน",
    chapterNumber: 7,
    clauseNumber: "7.4",
    titleTh: "การสื่อสาร",
    titleEn: "Communication",
    requirementSummary: "กำหนดแนวทางการสื่อสารภายในทีมและระหว่างหน่วยงานอย่างชัดเจน ถูกต้อง และทันเวลา",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "ใช้ระบบ CC System เป็นศูนย์กลางการสื่อสาร พร้อมระบบอีเมลแจ้งเตือนทุกจุดเปลี่ยนสถานะ, บันทึกหมายเหตุการประชุม/เจรจานอกระบบ และระบบข้อความประสานงานในใบงาน",
    evidences: [
      {
        label: "ดูขั้นตอนการติดต่อสื่อสารและแบบฟอร์ม",
        targetTab: "wi",
        targetAnchor: "sec-wi-flow",
        targetWi: "WI-CC-001",
        docRef: "Brief Request & Collaboration Portal"
      }
    ],
    recommendedEvidences: [
      "ตารางเมทริกซ์แผนการสื่อสาร (Communication Matrix: ผู้ส่ง สาร ช่องทาง ความถี่ ผู้รับ)",
      "บันทึกรายงานการประชุมภายในทีมประจำสัปดาห์/เดือน (Weekly/Monthly Team Meeting Minutes)"
    ],
    inField: true
  },
  {
    id: "iso-7-5",
    chapter: "หมวด 7: การสนับสนุน",
    chapterNumber: 7,
    clauseNumber: "7.5",
    titleTh: "ข้อมูลเอกสาร (การจัดทำและการควบคุม)",
    titleEn: "Documented information",
    requirementSummary: "จัดทำ ควบคุม จัดเก็บ ปกป้อง และสืบค้นข้อมูลเอกสารตามข้อกำหนด ISO",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "บันทึกประวัติการทำงานทุกขั้นตอนในฐานข้อมูล Supabase เข้ารหัสความปลอดภัย พร้อมระบบ Versioning ของไฟล์สื่อ, Export CSV รายการประเมินความเสี่ยง และใบงานย้อนหลังได้ทุกเมื่อ",
    evidences: [
      {
        label: "ดูข้อมูลทะเบียนและส่งออกรายงาน CSV",
        targetTab: "risk-register",
        targetAnchor: "sec-tab3-register",
        docRef: "ISO Database & Document Repository"
      }
    ],
    recommendedEvidences: [
      "บัญชีควบคุมเอกสารหลัก (Master Document Control List)",
      "แบบบันทึกการขอยกเลิกหรือแก้ไขเปลี่ยนแปลงเอกสารระบบคุณภาพ (DAR Document Action Request Form)"
    ],
    inField: true
  },

  // --- หมวด 8: การปฏิบัติการ ---
  {
    id: "iso-8-1",
    chapter: "หมวด 8: การปฏิบัติการ",
    chapterNumber: 8,
    clauseNumber: "8.1",
    titleTh: "การวางแผนและการควบคุมการปฏิบัติการ",
    titleEn: "Operational planning and control",
    requirementSummary: "วางแผน นำไปปฏิบัติ และควบคุมกระบวนการผลิตสื่อให้สอดคล้องกับข้อกำหนดและเวลาที่ตกลง",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "ควบคุมกระบวนการผ่าน WI Tracking Flow แบ่งเป็น 4 ขั้นตอน: วางแผนรับมอบหมาย -> ผลิตสื่อสร้างสรรค์ -> ตรวจทานโดย AD/หัวหน้า -> ส่งมอบและเผยแพร่ พร้อมบันทึกหลักฐานทุกขั้น",
    evidences: [
      {
        label: "ดูขั้นตอนการปฏิบัติงาน WI 4 ขั้นตอน",
        targetTab: "wi",
        targetAnchor: "sec-wi-flow",
        targetWi: "WI-CC-001",
        docRef: "WI-CC-001 / WI-CC-003 Flow Tracking"
      }
    ],
    recommendedEvidences: [
      "แผนตารางการผลิตสื่อประจำเดือน/ประจำโครงการ (Production Schedule)",
      "บันทึกการติดตามความก้าวหน้ารายงานประจำสัปดาห์ (Weekly Production Status Report)"
    ],
    inField: true
  },
  {
    id: "iso-8-2",
    chapter: "หมวด 8: การปฏิบัติการ",
    chapterNumber: 8,
    clauseNumber: "8.2",
    titleTh: "ข้อกำหนดสำหรับผลิตภัณฑ์และบริการ",
    titleEn: "Requirements for products and services",
    requirementSummary: "ระบุ ทบทวน และทำความเข้าใจข้อกำหนด วัตถุประสงค์ และกำหนดส่งมอบของงานสื่อสาร",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "แบบฟอร์มขอรับบริการระบุ Scope, Target Audience, Tone & Mood, วัตถุประสงค์เชิงยุทธศาสตร์, และกำหนดส่งมอบชัดเจน พร้อมการทบทวนความพร้อมก่อนรับงาน",
    evidences: [
      {
        label: "ดูระบบรับคำขอและคัดกรองงาน",
        targetTab: "wi",
        targetAnchor: "sec-wi-flow",
        targetWi: "WI-CC-001",
        docRef: "Service Request Brief System"
      }
    ],
    recommendedEvidences: [
      "แบบฟอร์มขอรับบริการ (Service Brief Intake Form) ที่ระบุความต้องการครบถ้วน",
      "บันทึกการทบทวนความพร้อมและศักยภาพก่อนตอบรับงาน (Feasibility & Requirement Review Record)"
    ],
    inField: true
  },
  {
    id: "iso-8-3",
    chapter: "หมวด 8: การปฏิบัติการ",
    chapterNumber: 8,
    clauseNumber: "8.3",
    titleTh: "การออกแบบและพัฒนาผลิตภัณฑ์และบริการ",
    titleEn: "Design and development of products and services",
    requirementSummary: "กำหนดขั้นตอนการออกแบบ Artwork, Video และ Content มีการสอบทานและยืนยันความถูกต้อง",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "กระบวนการสร้างสรรค์สื่อมีขั้นตอน Concept Design -> Artwork Drafting -> AD Reviewer ตรวจทานองค์ประกอบ อัตลักษณ์ และความถูกต้องก่อน Final Artwork เสมอ",
    evidences: [
      {
        label: "ดูขั้นตอนการผลิตและตรวจทาน Artwork",
        targetTab: "wi",
        targetAnchor: "sec-wi-flow",
        targetWi: "WI-CC-001",
        docRef: "WI-CC-001 ขั้นตอนที่ 2-3"
      }
    ],
    recommendedEvidences: [
      "เอกสารแบบร่างแนวคิดชิ้นงาน (Moodboard / Design Concept Proposal)",
      "บันทึกการตรวจพิจารณาอนุมัติต้นแบบงานออกแบบ (Design Review Sign-off Checklist)"
    ],
    inField: true
  },
  {
    id: "iso-8-4",
    chapter: "หมวด 8: การปฏิบัติการ",
    chapterNumber: 8,
    clauseNumber: "8.4",
    titleTh: "การควบคุมกระบวนการ ผลิตภัณฑ์ และบริการที่จัดหาจากภายนอก",
    titleEn: "Control of externally provided processes, products and services",
    requirementSummary: "ควบคุมกระบวนการจัดซื้อจัดจ้างและประเมินผู้ส่งมอบภายนอก (Outsourced Suppliers / Vendors)",
    compliancePercent: 0,
    status: "not_in_field",
    statusLabel: "ไม่อยู่ในฟิลด์การทำงาน",
    description: "ทีม CC ไม่มีกระบวนการจัดซื้อจัดจ้างพัสดุหรือจัดจ้างผลิตสื่อจากผู้รับจ้างภายนอกโดยตรง",
    evidences: [
      {
        label: "ได้รับการยกเว้นตามขอบเขตระบบ QMS ทีม CC",
        targetTab: "requirements-evidence",
        targetAnchor: "iso-8-4",
        docRef: "ข้อกำหนดขอบเขตงานบริการทีม CC"
      }
    ],
    recommendedEvidences: [
      "เอกสารประกาศขอบเขตการยกเว้นข้อกำหนด 8.4 ในคู่มือคุณภาพ QMS Manual",
      "สัญญาว่าจ้างและข้อตกลงการรักษาความลับ (NDA) หากมีกรณีจ้างงานพิเศษในอนาคต"
    ],
    notes: "ไม่อยู่ในฟิลด์การทำงานดังกล่าว เนื่องจากทีม CC ดำเนินการออกแบบและผลิตสื่อด้วยบุคลากรภายในองค์กรเป็นหลัก (งานจัดซื้อพัสดุภายนอกดำเนินการผ่านฝ่ายพัสดุกลางของมหาวิทยาลัย/หน่วยงาน)",
    inField: false
  },
  {
    id: "iso-8-5",
    chapter: "หมวด 8: การปฏิบัติการ",
    chapterNumber: 8,
    clauseNumber: "8.5",
    titleTh: "การผลิตและการให้บริการ",
    titleEn: "Production and service provision",
    requirementSummary: "ดำเนินงานผลิตสื่อภายใต้สภาวะที่มีการควบคุม การระบุสถานะ และการสอบกลับได้",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "ทุกใบงานมี ID ประจำงาน มีการติดตามสถานะแบบ Kanban / Table (Pending, In Progress, Review, Completed) ตรวจสอบผู้รับผิดชอบและประวัติการทำงานได้ครบถ้วน",
    evidences: [
      {
        label: "ดูการติดตามงานบริการในระบบ",
        targetTab: "wi",
        targetAnchor: "sec-wi-table",
        targetWi: "WI-CC-001",
        docRef: "CC Production Pipeline"
      }
    ],
    recommendedEvidences: [
      "บันทึกประวัติการผลิตงานในระบบ (Work Order Production Logbook)",
      "ระบบระบุเวอร์ชันของไฟล์งานเพื่อการสอบกลับ (Asset Version & Source File Tracking)"
    ],
    inField: true
  },
  {
    id: "iso-8-6",
    chapter: "หมวด 8: การปฏิบัติการ",
    chapterNumber: 8,
    clauseNumber: "8.6",
    titleTh: "การปล่อยผลิตภัณฑ์และบริการ (การตรวจรับขั้นสุดท้าย)",
    titleEn: "Release of products and services",
    requirementSummary: "ตรวจรับและรับรองผลงานตามเกณฑ์ที่กำหนดก่อนส่งมอบให้ผู้รับบริการหรือเผยแพร่สู่สาธารณะ",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "มีขั้นตอน Final Approval จาก Art Director และผู้ประสานงานหลัก ตรวจสอบความถูกต้องของข้อความ ขนาดไฟล์ และลิขสิทธิ์ภาพ ก่อนกด Complete และส่งมอบ",
    evidences: [
      {
        label: "ดูขั้นตอนการตรวจรับงานและเผยแพร่",
        targetTab: "wi",
        targetAnchor: "sec-wi-flow",
        targetWi: "WI-CC-001",
        docRef: "WI-CC-001 ขั้นตอนที่ 3-4"
      }
    ],
    recommendedEvidences: [
      "แบบฟอร์มตรวจรับและส่งมอบผลงานขั้นสุดท้าย (Final Inspection & Handover Sign-off)",
      "บันทึกลายเซ็นหรืออีเมลยืนยันการตรวจรับมอบผลงานจากผู้ขอรับบริการ"
    ],
    inField: true
  },
  {
    id: "iso-8-7",
    chapter: "หมวด 8: การปฏิบัติการ",
    chapterNumber: 8,
    clauseNumber: "8.7",
    titleTh: "การควบคุมผลลัพธ์ที่ไม่เป็นไปตามข้อกำหนด",
    titleEn: "Control of nonconforming outputs",
    requirementSummary: "ชี้บ่ง ควบคุม และแก้ไขผลงานที่พบข้อบกพร่อง ไม่ถูกต้อง หรือไม่ผ่านเกณฑ์มาตรฐาน",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "ระบบรองรับกระบวนการขอแก้ไขงาน (Revision Loop) โดยผู้ตรวจงานระบุจุดแก้ไขชัดเจน งานจะไม่ถูกปล่อยจนกว่าจะผ่านการแก้ไขและอนุมัติซ้ำ",
    evidences: [
      {
        label: "ดูการจัดการงานแก้ไขใน WI",
        targetTab: "wi",
        targetAnchor: "sec-wi-flow",
        targetWi: "WI-CC-001",
        docRef: "WI-CC-001 Review Loop"
      }
    ],
    recommendedEvidences: [
      "สมุดบันทึกรายการงานที่ไม่เป็นไปตามข้อกำหนด (Non-conformance / Defect Log)",
      "แบบฟอร์มวิเคราะห์สาเหตุและบันทึกการแก้งาน (Rework & Correction Record)"
    ],
    inField: true
  },

  // --- หมวด 9: การประเมินสมรรถนะ ---
  {
    id: "iso-9-1",
    chapter: "หมวด 9: การประเมินสมรรถนะ",
    chapterNumber: 9,
    clauseNumber: "9.1",
    titleTh: "การเฝ้าระวัง การวัด การวิเคราะห์ และการประเมิน",
    titleEn: "Monitoring, measurement, analysis and evaluation",
    requirementSummary: "ประเมินสมรรถนะของกระบวนการ ประสิทธิผลของระบบ QMS และความพึงพอใจของลูกค้า",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "วัดผลความพึงพอใจ 4 มิติด้วยระบบ CSAT Online อัตโนมัติหลังงานเสร็จสิ้น, ติดตาม KRI 1 และ KRI 2 เรียลไทม์ และรายงานเปรียบเทียบสถิติรายไตรมาส (ข้อ 9)",
    evidences: [
      {
        label: "ดูรายงานการวัดผลและสถิติรายไตรมาส",
        targetTab: "risk-analysis",
        targetAnchor: "sec-tab1-quarterly",
        targetDimension: "reputation",
        docRef: "KRI Real-time & Section 9 Analytics"
      }
    ],
    recommendedEvidences: [
      "รายงานสรุปผลการสำรวจความพึงพอใจผู้รับบริการประจำไตรมาส/ปี (CSAT Survey Report)",
      "รายงานวิเคราะห์เปรียบเทียบแนวโน้ม KRI (Quarterly Trend Analysis Report)"
    ],
    inField: true
  },
  {
    id: "iso-9-2",
    chapter: "หมวด 9: การประเมินสมรรถนะ",
    chapterNumber: 9,
    clauseNumber: "9.2",
    titleTh: "การตรวจประเมินภายใน",
    titleEn: "Internal audit",
    requirementSummary: "ดำเนินการตรวจประเมินภายในตามรอบเวลาที่วางแผนไว้ เพื่อยืนยันความสอดคล้องตามมาตรฐาน ISO",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "รองรับการสุ่มตรวจประเมินความสมบูรณ์ของบันทึกใบงาน, ความถูกต้องของขั้นตอน WI, และการปฏิบัติตามมาตรการควบคุมความเสี่ยงอย่างเป็นระบบ",
    evidences: [
      {
        label: "ดูในทะเบียนความเสี่ยงและมาตรการป้องกัน",
        targetTab: "risk-register",
        targetAnchor: "sec-tab3-register",
        docRef: "ทะเบียนความเสี่ยง 11 ข้อ และมาตรการตรวจประเมิน"
      }
    ],
    recommendedEvidences: [
      "แผนการตรวจประเมินภายในประจำปี (Annual Internal Audit Schedule)",
      "รายงานผลการตรวจประเมินภายใน (Internal Audit Report) และทะเบียนใบแจ้งข้อบกพร่อง CAR/PAR Log"
    ],
    inField: true
  },
  {
    id: "iso-9-3",
    chapter: "หมวด 9: การประเมินสมรรถนะ",
    chapterNumber: 9,
    clauseNumber: "9.3",
    titleTh: "การทบทวนของฝ่ายบริหาร",
    titleEn: "Management review",
    requirementSummary: "ฝ่ายบริหารทบทวนความเหมาะสม ความเพียงพอ และประสิทธิผลของระบบ QMS สม่ำเสมอ",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "Dashboard นำเสนอข้อมูลสำคัญสำหรับ Management Review: สถานะความเสี่ยง Residual Risk, สถิติ On-time Delivery, แนวโน้มความพึงพอใจ และข้อเสนอแนะเชิงกลยุทธ์",
    evidences: [
      {
        label: "ดูบันทึกการประชุมร่วมกับผู้บริหาร (Meeting Report)",
        linkUrl: "/dashboard?view=data-reports&report=meeting",
        docRef: "บันทึกการประชุมร่วมกับผู้บริหาร STeP รายเดือน"
      }
    ],
    recommendedEvidences: [
      "วาระการประชุมทบทวนของฝ่ายบริหาร (Management Review Meeting Agenda)",
      "รายงานการประชุมทบทวนของฝ่ายบริหาร (Management Review Minutes) พร้อมข้อสั่งการและมติที่ประชุม"
    ],
    inField: true
  },

  // --- หมวด 10: การปรับปรุง ---
  {
    id: "iso-10-1",
    chapter: "หมวด 10: การปรับปรุง",
    chapterNumber: 10,
    clauseNumber: "10.1",
    titleTh: "ทั่วไป ด้านการปรับปรุง",
    titleEn: "Improvement - General",
    requirementSummary: "ระบุและเลือกโอกาสในการปรับปรุง และนำไปปฏิบัติเพื่อตอบสนองความต้องการของลูกค้า",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "นำข้อมูลข้อเสนอแนะและ Feedback จากผู้รับบริการมาปรับปรุงรูปแบบการจัดเตรียม Brief และยกระดับมาตรฐานผลงานสร้างสรรค์",
    evidences: [
      {
        label: "ดูข้อคิดเห็นและการปรับปรุงบริการ",
        targetTab: "risk-analysis",
        targetAnchor: "sec-tab1-quarterly",
        targetDimension: "reputation",
        docRef: "Customer Feedback & Continuous Improvement Log"
      }
    ],
    recommendedEvidences: [
      "สมุดบันทึกข้อเสนอแนะและโอกาสในการปรับปรุงงาน (Continuous Improvement Register)",
      "รายงานผลการนำข้อเสนอแนะผู้รับบริการไปปรับปรุงกระบวนการทำงานจริง (Action on Feedback Report)"
    ],
    inField: true
  },
  {
    id: "iso-10-2",
    chapter: "หมวด 10: การปรับปรุง",
    chapterNumber: 10,
    clauseNumber: "10.2",
    titleTh: "สิ่งที่ไม่เป็นไปตามข้อกำหนดและการปฏิบัติการแก้ไข",
    titleEn: "Nonconformity and corrective action",
    requirementSummary: "ดำเนินการแก้ไขเมื่อพบข้อบกพร่อง หาสาเหตุที่แท้จริง และวางมาตรการป้องกันการเกิดซ้ำ",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "บันทึกในทะเบียนความเสี่ยง ข้อ 2 (งานล่าช้า) และข้อ 4 (สื่อสารผิดพลาด) พร้อมมาตรการควบคุมและระบบแจ้งเตือนอัตโนมัติเมื่อพบความล่าช้า",
    evidences: [
      {
        label: "ดูทะเบียนความเสี่ยงข้อ 2 และ 4 (มาตรการแก้ไขและป้องกัน)",
        targetTab: "risk-register",
        targetAnchor: "sec-tab3-register",
        docRef: "มาตรการแก้ไขและป้องกันข้อบกพร่องในทะเบียนความเสี่ยง"
      }
    ],
    recommendedEvidences: [
      "ใบคำขอให้ปฏิบัติการแก้ไขและป้องกัน (Corrective Action Request - CAR Form)",
      "หลักฐานการตรวจสอบประสิทธิผลหลังการแก้ไขข้อบกพร่อง (Follow-up & Closure Verification)"
    ],
    inField: true
  },
  {
    id: "iso-10-3",
    chapter: "หมวด 10: การปรับปรุง",
    chapterNumber: 10,
    clauseNumber: "10.3",
    titleTh: "การปรับปรุงอย่างต่อเนื่อง",
    titleEn: "Continual improvement",
    requirementSummary: "เพิ่มประสิทธิผลของระบบ QMS อย่างต่อเนื่องด้วยการพัฒนานวัตกรรมและเครื่องมือสนับสนุน",
    compliancePercent: 100,
    status: "full",
    statusLabel: "สอดคล้อง 100%",
    description: "พัฒนาและยกระดับ CC System 2027 สู่ระบบบริหารจัดการงานสื่อสารดิจิทัลแบบอัตโนมัติ ช่วยลดข้อผิดพลาด ลดเวลาประสานงาน และเพิ่มความโปร่งใสในทุกขั้นตอน",
    evidences: [
      {
        label: "ดูระบบบริหารงาน CC System 2027",
        targetTab: "risk-analysis",
        targetAnchor: "sec-tab1-controls",
        targetDimension: "reputation",
        docRef: "Digital QMS Transformation 2027"
      }
    ],
    recommendedEvidences: [
      "รายงานโครงการปรับปรุงประสิทธิภาพงานนวัตกรรม (Kaizen / Innovation Project Summary)",
      "บันทึกการอัปเกรดระบบเทคโนโลยีดิจิทัล CC System และการประเมินผลการใช้งาน (System Upgrade Log)"
    ],
    inField: true
  }
];

// =========================================================================
// 5x5 HEATMAP MATRIX COMPONENT
// =========================================================================
function RiskMatrix5x5({
  residualL,
  residualI,
  targetL,
  targetI,
  residualLabel,
  targetLabel
}: {
  residualL: number;
  residualI: number;
  targetL: number;
  targetI: number;
  residualLabel: string;
  targetLabel: string;
}) {
  // Impact rows 5 down to 1, Likelihood cols 1 up to 5
  const rows = [5, 4, 3, 2, 1];
  const cols = [1, 2, 3, 4, 5];

  const getCellColor = (score: number) => {
    if (score >= 15) return "bg-rose-500 text-white font-bold";
    if (score >= 10) return "bg-amber-400 text-slate-900 font-bold";
    if (score >= 5) return "bg-amber-100 text-amber-900 font-semibold";
    return "bg-emerald-100 text-emerald-800 font-semibold";
  };

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[460px] p-2">
        <div className="flex items-center justify-between mb-3 text-xs flex-wrap gap-2">
          <span className="font-bold text-slate-700 flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" />
            <span>แกนตั้ง: ผลกระทบ (Impact: 1-5)</span>
            <span className="text-slate-400 mx-1">|</span>
            <span>แกนนอน: โอกาสเกิด (Likelihood: 1-5)</span>
          </span>
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1 text-[11px] font-semibold text-rose-700">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-600 ring-2 ring-rose-300" />
              <span>ความเสี่ยงที่เหลืออยู่ (Residual)</span>
            </span>
            <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 ring-2 ring-emerald-300" />
              <span>ระดับยอมรับได้ (Target)</span>
            </span>
          </div>
        </div>

        <table className="w-full border-collapse border border-slate-200 text-center text-xs">
          <thead>
            <tr className="bg-slate-100/80 text-slate-600 font-bold">
              <th className="p-2 border border-slate-200 w-24">ผลกระทบ (I)</th>
              {cols.map(c => (
                <th key={c} className="p-2 border border-slate-200">
                  L = {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(i => (
              <tr key={i}>
                <td className="p-2 border border-slate-200 font-bold bg-slate-50 text-slate-700">
                  ระดับ {i}
                </td>
                {cols.map(l => {
                  const score = l * i;
                  const isResidual = l === residualL && i === residualI;
                  const isTarget = l === targetL && i === targetI;

                  return (
                    <td
                      key={l}
                      className={`p-2.5 border border-slate-200 relative transition-all ${getCellColor(score)}`}
                    >
                      <div className="font-mono text-xs">{score}</div>
                      
                      {isResidual && (
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                          <span
                            className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black shadow-md ring-2 ring-white animate-pulse"
                            title={residualLabel}
                          >
                            Residual ({score})
                          </span>
                        </div>
                      )}

                      {isTarget && !isResidual && (
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                          <span
                            className="px-2 py-0.5 rounded-full bg-emerald-700 text-white text-[10px] font-black shadow-md ring-2 ring-white"
                            title={targetLabel}
                          >
                            Target ({score})
                          </span>
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>

        {/* Legend */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 text-[11px] text-center font-medium">
          <div className="p-1.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200">
            ต่ำมาก (1-4) ยอมรับได้
          </div>
          <div className="p-1.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200">
            ต่ำ (5-9) เฝ้าระวัง
          </div>
          <div className="p-1.5 rounded-md bg-amber-400 text-slate-900 border border-amber-500 font-bold">
            ปานกลาง (10-14) ควบคุม
          </div>
          <div className="p-1.5 rounded-md bg-rose-500 text-white font-bold shadow-2xs">
            สูง-สูงมาก (15-25) วิกฤต
          </div>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// MAIN COMPONENT: IsoReportDetail
// =========================================================================
export default function IsoReportDetail() {
  const [activeTab, setActiveTab] = useState<IsoTabType>("risk-analysis");
  const [selectedWi, setSelectedWi] = useState<"WI-CC-001" | "WI-CC-003" | "WI-CC-004" | "WI-CC-005">("WI-CC-001");
  const [riskDimension, setRiskDimension] = useState<"reputation" | "operational">("reputation");
  const [timeframe, setTimeframe] = useState<StockTimeframe>("ALL");
  const [filterStartDate, setFilterStartDate] = useState<string>("");
  const [filterEndDate, setFilterEndDate] = useState<string>("");
  const [filterType, setFilterType] = useState<"ALL" | "O" | "R" | "SWOT" | "STAKEHOLDER">("ALL");
  const [searchTerm, setSearchTerm] = useState("");
  const [evidenceFilter, setEvidenceFilter] = useState<"ALL" | "applicable" | "not_in_field">("ALL");
  const [evidenceChapterFilter, setEvidenceChapterFilter] = useState<string>("ALL");
  const [evidenceSearch, setEvidenceSearch] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [rawBriefs, setRawBriefs] = useState<any[]>([]);
  const [assignees, setAssignees] = useState<any[]>([]);
  const supabase = createClient();

  const [uploadedEvidences, setUploadedEvidences] = useState<Record<string, UploadedClauseEvidence[]>>({});
  const [previewFile, setPreviewFile] = useState<UploadedClauseEvidence | null>(null);
  const [expandedRecommendations, setExpandedRecommendations] = useState<Record<string, boolean>>({});

  // Load persistent uploaded evidences from localStorage
  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("cc_iso_uploaded_evidences_v1");
        if (saved) {
          setUploadedEvidences(JSON.parse(saved));
        }
      } catch (e) {
        console.error("Error loading uploaded evidences:", e);
      }
    }
  }, []);

  const saveUploadedEvidences = (updated: Record<string, UploadedClauseEvidence[]>) => {
    setUploadedEvidences(updated);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("cc_iso_uploaded_evidences_v1", JSON.stringify(updated));
      } catch (e) {
        console.warn("Storage warning:", e);
      }
    }
  };

  const handleUploadFileForClause = (clauseNumber: string, file: File) => {
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    const validExtensions = ["pdf", "doc", "docx", "xls", "xlsx", "jpg", "jpeg", "png", "csv"];
    if (!validExtensions.includes(ext)) {
      alert("รองรับเฉพาะไฟล์ตระกูล PDF, Word (.doc, .docx), Excel (.xls, .xlsx), Image (.jpg, .jpeg, .png) และ CSV (.csv) เท่านั้น");
      return;
    }

    let type: UploadedClauseEvidence["fileType"] = "other";
    if (ext === "pdf") type = "pdf";
    else if (["doc", "docx"].includes(ext)) type = "word";
    else if (["xls", "xlsx"].includes(ext)) type = "excel";
    else if (["jpg", "jpeg", "png"].includes(ext)) type = "image";
    else if (ext === "csv") type = "csv";

    const sizeKb = file.size / 1024;
    const formattedSize = sizeKb > 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${Math.round(sizeKb)} KB`;

    const reader = new FileReader();
    reader.onload = (e) => {
      const base64Data = e.target?.result as string;
      const newDoc: UploadedClauseEvidence = {
        id: `doc-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        clauseNumber,
        fileName: file.name,
        fileSize: formattedSize,
        fileType: type,
        fileData: base64Data,
        uploadedAt: new Date().toLocaleDateString("th-TH", {
          day: "numeric",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit"
        })
      };

      setUploadedEvidences(prev => {
        const currentList = prev[clauseNumber] || [];
        const updated = {
          ...prev,
          [clauseNumber]: [...currentList, newDoc]
        };
        if (typeof window !== "undefined") {
          try {
            localStorage.setItem("cc_iso_uploaded_evidences_v1", JSON.stringify(updated));
          } catch (err) {
            console.warn("Storage warning:", err);
          }
        }
        return updated;
      });
    };
    reader.readAsDataURL(file);
  };

  const handleDeleteUploadedFile = (clauseNumber: string, docId: string) => {
    if (!confirm("คุณต้องการลบไฟล์หลักฐานนี้ใช่หรือไม่?")) return;
    setUploadedEvidences(prev => {
      const currentList = prev[clauseNumber] || [];
      const updated = {
        ...prev,
        [clauseNumber]: currentList.filter(f => f.id !== docId)
      };
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("cc_iso_uploaded_evidences_v1", JSON.stringify(updated));
        } catch (err) {
          console.warn("Storage warning:", err);
        }
      }
      return updated;
    });
  };

  const toggleRecommendation = (clauseId: string) => {
    setExpandedRecommendations(prev => ({
      ...prev,
      [clauseId]: !prev[clauseId]
    }));
  };

  const handleNavigateToEvidence = (
    targetTab: IsoTabType,
    targetAnchor?: string,
    targetWi?: "WI-CC-001" | "WI-CC-003" | "WI-CC-004" | "WI-CC-005",
    targetDimension?: "reputation" | "operational"
  ) => {
    setActiveTab(targetTab);
    if (targetWi) setSelectedWi(targetWi);
    if (targetDimension) setRiskDimension(targetDimension);

    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", targetTab);
      if (targetWi) url.searchParams.set("wi", targetWi);
      if (targetAnchor) url.searchParams.set("section", targetAnchor);
      window.history.replaceState({}, "", url.toString());

      if (targetAnchor) {
        setTimeout(() => {
          const el = document.getElementById(targetAnchor);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            el.classList.add("ring-4", "ring-[#E03131]", "ring-offset-4", "transition-all", "duration-500");
            setTimeout(() => {
              el.classList.remove("ring-4", "ring-[#E03131]", "ring-offset-4");
            }, 3500);
          }
        }, 150);
      }
    }
  };

  // Read URL query params on mount for direct tab & WI linking
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab") as IsoTabType;
      if (tabParam === "management-review") {
        setActiveTab("requirements-evidence");
      } else if (
        tabParam &&
        ["risk-analysis", "swot-stakeholders", "risk-register", "wi", "requirements-evidence", "stakeholders"].includes(tabParam)
      ) {
        setActiveTab(tabParam);
      }
      const wiParam = params.get("wi");
      if (wiParam && ["WI-CC-001", "WI-CC-003", "WI-CC-004", "WI-CC-005"].includes(wiParam)) {
        setSelectedWi(wiParam as any);
      }
      const dimensionParam = params.get("dimension");
      if (dimensionParam === "reputation" || dimensionParam === "operational") {
        setRiskDimension(dimensionParam);
      }
      const sectionParam = params.get("section") || params.get("anchor");
      if (sectionParam) {
        setTimeout(() => {
          const el = document.getElementById(sectionParam);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            el.classList.add("ring-4", "ring-[#E03131]", "ring-offset-4", "transition-all", "duration-500");
            setTimeout(() => {
              el.classList.remove("ring-4", "ring-[#E03131]", "ring-offset-4");
            }, 3500);
          }
        }, 350);
      }
    }
  }, []);

  const handleTabChange = (tab: IsoTabType) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", tab);
      window.history.replaceState({}, "", url.toString());
    }
  };

  const handleCustomDateChange = (type: "start" | "end", dateStr: string) => {
    setTimeframe("CUSTOM");
    if (type === "start") {
      setFilterStartDate(dateStr);
    } else {
      setFilterEndDate(dateStr);
    }
  };

  const handleTimeframeChange = (tf: StockTimeframe) => {
    setTimeframe(tf);
    const today = new Date();

    switch (tf) {
      case "1D": {
        const todayStr = format(today, "yyyy-MM-dd");
        setFilterStartDate(todayStr);
        setFilterEndDate(todayStr);
        break;
      }
      case "1W": {
        const start = new Date(today);
        start.setDate(today.getDate() - 7);
        setFilterStartDate(format(start, "yyyy-MM-dd"));
        setFilterEndDate(format(today, "yyyy-MM-dd"));
        break;
      }
      case "1M": {
        const start = new Date(today);
        start.setMonth(today.getMonth() - 1);
        setFilterStartDate(format(start, "yyyy-MM-dd"));
        setFilterEndDate(format(today, "yyyy-MM-dd"));
        break;
      }
      case "3M": {
        const start = new Date(today);
        start.setMonth(today.getMonth() - 3);
        setFilterStartDate(format(start, "yyyy-MM-dd"));
        setFilterEndDate(format(today, "yyyy-MM-dd"));
        break;
      }
      case "6M": {
        const start = new Date(today);
        start.setMonth(today.getMonth() - 6);
        setFilterStartDate(format(start, "yyyy-MM-dd"));
        setFilterEndDate(format(today, "yyyy-MM-dd"));
        break;
      }
      case "1Y": {
        const start = new Date(today);
        start.setFullYear(today.getFullYear() - 1);
        setFilterStartDate(format(start, "yyyy-MM-dd"));
        setFilterEndDate(format(today, "yyyy-MM-dd"));
        break;
      }
      case "YTD": {
        const start = new Date(today.getFullYear(), 0, 1);
        setFilterStartDate(format(start, "yyyy-MM-dd"));
        setFilterEndDate(format(today, "yyyy-MM-dd"));
        break;
      }
      case "ALL": {
        setFilterStartDate("");
        setFilterEndDate("");
        break;
      }
    }
  };

  const parsedStartDate = useMemo(() => {
    if (!filterStartDate) return null;
    try {
      const parts = filterStartDate.split("-");
      if (parts.length === 3) {
        return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      }
      return isValid(parseISO(filterStartDate)) ? parseISO(filterStartDate) : null;
    } catch {
      return null;
    }
  }, [filterStartDate]);

  const parsedEndDate = useMemo(() => {
    if (!filterEndDate) return null;
    try {
      const parts = filterEndDate.split("-");
      if (parts.length === 3) {
        return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      }
      return isValid(parseISO(filterEndDate)) ? parseISO(filterEndDate) : null;
    } catch {
      return null;
    }
  }, [filterEndDate]);

  // Load Real Data from Supabase to support KRI & Control Measures
  useEffect(() => {
    async function loadSystemData() {
      try {
        setLoading(true);
        const { data: briefs, error } = await supabase
          .from("briefs").select("id, status, unit, deadline, completed_at, details, created_at, in_progress_at, coordinator_nickname, requester_email, decision_maker, priority, project_name, assignee_id").neq("status", "purged");

        if (!error && briefs) {
          const activeBriefs = briefs.filter((b: any) => b && b.status !== "purged" && !b.details?.is_permanently_deleted);
          setRawBriefs(activeBriefs);
        }

        const { data: assigneesData } = await supabase
          .from("assignees")
          .select("*");

        if (assigneesData) {
          setAssignees(assigneesData);
        }
      } catch (err) {
        console.error("Error fetching ISO supporting metrics from Supabase:", err);
      } finally {
        setLoading(false);
      }
    }

    loadSystemData();
  }, []);

  // Filtered briefs based on selected timeframe & date range
  const filteredBriefs = useMemo(() => {
    if (!rawBriefs || rawBriefs.length === 0) return [];
    return rawBriefs.filter(b => {
      if (!b.created_at) return true;
      const bDate = b.created_at.slice(0, 10);
      if (filterStartDate && bDate < filterStartDate) return false;
      if (filterEndDate && bDate > filterEndDate) return false;
      return true;
    });
  }, [rawBriefs, filterStartDate, filterEndDate]);

  // Analytics for the selected period
  const periodAnalytics = useMemo(() => {
    const total = filteredBriefs.length;
    const completed = filteredBriefs.filter(b => b.status === "completed");
    const inProgress = filteredBriefs.filter(b => b.status === "in_progress");
    const pending = filteredBriefs.filter(b => b.status === "pending");

    let onTimeCount = 0;
    let overdueCount = 0;
    let totalSaveCost = 0;
    const nowTime = Date.now();
    const ONE_DAY_MS = 1000 * 60 * 60 * 24;

    filteredBriefs.forEach(b => {
      if (b.status !== "cancelled" && b.status !== "purged") {
        totalSaveCost += getBriefSaveCost(b);
      }
      const dStr = b.deadline || b.details?.usage_date || b.details?.publish_date;
      if (dStr && b.status !== "completed" && b.status !== "cancelled" && nowTime > new Date(dStr).getTime() + ONE_DAY_MS) {
        overdueCount++;
      }
    });

    completed.forEach(b => {
      if (b.deadline && b.completed_at) {
        if (new Date(b.completed_at).getTime() <= new Date(b.deadline).getTime() + ONE_DAY_MS) {
          onTimeCount++;
        }
      } else {
        onTimeCount++;
      }
    });

    const onTimeRate = completed.length > 0 ? Math.round((onTimeCount / completed.length) * 1000) / 10 : 0;
    const completionRate = total > 0 ? Math.round((completed.length / total) * 1000) / 10 : 0;

    const sat = computeSatisfactionAnalytics(filteredBriefs);

    const units = {
      creative: filteredBriefs.filter(b => b.unit === "creative").length,
      content: filteredBriefs.filter(b => b.unit === "content").length,
      pr: filteredBriefs.filter(b => b.unit === "pr").length,
      internal: filteredBriefs.filter(b => b.unit === "internal").length,
    };

    const satScore = sat.evaluatedCount > 0 ? sat.overallAverage : 0;
    const hasEvaluations = sat.evaluatedCount > 0;
    const satOk = satScore >= 85;
    const onTimeOk = onTimeRate >= 80;

    let riskLevel = "รอผลการประเมิน (ยังไม่มีงานส่งมอบในรอบ)";
    let riskColor = "slate";
    let matrixL = 0;
    let matrixI = 0;

    if (total === 0 || completed.length === 0) {
      riskLevel = "รอผลการประเมิน (ยังไม่มีงานส่งมอบในรอบ)";
      riskColor = "slate";
      matrixL = 0;
      matrixI = 0;
    } else if (hasEvaluations) {
      if (satOk && onTimeOk) {
        riskLevel = "ความเสี่ยงระดับต่ำ (Low Risk - ควบคุมได้ดี)";
        riskColor = "emerald";
        matrixL = 1;
        matrixI = 2;
      } else if (satOk || onTimeOk) {
        riskLevel = "ความเสี่ยงระดับปานกลาง (Medium Risk - เฝ้าระวัง)";
        riskColor = "amber";
        matrixL = 2;
        matrixI = 3;
      } else {
        riskLevel = "ความเสี่ยงระดับสูง (High Risk - เร่งแก้ไข)";
        riskColor = "rose";
        matrixL = 3;
        matrixI = 4;
      }
    } else {
      if (onTimeOk) {
        riskLevel = "ส่งมอบตรงเวลา (รอแบบประเมินความพึงพอใจ)";
        riskColor = "blue";
        matrixL = 1;
        matrixI = 2;
      } else {
        riskLevel = "ส่งมอบล่าช้า (รอแบบประเมินความพึงพอใจ)";
        riskColor = "amber";
        matrixL = 2;
        matrixI = 3;
      }
    }

    return {
      total,
      totalBriefs: total,
      completed: completed.length,
      inProgress: inProgress.length,
      pending: pending.length,
      pendingCount: pending.length,
      overdueCount,
      totalSaveCost,
      onTimeCount,
      onTimeRate,
      completionRate,
      satisfactionRate: satScore,
      evaluatedCount: sat.evaluatedCount,
      dimensions: sat.dimensions,
      units,
      riskLevel,
      riskColor,
      matrixL,
      matrixI,
      riskScore: matrixL * matrixI,
    };
  }, [filteredBriefs]);

  // Quarterly comparison for Section 9 (FY70: Oct 2026 - Sep 2027)
  const quarterlyComparison = useMemo(() => {
    if (!rawBriefs || rawBriefs.length === 0) return [];
    const qList = [
      { key: "Q1", label: "ไตรมาส 1 (ต.ค.-ธ.ค. 2026)", months: ["2026-10", "2026-11", "2026-12"] },
      { key: "Q2", label: "ไตรมาส 2 (ม.ค.-มี.ค. 2027)", months: ["2027-01", "2027-02", "2027-03"] },
      { key: "Q3", label: "ไตรมาส 3 (เม.ย.-มิ.ย. 2027)", months: ["2027-04", "2027-05", "2027-06"] },
      { key: "Q4", label: "ไตรมาส 4 (ก.ค.-ก.ย. 2027)", months: ["2027-07", "2027-08", "2027-09"] },
    ];

    return qList.map(q => {
      const qBriefs = rawBriefs.filter(b => {
        const m = b.created_at?.slice(0, 7);
        return m && q.months.includes(m);
      });
      const completed = qBriefs.filter(b => b.status === "completed");
      let onTimeCount = 0;
      completed.forEach(b => {
        if (b.deadline && b.completed_at) {
          if (new Date(b.completed_at).getTime() <= new Date(b.deadline).getTime() + 86400000) onTimeCount++;
        } else onTimeCount++;
      });
      const onTimeRate = completed.length > 0 ? Math.round((onTimeCount / completed.length) * 1000) / 10 : 0;
      const sat = computeSatisfactionAnalytics(qBriefs);

      let status = "ยังไม่มีข้อมูล";
      if (qBriefs.length === 0) {
        status = "ยังไม่มีข้อมูล";
      } else if (completed.length === 0) {
        status = "รองานเสร็จสิ้น";
      } else if (sat.evaluatedCount === 0) {
        status = onTimeRate >= 80 ? "ตรงเวลา (รอแบบประเมิน)" : "ส่งมอบล่าช้า";
      } else if (onTimeRate >= 80 && sat.overallAverage >= 85) {
        status = "ผ่านเกณฑ์ KRI";
      } else {
        status = "เฝ้าระวัง";
      }

      return {
        quarter: q.key,
        label: q.label,
        totalBriefs: qBriefs.length,
        completedCount: completed.length,
        onTimeRate: completed.length > 0 ? `${onTimeRate}%` : "-",
        satisfactionRate: sat.evaluatedCount > 0 ? `${sat.overallAverage}%` : "-",
        evaluatedCount: sat.evaluatedCount,
        status
      };
    });
  }, [rawBriefs]);

  // Full Year Summary Analytics (FY70)
  const fullYearAnalytics = useMemo(() => {
    const total = rawBriefs.length;
    const completed = rawBriefs.filter(b => b.status === "completed");
    let onTimeCount = 0;
    completed.forEach(b => {
      if (b.deadline && b.completed_at) {
        if (new Date(b.completed_at).getTime() <= new Date(b.deadline).getTime() + 86400000) onTimeCount++;
      } else onTimeCount++;
    });
    const onTimeRate = completed.length > 0 ? Math.round((onTimeCount / completed.length) * 1000) / 10 : 0;
    const sat = computeSatisfactionAnalytics(rawBriefs);

    let status = "ยังไม่มีข้อมูล";
    let statusClass = "bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400";

    if (total === 0) {
      status = "ยังไม่มีข้อมูล";
      statusClass = "bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400";
    } else if (completed.length === 0) {
      status = "รองานเสร็จสิ้น";
      statusClass = "bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400";
    } else if (sat.evaluatedCount === 0) {
      status = onTimeRate >= 80 ? "ตรงเวลา (รอแบบประเมิน)" : "ส่งมอบล่าช้า";
      statusClass = onTimeRate >= 80 
        ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-700/60"
        : "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-700/60";
    } else if (onTimeRate >= 80 && sat.overallAverage >= 85) {
      status = "ผ่านเกณฑ์ KRI";
      statusClass = "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700/60";
    } else {
      status = "เฝ้าระวัง";
      statusClass = "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-700/60";
    }

    return {
      total,
      completed: completed.length,
      onTimeRate: completed.length > 0 ? `${onTimeRate}%` : "-",
      satisfactionRate: sat.evaluatedCount > 0 ? `${sat.overallAverage}%` : "-",
      status,
      statusClass
    };
  }, [rawBriefs]);

  // Assistant & Synergy rate
  const assistantTasksCount = useMemo(() => {
    return filteredBriefs.filter(b => 
      b.assistant_designer || (Array.isArray(b.details?.assistants) && b.details.assistants.length > 0)
    ).length;
  }, [filteredBriefs]);

  const synergyRate = useMemo(() => {
    return filteredBriefs.length > 0 ? Math.round((assistantTasksCount / filteredBriefs.length) * 100) : 0;
  }, [filteredBriefs, assistantTasksCount]);

  // Dynamic System-Driven SWOT Analysis (ISO 9001:2015 Clause 4.1 & 4.2)
  const dynamicSwot = useMemo(() => {
    // 1. Strengths
    const strengths: string[] = [
      periodAnalytics.totalSaveCost > 0
        ? `ทีมสร้างมูลค่าประหยัดต้นทุน (Save Cost) สะสมจริงในระบบได้ ฿${periodAnalytics.totalSaveCost.toLocaleString()} บาท จาก ${periodAnalytics.totalBriefs} ภาระงาน`
        : "ทีมมีความพร้อมด้านทรัพยากรบุคคลและระบบ One-Stop Brief Portal ในการรองรับภาระงานสร้างสรรค์",
      periodAnalytics.evaluatedCount > 0
        ? `ผลการประเมินความพึงพอใจเฉลี่ยสูงถึง ${periodAnalytics.satisfactionRate}% (${periodAnalytics.evaluatedCount} งานที่ได้รับการประเมิน)`
        : "มีระบบประเมินความพึงพอใจมาตรฐาน 5 มิติ (ISO 9001 Clause 9.1.2) เชื่อมโยงตรงทุกการส่งมอบงาน",
      "มีโครงสร้างทีมงาน 13 ท่าน ครอบคลุม 4 ยูนิตหลัก (ออกแบบ, สื่อสารองค์กร, ผลิตสื่อสร้างสรรค์, และบริหาร) รองรับงานสร้างสรรค์ได้ครบวงจร",
      "ระบบ Audit Trail บันทึกกิจกรรมและความเคลื่อนไหวแบบเรียลไทม์ตามข้อกำหนด ISO 9001:2015 ข้อ 8.5.2 (Traceability)"
    ];

    // 2. Weaknesses
    const weaknesses: string[] = [];
    if (periodAnalytics.overdueCount > 0) {
      weaknesses.push(`ตรวจพบงานที่เกินกำหนดส่ง (Overdue) ในระบบจำนวน ${periodAnalytics.overdueCount} รายการ ต้องเร่งติดตามและปลดล็อกคอขวด`);
    } else {
      weaknesses.push("การบริหารจัดการ Buffer เวลาเพื่อรองรับภาระงานด่วนแทรก (Ad-hoc Urgent Requests) ในช่วงเวลาที่งานชุก");
    }
    if (periodAnalytics.pendingCount > 0) {
      weaknesses.push(`มีงานที่อยู่ในสถานะรอดำเนินการ (Pending) ${periodAnalytics.pendingCount} รายการ ที่ต้องประสานข้อมูลบรีฟเพิ่มเติมเพื่อเริ่มผลิต`);
    } else {
      weaknesses.push("การกำหนด Standardized Brief Checklist ล่วงหน้า เพื่อป้องกันการขอข้อมูลเพิ่มเติมซ้ำซ้อนระหว่างกระบวนการผลิต");
    }
    if (synergyRate === 0) {
      weaknesses.push("ยังไม่มีการใช้ระบบผู้ช่วย (Assistant Designer) ในภาระงานปัจจุบัน แนะนำให้กระจายงานในชิ้นงานที่มีความซับซ้อนสูง");
    } else {
      weaknesses.push("การพัฒนาแนวทางการประเมินความสมดุลของภาระงานรายบุคคลให้ครอบคลุมทุกยูนิตอย่างต่อเนื่อง");
    }

    // 3. Opportunities
    const opportunities: string[] = [
      "การต่อยอดบริการสู่งานเชิงพาณิชย์และโครงการ PM (Project Management) สร้างรายได้เสริมและพัฒนาทักษะเชิงลึก",
      "การประยุกต์ใช้ Generative AI (Sora, Runway, Firefly) เพื่อลดระยะเวลา Pre-production และเพิ่มขีดความสามารถการแข่งขัน",
      "การเชื่อมโยงระบบขอรับบริการ One-Stop Brief Portal เข้ากับเครือข่ายอุทยานวิทยาศาสตร์ภูมิภาค (RSP) ทั่วประเทศ"
    ];

    // 4. Threats
    const threats: string[] = [
      "ความเสี่ยงจากปริมาณคำขอบรีฟงานด่วนแทรก (Ad-hoc Urgent Requests) ที่อาจกระทบต่อแผนงานหลักและภาระงานของทีม",
      "การเปลี่ยนแปลงข้อกำหนดหรือ Scope ระหว่างการผลิต ซึ่งอาจส่งผลให้รอบการแก้ไขงาน (Revision Loop) ยืดเยื้อ",
      "การเปลี่ยนแปลงกฎเกณฑ์และอัลกอริทึมของแพลตฟอร์ม Social Media และความคาดหวังด้านมาตรฐานสื่อที่สูงขึ้นของแหล่งทุน"
    ];

    return { strengths, weaknesses, opportunities, threats };
  }, [periodAnalytics, synergyRate]);

  // Dynamic Risk & Opportunities Register (Synthesized 100% from live system data)
  const dynamicRiskOpportunities = useMemo<RiskOpportunityItem[]>(() => {
    const list: RiskOpportunityItem[] = [];

    // 1. Brief Intake & Quality
    const hasPendingStall = periodAnalytics.pendingCount > 0;
    list.push({
      id: "ro-intake-01",
      context: "SWOT: กระบวนการรับคำขอ",
      subContext: hasPendingStall ? "จุดอ่อน (Weakness)" : "จุดแข็ง (Strength)",
      team: "CC",
      type: hasPendingStall ? "R" : "O",
      issue: hasPendingStall
        ? `พบงานรอดำเนินการ (Pending) สะสมในระบบ ${periodAnalytics.pendingCount} รายการ ที่ต้องประสานรายละเอียดเพิ่มเติม`
        : "กระบวนการรับคำขอบรีฟผ่าน One-Stop Portal มีความชัดเจนและพร้อมส่งต่อเข้าสู่กระบวนการผลิตทันที",
      rootCause: hasPendingStall
        ? "รายละเอียดข้อมูลบรีฟหรือเอกสารแนบจากผู้ขอรับบริการยังไม่ครบถ้วนสมบูรณ์"
        : "การกำหนดฟิลด์บังคับและ Checklist ข้อมูลบรีฟในระบบอย่างเป็นระเบียบ",
      strategyType: hasPendingStall ? "ลดความเสี่ยง" : "โอกาสในการพัฒนา",
      strategyDetail: hasPendingStall
        ? "ให้หัวหน้าทีมและผู้ช่วยติดตามข้อมูลที่ขาดหายกับผู้ขอเพื่อปรับสถานะเป็น In Progress ภายใน 24 ชม."
        : "พัฒนาเทมเพลตคำขอบรีฟเฉพาะด้านเพื่อลดเวลาการกรอกข้อมูลและยกระดับความเร็ว"
    });

    // 2. Turnaround & On-Time Delivery
    const hasOverdue = periodAnalytics.overdueCount > 0;
    list.push({
      id: "ro-delivery-02",
      context: "SWOT: การส่งมอบงาน",
      subContext: hasOverdue ? "จุดอ่อน (Weakness)" : "จุดแข็ง (Strength)",
      team: "CC",
      type: hasOverdue ? "R" : "O",
      issue: hasOverdue
        ? `ตรวจพบงานที่เกินกำหนดส่ง (Overdue) ในระบบจำนวน ${periodAnalytics.overdueCount} รายการ กระทบต่อความเชื่อมั่น`
        : "ไม่พบงานเกินกำหนดส่งในระบบ (0 Overdue) ดำเนินการส่งมอบได้ตรงตามกำหนดเวลา 100%",
      rootCause: hasOverdue
        ? "ภาระงานกระจุกตัวหรือมีคำขอบรีฟงานด่วนแทรกโดยไม่ได้ปรับแผนกรอบเวลา"
        : "ทีมมีการจัดสรรเวลาผลิตและติดตามกำหนดส่งผ่านระบบอย่างต่อเนื่อง",
      strategyType: hasOverdue ? "ลดความเสี่ยง" : "โอกาสในการพัฒนา",
      strategyDetail: hasOverdue
        ? "ใช้ระบบผู้ช่วย (Assistant Designer) ช่วยผลิตและเจรจาขยายกรอบเวลาส่งมอบล่วงหน้า"
        : "บันทึกสถิติ Turnaround Days เพื่อกำหนดมาตรฐานระยะเวลาการผลิตที่แม่นยำยิ่งขึ้น"
    });

    // 3. Quality & CSAT
    const hasEvaluated = periodAnalytics.evaluatedCount > 0;
    list.push({
      id: "ro-quality-03",
      context: "ความต้องการและความคาดหวังของผู้มีส่วนได้ส่วนเสีย",
      subContext: "การประกันคุณภาพ (Quality Assurance)",
      team: "QS",
      type: "O",
      issue: hasEvaluated
        ? `ผลคะแนนความพึงพอใจเฉลี่ย ${periodAnalytics.satisfactionRate}% จากผู้ประเมิน ${periodAnalytics.evaluatedCount} ราย บรรลุตามเกณฑ์เป้าหมาย`
        : "อยู่ระหว่างรอบการผลิตและส่งมอบงาน ระบบพร้อมส่งแบบประเมินความพึงพอใจ 5 มิติทันทีเมื่อปิดงาน",
      rootCause: hasEvaluated
        ? "ชิ้นงานผลิตได้ตรงตามอัตลักษณ์ CI และตอบโจทย์วัตถุประสงค์ของผู้รับบริการ"
        : "การจัดเตรียมระบบประเมินความพึงพอใจดิจิทัลเชื่อมตรงกับทุกงาน",
      strategyType: "โอกาสในการพัฒนา",
      strategyDetail: "ส่งเสริมให้ผู้ขอบรีฟทำแบบประเมินทุกครั้งหลังส่งมอบงานเพื่อสะสมหลักฐานตาม ISO 9001:2015 ข้อ 9.1.2"
    });

    // 4. Financial Value & Save Cost
    const hasSaveCost = periodAnalytics.totalSaveCost > 0;
    list.push({
      id: "ro-financial-04",
      context: "ความต้องการและความคาดหวังของผู้มีส่วนได้ส่วนเสีย",
      subContext: "ผู้บริหารองค์กร",
      team: "CC",
      type: "O",
      issue: hasSaveCost
        ? `ทีมสร้างมูลค่า Save Cost ให้แก่องค์กรสะสม ฿${periodAnalytics.totalSaveCost.toLocaleString()} บาท จาก ${periodAnalytics.totalBriefs} ภาระงาน`
        : "เตรียมความพร้อมในการบันทึกมูลค่า Save Cost ตามบัญชีราคามาตรฐานสำหรับภาระงานใหม่",
      rootCause: "การผลิตสื่อสร้างสรรค์และงานออกแบบภายในอุทยานฯ แทนการจัดจ้างหน่วยงานภายนอก",
      strategyType: "โอกาสในการพัฒนา",
      strategyDetail: "บันทึกและตรวจสอบมูลค่า Save Cost ตามบัญชีราคามาตรฐานทุกชิ้นงานเพื่อรายงานผลสัมฤทธิ์ต่อผู้บริหาร"
    });

    // 5. Team Workload Balancing & Synergy
    const hasSynergy = synergyRate > 0;
    list.push({
      id: "ro-synergy-05",
      context: "SWOT: การบริหารทรัพยากรบุคคล",
      subContext: hasSynergy ? "จุดแข็ง (Strength)" : "จุดอ่อน (Weakness)",
      team: "CC",
      type: hasSynergy ? "O" : "R",
      issue: hasSynergy
        ? `มีการกระจายภาระงานผ่านระบบผู้ช่วย คิดเป็น ${synergyRate}% ช่วยป้องกันคอขวดและลดความเสี่ยงการส่งมอบล่าช้า`
        : "ปัจจุบันภาระงานยังรับผิดชอบโดยผู้รับผิดชอบหลักเพียงคนเดียว ยังไม่มีการแบ่งปันงานช่วย",
      rootCause: hasSynergy
        ? "การประสานงานข้ามสายงานและการวางแผนร่วมกันของทีม"
        : "ภาระงานในรอบเวลายังอยู่ในระดับที่ผู้รับผิดชอบหลักบริหารจัดการได้",
      strategyType: hasSynergy ? "โอกาสในการพัฒนา" : "ลดความเสี่ยง",
      strategyDetail: "ส่งเสริมให้ระบุผู้ช่วยในชิ้นงานที่มีความซับซ้อนหรือมูลค่า Save Cost สูงเกิน ฿3,500 เสมอ"
    });

    // 6. Audit Trail & Traceability
    list.push({
      id: "ro-audit-06",
      context: "SWOT: ระบบเทคโนโลยีสารสนเทศ",
      subContext: "จุดแข็ง (Strength)",
      team: "QS",
      type: "O",
      issue: "ระบบบันทึก Audit Trail ติดตามประวัติการเปลี่ยนแปลงสถานะ ผู้รับผิดชอบ และกำหนดส่งได้ 100%",
      rootCause: "การเปลี่ยนผ่านสู่ Digital Workflow และการจัดเก็บบันทึกบนระบบคลาวด์ตาม ISO 9001:2015 ข้อ 8.5.2",
      strategyType: "โอกาสในการพัฒนา",
      strategyDetail: "ใช้ข้อมูล Audit Log ในการวิเคราะห์พฤติกรรมการทำงานและปรับปรุงประสิทธิภาพการให้บริการ"
    });

    // 7. External Demands & Reputation Risk
    list.push({
      id: "ro-external-07",
      context: "SWOT: ปัจจัยภายนอก",
      subContext: "อุปสรรค (Threat)",
      team: "CC",
      type: "R",
      issue: "ความเสี่ยงจากคำขอปรับเปลี่ยนเนื้องานกะทันหัน หรือข้อคิดเห็นบนสื่อโซเชียลมีเดียที่ต้องชี้แจงเร่งด่วน",
      rootCause: "การเปลี่ยนแปลงอย่างรวดเร็วของกระแสสังคมและอัลกอริทึมของแพลตฟอร์มเผยแพร่",
      strategyType: "ลดความเสี่ยง",
      strategyDetail: "บังคับใช้กรอบระยะเวลาทำงานตามคู่มือ WI และเตรียมชุดข้อความสื่อสารชี้แจงที่เป็นทางการ (Crisis Protocol)"
    });

    // 8. Knowledge Management & GenAI Integration
    list.push({
      id: "ro-km-08",
      context: "ความต้องการและความคาดหวังของผู้มีส่วนได้ส่วนเสีย",
      subContext: "พนักงานและบุคลากร",
      team: "CC",
      type: "O",
      issue: "การพัฒนาทักษะของทีมงาน 13 ท่านในการประยุกต์ใช้ Generative AI ในงานออกแบบ วิดีโอ และประชาสัมพันธ์",
      rootCause: "เทคโนโลยี AI ด้านงานสร้างสรรค์มีการก้าวกระโดดอย่างต่อเนื่อง",
      strategyType: "โอกาสในการพัฒนา",
      strategyDetail: "รวบรวมข่าวสารเทรนด์ AI ประจำเดือนและจัดกิจกรรมถ่ายทอดความรู้ภายในทีม (Knowledge Sharing)"
    });

    return list;
  }, [periodAnalytics, synergyRate]);

  // Filtered Risk & Opportunities (Dynamically synthesized from system data)
  const filteredRiskOpportunities = useMemo(() => {
    return dynamicRiskOpportunities.filter(item => {
      // Type / Context filter
      if (filterType === "O" && item.type !== "O") return false;
      if (filterType === "R" && item.type !== "R") return false;
      if (filterType === "SWOT" && !item.context.includes("SWOT")) return false;
      if (filterType === "STAKEHOLDER" && !item.context.includes("ผู้มีส่วนได้ส่วนเสีย")) return false;

      // Search filter
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        return (
          item.issue.toLowerCase().includes(q) ||
          item.rootCause.toLowerCase().includes(q) ||
          item.strategyDetail.toLowerCase().includes(q) ||
          item.subContext.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [dynamicRiskOpportunities, filterType, searchTerm]);

  // Dynamic Risk & Opportunities Statistics
  const riskOppStats = useMemo(() => {
    const total = dynamicRiskOpportunities.length;
    const oppCount = dynamicRiskOpportunities.filter(i => i.type === "O").length;
    const riskCount = dynamicRiskOpportunities.filter(i => i.type === "R").length;
    const swotCount = dynamicRiskOpportunities.filter(i => i.context.includes("SWOT")).length;
    const stakeholderCount = total - swotCount;
    const oppRate = total > 0 ? ((oppCount / total) * 100).toFixed(1) : "0.0";
    const riskRate = total > 0 ? ((riskCount / total) * 100).toFixed(1) : "0.0";

    return {
      total,
      oppCount,
      riskCount,
      swotCount,
      stakeholderCount,
      oppRate,
      riskRate,
    };
  }, [dynamicRiskOpportunities]);

  // Dynamic Tab 1 Risk Assessment (ISO 9001:2015 Clause 6.1) - 100% synthesized from system data
  const dynamicTab1Risks = useMemo(() => {
    const unassignedCount = filteredBriefs.filter(b => !b.assignee_id).length;
    const hasUnassigned = unassignedCount > 0;
    const hasOverdue = periodAnalytics.overdueCount > 0;
    const hasEvaluated = periodAnalytics.evaluatedCount > 0;
    const hasCompleted = periodAnalytics.completed > 0;
    const totalBriefsCount = periodAnalytics.totalBriefs;

    // Reputation / Quality Dimension
    const reputation = {
      title: "ด้านคุณภาพงาน อัตลักษณ์องค์กร (CI) และความพึงพอใจของผู้รับบริการ (Quality & Reputation Risk)",
      issue: hasEvaluated
        ? `รักษาและยกระดับมาตรฐานคุณภาพชิ้นงานและความถูกต้องตามอัตลักษณ์องค์กร เพื่อรักษาผลประเมินความพึงพอใจระดับ ${periodAnalytics.satisfactionRate}%`
        : `การรักษามาตรฐานคุณภาพงานสร้างสรรค์และความถูกต้องตามอัตลักษณ์องค์กร (CI) สำหรับ ${totalBriefsCount} ภาระงานในระบบ (อยู่ระหว่างกระบวนการผลิตและรอประเมินผลปิดงาน)`,
      internalFactors: [
        hasEvaluated
          ? `ผลการประเมินมิติด้านคุณภาพเฉลี่ย ${periodAnalytics.dimensions?.quality?.toFixed(1) || "-"} / 5.0 และความถูกต้องตรงตามบรีฟ ${periodAnalytics.dimensions?.accuracy?.toFixed(1) || "-"} / 5.0`
          : "ทีมงาน 13 ท่านใน 4 ยูนิตควบคุมคุณภาพด้วยกระบวนการตรวจทาน Concept และ Artwork อย่างเคร่งครัดตามข้อกำหนด WI-CC-001 ขั้นตอนที่ 3",
        periodAnalytics.totalSaveCost > 0
          ? `ทีมสร้างมูลค่าประหยัดงบประมาณ (Save Cost) สะสมจริงในระบบ ฿${periodAnalytics.totalSaveCost.toLocaleString()} บาท ต้องรักษาคุณภาพเทียบเท่าหรือดีกว่าภายนอก`
          : "การควบคุมต้นทุนและระยะเวลาการผลิตให้เกิดความคุ้มค่าสูงสุดต่อทรัพยากรของอุทยานฯ",
        "การจัดทำระบบ Audit Trail และบันทึกประวัติการเปลี่ยนแปลงตาม ISO 9001:2015 ข้อ 8.5.2 ป้องกันความคลาดเคลื่อนของเวอร์ชันไฟล์งาน"
      ],
      externalFactors: [
        "ความคาดหวังที่สูงขึ้นของผู้ขอรับบริการและแหล่งทุนต่อความทันสมัย รูปแบบสื่อ และคอนเทนต์ดิจิทัล",
        "การปรับเปลี่ยนอย่างรวดเร็วของแนวโน้มงานออกแบบ และอัลกอริทึมของแพลตฟอร์มเผยแพร่สื่อสาธารณะ"
      ],
      impacts: [
        "1. หากผลงานหลุดมาตรฐานอัตลักษณ์องค์กร (CI) หรือบรีฟผิดพลาด จะกระทบต่อภาพลักษณ์ความน่าเชื่อถือของอุทยานฯ และคะแนนความพึงพอใจ",
        "2. อาจส่งผลให้เกิดวงรอบการแก้ไขงานซ้ำซ้อน (Revision Loop) ยืดเยื้อ ทำให้ระยะเวลาส่งมอบคลาดเคลื่อนจากแผนงานหลัก"
      ],
      kriName: "KRI 1: ร้อยละของการประเมินความพึงพอใจของผู้รับบริการ (Satisfaction Rate)",
      kriActualText: hasEvaluated ? `ผลจริงในรอบ ${periodAnalytics.satisfactionRate}% (${periodAnalytics.evaluatedCount} งาน)` : "รอผลประเมินจริงหลังปิดงาน",
      kriAppetite: "ร้อยละของการประเมินความพึงพอใจ มากกว่าร้อยละ 85.0 - 100%",
      kriTolerance: "ร้อยละของการประเมินความพึงพอใจ มากกว่าร้อยละ 70.1 - 85.0%",
      liveFeedbackText: hasEvaluated
        ? `ความถูกต้อง ${periodAnalytics.dimensions?.accuracy ? periodAnalytics.dimensions.accuracy.toFixed(1) : "0.0"}/5 • ตรงเวลา ${periodAnalytics.dimensions?.timeliness ? periodAnalytics.dimensions.timeliness.toFixed(1) : "0.0"}/5 • คุณภาพ ${periodAnalytics.dimensions?.quality ? periodAnalytics.dimensions.quality.toFixed(1) : "0.0"}/5`
        : `ปัจจุบันมี ${totalBriefsCount} ภาระงานในระบบ อยู่ระหว่างกระบวนการผลิต ยังไม่มีงานที่ปิดส่งมอบและได้รับการประเมินความพึงพอใจ`,
      residualL: 1,
      residualI: 2,
      residualScore: 2,
      residualText: "1 (ต่ำมาก) - มีระบบ Pre-flight Review และ CI Audit รองรับ 100%",
      residualImpactText: hasEvaluated
        ? `ร้อยละของการประเมินความพึงพอใจ: ผลจริงในรอบ ${periodAnalytics.satisfactionRate}% (เกณฑ์ Appetite ≥ 85%)`
        : "ร้อยละของการประเมินความพึงพอใจ: รอข้อมูลประเมินจริงหลังปิดส่งมอบงาน (เกณฑ์ Appetite ≥ 85%)",
      residualLabel: "Residual Risk: 1 x 2 = 2 (ต่ำมาก)",
      targetLabel: "Target Appetite: 1 x 2 = 2 (ต่ำมาก)",
      controlMeasures: [
        {
          measure: "1. บังคับใช้กระบวนการตรวจทาน Concept และ Artwork (WI-CC-001 ขั้นตอนที่ 3) ก่อนส่งมอบขั้นสุดท้าย",
          owner: "ทีม CC (Creative & Content)"
        },
        {
          measure: "2. ส่งแบบประเมินความพึงพอใจอัตโนมัติ 5 มิติ (ISO 9001 Clause 9.1.2) ทันทีที่ส่งมอบงาน และนำข้อคิดเห็นมาปรับปรุง",
          owner: "ทีม CC (Quality / QS)"
        },
        {
          measure: "3. รวบรวมคลังเทรนด์งานสร้างสรรค์ประจำเดือน (Monthly Archive) และจัด Knowledge Sharing พัฒนาทักษะทีมงาน 13 ท่าน",
          owner: "ทีม CC ทุกยูนิต"
        }
      ],
      riskOwners: [
        { role: "ผู้กำกับคุณภาพงานและอัตลักษณ์ (Art Director / Lead Reviewer)", name: "ผู้ดูแลมาตรฐานงานออกแบบและ CI" },
        { role: "ผู้บริหารระบบและประสานงาน (System Coordinator)", name: "ผู้ดูแลกระบวนการและ Work Instruction" },
        { role: "บุคลากรผู้ปฏิบัติงานสร้างสรรค์ (Assigned Creative/PR)", name: "ผู้รับผิดชอบการผลิตชิ้นงานประจำบรีฟ" }
      ]
    };

    // Operational Dimension
    const operational = {
      title: "ด้านการปฏิบัติการ การจัดสรรทรัพยากร และระยะเวลาการส่งมอบ (Operational & Delivery Standards)",
      issue: hasOverdue
        ? `ตรวจพบงานเกินกำหนดส่ง (Overdue) ในระบบจำนวน ${periodAnalytics.overdueCount} รายการ ต้องเร่งรัดและปลดล็อกคอขวดกระบวนการส่งมอบ`
        : hasUnassigned
        ? `การบริหารจัดการคิวงานในระบบและจัดสรรงานที่ยังว่างอยู่ (${unassignedCount} รายการ) สู่บุคลากร 12 ท่านเพื่อเริ่มกระบวนการผลิต`
        : `การบริหารจัดการและควบคุมกระบวนการผลิตภาระงาน ${totalBriefsCount} รายการ ให้ส่งมอบตรงเวลาตามมาตรฐาน 100%`,
      internalFactors: [
        hasOverdue
          ? `มีงานเกินกำหนดส่ง ${periodAnalytics.overdueCount} งาน จากคอขวดในกระบวนการผลิตหรือขั้นตอนการรอตรวจแก้งาน`
          : "สถานะงานปัจจุบันในระบบไม่มีงานเกินกำหนดส่ง (0 Overdue) รักษามาตรฐานระยะเวลาส่งมอบได้ 100%",
        hasUnassigned
          ? `มีงานในระบบ ${unassignedCount} รายการที่อยู่ระหว่างรอจัดสรรผู้รับผิดชอบหลัก โดยมีบุคลากรส่วนใหญ่พร้อมรับภาระงาน`
          : "บุคลากรผู้รับผิดชอบหลักและผู้ช่วยได้รับการจัดสรรครบถ้วนตามภาระงานที่เปิดอยู่",
        synergyRate > 0
          ? `มีการกระจายภาระงานด้วยระบบผู้ช่วย (Assistant Designer) คิดเป็น ${synergyRate}% ช่วยป้องกันคอขวด`
          : "ปัจจุบันยังไม่มีการกระจายงานด้วยระบบผู้ช่วย แนะนำให้ระบุผู้ช่วยในชิ้นงานมูลค่าสูงหรือซับซ้อน"
      ],
      externalFactors: [
        "ปริมาณและรูปแบบบรีฟที่ส่งเข้ามา โดยเฉพาะคำของานด่วนแทรก (Ad-hoc Urgent Requests) ที่มีเวลากระชั้นชิด",
        "ความครบถ้วนสมบูรณ์ของข้อมูลบรีฟ ไฟล์แนบ และการอนุมัติข้อความจากผู้ขอรับบริการก่อนเริ่มผลิต"
      ],
      impacts: [
        "1. หากส่งมอบงานล่าช้ากว่ากำหนด อาจส่งผลกระทบต่อกำหนดการเผยแพร่หรือการจัดกิจกรรมสำคัญของผู้รับบริการ",
        "2. การจัดสรรงานไม่สมดุลอาจทำให้เกิดภาวะโหลดงานกระจุกตัวที่บางบุคคลในขณะที่สมาชิกอื่นมีภาระงานต่ำ"
      ],
      kriName: "KRI 2: ร้อยละความสำเร็จของการบรรลุเป้าหมายและส่งมอบตรงต่อเวลา (On-Time Delivery)",
      kriActualText: hasCompleted
        ? `ผลจริงในรอบ ${periodAnalytics.onTimeRate}% (${periodAnalytics.onTimeCount}/${periodAnalytics.completed} งาน)`
        : "รอข้อมูลส่งมอบงานจริง (ปัจจุบัน 0 Overdue)",
      kriAppetite: "ร้อยละความสำเร็จของการบรรลุเป้าหมายของโครงการ มากกว่าร้อยละ 80.1 - 100%",
      kriTolerance: "ร้อยละความสำเร็จของการบรรลุเป้าหมายของโครงการ มากกว่าร้อยละ 70.1 - 80.0%",
      liveFeedbackText: hasCompleted
        ? `ส่งมอบตรงเวลา ${periodAnalytics.onTimeCount} จาก ${periodAnalytics.completed} งาน (อัตราสำเร็จ ${periodAnalytics.completionRate}%)`
        : `ปัจจุบันมี ${totalBriefsCount} ภาระงานในระบบ (กำลังทำ ${periodAnalytics.inProgress} งาน, รอเริ่ม/คัดกรอง ${periodAnalytics.pendingCount} งาน) โดยไม่มีงานค้างส่ง (0 Overdue)`,
      residualL: hasOverdue ? 3 : hasUnassigned ? 2 : 1,
      residualI: 2,
      residualScore: (hasOverdue ? 3 : hasUnassigned ? 2 : 1) * 2,
      residualText: hasOverdue
        ? "3 (ปานกลาง) - พบงานเกินกำหนดส่งในระบบ ต้องเร่งประสานส่งมอบ"
        : hasUnassigned
        ? `2 (ต่ำ) - มีงานรอจัดสรรผู้รับผิดชอบ ${unassignedCount} รายการ แต่ยังไม่เกินกำหนดส่ง`
        : "1 (ต่ำมาก) - ไม่มีงานเกินกำหนดส่ง และจัดสรรผู้รับผิดชอบงานเรียบร้อย",
      residualImpactText: hasCompleted
        ? `ร้อยละความสำเร็จของการบรรลุเป้าหมายขององค์กร: ส่งมอบตรงเวลาจริง ${periodAnalytics.onTimeRate}% (${periodAnalytics.completed} งาน)`
        : `ร้อยละความสำเร็จของการบรรลุเป้าหมายขององค์กร: อยู่ระหว่างรอบการผลิต (0 Overdue / เกณฑ์ Appetite ≥ 80%)`,
      residualLabel: hasOverdue
        ? "Residual Risk: 3 x 2 = 6 (ปานกลาง)"
        : hasUnassigned
        ? "Residual Risk: 2 x 2 = 4 (ต่ำ)"
        : "Residual Risk: 1 x 2 = 2 (ต่ำมาก)",
      targetLabel: "Target Appetite: 1 x 2 = 2 (ต่ำมาก)",
      controlMeasures: [
        {
          measure: hasUnassigned
            ? `1. เร่งคัดกรองและมอบหมายผู้รับผิดชอบหลักและผู้ช่วยให้กับงานที่ยังว่างอยู่ (${filteredBriefs.filter(b => !b.assignee_id).map(b => b.brief_id || b.id).join(", ")})`
            : "1. จัดสรรภาระงานอย่างสมดุลตาม Matrix ความพร้อมของ 13 บุคลากรใน 4 ยูนิต",
          owner: "ผู้บริหารและหัวหน้าทีม CC"
        },
        {
          measure: "2. ติดตามสถานะงานและระบบแจ้งเตือนกำหนดส่งอัตโนมัติผ่าน CC System Real-time (WI-CC-001)",
          owner: "ทีม CC ทุกยูนิต"
        },
        {
          measure: "3. เปิดใช้งานระบบผู้ช่วย (Assistant Designer) เพื่อช่วยแบ่งเบางานในชิ้นงานที่ต้องใช้ทักษะเฉพาะทางหรือมีมูลค่า Save Cost สูง",
          owner: "ทีม CC"
        }
      ],
      riskOwners: [
        { role: "หัวหน้าทีมและผู้บริหารงานสื่อสาร (Lead / Management)", name: "ผู้กำกับดูแลภาพรวมภาระงานและกำหนดส่งมอบ" },
        { role: "ผู้รับผิดชอบหลักประจำชิ้นงาน (Primary Assignee)", name: "ผู้ผลิตและส่งมอบงานตามกำหนด" },
        { role: "ผู้ช่วยปฏิบัติงานสร้างสรรค์ (Assistant Designer)", name: "ผู้สนับสนุนงานและแบ่งเบาคอขวด" }
      ]
    };

    return { reputation, operational };
  }, [filteredBriefs, periodAnalytics, synergyRate]);

  // Dynamic Strategic TOWS Matrix (ISO 9001:2015 Clause 6.1) - 100% synthesized from system data
  const dynamicTows = useMemo(() => {
    const unassignedCount = filteredBriefs.filter(b => !b.assignee_id).length;
    const hasSaveCost = periodAnalytics.totalSaveCost > 0;
    const saveCostStr = periodAnalytics.totalSaveCost.toLocaleString();

    return {
      so: [
        {
          code: "SO-1",
          title: "ขยายศักยภาพการผลิตสื่อและ Save Cost แก่องค์กร",
          detail: hasSaveCost
            ? `ยกระดับการสร้างมูลค่าประหยัดงบประมาณสะสม ฿${saveCostStr} บาท จาก ${periodAnalytics.totalBriefs} ภาระงาน โดยใช้ศักยภาพของ 13 บุคลากรใน 4 ยูนิต ผลิตสื่อคุณภาพสูงเทียบเท่ามืออาชีพ`
            : "ดึงศักยภาพความพร้อมของ 13 บุคลากรใน 4 ยูนิต ผลิตสื่อสร้างสรรค์และ Save Cost ให้องค์กรอย่างคุ้มค่าสูงสุด",
          links: "S1, S3 + O1, O2"
        },
        {
          code: "SO-2",
          title: "ต่อยอดสู่ Flagship Projects และงานบริการเชิงพาณิชย์",
          detail: "ต่อยอดระบบ One-Stop Brief Portal และกระบวนการมาตรฐาน ISO สู่การรองรับโครงการยุทธศาสตร์ของมหาวิทยาลัยและงานบริการเชิงพาณิชย์ (PM Projects)",
          links: "S1, S4 + O2, O3"
        }
      ],
      wo: [
        {
          code: "WO-1",
          title: "เร่งจัดสรรงานและคัดกรองบรีฟผ่าน Smart Templates",
          detail: unassignedCount > 0
            ? `เร่งจัดสรรและมอบหมายงานที่ยังว่างอยู่ (${unassignedCount} รายการ) สู่ผู้รับผิดชอบหลัก เพื่อเริ่มกระบวนการผลิตทันทีและลดเวลารอคอย`
            : "พัฒนาคลังเทมเพลตและ Creative Asset Bank มาตรฐาน เพื่อลดระยะเวลาผลิตงานด่วนลง 50% แก้ปัญหาเวลาทำงานไม่เพียงพอ",
          links: "W1, W2 + O1, O3"
        },
        {
          code: "WO-2",
          title: "ผลักดันระบบผู้ช่วย (Assistant) และ Cross-Skill Training",
          detail: synergyRate === 0
            ? "ผลักดันการใช้ระบบผู้ช่วย (Assistant Designer) ในภาระงานสร้างสรรค์ เพื่อเกลี่ยงานและเสริมสร้างทักษะข้ามสายงาน (Cross-functional Skills)"
            : `ยกระดับการทำงานร่วมกันผ่านระบบผู้ช่วยที่กำลังดำเนินการ (${synergyRate}%) สู่การเป็นมาตรฐานถาวรเพื่อลดการพึ่งพาตัวบุคคลเดี่ยว`,
          links: "W3, W4 + O1"
        }
      ],
      st: [
        {
          code: "ST-1",
          title: "ใช้ระบบ CI Review และ WI ควบคุมมาตรฐานสื่อ",
          detail: "ใช้กระบวนการตรวจทาน Concept & Artwork และคู่มือ CI Guidelines เป็นด่านหน้าป้องกันข้อผิดพลาดที่อาจกระทบต่อภาพลักษณ์องค์กรและความน่าเชื่อถือ",
          links: "S2, S4 + T1, T2"
        },
        {
          code: "ST-2",
          title: "บริหารความพร้อม 13 บุคลากรรับมืองานด่วนแทรก",
          detail: "บริหารจัดการตารางเวลาและความพร้อมของบุคลากร 13 ท่านอย่างเป็นระบบ เพื่อรองรับงานด่วนฉุกเฉิน (Ad-hoc) โดยไม่กระทบต่อแผนงานหลักและกรอบเวลาส่งมอบ",
          links: "S3, S4 + T1, T3"
        }
      ],
      wt: [
        {
          code: "WT-1",
          title: "ส่งมอบงานตรงตามกำหนดเวลามาตรฐานผ่านระเบียบ WI อย่างเคร่งครัด",
          detail: "บังคับใช้ขั้นตอนบรีฟและข้อตกลงระยะเวลาส่งมอบผ่านระบบ WI-CC-001 ถึง 005 มีระยะเวลาส่งคำขอล่วงหน้า คัดกรองงานด่วนฉุกเฉิน และป้องกันงานคั่งค้าง",
          links: "W1, W2 + T1"
        },
        {
          code: "WT-2",
          title: "มอนิเตอร์ Lead Time และประเมินผล 5 มิติแบบปิดลูป",
          detail: "ติดตามสถานะงานและแจ้งเตือนผ่าน CC System แบบเรียลไทม์ พร้อมเชื่อมโยงผลประเมินความพึงพอใจ 5 มิติเพื่อแก้ไขจุดบกพร่องของกระบวนการอย่างทันที",
          links: "W1, W3 + T2, T4"
        }
      ]
    };
  }, [filteredBriefs, periodAnalytics, synergyRate]);

  // ISO Clauses Statistics
  const isoStats = useMemo(() => {
    const total = ISO_CLAUSES_MAPPING_DATA.length;
    const inFieldItems = ISO_CLAUSES_MAPPING_DATA.filter(i => i.inField);
    const notInFieldCount = total - inFieldItems.length;

    return {
      total,
      applicable: inFieldItems.length,
      notInFieldCount,
      coveragePercent: "100"
    };
  }, []);

  // Filtered ISO Clauses
  const filteredIsoClauses = useMemo(() => {
    return ISO_CLAUSES_MAPPING_DATA.filter(item => {
      // Status filter
      if (evidenceFilter === "applicable" && !item.inField) return false;
      if (evidenceFilter === "not_in_field" && item.inField) return false;

      // Chapter filter
      if (evidenceChapterFilter !== "ALL" && !item.chapter.includes(evidenceChapterFilter)) return false;

      // Search filter
      if (evidenceSearch.trim()) {
        const q = evidenceSearch.toLowerCase();
        return (
          item.clauseNumber.toLowerCase().includes(q) ||
          item.titleTh.toLowerCase().includes(q) ||
          item.titleEn.toLowerCase().includes(q) ||
          item.requirementSummary.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          (item.notes && item.notes.toLowerCase().includes(q)) ||
          item.evidences.some(e => e.label.toLowerCase().includes(q) || (e.docRef && e.docRef.toLowerCase().includes(q)))
        );
      }
      return true;
    });
  }, [evidenceFilter, evidenceChapterFilter, evidenceSearch]);

  // =========================================================================
  // EXCEL EXPORT FUNCTIONS (UTF-8 with BOM for Perfect Thai Support in MS Excel)
  // =========================================================================

  // Tab 1: Export Risk Analysis & Management Plan
  const handleExportTab1Excel = () => {
    const lines: string[] = [];
    lines.push(`\uFEFF"รายงานการวิเคราะห์ความเสี่ยงและแผนการจัดการความเสี่ยงทีม CC (ISO 9001:2015 ข้อกำหนด 6.1)"`);
    lines.push(`"เอกสารอ้างอิง","เทมเพลตมาตรฐานตาม ISO 9001:2015 ข้อกำหนด 6.1 (วิเคราะห์ผลสัมฤทธิ์จากข้อมูลระบบ CC System FY70)"`);
    lines.push(`"วันที่ส่งออกข้อมูล",${new Date().toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric" })}`);
    const periodText = filterStartDate && filterEndDate ? `${filterStartDate} ถึง ${filterEndDate}` : timeframe;
    lines.push(`"ช่วงเวลาที่ประเมิน","${periodText}"`);
    lines.push("");

    lines.push("=== ส่วนที่ 1: สรุปตัวชี้วัดความเสี่ยง KRI จากระบบจริง (Live System KRI Metrics) ===");
    lines.push('"ตัวชี้วัด KRI","เป้าหมาย","ผลการดำเนินงานจริง","สถานะการบรรลุเป้าหมาย"');
    const csatStatus = periodAnalytics.evaluatedCount === 0 ? "รอการประเมิน" : periodAnalytics.satisfactionRate >= 85 ? "ผ่านเกณฑ์มาตรฐาน" : "ต้องปรับปรุง";
    const onTimeStatus = periodAnalytics.completed === 0 ? "ยังไม่มีงานส่งมอบ" : periodAnalytics.onTimeRate >= 80 ? "ผ่านเกณฑ์มาตรฐาน" : "ต้องปรับปรุง";
    lines.push(`"KRI 1: อัตราความพึงพอใจการให้บริการ (CSAT)","≥ 85.0%","${periodAnalytics.evaluatedCount > 0 ? periodAnalytics.satisfactionRate + "%" : "ยังไม่มีข้อมูลประเมิน"}","${csatStatus}"`);
    lines.push(`"KRI 1.1: คุณภาพชิ้นงาน (Quality)","≥ 4.0 / 5.0","${periodAnalytics.dimensions?.quality ? periodAnalytics.dimensions.quality.toFixed(2) + " / 5.00" : "-"}","${periodAnalytics.dimensions?.quality ? (periodAnalytics.dimensions.quality >= 4.0 ? "ผ่านเกณฑ์" : "ต้องปรับปรุง") : "รอผล"}"`);
    lines.push(`"KRI 1.2: ความรวดเร็วและตรงต่อเวลา (Timeliness)","≥ 4.0 / 5.0","${periodAnalytics.dimensions?.timeliness ? periodAnalytics.dimensions.timeliness.toFixed(2) + " / 5.00" : "-"}","${periodAnalytics.dimensions?.timeliness ? (periodAnalytics.dimensions.timeliness >= 4.0 ? "ผ่านเกณฑ์" : "ต้องปรับปรุง") : "รอผล"}"`);
    lines.push(`"KRI 1.3: ความถูกต้องตรงตามบรีฟ (Accuracy)","≥ 4.0 / 5.0","${periodAnalytics.dimensions?.accuracy ? periodAnalytics.dimensions.accuracy.toFixed(2) + " / 5.00" : "-"}","${periodAnalytics.dimensions?.accuracy ? (periodAnalytics.dimensions.accuracy >= 4.0 ? "ผ่านเกณฑ์" : "ต้องปรับปรุง") : "รอผล"}"`);
    lines.push(`"KRI 1.4: ความใส่ใจและความรับผิดชอบ (Attentiveness & Ownership)","≥ 4.0 / 5.0","${periodAnalytics.dimensions?.attentiveness ? periodAnalytics.dimensions.attentiveness.toFixed(2) + " / 5.00" : "-"}","${periodAnalytics.dimensions?.attentiveness ? (periodAnalytics.dimensions.attentiveness >= 4.0 ? "ผ่านเกณฑ์" : "ต้องปรับปรุง") : "รอผล"}"`);
    lines.push(`"KRI 2: อัตราการส่งมอบงานตรงเวลา (On-Time Delivery)","≥ 80.0%","${periodAnalytics.completed > 0 ? periodAnalytics.onTimeRate + "%" : "ยังไม่มีงานส่งมอบ"}","${onTimeStatus}"`);
    lines.push(`"ภาระงานทั้งหมดในรอบเวลา","-","${periodAnalytics.total} งาน (สำเร็จ ${periodAnalytics.completed} งาน, กำลังทำ ${periodAnalytics.inProgress} งาน)","กำลังผลิตต่อเนื่อง"`);
    lines.push(`"ระดับความเสี่ยงรวม (Risk Level)","ยอมรับได้ (LxI ≤ 6)","${periodAnalytics.riskLevel} (คะแนน L: ${periodAnalytics.matrixL} x I: ${periodAnalytics.matrixI} = ${periodAnalytics.riskScore})","${periodAnalytics.matrixL > 0 ? "อยู่ในเกณฑ์ควบคุมได้" : "รอผลประเมินจริง"}"`);
    lines.push("");

    lines.push("=== ส่วนที่ 2: ตารางวิเคราะห์ความเสี่ยงและแผนการจัดการความเสี่ยง (2 ด้านหลัก) ===");
    lines.push('"มิติด้านความเสี่ยง","ประเด็นความเสี่ยง","ผลกระทบ (Consequence)","โอกาสเกิด (L)","ความรุนแรง (I)","คะแนนความเสี่ยง (LxI)","ระดับความเสี่ยง","มาตรการจัดการความเสี่ยง (Mitigation Plan)","ผู้รับผิดชอบ","KRI ตัวชี้วัดกำกับ"');
    const repMeasures = dynamicTab1Risks.reputation.controlMeasures.map(m => m.measure).join(" ");
    const opMeasures = dynamicTab1Risks.operational.controlMeasures.map(m => m.measure).join(" ");
    lines.push(`"${dynamicTab1Risks.reputation.title}","${dynamicTab1Risks.reputation.issue.replace(/"/g, '""')}","${dynamicTab1Risks.reputation.impacts.join(' ').replace(/"/g, '""')}",${dynamicTab1Risks.reputation.residualL},${dynamicTab1Risks.reputation.residualI},${dynamicTab1Risks.reputation.residualScore},"${dynamicTab1Risks.reputation.residualScore <= 2 ? "ต่ำมาก (Low)" : "ต่ำ (Low)"}","${repMeasures.replace(/"/g, '""')}","ทีม CC ทุกยูนิต / Lead Reviewer","${dynamicTab1Risks.reputation.kriName}"`);
    lines.push(`"${dynamicTab1Risks.operational.title}","${dynamicTab1Risks.operational.issue.replace(/"/g, '""')}","${dynamicTab1Risks.operational.impacts.join(' ').replace(/"/g, '""')}",${dynamicTab1Risks.operational.residualL},${dynamicTab1Risks.operational.residualI},${dynamicTab1Risks.operational.residualScore},"${dynamicTab1Risks.operational.residualScore <= 2 ? "ต่ำมาก (Low)" : dynamicTab1Risks.operational.residualScore <= 4 ? "ต่ำ (Low)" : "ปานกลาง (Medium)"}","${opMeasures.replace(/"/g, '""')}","หัวหน้าทีม CC / Assignee / Assistant","${dynamicTab1Risks.operational.kriName}"`);
    lines.push("");

    lines.push("=== ส่วนที่ 3: เมทริกซ์ประเมินความเสี่ยงคงเหลือ (Residual Risk Evaluation 5x5 Matrix) ===");
    lines.push('"มิติความเสี่ยง","ก่อนจัดการ (L x I = คะแนน)","ระดับความเสี่ยงก่อน","หลังดำเนินมาตรการควบคุม (L x I = คะแนน)","ระดับความเสี่ยงคงเหลือ","สถานะการควบคุม"');
    lines.push(`"${dynamicTab1Risks.reputation.title}","2 x 2 = 4","ต่ำ (Low)","${dynamicTab1Risks.reputation.residualL} x ${dynamicTab1Risks.reputation.residualI} = ${dynamicTab1Risks.reputation.residualScore}","${dynamicTab1Risks.reputation.residualScore <= 2 ? "ต่ำมาก (Low)" : "ต่ำ (Low)"}","ยอมรับได้และอยู่ในการควบคุม"`);
    lines.push(`"${dynamicTab1Risks.operational.title}","${dynamicTab1Risks.operational.residualL + 1} x 2 = ${(dynamicTab1Risks.operational.residualL + 1) * 2}","${(dynamicTab1Risks.operational.residualL + 1) * 2 >= 6 ? "ปานกลาง (Medium)" : "ต่ำ (Low)"}","${dynamicTab1Risks.operational.residualL} x ${dynamicTab1Risks.operational.residualI} = ${dynamicTab1Risks.operational.residualScore}","${dynamicTab1Risks.operational.residualScore <= 2 ? "ต่ำมาก (Low)" : dynamicTab1Risks.operational.residualScore <= 4 ? "ต่ำ (Low)" : "ปานกลาง (Medium)"}","ยอมรับได้และอยู่ในการควบคุม"`);
    lines.push("");

    lines.push("=== ส่วนที่ 4: การประเมินผลการตรวจสอบติดตามรายไตรมาส (Section 9.1 Monitoring & Evaluation) ===");
    lines.push('"ไตรมาส","จำนวนงานที่รับ","ส่งมอบตรงเวลา (%)","ความพึงพอใจ CSAT (%)","จำนวนงานที่ได้รับการประเมิน","สถานะ KRI"');
    quarterlyComparison.forEach(q => {
      lines.push(`"${q.label}","${q.totalBriefs} ชิ้นงาน","${q.onTimeRate}","${q.satisfactionRate}","${q.evaluatedCount} งาน","${q.status}"`);
    });

    const csvContent = lines.join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `ISO_Risk_Analysis_CC_${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Tab 2: Export SWOT & Stakeholders to Excel (.csv UTF-8 BOM)
  const handleExportTab2Excel = () => {
    const lines: string[] = [];
    lines.push(`\uFEFF"รายงานการวิเคราะห์ SWOT บริบททีมและผู้มีส่วนได้ส่วนเสีย CC (ISO 9001:2015 ข้อกำหนด 4.1 & 4.2)"`);
    lines.push(`"เอกสารอ้างอิง","เทมเพลตมาตรฐานตาม ISO 9001:2015 ข้อกำหนด 4.1 & 4.2 (วิเคราะห์ผลสัมฤทธิ์จากข้อมูลระบบ CC System FY70)"`);
    lines.push(`"วันที่ส่งออกข้อมูล",${new Date().toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric" })}`);
    lines.push("");

    lines.push("=== ส่วนที่ 1: การวิเคราะห์สภาวะแวดล้อม SWOT ทีม CC (วิเคราะห์ผลสัมฤทธิ์จากข้อมูลระบบ CC System FY70) ===");
    lines.push('"มิติ SWOT","ลำดับ","ประเด็นการวิเคราะห์"');
    dynamicSwot.strengths.forEach((s, idx) => {
      lines.push(`"จุดแข็ง (Strengths - S)",${idx + 1},"${s.replace(/"/g, '""')}"`);
    });
    dynamicSwot.weaknesses.forEach((w, idx) => {
      lines.push(`"จุดอ่อน (Weaknesses - W)",${idx + 1},"${w.replace(/"/g, '""')}"`);
    });
    dynamicSwot.opportunities.forEach((o, idx) => {
      lines.push(`"โอกาส (Opportunities - O)",${idx + 1},"${o.replace(/"/g, '""')}"`);
    });
    dynamicSwot.threats.forEach((t, idx) => {
      lines.push(`"อุปสรรค (Threats - T)",${idx + 1},"${t.replace(/"/g, '""')}"`);
    });
    lines.push("");

    lines.push("=== ส่วนที่ 2: ความต้องการและความคาดหวังของผู้มีส่วนได้ส่วนเสีย (Sheet 2: ผู้มีส่วนได้ส่วนเสีย) ===");
    lines.push('"รหัส","กลุ่มผู้มีส่วนได้ส่วนเสีย","บทบาทในระบบ","ความต้องการ (Needs)","ความคาดหวัง (Expectations)","ขอบเขตการให้บริการ"');
    STAKEHOLDERS_DATA.forEach(sh => {
      lines.push(`"${sh.id}","${sh.group}","${sh.systemRole}","${sh.needs.replace(/"/g, '""')}","${sh.expectations.replace(/"/g, '""')}","${sh.targetUnit === "internal" ? "งานภายใน" : sh.targetUnit === "external" ? "งานภายนอก/มช." : "PM Project"}"`);
    });

    const csvContent = lines.join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `ISO_Team_SWOT_Stakeholders_CC_${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Tab 3: Export Risk & Opportunity Register and TOWS Matrix
  const handleExportTab3Excel = () => {
    const lines: string[] = [];
    lines.push(`\uFEFF"รายงานทะเบียนประเมินความเสี่ยงและโอกาส พร้อมการวิเคราะห์ TOWS Matrix (ISO 9001:2015 ข้อกำหนด 6.1)"`);
    lines.push(`"เอกสารอ้างอิง","เทมเพลตมาตรฐานตาม ISO 9001:2015 ข้อกำหนด 6.1 (วิเคราะห์ผลสัมฤทธิ์จากข้อมูลระบบ CC System FY70)"`);
    lines.push(`"วันที่ส่งออกข้อมูล",${new Date().toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric" })}`);
    lines.push("");

    lines.push("=== ส่วนที่ 1: สรุปภาพรวมทะเบียนประเมินความเสี่ยงและโอกาส ===");
    lines.push('"รายการ","จำนวน (รายการ)","สัดส่วน (%)"');
    lines.push(`"ประเด็นทั้งหมด",${riskOppStats.total},"100.0%"`);
    lines.push(`"โอกาสในการพัฒนา (O)",${riskOppStats.oppCount},"${riskOppStats.oppRate}%"`);
    lines.push(`"ความเสี่ยงที่ต้องควบคุม (R)",${riskOppStats.riskCount},"${riskOppStats.riskRate}%"`);
    lines.push(`"บริบทจาก SWOT (ภายใน/ภายนอก)",${riskOppStats.swotCount},"${riskOppStats.total > 0 ? ((riskOppStats.swotCount / riskOppStats.total) * 100).toFixed(1) : 0}%"`);
    lines.push(`"บริบทจากผู้มีส่วนได้ส่วนเสีย",${riskOppStats.stakeholderCount},"${riskOppStats.total > 0 ? ((riskOppStats.stakeholderCount / riskOppStats.total) * 100).toFixed(1) : 0}%"`);
    lines.push("");

    lines.push(`=== ส่วนที่ 2: ทะเบียนประเมินความเสี่ยงและโอกาส (Risk & Opportunity Register ${dynamicRiskOpportunities.length} รายการ) ===`);
    lines.push('"ลำดับ","รหัส","บริบท / ที่มา","มิติย่อย","ทีมรับผิดชอบ","ประเภท","ประเด็นความเสี่ยงหรือโอกาส","ต้นเหตุของประเด็น","แนวทางการจัดการ","รายละเอียดมาตรการปฏิบัติการ"');
    dynamicRiskOpportunities.forEach((item, idx) => {
      lines.push(`${idx + 1},"${item.id}","${item.context}","${item.subContext}","${item.team}","${item.type === "O" ? "โอกาส (O)" : "ความเสี่ยง (R)"}","${item.issue.replace(/"/g, '""')}","${item.rootCause.replace(/"/g, '""')}","${item.strategyType}","${item.strategyDetail.replace(/"/g, '""')}"`);
    });
    lines.push("");

    lines.push("=== ส่วนที่ 3: เมทริกซ์กลยุทธ์ TOWS Matrix (Strategic TOWS Matrix Analysis) ===");
    lines.push('"มิติกลยุทธ์","รหัส","หัวข้อกลยุทธ์","รายละเอียดมาตรการ","ปัจจัยที่เชื่อมโยง"');
    dynamicTows.so.forEach(t => {
      lines.push(`"กลยุทธ์เชิงรุก (SO - Maxi-Maxi)","${t.code}","${t.title.replace(/"/g, '""')}","${t.detail.replace(/"/g, '""')}","${t.links}"`);
    });
    dynamicTows.wo.forEach(t => {
      lines.push(`"กลยุทธ์เชิงพัฒนา (WO - Mini-Maxi)","${t.code}","${t.title.replace(/"/g, '""')}","${t.detail.replace(/"/g, '""')}","${t.links}"`);
    });
    dynamicTows.st.forEach(t => {
      lines.push(`"กลยุทธ์เชิงป้องกัน (ST - Maxi-Mini)","${t.code}","${t.title.replace(/"/g, '""')}","${t.detail.replace(/"/g, '""')}","${t.links}"`);
    });
    dynamicTows.wt.forEach(t => {
      lines.push(`"กลยุทธ์เชิงตั้งรับ (WT - Mini-Mini)","${t.code}","${t.title.replace(/"/g, '""')}","${t.detail.replace(/"/g, '""')}","${t.links}"`);
    });
    lines.push("");

    lines.push("=== ส่วนที่ 4: สรุปบทวิเคราะห์เชิงกลยุทธ์ (Strategic Synthesis) ===");
    lines.push('"ประเด็นสรุป","บทวิเคราะห์"');
    lines.push(`"1. จุดเน้นเชิงรุก (Growth Focus)","ทีม CC มีจุดแข็งและโอกาสสูงถึง ${riskOppStats.oppRate}% เน้นพัฒนาผลงานสร้างสรรค์เชิงรุก และการสนับสนุนจากผู้บริหาร"`);
    lines.push(`"2. การควบคุมความเสี่ยง (Risk Safeguards)","ความเสี่ยงทั้ง ${riskOppStats.riskCount} ด้าน ถูกควบคุมด้วยมาตรฐานเวลา WI, Asset Bank, และการจัดอบรม"`);
    lines.push(`"3. ผลลัพธ์ตัวชี้วัด (KPI Targets)","เชื่อมโยงสู่ KRI 1 (CSAT ≥ 85%), KRI 2 (On-Time ≥ 80%) และ CAR/NC = 0 รายการ"`);

    const csvContent = lines.join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `ISO_Risk_Register_TOWS_CC_${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Tab 5: Export ISO 9001:2015 Requirements & Evidence Mapping
  const handleExportTab5Excel = () => {
    const lines: string[] = [];
    lines.push(`\uFEFF"ตารางวิเคราะห์ความสอดคล้องข้อกำหนด ISO 9001:2015 และหลักฐานเชิงประจักษ์ (CC System 2027)"`);
    lines.push(`"มาตรฐานอ้างอิง","ISO 9001:2015 Quality Management Systems (หมวด 4 - 10)"`);
    lines.push(`"ระบบงาน","ระบบบริหารจัดการงานสื่อสาร CC System อุทยานวิทยาศาสตร์และเทคโนโลยี มหาวิทยาลัยเชียงใหม่ (STeP)"`);
    lines.push(`"วันที่ส่งออกข้อมูล",${new Date().toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric" })}`);
    lines.push(`"ข้อกำหนดทั้งหมด",${isoStats.total},"ข้อ"`);
    lines.push(`"อยู่ในขอบเขตบริการ",${isoStats.applicable},"ข้อ"`);
    lines.push(`"ความครอบคลุมระบบงาน",${isoStats.coveragePercent},"%"`);
    lines.push("");

    lines.push('"ลำดับ","ข้อกำหนด (Clause)","ชื่อข้อกำหนด (ภาษาไทย)","ชื่อข้อกำหนด (ภาษาอังกฤษ)","หมวดหมู่ (Chapter)","สาระสำคัญของข้อกำหนด","การนำไปปฏิบัติในระบบ CC","สถานะการดำเนินงาน","หลักฐานเชิงประจักษ์และเอกสารอ้างอิง","หมายเหตุ / ข้อยกเว้น"');

    ISO_CLAUSES_MAPPING_DATA.forEach((clause, idx) => {
      const evidencesStr = clause.evidences
        .map(e => `${e.label}${e.docRef ? ` [${e.docRef}]` : ""}`)
        .join(" | ")
        .replace(/"/g, '""');

      const statusStr = !clause.inField 
        ? "ขอยกเว้นตามบริบท (ส่วนกลางกำกับดูแล)" 
        : "มีเอกสาร/ระบบรองรับ";

      lines.push(`${idx + 1},"${clause.clauseNumber}","${clause.titleTh.replace(/"/g, '""')}","${clause.titleEn.replace(/"/g, '""')}","${clause.chapter.replace(/"/g, '""')}","${clause.requirementSummary.replace(/"/g, '""')}","${clause.description.replace(/"/g, '""')}","${statusStr}","${evidencesStr}","${(clause.notes || "-").replace(/"/g, '""')}"`);
    });

    const csvContent = lines.join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `ISO_9001_Requirements_Evidence_Mapping_${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // General CSV export fallback (points to Tab 3)
  const handleExportCsv = handleExportTab3Excel;

  return (
    <div className="space-y-6 animate-premium-fade">
      {/* ========================================================================= */}
      {/* 1. TOP SUMMARY BANNER & LIVE SYSTEM METRICS (สนับสนุนระบบ ISO)            */}
      {/* ========================================================================= */}
      <div className="bg-surface p-5 sm:p-6 rounded-3xl border border-surface-border shadow-2xs space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-surface-border pb-5">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs font-bold border border-emerald-500/20">
              <ShieldCheck size={14} className="text-emerald-600 dark:text-emerald-400" />
              <span>ISO 9001:2015 Quality &amp; Risk Management System</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight">
              ระบบบริหารคุณภาพและจัดการความเสี่ยงทีม CC (ISO Report)
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground">
              ชุดข้อมูลตรงตามเอกสารทางการ 3 ฉบับ (1_วิเคราะห์ความเสี่ยงและแผนการจัดการความเสี่ยง CC, 2_SWOT CC, 3_ประเมินความเสี่ยงและโอกาส CC) พร้อมวิเคราะห์ผลสัมฤทธิ์จากระบบจริง
            </p>
          </div>

          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-foreground text-background hover:opacity-90 text-xs font-bold rounded-xl transition-all shadow-xs cursor-pointer active:scale-95 shrink-0 self-start md:self-auto"
          >
            <Download size={14} />
            <span>ส่งออกตารางความเสี่ยง (CSV)</span>
          </button>
        </div>

        {/* Timeframe & Date Range Filter Toolbar (Matching System Standard) */}
        <div className="bg-surface-muted p-3 sm:p-3.5 rounded-2xl border border-surface-border flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Left: Timeframe Presets */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              เวลา:
            </span>
            <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-xs flex-wrap">
              {(
                [
                  { id: "1D", label: "1D", desc: "วันนี้" },
                  { id: "1W", label: "1W", desc: "7 วันที่ผ่านมา" },
                  { id: "1M", label: "1M", desc: "30 วันที่ผ่านมา" },
                  { id: "3M", label: "3M", desc: "3 เดือนที่ผ่านมา" },
                  { id: "6M", label: "6M", desc: "6 เดือนที่ผ่านมา" },
                  { id: "1Y", label: "1Y", desc: "1 ปีที่ผ่านมา" },
                  { id: "YTD", label: "YTD", desc: "ตั้งแต่ต้นปีถึงปัจจุบัน" },
                  { id: "ALL", label: "ALL", desc: "ข้อมูลทั้งหมด" }
                ] as const
              ).map(tf => (
                <button
                  key={tf.id}
                  onClick={() => handleTimeframeChange(tf.id)}
                  title={tf.desc}
                  className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                    timeframe === tf.id
                      ? "bg-slate-900 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-white/80"
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>
          </div>

          {/* Right: Date Pickers + Count */}
          <div className="flex items-center gap-2 flex-wrap text-xs">
            <div className="flex items-center gap-1.5 bg-white px-3 py-1.5 rounded-xl border border-slate-200 shadow-2xs">
              <Calendar size={13} className="text-orange-500 shrink-0" />
              <div className="flex items-center gap-1.5 font-mono text-xs">
                <span className="text-slate-500 font-sans">เริ่ม:</span>
                <DatePicker
                  selected={parsedStartDate}
                  onChange={(d: Date | null) => {
                    if (d) {
                      const y = d.getFullYear();
                      const m = String(d.getMonth() + 1).padStart(2, "0");
                      const day = String(d.getDate()).padStart(2, "0");
                      handleCustomDateChange("start", `${y}-${m}-${day}`);
                    } else {
                      handleCustomDateChange("start", "");
                    }
                  }}
                  dateFormat="dd/MM/yyyy"
                  placeholderText="วว/ดด/ปปปป"
                  isClearable
                  portalId="cc-datepicker-portal"
                  popperClassName="z-[100090]"
                  className="w-[98px] bg-slate-50 hover:bg-slate-100 text-slate-800 font-bold border border-slate-200 hover:border-slate-300 focus:border-orange-500 focus:outline-none rounded-md px-1.5 py-0.5 text-center cursor-pointer shadow-2xs text-xs font-mono transition-colors"
                />
                <span className="text-slate-400 font-sans px-0.5">ถึง</span>
                <DatePicker
                  selected={parsedEndDate}
                  onChange={(d: Date | null) => {
                    if (d) {
                      const y = d.getFullYear();
                      const m = String(d.getMonth() + 1).padStart(2, "0");
                      const day = String(d.getDate()).padStart(2, "0");
                      handleCustomDateChange("end", `${y}-${m}-${day}`);
                    } else {
                      handleCustomDateChange("end", "");
                    }
                  }}
                  dateFormat="dd/MM/yyyy"
                  placeholderText="วว/ดด/ปปปป"
                  isClearable
                  portalId="cc-datepicker-portal"
                  popperClassName="z-[100090]"
                  className="w-[98px] bg-slate-50 hover:bg-slate-100 text-slate-800 font-bold border border-slate-200 hover:border-slate-300 focus:border-orange-500 focus:outline-none rounded-md px-1.5 py-0.5 text-center cursor-pointer shadow-2xs text-xs font-mono transition-colors"
                />
              </div>
              <span className="text-slate-300 font-light mx-0.5">|</span>
              <span className="text-slate-600 font-bold">
                ({filteredBriefs.length} งาน)
              </span>
              {loading && (
                <RefreshCw size={13} className="animate-spin text-slate-400 ml-1" />
              )}
            </div>
          </div>
        </div>

        {/* 4 Dynamic Live System Support Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* Card 1: KRI 1 Satisfaction */}
          <div className="bg-slate-50/70 p-4 rounded-2xl border border-slate-200/80 flex flex-col justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <Award size={13} className="text-rose-500" />
                <span>KRI 1: ความพึงพอใจจริง</span>
              </span>
              <div className="my-2 flex items-baseline gap-2">
                <h4 className="text-2xl font-black text-slate-900 tracking-tight">
                  {periodAnalytics.evaluatedCount > 0 ? `${periodAnalytics.satisfactionRate}%` : "0%"}
                </h4>
                <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded border ${
                  periodAnalytics.evaluatedCount === 0
                    ? "text-slate-500 bg-slate-100 border-slate-200"
                    : periodAnalytics.satisfactionRate >= 85
                    ? "text-emerald-600 bg-emerald-50 border-emerald-200"
                    : "text-amber-600 bg-amber-50 border-amber-200"
                }`}>
                  {periodAnalytics.evaluatedCount === 0 ? "รอการประเมิน" : "Appetite >85%"}
                </span>
              </div>
            </div>
            <p className="text-[10.5px] text-slate-600 font-medium flex items-center gap-1">
              <CheckCircle2 size={12} className={periodAnalytics.evaluatedCount > 0 ? "text-emerald-600 shrink-0" : "text-slate-400 shrink-0"} />
              <span>
                {periodAnalytics.evaluatedCount > 0
                  ? `ประเมินแล้ว ${periodAnalytics.evaluatedCount} งาน (คุณภาพ ${periodAnalytics.dimensions?.quality ? periodAnalytics.dimensions.quality.toFixed(1) : "0.0"}/5)`
                  : "ยังไม่มีงานที่ได้รับการประเมินความพึงพอใจ"}
              </span>
            </p>
          </div>

          {/* Card 2: KRI 2 Goal Achievement / Completion */}
          <div className="bg-slate-50/70 p-4 rounded-2xl border border-slate-200/80 flex flex-col justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <CheckCircle2 size={13} className="text-blue-500" />
                <span>KRI 2: อัตราส่งมอบตรงเวลา</span>
              </span>
              <div className="my-2 flex items-baseline gap-2">
                <h4 className="text-2xl font-black text-slate-900 tracking-tight">
                  {periodAnalytics.completed > 0 ? `${periodAnalytics.onTimeRate}%` : "0%"}
                </h4>
                <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded border ${
                  periodAnalytics.completed === 0
                    ? "text-slate-500 bg-slate-100 border-slate-200"
                    : periodAnalytics.onTimeRate >= 80
                    ? "text-blue-600 bg-blue-50 border-blue-200"
                    : "text-rose-600 bg-rose-50 border-rose-200"
                }`}>
                  {periodAnalytics.completed === 0 ? "รอส่งมอบ" : "Appetite >80%"}
                </span>
              </div>
            </div>
            <p className="text-[10.5px] text-blue-700 font-medium">
              {periodAnalytics.completed > 0
                ? `ส่งมอบตรงเวลา ${periodAnalytics.onTimeCount} จาก ${periodAnalytics.completed} งาน (สำเร็จ ${periodAnalytics.completionRate}%)`
                : "ยังไม่มีงานที่เสร็จสิ้นส่งมอบในรอบนี้"}
            </p>
          </div>

          {/* Card 3: Total Risks & Opportunities */}
          <div className="bg-slate-50/70 p-4 rounded-2xl border border-slate-200/80 flex flex-col justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <Layers size={13} className="text-purple-500" />
                <span>ภาระงานจริงในรอบเวลา</span>
              </span>
              <div className="my-2 flex items-baseline gap-2">
                <h4 className="text-2xl font-black text-slate-900 tracking-tight">
                  {periodAnalytics.total} งาน
                </h4>
                <span className="text-[11px] font-bold text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200">
                  กำลังทำ {periodAnalytics.inProgress}
                </span>
              </div>
            </div>
            <p className="text-[10.5px] text-slate-500 font-medium truncate">
              Creative: {periodAnalytics.units.creative} • Content: {periodAnalytics.units.content} • PR: {periodAnalytics.units.pr} • ภายใน: {periodAnalytics.units.internal}
            </p>
          </div>

          {/* Card 4: Control Measures Progress */}
          <div className="bg-slate-50/70 p-4 rounded-2xl border border-slate-200/80 flex flex-col justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <ShieldCheck size={13} className={periodAnalytics.matrixL > 0 ? "text-emerald-500" : "text-slate-400"} />
                <span>สถานะความเสี่ยง ISO ในรอบ</span>
              </span>
              <div className="my-2 flex items-baseline gap-2">
                <h4 className={`text-base sm:text-lg font-black tracking-tight truncate ${
                  periodAnalytics.riskColor === "emerald"
                    ? "text-emerald-600"
                    : periodAnalytics.riskColor === "amber"
                    ? "text-amber-600"
                    : periodAnalytics.riskColor === "rose"
                    ? "text-rose-600"
                    : periodAnalytics.riskColor === "blue"
                    ? "text-blue-600"
                    : "text-slate-600"
                }`}>
                  {periodAnalytics.riskLevel}
                </h4>
              </div>
            </div>
            <p className="text-[10.5px] text-slate-500 font-medium">
              {periodAnalytics.matrixL > 0
                ? `คะแนน L x I : ${periodAnalytics.matrixL} x ${periodAnalytics.matrixI} = ${periodAnalytics.riskScore} (ควบคุมได้ตามเกณฑ์)`
                : "รอข้อมูลผลงานและการประเมินจริงในรอบ"}
            </p>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 2. 6-TAB CAPSULE NAVIGATION (ISO 9001 SYSTEM, WI & STAKEHOLDERS)          */}
      {/* ========================================================================= */}
      <div className="bg-white p-2 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="flex overflow-x-auto no-scrollbar sm:grid sm:grid-cols-3 lg:grid-cols-6 bg-slate-100 p-1 rounded-2xl border border-slate-200 gap-1">
          <button
            onClick={() => handleTabChange("risk-analysis")}
            title="1. การวิเคราะห์ความเสี่ยงและตัวชี้วัด KRI"
            className={`shrink-0 sm:shrink flex-1 min-w-[125px] sm:min-w-0 justify-center px-2.5 py-2.5 text-xs md:text-sm font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer text-center ${
              activeTab === "risk-analysis"
                ? "bg-[#E03131] text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/80"
            }`}
          >
            <ShieldCheck size={16} className="shrink-0" />
            <span className="whitespace-nowrap">1. วิเคราะห์เสี่ยง</span>
          </button>

          <button
            onClick={() => handleTabChange("swot-stakeholders")}
            title="2. การวิเคราะห์บริบทองค์กร SWOT และผู้มีส่วนได้ส่วนเสีย"
            className={`shrink-0 sm:shrink flex-1 min-w-[125px] sm:min-w-0 justify-center px-2.5 py-2.5 text-xs md:text-sm font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer text-center ${
              activeTab === "swot-stakeholders"
                ? "bg-[#E03131] text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/80"
            }`}
          >
            <Users size={16} className="shrink-0" />
            <span className="whitespace-nowrap">2. SWOT ทีม</span>
          </button>

          <button
            onClick={() => handleTabChange("risk-register")}
            title="3. ความเสี่ยงและโอกาสของทีม CC และเมทริกซ์ TOWS"
            className={`shrink-0 sm:shrink flex-1 min-w-[125px] sm:min-w-0 justify-center px-2.5 py-2.5 text-xs md:text-sm font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer text-center ${
              activeTab === "risk-register"
                ? "bg-[#E03131] text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/80"
            }`}
          >
            <FileSpreadsheet size={16} className="shrink-0" />
            <span className="whitespace-nowrap">3. ความเสี่ยงและโอกาส</span>
          </button>

          <button
            onClick={() => handleTabChange("wi")}
            title="4. ระบบติดตามขั้นตอนปฏิบัติงานตามคู่มือ WI"
            className={`shrink-0 sm:shrink flex-1 min-w-[125px] sm:min-w-0 justify-center px-2.5 py-2.5 text-xs md:text-sm font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer text-center ${
              activeTab === "wi"
                ? "bg-[#E03131] text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/80"
            }`}
          >
            <FileText size={16} className="shrink-0" />
            <span className="whitespace-nowrap">4. ขั้นตอน WI</span>
          </button>

          <button
            onClick={() => handleTabChange("stakeholders")}
            title="5. ทะเบียนผู้มีส่วนได้ส่วนเสีย การประเมินผล และพัฒนาบริการ (ISO 9001:2015 ข้อ 4.2)"
            className={`shrink-0 sm:shrink flex-1 min-w-[125px] sm:min-w-0 justify-center px-2.5 py-2.5 text-xs md:text-sm font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer text-center ${
              activeTab === "stakeholders"
                ? "bg-[#E03131] text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/80"
            }`}
          >
            <HeartHandshake size={16} className="shrink-0" />
            <span className="whitespace-nowrap">5. ผู้มีส่วนได้ส่วนเสีย</span>
          </button>

          <button
            onClick={() => handleTabChange("requirements-evidence")}
            title="6. ตารางวิเคราะห์ความสอดคล้องข้อกำหนด ISO 9001:2015 และคลังหลักฐาน"
            className={`shrink-0 sm:shrink flex-1 min-w-[125px] sm:min-w-0 justify-center px-2.5 py-2.5 text-xs md:text-sm font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer text-center ${
              activeTab === "requirements-evidence"
                ? "bg-[#E03131] text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/80"
            }`}
          >
            <BookOpen size={16} className="shrink-0" />
            <span className="whitespace-nowrap">6. ข้อกำหนด ISO</span>
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: 1. วิเคราะห์ความเสี่ยงและแผนการจัดการความเสี่ยง (1_วิเคราะห์ความเสี่ยงและแผนการจัดการความเสี่ยง CC.docx) */}
      {/* ========================================================================= */}
      {activeTab === "risk-analysis" && (
        <div className="space-y-6">
          {/* Header Card */}
          <div className="bg-surface p-4 sm:p-7 rounded-3xl border border-surface-border shadow-2xs space-y-5">
            {/* Top Bar: Badge, Reference File & Far-Right Download Button */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-surface-border">
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                <span className="text-xs font-mono font-bold px-3 py-1.5 rounded-full bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/20 inline-flex items-center gap-1.5 w-fit">
                  <ShieldCheck size={13} className="shrink-0" />
                  <span className="break-words">แบบฟอร์มวิเคราะห์ความเสี่ยงและแผนการจัดการความเสี่ยง CC</span>
                </span>
                <span className="text-xs text-muted-foreground font-mono break-all sm:break-normal">
                  เทมเพลตมาตรฐานตาม <strong className="text-foreground">ISO 9001:2015 ข้อกำหนด 6.1</strong> (วิเคราะห์ผลสัมฤทธิ์จากข้อมูลระบบ CC System FY70)
                </span>
              </div>
              <button
                type="button"
                onClick={handleExportTab1Excel}
                className="w-full sm:w-auto px-4 py-2 rounded-full bg-[#0F9D58] hover:bg-[#0B8043] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer active:scale-95 transition-all shrink-0"
                title="ดาวน์โหลด Excel รายงานการวิเคราะห์ความเสี่ยงและแผนการจัดการความเสี่ยง"
              >
                <Download size={14} className="shrink-0" />
                <span>ดาวน์โหลด Excel</span>
              </button>
            </div>

            {/* Risk Dimension Selector (Dieter Rams Capsule) */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-surface-muted rounded-2xl border border-surface-border">
              <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <span>🎯</span>
                <span>ประเด็นความเสี่ยงตามเอกสารฉบับที่ 1:</span>
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 p-1 bg-surface rounded-xl border border-surface-border shadow-2xs gap-1 w-full sm:w-auto">
                <button
                  onClick={() => setRiskDimension("reputation")}
                  className={`px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer text-center ${
                    riskDimension === "reputation"
                      ? "bg-rose-600 text-white shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  ด้านความน่าเชื่อถือขององค์กร (Reputation)
                </button>
                <button
                  onClick={() => setRiskDimension("operational")}
                  className={`px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer text-center ${
                    riskDimension === "operational"
                      ? "bg-blue-600 text-white shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  ด้านการปฏิบัติการ (Operational)
                </button>
              </div>
            </div>

            {/* Dynamic Risk Dimension Content (Synthesized 100% from Live CC System Data) */}
            {(() => {
              const activeRisk = dynamicTab1Risks[riskDimension];
              const isRep = riskDimension === "reputation";
              return (
                <div key={riskDimension} className="space-y-5 animate-premium-fade">
                  {/* Risk Issue Header */}
                  <div className="p-4 bg-surface-muted rounded-2xl border border-surface-border">
                    <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider block mb-1">
                      {isRep ? "ประเด็นความเสี่ยงด้านคุณภาพและอัตลักษณ์ (Risk Issue 1)" : "ประเด็นความเสี่ยงด้านการปฏิบัติการและกำหนดส่งมอบ (Risk Issue 2)"}
                    </span>
                    <h3 className="text-base sm:text-lg font-black text-foreground leading-snug">
                      {activeRisk.issue}
                    </h3>
                  </div>

                  {/* 1) สาเหตุหลัก ปัจจัยภายใน & ภายนอก */}
                  <div className="space-y-2 pt-2">
                    <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-primary text-white text-xs flex items-center justify-center font-bold">1</span>
                      <span>สาเหตุหลักจากปัจจัยภายในและปัจจัยภายนอกที่นำไปสู่ความเสี่ยง</span>
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 space-y-2">
                        <span className="text-xs font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                          <span>🏢</span> ปัจจัยภายใน (Internal Factors)
                        </span>
                        <ol className="list-decimal list-inside space-y-1.5 text-xs text-foreground/90 leading-relaxed font-medium">
                          {activeRisk.internalFactors.map((factor, idx) => (
                            <li key={idx}>{factor}</li>
                          ))}
                        </ol>
                      </div>
                      <div className="p-4 rounded-2xl bg-blue-500/10 border border-blue-500/20 space-y-2">
                        <span className="text-xs font-bold text-blue-700 dark:text-blue-400 flex items-center gap-1.5">
                          <span>🌐</span> ปัจจัยภายนอก (External Factors)
                        </span>
                        <ol className="list-decimal list-inside space-y-1.5 text-xs text-foreground/90 leading-relaxed font-medium">
                          {activeRisk.externalFactors.map((factor, idx) => (
                            <li key={idx}>{factor}</li>
                          ))}
                        </ol>
                      </div>
                    </div>
                  </div>

                  {/* 2) ผลกระทบของความเสี่ยงต่อหน่วยงาน */}
                  <div className="space-y-2 pt-2">
                    <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-primary text-white text-xs flex items-center justify-center font-bold">2</span>
                      <span>ผลกระทบของความเสี่ยงต่อหน่วยงาน</span>
                    </h4>
                    <div className="p-3.5 bg-rose-500/10 rounded-2xl border border-rose-500/20 text-xs text-foreground/90 font-medium space-y-1">
                      {activeRisk.impacts.map((impact, idx) => (
                        <p key={idx}>{impact}</p>
                      ))}
                    </div>
                  </div>

                  {/* 3) ตัวชี้วัดความเสี่ยง KRI */}
                  <div id={isRep ? "sec-tab1-kri" : "sec-tab1-op-kri"} className="space-y-2 pt-2 scroll-mt-24">
                    <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-primary text-white text-xs flex items-center justify-center font-bold">3</span>
                      <span>ตัวชี้วัดความเสี่ยง/ตัวบ่งชี้ความเสี่ยง/สัญญาณเตือนภัย (KRI)</span>
                    </h4>
                    <div className="bg-surface-muted rounded-2xl border border-surface-border overflow-hidden text-xs">
                      <div className="p-3 bg-surface border-b border-surface-border font-bold text-foreground flex justify-between items-center">
                        <span>{activeRisk.kriName}</span>
                        <span className={`text-[11px] px-2 py-0.5 rounded border font-bold ${
                          isRep
                            ? "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800"
                            : "text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800"
                        }`}>
                          {activeRisk.kriActualText}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-surface-border">
                        <div className="p-3.5 space-y-1">
                          <span className="font-bold text-emerald-700 dark:text-emerald-400 block">Risk Appetite (ระดับความเสี่ยงที่ยอมรับได้):</span>
                          <p className="text-muted-foreground">{activeRisk.kriAppetite}</p>
                        </div>
                        <div className="p-3.5 space-y-1">
                          <span className="font-bold text-amber-700 dark:text-amber-400 block">Risk Tolerance (ช่วงเบี่ยงเบนจากระดับที่ยอมรับได้):</span>
                          <p className="text-muted-foreground">{activeRisk.kriTolerance}</p>
                        </div>
                      </div>
                    </div>
                    {/* Live Feedback Box */}
                    <div className={`p-3 rounded-xl border flex items-center justify-between text-xs flex-wrap gap-2 ${
                      isRep
                        ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60"
                        : "bg-blue-50/70 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800/60"
                    }`}>
                      <span className={`font-bold flex items-center gap-1.5 ${isRep ? "text-emerald-900 dark:text-emerald-200" : "text-blue-900 dark:text-blue-200"}`}>
                        <CheckCircle2 size={13} className={isRep ? "text-emerald-600 dark:text-emerald-400" : "text-blue-600 dark:text-blue-400"} />
                        <span>สถานะข้อมูลจริงในระบบ CC System:</span>
                      </span>
                      <span className={`font-black ${isRep ? "text-emerald-800 dark:text-emerald-300" : "text-blue-800 dark:text-blue-300"}`}>
                        {activeRisk.liveFeedbackText}
                      </span>
                    </div>
                  </div>

                  {/* 4) เกณฑ์การประเมินระดับความเสี่ยง (5 Levels) */}
                  <div id={isRep ? "sec-tab1-criteria" : undefined} className="space-y-2 pt-2 scroll-mt-24">
                    <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-primary text-white text-xs flex items-center justify-center font-bold">4</span>
                      <span>เกณฑ์การประเมินระดับความเสี่ยง: โอกาสเกิดและผลกระทบ (Likelihood &amp; Impact)</span>
                    </h4>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border border-surface-border rounded-xl overflow-hidden">
                        <thead className="bg-surface-muted text-muted-foreground font-bold">
                          <tr>
                            <th className="p-2.5 border border-surface-border text-center w-28">ระดับ</th>
                            <th className="p-2.5 border border-surface-border text-left">
                              {isRep ? "โอกาสเกิด (L) - การทบทวนมาตรฐานและอัตลักษณ์ CI" : "โอกาสเกิด (L) - การจัดสรรทรัพยากรและความพร้อมบุคลากร"}
                            </th>
                            <th className="p-2.5 border border-surface-border text-left">
                              {isRep ? "ผลกระทบ (I) - ร้อยละการประเมินความพึงพอใจ (CSAT)" : "ผลกระทบ (I) - ร้อยละความสำเร็จของการส่งมอบงานตรงเวลา"}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-surface-border">
                          <tr className="bg-rose-50/40 dark:bg-rose-950/20">
                            <td className="p-2 text-center font-bold text-rose-700 dark:text-rose-400">5 (สูงมาก)</td>
                            <td className="p-2">ไม่ได้รับการตรวจสอบความถูกต้อง หรือขาดการจัดสรรบุคลากร</td>
                            <td className="p-2">ความสำเร็จน้อยกว่าร้อยละ 60.0</td>
                          </tr>
                          <tr className="bg-amber-50/40 dark:bg-amber-950/20">
                            <td className="p-2 text-center font-bold text-amber-700 dark:text-amber-400">4 (สูง)</td>
                            <td className="p-2">การตรวจสอบไม่ครอบคลุม หรือภาระงานกระจุกตัวสูง</td>
                            <td className="p-2">ความสำเร็จร้อยละ 60.1 - 70.0</td>
                          </tr>
                          <tr>
                            <td className="p-2 text-center font-bold text-muted-foreground">3 (ปานกลาง)</td>
                            <td className="p-2">มีการคัดกรองเบื้องต้นแต่พบงานเกินกำหนดส่ง (Overdue)</td>
                            <td className="p-2">ความสำเร็จร้อยละ 70.1 - 80.0</td>
                          </tr>
                          <tr className="bg-emerald-50/30 dark:bg-emerald-950/20">
                            <td className="p-2 text-center font-bold text-emerald-700 dark:text-emerald-400">2 (ต่ำ)</td>
                            <td className="p-2 font-bold text-emerald-800 dark:text-emerald-300">มีงานรอจัดสรรแต่ไม่มีงานเกินกำหนดส่ง / มีการตรวจทานระดับมาตรฐาน</td>
                            <td className="p-2 font-bold text-emerald-800 dark:text-emerald-300">ความสำเร็จร้อยละ 80.1 - 100.0</td>
                          </tr>
                          <tr className="bg-emerald-50/60 dark:bg-emerald-950/40">
                            <td className="p-2 text-center font-bold text-emerald-800 dark:text-emerald-300">1 (ต่ำมาก)</td>
                            <td className="p-2">มีระบบ Pre-flight Review และ CI Audit อัตโนมัติทุกงาน 100%</td>
                            <td className="p-2">ความสำเร็จมากกว่าร้อยละ 100.0 (ประหยัดงบและส่งมอบก่อนกำหนด)</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* 5) ข้อมูลประเมินระดับความเสี่ยงที่เหลืออยู่ */}
                  <div className="space-y-2 pt-2">
                    <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-primary text-white text-xs flex items-center justify-center font-bold">5</span>
                      <span>ข้อมูลประเมินระดับความเสี่ยงที่เหลืออยู่ (Residual Assessment)</span>
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="p-3.5 bg-surface-muted rounded-xl border border-surface-border">
                        <span className="font-bold text-foreground block mb-1">
                          โอกาสเกิด (L) = ระดับ {activeRisk.residualL}
                        </span>
                        <p className="text-muted-foreground">{activeRisk.residualText}</p>
                      </div>
                      <div className="p-3.5 bg-emerald-500/10 rounded-xl border border-emerald-500/20">
                        <span className="font-bold text-emerald-700 dark:text-emerald-400 block mb-1">
                          ผลกระทบ (I) = ระดับ {activeRisk.residualI}
                        </span>
                        <p className="text-emerald-800 dark:text-emerald-300 font-medium">
                          {activeRisk.residualImpactText}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* 6) เมทริกซ์ประเมินความเสี่ยง (Heatmap 5x5) */}
                  <div id={isRep ? "sec-tab1-matrix" : undefined} className="space-y-2 pt-2 scroll-mt-24">
                    <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-primary text-white text-xs flex items-center justify-center font-bold">6</span>
                      <span>เมทริกซ์ประเมินระดับความเสี่ยง (Risk Heatmap 5x5)</span>
                    </h4>
                    <div className="bg-surface p-4 rounded-2xl border border-surface-border">
                      <RiskMatrix5x5
                        residualL={activeRisk.residualL}
                        residualI={activeRisk.residualI}
                        targetL={1}
                        targetI={2}
                        residualLabel={activeRisk.residualLabel}
                        targetLabel={activeRisk.targetLabel}
                      />
                      <div className="mt-3 p-3 bg-surface-muted rounded-xl border border-surface-border flex items-center justify-between text-xs flex-wrap gap-2">
                        <span><strong>ระดับความเสี่ยงที่เหลืออยู่:</strong> คะแนน L x I : {activeRisk.residualL} x {activeRisk.residualI} = <strong>{activeRisk.residualScore} ({activeRisk.residualScore <= 2 ? "ต่ำมาก" : activeRisk.residualScore <= 4 ? "ต่ำ" : "ปานกลาง"})</strong></span>
                        <span className="text-emerald-700 dark:text-emerald-400 font-bold"><strong>ระดับความเสี่ยงที่ยอมรับได้ (Target):</strong> คะแนน L x I : 1 x 2 = <strong>2 (ต่ำมาก)</strong></span>
                      </div>
                    </div>
                  </div>

                  {/* 7) กิจกรรม/มาตรการควบคุมความเสี่ยง */}
                  <div id={isRep ? "sec-tab1-controls" : undefined} className="space-y-2 pt-2 scroll-mt-24">
                    <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-primary text-white text-xs flex items-center justify-center font-bold">7</span>
                      <span>กิจกรรม/มาตรการควบคุมความเสี่ยง (Control Measures)</span>
                    </h4>
                    <div className="divide-y divide-surface-border border border-surface-border rounded-2xl overflow-hidden text-xs">
                      <div className="p-3.5 bg-surface-muted font-bold flex justify-between">
                        <span>กิจกรรม/มาตรการควบคุมความเสี่ยงที่วางแผนไว้</span>
                        <span>ทีมสนับสนุนและรายงานผล (Data Owner)</span>
                      </div>
                      {activeRisk.controlMeasures.map((measure, idx) => (
                        <div key={idx} className="p-3.5 flex justify-between items-center hover:bg-surface-muted/60 transition-colors">
                          <span className="font-medium text-foreground">{measure.measure}</span>
                          <span className="px-2.5 py-1 bg-surface-muted font-bold text-muted-foreground rounded-lg border border-surface-border">
                            {measure.owner}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 8) ผู้รับผิดชอบหลักของประเด็นความเสี่ยงและมาตรการควบคุม (Risk Owner) */}
                  <div className="space-y-2 pt-2">
                    <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-primary text-white text-xs flex items-center justify-center font-bold">8</span>
                      <span>ผู้รับผิดชอบหลักของประเด็นความเสี่ยงและมาตรการควบคุม (Risk Owner)</span>
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      {activeRisk.riskOwners.map((owner, idx) => (
                        <div key={idx} className="p-3.5 rounded-xl bg-surface-muted border border-surface-border text-center space-y-1">
                          <div className="font-bold text-foreground">{owner.role}</div>
                          <div className="text-[11px] text-muted-foreground">{owner.name}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* 9) ตารางรายงานและเปรียบเทียบผลการดำเนินงานจริงรายไตรมาส (Q1 - Q4) และรอบปี */}
            <div id="sec-tab1-quarterly" className="space-y-3 pt-4 border-t border-slate-200 scroll-mt-24">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-xs flex items-center justify-center font-bold">9</span>
                  <span>รายงานผลสัมฤทธิ์ KRI ประจำรอบไตรมาสและรอบปี (Periodic KRI Performance Tracking)</span>
                </h4>
                <span className="text-xs text-slate-500 font-medium">
                  ข้อมูลจริงจากระบบงานทั้งหมด {rawBriefs.length} รายการ
                </span>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full text-xs min-w-[700px] border-collapse">
                  <thead className="bg-slate-100/90 text-slate-700 font-bold">
                    <tr>
                      <th className="p-3 border-b border-r border-slate-200 text-left">รอบเวลา / ไตรมาส</th>
                      <th className="p-3 border-b border-r border-slate-200 text-center">จำนวนงานทั้งหมด</th>
                      <th className="p-3 border-b border-r border-slate-200 text-center">งานที่ส่งมอบแล้ว</th>
                      <th className="p-3 border-b border-r border-slate-200 text-center">KRI 1: ความพึงพอใจ (เป้าหมาย &gt;85%)</th>
                      <th className="p-3 border-b border-r border-slate-200 text-center">KRI 2: ส่งมอบตรงเวลา (เป้าหมาย &gt;80%)</th>
                      <th className="p-3 border-b border-slate-200 text-center">สถานะความเสี่ยง</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {quarterlyComparison.map((row) => (
                      <tr key={row.quarter} className="hover:bg-slate-50/60 transition-colors">
                        <td className="p-3 border-r border-slate-200 font-bold text-slate-800">
                          {row.label}
                        </td>
                        <td className="p-3 border-r border-slate-200 text-center font-mono font-medium text-slate-700">
                          {row.totalBriefs} งาน
                        </td>
                        <td className="p-3 border-r border-slate-200 text-center font-mono font-medium text-slate-700">
                          {row.completedCount} งาน
                        </td>
                        <td className="p-3 border-r border-slate-200 text-center font-mono font-bold text-emerald-700">
                          {row.satisfactionRate}
                        </td>
                        <td className="p-3 border-r border-slate-200 text-center font-mono font-bold text-blue-700">
                          {row.onTimeRate}
                        </td>
                        <td className="p-3 text-center">
                          <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap inline-flex items-center justify-center ${
                            row.status === "ผ่านเกณฑ์ KRI"
                              ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/60"
                              : row.status === "ยังไม่มีข้อมูล"
                              ? "bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400"
                              : "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-700/60"
                          }`}>
                            {row.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {/* Full Year Summary Row */}
                    <tr className="bg-slate-50/90 dark:bg-zinc-800/60 font-bold">
                      <td className="p-3 border-r border-slate-200 dark:border-zinc-700 text-slate-900 dark:text-zinc-100">
                        รวมทั้งปีงบประมาณ 2026-2027 (ข้อมูลสะสม)
                      </td>
                      <td className="p-3 border-r border-slate-200 dark:border-zinc-700 text-center font-mono text-slate-900 dark:text-zinc-100">
                        {fullYearAnalytics.total} งาน
                      </td>
                      <td className="p-3 border-r border-slate-200 dark:border-zinc-700 text-center font-mono text-slate-900 dark:text-zinc-100">
                        {fullYearAnalytics.completed} งาน
                      </td>
                      <td className="p-3 border-r border-slate-200 dark:border-zinc-700 text-center font-mono text-emerald-700 dark:text-emerald-400">
                        {fullYearAnalytics.satisfactionRate}
                      </td>
                      <td className="p-3 border-r border-slate-200 dark:border-zinc-700 text-center font-mono text-blue-700 dark:text-blue-400">
                        {fullYearAnalytics.onTimeRate}
                      </td>
                      <td className="p-3 text-center">
                        <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap inline-flex items-center justify-center ${fullYearAnalytics.statusClass}`}>
                          {fullYearAnalytics.status}
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: 2. บริบททีม & ผู้มีส่วนได้ส่วนเสีย (SWOT & Stakeholders)             */}
      {/* ========================================================================= */}
      {activeTab === "swot-stakeholders" && (
        <div className="space-y-6">
          {/* Header Card */}
          <div className="bg-white p-6 sm:p-7 rounded-3xl border border-slate-200 shadow-2xs space-y-6">
            {/* Top Bar: Badge, Reference File & Far-Right Download Button */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                <span className="text-xs font-mono font-bold px-3 py-1.5 rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20 inline-flex items-center gap-1.5 w-fit">
                  <Users size={13} className="shrink-0" />
                  <span className="break-words">การวิเคราะห์บริบทองค์กร SWOT และผู้มีส่วนได้ส่วนเสีย</span>
                </span>
                <span className="text-xs text-slate-500 dark:text-zinc-400 font-mono break-all sm:break-normal">
                  เทมเพลตมาตรฐานตาม <strong className="text-slate-700 dark:text-zinc-200">ISO 9001:2015 ข้อกำหนด 4.1 &amp; 4.2</strong> (วิเคราะห์ผลสัมฤทธิ์จากข้อมูลระบบ CC System FY70)
                </span>
              </div>
              <button
                type="button"
                onClick={handleExportTab2Excel}
                className="w-full sm:w-auto px-4 py-2 rounded-full bg-[#0F9D58] hover:bg-[#0B8043] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer active:scale-95 transition-all shrink-0"
                title="ดาวน์โหลด Excel รายงานการวิเคราะห์ SWOT ทีมและผู้มีส่วนได้ส่วนเสีย"
              >
                <Download size={14} className="shrink-0" />
                <span>ดาวน์โหลด Excel</span>
              </button>
            </div>

            {/* PART 1: SWOT CC 4-Grid Analysis */}
            <div id="sec-swot-matrix" className="space-y-3 scroll-mt-24">
              <div className="flex items-center justify-between">
                <h3 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
                  <span className="w-2.5 h-6 bg-blue-600 rounded-full inline-block" />
                  <span>ส่วนที่ 1: การวิเคราะห์ SWOT บริบททีม CC (วิเคราะห์ผลสัมฤทธิ์จากข้อมูลระบบ CC System FY70)</span>
                </h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Strengths */}
                <div className="p-5 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-black text-emerald-900 flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                      <span>จุดแข็ง (Strengths)</span>
                    </h4>
                    <span className="text-xs font-mono font-bold text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded">{dynamicSwot.strengths.length} ข้อ</span>
                  </div>
                  <ul className="space-y-2 text-xs text-slate-800 font-medium">
                    {dynamicSwot.strengths.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="w-4 font-mono font-bold text-emerald-700 shrink-0">{idx + 1}.</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Weaknesses */}
                <div className="p-5 rounded-2xl bg-amber-50/60 border border-amber-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-black text-amber-900 flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-600" />
                      <span>จุดอ่อน (Weaknesses)</span>
                    </h4>
                    <span className="text-xs font-mono font-bold text-amber-700 bg-amber-100/80 px-2 py-0.5 rounded">{dynamicSwot.weaknesses.length} ข้อ</span>
                  </div>
                  <ul className="space-y-2 text-xs text-slate-800 font-medium">
                    {dynamicSwot.weaknesses.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="w-4 font-mono font-bold text-amber-700 shrink-0">{idx + 1}.</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Opportunities */}
                <div className="p-5 rounded-2xl bg-blue-50/60 border border-blue-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-black text-blue-900 flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
                      <span>โอกาส (Opportunities)</span>
                    </h4>
                    <span className="text-xs font-mono font-bold text-blue-700 bg-blue-100/80 px-2 py-0.5 rounded">{dynamicSwot.opportunities.length} ข้อ</span>
                  </div>
                  <ul className="space-y-2 text-xs text-slate-800 font-medium">
                    {dynamicSwot.opportunities.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="w-4 font-mono font-bold text-blue-700 shrink-0">{idx + 1}.</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Threats */}
                <div className="p-5 rounded-2xl bg-rose-50/60 border border-rose-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-black text-rose-900 flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-600" />
                      <span>อุปสรรค (Threats)</span>
                    </h4>
                    <span className="text-xs font-mono font-bold text-rose-700 bg-rose-100/80 px-2 py-0.5 rounded">{dynamicSwot.threats.length} ข้อ</span>
                  </div>
                  <ul className="space-y-2 text-xs text-slate-800 font-medium">
                    {dynamicSwot.threats.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="w-4 font-mono font-bold text-rose-700 shrink-0">{idx + 1}.</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* PART 2: Stakeholders Needs and Expectations */}
            <div id="sec-stakeholders-table" className="space-y-3 pt-4 border-t border-slate-100 scroll-mt-24">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
                  <span className="w-2.5 h-6 bg-purple-600 rounded-full inline-block" />
                  <span>ส่วนที่ 2: ความต้องการและความคาดหวังของผู้มีส่วนได้ส่วนเสีย (Sheet 2: ผู้มีส่วนได้ส่วนเสีย)</span>
                </h3>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 inline-flex items-center gap-1.5 shadow-2xs">
                    <AlertCircle size={13} className="text-amber-600 shrink-0" />
                    <span>สถานะ: ยังไม่มีการบันทึกข้อมูล (รอรับฟังความเห็นเข้าสู่ระบบ)</span>
                  </span>
                  <span className="text-xs text-slate-400">4 กลุ่มหลัก</span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs border border-slate-200 rounded-2xl overflow-hidden">
                  <thead className="bg-slate-100/80 text-slate-700 font-bold">
                    <tr>
                      <th className="p-3 border border-slate-200 text-left w-48">ผู้มีส่วนได้ส่วนเสีย</th>
                      <th className="p-3 border border-slate-200 text-left">ความต้องการ (Needs)</th>
                      <th className="p-3 border border-slate-200 text-left">ความคาดหวัง (Expectations)</th>
                      <th className="p-3 border border-slate-200 text-center w-40">สถานะในระบบ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {STAKEHOLDERS_DATA.map((sh) => (
                      <tr key={sh.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="p-3.5 border border-slate-200 font-bold text-slate-900 bg-slate-50/40">
                          <div className="flex items-center gap-2">
                            <span className="text-base">{sh.avatar}</span>
                            <div>
                              <div>{sh.group}</div>
                              <span className="text-[10px] text-slate-400 font-normal">{sh.systemRole}</span>
                            </div>
                          </div>
                        </td>
                        <td className="p-3.5 border border-slate-200 text-slate-500 leading-relaxed font-normal italic">
                          <span className="inline-flex items-center gap-1.5 text-slate-500 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200/80">
                            <span>{sh.needs}</span>
                          </span>
                        </td>
                        <td className="p-3.5 border border-slate-200 text-slate-500 leading-relaxed font-normal italic">
                          <span className="inline-flex items-center gap-1.5 text-slate-500 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200/80">
                            <span>{sh.expectations}</span>
                          </span>
                        </td>
                        <td className="p-3.5 border border-slate-200 text-center">
                          <span className="inline-flex items-center justify-center whitespace-nowrap px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200/80 shadow-2xs">
                            รอรับฟังความเห็น
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: 3. ความเสี่ยงและโอกาส (Risk & Opportunities Management & TOWS)     */}
      {/* ========================================================================= */}
      {activeTab === "risk-register" && (
        <div className="space-y-6">
          {/* Main Card */}
          <div className="bg-white p-6 sm:p-7 rounded-3xl border border-slate-200 shadow-2xs space-y-7">
            {/* Top Bar: Badge, Reference File & Far-Right Download Button */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                <span className="text-xs font-mono font-bold px-3 py-1.5 rounded-full bg-purple-500/10 text-purple-700 dark:text-purple-400 border border-purple-500/20 inline-flex items-center gap-1.5 w-fit">
                  <FileSpreadsheet size={13} className="shrink-0" />
                  <span className="break-words">ความเสี่ยงและโอกาสของทีม CC และเมทริกซ์ TOWS</span>
                </span>
                <span className="text-xs text-slate-500 dark:text-zinc-400 font-mono break-all sm:break-normal">
                  เทมเพลตมาตรฐานตาม <strong className="text-slate-700 dark:text-zinc-200">ISO 9001:2015 ข้อกำหนด 6.1</strong> (วิเคราะห์ผลสัมฤทธิ์จากข้อมูลระบบ CC System FY70)
                </span>
              </div>
              <button
                type="button"
                onClick={handleExportTab3Excel}
                className="w-full sm:w-auto px-4 py-2 rounded-full bg-[#0F9D58] hover:bg-[#0B8043] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer active:scale-95 transition-all shrink-0"
                title="ดาวน์โหลด Excel ทะเบียนประเมินความเสี่ยงและโอกาส พร้อมการวิเคราะห์ TOWS"
              >
                <Download size={14} className="shrink-0" />
                <span>ดาวน์โหลด Excel</span>
              </button>
            </div>

            {/* Title & Overview Header */}
            <div className="space-y-1">
              <h3 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                ความเสี่ยงและโอกาส (Risk &amp; Opportunity Management &amp; TOWS Matrix)
              </h3>
              <p className="text-xs sm:text-sm text-slate-500">
                การวิเคราะห์บริบทเชิงกลยุทธ์ TOWS Matrix พร้อมทะเบียนประเมินความเสี่ยงและโอกาสตามมาตรฐานสากล ISO 9001:2015
              </p>
            </div>

            {/* Metric KPI Cards (4-Column Minimal Grid) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">ประเด็นทั้งหมด</span>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl sm:text-3xl font-black text-slate-900">{riskOppStats.total}</span>
                  <span className="text-xs text-slate-500 font-medium">รายการ</span>
                </div>
                <p className="text-[10.5px] text-slate-500">บริบท SWOT ({riskOppStats.swotCount}) • ผู้มีส่วนได้ส่วนเสีย ({riskOppStats.stakeholderCount})</p>
              </div>

              <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 space-y-1">
                <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider block">โอกาสในการพัฒนา (O)</span>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl sm:text-3xl font-black text-emerald-600">{riskOppStats.oppCount}</span>
                  <span className="text-xs font-bold text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded-full">{riskOppStats.oppRate}%</span>
                </div>
                <p className="text-[10.5px] text-emerald-700">โอกาสเชิงรุกเพื่อสร้างความเติบโตและมูลค่าเพิ่ม</p>
              </div>

              <div className="p-4 rounded-2xl bg-rose-50/70 border border-rose-200/80 space-y-1">
                <span className="text-[11px] font-bold text-rose-700 uppercase tracking-wider block">ความเสี่ยงที่ต้องจัดการ (R)</span>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl sm:text-3xl font-black text-rose-600">{riskOppStats.riskCount}</span>
                  <span className="text-xs font-bold text-rose-700 bg-rose-100/70 px-2 py-0.5 rounded-full">{riskOppStats.riskRate}%</span>
                </div>
                <p className="text-[10.5px] text-rose-700">มีมาตรการลดความเสี่ยงและแนวทางควบคุมครบ</p>
              </div>

              <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200/80 space-y-1">
                <span className="text-[11px] font-bold text-blue-700 uppercase tracking-wider block">ระดับความเสี่ยงภาพรวม</span>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl sm:text-3xl font-black text-blue-600">ต่ำ</span>
                  <span className="text-xs font-bold text-blue-700 bg-blue-100/70 px-2 py-0.5 rounded-full">Low Risk</span>
                </div>
                <p className="text-[10.5px] text-blue-700">คะแนน L x I อยู่ในเกณฑ์ที่ยอมรับได้ 100%</p>
              </div>
            </div>
            {/* ========================================================================= */}
            {/* 1. การวิเคราะห์กลยุทธ์ TOWS MATRIX (STRATEGIC TOWS MATRIX ANALYSIS)         */}
            {/* ========================================================================= */}
            <div id="sec-tab3-tows" className="space-y-3 pt-2 scroll-mt-24">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <h4 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
                  <Compass size={18} className="text-blue-600" />
                  <span>การวิเคราะห์กลยุทธ์ TOWS Matrix (Strategic TOWS Matrix Analysis)</span>
                </h4>
                <span className="text-xs text-slate-500 font-medium">
                  เชื่อมโยงปัจจัยภายใน (S, W) และปัจจัยภายนอก (O, T) จากการวิเคราะห์บริบททีม
                </span>
              </div>

              {/* 4-Quadrant TOWS Matrix Grid (Synthesized dynamically from system data & SWOT) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Quadrant 1: SO Strategies */}
                <div className="p-5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between border-b border-emerald-200/80 pb-2">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-emerald-600 text-white font-mono font-bold text-xs flex items-center justify-center">
                        SO
                      </span>
                      <div>
                        <h5 className="text-xs sm:text-sm font-black text-emerald-950">กลยุทธ์เชิงรุก (Maxi - Maxi)</h5>
                        <p className="text-[10.5px] text-emerald-700 font-medium">ใช้จุดแข็งเพื่อคว้าโอกาสการเติบโต</p>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                      S + O
                    </span>
                  </div>

                  <ul className="space-y-2 text-xs text-slate-800 font-medium">
                    {dynamicTows.so.map(t => (
                      <li key={t.code} className="flex items-start gap-2">
                        <span className="w-9 font-mono font-bold text-emerald-700 shrink-0">{t.code}:</span>
                        <span><strong>{t.title}:</strong> {t.detail}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Quadrant 2: WO Strategies */}
                <div className="p-5 rounded-2xl bg-blue-50/70 border border-blue-200 space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between border-b border-blue-200/80 pb-2">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-blue-600 text-white font-mono font-bold text-xs flex items-center justify-center">
                        WO
                      </span>
                      <div>
                        <h5 className="text-xs sm:text-sm font-black text-blue-950">กลยุทธ์เชิงพัฒนา (Mini - Maxi)</h5>
                        <p className="text-[10.5px] text-blue-700 font-medium">ปิดจุดอ่อนโดยอาศัยโอกาสและการสนับสนุน</p>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                      W + O
                    </span>
                  </div>

                  <ul className="space-y-2 text-xs text-slate-800 font-medium">
                    {dynamicTows.wo.map(t => (
                      <li key={t.code} className="flex items-start gap-2">
                        <span className="w-9 font-mono font-bold text-blue-700 shrink-0">{t.code}:</span>
                        <span><strong>{t.title}:</strong> {t.detail}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Quadrant 3: ST Strategies */}
                <div className="p-5 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between border-b border-amber-200/80 pb-2">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-amber-600 text-white font-mono font-bold text-xs flex items-center justify-center">
                        ST
                      </span>
                      <div>
                        <h5 className="text-xs sm:text-sm font-black text-amber-950">กลยุทธ์เชิงป้องกัน (Maxi - Mini)</h5>
                        <p className="text-[10.5px] text-amber-700 font-medium">ใช้จุดแข็งเพื่อป้องกันและรับมืออุปสรรค</p>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                      S + T
                    </span>
                  </div>

                  <ul className="space-y-2 text-xs text-slate-800 font-medium">
                    {dynamicTows.st.map(t => (
                      <li key={t.code} className="flex items-start gap-2">
                        <span className="w-9 font-mono font-bold text-amber-700 shrink-0">{t.code}:</span>
                        <span><strong>{t.title}:</strong> {t.detail}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Quadrant 4: WT Strategies */}
                <div className="p-5 rounded-2xl bg-rose-50/70 border border-rose-200 space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between border-b border-rose-200/80 pb-2">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-rose-600 text-white font-mono font-bold text-xs flex items-center justify-center">
                        WT
                      </span>
                      <div>
                        <h5 className="text-xs sm:text-sm font-black text-rose-950">กลยุทธ์เชิงตั้งรับ (Mini - Mini)</h5>
                        <p className="text-[10.5px] text-rose-700 font-medium">ลดจุดอ่อนภายในและหลีกเลี่ยงอุปสรรคภายนอก</p>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-800">
                      W + T
                    </span>
                  </div>

                  <ul className="space-y-2 text-xs text-slate-800 font-medium">
                    {dynamicTows.wt.map(t => (
                      <li key={t.code} className="flex items-start gap-2">
                        <span className="w-9 font-mono font-bold text-rose-700 shrink-0">{t.code}:</span>
                        <span><strong>{t.title}:</strong> {t.detail}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* ========================================================================= */}
            {/* 2. ตารางทะเบียนประเมินความเสี่ยงและโอกาส (RISK & OPPORTUNITY REGISTER TABLE)*/}
            {/* ========================================================================= */}
            <div id="sec-tab3-register" className="space-y-3 pt-2 scroll-mt-24">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <h4 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
                  <FileSpreadsheet size={18} className="text-purple-600" />
                  <span>ตารางทะเบียนประเมินความเสี่ยงและโอกาส (Risk &amp; Opportunities Register)</span>
                </h4>
                <span className="text-xs text-slate-500 font-medium">
                  จำแนกตามกระบวนการและบริบททีม ทั้งหมด {riskOppStats.total} รายการ (โอกาส {riskOppStats.oppCount} รายการ • ความเสี่ยง {riskOppStats.riskCount} รายการ)
                </span>
              </div>

              {/* Toolbar: Filter Pills & Search Input */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
                {/* Filter Pills */}
                <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100/90 rounded-2xl border border-slate-200/80">
                  <button
                    onClick={() => setFilterType("ALL")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                      filterType === "ALL"
                        ? "bg-slate-900 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900 hover:bg-white/80"
                    }`}
                  >
                    ทั้งหมด ({riskOppStats.total})
                  </button>
                  <button
                    onClick={() => setFilterType("O")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                      filterType === "O"
                        ? "bg-emerald-600 text-white shadow-xs"
                        : "text-emerald-700 hover:bg-emerald-100/70"
                    }`}
                  >
                    โอกาส ({riskOppStats.oppCount})
                  </button>
                  <button
                    onClick={() => setFilterType("R")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                      filterType === "R"
                        ? "bg-rose-600 text-white shadow-xs"
                        : "text-rose-700 hover:bg-rose-100/70"
                    }`}
                  >
                    ความเสี่ยง ({riskOppStats.riskCount})
                  </button>
                  <button
                    onClick={() => setFilterType("SWOT")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                      filterType === "SWOT"
                        ? "bg-blue-600 text-white shadow-xs"
                        : "text-blue-700 hover:bg-blue-100/70"
                    }`}
                  >
                    บริบท SWOT ({riskOppStats.swotCount})
                  </button>
                  <button
                    onClick={() => setFilterType("STAKEHOLDER")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                      filterType === "STAKEHOLDER"
                        ? "bg-purple-600 text-white shadow-xs"
                        : "text-purple-700 hover:bg-purple-100/70"
                    }`}
                  >
                    ผู้มีส่วนได้ส่วนเสีย ({riskOppStats.stakeholderCount})
                  </button>
                </div>

                {/* Search Box */}
                <div className="relative w-full md:w-80">
                  <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="ค้นหากระบวนการ, ประเด็น หรือแนวทาง..."
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    className="w-full pl-9 pr-3.5 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-all placeholder:text-slate-400"
                  />
                </div>
              </div>

              {/* Clean Structured Table - 100% Fit Width Without Horizontal Scrollbar */}
              <div className="w-full rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
                <table className="w-full border-collapse table-fixed text-[11px]">
                  <thead className="bg-slate-100/90 text-slate-800 font-extrabold text-[11px]">
                    <tr>
                      <th className="py-2.5 px-2.5 border-b border-r border-slate-200/80 text-left w-[14%]">
                        กระบวนการ / บริบท
                      </th>
                      <th className="py-2.5 px-1 border-b border-r border-slate-200/80 text-center w-[5%]">
                        ทีม
                      </th>
                      <th className="py-2.5 px-1.5 border-b border-r border-slate-200/80 text-center w-[9%]">
                        ประเภท
                      </th>
                      <th className="py-2.5 px-2.5 border-b border-r border-slate-200/80 text-left w-[23%]">
                        ประเด็นความเสี่ยงหรือโอกาส
                      </th>
                      <th className="py-2.5 px-2.5 border-b border-r border-slate-200/80 text-left w-[19%]">
                        ต้นเหตุของความเสี่ยงหรือโอกาส
                      </th>
                      <th className="py-2.5 px-1.5 border-b border-r border-slate-200/80 text-center w-[12%]">
                        แนวทางการจัดการ
                      </th>
                      <th className="py-2.5 px-2.5 border-b border-slate-200/80 text-left w-[18%]">
                        รายละเอียดการจัดการ
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRiskOpportunities.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-slate-400 font-medium">
                          ไม่พบข้อมูลที่ตรงกับคำค้นหา &quot;{searchTerm}&quot;
                        </td>
                      </tr>
                    )}
                    {filteredRiskOpportunities.map((item, idx) => {
                      const isOpp = item.type === "O";
                      return (
                        <tr
                          key={item.id}
                          className={`hover:bg-blue-50/30 transition-colors ${
                            idx % 2 === 1 ? "bg-slate-50/40" : "bg-white"
                          }`}
                        >
                          {/* กระบวนการ / บริบท */}
                          <td className="p-2.5 border-r border-slate-100 align-top">
                            <div className="font-bold text-slate-900 leading-snug text-[11.5px]">
                              {item.subContext}
                            </div>
                            <span className="inline-block text-[9.5px] text-slate-500 font-medium mt-1 px-1.5 py-0.2 rounded bg-slate-100 border border-slate-200/60">
                              {item.context}
                            </span>
                          </td>

                          {/* ทีม */}
                          <td className="py-2.5 px-1 border-r border-slate-100 text-center align-top">
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200/80 font-mono font-bold text-[10.5px] text-slate-700">
                              {item.team}
                            </span>
                          </td>

                          {/* ประเภท */}
                          <td className="py-2.5 px-1.5 border-r border-slate-100 text-center align-top">
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold text-[10.5px] whitespace-nowrap inline-flex items-center gap-1 shadow-2xs ${
                                isOpp
                                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                  : "bg-rose-50 text-rose-800 border border-rose-200"
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  isOpp ? "bg-emerald-500" : "bg-rose-500"
                                }`}
                              />
                              <span>{isOpp ? "โอกาส (O)" : "เสี่ยง (R)"}</span>
                            </span>
                          </td>

                          {/* ประเด็นความเสี่ยงหรือโอกาส */}
                          <td className="p-2.5 border-r border-slate-100 align-top">
                            <p className="font-bold text-slate-900 leading-relaxed text-[11.5px]">
                              {item.issue}
                            </p>
                          </td>

                          {/* ต้นเหตุของความเสี่ยงหรือโอกาส */}
                          <td className="p-2.5 border-r border-slate-100 align-top">
                            <p className="text-slate-600 leading-relaxed font-normal text-[11px]">
                              {item.rootCause}
                            </p>
                          </td>

                          {/* แนวทางการจัดการ */}
                          <td className="py-2.5 px-1.5 border-r border-slate-100 text-center align-top">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold whitespace-nowrap inline-block shadow-2xs ${
                                isOpp
                                  ? "bg-emerald-100/90 text-emerald-900 border border-emerald-200"
                                  : "bg-rose-100/90 text-rose-900 border border-rose-200"
                              }`}
                            >
                              {item.strategyType}
                            </span>
                          </td>

                          {/* รายละเอียดการจัดการ */}
                          <td className="p-2.5 align-top">
                            <p className="text-slate-700 leading-relaxed font-medium text-[11px]">
                              {item.strategyDetail}
                            </p>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: ขั้นตอนการปฏิบัติงาน (WI-CC-001 & WI-CC-003)                        */}
      {/* ========================================================================= */}
      {activeTab === "wi" && (
        <WiTrackingView
          wiType={selectedWi}
          briefs={filteredBriefs}
          assignees={assignees}
          onSwitchWi={(wi) => setSelectedWi(wi)}
        />
      )}

      {/* ========================================================================= */}
      {/* TAB 5: 5. ข้อกำหนด/หลักฐาน (ISO 9001:2015 REQUIREMENTS & EVIDENCE MAPPING) */}
      {/* ========================================================================= */}
      {activeTab === "requirements-evidence" && (
        <div className="space-y-6">
          {/* Header Card & KPI Summary */}
          <div className="bg-white p-6 sm:p-7 rounded-3xl border border-slate-200 shadow-2xs space-y-6">
            {/* Top Bar: Badge, Standard Ref & Far-Right Download Button */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-mono font-bold px-3 py-1.5 rounded-full bg-red-50 text-[#E03131] border border-red-200 inline-flex items-center gap-1.5 w-fit">
                    <BookOpen size={13} className="shrink-0" />
                    <span className="break-words">ISO 9001:2015 Requirements &amp; Evidence Mapping</span>
                  </span>
                  <span className="text-xs font-mono font-bold px-3 py-1.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 break-words">
                    ระบบบริหารจัดการงานสื่อสาร CC System
                  </span>
                </div>
                <span className="text-xs text-slate-500 font-mono break-all sm:break-normal">
                  มาตรฐานอ้างอิง: <strong className="text-slate-700">ISO 9001:2015 (หมวด 4 - 10)</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={handleExportTab5Excel}
                className="w-full sm:w-auto px-4 py-2 rounded-full bg-[#0F9D58] hover:bg-[#0B8043] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer active:scale-95 transition-all shrink-0"
                title="ดาวน์โหลด Excel ตารางวิเคราะห์ความสอดคล้องข้อกำหนด ISO 9001:2015 และหลักฐานเชิงประจักษ์"
              >
                <Download size={14} className="shrink-0" />
                <span>ดาวน์โหลด Excel</span>
              </button>
            </div>

            {/* Title & Introduction */}
            <div>
              <h3 className="text-base sm:text-xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
                <span className="w-2.5 h-6 bg-[#E03131] rounded-full inline-block" />
                <span>ตารางวิเคราะห์ความสอดคล้องข้อกำหนด ISO 9001:2015 และหลักฐานเชิงประจักษ์</span>
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 mt-1 leading-relaxed">
                การเชื่อมโยงและเทียบเคียงข้อกำหนดมาตรฐานระบบบริหารงานคุณภาพ ISO 9001:2015 เข้ากับกระบวนการทำงานจริง,
                หลักฐานดิจิทัล, และเอกสารในระบบ CC System 2027 พร้อมแสดงร้อยละความสอดคล้องและการชี้แจงกรณีขอยกเว้นข้อกำหนด
              </p>
            </div>

            {/* 4 KPI Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {/* Card 1: Total Clauses */}
              <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                  <FileText size={13} className="text-slate-600" />
                  <span>ข้อกำหนดที่ประเมินทั้งหมด</span>
                </span>
                <div className="flex items-baseline gap-2 pt-1">
                  <span className="text-2xl sm:text-3xl font-black text-slate-900">{isoStats.total}</span>
                  <span className="text-xs font-bold text-slate-500">ข้อกำหนด (หมวด 4-10)</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  อยู่ในขอบเขตบริการ {isoStats.applicable} ข้อ • ยกเว้น {isoStats.notInFieldCount} ข้อ
                </p>
              </div>

              {/* Card 2: Process Coverage */}
              <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-1">
                <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider flex items-center gap-1.5">
                  <TrendingUp size={13} className="text-emerald-600" />
                  <span>ความครอบคลุมระบบงาน</span>
                </span>
                <div className="flex items-baseline gap-2 pt-1">
                  <span className="text-2xl sm:text-3xl font-black text-emerald-700">{isoStats.coveragePercent}%</span>
                  <span className="text-xs font-bold text-emerald-700 px-2 py-0.5 rounded-full bg-emerald-100 border border-emerald-300">
                    มีระบบรองรับครบถ้วน
                  </span>
                </div>
                <p className="text-[11px] text-emerald-700">
                  ครอบคลุมทุกข้อกำหนดที่อยู่ในขอบเขตการทำงานของทีม CC
                </p>
              </div>

              {/* Card 3: Ready & Documented */}
              <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-200 space-y-1">
                <span className="text-[11px] font-bold text-blue-800 uppercase tracking-wider flex items-center gap-1.5">
                  <CheckCircle2 size={13} className="text-blue-600" />
                  <span>มีเอกสาร/ระบบรองรับ</span>
                </span>
                <div className="flex items-baseline gap-2 pt-1">
                  <span className="text-2xl sm:text-3xl font-black text-blue-900">{isoStats.applicable}</span>
                  <span className="text-xs font-bold text-blue-700">ข้อกำหนด</span>
                </div>
                <p className="text-[11px] text-blue-700">
                  ครอบคลุมทั้งระบบกระบวนการ WI, KRI และทะเบียนความเสี่ยง
                </p>
              </div>

              {/* Card 4: Non-applicable */}
              <div className="p-4 rounded-2xl bg-slate-100/80 border border-slate-300/80 space-y-1">
                <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                  <Ban size={13} className="text-slate-500" />
                  <span>ขอยกเว้นตามบริบทงาน</span>
                </span>
                <div className="flex items-baseline gap-2 pt-1">
                  <span className="text-2xl sm:text-3xl font-black text-slate-800">{isoStats.notInFieldCount}</span>
                  <span className="text-xs font-bold text-slate-600 px-2 py-0.5 rounded-full bg-slate-200 border border-slate-300">
                    ข้อ 8.4
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  การจัดซื้อพัสดุภายนอก ดำเนินการผ่านฝ่ายพัสดุกลางของอุทยานฯ
                </p>
              </div>
            </div>
          </div>

          {/* Filter & Search Bar */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              {/* Status Filter Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => setEvidenceFilter("ALL")}
                  className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                    evidenceFilter === "ALL"
                      ? "bg-slate-900 text-white shadow-xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  ทั้งหมด ({isoStats.total})
                </button>
                <button
                  onClick={() => setEvidenceFilter("applicable")}
                  className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                    evidenceFilter === "applicable"
                      ? "bg-emerald-600 text-white shadow-xs"
                      : "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                  }`}
                >
                  มีเอกสาร/ระบบรองรับ ({isoStats.applicable})
                </button>
                <button
                  onClick={() => setEvidenceFilter("not_in_field")}
                  className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                    evidenceFilter === "not_in_field"
                      ? "bg-slate-700 text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 border border-slate-300 hover:bg-slate-200"
                  }`}
                >
                  ขอยกเว้นตามบริบท ({isoStats.notInFieldCount})
                </button>
              </div>

              {/* Quick Search */}
              <div className="relative w-full md:w-80">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="ค้นหาข้อกำหนด, ชื่อ หรือหลักฐาน..."
                  value={evidenceSearch}
                  onChange={(e) => setEvidenceSearch(e.target.value)}
                  className="w-full pl-9 pr-8 py-1.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#E03131]/20 focus:border-[#E03131] transition-all"
                />
                {evidenceSearch && (
                  <button
                    onClick={() => setEvidenceSearch("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold p-0.5"
                  >
                    ×
                  </button>
                )}
              </div>
            </div>

            {/* Chapter Pills */}
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
              <span className="text-[11px] font-bold text-slate-400 mr-1 flex items-center gap-1">
                <Filter size={11} />
                <span>หมวด:</span>
              </span>
              {[
                { key: "ALL", label: "ทุกหมวด" },
                { key: "หมวด 4", label: "ข้อ 4 บริบท" },
                { key: "หมวด 5", label: "ข้อ 5 ภาวะผู้นำ" },
                { key: "หมวด 6", label: "ข้อ 6 การวางแผน" },
                { key: "หมวด 7", label: "ข้อ 7 สนับสนุน" },
                { key: "หมวด 8", label: "ข้อ 8 ปฏิบัติการ" },
                { key: "หมวด 9", label: "ข้อ 9 ประเมินผล" },
                { key: "หมวด 10", label: "ข้อ 10 ปรับปรุง" },
              ].map((ch) => (
                <button
                  key={ch.key}
                  onClick={() => setEvidenceChapterFilter(ch.key)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-lg transition-all cursor-pointer ${
                    evidenceChapterFilter === ch.key
                      ? "bg-[#E03131] text-white font-bold shadow-2xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {ch.label}
                </button>
              ))}
            </div>
          </div>

          {/* Table Container - Zero Scrollbar Guaranteed */}
          <div className="w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
            <table className="w-full table-fixed border-collapse text-left">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-700 text-[11px] font-bold uppercase tracking-wider">
                  <th className="w-[15%] px-3 py-3 text-left">ข้อกำหนด ISO 9001</th>
                  <th className="w-[23%] px-3 py-3 text-left">สาระสำคัญข้อกำหนด</th>
                  <th className="w-[13%] px-3 py-3 text-left">สถานะการดำเนินงาน</th>
                  <th className="w-[25%] px-3 py-3 text-left">คำอธิบายการนำไปปฏิบัติในระบบ</th>
                  <th className="w-[24%] px-3 py-3 text-left">หลักฐานเชิงประจักษ์ &amp; ลิงก์เชื่อมโยง</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredIsoClauses.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-400 space-y-2">
                      <Search size={32} className="mx-auto text-slate-300" />
                      <p className="text-sm font-medium">ไม่พบข้อกำหนดที่ตรงกับเงื่อนไขการค้นหา</p>
                      <button
                        onClick={() => {
                          setEvidenceFilter("ALL");
                          setEvidenceChapterFilter("ALL");
                          setEvidenceSearch("");
                        }}
                        className="text-xs text-[#E03131] font-bold hover:underline cursor-pointer"
                      >
                        ล้างตัวกรองทั้งหมด
                      </button>
                    </td>
                  </tr>
                ) : (
                  filteredIsoClauses.map((item) => {
                    const isNotInField = !item.inField;

                    return (
                      <tr
                        key={item.id}
                        className={`transition-colors align-top ${
                          isNotInField
                            ? "bg-slate-50/70 hover:bg-slate-100/70"
                            : "hover:bg-slate-50/80"
                        }`}
                      >
                        {/* Col 1: ข้อกำหนด ISO (15%) */}
                        <td className="px-3 py-3.5 space-y-1 align-top">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`font-mono font-bold text-xs px-2 py-0.5 rounded-md border ${
                                isNotInField
                                  ? "bg-slate-200 text-slate-700 border-slate-300"
                                  : "bg-red-50 text-[#E03131] border-red-200"
                              }`}
                            >
                              ข้อ {item.clauseNumber}
                            </span>
                            <span className="text-[10px] text-slate-500 font-medium truncate max-w-full">
                              {item.chapter.split(":")[1]?.trim() || item.chapter}
                            </span>
                          </div>
                          <div className="font-bold text-slate-900 text-xs leading-snug break-words">
                            {item.titleTh}
                          </div>
                          <div className="text-[10.5px] text-slate-400 font-normal italic leading-tight break-words">
                            {item.titleEn}
                          </div>
                        </td>

                        {/* Col 2: สาระสำคัญข้อกำหนด (23%) */}
                        <td className="px-3 py-3.5 align-top">
                          <p className="text-xs text-slate-700 leading-relaxed break-words font-normal">
                            {item.requirementSummary}
                          </p>
                        </td>

                        {/* Col 3: สถานะการดำเนินงาน (13%) */}
                        <td className="px-3 py-3.5 align-top space-y-1.5">
                          {isNotInField ? (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-300">
                                <Ban size={11} className="shrink-0 text-slate-500" />
                                <span>ขอยกเว้นตามบริบท</span>
                              </span>
                              <div className="text-[10px] text-slate-500 font-medium">
                                ส่วนกลางกำกับดูแล
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <CheckCircle2 size={11} className="shrink-0 text-emerald-600" />
                                <span>มีเอกสาร/ระบบรองรับ</span>
                              </span>
                              <div className="text-[10px] text-emerald-700 font-medium">
                                พร้อมรับการตรวจประเมิน
                              </div>
                            </div>
                          )}
                        </td>

                        {/* Col 4: คำอธิบายการนำไปปฏิบัติในระบบ (25%) */}
                        <td className="px-3 py-3.5 align-top">
                          <p className="text-xs text-slate-600 leading-relaxed break-words font-normal">
                            {item.description}
                          </p>
                        </td>

                        {/* Col 5: หลักฐานเชิงประจักษ์ & ลิงก์เชื่อมโยง (24%) */}
                        <td className="px-3 py-3.5 align-top space-y-2.5">
                          {isNotInField ? (
                            <div className="space-y-2">
                              <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200/80 space-y-1">
                                <span className="text-[11px] font-bold text-amber-900 flex items-center gap-1">
                                  <span>⚠️ เหตุผลการยกเว้นข้อกำหนด:</span>
                                </span>
                                <p className="text-[11px] text-amber-800 leading-relaxed break-words font-normal">
                                  {item.notes}
                                </p>
                              </div>

                              {item.recommendedEvidences && item.recommendedEvidences.length > 0 && (
                                <div>
                                  <button
                                    type="button"
                                    onClick={() => toggleRecommendation(item.id)}
                                    className={`w-full px-2.5 py-1.5 rounded-xl text-[10.5px] font-bold flex items-center justify-between transition-all cursor-pointer border ${
                                      expandedRecommendations[item.id]
                                        ? "bg-amber-100/90 text-amber-900 border-amber-300"
                                        : "bg-amber-50/70 text-amber-800 hover:bg-amber-100/60 border-amber-200"
                                    }`}
                                  >
                                    <span className="flex items-center gap-1">
                                      <Lightbulb size={12} className="text-amber-600 shrink-0" />
                                      <span>💡 แนะนำหลักฐานเพิ่มเติม ({item.recommendedEvidences.length})</span>
                                    </span>
                                    {expandedRecommendations[item.id] ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                  </button>

                                  {expandedRecommendations[item.id] && (
                                    <div className="mt-1.5 p-2.5 rounded-xl bg-amber-50/90 border border-amber-200 text-[10.5px] text-amber-950 space-y-1.5 animate-premium-fade">
                                      <div className="font-bold text-amber-900">เอกสารที่ควรจัดเตรียมเพื่อรองรับการตรวจประเมิน:</div>
                                      <ul className="list-disc list-inside space-y-1 text-amber-900/90 leading-relaxed">
                                        {item.recommendedEvidences.map((rec, rIdx) => (
                                          <li key={rIdx} className="break-words pl-0.5">
                                            {rec}
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* Upload button & files for exempt clauses */}
                              <div className="pt-1">
                                <input
                                  type="file"
                                  id={`file-upload-${item.clauseNumber}`}
                                  className="hidden"
                                  accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.csv"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) {
                                      handleUploadFileForClause(item.clauseNumber, file);
                                      e.target.value = "";
                                    }
                                  }}
                                />
                                <label
                                  htmlFor={`file-upload-${item.clauseNumber}`}
                                  className="w-full px-2.5 py-1.5 rounded-xl border border-dashed border-slate-300 hover:border-[#E03131] bg-slate-50/80 hover:bg-red-50/40 text-slate-700 hover:text-[#E03131] text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all shadow-2xs"
                                  title="อัพโหลดเอกสารหลักฐานเพิ่มเติม"
                                >
                                  <Upload size={12} className="shrink-0" />
                                  <span>+ อัพโหลดหลักฐานข้อนี้</span>
                                </label>
                                <div className="text-[9.5px] text-slate-400 text-center font-mono mt-0.5">
                                  PDF, Word, Excel, JPG, PNG, CSV
                                </div>

                                {/* Uploaded files */}
                                {uploadedEvidences[item.clauseNumber]?.length > 0 && (
                                  <div className="mt-2 space-y-1.5">
                                    <div className="text-[10px] font-bold text-slate-500 flex items-center justify-between">
                                      <span>ไฟล์ที่อัพโหลด ({uploadedEvidences[item.clauseNumber].length})</span>
                                    </div>
                                    {uploadedEvidences[item.clauseNumber].map((doc) => (
                                      <div
                                        key={doc.id}
                                        className="p-2 rounded-xl bg-white border border-slate-200 shadow-2xs flex items-center justify-between gap-2 text-xs"
                                      >
                                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase shrink-0 ${
                                            doc.fileType === "pdf" ? "bg-red-100 text-red-700 border border-red-200" :
                                            doc.fileType === "excel" ? "bg-emerald-100 text-emerald-700 border border-emerald-200" :
                                            doc.fileType === "word" ? "bg-blue-100 text-blue-700 border border-blue-200" :
                                            doc.fileType === "csv" ? "bg-amber-100 text-amber-700 border border-amber-200" :
                                            "bg-purple-100 text-purple-700 border border-purple-200"
                                          }`}>
                                            {doc.fileType}
                                          </span>
                                          <span className="truncate font-medium text-slate-800 text-[11px]" title={doc.fileName}>
                                            {doc.fileName}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                          <button
                                            type="button"
                                            onClick={() => setPreviewFile(doc)}
                                            className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[10.5px] flex items-center gap-1 cursor-pointer transition-colors"
                                          >
                                            <Eye size={11} />
                                            <span>ดูไฟล์</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleDeleteUploadedFile(item.clauseNumber, doc.id)}
                                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors"
                                            title="ลบไฟล์"
                                          >
                                            <Trash2 size={12} />
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-2.5">
                              {/* Existing mapped evidences */}
                              {item.evidences.map((evi, idx) => (
                                <div key={idx} className="space-y-1">
                                  {evi.linkUrl ? (
                                    <div className="space-y-1">
                                      <a
                                        href={evi.linkUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="group w-full text-left p-2 rounded-xl bg-purple-50 hover:bg-purple-100/90 border border-purple-200 hover:border-purple-300 transition-all flex items-center justify-between gap-2 cursor-pointer shadow-2xs no-underline"
                                        title="คลิกเพื่อเปิดระบบ Meeting Report ในหน้าต่างใหม่ (New Tab)"
                                      >
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          <Users size={13} className="text-purple-600 shrink-0" />
                                          <span className="text-[11.5px] font-bold text-purple-900 group-hover:text-purple-700 truncate">
                                            {evi.label}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                          <span className="text-[9.5px] font-bold text-purple-700 bg-purple-100 px-1.5 py-0.5 rounded flex items-center gap-1">
                                            เปิดระบบ ➔
                                            <ExternalLink size={10} className="shrink-0" />
                                          </span>
                                          <ArrowRight size={12} className="text-purple-400 group-hover:text-purple-600 group-hover:translate-x-0.5 transition-transform" />
                                        </div>
                                      </a>

                                      {evi.docRef && (
                                        <div className="px-1 text-[10px] text-slate-400 font-mono truncate">
                                          เอกสาร: <strong className="text-slate-600 font-semibold">{evi.docRef}</strong>
                                        </div>
                                      )}
                                    </div>
                                  ) : evi.targetTab ? (
                                    <div className="space-y-1">
                                      <a
                                        href={`/dashboard?view=data-reports&report=iso&tab=${evi.targetTab}${evi.targetWi ? `&wi=${evi.targetWi}` : ""}${evi.targetDimension ? `&dimension=${evi.targetDimension}` : ""}${evi.targetAnchor ? `&section=${evi.targetAnchor}#${evi.targetAnchor}` : ""}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="group w-full text-left p-2 rounded-xl bg-slate-50 hover:bg-red-50/90 border border-slate-200 hover:border-red-300 transition-all flex items-center justify-between gap-2 cursor-pointer shadow-2xs no-underline"
                                        title="คลิกเพื่อเปิดดูเนื้อหาหลักฐานนี้ในหน้าต่างใหม่ (New Window/Tab) ทันที"
                                      >
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          <CheckCheck size={13} className="text-emerald-600 shrink-0 group-hover:text-[#E03131]" />
                                          <span className="text-[11.5px] font-bold text-slate-800 group-hover:text-[#E03131] truncate">
                                            {evi.label}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                          <span className="text-[9.5px] font-bold text-[#E03131] bg-red-100/70 px-1.5 py-0.5 rounded flex items-center gap-1">
                                            ไปยังเนื้อหา 🎯
                                            <ExternalLink size={10} className="shrink-0" />
                                          </span>
                                          <ArrowRight size={12} className="text-slate-400 group-hover:text-[#E03131] group-hover:translate-x-0.5 transition-transform" />
                                        </div>
                                      </a>

                                      {evi.docRef && (
                                        <div className="px-1 text-[10px] text-slate-400 font-mono truncate">
                                          เอกสาร: <strong className="text-slate-600 font-semibold">{evi.docRef}</strong>
                                        </div>
                                      )}
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-1.5 text-xs text-slate-700 font-medium">
                                      <CheckCheck size={13} className="text-emerald-600 shrink-0" />
                                      <span>{evi.label}</span>
                                    </div>
                                  )}
                                </div>
                              ))}

                              {/* Recommended Additional Evidence if Incomplete */}
                              {item.recommendedEvidences && item.recommendedEvidences.length > 0 && (
                                <div>
                                  <button
                                    type="button"
                                    onClick={() => toggleRecommendation(item.id)}
                                    className={`w-full px-2.5 py-1.5 rounded-xl text-[10.5px] font-bold flex items-center justify-between transition-all cursor-pointer border ${
                                      expandedRecommendations[item.id]
                                        ? "bg-amber-100/90 text-amber-900 border-amber-300"
                                        : "bg-amber-50/70 text-amber-800 hover:bg-amber-100/60 border-amber-200"
                                    }`}
                                  >
                                    <span className="flex items-center gap-1">
                                      <Lightbulb size={12} className="text-amber-600 shrink-0" />
                                      <span>💡 แนะนำหลักฐานเพิ่มเติม ({item.recommendedEvidences.length})</span>
                                    </span>
                                    {expandedRecommendations[item.id] ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                  </button>

                                  {expandedRecommendations[item.id] && (
                                    <div className="mt-1.5 p-2.5 rounded-xl bg-amber-50/90 border border-amber-200 text-[10.5px] text-amber-950 space-y-1.5 animate-premium-fade">
                                      <div className="font-bold text-amber-900">เอกสารที่ควรจัดเตรียมเพิ่มเติมสำหรับการตรวจประเมิน:</div>
                                      <ul className="list-disc list-inside space-y-1 text-amber-900/90 leading-relaxed">
                                        {item.recommendedEvidences.map((rec, rIdx) => (
                                          <li key={rIdx} className="break-words pl-0.5">
                                            {rec}
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* Upload Additional Evidence per Clause */}
                              <div className="pt-1 border-t border-slate-100">
                                <input
                                  type="file"
                                  id={`file-upload-${item.clauseNumber}`}
                                  className="hidden"
                                  accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.csv"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) {
                                      handleUploadFileForClause(item.clauseNumber, file);
                                      e.target.value = "";
                                    }
                                  }}
                                />
                                <label
                                  htmlFor={`file-upload-${item.clauseNumber}`}
                                  className="w-full px-2.5 py-1.5 rounded-xl border border-dashed border-slate-300 hover:border-[#E03131] bg-slate-50/80 hover:bg-red-50/40 text-slate-700 hover:text-[#E03131] text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all shadow-2xs"
                                  title="อัพโหลดหลักฐานเพิ่มเติมสำหรับข้อกำหนดนี้"
                                >
                                  <Upload size={12} className="shrink-0" />
                                  <span>+ อัพโหลดหลักฐานข้อนี้</span>
                                </label>
                                <div className="text-[9.5px] text-slate-400 text-center font-mono mt-0.5">
                                  PDF, Word, Excel, JPG, PNG, CSV
                                </div>

                                {/* Uploaded files */}
                                {uploadedEvidences[item.clauseNumber]?.length > 0 && (
                                  <div className="mt-2 space-y-1.5">
                                    <div className="text-[10px] font-bold text-slate-500 flex items-center justify-between">
                                      <span>ไฟล์ที่อัพโหลด ({uploadedEvidences[item.clauseNumber].length})</span>
                                    </div>
                                    {uploadedEvidences[item.clauseNumber].map((doc) => (
                                      <div
                                        key={doc.id}
                                        className="p-2 rounded-xl bg-white border border-slate-200 shadow-2xs flex items-center justify-between gap-2 text-xs"
                                      >
                                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase shrink-0 ${
                                            doc.fileType === "pdf" ? "bg-red-100 text-red-700 border border-red-200" :
                                            doc.fileType === "excel" ? "bg-emerald-100 text-emerald-700 border border-emerald-200" :
                                            doc.fileType === "word" ? "bg-blue-100 text-blue-700 border border-blue-200" :
                                            doc.fileType === "csv" ? "bg-amber-100 text-amber-700 border border-amber-200" :
                                            "bg-purple-100 text-purple-700 border border-purple-200"
                                          }`}>
                                            {doc.fileType}
                                          </span>
                                          <span className="truncate font-medium text-slate-800 text-[11px]" title={doc.fileName}>
                                            {doc.fileName}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                          <button
                                            type="button"
                                            onClick={() => setPreviewFile(doc)}
                                            className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[10.5px] flex items-center gap-1 cursor-pointer transition-colors"
                                          >
                                            <Eye size={11} />
                                            <span>ดูไฟล์</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleDeleteUploadedFile(item.clauseNumber, doc.id)}
                                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors"
                                            title="ลบไฟล์"
                                          >
                                            <Trash2 size={12} />
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Footer Note */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-500 flex items-start gap-2 leading-relaxed">
            <Info size={16} className="text-blue-500 shrink-0 mt-0.5" />
            <div>
              <strong className="text-slate-700">หมายเหตุการประเมิน:</strong> ตารางนี้ทำการเทียบเคียงข้อกำหนดมาตรฐานสากล ISO 9001:2015 เข้ากับหลักฐานดิจิทัลจริงและเอกสารแนบในระบบ CC System ทั้งหมด
              ท่านสามารถคลิกที่ปุ่ม <span className="font-bold text-[#E03131]">ไปยังเนื้อหา 🎯</span> เพื่อกระโดดตรงไปยังเนื้อหาที่ต้องการได้ทันที หรือกดอัพโหลดหลักฐานเพิ่มเติมในแต่ละข้อกำหนด
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 6: 6. ผู้มีส่วนได้ส่วนเสีย (STAKEHOLDERS REPORT & VOC)                */}
      {/* ========================================================================= */}
      {activeTab === "stakeholders" && (
        <div className="space-y-6">
          <StakeholdersReportDetail />
        </div>
      )}

      {/* ========================================================================= */}
      {/* PREVIEW MODAL FOR UPLOADED EVIDENCE FILE                                  */}
      {/* ========================================================================= */}
      {previewFile && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-premium-fade">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/80">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-2xl bg-red-50 text-[#E03131] flex items-center justify-center shrink-0 border border-red-100">
                  {previewFile.fileType === "image" ? (
                    <Eye size={18} />
                  ) : previewFile.fileType === "pdf" ? (
                    <FileText size={18} />
                  ) : (
                    <FileSpreadsheet size={18} />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-slate-200 text-slate-700">
                      ข้อ {previewFile.clauseNumber}
                    </span>
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-red-100 text-[#E03131] uppercase">
                      {previewFile.fileType}
                    </span>
                    <span className="text-xs text-slate-400 font-mono">
                      {previewFile.fileSize} • {previewFile.uploadedAt}
                    </span>
                  </div>
                  <h4 className="text-sm sm:text-base font-black text-slate-900 truncate mt-0.5" title={previewFile.fileName}>
                    {previewFile.fileName}
                  </h4>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={previewFile.fileData}
                  download={previewFile.fileName}
                  className="px-3 py-1.5 rounded-xl bg-[#0F9D58] hover:bg-[#0B8043] text-white text-xs font-bold inline-flex items-center gap-1 shadow-xs cursor-pointer active:scale-95 transition-all"
                  title="ดาวน์โหลดไฟล์ลงเครื่อง"
                >
                  <Download size={13} />
                  <span className="hidden sm:inline">ดาวน์โหลด</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewFile(null)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors"
                  title="ปิดหน้าต่าง"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Modal Content */}
            <div className="p-4 sm:p-6 overflow-y-auto flex-1 bg-slate-50/50 flex flex-col items-center justify-center min-h-[350px]">
              {previewFile.fileType === "image" ? (
                <div className="w-full flex flex-col items-center justify-center">
                  <img
                    src={previewFile.fileData}
                    alt={previewFile.fileName}
                    className="max-h-[68vh] w-auto max-w-full rounded-2xl object-contain shadow-md border border-slate-200"
                  />
                </div>
              ) : previewFile.fileType === "pdf" ? (
                <div className="w-full h-[68vh] rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-white">
                  <iframe
                    src={previewFile.fileData}
                    title={previewFile.fileName}
                    className="w-full h-full border-0"
                  />
                </div>
              ) : (
                <div className="max-w-md w-full p-6 sm:p-8 bg-white rounded-3xl border border-slate-200 text-center space-y-4 shadow-sm">
                  <div className="w-16 h-16 rounded-3xl bg-slate-100 text-slate-700 mx-auto flex items-center justify-center border border-slate-200">
                    <FileSpreadsheet size={32} />
                  </div>
                  <div>
                    <h5 className="text-base font-black text-slate-900 break-words">{previewFile.fileName}</h5>
                    <p className="text-xs text-slate-500 mt-1">
                      ขนาดไฟล์ {previewFile.fileSize} • ประเภท {previewFile.fileType.toUpperCase()}
                    </p>
                  </div>
                  <div className="p-3 bg-amber-50 rounded-2xl border border-amber-200 text-xs text-amber-900 leading-relaxed text-left">
                    💡 <strong>คำแนะนำ:</strong> ไฟล์ตระกูล Word (.doc, .docx), Excel (.xls, .xlsx) หรือ CSV สามารถดาวน์โหลดและเปิดดูได้ทันทีด้วยโปรแกรมในเครื่องของท่าน
                  </div>
                  <a
                    href={previewFile.fileData}
                    download={previewFile.fileName}
                    className="w-full py-3 rounded-2xl bg-[#E03131] hover:bg-red-700 text-white font-bold text-xs inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-all active:scale-95"
                  >
                    <Download size={15} />
                    <span>ดาวน์โหลดเพื่อเปิดดูไฟล์นี้</span>
                  </a>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3.5 px-6 border-t border-slate-100 bg-white flex items-center justify-between text-xs text-slate-500">
              <span>หลักฐานข้อกำหนด ISO {previewFile.clauseNumber}</span>
              <button
                type="button"
                onClick={() => setPreviewFile(null)}
                className="text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                ปิดหน้าต่าง (Close)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
