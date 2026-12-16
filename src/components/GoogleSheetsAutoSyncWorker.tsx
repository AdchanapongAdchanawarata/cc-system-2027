"use client";

import { useEffect, useRef } from "react";
import { getFiscalYear, getMonthCode, getWeekCode, toBangkokDate } from "@/utils/googleSheetsSync";

/**
 * Background Auto-Sync Worker for Google Sheets (T18R1–T18R8 & T18TR1–T18TR3)
 * - Runs in dashboard layout
 * - Checks Bangkok time every 60s
 * - Triggers Friday 17:00 (Data_R non-overlapping W1..W4 + silent Data_KR co-upsert)
 * - Triggers Month-End 17:00 (Data_KR + Data_R final monthly reconciliation)
 */
export default function GoogleSheetsAutoSyncWorker() {
  const isSyncingRef = useRef(false);

  useEffect(() => {
    async function checkAndTriggerSync() {
      if (isSyncingRef.current) return;

      const now = new Date();
      const nowBkk = toBangkokDate(now);
      const dayOfWeek = nowBkk.getDay(); // 5 = Friday
      const hour = nowBkk.getHours(); // 17 = 17:00 Bangkok
      const weekCode = getWeekCode(now);
      const monthCode = getMonthCode(now);
      const fy = getFiscalYear(now);

      const tomorrowBkk = new Date(nowBkk);
      tomorrowBkk.setDate(tomorrowBkk.getDate() + 1);
      const isLastDayOfMonth = tomorrowBkk.getMonth() !== nowBkk.getMonth();

      // 1. Weekly Friday >= 17:00 for Data_R (also silently co-upserts Data_KR on server)
      if (dayOfWeek === 5 && hour >= 17) {
        const syncKeyR = `cc_auto_sync_r_v2_${fy}_${monthCode}_${weekCode}`;
        const inflightKeyR = `${syncKeyR}_inflight`;
        const alreadySyncedR = localStorage.getItem(syncKeyR);

        if (!alreadySyncedR && !sessionStorage.getItem(inflightKeyR)) {
          sessionStorage.setItem(inflightKeyR, "true");
          isSyncingRef.current = true;
          try {
            const res = await fetch("/api/sheets-sync", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ type: "R", force: false, updatedBy: "auto_sync_worker" }),
            });
            const data = await res.json();
            if (data.status === "success" || data.status === "skipped") {
              localStorage.setItem(syncKeyR, JSON.stringify({ syncedAt: new Date().toISOString(), result: data }));
            }
          } catch (e) {
            console.error(`[AUTO-SYNC] R-sync failed:`, e);
          } finally {
            sessionStorage.removeItem(inflightKeyR);
            isSyncingRef.current = false;
          }
        }
      }

      // 2. Monthly Last Day >= 17:00 for Data_KR (Data_TR) + Customer Feedback (18-CC)
      if (isLastDayOfMonth && hour >= 17) {
        const syncKeyKR = `cc_auto_sync_kr_v2_${fy}_${monthCode}`;
        const inflightKeyKR = `${syncKeyKR}_inflight`;
        const alreadySyncedKR = localStorage.getItem(syncKeyKR);

        if (!alreadySyncedKR && !sessionStorage.getItem(inflightKeyKR)) {
          sessionStorage.setItem(inflightKeyKR, "true");
          isSyncingRef.current = true;
          try {
            const res = await fetch("/api/sheets-sync", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ type: "KR", force: false, updatedBy: "auto_sync_worker" }),
            });
            const data = await res.json();
            if (data.status === "success" || data.status === "skipped") {
              localStorage.setItem(syncKeyKR, JSON.stringify({ syncedAt: new Date().toISOString(), result: data }));
            }
          } catch (e) {
            console.error(`[AUTO-SYNC] KR-sync failed:`, e);
          } finally {
            sessionStorage.removeItem(inflightKeyKR);
            isSyncingRef.current = false;
          }
        }

        // 2.1 Monthly Customer Feedback Sync -> Tab "18-CC" ONLY
        const syncKeyFeedback = `cc_auto_sync_feedback_18cc_v1_${fy}_${monthCode}`;
        const inflightKeyFeedback = `${syncKeyFeedback}_inflight`;
        const alreadySyncedFeedback = localStorage.getItem(syncKeyFeedback);

        if (!alreadySyncedFeedback && !sessionStorage.getItem(inflightKeyFeedback) && !isSyncingRef.current) {
          sessionStorage.setItem(inflightKeyFeedback, "true");
          isSyncingRef.current = true;
          try {
            const res = await fetch("/api/sheets-sync", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ type: "FEEDBACK_18CC", force: false, updatedBy: "auto_sync_worker" }),
            });
            const data = await res.json();
            if (data.status === "success" || data.status === "skipped") {
              localStorage.setItem(syncKeyFeedback, JSON.stringify({ syncedAt: new Date().toISOString(), result: data }));
            }
          } catch (e) {
            console.error(`[AUTO-SYNC] Feedback 18-CC sync failed:`, e);
          } finally {
            sessionStorage.removeItem(inflightKeyFeedback);
            isSyncingRef.current = false;
          }
        }
      }

      // 3. Tier-3 LINE Cron Passive Watchdog Heartbeat
      // Pings /api/cron 5 minutes after scheduled windows (09:05–12:59 Mon–Fri & 16:35–22:59 Fri/Mon catchup)
      // Throttled once per window via localStorage so Vercel Cron Tier-1 always runs first and no duplicate requests occur
      const yyyy = nowBkk.getFullYear();
      const mm = String(nowBkk.getMonth() + 1).padStart(2, "0");
      const dd = String(nowBkk.getDate()).padStart(2, "0");
      const bkkDateStr = `${yyyy}-${mm}-${dd}`;
      const minute = nowBkk.getMinutes();

      let lineWindowTag = "";
      if (dayOfWeek >= 1 && dayOfWeek <= 5 && ((hour === 9 && minute >= 5) || (hour >= 10 && hour < 13))) {
        lineWindowTag = "morning_0900";
      } else if (dayOfWeek === 5 && ((hour === 16 && minute >= 35) || (hour >= 17 && hour < 23))) {
        lineWindowTag = "friday_1630";
      }

      if (lineWindowTag) {
        const watchdogKey = `cc_line_watchdog_v2_${bkkDateStr}_${lineWindowTag}`;
        const inflightWatchdog = `${watchdogKey}_inflight`;
        if (!localStorage.getItem(watchdogKey) && !sessionStorage.getItem(inflightWatchdog)) {
          sessionStorage.setItem(inflightWatchdog, "true");
          try {
            const res = await fetch("/api/cron?source=client_watchdog", { cache: "no-store" });
            if (res.ok) {
              localStorage.setItem(watchdogKey, new Date().toISOString());
            }
          } catch {
            // Silent passive fallback
          } finally {
            sessionStorage.removeItem(inflightWatchdog);
          }
        }
      }
    }

    checkAndTriggerSync();
    const interval = setInterval(checkAndTriggerSync, 60000);
    return () => clearInterval(interval);
  }, []);

  return null;
}
