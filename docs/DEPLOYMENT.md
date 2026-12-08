# Deployment and Environments

## Status

No application deployment workflows or Cloudflare resources have been created yet. This document defines the intended behavior; it is not evidence that deployments are available.

The GitHub `main` ruleset requires a pull request, one approval, and the `PR validation` status check; it blocks direct pushes, deletions, and force pushes, and allows repository admins to bypass. The `execute-pr-validation.yml` workflow checks release selection, PR commit subjects and title, patch whitespace, formatting and root tooling; it runs lint, type checks, tests and builds for affected apps and shared projects against the PR base and head. The required check aggregates all applicable jobs.

See the [PR validation workflow guide](workflows/execute-pr-validation/README.md) for triggers, jobs, and troubleshooting.

## Environments

| Environment | Purpose                                                                        | Isolation                                                         |
| ----------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| TEST        | Integration, acceptance, authentication, API, smoke, and deployment validation | Dedicated provider account, users, database, storage, and secrets |
| PROD        | Live application and controlled production verification                        | Separate provider account, users, database, storage, and secrets  |

Do not share databases, buckets, authentication secrets, API credentials, email credentials, production configuration, or customer data across TEST and PROD. Synthetic users must use normal authentication and be clearly controlled.

## Hosting and data location

Cloudflare Free is the initial preference for both the website and API. D1 is the initial relational database and R2 the initial private object store. The current limits, prices, and location controls were read from Cloudflare's documentation and are recorded in the [plan verification](DECISIONS.md#cloudflare-free-plan-verification). Nothing has been checked on a real account. Recheck that record before provisioning.

Choose EU storage options where supported: create D1 databases and R2 buckets with the `eu` jurisdiction, which cannot be added later. The project does not promise that requests are processed only in the EU. Cloudflare Worker code may execute globally on the selected plan. Do not describe this preference as a legal-compliance guarantee.

R2 is the one planned service that can create charges: it needs a subscription and bills usage above its monthly allowance with no spending cap. Do not create a bucket until the owner accepts that.

## Environment resources

