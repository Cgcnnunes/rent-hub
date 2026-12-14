# Decision Log

This log records choices gathered for the initial project baseline. Revisit decisions when
implementation evidence or product needs change.

## Decided

| Topic                         | Decision                                                                                                                                                                                                                                          | Rationale                                                                                                                                                                                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product                       | Rent Hub, initially for landlords in Portugal                                                                                                                                                                                                     | Centralize property-management workflows                                                                                                                                                                 |
| Client                        | Responsive website for desktop, tablet, and mobile                                                                                                                                                                                                | One web client for the first release                                                                                                                                                                     |
| Initial locale                | `pt-PT`, EUR, `DD/MM/YYYY`, `Europe/Lisbon`                                                                                                                                                                                                       | Match the initial market                                                                                                                                                                                 |
| Documentation                 | English                                                                                                                                                                                                                                           | Explicit user choice                                                                                                                                                                                     |
| Account ownership             | Rental data belongs to an account; self-service registration creates an owner account                                                                                                                                                             | Supports shared access without changing the owner model later                                                                                                                                            |
| Membership                    | A user may belong to multiple accounts                                                                                                                                                                                                            | Supports invitations to other landlord accounts                                                                                                                                                          |
| Access                        | Built-in No access, Viewer, and Editor levels, assigned separately by application area                                                                                                                                                            | Enables limited access without a custom role builder                                                                                                                                                     |
| Member administration         | Account owner only                                                                                                                                                                                                                                | Keeps invitations and access changes controlled                                                                                                                                                          |
| Invitation defaults           | Viewer in each business area unless the owner changes it                                                                                                                                                                                          | Default invited members to read-only access while retaining owner-only member administration                                                                                                             |
| Editor deletion               | Editors may delete records; deleted records are recoverable for 30 days, then permanently deleted                                                                                                                                                 | Allows routine cleanup with a recovery window                                                                                                                                                            |
| First-release scope           | All listed business modules                                                                                                                                                                                                                       | User requested all listed modules in the first usable release                                                                                                                                            |
| Payments                      | Manual recording first; integrations later                                                                                                                                                                                                        | Defer financial-provider integration complexity                                                                                                                                                          |
| Rental spaces                 | Rent a whole property or user-named rooms under that property                                                                                                                                                                                     | Support independent room contracts while retaining the shared address                                                                                                                                    |
| Contract conflicts            | Inclusive dates; signed whole-property and same-room contracts cannot overlap; unresolved potential renewals block conflicting signatures                                                                                                         | Prevent double-booking while allowing simultaneous contracts for different rooms                                                                                                                         |
| Contract endings              | Manually record early end dates and retain original signed dates; show normal endings automatically                                                                                                                                               | Preserve history and calculate availability from the effective end                                                                                                                                       |
| Renewal                       | Landlord enters renewal terms and notice deadline; suggested renewals require confirmation                                                                                                                                                        | Avoid claiming automated legal determinations                                                                                                                                                            |
| Rent receipts                 | Support multiple receipts and allocations across expected payments; suggest oldest outstanding first and retain unallocated contract credit                                                                                                       | Track arrears and excess payments without processing money                                                                                                                                               |
| Overdue rent                  | A positive remaining balance becomes overdue the calendar day after its due date in `Europe/Lisbon`; unallocated credit does not reduce it until applied                                                                                          | Give consistent partial-payment balances and reminders                                                                                                                                                   |
| Rent reductions               | Record confirmed per-payment non-cash reductions separately from receipts, with explanation and history                                                                                                                                           | Preserve original rent and actual cash received                                                                                                                                                          |
| Rent schedules                | Manual by default; optional generation for confirmed periods with weekly, monthly, quarterly, six-monthly, or yearly frequency                                                                                                                    | Automate records without processing payments                                                                                                                                                             |
| Deposits                      | Record receipts, returns, and deductions separately from rent; allow a negative tracked balance only with warning and landlord confirmation                                                                                                       | Preserve the distinction between rent and deposits while allowing confirmed discrepancies                                                                                                                |
| Reminder channels             | In-app notifications and calendar first; email reminders later                                                                                                                                                                                    | Keep initial reminders simple while preserving authentication emails                                                                                                                                     |
| Document uploads              | PDF, JPEG, and PNG up to 20 MB per file initially; require a suitable successful malware scan before availability and block uploads if scanning is unavailable; monitor usage without a per-account quota                                         | Support common documents without exposing unscanned files while checking provider limits and costs                                                                                                       |
| Document associations         | Block record deletion while active documents are attached; restore deleted records before their documents, with independent 30-day deadlines                                                                                                      | Avoid silently deleting or orphaning documents while preserving separate recovery periods                                                                                                                |
| Dashboard forecast            | Predict the next 90 days from signed contracts and confirmed renewals; label estimates and avoid duplicate payment entries                                                                                                                        | Give landlords a forward view without treating unsigned agreements as commitments                                                                                                                        |
| Rental reports                | Show recorded original rent, reductions, and net rent due by due date, actual rent received by receipt date, and current overdue balance separately; warn of identifiable gaps without filling them                                               | Distinguish obligations from cash and forecasts without double-counting allocations                                                                                                                      |
| Expense reporting             | Group expenses by a required landlord-entered expense date, not an assumed payment or entry date                                                                                                                                                  | Keep period totals explicit without implying payment tracking                                                                                                                                            |
| Archiving                     | Preserve property, room, and signer history; block property or room archive/delete for relevant active or future signed contracts or unresolved renewals                                                                                          | Keep active commitments visible while retaining inactive history                                                                                                                                         |
| Backend                       | Native Web APIs with no framework; Hono excluded                                                                                                                                                                                                  | Keep HTTP delivery portable and business logic independent                                                                                                                                               |
| Monorepo                      | npm workspaces and Nx                                                                                                                                                                                                                             | npm is the selected package manager; Nx supports affected checks/deployments and caching for independently deployable apps                                                                               |
| Hosting                       | Cloudflare Free initially; prefer EU storage where available                                                                                                                                                                                      | Keep initial operating costs within the free tier                                                                                                                                                        |
| Cloudflare account            | One account holds TEST and PROD, with separate Workers, databases, buckets, and deployment tokens (owner decided 2026-12-08)                                                                                                                      | One login and one bill suit a single owner; either token can reach both environments, and they share the free allowances                                                                                 |
| Deployment queue              | TEST deployment runs share a GitHub concurrency group with `queue: max`, which keeps up to 100 runs waiting and runs one at a time. GitHub does not guarantee their order, so a run whose commit a later version already contains deploys nothing | GitHub's default group keeps only one waiting run and replaces older ones, which is what the earlier requirement warned about; `queue: max` removes that without custom code                             |
| First version                 | Versions start from `v0.0.0`; the first TEST pre-release includes the whole history and is `v0.1.0`                                                                                                                                               | No pull request so far selected Major                                                                                                                                                                    |
| Deployment record for TEST    | The version tag, created only after a verified deployment; the live Worker version carries the commit as its message                                                                                                                              | The next run compares with the tag, so a failed run's changes are deployed by the next one                                                                                                               |
| Production history            | A version's GitHub release is the record of success: it is promoted from pre-release only after a verified PROD deployment. GitHub deployment records of the `prod` environment keep every attempt, described as release or rollback              | Both are kept by GitHub outside any workflow run; the release state gives one unambiguous answer for eligibility                                                                                         |
| Rollback database check       | A rollback is allowed only when the migration files of the target and of the version the PROD API runs are identical                                                                                                                              | Unknown or different must stop; nothing applies migrations to D1 yet, so file identity is the only fact available                                                                                        |
| PROD version reference        | The PROD workflow is started from the version tag itself, so it runs the workflow and scripts of that version                                                                                                                                     | Required by the release design; a fix to the rollback logic does not reach older versions                                                                                                                |
| Data processing location      | No EU-only processing promise                                                                                                                                                                                                                     | Cloudflare Free is preferred; strict regional processing is not a launch guarantee                                                                                                                       |
| Repository                    | Public, no license, default branch `main`                                                                                                                                                                                                         | Public viewing without granting an open-source reuse license                                                                                                                                             |
| Main protection               | Active ruleset requires pull requests, one approval, and the `PR validation` status check; blocks direct pushes, deletions, and force pushes; repository admins may bypass                                                                        | Protect the default branch while retaining the requested admin bypass                                                                                                                                    |
| UI proposals                  | Show four variants for selection                                                                                                                                                                                                                  | Explicit user preference                                                                                                                                                                                 |
| Selected UI                   | Atlantic shared structure with Ledger, Atlantic, Bento, Casa, and Dark themes; Ledger is the default                                                                                                                                              | Keep layouts, functionality, and permissions consistent across themes                                                                                                                                    |
| Theme preference              | Store per user in the database; an optional logged-in browser cache is cleared on logout                                                                                                                                                          | Sync choices across sessions and devices while keeping the database authoritative                                                                                                                        |
| Theme selector                | Preview cards in Preferências; a choice previews at once and is stored only by "Guardar" (owner chose this of four variants on 2026-12-08)                                                                                                        | Shows each theme before committing and keeps one explicit save for all preferences                                                                                                                       |
| Identity pages                | Narrow centered card, one page per task, with links between them; password change in its own Segurança settings tab (owner chose each of four variants on 2026-12-08)                                                                             | Matches the merged sign-in page and keeps personal security apart from shared account settings                                                                                                           |
| Member pages                  | A Membros tab in Definições with member and invitation lists and an in-place access editing panel (owner chose the layout and the location, each of four variants, on 2026-12-08)                                                                 | Keeps account administration together and works the same on phone and desktop                                                                                                                            |
| Contract pages                | A list, one question per step to create or change a contract, and a contract page that opens with a "what to do next" box (owner chose this of four variants on 2026-12-08)                                                                       | Easiest for older people and people with little experience of websites: one decision at a time, and the page says which action matters now                                                               |
| Rent pages                    | A list of signed contracts and a rent page per contract that opens with a "what to do next" box; receipts and rent creation ask one question per step and save only at the last one (owner chose this of four variants on 2026-12-08)             | Same audience as the contract pages: one decision at a time, full sentences instead of codes and colours, and a last look before money is recorded                                                       |
| Document pages                | One list grouped by record, saving in three one-question steps, and a documents panel on the property and contract pages (the step-by-step variant of four, built on 2026-12-09 under the owner's standing preference)                            | Same audience as the rent pages; the list answers "where is that paper" in one place and the panel keeps a record's papers next to it                                                                    |
| Expense pages                 | A list of one period grouped by month with totals, recording in three one-question steps, and an expenses panel on the property page (the step-by-step variant of four, built on 2026-12-09 under the owner's standing preference)                | Same audience as the rent and document pages; the list says what was spent in sentences, and reports stay with their own feature                                                                         |
| Expense list period           | The website list opens on the current calendar year and offers the four years before it or everything                                                                                                                                             | Matches the default period of the reports; whole years ask no date arithmetic of the landlord                                                                                                            |
| Expense recording on the web  | Needs Editor access to Expenses and at least Viewer access to Properties, although the API needs only Expenses                                                                                                                                    | The property is chosen by name from a list, and that list comes from the Properties area                                                                                                                 |
| Account settings              | The account name is the only account setting; the currency is fixed to EUR (owner confirmed 2026-12-08)                                                                                                                                           | No current need for per-account currency or time zone                                                                                                                                                    |
| Deleted items                 | Account-scoped; Viewers can list records in their permitted areas, Editors can restore                                                                                                                                                            | Preserve area permissions during the recovery period                                                                                                                                                     |
| Deleted rent periods          | Keep a separate minimal suppression marker after purge until an authorized editor confirms re-enabling the period or associated data is permanently erased                                                                                        | Respect deliberate deletion without retaining the deleted entry itself; privacy/erasure handling requires design                                                                                         |
| Rollback                      | Explicitly redeploy an older, previously successful PROD release after checking database compatibility                                                                                                                                            | Allow known-release recovery without treating it as a new release                                                                                                                                        |
| Release version               | Apply the highest PR release type once to the latest created release or TEST pre-release                                                                                                                                                          | Produce a single next version for a release containing multiple PRs                                                                                                                                      |
| Merge method                  | Squash merges only, using the PR title as the default commit subject                                                                                                                                                                              | Avoid automatically generated merge commits and keep one commit per PR                                                                                                                                   |
| Authentication credential     | Server-side session identified by a random secret in an HttpOnly `__Host-` cookie with `SameSite=Strict`; no JWT, bearer token, or refresh token; see the [record](#authentication-and-session-design)                                            | Owner asked for the safest option: sessions can be ended at once and nothing readable or forgeable is held by the browser                                                                                |
| Session lifetime              | 24 hours after last use and 7 days after login; the password is asked again for ownership transfer, account closure, and password change                                                                                                          | The app holds tenants' personal data; the owner left the value to this decision                                                                                                                          |
| API address                   | The API is served under `/api` on the website's host, first on the Cloudflare-provided address and later on the owner's domain                                                                                                                    | One origin makes strict cookies work without cross-origin rules on either address                                                                                                                        |
| Challenges                    | Single-use random secrets stored as hashes: email verification 24 hours, password reset 30 minutes, invitation and ownership transfer 7 days                                                                                                      | Short enough to limit a leaked link, long enough to be usable                                                                                                                                            |
| Safe responses                | Registration, resend, and reset requests answer identically for known and unknown addresses; login failures are generic                                                                                                                           | Do not reveal who has an account                                                                                                                                                                         |
| API conventions               | Opaque server-created identifiers, field-level validation codes, request identifiers, cursor pages of 25 (maximum 100), and `If-Match` versions for changes; see the [API specification](API.md#contract-rules)                                   | Give every endpoint the same predictable behavior and prevent silent overwrites                                                                                                                          |
| Invitations                   | One pending invitation per address per account, valid 7 days; only the invited verified address can accept                                                                                                                                        | Avoid duplicate or forwarded invitations granting access                                                                                                                                                 |
| Ownership                     | Exactly one owner; transfer needs the owner's password and the member's acceptance; the owner cannot leave or be removed                                                                                                                          | Chosen by the owner; an account can never be left without an owner                                                                                                                                       |
| Account closure               | Owner closes with password; access ends at once; reopenable for 30 days, then purged                                                                                                                                                              | Matches the 30-day recovery rule for records                                                                                                                                                             |
| Application areas             | `properties`, `tenants`, `contracts`, `payments`, `expenses`, `maintenance`, `documents`, `notifications`, and `activity`; a member with no recorded level has No access                                                                          | Taken from the access column of the API endpoint inventory; a missing level must never grant access                                                                                                      |
| Rate-limit counting           |                                                                                                                                                                                                                                                   | Fixed-window counters in the application database, keyed by a keyed hash of the address                                                                                                                  | Works the same in SQLite and D1 with no extra service; costs one database write per limited request                                       |
| Database access               | Adapters use single statements and atomic batches only, never interactive transactions                                                                                                                                                            | D1 offers batches but no interactive transactions; one repository then runs on both SQLite and D1                                                                                                        |
| Deleted-record tracking       | One `deleted_items` row per soft-deleted record, written in the same atomic batch as the deletion; restore and purge only take effect while that row meets their conditions                                                                       | One indexed table serves the deleted-items list and the purge for every record type, and a restore that races with the purge cannot half-apply                                                           |
| Purge order                   | Scheduled, at most 25 items per run, children before parents, private objects before database rows; a failed item is kept and retried                                                                                                             | An interrupted run leaves a record that can be purged again instead of an orphaned private file                                                                                                          |
| Navigation on small screens   | Side navigation on desktop, an icon rail from 640 to 1023 pixels wide, and bottom tabs with a "Mais" sheet below 640 pixels                                                                                                                       | Chosen by the owner on 2026-12-08 from four variants; keeps the main areas one tap away on a phone                                                                                                       |
| Selected account              | The website remembers the selected account in the browser's local storage and falls back to the first account the user owns                                                                                                                       | The account is not part of the address, because a static export cannot build one page per account; sign-out clears it                                                                                    |
| Local website and API         | `next dev` forwards `/api` to the local API; the static export has no forwarding                                                                                                                                                                  | One origin locally, as required by the session cookie and origin check, without adding a server feature to the deployed website                                                                          |
| Web deployment                |                                                                                                                                                                                                                                                   | Build the Next.js web app as a static export and serve it as Workers static assets, with no adapter and no Next.js server code on Cloudflare; see the [record](#nextjs-deployment-on-cloudflare-workers) | Keep real Next.js without a beta adapter or per-request server CPU on the Free plan; the separate API already owns data and authorization |
| Contract corrections          | A signed contract is locked except for the household details, the renewal length, and the notice deadline; to correct it the landlord returns it to draft, which frees its dates, and signs again (owner, 2026-12-08)                             | No signed term changes silently, and every step is in the activity log                                                                                                                                   |
| Contract cancel and delete    | Cancel a draft, or a signed contract before its start date; from its first day it can only end early. Only drafts and cancelled contracts can be deleted (owner, 2026-12-08)                                                                      | Keep every contract that was in force as history                                                                                                                                                         |
| Renewal model                 | The contract stores a renewal length in months and a notice deadline typed by the landlord; the next period is proposed from the day after the scheduled end and holds the space until confirmed or declined (owner, 2026-12-08)                  | Propose without recording a renewal silently, and prevent double-booking the proposed period                                                                                                             |
| Contract amounts              | Optional agreed rent with its frequency and optional deposit, in euro cents, as information only (owner, 2026-12-08)                                                                                                                              | Give payment tracking a suggestion without scheduling or charging anything                                                                                                                               |
| Contract status               | Draft, signed, and cancelled are stored; ended and ended early are derived from the dates and the current day in `Europe/Lisbon`                                                                                                                  | No scheduled job is needed when a contract ends                                                                                                                                                          |
| Rent records                  | Expected rent, receipts, allocations, and reductions are separate records; balances, status, and credit are derived when read and never stored                                                                                                    | A stored balance could disagree with the records                                                                                                                                                         |
| Document checks               | A file is scanned before it is stored; malware, a failed scan, and a missing scanner all store nothing, and the user uploads again. The type is read from the first bytes and must match the stated type                                          | Nothing unscanned is ever kept, so no quarantine and no clean-up of half-accepted files is needed                                                                                                        |
| Document upload format        | The request body is the file; the name travels in a header and the record in the query string                                                                                                                                                     | One copy of a 20 MB file in memory instead of the several a form upload needs on a Worker                                                                                                                |
| Document records              | Properties, tenants, and contracts first; each later feature adds its own record type                                                                                                                                                             | Attach documents to what exists without guessing the shape of expenses and maintenance                                                                                                                   |
| Document downloads            | Always sent as an attachment with the verified type, `nosniff`, and a policy that forbids running it                                                                                                                                              | An uploaded file must never run as a page of the application                                                                                                                                             |
| Expense amounts               | Whole cents in EUR, one of six built-in categories, and a required expense date that may be any calendar date                                                                                                                                     | Same money rules as rent; the date is the landlord's statement, so the API does not judge it                                                                                                             |
| Expense request keys          | Optional `Idempotency-Key` when recording; the key is stored on the expense for 24 hours                                                                                                                                                          | A repeated request must not record the same cost twice, and an expense needs no separate key table                                                                                                       |
| Expenses and their property   | A property with expenses cannot be deleted, only archived; an archived property accepts no new expense, and existing ones can still be corrected                                                                                                  | Expenses are financial history; an archived property is read-only, but a mistake must stay correctable                                                                                                   |
| Expense access                | The Expenses area alone; access to Properties is not required                                                                                                                                                                                     | An expense shows only the identifier of its property, and a bookkeeper may need expenses without the rest                                                                                                |
| Expense documents             | A document is attached to an expense as its record, like any other document, instead of the expense naming documents                                                                                                                              | One way to link documents, with the access and deletion rules that already exist                                                                                                                         |
| Maintenance status changes    | Open and In progress change freely and either can be completed or cancelled; a completed or cancelled record can only be reopened, to Open (owner chose this of three rule sets on 2026-12-09)                                                    | Few rules to remember, and a closed job cannot silently jump to another closed state                                                                                                                     |
| Maintenance dates             | A required reported date, an optional planned date, and a completion date required exactly while Completed; none before the reported date; reopening clears the completion date (owner chose three dates on 2026-12-09)                           | All are the landlord's statements, like the expense date, and a reopened job has no completion to show                                                                                                   |
| Maintenance actual costs      | A record links several expenses of its own property and an expense belongs to at most one record; the actual cost is their sum, read each time (owner chose this on 2026-12-09)                                                                   | A job often has more than one invoice, and adding up on reading keeps each expense counted once                                                                                                          |
| Maintenance estimate          | An optional amount in whole cents on the record, apart from the expenses and outside every total                                                                                                                                                  | The product requires estimates to stay separate from actual costs                                                                                                                                        |
| Maintenance and its property  | A property with maintenance records cannot be deleted, only archived; an archived property accepts no new record, and existing ones can still be changed                                                                                          | Same rule as expenses: records must not lose their property, and open work on an archived property must still be closable                                                                                |
| Maintenance access            | The Maintenance area alone for the record; linking a cost also needs at least Viewer access to Expenses, and a member without it sees no costs                                                                                                    | A caretaker may handle requests without seeing the money, and an expense is shown only to who may read it                                                                                                |
| Recording finished work       | A new record may be created with any status, a completed one with its completion date; the change rules apply only afterwards                                                                                                                     | A landlord often writes down a repair after it is done                                                                                                                                                   |
| Rent periods                  | Every expected rent has a coverage period, and a contract has one entry per period, counting a deleted entry that can still be restored                                                                                                           | Makes duplicates, suppression, and later schedule generation unambiguous                                                                                                                                 |
| Rent and contract status      | Rent is recorded only on a signed contract, including an ended one; a contract with any rent record cannot return to draft or be cancelled                                                                                                        | Money stays attached to the terms it was paid under                                                                                                                                                      |
| Simultaneous rent changes     | One version number per contract covers all its rent records; a change applies only to the version it read                                                                                                                                         | Two members cannot both allocate the same balance                                                                                                                                                        |
| Receipt details               | A receipt may record a payment method and a note; both are optional                                                                                                                                                                               | Landlords reconcile against bank statements                                                                                                                                                              |
| Generated periods             | A generated entry covers the days of its calendar period that fall inside the contract; its due date stays where the full period puts it                                                                                                          | A partial first or last period shows the days it really pays for                                                                                                                                         | A manual entry written with the full calendar period is reported as overlapping, not replaced                                             |
| Generation matching           | A period is skipped when an entry has exactly that period, and also when a kept, deleted, or suppressed period touches any of its days                                                                                                            | Never replaces or duplicates what the landlord entered                                                                                                                                                   | Overlaps are reported for review instead of being filled                                                                                  |
| Rent schedule                 | The schedule last used is remembered per contract with an automatic flag; a confirmed renewal generates its entries only when the flag is set, and undoing a renewal deletes none                                                                 | The landlord decides once; the later forecast can use it                                                                                                                                                 | Entries after an undone renewal must be deleted by hand                                                                                   |
| Negative deposit confirmation | A change that lowers the deposit balance below zero must name the resulting balance; a different balance asks again                                                                                                                               | The warning the landlord accepted is the one that is saved                                                                                                                                               | The website shows the two balances and sends the confirmed one                                                                            |
| Deposits and contract status  | A deposit movement keeps its contract signed, like a rent record                                                                                                                                                                                  | The money stays attached to the terms it was paid under                                                                                                                                                  | A contract cancelled after a deposit was paid needs an early end, not a cancellation                                                      |
| Rent change effect            | An applied change rewrites only expected rent that starts on or after its effective date, has no receipts or reductions, and still has the ongoing amount; the landlord confirms the exact list                                                   | Never rewrites paid or separately agreed entries                                                                                                                                                         | Skipped entries are corrected by hand                                                                                                     |
| Rent change and schedules     | Applied changes set the amount of later generated periods; the schedule's amount and the contract's agreed rent are kept                                                                                                                          | Preserves the previous amount                                                                                                                                                                            | The amount of a period depends on its start date                                                                                          |
| Rent change lifecycle         | Proposed, applied, or cancelled; an applied change cannot be undone and none is deleted on its own                                                                                                                                                | Keeps what was proposed and when                                                                                                                                                                         | A wrong applied change is corrected entry by entry                                                                                        |
| Repeated rent requests        | Receipts and reductions accept an `Idempotency-Key`; the same key and body within 24 hours records nothing new                                                                                                                                    | A retried request cannot record money twice                                                                                                                                                              | The website must send a new random key for each new record                                                                                |
| Suppressed periods            | The marker left by a purged expected rent holds the contract and the period only, and is removed when re-enabled or when the contract is purged                                                                                                   | Keeps no amount or note after the recovery period                                                                                                                                                        |
| Alert generation              | Alerts are worked out from the records each time they are read and only the read state is stored; no scheduled job and no stored notification (owner chose this of two options on 2026-12-10)                                                     |
| Notice reminder days          | Chosen per contract next to the notice deadline: up to five days from 1 to 365, 60, 30, and 7 by default, an empty list turns them off; the latest reminder reached replaces the earlier one (owner, 2026-12-10)                                  |
| Alert preferences             | Each person turns overdue-rent alerts and renewal reminders on or off in their preferences, for every account (owner, 2026-12-10)                                                                                                                 |
| Calendar events               | Rent due dates, notice reminders and deadlines of unresolved renewals, start and effective end of signed contracts, and planned dates of open or in-progress maintenance, each for members who can read its area (owner, 2026-12-10)              |
| Rent gaps in reports          | For each signed contract with a rent frequency, the days of the report year up to today that no recorded, deleted, or suppressed rent entry covers are listed as gaps; nothing is filled in (owner chose per missing period on 2026-12-10)        | Shows a forgotten month without guessing amounts; deleted and suppressed periods were the landlord's choice                                                                                              |
| Report periods                | One whole calendar year, split by month; the current year by default (owner, 2026-12-10)                                                                                                                                                          | Matches the expense list and asks no date typing of the landlord                                                                                                                                         |
| Activity page                 | The website gets a read-only activity page, newest first, with a button for older entries (owner, 2026-12-10)                                                                                                                                     | The activity API already exists; a member sees only the areas they can read                                                                                                                              |
| Dashboard windows             | Rent forecast 90 days, contract and maintenance dates 30 days, the latest 5 activity entries; overdue rent and open maintenance are listed whole (owner, 2026-12-10)                                                                              | Short lists that an occasional user can read at a glance                                                                                                                                                 |
| Dashboard partial access      | A section is left out, without a notice, when the member cannot read the areas it comes from; no count includes hidden records (owner, 2026-12-10)                                                                                                | Nothing on the page reveals which records exist                                                                                                                                                          |
| Forecast without a schedule   | A signed contract with neither a rent schedule nor recorded rent in the window is named in a warning instead of being estimated (owner, 2026-12-10)                                                                                               | Tells the landlord what to set up rather than guessing a due day                                                                                                                                         |
| Occupancy on the dashboard    | Per property, from contracts running today: the whole property, or rooms rented out of all rooms; an undecided renewal ending within 90 days is flagged (owner, 2026-12-10)                                                                       | A rented room never suggests the whole property is let                                                                                                                                                   |
| Activity retention            | Activity entries hold identifiers only and are removed after 365 days by the scheduled purge (owner confirmed on 2026-12-10)                                                                                                                      | A year covers a yearly tax and rent review                                                                                                                                                               |
| Alert boundaries              | Overdue rent from the day after the due date and a reminder from its day to the deadline, both by the calendar day in `Europe/Lisbon`; a changed due date or deadline is a new alert                                                              |
| Simultaneous contract changes | Each change is one atomic batch that applies only to the version it read and only while no conflicting signed contract exists                                                                                                                     | Two members cannot both sign overlapping contracts                                                                                                                                                       |
| Password hashing cost         | PBKDF2-HMAC-SHA-256, 100,000 iterations on Workers Free, accepted 2026-12-11 for family use; see [measurement](#password-hashing-on-the-deployed-worker)                                                                                          |
| Email provider                | Cloudflare Email Service through the Worker's `send_email` binding, from the owner's own domain (2026-12-11); on Workers Free it emails only addresses verified in the account                                                                    |
| Usage warnings                | 70% of a free allowance is a warning and 90% critical (owner, 2026-12-11); PROD emails the owner once a day about the previous UTC day, for the whole account; see [usage warning thresholds](#usage-warning-thresholds)                          |

## Pending validation or implementation choice

| Topic                          | Current direction                                                                                                                                                                                     | Next step                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cloudflare data location       | EU storage options where supported on Free; no EU-only processing guarantee                                                                                                                           | Create D1 databases and R2 buckets with the `eu` jurisdiction, which is fixed at creation; the Free plan accepted it for the TEST database on 2026-12-08 and for both buckets on 2026-12-13. See the [plan verification](#cloudflare-free-plan-verification)                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| R2 billing                     | R2 needs a subscription and bills usage above its allowance automatically, with no spending cap                                                                                                       | Accepted by the owner on 2026-12-13. The API refuses uploads above a limit of its own, 8 GB in PROD and 1 GB in TEST, and R2's storage and operations join the [usage warning](#usage-warning-thresholds) once a bucket is bound. The subscription and both buckets exist since 2026-12-13. Both environments bind their bucket                                                                                                                                                                                                                                                                                                                                                                                 |
| Worker CPU limit               | Workers Free allows 10 ms of CPU time per request                                                                                                                                                     | Password hashing is [measured](#password-hashing-on-the-deployed-worker). Uploads are [measured](#uploads-and-downloads-on-the-deployed-worker) too; both exceed the limit and have been tolerated                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Nx cache                       | Use affected tasks and local task caching                                                                                                                                                             | Decide whether/when to enable remote caching                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Unverified users               | Users who never verify stay in the database                                                                                                                                                           | Add a scheduled removal after 7 days, as decided, when scheduled work exists                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| User deletion and email change | Not in the decided contract                                                                                                                                                                           | Define with the personal-data erasure process                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Malware scanning               | Successful scanning gates document availability; the API scans through a port and refuses uploads while no scanner is configured. Quarantine, failures, and retries are decided (see Document checks) | The owner chose ClamAV on Google Cloud Run in an EU region on 2026-12-13. The [service](../services/scanner/README.md) is built and checked in PR validation, and the API can call it with a Google service account key; TEST uses it, deployed by [its workflow](workflows/deploy-scanner-to-test/README.md); both passed a 20 MB file there on 2026-12-14. PROD has its own, in a separate Google project, [rebuilt daily](workflows/deploy-scanner-to-prod/README.md) from the released code without an approval, because old signatures would stop uploads. Google's free trial ends about 2027-03-14, of which PROD reminds the owner by email; see the [runbook](RUNBOOKS.md#the-google-cloud-trial-ends) |
| GitHub repo                    | Public `Cgcnnunes/rent-hub` created; `main` protected; PR validation runs affected Nx quality tasks                                                                                                   | Maintain required checks as projects and deployment workflows evolve                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Feature branch numbers         | Feature branches use `rent-xxxxx`; commits and PR titles use the matching uppercase `RENT-xxxxx` scope                                                                                                | Decide whether to automate collision-safe feature-branch number allocation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

## Next.js deployment on Cloudflare Workers

Decided on 2026-12-07 by the repository owner after reviewing the options below. A prototype in the
web app supports the decision; it is local evidence, not a deployed verification.

### Options considered

Cloudflare's
[Next.js guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/) (page
dated 2026-11-05) recommends vinext as the default and labels it beta. It names the OpenNext adapter
and a static export as other paths.

| Option                                 | Outcome                                                                                                                                                                                                                                                  |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Static export as Workers static assets | Selected. Uses Next.js itself with `output: 'export'`; Cloudflare only serves files.                                                                                                                                                                     |
| OpenNext (`@opennextjs/cloudflare`)    | Not selected and not prototyped. It runs the Next.js server in a Worker and supports Next.js 16, but adds an adapter and Wrangler, marks Node `proxy.ts` support as experimental, and does not guarantee Windows builds, according to its documentation. |
| vinext                                 | Not selected and not prototyped. It is a Vite reimplementation of the Next.js API rather than Next.js, and is beta.                                                                                                                                      |

### Evidence from the prototype

Browser tests run against the built export served by Miniflare's local workerd (compatibility date
`2026-07-30`) using the static asset settings in
[`apps/web/wrangler.json`](../apps/web/wrangler.json). Built with Next.js 16.4.6 on Windows and in
PR validation on Linux. The export of the three current routes is 28 files and about 0.7 MB.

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

The installed Next.js static-export guide also lists request-dependent Route Handlers, rewrites,
redirects, headers, Incremental Static Regeneration, and default-loader image optimization as
unsupported. These were not tested here.

### Consequences

- The browser calls the API itself; there is no web server to hold credentials. The
  [authentication decision](#authentication-and-session-design) requires the API to be reachable
  under `/api` on the website's host, which on a Cloudflare-provided address means the website's
  Worker gains a small forwarding script.
- Page protection in the web app is a client-side redirect for user experience only. The API remains
  the only place that enforces authorization.
- Record pages cannot use request-time dynamic segments. Pass record identifiers in the query
  string, as the prototype does, unless a later decision adds a rewrite to a shell page.
- Pages first render a shell and then load data; design loading and error states. A saved theme
  applies before data loads only from the browser cache, which an inline script in the page head
  reads.
- Use `next/image` only with `images.unoptimized` or a custom loader.
- Reconsider OpenNext if a required feature needs request-time server rendering.

### Build and deployment flow

`next build` writes the export to `apps/web/out/`. `npm run preview --workspace @rent-hub/web`
serves an existing export in local workerd. A deployment uploads that directory as the static assets
of the website Worker, whose only script forwards `/api/*` to the API. The
[TEST deployment workflow](workflows/deploy-to-test/README.md) does this with Wrangler for TEST; the
[PROD deployment workflow](workflows/deploy-to-prod/README.md) does the same for PROD, first on
2026-12-08. Production use of the product stays blocked on the items below.

### Not yet verified

- Behavior in a deployed Worker, and the Free plan's terms for static asset requests, file counts,
  and file sizes. The
  [Workers limits page](https://developers.cloudflare.com/workers/platform/limits/) (dated
  2026-11-25) lists 20,000 static asset files per version and 100,000 requests per day on Free;
  confirm how asset requests are counted with the plan verification.
- Cache and security response headers. The local preview serves every file, including content-hashed
  ones, with `Cache-Control: public, max-age=0, must-revalidate`. Miniflare does not read a
  `_headers` file by itself, so long-lived caching for `/_next/static/` was not tested.
- The prototype page at `/prototype` exists only as evidence. Remove it when the application shell
  covers the same behavior with its own tests.

## Authentication and session design

Decided on 2026-12-07 with the repository owner, who asked for the safest credential design, chose
one owner per account with transfer and closure, and left the session lifetime to this record. The
API side of sign-up, sign-in, and recovery is implemented for the local Node server; see
[Security](SECURITY.md#authentication) for what is not. The contract is in the
[API specification](API.md#sessions) and the security detail in
[Security](SECURITY.md#authentication).

### How a session works

1. The user submits email and password. The API checks the password hash and that the address is
   verified.
2. The API creates a random 256-bit secret, stores its hash in a session row with the user, issue
   time, and expiry, and returns the secret in a cookie that scripts cannot read.
3. The browser attaches the cookie to each API request by itself. The API hashes the value, finds
   the session row, checks it has not ended, and then reads the user's membership and access for the
   requested account.
4. Logout, a password change, or expiry ends the session row. The next request with that cookie is
   refused.

### Options considered

| Option                                           | Outcome                                                                                                                                                                                                      |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Server-side session cookie                       | Selected. Ending a session takes effect on the next request, the browser holds nothing readable or forgeable, and there is no signing key to protect or rotate. Costs one indexed database read per request. |
| Short-lived JWT with a rotating refresh cookie   | Not selected. It avoids the database read, but a revoked session keeps working until its JWT expires, permissions inside the token go stale, and refresh rotation with reuse detection adds failure modes.   |
| JWT kept in browser storage and sent in a header | Rejected. Any injected script can copy the token and use it elsewhere.                                                                                                                                       |

The earlier wording "JWT or equivalent signed tokens" is replaced by this decision. The claims that
were to be considered, a user identifier, token identifier, issue time, and expiry, are columns of
the session row instead.

### One origin for website and API

A strict cookie is only sent when the website and API are the same site, and two Cloudflare-provided
`workers.dev` addresses are different sites. The owner will start on the Cloudflare-provided address
and move to their own domain later. Both must therefore expose the API under `/api` on the website's
host:

- On the Cloudflare-provided address, the website's Worker forwards `/api/*` to the API Worker
  through a service binding and serves every other path from static assets. This adds a small script
  to a Worker that so far has none, and each API call counts toward the daily request allowance
  once.
- On the owner's domain, a route can send `/api/*` straight to the API Worker.

On 2026-12-11 the owner chose `rent.cgcn.app` for PROD and `rent.test.cgcn.app` for TEST. Each is a
Workers Custom Domain of the website Worker, which takes the whole host, so the website keeps
forwarding `/api/*` through the service binding.

The two apps stay separately deployable. The Cloudflare-provided arrangement is built:
[`apps/web/worker.ts`](../apps/web/worker.ts), the `API` service binding of each environment, and a
rule in the environment check that a service binding names a Worker of its own environment. The
browser journeys run through the same two Workers in local workerd. A route on the owner's domain is
not built.

### Consequences

- Every authenticated request reads the session and the membership from D1, which uses the rows-read
  allowance and the 50-queries-per-request limit.
- The API needs the application's origin as configuration to check the `Origin` header.
- Authentication cannot be released before the owner's domain is onboarded for Cloudflare Email
  Service and the Worker is switched to it; see the [runbook](RUNBOOKS.md#switch-on-email-sending).
  The password hashing cost is decided; see the
  [measurement](#password-hashing-on-the-deployed-worker).
- Local development needs the website and API on one origin; this is undecided.

## Cloudflare Free plan verification

Read from Cloudflare's documentation on 2026-12-07; the dates are each page's own modification date.
On 2026-12-08 some points were checked on the owner's account, listed under
[observed on the account](#observed-on-the-account). Nothing is deployed, so no run-time behavior
has been observed. Recheck the linked pages before provisioning.

### Workers Free

Sources: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) (2026-11-25),
[Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) (2026-12-03),
[static assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)
(2026-11-12).

| Limit                 | Free plan value                                 | Effect on Rent Hub                                                                                           |
| --------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Worker requests       | 100,000 per day per account, reset at 00:00 UTC | Over the limit Cloudflare returns error 1027 until the reset. The pages describe no charge on the Free plan. |
| Static asset requests | Free and unlimited                              | Web page loads do not use the daily request allowance; only API calls do.                                    |
| Static asset files    | 20,000 files per version, 25 MiB per file       | The current export is 28 files and about 0.7 MB.                                                             |
| CPU time              | 10 ms per request                               | The tightest limit. Password hashing and file validation may not fit; see the pending decisions.             |
| Memory                | 128 MB per isolate                              | An upload is buffered to be checked and scanned, at most 20 MB each; downloads are streamed from storage.    |
| Request body          | 100 MB on the Free Cloudflare plan              | Above the 20 MB product limit.                                                                               |
| Subrequests           | 50 per request                                  | Each D1 query and R2 operation counts toward a request's work.                                               |
| Variables and secrets | 64 per Worker, 5 KB each                        | Enough for the planned configuration.                                                                        |
| Workers               | 100 per account                                 | Two Workers per environment account are planned.                                                             |

### D1 on the Free plan

Sources: [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) (2026-11-30),
[D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) (2026-10-30),
[Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) (2026-11-20).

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

When a daily limit is reached, D1 refuses queries until 00:00 UTC. When storage is full, inserts
fail until data is deleted. The pricing page describes charges only for the paid plan. Exceeding a
D1 limit therefore causes an outage, not a bill.

### R2

Sources: [R2 pricing](https://developers.cloudflare.com/r2/pricing/) (2026-10-30),
[R2 limits](https://developers.cloudflare.com/r2/platform/limits/) (2026-12-01),
[R2 get started](https://developers.cloudflare.com/r2/get-started/) (2026-11-12),
[usage-based billing](https://developers.cloudflare.com/billing/understand/usage-based-billing/)
(2026-11-13), [spend management](https://developers.cloudflare.com/billing/manage/spend-management/)
(2026-11-13), [budget alerts](https://developers.cloudflare.com/billing/manage/budget-alerts/)
(2026-11-13), [Workers API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/)
(2026-11-30).

| Item                                         | Monthly allowance | Price above the allowance |
| -------------------------------------------- | ----------------- | ------------------------- |
| Standard storage                             | 10 GB-month       | $0.015 per GB-month       |
| Class A operations (upload, list)            | 1 million         | $4.50 per million         |
| Class B operations (download, metadata read) | 10 million        | $0.36 per million         |
| Delete operations and egress                 | Free              | Free                      |

- R2 is not part of a plan with hard limits. Enabling it requires adding an R2 subscription through
  a checkout, and usage above the allowance is billed automatically. The pages do not say whether a
  payment method is required at checkout.
- There is no spending cap for R2. Cloudflare's spending limits cover Workers and Durable Objects
  only. Budget alerts send an email at a chosen account-wide dollar amount and do not stop usage;
  they are documented for pay-as-you-go accounts.
- From 2027-01-01 the storage price is $0.0185 per GB-month for new subscriptions (pricing page read
  on 2026-12-13).
- Storage is the daily peak averaged over the month and is rounded up to the next whole GB-month.
  Ten GB holds about 500 files at the 20 MB limit.
- A single upload may be up to 5 GiB. The Worker binding accepts a stream only when its length is
  known, for example a request body with a `Content-Length` header; a chunked upload without one
  must be rejected or buffered.

### Data location

Sources: [D1 data location](https://developers.cloudflare.com/d1/configuration/data-location/)
(2026-10-02), [R2 data location](https://developers.cloudflare.com/r2/reference/data-location/)
(2026-08-19), [Worker placement](https://developers.cloudflare.com/workers/configuration/placement/)
(2026-10-12),
[Regional Services](https://developers.cloudflare.com/data-localization/regional-services/)
(2026-07-23).

| Service       | Control                                 | What it guarantees                                                                       | Available on Free     |
| ------------- | --------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------- |
| D1            | Location hint such as `weur`            | Nothing; best effort                                                                     | Not stated            |
| D1            | Jurisdiction `eu`, set only at creation | The database runs and persists data in the EU. Workers may still query it from anywhere. | Not stated            |
| R2            | Location hint such as `weur`            | Nothing; best effort                                                                     | Not stated            |
| R2            | Jurisdiction `eu`, set only at creation | Objects are stored in the EU.                                                            | Not stated            |
| Workers       | Placement settings                      | A latency optimization, not a restriction                                                | Yes                   |
| Workers       | Regional Services                       | Requests are processed in the selected region                                            | No; Enterprise add-on |
| Static assets | None                                    | Served from the location nearest the visitor                                             | Not applicable        |

The data-location caveat stands: storage can be pinned to the EU where the jurisdiction option is
accepted, API code runs wherever Cloudflare routes the request, and none of this is a compliance
certification.

### Usage warning thresholds

TEST and PROD share one account. Cloudflare counts the Worker request, D1 row, and R2 allowances for
the whole account, so TEST use reduces what PROD has left; the D1 size limit applies to each
database. The owner accepted 70% for a warning and 90% for a critical warning on 2026-12-11. Only R2
can create a charge; the other limits stop the service instead.

| Measure               | Allowance            | Warning     | Critical    | When exceeded                |
| --------------------- | -------------------- | ----------- | ----------- | ---------------------------- |
| R2 storage            | 10 GB-month          | 7 GB        | 9 GB        | Billed                       |
| R2 Class A operations | 1 million per month  | 700,000     | 900,000     | Billed                       |
| R2 Class B operations | 10 million per month | 7 million   | 9 million   | Billed                       |
| D1 database size      | 500 MB               | 350 MB      | 450 MB      | Writes fail                  |
| D1 rows written       | 100,000 per day      | 70,000      | 90,000      | Queries fail until 00:00 UTC |
| D1 rows read          | 5 million per day    | 3.5 million | 4.5 million | Queries fail until 00:00 UTC |
| Worker requests       | 100,000 per day      | 70,000      | 90,000      | Error 1027 until 00:00 UTC   |

After the purge at 03:00 UTC, the PROD API Worker reads the previous UTC day from Cloudflare's
GraphQL Analytics API with a token that holds only Account Analytics Read: Worker requests, D1 rows
read and written for the whole account, and each database's size. When any measure reaches 70% it
emails the owner once, listing each such measure with its level; see the
[runbook](RUNBOOKS.md#a-usage-warning-arrives). TEST does not check, so a warning is never sent
twice. The figures are Cloudflare's analytics, not its billing records, and a day is reported the
morning after, because the daily allowances reset at 00:00 UTC. Where the Worker has a bucket, the
check also asks for the size of every bucket and for this month's operations; the account answered
that query on 2026-12-14. A failed query fails the whole check. The 20 MB file limit does not bound
storage, because there is no per-account quota, so the API refuses uploads above a limit for the
whole environment: 8 GB in PROD and 1 GB in TEST, which leaves 1 GB of the shared allowance for
uploads that pass the check at the same moment and for files whose record was never saved. As an
independent backstop, set a Cloudflare budget alert at the lowest amount on any account that has an
R2 subscription.

### Observed on the account

Seen on 2026-12-08 in the Cloudflare dashboard and through Wrangler 4.171.1.

- The account is on Workers Free. Its plan page lists 100,000 requests per day, 10 ms of CPU time
  per request, 50 subrequests per request, 100 Workers, and 5 Cron Triggers per account.
- `wrangler d1 create rent-hub-test --jurisdiction=eu` succeeded on the Free plan.
  `wrangler d1 info` reports jurisdiction `eu` and region `EEUR`.
- The D1 page shows allowances of 10 databases, 5 million rows read and 100,000 rows written per
  day, and 5 GB of storage, counted for the account.
- The account also holds two Workers and two D1 databases of another project of the owner. They
  count toward the same allowances.
- On 2026-12-13, after the owner added the R2 subscription, `wrangler r2 bucket create` with
  `--jurisdiction eu` succeeded for `rent-hub-files-test` and `rent-hub-files-prod`.
  `wrangler r2 bucket info` reports region `EEUR` for both, and neither has public access.
- On 2026-12-08, before R2 was subscribed, its sign-up page stated the same allowances and prices as
  above, that the payment card already on the account would be used, and that charges apply only
  above the monthly allowances.
- Two-factor authentication was not enabled on the account; sign-in is through Google. The owner
  enables it before PROD is provisioned.
- `wrangler deploy --env test` deployed both Workers from a developer machine. The website Worker
  accepts a variable although it has no script. A new deployment answered with status 404 for some
  seconds before serving, so deployment checks must retry.
- `wrangler deployments status --json` reports the live version's message, which the deployment
  records as the commit.
- `wrangler d1 create rent-hub-prod --jurisdiction=eu` also succeeded; the account now holds four of
  its ten D1 databases.

### Password hashing on the deployed Worker

Measured on the TEST API Worker on 2026-12-11 through `wrangler tail`, which reports each request's
CPU time, with synthetic `@example.test` accounts. The current code was deployed by hand with each
cost in turn.

- At 600,000 iterations every registration failed with an internal error after about 10 ms of CPU.
  Deployed Workers refuse PBKDF2 above 100,000 iterations; local workerd has no such limit, so the
  local tests had passed. Cloudflare's
  [workerd issue 1346](https://github.com/cloudflare/workerd/issues/1346) describes the cap.
- CPU per sign-in, which also reads the database: 20,000 iterations 8–17 ms, 30,000 10–18 ms, 50,000
  13–15 ms, 100,000 21–24 ms and 53 ms on a cold start. A request refused by the rate limit, with no
  hashing, used 2–8 ms.
- No request was stopped, although most used more than the 10 ms the Free plan states. Cloudflare
  evidently tolerates short overruns; this is not a documented guarantee. If sign-ins start failing
  with error 1102, lower `PASSWORD_ITERATIONS` or move to the paid plan.

The Worker refuses a `PASSWORD_ITERATIONS` above 100,000, and a password hashed at another cost is
re-hashed at the next sign-in, so the setting can be raised later without a migration.

### Uploads and downloads on the deployed Worker

Measured on the TEST API Worker on 2026-12-14 through `wrangler tail`, with a synthetic account and
random PDF content: three rounds of each size, all saved and downloaded unchanged. The total time is
what the sending computer saw.

| File  | CPU of an upload | Total time of an upload | CPU of a download | Total time of a download |
| ----- | ---------------- | ----------------------- | ----------------- | ------------------------ |
| 40 kB | 4–5 ms           | 0.7–0.8 s               | 3–4 ms            | 0.5–0.6 s                |
| 5 MB  | 28–34 ms         | 2.1 s                   | 3–4 ms            | 0.6–0.7 s                |
| 10 MB | 66–71 ms         | 3.2–3.7 s               | 2–4 ms            | 0.7–1.0 s                |
| 20 MB | 132–144 ms       | 5.6–6.2 s               | 4–11 ms           | 1.1–1.3 s                |

- The CPU of an upload grows with its size and is far above the 10 ms the Free plan states. No
  request was stopped, but as for password hashing that is not a documented guarantee.
- Most of it was the API reading the body in pieces: a 20 MB upload refused before the scan used
  93–105 ms. The API has since read a body of a declared size in one step, which took a third of the
  time in local workerd. Measured again on TEST the same day, an upload of 5 MB used 15–18 ms, 10 MB
  23–29 ms, and 20 MB 59–72 ms: about half, and still above 10 ms.
- The R2 usage query gave the exact size stored, up to about an hour late.
- If large uploads start failing with error 1102, lower the size limit or move to the paid plan.
- The first upload after the scanner had been idle took 19.1 s and succeeded; the API waits up to 90
  s for it.

### Not verified

- Whether an account without a payment card can enable R2, and how budget alerts behave on an
  account with only the R2 subscription.
- The memory an upload takes in a deployed Worker: `wrangler tail` does not report it. An upload is
  held whole, at most 20 MB, and the isolate has 128 MB.
- Every figure above against a real account's dashboard and invoice.
