# Scripts

These TypeScript files run from the repository root with Node 24's built-in
type stripping. Run `npm ci` first. Type stripping does not type-check: use
`npx tsc -p scripts/tsconfig.json` for that. [`package.json`](package.json)
marks this directory as ES modules; [`tsconfig.json`](tsconfig.json) sets
the script and Commitlint type-checking scope.

This index documents every executable and test script. Follow the
[documentation standard](../docs/DOCUMENTATION.md) when adding or changing one.

## check-staged.ts

### Purpose

[`check-staged.ts`](check-staged.ts) checks formatting for staged files while
preventing a partially staged file from being checked in a different state
from the one being committed.

### Invocation

Normally called by [pre-commit](../.husky/pre-commit) after Git's staged
whitespace check. Run manually with `node scripts/check-staged.ts`.

### Inputs and outputs

Reads Git's staged added, copied, modified, and renamed files that still
exist, plus their working-tree state. Prettier reports its results to the
terminal. It does not modify or stage files.

### Behavior

If there are matching files, reject unstaged changes in any of them, then run
Prettier in check mode. Prettier-ignored and unrecognized file types are not
format-checked. With no matching files, there is nothing to check.

### Failure and verification

Git, Prettier, or a partially staged file can cause a nonzero exit. Review
`git diff` and `git diff --cached` before staging remaining changes or safely
setting them aside. Format and restage files if necessary. The hook guide
describes the full pre-commit sequence; there is no dedicated automated test
of this script's partial-staging or formatting behavior.

### Related documentation

