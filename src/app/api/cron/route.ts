import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';
import { computeMonthlyLineQuotaPlan, shouldSendMorningBriefToday } from '@/utils/lineBotConfig';
import { POST as notifyPOST } from '@/app/api/notify/route';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

function getSupabase() {
  if (!supabaseUrl || !supabaseKey) return null;
  return createClient(supabaseUrl, supabaseKey);
}

function getBangkokDate() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const yyyy = Number(parts.find((p) => p.type === 'year')?.value || '2026');
  const mmNum = Number(parts.find((p) => p.type === 'month')?.value || '1');
  const ddNum = Number(parts.find((p) => p.type === 'day')?.value || '1');
  let hours = Number(parts.find((p) => p.type === 'hour')?.value || '0');
  if (hours === 24) hours = 0;
  const minutes = Number(parts.find((p) => p.type === 'minute')?.value || '0');

  const mm = String(mmNum).padStart(2, '0');
  const dd = String(ddNum).padStart(2, '0');
  const dateStr = `${yyyy}-${mm}-${dd}`;
  const timeStr = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  const bkk = new Date(Date.UTC(yyyy, mmNum - 1, ddNum, hours, minutes));
  const day = bkk.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  return { hours, minutes, day, yyyy, mmNum, ddNum, dateStr, timeStr, bkk };
}

let memoryTracker: Record<string, any> = {};
let isCronExecuting = false;

function getTrackerPath() {
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    return path.join('/tmp', 'cron_run_tracker.json');
  }
  return path.join(process.cwd(), 'src', 'data', 'cron_run_tracker.json');
}

async function loadTrackerAsync(): Promise<Record<string, any>> {
  let localData: Record<string, any> = { ...memoryTracker };
  try {
    const trackerPath = getTrackerPath();
    if (fs.existsSync(trackerPath)) {
      localData = { ...localData, ...JSON.parse(fs.readFileSync(trackerPath, 'utf-8')) };
    }
  } catch (e) {}

  const supabase = getSupabase();
  if (supabase) {
    try {
      const { data } = await supabase
        .from('okr_settings')
        .select('target_value')
        .eq('description', 'CONFIG_LINE_CRON_TRACKER_JSON')
        .maybeSingle();

      if (data?.target_value) {
        const cloudData = JSON.parse(data.target_value);
        if (cloudData && typeof cloudData === 'object') {
          for (const k of Object.keys(cloudData)) {
            localData[k] = { ...(localData[k] || {}), ...(cloudData[k] || {}) };
          }
        }
      }
    } catch (e) {
      console.warn('[CRON TRACKER] Cloud read warning:', e);
    }
  }

  memoryTracker = localData;
  return localData;
}

async function saveTrackerAsync(tracker: Record<string, any>) {
  // Prune keys older than 40 days to keep payload compact
  const allDates = Object.keys(tracker).sort();
  if (allDates.length > 40) {
    const toRemove = allDates.slice(0, allDates.length - 40);
    toRemove.forEach((k) => delete tracker[k]);
  }

  memoryTracker = tracker;

  try {
    const trackerPath = getTrackerPath();
    const dir = path.dirname(trackerPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(trackerPath, JSON.stringify(tracker, null, 2), 'utf-8');
  } catch (e) {}

  const supabase = getSupabase();
  if (supabase) {
    try {
      const payload = JSON.stringify(tracker);
      const { data: existing } = await supabase
        .from('okr_settings')
        .select('id')
        .eq('description', 'CONFIG_LINE_CRON_TRACKER_JSON')
        .maybeSingle();

      if (existing?.id) {
        await supabase.from('okr_settings').update({ target_value: payload }).eq('id', existing.id);
      } else {
        await supabase.from('okr_settings').insert({
          type: 'KR',
          description: 'CONFIG_LINE_CRON_TRACKER_JSON',
          target_value: payload,
          is_active: true,
        });
      }
    } catch (e) {
      console.warn('[CRON TRACKER] Cloud write warning:', e);
    }
  }
}

async function invokeNotifyInProcess(action: string, extraBody: Record<string, any> = {}) {
  const req = new Request('https://ccteam.vercel.app/api/notify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...extraBody }),
  });
  const res = await notifyPOST(req);
  const data = await res.json();
  return { ok: res.ok, data };
}

