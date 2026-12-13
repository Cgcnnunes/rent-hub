# Deploy to TEST

## Purpose

[`deploy-to-test.yml`](../../../.github/workflows/deploy-to-test.yml) deploys the apps changed since
the previous version to the TEST environment, checks that TEST answers as expected, and then creates
a GitHub pre-release with a version tag. It never deploys to PROD.

## Trigger and concurrency

Runs for every push to `main`, which the branch rules limit to merged pull requests. It cannot be
started by hand; a failed run is retried with GitHub's **Re-run** buttons.

All runs share the concurrency group `deploy-to-test`, so only one runs at a time. The group sets
`queue: max`, which keeps up to 100 runs waiting; without it GitHub keeps one waiting run and
cancels older ones. A running deployment is never cancelled by a newer one.

GitHub starts waiting runs in the order they began waiting but states that this order is not
guaranteed. The workflow does not depend on it: a run whose commit is already inside a later version
deploys nothing.

## Inputs and outputs

- Uses the pushed commit and the repository's version tags. The previous version is the highest
  `vMAJOR.MINOR.PATCH` tag.
- Reads merged pull requests through the GitHub API to find each one's selected release type.
- The deploy job uses the `test` GitHub environment: its secret `CLOUDFLARE_API_TOKEN` and its
  variable `CLOUDFLARE_ACCOUNT_ID`. No other job receives them.
- The TEST addresses are set at the top of the workflow file as `API_URL` and `WEB_URL`.
- Permissions are read-only except in the last job, which needs `contents: write` to create the tag
  and pre-release.
- Externally visible effects: new versions of the `rent-hub-api-test` and `rent-hub-web-test`
  Workers, and one GitHub pre-release with its tag.
- Jobs set up Node 24.22.3 and dependencies through the shared
  [`setup-workspace`](../../../.github/actions/setup-workspace/action.yml) action, as in PR
  validation. Runs of this workflow save the dependency and browser caches that pull requests reuse.

## Flow

```mermaid
flowchart TD
    Push[Push to main] --> Group[Wait in the concurrency group]
    Group --> Plan[Plan the TEST release]
    Plan -->|A later version contains this commit| Done[Finish without deploying]
    Plan -->|Apps changed| Apps[Validate each changed app]
    Plan -->|Apps with browser tests changed| Browser[Run browser tests]
    Plan -->|Shared projects changed| Packages[Validate changed shared projects]
    Plan -->|Nothing changed in a project| Deploy
    Apps --> Deploy[Deploy changed apps to TEST and verify]
    Browser --> Deploy
    Packages --> Deploy
    Deploy -->|Plan out of date| Stop
    Deploy -->|Verified| Release[Create the TEST pre-release]
    Deploy -->|Failed| Stop[No tag and no pre-release]
```

1. **Plan the TEST release** runs [`release-plan.ts`](../../../scripts/release-plan.ts) to find the
   previous version and calculate the next one, then
   [`ci-projects.ts`](../../../scripts/ci-projects.ts) to select the apps and shared projects
   changed since the previous version's commit. When no version exists yet, every project is
   selected. Comparing with the previous version, not with the previous commit, means a run also
   deploys changes from earlier runs that failed.
2. **Validate app**, **Run browser tests**, and **Validate changed shared projects** run in parallel
   and use the same targets as PR validation, on the merged commit.
