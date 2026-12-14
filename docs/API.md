# API Specification

## Status and scope

This is the proposed HTTP contract for the first usable release. The initial workspace implements
`GET /api/v1/health`, returning `{"data":{"status":"ok"}}`, with a `404` error envelope for unknown
routes and a safe `500` envelope for unexpected failures. Business API endpoints and production
runtime deployment are not implemented. Routes and shared conventions below are design proposals to
guide implementation; they are not a claim that a public API is available. The local Node API also
implements the [authentication](#implemented-authentication-endpoints),
[account access](#implemented-account-access-endpoints),
[deleted-items and activity](#implemented-deleted-items-and-activity-endpoints), and
[preferences and account settings](#implemented-preferences-and-account-settings-endpoints)
endpoints listed below; the deployed Worker serves the same routes once its
[configuration](CONFIGURATION.md#test-and-prod-inventory) is complete. Without it, the Worker
answers the health check and `503 SERVICE_UNAVAILABLE` on every other route. The remaining
conventions, such as pagination and `If-Match` versions, are decided but not implemented. Finalize
field-level schemas and the open decisions at the end of this document with each feature before
release.

The API serves the modules in [Product Requirements](PRODUCT.md). It uses the native Web `Request`
and `Response` APIs and has no HTTP framework, as specified in [Architecture](ARCHITECTURE.md).

## Contract rules

### Base URL and representation

- Prefix application routes with `/api/v1`.
- Use HTTPS outside local development.
- Send and receive JSON as `application/json`, except document upload and download bodies.
- Use UTF-8. Reject malformed JSON and unsupported media types with the standard error format.
- Do not expose database rows or provider-specific details as public response types.
- Use explicit request and response DTOs. Reject unknown request fields rather than silently
  ignoring them.
- Use ISO 8601 date-time strings in UTC for instants. Use `YYYY-MM-DD` for calendar dates that do
  not represent an instant. Format dates, times, and amounts for `pt-PT` only at the presentation
  boundary.
- Represent monetary amounts as integer minor units with an ISO 4217 currency code (initially EUR);
  never use floating-point amounts in the contract.

### Success and error responses

Return a consistent success envelope:

```json
{
  "data": {}
}
```

List responses use `data` as an array and include pagination metadata:

```json
{
  "data": [],
  "page": {
    "nextCursor": null
  }
}
```

Errors use a stable machine-readable code and a safe message. `details` is optional and may contain
field validation errors, but must not contain secrets or internal stack traces.

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "The request is invalid.",
    "details": {},
    "requestId": "..."
  }
}
```

Use the HTTP status that best describes the failure and keep error codes stable. At minimum,
support:

| Status | Meaning                                                                                     |
| ------ | ------------------------------------------------------------------------------------------- |
| `400`  | Malformed request or invalid query parameters                                               |
| `401`  | Missing, invalid, expired, or revoked authentication                                        |
| `403`  | Authenticated user lacks the required area permission or owner authority                    |
| `404`  | Resource does not exist or is not visible in the selected account                           |
| `409`  | Conflict with current state or a business invariant, including conflicting signed contracts |
| `412`  | The `If-Match` version is not the current version of the resource                           |
| `413`  | Request or uploaded file exceeds the configured limit                                       |
| `415`  | Unsupported content type                                                                    |
| `422`  | Well-formed input that fails field or business validation                                   |
| `428`  | A change was sent without the required `If-Match` header                                    |
| `429`  | Rate limit exceeded; includes a `Retry-After` header in seconds                             |
| `500`  | Unexpected server failure, with no internal details in the response                         |

Validation errors should identify the relevant input field where safe. Never return credentials,
token values, private storage keys, or another account's data in an error.

Error rules:

- Every response carries an `X-Request-Id` header with an identifier generated for that request.
  Error bodies repeat it as `requestId`, and the same value is logged.
- `message` is a fixed English sentence for developers. The web app chooses localized text from
  `code`, never from `message`.
- A `422` response uses the code `VALIDATION_FAILED` and lists each problem in `details.fields` as
  `{ "field": "email", "code": "REQUIRED" }`. Field codes are stable. Submitted values are never
  echoed back.
- Shared codes: `MALFORMED_REQUEST` (400), `UNAUTHENTICATED` (401), `INVALID_CREDENTIALS` (401),
  `FORBIDDEN` (403), `EMAIL_NOT_VERIFIED` (403), `ORIGIN_NOT_ALLOWED` (403), `NOT_FOUND` (404),
  `CONFLICT` (409), `VERSION_MISMATCH` (412), `PAYLOAD_TOO_LARGE` (413), `UNSUPPORTED_MEDIA_TYPE`
  (415), `VALIDATION_FAILED` (422), `VERSION_REQUIRED` (428), `RATE_LIMITED` (429), `INTERNAL_ERROR`
  (500), and `SERVICE_UNAVAILABLE` (503, a Worker whose configuration is missing or invalid).
  Features add specific codes for their own conflicts.

### Identifiers and input validation

- The API creates every identifier with `crypto.randomUUID()`. Clients treat identifiers as opaque
  text and never create them.
- At the boundary an identifier must be 1 to 64 characters from `A-Z`, `a-z`, `0-9`, `_`, and `-`.
  Anything else returns `400`. A well-formed identifier that matches nothing visible returns `404`.
- JSON request bodies are limited to 64 KB; larger bodies return `413`.
- Text is trimmed before validation. An email address is limited to 254 characters and is compared
  in trimmed, lower-case form; that form is unique per user.
- A password must have 12 to 128 characters. There are no composition rules.

### Concurrent changes and retries

- Every changeable resource has an integer `version` that increases with each change. Responses for
  a single resource include it in the body and as an `ETag` header.
- `PATCH` and `DELETE` on a business record must send that version in `If-Match`. A missing header
  returns `428`; a stale version returns `412` and changes nothing, so one user's edit cannot
  silently overwrite another's.
- The authentication and account-access endpoints need no idempotency key: unique email addresses,
  one pending invitation per address, and single-use challenges make a repeated request safe.
- Endpoints that create financial records must define an `Idempotency-Key` header with their
  feature, so a retried request cannot record money twice. Rent receipts and reductions define it;
  see [repeated requests](#implemented-rent-endpoints).

### Authentication, account context, and authorization

- Authentication routes are not account-scoped. All other business routes include
  `/accounts/{accountId}` in the path so account context is explicit on every operation.
- Authenticate every protected request with the session cookie described in [Sessions](#sessions).
  The API accepts no bearer token and has no token-refresh endpoint.
- The API is reached under `/api` on the same host as the website, so the browser treats both as one
  origin. The API sends no cross-origin (CORS) permission headers.
- Verify account membership on every account-scoped request. A client-supplied account ID is a
  selector, not proof of access.
- Enforce authorization in the API, independent of UI visibility. Apply the built-in No access,
  Viewer, and Editor levels separately for each application area.
- Reads require Viewer or Editor access to the relevant area. Creates, updates, deletes, and
  restores require Editor access. Only the account owner may manage members, invitations, and
  account-level access.
- Do not let a user gain access by changing a resource ID, parent ID, account ID, or document
  association.
- Return `404` for resources outside the caller's account to reduce cross-account resource
  enumeration. Use `403` when the resource is in the account but the user lacks the required
  permission.

### Sessions

The security design and its reasons are in [Security](SECURITY.md#sessions). The contract:

- A successful login sets the cookie `__Host-rent_hub_session` with `HttpOnly`, `Secure`,
  `SameSite=Strict`, and `Path=/`. Its value is a random secret that means nothing to the client.
  Scripts cannot read it.
- A session ends 24 hours after its last use or 7 days after login, whichever comes first. An ended,
  revoked, or unknown session returns `401 UNAUTHENTICATED` and clears the cookie.
- Every request that is not `GET` or `HEAD` must carry an `Origin` header equal to the application's
  own origin; otherwise it returns `403 ORIGIN_NOT_ALLOWED`. `GET` and `HEAD` never change state.
- Login requires a verified email address. With a correct password and an unverified address, login
  returns `403 EMAIL_NOT_VERIFIED` and no session. A wrong password and an unknown address both
  return `401 INVALID_CREDENTIALS`.
- Changing or resetting a password ends every session of that user. Authenticated responses are sent
  with `Cache-Control: no-store`.
- Ownership transfer, account closure, and password change require the current password in the
  request, even with a valid session.

### Challenges and safe responses

A challenge is a single-use secret sent by email as a link to a web page; the page posts it to the
API.

| Challenge          | Valid for  | Notes                                                                                        |
| ------------------ | ---------- | -------------------------------------------------------------------------------------------- |
| Email verification | 24 hours   | A new one replaces the previous one.                                                         |
| Password reset     | 30 minutes | A new one replaces the previous one. Success ends all sessions and does not log the user in. |
| Invitation         | 7 days     | Resending replaces it and restarts the 7 days.                                               |
| Ownership transfer | 7 days     | One pending transfer per account.                                                            |

- `POST /auth/register`, `POST /auth/email-verification/resend`, and
  `POST /auth/password-reset/request` always answer `202` with the same body, whether or not the
  address is registered. Registering an address that already has a user sends that address a notice
  instead of creating anything.
- A confirm endpoint answers `400 CHALLENGE_INVALID` for an unknown, expired, replaced, or already
  used challenge, without saying which.
- A user who has not verified within 7 days is removed together with the empty account created at
  registration.

### Rate limits

A limited request returns `429 RATE_LIMITED` with `Retry-After`. Limits per address apply whether or
not the address is registered, so they reveal nothing.

| Endpoint                                            | Limit                                                                                                                                                   |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /auth/login`                                  | 5 failures per address per 15 minutes, and 20 attempts per client IP per 15 minutes                                                                     |
| `POST /auth/register`                               | 5 per client IP per hour                                                                                                                                |
| Verification resend and password-reset request      | 1 per address per minute and 5 per address per day; 10 per client IP per hour. Requests over the per-address limit still answer `202` and send nothing. |
| Challenge confirm endpoints                         | 10 per client IP per 15 minutes                                                                                                                         |
| `POST /accounts/{accountId}/invitations` and resend | 20 invitations per account per day; 3 resends per invitation per day                                                                                    |

Signed-in business endpoints have no application rate limit in the first release. Limits are counted
in fixed windows in the database, so a window starts on the clock boundary and not at the first
request.

### Lists, filtering, and resource lifecycle

- List endpoints accept `limit` and an opaque `cursor`. The default page size is 25 and the maximum
  is 100; other values, and a cursor the API did not issue, return `400`. `page.nextCursor` is
  `null` on the last page. Lists do not return a total count.
- Filters and sort fields must be explicitly allow-listed per endpoint. Do not accept arbitrary
  SQL-like expressions or silently ignore invalid filters.
- Sort order must be deterministic, including a unique tie-breaker, so clients can page reliably.
- Business-record deletion is a soft delete. Deleted records are excluded from normal reads and
  lists and remain recoverable for 30 days.
- `GET /accounts/{accountId}/deleted-items` lists deleted records in the selected account for which
  the caller has at least Viewer access to the relevant application area.
  `POST /accounts/{accountId}/deleted-items/{resourceType}/{resourceId}/restore` restores an
  eligible record before its recovery period expires and requires Editor access to its application
  area. Both operations require account membership and must not expose records from other accounts.
  Expired records cannot be restored; permanent cleanup is an internal scheduled operation, not a
  public endpoint.
- Child records, attached documents, and activity history must follow the deletion and restoration
  rules in [Database Model](DATABASE.md#implemented-data-lifecycle-slice). Define the blocking and
  cascade behavior for each resource before implementing its delete operation.

## Proposed endpoint inventory

All paths below are relative to `/api/v1`. Unless an operation is explicitly public, it requires
authentication. The account-scoped authorization rules above apply to all `/accounts/{accountId}`
routes. `{id}` placeholders are opaque identifiers; their concrete format is not part of this
contract.

### Authentication and account access

| Method and path                                                | Purpose                                                                                                | Access                          |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------- |
| `POST /auth/register`                                          | Register a user and create their owner account; initiate email verification                            | Public                          |
| `POST /auth/email-verification/confirm`                        | Confirm an email verification challenge                                                                | Public                          |
| `POST /auth/email-verification/resend`                         | Resend verification without disclosing whether an address is registered                                | Public                          |
| `POST /auth/login`                                             | Authenticate a verified user                                                                           | Public                          |
| `POST /auth/logout`                                            | End the current session and clear its cookie                                                           | Authenticated                   |
| `POST /auth/logout-all`                                        | End every session of the current user                                                                  | Authenticated                   |
| `POST /auth/password-change`                                   | Set a new password using the current one; ends all sessions                                            | Authenticated                   |
| `POST /auth/password-reset/request`                            | Start password recovery; response must not disclose account existence                                  | Public                          |
| `POST /auth/password-reset/confirm`                            | Set a new password using a valid recovery challenge                                                    | Public                          |
| `GET /me`                                                      | Return the authenticated user's profile and account memberships                                        | Authenticated                   |
| `GET /accounts`                                                | List accounts the authenticated user belongs to                                                        | Authenticated                   |
| `POST /invitations/accept`                                     | Accept an invitation using its challenge; follow the normal authentication and email-verification flow | Authenticated                   |
| `GET /accounts/{accountId}/members`                            | List account members and their per-area access                                                         | Owner                           |
| `POST /accounts/{accountId}/invitations`                       | Invite a user and set initial per-area access                                                          | Owner                           |
| `POST /accounts/{accountId}/invitations/{invitationId}/resend` | Resend a pending invitation                                                                            | Owner                           |
| `DELETE /accounts/{accountId}/invitations/{invitationId}`      | Revoke a pending invitation                                                                            | Owner                           |
| `PATCH /accounts/{accountId}/members/{userId}`                 | Change a member's per-area access                                                                      | Owner                           |
| `DELETE /accounts/{accountId}/members/{userId}`                | Remove a member from the account; a member may remove themselves; the owner cannot be removed          | Owner, or the member themselves |
| `POST /accounts/{accountId}/ownership-transfer`                | Offer ownership to an existing member; requires the owner's password                                   | Owner                           |
| `DELETE /accounts/{accountId}/ownership-transfer`              | Cancel a pending offer                                                                                 | Owner                           |
| `POST /accounts/{accountId}/ownership-transfer/accept`         | Accept the offer; requires the member's password                                                       | The offered member              |
| `POST /accounts/{accountId}/closure`                           | Close the account; requires the owner's password                                                       | Owner                           |
| `DELETE /accounts/{accountId}/closure`                         | Reopen a closed account within 30 days                                                                 | Owner                           |

#### Implemented authentication endpoints

These run in the local Node API and are tested in SQLite, local D1, and workerd. The
[account access endpoints](#implemented-account-access-endpoints) follow. Ownership transfer and
account closure are not implemented.

| Method and path                         | Request body                     | Success                                                                                                     |
| --------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `POST /auth/register`                   | `email`, `password`              | `202` with `{"data":{"status":"accepted"}}`                                                                 |
| `POST /auth/email-verification/confirm` | `token`                          | `204`                                                                                                       |
| `POST /auth/email-verification/resend`  | `email`                          | `202`, same body as registration                                                                            |
| `POST /auth/login`                      | `email`, `password`              | `200` with `{"data":{"user":{"id","email"}}}` and the session cookie                                        |
| `POST /auth/logout`                     | none                             | `204`, clears the cookie                                                                                    |
| `POST /auth/logout-all`                 | none                             | `204`, clears the cookie                                                                                    |
| `POST /auth/password-change`            | `currentPassword`, `newPassword` | `204`, clears the cookie; a wrong current password returns `422` for the field `currentPassword`            |
| `POST /auth/password-reset/request`     | `email`                          | `202`, same body as registration                                                                            |
| `POST /auth/password-reset/confirm`     | `token`, `password`              | `204`; also marks the address verified, because the link proves control of it                               |
| `GET /me`                               | none                             | `200` with the user's `id`, `email`, and `accounts` as `{"id","role"}`, where `role` is `owner` or `member` |

Differences from the decided contract that remain open:

- Registration also counts toward the per-address email limits, so repeated registrations cannot
  flood an address.
- Users who never verify are not yet removed after 7 days; there is no scheduled job.
- A password reset sends no confirmation notice; a password change does.

#### Implemented account access endpoints

These run in the local Node API and are tested in SQLite and local D1. Every one requires a session;
changes also require the application origin.

| Method and path                                                | Request body                    | Success                                                                      |
| -------------------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------- |
| `GET /accounts`                                                | none                            | `200` with each account's `id`, `name`, `role`, and `access`                 |
| `GET /accounts/{accountId}/access`                             | none                            | `200` with the caller's `role` and `access` in that account                  |
| `GET /accounts/{accountId}/members`                            | none                            | `200` with each member's `userId`, `email`, `role`, `access`, and `joinedAt` |
| `PATCH /accounts/{accountId}/members/{userId}`                 | `access` with one or more areas | `200` with the updated member                                                |
| `DELETE /accounts/{accountId}/members/{userId}`                | none                            | `204`                                                                        |
| `GET /accounts/{accountId}/invitations`                        | none                            | `200` with pending invitations, each with `expired`                          |
| `POST /accounts/{accountId}/invitations`                       | `email`, optional `access`      | `201` with the invitation, including the full `access` it grants             |
| `POST /accounts/{accountId}/invitations/{invitationId}/resend` | none                            | `200` with the invitation and its new expiry                                 |
| `DELETE /accounts/{accountId}/invitations/{invitationId}`      | none                            | `204`                                                                        |
| `POST /invitations/accept`                                     | `token`                         | `200` with `{"data":{"accountId"}}`                                          |

- `access` is an object with one level per application area: `properties`, `tenants`, `contracts`,
  `payments`, `expenses`, `maintenance`, `documents`, `notifications`, and `activity`. Levels are
  `no_access`, `viewer`, and `editor`. Responses always list every area.
- An invitation grants `viewer` in every area the request does not mention. The response shows the
  resulting access so the owner sees what the invited person will be able to read; the web app must
  state this before sending.
- A member has `no_access` to any area with no recorded level. The owner always has `editor`
  everywhere.
- The caller must be a member of the account, otherwise the answer is `404`. A member who is not the
  owner gets `403` on owner-only operations. Changing or removing the owner returns
  `409 OWNER_CANNOT_CHANGE`.
- An expired invitation stays listed until it is revoked or the address is invited again, which
  replaces it.
- Lists return every item with `page.nextCursor` set to `null`; `limit` and `cursor` are implemented
  only for the [activity list](#implemented-deleted-items-and-activity-endpoints). Accounts the
  caller owns and the owner of an account are listed first.
- The two extra read endpoints, `GET .../access` and `GET .../invitations`, were added to the
  proposed inventory because the web app needs them.

Registration creates an account owned by the registering user. An unverified user cannot use
business endpoints. Invitations default to Viewer for every business area, adjustable by the owner;
member administration remains owner-only and document access retains associated-record checks.
Invitation acceptance never bypasses registration, verification, or login requirements.

Invitations:

- An account has at most one pending invitation per email address. Inviting the same address again
  returns `409 INVITATION_PENDING`; the owner resends instead. Inviting a current member returns
  `409 ALREADY_MEMBER`, and inviting oneself returns `422`.
- The response is the same whether or not the address already has a Rent Hub user.
- Only a signed-in, verified user whose own address matches the invited address can accept. Another
  user holding the link gets `403 INVITATION_EMAIL_MISMATCH`, which does not reveal the invited
  address.
- The member receives the per-area access stored on the invitation when it is accepted. A revoked or
  expired invitation cannot be accepted. There is no decline endpoint; an ignored invitation
  expires.

Ownership and closure:

- An account always has exactly one owner. The owner has Editor access everywhere, and that access
  cannot be reduced.
- The owner cannot be removed and cannot leave. To stop being the owner, they transfer ownership or
  close the account.
- A transfer is offered to an existing verified member and takes effect only when that member
  accepts within 7 days. The change is atomic: the member becomes the owner and the previous owner
  stays as a member with Editor access in every area. Both are told by email.
- Closing an account immediately ends all members' access and revokes pending invitations and
  transfer offers. `GET /accounts` still lists it for the owner as closed, with the date it will be
  purged. The owner can reopen it for 30 days; after that the account, its records, and its
  documents are permanently removed.
- Deleting a user profile is not defined here; it depends on the personal-data erasure process still
  to be reviewed.

### Dashboard and portfolio

| Method and path                       | Purpose                                                                                                                         | Access                        |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `GET /accounts/{accountId}/dashboard` | Return property and active-contract summaries, upcoming and overdue payments, recent activity, maintenance, and important dates | Viewer for each included area |

The dashboard response must be permission-aware: omit data from areas the member cannot access and
do not infer or reveal their records through aggregate counts. Upcoming rent uses the 90-day
signed-commitment prediction described in [Product Requirements](PRODUCT.md#dashboard-prediction),
clearly distinguishing estimates from recorded payments without creating entries. Exclude
recoverably deleted and suppressed rent periods and warn that the forecast may be incomplete without
revealing inaccessible records. Define other aggregation windows and behavior when the user has
access to only some areas with the dashboard feature.

#### Implemented dashboard endpoint

`GET /accounts/{accountId}/dashboard` is implemented and tested in SQLite. It takes no parameters;
any other parameter returns `400 MALFORMED_REQUEST`. Every member can open it and a non-member gets
`404`. It is worked out from the records each time it is read; nothing about it is stored, and no
rent entry is created. The website page is described in
[UI Design](UI-DESIGN.md#implemented-dashboard-page).

- **Sections and access.** Each section is `null` for a member who cannot read the areas it comes
  from, so nothing hints at hidden records: `properties` needs Properties and Contracts, `overdue`,
  `overdueTotal`, and `forecast` need Payments, `dates` needs Contracts, Payments, or Maintenance,
  `maintenance` needs Maintenance, and `activity` needs Activity. Property and room names are `null`
  without access to Properties.
- **Windows.** `today` is the calendar day in `Europe/Lisbon`. The forecast covers 90 days and the
  dates 30 days, today included; `activity` has the latest 5 entries the member may see. Overdue
  rent and open maintenance are listed whole.
- **Properties.** Each active property with `activeContracts` (signed contracts running today, an
  early end applied), `wholeRented` when one of them is for the whole property, `roomsRented` (rooms
  with a running contract) out of `roomCount`, and `renewalsPending` (running contracts whose
  renewal is undecided and whose scheduled end is within 90 days). A rented room does not make the
  other rooms rented.
- **Overdue rent.** The same entries as the [payment report](#implemented-report-endpoints), oldest
  due date first, with `overdueTotal`.
- **Forecast.** `forecast` is labelled a prediction. For signed contracts in their confirmed
  periods, `entries` lists the recorded rent due in the window that is still owed
  (`estimated: false`, the remaining amount) and the periods the stored rent schedule would set
  where no recorded, deleted, or suppressed entry holds the days (`estimated: true`, the scheduled
  amount with applied rent changes), soonest first, with `recordedTotal`, `estimatedTotal`, and
  `total`. Drafts, cancelled contracts, and unconfirmed renewals are left out. `incomplete` is
  `true` when a deleted or suppressed rent period lies in the window, because it is neither counted
  nor estimated. `unscheduled` names each signed contract in the window that has neither a rent
  schedule nor recorded rent due in the window.
- **Dates.** The [calendar events](#implemented-notification-and-calendar-endpoints) of the next 30
  days except rent due, which is in the forecast.
- **Maintenance.** Open and in-progress work with its title, status, property, reported date, and
  planned date; planned work first by date, then the rest by reported date.

### Properties and tenants

| Method and path                                              | Purpose                                                | Access     |
| ------------------------------------------------------------ | ------------------------------------------------------ | ---------- |
| `GET /accounts/{accountId}/properties`                       | List properties                                        | Properties |
| `POST /accounts/{accountId}/properties`                      | Create a property                                      | Properties |
| `GET /accounts/{accountId}/properties/{propertyId}`          | Get property details and permitted related summaries   | Properties |
| `PATCH /accounts/{accountId}/properties/{propertyId}`        | Update a property                                      | Properties |
| `DELETE /accounts/{accountId}/properties/{propertyId}`       | Soft-delete a property                                 | Properties |
| `GET /accounts/{accountId}/properties/{propertyId}/tenants`  | List tenants associated with the property              | Tenants    |
| `POST /accounts/{accountId}/properties/{propertyId}/tenants` | Create tenant information associated with the property | Tenants    |
| `GET /accounts/{accountId}/tenants/{tenantId}`               | Get tenant details                                     | Tenants    |
| `PATCH /accounts/{accountId}/tenants/{tenantId}`             | Update tenant details                                  | Tenants    |
| `DELETE /accounts/{accountId}/tenants/{tenantId}`            | Soft-delete tenant information                         | Tenants    |

Property and tenant payloads must follow the required and optional fields in
[Product Requirements](PRODUCT.md#rental-spaces-and-contracts). Support landlord-named rooms
belonging to a property and using its address; room routes and schemas remain to be designed. Tenant
records represent contract signers, not other household occupants, and can be reused across
properties within the same account. Define the existing-tenant association route and its
authorization, exact schemas, and detailed validation with those features.

Implement the property, room, and signer archive/delete restrictions in
[Product Requirements](PRODUCT.md#archiving-and-retained-history); do not treat archive as a 30-day
soft delete.

#### Implemented property, room, and tenant endpoints

These run in the local Node API and are tested in SQLite. Every one requires a session; changes also
require the application origin. Paths are relative to `/accounts/{accountId}`.

| Method and path                                                         | Request body                              | Success                                           | Access needed                          |
| ----------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------- | -------------------------------------- |
| `GET /properties`                                                       | none                                      | `200` with the active properties                  | Properties: Viewer                     |
| `POST /properties`                                                      | property fields                           | `201` with the property and its rooms             | Properties: Editor                     |
| `GET /properties/{propertyId}`                                          | none                                      | `200` with the property and its rooms             | Properties: Viewer                     |
| `PATCH /properties/{propertyId}`                                        | one or more property fields               | `200` with the property after the change          | Properties: Editor                     |
| `DELETE /properties/{propertyId}`                                       | none                                      | `204`                                             | Properties: Editor                     |
| `POST /properties/{propertyId}/archive` and `/unarchive`                | none                                      | `200` with the property                           | Properties: Editor                     |
| `POST /properties/{propertyId}/rooms`                                   | `name`                                    | `201` with the room                               | Properties: Editor                     |
| `PATCH /properties/{propertyId}/rooms/{roomId}`                         | `name`                                    | `200` with the room                               | Properties: Editor                     |
| `DELETE /properties/{propertyId}/rooms/{roomId}`                        | none                                      | `204`                                             | Properties: Editor                     |
| `POST /properties/{propertyId}/rooms/{roomId}/archive` and `/unarchive` | none                                      | `200` with the room                               | Properties: Editor                     |
| `GET /properties/{propertyId}/tenants`                                  | none                                      | `200` with the tenants linked to the property     | Properties: Viewer and Tenants: Viewer |
| `POST /properties/{propertyId}/tenants`                                 | `tenantId`, or the fields of a new tenant | `201` with the tenant, now linked to the property | Properties: Viewer and Tenants: Editor |
| `DELETE /properties/{propertyId}/tenants/{tenantId}`                    | none                                      | `204`; the tenant itself is kept                  | Properties: Viewer and Tenants: Editor |
| `GET /tenants`                                                          | none                                      | `200` with the active tenants                     | Tenants: Viewer                        |
| `POST /tenants`                                                         | tenant fields                             | `201` with the tenant                             | Tenants: Editor                        |
| `GET /tenants/{tenantId}`                                               | none                                      | `200` with the tenant                             | Tenants: Viewer                        |
| `PATCH /tenants/{tenantId}`                                             | one or more tenant fields                 | `200` with the tenant after the change            | Tenants: Editor                        |
| `DELETE /tenants/{tenantId}`                                            | none                                      | `204`                                             | Tenants: Editor                        |
| `POST /tenants/{tenantId}/archive` and `/unarchive`                     | none                                      | `200` with the tenant                             | Tenants: Editor                        |

- **Property fields.** `name` (up to 100 characters), `address` (200), `postalCode` in the
  `1234-567` format, and `locality` (100) are required. `buildingNumber` (20), `floorDoor` (40),
  `type`, `bedrooms` (whole number from 0 to 99), `areaSquareMeters` (above 0, at most 100000), and
  `notes` (2000) are optional. `type` is `apartment`, `house`, `commercial`, `garage`, `land`, or
  `other`.
- **Tenant fields.** `name` (up to 150 characters) is required. `email`, `phone` (6 to 20 digits and
  spaces, with an optional leading `+`), and `nif` (nine digits with a valid control digit) are
  optional.
- **Text and empty values.** Text is trimmed. An optional field sent as `null` or as empty text is
  cleared. A change sends only the fields to change; a required field cannot be cleared.
- **Validation.** A missing required field, an invalid value, an unknown field, or an empty change
  returns `422` naming every field, and nothing is saved.
- **Lists.** `GET /properties` and `GET /tenants` return active records ordered by name.
  `?archived=true` returns the archived ones instead. Any other query parameter returns `400`. The
  lists are not paged yet; `page.nextCursor` is always `null`.
- **Property response.** A property carries `rooms` (active and archived, each with `archivedAt`)
  and `roomCount` (active rooms). It carries no tenant information, so a member without the Tenants
  area learns nothing about tenants from it.
- **Add Tenant.** `POST /properties/{propertyId}/tenants` either links an existing tenant of the
  same account (`tenantId` alone) or creates a tenant and links it in one step. Linking a tenant
  that is already linked succeeds without a second link. A tenant of another account returns `404`.
- **Rooms.** A second room with the same name in a property, ignoring letter case, returns
  `409 ROOM_NAME_TAKEN`.
- **Archive.** An archived property, room, or tenant is read-only: every change, including deletion
  and adding rooms or tenants to an archived property, returns `409 ARCHIVED` until `/unarchive`.
  Archiving what is already archived, or restoring what is active, returns the record unchanged.
- **Blocks.** `409 ACTIVE_COMMITMENTS` stops archiving and deleting, `409 RETAINED_HISTORY` and
  `409 DOCUMENTS_ATTACHED` stop deleting. Contracts supply the first two, and the expenses and
  maintenance records of a property also give `RETAINED_HISTORY`; see the
  [contract endpoints](#implemented-contract-endpoints), the
  [expense endpoints](#implemented-expense-endpoints), and the
  [maintenance endpoints](#implemented-maintenance-endpoints). Documents supply the third; see the
  [document endpoints](#implemented-document-endpoints).
- **Deletion and recovery.** A deleted property, room, or tenant appears in `GET /deleted-items`
  with the resource type `property`, `room`, or `tenant` and is restored there within 30 days.
- **Not found and forbidden.** A record of another account, a deleted record, and a room addressed
  through another property return `404`. A member without the needed access level gets `403`.

### Contracts

| Method and path                                                          | Purpose                                                                    | Access                |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------- | --------------------- |
| `GET /accounts/{accountId}/contracts`                                    | List contracts; support property and status filters                        | Contracts             |
| `POST /accounts/{accountId}/contracts`                                   | Create a contract and associate it with a property and one or more tenants | Contracts             |
| `GET /accounts/{accountId}/contracts/{contractId}`                       | Get contract details                                                       | Contracts             |
| `PATCH /accounts/{accountId}/contracts/{contractId}`                     | Update contract details                                                    | Contracts             |
| `DELETE /accounts/{accountId}/contracts/{contractId}`                    | Soft-delete a contract                                                     | Contracts             |
| `PUT /accounts/{accountId}/contracts/{contractId}/tenants/{tenantId}`    | Associate a tenant with the contract                                       | Contracts and Tenants |
| `DELETE /accounts/{accountId}/contracts/{contractId}/tenants/{tenantId}` | Remove a tenant association                                                | Contracts and Tenants |

Preserve historical contracts and apply the inclusive signed-contract and pending-renewal conflict
rules in [Product Requirements](PRODUCT.md#rental-spaces-and-contracts). Signing is a manual status
change, not electronic signing. Validate that the property, selected room, and every signer belong
to the same account. The table above was the proposal; the implemented endpoints below replace the
two per-tenant routes with a `tenantIds` field, so a contract and its signers change in one step.

#### Implemented contract endpoints

These run in the local Node API and are tested in SQLite. Every one requires a session; changes also
require the application origin. Paths are relative to `/accounts/{accountId}`. "Contracts: Editor"
is needed for every change and "Contracts: Viewer" for reading.

| Method and path                                  | Request body                                  | Success                                      |
| ------------------------------------------------ | --------------------------------------------- | -------------------------------------------- |
| `GET /contracts`                                 | none                                          | `200` with the contracts, newest start first |
| `POST /contracts`                                | contract fields                               | `201` with the draft                         |
| `GET /contracts/{contractId}`                    | none                                          | `200` with the contract                      |
| `PATCH /contracts/{contractId}`                  | one or more contract fields                   | `200` with the contract after the change     |
| `DELETE /contracts/{contractId}`                 | none                                          | `204`                                        |
| `POST /contracts/{contractId}/sign`              | none                                          | `200` with the signed contract               |
| `POST /contracts/{contractId}/return-to-draft`   | none                                          | `200` with the draft                         |
| `POST /contracts/{contractId}/cancel`            | none                                          | `200` with the cancelled contract            |
| `PUT /contracts/{contractId}/early-end`          | `date`                                        | `200` with the contract                      |
| `DELETE /contracts/{contractId}/early-end`       | none                                          | `200` with the contract                      |
| `POST /contracts/{contractId}/renewals`          | optional `renewalMonths` and `noticeDeadline` | `201` with the contract and its new period   |
| `DELETE /contracts/{contractId}/renewals/latest` | none                                          | `200` with the contract                      |
| `PUT /contracts/{contractId}/non-renewal`        | `noticeSentDate`, `intendedEndDate`           | `200` with the contract                      |
| `DELETE /contracts/{contractId}/non-renewal`     | none                                          | `200` with the contract                      |

- **Contract fields.** `propertyId`, `startDate`, `endDate`, and `tenantIds` (1 to 20 different
  tenants) are required. `roomId` (a room of that property; `null` means the whole property),
  `otherAdults` and `children` (whole numbers from 0 to 99; `null` means unknown), `pets` (`yes`,
  `no`, or `unknown`, the default), `rentAmount` with `rentFrequency` (`weekly`, `monthly`,
  `quarterly`, `semiannual`, or `yearly`; both or neither), `depositAmount`, `renewalMonths` (1 to
  120), `noticeDeadline`, and `noticeReminderDays` are optional.
- **Dates and amounts.** A date is a calendar day written `YYYY-MM-DD`, and both ends of a period
  are inclusive. Amounts are whole euro cents from 1 to 100000000; the response carries
  `currency: "EUR"`. The rent and deposit are information only: nothing is scheduled or charged from
  them.
- **Access to related areas.** Choosing a property or room also needs Properties: Viewer, and
  choosing signers needs Tenants: Viewer. In a response, `property.name` and `room.name` are `null`
  without Properties: Viewer, and each signer's `name` is `null` without Tenants: Viewer.
- **Lists.** `?propertyId=` and `?status=` filter the list. Any other parameter, or an unknown
  status, returns `400`. The list is not paged yet.
- **Status.** `draft`, `signed`, `ended`, `ended_early`, or `cancelled`. `ended` and `ended_early`
  are not stored: a signed contract shows as `ended` from the day after `currentEndDate`, and as
  `ended_early` from the day after `earlyEndDate`. "Today" is the calendar day in `Europe/Lisbon`.
- **Drafts.** A new contract is a draft. A draft reserves no dates and every field can change. The
  signers of a contract are also linked to its property, so they appear in
  `GET /properties/{propertyId}/tenants`.
- **Signing.** `/sign` marks a draft as signed. It returns `409 CONTRACT_CONFLICT` when another
  signed contract of the same property holds the same space on any of the days: two contracts for
  the same room conflict, a contract for the whole property conflicts with a contract for any of its
  rooms, and contracts for different rooms do not. `error.details.conflicts` lists each conflicting
  contract with `contractId`, `roomId`, `startDate`, `endDate` (the last day it holds the space),
  and `pendingRenewal`.
- **Notice reminders.** `noticeReminderDays` lists the days before `noticeDeadline` on which members
  are reminded: up to five different whole numbers from 1 to 365, answered largest first. A new
  contract without it gets `[60, 30, 7]`, and `[]` turns the reminders off. The response adds
  `noticeReminders`, one entry per reminder with its `date`, `daysBefore`, and `passed`, earliest
  first and empty without a deadline. `passed` is `true` for a reminder whose day is before today,
  so a page can warn at once when a deadline is entered late. The days are kept when a renewal is
  confirmed. Nothing here calculates the legal deadline; the landlord enters it.
- **Signed contracts are locked.** While signed, `PATCH` accepts only `otherAdults`, `children`,
  `pets`, `renewalMonths`, `noticeDeadline`, and `noticeReminderDays`; any other field returns
  `409 CONTRACT_SIGNED`. To correct the dates, the space, the signers, or the amounts, use
  `/return-to-draft`, change the draft, and sign again. `/return-to-draft` returns
  `409 CONTRACT_HAS_EVENTS` while the contract has an early end, a non-renewal, or a confirmed
  renewal; undo those first.
- **Cancelling.** `/cancel` applies to a draft and to a signed contract whose start date is still in
  the future. From its first day a signed contract returns `409 CONTRACT_STARTED`; record an early
  end instead. A cancelled contract cannot be changed or signed (`409 CONTRACT_STATE`).
- **Early end.** `PUT /early-end` records the actual last day, from the start date up to the day
  before the scheduled end. The signed dates are kept; the space is free from the next day.
  `DELETE /early-end` removes it.
- **Renewals.** A signed contract with `renewalMonths` has `renewal.state: "upcoming"` and a
  `renewal.proposed` period that starts the day after `currentEndDate` and lasts that many months.
  The proposed period holds the space like a signed contract until it is resolved. `POST /renewals`
  confirms it: the period is added to `periods`, `currentEndDate` moves to its end, `endDate` keeps
  the originally signed date, and the following period is proposed. The request may set the
  `renewalMonths` and `noticeDeadline` of that following renewal; `renewalMonths: null` means no
  further renewal. `DELETE /renewals/latest` undoes the last confirmation.
- **Non-renewal.** `PUT /non-renewal` records the day the notice was sent and the intended end date,
  which must lie within the contract. The state becomes `non_renewal_recorded` and the proposed
  period stops holding the space. `DELETE /non-renewal` withdraws it. Recording does not send a
  notice or check its legal validity, and no document can be attached yet.
- **Conflicts on every change that takes more days.** Removing an early end, moving it later,
  withdrawing a non-renewal, undoing a renewal, confirming a renewal, and setting `renewalMonths` on
  a signed contract all return `409 CONTRACT_CONFLICT` when the days they would take are held by
  another signed contract. Without a pending renewal these actions return `409 NO_PENDING_RENEWAL`.
- **Simultaneous changes.** Each change is applied in one atomic batch, only if the contract still
  has the version that was read and no conflicting signed contract exists at that moment. Of two
  members signing overlapping contracts at once, one gets `409 CONTRACT_CONFLICT`. A contract
  changed in between returns `409 CONTRACT_CHANGED`. `If-Match` is not implemented.
- **Archived records.** Creating, changing a draft, or signing returns `409 ARCHIVED` when the
  property, the room, or a signer is archived.
- **Deletion.** Only a draft or a cancelled contract can be deleted; a signed one returns
  `409 CONTRACT_RETAINED`. A deleted contract appears in `GET /deleted-items` with the resource type
  `contract` and its property as parent, and is restored there within 30 days.
- **Effect on properties, rooms, and tenants.** A signed contract that has not ended, or an
  unresolved renewal, stops archiving and deleting its property and room (`409 ACTIVE_COMMITMENTS`);
  a contract for the whole property also commits every room. Any contract that is kept stops
  deleting its property (`409 RETAINED_HISTORY`). A room or a tenant cannot be deleted while any
  contract names it, including a deleted contract that can still be restored. A tenant can be
  archived at any time, and cannot be removed from a property while a kept contract of that property
  names them.

### Payments

| Method and path                                              | Purpose                                                | Access   |
| ------------------------------------------------------------ | ------------------------------------------------------ | -------- |
| `GET /accounts/{accountId}/contracts/{contractId}/payments`  | List expected and received rent records for a contract | Payments |
| `POST /accounts/{accountId}/contracts/{contractId}/payments` | Record an expected or received payment manually        | Payments |
| `GET /accounts/{accountId}/payments/{paymentId}`             | Get a payment record                                   | Payments |
| `PATCH /accounts/{accountId}/payments/{paymentId}`           | Update a payment record                                | Payments |
| `DELETE /accounts/{accountId}/payments/{paymentId}`          | Soft-delete a payment record                           | Payments |

Expected rent and cash receipts must be linked to a contract. Support multiple receipts per expected
payment, allocation of one receipt across payments, contract-scoped unallocated credit, separately
recorded non-cash reductions, optional schedule generation, rent changes, and separate deposit
tracking as specified in [Product Requirements](PRODUCT.md#manual-rent-tracking). Preserve the
original rent and distinguish money received from reductions and deposits. Apply the specified
overdue date and remaining-balance rules; unallocated credit does not reduce the balance until
applied. Receipt corrections must retain visible history and require reviewed allocation adjustments
if allocations exceed the corrected amount; block receipt deletion while allocations remain and
restore eligible receipts as unallocated credit without reinstating allocations. Block deletion of
expected-rent entries while allocations or reductions remain; restore eligible entries without
automatically reinstating either. Generation skips existing or recoverably deleted entries and
suppressed periods, reports conflicts, and must not create duplicates under retries or concurrency.
Block manual creation for those deleted or suppressed periods until the original is restored or the
period re-enabled. An authorized editor can confirm re-enabling a suppressed period after seeing its
effects. Define schedule, receipt, allocation, credit, reduction, deposit and correction
schemas/routes, suppression-marker privacy/erasure handling, recovery conflicts with replacement
entries, generation matching and conflict handling, and which statuses are stored versus derived.
The API must not initiate or claim to process payments; payment-provider integrations are out of
first-release scope. The table above was the proposal; the implemented endpoints below keep expected
rent and receipts as separate resources, because they have different fields and rules.

#### Implemented rent endpoints

These run in the local Node API and are tested in SQLite. Every one requires a session; changes also
require the application origin. Paths are relative to `/accounts/{accountId}`. "Payments: Editor" is
needed for every change and "Payments: Viewer" for reading.

| Method and path                                                  | Request body                                                 | Success                                          |
| ---------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------ |
| `GET /rent`                                                      | none                                                         | `200` with each signed contract and its totals   |
| `GET /contracts/{contractId}/rent`                               | none                                                         | `200` with the rent ledger of the contract       |
| `GET /contracts/{contractId}/rent/history`                       | none                                                         | `200` with the corrections, newest first         |
| `GET /contracts/{contractId}/rent/allocation-suggestion`         | none; `?amount=` or `?receiptId=`                            | `200` with suggested allocations                 |
| `POST /contracts/{contractId}/rent/suppressed-periods/re-enable` | `periodStart`, `periodEnd`                                   | `200` with the ledger                            |
| `POST /contracts/{contractId}/rent/schedule/preview`             | schedule fields                                              | `200` with what generation would create and skip |
| `POST /contracts/{contractId}/rent/schedule`                     | schedule fields                                              | `200` with the generation summary and the ledger |
| `PATCH /contracts/{contractId}/rent/schedule`                    | `automatic`                                                  | `200` with the ledger                            |
| `POST /contracts/{contractId}/expected-rents`                    | expected-rent fields                                         | `201` with the ledger                            |
| `PATCH /expected-rents/{expectedRentId}`                         | one or more expected-rent fields                             | `200` with the ledger                            |
| `DELETE /expected-rents/{expectedRentId}`                        | none                                                         | `204`                                            |
| `POST /expected-rents/{expectedRentId}/reductions`               | `amount`, `explanation`                                      | `201` with the ledger                            |
| `PATCH /rent-reductions/{reductionId}`                           | `amount` and/or `explanation`                                | `200` with the ledger                            |
| `DELETE /rent-reductions/{reductionId}`                          | none                                                         | `200` with the ledger                            |
| `POST /contracts/{contractId}/rent-receipts`                     | receipt fields, optional `allocations`                       | `201` with the ledger                            |
| `PATCH /rent-receipts/{receiptId}`                               | one or more receipt fields and/or `allocations`              | `200` with the ledger                            |
| `DELETE /rent-receipts/{receiptId}`                              | none                                                         | `204`                                            |
| `POST /contracts/{contractId}/deposit-movements`                 | deposit fields, optional `confirmedBalance`                  | `201` with the ledger                            |
| `PATCH /deposit-movements/{movementId}`                          | `amount`, `date`, `explanation`, optional `confirmedBalance` | `200` with the ledger                            |
| `DELETE /deposit-movements/{movementId}`                         | none; optional `?confirmedBalance=`                          | `204`                                            |
| `POST /contracts/{contractId}/rent-changes`                      | rent-change fields                                           | `201` with the ledger                            |
| `PATCH /rent-changes/{rentChangeId}`                             | one or more rent-change fields                               | `200` with the ledger                            |
| `GET /rent-changes/{rentChangeId}/preview`                       | none                                                         | `200` with the entries it would rewrite and skip |
| `POST /rent-changes/{rentChangeId}/apply`                        | `expectedRentIds`                                            | `200` with the ledger                            |
| `POST /rent-changes/{rentChangeId}/cancel`                       | none                                                         | `200` with the ledger                            |

- **The ledger.** Every change answers with the whole ledger of the contract, so a page can show the
  effect on credit, outstanding balances, and overdue status at once. It holds `contract` (dates,
  status, agreed rent and frequency, property, room, and signers), `currency`, `expectedRents`,
  `receipts`, `summary`, `deletedPeriods`, and `suppressedPeriods`. Names in `contract` are `null`
  without Properties: Viewer or Tenants: Viewer.
- **Expected-rent fields.** `periodStart` and `periodEnd` (the days the rent covers, both
  inclusive), `dueDate`, and `amount` are required; `note` (up to 500 characters) is optional. The
  period must share at least one day with the contract, so a partial first or last period can be
  written as the full calendar period. Dates are `YYYY-MM-DD`; amounts are whole euro cents from 1
  to 100000000.
- **Derived values of an expected rent.** `allocatedAmount`, `reducedAmount`, `remainingAmount`,
  `status`, and its `allocations` and `reductions`. The status is `settled` when nothing remains,
  `overdue` when something remains and today is after `dueDate`, `partial` when part is covered and
  it is not overdue, and otherwise `open`. "Today" is the calendar day in `Europe/Lisbon`; on the
  due date itself an entry is not overdue.
- **One entry per period.** A second entry for the same period of a contract returns
  `409 RENT_PERIOD_TAKEN`; `409 RENT_PERIOD_DELETED` when the entry holding it is deleted and can
  still be restored; `409 RENT_PERIOD_SUPPRESSED` when it was purged. Of two members adding the same
  period at once, one gets `409`.
- **Receipt fields.** `receivedDate` and `amount` are required; `method` (`bank_transfer`, `cash`,
  `mb_way`, `cheque`, `direct_debit`, or `other`) and `note` are optional. A receipt carries
  `allocatedAmount`, `unallocatedAmount`, and its `allocations`.
- **Allocations.** `allocations` is a list of up to 60 `{ expectedRentId, amount }` for different
  expected rents of the same contract, and replaces the receipt's whole list; `[]` removes them all.
  Several receipts can settle one expected rent, and one receipt can settle several. An allocation
  greater than what remains of the expected rent returns `409 ALLOCATION_TOO_LARGE`; a list greater
  than the receipt returns `409 ALLOCATIONS_EXCEED_RECEIPT`. Nothing is allocated automatically:
  money that is not allocated stays as credit of the contract.
- **Suggestion.** `allocation-suggestion` returns the list the landlord would most likely want,
  oldest due date first, for a new receipt of `?amount=` or for an existing `?receiptId=` as if its
  own allocations were not there. It changes nothing. Exactly one of the two parameters is required
  (`400` otherwise).
- **Correcting a receipt.** Changing `amount` below what the receipt has allocated returns
  `409 ALLOCATIONS_EXCEED_RECEIPT` and changes nothing; send the reviewed `allocations` in the same
  request.
- **Reductions.** A reduction needs an `amount` and an `explanation` (up to 500 characters) and
  cannot exceed what remains of the expected rent (`409 REDUCTION_TOO_LARGE`). The expected amount
  is never changed by it, and it is not counted as money received.
- **Lowering an expected amount.** `PATCH` returns `409 AMOUNT_BELOW_SETTLED` when the new amount is
  less than the allocations and reductions the entry already has.
- **Summary.** `expectedAmount`, `receivedAmount`, `allocatedAmount`, `reducedAmount`,
  `outstandingAmount` (the sum of what remains), `overdueAmount`, and `creditAmount` (received and
  not allocated). Credit does not lower the outstanding or overdue amount until it is allocated.
- **History.** `/rent/history` lists each correction of an amount or date and each allocation and
  reduction added, changed, or removed: `subjectType` (`expected_rent`, `rent_receipt`,
  `rent_allocation`, or `rent_reduction`), `subjectId`, `relatedId` (the expected rent of an
  allocation or reduction), `action`, the amount and date before and after, `actorUserId`, and
  `occurredAt`. The list is not paged yet.
- **Deletion.** A receipt with allocations returns `409 RECEIPT_ALLOCATED`, and an expected rent
  with allocations or reductions returns `409 RENT_HAS_ACTIVITY`; remove them first, which shows
  their effect. A deleted record appears in `GET /deleted-items` with the resource type
  `rent_receipt` or `expected_rent` and is restored there within 30 days: a receipt comes back as
  credit and an expected rent without allocations or reductions.
- **Suppressed periods.** After the 30 days the expected rent is purged and only its contract and
  period remain, listed in `suppressedPeriods`. `re-enable` removes that marker so the period can be
  entered again; it creates nothing. An unknown period returns `404`.
- **Contract state.** Rent is recorded only on a signed contract, including one that has ended;
  otherwise `409 CONTRACT_NOT_SIGNED`. While a contract has any rent record, even a deleted one that
  can still be restored, `/return-to-draft` and `/cancel` return `409 CONTRACT_HAS_PAYMENTS`. An
  archived property does not stop recording rent for its contracts.
- **Simultaneous changes.** Each change is one atomic batch that applies only if no other change to
  the same contract's rent was saved since it was read; otherwise `409 RENT_CHANGED`, and the
  request can be sent again.
- **Schedule fields.** `frequency` (`weekly`, `monthly`, `quarterly`, `semiannual`, or `yearly`) and
  `amount` are required. Weekly rent needs `dueWeekday` (1 for Monday to 7 for Sunday). Every other
  frequency needs `dueDay` (1 to 31; a month without that day uses its last day) and may set
  `dueMonth`, the month of the calendar period in which the rent is due, counted from 1 (the
  default). `automatic` (default `false`) asks for the entries of a renewal to be generated when it
  is confirmed. `firstPeriodAmount` and `lastPeriodAmount` give the separately agreed amount of a
  partial first or last period; sending one for a complete period returns `422`.
- **Generated periods.** Periods follow the calendar: weeks from Monday to Sunday, months, quarters,
  January to June and July to December, and years. Generation covers the contract from its start
  date to its scheduled end, or to its early end. A first or last period is cut to the days of the
  contract and marked `isPartial`; its due date stays where the full calendar period puts it, even
  before the contract starts or after it ends. A partial period gets the full amount unless its
  agreed amount is sent.
- **Preview and generation.** `/schedule/preview` returns `entries` (what would be created) and
  `skipped`, and changes nothing. `/schedule` creates the entries, remembers the schedule in
  `ledger.schedule`, and returns the same summary as `generation` next to the `ledger`. Both need
  Payments: Editor and a signed contract. A schedule of more than 600 periods returns
  `409 RENT_SCHEDULE_TOO_LONG`.
- **Skipped periods.** Generation never changes or replaces an entry. Each skipped period has a
  `reason`: `existing` (an entry already has exactly this period), `overlapping` (an entry with
  other dates covers some of the same days; review it), `deleted` (a deleted entry that can still be
  restored touches the period), or `suppressed` (a purged entry's period touches it; re-enable it
  first). `expectedRentId` names the entry, and is `null` for a suppressed period. Sending the same
  generation again, or twice at once, creates nothing twice.
- **Renewals.** When a renewal is confirmed and the remembered schedule has `automatic: true`, the
  missing entries up to the new end are generated with the schedule's amount, in the name of the
  member who confirmed. Skipped periods are not reported there; a preview shows them.
  `PATCH /schedule` turns `automatic` on or off without generating, and returns `404` when no
  schedule is remembered. Undoing a renewal or recording an early end deletes no entry: entries
  after the new end stay until the landlord deletes them. Returning a contract to draft or
  cancelling it forgets its schedule.
- **Repeated requests.** `POST /rent-receipts` and `POST /reductions` accept an `Idempotency-Key`
  header of 16 to 128 letters, digits, `-`, or `_`, chosen at random by the client for each new
  record. A second request with the same key and the same body within 24 hours records nothing and
  answers `201` with the current ledger. The same key with a different body or contract returns
  `409 IDEMPOTENCY_KEY_REUSED`; a malformed key returns `400`. Without the header, a request sent
  twice records two receipts. Creating expected rent and generating need no key, because a period
  can hold only one entry.
- **Deposit movements.** `kind` (`received`, `returned`, or `deducted`), `date`, and `amount` are
  required; `explanation` (up to 500 characters) is required for a deduction and optional otherwise.
  The kind cannot be changed afterwards. The ledger's `deposit` holds the `movements`,
  `receivedAmount`, `returnedAmount`, `deductedAmount`, the `balance` (received less returned and
  deducted), and the contract's `agreedAmount` for comparison. Deposit money is never counted in the
  rent `summary`. The balance is a record of what the landlord entered: the API holds no money and
  does not say that a deduction is legally valid.
- **Negative deposit balance.** A new movement, a correction, or a deletion that would leave the
  balance below zero and lower than it is returns `409 DEPOSIT_BALANCE_NEGATIVE` and saves nothing;
  `error.details.balances` carries `currentBalance` and `resultingBalance`. To accept it, send the
  request again with `confirmedBalance` equal to that `resultingBalance` (as `?confirmedBalance=` on
  `DELETE`). If the balance changed in the meantime the numbers no longer match and the same error
  returns with the new ones. A negative balance is shown as it is. A change that raises a negative
  balance needs no confirmation.
- **Deposit corrections and deletion.** A changed amount or date is kept in `/rent/history` with the
  subject type `deposit_movement`. A deleted movement appears in `GET /deleted-items` with the
  resource type `deposit_movement` and is restored there within 30 days; restoring asks for no
  confirmation. `POST /deposit-movements` accepts the `Idempotency-Key` header like a receipt. A
  contract with a deposit movement cannot return to draft or be cancelled
  (`409 CONTRACT_HAS_PAYMENTS`).
- **Rent changes.** `effectiveDate` (the first day the new amount applies to; not before the
  contract starts) and `newAmount` are required; `noticeSentDate` and `note` are optional. The
  notice date is what the landlord typed: nothing is sent or checked, and no document can be
  attached yet. A new change has the status `proposed` and changes no rent. A contract has one
  change per effective date (`409 RENT_CHANGE_DATE_TAKEN`); a cancelled change does not count. The
  ledger lists them in `rentChanges`.
- **Preview of a rent change.** `/preview` lists in `updates` the expected rent whose period starts
  on or after the effective date and would get the new amount, and in `skipped` the entries left
  alone: `has_activity` (receipts are allocated to it or a reduction was agreed) and
  `different_amount` (its amount is not the ongoing rent, so it was agreed separately).
  `previousAmount` is the ongoing rent before the change: the amount of the latest applied change in
  effect, otherwise the schedule's amount, otherwise the contract's agreed rent, otherwise `null`;
  with `null`, every entry without activity is in `updates`.
- **Applying a rent change.** `/apply` needs `expectedRentIds`, the entries of `updates` that the
  landlord saw. If they are no longer exactly the entries the change would rewrite, it returns
  `409 RENT_CHANGE_PREVIEW_OUTDATED` and changes nothing. Otherwise those amounts change (each kept
  in the history), the status becomes `applied`, and `previousAmount` is stored. Skipped entries are
  never rewritten. From then on, generation and automatic renewals give every period that starts on
  or after the effective date the changed amount. The contract's agreed rent stays as signed.
- **Proposed only.** Changing, previewing, applying, and cancelling need the status `proposed`;
  otherwise `409 RENT_CHANGE_NOT_PROPOSED`. An applied change cannot be undone: correct the entries
  by hand. Returning a contract to draft or cancelling it forgets its rent changes.
- **Not implemented.** Linking a notice document to a rent change. A document can be attached to the
  contract; see the [document endpoints](#implemented-document-endpoints).

### Expenses and maintenance

| Method and path                                                                 | Purpose                                                                             | Access                   |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------ |
| `GET /accounts/{accountId}/properties/{propertyId}/expenses`                    | List property expenses; support date and category filters                           | Expenses                 |
| `POST /accounts/{accountId}/properties/{propertyId}/expenses`                   | Record an expense                                                                   | Expenses                 |
| `GET /accounts/{accountId}/expenses/{expenseId}`                                | Get an expense                                                                      | Expenses                 |
| `PATCH /accounts/{accountId}/expenses/{expenseId}`                              | Update an expense                                                                   | Expenses                 |
| `DELETE /accounts/{accountId}/expenses/{expenseId}`                             | Soft-delete an expense                                                              | Expenses                 |
| `GET /accounts/{accountId}/properties/{propertyId}/maintenance`                 | List maintenance records                                                            | Maintenance              |
| `POST /accounts/{accountId}/properties/{propertyId}/maintenance`                | Record a maintenance request or activity                                            | Maintenance              |
| `GET /accounts/{accountId}/maintenance/{maintenanceId}`                         | Get a maintenance record                                                            | Maintenance              |
| `PATCH /accounts/{accountId}/maintenance/{maintenanceId}`                       | Update status, dates, costs, or details                                             | Maintenance              |
| `DELETE /accounts/{accountId}/maintenance/{maintenanceId}`                      | Soft-delete a maintenance record                                                    | Maintenance              |
| `GET /accounts/{accountId}/maintenance`                                         | List the maintenance records of every property; support status and property filters | Maintenance              |
| `PUT /accounts/{accountId}/maintenance/{maintenanceId}/expenses/{expenseId}`    | Link an expense as an actual cost                                                   | Maintenance and Expenses |
| `DELETE /accounts/{accountId}/maintenance/{maintenanceId}/expenses/{expenseId}` | Remove the link to an expense                                                       | Maintenance and Expenses |

Expenses require a landlord-entered expense date and may reference a document; do not assume the
expense date is the payment date. Maintenance records may reference related documents and actual
expenses; estimates are separate from actual expenses, and linked actual costs must not be
double-counted. Validate every referenced record against the same account and caller permissions.
The initial categories and maintenance states are specified in
[Product Requirements](PRODUCT.md#expenses-and-maintenance); the implemented schemas and transitions
are described below.

#### Implemented expense endpoints

Implemented under `/accounts/{accountId}`, with the expense paths in the table above plus
`GET /expenses`, which lists the expenses of every property of the account. The website pages are
described in the [expense pages](UI-DESIGN.md#implemented-expense-pages).

- **Expense.** `id`, `propertyId`, `category`, `expenseDate`, `amount`, `currency`, `description`,
  `createdAt`, and `updatedAt`. `amount` is a whole number of cents from 1 to 100,000,000.
  `currency` is always `EUR`; a request may send it, and any other value is refused. `description`
  is optional, at most 500 characters.
- **Categories.** `maintenance` (maintenance and repairs), `utilities`, `insurance`, `condominium`,
  `taxes` (taxes and fees), and `other`.
- **Expense date.** `expenseDate` is required and is whatever calendar date the landlord gives, past
  or future. It is not a payment date, and it is independent of `createdAt`. Filters and totals use
  it and nothing else.
- **Record.** `POST /properties/{propertyId}/expenses` needs `amount`, `category`, and
  `expenseDate`, and returns `201`. The property must exist (`404`) and must not be archived
  (`409 ARCHIVED`).
- **Request key.** The `Idempotency-Key` header is optional when recording. A repeated request with
  the same key and the same content within 24 hours returns the expense recorded the first time and
  records nothing, even when that expense was deleted since. The same key with another property or
  other values returns `409 IDEMPOTENCY_KEY_REUSED`. Keys are separate for each account.
- **List.** Both lists return the newest expense date first and accept `from` and `to` (expense
  dates, both included) and `category`; `GET /expenses` also accepts `propertyId`. Any other
  parameter, a repeated one, an unreadable value, or `from` after `to` returns `400`.
  `GET /properties/{propertyId}/expenses` returns `404` for an unknown property. The lists are not
  paged yet.
- **Totals.** Every list answers with `totals`: `amount`, `count`, and `byCategory` with an amount
  for each of the six categories, of all expenses that match the filters. Deleted expenses are not
  counted.
- **Change.** `PATCH` accepts `amount`, `category`, `expenseDate`, and `description` (`null` clears
  it). An expense cannot be moved to another property: delete it and record it again. Expenses of an
  archived property can still be corrected and deleted.
- **Access.** Reading needs Viewer access to Expenses; recording, changing, and deleting need Editor
  access. Access to Properties is not needed: an expense carries only the identifier of its
  property.
- **Documents.** A document can belong to an expense: upload it with `recordType=expense`, which
  needs the Documents area and at least Viewer access to Expenses. The expense must exist in the
  same account and not be deleted. Deleting an expense returns `409 DOCUMENTS_ATTACHED` while it has
  a document that is not deleted.
- **Deletion and recovery.** A deleted expense appears in `GET /deleted-items` with the resource
  type `expense`, the area `expenses`, and its property as `parent`. It is restored there within 30
  days, after its property if that was deleted too (`409 PARENT_DELETED`).
- **Effect on properties.** Deleting a property returns `409 RETAINED_HISTORY` while it has an
  expense that is not deleted. Archive the property instead, or delete its expenses first. Archiving
  is not affected.
- **Not implemented.** Custom categories and paging. The expense report is described under
  [reports](#implemented-report-endpoints). An expense is linked to a maintenance record through the
  [maintenance endpoints](#implemented-maintenance-endpoints).

#### Implemented maintenance endpoints

Implemented under `/accounts/{accountId}`, with the maintenance paths in the table above. The
website pages are described in the [maintenance pages](UI-DESIGN.md#implemented-maintenance-pages).

- **Maintenance record.** `id`, `propertyId`, `title`, `description`, `status`, `reportedDate`,
  `plannedDate`, `completedDate`, `estimatedAmount`, `actualAmount`, `expenses`, `currency`,
  `createdAt`, and `updatedAt`. `title` has at most 120 characters and `description`, which is
  optional, at most 2,000. `currency` is always `EUR`; a request may send it, and any other value is
  refused.
- **Statuses.** `open`, `in_progress`, `completed`, and `cancelled`. `open` and `in_progress` change
  into each other freely, and either can become `completed` or `cancelled`. A `completed` or
  `cancelled` record can only be reopened, which makes it `open`; any other change from those two
  returns `409 INVALID_STATUS_CHANGE`. Sending the status a record already has is accepted.
- **Dates.** All three are calendar dates the landlord gives; none is taken from the day of the
  request. `reportedDate` is required. `plannedDate` is optional and not before `reportedDate`.
  `completedDate` is required exactly while the status is `completed`, and not before
  `reportedDate`; it can be corrected while the record stays completed, and reopening or cancelling
  clears it. A missing completion date is reported as `REQUIRED` and a date that does not fit as
  `INVALID`, each under its field in `422 VALIDATION_FAILED`. The check uses the record as it would
  be after the change, so moving `reportedDate` past `plannedDate` names `plannedDate`.
- **Record.** `POST /properties/{propertyId}/maintenance` needs `title` and `reportedDate` and
  returns `201`. Without `status` the record is `open`; work that is already under way or done may
  be recorded with its status, and a completed one with its `completedDate`. The property must exist
  (`404`) and must not be archived (`409 ARCHIVED`).
- **List.** Both lists return the newest reported date first and accept `status`; `GET /maintenance`
  also accepts `propertyId`. Any other parameter, a repeated one, or an unreadable value returns
  `400`. `GET /properties/{propertyId}/maintenance` returns `404` for an unknown property. The lists
  are not paged yet.
- **Change.** `PATCH` accepts `title`, `description`, `status`, `reportedDate`, `plannedDate`,
  `completedDate`, and `estimatedAmount`; `null` clears an optional one. A record cannot be moved to
  another property. Records of an archived property can still be changed and deleted. A change that
  finds the record with another status than the one it read returns `409 MAINTENANCE_CHANGED`.
- **Estimate.** `estimatedAmount` is optional, a whole number of cents from 1 to 100,000,000. It is
  not an expense, and no total counts it.
- **Actual costs.** `PUT /maintenance/{maintenanceId}/expenses/{expenseId}` links an expense and
  `DELETE` on the same path removes the link; both answer with the record. A record can have several
  expenses, and an expense belongs to at most one record (`409 EXPENSE_ALREADY_LINKED`) of its own
  property (`409 EXPENSE_OTHER_PROPERTY`). Linking the same expense again changes nothing. A missing
  or deleted expense or record, and removing a link that does not exist, return `404`. `expenses`
  lists the linked expenses that are not deleted, newest expense date first, and `actualAmount` is
  their sum. The expense itself is unchanged and stays in the expense lists and totals once; a link
  adds nothing to them.
- **Access.** Reading needs Viewer access to Maintenance; recording, changing, and deleting need
  Editor access. Access to Properties is not needed. Linking and unlinking need Editor access to
  Maintenance and at least Viewer access to Expenses. For a member with No access to Expenses,
  `expenses` and `actualAmount` are `null`.
- **Documents.** A document can belong to a maintenance record: upload it with
  `recordType=maintenance`, which needs the Documents area and at least Viewer access to
  Maintenance. Deleting a record returns `409 DOCUMENTS_ATTACHED` while it has a document that is
  not deleted.
- **Deletion and recovery.** A deleted record appears in `GET /deleted-items` with the resource type
  `maintenance`, the area `maintenance`, and its property as `parent`. It is restored there within
  30 days, with its links, after its property if that was deleted too (`409 PARENT_DELETED`).
  Deleting a record leaves its expenses as they are; deleting an expense hides it from its record
  until it is restored.
- **Effect on properties.** Deleting a property returns `409 RETAINED_HISTORY` while it has a
  maintenance record that is not deleted. Archive the property instead, or delete its records first.
  Archiving is not affected.
- **Not implemented.** Paging, filters by date, a history of status changes beyond the activity
  entries, and maintenance figures in the reports. Open maintenance appears in the
  [dashboard](#implemented-dashboard-endpoint).

### Documents

| Method and path                                            | Purpose                                                                    | Access                                         |
| ---------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------- |
| `GET /accounts/{accountId}/documents`                      | List document metadata; support related-record filters                     | Documents and access to each associated record |
| `POST /accounts/{accountId}/documents`                     | Upload a private document and associate it with an allowed business record | Documents and access to the associated record  |
| `GET /accounts/{accountId}/documents/{documentId}`         | Get document metadata                                                      | Documents and access to the associated record  |
| `GET /accounts/{accountId}/documents/{documentId}/content` | Download or stream document content through the authenticated API          | Documents and access to the associated record  |
| `PATCH /accounts/{accountId}/documents/{documentId}`       | Update editable metadata or association                                    | Documents and access to both associations      |
| `DELETE /accounts/{accountId}/documents/{documentId}`      | Soft-delete document metadata and schedule private object cleanup          | Documents and access to the associated record  |

Document lists must exclude entries whose associated records the caller cannot view. Reading
document metadata or content requires at least Viewer access to Documents and the associated
record's area. Deletion requires Editor access to Documents and at least Viewer access to the
associated record's area. Apply the same associated-record visibility requirement to uploads and to
both the old and new associations when updating a document. Block deleting an associated record
while active documents remain attached; moving or deleting documents requires the relevant
permissions. If both record and document are deleted, restore the record before the document,
respecting their independent 30-day recovery periods and current permissions. Keep file bytes in
private object storage and metadata/storage keys in the database. Do not return storage keys or
unrestricted public URLs. Initially accept PDF, JPEG, and PNG up to 20 MB per file, requiring a
suitable malware scan before a file is available. Block uploads when scanning is unavailable.
Specify safe content verification, quarantine, scanning failures and retries, content disposition,
and the remaining deletion/restore lifecycle before implementation. An association must point to a
supported record in the same account.

#### Implemented document endpoints

Implemented under `/accounts/{accountId}`, with the paths in the table above plus
`GET /documents/status`. TEST and PROD accept uploads, PROD since `v0.34.0`. Locally, files go to
the private storage directory and a stand-in scanner is used; see
[Development](DEVELOPMENT.md#local-environment). The website has
[document pages](UI-DESIGN.md#implemented-document-pages) that use these endpoints.

- **Records.** A document belongs to one record of the same account: a `property`, a `tenant`, a
  `contract`, an `expense`, or a `maintenance` record. The access column of the table means: the
  Documents area, plus at least Viewer access to the area of that record (Properties, Tenants,
  Contracts, Expenses, or Maintenance).
- **Upload.** `POST /documents?recordType=…&recordId=…` takes the file itself as the request body,
  not a form. `Content-Type` states the type (`application/pdf`, `image/jpeg`, or `image/png`;
  anything else returns `415 UNSUPPORTED_MEDIA_TYPE`) and the `X-Document-Name` header carries the
  file name, percent-encoded as UTF-8. The name is at most 200 characters, with no control
  characters and no `/` or `\`. The response is `201` with the document.
- **Letters.** With `recordType=contract`, `letterType` says that the file is a letter of that
  contract: `non_renewal`, or `rent_change` together with `rentChangeId`. A letter of another kind
  of record, or a rent change that is missing or not asked for, returns `422` with `letterType` or
  `rentChangeId` `INVALID`; a contract without that non-renewal or rent change returns `422` with
  `letterType` `NOT_FOUND`. A letter is otherwise an ordinary document of the contract, with the
  same access. It becomes an ordinary document when it is moved to another record, when the
  non-renewal is withdrawn, and when the contract returns to draft or is cancelled.
- **Checks, in order.** Access; whether uploads are available (`503 UPLOADS_UNAVAILABLE` when the
  environment has no scanner); the size (an empty body is `422` with `file` `REQUIRED`, more than 20
  MB is `413 FILE_TOO_LARGE`, refused while reading so the rest is never held in memory); the first
  bytes of the content, which must match the stated type (`422` with `file` `CONTENT_MISMATCH`); the
  record (`422` with `recordId` `NOT_FOUND` when it is unknown, deleted, of another type, or of
  another account); the space left (`507 STORAGE_FULL` when the files of all accounts together would
  exceed the environment's limit); and the malware scan.
- **Scan.** The file is scanned before anything is stored. A file reported as malware returns
  `422 FILE_REJECTED`. When the scan cannot be completed the response is `503 SCAN_UNAVAILABLE`. In
  both cases nothing is kept, so there is no quarantine and no unscanned file is ever stored; the
  user uploads again. The API does not retry a scan by itself.
- **Document.** `id`, `name`, `mediaType`, `sizeBytes`, `recordType`, `recordId`,
  `uploadedByUserId`, `createdAt`, `updatedAt`, and `letterType` and `rentChangeId`, which are
  `null` unless the document is a letter. The storage key is never returned, and there is no public
  address for a file.
- **List.** `GET /documents` returns the newest first, without the documents of records in areas the
  member cannot view. `recordType` filters by type and `recordId` (only together with `recordType`)
  by record; `limit` and `cursor` page it as described in
  [lists](#lists-filtering-and-resource-lifecycle). A cursor stays valid when its document is
  deleted until the purge, and one of a document the member may not see returns `400`. Any other
  parameter returns `400`.
- **Download.** `GET /documents/{documentId}/content` returns the bytes with the verified type,
  `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, a `Content-Security-Policy`
  that forbids running or embedding it, and `Cache-Control: no-store`. The download name is the
  document name, with the extension of the verified type added when it is missing. The file is sent
  as it is read from storage, so a download is never held in memory as a whole; `Content-Length` is
  the size recorded at upload.
- **Change.** `PATCH` accepts `name`, and `recordType` with `recordId` (both or neither) to move the
  document to another record. Moving needs at least Viewer access to the areas of both records. The
  file itself cannot be replaced: delete the document and upload again.
- **Access.** Reading needs Viewer access to Documents; uploading, changing, and deleting need
  Editor access. A member without the Documents area gets `403`. A document whose record lies in an
  area the member cannot view returns `404`, as if it did not exist. Uploading to, or moving to, a
  record in such an area returns `403`.
- **Deletion and recovery.** A deleted document appears in `GET /deleted-items` with the resource
  type `document`, the area `documents`, its record's area as `associatedArea`, and its record as
  `parent`. It is restored there within 30 days, after its record if that was deleted too
  (`409 PARENT_DELETED`). Its file is kept until the purge, which removes the file first and the
  database row only when that succeeded.
- **Blocking a record's deletion.** Deleting a property, a tenant, a contract, an expense, or a
  maintenance record returns `409 DOCUMENTS_ATTACHED` while it has a document that is not deleted.
  Move or delete the documents first. Archiving is not affected, and a deleted document that can
  still be restored does not block.
- **Status.** `GET /documents/status` returns `uploadsAvailable`, `documentCount` (documents that
  are not deleted), and `usedBytes` for this account only. `usedBytes` includes the files of deleted
  documents until they are purged, because they still take space. There is no quota per account. The
  environment has one limit for all accounts together, which the status does not show: uploads above
  it answer `507 STORAGE_FULL`, so `uploadsAvailable` can be `true` while there is no space.
- **Not implemented.** Streaming of uploads (a file is checked and scanned as a whole before
  anything is stored), and marking a document that is already saved as a letter.

### Notifications and calendar

| Method and path                                              | Purpose                                                             | Access                |
| ------------------------------------------------------------ | ------------------------------------------------------------------- | --------------------- |
| `GET /accounts/{accountId}/notifications`                    | List notifications for the current member                           | Notifications         |
| `PATCH /accounts/{accountId}/notifications/{notificationId}` | Update the current member's notification state, such as read/unread | Notifications         |
| `GET /accounts/{accountId}/calendar?from={date}&to={date}`   | List permitted upcoming events and important dates in a date range  | Relevant source areas |

Notifications are scoped to the current user even when their source record is account-scoped.
Recheck current permissions when notifications are read so revoked access cannot leak record
details. Calendar results must include only event types and records the user is authorized to view.
Renewal and overdue-rent alerts use in-app notifications and the calendar initially. Delivery
remains provider-independent.

#### Implemented notification and calendar endpoints

Implemented under `/accounts/{accountId}`, with the paths in the table above. They run in the local
Node API, are tested in SQLite, and their database statements are tested in local D1. The website
pages are described in [UI Design](UI-DESIGN.md#implemented-notification-and-calendar-pages).

- **Alerts are worked out when they are read.** No notification is stored or scheduled. Each
  `GET /notifications` reads the contracts and rent of the account as they are now and lists the
  alerts that apply today, for the areas the member can read now and the kinds the member wants. An
  alert disappears as soon as it no longer applies, or its record is deleted, or the member loses
  access, and comes back if both hold again. Only the read state is stored.
- **Today** is the calendar day in `Europe/Lisbon`, as for contracts and rent.
- **Overdue rent** (`kind: "overdue_rent"`, area `payments`). One alert for each expected-rent entry
  of a signed contract whose remaining balance is above zero after its due date. The remaining
  balance is the expected amount less confirmed allocations and agreed reductions; unallocated
  credit does not lower it. `date` is the first overdue day, the day after `dueDate`, and
  `remainingAmount` what is still owed. Ended contracts keep their alerts while rent is owed.
- **Renewal reminder** (`kind: "renewal_reminder"`, area `contracts`). For a signed contract whose
  renewal is `upcoming` and which has a `noticeDeadline`, the last reminder day reached is shown,
  from that day up to and including the deadline. A later reminder replaces the earlier one under a
  new identifier, so it is unread again. If every reminder day has passed when the deadline is
  entered, the last of them shows at once. Confirming the renewal, recording a non-renewal, an early
  end, removing the deadline, or turning the reminders off ends it.
- **Fields.** `id`, `kind`, `area`, `date`, `readAt` (`null` while unread), `contractId`, `property`
  and `room` (with `name: null` for a member with No access to Properties), `currency`, and the
  details of the kind: `expectedRentId`, `dueDate`, and `remainingAmount` for overdue rent,
  `noticeDeadline` and `daysBefore` for a reminder. The others are `null`.
- **List.** Newest `date` first, with `unreadCount`. It is not paged.
- **Identifiers** name what an alert is about: the entry and its due date, or the contract, its
  deadline, and the reminder day. The same alert keeps its identifier and read state for as long as
  it applies; a changed due date or deadline makes a new alert.
- **Read state.** `PATCH /notifications/{notificationId}` with `{ "read": true }` or
  `{ "read": false }` answers `200` with the alert. Reading it again keeps the first `readAt`. A
  missing or non-boolean `read`, or another field, returns `422 VALIDATION_FAILED`. An alert that
  does not apply now, or that the member cannot see, returns `404`. Read state is personal: other
  members are not affected. It is deleted when the member leaves the account.
- **Preferences.** `notifyOverdueRent` and `notifyRenewalReminders` in `/me/preferences` turn each
  kind off for that person, in every account. The calendar does not depend on them.
- **Notification access.** Both endpoints need Viewer access to Notifications (`403` otherwise).
  Overdue rent also needs Viewer access to Payments, and reminders Viewer access to Contracts. A
  non-member gets `404`.
- **Calendar.** `GET /calendar?from=YYYY-MM-DD&to=YYYY-MM-DD` needs both dates, `from` not after
  `to`, and at most 366 days including both ends. A missing, invalid, reversed, or too long range, a
  repeated parameter, or another parameter returns `400 MALFORMED_REQUEST`. The answer is
  `{ data, from, to }` with the events whose `date` falls in the range, earliest first and, on the
  same day, in the order of the kinds below:
  - `rent_due` (Payments): the due date of each expected-rent entry of a signed contract, with
    `amount` still owed and `rentStatus`.
  - `notice_reminder` and `notice_deadline` (Contracts): each reminder day, with `daysBefore`, and
    the deadline, while the renewal is `upcoming`. Past reminder days are listed too.
  - `contract_start` and `contract_end` (Contracts): the start date and the effective end of each
    signed contract, including ended ones. Drafts and cancelled contracts are left out.
  - `maintenance_planned` (Maintenance): the planned date of each open or in-progress maintenance
    record, with its `title`.
- **Calendar access.** Each kind is listed only for a member with Viewer access to its area; a
  member who can read none of Contracts, Payments, and Maintenance gets `403`. Access to
  Notifications is not needed. Names follow access to Properties as above.
- **Not implemented.** Email or other delivery, an unread count in the dashboard, alerts of other
  kinds, paging, and Portuguese-law guidance on notice deadlines, which needs verified and
  professionally reviewed legislation first.

### Reports

| Method and path                               | Purpose                                                                             | Access                   |
| --------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------ |
| `GET /accounts/{accountId}/reports/portfolio` | Property and rental summary for a requested period                                  | Properties and Contracts |
| `GET /accounts/{accountId}/reports/payments`  | Payment history and overdue payment summary                                         | Payments                 |
| `GET /accounts/{accountId}/reports/expenses`  | Expense summary for a requested period, optionally filtered by property or category | Expenses                 |

Report filters must validate date ranges, account-scoped identifiers, and supported groupings.
Results must respect the same per-area authorization as source records. Export formats and
additional report types are not specified in this release contract.

The UI defaults reports to the current calendar year and allows a different period. Show original
rent due, its agreed reductions, and net rent due by due date from recorded entries only; warn of
identifiable gaps without silently estimating or generating entries. Show actual rent received by
receipt date separately, counting each receipt once regardless of allocations and excluding
deposits; use the current corrected receipt value and date while retaining correction history. Group
expenses by their entered expense date, not the app entry date or an assumed payment date. Show
overdue rent separately as the current outstanding balance rather than implicitly restricting it to
the selected report period. Follow the remaining calculation decisions in
[Product Requirements](PRODUCT.md#reports).

#### Implemented report endpoints

Implemented under `/accounts/{accountId}`, with the paths in the table above, and tested in SQLite.
Reports are worked out from the records each time they are read; nothing about them is stored. The
website page is described in [UI Design](UI-DESIGN.md#implemented-report-and-activity-pages).

- **Scope.** Each report covers one calendar year: `year` is required, four digits from 2000
  to 2100. `propertyId` narrows any report to one property, and the expense report also accepts
  `category`. A missing or unsupported year, an unreadable identifier, an unknown category, a
  repeated parameter, or another parameter returns `400 MALFORMED_REQUEST`. An unknown property
  gives a report with nothing in it.
- **Payments** (`GET /reports/payments`, Viewer access to Payments). `months` has the twelve months
  of the year, each with `originalRent` (the expected rent whose due date is in the month),
  `reductions` (the reductions agreed on that rent), `netRentDue` (the first less the second, which
  is not what is still unpaid), and `received` (every receipt received in the month, allocated or
  not, counted once at its current corrected amount and date). `totals` adds the months up. Deposits
  are not counted.
- **Overdue rent** in the payment report is what is overdue today, whatever the year: `overdue`
  lists each overdue entry with `remainingAmount`, oldest due date first, and `overdueTotal` adds
  them up. The rules are those of the
  [overdue-rent alerts](#implemented-notification-and-calendar-endpoints).
- **Gaps.** `gaps` lists, for each signed contract with a rent frequency, the spans of days in the
  year, from its start up to its effective end or today, whichever comes first, that no
  expected-rent entry, deleted entry, or suppressed period covers. Nothing is estimated or created
  to fill them. Days after today are not gaps, so rent recorded as it falls due raises no warning.
- **Expenses** (`GET /reports/expenses`, Viewer access to Expenses). `months` and `categories` total
  the expenses by the date the landlord gave them; every category is listed, with `0` when it has
  none, and `total` adds the year up. An expense linked to maintenance counts once, and maintenance
  estimates are not counted.
- **Portfolio** (`GET /reports/portfolio`, Viewer access to Properties and Contracts). `properties`
  lists each property, active ones first and then by name, with `archived`, `roomCount`, and its
  signed contracts: `activeContracts` running today, `contractsStarting` and `contractsEnding` with
  a start or effective end in the year.
- **Access.** A member without Viewer access to every area a report reads gets `403`, and a
  non-member `404`. Property and room names are `null` for a member with No access to Properties.
- **Not implemented.** Other periods than whole years, exports, paging, and maintenance figures.

### Settings and activity

| Method and path                        | Purpose                                                                           | Access        |
| -------------------------------------- | --------------------------------------------------------------------------------- | ------------- |
| `GET /accounts/{accountId}/settings`   | Read account-level settings                                                       | Owner         |
| `PATCH /accounts/{accountId}/settings` | Update account-level settings                                                     | Owner         |
| `GET /me/preferences`                  | Read the current user's theme, locale, formatting, and notification preferences   | Authenticated |
| `PATCH /me/preferences`                | Update the current user's theme, locale, formatting, and notification preferences | Authenticated |
| `GET /accounts/{accountId}/activity`   | List relevant account activity with filters and pagination                        | Activity      |

Activity entries are read-only through this API. Record enough context to explain relevant actions
without retaining unnecessary personal data, secrets, or full document contents. Each feature
defines the actions it records when it is built.

#### Implemented deleted-items and activity endpoints

These run in the local Node API and are tested in SQLite and local D1. Every one requires a session;
restoring also requires the application origin.

| Method and path                                                                | Request                                        | Success                                                                                     |
| ------------------------------------------------------------------------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `GET /accounts/{accountId}/deleted-items`                                      | none                                           | `200` with the recoverable deleted records the caller may view, most recently deleted first |
| `POST /accounts/{accountId}/deleted-items/{resourceType}/{resourceId}/restore` | none                                           | `204`                                                                                       |
| `GET /accounts/{accountId}/activity`                                           | optional `limit` and `cursor` query parameters | `200` with entries, newest first, and `page.nextCursor`                                     |

- Each business feature registers its own record types when it adds a delete operation; the
  feature's section names them. The website shows them on its
  [deleted-items page](UI-DESIGN.md#implemented-deleted-items-page).
- A deleted item has `resourceType`, `resourceId`, `label`, `area`, `associatedArea`, `parent` (a
  `resourceType` and `resourceId`, or `null`), `deletedAt`, `deletedByUserId`, and `purgeAfter`,
  which is 30 days after `deletedAt`.
- Listing needs Viewer access to the item's area, and restoring needs Editor access. A deleted
  document also needs Viewer access to the area of the record it belongs to. The access the member
  holds at the time of the request applies, not the access held when the record was deleted.
- An item the caller may not view, an unknown item or type, another account's item, and an item
  whose 30 days have passed all return `404`, so the answer does not reveal that a record exists. A
  Viewer who tries to restore gets `403`.
- An item stops being listed and restorable at `purgeAfter`, even if the scheduled purge has not
  removed it yet.
- A child item cannot be restored while the record it belongs to is itself deleted: the answer is
  `409 PARENT_DELETED`. Restoring a record never restores its deleted children.
- Restoring twice is safe: the second request returns `404`.
- An activity entry has `id`, `action`, `resourceType`, `resourceId`, `area`, `actorUserId`, and
  `occurredAt`. It holds identifiers only: no names, email addresses, amounts, or file contents.
  `actorUserId` is `null` for the scheduled purge.
- Recorded actions: `deleted`, `restored`, and `purged` for records, and `invitation_created`,
  `invitation_resent`, `invitation_revoked`, `invitation_accepted`, `member_access_changed`, and
  `member_removed` for account administration. An entry is written in the same atomic batch as the
  change, so a rejected or failed request records nothing.
- Reading activity needs Viewer access to the Activity area. A member then sees only entries for
  areas in which they hold Viewer access. Account administration entries have `area` `null` and are
  returned to the owner only.
- `limit` is 1 to 100 and defaults to 25. `cursor` is the `page.nextCursor` of the previous page. An
  invalid `limit`, a cursor the API did not issue, a repeated parameter, or an unknown parameter
  returns `400 MALFORMED_REQUEST`. Filters are not implemented.
- Entries created in the same millisecond are ordered by identifier, so their relative order is
  stable but not chronological.
- Activity entries are removed 365 days after they occur, a period the owner confirmed on
  2026-12-10.

#### Implemented preferences and account settings endpoints

These run in the local Node API and are tested in SQLite; the preferences endpoint is also tested in
workerd. Every one requires a session; changes also require the application origin.

| Method and path                        | Request body                    | Success                                                                                                   |
| -------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `GET /me/preferences`                  | none                            | `200` with `theme`, `locale`, `dateFormat`, `timeZone`, `notifyOverdueRent`, and `notifyRenewalReminders` |
| `PATCH /me/preferences`                | one or more of those six fields | `200` with all six values after the change                                                                |
| `GET /accounts/{accountId}/settings`   | none                            | `200` with `name`, which is `null` until the owner sets it                                                |
| `PATCH /accounts/{accountId}/settings` | `name`                          | `200` with the trimmed `name`                                                                             |

- Preferences belong to the user and are the same in every account. A user who has never saved any
  gets the defaults: `ledger`, `pt-PT`, `DD/MM/YYYY`, `Europe/Lisbon`, and both alert kinds on.
- `theme` is `ledger`, `atlantic`, `bento`, `casa`, or `dark`. `locale` is `pt-PT`, the only
  language available. `dateFormat` is `DD/MM/YYYY` or `YYYY-MM-DD`. `timeZone` is an IANA time zone
  name the runtime recognizes. `notifyOverdueRent` and `notifyRenewalReminders` are booleans; see
  [notifications](#implemented-notification-and-calendar-endpoints).
- An empty change, an unknown field, or a value outside those lists returns `422` naming the field,
  and nothing is saved.
- The currency is always EUR and is not a preference.
- The account name is the only account setting. It has 1 to 100 characters after trimming. Only the
  owner can read or change the settings; another member gets `403` and a non-member `404`. A change
  is recorded in the activity log as `account_settings_changed`, without the name.
- These endpoints do not use `If-Match` versions; the last change wins.

## Cross-cutting behavior

- Validate all path parameters, query parameters, headers, and request bodies at the HTTP boundary
  before invoking application use cases.
- Enforce account ownership and relationships in application/domain logic as well as persistence
  constraints; never rely only on client-side validation.
- Use explicit response DTOs and omit fields the caller is not allowed to see.
- Use database transactions for multi-record operations such as creating a contract with tenant
  associations.
- Return `409` for conflicts with the current resource state; include a stable error code that
  allows the client to present a useful message.
- Apply the [rate limits](#rate-limits) to registration, login, verification, invitation, and
  password recovery endpoints.
- Avoid logging passwords, tokens, invitation/reset challenges, document contents, or unnecessary
  personal data.
- Provider failures must map to safe, stable API errors; do not leak runtime, database, storage, or
  email-provider details.
- Add API tests for validation, account isolation, per-area authorization, owner-only operations,
  business invariants, response shapes, and deletion/restoration.

## Open decisions before implementation

1. The password hashing cost on Workers is decided: 100,000 iterations on the Free plan; see
   [Security](SECURITY.md#passwords).
2. Exact schemas and validation rules for every request and response, including addresses, contact
   fields, and account settings.
3. Payment transition rules and date-boundary behavior not settled in the product requirements.
   Contract and maintenance transitions are decided; see the [decision log](DECISIONS.md).
4. Receipt, allocation, credit, reduction, deposit, and rent-change schemas are decided; see the
   [implemented rent endpoints](#implemented-rent-endpoints).
5. Streaming of downloads and paging of the document list. Content verification, delivery
   safeguards, and cleanup are decided; see the
   [implemented document endpoints](#implemented-document-endpoints).
6. User-profile deletion and changing a user's email address.
7. Export requirements for reports and the dashboard. Aggregation windows and partial access are
   decided; see the [dashboard endpoint](#implemented-dashboard-endpoint).
8. Whether signed-in business endpoints need a rate limit.
