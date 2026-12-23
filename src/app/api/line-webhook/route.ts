import { NextRequest, NextResponse } from "next/server";
import { saveLineGroupId, getLineGroupIds, getLineQuotaStatus } from "@/utils/lineBotConfig";
import { queryLineAI, getProperCallerName } from "@/utils/lineAiService";
import {
  recordMessage,
  recordBotMessageId,
  isBotMessageId,
  recordBotActivity,
  getLastBotActivity,
} from "@/utils/lineMemoryService";
import {
  isKhunThongTextCommand,
  handleKhunThongTextCommand,
  handleKhunThongImageEvent,
  handleKhunThongPostback,
} from "@/services/lineBillSplitService";

async function getUserDisplayName(
  lineToken: string,
  groupId?: string,
  userId?: string
): Promise<string> {
  if (!userId || !lineToken) return "";
  try {
    const url = groupId
      ? `https://api.line.me/v2/bot/group/${groupId}/member/${userId}`
      : `https://api.line.me/v2/bot/profile/${userId}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${lineToken}` },
    });
    if (res.ok) {
      const data = await res.json();
      return data.displayName || "";
    }
  } catch (err) {
    console.warn("Could not fetch user profile:", err);
  }
  return "";
}

export async function GET() {
  return NextResponse.json({
    status: "LINE Webhook endpoint is active (KhunThong Atomic Vision v2 Enabled)",
  });
}

// Deduplicate retried LINE webhook events by webhookEventId
const processedWebhookEventIds = new Set<string>();

