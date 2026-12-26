import "./testAnswerStartScroll";
import './testTraceJsonExport';
import "./testAndroidReportExport";
import "./testCompactRightDrawer";
import "./testInlineExecutionTrace";
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { isTrustedNavigation } from '../mobile/src/screens/trustedNavigation';

assert.equal(isTrustedNavigation('file:///android_asset/web/index.html'), false);
assert.equal(isTrustedNavigation('file:///android_asset/web/assets/index.js'), false);
assert.equal(isTrustedNavigation('file:///android_asset/web/../../etc/passwd'), false);
assert.equal(isTrustedNavigation('file:///android_asset/web/%2e%2e/%2e%2e/etc/passwd'), false);
assert.equal(isTrustedNavigation('https://firekeeper.site/home'), true);
assert.equal(isTrustedNavigation('https://accounts.google.com/o/oauth2/auth'), false);
assert.equal(isTrustedNavigation('https://firekeeper-pca.firebaseapp.com/__/auth/handler'), false);
assert.equal(isTrustedNavigation('https://firekeeper.site.evil.example/'), false);
assert.equal(isTrustedNavigation('https://attacker.firebaseapp.com/'), false);
assert.equal(isTrustedNavigation('javascript:alert(1)'), false);
assert.equal(isTrustedNavigation('https://firekeeper.site:444/'), false);
assert.equal(isTrustedNavigation('https://firekeeper.site@evil.example/'), false);
const mobileEntry = readFileSync(new URL('../mobile/App.tsx', import.meta.url), 'utf8');
const mobileWebView = readFileSync(new URL('../mobile/src/screens/WebFirekeeperScreen.tsx', import.meta.url), 'utf8');
assert.match(mobileEntry, /<WebFirekeeperScreen\s*\/>/);
assert.match(mobileWebView, /source=\{\{ uri: WEB_URL \}\}/);
assert.match(mobileWebView, /allowUniversalAccessFromFileURLs=\{false\}/);
assert.doesNotMatch(mobileWebView, /LOCAL_ASSET_URL|firebaseapp\.com|allowFileAccess=\{true\}/);
console.log('Mobile hosted-only navigation boundary passed.');

