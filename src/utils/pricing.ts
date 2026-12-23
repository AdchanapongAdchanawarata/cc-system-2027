// Standard STeP Fastwork Service Pricing reference & lookup utility

export type ServicePriceItem = {
  unit: string;
  service_name: string;
  standard_price: number;
  lead_time_days?: number; // ระยะเวลาเฉลี่ยในการทำงาน / สั่งล่วงหน้าตามเกณฑ์มาตรฐาน (วัน)
  description?: string;
};

export const DEFAULT_STEP_PRICING: ServicePriceItem[] = [
  // --- Creative Designer ---
  { unit: 'creative', service_name: 'Logo Design', standard_price: 2500, lead_time_days: 7, description: 'ออกแบบตราสัญลักษณ์แบรนด์ พร้อมกำหนดสีและฟอนต์หลัก' },
  { unit: 'creative', service_name: 'Key Visual (KV)', standard_price: 3500, lead_time_days: 5, description: 'ออกแบบภาพสื่อสารหลัก (Mood & Tone) เพื่อใช้เป็นต้นแบบในการทำสื่ออื่นๆ ในแคมเปญ' },
  { unit: 'creative', service_name: 'Print Poster / Flyer', standard_price: 750, lead_time_days: 5, description: 'ออกแบบใบปลิวหรือโปสเตอร์ 1 หน้า' },
  { unit: 'creative', service_name: 'Brochure / Leaflet', standard_price: 1200, lead_time_days: 5, description: 'ออกแบบแผ่นพับ 2-3 พับ (4-6 หน้า) จัดวางเนื้อหาและรูปภาพ' },
  { unit: 'creative', service_name: 'Backdrop (ฉากหลัง)', standard_price: 2500, lead_time_days: 5, description: 'ออกแบบภาพกราฟิกขนาดใหญ่สำหรับฉากหลังถ่ายรูปในอีเวนต์' },
  { unit: 'creative', service_name: 'Book Layout (≤10 หน้า)', standard_price: 2500, lead_time_days: 7, description: 'วางโครงสร้างหน้าและจัดอาร์ตเวิร์กเนื้อหาจำนวนไม่เกิน 10 หน้า' },
  { unit: 'creative', service_name: 'Book Layout (≥10 หน้า)', standard_price: 5500, lead_time_days: 10, description: 'วางโครงสร้างหน้าและจัดอาร์ตเวิร์กเนื้อหาจำนวนมากกว่า 10 หน้า' },
  { unit: 'creative', service_name: 'Packaging (ครบวงจร)', standard_price: 10000, lead_time_days: 10, description: 'ออกแบบโครงสร้างกล่อง/บรรจุภัณฑ์เชิงซ้อน พร้อมกราฟิกทุกด้าน' },
  { unit: 'creative', service_name: 'Website Full Design', standard_price: 15000, lead_time_days: 14, description: 'ออกแบบหน้าตาเว็บไซต์ (UI/UX) ทุกหน้า (ไม่รวมการเขียนโปรแกรม)' },
  { unit: 'creative', service_name: 'Exhibition Design (Small)', standard_price: 4500, lead_time_days: 7, description: 'ออกแบบบูธหรือนิทรรศการขนาดเล็ก (พื้นที่ ≥10 ตร.ม.)' },
  { unit: 'creative', service_name: '3D Render Visualization', standard_price: 2500, lead_time_days: 5, description: 'ปั้นโมเดลและเรนเดอร์ภาพเสมือนจริง 3 มิติ (ราคาต่อภาพ)' },
  { unit: 'creative', service_name: 'Signage Design (Small/Big)', standard_price: 1000, lead_time_days: 3, description: 'ออกแบบป้ายบอกทางหรือป้ายโฆษณา (ขนาดเล็ก/ขนาดใหญ่)' },
  { unit: 'creative', service_name: 'ถ่ายภาพผลิตภัณฑ์ (Product Photography)', standard_price: 3500, lead_time_days: 5, description: 'ถ่ายภาพสินค้าในสตูดิโอ จัดแสง จัดองค์ประกอบ (Styling) และรีทัชภาพเพื่อใช้ในสื่อโฆษณา' },
  { unit: 'creative', service_name: 'ถ่ายภาพบุคคล (Portrait Photography)', standard_price: 3000, lead_time_days: 3, description: 'ถ่ายภาพผู้บริหารหรือพนักงานในสตูดิโอ เพื่อใช้ในงาน PR หรือ Profile องค์กร พร้อมบริการรีทัชผิวและแสง' },
  { unit: 'creative', service_name: 'Product Design', standard_price: 20000, lead_time_days: 14, description: 'ออกแบบผลิตภัณฑ์เชิงสร้างสรรค์' },
  { unit: 'creative', service_name: 'อื่นๆ (Others)', standard_price: 1500, lead_time_days: 5, description: 'งานออกแบบหรือบริการอื่นๆ นอกเหนือจากที่ระบุไว้' },

  // --- PR (Public Relations & Event Coverage) ---
  { unit: 'pr', service_name: 'ข่าวประชาสัมพันธ์บริการ (RSP)', standard_price: 1500, lead_time_days: 3, description: 'ข่าวเครือข่าย RSP ภาคเหนือ' },
  { unit: 'pr', service_name: 'ข่าวการประชาสัมพันธ์กิจกรรม/โครงการ (Pre PR)', standard_price: 1500, lead_time_days: 3, description: 'การโปรโมทก่อนเริ่มงานหรือโครงการ' },
  { unit: 'pr', service_name: 'ข่าวการจัดกิจกรรม/โครงการ', standard_price: 1500, lead_time_days: 3, description: 'ข่าวรายงานผลการจัดกิจกรรมหรือโครงการ' },
  { unit: 'pr', service_name: 'ข่าวการจัดประชุม/อบรม/สัมมนา', standard_price: 1500, lead_time_days: 3, description: 'ข่าวงานประชุม การอบรม หรือสัมมนา' },
  { unit: 'pr', service_name: 'ข่าวเกี่ยวกับผู้บริหาร', standard_price: 1500, lead_time_days: 3, description: 'ข่าวภารกิจหรือการแถลงของผู้บริหาร' },
  { unit: 'pr', service_name: 'ข่าวการรับรางวัล', standard_price: 1500, lead_time_days: 3, description: 'ข่าวความสำเร็จหรือการรับรางวัลต่างๆ' },
  { unit: 'pr', service_name: 'ข่าวศึกษาดูงาน', standard_price: 1500, lead_time_days: 3, description: 'ข่าวการต้อนรับคณะศึกษาดูงาน' },
  { unit: 'pr', service_name: 'Press Release (ข่าวแจกสื่อมวลชน)', standard_price: 1500, lead_time_days: 3, description: 'เขียนข่าวประชาสัมพันธ์ภาษาไทยเพื่อส่งสื่อ' },
  { unit: 'pr', service_name: 'Media Management (ดูแลสื่อมวลชน)', standard_price: 15000, lead_time_days: 7, description: 'เชิญสื่อ, ดูแลหน้างาน, จัดการค่าเดินทาง/เบี้ยเลี้ยงสื่อ' },
  { unit: 'pr', service_name: 'Stage Management (จัดการเวที)', standard_price: 3500, lead_time_days: 5, description: 'จัดคิวเวที, ลำดับผู้กล่าว, ดูแลความเรียบร้อยพิธีการ' },
  { unit: 'pr', service_name: 'MOU / Event Coverage', standard_price: 2500, lead_time_days: 3, description: 'ถ่ายภาพ + เขียนข่าวสั้น + โพสต์โซเชียล' },
  { unit: 'pr', service_name: 'สนับสนุนการจัดกิจกรรม (Support Event)', standard_price: 2500, lead_time_days: 3, description: 'งานสนับสนุนและบริการสื่อสารอื่นๆ' },
  { unit: 'pr', service_name: 'อื่นๆ (โปรดระบุ)', standard_price: 1500, lead_time_days: 3, description: 'งานประชาสัมพันธ์อื่นๆ นอกเหนือจากที่ระบุ' },

  // --- Content Creator ---
  { unit: 'content', service_name: 'Creative Content Idea', standard_price: 5000, lead_time_days: 5, description: 'คิดธีม/ไอเดีย/ Event & Campaign' },
  { unit: 'content', service_name: 'บทความสั้น + ภาพประกอบ', standard_price: 800, lead_time_days: 3, description: 'ความยาว 300 - 500 คำ (โพสต์โซเชียล)' },
  { unit: 'content', service_name: 'บทความยาว + ภาพประกอบ', standard_price: 2500, lead_time_days: 5, description: 'ความยาว 800 - 1,200 คำ (บทความ SEO/Blog)' },
  { unit: 'content', service_name: 'ตัดต่อคลิปสั้น (Short-form)', standard_price: 1500, lead_time_days: 3, description: 'ความยาว 15 - 60 วินาที (TikTok/Reels)' },
  { unit: 'content', service_name: 'ถ่ายทำวิดีโอสั้น โปรโมตการบริการ', standard_price: 2500, lead_time_days: 5, description: 'ถ่ายทำคลิปวิดีโอเพื่อนำเสนอหรือแนะนำบริการ' },
  { unit: 'content', service_name: 'ถ่ายทำวิดีโอสั้น มีการสัมภาษณ์', standard_price: 3500, lead_time_days: 5, description: 'ถ่ายทำคลิปวิดีโอในรูปแบบการสัมภาษณ์บุคคล' },
  { unit: 'content', service_name: 'ถ่ายทำวิดีโอสั้น Talk Spective', standard_price: 3500, lead_time_days: 5, description: 'ถ่ายทำคลิปพูดคุยหรือแชร์มุมมองในประเด็นต่างๆ' },
  { unit: 'content', service_name: 'Copywriting / Storytelling', standard_price: 1500, lead_time_days: 3, description: 'การเขียนคำโฆษณาหรือการเล่าเรื่องเพื่อดึงดูดความสนใจ' },
  { unit: 'content', service_name: 'Boost Post เพื่อประชาสัมพันธ์', standard_price: 1000, lead_time_days: 2, description: 'การโปรโมตโพสต์เพื่อเพิ่มการเข้าถึงกลุ่มเป้าหมาย' },
  { unit: 'content', service_name: 'อื่นๆ (โปรดระบุ)', standard_price: 1000, lead_time_days: 3, description: 'งานบริการคอนเทนต์อื่นๆ นอกเหนือจากที่ระบุไว้' },

  // --- Internal ---
  { unit: 'internal', service_name: 'ทำใบเสนอราคา', standard_price: 100, lead_time_days: 2, description: 'สร้างและออกเอกสารใบเสนอราคา (Quotation) ตามมาตรฐาน STeP CMU' },
  { unit: 'internal', service_name: 'งานเอกสาร/การเงินโครงการ', standard_price: 1500, lead_time_days: 3, description: 'ทำงานเอกสาร/การเงินโครงการที่เกี่ยวข้องกับการจัดซื้อจัดจ้าง' },
  { unit: 'internal', service_name: 'งานขึ้นรูป Proposal / TOR', standard_price: 5000, lead_time_days: 7, description: 'ทำงานเอกสาร กราฟิก ภาพประกอบ ทีเดียอื่นๆ เพื่อประกอบการ...' },
  { unit: 'internal', service_name: 'งาน Admin / STeP + RSP', standard_price: 1000, lead_time_days: 2, description: 'งาน Admin จัดการข้อมูลหลังบ้าน Social Media ของ STeP แ...' },
  { unit: 'internal', service_name: 'งาน Admin / Talk Spective', standard_price: 1000, lead_time_days: 2, description: 'งาน Admin หลังบ้าน Social Media ของ Talk Spective' },
  { unit: 'internal', service_name: 'เตรียมงาน VDO / STeP + RSP', standard_price: 1000, lead_time_days: 3, description: 'เตรียมงาน สถานที่ ทำคอนเทนต์ VDO / STeP + RSP' },
  { unit: 'internal', service_name: 'เตรียมงาน VDO / Talk Spective', standard_price: 1000, lead_time_days: 3, description: 'เตรียมงาน สถานที่ ทำคอนเทนต์ VDO / Talk Spective' },
  { unit: 'internal', service_name: 'บทความ / ภาพประกอบ ของ STeP + RSP', standard_price: 1500, lead_time_days: 3, description: 'บทความ / ภาพประกอบ คอนเทนต์ PR ของ STeP + RSP' },
  { unit: 'internal', service_name: 'บทความ / ภาพประกอบ ของ Talk Spective', standard_price: 1500, lead_time_days: 3, description: 'บทความ / ภาพประกอบ คอนเทนต์ PR ของ Talk Spective' },
  { unit: 'internal', service_name: 'งานให้คำปรึกษาเชิงสร้างสรรค์', standard_price: 1500, lead_time_days: 3, description: 'งานให้คำปรึกษาที่เกี่ยวข้องกับงานสร้างสรรค์ ออกแบบ คอนเทน...' },
  { unit: 'internal', service_name: 'งานจัดทำ / แก้ไข Presentation', standard_price: 5000, lead_time_days: 5, description: 'งานจัดทำ / แก้ไข สไลด์ Presentation' },
  { unit: 'internal', service_name: 'งานวิทยากร', standard_price: 5000, lead_time_days: 7, description: 'เป็นวิทยากรให้กับหน่วยงาน โครงการ กิจกรรมต่างๆ' },
  { unit: 'internal', service_name: 'ดูแล / ประสานงานนักข่าว', standard_price: 3000, lead_time_days: 3, description: 'ดูแลประสานงานนักข่าว เพื่อมาทำข่าวให้กับโครงการ กิจกรรม' },
  { unit: 'internal', service_name: 'ประสานงานโครงการ', standard_price: 1500, lead_time_days: 3, description: 'ช่วยประสานงานโครงการของคนภายในทีมและองค์กร นอกเหนือ...' },
  { unit: 'internal', service_name: 'เขียนข่าว ( นอกเหนือจาก Task งาน )', standard_price: 1500, lead_time_days: 3, description: 'เขียนข่าว ที่ได้รับมอบหมายนอกเหนือจาก Task งานที่มีอยู่เดิม' },
  { unit: 'internal', service_name: 'เขียน Press Release ( นอกเหนือจาก Task งาน )', standard_price: 1500, lead_time_days: 3, description: 'เขียน Press Release ที่ได้รับมอบหมายนอกเหนือจาก Task งา...' },
  { unit: 'internal', service_name: 'ทำงานลงพื้นที่ / นอกสถานที่ ( นอกเหนือจาก Task งาน )', standard_price: 5000, lead_time_days: 5, description: 'ทำงานลงพื้นที่ ที่นอกเหนือจาก Task งาน เช่น ถ่ายภาพนอกสถา...' },
  { unit: 'internal', service_name: 'ดูแล / ประสานงาน KOL INFLU', standard_price: 1500, lead_time_days: 5, description: 'ดูแลประสานงาน KOL INFLU เพื่อมาทำข่าวให้กับโครงการ กิจก...' },
  { unit: 'internal', service_name: 'ช่วยงาน Event', standard_price: 3000, lead_time_days: 3, description: 'ช่วยงาน Event ในพื้นที่ / นอกพื้นที่ ของทีมและองค์กร' },
  { unit: 'internal', service_name: 'เตรียมงานที่ Whoop Studio', standard_price: 1500, lead_time_days: 3, description: 'เตรียมงาน ถ่ายภาพ คอนเทนต์ PR ที่ Whoop Studio' },
  { unit: 'internal', service_name: 'ถ่ายภาพ ทำข่าว / ถ่ายวีดีโอ ( นอกเหนือจาก Task งาน )', standard_price: 1500, lead_time_days: 3, description: 'ถ่ายภาพ ทำข่าว / ถ่ายวีดีโอ ที่อยู่นอกเหนือจาก Task งาน' },
  { unit: 'internal', service_name: 'ติดตามผู้บริหาร ตามภารกิจขององค์กร ( นอกเหนือจาก Task งาน )', standard_price: 1500, lead_time_days: 3, description: 'งานติดตามผู้บริหาร ตามภารกิจขององค์กร เช่น PR คอนเทนต์ ...' },
  { unit: 'internal', service_name: 'ตัดต่องาน VDO / Talk Spective', standard_price: 3000, lead_time_days: 5, description: 'ตัดต่องาน ทำคอนเทนต์ VDO / Talk Spective' },
  { unit: 'internal', service_name: 'ตัดต่องาน VDO / STeP + RSP', standard_price: 3000, lead_time_days: 5, description: 'ตัดต่องาน ทำคอนเทนต์ VDO / STeP + RSP' },
  { unit: 'internal', service_name: 'ได้รับมอบหมายให้ทำงานในวันหยุด เสาร์ - อาทิตย์ ชดเชย', standard_price: 3000, lead_time_days: 3, description: 'ได้รับมอบหมายจากผู้บังคับบัญชาให้ทำงานในวันหยุด เสาร์ - อาทิตย์ ชดเชย' },
  { unit: 'internal', service_name: 'ให้คำปรึกษา / รับโจทย์ ผู้ประกอบการ', standard_price: 1000, lead_time_days: 3, description: 'ให้คำปรึกษา / รับโจทย์ ผู้ประกอบการ ทั้งงาน ออกแบบ คอนเทนต์ PR' },
  { unit: 'internal', service_name: 'PM โครงการของ CC', standard_price: 50000, lead_time_days: 14, description: 'PM โครงการของ CC (รายรับ ต้นทุน กำไร พร้อมระบุ DESIGN / CONTENT / PR)' }
];

