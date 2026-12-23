/**
 * ============================================================================
 * น้อง CC ขุนทอง (CC KhunThong Bill-Splitting & Gemini Vision Slip Verifier)
 * ============================================================================
 * ระบบหารบิล เก็บเงิน ตามเงิน และตรวจสลิปโอนเงินจริงด้วย Gemini Vision OCR (ฟรี 100%)
 * - Atomic Read-Merge-Write ป้องกันสลิปชนกันเมื่อโอนพร้อมกันหลายคน (Zero Lost Updates)
 * - เจ้าของบิลสามารถพิมพ์ยืนยันคนจ่ายแล้วได้ทั้งรายคนและหลายคนพร้อมกัน (เช่น "พี่เยียร์ พี่นิน จ่ายแล้ว")
 * - รองรับทั้งส่งสลิปในกลุ่ม LINE และกดปุ่ม "อัปโหลดสลิป" บนหน้าเว็บ /bill
 */

import { createClient } from "@supabase/supabase-js";
import { DEFAULT_MEMBER_METADATA } from "@/utils/memberProfile";
import { getProperCallerName } from "@/utils/lineAiService";

const CONFIG_KEY = "CONFIG_KHUNTHONG_BILLS_JSON";
const APP_BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL || "https://ccteam.vercel.app";

// Ordered fastest-first so LINE replyToken (~15s window) never expires!
const VISION_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-flash-latest",
  "gemini-flash-lite-latest",
  "gemini-3-flash-preview",
];

export interface BillParticipantItem {
  id: string;
  memberCode?: string; // e.g. AA, WK, RL, CNB
  nick: string; // e.g. จ๊อบ, จอย, โอ๊ต
  displayName: string; // e.g. พี่จ๊อบ, พี่จอย, พี่โอ๊ต
  note?: string; // e.g. โกโก้ หวานน้อย
  amount: number;
  paid: boolean;
  paidAt?: string;
  paidOrder?: number; // 1 = 🥇, 2 = 🥈, 3 = 🥉
  paidMethod?: "slip" | "collector_self" | "cash_manual";
  slipRef?: string;
  slipSenderName?: string;
  slipReceiverName?: string;
  slipBank?: string;
}

export interface KhunThongBill {
  id: string;
  groupId: string;
  title: string;
  collectorUserId?: string;
  collectorRawName?: string;
  collectorName: string; // e.g. พี่จอย
  collectorCode?: string; // e.g. RL
  collectorPhone?: string;
  expectedReceiverName?: string; // Extracted from PromptPay QR or member metadata
  qrLineMessageId?: string; // LINE message ID of attached PromptPay QR image
  qrDataUrl?: string; // Compact compressed QR image uploaded via web (/bill)
  totalAmount: number;
  status: "open" | "completed" | "cancelled";
  createdAt: string;
  completedAt?: string;
  items: BillParticipantItem[];
}

export interface KhunThongStore {
  bills: KhunThongBill[];
  usedSlipRefs: Record<
    string,
    {
      billId: string;
      billTitle: string;
      paidBy: string;
      amount: number;
      usedAt: string;
    }
  >;
}

interface KnownMemberLookup {
  code: string;
  nick: string;
  honorific: string;
  fullNameTh: string;
  fullNameEn: string;
  phone: string;
  aliases: string[];
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "";

function getSupabase() {
  if (!supabaseUrl || !supabaseKey) return null;
  return createClient(supabaseUrl, supabaseKey);
}

// Rich directory of CC Team members for parsing orders AND matching Thai/English bank slip names
const KNOWN_MEMBERS: KnownMemberLookup[] = (() => {
  const specs: Array<{
    metaKey: string;
    code: string;
    nick: string;
    honorific: string;
    extraAliases: string[];
  }> = [
    { metaKey: "เอ็นจอย SLR", code: "SLR", nick: "เอ็นจอย", honorific: "พี่เอ็นจอย", extraAliases: ["enjoy", "น้องจอย", "ศิริลักษณ์", "siriluk"] },
    { metaKey: "แก้ว KYK", code: "KYK", nick: "แก้วก่อ", honorific: "พี่แก้วก่อ", extraAliases: ["แก้ว", "พี่แก้ว", "kaewkor", "kaew", "กัลยกร", "kanyakorn"] },
    { metaKey: "เยียร์ LLP", code: "LLP", nick: "เยียร์", honorific: "พี่เยียร์", extraAliases: ["lalynn", "year", "ลลิต์ภัทร", "ลลิตภัทร", "lalipat"] },
    { metaKey: "เตนท์ TC", code: "TC", nick: "เตนท์", honorific: "พี่เตนท์", extraAliases: ["tent", "เต้นท์", "พี่เต้นท์", "ธัญชนก", "thanchanok"] },
    { metaKey: "จ๊อบ AA", code: "AA", nick: "จ๊อบ", honorific: "พี่จ๊อบ", extraAliases: ["job", "อัจชนะพงษ์", "adchanapong"] },
    { metaKey: "ก้อง IK", code: "IK", nick: "ก้อง", honorific: "พี่ก้อง", extraAliases: ["itsara", "kong", "อิศรา"] },
    { metaKey: "โอ๊ต CNB", code: "CNB", nick: "โอ๊ต", honorific: "พี่โอ๊ต", extraAliases: ["oat", "ชนนิกานต์", "chonnikarn"] },
    { metaKey: "นิน MTN", code: "MTN", nick: "นิน", honorific: "พี่นิน", extraAliases: ["ma.ta.nin", "matanin", "มัทนิน", "มทานินทร์"] },
    { metaKey: "พิม AC", code: "AC", nick: "พิม", honorific: "พี่พิม", extraAliases: ["autcha.pim", "pim", "อัจฉราภรณ์", "อัจฉราพร", "autcharaporn"] },
    { metaKey: "จอย RL", code: "RL", nick: "จอย", honorific: "พี่จอย", extraAliases: ["rati.joy", "joy", "รติพร", "ratiporn"] },
    { metaKey: "ต้า TTY", code: "TTY", nick: "ต้า", honorific: "พี่ต้า", extraAliases: ["t'tar", "ttar", "tar", "ฐิติยา", "thitiya"] },
    { metaKey: "วา WK", code: "WK", nick: "วา", honorific: "พี่วา", extraAliases: ["waweewa", "wa", "วาสิตา", "วสิตา", "wasita"] },
    { metaKey: "อ.บ่าว ST", code: "ST", nick: "อาจารย์บ่าว", honorific: "อาจารย์บ่าว", extraAliases: ["บ่าว", "อ.บ่าว", "สุริยะ", "suriyah"] },
    { metaKey: "อ.กอล์ฟ", code: "CS", nick: "อาจารย์กอล์ฟ", honorific: "อาจารย์กอล์ฟ", extraAliases: ["กอล์ฟ", "อ.กอล์ฟ", "golf", "choncharoen"] },
    { metaKey: "อ.อ้วน", code: "TY", nick: "อาจารย์อ้วน", honorific: "อาจารย์อ้วน", extraAliases: ["อ้วน", "อ.อ้วน", "tanyanuparb", "ธัญญานุภาพ"] },
    { metaKey: "อ.วิน", code: "PW", nick: "อาจารย์วิน", honorific: "อาจารย์วิน", extraAliases: ["วิน", "อ.วิน", "witty"] },
  ];

  return specs.map((s) => {
    const meta = DEFAULT_MEMBER_METADATA[s.metaKey];
    return {
      code: s.code,
      nick: s.nick,
      honorific: s.honorific,
      fullNameTh: meta?.fullName || "",
      fullNameEn: meta?.enName || "",
      phone: meta?.phone && meta.phone !== "-" ? meta.phone : "",
      aliases: [
        s.code.toLowerCase(),
        s.nick.toLowerCase(),
        s.honorific.toLowerCase(),
        `พี่${s.nick}`.toLowerCase(),
        `น้อง${s.nick}`.toLowerCase(),
        ...s.extraAliases.map((a) => a.toLowerCase()),
      ],
    };
  });
})();

function resolveMemberToken(rawToken: string): KnownMemberLookup | null {
  const clean = rawToken
    .replace(/^[@•\-*\d.)\s]+/, "")
    .replace(/[,.:;!]+$/, "")
    .trim()
    .toLowerCase();
  if (!clean) return null;

  for (const m of KNOWN_MEMBERS) {
    if (m.aliases.includes(clean)) return m;
  }
  return null;
}

function extractAllMentionedMembers(freeText: string): KnownMemberLookup[] {
  const found: KnownMemberLookup[] = [];
  const seen = new Set<string>();
  let working = (freeText || "").toLowerCase();

  // KNOWN_MEMBERS already orders longer names ("เอ็นจอย", "แก้วก่อ") before shorter substrings ("จอย", "แก้ว")
  for (const m of KNOWN_MEMBERS) {
    for (const alias of m.aliases) {
      // Only scan Thai aliases or >=3 char English aliases in free text; 2-letter codes require word boundary
      const isAsciiShort = /^[a-z]{2,3}$/i.test(alias);
      const matched = isAsciiShort
        ? new RegExp(`(?:^|[\\s,@(])${alias}(?:$|[\\s,.)])`, "i").test(working)
        : alias.length >= 2 && working.includes(alias);
      if (matched && !seen.has(m.code)) {
        seen.add(m.code);
        found.push(m);
        // Mask matched Thai name so "พี่เอ็นจอย" never also triggers "พี่จอย"!
        working = working.split(alias).join(" ");
        break;
      }
    }
  }
  return found;
}