// Android must leave hosted layout and colors alone while reporting JavaScript errors.
assert.match(mobileWebView, /injectedJavaScriptBeforeContentLoaded=\{INJECTED_ERROR_BRIDGE\}/);
assert.match(mobileWebView, /__FIREKEEPER_ANDROID_EXPORT_V1__ = true/);
assert.doesNotMatch(mobileWebView, /fk-sticky-menu-bar|document\.createElement\(['"]style['"]\)/);
const errorBridge = mobileWebView.match(/const INJECTED_ERROR_BRIDGE = `([^`]+)`;/)?.[1];
assert.ok(errorBridge);
const errors: string[] = [];
const webviewWindow = {
  ReactNativeWebView: { postMessage: (message: string) => errors.push(message) },
  onerror: undefined as undefined | ((message: string, url: string, line: number) => boolean),
};
// No DOM is provided: the wrapper must not need to inject styles or query page elements.
assert.equal(runInNewContext(errorBridge, { window: webviewWindow }), true);
assert.equal(webviewWindow.onerror?.('test error', 'https://firekeeper.site/chat', 42), false);
assert.deepEqual(errors.map(message => JSON.parse(message)), [
  { type: 'JS_ERROR', message: 'test error', url: 'https://firekeeper.site/chat', line: 42 },
]);
console.log('Android error bridge reports errors without touching hosted page styles.');

// Settings must be rooted outside the workspace and cover its sticky header.
const settings = readFileSync(new URL('../src/components/ChatSettingsModal.tsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const topNav = readFileSync(new URL('../src/components/Navbar.tsx', import.meta.url), 'utf8');
assert.match(settings, /return createPortal\([\s\S]*document\.body,\s*\)/);
const overlayLayer = Number(settings.match(/fixed inset-0 z-\[(\d+)\]/)?.[1]);
assert.doesNotMatch(app, /FIRE KEEPER WORKSPACE/); // The duplicate sticky banner was removed.
const navLayer = Number(topNav.match(/sticky top-0 z-\[(\d+)\]/)?.[1]);
assert.ok(overlayLayer > navLayer, 'Model settings must cover the workspace and navbar');
console.log('Model settings overlay boundary passed.');

assert.doesNotMatch(settings, /12-Stage Verification|Document & File Reasoning|Monte Carlo Risk & Scenarios/);
assert.match(settings, /aria-label="วิเคราะห์เชิงลึก"[\s\S]*setDeepReasoning\(e.target.checked\)/);
assert.match(settings, /checked=\{canUseWebSearch && webSearch\}[\s\S]*disabled=\{!canUseWebSearch\}/);
assert.match(app, /<ChatSettingsModal[\s\S]*canUseWebSearch=\{canUseWebSearch\}/);
console.log('Model settings only advertise interactive behavior supported by the app.');

assert.match(settings, />รูปแบบการตอบและวิเคราะห์<\/span>/);
assert.match(settings, /value="Monte Carlo Risk"[^>]*>ความเสี่ยงและสถานการณ์<\/option>/);
assert.match(settings, /value="Direct Expert"[^>]*>ตรงประเด็นเชิงเทคนิค<\/option>/);

const header = readFileSync(new URL('../src/components/MinimalHeader.tsx', import.meta.url), 'utf8');
const drawer = readFileSync(new URL('../src/components/NavigationDrawer.tsx', import.meta.url), 'utf8');
assert.match(header, /aria-label="เมนูหลัก FIRE KEEPER"[^>]*grid-cols-4/);
assert.match(header, /<div className="flex min-w-0 flex-col items-start leading-none">\s*<span data-firekeeper-wordmark[^>]*>\s*FIRE KEEPER\s*<\/span>/,
  'the global mobile wordmark is unconditional, including Overview');
assert.doesNotMatch(header, /showMobileChatBrand|hidden min-\[420px\]:flex/);
assert.match(readFileSync('src/components/AIPassportCompanion.tsx','utf8'), /data-firekeeper-wordmark>FIRE KEEPER<\/span>/,
  'standalone AI Passport keeps the exact brand even without the shared header');
assert.match(readFileSync('src/components/FirekeeperPublicationPage.tsx','utf8'), /FIRE KEEPER PUBLICATION/);

assert.doesNotMatch(header, /เลื่อนเมนูไปทาง|overflow-x-auto/);
for (const label of ['ประวัติแชท', 'ตั้งค่าโมเดล', 'เมนูทั้งหมด']) {
  assert.ok(header.includes('aria-label="' + label + '"'));
}
assert.match(header, /aria-expanded=\{navigationOpen\}/);
assert.match(drawer, /dialog.showModal\(\)/);
assert.match(drawer, /onCancel=\{event => \{ event.preventDefault\(\); onClose\(\); \}\}/);
assert.ok(drawer.indexOf('aria-label="ทางลัด"') < drawer.indexOf('<details key={id}'));
for (const route of ['home', 'chat', 'resources', 'memory', 'publication', 'punn-pca', 'whitepaper', 'about', 'docs', 'plans', 'privacy-terms', 'admin']) {
  assert.ok(drawer.includes("id: '" + route + "'"), 'Missing drawer destination: ' + route);
}
console.log('Chat navigation: four visible shortcuts with secondary destinations preserved in an accessible drawer.');

const chrome = readFileSync(new URL('../src/components/CleanChatChrome.tsx', import.meta.url), 'utf8');
const mobileChat = readFileSync(new URL('../src/components/MobileChatLayout.tsx', import.meta.url), 'utf8');
const bubble = readFileSync(new URL('../src/components/MessageBubble.tsx', import.meta.url), 'utf8');
assert.match(app, /<CleanChatSessionBar/);
assert.match(mobileChat, /<CleanChatSessionBar/);
assert.match(chrome, /onClick=\{\(\) => onExample\(prompt\)\}/);
assert.doesNotMatch(chrome, /onSend|fetch\(/);
assert.match(app, /exampleRevision=\{exampleRevision\}/);
assert.match(mobileChat, /exampleRevision=\{exampleRevision\}/);
assert.match(bubble, /<HumanDecisionGate/);
assert.match(bubble, /ที่มาและสถานะหลักฐาน/);
const tracePane = bubble.match(/id=\{paneId \+ '-trace'\}[\s\S]*?<\/div>\}/)?.[0] ?? '';
assert.match(tracePane, /answerPane === 'trace' && executionTrace && \([\s\S]*?<TraceJsonExportButton[\s\S]*?<InlineExecutionTrace trace=\{executionTrace\}/);
assert.match(tracePane, /ไม่มีข้อมูลช่วงเวลาที่บันทึกจากการรันจริง: N\/A/);
assert.match(tracePane, /ผังนี้สร้างจากคำตอบ ไม่ใช่บันทึกการรันจริง/);
assert.doesNotMatch(bubble, /<ExecutionTraceModal|เปิด Trace ฉบับเต็ม/);
const audit = readFileSync(new URL('../src/components/AuditChainViewer.tsx', import.meta.url), 'utf8');
assert.match(audit, /<ExecutionTraceModal/);
console.log('Clean chat preserves the input, evidence, Trace and Human Decision Gate.');

assert.match(header, /role="group" aria-label="การสนทนา"/);
assert.match(header, /role="group" aria-label="เครื่องมือและเมนู"/);
assert.match(header, /aria-current=\{activeTab === 'chat' \? 'page'/);

assert.match(drawer, /open:flex justify-end/);
assert.match(drawer, /fk-navigation-drawer-right/);

const whitepaperPage = readFileSync(new URL('../src/components/WhitepaperPage.tsx', import.meta.url), 'utf8');
const whitepaperContent = readFileSync(new URL('../src/data/whitepaperData.ts', import.meta.url), 'utf8');
assert.match(whitepaperPage, /href="\/developers"/);
assert.equal(whitepaperContent.match(/\[Developer Docs\]\(\/developers\)/g)?.length, 2);
assert.match(app, /pathname === '\/developers' \|\| pathname === '\/developer'/);
assert.match(app, /developers: '\/developers'/);
assert.match(header, /const showPublicHomeLabel = \['home', 'plans', 'docs', 'about'\]/);
assert.match(header, /<a\s+href="\/home"[\s\S]*?onNavigateTab\('home'\)[\s\S]*?ภาพรวม FIRE KEEPER[\s\S]*?data-firekeeper-wordmark[\s\S]*?<\/a>/);
assert.doesNotMatch(header, /onNavigateLanding|onNavigateTab\('landing'\)/);
assert.match(app, /home: '\/home'/);
const plans = readFileSync(new URL('../src/components/PlansPage.tsx', import.meta.url), 'utf8');
assert.match(plans, /<nav aria-label="ทางลัดหน้าแพ็กเกจ"[^>]*md:hidden/);
for (const anchor of ['plans-membership','plans-team-trial','plans-pilot']) {
  assert.ok(plans.includes("'#" + anchor + "'"));
  assert.ok(plans.includes('id="' + anchor + '" tabIndex={-1}'));
}
console.log('Overview brand link, Developer Docs route, mobile plan jumps are present.');

// The website article-publish button is admin-only and must be reachable in
// both mobile and desktop chat; this is not the disabled X posting API.
assert.match(app, /<MobileChatLayout[\s\S]*?isAdmin=\{Boolean\(currentUser && !isGuestUser && isAdmin\)\}/);
assert.match(mobileChat, /<MessageBubble[\s\S]*?isAdmin=\{isAdmin\}/);
assert.match(bubble, /!isUser && isAdmin && \([\s\S]*?aria-label="เผยแพร่คำตอบเป็นบทความ"/);
assert.match(bubble, /<span>\{isPublishingAnswer \? 'กำลังเผยแพร่…' : 'โพสต์'\}<\/span>/);
assert.match(bubble, /fetchWithAuthorization\('\/api\/admin\/articles\/publish'/);
console.log('Website article publish: admin state forwarded to mobile answer, visible label, separate from X.');
