import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { createClient } from "@supabase/supabase-js";
import {
  calculateAllRRows,
  calculateAllKRRows,
  computeMonthlySheetMatrix,
  TEAM_ID,
  TEAM_MEMBERS,
  R_DEFINITIONS,
  KR_DEFINITIONS,
  GOOGLE_SHEET_ID,
  DATA_R_GID,
  getMonthCode,
  getWeekCode,
  getFiscalYear,
  SheetDataRRow,
  SheetDataKRRow,
} from "@/utils/googleSheetsSync";
import {
  computeCustomerFeedback18CCData,
  resolveThaiFiscalQuarter,
  DEFAULT_CLOSED_QUARTER_CUTOFFS,
  CUSTOMER_FEEDBACK_SHEET_URL,
  CUSTOMER_FEEDBACK_TAB_NAME,
  CustomerFeedback18CCPayload,
} from "@/utils/customerFeedbackSheetSync";

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

// ----------------------------------------------------------------------
// Centralized Sync Idempotency & Locking (Prevents Duplicate Push & Email)
// ----------------------------------------------------------------------
const inMemorySyncRecords = new Map<string, any>();
const activeSyncLocks = new Set<string>();

async function getSyncRecord(key: string): Promise<any> {
  if (inMemorySyncRecords.has(key)) {
    return inMemorySyncRecords.get(key);
  }
  const supabase = getSupabase();
  if (!supabase) return null;
  try {
    const { data } = await supabase
      .from("system_settings")
      .select("value, updated_at")
      .eq("key", key)
      .maybeSingle();
    if (!data) return null;
    try {
      const parsed = JSON.parse(data.value);
      inMemorySyncRecords.set(key, parsed);
      return parsed;
    } catch {
      const val = { syncedAt: data.updated_at };
      inMemorySyncRecords.set(key, val);
      return val;
    }
  } catch (err) {
    console.warn(`[SHEETS SYNC] Could not read sync record for ${key}:`, err);
    return null;
  }
}

async function saveSyncRecord(key: string, record: any): Promise<void> {
  inMemorySyncRecords.set(key, record);
  const supabase = getSupabase();
  if (!supabase) return;
  try {
    await supabase.from("system_settings").upsert({
      key,
      value: JSON.stringify(record),
      updated_at: new Date().toISOString(),
    });
  } catch (err) {
    console.warn(`[SHEETS SYNC] Could not write sync record for ${key}:`, err);
  }
}

// ----------------------------------------------------------------------
// Live Data_R Existing-Key Inspector (Zero-Reset Self-Healing)
// ----------------------------------------------------------------------
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

async function fetchExistingT18SheetRKeys(targetMonths?: Set<string>): Promise<{
  canonicalKeys: Set<string>;
  existingValueMap: Map<string, number>;
  legacyNonZeroRows: SheetDataRRow[];
}> {
  const canonicalKeys = new Set<string>();
  const existingValueMap = new Map<string, number>();
  const legacyNonZeroRows: SheetDataRRow[] = [];
  const validCanonicalRIds = new Set(R_DEFINITIONS.map((r) => r.rId));

  try {
    const csvUrl = `https://docs.google.com/spreadsheets/d/${GOOGLE_SHEET_ID}/export?format=csv&gid=${DATA_R_GID}`;
    const res = await fetch(csvUrl, { cache: "no-store", redirect: "follow" });
    if (!res.ok) return { canonicalKeys, existingValueMap, legacyNonZeroRows };
    const text = await res.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    for (const line of lines) {
      const cols = parseCsvLine(line);
      if (cols.length < 6) continue;
      const month = String(cols[0] || "").trim();
      const week = String(cols[1] || "").trim();
      const teamId = String(cols[2] || "").trim();
      const memberId = String(cols[3] || "").trim();
      const rId = String(cols[4] || "").trim();
      const rawVal = String(cols[5] ?? "").trim();
      const val = rawVal === "" ? NaN : Number(rawVal);
      const fy = Number(cols[8]) || 2570;

      if (teamId !== TEAM_ID) continue;
      if (targetMonths && !targetMonths.has(month)) continue;

      const compositeKey = `${month}_${week}_${TEAM_ID}_${memberId}_${rId}`;
      if (validCanonicalRIds.has(rId)) {
        if (!Number.isNaN(val)) {
          existingValueMap.set(compositeKey, val);
        }
        if (val && val !== 0) {
          canonicalKeys.add(compositeKey);
        }
      } else if (val && val !== 0) {
        legacyNonZeroRows.push({
          month,
          week,
          teamId: TEAM_ID,
          memberId,
          rId,
          value: 0,
          timestamp: String(cols[6] || "").trim(),
          updatedBy: "adchanapong@step.cmu.ac.th",
          fy,
        });
      }
    }
  } catch (err) {
    console.warn("[SHEETS SYNC] Could not inspect live Data_R CSV for zero-reset:", err);
  }

  return { canonicalKeys, existingValueMap, legacyNonZeroRows };
}

function filterMissingOrChangedRRows(rows: SheetDataRRow[], existingValueMap: Map<string, number>): SheetDataRRow[] {
  return rows.filter((r) => {
    const k = `${r.month}_${r.week}_${r.teamId}_${r.memberId}_${r.rId}`;
    if (!existingValueMap.has(k)) return true; // Missing row (including 0-value rows not yet in sheet) -> INSERT!
    return existingValueMap.get(k) !== Number(r.value); // Value changed -> UPDATE!
  });
}

// Nodemailer Transporter Helper
function getEmailTransporter() {
  const smtpHost = process.env.SMTP_HOST;
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  const smtpPort = Number(process.env.SMTP_PORT) || 587;

  if (smtpHost && smtpUser && smtpPass) {
    return {
      transporter: nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: { user: smtpUser, pass: smtpPass },
      }),
      fromEmail: smtpUser,
    };
  }
  return null;
}

