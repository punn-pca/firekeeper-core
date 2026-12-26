import "./testFirekeeperPodcast";
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseMarkdownSections, parsePublicArticleEnvelope } from '../src/components/FirekeeperPublicationPage';
import { getPlan } from '../src/config/plans';

const caseStudiesMarkdown = readFileSync(new URL('../public/firekeeper_publication/Firekeeper_Case_Studies.md', import.meta.url), 'utf8');
const sacredFlameMarkdown = readFileSync(new URL('../public/firekeeper_publication/Firekeeper_Sacred_Flame.md', import.meta.url), 'utf8');

const caseStudies = parseMarkdownSections(caseStudiesMarkdown);
assert.equal(caseStudies.length, 10, 'Case Studies should retain its 10 reader sections');

const sacredFlame = parseMarkdownSections(sacredFlameMarkdown);
const chapters = sacredFlame.filter((section) => section.category === 'Chapter');
assert.equal(chapters.length, 15, 'Sacred Flame should expose exactly 15 chapters');
assert.equal(sacredFlame.length, 16, 'Sacred Flame should have one preface plus 15 chapters');
assert.equal(chapters[8].title, 'บทที่ 9 — การอธิษฐานในฐานะ Consciousness');
assert.ok(chapters[1].content.length > 100, 'Chapter 2 teaser and body should be one section');
assert.ok(chapters[10].content.length > 100, 'Chapter 11 teaser and body should be one section');
assert.equal(chapters.some((section) => /^#{1,2}\s+บทที่\s+\d+/m.test(section.content)), false, 'Duplicate short chapter headings must be merged');
assert.equal(/^---\s*\n/.test(sacredFlameMarkdown), false, 'Sacred Flame should not begin with raw YAML frontmatter');
assert.equal(/^✦$/m.test(sacredFlameMarkdown), false, 'Unsupported separator glyphs should be replaced');

for (const plan of ['free', 'byok', 'professional', 'team', 'business', 'enterprise']) {
  assert.equal(getPlan(plan).features.includes('web_search'), true, `${plan} members must have web search`);
}
assert.equal(getPlan('free').dailyAnalysisLimit, 20);
assert.equal(getPlan('free').features.includes('byok'), false);
assert.equal(getPlan('byok').features.includes('web_search'), true, 'Starter plan must include Live Web Search entitlement');

console.log('Publication reader and web-search entitlement regression checks passed.');

const fixture = { slug: 'synthetic-article', title: 'บทความทดสอบ', markdown: '# ตัวอย่าง\n\nเนื้อหาจำลอง', publishedAt: '2026-12-26T00:00:00.000Z' };
assert.deepEqual(parsePublicArticleEnvelope({ success: true, article: fixture }, fixture.slug), { ...fixture, excerpt: '' });
assert.throws(() => parsePublicArticleEnvelope(fixture, fixture.slug), /Invalid article response/);
assert.throws(() => parsePublicArticleEnvelope({ success: true, article: { ...fixture, publishedAt: 'not-a-date' } }, fixture.slug), /Invalid article response/);
assert.throws(() => parsePublicArticleEnvelope({ success: true, article: fixture }, 'another-article'), /Invalid article response/);
assert.throws(() => parsePublicArticleEnvelope({ success: false, article: fixture }, fixture.slug), /Invalid article response/);
console.log('Public article detail unwraps the API envelope and rejects malformed/mismatched data.');
