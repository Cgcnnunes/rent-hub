# Testing Strategy

Testing is part of the architecture and must accompany each feature. The workspace runs `npm test` for API handler, authentication (normal flow, expiry, replay, revocation, rate limits, and boundary validation, in SQLite, local D1, and workerd), account access (invitations, owner-only actions, every access level, and cross-account isolation, in SQLite and local D1), data lifecycle (recovery deadline boundaries, per-area authorization, parent and child order, repeated restore and purge, storage failures, and activity visibility and paging, in SQLite and local D1, with the scheduled entry in workerd), user preferences and account settings (defaults, partial changes, validation, owner-only access, in SQLite, with time zone validation in workerd), properties, rooms, and tenants (validation, both areas' permissions, archive, deletion, restore, and purge, in SQLite), rental contracts (validation, permissions and hidden names, signing conflicts with inclusive boundaries for the same room, different rooms, and the whole property, simultaneous signatures, a stale version, the locked signed terms, return to draft, cancellation before and from the start date, derived ended states, early ends, proposed, confirmed, undone, and declined renewals, deletion, restore and purge, the blocks they place on properties, rooms, and tenants, and the activity entries, in SQLite), rent records (validation, one entry per period including two simultaneous requests and a stale version, the overdue boundary on and after the due date, partial payments, several receipts for one rent and one receipt across months, credit, allocation limits and the oldest-first suggestion, receipt corrections with reviewed allocations, reductions, the correction history, refused and allowed deletions, restore, purge, suppressed and re-enabled periods, the blocks on returning a contract to draft and cancelling it, permissions with hidden names, cross-account isolation, and the activity entries, in SQLite), rent generation and request keys (the preview, monthly, weekly, and quarterly periods, partial first and last periods with agreed amounts, existing, overlapping, deleted, suppressed, and re-enabled periods, a repeated and a simultaneous generation, the period limit, an early end, automatic generation on a confirmed renewal and switching it off, the schedule forgotten on return to draft, and a receipt and a reduction sent twice with the same key, a reused, malformed, and expired key, in SQLite, with one generation and keyed receipt in local D1), deposits and rent changes (received, returned, and deducted money apart from rent, a required explanation, a refused, confirmed, and outdated negative-balance confirmation on a new movement, a correction, and a deletion, restore and purge, a repeated request, permissions and isolation, proposals with their date rules, the preview with paid and separately agreed entries, applying, an outdated preview, the locked applied state, and changed amounts in generation and automatic renewals, in SQLite), the deposit balance and rent-change rules, the migration that rebuilds the rent history without losing rows, the rent balance rules, the schedule rules (calendar weeks, months, quarters, half-years, and years, month-end and leap-year due days, year boundaries, due dates outside a partial period), the contract date rules (real calendar days, month arithmetic, the Lisbon business day, reserved days, and derived status), localization formatting (date patterns, time zones, and euro amounts), SQLite migration and seed, local data and file-storage, Node/Workerd runtime, and local D1 schema and seed tests, `npm run test:graph` for Nx affected-project and target selection, and `npm run test:e2e` for Chromium tests of the web app's static export served by local workerd, including the application shell at desktop, tablet, and phone sizes, sign-in, account switching, settings, keyboard use, and failed saves, and the themes: default, preview, save, reload, a second browser, account switch, cache conflict, sign-out, failed save, keyboard selection, measured WCAG AA contrast of the token pairs in all five themes, and identical layout across themes, and the identity pages: registration, email verification, resending a verification, password recovery and reset, and password change, each with validation, rate-limit, network, and invalid-link failures, and a check that a link token is sent only to the request that uses it. They also cover the member pages as the owner (listing, changing access, removing, inviting with the Viewer default stated, conflicts, resending, revoking, and loading failures), as a member (the explanation and leaving), and as an invited person (accepting, signing in first, an address mismatch, and an invalid invitation), with confirmation dialogs, keyboard use, and a phone-width check. They cover the property pages too: the list and its archived tab, a phone-width check, adding and changing a property with field validation, archiving with confirmation and restoring, a refused and a successful deletion, adding, renaming, archiving and deleting a room including a duplicate name, adding an existing and a new tenant with NIF validation, removing and changing a tenant, a Viewer without tenant access, a missing property, and a read-only archived property. They cover the contract pages as well: the list and its ended tab, a phone-width check, creating a draft step by step with validation at each step, the warning about occupied dates, going back without losing answers, adding a tenant while choosing signers, a refused signature that lists the occupied dates, signing, cancelling before the start and deleting, changing a draft, confirming a renewal with and without a further renewal, undoing it, recording and removing a non-renewal and an early end, returning to draft, the two steps open on a signed contract, a Viewer, and a missing contract, with the browser clock fixed to one day. They cover the rent pages too: the list and a contract's rent page, recording a receipt step by step with the oldest rent suggested first and a request key, a failed save that keeps the answers and repeats the same key, correcting a receipt without silent redistribution, taking it off the rents and deleting it, creating rents after a preview with a partial first period, adding a rent by hand, a discount, a deletion refused while activity remains, the confirmation of a negative deposit balance on adding and on deleting, proposing, previewing, applying, and cancelling a rent change, re-enabling a period, the history, a Viewer, an unsigned contract, and a phone-width check. The shell, theme, identity, member, property, contract, and rent tests answer API requests inside the browser with fixed data; no test yet runs the website against the real API. PR validation runs full targets for affected apps and shared projects, with changed-file formatting checks and independent repository safeguards. Migration and seed tests use in-memory SQLite and an isolated Miniflare D1 instance, not PROD. Repository tooling tests include the check that keeps TEST and PROD Cloudflare configuration apart, and the version calculation, release notes, and deployment checks used by the TEST deployment workflow. After each TEST deployment the workflow checks the live Worker versions and four requests (API health, an unknown API route, the website's start page, and an unknown page); it runs no signed-in journey. The PROD workflow's rules are tested the same way: release eligibility, rejection of branches and of versions that already succeeded, retry, rollback only to a released version, and the stop for different or unknown database migrations. The PROD workflow ran for the first time on 2026-12-08 (release `v0.2.3`); a rollback and a failed run have not been observed. Every API test file first checks `RENT_HUB_ENV` and fails before running any test when it names another environment. See the [development workflow](DEVELOPMENT.md) for setup, caching, and commands. These checks do not yet provide the complete coverage described below or deployed Worker verification.

