# Stock Compare: technical design

**Status:** Draft for review. **Owner:** Engineering. **Reviewers:** Data, product, security, accessibility. **Audience:** implementers and operators.

## Problem, goals, and non-goals

Build one app for web and native without sending vendor keys or replicating financial calculations across platforms. Separate the product model from HTTP, vendor formats and charts. Don't introduce task orchestrators, managed databases, separate ingest services, accounts, or an SEO-specific site before they are needed.

## Requirements

| ID | Technical requirement |
|---|---|
| F1–F4 | Strict TypeScript; validate runtime data with Zod; framework-independent calculations; swappable EOD and FX providers. |
| F5 | A versioned chart spec carries units, dates, and gap semantics, independent of the renderer. Chart, table and permitted export consume the same result. |
| F6–F8 | Expo Router and one shared URL contract; no accounts; use platform variations only when needed. |
| F7 | Structured request/refresh logs and freshness signals; bounded provider retries; preserve last-good on failure within licence. |

**Non-functional targets, not claims:** freeze installs, lint promises with type information, and typecheck and build every target in CI. No provider keys or price fixtures in public bundles. Use [master design](./00-design-doc.md) latency targets to profile before adding infrastructure.

## Architecture and trade-offs

```mermaid
flowchart TB
  Client[apps/client: Expo SDK 58 and Expo Router] -->|JSON over HTTPS| API[apps/api: Node and Hono]
  Client --> Core[packages/core: Zod contracts and pure domain]
  API --> Core
  API --> Market[Server-only provider adapters, policy and refresh]
  Market --> SQLite[(SQLite, entitled profiles only)]
  Client --> Render[Chart renderer, table, export UI]
```

| Option | Advantages | Disadvantages | Decision |
|---|---|---|---|
| Hono + shared JSON/Zod + Node SQLite | Simple client and single-process deployment, transactional storage, no database service | One writable volume/instance; coordinate writes | Adopt for MVP; measure before scaling |
| tRPC/ORM/managed Postgres | Broader remote query tooling and multi-instance writes | Extra protocol and infrastructure for a few read endpoints | Defer |
| Client-side adapters/calculation only | Local compute | Key leak, inconsistent limits and storage, rights risk | Reject |
| Expo and private native projects generated on demand | One tree and managed native defaults | Xcode/Android setup still necessary; generated SDK must be verified | Adopt ([ADR 0001](../adr/0001-framework.md)) |

## Runtime flow

1. Parse server environment using Zod before listening. Enable live Tiingo only for the owner's personal use after confirming the plan. The profile requires `TIINGO_API_TOKEN` and a validated account-policy record. Persist raw or derived data only when the policy explicitly permits it; only then require a restricted data directory. A transient profile must not write market data or derived results to disk, logs, backups or client caches. No `EXPO_PUBLIC_` credentials, implicit provider switching, or checkout copies of policy files. The dev profile runs only on loopback (or deliberate private device test transport); no external source calls.
2. Search and observations in the API use validated records. Refresh logic sits in the same codebase/process; a host scheduler may invoke it later. Deduplicate refreshes for the same dataset and publish persistent snapshots transactionally only when retention is permitted. In transient mode, fetch on demand and keep no last-good snapshot after the operation. The API runs calculations, not the client.
3. The app validates HTTP and deep-link inputs before changing the view. The chart spec carries ordered points with reasons for gaps and chart segments, title, axis basis, base and end dates, labels and provenance references. Prototype `react-native-svg` behind a renderer interface; use `.web.tsx`/`.native.tsx` when semantics or export differ. Do not require chart support for reading the text and table. Verify chart lib, performance and accessible names before committing to a renderer.
4. Use Expo Metro workspace resolution and direct workspace imports. Static web hosting needs a `/compare` route fallback, TLS, and a same-origin proxy to the API or a strict CORS allowlist for a dedicated origin. Android/iOS use the same JSON API over HTTPS.

## Security, privacy, and reliability

Validate config, provider JSON/CSV, DB row shapes, HTTP requests and responses, URL state, and export cells. Constrain upstream URLs to documented HTTPS origins, never use supplied URLs, reject redirects, and limit payloads and timeouts. Prepared SQLite statements, no arbitrary paths from clients. Server request IDs are generated locally; log status and timings without IP, URL, tokens or raw rows. Rate-limit at the host and cap concurrency/quotas in process. Bound data volume before JSON parsing and expire restricted rows first when retention changes. One mounted volume plus restore tests if licensed; prefer replaceable datasets over backup copies if retention is constrained.

## Implementation and verification

This scaffold contains the route shell and loopback `GET /healthz`, no provider, catalogue, chart library, database, or data-dependent API. The real health route confirms process liveness only. Node 26, pnpm 12, SDK 58, and TypeScript 7 are pinned; Oxlint with oxlint-tsgolint provides the type-aware lint rules on the same TypeScript 7 engine (D23). [Testing and operations](./05-testing-ops.md) distinguishes dependency, bundle, native build and runtime coverage. Risks: native toolchains, data-rights configuration, future SQLite write scale, and web accessibility/SEO. See [decision log](./open-questions.md) for advancement criteria.
