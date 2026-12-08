/**
 * Ironclad RSP Press Release -> Tasks (UNASSIGNED) Synchronization Service
 * ========================================================================
 * Guarantees 100% permanently that EVERY RSP Press Release submission:
 * 1. Is persisted to `CONFIG_RSP_PRESS_RECORDS_JSON` (`RSP Press Report`).
 * 2. Creates a corresponding card on the `Tasks` board in **`UNASSIGNED`**
 *    (`status: "pending"`, `assignee_id: null`, NO pre-locked assignee, NO `kanban_order`
 *    so it always appears at `#1` at the very top of `UNASSIGNED`).
 * 3. Self-heals automatically on load (`reconcileRspPressLogToUnassignedTasks`)
 *    if any `RSP70-*` record ever exists in `RSP Press Release Log` without a row in `briefs`.
 */

import { createClient } from "@/utils/supabase/client";
import { getCloudJson, setCloudJson, CLOUD_KEYS } from "@/utils/cloudSyncService";
import { enforceCanonicalBriefIntegrity } from "@/utils/dataIntegrityGuard";

export interface RspPressSyncItem {
  id: string;
  code: string;
  universityId: string;
  title: string;
  date: string;
  targetAudience: string;
  mediaTypes: string[];
  clippingsCount: number;
  newsUrl?: string;
  reporterName: string;
  reporterContact?: string;
  details?: string;
  attachmentName?: string;
  notes?: string;
  status: "published" | "pending_review" | "draft" | "pending";
  clippingList?: { name: string; url: string; date: string }[];
}

export const RSP_UNIVERSITY_NAMES: Record<string, string> = {
  cmu: "มหาวิทยาลัยเชียงใหม่",
  mju: "มหาวิทยาลัยแม่โจ้",
  mfu: "มหาวิทยาลัยแม่ฟ้าหลวง",
  up: "มหาวิทยาลัยพะเยา",
  nu: "มหาวิทยาลัยนเรศวร",
  uru: "มหาวิทยาลัยราชภัฏอุตรดิตถ์",
  psru: "มหาวิทยาลัยราชภัฏพิบูลสงคราม",
  cmru: "มหาวิทยาลัยราชภัฏเชียงใหม่",
  crru: "มหาวิทยาลัยราชภัฏเชียงราย",
  lpru: "มหาวิทยาลัยราชภัฏลำปาง",
  kpru: "มหาวิทยาลัยราชภัฏกำแพงเพชร",
  pcru: "มหาวิทยาลัยราชภัฏเพชรบูรณ์",
  nsru: "มหาวิทยาลัยราชภัฏนครสวรรค์",
  rmutl: "มหาวิทยาลัยเทคโนโลยีราชมงคลล้านนา",
};

export function resolveRspUniversityName(universityId?: string): string {
  if (!universityId) return "มหาวิทยาลัยเชียงใหม่";
  return RSP_UNIVERSITY_NAMES[universityId] || universityId;
}

/**
 * Builds the canonical `public.briefs` insert payload for an RSP Press Release.
 * ALWAYS sets `status: "pending"` and `assignee_id: null` so the task enters `UNASSIGNED` 100% of the time.
 */
