# FIRE KEEPER Governance Specification v1.0

**Status:** Working governance specification for a Working AI Governance MVP  
**Product qualification:** Not a proven enterprise AI governance platform  
**Principle:** AI assists. Humans decide.

## 1. Governance objective

FIRE KEEPER structures AI-assisted analysis so that claims, evidence candidates, uncertainty, limitations, recommendations, and human decisions remain distinguishable. Governance language must reflect actual runtime behavior and test evidence.

## 2. Human agency

A model recommendation is not a human decision or approval. Consequential actions must follow the applicable authorization workflow. PENDING and REJECTED states must never be interpreted as approved. A model must not grant approval to its own recommendation.

## 3. v1.0 operating model

The target operating model contains five responsibilities: Intent & Scope; Evidence & Context; Competing Hypotheses; Risk & Options; Human Boundary. This is a target scope, not a claim that all five stages are independently runtime-verified.

## 4. Capability attestation

The target stage status vocabulary is:

- PROVEN — the exact runtime behavior is supported by deterministic tests and relevant end-to-end evidence for the stated scope.
- PARTIAL — only part of the intended behavior is implemented or validated; disclose the limitation.
- STUB — placeholder or no substantive operation; disclose when relevant to the answer.
- NOT_IMPLEMENTED — no implementation exists.
- NOT_ASSESSED — no independent assessment is available.

Do not infer PROVEN from a hash, log record, model-generated explanation, function name, or documentation entry. The runtime now emits and tests a conservative five-responsibility stage-attestation report; this does not mean every legacy internal stage is independently attested or PROVEN.

## 5. Stub honesty

If a stage is STUB or NOT_IMPLEMENTED and its absence affects the answer, the user-facing response must disclose that the operation was not performed. NOT_ATTEMPTED, NOT_APPLICABLE, and NOT_ASSESSED must not be silently presented as success. The response should distinguish LLM-generated analysis from a substantive deterministic or evidence-backed stage operation.

## 6. Evidence governance

- Current-turn attachments are request-scoped.
- Persistent document-library retrieval requires explicit user intent.
- A rejected candidate must not enter the admitted evidence set or be presented as an admitted supporting source.
- Lexical relevance is a preliminary filter, not semantic entailment, claim support, source authority, or factual verification.
- Retrieval and admission do not automatically make an item VERIFIED.
- Missing or mismatched provenance must be disclosed, not replaced with a success status.
- The active v1.0 user-facing labels are [FACT], [USER_CLAIM], [UNKNOWN], [INFERENCE], [RISK], and [TRADE_OFF].

## 7. Integrity and process validity

SHA-256 event hashes help detect changes to recorded data relative to the recorded hash relationships. They do not prove that a stage performed its intended operation, that source content is true, that evidence supports a claim, or that an answer is correct.

Integrity, process execution, epistemic validity, and answer correctness must be reported separately. Trace completeness must never be used as a proxy for substantive process validity.

## 8. Deferred capabilities

Bayesian posterior and empirical confidence calibration, The dedicated competing-hypothesis stage is a STUB when explicitly requested; any alternatives in the answer are direct LLM-generated text, not independently compared hypotheses. Full ACH / MECE, Bayesian posterior and empirical confidence calibration, Admiralty A–F scoring, and full relationship DAG modeling are deferred from v1.0 verified public claims. Do not market them as active capabilities.

## 9. Standards and certification

ISO/IEC 42001 and NIST AI RMF may be used as design references. Reference to a standard is not certification, compliance evidence, or independent assurance.

## 10. Change governance

Changes to stages, evidence handling, probability calculations, approval gates, security controls, and public capability claims require documented review and tests. Public wording must follow [FIREKEEPER_V1_PUBLIC_CLAIMS.md](FIREKEEPER_V1_PUBLIC_CLAIMS.md).

## 11. Failure conditions

Governance-relevant failures include missing required evidence, unresolved material contradiction, rejected evidence entering the prompt, missing provenance, unverified capability represented as verified, unauthorized approval, audit integrity failure, and unavailable required controls.

## 12. Canonical references

- [v1.0 scope](FIREKEEPER_V1_SCOPE.md)
- [public claims boundary](FIREKEEPER_V1_PUBLIC_CLAIMS.md)
- [evidence model](EVIDENCE_MODEL.md)
- [product specification](FIRE_KEEPER_SPEC.md)