function isActionLockedOrDone(dayRecord: Record<string, any>, actionKey: string): boolean {
  if (!dayRecord) return false;
  if (
    dayRecord[actionKey] ||
    dayRecord[`${actionKey}_manual`] ||
    dayRecord[`${actionKey}_recovered`] ||
    dayRecord[`${actionKey}_skipped`]
  ) {
    return true;
  }
  const lockTime = dayRecord[`${actionKey}_lock`];
  if (typeof lockTime === 'number' && Date.now() - lockTime < 60000) {
    return true;
  }
  return false;
}

function describeLineErrorThai(rawError?: string): string {
  if (!rawError) return '';
  if (rawError.includes('Length must be between 0 and 5000')) {
    return 'LINE API ปฏิเสธข้อความยาวเกิน 5,000 ตัวอักษร (อัปเกรดระบบตัดแบ่งบอลลูนอัตโนมัติเรียบร้อยแล้ว พร้อมยิงชดเชยหรือข้ามได้ทันที)';
  }
  if (rawError.includes('429') || rawError.toLowerCase().includes('monthly limit')) {
    return 'โควต้า LINE OA เต็มหรือเกินอัตราการส่งต่อวินาที (Rate Limit)';
  }
  return `LINE API Error: ${rawError.slice(0, 140)}`;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get('mode') === 'status' || url.searchParams.get('inspect') === '1') {
    return handleGetStatus();
  }
  return handleCronDispatch(request);
}

export async function POST(request: Request) {
  try {
    const clone = request.clone();
    const body = await clone.json().catch(() => ({}));
    if (body.action === 'force_run') {
      return handleForceRun(body);
    }
    if (body.action === 'acknowledge_skip') {
      return handleAcknowledgeSkip(body);
    }
  } catch {}
  return handleCronDispatch(request);
}

const THAI_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

