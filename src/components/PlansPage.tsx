import { BusinessAdminPanel } from './BusinessAdminPanel';
import { BillingPortalButton } from './BillingPortalButton';
import { PROCUREMENT_PILOT_LINK } from './ProcurementDemo';
import { TeamWorkspacePanel } from './TeamWorkspacePanel';
import React from 'react';
import { useTheme } from '../context/ThemeContext';

const plans = [
  { id: 'free', name: 'Free', price: 'ฟรี', description: 'Explore AI และเริ่มสร้าง Governance ส่วนตัว', features: ['DeepSeek ระบบ', '20 analyses/วัน', 'ค้นเว็บจากแหล่งสาธารณะ', 'Fact / Hypothesis / Risk', 'Audit Log 7 วัน'] },
  { id: 'byok', name: 'Starter', price: '490 บาท/เดือน', description: 'Personal Governance พร้อมใช้โมเดลของคุณเอง', features: ['เชื่อม OpenAI, Claude, Gemini และอื่น ๆ', 'Governance Pipeline + Trace', 'ค่า API คิดตามผู้ให้บริการโมเดล', 'ส่งออกผลวิเคราะห์ตามแพ็กเกจ'] },
  { id: 'professional', name: 'Professional', price: '990 บาท/เดือน', description: 'Decision Intelligence สำหรับนักวิเคราะห์และที่ปรึกษา', features: ['วิเคราะห์ตาม Fair Use', 'ประวัติระยะยาว', 'Export PDF / HTML / JSON', 'Decision Report และ Template'], featured: true },
  { id: 'team', name: 'Team', price: '4,900 บาท/เดือน', description: 'สำหรับทีมสูงสุด 5 คน', features: ['Shared Workspace', 'Role และ Review', 'Human Approval Workflow', 'Audit Log 90 วัน'] },
  { id: 'business', name: 'Business', price: '19,000 บาท/เดือน', description: 'สำหรับองค์กรขนาดกลาง', features: ['ผู้ใช้ 20 คน', 'Admin Policy', 'Audit Log 365 วัน', 'Governance Dashboard'] },
  { id: 'enterprise', name: 'Enterprise', price: 'Contact Sales', description: 'Governance สำหรับองค์กรที่มีข้อกำกับสูง', features: ['SSO / SAML / OIDC', 'Dedicated Audit Store', 'Custom Governance Rules', 'SLA และ Dedicated Support'] },
];

