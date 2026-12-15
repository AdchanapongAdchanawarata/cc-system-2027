import { createClient } from "@supabase/supabase-js";

// Default canonical group IDs for CC TEAM (fallback if env/db not yet loaded)
const DEFAULT_NOTY_GROUP_ID = "C072d3db3b3859ce8fff41a207a1786f9";
const DEFAULT_EXEC_GROUP_ID = "Ca19a480f4c3e3f53c10ac751fad9319f";

// In-memory cache for group IDs (fallback if env/db)
let cachedNotyGroupId = process.env.LINE_NOTY_GROUP_ID || "";
let cachedExecGroupId = process.env.LINE_EXECUTIVE_GROUP_ID || process.env.LINE_GROUP_ID || "";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

function getSupabase() {
  if (!supabaseUrl || !supabaseKey) return null;
  return createClient(supabaseUrl, supabaseKey);
}

/**
 * Get Group IDs (Reads from env -> memory -> Supabase okr_settings -> canonical defaults)
 */
export async function getLineGroupIds(): Promise<{ notyGroupId: string; execGroupId: string }> {
  if (cachedNotyGroupId && cachedExecGroupId) {
    return { notyGroupId: cachedNotyGroupId, execGroupId: cachedExecGroupId };
  }

  const supabase = getSupabase();
  if (supabase) {
    try {
      const { data } = await supabase
        .from("okr_settings")
        .select("target_value")
        .eq("description", "CONFIG_LINE_GROUPS_JSON")
        .maybeSingle();

      if (data?.target_value) {
        const parsed = JSON.parse(data.target_value);
        if (parsed?.notyGroupId && !cachedNotyGroupId) cachedNotyGroupId = parsed.notyGroupId;
        if (parsed?.execGroupId && !cachedExecGroupId) cachedExecGroupId = parsed.execGroupId;
      }
    } catch {
      // Ignore and use env/cached/default
    }
  }

  return {
    notyGroupId: cachedNotyGroupId || process.env.LINE_NOTY_GROUP_ID || DEFAULT_NOTY_GROUP_ID,
    execGroupId: cachedExecGroupId || process.env.LINE_EXECUTIVE_GROUP_ID || process.env.LINE_GROUP_ID || DEFAULT_EXEC_GROUP_ID,
  };
}

/**
 * Save Group ID for a specific group role into Supabase okr_settings
 */
export async function saveLineGroupId(role: "noty" | "exec", groupId: string): Promise<boolean> {
  if (!groupId) return false;
  if (role === "noty") cachedNotyGroupId = groupId;
  if (role === "exec") cachedExecGroupId = groupId;

  const supabase = getSupabase();
  if (supabase) {
    try {
      const { data: existing } = await supabase
        .from("okr_settings")
        .select("id, target_value")
        .eq("description", "CONFIG_LINE_GROUPS_JSON")
        .maybeSingle();

      let currentObj: any = {
        notyGroupId: cachedNotyGroupId || process.env.LINE_NOTY_GROUP_ID || DEFAULT_NOTY_GROUP_ID,
        execGroupId: cachedExecGroupId || process.env.LINE_EXECUTIVE_GROUP_ID || DEFAULT_EXEC_GROUP_ID,
      };
      if (existing?.target_value) {
        try {
          currentObj = { ...currentObj, ...JSON.parse(existing.target_value) };
        } catch {}
      }
      if (role === "noty") currentObj.notyGroupId = groupId;
      if (role === "exec") currentObj.execGroupId = groupId;
      currentObj.updatedAt = new Date().toISOString();

      const payload = JSON.stringify(currentObj);
      if (existing?.id) {
        await supabase.from("okr_settings").update({ target_value: payload }).eq("id", existing.id);
      } else {
        await supabase.from("okr_settings").insert({
          type: "KR",
          description: "CONFIG_LINE_GROUPS_JSON",
          target_value: payload,
          is_active: true,
        });
      }
    } catch (e) {
      console.warn("Could not persist group id to database:", e);
    }
  }

  return true;
}

export interface LineQuotaStatus {
  total: number;
  used: number;
  remaining: number;
  notyMembers: number;
  execMembers: number;
}