import { getCloudJson, setCloudJson, CLOUD_KEYS } from "./cloudSyncService";

// In-memory O(1) RAM caches to avoid repeated localStorage IPC + JSON.parse + O(N^2) scans during render loops
let _ramCachedRawPricingJson: string | null = null;
let _ramCachedPricingList: ServicePriceItem[] | null = null;
const _ramStandardLeadTimeCache = new Map<string, number>();

export function invalidatePricingRamCache(): void {
  _ramCachedRawPricingJson = null;
  _ramCachedPricingList = null;
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (!e.key || e.key === 'cc_service_pricing') {
      invalidatePricingRamCache();
    }
  });
}

export function getStandardLeadTimeForService(serviceName?: string): number {
  if (!serviceName) return 3;
  const normalized = serviceName.toLowerCase().trim();
  const hit = _ramStandardLeadTimeCache.get(normalized);
  if (hit !== undefined) return hit;

  const matched = DEFAULT_STEP_PRICING.find(d => 
    d.service_name.toLowerCase() === normalized ||
    normalized.includes(d.service_name.toLowerCase()) ||
    d.service_name.toLowerCase().includes(normalized)
  );
  const val = matched?.lead_time_days || 3;
  _ramStandardLeadTimeCache.set(normalized, val);
  return val;
}

