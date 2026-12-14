# Scripts

These TypeScript files run from the repository root with Node 24's built-in type stripping. Run
`npm ci` first. Type stripping does not type-check: use `npx tsc -p scripts/tsconfig.json` for that.
[`package.json`](package.json) marks this directory as ES modules; [`tsconfig.json`](tsconfig.json)
sets the script and Commitlint type-checking scope.

This index documents every executable and test script. Follow the
[documentation standard](../docs/DOCUMENTATION.md) when adding or changing one.

## check-staged.ts

### Purpose

[`check-staged.ts`](check-staged.ts) checks formatting for staged files while preventing a partially
staged file from being checked in a different state from the one being committed.

### Invocation

Normally called by [pre-commit](../.husky/pre-commit) after Git's staged whitespace check. Run
manually with `node scripts/check-staged.ts`.

### Inputs and outputs

Reads Git's staged added, copied, modified, and renamed files that still exist, plus their
working-tree state. Prettier reports its results to the terminal. It does not modify or stage files.

### Behavior

If there are matching files, reject unstaged changes in any of them, then run Prettier in check
mode. Prettier-ignored and unrecognized file types are not format-checked. With no matching files,
there is nothing to check.

### Failure and verification

Git, Prettier, or a partially staged file can cause a nonzero exit. Review `git diff` and
`git diff --cached` before staging remaining changes or safely setting them aside. Format and
restage files if necessary. The hook guide describes the full pre-commit sequence; there is no
dedicated automated test of this script's partial-staging or formatting behavior.

### Related documentation

