import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { githubJson, isObject, requiredEnvironment } from './github-api.ts';

export type ReleaseType = 'Major' | 'Minor' | 'Patch';

export interface Version {
  major: number;
  minor: number;
  patch: number;
}

export interface Change {
  commit: string;
  subject: string;
  pullRequest: number | null;
  releaseType: ReleaseType;
  selected: boolean;
}

interface Notes {
  tag: string;
  previousTag: string | null;
  commit: string;
  releaseType: ReleaseType;
  changes: Change[];
  deployed: string[];
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const TAG_PATTERN = /^v(\d+)\.(\d+)\.(\d+)$/u;

const RELEASE_TYPE_PATTERN =
  /^[ \t]*-[ \t]+\[x\][ \t]+(Major|Minor|Patch)[ \t\r]*$/gimu;

const RELEASE_TYPES: ReleaseType[] = ['Major', 'Minor', 'Patch'];

const DEFAULT_RELEASE_TYPE: ReleaseType = 'Patch';

const INITIAL_VERSION: Version = { major: 0, minor: 0, patch: 0 };

const MAIN_BRANCH = 'main';

const SHORT_COMMIT_LENGTH = 7;

const NOTES_FILE_OPTION = '--notes-file';

const DEPLOYED_OPTION = '--deployed';

const FIELD_SEPARATOR = '\t';

export const LIST_SEPARATOR = ',';

export function parseVersion(tag: string): Version | null {
  const match = TAG_PATTERN.exec(tag);

  if (!match) return null;

  const [, major, minor, patch] = match;

  return { major: Number(major), minor: Number(minor), patch: Number(patch) };
}

export function formatTag({ major, minor, patch }: Version): string {
  return `v${major}.${minor}.${patch}`;
}

export function compareVersions(left: Version, right: Version): number {
  return (
    left.major - right.major ||
    left.minor - right.minor ||
    left.patch - right.patch
  );
}

export function latestTag(tags: string[]): string | null {
  let latest: Version | null = null;

  for (const tag of tags) {
    const version = parseVersion(tag);

    if (version && (!latest || compareVersions(version, latest) > 0)) {
      latest = version;
    }
  }

  return latest ? formatTag(latest) : null;
}

export function selectedReleaseType(body: string | null): ReleaseType | null {
  const selected = [...(body ?? '').matchAll(RELEASE_TYPE_PATTERN)].map(
    ([, name]) => name.toLowerCase(),
  );

  if (selected.length !== 1) return null;

  return (
    RELEASE_TYPES.find((type) => type.toLowerCase() === selected[0]) ?? null
  );
}

export function highestReleaseType(types: ReleaseType[]): ReleaseType {
  return (
    RELEASE_TYPES.find((type) => types.includes(type)) ?? DEFAULT_RELEASE_TYPE
  );
}

export function nextVersion(
  current: Version | null,
  type: ReleaseType,
): Version {
  const { major, minor, patch } = current ?? INITIAL_VERSION;

  if (type === 'Major') return { major: major + 1, minor: 0, patch: 0 };

  if (type === 'Minor') return { major, minor: minor + 1, patch: 0 };

  return { major, minor, patch: patch + 1 };
}

export function renderNotes({
  tag,
  previousTag,
  commit,
  releaseType,
  changes,
  deployed,
}: Notes): string {
  const lines = changes.map((change) => {
    const source =
      change.pullRequest === null
        ? `\`${change.commit.slice(0, SHORT_COMMIT_LENGTH)}\``
        : `#${change.pullRequest}`;

    const type = change.selected
      ? change.releaseType
      : `${change.releaseType} (no single release type found)`;

    return `- ${source} ${change.subject} — ${type}`;
  });

  return [
    `TEST pre-release ${tag} of commit \`${commit}\`.`,
    '',
    `- Release type: ${releaseType}, the highest of the changes below.`,
    `- Previous version: ${previousTag ?? 'none'}.`,
    `- Deployed to TEST: ${deployed.length ? deployed.join(', ') : 'no app changed'}.`,
    '',
    '## Changes',
    '',
    ...(lines.length ? lines : ['- None.']),
    '',
  ].join('\n');
}

export function isIncluded(commit: string, tag: string, cwd = ROOT): boolean {
  const { status } = spawnSync(
    'git',
    ['merge-base', '--is-ancestor', commit, tag],
    { cwd },
  );

  if (status === 0) return true;

  if (status === 1) return false;

  throw new Error(`Cannot compare ${commit} with ${tag}.`);
}

function git(args: string[]): string {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
}

function option(name: string): string | null {
  const index = process.argv.indexOf(name);

  return index < 0 ? null : (process.argv[index + 1] ?? null);
}

async function describeChange(
  commit: string,
  subject: string,
): Promise<Change> {
  const pulls = await githubJson(`/commits/${commit}/pulls`);

  const merged = (Array.isArray(pulls) ? pulls : []).find(
    (pull: unknown) =>
      isObject(pull) &&
      typeof pull.merged_at === 'string' &&
      isObject(pull.base) &&
      pull.base.ref === MAIN_BRANCH,
  );

  if (!isObject(merged) || typeof merged.number !== 'number') {
    return {
      commit,
      subject,
      pullRequest: null,
      releaseType: DEFAULT_RELEASE_TYPE,
      selected: false,
    };
  }

  const type = selectedReleaseType(
    typeof merged.body === 'string' ? merged.body : null,
  );

  return {
    commit,
    subject: typeof merged.title === 'string' ? merged.title : subject,
    pullRequest: merged.number,
    releaseType: type ?? DEFAULT_RELEASE_TYPE,
    selected: type !== null,
  };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const commit = requiredEnvironment('GITHUB_SHA');

  const output = requiredEnvironment('GITHUB_OUTPUT');

  const previousTag = latestTag(git(['tag', '--list']).split('\n'));

  if (previousTag && isIncluded(commit, previousTag)) {
    appendFileSync(output, 'superseded=true\n');

    console.log(`${previousTag} already contains ${commit}.`);
  } else {
    const range = previousTag ? `${previousTag}..${commit}` : commit;

    const log = git([
      'log',
      '--first-parent',
      '--reverse',
      `--format=%H${FIELD_SEPARATOR}%s`,
      range,
    ]);

    const changes: Change[] = [];

    for (const line of log.split('\n').filter(Boolean)) {
      const [hash, ...subject] = line.split(FIELD_SEPARATOR);

      changes.push(await describeChange(hash, subject.join(FIELD_SEPARATOR)));
    }

    const releaseType = highestReleaseType(
      changes.map((change) => change.releaseType),
    );

    const tag = formatTag(
      nextVersion(previousTag ? parseVersion(previousTag) : null, releaseType),
    );

    const base = previousTag ? git(['rev-list', '-n', '1', previousTag]) : '';

    appendFileSync(output, `superseded=false\nbase=${base}\nversion=${tag}\n`);

    console.log(`${tag}: ${releaseType}, ${changes.length} change(s).`);

    const notesFile = option(NOTES_FILE_OPTION);

    if (notesFile) {
      writeFileSync(
        notesFile,
        renderNotes({
          tag,
          previousTag,
          commit,
          releaseType,
          changes,
          deployed: (option(DEPLOYED_OPTION) ?? '')
            .split(LIST_SEPARATOR)
            .filter(Boolean),
        }),
      );
    }
  }
}
