# MultiPost Video Hub

Serverless Node.js (ES Modules) application that lets creators upload a video once and distribute it to multiple social networks. 100 % infrastructure-as-code with Terraform, TypeScript Lambdas, and CI/CD via GitHub Actions.

## Repository Layout

```
.
├── terraform/                # AWS infrastructure (KMS, S3, Lambda, API GW …)
├── services/                 # All Lambda micro-services
│   ├── uploader/             # Generates S3 presigned URLs + DynamoDB record
│   ├── scheduler/            # Enqueues SQS jobs to poster Lambdas
│   ├── accountLinker/        # Encrypts & saves API tokens with KMS envelope
│   ├── <platform>Poster/     # facebookPoster, youtubePoster, …
│   └── basePoster.js         # Shared poster logic
├── openapi.yaml              # Swagger spec for every HTTP endpoint
├── jest.config.js            # Jest configuration (ts-jest, ESM)
└── .github/workflows/        # CI pipeline (lint, test, plan, deploy)
```

## Local Development Quick-start

1. **Install deps**
   ```bash
   npm install --workspaces  # or run per service
   ```
2. **Build TypeScript** (per service):
   ```bash
   cd services/uploader && npm run build
   ```
3. **Run tests**
   ```bash
   npm test
   ```
4. **Provision AWS infra** (first time only)
   ```bash
   cd terraform
   terraform init && terraform apply
   ```
5. **Deploy updated Lambda code only**
   ```bash
   gh workflow run ci-cd.yml   # or push to `main`
   ```

More details are in `terraform/README.md` and each `services/<name>/README.md`.
