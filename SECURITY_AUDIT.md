# FIRE KEEPER — Security Architecture & Hardening Assessment

**Document version:** 3.1  
**Assessment date:** 30 November 2026  
**Assessment type:** Internal engineering self-assessment; not an independent audit or certification  
**Product status:** Working AI Governance MVP — not a proven enterprise AI governance platform

> This document records implementation observations and test boundaries. It must not be interpreted as a third-party security certification, a guarantee of zero contamination, or proof that every deployment has identical controls.

## 1. Executive summary

FIRE KEEPER's security design includes authenticated resource ownership, server-side authorization boundaries, outbound URL controls, audit sanitization, integrity hashes, and human approval boundaries. Exact protection depends on the deployed configuration and the tested runtime path.

A previous evidence-contamination finding showed that trace/log completeness must not be treated as proof of request/session isolation. The current v1.0 increment tightens request-scoped attachment handling and requires explicit intent before retrieving persistent user documents. Full end-to-end cross-user, cross-workspace, cross-session, and orphan-attachment validation remains a release gate.

## 2. Security posture by subsystem

### 2.1 Authentication, authorization, and ownership

- Hosted user resources are intended to be bound to authenticated identities.
- Conversation ownership is checked server-side before persisted history is used.
- Client-provided identity or history is not authoritative.
- Administrative and account-policy checks are server-side boundaries.

These statements describe code-level controls and do not replace deployment-specific penetration testing or end-to-end ownership tests.

### 2.2 Prompt and context boundary

- Hosted persisted turns are resolved through server-side ownership checks.
- New conversations should begin without inherited history or compressed context.
- Prompt telemetry records size estimates and source metadata rather than prompt text.
- Persistent user document-library retrieval now requires explicit user intent.
- Current-turn attachments are handled as request-scoped inputs.
- The evidence relevance gate is lexical, not semantic verification.

**Known limitation:** do not claim zero contamination or complete session isolation until cross-user, cross-workspace, cross-session, and orphan-attachment tests pass against real runtime paths. Trace integrity does not establish context isolation. The current five-responsibility stage-attestation report records runtime events but does not independently prove the quality of those operations.

### 2.3 Network and retrieval

- Outbound URL policy and CORS controls constrain supported retrieval paths.
- Retrieval success does not establish source truth or claim support.
- Rejected evidence candidates must not enter the admitted evidence prompt or user-facing admitted-source lineage.
- Exact web-search and provider behavior depends on deployment configuration.

### 2.4 Audit and decision governance

- Audit payloads are sanitized before persistence/export where the relevant path is enabled.
- SHA-256 hash-chain and Merkle-related mechanisms provide integrity/tamper evidence for recorded data.
- Hash validity does not prove stage execution, evidence truth, semantic support, or answer correctness.
- Human approval remains a separate governance boundary; model confidence cannot replace authorization.

## 3. Cryptographic integrity boundary

| Subsystem | Current description | Explicit limitation |
|---|---|---|
| Token verification | Firebase identity verification and server-side ownership checks | Depends on deployment configuration and exact endpoint path |
| Audit integrity | SHA-256 event/hash-chain and Merkle-related mechanisms | Not WORM storage, trusted timestamping, or proof of process correctness |
| Report verification | Canonical content/hash checks where implemented | Integrity does not establish factual truth or independent certification |

## 4. Verification checkpoint status

| Area | Status | Boundary |
|---|---|---|
| Authentication / ownership | Implemented with regression coverage | Deployment-specific tests remain required |
| Context isolation | PARTIAL / NOT FULLY ASSESSED | Do not claim zero contamination; end-to-end matrix remains open |
| Persistent document retrieval | Explicit opt-in added | Must validate real user/workspace/session boundaries |
| Evidence relevance | Lexical admission gate with regression tests | Not semantic verification |
| Rejected evidence exclusion | Covered by current regression suite | Add end-to-end prompt and UI assertions with real files |
| Audit integrity | Hash-chain and sanitization mechanisms present | Not WORM and not proof of stage operation |
| Human authority | Separate approval/governance boundary | Verify PENDING, REJECTED, and authorized approval end-to-end |

## 5. Retired / historical security surfaces

Legacy Instagram/X OAuth and autonomous social-publishing runtime were removed in an earlier reduction pass. Historical Firestore collections/rules remain migration-sensitive data surfaces and do not prove that a publishing runtime is active.

## 6. Required follow-up tests

- Cross-user and cross-workspace read/write denial
- Cross-session and fresh-session isolation
- Orphan and mismatched attachment quarantine
- Real TXT, PDF, DOCX, spreadsheet, and image ingestion
- Relevant, irrelevant, partial, conflicting, and absent evidence
- Rejected candidate exclusion from prompt evidence and user-facing sources
- Audit hash verification separate from process and epistemic validity
- Human approval state enforcement

## 7. Security disclosure

No ISO/IEC 42001 certification, NIST AI RMF conformity assessment, WORM immutability, RFC 3161 trusted timestamp, or independent third-party security certification is claimed by this self-assessment.
