import { NewsroomPostRecord, NewsroomSettings } from "./newsroomStore";
import { sanitizeCaptionRemoveAllLinks } from "./editorialAiService";

const META_GRAPH_VERSION = "v21.0";

export interface DiscoveredMetaPageAccount {
  pageId: string;
  pageName: string;
  pageAccessToken: string;
  igBusinessId?: string;
  igUsername?: string;
}

/**
 * 1-Click Helper: Exchanges a Short-Lived User Token (with App ID + App Secret)
 * into a NEVER-EXPIRING Page Access Token, and auto-discovers Facebook Page ID
 * (e.g. cmustep) + linked Instagram Business Account ID!
 * Also works directly if user pastes an existing System User / Page Access Token.
 */
export async function exchangeAndDiscoverMetaAccounts(params: {
  inputAccessToken: string;
  appId?: string;
  appSecret?: string;
}): Promise<{
  ok: boolean;
  pages?: DiscoveredMetaPageAccount[];
  error?: string;
}> {
  try {
    let workingUserOrSystemToken = params.inputAccessToken.trim();
    if (!workingUserOrSystemToken) {
      return { ok: false, error: "กรุณาวาง Access Token จาก Meta" };
    }

    // Step 1: If App ID & App Secret are supplied, exchange Short-Lived User Token -> 60-Day Long-Lived User Token
    // (Pages fetched from a Long-Lived User Token automatically yield NEVER-EXPIRING Page Access Tokens!)
    if (params.appId?.trim() && params.appSecret?.trim()) {
      const exUrl = new URL(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/oauth/access_token`
      );
      exUrl.searchParams.set("grant_type", "fb_exchange_token");
      exUrl.searchParams.set("client_id", params.appId.trim());
      exUrl.searchParams.set("client_secret", params.appSecret.trim());
      exUrl.searchParams.set("fb_exchange_token", workingUserOrSystemToken);

      const exRes = await fetch(exUrl.toString(), {
        signal: AbortSignal.timeout(12000),
      });
      const exData = await exRes.json();
      if (exData?.access_token) {
        workingUserOrSystemToken = exData.access_token;
      }
    }

    // Step 2: Query /me/accounts to discover managed Facebook Pages + linked Instagram Business Accounts
    const accUrl = new URL(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/me/accounts`
    );
    accUrl.searchParams.set(
      "fields",
      "id,name,access_token,instagram_business_account{id,username}"
    );
    accUrl.searchParams.set("access_token", workingUserOrSystemToken);

    const accRes = await fetch(accUrl.toString(), {
      signal: AbortSignal.timeout(12000),
    });
    const accData = await accRes.json();

    if (Array.isArray(accData?.data) && accData.data.length > 0) {
      const pages: DiscoveredMetaPageAccount[] = accData.data.map((p: any) => ({
        pageId: String(p.id),
        pageName: String(p.name || ""),
        pageAccessToken: String(p.access_token || workingUserOrSystemToken),
        igBusinessId: p.instagram_business_account?.id
          ? String(p.instagram_business_account.id)
          : undefined,
        igUsername: p.instagram_business_account?.username
          ? String(p.instagram_business_account.username)
          : undefined,
      }));
      return { ok: true, pages };
    }

    // Step 2B: Business-Portfolio-owned Pages omit /me/accounts unless business_management is requested;
    // inspect granular_scopes target_ids via debug_token and query those Page IDs directly!
    if (params.appId?.trim() && params.appSecret?.trim()) {
      const dbgUrl = new URL(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/debug_token`
      );
      dbgUrl.searchParams.set("input_token", workingUserOrSystemToken);
      dbgUrl.searchParams.set(
        "access_token",
        `${params.appId.trim()}|${params.appSecret.trim()}`
      );
      const dbgRes = await fetch(dbgUrl.toString(), {
        signal: AbortSignal.timeout(10000),
      });
      const dbgData = await dbgRes.json();
      const granular: any[] = dbgData?.data?.granular_scopes || [];
      const pageTargetIds = new Set<string>();
      for (const g of granular) {
        if (
          (g.scope === "pages_manage_posts" || g.scope === "pages_show_list") &&
          Array.isArray(g.target_ids)
        ) {
          for (const tid of g.target_ids) pageTargetIds.add(String(tid));
        }
      }

      if (pageTargetIds.size > 0) {
        const discovered: DiscoveredMetaPageAccount[] = [];
        for (const pid of pageTargetIds) {
          const pUrl = new URL(
            `https://graph.facebook.com/${META_GRAPH_VERSION}/${pid}`
          );
          pUrl.searchParams.set(
            "fields",
            "id,name,access_token,instagram_business_account{id,username}"
          );
          pUrl.searchParams.set("access_token", workingUserOrSystemToken);
          const pRes = await fetch(pUrl.toString(), {
            signal: AbortSignal.timeout(10000),
          });
          const pData = await pRes.json();
          if (pData?.id && !pData?.error) {
            discovered.push({
              pageId: String(pData.id),
              pageName: String(pData.name || "Facebook Page"),
              pageAccessToken: String(
                pData.access_token || workingUserOrSystemToken
              ),
              igBusinessId: pData.instagram_business_account?.id
                ? String(pData.instagram_business_account.id)
                : undefined,
              igUsername: pData.instagram_business_account?.username
                ? String(pData.instagram_business_account.username)
                : undefined,
            });
          }
        }
        if (discovered.length > 0) {
          return { ok: true, pages: discovered };
        }
      }
    }

    // Step 3: If the token is ALREADY a direct Page Access Token (not a User Token), inspect /me directly
    const meUrl = new URL(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/me`
    );
    meUrl.searchParams.set(
      "fields",
      "id,name,instagram_business_account{id,username}"
    );
    meUrl.searchParams.set("access_token", workingUserOrSystemToken);

    const meRes = await fetch(meUrl.toString(), {
      signal: AbortSignal.timeout(12000),
    });
    const meData = await meRes.json();
    if (meData?.id && !meData?.error) {
      return {
        ok: true,
        pages: [
          {
            pageId: String(meData.id),
            pageName: String(meData.name || "Facebook Page"),
            pageAccessToken: workingUserOrSystemToken,
            igBusinessId: meData.instagram_business_account?.id
              ? String(meData.instagram_business_account.id)
              : undefined,
            igUsername: meData.instagram_business_account?.username
              ? String(meData.instagram_business_account.username)
              : undefined,
          },
        ],
      };
    }

    return {
      ok: false,
      error:
        accData?.error?.message ||
        meData?.error?.message ||
        "ไม่พบเพจที่ผูกกับ Token นี้ (ตรวจสอบว่าติ๊กเลือกเพจ cmustep และสิทธิ์ pages_manage_posts แล้ว)",
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || "เชื่อมต่อ Meta Graph API ไม่สำเร็จ" };
  }
}

export async function verifyMetaConnection(settings: NewsroomSettings): Promise<{
  ok: boolean;
  pageName?: string;
  igUsername?: string;
  error?: string;
}> {
  if (!settings.metaPageAccessToken || !settings.metaPageId) {
    return { ok: false, error: "ยังไม่ได้ตั้งค่า Meta Page ID หรือ Page Access Token" };
  }
  try {
    const url = new URL(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${settings.metaPageId}`
    );
    url.searchParams.set(
      "fields",
      "id,name,instagram_business_account{id,username}"
    );
    url.searchParams.set("access_token", settings.metaPageAccessToken);

    const res = await fetch(url.toString(), {
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json();
    if (data?.error) {
      return { ok: false, error: data.error.message };
    }
    return {
      ok: true,
      pageName: data?.name,
      igUsername: data?.instagram_business_account?.username,
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Meta verification error" };
  }
}

export async function scheduleVideoPostToFacebookPlanner(params: {
  pageId: string;
  pageAccessToken: string;
  videoPublicUrl: string;
  captionText: string;
  scheduledUnix: number;
}): Promise<{
  ok: boolean;
  postId?: string;
  permalink?: string;
  error?: string;
}> {
  try {
    const res = await fetch(
      `https://graph-video.facebook.com/${META_GRAPH_VERSION}/${params.pageId}/videos`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          file_url: params.videoPublicUrl,
          description: params.captionText,
          published: false,
          scheduled_publish_time: params.scheduledUnix,
          access_token: params.pageAccessToken,
        }),
        signal: AbortSignal.timeout(45000),
      }
    );
    const data = await res.json();
    if (data?.error || !data?.id) {
      return {
        ok: false,
        error:
          data?.error?.message ||
          "ตั้งเวลาโพสต์วิดีโอใน Facebook Planner ไม่สำเร็จ",
      };
    }
    const postId = String(data.id);
    return {
      ok: true,
      postId,
      permalink: `https://www.facebook.com/${params.pageId}/videos/${postId}`,
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || "FB video schedule error" };
  }
}

