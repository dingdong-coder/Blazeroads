// tests/rainbows.test.js — rainbows & offworld prism fans
// (src/world/rainbows.js): seeded shower bows, shower-weather
// suitability per scene, the approach opacity envelope, the
// through-plane horizon and the once-per-bow tracker; bows never
// stand over kept ground.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  rainbowLayout, rainbowSuitability, computeRainbow, rainbowOpacity,
  createRainbowTracker, rainbowLabel,
  RAINBOW_BUCKET_M, RAINBOW_HORIZON_M, RAINBOW_PASS_M,
  RAINBOW_MIN_SUITABILITY, RAINBOW_BANDS,
} from '../src/world/rainbows.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';
import { villageLayout } from '../src/world/villages.js';
import { crossingLayout } from '../src/world/railCrossings.js';

const SPRING_SHOWER_DAWN = {
  season: 'spring', timeOfDay: 'sunrise', weather: 'cloudy', location: 'hills',
  precipitation: 'rain',
};

function firstBow(seed = 7) {
  const bows = rainbowLayout(0, 30000, seed);
  assert.ok(bows.length > 0, 'seeded field must raise some bows');
  return bows[0];
}
const atBow = (overrides = {}) => {
  const b = firstBow();
  return { seed: 7, ...SPRING_SHOWER_DAWN, ...overrides, s: b.sAt };
};

test('rainbows: layout is seeded, bucket-stable, spaced and never in the opening stretch', () => {
  const a = rainbowLayout(0, 60000, 7);
  const b = rainbowLayout(0, 60000, 7);
  assert.deepEqual(a, b, 'same seed, same sky');
  const other = rainbowLayout(0, 60000, 8);
  assert.notDeepEqual(a.map((x) => x.sAt), other.map((x) => x.sAt), 'a new seed re-seeds the showers');

  for (const rb of a) {
    assert.ok(rb.sAt >= RAINBOW_BUCKET_M, 'the opening bucket runs under a plain sky');
    assert.ok(rb.radiusM >= 80 && rb.radiusM <= 200, `crown ${rb.radiusM.toFixed(0)}m reads from far off`);
    assert.ok(rb.bandM >= 3 && rb.bandM <= 8, 'a colour band is metres wide, not ribbons');
    assert.ok(rb.intensity > 0.7 && rb.intensity <= 1, 'every seeded bow draws at some strength');
    assert.equal(typeof rb.doubleBow, 'boolean', 'double-bow flag is set per bow');
  }
  assert.equal(RAINBOW_BANDS, 6, 'six spectral bands');
  const buckets = a.map((x) => x.bucket);
  assert.equal(new Set(buckets).size, buckets.length, 'at most one bow per bucket');
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i].sAt - a[i - 1].sAt >= 1000, 'bows never crowd or double up close');
  }
  const shifted = rainbowLayout(137, 60137, 7).filter((x) => x.sAt >= 137);
  for (const rb of shifted) {
    assert.ok(a.some((q) => q.sAt === rb.sAt && q.radiusM === rb.radiusM),
      `${rb.id} present in both windows`);
  }
});

test('rainbows: no bow ever stands over a bore, a deck, a village or the rails', () => {
  const bows = rainbowLayout(0, 60000, 11);
  assert.ok(bows.length > 0, 'the seed raises bows');
  const check = (ranges, name) => {
    for (const rb of bows) {
      for (const r of ranges) {
        assert.ok(!(r.s0 < rb.sAt + 25 && r.s1 > rb.sAt - 25),
          `bow ${rb.id} keeps clear of ${name} ${r.id ?? ''}`);
      }
    }
  };
  check(tunnelLayout(0, 60000, 11), 'bore');
  check(bridgeLayout(0, 60000, 11), 'bridge');
  check(villageLayout(0, 60000, 11), 'village');
  for (const rb of bows) {
    for (const r of crossingLayout(0, 60000, 11)) {
      assert.ok(Math.abs(rb.sAt - r.s) >= 25, `bow ${rb.id} keeps clear of the rails`);
    }
  }
});

