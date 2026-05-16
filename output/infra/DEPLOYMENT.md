# URL Shortener — Deployment Guide

## Architecture

```
                        ┌──────────────────────────────────────────────────────────┐
                        │                      AWS (eu-west-1)                     │
                        │                                                          │
  Browser               │   ┌─────────────────────┐       ┌───────────────────┐   │
  ──────────────────────┼──▶│   CloudFront CDN     │──────▶│   S3 Bucket       │   │
  (React SPA / short    │   │  (HTTPS, OAC)        │  GET  │  (frontend assets)│   │
   URL redirect)        │   └─────────────────────┘       └───────────────────┘   │
                        │             │                                            │
                        │             │ /api/* or /:code                           │
                        │             ▼                                            │
                        │   ┌──────────────────────┐                              │
                        │   │  API Gateway HTTP API │                              │
                        │   │  ($default route)     │                              │
                        │   └──────────────────────┘                              │
                        │             │                                            │
                        │             │ Lambda proxy                               │
                        │             ▼                                            │
                        │   ┌──────────────────────┐      ┌────────────────────┐  │
                        │   │  Lambda (arm64)       │      │  DynamoDB          │  │
                        │   │  nodejs20.x           │─────▶│  UrlShortenerLinks │  │
                        │   │  UrlShortenerApi      │      │  (on-demand)       │  │
                        │   └──────────────────────┘      └────────────────────┘  │
                        │         [Express app via serverless-http]                │
                        └──────────────────────────────────────────────────────────┘

Notes:
  - The API Gateway endpoint is separate from the CloudFront URL.
    The frontend SPA calls BASE_URL (the CloudFront domain or the API URL directly).
  - CloudFront serves the React SPA from S3. API calls go directly to API Gateway.
  - The short-URL redirect (GET /:code) is handled by the Lambda/Express, not CloudFront.
```

---

## Resource descriptions

| Resource | CDK construct ID | Purpose |
|---|---|---|
| DynamoDB Table | `LinksTable` | Stores short-code → original URL mappings. Partition key: `code` (String). On-demand (PAY_PER_REQUEST). **See PoC caveat below.** |
| Lambda Function | `UrlShortenerApi` | Runs the Express app via `serverless-http`. Handles `POST /api/shorten`, `GET /api/links/:code`, and `GET /:code`. Runtime: `nodejs20.x`, architecture: `arm64` (Graviton2). |
| IAM Role (auto) | — | Execution role created by CDK. Has `dynamodb:GetItem`, `PutItem`, `Query` scoped to the exact table ARN. No wildcards. |
| HTTP API | `HttpApi` | API Gateway v2 HTTP API. Single `$default` stage, catch-all route `/{proxy+}` → Lambda. Cheaper than REST API (~$1/million requests vs $3.50). |
| S3 Bucket | `FrontendBucket` | Private bucket for the Vite SPA build output. `BlockPublicAccess.BLOCK_ALL`. Access granted only to CloudFront via OAC. |
| Origin Access Control | `OAC` | Replaces legacy OAI. CloudFront signs requests to S3 with SigV4; no public S3 URLs needed. |
| CloudFront Distribution | `CfDistribution` | HTTPS CDN in front of the S3 bucket. Returns `index.html` on 403/404 (SPA routing). Minimum TLS 1.2. |

---

## Known PoC limitation — in-memory store

**The backend uses a `Map<string, ...>` in process memory, not DynamoDB.**

This means:
- Every Lambda cold start gets a fresh, empty store.
- Warm containers each have their own independent in-memory store.
- Links created in one container are invisible to requests routed to another container.
- A redeploy or scale-in wipes all links silently.

The DynamoDB table is provisioned so the wiring can be added without an infra change. Once the backend's `store.ts` is updated to call DynamoDB (using the `TABLE_NAME` env var), the data will be durable and consistent.

**This is expected behaviour for the PoC.** Do not rely on link persistence in the deployed environment.

---

## Pre-requisites

1. **AWS CLI** configured with a profile that has the required permissions (see IAM section below).
2. **Node.js 20+** and **npm** installed locally.
3. **Backend built:** run `npm install && npm run build` inside `output/backend/` first. The Lambda asset points at `../backend/dist`, which must contain `lambda.js`.
4. **Frontend built (optional for first infra deploy):** run `npm install && npm run build` inside `output/frontend/`. The S3 upload is a manual step described below.

---

## Deploy commands

```bash
# 1. Install CDK dependencies
cd output/infra
npm install

# 2. Bootstrap CDK in eu-west-1 (one-time per account/region)
npx cdk bootstrap aws://YOUR_ACCOUNT_ID/eu-west-1

# 3. Deploy the stack
npx cdk deploy UrlShortenerStack
```

After the deploy completes, the CLI will print the stack outputs:

```
Outputs:
UrlShortenerStack.ApiUrl             = https://xxxxxxxx.execute-api.eu-west-1.amazonaws.com
UrlShortenerStack.CloudFrontUrl      = https://dXXXXXXXXXX.cloudfront.net
UrlShortenerStack.TableName          = UrlShortenerLinks
UrlShortenerStack.FrontendBucketName = urlshortenerstack-frontendbucket-xxxxxxxxxxxx
UrlShortenerStack.CloudFrontDistributionId = EXXXXXXXXXXXXXXX
```

