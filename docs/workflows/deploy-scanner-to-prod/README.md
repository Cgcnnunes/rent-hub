# Deploy scanner to PROD

## Purpose

[`deploy-scanner-to-prod.yml`](../../../.github/workflows/deploy-scanner-to-prod.yml) keeps the
[malware scanner service](../../../services/scanner/README.md) of PROD on the code that was released
to PROD last, with virus signatures of the day.

## Trigger and concurrency

Runs after each successful run of [Deploy to PROD](../deploy-to-prod/README.md), every day at 04:47
UTC, and by hand. A run started by hand from another branch does nothing.

**It does not wait for the owner's approval.** New scanner code reaches it only through a PROD
release, which the owner approves; a daily run changes the signatures and the base image, and a
daily approval would not be practical. All runs share the concurrency group
`deploy-scanner-to-prod`.

The notes about the schedule in the [TEST guide](../deploy-scanner-to-test/README.md) apply here
too.

## Inputs and outputs

- Reads the latest release that is not a pre-release, and builds the scanner from its tag. The
  workflow and its [shared action](../../../.github/actions/deploy-scanner/action.yml) come from
  `main`.
- Uses no secret. Google accepts GitHub's identity token (`id-token: write`) only from the `main`
  branch of this repository, for an account that can publish the image and deploy this one service.
- Externally visible effects: one image in Artifact Registry and one Cloud Run revision in the
  Google project `rent-hub-prod`, in `europe-west1`.
- Creates no version, tag, or GitHub release.

## Flow

```mermaid
flowchart TD
    Start[PROD release, schedule or by hand] --> Allowed{On main, and the release succeeded?}
    Allowed -->|No| Skipped[Nothing runs]
    Allowed -->|Yes| Release[Find the version released last]
    Release --> Found{Does it have the scanner?}
    Found -->|No| Nothing[Nothing is deployed]
    Found -->|Yes| Build[Build the image and scan files in it]
    Build --> Deploy[Publish and deploy that image]
    Deploy --> Private[Check that it refuses anonymous callers]
```

After a rollback of PROD the scanner stays on the newest released version, because older versions of
the API work with it.

## Failure and troubleshooting

See the [TEST guide](../deploy-scanner-to-test/README.md#failure-and-troubleshooting). A failed run
leaves the running version in place; uploads stop once its signatures are more than 14 days old.

## Verification

The shared action is verified by the TEST workflow. Choosing the released version, signing in, and
deploying to PROD can only be checked by a run on `main`. The run after the release of `v0.34.0` on
2026-12-14 did all three, and the service then refused an anonymous caller. The daily run has not
happened yet.

## Related documentation

- [Deploy to PROD](../deploy-to-prod/README.md)
- [Set up the malware scanner](../../RUNBOOKS.md#set-up-the-malware-scanner)
- [Configuration](../../CONFIGURATION.md#test-and-prod-inventory)
