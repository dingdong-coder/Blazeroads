// tests/speedZones.test.js — average-speed check zones (src/world/speedZones.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  speedZoneLayout, speedZoneAt, createSpeedZoneTracker,
  SPEED_ZONE_BUCKET_M, SPEED_ZONE_CHANCE, SPEED_ZONE_APPROACH_M,
} from '../src/world/speedZones.js';

const LIMIT_TOL = 0.6;

test('speed zones: layout is seeded, spaced and never in the opening stretch', () => {
  const a = speedZoneLayout(0, 30000, 4242);
  const b = speedZoneLayout(0, 30000, 4242);
  assert.deepEqual(a, b, 'same seed, same checks');
  assert.ok(a.length >= 6, `expect several checks over 30 km, saw ${a.length}`);
  for (const z of a) {
    assert.ok(z.s0 >= SPEED_ZONE_BUCKET_M, 'no check in the first bucket');
    assert.ok(z.lengthM >= 700 && z.lengthM <= 1100, 'a measured stretch, not a moment');
    assert.ok(z.s1 > z.s0 && Math.abs(z.sMid - (z.s0 + z.s1) / 2) < 1e-9);
    assert.ok([50, 60].includes(z.limitKmh), 'a signed limit');
    assert.ok(Math.abs(z.limitMps * 3.6 - z.limitKmh) < 1e-9);
  }
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i].s0 > a[i - 1].s1, 'checks never overlap');
  }
  assert.ok(a.length / (30000 / SPEED_ZONE_BUCKET_M) < SPEED_ZONE_CHANCE + 0.2);
  // A different seed moves the checks (and usually their limits).
  const c = speedZoneLayout(0, 30000, 777);
  assert.notDeepEqual(c.map((z) => [z.s0, z.limitKmh]), a.map((z) => [z.s0, z.limitKmh]));
  // Garbage in, empty out — never throws.
  assert.deepEqual(speedZoneLayout(10, 5, 1), []);
  assert.deepEqual(speedZoneLayout(0, 100, NaN).length >= 0, true);
  assert.equal(speedZoneAt(NaN, 1), null);
});

test('speed zones: a car inside is timed, and the average settles', () => {
  const zones = speedZoneLayout(0, 20000, 99);
  assert.ok(zones.length >= 3, 'seed 99 must have checks to meet');
  const zone = zones[0];
  const tracker = createSpeedZoneTracker(99);

  // Approach: named within the warning horizon, silent further out.
  let snap = tracker.update({ s: zone.s0 - SPEED_ZONE_APPROACH_M - 60, speedMps: 0, dt: 0.016 });
  assert.equal(snap.approaching, null, 'too far out to warn');
  snap = tracker.update({ s: zone.s0 - 200, speedMps: 10, dt: 0.016 });
  assert.equal(snap.approaching?.zone.id, zone.id);
  assert.ok(Math.abs(snap.approaching.distanceM - 200) < 1);

  // Drive the stretch at a steady, compliant pace: the running average
  // is that pace, never over, and no event fires until the finish.
  let event = null;
  for (let s = zone.s0 - 100; s < zone.s1; s += 10) {
    snap = tracker.update({ s, speedMps: zone.limitMps - 2, dt: 10 / (zone.limitMps - 2) });
    if (snap.event) event = snap.event;
    if (s >= zone.s0 + 100) {
      assert.ok(snap.inside, 'timed while inside');
      assert.ok(Math.abs(snap.avgMps - (zone.limitMps - 2)) < 1.5, 'average settles at the pace driven');
      assert.equal(snap.overLimit, false, 'a compliant pace stays quiet');
    }
  }
  if (!event) snap = tracker.update({ s: zone.s1 + 20, speedMps: zone.limitMps - 2, dt: 0.5 });
  event = snap.event || event;
  assert.ok(event, 'crossing the finish camera reports the pass');
  assert.equal(event.zone.id, zone.id);
  assert.equal(event.compliant, true);
  assert.ok(Math.abs(event.avgMps - (zone.limitMps - 2)) < 1.5);
  assert.equal(snap.completed, 1);
  // No stale re-fire while cruising on past the zone.
  const after = tracker.update({ s: zone.s1 + 120, speedMps: 20, dt: 0.016 });
  assert.equal(after.event, null);
});

test('speed zones: holding an over-limit average compounds, and is named at the finish', () => {
  const zones = speedZoneLayout(0, 20000, 99);
  const zone = zones[0];
  const tracker = createSpeedZoneTracker(99);
  const fast = zone.limitMps + 4; // 14 km/h over, held the whole way
  let snap;
  for (let s = zone.s0 - 50; s < zone.s1; s += 10) {
    snap = tracker.update({ s, speedMps: fast, dt: 10 / fast });
  }
  assert.ok(snap.overLimit, 'a held over-limit average is flagged while inside');
  snap = tracker.update({ s: zone.s1 + 20, speedMps: fast, dt: 0.5 });
  assert.ok(snap.event, 'finish reports');
  assert.equal(snap.event.overLimit, true);
  assert.equal(snap.event.compliant, false);
  assert.ok(snap.event.avgMps > snap.event.limitMps + LIMIT_TOL);

  // …but easing off early genuinely repairs the average: sprint the
  // first metres, then crawl — the finish line judges the whole stretch.
  const gentle = createSpeedZoneTracker(99);
  for (let s = zone.s0; s < zone.s0 + 120; s += 10) {
    gentle.update({ s, speedMps: 30, dt: 10 / 30 });
  }
  let lastS = zone.s0 + 120;
  for (let s = zone.s0 + 130; s < zone.s1; s += 10) {
    gentle.update({ s, speedMps: 5, dt: 10 / 5 });
    lastS = s;
  }
  const done = gentle.update({ s: zone.s1 + 20, speedMps: 5, dt: 0.5 });
  assert.ok(done.event, 'the slow finish still counts as a pass');
  assert.equal(done.event.compliant, true, `average ${done.event.avgMps.toFixed(1)} m/s is back under`);
  assert.ok(lastS > zone.s0);
});

test('speed zones: teleports, resets and reversals re-arm instead of firing stale results', () => {
  const zones = speedZoneLayout(0, 20000, 99);
  const zone = zones[0];
  const tracker = createSpeedZoneTracker(99);
  // Mid-check, a >120 m jump (reset button / new drive) must not fire.
  for (let s = zone.s0; s < zone.s0 + 200; s += 10) {
    tracker.update({ s, speedMps: 20, dt: 0.5 });
  }
  let snap = tracker.update({ s: zone.s0 + 900, speedMps: 0, dt: 0.016 });
  assert.equal(snap.event, null, 'a teleport out is not a finish');
  // Backwards out of a check: no result either.
  const back = createSpeedZoneTracker(99);
  for (let s = zone.s0 + 300; s >= zone.s0 - 100; s -= 10) {
    snap = back.update({ s, speedMps: 15, dt: 10 / 15 });
  }
  assert.equal(snap.event, null);
  assert.equal(snap.completed, 0);
  // A reset tracker measures cleanly from scratch.
  tracker.reset();
  assert.equal(tracker.completed, 0);
  snap = tracker.update({ s: zone.s0 - 10, speedMps: 10, dt: 0.016 });
  assert.equal(snap.inside, false);
  // Garbage updates are quiet and never throw.
  assert.equal(tracker.update(null).event, null);
  assert.equal(tracker.update({ s: NaN }).event, null);
  assert.equal(tracker.update({}).event, null);
});
