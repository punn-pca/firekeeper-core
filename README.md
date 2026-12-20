# FIRE KEEPER Core

**English** | [ภาษาไทย](README.th.md)

**FIRE KEEPER** is the governance and decision-intelligence layer of the **PUNN Predictive Cognitive Architecture (PCA)** — a structured AI decision-intelligence framework designed to improve reasoning validation, evidence traceability, uncertainty handling, and human oversight.

> **Core principle:** AI supports the decision. Humans retain decision authority.

---

## What is FIRE KEEPER?

FIRE KEEPER is the implementation layer for the governance concepts defined by PUNN Predictive Cognitive Architecture (PCA). It is engineered to make AI-assisted reasoning **structured, inspectable, evidence-aware, and accountable** rather than treating a large language model's raw generation as an unquestioned conclusion.

The repository contains the complete full-stack application: an interactive React workspace, a Cloudflare Workers (Hono + D1) API runtime, governance state machines, cryptographic audit logging, evidence and governance controls, and regression test suites. Some reasoning and calibration modules remain experimental or deferred; see the v1.0 scope.

---

## Executive Glossary (Simplified)

To ensure clarity for non-technical stakeholders, we define our core concepts in plain language:

- **LLM (Large Language Model)**: The "language engine" that generates and understands text.
- **PCA (Cognitive Architecture)**: The structured "thinking process" the AI follows before it answers, ensuring logic and safety.
- **Evidence**: Verified facts or data from external sources used to support a conclusion.
- **Hypothesis**: A possible explanation or answer being considered.
- **Inference**: A logical conclusion derived from evidence, rather than a directly stated fact.
- **Uncertainty**: A clear admission of what the system does not know or where data is missing.
- **Validator**: A deterministic "quality gate" that checks if the AI's answer follows required rules and structure.
- **Decision Object**: The complete "reasoning file" that contains everything the AI considered (risks, options, evidence).
- **Human Decision Gate**: A strict point in the process where the AI stops to let a human make the final call.

---

## FIRE KEEPER v1.0 Operating Model

FIRE KEEPER v1.0 is scoped around five user-facing responsibilities. This is the target operating model, not a claim that every stage is already independently production-verified. The runtime migration and release gates are tracked in [`docs/FIREKEEPER_V1_SCOPE.md`](docs/FIREKEEPER_V1_SCOPE.md).

1. **Intent & Scope** — identify the request, objective, constraints, and decision impact.
2. **Evidence & Context** — assemble request-scoped evidence with source, locator, relevance, and verification status.
3. **Competing Hypotheses** — generate 2–3 distinct alternatives only when the task genuinely requires them; otherwise mark the step not required.
4. **Risk & Options** — expose material risks, feasible options, dependencies, and trade-offs without inventing probabilities.
5. **Human Boundary** — present advice and uncertainty while preserving human decision authority and any required approval workflow.

The repository retains legacy internal PCA stage identifiers for compatibility during migration. Their presence in code or a trace does not prove that a substantive operation ran. Runtime-backed execution status is the source of truth.

### v1.0 capability boundaries

- v1.0 defines 16 canonical user-facing epistemic labels: `[FACT]`, `[EVIDENCE]`, `[USER_CLAIM]`, `[MODEL_KNOWLEDGE]`, `[UNVERIFIED]`, `[INFERENCE]`, `[HYPOTHESIS]`, `[ESTIMATE]`, `[SCENARIO]`, `[UNCERTAINTY]`, `[UNKNOWN]`, `[CONTRADICTION]`, `[ASSUMPTION]`, `[CONSTRAINT]`, `[TRADE_OFF]`, `[DECISION_GAP]`. The Worker prompt permits this same vocabulary; use a label only when it fits the claim.
- `RISK` is an analytical category, not an epistemic tag.
- Bayesian posterior/calibration claims are deferred until probability provenance and empirical calibration data exist.
- Exhaustive MECE/ACH, Admiralty A–F scoring, and full relationship DAG modeling are deferred.
- Memory is contextual only; it is not automatically treated as evidence for a decision.
- SHA-256 event chaining and decision-level integrity hashes are retained pending measured performance evidence.

**Release qualification:** Working AI Governance MVP — not a proven enterprise AI governance platform.

---
## Governance Model

FIRE KEEPER enforces an **evidence-aligned governance model** built upon a strict operational distinction:

```text
IMPLEMENTED  ≠  VERIFIED  ≠  CERTIFIED
```

A capability may exist in the codebase without having empirical verification or independent certification. The system therefore enforces explicit, inspectable capability states:

