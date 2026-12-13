import React from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import {
  Activity, ArrowRight, ArrowUpRight, BookOpen, Check, CheckCircle2, Compass, Cpu, FileSearch, FileText,
  Flame, Github, Globe2, Layers3, LockKeyhole, MessageSquareText,
  Network, Scale, ShieldCheck, Sparkles, UserRound, UsersRound, Workflow,
} from 'lucide-react';
import { PLAN_DEFINITIONS, PlanFeature, PlanId } from '../config/plans';
import { useTheme } from '../context/ThemeContext';
import './LandingPage.css';

interface LandingPageProps {
  onEnter: () => void;
  onStartGuest?: () => void;
  onNavigateDocs?: () => void;
  onNavigateDevelopers?: () => void;
  onNavigatePublication?: () => void;
  onNavigateBooks?: () => void;
  onNavigatePca?: () => void;
  onNavigateWhitepaper?: () => void;
  onNavigateAbout?: () => void;
  onNavigatePlans?: () => void;
  isLight?: boolean;
}

const capabilities = [
  {
    icon: Layers3,
    title: 'จัดระเบียบโจทย์และขอบเขต',
    text: 'ช่วยแยกเป้าหมาย ขอบเขต ข้อจำกัด และผลกระทบของการตัดสินใจ เพื่อให้โจทย์ชัดก่อนวิเคราะห์',
    detail: 'Intent · Scope · Constraints · Decision impact',
  },
  {
    icon: FileSearch,
    title: 'ตรวจหลักฐานตามบริบท',
    text: 'ใช้หลักฐานที่ผูกกับคำขอและแหล่งที่มา พร้อมแยกสิ่งที่ยืนยันแล้วออกจากสิ่งที่ยังไม่ตรวจสอบ',
    detail: 'Evidence · Provenance · Relevance · Verification state',
  },
  {
    icon: Network,
    title: 'แสดงสมมติฐานเมื่อโจทย์ต้องการ',
    text: 'เมื่อมีคำอธิบายที่แข่งขันกัน ระบบสามารถแสดงทางเลือกที่แตกต่างกันและสิ่งที่ต้องตรวจเพิ่ม โดยไม่อ้างว่าเป็น ACH แบบเต็มรูปแบบ',
    detail: 'Competing hypotheses · Missing checks · Alternatives',
  },
  {
    icon: Scale,
    title: 'มองความเสี่ยงและทางเลือก',
    text: 'แสดงความเสี่ยงที่มีนัยสำคัญ ทางเลือกที่เป็นไปได้ dependencies และ trade-offs โดยไม่สร้างตัวเลขความน่าจะเป็นขึ้นมาเอง',
    detail: 'Risks · Options · Dependencies · Trade-offs',
  },
  {
    icon: UserRound,
    title: 'ให้มนุษย์เป็นผู้ตัดสินใจ',
    text: 'ระบบเสนอข้อมูลและคำแนะนำได้ แต่ไม่ควรเปลี่ยนคำแนะนำของ AI ให้กลายเป็นการอนุมัติอัตโนมัติ',
    detail: 'Human decision authority · Review · Approval boundary',
  },
  {
    icon: Activity,
    title: 'บันทึกร่องรอยการวิเคราะห์',
    text: 'เก็บ Decision Record และ audit trace เพื่อย้อนดูข้อมูลที่ระบบบันทึกไว้ โดยแยกความสมบูรณ์ของ hash ออกจากการพิสูจน์ว่าการให้เหตุผลนั้นถูกต้อง',
    detail: 'Decision records · Audit trace · SHA-256 integrity',
  },
];

const workflow = [
  {
    number: '01',
    icon: MessageSquareText,
    title: 'เริ่มจากโจทย์จริง',
    text: 'เขียนคำถาม แนบเอกสารที่เกี่ยวข้อง หรือเปิดค้นเว็บ เพื่อให้การวิเคราะห์มีบริบทที่คุณต้องการ',
  },
  {
    number: '02',
    icon: Scale,
    title: 'ตรวจหลักฐานและทางเลือก',
    text: 'PUNN PCA ช่วยจัดโครงสร้างข้ออ้าง สมมติฐาน ความเสี่ยง และช่องว่างข้อมูลตามความซับซ้อนของโจทย์',
  },
  {
    number: '03',
    icon: ShieldCheck,
    title: 'ทบทวนก่อนนำไปใช้',
    text: 'อ่านเหตุผลและเงื่อนไข ตรวจข้อมูลที่ยังไม่ยืนยัน แล้วให้ผู้รับผิดชอบเลือกขั้นตอนถัดไป',
  },
  {
    number: '04',
    icon: FileText,
    title: 'บันทึกและติดตาม',
    text: 'บันทึก Decision Record ส่งเข้ากระบวนการอนุมัติของทีม หรือส่งออกรายงานตามสิทธิ์ที่ใช้งาน',
  },
];

const planAudience: Record<PlanId, string> = {
  free: 'เริ่มทดลองวิเคราะห์และทำความเข้าใจ governance',
  byok: 'ใช้งานส่วนตัวและเลือก provider ตามการตั้งค่า',
  professional: 'สำหรับนักวิเคราะห์และผู้ใช้ที่ต้องการประวัติการทำงาน',
  team: 'สำหรับทีมที่ต้องทำงานร่วมกันและมีขั้นตอน review',
  business: 'สำหรับองค์กรที่ต้องใช้ policy และควบคุมผู้ใช้',
  enterprise: 'ขอบเขตตามการประเมินองค์กรและการตั้งค่าใช้งาน',
};

const planFeatureLabels: Record<PlanFeature, string> = {
  basic_analysis: 'การวิเคราะห์พื้นฐาน',
  byok: 'ใช้ API key ของคุณเอง (BYOK)',
  multi_model: 'รองรับหลายโมเดล',
  evidence_lineage: 'เชื่อมโยงหลักฐานและที่มา',
  audit_log: 'Audit log',
  long_term_history: 'ประวัติการทำงานระยะยาว',
  advanced_export: 'ส่งออกผลวิเคราะห์ขั้นสูง',
  workspace: 'Workspace สำหรับการทำงานร่วมกัน',
  approval_workflow: 'กระบวนการ review และ approval',
  admin_policy: 'นโยบายและการควบคุมผู้ใช้',
  sso: 'Single Sign-On (SSO)',
  siem: 'SIEM integration',
  api_access: 'API access',
  web_search: 'Live Web Search & Grounding',
};

