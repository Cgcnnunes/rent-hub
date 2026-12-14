# Architecture

## Status

This is the agreed architecture baseline, not a description of implemented code. Keep the
application modular, testable, and replaceable. Add packages or layers only when they have a clear
responsibility.

## System shape

```mermaid
flowchart LR
    Assets[Workers static assets] --> Browser[Responsive Next.js web app]
    Browser --> Http[API HTTP boundary]
    Node[Node.js entry point] --> Http
    Worker[Cloudflare Worker entry point] --> Http
    Http --> App[Application use cases]
    App --> Domain[Domain and entities]
    App --> Ports[Application ports]
    Ports --> Infra[Infrastructure adapters]
    Infra --> D1[Cloudflare D1 initially]
    Infra --> R2[Private Cloudflare R2 initially]
    Infra --> Email[Email and notification providers]
```

The Node.js and Cloudflare Worker entry points must call the same application behavior through
isolated runtime adapters. Local Node.js success does not prove that the Worker runtime supports a
dependency or API.

Maintain a current record of each material Node.js/Workers incompatibility, the affected capability,
its workaround or adapter, and remaining limitations. Validate compatibility in the actual Worker
runtime; do not silently compromise required behavior.

### Current runtime compatibility

The health use case contains no HTTP or runtime dependencies. Both adapters invoke the same Web
`Request`/`Response` handler. API tests exercise a real Node HTTP listener and Miniflare's local
Workerd runtime (compatibility date `2026-07-30`); they do not prove compatibility in a deployed
Worker.

| Capability   | Difference and current handling                                                                                                                                                                                                                                                                                                  | Remaining limitation                                                                                                                                                                                                                                                                                                                   |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HTTP server  | Node uses `node:http` in a separate adapter; Workers supply Web requests to `fetch`.                                                                                                                                                                                                                                             | The local server binds only to `127.0.0.1:8787` and constructs request URLs with `http://localhost` as the origin; do not depend on the original host or scheme.                                                                                                                                                                       |
| Streams      | Node's stream types differ from DOM streams; the adapter bridges request bodies into a Web stream.                                                                                                                                                                                                                               | The Node adapter buffers responses. It is not suitable for large file downloads or production traffic until streaming and resource limits are implemented and tested.                                                                                                                                                                  |
| Logging      | Both runtimes use a small logging port backed by `console`; failures emit fixed event names without request contents or exception details.                                                                                                                                                                                       | Structured context and deployed log retention remain to be designed; no routine health requests are logged.                                                                                                                                                                                                                            |
| Dependencies | The Worker bundle contains only the shared health and HTTP boundary, not the Node adapter.                                                                                                                                                                                                                                       | The health Worker has no provider bindings; test each new dependency or binding in Workerd and the deployed runtime.                                                                                                                                                                                                                   |
| Database     | Adapters implement one small SQL port with single statements and atomic batches. Node uses `node:sqlite`; Workers use a D1 binding. Interactive transactions are not used because D1 has none.                                                                                                                                   | Authentication is the only user. The Worker entry point is not wired to a database; the D1 adapter is exercised in local D1 and through a test fixture in workerd.                                                                                                                                                                     |
| Cryptography | Password hashing, random secrets, and hashes use the Web Crypto API, which both runtimes provide.                                                                                                                                                                                                                                | Local workerd accepts the recommended PBKDF2 cost, but it takes far longer than the 10 ms of CPU that Workers Free allows; unmeasured on a deployed Worker.                                                                                                                                                                            |
| Email        | An application port has a local adapter that writes each message to a file.                                                                                                                                                                                                                                                      | No provider adapter exists, so no deployed environment can send email.                                                                                                                                                                                                                                                                 |
| File storage | A small application port has a Node file-system adapter for local development and tests, storing private files under validated keys, and an R2 adapter for the Worker. Documents use it, behind a malware-scanner port with a local stand-in and, for the Worker, an adapter that calls the scanner service on Google Cloud Run. | It buffers whole files. TEST binds its bucket, but no file has been stored there, because the scanner service is not deployed. Its connection is tested in workerd with Google and the service simulated. Streaming of downloads, and the limits of a deployed Worker must be built and tested before any environment accepts uploads. |

The local account schema is also tested against an isolated Miniflare D1 binding. Its migration
runner uses Node SQLite and is not part of the Worker bundle; a D1 migration/deployment adapter and
application persistence access remain unimplemented.

## Technology decisions

