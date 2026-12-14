# Database Model

## Status

Six migrations implement users, accounts, memberships, per-area access, the authentication records,
invitations, the deleted-items registry, the activity log, account names, user preferences,
properties, rentable rooms, tenants, and the links between properties and tenants. The remaining
entities and their fields, lifecycle rules, and migrations are conceptual and must be designed in
reviewed feature slices. The authentication, account access, deleted-items, activity, preferences,
account settings, property, room, and tenant endpoints are the only API routes that read or write
the database.

## Implemented account slice

[`0001_accounts.sql`](../apps/api/migrations/0001_accounts.sql) uses opaque text identifiers and UTC
creation timestamps:

- `users`: identifier and creation timestamp only. Credentials and profile fields await
  authentication design.
- `accounts`: identifier and required owner user. A deferred foreign key requires that owner to have
  a membership in the same account.
- `account_memberships`: composite account/user key, foreign keys to both records, and a user lookup
  index. A user can join multiple accounts.
- `membership_area_access`: one access level per account, member, and nonempty area, constrained to
  `no_access`, `viewer`, or `editor`. The composite foreign key prevents granting access to a user
  who is not a member of that account.

## Implemented authentication slice

[`0002_authentication.sql`](../apps/api/migrations/0002_authentication.sql) adds:

- `user_credentials`: one row per user who can sign in, with a unique trimmed lower-case email
  address, the password hash with its parameters, and the time the address was verified. Seeded
  synthetic users have no row and cannot sign in.
- `sessions`: the hash of the session secret, the user, and the creation, last-use, and
  absolute-expiry times. Ending a session deletes its row.
- `auth_challenges`: the hash of a single-use secret for `email_verification` or `password_reset`,
  with its user and expiry. A user has at most one per purpose; using or replacing one deletes it.
- `rate_limits`: a counter per hashed key and window start. Rows older than two days are deleted
  when a counter is written.

Registration inserts the user, the account, the owner's membership, and the credentials in one
atomic batch. The repository uses only single statements and atomic batches, because D1 has no
interactive transactions; the same SQL runs on local SQLite and D1.

## Implemented invitation slice

[`0003_invitations.sql`](../apps/api/migrations/0003_invitations.sql) adds:

- `invitations`: the account, the invited trimmed lower-case address, the hash of the single-use
  secret, who invited, and the creation and expiry times. An account has at most one row per
  address.
- `invitation_area_access`: the level the invited person receives in each area.

Accepting copies those levels to `membership_area_access`, creates the membership, and deletes the
invitation in one atomic batch that only takes effect while the secret is valid and the address
matches. Revoking deletes the invitation. A member with no row for an area has No access to it; the
owner's access is not stored.

Create an account and its owner's membership in the same transaction. Foreign keys must be enabled
for every SQLite connection. Deletions are restricted rather than cascaded; the unresolved retention
and erasure rules must be decided before implementing removal. The schema alone does not enforce
owner-only administration, interpret missing area entries, or create invitation defaults:
authorization and invitation behavior remain future application work.