async function sendLineReplyOrPush(params: {
  lineToken: string;
  replyToken?: string;
  groupId?: string;
  userId?: string;
  messages: any[];
  allowQuotaSafePushFallback?: boolean;
}) {
  const {
    lineToken,
    replyToken,
    groupId,
    userId,
    messages,
    allowQuotaSafePushFallback = true,
  } = params;
  if (!messages || messages.length === 0) return;

  const safeMessages = messages.slice(0, 5);
  const summaryLogText = safeMessages
    .map((m) => (m.type === "text" ? m.text : m.altText || "[Flex Card]"))
    .join("\n");

  try {
    let sent = false;

    // 1. Always try FREE Reply API first (0 monthly quota!)
    if (replyToken) {
      const replyRes = await fetch("https://api.line.me/v2/bot/message/reply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${lineToken}`,
        },
        body: JSON.stringify({
          replyToken,
          messages: safeMessages,
        }),
      });

      if (replyRes.ok) {
        sent = true;
        console.log("[LINE REPLY SUCCESS]");
        try {
          const data = await replyRes.json().catch(() => ({}));
          if (groupId) await recordBotActivity(groupId, summaryLogText);
          if (data?.sentMessages && Array.isArray(data.sentMessages)) {
            for (const m of data.sentMessages) {
              if (m?.id) {
                await recordBotMessageId(m.id, groupId, summaryLogText);
              }
            }
          }
        } catch {}
      } else {
        const errText = await replyRes.text();
        console.warn(`[LINE REPLY FAILED status=${replyRes.status}]: ${errText}`);
      }
    }

    // 2. If replyToken expired (e.g. slow network/vision OCR), fallback to Push API ONLY if quota buffer (>= 35) allows
    if (!sent && allowQuotaSafePushFallback) {
      const targetId = groupId || userId;
      if (targetId) {
        let canPush = !groupId; // 1-on-1 is only 1 message
        if (groupId) {
          try {
            const q = await getLineQuotaStatus();
            canPush = q.remaining >= 35;
          } catch {
            canPush = true;
          }
        }
        if (canPush) {
          const pushRes = await fetch("https://api.line.me/v2/bot/message/push", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${lineToken}`,
            },
            body: JSON.stringify({
              to: targetId,
              messages: safeMessages,
            }),
          });
          console.log(`[LINE PUSH FALLBACK] Status: ${pushRes.status}`);
          if (pushRes.ok) {
            try {
              const pData = await pushRes.json().catch(() => ({}));
              if (groupId) await recordBotActivity(groupId, summaryLogText);
              if (pData?.sentMessages && Array.isArray(pData.sentMessages)) {
                for (const m of pData.sentMessages) {
                  if (m?.id) {
                    await recordBotMessageId(m.id, groupId, summaryLogText);
                  }
                }
              }
            } catch {}
          }
        }
      }
    }
  } catch (err) {
    console.error("[LINE SEND ERROR]", err);
  }
}

async function handleLineEvent(
  event: any,
  lineToken: string,
  notyGroupId: string,
  execGroupId: string
) {
  if (!lineToken) return;

  // Deduplicate exact webhook retry IDs without dropping concurrent different users' slips!
  const webhookEventId = event.webhookEventId;
  if (webhookEventId) {
    if (processedWebhookEventIds.has(webhookEventId)) {
      return;
    }
    processedWebhookEventIds.add(webhookEventId);
    if (processedWebhookEventIds.size > 500) {
      const first = processedWebhookEventIds.values().next().value;
      if (first) processedWebhookEventIds.delete(first);
    }
  }

  const source = event.source;
  const replyToken = event.replyToken;
  const groupId = source?.groupId || source?.roomId;
  const userId = source?.userId;
  const scopeId = groupId || userId || "direct";

  console.log("[LINE WEBHOOK EVENT]", JSON.stringify(event, null, 2));

  // 1. Join Event
  if (event.type === "join") {
    const welcome = `สวัสดีค่าพี่ๆ! 🤖 น้อง CC มารายงานตัวแล้วค่าา 💖✨\n\n📌 Group ID: ${groupId}\n• ถ้ากลุ่มนี้คือ "Creative step (NOTY)": พิมพ์ "ลงทะเบียน noty"\n• ถ้ากลุ่มนี้คือ "CC TEAM": พิมพ์ "ลงทะเบียน cc"\n• หารบิล/ตรวจสลิปโอนเงิน: พิมพ์ "น้อง CC วิธีเปิดบิล" 🪙`;
    await sendLineReplyOrPush({
      lineToken,
      replyToken,
      groupId,
      userId,
      messages: [{ type: "text", text: welcome }],
    });
    return;
  }

  // 2. Postback Event (Buttons on KhunThong Flex Cards)
  if (event.type === "postback" && event.postback?.data) {
    const postbackMsgs = await handleKhunThongPostback({
      postbackData: event.postback.data,
      groupId: scopeId,
    });
    if (postbackMsgs.length > 0) {
      await sendLineReplyOrPush({
        lineToken,
        replyToken,
        groupId,
        userId,
        messages: postbackMsgs,
      });
    }
    return;
  }

  // 3. Image Event (KhunThong Gemini Vision Slip & PromptPay QR Verification!)
  if (event.type === "message" && event.message?.type === "image") {
    const rawSenderName = await getUserDisplayName(lineToken, groupId, userId);
    const imageReplyMsgs = await handleKhunThongImageEvent({
      messageId: event.message.id,
      lineToken,
      groupId: scopeId,
      userId,
      rawSenderDisplayName: rawSenderName,
    });

    if (imageReplyMsgs.length > 0) {
      await sendLineReplyOrPush({
        lineToken,
        replyToken,
        groupId,
        userId,
        messages: imageReplyMsgs,
        allowQuotaSafePushFallback: true,
      });
    }
    return;
  }

  // 4. Text Message Event
  if (event.type === "message" && event.message?.type === "text") {
    const isGroup = !!groupId;
    const rawText = (event.message.text || "").trim();
    const lowerRaw = rawText.toLowerCase();

    const isMentioned = Boolean(
      event.message?.mention?.mentionees?.some((m: any) => m.isSelf === true)
    );

    const botTriggerRegex =
      /(?:^|[\s@])(น้อง[\s_]?cc|น้อง[\s_]?ซี[\s_]?ซี|น้องซีซี|น้อง\s*cc|น้อง[\s_]?บอท|น้อง[\s_]?bot|บอท[\s_]?cc|bot[\s_]?cc|@น้อง[\s_]?cc|@cc)/i;
    const isNameCalled =
      botTriggerRegex.test(rawText) ||
      lowerRaw.includes("น้อง cc") ||
      lowerRaw.includes("น้องcc") ||
      lowerRaw.includes("น้องซีซี") ||
      lowerRaw.includes("น้อง ซีซี") ||
      lowerRaw.includes("น้องบอท") ||
      lowerRaw.includes("น้อง bot") ||
      lowerRaw.includes("บอท cc") ||
      lowerRaw.includes("bot cc") ||
      lowerRaw.startsWith("@cc") ||
      lowerRaw.includes("@น้อง cc");

    const isRegistration =
      lowerRaw.includes("ลงทะเบียน noty") ||
      lowerRaw.includes("ลงทะเบียน cc") ||
      lowerRaw.includes("bind noty") ||
      lowerRaw.includes("bind cc") ||
      lowerRaw === "id" ||
      lowerRaw === "เช็ค id";

    const quotedMessageId = event.message?.quotedMessageId;
    let isReplyingToBotMessage = false;
    if (quotedMessageId) {
      isReplyingToBotMessage = await isBotMessageId(quotedMessageId);
    }

    let isConversationContinuation = false;
    if (groupId && !quotedMessageId && !isNameCalled && !isMentioned) {
      const lastActivity = await getLastBotActivity(groupId);
      if (lastActivity && Date.now() - lastActivity.timestamp < 2 * 60 * 1000) {
        const isStrictSystemFollowUp =
          /^(tr\s*\/?\s*r|kr\s*\/?\s*r|okr|ขอ\s*ลิงก์ระบบ|ขอ\s*ลิ้งค์ระบบ|ขอลิงก์บรีฟ)/i.test(
            rawText.trim()
          );
        if (isStrictSystemFollowUp) {
          isConversationContinuation = true;
        }
      }
    }

    const isExplicitlyInvoked =
      isMentioned ||
      isNameCalled ||
      isRegistration ||
      isReplyingToBotMessage ||
      isConversationContinuation;

    if (isGroup && !isExplicitlyInvoked) {
      return;
    }

    const queryText = rawText
      .replace(botTriggerRegex, "")
      .replace(/^@\S+\s*/, "")
      .trim();
    const text = (queryText || rawText).toLowerCase();

    // Strict Imperative Mute Match ONLY (Never match questions like "ทำไมเงียบ"!)
    const isMuteCommand =
      /^(หยุด|หยุดพูด|เงียบ|เงียบก่อน|พอแล้ว|พักก่อน|ไม่ต้องตอบ|ห้ามตอบ|อย่าตอบ|ห้ามตอบคำถามเอง|ไม่ต้องพูด|อย่าพึ่งตอบ|อย่าเพิ่งตอบ|stop|quiet|shut\s*up)[!.\sค่ะครับนะจ๊ะ]*$/i.test(
        text
      );

    if (isMuteCommand) {
      console.log("[LINE BOT MUTED/STOPPED BY USER]");
      return;
    }

    // Route KhunThong Bill Commands (including Owner replying "พี่เยียร์ พี่นิน จ่ายแล้ว"!)
    if (queryText && isKhunThongTextCommand(queryText)) {
      const rawAskerName = await getUserDisplayName(lineToken, groupId, userId);
      const khunThongMsgs = await handleKhunThongTextCommand({
        rawText,
        queryText,
        groupId: scopeId,
        userId,
        rawSenderDisplayName: rawAskerName,
      });
      if (khunThongMsgs.length > 0) {
        await sendLineReplyOrPush({
          lineToken,
          replyToken,
          groupId,
          userId,
          messages: khunThongMsgs,
        });
      }
      return;
    }

    let replyText = "";

    if (isGroup && !queryText && !isRegistration) {
      replyText = `ฮายค่าพี่! เช็กงานค้าง ตัวชี้วัด หรือพิมพ์ "น้อง CC วิธีเปิดบิล" เพื่อใช้ฟีเจอร์หารบิล/ตรวจสลิปขุนทองได้เลยค่า ✨`;
    } else if (
      text.startsWith("555") ||
      text === "โอเค" ||
      text === "เค" ||
      text === "รับทราบ" ||
      text === "ok" ||
      text === "เยี่ยม" ||
      text === "สุดยอด" ||
      text === "thx"
    ) {
      return;
    } else if (
      text === "ขอบคุณ" ||
      text === "ขอบคุณครับ" ||
      text === "ขอบคุณค่ะ" ||
      text === "ขอบใจ" ||
      text === "แต๊งกิ้ว" ||
      text === "thank" ||
      text === "thanks"
    ) {
      replyText = `ยินดีค่าบ ✨`;
    } else if (lowerRaw.includes("ลงทะเบียน noty") || lowerRaw.includes("bind noty")) {
      if (groupId) {
        await saveLineGroupId("noty", groupId);
        replyText = `✅ [ลงทะเบียนสำเร็จ]\nผูกกลุ่มนี้เป็น "Creative step (NOTY)" เรียบร้อยค่า! น้อง CC จะคอยส่งแจ้งเตือนและ Morning Brief ให้ตรงเวลานะคะ ✨`;
      } else {
        replyText = `⚠️ คำสั่งนี้ใช้สำหรับลงทะเบียนใน "กลุ่ม LINE" เท่านั้นค่า`;
      }
    } else if (lowerRaw.includes("ลงทะเบียน cc") || lowerRaw.includes("bind cc")) {
      if (groupId) {
        await saveLineGroupId("exec", groupId);
        replyText = `✅ [ลงทะเบียนสำเร็จ]\nผูกกลุ่มนี้เป็น "CC TEAM" เรียบร้อยค่า! พร้อมจัดส่งรายงานประจำเดือนให้ท่านผู้บริหารและพี่ๆ ทุกคนค่า 📈`;
      } else {
        replyText = `⚠️ คำสั่งนี้ใช้สำหรับลงทะเบียนใน "กลุ่ม LINE" เท่านั้นค่า`;
      }
    } else if (text === "id" || text === "รหัส" || text === "group id") {
      const groupRole =
        groupId === notyGroupId
          ? "Creative step (NOTY)"
          : groupId === execGroupId
          ? "CC TEAM"
          : "ยังไม่ได้ผูกกลุ่ม";
      replyText = `📌 ข้อมูล ID ระบบ LINE:\n• Group ID: ${groupId || "ไม่ใช่แชทกลุ่ม"}\n• บทบาทกลุ่ม: ${groupRole}`;
    } else if (
      text === "โควต้า" ||
      text === "เช็คโควต้า" ||
      text === "quota" ||
      text.includes("โควต้า") ||
      text.includes("quota")
    ) {
      const q = await getLineQuotaStatus();
      replyText =
        `📊 [สรุปสถานะโควต้า LINE Messaging API ประจำเดือน] 🤖✨\n` +
        `• โควต้ารวมรายเดือน: ${q.total} ข้อความ\n` +
        `• ใช้งานไปแล้ว: ${q.used} ข้อความ\n` +
        `• โควต้าคงเหลือ: ${q.remaining} ข้อความ\n\n` +
        `👥 การคิดโควต้าตามจำนวนคนในกลุ่ม:\n` +
        `• กลุ่ม Creative step (NOTY): ${q.notyMembers} ท่าน (${q.notyMembers} ข้อความ/ครั้ง)\n` +
        `• กลุ่ม CC TEAM (ผู้บริหาร): ${q.execMembers} ท่าน (${q.execMembers} ข้อความ/ครั้ง)\n\n` +
        `💡 ฟีเจอร์ตอบแชทและ "น้อง CC ขุนทอง (หารบิล/ตรวจสลิป)" ใช้ Reply Token ฟรี 100% ไม่เสียโควต้ารายเดือนเลยค่ะ!`;
    } else if (
      text === "ขอบรีฟ" ||
      text === "ขอลิงก์" ||
      text === "ลิงก์" ||
      text === "ลิงก์บรีฟ" ||
      text === "แบบฟอร์ม" ||
      text === "ส่งงาน" ||
      text === "ขอแบบฟอร์ม" ||
      text.includes("ขอลิงก์บรีฟ") ||
      text.includes("ขอแบบฟอร์ม") ||
      text.includes("ลิงก์ส่งงาน") ||
      text.includes("ส่งงานที่ไหน") ||
      text.includes("ขอฟอร์ม")
    ) {
      const origin = process.env.NEXT_PUBLIC_APP_URL || "https://ccteam.vercel.app";
      replyText = `📝 [แบบฟอร์มส่งบรีฟงานทีม CC] ✨\n🔗 ยื่นงานใหม่: ${origin}/request\n🔍 เช็กสถานะงาน: ${origin}/track`;
    } else if (
      text === "ช่วยอะไร" ||
      text === "ช่วยอะไรได้บ้าง" ||
      text === "เมนู" ||
      text === "คำสั่ง" ||
      text === "ฟังก์ชัน" ||
      text === "แนะนำตัว" ||
      text.includes("ทำอะไรได้บ้าง")
    ) {
      replyText =
        `🤖 น้อง CC ยินดีช่วยเหลือค่าบ ✨ พี่ๆ สามารถใช้งานได้ทั้ง:\n` +
        `📊 **งาน & ตัวชี้วัดทีม CC:**\n` +
        `• "วันนี้มีงานอะไรส่งบ้าง / งานด่วนมีอะไร"\n` +
        `• "งานของ จ๊อบ / วา / พิม / โอ๊ต เป็นยังไงบ้าง"\n` +
        `• "สรุปตัวชี้วัดรายได้ / ลดรายจ่าย / กำไร"\n` +
        `• "ขอบรีฟ" เพื่อรับลิงก์ส่งงาน\n\n` +
        `🪙 **น้อง CC ขุนทอง (หารบิล & ตรวจสลิปจริงฟรี):**\n` +
        `• "น้อง CC เปิดบิล กาแฟ เยียร์ 50 นิน 50 โอ๊ต 45"\n` +
        `• กดปุ่ม "จ่ายเงิน / อัปโหลดสลิป" บนการ์ด หรือส่งรูปสลิปลงกลุ่ม\n` +
        `• เจ้าของบิลพิมพ์/Reply: "พี่เยียร์ พี่นิน จ่ายแล้ว"\n` +
        `• "น้อง CC ตามเงิน" หรือ "น้อง CC เช็กบิล" 📌`;
    } else {
      const groupName =
        groupId === notyGroupId
          ? "Creative step (NOTY)"
          : groupId === execGroupId
          ? "CC TEAM"
          : "General";
      const targetId = groupId || userId || "";
      const rawAskerName = await getUserDisplayName(lineToken, groupId, userId);
      const properAskerName = getProperCallerName(rawAskerName);

      if (targetId) {
        recordMessage(targetId, properAskerName || "พี่ในทีม", "user", rawText);
      }

      replyText = await queryLineAI(rawText, groupName, targetId, rawAskerName);

      if (targetId && replyText) {
        recordMessage(targetId, "น้อง CC", "assistant", replyText);
      }
    }

    if (replyText) {
      let finalMessage = replyText;
      if (groupId) {
        const rawAskerName = await getUserDisplayName(lineToken, groupId, userId);
        if (rawAskerName) {
          const callerName = getProperCallerName(rawAskerName);
          finalMessage = `💬 [${callerName}]\n${replyText}`;
        }
      }

      const chunks: string[] = [];
      if (finalMessage.length <= 4000) {
        chunks.push(finalMessage);
      } else {
        const paragraphs = finalMessage.split("\n\n");
        let cur = "";
        for (const p of paragraphs) {
          if (!cur) cur = p;
          else if (cur.length + p.length + 2 <= 4000) cur += "\n\n" + p;
          else {
            chunks.push(cur);
            cur = p;
          }
        }
        if (cur) chunks.push(cur);
      }

      await sendLineReplyOrPush({
        lineToken,
        replyToken,
        groupId,
        userId,
        messages: chunks.slice(0, 5).map((c) => ({ type: "text", text: c })),
      });
    }
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const events = body.events || [];
    const lineToken = process.env.LINE_CHANNEL_ACCESS_TOKEN || "";
    const { notyGroupId, execGroupId } = await getLineGroupIds();

    // Process events concurrently so 2 simultaneous slips never starve each other's replyToken!
    await Promise.all(
      events.map((event: any) =>
        handleLineEvent(event, lineToken, notyGroupId, execGroupId).catch((err) => {
          console.error("[EVENT PROCESSING ERROR]", err);
        })
      )
    );

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("[LINE WEBHOOK ERROR]", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
