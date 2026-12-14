# Rent Hub

Rent Hub is a property-management web application for landlords, initially focused on Portugal. It
is intended to bring property, tenant, contract, payment, expense, maintenance, document,
notification, and reporting workflows into one place.

> **Project status:** in use on TEST and PROD. Properties, tenants, contracts, rent, expenses,
> maintenance, notifications, calendar, reports, and account access work. Document uploads work on
> TEST and start on PROD with its next release. Merges to `main` deploy to TEST; a verified version
> reaches PROD through a manually started and approved workflow.

## Initial product defaults

- Language and locale: Portuguese (Portugal), `pt-PT`
- Currency: EUR
- Date display: `DD/MM/YYYY`
- Timezone: `Europe/Lisbon`
- Client: responsive website for desktop, tablet, and mobile
- Source control: public GitHub repository, default branch `main`
- License: no open-source license is granted

## Documentation

- [Product requirements](docs/PRODUCT.md)
- [UI design direction and illustrative concept](docs/UI-DESIGN.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Decision log](docs/DECISIONS.md)
- [Database model](docs/DATABASE.md)
- [API contracts](docs/API.md)
- [Development workflow](docs/DEVELOPMENT.md)
- [Git hooks guide](docs/HOOKS.md)
- [Script reference](scripts/README.md)
- [PR validation workflow](docs/workflows/execute-pr-validation/README.md)
- [TEST deployment workflow](docs/workflows/deploy-to-test/README.md)
- [TEST scanner deployment workflow](docs/workflows/deploy-scanner-to-test/README.md)
- [PROD deployment workflow](docs/workflows/deploy-to-prod/README.md)
- [PROD scanner deployment workflow](docs/workflows/deploy-scanner-to-prod/README.md)
- [Workflow and script documentation standard](docs/DOCUMENTATION.md)
- [Testing strategy](docs/TESTING.md)
- [Deployment and environments](docs/DEPLOYMENT.md)
- [Security and data handling](docs/SECURITY.md)
- [Configuration](docs/CONFIGURATION.md)
- [Operational runbooks](docs/RUNBOOKS.md)
- [Releases](docs/RELEASES.md)
- [Glossary](docs/GLOSSARY.md)
- [Contribution guide](CONTRIBUTING.md)

## Repository status

The [public GitHub repository](https://github.com/Cgcnnunes/rent-hub) uses an npm/Nx workspace with
an initial Next.js page, API health handler, and shared packages. See
[Development workflow](docs/DEVELOPMENT.md) for verified commands and remaining foundation work.

## Source use

This repository is public for viewing and intentionally has no license file. No permission to reuse,
distribute, or create derivative works is granted by this repository. Public visibility is not the
same as an open-source license.