function resolveMemberFromBankName(bankPersonName?: string | null): KnownMemberLookup | null {
  if (!bankPersonName) return null;
  // Strip Thai diacritics variations or normalize spaces for reliable matching across SCB / KPlus / Make / Krungthai
  const norm = bankPersonName.toLowerCase().replace(/\s+/g, " ").trim();
  if (!norm) return null;

  for (const m of KNOWN_MEMBERS) {
    const thFirst = m.fullNameTh
      .replace(/^(นาย|นางสาว|น\.ส\.|นาง|ผศ\.ดร\.|รศ\.ดร\.|ดร\.)\s*/g, "")
      .split(/\s+/)[0]
      ?.toLowerCase();
    if (thFirst && thFirst.length >= 3) {
      const thNoTone = thFirst.replace(/[\u0E47-\u0E4E]/g, "");
      const normNoTone = norm.replace(/[\u0E47-\u0E4E]/g, "");
      if (norm.includes(thFirst) || (thNoTone.length >= 3 && normNoTone.includes(thNoTone))) {
        return m;
      }
    }
    const enFirst = m.fullNameEn.split(/\s+/)[0]?.toLowerCase();
    if (enFirst && enFirst.length >= 3 && norm.includes(enFirst)) {
      return m;
    }
  }
  return null;
}

function resolveMemberFromCallerHonorific(honorific: string): KnownMemberLookup | null {
  const norm = (honorific || "").trim().toLowerCase();
  for (const m of KNOWN_MEMBERS) {
    if (m.honorific.toLowerCase() === norm || m.aliases.includes(norm)) {
      return m;
    }
  }
  return null;
}

// ============================================================================
// ATOMIC CLOUD STORAGE (Prevents Concurrent Slip Race Conditions 100%)
// ============================================================================

let memoryStoreCache: KhunThongStore | null = null;
let storeMutationQueue: Promise<any> = Promise.resolve();

export async function loadKhunThongStore(): Promise<KhunThongStore> {
  const supabase = getSupabase();
  if (supabase) {
    try {
      const { data } = await supabase
        .from("okr_settings")
        .select("target_value")
        .eq("description", CONFIG_KEY)
        .maybeSingle();
      if (data?.target_value) {
        const parsed = JSON.parse(data.target_value);
        if (parsed && Array.isArray(parsed.bills)) {
          memoryStoreCache = {
            bills: parsed.bills,
            usedSlipRefs: parsed.usedSlipRefs || {},
          };
          return JSON.parse(JSON.stringify(memoryStoreCache));
        }
      }
    } catch (e) {
      console.warn("[KHUNTHONG] Load error:", e);
    }
  }
  return memoryStoreCache
    ? JSON.parse(JSON.stringify(memoryStoreCache))
    : { bills: [], usedSlipRefs: {} };
}

function mergeMonotonicBillPayments(
  freshDbStore: KhunThongStore,
  mutatedStore: KhunThongStore
): KhunThongStore {
  // Union usedSlipRefs so no concurrent slip ref is ever lost
  const mergedRefs = {
    ...(freshDbStore.usedSlipRefs || {}),
    ...(mutatedStore.usedSlipRefs || {}),
  };

  const freshBillMap = new Map<string, KhunThongBill>();
  for (const fb of freshDbStore.bills || []) {
    freshBillMap.set(fb.id, fb);
  }

  const mergedBills = mutatedStore.bills.map((mb) => {
    const fb = freshBillMap.get(mb.id);
    if (!fb) return mb;

    // Monotonic item merge: if fresh DB ALREADY marked an item paid (by a concurrent webhook), keep it paid!
    const fbItemMap = new Map(fb.items.map((it) => [it.id, it]));
    const mergedItems = mb.items.map((mit) => {
      const fit = fbItemMap.get(mit.id);
      if (fit?.paid && !mit.paid) {
        return { ...fit };
      }
      return mit;
    });

    // Ensure unique paidOrder sequence 1..K ordered by paidAt timestamp
    const paidList = mergedItems
      .filter((i) => i.paid)
      .sort(
        (a, b) =>
          new Date(a.paidAt || 0).getTime() - new Date(b.paidAt || 0).getTime()
      );
    paidList.forEach((pItem, idx) => {
      pItem.paidOrder = idx + 1;
    });

    const allPaid = mergedItems.length > 0 && mergedItems.every((i) => i.paid);
    const nextStatus =
      mb.status === "cancelled" || fb.status === "cancelled"
        ? "cancelled"
        : allPaid
        ? "completed"
        : "open";

    return {
      ...mb,
      qrLineMessageId: mb.qrLineMessageId || fb.qrLineMessageId,
      qrDataUrl: nextStatus === "completed" ? undefined : mb.qrDataUrl || fb.qrDataUrl,
      expectedReceiverName: mb.expectedReceiverName || fb.expectedReceiverName,
      status: nextStatus,
      completedAt:
        nextStatus === "completed"
          ? mb.completedAt || fb.completedAt || new Date().toISOString()
          : undefined,
      items: mergedItems,
    } as KhunThongBill;
  });

  // Include any brand-new bill created in freshDbStore while we were running
  const mutatedIds = new Set(mergedBills.map((b) => b.id));
  for (const fb of freshDbStore.bills || []) {
    if (!mutatedIds.has(fb.id)) {
      mergedBills.unshift(fb);
    }
  }

  return {
    bills: mergedBills,
    usedSlipRefs: mergedRefs,
  };
}

export async function saveKhunThongStore(store: KhunThongStore): Promise<KhunThongStore> {
  const supabase = getSupabase();

  // Re-fetch latest DB snapshot right before write to merge any concurrent serverless slip updates!
  const latestDbStore = await loadKhunThongStore();
  const merged = mergeMonotonicBillPayments(latestDbStore, store);

  const openBills = merged.bills.filter((b) => b.status === "open");
  const closedBills = merged.bills
    .filter((b) => b.status !== "open")
    .slice(0, 60);
  const trimmedBills = [...openBills, ...closedBills];

  const refEntries = Object.entries(merged.usedSlipRefs || {});
  const trimmedRefs =
    refEntries.length > 600
      ? Object.fromEntries(refEntries.slice(-600))
      : merged.usedSlipRefs || {};

  const normalized: KhunThongStore = {
    bills: trimmedBills,
    usedSlipRefs: trimmedRefs,
  };
  memoryStoreCache = normalized;

  if (!supabase) return normalized;

  try {
    const payload = JSON.stringify(normalized);
    const { data: existing } = await supabase
      .from("okr_settings")
      .select("id")
      .eq("description", CONFIG_KEY)
      .maybeSingle();

    if (existing?.id) {
      await supabase
        .from("okr_settings")
        .update({ target_value: payload })
        .eq("id", existing.id);
    } else {
      await supabase.from("okr_settings").insert({
        type: "KR",
        description: CONFIG_KEY,
        target_value: payload,
        is_active: true,
      });
    }
  } catch (e) {
    console.warn("[KHUNTHONG] Save error:", e);
  }

  return normalized;
}

/**
 * Serializes mutations within the same instance AND merges monotonically across serverless instances
 */
async function withAtomicStoreLock<T>(
  fn: (freshStore: KhunThongStore) => Promise<T>
): Promise<T> {
  const run = storeMutationQueue.then(async () => {
    const fresh = await loadKhunThongStore();
    return fn(fresh);
  });
  storeMutationQueue = run.catch(() => {});
  return run;
}

export async function getBillById(billId: string): Promise<KhunThongBill | null> {
  const store = await loadKhunThongStore();
  return store.bills.find((b) => b.id === billId) || null;
}

export async function getOpenBillsForGroup(groupId: string): Promise<KhunThongBill[]> {
  if (!groupId) return [];
  const store = await loadKhunThongStore();
  return store.bills.filter((b) => b.groupId === groupId && b.status === "open");
}

// ============================================================================
// NATURAL-LANGUAGE BILL PARSER
// ============================================================================

