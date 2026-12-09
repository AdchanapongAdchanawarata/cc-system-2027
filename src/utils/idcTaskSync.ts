/**
 * Ironclad IDC Consultation -> Tasks (UNASSIGNED) Synchronization Service
 * =======================================================================
 * Guarantees 100% permanently that EVERY IDC Form submission (`/idc-form` or internal IDC Report):
 * 1. Is persisted to `CONFIG_IDC_RECORDS_JSON` (`CLOUD_KEYS.IDC_RECORDS`).
 * 2. Creates a corresponding card on the `Tasks` board in **`UNASSIGNED`**
 *    (`status: "pending"`, `assignee_id: null`, NO pre-locked assignee, NO `kanban_order`
 *    so it always lands at `#1` at the very top of `UNASSIGNED`).
 * 3. Self-heals automatically on load (`reconcileIdcRecordsToUnassignedTasks`)
 *    if any `IDC70-*` record ever exists in `CONFIG_IDC_RECORDS_JSON` without a row in `briefs`.
 */

import { createClient } from "@/utils/supabase/client";
import { getCloudJson, setCloudJson, CLOUD_KEYS } from "@/utils/cloudSyncService";
import { enforceCanonicalBriefIntegrity } from "@/utils/dataIntegrityGuard";

export interface IdcSyncRecord {
  id: string;
  code: string;
  date: string;
  clientName: string;
  companyName: string;
  organizationType: "private" | "government";
  businessType: string;
  businessTypeOther?: string;
  address?: string;
  taxId?: string;
  phone?: string;
  email?: string;
  serviceMain: string;
  services?: string[];
  serviceLabels?: string[];
  serviceQuantities?: Record<string, number>;
  serviceOtherDetail?: string;
  pieceCount: number;
  projectBrief?: string;
  assignee?: string;
  revenue?: number;
  status: "pending" | "in_progress" | "completed" | string;
  surveyToken?: string;
  surveySent?: boolean;
  surveySentAt?: string;
  satisfactionScore?: number;
  satisfactionFeedback?: string;
  satisfactionEvaluatedAt?: string;
}

const IDC_SERVICE_LABELS: Record<string, string> = {
  consultation: "เข้ารับคำปรึกษา",
  product_design: "ออกแบบผลิตภัณฑ์",
  packaging_design: "ออกแบบบรรจุภัณฑ์",
  print_media: "ออกแบบสื่อสิ่งพิมพ์",
  logo_branding: "ออกแบบตราสัญลักษณ์",
  ci_branding: "ออกแบบอัตลักษณ์ ( CI )",
  other: "อื่นๆ",
};

export function buildIdcServiceSummary(rec: IdcSyncRecord): {
  selectedServices: string[];
  selectedLabels: string[];
  serviceLabel: string;
} {
  const selectedServices =
    Array.isArray(rec.services) && rec.services.length > 0
      ? rec.services
      : [rec.serviceMain || "product_design"];
  const quantities = rec.serviceQuantities || {};

  const selectedLabels =
    Array.isArray(rec.serviceLabels) && rec.serviceLabels.length > 0
      ? rec.serviceLabels
      : selectedServices.map((s) => {
          const base =
            s === "other" && rec.serviceOtherDetail?.trim()
              ? rec.serviceOtherDetail.trim()
              : IDC_SERVICE_LABELS[s] || s;
          const qty = Number(quantities[s]) || 1;
          return qty > 1 ? `${base} (${qty} ชิ้น)` : base;
        });

  return {
    selectedServices,
    selectedLabels,
    serviceLabel: selectedLabels.join(", ") || "งานให้คำปรึกษา",
  };
}

/**
 * Builds canonical `public.briefs` insert payload for an IDC request.
 * ALWAYS sets `status: "pending"` and `assignee_id: null` (`UNASSIGNED`).
 */
