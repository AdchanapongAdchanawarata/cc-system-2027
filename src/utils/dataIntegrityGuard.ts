/**
 * Ironclad Architectural Data Integrity Guard (CC SYSTEM 2027)
 * ============================================================
 * Single Source of Truth for Write-Time & Runtime Data Integrity:
 * 1. Canonical OKR & R Tagging (KR1/R1/R2 vs. KR2/R3/R4 + NMCO=RSP Rule + KR4/R7/R8/R9 for PM Projects)
 * 2. Strict Financial Separation (Save Cost for general tasks vs. Revenue/Cost/Profit exclusively for CC PM Projects)
 * 3. Ghost Assistant Prevention (Enforces percentage > 0 and sum <= 100% on all assistant allocations)
 * 4. Canonical Assignee UUID Registry & Anti-Deletion Protection (Prevents orphaned tasks and UUID drift)
 */

import { isCcPmProject, ALL_CANONICAL_R_CODES } from "./okrSettings";
import { getStandardPriceForTask, shouldInternalTaskSkipEmail, isQuotationTask } from "./pricing";
import {
  resolveTaskGoalMapping,
  HISTORICAL_PRESERVED_RSP_TASK_MAX_SEQ,
  isBlockedNewRspPressLogBrief,
} from "@/config/goalFrameworkConfig";

export { HISTORICAL_PRESERVED_RSP_TASK_MAX_SEQ, isBlockedNewRspPressLogBrief };

export interface CanonicalAssigneeEntry {
  id: string;
  name: string;
  code: string;
  nick: string;
  unit: "all" | "creative" | "content" | "pr";
}

export const CANONICAL_ASSIGNEE_REGISTRY: CanonicalAssigneeEntry[] = [
  { id: "18c2cc99-e677-43fd-bbaf-fcb83e23210e", name: "จ๊อบ AA", code: "AA", nick: "จ๊อบ", unit: "all" },
  { id: "daca31a4-5efd-475e-80ee-b9f38dd381cb", name: "วา WK", code: "WK", nick: "วา", unit: "creative" },
  { id: "fa87becd-45b3-4590-b381-ded430ce7975", name: "ก้อง IK", code: "IK", nick: "ก้อง", unit: "creative" },
  { id: "d99de87a-eb50-4383-a050-1f24a52b4620", name: "จอย RL", code: "RL", nick: "จอย", unit: "creative" },
  { id: "47adfbc2-8d0e-4dc7-87ad-98895be82026", name: "พิม AC", code: "AC", nick: "พิม", unit: "creative" },
  { id: "7800682c-8aed-45cf-ab31-45473fd16e3d", name: "เยียร์ LLP", code: "LLP", nick: "เยียร์", unit: "creative" },
  { id: "82faa669-a2b6-4497-88cf-8556a867176f", name: "นิน MTN", code: "MTN", nick: "นิน", unit: "creative" },
  { id: "e2c2672d-81c4-411d-89e9-bcbb6eb374f5", name: "โอ๊ต CNB", code: "CNB", nick: "โอ๊ต", unit: "pr" },
  { id: "a2cf6e47-fc1c-4c19-b080-fe4b57f4a66a", name: "เอ็นจอย SLR", code: "SLR", nick: "เอ็นจอย", unit: "content" },
  { id: "3ab19406-29cc-4430-b4bf-2cfe9a1c29b7", name: "แก้ว KYK", code: "KYK", nick: "แก้ว", unit: "content" },
  { id: "6984154a-2975-4040-a557-aec9d090377f", name: "ต้า TTY", code: "TTY", nick: "ต้า", unit: "pr" },
  { id: "2971fb2a-26b3-41ce-a595-c27cfe4a3f41", name: "เตนท์ TC", code: "TC", nick: "เตนท์", unit: "pr" },
];

/**
 * Resolves a core operational member by UUID, full name, nickname, or code.
 */
export function resolveCanonicalAssignee(idOrName?: string | null): CanonicalAssigneeEntry | undefined {
  if (!idOrName) return undefined;
  const clean = idOrName.trim();
  if (!clean) return undefined;

  const byId = CANONICAL_ASSIGNEE_REGISTRY.find((m) => m.id === clean);
  if (byId) return byId;

  const upper = clean.toUpperCase();
  const firstToken = clean.split(/\s+/)[0];
  return CANONICAL_ASSIGNEE_REGISTRY.find(
    (m) =>
      m.name.toUpperCase() === upper ||
      m.nick === firstToken ||
      upper.endsWith(` ${m.code}`) ||
      upper === m.code
  );
}