export async function publishVideoToFacebookPage(params: {
  pageId: string;
  pageAccessToken: string;
  videoPublicUrl: string;
  captionText: string;
}): Promise<{
  ok: boolean;
  postId?: string;
  permalink?: string;
  error?: string;
}> {
  try {
    const res = await fetch(
      `https://graph-video.facebook.com/${META_GRAPH_VERSION}/${params.pageId}/videos`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          file_url: params.videoPublicUrl,
          description: params.captionText,
          published: true,
          access_token: params.pageAccessToken,
        }),
        signal: AbortSignal.timeout(45000),
      }
    );
    const data = await res.json();
    if (data?.error || !data?.id) {
      return {
        ok: false,
        error: data?.error?.message || "โพสต์วิดีโอขึ้น Facebook Page ไม่สำเร็จ",
      };
    }
    const postId = String(data.id);
    return {
      ok: true,
      postId,
      permalink: `https://www.facebook.com/${params.pageId}/videos/${postId}`,
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || "FB video publish exception" };
  }
}

/**
 * Layer 3 Live Instagram Feed Deduplication Guard:
 * Queries the last 10 live posts on @cmustep right before creating/publishing a container.
 * If a post with the same opening caption already exists within the last 48 hours,
 * returns its mediaId & permalink immediately so Instagram can NEVER be double-posted!
 */
