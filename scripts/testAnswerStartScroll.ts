import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answerStartScrollTop } from '../src/hooks/useAnswerStartScroll';

// A mobile nested pane must subtract the pane's top, not scroll the document.
assert.equal(answerStartScrollTop(400, 690, 180), 902);
// Desktop keeps the answer below the sticky header.
assert.equal(answerStartScrollTop(200, 550, 72), 670);
assert.equal(answerStartScrollTop(0, 5, 100), 0);

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const mobile = readFileSync(new URL('../src/components/MobileChatLayout.tsx', import.meta.url), 'utf8');
const context = readFileSync(new URL('../src/context/ConversationContext.tsx', import.meta.url), 'utf8');
const hook = readFileSync(new URL('../src/hooks/useAnswerStartScroll.ts', import.meta.url), 'utf8');

assert.match(hook, /handledAnswerRef\.current === answerId\) return/);
assert.match(hook, /handledAnswerRef\.current = answerId/);
assert.doesNotMatch(hook, /streamingText|streamingResponseText|scrollHeight|scrollIntoView/);
assert.match(app, /submittedPair\.sessionId === activeการสนทนา\?\.id/);
assert.match(app, /submittedPair\.uid === auth\.currentUser\?\.uid/);
assert.match(app, /useAnswerStartScroll\(!isMobileView && activeTab === 'chat' \? activeAnswerId : null/);
assert.match(app, /handledAnswerRef=\{handledAnswerRef\}/);
assert.match(app, /!savedSubmittedAnswer/);
assert.match(context, /const pairId = submittedPairId \|\|/);
assert.match(mobile, /useAnswerStartScroll\(activeAnswerId, answerStartRef, handledAnswerRef, messagesScrollRef\)/);
for (const source of [app, mobile]) {
  assert.match(source, /key=\{activeAnswerId\} ref=\{answerStartRef\}/);
  assert.match(source, /ref=\{turn\.id === activeAnswerId \? answerStartRef : undefined\}/);
  assert.doesNotMatch(source, /messagesEndRef|shouldFollowOutputRef|isScrolledNearBottomRef/);
}
console.log('Answer-start scrolling contract passed: scoped single anchor, shared mobile/desktop ownership, no token-driven tail scrolling.');