export function mergeWithStandardLeadTimes(list: ServicePriceItem[]): ServicePriceItem[] {
  // If list is legacy where all items were 3 or undefined
  const nonThreeCount = list.filter(item => typeof item.lead_time_days === 'number' && item.lead_time_days !== 3).length;
  const isLegacyAllThree = nonThreeCount === 0 && list.length > 5;

  return list.map(item => {
    const defaultLeadTime = getStandardLeadTimeForService(item.service_name);
    if (typeof item.lead_time_days !== 'number' || isLegacyAllThree) {
      return { ...item, lead_time_days: defaultLeadTime };
    }
    return item;
  });
}

export function getActivePricingList(): ServicePriceItem[] {
  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem('cc_service_pricing');
      if (cached && cached === _ramCachedRawPricingJson && _ramCachedPricingList) {
        return _ramCachedPricingList;
      }
      if (!cached && _ramCachedRawPricingJson === '__DEFAULT__' && _ramCachedPricingList) {
        return _ramCachedPricingList;
      }
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const merged = mergeWithStandardLeadTimes(parsed);
          const wasLegacy = parsed.filter((item: any) => typeof item.lead_time_days === 'number' && item.lead_time_days !== 3).length === 0;
          if (wasLegacy) {
            const nextRaw = JSON.stringify(merged);
            localStorage.setItem('cc_service_pricing', nextRaw);
            _ramCachedRawPricingJson = nextRaw;
          } else {
            _ramCachedRawPricingJson = cached;
          }
          _ramCachedPricingList = merged;
          return merged;
        }
      }
      _ramCachedRawPricingJson = '__DEFAULT__';
      _ramCachedPricingList = DEFAULT_STEP_PRICING;
      return DEFAULT_STEP_PRICING;
    } catch {}
  }
  return DEFAULT_STEP_PRICING;
}