export const PlansPage: React.FC<{ onBack?: () => void; onCheckout?: (planId: string) => void; isAdmin?: boolean }> = ({ onBack, onCheckout, isAdmin = false }) => {
  const { theme } = useTheme();
  const isLight = theme === 'light';
  return (
  <main className={`fk-plans-page min-h-screen px-4 py-10 sm:px-8 ${isLight ? 'bg-slate-50 text-slate-900' : 'bg-[#07090D] text-white'}`}>
    <div className="max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div><p className="text-xs font-mono text-amber-400 tracking-widest">FIREKEEPER PLANS</p><h1 className="text-3xl sm:text-4xl font-black mt-2">เลือกแพ็กเกจที่เหมาะกับการตัดสินใจของคุณ</h1><p className="text-slate-400 mt-2">ใช้ AI ค่ายไหนก็ได้ แล้วเพิ่ม Governance Layer ให้ตรวจสอบได้</p><p className="mt-2 text-sm">ค้นเว็บได้ทุกแพ็กเกจสมาชิก · Free ค้นจากแหล่งสาธารณะและใช้โควตาวิเคราะห์เดิม</p></div>
        <div className="flex items-center gap-3">{isAdmin && <span className="rounded-full border border-emerald-400/40 bg-emerald-400/10 px-3 py-1 text-xs font-semibold text-emerald-300">Enterprise · Admin</span>}{onBack && <button onClick={onBack} className="px-3 py-2 rounded-lg border border-white/10 text-sm text-slate-300">กลับ</button>}</div>
      </div>
      <nav aria-label="ทางลัดหน้าแพ็กเกจ" className="mb-6 md:hidden">
        <p className={`mb-2 text-xs font-semibold ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>ข้ามไปยังส่วนที่ต้องการ</p>
        <div className="flex flex-wrap gap-2">
          {[
            ['#plans-membership', 'แพ็กเกจรายเดือน'],
            ['#plans-team-trial', 'ทดลองใช้กับทีม'],
            ['#plans-pilot', 'โปรแกรม Pilot'],
          ].map(([href, label]) => (
            <a key={href} href={href} className={`inline-flex min-h-11 items-center rounded-xl border px-3 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500 ${isLight ? 'border-amber-300 text-amber-950 hover:bg-amber-50' : 'border-amber-500/40 text-amber-200 hover:bg-amber-500/10'}`}>
              {label}
            </a>
          ))}
        </div>
      </nav>
      <div id="plans-membership" tabIndex={-1} className="grid scroll-mt-36 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {plans.map(plan => <article key={plan.id} className={`rounded-2xl border p-5 ${plan.featured ? 'border-amber-500/70 bg-amber-500/10' : 'border-white/10 bg-white/[0.03]'}`}>
          {plan.featured && <span className="text-[10px] font-mono text-amber-300">แนะนำ</span>}
          <h2 className="text-xl font-bold mt-1">{plan.name}</h2><p className="text-amber-400 font-mono text-sm mt-2">{plan.price}</p><p className="text-slate-400 text-sm mt-2">{plan.description}</p>
          <ul className="mt-5 space-y-2 text-sm text-slate-300">{plan.features.map(feature => <li key={feature}>✓ {feature}</li>)}</ul>
          <button type="button" disabled={isAdmin} onClick={() => (plan.id === 'pilot' || plan.id === 'enterprise' ? window.location.href = 'mailto:hello@firekeeper.site' : onCheckout?.(plan.id))} className={`mt-6 w-full rounded-lg border py-2 text-sm ${isAdmin ? 'cursor-default border-emerald-400/40 bg-emerald-400/10 text-emerald-300' : 'border-amber-500/40 bg-amber-500/10 text-amber-300'}`}>{isAdmin ? (plan.id === 'enterprise' ? 'แพ็กเกจปัจจุบัน' : 'รวมในสิทธิ Enterprise') : plan.id === 'free' ? 'เริ่มใช้งาน' : plan.id === 'pilot' || plan.id === 'enterprise' ? 'ติดต่อทีม' : 'สมัครแพ็กเกจ'}</button>
        </article>)}
      </div>
      <p className={`mt-4 text-sm ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
        <a href="/privacy-terms#billing-terms" className={`inline-flex min-h-11 items-center font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500 ${isLight ? 'text-amber-950' : 'text-amber-200'}`}>เงื่อนไขการสมัครและการชำระเงิน</a>
      </p>
      {!isAdmin && <BillingPortalButton />}
      <section id="plans-team-trial" tabIndex={-1} className={`mt-8 scroll-mt-36 rounded-2xl border p-5 sm:p-6 ${isLight ? 'border-orange-200 bg-orange-50 text-slate-900' : 'border-orange-500/30 bg-orange-500/[0.06] text-white'}`}>
        <h2 className="text-xl font-bold">เริ่มทดลองกับงานจัดซื้อหนึ่งชุด</h2>
        <p className={`mt-2 max-w-2xl text-sm leading-6 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>คุยเรื่องทดลอง 14 วันกับใบเสนอราคาสูงสุด 3 เคส แล้ววัดเวลาทำสรุปและดูว่าผู้อนุมัติย้อนตรวจหลักฐานได้เองไหม ตกลงขอบเขตและค่าใช้จ่ายก่อนเริ่ม</p>
        <a href={PROCUREMENT_PILOT_LINK} className={`mt-4 inline-flex min-h-11 items-center rounded-xl border border-orange-500/40 px-4 py-2 text-sm font-bold ${isLight ? 'text-orange-900' : 'text-orange-200'}`}>คุยเรื่องทดลองใช้กับทีม</a>
      </section>
      <section id="plans-pilot" tabIndex={-1} className="mt-10 scroll-mt-36 rounded-2xl border border-amber-500/30 bg-amber-500/[0.06] p-6 sm:p-8">
        <p className="text-xs font-mono tracking-widest text-amber-400">FIREKEEPER GOVERNANCE VALIDATION PROGRAM</p>
        <h2 className="mt-2 text-2xl font-bold">Pilot สำหรับพิสูจน์การใช้งานจริง</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">ทดลองใช้ FIREKEEPER กับ Workflow จริงขององค์กร ก่อนตัดสินใจลงทุนระยะยาว โดยมุ่งวัดคุณภาพการตัดสินใจ หลักฐาน การอนุมัติ และความสามารถตรวจสอบย้อนหลัง</p>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-black/20 p-5">
            <h3 className="font-bold text-amber-300">Standard · 49,000 บาท</h3>
            <p className="mt-1 text-sm text-slate-400">30 วัน · 5 ผู้ใช้ · 1 Use Case</p>
            <ul className="mt-4 space-y-2 text-sm text-slate-300"><li>✓ Kickoff Workshop</li><li>✓ Governance Assessment</li><li>✓ Pilot Findings Report</li><li>✓ Executive Recommendation</li></ul>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/20 p-5">
            <h3 className="font-bold text-amber-300">Professional · 79,000 บาท</h3>
            <p className="mt-1 text-sm text-slate-400">60 วัน · 10 ผู้ใช้ · 2 Use Cases</p>
            <ul className="mt-4 space-y-2 text-sm text-slate-300"><li>✓ รวมทุกอย่างใน Standard</li><li>✓ Progress Review สูงสุด 2 ครั้ง</li><li>✓ Executive Review Session</li><li>✓ 12-Month Governance Roadmap</li></ul>
          </div>
        </div>
        <div className="mt-6 grid gap-4 text-sm text-slate-300 md:grid-cols-3">
          <div><h3 className="font-bold text-white">สิ่งที่ส่งมอบ</h3><p className="mt-1 text-slate-400">Assessment Report, Pilot Results, Executive Summary และ Governance Roadmap</p></div>
          <div><h3 className="font-bold text-white">รับประกันการส่งมอบ</h3><p className="mt-1 text-slate-400">หากส่งมอบรายงานตามขอบเขตไม่ครบ จะดำเนินการต่อให้ครบโดยไม่มีค่าใช้จ่ายเพิ่ม</p></div>
          <div><h3 className="font-bold text-white">ไม่รวม</h3><p className="mt-1 text-slate-400">Custom Development, System Integration, Data Migration, Penetration Test และ SLA ระดับ Enterprise</p></div>
        </div>
        <p className="mt-6 border-t border-white/10 pt-4 text-xs leading-5 text-slate-500">กำหนด Success Criteria ร่วมกันก่อนเริ่มโครงการ · ไม่รับประกัน ROI หรือผลทางกฎหมาย · ค่า API ของผู้ให้บริการโมเดลไม่รวมในค่าบริการ · หากซื้อ Business หรือ Enterprise ภายใน 30 วัน นำค่าบริการ Pilot 50% หักจากค่าบริการปีแรกได้</p>
      </section>
      <p className="text-xs text-slate-500 mt-8">หมายเหตุ: ค่าใช้บริการโมเดล/API ของผู้ให้บริการภายนอกไม่รวมอยู่ในราคา Firekeeper</p>
    <TeamWorkspacePanel />
      <BusinessAdminPanel />
      </div>
  </main>
  );
};