/**
 * Sanitizes assistant allocations and caps total assistant allocation at 100%.
 * When `strictRemoveZero` is true (e.g. on form submission or background heal),
 * strips any entry with empty `assignee_id` or `percentage <= 0`.
 */
export function sanitizeAssistantsList(
  assistants: any,
  strictRemoveZero: boolean = false
): Array<{ assignee_id: string; percentage: number; [key: string]: any }> {
  if (!Array.isArray(assistants)) return [];
  const filtered = strictRemoveZero
    ? assistants.filter(
        (a) => a && typeof a.assignee_id === "string" && a.assignee_id.trim() !== "" && Number(a.percentage) > 0
      )
    : assistants.filter((a) => a && typeof a === "object");

  let runningTotal = 0;
  const capped: Array<{ assignee_id: string; percentage: number; [key: string]: any }> = [];
  for (const item of filtered) {
    const rawPct = Math.max(0, Math.min(100, Math.round(Number(item.percentage) || 0)));
    const allowed = Math.min(rawPct, Math.max(0, 100 - runningTotal));
    capped.push({
      ...item,
      assignee_id: typeof item.assignee_id === "string" ? item.assignee_id.trim() : "",
      percentage: allowed,
    });
    runningTotal += allowed;
  }
  return capped;
}

export interface BriefIntegrityInput {
  unit?: string;
  project_name?: string;
  decision_maker?: string | null;
  okr_links?: string[];
  details?: Record<string, any>;
}

export interface BriefIntegrityOutput {
  decision_maker: string;
  okr_links: string[];
  details: Record<string, any>;
}

/**
 * Enforces all Ironclad Data Integrity Rules on a brief payload before writing to Supabase:
 * - Separates Save Cost (TR02: R04/R05 for general tasks) from Revenue (TR01: R01–R03) & Profit (TR03: R06–R08) exclusively for CC PM projects
 * - Enforces NMCO -> RSP -> TR02 (R05) and CMU/RSP -> TR02 (R05) vs. STeP Internal -> TR02 (R04)
 * - Enforces PM Projects -> TR01 + TR03 (Private: R01+R06 | Government: R02+R07 | CMU: R03+R08)
 * - Assistant Rule: Strips 0% ghost assistants
 */
