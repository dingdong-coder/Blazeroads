// tests/balloons.test.js — hot-air balloons & sky lanterns
// (src/world/balloons.js): seeded sky waypoints, flying-weather
// suitability per scene, the deterministic wander, the overhead
// horizon and the once-per-balloon tracker; balloons never hang
// over kept ground.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  balloonLayout, balloonPosition, balloonSuitability, computeBalloon,
  createBalloonTracker, balloonLabel,
  BALLOON_BUCKET_M, BALLOON_HORIZON_M, BALLOON_OVERHEAD_M,
  BALLOON_MIN_SUITABILITY, BALLOON_PALETTES,
} from '../src/world/balloons.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';
import { villageLayout } from '../src/world/villages.js';
import { crossingLayout } from '../src/world/railCrossings.js';

const CLEAR_DAWN = {
  season: 'summer', timeOfDay: 'sunrise', weather: 'clear', location: 'hills',
};

function firstBalloon(seed = 7) {
  const balloons = balloonLayout(0, 30000, seed);
  assert.ok(balloons.length > 0, 'seeded field must raise some balloons');
  return balloons[0];
}
const atBalloon = (overrides = {}) => {
  const b = firstBalloon();
  return { seed: 7, timeS: 0, ...CLEAR_DAWN, ...overrides, s: balloonPosition(b, 0).s };
};

test('balloons: layout is seeded, bucket-stable, spaced and never in the opening stretch', () => {
  const a = balloonLayout(0, 60000, 7);
  const b = balloonLayout(0, 60000, 7);
  assert.deepEqual(a, b, 'same seed, same sky');
  const other = balloonLayout(0, 60000, 8);
  assert.notDeepEqual(a.map((x) => x.sAt), other.map((x) => x.sAt), 'a new seed re-seeds the flight');

  for (const bl of a) {
    assert.ok(bl.sAt >= BALLOON_BUCKET_M, 'the opening bucket flies under empty sky');
    assert.ok(Math.abs(bl.baseLatM) >= 40 && Math.abs(bl.baseLatM) <= 300,
      'ground point hangs off to one side of the road');
    assert.ok(bl.heightM >= 40 && bl.heightM <= 140, `cruise altitude ${bl.heightM.toFixed(0)}m sane`);
    assert.ok(bl.radiusM >= 5 && bl.radiusM <= 13, 'envelope reads at distance');
    assert.ok(Number.isInteger(bl.palette) && bl.palette >= 0 && bl.palette < BALLOON_PALETTES,
      'palette index within the fleet colourways');
  }
  const buckets = a.map((x) => x.bucket);
  assert.equal(new Set(buckets).size, buckets.length, 'at most one balloon per bucket');
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i].sAt - a[i - 1].sAt >= 900, 'balloons never crowd or double up');
  }
  const shifted = balloonLayout(137, 60137, 7).filter((x) => x.sAt >= 137);
  for (const bl of shifted) {
    assert.ok(a.some((q) => q.sAt === bl.sAt && q.palette === bl.palette),
      `${bl.id} present in both windows`);
  }
});

test('balloons: no balloon ever hangs over a bore, a deck, a village or the rails', () => {
  const balloons = balloonLayout(0, 60000, 11);
  assert.ok(balloons.length > 0, 'the seed raises balloons');
  const check = (ranges, name) => {
    for (const bl of balloons) {
      for (const r of ranges) {
        assert.ok(!(r.s0 < bl.sAt + 25 && r.s1 > bl.sAt - 25),
          `balloon ${bl.id} keeps clear of ${name} ${r.id ?? ''}`);
      }
    }
  };
  check(tunnelLayout(0, 60000, 11), 'bore');
  check(bridgeLayout(0, 60000, 11), 'bridge');
  check(villageLayout(0, 60000, 11), 'village');
  for (const bl of balloons) {
    for (const r of crossingLayout(0, 60000, 11)) {
      assert.ok(Math.abs(bl.sAt - r.s) >= 25, `balloon ${bl.id} keeps clear of the rails`);
    }
  }
});

test('balloons: suitability flies clear dawns best, grounds rain, snow, cloud and hills nights', () => {
  assert.ok(balloonSuitability(CLEAR_DAWN) > 0.8, 'a clear summer dawn is prime ballooning weather');
  assert.equal(balloonSuitability({ ...CLEAR_DAWN, precipitation: 'rain' }), 0, 'rain grounds every balloon');
  assert.equal(balloonSuitability({ ...CLEAR_DAWN, precipitation: 'snow' }), 0, 'snow grounds every balloon');
  assert.ok(balloonSuitability({ ...CLEAR_DAWN, weather: 'cloudy' }) < BALLOON_MIN_SUITABILITY,
    'low cloud keeps the fleet on the ground');
  assert.equal(balloonSuitability({ ...CLEAR_DAWN, timeOfDay: 'night' }), 0,
    'hills nights fly nothing');
  assert.ok(balloonSuitability({ ...CLEAR_DAWN, season: 'winter' }) < balloonSuitability(CLEAR_DAWN),
    'winter mornings fly less readily than summer ones');

  const lanternNight = { season: 'summer', timeOfDay: 'night', weather: 'clear', location: 'offworld' };
  assert.ok(balloonSuitability(lanternNight) > 0.8, 'offworld lanterns glow best after dark');
  assert.ok(balloonSuitability({ ...lanternNight, timeOfDay: 'midday' }) < balloonSuitability(lanternNight),
    'offworld middays are the quiet sky');

  assert.equal(balloonSuitability(null), 0, 'garbage in, quiet out');
  assert.equal(balloonSuitability({}), 0, 'no scene, no balloons');
  assert.equal(balloonSuitability({ timeOfDay: 'brunch' }), 0, 'unknown hour, no balloons');
});

