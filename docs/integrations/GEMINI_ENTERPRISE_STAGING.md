# FIRE KEEPER Staging — Gemini Enterprise A2A

This configuration is intentionally isolated from the production Worker.

## Isolation

- Worker name: `firekeeper-core-staging`
- Wrangler config: `wrangler.staging.jsonc`
- D1 database name: `firekeeper-core-staging-db`
- Production `wrangler.jsonc` and production D1 database ID are not referenced.
- No deployment, secret write, D1 migration, or Gemini Enterprise registration is performed by this change.

## Required setup

1. In the intended Cloudflare account, verify that the supplied D1 ID `afb101fe-abe7-4392-9aac-69a4e0724be0` belongs to the dedicated database named `firekeeper-core-staging-db`. Confirm the ID and name against Cloudflare before any remote operation. If it does not match, create a dedicated Staging D1 database and update the config with its actual ID. Never use the Production D1 ID.
2. Review both migration files (`migrations/0001_init.sql` and `migrations/0002_gemini_enterprise_analyses.sql`). They create the initial application schema and the A2A analysis table. After confirming the database identity, apply them to the Staging database only:
   `npm run cf:db:migrate:staging:remote`
3. Determine the exact HTTPS origin for the Staging Worker (the `workers.dev` hostname assigned to this account, or a dedicated Staging hostname) and set it as `vars.APP_ORIGIN` in `wrangler.staging.jsonc`. Run `npm run validate:staging-config` again. Do not use `https://firekeeper.site` as the Staging origin.
4. Leave `ADMIN_EMAILS` and `ADMIN_UID` unset for the first deploy. Registration does not verify ownership of an email address, so do not grant Staging admin access by email.
5. Deploy the isolated Worker only with `npm run cf:deploy:staging`. Verify `/healthz`, the Staging D1 binding, and that Gemini requests fail closed until configured. Do not add Production secrets.
6. Have the operator register a dedicated Staging account through `POST /api/auth/register` and sign in on the Staging origin. Verify the account UID via `GET /api/auth/me` on that authenticated session; do not infer the UID from an email lookup alone. Configure `ADMIN_UID` on the Staging Worker only with that verified UID, leave `ADMIN_EMAILS` unset, then verify the authenticated session now has the admin role. Workspace routes treat that role as Enterprise entitlement.
7. Sign in as that Staging account and create a workspace through `POST /api/workspaces`. Use the returned workspace ID for `GEMINI_ENTERPRISE_WORKSPACE_ID`. The A2A gateway resolves the workspace owner from D1 and requires that owner to be a valid registered account.
8. Configure Staging-only Worker secrets:
   - `DEEPSEEK_API_KEY` (or another provider key supported by the configured provider)
   - `GEMINI_ENTERPRISE_OAUTH_CLIENT_ID`
   - `GEMINI_ENTERPRISE_OAUTH_SUBJECT`
   - `GEMINI_ENTERPRISE_OAUTH_REQUIRED_SCOPES`
   - `GEMINI_ENTERPRISE_WORKSPACE_ID`

Do not use Production config, admin allowlists, secrets, user records, or workspace IDs for these steps. Do not copy Production account data into Staging.

## A2A endpoint checks after deployment

- Agent Card: `GET /api/integrations/gemini-enterprise/a2a/v1/card`
- Synchronous message: `POST /api/integrations/gemini-enterprise/a2a/v1/message:send`
- Streaming is not implemented (returns HTTP 501).
- Async/task lifecycle is not implemented (returns HTTP 501).
- Authentication must fail closed for missing or invalid OAuth configuration.
- Confirm audit persistence, idempotent replay, and `executionAuthorized: false`.
- Human approval remains external; FIRE KEEPER does not approve or execute decisions.

## Stop conditions

Do not apply migrations or deploy until the D1 ID is confirmed to identify the dedicated Staging database and the migrations have been reviewed. Do not test A2A until the Staging admin account, workspace owner, OAuth settings, and provider secret are configured and verified. Do not register the Agent Card in Gemini Enterprise until the deployed Staging endpoint and OAuth audience/subject have been tested.