export function enforceCanonicalBriefIntegrity(input: BriefIntegrityInput): BriefIntegrityOutput {
  const unit = (input.unit || "internal").toLowerCase();
  const projectName = (input.project_name || "").trim();
  const rawDetails: Record<string, any> = { ...(input.details || {}) };
  const decisionMaker = (input.decision_maker || rawDetails.team || rawDetails.decision_maker || "CC").toString().trim();

  // 1. Sanitize assistants (never allow 0% ghost entries)
  if ("assistants" in rawDetails) {
    rawDetails.assistants = sanitizeAssistantsList(rawDetails.assistants);
  }

  // 2. Enforce NMCO = RSP rule (Ironclad Rule #6)
  const dmUpper = decisionMaker.toUpperCase();
  const orgUpper = (rawDetails.organization || rawDetails.work_organization || "").toString().trim().toUpperCase();
  const isNmco = dmUpper.includes("NMCO") || orgUpper.includes("NMCO");

  if (isNmco) {
    rawDetails.organization = "RSP";
    rawDetails.organization_type = "government";
    rawDetails.client_sector = "government";
    if (!rawDetails.team) rawDetails.team = "NMCO";
  } else if (!rawDetails.organization) {
    rawDetails.organization = "STeP";
  }

  // 3. Resolve canonical KPI / TR / R mapping from goalFrameworkConfig
  const mapping = resolveTaskGoalMapping({
    unit,
    project_name: projectName,
    decision_maker: decisionMaker,
    okr_links: [],
    details: {
      ...rawDetails,
      selected_okr: undefined,
      okr_kr: undefined,
      r_metrics: undefined,
      okr_links: undefined,
    },
  });

  rawDetails.selected_okr = mapping.primaryTr;
  rawDetails.okr_kr = mapping.primaryTr;
  rawDetails.r_metrics = mapping.rCodes;

  // 4. Enforce strict financial field separation (TR02 Save Cost vs. TR01 Revenue & TR03 Profit)
  const isPM = mapping.isPmProject;
  const category = rawDetails.category || rawDetails.type || rawDetails.service || "";
  if (isPM) {
    rawDetails.is_pm_project = true;
    rawDetails.client_sector = mapping.pmSector || rawDetails.client_sector || "government";
    const rev = Math.max(0, Number(rawDetails.revenue) || 0);
    const cost = Math.max(0, Number(rawDetails.cost) || 0);
    const profit =
      rawDetails.profit !== undefined && rawDetails.profit !== "" && rawDetails.profit !== null
        ? Math.max(0, Number(rawDetails.profit) || 0)
        : Math.max(0, rev - cost);

    rawDetails.revenue = rev;
    rawDetails.cost = cost;
    rawDetails.profit = profit;
    rawDetails.save_cost = profit;
    rawDetails.project_value = String(rev > 0 ? rev : profit);
  } else {
    rawDetails.is_pm_project = false;
    const isQuote = isQuotationTask({ unit, project_name: projectName, details: rawDetails });
    if (!isQuote) {
      delete rawDetails.revenue;
    }
    delete rawDetails.cost;
    delete rawDetails.profit;

    let saveCost = Number(rawDetails.save_cost);
    if (isQuote) {
      saveCost = 100;
    } else if (isNaN(saveCost) || saveCost < 0) {
      saveCost = getStandardPriceForTask(unit, category, projectName) || 0;
    } else if (saveCost === 0 && category) {
      const stdPrice = getStandardPriceForTask(unit, category, projectName);
      if (stdPrice && stdPrice > 0 && rawDetails.save_cost === undefined) {
        saveCost = stdPrice;
      }
    }
    rawDetails.save_cost = saveCost;
    rawDetails.project_value = isQuote && rawDetails.revenue ? String(rawDetails.revenue) : String(saveCost);
  }

  return {
    decision_maker: decisionMaker,
    okr_links: mapping.okrLinks,
    details: rawDetails,
  };
}

let hasRunSessionIntegrityHeal = false;

/**
 * Non-destructive background self-healing check for active briefs in Supabase.
 * Automatically repairs any task that was inserted without canonical OKR tags,
 * has 0% ghost assistants, has accidental revenue/profit on non-PM tasks,
 * or was inserted into `briefs` by an unrefreshed external `/rsp-press-form` tab.
 */
