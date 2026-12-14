# Development Workflow

## Current status

The foundation is in progress. The initial web page and API health endpoint are scaffolding, not
business features. The API build currently type-checks only; it is not a deployable artifact.

The API has a local Node server, a Worker entry tested in Workerd, and isolated local commands for
the SQLite database, synthetic seed data, and private file storage. The local API implements
registration, email verification, sign-in, password recovery, account memberships, invitations,
per-area access, the deleted-items and activity endpoints, properties, rooms, and tenants, rental
contracts with signing conflicts, endings, and renewals, and manual rent records (expected rent,
receipts and their allocations, credit, reductions, and correction history) on the local database.
Expected rent can also be generated from a weekly, monthly, quarterly, half-yearly, or yearly
schedule, with a preview. Deposit money received, returned, and deducted is tracked apart from rent,
and a later rent amount can be proposed, previewed, and applied. The local API also covers expenses,
maintenance, private documents checked by a stand-in scanner, notifications and the calendar,
reports, the activity, and the dashboard, and purges expired deleted records when it starts and then
every hour. The Worker entry point serves the same API on D1, with emails recorded in the database,
once its configuration is complete; it is tested in workerd. The web app builds as a Next.js static
export, which browser tests exercise in local workerd. It has pages for sign-in, registration, email
verification, and password recovery, and the application shell: navigation, account selector, a
dashboard with what to do first, a 90-day rent forecast, occupancy, the next dates, open
maintenance, the latest activity, and the caller's access, and settings pages for user preferences,
including a selector for the five themes, the account name, members and invitations, and changing
the password, and a page for accepting an invitation. It also has pages for properties, their rooms
to rent, and their tenants: a list, a page per property, and forms to add and change, and pages for
rental contracts: a list, step-by-step questions to create or change a contract, and a page per
contract with signing, renewal, early end, and cancellation, and pages for rent, expenses,
maintenance, documents, notifications, the calendar, reports, and the activity. The full-stack
journeys run the static export against the whole API, in local workerd on D1 and on the Node server
with SQLite. Nothing has been verified in a deployed Worker.

`npm audit` currently reports a moderate-severity development dependency advisory in the Nx and
TypeScript ESLint minimatch chains; production dependencies reported no advisories during this
validation. Track and re-evaluate the advisory before considering the foundation complete.

## Local setup and commands

Install Node.js 24 LTS (24.11 or later, below 25) and npm 11 or later. Node.js 24.22.3 and npm
11.19.1 were used for validation. From the repository root in a clean checkout:

```sh
npm ci
npx playwright install chromium
npm run format:check
npm run lint
npm run duplication
npm run typecheck
npm test
npm run test:graph
npm run test:e2e
npm run test:journeys
npm run build
```

