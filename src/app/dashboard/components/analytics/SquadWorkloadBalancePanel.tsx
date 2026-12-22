"use client";

import React, { useState, useMemo } from "react";
import {
  Scale,
  Users,
  CheckCircle2,
  Clock,
  Flame,
  AlertTriangle,
  Sparkles,
  Layers,
  ShieldCheck,
  TrendingUp,
  Inbox,
} from "lucide-react";
import { BriefTaskLike, getTaskFinancialDistribution } from "@/utils/stats";
import {
  SquadId,
  getSquadMembers,
  getMemberSquads,
  getMemberDefaultSquadRole,
  isOperationalAssignee,
  resolveTaskSquad,
} from "@/utils/memberProfile";
import { getSlaPreOverdueStatus } from "@/utils/dataIntegrityGuard";
import { Assignee3DAvatarBadge } from "@/components/Assignee3DAvatarBadge";

interface SquadWorkloadBalancePanelProps {
  briefs: BriefTaskLike[];
  assignees: { id: string; name: string; unit?: string; is_active?: boolean; isActive?: boolean }[];
  onSelectMember?: (memberId: string) => void;
}

interface MemberReadinessItem {
  id: string;
  name: string;
  isDefaultAdmin: boolean;
  isDualSquad: boolean;
  activeTotal: number;
  inProgress: number;
  pending: number;
  completed: number;
  totalInvolved: number;
  overdueCount: number;
  due48hCount: number;
  deliveredValue: number;
  portfolioValue: number;
}

interface SquadAggregateMetrics {
  squadId: SquadId;
  label: string;
  memberCount: number;
  activeTasksCount: number;
  inProgressCount: number;
  pendingCount: number;
  completedCount: number;
  totalTasksCount: number;
  overdueCount: number;
  due48hCount: number;
  crossSupportCount: number;
  avgActivePerMember: number;
  deliveredValue: number;
  portfolioValue: number;
  activeByUnit: {
    creative: number;
    content: number;
    pr: number;
    internal: number;
  };
  members: MemberReadinessItem[];
  mostAvailableMembers: MemberReadinessItem[];
}

const UNIT_FILTERS = [
  { key: "all", label: "ทุกยูนิต" },
  { key: "creative", label: "Creative" },
  { key: "content", label: "Content" },
  { key: "pr", label: "PR" },
  { key: "internal", label: "Internal" },
];

