# Stock Compare Infrastructure (`infra/`)

100% Terraform-managed root for the `stock-compare-dev` HCP Terraform workspace (`erritum-workloads` project), consuming landing-zone metadata from account-local AWS SSM Parameter Store under `/erritum/repos/stock-compare/dev/*`.

## Slice 4A — Foundation verification (default)

- Reads account-local landing-zone SSM parameters (`account_id`, `deploy_role_arn`, `plan_role_arn`, `primary_region`, `shared_vpc_id`) with zero cross-account calls and zero `terraform_remote_state` dependencies.
- Enforces the approved Sydney Region (`ap-southeast-2`) and applies all 7 mandatory governance tags (`cost-centre = "cc-stock-compare"`).
- Creates **no billable AWS or Cloudflare resources** while `enable_public_dev_api = false` and `enable_public_dev_web = false`.

## Slice 4B — Opt-in 100% Terraform public dev hosting + Cloudflare DNS

- **API (`infra/api.tf`, `enable_public_dev_api = true`):**
  - AWS Lambda Event Function (`nodejs26.x`, `arm64`) built with `pnpm build:api:lambda` (`apps/api/src/lambda.ts`), hard-wired to zero-network synthetic fixtures (`apps/api/src/synthetic.ts`) so dev cannot redistribute live market data.
  - Amazon API Gateway HTTP API (`$default` stage) with explicit CORS origins, steady-state rate throttling (default `5 req/s`) and burst throttling (default `10`), 14-day CloudWatch log retention, and Lambda error + HTTP 5xx alarms.
- **Web (`infra/web.tf`, `enable_public_dev_web = true`):**
  - Private S3 bucket (all 4 Public Access Block flags enforced, SSE-S3, versioning) fronted by CloudFront Origin Access Control (OAC), HTTPS redirect, and SPA `/index.html` fallback (no Lambda@Edge).
- **Cloudflare DNS & ACM (`infra/dns.tf`, `cloudflare_zone_id` + `web_hostname` / `api_hostname`):**
  - Uses the official `cloudflare/cloudflare` v5 provider with a zone-scoped DNS-Edit `CLOUDFLARE_API_TOKEN` supplied via a sensitive HCP workspace env var.
  - Shared root zone settings (TLS `Full (Strict)`, DNSSEC, apex/CAA/email records) live in `landing-zone-aws/terraform/cloudflare/`.
  - All ACM DNS-validation CNAMEs and CloudFront CNAMEs are pinned to `proxied = false` so AWS certificate issuance/renewal succeeds cleanly.
- **IAM:** Before enabling Slice 4B, attach the IAM Access Analyzer–validated policy template in `infra/iam-apply-policy.example.json` to `erritum-stock-compare-dev-hcp-deploy-apply` via `erritum-lz-baseline-stock-compare-dev`.
- **Artifact deploys:** After Terraform creates the Lambda and S3/CloudFront resources, trigger the manual `.github/workflows/deploy-dev.yml` workflow (`environment: dev`, keyless GitHub Actions OIDC) to push `apps/api/dist/lambda.mjs` and `apps/client/dist/`.
