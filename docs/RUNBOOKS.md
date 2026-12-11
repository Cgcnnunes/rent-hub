# Operations and Runbooks

## Status

TEST runs the whole API and the website's static pages; PROD runs the API's health check and the
website. The first PROD release, `v0.2.3`, was deployed on 2026-12-08. The
[Deploy to TEST](#deploy-to-test) and [Cloudflare rebuild](#rebuild-the-cloudflare-environments)
runbooks describe what exists and say what is not yet verified; the other runbooks must be completed
and tested before production use.

## Required runbooks

### Deploy to TEST

Merging a pull request into `main` starts the
[TEST deployment workflow](workflows/deploy-to-test/README.md). Nothing is done by hand.

1. **Follow the run.** Open the repository's Actions tab and the newest **Deploy to TEST** run. Runs
   deploy one at a time; a waiting run is shown as pending.
2. **Check the result.** A successful run ends with a new pre-release on the repository's Releases
   page. Its notes list the included pull requests, their release types, and the apps that were
   deployed. TEST is at `https://rent.test.cgcn.app` and
   `https://rent-hub-api-test.cgcnnunes.workers.dev`.
3. **If a run fails,** open the failed job and its first failing step, and use the
   [troubleshooting table](workflows/deploy-to-test/README.md#failure-and-troubleshooting). A failed
   run creates no version.
4. **Retry.** Either merge a fix, whose run also deploys everything the failed run would have, or
   re-run the newest failed run. Before deploying, a re-run checks that its plan is still current
   and stops if a later version exists.
5. **Check TEST by hand, if needed.** After `npx wrangler login`, run
   `node scripts/verify-deployment.ts` with the options shown in the
   [script reference](../scripts/README.md#verify-deploymentts).

The queue is a GitHub concurrency group with `queue: max`. Which apps are deployed is decided by
comparing with the previous version's commit through the Nx project graph.

Verified so far: on 2026-12-08 the first complete run deployed both apps, verified them, and created
the pre-release `v0.1.0`. Not yet observed: two runs waiting on each other, and a retry after a real
failure. Record the first of each here.

### Deploy to PROD

Written from the [PROD deployment workflow](workflows/deploy-to-prod/README.md).

Verified so far: on 2026-12-08 the first release, `v0.2.3`, followed these steps. The check passed,
the run waited for the owner's approval, both apps were deployed and verified, the pre-release
became the latest release, and the PROD deployment history shows "release of v0.2.3; apps deployed:
api,web". The run took about six minutes, five of them waiting for approval. Not yet observed: a
release that deploys only one app, a failed run, a retry, and a rollback.

1. **Choose the version.** On the repository's Releases page, pick a pre-release created by the TEST
   workflow. It must be newer than the latest release.
2. **Start the workflow.** In the Actions tab open **Deploy to PROD**, choose **Run workflow**,
   select the version tag under "Use workflow from" (not a branch), and leave the operation as
   `release`. From a terminal:
   `gh workflow run deploy-to-prod.yml --ref <tag> -f operation=release`.
3. **Approve.** The first job checks the version. If it passes, GitHub asks the owner to approve the
   `prod` environment; open the run and choose **Review deployments**.
4. **Check the result.** A successful run ends with the version shown as the latest release, and
   PROD answering at `https://rent.cgcn.app` and `https://rent-hub-api-prod.cgcnnunes.workers.dev`.
5. **If it fails,** use the
   [troubleshooting table](workflows/deploy-to-prod/README.md#failure-and-troubleshooting). Nothing
   is promoted by a failed run, so run it again when the cause is fixed. If PROD is left running a
   version that failed verification, either retry or roll back.

Versions older than the workflow itself (`v0.1.0` and `v0.1.1`) cannot be deployed: their tags do
not contain the workflow file.

A run started from a branch cannot reach PROD. The workflow's first job rejects anything that is not
a version tag, and the `prod` environment independently accepts deployments only from tags matching
`v*`, so a branch whose copy of the workflow was changed is rejected by GitHub as well. Only a
repository administrator can bypass the environment rules.

### Roll back PROD

Never performed; record the first real rollback here.

1. **Choose the target.** It must be shown as a release, not a pre-release: only versions that a
   `release` run deployed and verified qualify.
2. **Start the workflow** as above, selecting the older tag and the operation `rollback`, and
   approve it.
3. **If the run stops at the database check,** the target's migrations differ from those of the
   running version, or the running version is unknown. Do not work around it. Restoring the database
   or reversing migrations is a separate decision with its own procedure, which does not exist yet.
4. **Check the result.** PROD answers at the addresses above, the Releases page is unchanged, and
   the `prod` deployment record of the run is described as a rollback.
5. **Tell users** if the rollback removed something they could see.

A rollback runs the workflow and checks of the older version, because GitHub takes the workflow file
from the selected tag.

### Database migration

The deployment workflows apply pending migrations before deploying the API; see
[Deployment](DEPLOYMENT.md#database-migrations). A failed migration stops the run, and the next run
tries again. Not yet observed: the first migration of the TEST and PROD databases. Still to document
before PROD holds real data: migration review, backup and point-in-time recovery, and post-migration
checks.

### Set the API Worker's secret

Do this once for each environment before its API is used, and again to rotate the key. From
`apps/api`, after `npx wrangler login`:

1. Run `npx wrangler secret put IDENTIFIER_KEY --env test` (or `--env prod`) and paste a new random
   value of at least 32 characters, such as the output of `openssl rand -base64 32`. Never reuse a
   value between environments, and never store it anywhere else.
2. Check that `https://rent-hub-api-test.cgcnnunes.workers.dev/api/v1/me` answers `401`, not `503`.
   A `503` means a setting is still missing; the Worker's logs name it in the
   `api.worker.configuration.invalid` event.

Changing the key ends no session and loses no data; current rate-limit counts start again.

Done for TEST and for PROD on 2026-12-11: each key was generated on a developer machine and piped
into `wrangler secret put` without being shown or stored. TEST's `/api/v1/me` then answered `401`.
On PROD the command stored the key in a new Worker version without deploying it, because PROD still
ran its first release; the next PROD release deploys it, and its smoke checks fail with `503` if it
is missing.

### The deployment check account

Every TEST deployment signs in with the synthetic account `deployment-check@example.test`; see the
[workflow guide](workflows/deploy-to-test/README.md#flow). It holds no records. Its password exists
only in the `DEPLOYMENT_CHECK_PASSWORD` secret of the `test` GitHub environment, beside
`DEPLOYMENT_CHECK_EMAIL`. Created on 2026-12-11: the password was generated, stored as the secret,
and used to register without being shown, and the confirmation link was read from the email outbox.

If the check fails with a refused sign-in, set a new password. The address cannot receive email, so
from `apps/api` deploy TEST by hand with
`npx wrangler deploy --env test --var EMAIL_DELIVERY:outbox`, request a password reset for the
address on the TEST website, read the link as described below, redeploy TEST from `main` with the
[Deploy to TEST workflow](workflows/deploy-to-test/README.md), then choose a new random password,
and store it with `gh secret set DEPLOYMENT_CHECK_PASSWORD --env test`. Do not use the account for
anything else: five failed sign-ins block it for 15 minutes, which would fail a deployment.

### Switch on email sending

The API sends through Cloudflare Email Service, chosen on 2026-12-11. TEST and PROD send from
`noreply@cgcn.app`, the owner's domain, onboarded on 2026-12-11. Verified destination addresses
belong to the account, so both environments reach the same addresses. The service is in beta:
recheck its [documentation](https://developers.cloudflare.com/email-service/) first.

1. **Get the domain** through Cloudflare, or move its DNS to Cloudflare, in the same account as the
   Workers.
2. **Onboard it for sending** under Compute → Email Service → Email Sending → Onboard Domain.
   Cloudflare adds MX, SPF, and DKIM records on the `cf-bounce` subdomain and, if the domain has
   none, a DMARC record with `p=reject`; the domain's own MX records are unchanged. If other
   services send email as the domain, check that their emails still arrive.
3. **Verify each recipient.** On Workers Free, Email Service sends only to addresses verified in the
   account: add each family member's address under Compute → Email Service → Email Routing →
   Destination Addresses and have them open the link Cloudflare sends. Addresses stay in the
   Cloudflare account and are never committed. Any other address is refused with
   `E_RECIPIENT_PLAN_RESTRICTED`, logged as `api.email.failed`, and the request that tried to send
   answers `500`.
4. **Configure the Worker.** In the environment's section of the API `wrangler.json`, add
   `"send_email": [{ "name": "EMAIL" }]`, set `EMAIL_DELIVERY` to `cloudflare`, and set `EMAIL_FROM`
   to an address on the domain. The next deployment applies it.
5. **Check** by requesting a password reset for a verified address and opening the email.

### A usage warning arrives

The PROD API emails the owner, from `noreply@cgcn.app`, when the account used 70% or more of a free
allowance on the previous UTC day; see
[usage warning thresholds](DECISIONS.md#usage-warning-thresholds). Set up on 2026-12-11: the token,
named `RENT_HUB_USAGE_CLOUDFLARE_API_TOKEN` in the owner's Cloudflare profile with only Account
Analytics Read, and the owner's verified address are the PROD secrets `USAGE_API_TOKEN` and
`USAGE_ALERT_TO`, never recorded elsewhere.

1. **Read the email.** Each line names the measure, the amount used, the allowance, and the level; a
   database size names its database identifier.
2. **Find the cause** on the Cloudflare dashboard: Workers & Pages for requests, Storage & databases
   → D1 for rows and size. The other project on the account counts toward the same allowances.
3. **Act before the limit.** A Worker request or D1 row limit stops the service until 00:00 UTC; it
   does not charge. A repeated warning means the family's use has outgrown Workers Free: lower the
   load, or decide on the paid plan.
4. **If no warning ever arrives**, check the daily run in the PROD API Worker's logs:
   `api.usage.checked` with the number of warnings, or `api.usage.failed` with the error name. A
   refused token or a deleted alert address fails the run there.

To replace the token, roll it in the Cloudflare profile and store the new value with
`npx wrangler secret put USAGE_API_TOKEN --env prod` from `apps/api`. Removing `USAGE_ACCOUNT_ID`
from the PROD section of the API `wrangler.json` turns the check off; the secrets alone do nothing.

### Read an email on TEST

TEST sends its emails; on Workers Free they reach only verified addresses, so test with the owner's
own addresses. The `email_outbox` table holds only emails TEST recorded before sending was switched
on, or during a deployment with `EMAIL_DELIVERY` `outbox`, and keeps them for seven days. To open a
confirmation, password reset, or invitation link, from `apps/api`:

`npx wrangler d1 execute DB --env test --remote --command "SELECT created_at, subject, body FROM email_outbox WHERE recipient = '<address>' ORDER BY created_at DESC LIMIT 1"`

Use only synthetic addresses on TEST: anyone who can read the TEST database can use these links.

### Restore a deleted record

Document how an authorized user restores a record within the 30-day retention window and how to
verify related documents and child records. After the retention period, the record is permanently
deleted and cannot be restored through the application.

Implemented so far: restore exists only as an
[API endpoint](API.md#implemented-deleted-items-and-activity-endpoints); there is no page for it,
and no business record can be deleted yet. The purge logs `api.lifecycle.purge.completed` after each
run and `api.lifecycle.purge.item_failed` for each record it could not remove; a failed record is
retried on the next run. A record that keeps failing needs investigation of its file objects,
because it holds a place in every run of 25.

### Authentication and account access

Document registration/email verification, password recovery, account invitations, membership/access
changes, token revocation, and incident response. Test the normal authentication flow; never use an
authentication bypass.

### Secrets and service incidents

Document how to rotate compromised credentials, investigate service/provider errors, protect logs
from sensitive data, and verify environment isolation.

## Rebuild the Cloudflare environments

Use this when a Cloudflare resource, or the whole account, has been lost and must be created again.
Each step says whether it has been run for this project. Do TEST first and PROD only after TEST
works.

### What a rebuild can and cannot bring back

| Item                                 | Where it lives                                    | After a loss                                  |
| ------------------------------------ | ------------------------------------------------- | --------------------------------------------- |
| Worker code and settings             | This repository                                   | Deployed again from the repository            |
| Database structure                   | [`apps/api/migrations/`](../apps/api/migrations/) | Applied again to a new database               |
| Database identifiers                 | The two `wrangler.json` files                     | Replaced by the new identifiers and committed |
| Deployment tokens and Worker secrets | Cloudflare and GitHub only                        | Created again; no old value is needed         |
| Database contents                    | Cloudflare D1 only                                | Lost, unless a copy was exported beforehand   |
| Uploaded files                       | Cloudflare R2 only, once documents exist          | Lost, unless a copy was kept                  |

D1 keeps seven days of history for a database that still exists. It does not bring back a deleted
database. No export or backup procedure exists yet; define and test one before PROD holds real data.

### Steps

1. **Account.** Sign in to Cloudflare, enable two-factor authentication, and confirm the account is
   on Workers Free and has a `workers.dev` subdomain. Checked on 2026-12-08, when two-factor
   authentication was off.
2. **Wrangler.** Use Node.js 24 and run `npx wrangler login`, then `npx wrangler whoami` to confirm
   the account. Run on 2026-12-08.
3. **Database.** Run `npx wrangler d1 create rent-hub-<environment> --jurisdiction=eu`. The
   jurisdiction cannot be added later. Confirm it with
   `npx wrangler d1 info rent-hub-<environment>`. Run for TEST on 2026-12-08.
4. **Configuration.** Put the new `database_id` in the environment's section of
   [`apps/api/wrangler.json`](../apps/api/wrangler.json), run `npm run check:environments`, and
   commit through a pull request. Done for TEST on 2026-12-08.
5. **Deployment token.** In the Cloudflare profile, create an API token for this environment only,
   limited to the account, with Workers Scripts Edit, D1 Edit, Account Settings Read, User Details
   Read, and Memberships Read, plus Zone Read on the `cgcn.app` zone so Wrangler can find the
   website's Custom Domain. Not confirmed for this project.
6. **GitHub environment.** Create the `test` or `prod` environment in the repository settings, store
   the token as the secret `CLOUDFLARE_API_TOKEN` and the account identifier as the variable
   `CLOUDFLARE_ACCOUNT_ID`, and add required reviewers to `prod`. On `prod`, also restrict
   deployments to selected tags with the pattern `v*` (Deployment branches and tags). Confirmed for
   this project on 2026-12-08: both environments exist, `prod` has the owner as required reviewer
   and the `v*` tag rule, and administrators may bypass the rules.
7. **Deployment.** For TEST, re-run the newest [Deploy to TEST](#deploy-to-test) run, or merge a
   pull request. If the version tags still exist but the Workers are gone, deploy by hand instead:
   after `npm ci` and `npm run build`, run `npx wrangler deploy --env test --message <commit>` in
   `apps/api` and then in `apps/web`. Run by hand on 2026-12-08. For PROD, run the
   [Deploy to PROD](#deploy-to-prod) workflow for the latest release with the operation `rollback`;
   if no Worker exists, the plan deploys both apps.
8. **Database structure and Worker secrets.** Not possible yet: no command applies the migrations to
   D1, and the Worker neither uses the database nor reads a secret. Add these steps here when they
   are built and tested.
9. **Files.** R2 is not in use. When it is, the owner accepts its billing first, then creates the
   bucket with `npx wrangler r2 bucket create rent-hub-files-<environment> --jurisdiction eu`. Never
   run for this project.

### Keeping this safe in a public repository

This runbook and the committed configuration contain names and identifiers only. A database
identifier or account identifier gives no access without a token. Never write a token, a Worker
secret, or a password here or in any committed file; they belong only in Cloudflare and in the
GitHub environment secrets. No secret needs a private backup, because a rebuild creates new ones. If
a token is ever exposed, revoke it in the Cloudflare profile and create a new one.

## Completion rule

Every runbook must use implemented commands and actual environment names. Replace this planning
document with verified procedures before the first production release.