// ----------------------------------------------------------------------
// Email Dispatch Helper for R & TR/KR Sync
// ----------------------------------------------------------------------
async function sendSyncEmails(
  type: "R" | "KR",
  data: {
    rRows?: SheetDataRRow[];
    krRows?: SheetDataKRRow[];
    asOfDate: Date;
    week?: string;
    month: string;
    fy: number;
  }
) {
  const emailSender = getEmailTransporter();
  const allRecipientEmails = TEAM_MEMBERS.map((m) => m.email).filter(Boolean);
  const sheetUrl = `https://docs.google.com/spreadsheets/d/${GOOGLE_SHEET_ID}/edit`;

  let subject = "";
  let htmlContent = "";
  let textContent = "";

  if (type === "R" && data.rRows) {
    subject = `[CC TEAM] รายงานการนำส่งค่า R (T18R1–T18R8) ประจำเดือน ${data.month} (${data.week} FY${data.fy}) สู่ระบบองค์กรเรียบร้อยแล้ว`;

    // Sum across all weekly buckets (W1..W4) for each member
    const memberSummaryRows = TEAM_MEMBERS.map((member) => {
      const memberRows = data.rRows!.filter((r) => r.memberId === member.memberId);
      const rMap: Record<string, number> = {};
      memberRows.forEach((r) => {
        rMap[r.rId] = (rMap[r.rId] || 0) + (Number(r.value) || 0);
      });
      return { member, rMap };
    });

    htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #18181B; line-height: 1.5; background: #F4F4F5; padding: 20px; }
        .container { max-width: 780px; margin: 0 auto; background: #FFFFFF; border-radius: 16px; border: 1px solid #E4E4E7; padding: 32px; box-shadow: 0 4px 12px rgba(0,0,0,0.04); }
        .header { border-bottom: 2px solid #F4F4F5; padding-bottom: 20px; margin-bottom: 24px; }
        .badge { display: inline-block; background: #FEF3C7; color: #92400E; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 9999px; text-transform: uppercase; margin-bottom: 8px; }
        h1 { margin: 0; font-size: 22px; font-weight: 800; color: #09090B; letter-spacing: -0.5px; }
        .meta { color: #71717A; font-size: 13px; margin-top: 6px; }
        table { width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 12px; }
        th { background: #18181B; color: #FFFFFF; text-align: left; padding: 10px 8px; font-weight: 600; border-radius: 4px; }
        td { padding: 9px 8px; border-bottom: 1px solid #F4F4F5; }
        tr:nth-child(even) { background: #FAFAFA; }
        .num { text-align: right; font-family: monospace; font-weight: 600; }
        .btn { display: inline-block; background: #18181B; color: #FFFFFF !important; text-decoration: none; padding: 10px 22px; border-radius: 9999px; font-weight: 600; font-size: 13px; margin-top: 20px; }
        .footer { margin-top: 32px; padding-top: 20px; border-top: 1px solid #E4E4E7; font-size: 11px; color: #A1A1AA; text-align: center; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <span class="badge">ระบบนำส่งข้อมูลอัตโนมัติ • Team T18</span>
          <h1>รายงานการนำส่งค่า R (T18R1–T18R8) สู่ระบบองค์กร (STeP)</h1>
          <p class="meta">
            รอบเดือน: <strong>${data.month} (${data.week} • ปีงบประมาณ ${data.fy})</strong><br>
            วันเวลานำส่ง: <strong>${data.asOfDate.toLocaleDateString("th-TH", { dateStyle: "full" })}</strong><br>
            จำนวนข้อมูลประจำเดือนนี้: <strong>${data.rRows.length} รายการรายสัปดาห์ (96 รายการ/สัปดาห์ รวมค่า 0 เพื่อให้ติดตามความคืบหน้าต่อเนื่อง • ผลรวมตรงกับ TR 100%)</strong>
          </p>
        </div>

        <p style="font-size: 13px; color: #3F3F46;">
          เรียน สมาชิกทีมสร้างสรรค์และการสื่อสาร (CC TEAM) ทุกท่าน,<br><br>
          ระบบได้ประมวลผลผลงานเฉพาะเดือน <strong>${data.month}</strong> ของบุคลากรรายบุคคลทั้ง 8 ตัวแปร (<code>T18R1</code> – <code>T18R8</code>) และนำส่งเข้าสู่ตาราง <strong>Data_R</strong> ใน Google Sheet <code>ALL_KR2026_PROD</code> เรียบร้อยแล้ว โดยมีสรุปยอดรวมประจำเดือนของแต่ละท่านดังนี้:
        </p>

        <table>
          <thead>
            <tr>
              <th>รหัส</th>
              <th>ชื่อบุคลากร</th>
              <th style="text-align:right">T18R1</th>
              <th style="text-align:right">T18R2</th>
              <th style="text-align:right">T18R3</th>
              <th style="text-align:right">T18R4</th>
              <th style="text-align:right">T18R5</th>
              <th style="text-align:right">T18R6</th>
              <th style="text-align:right">T18R7</th>
              <th style="text-align:right">T18R8</th>
            </tr>
          </thead>
          <tbody>
            ${memberSummaryRows
              .map(
                ({ member, rMap }) => `
              <tr>
                <td><strong>${member.memberId}</strong></td>
                <td>${member.displayName}</td>
                <td class="num">฿${(rMap["T18R1"] || 0).toLocaleString()}</td>
                <td class="num">฿${(rMap["T18R2"] || 0).toLocaleString()}</td>
                <td class="num">฿${(rMap["T18R3"] || 0).toLocaleString()}</td>
                <td class="num">฿${(rMap["T18R4"] || 0).toLocaleString()}</td>
                <td class="num">฿${(rMap["T18R5"] || 0).toLocaleString()}</td>
                <td class="num">฿${(rMap["T18R6"] || 0).toLocaleString()}</td>
                <td class="num">฿${(rMap["T18R7"] || 0).toLocaleString()}</td>
                <td class="num">฿${(rMap["T18R8"] || 0).toLocaleString()}</td>
              </tr>
            `
              )
              .join("")}
          </tbody>
        </table>

        <div style="text-align: center; margin: 28px 0;">
          <a href="${sheetUrl}" class="btn" target="_blank">เปิดดูตาราง Google Sheet (Data_R)</a>
        </div>

        <div class="footer">
          อีเมลนี้ถูกส่งโดยระบบอัตโนมัติ CC Management System • ทีมสร้างสรรค์และการสื่อสาร อุทยานวิทยาศาสตร์และเทคโนโลยี มหาวิทยาลัยเชียงใหม่ (CMU STeP)
        </div>
      </div>
    </body>
    </html>
    `;

    textContent = `[CC TEAM] รายงานการนำส่งค่า R (T18R1–T18R8) ประจำเดือน ${data.month} (${data.week} FY${data.fy})\n\nระบบได้นำส่งค่า R ของ 12 บุคลากร (${data.rRows.length} รายการรายสัปดาห์แบบไม่ซ้ำซ้อน ผลรวมตรงกับ TR 100%) เข้าสู่ Google Sheet Data_R เรียบร้อยแล้ว\n\nดูข้อมูลได้ที่: ${sheetUrl}`;
  } else if (type === "KR" && data.krRows) {
    subject = `[CC TEAM] รายงานการนำส่งค่า TR (T18TR1–T18TR3) ประจำเดือน (${data.month} FY${data.fy}) สู่ระบบองค์กรเรียบร้อยแล้ว`;

    htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #18181B; line-height: 1.5; background: #F4F4F5; padding: 20px; }
        .container { max-width: 680px; margin: 0 auto; background: #FFFFFF; border-radius: 16px; border: 1px solid #E4E4E7; padding: 32px; box-shadow: 0 4px 12px rgba(0,0,0,0.04); }
        .header { border-bottom: 2px solid #F4F4F5; padding-bottom: 20px; margin-bottom: 24px; }
        .badge { display: inline-block; background: #DCFCE7; color: #166534; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 9999px; text-transform: uppercase; margin-bottom: 8px; }
        h1 { margin: 0; font-size: 22px; font-weight: 800; color: #09090B; letter-spacing: -0.5px; }
        .meta { color: #71717A; font-size: 13px; margin-top: 6px; }
        .card { background: #FAFAFA; border: 1px solid #E4E4E7; border-radius: 12px; padding: 18px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; }
        .card-title { font-weight: 700; font-size: 14px; color: #18181B; }
        .card-desc { font-size: 12px; color: #71717A; margin-top: 2px; }
        .card-val { font-size: 20px; font-weight: 900; font-family: monospace; color: #047857; }
        .btn { display: inline-block; background: #18181B; color: #FFFFFF !important; text-decoration: none; padding: 10px 22px; border-radius: 9999px; font-weight: 600; font-size: 13px; margin-top: 20px; }
        .footer { margin-top: 32px; padding-top: 20px; border-top: 1px solid #E4E4E7; font-size: 11px; color: #A1A1AA; text-align: center; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <span class="badge">ระบบนำส่งข้อมูลอัตโนมัติ • Team T18</span>
          <h1>รายงานการนำส่งค่า TR (T18TR1–T18TR3) ประจำเดือนสู่ระบบองค์กร (STeP)</h1>
          <p class="meta">
            รอบเดือน: <strong>ประจำเดือน ${data.month} (ปีงบประมาณ ${data.fy})</strong><br>
            วันเวลานำส่ง: <strong>${data.asOfDate.toLocaleDateString("th-TH", { dateStyle: "full" })}</strong><br>
            สถานะ: <strong>นำส่งในฐานะทีม CC TEAM ครบทั้ง 3 ตัวแปรหลัก (T18TR1–T18TR3)</strong>
          </p>
        </div>

        <div style="margin: 24px 0;">
          ${data.krRows
            .map((r) => {
              const def = KR_DEFINITIONS.find((k) => k.krId === r.krId);
              const isMoney = def?.unit === "บาท";
              const valDisplay = isMoney ? `฿${r.value.toLocaleString()}` : `${r.value.toLocaleString()} ${def?.unit || ""}`;
              return `
              <div class="card">
                <div>
                  <div class="card-title">${r.krId}: ${def?.name || ""}</div>
                  <div class="card-desc">เป้าหมายประจำปี: ${def?.target.toLocaleString()} ${def?.unit} • ${r.reference}</div>
                </div>
                <div class="card-val">${valDisplay}</div>
              </div>
            `;
            })
            .join("")}
        </div>

        <div style="text-align: center; margin: 28px 0;">
          <a href="${sheetUrl}" class="btn" target="_blank">เปิดดูตาราง Google Sheet (Data_KR)</a>
        </div>

        <div class="footer">
          อีเมลนี้ถูกส่งโดยระบบอัตโนมัติ CC Management System • ทีมสร้างสรรค์และการสื่อสาร อุทยานวิทยาศาสตร์และเทคโนโลยี มหาวิทยาลัยเชียงใหม่ (CMU STeP)
        </div>
      </div>
    </body>
    </html>
    `;

    textContent = `[CC TEAM] รายงานการนำส่งค่า TR (T18TR1–T18TR3) ประจำเดือน (${data.month} FY${data.fy})\n\nระบบได้นำส่งค่า TR ทั้ง 3 ค่าของทีมเข้าสู่ Google Sheet Data_KR เรียบร้อยแล้ว\n\nดูข้อมูลได้ที่: ${sheetUrl}`;
  }

  const emailResult: { sent: boolean; recipients: string[]; messageId?: string; error?: string } = {
    sent: false,
    recipients: allRecipientEmails,
  };

  if (emailSender && allRecipientEmails.length > 0) {
    try {
      const info = await emailSender.transporter.sendMail({
        from: `"CC Quality & Reporting System" <${emailSender.fromEmail}>`,
        to: allRecipientEmails.join(", "),
        subject,
        text: textContent,
        html: htmlContent,
      });
      emailResult.sent = true;
      emailResult.messageId = info.messageId;
    } catch (err: any) {
      console.error(`[GOOGLE SHEETS SYNC EMAIL ERROR]`, err);
      emailResult.error = err.message;
    }
  }

  return emailResult;
}

// ----------------------------------------------------------------------
// Push to Google Apps Script Webhook
// ----------------------------------------------------------------------
const DEFAULT_WEBHOOK_URL =
  "https://script.google.com/macros/s/AKfycbwgKuPmRorTPJH25vw8pmTCyJudJW3O7kq_5kp3Sa9tjYqHtK2pBDa-K4Fnj8OQZWrt5Q/exec";

const FEEDBACK_18CC_CONFIG_DESC = "CONFIG_CUSTOMER_FEEDBACK_18CC_WEBHOOK_JSON";

interface Feedback18CCCloudConfig {
  webhookUrl: string;
  closedQuarterCutoffs?: Record<string, string>;
  lastSyncedAt?: string;
  lastSyncedMonth?: string;
  lastSyncedFY?: number;
  lastScoresUpdated?: number;
  lastCommentsUpserted?: number;
}

async function getFeedback18CCCloudConfig(): Promise<Feedback18CCCloudConfig> {
  const envUrl = process.env.CUSTOMER_FEEDBACK_18CC_WEBHOOK_URL || "";
  const supabase = getSupabase();
  if (!supabase) return { webhookUrl: envUrl };
  try {
    const { data } = await supabase
      .from("okr_settings")
      .select("target_value")
      .eq("description", FEEDBACK_18CC_CONFIG_DESC)
      .maybeSingle();
    if (data?.target_value) {
      const parsed = JSON.parse(data.target_value);
      return {
        ...parsed,
        webhookUrl: parsed.webhookUrl || envUrl,
      };
    }
  } catch (err) {
    console.warn("[SHEETS SYNC] Failed to read 18-CC webhook config:", err);
  }
  return { webhookUrl: envUrl };
}

async function saveFeedback18CCCloudConfig(nextCfg: Feedback18CCCloudConfig): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  try {
    const payloadStr = JSON.stringify(nextCfg);
    const { data: existing } = await supabase
      .from("okr_settings")
      .select("id")
      .eq("description", FEEDBACK_18CC_CONFIG_DESC)
      .maybeSingle();
    if (existing?.id) {
      await supabase.from("okr_settings").update({ target_value: payloadStr }).eq("id", existing.id);
    } else {
      await supabase.from("okr_settings").insert({
        type: "KR",
        description: FEEDBACK_18CC_CONFIG_DESC,
        target_value: payloadStr,
        is_active: true,
      });
    }
  } catch (err) {
    console.warn("[SHEETS SYNC] Failed to save 18-CC webhook config:", err);
  }
}

async function pushToCustomerFeedback18CCWebhook(
  feedbackData: CustomerFeedback18CCPayload,
  webhookUrlOverride?: string
) {
  const cfg = await getFeedback18CCCloudConfig();
  const targetUrl = (webhookUrlOverride || cfg.webhookUrl || "").trim();
  if (!targetUrl) {
    return {
      pushed: false,
      needsWebhookSetup: true,
      message:
        "ยังไม่ได้ตั้งค่า Apps Script Webhook URL สำหรับไฟล์ Customer Feedback (18-CC) กรุณานำโค้ดสคริปต์ไปวางในชีตแล้วนำ URL มาบันทึกในช่องตั้งค่าด้านล่าง",
    };
  }

  try {
    const res = await fetch(targetUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "Customer_Feedback_18CC",
        tabName: CUSTOMER_FEEDBACK_TAB_NAME,
        data: feedbackData,
      }),
      redirect: "follow",
    });
    const text = await res.text();
    let json: any = {};
    try {
      json = JSON.parse(text);
    } catch {
      json = { text };
    }
    const isOk = res.ok && json?.status !== "error";
    if (isOk) {
      await saveFeedback18CCCloudConfig({
        ...cfg,
        webhookUrl: targetUrl,
        lastSyncedAt: new Date().toISOString(),
        lastSyncedMonth: feedbackData.asOfMonthCode,
        lastSyncedFY: feedbackData.fiscalYearBE,
        lastScoresUpdated: json?.scoresUpdated,
        lastCommentsUpserted: json?.commentsUpserted,
      });
    }
    return {
      pushed: isOk,
      response: json,
      error: isOk ? undefined : json?.message || `HTTP ${res.status}`,
    };
  } catch (err: any) {
    console.error("[18-CC FEEDBACK WEBHOOK POST ERROR]", err);
    return { pushed: false, error: err.message };
  }
}

async function pushToGoogleSheetWebhook(payload: { type: "Data_R" | "Data_KR"; rows: any[] }) {
  const webhookUrl = process.env.GOOGLE_SHEETS_WEBHOOK_URL || DEFAULT_WEBHOOK_URL;
  if (!webhookUrl) {
    return { pushed: false, message: "No GOOGLE_SHEETS_WEBHOOK_URL configured" };
  }

  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      redirect: "follow",
    });
    const text = await res.text();
    let json: any = {};
    try {
      json = JSON.parse(text);
    } catch {
      json = { text };
    }
    return { pushed: true, response: json };
  } catch (err: any) {
    console.error(`[GOOGLE SHEETS WEBHOOK POST ERROR]`, err);
    return { pushed: false, error: err.message };
  }
}

// ----------------------------------------------------------------------
// Main Handler: GET (Preview & Health) / POST (Execute Sync & Backfill)
// ----------------------------------------------------------------------
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const isAutoSync = searchParams.get("action") === "auto_sync";
  const isCheckStatus = searchParams.get("action") === "check_status";
  const monthParam = searchParams.get("month");

  let now = new Date();
  if (monthParam) {
    const monthNames = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
    const mIdx = monthNames.indexOf(monthParam.toUpperCase());
    if (mIdx >= 0) {
      const yr = Number(searchParams.get("year")) || now.getFullYear();
      now = new Date(yr, mIdx, 15, 12, 0, 0);
    }
  }

  const week = getWeekCode(now);
  const month = getMonthCode(now);
  const fy = getFiscalYear(now);

  const syncKeyR = `sheets_sync_r_v2_${fy}_${month}_${week}`;
  const syncKeyKR = `sheets_sync_kr_v2_${fy}_${month}`;

  if (isCheckStatus) {
    const [recordR, recordKR] = await Promise.all([getSyncRecord(syncKeyR), getSyncRecord(syncKeyKR)]);
    return NextResponse.json({
      status: "ok",
      currentPeriod: { fy, month, week },
      R: { key: syncKeyR, isSynced: !!recordR?.syncedAt, record: recordR },
      KR: { key: syncKeyKR, isSynced: !!recordKR?.syncedAt, record: recordKR },
    });
  }

  const supabase = getSupabase();
  let tasks: any[] = [];
  let assignees: any[] = [];

  if (supabase) {
    const [tasksRes, assigneesRes] = await Promise.all([
      supabase.from("briefs").select("*").neq("status", "purged").limit(3000),
      supabase.from("assignees").select("*").limit(100),
    ]);
    if (tasksRes.data) {
      tasks = tasksRes.data.filter((t) => t.status !== "purged" && !t.details?.is_permanently_deleted);
    }
    if (assigneesRes.data) assignees = assigneesRes.data;
  }

  const existingInfo = await fetchExistingT18SheetRKeys(new Set([month]));
  const rRows = [
    ...existingInfo.legacyNonZeroRows,
    ...calculateAllRRows(tasks, assignees, now, undefined, {
      mode: "weekly_all_with_zeros",
      existingSheetKeys: existingInfo.canonicalKeys,
    }),
  ];
  const deltaRRows = filterMissingOrChangedRRows(rRows, existingInfo.existingValueMap);
  const krRows = calculateAllKRRows(tasks, now, undefined, assignees);
  const matrix = computeMonthlySheetMatrix(tasks, assignees, now);

  if (isAutoSync) {
    const dayOfWeek = now.getDay(); // 5 = Friday
    const hour = now.getHours(); // 17 = 17:00
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const isLastDayOfMonth = tomorrow.getMonth() !== now.getMonth();
    const results: any = { executed: [] };

    if (dayOfWeek === 5 && hour >= 17) {
      const existingR = await getSyncRecord(syncKeyR);
      if (!existingR?.syncedAt) {
        activeSyncLocks.add(syncKeyR);
        try {
          const webhookRes =
            deltaRRows.length > 0
              ? await pushToGoogleSheetWebhook({ type: "Data_R", rows: deltaRRows })
              : { pushed: true, response: { status: "success", upserted: 0, appended: 0, unchangedSkipped: rRows.length } };
          // Weekly Friday sync ONLY updates Data_R (Data_TR is strictly recorded once per month on the last day of the month)
          const emailRes = await sendSyncEmails("R", { rRows, asOfDate: now, week, month, fy });
          await saveSyncRecord(syncKeyR, {
            syncedAt: now.toISOString(),
            rowsCount: rRows.length,
            deltaPushedCount: deltaRRows.length,
            trigger: "cron_auto_sync",
          });
          results.executed.push({
            type: "Data_R",
            rowsCount: rRows.length,
            deltaPushedCount: deltaRRows.length,
            webhookRes,
            emailRes,
          });
        } finally {
          activeSyncLocks.delete(syncKeyR);
        }
      } else {
        results.executed.push({ type: "Data_R", skipped: true, reason: "Already synced for this week", record: existingR });
      }
    }

    if (isLastDayOfMonth && hour >= 17) {
      const existingKR = await getSyncRecord(syncKeyKR);
      if (!existingKR?.syncedAt) {
        activeSyncLocks.add(syncKeyKR);
        try {
          if (deltaRRows.length > 0) {
            await pushToGoogleSheetWebhook({ type: "Data_R", rows: deltaRRows });
          }
          const webhookRes = await pushToGoogleSheetWebhook({ type: "Data_KR", rows: krRows });
          const emailRes = await sendSyncEmails("KR", { krRows, asOfDate: now, month, fy });
          await saveSyncRecord(syncKeyKR, {
            syncedAt: now.toISOString(),
            rowsCount: krRows.length,
            trigger: "cron_auto_sync",
          });
          results.executed.push({ type: "Data_KR", rowsCount: krRows.length, webhookRes, emailRes });
        } finally {
          activeSyncLocks.delete(syncKeyKR);
        }
      } else {
        results.executed.push({ type: "Data_KR", skipped: true, reason: "Already synced for this month", record: existingKR });
      }

      // Auto-sync Customer Feedback (Tab "18-CC" ONLY) every month-end alongside Data_TR
      const syncKeyFeedback = `sheets_sync_feedback_18cc_v1_${fy}_${month}`;
      const existingFb = await getSyncRecord(syncKeyFeedback);
      if (!existingFb?.syncedAt && !activeSyncLocks.has(syncKeyFeedback)) {
        const fbCfg = await getFeedback18CCCloudConfig();
        if (fbCfg.webhookUrl) {
          activeSyncLocks.add(syncKeyFeedback);
          try {
            const fbPayload = computeCustomerFeedback18CCData(tasks, now, {
              assignees,
              closedQuarterCutoffs: fbCfg.closedQuarterCutoffs,
            });
            const fbRes = await pushToCustomerFeedback18CCWebhook(fbPayload);
            if (fbRes.pushed) {
              await saveSyncRecord(syncKeyFeedback, {
                syncedAt: now.toISOString(),
                evaluatedCount: fbPayload.totalEvaluatedCount,
                commentsCount: fbPayload.commentRows.length,
                trigger: "cron_auto_sync",
              });
            }
            results.executed.push({
              type: "Customer_Feedback_18CC",
              evaluatedCount: fbPayload.totalEvaluatedCount,
              commentsCount: fbPayload.commentRows.length,
              webhookRes: fbRes,
            });
          } finally {
            activeSyncLocks.delete(syncKeyFeedback);
          }
        }
      }
    }

    return NextResponse.json({
      status: "auto_sync_evaluated",
      currentTime: now.toISOString(),
      dayOfWeek,
      hour,
      isLastDayOfMonth,
      results,
    });
  }

  const fbCfg = await getFeedback18CCCloudConfig();
  const feedback18CC = computeCustomerFeedback18CCData(tasks, now, {
    assignees,
    closedQuarterCutoffs: fbCfg.closedQuarterCutoffs,
  });

  return NextResponse.json({
    status: "ok",
    asOf: now.toISOString(),
    month,
    week,
    fy,
    completedTaskCount: matrix.completedTaskCount,
    trTotals: matrix.trTotals,
    rTotals: matrix.rTotals,
    webhookConfigured: Boolean(process.env.GOOGLE_SHEETS_WEBHOOK_URL || DEFAULT_WEBHOOK_URL),
    googleSheetUrl: `https://docs.google.com/spreadsheets/d/${GOOGLE_SHEET_ID}/edit`,
    rRowsCount: rRows.length,
    krRowsCount: krRows.length,
    rRows,
    krRows,
    members: TEAM_MEMBERS,
    rDefinitions: R_DEFINITIONS,
    krDefinitions: KR_DEFINITIONS,
    feedback18CC,
    feedback18CCSheetUrl: CUSTOMER_FEEDBACK_SHEET_URL,
    feedback18CCConfig: {
      webhookConfigured: Boolean(fbCfg.webhookUrl),
      webhookUrl: fbCfg.webhookUrl || "",
      lastSyncedAt: fbCfg.lastSyncedAt || null,
      lastSyncedMonth: fbCfg.lastSyncedMonth || null,
      lastSyncedFY: fbCfg.lastSyncedFY || null,
      lastScoresUpdated: fbCfg.lastScoresUpdated ?? null,
      lastCommentsUpserted: fbCfg.lastCommentsUpserted ?? null,
    },
  });
}

export async function PUT(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const rawUrl = String(body.feedbackWebhookUrl ?? "").trim();
    if (rawUrl && !/^https:\/\/script\.google\.com\/macros\/s\//i.test(rawUrl)) {
      return NextResponse.json(
        {
          status: "error",
          message: "รูปแบบ URL ไม่ถูกต้อง กรุณาใส่ Google Apps Script Web App URL (ขึ้นต้นด้วย https://script.google.com/macros/s/.../exec)",
        },
        { status: 400 }
      );
    }

    const prev = await getFeedback18CCCloudConfig();
    await saveFeedback18CCCloudConfig({
      ...prev,
      webhookUrl: rawUrl,
    });

    // ทดสอบ Health Check ไปยัง doGet() ของ Apps Script เพื่อยืนยันว่าพบแท็บ 18-CC จริง
    let healthCheck: any = null;
    if (rawUrl) {
      try {
        const res = await fetch(rawUrl, { method: "GET", redirect: "follow" });
        healthCheck = await res.json().catch(() => ({ httpStatus: res.status }));
      } catch (e: any) {
        healthCheck = { warning: e.message };
      }
    }

    return NextResponse.json({
      status: "success",
      message: rawUrl
        ? "บันทึก Webhook URL สำหรับแท็บ 18-CC ลงฐานข้อมูลเรียบร้อยแล้ว (พร้อมซิงค์อัตโนมัติทุกสิ้นเดือน)"
        : "ล้างค่า Webhook URL สำหรับแท็บ 18-CC เรียบร้อยแล้ว",
      webhookUrl: rawUrl,
      healthCheck,
    });
  } catch (err: any) {
    return NextResponse.json({ status: "error", message: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const targetType: "R" | "KR" | "both" | "FEEDBACK_18CC" = body.type || "both";
    const isForce = Boolean(body.force);
    const skipEmail = Boolean(body.skipEmail);

    const supabase = getSupabase();
    let tasks: any[] = [];
    let assignees: any[] = [];

    if (supabase) {
      const [tasksRes, assigneesRes] = await Promise.all([
        supabase.from("briefs").select("*").neq("status", "purged").limit(3000),
        supabase.from("assignees").select("*").limit(100),
      ]);
      if (tasksRes.data) {
        tasks = tasksRes.data.filter((t) => t.status !== "purged" && !t.details?.is_permanently_deleted);
      }
      if (assigneesRes.data) assignees = assigneesRes.data;
    }

    // Dedicated Customer Feedback ("18-CC" ONLY) Sync Handler
    if (targetType === "FEEDBACK_18CC") {
      const asOf = body.asOfDate ? new Date(body.asOfDate) : new Date();
      const month = getMonthCode(asOf);
      const fy = getFiscalYear(asOf);
      const syncKeyFeedback = `sheets_sync_feedback_18cc_v1_${fy}_${month}`;

      if (!isForce) {
        if (activeSyncLocks.has(syncKeyFeedback)) {
          return NextResponse.json({
            status: "skipped",
            message: `กำลังนำส่งผลประเมินความพึงพอใจเข้าแท็บ 18-CC (${month}) อยู่ กรุณารอสักครู่`,
            inProgress: true,
          });
        }
        const existingFb = await getSyncRecord(syncKeyFeedback);
        if (existingFb?.syncedAt) {
          return NextResponse.json({
            status: "skipped",
            message: `ผลประเมินความพึงพอใจประจำเดือน ${month} (FY${fy}) ถูกนำส่งเข้าแท็บ 18-CC ไปเรียบร้อยแล้ว`,
            alreadySynced: true,
            syncedAt: existingFb.syncedAt,
          });
        }
      }

      activeSyncLocks.add(syncKeyFeedback);
      try {
        const fbCfg = await getFeedback18CCCloudConfig();
        const nextCutoffs: Record<string, string> = {
          ...DEFAULT_CLOSED_QUARTER_CUTOFFS,
          ...(fbCfg.closedQuarterCutoffs || {}),
        };

        if (Boolean(body.closeActiveQuarterNow)) {
          const bkkToday = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Bangkok",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }).format(asOf);
          const qInfo = resolveThaiFiscalQuarter(asOf);
          const order = ["Q1", "Q2", "Q3", "Q4"] as const;
          let targetQ = qInfo.quarter;
          let targetFy = qInfo.fyBE;
          for (let step = 0; step < 4; step++) {
            const k = `${targetFy}_${targetQ}`;
            if (!nextCutoffs[k]) break;
            const cMs = new Date(nextCutoffs[k]).getTime();
            if (asOf.getTime() <= cMs) break;
            const idx = order.indexOf(targetQ);
            if (idx < 3) targetQ = order[idx + 1];
            else {
              targetQ = "Q1";
              targetFy += 1;
            }
          }
          nextCutoffs[`${targetFy}_${targetQ}`] = `${bkkToday}T23:59:59+07:00`;
          await saveFeedback18CCCloudConfig({
            ...fbCfg,
            closedQuarterCutoffs: nextCutoffs,
          });
        }

        const fbPayload = computeCustomerFeedback18CCData(tasks, asOf, {
          assignees,
          includeActiveQuarter: Boolean(body.includeActiveQuarter) || Boolean(body.closeActiveQuarterNow),
          closedQuarterCutoffs: nextCutoffs,
        });
        const webhookRes = await pushToCustomerFeedback18CCWebhook(fbPayload, body.webhookUrlOverride);

        if (!webhookRes.pushed) {
          return NextResponse.json(
            {
              status: "error",
              needsWebhookSetup: Boolean((webhookRes as any).needsWebhookSetup),
              message:
                (webhookRes as any).message ||
                `ไม่สามารถส่งข้อมูลเข้าแท็บ 18-CC ได้: ${(webhookRes as any).error || "เกิดข้อผิดพลาด"}`,
              feedback18CC: fbPayload,
            },
            { status: (webhookRes as any).needsWebhookSetup ? 400 : 502 }
          );
        }

        await saveSyncRecord(syncKeyFeedback, {
          syncedAt: new Date().toISOString(),
          evaluatedCount: fbPayload.totalEvaluatedCount,
          completedQuarters: fbPayload.completedQuarters,
          commentsCount: fbPayload.commentRows.length,
          trigger: body.updatedBy || "user_manual",
        });

        return NextResponse.json({
          status: "success",
          mode: "feedback_18cc",
          syncedAt: new Date().toISOString(),
          month,
          fy,
          completedQuarters: fbPayload.completedQuarters,
          evaluatedCount: fbPayload.totalEvaluatedCount,
          overallAveragePercent: fbPayload.overallAveragePercent,
          commentsCount: fbPayload.commentRows.length,
          webhook: webhookRes,
        });
      } finally {
        activeSyncLocks.delete(syncKeyFeedback);
      }
    }

    // Multi-month historical backfill mode (e.g. [{ year: 2026, monthIndex: 9 }, { year: 2026, monthIndex: 10 }, { year: 2026, monthIndex: 11 }])
    if (Array.isArray(body.backfillMonths) && body.backfillMonths.length > 0) {
      const dates: Date[] = body.backfillMonths.map((item: { year: number; monthIndex: number }) => {
        return new Date(Number(item.year), Number(item.monthIndex), 15, 12, 0, 0);
      });
      const targetMonthCodes = new Set(dates.map((d) => getMonthCode(d)));
      const existingInfo = await fetchExistingT18SheetRKeys(targetMonthCodes);

      const allRRows: SheetDataRRow[] = [...existingInfo.legacyNonZeroRows];
      const allKRRows: SheetDataKRRow[] = [];
      const monthlySummaries: any[] = [];

      const nowReal = new Date();
      for (const dt of dates) {
        const mRRows = calculateAllRRows(tasks, assignees, dt, body.updatedBy, {
          mode: "weekly_all_with_zeros",
          existingSheetKeys: existingInfo.canonicalKeys,
        });
        const mKRRows = calculateAllKRRows(tasks, dt, body.updatedBy, assignees);
        const matrix = computeMonthlySheetMatrix(tasks, assignees, dt);
        allRRows.push(...mRRows);
        // Only backfill Data_TR for completed past months (or if today is the last day of that month)
        const isPastCompletedMonth =
          dt.getFullYear() < nowReal.getFullYear() ||
          (dt.getFullYear() === nowReal.getFullYear() && dt.getMonth() < nowReal.getMonth());
        const tomorrowCheck = new Date(nowReal);
        tomorrowCheck.setDate(tomorrowCheck.getDate() + 1);
        const isTodayLastDayOfThisMonth =
          dt.getFullYear() === nowReal.getFullYear() &&
          dt.getMonth() === nowReal.getMonth() &&
          tomorrowCheck.getMonth() !== nowReal.getMonth();
        if (isPastCompletedMonth || isTodayLastDayOfThisMonth) {
          allKRRows.push(...mKRRows);
        }
        monthlySummaries.push({
          month: matrix.month,
          fy: matrix.fy,
          completedTasks: matrix.completedTaskCount,
          rRowsCount: mRRows.length,
          trIncludedInMonthlyEnd: isPastCompletedMonth || isTodayLastDayOfThisMonth,
          trTotals: matrix.trTotals,
          rTotals: matrix.rTotals,
        });
      }

      const deltaBackfillRRows = filterMissingOrChangedRRows(allRRows, existingInfo.existingValueMap);
      const webhookR =
        deltaBackfillRRows.length > 0
          ? await pushToGoogleSheetWebhook({ type: "Data_R", rows: deltaBackfillRRows })
          : { pushed: true, response: { status: "success", upserted: 0, appended: 0, unchangedSkipped: allRRows.length } };
      const webhookKR = await pushToGoogleSheetWebhook({ type: "Data_KR", rows: allKRRows });

      return NextResponse.json({
        status: "success",
        mode: "backfill_months",
        syncedAt: new Date().toISOString(),
        totalRRows: allRRows.length,
        deltaPushedRRows: deltaBackfillRRows.length,
        totalKRRows: allKRRows.length,
        monthlySummaries,
        webhookR,
        webhookKR,
      });
    }

    const now = body.asOfDate ? new Date(body.asOfDate) : new Date();
    const week = getWeekCode(now);
    const month = getMonthCode(now);
    const fy = getFiscalYear(now);

    const syncKeyR = `sheets_sync_r_v2_${fy}_${month}_${week}`;
    const syncKeyKR = `sheets_sync_kr_v2_${fy}_${month}`;

    if (!isForce) {
      if (targetType === "R" && activeSyncLocks.has(syncKeyR)) {
        return NextResponse.json({
          status: "skipped",
          message: `การนำส่งค่า R ประจำสัปดาห์ (${week} ${month}) กำลังทำงานอยู่ กรุณารอสักครู่`,
          inProgress: true,
        });
      }
      if (targetType === "KR" && activeSyncLocks.has(syncKeyKR)) {
        return NextResponse.json({
          status: "skipped",
          message: `การนำส่งค่า TR ประจำเดือน (${month}) กำลังทำงานอยู่ กรุณารอสักครู่`,
          inProgress: true,
        });
      }

      const [recordR, recordKR] = await Promise.all([
        targetType === "R" || targetType === "both" ? getSyncRecord(syncKeyR) : null,
        targetType === "KR" || targetType === "both" ? getSyncRecord(syncKeyKR) : null,
      ]);

      if (targetType === "R" && recordR?.syncedAt) {
        return NextResponse.json({
          status: "skipped",
          message: `รอบการนำส่งค่า R ประจำสัปดาห์ (${week} ${month} FY${fy}) ได้ถูกนำส่งไปเรียบร้อยแล้ว`,
          alreadySynced: true,
          syncedAt: recordR.syncedAt,
        });
      }
      if (targetType === "KR" && recordKR?.syncedAt) {
        return NextResponse.json({
          status: "skipped",
          message: `รอบการนำส่งค่า TR ประจำเดือน (${month} FY${fy}) ได้ถูกนำส่งไปเรียบร้อยแล้ว`,
          alreadySynced: true,
          syncedAt: recordKR.syncedAt,
        });
      }
      if (targetType === "both" && recordR?.syncedAt && recordKR?.syncedAt) {
        return NextResponse.json({
          status: "skipped",
          message: `ข้อมูลทั้ง R (${week}) และ TR (${month}) ในรอบนี้ได้ถูกนำส่งไปเรียบร้อยแล้ว`,
          alreadySynced: true,
          syncedAtR: recordR.syncedAt,
          syncedAtKR: recordKR.syncedAt,
        });
      }
    }

    const existingInfo = await fetchExistingT18SheetRKeys(new Set([month]));
    const rRows = [
      ...existingInfo.legacyNonZeroRows,
      ...calculateAllRRows(tasks, assignees, now, body.updatedBy, {
        mode: "weekly_all_with_zeros",
        existingSheetKeys: existingInfo.canonicalKeys,
      }),
    ];
    const deltaRRows = filterMissingOrChangedRRows(rRows, existingInfo.existingValueMap);
    const krRows = calculateAllKRRows(tasks, now, body.updatedBy, assignees);

    const syncResults: any = {};

    if (targetType === "R" || targetType === "both") {
      const recordR = isForce ? null : await getSyncRecord(syncKeyR);
      if (!recordR?.syncedAt || isForce) {
        activeSyncLocks.add(syncKeyR);
        try {
          const webhookRes =
            deltaRRows.length > 0
              ? await pushToGoogleSheetWebhook({ type: "Data_R", rows: deltaRRows })
              : { pushed: true, response: { status: "success", upserted: 0, appended: 0, unchangedSkipped: rRows.length } };
          // Weekly R sync ONLY updates Data_R (Data_TR is recorded once per month at month-end)
          const emailRes = skipEmail
            ? { sent: false, skipped: true }
            : await sendSyncEmails("R", { rRows, asOfDate: now, week, month, fy });

          await saveSyncRecord(syncKeyR, {
            syncedAt: now.toISOString(),
            rowsCount: rRows.length,
            deltaPushedCount: deltaRRows.length,
            trigger: body.updatedBy || "user_manual",
          });

          syncResults.R = {
            success: true,
            count: rRows.length,
            deltaPushedCount: deltaRRows.length,
            webhook: webhookRes,
            email: emailRes,
          };
        } finally {
          activeSyncLocks.delete(syncKeyR);
        }
      } else {
        syncResults.R = { skipped: true, message: "Already synced for this period", record: recordR };
      }
    }

    if (targetType === "KR" || targetType === "both") {
      const recordKR = isForce ? null : await getSyncRecord(syncKeyKR);
      if (!recordKR?.syncedAt || isForce) {
        activeSyncLocks.add(syncKeyKR);
        try {
          // If user explicitly clicked Data_KR only, also co-sync Data_R so R sum matches TR
          const coSyncedR =
            targetType === "KR" && deltaRRows.length > 0
              ? await pushToGoogleSheetWebhook({ type: "Data_R", rows: deltaRRows })
              : null;
          const webhookRes = await pushToGoogleSheetWebhook({ type: "Data_KR", rows: krRows });
          const emailRes = skipEmail
            ? { sent: false, skipped: true }
            : await sendSyncEmails("KR", { krRows, asOfDate: now, month, fy });

          await saveSyncRecord(syncKeyKR, {
            syncedAt: now.toISOString(),
            rowsCount: krRows.length,
            trigger: body.updatedBy || "user_manual",
          });

          syncResults.KR = {
            success: true,
            count: krRows.length,
            webhook: webhookRes,
            coSyncedR,
            email: emailRes,
          };
        } finally {
          activeSyncLocks.delete(syncKeyKR);
        }
      } else {
        syncResults.KR = { skipped: true, message: "Already synced for this period", record: recordKR };
      }
    }

    return NextResponse.json({
      status: "success",
      syncedAt: now.toISOString(),
      month,
      fy,
      results: syncResults,
    });
  } catch (err: any) {
    console.error(`[SHEETS SYNC API ERROR]`, err);
    return NextResponse.json({ status: "error", message: err.message }, { status: 500 });
  }
}