export async function fetchPricingFromCloud(): Promise<ServicePriceItem[]> {
  const cloudData = await getCloudJson<ServicePriceItem[]>(
    CLOUD_KEYS.SERVICE_PRICING,
    'cc_service_pricing',
    DEFAULT_STEP_PRICING
  );
  if (cloudData && Array.isArray(cloudData) && cloudData.length > 0) {
    const merged = mergeWithStandardLeadTimes(cloudData);
    const wasLegacy = cloudData.filter(item => typeof item.lead_time_days === 'number' && item.lead_time_days !== 3).length === 0;
    if (wasLegacy) {
      savePricingToCloud(merged).catch(() => {});
      if (typeof window !== 'undefined') {
        localStorage.setItem('cc_service_pricing', JSON.stringify(merged));
      }
    }
    _ramCachedPricingList = merged;
    if (typeof window !== 'undefined') {
      _ramCachedRawPricingJson = localStorage.getItem('cc_service_pricing') || JSON.stringify(merged);
    }
    return merged;
  }
  return DEFAULT_STEP_PRICING;
}

export async function savePricingToCloud(list: ServicePriceItem[]): Promise<boolean> {
  invalidatePricingRamCache();
  const res = await setCloudJson(
    CLOUD_KEYS.SERVICE_PRICING,
    list,
    'cc_service_pricing'
  );
  invalidatePricingRamCache();
  return res.success;
}

