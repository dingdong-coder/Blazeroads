// tests/fireflies.test.js — fireflies & glow motes
// (src/world/fireflies.js): seeded verge swarms, swarm-weather
// suitability per scene, the deterministic drift and blink, the
// strength envelope and the once-per-swarm tracker; swarms never
// hang over kept ground.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fireflyLayout, fireflyPose, fireflyBlink, fireflySuitability, fireflyStrength,
  computeFireflies, createFireflyTracker, fireflyLabel,
  FIREFLY_BUCKET_M, FIREFLY_HORIZON_M, FIREFLY_MIN_SUITABILITY,
  FIREFLY_MIN_COUNT, FIREFLY_MAX_COUNT, FIREFLY_MIN_LENGTH_M, FIREFLY_MAX_LENGTH_M,
} from '../src/world/fireflies.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';
import { villageLayout } from '../src/world/villages.js';
import { crossingLayout } from '../src/world/railCrossings.js';

const SUMMER_NIGHT = {
  season: 'summer', timeOfDay: 'night', weather: 'clear', location: 'hills',
};

function firstSwarm(seed = 7) {
  const swarms = fireflyLayout(0, 30000, seed);
  assert.ok(swarms.length > 0, 'seeded field must raise some swarms');
  return swarms[0];
}
const atSwarm = (overrides = {}) => {
  const sw = firstSwarm();
  return { seed: 7, ...SUMMER_NIGHT, ...overrides, s: sw.s0 + 10 };
};

test('fireflies: layout is seeded, bucket-stable, spaced and never in the opening stretch', () => {
  const a = fireflyLayout(0, 60000, 7);
  const b = fireflyLayout(0, 60000, 7);
  assert.deepEqual(a, b, 'same seed, same verge');
  const other = fireflyLayout(0, 60000, 8);
  assert.notDeepEqual(a.map((x) => x.s0), other.map((x) => x.s0), 'a new seed re-seeds the swarm');

  for (const sw of a) {
    assert.ok(sw.s0 >= FIREFLY_BUCKET_M, 'the opening bucket runs through a dark verge');
    assert.ok(sw.lengthM >= FIREFLY_MIN_LENGTH_M && sw.lengthM <= FIREFLY_MAX_LENGTH_M,
      'stretch length sane');
    assert.ok(Math.abs(sw.s1 - sw.s0 - sw.lengthM) < 1e-9, 's1 closes the stretch');
    assert.ok(sw.count >= FIREFLY_MIN_COUNT && sw.count <= FIREFLY_MAX_COUNT,
      'swarm size within the flock bounds');
    assert.equal(sw.members.length, sw.count, 'every counted firefly has a seeded home');
    for (const m of sw.members) {
      assert.ok(m.dsM >= 0 && m.dsM <= sw.lengthM, 'home spot lies in the stretch');
      assert.ok(Math.abs(m.latM) >= 5 && Math.abs(m.latM) <= 22, 'home spot hangs off a verge');
      assert.ok(m.heightM >= 0.3 && m.heightM <= 2.6, 'flies low over the grass');
      assert.ok(m.blinkPeriodS > 0 && m.wanderPeriodS > 0, 'periods positive');
    }
  }
  const buckets = a.map((x) => x.bucket);
  assert.equal(new Set(buckets).size, buckets.length, 'at most one swarm per bucket');
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i].s0 - a[i - 1].s1 >= 300, 'swarms never crowd or overlap');
  }
  const shifted = fireflyLayout(137, 60137, 7).filter((x) => x.s0 >= 137);
  for (const sw of shifted) {
    assert.ok(a.some((q) => q.s0 === sw.s0 && q.members.length === sw.members.length),
      `${sw.id} present in both windows`);
  }
});

test('fireflies: no swarm ever hangs over a bore, a deck, a village or the rails', () => {
  const swarms = fireflyLayout(0, 60000, 11);
  assert.ok(swarms.length > 0, 'the seed raises swarms');
  const check = (ranges, name) => {
    for (const sw of swarms) {
      for (const r of ranges) {
        assert.ok(!(r.s0 < sw.s1 && r.s1 > sw.s0),
          `swarm ${sw.id} keeps clear of ${name} ${r.id ?? ''}`);
      }
    }
  };
  check(tunnelLayout(0, 60000, 11), 'bore');
  check(bridgeLayout(0, 60000, 11), 'bridge');
  check(villageLayout(0, 60000, 11), 'village');
  for (const sw of swarms) {
    for (const r of crossingLayout(0, 60000, 11)) {
      assert.ok(!(r.s > sw.s0 - 20 && r.s < sw.s1 + 20),
        `swarm ${sw.id} keeps clear of the rails`);
    }
  }
});

