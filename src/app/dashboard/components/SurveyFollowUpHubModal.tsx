"use client";

import React, { useState, useMemo, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Star,
  Copy,
  Check,
  ExternalLink,
  Search,
  CheckCircle2,
  Clock,
  Send,
  User,
  Users,
  Mail,
  LayoutList,
  Sparkles,
  RotateCcw,
  Link2,
  Layers,
  RefreshCw,
} from "lucide-react";
import ModernSelect, { ModernSelectOption } from "@/components/ModernSelect";
import { createClient } from "@/utils/supabase/client";
import {
  getPendingSurveyTasks,
  buildSurveyFollowUpMessage,
  isBriefAlreadyEvaluated,
} from "@/utils/dataIntegrityGuard";
import { isR3Task, isCcPmProject } from "@/utils/okrSettings";
import { openSafeGmailCompose } from "@/utils/gmailComposeHelper";
import {
  ensureCoreOperationalAssignees,
  sortMembersByCanonicalOrder,
  getHistoricalMemberName,
  resolveTaskSquad,
  parseMemberRecord,
} from "@/utils/memberProfile";

interface SurveyFollowUpHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  briefs: any[];
  assignees: any[];
  onSelectBrief?: (brief: any) => void;
}

function getBriefCode(b: any): string {
  return (
    b?.details?.task_code ||
    b?.details?.rsp_code ||
    b?.details?.idc_code ||
    b?.details?.project_code ||
    `CC-${String(b?.id || "").slice(0, 4).toUpperCase()}`
  );
}

function encodeSelectedShortIds(tasks: any[]): string {
  return tasks
    .map((b) => String(b?.id || "").trim().slice(0, 8))
    .filter((s) => s.length >= 6)
    .join(",");
}

function CustomCheckbox({
  checked,
  indeterminate = false,
  onClick,
  ariaLabel,
  size = "md",
}: {
  checked: boolean;
  indeterminate?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  ariaLabel?: string;
  size?: "sm" | "md";
}) {
  const dim = size === "sm" ? "w-4 h-4 rounded-[5px]" : "w-[18px] h-[18px] rounded-[6px]";
  const isActive = checked || indeterminate;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className={`${dim} border flex items-center justify-center transition-all shrink-0 cursor-pointer ${
        isActive
          ? "bg-[#FF6200] border-[#FF6200] text-white shadow-2xs"
          : "bg-white border-slate-300 hover:border-slate-400 text-transparent"
      }`}
    >
      {indeterminate && !checked ? (
        <span className="w-2 h-0.5 bg-white rounded-full block" />
      ) : (
        <Check size={size === "sm" ? 11 : 12} strokeWidth={3} />
      )}
    </button>
  );
}