| State | Definition | System Action |
| --- | --- | --- |
| `VERIFIED` / `EMPIRICAL_VERIFIED` | Formally proven via deterministic test suites or empirical evidence | Allowed for high-confidence decisions |
| `IMPLEMENTED` | Code exists and functions, pending empirical benchmark validation | Qualified with epistemic limitation notice |
| `NOT_VERIFIED` | Heuristic evaluation only; unverified external assertions | Confidence capped; warnings displayed |
| `INSUFFICIENT_EVIDENCE` | No authoritative sources or measurable evidence found | Score evaluated as `N/A`; halts autonomous overclaims |
| `THEORETICAL` | Conceptual design or architectural proposal only | Strictly informational |

---

## Calibrated Confidence Engine

FIRE KEEPER treats uncertainty and evidence quality as mathematical first-class concerns:

- **No evidence does not become fact:** Unsupported claims remain inferences or hypotheses.
- **Plausibility is not truth:** Fluent or persuasive language is not a substitute for verified evidence.
- **Unknowns remain unknowns:** Epistemic gaps are explicitly exposed rather than filled with probabilistic guesses.

### Mathematical Scoring Formulation

When verified evidence is present, the Calibrated Confidence Engine computes an empirical score using multi-criteria weighted synthesis:

**v1.0 requirement:** without a measured basis and stated calibration, return `null` for the score and display `N/A`. Heuristic signals are not statistical probabilities.

**Cloudflare Worker publication boundary:** uncalibrated confidence is `null` / `N/A`. Retrieved citations are not independent verification; bounded LLM semantic review may label supported excerpts as `[EVIDENCE]`, never promote a model-authored claim to `[FACT]`. Unsupported, unreviewed, or unavailable evidence remains `[UNVERIFIED]`.

- **Measured basis required:** coverage, source reliability, evidence quality, relevance/directness, and applicable penalties are evaluated only within the implemented calibration boundary.
- **Conflict rule:** conflicting or unmeasured evidence can require `null` / `N/A` rather than a numeric score.
- **Target invariant:** a score must be `null` (`N/A`) when evidence is absent or unmeasured.

---

## Cryptographic Auditability & Integrity

FIRE KEEPER includes tamper-evident, audit-grade verification mechanisms:

- **Execution Trace Hash Chaining:** Every step in the decision pipeline is hashed sequentially (`eventHash = SHA256(prevHash + stepData)`).
- **Merkle Tree Root Calculation:** Computes a cryptographic Merkle root across all decision steps for verifiable batch anchoring.
- **Tamper-evident trace:** SHA-256 chaining and Merkle-root logic help detect inconsistent traces. This is not a claim of storage-enforced WORM immutability.
- **Sensitive Data Redaction:** Automated audit sanitizer strips API keys, session tokens, passwords, and PII prior to ledger persistence and export.

---

---

## Repository Status

**Status date: 30 September 2026.** Current controls include claim-to-evidence checks, self-audit, conditional recommendation, consistency checks, Decision Records, action-impact structure, sequential evidence plans, hypothesis separation, recommendation change tracking, and optional metadata-only Azure Monitor export.

- **Public repository:** FIRE KEEPER Core is publicly available and actively developed.
- **Public API boundary:** The implemented HTTP subset is documented in [`docs/developers/openapi.yaml`](docs/developers/openapi.yaml) and the [developer API reference](docs/developers/API_REFERENCE.md). Other routes remain outside this published subset.
- **License:** Current repository versions are source-available under the Business Source License 1.1 (BSL 1.1), not an Open Source license. Non-production use is permitted; production use requires a separate commercial license unless an Additional Use Grant says otherwise. See [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE). Earlier versions released under Apache License 2.0 retain their original license grant.
- **Additional Use Grant:** The current `LICENSE` says `None`; it grants no additional production use before the applicable Change Date. An organization requiring Apache 2.0 terms for this version before conversion must negotiate separate terms with the licensor. No commercial terms or price are implied by this repository.
- **Decision Object Schema:** The machine-readable schema is available at docs/developers/decision.schema.json.
- **Security audit:** Security findings and audit material are maintained in SECURITY_AUDIT.md.
- **Implementation status:** FIRE KEEPER Core is an implemented software repository containing executable application code, governance logic, decision contracts, and test suites. The public website primarily communicates architecture and product concepts; the repository contains the implementation layer.
- **Evidence boundary:** Implementation does not automatically mean VERIFIED or CERTIFIED. Capability status must remain explicitly separated according to the evidence available.

## Multi-Provider & Model Architecture

FIRE KEEPER supports unified access to global AI providers and local LLMs:

- **Google Gemini (Gen 3.x):** Powered by the native `@google/genai` SDK, supporting `gemini-3.8-flash` (default), `gemini-3.7-flash` (Hybrid Reasoning), `gemini-3.1-pro-preview` (deep reasoning), `gemini-3.1-flash-lite`, and `gemini-flash-latest`.
- **DeepSeek:** Native integration with `deepseek-chat`, `deepseek-reasoner` (R1), and `deepseek-v4-flash-vision-exp` (multimodal).
- **Ollama (Local LLM):** Run offline local models like `qwen3:4b`, `llama3.3`, or `deepseek-r1` with zero data leakage.
- **Anthropic Claude:** `claude-3-7-sonnet-20250219` and `claude-3-5-haiku`.
- **OpenAI:** `gpt-4o` and `o3-mini`.
- **OpenRouter, Groq, Mistral, Perplexity & Custom Proxies:** Flexible custom Base URL support.

---

## Data Persistence and BYOK Security

FIRE KEEPER has two distinct operating modes:
- **Offline Mode:** Conversations, memory, and settings remain on the user's device. No hosted Firestore persistence is used.
- **Hosted Mode:** Authenticated conversations, memory records, and audit logs are stored by the backend. Records receive configurable retention deadlines; see [Data Retention](docs/DATA_RETENTION.md).
- **BYOK API keys:** User-provided keys are stored in browser `localStorage`, are submitted only for the selected provider request, and are not written to Firestore or server disk. The backend removes request references and releases mutable key bindings after completion; JavaScript string memory cannot be cryptographically zeroized.
- **Full User Control:** Users can clear, replace, or rotate browser-stored keys in Chat Settings.

Do not describe Hosted Mode as “Zero-Persistence.”

---

## Project Structure

```text
firekeeper-core/
├── docs/                        # Architecture and governance specifications
│   ├── ARCHITECTURE.md          # System architecture and layer breakdown
│   ├── EVIDENCE_MODEL.md        # Epistemic states and evidence lifecycle
│   ├── FIRE_KEEPER_SPEC.md      # Detailed engineering and feature specification
│   ├── GOVERNANCE.md            # Human oversight and capability policies
│   ├── PUBLIC_RELEASE.md        # Release boundary and classification guidelines
│   └── screenshots/             # Interface and specification screenshots
├── migrations/                  # Cloudflare D1 SQLite schema migrations (0001_init.sql)
├── public/                      # Static assets, branding, and vector logos
├── scripts/                     # Automated audit, benchmark, and regression test suites
│   ├── testCloudflareBackendBridge.ts # Cloudflare Worker Auth, Guest Mode, Conversations & SoD tests
│   ├── testGovernance.ts        # Policy enforcement tests (BLOCK, REVISE, PASS)
│   ├── testConfidenceCalibration.ts # Mathematical formula and weighting tests
│   ├── testAdversarialAudit.ts  # Cryptographic trace and Merkle root tamper tests
│   └── testConversationMerge.ts # Hydration, offline sync, and race condition tests
├── src/
│   ├── components/              # React UI (Dark/Light modern workspace, Guest Mode, Audit Viewer)
│   ├── context/                 # Application and D1-synced Conversation state management
│   ├── lib/                     # Cloudflare D1 Auth client & zero-PII telemetry
│   ├── server/                  # Local Node/Express services & shared PCA governance engines
│   └── types.ts                 # TypeScript domain definitions
├── worker/                      # Production Cloudflare Workers backend (Hono + D1 + R2)
│   ├── index.ts                 # Worker entrypoint, CORS & security headers
│   ├── lib/                     # Web Crypto PBKDF2, D1/R2 queries, multi-provider LLM, X evidence, trace
│   ├── middleware/              # D1 session & isolated Guest Mode auth middleware
│   └── routes/                  # Auth, Account, Conversations, Memory, Documents, PCA Stream, Workspaces, Admin, Billing
├── server.ts                    # Temporary legacy Node/Express compatibility and regression runtime
├── wrangler.jsonc               # Cloudflare Workers, Static Assets & D1/R2 configuration
├── package.json                 # Project dependencies, scripts, and build pipeline
├── vite.config.ts               # Vite configuration with Tailwind CSS v4
├── SECURITY_AUDIT.md            # Security architecture assessment
├── WHITEPAPER.md                # Theoretical specification of PCA
└── CHANGES.md                   # Remediation and verification change log
```

---

## Run Locally

### Prerequisites