3. **Deploy changed apps to TEST and verify** first calculates the plan again and stops if a later
   version now contains the commit or the version number has changed; this protects a re-run that
   reuses an old plan. It then runs the
   [environment check](../../../scripts/README.md#check-environmentsts), builds each changed app,
   applies the API's pending D1 migrations with `wrangler d1 migrations apply` when the API is among
   them, deploys each app with `wrangler deploy --env test`, recording the commit as the version
   message, and runs [`verify-deployment.ts`](../../../scripts/verify-deployment.ts). That script
   confirms that each deployed Worker's live version is this commit and that the API and the website
   answer as expected. The checks run against both apps even when only one was deployed. A new
   version takes a few seconds to reach every Cloudflare location, so each check is repeated for up
   to 90 seconds before it fails.
4. **Create the TEST pre-release** writes the release notes and creates the pre-release and its tag
   on the deployed commit. It runs only after a verified deployment.

A change that touches no project, such as documentation, deploys nothing but is still verified and
still gets a version, because every pull request selects a release type.

After the smoke checks, the deploy job signs in through the website with the synthetic
[deployment check account](../../RUNBOOKS.md#the-deployment-check-account), reads its profile, and
signs out. Its address and password are the `DEPLOYMENT_CHECK_EMAIL` and `DEPLOYMENT_CHECK_PASSWORD`
secrets of the `test` environment. The workflow does not set Worker secrets; they are set once by
hand. The smoke checks include the website forwarding `/api/v1/health` to the API.

## Failure and troubleshooting

Open the failed job and its first failing step.

| Failed job or step                              | Likely cause                                                                                    | What to do                                                                                                                                             |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Plan the TEST release                           | GitHub's API did not answer, or a tag is malformed                                              | Re-run; inspect the tags if it repeats                                                                                                                 |
| Validate app, browser tests, or shared projects | A test or build fails on the merged commit                                                      | Fix it in a new pull request; its run deploys both changes                                                                                             |
| Stop if the plan is out of date                 | Another run created a version after this run was planned                                        | Nothing if a later version contains the commit; else re-run all                                                                                        |
| Build, migrate and deploy                       | Wrangler was refused (token or account), a migration failed, or the Worker configuration is bad | Check the `test` token, which needs D1 edit rights, and the migration; fix it in a new pull request                                                    |
| Verify the deployed versions                    | TEST does not answer as expected, or the live version is not this commit                        | Read the listed problems; re-run if TEST was only slow to update. An API `503` means a Worker setting, such as the `IDENTIFIER_KEY` secret, is missing |
| Create the TEST pre-release                     | The tag already exists, or the token may not write                                              | Check the tags and releases; re-run                                                                                                                    |
| The run was cancelled in waiting                | More than 100 runs were waiting                                                                 | Re-run it                                                                                                                                              |

Rules for retrying:

- A failed run creates no tag, so the next run compares with the same previous version and deploys
  everything the failed run would have. Merging a fix is therefore enough; the failed run needs no
  retry.
- A re-run waits in the concurrency group like any other run.
- When a later version already contains the run's commit, a re-run deploys nothing: re-running all
  jobs finishes with a note in the summary, and re-running only the failed jobs stops at the plan
  check.
- Re-running an older failed run while a newer one has also failed deploys the older commit. Re-run
  the newest failed run instead.
- If the deployment succeeded but verification failed, TEST already runs the new code without a
  version. A re-run deploys the same commit again and verifies it.

## Verification

Run the tooling tests locally:

```
node --test scripts/release-plan.test.ts scripts/verify-deployment.test.ts scripts/ci-projects.test.ts
```

They cover version calculation, release-note content, detection of a superseded commit, project
selection, and the deployment checks against a simulated environment.

On 2026-12-08 the deploy commands, the release plan, and the deployment checks were each run by hand
against TEST from a developer machine. The first complete run, on 2026-12-08, deployed both apps
with the `test` environment's token, verified them, and created the pre-release `v0.1.0`. Runs
waiting on each other, a failure recovered by a fix, and one recovered by a re-run have been
observed since; the [runbook](../../RUNBOOKS.md#deploy-to-test) records them. Changes to the
workflow can only be verified by Actions runs on `main`: inspect the first runs after any change.

## Related documentation

- [Deployment and environments](../../DEPLOYMENT.md)
- [Releases and versioning](../../RELEASES.md)
- [Runbooks](../../RUNBOOKS.md#deploy-to-test)
- [Script reference](../../../scripts/README.md)
- [PR validation workflow](../execute-pr-validation/README.md)
- [GitHub's concurrency documentation](https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/control-the-concurrency-of-workflows-and-jobs)
- [Workflow and script documentation standard](../../DOCUMENTATION.md)
