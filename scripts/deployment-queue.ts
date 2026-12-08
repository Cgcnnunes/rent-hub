import path from 'node:path';
import { setTimeout as sleepFor } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { githubJson, isObject, requiredEnvironment } from './github-api.ts';

export interface QueuedRun {
  id: number;
  startedAt: string;
  status: string;
}

interface WaitOptions {
  current: QueuedRun;
  listRuns: () => Promise<QueuedRun[]>;
  sleep: (milliseconds: number) => Promise<unknown>;
  now: () => number;
  report: (message: string) => void;
  intervalMs?: number;
  timeoutMs?: number;
}

const COMPLETED_STATUS = 'completed';

const MS_PER_SECOND = 1000;

const SECONDS_PER_MINUTE = 60;

const POLL_INTERVAL_SECONDS = 15;

const TIMEOUT_MINUTES = 60;

const POLL_INTERVAL_MS = POLL_INTERVAL_SECONDS * MS_PER_SECOND;

const TIMEOUT_MS = TIMEOUT_MINUTES * SECONDS_PER_MINUTE * MS_PER_SECOND;

const RUNS_PER_PAGE = 100;

export function runsAhead(runs: QueuedRun[], current: QueuedRun): QueuedRun[] {
  const currentStart = Date.parse(current.startedAt);

  return runs.filter((run) => {
    if (run.id === current.id || run.status === COMPLETED_STATUS) return false;

    const start = Date.parse(run.startedAt);

    return (
      start < currentStart || (start === currentStart && run.id < current.id)
    );
  });
}

export async function waitForTurn({
  current,
  listRuns,
  sleep,
  now,
  report,
  intervalMs = POLL_INTERVAL_MS,
  timeoutMs = TIMEOUT_MS,
}: WaitOptions): Promise<void> {
  const deadline = now() + timeoutMs;

  for (;;) {
    const ahead = runsAhead(await listRuns(), current);

    if (!ahead.length) return;

    const ids = ahead.map((run) => run.id).join(', ');

    if (now() >= deadline) {
      throw new Error(`Timed out waiting for earlier runs: ${ids}.`);
    }

    report(`Waiting for earlier runs: ${ids}.`);

    await sleep(intervalMs);
  }
}

export function toQueuedRun(value: unknown): QueuedRun {
  if (
    !isObject(value) ||
    typeof value.id !== 'number' ||
    typeof value.run_started_at !== 'string' ||
    typeof value.status !== 'string'
  ) {
    throw new Error('Unexpected workflow run data from GitHub.');
  }

  return {
    id: value.id,
    startedAt: value.run_started_at,
    status: value.status,
  };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const runId = requiredEnvironment('GITHUB_RUN_ID');

  const run = await githubJson(`/actions/runs/${runId}`);

  if (!isObject(run) || typeof run.workflow_id !== 'number') {
    throw new Error('Unexpected workflow run data from GitHub.');
  }

  const workflowRuns = `/actions/workflows/${run.workflow_id}/runs?per_page=${RUNS_PER_PAGE}`;

  await waitForTurn({
    current: toQueuedRun(run),
    listRuns: async () => {
      const list = await githubJson(workflowRuns);

      if (!isObject(list) || !Array.isArray(list.workflow_runs)) {
        throw new Error('Unexpected workflow run list from GitHub.');
      }

      return list.workflow_runs.map(toQueuedRun);
    },
    sleep: sleepFor,
    now: Date.now,
    report: console.log,
  });

  console.log('No earlier run is in progress.');
}