- **Node.js:** v20.0.0 or later
- **npm:** v9.0.0 or later
- **Cloudflare Wrangler (`npx wrangler`):** For Cloudflare Workers + D1 development and deployment
- **LLM API Key:** At least one provider key (`DEEPSEEK_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, or `ANTHROPIC_API_KEY`) via Cloudflare Secrets / `.dev.vars` or user BYOK in Model Settings

### 1. Installation & Cloudflare Workers Development

```bash
git clone https://github.com/punn-pca/firekeeper-core.git
cd firekeeper-core
npm install

# Apply migrations to the local D1 database and start Wrangler
npm run dev

# Deploy Worker & Static Assets to Cloudflare Production
npm run cf:deploy
```

### 2. Environment Configuration

For local Workers development, copy `.dev.vars.example` to `.dev.vars` and supply local/test provider keys. Never commit secrets.

```bash
cp .dev.vars.example .dev.vars
```

The older `.env.example` is only for the temporary Express compatibility runtime.

Key environment variables:

| Variable | Description |
| --- | --- |
| `DEEPSEEK_API_KEY` | DeepSeek API key for `deepseek-chat` and `deepseek-reasoner` models |
| `APP_ORIGIN` | Worker allowed application origin (configured in Wrangler) |
| `ADMIN_EMAILS` / `ADMIN_UID` | Optional configured D1 administrator identities |

### 3. Development Server

The default development command builds the Vite frontend, applies local D1 migrations, and starts Cloudflare Workers through Wrangler:

```bash
npm run dev
```

The application uses the local Wrangler address printed in the terminal (normally `http://localhost:8787`). It does not deploy or apply remote D1 migrations.

Express/Firebase is temporarily available only through explicit compatibility commands (`npm run dev:legacy`, `npm run build:legacy`, `npm run start:legacy`); see [Cloudflare-only migration gates](docs/CLOUDFLARE_ONLY_MIGRATION.md).

### 4. Running the Test Suite

FIRE KEEPER runs a maintained regression command spanning governance, evidence and claim controls, probability boundaries, cryptographic audit integrity, safe networking, session handling, and decision-quality extensions. As of 1 October 2026, `npm test` orchestrates 40 executable regression scripts, including the server-authoritative conversation/prompt boundary test; treat `package.json` as the authoritative, current inventory:

```bash
npm test
```

You can also run selected checks individually (examples):

```bash
# Governance policy enforcement (BLOCK, REVISE, PASS)
npx tsx scripts/testGovernance.ts

# Calibrated confidence mathematical scoring and evidence weighting
npx tsx scripts/testConfidenceCalibration.ts

# Adversarial cryptographic integrity & Merkle root audit
npx tsx scripts/testAdversarialAudit.ts

# Conversation hydration, storage deduplication & race conditions
npx tsx scripts/testConversationMerge.ts
```

### 5. Type-Check & Lint

```bash
npm run lint
```

### 6. Production Build

Builds the optimized frontend and validates the real Worker bundle with Wrangler's dry run. This does not upload a Worker or change production data.

```bash
npm run build
npm run test:worker-http
npm run start
```

`test:worker-http` runs local workerd/Miniflare with a disposable D1 database. `npm run test:retirement-rehearsal` is a Linux CI-only test on a disposable committed checkout without the selected legacy files and dependencies. `npm run build:staging` is a separate, non-deploying dry run with noindex assets and the isolated staging config. Deployment and remote migrations are separate guarded commands; see the migration checklist before use.

---

## Standards & Governance Alignment

FIRE KEEPER is designed with alignment to international AI governance and security frameworks:

- **ISO/IEC 42001:2023:** Artificial Intelligence Management System
- **NIST AI Risk Management Framework (AI RMF 1.0):** Governance, Map, Measure, Manage
- **NIST Cybersecurity Framework (CSF 2.0)**
- **Trusted timestamping:** RFC 3161 integration is not currently claimed as implemented.

> *Note: These alignments describe engineering architecture and governance principles. They do not constitute formal third-party certification.*

---

## Documentation Index

- [`README.th.md`](README.th.md) — คู่มือและภาพรวมโครงการฉบับภาษาไทย (Thai Overview)
- [`docs/`](docs/) — Cognitive Architecture & Epistemic Documentation
- [`docs/developers/`](docs/developers/) — Developer Portal, Decision Object & JSON Schema
- [`WHITEPAPER.md`](WHITEPAPER.md) — เอกสารทฤษฎีฉบับขยาย
- [`docs/FIRE_KEEPER_SPEC.md`](docs/FIRE_KEEPER_SPEC.md) — Comprehensive technical system specification
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — System layers, lifecycle, and component interactions
- [`docs/EVIDENCE_MODEL.md`](docs/EVIDENCE_MODEL.md) — Epistemic classification and evidence governance
- [`docs/GOVERNANCE.md`](docs/GOVERNANCE.md) — Human-in-the-loop policies and authority boundaries
- [`docs/PUBLIC_RELEASE.md`](docs/PUBLIC_RELEASE.md) — Public release boundaries and security perimeter
- [`SECURITY_AUDIT.md`](SECURITY_AUDIT.md) — Security posture, access controls, and self-assessment
- [`CHANGES.md`](CHANGES.md) — Chronological history of fixes, hardening, and verification
