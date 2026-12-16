# FIRE KEEPER Staging — Gemini Enterprise A2A

This configuration is intentionally isolated from the production Worker.

## Isolation

- Worker name: `firekeeper-core-staging`
- Wrangler config: `wrangler.staging.jsonc`
- D1 database name: `firekeeper-core-staging-db`
- Production `wrangler.jsonc` and production D1 database ID are not referenced.
- No deployment, secret write, D1 migration, or Gemini Enterprise registration is performed by this change.

## Required setup before deployment

1. Create a dedicated Cloudflare D1 database named `firekeeper-core-staging-db`.
2. Replace `REPLACE_WITH_STAGING_D1_DATABASE_ID` in `wrangler.staging.jsonc` with that database's ID.
3. Review both migration files (`migrations/0001_init.sql` and `migrations/0002_gemini_enterprise_analyses.sql`). They create the initial application schema and the A2A analysis table; apply them to the new Staging database only:
   `npx wrangler d1 migrations apply firekeeper-core-staging-db --remote --config wrangler.staging.jsonc`
4. Configure the Staging Worker variable `ADMIN_EMAILS` with the email address reserved for the Staging test administrator. Do not reuse a Production admin identity unless explicitly intended.
5. Deploy only with:
   `npm run build:client && npx wrangler deploy --config wrangler.staging.jsonc`
6. Register the dedicated Staging test account through `POST /api/auth/register` on the Staging origin. Because `ADMIN_EMAILS` is server-configured, this account receives the admin role for Staging; workspace routes treat that role as Enterprise entitlement.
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

Do not deploy until the D1 ID is replaced and migrations have been reviewed and applied to the dedicated Staging database. Do not test A2A until the Staging admin account, workspace owner, OAuth settings, and provider secret are configured and verified. Do not register the Agent Card in Gemini Enterprise until the deployed Staging endpoint and OAuth audience/subject have been tested.
