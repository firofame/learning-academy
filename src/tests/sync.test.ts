import { afterEach, beforeEach, describe, test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import worker, {
  ProgressDurableObject,
  type DurableObjectStorageLike,
  type Env
} from '../../worker/index';
import {
  buildLocalSnapshot,
  cancelDebouncedSync,
  flushPendingSync,
  getSyncStatus,
  saveSnapshotToLocalStorage,
  scheduleDebouncedSync,
  setSyncStatus,
  syncProgress
} from '../utils/syncService';
import { mergeProgressSnapshots as merge } from '../learning/progressMerge';
import type { LearningRecord, StudentProgressSnapshot } from '../learning/contracts';
import type { StudentId } from '../types';
import { installMockLocalStorage } from './helpers/storage';

const storage = installMockLocalStorage();
const workerOrigin = 'https://learn.firofame.workers.dev';
const allowedOrigin = 'http://localhost:3000';
const earlier = '2026-11-07T10:00:00.000Z';
const later = '2026-11-07T11:00:00.000Z';

function snapshot(overrides: Partial<StudentProgressSnapshot> = {}): StudentProgressSnapshot {
  return { studentId: 'shiza', version: 1, syncedAt: earlier, learningRecords: [], ...overrides };
}

function record(id: string, overrides: Partial<LearningRecord> = {}): LearningRecord {
  return {
    id, learnerId: 'shiza', subjectId: 'maths', kind: 'attempt', updatedAt: earlier,
    data: { answer: 'first' }, ...overrides
  };
}

/** A revision round: the later `updatedAt` wins when devices disagree. */
function round(updatedAt = earlier, answer = 'first'): LearningRecord {
  return record('revision:shiza:maths:lesson', { kind: 'revision-state', updatedAt, data: { answer } });
}

function postRequest(body: unknown, studentId: StudentId = 'shiza'): Request {
  return new Request(`${workerOrigin}/api/progress/${studentId}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

class MemoryDurableStorage implements DurableObjectStorageLike {
  private values = new Map<string, unknown>();

  async get<T>(key: string): Promise<T | undefined> {
    // Yield during storage I/O so concurrent writes can expose lost-update bugs.
    await new Promise<void>(resolve => setImmediate(resolve));
    return structuredClone(this.values.get(key)) as T | undefined;
  }

  async put<T>(key: string, value: T): Promise<void> {
    await new Promise<void>(resolve => setImmediate(resolve));
    this.values.set(key, structuredClone(value));
  }
}

function workerHarness() {
  const objects = new Map<string, ProgressDurableObject>();
  const env: Env = {
    ALLOWED_ORIGINS: allowedOrigin,
    PROGRESS_DO: {
      idFromName: name => ({ toString: () => name }),
      get: id => ({
        fetch: async (input, init) => objectFor(id.toString()).fetch(
          typeof input === 'string' ? new Request(input, init) : input
        )
      })
    }
  };

  function objectFor(studentId: string): ProgressDurableObject {
    let instance = objects.get(studentId);
    if (!instance) {
      instance = new ProgressDurableObject({ storage: new MemoryDurableStorage() }, env);
      objects.set(studentId, instance);
    }
    return instance;
  }

  return { env, objectFor };
}

function connectWorker(
  t: TestContext,
  env: Env,
  intercept?: (request: Request) => Response | Promise<Response> | undefined
): Request[] {
  const calls: Request[] = [];
  t.mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const request = new Request(
      input instanceof Request ? input : new URL(String(input), workerOrigin), init
    );
    calls.push(request.clone());
    return intercept?.(request) ?? worker.fetch(request, env);
  });
  return calls;
}

function syncEvents(t: TestContext): EventTarget {
  const events = new EventTarget();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'dispatchEvent');
  Object.defineProperty(globalThis, 'dispatchEvent', {
    configurable: true, value: events.dispatchEvent.bind(events)
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'dispatchEvent', original);
    else Reflect.deleteProperty(globalThis, 'dispatchEvent');
  });
  return events;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(res => { resolve = res; });
  return { promise, resolve };
}

beforeEach(() => {
  storage.clear();
  cancelDebouncedSync();
  setSyncStatus('idle', 'shiza');
  setSyncStatus('idle', 'fazia');
});

afterEach(() => {
  cancelDebouncedSync();
  setSyncStatus('idle', 'shiza');
  setSyncStatus('idle', 'fazia');
});

describe('Progress merging', () => {
  test('unions and sorts learning records without replacing immutable attempts', () => {
    const first = record('attempt-a');
    const second = record('attempt-b');
    const collision = { ...first, updatedAt: later, data: { answer: 'changed' } };
    const merged = merge(
      snapshot({ learningRecords: [second, first] }),
      snapshot({ learningRecords: [collision, record('attempt-c')] })
    );
    assert.deepEqual(merged.learningRecords, [first, second, record('attempt-c')]);
  });

  test('allows graded attempts to supersede in-flight ungraded attempts', () => {
    const ungraded = { ...record('attempt-x'), data: { outcome: 'ungraded', answer: '' } };
    const graded = { ...record('attempt-x'), updatedAt: later, data: { outcome: 'correct', answer: 'verified' } };
    assert.deepEqual(merge(
      snapshot({ learningRecords: [ungraded] }), snapshot({ learningRecords: [graded] })
    ).learningRecords, [graded]);
    assert.deepEqual(merge(
      snapshot({ learningRecords: [graded] }), snapshot({ learningRecords: [ungraded] })
    ).learningRecords, [graded]);
  });

  test('keeps the newest revision state, retaining the existing value on ties', () => {
    const local = snapshot({ learningRecords: [round()] });
    const remote = snapshot({ learningRecords: [round(later, 'revised')] });
    assert.deepEqual(merge(local, remote).learningRecords, [round(later, 'revised')]);
    assert.deepEqual(merge(remote, local).learningRecords, [round(later, 'revised')]);
    const tie = snapshot({ learningRecords: [round(later, 'other')] });
    assert.deepEqual(merge(remote, tie).learningRecords, [round(later, 'revised')]);
  });

  test('invalid timestamps cannot displace newer valid progress', () => {
    const local = snapshot({ syncedAt: 'invalid', learningRecords: [round('invalid')] });
    const remote = snapshot({ syncedAt: later, learningRecords: [round(later)] });
    assert.deepEqual(merge(local, remote), remote);
  });

  test('does not merge progress belonging to different learners', () => {
    assert.throws(() => merge(snapshot(), snapshot({ studentId: 'fazia' })), /different students/);
  });
});

describe('Local sync storage', () => {
  test('round-trips progress without transferring device settings or another learner’s records', () => {
    storage.setItem('spellbee_active_profile_v1', 'fazia');
    storage.setItem('spellbee_settings_v1', '{"volume":80}');
    const otherLearner = snapshot({ studentId: 'fazia', learningRecords: [record('theirs', { learnerId: 'fazia' })] });
    saveSnapshotToLocalStorage(otherLearner);
    const own = snapshot({ learningRecords: [record('own')] });
    saveSnapshotToLocalStorage({
      ...own,
      learningRecords: [...own.learningRecords, record('foreign', { learnerId: 'fazia' })],
      ...{ spellbee_active_profile_v1: 'shiza', spellbee_settings_v1: { volume: 0 } }
    });
    assert.deepEqual({ ...buildLocalSnapshot('shiza'), syncedAt: own.syncedAt }, own);
    assert.equal(storage.getItem('spellbee_active_profile_v1'), 'fazia');
    assert.equal(storage.getItem('spellbee_settings_v1'), '{"volume":80}');
    assert.equal(storage.getItem('academy_rec_foreign'), null);
    assert.deepEqual(buildLocalSnapshot('fazia').learningRecords, otherLearner.learningRecords);
  });

  test('skips corrupt cached JSON and foreign records instead of uploading them', () => {
    storage.setItem('academy_rec_bad', 'not json');
    storage.setItem('academy_rec_null', 'null');
    storage.setItem('academy_rec_foreign', JSON.stringify(record('foreign', { learnerId: 'fazia' })));
    storage.setItem('academy_rec_good', JSON.stringify(record('good')));
    assert.deepEqual(buildLocalSnapshot('shiza').learningRecords, [record('good')]);
  });
});

describe('Client and Worker sync lifecycle', () => {
  test('both learners sync concurrently into separate server and local stores', async t => {
    const { env } = workerHarness();
    connectWorker(t, env);
    saveSnapshotToLocalStorage(snapshot({ learningRecords: [record('shiza-answer')] }));
    saveSnapshotToLocalStorage(snapshot({
      studentId: 'fazia', learningRecords: [record('fazia-answer', { learnerId: 'fazia' })]
    }));
    const [shiza, fazia] = await Promise.all([syncProgress('shiza'), syncProgress('fazia')]);
    assert.ok(shiza);
    assert.ok(fazia);
    assert.deepEqual(shiza.learningRecords.map(item => item.id), ['shiza-answer']);
    assert.deepEqual(fazia.learningRecords.map(item => item.id), ['fazia-answer']);
    for (const synced of [shiza, fazia]) {
      const response = await worker.fetch(new Request(`${workerOrigin}/api/progress/${synced.studentId}`), env);
      const stored = await response.json() as StudentProgressSnapshot;
      assert.equal(stored.studentId, synced.studentId);
      assert.deepEqual(stored.learningRecords, synced.learningRecords);
      assert.equal(getSyncStatus(synced.studentId), 'synced');
    }
  });

  test('switching devices pulls the latest revision round without redundant uploads', async t => {
    const { env } = workerHarness();
    const calls = connectWorker(t, env);
    saveSnapshotToLocalStorage(snapshot({ learningRecords: [round()] }));
    assert.ok(await syncProgress('shiza'));

    storage.clear();
    assert.ok(await syncProgress('shiza'));
    assert.deepEqual(buildLocalSnapshot('shiza').learningRecords, [round()]);
    assert.equal(calls.filter(call => call.method === 'POST').length, 1);

    saveSnapshotToLocalStorage(snapshot({ learningRecords: [round(later, 'revised')] }));
    assert.ok(await syncProgress('shiza'));
    storage.clear();
    saveSnapshotToLocalStorage(snapshot({ learningRecords: [round()] }));
    assert.ok(await syncProgress('shiza'));
    assert.deepEqual(buildLocalSnapshot('shiza').learningRecords, [round(later, 'revised')]);
    assert.equal(calls.filter(call => call.method === 'POST').length, 2);
  });

  const failures = [
    { method: 'GET', name: '429', respond: () => new Response('Rate limited', { status: 429 }) },
    { method: 'GET', name: '500', respond: () => new Response('Unavailable', { status: 500 }) },
    { method: 'GET', name: 'offline', respond: () => { throw new TypeError('Offline'); } },
    { method: 'GET', name: 'invalid JSON', respond: () => new Response('<html>Unavailable</html>') },
    { method: 'POST', name: '429', respond: () => new Response('Rate limited', { status: 429 }) },
    { method: 'POST', name: '500', respond: () => new Response('Unavailable', { status: 500 }) },
    { method: 'POST', name: 'offline', respond: () => { throw new TypeError('Offline'); } },
    { method: 'POST', name: 'invalid JSON', respond: () => new Response('{broken') },
    { method: 'POST', name: 'wrong learner', respond: () => Response.json(snapshot({ studentId: 'fazia' })) }
  ];

  for (const failure of failures) {
    test(`${failure.method} ${failure.name} retains local progress, emits no success event, and can recover`, async t => {
      const { env } = workerHarness();
      await worker.fetch(postRequest(snapshot({ learningRecords: [round()] })), env);
      const local = snapshot({ learningRecords: [round(later, 'revised'), record('saved-answer')] });
      saveSnapshotToLocalStorage(local);
      let events = 0;
      syncEvents(t).addEventListener('academy-progress-synced', () => { events++; });
      let failing = true;
      const calls = connectWorker(t, env, request =>
        failing && request.method === failure.method ? failure.respond() : undefined
      );

      assert.equal(await syncProgress('shiza'), null);
      assert.equal(getSyncStatus('shiza'), 'error');
      assert.equal(events, 0);
      assert.deepEqual({ ...buildLocalSnapshot('shiza'), syncedAt: local.syncedAt }, local);
      assert.equal(calls.filter(call => call.method === 'POST').length, failure.method === 'POST' ? 1 : 0);

      failing = false;
      const recovered = await syncProgress('shiza');
      assert.ok(recovered);
      assert.equal(getSyncStatus('shiza'), 'synced');
      assert.ok(events > 0);
      const saved = await worker.fetch(new Request(`${workerOrigin}/api/progress/shiza`), env);
      const remote = await saved.json() as StudentProgressSnapshot;
      assert.deepEqual(remote.learningRecords, local.learningRecords);
    });
  }

  test('profile switching flushes the outgoing debounce without cancelling the other learner', async t => {
    const { env } = workerHarness();
    const calls = connectWorker(t, env);
    for (const studentId of ['shiza', 'fazia'] as const) {
      saveSnapshotToLocalStorage(snapshot({
        studentId, learningRecords: [record(`${studentId}-answer`, { learnerId: studentId })]
      }));
      scheduleDebouncedSync(studentId);
    }
    assert.equal(calls.length, 0);
    assert.ok(await flushPendingSync('shiza', { keepalive: true }));
    assert.ok(calls.every(call => call.url.endsWith('/shiza')));
    assert.equal(calls.find(call => call.method === 'POST')?.keepalive, true);
    assert.equal(getSyncStatus('fazia'), 'idle');

    assert.ok(await flushPendingSync());
    const remote = await worker.fetch(new Request(`${workerOrigin}/api/progress/fazia`), env);
    assert.deepEqual((await remote.json() as StudentProgressSnapshot).learningRecords,
      [record('fazia-answer', { learnerId: 'fazia' })]);
  });

  test('in-flight saves survive stale responses, coalesce into a follow-up upload, and do not block another learner',
    { timeout: 5000 }, async t => {
      const { env } = workerHarness();
      const postStarted = deferred<void>();
      const releasePost = deferred<void>();
      t.after(() => releasePost.resolve());
      let blocked = false;
      const calls = connectWorker(t, env, request => {
        if (request.method === 'POST' && request.url.endsWith('/shiza') && !blocked) {
          blocked = true;
          postStarted.resolve();
          return releasePost.promise.then(() => worker.fetch(request, env));
        }
      });
      saveSnapshotToLocalStorage(snapshot({ learningRecords: [round()] }));
      const syncing = syncProgress('shiza');
      await postStarted.promise;
      const latest = round(later, 'second answer');
      saveSnapshotToLocalStorage(snapshot({ learningRecords: [latest] }));
      scheduleDebouncedSync('shiza');
      scheduleDebouncedSync('shiza');
      const queued = syncProgress('shiza');
      assert.ok(await syncProgress('fazia'));
      releasePost.resolve();
      await Promise.all([syncing, queued]);

      assert.deepEqual(buildLocalSnapshot('shiza').learningRecords, [latest]);
      const saved = await worker.fetch(new Request(`${workerOrigin}/api/progress/shiza`), env);
      assert.deepEqual((await saved.json() as StudentProgressSnapshot).learningRecords, [latest]);
      assert.equal(calls.filter(call => call.url.endsWith('/shiza') && call.method === 'POST').length, 2);
    });

  test('different local record insertion order does not trigger an upload or sync loop', async t => {
    const { env } = workerHarness();
    const records = [record('a'), record('b')];
    await worker.fetch(postRequest(snapshot({ learningRecords: records })), env);
    saveSnapshotToLocalStorage(snapshot({ learningRecords: [...records].reverse() }));
    const calls = connectWorker(t, env);
    assert.ok(await syncProgress('shiza'));
    assert.deepEqual(calls.map(call => call.method), ['GET']);
    assert.deepEqual(buildLocalSnapshot('shiza').learningRecords, records);
  });
});

describe('Worker progress endpoint', () => {
  test('allows configured, same-origin and absent origins, with CORS preflights and no-store responses', async () => {
    const { env } = workerHarness();
    for (const origin of [allowedOrigin, workerOrigin, undefined]) {
      const headers = origin ? { Origin: origin } : undefined;
      const response = await worker.fetch(new Request(`${workerOrigin}/api/progress/shiza`, { headers }), env);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('Cache-Control'), 'no-store');
      assert.equal(response.headers.get('Vary'), 'Origin');
      assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin ?? null);
      assert.equal(await response.json(), null);
    }
    const preflight = await worker.fetch(new Request(`${workerOrigin}/api/progress/shiza`, {
      method: 'OPTIONS', headers: { Origin: allowedOrigin }
    }), env);
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), allowedOrigin);
    assert.match(preflight.headers.get('Access-Control-Allow-Methods') ?? '', /GET, POST/);
    assert.equal(preflight.headers.get('Access-Control-Allow-Headers'), 'Content-Type');
  });

  test('rejects disallowed origins before they can read or change stored progress', async () => {
    const { env } = workerHarness();
    await worker.fetch(postRequest(snapshot()), env);
    for (const method of ['GET', 'POST', 'OPTIONS']) {
      const response = await worker.fetch(new Request(`${workerOrigin}/api/progress/shiza`, {
        method, headers: { Origin: 'https://untrusted.example', 'Content-Type': 'application/json' },
        ...(method === 'POST' ? { body: JSON.stringify(snapshot({ learningRecords: [record('injected')] })) } : {})
      }), env);
      assert.equal(response.status, 403, method);
      assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
    }
    const stored = await worker.fetch(new Request(`${workerOrigin}/api/progress/shiza`), env);
    assert.deepEqual(await stored.json(), snapshot());
  });

  test('rejects unsupported routes, learners, queries and methods, and reports missing storage', async () => {
    const { env } = workerHarness();
    for (const [path, method, status] of [
      ['/api/progress/', 'GET', 400],
      ['/api/progress/other', 'GET', 400],
      ['/api/progress/other', 'POST', 400],
      ['/api/progress/SHIZA', 'GET', 400],
      ['/api/progress/shiza?extra=1', 'GET', 400],
      ['/api/progress/shiza?extra=1', 'POST', 400],
      ['/api/progress/shiza', 'PUT', 405]
    ] as const) {
      const response = await worker.fetch(new Request(`${workerOrigin}${path}`, { method }), env);
      assert.equal(response.status, status, `${method} ${path}`);
      assert.equal(typeof (await response.json() as { error: string }).error, 'string');
    }
    const response = await worker.fetch(new Request(`${workerOrigin}/api/progress/shiza`), {});
    assert.equal(response.status, 503);
  });

  test('persists normalized progress while stripping device-local and retired root fields', async () => {
    const { env } = workerHarness();
    const progress = snapshot({ learningRecords: [record('answer')] });
    const response = await worker.fetch(postRequest({
      ...progress, spellbee_settings_v1: { volume: 0 }, spellbee_active_profile_v1: 'fazia',
      spelling: { separate: {} }, subjects: { maths: {} }
    }), env);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), progress);
    const stored = await worker.fetch(new Request(`${workerOrigin}/api/progress/shiza`), env);
    assert.deepEqual(await stored.json(), progress);
    const other = await worker.fetch(new Request(`${workerOrigin}/api/progress/fazia`), env);
    assert.equal(await other.json(), null);
  });

  test('normalizes omitted collections and record fields into loadable progress', async () => {
    const { env } = workerHarness();
    const empty = await worker.fetch(postRequest({ studentId: 'shiza', syncedAt: earlier }), env);
    assert.deepEqual(await empty.json(), snapshot());
    const response = await worker.fetch(postRequest({
      syncedAt: earlier, learningRecords: [{ id: 'bare', subjectId: 'maths', updatedAt: earlier }]
    }), env);
    const normalized = await response.json() as StudentProgressSnapshot;
    assert.deepEqual(normalized, snapshot({ learningRecords: [record('bare', { data: {} })] }));
    saveSnapshotToLocalStorage(normalized);
    assert.deepEqual(buildLocalSnapshot('shiza').learningRecords, normalized.learningRecords);
  });

  test('rejects malformed or cross-learner payloads without changing existing progress', async () => {
    const { env } = workerHarness();
    await worker.fetch(postRequest(snapshot()), env);
    const invalid: Array<[string, unknown]> = [
      ['non-object', null],
      ['learner mismatch', snapshot({ studentId: 'fazia' })],
      ['timestamp', { syncedAt: 123 }],
      ['learning collection', { learningRecords: {} }],
      ['learning ID', { learningRecords: [{ id: '' }] }],
      ['learning learner', { learningRecords: [record('foreign', { learnerId: 'fazia' })] }]
    ];
    for (const [label, body] of invalid) {
      const response = await worker.fetch(postRequest(body), env);
      assert.equal(response.status, 400, label);
      assert.equal(typeof (await response.json() as { error: string }).error, 'string', label);
    }
    for (const [contentType, body, status] of [
      ['application/json', '{broken', 400],
      ['text/plain', '{}', 415]
    ] as const) {
      const response = await worker.fetch(new Request(`${workerOrigin}/api/progress/shiza`, {
        method: 'POST', headers: { 'Content-Type': contentType }, body
      }), env);
      assert.equal(response.status, status);
    }
    const stored = await worker.fetch(new Request(`${workerOrigin}/api/progress/shiza`), env);
    assert.deepEqual(await stored.json(), snapshot());
  });

  test('enforces the exact 2 MiB byte limit in both the Worker and Durable Object', async () => {
    const { env, objectFor } = workerHarness();
    const limit = 2 * 1024 * 1024;
    const emptyBody = JSON.stringify({ ...snapshot(), padding: '' });
    const atLimit = JSON.stringify({ ...snapshot(), padding: 'x'.repeat(limit - emptyBody.length) });
    assert.equal(new TextEncoder().encode(atLimit).byteLength, limit);
    const overLimit = `${atLimit} `;
    const multibyte = JSON.stringify({ ...snapshot(), padding: '\u0d05'.repeat(Math.floor(limit / 3)) });
    assert.ok(multibyte.length < limit);
    assert.ok(new TextEncoder().encode(multibyte).byteLength > limit);

    for (const send of [
      (request: Request) => worker.fetch(request, env),
      (request: Request) => objectFor('shiza').fetch(request)
    ]) {
      for (const [body, extraHeaders, status] of [
        [atLimit, {}, 200],
        [overLimit, {}, 413],
        [overLimit, { 'Content-Length': '1' }, 413],
        [multibyte, {}, 413],
        [emptyBody, { 'Content-Length': String(limit + 1) }, 413]
      ] as const) {
        const response = await send(new Request(`${workerOrigin}/api/progress/shiza`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', ...extraHeaders }, body
        }));
        assert.equal(response.status, status);
      }
    }
  });

  test('serializes concurrent device writes without losing answers and keeps learners isolated', async () => {
    const { env } = workerHarness();
    const responses = await Promise.all([
      worker.fetch(postRequest(snapshot({ learningRecords: [record('a')] })), env),
      worker.fetch(postRequest(snapshot({ learningRecords: [record('b')] })), env),
      worker.fetch(postRequest(snapshot({
        studentId: 'fazia', learningRecords: [record('fazia', { learnerId: 'fazia' })]
      }), 'fazia'), env)
    ]);
    assert.deepEqual(responses.map(response => response.status), [200, 200, 200]);
    const stored = await worker.fetch(new Request(`${workerOrigin}/api/progress/shiza`), env);
    const shiza = await stored.json() as StudentProgressSnapshot;
    assert.deepEqual(shiza.learningRecords, [record('a'), record('b')]);
    const other = await worker.fetch(new Request(`${workerOrigin}/api/progress/fazia`), env);
    assert.deepEqual((await other.json() as StudentProgressSnapshot).learningRecords,
      [record('fazia', { learnerId: 'fazia' })]);
  });
});
