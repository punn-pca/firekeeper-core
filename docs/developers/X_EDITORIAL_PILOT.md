# X editorial pilot: @punn_firekeeper

Only FIRE KEEPER system admins can link/unlink the approved X account or view, schedule or cancel drafts. The pilot starts with three original Thai posts adapted from *Firekeeper and the Sacred Flame*. Text only; no automated replies, media, links or posting to other accounts.

Shipping the branch does **not** activate anything. The migration, cron and enablement need a separate reviewed rollout. D1 stores queue and OAuth link data. Staging cannot send posts; a dry-run approval never turns live when flags change.

## Connect the existing X app

- X Developer Console: confidential Web App or Automated App with Read and write rights. Register the exact callback for the approved deployment. The intended production callback is `https://firekeeper.site/api/admin/x/editorial/oauth/callback`; it is not live from this draft.
- Set `X_POST_OAUTH_REDIRECT_URI` to the exact HTTPS callback on `APP_ORIGIN`. Supply valid `X_CLIENT_ID` and `X_CLIENT_SECRET` as server-only bindings. Never reuse the evidence-search bearer token.
- Set an independent, random 32-byte `X_POST_TOKEN_KEY_B64` Worker secret (base64 or base64url) for each environment. Do not share keys in chat, source control or with clients. Apply D1 migration `0014_x_editorial_queue.sql` only to the approved environment.
- Leave `X_POST_LIVE_ENABLED` off while linking. An admin opens the X section, connects on X and returns to FIRE KEEPER. The app validates the exact handle against the authenticated X identity and stores the account ID plus an encrypted refresh token. It never stores the access token. Grant only `tweet.read tweet.write users.read offline.access`; no DMs or follows. Ensure deployment request logging does not retain OAuth callback queries.
- Before live posting, review API credits, X Automation Rules and any account labeling obligations. Enable `X_POST_QUEUE_ENABLED`, `X_POST_LIVE_ENABLED`, explicit `DEPLOYMENT_ENV=production` and the separate quarter-hour Worker schedule only after authorization. Existing Wrangler config and deployment guards are intentionally unchanged in this draft.
- An admin approves each exact dated slot after the link is verified. To stop locally, disconnect or cancel pending jobs and disable live publishing. To revoke the grant at X, remove the app under Connected apps. A post already in flight may still complete.

The scheduled Worker claims one job atomically, rotates the refresh token when X returns one, and verifies the X account ID and handle before every send. It records only a post ID and sanitized result. Ambiguous outcomes are not retried and need manual reconciliation. No publishing takes place outside the approved 15-minute slot.

Run `node --import tsx scripts/testXEditorialPilot.ts` for synthetic admin sessions, SQLite queue storage and mocked X OAuth/API responses. No live calls or real credentials.
