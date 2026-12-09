import { createClient } from "./supabase/client";
import { callServerAdminAction } from "./adminApiClient";

export interface StorageQuotaStats {
  dbRowCount: number;
  activeBriefsCount?: number;
  purgedRowsCount?: number;
  uncompactedPurgedCount?: number;
  dbEstimatedMb: number;
  dbLimitMb: number;
  dbPercentage: number;
  
  storageFileCount: number;
  storageEstimatedMb: number;
  storageLimitMb: number;
  storagePercentage: number;

  localStorageKb: number;
  localStorageLimitKb: number;
  localStoragePercentage: number;

  completedBriefsCount: number;
  purgeableFilesCount: number;
  purgeableEstimatedMb: number;

  healthStatus: "healthy" | "warning" | "critical";
  lastChecked: string;
}

// Limits for Supabase Free Tier
export const SUPABASE_FREE_DB_LIMIT_MB = 500;
export const SUPABASE_FREE_STORAGE_LIMIT_MB = 1024; // 1 GB
export const BROWSER_LOCALSTORAGE_LIMIT_KB = 5120; // 5 MB

export async function getStorageQuotaStats(): Promise<StorageQuotaStats> {
  const supabase = createClient();
  let dbRowCount = 0;
  let activeBriefsCount = 0;
  let purgedRowsCount = 0;
  let uncompactedPurgedCount = 0;
  let completedBriefsCount = 0;
  let purgeableFilesCount = 0;
  let purgeableEstimatedMb = 0;
  let totalAttachmentFiles = 0;
  let totalAttachmentBytes = 0;

  try {
    const { data: briefs, count } = await supabase
      .from("briefs")
      .select("id, status, details, created_at", { count: "exact" });

    dbRowCount = count || (briefs ? briefs.length : 0);

    if (briefs && briefs.length > 0) {
      briefs.forEach((b: any) => {
        if (b.status === "purged" || b.details?.is_permanently_deleted) {
          purgedRowsCount++;
          if (!b.details?.is_compacted) uncompactedPurgedCount++;
          return;
        }
        activeBriefsCount++;
        const isFinished = b.status === "completed" || b.status === "cancelled";
        if (isFinished) completedBriefsCount++;

        const files = b.details?.files || b.details?.attachments || [];
        if (Array.isArray(files) && files.length > 0) {
          totalAttachmentFiles += files.length;
          files.forEach((f: any) => {
            const sizeInBytes = typeof f.size === "number" ? f.size : (typeof f.size === "string" && f.size.includes("MB") ? parseFloat(f.size) * 1024 * 1024 : 1024 * 1024);
            totalAttachmentBytes += sizeInBytes;

            if (isFinished && f.status !== "archived_to_save_space") {
              purgeableFilesCount++;
              purgeableEstimatedMb += sizeInBytes / (1024 * 1024);
            }
          });
        }
      });
    }
  } catch (err) {
    console.warn("Error calculating Supabase briefs quota:", err);
  }

  try {
    const { data: bucketFiles } = await supabase.storage
      .from("brief_attachments")
      .list("", { limit: 100 });

    if (bucketFiles && bucketFiles.length > 0) {
      totalAttachmentFiles = Math.max(totalAttachmentFiles, bucketFiles.length);
      const bucketBytes = bucketFiles.reduce((acc, f) => acc + (f.metadata?.size || 1024 * 512), 0);
      totalAttachmentBytes = Math.max(totalAttachmentBytes, bucketBytes);
    }
  } catch (storageErr) {
    console.warn("Storage bucket listing fallback:", storageErr);
  }

  const estimatedDbMb = Math.round(((20 + (dbRowCount * 0.025)) * 10)) / 10;
  const storageMb = Math.round((totalAttachmentBytes / (1024 * 1024)) * 10) / 10;

  let localTotalBytes = 0;
  if (typeof window !== "undefined") {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key) {
          const val = localStorage.getItem(key) || "";
          localTotalBytes += key.length * 2 + val.length * 2;
        }
      }
    } catch {
      localTotalBytes = 500 * 1024;
    }
  }
  const localStorageKb = Math.round(localTotalBytes / 1024);

  const dbPercentage = Math.min(100, Math.round((estimatedDbMb / SUPABASE_FREE_DB_LIMIT_MB) * 100));
  const storagePercentage = Math.min(100, Math.round((storageMb / SUPABASE_FREE_STORAGE_LIMIT_MB) * 100));
  const localStoragePercentage = Math.min(100, Math.round((localStorageKb / BROWSER_LOCALSTORAGE_LIMIT_KB) * 100));

  const maxUsage = Math.max(dbPercentage, storagePercentage);
  let healthStatus: "healthy" | "warning" | "critical" = "healthy";
  if (maxUsage >= 80) {
    healthStatus = "critical";
  } else if (maxUsage >= 60) {
    healthStatus = "warning";
  }

  return {
    dbRowCount,
    activeBriefsCount,
    purgedRowsCount,
    uncompactedPurgedCount,
    dbEstimatedMb: estimatedDbMb,
    dbLimitMb: SUPABASE_FREE_DB_LIMIT_MB,
    dbPercentage,

    storageFileCount: totalAttachmentFiles,
    storageEstimatedMb: storageMb,
    storageLimitMb: SUPABASE_FREE_STORAGE_LIMIT_MB,
    storagePercentage,

    localStorageKb,
    localStorageLimitKb: BROWSER_LOCALSTORAGE_LIMIT_KB,
    localStoragePercentage,

    completedBriefsCount,
    purgeableFilesCount,
    purgeableEstimatedMb: Math.round(purgeableEstimatedMb * 10) / 10,

    healthStatus,
    lastChecked: new Date().toISOString()
  };
}

