# Releases and Versioning

## Versioning

Use Semantic Versioning with Git tags in the form `vMAJOR.MINOR.PATCH`:

- **Major:** increment MAJOR and reset MINOR and PATCH to zero.
- **Minor:** increment MINOR and reset PATCH to zero.
- **Patch:** increment PATCH.

The pull request must select exactly one release type: Major, Minor, or Patch. PR validation must
reject missing or multiple selections. A
[Dependabot pull request](DEVELOPMENT.md#dependency-updates) is the exception: it has no selection
and counts as Patch.

For a release containing multiple merged PRs, apply the highest selected type once: Major takes
precedence over Minor, which takes precedence over Patch. Calculate the next version from the latest
successfully created release or TEST pre-release, even if the latter has not yet been deployed to
PROD. For example, Patch and Minor changes after `v1.2.3` produce `v1.3.0`; a further Patch after a
successful `v1.3.0` TEST pre-release produces `v1.3.1`. Include all PRs in that release in its
notes.

## Release lifecycle

1. Merge a validated pull request into `main`.
2. Deploy affected applications to TEST and run required verification.
3. After successful TEST deployment and verification, create a GitHub pre-release tag with notes
   generated from merged PRs and their selected release types.
4. Manually dispatch PROD deployment using an eligible Git tag.
5. After successful PROD deployment and verification, promote the corresponding pre-release to a
   GitHub release without changing the tag.
6. Update `CHANGELOG.md` as the historical record of released changes.

Failed deployments do not create or promote a successful release. A failed PROD attempt remains
retryable. An explicit rollback can redeploy an older release previously successful in PROD, subject
to the safeguards in [Deployment and Environments](DEPLOYMENT.md); it does not create or promote a
duplicate release.

## Release notes

The [TEST deployment workflow](workflows/deploy-to-test/README.md) writes the notes of each
pre-release with [`release-plan.ts`](../scripts/release-plan.ts). They state the deployed commit,
the release type applied, the previous version, the apps deployed to TEST, and every included pull
request with its selected release type.

Migration, deployment, or operational notes are not added automatically; edit the pre-release on
GitHub to add them.

## How the version is calculated

- The previous version is the highest `vMAJOR.MINOR.PATCH` tag, whether its GitHub release is still
  a pre-release or has been promoted.
- The included changes are the commits on `main` after that tag, up to the deployed commit. A run
  that failed created no tag, so its changes are included in the next successful run.
- Each change's type is the one selected in its merged pull request. A commit without a merged pull
  request, or whose pull request does not select exactly one type, counts as Patch and is marked in
  the notes.
- With no earlier version, the calculation starts from `v0.0.0` and includes the whole history of
  `main`, so the first pre-release is `v0.1.0`.

Steps 4 and 5 of the lifecycle above are performed by the
[PROD deployment workflow](workflows/deploy-to-prod/README.md), which the owner starts by hand and
approves. It promotes the pre-release without changing its tag or notes. `CHANGELOG.md` is updated
by hand.

A version can skip PROD: releasing `v0.3.0` also delivers the changes of an unreleased `v0.2.0`,
whose pre-release then stays as it is and can no longer be released.
