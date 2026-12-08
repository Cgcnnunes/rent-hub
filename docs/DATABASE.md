# Database Model

## Status

Five migrations implement users, accounts, memberships, per-area access, the authentication records, invitations, the deleted-items registry, the activity log, account names, and user preferences. The remaining entities and their fields, lifecycle rules, and migrations are conceptual and must be designed in reviewed feature slices. The authentication, account access, deleted-items, activity, preferences, and account settings endpoints are the only API routes that read or write the database.

## Implemented account slice

[`0001_accounts.sql`](../apps/api/migrations/0001_accounts.sql) uses opaque text identifiers and UTC creation timestamps:

- `users`: identifier and creation timestamp only. Credentials and profile fields await authentication design.
- `accounts`: identifier and required owner user. A deferred foreign key requires that owner to have a membership in the same account.
- `account_memberships`: composite account/user key, foreign keys to both records, and a user lookup index. A user can join multiple accounts.
- `membership_area_access`: one access level per account, member, and nonempty area, constrained to `no_access`, `viewer`, or `editor`. The composite foreign key prevents granting access to a user who is not a member of that account.

## Implemented authentication slice

[`0002_authentication.sql`](../apps/api/migrations/0002_authentication.sql) adds:

- `user_credentials`: one row per user who can sign in, with a unique trimmed lower-case email address, the password hash with its parameters, and the time the address was verified. Seeded synthetic users have no row and cannot sign in.
- `sessions`: the hash of the session secret, the user, and the creation, last-use, and absolute-expiry times. Ending a session deletes its row.
- `auth_challenges`: the hash of a single-use secret for `email_verification` or `password_reset`, with its user and expiry. A user has at most one per purpose; using or replacing one deletes it.
- `rate_limits`: a counter per hashed key and window start. Rows older than two days are deleted when a counter is written.

Registration inserts the user, the account, the owner's membership, and the credentials in one atomic batch. The repository uses only single statements and atomic batches, because D1 has no interactive transactions; the same SQL runs on local SQLite and D1.

## Implemented invitation slice

[`0003_invitations.sql`](../apps/api/migrations/0003_invitations.sql) adds:

- `invitations`: the account, the invited trimmed lower-case address, the hash of the single-use secret, who invited, and the creation and expiry times. An account has at most one row per address.
- `invitation_area_access`: the level the invited person receives in each area.

Accepting copies those levels to `membership_area_access`, creates the membership, and deletes the invitation in one atomic batch that only takes effect while the secret is valid and the address matches. Revoking deletes the invitation. A member with no row for an area has No access to it; the owner's access is not stored.

Create an account and its owner's membership in the same transaction. Foreign keys must be enabled for every SQLite connection. Deletions are restricted rather than cascaded; the unresolved retention and erasure rules must be decided before implementing removal. The schema alone does not enforce owner-only administration, interpret missing area entries, or create invitation defaults: authorization and invitation behavior remain future application work.

Local migrations are applied by the Node SQLite adapter in a transaction, with a SHA-256 checksum ledger. Line endings are normalized before checksumming. Applied migrations must not be changed, removed, or reordered; add a new migration instead. Local SQLite and the first schema's constraints are tested, including in an isolated Miniflare D1 database. There is no remote D1 migration or deployment command yet. See [Development](DEVELOPMENT.md#local-environment) for the local commands.

A deterministic, fictional seed for these tables is applied to the local database only. It adds missing records in one transaction without changing existing rows, and is tested in SQLite and an isolated Miniflare D1 database. Extend it with each new feature migration.

## Implemented data lifecycle slice

[`0004_data_lifecycle.sql`](../apps/api/migrations/0004_data_lifecycle.sql) adds:

- `deleted_items`: one row for each soft-deleted record, keyed by account, resource type, and resource identifier. It stores the application area, the associated area for a document, a display label of at most 200 characters, an optional parent record, who deleted it, when, and the time after which it is purged.
- `activity_logs`: one row per recorded action, with the account, the acting user (empty for the scheduled purge), the action, the area, the resource type and identifier, and the time. It stores identifiers only.

