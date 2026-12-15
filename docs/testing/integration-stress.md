# Integration and stress testing

Issue [#33](https://github.com/erritum-poc-ai/stock-compare/issues/33). The harness runs the real Hono app, request budget, Tiingo adapter and ECB adapter against deterministic, in-process provider stubs. It makes no external provider calls, uses no credentials and writes no market data: synthetic prices and rates are generated in memory and discarded on exit. Any request to an unexpected URL fails the run.

## Run it

```sh
pnpm test:stress          # API integration, fault, quota and load checks (also runs in CI)
```

To exercise the web client against the same stubs:

```sh
EXPO_PUBLIC_API_URL=http://127.0.0.1:3918 pnpm build:web
pnpm --filter @stock-compare/api stress:web   # serves apps/client/dist and the API on port 3918
```

Open `http://127.0.0.1:3918/` (use `127.0.0.1`, not `localhost`, so the page and API share an origin). In this mode the first price request for `ANT` returns a synthetic 502, to test the error message and retry. Stop it with `Ctrl+C`.

## What is checked

| Area | Assertion |
|---|---|
| Search | `/v1/listings?q=nvda` returns the catalogue listing. |
| Largest request | 10 listings, `Max` (1990-01-01 to 2026-12-15), `Common overlap`, AUD returns a schema-valid response with 10 series of more than 6,000 points each. |
| Provider concurrency | One comparison never has more than 3 price or 3 FX requests in flight; under load, the peak stays within 3 per concurrent comparison. |
| Validation | An 11-listing request returns 400 and makes no provider calls. |
| Faults | Injected price-provider 502 and ECB timeout each return `503 upstream_unavailable` with no partial result. A slow provider (120 ms per call) still succeeds. Requests succeed again after faults clear. |
| Quota | With a 6/hour, 9/day budget, a burst of 12 three-listing comparisons accepts 2 and returns 10 `429 provider_budget_exhausted` responses with `Retry-After: 3600`, without sending rejected requests upstream. The hourly limit and then the daily limit (`Retry-After: 82800`) recover after simulated time passes. |
| Load | Every request in each workload returns 200 with a valid body, with no client timeouts (20 s). |

The test clock is simulated, so quota recovery does not wait for real hours.

## Web flow (manual, 2026-12-15)

Run in the in-app Chromium browser against the `stress:web` fixture:

- Search, add `ANT`, choose `1Y`, compare: the injected 502 showed "The price or exchange-rate provider is unavailable right now. Try again later." Selecting **Compare** again succeeded and rendered the chart, common window and metrics.
- The resulting address restored the comparison. A link for 10 listings, `Max`, `Common overlap` and AUD restored all 10 chips and rendered "Converted to AUD · Common window 4 Jan 1999 to 14 Dec 2026". The window starts with the first ECB fix because the synthetic prices start in 1990.
- At a Pixel 7 viewport (412 px), the page had no horizontal overflow and the chart rendered all 10 lines.

Android and iOS were not run for this issue; the client code path is shared, and native builds are covered by CI.

## Baseline (2026-12-15)

Windows, Node 26.14.0, 12 logical CPUs. Stubbed providers add 8 ms per call. Load generator and API share one process, so CPU and memory include both and are an upper bound for the API. Default requests compare AAPL, TSLA and NVDA over one year in USD (`Common start`).

| Workload | Concurrent clients | Requests | Throughput (req/s) | p50 | p95 | Unexpected errors | Peak RSS | Mean / peak CPU (% of a core) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Step 1 | 1 | 60 | 63 | 16 ms | 17 ms | 0 | 226 MiB | — |
| Step 4 | 4 | 60 | 126 | 31 ms | 38 ms | 0 | 231 MiB | 69 / 112 |
| Step 12 | 12 | 60 | 197 | 62 ms | 65 ms | 0 | 237 MiB | 102 / 221 |
| Burst: 10 listings, Max, AUD, overlap | 6 | 6 | 1.4 | 3.5 s | 4.3 s | 0 | 426 MiB | 116 / 195 |
| Sustained 12 s (80 ms think time) | 8 | 840 | 70 | 27 ms | 46 ms | 0 | 364 MiB | 33 / 188 |

The step-1 CPU sample was dominated by start-up work and is omitted. Expected 429 and 503 responses are counted in the fault and quota checks, never as load failures.

## Findings

- **Fixed:** `EXPO_PUBLIC_API_URL` was never applied to client builds. Expo inlines only literal `process.env.EXPO_PUBLIC_*` accesses, and the type cast in `apps/client/src/api.ts` hid the access, so every build used the default URL. This broke physical-device testing as documented in the user guide. The client now reads `process.env.EXPO_PUBLIC_API_URL` directly; the exported web bundle was checked to contain the configured URL.
- Concurrency, budget and error handling held under every workload: no partial successes, no unexpected errors, and no request sent upstream after the budget was exhausted.
- The heaviest case is CPU-bound in calculation and serialization: six simultaneous 10-listing `Max` AUD comparisons took 3.5 s at the median. That is acceptable for a single-owner app. If the API is ever shared, bound concurrent large comparisons before adding capacity.
- With the real Tiingo limits (45/hour by default), the budget, not server capacity, is the practical ceiling: 15 three-listing comparisons per hour.

## Regression thresholds

CI enforces only the deterministic assertions above (D33). When comparing performance on the same machine, investigate:

- any unexpected error or timeout;
- a p95 for the default request above 100 ms at 12 clients, or above 8 s for the 6-client `Max` burst (about twice this baseline);
- peak RSS above 600 MiB;
- a provider-concurrency peak above 3 per comparison.