test('fireflies: suitability lights clear summer nights best, grounds day, wet and winter', () => {
  assert.ok(fireflySuitability(SUMMER_NIGHT) > 0.8, 'a clear summer night is prime swarm weather');
  assert.equal(fireflySuitability({ ...SUMMER_NIGHT, precipitation: 'rain' }), 0, 'rain draws nothing');
  assert.equal(fireflySuitability({ ...SUMMER_NIGHT, precipitation: 'snow' }), 0, 'snow draws nothing');
  assert.ok(fireflySuitability({ ...SUMMER_NIGHT, weather: 'cloudy' }) < FIREFLY_MIN_SUITABILITY,
    'low cloud keeps the verge almost dark');
  assert.equal(fireflySuitability({ ...SUMMER_NIGHT, timeOfDay: 'midday' }), 0,
    'midday flies nothing in the hills');
  assert.ok(fireflySuitability({ ...SUMMER_NIGHT, timeOfDay: 'sunset' }) >= FIREFLY_MIN_SUITABILITY,
    'stepping out at dusk');
  assert.ok(fireflySuitability({ ...SUMMER_NIGHT, season: 'winter' }) < FIREFLY_MIN_SUITABILITY,
    'a winter night is too cold to swarm');
  assert.ok(fireflySuitability({ ...SUMMER_NIGHT, season: 'spring' }) > FIREFLY_MIN_SUITABILITY,
    'spring nights swarm part-way');

  const moteDusk = { season: 'winter', timeOfDay: 'sunset', weather: 'clear', location: 'offworld' };
  assert.ok(fireflySuitability(moteDusk) >= FIREFLY_MIN_SUITABILITY,
    'offworld motes drift at dusk in any season');
  assert.ok(fireflySuitability({ ...moteDusk, timeOfDay: 'night' }) > fireflySuitability({ ...moteDusk, timeOfDay: 'sunrise' }),
    'offworld nights glow brightest');

  assert.equal(fireflySuitability(null), 0, 'garbage in, quiet out');
  assert.equal(fireflySuitability({}), 0, 'no scene, no swarms');
  assert.equal(fireflySuitability({ timeOfDay: 'brunch' }), 0, 'unknown hour, no swarms');
});

test('fireflies: pose wanders deterministically about home and blink pulses on its period', () => {
  const sw = firstSwarm();
  const m = sw.members[0];
  const p0 = fireflyPose(sw, m, 0);
  assert.deepEqual(fireflyPose(sw, m, 0), p0, 'same instant, same verge');
  assert.ok(Math.abs(p0.s - (sw.s0 + m.dsM)) <= m.alongWanderM + 1e-9, 'along-road drift stays a wander');
  assert.ok(Math.abs(p0.latM - m.latM) <= m.lateralWanderM + 1e-9, 'cross-verge drift stays local');
  assert.ok(p0.heightM >= 0.25, 'never sinks into the grass');

  const seen = new Set();
  let sawBright = false;
  let sawDark = false;
  for (let t = 0; t <= 120; t += 0.5) {
    const p = fireflyPose(sw, m, t);
    assert.ok(Math.abs(p.s - (sw.s0 + m.dsM)) <= m.alongWanderM + 1e-9, 'the wander never migrates');
    assert.ok(Math.abs(p.latM - m.latM) <= m.lateralWanderM + 1e-9, 'the sway never leaves the verge');
    assert.ok(p.heightM >= 0.25, 'never buries itself');
    seen.add(`${p.s.toFixed(2)}|${p.latM.toFixed(2)}`);
    const blink = fireflyBlink(m, t);
    assert.ok(blink >= 0 && blink <= 1, 'blink stays a pulse, 0..1');
    if (blink > 0.9) sawBright = true;
    if (blink < 0.05) sawDark = true;
  }
  assert.ok(seen.size > 20, 'the firefly visibly travels its wander');
  assert.ok(sawBright && sawDark, 'the blink both flashes and goes dark');

  // The blink repeats on its seeded period.
  const b1 = fireflyBlink(m, 3.3);
  assert.ok(Math.abs(fireflyBlink(m, 3.3 + m.blinkPeriodS) - b1) < 1e-9, 'blink is periodic');

  const garbage = fireflyPose(null, null, 10);
  assert.ok(Number.isFinite(garbage.s) && Number.isFinite(garbage.heightM), 'garbage swarm, sane fallback');
  assert.ok(Number.isFinite(fireflyPose(sw, m, NaN).s), 'garbage time, finite answer');
  assert.equal(fireflyBlink(null, 1), 0, 'garbage member stays dark');
});