export interface MonthlyLineQuotaPlan extends LineQuotaStatus {
  todayStr: string;
  quotaGuard: number;
  upcomingWeeklyDates: string[];
  unrecoveredMissedWeeklyDates: string[];
  upcomingMonthlyDate: string | null;
  unrecoveredMissedMonthlyDate: string | null;
  remainingExecReportsCount: number;
  reservedForExecutive: number;
  quotaForMorningBrief: number;
  maxAffordableDispatches: number;
  sentMorningBriefDates: string[];
  remainingCandidateDates: string[];
  plannedMorningBriefDates: string[];
  skippedCandidateDates: string[];
  projectedMorningBriefUsage: number;
  projectedTotalMonthEndUsage: number;
  projectedEndMonthBuffer: number;
  weeksLeft: number;
  isTodayScheduled: boolean;
  isTodayAlreadySent: boolean;
  scheduleDesc: string;
}

/**
 * Query LINE OA Quota, Consumption, and Real-Time Group Member Counts
 */
export async function getLineQuotaStatus(): Promise<LineQuotaStatus> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) return { total: 300, used: 0, remaining: 300, notyMembers: 14, execMembers: 16 };

  try {
    const headers = { Authorization: `Bearer ${token}` };
    const { notyGroupId, execGroupId } = await getLineGroupIds();

    const fetchMemberCount = async (gid: string, fallback: number) => {
      if (!gid) return fallback;
      try {
        const res = await fetch(`https://api.line.me/v2/bot/group/${gid}/members/count`, { headers });
        if (res.ok) {
          const data = await res.json();
          if (typeof data.count === "number" && data.count > 0) return data.count;
        }
      } catch {}
      return fallback;
    };

    const [quotaRes, usageRes, notyCount, execCount] = await Promise.all([
      fetch("https://api.line.me/v2/bot/message/quota", { headers }),
      fetch("https://api.line.me/v2/bot/message/quota/consumption", { headers }),
      fetchMemberCount(notyGroupId, 14),
      fetchMemberCount(execGroupId, 16),
    ]);

    const quotaData = await quotaRes.json().catch(() => ({}));
    const usageData = await usageRes.json().catch(() => ({}));

    const total = quotaData?.value || 300;
    const used = usageData?.totalUsage || 0;
    const remaining = Math.max(0, total - used);

    return {
      total,
      used,
      remaining,
      notyMembers: notyCount,
      execMembers: execCount,
    };
  } catch {
    return { total: 300, used: 0, remaining: 300, notyMembers: 14, execMembers: 16 };
  }
}

async function loadCronTrackerFromDb(): Promise<Record<string, any>> {
  const supabase = getSupabase();
  if (!supabase) return {};
  try {
    const { data } = await supabase
      .from("okr_settings")
      .select("target_value")
      .eq("description", "CONFIG_LINE_CRON_TRACKER_JSON")
      .maybeSingle();
    if (data?.target_value) {
      return JSON.parse(data.target_value);
    }
  } catch {}
  return {};
}

function resolveBangkokDateStr(input?: Date | string): string {
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return input.trim();
  }
  const ref = input instanceof Date ? input : new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(ref);
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