test('rainbows: suitability demands rain, rewards low sun, and never bows in snow or at hills night', () => {
  assert.ok(rainbowSuitability(SPRING_SHOWER_DAWN) > 0.9, 'a spring dawn shower is prime bow weather');
  assert.ok(rainbowSuitability({ ...SPRING_SHOWER_DAWN, timeOfDay: 'sunset' }) > 0.8,
    'a sunset shower bows nearly as brightly');
  assert.ok(rainbowSuitability({ ...SPRING_SHOWER_DAWN, timeOfDay: 'midday' }) < rainbowSuitability(SPRING_SHOWER_DAWN),
    'midday showers bow paler than dawn ones');
  assert.equal(rainbowSuitability({ ...SPRING_SHOWER_DAWN, precipitation: 'none' }), 0,
    'no shower, no bow — dry air holds nothing to refract');
  assert.equal(rainbowSuitability({ ...SPRING_SHOWER_DAWN, precipitation: 'snow' }), 0,
    'snow never bows');
  assert.equal(rainbowSuitability({ ...SPRING_SHOWER_DAWN, timeOfDay: 'night' }), 0,
    'hills nights bow never');
  assert.ok(rainbowSuitability({ ...SPRING_SHOWER_DAWN, season: 'winter' }) < rainbowSuitability(SPRING_SHOWER_DAWN),
    'winter showers bow faintly');

  const fanNight = { season: 'autumn', timeOfDay: 'night', weather: 'cloudy', location: 'offworld', precipitation: 'rain' };
  assert.ok(rainbowSuitability(fanNight) >= RAINBOW_MIN_SUITABILITY, 'offworld prism fans glow after dark');
  assert.equal(rainbowSuitability({ ...fanNight, precipitation: 'none' }), 0,
    'even offworld, a fan needs its shower');

  assert.equal(rainbowSuitability(null), 0, 'garbage in, quiet out');
  assert.equal(rainbowSuitability({}), 0, 'no scene, no bow');
  assert.equal(rainbowSuitability({ precipitation: 'rain' }), 0, 'rain alone, with no hour, bows nothing');
});

test('rainbows: opacity swells on the approach and lets go at the plane', () => {
  const full = { suitability: 1, intensity: 1 };
  assert.equal(rainbowOpacity({ ...full, distanceM: RAINBOW_HORIZON_M + 50 }), 0, 'beyond the horizon: nothing');
  assert.equal(rainbowOpacity({ ...full, distanceM: RAINBOW_HORIZON_M }), 0, 'at the horizon the bow has not formed yet');
  const mid = rainbowOpacity({ ...full, distanceM: 400 });
  assert.ok(mid > 0.9, `400 m out the bow draws boldly (${mid})`);
  assert.ok(rainbowOpacity({ ...full, distanceM: 700 }) < mid, 'the far approach is still forming');
  assert.ok(rainbowOpacity({ ...full, distanceM: 60 }) > 0.5, 'still solid close in');
  assert.equal(rainbowOpacity({ ...full, distanceM: 0 }), 0, 'in the plane itself the bow lets go');
  assert.equal(rainbowOpacity({ ...full, distanceM: -RAINBOW_PASS_M - 5 }), 0, 'behind the plane it stays gone');
  assert.ok(rainbowOpacity({ ...full, distanceM: -RAINBOW_PASS_M + 2 }) >= 0, 'just past abeam reads a sane value');
  assert.equal(rainbowOpacity({ suitability: 0, distanceM: 300 }), 0, 'unsuited weather draws nothing');
  assert.equal(rainbowOpacity({ ...full, distanceM: 300, intensity: 0 }), 0, 'a faint seeded bow stays faint');
  assert.ok(
    rainbowOpacity({ suitability: 1, distanceM: 300, intensity: 0.5 })
    < rainbowOpacity({ suitability: 1, distanceM: 300, intensity: 1 }),
    'seeded intensity scales the drawing');
  assert.equal(rainbowOpacity(null), 0, 'garbage in, invisible out');
  assert.equal(rainbowOpacity({ distanceM: NaN }), 0, 'garbage distance, invisible out');
});

