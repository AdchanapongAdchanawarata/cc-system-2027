/**
 * ============================================================================
 * LINE MESSAGING & FORMATTING SERVICE
 * ============================================================================
 * แยกส่วนการส่งข้อความ LINE Push API, การแบ่งข้อความยาวเกิน 5,000 ตัวอักษร (Auto-Chunking)
 * และการจัดรูปแบบชื่อ/วันที่/รหัสงาน ออกจาก API Route หลัก เพื่อให้เรียกใช้ซ้ำและดูแลรักษาง่าย
 */

import { recordBotMessageId, recordBotActivity } from "@/utils/lineMemoryService";
import { resolveTaskCode } from "@/utils/taskCodeService";

export function getBangkokNow(): Date {
  return new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Bangkok" }));
}

export function getBangkokDateStr(d: Date = getBangkokNow()): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * แบ่งชิ้นข้อความเดี่ยวที่ยาวเกิน maxLen ออกเป็นส่วนย่อยตามบรรทัด (\n) หรือช่องว่าง
 * พร้อมป้องกันการตัดกลาง Surrogate Pair (Emoji / อักขระพิเศษ UTF-16)
 */
function splitOversizedPiece(piece: string, maxLen: number): string[] {
  if (!piece) return [];
  if (piece.length <= maxLen) return [piece];

  const results: string[] = [];
  const lines = piece.split("\n");
  let buf = "";

  const pushSafeSlice = (rawLine: string) => {
    let remaining = rawLine;
    while (remaining.length > maxLen) {
      let cut = remaining.lastIndexOf(" ", maxLen);
      if (cut < Math.floor(maxLen * 0.6)) {
        cut = maxLen;
      }
      // ป้องกันการตัดกลาง UTF-16 Surrogate Pair (Emoji)
      const code = remaining.charCodeAt(cut - 1);
      if (code >= 0xd800 && code <= 0xdbff) {
        cut -= 1;
      }
      results.push(remaining.slice(0, cut).trimEnd());
      remaining = remaining.slice(cut).trimStart();
    }
    if (remaining.length > 0) {
      buf = remaining;
    }
  };

  for (const line of lines) {
    if (line.length > maxLen) {
      if (buf) {
        results.push(buf);
        buf = "";
      }
      pushSafeSlice(line);
      continue;
    }

    if (!buf) {
      buf = line;
    } else if (buf.length + 1 + line.length <= maxLen) {
      buf += "\n" + line;
    } else {
      results.push(buf);
      buf = line;
    }
  }

  if (buf) {
    results.push(buf);
  }

  return results.filter((s) => s.trim().length > 0);
}

/**
 * แบ่งข้อความขนาดยาวออกเป็นก้อนย่อย (Chunks) ก้อนละไม่เกิน maxLen ตัวอักษร (ค่าเริ่มต้น 4,400)
 * และบีบให้ไม่เกิน maxBubbles บอลลูน (สูงสุด 5 บอลลูนต่อ 1 Push Request ตามกฎ LINE API)
 * เพื่อรับประกัน 100%:
 * 1. ไม่มีบอลลูนใดเกิน 5,000 ตัวอักษรเด็ดขาด (ป้องกัน HTTP 400 messages[i].text Length must be between 0 and 5000)
 * 2. ใช้เพียง 1 Push Request เสมอ = กินโควต้า 1× จำนวนสมาชิกกลุ่มเท่านั้น ไม่เบิ้ลโควต้า 2 เท่า
 */
export function splitTextIntoLineChunks(
  text: string,
  maxLen: number = 4400,
  maxBubbles: number = 5
): string[] {
  const safeMaxLen = Math.min(4800, Math.max(500, maxLen));
  const safeMaxBubbles = Math.min(5, Math.max(1, maxBubbles));
  const cleaned = (text || "").trim();
  if (!cleaned) return [];
  if (cleaned.length <= safeMaxLen) return [cleaned];

  // แตกทุกย่อหน้าให้ไม่มีชิ้นใดเกิน safeMaxLen ก่อนเสมอ (แก้บั๊กย่อหน้าที่มีเฉพาะ \n ยาวเกิน 5,000 ตัวอักษร)
  const rawParagraphs = cleaned.split("\n\n");
  const normalizedPieces: string[] = [];
  for (const para of rawParagraphs) {
    const trimmedPara = para.trim();
    if (!trimmedPara) continue;
    const subPieces = splitOversizedPiece(trimmedPara, safeMaxLen);
    normalizedPieces.push(...subPieces);
  }

  const chunks: string[] = [];
  let currentChunk = "";

  for (const piece of normalizedPieces) {
    if (!currentChunk) {
      currentChunk = piece;
    } else if (currentChunk.length + 2 + piece.length <= safeMaxLen) {
      currentChunk += "\n\n" + piece;
    } else {
      chunks.push(currentChunk);
      currentChunk = piece;
    }
  }

  if (currentChunk) {
    chunks.push(currentChunk);
  }

  // บังคับไม่ให้เกิน 5 บอลลูนต่อการส่ง 1 ครั้ง เพื่อไม่ให้ยิง Push ซ้ำ 2 รอบซึ่งจะเสียโควต้า 2 เท่า
  if (chunks.length > safeMaxBubbles) {
    const head = chunks.slice(0, safeMaxBubbles - 1);
    const tailCombined = chunks.slice(safeMaxBubbles - 1).join("\n\n");
    const suffix = "\n\n📋 ...(สรุปรายการส่วนท้าย ดูข้อมูลฉบับเต็มทั้งหมดต่อได้ที่ระบบ CC Dashboard)";
    const budget = safeMaxLen - suffix.length;
    let truncatedTail = tailCombined.slice(0, Math.max(200, budget));
    const lastNewline = truncatedTail.lastIndexOf("\n");
    if (lastNewline > Math.floor(budget * 0.6)) {
      truncatedTail = truncatedTail.slice(0, lastNewline);
    }
    // ป้องกันการตัดกลาง Surrogate Pair
    const lastCode = truncatedTail.charCodeAt(truncatedTail.length - 1);
    if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
      truncatedTail = truncatedTail.slice(0, -1);
    }
    head.push(truncatedTail.trimEnd() + suffix);
    return head;
  }

  return chunks;
}