| Concern              | Decision                                                                                 |
| -------------------- | ---------------------------------------------------------------------------------------- |
| Web client           | Next.js and strict TypeScript; responsive web, not native apps                           |
| API transport        | TypeScript using standard Web `Request`/`Response` APIs; no HTTP framework               |
| Backend runtime      | Node.js locally and Cloudflare Workers initially, with runtime-specific entry points     |
| Monorepo             | npm workspaces with Nx for project graph, affected tasks, and task caching               |
| Initial hosting      | Cloudflare, subject to runtime and plan compatibility checks                             |
| Relational database  | Cloudflare D1 initially; SQLite-compatible local development                             |
| File storage         | Cloudflare R2 initially; private by default                                              |
| Web deployment       | Next.js static export served as Workers static assets; no adapter or Next.js server code |
| API deployment shape | Website and API are independent apps; only affected apps should be published             |

Do not use Hono. Do not add a different server framework merely to hide Node.js/Workers
incompatibilities. The web app is built as a Next.js static export and served as static files; see
the [decision record](DECISIONS.md#nextjs-deployment-on-cloudflare-workers) for the prototype
evidence, the unsupported server features, and what remains unverified. Do not add Server Actions,
`proxy.ts`, request-time rendering, or Route Handlers that depend on the request: the browser calls
the API app instead.

## Layers and dependency direction

### Application

Owns use cases, orchestration, input/output DTOs, application validation, mapping, ports for
external capabilities, and transaction coordination. It must not depend directly on a database,
hosting provider, logging provider, or email implementation.

### Domain and entities

Own business rules, invariants, domain services, events, exceptions, and business entities/value
objects such as properties, tenants, contracts, money, addresses, date ranges, and identifiers. Keep
database and API representations out of the domain model.

### Infrastructure

Implements persistence, file storage, authentication, authorization, logging, email, notifications,
external APIs, configuration/secrets access, and runtime/provider integration. Provider-specific
code belongs here or in dedicated adapters.

Use a small provider-independent logging interface with a Cloudflare-compatible implementation
initially. Log important successes and failures with enough context for troubleshooting, rather than
every routine operation. Do not log passwords, tokens, file contents, or unnecessary personal data.
Operational logging is distinct from the user-visible activity log.

### Shared

Contains genuinely reusable types, contracts, constants, errors, utilities, formatting, and
validation primitives. Do not use it as an unowned miscellaneous package or introduce circular
dependencies.

### Delivery boundaries

The web app and API delivery mechanisms depend on application contracts; they do not own business
rules. The frontend never accesses the database or infrastructure bindings directly. Enforce account
and per-area authorization in the API.

## Monorepo organization

The initial repository should grow toward this organization without creating empty packages
prematurely:

```text
apps/
  web/                 Next.js client
  api/                 HTTP boundary and Node/Workers entry points
services/
  scanner/             Malware scanner container, outside Cloudflare
packages/
  application/         Use cases, DTOs, and ports
  domain/              Business rules, entities, and value objects
  infrastructure/      D1/R2 and other provider adapters
  shared/              Cross-cutting contracts and utilities
  localization/        Dictionaries and locale-aware formatting
  configuration/       Shared TypeScript, lint, and format configuration
database/
  migrations/
docs/
infrastructure/
  cloudflare/
    test/
    prod/
```

Nx should model dependencies and task inputs so that:

- A web-only change builds, tests, and publishes only the web app.
- An API-only change builds, tests, and publishes only the API.
- A shared-package change affects each dependent app.
- Unaffected work can be restored from cache.

Remote caching is optional and must be configured only after its provider, cost, and secret handling
are selected.

## Data and provider boundaries

- Use relational tables, foreign keys, indexes, constraints, and explicit migrations.
- Keep database-specific SQL and behavior in persistence adapters.
- Do not expose database entities as API contracts.
- Keep file bytes in private object storage; store metadata and storage keys in the database.
- Define provider interfaces only for real dependencies or required replacement points.
- Keep TEST and PROD accounts, databases, buckets, credentials, and customer data separate.

## Data location

The current hosting preference is Cloudflare Free. Choose EU storage options where supported, but do
not claim EU-only request processing. Verify current plan capabilities and the actual location
guarantees of each service before provisioning production resources. This preference is not a
legal-compliance certification.

Cloudflare's
[R2 data-location documentation](https://developers.cloudflare.com/r2/reference/data-location/)
distinguishes best-effort location hints from jurisdictional restrictions. Jurisdictions are fixed
when a database or bucket is created, and the documentation does not state whether the Free plan
allows them; see the [plan verification](DECISIONS.md#cloudflare-free-plan-verification). The
[Data Localization Suite](https://developers.cloudflare.com/data-localization/) is an Enterprise
paid add-on and is not part of the current Free-plan assumption.
