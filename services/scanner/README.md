# Malware scanner service

A small HTTP service that checks one file with [ClamAV](https://www.clamav.net/) and says whether it
is clean. The owner chose it for document uploads on 2026-12-13, to run on Google Cloud Run in an EU
region. TEST uses it; PROD has none yet, so uploads stay off there. The API calls it where
`SCANNER_URL` is set; see [Configuration](../../docs/CONFIGURATION.md#test-and-prod-inventory).

## What it does

| Request       | Answer                                                                                                                                                                                                   |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /scan`  | The body is the file. `200` with `{"verdict":"clean"}` or `{"verdict":"infected"}`. Without a complete check there is no verdict: `413` above 25 MB, `422` `EMPTY` or `INCOMPLETE`, and `503` otherwise. |
| `GET /health` | `200` with the date of the signatures, or `503` when they are too old.                                                                                                                                   |

- **Nothing is kept.** The file is held in memory, passed to ClamAV on the same machine, and
  forgotten. Temporary files ClamAV unpacks live in the container's memory. The log has the size,
  the time taken, and the verdict with the name of the signature, never the content or a file name.
- **An unchecked file is never clean.** A file that unpacks to more than ClamAV's limits gives
  `422 INCOMPLETE`, and any failure of ClamAV gives `503`.
- **Password-protected PDFs** are accepted when nothing visible in them matches, because ClamAV
  cannot read what is encrypted.
- **Signatures** are part of the image. Building it downloads the newest ones, or keeps those of the
  ClamAV image when the download fails. The service refuses to scan once they are more than 14 days
  old, so the [deployment workflow](../../docs/workflows/deploy-scanner-to-test/README.md) rebuilds
  it every day.
- **It has no sign-in of its own.** Run it only where the platform checks the caller first.

## Files

- [`src/main.ts`](src/main.ts) starts ClamAV's daemon, waits until it has loaded the signatures, and
  then listens on `PORT` (8080). If the daemon stops, the container stops.
- [`src/scanner-server.ts`](src/scanner-server.ts) is the HTTP server, and
  [`src/clamd.ts`](src/clamd.ts) talks to the daemon.
- [`clamd.conf`](clamd.conf) holds ClamAV's limits, and [`Dockerfile`](Dockerfile) builds the image.

Node.js runs the TypeScript files directly, and the service has no npm dependencies.

## Checks

`npx nx run-many -t lint typecheck test --projects=scanner` needs no Docker: the tests use a
stand-in for ClamAV.

`npx nx run scanner:test-container` needs Docker. It runs
[`src/container-check.ts`](src/container-check.ts), which builds the image, starts it with 4 GB of
memory and one processor, and scans a small file, the harmless standard test virus, and a file of
the largest size an upload may have. It prints the times and the memory used. PR validation runs it
when the service changes.