const plans = Object.values(PLAN_DEFINITIONS) as (typeof PLAN_DEFINITIONS)[PlanId][];

export const LandingPage: React.FC<LandingPageProps> = ({
  onEnter,
  onStartGuest,
  onNavigateDocs,
  onNavigatePublication,
  onNavigateBooks,
  onNavigatePca,
  onNavigateWhitepaper,
  onNavigateAbout,
  onNavigatePlans,
  isLight: propIsLight,
}) => {
  const { theme } = useTheme();
  const isLight = propIsLight !== undefined ? propIsLight : theme === 'light';
  const reducedMotion = useReducedMotion();
  const [isScrolled, setIsScrolled] = React.useState(false);
  const { scrollY } = useScroll();
  const heroScale = useTransform(scrollY, [0, 520], [1, 0.96]);

  React.useEffect(() => {
    const updateScrollState = () => setIsScrolled(window.scrollY > 24);
    updateScrollState();
    window.addEventListener('scroll', updateScrollState, { passive: true });
    return () => window.removeEventListener('scroll', updateScrollState);
  }, []);
  const bg = isLight ? 'bg-[#f4f7f8] text-slate-950' : 'bg-[#070d18] text-[#f4f1e8]';
  const surface = isLight ? 'bg-white border-slate-200' : 'bg-[#0c1524] border-white/10';
  const muted = isLight ? 'text-slate-600' : 'text-white/60';
  const secondarySurface = isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-black/20';
  const openTreatise = onNavigatePublication || onNavigateBooks || onNavigateDocs || onEnter;
  const openPcaSpec = onNavigatePca || onNavigateDocs || onEnter;
  const openWhitepaper = onNavigateWhitepaper || onNavigateDocs || onEnter;
  const openPhilosophy = onNavigateAbout || onNavigateDocs || onEnter;

  return (
    <main className={`fk-observatory min-h-screen ${bg}`} data-theme={isLight ? 'light' : 'dark'}>
      <header data-scrolled={isScrolled} className={`sticky top-0 z-40 border-b backdrop-blur-xl ${isLight ? 'border-slate-200/90 bg-[#f4f7f8]/92' : 'border-white/10 bg-[#070d18]/90'}`}>
        <div className="fk-header-main mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
          <button type="button" onClick={onEnter} className="flex shrink-0 items-center gap-3 text-left cursor-pointer">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-orange-500 text-black shadow-[0_0_20px_rgba(249,115,22,0.35)]"><Flame className="h-5 w-5 fill-current" /></span>
            <span>
              <span className="block text-sm font-bold tracking-[.22em]">FIREKEEPER</span>
              <span className={`hidden sm:block text-[10px] ${muted}`}>Model-Agnostic AI Governance & Decision Intelligence Workspace</span>
            </span>
          </button>
          <div className="flex items-center gap-2 shrink-0">
            {onStartGuest && (
              <button
                type="button"
                onClick={onStartGuest}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-orange-500/35 bg-orange-500/10 px-3 py-2 text-xs font-bold text-orange-400 transition-all hover:bg-orange-500/20 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>ทดลอง Guest</span>
              </button>
            )}
            <button type="button" onClick={onEnter} className="shrink-0 whitespace-nowrap rounded-xl bg-orange-500 px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-bold text-black transition-all hover:bg-orange-400 shadow-[0_6px_20px_rgba(255,122,0,0.28)] cursor-pointer">เริ่มใช้ฟรี</button>
          </div>
        </div>

        {/* Always-visible Navigation Bar across ALL screen sizes (zero hidden menus) */}
        <div className={`border-t ${isLight ? 'border-slate-200/80 bg-white/75' : 'border-white/[0.07] bg-[#0a1220]/85'}`}>
          <nav
            aria-label="เมนูหลักและเอกสารแนวคิด"
            className="mx-auto flex max-w-7xl items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar px-4 py-2 sm:px-6 lg:px-8 text-xs"
          >
            <span className={`shrink-0 pr-1 text-[10px] font-mono font-bold uppercase tracking-widest ${isLight ? 'text-orange-700' : 'text-orange-400'}`}>
              เอกสารแนวคิด:
            </span>
            <button
              type="button"
              onClick={openTreatise}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 font-bold transition-all cursor-pointer ${
                isLight
                  ? 'border-orange-300 bg-orange-50 text-orange-900 hover:bg-orange-100'
                  : 'border-orange-500/45 bg-orange-500/15 text-orange-300 hover:bg-orange-500/25'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5 text-orange-500" />
              <span>ตำราแนวคิด (23 บท)</span>
              <span className="rounded bg-orange-500 px-1.5 py-0.5 text-[9px] font-mono font-extrabold text-black">TREATISE</span>
            </button>
            <button
              type="button"
              onClick={openPcaSpec}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 font-semibold transition-all cursor-pointer ${
                isLight
                  ? 'border-amber-300/80 bg-amber-50/70 text-slate-800 hover:bg-amber-100/80'
                  : 'border-amber-500/30 bg-amber-500/[0.08] text-amber-200 hover:bg-amber-500/20'
              }`}
            >
              <Cpu className="h-3.5 w-3.5 text-amber-500" />
              <span>สถาปัตยกรรม PUNN PCA</span>
            </button>
            <button
              type="button"
              onClick={openWhitepaper}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 font-semibold transition-all cursor-pointer ${
                isLight
                  ? 'border-slate-300 bg-white text-slate-800 hover:border-orange-400 hover:text-orange-700'
                  : 'border-white/15 bg-white/[0.05] text-slate-200 hover:border-orange-400/50 hover:text-orange-300'
              }`}
            >
              <FileText className="h-3.5 w-3.5 text-orange-400" />
              <span>Whitepaper</span>
            </button>
            <button
              type="button"
              onClick={openPhilosophy}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 font-semibold transition-all cursor-pointer ${
                isLight
                  ? 'border-slate-300 bg-white text-slate-800 hover:border-orange-400 hover:text-orange-700'
                  : 'border-white/15 bg-white/[0.05] text-slate-200 hover:border-orange-400/50 hover:text-orange-300'
              }`}
            >
              <Compass className="h-3.5 w-3.5 text-orange-400" />
              <span>ปรัชญา & มนุษย์</span>
            </button>

            <span className={`mx-1 h-4 w-px shrink-0 ${isLight ? 'bg-slate-300' : 'bg-white/15'}`} />

            <button
              type="button"
              onClick={onNavigateDocs || onEnter}
              className={`shrink-0 rounded-full px-2.5 py-1.5 font-medium transition-colors cursor-pointer ${muted} hover:text-orange-400`}
            >
              สารบัญเอกสาร
            </button>
            <a href="#conceptual-foundation" className={`shrink-0 rounded-full px-2.5 py-1.5 font-medium transition-colors ${muted} hover:text-orange-400`}>
              แนวคิดหลัก
            </a>
            <a href="#capabilities" className={`shrink-0 rounded-full px-2.5 py-1.5 font-medium transition-colors ${muted} hover:text-orange-400`}>
              ความสามารถจริง
            </a>
            <a href="#how-it-works" className={`shrink-0 rounded-full px-2.5 py-1.5 font-medium transition-colors ${muted} hover:text-orange-400`}>
              วิธีทำงาน
            </a>
            <a href="#plans" className={`shrink-0 rounded-full px-2.5 py-1.5 font-medium transition-colors ${muted} hover:text-orange-400`}>
              แพ็กเกจ
            </a>
          </nav>
        </div>
      </header>

      <section className="fk-hero relative mx-auto flex max-w-7xl flex-col items-center justify-center overflow-hidden px-5 py-20 text-center lg:px-8 lg:py-28">
        <img src="/images/firekeeper_cinematic_bg_1789391548119.jpg" alt="" aria-hidden="true" loading="eager" fetchPriority="high" decoding="async" width={1920} height={1080} className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-[0.12]" />
        <div aria-hidden="true" className={`pointer-events-none absolute inset-0 ${isLight ? "bg-gradient-to-b from-white/45 via-white/75 to-[#f4f7f8]" : "bg-gradient-to-b from-[#070d18]/30 via-[#070d18]/65 to-[#070d18]"}`} />
        <motion.div style={{ scale: reducedMotion ? 1 : heroScale }} initial={reducedMotion ? false : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .55 }} className="relative z-10 flex w-full max-w-5xl flex-col items-center">
          <div className="fk-eyebrow mb-7 inline-flex items-center justify-center gap-2.5 rounded-full border border-orange-500/25 bg-orange-500/[0.07] px-4 py-1.5 text-[11px] font-semibold tracking-[.18em]"><span className="fk-status-dot" /> EXECUTIVE DECISION INTELLIGENCE · AI GOVERNANCE · HUMAN DECISION AUTHORITY</div>
          <h1 className="fk-hero-title font-semibold">ก่อนเลือกทาง<br /><span className="fk-hero-accent">เห็นเหตุผลให้ครบ</span></h1>
          <p className={`mt-7 max-w-3xl text-lg leading-8 ${muted}`}>
            จัดบริบท หลักฐาน สมมติฐาน ทางเลือก และความเสี่ยงให้อยู่ในภาพเดียว เพื่อให้ผู้บริหารมองเห็นทั้งสิ่งที่รู้ สิ่งที่ยังไม่แน่ใจ และข้อมูลที่ต้องตรวจเพิ่ม ก่อนตัดสินใจโดยมนุษย์
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={onEnter} className="fk-primary inline-flex min-h-12 items-center justify-center gap-2.5 rounded-2xl px-6 py-3.5 font-bold cursor-pointer">เริ่มใช้งานฟรี · 20 ครั้ง/วัน <ArrowRight className="h-4 w-4" /></button>
            {onStartGuest && (
              <button
                type="button"
                onClick={onStartGuest}
                className="fk-secondary inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-orange-500/40 bg-orange-500/[0.08] px-5 py-3.5 font-bold text-orange-400 hover:bg-orange-500/[0.15] cursor-pointer"
              >
                <Sparkles className="h-4 w-4" />
                ทดลองแบบ Guest ทันที (ไม่ต้องสมัคร)
              </button>
            )}
            <a href="#decision-record" className="fk-secondary inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border px-5 py-3.5 font-medium">ดูตัวอย่างผลวิเคราะห์ <ArrowUpRight className="h-4 w-4" /></a>
          </div>
          <p className={`mt-4 text-xs ${muted}`}>โหมด Guest ทดลองฟรี 5 ครั้ง/วัน (เก็บเซสชันชั่วคราว 3 วัน) · สมัครสมาชิกฟรีรับ 20 ครั้ง/วัน หรือใช้ BYOK API Key ได้ไม่จำกัด</p>
          <div className={`mt-10 flex flex-wrap justify-center gap-x-6 gap-y-3 text-sm ${muted}`}>
            <span className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-500" />ผูกข้อสรุปกับหลักฐานที่มีอยู่</span>
            <span className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-500" />เปิดเผยสิ่งที่ยังไม่รู้</span>
            <span className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-500" />มนุษย์คงอำนาจตัดสินใจ</span>
          </div>
        </motion.div>
        <div className={`relative z-10 mt-14 flex w-full max-w-5xl items-center justify-center border-t pt-6 text-xs ${isLight ? 'border-slate-300 text-slate-600' : 'border-white/10 text-slate-400'}`}>
          <span>AI ช่วยจัดโครงสร้างการคิด · คุณตรวจสอบและเลือกสิ่งที่จะนำไปใช้</span>
        </div>
      </section>

      {/* Flagship Conceptual Documents Showcase */}
      <section id="conceptual-foundation" className="mx-auto max-w-7xl px-5 pb-12 pt-4 lg:px-8 lg:pb-16">
        <div className={`rounded-[2rem] border p-6 sm:p-8 lg:p-10 ${
          isLight
            ? 'border-orange-200 bg-gradient-to-br from-white via-orange-50/55 to-amber-50/40 shadow-sm'
            : 'border-orange-500/25 bg-[radial-gradient(ellipse_at_top_right,rgba(249,115,22,0.16),transparent_55%),linear-gradient(145deg,#0d1627_0%,#0a111f_100%)] shadow-[0_24px_60px_rgba(0,0,0,0.45)]'
        }`}>
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-orange-500/35 bg-orange-500/10 px-3 py-1 text-[10px] font-mono font-bold uppercase tracking-[.2em] text-orange-400">
                <BookOpen className="h-3.5 w-3.5" />
                CONCEPTUAL & THEORETICAL FOUNDATION · เอกสารแนวคิดหลัก
              </div>
              <h2 className="mt-3 text-2xl font-bold sm:text-4xl">รากฐานทฤษฎีและเอกสารแนวคิดของ FIREKEEPER</h2>
            </div>
            <p className={`max-w-xl text-sm leading-6 ${muted}`}>
              เปิดอ่านเอกสารต้นฉบับทุกชุดได้โดยตรง ไม่ต้องสมัครสมาชิก — ตั้งแต่ตำราทฤษฎี 23 บท ข้อกำหนดสถาปัตยกรรม PUNN PCA ไปจนถึง Whitepaper และปรัชญาการกำกับ AI
            </p>
          </div>

          {/* Flagship Treatise Card */}
          <div className={`mt-7 rounded-2xl border p-6 sm:p-8 ${
            isLight
              ? 'border-orange-300/90 bg-white shadow-xs'
              : 'border-orange-500/40 bg-gradient-to-r from-orange-500/[0.12] via-amber-500/[0.06] to-transparent'
          }`}>
            <div className="grid gap-6 lg:grid-cols-[1.35fr_.65fr] lg:items-center">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-orange-500 px-3 py-1 text-[10px] font-mono font-extrabold uppercase tracking-wider text-black">
                    FLAGSHIP TREATISE · 23 CHAPTERS
                  </span>
                  <span className={`rounded-full border px-3 py-1 text-[11px] font-medium ${isLight ? 'border-orange-200 bg-orange-50 text-orange-800' : 'border-orange-400/30 bg-orange-500/10 text-orange-200'}`}>
                    อ่านออนไลน์ · ดาวน์โหลด PDF & EPUB
                  </span>
                </div>
                <h3 className="mt-4 text-xl font-bold sm:text-2xl">
                  Firekeeper Theory — ตำราแนวคิดธรรมาภิบาลปัญญาประดิษฐ์และการตัดสินใจ (23 บท)
                </h3>
                <p className={`mt-3 text-sm sm:text-base leading-7 ${muted}`}>
                  งานเขียนรากฐานฉบับสมบูรณ์ที่อธิบายว่าทำไมคำตอบที่ลื่นไหลของ LLM จึงไม่เท่ากับความรู้ที่ตรวจสอบได้ พร้อมวางกรอบ Epistemic Discipline การแยกข้อเท็จจริงออกจากข้ออนุมาน และการคงอำนาจตัดสินใจของมนุษย์ในงานที่มีผลกระทบจริง
                </p>
                <div className="mt-4 flex flex-wrap gap-2 text-xs">
                  {['23 บทฉบับเต็ม', 'Epistemic Governance', 'Human Decision Authority', 'PDF / EPUB / Web Reader'].map((badge) => (
                    <span key={badge} className={`rounded-lg border px-2.5 py-1 font-medium ${secondarySurface}`}>
                      {badge}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex flex-col items-stretch sm:items-start lg:items-end justify-center gap-3">
                <img src="/images/firekeeper_share_cover_1789643949589.jpg" alt="FIREKEEPER conceptual publication cover" loading="lazy" decoding="async" fetchPriority="low" width={640} height={360} className="w-full max-w-sm aspect-[16/9] rounded-xl border border-orange-500/25 object-cover shadow-xl" />
                <button
                  type="button"
                  onClick={openTreatise}
                  className="inline-flex min-h-12 w-full sm:w-auto items-center justify-center gap-2.5 rounded-2xl bg-orange-500 px-6 py-3.5 text-sm font-bold text-black shadow-[0_10px_28px_rgba(249,115,22,0.32)] transition-all hover:bg-orange-400 cursor-pointer"
                >
                  <BookOpen className="h-4 w-4" />
                  <span>เปิดอ่านตำราแนวคิด (23 บท)</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <span className={`text-xs ${muted}`}>เปิดอ่านฟรีทุกบท พร้อมไฟล์ PDF และ EPUB</span>
              </div>
            </div>
          </div>

          {/* 3 Companion Conceptual Document Cards */}
          <div className="mt-5 grid gap-4 md:grid-cols-3">
            <article className={`flex flex-col justify-between rounded-2xl border p-5 transition-all hover:border-orange-500/50 ${surface}`}>
              <div>
                <img src="/images/system_architecture_stack_v2_1789396645437.jpg" alt="PUNN PCA system architecture visualization" loading="lazy" className="mb-4 aspect-[16/9] w-full rounded-xl border border-white/10 object-cover" />
                <div className="flex items-center justify-between gap-2">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-orange-500/25 bg-orange-500/10 text-orange-500">
                    <Cpu className="h-5 w-5" />
                  </span>
                  <span className="rounded-full border border-orange-500/30 bg-orange-500/[0.08] px-2.5 py-0.5 text-[10px] font-mono font-bold text-orange-400">
                    12 STAGES · 16 TAGS
                  </span>
                </div>
                <h3 className="mt-4 text-lg font-bold">สถาปัตยกรรม PUNN PCA</h3>
                <p className={`mt-2 text-sm leading-6 ${muted}`}>
                  ข้อกำหนด Canonical Specification ของ PUNN Predictive Cognitive Architecture ทั้ง 12 ขั้นตอน และระบบป้ายกำกับสถานะความรู้ (Epistemic Taxonomy) 16 หมวด
                </p>
              </div>
              <button
                type="button"
                onClick={openPcaSpec}
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-orange-500 hover:text-orange-400 cursor-pointer"
              >
                <span>อ่านข้อกำหนดสถาปัตยกรรม PCA</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </article>

            <article className={`flex flex-col justify-between rounded-2xl border p-5 transition-all hover:border-orange-500/50 ${surface}`}>
              <div>
                <img src="/images/architecture_isometric_stack_1789391564103.jpg" alt="FIRE KEEPER system architecture illustration" loading="lazy" className="mb-4 aspect-[16/9] w-full rounded-xl border border-white/10 object-cover" />
                <div className="flex items-center justify-between gap-2">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-orange-500/25 bg-orange-500/10 text-orange-500">
                    <FileText className="h-5 w-5" />
                  </span>
                  <span className="rounded-full border border-orange-500/30 bg-orange-500/[0.08] px-2.5 py-0.5 text-[10px] font-mono font-bold text-orange-400">
                    SYSTEM WHITEPAPER
                  </span>
                </div>
                <h3 className="mt-4 text-lg font-bold">FIRE KEEPER Whitepaper</h3>
                <p className={`mt-2 text-sm leading-6 ${muted}`}>
                  เอกสารสถาปัตยกรรมระบบ ขอบเขตความสามารถจริงบน Cloudflare Workers + D1 กลไก SHA-256 Tamper-Evident Audit Hash-Chain และขอบเขตความปลอดภัย
                </p>
              </div>
              <button
                type="button"
                onClick={openWhitepaper}
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-orange-500 hover:text-orange-400 cursor-pointer"
              >
                <span>อ่าน Whitepaper ฉบับเต็ม</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </article>

            <article className={`flex flex-col justify-between rounded-2xl border p-5 transition-all hover:border-orange-500/50 ${surface}`}>
              <div>
                <img src="/images/pca_decision_visionary.jpg" alt="Human-centered decision intelligence concept" loading="lazy" className="mb-4 aspect-[16/9] w-full rounded-xl border border-white/10 object-cover" />
                <div className="flex items-center justify-between gap-2">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-orange-500/25 bg-orange-500/10 text-orange-500">
                    <Compass className="h-5 w-5" />
                  </span>
                  <span className="rounded-full border border-orange-500/30 bg-orange-500/[0.08] px-2.5 py-0.5 text-[10px] font-mono font-bold text-orange-400">
                    PHILOSOPHY & AGENCY
                  </span>
                </div>
                <h3 className="mt-4 text-lg font-bold">ปรัชญาและอำนาจตัดสินใจของมนุษย์</h3>
                <p className={`mt-2 text-sm leading-6 ${muted}`}>
                  หลักคิดเบื้องหลังการออกแบบระบบที่ไม่ยกอำนาจอนุมัติให้ AI ไม่ปั้นตัวเลขความมั่นใจเทียม และให้มนุษย์เป็นผู้ทบทวนเหตุผลก่อนรับผิดชอบผลลัพธ์
                </p>
              </div>
              <button
                type="button"
                onClick={openPhilosophy}
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-orange-500 hover:text-orange-400 cursor-pointer"
              >
                <span>อ่านปรัชญาและแนวคิดผู้สร้าง</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </article>
          </div>
        </div>
      </section>

      <section id="how-it-works" className="mx-auto max-w-7xl px-5 py-16 lg:px-8 lg:py-24">
        <div className="fk-eyebrow text-xs font-bold tracking-[.2em]">01 / HOW FIREKEEPER WORKS</div>
        <div className="mt-5 grid gap-5 md:grid-cols-[.8fr_1.2fr] md:items-end">
          <h2 className="max-w-3xl text-3xl font-semibold leading-snug sm:text-5xl">จากโจทย์ซับซ้อน<br /><span className={muted}>สู่เหตุผลที่ตรวจทานได้</span></h2>
          <p className={`max-w-2xl leading-7 ${muted}`}>FIREKEEPER ใช้ PUNN Predictive Cognitive Architecture (PCA) เพื่อจัดกระบวนการวิเคราะห์และกำกับคุณภาพของข้อเสนอ ไม่ได้อ้างว่าเปิดเผยความคิดภายในของโมเดลหรือรับประกันว่าคำตอบถูกต้อง</p>
        </div>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {workflow.map(({ number, icon: Icon, title, text }, index) => (
            <motion.article key={number} initial={reducedMotion ? false : { opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: .15 }} transition={{ duration: .35, delay: index * .04 }} className={`fk-step rounded-2xl border p-6 ${surface}`}>
              <div className="flex items-center justify-between"><span className="fk-eyebrow font-mono text-sm">{number}</span><Icon className="h-5 w-5 text-orange-500" /></div>
              <h3 className="mt-8 text-xl font-semibold">{title}</h3>
              <p className={`mt-3 text-sm leading-7 ${muted}`}>{text}</p>
            </motion.article>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 pb-16 lg:px-8" aria-labelledby="visual-library-title">
        <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="text-xs font-bold tracking-[.25em] text-orange-500">VISUAL REFERENCE LIBRARY</div>
            <h2 id="visual-library-title" className="mt-2 text-2xl font-bold sm:text-3xl">มุมมองประกอบการวิเคราะห์</h2>
          </div>
          <p className={`max-w-xl text-sm leading-6 ${muted}`}>ภาพแนวคิดจากคลังภาพของ FIRE KEEPER ใช้ประกอบการอธิบาย ไม่ใช่ข้อมูลสดหรือผลการวิเคราะห์ของระบบ</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { src: '/images/strategic_analysis_1789548731039.jpg', alt: 'Strategic analysis concept', title: 'Strategic Analysis', detail: 'มองทางเลือกและผลกระทบเชิงกลยุทธ์' },
            { src: '/images/market_trends_1789548758379.jpg', alt: 'Market trends concept', title: 'Market Trends', detail: 'พิจารณาบริบทและการเปลี่ยนแปลงของตลาด' },
            { src: '/images/risk_assessment_1789548771788.jpg', alt: 'Risk assessment concept', title: 'Risk Assessment', detail: 'มองความเสี่ยงและความไม่แน่นอน' },
            { src: '/images/policy_auditing_1789548745776.jpg', alt: 'Policy auditing concept', title: 'Policy Auditing', detail: 'ทบทวนนโยบายและเงื่อนไขกำกับดูแล' },
          ].map((item) => (
            <article key={item.title} className={`overflow-hidden rounded-2xl border ${surface}`}>
              <img src={item.src} alt={item.alt} loading="lazy" className="aspect-[16/10] w-full object-cover" />
              <div className="p-4">
                <h3 className="font-bold">{item.title}</h3>
                <p className={`mt-1 text-sm leading-6 ${muted}`}>{item.detail}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-10 lg:px-8">
        <div className={`fk-example grid gap-8 rounded-3xl border p-6 sm:p-10 lg:grid-cols-[.8fr_1.2fr] ${surface}`}>
          <div>
            <div className="fk-eyebrow text-xs tracking-[.2em]">A PRACTICAL EXAMPLE</div>
            <h2 className="mt-5 text-3xl font-semibold leading-snug">ไม่หยุดแค่<br />“ราคาไหนถูกกว่า”</h2>
            <p className={`mt-5 leading-7 ${muted}`}>สำหรับการเลือกผู้ขาย ระบบช่วยแยกข้อมูลราคาออกจากข้อสรุปเรื่องความคุ้มค่า ชี้สิ่งที่ต้องตรวจเพิ่ม และช่วยให้ผู้อนุมัติเห็นเงื่อนไขก่อนตัดสินใจ</p>
          </div>
          <div id="decision-record" className="min-w-0 scroll-mt-8">
            <div className={`mb-4 flex flex-wrap items-center justify-between gap-3 text-xs ${muted}`}><span className="font-mono tracking-wider">ILLUSTRATIVE DECISION RECORD</span><span className="rounded-full border px-3 py-1.5">ตัวอย่างประกอบ · ไม่ใช่ผลวิเคราะห์จริง</span></div>
            <div className="space-y-3">
              {[
                ['ข้อเท็จจริง', 'ใบเสนอราคาของผู้ขาย A ต่ำกว่าผู้ขาย B', 'border-cyan-500/30 bg-cyan-500/[.06]'],
                ['ข้ออนุมาน', 'A อาจคุ้มค่ากว่า หากต้นทุนดูแลไม่สูงกว่า', 'border-violet-500/30 bg-violet-500/[.06]'],
                ['สิ่งที่ยังไม่รู้', 'ค่าบำรุงรักษา เงื่อนไขบริการ และต้นทุนตลอดอายุใช้งาน', 'border-amber-500/30 bg-amber-500/[.06]'],
              ].map(([title, text, style]) => <div key={title} className={`rounded-xl border p-4 ${style}`}><div className="text-xs font-semibold">{title}</div><p className="mt-2 text-sm leading-6">{text}</p></div>)}
              <div className={`flex items-start gap-3 rounded-xl border p-4 ${isLight ? 'border-orange-200 bg-orange-50' : 'border-orange-500/20 bg-orange-500/[.06]'}`}><UserRound className="mt-0.5 h-5 w-5 shrink-0 text-orange-500" /><div><div className="text-sm font-bold">จุดที่ต้องทบทวนโดยมนุษย์</div><p className={`mt-1 text-xs leading-5 ${muted}`}>ตรวจต้นทุนรวมและเงื่อนไขบริการก่อนอนุมัติการเลือกผู้ขาย</p></div></div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-16 lg:px-8">
        <div className="grid gap-6 md:grid-cols-[.8fr_1.2fr] md:items-end">
          <div>
            <div className="text-xs font-bold tracking-[.28em] text-orange-500">EVIDENCE QUALITY · COUNTERFACTUAL · SIGNPOSTS</div>
            <h2 className="mt-3 text-3xl font-bold sm:text-4xl">ไม่ใช่แค่มีหลักฐาน แต่ต้องรู้ว่าหลักฐานบอกอะไรได้</h2>
          </div>
          <p className={`max-w-2xl leading-7 ${muted}`}>
            ตัวอย่างรายงาน Executive Decision Intelligence ในเอกสารประกอบ แสดงให้เห็นว่าการวิเคราะห์ที่ดีต้องตรวจทั้งความเป็นอิสระของแหล่งข้อมูล น้ำหนักของหลักฐาน สมมติฐานที่อาจผิด และสัญญาณที่จะทำให้ต้องทบทวนข้อสรุป
          </p>
        </div>
        <div className="mt-9 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ['ตรวจความเป็นอิสระของแหล่ง', 'เนื้อหาที่ถูกเผยแพร่ซ้ำไม่ใช่การยืนยันจากหลายแหล่งอย่างอิสระ ต้องแยกจำนวนแหล่งออกจากจำนวนบทความ'],
            ['ประเมินน้ำหนักของหลักฐาน', 'ดูว่าหลักฐานแต่ละชิ้นสนับสนุนหรือแยกแยะสมมติฐานได้จริงเพียงใด ไม่ใช่นับจำนวนข้อความสนับสนุนอย่างเดียว'],
            ['ทดสอบกรณีที่ข้อสรุปอาจผิด', 'ตั้งคำถามว่าอะไรจะเกิดขึ้นหากสมมติฐานสำคัญไม่เป็นจริง และความเสี่ยงใดจะเปลี่ยนตาม'],
            ['กำหนดสัญญาณที่ต้องติดตาม', 'ระบุข้อมูลหรือเหตุการณ์ที่จะทำให้ต้องปรับข้อสรุป พร้อมเปิดเผยช่องว่างข้อมูลที่ยังขัดขวางการตัดสินใจ'],
          ].map(([title, text]) => (
            <article key={title} className={`rounded-2xl border p-5 ${surface}`}>
              <h3 className="font-bold text-orange-500">{title}</h3>
              <p className={`mt-3 text-sm leading-6 ${muted}`}>{text}</p>
            </article>
          ))}
        </div>
        <p className={`mt-5 text-xs leading-6 ${muted}`}>
          กรอบการทบทวนนี้อธิบายวิธีอ่านและตรวจสอบผลวิเคราะห์ ไม่ใช่การรับรองว่าทุกแหล่งข้อมูลได้รับการยืนยันอิสระ หรือทุกขั้นตอนทำงานอัตโนมัติในทุก deployment
        </p>
      </section>

      <section id="capabilities" className={`mt-12 border-y py-20 ${isLight ? 'border-slate-200 bg-white/40' : 'border-white/10 bg-white/[.015]'}`}>
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <div className="max-w-3xl"><div className="text-xs font-bold tracking-[.28em] text-orange-500">CAPABILITIES IN THE PRODUCT</div><h2 className="mt-3 text-3xl font-bold sm:text-4xl">เครื่องมือที่ช่วยให้ AI มีบริบทและตรวจสอบได้</h2><p className={`mt-4 leading-7 ${muted}`}>ความสามารถบางส่วนขึ้นอยู่กับแพ็กเกจ provider และการตั้งค่าของ deployment</p></div>
          <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {capabilities.map(({ icon: Icon, title, text, detail }) => <motion.article key={title} initial={reducedMotion ? false : { opacity: 0, y: 14, filter: "blur(5px)" }} whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }} viewport={{ once: true, amount: .12 }} transition={{ duration: .42 }} className={`fk-feature rounded-2xl border p-6 ${surface}`}><span className="flex h-12 w-12 items-center justify-center rounded-xl border border-orange-500/20 bg-orange-500/[.07] text-orange-500"><Icon className="h-6 w-6" /></span><h3 className="mt-5 text-lg font-bold">{title}</h3><p className={`mt-2 text-sm leading-6 ${muted}`}>{text}</p><p className="mt-4 border-t border-slate-500/15 pt-3 text-[11px] font-medium leading-5 text-orange-500">{detail}</p></motion.article>)}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-20 lg:px-8">
        <div className={`grid gap-8 rounded-[2rem] border p-7 sm:p-10 lg:grid-cols-[.8fr_1.2fr] lg:p-12 ${surface}`}>
          <div><div className="text-xs font-bold tracking-[.25em] text-orange-500">BUILT FOR HUMAN ACCOUNTABILITY</div><h2 className="mt-3 text-3xl font-bold">ตรวจทานได้ โดยไม่ยกอำนาจให้ AI</h2><p className={`mt-4 text-sm leading-7 ${muted}`}>ระบบสนับสนุนการตัดสินใจ: ไม่ถือว่าคำตอบจากโมเดลเป็นข้อเท็จจริงเอง และไม่สร้างความมั่นใจเชิงตัวเลขเมื่อไม่มีข้อมูลวัดผลรองรับ</p></div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              ['หลักฐานมาก่อน', 'เชื่อมข้ออ้างกับหลักฐานเท่าที่มี และแสดงจุดที่ยังยืนยันไม่ได้'],
              ['ความไม่แน่นอนมีที่ยืน', 'แยกสิ่งที่รู้ สิ่งที่อนุมาน และข้อมูลที่ควรหาเพิ่ม'],
              ['คำแนะนำมีเงื่อนไข', 'เมื่อข้อมูลไม่พอ ให้ระบุสิ่งที่ต้องตรวจสอบก่อนเดินหน้าต่อ'],
              ['มนุษย์รับผิดชอบผล', 'ผู้ใช้และองค์กรเป็นผู้ทบทวน อนุมัติ และตัดสินใจขั้นสุดท้าย'],
            ].map(([title, text]) => <div key={title} className={`rounded-xl border p-4 ${secondarySurface}`}><div className="flex items-center gap-2 text-sm font-bold text-orange-500"><CheckCircle2 className="h-4 w-4" />{title}</div><p className={`mt-2 text-sm leading-6 ${muted}`}>{text}</p></div>)}
          </div>
        </div>
      </section>

      <section className={`border-y py-20 ${isLight ? 'border-slate-200 bg-white/40' : 'border-white/10 bg-white/[.015]'}`}>
        <div className="mx-auto grid max-w-7xl gap-8 px-5 lg:grid-cols-[.8fr_1.2fr] lg:px-8">
          <div><div className="text-xs font-bold tracking-[.28em] text-orange-500">MODEL & DEPLOYMENT CHOICE</div><h2 className="mt-3 text-3xl font-bold">เพิ่ม governance ให้กับโมเดลที่คุณเลือก</h2><p className={`mt-4 leading-7 ${muted}`}>เชื่อมต่อผู้ให้บริการที่ระบบรองรับ ใช้ API key ของคุณเอง หรือใช้ Ollama ตามสิทธิ์และการตั้งค่า โดยค่าใช้โมเดล/API ภายนอกเป็นไปตามผู้ให้บริการนั้น</p></div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              ['เลือก provider', 'DeepSeek, OpenAI, Anthropic, Google Gemini, Groq, OpenRouter, Mistral, Perplexity และ custom OpenAI-compatible endpoint'],
              ['ใช้โมเดลในเครื่อง', 'รองรับการตั้งค่า Ollama สำหรับโมเดล local หรือ private endpoint ตาม deployment'],
              ['ควบคุมการวิเคราะห์', 'เลือกโทนคำตอบ การค้นเว็บ และระดับ/รูปแบบการให้เหตุผลที่มีใน workspace'],
              ['กำหนดขอบเขตองค์กร', 'แพ็กเกจระดับสูงมี workspace, policy, SSO/SIEM/API entitlement ตามการเปิดใช้และการตั้งค่าจริง'],
            ].map(([title, text]) => <article key={title} className={`rounded-xl border p-5 ${surface}`}><div className="flex items-center gap-2 font-bold"><LockKeyhole className="h-4 w-4 text-orange-500" />{title}</div><p className={`mt-2 text-sm leading-6 ${muted}`}>{text}</p></article>)}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-20 lg:px-8">
        <div className="max-w-3xl"><div className="text-xs font-bold tracking-[.28em] text-orange-500">FOR REAL DECISION WORK</div><h2 className="mt-3 text-3xl font-bold sm:text-4xl">ใช้กับเรื่องที่ต้องมีเหตุผลรองรับ</h2><p className={`mt-4 leading-7 ${muted}`}>ตัวอย่างโจทย์ที่นำมาวิเคราะห์ได้ ทั้งนี้คุณภาพผลลัพธ์ขึ้นอยู่กับข้อมูลและการตรวจทานของผู้ใช้</p></div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['จัดซื้อและคัดเลือกผู้ขาย', 'เปรียบเทียบราคา เงื่อนไขบริการ ความเสี่ยง และต้นทุนที่ยังต้องขอเพิ่ม'],
            ['กลยุทธ์และการลงทุน', 'แจกแจงทางเลือก สมมติฐาน ตัวขับเคลื่อนผลลัพธ์ และข้อมูลที่ทำให้เปลี่ยนใจ'],
            ['นโยบายและความเสี่ยง', 'ทบทวนข้อเสนอ ผลกระทบ ผู้มีส่วนได้เสีย และความไม่แน่นอน'],
            ['ตรวจเอกสารและข้อเสนอ', 'สรุปประเด็นจากไฟล์ แล้วตรวจข้ออ้าง หลักฐาน และคำถามที่ยังค้าง'],
          ].map(([title, text]) => <article key={title} className={`rounded-2xl border p-5 ${surface}`}><h3 className="font-bold">{title}</h3><p className={`mt-2 text-sm leading-6 ${muted}`}>{text}</p></article>)}
        </div>
      </section>

      <section className={`border-y py-20 ${isLight ? 'border-slate-200 bg-white/40' : 'border-white/10 bg-white/[.015]'}`}>
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <div className="grid gap-6 md:grid-cols-[.8fr_1.2fr] md:items-end"><div><div className="text-xs font-bold tracking-[.28em] text-orange-500">TRACEABLE WORK</div><h2 className="mt-3 text-3xl font-bold">ทบทวนย้อนหลังได้ตามสิทธิ์ที่ใช้</h2></div><p className={`max-w-2xl leading-7 ${muted}`}>Decision Record และ audit trace ช่วยเก็บ identifiers กับสรุปข้อมูลกำกับการวิเคราะห์ มี integrity hash แบบ tamper-evident ตามขอบเขต runtime เพื่อช่วยตรวจพบการเปลี่ยนแปลงของ trace</p></div>
          <div className={`mt-7 flex items-start gap-3 rounded-xl border p-5 ${isLight ? 'border-amber-200 bg-amber-50' : 'border-amber-500/20 bg-amber-500/[.06]'}`}><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" /><p className={`text-sm leading-6 ${muted}`}>Trace ไม่ได้พิสูจน์ว่าข้อสรุปถูกต้อง และไม่ใช่ WORM storage, trusted timestamp หรือใบรับรองความปลอดภัยจากหน่วยงานภายนอก การเก็บข้อมูลและ integration ขึ้นอยู่กับแพ็กเกจและ deployment</p></div>
        </div>
      </section>

      <section id="plans" className="mx-auto max-w-7xl px-5 py-20 lg:px-8">
        <div className="text-center"><div className="text-xs font-bold tracking-[.28em] text-orange-500">FIREKEEPER PLANS</div><h2 className="mt-3 text-3xl font-bold sm:text-4xl">เริ่มเล็ก แล้วขยายตาม workflow</h2><p className={`mx-auto mt-4 max-w-2xl ${muted}`}>ราคาและสิทธิ์หลักอ้างอิงจากแพ็กเกจในระบบ ค่า API ของผู้ให้บริการ AI ภายนอกไม่รวมในค่าบริการ</p></div>
        <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {plans.map((plan) => {
            const id = plan.id as PlanId;
            const isFeatured = id === 'professional';
            const price = plan.monthlyPriceThb === null ? 'ติดต่อทีม' : plan.monthlyPriceThb === 0 ? 'ฟรี' : `${plan.monthlyPriceThb.toLocaleString('th-TH')} บาท/เดือน`;
            return (
              <article key={id} className={`relative flex flex-col rounded-2xl border p-6 ${isFeatured ? 'border-orange-500 bg-orange-500/[.08]' : surface}`}>
                {isFeatured && <span className="absolute right-5 top-5 rounded-full bg-orange-500 px-3 py-1 text-[10px] font-bold text-black">สำหรับนักวิเคราะห์</span>}
                <h3 className="text-xl font-bold">{plan.name.replace('FIREKEEPER ', '')}</h3><div className="mt-4 text-2xl font-extrabold text-orange-500">{price}</div>
                <p className={`mt-2 min-h-12 text-sm ${muted}`}>{planAudience[id]}</p>
                <ul className="mt-5 space-y-3 text-sm">{plan.features.map((feature) => <li key={feature} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-orange-500" /><span>{planFeatureLabels[feature]}</span></li>)}</ul>
                <button type="button" onClick={onNavigatePlans || onEnter} className="mt-7 rounded-xl border border-orange-500/50 px-4 py-3 text-sm font-bold text-orange-500 transition-colors hover:bg-orange-500 hover:text-black">{id === 'free' ? 'เริ่มใช้ฟรี' : id === 'enterprise' ? 'คุยเรื่องการใช้งานองค์กร' : 'ดูแพ็กเกจและสมัคร'}</button>
              </article>
            );
          })}
        </div>
        <div className={`mx-auto mt-6 flex max-w-4xl items-start gap-3 rounded-xl border p-4 text-sm leading-6 ${surface} ${muted}`}><UsersRound className="mt-0.5 h-5 w-5 shrink-0 text-orange-500" /><p>ต้องการประเมิน workflow จริงก่อนเลือกแพ็กเกจ? ดูรายละเอียด Governance Validation Program และ Pilot ในหน้าแพ็กเกจ</p></div>
      </section>

      <section className="fk-final mx-auto max-w-7xl px-5 py-20 text-center lg:px-8 lg:py-28">
        <div className="text-xs font-semibold tracking-[.25em] text-amber-500">BRING ONE REAL DECISION</div>
        <h2 className="mt-6 text-3xl font-semibold leading-snug sm:text-5xl">มีเรื่องสำคัญที่ยังตัดสินใจยากไหม?</h2>
        <p className={`mx-auto mt-5 max-w-2xl leading-7 ${muted}`}>เริ่มจากหนึ่งคำถาม แนบข้อมูลที่มี แล้วดูว่าหลักฐาน ทางเลือก และสิ่งที่ยังต้องรู้พาคุณไปทางไหน</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3"><button type="button" onClick={onEnter} className="fk-primary inline-flex min-h-12 items-center gap-3 rounded-xl px-7 py-4 font-bold">เริ่มวิเคราะห์ฟรี <ArrowRight className="h-4 w-4" /></button><a href="#plans" className="fk-secondary inline-flex min-h-12 items-center gap-2 rounded-xl border px-6 py-4 font-medium">เลือกแพ็กเกจ <ArrowUpRight className="h-4 w-4" /></a></div>
        <p className={`mt-4 text-xs ${muted}`}>AI ช่วยวิเคราะห์ · คุณยังเป็นผู้ตัดสินใจ</p>
      </section>

      <footer className={`border-t ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-5 py-10 md:flex-row md:items-center md:justify-between lg:px-8">
          <div className="flex items-center gap-3"><Flame className="h-6 w-6 fill-orange-500 text-orange-500" /><div><div className="text-sm font-bold tracking-[.2em]">FIREKEEPER</div><div className={`text-xs ${muted}`}>Model-Agnostic AI Governance & Decision Intelligence Workspace</div></div></div>
          <div className={`flex flex-wrap gap-5 text-sm ${muted}`}>
            <button type="button" onClick={openTreatise} className="inline-flex items-center gap-1.5 font-semibold text-orange-500 hover:text-orange-400 cursor-pointer"><BookOpen className="h-4 w-4" />ตำราแนวคิด (23 บท)</button>
            <button type="button" onClick={openPcaSpec} className="hover:text-orange-400 cursor-pointer">สถาปัตยกรรม PUNN PCA</button>
            <button type="button" onClick={openWhitepaper} className="hover:text-orange-400 cursor-pointer">Whitepaper</button>
            <button type="button" onClick={openPhilosophy} className="hover:text-orange-400 cursor-pointer">ปรัชญา & ผู้สร้าง</button>
            <button type="button" onClick={onNavigateDocs} className="hover:text-orange-400 cursor-pointer">สารบัญเอกสาร</button>
            <a href="https://github.com/punn-pca/firekeeper-core" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-orange-400"><Github className="h-4 w-4" />GitHub</a>
          </div>
        </div>
      </footer>
    </main>
  );
};
