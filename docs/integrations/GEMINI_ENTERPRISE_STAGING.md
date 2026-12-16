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
3. Apply migrations to the staging database only, after reviewing the migration set:
   `npx wrangler d1 migrations apply firekeeper-core-staging-db --remote --config wrangler.staging.jsonc`
4. Configure Staging-only Worker secrets:
   - `DEEPSEEK_API_KEY` (or another provider key supported by the configured provider)
   - `GEMINI_ENTERPRISE_OAUTH_CLIENT_ID`
   - `GEMINI_ENTERPRISE_OAUTH_SUBJECT`
   - `GEMINI_ENTERPRISE_OAUTH_REQUIRED_SCOPES`
   - `GEMINI_ENTERPRISE_WORKSPACE_ID`
5. Ensure the configured workspace ID exists in the staging D1 database and belongs to a valid staging FIRE KEEPER account.
6. Deploy only with:
   `npm run build:client && npx wrangler deploy --config wrangler.staging.jsonc`

Do not use the production config or production secrets for these steps.

## A2A endpoint checks after deployment

- Agent Card: `GET /api/integrations/gemini-enterprise/a2a/v1/card`
- Synchronous message: `POST /api/integrations/gemini-enterprise/a2a/v1/message:send`
- Streaming is not implemented (returns HTTP 501).
- Async/task lifecycle is not implemented (returns HTTP 501).
- Authentication must fail closed for missing or invalid OAuth configuration.
- Confirm audit persistence, idempotent replay, and `executionAuthorized: false`.
- Human approval remains external; FIRE KEEPER does not approve or execute decisions.

## Stop conditions

Do not deploy until the D1 ID is replaced, migrations have been reviewed and applied to the staging database, secrets are configured, and the staging workspace owner is verified. Do not register the Agent Card in Gemini Enterprise until the deployed Staging endpoint and OAuth audience/subject have been tested.
