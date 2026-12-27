// the offline queue: a tick must never be lost, doubled, or overwritten by an older one
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { clearStorage, json, serve } from './browser.js';

const { api, flushOutbox, pendingTicks, withPending } = await import('../src/api.js');
const { state } = await import('../src/state.js');

const DAY = '2026-03-02';
const overview = (done = []) => ({
  today: DAY,
  summary: { due_today: 2, done_today: 0, all_done: false, goals_anchored: 0, metres_per_hold: 10 },
  goals: [{ id: 1, status: 'active', depth: 100, due_today: 2, done_today: 0, all_done: false }],
  habits: [
    { id: 7, goal_id: 1, done, due_today: true, done_today: done.includes(DAY), target: null, amounts: {} },
    { id: 8, goal_id: 1, done: [], due_today: true, done_today: false, target: 20, amounts: {} },
  ],
});
const offline = () => {
  throw new TypeError('no network');
};

beforeEach(() => {
  clearStorage();
  state.user = { id: 1 };
  state.overview = overview();
  navigator.onLine = true;
});

test('an offline tick is kept and shows at once', async () => {
  serve(offline);
  const ov = await api.setLog(7, DAY, true);
  assert.equal(ov.offline, true);
  assert.equal(ov.habits[0].done_today, true);
  assert.equal(ov.goals[0].depth, 110);
  assert.equal(ov.summary.done_today, 1);
  assert.equal(pendingTicks(), 1);
});

test('an amount counts as held once it reaches the target', async () => {
  serve(offline);
  const part = await api.setAmount(8, DAY, 12);
  assert.equal(part.habits[1].done_today, false);
  assert.equal(part.goals[0].depth, 106, 'a part-done day sinks the anchor part of the way');
  const whole = await api.setAmount(8, DAY, 20);
  assert.equal(whole.habits[1].done_today, true);
  assert.equal(whole.goals[0].depth, 110);
  assert.equal(pendingTicks(), 1, 'the second amount replaces the first');
});

test('only the last change for a day is sent', async () => {
  serve(offline);
  await api.setLog(7, DAY, true);
  await api.setLog(7, DAY, false);
  const calls = serve(() => json(overview()));
  assert.equal(await flushOutbox(), 1);
  assert.deepEqual(calls.map((c) => c.data), [{ done: false }]);
  assert.equal(pendingTicks(), 0);
});

for (const status of [401, 500, 503]) {
  test(`a ${status} while syncing keeps the tick for later`, async () => {
    serve(offline);
    await api.setLog(7, DAY, true);
    serve(() => json({ error: 'no' }, status));
    assert.equal(await flushOutbox(), 0);
    assert.equal(pendingTicks(), 1);
  });
}

test('a tick for a deleted habit is dropped, and the rest still go', async () => {
  serve(offline);
  await api.setLog(99, DAY, true);
  await api.setLog(7, DAY, true);
  serve((_method, path) => (path.includes('/99/') ? json({ error: 'gone' }, 404) : json(overview([DAY]))));
  assert.equal(await flushOutbox(), 1);
  assert.equal(pendingTicks(), 0);
});

test('a newer tick replaces one still waiting, so the old one is not sent after it', async () => {
  serve(offline);
  await api.setLog(7, DAY, true);
  const calls = serve(() => json(overview()));
  await api.setLog(7, DAY, false);
  await flushOutbox();
  assert.deepEqual(calls.map((c) => c.data), [{ done: false }]);
});

test("someone else's ticks wait for them", async () => {
  serve(offline);
  await api.setLog(7, DAY, true);
  state.user = { id: 2 };
  const calls = serve(() => json(overview()));
  assert.equal(await flushOutbox(), 0);
  assert.equal(calls.length, 0);
  assert.deepEqual(withPending(overview()), overview());
  state.user = { id: 1 };
  assert.equal(pendingTicks(), 1);
});

test('answers that arrive out of order still end on the newest', async () => {
  const seen = [];
  serve(async (_method, _path, data) => {
    seen.push(data.done);
    if (data.done) await new Promise((r) => setTimeout(r, 30));
    return json(overview(data.done ? [DAY] : []));
  });
  const shown = [];
  await Promise.all([api.setLog(7, DAY, true), api.setLog(7, DAY, false)].map((p) => p.then((ov) => shown.push(ov.habits[0].done_today))));
  assert.deepEqual(seen, [true, false]);
  assert.deepEqual(shown, [true, false]);
});
