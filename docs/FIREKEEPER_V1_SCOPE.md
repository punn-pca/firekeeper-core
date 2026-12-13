# FIRE KEEPER v1.0 — Scope and Capability Boundary

**Status:** Target operating scope; implementation migration and release verification are in progress.
**Product position:** Model-Agnostic AI Governance & Decision Intelligence Workspace.
**Core rule:** AI assists. Humans decide.

This document defines what v1.0 is intended to claim. It does not certify that every capability below is already production-ready. A capability may be described as active only after its runtime path and regression tests demonstrate it.

## Five-stage operating model

| Stage | Responsibility | Required runtime output |
|---|---|---|
| 1. Intent & Scope | Interpret the request, identify intended outcome, scope, constraints, and decision impact | Normalized intent, scope, explicit constraints, ambiguity status |
| 2. Evidence & Context | Assemble request-scoped evidence, preserve provenance, assess relevance, isolate sessions | Evidence inventory, source/locator, request/session binding, relevance result, verification state |
| 3. Competing Hypotheses | When the task genuinely has competing explanations, generate 2–3 distinct candidates | Each hypothesis has a falsifiable distinction, supporting evidence, counter-evidence, and missing checks; otherwise mark NOT_REQUIRED |
| 4. Risk & Options | Identify material risks and compare feasible options and trade-offs | Risk register with UNKNOWN where unmeasured, options, dependencies, and decision gaps |
| 5. Human Boundary | Present recommendation and uncertainty without taking decision authority | Human decision owner, approval state where policy requires it, no autonomous approval |

These five stages are the user-facing operating model. Legacy internal stage identifiers may remain during migration, but must not be presented as proof that five or twelve substantive reasoning operations ran. Trace status must be derived from actual runtime records.

## Canonical epistemic taxonomy

The canonical explanatory vocabulary contains 16 epistemic tags. This is a shared vocabulary, not a requirement to emit every tag in every response. Runtime behavior and task relevance determine which annotations appear.

- `[FACT]`: a claim supported by evidence whose verification status is `VERIFIED`.
- `[EVIDENCE]`: an evidence item or source used to assess a claim; this label alone does not mean the evidence is verified.
- `[USER_CLAIM]`: information asserted or supplied by the user and not independently verified.
- `[MODEL_KNOWLEDGE]`: model-held background knowledge, not automatically current or independently verified evidence.
- `[UNVERIFIED]`: a claim or item not sufficiently verified from the available evidence.
- `[INFERENCE]`: a conclusion derived from stated premises.
- `[HYPOTHESIS]`: a candidate explanation or proposition requiring evaluation.
- `[ESTIMATE]`: an approximate quantity or outcome with its basis and limitations stated.
- `[SCENARIO]`: a conditional possible situation, not a statement of current fact.
- `[UNCERTAINTY]`: an unresolved uncertainty that may affect the analysis.
- `[UNKNOWN]`: information not established from the available context.
- `[CONTRADICTION]`: materially conflicting claims or evidence requiring examination.
- `[ASSUMPTION]`: a premise used for analysis that has not been established as fact.
- `[CONSTRAINT]`: a condition or limit that applies to the analysis or decision.
- `[TRADE_OFF]`: a material exchange between competing benefits, costs, or priorities.
- `[DECISION_GAP]`: missing information or evidence that could change a decision.

`RISK` is an analytical category, not an epistemic tag. Risk statements should carry an appropriate epistemic status where applicable. Tags are annotations, not headings and not evidence by themselves. Legacy spellings may remain parseable for compatibility, but the runtime should emit only task-relevant labels.

## Explicitly deferred capabilities

| Capability | v1.0 treatment | Re-enable condition |
|---|---|---|
| Bayesian posterior / confidence calibration | Disabled as a user-facing claim; do not display posterior probabilities | Valid prior/likelihood provenance and calibration dataset with measured performance |
| Full MECE / exhaustive ACH | Deferred; use only 2–3 genuinely distinct, task-relevant hypotheses | Demonstrated quality on adversarial and domain-specific benchmarks |
| Admiralty A–F scoring | Replace in active UI with High / Medium / Low evidence-quality descriptors; never equate source reliability with claim truth | Inter-rater agreement and documented scoring protocol |
| Long-term memory as reasoning evidence | Off by default for decision evidence; memory may be contextual only when explicitly retrieved and isolated | Real user demand, consent/retention controls, isolation tests, and provenance |
| Full relationship DAG | Use a simple dependency list for v1.0 | Demonstrated need and tests for graph correctness |
| PCA internal stage identifiers | Treat as internal architecture/runtime identifiers, not a claim that every request executes every stage | Runtime trace demonstrates the stage actually ran and records its outcome |

## Evidence and isolation invariants

1. Evidence must be scoped to the current authenticated user, conversation/session, and request.
2. Attachment evidence must carry request-scoped attachment metadata and a document/chunk locator.
3. An attachment count mismatch, missing provenance, or cross-session mismatch quarantines the affected evidence and fails the relevant integrity gate.
4. Retrieval, lexical relevance, URL presence, and content hashing do not establish truth.
5. `VERIFIED` requires an explicit claim-to-evidence verification result and method.
6. Missing runtime data is `NOT_REPORTED` or `NOT_ASSESSED`, never a fabricated success or implicit zero.
7. No evidence means no evidence-backed fact; the model may provide general information only when clearly distinguished from evidence-based analysis.

## Audit and cryptography

Keep the existing SHA-256 event chain and decision-level Merkle/canonical hashes for v1.0. Do not reduce event-level hashing until benchmarks show meaningful overhead and a replacement audit design preserves tamper detection, event ordering, and evidence lineage. Hash integrity proves that recorded data has not changed relative to the hash; it does not prove that the reasoning or source is true.

## Release gates

v1.0 must not be called production-ready until all of the following pass:

- Cross-session and orphan-attachment contamination tests.
- Relevant, irrelevant, conflicting, and absent evidence tests.
- ACH tests proving distinct hypotheses or an explicit NOT_REQUIRED outcome.
- Risk/options tests that preserve UNKNOWN for unmeasured probability.
- Human approval tests proving pending/rejected states cannot be treated as approved.
- Trace tests proving stage status and timing come from runtime measurements.
- Full type-check, build, and regression suite.

## Positioning

Use: **Model-Agnostic AI Governance & Decision Intelligence Workspace**.

Use the qualification: **Working AI Governance MVP — not a proven enterprise AI governance platform.**

Do not claim autonomous decision-making, empirically calibrated Bayesian confidence, exhaustive ACH, zero contamination, certified governance, or production readiness without corresponding test and independent evidence.
