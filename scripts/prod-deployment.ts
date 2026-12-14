import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { affectedProjects, allProjects } from './ci-projects.ts';
import { githubJson, isObject, requiredEnvironment } from './github-api.ts';
import { LIST_SEPARATOR, compareVersions, parseVersion } from './release-plan.ts';
import { deployedCommit, deploymentStatus } from './verify-deployment.ts';

export type Operation = 'release' | 'rollback';

// `added`: the running version only has further migrations, which all say that earlier versions work.
export type Compatibility = 'same' | 'added' | 'different' | 'unknown';

export interface ReleaseState {
  tag: string;
  prerelease: boolean;
  draft: boolean;
}

interface Selection {
  operation: string;
  refType: string;
  refName: string;
  releases: ReleaseState[];
}

interface DeploymentChoice {
  operation: string;
  apps: string[];
  live: Record<string, string | null>;
  target: string;
  affectedSince: (commit: string) => string[];
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const RELEASE: Operation = 'release';

const ROLLBACK: Operation = 'rollback';

const TAG_REF_TYPE = 'tag';

const DATABASE_APP = 'api';

const MIGRATIONS_PATH = 'apps/api/migrations';

// The first line of a migration after which the versions before it keep working.
export const SAFE_FOR_EARLIER_VERSIONS = '-- Earlier versions keep working after this migration.';

const ADDED_FILE = 'A';

const SUCCESS = 0;

const RELEASES_PER_PAGE = 100;

const CHECK_COMMAND = 'check';

const PLAN_COMMAND = 'plan';

export function checkSelection({ operation, refType, refName, releases }: Selection): string[] {
  if (operation !== RELEASE && operation !== ROLLBACK) {
    return [`Unknown operation "${operation}"; use ${RELEASE} or ${ROLLBACK}.`];
  }

  const version = refType === TAG_REF_TYPE ? parseVersion(refName) : null;

  if (!version) {
    return [
      `Run this workflow from a version tag such as v1.2.3, not from "${refName}". Branches, including main, are not accepted.`,
    ];
  }

  const release = releases.find((candidate) => candidate.tag === refName && !candidate.draft);

  if (!release) {
    return [
      `${refName} has no TEST pre-release. Only a version verified in TEST can be deployed to PROD.`,
    ];
  }

  if (operation === ROLLBACK) {
    return release.prerelease
      ? [
          `${refName} was never deployed successfully to PROD, so it cannot be a rollback target. Use ${RELEASE} for a new version.`,
        ]
      : [];
  }

  if (!release.prerelease) {
    return [
      `${refName} was already deployed successfully to PROD. To deploy it again, choose ${ROLLBACK}.`,
    ];
  }

  const newer = releases.find((candidate) => {
    const released = candidate.prerelease ? null : parseVersion(candidate.tag);

    return released !== null && compareVersions(released, version) > 0;
  });

  return newer
    ? [
        `${newer.tag} is already released to PROD and is newer than ${refName}. An older pre-release cannot be released.`,
      ]
    : [];
}

export function checkRollback(
  target: string,
  live: Record<string, string | null>,
  compatibility: Compatibility,
): string[] {
  const commits = Object.values(live);

  if (commits.length && commits.every((commit) => commit === target)) {
    return ['PROD already runs this version; there is nothing to roll back.'];
  }

  if (compatibility === 'different') {
    return [
      'The database migrations of this version differ from those of the version running in PROD. The rollback is stopped: restoring the database or reversing migrations is a separate, deliberate operation.',
    ];
  }

  if (compatibility === 'unknown') {
    return [
      'Cannot tell whether this version is compatible with the database of the version running in PROD. The rollback is stopped.',
    ];
  }

  return [];
}

export function migrationsCompatibility(
  liveCommit: string | null,
  target: string,
  cwd = ROOT,
): Compatibility {
  if (!liveCommit) return 'unknown';

  const git = (...args: string[]): string | null => {
    const { status, stdout } = spawnSync('git', args, { cwd, encoding: 'utf8' });

    return status === SUCCESS ? stdout : null;
  };

  // What the running version has that the target does not.
  const changes = git(
    'diff',
    '--no-renames',
    '--name-status',
    target,
    liveCommit,
    '--',
    MIGRATIONS_PATH,
  );

  if (changes === null) return 'unknown';

  const files = changes.split('\n').filter(Boolean);

  if (files.length === 0) return 'same';

  const safe = files.every((line) => {
    const [change, file] = line.split('\t');

    if (change !== ADDED_FILE) return false;

    const [firstLine] = git('show', `${liveCommit}:${file}`)?.split('\n') ?? [];

    return firstLine?.trim() === SAFE_FOR_EARLIER_VERSIONS;
  });

  return safe ? 'added' : 'different';
}

// Nx compares forward in history only: between a newer running commit and an older target it finds
// nothing changed. A rollback therefore deploys every app that does not run the target already.
export function appsToDeploy({
  operation,
  apps,
  live,
  target,
  affectedSince,
}: DeploymentChoice): string[] {
  return apps.filter((app) => {
    const commit = live[app] ?? null;

    if (commit === null) return true;

    if (commit === target) return false;

    if (operation === ROLLBACK) return true;

    return affectedSince(commit).includes(app);
  });
}

function fail(problems: string[]): never {
  console.error(problems.join('\n'));

  process.exit(1);
}

async function listReleases(): Promise<ReleaseState[]> {
  const releases = await githubJson(`/releases?per_page=${RELEASES_PER_PAGE}`);

  if (!Array.isArray(releases)) {
    throw new Error('Unexpected release list from GitHub.');
  }

  return releases.flatMap((release: unknown) =>
    isObject(release) &&
    typeof release.tag_name === 'string' &&
    typeof release.prerelease === 'boolean' &&
    typeof release.draft === 'boolean'
      ? [
          {
            tag: release.tag_name,
            prerelease: release.prerelease,
            draft: release.draft,
          },
        ]
      : [],
  );
}

function liveCommit(app: string, environment: string): string | null {
  try {
    return deployedCommit(deploymentStatus(app, environment));
  } catch {
    return null;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , command] = process.argv;

  const operation = requiredEnvironment('OPERATION');

  if (command === CHECK_COMMAND) {
    const problems = checkSelection({
      operation,
      refType: requiredEnvironment('GITHUB_REF_TYPE'),
      refName: requiredEnvironment('GITHUB_REF_NAME'),
      releases: await listReleases(),
    });

    if (problems.length) fail(problems);

    console.log(`${process.env.GITHUB_REF_NAME} may be deployed (${operation}).`);
  } else if (command === PLAN_COMMAND) {
    const target = requiredEnvironment('GITHUB_SHA');

    const environment = requiredEnvironment('ENVIRONMENT');

    const output = requiredEnvironment('GITHUB_OUTPUT');

    const apps = allProjects()
      .apps.map((app) => app.name)
      .sort();

    const live: Record<string, string | null> = {};

    for (const app of apps) {
      live[app] = liveCommit(app, environment);

      console.log(`${app}: ${environment} runs ${live[app] ?? 'no known version'}.`);
    }

    if (operation === ROLLBACK) {
      const problems = checkRollback(
        target,
        live,
        migrationsCompatibility(live[DATABASE_APP] ?? null, target),
      );

      if (problems.length) fail(problems);
    }

    const selected = appsToDeploy({
      operation,
      apps,
      live,
      target,
      affectedSince: (commit) => {
        try {
          return affectedProjects([`--base=${commit}`, `--head=${target}`]).apps.map(
            (app) => app.name,
          );
        } catch {
          return apps;
        }
      },
    });

    appendFileSync(output, `apps=${selected.join(LIST_SEPARATOR)}\n`);

    console.log(
      selected.length
        ? `Apps to deploy: ${selected.join(', ')}.`
        : 'No app differs from what the environment runs.',
    );
  } else {
    throw new Error(`Use "${CHECK_COMMAND}" or "${PLAN_COMMAND}".`);
  }
}
