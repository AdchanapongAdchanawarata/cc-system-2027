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
  isSelfAssignedInternalBrief,
  resolveInternalTaskCreator,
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
  wideLayout?: boolean;
  disabled?: boolean;
}

const QUICK_PCT_PRESETS = [10, 20, 30, 50];

export default function SquadAssignmentConfigurator({
  brief,
  assignees,
  effectiveBaseVal,
  isPMProject = false,
  onApplyAssignment,
  onBeforeChange,
  compact = false,
  wideLayout = false,
  disabled = false,
}: SquadAssignmentConfiguratorProps) {
  const [crossPickerMode, setCrossPickerMode] = useState<"alpha" | "beta" | "central" | null>(null);
  const [showInternalHelperPicker, setShowInternalHelperPicker] = useState(false);

  const isAutoInternal = useMemo(() => isSelfAssignedInternalBrief(brief), [brief]);
  const internalCreator = useMemo(
    () => (isAutoInternal ? resolveInternalTaskCreator(brief, assignees) : null),
    [isAutoInternal, brief, assignees]
  );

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

  const handleSelectSquadTab = (target: "alpha" | "beta" | "central" | null) => {
    if (!guardChange()) return;
    setCrossPickerMode(null);

    if (target === null) {
      emit(null, null, []);
      return;
    }

    if (resolvedSquad === target) return;

    const targetRoster =
      target === "alpha" ? alphaMembers : target === "beta" ? betaMembers : centralMembers;
    const isCurrentHeaderInTarget = targetRoster.some((m) => m.id === currentHeaderId);

    const defaultHeader =
      isCurrentHeaderInTarget
        ? currentHeaderId
        : (targetRoster.find((m) => getMemberDefaultSquadRole(m) !== "admin")?.id ||
           targetRoster[0]?.id ||
           null);

    const filteredAsts = currentAssistants.filter((a) => a.assignee_id !== defaultHeader);
    emit(defaultHeader, target, filteredAsts);
  };

  const handleSetHeader = (memberId: string) => {
    if (!guardChange()) return;
    const activeSquad = resolvedSquad || "alpha";
    const nextAssistants = currentAssistants.filter((a) => a.assignee_id !== memberId);
    emit(memberId, activeSquad, nextAssistants);
  };

  const handleToggleParticipantRole = (
    memberId: string,
    role: "supporter" | "admin",
    sourceSquad?: "alpha" | "beta" | "central"
  ) => {
    if (!guardChange()) return;
    const activeSquad = resolvedSquad || "alpha";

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
    const nextAssistants = [...currentAssistants];

    if (existingIdx !== -1) {
      const existing = nextAssistants[existingIdx];
      if ((existing.squad_role || "supporter") === role) {
        nextAssistants.splice(existingIdx, 1);
      } else {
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

  const handleChangePercentage = (memberId: string, rawVal: string | number) => {
    if (!guardChange()) return;
    const parsed = typeof rawVal === "number" ? rawVal : parseInt(rawVal, 10);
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

  const handleDistributeEqual = () => {
    if (!guardChange()) return;
    const activeParticipantIds = [
      ...(currentHeaderId ? [currentHeaderId] : []),
      ...currentAssistants.map((a) => a.assignee_id).filter(Boolean),
    ];
    if (activeParticipantIds.length <= 1) return;

    const shares = distributeEqualPercentages(activeParticipantIds.length);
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

  // Selected Header always jumps to Position 1 via direct slot-swap with Base[0],
  // so every other bystander slot (2, 3, 4, 5) stays completely stationary without shifting!
  const { headerMember, nonHeaderRoster, orderedCompactRoster } = useMemo(() => {
    if (!currentHeaderId || activeRoster.length === 0) {
      return {
        headerMember: null,
        nonHeaderRoster: activeRoster,
        orderedCompactRoster: activeRoster,
      };
    }
    const hIdx = activeRoster.findIndex((m) => m.id === currentHeaderId);
    if (hIdx === -1) {
      return {
        headerMember: null,
        nonHeaderRoster: activeRoster,
        orderedCompactRoster: activeRoster,
      };
    }
    const swapped = [...activeRoster];
    if (hIdx > 0) {
      const temp = swapped[0];
      swapped[0] = swapped[hIdx];
      swapped[hIdx] = temp;
    }
    return {
      headerMember: swapped[0],
      nonHeaderRoster: swapped.slice(1),
      orderedCompactRoster: swapped,
    };
  }, [activeRoster, currentHeaderId]);

  const activeRosterIds = useMemo(() => new Set(activeRoster.map((m) => m.id)), [activeRoster]);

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

  // Special Streamlined Mode for Self-Submitted INTERNAL Tasks (IT70-*):
  // Team & Responsible Header are automatically bound to the person who filled out the task!
  if (isAutoInternal) {
    const lockedCreatorId = internalCreator?.memberId || currentHeaderId || "";
    const lockedSquad = internalCreator?.squad || resolvedSquad || "central";
    const lockedCreatorObj = assignees.find((a) => a.id === lockedCreatorId);
    const creatorSquads = lockedCreatorObj ? getMemberSquads(lockedCreatorObj) : [];
    const isCreatorDualSquad = creatorSquads.includes("alpha") && creatorSquads.includes("beta");
    const lockedCreatorName = lockedCreatorId
      ? resolveMemberName(lockedCreatorId, brief?.details?.historical_owner_name || brief?.coordinator_nickname)
      : brief?.coordinator_nickname || "ผู้กรอกงานภายใน";

    const availableInternalHelpers = (assignees || []).filter(
      (m: any) =>
        m.is_active !== false &&
        m.isActive !== false &&
        m.id !== lockedCreatorId &&
        !currentAssistants.some((a) => a.assignee_id === m.id)
    );

    return (
      <div className="w-full min-w-0 overflow-hidden space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <label className="text-[11px] text-slate-600 font-bold flex items-center gap-1.5">
            <Users size={12} className="text-slate-500 shrink-0" />
            <span>ทีมและผู้รับผิดชอบ (อัตโนมัติตามผู้กรอกงาน)</span>
          </label>
          {currentAssistants.length >= 1 && (
            <button
              type="button"
              disabled={disabled}
              onClick={handleDistributeEqual}
              className="text-[10.5px] font-bold text-indigo-700 hover:text-white bg-indigo-50 hover:bg-indigo-600 border border-indigo-200 px-2.5 py-0.5 rounded-full transition-all cursor-pointer flex items-center gap-1"
            >
              <Sparkles size={10} className="shrink-0" />
              <span>เฉลี่ย % เท่ากัน</span>
            </button>
          )}
        </div>

        <div
          className={`w-full min-w-0 overflow-hidden rounded-xl border p-2.5 space-y-2 ${
            lockedSquad === "alpha"
              ? "bg-blue-50/45 border-blue-200/85"
              : lockedSquad === "beta"
              ? "bg-violet-50/45 border-violet-200/85"
              : "bg-amber-50/45 border-amber-200/85"
          }`}
        >
          {/* Auto-Assigned Squad Header */}
          <div className="flex items-center justify-between gap-2 flex-wrap pb-1.5 border-b border-slate-200/60">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <span
                className={`inline-flex items-center gap-2 text-base sm:text-lg font-black uppercase tracking-tight leading-none ${
                  lockedSquad === "alpha"
                    ? "text-blue-700"
                    : lockedSquad === "beta"
                    ? "text-violet-700"
                    : "text-amber-700"
                }`}
              >
                <span
                  className={`w-1.5 h-5 rounded-full shrink-0 ${
                    lockedSquad === "alpha"
                      ? "bg-blue-600"
                      : lockedSquad === "beta"
                      ? "bg-violet-600"
                      : "bg-amber-500"
                  }`}
                />
                <span>
                  {lockedSquad === "alpha"
                    ? "TEAM ALPHA"
                    : lockedSquad === "beta"
                    ? "TEAM BETA"
                    : "TEAM DELTA"}
                </span>
              </span>
              <span className="text-[11px] font-bold text-slate-500">
                ผูกกับผู้บันทึกงานภายในอัตโนมัติ
              </span>
            </div>

            {isCreatorDualSquad && (
              <div className="inline-flex items-center p-0.5 rounded-lg bg-white border border-slate-200 text-[10px] font-bold">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => emit(lockedCreatorId, "alpha", currentAssistants)}
                  className={`px-2 py-0.5 rounded-md cursor-pointer ${
                    lockedSquad === "alpha" ? "bg-blue-600 text-white" : "text-slate-500"
                  }`}
                >
                  Alpha
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => emit(lockedCreatorId, "beta", currentAssistants)}
                  className={`px-2 py-0.5 rounded-md cursor-pointer ${
                    lockedSquad === "beta" ? "bg-violet-600 text-white" : "text-slate-500"
                  }`}
                >
                  Beta
                </button>
              </div>
            )}
          </div>

          {/* Locked Submitter / Header Card */}
          <div className="w-full min-w-0 overflow-hidden px-2.5 py-2 rounded-xl bg-white border border-amber-300 shadow-2xs ring-1 ring-amber-200/60">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <Assignee3DAvatarBadge name={lockedCreatorName} size={24} showBorder />
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-slate-900 truncate">
                    {lockedCreatorName}
                  </div>
                  <div className="text-[10px] text-amber-700 font-semibold flex items-center gap-1">
                    <Crown size={10} className="text-amber-500 shrink-0" />
                    <span>ผู้กรอกงาน (รับผิดชอบหลักอัตโนมัติ)</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 font-mono font-extrabold text-[11px]">
                  {lockedCreatorId ? Math.max(0, 100 - totalAssistantsPct) : 100}%
                </span>
                <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/80 text-emerald-700 font-mono font-bold text-[11px]">
                  ฿{Math.round((effectiveBaseVal * (lockedCreatorId ? Math.max(0, 100 - totalAssistantsPct) : 100)) / 100).toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* Optional Helpers / Supporters on Internal Task */}
          {currentAssistants.length > 0 && (
            <div
              className={
                wideLayout
                  ? "grid grid-cols-1 md:grid-cols-2 gap-2 pt-1.5 border-t border-slate-200/70"
                  : "space-y-1.5 pt-1 border-t border-slate-200/70"
              }
            >
              {currentAssistants.map((ast) => {
                const mName = resolveMemberName(ast.assignee_id, ast.historical_name);
                const astBaht = Math.round((effectiveBaseVal * (Number(ast.percentage) || 0)) / 100);
                const isAstAdmin = ast.squad_role === "admin";
                return (
                  <div
                    key={ast.assignee_id}
                    className="w-full min-w-0 overflow-hidden px-2.5 py-2 rounded-xl bg-white border border-indigo-200 shadow-2xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <Assignee3DAvatarBadge name={mName} size={20} showBorder />
                        <span className="text-xs font-bold text-slate-800 truncate">{mName}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200 gap-0.5">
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
                              emit(lockedCreatorId || null, lockedSquad, next);
                            }}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                              !isAstAdmin ? "bg-indigo-600 text-white" : "text-slate-500"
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
                              emit(lockedCreatorId || null, lockedSquad, next);
                            }}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                              isAstAdmin ? "bg-teal-600 text-white" : "text-slate-500"
                            }`}
                          >
                            Admin
                          </button>
                        </div>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => handleRemoveParticipant(ast.assignee_id)}
                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-full cursor-pointer"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>

                    <div className="pt-1 border-t border-slate-100 flex items-center justify-between gap-1.5 flex-wrap">
                      <div className="flex items-center gap-1">
                        {QUICK_PCT_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            disabled={disabled}
                            onClick={() => handleChangePercentage(ast.assignee_id, preset)}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold cursor-pointer border ${
                              ast.percentage === preset
                                ? "bg-indigo-600 text-white border-indigo-700"
                                : "bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            {preset}%
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                        <div className="w-[54px] h-[26px] relative flex items-center bg-slate-50 border border-slate-300 focus-within:bg-white rounded-md px-1.5">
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
                        <span className="px-2 h-[26px] rounded-md bg-emerald-50 border border-emerald-200/80 text-emerald-700 font-mono font-bold text-[11px] inline-flex items-center justify-end">
                          ฿{astBaht.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Optional Add Co-Worker Button for Internal Task */}
          {!disabled && availableInternalHelpers.length > 0 && (
            <div className="pt-0.5">
              <button
                type="button"
                onClick={() => setShowInternalHelperPicker((prev) => !prev)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 border border-slate-200 hover:border-indigo-300 transition-all cursor-pointer"
              >
                <Plus size={12} strokeWidth={2.5} />
                <span>เพิ่มผู้ช่วยร่วมทำ (แบ่ง % งาน)</span>
              </button>

              {showInternalHelperPicker && (
                <div className="mt-1.5 p-2.5 rounded-xl bg-white border border-slate-200 shadow-xs space-y-1.5">
                  <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-600">
                    <span>คลิกเลือกผู้ช่วยร่วมทำในภารกิจภายในนี้:</span>
                    <button
                      type="button"
                      onClick={() => setShowInternalHelperPicker(false)}
                      className="text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {availableInternalHelpers.map((m: any) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          if (!guardChange()) return;
                          const usedPct = currentAssistants.reduce(
                            (s, a) => s + (Number(a.percentage) || 0),
                            0
                          );
                          const isDefAdmin = getMemberDefaultSquadRole(m) === "admin";
                          const safePct = Math.max(5, Math.min(isDefAdmin ? 10 : 20, Math.max(5, 90 - usedPct)));
                          const nextAsts: AssistantAllocation[] = [
                            ...currentAssistants,
                            {
                              assignee_id: m.id,
                              percentage: safePct,
                              squad_role: isDefAdmin ? "admin" : "supporter",
                            },
                          ];
                          emit(lockedCreatorId || null, lockedSquad, nextAsts);
                          setShowInternalHelperPicker(false);
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 text-xs font-semibold text-slate-700 hover:text-indigo-800 transition-all cursor-pointer"
                      >
                        <Assignee3DAvatarBadge name={m.name} size={16} showBorder />
                        <span>{m.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 overflow-hidden space-y-3">
      {/* Step 1: Header + Team Alpha | Team Beta | Team Delta Segmented Selector */}
      <div
        className={
          wideLayout
            ? "flex flex-col md:flex-row md:items-center justify-between gap-2.5 min-w-0"
            : "min-w-0 space-y-1.5"
        }
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <label className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
            <Users size={13} className="text-slate-500 shrink-0" />
            <span>ทีมรับผิดชอบงาน (Team Alpha / Beta / Delta)</span>
          </label>
          <div className="flex items-center gap-1.5 flex-wrap">
            {isPMProject && (
              <span
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200/90 px-2 py-0.5 rounded-full"
                title="สัดส่วน % สะท้อนเข้าทั้งรายได้ (TR01) และกำไรสุทธิ (TR03)"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                คิดจาก % รายได้ & กำไร PM
              </span>
            )}
            {(currentHeaderId || currentAssistants.length > 0) && currentAssistants.length >= 1 && (
              <button
                type="button"
                disabled={disabled}
                onClick={handleDistributeEqual}
                className="text-[10.5px] font-bold text-indigo-700 hover:text-white bg-indigo-50 hover:bg-indigo-600 border border-indigo-200 px-2.5 py-0.5 rounded-full transition-all cursor-pointer flex items-center gap-1"
                title="เฉลี่ยสัดส่วน % ความรับผิดชอบเท่ากันเฉพาะคนที่ร่วมงานนี้"
              >
                <Sparkles size={10} className="shrink-0" />
                <span>เฉลี่ย % เท่ากัน</span>
              </button>
            )}
          </div>
        </div>

        <div
          className={`grid ${
            centralMembers.length > 0 ? "grid-cols-3" : "grid-cols-2"
          } gap-1 sm:gap-1.5 bg-white p-1 sm:p-1.5 rounded-2xl border border-slate-200/90 shadow-2xs ${
            wideLayout ? "w-full md:w-[470px] shrink-0" : "w-full"
          }`}
        >
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleSelectSquadTab("alpha")}
            className={`py-1.5 sm:py-2 px-1.5 sm:px-2.5 rounded-xl transition-colors flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer min-w-0 ${
              resolvedSquad === "alpha"
                ? "bg-blue-600 text-white shadow-xs"
                : "text-slate-700 hover:bg-blue-50 hover:text-blue-700"
            }`}
          >
            <span className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0 ${resolvedSquad === "alpha" ? "bg-white" : "bg-blue-500"}`} />
            <span className={`${compact ? "text-xs" : "text-xs sm:text-[15px]"} font-black tracking-tight truncate`}>
              ทีม Alpha
            </span>
            <span
              className={`text-[9.5px] sm:text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full shrink-0 ${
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
            className={`py-1.5 sm:py-2 px-1.5 sm:px-2.5 rounded-xl transition-colors flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer min-w-0 ${
              resolvedSquad === "beta"
                ? "bg-violet-600 text-white shadow-xs"
                : "text-slate-700 hover:bg-violet-50 hover:text-violet-700"
            }`}
          >
            <span className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0 ${resolvedSquad === "beta" ? "bg-white" : "bg-violet-500"}`} />
            <span className={`${compact ? "text-xs" : "text-xs sm:text-[15px]"} font-black tracking-tight truncate`}>
              ทีม Beta
            </span>
            <span
              className={`text-[9.5px] sm:text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full shrink-0 ${
                resolvedSquad === "beta" ? "bg-violet-500/80 text-white" : "bg-slate-100 text-slate-500"
              }`}
            >
              {betaMembers.length}
            </span>
          </button>

          {centralMembers.length > 0 && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => handleSelectSquadTab("central")}
              className={`py-1.5 sm:py-2 px-1.5 sm:px-2.5 rounded-xl transition-colors flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer min-w-0 ${
                resolvedSquad === "central"
                  ? "bg-amber-600 text-white shadow-xs"
                  : "text-slate-700 hover:bg-amber-50 hover:text-amber-700"
              }`}
            >
              <span className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0 ${resolvedSquad === "central" ? "bg-white" : "bg-amber-500"}`} />
              <span className={`${compact ? "text-xs" : "text-xs sm:text-[15px]"} font-black tracking-tight truncate`}>
                ทีม Delta
              </span>
              <span
                className={`text-[9.5px] sm:text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full shrink-0 ${
                  resolvedSquad === "central" ? "bg-amber-500/80 text-white" : "bg-slate-100 text-slate-500"
                }`}
              >
                {centralMembers.length}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Step 2: Unassigned Empty State OR Active Squad Member Matrix */}
      {resolvedSquad === null ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white/80 px-3 py-3.5 text-center text-xs text-slate-500">
          คลิกเลือก <strong className="text-blue-600">ทีม Alpha</strong>,{" "}
          <strong className="text-violet-600">ทีม Beta</strong> หรือ{" "}
          <strong className="text-amber-600">ทีม Delta</strong> ด้านบน เพื่อกำหนด{" "}
          <strong>Header</strong>, <strong>Supporter</strong> และ <strong>Admin</strong> พร้อมแบ่ง % ความรับผิดชอบ
        </div>
      ) : (
        <div
          className={`w-full min-w-0 overflow-hidden rounded-2xl border p-3.5 space-y-3 ${
            resolvedSquad === "alpha"
              ? "bg-blue-50/40 border-blue-200/80"
              : resolvedSquad === "beta"
              ? "bg-violet-50/40 border-violet-200/80"
              : "bg-amber-50/40 border-amber-200/80"
          }`}
        >
          {/* Squad Header Bar — Large Prominent Team Name */}
          <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-200/70 px-0.5 flex-wrap">
            <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
              <div className="flex items-center gap-2">
                <span
                  className={`w-1.5 h-6 rounded-full shrink-0 ${
                    resolvedSquad === "alpha"
                      ? "bg-blue-600"
                      : resolvedSquad === "beta"
                      ? "bg-violet-600"
                      : "bg-amber-500"
                  }`}
                />
                <span
                  className={`${
                    compact ? "text-base" : "text-lg sm:text-xl"
                  } font-black uppercase tracking-tight leading-none ${
                    resolvedSquad === "alpha"
                      ? "text-blue-700"
                      : resolvedSquad === "beta"
                      ? "text-violet-700"
                      : "text-amber-700"
                  }`}
                >
                  {resolvedSquad === "alpha"
                    ? "TEAM ALPHA"
                    : resolvedSquad === "beta"
                    ? "TEAM BETA"
                    : "TEAM DELTA"}
                </span>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                  resolvedSquad === "alpha"
                    ? "bg-blue-100/80 text-blue-800 border-blue-200"
                    : resolvedSquad === "beta"
                    ? "bg-violet-100/80 text-violet-800 border-violet-200"
                    : "bg-amber-100/80 text-amber-800 border-amber-200"
                }`}
              >
                {activeRoster.length} คน
              </span>
              <span className="text-xs font-semibold text-slate-500 truncate">
                เลือกบทบาทสมาชิกในโปรเจกต์
              </span>
            </div>
            <span className="text-[10.5px] text-slate-400 shrink-0 hidden sm:inline">
              คลิก Header เพื่อขึ้นตำแหน่งที่ 1 • คลิกซ้ำเพื่อยกเลิกบทบาท
            </span>
          </div>

          {/* Squad Roster Cards:
              - wideLayout: Pyramid Balance -> Position 1 (Header) centered on Top Row + Remaining Members in symmetrical 2-Column Grid below (2|3, 4|5)
              - compact: 1-Column Stack with Header at Position 1 */}
          {(() => {
            const renderMemberCard = (member: any) => {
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
                  className={`w-full min-w-0 overflow-hidden px-3 py-2.5 rounded-xl border transition-all ${
                    isHeader
                      ? "bg-white border-amber-300 shadow-xs ring-1 ring-amber-200/80"
                      : isAdminRole
                      ? "bg-white border-teal-300 shadow-2xs"
                      : isSupporter
                      ? "bg-white border-indigo-200 shadow-2xs"
                      : "bg-white/75 border-slate-200/80 hover:bg-white"
                  }`}
                >
                  {/* Top Row: Avatar + Name (Left) & Aligned 3-Role Switcher (Right — wraps cleanly on 320px phones) */}
                  <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5 sm:gap-2 min-w-0">
                    <div className="flex items-center gap-2 min-w-[105px] flex-1">
                      <Assignee3DAvatarBadge name={member.name} size={compact ? 22 : isHeader ? 26 : 24} showBorder />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`text-xs truncate ${
                              isActiveInProject ? "font-extrabold text-slate-900" : "font-semibold text-slate-700"
                            }`}
                          >
                            {member.name}
                          </span>
                          {isSharedBoth && (
                            <span
                              className="text-[8.5px] font-mono font-bold px-1 py-0.1 rounded bg-slate-100 text-slate-500 border border-slate-200 shrink-0"
                              title="สังกัดทั้งทีม Alpha และ Beta"
                            >
                              A+B
                            </span>
                          )}
                        </div>
                        {isDefaultAdmin && !isActiveInProject && (
                          <div className="text-[9.5px] text-teal-600 font-semibold leading-tight">
                            Admin ประจำทีม
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Unified Segmented Role Control */}
                    <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100/90 border border-slate-200/80 shrink-0 gap-0.5 ml-auto">
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => handleSetHeader(member.id)}
                        className={`px-1.5 sm:px-2 py-1 rounded-md text-[10px] sm:text-[10.5px] font-bold transition-colors flex items-center gap-1 cursor-pointer ${
                          isHeader
                            ? "bg-amber-500 text-white shadow-2xs"
                            : "text-slate-500 hover:text-amber-700 hover:bg-white"
                        }`}
                        title="ตั้งเป็น Header หลักของโปรเจกต์นี้ (ขึ้นตำแหน่งที่ 1)"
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
                        className={`px-1.5 sm:px-2 py-1 rounded-md text-[10px] sm:text-[10.5px] font-bold transition-colors cursor-pointer ${
                          isSupporter
                            ? "bg-indigo-600 text-white shadow-2xs"
                            : "text-slate-500 hover:text-indigo-700 hover:bg-white"
                        }`}
                        title="ร่วมเป็น Supporter แบ่ง % งาน (คลิกซ้ำเพื่อนำออก)"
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
                        className={`px-1.5 sm:px-2 py-1 rounded-md text-[10px] sm:text-[10.5px] font-bold transition-colors cursor-pointer ${
                          isAdminRole
                            ? "bg-teal-600 text-white shadow-2xs"
                            : isDefaultAdmin
                            ? "bg-teal-50 text-teal-700 hover:bg-teal-100"
                            : "text-slate-500 hover:text-teal-700 hover:bg-white"
                        }`}
                        title="รับผิดชอบงาน Admin ประจำโปรเจกต์และแบ่ง % งาน (คลิกซ้ำเพื่อนำออก)"
                      >
                        Admin
                      </button>
                    </div>
                  </div>

                  {/* Bottom Control Strip (Only shown inside card when active in project!) */}
                  {isHeader && (
                    <div className="mt-1.5 pt-1.5 border-t border-amber-100 flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-semibold text-amber-800 truncate">
                        สัดส่วนหัวหน้าโปรเจกต์ (คำนวณอัตโนมัติ)
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 font-mono font-extrabold text-[11px]">
                          {headerPct}%
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/80 text-emerald-700 font-mono font-bold text-[11px]">
                          ฿{headerBaht.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  )}

                  {!isHeader && astEntry && (
                    <div className="mt-1.5 pt-1.5 border-t border-slate-100 flex items-center justify-between gap-1.5 flex-wrap">
                      {/* 1-Click Quick % Presets */}
                      <div className="flex items-center gap-1">
                        {QUICK_PCT_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            disabled={disabled}
                            onClick={() => handleChangePercentage(member.id, preset)}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold transition-colors cursor-pointer border ${
                              astEntry.percentage === preset
                                ? isAdminRole
                                  ? "bg-teal-600 text-white border-teal-700"
                                  : "bg-indigo-600 text-white border-indigo-700"
                                : "bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            {preset}%
                          </button>
                        ))}
                      </div>

                      {/* Manual % Input + Baht Value */}
                      <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                        <div className="w-[54px] h-[26px] relative flex items-center bg-slate-50 border border-slate-300 focus-within:border-indigo-500 focus-within:bg-white rounded-md px-1.5">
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
                        <span className="px-2 h-[26px] rounded-md bg-emerald-50 border border-emerald-200/80 text-emerald-700 font-mono font-bold text-[11px] inline-flex items-center justify-end">
                          ฿{memberBaht.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              );
            };

            if (!wideLayout) {
              return (
                <div className="space-y-1.5">
                  {!currentHeaderId && (
                    <div className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                      <Crown size={12} className="text-amber-600 shrink-0" />
                      <span>กรุณาคลิกปุ่ม <strong>Header</strong> เพื่อระบุหัวหน้ารับผิดชอบหลัก 1 คน</span>
                    </div>
                  )}
                  {orderedCompactRoster.map((member) => renderMemberCard(member))}
                </div>
              );
            }

            return (
              <div className="space-y-2.5">
                {/* Position 1 (Top Centered Apex Slot for Header) */}
                <div className="flex justify-center">
                  <div className="w-full md:w-[calc(50%-0.3125rem)]">
                    {headerMember ? (
                      renderMemberCard(headerMember)
                    ) : (
                      <div className="text-xs font-semibold text-amber-800 bg-amber-50/90 border border-dashed border-amber-300 rounded-xl px-3.5 py-3 flex items-center justify-center gap-2">
                        <Crown size={13} className="text-amber-600 shrink-0" />
                        <span>คลิกปุ่ม <strong>Header</strong> ด้านล่างเพื่อขึ้นตำแหน่งที่ 1</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Positions 2, 3, 4, 5... (Symmetrical 2-Column Grid Below, Preserving Canonical Order) */}
                {nonHeaderRoster.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 items-start">
                    {nonHeaderRoster.map((member) => renderMemberCard(member))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Step 3: Cross-Team Supporters (+ Beta / + Alpha / + Delta) */}
          <div className="pt-2 border-t border-slate-200/70 space-y-2">
            {crossTeamAssistants.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10.5px] font-bold text-slate-600 flex items-center gap-1 px-0.5">
                  <UserCheck size={11} className="text-indigo-600 shrink-0" />
                  <span>ผู้ช่วยข้ามทีม (Cross-Team Supporters)</span>
                </div>
                <div className={wideLayout ? "grid grid-cols-1 md:grid-cols-2 gap-2" : "space-y-1.5"}>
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
                      className="w-full min-w-0 overflow-hidden px-2.5 py-2 rounded-xl bg-white border border-dashed border-indigo-300 shadow-2xs space-y-1.5"
                    >
                      {/* Cross-Team Row 1: Name + Squad Badge | Role Switcher + Remove */}
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          <Assignee3DAvatarBadge name={mName} size={22} showBorder />
                          <span className="text-xs font-extrabold text-slate-800 truncate">{mName}</span>
                          <span
                            className={`text-[9px] font-mono font-bold px-1.5 py-0.2 rounded-full uppercase shrink-0 ${
                              badgeSquad === "beta"
                                ? "bg-violet-100 text-violet-700 border border-violet-200"
                                : badgeSquad === "alpha"
                                ? "bg-blue-100 text-blue-700 border border-blue-200"
                                : "bg-amber-100 text-amber-700 border border-amber-200"
                            }`}
                          >
                            +{badgeSquad === "central" ? "delta" : badgeSquad}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200 gap-0.5">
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
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                                !isAstAdmin
                                  ? "bg-indigo-600 text-white shadow-2xs"
                                  : "text-slate-500 hover:text-indigo-700"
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
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                                isAstAdmin
                                  ? "bg-teal-600 text-white shadow-2xs"
                                  : "text-slate-500 hover:text-teal-700"
                              }`}
                            >
                              Admin
                            </button>
                          </div>
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => handleRemoveParticipant(ast.assignee_id)}
                            className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-full transition-colors cursor-pointer"
                            title="นำผู้ช่วยข้ามทีมออก"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      </div>

                      {/* Cross-Team Row 2: Quick % Presets | Manual % Input + Baht */}
                      <div className="pt-1 border-t border-slate-100 flex items-center justify-between gap-1.5 flex-wrap">
                        <div className="flex items-center gap-1">
                          {QUICK_PCT_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              disabled={disabled}
                              onClick={() => handleChangePercentage(ast.assignee_id, preset)}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold transition-colors cursor-pointer border ${
                                ast.percentage === preset
                                  ? isAstAdmin
                                    ? "bg-teal-600 text-white border-teal-700"
                                    : "bg-indigo-600 text-white border-indigo-700"
                                  : "bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100"
                              }`}
                            >
                              {preset}%
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                          <div className="w-[54px] h-[26px] relative flex items-center bg-slate-50 border border-slate-300 focus-within:border-indigo-500 focus-within:bg-white rounded-md px-1.5">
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
                          <span className="px-2 h-[26px] rounded-md bg-emerald-50 border border-emerald-200/80 text-emerald-700 font-mono font-bold text-[11px] inline-flex items-center justify-end">
                            ฿{astBaht.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
                </div>
              </div>
            )}

            {/* Cross-Team Action Buttons + Live Summary Footer */}
            <div
              className={
                wideLayout
                  ? "flex flex-col md:flex-row md:items-center justify-between gap-2 pt-0.5"
                  : "space-y-2 pt-0.5"
              }
            >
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
                    <Plus size={12} strokeWidth={2.5} className="shrink-0" />
                    <span>
                      {otherSquadId === "beta"
                        ? "Beta (ดึงคนช่วยทีม Beta)"
                        : "Alpha (ดึงคนช่วยทีม Alpha)"}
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
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 hover:bg-amber-600 text-amber-800 hover:text-white border border-amber-200 hover:border-amber-600 transition-all cursor-pointer shadow-2xs"
                  >
                    <Plus size={12} strokeWidth={2.5} className="shrink-0" />
                    <span>Delta (ดึงคนช่วยทีม Delta)</span>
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
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 transition-all cursor-pointer shadow-2xs"
                      >
                        <Plus size={12} strokeWidth={2.5} className="shrink-0" />
                        <span>Alpha (ดึงคนช่วยทีม Alpha)</span>
                      </button>
                    )}
                    {betaMembers.length > 0 && (
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() =>
                          setCrossPickerMode((prev) => (prev === "beta" ? null : "beta"))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-violet-50 hover:bg-violet-600 text-violet-700 hover:text-white border border-violet-200 transition-all cursor-pointer shadow-2xs"
                      >
                        <Plus size={12} strokeWidth={2.5} className="shrink-0" />
                        <span>Beta (ดึงคนช่วยทีม Beta)</span>
                      </button>
                    )}
                  </>
                )}
              </div>

              {/* Live 100% Validation & Role Breakdown Bar (Aligned on right in wideLayout) */}
              {totalAssistantsPct > 100 ? (
                <div className="text-[11px] text-rose-600 flex items-center gap-1.5 font-bold bg-rose-50 px-3 py-1.5 rounded-xl border border-rose-200">
                  <AlertCircle size={13} className="shrink-0" />
                  <span>
                    สัดส่วน Supporter + Admin รวมกันเกิน 100% ({totalAssistantsPct}%) กรุณาปรับให้รวมไม่เกิน 100%
                  </span>
                </div>
              ) : (
                currentHeaderId && (
                  <div className="text-[10.5px] text-slate-600 flex flex-wrap items-center justify-between gap-3 px-3 py-1.5 bg-white rounded-xl border border-slate-200/90 font-medium shadow-2xs">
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

            {/* Inline Cross-Team Member Picker */}
            {crossPickerMode && (
              <div className="p-2.5 rounded-xl bg-white border border-slate-200 shadow-xs space-y-1.5 animate-in fade-in duration-100">
                <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-600">
                  <span>
                    คลิกเลือกสมาชิกจาก{" "}
                    {crossPickerMode === "beta"
                      ? "ทีม Beta"
                      : crossPickerMode === "alpha"
                      ? "ทีม Alpha"
                      : "ทีม Delta"}{" "}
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
                        <span>{m.name}</span>
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