export function normalizeServiceCategoryAlias(rawCategory?: string): string {
  if (!rawCategory) return "";
  let cat = rawCategory.trim();
  // แก้คำสะกดผิด Brackdrop -> Backdrop ถาวร
  if (/brackdrop/i.test(cat)) {
    cat = cat.replace(/brackdrop/gi, "Backdrop");
  }
  const lower = cat.toLowerCase();
  if (lower.includes("ฉากหลัง") || lower.includes("backdrop") || lower.includes("แบลคดรอป") || lower.includes("แบ็คดรอป")) {
    return "Backdrop (ฉากหลัง)";
  }
  if (lower === "ออกแบบผลิตภัณฑ์") return "Product Design";
  if (lower === "ออกแบบบรรจุภัณฑ์") return "Packaging (ครบวงจร)";
  if (lower === "ออกแบบสื่อสิ่งพิมพ์") return "Brochure / Leaflet";
  if (lower === "ออกแบบตราสัญลักษณ์" || lower.includes("ออกแบบอัตลักษณ์")) return "Logo Design";
  if (
    lower.includes("ข่าวผู้บริหารเข้าร่วม") ||
    lower.includes("ข่าวผู้บริหารกระทรวง") ||
    lower.includes("ข่าวประชาสัมพันธ์") ||
    lower.includes("ข่าว success case")
  ) {
    return "ข่าวการจัดกิจกรรม/โครงการ";
  }
  return cat;
}

export function getStandardPriceForTask(unit: string | undefined, category: string | undefined, projectName?: string): number | null {
  const canonicalCat = normalizeServiceCategoryAlias(category);
  const normalizedCat = canonicalCat.toLowerCase().trim();
  const normalizedProj = (projectName || '').toLowerCase().trim();

  // กฎเหล็ก: ทำใบเสนอราคา คิดราคา savecost 100 บาทเสมอ
  if (
    normalizedCat.includes("ใบเสนอราคา") ||
    normalizedCat.includes("ใบเสนราคา") ||
    normalizedCat.includes("quotation") ||
    normalizedProj.startsWith("[quotation]") ||
    normalizedProj.includes("ใบเสนอราคา") ||
    normalizedProj.includes("ใบเสนราคา")
  ) {
    return 100;
  }

  if (normalizedCat.includes("ให้คำปรึกษาด้านการออกแบบ") || normalizedProj.startsWith("[ศูนย์ออกแบบนวัตกรรม]")) {
    return 3500;
  }

  const list = getActivePricingList();
  const normalizedUnit = (unit || '').toLowerCase().trim();

  // 1. Direct match with category and unit
  if (normalizedCat) {
    const directMatch = list.find(p => 
      p.unit.toLowerCase() === normalizedUnit && 
      (p.service_name.toLowerCase() === normalizedCat || 
       normalizedCat.includes(p.service_name.toLowerCase()) || 
       p.service_name.toLowerCase().includes(normalizedCat))
    );
    if (directMatch) return directMatch.standard_price;
  }

  // 2. Fallback match with any unit if unit didn't match
  if (normalizedCat) {
    const crossUnitMatch = list.find(p => 
      p.service_name.toLowerCase() === normalizedCat || 
      normalizedCat.includes(p.service_name.toLowerCase()) || 
      p.service_name.toLowerCase().includes(normalizedCat)
    );
    if (crossUnitMatch) return crossUnitMatch.standard_price;
  }

  // 3. Fallback match with project name keywords if category was empty or unmatched
  if (normalizedProj) {
    if (
      normalizedProj.includes("backdrop") ||
      normalizedProj.includes("brackdrop") ||
      normalizedProj.includes("ฉากหลัง") ||
      normalizedProj.includes("แบลคดรอป") ||
      normalizedProj.includes("แบ็คดรอป")
    ) {
      const bd = list.find(p => p.service_name.toLowerCase().includes("backdrop"));
      return bd ? bd.standard_price : 2500;
    }
    if (
      normalizedProj.includes("จัดซื้อ") ||
      normalizedProj.includes("จัดจ้าง") ||
      normalizedProj.includes("เอกสารการเงิน")
    ) {
      const docItem = list.find(p => p.service_name.includes("งานเอกสาร/การเงินโครงการ"));
      return docItem ? docItem.standard_price : 1500;
    }

    const projMatch = list.find(p => 
      (normalizedUnit ? p.unit.toLowerCase() === normalizedUnit : true) &&
      (normalizedProj.includes(p.service_name.toLowerCase()) || 
       (p.service_name.toLowerCase().includes('วิดีโอ') && normalizedProj.includes('วิดีโอ')) ||
       (p.service_name.toLowerCase().includes('ถ่ายภาพ') && normalizedProj.includes('ถ่ายภาพ')) ||
       (p.service_name.toLowerCase().includes('ข่าว') && normalizedProj.includes('ข่าว')) ||
       (p.service_name.toLowerCase().includes('บทความ') && normalizedProj.includes('บทความ')) ||
       (p.service_name.toLowerCase().includes('poster') && (normalizedProj.includes('โปสเตอร์') || normalizedProj.includes('poster'))))
    );
    if (projMatch) return projMatch.standard_price;
  }

  return null;
}