function fmtYmd(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function getUtcDayOfWeek(year: number, monthIndex: number, day: number): number {
  return new Date(Date.UTC(year, monthIndex, day)).getUTCDay();
}

interface CandidateDayItem {
  day: number;
  dateStr: string;
  dow: number; // 1=Mon .. 4=Thu
}

/**
 * เลือกชุดวันส่ง Morning Brief ภายในสัปดาห์ให้เว้นระยะห่างสมดุลที่สุด (ไม่กระจุกติดกัน 3 วันซ้อน)
 * ลำดับความสำคัญมาตรฐานแบบ Nested: 1 วัน=[จ.] • 2 วัน=[จ., พ.] • 3 วัน=[จ., พ., พฤ.] • 4 วัน=[จ., อ., พ., พฤ.]
 * และหากต้นสัปดาห์ส่งติดกันไปแล้ว (เช่น จ.+อ.) จะบังคับเว้น พ. แล้วไปส่ง พฤ. อัตโนมัติ
 */
function pickOptimalDaysInWeek(
  candidates: CandidateDayItem[],
  alreadySentDows: number[],
  pickCount: number
): CandidateDayItem[] {
  if (pickCount <= 0 || candidates.length === 0) return [];
  if (pickCount >= candidates.length) return [...candidates];

  // Generate all combinations of size pickCount (max C(4,2) = 6 combinations)
  const combos: CandidateDayItem[][] = [];
  const build = (startIdx: number, acc: CandidateDayItem[]) => {
    if (acc.length === pickCount) {
      combos.push([...acc]);
      return;
    }
    for (let i = startIdx; i < candidates.length; i++) {
      acc.push(candidates[i]);
      build(i + 1, acc);
      acc.pop();
    }
  };
  build(0, []);

  // Nested canonical priority: Mon (0) -> Wed (1) -> Thu (2) -> Tue (3)
  const dowRank: Record<number, number> = { 1: 0, 3: 1, 4: 2, 2: 3 };

  let bestCombo = combos[0];
  let bestScore = Number.POSITIVE_INFINITY;

  for (const combo of combos) {
    const allDows = [...alreadySentDows, ...combo.map((c) => c.dow)].sort((a, b) => a - b);
    let tripleStreaks = 0;
    let adjacentPairs = 0;
    for (let i = 0; i < allDows.length - 1; i++) {
      if (allDows[i + 1] === allDows[i] + 1) adjacentPairs++;
      if (i < allDows.length - 2 && allDows[i + 2] === allDows[i] + 2) tripleStreaks++;
    }
    const rankPenalty = combo.reduce((sum, c) => sum + (dowRank[c.dow] ?? 4), 0);
    const score = tripleStreaks * 1000 + adjacentPairs * 100 + rankPenalty;
    if (score < bestScore) {
      bestScore = score;
      bestCombo = combo;
    }
  }

  return bestCombo;
}

/**
 * คำนวณแผนจัดสรรโควต้า LINE OA รายเดือนแบบแม่นยำ 100% (Exact Recipient-Based Quota Planner)
 * - หักสำรองรายงานผู้บริหาร (Weekly Report + Monthly Report + รอบตกหล่นที่รอยิงชดเชย) + Quota Guard 20 ข้อความก่อนเสมอ
 * - นำโควต้าที่เหลือมาหารด้วยจำนวนสมาชิกจริงของกลุ่ม NOTY แล้วเกลี่ยแบบ Water-Filling ให้ทุกสัปดาห์ที่เหลืออย่างสมดุล
 */
export async function computeMonthlyLineQuotaPlan(options?: {
  dateInput?: Date | string;
  tracker?: Record<string, any>;
  quotaOverride?: LineQuotaStatus;
  evaluateTodayAsCandidate?: boolean;
}): Promise<MonthlyLineQuotaPlan> {
  const todayStr = resolveBangkokDateStr(options?.dateInput);
  const [yStr, mStr, dStr] = todayStr.split("-");
  const year = Number(yStr);
  const monthIndex = Number(mStr) - 1;
  const curDate = Number(dStr);

  const [qStatus, tracker] = await Promise.all([
    options?.quotaOverride ? Promise.resolve(options.quotaOverride) : getLineQuotaStatus(),
    options?.tracker ? Promise.resolve(options.tracker) : loadCronTrackerFromDb(),
  ]);

  const notyCost = Math.max(1, qStatus.notyMembers || 14);
  const execCost = Math.max(1, qStatus.execMembers || 16);
  const quotaGuard = 20;

  const lastDate = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  let lastWorkdayDate = lastDate;
  while (
    getUtcDayOfWeek(year, monthIndex, lastWorkdayDate) === 0 ||
    getUtcDayOfWeek(year, monthIndex, lastWorkdayDate) === 6
  ) {
    lastWorkdayDate--;
  }
  const lastWorkdayStr = fmtYmd(year, monthIndex, lastWorkdayDate);

  const isWeeklyDone = (rec: any) =>
    Boolean(
      rec?.weekly_executive_report ||
        rec?.weekly_executive_report_manual ||
        rec?.weekly_executive_report_recovered ||
        rec?.weekly_executive_report_skipped
    );
  const isMonthlyDone = (rec: any) =>
    Boolean(
      rec?.monthly_performance_summary ||
        rec?.monthly_performance_summary_manual ||
        rec?.monthly_performance_summary_recovered ||
        rec?.monthly_performance_summary_skipped
    );
  const isMorningSkipped = (rec: any) =>
    Boolean(
      rec?.morning_brief_skipped ||
        (typeof rec?.morning_brief === "string" && rec.morning_brief.startsWith("SKIPPED"))
    );
  const isMorningSent = (rec: any) =>
    Boolean(
      (rec?.morning_brief &&
        !(typeof rec.morning_brief === "string" && rec.morning_brief.startsWith("SKIPPED"))) ||
        rec?.morning_brief_manual ||
        rec?.morning_brief_recovered
    );

  // 1. นับจำนวนรายงานผู้บริหารที่ต้องสำรองโควต้าไว้ในเดือนนี้
  const upcomingWeeklyDates: string[] = [];
  const unrecoveredMissedWeeklyDates: string[] = [];

  for (let d = 1; d <= lastDate; d++) {
    const dow = getUtcDayOfWeek(year, monthIndex, d);
    const isLastFriday = dow === 5 && d + 7 > lastDate;
    if (dow === 5 && !isLastFriday) {
      const fStr = fmtYmd(year, monthIndex, d);
      if (!isWeeklyDone(tracker[fStr])) {
        if (d >= curDate) upcomingWeeklyDates.push(fStr);
        else unrecoveredMissedWeeklyDates.push(fStr);
      }
    }
  }

  let upcomingMonthlyDate: string | null = null;
  let unrecoveredMissedMonthlyDate: string | null = null;
  if (!isMonthlyDone(tracker[lastWorkdayStr])) {
    if (lastWorkdayDate >= curDate) upcomingMonthlyDate = lastWorkdayStr;
    else unrecoveredMissedMonthlyDate = lastWorkdayStr;
  }

  const remainingExecReportsCount =
    upcomingWeeklyDates.length +
    unrecoveredMissedWeeklyDates.length +
    (upcomingMonthlyDate ? 1 : 0) +
    (unrecoveredMissedMonthlyDate ? 1 : 0);

  const reservedForExecutive = remainingExecReportsCount * execCost + quotaGuard;
  const quotaForMorningBrief = Math.max(0, qStatus.remaining - reservedForExecutive);
  const maxAffordableDispatches = Math.floor(quotaForMorningBrief / notyCost);

  // 2. จัดกลุ่มวันทำงาน จันทร์–พฤหัสบดี (ยกเว้นวันทำการสุดท้ายของเดือนที่มี Monthly Report) ตามสัปดาห์ปฏิทิน
  interface WeekBucket {
    weekKey: number;
    totalCapacity: number;
    sentDows: number[];
    candidates: CandidateDayItem[];
  }

  const weekMap = new Map<number, WeekBucket>();
  const sentMorningBriefDates: string[] = [];
  const remainingCandidateDates: string[] = [];
  const isTodayAlreadySent = isMorningSent(tracker[todayStr]);

  for (let d = 1; d <= lastDate; d++) {
    const dow = getUtcDayOfWeek(year, monthIndex, d);
    if (dow < 1 || dow > 4) continue;
    if (d === lastWorkdayDate) continue; // วันทำการสุดท้ายของเดือนส่ง Monthly Report แทน Morning Brief

    const itemDateStr = fmtYmd(year, monthIndex, d);
    const weekKey = d - (dow - 1); // Monday anchor of this week
    if (!weekMap.has(weekKey)) {
      weekMap.set(weekKey, { weekKey, totalCapacity: 0, sentDows: [], candidates: [] });
    }
    const bucket = weekMap.get(weekKey)!;
    bucket.totalCapacity++;

    const rec = tracker[itemDateStr];
    const sent = isMorningSent(rec);
    if (sent) {
      sentMorningBriefDates.push(itemDateStr);
      bucket.sentDows.push(dow);
      continue;
    }

    if (d > curDate) {
      bucket.candidates.push({ day: d, dateStr: itemDateStr, dow });
      remainingCandidateDates.push(itemDateStr);
    } else if (d === curDate) {
      const includeToday = options?.evaluateTodayAsCandidate === true || !isMorningSkipped(rec);
      if (includeToday) {
        bucket.candidates.push({ day: d, dateStr: itemDateStr, dow });
        remainingCandidateDates.push(itemDateStr);
      }
    }
  }

  // 3. Water-Filling Quota Distribution: เกลี่ยจำนวนครั้ง Morning Brief ให้ทุกสัปดาห์สมดุลเท่ากัน
  const activeWeeks = Array.from(weekMap.values())
    .filter((w) => w.candidates.length > 0)
    .sort((a, b) => a.weekKey - b.weekKey);

  const targetToSchedule = Math.min(remainingCandidateDates.length, maxAffordableDispatches);
  const weekAlloc = new Map<number, number>();
  activeWeeks.forEach((w) => weekAlloc.set(w.weekKey, 0));

  const hasBackToBackSent = (dows: number[]) => {
    const s = [...dows].sort((a, b) => a - b);
    for (let i = 0; i < s.length - 1; i++) {
      if (s[i + 1] === s[i] + 1) return true;
    }
    return false;
  };

  for (let slot = 0; slot < targetToSchedule; slot++) {
    const availableWeeks = activeWeeks.filter(
      (w) => (weekAlloc.get(w.weekKey) || 0) < w.candidates.length
    );
    if (availableWeeks.length === 0) break;

    availableWeeks.sort((a, b) => {
      const aTotal = a.sentDows.length + (weekAlloc.get(a.weekKey) || 0);
      const bTotal = b.sentDows.length + (weekAlloc.get(b.weekKey) || 0);
      const aRatio = aTotal / Math.max(1, a.totalCapacity);
      const bRatio = bTotal / Math.max(1, b.totalCapacity);
      if (Math.abs(aRatio - bRatio) > 1e-6) return aRatio - bRatio;
      if (aTotal !== bTotal) return aTotal - bTotal;
      // หากสัปดาห์ปัจจุบันเพิ่งยิงติดกันไปแล้ว ให้ส่งต่อโควต้าไปสัปดาห์ถัดไปก่อนเพื่อไม่ให้ยิงติดกัน 3 วันซ้อน
      const aStreak = hasBackToBackSent(a.sentDows) ? 1 : 0;
      const bStreak = hasBackToBackSent(b.sentDows) ? 1 : 0;
      if (aStreak !== bStreak) return aStreak - bStreak;
      // ให้ความสำคัญสัปดาห์ท้ายเดือนไม่ให้โควต้าขาดช่วงปลายเดือน
      return b.weekKey - a.weekKey;
    });

    const chosen = availableWeeks[0];
    weekAlloc.set(chosen.weekKey, (weekAlloc.get(chosen.weekKey) || 0) + 1);
  }

  // 4. เลือกวันในแต่ละสัปดาห์ให้เว้นระยะห่างสวยงาม ไม่ติดกันเกินจำเป็น
  const plannedMorningBriefDates: string[] = [];
  for (const w of activeWeeks) {
    const count = weekAlloc.get(w.weekKey) || 0;
    const picked = pickOptimalDaysInWeek(w.candidates, w.sentDows, count);
    picked.forEach((p) => plannedMorningBriefDates.push(p.dateStr));
  }
  plannedMorningBriefDates.sort();

  const plannedSet = new Set(plannedMorningBriefDates);
  const skippedCandidateDates = remainingCandidateDates.filter((d) => !plannedSet.has(d));
  const isTodayScheduled = isTodayAlreadySent || plannedSet.has(todayStr);

  const projectedMorningBriefUsage = plannedMorningBriefDates.length * notyCost;
  const projectedExecUsage = remainingExecReportsCount * execCost;
  const projectedTotalMonthEndUsage = qStatus.used + projectedExecUsage + projectedMorningBriefUsage;
  const projectedEndMonthBuffer = Math.max(0, qStatus.total - projectedTotalMonthEndUsage);
  const weeksLeft = Math.max(1, activeWeeks.length);

  const scheduleDesc =
    plannedMorningBriefDates.length > 0
      ? `วางแผนส่งอีก ${plannedMorningBriefDates.length}/${remainingCandidateDates.length} วันทำการ (ใช้ ${projectedTotalMonthEndUsage}/${qStatus.total} ข้อความ • เหลือสำรองสิ้นเดือน ${projectedEndMonthBuffer} ข้อความ)`
      : remainingCandidateDates.length === 0
      ? "ครบกำหนดรอบส่ง Morning Brief ของเดือนนี้แล้ว"
      : "ระงับชั่วคราวเพื่อสำรองโควต้ารายงานผู้บริหาร";

  return {
    ...qStatus,
    todayStr,
    quotaGuard,
    upcomingWeeklyDates,
    unrecoveredMissedWeeklyDates,
    upcomingMonthlyDate,
    unrecoveredMissedMonthlyDate,
    remainingExecReportsCount,
    reservedForExecutive,
    quotaForMorningBrief,
    maxAffordableDispatches,
    sentMorningBriefDates,
    remainingCandidateDates,
    plannedMorningBriefDates,
    skippedCandidateDates,
    projectedMorningBriefUsage,
    projectedTotalMonthEndUsage,
    projectedEndMonthBuffer,
    weeksLeft,
    isTodayScheduled,
    isTodayAlreadySent,
    scheduleDesc,
  };
}

/**
 * Intelligent Morning Brief Pacing / Balancing Strategy
 * ตรวจสอบจากแผนจัดสรรโควต้ารายเดือนแบบ Deterministic ว่าวันนี้ (Asia/Bangkok) อยู่ในรอบส่งหรือไม่
 */
export async function shouldSendMorningBriefToday(
  targetDate?: Date | string,
  trackerOverride?: Record<string, any>
): Promise<{
  allowed: boolean;
  reason: string;
  allowedDays: number[];
  quotaInfo: MonthlyLineQuotaPlan | null;
}> {
  const todayStr = resolveBangkokDateStr(targetDate);
  const [yStr, mStr, dStr] = todayStr.split("-");
  const year = Number(yStr);
  const monthIndex = Number(mStr) - 1;
  const curDate = Number(dStr);
  const day = getUtcDayOfWeek(year, monthIndex, curDate);

  if (day < 1 || day > 4) {
    return {
      allowed: false,
      reason: "Morning Brief ส่งเฉพาะวันจันทร์ถึงพฤหัสบดี (วันศุกร์มีสรุปผู้บริหารรอบเย็นแทน)",
      allowedDays: [],
      quotaInfo: null,
    };
  }

  const plan = await computeMonthlyLineQuotaPlan({
    dateInput: todayStr,
    tracker: trackerOverride,
    evaluateTodayAsCandidate: true,
  });

  const dayNames: Record<number, string> = { 1: "จันทร์", 2: "อังคาร", 3: "พุธ", 4: "พฤหัสบดี" };
  const allowedDowsInPlan = Array.from(
    new Set(
      plan.plannedMorningBriefDates.map((dt) => {
        const [py, pm, pd] = dt.split("-").map(Number);
        return getUtcDayOfWeek(py, pm - 1, pd);
      })
    )
  ).sort((a, b) => a - b);

  const nextScheduled = plan.plannedMorningBriefDates.find((d) => d > todayStr);

  return {
    allowed: plan.isTodayScheduled,
    reason: plan.isTodayScheduled
      ? `โควต้าสมดุล (${plan.scheduleDesc})`
      : `ระบบเกลี่ยโควต้าสมดุลไม่ให้ยิงติดกันเกินโควต้า (${plan.scheduleDesc}${nextScheduled ? ` • รอบถัดไป: ${nextScheduled}` : ""})`,
    allowedDays: allowedDowsInPlan.length > 0 ? allowedDowsInPlan : [],
    quotaInfo: plan,
  };
}