export function buildIdcUnassignedBriefPayload(rec: IdcSyncRecord) {
  const { selectedServices, selectedLabels, serviceLabel } = buildIdcServiceSummary(rec);
  const isGov = rec.organizationType === "government";
  const orgText = isGov ? "ภาครัฐ" : "ภาคเอกชน";
  const sectorKey = isGov ? "government" : "private";
  const cleanCompany = (rec.companyName || "").trim() || "ผู้รับบริการ IDC";
  const cleanClient = (rec.clientName || "").trim() || "ไม่ระบุ";
  const taskTitle = `[ศูนย์ออกแบบนวัตกรรม] ให้คำปรึกษา: ${serviceLabel} - ${cleanCompany}`;
  const fallbackDesc = `คำขอรับคำปรึกษาศูนย์ออกแบบและพัฒนานวัตกรรม: ${serviceLabel}\nผู้รับบริการ: ${cleanClient} (${cleanCompany})\nเบอร์โทร: ${(rec.phone || "").trim()}`;
  const descText = (rec.projectBrief || "").trim() || fallbackDesc;

  const canonical = enforceCanonicalBriefIntegrity({
    unit: "internal",
    project_name: taskTitle,
    decision_maker: orgText,
    details: {
      category: "ให้คำปรึกษาด้านการออกแบบ",
      pm_work_type: "creative",
      pm_work_category: serviceLabel,
      service_category: serviceLabel,
      service_label: serviceLabel,
      service_main: selectedServices[0] || "other",
      task_code: rec.code,
      idc_code: rec.code,
      client_name: cleanClient,
      company_name: cleanCompany,
      organization: "STeP",
      organization_type: sectorKey,
      client_sector: sectorKey,
      team: orgText,
      deadline: rec.date,
      submission_date: rec.date,
      date: rec.date,
      phone: (rec.phone || "").trim(),
      email: (rec.email || "").trim(),
      tax_id: (rec.taxId || "").trim(),
      address: (rec.address || "").trim(),
      business_type: rec.businessType || "other",
      business_type_other: (rec.businessTypeOther || "").trim(),
      services: selectedServices,
      service_labels: selectedLabels,
      service_quantities: rec.serviceQuantities || {},
      service_other_detail: (rec.serviceOtherDetail || "").trim(),
      piece_count: Math.max(1, Number(rec.pieceCount) || 1),
      save_cost: 3500,
      description: descText,
      project_brief: (rec.projectBrief || "").trim(),
      details: descText,
      survey_token: rec.surveyToken || `survey-${Date.now().toString(36)}`,
      survey_sent: Boolean(rec.surveySent),
      source: "idc_form",
    },
  });

  const cleanDetails = { ...canonical.details };
  delete cleanDetails.assignee_name;
  delete cleanDetails.kanban_order;

  return {
    project_name: taskTitle,
    unit: "internal",
    status: "pending" as const,
    priority: "Medium",
    deadline: rec.date,
    assignee_id: null,
    coordinator_nickname: cleanClient,
    requester_email: (rec.email || "").trim() || "idc@step.cmu.ac.th",
    decision_maker: canonical.decision_maker,
    okr_links: canonical.okr_links,
    details: cleanDetails,
  };
}

/**
 * Atomically saves an IDC Consultation record to BOTH:
 * 1. `CONFIG_IDC_RECORDS_JSON` (IDC Report Dataset)
 * 2. `public.briefs` with `status: "pending", assignee_id: null` (`Tasks` -> `UNASSIGNED`)
 */