/**
 * ค้นหาระยะเวลาทำงานมาตรฐานเฉลี่ย (วัน) / Lead Time ตามประเภทงาน
 * เพื่อใช้เป็นระยะเวลามาตรฐานในการตัดสิน "งานด่วน" อย่างเป็นธรรมและเป็นกลาง (Fair & Objective Criteria)
 * เช่น โปสเตอร์กำหนด 5 วัน, PR กำหนด 3 วัน
 */
export function getLeadTimeForTask(unit: string | undefined, category: string | undefined, projectName?: string): number {
  const list = getActivePricingList();
  const normalizedUnit = (unit || '').toLowerCase().trim();
  const normalizedCat = normalizeServiceCategoryAlias(category).toLowerCase().trim();
  const normalizedProj = (projectName || '').toLowerCase().trim();

  // 1. Direct match with category and unit
  if (normalizedCat) {
    const directMatch = list.find(p => 
      p.unit.toLowerCase() === normalizedUnit && 
      (p.service_name.toLowerCase() === normalizedCat || 
       normalizedCat.includes(p.service_name.toLowerCase()) || 
       p.service_name.toLowerCase().includes(normalizedCat))
    );
    if (directMatch && typeof directMatch.lead_time_days === 'number' && directMatch.lead_time_days > 0) {
      return directMatch.lead_time_days;
    }
  }

  // 2. Fallback match with any unit
  if (normalizedCat) {
    const crossUnitMatch = list.find(p => 
      p.service_name.toLowerCase() === normalizedCat || 
      normalizedCat.includes(p.service_name.toLowerCase()) || 
      p.service_name.toLowerCase().includes(normalizedCat)
    );
    if (crossUnitMatch && typeof crossUnitMatch.lead_time_days === 'number' && crossUnitMatch.lead_time_days > 0) {
      return crossUnitMatch.lead_time_days;
    }
  }

  // 3. Fallback match with project name keywords
  if (normalizedProj) {
    const projMatch = list.find(p => 
      (normalizedUnit ? p.unit.toLowerCase() === normalizedUnit : true) &&
      (normalizedProj.includes(p.service_name.toLowerCase()) || 
       (p.service_name.toLowerCase().includes('วิดีโอ') && (normalizedProj.includes('วิดีโอ') || normalizedProj.includes('video'))) ||
       (p.service_name.toLowerCase().includes('ถ่ายภาพ') && (normalizedProj.includes('ถ่ายภาพ') || normalizedProj.includes('photo'))) ||
       (p.service_name.toLowerCase().includes('ข่าว') && normalizedProj.includes('ข่าว')) ||
       (p.service_name.toLowerCase().includes('บทความ') && normalizedProj.includes('บทความ')) ||
       (p.service_name.toLowerCase().includes('poster') && (normalizedProj.includes('โปสเตอร์') || normalizedProj.includes('poster'))))
    );
    if (projMatch && typeof projMatch.lead_time_days === 'number' && projMatch.lead_time_days > 0) {
      return projMatch.lead_time_days;
    }
  }

  // ค่ามาตรฐานตามยูนิตทั่วไปหากไม่ตรงกับรายการใด
  if (normalizedUnit.includes('creative') || normalizedUnit.includes('design')) return 5;
  if (normalizedUnit.includes('content')) return 4;
  if (normalizedUnit.includes('pr')) return 3;
  return 3;
}

/**
 * ตรวจสอบว่าเป็นงานภายใน (Internal Task) หรือไม่
 */
export function isInternalTask(brief: {
  unit?: string | null;
  project_name?: string | null;
  details?: any;
}): boolean {
  if (!brief) return false;
  const unit = (brief.unit || brief.details?.unit || '').toLowerCase().trim();
  // External service units are strictly NEVER internal
  if (['creative', 'content', 'pr', 'design'].includes(unit)) return false;

  if (unit === 'internal') return true;
  if (brief.details?.source === 'internal' || brief.details?.is_internal === true) return true;
  const taskCode = (brief.details?.task_code || brief.details?.project_code || brief.details?.job_code || '').toString().toUpperCase();
  if (taskCode.startsWith('INT') || taskCode.startsWith('IT')) return true;
  const requesterEmail = (brief.details?.requester_email || (brief as any).requester_email || '').toString().toLowerCase();
  if (requesterEmail === 'internal@step.cmu.ac.th') return true;
  return false;
}

/**
 * ตรวจสอบว่าเป็นงานประเภท ให้คำปรึกษา / รับโจทย์ ผู้ประกอบการ หรือรหัส IDC หรือไม่
 */
export function isIdcOrEntrepreneurTask(brief: {
  unit?: string | null;
  project_name?: string | null;
  details?: any;
}): boolean {
  if (!brief) return false;
  const details = brief.details || {};
  const taskCode = (
    details.task_code ||
    details.idc_code ||
    details.job_code ||
    details.project_code ||
    ''
  ).toString().toUpperCase().trim();

  const projectName = (brief.project_name || '').toString().toUpperCase();
  const source = (details.source || '').toString().toLowerCase();
  const category = (details.category || details.service_category || details.service_type || '').toString().toLowerCase();

  const isExplicitIdc = (
    Boolean(details.idc_code) ||
    taskCode.startsWith('IDC') ||
    projectName.startsWith('[IDC]') ||
    projectName.startsWith('IDC') ||
    source === 'idc_form' ||
    source === 'idc-form' ||
    details.is_idc === true
  );

  const isEntrepreneurConsultation = (
    category.includes('ปรึกษา') ||
    category.includes('รับโจทย์') ||
    category.includes('ผู้ประกอบการ') ||
    Boolean(details.entrepreneur_name) ||
    Boolean(details.company_name) ||
    Boolean(details.consultation_topic)
  );

  return isExplicitIdc || isEntrepreneurConsultation;
}

