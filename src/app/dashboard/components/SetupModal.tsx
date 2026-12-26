"use client";

import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { 
  X, Plus, Trash2, User, Target, DollarSign, Shield, 
  Edit2, Check, AlertCircle, Briefcase, Phone, Mail, Award, CheckCircle2,
  Sparkles, TrendingUp, Save, RotateCcw, HelpCircle, Star, Users, Info,
  Calculator, History, Calendar, BarChart3, PlusCircle, ArrowUpRight, ArrowDownRight, Minus,
  AlertTriangle, Link2, ExternalLink,
  Database, HardDrive, ShieldAlert, Archive, RefreshCw, Download, FileSpreadsheet,
  Lock, Unlock, ShieldCheck, Eye, BellRing
} from "lucide-react";
import GoogleSheetsSyncHub from "./GoogleSheetsSyncHub";
import AuditLogsAndBackupHub from "./AuditLogsAndBackupHub";
import AiControlHub from "./AiControlHub";
import LineDispatchHub from "./LineDispatchHub";
import AiNewsroomSandboxHub from "./AiNewsroomSandboxHub";
import SupabaseCategoryManager from "./SupabaseCategoryManager";
import { 
  getStorageQuotaStats, 
  purgeCompletedTaskAttachments, 
  purgeOldPurgedTasksArchival,
  purgeLocalCache, 
  exportDatabaseBackup, 
  type StorageQuotaStats 
} from "@/utils/storageQuotaService";
import { callServerAdminAction } from "@/utils/adminApiClient";
import { 
  getStoredOKRSettings, 
  saveStoredOKRSettings, 
  fetchOKRSettingsFromSupabase,
  saveOKRSettingsToSupabase,
  removeMemberFromOKRSettings,
  findMemberResponsibility,
  distributeEqualPercentages,
  CANONICAL_KPIS,
  CANONICAL_TR_DEFINITIONS,
  CANONICAL_R_DEFINITIONS,
  OKRSettingsState, 
  DEFAULT_KRS, 
  DEFAULT_TIPS,
  KRMetric,
  RMetric,
  TIPMetric,
  QuarterlyRecord,
  computeActiveTarget,
  computeKRTargetFromR,
  computeReachEngagementValues,
  calculateQuarterGrowth
} from "@/utils/okrSettings";
import { createClient } from "@/utils/supabase/client";
import { fetchPricingFromCloud, savePricingToCloud, DEFAULT_STEP_PRICING, getStandardLeadTimeForService } from "@/utils/pricing";
import { 
  MemberProfile, 
  AssigneeRole, 
  SquadMembershipOption,
  DefaultSquadRole,
  parseMemberRecord, 
  encodeMemberUnit,
  sortMembersByCanonicalOrder,
  squadsToMembershipOption,
  membershipOptionToSquads,
  getSquadMembers,
  DEFAULT_SQUAD_CONFIG_BY_ID
} from "@/utils/memberProfile";
import { getMemberSurveyUrl } from "@/utils/surveyTokens";
import { resolveCanonicalAssignee } from "@/utils/dataIntegrityGuard";
import CustomSelect, { Option } from "./CustomSelect";

const ASSIGNEE_UNIT_OPTIONS: Option[] = [
  { value: "creative", label: "🎨 DESIGN (Creative)" },
  { value: "content", label: "📝 CONTENT (Content)" },
  { value: "pr", label: "📢 PR (Public Relations)" },
  { value: "internal", label: "💼 INTERNAL (งานภายในทีม CC)" },
  { value: "management", label: "👔 Management (Executive)" },
];

const ASSIGNEE_ROLE_OPTIONS: Option[] = [
  { value: "assignee", label: "👤 Assignee (ผู้ปฏิบัติงาน)" },
  { value: "admin", label: "🛡️ Admin (ผู้ดูแลระบบ)" },
  { value: "executive", label: "👔 Executive (สำหรับส่ง/รับอีเมล ไม่ใช่งานปฏิบัติการ)" },
  { value: "viewer", label: "👁️ Viewer (ผู้เข้าชม - เข้าดูได้ทุกฟังก์ชัน แก้ไขไม่ได้)" },
];

const SQUAD_MEMBERSHIP_OPTIONS: Option[] = [
  { value: "alpha", label: "🔵 ทีม Alpha" },
  { value: "beta", label: "🟣 ทีม Beta" },
  { value: "both", label: "⚡ Alpha + Beta (ทั้ง 2 ทีม)" },
  { value: "none", label: "🟠 ทีม Delta" },
];

const DEFAULT_SQUAD_ROLE_OPTIONS: Option[] = [
  { value: "member", label: "👤 สมาชิกปฏิบัติการ (Header / Supporter)" },
  { value: "admin", label: "📋 Admin ประจำกลุ่ม (แบ่ง % งาน Admin)" },
];

const OKR_QUARTER_OPTIONS: Option[] = [
  { value: "Q1", label: "Q1 (ต.ค. - ธ.ค.)" },
  { value: "Q2", label: "Q2 (ม.ค. - มี.ค.)" },
  { value: "Q3", label: "Q3 (เม.ย. - มิ.ย.)" },
  { value: "Q4", label: "Q4 (ก.ค. - ก.ย.)" },
];

const PRICING_UNIT_OPTIONS: Option[] = [
  { value: "creative", label: "🎨 DESIGN (Creative Designer)" },
  { value: "content", label: "📝 CONTENT (Content Creator)" },
  { value: "pr", label: "📢 PR (Public Relations)" },
  { value: "internal", label: "💼 INTERNAL (งานภายในทีม CC)" },
];

const PRICING_UNIT_UPPER_OPTIONS: Option[] = [
  { value: "creative", label: "DESIGN (CREATIVE)" },
  { value: "content", label: "CONTENT" },
  { value: "pr", label: "PR" },
  { value: "internal", label: "INTERNAL" },
];

const KR_CURRENCY_OPTIONS: Option[] = [
  { value: "no", label: "ไม่ใช่ (นับเป็นจำนวน)" },
  { value: "yes", label: "ใช่ (เป็นยอดเงินบาท)" },
];

const R_COMPUTE_OPTIONS: Option[] = [
  { value: "auto", label: "⚡ คำนวณอัตโนมัติจากงาน" },
  { value: "manual", label: "✍️ กรอกสะสมเอง" },
];

type Assignee = MemberProfile;

type OKR = { 
  id: string; 
  type: string; 
  unit?: string;
  description: string; 
  target_value: string; 
  is_active: boolean; 
};

type ServicePricing = {
  id: string;
  unit: string;
  service_name: string;
  standard_price: number;
  lead_time_days?: number;
  description?: string;
  is_active: boolean;
};

// Default pricing fallback loaded dynamically from DEFAULT_STEP_PRICING (65 deliverables with lead times)
const DEFAULT_PRICING: Omit<ServicePricing, 'id'>[] = DEFAULT_STEP_PRICING.map(item => ({
  ...item,
  is_active: true
}));