[Git hooks guide](../docs/HOOKS.md#before-a-commit-pre-commit).

## push-policy.ts

### Purpose

[`push-policy.ts`](push-policy.ts) validates branch updates supplied by Git
and tells the pre-push hook whether to run branch checks.

### Invocation

Normally called by [pre-push](../.husky/pre-push); Git supplies ref updates on
standard input. It can also be imported by its tests.

### Inputs and outputs

Reads Git's pre-push ref lines and the current symbolic branch. Prints
`branch` if a valid branch update is present; otherwise prints nothing.
It does not push or modify refs.

### Behavior

Both source and destination branch refs must match `rent-` plus five digits;
the source must be the current branch. Branch deletion and pushes to `main`
are rejected. Non-branch refs, including tags, are not checked by this policy.
Tag-only pushes therefore do not run the remaining branch checks.

### Failure and verification

Malformed input, an invalid branch update, or a Git error fails the script and
blocks the push. Check the current branch and destination. Run
`node --test scripts/hooks.test.ts` to test the policy and a real rejected
update.

### Related documentation

[Git hooks guide](../docs/HOOKS.md#before-a-push-pre-push).

## ci-projects.ts

### Purpose

[`ci-projects.ts`](ci-projects.ts) selects the projects for the app matrix and
shared-project job of the PR workflow and the TEST deployment workflow.

### Invocation

The [PR workflow](../docs/workflows/execute-pr-validation/README.md) runs
`node scripts/ci-projects.ts` after installing dependencies. The
[TEST deployment workflow](../docs/workflows/deploy-to-test/README.md) runs
it the same way, or with `--all` when no version exists yet. Tests import its
functions.

### Inputs and outputs

Requires `GITHUB_OUTPUT` when run directly, and `NX_BASE` and `NX_HEAD`
unless `--all` is given. It
queries Nx's project graph, then appends `apps` and `packages` JSON outputs
to the file named by `GITHUB_OUTPUT`. Each app has `name` and `browser`
fields; `browser` indicates a `test-e2e` target. `packages` contains names of
affected non-app projects.

### Behavior

Projects whose root starts with `apps/` enter the app list; all other
affected projects enter the shared-project list, even without an app
consumer. Empty lists are valid. Nx uses the PR comparison and dependency
graph to determine affected projects. With `--all`, every project is
selected without a comparison.

### Failure and verification

Missing required environment variables, failed Nx commands, or invalid
project metadata fail the script. Inspect the discovery job's logs and Nx
graph. Run `node --test scripts/ci-projects.test.ts`; its graph cases run
against the current workspace.

### Related documentation

[PR validation](../docs/workflows/execute-pr-validation/README.md) and
[testing strategy](../docs/TESTING.md).

## hooks.test.ts

### Purpose

[`hooks.test.ts`](hooks.test.ts) tests the branch policy and Git's staged
whitespace/conflict checks.

### Invocation

Run `node --test scripts/hooks.test.ts`. Pre-push and PR validation also run it.

### Inputs and outputs

Uses Git, the current commit, and temporary Git repositories. Node's test
runner reports results; temporary files are removed by the test.

### Behavior

Checks allowed and rejected branch refs, invokes the policy for a push to
`main`, and verifies that `git diff --cached --check` rejects whitespace
errors and conflict markers.

### Failure and verification

An assertion or failed Git command fails the test. Read the failing case and
ensure Git is installed. It does not test the entire pre-commit hook or
`check-staged.ts`.

### Related documentation

[Git hooks guide](../docs/HOOKS.md).

## validate-commit-messages.test.ts

### Purpose

[`validate-commit-messages.test.ts`](validate-commit-messages.test.ts)
tests the actual Commitlint rules, not a separate message validator.

### Invocation

Run `node --test scripts/validate-commit-messages.test.ts`. Pre-push and PR
validation also run it.

### Inputs and outputs

Passes sample subjects to the installed Commitlint CLI using standard input
and supplies `COMMIT_BRANCH` for each example; Node's test runner reports
results. It does not change commits.

### Behavior

Covers allowed types, invalid formats, branch and uppercase scope matching,
lowercase descriptions, length limits, and GitHub's squash suffix, including
Unicode examples.

### Failure and verification

A mismatch with the expected Commitlint result fails an assertion. Check
[`commitlint.config.ts`](../commitlint.config.ts) and the failing example.

### Related documentation

[Commit message hook](../docs/HOOKS.md#checking-the-message-commit-msg).

## affected-graph.test.ts

### Purpose

[`affected-graph.test.ts`](affected-graph.test.ts) verifies Nx's affected
project and target selection for representative changes.

### Invocation

Run `npm run test:graph`, or `node --test scripts/affected-graph.test.ts`.
PR validation also runs it.

### Inputs and outputs

Runs Nx against the workspace graph with representative file paths. Node's
test runner reports results; the script does not change source files.

### Behavior

Checks web-only, API-only, contracts, and localization project selection,
plus representative build, browser-test, lint, and type-check target selection.
It checks selection, not execution of every target.

### Failure and verification

An unexpected graph or target list fails an assertion. Inspect the project
dependencies, target definitions, and the failing case.

### Related documentation

[Testing strategy](../docs/TESTING.md#ci-selection-and-caching).

## ci-projects.test.ts

### Purpose

[`ci-projects.test.ts`](ci-projects.test.ts) tests the PR workflow's affected
app and shared-project selection.

### Invocation

Run `node --test scripts/ci-projects.test.ts`. PR validation also runs it.

### Inputs and outputs

Imports `ci-projects.ts` and queries the real Nx workspace graph with
representative file paths. Node's test runner reports results.

### Behavior

Tests synthetic partitions and empty lists, then checks web, API, shared
package, global lint configuration, and documentation-only changes. It also
checks the web browser flag and that every project is selected when no
comparison is requested.

### Failure and verification

An unexpected selection or Nx failure fails the test. Review graph
dependencies, project roots and targets, and the failing case. This does not
test GitHub's matrix scheduling or aggregate status.

### Related documentation

[PR validation](../docs/workflows/execute-pr-validation/README.md).

## check-environments.ts

### Purpose

[`check-environments.ts`](check-environments.ts) rejects committed Cloudflare
configuration that would let TEST and PROD share resources.

### Invocation

Called by [pre-push](../.husky/pre-push) and PR validation. Run manually with
`npm run check:environments` or `node scripts/check-environments.ts`.

### Inputs and outputs

Reads every `wrangler.json`, `wrangler.jsonc`, and `wrangler.toml` that Git
tracks or would track. Prints the number of files checked, or one line per
problem on standard error. It takes no arguments, contacts no service, and
changes no files.

### Behavior

Only `wrangler.json` can be read, so the other two file names are reported as
problems. In each file:

- The top level may hold only general settings such as `name`, `main`,
  `assets`, and the compatibility date. Bindings and variables there would
  apply to a deployment made without an environment.
- `env` may contain only `test` and `prod`.
- Each environment must set `vars.RENT_HUB_ENV` to its own name.
- Each D1 `database_name` and R2 `bucket_name` must end in `-test` or
  `-prod` to match its section.
- A database name, database identifier, bucket name, or route may not appear
  in both environments.
- Any setting the check does not know is reported, so a new kind of binding
  needs a rule here before it can be committed.

A file without `env` passes when its top level holds only general settings.

### Failure and verification

Any problem exits with status 1 and blocks the push or the PR. Fix the
configuration, or extend the check and its tests when a new setting is
needed. Run `node --test scripts/check-environments.test.ts`. The check sees
committed configuration only: it cannot tell which Cloudflare account a
credential reaches or what a deployed Worker is bound to.

### Related documentation

[Cross-environment safeguards](../docs/DEPLOYMENT.md#cross-environment-safeguards)
and [environment configuration](../docs/CONFIGURATION.md).

## check-environments.test.ts

### Purpose

[`check-environments.test.ts`](check-environments.test.ts) tests the
environment check's rules.

### Invocation

Run `node --test scripts/check-environments.test.ts`. PR validation also runs
it.

### Inputs and outputs

Passes sample configuration objects to the check and runs the script once
against this repository. Node's test runner reports results; no files change.

### Behavior

Covers valid separate environments, a configuration without environments,
top-level bindings, unknown environments, a wrong `RENT_HUB_ENV`, resources
named for or shared with the other environment, unknown settings, malformed
input, and unreadable file types.

### Failure and verification

A rule that accepts or rejects the wrong sample fails an assertion. The last
test fails when a configuration file in the repository breaks a rule.

### Related documentation

[Cross-environment safeguards](../docs/DEPLOYMENT.md#cross-environment-safeguards).

## deployment-queue.ts

### Purpose

[`deployment-queue.ts`](deployment-queue.ts) makes deployment runs wait their
turn, so two runs never deploy to the same environment at once.

### Invocation

Called by the first job of the
[TEST deployment workflow](../docs/workflows/deploy-to-test/README.md) with
`node scripts/deployment-queue.ts`. It is not meant to be run by hand.

### Inputs and outputs

Requires `GITHUB_TOKEN` (with `actions: read`), `GITHUB_REPOSITORY`, and
`GITHUB_RUN_ID`; `GITHUB_API_URL` is optional. It reads workflow runs through
the GitHub API with [`github-api.ts`](github-api.ts), prints the runs it is
waiting for, and changes nothing.

### Behavior

Looks up its own run, then every 15 seconds lists the 100 most recent runs
of the same workflow. It waits while any unfinished run started earlier; runs
that started at the same moment are ordered by identifier. A re-run has a new
start time and therefore queues behind runs already in progress. It gives up
after 60 minutes.

### Failure and verification

A missing variable, a failed GitHub request, unexpected run data, or the
timeout fails the script and the workflow job. Run
`node --test scripts/deployment-queue.test.ts`. The tests do not contact
GitHub.

### Related documentation

[TEST deployment workflow](../docs/workflows/deploy-to-test/README.md) and
[deployment guide](../docs/DEPLOYMENT.md).

## deployment-queue.test.ts

### Purpose

[`deployment-queue.test.ts`](deployment-queue.test.ts) tests the order in
which deployment runs wait for each other.

### Invocation

Run `node --test scripts/deployment-queue.test.ts`. PR validation also runs
it.

### Inputs and outputs

Imports `deployment-queue.ts` and gives it invented runs, a simulated clock,
and a simulated sleep. Node's test runner reports results.

### Behavior

Checks that a run waits for earlier unfinished runs only, that equal start
times are ordered by identifier, that a re-run queues behind a newer run in
progress, that waiting polls until the earlier runs finish, that the timeout
fails, and that malformed run data is rejected.

### Failure and verification

A wrong order or a missing failure fails the test. It does not test GitHub's
API or real concurrent runs.

### Related documentation

[TEST deployment workflow](../docs/workflows/deploy-to-test/README.md).

## release-plan.ts

### Purpose

[`release-plan.ts`](release-plan.ts) finds the previous version, calculates
the next one from the release types of the merged pull requests, and writes
the release notes.

### Invocation

Called twice by the
[TEST deployment workflow](../docs/workflows/deploy-to-test/README.md): with
`node scripts/release-plan.ts` to plan, and with `--notes-file <path>` and
`--deployed <apps>` to write the notes. The repository must be checked out
with its full history and tags.

### Inputs and outputs

Requires `GITHUB_SHA`, `GITHUB_OUTPUT`, `GITHUB_REPOSITORY`, and
`GITHUB_TOKEN` (with `pull-requests: read`). It reads Git tags and history
and asks GitHub for the pull request of each commit. It appends `superseded`,
`base` (the previous version's commit, empty when there is none), and
`version` to the file named by `GITHUB_OUTPUT`, and writes the notes file
when asked. It creates no tag or release.

### Behavior

- The previous version is the highest `vMAJOR.MINOR.PATCH` tag, whether it is
  a pre-release or a release.
- When that tag already contains the commit, the output is `superseded=true`
  and nothing else.
- Otherwise it lists the commits on `main` since the previous version, or
  all of them when there is none, and reads each merged pull request's
  release type.
- A commit with no merged pull request, or whose pull request does not select
  exactly one type, counts as Patch and is marked in the notes.
- The highest type is applied once. With no previous version the calculation
  starts from `v0.0.0`.

### Failure and verification

A missing variable, a failed Git or GitHub request, or a tag that Git cannot
compare fails the script. Run `node --test scripts/release-plan.test.ts`. The
tests do not contact GitHub.

### Related documentation

[Releases and versioning](../docs/RELEASES.md) and the
[TEST deployment workflow](../docs/workflows/deploy-to-test/README.md).

## release-plan.test.ts

### Purpose

[`release-plan.test.ts`](release-plan.test.ts) tests version calculation,
release-type selection, release notes, and detection of a superseded commit.

### Invocation

Run `node --test scripts/release-plan.test.ts`. PR validation also runs it.

### Inputs and outputs

Imports `release-plan.ts`. One test creates a temporary Git repository in the
system's temporary directory and removes it afterwards. Node's test runner
reports results.

### Behavior

Checks the highest tag among valid and invalid names, that exactly one
selected release type is accepted, that the highest type is applied once for
Major, Minor, and Patch, the first version, the content of the notes, and
that a commit inside a tagged version is detected.

### Failure and verification

A wrong version, type, or note fails the test. Git must be installed. It does
not test GitHub's API or release creation.

### Related documentation

[Releases and versioning](../docs/RELEASES.md).

## verify-deployment.ts

### Purpose

[`verify-deployment.ts`](verify-deployment.ts) checks that a deployed
environment runs the expected commit and answers as expected.

### Invocation

Called by the
[TEST deployment workflow](../docs/workflows/deploy-to-test/README.md) after
deploying. To run it by hand, log Wrangler in and run:

```
node scripts/verify-deployment.ts --environment test --api-url <API address> --web-url <website address> --commit <commit> --deployed api,web
```

### Inputs and outputs

All five options are required; `--deployed` may be empty. Wrangler needs
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, or a local login. It
reads each listed Worker's deployment status through Wrangler, sends requests
to both addresses, and prints the result. It changes nothing.

### Behavior

For each app in `--deployed`, the live Worker version must serve all traffic
and carry the commit as its message. Then four requests must match: the API
health endpoint, an unknown API route, the website's start page, and an
unknown website page. A failing request is repeated every 5 seconds, up to
18 times, because a new deployment takes a short time to answer everywhere.

### Failure and verification

Any remaining problem is listed on standard error and the script exits with
status 1. Run `node --test scripts/verify-deployment.test.ts`. The tests use
a simulated environment; they do not contact Cloudflare.

### Related documentation

[TEST deployment workflow](../docs/workflows/deploy-to-test/README.md) and
[testing strategy](../docs/TESTING.md).

## verify-deployment.test.ts

### Purpose

[`verify-deployment.test.ts`](verify-deployment.test.ts) tests the deployment
checks.

### Invocation

Run `node --test scripts/verify-deployment.test.ts`. PR validation also runs
it.

### Inputs and outputs

Imports `verify-deployment.ts` and answers its requests with invented
responses. Node's test runner reports results.

### Behavior

Checks that a healthy environment passes, that a slow new deployment is
retried, that lasting failures are all reported, the message for each kind of
mismatch, and how the live commit is read from Wrangler's status data.

### Failure and verification

A wrong result or message fails the test. It does not test a real deployment
or Wrangler itself.

### Related documentation

[TEST deployment workflow](../docs/workflows/deploy-to-test/README.md).

## github-api.ts

### Purpose

[`github-api.ts`](github-api.ts) is a small shared module, not an executable:
it sends authenticated read requests to the GitHub API for
`deployment-queue.ts` and `release-plan.ts`.

### Invocation

Imported only.

### Inputs and outputs

Reads `GITHUB_TOKEN`, `GITHUB_REPOSITORY`, and the optional `GITHUB_API_URL`.
Returns the parsed JSON answer.

### Behavior

Requests a path under the repository and fails on any answer that is not
successful.

### Failure and verification

Throws when a variable is missing or GitHub refuses the request. It has no
test of its own; its callers' tests replace it.

### Related documentation

[`deployment-queue.ts`](#deployment-queuets) and
[`release-plan.ts`](#release-plants).
