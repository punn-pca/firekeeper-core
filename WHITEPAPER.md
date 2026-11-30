# FIRE KEEPER v1.0 — Public Whitepaper

**Product:** Model-Agnostic AI Governance & Decision Intelligence Workspace  
**Status:** Working AI Governance MVP — not a proven enterprise AI governance platform  
**Status date:** 30 November 2026  
**Principle:** AI assists. Humans decide.

## Executive summary

FIRE KEEPER helps organize AI-assisted analysis so that claims, evidence candidates, uncertainty, risks, trade-offs, recommendations, and human decisions remain distinguishable. It is an advisory workspace. It does not guarantee correctness, replace qualified review, or approve consequential actions on behalf of a human.

## Five-responsibility target operating model

The v1.0 target scope groups work into five responsibilities:

1. **Intent & Scope** — interpret the request, objective, constraints, and impact.
2. **Evidence & Context** — assemble request-scoped evidence candidates and their provenance.
3. **Competing Hypotheses** — target behavior is to consider distinct alternatives when needed; current runtime is STUB when requested, so any alternatives in the answer are direct LLM-generated text and not independently compared.
4. **Risk & Options** — expose material risks, unknowns, options, and trade-offs.
5. **Human Boundary** — preserve human decision authority and any policy-required approval.

This is a target operating model, not a claim that every stage is independently runtime-verified.

## Current evidence admission increment

The current v1.0 implementation increment adds a conservative lexical relevance filter and trace diagnostics.

- Current-turn attachments are request-scoped.
- Persistent user document-library retrieval requires explicit user intent.
- Rejected candidates are excluded from the admitted evidence path and user-facing source lineage.
- Trace metadata records attachment counts and admitted/rejected outcomes where runtime data is available.
- Official publication source hashes are preserved separately from canonical evidence hashes and checked before admission.

Lexical overlap is not semantic entailment, claim support, source authority, or factual verification. Admission is not verification. End-to-end document-format and cross-session isolation tests remain release gates.

## Active epistemic labels

The active v1.0 labels are [FACT], [USER_CLAIM], [UNKNOWN], [INFERENCE], [RISK], and [TRADE_OFF]. [FACT] requires explicitly verified evidence. User claims remain user claims until independently verified. Unknowns must remain unknown.

## Confidence and probability

Bayesian posterior and empirical confidence calibration are deferred from v1.0 public capability claims until probability provenance and a suitable calibration dataset are demonstrated. Heuristic relevance, source credibility, and LLM confidence are not statistical probabilities.

## Auditability

SHA-256 integrity mechanisms help detect changes to recorded events relative to their hash relationships. They do not prove that a stage performed its intended work, that the source is true, that evidence semantically supports a claim, or that the answer is correct. Hash integrity, process execution, epistemic validity, and answer correctness are separate dimensions.

The trace is not a claim of WORM storage, trusted timestamping, or external certification.

## Human authority

A recommendation is not an approval. Where policy requires approval, the authorized governance workflow must determine the approver and state. PENDING and REJECTED must never be treated as approved.

## Deferred capabilities

The following are not active verified v1.0 claims:

- Full ACH / MECE
- Admiralty A–F scoring
- Full relationship or causal DAG modeling
- Bayesian posterior and empirical confidence calibration
- Zero contamination or absolute isolation without scope-specific tests
- Enterprise certification, compliance assurance, WORM immutability, or trusted timestamping without separate evidence

## Standards references

ISO/IEC 42001 and NIST AI RMF may be used as design references. Reference or alignment does not constitute certification or proof of compliance.

## Canonical documentation

- [v1.0 scope](docs/FIREKEEPER_V1_SCOPE.md)
- [public claims boundary](docs/FIREKEEPER_V1_PUBLIC_CLAIMS.md)
- [product specification](docs/FIRE_KEEPER_SPEC.md)
- [governance policy](docs/GOVERNANCE.md)
- [evidence model](docs/EVIDENCE_MODEL.md)