export async function purgeCompletedTaskAttachments(): Promise<{
  success: boolean;
  purgedBriefsCount: number;
  purgedFilesCount: number;
  freedMb: number;
  error?: string;
}> {
  const supabase = createClient();
  let purgedBriefsCount = 0;
  let purgedFilesCount = 0;
  let freedBytes = 0;

  try {
    const { data: briefs, error } = await supabase
      .from("briefs")
      .select("id, status, details")
      .in("status", ["completed", "cancelled"]);

    if (error) throw error;
    if (!briefs || briefs.length === 0) {
      return { success: true, purgedBriefsCount: 0, purgedFilesCount: 0, freedMb: 0 };
    }

    for (const b of briefs) {
      const files = b.details?.files || b.details?.attachments || [];
      if (!Array.isArray(files) || files.length === 0) continue;

      let hasChanged = false;
      const filePathsToRemove: string[] = [];

      const archivedFiles = files.map((f: any) => {
        if (f.status === "archived_to_save_space") return f;

        hasChanged = true;
        purgedFilesCount++;
        const sizeInBytes = typeof f.size === "number" ? f.size : (typeof f.size === "string" && f.size.includes("MB") ? parseFloat(f.size) * 1024 * 1024 : 1024 * 1024);
        freedBytes += sizeInBytes;

        if (f.path) filePathsToRemove.push(f.path);
        if (f.name && !f.path) filePathsToRemove.push(f.name);

        return {
          name: f.name || "attachment",
          originalSize: f.size || "1MB",
          status: "archived_to_save_space",
          archivedNote: "[ไฟล์ถูกเคลียร์พื้นที่หลังงานเสร็จสิ้นตามนโยบาย Free Tier]",
          archivedAt: new Date().toISOString()
        };
      });

      if (hasChanged) {
        if (filePathsToRemove.length > 0) {
          try {
            await supabase.storage.from("brief_attachments").remove(filePathsToRemove);
          } catch (storageErr) {
            console.warn("Storage remove non-fatal error:", storageErr);
          }
        }

        const updatedDetails = {
          ...b.details,
          files: archivedFiles,
          attachments: archivedFiles,
          storageCleanedAt: new Date().toISOString()
        };

        await supabase
          .from("briefs")
          .update({ details: updatedDetails })
          .eq("id", b.id);

        purgedBriefsCount++;
      }
    }

    return {
      success: true,
      purgedBriefsCount,
      purgedFilesCount,
      freedMb: Math.round((freedBytes / (1024 * 1024)) * 10) / 10
    };
  } catch (err: any) {
    console.error("Failed to purge completed task attachments:", err);
    return {
      success: false,
      purgedBriefsCount,
      purgedFilesCount,
      freedMb: 0,
      error: err.message || "เกิดข้อผิดพลาดในการล้างไฟล์"
    };
  }
}

/**
 * Permanently clean/delete tasks that have status 'purged' or 'is_permanently_deleted'
 * and were purged more than 90 days ago to protect Supabase Free Tier storage.
 */
