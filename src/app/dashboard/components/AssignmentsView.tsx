"use client";

import { useState, useEffect, useCallback, useMemo, useDeferredValue, useRef, memo } from "react";
import { createPortal } from "react-dom";
import CustomSelect from "./CustomSelect";
import PortalTooltip from "@/components/PortalTooltip";
import { createClient } from "@/utils/supabase/client";
import { 
  UserCircle2, CalendarDays, Tags, KanbanSquare, Flame, 
  CheckCircle2, XCircle, Trash2, Copy, Clock, ClockAlert, History, 
  Users, Star, MessageSquare, Undo2, Redo2, RotateCcw, AlertCircle, Mail,
  LayoutList, ChevronDown, Check, Search, Eye, Bell, BellRing, BellOff, Lock,
  Globe, ExternalLink, Crown, X
} from "lucide-react";
import BriefDetailsModal from "./BriefDetailsModal";
import SquadAssignmentConfigurator from "./SquadAssignmentConfigurator";
import TrashBinModal from "./TrashBinModal";
import InProgressEmailModal from "./InProgressEmailModal";
import CompletedEmailModal from "./CompletedEmailModal";
import SurveyFollowUpHubModal from "./SurveyFollowUpHubModal";
import SystemHealthBadge from "./SystemHealthBadge";
import DailyMissionModal from "@/components/DailyMissionModal";
import { getStandardPriceForTask, shouldInternalTaskSkipEmail, shouldSkipEmailForInProgress, shouldSkipEmailForCompleted, getLeadTimeForTask, isQuotationTask } from "@/utils/pricing";
import { globalHistoryManager } from "@/utils/historyManager";
import { resolveTaskCode, generateNextTaskCode, getUnitPrefix } from "@/utils/taskCodeService";
import { logActivity, getCurrentActor, getAuditLogs } from "@/utils/auditLogger";
import { Assignee3DAvatarBadge } from "@/components/Assignee3DAvatarBadge";
import { updateGlobalBriefsStatsCache } from "@/utils/avatarMemberStats";
import { isOperationalAssignee, ensureCoreOperationalAssignees, getAssigneeFallbackName, getHistoricalMemberName, resolveTaskSquad, getSquadMembers } from "@/utils/memberProfile";
import { getBriefSaveCost, isCcPmProject } from "@/utils/stats";
import { getBriefTimeWindow } from "@/utils/teamAnalytics";
import {
  getDesktopNotificationPermission,
  requestDesktopNotificationPermission,
  playAssignmentChime,
  triggerActiveAssignmentAlert,
} from "@/utils/browserNotification";
import {
  enforceCanonicalBriefIntegrity,
  runAutomatedDatabaseIntegrityHeal,
  appendTaskRevisionSnapshot,
  getSlaPreOverdueStatus,
} from "@/utils/dataIntegrityGuard";
import { reconcileRspPressLogToUnassignedTasks } from "@/utils/rspPressTaskSync";
import { reconcileIdcRecordsToUnassignedTasks } from "@/utils/idcTaskSync";
import { computeTaskGoalBreakdown } from "@/utils/okrSettings";
import { resolvePmProjectMilestone } from "@/config/goalFrameworkConfig";
import { callServerAdminAction } from "@/utils/adminApiClient";

// Custom Clockwise Overdue Icon matching user's reference (circular arrow with clock hands)
export function OverdueClockIcon({ size = 20, className = "text-[#E03131]" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M12 7v5l3.5 2" />
      <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
    </svg>
  );
}

type Brief = {
  id: string;
  project_name: string;
  unit: string;
  status: string;
  created_at: string;
  in_progress_at?: string;
  completed_at?: string;
  requester_email: string;
  coordinator_nickname: string;
  decision_maker?: string;
  assignee_id: string | null;
  priority: string;
  deadline: string | null;
  details: any;
  okr_links: string[];
};

type Assignee = {
  id: string;
  name: string;
  email?: string;
  unit?: string;
};

type OKR = {
  id: string;
  type: string;
  description: string;
};

const COLUMNS = [
  { 
    id: "unassigned", 
    label: "Unassigned (รอมอบหมาย)", 
    shortLabel: "UNASSIGNED", 
    headerBg: "bg-slate-100/90 dark:bg-zinc-800/80 border-slate-300 dark:border-zinc-600 text-slate-700 dark:text-zinc-200 border-t-slate-500",
    badgeBg: "bg-slate-200/90 dark:bg-zinc-700 text-slate-800 dark:text-zinc-100"
  },
  { 
    id: "pending", 
    label: "TO-DO LIST (รอทำ)", 
    shortLabel: "TO-DO LIST", 
    headerBg: "bg-[#fef3c7] dark:bg-amber-950/70 border-amber-300 dark:border-amber-600/70 text-[#78350f] dark:text-amber-200 border-t-amber-500",
    badgeBg: "bg-amber-200/90 dark:bg-amber-900/80 text-amber-950 dark:text-amber-100"
  },
  { 
    id: "in_progress", 
    label: "In Progress (กำลังทำ)", 
    shortLabel: "IN PROGRESS", 
    headerBg: "bg-[#dbeafe] dark:bg-blue-950/70 border-blue-300 dark:border-blue-600/70 text-[#1e40af] dark:text-blue-200 border-t-blue-500",
    badgeBg: "bg-blue-200/90 dark:bg-blue-900/80 text-blue-950 dark:text-blue-100"
  },
  { 
    id: "completed", 
    label: "Completed (เสร็จสิ้น)", 
    shortLabel: "COMPLETED", 
    headerBg: "bg-[#d1fae5] dark:bg-emerald-950/70 border-emerald-300 dark:border-emerald-600/70 text-[#065f46] dark:text-emerald-200 border-t-emerald-500",
    badgeBg: "bg-emerald-200/90 dark:bg-emerald-900/80 text-emerald-950 dark:text-emerald-100"
  },
  { 
    id: "cancelled", 
    label: "Cancelled (ยกเลิก)", 
    shortLabel: "CANCELLED", 
    headerBg: "bg-[#ffe4e6] dark:bg-rose-950/70 border-rose-300 dark:border-rose-600/70 text-[#9f1239] dark:text-rose-200 border-t-rose-500",
    badgeBg: "bg-rose-200/90 dark:bg-rose-900/80 text-rose-950 dark:text-rose-100"
  }
];

const COLUMN_THEMES: Record<string, {
  label: string;
  activeBg: string;
  activeBorder: string;
  inactiveBg: string;
  textColor: string;
  inactiveBadge: string;
  activeBadge: string;
}> = {
  unassigned: {
    label: "Unassign",
    activeBg: "bg-slate-700 text-white shadow-xs",
    activeBorder: "border-slate-700",
    inactiveBg: "bg-slate-100/90 dark:bg-zinc-800/80 border-slate-300 dark:border-zinc-700",
    textColor: "text-slate-700 dark:text-zinc-200",
    inactiveBadge: "bg-slate-200 text-slate-800 dark:bg-zinc-700 dark:text-zinc-100",
    activeBadge: "bg-white/25 text-white",
  },
  pending: {
    label: "To-Do",
    activeBg: "bg-amber-500 text-white shadow-xs",
    activeBorder: "border-amber-500",
    inactiveBg: "bg-[#fef3c7]/80 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800/70",
    textColor: "text-[#78350f] dark:text-amber-300",
    inactiveBadge: "bg-amber-200/90 text-amber-950 dark:bg-amber-900/80 dark:text-amber-100",
    activeBadge: "bg-white/25 text-white",
  },
  in_progress: {
    label: "Progress",
    activeBg: "bg-blue-600 text-white shadow-xs",
    activeBorder: "border-blue-600",
    inactiveBg: "bg-[#dbeafe]/80 dark:bg-blue-950/60 border-blue-300 dark:border-blue-800/70",
    textColor: "text-[#1e40af] dark:text-blue-300",
    inactiveBadge: "bg-blue-200/90 text-blue-950 dark:bg-blue-900/80 dark:text-blue-100",
    activeBadge: "bg-white/25 text-white",
  },
  completed: {
    label: "Done",
    activeBg: "bg-emerald-600 text-white shadow-xs",
    activeBorder: "border-emerald-600",
    inactiveBg: "bg-[#d1fae5]/80 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800/70",
    textColor: "text-[#065f46] dark:text-emerald-300",
    inactiveBadge: "bg-emerald-200/90 text-emerald-950 dark:bg-emerald-900/80 dark:text-emerald-100",
    activeBadge: "bg-white/25 text-white",
  },
  cancelled: {
    label: "Cancel",
    activeBg: "bg-rose-600 text-white shadow-xs",
    activeBorder: "border-rose-600",
    inactiveBg: "bg-[#ffe4e6]/80 dark:bg-rose-950/60 border-rose-300 dark:border-rose-800/70",
    textColor: "text-[#9f1239] dark:text-rose-300",
    inactiveBadge: "bg-rose-200/90 text-rose-950 dark:bg-rose-900/80 dark:text-rose-100",
    activeBadge: "bg-white/25 text-white",
  },
};

const getAssigneeColorClass = (unitStr: string, hasAssignee: boolean) => {
  if (!hasAssignee) return "text-slate-400 dark:text-slate-400 font-normal";
  switch (unitStr?.toLowerCase()) {
    case 'creative': return 'text-[#7c3aed] dark:text-[#c4b5fd] font-bold hover:text-[#6d28d9]';
    case 'content': return 'text-[#db2777] dark:text-[#f472b6] font-bold hover:text-[#be185d]';
    case 'pr': return 'text-[#1d4ed8] dark:text-[#93c5fd] font-bold hover:text-[#1e40af]';
    case 'internal': return 'text-slate-800 dark:text-slate-100 font-bold hover:text-slate-900';
    default: return 'text-[#047857] dark:text-[#6ee7b7] font-bold hover:text-[#065f46]';
  }
};

const THAI_SHORT_DATE_FMT = new Intl.DateTimeFormat("th-TH", { month: "short", day: "numeric" });
const formatShortThaiDateFast = (dateString?: string | null): string => {
  if (!dateString) return "-";
  const d = new Date(dateString);
  if (isNaN(d.getTime())) return "-";
  return THAI_SHORT_DATE_FMT.format(d);
};

// Module-level SWR RAM cache so switching between Control Center / Insights / Tasks paints in 0ms
let _ramKanbanBriefsCache: Brief[] | null = null;
let _ramKanbanAssigneesCache: Assignee[] | null = null;

function computeTaskAgesFast(brief: Brief, nowMs: number) {
  const created = Date.parse(brief.created_at) || nowMs;
  const assignedTime = brief.details?.assigned_at ? Date.parse(brief.details.assigned_at) : null;
  const inProgress = brief.in_progress_at ? Date.parse(brief.in_progress_at) : null;
  const completed = brief.completed_at ? Date.parse(brief.completed_at) : null;
  const ONE_DAY = 86400000;
  const hasAssignee = Boolean(brief.assignee_id && brief.assignee_id.trim() !== "");

  let unassignedDays = 0;
  let pendingDays = 0;
  let inProgressDays = 0;
  let completedDays = 0;

  if (!hasAssignee) {
    const unassignedEnd = inProgress || (brief.status === "cancelled" && completed ? completed : nowMs);
    unassignedDays = Math.max(0, Math.floor((unassignedEnd - created) / ONE_DAY));
  } else if (assignedTime && !isNaN(assignedTime) && assignedTime >= created) {
    unassignedDays = Math.max(0, Math.floor((assignedTime - created) / ONE_DAY));
    const pendingEnd = inProgress || (brief.status === "cancelled" && completed ? completed : nowMs);
    pendingDays = Math.max(0, Math.floor((pendingEnd - assignedTime) / ONE_DAY));
  } else {
    const pendingEnd = inProgress || (brief.status === "cancelled" && completed ? completed : nowMs);
    pendingDays = Math.max(0, Math.floor((pendingEnd - created) / ONE_DAY));
  }

  if (inProgress && !isNaN(inProgress)) {
    const ipEnd = completed || (brief.status === "cancelled" && completed ? completed : nowMs);
    inProgressDays = Math.max(0, Math.floor((ipEnd - inProgress) / ONE_DAY));
  }
  if (completed && !isNaN(completed)) {
    completedDays = Math.max(0, Math.floor((nowMs - completed) / ONE_DAY));
  }

  return { unassignedDays, pendingDays, inProgressDays, completedDays };
}

interface KanbanCardItemProps {
  brief: Brief;
  colId: string;
  taskCode: string;
  assignees: Assignee[];
  isAdmin: boolean;
  isBatchMode: boolean;
  isBatchSelected: boolean;
  isDraggingThis: boolean;
  isTargetElsewhere: boolean;
  isDropBefore: boolean;
  isDropAfter: boolean;
  onDragStart: (e: React.DragEvent, id: string) => void;
  onDragEnd: () => void;
  onCardDragOver: (e: React.DragEvent, targetBriefId: string, colId: string) => void;
  onSelectCard: (brief: Brief) => void;
  onToggleBatchSelect: (id: string) => void;
  onOpenQuickAssign: (id: string) => void;
  onOpenCompletedSurvey: (brief: Brief) => void;
  onDuplicateTask: (e: React.MouseEvent, brief: Brief) => void;
  onDeleteTask: (e: React.MouseEvent, id: string) => void;
}