test('fireflies: strength swells on the approach, holds inside and settles behind', () => {
  const sw = firstSwarm();
  const peak = fireflySuitability(SUMMER_NIGHT);
  assert.equal(fireflyStrength(sw, sw.s0 - 1000, peak), 0, 'nothing at the far end of the approach');
  const swelling = fireflyStrength(sw, sw.s0 - 100, peak);
  assert.ok(swelling > 0 && swelling < peak * sw.intensity, 'swelling on the near approach');
  const inside = fireflyStrength(sw, sw.sAt, peak);
  assert.ok(Math.abs(inside - peak * sw.intensity) < 1e-9, 'full glow at the stretch heart');
  assert.equal(fireflyStrength(sw, sw.s1 + 1000, peak), 0, 'settled away behind');
  assert.equal(fireflyStrength(null, sw.sAt, peak), 0, 'garbage swarm, no glow');
  assert.equal(fireflyStrength(sw, NaN, peak), 0, 'garbage position, no glow');
});

test('fireflies: compute names the nearest swarm ahead and the stretch while inside', () => {
  const sw = firstSwarm();

  const ahead = computeFireflies({ seed: 7, ...SUMMER_NIGHT, s: sw.s0 - 180 });
  assert.ok(ahead && ahead.swarm.id === sw.id, 'the swarm ahead within the horizon is named');
  assert.ok(Math.abs(ahead.distanceM - 180) < 2, 'distance reads to the near edge');
  assert.equal(ahead.inside, false, '180 m out is approaching, not inside');
  assert.ok(ahead.suitability >= FIREFLY_MIN_SUITABILITY, 'the hit carries the swarm weather');

  const mid = computeFireflies({ seed: 7, ...SUMMER_NIGHT, s: sw.sAt });
  assert.ok(mid && mid.swarm.id === sw.id && mid.inside, 'the heart of the stretch is inside');
  assert.ok(mid.distanceM < 1e-9, 'inside reads zero distance');
  assert.ok(Math.abs(mid.remainingM - (sw.s1 - sw.sAt)) < 2, 'remaining reads to the far edge');

  const beyond = computeFireflies({ seed: 7, ...SUMMER_NIGHT, s: Math.max(0, sw.s0 - FIREFLY_HORIZON_M - 400) });
  assert.ok(!beyond || beyond.swarm.id !== sw.id, 'beyond the horizon the swarm is not named yet');
  assert.ok(FIREFLY_HORIZON_M >= 300, 'the warning horizon gives room to look sideways');

  assert.equal(computeFireflies(atSwarm({ weather: 'cloudy' })), null, 'cloudy weather names no swarm');
  assert.equal(computeFireflies(atSwarm({ timeOfDay: 'midday' })), null, 'midday names no swarm');
  assert.equal(computeFireflies(atSwarm({ precipitation: 'rain' })), null, 'rain names no swarm');
  assert.equal(computeFireflies(null), null);
  assert.equal(computeFireflies({ s: NaN, seed: 7 }), null);
  assert.equal(computeFireflies({ s: -5, seed: 7 }), null);
  assert.deepEqual(fireflyLayout(10, 10, 7), [], 'empty window, empty verge');
  assert.deepEqual(fireflyLayout(NaN, 100, 7), [], 'garbage window, empty verge');
});

test('fireflies: tracker counts an entry once, re-arms on leaving, and a landing is no sighting', () => {
  const tracker = createFireflyTracker();
  const hit = computeFireflies(atSwarm());
  assert.ok(hit && hit.inside, 'setup: the car is inside the swarm');

  const event = tracker.update(hit);
  assert.ok(event && event.swarm.id === hit.swarm.id, 'entering the stretch fires once');
  assert.equal(event.kind, 'fireflies-entered');
  assert.equal(tracker.passed, 1);
  assert.equal(tracker.update(hit), null, 'still inside stays quiet');

  assert.equal(tracker.update(null), null, 'leaving the stretch re-arms quietly');
  const again = tracker.update(hit);
  assert.ok(again, 'inside again after leaving counts again');
  assert.equal(tracker.passed, 2);

  tracker.reset();
  assert.equal(tracker.lastEvent, null);
  assert.equal(tracker.update(hit), null, 'landing inside a swarm is not entering it');
  assert.equal(tracker.passed, 2, 'the landing does not inflate the tally');
  assert.equal(tracker.update(null), null, 'leaving the landing spot clears the hold');
  assert.ok(tracker.update(hit), 'a later honest entry counts');

  assert.equal(tracker.update(undefined), null, 'garbage in, quiet out');
  assert.equal(tracker.update({}), null, 'swarm-less hit, quiet out');
});

test('fireflies: labels read right for both biomes', () => {
  assert.equal(fireflyLabel('hills'), 'FIREFLIES');
  assert.equal(fireflyLabel('offworld'), 'GLOW MOTES');
  assert.equal(fireflyLabel(undefined), 'FIREFLIES');
  const field = fireflyLayout(0, 60000, 7);
  assert.ok(field.length > 8, 'the seeded verge is properly peopled');
});
