# Operations and Runbooks

## Status

TEST and PROD run the whole API and the website. PROD has been released seven times: `v0.2.3` on
2026-12-08, `v0.26.0` and `v0.27.0` on 2026-12-11, `v0.28.0`, `v0.28.3`, and `v0.28.5` on
2026-12-13, and `v0.34.0` on 2026-12-14. Each runbook says which of its steps have been run and
which have not.

A [rollback](#roll-back-prod) was practised on PROD on 2026-12-13. A
[copy of PROD](#take-a-copy-of-a-database) was taken and loaded into a temporary local database on
2026-12-14. Going back in time was practised on TEST on 2026-12-13, never on PROD. Not yet tested:
loading a copy into a new Cloudflare database. Rehearse it before relying on it.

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

Verified so far:

- **First run:** on 2026-12-08 it deployed both apps, verified them, and created `v0.1.0`.
- **Two runs waiting on each other:** on 2026-12-08, twice, a run started while another was
  deploying and began its first job only after the other had finished.
- **A failure recovered by a fix:** on 2026-12-11 the run for #100 failed its smoke check, because
  the API answered `503` where the check expected `404`. It had already applied the migrations. The
  run for the fix, #101, found none left to apply, deployed both apps, and created the version.
- **A failure recovered by a re-run:** on 2026-12-11 the run for #107 failed because the website's
  previous version was still live. Its second attempt passed. Checks now repeat for up to 90
  seconds.

### Deploy to PROD

Written from the [PROD deployment workflow](workflows/deploy-to-prod/README.md).

Verified so far: on 2026-12-08 the first release, `v0.2.3`, followed these steps. The check passed,
the run waited for the owner's approval, both apps were deployed and verified, the pre-release
became the latest release, and the PROD deployment history shows "release of v0.2.3; apps deployed:
api,web". The run took about six minutes, five of them waiting for approval. `v0.26.0` and `v0.27.0`
followed the same steps on 2026-12-11, `v0.28.0`, `v0.28.3`, and `v0.28.5` on 2026-12-13, and
`v0.34.0` on 2026-12-14. `v0.28.3` was the first release to deploy only one app, the API, because
the website had not changed. Not yet observed: a failed run and a retry.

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

**No version up to `v0.28.2` can be rolled back to with this workflow.** On 2026-12-13 the first
rollback, from `v0.28.0` to `v0.27.0`, passed every check and reported success, but deployed no app:
PROD kept running `v0.28.0`. A rollback uses the scripts of the version it goes back to, so every
earlier target still has the fault.

`v0.28.3`, released the same day, is the first version with the corrected selection of apps, so it
is the oldest version that can be rolled back to. If it is broken in PROD before a newer version has
been released, release a new version with the fix or with the change reverted.

Verified so far: on 2026-12-13 PROD went from `v0.28.5` back to `v0.28.3`, and then returned to
`v0.28.5`. Each run deployed both apps and took about a minute after the owner's approval.
Cloudflare reported the chosen version for both apps, the API and the website answered, and the
Releases page did not change. Both versions had the same features and migrations. Not yet observed:
a rollback of a broken version, and a rollback stopped by the database check.

1. **Choose the target.** It must be shown as a release, not a pre-release: only versions that a
   `release` run deployed and verified qualify.
2. **Start the workflow** as above, selecting the older tag and the operation `rollback`, and
   approve it.
3. **If the run stops at the database check,** the target's migrations differ from those of the
   running version in a way that is not marked as
   [safe](DEPLOYMENT.md#production-history-and-rollback), or the running version is unknown. Do not
   work around it. Prefer a new version that fixes the problem. Going back to earlier data is a
   separate decision with its own [runbook](#recover-the-database); no reverse migrations exist.
4. **Check the result.** PROD answers at the addresses above, the Releases page is unchanged, and
   the `prod` deployment record of the run is described as a rollback and names the apps it
   deployed. If it says `none`, nothing was rolled back. The Releases page keeps showing the newest
   release as the latest, so it does not tell which version PROD runs; the deployment record does.
5. **Tell users** if the rollback removed something they could see.
6. **Go forward again** by releasing a new version with the fix. To return to a version that PROD
   ran before, select its tag and the operation `rollback` again: `release` refuses a version that
   was already released.

A rollback runs the workflow and checks of the older version, because GitHub takes the workflow file
from the selected tag.

### Database migration

The deployment workflows apply pending migrations before deploying the API; see
[Deployment](DEPLOYMENT.md#database-migrations). A failed migration stops the run, and the next run
tries again.

Verified so far: on 2026-12-11 the deployment workflows applied migrations `0001` to `0015` to the
empty TEST database, and then to the empty PROD database in the release of `v0.26.0`. The release of
`v0.27.0` found nothing to apply. Not yet observed: a migration of a database that holds data, and a
failed migration.

Before releasing a version with a new migration to PROD:

1. **Review it.** It must keep the running code working: it adds tables or columns and never removes
   or renames what the previous version reads. Unless it is marked as
   [safe for earlier versions](DEPLOYMENT.md#production-history-and-rollback), it also makes a
   [rollback](#roll-back-prod) to any earlier version impossible.
2. **See that TEST took it.** The version's TEST run lists the migration as applied.
3. **Take a copy of PROD** as [described below](#take-a-copy-of-a-database), and note the UTC time.
4. **Release**, and check in the run that each migration is marked as applied.
5. **Check the data.** Sign in to PROD and open a record of each kind the migration touched. If
   something is wrong, stop using the app and decide whether to fix it with a new version or to
   [recover the database](#recover-the-database).

### Take a copy of a database

D1 keeps seven days of history by itself, so a copy is needed only before a risky change or to keep
data for longer. Nothing takes copies automatically.

From `apps/api`, after `npx wrangler login`:

`npx wrangler d1 export DB --env prod --remote --no-schema --output <path outside the repository>`

Cloudflare states that the database answers no other request while an export runs, so choose a quiet
moment. A copy of PROD holds tenants' personal data, email addresses, and password hashes: keep it
on an encrypted disk, never in the repository or in a shared folder, and delete it when it is no
longer needed.

The copy holds the database only. Uploaded files are in R2 and nothing copies them: a file that is
gone from its bucket cannot be brought back, even if its document's row is.

Before copying PROD, check that the disk is encrypted: in PowerShell,
`(New-Object -ComObject Shell.Application).NameSpace('C:').Self.ExtendedProperty('System.Volume.BitLockerProtection')`
answers `1` when BitLocker is on.

Use `--no-schema`. A full export **cannot be loaded again**: the accounts and memberships tables
refer to each other, and the import stops with `no such table: main.account_memberships`. The
structure comes from the migrations instead.

Verified so far: on 2026-12-13 the command copied TEST in about 3 seconds, with the same number of
rows as the database in every table. The command also prints a download link that works for an hour:
do not share its output.

On 2026-12-14 TEST and then PROD were copied, in 2.0 and 2.3 seconds, on a computer with BitLocker
on. Each copy was loaded into a temporary local database with steps 2 to 4 of loading a copy
[below](#recover-the-database): all 37 tables had the same number of rows as the original, and no
reference was broken. PROD then held little data: one user, one property, and one document. The
copies and the temporary databases were deleted at once.

### Recover the database

This replaces current data with older data and cannot be undone by a deployment. Only the owner
decides it, and it is never part of a rollback.

**Within seven days, and the database still exists:** go back in time. Everything saved after the
chosen moment is lost, for every account.

1. Tell the users to stop using the app.
2. From `apps/api`, run `npx wrangler d1 time-travel info DB --env prod` and write down the current
   bookmark. It is the way back if the recovery makes things worse.
3. Run
   `npx wrangler d1 time-travel restore DB --env prod --timestamp=<UTC time, such as 2026-12-13T09:00:00Z>`,
   with a time just before the damage, and confirm. It prints the bookmark that undoes the restore;
   write that down too.
4. Run `npx wrangler d1 migrations list DB --env prod --remote`. Migrations applied after that
   moment are pending again, and the code that needs them fails until they are applied.
5. Sign in and check the records. Records deleted since then are back, and changes made since then
   are gone.

Verified so far: on 2026-12-13 steps 2 to 4 were practised on TEST. After an account was renamed and
a user added, the restore took about 4 seconds, both changes were gone, and a new copy was identical
to the one taken before. No migration was pending, and the API answered afterwards. The owner then
signed in to TEST. Not practised: undoing a restore, going back past a migration, and anything on
PROD.

**The database is gone, or the damage is older than seven days:** load a copy into a new database.

1. Create the database and its configuration with steps 3 and 4 of the
   [rebuild runbook](#rebuild-the-cloudflare-environments).
2. Check out the version that was running when the copy was taken, with the new configuration, and
   apply its migrations: `npx wrangler d1 migrations apply DB --env prod --remote`.
3. Remove the lines of the two bookkeeping tables from the copy, because the migrations have already
   filled them: `grep -vE '^INSERT INTO "(d1_migrations|sqlite_sequence)"' copy.sql > data.sql`
4. Load it: `npx wrangler d1 execute DB --env prod --remote --file data.sql`.
5. Compare the number of rows of a few tables with the copy, then deploy and sign in.
6. Delete `data.sql` and, when it is no longer needed, the copy.

Rehearsed on 2026-12-13 in local D1 with the synthetic seed: steps 2 to 4 gave the same number of
rows in every table and no broken reference. Without step 3 the load stops with
`UNIQUE constraint failed: d1_migrations.id`. On 2026-12-14 the same steps loaded copies of TEST and
PROD into local D1. Never loaded into a remote database.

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
ran its first release; the release of `v0.26.0` deployed it, and PROD's `/api/v1/me` answered `401`
on 2026-12-13.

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

### Set up the malware scanner

Done on 2026-12-14 for TEST, in the Google project `rent-hub-test` (number `95641159410`), and for
PROD, in `rent-hub-prod` (`203332788124`), both in the region `europe-west1`. The workflows for
[TEST](workflows/deploy-scanner-to-test/README.md) and
[PROD](workflows/deploy-scanner-to-prod/README.md) then keep the services up to date. To do it again
for another environment, with the Google Cloud command line signed in as the owner:

1. **Switch on** the Cloud Run, Artifact Registry, IAM, IAM Credentials, and Security Token APIs.
2. **Create three service accounts**: `scanner-runtime`, which the service runs as and which has no
   role; `scanner-caller` for the API; and `scanner-deployer` for GitHub.
3. **Create the image repository** `rent-hub` with a cleanup policy that keeps the two newest images
   and deletes others older than a day.
4. **Trust GitHub**: a workload identity pool `github` with a provider for
   `https://token.actions.githubusercontent.com`, limited by the condition
   `assertion.repository_id == '1453233329' && assertion.ref == 'refs/heads/main'`. Let that
   repository use `scanner-deployer` with the role Workload Identity User.
5. **Create the service** `scanner` from Google's sample image with `--no-allow-unauthenticated`, at
   most one instance, and `scanner-runtime` as its account.
6. **Give access on the single resource, never on the project**: on the service, Cloud Run Invoker
   to `scanner-caller` and Cloud Run Developer to `scanner-deployer`; on the image repository,
   Artifact Registry Writer to `scanner-deployer`; on `scanner-runtime`, Service Account User to
   `scanner-deployer`.
7. **Store the API's key**: create a key of `scanner-caller`, pass the file to
   `npx wrangler secret put SCANNER_KEY --env <environment>` from `apps/api`, and delete the file.
   On PROD use `npx wrangler versions secret put` instead: it leaves the running version, and the
   commit a release reads from it, as they are, and the next release starts to use the key.
8. **Check** that the service answers `403` without a sign-in and not with one. New roles and keys
   can take some minutes to work.
9. **Set `SCANNER_URL`** in the API `wrangler.json`.

To replace the key, repeat step 7, check that an upload works, and then delete the old key with
`gcloud iam service-accounts keys delete`.

When uploads answer `503 SCAN_UNAVAILABLE`, the API's log has `api.scan.failed` with the kind of
error and, if the service answered, its status: `403` means a missing role or a replaced key, `503`
signatures that are too old or ClamAV not working, and `TimeoutError` a service that did not answer
in 90 seconds.

### The Google Cloud trial ends

The malware scanner runs in the owner's Google Cloud account, opened on 2026-12-14 with a free trial
of 90 days. The trial ends about 2027-03-14; check the exact day on the Billing page of the Google
Cloud console. Google then stops the scanner unless the account was upgraded, and uploads answer
`503 SCAN_UNAVAILABLE`. Files already stored stay available.

The PROD API emails the owner 30, 14, 7, and 1 days before. The date is `SCANNER_TRIAL_END` in
[`scanner-trial.ts`](../apps/api/src/domain/scanner-trial.ts). The reminder is part of the daily
usage check, so a missing `USAGE_ACCOUNT_ID` turns it off too.

1. **Decide** whether to continue. Upgrading keeps the monthly free allowance, but use above it is
   then charged to the card. The account has a budget alert at EUR 1, which warns and does not stop
   anything.
2. **Upgrade** on the Billing page of the Google Cloud console. Only the owner does this.
3. **Remove the reminder** and the date from the code once the account is upgraded.

### Read an email on TEST

TEST sends its emails; on Workers Free they reach only verified addresses, so test with the owner's
own addresses. The `email_outbox` table holds only emails TEST recorded before sending was switched
on, or during a deployment with `EMAIL_DELIVERY` `outbox`, and keeps them for seven days. To open a
confirmation, password reset, or invitation link, from `apps/api`:

`npx wrangler d1 execute DB --env test --remote --command "SELECT created_at, subject, body FROM email_outbox WHERE recipient = '<address>' ORDER BY created_at DESC LIMIT 1"`

Use only synthetic addresses on TEST: anyone who can read the TEST database can use these links.

### Restore a deleted record

A deleted record can be restored for 30 days by a member with Editor access to its area. After that
it is permanently deleted, and only [recovering the database](#recover-the-database) could bring it
back, for seven more days at most.

1. Sign in to the website as a member who may restore the record, choose the account, and open
   "Itens eliminados".
2. Find the record. The one that disappears first is at the top. If a record names another to
   recover first, recover that one before it.
3. Press "Recuperar" and check the message, then open the record where it belongs. Recovering it
   does not recover its deleted rooms or documents; recover each one the same way.

A record without a button is in an area the member may only view. A record that is not listed was
already restored, is past its 30 days, or is in an area the member may not see: the owner sees
everything. See the [page](UI-DESIGN.md#implemented-deleted-items-page) and the
[API](API.md#implemented-deleted-items-and-activity-endpoints).

Verified so far: the browser [journeys](TESTING.md) delete a room and recover it on this page, on
every pull request that affects them, against the API in local workerd. The steps have not been
followed by hand on TEST or PROD.

The daily purge runs at 03:00 UTC. It logs `api.lifecycle.purge.completed` after each run and
`api.lifecycle.purge.item_failed` for each record it could not remove; a failed record is retried on
the next run. A record that keeps failing needs investigation of its file objects, because it holds
a place in every run of 25.

### Authentication and account access

Everything here goes through the website's normal pages. Never edit a password, a session, or a
membership in the database, and never add a way around signing in.

| Problem                                    | What to do                                                                                                                                                                                 |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| An email never arrives                     | On Workers Free only verified addresses receive email: [verify the address](#switch-on-email-sending), then ask for the email again. Look for `api.email.failed` in the API Worker's logs. |
| The password is forgotten                  | The person uses the password recovery page. The reset ends all their sessions.                                                                                                             |
| Signing in answers "too many attempts"     | Wait 15 minutes, or reset the password, which stays available. See the [rate limits](API.md#rate-limits).                                                                                  |
| A device is lost or a session looks wrong  | The person changes their password, which ends all their sessions at once.                                                                                                                  |
| Someone must lose access to an account     | The owner removes the member, or lowers their access, under Settings → Members. It applies to their next request.                                                                          |
| An invitation went to the wrong person     | The owner revokes it under Settings → Members. An invitation can be accepted only by the address it was sent to.                                                                           |
| The owner must change, or an account close | Not built. Do not do it by hand in the database.                                                                                                                                           |

Registration, email confirmation, sign-in, invitations, and refused access are tested by the browser
[journeys](TESTING.md), and every TEST deployment signs in with the
[deployment check account](#the-deployment-check-account).

### Secrets and service incidents

**When the app does not answer:**

1. Open `https://rent-hub-api-prod.cgcnnunes.workers.dev/api/v1/health`. No answer means a
   Cloudflare problem or a daily limit: check
   [Cloudflare's status](https://www.cloudflarestatus.com/) and the account's usage. Limits reset at
   00:00 UTC.
2. Open `https://rent.cgcn.app/api/v1/me` without signing in. `401` is correct. `503` means a
   missing or invalid setting, which the API Worker's logs name in
   `api.worker.configuration.invalid`.
3. Follow the logs with `npx wrangler tail --env prod` from `apps/api`, and repeat the failing
   action. `api.request.failed` is an unexpected error and `api.email.failed` a refused email. Logs
   are designed to hold no names, addresses, or secrets: keep it so, and do not paste request bodies
   into an issue, because this repository is public.
4. If it started with a release, [roll back](#roll-back-prod) or release a fix.

**When a secret may have leaked,** revoke it first and investigate afterwards. Replace it in one
environment at a time, and never reuse the value in the other.

| Secret                      | How to replace it                                                                                                                                                |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`      | Roll it in the Cloudflare profile, then `gh secret set CLOUDFLARE_API_TOKEN --env test` (or `prod`). Either token can change both environments, so check both.   |
| `IDENTIFIER_KEY`            | [Set the API Worker's secret](#set-the-api-workers-secret). Nobody is signed out.                                                                                |
| `USAGE_API_TOKEN`           | [A usage warning arrives](#a-usage-warning-arrives). It can only read usage figures.                                                                             |
| `DEPLOYMENT_CHECK_PASSWORD` | [The deployment check account](#the-deployment-check-account). The account holds no records.                                                                     |
| A copy of the database      | On PROD, sessions and email links are stored as hashes and cannot be used, but personal data and password hashes are exposed: every user changes their password. |

Verified so far: both public addresses answered as described on 2026-12-13, and the missing-setting
`503` was seen on TEST on 2026-12-11. No secret has had to be replaced after a leak.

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
| Uploaded files                       | Cloudflare R2 only                                | Lost, unless a copy was kept                  |

D1 keeps seven days of history for a database that still exists. It does not bring back a deleted
database; only a [copy](#take-a-copy-of-a-database) taken beforehand does.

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
   website's Custom Domain. Both environments' tokens have deployed both apps and applied the
   migrations, last on 2026-12-11.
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
8. **Database structure and Worker secrets.** The deployment workflows apply the migrations. Set
   `IDENTIFIER_KEY` as [described above](#set-the-api-workers-secret), and on PROD also
   `USAGE_API_TOKEN` and `USAGE_ALERT_TO`; until then the API answers `503` and the run fails its
   smoke checks. On TEST, register the [deployment check account](#the-deployment-check-account)
   again, because it was in the lost database. To bring data back, follow
   [Recover the database](#recover-the-database). Each part has been run for this project, but never
   together as a rebuild.
9. **Files.** Uploaded files cannot be rebuilt; only a copy kept elsewhere brings them back. Add the
   R2 subscription if it is missing, then create the bucket with
   `npx wrangler r2 bucket create rent-hub-files-<environment> --jurisdiction eu`. Both buckets were
   created this way on 2026-12-13.

### Keeping this safe in a public repository

This runbook and the committed configuration contain names and identifiers only. A database
identifier or account identifier gives no access without a token. Never write a token, a Worker
secret, or a password here or in any committed file; they belong only in Cloudflare and in the
GitHub environment secrets. No secret needs a private backup, because a rebuild creates new ones. If
a token is ever exposed, revoke it in the Cloudflare profile and create a new one.

## Completion rule

Every runbook uses implemented commands and actual environment names, and says what has not been
tested. When a step is run for the first time, record the date and the result in its runbook.
