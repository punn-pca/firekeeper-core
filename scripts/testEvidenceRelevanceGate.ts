import assert from 'node:assert/strict';
import { assessEvidenceRelevance, isAdmissibleEvidenceRelevance, isExplicitDocumentLibraryRequest } from '../src/server/services/evidenceRelevance';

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

const userSelectedAttachment = assessEvidenceRelevance(
  'Warehouse Management System contract covering pallet storage, forklift operations and delivery schedules.',
  'สรุปไฟล์นี้ให้หน่อย',
  'DOCUMENT_ANALYSIS',
  'USER_ATTACHMENT',
);
assert.equal(userSelectedAttachment.relevance, 'USER_SELECTED_SCOPE', 'A generic request to summarize an explicitly attached file should preserve user-selected scope without claiming semantic relevance.');

const unrelatedAttachment = assessEvidenceRelevance(
  'Warehouse Management System contract covering pallet storage, forklift operations and delivery schedules.',
  'วิเคราะห์ AI customer analytics',
  'DOCUMENT_ANALYSIS',
  'USER_ATTACHMENT',
);
assert.equal(unrelatedAttachment.relevance, 'IRRELEVANT', 'A topic-specific request must not admit an unrelated attachment solely because it was uploaded.');

const empty = assessEvidenceRelevance('', 'customer analytics', 'DOCUMENT_ANALYSIS');
assert.equal(empty.relevance, 'IRRELEVANT', 'Empty evidence must never be admitted.');

assert.equal(isExplicitDocumentLibraryRequest('ช่วยค้นหาเอกสารของฉันเกี่ยวกับนโยบาย'), true, 'Explicit Thai document-library requests should enable persistent retrieval.');
assert.equal(isExplicitDocumentLibraryRequest('Search my documents for the procurement policy.'), true, 'Explicit English document-library requests should enable persistent retrieval.');
assert.equal(isExplicitDocumentLibraryRequest('ช่วยสรุปไฟล์นี้ให้หน่อย'), false, 'Current-turn file analysis must not retrieve unrelated persistent documents.');
assert.equal(isExplicitDocumentLibraryRequest('What is AI governance?'), false, 'Ordinary questions must not retrieve persistent user documents.');

console.log('Evidence relevance gate tests passed.');
