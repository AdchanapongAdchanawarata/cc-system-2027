import React from "react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy — CMU STeP Newsroom & CC System",
  description:
    "นโยบายความเป็นส่วนตัวและการคุ้มครองข้อมูลส่วนบุคคล ระบบสื่อสารองค์กร อุทยานวิทยาศาสตร์และเทคโนโลยี มหาวิทยาลัยเชียงใหม่ (CMU STeP)",
};

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-800 py-12 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-10 space-y-6">
        <header className="border-b border-slate-100 pb-5 space-y-1">
          <div className="text-xs font-bold uppercase tracking-wider text-amber-600">
            CMU STeP • Official Communication System
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            นโยบายความเป็นส่วนตัว (Privacy Policy)
          </h1>
          <p className="text-xs text-slate-500">
            อุทยานวิทยาศาสตร์และเทคโนโลยี มหาวิทยาลัยเชียงใหม่ (Science and
            Technology Park, Chiang Mai University)
          </p>
        </header>

        <section className="space-y-3 text-sm leading-relaxed text-slate-700">
          <h2 className="text-base font-bold text-slate-900">
            1. วัตถุประสงค์ของแอปพลิเคชัน (Purpose of Application)
          </h2>
          <p>
            แอปพลิเคชัน <strong>CMU STeP Newsroom</strong>{" "}
            เป็นระบบจัดการและเผยแพร่ข่าวสารประชาสัมพันธ์ภายในของฝ่ายสื่อสารองค์กร
            อุทยานวิทยาศาสตร์และเทคโนโลยี มหาวิทยาลัยเชียงใหม่ (CMU STeP)
            เพื่อเผยแพร่บทความและภาพข่าวสารอย่างเป็นทางการลงบนเพจ Facebook และบัญชี
            Instagram ขององค์กรเท่านั้น
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-slate-700">
          <h2 className="text-base font-bold text-slate-900">
            2. ข้อมูลที่จัดเก็บและการนำไปใช้ (Data Collection &amp; Usage)
          </h2>
          <p>
            ระบบนี้เข้าถึงเฉพาะข้อมูลสาธารณะและสถิติการมีส่วนร่วมของเพจองค์กร
            (Page Posts, Reactions, Comments, Shares) ที่ได้รับอนุญาตจากผู้ดูแลเพจ
            ผ่าน Meta Graph API เพื่อใช้ในการวางแผนและเผยแพร่ข่าวสารขององค์กรเท่านั้น
            โดยไม่มีการเก็บ รวบรวม หรือจำหน่ายข้อมูลส่วนบุคคลของผู้ใช้งานทั่วไปแต่อย่างใด
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-slate-700">
          <h2 className="text-base font-bold text-slate-900">
            3. การขอลบข้อมูลและการติดต่อ (Data Deletion &amp; Contact)
          </h2>
          <p>
            หากมีข้อสงสัยเกี่ยวกับนโยบายความเป็นส่วนตัวหรือต้องการติดต่อขอจัดการข้อมูล
            สามารถติดต่อฝ่ายสื่อสารองค์กร อุทยานวิทยาศาสตร์และเทคโนโลยี
            มหาวิทยาลัยเชียงใหม่ ถนนเลียบคลองชลประทาน ตำบลสุเทพ อำเภอเมือง
            จังหวัดเชียงใหม่ 50200 หรือเว็บไซต์ทางการ{" "}
            <a
              href="https://step.cmu.ac.th"
              className="text-blue-600 underline"
            >
              https://step.cmu.ac.th
            </a>
          </p>
        </section>
      </div>
    </main>
  );
}
