import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { parseMemberRecord } from "@/utils/memberProfile";
import {
  enforceCanonicalBriefIntegrity,
  appendTaskRevisionSnapshot,
} from "@/utils/dataIntegrityGuard";
import { FISCAL_YEAR } from "@/utils/taskCodeService";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "";

function getServerSupabase() {
  if (!supabaseUrl || !supabaseKey) return null;
  return createClient(supabaseUrl, supabaseKey);
}

interface VerifiedAdminActor {
  id: string;
  name: string;
  email: string;
}

/**
 * Verifies against the live `public.assignees` table on the server that the caller
 * is an active, authorized Admin (rejecting viewers, regular assignees, and role tampering).
 */
async function verifyAdminCaller(
  supabase: any,
  actorPayload: { id?: string; email?: string; name?: string; role?: string } | undefined
): Promise<{ authorized: true; admin: VerifiedAdminActor } | { authorized: false; reason: string }> {
  if (!actorPayload) {
    return { authorized: false, reason: "ไม่พบข้อมูลผู้ใช้งาน กรุณาเข้าสู่ระบบใหม่อีกครั้ง" };
  }

  // If Admin is testing in simulated Assignee/Viewer mode, respect their active read-only/non-admin simulation
  if (actorPayload.role && actorPayload.role !== "admin") {
    return {
      authorized: false,
      reason: "เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถทำรายการนี้ได้",
    };
  }

  const normEmail = (actorPayload.email || "").toLowerCase().trim();
  const normId = (actorPayload.id || "").trim();
  if (!normEmail && !normId) {
    return { authorized: false, reason: "ไม่พบอีเมลหรือรหัสผู้ดูแลระบบ กรุณาเข้าสู่ระบบใหม่" };
  }

  const { data: members, error } = await supabase
    .from("assignees")
    .select("id, name, email, unit, is_active");

  if (error || !Array.isArray(members)) {
    return { authorized: false, reason: "ไม่สามารถตรวจสอบสิทธิ์ผู้ดูแลระบบจากฐานข้อมูลได้" };
  }

  const matched = members.find((m: any) => {
    if (normId && m.id === normId) return true;
    const primary = (m.email || "").toLowerCase().trim();
    const parsed = parseMemberRecord(m);
    const secondary = (parsed.cmuEmail || "").toLowerCase().trim();
    return Boolean(normEmail && (primary === normEmail || secondary === normEmail));
  });

  if (!matched) {
    return { authorized: false, reason: "ไม่พบบัญชีผู้ใช้นี้ในทะเบียนทีมงานที่ได้รับอนุญาต" };
  }

  const parsed = parseMemberRecord(matched);
  if (matched.is_active === false || parsed.isActive === false) {
    return { authorized: false, reason: "บัญชีผู้ใช้นี้ถูกปิดการใช้งานแล้ว" };
  }

  const primaryEmail = (matched.email || normEmail).toLowerCase().trim();
  const isViewer = parsed.role === "viewer";
  const isWa = primaryEmail.includes("wasita") || String(matched.name || "").includes("วา");
  const isTrueAdmin =
    !isViewer &&
    !isWa &&
    (parsed.role === "admin" ||
      primaryEmail.includes("adchanapong") ||
      String(matched.name || "").includes("จ๊อบ"));

  if (!isTrueAdmin) {
    return {
      authorized: false,
      reason: "ปฏิเสธการเข้าถึง (403): บัญชีของคุณไม่มีสิทธิ์ระดับผู้ดูแลระบบ (Admin)",
    };
  }

  return {
    authorized: true,
    admin: {
      id: matched.id,
      name: matched.name || parsed.name || "Admin",
      email: primaryEmail,
    },
  };
}

