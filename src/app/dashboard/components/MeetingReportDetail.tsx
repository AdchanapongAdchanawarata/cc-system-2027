"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { 
  Users, Calendar, Clock, Plus, ChevronRight, CheckCircle2, 
  AlertCircle, ArrowRight, Mail, Send, X, Edit3, Trash2, 
  TrendingUp, ShieldAlert, Sparkles, Filter, CheckSquare, 
  Square, FileText, Check, ChevronLeft, Award, UserCheck, MessageSquare,
  BarChart3, ThumbsUp, AlertTriangle, Target, Hourglass, Copy,
  Camera, Download, Loader2, UserPlus, User
} from "lucide-react";
import { captureElementAsStyledCanvas } from "@/utils/captureDomToCanvas";
import { normalizeThaiTextSpacing } from "@/utils/thaiTypography";
import { createClient } from "@/utils/supabase/client";
import { DEFAULT_MEMBER_METADATA, parseMemberRecord, isExecutive, isOperationalAssignee, sortMembersByCanonicalOrder } from "@/utils/memberProfile";
import ModernSelect, { ModernSelectOption } from "@/components/ModernSelect";
import ModernDatePicker from "@/components/ModernDatePicker";
import ExportDataDropdown from "./ExportDataDropdown";
import { getCloudJson, setCloudJson, CLOUD_KEYS } from "@/utils/cloudSyncService";

// Interface definitions
export type MeetingAgendaCategory = "info" | "continuous" | "other";

export interface MeetingAgendaItem {
  id: string;
  title: string;
  category: MeetingAgendaCategory; // info = 1. วาระแจ้งเพื่อทราบ, continuous = 2. วาระต่อเนื่อง, other = 3. วาระอื่นๆ
  completed: boolean;
  notes?: string;
  assignees?: string[]; // รายชื่อผู้รับผิดชอบ (เลือกได้หลายคน)
  carriedFromMonth?: string; // e.g. "2026-10"
  carriedFromMonthName?: string; // e.g. "ตุลาคม 2026"
  originMeetingDate?: string; // วันที่สั่งการครั้งแรก เช่น "2026-10-06"
  originMeetingTitle?: string; // การประชุมที่สั่งการครั้งแรก เช่น "การประชุม CC ประจำสัปดาห์ ครั้งที่ 1/ตุลาคม 2569"
  sourceMeetingId?: string;
}

export interface AgendaSectionConfig {
  key: MeetingAgendaCategory;
  sectionNum: 1 | 2 | 3;
  title: string;
  shortLabel: string;
  emptyText: string;
}

export const AGENDA_SECTION_CONFIGS: AgendaSectionConfig[] = [
  {
    key: "info",
    sectionNum: 1,
    title: "1. วาระแจ้งเพื่อทราบ",
    shortLabel: "แจ้งเพื่อทราบ",
    emptyText: "ไม่มีวาระแจ้งเพื่อทราบ",
  },
  {
    key: "continuous",
    sectionNum: 2,
    title: "2. วาระต่อเนื่อง",
    shortLabel: "วาระต่อเนื่อง",
    emptyText: "ไม่มีวาระต่อเนื่อง",
  },
  {
    key: "other",
    sectionNum: 3,
    title: "3. วาระอื่นๆ",
    shortLabel: "วาระอื่นๆ",
    emptyText: "ไม่มีวาระอื่นๆ",
  },
];

export function normalizeAgendaCategory(cat?: string): MeetingAgendaCategory {
  if (cat === "continuous") return "continuous";
  if (cat === "other") return "other";
  return "info";
}

export function getAgendaCategoryLabel(cat?: string): string {
  const norm = normalizeAgendaCategory(cat);
  if (norm === "continuous") return "วาระต่อเนื่อง";
  if (norm === "other") return "วาระอื่นๆ";
  return "วาระแจ้งเพื่อทราบ";
}

export function sortAgendasByCanonicalOrder(agendas: MeetingAgendaItem[] = []): MeetingAgendaItem[] {
  const rank: Record<MeetingAgendaCategory, number> = { info: 1, continuous: 2, other: 3 };
  return [...agendas]
    .map((a) => ({ ...a, category: normalizeAgendaCategory(a.category) }))
    .sort((a, b) => rank[a.category] - rank[b.category]);
}

export function sanitizeMeetingTypography(m: MeetingTask): MeetingTask {
  return {
    ...m,
    title: normalizeThaiTextSpacing(m.title),
    chair: m.chair ? normalizeThaiTextSpacing(m.chair) : m.chair,
    recorder: m.recorder ? normalizeThaiTextSpacing(m.recorder) : m.recorder,
    observations: m.observations ? normalizeThaiTextSpacing(m.observations).replace(/\)\)/g, ")") : m.observations,
    risks: m.risks ? normalizeThaiTextSpacing(m.risks) : m.risks,
    solutions: m.solutions ? normalizeThaiTextSpacing(m.solutions) : m.solutions,
    agendas: sortAgendasByCanonicalOrder(
      (m.agendas || []).map((ag) => ({
        ...ag,
        title: normalizeThaiTextSpacing(ag.title),
        notes: ag.notes ? normalizeThaiTextSpacing(ag.notes) : ag.notes,
        originMeetingTitle: ag.originMeetingTitle
          ? normalizeThaiTextSpacing(ag.originMeetingTitle)
          : ag.originMeetingTitle,
      }))
    ),
  };
}

export function groupAgendasByCanonicalSection(agendas: MeetingAgendaItem[] = []): Array<
  AgendaSectionConfig & {
    items: Array<{ item: MeetingAgendaItem; subNumber: string }>;
  }
> {
  const normalized = (agendas || []).map((a) => ({
    ...a,
    category: normalizeAgendaCategory(a.category),
  }));
  return AGENDA_SECTION_CONFIGS.map((sec) => {
    const matched = normalized.filter((a) => a.category === sec.key);
    return {
      ...sec,
      items: matched.map((item, idx) => ({
        item,
        subNumber: `${sec.sectionNum}.${idx + 1}`,
      })),
    };
  });
}

export interface MeetingTask {
  id: string;
  meetingType?: "internal" | "executive"; // "internal" = ประชุมภายในทีม | "executive" = ประชุมร่วมกับผู้บริหาร
  monthKey: string; // e.g. "2026-10", "2026-11"
  monthName: string; // e.g. "ตุลาคม 2026"
  date: string;
  title: string;
  recorder: string; // คนบันทึกการประชุม
  chair: string; // ประธานที่ประชุม
  status: "draft" | "sent"; // แบบร่าง vs ส่งบันทึกการประชุมแล้ว
  agendas: MeetingAgendaItem[];
  observations?: string; // ข้อสังเกต
  risks?: string; // ความเสี่ยงที่พบ
  solutions?: string; // แนวทางการพัฒนา/แก้ไข
  emailSentAt?: string;
  emailRecipientCount?: number;
  isoLinked?: boolean; // เชื่อมโยงกับระบบ ISO 9001 (Tab 5)
}

// Initial 12 months starting from October 2026
const INITIAL_MONTHS: { key: string; name: string }[] = [
  { key: "2026-10", name: "ตุลาคม 2026" },
  { key: "2026-11", name: "พฤศจิกายน 2026" },
  { key: "2026-12", name: "ธันวาคม 2026" },
  { key: "2027-01", name: "มกราคม 2027" },
  { key: "2027-02", name: "กุมภาพันธ์ 2027" },
  { key: "2027-03", name: "มีนาคม 2027" },
  { key: "2027-04", name: "เมษายน 2027" },
  { key: "2027-05", name: "พฤษภาคม 2027" },
  { key: "2027-06", name: "มิถุนายน 2027" },
  { key: "2027-07", name: "กรกฎาคม 2027" },
  { key: "2027-08", name: "สิงหาคม 2027" },
  { key: "2027-09", name: "กันยายน 2027" },
];

// Helper to normalize agenda title by stripping legacy and carried suffixes
export const normalizeAgendaTitle = (title: string): string => {
  return (title || "")
    .replace(/\s*\(.*?ต่อเนื่อง.*?\)/gi, "")
    .replace(/\s*\(ยกยอด.*?\)/gi, "")
    .trim();
};

// Helper to format short month label (เช่น ต.ค. 69, พ.ย. 69, ม.ค. 70)
export const formatShortMonth = (monthKey: string, fullName: string): string => {
  const shortMap: Record<string, string> = {
    "10": "ต.ค.", "11": "พ.ย.", "12": "ธ.ค.",
    "01": "ม.ค.", "02": "ก.พ.", "03": "มี.ค.",
    "04": "เม.ย.", "05": "พ.ค.", "06": "มิ.ย.",
    "07": "ก.ค.", "08": "ส.ค.", "09": "ก.ย."
  };
  const parts = (monthKey || "").split("-");
  if (parts.length === 2) {
    const year = parseInt(parts[0], 10);
    const mNum = parts[1];
    const thShort = shortMap[mNum] || parts[1];
    // Thai Buddhist Year 2-digit: 2026 -> 2569 -> '69, 2027 -> 2570 -> '70
    const beYearShort = String((year + 543) % 100);
    return `${thShort} ${beYearShort}`;
  }
  return fullName.split(" ")[0];
};

