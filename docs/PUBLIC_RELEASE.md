# FIRE KEEPER — Public Release & Security Boundary Specification v1.0

**Date:** 30 November 2026  
**Product qualification:** Working AI Governance MVP — not a proven enterprise AI governance platform  
**Repository status:** Source-available under Business Source License 1.1 (BSL 1.1); not an Open Source license. See LICENSE and NOTICE for exact terms.

## 1. Overview

This document defines the public release boundary and the claims that may be made about FIRE KEEPER Core.

FIRE KEEPER is a Model-Agnostic AI Governance & Decision Intelligence Workspace. It helps structure AI-assisted analysis while preserving human decision authority. It does not guarantee correctness, provide independent certification, or replace expert review.

The v1.0 target operating model has five responsibilities: Intent & Scope, Evidence & Context, Competing Hypotheses, Risk & Options, and Human Boundary. The dedicated Competing Hypotheses runtime stage is currently a STUB when requested; any alternatives in the answer are direct LLM-generated text, not independently compared. This is a target scope, not a claim that all five responsibilities are independently runtime-verified. Legacy 12-stage identifiers and older taxonomy labels may remain for compatibility and historical reference.

## 2. Public and excluded assets

The repository includes application source, documentation, public UI assets, governance and evidence models, and regression tests. Secrets, production credentials, private user data, service-account keys, and runtime-generated private state must not be committed.

## 3. Product and capability boundary

Allowed v1.0 claims:

- Six active user-facing labels: [FACT], [USER_CLAIM], [UNKNOWN], [INFERENCE], [RISK], [TRADE_OFF].
- Request-scoped current-turn attachments.
- Explicit opt-in before persistent document-library retrieval.
- Conservative lexical evidence relevance filtering, not semantic verification.
- Decision Record and SHA-256 integrity metadata within the deployed runtime boundary.
- Human decision authority; recommendation is not approval.

Do not claim as verified v1.0 capabilities:

- Twelve-stage or five-stage independently proven runtime execution.
- Bayesian posterior or empirical confidence calibration.
- Full ACH / MECE, Admiralty A–F, or full relationship DAG.
- Zero contamination or absolute session isolation without exact end-to-end tests.
- Enterprise readiness, certification, WORM immutability, or trusted timestamping without separate evidence.

See [FIREKEEPER_V1_PUBLIC_CLAIMS.md](FIREKEEPER_V1_PUBLIC_CLAIMS.md).

## 4. Evidence and retrieval boundary

- Retrieved content is not automatically verified.
- The relevance filter is lexical; admission does not prove semantic entailment or factual truth.
- Rejected candidates must not enter the admitted evidence set or appear as supporting sources.
- Persistent document-library retrieval requires explicit user intent.
- Cross-user, cross-workspace, cross-session, and orphan-attachment isolation remain subject to dedicated end-to-end validation.

## 5. Security and credentials

Secrets must be injected through deployment configuration or managed secret stores. Do not place API keys, passwords, tokens, private keys, or personal user data in source files, examples, or documentation. Provider selection and enabled credentials depend on the deployment configuration; this document does not declare a universal default provider.

Hosted identity, authorization, ownership checks, and Firestore rules are part of the security boundary. Their existence does not remove the need for scope-specific isolation tests.

## 6. Integrity, process, and verification

SHA-256 hash chains and Merkle-related mechanisms can provide tamper-evident integrity checks over recorded data. They do not prove that a stage performed its intended operation, that evidence is true, or that the answer is correct. This is not storage-enforced WORM or trusted timestamping.

Implementation, verification, and certification are separate states:

IMPLEMENTED ≠ VERIFIED ≠ CERTIFIED

A verification claim must name its exact scope, method, and supporting tests. A successful CI run does not prove every production behavior or establish certification.

## 7. Standards references

ISO/IEC 42001, NIST AI RMF, NIST CSF, and other frameworks may be used as design references. Such references are not third-party compliance or certification.

## 8. Release gates

Before describing the product as production-proven, retain end-to-end evidence for real document ingestion, relevance and conflict cases, rejected-evidence exclusion, user/workspace/session isolation, stage attestation, measured trace timing, human approval states, and full regression/build/type-check results.

## 9. Canonical documents

- [v1.0 scope](FIREKEEPER_V1_SCOPE.md)
- [public claims boundary](FIREKEEPER_V1_PUBLIC_CLAIMS.md)
- [product specification](FIRE_KEEPER_SPEC.md)
- [architecture](ARCHITECTURE.md)
- [evidence model](EVIDENCE_MODEL.md)
- [governance](GOVERNANCE.md)