async function appendServerAuditLog(
  supabase: any,
  admin: VerifiedAdminActor,
  action: string,
  notes: string,
  extra?: Record<string, any>
) {
  try {
    const { data: row } = await supabase
      .from("okr_settings")
      .select("id, target_value")
      .eq("description", "CONFIG_AUDIT_LOGS_JSON")
      .maybeSingle();

    const existing = row?.target_value ? JSON.parse(row.target_value) : [];
    const entry = {
      id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      action,
      actor_name: admin.name,
      actor_email: admin.email,
      actor_role: "admin",
      timestamp: new Date().toISOString(),
      details: {
        notes,
        verified_by_server: true,
        ...(extra || {}),
      },
    };
    const updated = JSON.stringify([entry, ...(Array.isArray(existing) ? existing : [])].slice(0, 200));

    if (row?.id) {
      await supabase
        .from("okr_settings")
        .update({ target_value: updated, is_active: true })
        .eq("id", row.id);
    } else {
      await supabase.from("okr_settings").insert([
        {
          type: "KR",
          description: "CONFIG_AUDIT_LOGS_JSON",
          target_value: updated,
          is_active: true,
        },
      ]);
    }
  } catch (e) {
    console.warn("[AdminGuard] Failed to write server audit log:", e);
  }
}

/**
 * Ensures `CONFIG_TASK_SEQUENCES_JSON` permanently records the highest sequence number
 * across ALL rows (including purged rows) BEFORE any purged rows are deleted.
 */
async function lockTaskSequenceHighWaterMarks(supabase: any) {
  const prefixes = ["DS", "CT", "PR", "IT", "IDC", "RSP"] as const;
  const maxByPrefix: Record<string, number> = {
    DS: 0,
    CT: 0,
    PR: 0,
    IT: 0,
    IDC: 0,
    RSP: 0,
  };

  const { data: seqRow } = await supabase
    .from("okr_settings")
    .select("id, target_value")
    .eq("description", "CONFIG_TASK_SEQUENCES_JSON")
    .maybeSingle();

  if (seqRow?.target_value) {
    try {
      const parsed = JSON.parse(seqRow.target_value);
      for (const p of prefixes) {
        maxByPrefix[p] = Math.max(0, Number(parsed[p]) || 0);
      }
    } catch {}
  }

  const { data: allBriefs } = await supabase.from("briefs").select("details");
  if (Array.isArray(allBriefs)) {
    for (const b of allBriefs) {
      const d = b.details || {};
      const candidates = [d.task_code, d.idc_code, d.rsp_code].filter(Boolean);
      for (const raw of candidates) {
        const str = String(raw).toUpperCase().trim();
        for (const p of prefixes) {
          const m = str.match(new RegExp(`^${p}${FISCAL_YEAR}-(\\d+)$`));
          if (m && m[1]) {
            const num = parseInt(m[1], 10);
            if (num > maxByPrefix[p]) maxByPrefix[p] = num;
          }
        }
      }
    }
  }

  for (const [p, key] of [
    ["RSP", "CONFIG_RSP_PRESS_RECORDS_JSON"],
    ["IDC", "CONFIG_IDC_RECORDS_JSON"],
  ] as const) {
    const { data: cRow } = await supabase
      .from("okr_settings")
      .select("target_value")
      .eq("description", key)
      .maybeSingle();
    if (cRow?.target_value) {
      try {
        const list = JSON.parse(cRow.target_value);
        if (Array.isArray(list)) {
          for (const it of list) {
            const m = String(it?.code || "")
              .toUpperCase()
              .trim()
              .match(new RegExp(`^${p}${FISCAL_YEAR}-(\\d+)$`));
            if (m && m[1]) {
              const num = parseInt(m[1], 10);
              if (num > maxByPrefix[p]) maxByPrefix[p] = num;
            }
          }
        }
      } catch {}
    }
  }

  const jsonStr = JSON.stringify(maxByPrefix);
  if (seqRow?.id) {
    await supabase
      .from("okr_settings")
      .update({ target_value: jsonStr, is_active: true })
      .eq("id", seqRow.id);
  } else {
    await supabase.from("okr_settings").insert([
      {
        type: "KR",
        description: "CONFIG_TASK_SEQUENCES_JSON",
        target_value: jsonStr,
        is_active: true,
      },
    ]);
  }

  return maxByPrefix;
}

