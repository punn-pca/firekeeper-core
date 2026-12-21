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
 
- The local Worker HTTP smoke test uses synthetic geocoding, weather and model responses; all outbound HTTP is fixture-only. It exercises non-admin and cross-admin denial, real local D1 weather/report persistence, citation evidence and follow-up linkage. This does not validate real provider compatibility, station M.7 actual observations, or official warnings. Reports use Open-Meteo model forecasts and optional RID samples; they do not ingest M.7 observed readings or verified official warning feeds. Web-search results and official links are not verified advisories. Site administrators must consult authoritative readings and notices before any real-world decision.
- Keep production disabled pending separate launch approval, latest migration-ledger verification (0010 on the intended D1), approved commercial weather API access and dedicated model budget/secrets, followed by a scoped staging report/follow-up with licensed providers. Do not reuse a closed non-commercial test window or call the non-commercial API from the monetized production site. 

- Flood Lab is restricted to authenticated FIRE KEEPER site administrators. Workspace membership and paid plans do not grant access. Both the menu/direct page and every Worker API route enforce this boundary.

- Explicit opt-in: `FLOOD_LAB_ENABLED=true`. For weather configure `FLOOD_WEATHER_MODE=commercial` and the secret `OPEN_METEO_API_KEY` when commercial service is licensed, or `noncommercial` only for an agreed non-commercial test. See https://open-meteo.com/en/pricing and https://open-meteo.com/en/terms. Data licensing is separate from API access terms. No provider keys embedded in URLs returned to users or logs.
- Apply migration 0010 to isolated D1 only. Snapshot ownership and kind are checked on every hydration; default one-hour validity and ten-minute location selection; expired rows cleaned opportunistically, not guaranteed physical deletion within TTL. Retrieval budget is 30 requests/account/UTC day (engineering guard, not a provider quota). Analyze/follow-up share the regular D1 reservation, account policy, model publication gate and audit/usage.
- Weather search returns candidate choices for ambiguous Thai locations. Null precipitation remains unknown. Daily totals refer to a specific local calendar date, not the next 24 h. Model forecasts and limited RID samples are not confirmed measurements, and no risk classification is generated from arbitrary rain thresholds.
- Live web excerpts remain unverified and distinct from static reference links; no satellite image is fetched. RID rows are limited, may be incomplete/unrecognized, and are not matched to the selected watershed. The actual upstream schema, access terms, freshness, units, commercial host, failure behavior and model response must be checked in staging. AI output remains advisory; claim review is not independent hydrological verification.
- In the Flood UI, publication directly to the public blog is paused (the generic admin article APIs are otherwise unchanged). Restore only after defining approved report provenance, human verification and binding approval to the exact published article.
- Mock provider fixture tests and isolated workerd D1 auth, ownership, expiry and invalid payload checks do not call real external providers. Before enabling the feature, test successful model/audit/follow-up with real staging credentials, rate limit at rollover, concurrent usage, retention cleanup and browser interactions.
- Do not enable the public feature or apply staging/production migrations as part of this source change.

## P2-A: Rehearsal and staging isolation (no decommission)

- `test:route-inventory` compares literal Express API registrations (including the external n8n route registration) with actual Hono route registrations. `POST /api/test/create-user-token` is intentionally retired and must return 404. Route matching does not prove schema, behavioral, security or operational parity.
- `test:retirement-rehearsal` is a Linux CI test using the committed Git archive, a new temporary checkout, a reduced lockfile and fresh npm install (prefer cache; fetch missing public npm artifacts). It removes `server.ts`, `src/server/`, the legacy Dockerfile/config and selected Express/Firebase/Firestore packages only inside that temporary directory, then typechecks the Worker/frontend, builds, and runs local workerd/D1, shared governance, mock integrations, source/bridge and SEO tests. This is not removal from the repository, full legacy test parity, actual APK validation, or a production cutover.
- Explicit `wrangler.staging.jsonc` targets the existing **firekeeper-core-staging** Worker / **firekeeper-core-staging-db** (verified Cloudflare API on 2026-12-20). Separate asset output, noindex HTML/robots, Worker response header, no production custom routes, no shared storage declarations, disabled n8n/Flood. Noindex is not access control. The existing workers.dev URL is enabled; Cloudflare Access, credential isolation and staging content must be reviewed before deployment. Do not use production Stripe keys, customer data or provider secrets for staging testing.
- Read-only Cloudflare D1 migration history on 2026-12-20 confirmed staging has 0001–0007 applied. 0008–0011 are pending relative to this branch. Production ledger reported 0001 and 0003–0008; 0002 is still deferred, and 0009–0011 are not recorded there. The unapplied billing migration was renumbered to 0011 to keep the n8n and Flood sequences unique. This is a migration ledger check, not a guarantee of actual schema or live feature behavior. Do not assume feature tables exist until applied and checked. No cloud resource or database was changed.
- `npm run build:staging` is non-deploying; CI checks separate assets and noindex. `cf:deploy:staging` and `cf:db:migrate:staging:remote` are deliberately guarded by the exact Worker/database pairing and a verified `staging/*` branch. Production deploy and remote migration require verified main. Guard rejects copied production IDs, routes, shared storage, remote local bindings and enabled optional gateways. These are repository guards, not account IAM; obtain explicit owner approval, review credentials/access and prepare rollback before any remote command. To activate optional gateways, first review a dedicated staging configuration change.
- **Billing release acceptance:** the Worker now validates Checkout identity, price and quantity, stores and orders handled events, and reconciles renewals against the latest Stripe invoice. Signed synthetic events against isolated SQLite cover duplicate delivery, stale cancellation, active subscription with an attempted open invoice, recovery, and later stale/unrelated failure. Staging rejects missing, unrecognized or live Stripe keys before any payment route looks up a session or calls Stripe, and accepts signed webhooks only when their event explicitly identifies test mode. Stripe Sandbox acceptance still requires isolated credentials with read access to invoices, products/prices and subscriptions as used by the integration. Use the actual configured staging webhook endpoint and test account only; confirm Checkout, recovery, cancellation, and unchanged account ownership. Do not use live mode or change production entitlements.
- Preserve original data and code until acceptance. Before any migration/cutover, record current Worker deploy version and exact D1 migration ledger, verify D1 backup/Time Travel availability, make a tested isolated restore/export plan (not a restore over production), test existing account sessions, historical audits, entitlements and rollback compatibility. A Worker code rollback does not undo D1 writes/migrations. Require owner approval before switching code, remote migrations, or deleting legacy resources. Android device/APK acceptance, n8n workflow acceptance and live Flood providers remain separate gates.