export default function SurveyFollowUpHubModal({
  isOpen,
  onClose,
  briefs,
  assignees,
  onSelectBrief,
}: SurveyFollowUpHubModalProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [unitFilter, setUnitFilter] = useState<string>("all");
  const [assigneeFilter, setAssigneeFilter] = useState<string>("all");
  const [includeAssistantTasks, setIncludeAssistantTasks] = useState<boolean>(false);
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<"grouped" | "list">("grouped");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedLinkOnlyId, setCopiedLinkOnlyId] = useState<string | null>(null);
  const [gmailSentId, setGmailSentId] = useState<string | null>(null);
  const [liveBriefPatches, setLiveBriefPatches] = useState<Record<string, any>>({});
  const [isSyncingLive, setIsSyncingLive] = useState<boolean>(false);

  // Live Real-time Anti-Duplicate Guard: Sync latest survey statuses directly from Supabase whenever modal opens
  const refreshLiveSurveyStatuses = React.useCallback(async () => {
    setIsSyncingLive(true);
    try {
      const supabase = createClient();
      const { data } = await supabase
        .from("briefs")
        .select("id, status, completed_at, details")
        .eq("status", "completed");
      if (Array.isArray(data)) {
        const patchMap: Record<string, any> = {};
        for (const row of data) {
          if (row?.id) patchMap[String(row.id)] = row;
        }
        setLiveBriefPatches(patchMap);
      }
    } catch {
      // Keep prop snapshot on network error
    } finally {
      setIsSyncingLive(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setSelectedTaskIds([]);
    } else {
      refreshLiveSurveyStatuses();
    }
  }, [isOpen, refreshLiveSurveyStatuses]);

  const syncedBriefs = useMemo(() => {
    if (!Array.isArray(briefs)) return [];
    if (Object.keys(liveBriefPatches).length === 0) return briefs;
    return briefs.map((b) => {
      const patch = b?.id ? liveBriefPatches[String(b.id)] : undefined;
      if (!patch) return b;
      return {
        ...b,
        status: patch.status || b.status,
        completed_at: patch.completed_at || b.completed_at,
        details: patch.details || b.details,
      };
    });
  }, [briefs, liveBriefPatches]);

  const operationalAssignees = useMemo(
    () => sortMembersByCanonicalOrder(ensureCoreOperationalAssignees(assignees || [])),
    [assignees]
  );

  const assigneeMap = useMemo(() => {
    const map: Record<string, string> = {};
    (assignees || []).forEach((a: any) => {
      if (a?.id) map[a.id] = a.name || "ทีม CC";
    });
    operationalAssignees.forEach((a: any) => {
      if (a?.id && !map[a.id]) map[a.id] = a.name || "ทีม CC";
    });
    return map;
  }, [assignees, operationalAssignees]);

  const resolveOwnerName = (brief: any): string => {
    if (!brief) return "ทีม CC";
    if (brief.assignee_id) {
      if (assigneeMap[brief.assignee_id]) return assigneeMap[brief.assignee_id];
      const hist = getHistoricalMemberName(brief.assignee_id);
      if (hist) return hist;
    }
    return brief.details?.assignee_name || "ยังไม่ระบุ";
  };

  const completedTasksStats = useMemo(() => {
    const validCompleted = (syncedBriefs || []).filter((b) => {
      if (!b || b.status !== "completed") return false;
      const d = b.details || {};
      return !d.is_deleted && !d.is_permanently_deleted && !d.is_test;
    });
    const evaluated = validCompleted.filter(
      (b) => b.details?.survey_status !== "declined" && isBriefAlreadyEvaluated(b)
    );
    const pending = getPendingSurveyTasks(syncedBriefs);
    return {
      totalCompleted: validCompleted.length,
      evaluatedCount: evaluated.length,
      pendingList: pending,
    };
  }, [syncedBriefs]);

  // Unit counts for ModernSelect
  const unitOptions: ModernSelectOption[] = useMemo(() => {
    const list = completedTasksStats.pendingList;
    const countOf = (u: string) =>
      list.filter((b) => (b.unit || "").toLowerCase() === u).length;

    return [
      {
        value: "all",
        label: "ทุก Unit",
        desc: "แสดงงานรอประเมินทุกสายงานของทีม CC",
        badge: `${list.length}`,
        icon: <Layers size={13} className="text-slate-500" />,
      },
      {
        value: "creative",
        label: "Creative Design",
        desc: "งานออกแบบกราฟิก อัตลักษณ์ และสื่อสิ่งพิมพ์",
        badge: `${countOf("creative")}`,
        icon: <span className="w-2 h-2 rounded-full bg-violet-500 inline-block" />,
      },
      {
        value: "content",
        label: "Content",
        desc: "งานเขียนบทความ คอนเทนต์ และผลิตวิดีโอ",
        badge: `${countOf("content")}`,
        icon: <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />,
      },
      {
        value: "pr",
        label: "PR",
        desc: "งานข่าวประชาสัมพันธ์ สื่อมวลชน และอีเวนต์",
        badge: `${countOf("pr")}`,
        icon: <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" />,
      },
      {
        value: "internal",
        label: "Internal / PM",
        desc: "งานบริหารโครงการภายในและโครงการสร้างรายได้",
        badge: `${countOf("internal")}`,
        icon: <span className="w-2 h-2 rounded-full bg-slate-700 inline-block" />,
      },
    ];
  }, [completedTasksStats.pendingList]);

  const unitScopedPending = useMemo(() => {
    return completedTasksStats.pendingList.filter((b) => {
      if (unitFilter !== "all" && (b.unit || "").toLowerCase() !== unitFilter) {
        return false;
      }
      return true;
    });
  }, [completedTasksStats.pendingList, unitFilter]);

  const assigneeFilterMeta = useMemo(() => {
    let alphaCount = 0;
    let betaCount = 0;
    let deltaCount = 0;
    let unassignedCount = 0;

    const ownerCountById: Record<string, number> = {};
    const assistantOnlyCountById: Record<string, number> = {};
    const extraMembers = new Map<string, string>();

    const knownIds = new Set(operationalAssignees.map((a: any) => String(a.id)));

    for (const b of unitScopedPending) {
      const sq = resolveTaskSquad(b, operationalAssignees);
      if (sq === "alpha") alphaCount++;
      else if (sq === "beta") betaCount++;
      else if (sq === "central") deltaCount++;

      if (!b.assignee_id) {
        unassignedCount++;
      } else {
        const ownerId = String(b.assignee_id);
        ownerCountById[ownerId] = (ownerCountById[ownerId] || 0) + 1;
        if (!knownIds.has(ownerId) && !extraMembers.has(ownerId)) {
          const fallbackName =
            assigneeMap[ownerId] ||
            getHistoricalMemberName(ownerId) ||
            b.details?.assignee_name ||
            "อดีตสมาชิก";
          extraMembers.set(ownerId, fallbackName);
        }
      }

      const asts = Array.isArray(b.details?.assistants) ? b.details.assistants : [];
      for (const ast of asts) {
        const astId = ast?.assignee_id ? String(ast.assignee_id) : "";
        if (astId && Number(ast?.percentage) > 0 && astId !== String(b.assignee_id || "")) {
          assistantOnlyCountById[astId] = (assistantOnlyCountById[astId] || 0) + 1;
        }
      }
    }

    const formatCleanUnitLabel = (u: string): string => {
      const clean = (u || "").split("|")[0].trim().toLowerCase();
      if (clean === "creative") return "Creative Design";
      if (clean === "content") return "Content";
      if (clean === "pr") return "PR";
      if (clean === "internal") return "Internal / PM";
      if (clean === "all") return "CC Team";
      return "CC Team";
    };

    const memberOptions = [
      ...operationalAssignees.map((a: any) => {
        const parsed = parseMemberRecord(a);
        return {
          id: String(a.id),
          name: String(a.name || "สมาชิก"),
          cleanUnitLabel: formatCleanUnitLabel(parsed.unit),
          fullName: parsed.fullName || "",
          ownerCount: ownerCountById[String(a.id)] || 0,
          assistantCount: assistantOnlyCountById[String(a.id)] || 0,
        };
      }),
      ...Array.from(extraMembers.entries()).map(([id, name]) => ({
        id,
        name,
        cleanUnitLabel: "ข้อมูลงานย้อนหลัง",
        fullName: "",
        ownerCount: ownerCountById[id] || 0,
        assistantCount: assistantOnlyCountById[id] || 0,
      })),
    ];

    return {
      alphaCount,
      betaCount,
      deltaCount,
      unassignedCount,
      memberOptions,
      assistantOnlyCountById,
    };
  }, [unitScopedPending, operationalAssignees, assigneeMap]);

  // ModernSelect options for Assignee & Squad matching reference app dropdown UI
  const assigneeSelectOptions: ModernSelectOption[] = useMemo(() => {
    const opts: ModernSelectOption[] = [
      {
        value: "all",
        label: "ทุกผู้รับผิดชอบ",
        desc: "แสดงงานรอประเมินของสมาชิกทุกคนในทีม",
        badge: `${unitScopedPending.length}`,
        icon: <Users size={13} className="text-slate-500" />,
      },
      {
        value: "squad:alpha",
        label: "ทีม Alpha",
        desc: "Squad Alpha • กรองเฉพาะงานของทีม Alpha",
        badge: `${assigneeFilterMeta.alphaCount} งาน`,
        group: "กรองตามทีม (Squad)",
        icon: <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" />,
      },
      {
        value: "squad:beta",
        label: "ทีม Beta",
        desc: "Squad Beta • กรองเฉพาะงานของทีม Beta",
        badge: `${assigneeFilterMeta.betaCount} งาน`,
        group: "กรองตามทีม (Squad)",
        icon: <span className="w-2.5 h-2.5 rounded-full bg-violet-600 inline-block" />,
      },
      {
        value: "squad:delta",
        label: "ทีม Delta",
        desc: "Squad Delta • ทีมส่วนกลางและบริหารจัดการ",
        badge: `${assigneeFilterMeta.deltaCount} งาน`,
        group: "กรองตามทีม (Squad)",
        icon: <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />,
      },
    ];

    for (const m of assigneeFilterMeta.memberOptions) {
      const roleDesc =
        m.assistantCount > 0
          ? `${m.cleanUnitLabel} • รอประเมิน ${m.ownerCount} งาน (ร่วมช่วย +${m.assistantCount})`
          : `${m.cleanUnitLabel} • รอประเมิน ${m.ownerCount} งาน`;

      opts.push({
        value: m.id,
        label: m.name,
        desc: roleDesc,
        badge: `${m.ownerCount} งาน`,
        group: "กรองรายบุคคล (Assignee)",
        icon: <User size={13} className="text-slate-400" />,
      });
    }

    if (assigneeFilterMeta.unassignedCount > 0) {
      opts.push({
        value: "unassigned",
        label: "ยังไม่ระบุผู้รับผิดชอบ",
        desc: "งานที่ยังไม่ได้ผูกชื่อผู้รับผิดชอบหลัก",
        badge: `${assigneeFilterMeta.unassignedCount} งาน`,
        group: "กรองรายบุคคล (Assignee)",
      });
    }

    return opts;
  }, [unitScopedPending.length, assigneeFilterMeta]);

  const activeMemberAssistantCount = useMemo(() => {
    if (
      assigneeFilter === "all" ||
      assigneeFilter === "unassigned" ||
      assigneeFilter.startsWith("squad:")
    ) {
      return 0;
    }
    return assigneeFilterMeta.assistantOnlyCountById[assigneeFilter] || 0;
  }, [assigneeFilter, assigneeFilterMeta]);

  const filteredPending = useMemo(() => {
    return unitScopedPending.filter((b) => {
      if (assigneeFilter !== "all") {
        if (assigneeFilter === "squad:alpha") {
          if (resolveTaskSquad(b, operationalAssignees) !== "alpha") return false;
        } else if (assigneeFilter === "squad:beta") {
          if (resolveTaskSquad(b, operationalAssignees) !== "beta") return false;
        } else if (assigneeFilter === "squad:delta") {
          if (resolveTaskSquad(b, operationalAssignees) !== "central") return false;
        } else if (assigneeFilter === "unassigned") {
          if (b.assignee_id) return false;
        } else {
          const isPrimaryOwner = String(b.assignee_id || "") === assigneeFilter;
          const isAssistant =
            includeAssistantTasks &&
            Array.isArray(b.details?.assistants) &&
            b.details.assistants.some(
              (ast: any) =>
                String(ast?.assignee_id || "") === assigneeFilter && Number(ast?.percentage) > 0
            );
          if (!isPrimaryOwner && !isAssistant) return false;
        }
      }

      if (!searchQuery.trim()) return true;
      const q = searchQuery.trim().toLowerCase();
      const code = getBriefCode(b).toLowerCase();
      const name = (b.project_name || "").toLowerCase();
      const requester = (b.coordinator_nickname || b.details?.client_name || "").toLowerCase();
      const team = (b.decision_maker || b.details?.team || "").toLowerCase();
      const owner = resolveOwnerName(b).toLowerCase();
      return (
        code.includes(q) ||
        name.includes(q) ||
        requester.includes(q) ||
        team.includes(q) ||
        owner.includes(q)
      );
    });
  }, [
    unitScopedPending,
    assigneeFilter,
    includeAssistantTasks,
    operationalAssignees,
    searchQuery,
    assigneeMap,
  ]);

  const groupedByRequester = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        requesterName: string;
        teamName: string;
        email: string;
        tasks: any[];
      }
    >();

    for (const b of filteredPending) {
      const rawRequester = (
        b.coordinator_nickname ||
        b.details?.client_name ||
        "ไม่ระบุผู้สั่ง"
      )
        .toString()
        .trim();
      const rawTeam = (b.decision_maker || b.details?.team || "STeP").toString().trim();
      const rawEmail = (b.requester_email || b.details?.email || "").toString().trim();
      const normKey = `${rawRequester.toLowerCase()}__${rawTeam.toLowerCase()}`;

      if (!groups.has(normKey)) {
        groups.set(normKey, {
          key: normKey,
          requesterName: rawRequester,
          teamName: rawTeam,
          email: rawEmail,
          tasks: [],
        });
      }
      const entry = groups.get(normKey)!;
      if (!entry.email && rawEmail) entry.email = rawEmail;
      entry.tasks.push(b);
    }

    return Array.from(groups.values()).sort((a, b) => b.tasks.length - a.tasks.length);
  }, [filteredPending]);

  const selectedIdSet = useMemo(() => new Set(selectedTaskIds), [selectedTaskIds]);

  // Only include tasks currently matching active filters so switching Assignee never leaks previous person's selections
  const selectedTasksList = useMemo(
    () => filteredPending.filter((b) => selectedIdSet.has(String(b.id))),
    [filteredPending, selectedIdSet]
  );

  const allVisibleSelected =
    filteredPending.length > 0 && selectedTasksList.length === filteredPending.length;
  const someVisibleSelected =
    selectedTasksList.length > 0 && selectedTasksList.length < filteredPending.length;

  const selectedRequesterGroups = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        requesterName: string;
        teamName: string;
        email: string;
        tasks: any[];
      }
    >();
    for (const b of selectedTasksList) {
      const rawRequester = (
        b.coordinator_nickname ||
        b.details?.client_name ||
        "ไม่ระบุผู้สั่ง"
      )
        .toString()
        .trim();
      const rawTeam = (b.decision_maker || b.details?.team || "STeP").toString().trim();
      const rawEmail = (b.requester_email || b.details?.email || "").toString().trim();
      const normKey = `${rawRequester.toLowerCase()}__${rawTeam.toLowerCase()}`;
      if (!groups.has(normKey)) {
        groups.set(normKey, {
          key: normKey,
          requesterName: rawRequester,
          teamName: rawTeam,
          email: rawEmail,
          tasks: [],
        });
      }
      const entry = groups.get(normKey)!;
      if (!entry.email && rawEmail) entry.email = rawEmail;
      entry.tasks.push(b);
    }
    return Array.from(groups.values());
  }, [selectedTasksList]);

  if (!isOpen || typeof document === "undefined") return null;

  const toggleSelectTask = (briefId: string) => {
    const normId = String(briefId);
    setSelectedTaskIds((prev) =>
      prev.includes(normId) ? prev.filter((id) => id !== normId) : [...prev, normId]
    );
  };

  const toggleSelectGroupTasks = (tasks: any[]) => {
    const groupIds = tasks.map((b) => String(b.id));
    const everySelected = groupIds.length > 0 && groupIds.every((id) => selectedIdSet.has(id));
    if (everySelected) {
      const removeSet = new Set(groupIds);
      setSelectedTaskIds((prev) => prev.filter((id) => !removeSet.has(id)));
    } else {
      setSelectedTaskIds((prev) => {
        const next = new Set(prev);
        groupIds.forEach((id) => next.add(id));
        return Array.from(next);
      });
    }
  };

  const toggleSelectAllVisible = () => {
    const visibleIds = filteredPending.map((b) => String(b.id));
    if (allVisibleSelected) {
      setSelectedTaskIds([]);
    } else {
      setSelectedTaskIds(visibleIds);
    }
  };

  const buildBundledFollowUpMessage = (group: {
    requesterName: string;
    teamName: string;
    tasks: any[];
  }) => {
    const origin =
      typeof window !== "undefined"
        ? window.location.origin
        : "https://cc-system-2027.vercel.app";

    const shortIds = encodeSelectedShortIds(group.tasks);

    const bundleSurveyUrl =
      group.tasks.length === 1
        ? buildSurveyFollowUpMessage(group.tasks[0]).surveyUrl
        : `${origin}/survey?requester=${encodeURIComponent(
            group.requesterName
          )}&team=${encodeURIComponent(group.teamName)}${
            shortIds ? `&ids=${encodeURIComponent(shortIds)}` : ""
          }`;

    const lines = group.tasks.map((b, idx) => {
      const code = getBriefCode(b);
      const { surveyUrl } = buildSurveyFollowUpMessage(b);
      return `${idx + 1}. [${code}] ${b.project_name}\n   👉 ประเมินงานนี้: ${surveyUrl}`;
    });

    const previewLimit = 3;
    const shortTaskPreview = group.tasks.slice(0, previewLimit).map((b, idx) => {
      const code = getBriefCode(b);
      const shortTitle =
        String(b.project_name || "").length > 52
          ? `${String(b.project_name).slice(0, 52)}...`
          : b.project_name;
      return `${idx + 1}. [${code}] ${shortTitle}`;
    });
    const remainingCount = Math.max(0, group.tasks.length - previewLimit);

    const subject = `[ทีม CC STeP] ขอความอนุเคราะห์ประเมินความพึงพอใจผลงาน (${group.tasks.length} รายการ) - คุณ${group.requesterName}`;

    const bundleBanner =
      group.tasks.length > 1
        ? `⭐ ประเมินรวดเดียวครบทั้ง ${group.tasks.length} รายการในลิงก์เดียว:\n👉 ${bundleSurveyUrl}\n\n`
        : "";

    const message =
      `สวัสดีครับ/ค่ะ คุณ${group.requesterName} (${group.teamName})\n` +
      `ทีมสร้างสรรค์และการสื่อสาร (CC TEAM - CMU STeP) ขอขอบพระคุณที่ไว้วางใจใช้บริการของทีมครับ 🙏✨\n\n` +
      bundleBanner +
      `รายละเอียดผลงานที่ส่งมอบเรียบร้อยแล้ว (${group.tasks.length} รายการ):\n\n` +
      lines.join("\n\n") +
      `\n\nทุกความคิดเห็นของท่านมีความสำคัญต่อการยกระดับบริการของทีม CC ตามมาตรฐาน ISO 9001:2015 ขอขอบพระคุณเป็นอย่างยิ่งครับ/ค่ะ ❤️`;

    const gmailCompactBody =
      `เรียน คุณ${group.requesterName} (${group.teamName})\n\n` +
      `ทีมสร้างสรรค์และการสื่อสาร (CC TEAM - STeP) ขอความอนุเคราะห์ประเมินความพึงพอใจผลงานที่ส่งมอบแล้ว จำนวน ${group.tasks.length} รายการ\n\n` +
      `⭐ คลิกประเมินผลงานทั้งหมดในลิงก์เดียว (รองรับประเมินรวดเดียวทุกงาน):\n` +
      `${bundleSurveyUrl}\n\n` +
      `รายการผลงาน:\n` +
      shortTaskPreview.join("\n") +
      (remainingCount > 0
        ? `\n...และอีก ${remainingCount} รายการ (ดูครบทั้ง ${group.tasks.length} รายการได้ในลิงก์ด้านบน)`
        : "") +
      `\n\nขอขอบพระคุณเป็นอย่างยิ่งครับ/ค่ะ\nทีมสร้างสรรค์และการสื่อสาร (CC TEAM - CMU STeP)`;

    return { subject, message, gmailCompactBody, bundleSurveyUrl };
  };

  const buildSelectedBatchPayload = () => {
    const origin =
      typeof window !== "undefined"
        ? window.location.origin
        : "https://cc-system-2027.vercel.app";

    if (selectedRequesterGroups.length === 1) {
      const onlyGroup = selectedRequesterGroups[0];
      const built = buildBundledFollowUpMessage(onlyGroup);
      return {
        toEmails: onlyGroup.email || "",
        subject: built.subject,
        message: built.message,
        gmailCompactBody: built.gmailCompactBody,
        bundleSurveyUrl: built.bundleSurveyUrl,
      };
    }

    const shortIds = encodeSelectedShortIds(selectedTasksList);
    const combinedSurveyUrl =
      selectedTasksList.length === 1
        ? buildSurveyFollowUpMessage(selectedTasksList[0]).surveyUrl
        : `${origin}/survey?ids=${encodeURIComponent(shortIds)}`;

    const sections = selectedRequesterGroups.map((grp) => {
      const grpShortIds = encodeSelectedShortIds(grp.tasks);
      const grpUrl =
        grp.tasks.length === 1
          ? buildSurveyFollowUpMessage(grp.tasks[0]).surveyUrl
          : `${origin}/survey?requester=${encodeURIComponent(
              grp.requesterName
            )}&team=${encodeURIComponent(grp.teamName)}&ids=${encodeURIComponent(grpShortIds)}`;

      const taskLines = grp.tasks.map((b, idx) => {
        const code = getBriefCode(b);
        const { surveyUrl } = buildSurveyFollowUpMessage(b);
        return `   ${idx + 1}. [${code}] ${b.project_name}\n      👉 ${surveyUrl}`;
      });

      return (
        `📌 คุณ${grp.requesterName} (${grp.teamName}) — ${grp.tasks.length} รายการ` +
        (grp.tasks.length > 1 ? `\n   ⭐ ประเมินรวดเดียว: ${grpUrl}` : "") +
        `\n` +
        taskLines.join("\n")
      );
    });

    const uniqueEmails = Array.from(
      new Set(
        selectedTasksList
          .map((b) => String(b.requester_email || b.details?.email || "").trim())
          .filter(Boolean)
      )
    );

    const subject = `[ทีม CC STeP] ขอความอนุเคราะห์ประเมินความพึงพอใจผลงานที่ส่งมอบแล้ว (${selectedTasksList.length} รายการ)`;

    const message =
      `สวัสดีครับ/ค่ะ 🙏✨\n` +
      `ทีมสร้างสรรค์และการสื่อสาร (CC TEAM - CMU STeP) ขอความอนุเคราะห์ประเมินความพึงพอใจผลงานที่ส่งมอบเรียบร้อยแล้ว รวม ${selectedTasksList.length} รายการ ดังนี้ครับ/ค่ะ\n\n` +
      sections.join("\n\n") +
      `\n\nทุกความคิดเห็นของท่านมีความสำคัญต่อการยกระดับบริการของทีม CC ตามมาตรฐาน ISO 9001:2015 ขอขอบพระคุณเป็นอย่างยิ่งครับ/ค่ะ ❤️`;

    const shortPreview = selectedTasksList.slice(0, 4).map((b, idx) => {
      const code = getBriefCode(b);
      const req = b.coordinator_nickname || b.details?.client_name || "ผู้สั่งงาน";
      const shortTitle =
        String(b.project_name || "").length > 44
          ? `${String(b.project_name).slice(0, 44)}...`
          : b.project_name;
      return `${idx + 1}. [${code}] ${shortTitle} (คุณ${req})`;
    });
    const rem = Math.max(0, selectedTasksList.length - 4);

    const gmailCompactBody =
      `เรียน ผู้รับบริการทุกท่าน\n\n` +
      `ทีมสร้างสรรค์และการสื่อสาร (CC TEAM - STeP) ขอความอนุเคราะห์ประเมินความพึงพอใจผลงานที่ส่งมอบแล้ว จำนวน ${selectedTasksList.length} รายการ\n\n` +
      `⭐ คลิกประเมินผลงานที่เลือกได้ในลิงก์เดียว:\n` +
      `${combinedSurveyUrl}\n\n` +
      `รายการผลงาน:\n` +
      shortPreview.join("\n") +
      (rem > 0 ? `\n...และอีก ${rem} รายการ` : "") +
      `\n\nขอขอบพระคุณเป็นอย่างยิ่งครับ/ค่ะ\nทีมสร้างสรรค์และการสื่อสาร (CC TEAM - CMU STeP)`;

    return {
      toEmails: uniqueEmails.join(", "),
      subject,
      message,
      gmailCompactBody,
      bundleSurveyUrl: combinedSurveyUrl,
    };
  };

  const handleCopySelectedBatchLine = () => {
    if (selectedTasksList.length === 0) return;
    const { message } = buildSelectedBatchPayload();
    if (navigator.clipboard) {
      navigator.clipboard.writeText(message);
      setCopiedId("batch_selected_line");
      setTimeout(() => setCopiedId(null), 2500);
    }
  };

  const handleCopySelectedBatchUrlOnly = () => {
    if (selectedTasksList.length === 0) return;
    const { bundleSurveyUrl } = buildSelectedBatchPayload();
    if (navigator.clipboard) {
      navigator.clipboard.writeText(bundleSurveyUrl);
      setCopiedLinkOnlyId("batch_selected_url");
      setTimeout(() => setCopiedLinkOnlyId(null), 2500);
    }
  };

  const handleSendSelectedBatchGmail = () => {
    if (selectedTasksList.length === 0) return;
    const { toEmails, subject, message, gmailCompactBody } = buildSelectedBatchPayload();
    openSafeGmailCompose({
      to: toEmails,
      subject,
      body: selectedTasksList.length <= 2 ? message : gmailCompactBody,
      fallbackShortBody: gmailCompactBody,
      fullClipboardText: message,
    });
    setGmailSentId("batch_selected_gmail");
    setTimeout(() => setGmailSentId(null), 3000);
  };

  const handleCopyBundledGroupMessage = (
    group: {
      key: string;
      requesterName: string;
      teamName: string;
      tasks: any[];
    },
    overrideTasks?: any[]
  ) => {
    const targetTasks = overrideTasks && overrideTasks.length > 0 ? overrideTasks : group.tasks;
    const { message } = buildBundledFollowUpMessage({
      requesterName: group.requesterName,
      teamName: group.teamName,
      tasks: targetTasks,
    });
    if (navigator.clipboard) {
      navigator.clipboard.writeText(message);
      setCopiedId(`group_${group.key}`);
      setTimeout(() => setCopiedId(null), 2500);
    }
  };

  const handleSendBundledGmail = (
    group: {
      key: string;
      requesterName: string;
      teamName: string;
      email: string;
      tasks: any[];
    },
    overrideTasks?: any[]
  ) => {
    const targetTasks = overrideTasks && overrideTasks.length > 0 ? overrideTasks : group.tasks;
    const { subject, message, gmailCompactBody } = buildBundledFollowUpMessage({
      requesterName: group.requesterName,
      teamName: group.teamName,
      tasks: targetTasks,
    });
    openSafeGmailCompose({
      to: group.email || "",
      subject,
      body: targetTasks.length <= 2 ? message : gmailCompactBody,
      fallbackShortBody: gmailCompactBody,
      fullClipboardText: message,
    });
    setGmailSentId(`group_${group.key}`);
    setTimeout(() => setGmailSentId(null), 3000);
  };

  const handleSendSingleTaskGmail = (brief: any) => {
    const { message, surveyUrl } = buildSurveyFollowUpMessage(brief);
    const requester = brief.coordinator_nickname || brief.details?.client_name || "ผู้รับบริการ";
    const code = getBriefCode(brief);
    const subject = `[ทีม CC STeP] ขอความอนุเคราะห์ประเมินความพึงพอใจผลงาน [${code}] ${brief.project_name}`;
    const shortFallback =
      `เรียน คุณ${requester}\n\n` +
      `ทีม CC ขอความอนุเคราะห์ประเมินความพึงพอใจผลงาน "[${code}] ${brief.project_name}" ได้ที่ลิงก์นี้ครับ:\n${surveyUrl}\n\n` +
      `ขอขอบพระคุณเป็นอย่างยิ่งครับ/ค่ะ\nทีมสร้างสรรค์และการสื่อสาร (CC TEAM - CMU STeP)`;

    openSafeGmailCompose({
      to: brief.requester_email || "",
      subject,
      body: message,
      fallbackShortBody: shortFallback,
      fullClipboardText: message,
    });
    setGmailSentId(brief.id);
    setTimeout(() => setGmailSentId(null), 3000);
  };

  const handleCopyFullMessage = (brief: any) => {
    const { message } = buildSurveyFollowUpMessage(brief);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(message);
      setCopiedId(brief.id);
      setTimeout(() => setCopiedId(null), 2500);
    }
  };

  const handleCopyUrlOnly = (brief: any) => {
    const { surveyUrl } = buildSurveyFollowUpMessage(brief);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(surveyUrl);
      setCopiedLinkOnlyId(brief.id);
      setTimeout(() => setCopiedLinkOnlyId(null), 2500);
    }
  };

  const hasActiveFilter =
    unitFilter !== "all" || assigneeFilter !== "all" || searchQuery.trim() !== "";

  return createPortal(
    <div
      className="fixed inset-0 z-[120] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-4xl max-h-[90vh] rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-gradient-to-r from-amber-50 via-orange-50/60 to-white border-b border-amber-200/60 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-md shadow-amber-500/20 shrink-0">
              <Star size={20} className="fill-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-lg font-black text-slate-900 tracking-tight">
                  ศูนย์ติดตามผลประเมินความพึงพอใจ (Survey Follow-up Hub)
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 font-mono whitespace-nowrap shrink-0">
                  คุณภาพบริการ 5 มิติ • ISO
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                กรองผู้รับผิดชอบ (Assignee) แล้วติ๊กเลือกชิ้นงานทีละรายการเพื่อส่งแบบกลุ่มทาง LINE หรือ Email ได้ทันที
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Unified Control Deck: KPI Pills + Harmonized Filter Bar + Clean Selection Bar */}
        <div className="px-4 sm:px-6 py-3 bg-slate-50/90 border-b border-slate-200/80 space-y-2.5 shrink-0">
          {/* Row 1: KPI Summary Pills + Reset Filter */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="h-7 px-3 rounded-full bg-white border border-slate-200/90 flex items-center gap-1.5 shadow-2xs">
                <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                <span className="text-xs text-slate-600 font-medium">ส่งมอบแล้วทั้งหมด:</span>
                <span className="text-xs font-mono font-black text-slate-900">
                  {completedTasksStats.totalCompleted} งาน
                </span>
              </div>
              <div className="h-7 px-3 rounded-full bg-emerald-50 border border-emerald-200 flex items-center gap-1.5">
                <Star size={13} className="text-emerald-600 fill-emerald-500 shrink-0" />
                <span className="text-xs text-emerald-800 font-medium">ประเมินแล้ว:</span>
                <span className="text-xs font-mono font-black text-emerald-700">
                  {completedTasksStats.evaluatedCount} งาน
                </span>
              </div>
              <div className="h-7 px-3 rounded-full bg-amber-50 border border-amber-300/90 flex items-center gap-1.5">
                <Clock size={13} className="text-amber-600 shrink-0" />
                <span className="text-xs text-amber-900 font-semibold">รอผลประเมิน:</span>
                <span className="text-xs font-mono font-black text-amber-700">
                  {completedTasksStats.pendingList.length} งาน
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={refreshLiveSurveyStatuses}
                disabled={isSyncingLive}
                className="h-7 px-3 rounded-full text-xs font-semibold text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 hover:border-emerald-200 border border-slate-200 bg-white flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs disabled:opacity-60"
                title="ตรวจสอบสถานะการตอบแบบประเมินล่าสุดจากฐานข้อมูลแบบเรียลไทม์ เพื่อป้องกันการส่งซ้ำ"
              >
                <RefreshCw size={11} className={isSyncingLive ? "animate-spin text-emerald-600" : ""} />
                <span>{isSyncingLive ? "กำลังเช็คล่าสุด..." : "ซิงค์ข้อมูลล่าสุด"}</span>
              </button>

              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setUnitFilter("all");
                    setAssigneeFilter("all");
                    setIncludeAssistantTasks(false);
                    setSearchQuery("");
                    setSelectedTaskIds([]);
                  }}
                  className="h-7 px-3 rounded-full text-xs font-semibold text-slate-600 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 border border-slate-200 bg-white flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
                >
                  <RotateCcw size={11} />
                  <span>ล้างตัวกรอง</span>
                </button>
              )}
            </div>
          </div>

          {/* Row 2: Harmonized Filter Controls (Uniform 36px height & rounded-full pill design) */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* View Mode Segmented Switch */}
            <div className="h-9 p-1 bg-slate-200/75 rounded-full border border-slate-300/50 inline-flex items-center shrink-0">
              <button
                type="button"
                onClick={() => setViewMode("grouped")}
                className={`h-7 px-3 rounded-full text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                  viewMode === "grouped"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Users size={13} className={viewMode === "grouped" ? "text-[#FF6200]" : "text-slate-500"} />
                <span>จัดกลุ่มผู้สั่ง ({groupedByRequester.length} คน)</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`h-7 px-3 rounded-full text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                  viewMode === "list"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <LayoutList size={13} className={viewMode === "list" ? "text-[#FF6200]" : "text-slate-500"} />
                <span>รายใบงาน ({filteredPending.length})</span>
              </button>
            </div>

            {/* Search Input */}
            <div className="relative flex-1 min-w-[165px]">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหารหัส, ชื่องาน, ผู้สั่ง..."
                className="w-full h-9 pl-9 pr-8 text-xs bg-white border border-slate-200 hover:border-slate-300 rounded-full focus:outline-none focus:border-slate-800 focus:ring-2 focus:ring-slate-800/10 transition-all shadow-2xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {/* Unit Dropdown (ModernSelect matching app design system) */}
            <div className="w-[calc(50%-4px)] sm:w-[164px] shrink-0">
              <ModernSelect
                value={unitFilter}
                onChange={(val) => {
                  setUnitFilter(val);
                  setSelectedTaskIds([]);
                }}
                options={unitOptions}
                placeholder="ทุก Unit"
                searchable={false}
                size="sm"
                showTriggerBadge={true}
                className={`h-9 rounded-full px-3.5 py-0 text-xs ${
                  unitFilter !== "all"
                    ? "border-slate-800 bg-white ring-2 ring-slate-900/5"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              />
            </div>

            {/* Assignee & Squad Dropdown (ModernSelect matching app design system) */}
            <div className="w-[calc(50%-4px)] sm:w-[208px] shrink-0">
              <ModernSelect
                value={assigneeFilter}
                onChange={(val) => {
                  setAssigneeFilter(val);
                  setIncludeAssistantTasks(false);
                  setSelectedTaskIds([]);
                }}
                options={assigneeSelectOptions}
                placeholder="ทุกผู้รับผิดชอบ"
                searchPlaceholder="ค้นหาชื่อทีมหรือผู้รับผิดชอบ..."
                searchable={true}
                size="sm"
                showTriggerBadge={true}
                className={`h-9 rounded-full px-3.5 py-0 text-xs ${
                  assigneeFilter !== "all"
                    ? "border-[#FF6200]/70 bg-orange-50/40 ring-2 ring-[#FF6200]/10"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              />
            </div>

            {activeMemberAssistantCount > 0 && (
              <button
                type="button"
                onClick={() => setIncludeAssistantTasks((prev) => !prev)}
                className={`h-9 px-3.5 rounded-full text-xs font-bold border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  includeAssistantTasks
                    ? "bg-indigo-600 text-white border-indigo-700 shadow-xs"
                    : "bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50"
                }`}
                title="รวมงานที่สมาชิกท่านนี้ร่วมเป็นผู้ช่วย (Supporter / Admin)"
              >
                {includeAssistantTasks ? "✓ " : "+ "}รวมงานช่วย ({activeMemberAssistantCount})
              </button>
            )}
          </div>

          {/* Row 3: Sleek Single-Row Selection & Batch Action Strip */}
          <div
            className={`px-3 py-1.5 rounded-2xl border transition-all flex flex-wrap items-center justify-between gap-2 ${
              selectedTasksList.length > 0
                ? "bg-white border-amber-300 ring-2 ring-amber-100/80 shadow-xs"
                : "bg-white/70 border-slate-200/70"
            }`}
          >
            {/* Left: Select All + Status */}
            <div className="flex items-center gap-2.5 flex-wrap min-w-0">
              <div
                onClick={() => {
                  if (filteredPending.length > 0) toggleSelectAllVisible();
                }}
                className={`h-7 pl-2 pr-3 rounded-full border inline-flex items-center gap-2 text-xs font-semibold transition-all select-none ${
                  filteredPending.length === 0
                    ? "opacity-40 cursor-not-allowed bg-slate-50 border-slate-200 text-slate-400"
                    : allVisibleSelected
                    ? "bg-slate-900 text-white border-slate-900 cursor-pointer"
                    : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200 cursor-pointer"
                }`}
              >
                <CustomCheckbox
                  size="sm"
                  checked={allVisibleSelected}
                  indeterminate={someVisibleSelected}
                  ariaLabel="เลือกทั้งหมดที่แสดง"
                />
                <span>
                  {allVisibleSelected
                    ? `เลือกครบ (${filteredPending.length})`
                    : `เลือกทั้งหมด (${filteredPending.length})`}
                </span>
              </div>

              {selectedTasksList.length > 0 ? (
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="h-6 px-2.5 rounded-full text-[11px] font-black bg-amber-100 text-amber-900 border border-amber-300/80 font-mono inline-flex items-center">
                    เลือกแล้ว {selectedTasksList.length} งาน
                  </span>
                  <span className="text-xs font-medium text-slate-600 truncate max-w-[220px] sm:max-w-[260px]">
                    {selectedRequesterGroups.length === 1
                      ? `คุณ${selectedRequesterGroups[0].requesterName} (${selectedRequesterGroups[0].teamName})`
                      : `${selectedRequesterGroups.length} ผู้สั่งงาน`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedTaskIds([])}
                    className="h-6 px-2 rounded-full text-[11px] font-semibold text-slate-500 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <X size={11} />
                    <span>ล้าง</span>
                  </button>
                </div>
              ) : (
                <span className="text-xs text-slate-400">
                  คลิกติ๊กเลือกชิ้นงานด้านล่างทีละรายการ เพื่อส่งแบบประเมินแบบกลุ่ม
                </span>
              )}
            </div>

            {/* Right: Harmonized Uniform 32px Pill Action Buttons */}
            {selectedTasksList.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                <button
                  type="button"
                  onClick={handleCopySelectedBatchLine}
                  className={`h-8 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer shadow-xs whitespace-nowrap ${
                    copiedId === "batch_selected_line"
                      ? "bg-emerald-600 text-white"
                      : "bg-[#FF6200] hover:bg-[#e55800] text-white"
                  }`}
                  title="คัดลอกข้อความพร้อมลิงก์ประเมินแบบกลุ่มเฉพาะรายการที่ติ๊กเลือก"
                >
                  {copiedId === "batch_selected_line" ? (
                    <>
                      <Check size={13} />
                      <span>คัดลอกข้อความแล้ว!</span>
                    </>
                  ) : (
                    <>
                      <Send size={12} />
                      <span>ส่ง LINE แบบกลุ่ม ({selectedTasksList.length})</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleSendSelectedBatchGmail}
                  className={`h-8 px-3 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                    gmailSentId === "batch_selected_gmail"
                      ? "bg-emerald-50 border-emerald-300 text-emerald-700 font-bold"
                      : "bg-white hover:bg-slate-50 border-slate-200 text-slate-700"
                  }`}
                  title="เปิด Gmail ส่งแบบประเมินแบบกลุ่มเฉพาะรายการที่ติ๊กเลือก"
                >
                  {gmailSentId === "batch_selected_gmail" ? (
                    <>
                      <Check size={13} className="text-emerald-600" />
                      <span>เปิด Gmail แล้ว</span>
                    </>
                  ) : (
                    <>
                      <Mail size={13} className="text-rose-500" />
                      <span>ส่ง Gmail</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleCopySelectedBatchUrlOnly}
                  className={`h-8 px-3 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                    copiedLinkOnlyId === "batch_selected_url"
                      ? "bg-emerald-50 border-emerald-300 text-emerald-700 font-bold"
                      : "bg-white hover:bg-slate-50 border-slate-200 text-slate-700"
                  }`}
                  title="คัดลอกลิงก์ประเมินรวดเดียวเฉพาะรายการที่ติ๊กเลือก"
                >
                  {copiedLinkOnlyId === "batch_selected_url" ? (
                    <>
                      <Check size={12} className="text-emerald-600" />
                      <span>คัดลอกลิงก์แล้ว</span>
                    </>
                  ) : (
                    <>
                      <Link2 size={12} className="text-slate-500" />
                      <span>ลิงก์รวม</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* List Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3">
          {filteredPending.length === 0 ? (
            <div className="py-14 text-center">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto mb-3">
                <Sparkles size={22} />
              </div>
              <p className="text-sm font-bold text-slate-800">
                ไม่มีรายการค้างประเมินในตัวกรองที่เลือก!
              </p>
              <p className="text-xs text-slate-500 mt-1">
                งานที่ส่งมอบแล้วในหมวดนี้ได้รับผลประเมินความพึงพอใจครบถ้วนแล้ว
              </p>
            </div>
          ) : viewMode === "grouped" ? (
            groupedByRequester.map((group) => {
              const isGroupCopied = copiedId === `group_${group.key}`;
              const selectedInGroup = group.tasks.filter((b) => selectedIdSet.has(String(b.id)));
              const hasGroupSelection = selectedInGroup.length > 0;
              const isAllGroupSelected =
                group.tasks.length > 0 && selectedInGroup.length === group.tasks.length;
              const isPartialGroupSelected = hasGroupSelection && !isAllGroupSelected;
              const effectiveTasksCount = hasGroupSelection
                ? selectedInGroup.length
                : group.tasks.length;

              return (
                <div
                  key={group.key}
                  className={`p-3.5 sm:p-4 rounded-2xl border transition-all space-y-3 shadow-2xs overflow-hidden ${
                    hasGroupSelection
                      ? "border-amber-300 bg-amber-50/15 ring-1 ring-amber-200/60"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  {/* Requester Card Header — flex-1 min-w-0 prevents right buttons from ever clipping! */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 flex-1 min-w-0">
                      <div className="pt-0.5 shrink-0">
                        <CustomCheckbox
                          checked={isAllGroupSelected}
                          indeterminate={isPartialGroupSelected}
                          onClick={() => toggleSelectGroupTasks(group.tasks)}
                          ariaLabel={`เลือกงานของ คุณ${group.requesterName}`}
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm sm:text-[15px] font-black text-slate-900">
                            คุณ{group.requesterName}
                          </h4>
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200/90">
                            {group.teamName}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 font-mono whitespace-nowrap">
                            รอประเมิน {group.tasks.length} งาน
                          </span>
                          {hasGroupSelection && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-[#FF6200] text-white font-mono whitespace-nowrap">
                              เลือก {selectedInGroup.length}/{group.tasks.length}
                            </span>
                          )}
                        </div>
                        {group.email && (
                          <div className="text-[11px] text-slate-400 font-mono truncate mt-0.5">
                            {group.email}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyBundledGroupMessage(
                            group,
                            hasGroupSelection ? selectedInGroup : undefined
                          )
                        }
                        className={`h-8.5 px-3.5 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer shadow-xs whitespace-nowrap ${
                          isGroupCopied
                            ? "bg-emerald-600 text-white"
                            : "bg-[#FF6200] hover:bg-[#e55800] text-white"
                        }`}
                        title={
                          hasGroupSelection
                            ? `คัดลอกข้อความติดตามเฉพาะ ${selectedInGroup.length} งานที่ติ๊กเลือกของ คุณ${group.requesterName}`
                            : "คัดลอกข้อความติดตามรวมทุกงานที่แสดงของผู้สั่งรายนี้สำหรับส่ง LINE"
                        }
                      >
                        {isGroupCopied ? (
                          <>
                            <Check size={13} />
                            <span>คัดลอกข้อความแล้ว!</span>
                          </>
                        ) : (
                          <>
                            <Send size={12} />
                            <span>
                              {hasGroupSelection
                                ? `ส่ง LINE ที่เลือก (${effectiveTasksCount} งาน)`
                                : `ส่ง LINE รวบยอด (${effectiveTasksCount} งาน)`}
                            </span>
                          </>
                        )}
                      </button>

                      {group.email && (
                        <button
                          type="button"
                          onClick={() =>
                            handleSendBundledGmail(
                              group,
                              hasGroupSelection ? selectedInGroup : undefined
                            )
                          }
                          className={`h-8.5 px-3 py-1.5 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                            gmailSentId === `group_${group.key}`
                              ? "bg-emerald-50 border-emerald-300 text-emerald-700 font-bold"
                              : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                          }`}
                          title="เปิด Gmail พร้อมลิงก์รวมประเมินรวดเดียว (และคัดลอกข้อความฉบับเต็มไว้ในคลิปบอร์ดอัตโนมัติ)"
                        >
                          {gmailSentId === `group_${group.key}` ? (
                            <>
                              <Check size={13} className="text-emerald-600" />
                              <span>เปิด Gmail แล้ว</span>
                            </>
                          ) : (
                            <>
                              <Mail size={13} className="text-rose-500" />
                              <span>
                                {hasGroupSelection
                                  ? `ส่ง Gmail (${effectiveTasksCount})`
                                  : "ส่ง Gmail รวม"}
                              </span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Tasks inside Requester Group */}
                  <div className="bg-slate-50/80 rounded-xl border border-slate-200/70 divide-y divide-slate-200/60 overflow-hidden">
                    {group.tasks.map((brief) => {
                      const code = getBriefCode(brief);
                      const ownerName = resolveOwnerName(brief);
                      const isChecked = selectedIdSet.has(String(brief.id));
                      const completedDateStr = brief.completed_at
                        ? new Date(brief.completed_at).toLocaleDateString("th-TH", {
                            day: "numeric",
                            month: "short",
                            year: "2-digit",
                          })
                        : "-";
                      return (
                        <div
                          key={brief.id}
                          onClick={() => toggleSelectTask(String(brief.id))}
                          className={`px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                            isChecked ? "bg-orange-50/80" : "hover:bg-white/90"
                          }`}
                        >
                          <div className="min-w-0 flex items-center gap-2.5 flex-1">
                            <CustomCheckbox
                              size="sm"
                              checked={isChecked}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSelectTask(String(brief.id));
                              }}
                              ariaLabel={`เลือกงาน ${code}`}
                            />
                            <span className="px-1.5 py-0.5 rounded-md bg-slate-800 text-white font-mono font-bold text-[10px] shrink-0">
                              {code}
                            </span>
                            <span
                              onClick={(e) => {
                                if (onSelectBrief) {
                                  e.stopPropagation();
                                  onSelectBrief(brief);
                                  onClose();
                                }
                              }}
                              className={`font-semibold text-slate-800 truncate ${
                                onSelectBrief ? "hover:text-[#FF6200] hover:underline cursor-pointer" : ""
                              }`}
                              title={brief.project_name}
                            >
                              {brief.project_name}
                            </span>
                            <span className="text-[11px] text-slate-400 shrink-0 whitespace-nowrap hidden sm:inline">
                              ({ownerName} • {completedDateStr})
                            </span>
                          </div>

                          <div
                            className="flex items-center gap-1.5 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => handleCopyUrlOnly(brief)}
                              className={`h-7 px-2.5 rounded-full text-[11px] font-semibold border inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                copiedLinkOnlyId === brief.id
                                  ? "bg-emerald-50 border-emerald-300 text-emerald-700"
                                  : "bg-white hover:bg-slate-100 border-slate-200 text-slate-600"
                              }`}
                            >
                              {copiedLinkOnlyId === brief.id ? <Check size={11} /> : <Copy size={11} />}
                              <span>ลิงก์</span>
                            </button>
                            <a
                              href={`/survey?briefId=${brief.id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-7 h-7 rounded-full border border-slate-200 bg-white text-slate-500 hover:text-slate-800 hover:bg-slate-100 inline-flex items-center justify-center transition-colors"
                              title="เปิดหน้าแบบประเมิน"
                            >
                              <ExternalLink size={12} />
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          ) : (
            filteredPending.map((brief) => {
              const code = getBriefCode(brief);
              const ownerName = resolveOwnerName(brief);
              const requester = brief.coordinator_nickname || brief.details?.client_name || "-";
              const team = brief.decision_maker || brief.details?.team || "STeP";
              const isR3 = isR3Task(brief);
              const isPM = isCcPmProject(brief);
              const rBadge = isPM
                ? "TR01 • TR03 (PM)"
                : isR3
                ? "TR02 • R05 (CMU/RSP)"
                : "TR02 • R04 (STeP)";
              const isChecked = selectedIdSet.has(String(brief.id));
              const completedDateStr = brief.completed_at
                ? new Date(brief.completed_at).toLocaleDateString("th-TH", {
                    day: "numeric",
                    month: "short",
                    year: "2-digit",
                  })
                : "-";

              return (
                <div
                  key={brief.id}
                  onClick={() => toggleSelectTask(String(brief.id))}
                  className={`p-3.5 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs cursor-pointer overflow-hidden ${
                    isChecked
                      ? "border-amber-300 bg-orange-50/35 ring-1 ring-amber-200/60"
                      : "border-slate-200/90 hover:border-slate-300 bg-white hover:bg-slate-50/40"
                  }`}
                >
                  <div className="min-w-0 flex items-start gap-2.5 flex-1">
                    <div className="pt-0.5 shrink-0">
                      <CustomCheckbox
                        checked={isChecked}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelectTask(String(brief.id));
                        }}
                        ariaLabel={`เลือกงาน ${code}`}
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono font-bold text-[11px]">
                          {code}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold font-mono ${
                            isR3
                              ? "bg-orange-100 text-orange-800 border border-orange-200"
                              : "bg-blue-50 text-blue-700 border border-blue-200"
                          }`}
                        >
                          {rBadge}
                        </span>
                        <span className="text-[11px] text-slate-500 flex items-center gap-1">
                          <User size={11} className="text-slate-400" />
                          ผู้รับผิดชอบ: <strong className="text-slate-700">{ownerName}</strong>
                        </span>
                        <span className="text-[11px] text-slate-400 font-mono">
                          • ส่งมอบเมื่อ {completedDateStr}
                        </span>
                      </div>

                      <h4
                        onClick={(e) => {
                          if (onSelectBrief) {
                            e.stopPropagation();
                            onSelectBrief(brief);
                            onClose();
                          }
                        }}
                        className={`text-sm font-bold text-slate-900 truncate ${
                          onSelectBrief ? "hover:text-[#FF6200] hover:underline cursor-pointer" : ""
                        }`}
                        title={brief.project_name}
                      >
                        {brief.project_name}
                      </h4>

                      <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                        <span>
                          ผู้สั่งงาน: <strong className="text-slate-800">คุณ{requester}</strong> ({team})
                        </span>
                        {brief.requester_email && (
                          <span className="text-[11px] text-slate-400 font-mono truncate">
                            • {brief.requester_email}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-1.5 shrink-0 flex-wrap"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => handleCopyFullMessage(brief)}
                      className={`h-8 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer shadow-xs whitespace-nowrap ${
                        copiedId === brief.id
                          ? "bg-emerald-600 text-white"
                          : "bg-[#FF6200] hover:bg-[#e55800] text-white"
                      }`}
                      title="คัดลอกข้อความติดตามแบบประเมินพร้อมลิงก์สำหรับส่งใน LINE หรือ Email"
                    >
                      {copiedId === brief.id ? (
                        <>
                          <Check size={13} />
                          <span>คัดลอกแล้ว!</span>
                        </>
                      ) : (
                        <>
                          <Send size={12} />
                          <span>ส่ง LINE</span>
                        </>
                      )}
                    </button>

                    {brief.requester_email && (
                      <button
                        type="button"
                        onClick={() => handleSendSingleTaskGmail(brief)}
                        className={`h-8 px-3 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                          gmailSentId === brief.id
                            ? "bg-emerald-50 border-emerald-300 text-emerald-700 font-bold"
                            : "bg-white hover:bg-slate-50 border-slate-200 text-slate-700"
                        }`}
                        title="เปิด Gmail ส่งแบบประเมินของงานนี้"
                      >
                        {gmailSentId === brief.id ? (
                          <Check size={13} className="text-emerald-600" />
                        ) : (
                          <Mail size={13} className="text-rose-500" />
                        )}
                        <span>Gmail</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleCopyUrlOnly(brief)}
                      className={`h-8 px-3 rounded-full text-xs font-semibold border inline-flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                        copiedLinkOnlyId === brief.id
                          ? "bg-emerald-50 border-emerald-300 text-emerald-700"
                          : "bg-white hover:bg-slate-50 border-slate-200 text-slate-700"
                      }`}
                      title="คัดลอกเฉพาะลิงก์แบบประเมิน"
                    >
                      {copiedLinkOnlyId === brief.id ? <Check size={12} /> : <Copy size={12} />}
                      <span>ลิงก์</span>
                    </button>

                    <a
                      href={`/survey?briefId=${brief.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-8 h-8 rounded-full border border-slate-200 bg-white text-slate-500 hover:text-slate-800 hover:bg-slate-50 inline-flex items-center justify-center transition-colors"
                      title="เปิดหน้าแบบประเมินของงานนี้"
                    >
                      <ExternalLink size={13} />
                    </a>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 text-xs text-slate-500 shrink-0">
          <span className="min-w-0">
            💡 ทิป: เมื่อผู้สั่งงานกดส่งแบบประเมิน คะแนนจะซิงค์เข้าดัชนีคุณภาพบริการ 5 มิติของทีมและรายบุคคลโดยอัตโนมัติทันที
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 rounded-full bg-slate-900 text-white font-semibold hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            ปิดหน้าต่าง
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