## Test levels

### Unit

Cover domain rules, entities/value objects, application use cases, validation, calculations/formatting, and important frontend behavior. Tests should be deterministic and independent of external services.

Include inclusive contract-date boundaries, whole-property versus room conflicts, early endings and unresolved renewals; test partial receipts, cross-month allocation, unallocated credit, reductions, and late-rent warnings. Cover optional schedule generation, month-end due dates, confirmed renewals, rent-change previews and deposit accounting. Cover renewal reminder timing, immediate warnings for missed reminder dates, and user preferences.

Test first and final partial monthly periods: suggest the full monthly amount, accept a separately agreed amount without changing ongoing rent, and avoid duplicate entries when the first and final partial periods are the same month.

Test weekly coverage from Monday through Sunday and selected due weekdays within the covered week, including a due date before a partial first week starts. For partial first or last weeks, suggest the full weekly amount, allow the separately agreed amount without changing ongoing rent, and avoid duplicate entries when both are the same week.

Test calendar-quarter, calendar-half-year, and calendar-year coverage, including the landlord-selected due month, its first-month default, month-end fallback, partial first and last periods, year boundaries, and leap years. Keep selected due dates outside a partial contract period, suggest the full period amount while allowing an agreed amount, and avoid duplicate entries when the first and last partial periods coincide.

Test generation with pre-existing manual and generated entries, retries, concurrent requests, and ambiguous or conflicting entries. Existing entries must remain unchanged, skipped periods must appear in the summary, and no duplicates may be created.

Test generation while an expected entry for the same period remains recoverably deleted: skip and report it rather than creating a replacement, respecting current permissions. Block manual creation until the deleted entry is restored or the suppressed period is re-enabled. After purge, test suppression without retaining the deleted amount or unnecessary personal data. Require an authorized editor's confirmation after showing the effects of re-enabling; do not restore the purged entry. Test associated-data erasure and conflicts with replacement entries once defined.

Test deposit receipts, returns, and deductions independently of rent. Warn and require landlord confirmation before allowing a negative tracked balance; display the negative amount and recheck confirmation if concurrent changes invalidate the shown balance.

Test allocated receipt corrections above, equal to, and below the allocated total. Require reviewed allocation adjustments before saving when necessary, preserve visible history, prevent inconsistent partial writes or silent redistribution, and recalculate credit, balances, and overdue status.

Test that deleting an allocated receipt is blocked until every allocation is removed separately; show the resulting effects on credit and rent balances. Restore eligible receipts as unallocated credit without reinstating allocations, preserve allocation history, and enforce current authorization and associated-record and archive rules.

