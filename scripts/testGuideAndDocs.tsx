import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { load } from 'cheerio';
import { renderToStaticMarkup } from 'react-dom/server';
import { GettingStartedGuide } from '../src/components/GettingStartedGuide';
import { ThemeProvider } from '../src/context/ThemeContext';

const noop = () => {};
for (const [isAuthenticated, isGuest] of [[false, false], [true, true], [true, false]]) {
  const $ = load(renderToStaticMarkup(
    <ThemeProvider><GettingStartedGuide isAuthenticated={isAuthenticated} isGuest={isGuest}
      onOpenAuth={noop} onOpenSettings={noop} onStartAnalysis={noop} onOpenPlans={noop} /></ThemeProvider>,
  ));
  assert.equal($('article').length, 5);
  assert.equal($('article button[aria-pressed="false"]').length, 5);
  $('article').each((index, article) => {
    const heading = $(article).find('h2').text();
    assert.ok(heading.startsWith(`${index + 1}. `));
    assert.doesNotMatch(heading, /^\d+\.\s+\d+\./);
    assert.equal($(article).find('button[aria-pressed]').text().trim(), '', 'Checklist button must not repeat the visible ordinal');
  });
  assert.match($('article').eq(3).text(), /แท็บ Trace ใต้คำตอบ/);
  assert.doesNotMatch($('body').text(), /เก็บประวัติถาวร/);
}

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const docs = app.slice(app.indexOf("{activeTab === 'docs'"), app.indexOf('Philosophy & Human Agency'));
const publication = docs.match(/navigateToTab\('publication'\)[\s\S]*?<\/button>/)?.[0] ?? '';
assert.match(publication, /Firekeeper Theory และ Sacred Flame/);
assert.match(publication, /อ่านออนไลน์พร้อมสารบัญ[\s\S]*EPUB[\s\S]*HTML และ Markdown อยู่ในตัวอ่าน/);
assert.doesNotMatch(publication, /\bPDF\b|23 Chapters|Case Studies/);
for (const book of ['Firekeeper_Theory', 'Firekeeper_Sacred_Flame']) {
  for (const ext of ['epub', 'html', 'md']) {
    assert.ok(existsSync(new URL(`../public/firekeeper_publication/${book}.${ext}`, import.meta.url)));
  }
}
console.log('Guide renders step numbers only once; Docs names the two books and their actual reader formats.');
