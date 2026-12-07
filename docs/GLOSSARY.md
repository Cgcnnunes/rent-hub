# Glossary

| Term                 | Meaning                                                                                                                                                                      |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Account              | Container that owns a landlord's portfolio and its business records.                                                                                                         |
| Account owner        | User who created/owns an account and may manage its members and access.                                                                                                      |
| Magic number or word | An unexplained number or string literal in code whose meaning is not given by a named constant.                                                                              |
| Jurisdiction         | Cloudflare setting, fixed when a D1 database or R2 bucket is created, that keeps its stored data in a region such as the EU. It does not limit where requests are processed. |
| Location hint        | Cloudflare's best-effort preference for where a database or bucket is placed; not a guarantee.                                                                               |
| Member               | User who belongs to an account, either as its owner or by invitation. A user may belong to multiple accounts.                                                                |
| Local seed data      | Deterministic, fictional records with `synthetic-` identifiers added to the local database for development; never real customer data.                                        |
| Migration ledger     | Local database record of applied schema migrations and their checksums, used to detect changes to migration history.                                                         |
| No access            | The member cannot use or view a specific application area.                                                                                                                   |
| Viewer               | A member who can view records in an assigned area but cannot change them.                                                                                                    |
| Editor               | A member who can view, add, change, and delete records in an assigned area.                                                                                                  |
| Local outbox         | Directory inside `apps/api/.local/` where the local API writes each email as a text file instead of sending it.                                                              |
| Rentable room        | A landlord-named space within a property that can have its own contract and shares the property's address.                                                                   |
| Contract signer      | A person recorded as signing a rental contract; other household occupants are not signers.                                                                                   |
| Rent receipt         | A manually recorded cash payment that may be allocated across expected rent payments for a contract.                                                                         |
| Rent reduction       | A recorded non-cash reduction agreed for a specific expected rent payment, distinct from money received.                                                                     |
| Archived property    | An inactive, read-only property whose history is retained until restored, distinct from a soft-deleted property.                                                             |
| Static export        | Next.js build output of plain HTML, JavaScript, and other files with no Next.js server; the form in which the web app is served.                                             |
| Session              | A signed-in period recorded in the database and identified by a random secret in a browser cookie; it can be ended at any time.                                              |
| Challenge            | A single-use secret sent by email to confirm an address, reset a password, accept an invitation, or accept ownership.                                                        |
| TEST                 | Isolated environment for integration, acceptance, and deployment verification.                                                                                               |
| PROD                 | Live production environment.                                                                                                                                                 |
| Synthetic user       | Controlled test identity that uses the normal authentication flow and is not an authentication bypass.                                                                       |
| Affected app         | An app whose own inputs or dependent shared packages changed, as determined by the Nx project/task graph.                                                                    |
| Workerd              | Cloudflare's Workers runtime, used locally through Miniflare to test Worker behavior.                                                                                        |
| Pre-release          | GitHub release created after successful TEST deployment and verification, before PROD promotion.                                                                             |
| Intentional rollback | An explicitly selected PROD deployment of an older tag previously deployed successfully to PROD, subject to database compatibility checks.                                   |
