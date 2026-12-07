# Decision Log

This log records choices gathered for the initial project baseline. Revisit decisions when implementation evidence or product needs change.

## Decided

| Topic                     | Decision                                                                                                                                                                                                        | Rationale                                                                                                                                                                                                |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product                   | Rent Hub, initially for landlords in Portugal                                                                                                                                                                   | Centralize property-management workflows                                                                                                                                                                 |
| Client                    | Responsive website for desktop, tablet, and mobile                                                                                                                                                              | One web client for the first release                                                                                                                                                                     |
| Initial locale            | `pt-PT`, EUR, `DD/MM/YYYY`, `Europe/Lisbon`                                                                                                                                                                     | Match the initial market                                                                                                                                                                                 |
| Documentation             | English                                                                                                                                                                                                         | Explicit user choice                                                                                                                                                                                     |
| Account ownership         | Rental data belongs to an account; self-service registration creates an owner account                                                                                                                           | Supports shared access without changing the owner model later                                                                                                                                            |
| Membership                | A user may belong to multiple accounts                                                                                                                                                                          | Supports invitations to other landlord accounts                                                                                                                                                          |
| Access                    | Built-in No access, Viewer, and Editor levels, assigned separately by application area                                                                                                                          | Enables limited access without a custom role builder                                                                                                                                                     |
| Member administration     | Account owner only                                                                                                                                                                                              | Keeps invitations and access changes controlled                                                                                                                                                          |
| Invitation defaults       | Viewer in each business area unless the owner changes it                                                                                                                                                        | Default invited members to read-only access while retaining owner-only member administration                                                                                                             |
| Editor deletion           | Editors may delete records; deleted records are recoverable for 30 days, then permanently deleted                                                                                                               | Allows routine cleanup with a recovery window                                                                                                                                                            |
| First-release scope       | All listed business modules                                                                                                                                                                                     | User requested all listed modules in the first usable release                                                                                                                                            |
| Payments                  | Manual recording first; integrations later                                                                                                                                                                      | Defer financial-provider integration complexity                                                                                                                                                          |
| Rental spaces             | Rent a whole property or user-named rooms under that property                                                                                                                                                   | Support independent room contracts while retaining the shared address                                                                                                                                    |
| Contract conflicts        | Inclusive dates; signed whole-property and same-room contracts cannot overlap; unresolved potential renewals block conflicting signatures                                                                       | Prevent double-booking while allowing simultaneous contracts for different rooms                                                                                                                         |
| Contract endings          | Manually record early end dates and retain original signed dates; show normal endings automatically                                                                                                             | Preserve history and calculate availability from the effective end                                                                                                                                       |
| Renewal                   | Landlord enters renewal terms and notice deadline; suggested renewals require confirmation                                                                                                                      | Avoid claiming automated legal determinations                                                                                                                                                            |
| Rent receipts             | Support multiple receipts and allocations across expected payments; suggest oldest outstanding first and retain unallocated contract credit                                                                     | Track arrears and excess payments without processing money                                                                                                                                               |
| Overdue rent              | A positive remaining balance becomes overdue the calendar day after its due date in `Europe/Lisbon`; unallocated credit does not reduce it until applied                                                        | Give consistent partial-payment balances and reminders                                                                                                                                                   |
| Rent reductions           | Record confirmed per-payment non-cash reductions separately from receipts, with explanation and history                                                                                                         | Preserve original rent and actual cash received                                                                                                                                                          |
| Rent schedules            | Manual by default; optional generation for confirmed periods with weekly, monthly, quarterly, six-monthly, or yearly frequency                                                                                  | Automate records without processing payments                                                                                                                                                             |
| Deposits                  | Record receipts, returns, and deductions separately from rent; allow a negative tracked balance only with warning and landlord confirmation                                                                     | Preserve the distinction between rent and deposits while allowing confirmed discrepancies                                                                                                                |
| Reminder channels         | In-app notifications and calendar first; email reminders later                                                                                                                                                  | Keep initial reminders simple while preserving authentication emails                                                                                                                                     |
| Document uploads          | PDF, JPEG, and PNG up to 20 MB per file initially; require a suitable successful malware scan before availability and block uploads if scanning is unavailable; monitor usage without a per-account quota       | Support common documents without exposing unscanned files while checking provider limits and costs                                                                                                       |
| Document associations     | Block record deletion while active documents are attached; restore deleted records before their documents, with independent 30-day deadlines                                                                    | Avoid silently deleting or orphaning documents while preserving separate recovery periods                                                                                                                |
| Dashboard forecast        | Predict the next 90 days from signed contracts and confirmed renewals; label estimates and avoid duplicate payment entries                                                                                      | Give landlords a forward view without treating unsigned agreements as commitments                                                                                                                        |
| Rental reports            | Show recorded original rent, reductions, and net rent due by due date, actual rent received by receipt date, and current overdue balance separately; warn of identifiable gaps without filling them             | Distinguish obligations from cash and forecasts without double-counting allocations                                                                                                                      |
| Expense reporting         | Group expenses by a required landlord-entered expense date, not an assumed payment or entry date                                                                                                                | Keep period totals explicit without implying payment tracking                                                                                                                                            |
| Archiving                 | Preserve property, room, and signer history; block property or room archive/delete for relevant active or future signed contracts or unresolved renewals                                                        | Keep active commitments visible while retaining inactive history                                                                                                                                         |
| Backend                   | Native Web APIs with no framework; Hono excluded                                                                                                                                                                | Keep HTTP delivery portable and business logic independent                                                                                                                                               |
| Monorepo                  | npm workspaces and Nx                                                                                                                                                                                           | npm is the selected package manager; Nx supports affected checks/deployments and caching for independently deployable apps                                                                               |
| Hosting                   | Cloudflare Free initially; prefer EU storage where available                                                                                                                                                    | Keep initial operating costs within the free tier                                                                                                                                                        |
| Data processing location  | No EU-only processing promise                                                                                                                                                                                   | Cloudflare Free is preferred; strict regional processing is not a launch guarantee                                                                                                                       |
| Repository                | Public, no license, default branch `main`                                                                                                                                                                       | Public viewing without granting an open-source reuse license                                                                                                                                             |
| Main protection           | Active ruleset requires pull requests, one approval, and the `PR validation` status check; blocks direct pushes, deletions, and force pushes; repository admins may bypass                                      | Protect the default branch while retaining the requested admin bypass                                                                                                                                    |
| UI proposals              | Show four variants for selection                                                                                                                                                                                | Explicit user preference                                                                                                                                                                                 |
| Selected UI               | Atlantic shared structure with Ledger, Atlantic, Bento, Casa, and Dark themes; Ledger is the default                                                                                                            | Keep layouts, functionality, and permissions consistent across themes                                                                                                                                    |
| Theme preference          | Store per user in the database; an optional logged-in browser cache is cleared on logout                                                                                                                        | Sync choices across sessions and devices while keeping the database authoritative                                                                                                                        |
| Deleted items             | Account-scoped; Viewers can list records in their permitted areas, Editors can restore                                                                                                                          | Preserve area permissions during the recovery period                                                                                                                                                     |
| Deleted rent periods      | Keep a separate minimal suppression marker after purge until an authorized editor confirms re-enabling the period or associated data is permanently erased                                                      | Respect deliberate deletion without retaining the deleted entry itself; privacy/erasure handling requires design                                                                                         |
| Rollback                  | Explicitly redeploy an older, previously successful PROD release after checking database compatibility                                                                                                          | Allow known-release recovery without treating it as a new release                                                                                                                                        |
| Release version           | Apply the highest PR release type once to the latest created release or TEST pre-release                                                                                                                        | Produce a single next version for a release containing multiple PRs                                                                                                                                      |
| Merge method              | Squash merges only, using the PR title as the default commit subject                                                                                                                                            | Avoid automatically generated merge commits and keep one commit per PR                                                                                                                                   |
| Authentication credential | Server-side session identified by a random secret in an HttpOnly `__Host-` cookie with `SameSite=Strict`; no JWT, bearer token, or refresh token; see the [record](#authentication-and-session-design)          | Owner asked for the safest option: sessions can be ended at once and nothing readable or forgeable is held by the browser                                                                                |
| Session lifetime          | 24 hours after last use and 7 days after login; the password is asked again for ownership transfer, account closure, and password change                                                                        | The app holds tenants' personal data; the owner left the value to this decision                                                                                                                          |
| API address               | The API is served under `/api` on the website's host, first on the Cloudflare-provided address and later on the owner's domain                                                                                  | One origin makes strict cookies work without cross-origin rules on either address                                                                                                                        |
| Challenges                | Single-use random secrets stored as hashes: email verification 24 hours, password reset 30 minutes, invitation and ownership transfer 7 days                                                                    | Short enough to limit a leaked link, long enough to be usable                                                                                                                                            |
| Safe responses            | Registration, resend, and reset requests answer identically for known and unknown addresses; login failures are generic                                                                                         | Do not reveal who has an account                                                                                                                                                                         |
| API conventions           | Opaque server-created identifiers, field-level validation codes, request identifiers, cursor pages of 25 (maximum 100), and `If-Match` versions for changes; see the [API specification](API.md#contract-rules) | Give every endpoint the same predictable behavior and prevent silent overwrites                                                                                                                          |
| Invitations               | One pending invitation per address per account, valid 7 days; only the invited verified address can accept                                                                                                      | Avoid duplicate or forwarded invitations granting access                                                                                                                                                 |
| Ownership                 | Exactly one owner; transfer needs the owner's password and the member's acceptance; the owner cannot leave or be removed                                                                                        | Chosen by the owner; an account can never be left without an owner                                                                                                                                       |
| Account closure           | Owner closes with password; access ends at once; reopenable for 30 days, then purged                                                                                                                            | Matches the 30-day recovery rule for records                                                                                                                                                             |
| Application areas         | `properties`, `tenants`, `contracts`, `payments`, `expenses`, `maintenance`, `documents`, `notifications`, and `activity`; a member with no recorded level has No access                                        | Taken from the access column of the API endpoint inventory; a missing level must never grant access                                                                                                      |
| Rate-limit counting       |                                                                                                                                                                                                                 | Fixed-window counters in the application database, keyed by a keyed hash of the address                                                                                                                  | Works the same in SQLite and D1 with no extra service; costs one database write per limited request                                       |
| Database access           | Adapters use single statements and atomic batches only, never interactive transactions                                                                                                                          | D1 offers batches but no interactive transactions; one repository then runs on both SQLite and D1                                                                                                        |
| Web deployment            |                                                                                                                                                                                                                 | Build the Next.js web app as a static export and serve it as Workers static assets, with no adapter and no Next.js server code on Cloudflare; see the [record](#nextjs-deployment-on-cloudflare-workers) | Keep real Next.js without a beta adapter or per-request server CPU on the Free plan; the separate API already owns data and authorization |

## Pending validation or implementation choice

| Topic                          | Current direction                                                                                      | Next step                                                                                                                                                                                                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cloudflare data location       | EU storage options where supported on Free; no EU-only processing guarantee                            | Create D1 databases and R2 buckets with the `eu` jurisdiction, which is fixed at creation; the documentation does not say whether the Free plan allows it, so confirm on the TEST account first. See the [plan verification](#cloudflare-free-plan-verification) |
| R2 billing                     | R2 needs a subscription and bills usage above its allowance automatically, with no spending cap        | Owner decides whether to accept a billable R2 subscription on each account before any bucket is created                                                                                                                                                          |
| Worker CPU limit               | Workers Free allows 10 ms of CPU time per request                                                      | Measure password hashing and file validation in a deployed Worker during the authentication and document decisions; the limit may rule out an algorithm or the Free plan                                                                                         |
| Usage warning thresholds       | Warn at 70% and treat 90% as critical for each free allowance, per environment                         | Owner confirms the percentages; the operator warning is implemented with the documents feature                                                                                                                                                                   |
| Nx cache                       | Use affected tasks and local task caching                                                              | Decide whether/when to enable remote caching                                                                                                                                                                                                                     |
| Password hashing cost          | PBKDF2-HMAC-SHA-256 through Web Crypto; 600,000 iterations locally, configurable per environment       | Local workerd needed about 150 ms at 600,000 iterations and 26 ms at 100,000, against 10 ms of CPU on Workers Free. Measure on the TEST Worker; the owner then chooses the paid plan or another approach                                                         |
| Local sign-in                  | The local API accepts requests whose origin is `http://localhost:3000`; no web page calls it yet       | Decide how local development serves the website and API on one origin when the sign-in pages are built                                                                                                                                                           |
| Unverified users               | Users who never verify stay in the database                                                            | Add a scheduled removal after 7 days, as decided, when scheduled work exists                                                                                                                                                                                     |
| User deletion and email change | Not in the decided contract                                                                            | Define with the personal-data erasure process                                                                                                                                                                                                                    |
| Email provider                 | Provider-independent delivery                                                                          | Select a provider and confirm free-tier limits before implementation                                                                                                                                                                                             |
| Malware scanning               | Successful scanning gates document availability                                                        | Select and validate a suitable scanner; define quarantine, failures, retries, and Cloudflare Free compatibility                                                                                                                                                  |
| GitHub repo                    | Public `Cgcnnunes/rent-hub` created; `main` protected; PR validation runs affected Nx quality tasks    | Maintain required checks as projects and deployment workflows evolve                                                                                                                                                                                             |
| Feature branch numbers         | Feature branches use `rent-xxxxx`; commits and PR titles use the matching uppercase `RENT-xxxxx` scope | Decide whether to automate collision-safe feature-branch number allocation                                                                                                                                                                                       |
| Deployment queue               | TEST deployments must queue; GitHub concurrency alone is not FIFO                                      | Implement and test a durable serialization mechanism                                                                                                                                                                                                             |
| Production history             | Successful deployments must be tracked durably                                                         | Select GitHub deployment records or equivalent metadata                                                                                                                                                                                                          |

## Next.js deployment on Cloudflare Workers

Decided on 2026-12-07 by the repository owner after reviewing the options below. A prototype in the web app supports the decision; it is local evidence, not a deployed verification.

### Options considered

Cloudflare's [Next.js guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/) (page dated 2026-11-05) recommends vinext as the default and labels it beta. It names the OpenNext adapter and a static export as other paths.

| Option                                 | Outcome                                                                                                                                                                                                                                                  |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Static export as Workers static assets | Selected. Uses Next.js itself with `output: 'export'`; Cloudflare only serves files.                                                                                                                                                                     |
| OpenNext (`@opennextjs/cloudflare`)    | Not selected and not prototyped. It runs the Next.js server in a Worker and supports Next.js 16, but adds an adapter and Wrangler, marks Node `proxy.ts` support as experimental, and does not guarantee Windows builds, according to its documentation. |
| vinext                                 | Not selected and not prototyped. It is a Vite reimplementation of the Next.js API rather than Next.js, and is beta.                                                                                                                                      |

### Evidence from the prototype

Browser tests run against the built export served by Miniflare's local workerd (compatibility date `2026-07-30`) using the static asset settings in [`apps/web/wrangler.json`](../apps/web/wrangler.json). Built with Next.js 16.4.6 on Windows and in PR validation on Linux. The export of the three current routes is 28 files and about 0.7 MB.

| Behavior                                                            | Result                                                                                        |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Server Components rendered at build time                            | Works; the home page is served as static HTML with `lang="pt-PT"`.                            |
| Extensionless page URLs                                             | Works with `html_handling: auto-trailing-slash`; `/prototype.html` redirects to `/prototype`. |
| Client Component hydration                                          | Works.                                                                                        |
| Record identifier read from the query string with `useSearchParams` | Works inside a `Suspense` boundary.                                                           |
| Client-side navigation with `next/link`                             | Works without a new document request.                                                         |
| Unknown paths                                                       | Return status 404 with the localized `not-found` page through `not_found_handling: 404-page`. |
| Non-GET request to a page path                                      | Rejected with an error status; no server code runs.                                           |
| `next dev`                                                          | Still works for local development.                                                            |

Next.js rejected or disabled these in throwaway experiments that are not part of the repository:

| Feature                                              | Observed with `output: 'export'`                                            |
| ---------------------------------------------------- | --------------------------------------------------------------------------- |
| Dynamic route segment without `generateStaticParams` | Build fails.                                                                |
| `cookies()` in a Server Component                    | Build fails; request-time rendering is unavailable.                         |
| Server Actions                                       | Build fails: not supported with static export.                              |
| `proxy.ts`                                           | Build warns that middleware and API routes are disabled in a static export. |

The installed Next.js static-export guide also lists request-dependent Route Handlers, rewrites, redirects, headers, Incremental Static Regeneration, and default-loader image optimization as unsupported. These were not tested here.

### Consequences

- The browser calls the API itself; there is no web server to hold credentials. The [authentication decision](#authentication-and-session-design) requires the API to be reachable under `/api` on the website's host, which on a Cloudflare-provided address means the website's Worker gains a small forwarding script.
- Page protection in the web app is a client-side redirect for user experience only. The API remains the only place that enforces authorization.
- Record pages cannot use request-time dynamic segments. Pass record identifiers in the query string, as the prototype does, unless a later decision adds a rewrite to a shell page.
- Pages first render a shell and then load data; design loading and error states. A saved theme can only apply before data loads from the allowed browser cache.
- Use `next/image` only with `images.unoptimized` or a custom loader.
- Reconsider OpenNext if a required feature needs request-time server rendering.

### Build and deployment flow

`next build` writes the export to `apps/web/out/`. `npm run preview --workspace @rent-hub/web` serves an existing export in local workerd. A deployment would upload that directory as the static assets of a Worker that has no script. No deployment command, Wrangler dependency, Cloudflare resource, or workflow exists yet, and production deployment stays blocked on the items below.

### Not yet verified

- Behavior in a deployed Worker, and the Free plan's terms for static asset requests, file counts, and file sizes. The [Workers limits page](https://developers.cloudflare.com/workers/platform/limits/) (dated 2026-11-25) lists 20,000 static asset files per version and 100,000 requests per day on Free; confirm how asset requests are counted with the plan verification.
- Cache and security response headers. The local preview serves every file, including content-hashed ones, with `Cache-Control: public, max-age=0, must-revalidate`. Miniflare does not read a `_headers` file by itself, so long-lived caching for `/_next/static/` was not tested.
- The prototype page at `/prototype` exists only as evidence. Remove it when the application shell covers the same behavior with its own tests.

## Authentication and session design

Decided on 2026-12-07 with the repository owner, who asked for the safest credential design, chose one owner per account with transfer and closure, and left the session lifetime to this record. The API side of sign-up, sign-in, and recovery is implemented for the local Node server; see [Security](SECURITY.md#authentication) for what is not. The contract is in the [API specification](API.md#sessions) and the security detail in [Security](SECURITY.md#authentication).

### How a session works

1. The user submits email and password. The API checks the password hash and that the address is verified.
2. The API creates a random 256-bit secret, stores its hash in a session row with the user, issue time, and expiry, and returns the secret in a cookie that scripts cannot read.
3. The browser attaches the cookie to each API request by itself. The API hashes the value, finds the session row, checks it has not ended, and then reads the user's membership and access for the requested account.
4. Logout, a password change, or expiry ends the session row. The next request with that cookie is refused.

### Options considered

| Option                                           | Outcome                                                                                                                                                                                                      |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Server-side session cookie                       | Selected. Ending a session takes effect on the next request, the browser holds nothing readable or forgeable, and there is no signing key to protect or rotate. Costs one indexed database read per request. |
| Short-lived JWT with a rotating refresh cookie   | Not selected. It avoids the database read, but a revoked session keeps working until its JWT expires, permissions inside the token go stale, and refresh rotation with reuse detection adds failure modes.   |
| JWT kept in browser storage and sent in a header | Rejected. Any injected script can copy the token and use it elsewhere.                                                                                                                                       |

The earlier wording "JWT or equivalent signed tokens" is replaced by this decision. The claims that were to be considered, a user identifier, token identifier, issue time, and expiry, are columns of the session row instead.

### One origin for website and API

A strict cookie is only sent when the website and API are the same site, and two Cloudflare-provided `workers.dev` addresses are different sites. The owner will start on the Cloudflare-provided address and move to their own domain later. Both must therefore expose the API under `/api` on the website's host:

- On the Cloudflare-provided address, the website's Worker forwards `/api/*` to the API Worker through a service binding and serves every other path from static assets. This adds a small script to a Worker that so far has none, and each API call counts toward the daily request allowance once.
- On the owner's domain, a route can send `/api/*` straight to the API Worker.

The two apps stay separately deployable. This arrangement is not built or tested; the forwarding script, the service binding, and a matching rule in the environment check belong to the deployment work.

### Consequences

- Every authenticated request reads the session and the membership from D1, which uses the rows-read allowance and the 50-queries-per-request limit.
- The API needs the application's origin as configuration to check the `Origin` header.
- Authentication cannot be released before an email provider is selected and the password hashing cost is measured on a deployed Worker.
- Local development needs the website and API on one origin; this is undecided.

## Cloudflare Free plan verification

Read from Cloudflare's documentation on 2026-12-07. No Cloudflare account, resource, or deployment exists, so nothing here has been observed on a real account. Recheck the linked pages before provisioning; the dates are each page's own modification date.

### Workers Free

Sources: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) (2026-11-25), [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) (2026-12-03), [static assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) (2026-11-12).

| Limit                 | Free plan value                                 | Effect on Rent Hub                                                                                           |
| --------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Worker requests       | 100,000 per day per account, reset at 00:00 UTC | Over the limit Cloudflare returns error 1027 until the reset. The pages describe no charge on the Free plan. |
| Static asset requests | Free and unlimited                              | Web page loads do not use the daily request allowance; only API calls do.                                    |
| Static asset files    | 20,000 files per version, 25 MiB per file       | The current export is 28 files and about 0.7 MB.                                                             |
| CPU time              | 10 ms per request                               | The tightest limit. Password hashing and file validation may not fit; see the pending decisions.             |
| Memory                | 128 MB per isolate                              | A 20 MB file fits even if buffered, but concurrent uploads share the isolate; stream instead.                |
| Request body          | 100 MB on the Free Cloudflare plan              | Above the 20 MB product limit.                                                                               |
| Subrequests           | 50 per request                                  | Each D1 query and R2 operation counts toward a request's work.                                               |
| Variables and secrets | 64 per Worker, 5 KB each                        | Enough for the planned configuration.                                                                        |
| Workers               | 100 per account                                 | Two Workers per environment account are planned.                                                             |

### D1 on the Free plan

Sources: [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) (2026-11-30), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) (2026-10-30), [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) (2026-11-20).

| Limit                     | Free plan value                              |
| ------------------------- | -------------------------------------------- |
| Databases                 | 10 per account                               |
| Database size             | 500 MB per database, 5 GB per account        |
| Rows read                 | 5 million per day                            |
| Rows written              | 100,000 per day                              |
| Queries                   | 50 per Worker request; a batch counts as one |
| Bound parameters          | 100 per query                                |
| Row, string, or BLOB size | 2 MB                                         |
| Query duration            | 30 seconds                                   |
| Point-in-time restore     | Always on; 7 days of history                 |

When a daily limit is reached, D1 refuses queries until 00:00 UTC. When storage is full, inserts fail until data is deleted. The pricing page describes charges only for the paid plan. Exceeding a D1 limit therefore causes an outage, not a bill.

### R2

Sources: [R2 pricing](https://developers.cloudflare.com/r2/pricing/) (2026-10-30), [R2 limits](https://developers.cloudflare.com/r2/platform/limits/) (2026-12-01), [R2 get started](https://developers.cloudflare.com/r2/get-started/) (2026-11-12), [usage-based billing](https://developers.cloudflare.com/billing/understand/usage-based-billing/) (2026-11-13), [spend management](https://developers.cloudflare.com/billing/manage/spend-management/) (2026-11-13), [budget alerts](https://developers.cloudflare.com/billing/manage/budget-alerts/) (2026-11-13), [Workers API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/) (2026-11-30).

| Item                                         | Monthly allowance | Price above the allowance |
| -------------------------------------------- | ----------------- | ------------------------- |
| Standard storage                             | 10 GB-month       | $0.015 per GB-month       |
| Class A operations (upload, list)            | 1 million         | $4.50 per million         |
| Class B operations (download, metadata read) | 10 million        | $0.36 per million         |
| Delete operations and egress                 | Free              | Free                      |

- R2 is not part of a plan with hard limits. Enabling it requires adding an R2 subscription through a checkout, and usage above the allowance is billed automatically. The pages do not say whether a payment method is required at checkout.
- There is no spending cap for R2. Cloudflare's spending limits cover Workers and Durable Objects only. Budget alerts send an email at a chosen account-wide dollar amount and do not stop usage; they are documented for pay-as-you-go accounts.
- Storage is the daily peak averaged over the month and is rounded up to the next whole GB-month. Ten GB holds about 500 files at the 20 MB limit.
- A single upload may be up to 5 GiB. The Worker binding accepts a stream only when its length is known, for example a request body with a `Content-Length` header; a chunked upload without one must be rejected or buffered.

### Data location

Sources: [D1 data location](https://developers.cloudflare.com/d1/configuration/data-location/) (2026-10-02), [R2 data location](https://developers.cloudflare.com/r2/reference/data-location/) (2026-08-19), [Worker placement](https://developers.cloudflare.com/workers/configuration/placement/) (2026-10-12), [Regional Services](https://developers.cloudflare.com/data-localization/regional-services/) (2026-07-23).

| Service       | Control                                 | What it guarantees                                                                       | Available on Free     |
| ------------- | --------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------- |
| D1            | Location hint such as `weur`            | Nothing; best effort                                                                     | Not stated            |
| D1            | Jurisdiction `eu`, set only at creation | The database runs and persists data in the EU. Workers may still query it from anywhere. | Not stated            |
| R2            | Location hint such as `weur`            | Nothing; best effort                                                                     | Not stated            |
| R2            | Jurisdiction `eu`, set only at creation | Objects are stored in the EU.                                                            | Not stated            |
| Workers       | Placement settings                      | A latency optimization, not a restriction                                                | Yes                   |
| Workers       | Regional Services                       | Requests are processed in the selected region                                            | No; Enterprise add-on |
| Static assets | None                                    | Served from the location nearest the visitor                                             | Not applicable        |

The data-location caveat stands: storage can be pinned to the EU where the jurisdiction option is accepted, API code runs wherever Cloudflare routes the request, and none of this is a compliance certification.

### Usage warning thresholds

Each environment has its own account and therefore its own allowances. The proposed thresholds are 70% for a warning and 90% for a critical warning. Only R2 can create a charge; the other limits stop the service instead.

| Measure               | Allowance            | Warning     | Critical    | When exceeded                |
| --------------------- | -------------------- | ----------- | ----------- | ---------------------------- |
| R2 storage            | 10 GB-month          | 7 GB        | 9 GB        | Billed                       |
| R2 Class A operations | 1 million per month  | 700,000     | 900,000     | Billed                       |
| R2 Class B operations | 10 million per month | 7 million   | 9 million   | Billed                       |
| D1 database size      | 500 MB               | 350 MB      | 450 MB      | Writes fail                  |
| D1 rows written       | 100,000 per day      | 70,000      | 90,000      | Queries fail until 00:00 UTC |
| D1 rows read          | 5 million per day    | 3.5 million | 4.5 million | Queries fail until 00:00 UTC |
| Worker requests       | 100,000 per day      | 70,000      | 90,000      | Error 1027 until 00:00 UTC   |

No monitoring exists yet. The 20 MB file limit does not bound storage, because there is no per-account quota. As an independent backstop, set a Cloudflare budget alert at the lowest amount on any account that has an R2 subscription.

### Not verified

- Whether the Free plan accepts the `eu` jurisdiction for D1 and R2.
- Whether enabling R2 requires a payment method, and how budget alerts behave on an account with only the R2 subscription.
- Upload streaming, memory use, and CPU time in a deployed Worker.
- Every figure above against a real account's dashboard and invoice.