[Git hooks guide](../docs/HOOKS.md#before-a-commit-pre-commit).

## push-policy.ts

### Purpose

[`push-policy.ts`](push-policy.ts) validates branch updates supplied by Git and tells the pre-push
hook whether to run branch checks.

### Invocation

Normally called by [pre-push](../.husky/pre-push); Git supplies ref updates on standard input. It
can also be imported by its tests.

### Inputs and outputs

Reads Git's pre-push ref lines and the current symbolic branch. Prints `branch` if a valid branch
update is present; otherwise prints nothing. It does not push or modify refs.

### Behavior

Both source and destination branch refs must match `rent-` plus five digits; the source must be the
current branch. Branch deletion and pushes to `main` are rejected. Non-branch refs, including tags,
are not checked by this policy. Tag-only pushes therefore do not run the remaining branch checks.

### Failure and verification

Malformed input, an invalid branch update, or a Git error fails the script and blocks the push.
Check the current branch and destination. Run `node --test scripts/hooks.test.ts` to test the policy
and a real rejected update.

### Related documentation

[Git hooks guide](../docs/HOOKS.md#before-a-push-pre-push).

## ci-projects.ts

### Purpose

[`ci-projects.ts`](ci-projects.ts) selects the projects for the app matrix and shared-project job of
the PR workflow and the TEST deployment workflow.

### Invocation

The [PR workflow](../docs/workflows/execute-pr-validation/README.md) runs
`node scripts/ci-projects.ts` after installing dependencies. The
[TEST deployment workflow](../docs/workflows/deploy-to-test/README.md) runs it the same way, or with
`--all` when no version exists yet. Tests import its functions.

### Inputs and outputs

Requires `GITHUB_OUTPUT` when run directly, and `NX_BASE` and `NX_HEAD` unless `--all` is given. It
queries Nx's project graph, then appends `apps`, `browser_apps`, and `packages` JSON outputs to the
file named by `GITHUB_OUTPUT`. `browser_apps` holds the names of every affected project that has a
`test-e2e` target, including the full-stack journeys in `tests/journeys/`, which are not an app and
are never deployed. Each app has `name` and `browser` fields; `browser` indicates a `test-e2e`
target. `packages` contains names of affected non-app projects.

### Behavior

Projects whose root starts with `apps/` enter the app list; all other affected projects enter the
shared-project list, even without an app consumer. Empty lists are valid. Nx uses the PR comparison
and dependency graph to determine affected projects. With `--all`, every project is selected without
a comparison.

### Failure and verification

Missing required environment variables, failed Nx commands, or invalid project metadata fail the
script. Inspect the discovery job's logs and Nx graph. Run
`node --test scripts/ci-projects.test.ts`; its graph cases run against the current workspace.

### Related documentation

[PR validation](../docs/workflows/execute-pr-validation/README.md) and
[testing strategy](../docs/TESTING.md).

## hooks.test.ts

### Purpose

[`hooks.test.ts`](hooks.test.ts) tests the branch policy and Git's staged whitespace/conflict
checks.

### Invocation

Run `node --test scripts/hooks.test.ts`. Pre-push and PR validation also run it.

### Inputs and outputs

Uses Git, the current commit, and temporary Git repositories. Node's test runner reports results;
temporary files are removed by the test.

### Behavior

Checks allowed and rejected branch refs, invokes the policy for a push to `main`, and verifies that
`git diff --cached --check` rejects whitespace errors and conflict markers.

### Failure and verification

An assertion or failed Git command fails the test. Read the failing case and ensure Git is
installed. It does not test the entire pre-commit hook or `check-staged.ts`.

### Related documentation

[Git hooks guide](../docs/HOOKS.md).

## validate-commit-messages.test.ts

### Purpose

[`validate-commit-messages.test.ts`](validate-commit-messages.test.ts) tests the actual Commitlint
rules, not a separate message validator.

### Invocation

Run `node --test scripts/validate-commit-messages.test.ts`. Pre-push and PR validation also run it.

### Inputs and outputs

Passes sample subjects to the installed Commitlint CLI using standard input and supplies
`COMMIT_BRANCH` for each example; Node's test runner reports results. It does not change commits.

### Behavior

Covers allowed types, invalid formats, branch and uppercase scope matching, descriptions that must
not start with an uppercase letter, length limits, and GitHub's squash suffix, including Unicode
examples.

### Failure and verification

A mismatch with the expected Commitlint result fails an assertion. Check
[`commitlint.config.ts`](../commitlint.config.ts) and the failing example.

### Related documentation

[Commit message hook](../docs/HOOKS.md#checking-the-message-commit-msg).

## affected-graph.test.ts

### Purpose

[`affected-graph.test.ts`](affected-graph.test.ts) verifies Nx's affected project and target
selection for representative changes.

### Invocation

Run `npm run test:graph`, or `node --test scripts/affected-graph.test.ts`. PR validation also runs
it.

### Inputs and outputs

Runs Nx against the workspace graph with representative file paths. Node's test runner reports
results; the script does not change source files.

### Behavior

Checks web-only, API-only, contracts, and localization project selection, plus representative build,
browser-test, lint, and type-check target selection. It checks selection, not execution of every
target.

### Failure and verification

An unexpected graph or target list fails an assertion. Inspect the project dependencies, target
definitions, and the failing case.

### Related documentation

[Testing strategy](../docs/TESTING.md#ci-selection-and-caching).

## ci-projects.test.ts

### Purpose

[`ci-projects.test.ts`](ci-projects.test.ts) tests the PR workflow's affected app and shared-project
selection.

### Invocation

Run `node --test scripts/ci-projects.test.ts`. PR validation also runs it.

### Inputs and outputs

Imports `ci-projects.ts` and queries the real Nx workspace graph with representative file paths.
Node's test runner reports results.

### Behavior

Tests synthetic partitions and empty lists, then checks web, API, shared package, global lint
configuration, and documentation-only changes. It also checks the web browser flag and that every
project is selected when no comparison is requested.

### Failure and verification

An unexpected selection or Nx failure fails the test. Review graph dependencies, project roots and
targets, and the failing case. This does not test GitHub's matrix scheduling or aggregate status.

### Related documentation

[PR validation](../docs/workflows/execute-pr-validation/README.md).

## check-environments.ts

### Purpose

[`check-environments.ts`](check-environments.ts) rejects committed Cloudflare configuration that
would let TEST and PROD share resources.

### Invocation

Called by [pre-push](../.husky/pre-push) and PR validation. Run manually with
`npm run check:environments` or `node scripts/check-environments.ts`.

### Inputs and outputs

Reads every `wrangler.json`, `wrangler.jsonc`, and `wrangler.toml` that Git tracks or would track.
Prints the number of files checked, or one line per problem on standard error. It takes no
arguments, contacts no service, and changes no files.

### Behavior

Only `wrangler.json` can be read, so the other two file names are reported as problems. In each
file:

- The top level may hold only general settings such as `name`, `main`, `assets`, and the
  compatibility date. Bindings and variables there would apply to a deployment made without an
  environment.
- `env` may contain only `test` and `prod`.
- Each environment must set `vars.RENT_HUB_ENV` to its own name.
- Each D1 `database_name` and R2 `bucket_name` must end in `-test` or `-prod` to match its section.
- A database name, database identifier, bucket name, or route may not appear in both environments.
- `IDENTIFIER_KEY`, `SCANNER_KEY`, `USAGE_API_TOKEN`, and `USAGE_ALERT_TO` may not be plain
  variables: they are Worker secrets.
- `EMAIL_DELIVERY` may be `outbox` only in `test`, because that value makes the Worker record emails
  instead of sending them.
- An environment may declare Cron Triggers under `triggers` and a Cloudflare Email Service binding
  under `send_email`.
- A service binding must name a Worker ending in `-test` or `-prod` to match its section, and no
  Worker may be bound from both environments.
- Any setting the check does not know is reported, so a new kind of binding needs a rule here before
  it can be committed.

A file without `env` passes when its top level holds only general settings.

### Failure and verification

Any problem exits with status 1 and blocks the push or the PR. Fix the configuration, or extend the
check and its tests when a new setting is needed. Run
`node --test scripts/check-environments.test.ts`. The check sees committed configuration only: it
cannot tell which Cloudflare account a credential reaches or what a deployed Worker is bound to.

### Related documentation

[Cross-environment safeguards](../docs/DEPLOYMENT.md#cross-environment-safeguards) and
[environment configuration](../docs/CONFIGURATION.md).

## check-environments.test.ts

### Purpose

[`check-environments.test.ts`](check-environments.test.ts) tests the environment check's rules.

### Invocation

Run `node --test scripts/check-environments.test.ts`. PR validation also runs it.

### Inputs and outputs

Passes sample configuration objects to the check and runs the script once against this repository.
Node's test runner reports results; no files change.

### Behavior

Covers valid separate environments, a configuration without environments, top-level bindings,
unknown environments, a wrong `RENT_HUB_ENV`, resources named for or shared with the other
environment, unknown settings, malformed input, and unreadable file types.

### Failure and verification

A rule that accepts or rejects the wrong sample fails an assertion. The last test fails when a
configuration file in the repository breaks a rule.

### Related documentation

[Cross-environment safeguards](../docs/DEPLOYMENT.md#cross-environment-safeguards).

## release-plan.ts

### Purpose

[`release-plan.ts`](release-plan.ts) finds the previous version, calculates the next one from the
release types of the merged pull requests, and writes the release notes.

### Invocation

Called three times by the [TEST deployment workflow](../docs/workflows/deploy-to-test/README.md):
with `node scripts/release-plan.ts` to plan and again just before deploying, and with
`--notes-file <path>` and `--deployed <apps>` to write the notes. The repository must be checked out
with its full history and tags.

### Inputs and outputs

Requires `GITHUB_SHA`, `GITHUB_OUTPUT`, `GITHUB_REPOSITORY`, and `GITHUB_TOKEN` (with
`pull-requests: read`). It reads Git tags and history and asks GitHub for the pull request of each
commit. It appends `superseded`, `base` (the previous version's commit, empty when there is none),
and `version` to the file named by `GITHUB_OUTPUT`, and writes the notes file when asked. It creates
no tag or release.

### Behavior

- The previous version is the highest `vMAJOR.MINOR.PATCH` tag, whether it is a pre-release or a
  release.
- When that tag already contains the commit, the output is `superseded=true` and nothing else.
- Otherwise it lists the commits on `main` since the previous version, or all of them when there is
  none, and reads each merged pull request's release type.
- A commit with no merged pull request, or whose pull request does not select exactly one type,
  counts as Patch and is marked in the notes.
- The highest type is applied once. With no previous version the calculation starts from `v0.0.0`.

### Failure and verification

A missing variable, a failed Git or GitHub request, or a tag that Git cannot compare fails the
script. Run `node --test scripts/release-plan.test.ts`. The tests do not contact GitHub.

### Related documentation

[Releases and versioning](../docs/RELEASES.md) and the
[TEST deployment workflow](../docs/workflows/deploy-to-test/README.md).

## release-plan.test.ts

### Purpose

[`release-plan.test.ts`](release-plan.test.ts) tests version calculation, release-type selection,
release notes, and detection of a superseded commit.

### Invocation

Run `node --test scripts/release-plan.test.ts`. PR validation also runs it.

### Inputs and outputs

Imports `release-plan.ts`. One test creates a temporary Git repository in the system's temporary
directory and removes it afterwards. Node's test runner reports results.

### Behavior

Checks the highest tag among valid and invalid names, that exactly one selected release type is
accepted, that the highest type is applied once for Major, Minor, and Patch, the first version, the
content of the notes, and that a commit inside a tagged version is detected.

### Failure and verification

A wrong version, type, or note fails the test. Git must be installed. It does not test GitHub's API
or release creation.

### Related documentation

[Releases and versioning](../docs/RELEASES.md).

## verify-deployment.ts

### Purpose

[`verify-deployment.ts`](verify-deployment.ts) checks that a deployed environment runs the expected
commit and answers as expected.

### Invocation

Called by the [TEST deployment workflow](../docs/workflows/deploy-to-test/README.md) after
deploying. To run it by hand, log Wrangler in and run:

```
node scripts/verify-deployment.ts --environment test --api-url <API address> --web-url <website address> --commit <commit> --deployed api,web
```

### Inputs and outputs

All five options are required; `--deployed` may be empty. Wrangler needs `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID`, or a local login. It reads each listed Worker's deployment status through
Wrangler, sends requests to both addresses, and prints the result. It changes nothing.

### Behavior

For each app in `--deployed`, the live Worker version must serve all traffic and carry the commit as
its message. Then these requests must match: the API health endpoint, the website's start page, an
unknown website page, and the API health endpoint through the website, which checks the forwarding.
The API must also answer an unknown route with `404` and `/api/v1/me` without a session with `401`
UNAUTHENTICATED, which shows that its configuration is complete. A new deployment takes a few
seconds to answer everywhere and for Wrangler to report it, so the live-version check and each
failing request are repeated every 5 seconds, up to 18 times. In an environment listed in
`SIGN_IN_ENVIRONMENTS`, only TEST, it then runs the [signed-in check](#signed-in-checkts), with the
account in `DEPLOYMENT_CHECK_EMAIL` and `DEPLOYMENT_CHECK_PASSWORD`, up to 3 times: five failed
sign-ins would block the account for 15 minutes.

### Failure and verification

Any remaining problem is listed on standard error and the script exits with status 1. Run
`node --test scripts/verify-deployment.test.ts`. The tests use a simulated environment; they do not
contact Cloudflare.

### Related documentation

[TEST deployment workflow](../docs/workflows/deploy-to-test/README.md) and
[testing strategy](../docs/TESTING.md).

## verify-deployment.test.ts

### Purpose

[`verify-deployment.test.ts`](verify-deployment.test.ts) tests the deployment checks.

### Invocation

Run `node --test scripts/verify-deployment.test.ts`. PR validation also runs it.

### Inputs and outputs

Imports `verify-deployment.ts` and answers its requests with invented responses. Node's test runner
reports results.

### Behavior

Checks that a healthy environment passes, that a slow new deployment is retried, that lasting
failures are all reported, the message for each kind of mismatch, how the live commit is read from
Wrangler's status data, that a retried task stops once it succeeds or runs out of attempts, and that
each app with another live version is named.

### Failure and verification

A wrong result or message fails the test. It does not test a real deployment or Wrangler itself.

### Related documentation

[TEST deployment workflow](../docs/workflows/deploy-to-test/README.md).

## signed-in-check.ts

### Purpose

[`signed-in-check.ts`](signed-in-check.ts) signs in to a deployed environment with a synthetic
account, as a browser would, to prove that sign-in works there.

### Invocation

Called by `verify-deployment.ts` for an environment whose API is configured; it has no command line
of its own.

### Inputs and outputs

Reads `DEPLOYMENT_CHECK_EMAIL` and `DEPLOYMENT_CHECK_PASSWORD`, secrets of the GitHub environment,
and the website address. Returns a list of problems.

### Behavior

Through the website's address it signs in with the `Origin` header the website would send, reads
`/api/v1/me` with the session cookie and checks that it is the same account, and signs out. It
changes no record: the session row it adds is removed again. Missing secrets are a problem, not a
skipped check.

### Failure and verification

Run `node --test scripts/signed-in-check.test.ts`, which uses a simulated website. A refused sign-in
usually means the account or its secrets changed; the
[runbook](../docs/RUNBOOKS.md#the-deployment-check-account) recreates them.

### Related documentation

[TEST deployment workflow](../docs/workflows/deploy-to-test/README.md).

## signed-in-check.test.ts

### Purpose

[`signed-in-check.test.ts`](signed-in-check.test.ts) tests the signed-in check.

### Invocation

Run `node --test scripts/signed-in-check.test.ts`. PR validation also runs it.

### Inputs and outputs

Answers the check's requests with a simulated website. Node's test runner reports results.

### Behavior

Checks the three requests with their cookie and origin, missing secrets, a refused sign-in, another
profile, a failed sign-out, and no answer.

### Failure and verification

A wrong request or message fails the test. It does not contact a real environment.

### Related documentation

[`signed-in-check.ts`](#signed-in-checkts).

## github-api.ts

### Purpose

[`github-api.ts`](github-api.ts) is a small shared module, not an executable: it sends authenticated
read requests to the GitHub API for `release-plan.ts` and holds a small type check that
`verify-deployment.ts` also uses.

### Invocation

Imported only.

### Inputs and outputs

Reads `GITHUB_TOKEN`, `GITHUB_REPOSITORY`, and the optional `GITHUB_API_URL`. Returns the parsed
JSON answer.

### Behavior

Requests a path under the repository and fails on any answer that is not successful.

### Failure and verification

Throws when a variable is missing or GitHub refuses the request. It has no test of its own, and the
tests of `release-plan.ts` do not call it.

### Related documentation

[`release-plan.ts`](#release-plants).

## test-repository.ts

### Purpose

[`test-repository.ts`](test-repository.ts) is a shared test module, not an executable: it gives
`release-plan.test.ts` and `prod-deployment.test.ts` a throwaway Git repository to commit and tag
in.

### Invocation

Imported only, by tests.

### Inputs and outputs

Takes a folder name prefix. Returns the new folder under the system's temporary directory and a
`git` function that runs Git there and returns its trimmed output.

### Behavior

Runs every Git command with a fixed test identity and without commit signing, so the user's own Git
settings neither sign nor name the test commits.

### Failure and verification

`git` throws when a Git command fails. The test that creates the repository removes the folder when
it ends. The module has no test of its own; the two tests that use it exercise it.

### Related documentation

[`release-plan.test.ts`](#release-plantestts) and
[`prod-deployment.test.ts`](#prod-deploymenttestts).

## prod-deployment.ts

### Purpose

[`prod-deployment.ts`](prod-deployment.ts) decides whether a version may be released to PROD or
rolled back to, and which apps a deployment needs.

### Invocation

Called by the [PROD deployment workflow](../docs/workflows/deploy-to-prod/README.md) as
`node scripts/prod-deployment.ts check` and `node scripts/prod-deployment.ts plan`. Both can be run
by hand to see what a run would decide; neither deploys anything.

### Inputs and outputs

Both commands require `OPERATION` (`release` or `rollback`).

- `check` also requires `GITHUB_REF_TYPE`, `GITHUB_REF_NAME`, `GITHUB_REPOSITORY`, and
  `GITHUB_TOKEN`. It reads the repository's 100 most recent GitHub releases.
- `plan` also requires `GITHUB_SHA`, `ENVIRONMENT`, and `GITHUB_OUTPUT`, a checkout with full
  history, and Wrangler credentials. It reads each Worker's live version through Wrangler and
  appends `apps`, a comma-separated list, to the file named by `GITHUB_OUTPUT`.

Problems are printed on standard error. Neither command changes anything outside that output file.

### Behavior

`check` accepts only a version tag that has a GitHub release. For `release` the release must still
be a pre-release and be newer than every promoted release. For `rollback` it must already be
promoted.

`plan` selects an app when the environment has no known version of it, or when the app is affected
between the commit the environment runs and the selected commit; an app already at the selected
commit is left out. For `rollback` it selects every app that is not at the selected commit, because
Nx reports nothing affected when it compares a newer commit with an older one. Before that it stops
when the environment already runs the version, or when the files in `apps/api/migrations/` differ
between the selected commit and the commit the API runs, or when that commit is unknown.

A Worker whose status cannot be read counts as having no known version.

### Failure and verification

Any refusal exits with status 1 and a message saying why. Run
`node --test scripts/prod-deployment.test.ts`. The tests do not contact GitHub or Cloudflare.

### Related documentation

[PROD deployment workflow](../docs/workflows/deploy-to-prod/README.md),
[deployment guide](../docs/DEPLOYMENT.md#production-history-and-rollback), and
[`verify-deployment.ts`](#verify-deploymentts).

## prod-deployment.test.ts

### Purpose

[`prod-deployment.test.ts`](prod-deployment.test.ts) tests the rules for releasing to PROD and
rolling back.

### Invocation

Run `node --test scripts/prod-deployment.test.ts`. PR validation also runs it.

### Inputs and outputs

Imports `prod-deployment.ts` and gives it invented releases and live versions. One test creates a
temporary Git repository in the system's temporary directory and removes it afterwards. Node's test
runner reports results.

### Behavior

Checks that a verified, unreleased version is accepted; that branches, non-version tags, versions
without a pre-release, versions that already succeeded, and pre-releases older than the released
version are refused for a release; that a retry deploys only the missing app; that a rollback needs
a released version, stops when it is already running, and stops for different or unknown migrations;
and how apps are selected.

### Failure and verification

A wrong decision or message fails the test. Git must be installed. It does not test GitHub,
Cloudflare, the approval step, or release promotion.

### Related documentation

[PROD deployment workflow](../docs/workflows/deploy-to-prod/README.md).
