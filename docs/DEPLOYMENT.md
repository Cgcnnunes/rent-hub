# Deployment and Environments

## Status

Merges to `main` are deployed to TEST by the
[TEST deployment workflow](workflows/deploy-to-test/README.md). The TEST API Worker serves the whole
API on the TEST database, sends its emails through Cloudflare Email Service, and runs the daily
purge; the deployment applies pending D1 migrations first. The website Worker forwards `/api/*` to
the API Worker of its environment, so the website and the API share one origin. Signing up and
signing in work on the TEST website, with the password cost the owner
[accepted](DECISIONS.md#password-hashing-on-the-deployed-worker) for the Free plan. PROD is
configured the same way on its own database, website address, and secrets; see
[Configuration](CONFIGURATION.md#test-and-prod-inventory). The
[PROD deployment workflow](workflows/deploy-to-prod/README.md) released it for the first time,
`v0.2.3`, on 2026-12-08, and it has served the whole API since `v0.26.0` on 2026-12-11.

The GitHub `main` ruleset requires a pull request, one approval, and the `PR validation` status
check; it blocks direct pushes, deletions, and force pushes, and allows repository admins to bypass.
The `execute-pr-validation.yml` workflow checks release selection, PR commit subjects and title,
patch whitespace, formatting and root tooling; it runs lint, type checks, tests and builds for
affected apps and shared projects against the PR base and head. The required check aggregates all
applicable jobs.

See the [PR validation workflow guide](workflows/execute-pr-validation/README.md) for triggers,
jobs, and troubleshooting.

## Environments

| Environment | Purpose                                                                        | Isolation                                                |
| ----------- | ------------------------------------------------------------------------------ | -------------------------------------------------------- |
| TEST        | Integration, acceptance, authentication, API, smoke, and deployment validation | Dedicated Workers, users, database, storage, and secrets |
| PROD        | Live application and controlled production verification                        | Separate Workers, users, database, storage, and secrets  |

Both environments live in one Cloudflare account; the owner decided this on 2026-12-08, see the
[decision](DECISIONS.md#decided). Do not share databases, buckets, authentication secrets, API
credentials, email credentials, production configuration, or customer data across TEST and PROD.
Synthetic users must use normal authentication and be clearly controlled.

## Hosting and data location

Cloudflare Free is the initial preference for both the website and API. D1 is the initial relational
database and R2 the initial private object store. The current limits, prices, and location controls
were read from Cloudflare's documentation and are recorded in the
[plan verification](DECISIONS.md#cloudflare-free-plan-verification), together with what the account
showed on 2026-12-08. Recheck that record before provisioning.

Choose EU storage options where supported: create D1 databases and R2 buckets with the `eu`
jurisdiction, which cannot be added later. The project does not promise that requests are processed
only in the EU. Cloudflare Worker code may execute globally on the selected plan. Do not describe
this preference as a legal-compliance guarantee.

R2 is the one planned service that can create charges: it needs a subscription and bills usage above
its monthly allowance with no spending cap. The owner accepted that on 2026-12-13.

## Environment resources

The TEST and PROD databases and the two Workers of each environment exist (created 2026-12-08; the
PROD Workers by the first PROD deployment, `v0.2.3`), and so do both R2 buckets (created 2026-12-13,
EU jurisdiction, no public access). These names are reserved so that every resource states its
environment. The [environment check](../scripts/README.md#check-environmentsts) rejects Cloudflare
configuration that breaks them.

| Resource           | TEST                         | PROD                        |
| ------------------ | ---------------------------- | --------------------------- |
| Cloudflare account | Shared with PROD             | Shared with TEST            |
| Deployment token   | Its own API token            | Its own API token           |
| API Worker         | `rent-hub-api-test`          | `rent-hub-api-prod`         |
| Web Worker         | `rent-hub-web-test`          | `rent-hub-web-prod`         |
| D1 database        | `rent-hub-test`              | `rent-hub-prod`             |
| R2 bucket          | `rent-hub-files-test`        | `rent-hub-files-prod`       |
| Google project     | `rent-hub-test`              | `rent-hub-prod`             |
| Malware scanner    | Cloud Run service `scanner`  | Cloud Run service `scanner` |
| GitHub environment | `test`                       | `prod`                      |
| Website address    | `https://rent.test.cgcn.app` | `https://rent.cgcn.app`     |

Wrangler names a Worker `<name>-<environment>` when it is deployed from an `env` section, which
gives the Worker names above. Each website Worker answers only on its Custom Domain on the owner's
`cgcn.app` zone, declared under `routes` with `workers_dev` off; Cloudflare creates the DNS record
and certificate on deployment, including for the second-level `rent.test.cgcn.app`. The website
forwards `/api/*` to the API through a service binding, so browsers use only the website's address.
The API Workers keep their Cloudflare-provided addresses,
`https://rent-hub-api-test.cgcnnunes.workers.dev` and
`https://rent-hub-api-prod.cgcnnunes.workers.dev`, which only the deployment checks use.

### Cross-environment safeguards

- Both environments share one Cloudflare account. Each has its own API token, stored only in the
  matching GitHub environment, so the tokens can be rotated and revoked separately. Cloudflare
  scopes Workers and D1 permissions to the account, not to one Worker or database, so the TEST token
  can also change PROD resources. The separation therefore rests on the resource names, the check
  below, and the required reviewers on the `prod` GitHub environment, not on the credentials.
- `node scripts/check-environments.ts` runs before every push and in PR validation. In each
  `wrangler.json` it requires that resources and variables are declared only inside `env.test` or
  `env.prod`, that `RENT_HUB_ENV` matches the section, that database and bucket names end in the
  environment name, and that no database, bucket, or route appears in both environments.
- Local commands and API tests stop when `RENT_HUB_ENV` names another environment.

The check reads committed configuration only. It cannot see which account a credential belongs to,
and the Worker does not verify at run time that its bindings belong to its environment: the owner
decided against that check on 2026-12-14; see [Decisions](DECISIONS.md). Never change a Worker's
bindings in the Cloudflare dashboard.

### Provisioning checklist

Done for TEST on 2026-12-08, and step 4 on 2026-12-13. Both bind their bucket, PROD since `v0.34.0`.
The account has a budget alert at $0.01, set on 2026-12-14. Step 7 is configured for TEST in the
API's `wrangler.json` and takes effect with the next API deployment. The owner enabled two-factor
authentication and created the TEST token and GitHub environment; the deployment workflow has since
used the token successfully. For PROD, the database, the Worker configuration, and the `prod` GitHub
environment with the owner as required reviewer were created on 2026-12-08, and its token has been
used by three releases. The same steps, written for starting again from nothing, are in the
[rebuild runbook](RUNBOOKS.md#rebuild-the-cloudflare-environments).

1. Recheck the [plan verification](DECISIONS.md#cloudflare-free-plan-verification) against
   Cloudflare's current pages.
2. Once, for both environments: confirm the Cloudflare account has two-factor authentication, is on
   Workers Free, and has a `workers.dev` subdomain.
3. Create the database with `npx wrangler d1 create rent-hub-<environment> --jurisdiction=eu`. If
   the plan rejects the jurisdiction, stop and record it; a `weur` location hint is only best
   effort.
4. The owner accepted R2 billing on 2026-12-13. Add the R2 subscription, set a budget alert at the
   lowest amount, and create the bucket with
   `npx wrangler r2 bucket create rent-hub-files-<environment> --jurisdiction eu`. Only then bind it
   as `FILES`, with the same jurisdiction and with `FILES_LIMIT_BYTES`: a deployment that binds a
   missing bucket fails.
5. Create an API token for the environment, limited to the account, and store it, with the account
   identifier, in the matching GitHub environment. Do not reuse one token for both environments.
   Protect the `prod` environment with required reviewers.
6. Add the environment's section to the Worker configuration, run the environment check, and update
   the [configuration inventory](CONFIGURATION.md).
7. Add the daily purge's Cron Trigger, `0 3 * * *` (03:00 UTC), to the environment's section of the
   API `wrangler.json`. The Free plan allows five Cron Triggers per account. PROD gets its trigger
   when PROD is configured: until then its scheduled run would only fail.
8. Set the API Worker's secret `IDENTIFIER_KEY` as the
   [runbook](RUNBOOKS.md#set-the-api-workers-secret) describes, and its variables as the
   [configuration inventory](CONFIGURATION.md#test-and-prod-inventory) lists.
9. Record what the account actually showed for jurisdiction, limits, and billing in the plan
   verification.

The website is a Next.js static export intended to be served as Workers static assets without an
adapter; it has only been verified in local workerd. See the
[decision record](DECISIONS.md#nextjs-deployment-on-cloudflare-workers). The API uses separate
Node.js and Cloudflare Worker entry points around shared application behavior. Sign-in requires the
API to be reachable under `/api` on the website's host: the website Worker's script,
[`worker.ts`](../apps/web/worker.ts), forwards `/api/*` through its `API` service binding, as the
[authentication decision](DECISIONS.md#one-origin-for-website-and-api) describes. Cloudflare runs
the script only for `/api/*` (`assets.run_worker_first`), so page loads stay static and free.

## Affected-app deployment

The website and API are independently deployable:

- A web-only change publishes only the website.
- An API-only change publishes only the API.
- A shared package change runs checks/builds and publishes every dependent app.
- Unaffected tasks should be skipped or restored from cache through Nx.

The TEST workflow compares the merged commit with the previous version's commit, so changes from a
failed run are deployed by the next one. [`ci-projects.test.ts`](../scripts/ci-projects.test.ts) and
[`affected-graph.test.ts`](../scripts/affected-graph.test.ts) check that shared-package changes
select every dependent app.

## Required workflows

There are exactly three principal GitHub Actions workflows, and all three exist and have run.

Give workflows, jobs, and steps descriptive names. Separate jobs and logical step groups with blank
lines.

### `execute-pr-validation.yml`

- Run for pull requests targeting `main`.
- Scope concurrency to a pull request and cancel the older run for that same PR.
- Run affected builds and relevant lint, format, type, unit, integration, and other required checks.
- Reject a missing or multiple PR release-type selection.
- Validate the PR title and each PR commit subject against the documented commit convention.

### `deploy-to-test.yml`

Implemented as follows; see its [guide](workflows/deploy-to-test/README.md) for the jobs, the queue,
and retrying.

- Run after changes merge into `main`.
- Run relevant validation, deploy affected apps to TEST, and run smoke/API/deployment verification.
- Queue deployments so two runs cannot deploy concurrently to the same TEST resources.
- A default GitHub concurrency group keeps only one waiting run and replaces older ones, so the
  workflow sets `queue: max` on its group, which keeps up to 100 waiting. GitHub describes the order
  as first-in, first-out but does not guarantee it; a run whose commit a later version already
  contains therefore deploys nothing.
- Generate release notes and create a GitHub pre-release tag only after successful deployment and
  required verification.

### `deploy-to-prod.yml`

Implemented as follows; see its [guide](workflows/deploy-to-prod/README.md) for eligibility, the
rollback checks, and retrying.

- Run only through `workflow_dispatch`, with a Git tag selected as the workflow reference.
- Reject `main` and all branch references; validate that the tag exists and is eligible for PROD.
- For a normal release, deploy the selected validated tag, run production verification/smoke tests,
  then promote the corresponding GitHub pre-release to a release.
- Support an explicitly selected rollback to an older tag that was previously deployed successfully
  to PROD, subject to the rollback safeguards below.
- Keep TEST and PROD credentials separate and protect GitHub environments as appropriate.

## Production history and rollback

- A successfully deployed tag must not be deployed again as a normal release. It may be redeployed
  as an explicitly selected rollback.
- A failed deployment must remain retryable.
- Before rollback, verify that the older application release is compatible with the current database
  schema. Stop if compatibility is unknown or unsafe; database restoration or reverse migrations are
  separate, deliberate operations.
- Run production verification after rollback and record it durably as a rollback. Do not create or
  promote a duplicate release for it.
- Never promote a release before a successful PROD deployment.

How the workflow meets these rules:

| Rule                      | Mechanism                                                                                                                                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Durable record of success | The version's GitHub release: it stays a pre-release until a `release` run has deployed and verified it, and is promoted only then. A workflow run's existence proves nothing. |
| Attempt history           | GitHub's deployment records for the `prod` environment, one for each run that reaches the deploy job, with a description naming the operation and the apps deployed.           |
| No second normal release  | A version that is no longer a pre-release is refused for `release`.                                                                                                            |
| Retry                     | A failed run promotes nothing, so the version stays eligible; apps already at the version are skipped.                                                                         |
| Rollback target           | Only a promoted release is accepted for `rollback`.                                                                                                                            |
| Database compatibility    | The migration files must be the same, or the version the PROD API runs only has more of them, each marked as safe for earlier versions. Anything else stops the run.           |

The compatibility rule is deliberately strict: a difference in migrations stops a rollback, unless
the running version only adds migrations whose first line is

```sql
-- Earlier versions keep working after this migration.
```

Write that line only when it is true of the code as well as of the structure: the migration only
adds tables, or columns that may stay empty; nothing it adds can make a write or a deletion by the
earlier version fail; and the earlier version can read every value the new one stores. After such a
rollback the database keeps the additions, and the earlier version ignores them. The rule compares
what each version expects, not what the database contains. A rollback uses the check of the version
it goes back to, so the marker helps only with targets that already have this rule.

## Database migrations

Both deployment workflows apply the API's pending D1 migrations with
`wrangler d1 migrations apply DB --env <environment> --remote` just before they deploy the API, and
only when the API is deployed. Wrangler records applied migrations in the database's `d1_migrations`
table and applies the rest in file order. A failed migration stops the run before the new code is
deployed and no version is created. Migrations must therefore keep the running code working: add
tables and columns, and never remove or rename what the previous version reads. D1 keeps 7 days of
point-in-time history. That, or a copy taken beforehand, is the only way back from a bad migration;
see the [migration](RUNBOOKS.md#database-migration) and [recovery](RUNBOOKS.md#recover-the-database)
runbooks.
