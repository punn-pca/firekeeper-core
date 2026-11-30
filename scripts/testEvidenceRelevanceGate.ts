import assert from 'node:assert/strict';
import { assessEvidenceRelevance, isAdmissibleEvidenceRelevance } from '../src/server/services/evidenceRelevance';

const relevant = assessEvidenceRelevance(
  'AI customer analytics platform: customer segmentation, retention, purchase behavior and churn prediction.',
  'Analyze AI customer analytics and customer retention.',
  'DOCUMENT_ANALYSIS',
);
assert.ok(isAdmissibleEvidenceRelevance(relevant.relevance), 'Relevant document should pass the relevance gate.');

const unrelated = assessEvidenceRelevance(
  'Warehouse Management System (WMS) contract covering pallet storage, forklift operations and delivery schedules.',
  'Analyze AI customer analytics and customer retention.',
  'DOCUMENT_ANALYSIS',
);
assert.equal(unrelated.relevance, 'IRRELEVANT', 'Non-empty but unrelated documents must not pass DOCUMENT_ANALYSIS.');

const metaSelfMatch = assessEvidenceRelevance(
  'This document describes warehouse inventory, pallet movement and stock reconciliation.',
  'Inspect the trace reasoning stage runtime logic and evidence governance.',
  'META_INQUIRY',
);
assert.equal(metaSelfMatch.relevance, 'IRRELEVANT', 'Query keywords alone must not make unrelated evidence relevant.');

const thaiRelevant = assessEvidenceRelevance(
  'เอกสารวิเคราะห์ลูกค้าและพฤติกรรมการซื้อ เพื่อแบ่งกลุ่มลูกค้าและประเมินการรักษาฐานลูกค้า',
  'วิเคราะห์ลูกค้าและพฤติกรรมการซื้อ',
  'DOCUMENT_ANALYSIS',
);
assert.ok(isAdmissibleEvidenceRelevance(thaiRelevant.relevance), 'Thai lexical overlap should be detected.');

const empty = assessEvidenceRelevance('', 'customer analytics', 'DOCUMENT_ANALYSIS');
assert.equal(empty.relevance, 'IRRELEVANT', 'Empty evidence must never be admitted.');

console.log('Evidence relevance gate tests passed.');
