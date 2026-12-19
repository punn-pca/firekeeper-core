import { FIREKEEPER_ARCHITECTURE_NAME } from '../content/firekeeperArchitectureName';
import React, { useState } from 'react';
import { 
  ShieldCheck, 
  Brain, 
  Flame, 
  ArrowLeft, 
  CheckCircle2, 
  Layers, 
  Cpu, 
  Lock, 
  Database, 
  FileCheck, 
  ExternalLink, 
  Copy, 
  Check, 
  BookOpen,
  Scale,
  Sparkles,
  GitBranch,
  Terminal,
  Key
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { TaxonomyTag } from './TaxonomyTag';
import { INFORMATION_TAXONOMY_LIST, TAXONOMY_PILLARS, TaxonomyPillar } from '../utils/taxonomyTokens';

interface PunnPcaCanonicalPageProps {
  onBackToApp?: () => void;
  onNavigateHome?: () => void;
}

export const PunnPcaCanonicalPage: React.FC<PunnPcaCanonicalPageProps> = ({
  onBackToApp,
  onNavigateHome
}) => {
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const [copiedCitation, setCopiedCitation] = useState(false);
  const [selectedStage, setSelectedStage] = useState<number | null>(null);

  const CANONICAL_STAGES = [
    {
      num: '01',
      id: 'intent-definition',
      nameEn: 'Intent Definition',
      nameTh: 'การระบุเจตนาและความต้องการ',
      icon: '🎯',
      description: 'ถอดรหัสความต้องการที่แท้จริงของผู้ใช้ ระบุเป้าหมาย สัญญาณความต้องการ จัดระเบียบความคาดหวัง และแยกแยะคำสั่งเชิงยุทธศาสตร์ออกจากคำถามทั่วไป',
      fsmGate: 'Intent Clarification & Objective Scaffolding',
      input: 'ดิบ (Raw Natural Language Query / Business Problem Statement)',
      output: 'Structured Intent Object with Core Objective Vector'
    },
    {
      num: '02',
      id: 'context-understanding',
      nameEn: 'Context Understanding',
      nameTh: 'การทำความเข้าใจบริบทและข้อจำกัด',
      icon: '🌐',
      description: 'วิเคราะห์บริบทแวดล้อม เงื่อนไขเฉพาะ กฎหมาย/ข้อบังคับอุตสาหกรรม กรอบเวลา งบประมาณ และระบุตัวแสดงหลัก (Stakeholder Boundaries)',
      fsmGate: 'Environmental & Constraint Validation',
      input: 'Intent Object + Context Data + Temporal/Legal Constraints',
      output: 'Context Boundary Map with Explicit Constraints Matrix'
    },
    {
      num: '03',
      id: 'purpose-scope',
      nameEn: 'Purpose & Scope',
      nameTh: 'การกำหนดวัตถุประสงค์และขอบเขต',
      icon: '📐',
      description: 'กำหนดขอบเขตของการวิเคราะห์ (In-Scope vs. Out-of-Scope) ป้องกันการขยายขอบเขตโดยไม่จำเป็น (Scope Creep) และกำหนดเกณฑ์ความสำเร็จ (Success Criteria)',
      fsmGate: 'Scope Lock & Governance Perimeter Definition',
      input: 'Context Boundary Map',
      output: 'Locked Scope Definition with Strategic Bounds'
    },
    {
      num: '04',
      id: 'data-structuring',
      nameEn: 'Data Structuring & LTM',
      nameTh: 'การจัดโครงสร้างข้อมูลและการดึงความจำ',
      icon: '🗄️',
      description: 'จัดระเบียบข้อมูลนำเข้าเป็นคลังสารสนเทศที่มีโครงสร้าง ดึงข้อมูลหน่วยความจำระยะยาว (Long-Term Memory) ผ่าน Hard Relevance Gate เพื่อป้องกัน Memory Pollution',
      fsmGate: 'Relevance & Provenance Gate (threshold is runtime-configured, not a universal canonical constant) & Deduplication',
      input: 'Raw Documents, User Assertions, Relevant LTM Memory Bank',
      output: 'Structured Knowledge Base & Epistemic Token Registry'
    },
    {
      num: '05',
      id: 'relationship-modeling',
      nameEn: 'Relationship Modeling',
      nameTh: 'แบบจำลองความสัมพันธ์เชิงตรรกะ',
      icon: '🕸️',
      description: 'สร้างกราฟ Directed Acyclic Graph (DAG) และแบบจำลองความสัมพันธ์เชิงเหตุผล (Causal & Dependency Modeling) ระหว่างตัวแปร ปัจจัยขับเคลื่อน และผลกระทบ',
      fsmGate: 'Causal Directed Graph Consistency Check',
      input: 'Structured Knowledge Base',
      output: 'Causal Dependency Graph with Causal Links'
    },
    {
      num: '06',
      id: 'evidence-evaluation',
      nameEn: 'Evidence Evaluation',
      nameTh: 'ประเมินและจำแนกหลักฐานเชิงประจักษ์',
      icon: '🔍',
      description: 'ตรวจสอบความถูกต้องของหลักฐาน ถ่วงน้ำหนักความน่าเชื่อถือ และติดป้ายกำกับตาม Epistemic Taxonomy ([FACT], [INFERENCE], [HYPOTHESIS], [UNKNOWN], [EVIDENCE] ฯลฯ)',
      fsmGate: 'Evidence Quality & Epistemic Classification Gate',
      input: 'Causal Dependency Graph + Evidence Items',
      output: 'Governed Evidence Set & Weighted Evidentiary Ledger'
    },
    {
      num: '07',
      id: 'hypothesis-formation',
      nameEn: 'Hypothesis Formation (ACH)',
      nameTh: 'สมมติฐานทางเลือกคู่ขนาน ACH',
      icon: '⚖️',
      description: 'สร้างชุดสมมติฐานทางเลือกคู่ขนาน (H1, H2, H3) จากหลักฐานที่ผ่านการประเมินแล้ว ตามระเบียบวิธี Analysis of Competing Hypotheses เพื่อป้องกัน Confirmation Bias',
      fsmGate: 'Mutually Exclusive & Collectively Exhaustive (MECE) Hypothesis Gate',
      input: 'Governed Evidence Set + Strategic Query',
      output: 'ACH Multi-Hypothesis Set with Evidence Links'
    },
    {
      num: '08',
      id: 'risk-critique',
      nameEn: 'Risk & Critique Analysis',
      nameTh: 'วิเคราะห์ความเสี่ยงและจุดวิพากษ์',
      icon: '🛡️',
      description: 'จำลองการโจมตีเชิงตรรกะ (Red Team AI / Vulnerability Critique) ระบุจุดบอด (Blind Spots) ประเมินความเสี่ยงขาลง (Downside Risks) และสมมติฐานที่เปราะบาง',
      fsmGate: 'Adversarial Stress-Test & Vulnerability Assessment',
      input: 'Diagnostic Evidence Matrix + System Hypotheses',
      output: 'Risk Matrix, Vulnerability Report & Worst-Case Scenario Tree'
    },
    {
      num: '09',
      id: 'strategic-options',
      nameEn: 'Strategic Options',
      nameTh: 'สังเคราะห์ทางเลือกเชิงยุทธศาสตร์',
      icon: '📊',
      description: 'เปรียบเทียบทางเลือกเชิงยุทธศาสตร์ วิเคราะห์ Trade-offs และระบุความไม่แน่นอน โดยไม่สร้างคะแนนความน่าจะเป็นที่ไม่มีหลักฐานรองรับ',
      fsmGate: 'Confidence / Probability Boundary & Trade-off Review (numeric values only with measurement and calibration provenance)',
      input: 'Risk Matrix + Validated Hypotheses',
      output: 'Strategic Options with explicit trade-offs, uncertainty, and confidence only where measurement provenance exists'
    },
    {
      num: '10',
      id: 'analysis-communication',
      nameEn: 'Analysis Communication',
      nameTh: 'การสื่อสารบทวิเคราะห์ผู้บริหาร',
      icon: '📑',
      description: 'สังเคราะห์บทวิเคราะห์เป็น Executive Decision Dossier สื่อสารชัดเจน กระชับ พร้อม Real-time Epistemic Transparency Stream และ Actionable Next Steps',
      fsmGate: 'Executive Readability & Structured Taxonomy Rendering Gate',
      input: 'Strategic Options Portfolio + Measured/Unknown Confidence State',
      output: 'Executive Dossier & Multi-Perspective Strategic Brief'
    },
    {
      num: '11',
      id: 'review-verification',
      nameEn: 'Review & Verification',
      nameTh: 'การทบทวนและตรวจสอบความสอดคล้อง',
      icon: '✅',
      description: 'ทบทวนข้ออ้าง ช่องว่างของหลักฐาน ความไม่แน่นอน และความสอดคล้องกับกฎกำกับดูแลภายใน',
      fsmGate: 'Governance Review & Unsupported-Claim Audit',
      input: 'Complete Reasoning Trace & Generated Output',
      output: 'Governed Output + Canonical Runtime Trace + Integrity Metadata'
    },
    {
      num: '12',
      id: 'continuous-improvement',
      nameEn: 'Continuous Improvement & Human Agency',
      nameTh: 'ปรับปรุงอย่างต่อเนื่องและเคารพ Human Agency',
      icon: '🔥',
      description: 'บันทึกบทเรียนจากรอบการวิเคราะห์และยืนยันขอบเขต Human Agency โดยไม่อ้างว่า stage นี้เป็นการอนุมัติจริง; งานที่ policy กำหนดให้อนุมัติจะเข้าสู่ governance approval workflow แยกต่างหาก',
      fsmGate: 'Human Agency Boundary (advisory runtime; approval enforced separately by governance workflow)',
      input: 'Validated Analysis + Governance State',
      output: 'Learning State + Human Agency Boundary Metadata'
    }
  ];

  const citationText = `PUNN. (2026). PUNN Predictive Cognitive Architecture (PCA): project architecture specification. FIRE KEEPER Project.`;

  const handleCopyCitation = () => {
    navigator.clipboard.writeText(citationText);
    setCopiedCitation(true);
    setTimeout(() => setCopiedCitation(false), 2000);
  };

  return (
    <div className={`min-h-screen ${isLight ? 'bg-slate-50 text-slate-900' : 'bg-[#0B0F19] text-slate-100'} transition-colors duration-200`}>
      {/* Top Header / Breadcrumb Bar */}
      <header className={`sticky top-0 z-30 border-b backdrop-blur-md px-4 sm:px-8 py-3.5 ${
        isLight ? 'bg-white/90 border-slate-200 shadow-sm' : 'bg-[#0F172A]/90 border-slate-800'
      }`}>
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={onNavigateHome || onBackToApp}
              className={`inline-flex items-center gap-1.5 min-h-11 px-3 py-2.5 rounded-lg text-sm font-mono font-medium border transition-colors cursor-pointer ${
                isLight 
                  ? 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-700' 
                  : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300'
              }`}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to FIRE KEEPER</span>
            </button>
            <div className="h-4 w-px bg-slate-300 dark:bg-slate-700 hidden sm:block" />
            <nav className="hidden sm:flex items-center gap-1.5 text-xs font-mono text-slate-500">
              <span>firekeeper.site</span>
              <span>/</span>
              <span className="text-[#FF8A00] font-bold">punn-pca</span>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-emerald-500/10 text-emerald-500 border border-emerald-500/30">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Canonical Standard v3.0
            </span>
          </div>
        </div>
      </header>

      {/* Main Canonical Content */}
      <main className="max-w-5xl mx-auto px-4 sm:px-8 py-10 sm:py-16 space-y-16">
        
        {/* Section 1: Hero & Canonical Entity Definition */}
        <section className="space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-medium border bg-amber-500/10 border-amber-500/30 text-amber-500">
            <Flame className="w-3.5 h-3.5 text-[#FF8A00]" />
            <span>Canonical Architecture Knowledge Base · PUNN Predictive Cognitive Architecture (PCA) · conceptual</span>
          </div>

          <div className="space-y-3">
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight font-sans leading-tight">
              {FIREKEEPER_ARCHITECTURE_NAME}
            </h1>
            <p className="text-lg sm:text-xl font-medium text-[#FF8A00]">
              Project architecture history &amp; conceptual governance model
            </p>
          </div>

          {/* Canonical Definition Box */}
          <div className={`p-6 rounded-xl border space-y-4 ${
            isLight ? 'bg-white border-amber-200/80 shadow-sm' : 'bg-slate-900/80 border-amber-500/20'
          }`}>
            <h2 className="text-xs font-mono uppercase tracking-wider text-amber-500 font-bold flex items-center gap-2">
              <BookOpen className="w-4 h-4" />
              Canonical Definition · คำจำกัดความอย่างเป็นทางการ
            </h2>
            <div className="space-y-3">
              <p className="text-base sm:text-lg leading-relaxed font-medium">
                <strong>PUNN Predictive Cognitive Architecture (PCA)</strong> is an enterprise-grade cognitive reasoning and decision intelligence framework developed by <strong>PUNN</strong>. It provides the conceptual architecture and governance model for the <strong>FIRE KEEPER</strong> platform. It defines a structured 12-stage analytical pipeline for intent, context, scope, data, relationships, evidence, hypotheses, risk critique, strategic options, communication, review, and human agency. This page specifies architectural principles; it does not by itself assert that every stage, Bayesian calculation, cryptographic control, or enterprise capability is implemented or independently validated in every deployment.
              </p>
              <div className={`p-4 rounded-lg border text-sm sm:text-base leading-relaxed space-y-2 ${
                isLight ? 'bg-amber-50/60 border-amber-200 text-slate-800' : 'bg-amber-500/10 border-amber-500/30 text-slate-100'
              }`}>
                <p className={`font-medium ${isLight ? 'text-slate-900' : 'text-white'}`}>
                  <strong className="text-[#FF8A00]">FIRE KEEPER</strong> คือ Model-Agnostic AI Governance &amp; Decision Intelligence Workspace ที่ช่วยจัดโครงสร้างการวิเคราะห์ข้อมูล หลักฐาน ความเสี่ยง และทางเลือก เพื่อสนับสนุนการตัดสินใจของมนุษย์ โดยไม่ถือว่าคำตอบจาก AI เป็นข้อเท็จจริงหรือการอนุมัติ
                </p>
                <p className={`text-xs sm:text-sm pt-2 border-t ${
                  isLight ? 'border-amber-200 text-slate-700' : 'border-amber-500/20 text-slate-200'
                }`}>
                  <strong className="text-[#FF8A00]">PUNN Predictive Cognitive Architecture (PCA)</strong> คือสถาปัตยกรรมพื้นฐานที่ขับเคลื่อน FIRE KEEPER โดยจัดเตรียมกรอบการทำงานที่มีโครงสร้างสำหรับ บริบท หลักฐาน การให้เหตุผล และปัญญาด้านการตัดสินใจ
                </p>
              </div>
            </div>
            <div className="pt-2 flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 border-t border-slate-200 dark:border-slate-800">
              <span>Canonical Version: <strong>3.0 (2026 Edition)</strong></span>
              <span>•</span>
              <span>Creator / Architect: <strong>Kriangkrai Kamphaen (เกรียงไกร คำแผ่น)</strong></span>
              <span>•</span>
              <span>Platform Implementation: <strong>FIRE KEEPER (firekeeper.site)</strong></span>
            </div>
          </div>
        </section>

        {/* Section 2: Entity Relationship Graph & Architectural Lineage */}
        <section className="space-y-6">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
            <h2 className="text-2xl font-bold font-sans flex items-center gap-2.5">
              <GitBranch className="w-6 h-6 text-[#FF8A00]" />
              Entity Hierarchy &amp; Architectural Lineage
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              โครงสร้างความสัมพันธ์และสายวิวัฒนาการ 4 ชั้น จากผู้สร้างและ Reference Prototype สู่สถาปัตยกรรม PCA และแพลตฟอร์ม FIRE KEEPER
            </p>
          </div>

          <div className={`p-6 rounded-xl border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 ${
            isLight ? 'bg-white border-slate-200' : 'bg-slate-900/60 border-slate-800'
          }`}>
            <div className="p-4 rounded-lg bg-black/5 dark:bg-black/30 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-xs font-mono text-amber-500 font-bold">1. ARCHITECT / CREATOR</div>
              <h3 className="text-base font-bold">Kriangkrai Kamphaen (เกรียงไกร คำแผ่น)</h3>
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Cognitive Architect และผู้ริเริ่มหลักการ Epistemic Purity, ทฤษฎีเอกภาพแห่งผู้รักษาไฟ และกระบวนการลดเอนโทรปีทางความคิด
              </p>
            </div>

            <div className="p-4 rounded-lg bg-sky-500/5 border border-sky-500/30 space-y-2">
              <div className="text-xs font-mono text-sky-400 font-bold">2. HISTORICAL PROTOTYPE</div>
              <h3 className="text-base font-bold text-sky-400">punn-pca Prototype</h3>
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Reference Prototype &amp; Cognitive DNA 12 ขั้นตอน บันทึกใน repository <code>punn-pca/punn-cognitive-architecture</code>
              </p>
            </div>

            <div className="p-4 rounded-lg bg-amber-500/5 border border-amber-500/30 space-y-2 relative">
              <div className="text-xs font-mono text-amber-500 font-bold">3. COGNITIVE ARCHITECTURE</div>
              <h3 className="text-base font-bold text-[#FF8A00]">PUNN Predictive Cognitive Architecture (PCA)</h3>
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                สถาปัตยกรรมปัญญาประดิษฐ์ 12 ขั้นตอน (FSM with Epistemic Gates) จัดระเบียบการให้เหตุผล (“LLMs generate language. PCA structures reasoning.”)
              </p>
            </div>

            <div className="p-4 rounded-lg bg-emerald-500/5 border border-emerald-500/30 space-y-2">
              <div className="text-xs font-mono text-emerald-500 font-bold">4. ENTERPRISE PLATFORM</div>
              <h3 className="text-base font-bold text-emerald-400">FIRE KEEPER</h3>
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Model-Agnostic AI Governance &amp; Decision Intelligence Workspace สำหรับช่วยจัดโครงสร้างการวิเคราะห์และการตัดสินใจโดยมนุษย์ (firekeeper.site)
              </p>
            </div>
          </div>

          {/* Historical Reference Callout */}
          <div className={`p-4 rounded-xl border font-mono text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            isLight ? 'bg-sky-50/80 border-sky-200 text-sky-950' : 'bg-sky-950/30 border-sky-500/30 text-sky-200'
          }`}>
            <div className="flex items-center gap-2.5">
              <Terminal className="w-4 h-4 text-sky-500 shrink-0" />
              <span>Historical Architecture Reference: <strong>github.com/punn-pca/punn-cognitive-architecture</strong></span>
            </div>
            <a 
              href="https://github.com/punn-pca/punn-cognitive-architecture" 
              target="_blank" 
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline shrink-0"
            >
              <span>View Repository</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </section>

        {/* Section 3: The 12 Canonical Stages */}
        <section className="space-y-6">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
            <h2 className="text-2xl font-bold font-sans flex items-center gap-2.5">
              <Layers className="w-6 h-6 text-[#FF8A00]" />
              The 12 Canonical Stages of PCA (v3.0 Pipeline)
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              แบบจำลองกระบวนการวิเคราะห์ 12 stages พร้อมแนวทางกำกับเชิงญาณวิทยาในแต่ละ stage; รายละเอียดการทำงานจริงขึ้นอยู่กับ runtime implementation
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {CANONICAL_STAGES.map((stg, index) => (
              <div 
                key={stg.id}
                onClick={() => setSelectedStage(selectedStage === index ? null : index)}
                className={`p-5 rounded-xl border transition-all cursor-pointer ${
                  selectedStage === index
                    ? 'border-amber-500 bg-amber-500/5 shadow-md'
                    : isLight 
                      ? 'bg-white border-slate-200 hover:border-slate-300' 
                      : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">{stg.icon}</span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold text-[#FF8A00]">STAGE {stg.num}</span>
                        <h3 className="text-sm font-bold">{stg.nameEn}</h3>
                      </div>
                      <p className="text-xs text-slate-500 font-medium">{stg.nameTh}</p>
                    </div>
                  </div>
                </div>

                <p className="text-xs leading-relaxed mt-3 text-slate-600 dark:text-slate-300">
                  {stg.description}
                </p>

                <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-1.5 text-[11px] font-mono">
                  <div className="text-amber-600 dark:text-amber-400">
                    <strong>Gate:</strong> {stg.fsmGate}
                  </div>
                  {selectedStage === index && (
                    <div className="space-y-1 pt-1 text-slate-500 dark:text-slate-400">
                      <div><strong>Input:</strong> {stg.input}</div>
                      <div><strong>Output:</strong> {stg.output}</div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Section 4: Epistemic Evidence Taxonomy */}
        <section className="space-y-6">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
            <h2 className="text-2xl font-bold font-sans flex items-center gap-2.5">
              <CheckCircle2 className="w-6 h-6 text-emerald-500" />
              Epistemic Evidence &amp; Information Taxonomy Standard (16 Tags / 4 Pillars)
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              มาตรฐานคำศัพท์ 16 tags ภายใต้ 4 เสาหลัก เพื่อแยกสถานะของข้อมูลและข้ออ้างอย่างโปร่งใส; taxonomy ช่วยจัดการความไม่แน่นอน แต่ไม่รับประกันว่าจะขจัด hallucination ได้ทั้งหมด
            </p>
          </div>

          <div className="space-y-8">
            {(Object.keys(TAXONOMY_PILLARS) as TaxonomyPillar[]).map((pillarKey) => {
              const pillar = TAXONOMY_PILLARS[pillarKey];
              const items = INFORMATION_TAXONOMY_LIST.filter((t) => t.pillar === pillarKey);

              return (
                <div key={pillarKey} className="space-y-3.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800/80">
                    <div className="flex items-center gap-2.5">
                      <span className={`px-2.5 py-1 text-xs font-mono font-bold rounded-md border ${pillar.badgeClass}`}>
                        {pillar.titleEn}
                      </span>
                      <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                        {pillar.titleTh}
                      </span>
                    </div>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {items.length} Standard Tokens
                    </span>
                  </div>

                  <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                    {pillar.description}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 pt-1">
                    {items.map((tax) => (
                      <div 
                        key={tax.type}
                        className={`p-4 rounded-xl border space-y-2.5 ${
                          isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900/60 border-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <TaxonomyTag type={tax.type} />
                          <span className="text-[10px] font-mono text-slate-400">{tax.thLabel}</span>
                        </div>
                        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          {tax.description}
                        </p>
                        <div className="text-[10px] font-mono text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                          <span>Standard Tag</span>
                          <strong className="text-amber-500 font-mono">{tax.label}</strong>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Section 5: Epistemic measurement boundary */}
        <section className="space-y-6">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
            <h2 className="text-2xl font-bold font-sans flex items-center gap-2.5">
              <Scale className="w-6 h-6 text-purple-500" />
              Measurement &amp; Probability Boundary
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Canonical rules for confidence and probability — implementation details belong to runtime contracts.
            </p>
          </div>
          <div className={`p-6 rounded-xl border space-y-3 ${isLight ? 'bg-white border-slate-200' : 'bg-slate-900/60 border-slate-800'}`}>
            <p className="text-sm leading-relaxed text-slate-500 dark:text-slate-400">
              Authority, credibility, quality, relevance, claim-support and verification are separate dimensions. A value from one dimension must not be substituted for another. Source credibility alone does not establish that a claim is true or verified.
            </p>
            <p className="text-sm leading-relaxed text-slate-500 dark:text-slate-400">
              Confidence is numeric only when the required measurements and calibration provenance exist; otherwise it is N/A/null. Bayesian prior, likelihood and posterior require explicit probability provenance and must not be inferred from source credibility or heuristic evidence strength.
            </p>
          </div>
        </section>

        {/* Section 6: Canonical governance invariants */}
        <section className="space-y-6">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
            <h2 className="text-2xl font-bold font-sans flex items-center gap-2.5">
              <Lock className="w-6 h-6 text-emerald-500" />
              Governance Invariants
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Architecture-level rules only. Deployment/security disclosures live in the Trust documentation.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className={`p-5 rounded-xl border ${isLight ? 'bg-white border-slate-200' : 'bg-slate-900/60 border-slate-800'}`}>
              <div className="text-xs font-mono font-bold text-emerald-500">EPISTEMIC INTEGRITY</div>
              <p className="mt-2 text-xs leading-relaxed text-slate-500">Model output is not truth by default. Unsupported claims retain uncertainty and evidence gaps remain visible.</p>
            </div>
            <div className={`p-5 rounded-xl border ${isLight ? 'bg-white border-slate-200' : 'bg-slate-900/60 border-slate-800'}`}>
              <div className="text-xs font-mono font-bold text-red-500">HUMAN AUTHORITY</div>
              <p className="mt-2 text-xs leading-relaxed text-slate-500">FIRE KEEPER is advisory. Final decision authority remains with the human approval boundary.</p>
            </div>
          </div>
          <p className="text-xs leading-relaxed text-slate-500">
            PCA governance takes reference from principles in frameworks such as NIST AI RMF and ISO/IEC 42001; this is a description of design reference only, not certification, conformance, or independent validation. Cryptographic storage, deployment controls, security implementation, and operational evidence are documented separately and must be assessed against the actual deployment.
          </p>
        </section>

        {/* Section 7: Formal Citation & Attribution */}
        <section className="space-y-4">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
            <h2 className="text-xl font-bold font-sans flex items-center gap-2">
              <FileCheck className="w-5 h-5 text-[#FF8A00]" />
              Canonical Citation &amp; Attribution
            </h2>
          </div>

          <div className={`p-5 rounded-xl border space-y-3 ${
            isLight ? 'bg-white border-slate-200' : 'bg-slate-900/60 border-slate-800'
          }`}>
            <p className="text-xs text-slate-500">
              สำหรับการอ้างอิงเอกสารและสถาปัตยกรรมในงานวิจัย เอกสารวิชาการ หรือการตรวจสอบระบบ กรุณาใช้รูปแบบการอ้างอิงมาตรฐานด้านล่างนี้:
            </p>
            <div className="p-3.5 rounded-lg bg-black/20 border border-slate-200 dark:border-slate-800 font-mono text-xs break-all text-slate-700 dark:text-slate-300">
              {citationText}
            </div>
            <button
              onClick={handleCopyCitation}
              className={`inline-flex items-center gap-1.5 min-h-11 px-3 py-2.5 rounded-lg text-sm font-mono font-medium transition-colors cursor-pointer ${
                copiedCitation
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : 'bg-amber-500/10 hover:bg-amber-500/20 text-[#FF8A00] border border-amber-500/30'
              }`}
            >
              {copiedCitation ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Copied Citation</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Canonical Citation</span>
                </>
              )}
            </button>
          </div>
        </section>

      </main>

      {/* Footer */}
  
    </div>
  );
};