export default function SetupModal({ onClose, isReadOnly = false }: { onClose: () => void; isReadOnly?: boolean }) {
  const [activeTab, setActiveTab] = useState<"team" | "okr" | "pricing" | "storage" | "sheets-sync" | "ai-control" | "advice-history" | "line-dispatch" | "ai-newsroom">("team");
  const [assignees, setAssignees] = useState<Assignee[]>([]);
  const [activeBriefs, setActiveBriefs] = useState<any[]>([]);
  const [okrs, setOkrs] = useState<OKR[]>([]);
  const [pricingList, setPricingList] = useState<ServicePricing[]>([]);
  const [okrSubTab, setOkrSubTab] = useState<"krs" | "tips" | "responsibility">("krs");
  const [okrState, setOkrState] = useState<OKRSettingsState>(getStoredOKRSettings);
  const [saveOKRSuccess, setSaveOKRSuccess] = useState<string | null>(null);
  const [manualR5Input, setManualR5Input] = useState<string>(() => (getStoredOKRSettings().manualMetrics?.r5Reach || 0).toString());
  const [manualR6Input, setManualR6Input] = useState<string>(() => (getStoredOKRSettings().manualMetrics?.r6Engagement || 0).toString());
  const [pricingUnitFilter, setPricingUnitFilter] = useState<string>("all");
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [isMounted, setIsMounted] = useState<boolean>(false);
  const [isResponsibilityLocked, setIsResponsibilityLocked] = useState<boolean>(true);
  const [isSavingOKR, setIsSavingOKR] = useState<boolean>(false);
  const [cloudSyncTime, setCloudSyncTime] = useState<string | null>(null);
  const [editFormData, setEditFormData] = useState<{
    service_name: string;
    unit: string;
    description: string;
    standard_price: number;
    lead_time_days: number;
  }>({ service_name: "", unit: "creative", description: "", standard_price: 0, lead_time_days: 3 });

  // Storage Quota State
  const [quotaStats, setQuotaStats] = useState<StorageQuotaStats | null>(null);
  const [loadingQuota, setLoadingQuota] = useState(false);
  const [isCleaning, setIsCleaning] = useState(false);
  const [cleanMessage, setCleanMessage] = useState<string | null>(null);
  const [showCleanConfirmModal, setShowCleanConfirmModal] = useState(false);

  const refreshQuotaStats = async () => {
    setLoadingQuota(true);
    try {
      const stats = await getStorageQuotaStats();
      setQuotaStats(stats);
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingQuota(false);
    }
  };

  useEffect(() => {
    if (activeTab === "storage") {
      refreshQuotaStats();
    }
  }, [activeTab]);

  const handlePurgeCompleted = async () => {
    setIsCleaning(true);
    try {
      const res = await purgeCompletedTaskAttachments();
      if (res.success) {
        setCleanMessage(`✅ ล้างไฟล์แนบงานที่เสร็จสิ้นแล้วเรียบร้อย (${res.purgedFilesCount} ไฟล์ คืนพื้นที่ ~${res.freedMb} MB) โดยเก็บประวัติงานไว้ครบถ้วน`);
        await refreshQuotaStats();
      } else {
        setCleanMessage(`❌ ไม่สามารถล้างไฟล์ได้: ${res.error}`);
      }
    } catch (e: any) {
      setCleanMessage(`❌ เกิดข้อผิดพลาด: ${e.message}`);
    } finally {
      setIsCleaning(false);
      setShowCleanConfirmModal(false);
    }
  };

  const handlePurgeLocalCache = () => {
    const res = purgeLocalCache("all_cache");
    setCleanMessage(
      `⚡ ล้างแคชเบราว์เซอร์สำเร็จเรียบร้อย! คืนพื้นที่ได้ ~${res.freedKb} KB (ลบแคชไป ${res.removedKeysCount} รายการ • ปัจจุบันเหลือ ${res.remainingKb} KB) โดยข้อมูลสำคัญและการเข้าสู่ระบบยังคงปลอดภัย 100%`
    );
    refreshQuotaStats();
  };

  const handleSafeVacuumPurgedRows = async () => {
    if (isReadOnly) {
      alert("โหมดผู้เข้าชม (Viewer Mode): เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถทำรายการนี้ได้");
      return;
    }
    const ok = confirm(
      "ยืนยันรัน Safe Vacuum ล้าง/บีบอัดข้อมูลขยะถาวร (Purged Rows) บน Supabase หรือไม่?\n\n" +
      "• ระบบจะล็อกตัวนับรหัสงาน (DS70, CT70, PR70, IT70, IDC70, RSP70) สูงสุดไว้ก่อน 100% ไม่ให้รหัสย้อนกลับ\n" +
      "• ล้างและบีบอัดเฉพาะแถวที่ถูกลบถาวรแล้ว (status = purged) ไม่กระทบงานปกติหรืองานในถังขยะพักไว้"
    );
    if (!ok) return;
    setIsCleaning(true);
    try {
      const res = await purgeOldPurgedTasksArchival(0);
      if (!res.success) {
        setCleanMessage(`❌ ปฏิเสธหรือเกิดข้อผิดพลาด: ${res.error || "ไม่สามารถรัน Safe Vacuum ได้"}`);
      } else {
        setCleanMessage(
          `🧹 Safe Vacuum สำเร็จ! จัดการแถวขยะ Purged ไป ${res.purgedCount} รายการ (ลบจริง ${res.physicallyDeletedCount || 0} แถว • บีบอัดคืนพื้นที่ ${res.compactedCount || 0} แถว • คืนพื้นที่ ~${res.freedKb || 0} KB) โดยรหัสงานและงานใช้งานจริงปลอดภัย 100%`
        );
      }
      await refreshQuotaStats();
    } catch (e: any) {
      setCleanMessage(`❌ เกิดข้อผิดพลาด: ${e.message}`);
    } finally {
      setIsCleaning(false);
    }
  };

  const handleExportBackup = async () => {
    const ok = await exportDatabaseBackup();
    if (ok) {
      alert("💾 ส่งออกไฟล์สำรองข้อมูลฐานข้อมูล CC System (JSON) สำเร็จเรียบร้อย!");
    } else {
      alert("❌ ส่งออกไฟล์สำรองข้อมูลไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
    }
  };
  
  const supabase = createClient();

  // Form states
  const [newAssignee, setNewAssignee] = useState({ 
    name: "", 
    fullName: "",
    position: "",
    phone: "",
    email: "", 
    unit: "creative", 
    role: "assignee" as AssigneeRole,
    squadMembership: "none" as SquadMembershipOption,
    defaultSquadRole: "member" as DefaultSquadRole,
  });

  const [editingMember, setEditingMember] = useState<MemberProfile | null>(null);
  const [copiedMemberId, setCopiedMemberId] = useState<string | null>(null);
  const [memberSatisfactionStats, setMemberSatisfactionStats] = useState<Record<string, { avg: number; count: number }>>({});

  // Quarterly Tracker state
  const currentYear = new Date().getFullYear();
  const [recordYear, setRecordYear] = useState<number>(currentYear);
  const [recordQuarter, setRecordQuarter] = useState<"Q1" | "Q2" | "Q3" | "Q4">("Q1");
  const [recordReach, setRecordReach] = useState<string>("");
  const [recordEngagement, setRecordEngagement] = useState<string>("");
  const [recordNote, setRecordNote] = useState<string>("");

  // CRUD Dialog States
  const [showAddKRModal, setShowAddKRModal] = useState(false);
  const [newKRForm, setNewKRForm] = useState({
    code: "",
    name: "",
    unit: "งาน",
    isCurrency: false
  });

  const [showAddRModal, setShowAddRModal] = useState(false);
  const [targetKRForR, setTargetKRForR] = useState<string>("");
  const [newRForm, setNewRForm] = useState({
    code: "",
    name: "",
    targetValue: 100,
    unit: "งาน",
    isCurrency: false,
    isPercentage: false,
    manualInput: false
  });

  const [showAddTIPModal, setShowAddTIPModal] = useState(false);
  const [newTIPForm, setNewTIPForm] = useState({
    code: "",
    name: "",
    description: "",
    baseTarget: 1000000,
    unit: "บาท",
    isCurrency: true,
    isPercentage: false
  });

  const [newOkr, setNewOkr] = useState({ 
    type: "KR", 
    unit: "all",
    description: "", 
    target_value: "" 
  });

  const [newPricing, setNewPricing] = useState({
    unit: "creative",
    service_name: "",
    standard_price: "",
    lead_time_days: "3",
    description: ""
  });

  const handleSaveAllOKRSettings = async (overrideState?: OKRSettingsState) => {
    const stateToSave: OKRSettingsState = {
      ...(overrideState || okrState),
      manualMetrics: {
        r5Reach: parseFloat(manualR5Input.replace(/,/g, '')) || 0,
        r6Engagement: parseFloat(manualR6Input.replace(/,/g, '')) || 0
      },
      lastUpdated: new Date().toISOString()
    };

    setOkrState(stateToSave);
    saveStoredOKRSettings(stateToSave);

    setIsSavingOKR(true);
    try {
      const res = await saveOKRSettingsToSupabase(stateToSave);
      if (res.success) {
        setIsResponsibilityLocked(true);
        setCloudSyncTime(stateToSave.lastUpdated || new Date().toISOString());
        setSaveOKRSuccess("✅ บันทึกเป้าหมาย KPI • TR • R เรียบร้อยแล้ว (จำค่าถาวร)");
        setTimeout(() => setSaveOKRSuccess(null), 3500);
      } else {
        setSaveOKRSuccess("✅ บันทึกลงเครื่องเรียบร้อยแล้ว");
        setTimeout(() => setSaveOKRSuccess(null), 3000);
      }
    } catch (e: any) {
      console.error("Save error:", e);
      saveStoredOKRSettings(stateToSave);
      setSaveOKRSuccess("✅ บันทึกลงเครื่องเรียบร้อยแล้ว");
      setTimeout(() => setSaveOKRSuccess(null), 3000);
    } finally {
      setIsSavingOKR(false);
    }
  };

  useEffect(() => {
    setIsMounted(true);
    fetchData();
  }, []);

  const fetchData = async () => {
    // 1. Fetch Assignees
    const { data: aData } = await supabase.from('assignees').select('*').order('created_at', { ascending: true });
    if (aData) {
      const parsed: Assignee[] = aData.map((a: any) => parseMemberRecord(a));
      setAssignees(sortMembersByCanonicalOrder(parsed));
    }
    
    // 2. Fetch OKRs & Cloud Synchronized OKR State
    try {
      const cloudState = await fetchOKRSettingsFromSupabase();
      if (cloudState) {
        setOkrState(cloudState);
        setManualR5Input((cloudState.manualMetrics?.r5Reach || 0).toString());
        setManualR6Input((cloudState.manualMetrics?.r6Engagement || 0).toString());
        if (cloudState.lastUpdated) {
          setCloudSyncTime(cloudState.lastUpdated || null);
        }
      }
    } catch (err) {
      console.warn("fetchOKRSettingsFromSupabase notice:", err);
    }

    const { data: oData } = await supabase.from('okr_settings').select('id, type, description, target_value, is_active, created_at').not('description', 'like', 'CONFIG_%').order('created_at', { ascending: true });
    if (oData) setOkrs(oData);

    // 3. Fetch Service Pricing (Cloud Sync with Supabase okr_settings)
    try {
      const cloudPricing = await fetchPricingFromCloud();
      setPricingList(cloudPricing as any);
    } catch (err) {
      console.warn('Error fetching pricing from cloud:', err);
    }

    // 4. Fetch Brief Satisfaction Stats & Active Briefs for Google Sheet Sync
    try {
      const { data: bData } = await supabase.from('briefs').select('*').neq('status', 'purged');
      if (bData) {
        const validBriefs = bData.filter((b: any) => b.status !== 'purged' && !b.details?.is_permanently_deleted);
        setActiveBriefs(validBriefs);

        const statsMap: Record<string, { avg: number; count: number }> = {};
        const tempSums: Record<string, { sum: number; count: number }> = {};
        validBriefs.forEach((b: any) => {
          if (b.details?.is_deleted) return;
          const score = b.details?.satisfaction_scores?.averagePercent;
          if (typeof score === 'number' && score > 0) {
            const mId = b.assignee_id;
            if (mId) {
              if (!tempSums[mId]) tempSums[mId] = { sum: 0, count: 0 };
              tempSums[mId].sum += score;
              tempSums[mId].count += 1;
            }
          }
        });
        Object.keys(tempSums).forEach(mId => {
          const { sum, count } = tempSums[mId];
          statsMap[mId] = {
            avg: Math.round(sum / count),
            count
          };
        });
        setMemberSatisfactionStats(statsMap);
      }
    } catch (e) {
      console.warn('Failed to load brief satisfaction stats in setup:', e);
    }
  };

  // --- TEAM ACTIONS ---
  const handleAddAssignee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) {
      alert("โหมดผู้เข้าชม (Viewer Mode): ไม่สามารถเพิ่มสมาชิกใหม่ได้");
      return;
    }
    const cleanName = newAssignee.name.trim();
    if (!cleanName) return;

    const encodedUnit = encodeMemberUnit(newAssignee.unit, newAssignee.role, {
      fullName: newAssignee.fullName,
      position: newAssignee.position,
      phone: newAssignee.phone,
      squads: membershipOptionToSquads(newAssignee.squadMembership),
      defaultSquadRole: newAssignee.defaultSquadRole,
    });

    // Architectural Safeguard: Preserve canonical UUIDs and prevent duplicate rows
    const canonical = resolveCanonicalAssignee(cleanName);
    const existingMember = assignees.find(
      (a) =>
        (canonical && a.id === canonical.id) ||
        a.name.trim().toLowerCase() === cleanName.toLowerCase()
    );

    if (existingMember) {
      await supabase
        .from('assignees')
        .update({
          name: canonical ? canonical.name : cleanName,
          email: newAssignee.email?.trim() || existingMember.email || null,
          unit: encodedUnit,
          is_active: true
        })
        .eq('id', existingMember.id);
    } else {
      const payload: Record<string, any> = {
        name: canonical ? canonical.name : cleanName,
        email: newAssignee.email?.trim() || null,
        unit: encodedUnit,
        is_active: true
      };
      if (canonical) {
        payload.id = canonical.id;
      }
      await supabase.from('assignees').upsert([payload]);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('cc_assignees_updated'));
    }

    setNewAssignee({ 
      name: "", 
      fullName: "",
      position: "",
      phone: "",
      email: "", 
      unit: "creative", 
      role: "assignee",
      squadMembership: "none",
      defaultSquadRole: "member",
    });
    fetchData();
  };

  const handleToggleAssigneeStatus = async (id: string, currentStatus: boolean) => {
    if (isReadOnly) return;
    await supabase.from('assignees').update({ is_active: !currentStatus }).eq('id', id);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('cc_assignees_updated'));
    }
    fetchData();
  };

  const handleToggleAssigneeRole = async (assignee: Assignee) => {
    if (isReadOnly) return;
    const cycle: Record<AssigneeRole, AssigneeRole> = {
      assignee: 'admin',
      admin: 'executive',
      executive: 'viewer',
      viewer: 'assignee'
    };
    const nextRole = cycle[assignee.role] || 'assignee';
    const encodedUnit = encodeMemberUnit(assignee.unit, nextRole, {
      fullName: assignee.fullName,
      position: assignee.position,
      phone: assignee.phone,
      cmuEmail: assignee.cmuEmail,
      enName: assignee.enName,
      lineUserId: assignee.lineUserId,
      squads: assignee.squads,
      defaultSquadRole: assignee.defaultSquadRole,
    });

    await supabase.from('assignees').update({ unit: encodedUnit }).eq('id', assignee.id);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('cc_assignees_updated'));
    }
    fetchData();
  };

  const handleUpdateMemberSquad = async (
    assignee: Assignee,
    nextOpt: SquadMembershipOption,
    nextSquadRole?: DefaultSquadRole
  ) => {
    if (isReadOnly) return;
    const nextSquads = membershipOptionToSquads(nextOpt);
    const resolvedSquadRole = nextSquadRole ?? assignee.defaultSquadRole ?? 'member';
    const encodedUnit = encodeMemberUnit(assignee.unit, assignee.role, {
      fullName: assignee.fullName,
      position: assignee.position,
      phone: assignee.phone,
      cmuEmail: assignee.cmuEmail,
      enName: assignee.enName,
      lineUserId: assignee.lineUserId,
      squads: nextSquads,
      defaultSquadRole: resolvedSquadRole,
    });

    setAssignees((prev) =>
      prev.map((m) =>
        m.id === assignee.id
          ? { ...m, squads: nextSquads, defaultSquadRole: resolvedSquadRole }
          : m
      )
    );

    await supabase.from('assignees').update({ unit: encodedUnit }).eq('id', assignee.id);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('cc_assignees_updated'));
    }
    fetchData();
  };

  const handleResetDefaultSquads = async () => {
    if (isReadOnly) return;
    if (
      !confirm(
        "ยืนยันรีเซ็ตการจัดกลุ่มทีม Alpha, Beta & Delta เป็นค่าเริ่มต้นหรือไม่?\n\n" +
        "• ทีม Alpha: พิม AC, นิน MTN, เอ็นจอย SLR, เตนท์ TC, ต้า TTY (Admin)\n" +
        "• ทีม Beta: จอย RL, เยียร์ LLP, แก้ว KYK, โอ๊ต CNB, ต้า TTY (Admin)\n" +
        "• ทีม Delta: จ๊อบ AA, วา WK, ก้อง IK"
      )
    ) {
      return;
    }

    const operationalList = assignees.filter((a) => a.role !== 'executive' && a.role !== 'viewer');
    for (const member of operationalList) {
      const def = DEFAULT_SQUAD_CONFIG_BY_ID[member.id] || { squads: [], defaultSquadRole: 'member' as DefaultSquadRole };
      const encodedUnit = encodeMemberUnit(member.unit, member.role, {
        fullName: member.fullName,
        position: member.position,
        phone: member.phone,
        cmuEmail: member.cmuEmail,
        enName: member.enName,
        lineUserId: member.lineUserId,
        squads: def.squads,
        defaultSquadRole: def.defaultSquadRole,
      });
      await supabase.from('assignees').update({ unit: encodedUnit }).eq('id', member.id);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('cc_assignees_updated'));
    }
    fetchData();
  };

  const handleSaveEditMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    if (!editingMember) return;

    const encodedUnit = encodeMemberUnit(editingMember.unit, editingMember.role, {
      fullName: editingMember.fullName,
      position: editingMember.position,
      phone: editingMember.phone,
      cmuEmail: editingMember.cmuEmail,
      enName: editingMember.enName,
      lineUserId: editingMember.lineUserId,
      squads: editingMember.squads,
      defaultSquadRole: editingMember.defaultSquadRole,
    });

    await supabase.from('assignees').update({
      name: editingMember.name.trim(),
      email: editingMember.email?.trim() || null,
      unit: encodedUnit,
      is_active: editingMember.isActive
    }).eq('id', editingMember.id);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('cc_assignees_updated'));
    }
    setEditingMember(null);
    fetchData();
  };

  const handleDeleteAssignee = async (id: string, name: string) => {
    if (isReadOnly) return;

    const confirmed = confirm(
      `ยืนยันการลบรายชื่อ "${name}" ออกจากระบบหรือไม่?\n\n` +
      `• ชื่อจะหายไปจากทุกหน้าในระบบ และถูกนำออกจากตารางแบ่งค่า R01–R08 ทันที (โดยไม่รีเซ็ต % ของสมาชิกคนอื่น)\n` +
      `• งานที่ยังทำไม่เสร็จ (Pending / In Progress) จะถูกนำชื่อออกจากผู้ช่วย/ผู้รับผิดชอบอัตโนมัติ\n` +
      `• งานที่เสร็จแล้ว (Completed) จะยังคงข้อความชื่อ "${name}" ไว้ในประวัติใบงาน และยังคงนับยอดเงินเข้า KPI • TR • R ของทีมตามปกติ`
    );
    if (!confirmed) return;

    try {
      // 1. เรียกผ่าน Server-Side Admin API Guard เพื่อตรวจสอบสิทธิ์ Admin จริงบนเซิร์ฟเวอร์และล้าง FK / เก็บประวัติ Completed อย่างปลอดภัย
      const serverRes = await callServerAdminAction("delete_team_member", {
        memberId: id,
        memberName: name,
      });
      if (!serverRes.success) {
        throw new Error(serverRes.error || "ไม่มีสิทธิ์ระดับผู้ดูแลระบบ (Admin)");
      }

      // 2. นำเฉพาะแถวของสมาชิกคนนี้ออกจากตารางจัดสรรค่า R01–R08 โดยไม่รีเซ็ตสัดส่วนคนอื่น
      const updatedOkr = await removeMemberFromOKRSettings(id, name);
      setOkrState(updatedOkr);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('cc_assignees_updated'));
        window.dispatchEvent(new Event('cc_tasks_updated'));
      }
      fetchData();
    } catch (err: any) {
      console.error('Failed to delete assignee cleanly:', err);
      alert('เกิดข้อผิดพลาดในการลบรายชื่อ: ' + (err?.message || 'กรุณาลองใหม่อีกครั้ง'));
    }
  };

  const handleCopySurveyLink = (member: Assignee) => {
    const url = getMemberSurveyUrl(member.id);
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(url);
      setCopiedMemberId(member.id);
      setTimeout(() => setCopiedMemberId(null), 2500);
    }
  };

  // --- OKR ACTIONS ---
  const handleAddOkr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOkr.description) return;
    await supabase.from('okr_settings').insert([newOkr]);
    setNewOkr({ type: "KR", unit: "all", description: "", target_value: "" });
    fetchData();
  };

  const handleToggleOkr = async (id: string, currentStatus: boolean) => {
    await supabase.from('okr_settings').update({ is_active: !currentStatus }).eq('id', id);
    fetchData();
  };

  const handleDeleteOkr = async (id: string) => {
    if (confirm('คุณต้องการลบเป้าหมาย OKR นี้ใช่หรือไม่?')) {
      await supabase.from('okr_settings').delete().eq('id', id);
      fetchData();
    }
  };

  // --- PRICING ACTIONS ---
  const handleAddPricing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPricing.service_name || !newPricing.standard_price) return;

    const priceNum = parseFloat(newPricing.standard_price.replace(/,/g, '')) || 0;
    const leadTimeNum = parseInt(newPricing.lead_time_days || '3', 10) || 3;
    const newEntry = {
      unit: newPricing.unit,
      service_name: newPricing.service_name,
      standard_price: priceNum,
      lead_time_days: leadTimeNum,
      description: newPricing.description,
      is_active: true
    };

    const localItem: ServicePricing = {
      ...newEntry,
      id: 'price-' + Date.now()
    };
    const updated = [...pricingList, localItem];
    setPricingList(updated);
    await savePricingToCloud(updated as any);

    setNewPricing({ unit: "creative", service_name: "", standard_price: "", lead_time_days: "3", description: "" });
  };

  const handleStartEditRow = (p: ServicePricing) => {
    setEditingRowId(p.id);
    setEditFormData({
      service_name: p.service_name,
      unit: p.unit,
      description: p.description || "",
      standard_price: Number(p.standard_price) || 0,
      lead_time_days: p.lead_time_days || 3
    });
  };

  const handleCancelEditRow = () => {
    setEditingRowId(null);
  };

  const handleSaveEditRow = async (id: string) => {
    if (!editFormData.service_name.trim()) {
      alert("กรุณาระบุชื่องาน / รายการ");
      return;
    }
    const updatePayload = {
      service_name: editFormData.service_name.trim(),
      unit: editFormData.unit,
      description: editFormData.description.trim(),
      standard_price: Number(editFormData.standard_price) || 0,
      lead_time_days: Number(editFormData.lead_time_days) || 3
    };

    const updated = pricingList.map(p => p.id === id ? { ...p, ...updatePayload } : p);
    setPricingList(updated);
    await savePricingToCloud(updated as any);
    setEditingRowId(null);
  };

  const handleDeletePricing = async (id: string, name: string) => {
    if (confirm(`คุณต้องการลบราคางาน "${name}" ใช่หรือไม่?`)) {
      const updated = pricingList.filter(p => p.id !== id);
      setPricingList(updated);
      await savePricingToCloud(updated as any);
    }
  };

  const handleResetStandardLeadTimes = async () => {
    if (confirm("ต้องการอัปเดตระยะเวลาเฉลี่ย (Lead Time) ทุกรายการให้เป็นไปตามจริงมาตรฐานทั่วไปของแต่ละงานใช่หรือไม่?")) {
      const updated = pricingList.map(p => ({
        ...p,
        lead_time_days: getStandardLeadTimeForService(p.service_name)
      }));
      setPricingList(updated);
      await savePricingToCloud(updated as any);
      if (typeof window !== 'undefined') {
        localStorage.setItem('cc_service_pricing', JSON.stringify(updated));
      }
      alert("อัปเดตระยะเวลาเฉลี่ยมาตรฐานจริงทุกรายการเรียบร้อยแล้วครับ");
    }
  };

  const getUnitColor = (unit: string) => {
    switch (unit?.toLowerCase()) {
      case 'creative': return 'bg-purple-100 text-[#8b5cf6] border-purple-200';
      case 'content': return 'bg-pink-100 text-[#ec4899] border-pink-200';
      case 'pr': return 'bg-blue-100 text-[#1877F2] border-blue-200';
      case 'internal': return 'bg-zinc-100 text-[#27272a] border-zinc-300';
      case 'management': return 'bg-amber-100 text-[#b45309] border-amber-200';
      default: return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  const filteredPricing = pricingUnitFilter === 'all' 
    ? pricingList 
    : pricingList.filter(p => p.unit?.toLowerCase() === pricingUnitFilter.toLowerCase());

  if (!isMounted) return null;

  return createPortal(
    <div className="fixed inset-0 bg-[#181a1c]/90 backdrop-blur-md z-[9999] flex items-center justify-center p-2 sm:p-3 animate-in fade-in duration-200">
      <div className="bg-white w-full max-w-[99vw] 2xl:max-w-[1850px] h-[96vh] max-h-[96vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100 bg-slate-50/50">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-800">System Setup & Control</h2>
            <p className="text-xs text-slate-500 mt-0.5">จัดการทีมงาน, กำหนด OKRs/KPIs และปรับราคางานหลังบ้าน</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-200/60 rounded-full transition-colors text-slate-500">
            <X size={20} />
          </button>
        </div>

        {/* Read-Only Viewer Mode Notice Banner */}
        {isReadOnly && (
          <div className="bg-cyan-50 border-b border-cyan-200 px-6 py-2.5 flex items-center justify-between text-cyan-900 text-xs font-semibold">
            <div className="flex items-center gap-2">
              <Eye size={16} className="text-cyan-600 shrink-0" />
              <span>โหมดผู้เข้าชม (Viewer Mode) • ดูการตั้งค่าระบบได้ทุกส่วนแบบอ่านอย่างเดียว (Read-Only) ไม่สามารถแก้ไข บันทึก หรือลบข้อมูลได้</span>
            </div>
            <span className="bg-cyan-100 text-cyan-800 text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider border border-cyan-300">
              Read Only
            </span>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex px-4 sm:px-6 pt-3 border-b border-slate-100 gap-2 sm:gap-5 md:gap-6 bg-white overflow-x-auto custom-scrollbar select-none scroll-smooth">
          <button 
            onClick={() => setActiveTab("team")}
            className={`pb-3 font-semibold text-sm flex items-center gap-2 border-b-2 transition-all shrink-0 whitespace-nowrap ${
              activeTab === "team" ? "border-primary text-primary" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <User size={16} /> Manage Team
          </button>
          
          <button 
            onClick={() => setActiveTab("okr")}
            className={`pb-3 font-semibold text-sm flex items-center gap-2 border-b-2 transition-all shrink-0 whitespace-nowrap ${
              activeTab === "okr" ? "border-primary text-primary" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Target size={16} /> KPI • TR • R
          </button>

          <button 
            onClick={() => setActiveTab("pricing")}
            className={`pb-3 font-semibold text-sm flex items-center gap-2 border-b-2 transition-all shrink-0 whitespace-nowrap ${
              activeTab === "pricing" ? "border-primary text-primary" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <DollarSign size={16} /> Service Pricing
          </button>

          <button 
            onClick={() => setActiveTab("storage")}
            className={`pb-3 font-semibold text-sm flex items-center gap-2 border-b-2 transition-all shrink-0 whitespace-nowrap ${
              activeTab === "storage" ? "border-primary text-primary" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Database size={16} /> Storage
          </button>

          <button 
            onClick={() => setActiveTab("line-dispatch")}
            className={`pb-3 font-semibold text-sm flex items-center gap-2 border-b-2 transition-all shrink-0 whitespace-nowrap ${
              activeTab === "line-dispatch" 
                ? "border-emerald-600 text-emerald-700 font-bold" 
                : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
          >
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <BellRing size={16} className="text-emerald-600" />
            <span>LINE Dispatch &amp; Scheduler</span>
          </button>

          <button 
            onClick={() => setActiveTab("sheets-sync")}
            className={`pb-3 font-semibold text-sm flex items-center gap-2 border-b-2 transition-all shrink-0 whitespace-nowrap ${
              activeTab === "sheets-sync" ? "border-primary text-primary" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <FileSpreadsheet size={16} /> Google Sheet Sync
          </button>

          <button 
            onClick={() => setActiveTab("ai-control")}
            className={`pb-3 font-semibold text-sm flex items-center gap-2 border-b-2 transition-all shrink-0 whitespace-nowrap ${
              activeTab === "ai-control" ? "border-primary text-primary" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Sparkles size={16} /> AI Control &amp; Guardrails
          </button>

          <button 
            onClick={() => setActiveTab("advice-history")}
            className={`pb-3 font-semibold text-sm flex items-center gap-2 border-b-2 transition-all shrink-0 whitespace-nowrap ${
              activeTab === "advice-history" ? "border-primary text-primary" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <ShieldCheck size={16} /> Advice History
          </button>

          {!isReadOnly && (
            <button
              onClick={() => setActiveTab("ai-newsroom")}
              className={`pb-3 font-semibold text-sm flex items-center gap-2 border-b-2 transition-all shrink-0 whitespace-nowrap ${
                activeTab === "ai-newsroom"
                  ? "border-amber-500 text-amber-700 font-bold"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Sparkles size={16} className="text-amber-500" />
              <span>Agentic AI Newsroom (Sandbox)</span>
            </button>
          )}
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-6 bg-slate-50/50 custom-scrollbar">
          
          {/* TAB 1: MANAGE TEAM */}
          {activeTab === "team" && (
            <div className="space-y-6">
              {/* Squad Overview Card: Team Alpha, Team Beta & Team Delta */}
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                      <Users size={16} className="text-blue-600" />
                      การจัดกลุ่มทีมรับผิดชอบงาน (Team Alpha • Team Beta • Team Delta)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      กำหนดว่าสมาชิกแต่ละคนอยู่ทีม Alpha, ทีม Beta, อยู่ทั้ง 2 ทีม (เช่น Admin) หรือทีม Delta สามารถปรับเปลี่ยนในตารางด้านล่างได้ตลอดเวลาตามความเหมาะสม
                    </p>
                  </div>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={handleResetDefaultSquads}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 flex items-center gap-1.5 shrink-0 transition-all cursor-pointer"
                    >
                      <RotateCcw size={13} />
                      <span>ค่าเริ่มต้น Alpha / Beta / Delta</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {/* Team Alpha Summary */}
                  <div className="p-3.5 rounded-xl bg-blue-50/50 border border-blue-200/80 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm sm:text-base font-black text-blue-800 uppercase tracking-tight flex items-center gap-2">
                        <span className="w-1.5 h-5 rounded-full bg-blue-600" />
                        TEAM ALPHA
                      </span>
                      <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                        {getSquadMembers(assignees, "alpha").length} คน
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {getSquadMembers(assignees, "alpha").map((m) => (
                        <span
                          key={m.id}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border ${
                            m.defaultSquadRole === "admin"
                              ? "bg-teal-50 text-teal-800 border-teal-200"
                              : "bg-white text-slate-800 border-blue-200"
                          }`}
                        >
                          <span>{m.name}</span>
                          {m.defaultSquadRole === "admin" && (
                            <span className="text-[9.5px] font-mono px-1 rounded bg-teal-600 text-white">Admin</span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Team Beta Summary */}
                  <div className="p-3.5 rounded-xl bg-violet-50/50 border border-violet-200/80 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm sm:text-base font-black text-violet-800 uppercase tracking-tight flex items-center gap-2">
                        <span className="w-1.5 h-5 rounded-full bg-violet-600" />
                        TEAM BETA
                      </span>
                      <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-violet-100 text-violet-800">
                        {getSquadMembers(assignees, "beta").length} คน
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {getSquadMembers(assignees, "beta").map((m) => (
                        <span
                          key={m.id}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border ${
                            m.defaultSquadRole === "admin"
                              ? "bg-teal-50 text-teal-800 border-teal-200"
                              : "bg-white text-slate-800 border-violet-200"
                          }`}
                        >
                          <span>{m.name}</span>
                          {m.defaultSquadRole === "admin" && (
                            <span className="text-[9.5px] font-mono px-1 rounded bg-teal-600 text-white">Admin</span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Team Delta Summary */}
                  <div className="p-3.5 rounded-xl bg-amber-50/50 border border-amber-200/80 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm sm:text-base font-black text-amber-800 uppercase tracking-tight flex items-center gap-2">
                        <span className="w-1.5 h-5 rounded-full bg-amber-500" />
                        TEAM DELTA
                      </span>
                      <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                        {
                          assignees.filter(
                            (a) =>
                              a.isActive &&
                              a.role !== "executive" &&
                              a.role !== "viewer" &&
                              (!a.squads || a.squads.length === 0)
                          ).length
                        }{" "}
                        คน
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {assignees
                        .filter(
                          (a) =>
                            a.isActive &&
                            a.role !== "executive" &&
                            a.role !== "viewer" &&
                            (!a.squads || a.squads.length === 0)
                        )
                        .map((m) => (
                          <span
                            key={m.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-white text-slate-800 border border-amber-200"
                          >
                            {m.name}
                          </span>
                        ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Add Member Form */}
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                    <Plus size={16} className="text-primary" /> เพิ่มสมาชิกใหม่ในทีม (Add Team Member / Executive)
                  </h3>
                  <span className="text-xs text-slate-500">กำหนดบทบาท Assignee, Admin หรือ Executive</span>
                </div>

                <form onSubmit={handleAddAssignee} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    {/* ชื่อเรียก / ชื่อเล่น */}
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        ชื่อ / ชื่อเล่น (Display Name) <span className="text-rose-500">*</span>
                      </label>
                      <input 
                        type="text" 
                        required 
                        value={newAssignee.name} 
                        onChange={e => setNewAssignee({...newAssignee, name: e.target.value})} 
                        className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:ring-1 focus:ring-primary focus:border-primary" 
                        placeholder="เช่น จ๊อบ AA, ดร.ชาญชัย" 
                      />
                    </div>

                    {/* ชื่อจริง-นามสกุล */}
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        ชื่อจริง-นามสกุล (Official Name)
                      </label>
                      <input 
                        type="text" 
                        value={newAssignee.fullName} 
                        onChange={e => setNewAssignee({...newAssignee, fullName: e.target.value})} 
                        className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:ring-1 focus:ring-primary focus:border-primary" 
                        placeholder="เช่น นายอดิชาญพงศ์ วรรณกุล" 
                      />
                    </div>

                    {/* ตำแหน่ง */}
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        ตำแหน่งทางการ (Position)
                      </label>
                      <input 
                        type="text" 
                        value={newAssignee.position} 
                        onChange={e => setNewAssignee({...newAssignee, position: e.target.value})} 
                        className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:ring-1 focus:ring-primary focus:border-primary" 
                        placeholder="เช่น ผู้อำนวยการอุทยานฯ, CC Lead" 
                      />
                    </div>

                    {/* เบอร์โทรศัพท์ */}
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        เบอร์โทรศัพท์ (Phone)
                      </label>
                      <input 
                        type="tel" 
                        value={newAssignee.phone} 
                        onChange={e => setNewAssignee({...newAssignee, phone: e.target.value})} 
                        className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:ring-1 focus:ring-primary focus:border-primary font-mono" 
                        placeholder="เช่น 081-883-4920" 
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    {/* อีเมล */}
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">อีเมล (Email)</label>
                      <input 
                        type="email" 
                        value={newAssignee.email} 
                        onChange={e => setNewAssignee({...newAssignee, email: e.target.value})} 
                        className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:ring-1 focus:ring-primary focus:border-primary" 
                        placeholder="member@step.cmu.ac.th" 
                      />
                    </div>

                    {/* สายงาน (Unit) */}
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">สายงาน (Unit)</label>
                      <CustomSelect
                        value={newAssignee.unit}
                        onChange={(val) => setNewAssignee({ ...newAssignee, unit: val })}
                        options={ASSIGNEE_UNIT_OPTIONS}
                        triggerClassName="w-full text-left text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white hover:border-slate-400 transition-colors shadow-2xs font-medium"
                        dropdownClassName="w-full shadow-xl border-slate-200 z-[100]"
                      />
                    </div>

                    {/* สังกัดทีมย่อย (Alpha / Beta) */}
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">สังกัดทีม (Alpha / Beta)</label>
                      <CustomSelect
                        value={newAssignee.squadMembership}
                        onChange={(val) => setNewAssignee({ ...newAssignee, squadMembership: val as SquadMembershipOption })}
                        options={SQUAD_MEMBERSHIP_OPTIONS}
                        triggerClassName="w-full text-left text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white hover:border-slate-400 transition-colors shadow-2xs font-medium"
                        dropdownClassName="w-full shadow-xl border-slate-200 z-[100]"
                      />
                    </div>

                    {/* สิทธิ์ใช้งาน (Role) */}
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">สิทธิ์ใช้งาน (Role)</label>
                      <CustomSelect
                        value={newAssignee.role}
                        onChange={(val) => setNewAssignee({ ...newAssignee, role: val as AssigneeRole })}
                        options={ASSIGNEE_ROLE_OPTIONS}
                        triggerClassName="w-full text-left text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white hover:border-slate-400 transition-colors shadow-2xs font-medium"
                        dropdownClassName="w-full shadow-xl border-slate-200 z-[100]"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button 
                      type="submit" 
                      className="bg-primary hover:bg-primary/90 text-white px-5 py-2 rounded-lg font-semibold text-sm flex items-center gap-1.5 shadow-sm transition-all"
                    >
                      <Plus size={16} /> บันทึกเพิ่มสมาชิก
                    </button>
                  </div>
                </form>
              </div>

              {/* Members Table */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
                  <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    รายชื่อสมาชิกและ Executive ทั้งหมด ({assignees.length} คน)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    *คลิกที่ป้ายบทบาทเพื่อสลับสิทธิ์ หรือกดไอคอนดินสอเพื่อแก้ไขข้อมูลทางการ
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-semibold">
                      <tr>
                        <th className="px-4 py-3 min-w-[150px]">สมาชิก (ชื่อเรียก / ชื่อจริง)</th>
                        <th className="px-3.5 py-3 max-w-[220px]">ตำแหน่งทางการ</th>
                        <th className="px-3.5 py-3 whitespace-nowrap">เบอร์โทรศัพท์</th>
                        <th className="px-3.5 py-3 max-w-[180px]">อีเมล</th>
                        <th className="px-3 py-3 text-center whitespace-nowrap">ทีม (Alpha / Beta)</th>
                        <th className="px-3 py-3 text-center whitespace-nowrap">Unit</th>
                        <th className="px-3 py-3 text-center whitespace-nowrap">บทบาท (Role)</th>
                        <th className="px-3 py-3 text-center whitespace-nowrap">สถานะ</th>
                        <th className="px-3.5 py-3 text-center whitespace-nowrap">แบบประเมิน</th>
                        <th className="px-3.5 py-3 text-right whitespace-nowrap">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {assignees.map(a => (
                        <tr key={a.id} className={`hover:bg-slate-50/80 transition-colors ${!a.isActive ? "opacity-50 bg-slate-50" : ""}`}>
                          <td className="px-4 py-2.5">
                            <div className="font-bold text-slate-800 text-sm leading-tight">{a.name}</div>
                            {a.fullName && a.fullName !== a.name ? (
                              <div className="text-xs text-slate-500 font-medium leading-tight mt-0.5">{a.fullName}</div>
                            ) : null}
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-700 text-xs leading-snug max-w-[220px]">
                            {a.position || "-"}
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-600 font-mono text-xs whitespace-nowrap">
                            {a.phone || "-"}
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-500 text-xs max-w-[180px] truncate" title={a.email || ""}>
                            {a.email || "-"}
                          </td>
                          <td className="px-3 py-2.5 text-center whitespace-nowrap">
                            {a.role === "executive" || a.role === "viewer" ? (
                              <span className="text-[11px] text-slate-400">-</span>
                            ) : (
                              <div className="flex flex-col items-center gap-1 min-w-[138px]">
                                <select
                                  disabled={isReadOnly}
                                  value={squadsToMembershipOption(a.squads)}
                                  onChange={(e) =>
                                    handleUpdateMemberSquad(a, e.target.value as SquadMembershipOption)
                                  }
                                  className={`text-[11px] font-bold px-2.5 py-1 rounded-full border cursor-pointer focus:outline-none transition-colors ${
                                    squadsToMembershipOption(a.squads) === "alpha"
                                      ? "bg-blue-50 text-blue-800 border-blue-200"
                                      : squadsToMembershipOption(a.squads) === "beta"
                                      ? "bg-violet-50 text-violet-800 border-violet-200"
                                      : squadsToMembershipOption(a.squads) === "both"
                                      ? "bg-teal-50 text-teal-800 border-teal-200"
                                      : "bg-amber-50 text-amber-800 border-amber-200"
                                  }`}
                                >
                                  <option value="alpha">🔵 ทีม Alpha</option>
                                  <option value="beta">🟣 ทีม Beta</option>
                                  <option value="both">⚡ Alpha + Beta</option>
                                  <option value="none">🟠 ทีม Delta</option>
                                </select>
                                {squadsToMembershipOption(a.squads) !== "none" && (
                                  <button
                                    type="button"
                                    disabled={isReadOnly}
                                    onClick={() =>
                                      handleUpdateMemberSquad(
                                        a,
                                        squadsToMembershipOption(a.squads),
                                        a.defaultSquadRole === "admin" ? "member" : "admin"
                                      )
                                    }
                                    className={`text-[10px] px-2 py-0.2 rounded-full border font-semibold transition-all cursor-pointer ${
                                      a.defaultSquadRole === "admin"
                                        ? "bg-teal-600 text-white border-teal-700"
                                        : "bg-white text-slate-400 border-slate-200 hover:text-teal-700 hover:border-teal-300"
                                    }`}
                                    title="คลิกเพื่อตั้งเป็น Admin ประจำกลุ่ม (เช่น ต้า TTY)"
                                  >
                                    {a.defaultSquadRole === "admin" ? "📋 Admin ประจำทีม" : "ตั้งเป็น Admin ทีม"}
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-center whitespace-nowrap">
                            <span className={`uppercase text-[10px] font-bold px-2 py-0.5 rounded border ${getUnitColor(a.unit)}`}>
                              {a.unit}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-center whitespace-nowrap">
                            <button
                              onClick={() => handleToggleAssigneeRole(a)}
                              disabled={isReadOnly}
                              className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full font-semibold transition-all border ${
                                a.role === 'admin'
                                  ? "bg-slate-900 text-amber-300 border-slate-700 shadow-sm"
                                  : a.role === 'executive'
                                  ? "bg-indigo-50 text-indigo-800 border-indigo-200 shadow-2xs font-bold"
                                  : a.role === 'viewer'
                                  ? "bg-cyan-50 text-cyan-800 border-cyan-200 shadow-2xs font-bold"
                                  : "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200"
                              } ${!isReadOnly ? "hover:scale-105 cursor-pointer" : "opacity-90 cursor-default"}`}
                              title={isReadOnly ? "โหมดผู้เข้าชม (Read-Only)" : "คลิกเพื่อสลับบทบาท (Assignee -> Admin -> Executive -> Viewer)"}
                            >
                              {a.role === 'admin' ? (
                                <>
                                  <Shield size={12} className="text-amber-400" /> Admin
                                </>
                              ) : a.role === 'executive' ? (
                                <>
                                  <Briefcase size={12} className="text-indigo-600" /> Executive
                                </>
                              ) : a.role === 'viewer' ? (
                                <>
                                  <Eye size={12} className="text-cyan-600" /> Viewer
                                </>
                              ) : (
                                <>
                                  <User size={12} /> Assignee
                                </>
                              )}
                            </button>
                          </td>
                          <td className="px-3 py-2.5 text-center whitespace-nowrap">
                            <button 
                              onClick={() => handleToggleAssigneeStatus(a.id, a.isActive)}
                              className={`text-xs px-2.5 py-1 rounded-full font-medium transition-colors ${
                                a.isActive ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200" : "bg-rose-100 text-rose-700 hover:bg-rose-200"
                              }`}
                            >
                              {a.isActive ? "Active" : "Inactive"}
                            </button>
                          </td>
                          <td className="px-3.5 py-2.5 text-center whitespace-nowrap">
                            <div className="flex flex-col items-center justify-center gap-1">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleCopySurveyLink(a)}
                                  className={`inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg font-medium transition-all ${
                                    copiedMemberId === a.id
                                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold shadow-2xs"
                                      : "bg-amber-50 text-amber-800 border border-amber-200/80 hover:bg-amber-100 hover:border-amber-300 shadow-2xs"
                                  }`}
                                  title="คัดลอกลิงก์แบบประเมินเฉพาะบุคคล (ไม่แสดงชื่อใน URL หรือหน้าฟอร์ม เพื่อความเป็นกลาง)"
                                >
                                  {copiedMemberId === a.id ? (
                                    <>
                                      <Check size={12} className="text-emerald-600" /> คัดลอกแล้ว!
                                    </>
                                  ) : (
                                    <>
                                      <Link2 size={12} className="text-amber-600" /> ลิงก์ประเมิน
                                    </>
                                  )}
                                </button>
                                <a
                                  href={getMemberSurveyUrl(a.id)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-md transition-colors"
                                  title="เปิดดูหน้าแบบประเมิน (ไม่ระบุชื่อ) ในแท็บใหม่"
                                >
                                  <ExternalLink size={13} />
                                </a>
                              </div>
                              {memberSatisfactionStats[a.id]?.count > 0 ? (
                                <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50/80 px-2 py-0.5 rounded-full border border-emerald-200/60" title={`คะแนนเฉลี่ย ${memberSatisfactionStats[a.id].avg}% จากการประเมิน ${memberSatisfactionStats[a.id].count} งาน`}>
                                  <Star size={10} className="fill-amber-400 text-amber-500" />
                                  <span>{memberSatisfactionStats[a.id].avg}% ({memberSatisfactionStats[a.id].count} งาน)</span>
                                </div>
                              ) : (
                                <div className="text-[10px] text-slate-400">
                                  ยังไม่มีประเมิน
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => setEditingMember({ ...a })}
                                className="p-1.5 text-slate-500 hover:text-primary hover:bg-primary/10 rounded-md transition-colors"
                                title="แก้ไขข้อมูลทางการ (ชื่อจริง, ตำแหน่ง, เบอร์โทร)"
                              >
                                <Edit2 size={15} />
                              </button>
                              <button
                                onClick={() => handleDeleteAssignee(a.id, a.name)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                                title="ลบสมาชิก"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {assignees.length === 0 && (
                        <tr>
                          <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                            ยังไม่มีรายชื่อสมาชิกในทีม กรุณาเพิ่มข้อมูลด้านบน
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: MANAGE KPI • TR (TR01–TR03) • R (R01–R08) */}
          {activeTab === "okr" && (
            <div className="space-y-5 animate-in fade-in duration-150">
              
              {/* Header Banner & Sub Tabs */}
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                      <Target size={18} className="text-primary" />
                      ระบบจัดการเป้าหมายและตัวชี้วัด KPI • TR (TR01–TR03) • R (R01–R08)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      กำหนดค่าเป้าหมายองค์กร (KPI 1, 2, 4, 5, 14), เป้าหมายทีม (TR01–TR03) และสัดส่วนความรับผิดชอบรายบุคคล (R01–R08)
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        if (confirm("คุณต้องการคืนค่าเริ่มต้นมาตรฐานของ KPI • TR01–TR03 • R01–R08 และหารสัดส่วนความรับผิดชอบเท่ากันทุกคนใช่หรือไม่?")) {
                          const ops = assignees.filter(a => a.role !== 'executive' && !(a.unit || '').includes('|executive'));
                          const equalShares = distributeEqualPercentages(ops.length || 12);
                          const newResp = ops.map((a, idx) => {
                            const pct = equalShares[idx] ?? 0;
                            const rResp: Record<string, number> = {};
                            DEFAULT_KRS.flatMap(k => k.rMetrics).forEach(r => {
                              rResp[r.code] = pct;
                            });
                            return {
                              memberId: a.id,
                              memberName: a.name,
                              rResponsibilities: rResp,
                              tipResponsibilities: {}
                            };
                          });
                          const resetState: OKRSettingsState = {
                            schemaVersion: 3,
                            krs: DEFAULT_KRS,
                            tips: [],
                            memberResponsibilities: newResp,
                            manualMetrics: { r5Reach: 0, r6Engagement: 0 }
                          };
                          setOkrState(resetState);
                          saveStoredOKRSettings(resetState);
                          setSaveOKRSuccess("คืนค่าเริ่มต้นมาตรฐาน TR01–TR03 / R01–R08 เรียบร้อยแล้ว");
                          setTimeout(() => setSaveOKRSuccess(null), 3000);
                        }
                      }}
                      className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 flex items-center gap-1.5 transition-all"
                    >
                      <RotateCcw size={13} /> คืนค่าเริ่มต้นมาตรฐาน
                    </button>

                    <button
                      type="button"
                      disabled={isSavingOKR}
                      onClick={() => handleSaveAllOKRSettings()}
                      className="text-xs font-bold px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white flex items-center gap-1.5 shadow-xs transition-all hover:scale-[1.02]"
                    >
                      {isSavingOKR ? <RefreshCw size={14} className="animate-spin text-amber-400" /> : <Save size={14} className="text-amber-400" />}
                      <span>บันทึกการตั้งค่าทั้งหมด</span>
                    </button>
                  </div>
                </div>

                {saveOKRSuccess && (
                  <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-3.5 py-2 rounded-xl flex items-center gap-2 font-medium animate-in fade-in">
                    <CheckCircle2 size={15} className="text-emerald-600" />
                    <span>{saveOKRSuccess}</span>
                  </div>
                )}

                {/* Sub-Navigation Tabs */}
                <div className="flex flex-wrap gap-2 p-1 bg-slate-100 rounded-xl w-fit">
                  <button
                    type="button"
                    onClick={() => setOkrSubTab("krs")}
                    className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 ${
                      okrSubTab === "krs"
                        ? "bg-white text-slate-900 shadow-2xs font-extrabold"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <span>🎯</span> 1. ตารางเป้าหมายหลัก KPI • TR (TR01–TR03) • R (R01–R08)
                  </button>

                  <button
                    type="button"
                    onClick={() => setOkrSubTab("responsibility")}
                    className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 ${
                      okrSubTab === "responsibility"
                        ? "bg-white text-slate-900 shadow-2xs font-extrabold"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <span>👥</span> 2. กำหนด % ความรับผิดชอบรายบุคคล (R01–R08)
                  </button>
                </div>
              </div>

              {/* DYNAMIC TARGET NOTICE */}
              <div className="bg-blue-50/80 border border-blue-200/80 p-3.5 rounded-2xl flex items-start gap-2.5 text-xs text-blue-900">
                <Info size={16} className="text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">หลักการคำนวณอัตโนมัติ (Single Source of Goal Integrity):</span>
                  <span className="text-blue-800 ml-1">
                    ยอดสำเร็จจริง (Actual Achieved) นับเฉพาะใบงานที่สถานะ <strong>Completed (ส่งมอบสำเร็จ)</strong> เท่านั้น และแสดงใบงานที่กำลังดำเนินการควบคู่เป็นยอด <strong>Pipeline</strong> • สมาชิกผู้ปฏิบัติงานปัจจุบัน <strong>{assignees.filter(a => a.role !== 'executive' && !(a.unit || '').includes('|executive')).length} คน</strong>
                  </span>
                </div>
              </div>

              {/* SUBTAB 1: KPI • TR01–TR03 • R01–R08 */}
              {okrSubTab === "krs" && (
                <div className="space-y-5">
                  
                  {/* Official KPI • TR • R Master Structure Table */}
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="px-5 py-3.5 bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Award size={16} className="text-amber-400" />
                        <span className="text-xs sm:text-sm font-black tracking-wide">
                          ตารางโครงสร้างความเชื่อมโยงเป้าหมายมาตรฐาน KPI ➔ TR (TR01–TR03) ➔ R (R01–R08)
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-300 font-mono">
                        หน่วยวัดทั้งหมด: บาท (THB)
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left border-collapse">
                        <thead className="bg-slate-100 text-slate-700 font-black border-b-2 border-slate-300">
                          <tr>
                            <th className="px-4 py-3 border-r border-slate-200 text-blue-700 min-w-[210px]">KPI</th>
                            <th className="px-3 py-3 border-r border-slate-200 text-center text-emerald-700 w-20">TR</th>
                            <th className="px-4 py-3 border-r border-slate-200 text-right text-emerald-700 w-32">เป้า TR (บาท)</th>
                            <th className="px-4 py-3 border-r border-slate-200 text-emerald-800 min-w-[200px]">หัวข้อ TR</th>
                            <th className="px-3 py-3 border-r border-slate-200 text-center text-orange-600 w-16">R</th>
                            <th className="px-4 py-3 border-r border-slate-200 text-right text-orange-600 w-32">เป้า R (บาท)</th>
                            <th className="px-4 py-3 text-orange-700 min-w-[240px]">หัวข้อ R</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {okrState.krs.map((tr) => {
                            const trTotal = computeKRTargetFromR(tr);
                            const rRows = tr.rMetrics || [];
                            const kpiLines = tr.kpiLines && tr.kpiLines.length > 0
                              ? tr.kpiLines
                              : CANONICAL_TR_DEFINITIONS.find(d => d.code === tr.code)?.kpiLines || [];

                            return rRows.map((r, rIdx) => (
                              <tr key={`${tr.code}-${r.code}`} className="hover:bg-slate-50/70 transition-colors">
                                {rIdx === 0 && (
                                  <>
                                    <td rowSpan={rRows.length} className="px-4 py-3 border-r border-slate-200 align-middle bg-slate-50/40 font-semibold text-slate-800 space-y-1">
                                      {kpiLines.map((line, i) => (
                                        <div key={i} className="text-[11.5px] leading-snug">{line}</div>
                                      ))}
                                    </td>
                                    <td rowSpan={rRows.length} className="px-3 py-3 border-r border-slate-200 align-middle text-center font-mono font-black text-slate-900 bg-emerald-50/30">
                                      {tr.code}
                                    </td>
                                    <td rowSpan={rRows.length} className="px-4 py-3 border-r border-slate-200 align-middle text-right font-mono font-black text-sm text-emerald-700 bg-emerald-50/30">
                                      {trTotal.toLocaleString()}
                                    </td>
                                    <td rowSpan={rRows.length} className="px-4 py-3 border-r border-slate-200 align-middle font-bold text-slate-800 bg-emerald-50/20">
                                      {tr.name}
                                    </td>
                                  </>
                                )}
                                <td className="px-3 py-2.5 border-r border-slate-200 text-center font-mono font-bold text-slate-800">
                                  {r.code}
                                </td>
                                <td className="px-4 py-2.5 border-r border-slate-200 text-right font-mono font-bold text-slate-900">
                                  {Number(r.targetValue || 0).toLocaleString()}
                                </td>
                                <td className="px-4 py-2.5 font-medium text-slate-800">
                                  {r.name}
                                </td>
                              </tr>
                            ));
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Save Action Bar */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                    <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wide flex items-center gap-1.5">
                      <Target size={15} className="text-primary" />
                      ปรับแต่งค่าเป้าหมายรายตัวชี้วัด ({okrState.krs.length} กลุ่มเป้าหมายหลัก TR01–TR03)
                    </h3>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isSavingOKR}
                        onClick={() => handleSaveAllOKRSettings()}
                        className="text-xs font-bold px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 shadow-sm transition-all hover:scale-[1.02] disabled:opacity-50 cursor-pointer"
                        title="บันทึกค่าเป้าหมาย TR01–TR03 และ R01–R08 ลงฐานข้อมูลถาวร"
                      >
                        {isSavingOKR ? <RefreshCw size={13} className="animate-spin" /> : <Save size={13} />}
                        <span>{isSavingOKR ? "กำลังบันทึก..." : "💾 บันทึกเป้าหมาย KPI • TR • R"}</span>
                      </button>
                    </div>
                  </div>

                  {/* Editable TR01 - TR03 Cards */}
                  <div className="space-y-4">
                    {okrState.krs.map((kr, krIndex) => {
                      const calculatedTarget = computeKRTargetFromR(kr);
                      const kpiLines = kr.kpiLines && kr.kpiLines.length > 0
                        ? kr.kpiLines
                        : CANONICAL_TR_DEFINITIONS.find(d => d.code === kr.code)?.kpiLines || [];

                      return (
                        <div 
                          key={kr.code} 
                          className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
                        >
                          {/* TR Header */}
                          <div className="px-5 py-3.5 bg-slate-50/80 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-start sm:items-center gap-2.5">
                              <span className="px-2.5 py-1 rounded-xl bg-slate-900 text-white font-mono font-black text-xs shrink-0 mt-0.5 sm:mt-0">
                                {kr.code}
                              </span>
                              <div>
                                <input
                                  type="text"
                                  value={kr.name}
                                  onChange={(e) => {
                                    const updated = [...okrState.krs];
                                    updated[krIndex].name = e.target.value;
                                    const updatedState = { ...okrState, krs: updated };
                                    setOkrState(updatedState);
                                    saveStoredOKRSettings(updatedState);
                                  }}
                                  className="text-xs sm:text-sm font-bold text-slate-800 bg-transparent border-0 border-b border-transparent hover:border-slate-300 focus:border-primary px-1 py-0.5 rounded focus:bg-white focus:outline-none w-full sm:w-auto min-w-[260px]"
                                />
                                <div className="text-xs text-slate-500 mt-1 flex items-center gap-2 flex-wrap">
                                  <span className="flex items-baseline gap-1.5 bg-emerald-50/80 border border-emerald-200/80 px-3 py-1 rounded-xl shadow-2xs">
                                    <span className="text-slate-600 font-bold text-xs">เป้า {kr.code}:</span>
                                    <strong className="text-emerald-700 font-mono text-base sm:text-lg font-black tracking-tight">
                                      ฿{calculatedTarget.toLocaleString()}
                                    </strong>
                                  </span>
                                  {kpiLines.map((kLine, idx) => (
                                    <span key={idx} className="text-[10.5px] font-bold text-blue-800 bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-lg">
                                      {kLine}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Nested R01-R08 Table */}
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs text-left">
                              <thead className="bg-slate-50/50 text-slate-500 font-semibold border-b border-slate-100 uppercase text-[10px]">
                                <tr>
                                  <th className="px-4 py-2.5 w-20 text-center">รหัส R</th>
                                  <th className="px-4 py-2.5">หัวข้อตัวชี้วัดย่อย (R-Metric)</th>
                                  <th className="px-4 py-2.5 w-48 text-right">เป้า R (บาท)</th>
                                  <th className="px-4 py-2.5 w-64 text-center">แหล่งข้อมูลเชื่อมโยงจากใบงาน</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {kr.rMetrics.map((r, rIndex) => (
                                  <tr key={r.code} className="hover:bg-slate-50/60 transition-colors">
                                    <td className="px-4 py-3 text-center">
                                      <span className="px-2.5 py-0.5 rounded-lg bg-orange-50 text-orange-700 font-mono font-bold text-[11px] border border-orange-200">
                                        {r.code}
                                      </span>
                                    </td>
                                    <td className="px-4 py-3">
                                      <input
                                        type="text"
                                        value={r.name}
                                        onChange={(e) => {
                                          const updated = [...okrState.krs];
                                          updated[krIndex].rMetrics[rIndex].name = e.target.value;
                                          const updatedState = { ...okrState, krs: updated };
                                          setOkrState(updatedState);
                                          saveStoredOKRSettings(updatedState);
                                        }}
                                        className="w-full bg-transparent border-0 border-b border-transparent hover:border-slate-200 focus:border-primary px-1 py-0.5 font-medium text-slate-800 focus:bg-white focus:outline-none rounded"
                                      />
                                    </td>
                                    <td className="px-4 py-3 text-right">
                                      <div className="flex items-center justify-end gap-1.5">
                                        <span className="text-slate-400 font-bold text-xs">฿</span>
                                        <input
                                          type="number"
                                          step="10000"
                                          value={r.targetValue}
                                          onChange={(e) => {
                                            const val = parseFloat(e.target.value) || 0;
                                            const updated = [...okrState.krs];
                                            updated[krIndex].rMetrics[rIndex].targetValue = val;
                                            updated[krIndex].baseTarget = computeKRTargetFromR(updated[krIndex]);
                                            const updatedState = { ...okrState, krs: updated };
                                            setOkrState(updatedState);
                                            saveStoredOKRSettings(updatedState);
                                          }}
                                          className="w-32 px-2.5 py-1 text-xs font-mono font-bold text-slate-900 border border-slate-200 rounded-lg text-right focus:outline-none focus:border-primary"
                                        />
                                        <span className="text-[10px] text-slate-400">บาท</span>
                                      </div>
                                    </td>
                                    <td className="px-4 py-3 text-center">
                                      {r.code === "R01" || r.code === "R02" || r.code === "R03" ? (
                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 whitespace-nowrap">
                                          <span>💰</span> รายรับโครงการ PM ({r.code === "R01" ? "ภาคเอกชน" : r.code === "R02" ? "ภาครัฐ" : "มช."})
                                        </span>
                                      ) : r.code === "R04" ? (
                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-blue-50 text-blue-800 border border-blue-200 whitespace-nowrap">
                                          <span>📉</span> Save Cost งานบริการภายใน STeP
                                        </span>
                                      ) : r.code === "R05" ? (
                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 whitespace-nowrap">
                                          <span>📉</span> Save Cost งานบริการ CMU &amp; RSP (รวม NMCO)
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
                                          <span>🏆</span> กำไรสุทธิโครงการ PM ({r.code === "R06" ? "ภาคเอกชน" : r.code === "R07" ? "ภาครัฐ" : "มช."})
                                        </span>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                </div>
              )}

              {/* SUBTAB 2: MEMBER RESPONSIBILITY % (R01 – R08) */}
              {okrSubTab === "responsibility" && (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden space-y-3 p-4 sm:p-5">
                  {(() => {
                    const allRMetrics = okrState.krs.flatMap(kr => kr.rMetrics);
                    const ops = sortMembersByCanonicalOrder(
                      assignees.filter(
                        a =>
                          a.isActive &&
                          a.role !== 'executive' &&
                          a.role !== 'viewer' &&
                          !(a.unit || '').includes('|executive') &&
                          !(a.unit || '').includes('|viewer')
                      )
                    );

                    return (
                      <>
                        <div className="space-y-3 border-b border-slate-100 pb-3">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                              <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                                <Users size={16} className="text-primary" />
                                กำหนด % สัดส่วนความรับผิดชอบรายบุคคล R01 – R08 (เชื่อมโยง TR01–TR03)
                              </h4>
                              <p className="text-xs text-slate-500 mt-0.5">
                                แสดงครบทุกตัวชี้วัด ({allRMetrics.map(r => r.code).join(", ")}) ค่าเริ่มต้นหารเฉลี่ยเท่ากันทุกคนในทีมปฏิบัติการรวม 100% พอดี และปรับแต่งรายคนได้ตามต้องการ
                              </p>
                            </div>

                            <button
                              type="button"
                              disabled={isResponsibilityLocked}
                              onClick={() => {
                                if (ops.length === 0) return;
                                if (!confirm(`คุณต้องการจัดสรรสัดส่วน R01–R08 ให้ทุกคนเท่ากัน (100% ÷ ${ops.length} คน = รวมครบ 100% พอดี) ใช่หรือไม่?\n⚠️ การกระทำนี้จะเขียนทับค่าสัดส่วนที่บันทึกไว้เดิมทั้งหมด`)) {
                                  return;
                                }
                                const equalShares = distributeEqualPercentages(ops.length);
                                const newResp = ops.map((a, idx) => {
                                  const pct = equalShares[idx] ?? 0;
                                  const rResp: Record<string, number> = {};
                                  allRMetrics.forEach(r => {
                                    rResp[r.code] = pct;
                                  });
                                  return {
                                    memberId: a.id,
                                    memberName: a.name,
                                    rResponsibilities: rResp,
                                    tipResponsibilities: {}
                                  };
                                });

                                setOkrState({ ...okrState, memberResponsibilities: newResp });
                              }}
                              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all self-start sm:self-auto shrink-0 shadow-2xs ${
                                isResponsibilityLocked
                                  ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed"
                                  : "border-slate-300 hover:bg-slate-50 text-slate-700"
                              }`}
                            >
                              <RotateCcw size={12} /> จัดสรรสัดส่วนเท่ากันทุกคน (100% ÷ {ops.length || 1})
                            </button>
                          </div>

                          {/* Dieter Rams Protection & Stability Status Bar */}
                          <div className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all ${
                            isResponsibilityLocked
                              ? "bg-slate-900 text-white border-slate-800 shadow-sm"
                              : "bg-amber-500/10 text-amber-950 border-amber-300 shadow-sm"
                          }`}>
                            <div className="flex items-center gap-3">
                              <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                                isResponsibilityLocked
                                  ? "bg-slate-800 text-amber-400 border border-slate-700"
                                  : "bg-amber-500 text-white"
                              }`}>
                                {isResponsibilityLocked ? <Lock size={18} /> : <Unlock size={18} />}
                              </div>
                              <div>
                                <div className="flex items-center gap-2">
                                  <h4 className="text-xs sm:text-sm font-bold tracking-tight">
                                    {isResponsibilityLocked ? "โหมดปกป้องค่าตัวชี้วัด (Locked & Protected)" : "โหมดกำลังแก้ไขสัดส่วน (Editing Active)"}
                                  </h4>
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full font-mono ${
                                    isResponsibilityLocked
                                      ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40"
                                      : "bg-amber-500 text-white"
                                  }`}>
                                    {isResponsibilityLocked ? "ปลอดภัย • ล็อกค่าแล้ว" : "กำลังแก้ไข"}
                                  </span>
                                </div>
                                <p className={`text-[11px] mt-0.5 ${isResponsibilityLocked ? "text-slate-400" : "text-amber-800"}`}>
                                  {isResponsibilityLocked
                                    ? `ป้องกันค่าสัดส่วนเปลี่ยนแปลงโดยไม่ได้ตั้งใจ ข้อมูลจัดเก็บบนฐานข้อมูลคลาวด์ ${cloudSyncTime ? `(ล่าสุด: ${new Date(cloudSyncTime).toLocaleDateString('th-TH')})` : ''}`
                                    : "คุณสามารถแก้ไขตัวเลขในตารางด้านล่างได้ เมื่อเสร็จสิ้นกรุณากด 'บันทึกลงคลาวด์ & ล็อกค่า'"}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {isResponsibilityLocked ? (
                                <button
                                  type="button"
                                  onClick={() => setIsResponsibilityLocked(false)}
                                  className="px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/20 flex items-center gap-1.5 transition-all shadow-2xs hover:scale-[1.02]"
                                >
                                  <Unlock size={13} className="text-amber-400" /> ปลดล็อกเพื่อแก้ไข
                                </button>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    disabled={isSavingOKR}
                                    onClick={async () => {
                                      setIsSavingOKR(true);
                                      try {
                                        const res = await saveOKRSettingsToSupabase(okrState);
                                        if (res.success) {
                                          setIsResponsibilityLocked(true);
                                          setCloudSyncTime(okrState.lastUpdated || new Date().toISOString());
                                          setSaveOKRSuccess("☁️ บันทึกลงฐานข้อมูล Supabase และล็อกค่าเรียบร้อยแล้ว");
                                          setTimeout(() => setSaveOKRSuccess(null), 3500);
                                        } else {
                                          alert("บันทึกลงคลาวด์ไม่สำเร็จ: " + res.error);
                                        }
                                      } finally {
                                        setIsSavingOKR(false);
                                      }
                                    }}
                                    className="px-3.5 py-1.5 rounded-lg bg-[#ff4400] hover:bg-[#e03d00] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all hover:scale-[1.02]"
                                  >
                                    {isSavingOKR ? <RefreshCw size={13} className="animate-spin" /> : <Save size={13} />}
                                    <span>บันทึกลงคลาวด์ &amp; ล็อกค่า</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const cloudState = await fetchOKRSettingsFromSupabase();
                                      setOkrState(cloudState);
                                      setIsResponsibilityLocked(true);
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold transition-all"
                                  >
                                    ยกเลิก
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Responsive horizontal & vertical scrollable table */}
                        <div className="overflow-x-auto overflow-y-auto max-h-[calc(96vh-240px)] border border-slate-200 rounded-xl shadow-xs custom-scrollbar">
                          <table className="min-w-[1380px] w-full text-xs text-left border-collapse">
                            <thead className="bg-slate-50 text-slate-600 uppercase text-[10px] font-bold border-b border-slate-200 sticky top-0 z-20 shadow-xs">
                              <tr>
                                <th className="px-4 py-3 min-w-[170px] sticky left-0 bg-slate-50 z-30 border-r border-slate-200 shadow-xs">
                                  สมาชิกในทีม
                                </th>
                                <th className="px-3 py-3 text-center min-w-[90px] border-r border-slate-200">
                                  สายงาน
                                </th>
                                
                                {/* Dynamic R01-R08 Columns */}
                                {allRMetrics.map(r => {
                                  const colSum = ops.reduce((sum, m) => {
                                    const resp = findMemberResponsibility(okrState.memberResponsibilities, m.id, m.name);
                                    const val = (typeof resp?.rResponsibilities?.[r.code] === 'number') ? resp.rResponsibilities[r.code] : 0;
                                    return sum + (typeof val === 'number' ? val : 0);
                                  }, 0);
                                  const roundedColSum = Math.round(colSum * 100) / 100;
                                  const diff = Math.round((100 - roundedColSum) * 100) / 100;
                                  const isFull = Math.abs(diff) <= 0.15;

                                  return (
                                    <th key={r.code} className="px-3 py-3 text-center min-w-[155px] bg-blue-50/40 border-l border-slate-200">
                                      <div className="flex items-center justify-center gap-1">
                                        <span className="font-mono text-slate-900 font-black text-xs">{r.code}</span>
                                        <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                                          {r.trCode || r.krCode}
                                        </span>
                                      </div>
                                      <div className="text-[10px] text-slate-600 font-medium truncate max-w-[145px] mx-auto mt-0.5" title={r.name}>
                                        {r.name}
                                      </div>

                                      {/* Target Highlight */}
                                      <div className="my-1">
                                        <span className="text-xs font-black text-emerald-700 bg-emerald-100/80 px-2.5 py-0.5 rounded-lg border border-emerald-300/80 inline-block shadow-2xs font-mono">
                                          เป้า: ฿{r.targetValue.toLocaleString()}
                                        </span>
                                      </div>

                                      {/* 100% Allocation Status Indicator */}
                                      <div className="mt-1">
                                        {isFull ? (
                                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300 shadow-2xs whitespace-nowrap">
                                            <CheckCircle2 size={11} className="text-emerald-600" /> แบ่งครบ 100% ✅
                                          </span>
                                        ) : diff > 0 ? (
                                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300 shadow-2xs whitespace-nowrap">
                                            <AlertCircle size={11} className="text-amber-600" /> ขาด {diff}% (รวม {roundedColSum}%)
                                          </span>
                                        ) : (
                                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-900 border border-rose-300 shadow-2xs whitespace-nowrap">
                                            <AlertTriangle size={11} className="text-rose-600" /> เกิน {Math.abs(diff)}% (รวม {roundedColSum}%)
                                          </span>
                                        )}
                                      </div>
                                    </th>
                                  );
                                })}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 bg-white">
                              {ops.map(m => {
                                const resp = findMemberResponsibility(okrState.memberResponsibilities, m.id, m.name) || {
                                  memberId: m.id,
                                  memberName: m.name,
                                  rResponsibilities: {},
                                  tipResponsibilities: {}
                                };

                                const updateRPct = (metricCode: string, val: number) => {
                                  const curList = okrState.memberResponsibilities ? [...okrState.memberResponsibilities] : [];
                                  const existingIdx = curList.findIndex(r => r.memberId === m.id || (r.memberName || "").trim() === (m.name || "").trim());
                                  if (existingIdx !== -1) {
                                    curList[existingIdx].memberId = m.id;
                                    curList[existingIdx].rResponsibilities = {
                                      ...curList[existingIdx].rResponsibilities,
                                      [metricCode]: val
                                    };
                                  } else {
                                    curList.push({
                                      memberId: m.id,
                                      memberName: m.name,
                                      rResponsibilities: { [metricCode]: val },
                                      tipResponsibilities: {}
                                    });
                                  }
                                  setOkrState({ ...okrState, memberResponsibilities: curList });
                                };

                                return (
                                  <tr key={m.id} className="hover:bg-slate-50/70 transition-colors">
                                    <td className="px-4 py-3 font-bold text-slate-800 sticky left-0 bg-white z-10 border-r border-slate-200 shadow-xs">
                                      {m.name}
                                    </td>
                                    <td className="px-3 py-3 text-center border-r border-slate-200">
                                      <span className="capitalize px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                                        {m.unit}
                                      </span>
                                    </td>

                                    {/* R01-R08 Metric Inputs */}
                                    {allRMetrics.map(r => {
                                      const pct = (typeof resp.rResponsibilities?.[r.code] === 'number') ? resp.rResponsibilities[r.code] : 0;
                                      const quota = Math.round((r.targetValue * pct) / 100);

                                      return (
                                        <td key={r.code} className="px-2.5 py-3 text-center border-l border-slate-100">
                                          <div className="flex items-center justify-center gap-1">
                                            <input
                                              type="number"
                                              min="0"
                                              max="100"
                                              step="0.01"
                                              disabled={isResponsibilityLocked}
                                              value={pct}
                                              onChange={(e) => updateRPct(r.code, parseFloat(e.target.value) || 0)}
                                              className={`w-16 px-1 py-0.5 text-xs font-mono font-bold text-center border rounded-lg transition-colors ${
                                                isResponsibilityLocked
                                                  ? "bg-slate-100/80 text-slate-600 border-slate-200 cursor-not-allowed"
                                                  : "border-blue-400 focus:border-blue-600 bg-white text-slate-900 shadow-2xs"
                                              }`}
                                            />
                                            <span className="text-[10px] text-slate-400">%</span>
                                          </div>
                                          <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                                            ฿{quota.toLocaleString()}
                                          </div>
                                        </td>
                                      );
                                    })}
                                  </tr>
                                );
                              })}
                            </tbody>
                            <tfoot className="bg-slate-100/95 font-bold border-t-2 border-slate-300 sticky bottom-0 z-20 shadow-[0_-2px_4px_rgba(0,0,0,0.05)]">
                              <tr>
                                <th className="px-4 py-3 sticky left-0 bg-slate-100 z-30 border-r border-slate-300 font-black text-slate-800 text-xs">
                                  รวมสัดส่วนจัดสรรทั้งหมด
                                </th>
                                <th className="px-3 py-3 text-center text-slate-500 font-mono text-xs border-r border-slate-300">
                                  {ops.length} คน
                                </th>
                                {allRMetrics.map(r => {
                                  const colSum = ops.reduce((sum, m) => {
                                    const resp = findMemberResponsibility(okrState.memberResponsibilities, m.id, m.name);
                                    const val = (typeof resp?.rResponsibilities?.[r.code] === 'number') ? resp.rResponsibilities[r.code] : 0;
                                    return sum + (typeof val === 'number' ? val : 0);
                                  }, 0);
                                  const roundedColSum = Math.round(colSum * 100) / 100;
                                  const isFull = Math.abs(roundedColSum - 100) <= 0.15;
                                  const quotaSum = Math.round(ops.reduce((sum, m) => {
                                    const resp = findMemberResponsibility(okrState.memberResponsibilities, m.id, m.name);
                                    const val = (typeof resp?.rResponsibilities?.[r.code] === 'number') ? resp.rResponsibilities[r.code] : 0;
                                    return sum + Math.round((r.targetValue * val) / 100);
                                  }, 0));

                                  return (
                                    <th key={`foot-${r.code}`} className="px-2.5 py-2.5 text-center border-l border-slate-200 font-mono font-normal">
                                      <div className={`text-xs font-black ${isFull ? 'text-emerald-700' : roundedColSum < 100 ? 'text-amber-700' : 'text-rose-700'}`}>
                                        {isFull ? '100%' : `${roundedColSum}%`} {isFull ? '✅' : roundedColSum < 100 ? '⚠️' : '❌'}
                                      </div>
                                      <div className="text-[9px] text-slate-500 font-medium">
                                        ฿{quotaSum.toLocaleString()}
                                      </div>
                                    </th>
                                  );
                                })}
                              </tr>
                            </tfoot>

                          </table>
                        </div>
                      </>
                    );
                  })()}
                </div>
              )}

            </div>
          )}

          {/* TAB 3: SERVICE PRICING (ราคางานหลังบ้าน) */}
          {activeTab === "pricing" && (
            <div className="space-y-6">
              {/* Add Pricing Form */}
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                    <DollarSign size={16} className="text-emerald-500" /> กำหนดราคามาตรฐานงานบริการหลังบ้าน (Service Standard Pricing)
                  </h3>
                  <span className="text-xs text-slate-500">สำหรับคำนวณมูลค่างานในระบบ Dashboards & Financials</span>
                </div>

                <form onSubmit={handleAddPricing} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-600 mb-1">สายงาน (Unit)</label>
                    <CustomSelect
                      value={newPricing.unit}
                      onChange={(val) => setNewPricing({ ...newPricing, unit: val })}
                      options={PRICING_UNIT_OPTIONS}
                      triggerClassName="w-full text-left text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white hover:border-slate-400 transition-colors shadow-2xs font-medium"
                      dropdownClassName="w-full shadow-xl border-slate-200 z-[100]"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-xs font-semibold text-slate-600 mb-1">ชื่องาน / บริการ (Service Name)</label>
                    <input 
                      type="text" 
                      required 
                      value={newPricing.service_name} 
                      onChange={e => setNewPricing({...newPricing, service_name: e.target.value})} 
                      className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" 
                      placeholder="เช่น Key Visual, Print Poster" 
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-600 mb-1 flex items-center justify-between">
                      <span>ระยะเวลาเฉลี่ย (วัน)</span>
                      <span className="text-[10px] text-amber-600 font-bold">ระยะเวลามาตรฐาน</span>
                    </label>
                    <input 
                      type="number" 
                      required 
                      min="1"
                      max="90"
                      value={newPricing.lead_time_days} 
                      onChange={e => setNewPricing({...newPricing, lead_time_days: e.target.value})} 
                      className="w-full text-sm border border-amber-300 rounded-lg px-3 py-2 font-mono font-bold text-amber-800 bg-amber-50/40" 
                      placeholder="เช่น 5" 
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-600 mb-1">ราคามาตรฐาน (฿)</label>
                    <input 
                      type="number" 
                      required 
                      min="0"
                      value={newPricing.standard_price} 
                      onChange={e => setNewPricing({...newPricing, standard_price: e.target.value})} 
                      className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 font-mono font-bold text-slate-800" 
                      placeholder="1500" 
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-xs font-semibold text-slate-600 mb-1">คำอธิบายงาน (Description)</label>
                    <input 
                      type="text" 
                      value={newPricing.description} 
                      onChange={e => setNewPricing({...newPricing, description: e.target.value})} 
                      className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" 
                      placeholder="รายละเอียดสโคปงาน..." 
                    />
                  </div>

                  <div className="sm:col-span-12 flex justify-end mt-2">
                    <button 
                      type="submit" 
                      className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2 rounded-lg font-semibold text-sm flex items-center gap-1.5 shadow-sm transition-all"
                    >
                      <Plus size={16} /> บันทึกราคางานบริการ
                    </button>
                  </div>
                </form>
              </div>

              {/* Pricing Filter Tabs & Table */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-100 flex flex-col sm:flex-row justify-between sm:items-center gap-3 bg-slate-50/50">
                  <div className="flex gap-1.5 overflow-x-auto">
                    {[
                      { id: 'all', label: 'All Units' },
                      { id: 'creative', label: 'DESIGN' },
                      { id: 'content', label: 'CONTENT' },
                      { id: 'pr', label: 'PR' },
                      { id: 'internal', label: 'INTERNAL' }
                    ].map(tab => (
                      <button
                        key={tab.id}
                        onClick={() => setPricingUnitFilter(tab.id)}
                        className={`px-3 py-1.5 text-xs font-bold rounded-lg uppercase transition-all flex items-center gap-1.5 ${
                          pricingUnitFilter === tab.id 
                            ? "bg-slate-900 text-white shadow-sm" 
                            : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        <span>{tab.label}</span>
                        <span className="text-[10px] opacity-75 font-normal">
                          ({tab.id === 'all' ? pricingList.length : pricingList.filter(p => p.unit?.toLowerCase() === tab.id).length})
                        </span>
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleResetStandardLeadTimes}
                      className="px-2.5 py-1 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-md transition-colors flex items-center gap-1 shadow-xs cursor-pointer"
                      title="อัปเดตระยะเวลาเฉลี่ยให้เป็นไปตามจริงมาตรฐานทั่วไปของแต่ละงาน"
                    >
                      ⏱️ รีเซ็ตระยะเวลาเฉลี่ยมาตรฐานจริง
                    </button>
                    <button
                      onClick={async () => {
                        if (confirm('คุณต้องการรีเซ็ตราคางานทั้งหมดเป็นค่าเริ่มต้นเฉลี่ยต่ำสุดของ STeP (Fastwork) ใช่หรือไม่?')) {
                          const initList: ServicePricing[] = DEFAULT_PRICING.map((item, idx) => ({
                            ...item,
                            id: 'init-' + idx + '-' + Date.now()
                          }));
                          setPricingList(initList);
                          await savePricingToCloud(initList as any);
                          localStorage.setItem('cc_service_pricing', JSON.stringify(initList));
                        }
                      }}
                      className="text-xs text-primary hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      ↺ รีเซ็ตเป็นราคามาตรฐาน STeP
                    </button>
                    <span className="text-xs text-slate-500 font-medium">
                      (แสดงทั้งหมด {filteredPricing.length} รายการ)
                    </span>
                  </div>
                </div>

                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-semibold">
                    <tr>
                      <th className="px-4 py-3">ชื่องาน / รายการ (Deliverable)</th>
                      <th className="px-4 py-3">Unit</th>
                      <th className="px-4 py-3">คำอธิบาย</th>
                      <th className="px-3 py-3 text-center whitespace-nowrap">ระยะเวลาเฉลี่ย (วัน)</th>
                      <th className="px-4 py-3 text-right">ราคามาตรฐาน (THB)</th>
                      <th className="px-4 py-3 text-right">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPricing.map(p => {
                      const isEditing = editingRowId === p.id;
                      return (
                        <tr key={p.id} className={`${isEditing ? 'bg-amber-50/60' : 'hover:bg-slate-50/80'} transition-colors`}>
                          {/* 1. Name */}
                          <td className="px-4 py-3 font-semibold text-slate-800">
                            {isEditing ? (
                              <input
                                type="text"
                                className="w-full text-xs font-semibold px-2 py-1.5 border border-slate-300 rounded-md focus:border-primary focus:outline-none bg-white shadow-xs"
                                value={editFormData.service_name}
                                onChange={e => setEditFormData({ ...editFormData, service_name: e.target.value })}
                                placeholder="ระบุชื่องาน"
                                autoFocus
                              />
                            ) : (
                              p.service_name
                            )}
                          </td>

                          {/* 2. Unit */}
                          <td className="px-4 py-3">
                            {isEditing ? (
                              <CustomSelect
                                value={editFormData.unit}
                                onChange={(val) => setEditFormData({ ...editFormData, unit: val })}
                                options={PRICING_UNIT_UPPER_OPTIONS}
                                triggerClassName="text-left text-xs font-bold uppercase px-2.5 py-1.5 border border-slate-300 rounded-md bg-white shadow-xs hover:border-slate-400 transition-colors"
                                dropdownClassName="w-48 shadow-xl border-slate-200 z-[100]"
                              />
                            ) : (
                              <span className={`uppercase text-[10px] font-bold px-2.5 py-1 rounded-md border ${getUnitColor(p.unit)}`}>
                                {p.unit?.toLowerCase() === 'creative' ? 'DESIGN' : p.unit?.toLowerCase() === 'content' ? 'CONTENT' : p.unit?.toLowerCase() === 'pr' ? 'PR' : p.unit}
                              </span>
                            )}
                          </td>

                          {/* 3. Description */}
                          <td className="px-4 py-3 text-xs text-slate-500">
                            {isEditing ? (
                              <input
                                type="text"
                                className="w-full text-xs px-2 py-1.5 border border-slate-300 rounded-md focus:border-primary focus:outline-none bg-white shadow-xs"
                                value={editFormData.description}
                                onChange={e => setEditFormData({ ...editFormData, description: e.target.value })}
                                placeholder="คำอธิบาย (ถ้ามี)"
                              />
                            ) : (
                              <span className="max-w-xs block truncate" title={p.description || ""}>
                                {p.description || "-"}
                              </span>
                            )}
                          </td>

                          {/* 4. Lead Time (ระยะเวลาเฉลี่ย วัน) */}
                          <td className="px-3 py-3 text-center whitespace-nowrap">
                            {isEditing ? (
                              <div className="flex items-center justify-center gap-1">
                                <input
                                  type="number"
                                  min="1"
                                  max="90"
                                  className="w-16 text-center px-1.5 py-1.5 text-xs font-mono font-bold border border-amber-300 rounded-md focus:border-amber-500 focus:outline-none bg-amber-50/50 shadow-xs"
                                  value={editFormData.lead_time_days}
                                  onChange={e => setEditFormData({ ...editFormData, lead_time_days: parseInt(e.target.value, 10) || 1 })}
                                />
                                <span className="text-slate-500 text-xs font-medium">วัน</span>
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                ⏱️ {p.lead_time_days ?? getStandardLeadTimeForService(p.service_name)} วัน
                              </span>
                            )}
                          </td>

                          {/* 5. Price */}
                          <td className="px-4 py-3 text-right">
                            {isEditing ? (
                              <div className="flex items-center justify-end">
                                <span className="text-slate-400 font-bold mr-1 text-xs">฿</span>
                                <input
                                  type="number"
                                  min="0"
                                  className="w-24 text-right px-2 py-1.5 text-xs font-mono font-bold border border-slate-300 rounded-md focus:border-primary focus:outline-none bg-white shadow-xs"
                                  value={editFormData.standard_price}
                                  onChange={e => setEditFormData({ ...editFormData, standard_price: parseFloat(e.target.value) || 0 })}
                                />
                              </div>
                            ) : (
                              <span className="font-mono font-bold text-slate-800 text-sm">
                                ฿{Number(p.standard_price).toLocaleString()}
                              </span>
                            )}
                          </td>

                          {/* 5. Actions */}
                          <td className="px-4 py-3 text-right">
                            {isEditing ? (
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  onClick={() => handleSaveEditRow(p.id)}
                                  className="p-1.5 text-emerald-700 bg-emerald-100 hover:bg-emerald-200 rounded-md transition-colors"
                                  title="บันทึกการแก้ไข"
                                >
                                  <Check size={16} />
                                </button>
                                <button
                                  onClick={handleCancelEditRow}
                                  className="p-1.5 text-slate-500 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                                  title="ยกเลิก"
                                >
                                  <X size={16} />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  onClick={() => handleStartEditRow(p)}
                                  className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                                  title="แก้ไข (ชื่อ, Unit, คำอธิบาย, ราคา)"
                                >
                                  <Edit2 size={16} />
                                </button>
                                <button
                                  onClick={() => handleDeletePricing(p.id, p.service_name)}
                                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                                  title="ลบรายการ"
                                >
                                  <Trash2 size={16} />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {filteredPricing.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                          ยังไม่มีข้อมูลราคางานในหมวดหมู่นี้
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: STORAGE & FREE TIER HEALTH (พื้นที่จัดเก็บ & โควตาฟรี) */}
          {activeTab === "storage" && (
            <div className="space-y-6 animate-in fade-in duration-200">
              {/* Supabase Data Categories & Custom Category Builder */}
              <SupabaseCategoryManager />

              {/* Header Info Card */}
              <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-3">
                    <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border shadow-xs ${
                      quotaStats?.healthStatus === "critical"
                        ? "bg-rose-100 text-rose-600 border-rose-200 animate-pulse"
                        : quotaStats?.healthStatus === "warning"
                        ? "bg-amber-100 text-amber-600 border-amber-200"
                        : "bg-emerald-100 text-emerald-600 border-emerald-200"
                    }`}>
                      <Database size={24} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base sm:text-lg font-black text-slate-900">
                          ระบบตรวจสอบพื้นที่จัดเก็บ &amp; โควตาฟรี (Storage &amp; Free Tier Health)
                        </h3>
                        <span className={`text-[10.5px] font-bold px-2.5 py-0.5 rounded-full border ${
                          quotaStats?.healthStatus === "critical"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : quotaStats?.healthStatus === "warning"
                            ? "bg-amber-50 text-amber-700 border-amber-200"
                            : "bg-emerald-50 text-emerald-700 border-emerald-200"
                        }`}>
                          {quotaStats?.healthStatus === "critical"
                            ? "🔴 ข้อมูลใกล้เต็มโควตาฟรี"
                            : quotaStats?.healthStatus === "warning"
                            ? "🟡 เฝ้าระวังโควตา"
                            : "🟢 พื้นที่ปกติ (Optimal)"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        ควบคุมการใช้งานฐานข้อมูล Supabase และ Storage Bucket ให้อยู่ในขีดจำกัดแพ็กเกจฟรี (DB 500 MB / Storage 1 GB)
                      </p>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <button
                      type="button"
                      onClick={handleExportBackup}
                      className="px-3.5 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-full inline-flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
                      title="ดาวน์โหลดไฟล์สำรองข้อมูล JSON ก่อนทำการล้างข้อมูลใดๆ"
                    >
                      <Download size={13} />
                      <span>สำรองข้อมูล (JSON)</span>
                    </button>

                    <button
                      type="button"
                      onClick={handlePurgeLocalCache}
                      className="px-3.5 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full inline-flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
                      title="เคลียร์หน่วยความจำแคชและข้อมูลชั่วคราวในเบราว์เซอร์"
                    >
                      <RefreshCw size={13} />
                      <span>เคลียร์แคช</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSafeVacuumPurgedRows}
                      disabled={isCleaning}
                      className="px-3.5 py-2 text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded-full inline-flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs disabled:opacity-50"
                      title="ล้างและบีบอัดแถวขยะถาวร (status = purged) บน Supabase โดยไม่กระทบเลขรันรหัสงาน"
                    >
                      <Database size={13} />
                      <span>Safe Vacuum ขยะ Purged</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowCleanConfirmModal(true)}
                      className="px-4 py-2 text-xs font-bold text-white bg-[#E03131] hover:bg-[#c92a2a] rounded-full inline-flex items-center gap-1.5 transition-all shadow-xs cursor-pointer active:scale-95"
                      title="ล้างไฟล์แนบของโครงการที่เสร็จสิ้นหรือยกเลิกแล้วเพื่อคืนพื้นที่ โดยเก็บประวัติงานไว้"
                    >
                      <Trash2 size={13} />
                      <span>ล้างไฟล์งานที่เสร็จแล้ว</span>
                    </button>

                    <button
                      type="button"
                      onClick={refreshQuotaStats}
                      disabled={loadingQuota}
                      className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-all cursor-pointer"
                      title="รีเฟรชข้อมูลพื้นที่"
                    >
                      <RefreshCw size={14} className={loadingQuota ? "animate-spin" : ""} />
                    </button>
                  </div>
                </div>

                {/* Alert Message Banner if any */}
                {cleanMessage && (
                  <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center justify-between animate-premium-fade">
                    <span>{cleanMessage}</span>
                    <button onClick={() => setCleanMessage(null)} className="text-slate-400 hover:text-slate-600 font-bold ml-2">✕</button>
                  </div>
                )}

                {/* 3 Metric Gauges Grid */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                  {/* Gauge 1: Database Size */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-700 flex items-center gap-1.5">
                        <Database size={14} className="text-indigo-600" />
                        <span>ขนาดฐานข้อมูล (Supabase DB)</span>
                      </span>
                      <span className="font-mono font-bold text-slate-900">
                        {quotaStats ? `${quotaStats.dbEstimatedMb} MB / 500 MB` : "คำนวณ..."}
                      </span>
                    </div>
                    <div className="w-full bg-slate-200 rounded-full h-2.5 overflow-hidden">
                      <div
                        className={`h-2.5 rounded-full transition-all duration-500 ${
                          (quotaStats?.dbPercentage || 0) > 80
                            ? "bg-rose-500"
                            : (quotaStats?.dbPercentage || 0) > 60
                            ? "bg-amber-500"
                            : "bg-indigo-600"
                        }`}
                        style={{ width: `${Math.max(4, quotaStats?.dbPercentage || 4)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                      <span>ใช้ไป {quotaStats?.dbPercentage || 0}%</span>
                      <span>
                        งานจริง {quotaStats?.activeBriefsCount ?? quotaStats?.dbRowCount ?? 0} • Purged {quotaStats?.purgedRowsCount ?? 0}
                      </span>
                    </div>
                  </div>

                  {/* Gauge 2: File Storage Bucket */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-700 flex items-center gap-1.5">
                        <HardDrive size={14} className="text-emerald-600" />
                        <span>คลังไฟล์แนบ (Storage Bucket)</span>
                      </span>
                      <span className="font-mono font-bold text-slate-900">
                        {quotaStats ? `${quotaStats.storageEstimatedMb} MB / 1,024 MB` : "คำนวณ..."}
                      </span>
                    </div>
                    <div className="w-full bg-slate-200 rounded-full h-2.5 overflow-hidden">
                      <div
                        className={`h-2.5 rounded-full transition-all duration-500 ${
                          (quotaStats?.storagePercentage || 0) > 80
                            ? "bg-rose-500"
                            : (quotaStats?.storagePercentage || 0) > 60
                            ? "bg-amber-500"
                            : "bg-emerald-600"
                        }`}
                        style={{ width: `${Math.max(4, quotaStats?.storagePercentage || 4)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                      <span>ใช้ไป {quotaStats?.storagePercentage || 0}%</span>
                      <span>ไฟล์ในระบบ {quotaStats?.storageFileCount || 0} ไฟล์</span>
                    </div>
                  </div>

                  {/* Gauge 3: Local Storage / Cache */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-700 flex items-center gap-1.5">
                        <Archive size={14} className="text-purple-600" />
                        <span>แคชเบราว์เซอร์ (Browser Cache)</span>
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-slate-900">
                          {quotaStats ? `${quotaStats.localStorageKb} KB / 5,120 KB` : "คำนวณ..."}
                        </span>
                        <button
                          type="button"
                          onClick={handlePurgeLocalCache}
                          className="px-2.5 py-0.5 text-[10.5px] font-bold text-purple-700 bg-purple-100 hover:bg-purple-200 active:scale-95 rounded-full transition-all cursor-pointer shadow-2xs"
                          title="ล้างแคชข้อมูลออฟไลน์ในเครื่องนี้เพื่อคืนพื้นที่ทันที โดยไม่หลุดออกจากระบบ"
                        >
                          ล้างแคชนี้
                        </button>
                      </div>
                    </div>
                    <div className="w-full bg-slate-200 rounded-full h-2.5 overflow-hidden">
                      <div
                        className="h-2.5 rounded-full bg-purple-600 transition-all duration-500"
                        style={{ width: `${Math.max(4, quotaStats?.localStoragePercentage || 4)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                      <span>ใช้ไป {quotaStats?.localStoragePercentage || 0}%</span>
                      <span>ขีดจำกัด 5 MB ต่อเครื่อง</span>
                    </div>
                  </div>
                </div>

                {/* Quick Summary / Recommendation Banner */}
                <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900">
                  <div className="flex items-center gap-2.5">
                    <Info size={18} className="text-amber-600 shrink-0" />
                    <span className="leading-relaxed">
                      {quotaStats?.purgeableFilesCount === 0 ? (
                        <>
                          <strong>สถานะไฟล์แนบ:</strong> โครงการที่เสร็จสิ้นแล้ว ({quotaStats?.completedBriefsCount || 0} โครงการ) <strong>ถูกล้างไฟล์แนบประหยัดพื้นที่เรียบร้อยแล้ว</strong> (ไม่มีไฟล์แนบค้างใน Storage Bucket • คลังไฟล์แนบเหลือพื้นที่ว่าง {1024 - Math.round(quotaStats?.storageEstimatedMb || 0)} MB)
                        </>
                      ) : (
                        <>
                          <strong>สถานะข้อมูลพร้อมคืนพื้นที่:</strong> มีโครงการที่เสร็จสิ้นแล้ว <strong>{quotaStats?.completedBriefsCount || 0} โครงการ</strong> ซึ่งมีไฟล์แนบที่สามารถล้างเพื่อประหยัดพื้นที่ได้ <strong>{quotaStats?.purgeableFilesCount || 0} ไฟล์ (~{quotaStats?.purgeableEstimatedMb || 0} MB)</strong>
                        </>
                      )}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCleanConfirmModal(true)}
                    disabled={!quotaStats || quotaStats.purgeableFilesCount === 0}
                    className="px-4 py-2 rounded-full bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-2xs whitespace-nowrap"
                  >
                    {quotaStats?.purgeableFilesCount === 0 ? "ไฟล์ในระบบถูกล้างเรียบร้อย" : "ล้างไฟล์ส่วนนี้ทันที"}
                  </button>
                </div>
              </div>

              {/* Guidelines & Policy Card */}
              <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-3">
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Shield size={16} className="text-primary" /> นโยบายการบริหารพื้นที่ฟรี (Free Tier Longevity Policy)
                </h4>
                <ul className="text-xs text-slate-600 space-y-2 list-disc list-inside leading-relaxed">
                  <li><strong>คงอยู่ถาวรไม่คิดค่าบริการ:</strong> ระบบถูกออกแบบให้ทำงานภายในแพ็กเกจฟรีของ Supabase (Database 500 MB และ Storage 1 GB) โดยไม่ต้องอัปเกรดแผนแบบเสียเงิน</li>
                  <li><strong>การล้างไฟล์ปลอดภัย 100%:</strong> การกด "ล้างไฟล์งานที่เสร็จแล้ว" จะลบเฉพาะไฟล์ Binary ขนาดใหญ่ เช่น PSD, Video, PDF ออกจาก Storage โดย <strong>ข้อมูลชื่องาน, ผู้ขอ, วันที่, งบประมาณ, และ KPI จะยังคงอยู่ในระบบครบถ้วนทุกประการ</strong></li>
                  <li><strong>แนะนำสำรองข้อมูลเป็นประจำ:</strong> แนะนำให้กดปุ่ม "สำรองข้อมูล (JSON)" เพื่อดาวน์โหลดชุดข้อมูลเก็บสำรองไว้ก่อนดำเนินการล้างข้อมูล</li>
                </ul>
              </div>

              {/* AUTOMATED MONTHLY BACKUP & AUDIT TRAIL HUB (FY70) */}
              <AuditLogsAndBackupHub />
            </div>
          )}

          {/* TAB 5: GOOGLE SHEET SYNC */}
          {activeTab === "sheets-sync" && (
            <div className="space-y-6 animate-in fade-in duration-200">
              <GoogleSheetsSyncHub tasks={activeBriefs} assignees={assignees} />
            </div>
          )}

          {/* TAB 6: AI CONTROL & ANTI-HALLUCINATION GUARDRAILS */}
          {activeTab === "ai-control" && (
            <div className="space-y-6 animate-in fade-in duration-200">
              <AiControlHub />
            </div>
          )}

          {/* TAB 7: ADVICE HISTORY (MISSION OF THE DAY LOGS) */}
          {activeTab === "advice-history" && (
            <div className="space-y-6 animate-in fade-in duration-200">
              <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-2xl bg-indigo-50 text-indigo-600 border border-indigo-200">
                    <ShieldCheck size={22} />
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-black text-slate-900">
                      ประวัติการรับทราบคำแนะนำและภารกิจประจำวัน (Advice & Daily Mission History)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      บันทึกหลักฐานการแจ้งเตือนภารกิจประจำวัน (Mission of the Day) ของพนักงานแต่ละคน พร้อมเวลาที่กดยืนยันรับทราบ เพื่อความโปร่งใสและตรวจสอบได้
                    </p>
                  </div>
                </div>
              </div>
              <AuditLogsAndBackupHub />
            </div>
          )}

          {/* TAB 8: LINE DISPATCH & SCHEDULER MONITOR */}
          {activeTab === "line-dispatch" && (
            <div className="space-y-6 animate-in fade-in duration-200">
              <LineDispatchHub />
            </div>
          )}

          {!isReadOnly && activeTab === "ai-newsroom" && (
            <div className="max-w-6xl mx-auto">
              <AiNewsroomSandboxHub />
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-1.5">
            <AlertCircle size={14} className="text-slate-400" />
            <span>การเปลี่ยนแปลงจะมีผลต่อการคำนวณในระบบทันที</span>
          </div>
          <div className="flex items-center gap-2">
            {activeTab === "okr" && (
              <button
                type="button"
                disabled={isSavingOKR}
                onClick={() => handleSaveAllOKRSettings()}
                className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg transition-all flex items-center gap-1.5 shadow-sm hover:scale-[1.02] disabled:opacity-50 cursor-pointer"
              >
                {isSavingOKR ? <RefreshCw size={13} className="animate-spin" /> : <Save size={13} />}
                <span>{isSavingOKR ? "กำลังบันทึก..." : "💾 บันทึกเป้าหมาย (Save All)"}</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold rounded-lg transition-colors"
            >
              ปิดหน้าต่าง (Close)
            </button>
          </div>
        </div>

      </div>

      {/* Modal: Confirm Purge Completed Files inside SetupModal */}
      {showCleanConfirmModal && (
        <div className="fixed inset-0 z-70 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl space-y-4 border border-slate-100">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <ShieldAlert size={24} />
            </div>
            <div className="text-center space-y-1.5">
              <h3 className="text-lg font-black text-slate-900">
                ยืนยันการล้างไฟล์แนบของโครงการที่เสร็จสิ้นแล้ว?
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                ระบบจะทำการลบเฉพาะ <strong>ไฟล์แนบขนาดใหญ่ (รูปภาพ/PDF/ZIP)</strong> ของงานที่สถานะ Completed หรือ Cancelled เพื่อคืนพื้นที่จัดเก็บให้อยู่ในโควตาฟรี
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-1.5 text-slate-700">
              <div className="flex justify-between">
                <span>จำนวนไฟล์ที่จะถูกล้าง:</span>
                <span className="font-bold font-mono text-slate-900">{quotaStats?.purgeableFilesCount || 0} ไฟล์</span>
              </div>
              <div className="flex justify-between">
                <span>พื้นที่ที่จะได้คืน:</span>
                <span className="font-bold font-mono text-emerald-600">~{quotaStats?.purgeableEstimatedMb || 0} MB</span>
              </div>
              <div className="flex justify-between text-emerald-700 font-semibold pt-1 border-t border-slate-200/60">
                <span>ข้อมูลโครงการ, KPI, ผู้ขอ, วันที่:</span>
                <span>คงอยู่ครบ 100%</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCleanConfirmModal(false)}
                disabled={isCleaning}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-full transition-all cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handlePurgeCompleted}
                disabled={isCleaning}
                className="px-5 py-2 text-xs font-bold text-white bg-[#E03131] hover:bg-[#c92a2a] rounded-full transition-all shadow-xs cursor-pointer active:scale-95 disabled:opacity-50 flex items-center gap-1.5"
              >
                {isCleaning && <RefreshCw size={12} className="animate-spin" />}
                <span>{isCleaning ? "กำลังล้างไฟล์..." : "ยืนยันล้างไฟล์เพื่อคืนพื้นที่"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Member Modal */}
      {editingMember && (
        <div className="fixed inset-0 z-60 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50/70">
              <div className="flex items-center gap-2">
                <Edit2 size={18} className="text-primary" />
                <h3 className="font-bold text-slate-800 text-base">แก้ไขข้อมูลสมาชิกและบทบาท</h3>
              </div>
              <button 
                onClick={() => setEditingMember(null)}
                className="p-1.5 rounded-full hover:bg-slate-200 text-slate-400 hover:text-slate-700"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveEditMember} className="p-5 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    ชื่อ / ชื่อย่อ <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={editingMember.name}
                    onChange={(e) => setEditingMember({ ...editingMember, name: e.target.value })}
                    className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 font-bold focus:ring-1 focus:ring-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    ชื่อจริง-นามสกุลทางการ
                  </label>
                  <input
                    type="text"
                    value={editingMember.fullName}
                    onChange={(e) => setEditingMember({ ...editingMember, fullName: e.target.value })}
                    className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 focus:ring-1 focus:ring-primary"
                    placeholder="เช่น นายอดิชาญพงศ์ วรรณกุล"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    ตำแหน่งทางการ (Position)
                  </label>
                  <input
                    type="text"
                    value={editingMember.position}
                    onChange={(e) => setEditingMember({ ...editingMember, position: e.target.value })}
                    className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 focus:ring-1 focus:ring-primary"
                    placeholder="เช่น ผู้อำนวยการอุทยานฯ"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    เบอร์โทรศัพท์ (Phone)
                  </label>
                  <input
                    type="tel"
                    value={editingMember.phone}
                    onChange={(e) => setEditingMember({ ...editingMember, phone: e.target.value })}
                    className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 font-mono focus:ring-1 focus:ring-primary"
                    placeholder="เช่น 081-883-4920"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">อีเมล (Email)</label>
                <input
                  type="email"
                  value={editingMember.email}
                  onChange={(e) => setEditingMember({ ...editingMember, email: e.target.value })}
                  className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 focus:ring-1 focus:ring-primary"
                  placeholder="member@step.cmu.ac.th"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">สายงาน (Unit)</label>
                  <CustomSelect
                    value={editingMember.unit}
                    onChange={(val) => setEditingMember({ ...editingMember, unit: val })}
                    options={ASSIGNEE_UNIT_OPTIONS}
                    triggerClassName="w-full text-left text-xs border border-slate-300 rounded-lg px-3 py-2 bg-white hover:border-slate-400 transition-colors shadow-2xs font-medium"
                    dropdownClassName="w-full shadow-xl border-slate-200 z-[100]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">บทบาท (Role)</label>
                  <CustomSelect
                    value={editingMember.role}
                    onChange={(val) => setEditingMember({ ...editingMember, role: val as AssigneeRole })}
                    options={ASSIGNEE_ROLE_OPTIONS}
                    triggerClassName="w-full text-left text-xs font-bold border border-slate-300 rounded-lg px-3 py-2 bg-white hover:border-slate-400 transition-colors shadow-2xs"
                    dropdownClassName="w-full shadow-xl border-slate-200 z-[100]"
                  />
                </div>
              </div>

              {editingMember.role !== "executive" && editingMember.role !== "viewer" && (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      สังกัดทีมย่อย (Team Alpha / Beta)
                    </label>
                    <CustomSelect
                      value={squadsToMembershipOption(editingMember.squads)}
                      onChange={(val) =>
                        setEditingMember({
                          ...editingMember,
                          squads: membershipOptionToSquads(val as SquadMembershipOption),
                        })
                      }
                      options={SQUAD_MEMBERSHIP_OPTIONS}
                      triggerClassName="w-full text-left text-xs font-bold border border-slate-300 rounded-lg px-3 py-2 bg-white hover:border-slate-400 transition-colors shadow-2xs"
                      dropdownClassName="w-full shadow-xl border-slate-200 z-[100]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      บทบาทเริ่มต้นในกลุ่ม
                    </label>
                    <CustomSelect
                      value={editingMember.defaultSquadRole || "member"}
                      onChange={(val) =>
                        setEditingMember({
                          ...editingMember,
                          defaultSquadRole: val as DefaultSquadRole,
                        })
                      }
                      options={DEFAULT_SQUAD_ROLE_OPTIONS}
                      triggerClassName="w-full text-left text-xs font-semibold border border-slate-300 rounded-lg px-3 py-2 bg-white hover:border-slate-400 transition-colors shadow-2xs"
                      dropdownClassName="w-full shadow-xl border-slate-200 z-[100]"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-primary hover:bg-primary/90 rounded-lg shadow-sm flex items-center gap-1.5 transition-all"
                >
                  <Check size={14} /> บันทึกการแก้ไข
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD KR */}
      {showAddKRModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-60 animate-in fade-in">
          <div className="bg-white rounded-2xl p-5 w-full max-w-md shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <Target size={16} className="text-primary" /> เพิ่มเป้าหมาย KR ใหม่
              </h3>
              <button
                type="button"
                onClick={() => setShowAddKRModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">รหัส KR</label>
                <input
                  type="text"
                  value={newKRForm.code}
                  onChange={(e) => setNewKRForm({ ...newKRForm, code: e.target.value })}
                  className="w-full text-xs font-mono font-bold border border-slate-200 rounded-lg px-3 py-2 uppercase"
                  placeholder="เช่น KR5"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">ชื่อเป้าหมายผลงาน (KR)</label>
                <input
                  type="text"
                  value={newKRForm.name}
                  onChange={(e) => setNewKRForm({ ...newKRForm, name: e.target.value })}
                  className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2"
                  placeholder="เช่น ผลิตสื่อวิดีโอประชาสัมพันธ์องค์กร"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">หน่วยนับ</label>
                  <input
                    type="text"
                    value={newKRForm.unit}
                    onChange={(e) => setNewKRForm({ ...newKRForm, unit: e.target.value })}
                    className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2"
                    placeholder="เช่น งาน, บาท, ชิ้น"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">เป็นมูลค่าเงิน (บาท)?</label>
                  <CustomSelect
                    value={newKRForm.isCurrency ? "yes" : "no"}
                    onChange={(val) => setNewKRForm({ ...newKRForm, isCurrency: val === "yes" })}
                    options={KR_CURRENCY_OPTIONS}
                    triggerClassName="w-full text-left text-xs border border-slate-200 rounded-lg px-3 py-2 bg-white hover:border-slate-400 transition-colors shadow-2xs font-medium"
                    dropdownClassName="w-full shadow-xl border-slate-200 z-[100]"
                  />
                </div>
              </div>

              <div className="bg-blue-50 border border-blue-100 p-2.5 rounded-xl text-[11px] text-blue-800">
                💡 หมายเหตุ: ค่าเป้าหมายของ KR จะถูกคำนวณอัตโนมัติจาก R-Metrics ย่อยที่คุณเพิ่มเข้าไปภายหลัง
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowAddKRModal(false)}
                className="px-3.5 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg font-semibold"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!newKRForm.code.trim() || !newKRForm.name.trim()) {
                    alert("กรุณากรอกรหัสและชื่อ KR ให้ครบถ้วน");
                    return;
                  }
                  const newKR: KRMetric = {
                    code: newKRForm.code.toUpperCase().trim(),
                    name: newKRForm.name.trim(),
                    weightPercent: 10,
                    baseTarget: 0,
                    unit: newKRForm.unit.trim() || "งาน",
                    isCurrency: newKRForm.isCurrency,
                    rMetrics: []
                  };
                  const updatedKRs = [...okrState.krs, newKR];
                  const updatedState = { ...okrState, krs: updatedKRs };
                  setOkrState(updatedState);
                  saveStoredOKRSettings(updatedState);
                  setShowAddKRModal(false);
                }}
                className="px-4 py-1.5 text-xs font-bold text-white bg-primary hover:bg-primary/90 rounded-lg shadow-xs"
              >
                บันทึก KR ใหม่
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADD R METRIC */}
      {showAddRModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-60 animate-in fade-in">
          <div className="bg-white rounded-2xl p-5 w-full max-w-md shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <PlusCircle size={16} className="text-blue-600" /> เพิ่มตัวชี้วัดย่อย R ภายใต้ {targetKRForR}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddRModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">รหัส R</label>
                  <input
                    type="text"
                    value={newRForm.code}
                    onChange={(e) => setNewRForm({ ...newRForm, code: e.target.value })}
                    className="w-full text-xs font-mono font-bold border border-slate-200 rounded-lg px-3 py-2 uppercase"
                    placeholder="เช่น R10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">หน่วยนับ</label>
                  <input
                    type="text"
                    value={newRForm.unit}
                    onChange={(e) => setNewRForm({ ...newRForm, unit: e.target.value })}
                    className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2"
                    placeholder="เช่น งาน, ชิ้น, บาท"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">ชื่อตัวชี้วัดย่อย</label>
                <input
                  type="text"
                  value={newRForm.name}
                  onChange={(e) => setNewRForm({ ...newRForm, name: e.target.value })}
                  className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2"
                  placeholder="เช่น จำนวนงานที่ส่งมอบตรงเวลา"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">เป้าหมาย (Target)</label>
                  <input
                    type="number"
                    value={newRForm.targetValue}
                    onChange={(e) => setNewRForm({ ...newRForm, targetValue: parseFloat(e.target.value) || 0 })}
                    className="w-full text-xs font-mono font-bold border border-slate-200 rounded-lg px-3 py-2 text-right"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">ประเภทการประมวลผล</label>
                  <CustomSelect
                    value={newRForm.manualInput ? "manual" : "auto"}
                    onChange={(val) => setNewRForm({ ...newRForm, manualInput: val === "manual" })}
                    options={R_COMPUTE_OPTIONS}
                    triggerClassName="w-full text-left text-xs border border-slate-200 rounded-lg px-3 py-2 bg-white hover:border-slate-400 transition-colors shadow-2xs font-medium"
                    dropdownClassName="w-full shadow-xl border-slate-200 z-[100]"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowAddRModal(false)}
                className="px-3.5 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg font-semibold"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!newRForm.code.trim() || !newRForm.name.trim()) {
                    alert("กรุณากรอกรหัสและชื่อ R ให้ครบถ้วน");
                    return;
                  }
                  const newR: RMetric = {
                    code: newRForm.code.toUpperCase().trim(),
                    krCode: targetKRForR,
                    name: newRForm.name.trim(),
                    weightDescription: "",
                    weightPercent: 100,
                    targetValue: newRForm.targetValue,
                    unit: newRForm.unit.trim() || "งาน",
                    isCurrency: newRForm.unit.trim() === "บาท",
                    isPercentage: newRForm.unit.trim() === "%",
                    manualInput: newRForm.manualInput
                  };

                  const updatedKRs = okrState.krs.map(k => {
                    if (k.code === targetKRForR) {
                      return {
                        ...k,
                        rMetrics: [...k.rMetrics, newR]
                      };
                    }
                    return k;
                  });

                  const updatedState = { ...okrState, krs: updatedKRs };
                  setOkrState(updatedState);
                  saveStoredOKRSettings(updatedState);
                  setShowAddRModal(false);
                }}
                className="px-4 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs"
              >
                เพิ่ม R ใน {targetKRForR}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADD TIP */}
      {showAddTIPModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-60 animate-in fade-in">
          <div className="bg-white rounded-2xl p-5 w-full max-w-md shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <Sparkles size={16} className="text-amber-500" /> เพิ่มตัวชี้วัดเชิงยุทธศาสตร์ TIP ใหม่
              </h3>
              <button
                type="button"
                onClick={() => setShowAddTIPModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">รหัส TIP</label>
                  <input
                    type="text"
                    value={newTIPForm.code}
                    onChange={(e) => setNewTIPForm({ ...newTIPForm, code: e.target.value })}
                    className="w-full text-xs font-mono font-bold border border-slate-200 rounded-lg px-3 py-2 uppercase"
                    placeholder="เช่น TIP3"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">หน่วยนับ</label>
                  <input
                    type="text"
                    value={newTIPForm.unit}
                    onChange={(e) => setNewTIPForm({ ...newTIPForm, unit: e.target.value })}
                    className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2"
                    placeholder="เช่น บาท, %, โครงการ"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">ชื่อตัวชี้วัด</label>
                <input
                  type="text"
                  value={newTIPForm.name}
                  onChange={(e) => setNewTIPForm({ ...newTIPForm, name: e.target.value })}
                  className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2"
                  placeholder="เช่น Intellectual Property Licensing"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">คำอธิบายสูตร / ความหมาย</label>
                <textarea
                  value={newTIPForm.description}
                  onChange={(e) => setNewTIPForm({ ...newTIPForm, description: e.target.value })}
                  rows={2}
                  className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2 resize-none"
                  placeholder="เช่น รายได้จากการอนุญาตให้ใช้สิทธิ์ในผลงานสร้างสรรค์"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">เป้าหมายทีม (Base Target)</label>
                <input
                  type="number"
                  value={newTIPForm.baseTarget}
                  onChange={(e) => setNewTIPForm({ ...newTIPForm, baseTarget: parseFloat(e.target.value) || 0 })}
                  className="w-full text-xs font-mono font-bold border border-slate-200 rounded-lg px-3 py-2 text-right"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowAddTIPModal(false)}
                className="px-3.5 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg font-semibold"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!newTIPForm.code.trim() || !newTIPForm.name.trim()) {
                    alert("กรุณากรอกรหัสและชื่อ TIP ให้ครบถ้วน");
                    return;
                  }
                  const newTIP: TIPMetric = {
                    code: newTIPForm.code.toUpperCase().trim(),
                    name: newTIPForm.name.trim(),
                    description: newTIPForm.description.trim(),
                    weightPercent: 10,
                    baseTarget: newTIPForm.baseTarget,
                    unit: newTIPForm.unit.trim() || "บาท",
                    isCurrency: newTIPForm.unit.trim() === "บาท",
                    isPercentage: newTIPForm.unit.trim() === "%"
                  };
                  const updatedTIPS = [...okrState.tips, newTIP];
                  const updatedState = { ...okrState, tips: updatedTIPS };
                  setOkrState(updatedState);
                  saveStoredOKRSettings(updatedState);
                  setShowAddTIPModal(false);
                }}
                className="px-4 py-1.5 text-xs font-bold text-white bg-amber-500 hover:bg-amber-600 rounded-lg shadow-xs"
              >
                บันทึก TIP ใหม่
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}