### Post-deploy: wire BASE_URL

The Lambda's `BASE_URL` env var is set to a placeholder at deploy time (because the CloudFront domain is only known after the first deploy).

Update it after the first deploy:

```bash
aws lambda update-function-configuration \
  --function-name UrlShortenerApi \
  --environment "Variables={TABLE_NAME=UrlShortenerLinks,BASE_URL=https://dXXXXXXXXXX.cloudfront.net}" \
  --region eu-west-1
```

Or redeploy after editing the `BASE_URL` value in `lib/url-shortener-stack.ts`.

### Post-deploy: upload frontend

```bash
# Build the frontend
cd output/frontend
npm install
npm run build

# Sync to S3 (replace with your actual bucket name from stack output)
aws s3 sync dist/ s3://urlshortenerstack-frontendbucket-xxxxxxxxxxxx \
  --delete \
  --region eu-west-1

# Invalidate CloudFront cache
aws cloudfront create-invalidation \
  --distribution-id EXXXXXXXXXXXXXXX \
  --paths "/*"
```

---

## Rough monthly cost estimate (low traffic — ~10,000 requests/month)

All figures are approximate eu-west-1 on-demand pricing as of early 2026.

| Service | Usage | Estimated cost |
|---|---|---|
| Lambda | 10,000 invocations × 256 MB × 0.5 s avg = 1,280 GB-s | ~$0.03 |
| API Gateway HTTP API | 10,000 requests | ~$0.01 |
| DynamoDB | On-demand; minimal reads/writes (BE is in-memory now) | ~$0.00 |
| S3 | < 1 GB storage + minimal GET requests | ~$0.02 |
| CloudFront | < 1 GB data transfer + 10,000 HTTPS requests | ~$0.09 |
| **Total** | | **~$0.15 / month** |

Free-tier eligible resources (first 12 months of a new account) cover most of this.

The DynamoDB cost will increase once the backend is wired to it, but remains negligible at low traffic due to on-demand pricing (no minimum).

---

## IAM permissions the deploying user needs

The user (or CI role) running `npx cdk bootstrap` and `npx cdk deploy` needs the following AWS permissions. Attach the AWS managed `AdministratorAccess` policy for a PoC, or scope to these service-level permissions for production:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "CloudFormationFull",
      "Effect": "Allow",
      "Action": ["cloudformation:*"],
      "Resource": "*"
    },
    {
      "Sid": "IAMForCDKRoles",
      "Effect": "Allow",
      "Action": [
        "iam:CreateRole",
        "iam:DeleteRole",
        "iam:AttachRolePolicy",
        "iam:DetachRolePolicy",
        "iam:PutRolePolicy",
        "iam:DeleteRolePolicy",
        "iam:GetRole",
        "iam:GetRolePolicy",
        "iam:PassRole",
        "iam:TagRole",
        "iam:ListRolePolicies",
        "iam:ListAttachedRolePolicies"
      ],
      "Resource": "*"
      // Wildcard on IAM resource ARN is required here because CDK generates
      // role names dynamically. Restricting to "arn:aws:iam::*:role/UrlShortener*"
      // covers the stack roles if you want to narrow this further.
    },
    {
      "Sid": "LambdaFull",
      "Effect": "Allow",
      "Action": ["lambda:*"],
      "Resource": "*"
    },
    {
      "Sid": "DynamoDB",
      "Effect": "Allow",
      "Action": ["dynamodb:*"],
      "Resource": "*"
    },
    {
      "Sid": "APIGateway",
      "Effect": "Allow",
      "Action": ["apigateway:*"],
      "Resource": "*"
    },
    {
      "Sid": "S3ForAssets",
      "Effect": "Allow",
      "Action": ["s3:*"],
      "Resource": "*"
    },
    {
      "Sid": "CloudFront",
      "Effect": "Allow",
      "Action": ["cloudfront:*"],
      "Resource": "*"
    },
    {
      "Sid": "SSMForBootstrap",
      "Effect": "Allow",
      "Action": ["ssm:GetParameter", "ssm:PutParameter"],
      "Resource": "arn:aws:ssm:*:*:parameter/cdk-bootstrap/*"
    },
    {
      "Sid": "ECRForBootstrap",
      "Effect": "Allow",
      "Action": ["ecr:*"],
      "Resource": "*"
    }
  ]
}
```

> For a PoC the simplest path is attaching `AdministratorAccess` to the deploying IAM user/role and removing it after the initial deploy. The detailed policy above is provided for teams with stricter IAM governance.

---

## Tear down

```bash
# Destroy the stack and all resources (DynamoDB data, S3 objects, Lambda, etc.)
npx cdk destroy UrlShortenerStack
```

Because `removalPolicy: DESTROY` and `autoDeleteObjects: true` are set, CDK will delete the S3 bucket contents and the DynamoDB table automatically. Do not use these settings for production workloads with real data.
