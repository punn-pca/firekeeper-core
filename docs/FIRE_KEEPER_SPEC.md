# FIRE KEEPER — Product & System Specification v1.0

**Product position:** Model-Agnostic AI Governance & Decision Intelligence Workspace  
**Release qualification:** Working AI Governance MVP — not a proven enterprise AI governance platform  
**Status:** Runtime migration and end-to-end validation in progress  
**Principle:** AI assists. Humans decide.

> This specification supersedes legacy descriptions of the twelve-stage pipeline, sixteen-tag taxonomy, calibrated Bayesian confidence, full ACH/MECE, and enterprise-grade governance. Legacy identifiers and documents may remain for compatibility or historical reference; they are not proof of current runtime capability.

## 1. Purpose

FIRE KEEPER helps users structure AI-assisted analysis so that claims, evidence candidates, uncertainty, risks, trade-offs, recommendations, and human decisions are not collapsed into one unqualified answer. The system is advisory. It does not replace domain expertise or human decision authority.

## 2. Product operating model

The v1.0 target operating model groups work into five user-facing responsibilities. This is a product scope, not a statement that every stage is already independently verified in runtime.

| Responsibility | Intended role | Required disclosure |
|---|---|---|
| Intent & Scope | Interpret the request, objective, constraints, and impact | Ambiguity and missing scope remain visible |
| Evidence & Context | Assemble request-scoped evidence candidates and provenance | Relevance filtering is lexical; retrieval is not verification |
| Competing Hypotheses | Target: consider 2–3 distinct alternatives when the task genuinely requires them | Current runtime: STUB when requested; no independently compared hypotheses are generated |
| Risk & Options | Identify risks, unknowns, options, and trade-offs | Do not invent probabilities or calibrated confidence |
| Human Boundary | Present advice and preserve human decision authority | Recommendation is not approval; policy approval is separate |

Legacy twelve-stage identifiers may remain internally during migration. Their presence in source code, a trace, or a document does not prove a substantive operation ran. Runtime records and end-to-end tests are required.

## 3. Active epistemic vocabulary

The six v1.0 user-facing labels are:

- [FACT] — supported by explicitly verified evidence within a stated scope.
- [USER_CLAIM] — supplied or asserted by the user; not independently verified.
- [UNKNOWN] — not established by available information.
- [INFERENCE] — derived from stated premises; not itself a directly observed fact.
- [RISK] — a plausible adverse outcome; probability remains unknown unless measured.
- [TRADE_OFF] — a material comparison between competing benefits, costs, or priorities.

Legacy labels remain parseable for compatibility but should not be emitted as the routine v1.0 vocabulary.

## 4. Evidence admission and provenance

The current v1.0 implementation increment introduces a conservative lexical relevance filter and request-scoped evidence diagnostics.

1. Current-turn attachments are handled as request-scoped input.
2. Persistent user document-library retrieval requires explicit user intent; saved documents are not ambient evidence for unrelated questions.
3. Rejected candidates must not enter the admitted evidence set or be represented as sources supporting the answer.
4. User-selected attachments can be analyzed within the selected task scope. This does not prove semantic relevance or factual truth.
5. Lexical overlap is not semantic entailment, claim support, source authority, or verification.
6. Retrieved/admitted evidence remains UNVERIFIED unless a separate explicit verification method establishes otherwise.
7. Trace metadata should expose attachment counts and admitted/rejected outcomes where runtime data is available.

End-to-end cross-session isolation, semantic relevance, conflict detection, and all document formats remain subject to dedicated tests.

## 5. Confidence and hypotheses

Bayesian posterior and empirical confidence calibration are deferred from v1.0 public capability claims until explicit probability provenance and a suitable calibration dataset are available.

Full ACH / MECE is deferred. Alternative hypotheses should be generated only when the task genuinely requires competing explanations. If not required, the system should say so rather than manufacture alternatives.

Admiralty A–F source grading and full relationship DAG modeling are not active v1.0 claims. Evidence quality, source credibility, relevance, claim support, and verification are separate dimensions.

## 6. Audit and cryptographic integrity

FIRE KEEPER retains SHA-256 event-level integrity mechanisms. Hashes can help detect changes to recorded events relative to their hash chain. They do not prove:

- that a stage performed its intended substantive operation;
- that the evidence source is true or authoritative;
- that a retrieved item semantically supports a claim;
- that the answer is correct;
- that storage is WORM immutable or independently timestamped.

Process attestation and cryptographic integrity must be reported as separate dimensions.

## 7. Human authority

An AI recommendation is not an approval. Where policy requires approval, the authoritative approval workflow must determine the approver and state. PENDING and REJECTED must never be treated as approved. The model cannot grant approval to itself.

## 8. Standards and certification

ISO/IEC 42001 and NIST AI RMF may be referenced as design and governance resources. Such references do not constitute certification, compliance assessment, or independent assurance.

## 9. Release gates

Before describing v1.0 as production-proven, complete and retain evidence for:

- real TXT, PDF, DOCX, spreadsheet, and image ingestion paths;
- request, user, workspace, and session isolation including orphan attachments;
- relevant, irrelevant, partially relevant, conflicting, and absent evidence;
- proof that rejected evidence is absent from prompts and user-facing source lineage;
- stage attestation that distinguishes PROVEN, PARTIAL, STUB, NOT_IMPLEMENTED, and NOT_ASSESSED;
- trace status and timing derived from runtime measurements, not synthetic values;
- human approval tests for PENDING, REJECTED, and authorized approval;
- full type-check, build, regression, and end-to-end suites.

## 10. Canonical documentation

- [v1.0 scope](FIREKEEPER_V1_SCOPE.md)
- [Public claims and capability boundary](FIREKEEPER_V1_PUBLIC_CLAIMS.md)
- [Governance policy](GOVERNANCE.md)
- [Evidence model](EVIDENCE_MODEL.md)
- [Security audit](../SECURITY_AUDIT.md)

**Public qualification:** Working AI Governance MVP — not a proven enterprise AI governance platform.
