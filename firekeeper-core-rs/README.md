# FIREKEEPER Rust Core

Initial Rust boundary for deterministic governance logic.

## Scope

This crate owns rules that must not depend on an LLM:

- evidence relation semantics
- claim verification state
- independent corroboration
- conflict detection

LLM output may propose claims, evidence links, or verification metadata, but it does not decide the final verification status.

TypeScript remains the application/runtime layer during incremental migration.

The first acceptance gate for this module is cargo test.
