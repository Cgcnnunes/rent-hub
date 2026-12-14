# Changelog

This file records the changes that reached PROD, newest first. Each version's GitHub release lists
its pull requests.

## v0.34.0 — 2026-12-14

- Documents can be uploaded on PROD: PDF, JPEG, and PNG files up to 20 MB, kept privately in the EU.
- Every uploaded file is checked for viruses before it is kept, and refused when the check is not
  possible.
- Uploads stop at 8 GB for all accounts together, and the owner receives an email from 7 GB.
- The owner receives an email before Google's free trial, which the virus check uses, ends.
- The development tools no longer install a `ws` version with a known vulnerability.
- A rollback was practised on PROD, and the runbook records the result.

## v0.28.5 — 2026-12-13

- The development tools no longer install a `minimatch` version with known vulnerabilities.

## v0.28.3 — 2026-12-13

- A rollback of PROD deploys the older version; before, it succeeded without deploying anything.
- Going back to earlier data was practised on TEST, and the runbook records the result.
- The browser journeys also run on the Node server, where they save, download, delete, and recover a
  document.

## v0.28.0 — 2026-12-13

- A page lists the records deleted in the last 30 days and recovers them.
- The browser journeys cover an invited member's refused access and restoring deleted records.
- The repository uses the shared commit-message and formatting configuration.
- The runbooks cover database copies and recovery, restoring records, account access, and incidents.

## v0.27.0 — 2026-12-11

- The owner receives an email before the free Cloudflare allowances run out.

## v0.26.0 — 2026-12-11

The first version whose API and database can be used on PROD. It includes everything since `v0.2.3`.

- Registration, email verification, sign-in, and password recovery, with emails from `cgcn.app`.
- Account members, invitations, and per-area access.
- Properties, rooms, tenants, and rental contracts.
- Rent schedules, payments, deposits, and proposed rent changes.
- Property expenses and maintenance.
- Notifications, calendar, reports, activity, and the dashboard.
- Private documents, with uploads off until file storage and a malware scanner exist.
- The website at `https://rent.cgcn.app`.

## v0.2.3 — 2026-12-08

- First PROD deployment: the API's health check and the website's static pages.