/**
 * ตรวจสอบว่าเป็นงานเครือข่าย RSP หรือไม่ (รหัสขึ้นต้นด้วย RSP, เช่น RSP70-1)
 * ตามข้อตกลงกรณีพิเศษ: รหัสงาน RSP เท่านั้น
 */
export function isRspTask(brief: {
  unit?: string | null;
  project_name?: string | null;
  details?: any;
}): boolean {
  if (!brief) return false;
  const details = brief.details || {};
  const taskCode = (
    details.task_code ||
    details.rsp_code ||
    details.job_code ||
    details.project_code ||
    ''
  ).toString().toUpperCase().trim();

  const projectName = (brief.project_name || '').toString().toUpperCase();
  const source = (details.source || '').toString().toLowerCase();
  const category = (details.category || details.service_category || '').toString().toLowerCase();

  // กฎเหล็ก: หากเป็นงานภายในรหัส IT70-* ที่ไม่ได้มาจากฟอร์มข่าว RSP และไม่มี rsp_code
  // ห้ามตีความเป็นงานข่าวเครือข่าย RSP เพียงเพราะชื่อหมวดย่อยมีคำว่า "STeP + RSP"
  if (
    taskCode.startsWith('IT') &&
    !details.rsp_code &&
    source !== 'rsp_press_form' &&
    source !== 'rsp-press-form' &&
    !projectName.startsWith('[RSP]')
  ) {
    return false;
  }

  return (
    Boolean(details.rsp_code) ||
    taskCode.startsWith('RSP') ||
    projectName.startsWith('[RSP]') ||
    projectName.startsWith('RSP') ||
    source === 'rsp_press_form' ||
    source === 'rsp-press-form' ||
    category.includes('press release')
  );
}

/**
 * ตรวจสอบว่าเป็นงานใบเสนอราคา (Quotation) หรือไม่
 * งานประเภทนี้ถือว่าเสร็จสิ้นทันทีเมื่อออกเอกสาร และไม่ต้องมีการประเมินใดๆ ทั้งสิ้น
 */
export function isQuotationTask(brief: {
  unit?: string | null;
  project_name?: string | null;
  details?: any;
}): boolean {
  if (!brief) return false;
  const projectName = (brief.project_name || '').toString().toLowerCase();
  const category = (brief.details?.category || brief.details?.service_category || '').toString().toLowerCase();
  const taskCode = (brief.details?.task_code || brief.details?.job_code || '').toString().toUpperCase();
  return (
    Boolean(brief.details?.quotation) ||
    brief.details?.is_quotation === true ||
    brief.details?.quotation_auto_completed === true ||
    taskCode.startsWith('QT') ||
    projectName.startsWith('[quotation]') ||
    projectName.includes('ใบเสนอราคา') ||
    projectName.includes('ใบเสนราคา') ||
    category.includes('ใบเสนอราคา') ||
    category.includes('ใบเสนราคา') ||
    category.includes('quotation')
  );
}

/**
 * กฎเหล็กการส่งอีเมลสำหรับขั้นตอน IN PROGRESS:
 * - งานภายนอก (Creative, Content, PR) -> ส่งอีเมลแจ้งเริ่มงาน (Kickoff) เสมอ 100% (return false)
 * - งานภายใน (Internal Tasks):
 *   - ข้อยกเว้นพิเศษ: งานรหัส RSP -> ให้ส่งอีเมล IN PROGRESS (return false)
 *   - งาน Internal อื่นๆ ทั้งหมด (IT ทั่วไป และ IDC) -> ข้ามการส่งเมล IN PROGRESS (return true)
 */
export function shouldSkipEmailForInProgress(brief: {
  unit?: string | null;
  project_name?: string | null;
  details?: any;
}): boolean {
  if (!brief) return true;
  if (brief.details?.is_deleted || brief.details?.is_permanently_deleted || (brief as any).status === 'purged') {
    return true;
  }
  // งานใบเสนอราคา ข้ามการส่งเมลทุกกรณี
  if (isQuotationTask(brief)) return true;

  // ถ้าไม่ใช่งานภายใน (เช่น Creative, Content, PR) ต้องส่งอีเมลเริ่มงานเสมอ
  if (!isInternalTask(brief)) return false;

  // สำหรับงานภายใน: มีเพียงงานเครือข่าย RSP เท่านั้นที่ให้ส่งอีเมล IN PROGRESS
  if (isRspTask(brief)) return false;

  // งาน Internal อื่นๆ ทั้งหมด (IT ทั่วไป, IDC) ข้ามการส่งเมล IN PROGRESS
  return true;
}

/**
 * กฎเหล็กการส่งอีเมลสำหรับขั้นตอน COMPLETED:
 * - งานภายนอก (Creative, Content, PR) -> ส่งอีเมลส่งมอบงาน + ลิงก์แบบประเมินความพึงพอใจ 5 มิติเสมอ (return false)
 * - งานภายใน (Internal Tasks):
 *   - ข้อยกเว้นพิเศษ 1: งานให้คำปรึกษา / รับโจทย์ ผู้ประกอบการ, งานรหัส IDC -> ส่งแบบประเมินความพึงพอใจ (return false)
 *   - ข้อยกเว้นพิเศษ 2: งานรหัส RSP -> ส่งอีเมลส่งมอบงาน COMPLETED (return false)
 *   - งาน Internal ทั่วไปอื่นๆ ทั้งหมด (เช่น IT70-x) -> ข้ามการส่งเมล COMPLETED (return true)
 */
