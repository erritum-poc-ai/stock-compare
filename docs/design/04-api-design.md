# Stock Compare: HTTP API design

**Status:** Draft for review. Implemented: `GET /healthz`, `GET /v1/status`, `GET /v1/listings`, `GET /v1/listings/{listingId}` and `POST /v1/comparisons` (issue #16). Not yet: observations, export and `/readyz`. **Owner:** Engineering. **Reviewers:** Data, security, client. **Audience:** API and client implementers.

## Problem, goals, and non-goals

Clients need one stable, validated contract regardless of the data vendor. The API keeps credentials, quotas, entitlement checks and calculations on the server. It is not a public market-data API, a trading API, or a bulk download service.

## Requirements

| ID | API requirement |
|---|---|
| A1 | Every request and response body is defined by a Zod schema in `packages/core` and validated on both sides. Unknown fields are rejected on input. |
| A2 | Every response carries a server-generated `X-Request-Id`; errors return `{ code, requestId }` with a typed code and no stack trace, path echo, or upstream message. |
| A3 | Versioned paths (`/v1/...`). Additive fields within a version; breaking changes need `/v2`. |
| A4 | Responses carrying licensed data include provenance (source, retrieval time, coverage, status) and an `attribution` object; the server omits fields the rights record does not permit. |
| A5 | Bounded inputs: at most 10 listing IDs, date ranges validated as civil dates, query strings capped in length. |
| A6 | Provider request budget (D21): responses that use Tiingo include `budget: { hourRemaining, dayRemaining, resetsAt }`. If a request would need more upstream calls than remain, the API returns `429 provider_budget_exhausted` with `Retry-After` and the same `budget` object, before making any upstream call. `GET /v1/status` reports the budget without data values. |

**Non-functional targets, not claims:** p95 latency per the [master design](./00-design-doc.md); `Cache-Control: no-store` for licensed data until caching rights are confirmed.

## Planned endpoints (by slice)

| Slice | Endpoint | Purpose |
|---|---|---|
| Scaffold | `GET /healthz` | Process liveness only; reports nothing about data freshness. |
| 1 | `GET /v1/listings?q=&exchange=&cursor=` | Search the verified catalogue of U.S. exchange-listed common stocks and ADRs (never the provider's beta search). Apply the same eligibility check to listing details, comparisons and export. |
| 1 | `GET /v1/listings/{listingId}` | Metadata, calendar, coverage, and limitations. |
| 2 | `GET /v1/listings/{listingId}/observations?from=&to=` | Adjusted closes for one listing, where rights permit display. |
| 3–4 | `POST /v1/comparisons` | Body: listing IDs, range, mode, base currency. Returns the chart spec, metrics, table rows, warnings and provenance. `POST` keeps a validated body; it is read-only and idempotent. |
| 5 | `POST /v1/comparisons/export` | CSV of plotted rows if the rights record allows it; otherwise `403 export_not_licensed`. |
| Ops | `GET /readyz`, `GET /v1/status` | Readiness (config and storage) and per-dataset freshness without data values. |

## Share-state contract

The client encodes state in the app URL, not on the server. Illustrative only, not verified Tiingo coverage: `/compare?v=1&ids=XNYS:TSM,XNYS:SONY&from=2020-01-01&to=2026-12-01&mode=common-start&ccy=EUR`. USD is the default; the `ccy` parameter selects the comparison currency, not a listing venue. A link does not grant access to the owner's data-backed app. Parsing uses the same Zod schema as `POST /v1/comparisons`; invalid or unknown parameters produce a visible message and are not silently dropped. Links contain no prices, metrics, or credentials. They reproduce parameters, not a frozen dataset: if the source revises history, the result can change, and the view shows retrieval dates.

## Alternatives

| Option | Advantages | Disadvantages | Decision |
|---|---|---|---|
| REST + shared Zod schemas | Plain HTTP, easy to test, cacheable when allowed | Hand-written client calls | Adopt |
| tRPC | End-to-end types | Extra protocol for a few read endpoints; less transparent HTTP | Defer |
| Server-stored share IDs | Short links; frozen snapshots | Requires storage, retention, and possibly redistribution rights | Reject for MVP |

## Security, reliability, rollout

Bind to loopback by default; a deployment must explicitly opt in to another interface behind TLS and a rate limiter. Strict CORS allowlist when the web client is on a different origin. Provider failures return `503 upstream_unavailable` with stale data only when entitled and marked `stale: true`. Contract tests cover every schema, error code and limit before each slice ships. Open items are listed in [open questions](./open-questions.md).