async function findExistingRecentInstagramMediaByCaption(params: {
  igBusinessId: string;
  pageAccessToken: string;
  captionText: string;
}): Promise<{ mediaId: string; permalink: string } | null> {
  try {
    const norm = (s: string) =>
      String(s || "")
        .replace(/[\u200B-\u200D\uFEFF]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 75);
    const targetPrefix = norm(params.captionText);
    if (targetPrefix.length < 18) return null;

    const res = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${params.igBusinessId}/media?limit=10&fields=id,caption,permalink,timestamp&access_token=${encodeURIComponent(
        params.pageAccessToken
      )}`,
      { signal: AbortSignal.timeout(8000), cache: "no-store" }
    );
    const data = await res.json();
    const list: any[] = Array.isArray(data?.data) ? data.data : [];
    const cutoffMs = Date.now() - 48 * 3600 * 1000;

    for (const item of list) {
      const tsMs = item?.timestamp ? new Date(item.timestamp).getTime() : 0;
      if (tsMs && tsMs < cutoffMs) continue;
      if (norm(item?.caption || "") === targetPrefix && item?.id) {
        return {
          mediaId: String(item.id),
          permalink: String(
            item.permalink || "https://www.instagram.com/cmustep/"
          ),
        };
      }
    }
  } catch {}
  return null;
}

export async function publishReelToInstagramBusiness(params: {
  igBusinessId: string;
  pageAccessToken: string;
  videoPublicUrl: string;
  captionText: string;
}): Promise<{
  ok: boolean;
  mediaId?: string;
  permalink?: string;
  error?: string;
}> {
  try {
    const existingBefore = await findExistingRecentInstagramMediaByCaption({
      igBusinessId: params.igBusinessId,
      pageAccessToken: params.pageAccessToken,
      captionText: params.captionText,
    });
    if (existingBefore) {
      return {
        ok: true,
        mediaId: existingBefore.mediaId,
        permalink: existingBefore.permalink,
      };
    }

    const createRes = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${params.igBusinessId}/media`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          media_type: "REELS",
          video_url: params.videoPublicUrl,
          caption: params.captionText,
          share_to_feed: true,
          access_token: params.pageAccessToken,
        }),
        signal: AbortSignal.timeout(25000),
      }
    );
    const createData = await createRes.json();
    if (createData?.error || !createData?.id) {
      return {
        ok: false,
        error:
          createData?.error?.message || "สร้าง Instagram Reels Container ไม่สำเร็จ",
      };
    }

    const creationId = String(createData.id);
    for (let attempt = 0; attempt < 22; attempt++) {
      await new Promise((r) => setTimeout(r, 2000));
      const statusRes = await fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/${creationId}?fields=status_code,status&access_token=${encodeURIComponent(
          params.pageAccessToken
        )}`,
        { signal: AbortSignal.timeout(8000) }
      );
      const statusData = await statusRes.json();
      if (statusData?.status_code === "FINISHED") break;
      if (statusData?.status_code === "ERROR") {
        return {
          ok: false,
          error: statusData?.status || "Instagram ประมวลผลไฟล์วิดีโอ Reels ไม่สำเร็จ",
        };
      }
    }

    const existingRightBeforeReelPub =
      await findExistingRecentInstagramMediaByCaption({
        igBusinessId: params.igBusinessId,
        pageAccessToken: params.pageAccessToken,
        captionText: params.captionText,
      });
    if (existingRightBeforeReelPub) {
      return {
        ok: true,
        mediaId: existingRightBeforeReelPub.mediaId,
        permalink: existingRightBeforeReelPub.permalink,
      };
    }

    const pubRes = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${params.igBusinessId}/media_publish`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          creation_id: creationId,
          access_token: params.pageAccessToken,
        }),
        signal: AbortSignal.timeout(20000),
      }
    );
    const pubData = await pubRes.json();
    if (pubData?.error || !pubData?.id) {
      return {
        ok: false,
        error: pubData?.error?.message || "โพสต์ Reels ขึ้น Instagram ไม่สำเร็จ",
      };
    }

    const mediaId = String(pubData.id);
    let permalink = "https://www.instagram.com/cmustep/reels/";
    try {
      const linkRes = await fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/${mediaId}?fields=permalink&access_token=${encodeURIComponent(
          params.pageAccessToken
        )}`,
        { signal: AbortSignal.timeout(8000) }
      );
      const linkData = await linkRes.json();
      if (linkData?.permalink) permalink = linkData.permalink;
    } catch {}

    return { ok: true, mediaId, permalink };
  } catch (err: any) {
    return { ok: false, error: err?.message || "IG Reels publish exception" };
  }
}

export async function schedulePhotoPostToFacebookPlanner(params: {
  pageId: string;
  pageAccessToken: string;
  jpegBuffer: Buffer;
  captionText: string;
  scheduledUnix: number;
}): Promise<{
  ok: boolean;
  postId?: string;
  permalink?: string;
  error?: string;
}> {
  try {
    // Step 1: Upload photo as unpublished media asset (published=false) to obtain media_fbid
    const uploadForm = new FormData();
    uploadForm.append(
      "source",
      new Blob([new Uint8Array(params.jpegBuffer)], { type: "image/jpeg" }),
      "step_sti_scheduled.jpg"
    );
    uploadForm.append("published", "false");
    uploadForm.append("access_token", params.pageAccessToken);

    const upRes = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${params.pageId}/photos`,
      {
        method: "POST",
        body: uploadForm,
        signal: AbortSignal.timeout(25000),
      }
    );
    const upData = await upRes.json();
    if (upData?.error || !upData?.id) {
      return {
        ok: false,
        error:
          upData?.error?.message ||
          "อัปโหลดรูปภาพเตรียมตั้งเวลาลง Facebook Planner ไม่สำเร็จ",
      };
    }

    const mediaFbid = String(upData.id);

    // Step 2: Create native Scheduled Page Post in Meta Business Suite Content Planner
    const feedRes = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${params.pageId}/feed`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: params.captionText,
          attached_media: [{ media_fbid: mediaFbid }],
          published: false,
          scheduled_publish_time: params.scheduledUnix,
          access_token: params.pageAccessToken,
        }),
        signal: AbortSignal.timeout(20000),
      }
    );
    const feedData = await feedRes.json();
    if (feedData?.error || !feedData?.id) {
      return {
        ok: false,
        error:
          feedData?.error?.message ||
          "สร้างรายการตั้งเวลาโพสต์ใน Facebook Planner ไม่สำเร็จ",
      };
    }

    const postId = String(feedData.id);
    return {
      ok: true,
      postId,
      permalink: `https://www.facebook.com/${postId}`,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || "Facebook native schedule exception",
    };
  }
}