export function shouldSkipEmailForCompleted(brief: {
  unit?: string | null;
  project_name?: string | null;
  details?: any;
}): boolean {
  if (!brief) return true;
  if (brief.details?.is_deleted || brief.details?.is_permanently_deleted || (brief as any).status === 'purged') {
    return true;
  }
  // งานใบเสนอราคา หรือมีเครื่องหมายยกเว้นการประเมิน ข้ามการส่งเมลส่งมอบและแบบประเมิน 100%
  if (
    isQuotationTask(brief) ||
    brief.details?.skip_survey === true ||
    brief.details?.no_evaluation_needed === true
  ) {
    return true;
  }

  // ถ้าไม่ใช่งานภายใน (เช่น Creative, Content, PR) ต้องส่งอีเมลส่งมอบงานและแบบประเมินเสมอ
  if (!isInternalTask(brief)) return false;

  // ข้อยกเว้นพิเศษ 1: งานให้คำปรึกษา / รับโจทย์ ผู้ประกอบการ, งานรหัส IDC
  if (isIdcOrEntrepreneurTask(brief)) return false;

  // ข้อยกเว้นพิเศษ 2: งานเครือข่าย RSP
  if (isRspTask(brief)) return false;

  // งาน Internal ทั่วไปอื่นๆ (เช่น IT70-x) ข้ามการส่งเมล COMPLETED
  return true;
}

/**
 * ตรวจสอบว่างานภายในชิ้นนี้ มีขั้นตอนที่ต้องส่งอีเมลหรือไม่
 */
export function isInternalTaskRequiringEmail(brief: {
  unit?: string | null;
  project_name?: string | null;
  details?: any;
}): boolean {
  if (isQuotationTask(brief)) return false;
  if (!isInternalTask(brief)) return true;
  return isIdcOrEntrepreneurTask(brief) || isRspTask(brief);
}

/**
 * ฟังก์ชันกลางสำหรับตรวจสอบการข้ามอีเมลของงานภายใน:
 * รองรับการระบุ status ('in_progress' | 'completed')
 */
export function shouldInternalTaskSkipEmail(
  brief: {
    unit?: string | null;
    project_name?: string | null;
    details?: any;
  },
  status?: 'in_progress' | 'completed' | string
): boolean {
  if (!brief) return true;
  if (brief.details?.is_deleted || brief.details?.is_permanently_deleted || (brief as any).status === 'purged') {
    return true;
  }
  if (isQuotationTask(brief)) return true;
  if (!isInternalTask(brief)) return false;
  if (status === 'in_progress') return shouldSkipEmailForInProgress(brief);
  if (status === 'completed') return shouldSkipEmailForCompleted(brief);
  return shouldSkipEmailForInProgress(brief);
}

/**
 * ตรวจสอบว่างานภายใน (Internal Task) เป็นกรณีพิเศษที่ยังคงต้องถูกประเมินความพึงพอใจหรือไม่
 * ข้อตกลงกรณีพิเศษ:
 * - รหัสงาน RSP หรือ IDC หรือ ให้คำปรึกษา/รับโจทย์ผู้ประกอบการ
 * - งานใบเสนอราคา หรือมี skip_survey/no_evaluation_needed: ไม่ต้องประเมินเด็ดขาด (return false)
 */
export function isInternalTaskRequiringEvaluation(brief: {
  unit?: string | null;
  project_name?: string | null;
  details?: any;
}): boolean {
  if (!brief) return false;

  // กฎเหล็ก: งานใบเสนอราคา หรือที่ระบุไม่ต้องประเมิน ต้องไม่ถูกประเมินเด็ดขาด 100%
  if (
    isQuotationTask(brief) ||
    brief.details?.skip_survey === true ||
    brief.details?.no_evaluation_needed === true ||
    brief.details?.survey_status === 'declined'
  ) {
    return false;
  }

  if (!isInternalTask(brief)) return true; // งานภายนอก (Creative, Content, PR) ต้องประเมินตามปกติ
  
  // ตรวจสอบกรณีพิเศษ IDC หรือ RSP ก่อน
  if (isRspTask(brief) || isIdcOrEntrepreneurTask(brief)) {
    return true;
  }

  const taskCode = (
    brief.details?.task_code ||
    brief.details?.job_code ||
    brief.details?.project_code ||
    ''
  ).toString().toUpperCase().trim();

  // กรณีพิเศษตามข้อตกลง: รหัสงาน RSP หรือ IDC เท่านั้น
  const isSpecialTaskCode =
    taskCode.startsWith('RSP') ||
    taskCode.startsWith('IDC') ||
    Boolean(brief.details?.rsp_code) ||
    Boolean(brief.details?.idc_code);

  if (isSpecialTaskCode) return true;

  return false;
}

/**
 * ตรวจสอบว่างานนี้เป็นงาน Internal ทั่วไปที่ไม่ต้องถูกประเมิน (ควรตัดออกจากลิสต์การส่งประเมิน) หรือไม่
 */
export function shouldSkipEvaluationForInternalTask(brief: {
  unit?: string | null;
  project_name?: string | null;
  details?: any;
}): boolean {
  if (isQuotationTask(brief)) return true;
  if (!isInternalTask(brief)) return false; // งานภายนอกไม่ใช่ internal จึงไม่ถูกตัด
  return !isInternalTaskRequiringEvaluation(brief);
}

