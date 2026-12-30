import { FIREKEEPER_ARCHITECTURE_NAME } from '../content/firekeeperArchitectureName';
import { useEffect } from 'react';
import { ArrowRight, BookOpen, CirclePlay, Flame, Github, Tag } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { ProcurementDemo } from './ProcurementDemo';
import { AdversarialEvidenceDemo } from './AdversarialEvidenceDemo';
import { LiveDecisionDemo } from './LiveDecisionDemo';
import { firekeeperHeroCopy } from '../content/firekeeperHeroCopy';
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

export function LandingPage({
  onEnter, onStartGuest, onNavigateDocs, onNavigatePublication, onNavigateBooks, onNavigatePca,
  onNavigateWhitepaper, onNavigateAbout, onNavigatePlans, isLight: propIsLight,
}: LandingPageProps) {
  const { theme } = useTheme();
  const isLight = propIsLight ?? theme === 'light';
  const muted = 'fk-product-muted';
  const surface = 'fk-product-paper';
  const start = onStartGuest ?? onEnter;
  const menuLink = 'inline-flex min-h-10 items-center text-sm font-semibold hover:text-orange-500';
  const navButton = 'flex min-h-12 min-w-0 items-center justify-center gap-1.5 rounded-md px-2 text-sm font-medium sm:px-4';
  const navSecondary = 'hover:text-orange-500';

  useEffect(() => {
    // Keep existing deep links useful even though secondary examples now start collapsed.
    let frame = 0;
    const revealExample = () => {
      const id = window.location.hash.slice(1);
      if (id !== 'decision-record' && id !== 'evidence-demo') return;
      const section = document.getElementById(id);
      const details = section?.closest('details');
      if (details) details.open = true;
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => section?.scrollIntoView({ block: 'start' }));
    };
    revealExample();
    window.addEventListener('hashchange', revealExample);
    return () => {
      window.removeEventListener('hashchange', revealExample);
      window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className={`fk-landing-compact min-h-screen ${isLight ? 'text-stone-950' : 'text-[#f4f1e8]'}`} data-theme={isLight ? 'light' : 'dark'}>
      <header className="border-b">
        <div className="fk-product-shell mx-auto flex flex-col gap-2 px-4 py-2 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <a href="/home" aria-label="ภาพรวม FIRE KEEPER" onClick={event => {
            if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onEnter();
          }} className="inline-flex min-h-10 items-center gap-2 self-start whitespace-nowrap text-sm font-bold tracking-widest sm:self-auto"><Flame className="h-5 w-5 text-orange-500" aria-hidden="true" /> FIRE KEEPER</a>
          <nav aria-label="เมนูหลัก" className="grid w-full grid-cols-3 gap-2 sm:w-auto">
            <a href="#firekeeper-case" className={`${navButton} fk-secondary border`}><CirclePlay className="h-4 w-4 shrink-0" aria-hidden="true" /><span>ดูเดโม</span></a>
            <a href="/plans" className={`${navButton} ${navSecondary}`} onClick={onNavigatePlans ? e => { e.preventDefault(); onNavigatePlans(); } : undefined}><Tag className="h-4 w-4 shrink-0" aria-hidden="true" /><span>ราคา</span></a>
            <a href="/docs" className={`${navButton} ${navSecondary}`} onClick={onNavigateDocs ? e => { e.preventDefault(); onNavigateDocs(); } : undefined}><BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" /><span>คู่มือ</span></a>
          </nav>
        </div>
      </header>

      <div className="fk-product-shell mx-auto space-y-8 px-4 pb-12 sm:space-y-10 sm:px-6">
        <section className="fk-hero py-7 text-center sm:py-10" aria-labelledby="landing-title">
          <div className="relative">
            <div className="text-sm font-medium fk-product-muted">{firekeeperHeroCopy.label}</div>
            <h1 id="landing-title" className="mx-auto mt-3 max-w-4xl font-bold">{firekeeperHeroCopy.title}<br /> <span className="fk-hero-accent">{firekeeperHeroCopy.accent}</span></h1>
            <p className={`mx-auto mt-3 max-w-2xl ${muted}`}>{firekeeperHeroCopy.description}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <a href="#firekeeper-case" className="fk-primary inline-flex min-h-12 items-center gap-2 rounded-md px-3 sm:px-5 py-2.5 text-sm font-semibold">ดูตัวอย่าง <ArrowRight className="h-4 w-4" aria-hidden="true" /></a>
              <button type="button" onClick={start} className="fk-secondary inline-flex min-h-12 items-center rounded-md border px-3 sm:px-5 py-2.5 text-sm font-semibold">ลองโจทย์ของคุณ</button>
            </div>
            <div className={`mt-3 text-sm ${muted}`}>ดูตัวอย่างได้ทันที ไม่ต้องสมัครและไม่ใช้โควตา</div>
          </div>
        </section>

        <LiveDecisionDemo muted={muted} />

        <section id="use-cases" aria-labelledby="use-title">
          <h2 id="use-title" className="font-bold">ใช้กับงานของคุณได้อย่างไร</h2>
          <div className="mt-4 grid gap-0 sm:grid-cols-3 sm:divide-x divide-current/10 border-y fk-product-rule">
            {[
              ['เทียบทางเลือก', 'เทียบราคา เงื่อนไข และความเสี่ยง โดยไม่ทึกทักว่าตัวเลือกถูกที่สุดดีที่สุด'],
              ['ตรวจข้ออ้าง', 'เปิดดูต้นทาง แยกสิ่งที่แหล่งข้อมูลรองรับออกจากสิ่งที่ยังต้องพิสูจน์'],
              ['ส่งต่อให้คนตัดสินใจ', 'เก็บเหตุผลและสิ่งที่ต้องถามเพิ่ม ผู้รับผิดชอบเลือกอนุมัติ ปฏิเสธ หรือขอข้อมูลเพิ่มได้ตามสิทธิ์'],
            ].map(([title, text]) => (
              <article key={title} className="py-4 sm:px-5 first:pl-0 last:pr-0 border-b last:border-b-0 sm:border-b-0 fk-product-rule">
                <h3 className="font-bold">{title}</h3><p className={`mt-1 ${muted}`}>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="try" aria-labelledby="try-title" className={`rounded-xl border p-5 sm:p-7 ${surface}`}>
          <h2 id="try-title" className="font-bold">มีโจทย์ที่ต้องตัดสินใจอยู่ไหม?</h2>
          <p className={`mt-2 ${muted}`}>ลองหนึ่งโจทย์ฟรีก่อน ถ้าทีมต้องการประวัติและขั้นตอนตรวจทาน ค่อยดูสิทธิ์ของแต่ละแพ็กเกจ</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <a href="/home" className="fk-primary inline-flex min-h-12 items-center gap-2 rounded-md px-5 py-2.5 font-semibold">เริ่มวิเคราะห์ฟรี <ArrowRight className="h-4 w-4" aria-hidden="true" /></a>
            <a href="/plans" onClick={onNavigatePlans ? e => { e.preventDefault(); onNavigatePlans(); } : undefined} className="fk-secondary inline-flex min-h-12 items-center rounded-md border px-5 py-2.5 font-semibold">ดูแพ็กเกจและราคา</a>
          </div>
        </section>

        <section aria-labelledby="faq-title">
          <h2 id="faq-title" className="font-bold">ก่อนเริ่มใช้</h2>
          <details className="fk-case-details mt-3 border-y border-current/10">
            <summary className="min-h-12 cursor-pointer py-3 font-semibold">มีลิงก์แล้วถือว่าตรวจข้ออ้างผ่านไหม?</summary>
            <p className={`pb-3 ${muted}`}>ไม่เสมอไป ลิงก์บอกว่าข้ออ้างอ้างถึงอะไร ต้องเปิดอ่านว่าหลักฐานรองรับทั้งข้อหรือไม่ก่อนนำไปใช้</p>
          </details>
          <details className="fk-case-details border-b border-current/10">
            <summary className="min-h-12 cursor-pointer py-3 font-semibold">FIRE KEEPER ตัดสินใจแทนเราไหม?</summary>
            <p className={`pb-3 ${muted}`}>ไม่ ระบบช่วยจัดข้อมูล ทางเลือก และสิ่งที่ยังขาด ส่วนการอนุมัติและการลงมือทำเป็นของผู้รับผิดชอบ</p>
          </details>
          <div className={`mt-4 flex flex-wrap gap-x-5 ${muted}`}>
            <a href="#decision-record" className={menuLink}>เปิดตัวอย่างใบเสนอราคา</a>
            <a href="#evidence-demo" className={menuLink}>ลองตรวจข้ออ้างกับหลักฐาน</a>
          </div>
          <details className="fk-case-details mt-2 rounded-xl border border-current/10 px-3">
            <summary className="min-h-12 cursor-pointer py-3 font-semibold">ตัวอย่างสมมติ: เทียบใบเสนอราคา</summary>
            <ProcurementDemo isLight={isLight} onTry={start} />
          </details>
          <details className="fk-case-details mt-2 rounded-xl border border-current/10 px-3">
            <summary className="min-h-12 cursor-pointer py-3 font-semibold">ตัวอย่างสมมติ: ตรวจข้ออ้าง</summary>
            <AdversarialEvidenceDemo isLight={isLight} onTry={start} />
          </details>
        </section>
      </div>

      <footer id="conceptual-foundation" className="scroll-mt-28 border-t border-current/10">
        <div className={`fk-product-shell mx-auto flex flex-wrap gap-x-5 gap-y-1 px-4 py-5 sm:px-6 ${muted}`}>
          <button type="button" onClick={onNavigatePublication ?? onNavigateBooks ?? onNavigateDocs ?? onEnter} className={menuLink}>ตำราแนวคิด</button>
          <button type="button" onClick={onNavigatePca ?? onNavigateDocs ?? onEnter} className={menuLink}>{FIREKEEPER_ARCHITECTURE_NAME}</button>
          <button type="button" onClick={onNavigateWhitepaper ?? onNavigateDocs ?? onEnter} className={menuLink}>Whitepaper</button>
          <button type="button" onClick={onNavigateAbout ?? onNavigateDocs ?? onEnter} className={menuLink}>ปรัชญาและผู้สร้าง</button>
          <a href="https://github.com/punn-pca/firekeeper-core" target="_blank" rel="noopener noreferrer" className={`${menuLink} gap-1.5`}><Github className="h-4 w-4" aria-hidden="true" />GitHub</a>
        </div>
      </footer>
    </div>
  );
}
