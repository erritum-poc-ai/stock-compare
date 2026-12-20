# Stock Compare Infrastructure (`infra/`)

Terraform root for the `stock-compare-dev` HCP Terraform workspace (`erritum-workloads` project), consuming landing-zone metadata from account-local AWS SSM Parameter Store under `/erritum/repos/stock-compare/dev/*`.

## Current scope (Slice 4A — foundation verification)

- Reads account-local landing-zone SSM parameters (`account_id`, `deploy_role_arn`, `plan_role_arn`, `primary_region`, `shared_vpc_id`) with zero cross-account calls and zero `terraform_remote_state` dependencies.
- Enforces the approved Sydney Region (`ap-southeast-2`) and applies all 7 mandatory governance tags (`cost-centre = "cc-stock-compare"`).
- Creates **no billable AWS resources** yet and runs with the minimal SSM-read-only placeholder apply role provisioned by `landing-zone-aws`.

## Next slice (Slice 4B — public dev hosting)

Hosting resources (Amplify Gen 3 static web hosting + serverless Node.js 26 API with synthetic-only dev fixtures and throttling) will be added in a separate reviewed PR after the hosting architecture and least-privilege apply IAM policy are approved.