Local migrations are applied by the Node SQLite adapter in a transaction, with a SHA-256 checksum
ledger. Line endings are normalized before checksumming. Applied migrations must not be changed,
removed, or reordered; add a new migration instead. Local SQLite and the first schema's constraints
are tested, including in an isolated Miniflare D1 database. There is no remote D1 migration or
deployment command yet. See [Development](DEVELOPMENT.md#local-environment) for the local commands.

A deterministic, fictional seed for these tables is applied to the local database only. It adds
missing records in one transaction without changing existing rows, and is tested in SQLite and an
isolated Miniflare D1 database. Extend it with each new feature migration.

## Implemented data lifecycle slice

[`0004_data_lifecycle.sql`](../apps/api/migrations/0004_data_lifecycle.sql) adds:

- `deleted_items`: one row for each soft-deleted record, keyed by account, resource type, and
  resource identifier. It stores the application area, the associated area for a document, a display
  label of at most 200 characters, an optional parent record, who deleted it, when, and the time
  after which it is purged.
- `activity_logs`: one row per recorded action, with the account, the acting user (empty for the
  scheduled purge), the action, the area, the resource type and identifier, and the time. It stores
  identifiers only.

Properties, rooms, and tenants are the first records that use it. The rules below are the contract
for every feature:

- **Delete.** In one atomic batch, the feature marks its own row as deleted, inserts the
  `deleted_items` row, and inserts the `deleted` activity entry. Ordinary reads exclude rows marked
  as deleted. The feature decides what blocks a deletion, such as allocations, attached documents,
  or retained contract history.
- **Restore.** One atomic batch clears the feature's deletion mark, removes the `deleted_items` row,
  and records `restored`. Every statement only takes effect while the item exists, its deadline has
  not passed, and its parent is not deleted, so a restore that races with the purge changes nothing.
- **Parent and child.** A deleted child, such as a document, names its parent record. It cannot be
  restored while the parent is deleted, and restoring the parent does not restore it. Each item
  keeps its own 30-day deadline.
- **Purge.** A scheduled run takes expired items, children first and oldest first, at most 25 per
  run. For each it removes the private objects from file storage, then in one atomic batch removes
  the feature's rows and the `deleted_items` row and records `purged`. A parent is not purged while
  a deleted child remains.
- **Failures.** If removing an object or a row fails, that item is kept, an error is logged, the run
  continues with the others, and the next run retries it. Removing an object that is already gone
  succeeds, so a retry is safe. Running the purge twice purges nothing twice.
- **Activity history.** Entries for a purged record are kept, since they hold only identifiers, and
  are removed 365 days after they occur by the same scheduled run.
- **Label.** The label is personal data when it names a person. It is removed with the item on
  restore and on purge and is never copied into the activity log.

The suppression marker for purged expected-rent periods and the deletion blocks for receipts and
expected rent are part of the [rent slice](#implemented-rent-slice). The archive and deletion blocks
for properties, rooms, and tenants are implemented as rules, but the documents they depend on do not
exist yet; see the [portfolio slice](#implemented-portfolio-slice). Personal-data erasure on request
remains a separately reviewed process.

The local Node server runs the purge when it starts and then every hour. The Worker entry point has
no scheduled handler yet; see [Deployment](DEPLOYMENT.md#provisioning-checklist).

## Implemented preferences slice

[`0005_preferences.sql`](../apps/api/migrations/0005_preferences.sql) adds:

- `accounts.name`: an optional trimmed name of 1 to 100 characters, set by the owner. Registration
  creates the account without a name.
- `user_preferences`: one row per user with the theme, locale, date format, time zone, and the time
  of the last change. A user with no row has the defaults, so nothing is written at registration.
  Saving replaces the row in a single statement.

## Implemented portfolio slice

[`0006_portfolio.sql`](../apps/api/migrations/0006_portfolio.sql) adds:

- `properties`: name, address, optional building number and floor/door, postal code in the
  `1234-567` format, locality, and the optional type, number of bedrooms, area in square metres, and
  notes. The type is one of `apartment`, `house`, `commercial`, `garage`, `land`, or `other`.
- `rentable_rooms`: a named room of one property. It has no address of its own.
- `tenants`: name and the optional email address, telephone number, and tax number (NIF). No
  identity-document number or date of birth is stored.
- `property_tenants`: one row for each tenant linked to a property. Contracts do not exist yet, so
  this link is what the "Add Tenant" action records; contracts will choose their signers from the
  account's tenants.

Rules the schema and the API enforce together:

- **Account ownership.** Every row carries its account. A room and a tenant link reference their
  property and tenant together with the account, so a row can never point at a record of another
  account.
- **Text.** Stored text is trimmed and has a maximum length; an optional field that is left empty is
  stored as `NULL`.
- **Tax number.** The database checks for nine digits; the API also checks the control digit.
- **Room names.** The API rejects a second room with the same name in a property, ignoring letter
  case. The database has no unique constraint, because a deleted room keeps its name and may be
  restored next to a newer room of the same name; two simultaneous requests can also create a
  duplicate.
- **Archive.** `archived_at` marks an archived property, room, or tenant. It is separate from
  `deleted_at`: an archived record stays readable, leaves the active lists, and rejects every change
  until it is restored from the archive.
- **Deletion.** Deleting follows the [data lifecycle slice](#implemented-data-lifecycle-slice). A
  deleted room names its property as parent. Deleting a property hides its rooms and tenant links
  without deleting them one by one; restoring it brings them back, and purging it removes them.
  Deleting a tenant hides it from its properties; purging it removes its links.
- **Blocks.** Before archiving or deleting, the API asks what stops it: an active or future contract
  or unresolved renewal stops both; retained contract or financial history stops deletion; attached
  documents stop deletion. Contracts answer the first two; see the
  [contracts slice](#implemented-contracts-slice). Rent records exist only on signed contracts,
  which already stop the deletion of their property. Documents do not exist yet, so they never
  block. The rules and their order are also tested with substitute answers, and the document feature
  must supply the real one.
- **Activity.** Creating, changing, archiving, restoring from the archive, deleting, and linking or
  unlinking a tenant each record an activity entry in the same atomic batch as the change.

## Implemented contracts slice

[`0007_contracts.sql`](../apps/api/migrations/0007_contracts.sql) adds:

- `contracts`: the property, the optional room, the stored status (`draft`, `signed`, or
  `cancelled`), the signed start and end dates, the household counts and pets answer, the agreed
  rent, rent frequency, and deposit in euro cents, the renewal length in months, the notice
  deadline, the recorded non-renewal, and a version number.
- `contract_tenants`: one row for each signer of a contract.
- `contract_periods`: one row for each confirmed renewal, numbered in order.
- A unique index on `rentable_rooms(account_id, property_id, id)`, so the contract's foreign key
  proves that its room belongs to its property.

Rules the schema and the API enforce together:

- **Dates.** A date is a calendar day stored as `YYYY-MM-DD` text, which compares correctly as text.
  Both ends of a period are inclusive.
- **Three end dates.** `end_date` is the originally signed end and never changes while signed.
  `current_end_date` is the scheduled end: the signed end, or the end of the last confirmed renewal.
  `early_end_date` is the actual last day when the contract ended early.
- **Reserved days.** `reserved_end_date` is the last day the contract keeps other contracts away
  from its space: the early end if there is one, otherwise the scheduled end, extended over the
  proposed period while a renewal is unresolved. The API recomputes it on every change. A draft
  stores what it would reserve once signed; only signed contracts are compared.
- **Conflict check.** Two contracts of one property conflict when either covers the whole property
  or both name the same room, and their days from `start_date` to `reserved_end_date` overlap. The
  check is part of the statement that saves the change, so it sees the database as it is at that
  moment.
- **Simultaneous changes.** Every change is one atomic batch that applies only while the contract
  has the expected `version`; the last statement of the batch raises it. A change that no longer
  applies writes nothing, including no activity entry.
- **Status that is not stored.** Ended and ended early follow from the dates and the current day in
  `Europe/Lisbon`, so no job has to run when a contract ends.
- **Signers and the property.** Adding a signer to a contract also links the tenant to the property
  in `property_tenants`.
- **Deletion.** Only drafts and cancelled contracts can be deleted. A deleted contract names its
  property as parent in `deleted_items`; purging removes its signers and periods with it. A room or
  a tenant cannot be deleted while a contract row names it, even a deleted one, so restoring a
  contract always finds its room and signers.
- **Activity.** Creating, changing, signing, returning to draft, cancelling, each early-end,
  renewal, and non-renewal step, and deleting record an activity entry in the area `contracts`, in
  the same batch as the change.

Not implemented: the supporting document of a non-renewal as its own link (a document can be
attached to the contract; see the [documents slice](#implemented-documents-slice)) and reminders for
the notice deadline. Rent records block a return to draft and a cancellation; see the
[rent slice](#implemented-rent-slice).

## Implemented rent slice

[`0008_rent_payments.sql`](../apps/api/migrations/0008_rent_payments.sql) adds:

- `expected_rents`: one amount the tenant owes for a coverage period of a contract, with its due
  date, an optional note, and a deletion time.
- `rent_receipts`: money received for a contract, with the day it was received, an optional payment
  method and note, and a deletion time.
- `rent_allocations`: the part of one receipt that settles one expected rent; at most one row per
  pair.
- `rent_reductions`: an agreed non-cash reduction of one expected rent, with its explanation.
- `rent_period_suppressions`: the contract and period of an expected rent that was purged. It holds
  no amount, date, or note.
- `rent_history`: each correction of an amount or date, and each allocation or reduction added,
  changed, or removed, with the values before and after and the member who did it.
- `rent_ledgers`: one version number per contract, raised by every change to that contract's rent
  records.

Rules the schema and the API enforce together:

- **Money.** Amounts are whole euro cents. Nothing derived is stored: what remains of an expected
  rent, its status, the unallocated part of a receipt, and the totals are computed when read, so
  they cannot disagree with the records.
- **Remaining balance and status.** Remaining is the expected amount less its allocations and
  reductions. An entry is `settled` at zero, `overdue` when something remains after its due date
  (the calendar day in `Europe/Lisbon`), `partial` when part is covered and it is not overdue, and
  otherwise `open`. Unallocated receipt money is the contract's credit and lowers no balance until
  it is allocated.
- **One entry per period.** A unique index on the contract and the period includes deleted rows, so
  a deleted entry keeps its period until it is restored or purged.
- **Signed contracts only.** Rent is recorded on a contract whose stored status is `signed`,
  including one that has ended. While a contract has any rent row, even a deleted one that can still
  be restored, it cannot return to draft or be cancelled; both conditions are part of the statements
  that save the change.
- **Simultaneous changes.** Every change is one atomic batch that applies only while the contract's
  ledger has the version the change was computed from and the contract is still signed. A change
  that no longer applies writes nothing, including no activity or history entry.
- **Deletion.** An expected rent can be deleted only without allocations and reductions; a receipt
  only without allocations. Both follow the
  [data lifecycle slice](#implemented-data-lifecycle-slice), name their contract as parent, and
  belong to the area `payments`. Restoring brings back the record as it was deleted: an expected
  rent without allocations or reductions, a receipt as credit.
- **Purge and suppression.** Purging an expected rent removes the row and its history and leaves a
  row in `rent_period_suppressions`, so the period is not filled again by accident. Re-enabling the
  period deletes that row. Purging a receipt removes the row and its history. Purging a contract
  removes its suppression rows, history, and ledger.
- **Activity.** Every change records an activity entry in the area `payments`, in the same batch.

[`0009_rent_schedules.sql`](../apps/api/migrations/0009_rent_schedules.sql) adds:

- `rent_schedules`: the schedule last used to generate expected rent for a contract (frequency,
  amount, due day or weekday, due month) and whether renewals are generated automatically. One row
  per contract.
- `rent_request_keys`: the `Idempotency-Key` of a request that recorded a receipt or a reduction,
  with its contract and a hash of the request. It holds no amount, date, or note.

- **Generation.** The periods are computed from the calendar and the contract's days, never stored
  as a plan. All generated entries are inserted by one statement that reads them from a JSON
  parameter, and their history by another, so a schedule of any allowed length is one small batch
  under the same version check as every other rent change. Because the check and the unique period
  index hold, sending a generation twice creates nothing twice.
- **Request keys.** The key is inserted in the same batch as the record it protects. A key is
  forgotten 24 hours after it was stored: each keyed request first deletes the account's older keys.
  Returning a contract to draft, cancelling it, or purging it deletes its keys and its schedule.

[`0010_deposits_and_rent_changes.sql`](../apps/api/migrations/0010_deposits_and_rent_changes.sql)
adds:

- `deposit_movements`: deposit money received, returned, or deducted for a contract, with its day,
  an explanation (required for a deduction), and a deletion time.
- `rent_changes`: a later rent amount with its effective date, the notice date the landlord typed, a
  note, the status (`proposed`, `applied`, or `cancelled`), and, once applied, the ongoing rent it
  replaced.
- A rebuilt `rent_history` with the same rows, whose subject types now include `deposit_movement`.
  SQLite cannot change a `CHECK` in place.

- **Deposit balance.** The balance is computed when read: received less returned and deducted. It
  may be negative. A change that would leave it below zero and lower than it is must name the
  resulting balance; the API compares that number with the balance it computes from the version it
  read, inside the same version check as every other rent change, so a confirmation given for an
  older balance is refused.
- **Deposits and the contract.** Deposit movements share the contract's ledger version with its rent
  records, follow the same deletion, restore, and purge rules, and stop the contract from returning
  to draft or being cancelled.
- **Rent changes.** Applying a change rewrites the chosen expected rent in one statement, adds one
  history row per entry, and marks the change applied, in one batch. The amounts of applied changes
  are read when expected rent is generated; the schedule's own amount and the contract's agreed rent
  are not rewritten. Rent changes are never deleted one by one: they go when the contract returns to
  draft, is cancelled, or is purged.

## Implemented documents slice

Migration `0011_documents.sql` adds one table:

- `documents`: the account, the record it belongs to (`record_type` of `contract`, `property`, or
  `tenant` at first, with `expense` and `maintenance` added by later migrations, and `record_id`),
  the name, the verified media type, the size in bytes (1 to 20,971,520), the unique storage key,
  the time of the clean scan, who uploaded it, and the creation, change, and deletion times. The
  file bytes are not in the database.

Rules that the schema or the adapter enforces:

- **Link to the record.** `record_id` has no foreign key, because it points into one of several
  tables. A document is inserted, and moved, by a statement that succeeds only while the target
  record exists in the same account and is not deleted.
- **Deleting the record.** The statements that delete a property, a tenant, a contract, an expense,
  or a maintenance record succeed only while no document that is not deleted is attached, so a
  document uploaded at the same moment still stops the deletion. A deleted document names its record
  as its parent in `deleted_items`; the [lifecycle](#implemented-data-lifecycle-slice) therefore
  purges the document before its record and refuses to restore it while the record is deleted.
- **Storage key.** `accounts/{accountId}/documents/{documentId}`. It never leaves the API. The purge
  reads it to remove the file before the row.
- **Order of an upload.** The file is written to storage after the clean scan and before the row. If
  the row cannot be written the file is removed again. A crash between the two steps can leave a
  file that no row names; it is unreachable through the API, and nothing removes it yet.
- **Usage.** An account's stored bytes are the sum of `size_bytes` over all its rows, including
  deleted documents until they are purged.

Migration `0016_document_letters.sql` adds two columns to `documents`: `letter_type` (`non_renewal`,
`rent_change`, or empty) and `rent_change_id`, which is filled exactly when the letter is of a rent
change. It has no foreign key, like `record_id`: a letter is inserted by a statement that succeeds
only while its contract has that non-renewal or rent change. The statements that withdraw a
non-renewal, or take a contract out of the signed state, empty the columns. The migration is marked
as [safe for earlier versions](DEPLOYMENT.md#production-history-and-rollback): on 2026-12-14 the API
tests of the version before it passed on a database that had it.

Not implemented: account-level erasure of documents and cleanup of files that no row names. Expenses
and maintenance added their document types; see the [expenses slice](#implemented-expenses-slice)
and the [maintenance slice](#implemented-maintenance-slice).

## Implemented expenses slice

Migration `0012_expenses.sql` adds one table and rebuilds `documents`:

- `expenses`: the account, the property, the category (`maintenance`, `utilities`, `insurance`,
  `condominium`, `taxes`, or `other`), the expense date, the amount in whole cents (1 to
  100,000,000), an optional description of at most 500 characters, an optional request key with the
  fingerprint of its request, and the creation, change, and deletion times. The currency is not
  stored: every amount is in EUR.
- `documents` is created again with `expense` added to the allowed values of `record_type`, because
  SQLite cannot change a `CHECK`. Its rows are copied unchanged and its index is created again.

Rules that the schema or the adapter enforces:

- **Expense date.** `expense_date` is the date the landlord gives. It is separate from `created_at`,
  and nothing derives one from the other. The list is filtered and ordered by it.
- **Property.** An expense is inserted by a statement that succeeds only while its property exists
  in the same account, is not deleted, and is not archived. The foreign key to `properties` keeps
  the row from outliving its property.
- **Deleting the property.** The statement that deletes a property succeeds only while it has no
  expense that is not deleted, so an expense recorded at the same moment still stops the deletion. A
  deleted expense names its property as its parent in `deleted_items`; the
  [lifecycle](#implemented-data-lifecycle-slice) therefore purges the expense before its property
  and refuses to restore it while the property is deleted.
- **Request key.** At most one expense of an account carries a given key (a unique index over the
  rows that have one). An expense is inserted only while no row has its key. A key older than 24
  hours is taken off its expense by the same batch, so it can be used again. The fingerprint is a
  hash of the request, never its content.
- **Documents.** The statement that deletes an expense succeeds only while no document that is not
  deleted is attached to it.
- **Totals.** Totals are added up from the listed rows when read and are never stored.

Not implemented: custom categories. The link to maintenance records is in the
[maintenance slice](#implemented-maintenance-slice).

## Implemented maintenance slice

Migration `0013_maintenance.sql` adds two tables and rebuilds `documents`:

- `maintenance`: the account, the property, the title (1 to 120 characters), an optional description
  of at most 2,000 characters, the status (`open`, `in_progress`, `completed`, or `cancelled`), the
  reported date, the optional planned and completion dates, an optional estimate in whole cents (1
  to 100,000,000), and the creation, change, and deletion times.
- `maintenance_expenses`: one row for each expense that is an actual cost of a maintenance record,
  with the account, the record, the expense, and the time of the link.
- `documents` is created again with `maintenance` added to the allowed values of `record_type`. Its
  rows are copied unchanged and its index is created again.

Rules that the schema or the adapter enforces:

- **Dates.** The planned and the completion date are never before the reported date, and the
  completion date is set exactly while the status is `completed`. Both are `CHECK` constraints, so
  no row can break them.
- **Status changes.** Which change is allowed is decided in the application. The update succeeds
  only while the row still has the status the request read, so two simultaneous changes cannot both
  apply.
- **Property.** A record is inserted by a statement that succeeds only while its property exists in
  the same account, is not deleted, and is not archived. The foreign key to `properties` keeps the
  row from outliving its property.
- **Deleting the property.** The statement that deletes a property succeeds only while it has no
  maintenance record that is not deleted. A deleted record names its property as its parent in
  `deleted_items`; the [lifecycle](#implemented-data-lifecycle-slice) therefore purges the record
  before its property and refuses to restore it while the property is deleted.
- **One record per expense.** The primary key of `maintenance_expenses` is the account and the
  expense, so an expense has at most one link. A link is inserted by a statement that succeeds only
  while the record and the expense both exist, are not deleted, and belong to the same property.
- **Estimate and actual cost.** The estimate is a column of the record. The actual cost is never
  stored: it is added up from the linked expenses that are not deleted when the record is read, so
  an expense exists once and its amount cannot drift.
- **Deleted and purged sides.** A soft-deleted record or expense keeps its link, which comes back
  with a restore. Both foreign keys cascade, so purging either side removes the link with it.
- **Documents.** The statement that deletes a record succeeds only while no document that is not
  deleted is attached to it.

Not implemented: a history table of status changes; the activity log records each change.

## Implemented notifications slice

Migration `0014_notifications.sql` adds two columns, one more column to preferences, and one table:

- `contracts.notice_reminder_days`: the days before the notice deadline on which members are
  reminded, as whole numbers separated by commas, largest first, such as `60,30,7`, which is the
  default for existing and new contracts. An empty text turns the reminders off. A `CHECK` allows
  only digits and commas; the application checks the numbers (one to five different days from 1
  to 365) and reads anything else as no reminders.
- `user_preferences.notify_overdue_rent` and `user_preferences.notify_renewal_reminders`: `1` or
  `0`, both `1` by default, so a user with no row is told about both.
- `notification_reads`: one row for each alert a member has read, with the account, the user, the
  alert identifier (at most 64 characters), and when it was first read. The primary key is the three
  of them, and a second read changes nothing.

Rules that the schema or the adapter enforces:

- **Nothing else is stored.** Alerts and calendar events are worked out from contracts, rent, and
  maintenance each time they are read, so there is no table to keep in step, no scheduled job, and
  no duplicate. A row of `notification_reads` whose alert no longer applies is simply not used; it
  is used again if the same alert applies again.
- **Read state goes with the membership.** The rows refer to `account_memberships` and the statement
  batch that removes a member deletes them first. The foreign key does not cascade: in local D1,
  deleting one row whose two children cascade reported three changes, where Node SQLite reports one.
  The member removal checks that its last statement changed exactly one row, so a cascade would make
  it fail on D1 only.

Not implemented: storing alerts for delivery by email or another channel, and removing old read
rows.

## Implemented email outbox

Migration `0015_email_outbox.sql` adds `email_outbox`: one row for each email the TEST Worker
records instead of sending, with the recipient, subject, text, and creation time, indexed by
recipient and by age. It exists in every database so that all environments run the same migrations;
the Worker refuses to record emails in PROD. A row holds a working verification, password reset, or
invitation link, so recording an email first deletes rows older than seven days, the lifetime of an
invitation. The table is not tied to users, so deleting a user does not remove their emails; they
leave after seven days.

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

Authentication uses technical records for sessions, single-use challenges, and rate-limit counters,
described in the [implemented authentication slice](#implemented-authentication-slice). They store
hashes of secrets, never the secrets; see [Security](SECURITY.md#sessions). There are no refresh
tokens. Ownership-transfer challenges are not implemented.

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

Every business record must be scoped to an account, directly or through a parent relationship. A
user can belong to multiple accounts. Each membership has its own access level for each application
area.

User preferences include the user's selected visual theme; the database is the authoritative source
across sessions, devices, and account switches. Ledger is the default when an account is first
created.

## Integrity requirements

- Use relational relationships, foreign keys, indexes, and constraints.
- A property may retain multiple historical contracts.
- A rentable room belongs to one property and has a user-defined name. A contract covers either a
  whole property or one of its rooms.
- A contract may have multiple signers through `contract_tenants`; optional household counts and pet
  presence do not create signer records.
- Tenant records belong to an account and may be reused across that account's properties and
  contracts; they must not be shared across unrelated accounts. User theme preferences remain
  per-user across accounts.
- Enforce inclusive effective-date overlap rules for signed contracts, including whole-property
  versus room conflicts, while allowing different rooms to be rented simultaneously. Preserve
  original signed dates and a separately recorded actual early-end date.
- Track potential renewals pending landlord confirmation so conflicting new signatures are blocked
  until resolved; design the required persistence and concurrency safeguards before implementation.
- Model expected rent, receipts, allocations, contract-scoped unallocated credit, and non-cash
  reductions distinctly. Preserve original amounts and correction history. Receipt corrections and
  reviewed allocation changes must be consistent and must not leave allocations exceeding the
  corrected receipt. Block deleting a receipt with remaining allocations; restore eligible receipts
  as unallocated credit without reinstating allocations, while preserving allocation history.
- Block deleting an expected-rent entry with remaining allocations or reductions; preserve the
  history of their removal and restore eligible entries without automatically reinstating either.
  Generation skips a period with a recoverable deleted entry and, after purge, uses a separate
  minimal suppression marker to avoid recreation. Block manual creation until the recoverable entry
  is restored or the suppressed period is explicitly re-enabled. Do not retain the deleted entry's
  amount or unnecessary personal data in the marker. Retain the marker until an authorized editor
  confirms re-enabling the period or the associated data is permanently erased; define
  privacy/erasure handling and recovery conflicts with replacement entries before implementation.
- Preserve renewal state and confirmed periods, rent schedule and change history, and separate
  deposit receipts, returns, and deductions. Design schedule-generation and correction schemas with
  the feature rather than assuming exact table names.
- Allow a tracked deposit balance below zero only after an explicit warning and landlord
  confirmation. Design confirmation, concurrent changes, and correction history so the warning
  reflects the current balance.
- Model estimated maintenance costs separately from linked actual expenses so reports do not count
  the same expense twice.
- Associate payments with contracts and expenses/maintenance with properties.
- Keep database entities separate from API contracts.
- Avoid large JSON columns for relational data.
- Store timestamps consistently; format them for locale at the presentation boundary.
- Use migrations for schema changes and isolate D1-specific behavior in persistence adapters.
- Keep TEST and PROD databases separate.

## Access and deletion data

Membership access must represent the built-in No access, Viewer, and Editor levels independently for
each application area. The account owner alone can manage memberships and permissions.

Deletion must support a 30-day recovery period, followed by permanent deletion. The
[implemented data lifecycle slice](#implemented-data-lifecycle-slice) defines how parent and child
records, file objects, and activity history behave during deletion, restoration, and purge; each
feature adds its own blocking rules.

An otherwise deletable record cannot be deleted while active documents remain attached. A deleted
document can only be restored after its deleted associated record is restored; neither restoration
automatically restores the other. The record and each document have independent 30-day recovery
deadlines. Design purge ordering, concurrency safeguards, and failure handling to honor those
deadlines and preserve association integrity.

Property, room, and signer archiving must preserve retained history and follow the restrictions in
[Product Requirements](PRODUCT.md#archiving-and-retained-history). Archive state is distinct from
soft deletion and its 30-day recovery period. Define remaining document, activity and
dependent-record lifecycle behavior before implementation.

## Persistence

Cloudflare D1 is the initial relational database. Local development and tests must use a
SQLite-compatible environment without accessing PROD. Keep the persistence implementation modular so
a future PostgreSQL migration does not require business-rule rewrites.

File contents are stored in private object storage. The database stores document metadata and
storage keys only.