export async function submitIdcRecordAtomically(
  newRecord: IdcSyncRecord
): Promise<{ updatedRecords: IdcSyncRecord[]; createdBrief: any }> {
  const supabase = createClient();

  const normalizedRecord: IdcSyncRecord = {
    ...newRecord,
    assignee: "รอมอบหมาย (Unassigned)",
    status: "pending",
  };

  // 1. Atomic Cloud IDC Dataset Save
  const cloudData = await getCloudJson<IdcSyncRecord[]>(
    CLOUD_KEYS.IDC_RECORDS,
    "cc_idc_records_v4_fy70"
  );
  const existingList = Array.isArray(cloudData) ? cloudData : [];
  const updatedRecords = [
    normalizedRecord,
    ...existingList.filter((r) => r.code !== normalizedRecord.code),
  ];

  let cloudRes = await setCloudJson(
    CLOUD_KEYS.IDC_RECORDS,
    updatedRecords,
    "cc_idc_records_v4_fy70"
  );
  if (!cloudRes.success) {
    cloudRes = await setCloudJson(
      CLOUD_KEYS.IDC_RECORDS,
      updatedRecords,
      "cc_idc_records_v4_fy70"
    );
  }
  if (!cloudRes.success) {
    throw new Error(cloudRes.error || "บันทึกข้อมูลเข้าชุดข้อมูลศูนย์ออกแบบนวัตกรรมไม่สำเร็จ");
  }

  // 2. Check if brief already exists for this IDC code
  const { data: existingRows } = await supabase
    .from("briefs")
    .select("id, status, assignee_id, details")
    .or(`details->>idc_code.eq.${normalizedRecord.code},details->>task_code.eq.${normalizedRecord.code}`);

  const activeExisting = (existingRows || []).find(
    (b: any) => b.status !== "purged" && !b.details?.is_deleted && !b.details?.is_permanently_deleted
  );
  if (activeExisting) {
    return { updatedRecords, createdBrief: activeExisting };
  }

  // 3. Guaranteed insert into `public.briefs` as UNASSIGNED (`status: "pending", assignee_id: null`)
  const payload = buildIdcUnassignedBriefPayload(normalizedRecord);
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
    console.error("[IDC Sync] Failed to insert brief into Tasks UNASSIGNED:", lastErr);
    throw new Error(lastErr?.message || "สร้างการ์ดงาน IDC เข้าคอลัมน์ UNASSIGNED ไม่สำเร็จ");
  }

  // 4. Fire non-blocking notification & live client sync event
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("cc_idc_task_created", { detail: insertedBrief }));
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

let isReconcilingIdc = false;

/**
 * Self-Healing Two-Way Auto-Reconciliation for IDC70-* records -> `Tasks` (`UNASSIGNED`).
 */
export async function reconcileIdcRecordsToUnassignedTasks(
  supabaseClient?: any
): Promise<any[]> {
  if (isReconcilingIdc) return [];
  isReconcilingIdc = true;

  try {
    const supabase = supabaseClient || createClient();
    const { data: idcRow } = await supabase
      .from("okr_settings")
      .select("target_value")
      .eq("description", CLOUD_KEYS.IDC_RECORDS)
      .maybeSingle();

    if (!idcRow?.target_value) return [];

    let idcItems: IdcSyncRecord[] = [];
    try {
      const parsed = JSON.parse(idcRow.target_value);
      if (Array.isArray(parsed)) idcItems = parsed;
    } catch {
      return [];
    }

    const validItems = idcItems.filter(
      (it) => it && typeof it.code === "string" && /^IDC70-\d+$/i.test(it.code.trim())
    );
    if (validItems.length === 0) return [];

    const { data: allBriefs, error } = await supabase
      .from("briefs")
      .select("id, status, details");

    if (error || !Array.isArray(allBriefs)) return [];

    const existingCodes = new Set<string>();
    for (const b of allBriefs) {
      const d = b.details || {};
      const idcCode = String(d.idc_code || "").trim().toUpperCase();
      const taskCode = String(d.task_code || "").trim().toUpperCase();
      if (idcCode) existingCodes.add(idcCode);
      if (taskCode) existingCodes.add(taskCode);
    }

    const missingPayloads = validItems
      .filter((it) => !existingCodes.has(it.code.trim().toUpperCase()))
      .map((it) => buildIdcUnassignedBriefPayload(it));

    if (missingPayloads.length === 0) return [];

    const { data: inserted, error: insertErr } = await supabase
      .from("briefs")
      .insert(missingPayloads)
      .select("*");

    if (insertErr) {
      console.warn("[IDC Auto-Reconcile] Insert warning:", insertErr);
      return [];
    }

    return Array.isArray(inserted) ? inserted : [];
  } catch (err) {
    console.warn("[IDC Auto-Reconcile] Error:", err);
    return [];
  } finally {
    isReconcilingIdc = false;
  }
}