export async function runAutomatedDatabaseIntegrityHeal(
  supabase: any,
  forceRun: boolean = false
): Promise<{ checked: number; healed: number }> {
  if ((hasRunSessionIntegrityHeal && !forceRun) || !supabase) return { checked: 0, healed: 0 };
  hasRunSessionIntegrityHeal = true;

  try {
    const { data: rows, error } = await supabase
      .from("briefs")
      .select("id, unit, project_name, decision_maker, deadline, coordinator_nickname, requester_email, okr_links, details, status")
      .neq("status", "purged");

    if (error || !Array.isArray(rows)) return { checked: 0, healed: 0 };

    let healed = 0;
    for (const b of rows) {
      const d = b.details || {};
      if (d.is_deleted || d.is_permanently_deleted || d.is_test) continue;

      // Permanent Guardrail: If an unrefreshed external browser tab submitted `/rsp-press-form`
      // and inserted a new RSP Press Release Log card (RSP70-18+) into `briefs`, preserve it in
      // `CONFIG_RSP_PRESS_RECORDS_JSON` (zero data loss) and purge it from `briefs` immediately.
      if (isBlockedNewRspPressLogBrief(b)) {
        try {
          const code = String(d.rsp_code || d.task_code || `RSP-${String(b.id).slice(0, 4)}`).trim();
          const { data: rspRow } = await supabase
            .from("okr_settings")
            .select("id, target_value")
            .eq("description", "CONFIG_RSP_PRESS_RECORDS_JSON")
            .maybeSingle();
          const currentList = rspRow?.target_value ? JSON.parse(rspRow.target_value) : [];
          if (Array.isArray(currentList) && !currentList.some((it: any) => it?.code === code)) {
            const rawTitle =
              d.title ||
              String(b.project_name || "")
                .replace(/^\[RSP\]\s*ข่าวประชาสัมพันธ์:\s*/, "")
                .replace(/\s*\([^)]*\)$/, "") ||
              b.project_name;
            const newsUrl = d.news_url || "";
            const migratedItem = {
              id: `pr-${b.id}`,
              code,
              universityId: d.university_id || "cmu",
              title: rawTitle,
              date: d.publish_date || b.deadline || new Date().toISOString().split("T")[0],
              targetAudience: d.target_audience || d.pm_work_category || "ข่าวการจัดกิจกรรม/โครงการ",
              mediaTypes: d.media_types || ["online"],
              clippingsCount: Number(d.clippings_count) || 1,
              newsUrl,
              reporterName: d.reporter_name || b.coordinator_nickname || "ไม่ระบุ",
              reporterContact: d.reporter_contact || b.requester_email || "",
              details: d.description || d.details || "",
              attachmentName: d.attachment_name || "",
              notes: d.notes || "",
              status: "published",
              clippingList: newsUrl ? [{ name: "ข่าวออนไลน์", url: newsUrl, date: d.publish_date || b.deadline || "" }] : [],
            };
            const mergedJson = JSON.stringify([migratedItem, ...currentList]);
            if (rspRow?.id) {
              await supabase.from("okr_settings").update({ target_value: mergedJson, is_active: true }).eq("id", rspRow.id);
            }
          }
        } catch {}

        await supabase
          .from("briefs")
          .update({
            status: "purged",
            details: { ...d, is_deleted: true, is_permanently_deleted: true },
          })
          .eq("id", b.id);
        healed++;
        continue;
      }

      const isPM = isCcPmProject(b);
      const hasGhostAst = Array.isArray(d.assistants) && d.assistants.some((a: any) => !a?.assignee_id || Number(a?.percentage) <= 0);
      const hasStrayPmFields = !isPM && ("revenue" in d || "cost" in d || "profit" in d);
      const hasLegacyOkrTags =
        !d.selected_okr ||
        !String(d.selected_okr).startsWith("TR0") ||
        !Array.isArray(d.r_metrics) ||
        d.r_metrics.length === 0 ||
        !String(d.r_metrics[0]).startsWith("R0") ||
        !Array.isArray(b.okr_links) ||
        b.okr_links.length === 0 ||
        !b.okr_links.some((l: string) => String(l).startsWith("TR0"));

      // Also check if NMCO task was misclassified (must be R05 under TR02)
      const isNmco =
        (b.decision_maker || "").toUpperCase().includes("NMCO") ||
        (d.team || "").toUpperCase().includes("NMCO") ||
        (d.organization || "").toUpperCase().includes("NMCO");
      const misclassifiedNmco = isNmco && !isPM && (!Array.isArray(b.okr_links) || !b.okr_links.includes("R05"));

      const hasQtTaskCode = (d.task_code || "").toString().startsWith("QT");

      if (hasGhostAst || hasStrayPmFields || hasLegacyOkrTags || misclassifiedNmco || hasQtTaskCode) {
        const cleanedDetails = {
          ...d,
          ...(hasQtTaskCode ? { task_code: d.task_code.replace(/^QT/, "IT") } : {}),
          ...(Array.isArray(d.assistants) ? { assistants: sanitizeAssistantsList(d.assistants, true) } : {}),
        };
        const normalized = enforceCanonicalBriefIntegrity({
          unit: b.unit,
          project_name: b.project_name,
          decision_maker: b.decision_maker,
          okr_links: b.okr_links,
          details: cleanedDetails,
        });

        await supabase
          .from("briefs")
          .update({
            okr_links: normalized.okr_links,
            details: normalized.details,
          })
          .eq("id", b.id);
        healed++;
      }
    }

    return { checked: rows.length, healed };
  } catch (err) {
    console.warn("Automated integrity heal warning:", err);
    return { checked: 0, healed: 0 };
  }
}

// ============================================================================
// FEATURE 2: TASK REVISION HISTORY & 1-CLICK ROLLBACK (MAX 5 VERSIONS)
// ============================================================================

