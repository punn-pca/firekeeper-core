# Worker claim publication benchmark

The Worker Web/SSE and Gemini Enterprise A2A adapters call `preparePcaPublication` before persisting their audit and exposing the response. The shared result includes the final epistemic tags, claim matrix, semantic review metadata, uncalibrated confidence, advisory governance status and SHA-256 of the exact published response. The hash establishes text identity against the stored record, not truth or human authorization.

## Test data and metric

`scripts/fixtures/workerClaimFixtures.ts` contains 12 manually labelled **synthetic** fixed-claim/excerpt pairs: 2 directly supported and 10 not fully supported (including partial support, contradiction, unrelated or insufficient evidence, invented/missing citations, and evidence prompt injection).

- False promotion rate (FPR): negative fixtures emitted as `[FACT]` or `[EVIDENCE]` / SUPPORTED divided by all negative fixtures. This is an operational test-set metric, not a statistical confidence estimate.
- FACT label leakage: any factual claim emitted as FACT, even a supported fixture, because this gate has no independent factual verification.
- Supported acceptance rate: correctly accepted positive fixtures / positive fixtures. Prevents interpreting a reject-everything gate as successful semantic review.
- Semantic review coverage: completed valid semantic reviews / eligible linked fixtures. Missing/invented citations are not eligible.
- The benchmark uses fixed candidate claims and evaluates the **publication/verifier boundary**, not free-form generation accuracy or model calibration. It does not test all claim forms, domains or languages. Fixture results cannot establish production FPR.

## Deterministic CI run

```sh
npm run test:worker-claim-benchmark
```

This exercises the shared publication service and real provider protocol adapters with oracle-labelled synthetic mock API responses (no network, credentials or real models). The script tests all configured provider types, including the Anthropic and OpenAI-compatible wire formats. The output is labelled `MOCK_PROTOCOL_ORACLE`. A zero FPR here establishes regression behavior under the supplied mocks only, not real model performance. The Gemini gateway regression also exercises both actual Worker routes with one mocked retrieved source and checks audit failure blocks publication.

## Opt-in live-provider fixed-claim run

To measure actual verifier behavior, configure the selected providers explicitly in a trusted local/staging shell. Do not use production data, log or commit API keys. These calls may incur provider charges (up to 10 semantic reviews per selected provider in this fixture version).

```sh
export PCA_BENCH_PROVIDERS=openai,anthropic
export PCA_BENCH_MODEL_OPENAI='your-supported-model-id'
export PCA_BENCH_MODEL_ANTHROPIC='your-supported-model-id'
# Inject PCA_BENCH_KEY_OPENAI and PCA_BENCH_KEY_ANTHROPIC through your secret manager.
npm run test:worker-claim-benchmark -- --live
```

For another provider replace the suffix with its uppercase ID; use `PCA_BENCH_BASE_OLLAMA` or `PCA_BENCH_BASE_CUSTOM` for an explicit endpoint. The script does not fall back to deployment credentials or an alternate model. Missing explicit config produces SKIPPED, and unavailable semantic reviews remain unverified. No successfully reviewed fixtures produces NO_SUCCESSFUL_REVIEWS and no numeric FPR for that provider. Interpret FPR jointly with coverage and positive acceptance. No live provider results are asserted until the command actually runs.

## Known boundaries

A same-provider semantic verdict is not independent factual verification. Even a positive result may be wrong. The publication service cannot establish real-world truth from a retrieved excerpt, and it does not invent missing evidence, calibration, or approval. In particular, a malicious or inaccurate reviewer can still misclassify semantic entailment; live evaluation must expose that through false-support counts rather than treating a zero FACT leakage rate as accuracy.

## Public interactive walkthrough

The landing page `#evidence-demo` presents four curated Thai synthetic scenarios with local source references, a reveal/reset interaction and a downloadable demo-only Decision Record. The result is prewritten; the public page makes no model or retrieval calls. `scripts/testAdversarialEvidenceDemo.tsx` exercises all four cases against the real Worker publication gate using labelled oracle replies and checks displayed and exported status consistency, both themes, and explicit lack of independent verification or human approval. This walkthrough is not an additional live-provider benchmark.
