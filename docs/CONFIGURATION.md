# Environment Configuration

## Status

One optional safeguard variable is implemented for local work. Names for the deployed environments are reserved below, and the TEST and PROD sections of the two `wrangler.json` files set `RENT_HUB_ENV` and the `DB` binding. The TEST Workers are deployed with these values, but no code reads them yet. The `test` GitHub environment holds the deployment token and the account identifier. Each environment's addresses are the `API_URL` and `WEB_URL` values at the top of its workflow file, [`deploy-to-test.yml`](../.github/workflows/deploy-to-test.yml) and [`deploy-to-prod.yml`](../.github/workflows/deploy-to-prod.yml). The `prod` GitHub environment requires the owner's approval. Extend the inventory with each application and infrastructure adapter; do not guess variable names in active setup instructions.

## Inventory

| Name           | Purpose                                                                                                                                          | Required | Environment scope             | Safe example | Configured in                 |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | ----------------------------- | ------------ | ----------------------------- |
| `RENT_HUB_ENV` | Safeguard for local work: the local data commands, the local Node API server, and the API tests stop when it is set to any value except `local`. | No       | Local development and CI only | `local`      | The developer's shell, if set |

`RENT_HUB_ENV` does not select resources. Local data locations are fixed inside `apps/api/.local/`, and the local commands accept no paths, credentials, or provider bindings. The Worker entry point does not read the variable. The Worker entry point reads no configuration at all yet. The local Node server takes no configuration either: its application origin (`http://localhost:3000`), port, password cost, and development-only hashing key are constants in [`node-main.ts`](../apps/api/src/node-main.ts).

### Reserved for TEST and PROD

`RENT_HUB_ENV`, `DB`, and `CLOUDFLARE_ACCOUNT_ID` are configured for TEST and PROD. `CLOUDFLARE_API_TOKEN` is configured for TEST; the PROD token is the owner's step and is not confirmed here. The names are fixed now so that the [environment check](../scripts/README.md#check-environmentsts) and later adapters agree. Secret values are never recorded here.

| Name                    | Purpose                                                                                                          | Required                            | Environment scope             | Safe example                 | Configured in                                                          |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ----------------------------- | ---------------------------- | ---------------------------------------------------------------------- |
| `RENT_HUB_ENV`          | Names the environment a Worker belongs to. The environment check requires it to match its configuration section. | Yes, in every environment section   | TEST and PROD                 | `test`                       | `vars` in the environment's section of `wrangler.json`                 |
| `DB`                    | D1 database binding for the API. The local D1 tests already use this name.                                       | Yes, once the API uses the database | TEST and PROD                 | Database `rent-hub-test`     | `d1_databases` in the environment's section of the API `wrangler.json` |
| `FILES`                 | R2 bucket binding for private documents.                                                                         | Yes, once documents are implemented | TEST and PROD                 | Bucket `rent-hub-files-test` | `r2_buckets` in the environment's section of the API `wrangler.json`   |
| `CLOUDFLARE_ACCOUNT_ID` | Tells Wrangler which Cloudflare account a deployment targets.                                                    | Yes, for deployment                 | TEST and PROD, the same value | Not applicable               | Variable in the matching GitHub environment                            |
| `CLOUDFLARE_API_TOKEN`  | Secret credential Wrangler uses to deploy to that account.                                                       | Yes, for deployment                 | TEST and PROD, one value each | Never recorded               | Secret in the matching GitHub environment                              |

| `APP_ORIGIN` | The website's origin; the API rejects changes from any other origin and builds email links with it. Read only by the workerd test fixture so far. | Yes, once authentication is deployed | TEST and PROD | `https://rent-hub.example` | `vars` in the environment's section of the API `wrangler.json` |
| `IDENTIFIER_KEY` | Secret key for hashing rate-limit keys. Read only by the workerd test fixture so far. | Yes, once authentication is deployed | TEST and PROD, one value each | Never recorded | Secret of the API Worker in that environment |
| `PASSWORD_ITERATIONS` | PBKDF2 cost for new password hashes. Read only by the workerd test fixture so far. | Yes, once authentication is deployed | TEST and PROD | `600000` | `vars` in the environment's section of the API `wrangler.json` |

Email-provider and malware-scanning settings are not named yet; add them with their decisions. Database and bucket identifiers are configuration, not secrets, and appear in `wrangler.json` once the resources exist: they name a resource but give no access to it without a deployment token.

## Separation

TEST and PROD must use separate configuration and credentials, including:

- Database and storage bindings.
- Authentication/signing secrets.
- API credentials.
- Email credentials.
- Environment-specific URLs and feature configuration.

Local development must use local/test resources and must not require PROD credentials.

`node scripts/check-environments.ts` enforces the separation it can see in committed Cloudflare configuration; the [deployment guide](DEPLOYMENT.md#cross-environment-safeguards) lists what it covers and what it cannot.

## Secret handling

- Commit only documented variable names and safe placeholder examples.
- Never commit secret values, `.env` files, production credentials, or private keys.
- Supply secrets through the environment's secret manager; do not print them in logs.
- Rotate credentials without changing application/domain code.

## Documentation requirement

When configuration is implemented, maintain a table for each variable containing its name, purpose, required/optional status, environment scope, safe example (if applicable), and the place where its value is configured. Keep values out of the documentation.
