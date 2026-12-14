# Security and Data Handling

## Authentication

Use custom authentication that does not require a hosting provider or external identity provider.
The flow includes self-service registration, email verification before app use, login, password
recovery, secure password hashing, and server-side sessions. Protect authenticated API endpoints and
enforce authorization on the backend.

Registration, email verification, sign-in, sign-out, password change, and password recovery are
implemented in the API and the website, and run on TEST and PROD as well as locally. So do
memberships, invitations, and per-area access. Ownership transfer and account closure are not
implemented. The HTTP details are in the [API specification](API.md#sessions); the reasons and
rejected options are in the [decision record](DECISIONS.md#authentication-and-session-design).

### Sessions

- A session is a row in the database. The browser holds only a random 256-bit secret in a cookie,
  and the database stores a SHA-256 hash of it, so a copy of the database does not contain usable
  sessions.
- The session row holds what a token's claims would: a session identifier, the user identifier, when
  it was issued, when it was last used, and its absolute expiry. Nothing about the user or their
  permissions is stored in the browser.
- The cookie is `__Host-rent_hub_session` with `HttpOnly`, `Secure`, `SameSite=Strict`, and
  `Path=/`. The `__Host-` prefix makes browsers refuse it unless it is secure and bound to exactly
  one host.
- A session ends 24 hours after its last use or 7 days after login. The last-use time is written at
  most once every 5 minutes to limit database writes.
- Login always creates a new session and never reuses an identifier the browser already had. There
  is no refresh token; a session is not extended beyond its 7 days.
- Logout ends the session at once. Changing or resetting a password ends all of the user's sessions.
  Membership and per-area access are read on every request, so removing a member or lowering access
  takes effect immediately.
- Ownership transfer, account closure, and password change ask for the current password again.

### Cross-site request forgery

The website and API share one origin: the API is served under `/api` on the website's host. Three
independent protections apply:

1. `SameSite=Strict` keeps the browser from sending the cookie on any request started by another
   site.
2. The API rejects every request other than `GET` or `HEAD` whose `Origin` header is not the
   application's own origin. `GET` and `HEAD` never change state.
3. The API sends no cross-origin permission headers, so another site's scripts cannot read its
   responses.

No separate anti-forgery token is used. A script-injection flaw in the web app would still let an
attacker act as the user while the page is open, although it could not copy the cookie; preventing
injected scripts remains essential.

### Passwords

- 12 to 128 characters, with no composition rules. The upper bound limits hashing cost.
- Store only a salted hash with its algorithm and parameters, so parameters can be raised and hashes
  upgraded at the next login. Use a 16-byte random salt per password.
- The intended algorithm is PBKDF2-HMAC-SHA-256 through the Web Crypto API, the one password
  function available without a dependency in both Node.js and Workers, at the iteration count OWASP
  currently recommends.
- The local server uses 600,000 iterations. The cost is a setting, and each stored hash records its
  own cost; a password hashed at another cost is re-hashed at the next sign-in.
- Deployed Workers use 100,000 iterations, about six times below the OWASP recommendation, and
  accept no more. The owner accepted this on 2026-12-11 for the Free plan while the users are the
  owner's family; raise it, or move to the paid plan, when that changes. The
  [measurement](DECISIONS.md#password-hashing-on-the-deployed-worker) found that deployed Workers
  refuse more than 100,000 iterations and that a sign-in then uses about 21–24 ms of CPU, above the
  10 ms the Free plan states, which Cloudflare has so far tolerated.
- Checking new passwords against known-breached lists is not in the first release.
- Compare unknown addresses against a dummy hash so that response time does not reveal whether an
  address is registered.

### Challenges

Email verification, password reset, invitations, and ownership transfer use single-use challenges
with the lifetimes in the [API specification](API.md#challenges-and-safe-responses).

- A challenge is a random 256-bit secret; only its SHA-256 hash is stored.
- The email link carries the secret after `#`, which browsers do not send to servers, so it does not
  reach request logs. The page reads it and posts it to the API.
- Using a challenge, replacing it, or passing its expiry makes it permanently invalid. All failures
  give the same response.
- Endpoints that take an email address answer identically whether or not it is registered.
- These emails go through Cloudflare Email Service, from `noreply@cgcn.app` on TEST and PROD; see
  the [runbook](RUNBOOKS.md#switch-on-email-sending). A failed send is logged with Cloudflare's
  error code only, never the address or the text, and fails only the request that sent it. With
  `EMAIL_DELIVERY` `outbox` a TEST Worker records them in its database instead, where the links work
  for anyone who can read it. See the [email outbox](DATABASE.md#implemented-email-outbox).

### Abuse controls

The [rate limits](API.md#rate-limits) slow password guessing and email flooding without locking an
account permanently: a blocked address can sign in again after 15 minutes, and password reset stays
available. On Workers the client address comes from Cloudflare's `CF-Connecting-IP` header. Client
and email addresses used as limit keys are stored only as a keyed hash (HMAC-SHA-256), in
fixed-window counter rows that are deleted after two days. The local Node server takes the client
address from the connection and ignores forwarding headers. The key is a per-environment secret; the
local server uses a fixed development value.

## Account authorization

Implemented for the account access endpoints: membership is read from the database on every request,
a non-member receives `404`, and owner-only operations return `403` to other members. The per-area
rules (Viewer reads, Editor reads and changes, No access neither, and the document rule that also
requires access to the associated record) are tested functions that every business endpoint calls.

- Every business record must be scoped to an account.
- Users can belong to multiple accounts; account context must be explicit for each operation.
- Enforce No access, Viewer, and Editor permissions per application area at the API boundary.
- Only the account owner can invite/remove members or change access.
- Editors may add, change, and delete records only in areas where they have Editor access.
- Keep deletions recoverable for 30 days; permanently remove expired deleted records.
- Log relevant access and mutation activity without putting unnecessary personal or secret data in
  logs.

Implemented for deleted records and activity: the deleted-items list, restore, and the activity list
check membership and the caller's current per-area access on every request. A record the caller may
not view is answered exactly like one that does not exist. Activity entries hold identifiers only,
and account administration entries are shown to the owner alone. The scheduled purge removes expired
records and their private objects, and keeps a record whose cleanup failed so that the next run
retries it. See the [API specification](API.md#implemented-deleted-items-and-activity-endpoints) and
the [database model](DATABASE.md#implemented-data-lifecycle-slice).

The website keeps no credential in script-readable storage: the session lives only in the `HttpOnly`
cookie. It stores the identifier of the selected account and the name of the saved theme in local
storage and removes both at sign-out. The script that applies the cached theme before the page loads
accepts only the five known theme names, so a tampered value cannot inject markup or styles.

The verification and reset pages read the challenge from the part of the link after `#`, keep it
only in memory, and send it only in the body of the one API request that uses it. The registration,
resend, and recovery pages show one fixed result for every address, and the sign-in page offers a
resend only after the API has accepted the password. After a password change the website removes the
selected account and the cached theme and returns to the sign-in page, because the API has ended
every session.

The invitation page handles its challenge the same way. When the person must sign in first, the
challenge is kept in session storage, which lasts only for that browser tab, and is removed as soon
as sign-in returns to the invitation. The page never shows the invited address: a mismatch is
reported only as a different address. The member pages are a convenience for the owner; the API
alone decides who may list, change, or remove members. Hiding a navigation entry or a form in the
website is a convenience; the API enforces membership, ownership, and per-area access on every
request.

## Environment and secret isolation

- Use separate TEST and PROD resources and deployment tokens. Both environments share one Cloudflare
  account, so a deployment token can reach both; see the
  [safeguards](DEPLOYMENT.md#cross-environment-safeguards).
- Keep authentication keys, API keys, email credentials, and configuration isolated per environment.
  Sessions use no signing secret.
- Never commit secrets or expose them in logs.
- Production synthetic users must use the real authentication flow and must not act as an
  authentication bypass.
- Committed Cloudflare configuration is checked before every push and in PR validation so that TEST
  and PROD cannot share a database, bucket, or route; see the
  [safeguards](DEPLOYMENT.md#cross-environment-safeguards) and their limits.
- Do not use real customer data in local development or automated tests. Local data commands use
  fixed paths inside the ignored `apps/api/.local/` directory and stop when `RENT_HUB_ENV` names
  another environment.

## Personal data and files

The application will handle tenant information, contracts, payments, and private documents. Use
private object storage, controlled application-level upload/download/delete operations, and
least-privilege access. Store file metadata and keys in the database, not file bytes.

Implemented for documents: every file is read into memory with a hard 20 MB limit, its type is taken
from its first bytes and must be PDF, JPEG, or PNG, and it is scanned for malware before it is
stored. A deployed environment keeps files in a private R2 bucket that only its API Worker is bound
to. An environment without a scanner refuses all uploads, as PROD does today; local development has
a stand-in that recognises the standard antivirus test file and is not a real scanner. A deployed
API signs in to the scanner service as a Google service account whose key is a Worker secret; the
account may call that service and nothing else, and Google refuses every other caller. The service
runs as an account without permissions. GitHub deploys it without a stored key: Google accepts only
runs from the `main` branch of this repository. The API takes only an explicit verdict as an answer,
follows no redirect with the file, and logs the kind of failure, never anything about the file.
Files are downloaded only through the authenticated API, as attachments that the browser may not run
or embed, and storage keys are never returned. Each read applies the member's current access to
Documents and to the area of the record the document belongs to. The type check looks at the file
signature only: it does not prove that a file is well formed or harmless, which is the scanner's
job.

The current preference is EU data storage where Cloudflare Free supports it. EU-only request
processing is not a launch guarantee. The
[plan verification](DECISIONS.md#cloudflare-free-plan-verification) records each service's location
controls as documented by Cloudflare; the `eu` jurisdiction was accepted for the TEST database on
the Free plan and for both R2 buckets. This document does not certify legal compliance.

## Dependencies

Dependabot alerts and Dependabot security updates are turned on for the repository. GitHub reports a
dependency with a known vulnerability under the repository's Security tab and opens a pull request
when a fixed version exists. [`.github/dependabot.yml`](../.github/dependabot.yml) also proposes
version updates on a schedule and waits seven days before proposing a newly published version, which
limits exposure to a compromised release. See
[Dependency updates](DEVELOPMENT.md#dependency-updates) for the schedule and review steps.

Both settings live in the repository settings, not in a file: after recreating the repository, turn
them on again under Settings → Advanced Security. Dependabot pull requests run PR validation with a
read-only token and no secrets.

## Public repository

The source repository is intended to be public without an open-source license. Do not add a license
without authorization. Never commit secrets, private customer data, or production credentials.
