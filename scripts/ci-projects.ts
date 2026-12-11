import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

interface Project {
  name: string;
  root: string;
  targets: Record<string, unknown>;
}

const require = createRequire(import.meta.url);

const WORKSPACE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

const NX_BIN = path.resolve(
  path.dirname(require.resolve('nx/package.json')),
  require('nx/package.json').bin.nx,
);

const APP_ROOT_PREFIX = 'apps/';

const BROWSER_TARGET = 'test-e2e';

const ALL_PROJECTS_OPTION = '--all';

const AFFECTED_OPTION = '--affected';

// Apps are deployed; every other project is checked as a shared project. Any project with
// browser tests, such as the full-stack journeys under tests/, also gets a browser job.
export function splitProjects(projects: Project[]): {
  apps: { name: string; browser: boolean }[];
  browser: string[];
  packages: string[];
} {
  const apps: { name: string; browser: boolean }[] = [];

  const browser: string[] = [];

  const packages: string[] = [];

  for (const project of projects) {
    const hasBrowserTests = BROWSER_TARGET in project.targets;

    if (hasBrowserTests) browser.push(project.name);

    if (project.root.startsWith(APP_ROOT_PREFIX)) {
      apps.push({ name: project.name, browser: hasBrowserTests });
    } else {
      packages.push(project.name);
    }
  }

  return { apps, browser, packages };
}

function selectProjects(args: string[]): ReturnType<typeof splitProjects> {
  const runNx = (command: string[]): string =>
    execFileSync(process.execPath, [NX_BIN, ...command], {
      cwd: WORKSPACE_ROOT,
      encoding: 'utf8',
      env: { ...process.env, NX_DAEMON: 'false' },
    });

  const names: string[] = JSON.parse(
    runNx(['show', 'projects', '--json', ...args]),
  );

  const projects: Project[] = names.map((name) => {
    const project: Project = JSON.parse(
      runNx(['show', 'project', name, '--json']),
    );

    if (
      project.name !== name ||
      typeof project.root !== 'string' ||
      !project.targets
    ) {
      throw new Error(`Invalid Nx project metadata for ${name}.`);
    }

    return project;
  });

  return splitProjects(projects);
}

export function affectedProjects(
  args: string[] = [],
): ReturnType<typeof splitProjects> {
  return selectProjects([AFFECTED_OPTION, ...args]);
}

export function allProjects(): ReturnType<typeof splitProjects> {
  return selectProjects([]);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const output = process.env.GITHUB_OUTPUT;

  const all = process.argv.includes(ALL_PROJECTS_OPTION);

  if (!output || (!all && (!process.env.NX_BASE || !process.env.NX_HEAD))) {
    throw new Error(
      `GITHUB_OUTPUT is required, and NX_BASE and NX_HEAD unless ${ALL_PROJECTS_OPTION} is given.`,
    );
  }

  const { apps, browser, packages } = all ? allProjects() : affectedProjects();

  appendFileSync(
    output,
    [
      `apps=${JSON.stringify(apps)}`,
      `browser_apps=${JSON.stringify(browser)}`,
      `packages=${JSON.stringify(packages)}`,
      '',
    ].join('\n'),
  );
}
