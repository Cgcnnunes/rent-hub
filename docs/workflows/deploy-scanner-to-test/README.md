# Deploy scanner to TEST

## Purpose

[`deploy-scanner-to-test.yml`](../../../.github/workflows/deploy-scanner-to-test.yml) builds the
[malware scanner service](../../../services/scanner/README.md) with the newest virus signatures,
checks the image, and deploys it with a
[shared action](../../../.github/actions/deploy-scanner/action.yml) to Google Cloud Run for TEST.
The [PROD guide](../deploy-scanner-to-prod/README.md) describes the PROD scanner.

## Trigger and concurrency

Runs when a push to `main` changes `services/scanner` or the workflow, every day at 04:17 UTC, and
by hand. The daily run renews the signatures, which are part of the image. A run started by hand
from another branch does nothing.

All runs share the concurrency group `deploy-scanner-to-test`. A running deployment is never
cancelled; of the runs that wait, GitHub keeps the newest.

GitHub turns off the schedule of a public repository after 60 days without activity. The service
refuses to scan once its signatures are more than 14 days old, so uploads then stop instead of
accepting files checked against old signatures.

## Inputs and outputs

- Uses no secret. GitHub's own identity token (`id-token: write`) is exchanged at Google for the
  service account `scanner-deployer`. Google accepts it only from the `main` branch of this
  repository.
- That account may publish images to the `rent-hub` repository and deploy the `scanner` service. It
  cannot change who may call the service.
- Externally visible effects: one image in Artifact Registry and one Cloud Run revision in the
  Google project `rent-hub-test`, in `europe-west1`. Google keeps the two newest images and deletes
  the others once they are a day old.
- Creates no version, tag, or GitHub release.

## Flow

```mermaid
flowchart TD
    Start[Push, schedule or by hand] --> Branch{Is it main?}
    Branch -->|No| Skipped[Nothing runs]
    Branch -->|Yes| Build[Build the image and scan files in it]
    Build --> SignIn[Sign in to Google]
    SignIn --> Publish[Publish the image]
    Publish --> Deploy[Deploy it to Cloud Run]
    Deploy --> Private[Check that it refuses anonymous callers]
```

The image that is published is the one that was checked:
[`container-check.ts`](../../../services/scanner/src/container-check.ts) scans a small file, the
harmless standard test virus, and a file of the largest upload size in it first.

## Failure and troubleshooting

A failure before the deployment step leaves the running version in place. Cloud Run also keeps the
previous version when the new one does not start.

| Failed step            | Likely cause                                                                   |
| ---------------------- | ------------------------------------------------------------------------------ |
| Build and scan         | The ClamAV image or its signature download is unavailable; run it again later. |
| Sign in to Google      | The trust in the repository or the service account was changed or removed.     |
| Publish or deploy      | A missing role, or billing stopped, for example because the free trial ended.  |
| Refuse anonymous calls | The service became public. Remove `allUsers` from its callers at once.         |

## Verification

`npx nx run scanner:test-container` runs the same build and check on a computer with Docker, and PR
validation runs it when the service changes. Signing in, publishing, and deploying can only be
checked by a run on `main`.

## Related documentation

- [Set up the malware scanner](../../RUNBOOKS.md#set-up-the-malware-scanner)
- [Configuration](../../CONFIGURATION.md#test-and-prod-inventory)
- [Security](../../SECURITY.md)