No resource exists yet. These names are reserved so that every resource states its environment. The [environment check](../scripts/README.md#check-environmentsts) rejects Cloudflare configuration that breaks them.

| Resource           | TEST                   | PROD                   |
| ------------------ | ---------------------- | ---------------------- |
| Cloudflare account | Dedicated TEST account | Dedicated PROD account |
| API Worker         | `rent-hub-api-test`    | `rent-hub-api-prod`    |
| Web Worker         | `rent-hub-web-test`    | `rent-hub-web-prod`    |
| D1 database        | `rent-hub-test`        | `rent-hub-prod`        |
| R2 bucket          | `rent-hub-files-test`  | `rent-hub-files-prod`  |
| GitHub environment | `test`                 | `prod`                 |

Wrangler names a Worker `<name>-<environment>` when it is deployed from an `env` section, which gives the Worker names above. URLs and custom domains are not chosen.

### Cross-environment safeguards

- Each environment uses its own Cloudflare account, and its deployment credentials live only in the matching GitHub environment. A token for one account cannot reach the other account's resources.
- `node scripts/check-environments.ts` runs before every push and in PR validation. In each `wrangler.json` it requires that resources and variables are declared only inside `env.test` or `env.prod`, that `RENT_HUB_ENV` matches the section, that database and bucket names end in the environment name, and that no database, bucket, or route appears in both environments.
- Local commands and API tests stop when `RENT_HUB_ENV` names another environment.

The check reads committed configuration only. It cannot see which account a credential belongs to, and the Worker does not yet verify at run time that its bindings belong to its environment. Add that run-time check with the first database adapter.

### Provisioning checklist

Not done. The owner performs these steps on Cloudflare and GitHub; the commands come from Cloudflare's documentation and have not been run for this project. Complete TEST and verify it before creating anything in PROD.

1. Recheck the [plan verification](DECISIONS.md#cloudflare-free-plan-verification) against Cloudflare's current pages.
2. Create the environment's Cloudflare account with its own login and two-factor authentication. Confirm it is on Workers Free.
3. Create the database with `npx wrangler d1 create rent-hub-<environment> --jurisdiction=eu`. If the plan rejects the jurisdiction, stop and record it; a `weur` location hint is only best effort.
4. If the owner accepts R2 billing, add the R2 subscription, set a budget alert at the lowest amount, and create the bucket with `npx wrangler r2 bucket create rent-hub-files-<environment> --jurisdiction eu`.
5. Create an API token limited to that account and store it, with the account identifier, in the matching GitHub environment. Protect the `prod` environment with required reviewers.
6. Add the environment's section to the Worker configuration, run the environment check, and update the [configuration inventory](CONFIGURATION.md).
7. When the API Worker gets its database binding, add a `scheduled` handler that runs the purge and a Cron Trigger for it. Confirm the Free plan's Cron Trigger allowance first, and allow the trigger setting in the environment check.
8. Record what the account actually showed for jurisdiction, limits, and billing in the plan verification.

The website is a Next.js static export intended to be served as Workers static assets without an adapter; it has only been verified in local workerd. See the [decision record](DECISIONS.md#nextjs-deployment-on-cloudflare-workers). The API uses separate Node.js and Cloudflare Worker entry points around shared application behavior. Sign-in requires the API to be reachable under `/api` on the website's host; how that is arranged on a Cloudflare-provided address and on the owner's domain is in the [authentication decision](DECISIONS.md#one-origin-for-website-and-api) and is not built.

## Affected-app deployment

The website and API are independently deployable:

- A web-only change publishes only the website.
- An API-only change publishes only the API.
- A shared package change runs checks/builds and publishes every dependent app.
- Unaffected tasks should be skipped or restored from cache through Nx.

The Nx project graph, task inputs/outputs, changed-file base/head, and deployment filters must be tested so that shared-package changes cannot be missed.

## Required workflows

Create exactly three principal GitHub Actions workflows:

Give workflows, jobs, and steps descriptive names. Separate jobs and logical step groups with blank lines.

### `execute-pr-validation.yml`

- Run for pull requests targeting `main`.
- Scope concurrency to a pull request and cancel the older run for that same PR.
- Run affected builds and relevant lint, format, type, unit, integration, and other required checks.
- Reject a missing or multiple PR release-type selection.
- Validate the PR title and each PR commit subject against the documented commit convention.

### `deploy-to-test.yml`

- Run after changes merge into `main`.
- Run relevant validation, deploy affected apps to TEST, and run smoke/API/deployment verification.
- Queue deployments so two runs cannot deploy concurrently to the same TEST resources.
- GitHub Actions concurrency is not guaranteed FIFO and may replace a pending run. A concurrency group alone does not satisfy the queue requirement; implement and test a durable serialization mechanism.
- Generate release notes and create a GitHub pre-release tag only after successful deployment and required verification.

### `deploy-to-prod.yml`

- Run only through `workflow_dispatch`, with a Git tag selected as the workflow reference.
- Reject `main` and all branch references; validate that the tag exists and is eligible for PROD.
- For a normal release, deploy the selected validated tag, run production verification/smoke tests, then promote the corresponding GitHub pre-release to a release.
- Support an explicitly selected rollback to an older tag that was previously deployed successfully to PROD, subject to the rollback safeguards below.
- Keep TEST and PROD credentials separate and protect GitHub environments as appropriate.

## Production history and rollback

- A successfully deployed tag must not be deployed again as a normal release. It may be redeployed as an explicitly selected rollback to a previously successful older PROD release.
- A failed deployment must remain retryable.
- Before rollback, verify that the older application release is compatible with the current database schema. Stop if compatibility is unknown or unsafe; database restoration or reverse migrations are separate, deliberate operations.
- Run production verification after rollback and record it durably as a rollback. Do not create or promote a duplicate release for it.
- Use durable deployment history (for example, GitHub deployment/environment records or equivalent metadata). A workflow run's existence alone is not proof of successful deployment.
- Never promote a release before a successful PROD deployment.
