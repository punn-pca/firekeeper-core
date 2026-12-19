import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isTrustedNavigation } from '../mobile/src/screens/trustedNavigation';

assert.equal(isTrustedNavigation('file:///android_asset/web/index.html'), true);
assert.equal(isTrustedNavigation('file:///android_asset/web/assets/index.js'), true);
assert.equal(isTrustedNavigation('file:///android_asset/web/../../etc/passwd'), false);
assert.equal(isTrustedNavigation('file:///android_asset/web/%2e%2e/%2e%2e/etc/passwd'), false);
assert.equal(isTrustedNavigation('https://firekeeper.site/home'), true);
assert.equal(isTrustedNavigation('https://accounts.google.com/o/oauth2/auth'), true);
assert.equal(isTrustedNavigation('https://firekeeper-pca.firebaseapp.com/__/auth/handler'), true);
assert.equal(isTrustedNavigation('https://firekeeper.site.evil.example/'), false);
assert.equal(isTrustedNavigation('https://attacker.firebaseapp.com/'), false);
assert.equal(isTrustedNavigation('javascript:alert(1)'), false);
console.log('Mobile navigation boundary passed.');

// Settings must be rooted outside the workspace and cover its sticky header.
const settings = readFileSync(new URL('../src/components/Chatตั้งค่าModal.tsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const topNav = readFileSync(new URL('../src/components/Navbar.tsx', import.meta.url), 'utf8');
assert.match(settings, /return createPortal\([\s\S]*document\.body,\s*\)/);
const overlayLayer = Number(settings.match(/fixed inset-0 z-\[(\d+)\]/)?.[1]);
const workspaceLayer = Number(app.match(/sticky top-0 z-\[(\d+)\] isolate/)?.[1]);
const navLayer = Number(topNav.match(/sticky top-0 z-\[(\d+)\]/)?.[1]);
assert.ok(overlayLayer > workspaceLayer && overlayLayer > navLayer, 'Model settings must cover the workspace and navbar');
console.log('Model settings overlay boundary passed.');

assert.doesNotMatch(settings, /12-Stage Verification|Document & File Reasoning|Monte Carlo Risk & Scenarios/);
assert.match(settings, /aria-label="วิเคราะห์เชิงลึก"[\s\S]*setDeepReasoning\(e.target.checked\)/);
assert.match(settings, /checked=\{canUseWebSearch && webSearch\}[\s\S]*disabled=\{!canUseWebSearch\}/);
assert.match(app, /<Chatตั้งค่าModal[\s\S]*canUseWebSearch=\{canUseWebSearch\}/);
console.log('Model settings only advertise interactive behavior supported by the app.');

assert.match(settings, />รูปแบบการตอบและวิเคราะห์<\/span>/);
assert.match(settings, /value="Monte Carlo Risk"[^>]*>ความเสี่ยงและสถานการณ์<\/option>/);
assert.match(settings, /value="Direct Expert"[^>]*>ตรงประเด็นเชิงเทคนิค<\/option>/);