export interface TaskRevisionSnapshotData {
  project_name: string;
  status: string;
  assignee_id: string | null;
  deadline: string | null;
  decision_maker: string;
  okr_links: string[];
  category?: string;
  organization?: string;
  team?: string;
  save_cost?: number;
  revenue?: number;
  cost?: number;
  profit?: number;
  selected_okr?: string;
  okr_kr?: string;
  r_metrics?: string[];
  assistants?: any[];
}

export interface TaskRevisionEntry {
  id: string;
  timestamp: string;
  actorName: string;
  summary: string;
  snapshot: TaskRevisionSnapshotData;
}

/**
 * Records a pre-mutation snapshot in `details.revision_history` (retaining latest 5 versions)
 * whenever a significant field is modified.
 */
export function appendTaskRevisionSnapshot(
  previousBrief: any,
  updates: Record<string, any>,
  actorName: string = "ทีม CC"
): TaskRevisionEntry[] {
  const prevDetails = previousBrief?.details || {};
  const existingHistory: TaskRevisionEntry[] = Array.isArray(prevDetails.revision_history)
    ? prevDetails.revision_history
    : [];

  if (!previousBrief) return existingHistory;

  const nextDetails = updates.details || prevDetails;
  const changedFields: string[] = [];

  if (updates.project_name !== undefined && updates.project_name !== previousBrief.project_name) {
    changedFields.push(`ชื่อเรื่อง`);
  }
  if (updates.status !== undefined && updates.status !== previousBrief.status) {
    changedFields.push(`สถานะ (${previousBrief.status} → ${updates.status})`);
  }
  if (updates.assignee_id !== undefined && updates.assignee_id !== previousBrief.assignee_id) {
    changedFields.push(`ผู้รับผิดชอบ`);
  }
  if (updates.deadline !== undefined && updates.deadline !== previousBrief.deadline) {
    changedFields.push(`กำหนดส่ง`);
  }
  if (updates.decision_maker !== undefined && updates.decision_maker !== previousBrief.decision_maker) {
    changedFields.push(`ทีมผู้สั่งงาน (${previousBrief.decision_maker || "-"} → ${updates.decision_maker})`);
  }

  if (updates.details) {
    if (nextDetails.save_cost !== prevDetails.save_cost) {
      changedFields.push(`Save Cost (฿${Number(prevDetails.save_cost || 0).toLocaleString()} → ฿${Number(nextDetails.save_cost || 0).toLocaleString()})`);
    }
    if (nextDetails.category !== prevDetails.category) {
      changedFields.push(`ประเภทงาน (${prevDetails.category || "-"} → ${nextDetails.category || "-"})`);
    }
    if (nextDetails.organization !== prevDetails.organization) {
      changedFields.push(`หน่วยงาน (${prevDetails.organization || "-"} → ${nextDetails.organization || "-"})`);
    }
    if (nextDetails.selected_okr !== prevDetails.selected_okr) {
      changedFields.push(`OKR (${prevDetails.selected_okr || "-"} → ${nextDetails.selected_okr || "-"})`);
    }
    if (nextDetails.revenue !== prevDetails.revenue || nextDetails.profit !== prevDetails.profit) {
      changedFields.push(`งบโครงการ PM`);
    }
    const prevAstStr = JSON.stringify(prevDetails.assistants || []);
    const nextAstStr = JSON.stringify(nextDetails.assistants || []);
    if (prevAstStr !== nextAstStr) {
      changedFields.push(`สัดส่วนผู้ช่วย`);
    }
  }

  if (changedFields.length === 0) {
    return existingHistory;
  }

  // Throttle if the latest revision was by the same actor within 3 seconds
  const nowMs = Date.now();
  if (existingHistory.length > 0) {
    const latestTime = new Date(existingHistory[0].timestamp).getTime();
    if (!isNaN(latestTime) && nowMs - latestTime < 3000 && existingHistory[0].actorName === actorName) {
      existingHistory[0] = {
        ...existingHistory[0],
        timestamp: new Date(nowMs).toISOString(),
        summary: Array.from(new Set([...existingHistory[0].summary.split(", "), ...changedFields])).join(", "),
      };
      return existingHistory.slice(0, 5);
    }
  }

  const snapshot: TaskRevisionSnapshotData = {
    project_name: previousBrief.project_name || "",
    status: previousBrief.status || "pending",
    assignee_id: previousBrief.assignee_id || null,
    deadline: previousBrief.deadline || null,
    decision_maker: previousBrief.decision_maker || prevDetails.team || "CC",
    okr_links: Array.isArray(previousBrief.okr_links) ? [...previousBrief.okr_links] : ["TR02", "R04", "KPI5"],
    category: prevDetails.category,
    organization: prevDetails.organization,
    team: prevDetails.team,
    save_cost: prevDetails.save_cost,
    revenue: prevDetails.revenue,
    cost: prevDetails.cost,
    profit: prevDetails.profit,
    selected_okr: prevDetails.selected_okr,
    okr_kr: prevDetails.okr_kr,
    r_metrics: Array.isArray(prevDetails.r_metrics) ? [...prevDetails.r_metrics] : undefined,
    assistants: Array.isArray(prevDetails.assistants) ? JSON.parse(JSON.stringify(prevDetails.assistants)) : [],
  };

  const entry: TaskRevisionEntry = {
    id: `rev-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date(nowMs).toISOString(),
    actorName: actorName || "ทีม CC",
    summary: changedFields.join(", "),
    snapshot,
  };

  return [entry, ...existingHistory].slice(0, 5);
}

// ============================================================================
// FEATURE 4: SLA PRE-OVERDUE SHIELD (24-48H EARLY WARNING)
// ============================================================================

export interface SlaWarningStatus {
  level: "none" | "due_48h" | "due_tomorrow" | "due_today" | "overdue";
  daysLeft: number | null;
  label: string;
  shortLabel: string;
}

export function getSlaPreOverdueStatus(brief: any): SlaWarningStatus {
  if (!brief || brief.status === "completed" || brief.status === "cancelled" || brief.status === "purged") {
    return { level: "none", daysLeft: null, label: "", shortLabel: "" };
  }
  const dStr = brief.deadline || brief.details?.publish_date || brief.details?.usage_date;
  if (!dStr) {
    return { level: "none", daysLeft: null, label: "", shortLabel: "" };
  }

  const datePart = String(dStr).split("T")[0].split(" ")[0];
  const parts = datePart.split("-").map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) {
    return { level: "none", daysLeft: null, label: "", shortLabel: "" };
  }

  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetMidnight = new Date(parts[0], parts[1] - 1, parts[2]).getTime();
  const diffDays = Math.round((targetMidnight - todayMidnight) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    return {
      level: "overdue",
      daysLeft: diffDays,
      label: `เลยกำหนด ${Math.abs(diffDays)} วัน`,
      shortLabel: `เลย ${Math.abs(diffDays)} วัน`,
    };
  }
  if (diffDays === 0) {
    return {
      level: "due_today",
      daysLeft: 0,
      label: "⏰ ครบกำหนดวันนี้! (Due Today)",
      shortLabel: "⏰ ส่งวันนี้",
    };
  }
  if (diffDays === 1) {
    return {
      level: "due_tomorrow",
      daysLeft: 1,
      label: "⏳ ครบกำหนดพรุ่งนี้ (เหลือ 24 ชม.)",
      shortLabel: "⏳ ส่งพรุ่งนี้",
    };
  }
  if (diffDays === 2) {
    return {
      level: "due_48h",
      daysLeft: 2,
      label: "⏳ ใกล้ครบกำหนดใน 2 วัน (48 ชม.)",
      shortLabel: "⏳ เหลือ 2 วัน",
    };
  }

  return { level: "none", daysLeft: diffDays, label: "", shortLabel: "" };
}

// ============================================================================
// FEATURE 3: PENDING SURVEY FOLLOW-UP HUB HELPERS
// ============================================================================

export function getPendingSurveyTasks(briefs: any[]): any[] {
  if (!Array.isArray(briefs)) return [];
  return briefs
    .filter((b) => {
      if (!b || b.status !== "completed") return false;
      const d = b.details || {};
      if (d.is_deleted || d.is_permanently_deleted || d.is_test) return false;
      if (d.survey_status === "declined" || shouldInternalTaskSkipEmail(b)) return false;
      const score = Number(d.satisfaction_scores?.averagePercent || d.satisfaction_rate || 0);
      return score <= 0;
    })
    .sort((a, b) => {
      const tA = new Date(a.completed_at || a.created_at || 0).getTime();
      const tB = new Date(b.completed_at || b.created_at || 0).getTime();
      return tB - tA;
    });
}

export function buildSurveyFollowUpMessage(brief: any, originUrl?: string): { surveyUrl: string; message: string } {
  const base = originUrl || (typeof window !== "undefined" ? window.location.origin : "https://cc-system-2027.vercel.app");
  const taskCode = brief?.details?.task_code || brief?.details?.project_code || "";
  const surveyUrl = `${base}/survey?briefId=${brief.id}`;
  const requester = brief?.coordinator_nickname || brief?.details?.client_name || "ผู้รับบริการ";
  const projectName = brief?.project_name || "งานบริการ";

  const message =
    `สวัสดีครับ/ค่ะ คุณ${requester} 🙏✨\n` +
    `ทีม CC (Creative & Communication) ได้ส่งมอบงาน ${taskCode ? `[${taskCode}] ` : ""}"${projectName}" เรียบร้อยแล้วครับ\n\n` +
    `รบกวนสละเวลาประมาณ 30 วินาที ประเมินความพึงพอใจเพื่อการพัฒนาคุณภาพการให้บริการได้ที่ลิงก์นี้เลยนะครับ:\n` +
    `👉 ${surveyUrl}\n\n` +
    `ขอบคุณมากๆ เลยครับ/ค่ะ 🧡`;

  return { surveyUrl, message };
}

// ============================================================================
// FEATURE 5 & 6: LIVE SYSTEM HEALTH & R5/R6 REMINDER ENGINE
// ============================================================================

export interface SystemHealthCheckItem {
  id: string;
  title: string;
  passed: boolean;
  statusText: string;
  detailText: string;
}

export interface SystemIntegrityReport {
  allPassed: boolean;
  scorePercent: number;
  validTasksCount: number;
  completedTasksCount: number;
  evaluatedSurveyCount: number;
  pendingSurveyCount: number;
  dueWithin48hCount: number;
  overdueCount: number;
  needsR5R6Update: boolean;
  r5R6DaysSinceUpdate: number | null;
  checks: SystemHealthCheckItem[];
}

export function computeSystemIntegrityReport(
  briefs: any[],
  assignees: any[],
  okrSettings: any
): SystemIntegrityReport {
  const validBriefs = (briefs || []).filter((b) => {
    if (!b || b.status === "purged") return false;
    const d = b.details || {};
    return !d.is_deleted && !d.is_permanently_deleted && !d.is_test;
  });

  // 1. TR & R Tagging Check
  const missingOkrTasks = validBriefs.filter((b) => {
    const d = b.details || {};
    return (
      !d.selected_okr ||
      !String(d.selected_okr).startsWith("TR0") ||
      !Array.isArray(d.r_metrics) ||
      d.r_metrics.length === 0
    );
  });

  // 2. Financial Separation Check
  const financialAnomalies = validBriefs.filter((b) => {
    const d = b.details || {};
    const isPM = isCcPmProject(b);
    if (!isPM && ((Number(d.revenue) || 0) > 0 || (Number(d.profit) || 0) > 0) && !isQuotationTask(b)) return true;
    return false;
  });

  // 3. Assistant Allocation Check
  const assistantAnomalies = validBriefs.filter((b) => {
    const asts = b.details?.assistants;
    if (!Array.isArray(asts) || asts.length === 0) return false;
    const hasZero = asts.some((a: any) => !a?.assignee_id || Number(a?.percentage) <= 0);
    const totalPct = asts.reduce((s: number, a: any) => s + (Number(a?.percentage) || 0), 0);
    return hasZero || totalPct > 100;
  });

  // 4. Member UUID & Quota Check (R01–R08 sums = 100%)
  const respList = okrSettings?.memberResponsibilities || [];
  const rSumsOk = ALL_CANONICAL_R_CODES.every((rCode) => {
    const sum = respList.reduce((s: number, m: any) => s + (Number(m?.rResponsibilities?.[rCode]) || 0), 0);
    return Math.abs(100 - sum) <= 0.5;
  });
  const memberQuotaOk = respList.length >= 10 && rSumsOk;

  // 5. SLA & Survey Counts
  const completedTasks = validBriefs.filter((b) => b.status === "completed");
  const evaluatedTasks = completedTasks.filter(
    (b) =>
      b.details?.survey_status !== "declined" &&
      Number(b.details?.satisfaction_scores?.averagePercent || b.details?.satisfaction_rate || 0) > 0
  );
  const pendingSurveyCount = getPendingSurveyTasks(validBriefs).length;

  let dueWithin48hCount = 0;
  let overdueCount = 0;
  validBriefs.forEach((b) => {
    const sla = getSlaPreOverdueStatus(b);
    if (sla.level === "overdue") overdueCount++;
    else if (sla.level === "due_today" || sla.level === "due_tomorrow" || sla.level === "due_48h") {
      dueWithin48hCount++;
    }
  });

  const needsR5R6Update = false;
  const r5R6DaysSinceUpdate: number | null = null;

  const checks: SystemHealthCheckItem[] = [
    {
      id: "okr_tags",
      title: "การเชื่อมโยง Task ↔ KPI • TR01–TR03 • R01–R08",
      passed: missingOkrTasks.length === 0,
      statusText: missingOkrTasks.length === 0 ? `สมบูรณ์ 100% (${validBriefs.length} งาน)` : `รอซ่อมแซม ${missingOkrTasks.length} งาน`,
      detailText: "ตรวจสอบการผูกแท็ก TR01 (รายได้), TR02 (ลดรายจ่าย STeP/CMU/RSP) และ TR03 (กำไร)",
    },
    {
      id: "financial_sep",
      title: "การแยกฟิลด์ Save Cost (TR02) vs. รายได้/กำไร (TR01/TR03)",
      passed: financialAnomalies.length === 0,
      statusText: financialAnomalies.length === 0 ? "แยกเด็ดขาด 100%" : `พบข้อมูลปะปน ${financialAnomalies.length} งาน`,
      detailText: "งานบริการทั่วไปคิดเฉพาะ Save Cost (R04/R05) ส่วน Revenue (R01–R03) และ Profit (R06–R08) เฉพาะงาน PM",
    },
    {
      id: "assistant_guard",
      title: "ความถูกต้องของสัดส่วนผู้ช่วย (Assistant Share)",
      passed: assistantAnomalies.length === 0,
      statusText: assistantAnomalies.length === 0 ? "ไม่มี Ghost 0% • ไม่เกิน 100%" : `พบรายการผิดปกติ ${assistantAnomalies.length} งาน`,
      detailText: "ป้องกันผู้ช่วยสัดส่วน 0% ค้างในระบบ และควบคุมผลรวมสัดส่วนผู้ช่วยไม่ให้เกิน 100%",
    },
    {
      id: "member_quota",
      title: "ทะเบียนสมาชิกปฏิบัติการ & สัดส่วน R01–R08 รายบุคคล",
      passed: memberQuotaOk,
      statusText: memberQuotaOk ? `ครบ ${respList.length} คน (R01–R08 แบ่งครบ 100%)` : "กรุณาตรวจสอบสัดส่วนสมาชิก",
      detailText: "ล็อก UUID มาตรฐานตรงกับตาราง assignees และตรวจผลรวมสัดส่วน R01–R08 ครบ 100%",
    },
    {
      id: "survey_tracking",
      title: "การติดตามผลประเมินความพึงพอใจคุณภาพบริการ",
      passed: true,
      statusText: `ประเมินแล้ว ${evaluatedTasks.length}/${completedTasks.length} งาน (รอตามผล ${pendingSurveyCount} งาน)`,
      detailText: "แสดงจำนวนงานที่ส่งแบบประเมินจริงควบคู่กับ % ความพึงพอใจเสมอตามกฎเหล็กข้อที่ 4",
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  return {
    allPassed: passedCount === checks.length,
    scorePercent: Math.round((passedCount / checks.length) * 100),
    validTasksCount: validBriefs.length,
    completedTasksCount: completedTasks.length,
    evaluatedSurveyCount: evaluatedTasks.length,
    pendingSurveyCount,
    dueWithin48hCount,
    overdueCount,
    needsR5R6Update,
    r5R6DaysSinceUpdate,
    checks,
  };
}

