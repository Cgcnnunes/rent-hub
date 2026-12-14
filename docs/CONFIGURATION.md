# Environment Configuration

## Status

The API Worker reads its configuration from its Worker variables, secrets, and bindings, and checks
every value before it serves anything but the health check. The TEST and PROD sections of the API's
`wrangler.json` set every variable below except the secret `IDENTIFIER_KEY`, which the owner sets
once per environment with Wrangler; see the [runbook](RUNBOOKS.md#set-the-api-workers-secret). The
`test` GitHub environment holds the deployment token and the account identifier. Each environment's
addresses are the `API_URL` and `WEB_URL` values at the top of its workflow file,
[`deploy-to-test.yml`](../.github/workflows/deploy-to-test.yml) and
[`deploy-to-prod.yml`](../.github/workflows/deploy-to-prod.yml). The `prod` GitHub environment
requires the owner's approval. Extend the inventory with each application and infrastructure
adapter; do not guess variable names in active setup instructions.

## Local inventory

| Name           | Purpose                                                                                                                                          | Required | Environment scope             | Safe example | Configured in                 |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | ----------------------------- | ------------ | ----------------------------- |
| `RENT_HUB_ENV` | Safeguard for local work: the local data commands, the local Node API server, and the API tests stop when it is set to any value except `local`. | No       | Local development and CI only | `local`      | The developer's shell, if set |

Locally, `RENT_HUB_ENV` does not select resources. Local data locations are fixed inside
`apps/api/.local/`, and the local commands accept no paths, credentials, or provider bindings. The
local Node server takes no configuration: its application origin (`http://localhost:3000`), port,
password cost, and development-only hashing key are constants in
[`node-main.ts`](../apps/api/src/node-main.ts).

## TEST and PROD inventory

The API Worker's settings are read by
[`worker-configuration.ts`](../apps/api/src/infrastructure/cloudflare/worker-configuration.ts). A
missing or invalid setting is never replaced by a default: the Worker logs
`api.worker.configuration.invalid` with the names of the settings, never their values, answers
`503 SERVICE_UNAVAILABLE` on every route except the health check, and fails its scheduled run. The
[environment check](../scripts/README.md#check-environmentsts) also rejects a secret declared as a
plain variable and `EMAIL_DELIVERY` `outbox` in PROD. Secret values are never recorded here.

| Name                        | Purpose                                                                                                                                                                                                                              | Required                          | Environment scope             | Safe example                               | Configured in                                                          |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------- | ----------------------------- | ------------------------------------------ | ---------------------------------------------------------------------- |
| `RENT_HUB_ENV`              | Names the environment a Worker belongs to: `test` or `prod`. The environment check requires it to match its section.                                                                                                                 | Yes, in every environment section | TEST and PROD                 | `test`                                     | `vars` in the environment's section of `wrangler.json`                 |
| `DB`                        | D1 database binding for the API.                                                                                                                                                                                                     | Yes                               | TEST and PROD                 | Database `rent-hub-test`                   | `d1_databases` in the environment's section of the API `wrangler.json` |
| `APP_ORIGIN`                | The website's origin, without a path; the API rejects changes from any other origin and builds email links with it.                                                                                                                  | Yes                               | TEST and PROD                 | `https://rent-hub.example`                 | `vars` in the environment's section of the API `wrangler.json`         |
| `IDENTIFIER_KEY`            | Secret key for hashing rate-limit keys. At least 32 characters.                                                                                                                                                                      | Yes                               | TEST and PROD, one value each | Never recorded                             | Secret of the API Worker in that environment                           |
| `PASSWORD_ITERATIONS`       | PBKDF2 cost for new password hashes, a whole number up to 100,000, the most deployed Workers accept; see [Security](SECURITY.md#passwords).                                                                                          | Yes                               | TEST and PROD                 | `100000`                                   | `vars` in the environment's section of the API `wrangler.json`         |
| `EMAIL_DELIVERY`            | How emails leave the API: `cloudflare` sends them through Cloudflare Email Service; `outbox` records them in the database without sending, and is refused in PROD.                                                                   | Yes                               | TEST and PROD                 | `cloudflare`                               | `vars` in the environment's section of the API `wrangler.json`         |
| `EMAIL`                     | Cloudflare Email Service binding the API sends through.                                                                                                                                                                              | With `cloudflare` delivery        | TEST and PROD                 | Binding `EMAIL`                            | `send_email` in the environment's section of the API `wrangler.json`   |
| `EMAIL_FROM`                | Sender address, on the owner's domain onboarded for Email Service.                                                                                                                                                                   | With `cloudflare` delivery        | TEST and PROD                 | `noreply@cgcn.app`                         | `vars` in the environment's section of the API `wrangler.json`         |
| `FILES`                     | R2 bucket binding for private documents. Bound in TEST, not yet in PROD. While `SCANNER_URL` is not set, uploads answer `503 UPLOADS_UNAVAILABLE`.                                                                                   | No; with `FILES_LIMIT_BYTES`      | TEST and PROD                 | Bucket `rent-hub-files-test`               | `r2_buckets` in the environment's section of the API `wrangler.json`   |
| `FILES_LIMIT_BYTES`         | The most bytes all accounts of the environment may store together, at most 10000000000. The API refuses uploads above it, because R2 has no spending cap. TEST and PROD share one allowance, so their limits together stay below it. | With `FILES`                      | TEST and PROD                 | `1000000000` in TEST, `8000000000` in PROD | `vars` in the environment's section of the API `wrangler.json`         |
| `SCANNER_URL`               | Address of the malware scanner service on Google Cloud Run, an HTTPS origin without a path. Setting it lets uploads in, and then needs `SCANNER_KEY` and `FILES`. Not set yet in any environment.                                    | No                                | TEST and PROD                 | `https://scanner.example`                  | `vars` in the environment's section of the API `wrangler.json`         |
| `SCANNER_KEY`               | JSON key file of the Google service account the API signs in with. The account may only call the scanner service. Without `SCANNER_URL` it has no effect.                                                                            | With `SCANNER_URL`                | TEST and PROD, one value each | Never recorded                             | Secret of the API Worker in that environment                           |
| `API`                       | Service binding of the website Worker to the API Worker of the same environment; the website forwards `/api/*` through it.                                                                                                           | Yes                               | TEST and PROD                 | Worker `rent-hub-api-test`                 | `services` in the environment's section of the website `wrangler.json` |
| `USAGE_ACCOUNT_ID`          | Cloudflare account whose free allowances the daily usage check reads; setting it turns the check on, which then needs the two secrets below.                                                                                         | No; PROD only                     | PROD                          | The account identifier                     | `vars` in the PROD section of the API `wrangler.json`                  |
| `USAGE_API_TOKEN`           | Cloudflare API token holding only Account Analytics Read, for the usage check.                                                                                                                                                       | With `USAGE_ACCOUNT_ID`           | PROD                          | Never recorded                             | Secret of the PROD API Worker                                          |
| `USAGE_ALERT_TO`            | Address the usage warnings go to; it must be verified in the account. Kept as a secret so the owner's address stays out of the public repository.                                                                                    | With `USAGE_ACCOUNT_ID`           | PROD                          | Never recorded                             | Secret of the PROD API Worker                                          |
| `DEPLOYMENT_CHECK_EMAIL`    | Address of the synthetic account the deployment signs in with.                                                                                                                                                                       | Yes, for the TEST deployment      | TEST                          | `deployment-check@example.test`            | Secret in the `test` GitHub environment                                |
| `DEPLOYMENT_CHECK_PASSWORD` | Password of that account.                                                                                                                                                                                                            | Yes, for the TEST deployment      | TEST                          | Never recorded                             | Secret in the `test` GitHub environment                                |
| `CLOUDFLARE_ACCOUNT_ID`     | Tells Wrangler which Cloudflare account a deployment targets.                                                                                                                                                                        | Yes, for deployment               | TEST and PROD, the same value | Not applicable                             | Variable in the matching GitHub environment                            |
| `CLOUDFLARE_API_TOKEN`      | Secret credential Wrangler uses to deploy to that account and apply its D1 migrations.                                                                                                                                               | Yes, for deployment               | TEST and PROD, one value each | Never recorded                             | Secret in the matching GitHub environment                              |

`CLOUDFLARE_API_TOKEN` is configured for TEST and PROD. Database and bucket identifiers are
configuration, not secrets, and appear in `wrangler.json` once the resources exist: they name a
resource but give no access to it without a deployment token.

The Worker cannot check that a database binding belongs to its environment; the environment check
covers that in committed configuration only.

## Separation

TEST and PROD must use separate configuration and credentials, including:

- Database and storage bindings.
- Authentication/signing secrets.
- API credentials.
- Email credentials.
- Environment-specific URLs and feature configuration.

Local development must use local/test resources and must not require PROD credentials.

`node scripts/check-environments.ts` enforces the separation it can see in committed Cloudflare
configuration; the [deployment guide](DEPLOYMENT.md#cross-environment-safeguards) lists what it
covers and what it cannot.

## Secret handling

- Commit only documented variable names and safe placeholder examples.
- Never commit secret values, `.env` files, production credentials, or private keys.
- Supply secrets through the environment's secret manager; do not print them in logs.
- Rotate credentials without changing application/domain code.

## Documentation requirement

When configuration is implemented, maintain a table for each variable containing its name, purpose,
required/optional status, environment scope, safe example (if applicable), and the place where its
value is configured. Keep values out of the documentation.