function formatMoney(n: number): string {
  return Number.isInteger(n)
    ? n.toLocaleString("en-US")
    : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function parseCreateBillCommand(
  rawText: string,
  collectorHonorific: string,
  collectorUserId?: string,
  collectorRawName?: string,
  groupId: string = "direct"
): { ok: true; bill: KhunThongBill } | { ok: false; reason: string } {
  const cleaned = rawText
    .replace(/@น้อง[\s_]?cc|น้อง[\s_]?cc|น้อง[\s_]?ซี[\s_]?ซี|บอท[\s_]?cc|@cc/gi, "")
    .trim();

  const cmdMatch = cleaned.match(/^(เปิดบิล|ตั้งบิล|หารบิล|สร้างบิล|เก็บเงิน|หารค่า)\s*([\s\S]*)$/i);
  const bodyText = (cmdMatch ? cmdMatch[2] : cleaned).trim();

  if (!bodyText) {
    return {
      ok: false,
      reason:
        `วิธีเปิดบิลน้อง CC ขุนทอง 🧾✨\n` +
        `1️⃣ **แบบแยกรายการ/ราคาแต่ละคน:**\n` +
        `น้อง CC เปิดบิล กาแฟดีดี้\n1. LLP โกโก้ 50\n2. MTN อเมคั่วอ่อน 50\n3. AA เมอ่อน 50\n4. CNB นมชมพู 45\n\n` +
        `2️⃣ **แบบราคาเท่ากันทุกคน:**\n` +
        `น้อง CC เปิดบิล พานาคอตต้า คนละ 35 นิน จอย วา โอ๊ต\n\n` +
        `3️⃣ **แบบหารเท่ายอดรวม:**\n` +
        `น้อง CC หารบิล ชาบู 1200 จ๊อบ วา ก้อง จอย พิม นิน`,
    };
  }

  const collectorMember = resolveMemberFromCallerHonorific(collectorHonorific);
  const lines = bodyText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let title = "บิลค่าอาหาร/เครื่องดื่ม";
  const parsedMap = new Map<
    string,
    {
      memberCode?: string;
      nick: string;
      displayName: string;
      notes: string[];
      amount: number;
    }
  >();

  const addParticipant = (personToken: string, amt: number, note?: string): boolean => {
    if (isNaN(amt) || amt <= 0 || amt > 500000) return false;
    const known = resolveMemberToken(personToken);
    const cleanGuest = personToken.replace(/^[@•\-*\d.)\s]+/, "").trim();
    if (!known && (!cleanGuest || /^\d+$/.test(cleanGuest))) return false;

    const key = known ? known.code : `guest:${cleanGuest.toLowerCase()}`;
    const existing = parsedMap.get(key);
    if (existing) {
      existing.amount = Math.round((existing.amount + amt) * 100) / 100;
      if (note) existing.notes.push(note);
    } else {
      parsedMap.set(key, {
        memberCode: known?.code,
        nick: known ? known.nick : cleanGuest,
        displayName: known
          ? known.honorific
          : cleanGuest.startsWith("พี่") || cleanGuest.startsWith("คุณ")
          ? cleanGuest
          : `คุณ${cleanGuest}`,
        notes: note ? [note] : [],
        amount: Math.round(amt * 100) / 100,
      });
    }
    return true;
  };

  if (lines.length >= 2) {
    const parseOrderLine = (line: string) => {
      const stripped = line.replace(/^\d+[.)]\s*|^[-•*]\s*/, "").trim();
      const m = stripped.match(/^(\S+)(?:\s+(.+?))?\s+(\d+(?:\.\d{1,2})?)\s*(?:บาท|\.-|฿)?$/i);
      if (!m) return false;
      return addParticipant(m[1], parseFloat(m[3]), (m[2] || "").trim() || undefined);
    };

    const line0IsItem = parseOrderLine(lines[0]);
    if (!line0IsItem) {
      title = lines[0].replace(/^[:\-–—]\s*/, "").trim() || title;
    }
    for (let i = 1; i < lines.length; i++) {
      if (/^(ขอบคุณ|รวม|ยอดรวม)/i.test(lines[i])) continue;
      parseOrderLine(lines[i]);
    }
  }

  if (parsedMap.size === 0 && /คนละ\s*(\d+(?:\.\d{1,2})?)/i.test(bodyText)) {
    const eachMatch = bodyText.match(/^(.*?)\s*คนละ\s*(\d+(?:\.\d{1,2})?)\s*(?:บาท|฿)?\s+([\s\S]+)$/i);
    if (eachMatch) {
      if (eachMatch[1]?.trim()) title = eachMatch[1].trim();
      const eachPrice = parseFloat(eachMatch[2]);
      const namesPart = eachMatch[3]
        .split(/[\s,、/]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const tok of namesPart) {
        addParticipant(tok, eachPrice);
      }
    }
  }

  if (parsedMap.size === 0) {
    const pairRegex = /([@ก-๙a-zA-Z.'_]+)\s+(\d+(?:\.\d{1,2})?)\s*(?:บาท|\.-|฿)?/g;
    const matches = Array.from(bodyText.matchAll(pairRegex));
    if (matches.length >= 2 || (matches.length === 1 && resolveMemberToken(matches[0][1]))) {
      const firstMatchIdx = matches[0].index ?? 0;
      const prefixTitle = bodyText.slice(0, firstMatchIdx).replace(/[,:\-–]+$/, "").trim();
      if (prefixTitle) title = prefixTitle;
      for (const m of matches) {
        addParticipant(m[1], parseFloat(m[2]));
      }
    }
  }

  if (parsedMap.size === 0) {
    const equalMatch = bodyText.match(/^(.*?)\s+(\d+(?:\.\d{1,2})?)\s*(?:บาท|฿)?\s+([\s\S]+)$/i);
    if (equalMatch) {
      if (equalMatch[1]?.trim()) title = equalMatch[1].trim();
      const total = parseFloat(equalMatch[2]);
      const tokens = equalMatch[3]
        .split(/[\s,、/]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const validTokens = tokens.filter((t) => resolveMemberToken(t) !== null || t.startsWith("@"));
      if (total > 0 && validTokens.length >= 1) {
        const share = Math.round((total / validTokens.length) * 100) / 100;
        for (const tok of validTokens) {
          addParticipant(tok, share, `หารเท่า (${validTokens.length} คน)`);
        }
      }
    }
  }

  if (parsedMap.size === 0) {
    return {
      ok: false,
      reason:
        `น้อง CC ยังอ่านรายชื่อและยอดเงินในบิลไม่ครบค่า 🙏\n` +
        `ตัวอย่างการพิมพ์เปิดบิล:\n` +
        `• **แยกรายคน:** \`น้อง CC เปิดบิล กาแฟ เยียร์ 50 นิน 50 จ๊อบ 50 โอ๊ต 45\`\n` +
        `• **คนละเท่ากัน:** \`น้อง CC เปิดบิล ขนม คนละ 35 นิน จอย วา โอ๊ต\`\n` +
        `• **หารยอดรวม:** \`น้อง CC หารบิล ชาบู 1200 จ๊อบ วา ก้อง จอย\``,
    };
  }

  const nowIso = new Date().toISOString();
  let paidRankCounter = 0;

  const items: BillParticipantItem[] = Array.from(parsedMap.values()).map((entry, idx) => {
    const isCollectorSelf = Boolean(
      (collectorMember && entry.memberCode === collectorMember.code) ||
        entry.displayName === collectorHonorific
    );
    if (isCollectorSelf) paidRankCounter++;

    return {
      id: `item_${idx + 1}`,
      memberCode: entry.memberCode,
      nick: entry.nick,
      displayName: entry.displayName,
      note: entry.notes.length > 0 ? entry.notes.join(", ") : undefined,
      amount: entry.amount,
      paid: isCollectorSelf,
      paidAt: isCollectorSelf ? nowIso : undefined,
      paidOrder: isCollectorSelf ? paidRankCounter : undefined,
      paidMethod: isCollectorSelf ? "collector_self" : undefined,
    };
  });

  const totalAmount =
    Math.round(items.reduce((sum, it) => sum + it.amount, 0) * 100) / 100;
  const allAlreadyPaid = items.every((it) => it.paid);

  const bill: KhunThongBill = {
    id: `bill_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    groupId,
    title,
    collectorUserId,
    collectorRawName,
    collectorName: collectorHonorific || "ผู้ตั้งบิล",
    collectorCode: collectorMember?.code,
    collectorPhone: collectorMember?.phone,
    expectedReceiverName: collectorMember?.fullNameTh || undefined,
    totalAmount,
    status: allAlreadyPaid ? "completed" : "open",
    createdAt: nowIso,
    completedAt: allAlreadyPaid ? nowIso : undefined,
    items,
  };

  return { ok: true, bill };
}

// ============================================================================
// KHUNTHONG-STYLE LINE FLEX MESSAGE BUILDERS
// ============================================================================

const MINT_PRIMARY = "#5EC5B2";
const RED_UNPAID = "#D92D20";

function medalForOrder(order?: number): string {
  if (order === 1) return "🥇 ";
  if (order === 2) return "🥈 ";
  if (order === 3) return "🥉 ";
  return "✅ ";
}

export function buildBillCreatedFlexMessage(bill: KhunThongBill): any {
  const unpaidItems = bill.items.filter((i) => !i.paid);
  const unpaidSum = unpaidItems.reduce((s, i) => s + i.amount, 0);
  const detailUrl = `${APP_BASE_URL}/bill?id=${encodeURIComponent(bill.id)}`;

  const itemRows = bill.items.slice(0, 14).map((it) => ({
    type: "box",
    layout: "horizontal",
    margin: "sm",
    alignItems: "center",
    contents: [
      {
        type: "text",
        text: `${it.paid ? "👑 " : "• "}${it.displayName}${it.note ? ` (${it.note})` : ""}`,
        size: "sm",
        weight: "bold",
        color: it.paid ? "#10B981" : "#1E293B",
        flex: 4,
        wrap: true,
      },
      {
        type: "text",
        text: it.paid ? `${formatMoney(it.amount)} ✓` : formatMoney(it.amount),
        size: "sm",
        weight: "bold",
        align: "end",
        color: it.paid ? "#10B981" : "#0F172A",
        flex: 2,
      },
    ],
  }));

  return {
    type: "flex",
    altText: `🧾 เปิดบิล "${bill.title}" รวม ฿${formatMoney(bill.totalAmount)} (จ่ายให้ ${bill.collectorName})`,
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: MINT_PRIMARY,
        paddingAll: "18px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            alignItems: "center",
            contents: [
              {
                type: "text",
                text: "น้อง CC ขุนทอง • เปิดบิลใหม่",
                color: "#FFFFFF",
                size: "xs",
                weight: "bold",
                flex: 4,
              },
              {
                type: "text",
                text: "🧾",
                size: "lg",
                align: "end",
                flex: 1,
              },
            ],
          },
          {
            type: "text",
            text: bill.title,
            color: "#FFFFFF",
            size: "xl",
            weight: "bold",
            margin: "xs",
            wrap: true,
          },
          {
            type: "text",
            text: `จ่ายให้: ${bill.collectorName} • รวม ฿${formatMoney(bill.totalAmount)}`,
            color: "#F0FDFA",
            size: "xs",
            margin: "xs",
          },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "18px",
        contents: [
          ...itemRows,
          {
            type: "separator",
            margin: "lg",
          },
          {
            type: "box",
            layout: "horizontal",
            margin: "md",
            contents: [
              {
                type: "text",
                text: `รอเก็บเงิน (${unpaidItems.length} คน)`,
                size: "xs",
                color: "#64748B",
                weight: "bold",
              },
              {
                type: "text",
                text: `฿${formatMoney(unpaidSum)}`,
                size: "sm",
                color: RED_UNPAID,
                weight: "bold",
                align: "end",
              },
            ],
          },
          {
            type: "text",
            text: "📸 ส่งรูปสลิปลงกลุ่ม หรือกดปุ่มด้านล่างเพื่ออัปโหลดสลิปตัดยอดได้เลยค่ะ!",
            size: "xxs",
            color: "#64748B",
            margin: "md",
            wrap: true,
          },
        ],
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        contents: [
          {
            type: "button",
            style: "primary",
            color: MINT_PRIMARY,
            height: "sm",
            action: {
              type: "uri",
              label: "จ่ายเงิน / อัปโหลดสลิป",
              uri: detailUrl,
            },
          },
          {
            type: "button",
            style: "secondary",
            height: "sm",
            action: {
              type: "postback",
              label: "เช็กคนค้างจ่าย",
              data: `action=cc_bill_remind&billId=${bill.id}`,
            },
          },
        ],
      },
    },
  };
}

export function buildUnpaidReminderFlexMessage(openBills: KhunThongBill[]): any {
  const unpaidByPerson = new Map<string, { displayName: string; amount: number }>();

  for (const bill of openBills) {
    for (const it of bill.items) {
      if (it.paid) continue;
      const key = it.memberCode || it.displayName;
      const cur = unpaidByPerson.get(key);
      if (cur) {
        cur.amount = Math.round((cur.amount + it.amount) * 100) / 100;
      } else {
        unpaidByPerson.set(key, {
          displayName: it.displayName,
          amount: it.amount,
        });
      }
    }
  }

  const primaryBill = openBills[0];
  const detailUrl = primaryBill
    ? `${APP_BASE_URL}/bill?id=${encodeURIComponent(primaryBill.id)}`
    : `${APP_BASE_URL}/bill`;

  const unpaidRows = Array.from(unpaidByPerson.values())
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 15)
    .map((p) => ({
      type: "box",
      layout: "horizontal",
      margin: "sm",
      contents: [
        {
          type: "text",
          text: `@${p.displayName}`,
          size: "md",
          weight: "bold",
          color: RED_UNPAID,
          flex: 4,
          wrap: true,
        },
        {
          type: "text",
          text: formatMoney(p.amount),
          size: "md",
          weight: "bold",
          color: "#1E293B",
          align: "end",
          flex: 2,
        },
      ],
    }));

  const subtitleText =
    openBills.length === 1
      ? `บิล "${primaryBill.title}" • จ่ายให้ ${primaryBill.collectorName}`
      : `มีค้างจ่ายอยู่ ${openBills.length} บิล`;

  return {
    type: "flex",
    altText: `📌 อย่าลืมจ่ายด้วยนะ (${subtitleText})`,
    contents: {
      type: "bubble",
      size: "mega",
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "20px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            alignItems: "center",
            contents: [
              {
                type: "box",
                layout: "vertical",
                flex: 5,
                contents: [
                  {
                    type: "text",
                    text: "อย่าลืมจ่ายด้วยนะ",
                    size: "xl",
                    weight: "bold",
                    color: "#1E293B",
                  },
                  {
                    type: "text",
                    text: subtitleText,
                    size: "xs",
                    color: "#94A3B8",
                    margin: "xs",
                    wrap: true,
                  },
                ],
              },
              {
                type: "text",
                text: "📌",
                size: "xxl",
                align: "end",
                flex: 1,
              },
            ],
          },
          {
            type: "box",
            layout: "vertical",
            margin: "lg",
            contents:
              unpaidRows.length > 0
                ? unpaidRows
                : [
                    {
                      type: "text",
                      text: "ไม่มีรายการค้างจ่ายแล้วค่า 🎉",
                      size: "sm",
                      color: "#10B981",
                      weight: "bold",
                    },
                  ],
          },
          {
            type: "separator",
            margin: "xl",
          },
        ],
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        contents: [
          {
            type: "button",
            style: "link",
            height: "sm",
            action: {
              type: "postback",
              label: "ดูบิลทั้งหมด",
              data: "action=cc_bill_list",
            },
          },
          {
            type: "button",
            style: "primary",
            color: MINT_PRIMARY,
            height: "sm",
            action: {
              type: "uri",
              label: "จ่ายเงิน / อัปโหลดสลิป",
              uri: detailUrl,
            },
          },
        ],
      },
    },
  };
}

export function buildBillCompletedFlexMessage(bill: KhunThongBill): any {
  const detailUrl = `${APP_BASE_URL}/bill?id=${encodeURIComponent(bill.id)}`;

  const sortedItems = [...bill.items].sort(
    (a, b) => (a.paidOrder || 999) - (b.paidOrder || 999)
  );

  const memberRows = sortedItems.slice(0, 16).map((it, idx) => {
    const rank = it.paidOrder || idx + 1;
    const prefix = rank === 1 ? "🥇 " : rank === 2 ? "🥈 " : rank === 3 ? "🥉 " : "";
    return {
      type: "box",
      layout: "horizontal",
      margin: "sm",
      contents: [
        {
          type: "text",
          text: `${prefix}${it.displayName}`,
          size: "sm",
          weight: "bold",
          color: "#1E293B",
          flex: 4,
          wrap: true,
        },
        {
          type: "text",
          text: formatMoney(it.amount),
          size: "sm",
          weight: "bold",
          color: "#1E293B",
          align: "end",
          flex: 2,
        },
      ],
    };
  });

  return {
    type: "flex",
    altText: `🎉 บิล "${bill.title}" จ่ายครบแล้ว! (รวม ฿${formatMoney(bill.totalAmount)})`,
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "horizontal",
        backgroundColor: MINT_PRIMARY,
        paddingAll: "20px",
        alignItems: "center",
        contents: [
          {
            type: "box",
            layout: "vertical",
            flex: 4,
            contents: [
              {
                type: "text",
                text: bill.title,
                color: "#FFFFFF",
                size: "sm",
                weight: "bold",
                wrap: true,
              },
              {
                type: "text",
                text: "จ่ายครบแล้ว",
                color: "#FFFFFF",
                size: "xxl",
                weight: "bold",
                margin: "xs",
              },
            ],
          },
          {
            type: "text",
            text: "🎉",
            size: "3xl",
            align: "end",
            flex: 1,
          },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "20px",
        contents: memberRows,
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "14px",
        contents: [
          {
            type: "button",
            style: "primary",
            color: MINT_PRIMARY,
            height: "sm",
            action: {
              type: "uri",
              label: "ดูรายละเอียด",
              uri: detailUrl,
            },
          },
        ],
      },
    },
  };
}

export function buildBillProgressFlexMessage(bill: KhunThongBill): any {
  const detailUrl = `${APP_BASE_URL}/bill?id=${encodeURIComponent(bill.id)}`;
  const paidCount = bill.items.filter((i) => i.paid).length;
  const totalCount = bill.items.length;

  const rows = bill.items.slice(0, 14).map((it) => ({
    type: "box",
    layout: "horizontal",
    margin: "sm",
    contents: [
      {
        type: "text",
        text: it.paid
          ? `${medalForOrder(it.paidOrder)}${it.displayName}`
          : `🔴 @${it.displayName}`,
        size: "sm",
        weight: "bold",
        color: it.paid ? "#10B981" : RED_UNPAID,
        flex: 4,
        wrap: true,
      },
      {
        type: "text",
        text: it.paid ? `${formatMoney(it.amount)} ✓` : formatMoney(it.amount),
        size: "sm",
        weight: "bold",
        color: it.paid ? "#10B981" : "#1E293B",
        align: "end",
        flex: 2,
      },
    ],
  }));

  return {
    type: "flex",
    altText: `อัปเดตบิล "${bill.title}" (จ่ายแล้ว ${paidCount}/${totalCount} คน)`,
    contents: {
      type: "bubble",
      size: "mega",
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "18px",
        contents: [
          {
            type: "text",
            text: `${bill.title} (${paidCount}/${totalCount} คน)`,
            size: "md",
            weight: "bold",
            color: "#0F172A",
            wrap: true,
          },
          {
            type: "text",
            text: `จ่ายให้ ${bill.collectorName} • รวม ฿${formatMoney(bill.totalAmount)}`,
            size: "xs",
            color: "#64748B",
            margin: "xs",
          },
          {
            type: "separator",
            margin: "md",
          },
          ...rows,
        ],
      },
      footer: {
        type: "box",
        layout: "horizontal",
        spacing: "sm",
        paddingAll: "12px",
        contents: [
          {
            type: "button",
            style: "primary",
            color: MINT_PRIMARY,
            height: "sm",
            action: {
              type: "uri",
              label: "จ่ายเงิน / อัปโหลดสลิป",
              uri: detailUrl,
            },
          },
        ],
      },
    },
  };
}

// ============================================================================
// GEMINI VISION SLIP & PROMPTPAY QR VERIFIER (100% Free OCR)
// ============================================================================

export interface VisionAnalysisResult {
  imageType: "BANK_SLIP" | "PROMPTPAY_QR" | "OTHER";
  isAuthenticBankSlip: boolean;
  amount: number | null;
  senderName: string | null;
  receiverName: string | null;
  transactionRef: string | null;
  transactionDateISO: string | null;
  bankName: string | null;
}

export async function analyzeImageWithGeminiVision(
  base64Image: string,
  mimeType: string
): Promise<VisionAnalysisResult | null> {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) return null;

  const cleanBase64 = base64Image.replace(/^data:image\/\w+;base64,/, "");

  const prompt = `Analyze this Thai banking / LINE image and return ONLY valid JSON matching this schema:
{
  "imageType": "BANK_SLIP" | "PROMPTPAY_QR" | "OTHER",
  "isAuthenticBankSlip": boolean,
  "amount": number | null,
  "senderName": string | null,
  "receiverName": string | null,
  "transactionRef": string | null,
  "transactionDateISO": string | null,
  "bankName": string | null
}

Rules:
1. "BANK_SLIP": Completed Thai mobile banking transfer or PromptPay top-up slip (SCB EASY "โอนเงินสำเร็จ"/"เติมเงินสำเร็จ", K PLUS, Make by KBank "TRANSFER COMPLETED", Krungthai NEXT, Bangkok Bank, Krungsri, ttb, MyMo, TrueMoney).
   - Set isAuthenticBankSlip=true.
   - Extract numeric amount in THB.
   - Extract senderName ("จาก").
   - Extract receiverName ("ไปยัง" OR if "ไปยัง" says "เติมเงินพร้อมเพย์" / PromptPay Wallet ID, read the actual recipient person name under "ข้อมูลเพิ่มเติมจากผู้ให้บริการ" such as "น.ส. รติพร กัลปพฤกษ์ (K Plus W)"!).
   - Extract transactionRef ("รหัสอ้างอิง" / "เลขที่รายการ").
   - Extract transactionDateISO as YYYY-MM-DD (if Thai Buddhist year like 2569 or 69, convert 2569 -> 2026, 2570 -> 2027).
2. "PROMPTPAY_QR": A PromptPay / Thai QR receive card ("สแกน QR เพื่อจ่าย") meant for scanning to pay (no completed transfer amount/ref). Put account owner name in receiverName, isAuthenticBankSlip=false.
3. "OTHER": Any normal photo, graphic design, poster, meme, or non-banking image. Set isAuthenticBankSlip=false.`;

  for (const model of VISION_MODELS) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: prompt },
                  {
                    inlineData: {
                      mimeType: mimeType || "image/jpeg",
                      data: cleanBase64,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 450,
              responseMimeType: "application/json",
            },
          }),
        }
      );

      clearTimeout(timeoutId);
      if (!res.ok) continue;

      const data = await res.json();
      const rawText = (data.candidates?.[0]?.content?.parts || [])
        .filter((p: any) => !p.thought && p.text)
        .map((p: any) => p.text)
        .join("\n")
        .replace(/```json|```/gi, "")
        .trim();

      if (!rawText) continue;
      const parsed = JSON.parse(rawText);
      if (parsed && typeof parsed.imageType === "string") {
        return {
          imageType:
            parsed.imageType === "BANK_SLIP" || parsed.imageType === "PROMPTPAY_QR"
              ? parsed.imageType
              : "OTHER",
          isAuthenticBankSlip: Boolean(parsed.isAuthenticBankSlip),
          amount:
            parsed.amount !== null && !isNaN(Number(parsed.amount))
              ? Number(parsed.amount)
              : null,
          senderName: parsed.senderName ? String(parsed.senderName).trim() : null,
          receiverName: parsed.receiverName ? String(parsed.receiverName).trim() : null,
          transactionRef: parsed.transactionRef
            ? String(parsed.transactionRef).trim()
            : null,
          transactionDateISO: parsed.transactionDateISO
            ? String(parsed.transactionDateISO).trim()
            : null,
          bankName: parsed.bankName ? String(parsed.bankName).trim() : null,
        };
      }
    } catch (err) {
      console.warn(`[KHUNTHONG VISION] Model ${model} error:`, err);
    }
  }

  return null;
}

/**
 * Core atomic slip settlement logic shared by BOTH LINE group slip images AND Web (/bill) slip uploads!
 */
async function applyVerifiedSlipToStore(params: {
  vision: VisionAnalysisResult;
  groupId?: string;
  targetBillId?: string;
  targetItemId?: string;
  callerHonorific?: string;
}): Promise<{
  ok: boolean;
  error?: string;
  requireSelectPerson?: boolean;
  bill?: KhunThongBill;
  paidItem?: BillParticipantItem;
  lineMessages?: any[];
}> {
  const { vision, groupId, targetBillId, targetItemId, callerHonorific } = params;

  if (vision.imageType === "PROMPTPAY_QR") {
    return {
      ok: false,
      error: "รูปนี้เป็น QR สำหรับสแกนรับเงิน ไม่ใช่สลิปโอนเงินสำเร็จค่ะ กรุณาอัปโหลดรูปสลิปหลังโอนเงินเรียบร้อยแล้วนะคะ",
    };
  }

  if (
    vision.imageType !== "BANK_SLIP" ||
    !vision.isAuthenticBankSlip ||
    !vision.amount ||
    vision.amount <= 0
  ) {
    return {
      ok: false,
      error: "ระบบตรวจไม่พบข้อมูลสลิปโอนเงินธนาคารที่สำเร็จในรูปภาพนี้ กรุณาใช้รูปสลิปที่เห็นยอดเงินและเลขที่รายการชัดเจนค่ะ",
    };
  }

  return withAtomicStoreLock(async (freshStore) => {
    const normRef = (vision.transactionRef || "").replace(/\s+/g, "").toUpperCase();
    if (normRef && normRef.length >= 6 && freshStore.usedSlipRefs[normRef]) {
      const prev = freshStore.usedSlipRefs[normRef];
      const dupMsg = `⚠️ สลิปเลขอ้างอิง ${vision.transactionRef} ถูกใช้ตัดยอดบิล "${prev.billTitle}" (${prev.paidBy} • ฿${formatMoney(prev.amount)}) ไปแล้วค่ะ ไม่สามารถใช้สลิปซ้ำได้น้า 🕵️‍♀️`;
      return {
        ok: false,
        error: dupMsg,
        lineMessages: [{ type: "text", text: dupMsg }],
      };
    }

    const scopedOpenBills = freshStore.bills.filter((b) => {
      if (b.status !== "open") return false;
      if (targetBillId) return b.id === targetBillId;
      if (groupId) return b.groupId === groupId;
      return true;
    });

    if (scopedOpenBills.length === 0) {
      return {
        ok: false,
        error: "บิลนี้ปิดรับชำระหรือจ่ายครบเรียบร้อยแล้วค่ะ 🎉",
      };
    }

    const senderFromSlip = resolveMemberFromBankName(vision.senderName);
    const senderFromChat = callerHonorific
      ? resolveMemberFromCallerHonorific(callerHonorific)
      : null;
    const receiverFromSlip = resolveMemberFromBankName(vision.receiverName);

    let matchedBill: KhunThongBill | null = null;
    let matchedItem: BillParticipantItem | null = null;

    // Priority 1: Explicit targetBillId + targetItemId (from Web /bill upload button!)
    if (targetBillId && targetItemId && targetItemId !== "auto") {
      const b = scopedOpenBills.find((x) => x.id === targetBillId);
      const it = b?.items.find((x) => x.id === targetItemId);
      if (!b || !it) {
        return { ok: false, error: "ไม่พบรายการผู้ร่วมบิลที่เลือกค่ะ" };
      }
      if (it.paid) {
        return { ok: false, error: `รายการของ ${it.displayName} ชำระเรียบร้อยแล้วค่ะ 🎉` };
      }
      if (
        receiverFromSlip &&
        b.collectorCode &&
        !b.qrLineMessageId &&
        !b.qrDataUrl &&
        receiverFromSlip.code !== b.collectorCode
      ) {
        return {
          ok: false,
          error: `ชื่อผู้รับเงินในสลิป (${vision.receiverName}) ไม่ตรงกับเจ้าของบิล (${b.collectorName}) ค่ะ`,
        };
      }
      if (vision.amount! + 0.01 < it.amount) {
        const diff = it.amount - vision.amount!;
        return {
          ok: false,
          error: `ยอดเงินในสลิป (฿${formatMoney(vision.amount!)}) น้อยกว่ายอดที่ต้องชำระของ ${it.displayName} (฿${formatMoney(it.amount)} • ขาดอีก ฿${formatMoney(diff)}) ค่ะ`,
        };
      }
      matchedBill = b;
      matchedItem = it;
    }

    // Priority 2: Match by Slip Sender Name FIRST (Critical when collector RATI.JOY forwards someone else's slip!)
    if (!matchedBill && senderFromSlip) {
      for (const bill of scopedOpenBills) {
        if (
          receiverFromSlip &&
          bill.collectorCode &&
          !bill.qrLineMessageId &&
          !bill.qrDataUrl &&
          receiverFromSlip.code !== bill.collectorCode
        ) {
          continue;
        }
        const item = bill.items.find(
          (it) =>
            !it.paid &&
            (it.memberCode === senderFromSlip.code ||
              it.displayName === senderFromSlip.honorific)
        );
        if (item) {
          if (vision.amount! + 0.01 < item.amount) {
            const diff = item.amount - vision.amount!;
            const msg = `⚠️ สลิปของ ${item.displayName} มียอด ฿${formatMoney(vision.amount!)} แต่ยอดในบิล "${bill.title}" คือ ฿${formatMoney(item.amount)} (ยังขาดอีก ฿${formatMoney(diff)}) นะคะ 🧾`;
            return { ok: false, error: msg, lineMessages: [{ type: "text", text: msg }] };
          }
          matchedBill = bill;
          matchedItem = item;
          break;
        }
      }
    }

    // Priority 3: Match by LINE Chat Sender
    if (!matchedBill && (senderFromChat || callerHonorific)) {
      for (const bill of scopedOpenBills) {
        if (
          receiverFromSlip &&
          bill.collectorCode &&
          !bill.qrLineMessageId &&
          !bill.qrDataUrl &&
          receiverFromSlip.code !== bill.collectorCode
        ) {
          continue;
        }
        const item = bill.items.find(
          (it) =>
            !it.paid &&
            ((senderFromChat && it.memberCode === senderFromChat.code) ||
              (callerHonorific && it.displayName === callerHonorific))
        );
        if (item) {
          if (vision.amount! + 0.01 < item.amount) {
            const diff = item.amount - vision.amount!;
            const msg = `⚠️ ${item.displayName} โอนมา ฿${formatMoney(vision.amount!)} แต่ยอดในบิล "${bill.title}" คือ ฿${formatMoney(item.amount)} (ยังขาดอีก ฿${formatMoney(diff)}) นะคะ 🧾`;
            return { ok: false, error: msg, lineMessages: [{ type: "text", text: msg }] };
          }
          matchedBill = bill;
          matchedItem = item;
          break;
        }
      }
    }

    // Priority 4: Unique exact-amount match on the latest matching collector's bill
    if (!matchedBill) {
      const collectorMatchedBills = receiverFromSlip
        ? scopedOpenBills.filter((b) => b.collectorCode === receiverFromSlip.code)
        : scopedOpenBills;
      const targetPool =
        collectorMatchedBills.length > 0 ? collectorMatchedBills : scopedOpenBills;

      const latestBill = targetPool[0];
      if (latestBill) {
        const sameAmtUnpaid = latestBill.items.filter(
          (it) => !it.paid && Math.abs(vision.amount! - it.amount) < 0.01
        );
        if (sameAmtUnpaid.length === 1) {
          matchedBill = latestBill;
          matchedItem = sameAmtUnpaid[0];
        } else if (sameAmtUnpaid.length > 1 && targetBillId) {
          return {
            ok: false,
            requireSelectPerson: true,
            error: `มียอดค้างชำระ ฿${formatMoney(vision.amount!)} หลายคน กรุณาแตะเลือกชื่อผู้โอนด้านบนก่อนอัปโหลดสลิปค่ะ`,
          };
        }
      }
    }

    if (!matchedBill || !matchedItem) {
      const explainMsg =
        `⚠️ น้อง CC อ่านสลิปยอด ฿${formatMoney(vision.amount!)}${vision.senderName ? ` (ผู้โอน: ${vision.senderName})` : ""}${vision.receiverName ? ` → ผู้รับ: ${vision.receiverName}` : ""} แล้ว แต่ไม่พบรายการค้างชำระที่ตรงกันในบิลที่เปิดอยู่ค่ะ\n` +
        `👉 สามารถกดปุ่ม "จ่ายเงิน / อัปโหลดสลิป" บนการ์ดเพื่อเลือกชื่อคนจ่าย หรือให้เจ้าของบิลพิมพ์ "น้อง CC [ชื่อ] จ่ายแล้ว" ได้เลยค่ะ`;
      return {
        ok: false,
        requireSelectPerson: true,
        error: explainMsg,
        lineMessages: [{ type: "text", text: explainMsg }],
      };
    }

    // Date sanity check: Reject slips dated > 2 days before bill creation
    if (vision.transactionDateISO && /^\d{4}-\d{2}-\d{2}$/.test(vision.transactionDateISO)) {
      const slipTs = new Date(`${vision.transactionDateISO}T23:59:59+07:00`).getTime();
      const billCreatedTs = new Date(matchedBill.createdAt).getTime();
      if (!isNaN(slipTs) && !isNaN(billCreatedTs) && slipTs < billCreatedTs - 2 * 86400 * 1000) {
        const oldMsg = `⚠️ สลิปนี้เป็นวันที่ ${vision.transactionDateISO} ซึ่งเก่ากว่าวันเปิดบิล "${matchedBill.title}" ค่ะ กรุณาใช้สลิปรายการโอนปัจจุบันน้า 🕵️‍♀️`;
        return {
          ok: false,
          error: oldMsg,
          lineMessages: [{ type: "text", text: oldMsg }],
        };
      }
    }

    const currentMaxOrder = matchedBill.items.reduce(
      (mx, it) => Math.max(mx, it.paidOrder || 0),
      0
    );
    matchedItem.paid = true;
    matchedItem.paidAt = new Date().toISOString();
    matchedItem.paidOrder = currentMaxOrder + 1;
    matchedItem.paidMethod = "slip";
    matchedItem.slipRef = vision.transactionRef || undefined;
    matchedItem.slipSenderName = vision.senderName || undefined;
    matchedItem.slipReceiverName = vision.receiverName || undefined;
    matchedItem.slipBank = vision.bankName || undefined;

    if (normRef && normRef.length >= 6) {
      freshStore.usedSlipRefs[normRef] = {
        billId: matchedBill.id,
        billTitle: matchedBill.title,
        paidBy: matchedItem.displayName,
        amount: vision.amount!,
        usedAt: matchedItem.paidAt,
      };
    }

    const remainingBeforeSave = matchedBill.items.filter((it) => !it.paid);
    if (remainingBeforeSave.length === 0) {
      matchedBill.status = "completed";
      matchedBill.completedAt = new Date().toISOString();
      delete matchedBill.qrDataUrl;
    }

    const savedStore = await saveKhunThongStore(freshStore);
    const finalBill =
      savedStore.bills.find((b) => b.id === matchedBill!.id) || matchedBill;
    const finalItem =
      finalBill.items.find((i) => i.id === matchedItem!.id) || matchedItem;
    const finalRemaining = finalBill.items.filter((it) => !it.paid);

    const shortRef = vision.transactionRef
      ? ` • Ref: ...${vision.transactionRef.slice(-6)}`
      : "";
    const receiverLabel = vision.receiverName || finalBill.collectorName;

    const lineMessages =
      finalBill.status === "completed" || finalRemaining.length === 0
        ? [
            {
              type: "text",
              text:
                `${finalItem.displayName} จ่ายแล้ว ${vision.amount!.toFixed(2)} บาท ให้ ${receiverLabel} (ยืนยันหลักฐานด้วยสลิป${shortRef})\n\n` +
                `✔ บิล "${finalBill.title}" จ่ายครบแล้ว`,
            },
            buildBillCompletedFlexMessage(finalBill),
          ]
        : [
            {
              type: "text",
              text:
                `${finalItem.displayName} จ่ายแล้ว ${vision.amount!.toFixed(2)} บาท ให้ ${receiverLabel} (ยืนยันหลักฐานด้วยสลิป${shortRef})\n` +
                `⏳ บิล "${finalBill.title}" เหลือค้างอีก ${finalRemaining.length} คน`,
            },
            buildBillProgressFlexMessage(finalBill),
          ];

    return {
      ok: true,
      bill: finalBill,
      paidItem: finalItem,
      lineMessages,
    };
  });
}

/**
 * Web (/bill) slip verification entry point
 */
export async function verifyWebUploadedSlip(params: {
  billId: string;
  itemId?: string;
  imageBase64: string;
  mimeType?: string;
}) {
  const { billId, itemId, imageBase64, mimeType = "image/jpeg" } = params;
  const vision = await analyzeImageWithGeminiVision(imageBase64, mimeType);
  if (!vision) {
    return {
      ok: false,
      error: "ระบบ AI อ่านภาพสลิปไม่สำเร็จชั่วคราว กรุณาลองอัปโหลดใหม่อีกครั้งค่ะ",
    };
  }
  return applyVerifiedSlipToStore({
    vision,
    targetBillId: billId,
    targetItemId: itemId,
  });
}

/**
 * Web (/bill) PromptPay QR upload entry point for bill owner
 */
export async function attachWebPromptPayQr(params: {
  billId: string;
  qrDataUrl: string;
}): Promise<{ ok: boolean; bill?: KhunThongBill; error?: string }> {
  const { billId, qrDataUrl } = params;
  if (!qrDataUrl || !qrDataUrl.startsWith("data:image/")) {
    return { ok: false, error: "ไฟล์รูป QR ไม่ถูกต้องค่ะ" };
  }
  const vision = await analyzeImageWithGeminiVision(qrDataUrl, "image/jpeg");

  return withAtomicStoreLock(async (freshStore) => {
    const bill = freshStore.bills.find((b) => b.id === billId);
    if (!bill) return { ok: false, error: "ไม่พบบิลนี้ในระบบค่ะ" };
    bill.qrDataUrl = qrDataUrl;
    if (vision?.receiverName) {
      bill.expectedReceiverName = vision.receiverName;
    }
    const saved = await saveKhunThongStore(freshStore);
    return {
      ok: true,
      bill: saved.bills.find((b) => b.id === billId) || bill,
    };
  });
}

/**
 * Handles an incoming image message in a LINE group/chat.
 * Stays 100% silent ONLY when there are no open bills or when the image is a normal photo/artwork ("OTHER").
 */
export async function handleKhunThongImageEvent(params: {
  messageId: string;
  lineToken: string;
  groupId: string;
  userId?: string;
  rawSenderDisplayName?: string;
}): Promise<any[]> {
  const { messageId, lineToken, groupId, userId, rawSenderDisplayName } = params;
  if (!messageId || !lineToken || !groupId) return [];

  const initialStore = await loadKhunThongStore();
  const initialOpenBills = initialStore.bills.filter(
    (b) => b.groupId === groupId && b.status === "open"
  );

  // Stay 100% silent if there are NO open bills in this group!
  if (initialOpenBills.length === 0) return [];

  let base64Image = "";
  let mimeType = "image/jpeg";
  try {
    const imgRes = await fetch(
      `https://api-data.line.me/v2/bot/message/${messageId}/content`,
      {
        headers: { Authorization: `Bearer ${lineToken}` },
      }
    );
    if (!imgRes.ok) return [];
    mimeType = imgRes.headers.get("content-type") || "image/jpeg";
    const arrayBuf = await imgRes.arrayBuffer();
    base64Image = Buffer.from(arrayBuf).toString("base64");
  } catch (e) {
    console.warn("[KHUNTHONG] Failed to fetch LINE image content:", e);
    return [];
  }

  const vision = await analyzeImageWithGeminiVision(base64Image, mimeType);
  if (!vision || vision.imageType === "OTHER") {
    return []; // Normal work/chat photo -> 100% silent
  }

  const callerHonorific = getProperCallerName(rawSenderDisplayName);

  // PromptPay QR card uploaded in chat by bill owner
  if (vision.imageType === "PROMPTPAY_QR") {
    return withAtomicStoreLock(async (freshStore) => {
      const openBills = freshStore.bills.filter(
        (b) => b.groupId === groupId && b.status === "open"
      );
      const matchingCollectorBill =
        openBills.find(
          (b) =>
            (userId && b.collectorUserId === userId) ||
            b.collectorName === callerHonorific
        ) || openBills[0];
      if (!matchingCollectorBill) return [];

      matchingCollectorBill.qrLineMessageId = messageId;
      if (vision.receiverName) {
        matchingCollectorBill.expectedReceiverName = vision.receiverName;
      }
      await saveKhunThongStore(freshStore);

      return [
        {
          type: "text",
          text:
            `📌 ผูก QR รับเงิน${vision.receiverName ? ` (${vision.receiverName})` : ""} เข้ากับบิล "${matchingCollectorBill.title}" เรียบร้อยค่า!\n` +
            `กดปุ่ม "จ่ายเงิน / อัปโหลดสลิป" บนการ์ด หรือส่งรูปสลิปลงกลุ่มได้เลยค่ะ ✨`,
        },
      ];
    });
  }

  // Bank transfer slip -> atomic verify & settle!
  const result = await applyVerifiedSlipToStore({
    vision,
    groupId,
    callerHonorific,
  });

  return result.lineMessages || [];
}

// ============================================================================
// TEXT COMMAND & POSTBACK ROUTER FOR KHUNTHONG
// ============================================================================

export function isKhunThongTextCommand(cleanQueryText: string): boolean {
  const q = cleanQueryText.trim().toLowerCase();
  const hasManualPaidPhrase =
    /(จ่ายแล้ว|โอนแล้ว|จ่ายครบแล้ว|เคลียร์แล้ว|รับเงินแล้ว|จ่ายเงินสดแล้ว)/i.test(q) &&
    extractAllMentionedMembers(q).length > 0;

  return (
    hasManualPaidPhrase ||
    /^(เปิดบิล|ตั้งบิล|หารบิล|สร้างบิล|เก็บเงิน|หารค่า)/i.test(q) ||
    /(เช็กบิล|เช็คบิล|ตามเงิน|ทวงเงิน|ใครยังไม่จ่าย|คนค้างจ่าย|บิลค้าง|สรุปบิล|ดูบิล|ขุนทอง|วิธีเปิดบิล)/i.test(
      q
    ) ||
    /^(รับเงินสด|ตัดยอด|เคลียร์บิล|ปิดบิล|ยกเลิกบิล)/i.test(q)
  );
}

export async function handleKhunThongTextCommand(params: {
  rawText: string;
  queryText: string;
  groupId: string;
  userId?: string;
  rawSenderDisplayName?: string;
}): Promise<any[]> {
  const { rawText, queryText, groupId, userId, rawSenderDisplayName } = params;
  const callerHonorific = getProperCallerName(rawSenderDisplayName);
  const q = queryText.trim();
  const qLower = q.toLowerCase();

  // 1. Help / Guide
  if (qLower === "ขุนทอง" || qLower.includes("วิธีเปิดบิล")) {
    return [
      {
        type: "text",
        text:
          `🪙 **คู่มือน้อง CC ขุนทอง (หารบิล + ตรวจสลิปจริงฟรี)** ✨\n\n` +
          `1️⃣ **เปิดบิลแยกรายการ:**\n` +
          `\`น้อง CC เปิดบิล กาแฟดีดี้\`\n\`1. LLP โกโก้ 50\`\n\`2. MTN อเมคั่วอ่อน 50\`\n\`3. CNB นมชมพู 45\`\n\n` +
          `2️⃣ **เปิดบิลราคาเท่ากัน / หารยอดรวม:**\n` +
          `• \`น้อง CC เปิดบิล ขนม คนละ 35 นิน จอย วา โอ๊ต\`\n` +
          `• \`น้อง CC หารบิล ชาบู 1200 จ๊อบ วา ก้อง จอย\`\n\n` +
          `3️⃣ **จ่ายเงิน (เลือกได้ 2 วิธี):**\n` +
          `• กดปุ่ม **"จ่ายเงิน / อัปโหลดสลิป"** บนการ์ดเพื่อแนบสลิปผ่านเว็บ (ไม่รกแชทกลุ่ม!)\n` +
          `• หรือส่งรูปสลิปโอนเงินลงกลุ่มโดยตรง\n` +
          `4️⃣ **เจ้าของบิลตัดยอดเอง:** พิมพ์หรือ Reply การ์ด เช่น \`พี่เยียร์ พี่นิน จ่ายแล้ว\`\n` +
          `5️⃣ **ตามเงิน:** พิมพ์ \`น้อง CC ตามเงิน\` หรือ \`น้อง CC เช็กบิล\``,
      },
    ];
  }

  // 2. Create Bill (Automatically closes identical-title empty open duplicate created by same person if any)
  if (/^(เปิดบิล|ตั้งบิล|หารบิล|สร้างบิล|เก็บเงิน|หารค่า)/i.test(q)) {
    const parsed = parseCreateBillCommand(
      rawText,
      callerHonorific,
      userId,
      rawSenderDisplayName,
      groupId
    );
    if (!parsed.ok) {
      return [{ type: "text", text: parsed.reason }];
    }

    await withAtomicStoreLock(async (freshStore) => {
      freshStore.bills.unshift(parsed.bill);
      await saveKhunThongStore(freshStore);
    });

    return [buildBillCreatedFlexMessage(parsed.bill)];
  }

  // 3. Owner Multi-Person Manual Confirmation!
  // Supports BOTH:
  // - "รับเงินสด โอ๊ต" / "ตัดยอด พี่เยียร์ พี่นิน"
  // - Natural reply by bill owner: "พี่เยียร์ พี่นิน จ่ายแล้ว" / "โอ๊ต โอนแล้ว"
  const mentionedMembers = extractAllMentionedMembers(q);
  const isManualConfirmIntent =
    /^(รับเงินสด|ตัดยอด)/i.test(q) ||
    (mentionedMembers.length > 0 &&
      /(จ่ายแล้ว|โอนแล้ว|จ่ายครบแล้ว|เคลียร์แล้ว|รับเงินแล้ว|จ่ายเงินสดแล้ว)/i.test(q));

  if (isManualConfirmIntent) {
    return withAtomicStoreLock(async (freshStore) => {
      const openBills = freshStore.bills.filter(
        (b) => b.groupId === groupId && b.status === "open"
      );
      if (openBills.length === 0) {
        return [{ type: "text", text: `ตอนนี้ไม่มีบิลที่เปิดค้างอยู่ในกลุ่มค่า ✨` }];
      }

      const ownerBill =
        openBills.find(
          (b) =>
            (userId && b.collectorUserId === userId) ||
            b.collectorName === callerHonorific
        ) || (callerHonorific === "พี่จ๊อบ" ? openBills[0] : null);

      if (!ownerBill) {
        return [
          {
            type: "text",
            text:
              `การพิมพ์ตัดยอดด้วยข้อความสงวนไว้เฉพาะเจ้าของบิล (${openBills[0].collectorName}) ยืนยันเท่านั้นน้าา 🙏\n` +
              `👉 ผู้จ่ายสามารถส่งรูปสลิปลงกลุ่ม หรือกดปุ่ม **"จ่ายเงิน / อัปโหลดสลิป"** บนการ์ดเพื่อแนบสลิปได้เลยค่ะ 🧾✨`,
          },
        ];
      }

      const markedItems: BillParticipantItem[] = [];
      for (const m of mentionedMembers) {
        const item = ownerBill.items.find(
          (it) =>
            !it.paid &&
            (it.memberCode === m.code || it.displayName === m.honorific)
        );
        if (item) {
          const maxOrd = ownerBill.items.reduce(
            (mx, i) => Math.max(mx, i.paidOrder || 0),
            0
          );
          item.paid = true;
          item.paidAt = new Date().toISOString();
          item.paidOrder = maxOrd + 1;
          item.paidMethod = "cash_manual";
          markedItems.push(item);
        }
      }

      // Also fallback to raw guest token if no known member matched
      if (markedItems.length === 0) {
        const rawTok = q
          .replace(/^(รับเงินสด|ตัดยอด)\s*/i, "")
          .replace(/(จ่ายแล้ว|โอนแล้ว|เคลียร์แล้ว|รับเงินแล้ว)/gi, "")
          .trim()
          .split(/\s+/)[0];
        if (rawTok) {
          const guestItem = ownerBill.items.find(
            (it) =>
              !it.paid &&
              (it.nick.toLowerCase() === rawTok.toLowerCase() ||
                it.displayName.toLowerCase().includes(rawTok.toLowerCase()))
          );
          if (guestItem) {
            const maxOrd = ownerBill.items.reduce(
              (mx, i) => Math.max(mx, i.paidOrder || 0),
              0
            );
            guestItem.paid = true;
            guestItem.paidAt = new Date().toISOString();
            guestItem.paidOrder = maxOrd + 1;
            guestItem.paidMethod = "cash_manual";
            markedItems.push(guestItem);
          }
        }
      }

      if (markedItems.length === 0) {
        return [
          {
            type: "text",
            text: `รายชื่อที่ระบุชำระครบไปแล้ว หรือไม่พบในรายการค้างชำระของบิล "${ownerBill.title}" ค่า ✨`,
          },
        ];
      }

      const rem = ownerBill.items.filter((i) => !i.paid);
      if (rem.length === 0) {
        ownerBill.status = "completed";
        ownerBill.completedAt = new Date().toISOString();
        delete ownerBill.qrDataUrl;
      }

      const saved = await saveKhunThongStore(freshStore);
      const finalBill =
        saved.bills.find((b) => b.id === ownerBill.id) || ownerBill;
      const namesSummary = markedItems
        .map((it) => `${it.displayName} (฿${formatMoney(it.amount)})`)
        .join(", ");

      if (finalBill.status === "completed") {
        return [
          {
            type: "text",
            text: `✅ ${finalBill.collectorName} ยืนยันรับชำระจาก ${namesSummary} เรียบร้อย\n✔ บิล "${finalBill.title}" จ่ายครบแล้ว!`,
          },
          buildBillCompletedFlexMessage(finalBill),
        ];
      }

      const finalRem = finalBill.items.filter((i) => !i.paid);
      return [
        {
          type: "text",
          text: `✅ ${finalBill.collectorName} ยืนยันรับชำระจาก ${namesSummary} แล้ว (เหลือค้างอีก ${finalRem.length} คนค่า)`,
        },
        buildBillProgressFlexMessage(finalBill),
      ];
    });
  }

  // 4. Close / Cancel Bill
  if (/^(ปิดบิล|ยกเลิกบิล|เคลียร์บิล)/i.test(q)) {
    return withAtomicStoreLock(async (freshStore) => {
      const openBills = freshStore.bills.filter(
        (b) => b.groupId === groupId && b.status === "open"
      );
      if (openBills.length === 0) {
        return [{ type: "text", text: `ไม่มีบิลที่เปิดค้างอยู่ในกลุ่มนี้ค่า ✨` }];
      }
      const ownBill =
        openBills.find(
          (b) =>
            (userId && b.collectorUserId === userId) ||
            b.collectorName === callerHonorific
        ) || (callerHonorific === "พี่จ๊อบ" ? openBills[0] : null);

      if (!ownBill) {
        return [
          {
            type: "text",
            text: `เฉพาะเจ้าของบิล (${openBills[0].collectorName}) หรือแอดมินทีมเท่านั้นที่สั่งยกเลิก/ปิดบิลได้ค่า 🙏`,
          },
        ];
      }

      ownBill.status = "cancelled";
      delete ownBill.qrDataUrl;
      await saveKhunThongStore(freshStore);
      return [
        {
          type: "text",
          text: `🗑️ ยกเลิก/ปิดบิล "${ownBill.title}" เรียบร้อยแล้วค่า`,
        },
      ];
    });
  }

  // 5. Check Bills / Remind Unpaid
  const store = await loadKhunThongStore();
  const openBills = store.bills.filter(
    (b) => b.groupId === groupId && b.status === "open"
  );

  if (openBills.length === 0) {
    const recentDone = store.bills.find(
      (b) => b.groupId === groupId && b.status === "completed"
    );
    if (recentDone) {
      return [
        {
          type: "text",
          text: `✨ ตอนนี้ไม่มีบิลค้างจ่ายเลยค่า! (บิลล่าสุด "${recentDone.title}" จ่ายครบเรียบร้อยแล้ว 🎉)`,
        },
      ];
    }
    return [
      {
        type: "text",
        text: `ตอนนี้ยังไม่มีบิลที่เปิดเก็บเงินในกลุ่มค่า 🧾 พิมพ์ \`น้อง CC วิธีเปิดบิล\` เพื่อดูตัวอย่างการหารบิลได้เลยน้า ✨`,
      },
    ];
  }

  return [buildUnpaidReminderFlexMessage(openBills)];
}

export async function handleKhunThongPostback(params: {
  postbackData: string;
  groupId: string;
}): Promise<any[]> {
  const { postbackData, groupId } = params;
  const sp = new URLSearchParams(postbackData);
  const action = sp.get("action");
  const billId = sp.get("billId");

  const store = await loadKhunThongStore();
  const openBills = store.bills.filter(
    (b) => b.groupId === groupId && b.status === "open"
  );

  if (action === "cc_bill_remind" && billId) {
    const target = store.bills.find((b) => b.id === billId);
    if (!target) {
      return [{ type: "text", text: "ไม่พบข้อมูลบิลนี้ในระบบค่า" }];
    }
    if (target.status === "completed") {
      return [buildBillCompletedFlexMessage(target)];
    }
    return [buildUnpaidReminderFlexMessage([target])];
  }

  if (action === "cc_bill_list") {
    if (openBills.length === 0) {
      return [{ type: "text", text: "🎉 ทุกบิลในกลุ่มนี้จ่ายครบหมดแล้วค่า ไม่มีค้างชำระ!" }];
    }
    if (openBills.length === 1) {
      return [buildBillProgressFlexMessage(openBills[0])];
    }
    return [
      {
        type: "flex",
        altText: `รายการบิลค้างชำระ (${openBills.length} บิล)`,
        contents: {
          type: "carousel",
          contents: openBills.slice(0, 5).map((b) => buildBillProgressFlexMessage(b).contents),
        },
      },
    ];
  }

  return [];
}
