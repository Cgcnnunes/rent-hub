# Deploy to TEST

## Purpose

[`deploy-to-test.yml`](../../../.github/workflows/deploy-to-test.yml) deploys
the apps changed since the previous version to the TEST environment, checks
that TEST answers as expected, and then creates a GitHub pre-release with a
version tag. It never deploys to PROD.

## Trigger and concurrency

Runs for every push to `main`, which the branch rules limit to merged pull
requests. It cannot be started by hand; a failed run is retried with GitHub's
**Re-run** button.

Runs deploy one at a time, in the order they started. The workflow does not
use a GitHub concurrency group, because a group may replace a waiting run
with a newer one. Instead its first job runs
[`deployment-queue.ts`](../../../scripts/deployment-queue.ts), which asks
GitHub for the unfinished runs of this workflow and waits until none started
earlier. GitHub's own list of runs is the queue, so nothing is lost when a
runner stops. The job gives up after 60 minutes of waiting.

A re-run takes a new place at the back of the queue.

## Inputs and outputs

- Uses the pushed commit and the repository's version tags. The previous
  version is the highest `vMAJOR.MINOR.PATCH` tag.
- Reads merged pull requests through the GitHub API to find each one's
  selected release type.
- The deploy job uses the `test` GitHub environment: its secret
  `CLOUDFLARE_API_TOKEN` and its variable `CLOUDFLARE_ACCOUNT_ID`. No other
  job receives them.
- The TEST addresses are set at the top of the workflow file as `API_URL`
  and `WEB_URL`.
- Permissions are read-only except in the last job, which needs
  `contents: write` to create the tag and pre-release.
- Externally visible effects: new versions of the `rent-hub-api-test` and
  `rent-hub-web-test` Workers, and one GitHub pre-release with its tag.
- Jobs use Node 24.22.3 and `npm ci`, as in PR validation.

## Flow

```mermaid
flowchart TD
    Push[Push to main] --> Queue[Wait for earlier TEST deployments]
    Queue --> Plan[Plan the TEST release]
    Plan -->|A later version contains this commit| Done[Finish without deploying]
    Plan -->|Apps changed| Apps[Validate each changed app]
    Plan -->|Shared projects changed| Packages[Validate changed shared projects]
    Plan -->|Nothing changed in a project| Deploy
    Apps --> Deploy[Deploy changed apps to TEST and verify]
    Packages --> Deploy
    Deploy -->|Verified| Release[Create the TEST pre-release]
    Deploy -->|Failed| Stop[No tag and no pre-release]
```

1. **Wait for earlier TEST deployments** holds the run until every run of
   this workflow that started earlier has finished.
2. **Plan the TEST release** runs
   [`release-plan.ts`](../../../scripts/release-plan.ts) to find the previous
   version and calculate the next one, then
   [`ci-projects.ts`](../../../scripts/ci-projects.ts) to select the apps and
   shared projects changed since the previous version's commit. When no
   version exists yet, every project is selected. Comparing with the previous
   version, not with the previous commit, means a run also deploys changes
   from earlier runs that failed.
3. **Validate app** and **Validate changed shared projects** run the same
   lint, type-check, test, build, and browser-test targets as PR validation,
   on the merged commit.
4. **Deploy changed apps to TEST and verify** runs the
   [environment check](../../../scripts/README.md#check-environmentsts),
   builds and deploys each changed app with
   `wrangler deploy --env test`, recording the commit as the version message.
   It then runs [`verify-deployment.ts`](../../../scripts/verify-deployment.ts),
   which confirms that each deployed Worker's live version is this commit and
   that the API and the website answer as expected. The checks run against
   both apps even when only one was deployed.
5. **Create the TEST pre-release** writes the release notes and creates the
   pre-release and its tag on the deployed commit. It runs only after a
   verified deployment.

A change that touches no project, such as documentation, deploys nothing but
is still verified and still gets a version, because every pull request
selects a release type.

The API deployed today is the health endpoint only. The workflow does not
apply database migrations, set Worker secrets, or run signed-in journeys;
those do not exist for a deployed Worker yet.

## Failure and troubleshooting

Open the failed job and its first failing step.

| Failed job                        | Likely cause                                                                | What to do                                                       |
| --------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Wait for earlier TEST deployments | An earlier run is stuck, or GitHub's API did not answer                     | Cancel or finish the earlier run, then re-run this one           |
| Plan the TEST release             | GitHub's API did not answer, or a tag is malformed                          | Re-run; inspect the tags if it repeats                           |
| Validate app or shared projects   | A test or build fails on the merged commit                                  | Fix it in a new pull request; its run deploys both changes       |
| Deploy changed apps to TEST       | Wrangler was refused (token or account), or the Worker configuration is bad | Check the `test` environment's token and variable, then re-run   |
| Verify step of the deploy job     | TEST does not answer as expected, or the live version is not this commit    | Read the listed problems; re-run if TEST was only slow to update |
| Create the TEST pre-release       | The tag already exists, or the token may not write                          | Check the tags and releases; re-run                              |

Rules for retrying:

- A failed run creates no tag, so the next run compares with the same
  previous version and deploys everything the failed run would have.
  Merging a fix is therefore enough; the failed run needs no retry.
- **Re-run all jobs**, not only the failed ones, so the run takes its place in
  the queue again and plans with current tags.
- When a later version already contains the run's commit, a re-run finishes
  without deploying and says so in its summary.
- Re-running an older failed run while a newer one has also failed deploys
  the older commit. Re-run the newest failed run instead.
- If the deployment succeeded but verification failed, TEST already runs the
  new code without a version. A re-run deploys the same commit again and
  verifies it.

## Verification

Run the tooling tests locally:

```
node --test scripts/deployment-queue.test.ts scripts/release-plan.test.ts scripts/verify-deployment.test.ts scripts/ci-projects.test.ts
```

They cover queue order (including re-runs and the timeout), version
calculation, release-note content, detection of a superseded commit, project
selection, and the deployment checks against a simulated environment.

On 2026-12-08 the deploy commands, the release plan, and the deployment
checks were each run by hand against TEST from a developer machine. The
workflow as a whole, its queue against real concurrent runs, the `test`
environment's token, and pre-release creation can only be verified by Actions
runs on `main`: inspect the first runs after any change to the workflow.

## Related documentation

- [Deployment and environments](../../DEPLOYMENT.md)
- [Releases and versioning](../../RELEASES.md)
- [Runbooks](../../RUNBOOKS.md#deploy-to-test)
- [Script reference](../../../scripts/README.md)
- [PR validation workflow](../execute-pr-validation/README.md)
- [Workflow and script documentation standard](../../DOCUMENTATION.md)
