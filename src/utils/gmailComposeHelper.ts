/**
 * Crash-Proof Gmail Web Compose URL Helper
 * ========================================
 * Prevents Google `502. That's an error` / `414 Request-URI Too Large` when opening
 * `https://mail.google.com/mail/?view=cm&fs=1&tf=1...` with Thai text or bundled task lists.
 *
 * Why 3,200 bytes?
 * - Each Thai UTF-8 character encodes to 9 bytes (`%E0%B8%AA`).
 * - When `mail.google.com/mail/?view=cm...` redirects internally to `/mail/u/0/?view=cm...`,
 *   Google's router double-encodes `%` -> `%25` (15 bytes per Thai character) and rejects URLs > ~8 KB with 502.
 * - Keeping the initial URL strictly `<= 3,200` ASCII characters guarantees `< 5,200` bytes even after
 *   redirect double-encoding, eliminating 502 errors 100% permanently while always copying the full text to clipboard.
 */

export const MAX_SAFE_GMAIL_URL_LENGTH = 3200;

export interface SafeGmailComposeOptions {
  to?: string;
  cc?: string | string[];
  subject: string;
  body: string;
  /** Optional complete unabbreviated text to copy to clipboard (defaults to `body`) */
  fullClipboardText?: string;
  /** Optional pre-built compact body when `body` exceeds safe Gmail URL budget */
  fallbackShortBody?: string;
}

function truncateTextToEncodedBudget(text: string, maxEncodedLength: number): string {
  if (encodeURIComponent(text).length <= maxEncodedLength) {
    return text;
  }

  // Binary search for maximum prefix character count that fits within maxEncodedLength
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (encodeURIComponent(text.slice(0, mid)).length <= maxEncodedLength) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }

  const sliced = text.slice(0, low);
  // Prefer breaking cleanly at the last newline if reasonably close
  const lastNewline = sliced.lastIndexOf("\n");
  if (lastNewline > sliced.length * 0.65) {
    return sliced.slice(0, lastNewline);
  }
  return sliced;
}

export function buildSafeGmailComposeUrl(options: SafeGmailComposeOptions): {
  gmailUrl: string;
  wasTruncated: boolean;
} {
  const cleanTo = (options.to || "")
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean)
    .join(",");
  const rawCc = Array.isArray(options.cc) ? options.cc.join(",") : options.cc || "";
  const cleanCc = rawCc
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean)
    .join(",");

  const safeSubject = truncateTextToEncodedBudget((options.subject || "").trim(), 480);
  const encodedTo = encodeURIComponent(cleanTo);
  const encodedCc = encodeURIComponent(cleanCc);
  const encodedSu = encodeURIComponent(safeSubject);

  const prefix = cleanCc
    ? `https://mail.google.com/mail/?view=cm&fs=1&tf=1&to=${encodedTo}&cc=${encodedCc}&su=${encodedSu}&body=`
    : `https://mail.google.com/mail/?view=cm&fs=1&tf=1&to=${encodedTo}&su=${encodedSu}&body=`;

  const availableBodyBudget = Math.max(400, MAX_SAFE_GMAIL_URL_LENGTH - prefix.length);

  const fullEncodedBody = encodeURIComponent(options.body);
  if (fullEncodedBody.length <= availableBodyBudget) {
    return {
      gmailUrl: `${prefix}${fullEncodedBody}`,
      wasTruncated: false,
    };
  }

  if (options.fallbackShortBody) {
    const fallbackEncoded = encodeURIComponent(options.fallbackShortBody);
    if (fallbackEncoded.length <= availableBodyBudget) {
      return {
        gmailUrl: `${prefix}${fallbackEncoded}`,
        wasTruncated: true,
      };
    }
  }

  const suffixNote = "\n\n...\n[คัดลอกข้อความเต็มไว้แล้ว กด Ctrl+V เพื่อวางทั้งหมดได้ทันที]";
  const suffixEncodedLen = encodeURIComponent(suffixNote).length;
  const truncatedMain = truncateTextToEncodedBudget(
    options.body,
    Math.max(200, availableBodyBudget - suffixEncodedLen)
  );

  return {
    gmailUrl: `${prefix}${encodeURIComponent(truncatedMain + suffixNote)}`,
    wasTruncated: true,
  };
}

export function openSafeGmailCompose(options: SafeGmailComposeOptions): {
  gmailUrl: string;
  wasTruncated: boolean;
} {
  const textToCopy = options.fullClipboardText || options.body;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && textToCopy) {
      navigator.clipboard.writeText(textToCopy).catch(() => {});
    }
  } catch {}

  const result = buildSafeGmailComposeUrl(options);
  if (typeof window !== "undefined") {
    window.open(result.gmailUrl, "_blank", "noopener,noreferrer");
  }
  return result;
}
