# Operations and Runbooks

## Status

No deployed application exists yet. The [Cloudflare rebuild](#rebuild-the-cloudflare-environments) runbook is partly verified; the other runbooks must be completed and tested before production use.

## Required runbooks

### Deploy to TEST

Document how a merge to `main` enters the reliable TEST deployment queue, how affected apps are selected, how the deployment is verified, and how a failed deployment is diagnosed. Do not describe a GitHub Actions concurrency group as a FIFO queue.

### Deploy to PROD

Document manual dispatch from an eligible Git tag, validation of the tag, environment approval/credentials, smoke tests, release promotion, and durable recording of successful deployment.

### Roll back PROD

Document how to explicitly select an older tag previously deployed successfully to PROD, verify the intended rollback and its database-schema compatibility, deploy it, run smoke tests, record the rollback, and communicate the result. Stop when database compatibility is unknown or unsafe; database restoration or reverse migrations require a separate deliberate operation. Do not create or promote a duplicate release for a rollback. A failed deployment must be retryable; a successful tag must not be redeployed as a normal release.

### Database migration

Document migration review, TEST application and verification, production backup/recovery considerations, execution, post-migration checks, and recovery limitations before applying schema changes to PROD.

### Restore a deleted record

Document how an authorized user restores a record within the 30-day retention window and how to verify related documents and child records. After the retention period, the record is permanently deleted and cannot be restored through the application.

Implemented so far: restore exists only as an [API endpoint](API.md#implemented-deleted-items-and-activity-endpoints); there is no page for it, and no business record can be deleted yet. The purge logs `api.lifecycle.purge.completed` after each run and `api.lifecycle.purge.item_failed` for each record it could not remove; a failed record is retried on the next run. A record that keeps failing needs investigation of its file objects, because it holds a place in every run of 25.

### Authentication and account access

Document registration/email verification, password recovery, account invitations, membership/access changes, token revocation, and incident response. Test the normal authentication flow; never use an authentication bypass.

### Secrets and service incidents

Document how to rotate compromised credentials, investigate service/provider errors, protect logs from sensitive data, and verify environment isolation.

## Rebuild the Cloudflare environments

Use this when a Cloudflare resource, or the whole account, has been lost and must be created again. Each step says whether it has been run for this project. Do TEST first and PROD only after TEST works.

### What a rebuild can and cannot bring back

| Item                                 | Where it lives                                    | After a loss                                  |
| ------------------------------------ | ------------------------------------------------- | --------------------------------------------- |
| Worker code and settings             | This repository                                   | Deployed again from the repository            |
| Database structure                   | [`apps/api/migrations/`](../apps/api/migrations/) | Applied again to a new database               |
| Database identifiers                 | The two `wrangler.json` files                     | Replaced by the new identifiers and committed |
| Deployment tokens and Worker secrets | Cloudflare and GitHub only                        | Created again; no old value is needed         |
| Database contents                    | Cloudflare D1 only                                | Lost, unless a copy was exported beforehand   |
| Uploaded files                       | Cloudflare R2 only, once documents exist          | Lost, unless a copy was kept                  |

D1 keeps seven days of history for a database that still exists. It does not bring back a deleted database. No export or backup procedure exists yet; define and test one before PROD holds real data.

### Steps

1. **Account.** Sign in to Cloudflare, enable two-factor authentication, and confirm the account is on Workers Free and has a `workers.dev` subdomain. Checked on 2026-12-08, when two-factor authentication was off.
2. **Wrangler.** Use Node.js 24 and run `npx wrangler login`, then `npx wrangler whoami` to confirm the account. Run on 2026-12-08.
3. **Database.** Run `npx wrangler d1 create rent-hub-<environment> --jurisdiction=eu`. The jurisdiction cannot be added later. Confirm it with `npx wrangler d1 info rent-hub-<environment>`. Run for TEST on 2026-12-08.
4. **Configuration.** Put the new `database_id` in the environment's section of [`apps/api/wrangler.json`](../apps/api/wrangler.json), run `npm run check:environments`, and commit through a pull request. Done for TEST on 2026-12-08.
5. **Deployment token.** In the Cloudflare profile, create an API token for this environment only, limited to the account, with Workers Scripts Edit, D1 Edit, Account Settings Read, User Details Read, and Memberships Read. Not confirmed for this project.
6. **GitHub environment.** Create the `test` or `prod` environment in the repository settings, store the token as the secret `CLOUDFLARE_API_TOKEN` and the account identifier as the variable `CLOUDFLARE_ACCOUNT_ID`, and add required reviewers to `prod`. Not confirmed for this project.
7. **Database structure, Worker secrets, and deployment.** Not possible yet: no command applies the migrations to D1, the Worker does not use the database, and no deployment workflow exists. Add these steps here when they are built and tested.
8. **Files.** R2 is not in use. When it is, the owner accepts its billing first, then creates the bucket with `npx wrangler r2 bucket create rent-hub-files-<environment> --jurisdiction eu`. Never run for this project.

### Keeping this safe in a public repository

This runbook and the committed configuration contain names and identifiers only. A database identifier or account identifier gives no access without a token. Never write a token, a Worker secret, or a password here or in any committed file; they belong only in Cloudflare and in the GitHub environment secrets. No secret needs a private backup, because a rebuild creates new ones. If a token is ever exposed, revoke it in the Cloudflare profile and create a new one.

## Completion rule

Every runbook must use implemented commands and actual environment names. Replace this planning document with verified procedures before the first production release.
