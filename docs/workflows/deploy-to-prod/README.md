# Deploy to PROD

## Purpose

[`deploy-to-prod.yml`](../../../.github/workflows/deploy-to-prod.yml) deploys one version that was
verified in TEST to the PROD environment, checks that PROD answers as expected, and records the
result. It also performs an explicit rollback to a version that PROD ran successfully before.

## Trigger and concurrency

Started only by hand, from the Actions tab or with `gh workflow run`. The version is chosen as the
workflow reference: select a version tag such as `v0.2.0` in "Use workflow from". The workflow
refuses `main`, every other branch, and tags that are not versions.

Because GitHub runs the workflow file of the selected reference, a run uses the workflow and scripts
as they were in that version. Versions older than this workflow cannot be deployed with it, and a
rollback runs the checks of the older version.

The only input is the operation, `release` (default) or `rollback`.

All runs share the concurrency group `deploy-to-prod` with `queue: max`, so only one runs at a time
and none is cancelled by another.

The deploy job uses the `prod` GitHub environment, which requires the owner's approval before the
job starts.

## Inputs and outputs

- The selected tag, the operation, and the repository's GitHub releases.
- The `prod` environment's secret `CLOUDFLARE_API_TOKEN` and variable `CLOUDFLARE_ACCOUNT_ID`,
  available only to the deploy job.
- The PROD addresses, set at the top of the workflow file as `API_URL` and `WEB_URL`.
- Permissions are read-only except in the last job, which needs `contents: write` to promote the
  release and `deployments: write` to describe the deployment.
- Externally visible effects: new versions of the `rent-hub-api-prod` and `rent-hub-web-prod`
  Workers; for a release, the version's GitHub pre-release becomes the latest release; and a
  description on the `prod` deployment record.

## Flow

```mermaid
flowchart TD
    Start[Manual start from a version tag] --> Check[Check that the selected version may be deployed]
    Check -->|Not eligible| Refuse[Stop before approval]
    Check --> Approval[Owner approves the prod environment]
    Approval --> Again[Check the version again]
    Again --> Plan[Compare with what PROD runs]
    Plan -->|Rollback with different or unknown migrations| Stop[Stop without deploying]
    Plan --> Deploy[Build and deploy the selected apps]
    Deploy --> Verify[Verify versions and run smoke checks]
    Verify -->|Failed| Retry[Nothing recorded; the run can be retried]
    Verify -->|Release| Promote[Promote the pre-release]
    Verify -->|Rollback| Record
    Promote --> Record[Describe the deployment in the history]
```

1. **Check that the selected version may be deployed** runs
   [`prod-deployment.ts check`](../../../scripts/README.md#prod-deploymentts) before any approval is
   requested.

   | Operation  | The version must                                                                              |
   | ---------- | --------------------------------------------------------------------------------------------- |
   | Both       | Be a version tag with a GitHub release; the TEST workflow creates one only after verification |
   | `release`  | Still be a pre-release, and be newer than every version already released                      |
   | `rollback` | Already be a release, which means an earlier `release` run deployed and verified it in PROD   |

2. **Deploy changed apps to PROD and verify** waits for approval, repeats the check, and runs the
   [environment check](../../../scripts/README.md#check-environmentsts). Then
   `prod-deployment.ts plan` reads the commit each PROD Worker runs:
   - An app is deployed when PROD has no known version of it, or when it changed between the commit
     PROD runs and the selected version. An app already at the selected version is skipped, so a
     retry after a partial failure deploys only what is missing. A rollback deploys every app that
     is not at the selected version, changed or not.
   - For a rollback, the database migrations in
     [`apps/api/migrations/`](../../../apps/api/migrations/) must be identical in the selected
     version and in the version the PROD API runs. If they differ, or the running version is
     unknown, the run stops. A rollback to the version PROD already runs also stops.

   The job then builds each selected app, applies the API's pending D1 migrations when the API is
   among them, deploys each app with `wrangler deploy --env prod`, and runs
   [`verify-deployment.ts`](../../../scripts/verify-deployment.ts) against PROD.

3. **Record the successful deployment** runs only after a verified deployment. A `release` promotes
   the version's pre-release to the latest release without changing its tag. Both operations add a
   description to the `prod` deployment record, such as "rollback of v0.1.0; apps deployed:
   api,web". A rollback creates and promotes no release.

Every run that reaches the deploy job leaves a record under the repository's Deployments, with the
version and the result. Whether a version counts as "deployed successfully to PROD" is decided by
its release state, which only step 3 changes.

The workflow does not run the test suites again, set Worker secrets, or sign in as a synthetic user:
PROD's accounts belong to the family, Cloudflare emails only verified addresses, and the same code
signs in on TEST first. The smoke checks expect the configured API's `404` and `401`, as on TEST. A
rollback finds no migration to apply, because its migrations must be identical to those of the
version PROD runs.

## Failure and troubleshooting

| Failed job or step                          | Meaning                                                       | What to do                                                                 |
| ------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Require an eligible version tag             | The reference or operation is not allowed; the log says why   | Start again from the right tag or with the other operation                 |
| Compare with what PROD runs                 | A rollback was stopped, or Cloudflare or Nx failed            | Read the message; a stopped rollback needs a separate database decision    |
| Build, migrate and deploy                   | Wrangler was refused, a migration failed, or the build failed | Check the `prod` token, which needs D1 edit rights, and the migration      |
| Verify the deployed versions and run checks | PROD does not answer as expected                              | PROD may already run the new code: re-run, or roll back                    |
| Promote the pre-release                     | GitHub refused the change                                     | Re-run the failed job; until then the version still counts as not released |

A failed run changes no release, so a `release` stays retryable: start it again or re-run it. A
version that succeeded cannot be released again; only `rollback` may deploy it.

## Verification

Run `node --test scripts/prod-deployment.test.ts`. It covers release eligibility, rejection of
branches, of unverified versions and of versions that already succeeded, retry after a partial
failure, rollback only to a released version, the stop for different or unknown migrations, and app
selection.

On 2026-12-08 the first real run released `v0.2.3`: the check, the approval step, the deployment of
both apps, verification, promotion to the latest release, and the deployment description all worked
as described. The releases of `v0.26.0`, which applied the first migrations, and `v0.27.0` followed
on 2026-12-11. `v0.28.0` followed on 2026-12-13. The first rollback, the same day,
[deployed nothing](../../RUNBOOKS.md#roll-back-prod) although the run succeeded; the selection of
apps is corrected since `v0.28.3`, released that day as the first release to deploy only one app.
After the release of `v0.28.5`, also that day, a rollback to `v0.28.3` and another back to `v0.28.5`
each deployed both apps. A failed run and a retry have not happened yet; record the first of each in
the [runbooks](../../RUNBOOKS.md).

The `prod` environment accepts deployments only from tags matching `v*`, so GitHub itself rejects a
run started from a branch, whatever that branch's copy of this workflow contains.

## Related documentation

- [Deploy scanner to PROD](../deploy-scanner-to-prod/README.md), which runs after this workflow
- [Deployment and environments](../../DEPLOYMENT.md)
- [Releases and versioning](../../RELEASES.md)
- [Runbooks](../../RUNBOOKS.md#deploy-to-prod)
- [TEST deployment workflow](../deploy-to-test/README.md)
- [Script reference](../../../scripts/README.md)
- [Workflow and script documentation standard](../../DOCUMENTATION.md)
