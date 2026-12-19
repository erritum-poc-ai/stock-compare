# AWS landing-zone dev pilot

[Landing-zone issue #40](https://github.com/erritum-poc-ai/landing-zone-aws/issues/40) · [Merged registry entry (#41)](https://github.com/erritum-poc-ai/landing-zone-aws/pull/41)

**Scope:** `dev` only, still `planned` in the registry. The public account binding is a placeholder. This plan does not create or configure AWS or HCP resources, publish an endpoint, or authorize an apply. No live market data, provider credentials, database, production changes, DNS cutover, or mobile-store releases.

## Build and runtime review

| Component | Build and output | Pilot implications |
| --- | --- | --- |
| Expo web | `pnpm build:web` from the workspace root; `apps/client/dist/` contains `index.html`, `_expo/` JavaScript chunks, and `assets/`. | `web.output` is `single`: this is a static SPA, with no Node runtime for serving the browser files. Keep the pnpm workspace root for install/build. |
| Hono API | `pnpm build:api` bundles `apps/api/src/server.ts` to `apps/api/dist/server.mjs` (ESM, esbuild `--target=node26`). Run it with `node apps/api/dist/server.mjs`. | This is a port-listening HTTP server, not a Lambda Event Function handler. `HOST` defaults to loopback and `PORT` to 3000. `/healthz` checks process liveness only; also verify a comparison. |

`.nvmrc` pins **Node 26.14.0**, the root engine is `^26.14.0`, and `packageManager` pins **pnpm 12.29.0**. CI installs the frozen lockfile on the `.nvmrc` version. It smoke-tests the API **from source**, builds the API and all Expo JS exports, and uploads candidate bundles on default-branch pushes; that is not deployment evidence. No deployment workflow or infrastructure directory was found in this repository; independently confirm any manual hosting with the owner before proceeding.

### Web: evaluate Amplify Hosting for the static export

- Evaluate Amplify Gen 3 static hosting with `apps/client/dist` as the artifact and `/index.html` as the SPA fallback. Do not catch assets or API paths with an unconditional rewrite. Verify reload of a real comparison share link (root route with query parameters), correct JavaScript MIME types, and a missing asset returning 404, not the SPA shell.
- `EXPO_PUBLIC_API_URL` is baked into the browser bundle, not read from runtime hosting variables; an unset value falls back to loopback. Rebuild for the approved dev origin and verify it in the emitted chunks and browser requests. Never put secrets in an `EXPO_PUBLIC_*` value or reuse the loopback build as a hosted artifact.
- Amplify environment access control gates the website, **not** an independently hosted API. Require a reviewed viewer group, protection of the active deployment and alternate deployment URLs, plus independent protection of the API and any origin or proxy bypass. The browser currently sends no API auth token; design and test the authorized path before hosting. CORS is not authentication. Prefer a single approved private origin routing `/healthz` and `/v1/*` to the API before the SPA fallback; if origins differ, both must be reachable by approved clients, and the API must authenticate requests and allow only the exact dev web origin in CORS. If a gated Amplify URL still violates the owner's no-public-endpoint requirement, keep Amplify off the plan and evaluate serving the static export behind the same private ingress as the API.

### API: keep Node 26 and the HTTP contract

- **Portable baseline:** Evaluate a private ECS/Fargate service with a Linux image pinning an approved Node 26 patch (at least 26.14.0) by digest. Run the same ESM artifact as a non-root user, listen on the task interface (`HOST=0.0.0.0` inside the task and a reviewed `PORT`), and expose only approved internal ingress; no task public IP. The image preserves the HTTP API but adds upkeep and a running-cost floor. Verify the artifact under the selected Linux architecture and runtime before approving this option.
- **Managed alternative:** AWS currently documents `nodejs26.x` for both [Lambda Event Functions](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtimes.html) and [Lambda Web Functions](https://docs.aws.amazon.com/lambda/latest/dg/web-functions-runtimes.html). The Event Function runtime alone does not make `server.mjs` a handler. Web Functions can run a port listener, but [require `AWS_LAMBDA_HTTP_ENDPOINT` and an appropriate entrypoint](https://docs.aws.amazon.com/lambda/latest/dg/web-functions-nodejs.html); the current server reads `HOST`/`PORT`, not that runtime-provided address. The managed major does not pin the app's minimum patch. Verify the actual version, Sydney/project availability, and an approved non-public/browser-compatible access path first. No direct Web Function or Node 24 compatibility is assumed.
- With no Tiingo token the **normal** bundle starts, but comparison returns `503 provider_not_configured`. Supplying a dummy token to normal startup is not a fixture switch; it would select the live adapter. The local harness injects in-process responses for both adapter implementations. Do not deploy the local stress fixture or its provider-labelled test results as a hosted feature. A future pilot artifact needs a reviewed, explicitly synthetic entrypoint or mode that cannot reach Tiingo or ECB and clearly identifies the demo data to viewers while preserving the HTTP contract. Deny market-provider egress as defence in depth.

## Local synthetic smoke

From the repo root with Node 26.14.0 and pnpm 12.29.0 (Bash syntax):

```sh
pnpm install --frozen-lockfile
pnpm build:api
EXPO_NO_DOTENV=1 EXPO_OFFLINE=1 EXPO_NO_TELEMETRY=1 \
  EXPO_PUBLIC_API_URL=http://127.0.0.1:3918 pnpm build:web
pnpm test:smoke:dev
```

The automated smoke starts and stops the existing fixture on loopback port `3918`. It checks the exported app shell, served JS and baked-in origin, then schema-valid API health, status, listing search and a comparison for `XNAS:AAPL` and `XNAS:NVDA`, USD, common start, **2026-12-07 to 2026-12-11**. Expect two five-session series starting at 100, positive synthetic returns and a request ID. Both adapters are stubbed in-process; this USD case uses two stub price calls, zero FX calls and no provider network or credentials. It exercises the fixture's Hono API over HTTP, not a hosted API or the normal bundle's market-data path.

For a separate startup check, run `node apps/api/dist/server.mjs` with `HOST=127.0.0.1`, a free `PORT`, and both `TIINGO_API_TOKEN` and `TIINGO_API_TOKEN_FILE` **unset**. Expect `GET /healthz` → `200 {"status":"ok"}`, `GET /v1/status` → `200` with `priceProvider.configured: false`, and a valid comparison → `503 provider_not_configured`. Stop the process when done.

For the browser check, after the automated smoke exits, run `pnpm --filter @stock-compare/api stress:web`. Open `http://127.0.0.1:3918/`; search and select AAPL and NVDA, set the dates above, use USD and Common start, then select **Compare**. Verify the chart and metrics and reload the generated share link to restore the same comparison. Check the browser network log: app and API requests stay on `127.0.0.1:3918`. Do not follow provider-attribution links. Stop with `Ctrl+C`. This check is separate from the automated HTTP smoke; see also the [offline integration harness](./integration-stress.md).

Browser smoke passed locally on 2026-12-19. Both tickers could be found and selected; the chart and metrics showed the expected USD common window. Opening the generated share link again restored both tickers and the same result. Both comparison POSTs returned `200`; the captured requests stayed on loopback and the browser console reported no entries. This does not validate hosted routing or access controls.

## Gates for a later, separately approved pilot

1. **Before a live plan:** confirm the accountable owner and existing hosting, whether an existing dev AWS project can be used, selected Region in **AWS Settings → View all projects → Overview → Additional Info → Region** (expected Sydney, `ap-southeast-2`), AWS project plan, current spend limit/status in **AWS Settings → Billing**, and owner-approved monthly ceiling. Keep the real binding out of the public registry.
2. **Before any apply:** review the dev-only project baseline, HCP Terraform workspace, scoped keyless OIDC, SSM wiring, artifact ownership/promotion and access model. Establish which resources Terraform owns and which the hosting service manages; do not let a hosting integration bypass plan review. No automatic deployment or Terraform apply. Owner reviews the exact HCP plan and uses manual **Confirm & Apply** separately; a reviewed PR is not approval to apply.
3. **After an approved apply:** repeat the browser flow, health and comparison on the approved dev path. Verify an authorized viewer can use both web and API, unauthorized callers cannot reach app files or API data via any alternate URL, API routes return JSON, and required browser preflights succeed if origins differ. Record the artifact digest/commit, observed Node version, smoke and access results, spend visibility and alert delivery, health/error metrics and request-ID logs, plus HCP plan/apply alerts and backup/restore evidence (test restoration off the live workspace). Do not advance to `validated` without evidence.
4. **Rollback:** isolate only dev ingress or revert the dev artifact to a previous approved revision, then verify access and health. For teardown use a separately reviewed dev-only plan and owner approval; remove dev resources and access grants, check for residual charges, retain required logs/state backups and verify any recovery from an isolated restore. Do not touch production or DNS. Record live actions and evidence in the platform's approved private operations record.
