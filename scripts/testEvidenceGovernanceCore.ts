import assert from 'node:assert/strict';
import fs from 'node:fs';
import { assessClaimEvidence } from '../src/shared/governance/evidenceGovernanceCore';
import { buildDecisionAlternatives } from '../src/server/services/evidenceGovernanceLegacy';
import { detectConflicts } from '../src/server/services/pcaEpistemicAnalysis';

const evidence = [
  {
    id: 'ev-support',
    sourceUrl: 'https://source-a.example/report',
    source: 'source-a',
    content: 'ประเทศไทยมี GDP โต 5% ในปี 2026'
  }
];

const linkedOnly = assessClaimEvidence({
  claim: 'ประเทศไทยมี GDP โต 5% ในปี 2026',
  evidence
});

assert(!linkedOnly.links.some((link) => link.relation === 'SUPPORTS'), 'Lexical matching alone must not create SUPPORTS.');
assert.notEqual(linkedOnly.verificationStatus, 'VERIFIED', 'SUPPORTS alone must never become VERIFIED.');


const semanticallyVerified = assessClaimEvidence({
  claim: 'ประเทศไทยมี GDP โต 5% ในปี 2026',
  evidence,
  semanticLinks: [{ evidenceId: 'ev-support', relation: 'SUPPORTS' }],
  verificationMethod: 'EXPLICIT_VERIFIER'
});
assert.equal(semanticallyVerified.verificationStatus, 'VERIFIED', 'Explicit semantic SUPPORTS with verifier method may verify traceable evidence.');
assert.deepEqual(semanticallyVerified.evidenceIds, ['ev-support']);

const crossChecked = assessClaimEvidence({
  claim: 'ประเทศไทยมี GDP โต 5% ในปี 2026',
  evidence: [
    ...evidence,
    { id: 'ev-support-2', sourceUrl: 'https://source-b.example/report', source: 'source-b', content: 'ประเทศไทยมี GDP โต 5% ในปี 2026' }
  ],
  verificationMethod: 'INDEPENDENT_CORROBORATION'
});
assert.equal(crossChecked.verificationStatus, 'UNVERIFIED', 'Naming corroboration cannot verify evidence without semantic SUPPORTS relations.');
assert.deepEqual(crossChecked.evidenceIds, []);

const weakEvidenceOptions = buildDecisionAlternatives('test decision', null, 'UNKNOWN', 'UNKNOWN', [{ missing_information: 'independent verification' }]);
assert.equal(weakEvidenceOptions[1].status, 'CONDITIONAL_OPTION', 'Weak or missing evidence must not produce a recommended option.');
assert.equal(weakEvidenceOptions[1].evidence_strength, 'WEAK');
assert.deepEqual(weakEvidenceOptions[1].unknowns, ['independent verification']);

const pcaSource = fs.readFileSync(new URL('../src/server/services/pcaEngine.ts', import.meta.url), 'utf8');
const passportSource = fs.readFileSync(new URL('../src/shared/governance/aiPassportVerification.ts', import.meta.url), 'utf8');
const legacyGovernanceSource = fs.readFileSync(new URL('../src/server/services/evidenceGovernanceLegacy.ts', import.meta.url), 'utf8');
assert(pcaSource.includes('assessClaimEvidence('), 'Production retrieval must use the shared evidence governance primitive.');
assert(passportSource.includes('assessClaimEvidence('), 'AI Passport adapter must use the shared evidence governance primitive.');
assert(legacyGovernanceSource.includes("const signature_status = 'NOT_SIGNED';"), 'A dossier without signature verification must not claim VERIFIED.');



const positiveConflict = detectConflicts(
  { id: 'ev-high', source: 'source-a', content: 'The battery temperature is high during normal operation', type: 'Empirical' },
  { id: 'ev-low', source: 'source-b', content: 'The battery temperature is low during normal operation', type: 'Empirical' }
);
assert(positiveConflict, 'Opposing claims about the same shared context should be flagged for review.');
assert.equal(positiveConflict?.resolutionStatus, 'UNDER_REVIEW', 'A lexical conflict candidate must remain unresolved pending semantic review.');
assert.equal(positiveConflict?.severity, 'MEDIUM', 'Non-critical lexical candidates must not be escalated to critical severity.');

const unrelatedStatements = detectConflicts(
  { id: 'ev-unrelated-a', source: 'source-a', content: 'The battery temperature is high during normal operation', type: 'Empirical' },
  { id: 'ev-unrelated-b', source: 'source-b', content: 'The network latency is low during normal operation', type: 'Empirical' }
);
assert.equal(unrelatedStatements, null, 'Opposing terms about unrelated subjects must not be treated as a contradiction.');

const sameEvidence = detectConflicts(
  { id: 'ev-same', source: 'source-a', content: 'The battery temperature is high during normal operation', type: 'Empirical' },
  { id: 'ev-same', source: 'source-a', content: 'The battery temperature is low during normal operation', type: 'Empirical' }
);
assert.equal(sameEvidence, null, 'An evidence item must not conflict with itself.');

console.log('Shared evidence governance core checks passed.');