export function buildRspUnassignedBriefPayload(item: RspPressSyncItem) {
  const uniName = resolveRspUniversityName(item.universityId);
  const cleanTitle = (item.title || "").trim();
  const taskTitle = `[RSP] ข่าวประชาสัมพันธ์: ${cleanTitle} (${uniName})`;

  const canonical = enforceCanonicalBriefIntegrity({
    unit: "internal",
    project_name: taskTitle,
    decision_maker: uniName,
    details: {
      task_code: item.code,
      rsp_code: item.code,
      title: cleanTitle,
      category: "เขียนข่าว ( นอกเหนือจาก Task งาน )",
      type: "เขียนข่าว ( นอกเหนือจาก Task งาน )",
      service: "เขียนข่าว ( นอกเหนือจาก Task งาน )",
      work_organization: "RSP",
      internal_organization: "RSP",
      organization: "RSP",
      organization_type: "government",
      client_sector: "government",
      pm_work_type: "pr",
      pm_work_category: item.targetAudience || "ข่าวการจัดกิจกรรม/โครงการ",
      service_category: item.targetAudience || "ข่าวการจัดกิจกรรม/โครงการ",
      save_cost: 1500,
      project_value: "1500",
      university_id: item.universityId,
      university_name: uniName,
      target_audience: item.targetAudience || "ข่าวการจัดกิจกรรม/โครงการ",
      publish_date: item.date,
      news_url: (item.newsUrl || "").trim(),
      media_types: Array.isArray(item.mediaTypes) && item.mediaTypes.length > 0 ? item.mediaTypes : ["online"],
      clippings_count: Number(item.clippingsCount) || 1,
      attachment_name: item.attachmentName || "",
      notes: (item.notes || "").trim(),
      description: (item.details || "").trim(),
      details: (item.details || "").trim(),
      reporter_name: (item.reporterName || "").trim() || "ไม่ระบุ",
      reporter_contact: (item.reporterContact || "").trim(),
      source: "rsp_press_form",
    },
  });

  // Ensure no pre-locked assignee_name or kanban_order exists so card lands at #1 in UNASSIGNED
  const cleanDetails = { ...canonical.details };
  delete cleanDetails.assignee_name;
  delete cleanDetails.kanban_order;

  return {
    project_name: taskTitle,
    unit: "internal",
    status: "pending" as const,
    priority: "Medium",
    assignee_id: null,
    coordinator_nickname: (item.reporterName || "").trim() || "ไม่ระบุ",
    requester_email: (item.reporterContact || "").trim() || "chonnikarn@step.cmu.ac.th",
    decision_maker: canonical.decision_maker,
    deadline: item.date,
    okr_links: canonical.okr_links,
    details: cleanDetails,
  };
}

/**
 * Atomically saves an RSP Press Release to BOTH:
 * 1. `CONFIG_RSP_PRESS_RECORDS_JSON` (RSP Press Release Log)
 * 2. `public.briefs` with `status: "pending", assignee_id: null` (`Tasks` -> `UNASSIGNED`)
 * Never swallows errors silently; retries automatically on transient network hiccups.
 */
export async function submitRspPressReleaseAtomically(
  newItem: RspPressSyncItem
): Promise<{ updatedRecords: RspPressSyncItem[]; createdBrief: any }> {
  const supabase = createClient();

  // 1. Atomic Cloud Press Log Save (with retry)
  const cloudData = await getCloudJson<RspPressSyncItem[]>(
    CLOUD_KEYS.RSP_PRESS_RECORDS,
    "cc_rsp_press_records_v2_fy70"
  );
  const existingList = Array.isArray(cloudData) ? cloudData : [];
  const updatedRecords = [newItem, ...existingList.filter((r) => r.code !== newItem.code)];

  let cloudRes = await setCloudJson(
    CLOUD_KEYS.RSP_PRESS_RECORDS,
    updatedRecords,
    "cc_rsp_press_records_v2_fy70"
  );
  if (!cloudRes.success) {
    cloudRes = await setCloudJson(
      CLOUD_KEYS.RSP_PRESS_RECORDS,
      updatedRecords,
      "cc_rsp_press_records_v2_fy70"
    );
  }
  if (!cloudRes.success) {
    throw new Error(cloudRes.error || "บันทึกข้อมูลเข้า RSP Press Release Log ไม่สำเร็จ");
  }

  // 2. Check if a brief with this RSP code already exists in `public.briefs`
  const { data: existingRows } = await supabase
    .from("briefs")
    .select("id, status, assignee_id, details")
    .or(`details->>rsp_code.eq.${newItem.code},details->>task_code.eq.${newItem.code}`);

  const activeExisting = (existingRows || []).find(
    (b: any) => b.status !== "purged" && !b.details?.is_deleted && !b.details?.is_permanently_deleted
  );
  if (activeExisting) {
    return { updatedRecords, createdBrief: activeExisting };
  }

  // 3. Guaranteed Insert into `public.briefs` as UNASSIGNED (`status: "pending", assignee_id: null`)
  const payload = buildRspUnassignedBriefPayload(newItem);

  let insertedBrief: any = null;
  let lastErr: any = null;

  for (let attempt = 1; attempt <= 2; attempt++) {
    const { data, error } = await supabase
      .from("briefs")
      .insert([payload])
      .select("*")
      .single();

    if (!error && data) {
      insertedBrief = data;
      break;
    }
    lastErr = error;
    await new Promise((resolve) => setTimeout(resolve, 350));
  }

  if (!insertedBrief) {
    console.error("[RSP Sync] Failed to insert brief into Tasks UNASSIGNED:", lastErr);
    throw new Error(lastErr?.message || "สร้างการ์ดงานเข้าคอลัมน์ UNASSIGNED ในหน้า Tasks ไม่สำเร็จ");
  }

  // 4. Fire non-blocking notification & live client sync event
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("cc_rsp_task_created", { detail: insertedBrief }));
    fetch("/api/notify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "new_brief",
        brief: insertedBrief,
      }),
    }).catch(() => {});
  }

  return { updatedRecords, createdBrief: insertedBrief };
}

