import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Shield, Lock, FileText, Activity, ExternalLink } from 'lucide-react';
import { GovernanceDashboard } from './GovernanceDashboard';
import { useTheme } from '../context/ThemeContext';

type TrustTab = 'security' | 'privacy';

const PRIVACY_CONTENT = `# Privacy & Data Governance (การคุ้มครองข้อมูลและธรรมาภิบาลระบบ)

เอกสารนี้อธิบายการจัดการข้อมูลตามสถาปัตยกรรมที่ใช้งานจริงบนระบบปัจจุบัน (Implementation-backed disclosure)

## สถาปัตยกรรมและการจัดเก็บข้อมูลจริง (Current Implementation)

- **ระบบยืนยันตัวตน (Cloudflare D1 Auth & Guest Mode):** รหัสผ่านของผู้ใช้ถูกแฮชด้วย PBKDF2-SHA256 (Web Crypto) และเซสชันถูกเก็บใน Cloudflare D1 แบบ SHA-256 token hash ควบคู่กับ HttpOnly Cookie ส่วนโหมด Guest จะแยกเซสชันอิสระ (จำกัด 5 ครั้ง/วัน และหมดอายุอัตโนมัติใน 3 วัน)
- **ฐานข้อมูลและไฟล์แนบ (Cloudflare D1 & R2):** ประวัติการสนทนา หน่วยความจำบริบท (Memory) คลังเอกสาร (Document Chunks) บันทึกการตรวจสอบ (SHA-256 Hash-Chained Audit Logs) และระบบอนุมัติของทีม (Workspaces & Approvals) ถูกจัดเก็บแยกตามบัญชีผู้ใช้บน Cloudflare D1 (และ Cloudflare R2 สำหรับไฟล์ดิบ/ข้อมูลขนาดใหญ่เมื่อเปิดใช้งาน)
- **การจัดการ API Key (Server Secrets & BYOK):** คีย์ของผู้ให้บริการ AI ฝั่งเซิร์ฟเวอร์ถูกเก็บใน Cloudflare Workers Secrets โดยไม่เปิดเผยต่อเบราว์เซอร์ สำหรับคีย์ที่ผู้ใช้กรอกเอง (BYOK) จะเก็บใน Local Storage ที่แยกตามบัญชีผู้ใช้และส่งไปประมวลผลเฉพาะคำขอนั้นโดยไม่บันทึกลงฐานข้อมูล D1
- **การสืบค้นภายนอก (X / Web Context):** ข้อมูลที่ดึงจากแหล่งภายนอก (เช่น โพสต์ X เมื่อคำถามระบุชัด) จะถูกกำกับสถานะเป็น [UNVERIFIED] เสมอ และไม่ถูกเลื่อนขั้นเป็น [FACT] โดยอัตโนมัติ
- **การควบคุมข้อมูลโดยผู้ใช้:** ผู้ใช้จัดการประวัติการสนทนา รายการความจำ และเอกสารในคลังของตนเองได้ผ่านหน้าเว็บ
- **ถังขยะแชทสำหรับสมาชิก:** แชทที่ย้ายลงถังขยะกู้คืนได้ถึงกำหนดที่แสดงในระบบ คือไม่เกิน 30 วันนับจากวันที่ย้าย หรือถึงวันหมดอายุเดิมของแชท แล้วแต่ว่าวันใดมาถึงก่อน การกู้คืนไม่ต่ออายุเดิม เมื่อพ้นกำหนดจะกู้คืนไม่ได้ และระบบจะล้างข้อมูลในถังขยะตามรอบ
- **ลบแชทถาวร:** นำแชทออกจากพื้นที่ใช้งานโดยไม่เข้าถังขยะและกู้คืนไม่ได้ หากระบบยังล้างข้อมูลในที่เก็บไฟล์ไม่เสร็จจะแจ้งว่ายังดำเนินการอยู่ การลบแชทไม่ลบบันทึกการตัดสินใจหรือบันทึกการตรวจสอบที่เก็บแยกโดยอัตโนมัติ และไม่ได้ยืนยันว่าสำเนาสำรอง ไฟล์ที่ดาวน์โหลดแล้ว หรือข้อมูลที่อยู่กับผู้ให้บริการภายนอกถูกลบ

## ขอบเขตสำคัญ (Important Boundary)

- SHA-256 Audit Hash-Chain มีไว้ตรวจจับการแก้ไขข้อมูลย้อนหลัง (Tamper-evident trace) ไม่ใช่ฮาร์ดแวร์ WORM storage, RFC 3161 trusted timestamp หรือใบรับรองความปลอดภัยจากหน่วยงานภายนอก
- การประมวลผลคำตอบขึ้นอยู่กับผู้ให้บริการโมเดล AI ที่คุณเลือกใช้ (เช่น DeepSeek, Google Gemini, OpenAI, Anthropic, Ollama หรือ Custom Endpoint) ตามนโยบายข้อมูลของผู้ให้บริการแต่ละราย`;