- Worker API now rejects arbitrary cross-origin requests, including unrelated workers.dev origins; exact app/same-origin and local loopback development remain allowed. The isolated HTTP smoke test covers the refusal and local preflight.

### Remote migration and acceptance handoff

- Read-only preflight: `npm run cf:db:pending:staging:remote` (verified staging branch) or `npm run cf:db:pending:remote` (verified main). Both query the existing ledger without initializing it. Apply scripts require every approved SQL filename as a separate argument after `--`, reject any difference from the observed pending set and verify the ledger again after apply. Do not use plain Wrangler bulk apply as a workaround.
- **Production bulk apply is deliberately blocked while 0002 is pending.** Approval for 0009–0011 does not approve 0002. Establish and rehearse a separately approved selective-migration and rollback plan; do not fake an applied ledger row. Production's automatic main deploy must not race the schema rollout: verify the approved schema on the intended database before enabling that code. The deploy scripts refuse to replace either Worker if a required migration is absent or the read-only ledger query fails. The build token must have read access to the target D1. This is a safety stop, not permission to merge into an auto-deploying main before the prerequisite is resolved.
- For remote staging first confirm access restrictions and separate sandbox/provider secrets; keep optional gateways off by default. Complete live PDF/OCR and Flood provider acceptance on non-sensitive fixtures before enabling them. For recovery, restore/export to an isolated D1 target and check known synthetic account, chat, audit, and entitlement state; never restore over Production during rehearsal.
- For Android, rebuild and sign the hosted-only APK, test an in-place upgrade from the published APK, then cold-start the app. Confirm server-saved member history after signing into the same account; do not promise local drafts, guest state or BYOK secrets migrate between the old file origin and HTTPS. Validate native HTML save, Bayesian Proof and light/dark header, zoom and composer on an Android device before publishing.

### Production cutover with 0002 deferred (requires separate owner approval)

1. Finish Sandbox acceptance on the isolated Staging Worker first. Keep all public feature flags off until individually accepted. Restrict the staging app to testers; a dedicated Stripe webhook endpoint must accept Stripe's HTTPS POST without a browser-login redirect while still enforcing the signature and explicit test event mode. Never reuse a live key, price or webhook signing secret.
2. Before touching Production, record its deployed version and read-only D1 ledger, verify backups and the isolated recovery plan, confirm the build command is `npm run cf:deploy`, and verify that the build identity can run the migration-ledger SELECT using D1 Read. Do not add D1 Write to the build token just to check the ledger. Confirm the on-call owner, low-traffic window and rollback conditions.
3. Rehearse a separate, uncommitted Wrangler configuration pointing at a temporary directory with only the approved original files `0009_n8n_governance_gateway.sql`, `0010_flood_snapshots.sql`, and `0011_billing_webhook_integrity.sql`, with unchanged basenames/content and the default ledger. Verify the target ID and repeat the rehearsal against a disposable copy with a Production-like ledger (0001 and 0003–0008). Cloudflare supports a config-scoped [migrations directory](https://developers.cloudflare.com/d1/reference/migrations/). Do not modify the tracked main config, move 0002, or manufacture a ledger entry. The standard full-directory remote apply must remain blocked.
4. Once that selective plan is explicitly approved, an authorized operator applies only those reviewed additive files while the old Worker still serves. Capture the actual D1 result and re-read the ledger and feature schema. Stop if any migration was partially applied, 0002 appears, or existing chat, audit or billing health changes. Do not assume schema changes have zero latency.
5. Only then merge the exact CI-green PR head and monitor the automatic build. The normal production deploy wrapper must still verify required migrations. Confirm health, account-owned history and non-mutating billing checks. Keep the prior Worker version ready for code rollback; that rollback does not reverse D1 migrations, so any data recovery is a separate owner-reviewed operation.
