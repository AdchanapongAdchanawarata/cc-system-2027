"use client";

import React, { useState, useMemo } from "react";
import { Users, Crown, Plus, ShieldCheck, Sparkles, X, AlertCircle, UserCheck } from "lucide-react";
import { Assignee3DAvatarBadge } from "@/components/Assignee3DAvatarBadge";
import {
  SquadId,
  getSquadMembers,
  getMemberSquads,
  getMemberDefaultSquadRole,
  getAssigneeFallbackName,
  getHistoricalMemberName,
  resolveTaskSquad,
} from "@/utils/memberProfile";
import { AssistantAllocation } from "@/utils/stats";
import { distributeEqualPercentages } from "@/config/goalFrameworkConfig";

export interface SquadAssignmentPayload {
  assigneeId: string | null;
  assignedSquad: "alpha" | "beta" | "central" | null;
  assistants: AssistantAllocation[];
}

interface SquadAssignmentConfiguratorProps {
  brief: any;
  assignees: any[];
  effectiveBaseVal: number;
  isPMProject?: boolean;
  onApplyAssignment: (payload: SquadAssignmentPayload) => void;
  onBeforeChange?: () => boolean;
  compact?: boolean;
  disabled?: boolean;
}

export default function SquadAssignmentConfigurator({
  brief,
  assignees,
  effectiveBaseVal,
  isPMProject = false,
  onApplyAssignment,
  onBeforeChange,
  compact = false,
  disabled = false,
}: SquadAssignmentConfiguratorProps) {
  const [crossPickerMode, setCrossPickerMode] = useState<"alpha" | "beta" | "central" | null>(null);

  const alphaMembers = useMemo(() => getSquadMembers(assignees, "alpha"), [assignees]);
  const betaMembers = useMemo(() => getSquadMembers(assignees, "beta"), [assignees]);
  const centralMembers = useMemo(
    () =>
      (assignees || []).filter((a: any) => {
        if (a.is_active === false || a.isActive === false) return false;
        return getMemberSquads(a).length === 0;
      }),
    [assignees]
  );

  const resolvedSquad = useMemo(() => resolveTaskSquad(brief, assignees), [brief, assignees]);
  const currentHeaderId: string = brief?.assignee_id || "";
  const currentAssistants: AssistantAllocation[] = useMemo(() => {
    const raw = Array.isArray(brief?.details?.assistants) ? brief.details.assistants : [];
    return raw
      .filter((a: any) => a && (a.assignee_id || a.historical_name) && Number(a.percentage) > 0)
      .map((a: any) => ({
        assignee_id: String(a.assignee_id || ""),
        percentage: Math.max(0, Math.min(100, Math.round(Number(a.percentage) || 0))),
        squad_role: a.squad_role === "admin" ? "admin" : "supporter",
        source_squad: a.source_squad,
        historical_name: a.historical_name || a.name,
      }));
  }, [brief?.details?.assistants]);

  const guardChange = (): boolean => {
    if (disabled) return false;
    if (onBeforeChange && !onBeforeChange()) return false;
    return true;
  };

  const emit = (
    nextHeaderId: string | null,
    nextSquad: "alpha" | "beta" | "central" | null,
    nextAssistants: AssistantAllocation[]
  ) => {
    const cleaned = nextAssistants.filter(
      (a) => a.assignee_id && a.assignee_id !== nextHeaderId && Number(a.percentage) > 0
    );
    onApplyAssignment({
      assigneeId: nextHeaderId || null,
      assignedSquad: nextSquad,
      assistants: cleaned,
    });
  };

  // Select Team Tab (Alpha / Beta / Central / Unassigned)
  const handleSelectSquadTab = (target: "alpha" | "beta" | "central" | null) => {
    if (!guardChange()) return;
    setCrossPickerMode(null);

    if (target === null) {
      // Move to Unassigned
      emit(null, null, []);
      return;
    }

    if (resolvedSquad === target) return;

    const targetRoster =
      target === "alpha" ? alphaMembers : target === "beta" ? betaMembers : centralMembers;
    const isCurrentHeaderInTarget = targetRoster.some((m) => m.id === currentHeaderId);

    // Keep current header if they also belong to target team; otherwise pick the first non-admin member of target team as initial Header
    const defaultHeader =
      isCurrentHeaderInTarget
        ? currentHeaderId
        : (targetRoster.find((m) => getMemberDefaultSquadRole(m) !== "admin")?.id ||
           targetRoster[0]?.id ||
           null);

    // Filter out new header from existing assistants if present
    const filteredAsts = currentAssistants.filter((a) => a.assignee_id !== defaultHeader);
    emit(defaultHeader, target, filteredAsts);
  };

  // Designate a member as Header of this project
  const handleSetHeader = (memberId: string) => {
    if (!guardChange()) return;
    const activeSquad = resolvedSquad || "alpha";
    const nextAssistants = currentAssistants.filter((a) => a.assignee_id !== memberId);
    emit(memberId, activeSquad, nextAssistants);
  };

  // Toggle or switch role for a member (Supporter vs Admin vs Off)
  const handleToggleParticipantRole = (
    memberId: string,
    role: "supporter" | "admin",
    sourceSquad?: "alpha" | "beta" | "central"
  ) => {
    if (!guardChange()) return;
    const activeSquad = resolvedSquad || "alpha";

    // If this person is currently Header and clicks Supporter/Admin, only allow if another squad member can take Header or keep prompt clear
    let nextHeader: string | null = currentHeaderId || null;
    if (currentHeaderId === memberId) {
      const roster =
        activeSquad === "alpha" ? alphaMembers : activeSquad === "beta" ? betaMembers : centralMembers;
      const fallbackHeader = roster.find(
        (m) => m.id !== memberId && getMemberDefaultSquadRole(m) !== "admin"
      );
      nextHeader = fallbackHeader ? fallbackHeader.id : null;
    }

    const existingIdx = currentAssistants.findIndex((a) => a.assignee_id === memberId);
    let nextAssistants = [...currentAssistants];

    if (existingIdx !== -1) {
      const existing = nextAssistants[existingIdx];
      if ((existing.squad_role || "supporter") === role) {
        // Toggle OFF
        nextAssistants.splice(existingIdx, 1);
      } else {
        // Switch between Supporter <-> Admin
        nextAssistants[existingIdx] = {
          ...existing,
          squad_role: role,
        };
      }
    } else {
      const usedPct = nextAssistants.reduce((s, a) => s + (Number(a.percentage) || 0), 0);
      const defaultPct = role === "admin" ? 10 : 20;
      const safePct = Math.max(5, Math.min(defaultPct, Math.max(5, 90 - usedPct)));
      nextAssistants.push({
        assignee_id: memberId,
        percentage: safePct,
        squad_role: role,
        source_squad: sourceSquad,
      });
    }

    emit(nextHeader, activeSquad, nextAssistants);
  };

  // Update individual percentage
  const handleChangePercentage = (memberId: string, rawVal: string) => {
    if (!guardChange()) return;
    const parsed = parseInt(rawVal, 10);
    const pct = isNaN(parsed) ? 0 : Math.max(0, Math.min(100, parsed));
    const nextAssistants = currentAssistants.map((a) =>
      a.assignee_id === memberId ? { ...a, percentage: pct } : a
    );
    onApplyAssignment({
      assigneeId: currentHeaderId || null,
      assignedSquad: resolvedSquad,
      assistants: nextAssistants,
    });
  };

  const handleBlurPercentage = (memberId: string) => {
    const target = currentAssistants.find((a) => a.assignee_id === memberId);
    if (!target) return;
    if (!target.percentage || target.percentage <= 0) {
      const nextAssistants = currentAssistants.filter((a) => a.assignee_id !== memberId);
      emit(currentHeaderId || null, resolvedSquad, nextAssistants);
    }
  };

  const handleRemoveParticipant = (memberId: string) => {
    if (!guardChange()) return;
    const nextAssistants = currentAssistants.filter((a) => a.assignee_id !== memberId);
    emit(currentHeaderId || null, resolvedSquad, nextAssistants);
  };

  // 1-Click Equal % Split across Header + Active Supporters + Active Admin
  const handleDistributeEqual = () => {
    if (!guardChange()) return;
    const activeParticipantIds = [
      ...(currentHeaderId ? [currentHeaderId] : []),
      ...currentAssistants.map((a) => a.assignee_id).filter(Boolean),
    ];
    if (activeParticipantIds.length <= 1) return;

    const shares = distributeEqualPercentages(activeParticipantIds.length);
    // Index 0 goes to Header (implicit 100 - sum(assistants)), indices 1..N-1 go to assistants
    const offset = currentHeaderId ? 1 : 0;
    const nextAssistants = currentAssistants.map((a, idx) => ({
      ...a,
      percentage: Math.round(shares[idx + offset] || 10),
    }));
    emit(currentHeaderId || null, resolvedSquad, nextAssistants);
  };

  const activeRoster = useMemo(() => {
    if (resolvedSquad === "alpha") return alphaMembers;
    if (resolvedSquad === "beta") return betaMembers;
    if (resolvedSquad === "central") return centralMembers;
    return [];
  }, [resolvedSquad, alphaMembers, betaMembers, centralMembers]);

  const activeRosterIds = useMemo(() => new Set(activeRoster.map((m) => m.id)), [activeRoster]);

  // Cross-team participants (assistants or header who are NOT in activeRoster)
  const crossTeamAssistants = useMemo(
    () => currentAssistants.filter((a) => !activeRosterIds.has(a.assignee_id)),
    [currentAssistants, activeRosterIds]
  );

  const otherSquadId: SquadId | null =
    resolvedSquad === "alpha" ? "beta" : resolvedSquad === "beta" ? "alpha" : null;
  const otherSquadMembers = useMemo(() => {
    if (!otherSquadId) return [];
    const base = otherSquadId === "alpha" ? alphaMembers : betaMembers;
    return base.filter(
      (m) =>
        !activeRosterIds.has(m.id) &&
        m.id !== currentHeaderId &&
        !currentAssistants.some((a) => a.assignee_id === m.id)
    );
  }, [otherSquadId, alphaMembers, betaMembers, activeRosterIds, currentHeaderId, currentAssistants]);

  const availableCentralCrossMembers = useMemo(() => {
    return centralMembers.filter(
      (m) =>
        !activeRosterIds.has(m.id) &&
        m.id !== currentHeaderId &&
        !currentAssistants.some((a) => a.assignee_id === m.id)
    );
  }, [centralMembers, activeRosterIds, currentHeaderId, currentAssistants]);

  const totalAssistantsPct = currentAssistants.reduce(
    (sum, a) => sum + (Number(a.percentage) || 0),
    0
  );
  const headerPct = currentHeaderId ? Math.max(0, 100 - totalAssistantsPct) : 0;
  const headerBaht = Math.round((effectiveBaseVal * headerPct) / 100);

  const resolveMemberName = (id: string, historical?: string) => {
    const found = assignees.find((a) => a.id === id);
    return (
      found?.name ||
      getAssigneeFallbackName(id) ||
      getHistoricalMemberName(id, historical) ||
      "สมาชิก"
    );
  };

  return (
    <div className="space-y-2.5">
      {/* Step 1: Team Alpha / Team Beta / Unassigned Segmented Selector */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-[11px] text-slate-600 font-bold flex items-center gap-1.5">
            <Users size={12} className="text-slate-500" />
            <span>ทีมรับผิดชอบงาน (Team Alpha / Beta)</span>
          </label>
          {isPMProject && (
            <span
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200/90 px-2 py-0.5 rounded-full"
              title="สัดส่วน % สะท้อนเข้าทั้งรายได้ (TR01) และกำไรสุทธิ (TR03)"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              คิดจาก % รายได้ & กำไร PM
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1.5 bg-white p-1 rounded-xl border border-slate-200/90 shadow-2xs">
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleSelectSquadTab("alpha")}
            className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              resolvedSquad === "alpha"
                ? "bg-blue-600 text-white shadow-xs"
                : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${resolvedSquad === "alpha" ? "bg-white" : "bg-blue-500"}`} />
            <span>ทีม Alpha</span>
            <span
              className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                resolvedSquad === "alpha" ? "bg-blue-500/80 text-white" : "bg-slate-100 text-slate-500"
              }`}
            >
              {alphaMembers.length}
            </span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => handleSelectSquadTab("beta")}
            className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              resolvedSquad === "beta"
                ? "bg-violet-600 text-white shadow-xs"
                : "text-slate-600 hover:bg-violet-50 hover:text-violet-700"
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${resolvedSquad === "beta" ? "bg-white" : "bg-violet-500"}`} />
            <span>ทีม Beta</span>
            <span
              className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                resolvedSquad === "beta" ? "bg-violet-500/80 text-white" : "bg-slate-100 text-slate-500"
              }`}
            >
              {betaMembers.length}
            </span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => handleSelectSquadTab(null)}
            className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition-all flex items-center justify-center gap-1 cursor-pointer ${
              resolvedSquad === null
                ? "bg-slate-800 text-white shadow-xs"
                : "text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            }`}
          >
            <span>รอมอบหมาย</span>
          </button>
        </div>

        {/* Optional Central Team Switcher (for Management / Specialist Leads: จ๊อบ, วา, ก้อง) */}
        {centralMembers.length > 0 && (
          <div className="mt-1.5 flex items-center justify-between px-1">
            <button
              type="button"
              disabled={disabled}
              onClick={() => handleSelectSquadTab("central")}
              className={`text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full border transition-all cursor-pointer flex items-center gap-1 ${
                resolvedSquad === "central"
                  ? "bg-amber-600 text-white border-amber-700 font-bold"
                  : "bg-white text-slate-500 border-slate-200 hover:border-amber-300 hover:text-amber-700"
              }`}
            >
              <ShieldCheck size={11} />
              <span>ทีมส่วนกลาง / หัวหน้าสายงาน ({centralMembers.length})</span>
            </button>

            {(currentHeaderId || currentAssistants.length > 0) && currentAssistants.length >= 1 && (
              <button
                type="button"
                disabled={disabled}
                onClick={handleDistributeEqual}
                className="text-[10.5px] font-bold text-indigo-700 hover:text-white bg-indigo-50 hover:bg-indigo-600 border border-indigo-200 px-2.5 py-0.5 rounded-full transition-all cursor-pointer flex items-center gap-1"
                title="เฉลี่ยสัดส่วน % ความรับผิดชอบเท่ากันเฉพาะคนที่ร่วมงานนี้"
              >
                <Sparkles size={10} />
                <span>เฉลี่ย % เท่ากัน</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Step 2: Unassigned Empty State OR Active Squad Member Matrix */}
      {resolvedSquad === null ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white/70 px-3 py-3 text-center text-[11px] text-slate-500">
          คลิกเลือก <strong className="text-blue-600">ทีม Alpha</strong> หรือ{" "}
          <strong className="text-violet-600">ทีม Beta</strong> ด้านบน เพื่อกำหนด{" "}
          <strong>Header</strong>, <strong>Supporter</strong> และ <strong>Admin</strong> พร้อมแบ่ง % ความรับผิดชอบ
        </div>
      ) : (
        <div
          className={`rounded-xl border p-2.5 space-y-2 ${
            resolvedSquad === "alpha"
              ? "bg-blue-50/40 border-blue-200/80"
              : resolvedSquad === "beta"
              ? "bg-violet-50/40 border-violet-200/80"
              : "bg-amber-50/40 border-amber-200/80"
          }`}
        >
          {/* Squad Header Bar */}
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-slate-700">
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-mono uppercase tracking-wider text-white ${
                  resolvedSquad === "alpha"
                    ? "bg-blue-600"
                    : resolvedSquad === "beta"
                    ? "bg-violet-600"
                    : "bg-amber-600"
                }`}
              >
                {resolvedSquad === "alpha"
                  ? "TEAM ALPHA"
                  : resolvedSquad === "beta"
                  ? "TEAM BETA"
                  : "CENTRAL LEAD"}
              </span>
              <span>เลือกบทบาทสมาชิกในโปรเจกต์ ({activeRoster.length} คน)</span>
            </div>
            {centralMembers.length === 0 && currentAssistants.length >= 1 && (
              <button
                type="button"
                disabled={disabled}
                onClick={handleDistributeEqual}
                className="text-[10.5px] font-bold text-indigo-700 hover:text-white bg-indigo-50 hover:bg-indigo-600 border border-indigo-200 px-2 py-0.5 rounded-full transition-all cursor-pointer flex items-center gap-1"
              >
                <Sparkles size={10} />
                <span>เฉลี่ย % เท่ากัน</span>
              </button>
            )}
          </div>

          {!currentHeaderId && (
            <div className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
              <Crown size={12} className="text-amber-600 shrink-0" />
              <span>กรุณาคลิกปุ่ม <strong>Header</strong> เพื่อระบุหัวหน้ารับผิดชอบหลักของโปรเจกต์นี้ 1 คน</span>
            </div>
          )}

          {/* Squad Roster Rows */}
          <div className="space-y-1.5">
            {activeRoster.map((member) => {
              const isHeader = currentHeaderId === member.id;
              const astEntry = currentAssistants.find((a) => a.assignee_id === member.id);
              const isSupporter = Boolean(astEntry && (astEntry.squad_role || "supporter") === "supporter");
              const isAdminRole = Boolean(astEntry && astEntry.squad_role === "admin");
              const isDefaultAdmin = getMemberDefaultSquadRole(member) === "admin";
              const isSharedBoth =
                getMemberSquads(member).includes("alpha") && getMemberSquads(member).includes("beta");

              const memberPct = isHeader ? headerPct : astEntry ? astEntry.percentage : 0;
              const memberBaht = Math.round((effectiveBaseVal * memberPct) / 100);
              const isActiveInProject = isHeader || isSupporter || isAdminRole;

              return (
                <div
                  key={member.id}
                  className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl border transition-all ${
                    isHeader
                      ? "bg-white border-amber-300 shadow-xs ring-1 ring-amber-200/70"
                      : isAdminRole
                      ? "bg-white border-teal-300 shadow-2xs"
                      : isSupporter
                      ? "bg-white border-indigo-200 shadow-2xs"
                      : "bg-white/60 border-slate-200/70 opacity-80 hover:opacity-100"
                  }`}
                >
                  {/* Member Avatar + Name */}
                  <div className="flex items-center gap-2 min-w-[105px] flex-1 truncate">
                    <Assignee3DAvatarBadge name={member.name} size={compact ? 20 : 22} showBorder />
                    <div className="min-w-0 truncate">
                      <div className="flex items-center gap-1">
                        <span className="text-xs font-bold text-slate-800 truncate">{member.name}</span>
                        {isSharedBoth && (
                          <span
                            className="text-[9px] font-mono font-bold px-1 py-0.1 rounded bg-slate-100 text-slate-500 border border-slate-200 shrink-0"
                            title="สังกัดทั้งทีม Alpha และ Beta"
                          >
                            A+B
                          </span>
                        )}
                      </div>
                      {isDefaultAdmin && !isActiveInProject && (
                        <div className="text-[9.5px] text-teal-600 font-semibold leading-none">
                          Admin ประจำทีม
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Role Pills: Header | Supporter | Admin */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => handleSetHeader(member.id)}
                      className={`px-2 py-1 rounded-lg text-[10.5px] font-bold transition-all flex items-center gap-1 cursor-pointer border ${
                        isHeader
                          ? "bg-amber-500 text-white border-amber-600 shadow-2xs"
                          : "bg-slate-50 text-slate-500 border-slate-200 hover:border-amber-300 hover:text-amber-700 hover:bg-amber-50"
                      }`}
                      title="ตั้งเป็น Header หลักของโปรเจกต์นี้"
                    >
                      <Crown size={10} className={isHeader ? "text-white" : "text-amber-500"} />
                      <span>Header</span>
                    </button>

                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        handleToggleParticipantRole(
                          member.id,
                          "supporter",
                          resolvedSquad === "alpha" || resolvedSquad === "beta" ? resolvedSquad : "central"
                        )
                      }
                      className={`px-2 py-1 rounded-lg text-[10.5px] font-bold transition-all cursor-pointer border ${
                        isSupporter
                          ? "bg-indigo-600 text-white border-indigo-700 shadow-2xs"
                          : "bg-slate-50 text-slate-500 border-slate-200 hover:border-indigo-300 hover:text-indigo-700 hover:bg-indigo-50"
                      }`}
                      title="ร่วมเป็น Supporter แบ่ง % งาน"
                    >
                      Supporter
                    </button>

                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        handleToggleParticipantRole(
                          member.id,
                          "admin",
                          resolvedSquad === "alpha" || resolvedSquad === "beta" ? resolvedSquad : "central"
                        )
                      }
                      className={`px-2 py-1 rounded-lg text-[10.5px] font-bold transition-all cursor-pointer border ${
                        isAdminRole
                          ? "bg-teal-600 text-white border-teal-700 shadow-2xs"
                          : isDefaultAdmin
                          ? "bg-teal-50/70 text-teal-700 border-teal-200 hover:bg-teal-100"
                          : "bg-slate-50 text-slate-500 border-slate-200 hover:border-teal-300 hover:text-teal-700 hover:bg-teal-50"
                      }`}
                      title="รับผิดชอบงาน Admin ประจำโปรเจกต์และแบ่ง % งาน"
                    >
                      Admin
                    </button>
                  </div>

                  {/* % Share Input / Header Auto-% + Live Baht */}
                  <div className="flex items-center justify-end gap-1.5 min-w-[126px] shrink-0 ml-auto">
                    {isHeader ? (
                      <>
                        <div
                          className="w-[56px] h-[28px] rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-mono font-extrabold text-[11px] flex items-center justify-center"
                          title="สัดส่วน % ของ Header (คำนวณอัตโนมัติจาก 100% หักลบ Supporter และ Admin)"
                        >
                          {headerPct}%
                        </div>
                        <div className="min-w-[64px] h-[28px] px-2 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-700 font-mono font-bold text-[11px] flex items-center justify-end">
                          ฿{headerBaht.toLocaleString()}
                        </div>
                      </>
                    ) : astEntry ? (
                      <>
                        <div className="w-[56px] h-[28px] relative flex items-center bg-white border border-slate-300 focus-within:border-indigo-500 rounded-lg px-1.5">
                          <input
                            type="number"
                            min={1}
                            max={100}
                            disabled={disabled}
                            value={astEntry.percentage === 0 ? "" : astEntry.percentage}
                            onChange={(e) => handleChangePercentage(member.id, e.target.value)}
                            onBlur={() => handleBlurPercentage(member.id)}
                            className="w-full bg-transparent pr-3 text-[11px] text-center font-mono font-bold text-slate-800 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <span className="absolute right-1.5 text-[10px] font-bold text-slate-400 pointer-events-none">
                            %
                          </span>
                        </div>
                        <div className="min-w-[64px] h-[28px] px-2 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-700 font-mono font-bold text-[11px] flex items-center justify-end">
                          ฿{memberBaht.toLocaleString()}
                        </div>
                      </>
                    ) : (
                      <span className="text-[10.5px] text-slate-400 italic pr-1">ไม่ได้ร่วมงานนี้</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Step 3: Cross-Team Supporters (+ Beta / + Alpha / + ส่วนกลาง) */}
          <div className="pt-2 border-t border-slate-200/70 space-y-1.5">
            {crossTeamAssistants.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10.5px] font-bold text-slate-600 flex items-center gap-1 px-0.5">
                  <UserCheck size={11} className="text-indigo-600" />
                  <span>ผู้ช่วยข้ามทีม (Cross-Team Supporters)</span>
                </div>
                {crossTeamAssistants.map((ast) => {
                  const mName = resolveMemberName(ast.assignee_id, ast.historical_name);
                  const memberObj = assignees.find((a) => a.id === ast.assignee_id);
                  const mSquads = memberObj ? getMemberSquads(memberObj) : [];
                  const badgeSquad =
                    ast.source_squad ||
                    (mSquads.includes("beta") && resolvedSquad === "alpha"
                      ? "beta"
                      : mSquads.includes("alpha") && resolvedSquad === "beta"
                      ? "alpha"
                      : "central");
                  const astBaht = Math.round((effectiveBaseVal * (Number(ast.percentage) || 0)) / 100);
                  const isAstAdmin = ast.squad_role === "admin";

                  return (
                    <div
                      key={ast.assignee_id}
                      className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-white border border-dashed border-indigo-300 shadow-2xs"
                    >
                      <div className="flex items-center gap-1.5 min-w-[110px] flex-1 truncate">
                        <Assignee3DAvatarBadge name={mName} size={20} showBorder />
                        <span className="text-xs font-bold text-slate-800 truncate">{mName}</span>
                        <span
                          className={`text-[9px] font-mono font-bold px-1.5 py-0.2 rounded-full uppercase shrink-0 ${
                            badgeSquad === "beta"
                              ? "bg-violet-100 text-violet-700 border border-violet-200"
                              : badgeSquad === "alpha"
                              ? "bg-blue-100 text-blue-700 border border-blue-200"
                              : "bg-amber-100 text-amber-700 border border-amber-200"
                          }`}
                        >
                          +{badgeSquad}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            if (!guardChange()) return;
                            const next = currentAssistants.map((item) =>
                              item.assignee_id === ast.assignee_id
                                ? { ...item, squad_role: "supporter" as const }
                                : item
                            );
                            emit(currentHeaderId || null, resolvedSquad, next);
                          }}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer border ${
                            !isAstAdmin
                              ? "bg-indigo-600 text-white border-indigo-700"
                              : "bg-slate-50 text-slate-500 border-slate-200"
                          }`}
                        >
                          Supporter
                        </button>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            if (!guardChange()) return;
                            const next = currentAssistants.map((item) =>
                              item.assignee_id === ast.assignee_id
                                ? { ...item, squad_role: "admin" as const }
                                : item
                            );
                            emit(currentHeaderId || null, resolvedSquad, next);
                          }}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer border ${
                            isAstAdmin
                              ? "bg-teal-600 text-white border-teal-700"
                              : "bg-slate-50 text-slate-500 border-slate-200"
                          }`}
                        >
                          Admin
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                        <div className="w-[54px] h-[28px] relative flex items-center bg-white border border-slate-300 focus-within:border-indigo-500 rounded-lg px-1.5">
                          <input
                            type="number"
                            min={1}
                            max={100}
                            disabled={disabled}
                            value={ast.percentage === 0 ? "" : ast.percentage}
                            onChange={(e) => handleChangePercentage(ast.assignee_id, e.target.value)}
                            onBlur={() => handleBlurPercentage(ast.assignee_id)}
                            className="w-full bg-transparent pr-3 text-[11px] text-center font-mono font-bold text-slate-800 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <span className="absolute right-1.5 text-[10px] font-bold text-slate-400 pointer-events-none">
                            %
                          </span>
                        </div>
                        <div className="min-w-[62px] h-[28px] px-2 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-700 font-mono font-bold text-[11px] flex items-center justify-end">
                          ฿{astBaht.toLocaleString()}
                        </div>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => handleRemoveParticipant(ast.assignee_id)}
                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-full transition-colors cursor-pointer"
                          title="นำผู้ช่วยข้ามทีมออก"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Cross-Team Action Buttons (+ Beta / + Alpha / + ส่วนกลาง) */}
            <div className="flex items-center justify-between gap-1.5 flex-wrap pt-0.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                {otherSquadId && otherSquadMembers.length > 0 && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      setCrossPickerMode((prev) => (prev === otherSquadId ? null : otherSquadId))
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all cursor-pointer shadow-2xs ${
                      otherSquadId === "beta"
                        ? "bg-violet-50 hover:bg-violet-600 text-violet-700 hover:text-white border-violet-200 hover:border-violet-600"
                        : "bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border-blue-200 hover:border-blue-600"
                    }`}
                  >
                    <Plus size={11} strokeWidth={2.5} />
                    <span>
                      {otherSquadId === "beta"
                        ? "+ Beta (ดึงคนช่วยทีม Beta)"
                        : "+ Alpha (ดึงคนช่วยทีม Alpha)"}
                    </span>
                  </button>
                )}

                {resolvedSquad !== "central" && availableCentralCrossMembers.length > 0 && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      setCrossPickerMode((prev) => (prev === "central" ? null : "central"))
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white hover:bg-amber-50 text-slate-600 hover:text-amber-800 border border-slate-200 hover:border-amber-300 transition-all cursor-pointer"
                  >
                    <Plus size={11} />
                    <span>+ ส่วนกลาง</span>
                  </button>
                )}

                {resolvedSquad === "central" && (
                  <>
                    {alphaMembers.length > 0 && (
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() =>
                          setCrossPickerMode((prev) => (prev === "alpha" ? null : "alpha"))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 transition-all cursor-pointer"
                      >
                        <Plus size={11} />
                        <span>+ Alpha</span>
                      </button>
                    )}
                    {betaMembers.length > 0 && (
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() =>
                          setCrossPickerMode((prev) => (prev === "beta" ? null : "beta"))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-violet-50 hover:bg-violet-600 text-violet-700 hover:text-white border border-violet-200 transition-all cursor-pointer"
                      >
                        <Plus size={11} />
                        <span>+ Beta</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Inline Cross-Team Member Picker */}
            {crossPickerMode && (
              <div className="p-2 rounded-xl bg-white border border-slate-200 shadow-xs space-y-1.5 animate-in fade-in duration-100">
                <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-600">
                  <span>
                    เลือกสมาชิกจาก{" "}
                    {crossPickerMode === "beta"
                      ? "ทีม Beta"
                      : crossPickerMode === "alpha"
                      ? "ทีม Alpha"
                      : "ส่วนกลาง"}{" "}
                    เพื่อเพิ่มเป็น Supporter:
                  </span>
                  <button
                    type="button"
                    onClick={() => setCrossPickerMode(null)}
                    className="text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(crossPickerMode === "alpha"
                    ? alphaMembers
                    : crossPickerMode === "beta"
                    ? betaMembers
                    : centralMembers
                  )
                    .filter(
                      (m) =>
                        !activeRosterIds.has(m.id) &&
                        m.id !== currentHeaderId &&
                        !currentAssistants.some((a) => a.assignee_id === m.id)
                    )
                    .map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          handleToggleParticipantRole(m.id, "supporter", crossPickerMode);
                          setCrossPickerMode(null);
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 text-xs font-semibold text-slate-700 hover:text-indigo-800 transition-all cursor-pointer"
                      >
                        <Assignee3DAvatarBadge name={m.name} size={16} showBorder />
                        <span>+ {m.name}</span>
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>

          {/* Step 4: Live 100% Validation & Role Breakdown Bar */}
          {totalAssistantsPct > 100 ? (
            <div className="text-[11px] text-rose-600 flex items-center gap-1.5 font-bold bg-rose-50 px-3 py-1.5 rounded-xl border border-rose-200">
              <AlertCircle size={13} className="shrink-0" />
              <span>
                สัดส่วน Supporter + Admin รวมกันเกิน 100% ({totalAssistantsPct}%) กรุณาปรับให้รวมไม่เกิน 100%
              </span>
            </div>
          ) : (
            currentHeaderId && (
              <div className="text-[10.5px] text-slate-600 flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 bg-white rounded-xl border border-slate-200/90 font-medium shadow-2xs">
                <span>
                  👑 Header:{" "}
                  <strong className="text-slate-800">
                    {resolveMemberName(currentHeaderId, brief?.details?.historical_owner_name)} ({headerPct}%)
                  </strong>{" "}
                  <span className="font-mono font-bold text-emerald-700">
                    ฿{headerBaht.toLocaleString()}
                  </span>
                </span>
                {currentAssistants.length > 0 && (
                  <span>
                    🤝 ทีมร่วม ({currentAssistants.length} คน):{" "}
                    <strong className="text-slate-800">{totalAssistantsPct}%</strong>{" "}
                    <span className="font-mono font-bold text-emerald-700">
                      ฿{Math.round((effectiveBaseVal * totalAssistantsPct) / 100).toLocaleString()}
                    </span>
                  </span>
                )}
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}