export default function MeetingReportDetail() {
  const [activeTab, setActiveTab] = useState<"tasks" | "analytics" | "performance">("tasks");
  const [months, setMonths] = useState<{ key: string; name: string }[]>(INITIAL_MONTHS);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>("2026-10");
  
  // 2 Sub-Tabs Filter: ประชุมภายในทีม vs ประชุมร่วมกับผู้บริหาร
  const [meetingTypeFilter, setMeetingTypeFilter] = useState<"all" | "internal" | "executive">("all");

  // Assignees & Executives
  const [assignees, setAssignees] = useState<any[]>([]);
  const [executives, setExecutives] = useState<any[]>([]);

  // Meetings store in LocalStorage for high responsiveness and persistence
  const [meetings, setMeetings] = useState<MeetingTask[]>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("cc_meeting_tasks_v3_fy70");
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) return parsed.map(sanitizeMeetingTypography);
        } catch (e) {
          console.error(e);
        }
      }
    }
    return [];
  });

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [capturingMeeting, setCapturingMeeting] = useState<MeetingTask | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 5500);
  };

  // Load meetings from Supabase cloud database
  useEffect(() => {
    async function loadCloudMeetings() {
      try {
        const cloudData = await getCloudJson<MeetingTask[]>(
          CLOUD_KEYS.MEETING_TASKS,
          "cc_meeting_tasks_v3_fy70"
        );
        if (cloudData && Array.isArray(cloudData)) {
          setMeetings(cloudData.map(sanitizeMeetingTypography));
        }
      } catch (err) {
        console.warn("Failed to load meetings from cloud:", err);
      }
    }
    loadCloudMeetings();
  }, []);

  // Save meetings to Supabase cloud + localStorage cache
  useEffect(() => {
    if (meetings && meetings.length > 0) {
      setCloudJson(CLOUD_KEYS.MEETING_TASKS, meetings, "cc_meeting_tasks_v3_fy70");
    }
  }, [meetings]);

  // Load assignees & executives from Supabase
  useEffect(() => {
    const loadMembers = async () => {
      try {
        const supabase = createClient();
        const { data } = await supabase.from("assignees").select("*").eq("is_active", true);
        if (data && data.length > 0) {
          const ops = sortMembersByCanonicalOrder(data.filter(a => isOperationalAssignee(a)));
          const execs = data.filter(a => isExecutive(a)).map(parseMemberRecord);
          setAssignees(ops);
          setExecutives(execs);
        } else {
          // Fallback to local member profile
          const memberNames = sortMembersByCanonicalOrder(
            Object.keys(DEFAULT_MEMBER_METADATA)
              .filter(k => !DEFAULT_MEMBER_METADATA[k].isExecutive)
              .map(name => ({ name }))
          ).map(x => x.name);
          setAssignees(memberNames.map(name => ({
            id: name,
            name,
            fullName: DEFAULT_MEMBER_METADATA[name].fullName,
            email: `${name.toLowerCase().replace(/\s+/g, '')}@step.cmu.ac.th`
          })));
          setExecutives([
            { name: "ผศ.ดร.เกษมศักดิ์ อุทัยชนะ", position: "รองผู้อำนวยการ STeP", email: "kasemsak@step.cmu.ac.th" },
            { name: "ผศ.ดร.ธัญญานุภาพ อานันทนะ", position: "ผู้อำนวยการอุทยานฯ STeP", email: "thanyanupap@step.cmu.ac.th" }
          ]);
        }
      } catch (err) {
        console.warn("Failed to fetch assignees for meeting detail:", err);
      }
    };
    loadMembers();
  }, []);

  // Continuous Agenda Auto-Sync Pipeline:
  // Automatically ensures that any uncompleted continuous agenda in month N appears in month N+1
  // with complete audit trail of origin meeting title and order date, solving the pain point of untracked delayed assignments!
  useEffect(() => {
    let hasChanges = false;
    const syncedMeetings = [...meetings];

    for (let i = 0; i < months.length - 1; i++) {
      const currentMonthKey = months[i].key;
      const nextMonth = months[i + 1];

      // Find all meetings in current month
      const monthMeetings = syncedMeetings.filter(m => m.monthKey === currentMonthKey);

      monthMeetings.forEach(currMtg => {
        currMtg.agendas.forEach(ag => {
          if (ag.category === "continuous") {
            const rootTitle = ag.originMeetingTitle || currMtg.title;
            const rootDate = ag.originMeetingDate || currMtg.date;
            const rootMonth = ag.carriedFromMonth || currMtg.monthKey;
            const rootMonthName = ag.carriedFromMonthName || currMtg.monthName;
            const cleanTitle = normalizeAgendaTitle(ag.title);
            const canonicalId = ag.id.startsWith("carried-") ? ag.id : `carried-from-${ag.id}`;

            const nextMonthMtgIdx = syncedMeetings.findIndex(m => m.monthKey === nextMonth.key);

            if (!ag.completed) {
              // Should be present in next month
              const carriedItem: MeetingAgendaItem = {
                id: canonicalId,
                title: cleanTitle,
                category: "continuous",
                completed: false,
                notes: ag.notes || "ข้อสั่งการที่ยังไม่แล้วเสร็จ",
                assignees: ag.assignees || [],
                carriedFromMonth: rootMonth,
                carriedFromMonthName: rootMonthName,
                originMeetingDate: rootDate,
                originMeetingTitle: rootTitle,
                sourceMeetingId: currMtg.id,
              };

              if (nextMonthMtgIdx !== -1) {
                const targetMtg = syncedMeetings[nextMonthMtgIdx];
                const existingIdx = targetMtg.agendas.findIndex(a => 
                  a.id === canonicalId || 
                  normalizeAgendaTitle(a.title) === cleanTitle
                );
                if (existingIdx === -1) {
                  targetMtg.agendas.push(carriedItem);
                  hasChanges = true;
                } else if (
                  targetMtg.agendas[existingIdx].originMeetingTitle !== rootTitle ||
                  targetMtg.agendas[existingIdx].originMeetingDate !== rootDate
                ) {
                  targetMtg.agendas[existingIdx] = { ...targetMtg.agendas[existingIdx], originMeetingTitle: rootTitle, originMeetingDate: rootDate };
                  hasChanges = true;
                }
              } else {
                // Create draft meeting in next month
                syncedMeetings.push({
                  id: `mtg-${nextMonth.key}-${Date.now()}`,
                  monthKey: nextMonth.key,
                  monthName: nextMonth.name,
                  date: `${nextMonth.key}-07`,
                  title: `การประชุม CC ประจำเดือน (${nextMonth.name})`,
                  recorder: currMtg.recorder || "วา WK",
                  chair: currMtg.chair || "นายอัจชนะพงษ์ อัจชนะวราทา (จ๊อบ AA)",
                  status: "draft",
                  agendas: [carriedItem],
                  observations: `ติดตามข้อสั่งการต่อเนื่องจาก ${rootMonthName} (${rootTitle})`,
                  risks: "งานค้างส่งผลกระทบต่อแผนดำเนินงานประจำเดือน",
                  solutions: "เร่งรัดผู้รับผิดชอบรายงานความคืบหน้าในการประชุมนี้"
                });
                hasChanges = true;
              }
            } else {
              // Completed in currMtg: remove if lingering as carried in next month
              if (nextMonthMtgIdx !== -1) {
                const targetMtg = syncedMeetings[nextMonthMtgIdx];
                const beforeLen = targetMtg.agendas.length;
                targetMtg.agendas = targetMtg.agendas.filter(a => 
                  !(
                    a.id === canonicalId || 
                    a.id === ag.id ||
                    (normalizeAgendaTitle(a.title) === cleanTitle && (a.carriedFromMonth === currMtg.monthKey || a.originMeetingTitle === rootTitle || !a.originMeetingTitle))
                  )
                );
                if (targetMtg.agendas.length !== beforeLen) {
                  hasChanges = true;
                }
              }
            }
          }
        });
      });
    }

    if (hasChanges) {
      setMeetings(syncedMeetings);
    }
  }, [meetings, months]);

  // Modal State for Email Draft when moving task from "Draft" -> "Sent"
  const [emailModalMeeting, setEmailModalMeeting] = useState<MeetingTask | null>(null);

  // Form State for creating new meeting in selected month
  const [isNewMeetingModalOpen, setIsNewMeetingModalOpen] = useState(false);
  const [editingMeeting, setEditingMeeting] = useState<MeetingTask | null>(null);

  // Helper to add new Month after current ones
  const handleAddNewMonth = () => {
    const lastMonth = months[months.length - 1];
    const [yStr, mStr] = lastMonth.key.split("-");
    let y = parseInt(yStr, 10);
    let m = parseInt(mStr, 10) + 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    const newKey = `${y}-${String(m).padStart(2, "0")}`;
    const monthNamesTh = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
    const newName = `${monthNamesTh[m - 1]} ${y}`;
    
    setMonths(prev => [...prev, { key: newKey, name: newName }]);
    setSelectedMonthKey(newKey);
  };

  // Rule: Check uncompleted continuous agendas and carry over to subsequent month automatically
  // with exact audit trail of WHEN and WHICH meeting ordered it, solving the pain point of untracked delayed assignments!
  const handleToggleAgendaCompleted = (meetingId: string, agendaId: string) => {
    setMeetings(prev => {
      // 1. Toggle agenda in target meeting
      let toggledCompleted = false;
      let targetMeeting: MeetingTask | undefined;
      let targetAgenda: MeetingAgendaItem | undefined;

      const next = prev.map(m => {
        if (m.id !== meetingId) return m;
        targetMeeting = m;
        return {
          ...m,
          agendas: m.agendas.map(ag => {
            if (ag.id === agendaId) {
              toggledCompleted = !ag.completed;
              targetAgenda = { ...ag, completed: toggledCompleted };
              return targetAgenda;
            }
            return ag;
          })
        };
      });

      if (!targetMeeting || !targetAgenda || targetAgenda.category !== "continuous") {
        return next;
      }

      // 2. Find next month index
      const curIndex = months.findIndex(mo => mo.key === targetMeeting!.monthKey);
      if (curIndex !== -1 && curIndex < months.length - 1) {
        const nextMonth = months[curIndex + 1];
        
        // Canonical original reference (if already carried, preserve root origin; else this meeting is root)
        const rootOriginTitle = targetAgenda.originMeetingTitle || targetMeeting.title;
        const rootOriginDate = targetAgenda.originMeetingDate || targetMeeting.date;
        const rootOriginMonth = targetAgenda.carriedFromMonth || targetMeeting.monthKey;
        const rootOriginMonthName = targetAgenda.carriedFromMonthName || targetMeeting.monthName;
        const canonicalAgendaId = targetAgenda.id.startsWith("carried-") 
          ? targetAgenda.id 
          : `carried-from-${targetAgenda.id}`;

        const nextMonthMeetingIndex = next.findIndex(m => m.monthKey === nextMonth.key);

        if (!toggledCompleted) {
          // Uncompleted: MUST exist in next month's meeting!
          const carriedAgendaItem: MeetingAgendaItem = {
            id: canonicalAgendaId,
            title: targetAgenda.title.replace(/\s*\(ยกยอดต่อเนื่อง.*?\)/g, "").trim(),
            category: "continuous",
            completed: false,
            notes: targetAgenda.notes || "ข้อสั่งการที่ยังไม่แล้วเสร็จ",
            assignees: targetAgenda.assignees || [],
            carriedFromMonth: rootOriginMonth,
            carriedFromMonthName: rootOriginMonthName,
            originMeetingDate: rootOriginDate,
            originMeetingTitle: rootOriginTitle,
            sourceMeetingId: meetingId,
          };

          if (nextMonthMeetingIndex !== -1) {
            // Meeting exists in next month: update or append
            const targetMtg = next[nextMonthMeetingIndex];
            const existingIdx = targetMtg.agendas.findIndex(a => 
              a.id === canonicalAgendaId || 
              normalizeAgendaTitle(a.title) === normalizeAgendaTitle(carriedAgendaItem.title)
            );

            if (existingIdx !== -1) {
              targetMtg.agendas[existingIdx] = carriedAgendaItem;
            } else {
              targetMtg.agendas.push(carriedAgendaItem);
            }
          } else {
            // Auto-create next month's meeting draft with this carried item
            next.push({
              id: `mtg-${nextMonth.key}-${Date.now()}`,
              monthKey: nextMonth.key,
              monthName: nextMonth.name,
              date: `${nextMonth.key}-07`,
              title: `การประชุม CC ประจำเดือน (${nextMonth.name})`,
              recorder: targetMeeting.recorder || "วา WK",
              chair: targetMeeting.chair || "นายอัจชนะพงษ์ อัจชนะวราทา (จ๊อบ AA)",
              status: "draft",
              agendas: [carriedAgendaItem],
              observations: `ติดตามข้อสั่งการต่อเนื่องจาก ${rootOriginMonthName} (${rootOriginTitle})`,
              risks: "งานค้างส่งผลกระทบต่อแผนดำเนินงานประจำเดือน",
              solutions: "เร่งรัดผู้รับผิดชอบรายงานความคืบหน้าในการประชุมนี้"
            });
          }
        } else {
          // Completed in this month: remove carried copy from next month so it doesn't linger
          if (nextMonthMeetingIndex !== -1) {
            const targetMtg = next[nextMonthMeetingIndex];
            const cleanTargetTitle = normalizeAgendaTitle(targetAgenda!.title);
            targetMtg.agendas = targetMtg.agendas.filter(a => 
              !(
                a.id === canonicalAgendaId || 
                a.id === targetAgenda!.id ||
                normalizeAgendaTitle(a.title) === cleanTargetTitle
              )
            );
          }
        }
      }

      return [...next];
    });
  };

  // Move task between columns: "draft" <-> "sent"
  const handleMoveTaskStatus = (task: MeetingTask, newStatus: "draft" | "sent") => {
    if (task.status === newStatus) return;

    if (newStatus === "sent") {
      // Trigger Email Draft modal with pre-populated fields
      setEmailModalMeeting(task);
    } else {
      // Move back to draft
      setMeetings(prev => prev.map(m => m.id === task.id ? { ...m, status: "draft" } : m));
    }
  };

  // Complete sending email & mark as sent
  const handleConfirmSendEmail = (emailData: { toList: string[]; ccList: string[]; subject: string; body: string }) => {
    if (!emailModalMeeting) return;

    const now = new Date().toISOString();
    setMeetings(prev => {
      const updated = prev.map(m => {
        if (m.id !== emailModalMeeting.id) return m;
        return {
          ...m,
          status: "sent" as const,
          emailSentAt: now,
          emailRecipientCount: (emailData.toList.length + emailData.ccList.length)
        };
      });
      setCloudJson(CLOUD_KEYS.MEETING_TASKS, updated, "cc_meeting_tasks_v3_fy70");
      return updated;
    });

    showToast(`⚡ จัดส่งบันทึกการประชุมสำเร็จ! เปิดร่างอีเมลใน Gmail เรียบร้อยแล้ว (กรุณากด Send ในแท็บ Gmail เพื่อส่งจริง)`);
    setEmailModalMeeting(null);
  };

  // Delete Meeting Task
  const handleDeleteMeeting = (id: string) => {
    if (confirm("ต้องการลบรายการบันทึกการประชุมนี้ใช่หรือไม่?")) {
      setMeetings(prev => prev.filter(m => m.id !== id));
    }
  };

  // Filter meetings by selected month and sub-tab filter
  const currentMonthMeetings = useMemo(() => {
    return meetings.filter(m => {
      if (m.monthKey !== selectedMonthKey) return false;
      if (meetingTypeFilter === "internal") return m.meetingType !== "executive";
      if (meetingTypeFilter === "executive") return m.meetingType === "executive";
      return true;
    });
  }, [meetings, selectedMonthKey, meetingTypeFilter]);

  const currentMonthInternalCount = useMemo(() => {
    return meetings.filter(m => m.monthKey === selectedMonthKey && m.meetingType !== "executive").length;
  }, [meetings, selectedMonthKey]);

  const currentMonthExecutiveCount = useMemo(() => {
    return meetings.filter(m => m.monthKey === selectedMonthKey && m.meetingType === "executive").length;
  }, [meetings, selectedMonthKey]);

  const draftMeetings = useMemo(() => currentMonthMeetings.filter(m => m.status === "draft"), [currentMonthMeetings]);
  const sentMeetings = useMemo(() => currentMonthMeetings.filter(m => m.status === "sent"), [currentMonthMeetings]);

  return (
    <div className="space-y-6 w-full animate-premium-fade">
      {/* Top Tab Navigation: Full-width evenly distributed */}
      <div className="w-full space-y-3 border-b border-slate-200 pb-3">
        <div className="w-full flex overflow-x-auto no-scrollbar sm:grid sm:grid-cols-3 items-center gap-1.5 bg-slate-100/90 p-1.5 rounded-2xl border border-slate-200/80 shadow-2xs">
          <button
            onClick={() => setActiveTab("tasks")}
            className={`flex-1 shrink-0 sm:shrink min-w-fit justify-center px-3 py-2.5 text-xs md:text-sm font-semibold rounded-xl transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeTab === "tasks"
                ? "bg-[#E03131] text-white shadow-xs font-bold"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/80"
            }`}
          >
            <Calendar size={15} />
            <span>1. บันทึกการประชุม 12 เดือน</span>
          </button>

          <button
            onClick={() => setActiveTab("analytics")}
            className={`flex-1 shrink-0 sm:shrink min-w-fit justify-center px-3 py-2.5 text-xs md:text-sm font-semibold rounded-xl transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeTab === "analytics"
                ? "bg-[#E03131] text-white shadow-xs font-bold"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/80"
            }`}
          >
            <TrendingUp size={15} />
            <span>2. วิเคราะห์ &amp; ข้อสังเกต</span>
          </button>

          <button
            onClick={() => setActiveTab("performance")}
            className={`flex-1 shrink-0 sm:shrink min-w-fit justify-center px-3 py-2.5 text-xs md:text-sm font-semibold rounded-xl transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeTab === "performance"
                ? "bg-[#E03131] text-white shadow-xs font-bold"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/80"
            }`}
          >
            <Award size={15} />
            <span>3. ความรับผิดชอบ &amp; Performance</span>
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: 12-Month Meeting Tasks & 2-Column Kanban Workflow                   */}
      {/* ========================================================================= */}
      {activeTab === "tasks" && (
        <div className="space-y-5">
          {/* 2 Sub-Tabs Selector: ประชุมภายในทีม vs ประชุมร่วมกับผู้บริหาร & Link to ISO */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200/90 shadow-2xs">
            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100/90 rounded-xl border border-slate-200/80">
              <button
                onClick={() => setMeetingTypeFilter("all")}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  meetingTypeFilter === "all"
                    ? "bg-slate-900 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-white"
                }`}
              >
                <span>ทั้งหมด</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                  meetingTypeFilter === "all" ? "bg-slate-700 text-white" : "bg-slate-200 text-slate-700"
                }`}>
                  {meetings.filter(m => m.monthKey === selectedMonthKey).length}
                </span>
              </button>

              <button
                onClick={() => setMeetingTypeFilter("internal")}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  meetingTypeFilter === "internal"
                    ? "bg-[#E03131] text-white shadow-xs font-bold"
                    : "text-slate-600 hover:text-slate-900 hover:bg-white"
                }`}
              >
                <Users size={13} />
                <span>1. ประชุมภายในทีม CC</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                  meetingTypeFilter === "internal" ? "bg-[#b02525] text-white" : "bg-slate-200 text-slate-700"
                }`}>
                  {currentMonthInternalCount}
                </span>
              </button>

              <button
                onClick={() => setMeetingTypeFilter("executive")}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  meetingTypeFilter === "executive"
                    ? "bg-indigo-600 text-white shadow-xs font-bold"
                    : "text-slate-600 hover:text-slate-900 hover:bg-white"
                }`}
              >
                <Award size={13} />
                <span>2. ประชุมร่วมกับผู้บริหาร STeP</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                  meetingTypeFilter === "executive" ? "bg-indigo-800 text-white" : "bg-indigo-100 text-indigo-700"
                }`}>
                  {currentMonthExecutiveCount}
                </span>
              </button>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="flex-1 sm:flex-initial">
                <ExportDataDropdown
                  reportId="meeting"
                  reportTitle="รายงานการประชุม (Meeting & Minutes)"
                  buttonText="Export Data"
                />
              </div>
              <a
                href="/dashboard?view=data-reports&report=iso&tab=requirements-evidence"
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-red-50 to-orange-50 hover:from-red-100 hover:to-orange-100 text-[#E03131] border border-red-200 text-xs font-bold transition-all shadow-2xs group whitespace-nowrap"
                title="คลิกเพื่อไปที่รายงาน ISO 9001 หมวดข้อกำหนดและหลักฐาน (Tab 6)"
              >
                <Sparkles size={13} className="text-[#E03131] animate-pulse shrink-0" />
                <span>ข้อกำหนด ISO 9001 (Tab 6)</span>
                <ArrowRight size={13} className="group-hover:translate-x-0.5 transition-transform shrink-0" />
              </a>
            </div>
          </div>

          {/* Month Selector Bar with Add Month Button */}
          <div className="bg-white dark:bg-zinc-900 p-3 rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-2.5 px-1">
              <span className="text-xs font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider flex items-center gap-1.5">
                <Calendar size={13} className="text-orange-600 dark:text-orange-400 shrink-0" />
                <span>เลือกรอบการประชุมประจำเดือน (เริ่ม ต.ค. 2026 เป็นต้นไป)</span>
              </span>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  onClick={handleAddNewMonth}
                  className="flex-1 sm:flex-initial flex items-center justify-center gap-1 px-3 py-1.5 bg-slate-100 dark:bg-zinc-800 hover:bg-orange-50 dark:hover:bg-zinc-700 hover:text-orange-600 dark:hover:text-orange-400 border border-slate-200 dark:border-zinc-700 hover:border-orange-300 rounded-xl text-[11.5px] font-semibold text-slate-700 dark:text-zinc-200 transition-all cursor-pointer whitespace-nowrap"
                  title="กดเพิ่มเดือนถัดไปได้เรื่อยๆ"
                >
                  <Plus size={12} />
                  <span>เพิ่มเดือนถัดไป</span>
                </button>
                <button
                  onClick={() => {
                    setEditingMeeting(null);
                    setIsNewMeetingModalOpen(true);
                  }}
                  className="flex-1 sm:flex-initial flex items-center justify-center gap-1 px-3.5 py-1.5 bg-[#E03131] hover:bg-[#c92a2a] text-white rounded-xl text-[11.5px] font-bold shadow-xs transition-all cursor-pointer whitespace-nowrap"
                >
                  <Plus size={13} />
                  <span>+ สร้างวาระการประชุม</span>
                </button>
              </div>
            </div>

            {/* Month Badges - Clean evenly distributed grid without horizontal scrollbar */}
            <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-1.5 pt-1">
              {months.map((m) => {
                const isSelected = m.key === selectedMonthKey;
                const count = meetings.filter(item => item.monthKey === m.key).length;
                const shortLabel = formatShortMonth(m.key, m.name);

                return (
                  <button
                    key={m.key}
                    onClick={() => setSelectedMonthKey(m.key)}
                    title={m.name}
                    className={`w-full py-2 px-1 rounded-xl text-[11px] font-bold transition-all flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? "bg-slate-900 dark:bg-orange-600 text-white shadow-xs"
                        : "bg-slate-50 dark:bg-zinc-800/80 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-700 hover:text-slate-900 dark:hover:text-white border border-slate-200/80 dark:border-zinc-700"
                    }`}
                  >
                    <span>{shortLabel}</span>
                    {count > 0 && (
                      <span className={`px-1.5 py-0.2 rounded-full text-[9.5px] font-bold ${
                        isSelected 
                          ? "bg-orange-500 dark:bg-zinc-950 text-white" 
                          : "bg-slate-200 dark:bg-zinc-700 text-slate-700 dark:text-zinc-200"
                      }`}>
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2-Column Kanban Workflow: [แบบร่าง (Draft)] <---> [ส่งบันทึกการประชุม (Sent)] */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            
            {/* Column 1: แบบร่าง (Draft) */}
            <div className="bg-slate-50/70 dark:bg-zinc-900/60 p-4 rounded-2xl border border-slate-200/90 dark:border-zinc-800 shadow-2xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-2 pb-3 border-b border-slate-200 dark:border-zinc-800">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse shrink-0" />
                  <h4 className="text-sm font-black text-slate-900 dark:text-zinc-100">
                    แบบร่างการประชุม (Draft)
                  </h4>
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[11px] font-bold whitespace-nowrap shrink-0">
                    {draftMeetings.length} รายการ
                  </span>
                </div>
                <span className="text-[11px] text-slate-400 dark:text-zinc-500 font-light pl-4.5 sm:pl-0">
                  เตรียมวาระและผู้จดบันทึก
                </span>
              </div>

              {draftMeetings.length === 0 ? (
                <div className="py-12 text-center text-slate-400 dark:text-zinc-500 space-y-2 border-2 border-dashed border-slate-200 dark:border-zinc-800 rounded-xl">
                  <FileText size={28} className="mx-auto text-slate-300 dark:text-zinc-600" />
                  <p className="text-xs">ยังไม่มีบันทึกการประชุมแบบร่างในเดือนนี้</p>
                  <button
                    onClick={() => {
                      setEditingMeeting(null);
                      setIsNewMeetingModalOpen(true);
                    }}
                    className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                  >
                    + สร้างวาระการประชุมประจำเดือน {months.find(m => m.key === selectedMonthKey)?.name}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {draftMeetings.map(meeting => (
                    <MeetingCard 
                      key={meeting.id}
                      meeting={meeting}
                      onToggleAgenda={handleToggleAgendaCompleted}
                      onMoveStatus={() => handleMoveTaskStatus(meeting, "sent")}
                      onEdit={() => {
                        setEditingMeeting(meeting);
                        setIsNewMeetingModalOpen(true);
                      }}
                      onDelete={() => handleDeleteMeeting(meeting.id)}
                      onCapture={() => setCapturingMeeting(meeting)}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Column 2: ส่งบันทึกการประชุมแล้ว (Sent) */}
            <div className="bg-slate-50/70 dark:bg-zinc-900/60 p-4 rounded-2xl border border-slate-200/90 dark:border-zinc-800 shadow-2xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-2 pb-3 border-b border-slate-200 dark:border-zinc-800">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                  <h4 className="text-sm font-black text-slate-900 dark:text-zinc-100">
                    ส่งบันทึกการประชุมแล้ว (Sent)
                  </h4>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold whitespace-nowrap shrink-0">
                    {sentMeetings.length} รายการ
                  </span>
                </div>
                <span className="text-[11px] text-slate-400 dark:text-zinc-500 font-light pl-4.5 sm:pl-0">
                  ส่งอีเมลและรับรองมติ
                </span>
              </div>

              {sentMeetings.length === 0 ? (
                <div className="py-12 text-center text-slate-400 dark:text-zinc-500 space-y-2 border-2 border-dashed border-slate-200 dark:border-zinc-800 rounded-xl">
                  <CheckCircle2 size={28} className="mx-auto text-slate-300 dark:text-zinc-600" />
                  <p className="text-xs">ยังไม่มีการส่งบันทึกการประชุมในเดือนนี้</p>
                  <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                    ย้ายงานจากคอลัมน์แบบร่างเพื่อส่งอีเมลถึงทีมและผู้บริหาร
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {sentMeetings.map(meeting => (
                    <MeetingCard 
                      key={meeting.id}
                      meeting={meeting}
                      onToggleAgenda={handleToggleAgendaCompleted}
                      onMoveStatus={() => handleMoveTaskStatus(meeting, "draft")}
                      onEdit={() => {
                        setEditingMeeting(meeting);
                        setIsNewMeetingModalOpen(true);
                      }}
                      onDelete={() => handleDeleteMeeting(meeting.id)}
                      onCapture={() => setCapturingMeeting(meeting)}
                    />
                  ))}
                </div>
              )}
            </div>

          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: Analytics, Observations, Risks & Solutions Filtered by Q / M / Y   */}
      {/* ========================================================================= */}
      {activeTab === "analytics" && (
        <MeetingAnalyticsView meetings={meetings} months={months} />
      )}

      {/* ========================================================================= */}
      {/* TAB 3: Accountability & Performance Tracking by Assignee / Team           */}
      {/* ========================================================================= */}
      {activeTab === "performance" && (
        <MeetingPerformanceView meetings={meetings} months={months} assignees={assignees} />
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: Email Dispatch Modal for Meeting Records                         */}
      {/* ========================================================================= */}
      {emailModalMeeting && (
        <MeetingEmailModal 
          meeting={emailModalMeeting}
          assignees={assignees}
          executives={executives}
          onConfirm={handleConfirmSendEmail}
          onClose={() => setEmailModalMeeting(null)}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: Create / Edit Meeting Task Form                                  */}
      {/* ========================================================================= */}
      {isNewMeetingModalOpen && (
        <CreateEditMeetingModal 
          monthKey={selectedMonthKey}
          monthName={months.find(m => m.key === selectedMonthKey)?.name || selectedMonthKey}
          assignees={assignees}
          initialMeeting={editingMeeting}
          onSave={(savedMeeting) => {
            setMeetings(prev => {
              const idx = prev.findIndex(m => m.id === savedMeeting.id);
              if (idx !== -1) {
                const copy = [...prev];
                copy[idx] = savedMeeting;
                return copy;
              }
              return [savedMeeting, ...prev];
            });
            setIsNewMeetingModalOpen(false);
            setEditingMeeting(null);
          }}
          onClose={() => {
            setIsNewMeetingModalOpen(false);
            setEditingMeeting(null);
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: Capture / Export Meeting Agenda Card Modal                       */}
      {/* ========================================================================= */}
      {capturingMeeting && (
        <MeetingCaptureModal
          meeting={capturingMeeting}
          onClose={() => setCapturingMeeting(null)}
        />
      )}

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-[9999] flex items-center gap-3 bg-zinc-900/95 backdrop-blur-md text-white px-5 py-3.5 rounded-2xl border border-zinc-700 shadow-2xl animate-in slide-in-from-bottom-5">
          <div className="w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center text-xs shrink-0 font-bold">
            ✓
          </div>
          <span className="text-xs font-medium leading-relaxed">{toastMessage}</span>
          <button 
            type="button" 
            onClick={() => setToastMessage(null)} 
            className="text-zinc-400 hover:text-white text-xs ml-2 cursor-pointer font-bold"
          >
            ✕
          </button>
        </div>
      )}

    </div>
  );
}

// =============================================================================
// SUB-COMPONENT: Meeting Card (Renders inside the 2 columns)
// =============================================================================
// SUB-COMPONENT: Meeting Capture Modal (Publication-Grade Agenda Card)
// =============================================================================
const formatThaiMeetingDate = (dateStr?: string) => {
  if (!dateStr) return "-";
  try {
    const parts = dateStr.split("-");
    if (parts.length === 3) {
      const year = parseInt(parts[0]);
      const monthIdx = parseInt(parts[1]) - 1;
      const day = parseInt(parts[2]);
      const thaiMonths = [
        "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
        "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"
      ];
      if (monthIdx >= 0 && monthIdx < 12) {
        return `${day} ${thaiMonths[monthIdx]} ${year}`;
      }
    }
  } catch {}
  return dateStr;
};

function MeetingCaptureModal({
  meeting,
  onClose
}: {
  meeting: MeetingTask;
  onClose: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const cardRef = useRef<HTMLDivElement>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const captureCardCanvas = async (el: HTMLElement) => {
    return captureElementAsStyledCanvas(el, {
      scale: 2.5,
      backgroundColor: "#FFFFFF",
      fixedWidthPx: 600,
    });
  };

  const handleDownloadPng = async () => {
    if (!cardRef.current) return;
    setIsExporting(true);
    try {
      await new Promise((r) => setTimeout(r, 80));
      const canvas = await captureCardCanvas(cardRef.current);
      const dataUrl = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      const cleanTitle = (meeting.title || "Agenda").replace(/[^a-zA-Z0-9ก-๙]/g, "_");
      link.download = `Agenda_${cleanTitle}_${meeting.date}.png`;
      link.href = dataUrl;
      link.click();
      showToast("✓ บันทึกภาพ PNG สำเร็จเรียบร้อย");
    } catch (err) {
      console.error("Export PNG error:", err);
      showToast("เกิดข้อผิดพลาดในการบันทึกภาพ");
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyImage = async () => {
    if (!cardRef.current) return;
    setIsExporting(true);
    try {
      await new Promise((r) => setTimeout(r, 80));
      const canvas = await captureCardCanvas(cardRef.current);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png")
      );
      if (blob && navigator.clipboard && (window as any).ClipboardItem) {
        try {
          await navigator.clipboard.write([
            new (window as any).ClipboardItem({ "image/png": blob }),
          ]);
          showToast("✓ คัดลอกรูปภาพแล้ว! กด Ctrl+V วางใน LINE หรือแชตได้ทันที");
        } catch (writeErr) {
          console.error("ClipboardItem write error:", writeErr);
          showToast("เบราว์เซอร์ไม่อนุญาตคัดลอกรูปภาพโดยตรง กรุณากดปุ่มดาวน์โหลดภาพ PNG แทน");
        }
      } else {
        showToast("เบราว์เซอร์ไม่รองรับคัดลอกรูปภาพ กรุณากดปุ่มดาวน์โหลดภาพ PNG แทน");
      }
    } catch (err) {
      console.error("Copy Image error:", err);
      showToast("เกิดข้อผิดพลาดในการสร้างภาพ");
    } finally {
      setIsExporting(false);
    }
  };

  const groupedSections = useMemo(
    () => groupAgendasByCanonicalSection(meeting.agendas),
    [meeting.agendas]
  );

  const handleCopyText = async () => {
    let text = `${meeting.title}\n`;
    text += `วันที่ประชุม: ${formatThaiMeetingDate(meeting.date)} (รอบ ${meeting.monthName || "-"})\n`;
    if (meeting.chair) text += `ประธาน: ${meeting.chair}\n`;
    if (meeting.recorder) text += `ผู้จดบันทึก: ${meeting.recorder}\n`;

    groupedSections.forEach((sec) => {
      text += `\n${sec.title}\n`;
      if (sec.items.length === 0) {
        text += `   - ${sec.emptyText}\n`;
      } else {
        sec.items.forEach(({ item: ag, subNumber }) => {
          text += `   ${subNumber} ${ag.title}${ag.completed ? " (ดำเนินการแล้ว)" : ""}\n`;
          if (ag.notes) {
            text += `       • รายละเอียด: ${ag.notes}\n`;
          }
          if (ag.assignees && ag.assignees.length > 0) {
            text += `       • ผู้รับผิดชอบ: ${ag.assignees.join(", ")}\n`;
          }
        });
      }
    });

    if (meeting.observations) {
      text += `\nข้อสังเกต:\n${meeting.observations}\n`;
    }
    if (meeting.risks) {
      text += `\nความเสี่ยง:\n${meeting.risks}\n`;
    }
    if (meeting.solutions) {
      text += `\nแนวทางแก้ไข:\n${meeting.solutions}\n`;
    }

    try {
      await navigator.clipboard.writeText(text);
      showToast("✓ คัดลอกข้อความสรุปวาระสำเร็จ (พร้อมวางใน LINE)");
    } catch {
      showToast("ไม่สามารถคัดลอกข้อความได้");
    }
  };

  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden font-sans">
        {/* Modal Toolbar */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera size={16} className="text-slate-700" />
            <span className="text-sm font-bold text-slate-900">แคปหรือบันทึกภาพวาระการประชุม</span>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-slate-800 rounded-full hover:bg-slate-200 transition-colors cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        {/* Preview Card Body (Block scroll container so white document background extends 100% to bottom row) */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100">
          <div
            ref={cardRef}
            id="meeting-agenda-capture-card"
            className="mx-auto h-fit w-full max-w-[600px] bg-white p-6 sm:p-7 rounded-2xl border border-slate-200 shadow-sm text-slate-800 space-y-5"
          >
            {/* Minimal Formal Letterhead */}
            <div className="border-b-2 border-slate-900 pb-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] uppercase font-bold tracking-widest text-slate-500">
                  CMU STeP • CC TEAM AGENDA
                </span>
                <span className="text-[10.5px] px-2.5 py-0.5 rounded-md font-bold bg-slate-100 text-slate-800 border border-slate-200 shrink-0 whitespace-nowrap">
                  {meeting.meetingType === "executive" ? "ประชุมร่วมกับผู้บริหาร STeP" : "ประชุมภายในทีม CC"}
                </span>
              </div>

              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 leading-snug w-full">
                {normalizeThaiTextSpacing(meeting.title)}
              </h3>
            </div>

            {/* Clean Proportional Metadata Table (3:2 ratio so full chair name + title fits cleanly without clipping) */}
            <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50/70 divide-y divide-slate-200">
              <div className="grid grid-cols-5 divide-x divide-slate-200">
                <div className="col-span-3 px-3.5 py-2.5 space-y-0.5">
                  <div className="text-[10.5px] font-semibold text-slate-500">
                    วันที่ประชุม
                  </div>
                  <div className="font-bold text-slate-900 text-xs sm:text-[13px] leading-normal">
                    {formatThaiMeetingDate(meeting.date)}
                  </div>
                </div>
                <div className="col-span-2 px-3.5 py-2.5 space-y-0.5">
                  <div className="text-[10.5px] font-semibold text-slate-500">
                    รอบประจำเดือน
                  </div>
                  <div className="font-bold text-slate-900 text-xs sm:text-[13px] leading-normal">
                    {normalizeThaiTextSpacing(meeting.monthName) || "-"}
                  </div>
                </div>
              </div>

              {(meeting.chair || meeting.recorder) && (
                <div className="grid grid-cols-5 divide-x divide-slate-200">
                  <div className="col-span-3 px-3.5 py-2.5 space-y-0.5">
                    <div className="text-[10.5px] font-semibold text-slate-500">
                      ประธานการประชุม
                    </div>
                    <div className="font-bold text-slate-900 text-xs sm:text-[13px] leading-normal">
                      {normalizeThaiTextSpacing(meeting.chair) || "-"}
                    </div>
                  </div>
                  <div className="col-span-2 px-3.5 py-2.5 space-y-0.5">
                    <div className="text-[10.5px] font-semibold text-slate-500">
                      ผู้จดบันทึก
                    </div>
                    <div className="font-bold text-slate-900 text-xs sm:text-[13px] leading-normal">
                      {normalizeThaiTextSpacing(meeting.recorder) || "-"}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 3 Strictly Ordered Unified Section Panels: 1. วาระแจ้งเพื่อทราบ -> 2. วาระต่อเนื่อง -> 3. วาระอื่นๆ */}
            <div className="space-y-4">
              {groupedSections.map((section) => (
                <div
                  key={section.key}
                  className="rounded-xl border border-slate-200 overflow-hidden bg-white"
                >
                  {/* Full-width Crisp Section Header */}
                  <div className="flex items-center justify-between px-4 py-2.5 bg-slate-100 border-b border-slate-200">
                    <div className="flex items-center gap-2.5">
                      <span className="w-1 h-4 rounded-full bg-slate-900 shrink-0" />
                      <h4 className="text-xs sm:text-[13.5px] font-extrabold text-slate-900">
                        {section.title}
                      </h4>
                    </div>
                    <span className="text-[10.5px] font-semibold text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200/90 whitespace-nowrap">
                      {section.items.length > 0 ? `${section.items.length} วาระ` : "ไม่มีวาระ"}
                    </span>
                  </div>

                  {section.items.length === 0 ? (
                    <div className="px-4 py-3 bg-slate-50/40 text-[11.5px] text-slate-400">
                      — {section.emptyText} —
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200">
                      {section.items.map(({ item: ag, subNumber }) => (
                        <div key={ag.id} className="p-4 bg-white text-xs">
                          <div className="flex items-start gap-3">
                            {/* Fixed Left Number Column */}
                            <span className="w-9 py-0.5 text-center rounded bg-slate-900 text-white font-mono text-[10.5px] font-bold shrink-0 mt-0.5">
                              {subNumber}
                            </span>

                            {/* Aligned Right Content Column */}
                            <div className="flex-1 min-w-0 space-y-2">
                              <div className="flex items-start justify-between gap-2.5">
                                <div className="font-bold text-slate-900 leading-snug text-xs sm:text-[13.5px]">
                                  {normalizeThaiTextSpacing(ag.title)}
                                </div>
                                {ag.completed && (
                                  <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0 whitespace-nowrap">
                                    ✓ ดำเนินการแล้ว
                                  </span>
                                )}
                              </div>

                              {ag.notes && (
                                <div className="text-[11.5px] text-slate-700 font-normal leading-relaxed whitespace-pre-line bg-slate-50/70 px-3.5 py-2.5 rounded-lg border border-slate-200/70">
                                  {normalizeThaiTextSpacing(ag.notes)}
                                </div>
                              )}

                              {((ag.assignees && ag.assignees.length > 0) || ag.carriedFromMonth) && (
                                <div className="pt-1.5 space-y-1.5">
                                  {ag.assignees && ag.assignees.length > 0 && (
                                    <div className="flex items-start gap-2">
                                      <span className="text-[11px] font-semibold text-slate-500 shrink-0 whitespace-nowrap pt-0.5">
                                        ผู้รับผิดชอบ:
                                      </span>
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        {ag.assignees.map((name) => (
                                          <span
                                            key={name}
                                            className="px-2 py-0.5 rounded bg-slate-50 border border-slate-200 text-slate-800 text-[11px] font-semibold whitespace-nowrap"
                                          >
                                            {normalizeThaiTextSpacing(name)}
                                          </span>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {ag.carriedFromMonth && (
                                    <div className="text-[10.5px] text-slate-500 flex items-center justify-between gap-2 pt-0.5">
                                      <span>
                                        สืบเนื่องจาก: {normalizeThaiTextSpacing(ag.originMeetingTitle || ag.carriedFromMonthName || ag.carriedFromMonth)}
                                      </span>
                                      {ag.originMeetingDate && (
                                        <span className="font-mono text-[10px] text-slate-400 shrink-0 whitespace-nowrap">
                                          ({ag.originMeetingDate})
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Unified Structured Summary Table: ข้อสังเกต / ความเสี่ยง / แนวทางแก้ไข */}
            {(meeting.observations || meeting.risks || meeting.solutions) && (
              <div className="rounded-xl border border-slate-200 overflow-hidden divide-y divide-slate-200 bg-white text-xs">
                {meeting.observations && (
                  <div className="flex items-stretch">
                    <div className="w-24 shrink-0 px-3 py-2.5 bg-slate-100/80 border-r border-slate-200 font-bold text-slate-900 text-[11px] flex items-start whitespace-nowrap">
                      ข้อสังเกต
                    </div>
                    <div className="flex-1 px-3.5 py-2.5 text-[11.5px] text-slate-700 leading-relaxed whitespace-pre-line">
                      {normalizeThaiTextSpacing(meeting.observations).replace(/\)\)/g, ")")}
                    </div>
                  </div>
                )}
                {meeting.risks && (
                  <div className="flex items-stretch">
                    <div className="w-24 shrink-0 px-3 py-2.5 bg-slate-100/80 border-r border-slate-200 font-bold text-slate-900 text-[11px] flex items-start whitespace-nowrap">
                      ความเสี่ยง
                    </div>
                    <div className="flex-1 px-3.5 py-2.5 text-[11.5px] text-slate-700 leading-relaxed whitespace-pre-line">
                      {normalizeThaiTextSpacing(meeting.risks)}
                    </div>
                  </div>
                )}
                {meeting.solutions && (
                  <div className="flex items-stretch">
                    <div className="w-24 shrink-0 px-3 py-2.5 bg-slate-100/80 border-r border-slate-200 font-bold text-slate-900 text-[11px] flex items-start whitespace-nowrap">
                      แนวทางแก้ไข
                    </div>
                    <div className="flex-1 px-3.5 py-2.5 text-[11.5px] text-slate-700 leading-relaxed whitespace-pre-line">
                      {normalizeThaiTextSpacing(meeting.solutions)}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Minimal Official Footer */}
            <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-400 font-medium">
              <span>Creative &amp; Communication Team • CMU STeP</span>
              <span className="font-mono font-semibold tracking-wider">CC MEETING RECORD</span>
            </div>
          </div>
        </div>

        {/* Modal Actions Footer */}
        <div className="p-4 border-t border-slate-200 bg-white flex flex-col sm:flex-row items-center justify-between gap-2.5">
          <div className="text-xs text-slate-500 font-medium">
            {toastMessage ? (
              <span className="text-emerald-600 font-bold">{toastMessage}</span>
            ) : (
              <span>สามารถบันทึกภาพ PNG หรือกดคัดลอกรูปภาพไปวางใน LINE ได้ทันที</span>
            )}
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              onClick={handleCopyText}
              className="flex-1 sm:flex-initial px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all"
            >
              <Copy size={13} />
              <span>คัดลอกข้อความ</span>
            </button>
            <button
              onClick={handleCopyImage}
              disabled={isExporting}
              className="flex-1 sm:flex-initial px-3 py-2 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all"
            >
              <Camera size={13} />
              <span>คัดลอกรูปภาพ</span>
            </button>
            <button
              onClick={handleDownloadPng}
              disabled={isExporting}
              className="flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all shadow-xs"
            >
              <Download size={13} />
              <span>{isExporting ? "กำลังสร้าง..." : "บันทึกภาพ PNG"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

// =============================================================================
// SUB-COMPONENT: Meeting Card (Renders inside the 2 columns)
// =============================================================================
function MeetingCard({
  meeting,
  onToggleAgenda,
  onMoveStatus,
  onEdit,
  onDelete,
  onCapture
}: {
  meeting: MeetingTask;
  onToggleAgenda: (meetingId: string, agendaId: string) => void;
  onMoveStatus: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onCapture: () => void;
}) {
  const isSent = meeting.status === "sent";
  const groupedSections = useMemo(
    () => groupAgendasByCanonicalSection(meeting.agendas),
    [meeting.agendas]
  );

  return (
    <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 transition-all duration-200 shadow-2xs hover:border-slate-300 dark:hover:border-zinc-700 space-y-5">
      {/* Top Header */}
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-zinc-800 pb-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {meeting.meetingType === "executive" ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-[11px] font-semibold">
                ประชุมร่วมกับผู้บริหาร
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-800 dark:text-zinc-200 text-[11px] font-semibold border border-slate-200 dark:border-zinc-700">
                ประชุมภายในทีม CC
              </span>
            )}

            {(meeting.isoLinked || meeting.meetingType === "executive") && (
              <a
                href="/dashboard?view=data-reports&report=iso&tab=requirements-evidence"
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-slate-50 hover:bg-slate-100 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-600 dark:text-zinc-300 text-[11px] font-medium border border-slate-200 dark:border-zinc-700 transition-colors"
                title="คลิกเพื่อเปิดรายงานข้อกำหนด ISO 9001 Tab 6"
              >
                <span>ISO 9001 Linked ➔</span>
              </a>
            )}

            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-slate-50 dark:bg-zinc-800/60 text-slate-600 dark:text-zinc-300 text-[11px] font-medium border border-slate-200/80 dark:border-zinc-700/80">
              {formatThaiMeetingDate(meeting.date)}
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-slate-50 dark:bg-zinc-800/60 text-slate-600 dark:text-zinc-300 text-[11px] font-medium border border-slate-200/80 dark:border-zinc-700/80">
              ผู้จด: <span className="text-slate-900 dark:text-zinc-100 font-semibold">{meeting.recorder || "ไม่ระบุ"}</span>
            </span>
          </div>

          <h4 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-zinc-100 leading-snug pt-0.5">
            {meeting.title}
          </h4>
          {meeting.chair && (
            <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">
              ประธาน: <span className="font-semibold text-slate-800 dark:text-zinc-200">{meeting.chair}</span>
            </p>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={onCapture}
            className="px-3 py-1.5 text-slate-700 hover:text-slate-900 dark:text-zinc-300 dark:hover:text-zinc-100 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer flex items-center gap-1.5 text-[11px] font-semibold border border-slate-200 dark:border-zinc-700"
            title="แคปหรือบันทึกภาพวาระการประชุม (สำหรับแจ้งทีมและผู้บริหาร)"
          >
            <Camera size={13} className="text-slate-500" />
            <span className="hidden sm:inline">แคปภาพวาระ</span>
          </button>
          <button
            onClick={onEdit}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            title="แก้ไขข้อมูล"
          >
            <Edit3 size={14} />
          </button>
          <button
            onClick={onDelete}
            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
            title="ลบรายการ"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {/* 3 Ordered Agenda Sections: 1. วาระแจ้งเพื่อทราบ -> 2. วาระต่อเนื่อง -> 3. วาระอื่นๆ */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-600 dark:text-zinc-300 tracking-wide">
            ระเบียบวาระการประชุม (รวม {meeting.agendas.length} วาระ)
          </span>
        </div>

        <div className="space-y-4">
          {groupedSections.map((section) => (
            <div
              key={section.key}
              className="rounded-xl border border-slate-200 dark:border-zinc-800 overflow-hidden bg-white dark:bg-zinc-900"
            >
              {/* Full-width Crisp Section Header */}
              <div className="flex items-center justify-between px-4 py-2.5 bg-slate-100/90 dark:bg-zinc-800/80 border-b border-slate-200 dark:border-zinc-800">
                <div className="flex items-center gap-2.5">
                  <span className="w-1 h-4 rounded-full bg-slate-900 dark:bg-zinc-200 shrink-0" />
                  <h5 className="text-[13px] sm:text-sm font-extrabold text-slate-900 dark:text-zinc-100 tracking-tight">
                    {section.title}
                  </h5>
                </div>
                <span className="text-[11px] font-semibold text-slate-600 dark:text-zinc-300 bg-white dark:bg-zinc-900 px-2 py-0.5 rounded border border-slate-200/90 dark:border-zinc-700">
                  {section.items.length > 0 ? `${section.items.length} วาระ` : "ไม่มีวาระ"}
                </span>
              </div>

              {section.items.length === 0 ? (
                <div className="px-4 py-3 bg-slate-50/40 dark:bg-zinc-900/40 text-xs text-slate-400">
                  — {section.emptyText} —
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-zinc-800">
                  {section.items.map(({ item: ag, subNumber }) => (
                    <div
                      key={ag.id}
                      className={`p-4 text-xs transition-colors ${
                        ag.completed
                          ? "bg-slate-50/60 dark:bg-zinc-900/50"
                          : "bg-white dark:bg-zinc-900 hover:bg-slate-50/40 dark:hover:bg-zinc-800/40"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          onClick={() => onToggleAgenda(meeting.id, ag.id)}
                          className="mt-0.5 text-slate-400 hover:text-slate-800 dark:hover:text-zinc-200 cursor-pointer shrink-0 transition-colors"
                          title={ag.completed ? "คลิกเพื่อยกเลิกสถานะเสร็จสิ้น" : "คลิกเพื่อทำเครื่องหมายว่าเสร็จสิ้น"}
                        >
                          {ag.completed ? (
                            <CheckSquare size={16} className="text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Square size={16} className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-300" />
                          )}
                        </button>

                        <span className="w-9 py-0.5 text-center rounded bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-900 dark:text-zinc-200 font-mono text-[11px] font-bold shrink-0 mt-0.5">
                          {subNumber}
                        </span>

                        <div className="flex-1 min-w-0 space-y-2">
                          <div className="flex items-start justify-between gap-2.5">
                            <h6
                              className={`text-[13px] sm:text-sm leading-snug font-bold ${
                                ag.completed
                                  ? "text-slate-500 dark:text-zinc-400"
                                  : "text-slate-900 dark:text-zinc-100"
                              }`}
                            >
                              {ag.title}
                            </h6>

                            {ag.completed && (
                              <span className="text-[10.5px] px-2 py-0.5 rounded font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 shrink-0 whitespace-nowrap">
                                ✓ ดำเนินการแล้ว
                              </span>
                            )}
                          </div>

                          {ag.notes && (
                            <div
                              className={`text-xs font-normal leading-relaxed whitespace-pre-line px-3 py-2 rounded-lg border ${
                                ag.completed
                                  ? "bg-slate-100/60 dark:bg-zinc-800/40 border-slate-200/60 dark:border-zinc-800 text-slate-500 dark:text-zinc-500"
                                  : "bg-slate-50/70 dark:bg-zinc-800/50 border-slate-200/70 dark:border-zinc-700/80 text-slate-600 dark:text-zinc-300"
                              }`}
                            >
                              {ag.notes.trim()}
                            </div>
                          )}

                          {((ag.assignees && ag.assignees.length > 0) || ag.carriedFromMonth) && (
                            <div className="pt-1 space-y-1.5">
                              {ag.assignees && ag.assignees.length > 0 && (
                                <div className="flex items-start gap-2">
                                  <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 shrink-0 whitespace-nowrap pt-0.5">
                                    ผู้รับผิดชอบ:
                                  </span>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {ag.assignees.map((name) => (
                                      <span
                                        key={name}
                                        className="px-2 py-0.5 rounded bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-800 dark:text-zinc-200 text-[11.5px] font-semibold"
                                      >
                                        {name}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {ag.carriedFromMonth && (
                                <div className="text-[11px] text-slate-500 dark:text-zinc-400 flex items-center justify-between gap-2 pt-0.5">
                                  <span>
                                    สืบเนื่องจาก: {ag.originMeetingTitle || ag.carriedFromMonthName || ag.carriedFromMonth}
                                  </span>
                                  {ag.originMeetingDate && (
                                    <span className="text-slate-400 font-mono text-[10px] shrink-0">
                                      ({ag.originMeetingDate})
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Unified Structured Observations / Risks / Solutions Table */}
      {(meeting.observations || meeting.risks || meeting.solutions) && (
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 overflow-hidden divide-y divide-slate-200 dark:divide-zinc-800 bg-white dark:bg-zinc-900 text-xs">
          {meeting.observations && (
            <div className="flex items-stretch">
              <div className="w-24 shrink-0 px-3 py-2 bg-slate-50 dark:bg-zinc-800/80 border-r border-slate-200 dark:border-zinc-800 font-bold text-slate-800 dark:text-zinc-200 text-[11px]">
                ข้อสังเกต
              </div>
              <div className="flex-1 px-3.5 py-2 text-[11.5px] text-slate-600 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                {meeting.observations.replace(/\)\)/g, ")")}
              </div>
            </div>
          )}
          {meeting.risks && (
            <div className="flex items-stretch">
              <div className="w-24 shrink-0 px-3 py-2 bg-slate-50 dark:bg-zinc-800/80 border-r border-slate-200 dark:border-zinc-800 font-bold text-slate-800 dark:text-zinc-200 text-[11px]">
                ความเสี่ยง
              </div>
              <div className="flex-1 px-3.5 py-2 text-[11.5px] text-slate-600 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                {meeting.risks}
              </div>
            </div>
          )}
          {meeting.solutions && (
            <div className="flex items-stretch">
              <div className="w-24 shrink-0 px-3 py-2 bg-slate-50 dark:bg-zinc-800/80 border-r border-slate-200 dark:border-zinc-800 font-bold text-slate-800 dark:text-zinc-200 text-[11px]">
                แนวทางแก้ไข
              </div>
              <div className="flex-1 px-3.5 py-2 text-[11.5px] text-slate-600 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                {meeting.solutions}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Card Action Button: Move between Draft and Sent */}
      <div className="mt-4 pt-2.5 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between">
        {isSent ? (
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1">
              <Check size={13} /> ส่งอีเมลแล้ว ({meeting.emailRecipientCount || 0} ท่าน)
            </span>
          </div>
        ) : (
          <span className="text-[11px] text-slate-400">สถานะ: รอส่งบันทึก</span>
        )}

        <button
          onClick={onMoveStatus}
          className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer ${
            isSent
              ? "bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700"
              : "bg-slate-900 hover:bg-slate-800 text-white dark:bg-zinc-100 dark:hover:bg-zinc-200 dark:text-zinc-900"
          }`}
        >
          {isSent ? (
            <>
              <ChevronLeft size={13} />
              <span>ย้ายกลับเป็นแบบร่าง</span>
            </>
          ) : (
            <>
              <span>ส่งบันทึกการประชุม</span>
              <ArrowRight size={13} />
            </>
          )}
        </button>
      </div>
    </div>
  );
}

// =============================================================================
// MODAL: Dieter Rams Inspired Email Draft Modal (Sends to Team & Executives)
// =============================================================================
function MeetingEmailModal({
  meeting,
  assignees,
  executives,
  onConfirm,
  onClose,
}: {
  meeting: MeetingTask;
  assignees: any[];
  executives: any[];
  onConfirm: (emailData: { toList: string[]; ccList: string[]; subject: string; body: string }) => void;
  onClose: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  // Pre-fill Executive recipients (To: คณะผู้บริหาร & ผู้อำนวยการ)
  // เริ่มต้นใส่ adchanapong@step.cmu.ac.th ไว้ก่อนตามที่ผู้ใช้กำหนด (คนอื่นค่อยใส่ทีหลัง)
  const [selectedExecs, setSelectedExecs] = useState<string[]>(["adchanapong@step.cmu.ac.th"]);

  // Pre-fill CC Team members (ลบเมล cc-team@step.cmu.ac.th ออก)
  const [selectedCC, setSelectedCC] = useState<string[]>(() => {
    // 1. If assignees passed from props, map all active operational members (excluding cc-team)
    if (assignees && assignees.length > 0) {
      const emailList: string[] = [];
      assignees.forEach(a => {
        const mail = a.email || `${(a.name || '').toLowerCase().replace(/\s+/g, '')}@step.cmu.ac.th`;
        if (mail && mail.toLowerCase() !== "cc-team@step.cmu.ac.th" && !emailList.includes(mail)) {
          emailList.push(mail);
        }
      });
      return emailList;
    }

    // 2. Default fallback: all 12 official CC Team members (ลบ cc-team@step.cmu.ac.th ออก)
    return [
      "adchanapong@step.cmu.ac.th", // จ๊อบ AA
      "wasita@step.cmu.ac.th",      // วา WK
      "ratiporn@step.cmu.ac.th",    // จอย RL
      "autcharaporn@step.cmu.ac.th",// พิม AC
      "lalipat@step.cmu.ac.th",     // เยียร์ LLP
      "thanchanok@step.cmu.ac.th",  // เตนท์ TC
      "matanin@step.cmu.ac.th",     // นิน MTN
      "chonnikarn@step.cmu.ac.th",  // โอ๊ต CNB
      "siriluk@step.cmu.ac.th",     // เอ็นจอย SLR
      "kanyakorn@step.cmu.ac.th",   // แก้ว KYK
      "thitiya@step.cmu.ac.th",     // ต้า TTY
      "itsara@step.cmu.ac.th"       // ก้อง IK
    ];
  });

  const [extraTo, setExtraTo] = useState("");
  const [extraCC, setExtraCC] = useState("");
  const [subject, setSubject] = useState(`[CC TEAM • บันทึกการประชุม] ${meeting.title} (${meeting.monthName})`);
  
  // Build initial formal email body grouped strictly into 1. วาระแจ้งเพื่อทราบ -> 2. วาระต่อเนื่อง -> 3. วาระอื่นๆ
  const [emailBody, setEmailBody] = useState(() => {
    const sections = groupAgendasByCanonicalSection(meeting.agendas);
    let text = `เรียน คณะผู้บริหาร และเพื่อนร่วมทีม CC ทุกท่าน\n\n`;
    text += `เรื่อง: รายงานสรุปบันทึกการประชุม และการติดตามข้อสั่งการประจำเดือน ${meeting.monthName}\n`;
    text += `วันที่ประชุม: ${meeting.date}\n`;
    text += `ประธานในที่ประชุม: ${meeting.chair || 'นายอัจชนะพงษ์ อัจชนะวราทา'}\n`;
    text += `ผู้จดบันทึกการประชุม: ${meeting.recorder || 'นางสาววาสิตา กอบธัญกิจ'}\n\n`;
    text += `------------------------------------------------------------\n`;
    text += `สรุประเบียบวาระการประชุมและมติที่ประชุม\n`;
    text += `------------------------------------------------------------\n`;
    sections.forEach((sec) => {
      text += `\n${sec.title}\n`;
      if (sec.items.length === 0) {
        text += `   - ${sec.emptyText}\n`;
      } else {
        sec.items.forEach(({ item: ag, subNumber }) => {
          text += `   ${subNumber} ${ag.title}\n`;
          text += `       • สถานะ: ${ag.completed ? 'ดำเนินการแล้วเสร็จ' : sec.key === 'continuous' ? 'อยู่ระหว่างดำเนินการ (ติดตามต่อเนื่อง)' : 'รับทราบ/บันทึกมติ'}\n`;
          if (ag.assignees && ag.assignees.length > 0) {
            text += `       • ผู้รับผิดชอบ: ${ag.assignees.join(', ')}\n`;
          }
          if (ag.notes) text += `       • รายละเอียด/มติ: ${ag.notes}\n`;
          if (ag.carriedFromMonth) {
            text += `       • สืบเนื่องจาก: ${ag.originMeetingTitle || ag.carriedFromMonthName || ag.carriedFromMonth} (${ag.originMeetingDate || ag.carriedFromMonth})\n`;
          }
        });
      }
    });
    text += `\n`;

    if (meeting.observations || meeting.risks || meeting.solutions) {
      text += `------------------------------------------------------------\n`;
      text += `ข้อสังเกต ความเสี่ยง และแนวทางแก้ไขเชิงปฏิบัติการ\n`;
      text += `------------------------------------------------------------\n`;
      if (meeting.observations) text += `• ข้อสังเกต: ${meeting.observations}\n`;
      if (meeting.risks) text += `• ความเสี่ยง: ${meeting.risks}\n`;
      if (meeting.solutions) text += `• แนวทางพัฒนา/แก้ไข: ${meeting.solutions}\n`;
      text += `\n`;
    }

    text += `ทั้งนี้ ท่านสามารถเปิดดูรายละเอียดและอัปเดตงานต่อเนื่องได้ทางระบบ CC Insights\n\n`;
    text += `ขอแสดงความนับถือ,\n`;
    text += `${meeting.recorder || 'ทีมงานสร้างสรรค์และการสื่อสาร (CC TEAM)'}\n`;
    text += `อุทยานวิทยาศาสตร์และเทคโนโลยี มหาวิทยาลัยเชียงใหม่ (CMU STeP)`;
    return text;
  });

  const handleAddExtraRecipient = () => {
    if (!extraTo.trim()) return;
    const email = extraTo.trim();
    if (!selectedExecs.includes(email)) {
      setSelectedExecs(prev => [...prev, email]);
      setExtraTo("");
    }
  };

  const handleAddExtraCC = () => {
    if (!extraCC.trim()) return;
    const email = extraCC.trim();
    if (!selectedCC.includes(email)) {
      setSelectedCC(prev => [...prev, email]);
      setExtraCC("");
    }
  };

  const handleRemoveExec = (email: string) => {
    setSelectedExecs(prev => prev.filter(e => e !== email));
  };

  const handleRemoveCC = (email: string) => {
    setSelectedCC(prev => prev.filter(c => c !== email));
  };

  const [copied, setCopied] = useState(false);
  const [isSending, setIsSending] = useState(false);

  const handleCopyBody = () => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        navigator.clipboard.writeText(emailBody);
      }
    } catch {}
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleSendAndOpenGmail = async () => {
    if (selectedExecs.length === 0) {
      alert("กรุณาระบุอีเมลผู้รับหลัก (To: คณะผู้บริหาร)");
      return;
    }

    setIsSending(true);

    // 1. Copy full text to clipboard
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(emailBody);
      }
    } catch {}

    // 2. Safe URL length for Gmail Compose (under 1,800 chars to avoid Gmail blank screen)
    const targetTo = encodeURIComponent(selectedExecs.join(","));
    const targetCc = encodeURIComponent(selectedCC.join(","));
    const targetSubject = encodeURIComponent(subject);

    const baseLength = `https://mail.google.com/mail/?view=cm&fs=1&tf=1&to=${targetTo}&cc=${targetCc}&su=${targetSubject}&body=`.length;
    const maxSafeBodyEncodedLength = Math.max(150, 1800 - baseLength);

    let urlBodyText = emailBody;
    if (encodeURIComponent(urlBodyText).length > maxSafeBodyEncodedLength) {
      urlBodyText = `เรียน คณะผู้บริหาร และเพื่อนร่วมทีม CC ทุกท่าน\n\nเรื่อง: รายงานสรุปบันทึกการประชุม และการติดตามข้อสั่งการประจำเดือน ${meeting.monthName}\nวันที่ประชุม: ${meeting.date}\nประธาน: ${meeting.chair || 'นายอัจชนะพงษ์ อัจชนะวราทา'}\nผู้จดบันทึก: ${meeting.recorder || 'นางสาววาสิตา กอบธัญกิจ'}\n\n(รายละเอียดและมติที่ประชุมทั้งหมดถูกคัดลอกลง Clipboard แล้ว สามารถกด Ctrl+V ใน Gmail เพื่อวางเนื้อหาฉบับเต็มได้ทันที)\n\nขอแสดงความนับถือ,\n${meeting.recorder || 'ทีมงาน CC'}\nอุทยานวิทยาศาสตร์และเทคโนโลยี มหาวิทยาลัยเชียงใหม่ (CMU STeP)`;
    }

    const targetBody = encodeURIComponent(urlBodyText);
    const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&tf=1&to=${targetTo}&cc=${targetCc}&su=${targetSubject}&body=${targetBody}`;

    window.open(gmailUrl, "_blank");

    // 3. Dispatch to /api/notify in background
    try {
      fetch('/api/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'meeting_report_email',
          meetingId: meeting.id,
          title: meeting.title,
          date: meeting.date,
          chair: meeting.chair,
          recorder: meeting.recorder,
          monthName: meeting.monthName,
          monthKey: meeting.monthKey,
          to: selectedExecs,
          cc: selectedCC,
          subject,
          body: emailBody
        })
      }).catch(console.error);
    } catch (err) {
      console.error('Notify API error:', err);
    }

    setIsSending(false);

    // 4. Confirm in parent
    onConfirm({
      toList: selectedExecs,
      ccList: selectedCC,
      subject,
      body: emailBody
    });
  };

  const handleOpenMailto = () => {
    const targetTo = encodeURIComponent(selectedExecs.join(","));
    const targetCc = encodeURIComponent(selectedCC.join(","));
    const targetSubject = encodeURIComponent(subject);
    const targetBody = encodeURIComponent(emailBody.slice(0, 1500));
    window.open(`mailto:${selectedExecs.join(",")}?cc=${selectedCC.join(",")}&subject=${targetSubject}&body=${targetBody}`, "_blank");

    onConfirm({
      toList: selectedExecs,
      ccList: selectedCC,
      subject,
      body: emailBody
    });
  };

  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 bg-[#181a1c]/90 backdrop-blur-md z-[100000] flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-200">
      <div className="bg-white w-full max-w-3xl h-[92vh] max-h-[92vh] rounded-2xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden border border-zinc-200 font-sans">
        
        {/* Sleek Gmail-style Title Bar */}
        <div className="px-4 py-2.5 border-b border-zinc-800 bg-zinc-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-orange-950 text-orange-300 border border-orange-800 flex items-center gap-1 shrink-0">
              <Mail size={12} className="text-[#f97316]" />
              <span>Meeting Report Dispatch</span>
            </span>
            <span className="text-xs font-semibold text-zinc-200 truncate">
              {meeting.title} ({meeting.monthName})
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleCopyBody}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition-colors cursor-pointer"
              title="คัดลอกเนื้อหาทั้งหมด"
            >
              {copied ? (
                <>
                  <Check size={11} className="text-emerald-400 stroke-[2.5]" />
                  <span className="text-emerald-400 font-bold">คัดลอกแล้ว</span>
                </>
              ) : (
                <>
                  <Copy size={11} className="text-zinc-400" />
                  <span>คัดลอก</span>
                </>
              )}
            </button>
            <button
              onClick={onClose}
              className="p-1 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded transition-colors cursor-pointer"
              title="ปิดหน้าต่าง"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Modal Form Body - Clean Gmail Compose Window Style */}
        <div className="flex-1 flex flex-col overflow-hidden text-xs bg-white">
          
          {/* Gmail Metadata Section (Ultra-Minimal, Clean Gmail Compose Headers) */}
          <div className="px-4 py-1 border-b border-zinc-200 bg-white shrink-0 divide-y divide-zinc-100 text-[11px]">
            
            {/* Row 1: จาก (From) */}
            <div className="flex items-center gap-2 py-1.5">
              <span className="w-16 shrink-0 text-zinc-400 font-medium text-[11px] flex items-center gap-1">
                <User size={11} className="text-emerald-600" />
                <span>จาก:</span>
              </span>
              <div className="flex-1 min-w-0 flex items-center gap-2 truncate">
                <span className="font-bold text-zinc-900">{meeting.recorder || "ทีมงาน CC"}</span>
                <span className="text-[11px] text-zinc-400 font-mono">
                  &lt;cc@step.cmu.ac.th&gt;
                </span>
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0 ml-auto">
                  ผู้จดบันทึกการประชุม
                </span>
              </div>
            </div>

            {/* Row 2: ถึง (To: ผู้รับหลัก) */}
            <div className="flex items-center gap-2 py-1.5 flex-wrap min-h-[36px]">
              <span className="w-16 shrink-0 text-zinc-400 font-medium text-[11px] flex items-center gap-1">
                <Mail size={11} className="text-[#f97316]" />
                <span>ถึง (To):</span>
              </span>
              <div className="flex-1 min-w-0 flex items-center gap-1.5 flex-wrap">
                {selectedExecs.map((email) => (
                  <span
                    key={email}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-50 text-orange-900 text-[11px] font-semibold border border-orange-200/80"
                  >
                    <span>{email}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveExec(email)}
                      className="text-orange-400 hover:text-rose-600 ml-0.5 cursor-pointer font-bold"
                      title="ลบอีเมลนี้"
                    >
                      ×
                    </button>
                  </span>
                ))}
                <div className="flex items-center gap-1 min-w-[200px] flex-1">
                  <input
                    type="email"
                    placeholder="พิมพ์อีเมลเพิ่มผู้บริหาร แล้วกด Enter..."
                    value={extraTo}
                    onChange={(e) => setExtraTo(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddExtraRecipient();
                      }
                    }}
                    className="w-full bg-transparent border-0 px-1 py-0.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddExtraRecipient}
                    className="px-2 py-0.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-md text-[10px] font-semibold border border-zinc-200 cursor-pointer shrink-0"
                  >
                    + เพิ่ม
                  </button>
                </div>
              </div>
            </div>

            {/* Row 3: สำเนา (Cc: สมาชิกทีม CC) */}
            <div className="flex items-start gap-2 py-1.5 flex-wrap min-h-[36px] max-h-[96px] overflow-y-auto">
              <span className="w-16 shrink-0 text-zinc-400 font-medium text-[11px] flex items-center gap-1 pt-0.5">
                <Users size={11} className="text-zinc-400" />
                <span>สำเนา (Cc):</span>
              </span>
              <div className="flex-1 min-w-0 flex items-center gap-1.5 flex-wrap">
                {selectedCC.map((email) => (
                  <span
                    key={email}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-zinc-100 text-zinc-800 text-[11px] font-medium border border-zinc-200"
                  >
                    <span>{email}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveCC(email)}
                      className="text-zinc-400 hover:text-rose-600 ml-0.5 cursor-pointer font-bold"
                      title="ลบอีเมลนี้"
                    >
                      ×
                    </button>
                  </span>
                ))}
                <div className="flex items-center gap-1 min-w-[200px] flex-1">
                  <input
                    type="email"
                    placeholder="พิมพ์อีเมลเพิ่มสำเนา แล้วกด Enter..."
                    value={extraCC}
                    onChange={(e) => setExtraCC(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddExtraCC();
                      }
                    }}
                    className="w-full bg-transparent border-0 px-1 py-0.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddExtraCC}
                    className="px-2 py-0.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-md text-[10px] font-semibold border border-zinc-200 cursor-pointer shrink-0"
                  >
                    + เพิ่ม
                  </button>
                </div>
              </div>
            </div>

            {/* Row 4: หัวข้อ (Subject) */}
            <div className="flex items-center gap-2 py-1.5">
              <span className="w-16 shrink-0 text-zinc-400 font-medium text-[11px] flex items-center gap-1">
                <FileText size={11} className="text-zinc-400" />
                <span>หัวข้อ:</span>
              </span>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="flex-1 bg-transparent border-0 px-1 py-0.5 text-xs font-bold text-zinc-900 focus:outline-none truncate"
              />
            </div>
          </div>

          {/* Email Body Textarea */}
          <div className="flex-1 flex flex-col p-3 overflow-hidden bg-white">
            <textarea
              value={emailBody}
              onChange={(e) => setEmailBody(e.target.value)}
              className="w-full flex-1 p-3 text-xs font-mono sm:font-sans leading-relaxed text-zinc-800 focus:outline-none resize-none bg-white rounded-xl border border-transparent focus:border-zinc-200 hover:border-zinc-100 custom-scrollbar select-text"
              placeholder="พิมพ์หรือแก้ไขเนื้อหารายงานการประชุม..."
              spellCheck={false}
            />
          </div>

        </div>

        {/* Footer actions */}
        <div className="px-4 py-2.5 border-t border-zinc-200 bg-zinc-50 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 bg-white border border-zinc-200 hover:border-zinc-300 rounded-lg hover:bg-zinc-50 transition-colors cursor-pointer"
          >
            ยกเลิก
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleOpenMailto}
              className="px-3.5 py-1.5 rounded-lg border border-zinc-300 hover:bg-zinc-100 text-zinc-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer bg-white"
              title="เปิดด้วย Outlook, Apple Mail หรือโปรแกรมอีเมลในเครื่อง"
            >
              <Mail size={13} className="text-zinc-500" />
              <span>เปิด Mail Client</span>
            </button>

            <button
              type="button"
              onClick={handleSendAndOpenGmail}
              disabled={isSending}
              className="flex items-center gap-2 px-5 py-2 rounded-lg bg-[#f97316] hover:bg-[#ea580c] active:scale-95 text-white text-xs font-bold shadow-sm transition-all cursor-pointer disabled:opacity-50"
            >
              <Send size={14} />
              <span>🚀 ส่งและเปิดส่งใน Gmail (@step.cmu.ac.th)</span>
            </button>
          </div>
        </div>

      </div>
    </div>,
    document.body
  );
}

// =============================================================================
// SUB-COMPONENT: Minimalist Collapsible Agenda Assignee Selector
// =============================================================================
function AgendaAssigneeSelector({
  assignees,
  selectedAssignees = [],
  onToggle,
}: {
  assignees: any[];
  selectedAssignees: string[];
  onToggle: (name: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="space-y-1.5 pt-0.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-bold text-slate-700 dark:text-zinc-300 flex items-center gap-1.5">
          <Users size={12} className="text-slate-400" />
          <span>ผู้รับผิดชอบหลัก:</span>
        </span>
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 flex items-center gap-1 cursor-pointer transition-colors"
        >
          <UserPlus size={11} className="text-slate-400" />
          <span>{isOpen ? "ซ่อนตัวเลือก" : "+ กำหนดผู้รับผิดชอบ"}</span>
          {selectedAssignees.length > 0 && (
            <span className="text-slate-400 font-normal">({selectedAssignees.length} คน)</span>
          )}
        </button>
      </div>

      {/* Selected Members Mini Chips */}
      <div className="flex items-center gap-1.5 flex-wrap min-h-[26px]">
        {selectedAssignees.length === 0 ? (
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="text-[10.5px] text-slate-400 hover:text-slate-600 dark:text-zinc-500 dark:hover:text-zinc-300 italic cursor-pointer flex items-center gap-1 py-0.5"
          >
            + ยังไม่ได้เลือกผู้รับผิดชอบ (คลิกเพื่อเลือก)
          </button>
        ) : (
          selectedAssignees.map((name) => (
            <span
              key={name}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-800 dark:text-zinc-200 text-[10.5px] font-medium border border-slate-200 dark:border-zinc-700 shadow-2xs"
            >
              <span>{name}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggle(name);
                }}
                className="text-slate-400 hover:text-rose-600 rounded-sm p-0.2 cursor-pointer transition-colors ml-0.5"
                title="ลบออก"
              >
                <X size={10} />
              </button>
            </span>
          ))
        )}
      </div>

      {/* Collapsible Picker Grid */}
      {isOpen && (
        <div className="p-2.5 bg-slate-50 dark:bg-zinc-900/90 rounded-xl border border-slate-200 dark:border-zinc-700 space-y-2 animate-in fade-in duration-150">
          <div className="flex items-center justify-between text-[10.5px] text-slate-500 dark:text-zinc-400 pb-1 border-b border-slate-200/60 dark:border-zinc-800">
            <span>คลิกเพื่อเลือกหรือยกเลิกผู้รับผิดชอบ:</span>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-slate-900 dark:text-zinc-100 font-bold hover:underline cursor-pointer"
            >
              เสร็จสิ้น
            </button>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-1">
            {assignees.map((mem) => {
              const isSelected = selectedAssignees.includes(mem.name);
              return (
                <button
                  key={mem.id || mem.name}
                  type="button"
                  onClick={() => onToggle(mem.name)}
                  className={`py-1 px-1.5 rounded-lg text-[10.5px] font-medium transition-all cursor-pointer flex items-center justify-center gap-1 text-center truncate border ${
                    isSelected
                      ? "bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-slate-900 dark:border-zinc-100 shadow-2xs font-bold"
                      : "bg-white dark:bg-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-zinc-700"
                  }`}
                  title={mem.name}
                >
                  <span className={`text-[10px] shrink-0 ${isSelected ? "text-emerald-400 dark:text-emerald-600 font-bold" : "text-slate-400"}`}>
                    {isSelected ? "✓" : "+"}
                  </span>
                  <span className="truncate">{mem.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// =============================================================================
// MODAL: Create / Edit Meeting Task Form
// =============================================================================
function CreateEditMeetingModal({
  monthKey,
  monthName,
  assignees,
  initialMeeting,
  onSave,
  onClose,
}: {
  monthKey: string;
  monthName: string;
  assignees: any[];
  initialMeeting: MeetingTask | null;
  onSave: (meeting: MeetingTask) => void;
  onClose: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const [title, setTitle] = useState(initialMeeting?.title || `การประชุม CC ประจำสัปดาห์ (${monthName})`);
  const [date, setDate] = useState(initialMeeting?.date || `${monthKey}-07`);
  const [recorder, setRecorder] = useState(initialMeeting?.recorder || "วา WK");
  const [chair, setChair] = useState(initialMeeting?.chair || "นายอัจชนะพงษ์ อัจชนะวราทา (จ๊อบ AA)");
  const [meetingType, setMeetingType] = useState<"internal" | "executive">(initialMeeting?.meetingType || "internal");
  const [isoLinked, setIsoLinked] = useState<boolean>(initialMeeting?.isoLinked ?? (initialMeeting?.meetingType === "executive"));
  
  const handleSelectMeetingType = (type: "internal" | "executive") => {
    setMeetingType(type);
    if (type === "executive") {
      setIsoLinked(true);
      if (!initialMeeting) {
        setTitle(`การประชุมร่วมกับผู้บริหารและทบทวนระบบงาน (${monthName})`);
        setChair("ผศ.ดร.สุริยะ ทองมุณี (รองผู้อำนวยการ)");
      }
    } else {
      if (!initialMeeting) {
        setTitle(`การประชุม CC ประจำสัปดาห์ (${monthName})`);
        setChair("นายอัจชนะพงษ์ อัจชนะวราทา (จ๊อบ AA)");
      }
    }
  };

  // Agendas
  const [agendas, setAgendas] = useState<MeetingAgendaItem[]>(() => {
    if (initialMeeting?.agendas && initialMeeting.agendas.length > 0) {
      return initialMeeting.agendas;
    }
    return [
      {
        id: `ag-${Date.now()}-1`,
        title: "สรุปวาระแจ้งเพื่อทราบประจำสัปดาห์",
        category: "info",
        completed: false,
        notes: ""
      },
      {
        id: `ag-${Date.now()}-2`,
        title: "ติดตามความคืบหน้างานต่อเนื่องและข้อสั่งการ",
        category: "continuous",
        completed: false,
        notes: ""
      }
    ];
  });

  const [observations, setObservations] = useState(initialMeeting?.observations || "");
  const [risks, setRisks] = useState(initialMeeting?.risks || "");
  const [solutions, setSolutions] = useState(initialMeeting?.solutions || "");
  const [isAiAnalyzing, setIsAiAnalyzing] = useState(false);
  const [aiSuccessMessage, setAiSuccessMessage] = useState<string | null>(null);

  const handleAiAnalyze = async () => {
    setIsAiAnalyzing(true);
    setAiSuccessMessage(null);
    try {
      const res = await fetch("/api/ai-meeting-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          date,
          meetingType,
          chair,
          recorder,
          agendas
        })
      });
      if (!res.ok) throw new Error("Failed to analyze");
      const data = await res.json();
      if (data.observations) setObservations(data.observations);
      if (data.risks) setRisks(data.risks);
      if (data.solutions) setSolutions(data.solutions);
      setAiSuccessMessage("วิเคราะห์เบื้องต้นด้วย AI เรียบร้อยแล้ว (ท่านสามารถปรับแก้ข้อความทั้ง 3 ส่วนได้ตามต้องการ)");
      setTimeout(() => setAiSuccessMessage(null), 6000);
    } catch (err) {
      console.error("AI Analysis error:", err);
      alert("เกิดข้อผิดพลาดในการวิเคราะห์ด้วย AI กรุณาลองใหม่อีกครั้ง");
    } finally {
      setIsAiAnalyzing(false);
    }
  };

  const handleAddAgenda = (cat: MeetingAgendaCategory) => {
    setAgendas(prev => [
      ...prev,
      {
        id: `ag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title:
          cat === "info"
            ? "วาระแจ้งเพื่อทราบใหม่"
            : cat === "continuous"
            ? "วาระงานต่อเนื่องใหม่"
            : "วาระอื่นๆ ใหม่",
        category: cat,
        completed: false,
        notes: ""
      }
    ]);
  };

  const handleUpdateAgendaCategory = (id: string, newCat: MeetingAgendaCategory) => {
    setAgendas(prev => prev.map(a => a.id === id ? { ...a, category: newCat } : a));
  };

  const handleRemoveAgenda = (id: string) => {
    setAgendas(prev => prev.filter(a => a.id !== id));
  };

  const handleUpdateAgendaTitle = (id: string, newTitle: string) => {
    setAgendas(prev => prev.map(a => a.id === id ? { ...a, title: newTitle } : a));
  };

  const handleUpdateAgendaNotes = (id: string, newNotes: string) => {
    setAgendas(prev => prev.map(a => a.id === id ? { ...a, notes: newNotes } : a));
  };

  const handleToggleAgendaAssignee = (agendaId: string, memberName: string) => {
    setAgendas(prev => prev.map(a => {
      if (a.id !== agendaId) return a;
      const currentList = a.assignees || [];
      const exists = currentList.includes(memberName);
      const nextList = exists 
        ? currentList.filter(name => name !== memberName)
        : [...currentList, memberName];
      return { ...a, assignees: nextList };
    }));
  };

  const handleSave = () => {
    if (!title.trim()) {
      alert("กรุณากรอกหัวข้อการประชุม");
      return;
    }

    const orderedAgendas = sortAgendasByCanonicalOrder(agendas);

    const meetingToSave: MeetingTask = sanitizeMeetingTypography({
      id: initialMeeting?.id || `mtg-${monthKey}-${Date.now()}`,
      meetingType,
      monthKey,
      monthName,
      date,
      title: title.trim(),
      recorder,
      chair,
      status: initialMeeting?.status || "draft",
      agendas: orderedAgendas,
      observations: observations.trim(),
      risks: risks.trim(),
      solutions: solutions.trim(),
      emailSentAt: initialMeeting?.emailSentAt,
      emailRecipientCount: initialMeeting?.emailRecipientCount,
      isoLinked: meetingType === "executive" ? true : isoLinked,
    });

    onSave(meetingToSave);
  };

  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[100000] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-[#fcfcfd] rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl border border-slate-200/90 overflow-hidden font-sans">
        
        {/* Minimalist Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 bg-white shrink-0 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 shadow-2xs">
              <Calendar size={16} strokeWidth={2} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900 tracking-tight">
                  {initialMeeting ? "แก้ไขบันทึกการประชุม" : "สร้างวาระการประชุมประจำเดือน"}
                </h3>
              </div>
              <p className="text-[11.5px] text-slate-500 font-normal mt-0.5">
                รอบประจำเดือน: <span className="font-semibold text-slate-800">{monthName}</span> • ระบบจัดการวาระและมติ CC
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-800 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X size={16} strokeWidth={2} />
          </button>
        </div>

        {/* Form Body with Minimal Clean Layout */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs text-slate-700">
          
          {/* Section 1: ข้อมูลพื้นฐานการประชุม (General Meeting Info) */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="w-6 h-6 rounded-full bg-slate-900 text-white flex items-center justify-center text-xs font-bold">
                  1
                </span>
                <h4 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
                  ข้อมูลการประชุม
                </h4>
              </div>
              <span className="text-[11px] font-medium text-slate-400">General Information</span>
            </div>

            {/* Meeting Type Toggle */}
            <div className="space-y-1.5 bg-slate-50/80 p-3 rounded-xl border border-slate-200/80">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700">ประเภทการประชุม (Meeting Type) *</label>
                {meetingType === "executive" && (
                  <span className="text-[10.5px] font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200 flex items-center gap-1">
                    <Sparkles size={11} className="text-slate-500" />
                    เชื่อมโยงกับข้อกำหนด ISO 9001 (ข้อ 9.3) อัตโนมัติ
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectMeetingType("internal")}
                  className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer border ${
                    meetingType === "internal"
                      ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <Users size={14} className={meetingType === "internal" ? "text-white" : "text-slate-500"} />
                  <span>1. ประชุมภายในทีม CC</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectMeetingType("executive")}
                  className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer border ${
                    meetingType === "executive"
                      ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <Award size={14} className={meetingType === "executive" ? "text-white" : "text-slate-500"} />
                  <span>2. ประชุมร่วมกับผู้บริหาร STeP</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="sm:col-span-2 space-y-1.5">
                <label className="text-xs font-bold text-slate-700">ชื่อการประชุม *</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="เช่น การประชุม CC ประจำสัปดาห์ ครั้งที่ 1"
                  className="w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl font-bold text-slate-900 text-xs focus:bg-white focus:outline-none focus:border-slate-800 focus:ring-1 focus:ring-slate-800/10 transition-all"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">วันที่ประชุม *</label>
                <ModernDatePicker
                  value={date}
                  onChange={(val) => setDate(val)}
                  placeholder="เลือกวันที่ประชุม..."
                  required={true}
                  className="w-full h-[42px] px-3.5 bg-slate-50/70 hover:bg-white border border-slate-200 rounded-full font-semibold text-slate-900 text-xs shadow-2xs focus:border-slate-800 transition-all"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1 items-start">
              <div className="space-y-1.5 flex flex-col justify-between">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5 h-5">
                  <UserCheck size={13} className="text-slate-400 shrink-0" />
                  <span>ผู้จดบันทึกการประชุม (Recorder) *</span>
                </label>
                <ModernSelect
                  value={recorder}
                  onChange={(val) => setRecorder(val)}
                  options={assignees.map((a) => ({
                    value: a.name,
                    label: a.name,
                    desc: a.fullName && a.fullName !== a.name ? a.fullName : `ทีมงาน CC System • ${a.name}`
                  }))}
                  placeholder="เลือกผู้จดบันทึกการประชุม..."
                  searchPlaceholder="ค้นหาชื่อผู้จดบันทึก..."
                  searchable={true}
                  className="rounded-full bg-slate-50/70 hover:bg-white border-slate-200 py-2 px-3.5 text-xs font-bold shadow-2xs h-[42px]"
                />
              </div>

              <div className="space-y-1.5 flex flex-col justify-between">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5 h-5">
                  <Users size={13} className="text-slate-400 shrink-0" />
                  <span>ประธานที่ประชุม (Chair)</span>
                </label>
                <input
                  type="text"
                  value={chair}
                  onChange={(e) => setChair(e.target.value)}
                  placeholder="ระบุประธานที่ประชุม..."
                  className="w-full h-[42px] px-3.5 bg-slate-50/70 border border-slate-200 rounded-xl font-semibold text-slate-900 text-xs focus:bg-white focus:outline-none focus:border-slate-800 focus:ring-1 focus:ring-slate-800/10 transition-all"
                />
              </div>
            </div>
          </div>

          {/* Section 2: วาระการประชุม & มติ (Agendas - 3 หมวดชัดเจน) */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200/90 shadow-2xs space-y-6">
            <div className="border-b border-slate-200 pb-4">
              <div className="flex items-center gap-3">
                <span className="w-6 h-6 rounded-full bg-slate-900 text-white flex items-center justify-center text-xs font-bold shrink-0">
                  2
                </span>
                <div className="flex-1">
                  <div className="flex items-center gap-3 flex-wrap">
                    <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                      ระเบียบวาระการประชุม (Agendas)
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-bold border border-slate-200/80">
                      รวม {agendas.length} วาระ
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-normal mt-1">
                    จัดเรียงแยกตาม 3 หมวดหมู่มาตรฐานจากบนลงล่างเสมอ: <strong className="text-slate-800">1. วาระแจ้งเพื่อทราบ</strong> • <strong className="text-slate-800">2. วาระต่อเนื่อง</strong> • <strong className="text-slate-800">3. วาระอื่นๆ</strong>
                  </p>
                </div>
              </div>
            </div>

            {AGENDA_SECTION_CONFIGS.map((secCfg, secIdx) => {
              const secAgendas = agendas.filter((a) => normalizeAgendaCategory(a.category) === secCfg.key);
              return (
                <div
                  key={secCfg.key}
                  className={`space-y-3 ${secIdx > 0 ? "pt-5 border-t border-slate-200" : ""}`}
                >
                  <div className="flex items-center justify-between px-4 py-2.5 rounded-lg bg-slate-100 border border-slate-200">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="w-1 h-4 rounded-full bg-slate-900 shrink-0" />
                      <h4 className="text-sm font-extrabold text-slate-900 tracking-tight">
                        {secCfg.title}
                      </h4>
                      <span className="px-2 py-0.5 rounded-md bg-white text-slate-700 text-[11px] font-semibold border border-slate-200">
                        {secAgendas.length} วาระ
                      </span>
                      {secCfg.key === "continuous" && (
                        <span className="text-[11px] text-slate-500 font-medium">
                          (ยกยอดอัตโนมัติหากยังไม่แล้วเสร็จ)
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddAgenda(secCfg.key)}
                      className="flex items-center gap-1 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 active:scale-95 text-white rounded-lg text-xs font-bold transition-all cursor-pointer shrink-0"
                    >
                      <Plus size={13} strokeWidth={2.5} />
                      <span>เพิ่มวาระ</span>
                    </button>
                  </div>

                  {secAgendas.length === 0 ? (
                    <div className="p-3.5 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 text-center text-slate-400 text-xs">
                      ยัง{secCfg.emptyText} — คลิกปุ่ม <strong>+ เพิ่มวาระ</strong> ด้านบน
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {secAgendas.map((ag, itemIdx) => {
                        const subNum = `${secCfg.sectionNum}.${itemIdx + 1}`;
                        return (
                          <div
                            key={ag.id}
                            className="p-4 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-all space-y-3"
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono font-bold text-[11px]">
                                  {subNum}
                                </span>
                                {/* Quick Category Switcher */}
                                <div className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 border border-slate-200">
                                  {AGENDA_SECTION_CONFIGS.map((opt) => {
                                    const active = normalizeAgendaCategory(ag.category) === opt.key;
                                    return (
                                      <button
                                        key={opt.key}
                                        type="button"
                                        onClick={() => handleUpdateAgendaCategory(ag.id, opt.key)}
                                        className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold transition-all cursor-pointer ${
                                          active
                                            ? "bg-white text-slate-900 shadow-2xs"
                                            : "text-slate-500 hover:text-slate-800"
                                        }`}
                                      >
                                        {opt.shortLabel}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveAgenda(ag.id)}
                                className="text-slate-400 hover:text-rose-600 text-[11px] font-medium px-2 py-0.5 rounded-md hover:bg-rose-50 transition-colors cursor-pointer"
                              >
                                ลบวาระนี้
                              </button>
                            </div>

                            <div className="space-y-2.5">
                              <div>
                                <label className="text-[10.5px] font-bold text-slate-700 block mb-1">
                                  หัวข้อวาระ ({subNum})
                                </label>
                                <input
                                  type="text"
                                  value={ag.title}
                                  onChange={(e) => handleUpdateAgendaTitle(ag.id, e.target.value)}
                                  placeholder={`ระบุหัวข้อ${secCfg.shortLabel}...`}
                                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl font-bold text-slate-900 text-xs focus:outline-none focus:border-slate-800 focus:ring-1 focus:ring-slate-800/10"
                                />
                              </div>

                              <AgendaAssigneeSelector
                                assignees={assignees}
                                selectedAssignees={ag.assignees || []}
                                onToggle={(name) => handleToggleAgendaAssignee(ag.id, name)}
                              />

                              <div>
                                <label className="text-[10.5px] font-bold text-slate-700 block mb-1">
                                  รายละเอียด / มติที่ประชุม / ข้อสั่งการ
                                </label>
                                <textarea
                                  rows={2}
                                  value={ag.notes || ""}
                                  onChange={(e) => handleUpdateAgendaNotes(ag.id, e.target.value)}
                                  placeholder="ระบุรายละเอียด สรุปมติ หรือข้อสั่งการ..."
                                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-slate-700 text-xs focus:outline-none focus:border-slate-800 focus:ring-1 focus:ring-slate-800/10 resize-y leading-relaxed font-normal"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Section 3: การวิเคราะห์ ข้อสังเกต ความเสี่ยง & แนวทางแก้ไข */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 flex-wrap gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-6 h-6 rounded-full bg-slate-900 text-white flex items-center justify-center text-xs font-bold">
                  3
                </span>
                <h4 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
                  การวิเคราะห์ ข้อสังเกต ความเสี่ยง &amp; แนวทางแก้ไข
                </h4>
              </div>

              {/* AI Preliminary Analysis Button */}
              <button
                type="button"
                onClick={handleAiAnalyze}
                disabled={isAiAnalyzing}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-xs cursor-pointer active:scale-95"
                title="คลิกเพื่อให้ AI วิเคราะห์สรุปข้อสังเกต ความเสี่ยง และแนวทางแก้ไขเบื้องต้นจากข้อมูลการประชุม"
              >
                {isAiAnalyzing ? (
                  <>
                    <Loader2 size={13} className="animate-spin text-slate-300" />
                    <span>กำลังวิเคราะห์ด้วย AI...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={13} className="text-amber-400" />
                    <span>วิเคราะห์เบื้องต้น (AI)</span>
                  </>
                )}
              </button>
            </div>

            {/* AI Feedback Banner */}
            {aiSuccessMessage && (
              <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-xs font-medium rounded-xl border border-emerald-200 dark:border-emerald-800 flex items-center justify-between animate-in fade-in duration-150">
                <span className="flex items-center gap-1.5">
                  <Check size={14} className="text-emerald-600" />
                  {aiSuccessMessage}
                </span>
                <button type="button" onClick={() => setAiSuccessMessage(null)} className="text-emerald-600 hover:text-emerald-900 cursor-pointer">
                  <X size={12} />
                </button>
              </div>
            )}

            <div className="space-y-3.5">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Sparkles size={12} className="text-slate-400" />
                  <span>ข้อสังเกตสำคัญในที่ประชุม (Observations)</span>
                </label>
                <textarea
                  rows={2}
                  value={observations}
                  onChange={(e) => setObservations(e.target.value)}
                  placeholder="ข้อสังเกต เช่น ภาระงานเริ่มล้นช่วงต้นไตรมาส, กำลังคนในแต่ละยูนิต..."
                  className="w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl text-xs text-slate-800 focus:bg-white focus:outline-none focus:border-slate-800 focus:ring-1 focus:ring-slate-800/10 transition-all resize-y font-normal"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <ShieldAlert size={12} className="text-slate-400" />
                  <span>ความเสี่ยงที่ต้องระวัง (Risks)</span>
                </label>
                <textarea
                  rows={2}
                  value={risks}
                  onChange={(e) => setRisks(e.target.value)}
                  placeholder="ความเสี่ยงที่อาจทำให้งานล่าช้า เช่น ส่งไฟล์ต้นฉบับไม่ทันกำหนด หรืออุปกรณ์ขัดข้อง..."
                  className="w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl text-xs text-slate-800 focus:bg-white focus:outline-none focus:border-slate-800 focus:ring-1 focus:ring-slate-800/10 transition-all resize-y font-normal"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <TrendingUp size={12} className="text-slate-400" />
                  <span>แนวทางการพัฒนา / แนวทางแก้ไข (Solutions)</span>
                </label>
                <textarea
                  rows={2}
                  value={solutions}
                  onChange={(e) => setSolutions(e.target.value)}
                  placeholder="แนวทางแก้ไข เช่น มอบหมายผู้ช่วยเข้าประกบ, ปรับแผนการทำงาน หรือจัดคิวสตูดิโอ..."
                  className="w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl text-xs text-slate-800 focus:bg-white focus:outline-none focus:border-slate-800 focus:ring-1 focus:ring-slate-800/10 transition-all resize-y font-normal"
                />
              </div>
            </div>
          </div>

        </div>

        {/* Minimal Tactile Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-white/95 shrink-0 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-full border border-slate-300 text-slate-700 hover:bg-slate-100 hover:text-slate-900 text-xs font-bold transition-all cursor-pointer shadow-2xs active:scale-95"
          >
            ยกเลิก
          </button>
          
          <button
            type="button"
            onClick={handleSave}
            className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-slate-900 hover:bg-slate-800 active:scale-95 text-white text-xs font-bold tracking-wide shadow-md hover:shadow-lg transition-all cursor-pointer"
          >
            <Check size={15} strokeWidth={2.5} />
            <span>บันทึกการประชุม</span>
          </button>
        </div>

      </div>
    </div>,
    document.body
  );
}

// =============================================================================
// SUB-COMPONENT: Tab 2 - Meeting Analytics & Action Plan View
// Filters: Quarterly (Q1-Q4), Monthly, Yearly
// =============================================================================
function MeetingAnalyticsView({
  meetings,
  months,
}: {
  meetings: MeetingTask[];
  months: { key: string; name: string }[];
}) {
  const [filterMode, setFilterMode] = useState<"quarter" | "month" | "year">("quarter");
  const [selectedQuarter, setSelectedQuarter] = useState<string>("Q1");
  const [selectedMonth, setSelectedMonth] = useState<string>("2026-10");
  const [selectedYear, setSelectedYear] = useState<string>("2026-2027");

  // Filter meetings based on selected period
  const filteredMeetings = useMemo(() => {
    if (filterMode === "year") {
      return meetings; // Current 1-year scope (Oct 2026 - Sep 2027)
    }

    if (filterMode === "month") {
      return meetings.filter(m => m.monthKey === selectedMonth);
    }

    if (filterMode === "quarter") {
      // Q1: Oct, Nov, Dec (2026-10, 2026-11, 2026-12)
      // Q2: Jan, Feb, Mar (2027-01, 2027-02, 2027-03)
      // Q3: Apr, May, Jun (2027-04, 2027-05, 2027-06)
      // Q4: Jul, Aug, Sep (2027-07, 2027-08, 2027-09)
      const qMap: Record<string, string[]> = {
        Q1: ["2026-10", "2026-11", "2026-12"],
        Q2: ["2027-01", "2027-02", "2027-03"],
        Q3: ["2027-04", "2027-05", "2027-06"],
        Q4: ["2027-07", "2027-08", "2027-09"],
      };
      const allowed = qMap[selectedQuarter] || [];
      return meetings.filter(m => allowed.includes(m.monthKey));
    }

    return meetings;
  }, [meetings, filterMode, selectedQuarter, selectedMonth, selectedYear]);

  // Aggregate stats
  const stats = useMemo(() => {
    let totalAgendas = 0;
    let completedAgendas = 0;
    let continuousAgendas = 0;
    let continuousCompleted = 0;
    const observationList: string[] = [];
    const riskList: string[] = [];
    const solutionList: string[] = [];

    filteredMeetings.forEach(m => {
      if (m.observations) observationList.push(`[${m.monthName}] ${m.observations}`);
      if (m.risks) riskList.push(`[${m.monthName}] ${m.risks}`);
      if (m.solutions) solutionList.push(`[${m.monthName}] ${m.solutions}`);

      m.agendas.forEach(ag => {
        totalAgendas++;
        if (ag.completed) completedAgendas++;
        if (ag.category === "continuous") {
          continuousAgendas++;
          if (ag.completed) continuousCompleted++;
        }
      });
    });

    const completionRate = totalAgendas > 0 ? ((completedAgendas / totalAgendas) * 100).toFixed(1) : "100";

    return {
      meetingsCount: filteredMeetings.length,
      totalAgendas,
      completedAgendas,
      continuousAgendas,
      continuousCompleted,
      completionRate,
      observationList,
      riskList,
      solutionList,
    };
  }, [filteredMeetings]);

  return (
    <div className="space-y-6 animate-premium-fade">
      {/* Filter Toolbar: Quarter, Month, Year */}
      <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full md:w-auto">
          <div className="flex items-center gap-1.5 shrink-0">
            <Filter size={15} className="text-orange-600 shrink-0" />
            <span className="text-xs font-bold text-slate-800">ตัวกรองการวิเคราะห์:</span>
          </div>
          
          <div className="grid grid-cols-3 sm:flex items-center gap-1 bg-slate-100/90 p-1 sm:p-1.5 rounded-2xl border border-slate-200/80 shadow-2xs w-full sm:w-auto">
            <button
              onClick={() => setFilterMode("quarter")}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer text-center whitespace-nowrap ${
                filterMode === "quarter" ? "bg-[#E03131] text-white shadow-xs font-bold" : "text-slate-600 hover:text-slate-900 hover:bg-white/80"
              }`}
            >
              <span className="sm:hidden">ไตรมาส</span>
              <span className="hidden sm:inline">รายไตรมาส (Quarter)</span>
            </button>
            <button
              onClick={() => setFilterMode("month")}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer text-center whitespace-nowrap ${
                filterMode === "month" ? "bg-[#E03131] text-white shadow-xs font-bold" : "text-slate-600 hover:text-slate-900 hover:bg-white/80"
              }`}
            >
              <span className="sm:hidden">รายเดือน</span>
              <span className="hidden sm:inline">รายเดือน (Monthly)</span>
            </button>
            <button
              onClick={() => setFilterMode("year")}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer text-center whitespace-nowrap ${
                filterMode === "year" ? "bg-[#E03131] text-white shadow-xs font-bold" : "text-slate-600 hover:text-slate-900 hover:bg-white/80"
              }`}
            >
              <span className="sm:hidden">รายปี</span>
              <span className="hidden sm:inline">รายปี (Yearly)</span>
            </button>
          </div>
        </div>

        {/* Dynamic Period Selectors */}
        <div className="flex items-center gap-2 w-full md:w-auto">
          {filterMode === "quarter" && (
            <div className="grid grid-cols-2 sm:flex items-center gap-1.5 w-full sm:w-auto">
              {["Q1", "Q2", "Q3", "Q4"].map((q) => (
                <button
                  key={q}
                  onClick={() => setSelectedQuarter(q)}
                  className={`px-3 py-1.5 rounded-xl sm:rounded-full text-xs font-bold transition-all cursor-pointer text-center whitespace-nowrap ${
                    selectedQuarter === q
                      ? "bg-orange-600 text-white shadow-2xs"
                      : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                  }`}
                >
                  <span>{q}</span>{" "}
                  <span className="text-[10.5px] opacity-80 font-normal">
                    {q === "Q1" ? "(ต.ค.-ธ.ค.)" : q === "Q2" ? "(ม.ค.-มี.ค.)" : q === "Q3" ? "(เม.ย.-มิ.ย.)" : "(ก.ค.-ก.ย.)"}
                  </span>
                </button>
              ))}
            </div>
          )}

          {filterMode === "month" && (
            <div className="w-56">
              <ModernSelect
                value={selectedMonth}
                onChange={(val) => setSelectedMonth(val)}
                options={months.map(m => ({
                  value: m.key,
                  label: m.name,
                  desc: `เดือนในรอบปีงบประมาณ 2027 (${m.key})`
                }))}
                placeholder="เลือกเดือน..."
                searchPlaceholder="ค้นหาเดือน..."
                searchable={true}
                className="rounded-full bg-white border-slate-200 py-1.5 px-3 text-xs font-bold text-slate-800 shadow-2xs"
              />
            </div>
          )}

          {filterMode === "year" && (
            <span className="text-xs font-bold text-slate-700 px-3 py-1.5 bg-slate-100 rounded-full border border-slate-200">
              ปีงบประมาณ 2027 (ตุลาคม 2026 - กันยายน 2027)
            </span>
          )}
        </div>
      </div>

      {/* Analytics KPI Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">การประชุมในช่วงที่เลือก</p>
          <h4 className="text-2xl font-black text-slate-900 mt-1">{stats.meetingsCount} ครั้ง</h4>
          <span className="text-[10.5px] text-blue-600 font-medium">บันทึกวาระครบถ้วน</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">อัตราสำเร็จของมติ/ข้อสั่งการ</p>
          <h4 className="text-2xl font-black text-emerald-600 mt-1">{stats.completionRate}%</h4>
          <span className="text-[10.5px] text-slate-500">{stats.completedAgendas} จาก {stats.totalAgendas} ข้อสั่งการ</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">วาระต่อเนื่องที่ยังค้าง</p>
          <h4 className="text-2xl font-black text-amber-600 mt-1">
            {stats.continuousAgendas - stats.continuousCompleted} วาระ
          </h4>
          <span className="text-[10.5px] text-amber-700 font-medium">ยกยอดไปเดือนถัดไปอัตโนมัติ</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">ประเด็นความเสี่ยงที่พบ</p>
          <h4 className="text-2xl font-black text-rose-600 mt-1">{stats.riskList.length} ข้อ</h4>
          <span className="text-[10.5px] text-rose-600 font-medium">มีแนวทางแก้ไขรองรับแล้ว</span>
        </div>
      </div>

      {/* 3 Columns: Observations (ข้อสังเกต) | Risks (ความเสี่ยง) | Solutions (แนวทางแก้ไข) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
        
        {/* 1. Observations (ข้อสังเกตในที่ประชุม) */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
            <Sparkles size={16} className="text-amber-500" />
            <h4 className="text-sm font-bold text-slate-900">ข้อสังเกตสำคัญ (Observations)</h4>
          </div>
          {stats.observationList.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">ไม่มีข้อสังเกตที่บันทึกไว้ในรอบนี้</p>
          ) : (
            <div className="space-y-2">
              {stats.observationList.map((obs, i) => (
                <div key={i} className="p-3 bg-amber-50/60 border border-amber-200/80 rounded-xl text-xs text-amber-900 leading-relaxed">
                  {obs}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 2. Risks (ความเสี่ยงและอุปสรรค) */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
            <ShieldAlert size={16} className="text-rose-500" />
            <h4 className="text-sm font-bold text-slate-900">ความเสี่ยงที่ต้องระวัง (Risks)</h4>
          </div>
          {stats.riskList.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">ไม่พบความเสี่ยงวิกฤตในรอบนี้</p>
          ) : (
            <div className="space-y-2">
              {stats.riskList.map((risk, i) => (
                <div key={i} className="p-3 bg-rose-50/60 border border-rose-200/80 rounded-xl text-xs text-rose-900 leading-relaxed">
                  {risk}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 3. Solutions (แนวทางการพัฒนา & แก้ไข) */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
            <TrendingUp size={16} className="text-emerald-500" />
            <h4 className="text-sm font-bold text-slate-900">แนวทางพัฒนา / แก้ไข (Solutions)</h4>
          </div>
          {stats.solutionList.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">ไม่มีแนวทางแก้ไขที่บันทึกไว้ในรอบนี้</p>
          ) : (
            <div className="space-y-2">
              {stats.solutionList.map((sol, i) => (
                <div key={i} className="p-3 bg-emerald-50/60 border border-emerald-200/80 rounded-xl text-xs text-emerald-900 leading-relaxed">
                  {sol}
                </div>
              ))}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

// =============================================================================
// SUB-COMPONENT: Tab 3 - Accountability & Performance Analytics View
// การติดตามความรับผิดชอบงาน & Performance รายบุคคล/ทีม (Accountability & Performance)
// =============================================================================
function MeetingPerformanceView({
  meetings,
  months,
  assignees,
}: {
  meetings: MeetingTask[];
  months: { key: string; name: string }[];
  assignees: any[];
}) {
  const [filterMode, setFilterMode] = useState<"quarter" | "month" | "year">("quarter");
  const [selectedQuarter, setSelectedQuarter] = useState<string>("Q1");
  const [selectedMonth, setSelectedMonth] = useState<string>("2026-10");
  const [selectedYear, setSelectedYear] = useState<string>("2026-2027");
  const [activeSegment, setActiveSegment] = useState<"all" | "high" | "delayed">("all");
  const [selectedMemberName, setSelectedMemberName] = useState<string | null>(null);

  // Filter meetings by selected period
  const filteredMeetings = useMemo(() => {
    if (filterMode === "year") return meetings;
    if (filterMode === "month") return meetings.filter(m => m.monthKey === selectedMonth);
    if (filterMode === "quarter") {
      const qMap: Record<string, string[]> = {
        Q1: ["2026-10", "2026-11", "2026-12"],
        Q2: ["2027-01", "2027-02", "2027-03"],
        Q3: ["2027-04", "2027-05", "2027-06"],
        Q4: ["2027-07", "2027-08", "2027-09"],
      };
      const allowed = qMap[selectedQuarter] || [];
      return meetings.filter(m => allowed.includes(m.monthKey));
    }
    return meetings;
  }, [meetings, filterMode, selectedQuarter, selectedMonth, selectedYear]);

  // Normalize member name for matching
  const getCleanName = (raw: string) => {
    return (raw || "").trim();
  };

  // Compile member performance statistics
  const memberPerformanceData = useMemo(() => {
    // Collect all candidate member names from assignees list or agendas
    const memberMap: Record<
      string,
      {
        name: string;
        fullName?: string;
        totalAssigned: number;
        completedCount: number;
        pendingCount: number;
        delayedBottleneckCount: number; // งานค้างนาน/ยกยอดข้ามเดือน
        agendas: {
          id: string;
          meetingId: string;
          meetingTitle: string;
          meetingDate: string;
          agendaTitle: string;
          completed: boolean;
          notes?: string;
          isCarried: boolean;
          isDelayed?: boolean;
          originMeetingDate?: string;
          originMeetingTitle?: string;
          daysOpen: number;
        }[];
      }
    > = {};

    // Initialize with known assignees
    assignees.forEach(a => {
      const name = getCleanName(a.name || a.fullName);
      if (name && !memberMap[name]) {
        memberMap[name] = {
          name,
          fullName: a.fullName,
          totalAssigned: 0,
          completedCount: 0,
          pendingCount: 0,
          delayedBottleneckCount: 0,
          agendas: [],
        };
      }
    });

    // Traverse filtered meetings and agendas
    filteredMeetings.forEach(mtg => {
      const mtgDateObj = mtg.date ? new Date(mtg.date) : new Date();

      mtg.agendas.forEach(ag => {
        const assignedList = ag.assignees && ag.assignees.length > 0 ? ag.assignees : [];
        
        // ตรวจสอบว่ายกยอดข้ามเดือนอย่างน้อย 1 เดือนเต็มหรือไม่
        // เช่น สั่งการไว้ในเดือนก่อนหน้า (carriedFromMonth มีค่า และไม่เท่ากับรอบเดือนการประชุมปัจจุบัน)
        const isCarriedOverAtLeastOneMonth = !!(
          ag.carriedFromMonth && ag.carriedFromMonth !== mtg.monthKey
        );
        const isCarried = !!(ag.carriedFromMonth || ag.originMeetingDate);
        
        // Calculate days open (from origin meeting or current meeting)
        let daysOpen = 0;
        const startDateStr = ag.originMeetingDate || mtg.date;
        if (startDateStr) {
          const start = new Date(startDateStr);
          const diffTime = Math.abs(mtgDateObj.getTime() - start.getTime());
          daysOpen = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        }

        // เกณฑ์งานค้างนาน: กำหนดให้ต้อง "ยกยอดข้ามอย่างน้อย 1 เดือนเต็ม" เท่านั้นถึงจะนับเป็นค้างนาน
        const isDelayed = !ag.completed && isCarriedOverAtLeastOneMonth;

        assignedList.forEach(rawName => {
          const name = getCleanName(rawName);
          if (!name) return;

          if (!memberMap[name]) {
            memberMap[name] = {
              name,
              totalAssigned: 0,
              completedCount: 0,
              pendingCount: 0,
              delayedBottleneckCount: 0,
              agendas: [],
            };
          }

          const record = memberMap[name];
          record.totalAssigned += 1;
          if (ag.completed) {
            record.completedCount += 1;
          } else {
            record.pendingCount += 1;
            if (isDelayed) {
              record.delayedBottleneckCount += 1;
            }
          }

          record.agendas.push({
            id: ag.id,
            meetingId: mtg.id,
            meetingTitle: mtg.title,
            meetingDate: mtg.date,
            agendaTitle: ag.title,
            completed: ag.completed,
            notes: ag.notes,
            isCarried,
            isDelayed,
            originMeetingDate: ag.originMeetingDate,
            originMeetingTitle: ag.originMeetingTitle,
            daysOpen,
          });
        });
      });
    });

    // Calculate completion rate & performance rating
    const list = Object.values(memberMap).map(m => {
      const rate = m.totalAssigned > 0 ? Math.round((m.completedCount / m.totalAssigned) * 100) : 0;
      
      let ratingTag: "excellent" | "ontrack" | "attention" | "idle" = "idle";
      let ratingLabel = "ไม่มีงานในรอบนี้";
      let ratingColor = "bg-slate-100 text-slate-600 border-slate-200";

      if (m.totalAssigned > 0) {
        if (m.delayedBottleneckCount > 0) {
          ratingTag = "attention";
          ratingLabel = `⚠️ งานไม่คืบหน้า / ค้างนาน (${m.delayedBottleneckCount})`;
          ratingColor = "bg-rose-50 text-rose-700 border-rose-200";
        } else if (rate >= 80) {
          ratingTag = "excellent";
          ratingLabel = "⭐ จัดการตามมติดีเยี่ยม (High Performance)";
          ratingColor = "bg-emerald-50 text-emerald-700 border-emerald-200";
        } else {
          ratingTag = "ontrack";
          ratingLabel = "กำลังดำเนินงาน (On-track)";
          ratingColor = "bg-blue-50 text-blue-700 border-blue-200";
        }
      }

      return {
        ...m,
        rate,
        ratingTag,
        ratingLabel,
        ratingColor,
      };
    });

    // Sort: highest assigned or highest delayed bottlenecks first
    return list.sort((a, b) => {
      if (b.delayedBottleneckCount !== a.delayedBottleneckCount) {
        return b.delayedBottleneckCount - a.delayedBottleneckCount;
      }
      return b.totalAssigned - a.totalAssigned;
    });
  }, [filteredMeetings, assignees]);

  // Overall KPI metrics
  const teamMetrics = useMemo(() => {
    let totalAssigned = 0;
    let totalCompleted = 0;
    let totalDelayed = 0;
    let highPerformers = 0;
    let attentionNeeded = 0;

    memberPerformanceData.forEach(m => {
      totalAssigned += m.totalAssigned;
      totalCompleted += m.completedCount;
      totalDelayed += m.delayedBottleneckCount;
      if (m.ratingTag === "excellent") highPerformers += 1;
      if (m.ratingTag === "attention") attentionNeeded += 1;
    });

    const averageRate = totalAssigned > 0 ? Math.round((totalCompleted / totalAssigned) * 100) : 0;

    return {
      totalAssigned,
      totalCompleted,
      totalDelayed,
      highPerformers,
      attentionNeeded,
      averageRate,
    };
  }, [memberPerformanceData]);

  // Filtered members by active segment
  const displayedMembers = useMemo(() => {
    if (activeSegment === "high") {
      return memberPerformanceData.filter(m => m.ratingTag === "excellent");
    }
    if (activeSegment === "delayed") {
      return memberPerformanceData.filter(m => m.ratingTag === "attention");
    }
    return memberPerformanceData;
  }, [memberPerformanceData, activeSegment]);

  // Selected member detail inspection
  const selectedMember = useMemo(() => {
    if (!selectedMemberName) return null;
    return memberPerformanceData.find(m => m.name === selectedMemberName) || null;
  }, [memberPerformanceData, selectedMemberName]);

  return (
    <div className="space-y-6 animate-premium-fade">
      {/* Header & Filter Controls Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Award size={18} className="text-orange-600" />
            <div>
              <h3 className="text-sm font-black text-slate-900 tracking-tight">
                ข้อ 3: การติดตามความรับผิดชอบงาน &amp; Performance รายบุคคล/ทีม (Accountability Analytics)
              </h3>
              <p className="text-[11.5px] text-slate-500 font-light">
                ติดตามสมาชิกที่ได้รับมอบหมายงานนานแล้วแต่งานยังไม่คืบหน้า และยกย่องผู้ที่จัดการงานตามมติได้ดีเยี่ยม
              </p>
            </div>
          </div>

          {/* Period Mode Selector (Quarter / Month / Year) */}
          <div className="flex items-center gap-1.5 bg-slate-100/90 p-1.5 rounded-2xl border border-slate-200/80 shadow-2xs">
            <button
              onClick={() => setFilterMode("quarter")}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                filterMode === "quarter"
                  ? "bg-[#E03131] text-white shadow-xs font-bold"
                  : "text-slate-600 hover:text-slate-900 hover:bg-white/80"
              }`}
            >
              รายไตรมาส (Quarter)
            </button>
            <button
              onClick={() => setFilterMode("month")}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                filterMode === "month"
                  ? "bg-[#E03131] text-white shadow-xs font-bold"
                  : "text-slate-600 hover:text-slate-900 hover:bg-white/80"
              }`}
            >
              รายเดือน (Month)
            </button>
            <button
              onClick={() => setFilterMode("year")}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                filterMode === "year"
                  ? "bg-[#E03131] text-white shadow-xs font-bold"
                  : "text-slate-600 hover:text-slate-900 hover:bg-white/80"
              }`}
            >
              ภาพรวม 1 ปี (Oct 2026 - Sep 2027)
            </button>
          </div>
        </div>

        {/* Sub-Filters based on filter mode */}
        <div className="flex items-center gap-3 pt-2 border-t border-slate-100">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
            <Filter size={12} className="text-slate-400" />
            ช่วงเวลาที่ประเมิน:
          </span>

          {filterMode === "quarter" && (
            <div className="flex items-center gap-2">
              {[
                { id: "Q1", label: "ไตรมาส 1 (ต.ค. - ธ.ค. 2026)" },
                { id: "Q2", label: "ไตรมาส 2 (ม.ค. - มี.ค. 2027)" },
                { id: "Q3", label: "ไตรมาส 3 (เม.ย. - มิ.ย. 2027)" },
                { id: "Q4", label: "ไตรมาส 4 (ก.ค. - ก.ย. 2027)" },
              ].map(q => (
                <button
                  key={q.id}
                  onClick={() => setSelectedQuarter(q.id)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                    selectedQuarter === q.id
                      ? "bg-orange-50 text-orange-700 border-orange-300 shadow-2xs font-bold"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          )}

          {filterMode === "month" && (
            <div className="w-56">
              <ModernSelect
                value={selectedMonth}
                onChange={(val) => setSelectedMonth(val)}
                options={months.map(m => ({
                  value: m.key,
                  label: m.name,
                  desc: `เดือนในรอบปีงบประมาณ 2027 (${m.key})`
                }))}
                placeholder="เลือกเดือน..."
                searchPlaceholder="ค้นหาเดือน..."
                searchable={true}
                className="rounded-full bg-slate-50 border-slate-200 py-1.5 px-3 text-xs font-bold text-slate-800 shadow-2xs"
              />
            </div>
          )}

          {filterMode === "year" && (
            <span className="text-xs font-bold text-slate-800 bg-slate-100 px-3 py-1 rounded-full">
              ปีงบประมาณ 2026 - 2027 (ตุลาคม 2026 ถึง กันยายน 2027)
            </span>
          )}
        </div>
      </div>

      {/* 4 Summary Metric Cards (Dieter Rams Functionalist Layout) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Card 1: Team Resolution Completion Rate */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              อัตราความรับผิดชอบทีม
            </p>
            <Target size={16} className="text-orange-600" />
          </div>
          <h4 className="text-2xl font-black text-slate-900 mt-1">
            {teamMetrics.averageRate}%
          </h4>
          <span className="text-[10.5px] text-slate-500 font-medium">
            สำเร็จ {teamMetrics.totalCompleted} จากทั้งหมด {teamMetrics.totalAssigned} งาน
          </span>
        </div>

        {/* Card 2: High Performers */}
        <div 
          onClick={() => setActiveSegment(activeSegment === "high" ? "all" : "high")}
          className={`p-4 rounded-2xl border shadow-2xs cursor-pointer transition-all ${
            activeSegment === "high"
              ? "bg-emerald-50 border-emerald-300 ring-2 ring-emerald-500/20"
              : "bg-white border-slate-200 hover:border-emerald-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">
              จัดการงานตามมติดีเยี่ยม
            </p>
            <ThumbsUp size={16} className="text-emerald-600" />
          </div>
          <h4 className="text-2xl font-black text-emerald-700 mt-1">
            {teamMetrics.highPerformers} คน
          </h4>
          <span className="text-[10.5px] text-emerald-700 font-medium">
            ส่งมอบงานครบถ้วนตรงเวลาตามมติ CC
          </span>
        </div>

        {/* Card 3: Delayed Tasks / Bottlenecks */}
        <div 
          onClick={() => setActiveSegment(activeSegment === "delayed" ? "all" : "delayed")}
          className={`p-4 rounded-2xl border shadow-2xs cursor-pointer transition-all ${
            activeSegment === "delayed"
              ? "bg-rose-50 border-rose-300 ring-2 ring-rose-500/20"
              : "bg-white border-slate-200 hover:border-rose-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold text-rose-800 uppercase tracking-wider">
              งานค้างนาน / ไม่คืบหน้า
            </p>
            <AlertTriangle size={16} className="text-rose-600" />
          </div>
          <h4 className="text-2xl font-black text-rose-700 mt-1">
            {teamMetrics.totalDelayed} วาระ
          </h4>
          <span className="text-[10.5px] text-rose-600 font-medium">
            (ยกยอดข้ามเดือน &ge; 1 เดือนเต็ม) {teamMetrics.attentionNeeded > 0 ? `พบ ${teamMetrics.attentionNeeded} คนที่ต้องเร่งรัด` : "ไม่มีงานค้างสะสม"}
          </span>
        </div>

        {/* Card 4: Accountability Health Index */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              สถานะความพร้อมทีม CC
            </p>
            <BarChart3 size={16} className="text-blue-600" />
          </div>
          <h4 className="text-2xl font-black text-blue-700 mt-1">
            {teamMetrics.attentionNeeded === 0 ? "ความพร้อมสูง" : "ต้องติดตามเร่งรัด"}
          </h4>
          <span className="text-[10.5px] text-slate-500 font-medium">
            รอบการประชุม {filteredMeetings.length} ครั้งที่บันทึก
          </span>
        </div>

      </div>

      {/* Segment Switcher Filter (All, High Performance, Requires Follow-up) */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-700">จำแนกตามผลงาน:</span>
          <button
            onClick={() => setActiveSegment("all")}
            className={`px-3 py-1 rounded-full text-xs font-bold border transition-all cursor-pointer ${
              activeSegment === "all"
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            ทั้งหมด ({memberPerformanceData.length})
          </button>
          <button
            onClick={() => setActiveSegment("high")}
            className={`px-3 py-1 rounded-full text-xs font-bold border transition-all cursor-pointer ${
              activeSegment === "high"
                ? "bg-emerald-600 text-white border-emerald-600"
                : "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
            }`}
          >
            ⭐ จัดการงานดีเยี่ยม ({teamMetrics.highPerformers})
          </button>
          <button
            onClick={() => setActiveSegment("delayed")}
            className={`px-3 py-1 rounded-full text-xs font-bold border transition-all cursor-pointer ${
              activeSegment === "delayed"
                ? "bg-rose-600 text-white border-rose-600"
                : "bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100"
            }`}
          >
            ⚠️ ต้องเร่งรัดติดตาม ({teamMetrics.attentionNeeded})
          </button>
        </div>

        <span className="text-[11px] text-slate-400 font-light">
          คลิกที่การ์ดสมาชิกเพื่อเปิดดูรายละเอียดงานที่ได้รับมอบหมาย
        </span>
      </div>

      {/* Main Grid: Member Performance Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
        {displayedMembers.map(member => {
          const isSelected = selectedMemberName === member.name;

          return (
            <div
              key={member.name}
              onClick={() => setSelectedMemberName(isSelected ? null : member.name)}
              className={`p-4 rounded-2xl border transition-all cursor-pointer space-y-3.5 relative ${
                isSelected
                  ? "bg-white border-orange-500 shadow-md ring-2 ring-orange-500/20"
                  : "bg-white border-slate-200/90 shadow-2xs hover:border-slate-300 hover:shadow-xs"
              }`}
            >
              {/* Member Header */}
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-black text-slate-900">
                    {member.name}
                  </h4>
                  <p className="text-[11px] text-slate-500 font-light">
                    {member.fullName || "สมาชิกทีม CC"}
                  </p>
                </div>

                {/* Status Badge */}
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${member.ratingColor}`}>
                  {member.ratingTag === "excellent" && "High Performer"}
                  {member.ratingTag === "attention" && "Bottleneck"}
                  {member.ratingTag === "ontrack" && "On-track"}
                  {member.ratingTag === "idle" && "No Tasks"}
                </span>
              </div>

              {/* Progress Bar & Rate */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-600">อัตราความสำเร็จตามมติ</span>
                  <span className="font-black text-slate-900">{member.rate}%</span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      member.ratingTag === "attention"
                        ? "bg-rose-500"
                        : member.ratingTag === "excellent"
                        ? "bg-emerald-500"
                        : "bg-blue-500"
                    }`}
                    style={{ width: `${member.rate}%` }}
                  />
                </div>
              </div>

              {/* 3 Metric Mini-Counters */}
              <div className="grid grid-cols-3 gap-2 text-center pt-1 border-t border-slate-100 text-xs">
                <div className="p-2 rounded-xl bg-slate-50">
                  <p className="text-[10px] text-slate-400 font-semibold">มอบหมาย</p>
                  <p className="text-xs font-black text-slate-800">{member.totalAssigned}</p>
                </div>
                <div className="p-2 rounded-xl bg-emerald-50/70">
                  <p className="text-[10px] text-emerald-700 font-semibold">สำเร็จ</p>
                  <p className="text-xs font-black text-emerald-800">{member.completedCount}</p>
                </div>
                <div className={`p-2 rounded-xl ${member.delayedBottleneckCount > 0 ? "bg-rose-50" : "bg-slate-50"}`}>
                  <p className={`text-[10px] font-semibold ${member.delayedBottleneckCount > 0 ? "text-rose-700" : "text-slate-400"}`}>
                    ค้างนาน
                  </p>
                  <p className={`text-xs font-black ${member.delayedBottleneckCount > 0 ? "text-rose-800" : "text-slate-800"}`}>
                    {member.delayedBottleneckCount}
                  </p>
                </div>
              </div>

              {/* Meaningful Performance Observation */}
              <div className="pt-1">
                <p className="text-[11px] leading-relaxed text-slate-600 bg-slate-50/70 p-2.5 rounded-xl border border-slate-100">
                  {member.ratingTag === "attention" ? (
                    <span className="text-rose-700 font-medium">
                      ⚠️ มีงานค้างต่อเนื่องสะสม {member.delayedBottleneckCount} วาระที่ยังไม่คืบหน้า ควรตรวจสอบอุปสรรคหรือส่งผู้ช่วยสนับสนุน
                    </span>
                  ) : member.ratingTag === "excellent" ? (
                    <span className="text-emerald-700 font-medium">
                      ⭐ จัดการงานตามมติที่ประชุมได้อย่างยอดเยี่ยม ไม่มีงานค้างสะสม
                    </span>
                  ) : member.totalAssigned > 0 ? (
                    <span className="text-slate-600 font-medium">
                      กำลังดำเนินงานตามแผนงาน มีงานเปิดอยู่ {member.pendingCount} รายการ
                    </span>
                  ) : (
                    <span className="text-slate-400 font-light">ไม่มีภาระงานที่ได้รับมอบหมายในรอบเวลานี้</span>
                  )}
                </p>
              </div>

              {/* Action Hint */}
              <div className="flex items-center justify-between text-[10.5px] text-slate-400 pt-1">
                <span>{isSelected ? "คลิกเพื่อซ่อนรายละเอียด" : "คลิกดูรายการวาระที่รับผิดชอบ"}</span>
                <ChevronRight size={13} className={`transition-transform ${isSelected ? "rotate-90 text-orange-600" : ""}`} />
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Member Detail Modal / Slide-down Panel */}
      {selectedMember && (
        <div className="bg-white p-6 rounded-2xl border-2 border-orange-400 shadow-md space-y-4 animate-premium-fade">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black text-slate-900">
                  รายงานวาระและความรับผิดชอบ: {selectedMember.name}
                </h3>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${selectedMember.ratingColor}`}>
                  {selectedMember.ratingLabel}
                </span>
              </div>
              <p className="text-xs text-slate-500 font-light mt-0.5">
                {selectedMember.fullName} • มอบหมายทั้งหมด {selectedMember.totalAssigned} งาน (สำเร็จ {selectedMember.completedCount} / ค้าง {selectedMember.pendingCount})
              </p>
            </div>

            <button
              onClick={() => setSelectedMemberName(null)}
              className="w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-800 transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          {/* Agenda items breakdown */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              รายการวาระที่ได้รับมอบหมายในรอบเวลานี้:
            </h4>

            {selectedMember.agendas.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">ไม่มีรายการวาระในรอบเวลานี้</p>
            ) : (
              <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                {selectedMember.agendas.map(ag => (
                  <div
                    key={`${ag.meetingId}-${ag.id}`}
                    className={`p-3.5 rounded-xl border transition-all ${
                      ag.completed
                        ? "bg-slate-50/70 border-slate-200 text-slate-700"
                        : ag.isDelayed
                        ? "bg-rose-50/40 border-rose-200 text-rose-900"
                        : "bg-blue-50/30 border-blue-200 text-slate-800"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        {ag.completed ? (
                          <CheckCircle2 size={16} className="text-emerald-600 mt-0.5 shrink-0" />
                        ) : ag.isDelayed ? (
                          <AlertTriangle size={16} className="text-rose-600 mt-0.5 shrink-0" />
                        ) : (
                          <Clock size={16} className="text-blue-500 mt-0.5 shrink-0" />
                        )}

                        <div className="space-y-1">
                          <h5 className={`text-xs font-bold ${ag.completed ? "line-through text-slate-500" : "text-slate-900"}`}>
                            {ag.agendaTitle}
                          </h5>

                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <span className="font-semibold text-slate-700">รอบประชุม: {ag.meetingTitle}</span>
                            <span>• วันที่: {ag.meetingDate}</span>
                            {ag.daysOpen > 0 && (
                              <span className={`font-bold ${ag.isDelayed ? "text-rose-600" : "text-slate-600"}`}>
                                (เปิดมาแล้ว {ag.daysOpen} วัน)
                              </span>
                            )}
                          </div>

                          {/* Audit trail for carried items */}
                          {ag.isCarried && (
                            <div className="p-2 bg-amber-50/80 border border-amber-200 rounded-lg text-[10.5px] text-amber-900 space-y-0.5 mt-1.5">
                              <p className="font-bold flex items-center gap-1">
                                <Hourglass size={12} className="text-amber-600 shrink-0" />
                                <span>วาระต่อเนื่องยกยอดมาจากรอบก่อนหน้า</span>
                              </p>
                              <p className="font-light">
                                สั่งการครั้งแรกในการประชุม: <span className="font-semibold">{ag.originMeetingTitle || "รอบก่อนหน้า"}</span> วันที่: {ag.originMeetingDate || "-"}
                              </p>
                            </div>
                          )}

                          {ag.notes && (
                            <p className="text-[11px] text-slate-600 italic bg-white/80 p-2 rounded-lg border border-slate-200/70 mt-1">
                              มติ / ข้อสั่งการ: {ag.notes}
                            </p>
                          )}
                        </div>
                      </div>

                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        ag.completed
                          ? "bg-emerald-100 text-emerald-800"
                          : ag.isDelayed
                          ? "bg-rose-100 text-rose-800"
                          : "bg-blue-100 text-blue-800"
                      }`}>
                        {ag.completed ? "สำเร็จแล้ว" : ag.isDelayed ? "ค้างนาน (ข้ามเดือน)" : "กำลังทำ"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  );
}
