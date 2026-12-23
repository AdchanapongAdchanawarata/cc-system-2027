/**
 * ============================================================================
 * น้อง CC ขุนทอง (CC KhunThong Bill-Splitting & Gemini Vision Slip Verifier)
 * ============================================================================
 * ระบบหารบิล เก็บเงิน ตามเงิน และตรวจสลิปโอนเงินจริงด้วย Gemini Vision OCR (ฟรี 100%)
 * - ตอบกลับด้วย LINE Reply Token (เสียโควต้า Push รายเดือน = 0 ข้อความ!)
 * - การ์ด LINE Flex Message สไตล์ขุนทอง ("เปิดบิล", "อย่าลืมจ่ายด้วยนะ 📌", "จ่ายครบแล้ว 🎉")
 * - ป้องกันสลิปซ้ำด้วย Transaction Reference Registry และตรวจยอดเงิน/ผู้โอน/ผู้รับจริง
 */

import { createClient } from "@supabase/supabase-js";
import { DEFAULT_MEMBER_METADATA } from "@/utils/memberProfile";
import { getProperCallerName, LINE_DISPLAY_TO_HONORIFIC } from "@/utils/lineAiService";

const CONFIG_KEY = "CONFIG_KHUNTHONG_BILLS_JSON";
const APP_BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL || "https://cc-system-2027.vercel.app";

const VISION_MODELS = [
  "gemini-2.5-flash",
  "gemini-flash-latest",
  "gemini-3-flash-preview",
  "gemini-2.5-flash-lite",
  "gemini-flash-lite-latest",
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

// Build rich directory of CC Team members for parsing orders AND matching bank slip names
const KNOWN_MEMBERS: KnownMemberLookup[] = (() => {
  const specs: Array<{
    metaKey: string;
    code: string;
    nick: string;
    honorific: string;
    extraAliases: string[];
  }> = [
    { metaKey: "เอ็นจอย SLR", code: "SLR", nick: "เอ็นจอย", honorific: "พี่เอ็นจอย", extraAliases: ["enjoy", "น้องจอย", "ศิริลักษณ์", "siriluk"] },
    { metaKey: "แก้ว KYK", code: "KYK", nick: "แก้วก่อ", honorific: "พี่แก้วก่อ", extraAliases: ["แก้ว", "kaewkor", "kaew", "กัลยกร", "kanyakorn"] },
    { metaKey: "เยียร์ LLP", code: "LLP", nick: "เยียร์", honorific: "พี่เยียร์", extraAliases: ["lalynn", "year", "ลลิต์ภัทร", "ลลิตภัทร", "lalipat"] },
    { metaKey: "เตนท์ TC", code: "TC", nick: "เตนท์", honorific: "พี่เตนท์", extraAliases: ["tent", "เต้นท์", "ธัญชนก", "thanchanok"] },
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
        ...s.extraAliases.map((a) => a.toLowerCase()),
      ],
    };
  });
})();

function resolveMemberToken(rawToken: string): KnownMemberLookup | null {
  const clean = rawToken
    .replace(/^[@•\-*\d.)\s]+/, "")
    .trim()
    .toLowerCase();
  if (!clean) return null;

  // Exact match first (prioritizes SLR / เอ็นจอย over จอย, WK / วา over substring)
  for (const m of KNOWN_MEMBERS) {
    if (m.aliases.includes(clean)) return m;
  }
  return null;
}

