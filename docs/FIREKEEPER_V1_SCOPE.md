# FIRE KEEPER v1.0 — Scope and Capability Boundary

**Status:** Target operating scope; implementation migration and release verification are in progress.
**Product position:** Model-Agnostic AI Governance & Decision Intelligence Workspace.
**Core rule:** AI assists. Humans decide.

This document defines what v1.0 is intended to claim. It does not certify that every capability below is already production-ready. A capability may be described as active only after its runtime path and regression tests demonstrate it. Public wording must also follow [FIREKEEPER_V1_PUBLIC_CLAIMS.md](FIREKEEPER_V1_PUBLIC_CLAIMS.md).

## Five-stage operating model

| Stage | Responsibility | Required runtime output |
|---|---|---|
| 1. Intent & Scope | Interpret the request, identify intended outcome, scope, constraints, and decision impact | Normalized intent, scope, explicit constraints, ambiguity status |
| 2. Evidence & Context | Assemble request-scoped evidence, preserve provenance, assess relevance, isolate sessions | Evidence inventory, source/locator, request/session binding, relevance result, verification state |
| 3. Competing Hypotheses | Target behavior: when the task genuinely has competing explanations, generate 2–3 distinct candidates | Current runtime status: STUB when explicitly requested; no independently compared hypotheses are generated. Otherwise mark NOT_APPLICABLE. Any alternatives in the answer are direct LLM-generated text, not ACH output. |
| 4. Risk & Options | Identify material risks and compare feasible options and trade-offs | Risk register with UNKNOWN where unmeasured, options, dependencies, and decision gaps |
| 5. Human Boundary | Present recommendation and uncertainty without taking decision authority | Human decision owner, approval state where policy requires it, no autonomous approval |

These five stages are the user-facing operating model. Legacy internal stage identifiers may remain during migration, but must not be presented as proof that five or twelve substantive reasoning operations ran. Trace status must be derived from actual runtime records.

## Active epistemic tags

Only these six labels are part of the v1.0 user-facing vocabulary:

- `[FACT]`: explicitly supported by evidence with verification status `VERIFIED`.
- `[USER_CLAIM]`: supplied or asserted by the user; not independently verified.
- `[UNKNOWN]`: not established from available evidence.
- `[INFERENCE]`: conclusion derived from stated premises.
- `[RISK]`: plausible adverse outcome; probability remains `UNKNOWN` unless measured.
- `[TRADE_OFF]`: material comparison of benefits, costs, or competing priorities.

Tags are annotations, not headings and not a substitute for evidence. Legacy tags remain parseable for old records but should not be emitted routinely in v1.0.

## Explicitly deferred capabilities

| Capability | v1.0 treatment | Re-enable condition |
|---|---|---|
| Bayesian posterior / confidence calibration | Disabled as a user-facing claim; do not display posterior probabilities | Valid prior/likelihood provenance and calibration dataset with measured performance |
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

## Capability attestation and stub honesty

The target stage status vocabulary is PROVEN, PARTIAL, STUB, NOT_IMPLEMENTED, and NOT_ASSESSED. Do not assign PROVEN from hashes, log records, source-code names, or model-generated explanations alone. A five-responsibility runtime attestation report is now emitted from actual PCA runtime events and included in the canonical trace hash. It does not cover every legacy internal stage, and no stage is marked PROVEN.

Only PROVEN and PARTIAL stages may be listed as active capabilities in public UI/API summaries; PARTIAL must carry its scope limitation. STUB and NOT_IMPLEMENTED remain in diagnostic trace data, not the active feature list.

When a stage is STUB, NOT_IMPLEMENTED, NOT_ATTEMPTED, NOT_APPLICABLE, or NOT_ASSESSED and its absence affects the answer, disclose that the operation was not performed or assessed. Explicit requests for competing hypotheses now receive a STUB disclosure; Bayesian posterior and empirical confidence calibration are not run in v1.0. Do not silently render these states as success. A valid event hash is an integrity signal, not process attestation or answer validation.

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