`npm run lint` runs ESLint on the workspace and then `npm run duplication`, which fails on any
copied block of code (see [code conventions](#code-conventions)). `npm test` runs the API unit,
local SQLite migration and seed, local data and file-storage, Node HTTP, and Workerd/D1 integration
tests. `npm run test:graph` checks Nx affected project and target selection for isolated web and API
changes and for each shared package. `npm run test:e2e` builds the web app, serves the static export
from Miniflare's local workerd on port 3100, and runs Chromium tests against it.
`npm run test:journeys` builds the web app and serves it twice with the whole API: on port 3200
through the Worker application on an empty local D1 database and R2 bucket, and on port 3201 through
the Node server on an empty SQLite database in `apps/api/.local/journeys/`, apart from the
development data. Chromium then follows the journeys in [`tests/journeys/`](../tests/journeys/) on
both with synthetic users; for one of them, run
`npx playwright test --config tests/journeys/playwright.config.ts` with `--project=node` or
`--project=worker`. The journeys read the emails at `/api/test-outbox`, which only these test
servers have. `npm run build` writes the web app's static export to the ignored `apps/web/out/`
directory and type-checks the remaining projects; it does not produce an API deployment artifact. On
Windows, Next.js (seen in 16.5.0) puts the files that are loaded before a link is followed in
folders instead of giving them names with dots, so the website asks for files that do not exist and
some browser tests fail. The web build therefore ends with
[`export-file-names.ts`](../apps/web/export-file-names.ts), which renames them; on Linux, where the
deployed website is built, it finds nothing to rename. PR validation selects affected projects from
the PR base and head, checks each affected app in a parallel matrix, and checks affected shared
projects separately. Each selected project's lint, type, unit-test, and build targets run on the
whole project, not just changed files; affected apps with a browser target also run it. Formatting
normally checks changed files; changes to formatting configuration or dependency manifests trigger a
workspace-wide check. Root tooling and metadata checks run independently. The hand-maintained UI
concept HTML is excluded from automatic formatting.

## Local environment

Run `npm run dev` from the repository root to prepare the local data and start both applications. It
applies pending migrations and the synthetic seed, creates the private file-storage directory, then
serves the scaffold web page at `http://localhost:3000` and the API at
`http://127.0.0.1:8787/api/v1/health`. Stop both servers with Ctrl+C. To start one application
without preparing local data, use `npm run dev --workspace @rent-hub/web` or
`npm run dev --workspace @rent-hub/api`. None of these commands requires environment variables,
provider credentials, or network access to Cloudflare.

The local API accepts document uploads and checks them with a stand-in scanner. It is not a malware
scanner: it rejects only the standard antivirus test file (EICAR) and lets every other file through,
so that both outcomes can be tried. Use synthetic files only.

All local data lives in the Git-ignored `apps/api/.local/` directory: the SQLite database
`rent-hub.sqlite` and the `storage/` directory for private test files. The locations are fixed; the
commands accept no paths, so they cannot be pointed at D1, R2, TEST, or PROD. Run the data commands
from the repository root:

| Command                                                 | Effect                                                                                                                                                    |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run local:setup --workspace @rent-hub/api`         | Apply pending migrations and the synthetic seed, and create the storage directory. Safe to repeat.                                                        |
| `npm run local:reset --workspace @rent-hub/api`         | Delete the local database and stored files, then run the setup again. It also deletes the local email outbox. Other files in `apps/api/.local/` are kept. |
| `npm run db:migrate --workspace @rent-hub/api`          | Apply pending migrations only.                                                                                                                            |
| `npm run db:seed --workspace @rent-hub/api`             | Apply pending migrations and add any missing synthetic records. It does not change or delete existing rows; use the reset for a clean baseline.           |
| `npm run db:query --workspace @rent-hub/api -- "<SQL>"` | Run one SQL statement against the local database opened read-only and print the rows.                                                                     |

For example, `npm run db:query --workspace @rent-hub/api -- "SELECT * FROM account_memberships"`
lists the seeded memberships. You may also open the database file with another SQLite tool. Never
copy production data into the local database or storage.

The seed in [`apps/api/seeds/local.sql`](../apps/api/seeds/local.sql) is deterministic and entirely
fictional. Every identifier starts with `synthetic-`:

- Users `synthetic-user-owner`, `synthetic-user-editor`, `synthetic-user-viewer`, and
  `synthetic-user-second-owner`.
- Accounts `synthetic-account-first` (owned by `synthetic-user-owner`, with the editor and viewer as
  members) and `synthetic-account-second` (owned by `synthetic-user-second-owner`, with the editor
  as a member of a second account).
- Per-area access examples for the `properties`, `payments`, and `documents` areas.
- A pending invitation `synthetic-invitation-pending` to the first account. Its stored hash matches
  no secret, so it cannot be accepted.
- Property `synthetic-property-first` in the first account, with the room `synthetic-room-first` and
  the linked tenant `synthetic-tenant-first`, and property `synthetic-property-second` in the second
  account.
- Contracts `synthetic-contract-signed` (the room for 2026, renewing for 12 months) and
  `synthetic-contract-draft` (the same room for 2028) in the first account.
- Expected rent for January and February 2026 on the signed contract, and the receipt
  `synthetic-rent-receipt-first` of 500,00 €, of which 450,00 € settles January and 50,00 € stays as
  credit.
- A remembered monthly rent schedule of 450,00 € due on day 8 for the signed contract, not
  automatic.
- A deposit of 900,00 € received on the signed contract (`synthetic-deposit-received`) and a
  proposed rent of 470,00 € from 2027 (`synthetic-rent-change-proposed`).

The seeded users have no credentials and cannot sign in; register a user to try authentication. Add
synthetic records for new tables to the seed with the migration that creates them.

### Trying authentication locally

No email is sent locally. Each message is written as a text file to `apps/api/.local/outbox/`; open
the newest file to find the verification or reset link and open that link in the browser while the
website is running, as described in [Using the website locally](#using-the-website-locally). An
invitation link opens the same way. To call the API directly instead, copy the value after
`#token=`. Every `POST` needs the `Origin` and `Content-Type` headers shown:

```sh
curl -i http://127.0.0.1:8787/api/v1/auth/register \
  -H "Origin: http://localhost:3000" -H "Content-Type: application/json" \
  -d '{"email":"me@example.test","password":"a long passphrase"}'

curl -i http://127.0.0.1:8787/api/v1/auth/email-verification/confirm \
  -H "Origin: http://localhost:3000" -H "Content-Type: application/json" \
  -d '{"token":"<value from the outbox file>"}'

curl -i http://127.0.0.1:8787/api/v1/auth/login \
  -H "Origin: http://localhost:3000" -H "Content-Type: application/json" \
  -d '{"email":"me@example.test","password":"a long passphrase"}'

curl http://127.0.0.1:8787/api/v1/me \
  -H "Cookie: __Host-rent_hub_session=<value from the login response>"
```

The local server applies pending migrations when it starts and hashes passwords at the full
recommended cost. The [API specification](API.md#implemented-authentication-endpoints) lists every
implemented endpoint.

Local commands, the local Node server, and the API tests refuse to run when `RENT_HUB_ENV` is set to
anything other than `local`; see [Configuration](CONFIGURATION.md). The API tests use in-memory
databases, temporary directories, and Miniflare; they do not read or change `apps/api/.local/`.

### Using the website locally

Run the API and the website in two terminals, then open `http://localhost:3000/sign-in`:

```sh
npx nx run api:dev
npx nx run web:dev
```

Create a user at `http://localhost:3000/register`, then open the verification link from the newest
file in `apps/api/.local/outbox/`. The user stays in the local database until `local:reset`, so this
is needed once. The API sends at most one verification or reset email per address per minute and
answers the same either way, so a reset requested within a minute of registering writes no file. The
`curl` commands above use Bash syntax; in PowerShell use `curl.exe` or `Invoke-RestMethod`, because
`curl` there is a different command. While developing, `next dev` forwards every request under
`/api` to the local API on port 8787, so the browser uses one origin as it will when deployed. This
forwarding exists only in `next dev`; the static export contains no server code. The `preview`
command serves the static export without an API, so the application pages there only show that the
session could not be loaded.

The browser tests do not start the API. They answer the website's API requests inside the browser
with fixed data.

### Troubleshooting

- **`Local commands and tests only run when RENT_HUB_ENV is unset or "local"`:** unset
  `RENT_HUB_ENV` in the shell, or set it to `local`.
- **`Applied migration is missing, reordered, or changed`:** the local database was created from a
  different migration history. Do not edit an applied migration; run the reset to rebuild the local
  database.
- **`Local database not found; run the local setup first`:** run the setup or `npm run dev` before
  querying.
- **`attempt to write a readonly database`:** `db:query` is read-only. Change local data with
  another SQLite tool, or extend the seed and reset.
- **`Local data path must not be a symbolic link`:** remove the link so the data stays inside the
  repository directory.
- **The reset cannot delete the database on Windows:** close any other program that has the file
  open, then retry.
- **`EADDRINUSE` or a port already in use:** stop the earlier server using port 3000 or 8787.

Node may print an experimental SQLite warning.

To preview the static export the way Cloudflare would serve it, run `npm run build` and then
`npm run preview --workspace @rent-hub/web`, and visit `http://127.0.0.1:8788`. The preview reads
the static asset settings in `apps/web/wrangler.json`, serves `apps/web/out/` from local workerd,
and does not contact Cloudflare. It fails if the export has not been built. `npx nx run web:preview`
builds first. The web app must stay compatible with static export; the build fails on unsupported
server features listed in the
[decision record](DECISIONS.md#nextjs-deployment-on-cloudflare-workers).

Next.js automatic agent-rule file generation is disabled so starting the web server does not modify
the working tree; follow the repository's `AGENTS.md` and the installed Next.js documentation when
working on the web app.

## Workspace layout

- `apps/web`: Next.js client built as a static export, with a local workerd preview script and a
  compatibility prototype page; depends on `packages/localization`.
- `apps/api`: application health use case, Web Request/Response boundary, Node HTTP and Worker entry
  points, logging adapter, SQL migrations and local seed, authentication use cases with SQLite and
  D1 adapters, and Node-only local data, email-outbox, and file-storage adapters; depends on
  `packages/contracts` and `packages/localization`.
- `packages/contracts`: initial health response contract used by the API.
- `packages/localization`: initial Portuguese UI messages used by the web app.
- [`services/scanner`](../services/scanner/README.md): the malware scanner service, with its
  container image. It is not an app, because it does not run on Cloudflare; its own workflows deploy
  it.
- `tests/journeys`: browser journeys through the website and the whole API, in local workerd and on
  the Node server. Nx marks it as depending on both apps, so a change to either runs it; it is
  checked with the shared projects and never deployed.
- `scripts`: PR and hook validation, and affected-graph verification.

Nx models each shared package's actual consumers. Neither existing package is currently consumed by
both apps; cross-app shared-package selection will need verification when such a dependency exists.
Type checks and lint use Nx caching with declared workspace and runtime inputs. API tests are not
cached because they start local Node and Workerd runtimes; the Next.js build and browser test are
not cached because their environment-dependent behavior has not been fully modeled.

Miniflare is a development-only Workerd test harness; it does not connect to Cloudflare or deploy
resources. Wrangler, pinned to an exact version, is used only by the deployment workflow and for
manual Cloudflare commands. The root overrides pin patched `sharp` and Miniflare's `undici` and `ws`
until Miniflare's pinned dependencies are updated, and a patched `minimatch` for Nx, which pins an
older one. Re-evaluate the overrides when upgrading Miniflare or Nx.

Every job that needs dependencies uses the shared
[`setup-workspace`](../.github/actions/setup-workspace/action.yml) action, so PR validation and TEST
deployment set up the same way. It installs Node.js, then restores `node_modules` from a GitHub
cache whose key is the runner system, the Node.js version, and the hash of `package-lock.json`. Only
on a miss does it run `npm ci`, helped by a cache of npm's downloads, and save the result. With
`browser: true` it restores Playwright's Chromium the same way, keyed on the Playwright version, and
installs it on a miss. A changed lockfile or Playwright version changes the key, so a stale cache
cannot be used. A cache saved by a pull request is visible only to that pull request; runs on `main`
save the caches that all pull requests share. Nx's task cache is not kept between runners: results
from a pull request would not be visible on `main`, and affected selection already skips unchanged
projects.

Browser tests run in their own job, in parallel with the app's lint, type-check, unit-test, and
build job, so the slower of the two decides the time instead of their sum. The browser job builds
the website itself, which costs runner time but not waiting time.

Measured on 2026-12-08 for a pull request that affects every project, from the start of the run to
the end of its last job:

| Case                              | Before | With caches | With caches and a separate browser job |
| --------------------------------- | ------ | ----------- | -------------------------------------- |
| Lockfile unchanged                | 133 s  | 98 s        | 77 s                                   |
| First run after a lockfile change | 192 s  | 152 s       | Not measured                           |

Each figure is one run, and runner speed varies by several seconds. In the unchanged case the setup
of a job fell from 14–27 s to 6–15 s and the Chromium installation (19–34 s) disappeared. The first
TEST deployment run, before these changes, took 249 s; it has not been measured since.

## Planned foundation

The remaining foundation work includes:

- Runtime validation for future provider bindings and API features beyond health.
- Remaining feature migrations and database adapters, with matching synthetic seed data.
- Sign-in pages, a single local origin for the website and API, the owner's domain for email
  sending, and wiring authentication into the Worker entry point.
- Streaming of downloads. The document API and pages exist; see the
  [document endpoints](API.md#implemented-document-endpoints) and the
  [document pages](UI-DESIGN.md#implemented-document-pages).

## Branch and pull request workflow

1. Review product, architecture, and feature documentation.
2. Create a feature branch from `main` using `rent-xxxxx` with a five-digit sequential feature
   number.
3. Implement the change in the correct application/package and add tests.
4. Update affected docs and the glossary.
5. Run relevant local checks and verify runtime compatibility where applicable.
6. Commit as `type(RENT-xxxxx): concise lowercase description`, using the branch's five-digit
   number.
7. Open a pull request to `main`, selecting exactly one of Major, Minor, or Patch. Its title must
   follow the commit format and leave room for GitHub's ` (#number)` suffix within the 120-character
   description limit.
8. Pass PR validation and obtain one approval.
9. Squash and merge using a correctly formatted commit subject; merged changes are then considered
   for TEST deployment. Do not edit the final squash subject to bypass the convention.

For example, `rent-00007` uses the scope `RENT-00007` for every commit and the PR title.
Feature-branch number allocation is not automated.

Allowed commit types are `feat`, `chore`, `refactor`, `fix`, and `doc`. The description must not
start with an uppercase letter or exceed 120 characters. These rules come from the shared
[`@cgcnnunes/commitlint-config`](https://github.com/Cgcnnunes/shared-configs);
[`commitlint.config.ts`](../commitlint.config.ts) only supplies the app name `RENT` and the branch.

## Dependency updates

[Dependabot](../.github/dependabot.yml) watches the npm packages and the GitHub Actions used by the
workflows and the shared setup action. It opens pull requests by itself; nobody creates a branch or
an issue for them.

| Kind             | When                                    | What one pull request contains                                                |
| ---------------- | --------------------------------------- | ----------------------------------------------------------------------------- |
| npm versions     | Mondays, 07:00 Lisbon time              | Every minor and patch update together, or one major update or family          |
| Actions versions | First day of the month, 07:00           | Every action update together                                                  |
| Security         | As soon as GitHub publishes an advisory | Every npm package with a fix for a known vulnerability, grouped when possible |

Rules that keep the number of pull requests low:

- At most one version-update pull request is open per kind. The next one is created only after the
  open one is merged or closed, so major updates arrive one at a time.
- Packages that must have the same major version are updated to a new one in one pull request:
  ESLint with `@eslint/js` and its plugins, Next.js with its ESLint config, React with its types,
  and commitlint. Before that, `@eslint/js` 10 arrived alone while ESLint stayed on 9.
- ESLint 10 is used although `eslint-plugin-react`, `eslint-plugin-import`, and
  `eslint-plugin-jsx-a11y`, which `eslint-config-next` installs, do not name it as supported yet.
  npm only warns. On 2026-12-14 ESLint 9 and 10 reported the same 31 problems on a file written to
  break their rules.
- A version is not proposed in its first seven days after publication. Security updates are not
  delayed.
- Playwright version updates are skipped. Upgrade `@playwright/test` by hand; the cached browser is
  replaced automatically because its cache key contains the Playwright version.
- Major updates of `@types/node` are skipped: its major version must be that of the Node.js version
  the project runs on. Upgrade both by hand, together.
- TypeScript major updates are skipped. TypeScript 7 is a new compiler without the JavaScript API
  that `typescript-eslint` and the Next.js build load, and `typescript-eslint` 8.75.0 accepts only
  versions below 6.1, so `npm ci` fails with it (seen on 2026-12-14). Remove the rule from
  `dependabot.yml` once both support TypeScript 7; minor and patch updates of 6 still arrive.
- Dependabot has no option for a minimum number of packages in a pull request. A weekly pull request
  may therefore contain one update or twenty.

Each Dependabot pull request and commit is titled `dep(RENT-00000): <Dependabot message>`, for
example `dep(RENT-00000): bump the npm-minor-and-patch group with 5 updates`. Commitlint accepts the
`dep` type and the `RENT-00000` scope only on a branch whose name starts with `dependabot/`, and
accepts nothing else there. A Dependabot pull request has no release-type selection; PR validation
skips that one check for pull requests opened by Dependabot, and the release plan counts the merge
as Patch.

Review a Dependabot pull request like any other: read the listed changes, wait for PR validation,
approve, and squash-merge without editing the subject. Merging deploys to TEST and creates a patch
pre-release. To have Dependabot rebuild a pull request, comment `@dependabot recreate`; the local
push hook does not allow pushing to a `dependabot/` branch, so make larger fixes in a normal
`rent-xxxxx` branch and close the Dependabot pull request.

## Git hooks

For a beginner-friendly explanation of each hook, command, and supporting script, see the
[Git hooks guide](HOOKS.md).

- **Pre-commit:** `git diff --cached --check` rejects whitespace errors and conflict markers;
  `node scripts/check-staged.ts` checks formatting for staged files and rejects partially staged
  files; `npm run lint` lints the workspace. Partially staged files must have their remaining
  changes staged or set aside first, so checks cannot validate a different version from the commit.
- **Commit-msg:** Commitlint enforces the format, matching uppercase branch scope, allowed type, a
  description that does not start with an uppercase letter, and description length; PR validation
  uses the same rules against the PR head branch.
- **Pre-push:** `node scripts/push-policy.ts` validates the branch refs; `git merge-base` selects
  the local `origin/main` base. `tsc` type-checks the scripts and `node --test` tests their
  policies; `nx affected` runs unit tests and type checks for affected projects, and `npm run build`
  builds the workspace. Generated build files remain ignored by Git. Fetch `origin/main` before
  pushing; browser tests run in PR validation rather than this hook.

Husky installs the hooks during `npm ci`; PR validation remains authoritative. Local hooks do not
access PROD resources.

The PR workflow validates each PR commit subject and the PR title, including the GitHub squash
suffix. It uses `node --test scripts/validate-commit-messages.test.ts` to test the validator. A PR
check cannot validate edits made to the squash message at merge time. A GitHub-side commit metadata
restriction was rejected by the current repository configuration, so the person merging must check
the final subject. The existing administrator bypass also remains in place.

The remaining scripts use TypeScript with Node 24's built-in type stripping, and
`scripts/tsconfig.json` provides explicit type checking:

- `check-staged.ts` selects staged files and verifies that the files checked match the versions
  being committed.
- `push-policy.ts` validates each branch ref passed by Git and reports whether a branch needs
  checks.
- `commitlint.config.ts` defines the subject rules used for commits and PR validation; locally it
  reads the current branch, while CI supplies `COMMIT_BRANCH` from the PR head. The PR workflow adds
  the squash-title suffix before checking the title.
- `ci-projects.ts` selects the app matrix and shared-project checks for PR validation and for TEST
  deployment.
- `release-plan.ts` and `verify-deployment.ts` serve the
  [TEST deployment workflow](workflows/deploy-to-test/README.md): they calculate the version and
  notes, and check the deployed environment. `prod-deployment.ts` decides for the
  [PROD deployment workflow](workflows/deploy-to-prod/README.md) whether a version may be released
  or rolled back to and which apps to deploy. Each has a test file, run by PR validation.
- `check-environments.ts` rejects Cloudflare configuration that would let TEST and PROD share
  resources; run it with `npm run check:environments`.
- `hooks.test.ts`, `validate-commit-messages.test.ts`, `affected-graph.test.ts`,
  `ci-projects.test.ts`, and `check-environments.test.ts` test hook policy, subject rules, Nx
  selection, and the environment check.

See the [script reference](../scripts/README.md) for invocation, inputs, and failure handling, and
the [PR validation guide](workflows/execute-pr-validation/README.md) for the workflow's jobs and
diagram.

## Code conventions

- Use strict TypeScript, explicit public contract types, and explicit function return types.
- Do not use `any`; avoid unsafe assertions.
- Validate external input at system boundaries.
- Format with Prettier using the shared
  [`@cgcnnunes/prettier-config`](https://github.com/Cgcnnunes/shared-configs), named in
  `package.json`: single quotes, semicolons, trailing commas, a width of 100, wrapped Markdown
  prose, and LF line endings, which `.gitattributes` also gives every checkout.
- Order imports, exports, and object keys alphabetically where safe and meaningful; preserve order
  where it affects behavior or clarity.
- Do not use magic numbers. Give every number with a meaning a named constant, such as a status,
  port, limit, size, offset, or file mode. ESLint enforces this outside test files; only `0`, `1`,
  and array indexes are allowed inline.
- Do not use magic words. Give a string a named constant when it is a protocol or domain value, such
  as a route, method, header, error or event code, environment variable, file name, command, or
  pattern, or when it is repeated. The `sonarjs/no-duplicate-string` rule rejects a string repeated
  outside tests; reviewers enforce the rest. Exempt: test data and expectations, import paths,
  type-level literals, object keys, a message used once, and an option value passed once to a typed
  platform or library call, such as an encoding.
- Name module-level constants that hold fixed values in `UPPER_CASE`, for example `DATE_LENGTH` or
  `TOKEN_PATTERN`. Functions, object instances, tool configuration objects, and values computed
  while a script runs keep `camelCase`. Reviewers enforce this.
- Group values of the same kind in an enum object rather than in separate constants:
  `export const HttpMethodEnum = { GET: 'GET', POST: 'POST' } as const;` with its value type
  `export type HttpMethod = (typeof HttpMethodEnum)[keyof typeof HttpMethodEnum];`. Name the object
  in `PascalCase` with the `Enum` suffix, its keys in `UPPER_CASE`, and the type without the suffix.
  Derive a list of the values with `Object.values(HttpMethodEnum)`. Do not use TypeScript `enum`
  declarations: Node runs the API by stripping types, which they do not survive. A value with no
  siblings stays a single `UPPER_CASE` constant.
- Every folder that other folders import from has an `index.ts` that re-exports its modules with
  `export * from './module.ts'` (the website leaves out the extension). Import another folder only
  through its index, for example `from '../domain/index.ts'` in the API or `from '../../_lib'` on
  the website; files in the same folder import each other directly, never through their own index,
  so that modules do not load each other in a loop. The `rent-hub/folder-imports` lint rule enforces
  both.
  - An index re-exports only its own folder's files, not its subfolders.
  - It leaves out tests, Next.js route files such as `page.tsx`, and entry points: `node-main.ts`,
    `node-local.ts`, `worker.ts`, and the Worker test fixture. Importing an entry point would start
    it, and the Node entry points must stay out of the Worker bundle.
  - Node-only code lives in folders the Worker does not import, such as `node`,
    `infrastructure/sqlite` and `infrastructure/local`, because an index pulls all of its folder
    into whoever imports it.
  - Two modules in one folder must not export the same name; give each a specific name, such as
    `NO_EXPENSE_FILTERS`.
  - The website's `package.json` declares `"sideEffects": ["*.css"]`, so the bundler drops the
    re-exports a page does not use. Without it, every feature page loads the code of every feature.
    A module that must run when it is imported has to be added to that list.
- Define each value once, where every user can import it, and do not copy it into another file:
  - `@rent-hub/contracts` holds what the API and the website share: protocol values in `http.ts`
    (methods, statuses, headers, media types, error codes, query parameters, request fields, email
    link paths), input rules in `validation.ts`, time units in `time.ts`, and the currency, date
    locale, time zones and label separator in `region.ts`. Domain value enums, such as
    `AccessLevelEnum` or `RentStatusEnum`, and the length limits live in `index.ts`.
  - The API keeps SQL fragments in `apps/api/src/infrastructure/sql/sql-text.ts`, and the website
    keeps page paths in `apps/web/app/_lib/paths.ts` and its separators, decimal marks, and
    confirmed actions in `apps/web/app/_lib/text.ts`.
  - Data that several tests share lives in `apps/api/src/testing/fixtures.ts` and
    `apps/web/e2e/fixtures.ts`.
- Two constants may hold the same value when they mean different things, such as two limits that
  happen to be equal or the step numbers of different flows; do not merge them. Code that cannot
  import the other side keeps its own copy and says so in its name or comment: the scripts, the
  website preview server, and the browser tests, which must not import API test code.
- Keep functions focused, names meaningful, and abstractions justified.
- ESLint includes the recommended SonarJS rules, which reject likely bugs, security weaknesses, and
  functions whose cognitive complexity is above 15. Split a function that is too complex into named
  helpers or components at module level; a closure inside the function still counts towards it. Each
  exception states its reason where it is made:
  - `sonarjs/no-duplicate-string` does not apply to tests and browser tests, because test data and
    expectations are exempt from the magic-words rule.
  - `sonarjs/no-os-command-from-path` does not apply to `scripts/` and `commitlint.config.ts`, which
    run `git`, `npm`, and `npx` from the developer's or the runner's `PATH` on purpose.
  - The API's `DUMMY_PASSWORD` disables `sonarjs/no-hardcoded-passwords` on its line: it is no
    credential, only hashed so that a sign-in for an unknown email takes as long as one for a known
    email.
- Do not copy code. `npm run duplication` runs [jscpd](https://github.com/kucherenko/jscpd) with
  `.jscpd.json` over `apps`, `packages`, and `scripts`, tests included, and fails on any repeated
  block of at least 5 lines and 50 tokens. Move the shared part into a function, component, or test
  helper instead. Its one exception: `import` statements are ignored, because two files that import
  the same names in the same sorted order share no logic.
  - The API tests share their requests and setup through `apps/api/src/testing`: `createAccountApi`
    and `createContractApi` for requests, `useRentTest` and `usePropertyTest` for the people and
    records each test starts from, `RENT_PERIODS` for the expected rent of January to March 2026,
    `describePropertyRecordRules` for the rules that expenses and maintenance records share, and
    `createMemoryFileStorage` for stored files. The browser tests share theirs through
    `apps/web/e2e/page-helpers.ts` and `apps/web/e2e/property-records.ts`, and the script tests a
    throwaway Git repository through `scripts/test-repository.ts`.
- Keep user-facing text in localization resources rather than business logic.
- Do not access databases or provider bindings from the frontend.

## Documentation lifecycle

Documentation is part of implementation. Keep active guides aligned with actual behavior, remove
obsolete instructions when a feature changes, preserve released history in `CHANGELOG.md`, and
update the glossary when introducing terms. Follow the [documentation standard](DOCUMENTATION.md)
for workflow and script READMEs.