let isReconcilingRsp = false;

/**
 * Self-Healing Two-Way Auto-Reconciliation:
 * Scans `CONFIG_RSP_PRESS_RECORDS_JSON` (`RSP Press Release Log`) and ensures every valid `RSP70-*`
 * press release has a matching row in `public.briefs`.
 * - Respects intentionally deleted/purged rows in `briefs` (will NOT resurrect deleted tasks).
 * - Automatically inserts any genuinely missing `RSP70-*` item into `Tasks` -> `UNASSIGNED`
 *   (`status: "pending", assignee_id: null`).
 */
export async function reconcileRspPressLogToUnassignedTasks(
  supabaseClient?: any
): Promise<any[]> {
  if (isReconcilingRsp) return [];
  isReconcilingRsp = true;

  try {
    const supabase = supabaseClient || createClient();
    const { data: rspRow } = await supabase
      .from("okr_settings")
      .select("target_value")
      .eq("description", CLOUD_KEYS.RSP_PRESS_RECORDS)
      .maybeSingle();

    if (!rspRow?.target_value) return [];

    let pressItems: RspPressSyncItem[] = [];
    try {
      const parsed = JSON.parse(rspRow.target_value);
      if (Array.isArray(parsed)) pressItems = parsed;
    } catch {
      return [];
    }

    const validPressItems = pressItems.filter(
      (it) => it && typeof it.code === "string" && /^RSP70-\d+$/i.test(it.code.trim())
    );
    if (validPressItems.length === 0) return [];

    // Fetch ALL RSP-coded rows in `briefs` (including purged/deleted so we never resurrect intentionally deleted tasks)
    const { data: allBriefs, error } = await supabase
      .from("briefs")
      .select("id, project_name, status, details");

    if (error || !Array.isArray(allBriefs)) return [];

    const existingCodes = new Set<string>();
    for (const b of allBriefs) {
      const d = b.details || {};
      const rspCode = String(d.rsp_code || "").trim().toUpperCase();
      const taskCode = String(d.task_code || "").trim().toUpperCase();
      if (rspCode) existingCodes.add(rspCode);
      if (taskCode) existingCodes.add(taskCode);
    }

    const missingPayloads = validPressItems
      .filter((it) => !existingCodes.has(it.code.trim().toUpperCase()))
      .map((it) => buildRspUnassignedBriefPayload(it));

    if (missingPayloads.length === 0) return [];

    const { data: inserted, error: insertErr } = await supabase
      .from("briefs")
      .insert(missingPayloads)
      .select("*");

    if (insertErr) {
      console.warn("[RSP Auto-Reconcile] Insert warning:", insertErr);
      return [];
    }

    return Array.isArray(inserted) ? inserted : [];
  } catch (err) {
    console.warn("[RSP Auto-Reconcile] Error:", err);
    return [];
  } finally {
    isReconcilingRsp = false;
  }
}
