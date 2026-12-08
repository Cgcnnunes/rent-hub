import assert from 'node:assert/strict';
import { test } from 'node:test';

import { runsAhead, toQueuedRun, waitForTurn } from './deployment-queue.ts';
import type { QueuedRun } from './deployment-queue.ts';

const EARLY = '2026-12-08T10:00:00Z';

const LATE = '2026-12-08T10:05:00Z';

function run(id: number, startedAt: string, status = 'in_progress'): QueuedRun {
  return { id, startedAt, status };
}

test('waits for unfinished runs that started earlier', () => {
  const current = run(3, LATE);

  assert.deepEqual(
    runsAhead(
      [run(1, EARLY), run(2, EARLY, 'queued'), current, run(4, LATE)],
      current,
    ).map((other) => other.id),
    [1, 2],
  );
});

test('ignores completed runs and later runs', () => {
  const current = run(2, EARLY);

  assert.deepEqual(
    runsAhead([run(1, EARLY, 'completed'), current, run(3, LATE)], current),
    [],
  );
});

test('orders runs that started at the same time by identifier', () => {
  assert.deepEqual(
    runsAhead([run(1, EARLY), run(2, EARLY)], run(2, EARLY)).map(
      (other) => other.id,
    ),
    [1],
  );

  assert.deepEqual(
    runsAhead([run(1, EARLY), run(2, EARLY)], run(1, EARLY)),
    [],
  );
});

test('a re-run of an old run queues behind a newer run in progress', () => {
  const rerun = run(1, LATE);

  assert.deepEqual(
    runsAhead([rerun, run(2, EARLY)], rerun).map((other) => other.id),
    [2],
  );
});

test('polls until earlier runs finish', async () => {
  const current = run(2, LATE);

  const answers = [
    [run(1, EARLY), current],
    [run(1, EARLY), current],
    [current],
  ];

  const reports: string[] = [];

  let sleeps = 0;

  await waitForTurn({
    current,
    listRuns: async () => answers.shift() ?? [],
    sleep: async () => {
      sleeps += 1;
    },
    now: () => 0,
    report: (message) => reports.push(message),
  });

  assert.equal(sleeps, 2);

  assert.deepEqual(reports, [
    'Waiting for earlier runs: 1.',
    'Waiting for earlier runs: 1.',
  ]);
});

test('fails when earlier runs do not finish in time', async () => {
  const current = run(2, LATE);

  let time = 0;

  await assert.rejects(
    waitForTurn({
      current,
      listRuns: async () => [run(1, EARLY), current],
      sleep: async (milliseconds) => {
        time += milliseconds;
      },
      now: () => time,
      report: () => undefined,
      intervalMs: 10,
      timeoutMs: 20,
    }),
    /Timed out waiting for earlier runs: 1\./u,
  );
});

test('rejects run data without the expected fields', () => {
  assert.deepEqual(
    toQueuedRun({ id: 5, run_started_at: EARLY, status: 'queued' }),
    run(5, EARLY, 'queued'),
  );

  assert.throws(
    () => toQueuedRun({ id: '5' }),
    /Unexpected workflow run data/u,
  );
});
