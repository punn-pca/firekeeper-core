# Cloudflare-only runtime migration

## Objective

Cloudflare Workers (Hono + D1) is the canonical deployed runtime. Express/Firebase
is retained temporarily for regression and compatibility work, not an alternative
production deployment. Do not turn a repository migration into a production
deployment until the owner has approved the release.

## P0: Correct governance discrepancies

- [x] Both text-inspection endpoints report tag counts only; no compliance,
  epistemic correctness, calibration or numeric confidence is inferred.
- [x] Worker decision audit validates the shared Decision Object, enforces the
  account policy, requires a matching stored approval where required, binds the
  validated decision hash, and never labels schema validation as evidence verification.
- [x] Worker reservation admits completed plus in-flight daily usage via a
  single conditional D1 write, with owner-bound idempotency. Failed requests
  remain retryable (existing Worker semantics). Count completion before
  releasing the reservation.
- [ ] CI and staging acceptance on real D1/Workers; no production deployment
  implied by this change. Test concurrency and recovery at UTC date rollover.

## P1: Runtime consolidation (after P0 acceptance)

1. Inventory all Express-only routes: n8n integration, Flood AI Lab,
   contextual search, and test-only auth. Decide explicitly whether each is
   required, migrated, or retired; don't silently remove a supported workflow.
2. Port required governance controls from server.ts into Worker services using
   a shared contract. Verify API response/stream contracts and data isolation
   before replacing the legacy runtime.
3. Port Express-specific regression tests to actual Worker/D1 runtime tests,
   including auth, quota, claim/evidence, billing and approval boundaries.
4. Make Wrangler development and Worker build the default; retain legacy
   commands under explicit legacy aliases only until the gates pass.

   Implemented in P1: `npm run dev` applies local D1 migrations and starts Wrangler;
   `npm run build` bundles the Worker in dry-run mode; `npm start` serves the local
   Worker. CI runs `test:worker-http` on workerd with an isolated disposable D1
   database. Existing Express HTTP and full regressions remain explicit parity
   gates until retirement. Neither the dry run nor local test deploys.
   P1 governance extraction: claim verification and normalized restricted-topic matching now live in runtime-neutral `src/shared/governance`. Worker HTTP and Gemini/A2A reject prohibited text before model execution and before publication; context compression enforces the same topic/provider/entitlement controls. Local smoke tests cover prohibited question/history/summary/attachment and compression; mock-transport tests cover rejected model output. Hydrated prohibited context fails closed rather than silently dropping it. Lexical matching is not semantic detection or OCR; image content is not independently checked by this rule. Legacy exports remain for compatibility.

5. Android active entry point now uses the hosted Cloudflare web app exclusively; disable file-origin navigation and native report export from legacy bundled pages. The hosted path uses D1 email/guest identity. A regenerated APK and device acceptance (sign-in, session isolation, attachments, report export and external links) are still required before removing old generated assets and native Firebase code.

### Legacy-only route inventory

| Surface | Current status | Retirement decision |
|---|---|---|
| Express test auth | Development test only | Replace by local D1 fixtures |
| n8n governance gateway | Native Worker/D1 gateway, migration 0009, disabled by default | Update n8n workflows for immutable proposal + one-time grant; staging acceptance and explicit activation required |
| Flood AI API | All five routes now have native Worker adapters, additive migration 0010, disabled by default | Validate provider agreements, live payload schemas and model output in staging before explicit activation; article publication from Flood Lab is paused pending a dedicated evidence + human approval workflow |
| Contextual search resolver API | Worker compatibility endpoint and web-stream integration use shared deterministic resolver | Preserve existing member/BYOK gate for direct API; test ambiguity, external search scope, policy and web-off |
| Firebase native mobile auth | Active WebView now hosted-only; legacy files, Firebase dependencies and checked-in APK assets remain | Rebuild APK, confirm D1 login/session and native export on device before removing old files |
| Cloud Run build configuration | Legacy deployment path retained | Disable old triggers before deleting configuration |

The table is an engineering inventory, not evidence those capabilities are
active in production. Worker contextual search uses recent user-authored entity hints only, does not send whole conversation history to retrieval providers, and does not use the legacy optional LLM resolver. Ambiguous external follow-ups clarify without model calls or quota reservation; attachment turns continue without external search. This is heuristic reference resolution, not verified entity identification or a guarantee of date-filtered search results. The owner chooses retirement for optional integrations.

## P2: Retirement gate

- [ ] Worker-only development/build/CI and staging pass the equivalent
  regression suite without server.ts, Express or Firebase runtime.
- [ ] Required legacy API contracts migrated or explicitly retired; n8n and Flood Lab implementations now exist but workflow/provider compatibility, retention, staging and activation remain open.
- [ ] Existing production D1 data, audit history, sessions, and entitlements
  preserved; backup and rollback documented and tested.
- [ ] All users of the legacy runtime confirmed retired; owner approves
  decommission.
- [ ] Remove server.ts, unused server-only modules, Firebase/Express/Cloud Run
  dependencies and deployment files only after those gates. Update README,
  diagrams, CI and license/SBOM. Do not delete historical data.

P0 required no D1 migration. P1 n8n adds migration 0009 only; apply to isolated local/staging D1 before acceptance. Production migration and gateway activation require owner approval. The Worker gateway is scoped to a configured D1 workspace; prior Firebase approvers and grants are not carried over. Existing audit records are left unchanged; historical labels must not be mistaken for verified evidence.

### Flood Lab staging acceptance (migration 0010)

- Explicit opt-in: `FLOOD_LAB_ENABLED=true`. For weather configure `FLOOD_WEATHER_MODE=commercial` and the secret `OPEN_METEO_API_KEY` when commercial service is licensed, or `noncommercial` only for an agreed non-commercial test. See https://open-meteo.com/en/pricing and https://open-meteo.com/en/terms. Data licensing is separate from API access terms. No provider keys embedded in URLs returned to users or logs.
- Apply migration 0010 to isolated D1 only. Snapshot ownership and kind are checked on every hydration; default one-hour validity and ten-minute location selection; expired rows cleaned opportunistically, not guaranteed physical deletion within TTL. Retrieval budget is 30 requests/account/UTC day (engineering guard, not a provider quota). Analyze/follow-up share the regular D1 reservation, account policy, model publication gate and audit/usage.
- Weather search returns candidate choices for ambiguous Thai locations. Null precipitation remains unknown. Daily totals refer to a specific local calendar date, not the next 24 h. Model forecasts and limited RID samples are not confirmed measurements, and no risk classification is generated from arbitrary rain thresholds.
- Live web excerpts remain unverified and distinct from static reference links; no satellite image is fetched. RID rows are limited, may be incomplete/unrecognized, and are not matched to the selected watershed. The actual upstream schema, access terms, freshness, units, commercial host, failure behavior and model response must be checked in staging. AI output remains advisory; claim review is not independent hydrological verification.
- In the Flood UI, publication directly to the public blog is paused (the generic admin article APIs are otherwise unchanged). Restore only after defining approved report provenance, human verification and binding approval to the exact published article.
- Mock provider fixture tests and isolated workerd D1 auth, ownership, expiry and invalid payload checks do not call real external providers. Before enabling the feature, test successful model/audit/follow-up with real staging credentials, rate limit at rollover, concurrent usage, retention cleanup and browser interactions.
- Do not enable the public feature or apply staging/production migrations as part of this source change.
