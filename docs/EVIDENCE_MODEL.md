# FIRE KEEPER Evidence Model v1.0

**Status:** Engineering specification for the current evidence-admission increment  
**Product qualification:** Working AI Governance MVP

## 1. Purpose

The Evidence Model distinguishes evidence candidates, source provenance, relevance, claim support, verification, inference, and unknowns. These are separate states. Retrieval does not establish truth.

## 2. Active epistemic labels

| Label | Meaning | Default treatment |
|---|---|---|
| [FACT] | Claim supported by explicitly verified evidence for the stated scope | Show provenance and verification method |
| [USER_CLAIM] | Information asserted or supplied by the user | Do not imply independent verification |
| [UNKNOWN] | Not established by available information | Preserve the gap; do not fabricate |
| [INFERENCE] | Conclusion derived from stated premises | Label as inference, not direct observation |
| [RISK] | Plausible adverse outcome | Do not invent probability |
| [TRADE_OFF] | Material benefit/cost comparison | State the dimensions being compared |

Legacy tags remain parseable for historical record compatibility but are not the active v1.0 user-facing vocabulary.

## 3. Evidence candidate record

Where available, an evidence candidate should preserve:

- Evidence ID
- Source type and original provenance
- Original document/source identifier
- Page, section, paragraph, chunk, or URL locator
- Request/user/workspace/session binding
- Acquisition time
- Relevance assessment and method
- Claim-support relation, if separately established
- Verification status and method
- Contradicting evidence
- Scope and limitations
- Canonical content hash and source-provided integrity hash as separate fields

Missing metadata must remain missing or NOT_REPORTED; do not synthesize it.

## 4. Evidence admission lifecycle

```text
User Request
   ↓
Request-Scoped Retrieval
   ↓
Source / Locator Capture
   ↓
Relevance Admission Filter
   ├── REJECTED → Exclude from admitted prompt evidence and source lineage
   └── ADMITTED → Preserve explicit verification status
                         ↓
                 Claim Support / Verification
                         ↓
                 User-Facing Disclosure
```

The current relevance gate is a conservative lexical overlap filter. It is not semantic entailment, factual verification, source authority, or a guarantee that an admitted item supports a claim.

## 5. Request and memory scope

- Current-turn attachments belong to the current request and must retain attachment/document/chunk provenance.
- Persistent user document-library retrieval requires explicit user intent.
- Saved documents must not be ambient evidence for unrelated questions.
- Memory/context items are not automatically decision evidence.
- Cross-user, cross-workspace, and cross-session isolation must be proven by dedicated tests; do not claim zero contamination without scope-specific evidence.

## 6. Rejected evidence

Rejected candidates may be retained in diagnostics for audit and debugging, but must not be included in the admitted evidence set, model evidence prompt, or user-facing list of sources used to support the answer. The UI may disclose that items were rejected and why, without presenting them as supporting sources.

## 7. Verification and confidence

Relevance, source credibility, authority, evidence quality, claim support, and verification are separate dimensions. A candidate can pass a lexical gate and still be UNVERIFIED.

Bayesian posterior and empirical confidence calibration are deferred from v1.0 public capability claims until explicit probability provenance and a suitable calibration dataset are demonstrated. Heuristic scores must not be presented as statistical probabilities.

## 8. Integrity hashes

A SHA-256 hash can help detect changes to recorded content relative to the calculated hash. It does not prove source truth, semantic relevance, claim support, process execution, or answer correctness. Preserve original source-provided hashes separately from canonicalized evidence hashes.

## 9. Required tests

- Relevant, irrelevant, partially relevant, conflicting, and absent evidence
- English and Thai relevance cases
- Query self-match and empty-evidence cases
- Current-turn attachment parsing, chunking, and provenance
- Explicit opt-in for persistent document-library retrieval
- Rejected candidates excluded from model prompts and admitted source lineage
- Cross-user, workspace, and session isolation
- Real TXT, PDF, DOCX, spreadsheet, and image ingestion paths

## 10. Original-source traceability invariant

Every user-visible source presented as traceable must resolve to an explicit original locator. Do not guess URLs from publisher names or bare domains. Internal documents should retain original document identifiers plus page/section/chunk locators when available. If the original locator is missing, disclose that it cannot be verified.