export async function POST(request: Request) {
  const supabase = getServerSupabase();
  if (!supabase) {
    return NextResponse.json(
      { success: false, error: "Supabase configuration missing" },
      { status: 500 }
    );
  }

  try {
    const body = await request.json();
    const { action, actor } = body || {};

    const authCheck = await verifyAdminCaller(supabase, actor);
    if (!authCheck.authorized) {
      return NextResponse.json(
        { success: false, error: authCheck.reason },
        { status: 403 }
      );
    }
    const admin = authCheck.admin;

    // =========================================================================
    // ACTION 1: SAFE VACUUM PURGED BRIEFS
    // =========================================================================
    if (action === "vacuum_purged_briefs") {
      const daysThreshold = Math.max(0, Number(body.daysThreshold) || 0);
      const lockedSequences = await lockTaskSequenceHighWaterMarks(supabase);

      const { data: candidates, error } = await supabase
        .from("briefs")
        .select("id, status, project_name, okr_links, assignee_id, details, created_at")
        .or("status.eq.purged,details->>is_permanently_deleted.eq.true");

      if (error) throw error;

      const cutoffMs =
        daysThreshold > 0
          ? Date.now() - daysThreshold * 24 * 60 * 60 * 1000
          : Infinity;

      const toDeleteIds: string[] = [];
      let beforeBytes = 0;
      for (const c of candidates || []) {
        const isPurged = c.status === "purged" || c.details?.is_permanently_deleted === true;
        if (!isPurged) continue;

        if (daysThreshold === 0) {
          toDeleteIds.push(c.id);
          beforeBytes += JSON.stringify(c).length;
        } else {
          const ts = c.details?.purged_at || c.details?.deleted_at || c.created_at;
          if (!ts || new Date(ts).getTime() <= cutoffMs) {
            toDeleteIds.push(c.id);
            beforeBytes += JSON.stringify(c).length;
          }
        }
      }

      let physicallyDeletedCount = 0;
      for (let i = 0; i < toDeleteIds.length; i += 100) {
        const chunk = toDeleteIds.slice(i, i + 100);
        const { data: delRows, error: delErr } = await supabase
          .from("briefs")
          .delete()
          .in("id", chunk)
          .select("id");
        if (!delErr && Array.isArray(delRows)) {
          physicallyDeletedCount += delRows.length;
        }
      }

      // Stage 2 Fallback: If RLS restricts physical DELETE via anon key, compact remaining purged rows
      // down to minimal 40-byte tombstones (85%+ payload reduction) so DB stays ultra-lean.
      let compactedCount = 0;
      if (physicallyDeletedCount < toDeleteIds.length) {
        const uncompactedIds = (candidates || [])
          .filter((c: any) => toDeleteIds.includes(c.id) && !c.details?.is_compacted)
          .map((c: any) => c.id);

        for (let i = 0; i < uncompactedIds.length; i += 100) {
          const chunk = uncompactedIds.slice(i, i + 100);
          const { error: compErr } = await supabase
            .from("briefs")
            .update({
              project_name: "[PURGED]",
              assignee_id: null,
              okr_links: [],
              coordinator_nickname: null,
              requester_email: null,
              requester_phone: null,
              decision_maker: null,
              details: {
                is_deleted: true,
                is_permanently_deleted: true,
                is_compacted: true,
              },
            })
            .in("id", chunk);
          if (!compErr) compactedCount += chunk.length;
        }
      }

      const freedKb = Math.max(0, Math.round((beforeBytes * 0.85) / 1024));
      await appendServerAuditLog(
        supabase,
        admin,
        "TASK_PURGE",
        `Safe Vacuum ล้าง/บีบอัดข้อมูลขยะถาวร (ลบจริง ${physicallyDeletedCount} แถว • บีบอัด ${compactedCount} แถว • คืนพื้นที่ ~${freedKb} KB)`,
        {
          physically_deleted: physicallyDeletedCount,
          compacted_count: compactedCount,
          freed_kb: freedKb,
          days_threshold: daysThreshold,
        }
      );

      return NextResponse.json({
        success: true,
        purgedCount: physicallyDeletedCount + compactedCount,
        physicallyDeletedCount,
        compactedCount,
        freedKb,
        lockedSequences,
      });
    }

    // =========================================================================
    // ACTION 2: ADMIN BATCH UPDATE BRIEFS (STATUS / ASSIGNEE / DEADLINE)
    // =========================================================================
    if (action === "batch_update_briefs") {
      const briefIds: string[] = Array.isArray(body.briefIds) ? body.briefIds.filter(Boolean) : [];
      const batchUpdates = body.updates || {};
      if (briefIds.length === 0) {
        return NextResponse.json({ success: false, error: "ไม่ได้เลือกรายการงาน" }, { status: 400 });
      }

      const { data: targetBriefs, error: fetchErr } = await supabase
        .from("briefs")
        .select("*")
        .in("id", briefIds);
      if (fetchErr) throw fetchErr;

      const nowIso = new Date().toISOString();
      const updatedRows: any[] = [];

      for (const b of targetBriefs || []) {
        const nextRowUpdates: Record<string, any> = {};
        const nextDetails: Record<string, any> = { ...(b.details || {}) };

        if (batchUpdates.status !== undefined && batchUpdates.status !== "") {
          nextRowUpdates.status = batchUpdates.status;
          if (batchUpdates.status === "in_progress" && !b.in_progress_at) {
            nextRowUpdates.in_progress_at = nowIso;
          }
          if (
            (batchUpdates.status === "completed" || batchUpdates.status === "cancelled") &&
            !b.completed_at
          ) {
            nextRowUpdates.completed_at = nowIso;
          }
          delete nextDetails.kanban_order;
        }

        if (batchUpdates.assignee_id !== undefined) {
          const nextAid = batchUpdates.assignee_id || null;
          nextRowUpdates.assignee_id = nextAid;
          if (nextAid && !b.assignee_id) {
            nextDetails.assigned_at = nowIso;
          }
          if (!nextAid) {
            delete nextDetails.assignee_name;
          } else if (batchUpdates.assignee_name) {
            nextDetails.assignee_name = batchUpdates.assignee_name;
          }
          delete nextDetails.kanban_order;
        }

        if (batchUpdates.deadline) {
          nextRowUpdates.deadline = batchUpdates.deadline;
          nextDetails.deadline = batchUpdates.deadline;
          nextDetails.target_deadline = batchUpdates.deadline;
          if (nextDetails.publish_date) {
            nextDetails.publish_date = batchUpdates.deadline;
          }
        }

        const revHistory = appendTaskRevisionSnapshot(
          b,
          { ...nextRowUpdates, details: nextDetails },
          admin.name
        );
        nextDetails.revision_history = revHistory;

        const canonical = enforceCanonicalBriefIntegrity({
          unit: b.unit,
          project_name: b.project_name,
          decision_maker: b.decision_maker,
          okr_links: b.okr_links,
          details: nextDetails,
        });

        nextRowUpdates.details = canonical.details;
        nextRowUpdates.okr_links = canonical.okr_links;

        const { data: savedRow, error: upErr } = await supabase
          .from("briefs")
          .update(nextRowUpdates)
          .eq("id", b.id)
          .select("*")
          .single();

        if (!upErr && savedRow) {
          updatedRows.push(savedRow);
        }
      }

      await appendServerAuditLog(
        supabase,
        admin,
        "TASK_EDIT",
        `Admin Batch Update แก้ไขกลุ่มงานพร้อมกัน ${updatedRows.length} งาน`,
        {
          count: updatedRows.length,
          status: batchUpdates.status || null,
          deadline: batchUpdates.deadline || null,
          assignee_id: batchUpdates.assignee_id ?? "unchanged",
        }
      );

      return NextResponse.json({
        success: true,
        updatedCount: updatedRows.length,
        updatedRows,
      });
    }

    // =========================================================================
    // ACTION 3: SERVER-GUARDED SAVE OKR ALLOCATIONS (R01-R08 & TR01-TR03)
    // =========================================================================
    if (action === "save_okr_allocations") {
      const { stateJson, targetRows } = body;
      if (!stateJson) {
        return NextResponse.json({ success: false, error: "ข้อมูลเป้าหมายไม่ครบถ้วน" }, { status: 400 });
      }

      const { data: existingState } = await supabase
        .from("okr_settings")
        .select("id")
        .eq("description", "CONFIG_OKR_STATE_JSON")
        .maybeSingle();

      const jsonStr = typeof stateJson === "string" ? stateJson : JSON.stringify(stateJson);
      if (existingState?.id) {
        const { error } = await supabase
          .from("okr_settings")
          .update({ target_value: jsonStr, is_active: true })
          .eq("id", existingState.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("okr_settings").insert([
          {
            type: "KR",
            description: "CONFIG_OKR_STATE_JSON",
            target_value: jsonStr,
            is_active: true,
          },
        ]);
        if (error) throw error;
      }

      if (Array.isArray(targetRows)) {
        for (const row of targetRows) {
          if (!row?.description) continue;
          const { data: ex } = await supabase
            .from("okr_settings")
            .select("id")
            .eq("description", row.description)
            .maybeSingle();
          if (ex?.id) {
            await supabase
              .from("okr_settings")
              .update({
                type: row.type || "R",
                target_value: String(row.target_value),
                is_active: true,
              })
              .eq("id", ex.id);
          }
        }
      }

      await appendServerAuditLog(
        supabase,
        admin,
        "SETTINGS_CHANGE",
        "บันทึกเป้าหมายและสัดส่วนความรับผิดชอบ KPI • TR01–TR03 • R01–R08 (Server Verified)"
      );

      return NextResponse.json({ success: true });
    }

    // =========================================================================
    // ACTION 4: SERVER-GUARDED DELETE TEAM MEMBER
    // =========================================================================
    if (action === "delete_team_member") {
      const memberId = String(body.memberId || "").trim();
      const memberDisplayName = String(body.memberName || "").trim();
      if (!memberId) {
        return NextResponse.json({ success: false, error: "ไม่พบรหัสสมาชิกที่ต้องการลบ" }, { status: 400 });
      }
      if (memberId === admin.id) {
        return NextResponse.json(
          { success: false, error: "ไม่สามารถลบบัญชีผู้ดูแลระบบของตนเองได้" },
          { status: 400 }
        );
      }

      const { data: allBriefs } = await supabase
        .from("briefs")
        .select("id, status, assignee_id, details");

      for (const b of allBriefs || []) {
        const d = { ...(b.details || {}) };
        const isPrimary = b.assignee_id === memberId;
        const hasAst =
          Array.isArray(d.assistants) &&
          d.assistants.some((a: any) => a?.assignee_id === memberId);

        if (!isPrimary && !hasAst) continue;

        const isCompleted = b.status === "completed" || b.status === "complete";
        if (isCompleted) {
          if (isPrimary && memberDisplayName) {
            d.historical_owner_name = d.historical_owner_name || memberDisplayName;
            d.assignee_name = d.assignee_name || memberDisplayName;
          }
          if (hasAst) {
            d.assistants = d.assistants.map((a: any) =>
              a?.assignee_id === memberId
                ? {
                    ...a,
                    historical_name: a.historical_name || memberDisplayName || "อดีตสมาชิก",
                  }
                : a
            );
          }
        } else {
          if (isPrimary) {
            delete d.assignee_name;
          }
          if (hasAst) {
            d.assistants = d.assistants.filter((a: any) => a?.assignee_id !== memberId);
          }
        }

        await supabase
          .from("briefs")
          .update({
            ...(isPrimary ? { assignee_id: null } : {}),
            details: d,
          })
          .eq("id", b.id);
      }

      const { error: delErr } = await supabase.from("assignees").delete().eq("id", memberId);
      if (delErr) throw delErr;

      await appendServerAuditLog(
        supabase,
        admin,
        "SETTINGS_CHANGE",
        `ลบสมาชิกทีม "${memberDisplayName || memberId}" โดยคงสถิติงาน Completed เดิมครบถ้วน (Server Verified)`
      );

      return NextResponse.json({ success: true });
    }

    return NextResponse.json(
      { success: false, error: `ไม่รู้จักคำสั่ง Admin Action: ${action}` },
      { status: 400 }
    );
  } catch (err: any) {
    console.error("[AdminGuard] Error executing admin action:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "เกิดข้อผิดพลาดฝั่งเซิร์ฟเวอร์" },
      { status: 500 }
    );
  }
}
