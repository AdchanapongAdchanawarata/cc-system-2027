"use client";

import { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import CustomSelect from "./CustomSelect";
import ModernSelect, { ModernSelectOption } from "@/components/ModernSelect";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { 
  X, Download, Calendar, User, Users, Mail, Phone, Tag, Clock, 
  CheckCircle2, XCircle, MoreHorizontal, FileText, BarChart, Flame, 
  DollarSign, Briefcase, TrendingUp, Palette, Layers, Flag, ListChecks, 
  Ban, AlertCircle, Paperclip, Plus, Trash2, LifeBuoy, MapPin, Camera, 
  Check, Sparkles, PiggyBank, Star, MessageSquare, Minus, Building2,
  Landmark, Network, Globe, Link2, Copy, Loader2, ExternalLink, Newspaper,
  Lock, Unlock, RotateCcw, History, Eye, Target
} from "lucide-react";
import { getStandardPriceForTask, shouldInternalTaskSkipEmail, shouldSkipEmailForInProgress, shouldSkipEmailForCompleted, getLeadTimeForTask } from "@/utils/pricing";
import SatisfactionSurveyModal from "./SatisfactionSurveyModal";
import { getCurrentActor } from "@/utils/auditLogger";
import { OFFICIAL_STEP_TEAMS, getBriefTimeWindow } from "@/utils/teamAnalytics";
import { exportBriefToPdf } from "@/utils/briefPdfExport";
import { getTaskSurveyUrl } from "@/utils/surveyTokens";
import InProgressEmailModal from "./InProgressEmailModal";
import CompletedEmailModal from "./CompletedEmailModal";
import { downloadFileWithSaveDialog } from "@/utils/fileDownloader";
import { createClient } from "@/utils/supabase/client";
import StepQuotationModal, { StepQuotationData, formatCurrency } from "./StepQuotationModal";
import { getCloudJson, setCloudJson, CLOUD_KEYS } from "@/utils/cloudSyncService";
import { RSP_UNIVERSITIES, PressReleaseItem } from "./RspPressReport";
import { Assignee3DAvatarBadge } from "@/components/Assignee3DAvatarBadge";
import { isOperationalAssignee, ensureCoreOperationalAssignees, getAssigneeFallbackName, getHistoricalMemberName } from "@/utils/memberProfile";
import { isCcPmProject } from "@/utils/stats";
import { TaskRevisionEntry } from "@/utils/dataIntegrityGuard";
import {
  resolvePmRevenueSector,
  resolveTaskGoalMapping,
  PM_MILESTONE_STAGES,
  resolvePmProjectMilestone,
} from "@/config/goalFrameworkConfig";
import { computeTaskGoalBreakdown } from "@/utils/okrSettings";

const ALL_CATEGORIES_BY_UNIT: Record<string, { name: string; desc: string }[]> = {
  creative: [
    { name: "ออกแบบผลิตภัณฑ์", desc: "บริการออกแบบผลิตภัณฑ์เชิงสร้างสรรค์ (IDC)" },
    { name: "ออกแบบบรรจุภัณฑ์", desc: "บริการออกแบบบรรจุภัณฑ์เชิงพาณิชย์ (IDC)" },
    { name: "ออกแบบสื่อสิ่งพิมพ์", desc: "บริการออกแบบสื่อสิ่งพิมพ์ โปสเตอร์ แผ่นพับ (IDC)" },
    { name: "ออกแบบตราสัญลักษณ์", desc: "บริการออกแบบตราสัญลักษณ์ โลโก้แบรนด์ (IDC)" },
    { name: "ออกแบบอัตลักษณ์ ( CI )", desc: "บริการออกแบบอัตลักษณ์องค์กร Corporate Identity (IDC)" },
    { name: "Logo Design", desc: "ออกแบบตราสัญลักษณ์แบรนด์ พร้อมกำหนดสีและฟอนต์หลัก" },
    { name: "Key Visual (KV)", desc: "ออกแบบภาพสื่อสารหลัก (Mood & Tone) เพื่อใช้เป็นต้นแบบในการทำสื่ออื่นๆ ในแคมเปญ" },
    { name: "Print Poster / Flyer", desc: "ออกแบบใบปลิวหรือโปสเตอร์ 1 หน้า" },
    { name: "Brochure / Leaflet", desc: "ออกแบบแผ่นพับ 2-3 พับ (4-6 หน้า) จัดวางเนื้อหาและรูปภาพ" },
    { name: "Backdrop (ฉากหลัง)", desc: "ออกแบบภาพกราฟิกขนาดใหญ่สำหรับฉากหลังถ่ายรูปในอีเวนต์" },
    { name: "Book Layout (≤10 หน้า)", desc: "วางโครงสร้างหน้าและจัดอาร์ตเวิร์กเนื้อหาจำนวนไม่เกิน 10 หน้า" },
    { name: "Book Layout (≥10 หน้า)", desc: "วางโครงสร้างหน้าและจัดอาร์ตเวิร์กเนื้อหาจำนวนมากกว่า 10 หน้า" },
    { name: "Packaging (ครบวงจร)", desc: "ออกแบบโครงสร้างกล่อง/บรรจุภัณฑ์เชิงซ้อน พร้อมกราฟิกทุกด้าน" },
    { name: "Website Full Design", desc: "ออกแบบหน้าตาเว็บไซต์ (UI/UX) ทุกหน้า (ไม่รวมการเขียนโปรแกรม)" },
    { name: "Exhibition Design (Small)", desc: "ออกแบบบูธหรือนิทรรศการขนาดเล็ก (พื้นที่ ≥10 ตร.ม.)" },
    { name: "3D Render Visualization", desc: "ปั้นโมเดลและเรนเดอร์ภาพเสมือนจริง 3 มิติ (ราคาต่อภาพ)" },
    { name: "Signage Design (Small/Big)", desc: "ออกแบบป้ายบอกทางหรือป้ายโฆษณา (ขนาดเล็ก/ขนาดใหญ่)" },
    { name: "ถ่ายภาพผลิตภัณฑ์ (Product Photography)", desc: "ถ่ายภาพสินค้าในสตูดิโอ จัดแสง จัดองค์ประกอบ (Styling) และรีทัชภาพเพื่อใช้ในสื่อโฆษณา" },
    { name: "ถ่ายภาพบุคคล (Portrait Photography)", desc: "ถ่ายภาพผู้บริหารหรือพนักงานในสตูดิโอ เพื่อใช้ในงาน PR หรือ Profile องค์กร พร้อมบริการรีทัชผิวและแสง" },
    { name: "Product Design", desc: "ออกแบบผลิตภัณฑ์เชิงสร้างสรรค์" },
    { name: "อื่นๆ (Others)", desc: "งานออกแบบหรือบริการอื่นๆ นอกเหนือจากที่ระบุไว้" }
  ],
  content: [
    { name: "Boost Post เพื่อประชาสัมพันธ์", desc: "การโปรโมตโพสต์เพื่อเพิ่มการเข้าถึงกลุ่มเป้าหมาย" },
    { name: "Creative Content Idea", desc: "คิดธีม/ไอเดีย/ Event & Campaign" },
    { name: "ถ่ายทำวิดีโอสั้น โปรโมตการบริการ", desc: "ถ่ายทำคลิปวิดีโอเพื่อนำเสนอหรือแนะนำบริการ" },
    { name: "ถ่ายทำวิดีโอสั้น มีการสัมภาษณ์", desc: "ถ่ายทำคลิปวิดีโอในรูปแบบการสัมภาษณ์บุคคล" },
    { name: "ถ่ายทำวิดีโอสั้น Talk Spective", desc: "ถ่ายทำคลิปพูดคุยหรือแชร์มุมมองในประเด็นต่างๆ" },
    { name: "บทความสั้น + ภาพประกอบ", desc: "ความยาว 300 - 500 คำ (โพสต์โซเชียล)" },
    { name: "บทความยาว + ภาพประกอบ", desc: "ความยาว 800 - 1,200 คำ (บทความ SEO/Blog)" },
    { name: "Copywriting / Storytelling", desc: "การเขียนคำโฆษณาหรือการเล่าเรื่องเพื่อดึงดูดความสนใจ" },
    { name: "ตัดต่อคลิปสั้น (Short-form)", desc: "ความยาว 15 - 60 วินาที (TikTok/Reels)" },
    { name: "อื่นๆ (Others)", desc: "งานบริการคอนเทนต์อื่นๆ นอกเหนือจากที่ระบุไว้" }
  ],
  pr: [
    { name: "เขียนข่าว ( นอกเหนือจาก Task งาน )", desc: "งานเขียนข่าวประชาสัมพันธ์นอกเหนือจาก Task ปกติ (RSP)" },
    { name: "ข่าวการจัดกิจกรรม/โครงการ", desc: "ข่าวรายงานผลการจัดกิจกรรมหรือโครงการที่ได้รับงบประมาณจาก RSP North และ กปว." },
    { name: "ข่าวผู้บริหารเข้าร่วมกิจกรรมของกระทรวง อว.", desc: "ข่าวกิจกรรม/โครงการที่มีผู้บริหารของกระทรวง อว., สป.อว. และ กปว. เข้าร่วม" },
    { name: "ข่าวผู้บริหารกระทรวง อว. ลงพื้นที่ติดตามงาน หรือประชุม ที่เกี่ยวข้องกับเครือข่ายมหาวิทยาลัยฯ", desc: "ข่าวการลงพื้นที่ตรวจเยี่ยม ติดตามงาน หรือการประชุมร่วมกับเครือข่ายมหาวิทยาลัย" },
    { name: "ข่าวประชาสัมพันธ์ (โครงการที่รับสมัครจะต้องไม่เป็นโครงการที่ทำเหมือนกันทุกมหาวิทยาลัย)", desc: "ประชาสัมพันธ์การจัดกิจกรรม/โครงการที่ไม่ซ้ำซ้อนกับโครงการหลักของเครือข่าย" },
    { name: "ข่าวประชาสัมพันธ์บริการ", desc: "ประชาสัมพันธ์บริการห้องปฏิบัติการ โครงสร้างพื้นฐาน หรือบริการอุทยานวิทยาศาสตร์" },
    { name: "ข่าว Success case", desc: "กรณีศึกษาความสำเร็จ ผู้ประกอบการ ผลงานวิจัย หรือนวัตกรรมที่เกิดผลสัมฤทธิ์เด่นชัด" },
    { name: "ข่าวประชาสัมพันธ์บริการ (RSP)", desc: "ข่าวเครือข่าย RSP ภาคเหนือ" },
    { name: "ข่าวการประชาสัมพันธ์กิจกรรม/โครงการ (Pre PR)", desc: "การโปรโมทก่อนเริ่มงานหรือโครงการ" },
    { name: "ข่าวการจัดประชุม/อบรม/สัมมนา", desc: "ข่าวงานประชุม การอบรม หรือสัมมนา" },
    { name: "ข่าวเกี่ยวกับผู้บริหาร", desc: "ข่าวภารกิจหรือการแถลงของผู้บริหาร" },
    { name: "ข่าวการรับรางวัล", desc: "ข่าวความสำเร็จหรือการรับรางวัลต่างๆ" },
    { name: "ข่าวศึกษาดูงาน", desc: "ข่าวการต้อนรับคณะศึกษาดูงาน" },
    { name: "Press Release (ข่าวแจกสื่อมวลชน)", desc: "เขียนข่าวประชาสัมพันธ์ภาษาไทยเพื่อส่งสื่อ" },
    { name: "Media Management (ดูแลสื่อมวลชน)", desc: "เชิญสื่อ, ดูแลหน้างาน, จัดการค่าเดินทาง/เบี้ยเลี้ยงสื่อ" },
    { name: "Stage Management (จัดการเวที)", desc: "จัดคิวเวที, ลำดับผู้กล่าว, ดูแลความเรียบร้อยพิธีการ" },
    { name: "MOU / Event Coverage", desc: "ถ่ายภาพ + เขียนข่าวสั้น + โพสต์โซเชียล" },
    { name: "สนับสนุนการจัดกิจกรรม (Support Event)", desc: "งานสนับสนุนและบริการสื่อสารอื่นๆ" },
    { name: "อื่นๆ (Others)", desc: "งานประชาสัมพันธ์อื่นๆ นอกเหนือจากที่ระบุ" }
  ],
  internal: [
    { name: "ทำใบเสนอราคา", desc: "สร้างและออกเอกสารใบเสนอราคา (Quotation) ตามมาตรฐาน STeP CMU" },
    { name: "งานเอกสาร/การเงินโครงการ", desc: "ทำงานเอกสาร/การเงินโครงการที่เกี่ยวข้องกับการจัดซื้อจัดจ้าง" },
    { name: "งานขึ้นรูป Proposal / TOR", desc: "ทำงานเอกสาร กราฟิก ภาพประกอบ ไอเดียอื่นๆ เพื่อประกอบการเสนอโครงการ" },
    { name: "งาน Admin / STeP + RSP", desc: "งาน Admin จัดการข้อมูลหลังบ้าน Social Media ของ STeP และ RSP" },
    { name: "งาน Admin / Talk Spective", desc: "งาน Admin หลังบ้าน Social Media ของ Talk Spective" },
    { name: "เตรียมงาน VDO / STeP + RSP", desc: "เตรียมงาน สถานที่ ทำคอนเทนต์ VDO / STeP + RSP" },
    { name: "เตรียมงาน VDO / Talk Spective", desc: "เตรียมงาน สถานที่ ทำคอนเทนต์ VDO / Talk Spective" },
    { name: "บทความ / ภาพประกอบ ของ STeP + RSP", desc: "บทความ / ภาพประกอบ คอนเทนต์ PR ของ STeP + RSP" },
    { name: "บทความ / ภาพประกอบ ของ Talk Spective", desc: "บทความ / ภาพประกอบ คอนเทนต์ PR ของ Talk Spective" },
    { name: "งานให้คำปรึกษาเชิงสร้างสรรค์", desc: "งานให้คำปรึกษาที่เกี่ยวข้องกับงานสร้างสรรค์ ออกแบบ คอนเทนต์" },
    { name: "งานจัดทำ / แก้ไข Presentation", desc: "งานจัดทำ / แก้ไข สไลด์ Presentation" },
    { name: "งานวิทยากร", desc: "เป็นวิทยากรให้กับหน่วยงาน โครงการ กิจกรรมต่างๆ" },
    { name: "ดูแล / ประสานงานนักข่าว", desc: "ดูแลประสานงานนักข่าว เพื่อมาทำข่าวให้กับโครงการ กิจกรรม" },
    { name: "ประสานงานโครงการ", desc: "ช่วยประสานงานโครงการของคนภายในทีมและองค์กร นอกเหนือจาก Task ปกติ" },
    { name: "เขียนข่าว ( นอกเหนือจาก Task งาน )", desc: "เขียนข่าว ที่ได้รับมอบหมายนอกเหนือจาก Task งานที่มีอยู่เดิม" },
    { name: "เขียน Press Release ( นอกเหนือจาก Task งาน )", desc: "เขียน Press Release ที่ได้รับมอบหมายนอกเหนือจาก Task งาน" },
    { name: "ทำงานลงพื้นที่ / นอกสถานที่ ( นอกเหนือจาก Task งาน )", desc: "ทำงานลงพื้นที่ ที่นอกเหนือจาก Task งาน เช่น ถ่ายภาพนอกสถานที่" },
    { name: "ดูแล / ประสานงาน KOL INFLU", desc: "ดูแลประสานงาน KOL INFLU เพื่อมาทำข่าวให้กับโครงการ กิจกรรม" },
    { name: "ช่วยงาน Event", desc: "ช่วยงาน Event ในพื้นที่ / นอกพื้นที่ ของทีมและองค์กร" },
    { name: "เตรียมงานที่ Whoop Studio", desc: "เตรียมงาน ถ่ายภาพ คอนเทนต์ PR ที่ Whoop Studio" },
    { name: "ถ่ายภาพ ทำข่าว / ถ่ายวีดีโอ ( นอกเหนือจาก Task งาน )", desc: "ถ่ายภาพ ทำข่าว / ถ่ายวีดีโอ ที่อยู่นอกเหนือจาก Task งาน" },
    { name: "ติดตามผู้บริหาร ตามภารกิจขององค์กร ( นอกเหนือจาก Task งาน )", desc: "งานติดตามผู้บริหาร ตามภารกิจขององค์กร เช่น PR คอนเทนต์" },
    { name: "ตัดต่องาน VDO / Talk Spective", desc: "ตัดต่องาน ทำคอนเทนต์ VDO / Talk Spective" },
    { name: "ตัดต่องาน VDO / STeP + RSP", desc: "ตัดต่องาน ทำคอนเทนต์ VDO / STeP + RSP" },
    { name: "PM โครงการของ CC", desc: "PM โครงการของ CC ที่มีโค้ดมีเงินเข้า รายรับ ต้นทุน กำไร" },
    { name: "งานสนับสนุนและพัฒนาระบบไอที", desc: "งานบำรุงรักษาและแก้ไขปัญหาระบบไอที" },
    { name: "อื่นๆ (Others)", desc: "งานภายในอื่นๆ นอกเหนือจากที่ระบุ" }
  ]
};

type BriefDetailsModalProps = {
  brief: any;
  assignees: any[];
  taskCode: string;
  onUpdateField: (
    id: string,
    field: string,
    value: any,
    recordHistory?: boolean,
    bypassRevertCheck?: boolean,
    reason?: string
  ) => void | Promise<void>;
  onClose: () => void;
};

export default function BriefDetailsModal({ brief, assignees, taskCode, onUpdateField, onClose }: BriefDetailsModalProps) {
  if (!brief) return null;

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const currentActor = getCurrentActor();
  const effectiveRole = typeof window !== "undefined" ? (localStorage.getItem("cc_user_role") || currentActor.role || "assignee") : currentActor.role;
  const isNamedJobOrAdmin = currentActor.email.toLowerCase().includes("adchanapong") || currentActor.name.includes("จ๊อบ");
  const isAdmin = effectiveRole === "admin" || (isNamedJobOrAdmin && effectiveRole !== "assignee" && effectiveRole !== "viewer");

  // Filter operational assignees (exclude executives from being assigned to tasks, while guaranteeing all 12 core CC members)
  const operationalAssignees = useMemo(() => {
    return ensureCoreOperationalAssignees(assignees || []);
  }, [assignees]);

  const unit = (brief.unit || 'creative').toLowerCase();
  
  // Category resolution
  const currentCategory = 
    brief.details?.category || 
    brief.details?.type || 
    brief.details?.service || 
    brief.category || 
    "";

  // CRITICAL RULE: วันที่เผยแพร่ (publish_date) ใน form คือ วันเดดไลน์ใน task เสมอ ห้ามผิดพลาดเด็ดขาด!
  // Effective deadline resolution: prioritize brief.details?.publish_date ALWAYS over brief.deadline and fallback dates
  const effectiveDeadline = 
    brief.details?.publish_date || 
    brief.deadline || 
    brief.details?.usage_date || 
    (brief.details?.event_datetime ? brief.details.event_datetime.split(" ")[0] : null) ||
    brief.details?.delivery_date || 
    brief.details?.deadline ||
    (brief.created_at ? brief.created_at.slice(0, 10) : null) ||
    (brief.details?.submission_date || brief.details?.date || null) ||
    new Date().toISOString().slice(0, 10);

  // Auto-sync publish date or effective deadline to brief.deadline in database
  useEffect(() => {
    if (brief.details?.publish_date) {
      const pubDate = String(brief.details.publish_date).split(" ")[0].split("T")[0];
      const curDeadline = brief.deadline ? String(brief.deadline).split(" ")[0].split("T")[0] : "";
      if (curDeadline !== pubDate) {
        onUpdateField(brief.id, "deadline", pubDate);
      }
    } else if (!brief.deadline && effectiveDeadline) {
      onUpdateField(brief.id, "deadline", effectiveDeadline);
    }
  }, [brief.id, brief.deadline, brief.details?.publish_date, effectiveDeadline]);

  // Standard Price resolution from back-office pricing catalog
  const standardPrice = getStandardPriceForTask(unit, currentCategory, brief.project_name);

  const unitCategories = ALL_CATEGORIES_BY_UNIT[unit] || ALL_CATEGORIES_BY_UNIT.creative;
  const categoryOptions: ModernSelectOption[] = [
    ...(currentCategory && !unitCategories.some(c => c.name === currentCategory)
      ? [{ value: currentCategory, label: currentCategory, desc: "รายการที่ระบุไว้ก่อนหน้า" }]
      : []),
    ...unitCategories.map(c => ({
      value: c.name,
      label: c.name,
      desc: c.desc
    }))
  ];

  // Save Cost resolution:
  // 1. If explicitly set in task details (e.g. customized due to task complexity), use that value!
  // 2. Otherwise default to the back-office standard rate
  const currentSaveCost = 
    brief.details?.save_cost !== undefined && brief.details?.save_cost !== null
      ? Number(brief.details.save_cost)
      : (standardPrice !== null 
          ? standardPrice 
          : (Number(brief.details?.revenue) || Number(brief.details?.project_value) || 0));

  // Local state for smooth editing without losing focus or cursor position
  const [localSaveCost, setLocalSaveCost] = useState<string>(
    currentSaveCost !== undefined && currentSaveCost !== null ? currentSaveCost.toString() : ""
  );

  useEffect(() => {
    setLocalSaveCost(currentSaveCost !== undefined && currentSaveCost !== null ? currentSaveCost.toString() : "");
  }, [currentSaveCost]);

  // Auto-populate standard price ONLY if save_cost was never set in database
  useEffect(() => {
    if (standardPrice !== null && (brief.details?.save_cost === undefined || brief.details?.save_cost === null)) {
      onUpdateField(brief.id, 'details', {
        ...brief.details,
        save_cost: standardPrice,
        project_value: standardPrice.toString(),
        revenue: standardPrice,
        cost: 0,
        profit: standardPrice
      });
    }
  }, [standardPrice]);

  // Check if category is "Others"
  const isOthersCategory = 
    currentCategory.includes('อื่นๆ') ||
    currentCategory.toLowerCase().includes('other') ||
    brief.details?.category === 'Others' ||
    brief.details?.type === 'Others';

  const hasSaveCostValue = 
    (brief.details?.save_cost !== undefined && brief.details?.save_cost !== null && brief.details?.save_cost !== 0) ||
    (standardPrice !== null && standardPrice > 0);

  const [isPromptPriceOpen, setIsPromptPriceOpen] = useState<boolean>(Boolean(isOthersCategory && !hasSaveCostValue));
  const [promptSaveCost, setPromptSaveCost] = useState<string>(currentSaveCost ? currentSaveCost.toString() : "");
  const [showSatisfactionModal, setShowSatisfactionModal] = useState(false);
  const [surveyNotifySuccess, setSurveyNotifySuccess] = useState<string | null>(null);
  const [copiedSurvey, setCopiedSurvey] = useState(false);
  const [copiedTaskLink, setCopiedTaskLink] = useState(false);
  const [showInProgressEmailModal, setShowInProgressEmailModal] = useState(false);
  const [showCompletedEmailModal, setShowCompletedEmailModal] = useState(false);
  const [showQuotationModal, setShowQuotationModal] = useState(false);
  const [isCompletedTaskLocked, setIsCompletedTaskLocked] = useState<boolean>(brief.status === "completed");

  useEffect(() => {
    setIsCompletedTaskLocked(brief.status === "completed");
  }, [brief.id, brief.status]);

  const checkFinancialLock = (): boolean => {
    if (brief.status === "completed" && isCompletedTaskLocked) {
      const unlockNow = confirm(
        "🔒 ใบงานนี้ส่งมอบสำเร็จ (Completed) และถูกล็อกตัวเลขการเงิน/OKR ไว้เพื่อป้องกันรายงานย้อนหลังคลาดเคลื่อน\n\nคุณต้องการปลดล็อกชั่วคราวเพื่อแก้ไขข้อมูลใช่หรือไม่?"
      );
      if (unlockNow) {
        setIsCompletedTaskLocked(false);
        return true;
      }
      setLocalSaveCost(currentSaveCost.toString());
      return false;
    }
    return true;
  };

  const handleRollbackRevision = (rev: TaskRevisionEntry) => {
    if (!confirm(`⏪ ยืนยันการย้อนกลับข้อมูลใบงานไปเป็นเวอร์ชันเมื่อ ${new Date(rev.timestamp).toLocaleString("th-TH")} หรือไม่?`)) {
      return;
    }
    const snap = rev.snapshot;
    const restoredDetails: Record<string, any> = {
      ...brief.details,
      category: snap.category ?? brief.details?.category,
      organization: snap.organization ?? brief.details?.organization,
      team: snap.team ?? brief.details?.team,
      save_cost: snap.save_cost ?? brief.details?.save_cost,
      project_value: String(snap.save_cost ?? brief.details?.save_cost ?? 0),
      selected_okr: snap.selected_okr ?? brief.details?.selected_okr,
      okr_kr: snap.okr_kr ?? brief.details?.okr_kr,
      r_metrics: snap.r_metrics ?? brief.details?.r_metrics,
      assistants: snap.assistants ?? [],
    };
    if (snap.revenue !== undefined) restoredDetails.revenue = snap.revenue;
    if (snap.cost !== undefined) restoredDetails.cost = snap.cost;
    if (snap.profit !== undefined) restoredDetails.profit = snap.profit;

    if (snap.project_name && snap.project_name !== brief.project_name) {
      onUpdateField(brief.id, "project_name", snap.project_name);
    }
    if (snap.assignee_id !== undefined && snap.assignee_id !== brief.assignee_id) {
      onUpdateField(brief.id, "assignee_id", snap.assignee_id || "");
    }
    if (snap.deadline !== undefined && snap.deadline !== brief.deadline) {
      onUpdateField(brief.id, "deadline", snap.deadline);
    }
    if (snap.decision_maker && snap.decision_maker !== brief.decision_maker) {
      onUpdateField(brief.id, "decision_maker", snap.decision_maker);
    }
    if (Array.isArray(snap.okr_links)) {
      onUpdateField(brief.id, "okr_links", snap.okr_links);
    }
    onUpdateField(brief.id, "details", restoredDetails);
    if (snap.save_cost !== undefined) {
      setLocalSaveCost(String(snap.save_cost));
    }
    setSurveyNotifySuccess(`✅ ย้อนกลับข้อมูลใบงานเป็นเวอร์ชันเมื่อ ${new Date(rev.timestamp).toLocaleTimeString("th-TH")} เรียบร้อยแล้ว`);
    setTimeout(() => setSurveyNotifySuccess(null), 4000);
  };

  const handleConfirmInProgressModal = async (emailData: { to: string; cc: string[]; subject: string; body: string; from?: string; senderName?: string; assigneeId?: string }) => {
    const targetAssigneeId = emailData.assigneeId || brief.assignee_id;
    const now = new Date().toISOString();

    // Directly persist to Supabase to guarantee instantaneous consistency
    try {
      const supabase = createClient();
      await supabase.from("briefs").update({
        status: "in_progress",
        assignee_id: targetAssigneeId,
        in_progress_at: brief.in_progress_at || now,
        ...(emailData.to ? { requester_email: emailData.to } : {})
      }).eq("id", brief.id);
    } catch (dbErr) {
      console.error("Direct Supabase update error:", dbErr);
    }

    onUpdateField(brief.id, "status", "in_progress", true, true);
    if (targetAssigneeId) {
      onUpdateField(brief.id, "assignee_id", targetAssigneeId, true, true);
    }
    if (!brief.in_progress_at) {
      onUpdateField(brief.id, "in_progress_at", now, false, true);
    }
    if (emailData.to && emailData.to !== brief.requester_email) {
      onUpdateField(brief.id, "requester_email", emailData.to, false, true);
    }

    const assignee = assignees.find((a: any) => a.id === targetAssigneeId);
    try {
      await fetch('/api/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'kickoff_in_progress_email',
          briefId: brief.id,
          taskCode,
          projectName: brief.project_name,
          assigneeName: assignee?.name || 'ทีม CC',
          from: emailData.from,
          senderName: emailData.senderName,
          to: emailData.to,
          cc: emailData.cc,
          subject: emailData.subject,
          body: emailData.body,
        }),
      });
    } catch (err) {
      console.error('Failed to notify kickoff email:', err);
    }

    setShowInProgressEmailModal(false);
    setSurveyNotifySuccess(`⚡ เริ่มงานสำเร็จ! เปิดร่างอีเมลใน Gmail เรียบร้อยแล้ว (กรุณากด Send ในแท็บ Gmail เพื่อส่งจริง)`);
  };

  const handleCancelInProgressModal = () => {
    setShowInProgressEmailModal(false);
  };

  const handleConfirmCompletedModal = async (emailData: { to: string; cc: string[]; subject: string; body: string; from?: string; senderName?: string; assigneeId?: string }) => {
    const targetAssigneeId = emailData.assigneeId || brief.assignee_id;
    const now = new Date().toISOString();
    const existingDetails = brief.details || {};
    const updatedDetails = {
      ...existingDetails,
      survey_status: existingDetails.survey_status || 'sent',
      // Never inject fake 85.0 fallback - only preserve real survey rates if already evaluated
      ...(existingDetails.satisfaction_scores?.averagePercent ? { satisfaction_rate: existingDetails.satisfaction_scores.averagePercent } : {})
    };

    // Directly persist to Supabase to guarantee instantaneous consistency
    try {
      const supabase = createClient();
      await supabase.from("briefs").update({
        status: "completed",
        completed_at: now,
        details: updatedDetails,
        ...(targetAssigneeId ? { assignee_id: targetAssigneeId } : {}),
        ...(emailData.to ? { requester_email: emailData.to } : {})
      }).eq("id", brief.id);
    } catch (dbErr) {
      console.error("Direct Supabase completed update error:", dbErr);
    }

    onUpdateField(brief.id, "status", "completed", true, true);
    onUpdateField(brief.id, "completed_at", now, false, true);
    onUpdateField(brief.id, "details", updatedDetails, true, true);

    if (emailData.to && emailData.to !== brief.requester_email) {
      onUpdateField(brief.id, "requester_email", emailData.to, false, true);
    }

    const assignee = assignees.find((a: any) => a.id === targetAssigneeId);
    try {
      await fetch('/api/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'task_completed',
          briefId: brief.id,
          assigneeId: targetAssigneeId,
          taskCode,
          projectName: brief.project_name,
          assigneeName: assignee?.name || 'ทีม CC',
          requesterEmail: emailData.to,
          requesterName: brief.coordinator_nickname,
        }),
      });
    } catch (err) {
      console.error('Failed to notify completed email:', err);
    }

    setShowCompletedEmailModal(false);
    setSurveyNotifySuccess(`⚡ ส่งมอบงานสำเร็จ! เปิดร่างอีเมลแบบประเมินใน Gmail เรียบร้อยแล้ว (กรุณากด Send ในแท็บ Gmail เพื่อส่งจริง)`);
  };

  const handleCancelCompletedModal = () => {
    setShowCompletedEmailModal(false);
  };

  const handleCopySurveyLink = async () => {
    const url = getTaskSurveyUrl(brief.id, brief.assignee_id);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        throw new Error('Clipboard API unavailable');
      }
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = url;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopiedSurvey(true);
    setTimeout(() => setCopiedSurvey(false), 2500);
  };

  const handleCopyTaskLink = async () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const code = taskCode || brief.id || '';
    const url = `${origin}/track?id=${encodeURIComponent(code)}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        throw new Error('Clipboard API unavailable');
      }
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = url;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopiedTaskLink(true);
    setTimeout(() => setCopiedTaskLink(false), 2500);
  };

  const handleSavePromptFinancials = async () => {
    const val = Number(promptSaveCost) || 0;
    setLocalSaveCost(val.toString());
    await onUpdateField(brief.id, 'details', {
      ...brief.details,
      save_cost: val,
      project_value: val.toString(),
      revenue: val,
      cost: 0,
      profit: val
    });
    setIsPromptPriceOpen(false);
  };

  const handleSaveCostChange = (val: number) => {
    if (!checkFinancialLock()) return;
    setLocalSaveCost(val.toString());
    const isPM = isCcPmProject(brief) || currentCategory === "PM โครงการของ CC";
    const updates: any = {
      ...brief.details,
      save_cost: val,
      project_value: val.toString(),
    };
    if (isPM) {
      updates.revenue = val;
      updates.cost = Number(brief.details?.cost || 0);
      updates.profit = val - Number(brief.details?.cost || 0);
    }
    onUpdateField(brief.id, 'details', updates);
  };

  const handleCategoryChange = (val: string) => {
    if (!checkFinancialLock()) return;
    const std = getStandardPriceForTask(unit, val, brief.project_name);
    const isPM = val === "PM โครงการของ CC" || isCcPmProject({ ...brief, details: { ...brief.details, category: val } });
    const updates: any = {
      ...brief.details,
      category: val,
      type: val,
      service: val
    };
    if (std !== null) {
      updates.save_cost = std;
      updates.project_value = std.toString();
      if (isPM) {
        updates.revenue = std;
        updates.cost = Number(brief.details?.cost || 0);
        updates.profit = std - Number(brief.details?.cost || 0);
      }
    }
    onUpdateField(brief.id, 'details', updates);
  };

  const handleDownloadPDF = () => {
    exportBriefToPdf({
      brief,
      assignees,
      taskCode,
      currentCategory,
      currentSaveCost
    });
  };

  const hasAttachments = brief.details?.attachments && brief.details.attachments.length > 0;
  const [downloadingAttachmentIdx, setDownloadingAttachmentIdx] = useState<number | null>(null);

  // Task Age
  const getTaskAges = (b: any) => {
    const now = new Date().getTime();
    const created = new Date(b.created_at).getTime();
    const assignedTime = b.details?.assigned_at ? new Date(b.details.assigned_at).getTime() : null;
    const inProgress = b.in_progress_at ? new Date(b.in_progress_at).getTime() : null;
    const completed = b.completed_at ? new Date(b.completed_at).getTime() : null;
    const ONE_DAY = 1000 * 3600 * 24;

    const hasAssignee = Boolean(b.assignee_id && b.assignee_id.trim() !== '');

    let unassignedDays = 0;
    let pendingDays = 0;
    let inProgressDays = 0;

    if (!hasAssignee) {
      const unassignedEnd = inProgress || (b.status === 'cancelled' && completed ? completed : now);
      unassignedDays = Math.max(0, Math.floor((unassignedEnd - created) / ONE_DAY));
      pendingDays = 0;
    } else {
      if (assignedTime && assignedTime >= created) {
        unassignedDays = Math.max(0, Math.floor((assignedTime - created) / ONE_DAY));
        const pendingEnd = inProgress || (b.status === 'cancelled' && completed ? completed : now);
        pendingDays = Math.max(0, Math.floor((pendingEnd - assignedTime) / ONE_DAY));
      } else {
        unassignedDays = 0;
        const pendingEnd = inProgress || (b.status === 'cancelled' && completed ? completed : now);
        pendingDays = Math.max(0, Math.floor((pendingEnd - created) / ONE_DAY));
      }
    }

    if (inProgress) {
      const ipEnd = completed || (b.status === 'cancelled' && completed ? completed : now);
      inProgressDays = Math.max(0, Math.floor((ipEnd - inProgress) / ONE_DAY));
    }

    if (unassignedDays < 0) unassignedDays = 0;
    if (pendingDays < 0) pendingDays = 0;
    if (inProgressDays < 0) inProgressDays = 0;

    return { unassignedDays, pendingDays, inProgressDays };
  };
  const ages = getTaskAges(brief);
  const briefTimeWindow = getBriefTimeWindow(brief);

  // Helper to update a detail field
  const updateDetail = (key: string, val: any) => {
    onUpdateField(brief.id, 'details', {
      ...brief.details,
      [key]: val
    });
    // CRITICAL RULE: If publish_date is updated, ALWAYS sync to brief.deadline!
    if (key === 'publish_date') {
      const datePart = val ? (val.includes(" ") ? val.split(" ")[0] : val) : null;
      onUpdateField(brief.id, 'deadline', datePart || null);
    } else if (key === 'usage_date' || key === 'delivery_date' || key === 'event_datetime') {
      // Only sync other dates if there is NO publish_date set
      if (!brief.details?.publish_date) {
        const datePart = val ? (val.includes(" ") ? val.split(" ")[0] : val) : null;
        onUpdateField(brief.id, 'deadline', datePart || null);
      }
    }
  };

  const parseDateSafe = (dStr: any): Date | null => {
    if (!dStr) return null;
    const cleanStr = String(dStr).split(" - ")[0].split(" ถึง ")[0].trim();
    const d = new Date(cleanStr.includes(" ") ? cleanStr.replace(" ", "T") : cleanStr);
    return isNaN(d.getTime()) ? null : d;
  };

  // Helper row component
  const DetailRow = ({ 
    icon, 
    label, 
    value, 
    fieldKey, 
    placeholder = "-",
    isTextarea = false,
    rows = 2,
    isDate = false,
    showTimeSelect = false
  }: { 
    icon: React.ReactNode; 
    label: string; 
    value: any; 
    fieldKey: string; 
    placeholder?: string;
    isTextarea?: boolean;
    rows?: number;
    isDate?: boolean;
    showTimeSelect?: boolean;
  }) => {
    const match = label.match(/^(.+?)\s*\((.+?)\)$/);
    const thaiLabel = match ? match[1].trim() : label;
    const engLabel = match ? match[2].trim() : null;

    return (
      <tr className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 flex flex-col sm:table-row">
        <td className="px-3 sm:px-4 py-2.5 sm:py-3 w-full sm:w-1/3 sm:border-r border-slate-100 bg-slate-50/40 align-top">
          <div className="flex items-start gap-2.5 text-slate-600">
            <div className="shrink-0 mt-0.5">{icon}</div>
            <div className="flex flex-col min-w-0">
              <span className="font-bold text-xs text-slate-800 leading-snug">
                {thaiLabel}
              </span>
              {engLabel && (
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider leading-tight mt-0.5">
                  {engLabel}
                </span>
              )}
            </div>
          </div>
        </td>
      <td className="px-3 sm:px-3 py-2 w-full sm:w-2/3 align-top">
        {isDate ? (
          <div className="relative flex items-center">
            <DatePicker
              selected={parseDateSafe(value)}
              onChange={(date: Date | null) => {
                if (date) {
                  const tzOffset = date.getTimezoneOffset() * 60000;
                  const localISOTime = showTimeSelect 
                    ? (new Date(date.getTime() - tzOffset)).toISOString().replace("T", " ").substring(0, 16)
                    : (new Date(date.getTime() - tzOffset)).toISOString().split("T")[0];
                  updateDetail(fieldKey, localISOTime);
                } else {
                  updateDetail(fieldKey, "");
                }
              }}
              dateFormat={showTimeSelect ? "yyyy-MM-dd HH:mm" : "yyyy-MM-dd"}
              showTimeSelect={showTimeSelect}
              timeIntervals={15}
              isClearable
              placeholderText={placeholder === "-" ? "คลิกเพื่อเลือกวันที่..." : placeholder}
              popperClassName="z-[80] shadow-2xl"
              className="w-full text-sm font-medium text-slate-800 bg-transparent hover:bg-slate-100/80 focus:bg-white border border-transparent hover:border-slate-200 focus:border-primary rounded px-2.5 py-1.5 focus:outline-none cursor-pointer transition-colors"
            />
          </div>
        ) : isTextarea ? (
          <textarea
            className="w-full text-sm text-slate-800 bg-transparent border border-transparent hover:border-slate-200 focus:border-primary rounded px-2 py-1.5 focus:outline-none resize-y leading-relaxed"
            defaultValue={value || ""}
            placeholder={placeholder}
            rows={rows}
            onBlur={(e) => {
              if (e.target.value !== (value || "")) {
                updateDetail(fieldKey, e.target.value);
              }
            }}
          />
        ) : (
          <input
            type="text"
            className="w-full text-sm font-medium text-slate-800 bg-transparent border border-transparent hover:border-slate-200 focus:border-primary rounded px-2 py-1 focus:outline-none"
            defaultValue={value || ""}
            placeholder={placeholder}
            onBlur={(e) => {
              if (e.target.value !== (value || "")) {
                updateDetail(fieldKey, e.target.value);
              }
            }}
          />
        )}
      </td>
    </tr>
  );
};

  if (!mounted) return null;

  return createPortal(
    <div 
      className="fixed inset-0 bg-[#181a1c]/90 backdrop-blur-md z-[9999] flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div 
        className="bg-white w-full max-w-4xl max-h-[92vh] sm:max-h-[88vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200 relative z-10"
        onClick={(e) => e.stopPropagation()}
      >
        
        {/* Header - Minimal & Compact for Mobile */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 sm:px-6 py-2.5 sm:py-3.5 border-b border-slate-200 bg-white sticky top-0 z-20 shadow-xs">
          <div className="flex items-center justify-between w-full sm:w-auto gap-2">
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              {/* Task Code */}
              <span className="text-[11px] sm:text-xs font-mono font-bold px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full bg-slate-100 text-slate-800 border border-slate-300/80 shadow-2xs tracking-wide shrink-0">
                {taskCode}
              </span>

              {/* Unit Badge (Prominent & Clear) */}
              <span className={`text-[10px] sm:text-xs font-black px-2.5 py-0.5 sm:px-3.5 sm:py-1 rounded-full uppercase tracking-wider shadow-xs text-white shrink-0 ${
                unit === 'creative' ? 'bg-[#8b5cf6]' :
                unit === 'content' ? 'bg-[#ec4899]' :
                unit === 'pr' ? 'bg-[#1877F2]' :
                unit === 'internal' ? 'bg-[#27272a]' : 'bg-slate-600'
              }`}>
                {unit}
              </span>

              {/* Service / Category Badge */}
              {currentCategory && (
                <span className="text-[11px] sm:text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-300 shadow-2xs leading-tight inline-block max-w-[150px] sm:max-w-[220px] truncate" title={currentCategory}>
                  {currentCategory}
                </span>
              )}
            </div>

            {/* Mobile close button (top right) */}
            <button
              onClick={onClose}
              className="sm:hidden p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors cursor-pointer shrink-0 ml-1"
              title="ปิดหน้าต่าง"
            >
              <X size={18} />
            </button>
          </div>
          
          <div className="flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleCopyTaskLink}
              title="คัดลอกลิงก์ตรวจสอบสถานะและรายละเอียดงานนี้"
              className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-1 sm:py-1.5 text-xs font-semibold rounded-full transition-all border shadow-xs cursor-pointer whitespace-nowrap shrink-0 ${
                copiedTaskLink
                  ? "bg-emerald-50 text-emerald-700 border-emerald-300 ring-2 ring-emerald-200"
                  : "text-slate-700 bg-white border-slate-200 hover:bg-slate-50"
              }`}
            >
              {copiedTaskLink ? (
                <>
                  <Check size={13} className="text-emerald-600 shrink-0" />
                  <span>คัดลอกลิงก์แล้ว!</span>
                </>
              ) : (
                <>
                  <Copy size={13} className="text-slate-500 shrink-0" />
                  <span>คัดลอกลิงก์งาน</span>
                </>
              )}
            </button>
            <button
              onClick={handleDownloadPDF}
              className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-1 sm:py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-full hover:bg-slate-50 transition-colors shadow-xs cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download size={13} className="shrink-0" /> 
              <span>Download PDF</span>
            </button>
            <button
              onClick={onClose}
              className="hidden sm:flex p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors cursor-pointer shrink-0"
              title="ปิดหน้าต่าง"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar bg-white">
          
          {/* Project Title */}
          <div>
            <textarea
              key={brief.id}
              ref={(el) => {
                if (el) {
                  el.style.height = "auto";
                  el.style.height = `${Math.max(48, el.scrollHeight)}px`;
                }
              }}
              className="w-full text-lg sm:text-xl font-bold text-slate-800 border border-slate-200/80 hover:border-slate-300 focus:border-primary rounded-xl p-3 focus:outline-none resize-none leading-relaxed transition-all shadow-2xs overflow-hidden"
              defaultValue={brief.project_name || ""}
              rows={1}
              placeholder="ชื่องาน / โครงการ"
              onInput={(e) => {
                const target = e.currentTarget;
                target.style.height = "auto";
                target.style.height = `${Math.max(48, target.scrollHeight)}px`;
              }}
              onBlur={(e) => {
                if (e.target.value !== brief.project_name) {
                  onUpdateField(brief.id, "project_name", e.target.value);
                }
              }}
            />
          </div>

          {/* IDC Design Consultation Details Card */}
          {brief.details?.idc_code && (
            <div className="bg-gradient-to-r from-orange-50/70 to-amber-50/50 border border-orange-200/80 rounded-2xl p-4.5 space-y-3 shadow-xs">
              <div className="flex items-center justify-between border-b border-orange-200/60 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="p-1.5 rounded-lg bg-orange-500 text-white shadow-2xs">
                    <Sparkles size={14} />
                  </span>
                  <div>
                    <h4 className="text-xs font-bold text-orange-950 uppercase tracking-wider font-mono">
                      งานขอรับคำปรึกษาด้านการออกแบบ (Innovation Design Center)
                    </h4>
                    <span className="text-[11px] font-mono font-bold text-orange-700">
                      รหัสคำขอ: {brief.details.idc_code}
                    </span>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-300 font-mono">
                  IDC Project
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div className="bg-white/80 p-2.5 rounded-xl border border-orange-100">
                  <span className="text-[10px] text-slate-500 block font-semibold">ผู้รับบริการ</span>
                  <span className="font-bold text-slate-800">{brief.details.client_name || brief.coordinator_nickname || "-"}</span>
                </div>
                <div className="bg-white/80 p-2.5 rounded-xl border border-orange-100">
                  <span className="text-[10px] text-slate-500 block font-semibold">สถานประกอบการ</span>
                  <span className="font-bold text-slate-800">{brief.details.company_name || "-"}</span>
                </div>
                <div className="bg-white/80 p-2.5 rounded-xl border border-orange-100">
                  <span className="text-[10px] text-slate-500 block font-semibold">ประเภทงานที่รับคำปรึกษา</span>
                  <span className="font-bold text-orange-700">{brief.details?.pm_work_category || brief.details?.service_label || brief.details?.service_main || brief.details?.service_category || "-"}</span>
                </div>
                <div className="bg-white/80 p-2.5 rounded-xl border border-orange-100">
                  <span className="text-[10px] text-slate-500 block font-semibold">จำนวนครั้ง / ชิ้นงาน</span>
                  <span className="font-bold text-slate-800">{brief.details.piece_count || 1} ครั้ง / ชิ้น</span>
                </div>
              </div>

              {(brief.details.phone || brief.details.email || brief.details.address || brief.details.tax_id) && (
                <div className="text-[11px] text-slate-600 bg-white/70 p-2.5 rounded-xl border border-orange-100/80 flex flex-wrap items-center gap-4">
                  {brief.details.phone && <span>📞 <strong>โทร:</strong> {brief.details.phone}</span>}
                  {brief.details.email && <span>✉️ <strong>อีเมล:</strong> {brief.details.email}</span>}
                  {brief.details.tax_id && <span>📋 <strong>Tax ID:</strong> {brief.details.tax_id}</span>}
                  {brief.details.address && <span className="w-full">📍 <strong>ที่อยู่:</strong> {brief.details.address}</span>}
                </div>
              )}
            </div>
          )}

          {/* Quotation Document Card (100% STeP CMU Quotation) */}
          {(brief.details?.quotation || currentCategory === "ทำใบเสนอราคา" || currentCategory === "ทำใบเสนราคา" || currentCategory.includes("ใบเสนอราคา") || currentCategory.includes("ใบเสนราคา") || (brief.project_name || "").includes("[Quotation]")) && (
            <div className="bg-gradient-to-r from-amber-500/10 via-orange-500/5 to-amber-500/10 border-2 border-amber-400 rounded-2xl p-4.5 space-y-3 shadow-xs animate-in fade-in">
              <div className="flex items-center justify-between border-b border-amber-200/80 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="p-1.5 rounded-lg bg-amber-500 text-white shadow-2xs">
                    <FileText size={16} />
                  </span>
                  <div>
                    <h4 className="text-xs font-bold text-amber-950 uppercase tracking-wider font-mono flex items-center gap-2">
                      <span>เอกสารใบเสนอราคา (Quotation / ใบเสนอราคา STeP CMU)</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">มาตรฐาน 100%</span>
                    </h4>
                    <span className="text-[11px] font-mono font-bold text-amber-700">
                      {brief.details?.quotation?.docId ? `เลขที่เอกสาร: ${brief.details.quotation.docId}` : "ยังไม่ได้ออกเลขที่เอกสาร (คลิกปุ่มด้านขวาเพื่อเปิดสร้าง)"}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowQuotationModal(true)}
                  className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95"
                >
                  <FileText size={13} />
                  <span>{brief.details?.quotation ? "📄 เปิดดู / แก้ไข / พิมพ์ใบเสนอราคา" : "➕ สร้างใบเสนอราคาใหม่"}</span>
                </button>
              </div>

              {brief.details?.quotation ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                    <div className="bg-white/80 p-2.5 rounded-xl border border-amber-200/60">
                      <span className="text-[10px] text-slate-500 block font-semibold">ลูกค้า / ผู้รับบริการ</span>
                      <span className="font-bold text-slate-800 truncate block">{brief.details.quotation.customerName || "-"}</span>
                    </div>
                    <div className="bg-white/80 p-2.5 rounded-xl border border-amber-200/60">
                      <span className="text-[10px] text-slate-500 block font-semibold">วันที่ออกเอกสาร</span>
                      <span className="font-bold text-slate-800 font-mono">{brief.details.quotation.docDate || "-"}</span>
                    </div>
                    <div className="bg-white/80 p-2.5 rounded-xl border border-amber-200/60">
                      <span className="text-[10px] text-slate-500 block font-semibold">จำนวนรายการบริการ</span>
                      <span className="font-bold text-slate-800 font-mono">{brief.details.quotation.items?.length || 0} รายการ</span>
                    </div>
                    <div className="bg-white/80 p-2.5 rounded-xl border border-amber-200/60">
                      <span className="text-[10px] text-slate-400 block font-semibold">ยอดรวมสุทธิ (บาท)</span>
                      <span className="font-bold text-amber-700 font-mono text-sm">
                        ฿{formatCurrency(
                          (brief.details.quotation.items || []).reduce((acc: number, it: any) => acc + (Number(it.quantity) || 0) * (Number(it.price) || 0), 0) - (Number(brief.details.quotation.discountAmount) || 0)
                        )}
                      </span>
                    </div>
                  </div>

                  {(brief.details.quotation.customerAddress || brief.details.quotation.customerTaxId || brief.details.quotation.customerPhone) && (
                    <div className="text-[11px] text-slate-600 bg-white/70 p-2.5 rounded-xl border border-amber-200/60 flex flex-wrap items-center gap-4">
                      {brief.details.quotation.customerTaxId && <span>📋 <strong>Tax ID:</strong> {brief.details.quotation.customerTaxId}</span>}
                      {brief.details.quotation.customerPhone && <span>📞 <strong>โทร:</strong> {brief.details.quotation.customerPhone}</span>}
                      {brief.details.quotation.customerAddress && <span className="w-full">📍 <strong>ที่อยู่:</strong> {brief.details.quotation.customerAddress}</span>}
                    </div>
                  )}
                </>
              ) : (
                <div className="text-xs text-amber-800 py-1 flex items-center justify-between">
                  <span>ยังไม่มีข้อมูลใบเสนอราคาสำหรับงานนี้ คุณสามารถกดปุ่ม "สร้างใบเสนอราคาใหม่" เพื่อออกเอกสารมาตรฐาน STeP CMU ได้ทันที</span>
                </div>
              )}
            </div>
          )}

          {/* Feature 1: Completed Task Financial & OKR Lock Banner */}
          {brief.status === "completed" && (
            <div
              className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all ${
                isCompletedTaskLocked
                  ? "bg-emerald-50/80 border-emerald-200/90 text-emerald-950"
                  : "bg-amber-50/90 border-amber-300 text-amber-950"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                    isCompletedTaskLocked ? "bg-emerald-600 text-white" : "bg-amber-500 text-white"
                  }`}
                >
                  {isCompletedTaskLocked ? <Lock size={15} /> : <Unlock size={15} />}
                </div>
                <div>
                  <div className="text-xs font-black flex items-center gap-1.5">
                    <span>
                      {isCompletedTaskLocked
                        ? "🔒 ล็อกตัวเลขการเงินและ OKR อัตโนมัติ (งานส่งมอบสำเร็จแล้ว)"
                        : "🔓 ปลดล็อกการแก้ไขชั่วคราว (กำลังแก้ไขงานที่ส่งมอบแล้ว)"}
                    </span>
                  </div>
                  <p className="text-[11px] opacity-80">
                    {isCompletedTaskLocked
                      ? "ป้องกันการเผลอแก้ไขค่า Save Cost, หมวดหมู่งาน หรือแท็ก OKR ย้อนหลัง"
                      : "ทุกการแก้ไขจะถูกบันทึก Snapshot อัตโนมัติในประวัติการแก้ไขด้านล่าง (สามารถย้อนกลับได้ใน 1 คลิก)"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsCompletedTaskLocked((prev) => !prev)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                  isCompletedTaskLocked
                    ? "bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300"
                    : "bg-amber-600 hover:bg-amber-700 text-white"
                }`}
              >
                {isCompletedTaskLocked ? (
                  <>
                    <Unlock size={13} />
                    <span>ปลดล็อกเพื่อแก้ไข</span>
                  </>
                ) : (
                  <>
                    <Lock size={13} />
                    <span>ล็อกกลับทันที</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* Top Metadata Grid: Staff & Owner */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
            
            {/* Left Box: CC Staff & Status */}
            <div className="bg-slate-50/70 p-4 rounded-2xl border border-slate-200/80 flex flex-col justify-between space-y-3.5 shadow-2xs">
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-3 flex items-center gap-1.5">
                  <User size={13} className="text-slate-500" /> CC Staff & Status
                </h3>
                
                <div className="space-y-3">
                  {/* Row 1: Assignee & Status (2 Columns, plenty of room for names and status labels) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1.5 font-semibold">Assignee (ผู้รับผิดชอบ)</label>
                      <CustomSelect
                        triggerClassName="w-full text-xs font-semibold bg-white border border-slate-200 rounded-full px-3.5 py-2 shadow-2xs hover:border-slate-300 transition-all h-[36px] flex items-center justify-between text-left"
                        placeholder="Unassigned"
                        value={brief.assignee_id || ""}
                        onChange={(val) => onUpdateField(brief.id, "assignee_id", val)}
                        renderValue={(val) => {
                          const matched = operationalAssignees.find((a: any) => a.id === val) || assignees.find((a: any) => a.id === val);
                          const resolvedName = matched?.name || getAssigneeFallbackName(val);
                          if (!resolvedName) {
                            const isDone = brief.status === "completed" || brief.status === "complete";
                            const histName = isDone ? getHistoricalMemberName(val, brief.details?.historical_owner_name) : null;
                            if (histName) {
                              return <span className="truncate text-slate-600">{histName}</span>;
                            }
                            return "Unassigned (รอมอบหมาย)";
                          }
                          return (
                            <div className="flex items-center gap-2 truncate">
                              <Assignee3DAvatarBadge name={resolvedName} size={20} showBorder />
                              <span className="truncate">{resolvedName}</span>
                            </div>
                          );
                        }}
                        options={[
                          { value: "", label: "Unassigned (รอมอบหมาย)" },
                          ...operationalAssignees.map((a: any) => ({ 
                            value: a.id, 
                            label: (
                              <div className="flex items-center gap-2">
                                <Assignee3DAvatarBadge name={a.name} size={20} showBorder />
                                <span>{a.name}</span>
                              </div>
                            )
                          }))
                        ]}
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1.5 font-semibold">สถานะงาน (Status)</label>
                      <CustomSelect
                        triggerClassName="w-full text-xs font-bold bg-white border border-slate-200 rounded-full px-3.5 py-2 shadow-2xs hover:border-slate-300 transition-all h-[36px] flex items-center justify-between text-left"
                        value={
                          !brief.assignee_id && (brief.status === 'pending' || brief.status === 'unassigned')
                            ? "unassigned"
                            : (brief.status || "pending")
                        }
                        onChange={(val) => {
                          if (val === "unassigned") {
                            onUpdateField(brief.id, "assignee_id", "");
                            onUpdateField(brief.id, "status", "pending");
                            setSurveyNotifySuccess("⚪ ย้ายงานไปสถานะ UNASSIGNED (รอมอบหมาย)");
                            return;
                          }

                          if (val === "pending") {
                            onUpdateField(brief.id, "status", "pending");
                            setSurveyNotifySuccess("⏳ เปลี่ยนสถานะเป็น TO-DO LIST (รอทำ)");
                            return;
                          }

                          if (val === "in_progress") {
                            if (!shouldSkipEmailForInProgress(brief)) {
                              setShowInProgressEmailModal(true);
                              return;
                            }
                            onUpdateField(brief.id, "status", "in_progress");
                            setSurveyNotifySuccess("⚡ เริ่มงาน IN PROGRESS (บันทึกข้อมูลงานภายใน ไม่ต้องส่งอีเมล)");
                            return;
                          }

                          if (val === "completed") {
                            if (!shouldSkipEmailForCompleted(brief)) {
                              setShowCompletedEmailModal(true);
                              return;
                            }
                            onUpdateField(brief.id, "status", "completed");
                            setSurveyNotifySuccess("✅ ส่งมอบงาน COMPLETED (บันทึกข้อมูลงานภายใน ไม่ต้องส่งอีเมล)");
                            return;
                          }

                          if (val === "cancelled") {
                            onUpdateField(brief.id, "status", "cancelled");
                            setSurveyNotifySuccess("❌ ยกเลิกงาน (CANCELLED)");
                            return;
                          }

                          onUpdateField(brief.id, "status", val);
                        }}
                        options={[
                          { value: "unassigned", label: "⚪ UNASSIGNED (รอมอบหมาย)" },
                          { value: "pending", label: "⏳ TO-DO LIST (รอทำ)" },
                          { value: "in_progress", label: "⚡ IN PROGRESS (กำลังทำ)" },
                          { value: "completed", label: "✅ COMPLETED (เสร็จสิ้น)" },
                          { value: "cancelled", label: "❌ CANCELLED (ยกเลิก)" }
                        ]}
                      />
                    </div>
                  </div>

                  {/* Row 2: Priority, Deadline (2 Columns - Symmetrical with Requester Card) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1.5 font-semibold">Priority (ความสำคัญ)</label>
                      <CustomSelect
                        triggerClassName="w-full text-xs font-semibold bg-white border border-slate-200 rounded-full px-3.5 py-2 shadow-2xs hover:border-slate-300 transition-all h-[36px] flex items-center justify-between text-left"
                        value={brief.priority || "Medium"}
                        onChange={(val) => onUpdateField(brief.id, "priority", val)}
                        options={[
                          { value: "High", label: "🔥 High" },
                          { value: "Medium", label: "⚡ Medium" },
                          { value: "Low", label: "☕ Low" }
                        ]}
                      />
                    </div>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <label className="text-[11px] text-slate-500 font-semibold">Deadline (กำหนดส่ง)</label>
                        {(() => {
                          const slaDays = getLeadTimeForTask(brief.unit, currentCategory, brief.project_name);
                          return (
                            <span 
                              className="text-[10px] text-slate-400 font-normal hover:text-slate-600 transition-colors" 
                              title={`ระยะเวลามาตรฐานสำหรับงานนี้คือ ${slaDays} วัน`}
                            >
                              มาตรฐาน {slaDays} วัน
                            </span>
                          );
                        })()}
                      </div>
                      <DatePicker
                        className="w-full text-xs font-semibold bg-white border border-slate-200 rounded-full px-3 py-2 text-center shadow-2xs hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-slate-800/10 transition-all h-[36px]"
                        selected={effectiveDeadline ? new Date(effectiveDeadline) : null}
                        onChange={(date: Date | null) => {
                          if (date) {
                            const tzOffset = date.getTimezoneOffset() * 60000;
                            const localISOTime = (new Date(date.getTime() - tzOffset)).toISOString().split("T")[0];
                            onUpdateField(brief.id, "deadline", localISOTime);
                            const updatedDetails: any = {
                              ...brief.details,
                              usage_date: localISOTime
                            };
                            if (brief.unit === 'pr') {
                              if (brief.details?.event_datetime && brief.details.event_datetime.includes(" ")) {
                                const timePart = brief.details.event_datetime.split(" ")[1];
                                updatedDetails.event_datetime = `${localISOTime} ${timePart}`;
                              } else {
                                updatedDetails.event_datetime = localISOTime;
                              }
                            }
                            onUpdateField(brief.id, "details", updatedDetails);
                          } else {
                            onUpdateField(brief.id, "deadline", null);
                          }
                        }}
                        dateFormat="yyyy-MM-dd"
                        placeholderText="Select date"
                      />
                      {(() => {
                        const slaDays = getLeadTimeForTask(brief.unit, currentCategory, brief.project_name);
                        if (!effectiveDeadline) return null;
                        const createdTime = brief.created_at ? new Date(brief.created_at).getTime() : Date.now();
                        const dueTime = new Date(effectiveDeadline).getTime();
                        const noticeDays = Math.ceil((dueTime - createdTime) / (1000 * 60 * 60 * 24));
                        const isSlaBreached = noticeDays >= 0 && noticeDays < slaDays;
                        if (isSlaBreached) {
                          return (
                            <div className="mt-1.5 text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-1 rounded-lg flex items-center gap-1">
                              <span>🚨</span>
                              <span>งานด่วน: สั่งล่วงหน้า {noticeDays} วัน (ระยะเวลามาตรฐานคือ {slaDays} วัน)</span>
                            </div>
                          );
                        }
                        return null;
                      })()}
                    </div>
                  </div>
                </div>
              </div>

              {/* Assistants Sub-section inside CC Staff */}
              <div className="pt-3 border-t border-slate-200/70 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Users size={13} className="text-slate-500 shrink-0" />
                    <span className="text-xs text-slate-700 font-bold truncate">ผู้ช่วยรับผิดชอบ (Assistants)</span>
                    {(() => {
                      const isPMProject = currentCategory === "PM โครงการของ CC" || brief.details?.category === "PM โครงการของ CC" || (brief.details?.category || "").includes("PM โครงการ") || brief.details?.project_code !== undefined || (brief.project_name || "").includes("PM โครงการ") || (brief.project_name || "").startsWith("[PM]");
                      if (!isPMProject) return null;
                      return (
                        <span 
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200/90 px-2 py-0.5 rounded-full shrink-0"
                          title="คิดสัดส่วนเงินจาก % กำไรสุทธิ (Profit) ของโครงการ"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                          คิดจาก % กำไร
                        </span>
                      );
                    })()}
                  </div>
                  <button 
                    type="button"
                    onClick={() => {
                      const currentAssistants = brief.details?.assistants || [];
                      onUpdateField(brief.id, 'details', {
                        ...brief.details,
                        assistants: [...currentAssistants, { assignee_id: '', percentage: 20 }]
                      });
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#e03131] hover:text-white bg-rose-50 hover:bg-[#e03131] border border-rose-200 hover:border-[#e03131] rounded-full transition-all cursor-pointer shadow-2xs shrink-0"
                  >
                    <Plus size={11} strokeWidth={2.5} className="shrink-0" />
                    <span>ขอผู้ช่วย</span>
                  </button>
                </div>

                {!(brief.details?.assistants && brief.details.assistants.length > 0) ? (
                  <div className="text-[11px] text-slate-400 italic py-1">
                    ไม่มีผู้ช่วย (กด "+ ขอผู้ช่วย" เพื่อแบ่งสัดส่วน % งาน)
                  </div>
                ) : (
                  <div className="space-y-1.5 pt-1">
                    {(() => {
                      const isPMProject = currentCategory === "PM โครงการของ CC" || brief.details?.category === "PM โครงการของ CC" || (brief.details?.category || "").includes("PM โครงการ") || brief.details?.project_code !== undefined || (brief.project_name || "").includes("PM โครงการ") || (brief.project_name || "").startsWith("[PM]");
                      const pmProfit = Number(brief.details?.profit !== undefined && brief.details?.profit !== null
                        ? brief.details.profit
                        : ((Number(brief.details?.revenue) || 0) - (Number(brief.details?.cost) || 0)));
                      const effectiveBaseVal = isPMProject ? pmProfit : currentSaveCost;

                      return (
                        <>
                          {(brief.details.assistants).map((assistant: any, index: number) => {
                            const assistantBaht = Math.round((effectiveBaseVal * (Number(assistant.percentage) || 0)) / 100);
                            return (
                              <div key={index} className="flex items-center gap-2 group">
                                <div className="flex-1 relative min-w-0">
                                  <CustomSelect 
                                    triggerClassName="w-full text-slate-700 font-medium bg-white border border-slate-200 rounded-full px-3 py-1 shadow-xs hover:border-slate-300 transition-colors truncate text-[12px] h-[32px] flex items-center justify-between"
                                    dropdownClassName="w-48 text-[12px]"
                                    placeholder="เลือกผู้ช่วย..."
                                    value={assistant.assignee_id || ""}
                                    renderValue={(val) => {
                                      const matched = operationalAssignees.find((a: any) => a.id === val) || assignees.find((a: any) => a.id === val);
                                      return (
                                        matched?.name ||
                                        getAssigneeFallbackName(val) ||
                                        getHistoricalMemberName(val, assistant.historical_name || assistant.name) ||
                                        "เลือกผู้ช่วย..."
                                      );
                                    }}
                                    onChange={(val) => {
                                      const newAssistants = [...(brief.details.assistants)];
                                      newAssistants[index].assignee_id = val;
                                      if (!Number(newAssistants[index].percentage) || Number(newAssistants[index].percentage) <= 0) {
                                        newAssistants[index].percentage = 20;
                                      }
                                      onUpdateField(brief.id, 'details', { ...brief.details, assistants: newAssistants });
                                    }}
                                    options={[
                                      { value: "", label: "เลือกผู้ช่วย..." },
                                      ...operationalAssignees
                                        .filter((a: any) => a.id !== brief.assignee_id && !brief.details.assistants.some((ast: any, i: number) => i !== index && ast.assignee_id === a.id))
                                        .map((a: any) => ({ value: a.id, label: a.name }))
                                    ]}
                                  />
                                </div>
                                <div className="w-[76px] relative flex items-center border border-slate-200 focus-within:border-slate-400 rounded-full bg-white shadow-xs transition-colors h-[32px] shrink-0 px-2">
                                  <input 
                                    type="number" 
                                    min="1" 
                                    max="100" 
                                    className="w-full bg-transparent pl-1 pr-4 py-0.5 text-[12px] text-center focus:outline-none font-semibold text-slate-700 font-mono no-spinner [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                    value={assistant.percentage === 0 ? '' : assistant.percentage}
                                    placeholder="20"
                                    onChange={(e) => {
                                      const newAssistants = [...(brief.details.assistants)];
                                      newAssistants[index].percentage = parseInt(e.target.value) || 0;
                                      onUpdateField(brief.id, 'details', { ...brief.details, assistants: newAssistants });
                                    }}
                                    onBlur={() => {
                                      const currentPct = Number(brief.details?.assistants?.[index]?.percentage) || 0;
                                      if (currentPct <= 0) {
                                        const newAssistants = [...(brief.details.assistants)];
                                        if (!newAssistants[index].assignee_id) {
                                          newAssistants.splice(index, 1);
                                        } else {
                                          newAssistants[index].percentage = 10;
                                        }
                                        onUpdateField(brief.id, 'details', { ...brief.details, assistants: newAssistants });
                                      }
                                    }}
                                  />
                                  <span className="absolute right-2.5 text-slate-400 text-[11px] pointer-events-none font-bold">%</span>
                                </div>
                                <div 
                                  className="text-[11px] font-mono font-semibold px-2.5 py-1 rounded-full shrink-0 min-w-[70px] text-right text-emerald-700 bg-emerald-50/80 border border-emerald-200/60 h-[32px] flex items-center justify-end"
                                  title={isPMProject ? "ส่วนแบ่งกำไร (Profit) ของผู้ช่วยท่านนี้" : "มูลค่า Save Cost ของผู้ช่วยท่านนี้"}
                                >
                                  ฿{assistantBaht.toLocaleString()}
                                </div>
                                <button 
                                  type="button"
                                  onClick={() => {
                                    const newAssistants = [...(brief.details.assistants)];
                                    newAssistants.splice(index, 1);
                                    onUpdateField(brief.id, 'details', { ...brief.details, assistants: newAssistants });
                                  }}
                                  className="text-slate-300 hover:text-rose-500 p-1.5 rounded-full hover:bg-rose-50 transition-colors cursor-pointer"
                                  title="ลบผู้ช่วย"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            );
                          })}
                          
                          {(() => {
                            const totalPercent = (brief.details?.assistants || []).reduce((sum: number, a: any) => sum + (Number(a.percentage) || 0), 0);
                            if (totalPercent > 100) {
                              return (
                                <div className="text-[11px] text-rose-500 flex items-center gap-1 mt-1 font-semibold bg-rose-50 px-3 py-1 rounded-full border border-rose-200">
                                  <AlertCircle size={12} /> สัดส่วนเกิน 100% (รวม {totalPercent}%)
                                </div>
                              );
                            }
                            if (totalPercent > 0) {
                              const ownerPct = Math.max(0, 100 - totalPercent);
                              const ownerBaht = Math.round((effectiveBaseVal * ownerPct) / 100);
                              const assistantBaht = Math.round((effectiveBaseVal * totalPercent) / 100);
                              return (
                                <div className="space-y-1 mt-1.5">
                                  <div className="text-[11px] text-slate-600 flex items-center justify-between px-3 py-1 bg-white rounded-full border border-slate-200/80 font-medium shadow-2xs">
                                    <span>
                                      งานหลัก: <strong className="text-slate-800 font-semibold">{ownerPct}%</strong> <span className="font-mono font-bold text-emerald-700">(฿{ownerBaht.toLocaleString()})</span>
                                    </span>
                                    <span className="text-slate-300">|</span>
                                    <span>
                                      ผู้ช่วยรวม: <strong className="text-slate-800 font-semibold">{totalPercent}%</strong> <span className="font-mono font-bold text-emerald-700">(฿{assistantBaht.toLocaleString()})</span>
                                    </span>
                                  </div>
                                </div>
                              );
                            }
                            return null;
                          })()}
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>
            </div>

            {/* Right Box: Requester / Owner */}
            <div className="bg-slate-50/70 p-4 rounded-2xl border border-slate-200/80 flex flex-col justify-between space-y-3.5 shadow-2xs">
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-3 flex items-center gap-1.5">
                  <Mail size={13} className="text-slate-500" /> Requester (ผู้สั่งงาน)
                </h3>

                <div className="space-y-3">
                  {/* Row 1: ผู้ประสานงาน & ทีมผู้สั่งงาน (2 Columns) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1.5 font-semibold">ผู้ประสานงาน (Name)</label>
                      <input
                        type="text"
                        className="w-full text-xs font-semibold bg-white border border-slate-200 rounded-full px-3.5 py-2 shadow-2xs hover:border-slate-300 focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-800/10 transition-all h-[36px]"
                        defaultValue={brief.coordinator_nickname || brief.requester_name || ""}
                        placeholder="ชื่อผู้สั่งงาน"
                        onBlur={(e) => {
                          if (e.target.value !== brief.coordinator_nickname) {
                            onUpdateField(brief.id, "coordinator_nickname", e.target.value);
                          }
                        }}
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1.5 font-semibold">ทีมผู้สั่งงาน (Team)</label>
                      {(() => {
                        const rawTeam = (brief.decision_maker || brief.details?.team || "").toString().trim();
                        const matched = OFFICIAL_STEP_TEAMS.find(t => 
                          t.abbr.toUpperCase() === rawTeam.toUpperCase() || 
                          rawTeam.toUpperCase().startsWith(t.abbr.toUpperCase() + " ") ||
                          rawTeam.toUpperCase().startsWith(t.abbr.toUpperCase() + "-") ||
                          t.th === rawTeam ||
                          rawTeam.includes(t.th)
                        );
                        const selectedValue = matched ? matched.abbr : rawTeam;
                        const teamSelectOptions = [
                          { value: "", label: "None (ไม่ระบุ)" },
                          ...OFFICIAL_STEP_TEAMS.map(team => ({
                            value: team.abbr,
                            label: `${team.abbr} - ${team.th}`,
                            desc: team.en
                          })),
                          ...(selectedValue && !OFFICIAL_STEP_TEAMS.some(t => t.abbr === selectedValue)
                            ? [{ value: selectedValue, label: selectedValue, desc: "ทีมผู้สั่งงานที่ระบุไว้" }]
                            : [])
                        ];

                        return (
                          <ModernSelect
                            className="w-full text-xs font-semibold bg-white border border-slate-200 rounded-full px-3.5 py-1.5 shadow-2xs hover:border-slate-300 transition-all h-[36px]"
                            placeholder="เลือกทีม..."
                            searchPlaceholder="ค้นหาชื่อทีม (เช่น CC, PITI, บริหาร, บ่มเพาะ)..."
                            value={selectedValue}
                            onChange={(val) => {
                              const isMain3 = ['creative', 'content', 'pr'].includes((brief.unit || '').toLowerCase());
                              const isNmco = val.toUpperCase().includes('NMCO');
                              const newOrg = isNmco ? 'RSP' : (isMain3 ? 'STeP' : (brief.details?.organization || 'STeP'));
                              const nextDetailsBase = {
                                ...brief.details,
                                team: val,
                                organization: newOrg,
                                ...(isNmco ? { organization_type: 'government', client_sector: 'government' } : {}),
                              };
                              const mapping = resolveTaskGoalMapping({
                                ...brief,
                                decision_maker: val,
                                details: nextDetailsBase,
                              });
                              onUpdateField(brief.id, "decision_maker", val);
                              onUpdateField(brief.id, "details", {
                                ...nextDetailsBase,
                                selected_okr: mapping.primaryTr,
                                okr_kr: mapping.primaryTr,
                                r_metrics: mapping.rCodes,
                                goal_mapping: {
                                  primary_tr: mapping.primaryTr,
                                  tr_codes: mapping.trCodes,
                                  r_codes: mapping.rCodes,
                                  kpi_codes: mapping.kpiCodes,
                                  is_pm_project: mapping.isPmProject,
                                  pm_sector: mapping.pmSector,
                                },
                              });
                              onUpdateField(brief.id, "okr_links", mapping.okrLinks);
                            }}
                            options={teamSelectOptions}
                            accentColor="orange"
                          />
                        );
                      })()}
                    </div>
                  </div>

                  {/* Row 2: เบอร์โทรศัพท์ & อีเมล (2 Columns) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1.5 font-semibold">เบอร์โทรศัพท์ (Phone)</label>
                      <input
                        type="text"
                        className="w-full text-xs font-semibold bg-white border border-slate-200 rounded-full px-3.5 py-2 shadow-2xs hover:border-slate-300 focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-800/10 transition-all h-[36px]"
                        defaultValue={brief.requester_phone || brief.details?.requester_phone || ""}
                        placeholder="08xxxxxxxx"
                        onBlur={(e) => {
                          onUpdateField(brief.id, "requester_phone", e.target.value);
                        }}
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1.5 font-semibold">อีเมล (Email)</label>
                      <input
                        type="email"
                        className="w-full text-xs font-semibold bg-white border border-slate-200 rounded-full px-3.5 py-2 shadow-2xs hover:border-slate-300 focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-800/10 transition-all h-[36px]"
                        defaultValue={brief.requester_email || ""}
                        placeholder="name@step.cmu.ac.th"
                        onBlur={(e) => {
                          onUpdateField(brief.id, "requester_email", e.target.value);
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Requester Organization / Contact info bar at bottom (balances with Assistants section) */}
              <div className="pt-3 border-t border-slate-200/70">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs text-slate-700 font-bold">
                    <Building2 size={13} className="text-slate-500" />
                    <span>สังกัดหน่วยงานผู้สั่งงาน</span>
                  </div>
                  <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-white text-slate-700 border border-slate-200 shadow-2xs">
                    {brief.details?.organization || 'STeP'}
                  </span>
                </div>
                <div className="mt-2 text-[11px] text-slate-400 flex items-center justify-between">
                  <span>ช่องทางส่งงาน / ประสานงาน:</span>
                  <span className="text-slate-600 font-medium truncate max-w-[200px]">
                    {brief.requester_email || brief.requester_phone || 'ระบบฟอร์มบรีฟ'}
                  </span>
                </div>
              </div>
            </div>

          </div>

          {/* Live Task-to-Goal Linkage Summary Card (KPI • TR01–TR03 • R01–R08 & Individual Attribution) */}
          {(() => {
            const taskGoal = computeTaskGoalBreakdown(brief);
            const ownerAssignee = assignees.find((a: any) => a.id === taskGoal.ownerAssigneeId);
            const ownerLabel =
              ownerAssignee?.name ||
              getAssigneeFallbackName(taskGoal.ownerAssigneeId || "") ||
              (taskGoal.bucket === "completed"
                ? getHistoricalMemberName(taskGoal.ownerAssigneeId, taskGoal.historicalOwnerName)
                : null) ||
              "ยังไม่ระบุผู้รับผิดชอบ";
            const bucketBadge =
              taskGoal.bucket === "completed"
                ? {
                    label: "✅ นับเข้ายอดสำเร็จจริง (Actual Achieved — Completed)",
                    cls: "bg-emerald-100 text-emerald-900 border-emerald-300",
                  }
                : taskGoal.bucket === "pipeline"
                ? {
                    label: "⏳ นับเข้ายอด Pipeline อยู่ระหว่างดำเนินงาน",
                    cls: "bg-indigo-100 text-indigo-900 border-indigo-300",
                  }
                : {
                    label: "🚫 ไม่นับรวมในเป้าหมาย (งานยกเลิก/ถูกลบ)",
                    cls: "bg-slate-200 text-slate-700 border-slate-300",
                  };

            return (
              <div className="bg-gradient-to-r from-slate-50 via-orange-50/30 to-emerald-50/30 rounded-2xl border border-slate-200/90 p-4 shadow-2xs space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="p-1.5 rounded-xl bg-[#E03131]/10 text-[#E03131] shrink-0">
                      <Target size={15} />
                    </span>
                    <div>
                      <h4 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5 flex-wrap">
                        <span>ความเชื่อมโยงเป้าหมายของใบงานนี้ (KPI • TR • R)</span>
                        <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700">
                          {taskGoal.sectorLabel}
                        </span>
                      </h4>
                    </div>
                  </div>
                  <span className={`text-[10.5px] font-bold px-2.5 py-1 rounded-full border shrink-0 self-start sm:self-auto ${bucketBadge.cls}`}>
                    {bucketBadge.label}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {taskGoal.rEntries.map((entry) => (
                    <div
                      key={entry.rCode}
                      className={`p-3 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-1.5 ${
                        taskGoal.rEntries.length === 1 ? "md:col-span-2" : ""
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono font-black text-[10.5px]">
                              {entry.trCode}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-orange-100 text-orange-800 border border-orange-200 font-mono font-black text-[10.5px]">
                              {entry.rCode}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200 font-mono font-bold text-[10px]">
                              {entry.kpiLabel}
                            </span>
                          </div>
                          <div className="text-xs font-bold text-slate-800 pt-0.5">
                            {entry.rName}
                          </div>
                        </div>
                        <div className="text-right font-mono shrink-0">
                          <div className="text-sm sm:text-base font-black text-emerald-700">
                            ฿{entry.amountBaht.toLocaleString()}
                          </div>
                          <div className="text-[10px] text-slate-400 font-sans">ยอดรวมเข้า {entry.rCode}</div>
                        </div>
                      </div>

                      <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap text-[11px] text-slate-600">
                        <span>
                          👤 ผู้รับผิดชอบหลัก: <strong className="text-slate-900">{ownerLabel}</strong> ({taskGoal.ownerPercentage}% = <strong className="font-mono text-emerald-700">฿{entry.ownerBaht.toLocaleString()}</strong>)
                        </span>
                        {entry.assistantBreakdown.length > 0 && (
                          <span className="text-slate-600">
                            🤝 ผู้ช่วย:{" "}
                            {entry.assistantBreakdown.map((ast, idx) => {
                              const astObj = assignees.find((a: any) => a.id === ast.assigneeId);
                              const astName =
                                astObj?.name ||
                                getAssigneeFallbackName(ast.assigneeId) ||
                                getHistoricalMemberName(ast.assigneeId, ast.historicalName) ||
                                "ผู้ช่วย";
                              return (
                                <span key={idx} className="mr-1.5">
                                  <strong className="text-slate-800">{astName}</strong> ({ast.percentage}% = <strong className="font-mono text-indigo-700">฿{ast.baht.toLocaleString()}</strong>)
                                </span>
                              );
                            })}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Toast Notification when Survey Email is Dispatched */}
          {surveyNotifySuccess && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-2.5 rounded-2xl text-xs font-semibold flex items-center justify-between shadow-2xs animate-in fade-in">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                <span>{surveyNotifySuccess}</span>
              </div>
              <button onClick={() => setSurveyNotifySuccess(null)} className="text-emerald-500 hover:text-emerald-800 p-1">
                <X size={14} />
              </button>
            </div>
          )}

          {/* Section: Satisfaction Evaluation (Only visible when task status is complete) */}
          {(brief.status === 'completed' || brief.status === 'complete') && (
            <div className="bg-gradient-to-r from-amber-50/90 via-orange-50/40 to-yellow-50/60 rounded-2xl border border-amber-200/90 p-4.5 shadow-sm space-y-3.5">
              {(() => {
                const hasEvaluated = Boolean(
                  brief.details?.survey_status === 'completed' || 
                  (brief.details?.satisfaction_scores?.averagePercent !== undefined && brief.details?.satisfaction_scores?.averagePercent !== null) ||
                  (brief.details?.satisfaction_scores && typeof brief.details.satisfaction_scores.accuracy === 'number')
                );
                
                const currentPercent = brief.details?.satisfaction_scores?.averagePercent ?? (brief.details?.satisfaction_rate ?? 85.0);

                if (!hasEvaluated) {
                  if (shouldInternalTaskSkipEmail(brief, 'completed')) {
                    return (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <span className="p-2.5 rounded-xl bg-slate-100 text-slate-700 shadow-2xs shrink-0 border border-slate-200">
                            <CheckCircle2 size={18} className="text-emerald-600" />
                          </span>
                          <div>
                            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                              บันทึกข้อมูลงานภายใน (Internal Task Record)
                              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-300 font-mono">
                                งานภายในไม่ต้องส่งอีเมล / ไม่ต้องทำแบบประเมิน
                              </span>
                            </h4>
                            <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                              งานประเภทนี้บันทึกเชิงข้อมูลในระบบโดยตรง เพื่อคำนวณ Workload & Save Cost เรียบร้อยแล้ว ไม่ต้องส่งอีเมลหรือทำแบบประเมินความพึงพอใจ
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className="p-2.5 rounded-xl bg-blue-600 text-white shadow-2xs shrink-0">
                          <Mail size={18} />
                        </span>
                        <div>
                          <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                            ผลการประเมินความพึงพอใจการให้บริการ
                            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-300 flex items-center gap-1 font-mono">
                              <Mail size={12} className="text-blue-600" /> ส่งแบบประเมินแล้ว
                            </span>
                          </h4>
                          <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                            ส่งแบบประเมินเข้าอีเมลผู้สั่งงาน ({brief.requester_email || 'ผู้สั่งงาน'}) เรียบร้อยแล้ว (คิดเกณฑ์มาตรฐาน {currentPercent}% ชั่วคราว)
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
                        <button
                          type="button"
                          onClick={() => setShowCompletedEmailModal(true)}
                          className="px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs bg-[#EA4335] hover:bg-[#d93025] text-white"
                          title="เปิดส่งแบบประเมินและแจ้งส่งมอบงานผ่าน Gmail (@step.cmu.ac.th)"
                        >
                          <Mail size={13} className="text-white" />
                          <span>เปิดส่งใน Gmail</span>
                        </button>

                        {isAdmin ? (
                          <button
                            type="button"
                            onClick={() => setShowSatisfactionModal(true)}
                            className="px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs bg-amber-500 hover:bg-amber-600 text-white"
                            title="บันทึกผลการประเมินความพึงพอใจ 5 มิติโดยตรง (เฉพาะ Admin)"
                          >
                            <Star size={13} className="text-white fill-white" />
                            <span>บันทึกผลประเมิน</span>
                          </button>
                        ) : (
                          <span
                            className="px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 bg-slate-100 text-slate-500 border border-slate-200 select-none"
                            title="เฉพาะผู้ดูแลระบบ (Admin) หรือผู้สั่งงานเท่านั้นที่สามารถประเมินผลได้"
                          >
                            <Lock size={12} className="text-slate-400" />
                            <span>เฉพาะ Admin ประเมินผล</span>
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={handleCopySurveyLink}
                          className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs border ${
                            copiedSurvey
                              ? "bg-emerald-50 text-emerald-700 border-emerald-300 scale-95"
                              : "bg-white hover:bg-blue-50 text-blue-700 border-blue-200 hover:border-blue-300"
                          }`}
                          title="คัดลอกลิงก์แบบประเมินสำหรับส่งให้ผู้สั่งงาน (PM) โดยตรงทาง LINE หรือช่องทางอื่น"
                        >
                          {copiedSurvey ? (
                            <>
                              <Check size={13} className="text-emerald-600 stroke-[3]" />
                              <span>คัดลอกลิงก์แล้ว!</span>
                            </>
                          ) : (
                            <>
                              <Link2 size={13} className="text-blue-600 stroke-[2.5]" />
                              <span>คัดลอกลิงก์</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-amber-200/60 pb-3">
                      <div className="flex items-center gap-2.5">
                        <span className="p-2 rounded-xl bg-amber-500 text-white shadow-2xs shrink-0">
                          <Star size={18} className="fill-white" />
                        </span>
                        <div>
                          <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                            ผลการประเมินความพึงพอใจการให้บริการ
                            <span className="text-xs font-black px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1 font-mono">
                              <CheckCircle2 size={12} className="text-emerald-600" /> ทำแบบประเมินแล้ว ({currentPercent}%)
                            </span>
                          </h4>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            ประเมินแล้วโดย {brief.details?.satisfaction_scores?.evaluatedBy || brief.requester_email || 'ผู้สั่งงาน'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowSatisfactionModal(true)}
                          className="px-3 py-1 rounded-full text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs bg-white hover:bg-amber-50 text-amber-800 border border-amber-300"
                          title={isAdmin ? "ดูหรือปรับปรุงผลการประเมินความพึงพอใจ (Admin)" : "ดูรายละเอียดผลการประเมินความพึงพอใจ (Assignee ดูได้อย่างเดียว)"}
                        >
                          {isAdmin ? (
                            <>
                              <Star size={12} className="text-amber-600 fill-amber-500" />
                              <span>ดู/แก้ไขผลประเมิน</span>
                            </>
                          ) : (
                            <>
                              <Eye size={12} className="text-amber-600" />
                              <span>ดูผลประเมิน</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Dimensions rating breakdown */}
                    {brief.details?.satisfaction_scores && (
                      <div className="space-y-2.5 pt-1">
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-xs">
                          <div className="bg-white p-2 rounded-xl border border-amber-100 shadow-2xs">
                            <div className="text-[10px] text-slate-400 font-semibold">1. ความถูกต้อง</div>
                            <div className="text-sm font-bold text-amber-700 font-mono mt-0.5">{brief.details.satisfaction_scores.accuracy || 5}/5 ⭐</div>
                          </div>
                          <div className="bg-white p-2 rounded-xl border border-amber-100 shadow-2xs">
                            <div className="text-[10px] text-slate-400 font-semibold">2. ตรงต่อเวลา</div>
                            <div className="text-sm font-bold text-amber-700 font-mono mt-0.5">{brief.details.satisfaction_scores.timeliness || 5}/5 ⭐</div>
                          </div>
                          <div className="bg-white p-2 rounded-xl border border-amber-100 shadow-2xs">
                            <div className="text-[10px] text-slate-400 font-semibold">3. คุณภาพงาน</div>
                            <div className="text-sm font-bold text-amber-700 font-mono mt-0.5">{brief.details.satisfaction_scores.quality || 5}/5 ⭐</div>
                          </div>
                          <div className="bg-white p-2 rounded-xl border border-amber-100 shadow-2xs">
                            <div className="text-[10px] text-slate-400 font-semibold">4. มนุษยสัมพันธ์</div>
                            <div className="text-sm font-bold text-amber-700 font-mono mt-0.5">{brief.details.satisfaction_scores.attentiveness || 5}/5 ⭐</div>
                          </div>
                          <div className="bg-white p-2 rounded-xl border border-amber-100 shadow-2xs">
                            <div className="text-[10px] text-slate-400 font-semibold">5. ความเป็นเจ้าของ</div>
                            <div className="text-sm font-bold text-amber-700 font-mono mt-0.5">{brief.details.satisfaction_scores.ownership || 5}/5 ⭐</div>
                          </div>
                        </div>

                        {(brief.details.satisfaction_scores.needs ||
                          brief.details.satisfaction_scores.expectations ||
                          brief.details.satisfaction_scores.suggestions ||
                          brief.details.satisfaction_scores.comment) && (
                          <div className="bg-white/90 p-3 rounded-xl border border-amber-200/70 text-xs space-y-2">
                            {brief.details.satisfaction_scores.needs && (
                              <div>
                                <span className="font-bold text-slate-700 text-[11px]">ความต้องการ (Needs): </span>
                                <span className="text-slate-600">{brief.details.satisfaction_scores.needs}</span>
                              </div>
                            )}
                            {brief.details.satisfaction_scores.expectations && (
                              <div>
                                <span className="font-bold text-slate-700 text-[11px]">ความคาดหวัง (Expectations): </span>
                                <span className="text-slate-600">{brief.details.satisfaction_scores.expectations}</span>
                              </div>
                            )}
                            {(brief.details.satisfaction_scores.suggestions || brief.details.satisfaction_scores.comment) && (
                              <div>
                                <div className="font-bold text-slate-700 flex items-center gap-1.5 mb-0.5 text-[11px]">
                                  <MessageSquare size={13} className="text-amber-600" />
                                  ข้อเสนอแนะอื่น ๆ (Suggestions):
                                </div>
                                <p className="text-slate-600 leading-relaxed italic">
                                  "{brief.details.satisfaction_scores.suggestions || brief.details.satisfaction_scores.comment}"
                                </p>
                              </div>
                            )}
                            {brief.details.satisfaction_scores.evaluatedBy && (
                              <div className="text-[10px] text-slate-400 pt-1 border-t border-amber-100 font-medium flex flex-wrap items-center gap-2">
                                <span>— ประเมินโดย: {brief.details.satisfaction_scores.evaluatedBy}</span>
                                {brief.details.satisfaction_scores.stakeholderRole && (
                                  <span>• กลุ่ม: {brief.details.satisfaction_scores.stakeholderRole}</span>
                                )}
                                {brief.details.satisfaction_scores.gender && (
                                  <span>• เพศ: {brief.details.satisfaction_scores.gender}</span>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {/* Section: Comprehensive Brief Scope & Fields */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-2">
                <FileText size={15} className="text-primary" /> รายละเอียดงานตามแบบฟอร์มบรีฟ ({unit.toUpperCase()})
              </span>
              <span className="text-[11px] text-slate-400">
                คลิกที่ข้อมูลเพื่อแก้ไขได้ทันที
              </span>
            </div>

            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                
                {/* 0. Category / Service (ประเภทงาน) Row */}
                <tr className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 bg-amber-50/20 flex flex-col sm:table-row">
                  <td className="px-3 sm:px-4 py-2.5 sm:py-3 w-full sm:w-1/3 sm:border-r border-slate-100 bg-slate-50/40 align-top">
                    <div className="flex items-start gap-2.5 text-slate-700">
                      <Layers size={14} className="text-amber-600 shrink-0 mt-0.5" />
                      <div className="flex flex-col min-w-0">
                        <span className="font-bold text-xs text-slate-800 leading-snug">ประเภทงาน</span>
                        <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider leading-tight mt-0.5">Service / Category</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 sm:px-4 py-2 sm:py-2.5 w-full sm:w-2/3">
                    <ModernSelect
                      className="w-full text-xs font-bold bg-white border border-amber-200 rounded-lg px-2.5 py-1.5 shadow-xs"
                      placeholder="เลือกประเภทงาน..."
                      searchPlaceholder="ค้นหาประเภทงาน..."
                      value={currentCategory}
                      onChange={(val) => handleCategoryChange(val)}
                      options={categoryOptions}
                      accentColor="orange"
                    />
                  </td>
                </tr>

                {/* 1. Organization (หน่วยงาน) Row */}
                <tr className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 bg-indigo-50/10 flex flex-col sm:table-row">
                  <td className="px-3 sm:px-4 py-2.5 sm:py-3 w-full sm:w-1/3 sm:border-r border-slate-100 bg-slate-50/40 align-top">
                    <div className="flex items-start gap-2.5 text-slate-700">
                      <Building2 size={14} className="text-indigo-600 shrink-0 mt-0.5" />
                      <div className="flex flex-col min-w-0">
                        <span className="font-bold text-xs text-slate-800 leading-snug">เป็นภาระงานของหน่วยงานใด</span>
                        <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider leading-tight mt-0.5">Organization / Affiliation</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 sm:px-4 py-2 sm:py-2.5 w-full sm:w-2/3">
                    {(() => {
                      const rawTeam = (brief.decision_maker || brief.details?.team || "").toString().trim().toUpperCase();
                      const isMain3Brief = ['creative', 'content', 'pr'].includes((unit || '').toLowerCase());
                      const defaultOrg = isMain3Brief ? (rawTeam === 'NMCO' ? 'RSP' : 'STeP') : (unit === 'internal' ? 'STeP' : 'Other');
                      const currentOrg = (brief.details?.organization || defaultOrg).toString().trim();
                      const currentSector = (brief.details?.client_sector || brief.details?.organization_type || '').toLowerCase();

                      // Resolve active organization key
                      let activeOrgKey = '';
                      if (currentOrg.toUpperCase() === 'STEP' || rawTeam === 'STEP') {
                        activeOrgKey = 'STeP';
                      } else if (currentOrg.toUpperCase() === 'CMU' || rawTeam === 'CMU') {
                        activeOrgKey = 'CMU';
                      } else if (currentOrg.toUpperCase() === 'RSP' || rawTeam === 'RSP' || rawTeam === 'NMCO') {
                        activeOrgKey = 'RSP';
                      } else if (currentOrg === 'ภาคเอกชน' || currentSector === 'private' || currentOrg.toLowerCase() === 'private') {
                        activeOrgKey = 'private';
                      } else if (currentOrg === 'ภาครัฐ' || currentSector === 'government' || currentOrg.toLowerCase() === 'government') {
                        activeOrgKey = 'government';
                      } else {
                        activeOrgKey = 'Other';
                      }

                      const isOtherSelected = activeOrgKey === 'Other';
                      const orgOptions = [
                        { 
                          key: "STeP", 
                          label: "STeP", 
                          tooltip: "STeP (อุทยานวิทยาศาสตร์ฯ มช.)",
                          icon: Building2,
                          activeClass: "bg-amber-500 text-white border-amber-600 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_2px_4px_rgba(245,158,11,0.25)] font-bold",
                          inactiveClass: "bg-zinc-100/90 text-zinc-700 border-zinc-300/80 hover:bg-zinc-200/80 hover:border-zinc-400 hover:text-zinc-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_2px_rgba(0,0,0,0.04)]",
                          inactiveColor: "text-amber-600"
                        },
                        { 
                          key: "CMU", 
                          label: "CMU", 
                          tooltip: "CMU (มหาวิทยาลัยเชียงใหม่)",
                          icon: Landmark,
                          activeClass: "bg-purple-600 text-white border-purple-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_2px_4px_rgba(147,51,234,0.25)] font-bold",
                          inactiveClass: "bg-zinc-100/90 text-zinc-700 border-zinc-300/80 hover:bg-zinc-200/80 hover:border-zinc-400 hover:text-zinc-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_2px_rgba(0,0,0,0.04)]",
                          inactiveColor: "text-purple-600"
                        },
                        { 
                          key: "RSP", 
                          label: "RSP", 
                          tooltip: "RSP (อุทยานวิทยาศาสตร์ภาคเหนือ)",
                          icon: Network,
                          activeClass: "bg-orange-500 text-white border-orange-600 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_2px_4px_rgba(249,115,22,0.25)] font-bold",
                          inactiveClass: "bg-zinc-100/90 text-zinc-700 border-zinc-300/80 hover:bg-zinc-200/80 hover:border-zinc-400 hover:text-zinc-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_2px_rgba(0,0,0,0.04)]",
                          inactiveColor: "text-orange-600"
                        },
                        { 
                          key: "private", 
                          label: "🏢 ภาคเอกชน", 
                          tooltip: "ภาคเอกชน / ผู้ประกอบการ / บริษัท",
                          icon: Building2,
                          activeClass: "bg-blue-600 text-white border-blue-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_2px_4px_rgba(37,99,235,0.25)] font-bold",
                          inactiveClass: "bg-zinc-100/90 text-zinc-700 border-zinc-300/80 hover:bg-zinc-200/80 hover:border-zinc-400 hover:text-zinc-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_2px_rgba(0,0,0,0.04)]",
                          inactiveColor: "text-blue-600"
                        },
                        { 
                          key: "government", 
                          label: "🏛️ ภาครัฐ", 
                          tooltip: "ภาครัฐ / สถาบันการศึกษา / หน่วยงานรัฐ",
                          icon: Landmark,
                          activeClass: "bg-emerald-600 text-white border-emerald-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_2px_4px_rgba(16,185,129,0.25)] font-bold",
                          inactiveClass: "bg-zinc-100/90 text-zinc-700 border-zinc-300/80 hover:bg-zinc-200/80 hover:border-zinc-400 hover:text-zinc-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_2px_rgba(0,0,0,0.04)]",
                          inactiveColor: "text-emerald-600"
                        },
                        { 
                          key: "Other", 
                          label: "อื่นๆ", 
                          tooltip: "องค์กรภายนอกอื่นๆ",
                          icon: Globe,
                          activeClass: "bg-zinc-700 text-white border-zinc-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_2px_4px_rgba(0,0,0,0.2)] font-bold",
                          inactiveClass: "bg-zinc-100/90 text-zinc-700 border-zinc-300/80 hover:bg-zinc-200/80 hover:border-zinc-400 hover:text-zinc-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_2px_rgba(0,0,0,0.04)]",
                          inactiveColor: "text-zinc-500"
                        }
                      ];
                      return (
                        <div className="flex flex-col gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            {orgOptions.map(item => {
                              const isMatch = item.key === activeOrgKey;
                              const Icon = item.icon;
                              return (
                                <button
                                  key={item.key}
                                  type="button"
                                  title={item.tooltip}
                                  onClick={() => {
                                    if (item.key === 'private') {
                                      const isPM = isCcPmProject(brief);
                                      onUpdateField(brief.id, 'details', {
                                        ...brief.details,
                                        organization: 'ภาคเอกชน',
                                        organization_type: 'private',
                                        client_sector: 'private',
                                        decision_maker: 'ภาคเอกชน',
                                        team: 'ภาคเอกชน',
                                        selected_okr: isPM ? 'TR01' : 'TR02',
                                        okr_kr: isPM ? 'TR01' : 'TR02',
                                        r_metrics: isPM ? ['R01', 'R06'] : ['R04']
                                      });
                                      onUpdateField(brief.id, 'okr_links', isPM ? ['TR01', 'R01', 'TR03', 'R06', 'KPI1', 'KPI14'] : ['TR02', 'R04', 'KPI5']);
                                    } else if (item.key === 'government') {
                                      const isPM = isCcPmProject(brief);
                                      onUpdateField(brief.id, 'details', {
                                        ...brief.details,
                                        organization: 'ภาครัฐ',
                                        organization_type: 'government',
                                        client_sector: 'government',
                                        decision_maker: 'ภาครัฐ',
                                        team: 'ภาครัฐ',
                                        selected_okr: isPM ? 'TR01' : 'TR02',
                                        okr_kr: isPM ? 'TR01' : 'TR02',
                                        r_metrics: isPM ? ['R02', 'R07'] : ['R04']
                                      });
                                      onUpdateField(brief.id, 'okr_links', isPM ? ['TR01', 'R02', 'TR03', 'R07', 'KPI2', 'KPI14'] : ['TR02', 'R04', 'KPI5']);
                                    } else if (item.key === 'Other') {
                                      onUpdateField(brief.id, 'details', {
                                        ...brief.details,
                                        organization: brief.details?.organization_other || 'อื่นๆ',
                                        organization_other: brief.details?.organization_other || '',
                                        selected_okr: 'TR02',
                                        okr_kr: 'TR02',
                                        r_metrics: ['R04']
                                      });
                                      onUpdateField(brief.id, 'okr_links', ['TR02', 'R04', 'KPI5']);
                                    } else if (item.key === 'CMU' || item.key === 'RSP') {
                                      const isPM = isCcPmProject(brief);
                                      const isCmu = item.key === 'CMU';
                                      const existingTeam = (brief.details?.team || brief.decision_maker || '').trim();
                                      const preservedTeam = existingTeam && existingTeam !== 'STeP' ? existingTeam : item.key;
                                      onUpdateField(brief.id, 'details', {
                                        ...brief.details,
                                        organization: item.key,
                                        organization_type: 'government',
                                        client_sector: isPM ? (isCmu ? 'cmu' : 'government') : 'government',
                                        decision_maker: preservedTeam,
                                        team: preservedTeam,
                                        selected_okr: isPM ? 'TR01' : 'TR02',
                                        okr_kr: isPM ? 'TR01' : 'TR02',
                                        r_metrics: isPM ? (isCmu ? ['R03', 'R08'] : ['R02', 'R07']) : ['R05']
                                      });
                                      onUpdateField(brief.id, 'decision_maker', preservedTeam);
                                      onUpdateField(
                                        brief.id,
                                        'okr_links',
                                        isPM
                                          ? isCmu
                                            ? ['TR01', 'R03', 'TR03', 'R08', 'KPI4', 'KPI14']
                                            : ['TR01', 'R02', 'TR03', 'R07', 'KPI2', 'KPI14']
                                          : ['TR02', 'R05', 'KPI5']
                                      );
                                    } else {
                                      // STeP -> Link to TR02 (Save Cost inside STeP), R04
                                      const existingTeam = (brief.details?.team || brief.decision_maker || '').trim();
                                      const preservedStepTeam = existingTeam && !['CMU', 'RSP', 'NMCO'].includes(existingTeam.toUpperCase()) ? existingTeam : 'STeP';
                                      onUpdateField(brief.id, 'details', {
                                        ...brief.details,
                                        organization: 'STeP',
                                        team: preservedStepTeam,
                                        selected_okr: 'TR02',
                                        okr_kr: 'TR02',
                                        r_metrics: ['R04']
                                      });
                                      onUpdateField(brief.id, 'decision_maker', preservedStepTeam);
                                      onUpdateField(brief.id, 'okr_links', ['TR02', 'R04', 'KPI5']);
                                    }
                                  }}
                                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs transition-all cursor-pointer border select-none active:scale-[0.97] ${
                                    isMatch
                                      ? item.activeClass
                                      : item.inactiveClass
                                  }`}
                                >
                                  <Icon size={13} className={isMatch ? "text-white shrink-0" : `${item.inactiveColor} shrink-0`} />
                                  <span className={isMatch ? "font-bold" : "font-semibold"}>{item.label}</span>
                                </button>
                              );
                            })}
                          </div>
                          {isOtherSelected && (
                            <input
                              type="text"
                              defaultValue={['OTHER', 'อื่นๆ', 'OTHERS'].includes(currentOrg.toUpperCase()) ? (brief.details?.organization_other || '') : currentOrg}
                              placeholder="ระบุชื่อหน่วยงานอื่นๆ (เช่น คณะ, สถาบัน หรือ หน่วยงานภายนอก)..."
                              onBlur={(e) => {
                                const val = e.target.value.trim();
                                const valUpper = val.toUpperCase();
                                const isExternalOrg =
                                  valUpper.includes('CMU') ||
                                  valUpper.includes('RSP') ||
                                  valUpper.includes('NMCO') ||
                                  valUpper.includes('มหาวิทยาลัยเชียงใหม่') ||
                                  valUpper.includes('มช.') ||
                                  valUpper.includes('อุทยานวิทยาศาสตร์ภูมิภาค');
                                const nextR = isExternalOrg ? ['R05'] : ['R04'];
                                onUpdateField(brief.id, 'details', {
                                  ...brief.details,
                                  organization: val || 'อื่นๆ',
                                  organization_other: val,
                                  selected_okr: 'TR02',
                                  okr_kr: 'TR02',
                                  r_metrics: nextR
                                });
                                onUpdateField(brief.id, 'okr_links', ['TR02', ...nextR, 'KPI5']);
                              }}
                              className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-slate-400"
                            />
                          )}

                          {/* Interactive TR / R Mapping Feedback Pill */}
                          {isCcPmProject(brief) ? (
                            <div className="mt-1 px-3 py-1.5 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200/90 dark:border-emerald-800/60 text-[11px] text-emerald-950 dark:text-emerald-200 flex items-center gap-2 animate-in fade-in duration-150">
                              <span className="px-1.5 py-0.5 rounded-md bg-emerald-600 text-white font-mono font-bold text-[9.5px] shrink-0">TR01 • TR03</span>
                              <span className="leading-tight">
                                โครงการบริการสร้างรายได้ (PM): เชื่อมโยงรายรับเข้า <strong>TR01 (R01–R03)</strong> และกำไรเข้า <strong>TR03 (R06–R08 • KPI 14)</strong> อัตโนมัติ
                              </span>
                            </div>
                          ) : activeOrgKey === 'CMU' || activeOrgKey === 'RSP' ? (
                            <div className="mt-1 px-3 py-1.5 rounded-xl bg-orange-50/90 dark:bg-orange-950/40 border border-orange-200/90 dark:border-orange-800/60 text-[11px] text-orange-950 dark:text-orange-200 flex items-center gap-2 animate-in fade-in duration-150">
                              <span className="px-1.5 py-0.5 rounded-md bg-orange-600 text-white font-mono font-bold text-[9.5px] shrink-0">TR02 • R05 • KPI 5</span>
                              <span className="leading-tight">
                                ภาระงาน ({activeOrgKey}): เชื่อมโยงมูลค่า Save Cost เข้าสู่ <strong>TR02 • R05 (รายจ่ายที่ลดลงภายใน CMU และ RSP)</strong> อัตโนมัติ
                              </span>
                            </div>
                          ) : (
                            <div className="mt-1 px-3 py-1.5 rounded-xl bg-slate-100/90 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-[11px] text-slate-800 dark:text-zinc-200 flex items-center gap-2 animate-in fade-in duration-150">
                              <span className="px-1.5 py-0.5 rounded-md bg-slate-700 text-white font-mono font-bold text-[9.5px] shrink-0">TR02 • R04 • KPI 5</span>
                              <span className="leading-tight">
                                ภาระงานภายในองค์กร (STeP): เชื่อมโยงมูลค่า Save Cost เข้าสู่ <strong>TR02 • R04 (รายจ่ายที่ลดลงภายใน STeP)</strong> อัตโนมัติ
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                </tr>

                {/* 2. DYNAMIC FIELDS BY UNIT */}
                {unit === 'creative' && (
                  <>
                    <DetailRow 
                      icon={<Calendar size={14} className="text-orange-500 shrink-0" />} 
                      label="วันที่ต้องการดราฟแรก (Draft Date)" 
                      value={brief.details?.draft_date} 
                      fieldKey="draft_date" 
                      isDate
                    />
                    <DetailRow 
                      icon={<Flame size={14} className="text-red-500 shrink-0" />} 
                      label="วันที่ใช้งานจริง (Usage Date)" 
                      value={brief.details?.usage_date} 
                      fieldKey="usage_date" 
                      isDate
                    />
                    <DetailRow 
                      icon={<Flag size={14} className="text-orange-500 shrink-0" />} 
                      label="วัตถุประสงค์ (Objective)" 
                      value={brief.details?.objective} 
                      fieldKey="objective" 
                      isTextarea
                    />
                    <DetailRow 
                      icon={<Users size={14} className="text-blue-500 shrink-0" />} 
                      label="กลุ่มเป้าหมาย (Target Audience)" 
                      value={brief.details?.target_audience} 
                      fieldKey="target_audience" 
                    />
                    <DetailRow 
                      icon={<FileText size={14} className="text-amber-500 shrink-0" />} 
                      label="ข้อความ / เนื้อหาที่จะใส่ในงาน (Content Text)" 
                      value={brief.details?.content_text || brief.details?.notes || ""} 
                      fieldKey="content_text" 
                      isTextarea
                      rows={3}
                    />
                    <DetailRow 
                      icon={<Palette size={14} className="text-pink-500 shrink-0" />} 
                      label="โทนสีที่ต้องการ (Colors)" 
                      value={brief.details?.colors} 
                      fieldKey="colors" 
                    />
                    <DetailRow 
                      icon={<ListChecks size={14} className="text-emerald-500 shrink-0" />} 
                      label="สิ่งที่ต้องมีในงาน (Must Haves)" 
                      value={brief.details?.must_haves} 
                      fieldKey="must_haves" 
                    />
                    <DetailRow 
                      icon={<Ban size={14} className="text-rose-500 shrink-0" />} 
                      label="สิ่งที่ไม่ต้องการ / ห้ามมี (Must Not Haves)" 
                      value={brief.details?.must_not_haves} 
                      fieldKey="must_not_haves" 
                    />
                  </>
                )}

                {unit === 'content' && (
                  <>
                    <DetailRow 
                      icon={<Calendar size={14} className="text-red-500 shrink-0" />} 
                      label="กำหนดการเผยแพร่ผลงาน (Publish Date)" 
                      value={brief.details?.publish_date} 
                      fieldKey="publish_date" 
                      isDate
                    />
                    <DetailRow 
                      icon={<FileText size={14} className="text-amber-500 shrink-0" />} 
                      label="รายละเอียดงานโดยสังเขป (Content Details)" 
                      value={brief.details?.details || brief.details?.description || ""} 
                      fieldKey="details" 
                      isTextarea
                      rows={4}
                    />
                  </>
                )}

                {unit === 'pr' && (
                  <>
                    <tr className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 flex flex-col sm:table-row">
                      <td className="px-3 sm:px-4 py-2.5 sm:py-3 w-full sm:w-1/3 sm:border-r border-slate-100 bg-slate-50/40 align-top">
                        <div className="flex items-start gap-2.5 text-slate-600">
                          <Clock size={14} className="text-indigo-500 shrink-0 mt-0.5" />
                          <div className="flex flex-col min-w-0">
                            <span className="font-bold text-xs text-slate-800 leading-snug">วันและเวลาจัดกิจกรรม</span>
                            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider leading-tight mt-0.5">Event Date & Time</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 sm:px-3 py-2 w-full sm:w-2/3 align-top">
                        <div className="flex flex-col sm:flex-row items-center gap-2">
                          <div className="w-full sm:w-1/2 flex items-center gap-1.5">
                            <span className="text-[11px] text-slate-400 font-semibold shrink-0">เริ่ม:</span>
                            <DatePicker
                              selected={parseDateSafe(brief.details?.event_start || (brief.details?.event_datetime ? brief.details.event_datetime.split(" ถึง ")[0] : ""))}
                              onChange={(date: Date | null) => {
                                const startStr = date 
                                  ? (new Date(date.getTime() - date.getTimezoneOffset() * 60000)).toISOString().replace("T", " ").substring(0, 16)
                                  : "";
                                const endStr = brief.details?.event_end || (brief.details?.event_datetime && brief.details.event_datetime.includes(" ถึง ") ? brief.details.event_datetime.split(" ถึง ")[1] : "");
                                const combined = endStr ? `${startStr} ถึง ${endStr}` : startStr;
                                onUpdateField(brief.id, 'details', {
                                  ...brief.details,
                                  event_start: startStr,
                                  event_end: endStr,
                                  event_datetime: combined,
                                  usage_date: startStr ? startStr.split(" ")[0] : brief.details?.usage_date
                                });
                                if (startStr) {
                                  onUpdateField(brief.id, 'deadline', startStr.split(" ")[0]);
                                }
                              }}
                              dateFormat="yyyy-MM-dd HH:mm"
                              showTimeSelect
                              timeIntervals={15}
                              isClearable
                              placeholderText="วันและเวลาเริ่มต้น..."
                              popperClassName="z-[80] shadow-2xl"
                              className="w-full text-xs font-semibold text-slate-800 bg-transparent hover:bg-slate-100/80 focus:bg-white border border-transparent hover:border-slate-200 focus:border-primary rounded px-2.5 py-1.5 focus:outline-none cursor-pointer transition-colors"
                            />
                          </div>
                          <div className="w-full sm:w-1/2 flex items-center gap-1.5">
                            <span className="text-[11px] text-slate-400 font-semibold shrink-0">ถึง:</span>
                            <DatePicker
                              selected={parseDateSafe(brief.details?.event_end || (brief.details?.event_datetime && brief.details.event_datetime.includes(" ถึง ") ? brief.details.event_datetime.split(" ถึง ")[1] : ""))}
                              onChange={(date: Date | null) => {
                                const endStr = date 
                                  ? (new Date(date.getTime() - date.getTimezoneOffset() * 60000)).toISOString().replace("T", " ").substring(0, 16)
                                  : "";
                                const startStr = brief.details?.event_start || (brief.details?.event_datetime ? brief.details.event_datetime.split(" ถึง ")[0] : "");
                                const combined = endStr ? `${startStr} ถึง ${endStr}` : startStr;
                                onUpdateField(brief.id, 'details', {
                                  ...brief.details,
                                  event_start: startStr,
                                  event_end: endStr,
                                  event_datetime: combined
                                });
                              }}
                              dateFormat="yyyy-MM-dd HH:mm"
                              showTimeSelect
                              timeIntervals={15}
                              isClearable
                              placeholderText="วันและเวลาสิ้นสุด..."
                              popperClassName="z-[80] shadow-2xl"
                              className="w-full text-xs font-semibold text-slate-800 bg-transparent hover:bg-slate-100/80 focus:bg-white border border-transparent hover:border-slate-200 focus:border-primary rounded px-2.5 py-1.5 focus:outline-none cursor-pointer transition-colors"
                            />
                          </div>
                        </div>
                      </td>
                    </tr>
                    <DetailRow 
                      icon={<Calendar size={14} className="text-red-500 shrink-0" />} 
                      label="วันที่เผยแพร่ข่าว (Publish Date)" 
                      value={brief.details?.publish_date} 
                      fieldKey="publish_date" 
                      isDate
                    />
                    <DetailRow 
                      icon={<MapPin size={14} className="text-emerald-500 shrink-0" />} 
                      label="สถานที่จัดงาน (Location)" 
                      value={brief.details?.location} 
                      fieldKey="location" 
                    />
                    <DetailRow 
                      icon={<Users size={14} className="text-purple-500 shrink-0" />} 
                      label="บุคคลสำคัญที่เกี่ยวข้อง (Key Persons)" 
                      value={brief.details?.key_persons} 
                      fieldKey="key_persons" 
                    />
                    <DetailRow 
                      icon={<Camera size={14} className="text-blue-500 shrink-0" />} 
                      label="แหล่งที่มาของภาพข่าว (Photo Source)" 
                      value={brief.details?.photo_source} 
                      fieldKey="photo_source" 
                    />
                    <DetailRow 
                      icon={<FileText size={14} className="text-amber-500 shrink-0" />} 
                      label="รายละเอียดกิจกรรมโดยสังเขป (Event Details)" 
                      value={brief.details?.details || brief.details?.description || ""} 
                      fieldKey="details" 
                      isTextarea
                      rows={3}
                    />
                  </>
                )}

                {unit === 'internal' && (
                  <>
                    <DetailRow 
                      icon={<FileText size={14} className="text-amber-500 shrink-0" />} 
                      label="รายละเอียดงานภายใน (Task Details)" 
                      value={brief.details?.details || brief.details?.description || ""} 
                      fieldKey="details" 
                      isTextarea
                      rows={3}
                    />

                    {/* RSP Press Release Extended Information (สำหรับงานเขียนข่าวประชาสัมพันธ์ RSP เครือข่าย) */}
                    {(() => {
                      const isRspTask = brief.details?.source === 'rsp_press_form' || 
                                        !!brief.details?.rsp_code || 
                                        (brief.project_name || '').includes('[RSP]') || 
                                        brief.details?.work_organization === 'RSP' ||
                                        brief.details?.internal_organization === 'RSP' ||
                                        brief.details?.university_id !== undefined ||
                                        brief.details?.news_url !== undefined;

                      if (!isRspTask) return null;

                      const uniId = brief.details?.university_id || 'cmu';
                      const matchedUni = RSP_UNIVERSITIES.find(u => u.id === uniId);
                      const uniName = matchedUni ? matchedUni.name : (brief.details?.university_name || brief.decision_maker || 'มหาวิทยาลัยเชียงใหม่');

                      return (
                        <>
                          <tr className="bg-orange-50/70 border-y border-orange-200">
                            <td colSpan={2} className="px-4 py-2.5">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2 text-orange-950 font-bold text-xs uppercase tracking-wider">
                                  <Newspaper size={15} className="text-orange-600" />
                                  <span>ข้อมูลข่าวประชาสัมพันธ์เครือข่ายอุทยานวิทยาศาสตร์ภาคเหนือ (RSP Press Release)</span>
                                </div>
                                <span className="text-[11px] font-mono text-orange-800 bg-orange-100 px-2.5 py-0.5 rounded-full border border-orange-300 font-bold">
                                  {brief.details?.rsp_code || brief.details?.task_code || "RSP70-1"}
                                </span>
                              </div>
                            </td>
                          </tr>

                          {/* 1. ลิงก์ข่าวกิจกรรม/โครงการ ที่ดำเนินการเผยแพร่เรียบร้อยแล้ว (News URL / Link) */}
                          <tr className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 flex flex-col sm:table-row bg-amber-50/20">
                            <td className="px-3 sm:px-4 py-2.5 sm:py-3 w-full sm:w-1/3 sm:border-r border-slate-100 bg-slate-50/40 align-top">
                              <div className="flex items-start gap-2.5 text-slate-700">
                                <Globe size={14} className="text-blue-600 shrink-0 mt-0.5" />
                                <div className="flex flex-col min-w-0">
                                  <span className="font-bold text-xs text-slate-800 leading-snug">ลิงก์ข่าวที่เผยแพร่แล้ว</span>
                                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider leading-tight mt-0.5">News URL / Link</span>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 sm:px-3 py-2 w-full sm:w-2/3 align-top">
                              <div className="space-y-1.5">
                                <div className="flex items-center gap-2">
                                  <input
                                    key={brief.id + (brief.details?.news_url || "")}
                                    type="url"
                                    defaultValue={brief.details?.news_url || ""}
                                    placeholder="https://... (วางลิงก์ข่าวออนไลน์ที่เผยแพร่เรียบร้อยแล้วที่นี่)"
                                    onBlur={async (e) => {
                                      const val = e.target.value.trim();
                                      if (val !== (brief.details?.news_url || "")) {
                                        updateDetail("news_url", val);
                                        // Two-way sync to RSP Press Records cloud
                                        try {
                                          const cloudData = await getCloudJson<PressReleaseItem[]>(
                                            CLOUD_KEYS.RSP_PRESS_RECORDS,
                                            "cc_rsp_press_records_v2_fy70"
                                          );
                                          if (cloudData && Array.isArray(cloudData)) {
                                            const code = brief.details?.rsp_code || brief.details?.task_code || "RSP70-1";
                                            const idx = cloudData.findIndex(r => r.id === brief.id || r.code === code);
                                            if (idx >= 0) {
                                              cloudData[idx].newsUrl = val;
                                              cloudData[idx].clippingList = val ? [{ name: "ข่าวออนไลน์", url: val, date: cloudData[idx].date }] : [];
                                              await setCloudJson(CLOUD_KEYS.RSP_PRESS_RECORDS, cloudData, "cc_rsp_press_records_v2_fy70");
                                            }
                                          }
                                        } catch (syncErr) {
                                          console.warn("Could not sync news_url to cloud:", syncErr);
                                        }
                                        setSurveyNotifySuccess("บันทึกลิงก์ข่าวและซิงค์ไปยัง RSP Press Report เรียบร้อยแล้ว");
                                      }
                                    }}
                                    className="flex-1 text-sm text-slate-800 bg-white border border-slate-300 hover:border-slate-400 focus:border-primary rounded-lg px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary font-mono shadow-2xs"
                                  />
                                  {brief.details?.news_url && (
                                    <>
                                      <a
                                        href={brief.details.news_url.startsWith("http") ? brief.details.news_url : `https://${brief.details.news_url}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 px-3 py-1.5 rounded-lg shadow-2xs transition-colors shrink-0"
                                        title="เปิดดูหน้าข่าวที่เผยแพร่แล้วในแท็บใหม่"
                                      >
                                        <ExternalLink size={13} />
                                        <span>เปิดลิงก์</span>
                                      </a>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          navigator.clipboard.writeText(brief.details.news_url);
                                          setSurveyNotifySuccess("คัดลอกลิงก์ข่าวแล้ว!");
                                        }}
                                        className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg border border-slate-200 transition-colors shrink-0 cursor-pointer"
                                        title="คัดลอก URL"
                                      >
                                        <Copy size={14} />
                                      </button>
                                    </>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-500">
                                  *เมื่อบันทึก ลิงก์นี้จะเชื่อมโยงเข้าสู่ฐานข้อมูล RSP Press Release Log และนับจำนวนการลงข่าวทันที
                                </p>
                              </div>
                            </td>
                          </tr>

                          {/* 2. สังกัดเครือข่ายอุทยานวิทยาศาสตร์ภาคเหนือ (มหาวิทยาลัย) */}
                          <tr className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 flex flex-col sm:table-row">
                            <td className="px-3 sm:px-4 py-2.5 sm:py-3 w-full sm:w-1/3 sm:border-r border-slate-100 bg-slate-50/40 align-top">
                              <div className="flex items-start gap-2.5 text-slate-700">
                                <Building2 size={14} className="text-rose-600 shrink-0 mt-0.5" />
                                <div className="flex flex-col min-w-0">
                                  <span className="font-bold text-xs text-slate-800 leading-snug">สังกัดเครือข่าย RSP</span>
                                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider leading-tight mt-0.5">University / Network</span>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 sm:px-3 py-2 w-full sm:w-2/3 align-top">
                              <div className="flex items-center gap-2">
                                <select
                                  value={uniId}
                                  onChange={(e) => {
                                    const selectedUniId = e.target.value;
                                    const u = RSP_UNIVERSITIES.find(x => x.id === selectedUniId);
                                    const name = u ? u.name : selectedUniId;
                                    onUpdateField(brief.id, 'details', {
                                      ...brief.details,
                                      university_id: selectedUniId,
                                      university_name: name
                                    });
                                    onUpdateField(brief.id, 'decision_maker', name);
                                  }}
                                  className="text-xs font-bold px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-primary shadow-2xs"
                                >
                                  {RSP_UNIVERSITIES.map(u => (
                                    <option key={u.id} value={u.id}>{u.name} ({u.shortName})</option>
                                  ))}
                                </select>
                                <span className="text-xs font-medium text-slate-500">
                                  ({matchedUni?.shortName || "RSP"})
                                </span>
                              </div>
                            </td>
                          </tr>

                          {/* 3. ประเภทข่าวกิจกรรม/โครงการ */}
                          <tr className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 flex flex-col sm:table-row">
                            <td className="px-3 sm:px-4 py-2.5 sm:py-3 w-full sm:w-1/3 sm:border-r border-slate-100 bg-slate-50/40 align-top">
                              <div className="flex items-start gap-2.5 text-slate-700">
                                <Tag size={14} className="text-violet-600 shrink-0 mt-0.5" />
                                <div className="flex flex-col min-w-0">
                                  <span className="font-bold text-xs text-slate-800 leading-snug">ประเภทข่าวกิจกรรม/โครงการ</span>
                                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider leading-tight mt-0.5">Category / Type</span>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 sm:px-3 py-2 w-full sm:w-2/3 align-top">
                              <span className="text-xs font-semibold px-2.5 py-1 bg-violet-50 text-violet-800 border border-violet-200 rounded-lg inline-block">
                                {brief.details?.target_audience || brief.details?.pm_work_category || brief.details?.category || "ข่าวการจัดกิจกรรม/โครงการ"}
                              </span>
                            </td>
                          </tr>

                          {/* 4. ผู้ประสานงาน & อีเมลติดต่อ */}
                          <tr className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 flex flex-col sm:table-row">
                            <td className="px-3 sm:px-4 py-2.5 sm:py-3 w-full sm:w-1/3 sm:border-r border-slate-100 bg-slate-50/40 align-top">
                              <div className="flex items-start gap-2.5 text-slate-700">
                                <User size={14} className="text-amber-600 shrink-0 mt-0.5" />
                                <div className="flex flex-col min-w-0">
                                  <span className="font-bold text-xs text-slate-800 leading-snug">ผู้ประสานงาน / ผู้ส่งข้อมูล</span>
                                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider leading-tight mt-0.5">Reporter / Contact</span>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 sm:px-3 py-2 w-full sm:w-2/3 align-top">
                              <div className="text-xs space-y-1">
                                <p className="font-bold text-slate-800">
                                  {brief.details?.reporter_name || brief.coordinator_nickname || "ไม่ระบุ"}
                                </p>
                                <p className="text-slate-500 font-mono text-[11px] flex items-center gap-1">
                                  <Mail size={12} className="text-slate-400" />
                                  <span>{brief.details?.reporter_contact || brief.requester_email || "-"}</span>
                                </p>
                              </div>
                            </td>
                          </tr>

                          {/* 5. วันที่เผยแพร่ */}
                          <tr className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 flex flex-col sm:table-row">
                            <td className="px-3 sm:px-4 py-2.5 sm:py-3 w-full sm:w-1/3 sm:border-r border-slate-100 bg-slate-50/40 align-top">
                              <div className="flex items-start gap-2.5 text-slate-700">
                                <Calendar size={14} className="text-sky-600 shrink-0 mt-0.5" />
                                <div className="flex flex-col min-w-0">
                                  <span className="font-bold text-xs text-slate-800 leading-snug">วันที่ประชาสัมพันธ์/เผยแพร่</span>
                                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider leading-tight mt-0.5">Publish Date</span>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 sm:px-3 py-2 w-full sm:w-2/3 align-top">
                              <span className="text-xs font-semibold text-slate-800">
                                {brief.details?.publish_date || brief.deadline || "-"}
                              </span>
                            </td>
                          </tr>

                          {/* 6. รายละเอียดเนื้อหาข่าวฉบับเต็ม */}
                          {(brief.details?.details || brief.details?.description) && (
                            <tr className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 flex flex-col sm:table-row">
                              <td className="px-3 sm:px-4 py-2 sm:py-3 w-full sm:w-1/3 sm:border-r border-slate-100 bg-slate-50/40 align-top">
                                <div className="flex items-center gap-2 text-slate-700">
                                  <FileText size={14} className="text-blue-600 shrink-0" />
                                  <span className="font-semibold text-xs uppercase tracking-wider">รายละเอียดข่าวฉบับเต็ม</span>
                                </div>
                              </td>
                              <td className="px-3 sm:px-3 py-2 w-full sm:w-2/3 align-top">
                                <div className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap bg-slate-50 p-3 rounded-xl border border-slate-200">
                                  {brief.details?.details || brief.details?.description}
                                </div>
                              </td>
                            </tr>
                          )}

                          {/* 7. รูปภาพ/ไฟล์แนบข่าวกิจกรรมที่ส่งมา */}
                          {(brief.details?.attachment_name || (brief.details?.attachments && brief.details.attachments.length > 0)) && (
                            <tr className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 flex flex-col sm:table-row">
                              <td className="px-3 sm:px-4 py-2 sm:py-3 w-full sm:w-1/3 sm:border-r border-slate-100 bg-slate-50/40 align-top">
                                <div className="flex items-center gap-2 text-slate-700">
                                  <Camera size={14} className="text-emerald-600 shrink-0" />
                                  <span className="font-semibold text-xs uppercase tracking-wider">รูปภาพ/ไฟล์แนบข่าว</span>
                                </div>
                              </td>
                              <td className="px-3 sm:px-3 py-2 w-full sm:w-2/3 align-top">
                                <div className="flex flex-wrap gap-1.5">
                                  {(brief.details?.attachment_name || "")
                                    .split(",")
                                    .map((fn: string) => fn.trim())
                                    .filter(Boolean)
                                    .map((fileName: string, idx: number) => (
                                      <span
                                        key={idx}
                                        className="inline-flex items-center gap-1 text-[11px] font-mono bg-slate-100 text-slate-700 px-2 py-1 rounded-md border border-slate-200"
                                      >
                                        <Paperclip size={11} className="text-slate-400" />
                                        <span>{fileName}</span>
                                      </span>
                                    ))}
                                </div>
                              </td>
                            </tr>
                          )}

                          {/* 8. หมายเหตุ (ถ้ามี) */}
                          {brief.details?.notes && (
                            <tr className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 flex flex-col sm:table-row">
                              <td className="px-3 sm:px-4 py-2 sm:py-3 w-full sm:w-1/3 sm:border-r border-slate-100 bg-slate-50/40 align-top">
                                <div className="flex items-center gap-2 text-slate-700">
                                  <AlertCircle size={14} className="text-amber-500 shrink-0" />
                                  <span className="font-semibold text-xs uppercase tracking-wider">หมายเหตุเพิ่มเติม</span>
                                </div>
                              </td>
                              <td className="px-3 sm:px-3 py-2 w-full sm:w-2/3 align-top">
                                <p className="text-xs text-slate-600 italic">
                                  {brief.details.notes}
                                </p>
                              </td>
                            </tr>
                          )}
                        </>
                      );
                    })()}
                    {(isCcPmProject(brief) || currentCategory === "PM โครงการของ CC") && (
                      <>
                        <DetailRow 
                          icon={<Tag size={14} className="text-blue-500 shrink-0" />} 
                          label="โค้ดโครงการ (Project Code)" 
                          value={brief.details?.project_code} 
                          fieldKey="project_code" 
                          placeholder="เช่น CC-2567-001"
                        />
                        {/* Sector: Private (R01/R06) vs Government (R02/R07) vs CMU (R03/R08) */}
                        <tr className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 bg-blue-50/20 flex flex-col sm:table-row">
                          <td className="px-3 sm:px-4 py-2 sm:py-3 w-full sm:w-1/3 sm:border-r border-slate-100 bg-slate-50/40 align-middle">
                            <div className="flex items-center gap-2 text-slate-700">
                              <Briefcase size={14} className="text-blue-600 shrink-0" />
                              <span className="font-semibold text-xs uppercase tracking-wider">แหล่งรายได้/กำไร (TR01 • TR03)</span>
                            </div>
                          </td>
                          <td className="px-3 sm:px-4 py-2 sm:py-2.5 w-full sm:w-2/3">
                            {(() => {
                              const currentPmSector = resolvePmRevenueSector(brief);
                              const pmSectorOptions = [
                                {
                                  key: 'private' as const,
                                  label: '🏢 ภาคเอกชน (R01 • R06)',
                                  orgDefault: 'ภาคเอกชน',
                                  rMetrics: ['R01', 'R06'],
                                  okrLinks: ['TR01', 'R01', 'TR03', 'R06', 'KPI1', 'KPI14'],
                                },
                                {
                                  key: 'government' as const,
                                  label: '🏛️ ภาครัฐ (R02 • R07)',
                                  orgDefault: 'ภาครัฐ',
                                  rMetrics: ['R02', 'R07'],
                                  okrLinks: ['TR01', 'R02', 'TR03', 'R07', 'KPI2', 'KPI14'],
                                },
                                {
                                  key: 'cmu' as const,
                                  label: '🎓 มช. / CMU (R03 • R08)',
                                  orgDefault: 'CMU',
                                  rMetrics: ['R03', 'R08'],
                                  okrLinks: ['TR01', 'R03', 'TR03', 'R08', 'KPI4', 'KPI14'],
                                },
                              ];
                              return (
                                <div className="flex flex-wrap items-center gap-2">
                                  {pmSectorOptions.map((opt) => {
                                    const active = currentPmSector === opt.key;
                                    return (
                                      <button
                                        key={opt.key}
                                        type="button"
                                        onClick={() => {
                                          const prevOrg = (brief.details?.organization || '').trim();
                                          const keepCustomOrg =
                                            prevOrg &&
                                            !['STeP', 'CMU', 'ภาคเอกชน', 'ภาครัฐ'].includes(prevOrg) &&
                                            opt.key === 'government';
                                          const nextOrg = keepCustomOrg ? prevOrg : opt.orgDefault;
                                          onUpdateField(brief.id, 'details', {
                                            ...brief.details,
                                            client_sector: opt.key,
                                            organization_type: opt.key === 'private' ? 'private' : 'government',
                                            organization: nextOrg,
                                            decision_maker: nextOrg,
                                            team: nextOrg,
                                            selected_okr: 'TR01',
                                            okr_kr: 'TR01',
                                            r_metrics: opt.rMetrics,
                                          });
                                          onUpdateField(brief.id, 'okr_links', opt.okrLinks);
                                        }}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                                          active
                                            ? 'bg-[#18181B] text-white shadow-xs'
                                            : 'bg-white text-[#52525B] border border-[#D4D4D0] hover:bg-[#EAEAE7]'
                                        }`}
                                      >
                                        {active && (
                                          <span className="w-1.5 h-1.5 rounded-full bg-[#EA580C] shrink-0" />
                                        )}
                                        <span>{opt.label}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              );
                            })()}
                          </td>
                        </tr>
                        <DetailRow 
                          icon={<DollarSign size={14} className="text-[#71717A] shrink-0" />} 
                          label="รายรับ (Revenue)" 
                          value={brief.details?.revenue} 
                          fieldKey="revenue" 
                          placeholder="0"
                        />
                        <DetailRow 
                          icon={<DollarSign size={14} className="text-[#71717A] shrink-0" />} 
                          label="ต้นทุน (Cost)" 
                          value={brief.details?.cost} 
                          fieldKey="cost" 
                          placeholder="0"
                        />
                        <DetailRow 
                          icon={<TrendingUp size={14} className="text-[#71717A] shrink-0" />} 
                          label="กำไร (Profit)" 
                          value={brief.details?.profit} 
                          fieldKey="profit" 
                          placeholder="0"
                        />
                        {/* PM Project Milestone & Progress Tracker (TR01 Revenue & TR03 Profit Pipeline) */}
                        <tr className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 bg-indigo-50/25 flex flex-col sm:table-row">
                          <td className="px-3 sm:px-4 py-2 sm:py-3 w-full sm:w-1/3 sm:border-r border-slate-100 bg-slate-50/40 align-top">
                            <div className="flex items-center gap-2 text-indigo-900">
                              <TrendingUp size={14} className="text-indigo-600 shrink-0" />
                              <span className="font-semibold text-xs uppercase tracking-wider">งวดงาน &amp; ความคืบหน้า PM</span>
                            </div>
                            <p className="text-[10.5px] text-slate-500 mt-1 leading-snug">
                              ติดตามสถานะดำเนินงาน ตรวจรับ และวางบิลก่อนปิดรับรู้รายได้จริง
                            </p>
                          </td>
                          <td className="px-3 sm:px-4 py-2.5 sm:py-3 w-full sm:w-2/3 space-y-2.5">
                            {(() => {
                              const ms = resolvePmProjectMilestone(brief);
                              const isClosed = brief.status === "completed";
                              return (
                                <>
                                  <div className="flex flex-wrap gap-1.5">
                                    {PM_MILESTONE_STAGES.filter((s) => s.key !== "closed" || isClosed).map((st) => {
                                      const active = ms.stageKey === st.key;
                                      return (
                                        <button
                                          key={st.key}
                                          type="button"
                                          disabled={isClosed}
                                          onClick={() => {
                                            onUpdateField(brief.id, "details", {
                                              ...brief.details,
                                              pm_milestone_stage: st.key,
                                              pm_progress_pct: st.defaultPct,
                                            });
                                          }}
                                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer border ${
                                            active
                                              ? "bg-indigo-600 text-white border-indigo-700 shadow-2xs"
                                              : "bg-white text-slate-600 border-slate-200 hover:bg-indigo-50 hover:border-indigo-200"
                                          } ${isClosed ? "opacity-75 cursor-default" : ""}`}
                                        >
                                          {st.shortLabel} ({st.defaultPct}%)
                                        </button>
                                      );
                                    })}
                                  </div>

                                  <div className="flex items-center gap-3">
                                    <input
                                      type="range"
                                      min={0}
                                      max={99}
                                      step={5}
                                      disabled={isClosed}
                                      value={ms.progressPct}
                                      onChange={(e) => {
                                        const pct = Math.max(0, Math.min(99, Number(e.target.value) || 0));
                                        onUpdateField(brief.id, "details", {
                                          ...brief.details,
                                          pm_progress_pct: pct,
                                        });
                                      }}
                                      className="flex-1 accent-indigo-600 cursor-pointer"
                                    />
                                    <span className="px-2.5 py-0.5 rounded-lg bg-indigo-100 text-indigo-800 font-mono font-black text-xs border border-indigo-200 shrink-0">
                                      {ms.progressPct}%
                                    </span>
                                  </div>

                                  <input
                                    type="text"
                                    defaultValue={ms.note}
                                    placeholder="หมายเหตุงวดงาน / สถานะตรวจรับ-วางบิล (เช่น ส่งงวดที่ 1 แล้ว รอตรวจรับ 25 ธ.ค.)"
                                    onBlur={(e) => {
                                      const nextNote = e.target.value.trim();
                                      if (nextNote !== ms.note) {
                                        onUpdateField(brief.id, "details", {
                                          ...brief.details,
                                          pm_milestone_note: nextNote,
                                        });
                                      }
                                    }}
                                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-400"
                                  />
                                </>
                              );
                            })()}
                          </td>
                        </tr>
                        {/* Work Type: DESIGN / CONTENT / PR */}
                        <tr className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 bg-[#F4F4F2]/50 flex flex-col sm:table-row">
                          <td className="px-3 sm:px-4 py-2 sm:py-3 w-full sm:w-1/3 sm:border-r border-slate-100 bg-slate-50/40 align-middle">
                            <div className="flex items-center gap-2 text-[#3F3F46]">
                              <Sparkles size={14} className="text-[#71717A] shrink-0" />
                              <span className="font-semibold text-xs uppercase tracking-wider font-mono">ประเภทงาน PM (Work Type)</span>
                            </div>
                          </td>
                          <td className="px-3 sm:px-4 py-2 sm:py-2.5 w-full sm:w-2/3">
                            {(() => {
                              const textToCheck = `${brief.details?.category || ''} ${brief.category || ''} ${brief.project_name || ''} ${brief.unit || ''} ${brief.details?.service || ''} ${brief.details?.service_category || ''}`.toLowerCase();
                              let defaultWorkType: 'creative' | 'content' | 'pr' = 'creative';
                              if (
                                brief.unit === 'pr' || 
                                textToCheck.includes('pr') || 
                                textToCheck.includes('ข่าว') || 
                                textToCheck.includes('ประชาสัมพันธ์') || 
                                textToCheck.includes('press')
                              ) {
                                defaultWorkType = 'pr';
                              } else if (
                                brief.unit === 'content' || 
                                textToCheck.includes('content') || 
                                textToCheck.includes('คอนเทนต์') || 
                                textToCheck.includes('วิดีโอ') || 
                                textToCheck.includes('บทความ')
                              ) {
                                defaultWorkType = 'content';
                              }
                              const effectiveWorkType = brief.details?.pm_work_type || defaultWorkType;

                              return (
                                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                                  {(['creative', 'content', 'pr'] as const).map(wType => {
                                    const active = effectiveWorkType === wType;
                                    const label = wType === 'creative' ? 'DESIGN' : wType === 'content' ? 'CONTENT' : 'PR';
                                    return (
                                      <button
                                        key={wType}
                                        type="button"
                                        onClick={() => onUpdateField(brief.id, 'details', {
                                          ...brief.details,
                                          pm_work_type: wType,
                                          pm_work_category: ''
                                        })}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                                          active 
                                            ? 'bg-[#18181B] text-[#FAFAFA] shadow-xs' 
                                            : 'bg-white text-[#52525B] border border-[#D4D4D0] hover:bg-[#EAEAE7]'
                                        }`}
                                      >
                                        {active && (
                                          <span className="w-1.5 h-1.5 rounded-full bg-[#EA580C] shrink-0" />
                                        )}
                                        <span>{label}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              );
                            })()}
                          </td>
                        </tr>

                        {/* Work Sub-category dropdown */}
                        <tr className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 flex flex-col sm:table-row">
                          <td className="px-3 sm:px-4 py-2 sm:py-3 w-full sm:w-1/3 sm:border-r border-slate-100 bg-slate-50/40 align-middle">
                            <div className="flex items-center gap-2 text-[#3F3F46]">
                              <Tag size={14} className="text-[#71717A] shrink-0" />
                              <span className="font-semibold text-xs uppercase tracking-wider font-mono">บริการย่อย / ขอบเขตงาน</span>
                            </div>
                          </td>
                          <td className="px-3 sm:px-4 py-2 sm:py-2.5 w-full sm:w-2/3">
                            {(() => {
                              const textToCheck = `${brief.details?.category || ''} ${brief.category || ''} ${brief.project_name || ''} ${brief.unit || ''} ${brief.details?.service || ''} ${brief.details?.service_category || ''}`.toLowerCase();
                              let defaultWorkType: 'creative' | 'content' | 'pr' = 'creative';
                              if (
                                brief.unit === 'pr' || 
                                textToCheck.includes('pr') || 
                                textToCheck.includes('ข่าว') || 
                                textToCheck.includes('ประชาสัมพันธ์') || 
                                textToCheck.includes('press')
                              ) {
                                defaultWorkType = 'pr';
                              } else if (
                                brief.unit === 'content' || 
                                textToCheck.includes('content') || 
                                textToCheck.includes('คอนเทนต์') || 
                                textToCheck.includes('วิดีโอ') || 
                                textToCheck.includes('บทความ')
                              ) {
                                defaultWorkType = 'content';
                              }
                              const effectiveWorkType = brief.details?.pm_work_type || defaultWorkType;

                              const currentVal = 
                                brief.details?.pm_work_category || 
                                brief.details?.service_label || 
                                brief.details?.service_main || 
                                brief.details?.target_audience || 
                                brief.details?.service_category || 
                                (effectiveWorkType === 'pr' ? (brief.details?.category || '') : '') || 
                                '';

                              const availableCats = ALL_CATEGORIES_BY_UNIT[effectiveWorkType] || [];
                              const hasOption = availableCats.some(c => c.name === currentVal);
                              return (
                                <select
                                  value={currentVal}
                                  onChange={(e) => {
                                    const newCat = e.target.value;
                                    onUpdateField(brief.id, 'details', {
                                      ...brief.details,
                                      pm_work_type: effectiveWorkType,
                                      pm_work_category: newCat,
                                      service_category: newCat,
                                      target_audience: newCat,
                                      service_label: newCat,
                                      service_main: newCat
                                    });
                                  }}
                                  className="w-full text-xs font-semibold px-3 py-2 bg-white border border-[#D4D4D0] rounded-lg focus:outline-none focus:border-[#18181B] focus:ring-1 focus:ring-[#18181B]"
                                >
                                  <option value="">-- เลือกประเภทงานย่อย --</option>
                                  {currentVal && !hasOption && (
                                    <option value={currentVal}>{currentVal}</option>
                                  )}
                                  {availableCats.map((cat) => (
                                    <option key={cat.name} value={cat.name}>
                                      {cat.name} - {cat.desc}
                                    </option>
                                  ))}
                                </select>
                              );
                            })()}
                          </td>
                        </tr>
                      </>
                    )}
                  </>
                )}

                {/* Additional Notes (Common) */}
                <DetailRow 
                  icon={<AlertCircle size={14} className="text-slate-400 shrink-0" />} 
                  label="หมายเหตุเพิ่มเติม (Notes)" 
                  value={brief.notes || brief.details?.notes || ""} 
                  fieldKey="notes" 
                  isTextarea
                  rows={2}
                />

              </tbody>
            </table>
          </div>

          {/* Section: Attachments */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
              <Paperclip size={15} className="text-blue-500" /> ไฟล์แนบ (Attachments)
            </div>
            
            {hasAttachments ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                {brief.details.attachments.map((url: string, idx: number) => {
                  const urlWithoutQuery = url.split("?")[0];
                  const ext = urlWithoutQuery.split(".").pop()?.toUpperCase() || "FILE";
                  return (
                    <div
                      key={idx}
                      className="flex items-center justify-between p-3 bg-slate-50/80 hover:bg-slate-100/80 rounded-xl border border-slate-200 transition-all text-xs font-semibold text-slate-700 shadow-2xs hover:shadow-xs group"
                    >
                      <a
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-2.5 truncate flex-1 min-w-0 mr-2"
                        title="คลิกเพื่อเปิดดูไฟล์"
                      >
                        <div className="bg-blue-100 text-blue-600 p-2 rounded-lg shrink-0 group-hover:scale-105 transition-transform">
                          <FileText size={18} />
                        </div>
                        <div className="truncate min-w-0">
                          <span className="truncate block text-slate-800 font-bold">ไฟล์ข้อมูลประกอบ {idx + 1}</span>
                          <span className="text-[10px] text-slate-400 font-normal block truncate">คลิกเพื่อดู ({ext})</span>
                        </div>
                      </a>

                      {/* Small Download Button on the Right with Save As Location Dialog */}
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          setDownloadingAttachmentIdx(idx);
                          try {
                            const urlWithoutQuery = url.split("?")[0];
                            const fileExt = urlWithoutQuery.split(".").pop() || ext.toLowerCase();
                            const rawName = urlWithoutQuery.split("/").pop();
                            const decodedName = rawName ? decodeURIComponent(rawName) : `attachment-${idx + 1}.${fileExt}`;
                            await downloadFileWithSaveDialog(url, decodedName);
                          } finally {
                            setDownloadingAttachmentIdx(null);
                          }
                        }}
                        disabled={downloadingAttachmentIdx === idx}
                        className="p-1.5 sm:p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-white hover:bg-[#ff4400] hover:border-[#ff4400] shadow-2xs transition-all flex items-center justify-center shrink-0 cursor-pointer group/btn"
                        title="เลือกตำแหน่งและบันทึกไฟล์ (Save As)"
                      >
                        {downloadingAttachmentIdx === idx ? (
                          <Loader2 size={14} className="animate-spin text-[#ff4400] group-hover:text-white" />
                        ) : (
                          <Download size={14} className="group-hover/btn:scale-110 transition-transform" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-400 italic">ไม่มีไฟล์แนบในงานนี้</p>
            )}
          </div>

          {/* Timeline & Metadata History */}
          <div className="bg-slate-50/50 rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between text-xs text-slate-500 gap-3">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5 flex-wrap">
                <Calendar size={13} /> ส่งบรีฟเมื่อ: <strong className="text-slate-700">{new Date(brief.created_at).toLocaleDateString('th-TH')}</strong>
                {briefTimeWindow && briefTimeWindow.workingDays !== null && (
                  <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                    briefTimeWindow.isUrgent 
                      ? 'bg-rose-100 text-rose-700 border border-rose-300 dark:bg-rose-950/60 dark:text-rose-300' 
                      : 'bg-slate-200/80 text-slate-700 border border-slate-300 dark:bg-zinc-800 dark:text-zinc-300'
                  }`} title={briefTimeWindow.tooltip}>
                    {briefTimeWindow.isUrgent ? '⚡ งานด่วน' : '⏱'} เวลาทำงาน {briefTimeWindow.workingDays} วัน (เกณฑ์ {briefTimeWindow.slaLeadTime} วัน)
                  </span>
                )}
              </span>
              <span className="flex items-center gap-2 flex-wrap">
                <span className="flex items-center gap-1.5">
                  <Clock size={13} /> รวม: <strong className="text-slate-700">{ages.unassignedDays + ages.pendingDays + ages.inProgressDays} วัน</strong>
                </span>
                <span className="text-[11px] text-slate-400 flex items-center gap-2 font-mono">
                  <span className="flex items-center gap-1" title="รอมอบหมาย"><span className="w-2 h-2 rounded-full bg-slate-400"></span> รอมอบหมาย {ages.unassignedDays}d</span>
                  <span className="flex items-center gap-1" title="รอทำ"><span className="w-2 h-2 rounded-full bg-[#f59e0b]"></span> รอทำ {ages.pendingDays}d</span>
                  <span className="flex items-center gap-1" title="กำลังทำ"><span className="w-2 h-2 rounded-full bg-[#3b82f6]"></span> กำลังทำ {ages.inProgressDays}d</span>
                </span>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-slate-400">สถานะ:</span>
              <span className="font-bold uppercase text-slate-700 bg-white border border-slate-200 px-2 py-0.5 rounded-full">
                {brief.status}
              </span>
            </div>
          </div>

          {/* Section: Save Cost (มูลค่าที่ช่วยประหยัดให้องค์กร) - ด้านล่างสุด */}
          <div className="bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/40 rounded-xl border border-emerald-200 shadow-sm overflow-hidden p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-emerald-100 pb-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-500 text-white flex items-center justify-center shadow-sm shrink-0">
                  <PiggyBank size={18} />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    มูลค่าที่ช่วยประหยัดให้องค์กร (Save Cost)
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    คิดเป็นมูลค่าลดค่าใช้จ่ายให้แก่องค์กร แทนการจัดจ้างผลิตงานภายนอก (อ้างอิงราคามาตรฐาน Fastwork ต่ำสุดของ STeP)
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {standardPrice !== null && (
                  <span className="text-xs font-mono font-bold px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1">
                    <Sparkles size={12} className="text-emerald-600" /> ราคามาตรฐานหลังบ้าน: ฿{standardPrice.toLocaleString()}
                  </span>
                )}
                {isOthersCategory && (
                  <button
                    type="button"
                    onClick={() => setIsPromptPriceOpen(true)}
                    className="text-xs px-3 py-1 bg-amber-100 hover:bg-amber-200 text-amber-800 rounded-full font-semibold transition-colors flex items-center gap-1 shadow-sm"
                  >
                    💰 ระบุ Save Cost (งานอื่นๆ)
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
              {/* Left: Save Cost Input & Display */}
              <div className="sm:col-span-6 bg-white/95 p-4 rounded-xl border border-emerald-100 shadow-xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-xs"></span> มูลค่า Save Cost (THB)
                  </span>
                  {standardPrice !== null && Number(localSaveCost) !== standardPrice && (
                    <button
                      type="button"
                      onClick={() => handleSaveCostChange(standardPrice)}
                      className="text-[11px] text-blue-600 hover:text-blue-800 hover:underline font-semibold flex items-center gap-0.5"
                      title="รีเซ็ตกลับเป็นราคามาตรฐานหลังบ้าน"
                    >
                      ↺ ใช้ราคามาตรฐาน (฿{standardPrice.toLocaleString()})
                    </button>
                  )}
                </div>

                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-emerald-600 text-lg">฿</span>
                  <input
                    type="number"
                    min="0"
                    className={`w-full pl-9 pr-4 py-2.5 text-xl font-mono font-extrabold rounded-lg focus:bg-white focus:outline-none focus:ring-2 shadow-inner transition-colors ${
                      standardPrice !== null && Number(localSaveCost) !== standardPrice 
                        ? 'text-amber-950 bg-amber-50/40 border border-amber-300 focus:ring-amber-500/30' 
                        : 'text-emerald-950 bg-emerald-50/30 border border-emerald-200 focus:ring-emerald-500/30'
                    }`}
                    value={localSaveCost}
                    onChange={(e) => setLocalSaveCost(e.target.value)}
                    onBlur={() => {
                      const val = Number(localSaveCost) || 0;
                      if (val !== currentSaveCost) {
                        handleSaveCostChange(val);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.currentTarget.blur();
                      }
                    }}
                    placeholder="0"
                  />
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] pt-0.5">
                  {standardPrice !== null && Number(localSaveCost) !== standardPrice ? (
                    <span className="text-amber-700 font-semibold flex items-center gap-1 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                      ⚡ ปรับราคาตามความซับซ้อนของงาน (มาตรฐาน ฿{standardPrice.toLocaleString()})
                    </span>
                  ) : (
                    <span className="text-emerald-700/80 font-medium flex items-center gap-1">
                      <Check size={13} className="text-emerald-600 shrink-0" /> คำนวณตามราคามาตรฐานหลังบ้าน
                    </span>
                  )}
                  <span className="text-slate-400 text-[10px]">
                    *สามารถพิมพ์ปรับราคาได้เมื่อความซับซ้อนสูง
                  </span>
                </div>
              </div>

              {/* Right: Summary Card */}
              <div className="sm:col-span-6 bg-white/70 p-3 sm:p-4 rounded-xl border border-emerald-100 text-xs space-y-2">
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-0.5 pb-2 border-b border-emerald-100/60">
                  <span className="text-slate-500 text-[11px]">ประเภทงาน / บริการ:</span>
                  <span className="font-bold text-slate-800 text-left sm:text-right text-xs truncate max-w-full sm:max-w-[65%]" title={currentCategory}>
                    {currentCategory || "-"}
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-0.5 pb-2 border-b border-emerald-100/60">
                  <span className="text-slate-500 text-[11px]">อัตราตลาดอ้างอิง (STeP Rate):</span>
                  <span className="font-mono font-bold text-slate-800 text-left sm:text-right text-xs">
                    {standardPrice !== null ? `฿${standardPrice.toLocaleString()}` : "-"}
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-1 pt-0.5">
                  <span className="text-slate-500 text-[11px]">รูปแบบการบริหารงบ:</span>
                  <span className="bg-emerald-100 text-emerald-800 font-bold px-2.5 py-0.5 rounded-full text-[10.5px] sm:text-[11px] border border-emerald-200 w-fit">
                    🛡️ In-House Cost Saved
                  </span>
                </div>
              </div>

              {/* Breakdown by Owner and Assistants if assistants are configured */}
              {(() => {
                const assistantsList = (brief.details?.assistants || []).filter((a: any) => a.assignee_id && Number(a.percentage) > 0);
                if (assistantsList.length === 0) return null;
                const isPMProject = currentCategory === "PM โครงการของ CC" || brief.details?.category === "PM โครงการของ CC" || (brief.details?.category || "").includes("PM โครงการ") || brief.details?.project_code !== undefined || (brief.project_name || "").includes("PM โครงการ") || (brief.project_name || "").startsWith("[PM]");
                const pmProfit = Number(brief.details?.profit !== undefined && brief.details?.profit !== null
                  ? brief.details.profit
                  : ((Number(brief.details?.revenue) || 0) - (Number(brief.details?.cost) || 0)));
                const effectiveBaseVal = isPMProject ? pmProfit : currentSaveCost;
                const totalAstPercent = assistantsList.reduce((sum: number, a: any) => sum + (Number(a.percentage) || 0), 0);
                const ownerPercent = Math.max(0, 100 - totalAstPercent);
                const ownerName = operationalAssignees.find(a => a.id === brief.assignee_id)?.name || assignees.find(a => a.id === brief.assignee_id)?.name || getAssigneeFallbackName(brief.assignee_id) || "เจ้าของงาน (Unassigned)";
                const ownerAmount = Math.round((effectiveBaseVal * ownerPercent) / 100);

                return (
                  <div className="sm:col-span-12 mt-1 pt-3 border-t border-emerald-200/60">
                    <div className="text-[11px] font-bold uppercase tracking-wider mb-2 flex items-center justify-between text-emerald-900">
                      <span className="flex items-center gap-1.5">
                        <Users size={13} className="text-emerald-600" /> {isPMProject ? "สัดส่วนแบ่งกำไร (Profit) รายบุคคล" : "สัดส่วนแบ่งมูลค่า Save Cost รายบุคคล"}
                      </span>
                      <span className="text-slate-400 font-mono text-[11px] font-normal">
                        รวม 100% = ฿{effectiveBaseVal.toLocaleString()} {isPMProject ? "(กำไร Profit)" : ""}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                      <div className="bg-white/90 p-2.5 rounded-xl border shadow-xs flex items-center justify-between border-emerald-200/80">
                        <div className="min-w-0 pr-2">
                          <div className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">
                            เจ้าของงาน ({ownerPercent}%)
                          </div>
                          <div className="text-xs font-bold text-slate-800 truncate" title={ownerName}>
                            {ownerName}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-xs font-mono font-bold text-emerald-700">
                            ฿{ownerAmount.toLocaleString()}
                          </span>
                        </div>
                      </div>
                      {assistantsList.map((ast: any, i: number) => {
                        const astName = operationalAssignees.find(a => a.id === ast.assignee_id)?.name || assignees.find(a => a.id === ast.assignee_id)?.name || getAssigneeFallbackName(ast.assignee_id) || `ผู้ช่วย #${i+1}`;
                        const astAmount = Math.round((effectiveBaseVal * Number(ast.percentage)) / 100);
                        return (
                          <div key={i} className="bg-white/90 p-2.5 rounded-xl border shadow-xs flex items-center justify-between border-emerald-200/80">
                            <div className="min-w-0 pr-2">
                              <div className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">
                                ผู้ช่วย ({ast.percentage}%)
                              </div>
                              <div className="text-xs font-bold text-slate-800 truncate" title={astName}>
                                {astName}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="text-xs font-mono font-bold text-emerald-700">
                                ฿{astAmount.toLocaleString()}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Feature 2: Task Revision History & 1-Click Rollback (Max 5 Versions) */}
          <div className="bg-slate-50/70 rounded-xl border border-slate-200/90 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-slate-800 text-white flex items-center justify-center shrink-0">
                  <History size={14} />
                </div>
                <div>
                  <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <span>ประวัติการแก้ไขใบงาน & ย้อนกลับ (Task Revision History)</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-slate-200 text-slate-700">
                      {Array.isArray(brief.details?.revision_history) ? brief.details.revision_history.length : 0}/5 เวอร์ชันล่าสุด
                    </span>
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    ระบบบันทึก Snapshot ก่อนการแก้ไขข้อมูลสำคัญอัตโนมัติ สามารถกดปุ่มย้อนกลับค่าเดิมได้ใน 1 คลิก
                  </p>
                </div>
              </div>
            </div>

            {Array.isArray(brief.details?.revision_history) && brief.details.revision_history.length > 0 ? (
              <div className="space-y-2 pt-1">
                {brief.details.revision_history.map((rev: TaskRevisionEntry, idx: number) => (
                  <div
                    key={rev.id || idx}
                    className="p-3 rounded-xl bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs shadow-2xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono font-bold text-[10px]">
                          v{brief.details.revision_history.length - idx}
                        </span>
                        <span className="font-bold text-slate-800">
                          แก้โดย: {rev.actorName}
                        </span>
                        <span className="text-[11px] text-slate-400 font-mono">
                          • {new Date(rev.timestamp).toLocaleString("th-TH")}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 mt-1">
                        รายการที่เปลี่ยน: <strong className="text-slate-800">{rev.summary}</strong>
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                        ค่าเดิมก่อนแก้: สถานะ={rev.snapshot?.status || "-"} • Save Cost=฿{Number(rev.snapshot?.save_cost || 0).toLocaleString()} • เป้าหมาย={rev.snapshot?.selected_okr || "TR02"}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRollbackRevision(rev)}
                      className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-amber-600 text-white text-[11px] font-bold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                      title="ย้อนกลับข้อมูลใบงานไปเป็นค่าก่อนการแก้ไขครั้งนี้"
                    >
                      <RotateCcw size={12} />
                      <span>ย้อนกลับเวอร์ชันนี้</span>
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-[11px] text-slate-400 italic py-1">
                ยังไม่มีประวัติการแก้ไขสำหรับใบงานนี้ (เมื่อมีการเปลี่ยนสถานะ, Save Cost, หมวดหมู่ หรือผู้รับผิดชอบ ระบบจะเก็บ Snapshot ให้อัตโนมัติ)
              </div>
            )}
          </div>

        </div>

        {/* Modal Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-100 bg-slate-50 flex flex-col sm:flex-row items-center justify-between gap-2.5">
          <div className="text-[11px] sm:text-xs text-slate-400 text-center sm:text-left">
            *ข้อมูลทั้งหมดบันทึกลงระบบอัตโนมัติเมื่อกดพิมพ์หรือแก้ไข
          </div>
          <button
            onClick={onClose}
            className="w-full sm:w-auto px-5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs rounded-xl transition-colors cursor-pointer"
          >
            ปิดหน้าต่าง (Close)
          </button>
        </div>

      </div>

      {/* POPUP: Prompt Financials for "อื่นๆ" (Others) Category */}
      {isPromptPriceOpen && (
        <div className="fixed inset-0 bg-[#181a1c]/90 z-[70] flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 border border-amber-200 animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-3 bg-amber-100 rounded-full text-amber-600 shrink-0">
                <DollarSign size={24} />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-800">ระบุมูลค่าที่ช่วยประหยัดให้องค์กร (Save Cost)</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  งานนี้เลือกประเภทเป็น "อื่นๆ" กรุณาระบุมูลค่าที่ช่วยประหยัดให้แก่องค์กรแทนการจ้างภายนอก
                </p>
              </div>
            </div>

            <div className="space-y-4 mb-6">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  มูลค่าประหยัดงบประมาณ (Save Cost / THB) <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">฿</span>
                  <input 
                    type="number" 
                    min="0"
                    className="w-full pl-9 pr-3 py-2 text-sm font-mono font-bold border border-slate-300 rounded-lg focus:ring-1 focus:ring-primary focus:border-primary"
                    placeholder="เช่น 3500"
                    value={promptSaveCost}
                    onChange={(e) => setPromptSaveCost(e.target.value)}
                    autoFocus
                  />
                </div>
                <p className="text-[11px] text-slate-400 mt-1.5">
                  ประเมินจากมูลค่าตลาดภายนอกที่องค์กรสามารถประหยัดได้
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsPromptPriceOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
              >
                ข้าม / ภายหลัง
              </button>
              <button
                type="button"
                onClick={handleSavePromptFinancials}
                className="px-5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors shadow-sm"
              >
                บันทึกมูลค่า Save Cost
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Satisfaction Survey Modal (5 Criteria) */}
      {showSatisfactionModal && (
        <SatisfactionSurveyModal
          brief={brief}
          assigneeName={assignees.find((a: any) => a.id === brief.assignee_id)?.name}
          readOnly={!isAdmin}
          onClose={() => setShowSatisfactionModal(false)}
          onSave={async (scores) => {
            if (!isAdmin) return;
            const status = scores.status || (scores.comment?.includes("ไม่ทำแบบประเมิน") ? 'declined' : 'completed');
            await onUpdateField(brief.id, 'details', {
              ...brief.details,
              satisfaction_scores: scores,
              satisfaction_rate: scores.averagePercent,
              survey_status: status
            });
            setShowSatisfactionModal(false);
          }}
        />
      )}

      {/* In Progress Email Draft Modal */}
      {showInProgressEmailModal && (
        <InProgressEmailModal
          isOpen={showInProgressEmailModal}
          brief={brief}
          assignees={assignees}
          taskCode={taskCode}
          onConfirmSend={handleConfirmInProgressModal}
          onCancel={handleCancelInProgressModal}
        />
      )}

      {/* Completed Handover & Survey Email Draft Modal */}
      {showCompletedEmailModal && (
        <CompletedEmailModal
          isOpen={showCompletedEmailModal}
          brief={brief}
          assignees={assignees}
          taskCode={taskCode}
          onConfirmSend={handleConfirmCompletedModal}
          onCancel={handleCancelCompletedModal}
        />
      )}

      {/* Step Quotation 100% Modal */}
      {showQuotationModal && (
        <StepQuotationModal
          initialData={brief.details?.quotation || {
            customerName: brief.coordinator_nickname || brief.details?.client_name || "",
            customerPhone: brief.requester_phone || brief.details?.phone || "",
            customerAddress: brief.details?.address || "",
            customerTaxId: brief.details?.tax_id || "",
          }}
          onClose={() => setShowQuotationModal(false)}
          onSave={(data, totalAmount) => {
            // Compute deadline = docDate + 30 days
            let dl30 = "";
            try {
              const baseDate = data.docDate ? new Date(data.docDate) : new Date();
              baseDate.setDate(baseDate.getDate() + 30);
              dl30 = baseDate.toISOString().split("T")[0];
            } catch {
              const d = new Date();
              d.setDate(d.getDate() + 30);
              dl30 = d.toISOString().split("T")[0];
            }

            const isQuoteTask = Boolean(
              brief.project_name?.startsWith("[Quotation]") || 
              brief.details?.category === "ทำใบเสนอราคา" ||
              brief.details?.category === "ทำใบเสนราคา" ||
              (brief.details?.task_code || "").startsWith("QT") ||
              brief.unit === "internal"
            );

            const nowIso = new Date().toISOString();

            onUpdateField(brief.id, 'details', {
              ...brief.details,
              quotation: data,
              save_cost: isQuoteTask ? 100 : totalAmount,
              revenue: totalAmount,
              project_value: totalAmount.toString(),
              ...(isQuoteTask ? {
                survey_status: 'declined',
                skip_survey: true,
                no_evaluation_needed: true,
                satisfaction_survey_completed: true,
                quotation_auto_completed: true,
                completed_at: nowIso,
              } : {})
            });

            if (isQuoteTask) {
              onUpdateField(brief.id, 'status', 'completed');
              onUpdateField(brief.id, 'completed_at', nowIso);
            }

            if (dl30) {
              onUpdateField(brief.id, 'deadline', dl30);
            }
            // DO NOT close modal on save - user stays inside to print/export!
          }}
        />
      )}

    </div>,
    document.body
  );
}