/**
 * ส่งข้อความไปยังกลุ่มหรือผู้ใช้ LINE OA ใน 1 Push Request เดียว (สูงสุด 5 บอลลูน • แต่ละบอลลูน <= 4,400 ตัวอักษร)
 * พร้อมระบบ Retry อัตโนมัติเมื่อเกิด Network / 5xx / 429 ชั่วคราว
 */
export async function pushLineMessage(targetId: string, text: string, mention?: any) {
  const lineToken = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!lineToken || !targetId) {
    console.log(`[LINE PUSH SIMULATED (No Token/Target)]: To: ${targetId}\n${text}`);
    return { ok: true, simulated: true };
  }

  const sendRequestWithRetry = async (payload: any) => {
    let lastRes: Response | null = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetch("https://api.line.me/v2/bot/message/push", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${lineToken}`,
          },
          body: JSON.stringify(payload),
        });
        lastRes = res;
        if (res.ok) return res;
        // Retry เฉพาะกรณี Rate Limit (429) หรือ Server Error ชั่วคราว (5xx)
        if ((res.status === 429 || res.status >= 500) && attempt < 2) {
          await new Promise((r) => setTimeout(r, 1200));
          continue;
        }
        return res;
      } catch (netErr) {
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 1200));
          continue;
        }
        throw netErr;
      }
    }
    return lastRes!;
  };

  try {
    const chunks = splitTextIntoLineChunks(text, 4400, 5);
    if (chunks.length === 0) {
      return { ok: false, error: { message: "Empty LINE message text" } };
    }

    // Hard final guard: รับประกันทุกบอลลูนต้องยาว 1..4950 ตัวอักษร และรวมไม่เกิน 5 บอลลูน
    const safeChunks = chunks.slice(0, 5).map((c) => {
      if (c.length <= 4950) return c;
      let sliced = c.slice(0, 4900);
      const code = sliced.charCodeAt(sliced.length - 1);
      if (code >= 0xd800 && code <= 0xdbff) sliced = sliced.slice(0, -1);
      return sliced + "\n...";
    });

    const messageObjs = safeChunks.map((chunk, idx) => {
      const msg: any = { type: "text", text: chunk };
      if (
        idx === 0 &&
        mention &&
        Array.isArray(mention.mentionees) &&
        mention.mentionees.length > 0
      ) {
        msg.mention = mention;
      }
      return msg;
    });

    let res = await sendRequestWithRetry({
      to: targetId,
      messages: messageObjs,
    });

    if (!res.ok && messageObjs.some((m: any) => m.mention)) {
      console.warn(`[LINE PUSH] Mention failed (${res.status}), retrying without mention object...`);
      const nonMentionObjs = safeChunks.map((chunk) => ({ type: "text", text: chunk }));
      res = await sendRequestWithRetry({
        to: targetId,
        messages: nonMentionObjs,
      });
    }

    if (res.ok) {
      console.log(
        `[LINE PUSH SUCCESS] To: ${targetId} (Single Push • Bubbles: ${messageObjs.length} • Lengths: [${safeChunks.map((c) => c.length).join(", ")}])`
      );
      try {
        const resData = await res.json().catch(() => ({}));
        const promises: Promise<any>[] = [];
        if (resData?.sentMessages && Array.isArray(resData.sentMessages)) {
          resData.sentMessages.forEach((m: any) => {
            if (m?.id) promises.push(recordBotMessageId(m.id, targetId, text));
          });
        }
        promises.push(recordBotActivity(targetId, text));
        await Promise.allSettled(promises);
      } catch {}
      return { ok: true, bubbleCount: messageObjs.length, bubbleLengths: safeChunks.map((c) => c.length) };
    } else {
      const err = await res.json().catch(() => ({ status: res.status }));
      console.error(`[LINE PUSH FAILED] Status ${res.status}:`, err);
      return { ok: false, error: err };
    }
  } catch (err: any) {
    console.error(`[LINE PUSH NETWORK ERROR]`, err);
    return { ok: false, error: err.message };
  }
}

/**
 * แปลงชื่อสมาชิกเป็นชื่อเรียกแบบสุภาพสำหรับรายงาน LINE
 */
export function formatMemberTag(name: string): string {
  if (!name || name === "ยังไม่ระบุผู้รับผิดชอบ" || name === "ยังไม่ระบุ" || name === "ยังไม่มีคนรับ") {
    return "ยังไม่ระบุ";
  }
  const cleanName = name.replace(/@/g, "").trim();
  if (cleanName.includes("วา") || cleanName.toLowerCase().includes("waweewa")) return "พี่วา";
  if (cleanName.includes("จ๊อบ") || cleanName.toLowerCase().includes("job")) return "พี่จ๊อบ";
  if (cleanName.includes("พิม") || cleanName.toLowerCase().includes("autcha")) return "พี่พิม";
  if (cleanName.includes("ก้อง") || cleanName.toLowerCase().includes("itsara")) return "พี่ก้อง";
  if (
    cleanName.includes("แก้ว") ||
    cleanName.toLowerCase().includes("kaewkor") ||
    cleanName.toLowerCase().includes("kyk")
  )
    return "พี่แก้วก่อ";
  if (
    cleanName.includes("เยียร์") ||
    cleanName.toLowerCase().includes("lalynn") ||
    cleanName.toLowerCase().includes("llp")
  )
    return "พี่เยียร์";
  if (
    cleanName.includes("ลูกอิน") ||
    cleanName.toLowerCase().includes("lee") ||
    cleanName.toLowerCase().includes("stk")
  )
    return "พี่ลูกอิน";
  if (cleanName.includes("นิน") || cleanName.toLowerCase().includes("matanin")) return "พี่นิน";
  if (
    cleanName.includes("โอ๊ต") ||
    cleanName.toLowerCase().includes("oat") ||
    cleanName.toLowerCase().includes("cnb")
  )
    return "พี่โอ๊ต";
  if (cleanName.includes("เอ็นจอย") || cleanName.includes("น้องจอย")) return "พี่เอ็นจอย";
  if (cleanName.includes("จอย") || cleanName.toLowerCase().includes("rati")) return "พี่จอย";
  if (
    cleanName.includes("ต้า") ||
    cleanName.toLowerCase().includes("ttar") ||
    cleanName.toLowerCase().includes("tty")
  )
    return "พี่ต้า";
  if (
    cleanName.includes("เตนท์") ||
    cleanName.includes("เต็น") ||
    cleanName.toLowerCase().includes("tent") ||
    cleanName.toLowerCase() === "tc"
  )
    return "พี่เตนท์";
  if (cleanName.includes("หนึ่ง")) return "พี่หนึ่ง";
  if (cleanName.includes("อ้วน") || cleanName.toLowerCase().includes("tanya")) return "อาจารย์อ้วน";
  if (cleanName.includes("กอล์ฟ") || cleanName.toLowerCase().includes("golf")) return "อาจารย์กอล์ฟ";
  if (cleanName.includes("บ่าว") || cleanName.toLowerCase().includes("suriyah")) return "อาจารย์บ่าว";
  if (cleanName.includes("วิน") || cleanName.toLowerCase().includes("win")) return "อาจารย์วิน";
  return cleanName;
}

/**
 * แปลงวันที่กำหนดส่งเป็นรูปแบบภาษาไทยอ่านง่าย (เช่น 10 พ.ย. 69)
 */
export function formatDeadlineThai(dateStr?: string | null): string {
  if (!dateStr) return "ไม่ระบุกำหนดส่ง";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr.split("T")[0];
    const months = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
    const day = d.getDate();
    const month = months[d.getMonth()];
    const year = (d.getFullYear() + 543) % 100;
    return `${day} ${month} ${year}`;
  } catch {
    return dateStr.split("T")[0];
  }
}

/**
 * ดึงรหัสงานมาตรฐานสำหรับแสดงในข้อความแจ้งเตือน
 */
export function getTaskCodeDisplay(brief: any, allBriefs?: any[]): string {
  if (brief?.details?.task_code) return brief.details.task_code;
  if (brief?.details?.idc_code && brief.details.idc_code.includes("70-")) return brief.details.idc_code;
  if (brief?.details?.rsp_code && brief.details.rsp_code.includes("70-")) return brief.details.rsp_code;
  return resolveTaskCode(brief, allBriefs);
}

/**
 * แปลงรหัสยูนิตเป็นชื่อยูนิตสำหรับแสดงผลในรายงาน
 */
export function formatUnit(unit: string): string {
  const u = (unit || "").toLowerCase();
  if (u.includes("creative") || u.includes("design")) return "Unit Design";
  if (u.includes("content")) return "Unit Content";
  if (u.includes("pr")) return "Unit PR";
  if (u.includes("internal")) return "Internal";
  return unit || "CC";
}