No business table exists yet, so nothing writes `deleted_items` outside the tests. The rules below are the contract for the features that will:

- **Delete.** In one atomic batch, the feature marks its own row as deleted, inserts the `deleted_items` row, and inserts the `deleted` activity entry. Ordinary reads exclude rows marked as deleted. The feature decides what blocks a deletion, such as allocations, attached documents, or retained contract history.
- **Restore.** One atomic batch clears the feature's deletion mark, removes the `deleted_items` row, and records `restored`. Every statement only takes effect while the item exists, its deadline has not passed, and its parent is not deleted, so a restore that races with the purge changes nothing.
- **Parent and child.** A deleted child, such as a document, names its parent record. It cannot be restored while the parent is deleted, and restoring the parent does not restore it. Each item keeps its own 30-day deadline.
- **Purge.** A scheduled run takes expired items, children first and oldest first, at most 25 per run. For each it removes the private objects from file storage, then in one atomic batch removes the feature's rows and the `deleted_items` row and records `purged`. A parent is not purged while a deleted child remains.
- **Failures.** If removing an object or a row fails, that item is kept, an error is logged, the run continues with the others, and the next run retries it. Removing an object that is already gone succeeds, so a retry is safe. Running the purge twice purges nothing twice.
- **Activity history.** Entries for a purged record are kept, since they hold only identifiers, and are removed 365 days after they occur by the same scheduled run.
- **Label.** The label is personal data when it names a person. It is removed with the item on restore and on purge and is never copied into the activity log.

Not implemented, because the records do not exist yet: the suppression marker for purged expected-rent periods, the deletion blocks for receipts, expected rent, and records with attached documents, and the archive rules for properties, rooms, and signers. Personal-data erasure on request remains a separately reviewed process.

