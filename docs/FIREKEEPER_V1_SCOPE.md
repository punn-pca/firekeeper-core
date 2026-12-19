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

## Canonical epistemic labels

v1.0 defines 16 labels for user-facing output, matching the vocabulary allowed by the [Cloudflare Worker prompt](../worker/services/pcaPromptService.ts):

- `[FACT]`: claim verified against evidence for the current scope.
- `[EVIDENCE]`: source or item used to evaluate a claim; not itself proof.
- `[USER_CLAIM]`: user assertion not independently verified.
- `[MODEL_KNOWLEDGE]`: stable background knowledge from the model, not current evidence.
- `[UNVERIFIED]`: claim not adequately verified.
- `[INFERENCE]`: conclusion drawn from stated premises.
- `[HYPOTHESIS]`: testable explanation or candidate.
- `[ESTIMATE]`: approximation with its basis and limits.
- `[SCENARIO]`: conditional situation, not a current fact.
- `[UNCERTAINTY]`: unresolved uncertainty.
- `[UNKNOWN]`: not established from available evidence.
- `[CONTRADICTION]`: material conflict between claims or evidence.
- `[ASSUMPTION]`: unverified premise used in analysis.
- `[CONSTRAINT]`: limit or requirement that must be respected.
- `[TRADE_OFF]`: material comparison of competing benefits, costs, or priorities.
- `[DECISION_GAP]`: missing information that could change a decision.

Use labels where they clarify a material claim. They are not headings or a substitute for evidence. `RISK` is an analytical category, not a label. Older spellings may still be read in historic records; for new output, use the canonical spelling above.

## Verified runtime differences (18 December 2026)

The Cloudflare Worker on Production was matched to commit `377bbfa` on this date. The Worker prompt permits all 16 labels, but a local taxonomy test still checks a six-label preset. Neither fact proves that every model emits the right labels end to end.

**Confidence requirement:** when no measured basis is available, the numeric score must be `null` and the user-facing display must be `N/A`. Both Worker entry points use the shared uncalibrated confidence contract. The bounded semantic-review gate assesses linked retrieved excerpts only; same-provider review is not independent verification, and unreviewed claims remain unverified.

## Explicitly deferred capabilities

| Capability | v1.0 treatment | Re-enable condition |
|---|---|---|
| Bayesian posterior / confidence calibration | Do not display posterior probabilities; confidence must be `N/A` when no measured basis exists | Valid prior/likelihood provenance and calibration dataset with measured performance |
| Full MECE / exhaustive ACH | Deferred; use only 2–3 genuinely distinct, task-relevant hypotheses | Demonstrated quality on adversarial and domain-specific benchmarks |
| Admiralty A–F scoring | Replace in active UI with High / Medium / Low evidence-quality descriptors; never equate source reliability with claim truth | Inter-rater agreement and documented scoring protocol |
| Long-term memory as reasoning evidence | Off by default for decision evidence; memory may be contextual only when explicitly retrieved and isolated | Real user demand, consent/retention controls, isolation tests, and provenance |
| Full relationship DAG | Use a simple dependency list for v1.0 | Demonstrated need and tests for graph correctness |
| Twelve-stage marketing claim | Do not use as a v1.0 product differentiator | Every named stage has independently observable runtime behavior and tests |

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
