import { ArrowRight, BookOpen, ExternalLink, Github, Mail } from 'lucide-react';
import { FIREKEEPER_ARCHITECTURE_NAME } from '../content/firekeeperArchitectureName';
import { useTheme } from '../context/ThemeContext';

interface AboutPunnPageProps {
  onBackToApp?: () => void;
  onNavigateHome?: () => void;
  onNavigatePca?: () => void;
  onNavigateChat?: () => void;
}

const sections = [
  ['about-product', 'ผลิตภัณฑ์'],
  ['resume', 'ผู้สร้าง'],
  ['contact-channels', 'ติดต่อ'],
] as const;

const contacts = [
  { label: 'ธุรกิจและความร่วมมือ', address: 'official@firekeeper.site' },
  { label: 'ช่วยเหลือการใช้งาน', address: 'support@firekeeper.site' },
  { label: 'ความปลอดภัยและความเป็นส่วนตัว', address: 'security@firekeeper.site' },
];

const creatorLinks = [
  { label: 'Medium', href: 'https://medium.com/@punn.firekeeper' },
  { label: 'Patreon', href: 'https://www.patreon.com/punnfirekeeper?utm_campaign=creatorshare_creator' },
  { label: 'Facebook', href: 'https://www.facebook.com/punn.firekeeper' },
];

export function AboutPunnPage({ onNavigatePca, onNavigateChat }: AboutPunnPageProps) {
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const surface = isLight ? 'bg-white border-slate-200' : 'bg-[#0E172A] border-slate-700';
  const muted = isLight ? 'text-slate-700' : 'text-slate-300';
  const accent = isLight ? 'text-amber-800' : 'text-amber-300';
  const jump = isLight
    ? 'border-slate-200 hover:bg-slate-100'
    : 'border-slate-700 hover:bg-slate-800';
  const sectionStyle = 'scroll-mt-24 rounded-2xl border p-5 sm:p-7 ' + surface;

  return (
    <div className={'min-h-screen font-sans ' + (isLight ? 'bg-slate-50 text-slate-950' : 'bg-[#040711] text-slate-100')}>
      <div id="firekeeper-about" className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:space-y-7 sm:px-6 sm:py-10">
        <nav aria-label="ไปยังหัวข้อในหน้านี้" className="grid grid-cols-3 gap-2 sm:max-w-md">
          {sections.map(([id, label]) => (
            <a key={id} href={'#' + id} className={'flex min-h-11 items-center justify-center rounded-lg border px-2 text-center text-sm font-semibold ' + surface + ' ' + jump}>
              {label}
            </a>
          ))}
        </nav>

        <section id="about-product" aria-labelledby="about-title" className={sectionStyle}>
          <p className={'mb-2 text-sm font-semibold ' + accent}>AI ช่วยวิเคราะห์ · คนตัดสินใจ</p>
          <h1 id="about-title" className="text-3xl font-extrabold tracking-tight sm:text-5xl">เกี่ยวกับ FIRE KEEPER</h1>
          <p className="mt-3 text-lg font-semibold sm:text-xl">ตัดสินใจเรื่องยาก ด้วยหลักฐานที่ตรวจย้อนกลับได้</p>
          <p className={'mt-2 max-w-2xl text-sm leading-relaxed sm:text-base ' + muted}>
            พื้นที่ทำงานสำหรับคนและทีมที่ใช้ AI ช่วยพิจารณาทางเลือก ความเสี่ยง และหลักฐาน
            โดยแยกสิ่งที่มีข้อมูลรองรับออกจากข้อสันนิษฐาน และให้คนเป็นผู้ตัดสินใจ
          </p>
          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2">
            <a href="/chat" onClick={onNavigateChat ? (event) => {
              if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
              event.preventDefault();
              onNavigateChat();
            } : undefined} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-amber-400 px-4 text-sm font-bold text-slate-950 hover:bg-amber-300">
              ทดลองวิเคราะห์ <ArrowRight aria-hidden="true" className="size-4" />
            </a>
            <a href="#contact-channels" className={'inline-flex min-h-11 items-center rounded-lg border px-4 text-sm font-semibold ' + jump}>ติดต่อเรื่องธุรกิจ</a>
          </div>
          <div className={'mt-5 flex flex-col items-start gap-x-5 border-t pt-3 sm:flex-row ' + (isLight ? 'border-slate-200' : 'border-slate-700')}>
            <a href="/punn-pca" onClick={onNavigatePca ? (event) => {
              if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
              event.preventDefault();
              onNavigatePca();
            } : undefined} className={'inline-flex min-h-11 items-center gap-2 text-sm font-semibold hover:underline ' + accent}>
              <BookOpen aria-hidden="true" className="size-4 shrink-0" /> {FIREKEEPER_ARCHITECTURE_NAME}
            </a>
            <a href="https://github.com/punn-pca/firekeeper-core" target="_blank" rel="noopener noreferrer" className={'inline-flex min-h-11 items-center gap-2 text-sm font-semibold hover:underline ' + accent}>
              <Github aria-hidden="true" className="size-4" /> ซอร์สโค้ดบน GitHub <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
            </a>
          </div>
        </section>

        <section id="resume" aria-labelledby="founder-title" className={sectionStyle}>
          <div className="flex flex-wrap items-center gap-3 sm:gap-5">
            <img src="/images/firekeeper-founder.webp" alt="เกรียงไกร คำแผ่น" width={840} height={840} className="size-20 shrink-0 rounded-xl object-cover sm:size-24" loading="lazy" />
            <div className="min-w-0">
              <h2 id="founder-title" className="text-xl font-bold sm:text-2xl">ผู้สร้าง FIRE KEEPER</h2>
              <p className={'mt-1 text-sm font-semibold ' + accent}>เกรียงไกร คำแผ่น · Kriangkrai Kamphaen</p>
            </div>
          </div>
          <p className={'mt-3 max-w-2xl text-sm leading-relaxed ' + muted}>
            ผู้พัฒนา FIRE KEEPER และผู้ออกแบบระบบ AI ที่ช่วยให้คนทบทวนหลักฐานและตัดสินใจได้ด้วยตัวเอง
          </p>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1" aria-label="ติดตามผลงานผู้สร้าง">
            {creatorLinks.map(({ label, href }) => (
              <li key={label}>
                <a href={href} target="_blank" rel="noopener noreferrer" className={'inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold hover:underline ' + accent}>
                  {label} <ExternalLink aria-hidden="true" className="size-3.5" />
                </a>
              </li>
            ))}
          </ul>
        </section>

        <section id="contact-channels" aria-labelledby="contact-title" className={sectionStyle}>
          <h2 id="contact-title" className="text-xl font-bold sm:text-2xl">ติดต่อ FIRE KEEPER</h2>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {contacts.map(({ label, address }) => (
              <li key={address} className="min-w-0">
                <a href={'mailto:' + address} className={'flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2.5 ' + jump}>
                  <Mail aria-hidden="true" className={'size-4 shrink-0 ' + accent} />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{label}</span>
                    <span className={'block text-sm [overflow-wrap:anywhere] ' + muted}>{address}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
