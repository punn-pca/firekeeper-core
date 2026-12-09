# Temporary Cloudflare API bridge

This Worker is a temporary same-origin bridge, not a replacement backend.

## Request flow

- Browser calls `https://firekeeper.site/api/*`.
- Cloudflare Worker forwards the original method, path, query string, body, and authorization headers to the configured legacy Express origin.
- The existing Express service remains authoritative for authentication, Firebase/Firestore access, governance, provider calls, and streaming.
- Non-API frontend files are served from `dist/client` by Cloudflare Static Assets.

## Required Cloudflare configuration

Set the Worker variable `BACKEND_ORIGIN` to the **existing, reachable HTTPS origin** of the legacy Express service. It must be an origin only (scheme + host), with no path, query, credentials, or trailing route.

Example format (replace with the real service host):

```text
https://your-existing-backend.example
```

Do not use `https://firekeeper.site` as the backend origin; that would proxy the Worker back to itself.

If the legacy service is no longer running or reachable, this bridge cannot restore chat by itself. Do not point it at a guessed or retired Cloud Run URL. Verify the origin with a direct `GET /healthz` request and confirm it is the intended service before setting the variable.

## Deployment safety

- This change does not deploy or shift production traffic.
- Configure the backend origin separately in the Cloudflare environment; no backend URL or credentials are committed.
- The Worker returns an explicit `503 BACKEND_ORIGIN_NOT_CONFIGURED` when the variable is absent and `502 BACKEND_UNAVAILABLE` when the upstream cannot be reached.
- Keep the legacy backend and its Firebase resources running until the bridge is verified and a separate migration is approved.