test('rainbows: compute names the nearest bow ahead and calls the through-plane pass', () => {
  const rb = firstBow();
  const ahead = computeRainbow({ seed: 7, ...SPRING_SHOWER_DAWN, s: rb.sAt - 180 });
  assert.ok(ahead && ahead.bow.id === rb.id, 'the bow ahead within the horizon is named');
  assert.ok(Math.abs(ahead.distanceM - 180) < 1e-9, 'distance reads to the plane of the arc');
  assert.equal(ahead.overhead, false, '180 m out is approaching, not through');
  assert.ok(ahead.suitability >= RAINBOW_MIN_SUITABILITY, 'the hit carries the shower weather');

  const through = computeRainbow({ seed: 7, ...SPRING_SHOWER_DAWN, s: rb.sAt });
  assert.ok(through && through.bow.id === rb.id && through.overhead, 'in the plane is through the bow');
  assert.equal(through.distanceM, 0, 'through reads zero distance');

  const justPast = computeRainbow({ seed: 7, ...SPRING_SHOWER_DAWN, s: rb.sAt + RAINBOW_PASS_M - 2 });
  assert.ok(justPast && justPast.overhead, 'still within the pass window just past the plane');

  const beyond = computeRainbow({ seed: 7, ...SPRING_SHOWER_DAWN, s: Math.max(0, rb.sAt - RAINBOW_HORIZON_M - 500) });
  assert.ok(!beyond || beyond.bow.id !== rb.id, 'beyond the horizon the bow is not named yet');
  assert.ok(RAINBOW_HORIZON_M >= 700, 'the warning horizon gives room to look up');

  assert.equal(computeRainbow(atBow({ precipitation: 'none' })), null, 'dry weather names no bow');
  assert.equal(computeRainbow(atBow({ precipitation: 'snow' })), null, 'snow names no bow');
  assert.equal(computeRainbow(atBow({ timeOfDay: 'night' })), null, 'hills nights name no bow');
  assert.equal(computeRainbow(null), null);
  assert.equal(computeRainbow({ s: NaN, seed: 7 }), null);
  assert.equal(computeRainbow({ s: -5, seed: 7 }), null);
  assert.deepEqual(rainbowLayout(10, 10, 7), [], 'empty window, empty sky');
  assert.deepEqual(rainbowLayout(NaN, 100, 7), [], 'garbage window, empty sky');
});

test('rainbows: tracker counts a through-pass once, re-arms on leaving, and a landing is no sighting', () => {
  const tracker = createRainbowTracker();
  const hit = computeRainbow(atBow());
  assert.ok(hit && hit.overhead, 'setup: the car is in the bow plane');

  const event = tracker.update(hit);
  assert.ok(event && event.bow.id === hit.bow.id, 'driving through the plane fires once');
  assert.equal(event.kind, 'rainbow-overhead');
  assert.equal(tracker.passed, 1);
  assert.equal(tracker.update(hit), null, 'still in the plane stays quiet');

  assert.equal(tracker.update(null), null, 'leaving the neighbourhood re-arms quietly');
  const again = tracker.update(hit);
  assert.ok(again, 'through again after leaving counts again');
  assert.equal(tracker.passed, 2);

  tracker.reset();
  assert.equal(tracker.lastEvent, null);
  assert.equal(tracker.update(hit), null, 'landing in a bow is not a sighting');
  assert.equal(tracker.passed, 2, 'the landing does not inflate the tally');
  assert.equal(tracker.update(null), null, 'leaving the landing spot clears the hold');
  assert.ok(tracker.update(hit), 'a later honest pass through counts');

  assert.equal(tracker.update(undefined), null, 'garbage in, quiet out');
  assert.equal(tracker.update({}), null, 'bow-less hit, quiet out');
});

test('rainbows: labels read right for both biomes', () => {
  assert.equal(rainbowLabel('hills'), 'RAINBOW');
  assert.equal(rainbowLabel('offworld'), 'PRISM FAN');
  assert.equal(rainbowLabel(undefined), 'RAINBOW');
  const field = rainbowLayout(0, 60000, 7);
  assert.ok(field.length > 5, 'the seeded sky is properly showered');
});
