# FIRE KEEPER v1.0 — Public Claims & Capability Boundary

**Status:** Working specification. Runtime migration and end-to-end validation are still in progress.  
**Product position:** Model-Agnostic AI Governance & Decision Intelligence Workspace.  
**Release qualification:** Working AI Governance MVP — not a proven enterprise AI governance platform.  
**Principle:** AI assists. Humans decide.

This document is the source of truth for public-facing product claims. Landing pages, metadata, whitepapers, architecture pages, publications, README files, and sales material must follow it.

## Claims permitted now

| Area | Accurate public wording | Required qualification |
|---|---|---|
| Product | AI Governance & Decision Intelligence Workspace | Working MVP; not proven enterprise platform |
| Operating model | Five user-facing responsibilities: Intent & Scope; Evidence & Context; Competing Hypotheses; Risk & Options; Human Boundary | Target operating model; not five independently verified runtime stages |
| Evidence filtering | Conservative lexical relevance filter | Not semantic entailment, source validation, or factual verification |
| Attachments | Current-turn attachments are request-scoped | Counts, chunking, parsing, and admission must be visible where trace data is available |
| Persistent documents | Retrieved only after explicit user request | Retrieval and admission are separate from verification |
| Epistemic vocabulary | [FACT], [USER_CLAIM], [UNKNOWN], [INFERENCE], [RISK], [TRADE_OFF] | [FACT] requires explicit verified evidence; labels do not prove truth |
| Audit | SHA-256 integrity metadata / event-chain checks | Detects changes relative to recorded hashes; does not prove process execution, source truth, or answer correctness |
| Human authority | AI recommendations do not equal human approval | Approval state must come from the authorized governance workflow |
| Standards | Design references may include ISO/IEC 42001 and NIST AI RMF | Reference/alignment is not certification or proof of compliance |

## Claims deferred

Do not market or describe the following as active, verified v1.0 capabilities:

- Bayesian posterior or empirically calibrated confidence.
- Full ACH / MECE. The dedicated competing-hypothesis stage is a STUB when requested; alternatives in the answer are direct LLM-generated text and are not independently compared.
- Admiralty A–F source grading.
- Full causal / relationship DAG modeling.
- Zero contamination or absolute session isolation unless the exact boundary is independently tested.
- Five or twelve stages as PROVEN merely because they appear in documentation, code, or trace.
- Enterprise readiness, compliance, certification, WORM immutability, or trusted timestamping without separate evidence.

## Capability attestation contract

The target vocabulary is:

- PROVEN: exact runtime behavior has deterministic tests and relevant end-to-end evidence for the stated scope.
- PARTIAL: behavior exists but coverage or runtime evidence is limited; disclose the limitation.
- STUB: placeholder or no substantive operation; disclose it to the user when relevant.
- NOT_IMPLEMENTED: no implementation exists.
- NOT_ASSESSED: no independent assessment is available.

A stage must not be labelled PROVEN based only on a hash, a log record, a model-generated explanation, or the presence of a function name. Stage-level attestation must be derived from actual runtime records. The runtime now emits a five-responsibility attestation report derived from actual PCA runtime trace events and binds that report into the canonical trace hash. The report is intentionally conservative: recorded operations are PARTIAL, explicit placeholders are STUB, and missing runtime events are NOT_ASSESSED. No stage is marked PROVEN. This report does not cover every legacy internal stage.

### User-facing and API behavior required by the contract

- Only PROVEN and PARTIAL stages may be listed as active capabilities. PARTIAL must show its limitation and scope.
- STUB and NOT_IMPLEMENTED must not appear as active product features. They remain visible in diagnostic trace data.
- When a STUB, NOT_IMPLEMENTED, NOT_ATTEMPTED, NOT_APPLICABLE, or NOT_ASSESSED stage materially affects the answer, the response summary must disclose it.
- The current v1.0 runtime records the competing-hypothesis stage as STUB when a user explicitly requests this analysis. The response must disclose: “This response did not compare alternative hypotheses; any alternatives are direct model-generated text for this request.”
- The current attestation records runtime stage identifiers, measured timing where available, output field names, and a SHA-256 digest of the runtime output (not raw output content). A runtime event is not proof of operation quality. Scope-specific tests and end-to-end evidence are still required before PROVEN can be used.

## Evidence admission rules

1. Evidence candidate retrieval, lexical relevance, claim support, verification, and truth are separate states.
2. A candidate rejected by the relevance gate must not enter the model evidence prompt or the user-facing admitted-source list.
3. User-selected attachments may be analyzed within the scope the user selected; this does not imply semantic relevance or factual verification.
4. Persistent document-library retrieval requires explicit user intent. Ordinary questions must not retrieve saved documents as ambient evidence.
5. Missing, mismatched, or unavailable provenance must be disclosed; never replace it with a fabricated success state.
6. A hash proves integrity of the bytes/record relative to the hash calculation, not that the underlying information is true or that a stage actually performed its intended work.

## Required user-facing disclosures

When applicable, the UI/API must make clear:

- no admissible evidence was found, or all retrieved candidates were rejected;
- the relevance filter is lexical and is not semantic verification;
- a stage was STUB, NOT_IMPLEMENTED, NOT_ATTEMPTED, NOT_APPLICABLE, or NOT_ASSESSED;
- the number of current-turn attachments/chunks received, parsed, admitted, and rejected where available;
- a trace hash is an integrity signal, not proof of answer correctness or process completeness.

## Change control

Any public claim must map to a source file, runtime path, deterministic test, and (where the claim concerns production behavior) an end-to-end test. If one of these is missing, qualify the claim or mark it deferred.

Related: [v1.0 scope](FIREKEEPER_V1_SCOPE.md) · [governance policy](GOVERNANCE.md) · [evidence model](EVIDENCE_MODEL.md)
