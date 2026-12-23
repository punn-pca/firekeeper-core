# FIRE KEEPER self-knowledge retrieval on Workers

This implementation is a deterministic retrieval layer for the existing public
FIRE KEEPER knowledge base, not a vector service. It uses the same section
parser and lexical ranker as the legacy Node service, with targeted section
selection for identity, stages, evidence, tags and human approval. The Worker
does not import the Node filesystem loader or request an external embedding
model.

The bundled sources are pinned to a Git commit and exact line ranges. Each
selected excerpt enters both the model's context and the shared claim
publication gate under its own ID. Sources are design/first-party documentation,
not independent or live verification. Uncited excerpts remain separate from
claim-linked evidence. The old knowledge file's obsolete Normal-mode section
and superseded stage order are excluded; the canonical stage order comes from
FIRE_KEEPER_SPEC.md and the full 16-tag vocabulary from the Worker prompt source.
These references describe design/policy, not proof that every stage executed.

Clearly internal questions skip external retrieval even when the user's
web-search preference is on, without changing that preference. Mixed/external
requests retain the existing account-policy and external-search behavior.
Current-status questions are directed to the documented knowledge boundary:
without separately verified current evidence their status is unknown.

The recorded context-hydration step includes selected source IDs, count, route,
bundle SHA-256 and revision. Same-owner audit restoration projects only this
allowlisted retrieval metadata; inline Trace and offline HTML use the recorded
stage rather than running a new retrieval. Old turns do not gain fabricated
retrieval metadata.

## Maintain the bundle

After committing the updated public knowledge document or relevant canonical
references, run:

    node scripts/generateFirekeeperSystemKnowledge.mjs <full-commit-sha>

The generator verifies the pinned source text and line ranges. Commit the
resulting generated module. CI checks bundle consistency via
`node scripts/generateFirekeeperSystemKnowledge.mjs --check`.
No migration, service secret, external search credential or database is needed.
The ordinary analysis still uses the selected LLM and account quota.

## Tests

`npm run test:cloudflare-bridge` exercises retrieval, source line fidelity,
routing, metadata and offline export. `npm run test:worker-http` uses local
workerd, synthetic model responses and isolated D1 to prove the prompt contains
selected excerpts, citations link to the stored sources, and recorded Trace can
be restored. Neither test mode calls real providers.