function resolveMemberFromBankName(bankPersonName?: string | null): KnownMemberLookup | null {
  if (!bankPersonName) return null;
  const norm = bankPersonName.toLowerCase().replace(/\s+/g, " ").trim();
  if (!norm) return null;

  for (const m of KNOWN_MEMBERS) {
    // Check Thai first name (strip นาย / นางสาว / น.ส.)
    const thFirst = m.fullNameTh
      .replace(/^(นาย|นางสาว|น\.ส\.|นาง|ผศ\.ดร\.|รศ\.ดร\.|ดร\.)\s*/g, "")
      .split(/\s+/)[0]
      ?.toLowerCase();
    if (thFirst && thFirst.length >= 3 && norm.includes(thFirst)) {
      return m;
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
// CLOUD STORAGE (Supabase okr_settings: CONFIG_KHUNTHONG_BILLS_JSON)
// ============================================================================

let memoryStoreCache: KhunThongStore | null = null;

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
          return memoryStoreCache;
        }
      }
    } catch (e) {
      console.warn("[KHUNTHONG] Load error:", e);
    }
  }
  return memoryStoreCache || { bills: [], usedSlipRefs: {} };
}

export async function saveKhunThongStore(store: KhunThongStore): Promise<void> {
  // Trim historical closed bills beyond 80 and slip refs beyond 600 to keep payload ultra-fast
  const openBills = store.bills.filter((b) => b.status === "open");
  const closedBills = store.bills
    .filter((b) => b.status !== "open")
    .slice(0, 60);
  const trimmedBills = [...openBills, ...closedBills];

  const refEntries = Object.entries(store.usedSlipRefs || {});
  const trimmedRefs =
    refEntries.length > 600
      ? Object.fromEntries(refEntries.slice(-600))
      : store.usedSlipRefs || {};

  const normalized: KhunThongStore = {
    bills: trimmedBills,
    usedSlipRefs: trimmedRefs,
  };
  memoryStoreCache = normalized;

  const supabase = getSupabase();
  if (!supabase) return;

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
// NATURAL-LANGUAGE BILL PARSER (Itemized, Per-Person, & Equal Split)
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
  // Strip bot trigger & command prefix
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

  const addParticipant = (
    personToken: string,
    amt: number,
    note?: string
  ): boolean => {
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

  // CASE A: Multi-line itemized order (e.g. Line 1 = Title, Lines 2..N = "1. LLP โกโก้ หวานน้อย 50")
  if (lines.length >= 2) {
    const parseOrderLine = (line: string) => {
      // Remove leading numbering like "1." or "1)" or "-"
      const stripped = line.replace(/^\d+[.)]\s*|^[-•*]\s*/, "").trim();
      // Match trailing price like "50" or "50.-" or "50 บาท"
      const m = stripped.match(/^(\S+)(?:\s+(.+?))?\s+(\d+(?:\.\d{1,2})?)\s*(?:บาท|\.-|฿)?$/i);
      if (!m) return false;
      const who = m[1];
      const menuNote = (m[2] || "").trim();
      const price = parseFloat(m[3]);
      return addParticipant(who, price, menuNote || undefined);
    };

    // Check if line 0 is a title or already an item line
    const line0IsItem = parseOrderLine(lines[0]);
    if (!line0IsItem) {
      title = lines[0].replace(/^[:\-–—]\s*/, "").trim() || title;
    }
    for (let i = 1; i < lines.length; i++) {
      if (/^(ขอบคุณ|รวม|ยอดรวม)/i.test(lines[i])) continue;
      parseOrderLine(lines[i]);
    }
  }

  // CASE B: "คนละ <price>" pattern (e.g. "พานาคอตต้า คนละ 35 นิน จอย วา โอ๊ต")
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

  // CASE C: Single-line pairs (e.g. "กาแฟ เยียร์ 50, นิน 50, จ๊อบ 50, โอ๊ต 45")
  if (parsedMap.size === 0) {
    // Check if there are multiple "<name> <number>" pairs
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

  // CASE D: Equal Split of Total ("หารบิล ชาบู 1200 จ๊อบ วา ก้อง จอย พิม นิน")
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

const MINT_PRIMARY = "#5EC5B2"; // Iconic KhunThong Mint-Teal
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
            text: "📸 โอนแล้วส่งรูปสลิปลงกลุ่มได้เลย น้อง CC ตรวจสลิปตัดยอดให้อัตโนมัติค่ะ!",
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
              label: "จ่ายเงิน / ดูรายละเอียดบิล",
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

/**
 * Matches KhunThong's iconic "อย่าลืมจ่ายด้วยนะ 📌" Card (Image 5)
 */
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
              label: "จ่ายเงิน",
              uri: detailUrl,
            },
          },
        ],
      },
    },
  };
}