export async function purgeOldPurgedTasksArchival(daysThreshold: number = 30): Promise<{
  success: boolean;
  purgedCount: number;
  physicallyDeletedCount?: number;
  compactedCount?: number;
  freedKb?: number;
  error?: string;
}> {
  if (typeof window !== "undefined") {
    const res = await callServerAdminAction<{
      purgedCount: number;
      physicallyDeletedCount?: number;
      compactedCount?: number;
      freedKb?: number;
    }>("vacuum_purged_briefs", { daysThreshold });
    return {
      success: res.success,
      purgedCount: res.purgedCount || 0,
      physicallyDeletedCount: res.physicallyDeletedCount || 0,
      compactedCount: res.compactedCount || 0,
      freedKb: res.freedKb || 0,
      error: res.error,
    };
  }

  const supabase = createClient();
  try {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - daysThreshold);
    const cutoffIso = cutoffDate.toISOString();

    const { data: candidates, error } = await supabase
      .from("briefs")
      .select("id, status, details, created_at")
      .or("status.eq.purged,details->>is_permanently_deleted.eq.true");

    if (error) throw error;
    if (!candidates || candidates.length === 0) {
      return { success: true, purgedCount: 0 };
    }

    const toDeleteIds: string[] = [];
    for (const c of candidates) {
      const purgedAt = c.details?.purged_at || c.details?.deleted_at || c.created_at;
      if (purgedAt && new Date(purgedAt) < new Date(cutoffIso)) {
        toDeleteIds.push(c.id);
      }
    }

    if (toDeleteIds.length === 0) {
      return { success: true, purgedCount: 0 };
    }

    for (let i = 0; i < toDeleteIds.length; i += 50) {
      const chunk = toDeleteIds.slice(i, i + 50);
      await supabase.from("briefs").delete().in("id", chunk);
    }

    return { success: true, purgedCount: toDeleteIds.length };
  } catch (err: any) {
    console.error("Failed to archive old purged tasks:", err);
    return { success: false, purgedCount: 0, error: err.message };
  }
}

/**
 * Essential authentication, identity, and preference keys that MUST NEVER be removed
 * so that user login session, name, role, email, and theme mode remain 100% intact.
 */
export const ESSENTIAL_USER_SESSION_KEYS = [
  "cc_user_id",
  "cc_user_role",
  "cc_actual_role",
  "cc_user_email",
  "cc_user_name",
  "cc_user_fullname",
  "cc_user_unit",
  "cc_theme_mode",
];

export function isEssentialKey(key: string): boolean {
  if (ESSENTIAL_USER_SESSION_KEYS.includes(key)) return true;
  if (key.startsWith("sb-") && key.includes("-auth-token")) return true;
  return false;
}

export function purgeLocalCache(mode: "all_cache" | "temp_only" = "all_cache"): {
  freedKb: number;
  remainingKb: number;
  removedKeysCount: number;
} {
  if (typeof window === "undefined") return { freedKb: 0, remainingKb: 0, removedKeysCount: 0 };

  let beforeBytes = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k) beforeBytes += (k.length * 2) + ((localStorage.getItem(k) || "").length * 2);
  }

  const keysToRemove: string[] = [];

  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k) continue;

    // NEVER remove essential authentication / session keys
    if (isEssentialKey(k)) continue;

    if (mode === "all_cache") {
      // In all_cache mode, delete all non-essential local cache
      // (offline replica lists, 3d avatar configs, quotes, weather, alert logs, seen flags)
      // All core business data will re-fetch seamlessly from Supabase on demand.
      keysToRemove.push(k);
    } else {
      // In temp_only mode, delete temporary prefixes
      const tempPrefixes = [
        "temp_", "mock_", "debug_", "draft_preview_", "cache_",
        "cc_daily_briefing_seen_", "cc_mission_ack_", "cc_cron_slot_",
        "cc_recent_assignment_alerts"
      ];
      if (tempPrefixes.some(p => k.startsWith(p))) {
        keysToRemove.push(k);
      }
    }
  }

  keysToRemove.forEach(k => {
    try {
      localStorage.removeItem(k);
    } catch {}
  });

  let afterBytes = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k) afterBytes += (k.length * 2) + ((localStorage.getItem(k) || "").length * 2);
  }

  const freedKb = Math.max(0, Math.round((beforeBytes - afterBytes) / 1024));
  const remainingKb = Math.round(afterBytes / 1024);

  return { freedKb, remainingKb, removedKeysCount: keysToRemove.length };
}

export async function exportDatabaseBackup(): Promise<boolean> {
  const supabase = createClient();
  try {
    const [briefsRes, assigneesRes, settingsRes] = await Promise.all([
      supabase.from("briefs").select("*"),
      supabase.from("assignees").select("*"),
      supabase.from("system_settings").select("*")
    ]);

    const backupData = {
      exportedAt: new Date().toISOString(),
      app: "CC System 2027",
      version: "2.0-free-tier-safe",
      data: {
        briefs: briefsRes.data || [],
        assignees: assigneesRes.data || [],
        systemSettings: settingsRes.data || []
      }
    };

    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `CC_System_Backup_${new Date().toISOString().split("T")[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    return true;
  } catch (err) {
    console.error("Failed to export backup:", err);
    return false;
  }
}
