# PR validation

## Purpose

[`execute-pr-validation.yml`](../../../.github/workflows/execute-pr-validation.yml) protects pull
requests with repository checks and affected-project validation. It does not deploy the application.

## Trigger and concurrency

Runs when a pull request targeting `main` is opened, synchronized, reopened, edited, or marked ready
for review. A newer run for the same PR cancels the older run; runs for different PRs do not share
that concurrency group.

## Inputs and outputs

- Uses the PR base and head commit SHAs, title, number, and body. Exactly one Major, Minor, or Patch
  checkbox must be selected. This one check is skipped for a pull request opened by Dependabot,
  which cannot fill the template; the release plan counts it as Patch.
- Supplies the lowercase PR head branch as `COMMIT_BRANCH` to Commitlint, so every PR commit and
  title must use its matching uppercase `RENT-xxxxx` scope. On a `dependabot/` branch the only
  accepted form is `dep(RENT-00000): description`; see
  [Dependency updates](../../DEVELOPMENT.md#dependency-updates).
- Reads repository contents and pull requests with read-only permissions. No secrets or deployment
  credentials are required by this workflow.
- Discovery outputs JSON lists of affected apps, of the projects with browser tests, and of non-app
  projects to later jobs. The final **PR validation** job reports the required status check; no
  build artifacts are uploaded.
- Jobs set up Node 24.22.3 and dependencies through the shared
  [`setup-workspace`](../../../.github/actions/setup-workspace/action.yml) action, which restores
  `node_modules` and, for browser tests, Chromium from a cache and installs them only when the
  lockfile or the Playwright version changed. See the
  [development workflow](../../DEVELOPMENT.md#workspace-layout) for the cache keys and measured
  timings. Nx's local task cache is not persisted.
- Only the two jobs that compare commits fetch the full Git history.
- Checkout uses `actions/checkout@v6`; the setup action uses `actions/setup-node@v6` and
  `actions/cache@v6`.

## Flow

```mermaid
flowchart TD
    PR[Pull request to main] --> Repo[Repository safeguards]
    PR --> Discovery[Discover affected projects]
    Discovery -->|Apps found| Apps[Parallel app matrix]
    Discovery -->|Apps with browser tests found| Browser[Parallel browser tests]
    Discovery -->|Shared projects found| Packages[Shared project checks]
    Discovery -->|Scanner affected| Scanner[Scanner container check]
    Discovery -->|Empty list| Skip[Skip corresponding job]
    Repo --> Final[PR validation]
    Discovery --> Final
    Apps --> Final
    Browser --> Final
    Packages --> Final
    Scanner --> Final
    Skip --> Final
```

1. **Repository safeguards** checks release selection, patch whitespace, the PR title with its
   squash suffix, and all PR commit subjects. Formatting checks changed files unless Prettier
   configuration or the root dependency manifests changed, in which case it checks the workspace. It
   also checks root tooling, its tests, the Nx graph tests, copied code across the workspace with
   `npm run duplication`, and the
   [environment check](../../../scripts/README.md#check-environmentsts) for committed Cloudflare
   configuration.
2. **Discover affected projects** uses [`ci-projects.ts`](../../../scripts/ci-projects.ts) and the
   PR base/head to select projects. Changes in shared projects also select their consumers.
3. **Validate app** runs in parallel for each affected app. It runs available lint, type-check,
   unit-test, and build targets for the whole project. API tests include local Node HTTP and Workerd
   integration tests and are not cached. The current API build type-checks only; it is not a
   deployable artifact.
4. **Run browser tests** runs in parallel with the app jobs, once for each affected project that has
   a `test-e2e` target: the website, and the full-stack journeys whenever the API or the website
   changes. It restores or installs Chromium, builds the website, and runs that target.
5. **Validate affected shared projects** runs available lint, type-check, unit-test, and build
   targets for affected non-app projects. Empty app or shared-project lists skip their corresponding
   jobs.
6. **Check the scanner container** runs when the
   [scanner service](../../../services/scanner/README.md) is affected, which includes every change
   to the root dependency manifests. It builds the image, downloading ClamAV and its newest
   signatures, and scans real files in it.
7. **PR validation** runs even after failures and succeeds only when the repository and discovery
   jobs succeed and each other job succeeds or was skipped because nothing it checks is affected.

Nx selects projects, not individual dependent test files. Build dependencies may run in more than
one job because the jobs do not share an Nx cache.

## Failure and troubleshooting

Open the failing job and its first failing step in the Actions run. Fix the reported release
selection, commit message, formatting, tooling, or project failure and push a correction; editing
the PR also starts a new run. A failed or cancelled prerequisite makes the final check fail when the
aggregate job runs. A cancelled workflow may not complete that job at all. Do not treat skipped
project jobs as success unless their affected list is empty.

## Verification

See the [development workflow](../../DEVELOPMENT.md) for setup and local commands, including graph
and browser tests. Run `node --test scripts/ci-projects.test.ts` to exercise project selection. A
local run does not verify GitHub event data, matrix scheduling, job skips, or the final required
check: inspect an actual PR Actions run after changing the workflow.

## Related documentation

- [Script reference](../../../scripts/README.md)
- [Testing strategy](../../TESTING.md)
- [Deployment and environments](../../DEPLOYMENT.md)
- [Workflow and script documentation standard](../../DOCUMENTATION.md)