export default function SquadWorkloadBalancePanel({
  briefs = [],
  assignees = [],
  onSelectMember,
}: SquadWorkloadBalancePanelProps) {
  const [selectedUnit, setSelectedUnit] = useState<string>("all");
  const [balanceBasis, setBalanceBasis] = useState<"active" | "total">("active");

  const operationalAssignees = useMemo(
    () =>
      assignees.filter(
        (a) => a.is_active !== false && a.isActive !== false && isOperationalAssignee(a)
      ),
    [assignees]
  );

  const alphaMembers = useMemo(() => getSquadMembers(operationalAssignees, "alpha"), [operationalAssignees]);
  const betaMembers = useMemo(() => getSquadMembers(operationalAssignees, "beta"), [operationalAssignees]);
  const centralMembers = useMemo(
    () => operationalAssignees.filter((a) => getMemberSquads(a).length === 0),
    [operationalAssignees]
  );

  // Ironclad Rule #1: Valid active/completed briefs (exclude cancelled, purged, deleted, test)
  const validScopedBriefs = useMemo(() => {
    return (briefs || []).filter((b: any) => {
      if (!b || b.status === "cancelled" || b.status === "cancel" || b.status === "purged") {
        return false;
      }
      const d = b.details || {};
      if (d.is_deleted || d.is_permanently_deleted || d.is_test) return false;
      if (selectedUnit !== "all") {
        return (b.unit || "").toLowerCase() === selectedUnit.toLowerCase();
      }
      return true;
    });
  }, [briefs, selectedUnit]);

  const unitCounts = useMemo(() => {
    const base = (briefs || []).filter((b: any) => {
      if (!b || b.status === "cancelled" || b.status === "cancel" || b.status === "purged") return false;
      const d = b.details || {};
      return !d.is_deleted && !d.is_permanently_deleted && !d.is_test;
    });
    return {
      all: base.length,
      creative: base.filter((b) => (b.unit || "").toLowerCase() === "creative").length,
      content: base.filter((b) => (b.unit || "").toLowerCase() === "content").length,
      pr: base.filter((b) => (b.unit || "").toLowerCase() === "pr").length,
      internal: base.filter((b) => (b.unit || "").toLowerCase() === "internal").length,
    };
  }, [briefs]);

  const { alphaMetrics, betaMetrics, unassignedStats, centralStats } = useMemo(() => {
    // 1. Per-member workload across all operational members (for accurate personal readiness)
    const personalMap = new Map<string, MemberReadinessItem>();
    operationalAssignees.forEach((m) => {
      const sqs = getMemberSquads(m);
      personalMap.set(m.id, {
        id: m.id,
        name: m.name.trim(),
        isDefaultAdmin: getMemberDefaultSquadRole(m) === "admin",
        isDualSquad: sqs.includes("alpha") && sqs.includes("beta"),
        activeTotal: 0,
        inProgress: 0,
        pending: 0,
        completed: 0,
        totalInvolved: 0,
        overdueCount: 0,
        due48hCount: 0,
        deliveredValue: 0,
        portfolioValue: 0,
      });
    });

    const makeEmptySquad = (squadId: SquadId, label: string, roster: any[]): SquadAggregateMetrics => ({
      squadId,
      label,
      memberCount: roster.length,
      activeTasksCount: 0,
      inProgressCount: 0,
      pendingCount: 0,
      completedCount: 0,
      totalTasksCount: 0,
      overdueCount: 0,
      due48hCount: 0,
      crossSupportCount: 0,
      avgActivePerMember: 0,
      deliveredValue: 0,
      portfolioValue: 0,
      activeByUnit: { creative: 0, content: 0, pr: 0, internal: 0 },
      members: [],
      mostAvailableMembers: [],
    });

    const alpha = makeEmptySquad("alpha", "TEAM ALPHA", alphaMembers);
    const beta = makeEmptySquad("beta", "TEAM BETA", betaMembers);
    const alphaIdSet = new Set(alphaMembers.map((m) => m.id));
    const betaIdSet = new Set(betaMembers.map((m) => m.id));

    let unassignedOpen = 0;
    let unassignedUrgent = 0;
    let centralActive = 0;
    let centralTotal = 0;
    let centralDeliveredVal = 0;
    let centralPortfolioVal = 0;

    validScopedBriefs.forEach((b) => {
      const status = (b.status || "pending").toLowerCase();
      const isCompleted = status === "completed" || status === "complete";
      const isInProgress = status === "in_progress";
      const isOpen = !isCompleted;
      const sla = getSlaPreOverdueStatus(b);
      const isOverdue = isOpen && sla.level === "overdue";
      const isDue48h =
        isOpen && (sla.level === "due_today" || sla.level === "due_tomorrow" || sla.level === "due_48h");
      const unitKey = (b.unit || "internal").toLowerCase() as "creative" | "content" | "pr" | "internal";

      // Unassigned tasks check
      if (!b.assignee_id && (!b.details?.assistants || b.details.assistants.length === 0)) {
        if (isOpen) {
          unassignedOpen++;
          if (isOverdue || isDue48h) unassignedUrgent++;
        }
        return;
      }

      const { ownerShare, assistantShares } = getTaskFinancialDistribution(b);
      const taskSquad = resolveTaskSquad(b, operationalAssignees);

      // Update personal readiness stats for every involved member (Header + Supporters + Admin)
      const allShares = [
        ...(ownerShare ? [ownerShare] : []),
        ...assistantShares,
      ];

      allShares.forEach((sh) => {
        const p = personalMap.get(sh.assignee_id);
        if (p) {
          p.totalInvolved += 1;
          p.portfolioValue += sh.save_cost;
          if (isCompleted) {
            p.completed += 1;
            p.deliveredValue += sh.save_cost;
          } else {
            p.activeTotal += 1;
            if (isInProgress) p.inProgress += 1;
            else p.pending += 1;
            if (isOverdue) p.overdueCount += 1;
            if (isDue48h) p.due48hCount += 1;
          }
        }
      });

      // Attribute task count to owning Squad (Alpha vs Beta vs Central) without double-counting tasks
      const recordPrimarySquadTask = (target: SquadAggregateMetrics) => {
        target.totalTasksCount += 1;
        if (isCompleted) {
          target.completedCount += 1;
        } else {
          target.activeTasksCount += 1;
          if (isInProgress) target.inProgressCount += 1;
          else target.pendingCount += 1;
          if (isOverdue) target.overdueCount += 1;
          if (isDue48h) target.due48hCount += 1;
          if (unitKey in target.activeByUnit) {
            target.activeByUnit[unitKey] += 1;
          }
        }
      };

      if (taskSquad === "alpha") {
        recordPrimarySquadTask(alpha);
      } else if (taskSquad === "beta") {
        recordPrimarySquadTask(beta);
      } else {
        centralTotal += 1;
        if (!isCompleted) centralActive += 1;
      }

      // Attribute financial value (Save Cost / Profit Baht) by exact % share per person to their Squad
      // For dual-squad members (e.g. ต้า TTY in Alpha+Beta), attribute to the task's primary squad so Alpha+Beta+Central = 100% of Baht!
      let betaCrossAssistedOnAlphaTask = false;
      let alphaCrossAssistedOnBetaTask = false;

      allShares.forEach((sh) => {
        const inAlpha = alphaIdSet.has(sh.assignee_id);
        const inBeta = betaIdSet.has(sh.assignee_id);

        let targetSquadForShare: "alpha" | "beta" | "central" = "central";
        if (inAlpha && inBeta) {
          // Shared member (e.g. ต้า TTY): credit the task's owning squad (or split 50/50 if central task)
          targetSquadForShare =
            taskSquad === "alpha" ? "alpha" : taskSquad === "beta" ? "beta" : "alpha";
        } else if (inAlpha) {
          targetSquadForShare = "alpha";
          if (taskSquad === "beta") alphaCrossAssistedOnBetaTask = true;
        } else if (inBeta) {
          targetSquadForShare = "beta";
          if (taskSquad === "alpha") betaCrossAssistedOnAlphaTask = true;
        }

        if (targetSquadForShare === "alpha") {
          alpha.portfolioValue += sh.save_cost;
          if (isCompleted) alpha.deliveredValue += sh.save_cost;
        } else if (targetSquadForShare === "beta") {
          beta.portfolioValue += sh.save_cost;
          if (isCompleted) beta.deliveredValue += sh.save_cost;
        } else {
          centralPortfolioVal += sh.save_cost;
          if (isCompleted) centralDeliveredVal += sh.save_cost;
        }
      });

      if (betaCrossAssistedOnAlphaTask) beta.crossSupportCount += 1;
      if (alphaCrossAssistedOnBetaTask) alpha.crossSupportCount += 1;
    });

    const finalizeSquad = (sq: SquadAggregateMetrics, roster: any[]) => {
      sq.members = roster.map((m) => personalMap.get(m.id)!).filter(Boolean);
      const nonAdminCount = Math.max(1, sq.members.length);
      sq.avgActivePerMember = Number((sq.activeTasksCount / nonAdminCount).toFixed(1));
      // Most available members for next Header/Supporter (prefer operational non-default-admin first, sorted by lowest activeTotal then lowest overdue)
      sq.mostAvailableMembers = [...sq.members]
        .filter((m) => !m.isDefaultAdmin || sq.members.length <= 1)
        .sort((a, b) => {
          if (a.activeTotal !== b.activeTotal) return a.activeTotal - b.activeTotal;
          if (a.overdueCount !== b.overdueCount) return a.overdueCount - b.overdueCount;
          return a.totalInvolved - b.totalInvolved;
        })
        .slice(0, 2);
    };

    finalizeSquad(alpha, alphaMembers);
    finalizeSquad(beta, betaMembers);

    return {
      alphaMetrics: alpha,
      betaMetrics: beta,
      unassignedStats: { openCount: unassignedOpen, urgentCount: unassignedUrgent },
      centralStats: {
        memberCount: centralMembers.length,
        activeCount: centralActive,
        totalCount: centralTotal,
        deliveredValue: centralDeliveredVal,
        portfolioValue: centralPortfolioVal,
      },
    };
  }, [validScopedBriefs, operationalAssignees, alphaMembers, betaMembers, centralMembers]);

  // Fair Dispatch Advisor Computation
  const advisor = useMemo(() => {
    // Weighted pressure score: Active Task = 1.0 pt, Due 48h = +0.5 pt, Overdue = +1.0 pt
    const alphaPressure =
      alphaMetrics.activeTasksCount + alphaMetrics.due48hCount * 0.5 + alphaMetrics.overdueCount * 1.0;
    const betaPressure =
      betaMetrics.activeTasksCount + betaMetrics.due48hCount * 0.5 + betaMetrics.overdueCount * 1.0;

    const activeDiff = Math.abs(alphaMetrics.activeTasksCount - betaMetrics.activeTasksCount);
    const pressureDiff = Math.abs(alphaPressure - betaPressure);

    if (activeDiff <= 1 && pressureDiff <= 1.5) {
      return {
        recommended: "balanced" as const,
        headline: "สมดุลภาระงานดีเยี่ยม (ทั้ง 2 ทีมรับงานใกล้เคียงกัน)",
        detail: `ทีม Alpha ถือในมือ ${alphaMetrics.activeTasksCount} งาน (${alphaMetrics.avgActivePerMember} งาน/คน) • ทีม Beta ถือในมือ ${betaMetrics.activeTasksCount} งาน (${betaMetrics.avgActivePerMember} งาน/คน) — สามารถจ่ายงานถัดไปตามความถนัดหรือเลือกคนที่คิวว่างที่สุดได้เลย`,
      };
    }

    if (alphaPressure < betaPressure) {
      const availNames = alphaMetrics.mostAvailableMembers.map((m) => `${m.name} (ถือ ${m.activeTotal})`).join(", ");
      return {
        recommended: "alpha" as const,
        headline: "แนะนำจ่ายงานถัดไปให้: ทีม Alpha",
        detail: `ทีม Alpha มีภาระงานค้างในมือน้อยกว่า (${alphaMetrics.activeTasksCount} งาน vs ทีม Beta ${betaMetrics.activeTasksCount} งาน${betaMetrics.overdueCount > alphaMetrics.overdueCount ? ` • Beta มีงานเลยกำหนด ${betaMetrics.overdueCount} งาน` : ""})${availNames ? ` • คิวพร้อมรับที่สุด: ${availNames}` : ""}`,
      };
    }

    const availNames = betaMetrics.mostAvailableMembers.map((m) => `${m.name} (ถือ ${m.activeTotal})`).join(", ");
    return {
      recommended: "beta" as const,
      headline: "แนะนำจ่ายงานถัดไปให้: ทีม Beta",
      detail: `ทีม Beta มีภาระงานค้างในมือน้อยกว่า (${betaMetrics.activeTasksCount} งาน vs ทีม Alpha ${alphaMetrics.activeTasksCount} งาน${alphaMetrics.overdueCount > betaMetrics.overdueCount ? ` • Alpha มีงานเลยกำหนด ${alphaMetrics.overdueCount} งาน` : ""})${availNames ? ` • คิวพร้อมรับที่สุด: ${availNames}` : ""}`,
    };
  }, [alphaMetrics, betaMetrics]);

  // Tug-of-war ratio
  const alphaCompareVal =
    balanceBasis === "active" ? alphaMetrics.activeTasksCount : alphaMetrics.totalTasksCount;
  const betaCompareVal =
    balanceBasis === "active" ? betaMetrics.activeTasksCount : betaMetrics.totalTasksCount;
  const combinedCompare = alphaCompareVal + betaCompareVal;
  const alphaSharePct =
    combinedCompare > 0 ? Math.round((alphaCompareVal / combinedCompare) * 100) : 50;
  const betaSharePct = combinedCompare > 0 ? 100 - alphaSharePct : 50;

  const maxPersonTasksInPanel = useMemo(() => {
    const allM = [...alphaMetrics.members, ...betaMetrics.members];
    return Math.max(
      1,
      ...allM.map((m) => (balanceBasis === "active" ? Math.max(m.activeTotal, 4) : m.totalInvolved))
    );
  }, [alphaMetrics.members, betaMetrics.members, balanceBasis]);

  const getLoadBadge = (avgActive: number, overdue: number) => {
    if (avgActive >= 3.5 || overdue >= 3) {
      return {
        label: "คิวงานหนาแน่น",
        cls: "bg-rose-100 text-rose-800 border-rose-200",
      };
    }
    if (avgActive >= 1.8 || overdue >= 1) {
      return {
        label: "ภาระงานปานกลาง",
        cls: "bg-amber-100 text-amber-800 border-amber-200",
      };
    }
    return {
      label: "คิวพร้อมรับงาน",
      cls: "bg-emerald-100 text-emerald-800 border-emerald-200",
    };
  };

  const renderSquadCard = (sq: SquadAggregateMetrics) => {
    const isAlpha = sq.squadId === "alpha";
    const isRecommended = advisor.recommended === sq.squadId;
    const loadBadge = getLoadBadge(sq.avgActivePerMember, sq.overdueCount);

    return (
      <div
        key={sq.squadId}
        className={`rounded-2xl border p-3.5 sm:p-4 flex flex-col justify-between space-y-3 min-w-0 overflow-hidden transition-colors ${
          isAlpha
            ? "bg-blue-50/35 border-blue-200/90"
            : "bg-violet-50/35 border-violet-200/90"
        } ${isRecommended ? "ring-2 ring-emerald-400/80 shadow-sm" : "shadow-2xs"}`}
      >
        <div className="space-y-3 min-w-0">
          {/* Card Header — Single-line non-breaking team badge & pills */}
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span
                className={`text-base sm:text-lg font-black uppercase tracking-tight leading-none flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  isAlpha ? "text-blue-700" : "text-violet-700"
                }`}
              >
                <span className={`w-1.5 h-5 rounded-full shrink-0 ${isAlpha ? "bg-blue-600" : "bg-violet-600"}`} />
                <span>{sq.label}</span>
              </span>
              <span className="text-xs font-bold text-slate-600 whitespace-nowrap shrink-0">
                สมาชิก {sq.memberCount} คน
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {isRecommended && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold bg-emerald-600 text-white shadow-2xs whitespace-nowrap shrink-0">
                  <Sparkles size={10} className="shrink-0" />
                  <span>แนะนำจ่ายงานถัดไป</span>
                </span>
              )}
              <span className={`text-[10.5px] sm:text-[11px] font-bold px-2.5 py-0.5 rounded-full border whitespace-nowrap shrink-0 ${loadBadge.cls}`}>
                {loadBadge.label}
              </span>
            </div>
          </div>

          {/* 4 Fairness KPI Mini-Boxes (Zero Text Clipping on Mobile 2x2 Grid) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 min-w-0">
            {/* 1. Active Open Load */}
            <div className="bg-white rounded-xl p-2.5 border border-slate-200/80 shadow-2xs min-w-0">
              <div className="text-[10.5px] font-bold text-slate-500 flex items-center justify-between gap-1">
                <span className="truncate">ถือในมือตอนนี้</span>
                <Clock size={11} className={`shrink-0 ${isAlpha ? "text-blue-500" : "text-violet-500"}`} />
              </div>
              <div className="text-xl font-black font-mono text-slate-900 mt-0.5">
                {sq.activeTasksCount}{" "}
                <span className="text-[10.5px] font-sans font-semibold text-slate-500">งาน</span>
              </div>
              <div className="text-[10px] text-slate-500 font-medium mt-0.5 leading-snug flex flex-wrap items-center gap-x-1 gap-y-0.5">
                <span className="whitespace-nowrap">
                  ทำ <strong className="text-blue-600">{sq.inProgressCount}</strong>
                </span>
                <span className="whitespace-nowrap">
                  • รอ <strong className="text-amber-600">{sq.pendingCount}</strong>
                </span>
                <span className="whitespace-nowrap text-slate-400">({sq.avgActivePerMember}/คน)</span>
              </div>
            </div>

            {/* 2. Urgency & Overdue */}
            <div className="bg-white rounded-xl p-2.5 border border-slate-200/80 shadow-2xs min-w-0">
              <div className="text-[10.5px] font-bold text-slate-500 flex items-center justify-between gap-1">
                <span className="truncate">งานด่วน / ค้าง</span>
                <Flame size={11} className="text-rose-500 shrink-0" />
              </div>
              <div className="text-xl font-black font-mono text-slate-900 mt-0.5">
                <span className={sq.overdueCount > 0 ? "text-rose-600" : "text-slate-900"}>
                  {sq.overdueCount + sq.due48hCount}
                </span>{" "}
                <span className="text-[10.5px] font-sans font-semibold text-slate-500">งาน</span>
              </div>
              <div className="text-[10px] text-slate-500 font-medium mt-0.5 leading-snug flex flex-wrap items-center gap-x-1 gap-y-0.5">
                <span className="whitespace-nowrap">
                  ด่วน 48ชม. <strong className="text-amber-600">{sq.due48hCount}</strong>
                </span>
                <span className="whitespace-nowrap">
                  • เลยกำหนด{" "}
                  <strong className={sq.overdueCount > 0 ? "text-rose-600" : "text-slate-600"}>
                    {sq.overdueCount}
                  </strong>
                </span>
              </div>
            </div>

            {/* 3. Cumulative Volume & Cross-Support */}
            <div className="bg-white rounded-xl p-2.5 border border-slate-200/80 shadow-2xs min-w-0">
              <div className="text-[10.5px] font-bold text-slate-500 flex items-center justify-between gap-1">
                <span className="truncate">สะสมทั้งหมด</span>
                <CheckCircle2 size={11} className="text-emerald-600 shrink-0" />
              </div>
              <div className="text-xl font-black font-mono text-slate-900 mt-0.5">
                {sq.totalTasksCount}{" "}
                <span className="text-[10.5px] font-sans font-semibold text-slate-500">งาน</span>
              </div>
              <div className="text-[10px] text-slate-500 font-medium mt-0.5 leading-snug flex flex-wrap items-center gap-x-1 gap-y-0.5">
                <span className="whitespace-nowrap">
                  เสร็จ <strong className="text-emerald-700">{sq.completedCount}</strong>
                </span>
                {sq.crossSupportCount > 0 && (
                  <span className="whitespace-nowrap">• ช่วยข้ามทีม {sq.crossSupportCount}</span>
                )}
              </div>
            </div>

            {/* 4. Financial Attribution (Save Cost + PM Profit) */}
            <div className="bg-white rounded-xl p-2.5 border border-slate-200/80 shadow-2xs min-w-0">
              <div className="text-[10.5px] font-bold text-slate-500 flex items-center justify-between gap-1">
                <span className="truncate">มูลค่าส่งมอบจริง</span>
                <TrendingUp size={11} className="text-emerald-600 shrink-0" />
              </div>
              <div className="text-sm sm:text-lg font-black font-mono text-emerald-700 mt-0.5 truncate" title={`ส่งมอบสำเร็จ: ฿${sq.deliveredValue.toLocaleString()} | รวมในระบบ: ฿${sq.portfolioValue.toLocaleString()}`}>
                ฿{sq.deliveredValue.toLocaleString()}
              </div>
              <div className="text-[10px] text-slate-500 font-medium mt-0.5 truncate">
                รวม: <span className="font-mono font-bold text-slate-700">฿{sq.portfolioValue.toLocaleString()}</span>
              </div>
            </div>
          </div>

          {/* Active Unit Mix Bar */}
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-white/80 border border-slate-200/70 text-[11px] flex-wrap">
            <span className="font-bold text-slate-600">ประเภทงานที่ถืออยู่ตอนนี้:</span>
            <div className="flex items-center gap-2 flex-wrap font-mono text-[10.5px]">
              <span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-800 border border-purple-200 font-bold">
                Creative {sq.activeByUnit.creative}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-pink-50 text-pink-800 border border-pink-200 font-bold">
                Content {sq.activeByUnit.content}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 font-bold">
                PR {sq.activeByUnit.pr}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-bold">
                Internal {sq.activeByUnit.internal}
              </span>
            </div>
          </div>

          {/* Per-Member Readiness Roster */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 px-0.5">
              <span>ความพร้อมรายบุคคลในทีม (คลิกชื่อเพื่อดูรายละเอียด)</span>
              <span className="text-[10px] font-normal text-slate-400">
                ถือในมือ (ทำ/รอ) • สะสม
              </span>
            </div>

            <div className="space-y-1.5">
              {sq.members.map((m) => {
                const readiness =
                  m.activeTotal >= 4 || m.overdueCount >= 2
                    ? { text: "คิวแน่น", cls: "bg-rose-50 text-rose-700 border-rose-200" }
                    : m.activeTotal >= 2 || m.overdueCount === 1
                    ? { text: "ปกติ", cls: "bg-amber-50 text-amber-700 border-amber-200" }
                    : { text: "ว่างพร้อมรับ", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" };

                const barTotal = balanceBasis === "active" ? m.activeTotal : m.totalInvolved;
                const widthPct = Math.min(100, Math.round((barTotal / maxPersonTasksInPanel) * 100));

                return (
                  <div
                    key={`${sq.squadId}-${m.id}`}
                    onClick={() => onSelectMember && onSelectMember(m.id)}
                    className={`bg-white rounded-xl px-3 py-2 border border-slate-200/85 hover:border-slate-300 transition-all ${
                      onSelectMember ? "cursor-pointer hover:shadow-xs" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <Assignee3DAvatarBadge name={m.name} size={22} showBorder />
                        <div className="min-w-0 truncate flex items-center gap-1">
                          <span className="text-xs font-extrabold text-slate-800 truncate">
                            {m.name}
                          </span>
                          {m.isDefaultAdmin && (
                            <span className="text-[9px] font-mono font-bold px-1.5 py-0.1 rounded bg-teal-50 text-teal-700 border border-teal-200 shrink-0">
                              Admin
                            </span>
                          )}
                          {m.isDualSquad && (
                            <span
                              className="text-[8.5px] font-mono font-bold px-1 py-0.1 rounded bg-slate-100 text-slate-500 border border-slate-200 shrink-0"
                              title="อยู่ทั้งทีม Alpha และ Beta (ตัวเลขนี้คือภาระงานรวมทุกทีมของเจ้าตัว)"
                            >
                              A+B
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 text-[11px]">
                        <span className="font-mono font-bold text-slate-800">
                          ถือ {m.activeTotal}{" "}
                          <span className="text-[10px] font-normal text-slate-500">
                            ({m.inProgress}/{m.pending})
                          </span>
                        </span>
                        <span className="text-slate-300">|</span>
                        <span className="font-mono text-[10.5px] text-emerald-700 font-semibold">
                          เสร็จ {m.completed}
                        </span>
                        <span
                          className={`text-[9.5px] font-bold px-1.5 py-0.2 rounded-full border ${readiness.cls}`}
                        >
                          {readiness.text}
                        </span>
                      </div>
                    </div>

                    {/* Progress Bar + Personal Portfolio Value */}
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isAlpha ? "bg-blue-500" : "bg-violet-500"
                          }`}
                          style={{ width: `${Math.max(barTotal > 0 ? 6 : 0, widthPct)}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-mono text-slate-500 shrink-0">
                        ฿{m.portfolioValue.toLocaleString()}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="w-full bg-surface border border-surface-border rounded-2xl p-3.5 sm:p-5 md:p-6 shadow-xs mb-6 space-y-4 overflow-hidden">
      {/* Section Header & Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-3.5 border-b border-surface-border min-w-0">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-200/80 shrink-0 mt-0.5">
            <Scale size={20} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base md:text-lg font-bold text-foreground leading-snug">
                สมดุลปริมาณภาระงานรายทีม Alpha & Beta{" "}
                <span className="hidden sm:inline text-sm font-normal text-muted-foreground">
                  (Squad Workload & Fair Dispatch Balance)
                </span>
              </h3>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
              เปรียบเทียบงานที่ถืออยู่ในมือ ความเร่งด่วน มูลค่า Save Cost / กำไร และความพร้อมของสมาชิกแต่ละทีม เพื่อช่วยกระจายงานใหม่อย่างโปร่งใสและยุติธรรม
            </p>
          </div>
        </div>

        {/* Unit Filter + Basis Switcher (Wraps cleanly inside container on every smartphone width) */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full xl:w-auto min-w-0">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200 text-[11px] w-full sm:w-auto min-w-0">
            {UNIT_FILTERS.map((u) => (
              <button
                key={u.key}
                type="button"
                onClick={() => setSelectedUnit(u.key)}
                className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                  selectedUnit === u.key
                    ? "bg-slate-900 text-white shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <span>{u.label}</span>
                <span
                  className={`text-[9.5px] font-mono px-1 rounded ${
                    selectedUnit === u.key ? "bg-white/20 text-white" : "bg-white text-slate-500"
                  }`}
                >
                  {unitCounts[u.key as keyof typeof unitCounts]}
                </span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200 text-[11px] w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setBalanceBasis("active")}
              className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer text-center whitespace-nowrap ${
                balanceBasis === "active"
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              เทียบงานถือในมือ
            </button>
            <button
              type="button"
              onClick={() => setBalanceBasis("total")}
              className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer text-center whitespace-nowrap ${
                balanceBasis === "total"
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              เทียบงานสะสมรวม
            </button>
          </div>
        </div>
      </div>

      {/* Fair Dispatch Advisor & Visual Tug-of-War Balance Meter */}
      <div
        className={`rounded-2xl p-3.5 sm:p-4 border flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 min-w-0 ${
          advisor.recommended === "alpha"
            ? "bg-blue-50/70 border-blue-200"
            : advisor.recommended === "beta"
            ? "bg-violet-50/70 border-violet-200"
            : "bg-emerald-50/70 border-emerald-200"
        }`}
      >
        <div className="space-y-1.5 flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] sm:text-[11px] font-extrabold text-white whitespace-nowrap shrink-0 ${
                advisor.recommended === "alpha"
                  ? "bg-blue-600"
                  : advisor.recommended === "beta"
                  ? "bg-violet-600"
                  : "bg-emerald-600"
              }`}
            >
              <Sparkles size={11} className="shrink-0" />
              <span>ข้อเสนอแนะการจ่ายงาน (Fair Dispatch)</span>
            </span>
            <span className="text-sm font-black text-slate-900">{advisor.headline}</span>
          </div>
          <p className="text-xs text-slate-700 leading-relaxed">{advisor.detail}</p>
        </div>

        {/* Head-to-Head Tug-of-War Meter (Clean Non-Wrapping Labels on Every Phone Width) */}
        <div className="w-full lg:w-[360px] shrink-0 bg-white/95 p-3 rounded-xl border border-slate-200/80 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold">
            <span className="text-blue-700 whitespace-nowrap flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0" />
              <span>Alpha: {alphaCompareVal} ({alphaSharePct}%)</span>
            </span>
            <span className="hidden sm:inline text-[10px] font-semibold text-slate-400 whitespace-nowrap">
              {balanceBasis === "active" ? "งานในมือ" : "งานสะสม"}
            </span>
            <span className="text-violet-700 whitespace-nowrap flex items-center gap-1">
              <span>Beta: {betaCompareVal} ({betaSharePct}%)</span>
              <span className="w-2.5 h-2.5 rounded-full bg-violet-600 shrink-0" />
            </span>
          </div>
          <div className="relative h-3 w-full rounded-full bg-slate-100 overflow-hidden flex">
            <div
              className="h-full bg-blue-600 transition-all duration-300"
              style={{ width: `${alphaSharePct}%` }}
            />
            <div
              className="h-full bg-violet-600 transition-all duration-300"
              style={{ width: `${betaSharePct}%` }}
            />
            {/* 50% Equilibrium Marker */}
            <div
              className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-0.5 bg-white shadow-xs"
              title="จุดสมดุล 50% : 50%"
            />
          </div>
        </div>
      </div>

      {/* Side-by-Side Squad Comparison Cards: Team Alpha vs Team Beta */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {renderSquadCard(alphaMetrics)}
        {renderSquadCard(betaMetrics)}
      </div>

      {/* Reconciliation Footer Strip: Unassigned Queue & Central Leadership */}
      <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-bold border ${
              unassignedStats.openCount > 0
                ? "bg-rose-50 text-rose-800 border-rose-200"
                : "bg-slate-50 text-slate-600 border-slate-200"
            }`}
          >
            <Inbox size={13} />
            <span>งานรอมอบหมายในคิว (Unassigned): {unassignedStats.openCount} งาน</span>
            {unassignedStats.urgentCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px] font-mono">
                ด่วน {unassignedStats.urgentCount}
              </span>
            )}
          </span>

          {centralStats.memberCount > 0 && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50/80 text-amber-900 border border-amber-200 font-semibold">
              <ShieldCheck size={13} className="text-amber-600" />
              <span>
                ทีม Delta ({centralStats.memberCount} คน): ถือในมือ{" "}
                <strong>{centralStats.activeCount}</strong> งาน • สะสม{" "}
                <strong>{centralStats.totalCount}</strong> งาน (฿{centralStats.portfolioValue.toLocaleString()})
              </span>
            </span>
          )}
        </div>

        <span className="text-[11px] text-slate-400">
          *ปรับรายชื่อสมาชิกในแต่ละทีมได้ที่ System Setup & Control ➔ Manage Team
        </span>
      </div>
    </div>
  );
}