/**
 * Matches KhunThong's iconic "จ่ายครบแล้ว 🎉" Mint-Teal Card (Image 4)
 */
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
              label: "จ่ายเงิน / ดูบิล",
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

interface VisionAnalysisResult {
  imageType: "BANK_SLIP" | "PROMPTPAY_QR" | "OTHER";
  isAuthenticBankSlip: boolean;
  amount: number | null;
  senderName: string | null;
  receiverName: string | null;
  transactionRef: string | null;
  transactionDateISO: string | null; // YYYY-MM-DD if readable
  bankName: string | null;
}

async function analyzeImageWithGeminiVision(
  base64Image: string,
  mimeType: string
): Promise<VisionAnalysisResult | null> {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) return null;

  const prompt = `Analyze this image from a Thai LINE group chat and return ONLY valid JSON (no markdown fences) matching this exact schema:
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

Classification rules:
1. "BANK_SLIP": ONLY if this is an actual completed Thai mobile banking transfer receipt/slip (e.g. K PLUS, SCB EASY, Krungthai NEXT, Bangkok Bank, Krungsri, ttb, MyMo, Make by KBank, TrueMoney) showing transfer completed, sender, receiver, amount, and reference/transaction ID. Set isAuthenticBankSlip=true, extract exact numeric amount in THB, senderName, receiverName, transactionRef (เลขที่รายการ / รหัสอ้างอิง), transactionDateISO in YYYY-MM-DD (convert Thai Buddhist year 2569/2570 by subtracting 543, e.g. 2569 -> 2026), and bankName.
2. "PROMPTPAY_QR": If this is a PromptPay / Thai QR Payment receive card ("สแกน QR เพื่อจ่าย") meant for others to scan and pay (NOT a completed transfer slip). Extract the account owner name into receiverName, set isAuthenticBankSlip=false.
3. "OTHER": Any other photo, graphic design artwork, poster, meme, screenshot, or chat image. Set isAuthenticBankSlip=false.`;

  for (const model of VISION_MODELS) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 14000);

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
                      data: base64Image,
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
 * Handles an incoming image message in a LINE group/chat.
 * Returns empty array (`[]`) if there is no open bill or if the image is a normal non-slip photo!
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

  const store = await loadKhunThongStore();
  const openBills = store.bills.filter(
    (b) => b.groupId === groupId && b.status === "open"
  );

  // CRITICAL RULE: Stay 100% silent on images if there are NO open bills in this group!
  if (openBills.length === 0) return [];

  // Download image from LINE Content API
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
    // Normal photo / work graphic -> 100% silent!
    return [];
  }

  const callerHonorific = getProperCallerName(rawSenderDisplayName);
  const senderMemberFromChat = resolveMemberFromCallerHonorific(callerHonorific);

  // CASE 1: PromptPay QR To Pay (Uploaded by Bill Collector!)
  if (vision.imageType === "PROMPTPAY_QR") {
    const matchingCollectorBill = openBills.find(
      (b) =>
        (userId && b.collectorUserId === userId) ||
        b.collectorName === callerHonorific
    );
    if (!matchingCollectorBill) return [];

    matchingCollectorBill.qrLineMessageId = messageId;
    if (vision.receiverName) {
      matchingCollectorBill.expectedReceiverName = vision.receiverName;
    }
    await saveKhunThongStore(store);

    return [
      {
        type: "text",
        text:
          `📌 ผูก QR รับเงิน${vision.receiverName ? ` (${vision.receiverName})` : ""} เข้ากับบิล "${matchingCollectorBill.title}" เรียบร้อยค่า!\n` +
          `พี่ๆ สแกนจ่ายแล้วส่งรูปสลิปลงกลุ่มได้เลย น้อง CC ตรวจสลิปตัดยอดให้อัตโนมัติค่ะ ✨`,
      },
    ];
  }

  // CASE 2: Completed Bank Transfer Slip ("BANK_SLIP")
  if (!vision.isAuthenticBankSlip || !vision.amount || vision.amount <= 0) {
    return [];
  }

  // 2.1 Anti-Replay / Duplicate Slip Check
  const normRef = (vision.transactionRef || "")
    .replace(/\s+/g, "")
    .toUpperCase();
  if (normRef && normRef.length >= 6 && store.usedSlipRefs[normRef]) {
    const prev = store.usedSlipRefs[normRef];
    return [
      {
        type: "text",
        text: `⚠️ สลิปเลขอ้างอิง ${vision.transactionRef} เคยใช้ตัดยอดบิล "${prev.billTitle}" (${prev.paidBy} • ฿${formatMoney(prev.amount)}) ไปแล้วนะคะ ส่งสลิปซ้ำไม่ได้น้า 🕵️‍♀️✨`,
      },
    ];
  }

  // 2.2 Resolve who is paying (from LINE sender OR bank slip senderName)
  const senderMemberFromSlip = resolveMemberFromBankName(vision.senderName);
  const candidateCodes = new Set<string>();
  const candidateNames = new Set<string>();

  if (senderMemberFromChat) {
    candidateCodes.add(senderMemberFromChat.code);
    candidateNames.add(senderMemberFromChat.honorific);
  }
  if (senderMemberFromSlip) {
    candidateCodes.add(senderMemberFromSlip.code);
    candidateNames.add(senderMemberFromSlip.honorific);
  }
  if (callerHonorific) candidateNames.add(callerHonorific);

  const receiverMemberFromSlip = resolveMemberFromBankName(vision.receiverName);

  // Search open bills for matching unpaid item(s)
  let matchedBill: KhunThongBill | null = null;
  let matchedItem: BillParticipantItem | null = null;

  for (const bill of openBills) {
    // Optional receiver sanity check: If slip receiver clearly identifies a DIFFERENT CC member than bill collector (and no custom shop QR was used)
    if (
      receiverMemberFromSlip &&
      bill.collectorCode &&
      !bill.qrLineMessageId &&
      receiverMemberFromSlip.code !== bill.collectorCode
    ) {
      continue;
    }

    // Find unpaid item matching payer identity & exact/covering amount
    const personItems = bill.items.filter(
      (it) =>
        !it.paid &&
        ((it.memberCode && candidateCodes.has(it.memberCode)) ||
          candidateNames.has(it.displayName))
    );

    const exactItem = personItems.find(
      (it) => Math.abs(vision.amount! - it.amount) <= 0.5 || vision.amount! >= it.amount
    );
    if (exactItem) {
      matchedBill = bill;
      matchedItem = exactItem;
      break;
    }
  }

  // Fallback: If payer sent a slip where exact amount matches a single unique unpaid person on the latest bill (and sender name wasn't readable)
  if (!matchedBill && openBills.length === 1) {
    const onlyBill = openBills[0];
    const sameAmountUnpaid = onlyBill.items.filter(
      (it) => !it.paid && Math.abs(vision.amount! - it.amount) < 0.01
    );
    if (sameAmountUnpaid.length === 1 && !senderMemberFromSlip) {
      matchedBill = onlyBill;
      matchedItem = sameAmountUnpaid[0];
    }
  }

  if (!matchedBill || !matchedItem) {
    // Check if the sender DOES owe money on an open bill, but paid LESS than required!
    for (const bill of openBills) {
      const underpaidItem = bill.items.find(
        (it) =>
          !it.paid &&
          ((it.memberCode && candidateCodes.has(it.memberCode)) ||
            candidateNames.has(it.displayName))
      );
      if (underpaidItem && vision.amount < underpaidItem.amount) {
        const diff = underpaidItem.amount - vision.amount;
        return [
          {
            type: "text",
            text: `⚠️ ${underpaidItem.displayName} โอนมา ฿${formatMoney(vision.amount)} แต่ยอดในบิล "${bill.title}" คือ ฿${formatMoney(underpaidItem.amount)} (ยังขาดอีก ฿${formatMoney(diff)}) นะคะ 🧾`,
          },
        ];
      }
    }
    return [];
  }

  // Date sanity check: Reject slips clearly dated more than 2 days BEFORE bill creation
  if (vision.transactionDateISO && /^\d{4}-\d{2}-\d{2}$/.test(vision.transactionDateISO)) {
    const slipTs = new Date(`${vision.transactionDateISO}T23:59:59+07:00`).getTime();
    const billCreatedTs = new Date(matchedBill.createdAt).getTime();
    if (!isNaN(slipTs) && !isNaN(billCreatedTs) && slipTs < billCreatedTs - 2 * 86400 * 1000) {
      return [
        {
          type: "text",
          text: `⚠️ สลิปนี้เป็นวันที่ ${vision.transactionDateISO} ซึ่งเก่ากว่าวันเปิดบิล "${matchedBill.title}" นะคะ กรุณาใช้สลิปรายการโอนปัจจุบันน้า 🕵️‍♀️`,
        },
      ];
    }
  }

  // Mark item PAID!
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
    store.usedSlipRefs[normRef] = {
      billId: matchedBill.id,
      billTitle: matchedBill.title,
      paidBy: matchedItem.displayName,
      amount: vision.amount,
      usedAt: matchedItem.paidAt,
    };
  }

  const remainingUnpaid = matchedBill.items.filter((it) => !it.paid);
  if (remainingUnpaid.length === 0) {
    matchedBill.status = "completed";
    matchedBill.completedAt = new Date().toISOString();
  }

  await saveKhunThongStore(store);

  const shortRef = vision.transactionRef
    ? ` • Ref: ...${vision.transactionRef.slice(-6)}`
    : "";
  const receiverLabel = vision.receiverName || matchedBill.collectorName;

  if (matchedBill.status === "completed") {
    return [
      {
        type: "text",
        text:
          `${matchedItem.displayName} จ่ายแล้ว ${vision.amount.toFixed(2)} บาท ให้ ${receiverLabel} (ยืนยันหลักฐานด้วยสลิป${shortRef})\n\n` +
          `✔ บิล "${matchedBill.title}" จ่ายครบแล้ว`,
      },
      buildBillCompletedFlexMessage(matchedBill),
    ];
  }

  return [
    {
      type: "text",
      text:
        `${matchedItem.displayName} จ่ายแล้ว ${vision.amount.toFixed(2)} บาท ให้ ${receiverLabel} (ยืนยันหลักฐานด้วยสลิป${shortRef})\n` +
        `⏳ บิล "${matchedBill.title}" เหลือค้างอีก ${remainingUnpaid.length} คน`,
    },
    buildBillProgressFlexMessage(matchedBill),
  ];
}