const KanbanCardItem = memo(function KanbanCardItem({
  brief,
  colId,
  taskCode,
  assignees,
  isAdmin,
  isBatchMode,
  isBatchSelected,
  isDraggingThis,
  isTargetElsewhere,
  isDropBefore,
  isDropAfter,
  onDragStart,
  onDragEnd,
  onCardDragOver,
  onSelectCard,
  onToggleBatchSelect,
  onOpenQuickAssign,
  onOpenCompletedSurvey,
  onDuplicateTask,
  onDeleteTask,
}: KanbanCardItemProps) {
  if (isDraggingThis) {
    if (isTargetElsewhere) return null;
    return (
      <div className="w-full min-h-[105px] rounded-xl border border-slate-200/90 dark:border-zinc-700/80 bg-slate-100/70 dark:bg-zinc-800/40 pointer-events-none" />
    );
  }

  const nowMs = Date.now();
  const ages = computeTaskAgesFast(brief, nowMs);
  const briefTimeWindow = getBriefTimeWindow(brief);

  let isOverdue = false;
  let daysUntilDue: number | null = null;
  if (brief.status !== "completed" && brief.status !== "cancelled") {
    const dateStr = brief.details?.publish_date || brief.deadline || brief.details?.usage_date;
    if (dateStr) {
      const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
      let dueYear: number, dueMonth: number, dueDay: number;
      if (match) {
        dueYear = parseInt(match[1], 10);
        dueMonth = parseInt(match[2], 10) - 1;
        dueDay = parseInt(match[3], 10);
      } else {
        const d = new Date(dateStr);
        dueYear = d.getFullYear();
        dueMonth = d.getMonth();
        dueDay = d.getDate();
      }
      const dueDate = new Date(dueYear, dueMonth, dueDay);
      const now = new Date(nowMs);
      const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const diffDays = Math.round((dueDate.getTime() - todayDate.getTime()) / 86400000);
      daysUntilDue = diffDays;
      if (diffDays < 0) isOverdue = true;
    }
  }

  const prio = brief.details?.priority?.toLowerCase() || brief.priority?.toLowerCase() || "";
  const isExplicitUrgent =
    (prio === "high" || prio === "urgent" || prio === "critical") &&
    brief.status !== "completed" &&
    brief.status !== "cancelled";
  const slaLeadTime = getLeadTimeForTask(
    brief.unit,
    brief.details?.category || brief.details?.service_name,
    brief.project_name
  );
  const isSlaUrgent = daysUntilDue !== null && daysUntilDue >= 0 && daysUntilDue < slaLeadTime;
  const isUrgent =
    (isExplicitUrgent || isSlaUrgent || (daysUntilDue !== null && daysUntilDue >= 0 && daysUntilDue <= 3)) &&
    !isOverdue &&
    brief.status !== "completed" &&
    brief.status !== "cancelled";
  const hasTopBadge = isOverdue || isUrgent;

  return (
    <div className="space-y-2 kanban-card-gpu">
      {isDropBefore && (
        <div className="w-full min-h-[105px] rounded-xl border border-slate-200/90 dark:border-zinc-700/80 bg-slate-100/70 dark:bg-zinc-800/40 pointer-events-none" />
      )}

      <div
        draggable={!isBatchMode}
        onDragStart={(e) => !isBatchMode && onDragStart(e, brief.id)}
        onDragEnd={onDragEnd}
        onDragOver={(e) => onCardDragOver(e, brief.id, colId)}
        onClick={() => {
          if (isBatchMode) {
            onToggleBatchSelect(brief.id);
          } else {
            onSelectCard(brief);
          }
        }}
        className={`bg-surface p-2.5 rounded-xl border shadow-2xs hover:shadow-md transition-[border-color,box-shadow,background-color] duration-150 group flex flex-col justify-between relative min-h-[105px] select-none ${
          isBatchMode
            ? isBatchSelected
              ? "border-indigo-500 ring-2 ring-indigo-400/50 bg-indigo-50/30 cursor-pointer"
              : "border-surface-border hover:border-indigo-300 cursor-pointer"
            : "border-surface-border hover:border-slate-300 dark:hover:border-zinc-700 cursor-grab active:cursor-grabbing"
        }`}
      >
        {isBatchMode && (
          <input
            type="checkbox"
            checked={isBatchSelected}
            onChange={() => onToggleBatchSelect(brief.id)}
            onClick={(e) => e.stopPropagation()}
            className="w-3.5 h-3.5 accent-indigo-600 rounded cursor-pointer absolute top-2.5 left-2.5 z-30"
          />
        )}

        {/* Corner Status Icons (Zero root-state re-renders via PortalTooltip) */}
        {isOverdue ? (
          <div className="absolute top-2.5 right-2.5 z-20 text-[#E03131] dark:text-rose-500 flex items-center justify-center cursor-help">
            <PortalTooltip
              align="right"
              tooltip={
                <div className="w-[230px] flex flex-col p-2.5 bg-white/95 dark:bg-zinc-950/90 text-slate-900 dark:text-zinc-100 rounded-xl border border-rose-200 dark:border-white/30 backdrop-blur-md shadow-xl font-sans text-left">
                  <span className="text-[8.5px] font-mono tracking-[0.2em] uppercase font-bold text-rose-600 dark:text-rose-400">
                    STATUS • OVERDUE
                  </span>
                  <span className="text-[11.5px] font-bold text-slate-900 dark:text-zinc-100 mt-0.5 leading-snug">
                    เลยกำหนดส่งตามแผนงาน {Math.abs(daysUntilDue ?? 0)} วัน
                  </span>
                </div>
              }
            >
              <OverdueClockIcon size={19} className="text-[#E03131] dark:text-rose-500" />
            </PortalTooltip>
          </div>
        ) : isUrgent ? (
          <div className="absolute top-2.5 right-2.5 z-20 text-[#E03131] dark:text-rose-500 flex items-center justify-center cursor-help">
            <PortalTooltip
              align="right"
              tooltip={
                <div className="w-[230px] flex flex-col p-2.5 bg-white/95 dark:bg-zinc-950/90 text-slate-900 dark:text-zinc-100 rounded-xl border border-amber-200 dark:border-white/30 backdrop-blur-md shadow-xl font-sans text-left">
                  <span className="text-[8.5px] font-mono tracking-[0.2em] uppercase font-bold text-amber-600 dark:text-amber-400">
                    {isSlaUrgent ? "LEAD TIME CRITICAL" : "DEADLINE ALERT"}
                  </span>
                  <span className="text-[11.5px] font-bold text-slate-900 dark:text-zinc-100 mt-0.5 leading-snug">
                    {isSlaUrgent
                      ? `มาตรฐาน ${slaLeadTime} วัน • เหลือ ${daysUntilDue === 0 ? "วันนี้" : `${daysUntilDue} วัน`}`
                      : `กำหนดส่งภายใน ${daysUntilDue === 0 ? "วันนี้" : `${daysUntilDue} วัน`}`}
                  </span>
                </div>
              }
            >
              <Flame size={19} className="fill-[#E03131] dark:fill-rose-500 text-[#E03131] dark:text-rose-500" />
            </PortalTooltip>
          </div>
        ) : null}

        {/* Card Header: Task Code + SLA Warning Badge */}
        <div className={`flex items-center gap-1.5 min-w-0 mb-1 select-none ${hasTopBadge ? "pr-6" : "pr-0"} ${isBatchMode ? "pl-5" : ""}`}>
          <span
            className={`font-bold text-[11px] sm:text-xs shrink-0 ${
              brief.unit?.toLowerCase() === "creative"
                ? "text-[#7c3aed] dark:text-[#c4b5fd]"
                : brief.unit?.toLowerCase() === "content"
                ? "text-[#db2777] dark:text-[#f472b6]"
                : brief.unit?.toLowerCase() === "pr"
                ? "text-[#1d4ed8] dark:text-[#93c5fd]"
                : brief.unit?.toLowerCase() === "internal"
                ? "text-slate-800 dark:text-slate-100"
                : "text-[#047857] dark:text-[#6ee7b7]"
            }`}
          >
            {taskCode}
          </span>

          {briefTimeWindow && (
            <span
              className="text-[9.5px] sm:text-[10px] font-medium text-slate-400 dark:text-zinc-500 tracking-tight shrink min-w-0 truncate"
              title={briefTimeWindow.tooltip}
            >
              {briefTimeWindow.text}
            </span>
          )}

          {(() => {
            const slaWarn = getSlaPreOverdueStatus(brief);
            if (slaWarn.level === "due_today" || slaWarn.level === "due_tomorrow" || slaWarn.level === "due_48h") {
              const icon = slaWarn.level === "due_today" ? "⏰" : "⏳";
              const textLabel =
                slaWarn.level === "due_tomorrow"
                  ? "ส่งพรุ่งนี้"
                  : slaWarn.level === "due_today"
                  ? "ส่งวันนี้"
                  : "เหลือ 2 วัน";
              return (
                <span
                  title={slaWarn.label}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold tracking-tight select-none shadow-xs shrink-0 ml-auto leading-none whitespace-nowrap ${
                    slaWarn.level === "due_today"
                      ? "bg-rose-600 text-white"
                      : slaWarn.level === "due_tomorrow"
                      ? "bg-orange-500 text-white"
                      : "bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800/60"
                  }`}
                >
                  <span className="text-[12px] sm:text-[13px] leading-none shrink-0 -my-0.5">{icon}</span>
                  <span className="leading-none">{textLabel}</span>
                </span>
              );
            }
            return null;
          })()}
        </div>

        <h4 className="font-semibold text-foreground text-xs leading-snug break-words line-clamp-2 select-none mb-1">
          {brief.project_name}
        </h4>

        <div className="flex flex-col gap-1">
          {/* Row 1: Team Alpha/Beta/Delta + Header Trigger and Date */}
          <div className="flex items-center justify-between gap-1 text-xs text-slate-600 dark:text-slate-300 min-h-[22px]">
            <div className="flex items-center flex-1 min-w-0" onClick={(e) => e.stopPropagation()}>
              {(() => {
                const matched = assignees.find((a) => a.id === brief.assignee_id);
                const resolvedName =
                  matched?.name ||
                  getAssigneeFallbackName(brief.assignee_id) ||
                  (brief.status === "completed"
                    ? getHistoricalMemberName(brief.assignee_id, brief.details?.historical_owner_name)
                    : null);
                const taskSquad = resolveTaskSquad(brief, assignees);

                if (!resolvedName && !taskSquad) {
                  return (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenQuickAssign(brief.id);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-blue-700 bg-slate-100/90 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 px-2 py-0.5 rounded-full transition-colors cursor-pointer truncate active:scale-95"
                      title="คลิกเพื่อเลือกทีม Alpha, Beta หรือ Delta และกำหนด Header / Supporter / Admin"
                    >
                      <Users size={11} className="shrink-0" />
                      <span className="truncate">เลือกทีมรับผิดชอบ</span>
                    </button>
                  );
                }

                return (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenQuickAssign(brief.id);
                    }}
                    className={`inline-flex items-center gap-1.5 text-left text-xs py-0.5 pr-2 pl-1 rounded-full border transition-colors cursor-pointer max-w-[175px] truncate active:scale-95 ${
                      taskSquad === "alpha"
                        ? "bg-blue-50/70 hover:bg-blue-100/80 border-blue-200/90 text-blue-950 dark:bg-blue-950/50 dark:border-blue-800 dark:text-blue-200"
                        : taskSquad === "beta"
                        ? "bg-violet-50/70 hover:bg-violet-100/80 border-violet-200/90 text-violet-950 dark:bg-violet-950/50 dark:border-violet-800 dark:text-violet-200"
                        : "bg-amber-50/70 hover:bg-amber-100/80 border-amber-200/90 text-amber-950 dark:bg-amber-950/50 dark:border-amber-800 dark:text-amber-200"
                    }`}
                    title="คลิกเพื่อปรับทีม Alpha / Beta / Delta, Header, Supporter และ Admin (%)"
                  >
                    {taskSquad && (
                      <span
                        className={`text-[8.5px] font-mono font-extrabold px-1.5 py-0.2 rounded-full uppercase tracking-wider text-white shrink-0 ${
                          taskSquad === "alpha"
                            ? "bg-blue-600"
                            : taskSquad === "beta"
                            ? "bg-violet-600"
                            : "bg-amber-600"
                        }`}
                      >
                        {taskSquad === "alpha" ? "ALPHA" : taskSquad === "beta" ? "BETA" : "DELTA"}
                      </span>
                    )}
                    {resolvedName ? (
                      <span className="inline-flex items-center gap-1 truncate font-bold">
                        <Assignee3DAvatarBadge name={resolvedName} size={16} showBorder />
                        <span className="truncate">{resolvedName}</span>
                      </span>
                    ) : (
                      <span className="text-[10.5px] font-bold text-amber-700 truncate">เลือก Header...</span>
                    )}
                  </button>
                );
              })()}
            </div>

            <div className="flex items-center gap-1.5 shrink-0 text-[11px]">
              {brief.status === "completed" && (
                <span className="flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 font-medium" title="Completed Date">
                  <CheckCircle2 size={11} />
                  {formatShortThaiDateFast(brief.completed_at)}
                </span>
              )}
              {brief.status === "cancelled" && (
                <span className="flex items-center gap-0.5 text-rose-600 dark:text-rose-400 font-medium" title="Canceled Date">
                  <XCircle size={11} />
                  {formatShortThaiDateFast(brief.completed_at)}
                </span>
              )}
              {(() => {
                const isUrgentOrOverdue =
                  (isOverdue || isUrgent) && brief.status !== "completed" && brief.status !== "cancelled";
                const rawDl = brief.details?.publish_date || brief.deadline || brief.details?.usage_date;
                const formattedDate = rawDl ? formatShortThaiDateFast(rawDl) : "ไม่มีกำหนด";

                return (
                  <span
                    className={`flex items-center gap-1 ${
                      isUrgentOrOverdue
                        ? "text-[#E03131] dark:text-rose-400 font-bold text-[13px] tracking-tight"
                        : "text-slate-500 dark:text-slate-400 text-[11px]"
                    }`}
                    title={isOverdue ? "เลยกำหนดส่ง (Overdue)" : isUrgent ? "งานด่วน (Urgent)" : "กำหนดส่ง"}
                  >
                    <Clock
                      size={isUrgentOrOverdue ? 13 : 11}
                      className={
                        isUrgentOrOverdue
                          ? "text-[#E03131] dark:text-rose-400 shrink-0"
                          : "text-slate-400 dark:text-slate-500 shrink-0"
                      }
                    />
                    <span>{formattedDate}</span>
                  </span>
                );
              })()}
            </div>
          </div>

          {/* Row 2: Badges + Task Age in clean flex-wrap flow (Zero Overlap & Portaled Tooltips) */}
          <div className="flex flex-wrap items-center gap-1 min-h-[22px] pt-1 border-t border-slate-100 dark:border-slate-800/60">
            <span
              className={`text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full uppercase shrink-0 ${
                brief.unit?.toLowerCase() === "creative"
                  ? "bg-[#8b5cf6]"
                  : brief.unit?.toLowerCase() === "content"
                  ? "bg-[#ec4899]"
                  : brief.unit?.toLowerCase() === "pr"
                  ? "bg-[#1877F2]"
                  : brief.unit?.toLowerCase() === "internal"
                  ? "bg-slate-700 dark:bg-slate-600 text-white"
                  : "bg-[#00a884]"
              }`}
            >
              {brief.unit}
            </span>
            {((brief as any).decision_maker || brief.details?.team) &&
              (() => {
                const teamVal = ((brief as any).decision_maker || brief.details?.team || "").toString().trim();
                if (teamVal.toLowerCase() === (brief.unit || "").toLowerCase()) return null;
                return (
                  <span
                    className="text-slate-600 dark:text-slate-300 text-[9px] font-bold px-1.5 py-0.5 rounded-full border border-slate-200 dark:border-surface-border bg-slate-50 dark:bg-surface-border/50 uppercase shrink-0"
                    title={teamVal}
                  >
                    {teamVal}
                  </span>
                );
              })()}

            {brief.status !== "cancelled" &&
              (() => {
                const goal = computeTaskGoalBreakdown(brief);
                const rLabel = goal.rCodes.join("/");
                const primaryBaht = goal.rEntries[0]?.amountBaht || 0;
                const pmMs = goal.isPM ? resolvePmProjectMilestone(brief) : null;
                return (
                  <>
                    <PortalTooltip
                      align="left"
                      tooltip={
                        <div className="flex flex-col p-2.5 bg-neutral-900/95 backdrop-blur-md text-white rounded-xl border border-white/20 text-left font-sans min-w-[210px] max-w-[275px] shadow-2xl space-y-1">
                          <span className="text-[8.5px] font-mono tracking-[0.15em] text-orange-400 uppercase font-bold border-b border-white/10 pb-1">
                            {goal.bucket === "completed" ? "KPI • TR • R (สำเร็จจริง)" : "KPI • TR • R (Pipeline)"}
                          </span>
                          {goal.rEntries.map((ent) => (
                            <div key={ent.rCode} className="text-[10.5px] leading-snug">
                              <div className="flex items-center justify-between gap-2 font-mono font-bold text-emerald-400">
                                <span>
                                  {ent.trCode} • {ent.rCode}
                                </span>
                                <span>฿{ent.amountBaht.toLocaleString()}</span>
                              </div>
                              <div className="text-[9.5px] text-neutral-300">{ent.rName}</div>
                            </div>
                          ))}
                        </div>
                      }
                    >
                      <span
                        className={`inline-flex items-center gap-0.5 text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-full border shrink-0 cursor-help ${
                          goal.isPM
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60"
                            : goal.rCodes.includes("R05")
                            ? "bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800/60"
                            : "bg-blue-50/70 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/60"
                        }`}
                      >
                        <span>{rLabel}</span>
                        {primaryBaht > 0 && <span>• ฿{primaryBaht.toLocaleString()}</span>}
                      </span>
                    </PortalTooltip>
                    {pmMs && (
                      <span
                        className="inline-flex items-center gap-0.5 text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 max-w-full truncate shrink-0"
                        title={`สถานะโครงการ PM: ${pmMs.stageLabel} (${pmMs.progressPct}%)`}
                      >
                        🎯 {pmMs.progressPct}% • {pmMs.shortLabel}
                      </span>
                    )}
                  </>
                );
              })()}

            {brief.details?.news_url && (
              <a
                href={
                  brief.details.news_url.startsWith("http")
                    ? brief.details.news_url
                    : `https://${brief.details.news_url}`
                }
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 text-[9px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800/60 px-1.5 py-0.5 rounded-full shrink-0 transition-colors cursor-pointer hover:underline"
                title={`เปิดดูข่าวที่เผยแพร่แล้ว: ${brief.details.news_url}`}
              >
                <Globe size={10} className="shrink-0" />
                <span>เปิดลิงก์ข่าว</span>
                <ExternalLink size={9} className="shrink-0 opacity-70" />
              </a>
            )}

            {brief.details?.assistants &&
              brief.details.assistants.some((a: any) => a.assignee_id && Number(a.percentage) > 0) &&
              (() => {
                const activeAsts = brief.details.assistants.filter(
                  (a: any) => a.assignee_id && Number(a.percentage) > 0
                );
                const totalPct = activeAsts.reduce(
                  (sum: number, a: any) => sum + (Number(a.percentage) || 0),
                  0
                );
                const firstAst = assignees.find((as: any) => as.id === activeAsts[0]?.assignee_id);
                const rawFirstName =
                  (firstAst as any)?.nickname ||
                  (firstAst as any)?.nick ||
                  (firstAst?.name ? firstAst.name.split(" ")[0] : "") ||
                  getAssigneeFallbackName(activeAsts[0]?.assignee_id) ||
                  getHistoricalMemberName(activeAsts[0]?.assignee_id, activeAsts[0]?.historical_name);
                const firstAstName = rawFirstName ? rawFirstName.split(" ")[0] : "ผู้ช่วย";
                const astLabel =
                  activeAsts.length === 1 ? `${firstAstName} (${totalPct}%)` : `+${activeAsts.length} (${totalPct}%)`;

                return (
                  <PortalTooltip
                    align="left"
                    tooltip={
                      <div className="flex flex-col whitespace-nowrap p-2.5 bg-neutral-900/95 backdrop-blur-md text-white rounded-xl border border-white/20 text-left font-sans min-w-[190px] shadow-2xl">
                        <span className="text-[8.5px] font-mono tracking-[0.2em] text-emerald-400 uppercase font-bold border-b border-white/10 pb-1 mb-1.5">
                          TEAM • SUPPORTERS & ADMIN
                        </span>
                        <div className="space-y-1 text-[10.5px]">
                          {brief.assignee_id &&
                            (() => {
                              const headerM = assignees.find((as) => as.id === brief.assignee_id);
                              const headerN =
                                headerM?.name ||
                                getAssigneeFallbackName(brief.assignee_id) ||
                                getHistoricalMemberName(
                                  brief.assignee_id,
                                  brief.details?.historical_owner_name
                                ) ||
                                "Header";
                              const headerPct = Math.max(0, 100 - totalPct);
                              return (
                                <div className="flex items-center justify-between gap-3 text-amber-300 font-bold border-b border-white/10 pb-1 mb-0.5">
                                  <span>👑 {headerN} (Header)</span>
                                  <span className="font-mono">{headerPct}%</span>
                                </div>
                              );
                            })()}
                          {activeAsts.map((a: any, i: number) => {
                            const m = assignees.find((as) => as.id === a.assignee_id);
                            const astName =
                              m?.name ||
                              getAssigneeFallbackName(a.assignee_id) ||
                              getHistoricalMemberName(a.assignee_id, a.historical_name) ||
                              "ผู้ช่วย";
                            const roleIcon = a.squad_role === "admin" ? "📋" : "🤝";
                            const roleTag = a.squad_role === "admin" ? "Admin" : "Supporter";
                            return (
                              <div key={i} className="flex items-center justify-between gap-3 text-neutral-200">
                                <span>
                                  {roleIcon} {astName}{" "}
                                  <span className="text-[9px] text-neutral-400">({roleTag})</span>
                                </span>
                                <span className="font-mono text-emerald-400 font-bold">{a.percentage}%</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    }
                  >
                    <span className="inline-flex items-center gap-0.5 text-[9px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 px-1.5 py-0.5 rounded-full shrink-0 cursor-help">
                      <Users size={9} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>{astLabel}</span>
                    </span>
                  </PortalTooltip>
                );
              })()}

            {(brief.status === "completed" || brief.status === "complete") &&
              (() => {
                const scores = brief.details?.satisfaction_scores;
                const satPercent =
                  typeof scores?.averagePercent === "number"
                    ? scores.averagePercent
                    : typeof brief.details?.satisfaction_rate === "number" &&
                      (brief.details.satisfaction_rate > 0 || brief.details.survey_status === "completed")
                    ? Number(brief.details.satisfaction_rate)
                    : typeof scores?.accuracy === "number"
                    ? Math.round(
                        ((scores.accuracy +
                          (scores.timeliness || scores.accuracy) +
                          (scores.quality || scores.accuracy) +
                          (scores.attentiveness || scores.accuracy) +
                          (scores.ownership || scores.accuracy)) /
                          25) *
                          100
                      )
                    : null;

                const isEvaluated = satPercent !== null && brief.details?.survey_status !== "declined";

                if (isEvaluated) {
                  return (
                    <PortalTooltip
                      align="left"
                      tooltip={
                        <div className="flex flex-col p-2.5 bg-neutral-900/95 backdrop-blur-md text-white rounded-xl border border-white/20 text-left font-sans min-w-[185px] max-w-[250px] shadow-2xl">
                          <span className="text-[8.5px] font-mono tracking-[0.2em] text-amber-400 uppercase font-bold border-b border-white/10 pb-1 mb-1">
                            EVALUATION • RATING
                          </span>
                          <span className="text-[11px] font-bold text-white">
                            ผลประเมินความพึงพอใจ: {satPercent}%
                          </span>
                          {brief.details?.satisfaction_scores?.comment && (
                            <p className="text-[10px] text-neutral-300 mt-1 italic leading-relaxed border-t border-white/10 pt-1">
                              &ldquo;{brief.details.satisfaction_scores.comment}&rdquo;
                            </p>
                          )}
                        </div>
                      }
                    >
                      <span className="inline-flex items-center gap-0.5 text-[9px] font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/60 px-1.5 py-0.5 rounded-full shrink-0 cursor-help">
                        <Star size={9} className="fill-amber-400 text-amber-500" />
                        <span>{satPercent}%</span>
                      </span>
                    </PortalTooltip>
                  );
                }

                if (
                  shouldInternalTaskSkipEmail(brief) ||
                  brief.details?.skip_survey ||
                  brief.details?.no_evaluation_needed
                ) {
                  return null;
                }

                return (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenCompletedSurvey(brief);
                    }}
                    className="inline-flex items-center gap-0.5 text-[9px] font-bold text-blue-700 dark:text-blue-300 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/60 px-1.5 py-0.5 rounded-full shrink-0 cursor-pointer shadow-2xs transition-colors active:scale-95"
                  >
                    <Mail size={9} className="text-blue-600 dark:text-blue-400" />
                    <span>ประเมิน</span>
                  </button>
                );
              })()}

            {/* Task Age Indicators (Portaled Glass Tooltips — Right Aligned, Never Overlapped) */}
            <div className="flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400 font-medium tracking-tight shrink-0 ml-auto select-none">
              <PortalTooltip
                align="right"
                tooltip={
                  <div className="flex flex-col whitespace-nowrap px-2.5 py-1.5 bg-white/95 dark:bg-zinc-950/90 backdrop-blur-md text-slate-900 dark:text-white rounded-xl border border-slate-200/90 dark:border-white/30 shadow-xl text-[10px] font-mono">
                    <span className="text-[8px] text-slate-600 dark:text-slate-300 tracking-wider font-bold">
                      UNASSIGNED AGE
                    </span>
                    <span className="font-semibold">อยู่ในรอมอบหมาย: {ages.unassignedDays} วัน</span>
                  </div>
                }
              >
                <span className="flex items-center gap-0.5 cursor-help">
                  <span className="w-2 h-2 rounded-full bg-slate-400 dark:bg-slate-500" /> {ages.unassignedDays}d
                </span>
              </PortalTooltip>

              <PortalTooltip
                align="right"
                tooltip={
                  <div className="flex flex-col whitespace-nowrap px-2.5 py-1.5 bg-white/95 dark:bg-zinc-950/90 backdrop-blur-md text-slate-900 dark:text-white rounded-xl border border-slate-200/90 dark:border-white/30 shadow-xl text-[10px] font-mono">
                    <span className="text-[8px] text-amber-600 dark:text-amber-400 tracking-wider font-bold">
                      TO-DO LIST AGE
                    </span>
                    <span className="font-semibold">อยู่ในรอทำ: {ages.pendingDays} วัน</span>
                  </div>
                }
              >
                <span className="flex items-center gap-0.5 cursor-help">
                  <span className="w-2 h-2 rounded-full bg-[#f59e0b]" /> {ages.pendingDays}d
                </span>
              </PortalTooltip>

              <PortalTooltip
                align="right"
                tooltip={
                  <div className="flex flex-col whitespace-nowrap px-2.5 py-1.5 bg-white/95 dark:bg-zinc-950/90 backdrop-blur-md text-slate-900 dark:text-white rounded-xl border border-slate-200/90 dark:border-white/30 shadow-xl text-[10px] font-mono">
                    <span className="text-[8px] text-blue-600 dark:text-blue-400 tracking-wider font-bold">
                      IN-PROGRESS AGE
                    </span>
                    <span className="font-semibold">อยู่ในกำลังทำ: {ages.inProgressDays} วัน</span>
                  </div>
                }
              >
                <span className="flex items-center gap-0.5 cursor-help">
                  <span className="w-2 h-2 rounded-full bg-[#3b82f6]" /> {ages.inProgressDays}d
                </span>
              </PortalTooltip>
            </div>
          </div>
        </div>

        {/* Quick Actions (Hover) - Admin Only (Top-Right so bottom pills & age dots are never covered) */}
        {isAdmin && (
          <div
            className={`absolute top-1.5 ${
              hasTopBadge ? "right-8" : "right-1.5"
            } flex flex-row items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-100 z-20 bg-white/95 dark:bg-slate-900/95 p-0.5 rounded-md shadow-sm border border-slate-200 dark:border-slate-700`}
          >
            <button
              onClick={(e) => onDuplicateTask(e, brief)}
              className="p-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors shadow-2xs cursor-pointer"
              title="คัดลอกงาน (Duplicate Task - เฉพาะ Admin)"
            >
              <Copy size={11} />
            </button>
            <button
              onClick={(e) => onDeleteTask(e, brief.id)}
              className="p-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors shadow-2xs cursor-pointer"
              title="ย้ายงานลงถังขยะ (Delete Task - เฉพาะ Admin)"
            >
              <Trash2 size={11} />
            </button>
          </div>
        )}
      </div>

      {isDropAfter && (
        <div className="w-full min-h-[105px] rounded-xl border border-slate-200/90 dark:border-zinc-700/80 bg-slate-100/70 dark:bg-zinc-800/40 pointer-events-none" />
      )}
    </div>
  );
}, (prev, next) =>
  prev.brief === next.brief &&
  prev.colId === next.colId &&
  prev.taskCode === next.taskCode &&
  prev.assignees === next.assignees &&
  prev.isAdmin === next.isAdmin &&
  prev.isBatchMode === next.isBatchMode &&
  prev.isBatchSelected === next.isBatchSelected &&
  prev.isDraggingThis === next.isDraggingThis &&
  prev.isTargetElsewhere === next.isTargetElsewhere &&
  prev.isDropBefore === next.isDropBefore &&
  prev.isDropAfter === next.isDropAfter
);

export default function AssignmentsView() {
  // ทุกคนที่ login หรือเปิดหน้า task จะต้องเห็นมุมมอง All CC เสมอ เพื่อให้ตระหนักถึงภาพรวมงานของทีมก่อนที่จะเลือกยูนิตย่อย
  const [filter, setFilter] = useState<string>("All CC");
  const [selectedAssigneeIds, setSelectedAssigneeIds] = useState<string[]>([]);
  const [isAssigneeFilterOpen, setIsAssigneeFilterOpen] = useState(false);
  const [briefs, setBriefs] = useState<Brief[]>(() => _ramKanbanBriefsCache || []);
  const [assignees, setAssignees] = useState<Assignee[]>(() => _ramKanbanAssigneesCache || ensureCoreOperationalAssignees([]));
  const [okrs, setOkrs] = useState<OKR[]>([]);
  const [selectedBrief, setSelectedBrief] = useState<Brief | null>(null);
  const [quickAssignBriefId, setQuickAssignBriefId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [quickFilter, setQuickFilter] = useState<"all" | "my_tasks" | "unassigned" | "overdue" | "due_48h">("all");
  
  // Drag and Drop state + ref guard to suppress redundant dragOver state updates
  const [draggedBriefId, setDraggedBriefId] = useState<string | null>(null);
  const draggedBriefIdRef = useRef<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);
  const [dragOverBriefId, setDragOverBriefId] = useState<string | null>(null);
  const [dropPosition, setDropPosition] = useState<"before" | "after" | null>(null);
  const lastDragStateRef = useRef<{ colId: string | null; briefId: string | null; pos: "before" | "after" | null }>({
    colId: null,
    briefId: null,
    pos: null,
  });

  // Undo / Redo & Trash state
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [undoCount, setUndoCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);
  const [isTrashOpen, setIsTrashOpen] = useState(false);
  const [actionToast, setActionToast] = useState<{ message: string; type?: "info" | "success" } | null>(null);

  // In-Progress Email Draft Modal state
  const [pendingInProgressBrief, setPendingInProgressBrief] = useState<Brief | null>(null);

  // Completed Handover & Survey Email Draft Modal state
  const [pendingCompletedBrief, setPendingCompletedBrief] = useState<Brief | null>(null);
  const [isSurveyHubOpen, setIsSurveyHubOpen] = useState(false);

  // Mobile Kanban Column Tab Switcher State
  const [mobileStatusTab, setMobileStatusTab] = useState<string>("pending");

  // Status Revert Confirmation State
  const [revertConfirmData, setRevertConfirmData] = useState<{
    brief: Brief;
    targetStatus: string;
    currentStatus: string;
  } | null>(null);
  const [revertReason, setRevertReason] = useState("");
  const [notifPermission, setNotifPermission] = useState<NotificationPermission>("default");
  const [isNotifEnabled, setIsNotifEnabled] = useState<boolean>(true);
  const [notifHistory, setNotifHistory] = useState<any[]>([]);
  const [isNotifHistoryOpen, setIsNotifHistoryOpen] = useState(false);
  const [dailyMissionViewer, setDailyMissionViewer] = useState<{
    isOpen: boolean;
    initialMemberName?: string;
    initialDate?: string;
  }>({ isOpen: false });

  // Admin Batch Update Mode State (Bulk Status / Assignee / Deadline Reschedule)
  const [isBatchMode, setIsBatchMode] = useState(false);
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const [batchStatus, setBatchStatus] = useState<string>("");
  const [batchAssigneeId, setBatchAssigneeId] = useState<string>("__unchanged__");
  const [batchDeadline, setBatchDeadline] = useState<string>("");
  const [isBatchSaving, setIsBatchSaving] = useState(false);

  // Active Card Tooltip Portal State (Unclipped Top Layer - Frosted White Glass)
  const [activeCardTooltip, setActiveCardTooltip] = useState<{
    top: number;
    left: number;
    type: "urgent" | "overdue";
    badgeHeader?: string;
    badgeColorClass?: string;
    bodyText?: string;
  } | null>(null);

  // Close tooltip on scroll to prevent detached floating
  useEffect(() => {
    const handleScroll = () => {
      setActiveCardTooltip(null);
    };
    window.addEventListener("scroll", handleScroll, { capture: true, passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll, { capture: true });
    };
  }, []);

  const handleCornerMouseEnter = (
    e: React.MouseEvent<HTMLElement>,
    type: "urgent" | "overdue",
    badgeHeader: string,
    badgeColorClass: string,
    bodyText: string
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const popoverWidth = 230;
    const estimatedHeight = 56;
    const margin = 6;

    let top = rect.top - estimatedHeight - margin;
    // If near top of screen, flip below the icon
    if (top < 12) {
      top = rect.bottom + margin;
    }

    // Align right edge with icon's right edge
    let left = rect.right - popoverWidth;
    if (left < 12) {
      left = 12;
    }
    if (left + popoverWidth > window.innerWidth - 12) {
      left = window.innerWidth - popoverWidth - 12;
    }

    setActiveCardTooltip({
      top,
      left,
      type,
      badgeHeader,
      badgeColorClass,
      bodyText,
    });
  };

  const handleCardTooltipMouseLeave = () => {
    setActiveCardTooltip(null);
  };

  const supabase = createClient();

  useEffect(() => {
    if (typeof window !== "undefined") {
      const perm = getDesktopNotificationPermission();
      setNotifPermission(perm);
      const savedSetting = localStorage.getItem("cc_assignment_notifications_enabled");
      if (savedSetting !== null) {
        setIsNotifEnabled(savedSetting === "true");
      } else {
        setIsNotifEnabled(perm === "granted");
      }

      // Load notif history (merges local alerts + team-wide cloud mission acks)
      const loadHistory = async () => {
        try {
          const localList: any[] = JSON.parse(localStorage.getItem("cc_recent_assignment_alerts") || "[]");
          const clearedBefore = parseInt(localStorage.getItem("cc_cleared_notifs_before") || "0", 10);

          let cloudMissionAcks: any[] = [];
          try {
            const auditLogs = await getAuditLogs(60);
            cloudMissionAcks = (auditLogs || [])
              .filter(l => l.action === "DAILY_MISSION_ACK")
              .map(l => {
                const dateStr = l.timestamp?.split("T")[0] || new Date().toISOString().split("T")[0];
                const actorName = l.actor_name || "ทีมงาน CC";
                const headline = l.details?.headline || "ภารกิจประจำวัน";
                return {
                  id: `cloud_mission_${l.id || l.timestamp}`,
                  projectName: `🎯 ภารกิจประจำวัน (${actorName}): ${headline}`,
                  taskCode: "MISSION",
                  deadline: dateStr,
                  requesterName: `ระบบชี้แจงเป้าหมาย (${actorName})`,
                  unit: l.actor_role === "admin" ? "Team Leader" : "Creative Specialist",
                  alertType: "assigned",
                  timestamp: new Date(l.timestamp).getTime(),
                  actorName: actorName,
                  details: l.details,
                };
              });
          } catch (e) {
            console.warn("Failed to fetch cloud audit logs for notif history:", e);
          }

          const combinedMap = new Map<string, any>();
          cloudMissionAcks.forEach(item => combinedMap.set(item.id, item));
          localList.forEach(item => combinedMap.set(item.id, item));

          const merged = Array.from(combinedMap.values())
            .filter(item => (item.timestamp || 0) > clearedBefore)
            .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
            .slice(0, 40);

          setNotifHistory(merged);
        } catch (err) {
          console.warn("Failed to load notif history:", err);
        }
      };
      loadHistory();
      window.addEventListener("cc_notif_history_updated", loadHistory);
      return () => window.removeEventListener("cc_notif_history_updated", loadHistory);
    }
  }, []);

  // Sync tasks when updated remotely (skip self-dispatched events to prevent double re-renders)
  useEffect(() => {
    const handleRemoteBriefUpdate = (e: any) => {
      if (e.detail?.source === "assignments_view") return;
      const { id, updates } = e.detail || {};
      if (!id || !updates) return;
      setBriefs(prev => prev.map(b => b.id === id ? { 
        ...b, 
        ...updates, 
        details: { ...(b.details || {}), ...(updates.details || {}) } 
      } : b));
      if (selectedBrief && selectedBrief.id === id) {
        setSelectedBrief(prev => prev ? { 
          ...prev, 
          ...updates, 
          details: { ...(prev.details || {}), ...(updates.details || {}) } 
        } : null);
      }
    };
    window.addEventListener("cc_briefs_updated", handleRemoteBriefUpdate);
    const handleRspTaskCreated = (e: any) => {
      const created = e?.detail as Brief | undefined;
      if (!created?.id) return;
      setBriefs(prev => (prev.some(b => b.id === created.id) ? prev : [...prev, created]));
    };
    window.addEventListener("cc_rsp_task_created", handleRspTaskCreated);
    window.addEventListener("cc_idc_task_created", handleRspTaskCreated);
    const handleAssigneesUpdated = () => {
      fetchData();
    };
    window.addEventListener("cc_assignees_updated", handleAssigneesUpdated);
    return () => {
      window.removeEventListener("cc_briefs_updated", handleRemoteBriefUpdate);
      window.removeEventListener("cc_rsp_task_created", handleRspTaskCreated);
      window.removeEventListener("cc_idc_task_created", handleRspTaskCreated);
      window.removeEventListener("cc_assignees_updated", handleAssigneesUpdated);
    };
  }, [selectedBrief]);

  // ทุกคนที่ login หรือเปิดหน้า task จะต้องเห็นมุมมอง All CC เสมอ เพื่อให้ตระหนักถึงภาพรวมงานของทีม

  // Listen to History Manager changes
  useEffect(() => {
    const updateHistoryState = () => {
      setCanUndo(globalHistoryManager.canUndo());
      setCanRedo(globalHistoryManager.canRedo());
      setUndoCount(globalHistoryManager.getUndoCount());
      setRedoCount(globalHistoryManager.getRedoCount());
    };

    updateHistoryState();
    const unsubscribe = globalHistoryManager.subscribe(updateHistoryState);
    return () => unsubscribe();
  }, []);

  const showToast = (message: string, type: "info" | "success" = "success") => {
    setActionToast({ message, type });
    setTimeout(() => {
      setActionToast(prev => (prev?.message === message ? null : prev));
    }, 3000);
  };

  const handleUndo = useCallback(async () => {
    if (!globalHistoryManager.canUndo()) return;
    try {
      const action = await globalHistoryManager.undo();
      if (action) {
        showToast(`↩ ย้อนกลับ: ${action.description}`);
      }
    } catch (err) {
      console.error("Undo error:", err);
    }
  }, []);

  const handleRedo = useCallback(async () => {
    if (!globalHistoryManager.canRedo()) return;
    try {
      const action = await globalHistoryManager.redo();
      if (action) {
        showToast(`↪ ไปข้างหน้า: ${action.description}`);
      }
    } catch (err) {
      console.error("Redo error:", err);
    }
  }, []);

  // Global Keyboard Shortcuts: Ctrl+Z (Undo) and Ctrl+Y / Ctrl+Shift+Z (Redo)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't intercept when typing in input, textarea, or contentEditable
      const target = e.target as HTMLElement;
      if (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable
      ) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        if (e.key.toLowerCase() === "z") {
          if (e.shiftKey) {
            // Ctrl+Shift+Z = Redo
            e.preventDefault();
            handleRedo();
          } else {
            // Ctrl+Z = Undo
            e.preventDefault();
            handleUndo();
          }
        } else if (e.key.toLowerCase() === "y") {
          // Ctrl+Y = Redo
          e.preventDefault();
          handleRedo();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleUndo, handleRedo]);

  useEffect(() => {
    fetchData();

    // Supabase Realtime channel for instantaneous multi-user syncing
    const channel = supabase
      .channel("public:assignments_view_realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "briefs" },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const newBrief = payload.new as Brief;
            if (newBrief.status !== "purged" && !newBrief.details?.is_permanently_deleted) {
              setBriefs((prev) => {
                if (prev.some((b) => b.id === newBrief.id)) return prev;
                return [...prev, newBrief];
              });
            }
          } else if (payload.eventType === "UPDATE") {
            const updated = payload.new as Brief;
            setBriefs((prev) => prev.map((b) => (b.id === updated.id ? { ...b, ...updated } : b)));
            setSelectedBrief((prev) => (prev && prev.id === updated.id ? { ...prev, ...updated } : prev));
          } else if (payload.eventType === "DELETE") {
            const deletedId = (payload.old as any).id;
            setBriefs((prev) => prev.filter((b) => b.id !== deletedId));
            setSelectedBrief((prev) => (prev && prev.id === deletedId ? null : prev));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // Check URL query param ?highlightId=... to automatically open selected brief
  useEffect(() => {
    if (typeof window !== "undefined" && briefs.length > 0) {
      const params = new URLSearchParams(window.location.search);
      const highlightId = params.get("highlightId");
      if (highlightId) {
        const found = briefs.find((b) => b.id === highlightId);
        if (found) {
          setSelectedBrief(found);
        }
      }
    }
  }, [briefs]);

  // Keep module-level SWR RAM cache warm whenever briefs or assignees update
  useEffect(() => {
    if (briefs.length > 0) _ramKanbanBriefsCache = briefs;
  }, [briefs]);
  useEffect(() => {
    if (assignees.length > 0) _ramKanbanAssigneesCache = assignees;
  }, [assignees]);

  const fetchData = async () => {
    const [briefsRes, assigneesRes, okrRes] = await Promise.all([
      supabase
        .from('briefs')
        .select('*')
        .neq('status', 'purged')
        .order('created_at', { ascending: true }),
      supabase.from('assignees').select('id, name, email, unit').eq('is_active', true),
      supabase.from('okr_settings').select('id, type, description').eq('is_active', true).not('description', 'like', 'CONFIG_%'),
    ]);

    const briefsData = briefsRes.data;
    if (briefsData) {
      const filtered = briefsData.filter(b => b.status !== 'purged' && !b.details?.is_permanently_deleted);
      _ramKanbanBriefsCache = filtered;
      setBriefs(filtered);
    }

    const operationalOnly = ensureCoreOperationalAssignees(assigneesRes.data || []);
    _ramKanbanAssigneesCache = operationalOnly;
    setAssignees(operationalOnly);
    if (briefsData) {
      updateGlobalBriefsStatsCache(briefsData, operationalOnly);
    }

    if (okrRes.data) setOkrs(okrRes.data);

    // Run non-destructive background integrity guard & RSP / IDC -> UNASSIGNED auto-reconciliation
    Promise.all([
      reconcileRspPressLogToUnassignedTasks(supabase),
      reconcileIdcRecordsToUnassignedTasks(supabase),
    ])
      .then(([rspReconciled, idcReconciled]) => {
        const reconciled = [...(rspReconciled || []), ...(idcReconciled || [])];
        if (reconciled.length > 0) {
          setBriefs((prev) => {
            const existingIds = new Set(prev.map((b) => b.id));
            const additions = reconciled.filter((b: any) => b?.id && !existingIds.has(b.id));
            return additions.length > 0 ? [...prev, ...additions] : prev;
          });
        }
      })
      .catch(() => {});
    runAutomatedDatabaseIntegrityHeal(supabase).catch(() => {});
  };

  const isViewer = typeof window !== "undefined" && localStorage.getItem("cc_user_role") === "viewer";
  const currentActor = getCurrentActor();
  const effectiveRole = typeof window !== "undefined" ? (localStorage.getItem("cc_user_role") || currentActor.role || "assignee") : currentActor.role;
  const isNamedJobOrAdmin = currentActor.email.toLowerCase().includes("adchanapong") || currentActor.name.includes("จ๊อบ");
  const isAdmin = effectiveRole === "admin" || (isNamedJobOrAdmin && effectiveRole !== "assignee" && effectiveRole !== "viewer");

  const toggleBatchSelectBrief = useCallback((briefId: string) => {
    setSelectedBatchIds((prev) =>
      prev.includes(briefId) ? prev.filter((id) => id !== briefId) : [...prev, briefId]
    );
  }, []);

  const selectedBatchSet = useMemo(() => new Set(selectedBatchIds), [selectedBatchIds]);
  const handleSelectCardStable = useCallback((b: Brief) => setSelectedBrief(b), []);
  const handleOpenQuickAssignStable = useCallback((id: string) => setQuickAssignBriefId(id), []);
  const handleOpenCompletedSurveyStable = useCallback((b: Brief) => setPendingCompletedBrief(b), []);

  const handleExecuteBatchUpdate = async () => {
    if (!isAdmin) {
      alert("เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถใช้โหมดจัดการกลุ่มงานได้");
      return;
    }
    if (selectedBatchIds.length === 0) {
      alert("กรุณาเลือกงานอย่างน้อย 1 งาน");
      return;
    }
    if (!batchStatus && batchAssigneeId === "__unchanged__" && !batchDeadline) {
      alert("กรุณาเลือกสิ่งที่ต้องการอัปเดตอย่างน้อย 1 อย่าง (สถานะ / ผู้รับผิดชอบ / กำหนดส่งใหม่)");
      return;
    }

    const updatesPayload: Record<string, any> = {};
    if (batchStatus) updatesPayload.status = batchStatus;
    if (batchAssigneeId !== "__unchanged__") {
      updatesPayload.assignee_id = batchAssigneeId === "__unassigned__" ? null : batchAssigneeId;
      const foundMember = assignees.find((a) => a.id === batchAssigneeId);
      if (foundMember) updatesPayload.assignee_name = foundMember.name;
    }
    if (batchDeadline) updatesPayload.deadline = batchDeadline;

    const ok = confirm(
      `ยืนยันอัปเดตงานที่เลือกพร้อมกัน จำนวน ${selectedBatchIds.length} งาน หรือไม่?`
    );
    if (!ok) return;

    setIsBatchSaving(true);
    try {
      const res = await callServerAdminAction<{
        updatedCount: number;
        updatedRows: Brief[];
      }>("batch_update_briefs", {
        briefIds: selectedBatchIds,
        updates: updatesPayload,
      });

      if (!res.success) {
        alert(`❌ ไม่สามารถอัปเดตกลุ่มงานได้: ${res.error}`);
        return;
      }

      if (Array.isArray(res.updatedRows) && res.updatedRows.length > 0) {
        const updatedMap = new Map(res.updatedRows.map((r) => [r.id, r]));
        setBriefs((prev) =>
          prev.map((b) => (updatedMap.has(b.id) ? { ...b, ...updatedMap.get(b.id)! } : b))
        );
      }

      showToast(`✅ อัปเดตกลุ่มงานสำเร็จ ${res.updatedCount} งาน`);
      setSelectedBatchIds([]);
      setBatchStatus("");
      setBatchAssigneeId("__unchanged__");
      setBatchDeadline("");
    } catch (err: any) {
      alert(`เกิดข้อผิดพลาด: ${err?.message || "กรุณาลองใหม่อีกครั้ง"}`);
    } finally {
      setIsBatchSaving(false);
    }
  };

  const updateFieldInternal = async (id: string, updates: any) => {
    if (isViewer) {
      alert("โหมดผู้เข้าชม (Viewer Mode): คุณมีสิทธิ์อ่านอย่างเดียว ไม่สามารถแก้ไขข้อมูลได้");
      return;
    }
    const brief = briefs.find(b => b.id === id);
    if (updates.deadline) {
      const curDetails = updates.details || brief?.details || {};
      updates.details = {
        ...curDetails,
        deadline: updates.deadline,
        target_deadline: updates.deadline,
      };
    }

    // If moving between columns via dropdown/modal (without explicit drag kanban_order),
    // clear stale kanban_order so the transitioned card lands at #1 at the top of its destination column.
    const isExplicitDragRank = Boolean(updates.details && Object.prototype.hasOwnProperty.call(updates.details, "kanban_order"));
    const isColumnTransition =
      brief &&
      !isExplicitDragRank &&
      ((updates.status !== undefined && updates.status !== brief.status) ||
        (updates.assignee_id !== undefined && Boolean(updates.assignee_id) !== Boolean(brief.assignee_id)));

    // Feature 2: Append revision snapshot before mutating key fields
    if (brief) {
      const revHistory = appendTaskRevisionSnapshot(brief, updates, currentActor.name);
      const nextDetails = {
        ...(updates.details || brief.details || {}),
        revision_history: revHistory,
      };
      if (isColumnTransition) {
        delete nextDetails.kanban_order;
      }
      updates.details = nextDetails;
    }

    // Enforce Ironclad Write-Time Integrity whenever details or decision_maker is updated
    if (brief && (updates.details || updates.decision_maker)) {
      const canonical = enforceCanonicalBriefIntegrity({
        unit: updates.unit || brief.unit,
        project_name: updates.project_name || brief.project_name,
        decision_maker: updates.decision_maker !== undefined ? updates.decision_maker : brief.decision_maker,
        okr_links: updates.okr_links || brief.okr_links,
        details: updates.details || brief.details,
      });
      updates.details = canonical.details;
      updates.okr_links = canonical.okr_links;
      if (updates.decision_maker !== undefined) {
        updates.decision_maker = canonical.decision_maker;
      }
    }

    // Instant 0ms Optimistic UI commit — never block clicks or drags on network RTT
    setBriefs(prev => prev.map(b => b.id === id ? { ...b, ...updates } : b));
    if (selectedBrief && selectedBrief.id === id) {
      setSelectedBrief(prev => prev ? { ...prev, ...updates } : null);
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("cc_briefs_updated", { detail: { id, updates, source: "assignments_view" } }));
      window.dispatchEvent(new CustomEvent("cc_tasks_updated"));
    }

    // Persist to Supabase & localStorage action-plan cache asynchronously in background
    void (async () => {
      try {
        const { error } = await supabase.from('briefs').update(updates).eq('id', id);
        if (error) {
          console.error("Failed to save brief update to Supabase:", error);
        }
      } catch (err) {
        console.error("Network error saving brief update:", err);
      }

      if (typeof window !== "undefined" && (updates.deadline || updates.status || updates.project_name)) {
        try {
          const savedPlans = localStorage.getItem("cc_team_action_plan_v2_fy70");
          if (savedPlans) {
            const parsed = JSON.parse(savedPlans);
            if (Array.isArray(parsed)) {
              let planChanged = false;
              const updatedPlans = parsed.map((p: any) => {
                if (p.briefId === id || p.id === `cc-pm-${id}` || p.id === id) {
                  planChanged = true;
                  return {
                    ...p,
                    endDate: updates.deadline ? String(updates.deadline).split("T")[0].split(" ")[0] : p.endDate,
                    status: updates.status || p.status,
                    title: updates.project_name || p.title,
                  };
                }
                return p;
              });
              if (planChanged) {
                localStorage.setItem("cc_team_action_plan_v2_fy70", JSON.stringify(updatedPlans));
                localStorage.setItem("cc_team_action_plan_v1", JSON.stringify(updatedPlans));
              }
            }
          }
        } catch {}
      }

      // Audit Log for Activity Trail (ISO 9001:2015)
      try {
        const actor = getCurrentActor();
        const taskCode = brief?.details?.task_code || getTaskCode(brief?.unit || 'internal', id);
        let action: any = "TASK_EDIT";
        if (updates.status && updates.status !== brief?.status) {
          action = "STATUS_CHANGE";
        } else if (updates.assignee_id && updates.assignee_id !== brief?.assignee_id) {
          action = "ASSIGNEE_CHANGE";
        } else if (updates.deadline && updates.deadline !== brief?.deadline) {
          action = "DEADLINE_CHANGE";
        }
        logActivity({
          action,
          task_id: id,
          task_code: taskCode,
          project_name: brief?.project_name,
          actor_name: actor.name,
          actor_email: actor.email,
          actor_role: actor.role,
          details: {
            updates,
            previous: {
              status: brief?.status,
              assignee_id: brief?.assignee_id,
              deadline: brief?.deadline,
            },
          },
        });
      } catch {}
    })();
  };

  const updateField = async (
    id: string,
    field: string,
    value: any,
    recordHistory: boolean = true,
    bypassRevertCheck: boolean = false,
    reason?: string
  ) => {
    if (isViewer) {
      alert("โหมดผู้เข้าชม (Viewer Mode): คุณมีสิทธิ์อ่านอย่างเดียว ไม่สามารถแก้ไขหรือเปลี่ยนสถานะงานได้");
      return;
    }
    const brief = briefs.find(b => b.id === id);
    if (!brief) return;

    // Atomic multi-field update for Team Alpha / Beta Squad Assignment (Header + Supporters + Admin %)
    if (field === '__batch__' && value && typeof value === 'object') {
      const now = new Date().toISOString();
      const prevAssigneeId = brief.assignee_id || null;
      const prevStatus = brief.status;
      const prevDetails = { ...(brief.details || {}) };

      const nextDetails = { ...(prevDetails), ...(value.details || {}) };
      const hasAssigneeUpdate = Object.prototype.hasOwnProperty.call(value, 'assignee_id');
      const nextAssigneeId = hasAssigneeUpdate ? (value.assignee_id || null) : prevAssigneeId;

      if (hasAssigneeUpdate) {
        if (nextAssigneeId) {
          if (!nextDetails.assigned_at) {
            nextDetails.assigned_at = now;
          }
        } else {
          delete nextDetails.assigned_at;
        }
      }

      const batchUpdates: Record<string, any> = {
        ...value,
        ...(hasAssigneeUpdate ? { assignee_id: nextAssigneeId } : {}),
        details: nextDetails,
      };

      if (recordHistory) {
        globalHistoryManager.push({
          id: Math.random().toString(36).substring(2, 9),
          type: 'CHANGE_ASSIGNEE',
          description: `ตั้งค่าทีมรับผิดชอบ "${brief.project_name}"`,
          briefId: id,
          timestamp: Date.now(),
          undo: async () => {
            await updateFieldInternal(id, {
              assignee_id: prevAssigneeId,
              status: prevStatus,
              details: prevDetails,
            });
          },
          redo: async () => {
            await updateFieldInternal(id, batchUpdates);
          },
        });
      }

      await updateFieldInternal(id, batchUpdates);

      if (hasAssigneeUpdate && nextAssigneeId !== prevAssigneeId && nextAssigneeId) {
        const assignee = assignees.find(a => a.id === nextAssigneeId);
        const sq = nextDetails.assigned_squad;
        const sqTag = sq === 'alpha' ? 'ทีม Alpha • ' : sq === 'beta' ? 'ทีม Beta • ' : sq === 'central' ? 'ทีม Delta • ' : '';
        if (assignee) {
          showToast(
            !prevAssigneeId
              ? `⚡ มอบหมายงาน "${brief.project_name}" ให้ ${sqTag}Header: ${assignee.name}`
              : `🔄 อัปเดต ${sqTag}Header "${brief.project_name}" เป็น ${assignee.name}`,
            "success"
          );
        }
      }
      return;
    }

    // Enforce valid status transition workflow rules
    if (field === 'status') {
      const currentStatus = brief.status || 'pending';
      if (currentStatus === value) return;

      // Check if this is reverting / moving backwards
      const isRevert =
        (currentStatus === 'completed' && value !== 'completed') ||
        (currentStatus === 'in_progress' && value === 'pending') ||
        (currentStatus === 'in_progress' && value === 'cancelled') ||
        (currentStatus === 'cancelled' && (value === 'pending' || value === 'in_progress'));

      if (isRevert && !bypassRevertCheck) {
        setRevertReason("");
        setRevertConfirmData({
          brief,
          targetStatus: value,
          currentStatus
        });
        return;
      }

      // 1. From 'pending' to unassigned
      if (currentStatus === 'pending') {
        if (value === 'unassigned') {
          updateField(brief.id, 'assignee_id', '');
          updateField(brief.id, 'status', 'pending');
          showToast(`ย้าย "${brief.project_name}" ไปที่ UNASSIGNED (รอมอบหมาย)`, "info");
          return;
        }
      }

      // 2. Intercept in_progress transition to require draft email modal (if not skipped)
      if (value === 'in_progress' && !bypassRevertCheck) {
        if (!shouldSkipEmailForInProgress(brief)) {
          setPendingInProgressBrief(brief);
          return;
        }
      }

      // 3. Intercept completed transition to require delivery & survey draft email modal (if not skipped)
      if (value === 'completed' && !bypassRevertCheck) {
        if (!shouldSkipEmailForCompleted(brief)) {
          setPendingCompletedBrief(brief);
          return;
        }
      }
    }

    const previousValue = (brief as any)[field];
    const previousInProgressAt = brief.in_progress_at;
    const previousCompletedAt = brief.completed_at;

    const now = new Date().toISOString();
    let updates: any = { [field]: value };
    
    // Auto-set timestamps for status changes
    if (field === 'status') {
      if (value === 'in_progress' && !brief.in_progress_at) updates.in_progress_at = now;
      if (value === 'completed' || value === 'cancelled') updates.completed_at = now;
      if (value === 'completed' && isQuotationTask(brief)) {
        const details = { ...(updates.details || brief.details || {}) };
        details.survey_status = 'declined';
        details.skip_survey = true;
        details.no_evaluation_needed = true;
        details.satisfaction_survey_completed = true;
        updates.details = details;
      }
      if (reason) {
        const details = { ...(updates.details || brief.details || {}) };
        details.status_revert_reason = reason;
        details.status_reverted_at = now;
        updates.details = details;
      }
    } else if (field === 'assignee_id') {
      const details = { ...(brief.details || {}) };
      if (value) {
        if (!details.assigned_at) {
          details.assigned_at = now;
        }
      } else {
        delete details.assigned_at;
      }
      updates.details = details;
    }

    // Record into HistoryManager (supports 50 operations)
    if (recordHistory && previousValue !== value) {
      const description = field === 'status'
        ? `ย้าย "${brief.project_name}" ไป ${value}${reason ? ` (เหตุผล: ${reason})` : ''}`
        : field === 'assignee_id'
        ? `เปลี่ยนผู้รับผิดชอบ "${brief.project_name}"`
        : `แก้ไข ${field} ของ "${brief.project_name}"`;

      globalHistoryManager.push({
        id: Math.random().toString(36).substring(2, 9),
        type: field === 'status' ? 'MOVE_STATUS' : field === 'assignee_id' ? 'CHANGE_ASSIGNEE' : 'UPDATE_FIELD',
        description,
        briefId: id,
        timestamp: Date.now(),
        undo: async () => {
          let undoUpdates: any = { [field]: previousValue };
          if (field === 'status') {
            undoUpdates.in_progress_at = previousInProgressAt;
            undoUpdates.completed_at = previousCompletedAt;
          }
          await updateFieldInternal(id, undoUpdates);
        },
        redo: async () => {
          await updateFieldInternal(id, updates);
        }
      });
    }

    await updateFieldInternal(id, updates);

    // Provide immediate feedback for internal tasks that skip emails
    if (field === 'status') {
      if (value === 'in_progress' && shouldInternalTaskSkipEmail(brief, 'in_progress')) {
        showToast(`⚡ เริ่มงาน "${brief.project_name}" (บันทึกข้อมูลงานภายใน ไม่ต้องส่งอีเมล)`);
      } else if (value === 'completed' && shouldInternalTaskSkipEmail(brief, 'completed')) {
        showToast(`✅ ส่งมอบงาน "${brief.project_name}" (บันทึกข้อมูลงานภายใน ไม่ต้องส่งอีเมล)`);
      }
    }

    // If status changed to completed or assignee changed, notify API (Only if not skipped internal task)
    if (field === 'status' && value === 'completed') {
      if (!shouldInternalTaskSkipEmail(brief, 'completed')) {
        const assignee = assignees.find(a => a.id === brief?.assignee_id);
        fetch('/api/notify', { 
          method: 'POST', 
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            action: 'task_completed', 
            briefId: brief.id, 
            assigneeId: brief?.assignee_id,
            projectName: brief.project_name,
            assigneeName: assignee?.name || 'ทีม CC',
            requesterEmail: brief.requester_email,
            requesterName: brief.coordinator_nickname
          }) 
        }).catch(console.error);
      }
    }
    else if (field === 'assignee_id' && value) {
      const assignee = assignees.find(a => a.id === value);
      if (assignee) {
        const isFromUnassigned = !previousValue || previousValue === '' || previousValue === 'unassigned';
        showToast(
          isFromUnassigned
            ? `⚡ มอบหมายงาน "${brief.project_name}" ให้ ${assignee.name} (ย้ายเข้า TO-DO LIST เรียบร้อย)`
            : `🔄 เปลี่ยนผู้รับผิดชอบ "${brief.project_name}" เป็น ${assignee.name}`,
          "success"
        );
      }
    }
  };

  // --- CONFIRM IN-PROGRESS EMAIL DISPATCH ---
  const handleConfirmInProgressEmail = async (emailData: { to: string; cc: string[]; subject: string; body: string; from?: string; senderName?: string; assigneeId?: string }) => {
    if (!pendingInProgressBrief) return;
    const b = pendingInProgressBrief;
    const taskCode = getTaskCode(b.unit, b.id);
    const now = new Date().toISOString();
    const targetAssigneeId = emailData.assigneeId || b.assignee_id;
    const assignee = assignees.find(a => a.id === targetAssigneeId);

    // 1. Update brief in Supabase & local state
    const updates: any = {
      status: 'in_progress',
      assignee_id: targetAssigneeId,
      in_progress_at: b.in_progress_at || now,
      requester_email: emailData.to || b.requester_email,
    };

    // Push to history stack
    globalHistoryManager.push({
      id: Math.random().toString(36).substring(2, 9),
      type: 'MOVE_STATUS',
      description: `เริ่มงาน "${b.project_name}" (In Progress)`,
      briefId: b.id,
      timestamp: Date.now(),
      undo: async () => {
        await updateFieldInternal(b.id, { status: b.status, in_progress_at: b.in_progress_at });
      },
      redo: async () => {
        await updateFieldInternal(b.id, updates);
      }
    });

    await updateFieldInternal(b.id, updates);

    // 2. Dispatch email & LINE alert via /api/notify
    try {
      await fetch('/api/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'kickoff_in_progress_email',
          briefId: b.id,
          taskCode,
          projectName: b.project_name,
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

    showToast(`⚡ เริ่มงาน "${b.project_name}" สำเร็จ! เปิดร่างอีเมลใน Gmail เรียบร้อยแล้ว (กรุณากด Send ในแท็บ Gmail เพื่อส่งจริง)`);
    setPendingInProgressBrief(null);
  };

  // --- CANCEL IN-PROGRESS (STAY AT PENDING) ---
  const handleCancelInProgress = () => {
    if (pendingInProgressBrief) {
      showToast(`งาน "${pendingInProgressBrief.project_name}" ยังคงอยู่ที่สถานะ Pending (รอทำ)`, "info");
    }
    setPendingInProgressBrief(null);
  };

  // --- CONFIRM COMPLETED EMAIL & SURVEY DISPATCH ---
  const handleConfirmCompletedEmail = async (emailData: {
    to: string;
    cc: string[];
    subject: string;
    body: string;
    from?: string;
    senderName?: string;
    assigneeId?: string;
  }) => {
    if (!pendingCompletedBrief) return;
    const b = pendingCompletedBrief;
    const taskCode = getTaskCode(b.unit, b.id);
    const now = new Date().toISOString();

    const existingDetails = b.details || {};
    const updatedDetails = {
      ...existingDetails,
      survey_status: existingDetails.survey_status || "sent",
      // Never inject fake 85.0 fallback - only preserve real survey rates if already evaluated
      ...(existingDetails.satisfaction_scores?.averagePercent ? { satisfaction_rate: existingDetails.satisfaction_scores.averagePercent } : {}),
    };

    const targetAssigneeId = emailData.assigneeId || b.assignee_id;
    const updates: any = {
      status: "completed",
      completed_at: b.completed_at || now,
      assignee_id: targetAssigneeId,
      requester_email: emailData.to || b.requester_email,
      details: updatedDetails,
    };

    // Push to history stack
    globalHistoryManager.push({
      id: Math.random().toString(36).substring(2, 9),
      type: "MOVE_STATUS",
      description: `ส่งมอบงาน "${b.project_name}" (Completed)`,
      briefId: b.id,
      timestamp: Date.now(),
      undo: async () => {
        await updateFieldInternal(b.id, {
          status: b.status,
          completed_at: b.completed_at,
          details: existingDetails,
        });
      },
      redo: async () => {
        await updateFieldInternal(b.id, updates);
      },
    });

    await updateFieldInternal(b.id, updates);

    // Dispatch completion & survey alert via /api/notify
    try {
      await fetch("/api/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "task_completed",
          briefId: b.id,
          taskCode,
          projectName: b.project_name,
          unit: b.unit,
          assigneeId: targetAssigneeId,
          requesterEmail: emailData.to,
          assigneeName:
            assignees.find((a) => a.id === targetAssigneeId)?.name || "ทีม CC",
          requesterName: b.coordinator_nickname,
        }),
      });
    } catch (err) {
      console.error("Failed to notify completed email:", err);
    }

    showToast(
      `⚡ ส่งมอบงาน "${b.project_name}" สำเร็จ! เปิดร่างอีเมลแบบประเมินใน Gmail เรียบร้อยแล้ว (กรุณากด Send ในแท็บ Gmail เพื่อส่งจริง)`
    );
    setPendingCompletedBrief(null);
  };

  // --- CANCEL COMPLETED (STAY AT IN-PROGRESS) ---
  const handleCancelCompleted = () => {
    if (pendingCompletedBrief) {
      showToast(
        `งาน "${pendingCompletedBrief.project_name}" ยังคงอยู่ที่สถานะ In Progress`,
        "info"
      );
    }
    setPendingCompletedBrief(null);
  };

  // --- CONFIRM STATUS REVERT (MOVE BACKWARDS) ---
  const handleConfirmRevertStatus = async () => {
    if (!revertConfirmData) return;
    const { brief, targetStatus } = revertConfirmData;
    const reasonToSave = revertReason.trim();
    setRevertConfirmData(null);

    await updateField(brief.id, 'status', targetStatus, true, true, reasonToSave);
    showToast(
      `⚠️ เลื่อนเปลี่ยนสถานะงาน "${brief.project_name}" เป็น ${targetStatus.toUpperCase()} สำเร็จ (กรุณาแจ้ง PM และหัวหน้าทีม)`,
      "info"
    );
  };

  const formatDate = useCallback((dateString: string) => {
    if (!dateString) return "No deadline";
    return formatShortThaiDateFast(dateString);
  }, []);

  // --- DRAG AND DROP HANDLERS (60-120fps Zero-Thrash Ref-Gated) ---
  const handleDragStart = useCallback((e: React.DragEvent, id: string) => {
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", id);
    draggedBriefIdRef.current = id;
    requestAnimationFrame(() => {
      setDraggedBriefId(id);
    });
  }, []);

  const handleDragEnd = useCallback(() => {
    draggedBriefIdRef.current = null;
    lastDragStateRef.current = { colId: null, briefId: null, pos: null };
    setDraggedBriefId(null);
    setDragOverColId(null);
    setDragOverBriefId(null);
    setDropPosition(null);
  }, []);

  const handleColumnDragOver = useCallback((e: React.DragEvent, colId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (lastDragStateRef.current.colId !== colId) {
      lastDragStateRef.current.colId = colId;
      setDragOverColId(colId);
    }
  }, []);

  const handleColumnDragLeave = useCallback((e: React.DragEvent, colId: string) => {
    const related = e.relatedTarget as HTMLElement | null;
    if (!related || !e.currentTarget.contains(related)) {
      if (lastDragStateRef.current.colId === colId) {
        lastDragStateRef.current = { colId: null, briefId: null, pos: null };
        setDragOverColId(null);
        setDragOverBriefId(null);
        setDropPosition(null);
      }
    }
  }, []);

  const handleCardDragOver = useCallback((e: React.DragEvent, targetBriefId: string, colId: string) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    if (draggedBriefIdRef.current === targetBriefId) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    const pos: "before" | "after" = e.clientY < midY ? "before" : "after";

    const last = lastDragStateRef.current;
    if (last.colId === colId && last.briefId === targetBriefId && last.pos === pos) {
      return;
    }

    lastDragStateRef.current = { colId, briefId: targetBriefId, pos };
    setDragOverColId((prev) => (prev === colId ? prev : colId));
    setDragOverBriefId((prev) => (prev === targetBriefId ? prev : targetBriefId));
    setDropPosition((prev) => (prev === pos ? prev : pos));
  }, []);

  const handleDrop = async (
    e: React.DragEvent,
    columnId: string,
    targetBriefId?: string | null,
    position?: "before" | "after" | null
  ) => {
    e.preventDefault();
    e.stopPropagation();

    const activeDraggedId = draggedBriefId || draggedBriefIdRef.current;
    draggedBriefIdRef.current = null;
    lastDragStateRef.current = { colId: null, briefId: null, pos: null };
    setDraggedBriefId(null);
    setDragOverColId(null);
    setDragOverBriefId(null);
    setDropPosition(null);

    if (isViewer) {
      alert("โหมดผู้เข้าชม (Viewer Mode): คุณมีสิทธิ์อ่านอย่างเดียว ไม่สามารถเปลี่ยนสถานะงานได้");
      return;
    }
    if (!activeDraggedId) return;

    const brief = briefs.find(b => b.id === activeDraggedId);
    if (!brief) return;

    if (columnId === 'pending' && !brief.assignee_id) {
      setSelectedBrief(brief);
      showToast(`กรุณากำหนดผู้รับผิดชอบงาน "${brief.project_name}" เพื่อย้ายเข้า TO-DO LIST (รอทำ)`, "info");
      return;
    }

    // Determine target status and assignee
    const currentStatus = brief.status || 'pending';
    let newStatus = columnId;
    let newAssigneeId = brief.assignee_id;
    if (columnId === 'unassigned') {
      newAssigneeId = null;
      newStatus = 'pending';
      showToast(`ย้าย "${brief.project_name}" ไปที่ UNASSIGNED (รอมอบหมาย)`, "info");
    }

    // 1. Check if this is reverting / moving backwards
    const isRevert =
      (currentStatus === 'completed' && columnId !== 'completed') ||
      (currentStatus === 'in_progress' && columnId === 'pending') ||
      (currentStatus === 'in_progress' && columnId === 'unassigned') ||
      (currentStatus === 'in_progress' && columnId === 'cancelled') ||
      (currentStatus === 'cancelled' && (columnId === 'pending' || columnId === 'in_progress'));

    if (isRevert) {
      setRevertReason("");
      setRevertConfirmData({
        brief,
        targetStatus: columnId === 'unassigned' ? 'pending' : columnId,
        currentStatus
      });
      return;
    }

    // 2. Intercept in_progress transition to require draft email modal (if not skipped)
    if (columnId === 'in_progress' && currentStatus !== 'in_progress') {
      if (!shouldSkipEmailForInProgress(brief)) {
        setPendingInProgressBrief({
          ...brief,
          assignee_id: newAssigneeId || brief.assignee_id,
        });
        return;
      }
    }

    // 3. Intercept completed transition to require delivery & survey draft email modal (if not skipped)
    if (columnId === 'completed' && currentStatus !== 'completed') {
      if (!shouldSkipEmailForCompleted(brief)) {
        setPendingCompletedBrief({
          ...brief,
          assignee_id: newAssigneeId || brief.assignee_id,
        });
        return;
      }
    }

    // Compute reordering in destination column
    const colBriefs = getColumnBriefs(columnId).filter(b => b.id !== activeDraggedId);
    let targetIndex = colBriefs.length;

    if (targetBriefId) {
      const idx = colBriefs.findIndex(b => b.id === targetBriefId);
      if (idx !== -1) {
        targetIndex = position === "before" ? idx : idx + 1;
      }
    }

    const updatedColBriefs = [...colBriefs];
    updatedColBriefs.splice(targetIndex, 0, { ...brief, status: newStatus, assignee_id: newAssigneeId });

    // Assign integer ranks (10, 20, 30, ...)
    const rankMap = new Map<string, number>();
    updatedColBriefs.forEach((b, idx) => {
      rankMap.set(b.id, (idx + 1) * 10);
    });

    const targetRank = rankMap.get(activeDraggedId) || 10;
    const curDetails = brief.details || {};
    const updatedDetails = {
      ...curDetails,
      kanban_order: targetRank
    };

    const updates: any = {
      status: newStatus,
      assignee_id: newAssigneeId,
      details: updatedDetails
    };

    const now = new Date().toISOString();
    if (newStatus === 'in_progress' && !brief.in_progress_at) updates.in_progress_at = now;
    if ((newStatus === 'completed' || newStatus === 'cancelled') && !brief.completed_at) updates.completed_at = now;

    // Optimistically update all reordered briefs in state
    setBriefs(prev => prev.map(b => {
      if (b.id === activeDraggedId) {
        return { ...b, ...updates };
      }
      if (rankMap.has(b.id)) {
        return {
          ...b,
          details: { ...(b.details || {}), kanban_order: rankMap.get(b.id)! }
        };
      }
      return b;
    }));

    // Record history
    globalHistoryManager.push({
      id: Math.random().toString(36).substring(2, 9),
      type: 'MOVE_STATUS',
      description: `ย้าย "${brief.project_name}" ไป ${columnId}`,
      briefId: activeDraggedId,
      timestamp: Date.now(),
      undo: async () => {
        await updateFieldInternal(activeDraggedId, { status: brief.status, assignee_id: brief.assignee_id, details: brief.details });
      },
      redo: async () => {
        await updateFieldInternal(activeDraggedId, updates);
      }
    });

    void updateFieldInternal(activeDraggedId, updates);

    // Provide user feedback for tasks that skip email or move to pending
    if (newStatus === 'in_progress' && currentStatus !== 'in_progress') {
      showToast(`⚡ เริ่มงาน "${brief.project_name}" (บันทึกข้อมูลงานภายใน ไม่ต้องส่งอีเมล)`);
    } else if (newStatus === 'completed' && currentStatus !== 'completed') {
      showToast(`✅ ส่งมอบงาน "${brief.project_name}" (บันทึกข้อมูลงานภายใน ไม่ต้องส่งอีเมล)`);
    } else if (newStatus === 'pending' && columnId !== 'unassigned' && currentStatus !== 'pending') {
      showToast(`⏳ ย้าย "${brief.project_name}" ไป TO-DO LIST (รอทำ)`, "info");
    }

    // Save siblings rank updates to Supabase asynchronously in parallel without blocking main thread
    void Promise.all(
      updatedColBriefs
        .filter((b) => b.id !== activeDraggedId && b.details?.kanban_order !== rankMap.get(b.id))
        .map((b) => {
          const siblingDetails = { ...(b.details || {}), kanban_order: rankMap.get(b.id)! };
          return supabase.from('briefs').update({ details: siblingDetails }).eq('id', b.id);
        })
    ).catch((err) => {
      console.error("Failed to persist sibling ranks:", err);
    });
  };

  // --- SOFT DELETE TO TRASH (WITH CONFIRMATION & 50-STEP UNDO) ---
  const handleDeleteTask = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!isAdmin) {
      alert("เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถลบงานลงถังขยะได้ (Assignee ไม่มีสิทธิ์ลบงาน)");
      return;
    }
    const brief = briefs.find(b => b.id === id);
    if (!brief) return;

    const code = brief.details?.task_code || getTaskCode(brief.unit || "internal", id);
    if (
      !confirm(
        `คุณต้องการย้ายงาน "${code}: ${brief.project_name}" ลงถังขยะใช่หรือไม่?\n(งานที่ย้ายลงถังขยะสามารถกดกู้คืนได้ทุกเมื่อ)`
      )
    ) {
      return;
    }

    const previousDetails = { ...(brief.details || {}) };
    const newDetails = {
      ...previousDetails,
      is_deleted: true,
      deleted_at: new Date().toISOString(),
      previous_status: brief.status
    };

    // Push action to history stack
    globalHistoryManager.push({
      id: Math.random().toString(36).substring(2, 9),
      type: 'DELETE_TO_TRASH',
      description: `ย้าย "${brief.project_name}" ลงถังขยะ`,
      briefId: id,
      timestamp: Date.now(),
      undo: async () => {
        await updateFieldInternal(id, { details: previousDetails });
      },
      redo: async () => {
        await updateFieldInternal(id, { details: newDetails });
      }
    });

    await updateFieldInternal(id, { details: newDetails });
    showToast(`🗑️ ย้าย "${brief.project_name}" ลงถังขยะแล้ว (สามารถกดกู้คืนได้)`);
  };

  // --- RESTORE FROM TRASH (WITH UNDO) ---
  const handleRestoreTask = async (id: string) => {
    if (!isAdmin) {
      alert("เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถกู้คืนงานจากถังขยะได้");
      return;
    }
    const brief = briefs.find(b => b.id === id);
    if (!brief) return;

    const previousDetails = { ...(brief.details || {}) };
    const cleanDetails = { ...previousDetails };
    delete cleanDetails.is_deleted;
    delete cleanDetails.deleted_at;
    delete cleanDetails.previous_status;

    globalHistoryManager.push({
      id: Math.random().toString(36).substring(2, 9),
      type: 'RESTORE_FROM_TRASH',
      description: `กู้คืน "${brief.project_name}" กลับมาบอร์ด`,
      briefId: id,
      timestamp: Date.now(),
      undo: async () => {
        await updateFieldInternal(id, { details: previousDetails });
      },
      redo: async () => {
        await updateFieldInternal(id, { details: cleanDetails });
      }
    });

    await updateFieldInternal(id, { details: cleanDetails });
    showToast(` กู้คืน "${brief.project_name}" กลับสู่บอร์ดแล้ว`);
  };

  // --- PERMANENT DELETE ---
  const handlePermanentDelete = async (id: string) => {
    if (!isAdmin) {
      alert("เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถลบงานออกจากระบบอย่างถาวรได้");
      return;
    }
    const target = briefs.find(b => b.id === id);
    setBriefs(prev => prev.filter(b => b.id !== id));
    await supabase.from('briefs').update({
      status: 'purged',
      details: {
        ...(target?.details || {}),
        is_deleted: false,
        is_permanently_deleted: true,
        purged_at: new Date().toISOString()
      }
    }).eq('id', id);

    try {
      const actor = getCurrentActor();
      logActivity({
        action: "TASK_PURGE",
        task_id: id,
        task_code: target?.details?.task_code || getTaskCode(target?.unit || 'internal', id),
        project_name: target?.project_name,
        actor_name: actor.name,
        actor_email: actor.email,
        actor_role: actor.role,
        details: { project_name: target?.project_name, unit: target?.unit }
      });
    } catch {}

    showToast(`ลบงานออกจากระบบอย่างถาวรแล้ว`, "info");
  };

  // --- EMPTY TRASH ---
  const handleEmptyTrash = async () => {
    if (!isAdmin) {
      alert("เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถล้างถังขยะได้");
      return;
    }
    const trashedBriefsToPurge = briefs.filter(b => b.details?.is_deleted && b.status !== 'purged');
    if (trashedBriefsToPurge.length === 0) return;

    const trashedIds = trashedBriefsToPurge.map(b => b.id);
    setBriefs(prev => prev.filter(b => !trashedIds.includes(b.id)));
    for (let i = 0; i < trashedBriefsToPurge.length; i += 20) {
      const chunk = trashedBriefsToPurge.slice(i, i + 20);
      await Promise.all(chunk.map(b => 
        supabase.from('briefs').update({
          status: 'purged',
          details: {
            ...(b.details || {}),
            is_deleted: false,
            is_permanently_deleted: true,
            purged_at: new Date().toISOString()
          }
        }).eq('id', b.id)
      ));
    }

    try {
      const actor = getCurrentActor();
      logActivity({
        action: "TASK_PURGE",
        actor_name: actor.name,
        actor_email: actor.email,
        actor_role: actor.role,
        details: { purged_count: trashedIds.length, purged_ids: trashedIds }
      });
    } catch {}

    showToast(`ล้างถังขยะเรียบร้อยแล้ว (${trashedIds.length} รายการ)`, "info");
  };

  // --- DUPLICATE TASK (WITH UNDO) ---
  const handleDuplicateTask = async (e: React.MouseEvent, brief: Brief) => {
    e.stopPropagation();
    if (!isAdmin) {
      alert("เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถคัดลอก (Copy / Duplicate) Task ได้ (Assignee ไม่มีสิทธิ์คัดลอกงาน)");
      return;
    }
    const { id, created_at, ...rest } = brief;
    rest.project_name = `${rest.project_name} (Copy)`;
    // Ensure duplicate is active
    if (rest.details?.is_deleted) {
      const cleanDetails = { ...rest.details };
      delete cleanDetails.is_deleted;
      delete cleanDetails.deleted_at;
      rest.details = cleanDetails;
    }

    // Assign new guaranteed forward-only sequential task code for duplicate task in FY70
    const dupPrefix = getUnitPrefix(brief.unit, brief.details?.category);
    const newDupCode = await generateNextTaskCode(dupPrefix);
    rest.details = { ...(rest.details || {}), task_code: newDupCode };

    const { data, error } = await supabase.from('briefs').insert([rest]).select();
    if (data && data.length > 0) {
      const newBrief = data[0];
      setBriefs(prev => [...prev, newBrief]);

      // Push to history stack
      globalHistoryManager.push({
        id: Math.random().toString(36).substring(2, 9),
        type: 'DUPLICATE_TASK',
        description: `สร้างสำเนางาน "${newBrief.project_name}"`,
        briefId: newBrief.id,
        timestamp: Date.now(),
        undo: async () => {
          await supabase.from('briefs').delete().eq('id', newBrief.id);
          setBriefs(prev => prev.filter(b => b.id !== newBrief.id));
        },
        redo: async () => {
          const { data: reInserted } = await supabase.from('briefs').insert([newBrief]).select();
          if (reInserted && reInserted.length > 0) {
            setBriefs(prev => [...prev, reInserted[0]]);
          }
        }
      });

      showToast(` คัดลอกงาน "${newBrief.project_name}" สำเร็จ (${newDupCode})`);
    }
  };

  // O(1) Memoized Task Code Map — eliminates O(N^2 log N) linear scan + sort on every render frame!
  const taskCodeMap = useMemo(() => {
    const map = new Map<string, string>();
    for (let i = 0; i < briefs.length; i++) {
      const b = briefs[i];
      if (b.details?.task_code) {
        map.set(b.id, b.details.task_code);
      } else {
        map.set(b.id, resolveTaskCode(b, briefs));
      }
    }
    return map;
  }, [briefs]);

  const getTaskCode = useCallback(
    (unit: string, id: string) => {
      const hit = taskCodeMap.get(id);
      if (hit) return hit;
      return resolveTaskCode({ unit, id }, briefs);
    },
    [taskCodeMap, briefs]
  );

  const getTaskAges = (brief: Brief) => {
    const now = new Date().getTime();
    const created = new Date(brief.created_at).getTime();
    const assignedTime = brief.details?.assigned_at ? new Date(brief.details.assigned_at).getTime() : null;
    const inProgress = brief.in_progress_at ? new Date(brief.in_progress_at).getTime() : null;
    const completed = brief.completed_at ? new Date(brief.completed_at).getTime() : null;
    const ONE_DAY = 1000 * 3600 * 24;

    const hasAssignee = Boolean(brief.assignee_id && brief.assignee_id.trim() !== '');

    let unassignedDays = 0;
    let pendingDays = 0;
    let inProgressDays = 0;
    let completedDays = 0;

    if (!hasAssignee) {
      // งานที่ยังไม่มีผู้รับผิดชอบ: นับวันทั้งหมดตั้งแต่วันส่งบรีฟ (created_at) เป็น Unassigned (รอมอบหมาย)
      const unassignedEnd = inProgress || (brief.status === 'cancelled' && completed ? completed : now);
      unassignedDays = Math.max(0, Math.floor((unassignedEnd - created) / ONE_DAY));
      pendingDays = 0;
    } else {
      // งานที่มีผู้รับผิดชอบแล้ว
      if (assignedTime && assignedTime >= created) {
        unassignedDays = Math.max(0, Math.floor((assignedTime - created) / ONE_DAY));
        const pendingEnd = inProgress || (brief.status === 'cancelled' && completed ? completed : now);
        pendingDays = Math.max(0, Math.floor((pendingEnd - assignedTime) / ONE_DAY));
      } else {
        // กรณีไม่มี timestamp assigned_at บันทึกไว้เดิม
        unassignedDays = 0;
        const pendingEnd = inProgress || (brief.status === 'cancelled' && completed ? completed : now);
        pendingDays = Math.max(0, Math.floor((pendingEnd - created) / ONE_DAY));
      }
    }

    // In Progress: in_progress until completed (or now)
    if (inProgress) {
      const ipEnd = completed || (brief.status === 'cancelled' && completed ? completed : now);
      inProgressDays = Math.max(0, Math.floor((ipEnd - inProgress) / ONE_DAY));
    }

    // Completed: completed until now
    if (completed) {
      completedDays = Math.max(0, Math.floor((now - completed) / ONE_DAY));
    }

    // Fix negative days edge cases from instant state changes
    if (unassignedDays < 0) unassignedDays = 0;
    if (pendingDays < 0) pendingDays = 0;
    if (inProgressDays < 0) inProgressDays = 0;
    if (completedDays < 0) completedDays = 0;

    return { unassignedDays, pendingDays, inProgressDays, completedDays };
  };

  // Trashed briefs (memoized)
  const trashedBriefs = useMemo(
    () => briefs.filter(b => b.details?.is_deleted && !b.details?.is_permanently_deleted && b.status !== 'purged'),
    [briefs]
  );

  // Active briefs (memoized)
  const activeBriefs = useMemo(
    () => briefs.filter(b => !b.details?.is_deleted && !b.details?.is_permanently_deleted && b.status !== 'purged'),
    [briefs]
  );

  // Helper to accurately match task to unit tab (PR+Internal include RSP tasks; Creative+Internal include IDC tasks)
  const isBriefInUnitTab = useCallback((b: Brief, tab: string) => {
    if (tab === "All CC") return true;
    const targetUnit = tab.toLowerCase();
    const briefUnit = (b.unit || "").toLowerCase();
    const isRspTask = (b.details?.task_code || "").startsWith("RSP") ||
                      (b.details?.rsp_code || "").startsWith("RSP") ||
                      b.details?.source === "rsp_press_form" ||
                      (b.project_name || "").startsWith("[RSP]");
    const isIdcTask = (b.details?.task_code || "").startsWith("IDC") ||
                      (b.details?.idc_code || "").startsWith("IDC") ||
                      b.details?.source === "idc_form" ||
                      (b.project_name || "").startsWith("[ศูนย์ออกแบบนวัตกรรม]");
    if (targetUnit === "internal") return briefUnit === "internal" || isRspTask || isIdcTask;
    if (targetUnit === "pr") return briefUnit === "pr" || isRspTask;
    if (targetUnit === "creative") return briefUnit === "creative" || isIdcTask;
    return briefUnit === targetUnit;
  }, []);

  // Memoized filter + O(N) timestamp pre-parse sort (never re-runs during dragOver or tooltip hover!)
  const displayBriefs = useMemo(() => {
    const startOfToday = new Date().setHours(0, 0, 0, 0);
    const currentName = (typeof window !== "undefined" ? localStorage.getItem("cc_user_name") : "") || "";
    const currentEmail = (typeof window !== "undefined" ? localStorage.getItem("cc_user_email") : "") || "";
    const myAssignee =
      quickFilter === "my_tasks"
        ? assignees.find(
            (a) =>
              (currentName && a.name.toLowerCase().includes(currentName.toLowerCase())) ||
              (currentEmail && a.email && a.email.toLowerCase() === currentEmail.toLowerCase())
          )
        : null;
    const q = deferredSearchQuery.trim().toLowerCase();

    const filtered = activeBriefs.filter((b) => {
      if (!isBriefInUnitTab(b, filter)) return false;

      if (selectedAssigneeIds.length > 0) {
        const bSquad = resolveTaskSquad(b, assignees);
        const matchesSquadAlpha = selectedAssigneeIds.includes('squad:alpha') && bSquad === 'alpha';
        const matchesSquadBeta = selectedAssigneeIds.includes('squad:beta') && bSquad === 'beta';
        const matchesSquadDelta = selectedAssigneeIds.includes('squad:delta') && bSquad === 'central';
        const matchesPrimary = b.assignee_id && selectedAssigneeIds.includes(b.assignee_id);
        const matchesAssistant =
          b.details?.assistants &&
          Array.isArray(b.details.assistants) &&
          b.details.assistants.some(
            (ast: any) => selectedAssigneeIds.includes(ast.assignee_id) && Number(ast.percentage) > 0
          );
        const matchesUnassigned = selectedAssigneeIds.includes('unassigned') && !b.assignee_id;
        if (
          !matchesSquadAlpha &&
          !matchesSquadBeta &&
          !matchesSquadDelta &&
          !matchesPrimary &&
          !matchesAssistant &&
          !matchesUnassigned
        ) {
          return false;
        }
      }

      if (quickFilter === "unassigned") {
        if (b.assignee_id || b.status !== "pending") return false;
      } else if (quickFilter === "overdue") {
        const isNotDone = b.status === "pending" || b.status === "in_progress";
        const deadline = b.details?.publish_date || b.deadline || b.details?.target_deadline;
        const isOverdue = isNotDone && deadline && new Date(deadline).getTime() < startOfToday;
        if (!isOverdue) return false;
      } else if (quickFilter === "due_48h") {
        const sla = getSlaPreOverdueStatus(b);
        if (sla.level !== "due_today" && sla.level !== "due_tomorrow" && sla.level !== "due_48h") return false;
      } else if (quickFilter === "my_tasks" && myAssignee) {
        const isMine = b.assignee_id === myAssignee.id;
        const isMyAssist =
          b.details?.assistants &&
          Array.isArray(b.details.assistants) &&
          b.details.assistants.some(
            (ast: any) => ast.assignee_id === myAssignee.id && Number(ast.percentage) > 0
          );
        if (!isMine && !isMyAssist) return false;
      }

      if (!q) return true;
      const code = (taskCodeMap.get(b.id) || "").toLowerCase();
      if (
        code.includes(q) ||
        b.project_name.toLowerCase().includes(q) ||
        b.details?.description?.toLowerCase().includes(q) ||
        b.details?.notes?.toLowerCase().includes(q)
      ) {
        return true;
      }
      const goalInfo = computeTaskGoalBreakdown(b);
      return goalInfo.okrLinks.some((k) => k.toLowerCase().includes(q));
    });

    // Pre-parse timestamps once in O(N) instead of O(N log N) inside comparator
    const timeCache = new Map<string, number>();
    for (let i = 0; i < filtered.length; i++) {
      const item = filtered[i];
      const ts =
        item.status === "completed" && item.completed_at
          ? Date.parse(item.completed_at)
          : Date.parse(item.created_at);
      timeCache.set(item.id, isNaN(ts) ? 0 : ts);
    }

    return filtered.sort((a, b) => {
      const orderA = a.details?.kanban_order;
      const orderB = b.details?.kanban_order;
      if (typeof orderA !== "number" && typeof orderB === "number") return -1;
      if (typeof orderA === "number" && typeof orderB !== "number") return 1;
      if (typeof orderA === "number" && typeof orderB === "number" && orderA !== orderB) {
        return orderA - orderB;
      }
      return (timeCache.get(b.id) || 0) - (timeCache.get(a.id) || 0);
    });
  }, [activeBriefs, isBriefInUnitTab, filter, selectedAssigneeIds, assignees, quickFilter, deferredSearchQuery, taskCodeMap]);

  // Single-pass memoized column dictionary (replaces 10 separate .filter() scans per render)
  const columnsByStatus = useMemo(() => {
    const grouped: Record<string, Brief[]> = {
      unassigned: [],
      pending: [],
      in_progress: [],
      completed: [],
      cancelled: [],
    };
    for (let i = 0; i < displayBriefs.length; i++) {
      const b = displayBriefs[i];
      if ((!b.assignee_id || b.assignee_id === "") && b.status === "pending") {
        grouped.unassigned.push(b);
      } else if (b.assignee_id && b.status === "pending") {
        grouped.pending.push(b);
      } else if (grouped[b.status]) {
        grouped[b.status].push(b);
      }
    }
    return grouped;
  }, [displayBriefs]);

  const getColumnBriefs = useCallback(
    (colId: string) => columnsByStatus[colId] || [],
    [columnsByStatus]
  );

  return (
    <div className="w-full flex flex-col h-[calc(100dvh-70px)] md:h-[calc(100vh-80px)] min-h-[640px] md:min-h-[760px] mb-2 bg-surface rounded-2xl border border-surface-border shadow-xs overflow-hidden p-2 sm:p-3 md:p-3.5 animate-in fade-in duration-200">
      
      {/* Header Toolbar: Zero-Overflow Universal Responsive Layout (320px Mobile -> 4K Desktop) */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between mb-2 sm:mb-2.5 gap-2 pb-2 border-b border-surface-border print:hidden shrink-0 relative z-30 min-w-0">
        
        {/* Left Side: Tasks Title + Unit Tabs + Quick Filters + Batch Button */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-2.5 sm:flex-wrap lg:flex-nowrap min-w-0">
          {/* Mobile Top Line: Tasks Title on Left + Batch Mode Button on Right */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="p-1 sm:p-1.5 rounded-lg bg-[#E03131]/10 text-[#E03131]">
                <LayoutList size={18} className="sm:w-[20px] sm:h-[20px]" />
              </span>
              <h2 className="text-base sm:text-lg md:text-xl font-bold tracking-tight text-foreground mr-0.5">
                Tasks
              </h2>
            </div>

            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setIsBatchMode((prev) => {
                    if (prev) setSelectedBatchIds([]);
                    return !prev;
                  });
                }}
                className={`sm:hidden h-7 px-2.5 rounded-xl text-[11px] font-bold border transition-colors flex items-center gap-1 cursor-pointer shrink-0 shadow-2xs ${
                  isBatchMode
                    ? "bg-indigo-600 text-white border-indigo-700"
                    : "bg-surface border-surface-border text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200"
                }`}
                title="โหมดจัดการหลายงานพร้อมกันสำหรับ Admin"
              >
                <KanbanSquare size={12} />
                <span>{isBatchMode ? `โหมดกลุ่ม (${selectedBatchIds.length})` : "จัดการกลุ่ม"}</span>
              </button>
            )}
          </div>

          {/* Unit Selector: All CC, Creative, Content, PR, Internal (Balanced 5-col grid on mobile) */}
          <div className="grid grid-cols-5 w-full sm:w-auto sm:inline-flex bg-surface p-0.5 rounded-xl border border-surface-border shadow-2xs min-w-0">
            {["All CC", "Creative", "Content", "PR", "Internal"].map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`py-1.5 px-1 sm:px-3 text-center text-[11px] sm:text-xs font-semibold rounded-lg transition-colors whitespace-nowrap truncate cursor-pointer ${
                  filter === f
                    ? "bg-[#E03131] text-white shadow-2xs font-bold"
                    : "text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          {/* Smart Quick Filters */}
          <div className="hidden lg:inline-flex items-center gap-0.5 bg-surface p-0.5 rounded-xl border border-surface-border shadow-2xs text-[11px] shrink-0">
            <button
              type="button"
              onClick={() => setQuickFilter("all")}
              className={`px-2 py-1 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                quickFilter === "all" ? "bg-zinc-900 text-white shadow-xs font-bold" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              ทั้งหมด
            </button>
            <button
              type="button"
              onClick={() => setQuickFilter("my_tasks")}
              className={`px-2 py-1 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                quickFilter === "my_tasks" ? "bg-orange-500 text-white shadow-xs font-bold" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              งานของฉัน
            </button>
            <button
              type="button"
              onClick={() => setQuickFilter("unassigned")}
              className={`px-2 py-1 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                quickFilter === "unassigned" ? "bg-rose-500 text-white shadow-xs font-bold" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              รอมอบหมาย
            </button>
            <button
              type="button"
              onClick={() => setQuickFilter("overdue")}
              className={`px-2 py-1 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                quickFilter === "overdue" ? "bg-amber-500 text-white shadow-xs font-bold" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              เกินกำหนด
            </button>
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setIsBatchMode((prev) => {
                  if (prev) setSelectedBatchIds([]);
                  return !prev;
                });
              }}
              className={`hidden sm:flex h-7 px-2.5 rounded-xl text-[11px] font-bold border transition-colors items-center gap-1 cursor-pointer shrink-0 shadow-2xs ${
                isBatchMode
                  ? "bg-indigo-600 text-white border-indigo-700"
                  : "bg-surface border-surface-border text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200"
              }`}
              title="โหมดจัดการหลายงานพร้อมกันสำหรับ Admin (เคลียร์งานค้าง / เลื่อนเดดไลน์ / มอบหมายกลุ่ม)"
            >
              <KanbanSquare size={12} />
              <span>{isBatchMode ? `โหมดกลุ่ม (${selectedBatchIds.length})` : "จัดการกลุ่ม"}</span>
            </button>
          )}
        </div>

        {/* Right Side: Search + กรองทีม/คน + Action Icons (Wraps into 2 clean balanced rows on mobile, single row on desktop — ZERO icons ever clipped!) */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 w-full xl:w-auto justify-between sm:justify-end min-w-0">
          
          {/* Search + Assignee Filter Group (Full width on mobile Row 1) */}
          <div className="flex items-center gap-1.5 w-full sm:w-auto min-w-0">
            {/* Search Bar */}
            <div className="relative flex-1 min-w-0 sm:w-40 md:w-44 xl:w-40 2xl:w-52">
              <input 
                type="text" 
                placeholder="ค้นหา รหัส, ชื่อ..." 
                className="h-8 pl-7.5 sm:pl-8 pr-2.5 sm:pr-3 text-xs rounded-xl border border-surface-border focus:outline-none focus:border-primary w-full shadow-2xs bg-surface text-foreground"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <Search size={13} className="text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {/* Assignee Filter Button & Popover */}
            <div className="relative shrink-0">
              <button
              type="button"
              onClick={() => setIsAssigneeFilterOpen(!isAssigneeFilterOpen)}
              className={`h-8 px-2.5 sm:px-3 text-xs font-semibold rounded-xl border transition-all flex items-center gap-1.5 cursor-pointer shrink-0 shadow-2xs ${
                selectedAssigneeIds.length > 0
                  ? "bg-zinc-900 text-white border-zinc-900"
                  : "bg-surface border-surface-border text-muted-foreground hover:text-foreground hover:bg-muted/30"
              }`}
            >
              <Users size={12} className={selectedAssigneeIds.length > 0 ? "text-[#f97316]" : ""} />
              <span className="truncate max-w-[100px] sm:max-w-none">
                {selectedAssigneeIds.length === 0
                  ? "กรองทีม/คน"
                  : selectedAssigneeIds.length === 1
                  ? (selectedAssigneeIds[0] === 'squad:alpha'
                      ? 'ทีม Alpha'
                      : selectedAssigneeIds[0] === 'squad:beta'
                      ? 'ทีม Beta'
                      : selectedAssigneeIds[0] === 'squad:delta'
                      ? 'ทีม Delta'
                      : assignees.find(a => a.id === selectedAssigneeIds[0])?.name || (selectedAssigneeIds[0] === 'unassigned' ? 'ยังไม่ระบุ' : 'กรอง 1 รายการ'))
                  : `กรองทีม/คน (${selectedAssigneeIds.length})`}
              </span>
              <ChevronDown size={11} className={`transition-transform duration-200 ${isAssigneeFilterOpen ? "rotate-180" : ""}`} />
            </button>

            {isAssigneeFilterOpen && (
              <>
                <div 
                  className="fixed inset-0 z-[9000]" 
                  onClick={() => setIsAssigneeFilterOpen(false)} 
                />
                <div className="fixed left-3 right-3 top-28 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-1.5 sm:w-72 bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl border border-zinc-200 dark:border-zinc-800 p-2.5 z-[9010] text-xs animate-in fade-in zoom-in-95 duration-150 text-foreground">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-zinc-100 dark:border-zinc-800">
                    <span className="font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                      <Users size={13} className="text-[#f97316]" />
                      <span>กรองตามผู้รับผิดชอบงาน</span>
                    </span>
                    {selectedAssigneeIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedAssigneeIds([])}
                        className="text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:text-rose-700 hover:underline cursor-pointer"
                      >
                        ล้างตัวกรอง
                      </button>
                    )}
                  </div>

                  <div className="max-h-60 overflow-y-auto space-y-1 custom-scrollbar pr-1">
                    {/* "All" Option */}
                    <button
                      type="button"
                      onClick={() => setSelectedAssigneeIds([])}
                      className={`w-full text-left px-2.5 py-1.5 rounded-xl transition-all flex items-center justify-between cursor-pointer ${
                        selectedAssigneeIds.length === 0
                          ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-bold"
                          : "hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${selectedAssigneeIds.length === 0 ? "bg-[#f97316]" : "bg-zinc-300 dark:bg-zinc-600"}`} />
                        <span>ทุกคน (All Members)</span>
                      </span>
                      {selectedAssigneeIds.length === 0 && <Check size={13} className="text-[#f97316]" />}
                    </button>

                    {/* Squad Quick Filters: Team Alpha, Team Beta & Team Delta */}
                    {(() => {
                      const scopedBriefs = activeBriefs.filter(b => isBriefInUnitTab(b, filter));
                      const alphaCount = scopedBriefs.filter(b => resolveTaskSquad(b, assignees) === 'alpha').length;
                      const betaCount = scopedBriefs.filter(b => resolveTaskSquad(b, assignees) === 'beta').length;
                      const deltaCount = scopedBriefs.filter(b => resolveTaskSquad(b, assignees) === 'central').length;
                      const isAlphaSel = selectedAssigneeIds.includes('squad:alpha');
                      const isBetaSel = selectedAssigneeIds.includes('squad:beta');
                      const isDeltaSel = selectedAssigneeIds.includes('squad:delta');
                      return (
                        <div className="grid grid-cols-3 gap-1 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              if (isAlphaSel) {
                                setSelectedAssigneeIds(selectedAssigneeIds.filter(id => id !== 'squad:alpha'));
                              } else {
                                setSelectedAssigneeIds([...selectedAssigneeIds, 'squad:alpha']);
                              }
                            }}
                            className={`px-2 py-1.5 rounded-xl text-left transition-all flex items-center justify-between cursor-pointer border ${
                              isAlphaSel
                                ? "bg-blue-600 text-white border-blue-700 font-bold"
                                : "bg-blue-50/60 hover:bg-blue-100/80 text-blue-800 border-blue-200 font-semibold"
                            }`}
                          >
                            <span className="text-[11px] truncate">Alpha</span>
                            <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${isAlphaSel ? "bg-blue-500 text-white" : "bg-white text-blue-700"}`}>
                              {alphaCount}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (isBetaSel) {
                                setSelectedAssigneeIds(selectedAssigneeIds.filter(id => id !== 'squad:beta'));
                              } else {
                                setSelectedAssigneeIds([...selectedAssigneeIds, 'squad:beta']);
                              }
                            }}
                            className={`px-2 py-1.5 rounded-xl text-left transition-all flex items-center justify-between cursor-pointer border ${
                              isBetaSel
                                ? "bg-violet-600 text-white border-violet-700 font-bold"
                                : "bg-violet-50/60 hover:bg-violet-100/80 text-violet-800 border-violet-200 font-semibold"
                            }`}
                          >
                            <span className="text-[11px] truncate">Beta</span>
                            <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${isBetaSel ? "bg-violet-500 text-white" : "bg-white text-violet-700"}`}>
                              {betaCount}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (isDeltaSel) {
                                setSelectedAssigneeIds(selectedAssigneeIds.filter(id => id !== 'squad:delta'));
                              } else {
                                setSelectedAssigneeIds([...selectedAssigneeIds, 'squad:delta']);
                              }
                            }}
                            className={`px-2 py-1.5 rounded-xl text-left transition-all flex items-center justify-between cursor-pointer border ${
                              isDeltaSel
                                ? "bg-amber-600 text-white border-amber-700 font-bold"
                                : "bg-amber-50/60 hover:bg-amber-100/80 text-amber-800 border-amber-200 font-semibold"
                            }`}
                          >
                            <span className="text-[11px] truncate">Delta</span>
                            <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${isDeltaSel ? "bg-amber-500 text-white" : "bg-white text-amber-700"}`}>
                              {deltaCount}
                            </span>
                          </button>
                        </div>
                      );
                    })()}

                    <div className="my-1 border-t border-zinc-100 dark:border-zinc-800" />

                    {/* Member Options with Checkboxes */}
                    {assignees.map((a) => {
                      const isSelected = selectedAssigneeIds.includes(a.id);
                      const scopedBriefs = activeBriefs.filter(b => isBriefInUnitTab(b, filter));
                      const taskCount = scopedBriefs.filter(b => b.assignee_id === a.id).length;

                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => {
                            if (isSelected) {
                              setSelectedAssigneeIds(selectedAssigneeIds.filter(id => id !== a.id));
                            } else {
                              setSelectedAssigneeIds([...selectedAssigneeIds, a.id]);
                            }
                          }}
                          className={`w-full text-left px-2.5 py-1.5 rounded-xl transition-all flex items-center justify-between cursor-pointer ${
                            isSelected
                              ? "bg-orange-50 dark:bg-orange-950/40 text-orange-950 dark:text-orange-200 font-bold border border-orange-200 dark:border-orange-800/60"
                              : "hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300"
                          }`}
                        >
                          <div className="flex items-center gap-2 truncate mr-1">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => {}}
                              className="w-3.5 h-3.5 rounded text-[#E03131] accent-[#E03131] cursor-pointer"
                            />
                            <span className="truncate">{a.name}</span>
                          </div>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono ${
                            isSelected ? "bg-orange-200 dark:bg-orange-900 text-orange-900 dark:text-orange-100" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400"
                          }`}>
                            {taskCount}
                          </span>
                        </button>
                      );
                    })}

                    {/* Unassigned Option */}
                    {(() => {
                      const isUnassignedSelected = selectedAssigneeIds.includes('unassigned');
                      const scopedBriefs = activeBriefs.filter(b => isBriefInUnitTab(b, filter));
                      const unassignedCount = scopedBriefs.filter(b => !b.assignee_id).length;
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            if (isUnassignedSelected) {
                              setSelectedAssigneeIds(selectedAssigneeIds.filter(id => id !== 'unassigned'));
                            } else {
                              setSelectedAssigneeIds([...selectedAssigneeIds, 'unassigned']);
                            }
                          }}
                          className={`w-full text-left px-2.5 py-1.5 rounded-xl transition-all flex items-center justify-between cursor-pointer mt-1 ${
                            isUnassignedSelected
                              ? "bg-rose-50 dark:bg-rose-950/40 text-rose-950 dark:text-rose-200 font-bold border border-rose-200 dark:border-rose-800/60"
                              : "hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400"
                          }`}
                        >
                          <div className="flex items-center gap-2 truncate mr-1">
                            <input
                              type="checkbox"
                              checked={isUnassignedSelected}
                              onChange={() => {}}
                              className="w-3.5 h-3.5 rounded text-[#E03131] accent-[#E03131] cursor-pointer"
                            />
                            <span className="truncate">ยังไม่ได้กำหนดคนรับ</span>
                          </div>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono ${
                            isUnassignedSelected ? "bg-rose-200 dark:bg-rose-900 text-rose-900 dark:text-rose-100" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400"
                          }`}>
                            {unassignedCount}
                          </span>
                        </button>
                      );
                    })()}
                  </div>

                  <div className="pt-2 mt-2 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
                    <span className="text-[10.5px] text-zinc-400 dark:text-zinc-500">
                      ติ๊กเพื่อเทียบงานหลายคนพร้อมกัน
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsAssigneeFilterOpen(false)}
                      className="px-3 py-1 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 rounded-lg text-[11px] font-bold hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors cursor-pointer"
                    >
                      ตกลง
                    </button>
                  </div>
                </div>
              </>
            )}
            </div>
          </div>

          {/* Utility Action Strip (Fits 100% cleanly on mobile Row 2 without clipping any icon off-screen) */}
          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-1 sm:gap-1.5 w-full sm:w-auto min-w-0">
          {/* Action Icons: Undo / Redo in a compact h-8 pill */}
          <div className="flex items-center bg-surface border border-surface-border rounded-xl h-8 px-1 shadow-2xs shrink-0">
            <button
              onClick={handleUndo}
              disabled={!canUndo}
              className={`p-1 rounded-lg transition-all flex items-center justify-center ${
                canUndo
                  ? "text-foreground hover:bg-muted/50 active:scale-95 cursor-pointer"
                  : "text-muted-foreground/30 cursor-not-allowed"
              }`}
              title={canUndo ? `ย้อนกลับ (Ctrl+Z) - ย้อนได้อีก ${undoCount}/50 ครั้ง` : "ไม่มีประวัติให้ย้อนกลับ"}
            >
              <Undo2 size={13} />
            </button>

            <div className="w-[1px] h-3.5 bg-surface-border mx-0.5" />

            <button
              onClick={handleRedo}
              disabled={!canRedo}
              className={`p-1 rounded-lg transition-all flex items-center justify-center ${
                canRedo
                  ? "text-foreground hover:bg-muted/50 active:scale-95 cursor-pointer"
                  : "text-muted-foreground/30 cursor-not-allowed"
              }`}
              title={canRedo ? `ไปข้างหน้า (Ctrl+Y / Ctrl+Shift+Z) - ทำซ้ำได้อีก ${redoCount}/50 ครั้ง` : "ไม่มีประวัติให้ไปข้างหน้า"}
            >
              <Redo2 size={13} />
            </button>
          </div>

          {/* Trash Bin Button - Admin Only */}
          {isAdmin && (
            <button
              onClick={() => setIsTrashOpen(true)}
              className="h-8 flex items-center gap-1 px-2.5 rounded-xl bg-surface border border-surface-border shadow-2xs text-xs font-semibold text-foreground hover:border-rose-300 hover:text-rose-600 hover:bg-rose-50 transition-all cursor-pointer relative shrink-0"
              title="เปิดถังขยะ (Trash Bin - เฉพาะ Admin)"
            >
              <Trash2 size={13} className={trashedBriefs.length > 0 ? "text-rose-500" : "text-muted-foreground"} />
              <span className="hidden sm:inline">ถังขยะ</span>
              {trashedBriefs.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[9px] font-mono font-bold leading-none">
                  {trashedBriefs.length}
                </span>
              )}
            </button>
          )}

          {/* Active Desktop Notification Bell Toggle with History Dropdown */}
          <div className="relative shrink-0 flex items-center gap-1">
            <button
              type="button"
              onClick={async () => {
                if (isNotifEnabled) {
                  // Toggle OFF
                  setIsNotifEnabled(false);
                  localStorage.setItem("cc_assignment_notifications_enabled", "false");
                  if (typeof window !== "undefined") {
                    window.dispatchEvent(new CustomEvent("cc_notif_toggle", { detail: { enabled: false } }));
                  }
                  showToast("🔕 ปิดการแจ้งเตือนงานแล้ว", "info");
                } else {
                  // Toggle ON
                  let perm = notifPermission;
                  if (perm !== "granted") {
                    perm = await requestDesktopNotificationPermission();
                    setNotifPermission(perm);
                  }
                  setIsNotifEnabled(true);
                  localStorage.setItem("cc_assignment_notifications_enabled", "true");
                  if (typeof window !== "undefined") {
                    window.dispatchEvent(new CustomEvent("cc_notif_toggle", { detail: { enabled: true } }));
                  }
                  playAssignmentChime();
                  if (perm === "granted") {
                    showToast("🔔 เปิดการแจ้งเตือนงานแล้ว (มีเสียง & หน้าจอป๊อปอัป)");
                  } else {
                    showToast("🔔 เปิดการแจ้งเตือนแล้ว (อนุญาตสิทธิ์ในเบราว์เซอร์เพื่อให้เด้งบนจอ)");
                  }
                }
              }}
              className={`w-8 h-8 rounded-xl border shadow-2xs flex items-center justify-center transition-all cursor-pointer relative shrink-0 select-none active:scale-95 ${
                isNotifEnabled
                  ? "bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700/80 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 hover:border-emerald-400"
                  : "bg-slate-100 dark:bg-zinc-800/80 border-slate-200 dark:border-zinc-700 text-slate-400 dark:text-zinc-500 hover:bg-slate-200 hover:text-slate-600 dark:hover:text-zinc-300"
              }`}
              title={isNotifEnabled ? "การแจ้งเตือนเปิดอยู่ (คลิกเพื่อปิด)" : "การแจ้งเตือนปิดอยู่ (คลิกเพื่อเปิด)"}
              aria-label={isNotifEnabled ? "การแจ้งเตือนเปิดอยู่ (คลิกเพื่อปิด)" : "การแจ้งเตือนปิดอยู่ (คลิกเพื่อเปิด)"}
            >
              {isNotifEnabled ? (
                <div className="relative flex items-center justify-center">
                  <Bell size={15} className="text-emerald-600 dark:text-emerald-400" />
                  <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                </div>
              ) : (
                <BellOff size={15} className="text-slate-400 dark:text-zinc-500" />
              )}
            </button>

            {/* Feature 6 & 3 & 4: Live System Health & Pending Survey Hub Badge */}
            <SystemHealthBadge
              briefs={briefs}
              assignees={assignees}
              onOpenSurveyHub={() => setIsSurveyHubOpen(true)}
              onRefreshData={fetchData}
              onSelectBrief={(b) => setSelectedBrief(b)}
              onFilterDue48h={() => setQuickFilter((prev) => (prev === "due_48h" ? "all" : "due_48h"))}
              isDue48hFilterActive={quickFilter === "due_48h"}
            />

            {/* Daily Mission Direct Button */}
            <button
              type="button"
              onClick={() => setDailyMissionViewer({ isOpen: true })}
              className="h-8 px-2.5 rounded-xl border border-orange-200/90 dark:border-orange-900/60 bg-orange-50/80 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-900/60 flex items-center gap-1.5 text-[11px] font-semibold transition-all cursor-pointer shadow-2xs select-none"
              title="คลิกเพื่อดูรายละเอียดภารกิจประจำวันของทีมงานทุกคน (ปัจจุบัน & ย้อนหลัง)"
            >
              <Flame size={13} className="text-[#FF6200]" />
              <span className="hidden sm:inline">ภารกิจประจำวัน</span>
            </button>

            {/* Notification History Popover Button */}
            <button
              type="button"
              onClick={() => setIsNotifHistoryOpen(!isNotifHistoryOpen)}
              className={`h-8 px-2 rounded-xl border shadow-2xs flex items-center gap-1 text-[11px] font-semibold transition-all cursor-pointer select-none ${
                isNotifHistoryOpen
                  ? "bg-zinc-900 text-white border-zinc-900"
                  : "bg-surface border-surface-border text-muted-foreground hover:text-foreground hover:bg-muted/30"
              }`}
              title="ประวัติการแจ้งเตือนงานล่าสุด"
            >
              <span>ประวัติ</span>
              {notifHistory.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-orange-500 text-white text-[9px] font-mono font-bold leading-none">
                  {notifHistory.length}
                </span>
              )}
            </button>

            {/* Popover Drawer */}
            {isNotifHistoryOpen && (
              <>
                <div 
                  className="fixed inset-0 z-[9000]" 
                  onClick={() => setIsNotifHistoryOpen(false)} 
                />
                <div className="fixed left-3 right-3 top-28 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-1.5 sm:w-96 bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl border border-zinc-200 dark:border-zinc-800 p-3 z-[9010] text-xs animate-in fade-in zoom-in-95 duration-150 text-foreground">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-zinc-100 dark:border-zinc-800">
                    <div className="flex items-center gap-1.5 font-bold text-zinc-900 dark:text-white">
                      <BellRing size={14} className="text-[#f97316]" />
                      <span>ประวัติการแจ้งเตือนงาน (Notification History)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsNotifHistoryOpen(false);
                          setDailyMissionViewer({ isOpen: true });
                        }}
                        className="text-[10px] text-orange-600 hover:text-orange-700 hover:underline cursor-pointer font-semibold flex items-center gap-0.5"
                        title="ดูภารกิจประจำวันของทีม"
                      >
                        <Flame size={11} className="text-[#FF6200]" />
                        <span>ภารกิจ</span>
                      </button>
                      {notifHistory.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!isAdmin) {
                              alert("🔒 ขออภัย: ปุ่มล้างประวัติการแจ้งเตือนสามารถกดได้เฉพาะผู้ดูแลระบบ (Admin) เท่านั้น");
                              return;
                            }
                            if (!confirm("คุณต้องการล้างประวัติการแจ้งเตือนทั้งหมดใช่หรือไม่?")) {
                              return;
                            }
                            localStorage.removeItem("cc_recent_assignment_alerts");
                            localStorage.setItem("cc_cleared_notifs_before", String(Date.now()));
                            setNotifHistory([]);
                          }}
                          className={`text-[10px] hover:underline cursor-pointer flex items-center gap-0.5 ${
                            isAdmin ? "text-rose-500 hover:text-rose-700 font-semibold" : "text-zinc-400 hover:text-zinc-500"
                          }`}
                          title={isAdmin ? "ล้างประวัติการแจ้งเตือน (Admin)" : "เฉพาะ Admin เท่านั้นที่สามารถล้างประวัติได้"}
                        >
                          <span>ล้าง</span>
                          {!isAdmin && <Lock size={9} className="text-zinc-400" />}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="max-h-72 overflow-y-auto space-y-2 custom-scrollbar pr-1">
                    {notifHistory.length === 0 ? (
                      <div className="py-6 text-center text-zinc-400 text-xs">
                        ไม่มีประวัติการแจ้งเตือนใหม่ในขณะนี้
                      </div>
                    ) : (
                      notifHistory.map((item, idx) => (
                        <div
                          key={item.id || idx}
                          onClick={() => {
                            setIsNotifHistoryOpen(false);
                            if (item.taskCode === "MISSION" || item.id?.startsWith("mission_")) {
                              setDailyMissionViewer({
                                isOpen: true,
                                initialDate: item.deadline || (item.timestamp ? new Date(item.timestamp).toISOString().split("T")[0] : undefined),
                                initialMemberName: item.actorName || undefined,
                              });
                              return;
                            }
                            const brief = briefs.find(b => b.id === item.id);
                            if (brief) setSelectedBrief(brief);
                          }}
                          className="p-2.5 rounded-xl border border-zinc-100 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-800/40 hover:bg-orange-50/60 dark:hover:bg-zinc-800 hover:border-orange-200 transition-all cursor-pointer group"
                        >
                          <div className="flex items-start justify-between gap-2 mb-1">
                            <span className="font-bold text-zinc-900 dark:text-zinc-100 group-hover:text-orange-600 line-clamp-1">
                              {item.projectName}
                            </span>
                            <span className="text-[10px] text-zinc-400 shrink-0 font-mono">
                              {item.timestamp ? new Date(item.timestamp).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" }) : ""}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[10.5px] text-zinc-500 dark:text-zinc-400">
                            {item.taskCode && (
                              <span className="font-mono text-orange-600 dark:text-orange-400 font-semibold">{item.taskCode}</span>
                            )}
                            {item.requesterName && (
                              <span>ผู้ขอ: {item.requesterName}</span>
                            )}
                            {item.deadline && (
                              <span className="text-rose-500 ml-auto font-mono">กำหนด: {item.deadline}</span>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
          </div>

        </div>
      </div>

      {/* Admin Batch Update Control Bar */}
      {isAdmin && isBatchMode && (
        <div className="mb-2 px-3 py-2 rounded-xl bg-indigo-50/90 border border-indigo-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0 animate-in fade-in duration-150">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white font-mono font-bold text-[11px]">
              เลือกแล้ว {selectedBatchIds.length} งาน
            </span>
            <button
              type="button"
              onClick={() => {
                const startToday = new Date().setHours(0, 0, 0, 0);
                const overdueIds = displayBriefs
                  .filter((b) => {
                    if (b.status !== "pending" && b.status !== "in_progress") return false;
                    const dl = b.details?.publish_date || b.deadline || b.details?.target_deadline;
                    return Boolean(dl && new Date(dl).getTime() < startToday);
                  })
                  .map((b) => b.id);
                setSelectedBatchIds(overdueIds);
              }}
              className="px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 font-bold border border-rose-200 cursor-pointer"
            >
              เลือกงานเกินกำหนดทั้งหมด (Overdue)
            </button>
            <button
              type="button"
              onClick={() => {
                const openIds = displayBriefs
                  .filter((b) => b.status === "pending" || b.status === "in_progress")
                  .map((b) => b.id);
                setSelectedBatchIds(openIds);
              }}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 font-semibold border border-slate-200 cursor-pointer"
            >
              เลือกงานกำลังทำทั้งหมด
            </button>
            {selectedBatchIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedBatchIds([])}
                className="px-2 py-1 rounded-lg text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
              >
                ล้างที่เลือก
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <select
              value={batchStatus}
              onChange={(e) => setBatchStatus(e.target.value)}
              className="h-7 px-2 rounded-lg bg-white border border-indigo-200 text-xs font-semibold text-slate-800"
            >
              <option value="">-- ไม่เปลี่ยนสถานะ --</option>
              <option value="pending">ย้ายไป รอทำ (Pending)</option>
              <option value="in_progress">ย้ายไป กำลังทำ (In Progress)</option>
              <option value="completed">ย้ายไป ส่งมอบสำเร็จ (Completed)</option>
              <option value="cancelled">ย้ายไป ยกเลิก (Cancelled)</option>
            </select>

            <select
              value={batchAssigneeId}
              onChange={(e) => setBatchAssigneeId(e.target.value)}
              className="h-7 px-2 rounded-lg bg-white border border-indigo-200 text-xs font-semibold text-slate-800"
            >
              <option value="__unchanged__">-- ไม่เปลี่ยนคนรับผิดชอบ --</option>
              <option value="__unassigned__">ปลดเป็น รอมอบหมาย (Unassigned)</option>
              {assignees.map((a) => (
                <option key={a.id} value={a.id}>
                  มอบหมาย: {a.name}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={batchDeadline}
              onChange={(e) => setBatchDeadline(e.target.value)}
              title="เลื่อนวันกำหนดส่งใหม่พร้อมกัน"
              className="h-7 px-2 rounded-lg bg-white border border-indigo-200 text-xs font-mono text-slate-800"
            />

            <button
              type="button"
              disabled={isBatchSaving || selectedBatchIds.length === 0}
              onClick={handleExecuteBatchUpdate}
              className="h-7 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs disabled:opacity-50 cursor-pointer"
            >
              {isBatchSaving ? "กำลังบันทึก..." : `บันทึก (${selectedBatchIds.length})`}
            </button>
          </div>
        </div>
      )}

      {/* Floating Action Toast */}
      {actionToast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-full shadow-2xl text-xs font-medium flex items-center gap-2 animate-in fade-in slide-in-from-bottom-3 duration-200 border border-slate-700">
          <span>{actionToast.message}</span>
        </div>
      )}

      {/* Mobile Kanban Column Switcher: 5-Column Grid with Authentic Web Colors */}
      <div className="grid grid-cols-5 md:hidden bg-slate-100/90 dark:bg-zinc-800/80 p-1 rounded-2xl gap-1 mb-2 shrink-0 border border-slate-200/80 dark:border-zinc-700 shadow-2xs w-full">
        {COLUMNS.map((col) => {
          const count = getColumnBriefs(col.id).length;
          const isActive = mobileStatusTab === col.id;
          const theme = COLUMN_THEMES[col.id];

          return (
            <button
              key={col.id}
              onClick={() => setMobileStatusTab(col.id)}
              className={`w-full py-1.5 px-0.5 rounded-xl text-[10px] sm:text-xs font-bold transition-all flex flex-col items-center justify-center gap-0.5 cursor-pointer border ${
                isActive
                  ? `${theme.activeBg} ${theme.activeBorder} shadow-xs scale-[1.02]`
                  : `${theme.inactiveBg} ${theme.textColor} hover:brightness-95`
              }`}
            >
              <span className="truncate w-full text-center tracking-tight">{theme.label}</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[8.5px] sm:text-[9.5px] font-mono font-bold leading-none ${
                isActive ? theme.activeBadge : theme.inactiveBadge
              }`}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Kanban Board - 5 Columns: UNASSIGNED, TO-DO LIST, IN PROGRESS, COMPLETED, CANCELLED */}
      <div className="flex-1 min-h-0 flex flex-col md:grid md:grid-cols-5 gap-2 sm:gap-2.5 overflow-hidden h-full">
        {COLUMNS.map(col => {
          const columnBriefs = getColumnBriefs(col.id);
          const isColDragOver = dragOverColId === col.id;

          return (
            <div 
              key={col.id} 
              className={`w-full flex-col h-full min-h-0 bg-slate-100/50 rounded-xl p-1.5 sm:p-2 transition-all border ${
                isColDragOver
                  ? "border-slate-300 dark:border-zinc-600 bg-slate-100/80 dark:bg-zinc-800/50"
                  : "border-transparent hover:border-slate-200"
              } ${
                mobileStatusTab === col.id ? "flex" : "hidden md:flex"
              }`}
              onDragOver={(e) => handleColumnDragOver(e, col.id)}
              onDragLeave={(e) => handleColumnDragLeave(e, col.id)}
              onDrop={(e) => handleDrop(e, col.id, dragOverBriefId, dropPosition)}
            >
              
              {/* Column Header: Hidden on mobile (since top tab switcher already displays it); Visible on md+ */}
              <div className={`hidden md:flex items-center justify-between mb-2 px-2.5 py-1.5 rounded-xl border border-t-4 shadow-2xs shrink-0 ${col.headerBg}`}>
                <h3 className="font-bold text-[11px] sm:text-xs uppercase tracking-wide truncate">{col.shortLabel}</h3>
                <span className={`text-[11px] sm:text-xs font-bold px-1.5 py-0.2 rounded-full shadow-2xs shrink-0 ${col.badgeBg}`}>
                  {columnBriefs.length}
                </span>
              </div>
              
              {/* Column Cards */}
              <div 
                className="flex-1 min-h-0 overflow-y-auto space-y-2 pb-2 pr-0.5 custom-scrollbar"
                onDragOver={(e) => {
                  if (e.target === e.currentTarget) {
                    handleColumnDragOver(e, col.id);
                  }
                }}
              >
                {/* Empty column ClickUp placeholder */}
                {draggedBriefId && isColDragOver && columnBriefs.filter(b => b.id !== draggedBriefId).length === 0 && (
                  <div className="w-full min-h-[105px] rounded-xl border border-slate-200/90 dark:border-zinc-700/80 bg-slate-100/70 dark:bg-zinc-800/40 transition-all duration-150 pointer-events-none" />
                )}

                {columnBriefs.map((brief) => (
                  <KanbanCardItem
                    key={brief.id}
                    brief={brief}
                    colId={col.id}
                    taskCode={taskCodeMap.get(brief.id) || brief.details?.task_code || ""}
                    assignees={assignees}
                    isAdmin={isAdmin}
                    isBatchMode={isBatchMode}
                    isBatchSelected={isBatchMode && selectedBatchSet.has(brief.id)}
                    isDraggingThis={draggedBriefId === brief.id}
                    isTargetElsewhere={Boolean(
                      dragOverColId &&
                        (dragOverColId !== col.id || (dragOverBriefId && dragOverBriefId !== brief.id))
                    )}
                    isDropBefore={isColDragOver && dragOverBriefId === brief.id && dropPosition === "before"}
                    isDropAfter={isColDragOver && dragOverBriefId === brief.id && dropPosition === "after"}
                    onDragStart={handleDragStart}
                    onDragEnd={handleDragEnd}
                    onCardDragOver={handleCardDragOver}
                    onSelectCard={handleSelectCardStable}
                    onToggleBatchSelect={toggleBatchSelectBrief}
                    onOpenQuickAssign={handleOpenQuickAssignStable}
                    onOpenCompletedSurvey={handleOpenCompletedSurveyStable}
                    onDuplicateTask={handleDuplicateTask}
                    onDeleteTask={handleDeleteTask}
                  />
                ))}

              {/* ClickUp Blank Placeholder at bottom of column when dragging over column space */}
              {isColDragOver && !dragOverBriefId && draggedBriefId && columnBriefs.filter(b => b.id !== draggedBriefId).length > 0 && (
                <div className="w-full min-h-[105px] rounded-xl border border-slate-200/90 dark:border-zinc-700/80 bg-slate-100/70 dark:bg-zinc-800/40 transition-all duration-150 pointer-events-none" />
              )}
            </div>
          </div>
        );
      })}
      </div>

      {/* Quick Squad Assignment Modal (From Kanban Card Pill) */}
      {quickAssignBriefId && (() => {
        const targetBrief = briefs.find((b) => b.id === quickAssignBriefId);
        if (!targetBrief) return null;
        const isPM = isCcPmProject(targetBrief);
        const baseVal = getBriefSaveCost(targetBrief as any);
        const code = getTaskCode(targetBrief.unit, targetBrief.id);

        return (
          <div
            className="fixed inset-0 z-[9998] flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150"
            onClick={() => setQuickAssignBriefId(null)}
          >
            <div
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden animate-in zoom-in-95 duration-150"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/80 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold text-slate-500">
                    <span className="px-2 py-0.5 rounded-md bg-slate-200/80 text-slate-800">{code}</span>
                    <span>•</span>
                    <span>{isPM ? `กำไรโครงการ ฿${baseVal.toLocaleString()}` : `Save Cost ฿${baseVal.toLocaleString()}`}</span>
                  </div>
                  <h3 className="text-sm font-extrabold text-slate-800 line-clamp-1 mt-0.5">
                    {targetBrief.project_name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickAssignBriefId(null)}
                  className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer shrink-0"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-4 max-h-[75vh] overflow-y-auto custom-scrollbar">
                <SquadAssignmentConfigurator
                  brief={targetBrief}
                  assignees={assignees}
                  effectiveBaseVal={baseVal}
                  isPMProject={isPM}
                  compact
                  disabled={isViewer}
                  onApplyAssignment={(payload) => {
                    updateField(targetBrief.id, "__batch__", {
                      assignee_id: payload.assigneeId,
                      details: {
                        ...targetBrief.details,
                        assigned_squad: payload.assignedSquad,
                        assistants: payload.assistants,
                      },
                    });
                  }}
                />
              </div>

              <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setQuickAssignBriefId(null);
                    setSelectedBrief(targetBrief);
                  }}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline cursor-pointer"
                >
                  เปิดดูรายละเอียดใบงานฉบับเต็ม ➔
                </button>
                <button
                  type="button"
                  onClick={() => setQuickAssignBriefId(null)}
                  className="px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  เสร็จสิ้น
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Details Modal */}
      {selectedBrief && (
        <BriefDetailsModal 
          brief={selectedBrief} 
          assignees={assignees}
          taskCode={getTaskCode(selectedBrief.unit, selectedBrief.id)}
          onUpdateField={updateField}
          onClose={() => setSelectedBrief(null)} 
        />
      )}

      {/* In-Progress Kickoff Email Draft Modal */}
      {pendingInProgressBrief && (
        <InProgressEmailModal
          isOpen={Boolean(pendingInProgressBrief)}
          brief={pendingInProgressBrief}
          assignees={assignees}
          taskCode={getTaskCode(pendingInProgressBrief.unit, pendingInProgressBrief.id)}
          onConfirmSend={handleConfirmInProgressEmail}
          onCancel={handleCancelInProgress}
        />
      )}

      {/* Completed Handover & Survey Email Draft Modal */}
      {pendingCompletedBrief && (
        <CompletedEmailModal
          isOpen={Boolean(pendingCompletedBrief)}
          brief={pendingCompletedBrief}
          assignees={assignees}
          taskCode={getTaskCode(pendingCompletedBrief.unit, pendingCompletedBrief.id)}
          onConfirmSend={handleConfirmCompletedEmail}
          onCancel={handleCancelCompleted}
        />
      )}

      {/* Feature 3: Pending Survey Follow-up Hub Modal */}
      <SurveyFollowUpHubModal
        isOpen={isSurveyHubOpen}
        onClose={() => setIsSurveyHubOpen(false)}
        briefs={briefs}
        assignees={assignees}
        onSelectBrief={(b) => setSelectedBrief(b)}
      />

      {/* Trash Bin Modal */}
      <TrashBinModal 
        isOpen={isTrashOpen}
        onClose={() => setIsTrashOpen(false)}
        trashedBriefs={trashedBriefs}
        onRestore={handleRestoreTask}
        onPermanentDelete={handlePermanentDelete}
        onEmptyTrash={handleEmptyTrash}
        onDeepRestore={(restoredBrief) => {
          setBriefs((prev) => {
            if (prev.some((b) => b.id === restoredBrief.id)) {
              return prev.map((b) => (b.id === restoredBrief.id ? restoredBrief : b));
            }
            return [...prev, restoredBrief];
          });
          showToast(`✅ กู้คืนงาน "${restoredBrief.project_name}" กลับสู่บอร์ดสำเร็จ!`);
        }}
      />

      {/* Status Revert Confirmation Modal (Request 2) */}
      {revertConfirmData && (
        <div className="fixed inset-0 z-[10020] flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-surface border border-surface-border rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-200">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
                <AlertCircle size={24} />
              </div>
              <div className="space-y-1">
                <h3 className="text-base sm:text-lg font-bold text-foreground">
                  ยืนยันการเลื่อนเปลี่ยนสถานะงาน
                </h3>
                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                  คุณแน่ใจว่าจะเลื่อนเปลี่ยนสถานะใช่มั้ย? เพราะอาจสร้างความสับสนให้กับ PM ผู้รับงาน กรุณาแจ้งเหตุผลให้ PM และหัวหน้าทีม ผู้ช่วยหัวหน้าทีมทราบด้วย
                </p>
              </div>
            </div>

            {/* Task Info Snapshot */}
            <div className="bg-muted/40 p-3.5 rounded-xl border border-surface-border text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-foreground font-mono">{getTaskCode(revertConfirmData.brief.unit, revertConfirmData.brief.id)}</span>
                <span className="text-[11px] text-muted-foreground">{revertConfirmData.brief.coordinator_nickname} ({revertConfirmData.brief.requester_email})</span>
              </div>
              <p className="font-medium text-foreground line-clamp-2">{revertConfirmData.brief.project_name}</p>
              <div className="flex items-center gap-2 pt-1 font-semibold">
                <span className="px-2.5 py-0.5 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 uppercase text-[10px]">
                  {revertConfirmData.currentStatus}
                </span>
                <span className="text-muted-foreground">➔</span>
                <span className="px-2.5 py-0.5 rounded-md bg-amber-500 text-white uppercase text-[10px]">
                  {revertConfirmData.targetStatus}
                </span>
              </div>
            </div>

            {/* Reason Textarea */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground flex items-center justify-between">
                <span>เหตุผลในการย้อนสถานะงาน:</span>
                <span className="text-[10.5px] text-muted-foreground font-normal">(แนะนำให้ระบุเพื่อส่งต่อทีม)</span>
              </label>
              <textarea
                value={revertReason}
                onChange={(e) => setRevertReason(e.target.value)}
                placeholder="เช่น มีการปรับแก้บรีฟ, รอคอนเฟิร์มข้อมูลจาก PM, รื้อดราฟใหม่..."
                rows={3}
                className="w-full text-xs p-3 rounded-xl border border-surface-border bg-surface text-foreground focus:outline-none focus:ring-2 focus:ring-amber-500/30 resize-none shadow-2xs"
              />
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setRevertConfirmData(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold border border-surface-border text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-all cursor-pointer"
              >
                ยกเลิก (คงสถานะเดิม)
              </button>
              <button
                type="button"
                onClick={handleConfirmRevertStatus}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
              >
                <AlertCircle size={14} />
                <span>ยืนยันการเลื่อนเปลี่ยนสถานะ</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Daily Mission Inspector & History Modal */}
      {dailyMissionViewer.isOpen && (
        <DailyMissionModal
          isViewMode={true}
          initialMemberName={dailyMissionViewer.initialMemberName}
          initialDate={dailyMissionViewer.initialDate}
          briefs={briefs}
          assignees={assignees}
          onClose={() => setDailyMissionViewer({ isOpen: false })}
        />
      )}

      {/* Top Layer Card Tooltip Portal (Luminous Glowing Border + Translucent See-through Glass Popup) */}
      {activeCardTooltip && typeof document !== "undefined" && createPortal(
        <div
          style={{
            top: `${activeCardTooltip.top}px`,
            left: `${activeCardTooltip.left}px`,
            width: "230px",
          }}
          className="fixed z-[100150] pointer-events-none flex flex-col p-2.5 bg-white/50 dark:bg-zinc-950/50 text-slate-900 dark:text-zinc-100 rounded-xl border border-white/90 dark:border-white/30 backdrop-blur-md shadow-[0_0_18px_rgba(255,255,255,0.95),0_0_30px_rgba(239,68,68,0.22),0_10px_30px_rgba(0,0,0,0.12)] ring-1 ring-white/90 dark:ring-white/20 animate-in fade-in zoom-in-95 duration-100 font-sans select-none text-left"
        >
          <span className={`text-[8.5px] font-mono tracking-[0.2em] uppercase font-bold ${activeCardTooltip.badgeColorClass || "text-slate-700"}`}>
            {activeCardTooltip.badgeHeader}
          </span>
          <span className="text-[11.5px] font-bold text-slate-900 dark:text-zinc-100 mt-0.5 leading-snug">
            {activeCardTooltip.bodyText}
          </span>
        </div>,
        document.body
      )}
    </div>
  );
}