async function handleGetStatus() {
  try {
    const { hours, yyyy, mmNum, ddNum, dateStr, timeStr } = getBangkokDate();
    const tracker = await loadTrackerAsync();
    const [quotaPlan, pacing] = await Promise.all([
      computeMonthlyLineQuotaPlan({ dateInput: dateStr, tracker }).catch(() => null),
      shouldSendMorningBriefToday(dateStr, tracker).catch(() => null),
    ]);

    const quota = quotaPlan
      ? {
          total: quotaPlan.total,
          used: quotaPlan.used,
          remaining: quotaPlan.remaining,
          notyMembers: quotaPlan.notyMembers,
          execMembers: quotaPlan.execMembers,
        }
      : null;

    // ตรวจสอบรอบรายงานผู้บริหารที่ตกหล่นในเดือนปัจจุบัน (หรือย้อนหลัง 14 วัน)
    const missedDetections: Array<{
      date: string;
      type: string;
      reason: string;
      errorType: 'api_error' | 'missed_trigger';
      rawError?: string;
    }> = [];

    const curMonthIndex = mmNum - 1;
    const lastDayCurMonth = new Date(Date.UTC(yyyy, curMonthIndex + 1, 0)).getUTCDate();

    for (let d = 1; d <= lastDayCurMonth; d++) {
      const fStr = `${yyyy}-${String(mmNum).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (fStr > dateStr) continue;
      if (fStr === dateStr && hours < 17) continue; // ยังไม่พ้นรอบ 16:30 น. ของวันนี้

      const dow = new Date(Date.UTC(yyyy, curMonthIndex, d)).getUTCDay();
      const isLastFriday = dow === 5 && d + 7 > lastDayCurMonth;
      if (dow === 5 && !isLastFriday) {
        const record = tracker[fStr] || {};
        const isDone = Boolean(
          record.weekly_executive_report ||
            record.weekly_executive_report_manual ||
            record.weekly_executive_report_recovered ||
            record.weekly_executive_report_skipped
        );
        if (!isDone) {
          const rawErr = record.weekly_executive_report_error;
          missedDetections.push({
            date: fStr,
            type: 'weekly_executive_report',
            errorType: rawErr ? 'api_error' : 'missed_trigger',
            rawError: rawErr || undefined,
            reason: rawErr
              ? describeLineErrorThai(String(rawErr))
              : 'วันศุกร์รอบปกติ (ไม่ใช่ศุกร์สิ้นเดือน) แต่ไม่มีประวัติการส่งรายงานผู้บริหาร 16:30 น.',
          });
        }
      }
    }

    // คำนวณวันทำการสุดท้ายของเดือนปัจจุบัน และวันศุกร์รอบ Weekly Report ถัดไปแบบไดนามิก
    let lastWorkdayOfMonthDate = lastDayCurMonth;
    for (let dd = lastDayCurMonth; dd >= 1; dd--) {
      const dow = new Date(Date.UTC(yyyy, curMonthIndex, dd)).getUTCDay();
      if (dow >= 1 && dow <= 5) {
        lastWorkdayOfMonthDate = dd;
        break;
      }
    }
    const mmStr = String(mmNum).padStart(2, '0');
    const lastWorkdayStr = `${yyyy}-${mmStr}-${String(lastWorkdayOfMonthDate).padStart(2, '0')}`;
    const curMonthThai = `${THAI_MONTHS[curMonthIndex]} ${yyyy + 543}`;

    // หาวันศุกร์รอบ Weekly Report ถัดไป (ในเดือนนี้ หรือเดือนถัดไปหากเดือนนี้หมดรอบแล้ว)
    let nextWeeklyStr = quotaPlan?.upcomingWeeklyDates?.[0] || '';
    if (!nextWeeklyStr) {
      const nextMonthYear = curMonthIndex === 11 ? yyyy + 1 : yyyy;
      const nextMonthIdx = (curMonthIndex + 1) % 12;
      const lastDayNext = new Date(Date.UTC(nextMonthYear, nextMonthIdx + 1, 0)).getUTCDate();
      for (let d = 1; d <= lastDayNext; d++) {
        const dow = new Date(Date.UTC(nextMonthYear, nextMonthIdx, d)).getUTCDay();
        if (dow === 5 && d + 7 <= lastDayNext) {
          nextWeeklyStr = `${nextMonthYear}-${String(nextMonthIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          break;
        }
      }
    }

    const upcomingEvents = [
      {
        action: 'weekly_executive_report',
        name: 'รายงานสรุปผลงานประจำสัปดาห์ (Weekly Executive Report)',
        targetGroup: 'CC TEAM (Executive)',
        targetMembers: quota?.execMembers || 16,
        scheduledDate: nextWeeklyStr,
        scheduledTime: '16:30 น.',
        isNextEvent: Boolean(nextWeeklyStr && nextWeeklyStr <= lastWorkdayStr),
        note: `ส่งทุกวันศุกร์เวลา 16:30 น. (ยกเว้นศุกร์สุดท้ายของเดือนซึ่งรวมอยู่ในรายงานประจำเดือน) เข้ากลุ่มผู้บริหาร (${quota?.execMembers || 16} ท่าน)`,
      },
      {
        action: 'monthly_performance_summary',
        name: 'รายงานสรุปผลงานประจำเดือน & เป้าหมาย TR01–TR03 • R01–R08 (Monthly Performance Summary)',
        targetGroup: 'CC TEAM (Executive)',
        targetMembers: quota?.execMembers || 16,
        scheduledDate: lastWorkdayStr,
        scheduledTime: '09:00 น.',
        isNextEvent: !nextWeeklyStr || lastWorkdayStr < nextWeeklyStr,
        note: `วันทำการสุดท้ายของเดือน ${curMonthThai} (${lastWorkdayStr}) ส่งตรงเข้ากลุ่ม CC TEAM (${quota?.execMembers || 16} ท่าน) สรุปผลงาน, Save Cost, โครงการ CC PM, KPI • TR01–TR03 • R01–R08 และผลประเมินความพึงพอใจ`,
      },
      {
        action: 'morning_brief',
        name: 'Morning Brief สรุปงานประจำวัน & แจกภารกิจ',
        targetGroup: 'Creative step (NOTY)',
        targetMembers: quota?.notyMembers || 14,
        scheduledDate: quotaPlan?.plannedMorningBriefDates?.[0] || undefined,
        scheduledTime: '09:00 น. (จันทร์ - พฤหัสฯ เกลี่ยพอดีโควต้า)',
        note: quotaPlan?.scheduleDesc || pacing?.reason || 'ระบบเกลี่ยโควต้าสมดุลตามจำนวนสมาชิกจริง',
      },
    ];

    return NextResponse.json({
      success: true,
      bangkokTime: `${dateStr} ${timeStr}`,
      dateStr,
      todayStatus: tracker[dateStr] || {},
      tracker,
      quota,
      quotaPlan,
      pacing,
      upcomingEvents,
      missedDetections,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

async function handleAcknowledgeSkip(body: any) {
  const targetDate = String(body.targetDate || '').trim();
  const targetAction = String(body.targetAction || 'weekly_executive_report').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
    return NextResponse.json({ success: false, message: 'Invalid targetDate' }, { status: 400 });
  }
  if (!['weekly_executive_report', 'morning_brief', 'monthly_performance_summary'].includes(targetAction)) {
    return NextResponse.json({ success: false, message: 'Invalid targetAction' }, { status: 400 });
  }

  try {
    const tracker = await loadTrackerAsync();
    if (!tracker[targetDate]) tracker[targetDate] = {};
    tracker[targetDate][`${targetAction}_skipped`] = `SKIPPED_BY_ADMIN: ${new Date().toISOString()}`;
    delete tracker[targetDate][`${targetAction}_error`];
    await saveTrackerAsync(tracker);
    return NextResponse.json({
      success: true,
      message: `บันทึกข้ามรอบ ${targetDate} (${targetAction}) และคืนโควต้าสำรองเข้าแผนเดือนนี้เรียบร้อยแล้ว`,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

async function handleForceRun(body: any) {
  const targetAction = body.targetAction;
  const targetDate = typeof body.targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.targetDate)
    ? body.targetDate
    : '';
  const extra = body.extra || {};
  const { dateStr } = getBangkokDate();

  if (!['weekly_executive_report', 'morning_brief', 'monthly_performance_summary'].includes(targetAction)) {
    return NextResponse.json({ success: false, message: 'Invalid targetAction' }, { status: 400 });
  }

  try {
    const { ok, data } = await invokeNotifyInProcess(targetAction, { force: true, ...extra });
    const tracker = await loadTrackerAsync();
    const recordDate = targetDate || dateStr;
    if (!tracker[recordDate]) tracker[recordDate] = {};

    if (ok && data?.lineSent === true) {
      const nowIso = new Date().toISOString();
      tracker[recordDate][`${targetAction}_manual`] = nowIso;
      if (targetDate && targetDate !== dateStr) {
        tracker[recordDate][`${targetAction}_recovered`] = nowIso;
      }
      delete tracker[recordDate][`${targetAction}_error`];
      await saveTrackerAsync(tracker);
      return NextResponse.json({
        success: true,
        message: targetDate
          ? `จัดส่งชดเชย ${targetAction} สำหรับรอบวันที่ ${targetDate} สำเร็จแล้ว`
          : `จัดส่ง ${targetAction} สำเร็จแล้ว`,
        data,
      });
    } else {
      const errStr = data?.error ? JSON.stringify(data.error) : 'lineSent was false';
      tracker[recordDate][`${targetAction}_error`] = errStr;
      await saveTrackerAsync(tracker);
      return NextResponse.json(
        {
          success: false,
          message: `ไม่สามารถส่ง ${targetAction} ได้: ${describeLineErrorThai(errStr)}`,
          data,
        },
        { status: 500 }
      );
    }
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

async function handleCronDispatch(request: Request) {
  if (isCronExecuting) {
    return NextResponse.json({
      success: true,
      message: 'Cron dispatch is currently executing in another request.',
      triggeredActions: [],
    });
  }

  isCronExecuting = true;
  try {
    const { hours, minutes, day, yyyy, mmNum, ddNum, dateStr, timeStr } = getBangkokDate();
    const tracker = await loadTrackerAsync();
    if (!tracker[dateStr]) {
      tracker[dateStr] = {};
    }

    const triggeredActions: string[] = [];
    let trackerModified = false;
    const origin = new URL(request.url).origin || process.env.NEXT_PUBLIC_APP_URL || 'https://ccteam.vercel.app';

    const curMonthIndex = mmNum - 1;
    const lastDayOfMonth = new Date(Date.UTC(yyyy, curMonthIndex + 1, 0)).getUTCDate();

    const isLastWorkdayOfMonthCheck = (): boolean => {
      if (day < 1 || day > 5) return false;
      for (let d = ddNum + 1; d <= lastDayOfMonth; d++) {
        const nextDow = new Date(Date.UTC(yyyy, curMonthIndex, d)).getUTCDay();
        if (nextDow >= 1 && nextDow <= 5) return false;
      }
      return true;
    };

    const isLastFriday = day === 5 && ddNum + 7 > lastDayOfMonth;
    const isMonToThu = day >= 1 && day <= 4;
    const isLastWorkday = isLastWorkdayOfMonthCheck();

    // 1. DAILY DISPATCH: 09:00 AM - Morning Brief (Workdays Mon-Thu, catch-up window 09:00 - 12:59 BKK)
    if (isMonToThu && !isLastWorkday && hours >= 9 && hours < 13 && !isActionLockedOrDone(tracker[dateStr], 'morning_brief')) {
      try {
        tracker[dateStr]['morning_brief_lock'] = Date.now();
        await saveTrackerAsync(tracker);

        const pacing = await shouldSendMorningBriefToday(dateStr, tracker);
        if (pacing.allowed) {
          const { ok, data } = await invokeNotifyInProcess('morning_brief', { force: true });
          if (ok && data?.lineSent) {
            tracker[dateStr]['morning_brief'] = new Date().toISOString();
            delete tracker[dateStr]['morning_brief_lock'];
            delete tracker[dateStr]['morning_brief_error'];
            trackerModified = true;
            triggeredActions.push(`morning_brief (${pacing.reason})`);
          } else {
            delete tracker[dateStr]['morning_brief_lock'];
            tracker[dateStr]['morning_brief_error'] = data?.error ? JSON.stringify(data.error) : 'lineSent was false';
            trackerModified = true;
            console.error('[CRON] morning_brief lineSent was false:', data);
          }
        } else {
          console.log(`[CRON PACING SKIP] ${pacing.reason}`);
          tracker[dateStr]['morning_brief'] = `SKIPPED: ${pacing.reason}`;
          delete tracker[dateStr]['morning_brief_lock'];
          trackerModified = true;
        }
      } catch (e) {
        delete tracker[dateStr]['morning_brief_lock'];
        trackerModified = true;
        console.error('Cron error on morning_brief:', e);
      }
    }

    // 1.1 WEEKLY EXECUTIVE DISPATCH: Every Friday at 16:30 PM (catch-up window 16:30 - 22:59 BKK) -> Pushed to 'CC TEAM'
    const isFridayReportWindow = day === 5 && ((hours === 16 && minutes >= 30) || (hours >= 17 && hours < 23));
    if (isFridayReportWindow && !isLastFriday && !isActionLockedOrDone(tracker[dateStr], 'weekly_executive_report')) {
      try {
        tracker[dateStr]['weekly_executive_report_lock'] = Date.now();
        await saveTrackerAsync(tracker);

        const { ok, data } = await invokeNotifyInProcess('weekly_executive_report');
        if (ok && (data?.lineSent || data?.skipped)) {
          tracker[dateStr]['weekly_executive_report'] = data?.skipped ? `SKIPPED: ${data.message}` : new Date().toISOString();
          delete tracker[dateStr]['weekly_executive_report_lock'];
          delete tracker[dateStr]['weekly_executive_report_error'];
          trackerModified = true;
          triggeredActions.push('weekly_executive_report (Friday 16:30 to CC TEAM)');
        } else {
          delete tracker[dateStr]['weekly_executive_report_lock'];
          tracker[dateStr]['weekly_executive_report_error'] = data?.error ? JSON.stringify(data.error) : 'lineSent was false';
          trackerModified = true;
          console.error('[CRON] weekly_executive_report lineSent was false:', data);
        }
      } catch (e) {
        delete tracker[dateStr]['weekly_executive_report_lock'];
        trackerModified = true;
        console.error('Cron error on weekly_executive_report:', e);
      }
    }

    // 1.2 AUTO-RECOVERY CATCHUP (Within 72h: Sat / Sun / Monday Morning 09:00-12:59 BKK for future Fridays >= 2026-12-18)
    // หากวันศุกร์ 16:30 เกิดเหตุสุดวิสัยไม่ได้ส่ง ระบบจะส่งชดเชยให้อัตโนมัติเช้าวันจันทร์ (ไม่ปล่อยตกหล่นอีก)
    const isMondayMorningCatchup = day === 1 && hours >= 9 && hours < 13;
    if (isMondayMorningCatchup) {
      const prevFriUtc = new Date(Date.UTC(yyyy, curMonthIndex, ddNum - 3));
      const pfY = prevFriUtc.getUTCFullYear();
      const pfM = prevFriUtc.getUTCMonth();
      const pfD = prevFriUtc.getUTCDate();
      const pfLastDay = new Date(Date.UTC(pfY, pfM + 1, 0)).getUTCDate();
      const pfIsLastFriday = pfD + 7 > pfLastDay;
      const pfStr = `${pfY}-${String(pfM + 1).padStart(2, '0')}-${String(pfD).padStart(2, '0')}`;

      if (!pfIsLastFriday && pfStr >= '2026-12-18') {
        if (!tracker[pfStr]) tracker[pfStr] = {};
        if (!isActionLockedOrDone(tracker[pfStr], 'weekly_executive_report')) {
          try {
            tracker[pfStr]['weekly_executive_report_lock'] = Date.now();
            await saveTrackerAsync(tracker);

            const { ok, data } = await invokeNotifyInProcess('weekly_executive_report', { force: true });
            if (ok && data?.lineSent) {
              tracker[pfStr]['weekly_executive_report_recovered'] = new Date().toISOString();
              delete tracker[pfStr]['weekly_executive_report_lock'];
              delete tracker[pfStr]['weekly_executive_report_error'];
              trackerModified = true;
              triggeredActions.push(`weekly_executive_report_auto_recovered (${pfStr})`);
            } else {
              delete tracker[pfStr]['weekly_executive_report_lock'];
              tracker[pfStr]['weekly_executive_report_error'] = data?.error ? JSON.stringify(data.error) : 'lineSent was false';
              trackerModified = true;
            }
          } catch (e) {
            delete tracker[pfStr]['weekly_executive_report_lock'];
            trackerModified = true;
            console.error('Auto-catchup error on weekly_executive_report:', e);
          }
        }
      }
    }

    // 2. MONTHLY DISPATCH: 09:00 AM on the Last Workday of each month (catch-up window 09:00 - 18:59 BKK) -> Pushed to 'CC TEAM'
    if (isLastWorkday && hours >= 9 && hours < 19 && !isActionLockedOrDone(tracker[dateStr], 'monthly_performance_summary')) {
      try {
        tracker[dateStr]['monthly_performance_summary_lock'] = Date.now();
        await saveTrackerAsync(tracker);

        const { ok, data } = await invokeNotifyInProcess('monthly_performance_summary');
        if (ok && data?.lineSent) {
          tracker[dateStr]['monthly_performance_summary'] = new Date().toISOString();
          delete tracker[dateStr]['monthly_performance_summary_lock'];
          delete tracker[dateStr]['monthly_performance_summary_error'];
          trackerModified = true;
          triggeredActions.push('monthly_performance_summary (09:00 Last Workday to CC TEAM)');
        } else {
          delete tracker[dateStr]['monthly_performance_summary_lock'];
          tracker[dateStr]['monthly_performance_summary_error'] = data?.error ? JSON.stringify(data.error) : 'lineSent was false';
          trackerModified = true;
          console.error('[CRON] monthly_performance_summary lineSent was false:', data);
        }
      } catch (e) {
        delete tracker[dateStr]['monthly_performance_summary_lock'];
        trackerModified = true;
        console.error('Cron error on monthly_performance_summary:', e);
      }

      // 2.1 AUTOMATED MONTHLY BACKUP TO SUPABASE STORAGE
      if (!tracker[dateStr]['monthly_system_backup']) {
        try {
          const cronSecret = process.env.CRON_SECRET || process.env.BACKUP_SECRET || '';
          await fetch(`${origin}/api/backup`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(cronSecret ? { Authorization: `Bearer ${cronSecret}` } : {}),
            },
            body: JSON.stringify({
              actor: {
                name: 'Cron Automated Monthly Backup',
                email: 'cron@step.cmu.ac.th',
                role: 'system',
              },
            }),
          });
          tracker[dateStr]['monthly_system_backup'] = new Date().toISOString();
          trackerModified = true;
          triggeredActions.push('monthly_system_backup (Auto Snapshot to Supabase Storage)');
        } catch (bkErr) {
          console.error('Cron error on monthly_system_backup:', bkErr);
        }
      }

      // 2.2 AUTOMATED ARCHIVAL: Vacuum & Purge tasks older than 90 days
      if (!tracker[dateStr]['monthly_vacuum_archival']) {
        try {
          const { purgeOldPurgedTasksArchival } = await import('@/utils/storageQuotaService');
          const vacuumRes = await purgeOldPurgedTasksArchival(90);
          if (vacuumRes.success && vacuumRes.purgedCount > 0) {
            tracker[dateStr]['monthly_vacuum_archival'] = `${vacuumRes.purgedCount} tasks`;
            trackerModified = true;
            triggeredActions.push(`monthly_vacuum_archival (${vacuumRes.purgedCount} purged tasks removed)`);
          }
        } catch (vacErr) {
          console.error('Cron error on monthly_vacuum_archival:', vacErr);
        }
      }
    }

    // 3. AGENTIC AI STI NEWSROOM SAFETY-NET CYCLE (Isolated Sandbox — only runs if enabled in Back-Office)
    try {
      const { runNewsroomScheduledCycle } = await import('@/services/newsroom/newsroomOrchestrator');
      const nrRes = await runNewsroomScheduledCycle({ appOrigin: origin });
      if (nrRes && Array.isArray(nrRes.actionsRun) && nrRes.actionsRun.length > 0) {
        triggeredActions.push(`ai_newsroom(${nrRes.actionsRun.join(',')})`);
      }
    } catch (nrErr) {
      console.error('Cron warning on ai_newsroom:', nrErr);
    }

    if (trackerModified) {
      await saveTrackerAsync(tracker);
    }

    return NextResponse.json({
      success: true,
      bangkokTime: `${dateStr} ${timeStr}`,
      triggeredActions,
      todayStatus: tracker[dateStr] || {},
      message:
        triggeredActions.length > 0
          ? `Triggered: ${triggeredActions.join(', ')}`
          : 'No scheduled tasks due at this minute.',
    });
  } finally {
    isCronExecuting = false;
  }
}