// ============================================================================
// TEXT COMMAND & POSTBACK ROUTER FOR KHUNTHONG
// ============================================================================

export function isKhunThongTextCommand(cleanQueryText: string): boolean {
  const q = cleanQueryText.trim().toLowerCase();
  return (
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
          `3️⃣ **แนบ QR รับเงิน:** หลังเปิดบิล เจ้าของบิลส่งรูป QR PromptPay ลงกลุ่มได้เลย\n` +
          `4️⃣ **จ่ายเงิน:** ส่งรูปสลิปโอนเงินลงกลุ่ม น้อง CC อ่านยอดและเลขอ้างอิงสลิปตัดยอดให้อัตโนมัติ!\n` +
          `5️⃣ **ตามเงิน:** พิมพ์ \`น้อง CC ตามเงิน\` หรือ \`น้อง CC เช็กบิล\``,
      },
    ];
  }

  // 2. Create Bill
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
    const store = await loadKhunThongStore();
    store.bills.unshift(parsed.bill);
    await saveKhunThongStore(store);

    return [buildBillCreatedFlexMessage(parsed.bill)];
  }

  const store = await loadKhunThongStore();
  const openBills = store.bills.filter(
    (b) => b.groupId === groupId && b.status === "open"
  );

  // 3. Manual Cash Override ("รับเงินสด <ชื่อ>" — ONLY allowed by Bill Collector!)
  if (/^(รับเงินสด|ตัดยอด)/i.test(q)) {
    if (openBills.length === 0) {
      return [{ type: "text", text: `ตอนนี้ไม่มีบิลที่เปิดค้างอยู่ในกลุ่มค่า ✨` }];
    }
    const targetToken = q.replace(/^(รับเงินสด|ตัดยอด)\s*/i, "").split(/\s+/)[0] || "";
    const targetMember = resolveMemberToken(targetToken);

    const bill = openBills.find(
      (b) =>
        (userId && b.collectorUserId === userId) ||
        b.collectorName === callerHonorific
    );
    if (!bill) {
      return [
        {
          type: "text",
          text: `เฉพาะเจ้าของบิลเท่านั้นที่กดยืนยันรับเงินสดได้น้าา (หรือส่งรูปสลิปโอนเงินลงกลุ่มให้น้อง CC ตรวจอัตโนมัติได้เลยค่ะ 🧾✨)`,
        },
      ];
    }

    const item = bill.items.find(
      (it) =>
        !it.paid &&
        ((targetMember && it.memberCode === targetMember.code) ||
          it.nick.toLowerCase() === targetToken.toLowerCase() ||
          it.displayName.toLowerCase().includes(targetToken.toLowerCase()))
    );
    if (!item) {
      return [
        {
          type: "text",
          text: `ไม่พบชื่อ "${targetToken}" ที่ยังค้างจ่ายในบิล "${bill.title}" ค่า`,
        },
      ];
    }

    const maxOrd = bill.items.reduce((mx, i) => Math.max(mx, i.paidOrder || 0), 0);
    item.paid = true;
    item.paidAt = new Date().toISOString();
    item.paidOrder = maxOrd + 1;
    item.paidMethod = "cash_manual";

    const rem = bill.items.filter((i) => !i.paid);
    if (rem.length === 0) {
      bill.status = "completed";
      bill.completedAt = new Date().toISOString();
    }
    await saveKhunThongStore(store);

    if (bill.status === "completed") {
      return [
        {
          type: "text",
          text: `✅ ${bill.collectorName} ยืนยันรับชำระจาก ${item.displayName} (฿${formatMoney(item.amount)}) เรียบร้อย\n✔ บิล "${bill.title}" จ่ายครบแล้ว!`,
        },
        buildBillCompletedFlexMessage(bill),
      ];
    }
    return [
      {
        type: "text",
        text: `✅ ${bill.collectorName} ยืนยันรับชำระจาก ${item.displayName} (฿${formatMoney(item.amount)}) แล้ว เหลือค้างอีก ${rem.length} คนค่า`,
      },
      buildBillProgressFlexMessage(bill),
    ];
  }

  // 4. Close / Cancel Bill ("ปิดบิล" / "ยกเลิกบิล")
  if (/^(ปิดบิล|ยกเลิกบิล|เคลียร์บิล)/i.test(q)) {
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
    await saveKhunThongStore(store);
    return [
      {
        type: "text",
        text: `🗑️ ยกเลิก/ปิดบิล "${ownBill.title}" เรียบร้อยแล้วค่า`,
      },
    ];
  }

  // 5. Check Bills / Remind Unpaid ("เช็กบิล", "ตามเงิน", "ใครยังไม่จ่าย")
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
