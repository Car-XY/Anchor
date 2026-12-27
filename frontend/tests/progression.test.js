// the ship tiers, and that the app and the server agree on the numbers they both keep
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import './browser.js';

const { MASTERY, PATHS, TIER_AT, flourishFor, lineOf, milesOf, nextTier, pathFor, tierFor, zoneFor } = await import('../src/lib/progression.js');
const { isDue, isPaused } = await import('../src/lib/util.js');
const python = (name) => readFileSync(new URL(`../../backend/anchor/services/${name}.py`, import.meta.url), 'utf8');

test('a tier starts exactly at its distance', () => {
  TIER_AT.forEach((at, i) => {
    assert.equal(tierFor(at), i);
    if (at) assert.equal(tierFor(at - 1), i - 1);
  });
  assert.equal(tierFor(1e6), TIER_AT.length - 1);
});

test('every ship line names every tier', () => {
  for (const p of Object.values(PATHS)) {
    assert.deepEqual(p.tiers.map((t) => t.at), TIER_AT, p.key);
    assert.ok(p.tiers.every((t) => t.name && t.desc), p.key);
  }
});

test('the next tier counts down, and there is none after the last', () => {
  const next = nextTier('classic', 299);
  assert.equal(next.at, 300);
  assert.equal(next.to_go, 1);
  assert.ok(next.progress > 0.99 && next.progress < 1);
  assert.equal(nextTier('classic', TIER_AT.at(-1)), null);
});

test('an anchor this version does not know still has a ship', () => {
  assert.equal(pathFor('from the future').key, 'classic');
});

test('a goal saved before miles existed sails on its depth', () => {
  assert.equal(milesOf({ depth: 250 }), 250);
  assert.equal(milesOf({ depth: 250, voyage: { miles: 0 } }), 0);
});

test('the chain changes at 7 and 30 days', () => {
  assert.deepEqual([6, 7, 29, 30].map(flourishFor), [0, 1, 1, 2]);
});

test('the ocean zones match the server', () => {
  const zones = [...python('metrics').matchAll(/^ {4}\("(\w+)", "([^"]+)", (\d+)\),$/gm)].map((m) => [m[1], m[2], Number(m[3])]);
  assert.equal(zones.length, 5);
  for (const [key, name, from] of zones) {
    const zone = zoneFor(from);
    assert.deepEqual([zone.key, zone.name], [key, name]);
    if (from) assert.notEqual(zoneFor(from - 1).key, key);
  }
});

test('a paused day is not due, and the day it resumes is', () => {
  const habit = { start: '2026-03-01', end: null, done: [], days: [0, 1, 2, 3, 4, 5, 6], pauses: [['2026-03-05', '2026-03-08']] };
  assert.deepEqual(['2026-03-04', '2026-03-05', '2026-03-07', '2026-03-08'].map((d) => isPaused(habit, d)), [false, true, true, false]);
  assert.deepEqual(['2026-02-28', '2026-03-04', '2026-03-05', '2026-03-08'].map((d) => isDue(habit, d)), [false, true, false, true]);
});

test('every anchor the server knows has a drawing and a ship line', async () => {
  const models = readFileSync(new URL('../../backend/anchor/models.py', import.meta.url), 'utf8');
  const styles = [...models.match(/^ANCHOR_STYLES = \(([^)]+)\)/m)[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
  assert.ok(styles.length >= 7);
  const { ANCHOR_STYLES } = await import('../src/anchors/anchors.js');
  for (const s of styles) {
    assert.ok(PATHS[lineOf(s)], s);
    assert.ok(ANCHOR_STYLES[s], s);
  }
});

test('each mastery track has a look for every level the server counts', () => {
  const tracks = [...python('voyage').match(/^MASTERY = \{(.+)\}$/m)[1].matchAll(/"(\w+)": \(([^)]+)\)/g)].map((m) => [m[1], m[2].split(',').length]);
  assert.deepEqual(MASTERY.map((m) => [m.key, m.levels.length]), tracks);
});
