# FIRE KEEPER Architecture Specification v1.0

**Status:** Working AI Governance MVP; runtime migration and end-to-end validation in progress  
**Product position:** Model-Agnostic AI Governance & Decision Intelligence Workspace  
**Principle:** AI assists. Humans decide.

> This document supersedes the legacy PCA v3.x / 12-stage architecture as the active public operating model. Legacy stage identifiers may remain in code and stored traces for compatibility. Their presence does not prove substantive runtime execution.

## 1. Purpose

FIRE KEEPER structures AI-assisted analysis so users can distinguish claims, evidence candidates, uncertainty, risks, recommendations, and human decisions. It is advisory and does not guarantee answer correctness or replace qualified review.

## 2. v1.0 target operating model

The product scope is organized into five responsibilities:

1. **Intent & Scope** — interpret the request, objective, constraints, and impact.
2. **Evidence & Context** — assemble request-scoped evidence candidates and preserve provenance.
3. **Competing Hypotheses** — consider distinct alternatives only when the task genuinely requires them; otherwise NOT_REQUIRED.
4. **Risk & Options** — expose risks, unknowns, options, and trade-offs without inventing probabilities.
5. **Human Boundary** — preserve human decision authority and any policy-required approval.

This is a target operating model, not proof that all five stages are independently runtime-verified.

## 3. Active epistemic vocabulary

The active v1.0 user-facing labels are [FACT], [USER_CLAIM], [UNKNOWN], [INFERENCE], [RISK], and [TRADE_OFF]. [FACT] requires explicitly verified evidence for the stated claim and scope. Legacy tags remain parseable for compatibility but should not be emitted routinely.

## 4. Evidence & Context boundary

- Current-turn attachments are request-scoped.
- Persistent document-library retrieval requires explicit user intent.
- A conservative lexical relevance filter is used for candidate admission; it is not semantic entailment, claim verification, or factual truth.
- Rejected candidates must not enter the admitted evidence set or appear as admitted supporting sources.
- Retrieval/admission does not automatically make evidence VERIFIED.
- End-to-end cross-session isolation and real-document-format ingestion remain release gates.

## 5. Governance and human authority

Recommendations do not equal approvals. Where policy requires approval, the authorized governance workflow determines the approver and approval state. PENDING and REJECTED must never be treated as approved. The model cannot approve its own recommendation.

## 6. Integrity and traceability

SHA-256 event hashes and related integrity metadata help detect changes to recorded events relative to their hash relationships. They do not prove that a stage performed its intended work, that source content is true, that evidence semantically supports a claim, or that an answer is correct.

Integrity, process execution, epistemic validity, and answer correctness are separate dimensions. Generic stage attestation is a target contract and must not be described as implemented across all stages until the runtime and tests support it.

## 7. Deferred capabilities

The following are not active verified v1.0 claims:

- Bayesian posterior and empirical confidence calibration
- Full ACH / MECE
- Admiralty A–F scoring
- Full causal / relationship DAG
- Zero contamination or absolute isolation without scope-specific tests
- Enterprise certification, compliance assurance, WORM immutability, or trusted timestamping without separate evidence

## 8. Verification and certification

Architecture documentation defines intended behavior. Verification requires implementation evidence, deterministic tests, and relevant end-to-end evidence for the stated scope. Certification requires independent certification evidence where applicable.

ISO/IEC 42001 and NIST AI RMF may be used as design references; references do not establish certification or compliance.

## 9. Canonical documents

- [v1.0 scope](FIREKEEPER_V1_SCOPE.md)
- [public claims boundary](FIREKEEPER_V1_PUBLIC_CLAIMS.md)
- [product specification](FIRE_KEEPER_SPEC.md)
- [evidence model](EVIDENCE_MODEL.md)
- [governance](GOVERNANCE.md)