export const PrivacyTermsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TrustTab>('security');
  const { theme } = useTheme();
  const isLight = theme === 'light';

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8 animate-fadeIn">
      <section className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-3.5">
            <div className="p-3 rounded-2xl bg-amber-500/12 border border-amber-500/25 text-amber-500">
              <Shield className="w-7 h-7" />
            </div>
            <div>
              <h1 className={`text-2xl sm:text-3xl font-bold tracking-tight ${isLight ? 'text-slate-950' : 'text-white'}`}>
                Trust, Privacy & Security
              </h1>
              <p className="text-slate-500 text-xs font-mono uppercase tracking-widest mt-1">
                Cloudflare Workers + D1 · Implementation-backed disclosures
              </p>
            </div>
          </div>

          <div
            className={`flex p-1 rounded-2xl border ${
              isLight ? 'bg-slate-100 border-slate-200' : 'bg-[#12151E] border-white/10'
            }`}
          >
            <button
              type="button"
              onClick={() => setActiveTab('security')}
              className={`px-4 py-2 rounded-xl text-xs font-mono font-bold transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === 'security'
                  ? 'bg-amber-500 text-slate-950 shadow-xs'
                  : isLight
                    ? 'text-slate-600 hover:text-slate-900'
                    : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Activity className="w-3.5 h-3.5" /> Security & Governance
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('privacy')}
              className={`px-4 py-2 rounded-xl text-xs font-mono font-bold transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === 'privacy'
                  ? 'bg-amber-500 text-slate-950 shadow-xs'
                  : isLight
                    ? 'text-slate-600 hover:text-slate-900'
                    : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Lock className="w-3.5 h-3.5" /> Privacy & Data
            </button>
          </div>
        </div>

        {activeTab === 'security' && (
          <section className="space-y-6">
            <GovernanceDashboard />
            <div className="rounded-2xl border border-amber-500/20 bg-amber-500/[0.06] p-6 space-y-3">
              <div className="flex items-center gap-2 text-amber-500 font-semibold uppercase tracking-wide text-sm">
                <Shield className="w-5 h-5" />
                <span>ขอบเขตการกำกับดูแล (Governance Boundary)</span>
              </div>
              <p className={`text-sm leading-relaxed ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                FIRE KEEPER ออกแบบบนหลักความโปร่งใสทางญาณวิทยา (Epistemic Transparency) การแยกหลักฐานออกจากข้ออนุมาน การตรวจทานแบบ Separation of Duties ใน Workspace และการคงอำนาจตัดสินใจไว้ที่มนุษย์ โดยไม่ได้อ้างการรับรองมาตรฐานทางกฎหมายจากหน่วยงานภายนอก
              </p>
              <p className="text-slate-500 text-xs leading-relaxed">
                การอ้างอิง ISO/IEC 42001 หรือ NIST AI RMF เป็นแนวทางการออกแบบเชิงวิศวกรรมเท่านั้น ไม่ใช่ใบรับรอง (Certification)
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div
                className={`rounded-2xl border p-5 ${
                  isLight ? 'border-slate-200 bg-white' : 'border-white/[0.08] bg-[#12151E]'
                }`}
              >
                <h3 className={`font-semibold ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                  อำนาจการตัดสินใจของมนุษย์ (Human Decision Authority)
                </h3>
                <p className="mt-2 text-sm text-slate-500 leading-relaxed">
                  AI ทำหน้าที่จัดโครงสร้างหลักฐาน สมมติฐาน และความเสี่ยงเพื่อประกอบการพิจารณา การอนุมัติและการตัดสินใจขั้นสุดท้ายเป็นของมนุษย์เสมอ
                </p>
              </div>
              <div
                className={`rounded-2xl border p-5 ${
                  isLight ? 'border-slate-200 bg-white' : 'border-white/[0.08] bg-[#12151E]'
                }`}
              >
                <h3 className={`font-semibold ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                  การแยกข้อมูลรายบัญชี (D1 Tenant & Session Isolation)
                </h3>
                <p className="mt-2 text-sm text-slate-500 leading-relaxed">
                  การอ่าน/แก้ไขประวัติสนทนา ความจำ และเอกสารบน Cloudflare Worker บังคับตรวจสิทธิ์เจ้าของ (`user_id`) ทุกคำขอ และบันทึกเหตุการณ์เมื่อมีการเข้าถึงข้ามสิทธิ์
                </p>
              </div>
            </div>
          </section>
        )}

        {activeTab === 'privacy' && (
          <section
            className={`p-6 sm:p-8 rounded-3xl border ${
              isLight ? 'bg-white border-slate-200' : 'bg-[#12151E] border-white/[0.08]'
            }`}
          >
            <div className="flex items-center gap-2 text-amber-500 mb-5">
              <FileText className="w-5 h-5" />
              <span className="font-mono text-xs uppercase tracking-widest font-bold">Privacy & Data Handling</span>
            </div>
            <div className={`markdown-body ${isLight ? 'light' : 'dark'} max-w-none text-sm leading-relaxed ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{PRIVACY_CONTENT}</ReactMarkdown>
            </div>
          </section>
        )}
      </section>

      <section
        className={`rounded-2xl border p-6 ${
          isLight ? 'border-slate-200 bg-white' : 'border-white/[0.08] bg-[#12151E]'
        }`}
      >
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h2 className={`font-semibold ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>Source-Available License</h2>
            <p className="text-sm text-slate-500 mt-1">
              เผยแพร่ซอร์สโค้ดภายใต้สัญญาอนุญาต Business Source License 1.1 (BUSL-1.1) ตามไฟล์ LICENSE ในคลังโค้ดหลัก
            </p>
          </div>
          <a
            href="https://github.com/punn-pca/firekeeper-core/blob/main/LICENSE"
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-mono transition-colors ${
              isLight
                ? 'border-slate-300 text-slate-700 hover:border-amber-500'
                : 'border-white/10 text-slate-300 hover:text-white hover:border-amber-500/40'
            }`}
          >
            View LICENSE <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </section>
    </div>
  );
};
