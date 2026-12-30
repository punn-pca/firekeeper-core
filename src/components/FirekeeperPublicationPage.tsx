import { FirekeeperPodcast } from './FirekeeperPodcast';
import React, { useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { rehypeTaxonomyBadges } from '../utils/rehypeTaxonomyBadges';
import { 
  BookOpen, 
  Download, 
  FileText, 
  ExternalLink, 
  Flame, 
  Search, 
  Sparkles, 
  ShieldCheck, 
  Layers, 
  ChevronRight, 
  Check, 
  Copy, 
  Globe, 
  ArrowLeft,
  BookMarked,
  Cpu
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface FirekeeperPublicationPageProps {
  onBackToApp?: () => void;
  onNavigateHome?: () => void;
  onNavigatePca?: () => void;
  onNavigateAbout?: () => void;
  onNavigateChat?: () => void;
}

type PublicationBook = {
  id: string;
  title: string;
  subtitle: string;
  markdown: string;
  html: string;
  epub: string;
  cover: string;
};

// Publication contains long-form authored works only. Product onboarding,
// technical specification and governance documentation have canonical owners
// elsewhere (/guide, /punn-pca, /whitepaper, /developers).
const BOOKS: PublicationBook[] = [
  { id: 'theory', title: 'Firekeeper Theory', subtitle: 'ทฤษฎีผู้เฝ้าไฟ', markdown: '/firekeeper_publication/Firekeeper_Theory.md', html: '/firekeeper_publication/Firekeeper_Theory.html', epub: '/firekeeper_publication/Firekeeper_Theory.epub', cover: '/images/firekeeper_cinematic_bg_1789391548119.jpg' },
  { id: 'sacred-flame', title: 'Sacred Flame', subtitle: 'Firekeeper × Christian Theology', markdown: '/firekeeper_publication/Firekeeper_Sacred_Flame.md', html: '/firekeeper_publication/Firekeeper_Sacred_Flame.html', epub: '/firekeeper_publication/Firekeeper_Sacred_Flame.epub', cover: '/images/firekeeper_vibrant_bg_1789396881607.jpg' },
];

type ReaderSection = { id: string; title: string; category: string; content: string };
type PublicArticleSummary = { slug: string; title: string; publishedAt: string; excerpt: string };
type PublicArticle = PublicArticleSummary & { markdown: string };

// The public detail API returns an envelope, not a bare article.
export function parsePublicArticleEnvelope(payload: unknown, expectedSlug: string): PublicArticle {
  if (!payload || typeof payload !== 'object') throw new Error('Invalid article response');
  const envelope = payload as { success?: unknown; article?: unknown };
  const article = envelope.article as Partial<PublicArticle> | undefined;
  if (envelope.success !== true || !article || typeof article !== 'object'
    || article.slug !== expectedSlug || typeof article.title !== 'string' || !article.title.trim()
    || typeof article.markdown !== 'string' || typeof article.publishedAt !== 'string'
    || !Number.isFinite(Date.parse(article.publishedAt))) {
    throw new Error('Invalid article response');
  }
  return { slug: article.slug, title: article.title, markdown: article.markdown,
    publishedAt: article.publishedAt, excerpt: typeof article.excerpt === 'string' ? article.excerpt : '' };
}

const publicationMarkdownComponents = {
  p: ({ children }: { children?: React.ReactNode }) => {
    const plainText = React.Children.toArray(children)
      .map((child) => {
        if (typeof child === 'string' || typeof child === 'number') return String(child);
        // Preserve the existing short-subheading heuristic when a direct text
        // leaf becomes a presentational taxonomy badge.
        if (React.isValidElement<{ className?: string; children?: unknown }>(child)
          && child.props.className?.split(' ').includes('fk-taxonomy-markdown-badge')
          && typeof child.props.children === 'string') return child.props.children;
        return '';
      })
      .join('')
      .trim();
    const isSubheading = plainText.length > 0
      && plainText.length <= 80
      && !/[.!?。]$/.test(plainText)
      && !/^(✦|—|บทถัดไป|\d)/.test(plainText);
    return isSubheading ? <h3>{children}</h3> : <p>{children}</p>;
  },
};

const STATIC_PUBLIC_ARTICLES: Array<PublicArticleSummary & { markdownPath: string }> = [];

export function parseMarkdownSections(markdown: string): ReaderSection[] {
  const normalized = markdown
    .replace(/\r/g, '')
    .replace(/^\s*<!doctype html>[\s\S]*$/i, '')
    .replace(/^---\s*\n[\s\S]*?\n---\s*(?:\n|$)/, '')
    .trim();

  // Preserve the existing generic H1/H2 reader behavior for Firekeeper Theory
  // and Case Studies. Only Sacred Flame needs chapter-aware de-duplication.
  if (!/Firekeeper and the Sacred Flame|ผู้เฝ้าไฟและเปลวไฟศักดิ์สิทธิ์/i.test(normalized)) {
    const legacySections: ReaderSection[] = [];
    let legacyTitle = 'Preface / คำนำ';
    let legacyCategory = 'Introduction';
    let legacyBody: string[] = [];
    const pushLegacy = () => {
      const content = legacyBody.join('\n').trim();
      if (content || legacySections.length === 0) {
        legacySections.push({ id: `section-${legacySections.length + 1}`, title: legacyTitle, category: legacyCategory, content });
      }
      legacyBody = [];
    };
    for (const line of normalized.split('\n')) {
      const heading = line.match(/^#{1,2}\s+(.+)$/)?.[1]?.trim();
      if (!heading) { legacyBody.push(line); continue; }
      const isBookTitle = legacySections.length === 0 && legacyBody.length === 0
        && !/^(คำนำ|Preface|บทที่|PART\b|Epilogue|บทส่งท้าย|\d+[.)\s])/i.test(heading);
      if (isBookTitle) { legacyBody.push(line); continue; }
      pushLegacy();
      legacyTitle = heading;
      legacyCategory = /^บทที่\s*\d+/i.test(heading) ? 'Chapter'
        : /^\d+[.)\s]/.test(heading) ? 'Section'
        : /คำนำ|Preface/i.test(heading) ? 'Introduction'
        : /Epilogue|บทส่งท้าย/i.test(heading) ? 'Conclusion' : 'Part';
    }
    pushLegacy();
    return legacySections;
  }

  const sections: ReaderSection[] = [];
  let title = 'Preface / คำนำ';
  let category = 'Introduction';
  let chapterNumber: string | null = null;
  let body: string[] = [];

  const push = () => {
    const content = body.join('\n').trim();
    if (content || sections.length === 0) {
      sections.push({ id: `section-${sections.length + 1}`, title, category, content });
    }
    body = [];
  };

  for (const line of normalized.split('\n')) {
    const match = line.match(/^#{1,2}\s+(.+)$/);
    if (!match) {
      body.push(line);
      continue;
    }

    const heading = match[1].trim();
    const chapterMatch = heading.match(/^บทที่\s*(\d+)(?:\s*[—–-]\s*(.*))?$/i);
    if (chapterMatch) {
      const nextNumber = chapterMatch[1];
      // The source contains a descriptive chapter heading followed by a short
      // duplicate heading at the real chapter body. Keep both in one TOC item.
      if (chapterNumber === nextNumber) continue;

      push();
      chapterNumber = nextNumber;
      title = heading === 'บทที่ 9 — การอธิษฐานในฐานะ Co'
        ? 'บทที่ 9 — การอธิษฐานในฐานะ Consciousness'
        : heading;
      category = 'Chapter';
      continue;
    }

    if (/^(คำนำ|Preface|Epilogue|บทส่งท้าย)/i.test(heading)) {
      push();
      title = heading;
      category = /Epilogue|บทส่งท้าย/i.test(heading) ? 'Conclusion' : 'Introduction';
      chapterNumber = null;
      continue;
    }

    // PART headings and other structural headings remain in the chapter body;
    // they are not independent chapter entries in the table of contents.
    body.push(line.replace(/^#/, '##'));
  }

  push();
  return sections.filter((section) => Boolean(section.content.trim()));
}

export const FirekeeperPublicationPage: React.FC<FirekeeperPublicationPageProps> = ({ onBackToApp, onNavigateHome }) => {
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [sections, setSections] = useState<ReaderSection[]>([]);
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [publicArticles, setPublicArticles] = useState<PublicArticleSummary[]>(STATIC_PUBLIC_ARTICLES);
  const [selectedArticleSlug, setSelectedArticleSlug] = useState<string | null>(() => {
    try { return new URLSearchParams(window.location.search).get('article'); } catch { return null; }
  });
  const [selectedArticle, setSelectedArticle] = useState<PublicArticle | null>(null);
  const [articleLoading, setArticleLoading] = useState(false);
  const [articleError, setArticleError] = useState(false);
  const [articleListError, setArticleListError] = useState(false);
  const [articleListLoading, setArticleListLoading] = useState(true);
  const selectedBook = BOOKS.find(book => book.id === selectedBookId) || null;
  const currentSection = sections.find(section => section.id === selectedSectionId) || sections[0];

  useEffect(() => {
    if (!selectedBook) return;
    let mounted = true;
    setLoading(true);
    fetch(selectedBook.markdown)
      .then(res => { if (!res.ok) throw new Error('Failed to load publication'); return res.text(); })
      .then(text => {
        if (!mounted) return;
        const parsed = parseMarkdownSections(text);
        setSections(parsed);
        setSelectedSectionId(parsed[0]?.id || '');
        setLoading(false);
      })
      .catch(() => { if (mounted) { setSections([]); setLoading(false); } });
    return () => { mounted = false; };
  }, [selectedBookId]);

  useEffect(() => {
    let mounted = true;
    fetch('/api/public/articles', { cache: 'no-store' })
      .then(res => { if (!res.ok) throw new Error('Article list unavailable'); return res.json(); })
      .then(data => {
        if (!mounted) return;
        if (data?.success !== true || !Array.isArray(data.articles)) throw new Error('Invalid article list');
        const remote = data.articles;
        const staticSlugs = new Set(STATIC_PUBLIC_ARTICLES.map(article => article.slug));
        setPublicArticles([...STATIC_PUBLIC_ARTICLES, ...remote.filter((article: PublicArticleSummary) => !staticSlugs.has(article.slug))]);
      })
      .catch(() => { if (mounted) setArticleListError(true); })
      .finally(() => { if (mounted) setArticleListLoading(false); });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!selectedArticleSlug) { setSelectedArticle(null); return; }
    let mounted = true;
    setArticleLoading(true);
    setArticleError(false);
    setSelectedArticle(null);
    const staticArticle = STATIC_PUBLIC_ARTICLES.find(article => article.slug === selectedArticleSlug);
    const request = staticArticle
      ? fetch(staticArticle.markdownPath)
          .then(res => { if (!res.ok) throw new Error('Article not found'); return res.text(); })
          .then(markdown => ({ slug: staticArticle.slug, title: staticArticle.title, publishedAt: staticArticle.publishedAt, excerpt: staticArticle.excerpt, markdown }))
      : fetch(`/api/public/articles/${encodeURIComponent(selectedArticleSlug)}`, { cache: 'no-store' })
          .then(async res => {
            if (res.status === 404) return null;
            if (!res.ok) throw new Error('Article unavailable');
            return parsePublicArticleEnvelope(await res.json(), selectedArticleSlug);
          });
    request
      .then(data => { if (mounted) setSelectedArticle(data); })
      .catch(() => { if (mounted) setArticleError(true); })
      .finally(() => { if (mounted) setArticleLoading(false); });
    return () => { mounted = false; };
  }, [selectedArticleSlug]);

  const openPublicArticle = (slug: string) => {
    setSelectedBookId(null); setSelectedArticleSlug(slug);
    try { window.history.pushState({}, '', `/publication?article=${encodeURIComponent(slug)}`); } catch {}
  };
  const closePublicArticle = () => {
    setSelectedArticleSlug(null); setSelectedArticle(null);
    try { window.history.pushState({}, '', '/publication'); } catch {}
  };

  const filtered = sections.filter(section => (section.title + ' ' + section.category).toLowerCase().includes(searchQuery.toLowerCase()));

  if (selectedArticleSlug) {
    return <div className={`min-h-screen font-sans ${isLight ? 'bg-slate-50 text-slate-900' : 'bg-slate-950 text-slate-100'}`}>
      <header className={`sticky top-0 z-30 border-b backdrop-blur-md ${isLight ? 'border-slate-200 bg-white/90' : 'border-slate-800 bg-slate-950/90'}`}><div className="max-w-4xl mx-auto px-4 h-16 flex items-center gap-3"><button onClick={closePublicArticle} className="min-h-11 flex items-center gap-2 text-sm"><ArrowLeft className="w-4 h-4"/>บทความทั้งหมด</button><span className="ml-auto text-xs font-mono text-amber-500">FIRE KEEPER PUBLICATION</span></div></header>
      <main className="max-w-4xl mx-auto px-4 py-10"><article className={`rounded-2xl border p-6 sm:p-10 ${isLight ? 'border-slate-200 bg-white shadow-sm' : 'border-slate-800 bg-slate-900'}`}>
        {articleLoading ? <div className="py-24 text-center text-slate-400">กำลังโหลดบทความ…</div> : articleError ? <div role="alert" className="py-24 text-center">โหลดบทความไม่สำเร็จ กรุณาลองใหม่</div> : selectedArticle ? <><div className={`border-b pb-6 mb-7 ${isLight ? 'border-slate-200' : 'border-slate-800'}`}><div className="text-xs font-mono text-amber-500 mb-2">FIRE KEEPER · PUBLIC ARTICLE</div><h1 className="text-3xl sm:text-4xl font-black leading-tight">{selectedArticle.title}</h1><p className="mt-3 text-sm text-slate-500">เผยแพร่ {new Date(selectedArticle.publishedAt).toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' })}</p></div><article className={`publication-reader-prose markdown-body leading-8 text-base ${isLight ? 'text-slate-800' : 'text-slate-200'}`}><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeTaxonomyBadges]} components={publicationMarkdownComponents}>{selectedArticle.markdown}</ReactMarkdown></article><p className={`mt-10 rounded-xl border p-4 text-xs leading-6 ${isLight ? 'border-amber-200 bg-amber-50 text-slate-700' : 'border-amber-900 bg-amber-950/20 text-slate-300'}`}>บทความนี้สร้างเป็นร่างด้วย FIREKEEPER และผ่านการตรวจทานก่อนเผยแพร่ เนื้อหาที่เป็นการตีความหรือคำแนะนำไม่ควรถูกอ่านเป็นข้อเท็จจริงโดยอัตโนมัติ</p></> : <div className="py-24 text-center">ไม่พบบทความนี้</div>}
      </article></main></div>;
  }

  if (!selectedBook) {
    return (
      <div className={`min-h-screen font-sans ${isLight ? 'bg-slate-50 text-slate-900' : 'bg-slate-950 text-slate-100'}`}>
        <header className={`sticky top-0 z-30 border-b backdrop-blur-md ${isLight ? 'border-slate-200 bg-white/90' : 'border-slate-800 bg-slate-950/90'}`}>
          <div className="max-w-7xl mx-auto px-4 h-16 flex items-center gap-3">
            <button onClick={onBackToApp || onNavigateHome} className={`min-h-11 min-w-11 p-2.5 rounded-xl border ${isLight ? 'border-slate-300 hover:bg-slate-100' : 'border-slate-700 hover:bg-slate-800'}`}><ArrowLeft className="w-4 h-4"/></button>
            <Flame className="w-5 h-5 text-amber-500"/><strong>Firekeeper Publication Series</strong>
          </div>
        </header>
        <main className="max-w-7xl mx-auto px-4 py-10">
          <div className="mb-8"><div className="text-amber-500 text-xs font-mono tracking-[.2em] uppercase">Publication Library</div><h1 className="text-3xl sm:text-4xl font-black mt-2">หนังสือ FIRE KEEPER</h1><p className={`mt-2 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>งานเขียนสองเล่มของ FIRE KEEPER คู่มือใช้งานและเอกสารเทคนิคอ่านได้ในหน้าเอกสาร</p></div>
                    {articleListLoading && <p role="status" className="mb-4 text-sm text-slate-500">กำลังโหลดบทความสาธารณะ…</p>}
                    {articleListError && <p role="alert" className="mb-4 text-sm text-amber-500">โหลดรายการบทความไม่สำเร็จ กรุณาลองใหม่</p>}
                    {publicArticles.length > 0 && <section className="mb-10"><div className="mb-4 flex items-center gap-2"><Globe className="w-4 h-4 text-amber-500"/><h2 className="text-lg font-bold">บทความสาธารณะ</h2><span className="text-xs text-slate-500">{publicArticles.length} บทความ</span></div><div className="grid grid-cols-1 md:grid-cols-2 gap-4">{publicArticles.map(article => <button key={article.slug} onClick={() => openPublicArticle(article.slug)} className={`rounded-2xl border p-5 text-left transition-colors ${isLight ? 'border-slate-200 bg-white hover:border-amber-400' : 'border-slate-800 bg-slate-900 hover:border-amber-500/60'}`}><div className="text-[10px] font-mono uppercase tracking-widest text-amber-500">Public article</div><h3 className="mt-2 text-lg font-bold">{article.title}</h3><p className={`mt-2 line-clamp-3 text-sm leading-6 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>{article.excerpt}</p><div className="mt-4 flex items-center justify-between text-xs text-slate-500"><span>{new Date(article.publishedAt).toLocaleDateString('th-TH')}</span><span className="inline-flex items-center gap-1 text-amber-500">อ่านบทความ <ChevronRight className="w-3.5 h-3.5"/></span></div></button>)}</div></section>}
          <div className="grid max-w-5xl grid-cols-1 gap-5 sm:grid-cols-2">
            {BOOKS.map((book, index) => (
              <div key={book.id} className={`rounded-2xl border overflow-hidden ${isLight ? 'border-slate-200 bg-white shadow-sm' : 'border-slate-800 bg-slate-900'}`}>
                <button onClick={() => setSelectedBookId(book.id)} className="w-full text-left">
                  <div className={`relative aspect-[3/2] overflow-hidden ${isLight ? 'bg-amber-50' : 'bg-slate-950'}`}>
                    <img src={book.cover} alt={`ปก ${book.title}`} loading="lazy" decoding="async" fetchPriority="low" width={600} height={400} className="absolute inset-0 h-full w-full object-cover" />
                  </div>
                  <div className="p-5">
                    <div className="text-[10px] font-mono tracking-widest text-amber-600 dark:text-amber-400">FIREKEEPER · {String(index + 1).padStart(2,'0')}</div>
                    <div className="mt-2 text-xl font-black">{book.title}</div>
                    <div className={`mt-1 text-sm ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>{book.subtitle}</div>
                  </div>
                </button>
                <div className="p-4 flex gap-2">
                  <button onClick={() => setSelectedBookId(book.id)} className="flex-1 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm py-2.5 flex items-center justify-center gap-2"><BookOpen className="w-4 h-4"/>อ่านออนไลน์</button>
                  <a href={book.epub} download className={`rounded-xl border px-4 py-2.5 text-sm font-bold flex items-center gap-2 ${isLight ? 'border-slate-300 hover:bg-slate-50' : 'border-slate-700 hover:bg-slate-800'}`}><Download className="w-4 h-4"/>EPUB</a>
                </div>
              </div>
            ))}
          </div>
          <FirekeeperPodcast isLight={isLight} />
        </main>
      </div>
    );
  }

  return (
    <div className={`min-h-screen font-sans ${isLight ? 'bg-slate-50 text-slate-900' : 'bg-slate-950 text-slate-100'}`}>
      <header className={`sticky top-0 z-30 border-b backdrop-blur-md ${isLight ? 'border-slate-200 bg-white/90' : 'border-slate-800 bg-slate-950/90'}`}>
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <button onClick={() => { setSelectedBookId(null); setSearchQuery(''); }} className="min-h-11 flex items-center gap-2 text-sm"><ArrowLeft className="w-4 h-4"/>หนังสือทั้งหมด</button>
          <div className="font-bold truncate">{selectedBook.title}</div>
          <a href={selectedBook.epub} download title="EPUB is a dated snapshot; use the in-app reader or HTML/Markdown for the current edition." className="min-h-11 rounded-xl border border-amber-500/40 text-amber-500 px-3 py-2.5 text-sm font-bold flex items-center gap-2"><Download className="w-4 h-4"/>EPUB snapshot</a>
        </div>
      </header>
      <main className="max-w-7xl mx-auto px-4 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <aside className="lg:col-span-4">
            <div className={`rounded-2xl border p-4 lg:sticky lg:top-24 ${isLight ? 'border-slate-200 bg-white shadow-sm' : 'border-slate-800 bg-slate-900'}`}>
              <div className="flex justify-between items-center mb-4"><h2 className="font-bold flex gap-2 items-center"><BookOpen className="w-4 h-4 text-amber-500"/>สารบัญหนังสือ</h2><span className="text-xs text-amber-500">{sections.length} ตอน</span></div>
              <div className="relative mb-3"><Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-500"/><input value={searchQuery} onChange={e=>setSearchQuery(e.target.value)} placeholder="ค้นหาบท..." className={`w-full rounded-xl border pl-9 pr-3 py-2 text-sm outline-none ${isLight ? 'bg-white border-slate-300 placeholder:text-slate-400 focus:border-amber-500' : 'bg-slate-950 border-slate-800 placeholder:text-slate-500 focus:border-amber-500'}`}/></div>
              <div className="space-y-1 max-h-[68vh] overflow-y-auto">
                {filtered.map(section => <button key={section.id} onClick={()=>setSelectedSectionId(section.id)} className={`w-full text-left rounded-xl px-3 py-3 text-sm flex justify-between gap-3 ${section.id===currentSection?.id?'bg-amber-500/15 border border-amber-500/40 text-amber-400':isLight ? 'border border-transparent hover:bg-slate-100 text-slate-700' : 'border border-transparent hover:bg-slate-800'}`}><span>{section.title}</span><span className="text-[10px] opacity-50 shrink-0">{section.category}</span></button>)}
              </div>
            </div>
          </aside>
          <section className="lg:col-span-8">
            <div className={`rounded-2xl border p-6 sm:p-10 ${isLight ? 'border-slate-200 bg-white shadow-sm' : 'border-slate-800 bg-slate-900'}`}>
              {loading ? <div className="py-24 text-center text-slate-400">กำลังโหลดหนังสือ...</div> : currentSection ? <>
                <div className={`border-b pb-6 mb-7 flex justify-between gap-4 ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
                  <div><div className="text-xs text-amber-500 font-mono mb-2">{currentSection.category} · {selectedBook.title}</div><h1 className="text-2xl font-black">{currentSection.title}</h1></div>
                  <div className="flex flex-wrap justify-end gap-2">
                    <a href={selectedBook.html} target="_blank" rel="noreferrer" className={`min-h-11 h-fit rounded-xl border px-3 py-2.5 text-sm flex gap-2 items-center ${isLight ? 'border-slate-300 hover:bg-slate-50' : 'border-slate-700 hover:bg-slate-800'}`}><ExternalLink className="w-4 h-4"/>HTML</a>
                    <a href={selectedBook.markdown} target="_blank" rel="noreferrer" className={`min-h-11 h-fit rounded-xl border px-3 py-2.5 text-sm flex gap-2 items-center ${isLight ? 'border-slate-300 hover:bg-slate-50' : 'border-slate-700 hover:bg-slate-800'}`}><ExternalLink className="w-4 h-4"/>Raw MD</a>
                  </div>
                </div>
                <article className={`publication-reader-prose markdown-body leading-8 text-sm sm:text-base ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                  <ReactMarkdown remarkPlugins={[remarkGfm]} components={publicationMarkdownComponents}>{currentSection.content}</ReactMarkdown>
                </article>
              </> : <div className="py-24 text-center">ไม่พบเนื้อหาหนังสือ</div>}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};
