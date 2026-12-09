/**
 * Client Helper for Server-Guarded Admin Mutations (`/api/admin-action`)
 * Automatically attaches the logged-in actor identity for server-side verification
 * against the live `public.assignees` table.
 */

export interface AdminActorIdentity {
  id: string;
  name: string;
  email: string;
  role: string;
}

export function getAdminActorIdentity(): AdminActorIdentity {
  if (typeof window === "undefined") {
    return { id: "", name: "System", email: "", role: "assignee" };
  }
  return {
    id: localStorage.getItem("cc_user_id") || "",
    name: localStorage.getItem("cc_user_name") || "",
    email: (localStorage.getItem("cc_user_email") || "").toLowerCase().trim(),
    role: localStorage.getItem("cc_user_role") || "assignee",
  };
}

export async function callServerAdminAction<T = any>(
  action:
    | "vacuum_purged_briefs"
    | "batch_update_briefs"
    | "save_okr_allocations"
    | "delete_team_member",
  payload: Record<string, any> = {}
): Promise<{ success: boolean; error?: string } & T> {
  const actor = getAdminActorIdentity();
  const res = await fetch("/api/admin-action", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action,
      actor,
      ...payload,
    }),
  });

  const data = await res.json().catch(() => ({
    success: false,
    error: `HTTP ${res.status}`,
  }));

  if (!res.ok || !data.success) {
    return {
      ...data,
      success: false,
      error: data.error || `คำสั่งล้มเหลว (HTTP ${res.status})`,
    };
  }

  return data;
}