test('balloons: position wanders, bobs and turns deterministically without leaving home', () => {
  const bl = firstBalloon();
  const p0 = balloonPosition(bl, 0);
  assert.deepEqual(balloonPosition(bl, 0), p0, 'same instant, same sky');
  assert.ok(Math.abs(p0.s - bl.sAt) <= bl.alongWanderM + 1e-9, 'along-road drift stays a wander, not a migration');
  assert.ok(Math.abs(p0.lat - bl.baseLatM) <= bl.lateralWanderM + 1e-9, 'lateral sway stays local');
  assert.ok(Math.abs(p0.heightM - bl.heightM) <= bl.bobM + 1e-9, 'the bob breathes about cruise altitude');

  const seen = new Set();
  for (let t = 0; t <= 600; t += 30) {
    const p = balloonPosition(bl, t);
    assert.ok(p.heightM >= 20, 'never sinks toward the rooftops');
    assert.ok(Math.abs(p.s - bl.sAt) <= bl.alongWanderM + 1e-9, 'the wander never migrates');
    seen.add(`${p.s.toFixed(1)}|${p.lat.toFixed(1)}|${p.heightM.toFixed(1)}`);
  }
  assert.ok(seen.size > 8, 'the balloon visibly travels its wander over ten minutes');

  const garbage = balloonPosition(null, 10);
  assert.ok(Number.isFinite(garbage.s) && Number.isFinite(garbage.heightM), 'garbage balloon, sane fallback');
  assert.ok(Number.isFinite(balloonPosition(bl, NaN).s), 'garbage time, finite answer');
});

test('balloons: compute names the nearest balloon ahead and calls the overhead pass', () => {
  const bl = firstBalloon();
  const pos0 = balloonPosition(bl, 0);

  const ahead = computeBalloon({ seed: 7, ...CLEAR_DAWN, timeS: 0, s: pos0.s - 180 });
  assert.ok(ahead && ahead.balloon.id === bl.id, 'the balloon ahead within the horizon is named');
  assert.ok(Math.abs(ahead.distanceM - 180) < 2, 'distance reads along the ground track');
  assert.equal(ahead.overhead, false, '180 m out is approaching, not overhead');
  assert.ok(ahead.suitability >= BALLOON_MIN_SUITABILITY, 'the hit carries the flying weather');

  const under = computeBalloon({ seed: 7, ...CLEAR_DAWN, timeS: 0, s: pos0.s });
  assert.ok(under && under.balloon.id === bl.id && under.overhead, 'abeam the ground point is overhead');
  assert.ok(under.distanceM < 1e-9, 'overhead reads zero distance');

  const justPast = computeBalloon({ seed: 7, ...CLEAR_DAWN, timeS: 0, s: pos0.s + BALLOON_OVERHEAD_M - 2 });
  assert.ok(justPast && justPast.overhead, 'still within the overhead window just past abeam');

  const beyond = computeBalloon({ seed: 7, ...CLEAR_DAWN, timeS: 0, s: Math.max(0, pos0.s - BALLOON_HORIZON_M - 500) });
  assert.ok(!beyond || beyond.balloon.id !== bl.id, 'beyond the horizon the balloon is not named yet');
  assert.ok(BALLOON_HORIZON_M >= 400, 'the warning horizon gives room to look up');

  assert.equal(computeBalloon(atBalloon({ weather: 'cloudy' })), null, 'grounded weather names no balloon');
  assert.equal(computeBalloon(atBalloon({ precipitation: 'rain' })), null, 'rain names no balloon');
  assert.equal(computeBalloon(null), null);
  assert.equal(computeBalloon({ s: NaN, seed: 7 }), null);
  assert.equal(computeBalloon({ s: -5, seed: 7 }), null);
  assert.deepEqual(balloonLayout(10, 10, 7), [], 'empty window, empty sky');
  assert.deepEqual(balloonLayout(NaN, 100, 7), [], 'garbage window, empty sky');
});

test('balloons: tracker counts an overhead pass once, re-arms on leaving, and a landing is no sighting', () => {
  const tracker = createBalloonTracker();
  const hit = computeBalloon(atBalloon());
  assert.ok(hit && hit.overhead, 'setup: the balloon is overhead');

  const event = tracker.update(hit);
  assert.ok(event && event.balloon.id === hit.balloon.id, 'passing underneath fires once');
  assert.equal(event.kind, 'balloon-overhead');
  assert.equal(tracker.passed, 1);
  assert.equal(tracker.update(hit), null, 'still underneath stays quiet');

  assert.equal(tracker.update(null), null, 'leaving the neighbourhood re-arms quietly');
  const again = tracker.update(hit);
  assert.ok(again, 'underneath again after leaving counts again');
  assert.equal(tracker.passed, 2);

  tracker.reset();
  assert.equal(tracker.lastEvent, null);
  assert.equal(tracker.update(hit), null, 'landing underneath a balloon is not a sighting');
  assert.equal(tracker.passed, 2, 'the landing does not inflate the tally');
  assert.equal(tracker.update(null), null, 'leaving the landing spot clears the hold');
  assert.ok(tracker.update(hit), 'a later honest pass overhead counts');

  assert.equal(tracker.update(undefined), null, 'garbage in, quiet out');
  assert.equal(tracker.update({}), null, 'balloon-less hit, quiet out');
});

test('balloons: labels read right for both biomes', () => {
  assert.equal(balloonLabel('hills'), 'HOT-AIR BALLOON');
  assert.equal(balloonLabel('offworld'), 'SKY LANTERN');
  assert.equal(balloonLabel(undefined), 'HOT-AIR BALLOON');
  const field = balloonLayout(0, 60000, 7);
  assert.ok(field.length > 5, 'the seeded sky is properly peopled');
});