export async function updateExistingFacebookPostMessage(params: {
  fbPostId: string;
  pageAccessToken: string;
  captionText: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!params.fbPostId || !params.pageAccessToken) {
      return { ok: false, error: "Missing fbPostId or pageAccessToken" };
    }
    const res = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(
        params.fbPostId
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: params.captionText,
          access_token: params.pageAccessToken,
        }),
        signal: AbortSignal.timeout(15000),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (data?.error) {
      return { ok: false, error: data.error.message };
    }
    return { ok: Boolean(res.ok && data?.success !== false) };
  } catch (err: any) {
    return { ok: false, error: err?.message || "FB update message error" };
  }
}

export async function deleteScheduledFacebookPost(params: {
  fbPostId: string;
  pageAccessToken: string;
}): Promise<boolean> {
  try {
    if (!params.fbPostId || !params.pageAccessToken) return false;
    const res = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(
        params.fbPostId
      )}?access_token=${encodeURIComponent(params.pageAccessToken)}`,
      {
        method: "DELETE",
        signal: AbortSignal.timeout(12000),
      }
    );
    const data = await res.json().catch(() => ({}));
    return Boolean(res.ok && data?.success !== false);
  } catch {
    return false;
  }
}

export async function publishToFacebookPage(params: {
  pageId: string;
  pageAccessToken: string;
  jpegBuffer: Buffer;
  captionText: string;
  sourceUrl: string;
  postSourceInFirstComment: boolean;
}): Promise<{
  ok: boolean;
  postId?: string;
  permalink?: string;
  error?: string;
}> {
  try {
    const form = new FormData();
    form.append(
      "source",
      new Blob([new Uint8Array(params.jpegBuffer)], { type: "image/jpeg" }),
      "step_sti_news.jpg"
    );
    form.append("message", params.captionText);
    form.append("published", "true");
    form.append("access_token", params.pageAccessToken);

    const res = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${params.pageId}/photos`,
      {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(25000),
      }
    );
    const data = await res.json();
    if (data?.error || (!data?.post_id && !data?.id)) {
      return {
        ok: false,
        error: data?.error?.message || "โพสต์ขึ้น Facebook Page ไม่สำเร็จ",
      };
    }

    const postId = String(data.post_id || data.id);

    // Optional First Comment with original English research link (preserves main post organic reach!)
    if (params.postSourceInFirstComment && params.sourceUrl) {
      try {
        await fetch(
          `https://graph.facebook.com/${META_GRAPH_VERSION}/${postId}/comments`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              message: `อ่านรายละเอียดข่าวและงานวิจัยต้นฉบับเพิ่มเติมได้ที่: ${params.sourceUrl}`,
              access_token: params.pageAccessToken,
            }),
            signal: AbortSignal.timeout(10000),
          }
        );
      } catch {}
    }

    // Fetch live permalink
    let permalink = `https://www.facebook.com/${postId}`;
    try {
      const pRes = await fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/${postId}?fields=permalink_url&access_token=${encodeURIComponent(
          params.pageAccessToken
        )}`,
        { signal: AbortSignal.timeout(8000) }
      );
      const pData = await pRes.json();
      if (pData?.permalink_url) permalink = pData.permalink_url;
    } catch {}

    return { ok: true, postId, permalink };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Facebook publish exception" };
  }
}

export async function publishToInstagramBusiness(params: {
  igBusinessId: string;
  pageAccessToken: string;
  artworkPublicJpegUrl: string;
  captionText: string;
}): Promise<{
  ok: boolean;
  mediaId?: string;
  permalink?: string;
  error?: string;
}> {
  try {
    // 0. Pre-check live IG feed so duplicate posts are physically impossible
    const existingBefore = await findExistingRecentInstagramMediaByCaption({
      igBusinessId: params.igBusinessId,
      pageAccessToken: params.pageAccessToken,
      captionText: params.captionText,
    });
    if (existingBefore) {
      return {
        ok: true,
        mediaId: existingBefore.mediaId,
        permalink: existingBefore.permalink,
      };
    }

    // 1. Create IG Media Container (requires public HTTPS JPEG URL)
    const createRes = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${params.igBusinessId}/media`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          image_url: params.artworkPublicJpegUrl,
          caption: params.captionText,
          access_token: params.pageAccessToken,
        }),
        signal: AbortSignal.timeout(20000),
      }
    );
    const createData = await createRes.json();
    if (createData?.error || !createData?.id) {
      return {
        ok: false,
        error:
          createData?.error?.message || "สร้าง Instagram Media Container ไม่สำเร็จ",
      };
    }

    const creationId = String(createData.id);

    // 2. Poll container processing status until FINISHED (up to ~24s for @2x Retina JPEGs)
    for (let attempt = 0; attempt < 15; attempt++) {
      await new Promise((r) => setTimeout(r, 1600));
      const statusRes = await fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/${creationId}?fields=status_code,status&access_token=${encodeURIComponent(
          params.pageAccessToken
        )}`,
        { signal: AbortSignal.timeout(8000) }
      );
      const statusData = await statusRes.json();
      if (statusData?.status_code === "FINISHED") break;
      if (statusData?.status_code === "ERROR") {
        return {
          ok: false,
          error: statusData?.status || "Instagram ประมวลผลรูปภาพไม่สำเร็จ",
        };
      }
    }

    // 2.5 Re-check live IG feed right before media_publish (catches any parallel container that finished 1s earlier!)
    const existingRightBeforePub =
      await findExistingRecentInstagramMediaByCaption({
        igBusinessId: params.igBusinessId,
        pageAccessToken: params.pageAccessToken,
        captionText: params.captionText,
      });
    if (existingRightBeforePub) {
      return {
        ok: true,
        mediaId: existingRightBeforePub.mediaId,
        permalink: existingRightBeforePub.permalink,
      };
    }

    // 3. Publish IG Media Container
    const pubRes = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${params.igBusinessId}/media_publish`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          creation_id: creationId,
          access_token: params.pageAccessToken,
        }),
        signal: AbortSignal.timeout(20000),
      }
    );
    const pubData = await pubRes.json();
    if (pubData?.error || !pubData?.id) {
      return {
        ok: false,
        error: pubData?.error?.message || "โพสต์ขึ้น Instagram ไม่สำเร็จ",
      };
    }

    const mediaId = String(pubData.id);
    let permalink = "https://www.instagram.com/";
    try {
      const linkRes = await fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/${mediaId}?fields=permalink&access_token=${encodeURIComponent(
          params.pageAccessToken
        )}`,
        { signal: AbortSignal.timeout(8000) }
      );
      const linkData = await linkRes.json();
      if (linkData?.permalink) permalink = linkData.permalink;
    } catch {}

    return { ok: true, mediaId, permalink };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Instagram publish exception" };
  }
}

export async function publishApprovedPostToMeta(params: {
  post: NewsroomPostRecord;
  jpegBuffer?: Buffer | null;
  settings: NewsroomSettings;
}): Promise<{
  ok: boolean;
  fbPostId?: string;
  fbPermalink?: string;
  igMediaId?: string;
  igPermalink?: string;
  errors: string[];
}> {
  const errors: string[] = [];
  let fbPostId: string | undefined;
  let fbPermalink: string | undefined;
  let igMediaId: string | undefined;
  let igPermalink: string | undefined;

  const token = params.settings.metaPageAccessToken || "";
  if (!token) {
    return {
      ok: false,
      errors: ["ยังไม่ได้ตั้งค่า Meta Page Access Token ในระบบหลังบ้าน"],
    };
  }

  const cleanLinkFreeCaption = sanitizeCaptionRemoveAllLinks({
    captionText: params.post.captionText,
    sourceName: params.post.sourceName,
    photoCredit: params.post.photoCredit,
    sourceUrl: params.post.sourceUrl,
    isMonthlyHighlights: params.post.slot === "monthly_highlights",
  });

  // 1. Publish to Facebook Page (or finalize already-scheduled / already-posted FB post without EVER double-posting!)
  // Every scheduled/approved post MUST publish to BOTH FB and IG whenever connected!
  const wantFb = Boolean(params.settings.metaPageId);
  const wantIg = Boolean(params.settings.metaIgBusinessId);

  const isVideo = params.post.mediaFormat === "video";
  const videoUrl = params.post.videoPublicUrl || "";

  if (wantFb && params.settings.metaPageId) {
    if (params.post.fbPostId) {
      fbPostId = params.post.fbPostId;
      fbPermalink =
        params.post.fbPermalink || `https://www.facebook.com/${fbPostId}`;

      try {
        const pRes = await fetch(
          `https://graph.facebook.com/${META_GRAPH_VERSION}/${fbPostId}?fields=permalink_url&access_token=${encodeURIComponent(
            token
          )}`,
          { signal: AbortSignal.timeout(8000) }
        );
        const pData = await pRes.json();
        if (pData?.permalink_url) fbPermalink = pData.permalink_url;
      } catch {}
    } else if (isVideo) {
      const fbVid = await publishVideoToFacebookPage({
        pageId: params.settings.metaPageId,
        pageAccessToken: token,
        videoPublicUrl: videoUrl,
        captionText: cleanLinkFreeCaption,
      });
      if (fbVid.ok) {
        fbPostId = fbVid.postId;
        fbPermalink = fbVid.permalink;
      } else if (fbVid.error) {
        errors.push(`Facebook Video: ${fbVid.error}`);
      }
    } else if (params.jpegBuffer) {
      const fbRes = await publishToFacebookPage({
        pageId: params.settings.metaPageId,
        pageAccessToken: token,
        jpegBuffer: params.jpegBuffer,
        captionText: cleanLinkFreeCaption,
        sourceUrl: params.post.sourceUrl,
        postSourceInFirstComment: false,
      });
      if (fbRes.ok) {
        fbPostId = fbRes.postId;
        fbPermalink = fbRes.permalink;
      } else if (fbRes.error) {
        errors.push(`Facebook: ${fbRes.error}`);
      }
    }
  }

  // 2. ALWAYS publish to Linked Instagram Business Account (@cmustep) on EVERY post (Photo or Video Reel)!
  if (wantIg && params.settings.metaIgBusinessId) {
    if (params.post.igMediaId) {
      igMediaId = params.post.igMediaId;
      igPermalink = params.post.igPermalink || "https://www.instagram.com/cmustep/";
    } else {
      let cleanIgCaption = cleanLinkFreeCaption;
      if (cleanIgCaption.length > 2180) {
        cleanIgCaption = `${cleanIgCaption.slice(0, 2175)}...`;
      }
      const igRes = isVideo
        ? await publishReelToInstagramBusiness({
            igBusinessId: params.settings.metaIgBusinessId,
            pageAccessToken: token,
            videoPublicUrl: videoUrl,
            captionText: cleanIgCaption,
          })
        : await publishToInstagramBusiness({
            igBusinessId: params.settings.metaIgBusinessId,
            pageAccessToken: token,
            artworkPublicJpegUrl: params.post.artworkPublicUrl,
            captionText: cleanIgCaption,
          });
      if (igRes.ok) {
        igMediaId = igRes.mediaId;
        igPermalink = igRes.permalink;
      } else if (igRes.error) {
        errors.push(`Instagram: ${igRes.error}`);
      }
    }
  }

  const fbSatisfied = !wantFb || Boolean(fbPostId);
  const igSatisfied = !wantIg || Boolean(igMediaId);
  return {
    ok: fbSatisfied && igSatisfied && errors.length === 0,
    fbPostId,
    fbPermalink,
    igMediaId,
    igPermalink,
    errors,
  };
}
