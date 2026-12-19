import assert from 'node:assert/strict';
import fs from 'node:fs';

const server = fs.readFileSync('server.ts', 'utf8');
const workerStream = fs.readFileSync('worker/routes/pcaStream.ts', 'utf8');
const quotaService = fs.readFileSync('worker/services/pcaQuotaReservationService.ts', 'utf8');
const app = fs.readFileSync('src/App.tsx', 'utf8');
const privacyPage = fs.readFileSync('src/components/Legal.tsx', 'utf8');
const mobileComposer = fs.readFileSync('src/components/MobileComposer.tsx', 'utf8');
const guide = fs.readFileSync('src/components/GettingStartedGuide.tsx', 'utf8');


// Guest sessions must never be granted Live Web Search by a stale or
// over-broad account-plan response.
assert.ok(
  app.includes("const canUseWebSearch = Boolean(!currentUser?.isGuest && accountPlan?.features?.includes('web_search'));"),
  'Guest sessions must be excluded from the Live Web Search entitlement',
);

// Privacy & Data Handling is authored as Markdown and must use a Markdown
// renderer rather than displaying the source string verbatim.
assert.ok(
  privacyPage.includes("import ReactMarkdown from 'react-markdown';") &&
    privacyPage.includes("import remarkGfm from 'remark-gfm';") &&
    privacyPage.includes('<ReactMarkdown remarkPlugins={[remarkGfm]}>{PRIVACY_CONTENT}</ReactMarkdown>'),
  'Privacy & Data content must be rendered as Markdown',
);

assert.ok(guide.includes('{index + 1}. {step.title}'), 'All guide steps must show a visible ordinal, including Guest step 1');

// The mobile toolbar reserves a dedicated send-action column so the model
// selector can scroll without painting underneath the submit button.
assert.ok(
  mobileComposer.includes('grid grid-cols-[minmax(0,1fr)_auto]') &&
    mobileComposer.includes('fk-mobile-composer-tools flex w-full min-w-0'),
  'Mobile composer must separate the scrollable tools from the fixed send action',
);
// The former picker only changed a badge, not the analysis request.
assert.doesNotMatch(
  app,
  /Switch Mission|Select Executive Objective Preset|MISSION_PRESETS|isMissionSelectorOpen|currentMission/,
  'Chat must not expose a Mission picker that does not affect analysis',
);
const workspaceHeader = fs.readFileSync('src/components/MinimalHeader.tsx', 'utf8');
assert.match(app, /<MinimalHeader\b/, 'Chat must still render the common header');
assert.match(workspaceHeader, /<nav aria-label="เมนูหลัก FIRE KEEPER"/, 'The chat header must retain its accessible navigation');

// Guest guidance must not promise BYOK as an immediate quota workaround:
// BYOK is a Starter+ entitlement, while Guest remains on the Free plan.
assert.ok(
  quotaService.includes('อัปเกรดเป็น Starter เพื่อใช้ BYOK API Key'),
  'Guest quota message must explain that BYOK requires Starter',
);
assert.ok(
  !/โควต้าโหมด Guest[^\n]*หรือใส่ BYOK API Key/.test(quotaService),
  'Guest quota message must not suggest entering a BYOK key without the required plan',
);

// Firebase Anonymous Authentication still has currentUser; plan checkout must
// explicitly route Guest sessions to authentication instead of Stripe.
assert.ok(
  app.includes('if (!currentUser || isGuestUser) return setIsAuthModalOpen(true);'),
  'Guest checkout must open authentication even when Firebase currentUser exists',
);
const ownership = server.indexOf('verifyConversationOwnership(');
const accountPolicy = server.indexOf('readAccountPolicy(', ownership);
const attachmentParse = server.indexOf('parseAttachmentSingle(', accountPolicy);
const reserve = server.indexOf('await reserveAnalysisRequest(', attachmentParse);
const streamHeaders = server.indexOf("res.setHeader('Content-Type', 'text/event-stream')", reserve);
const memory = server.indexOf('hydrateUserMemories(', streamHeaders);
const publication = server.indexOf('resolvePublicationEvidence(', streamHeaders);
const retrieval = server.indexOf('retrieveExternalEvidenceAsync(', streamHeaders);
const provider = server.indexOf('callUnifiedLlmContent(', streamHeaders);

for (const [name, index] of Object.entries({ ownership, accountPolicy, attachmentParse, reserve, streamHeaders, memory, publication, retrieval, provider })) {
  assert.ok(index >= 0, `${name} boundary must exist`);
}
assert.ok(ownership < accountPolicy, 'ownership must precede account policy completion');
assert.ok(accountPolicy < attachmentParse, 'policy must precede attachment validation');
assert.ok(attachmentParse < reserve, 'attachment validation must precede quota reservation');
assert.ok(reserve < streamHeaders, 'quota/idempotency errors must remain normal HTTP responses');
assert.ok(reserve < memory && reserve < publication && reserve < retrieval && reserve < provider,
  'reservation must precede costly context/retrieval/provider work');

console.log('Analysis quota reservation boundary checks passed.');
