# Stock Compare Infrastructure (`infra/`)

Terraform root for the `stock-compare-dev` HCP Terraform workspace (`erritum-workloads` project), consuming landing-zone metadata from account-local AWS SSM Parameter Store under `/erritum/repos/stock-compare/dev/*`.

## Slice 4A — Foundation verification (default)

- Reads account-local landing-zone SSM parameters (`account_id`, `deploy_role_arn`, `plan_role_arn`, `primary_region`, `shared_vpc_id`) with zero cross-account calls and zero `terraform_remote_state` dependencies.
- Enforces the approved Sydney Region (`ap-southeast-2`) and applies all 7 mandatory governance tags (`cost-centre = "cc-stock-compare"`).
- Creates **no billable AWS resources** while `enable_public_dev_api = false` and runs with the minimal SSM-read-only placeholder apply role.

## Slice 4B — Opt-in public synthetic-only dev hosting

- **API (`infra/api.tf`, opt-in via `enable_public_dev_api = true`):**
  - AWS Lambda Event Function (`nodejs26.x`, `arm64`) built with `pnpm build:api:lambda` (`apps/api/src/lambda.ts`), hard-wired to zero-network synthetic fixtures (`apps/api/src/synthetic.ts`) so dev cannot redistribute live market data.
  - Amazon API Gateway HTTP API (`$default` stage) with explicit CORS origins, steady-state rate throttling (default 5 req/s) and burst throttling (default 10), 14-day CloudWatch log retention, and Lambda error + HTTP 5xx alarms.
  - Before enabling `enable_public_dev_api = true`, attach the IAM Access Analyzer–validated least-privilege policy template in `infra/iam-apply-policy.example.json` to `erritum-stock-compare-dev-hcp-deploy-apply` via `erritum-lz-baseline-stock-compare-dev` (replacing `<DEV_ACCOUNT_ID>` privately).
- **Web (`amplify.jsonc` — AWS Amplify Gen 3):**
  - Builds the Expo static SPA (`pnpm build:web` → `apps/client/dist`) with `"spa_fallback": "/index.html"` and managed AWS WAF firewall enabled by default.
  - Set `EXPO_PUBLIC_API_URL` in Amplify Gen 3 to the Terraform `api_endpoint` output before running `aws amplifygen3 deploy`.
