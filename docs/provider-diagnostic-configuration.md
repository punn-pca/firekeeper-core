# Hosted model connection checks

Model connection diagnostics are available to signed-in accounts with BYOK entitlement and must also pass server-side account policy. The provider check uses the key supplied for that check, never a Firekeeper-hosted credential. An Ollama status check can be keyless. The two checks share a short per-account allowance; this does not decrement analysis allowances. Diagnostics do not publish analysis records.

## Deployment sequence

1. Apply and verify D1 migration `0015_provider_diagnostics_rate_limit.sql` in each target environment **before** enabling this Worker version there. A missing/unavailable allowance table makes connection checks return service-unavailable without outbound work. Hosted analysis itself does not use this table.
2. Default provider origins and operator-managed `DEEPSEEK_BASE_URL` / `OLLAMA_BASE_URL` must be public HTTPS endpoints on the standard port, without URL credentials, query, or fragment. Hosted inference keeps using the operator-configured endpoint. Verify existing values conform before deployment.
3. For optional customer-managed providers, set `LLM_CUSTOM_ENDPOINT_ORIGINS` to a comma-separated list of independently verified exact HTTPS origins where the service operator can establish DNS and endpoint ownership. Do not accept unreviewed names or wildcard entries. Paths do not belong in the origin setting. Account policy must separately allow the selected provider and custom endpoints. Unless the provider is Ollama, a customer-managed endpoint always requires that account's own API key. If the list is absent, customer-managed endpoints are disabled.
4. Test a permitted provider and a trusted Ollama endpoint in staging, then verify that accounts without the feature cannot perform connection checks. All provider requests disable automatic redirects and reject non-success responses, including redirects. Configure the final provider base URL rather than an HTTP or redirection entrypoint.

A Worker does not connect directly to a model running only on someone's device or private network. Do not add private/local addresses to this setting. A separate supported local integration is required for on-device-only services.
