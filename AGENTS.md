# Project Guidelines

This repository is in the foundation phase. Do not describe planned behavior, commands, or
infrastructure as implemented until the corresponding code and configuration exist.

## Before changing the project

- Read the relevant product and technical documentation in [`docs/`](docs/).
- Keep changes within the documented layer and package boundaries.
- Update relevant documentation and the glossary when behavior or terminology changes.
- When proposing a UI, always present four variants for the user to choose from.

## Architecture constraints

- The web client is a responsive Next.js and TypeScript application built as a static export; do not
  add Next.js server features that a static export cannot provide.
- The API uses TypeScript and standard Web `Request`/`Response` APIs; do not add Hono or another
  server framework.
- Keep business rules independent of HTTP, Node.js, Cloudflare, database, and storage
  implementations.
- Isolate Node.js and Cloudflare Worker entry points and provider-specific code behind adapters.
- Nx is the selected monorepo task orchestrator; npm is the package manager.
- Check Cloudflare runtime compatibility feature by feature. Passing on local Node.js is not proof
  that code works on Workers.

## Quality and safety

- Use strict TypeScript; do not use `any` or unsafe assertions.
- Do not use magic numbers or magic words: give meaningful literals a named constant, and name
  module-level constants in `UPPER_CASE`. Group values of the same kind in a shared `PascalCase`
  object with the `Enum` suffix, such as `HttpMethodEnum`, and define each value once; values the
  API and website share come from `@rent-hub/contracts`. See the
  [code conventions](docs/DEVELOPMENT.md#code-conventions).
- Keep each function within SonarJS's cognitive complexity limit of 15, and do not copy code:
  `npm run lint` runs the SonarJS rules and the jscpd duplication check, tests included. State the
  reason for every exception. See the [code conventions](docs/DEVELOPMENT.md#code-conventions).
- Import another folder only through its `index.ts`; files in the same folder import each other
  directly. Keep Node.js-only modules out of folders the Worker imports.
- Validate external input at system boundaries and enforce authorization in the backend.
- Never commit secrets, real customer data, or production credentials.
- Use the testing and deployment requirements in [`docs/TESTING.md`](docs/TESTING.md) and
  [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Current status

An initial npm/Nx workspace exists; consult the development documentation for verified commands and
outstanding foundation work.
