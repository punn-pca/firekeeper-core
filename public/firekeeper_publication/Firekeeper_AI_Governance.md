# FIRE KEEPER AI Governance — v1.0 Public Scope

**Version:** 1.0  
**Status:** Working AI Governance MVP — not a proven enterprise AI governance platform  
**Principle:** AI assists. Humans decide.

This publication describes the current public scope and limitations. It is not a certification, independent audit, or guarantee that every defined stage is active in every deployment.

## 1. Governance principle

FIRE KEEPER separates model-generated recommendations from human decision authority. A recommendation is not an approval. Where policy requires approval, the authorized human workflow determines the approver and final state.

## 2. Five-responsibility target operating model

The v1.0 target scope groups work into:

1. Intent & Scope
2. Evidence & Context
3. Competing Hypotheses
4. Risk & Options
5. Human Boundary

This is a target operating model, not proof that all five responsibilities are independently runtime-verified. The dedicated Competing Hypotheses runtime stage is currently a STUB when requested; any alternatives in the answer are direct LLM-generated text, not independently compared hypotheses. Legacy PCA stage identifiers may remain in source code and historical documents.

## 3. Active epistemic labels

The active v1.0 vocabulary is:

- [FACT]
- [USER_CLAIM]
- [UNKNOWN]
- [INFERENCE]
- [RISK]
- [TRADE_OFF]

[FACT] requires explicitly verified evidence. A label is not proof by itself. User assertions remain USER_CLAIM until independently verified. Missing information remains UNKNOWN.

## 4. Evidence admission

The current evidence-relevance increment uses a conservative lexical overlap filter. It is not semantic entailment, factual verification, or a source-authority assessment.

- Current-turn attachments are request-scoped.
- Persistent document-library retrieval requires explicit user intent.
- Rejected candidates are excluded from the admitted evidence set and should not appear as sources supporting the answer.
- Retrieved or admitted material is not automatically VERIFIED.
- User-selected files can be analyzed within the selected scope without claiming semantic relevance.

End-to-end tests for real document formats and exhaustive cross-session isolation remain release requirements.

## 5. Confidence and probability

Bayesian posterior and empirical confidence calibration are deferred from v1.0 public capability claims until probability provenance and calibration data are demonstrated. Heuristic relevance or source credibility must not be represented as statistical probability.

## 6. Audit integrity

FIRE KEEPER retains SHA-256 integrity mechanisms for recorded events and evidence metadata. A valid hash chain means the recorded data matches the hash relationship being checked. It does not establish that:

- the source information is true;
- a stage performed its intended substantive work;
- the evidence semantically supports a claim;
- the final answer is correct;
- storage is WORM immutable or independently timestamped.

Process attestation and cryptographic integrity are separate dimensions. The generic stage-attestation contract is a target and should not be represented as implemented across all stages until runtime evidence exists.

## 7. Deferred capabilities

The following are not active verified v1.0 claims:

- Full ACH / MECE
- Admiralty A–F scoring
- Bayesian calibration
- Full causal/relationship DAG
- Zero contamination or absolute isolation without scope-specific tests
- Enterprise certification, compliance assurance, WORM immutability, or trusted timestamping without separate evidence

## 8. Standards references

ISO/IEC 42001 and NIST AI RMF may be used as design references. Reference or alignment does not mean certification or proof of compliance.

## 9. Source of truth

- [v1.0 scope](../docs/FIREKEEPER_V1_SCOPE.md)
- [public claims boundary](../docs/FIREKEEPER_V1_PUBLIC_CLAIMS.md)
- [product specification](../docs/FIRE_KEEPER_SPEC.md)

**AI assists. Humans decide.**