Test that deleting an expected-rent entry is blocked until allocations and reductions are removed separately; show the effects on credit, balances, alerts, and reports, and preserve change history. Restore eligible entries without automatically reinstating allocations or reductions, enforce current permissions and associated-record and archive rules, and test recovery conflicts with replacement entries once defined.

Test overdue status on and after the due date at the `Europe/Lisbon` calendar boundary, including daylight-saving changes, partial allocations, reductions, fully settled balances, and unallocated versus applied contract credit.

Test property and room archive/delete restrictions for active and future room or whole-property contracts, unresolved renewals, and retained history. Verify archived properties and rooms remain read-only until restored and their outstanding balances and overdue warnings remain visible; test 30-day recovery for permitted deletions.

Test Portuguese address and postal-code validation, same-account tenant reuse and selection, and denial of cross-account association or access without the relevant area permissions.

Test notification recipients, individual preferences, and access revocation/restoration without exposing inaccessible record details.

Test Viewer defaults for invited members, owner adjustments before invitation, owner-only membership administration, and associated-record restrictions for documents.

Test document size/type boundaries and content validation, required malware scanning and unavailable/failure paths, account-scoped storage usage, warning thresholds, and streaming behavior in the actual deployed Worker runtime. Recheck provider limits and free-tier terms before provisioning.

Test that attached active documents block record deletion until moved or deleted separately, including permission checks and non-leaking error responses. Test record-before-document restoration, no automatic document restoration, independent recovery deadlines, expiry boundaries, authorization changes, and purge/restore concurrency.

Test maintenance estimates and linked expenses without double-counting, built-in expense categories, and reopening completed or cancelled maintenance items.

Test the 90-day dashboard prediction with signed and unsigned contracts, pending and confirmed renewals, missing schedule data, filtering, and already-recorded entries. Exclude recoverably deleted and suppressed periods and warn that the forecast may be incomplete; predictions and warnings must not create duplicate payments or leak inaccessible account data.

Test the current-calendar-year report default, custom date ranges, original rent due, reductions and net rent due by payment due date versus actual rent receipts by receipt date, unallocated rent credit, receipts allocated across payments or periods without double-counting, exclusion of deposits, and the separately labeled current overdue balance across period boundaries.

Test reports with missing expected entries: figures use only recorded entries, identifiable gaps prompt warnings, and reporting does not estimate or create missing entries. Gap warnings must not reveal information from inaccessible records.

Test a later receipt correction against the receipt's reporting period, including a corrected receipt date that moves it to a different period; retain the previous value and correction in history.

Test expense reports against the landlord-entered expense date, including an expense entered or paid in a different period. Do not treat maintenance estimates as actual expenses or count linked expenses twice.

### Integration

Test application-to-persistence interactions, repositories, authentication/token handling, storage adapters, external-service adapters, and API-to-use-case behavior. Use a local D1-compatible database or equivalent test database.

### API

Cover request validation, authentication, per-account/per-area authorization, success and error responses, persistence interactions, and important business flows.

### End-to-end

Cover critical flows through the web app and API, including registration/email verification, login, property creation, adding tenants, contract creation, payment recording, expense registration, and document upload/retrieval.

### Smoke and deployment verification

Run smoke tests after each deployment. Check application availability and critical API routes. TEST also runs API tests and deployment verification.

## Runtime coverage

- Test shared business behavior in Node.js.
- Test Node and Cloudflare runtime adapters independently.
- Validate Cloudflare compatibility against the actual Worker runtime; Node-only success is insufficient.
- Verify authentication through its normal flow in TEST and PROD.
- Use controlled synthetic users/data for production smoke tests; never bypass authentication or modify customer records.

## Local test environment

The local setup runs the web app, API, SQLite database, migrations, deterministic synthetic seed data, and a private file-storage directory without using provider or PROD resources; see [Development](DEVELOPMENT.md#local-environment) for the commands, including read-only database queries. The API does not use the database or file storage yet, and the seeded users cannot sign in. Local authentication, test logins, and test file uploads remain planned. Never use PROD data for local development or testing.

## CI selection and caching

Nx should run tasks for changed projects and their dependents, while caching deterministic task outputs. Declare task inputs and outputs correctly. A change to a shared package must trigger all dependent app checks/builds; unrelated app changes should not.

PR validation currently includes type checking, linting, formatting validation, available unit, Node/Workerd integration and browser tests, and build validation. Add integration and Worker runtime tests as new capabilities are implemented. Do not bypass a failing quality gate to make a workflow pass. See the [PR validation guide](workflows/execute-pr-validation/README.md) for its exact flow.