The local Node server runs the purge when it starts and then every hour. The Worker entry point has no scheduled handler yet; see [Deployment](DEPLOYMENT.md#provisioning-checklist).

## Implemented preferences slice

[`0005_preferences.sql`](../apps/api/migrations/0005_preferences.sql) adds:

- `accounts.name`: an optional trimmed name of 1 to 100 characters, set by the owner. Registration creates the account without a name.
- `user_preferences`: one row per user with the theme, locale, date format, time zone, and the time of the last change. A user with no row has the defaults, so nothing is written at registration. Saving replaces the row in a single statement.

## Initial entities

The initial business model includes:

- `users`
- `accounts`
- `account_memberships`
- `invitations`
- Per-membership, per-area access settings
- `properties`
- `tenants`
- `contracts`
- `contract_tenants`
- `payments`
- `expenses`
- `documents`
- `maintenance`
- `notifications`
- `user_preferences`
- `activity_logs`

Authentication uses technical records for sessions, single-use challenges, and rate-limit counters, described in the [implemented authentication slice](#implemented-authentication-slice). They store hashes of secrets, never the secrets; see [Security](SECURITY.md#sessions). There are no refresh tokens. Ownership-transfer challenges are not implemented.

## Relationships and ownership

```mermaid
erDiagram
    USERS ||--o{ ACCOUNT_MEMBERSHIPS : joins
    ACCOUNTS ||--o{ ACCOUNT_MEMBERSHIPS : contains
    ACCOUNTS ||--o{ INVITATIONS : issues
    ACCOUNTS ||--o{ PROPERTIES : owns
    PROPERTIES ||--o{ RENTABLE_ROOMS : contains
    PROPERTIES ||--o{ CONTRACTS : has
    CONTRACTS ||--o{ CONTRACT_TENANTS : includes
    TENANTS ||--o{ CONTRACT_TENANTS : participates
    CONTRACTS ||--o{ PAYMENTS : schedules
    PROPERTIES ||--o{ EXPENSES : incurs
    PROPERTIES ||--o{ MAINTENANCE : needs
    ACCOUNTS ||--o{ DOCUMENTS : controls
    ACCOUNTS ||--o{ ACTIVITY_LOGS : records
```

Every business record must be scoped to an account, directly or through a parent relationship. A user can belong to multiple accounts. Each membership has its own access level for each application area.

User preferences include the user's selected visual theme; the database is the authoritative source across sessions, devices, and account switches. Ledger is the default when an account is first created.

## Integrity requirements

- Use relational relationships, foreign keys, indexes, and constraints.
- A property may retain multiple historical contracts.
- A rentable room belongs to one property and has a user-defined name. A contract covers either a whole property or one of its rooms.
- A contract may have multiple signers through `contract_tenants`; optional household counts and pet presence do not create signer records.
- Tenant records belong to an account and may be reused across that account's properties and contracts; they must not be shared across unrelated accounts. User theme preferences remain per-user across accounts.
- Enforce inclusive effective-date overlap rules for signed contracts, including whole-property versus room conflicts, while allowing different rooms to be rented simultaneously. Preserve original signed dates and a separately recorded actual early-end date.
- Track potential renewals pending landlord confirmation so conflicting new signatures are blocked until resolved; design the required persistence and concurrency safeguards before implementation.
- Model expected rent, receipts, allocations, contract-scoped unallocated credit, and non-cash reductions distinctly. Preserve original amounts and correction history. Receipt corrections and reviewed allocation changes must be consistent and must not leave allocations exceeding the corrected receipt. Block deleting a receipt with remaining allocations; restore eligible receipts as unallocated credit without reinstating allocations, while preserving allocation history.
- Block deleting an expected-rent entry with remaining allocations or reductions; preserve the history of their removal and restore eligible entries without automatically reinstating either. Generation skips a period with a recoverable deleted entry and, after purge, uses a separate minimal suppression marker to avoid recreation. Block manual creation until the recoverable entry is restored or the suppressed period is explicitly re-enabled. Do not retain the deleted entry's amount or unnecessary personal data in the marker. Retain the marker until an authorized editor confirms re-enabling the period or the associated data is permanently erased; define privacy/erasure handling and recovery conflicts with replacement entries before implementation.
- Preserve renewal state and confirmed periods, rent schedule and change history, and separate deposit receipts, returns, and deductions. Design schedule-generation and correction schemas with the feature rather than assuming exact table names.
- Allow a tracked deposit balance below zero only after an explicit warning and landlord confirmation. Design confirmation, concurrent changes, and correction history so the warning reflects the current balance.
- Model estimated maintenance costs separately from linked actual expenses so reports do not count the same expense twice.
- Associate payments with contracts and expenses/maintenance with properties.
- Keep database entities separate from API contracts.
- Avoid large JSON columns for relational data.
- Store timestamps consistently; format them for locale at the presentation boundary.
- Use migrations for schema changes and isolate D1-specific behavior in persistence adapters.
- Keep TEST and PROD databases separate.

## Access and deletion data

Membership access must represent the built-in No access, Viewer, and Editor levels independently for each application area. The account owner alone can manage memberships and permissions.

Deletion must support a 30-day recovery period, followed by permanent deletion. The [implemented data lifecycle slice](#implemented-data-lifecycle-slice) defines how parent and child records, file objects, and activity history behave during deletion, restoration, and purge; each feature adds its own blocking rules.

An otherwise deletable record cannot be deleted while active documents remain attached. A deleted document can only be restored after its deleted associated record is restored; neither restoration automatically restores the other. The record and each document have independent 30-day recovery deadlines. Design purge ordering, concurrency safeguards, and failure handling to honor those deadlines and preserve association integrity.

Property, room, and signer archiving must preserve retained history and follow the restrictions in [Product Requirements](PRODUCT.md#archiving-and-retained-history). Archive state is distinct from soft deletion and its 30-day recovery period. Define remaining document, activity and dependent-record lifecycle behavior before implementation.

## Persistence

Cloudflare D1 is the initial relational database. Local development and tests must use a SQLite-compatible environment without accessing PROD. Keep the persistence implementation modular so a future PostgreSQL migration does not require business-rule rewrites.

File contents are stored in private object storage. The database stores document metadata and storage keys only.
