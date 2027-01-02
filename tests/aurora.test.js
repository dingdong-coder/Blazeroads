// tests/aurora.test.js — aurora displays & offworld veil lights
// (src/world/aurora.js): seeded night stretches, darkness/clear-air
// suitability per scene, the approach envelope, the inside-stretch
// naming and the once-per-display tracker; displays never hang
// over kept ground.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  auroraLayout, auroraSuitability, computeAurora, auroraStrength,
  auroraCurtainWave, auroraRayShade, createAuroraTracker, auroraLabel,
  AURORA_BUCKET_M, AURORA_HORIZON_M, AURORA_MIN_SUITABILITY,
  AURORA_APPROACH_M, AURORA_MIN_LENGTH_M, AURORA_MAX_LENGTH_M,
} from '../src/world/aurora.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';
import { villageLayout } from '../src/world/villages.js';
import { crossingLayout } from '../src/world/railCrossings.js';

const WINTER_NIGHT = {
  season: 'winter', timeOfDay: 'night', weather: 'clear', location: 'hills',
  precipitation: 'none',
};

function firstDisplay(seed = 7) {
  const displays = auroraLayout(0, 40000, seed);
  assert.ok(displays.length > 0, 'seeded field must raise some displays');
  return displays[0];
}
const atDisplay = (overrides = {}) => {
  const d = firstDisplay();
  return { seed: 7, ...WINTER_NIGHT, ...overrides, s: d.sAt };
};

test('aurora: layout is seeded, bucket-stable, spaced and never in the opening stretch', () => {
  const a = auroraLayout(0, 80000, 7);
  const b = auroraLayout(0, 80000, 7);
  assert.deepEqual(a, b, 'same seed, same night sky');
  const other = auroraLayout(0, 80000, 8);
  assert.notDeepEqual(a.map((x) => x.s0), other.map((x) => x.s0), 'a new seed re-seeds the displays');

  for (const d of a) {
    assert.ok(d.s0 >= AURORA_BUCKET_M, 'the opening bucket runs under a plain sky');
    assert.ok(d.lengthM >= AURORA_MIN_LENGTH_M && d.lengthM <= AURORA_MAX_LENGTH_M,
      `stretch ${d.lengthM.toFixed(0)}m is a place, not a moment`);
    assert.ok(Math.abs(d.s1 - d.s0 - d.lengthM) < 1e-9, 's1 closes the stretch');
    assert.ok(Math.abs(d.sAt - (d.s0 + d.s1) / 2) < 1e-9, 'sAt centres the stretch');
    assert.ok(d.side === 1 || d.side === -1, 'the curtains hang over one verge');
    assert.ok(d.intensity > 0.7 && d.intensity <= 1, 'every seeded display draws at some strength');
    assert.ok(d.widthM >= 500 && d.widthM <= 1200, 'the span reads across the sky');
    assert.ok(d.heightM >= 100 && d.heightM <= 300, 'the curtains are tall, not ribbons');
    assert.ok(d.curtains >= 2 && d.curtains <= 3, 'two or three drapes');
  }
  const buckets = a.map((x) => x.bucket);
  assert.equal(new Set(buckets).size, buckets.length, 'at most one display per bucket');
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i].s0 - a[i - 1].s1 >= 1000, 'displays never crowd or overlap');
  }
  const shifted = auroraLayout(137, 80137, 7).filter((x) => x.s0 >= 137);
  for (const d of shifted) {
    assert.ok(a.some((q) => q.s0 === d.s0 && q.s1 === d.s1), `${d.id} present in both windows`);
  }
});

test('aurora: no display ever hangs over a bore, a deck, a village or the rails', () => {
  const displays = auroraLayout(0, 80000, 11);
  assert.ok(displays.length > 0, 'the seed raises displays');
  const check = (ranges, name) => {
    for (const d of displays) {
      for (const r of ranges) {
        assert.ok(!(r.s0 < d.s1 && r.s1 > d.s0),
          `display ${d.id} keeps clear of ${name} ${r.id ?? ''}`);
      }
    }
  };
  check(tunnelLayout(0, 80000, 11), 'bore');
  check(bridgeLayout(0, 80000, 11), 'bridge');
  check(villageLayout(0, 80000, 11), 'village');
  for (const d of displays) {
    for (const r of crossingLayout(0, 80000, 11)) {
      assert.ok(!(d.s0 - 20 <= r.s && r.s <= d.s1 + 20),
        `display ${d.id} keeps clear of the rails`);
    }
  }
});

test('aurora: suitability demands darkness and clear air, rewards winter nights, and never lights a day sky', () => {
  assert.ok(auroraSuitability(WINTER_NIGHT) > 0.9, 'a clear winter night is prime display weather');
  assert.ok(auroraSuitability({ ...WINTER_NIGHT, season: 'autumn' }) > 0.7,
    'an autumn night lights nearly as well');
  assert.ok(auroraSuitability({ ...WINTER_NIGHT, season: 'summer' })
    < auroraSuitability(WINTER_NIGHT), 'bright summer nights draw fainter');
  assert.ok(auroraSuitability({ ...WINTER_NIGHT, weather: 'cloudy' }) < AURORA_MIN_SUITABILITY,
    'cloud smothers the hills show');
  assert.equal(auroraSuitability({ ...WINTER_NIGHT, precipitation: 'rain' }), 0,
    'falling rain draws nothing');
  assert.equal(auroraSuitability({ ...WINTER_NIGHT, precipitation: 'snow' }), 0,
    'falling snow draws nothing');
  assert.equal(auroraSuitability({ ...WINTER_NIGHT, timeOfDay: 'midday' }), 0,
    'midday has no dark to light');
  assert.ok(auroraSuitability({ ...WINTER_NIGHT, timeOfDay: 'sunset' }) < AURORA_MIN_SUITABILITY,
    'a hills sunset is still too bright');

  const veilDusk = { season: 'summer', timeOfDay: 'sunset', weather: 'clear', location: 'offworld', precipitation: 'none' };
  assert.ok(auroraSuitability(veilDusk) >= AURORA_MIN_SUITABILITY, 'offworld veils glow at dusk');
  assert.ok(auroraSuitability({ ...veilDusk, weather: 'cloudy' }) < auroraSuitability(veilDusk),
    'offworld cloud dulls the veil too');
  assert.equal(auroraSuitability({ ...veilDusk, precipitation: 'rain' }), 0,
    'even offworld, a veil needs clear air');

  assert.equal(auroraSuitability(null), 0, 'garbage in, quiet out');
  assert.equal(auroraSuitability({}), 0, 'no scene, no display');
  assert.equal(auroraSuitability({ timeOfDay: 'teatime' }), 0, 'an unknown hour lights nothing');
});

test('aurora: strength swells on the approach, holds through the stretch and settles behind', () => {
  const d = firstDisplay();
  const full = { suitability: 1 };
  assert.equal(auroraStrength(d, d.s0 - AURORA_APPROACH_M - 50, 1), 0, 'beyond the approach: nothing');
  assert.equal(auroraStrength(d, d.s0 - AURORA_APPROACH_M, 1), 0, 'at the swell\'s foot the show has not formed');
  const near = auroraStrength(d, d.s0 - 100, 1);
  assert.ok(near > 0.7, `100 m out the curtains already stand (${near.toFixed(2)})`);
  assert.ok(auroraStrength(d, d.s0 - 500, 1) < near, 'the far approach is still forming');
  const heart = auroraStrength(d, d.sAt, 1);
  assert.ok(heart >= d.intensity - 1e-9, 'the heart of the stretch draws at full seeded strength');
  assert.ok(auroraStrength(d, d.s0 + 10, 1) < heart, 'the near edge is soft, not a wall');
  assert.ok(auroraStrength(d, d.s1 - 10, 1) < heart, 'the far edge softens too');
  assert.equal(auroraStrength(d, d.s1 + 400, 1), 0, 'well past the tail it has settled away');
  assert.ok(auroraStrength(d, d.s1 + 60, 1) > 0 && auroraStrength(d, d.s1 + 60, 1) < heart,
    'just past the far edge the glow lingers briefly');
  assert.equal(auroraStrength(d, d.sAt, 0), 0, 'unsuited weather draws nothing');
  assert.ok(
    auroraStrength(d, d.sAt, 0.5) < auroraStrength(d, d.sAt, 1),
    'scene suitability scales the drawing',
  );
  assert.equal(auroraStrength(null, 100, 1), 0, 'garbage in, invisible out');
  assert.equal(auroraStrength(d, NaN, 1), 0, 'garbage position, invisible out');
  assert.equal(auroraStrength({ s0: 10, s1: 5 }, 7, 1), 0, 'an inverted stretch draws nothing');
});

test('aurora: compute names the next display ahead and calls the inside of the stretch', () => {
  const d = firstDisplay();
  const ahead = computeAurora({ seed: 7, ...WINTER_NIGHT, s: d.s0 - 180 });
  assert.ok(ahead && ahead.display.id === d.id, 'the display ahead within the horizon is named');
  assert.ok(Math.abs(ahead.distanceM - 180) < 1e-9, 'distance reads to the near edge of the stretch');
  assert.equal(ahead.inside, false, '180 m out is approaching, not inside');
  assert.equal(ahead.ahead, true);
  assert.ok(ahead.suitability >= AURORA_MIN_SUITABILITY, 'the hit carries tonight\'s weather');
  assert.ok(ahead.strength > 0, 'the approaching display already draws some');

  const inside = computeAurora({ seed: 7, ...WINTER_NIGHT, s: d.sAt });
  assert.ok(inside && inside.display.id === d.id && inside.inside, 'the car under the curtains is inside');
  assert.equal(inside.distanceM, 0, 'inside reads zero distance to the edge');
  assert.ok(Math.abs(inside.remainingM - (d.s1 - d.sAt)) < 1e-9, 'remaining reads to the far edge');

  const atEdge = computeAurora({ seed: 7, ...WINTER_NIGHT, s: d.s0 });
  assert.ok(atEdge && atEdge.inside, 'the near edge itself counts as inside');

  const beyond = computeAurora({
    seed: 7, ...WINTER_NIGHT,
    s: Math.max(0, d.s0 - AURORA_HORIZON_M - 800),
  });
  assert.ok(!beyond || beyond.display.id !== d.id, 'beyond the horizon the display is not named yet');
  assert.ok(AURORA_HORIZON_M >= 1000, 'the naming horizon gives room to look up');

  assert.equal(computeAurora(atDisplay({ timeOfDay: 'midday' })), null, 'daylight names no display');
  assert.equal(computeAurora(atDisplay({ precipitation: 'snow' })), null, 'falling snow names no display');
  assert.equal(computeAurora(atDisplay({ weather: 'cloudy' })), null, 'hills cloud names no display');
  assert.equal(computeAurora(null), null);
  assert.equal(computeAurora({ s: NaN, seed: 7 }), null);
  assert.equal(computeAurora({ s: -5, seed: 7 }), null);
  assert.deepEqual(auroraLayout(10, 10, 7), [], 'empty window, empty sky');
  assert.deepEqual(auroraLayout(NaN, 100, 7), [], 'garbage window, empty sky');
});

test('aurora: the curtain wave and ray shade are deterministic, bounded and alive', () => {
  const d = firstDisplay();
  for (const t of [0, 3.7, 42]) {
    for (const a of [0, 0.25, 0.5, 0.75, 1]) {
      const w = auroraCurtainWave(d, t, a, 1);
      assert.ok(w >= -1 && w <= 1, `wave ${w} stays in bounds`);
      const shade = auroraRayShade(d, t, a);
      assert.ok(shade >= 0.5 && shade <= 1, `ray shade ${shade.toFixed(2)} stays in bounds`);
    }
  }
  assert.equal(auroraCurtainWave(d, 5, 0.4, 2), auroraCurtainWave(d, 5, 0.4, 2),
    'the same moment replays the same ripple');
  assert.notEqual(auroraCurtainWave(d, 5, 0.1), auroraCurtainWave(d, 40, 0.1),
    'the ripple moves on');
  assert.notEqual(auroraCurtainWave(d, 5, 0.4, 0), auroraCurtainWave(d, 5, 0.4, 1),
    'each curtain drapes on its own offset');
  assert.equal(auroraCurtainWave(null, NaN, NaN), auroraCurtainWave(null, 0, 0.5),
    'garbage in, still-versus-still out');
});

test('aurora: tracker counts an entry once, re-arms on leaving, and a landing is no entry', () => {
  const tracker = createAuroraTracker();
  const hit = computeAurora(atDisplay());
  assert.ok(hit && hit.inside, 'setup: the car is inside the display');

  const event = tracker.update(hit);
  assert.ok(event && event.display.id === hit.display.id, 'driving into the stretch fires once');
  assert.equal(event.kind, 'aurora-entered');
  assert.equal(tracker.passed, 1);
  assert.equal(tracker.update(hit), null, 'still under the curtains stays quiet');

  assert.equal(tracker.update(null), null, 'leaving the neighbourhood re-arms quietly');
  const again = tracker.update(hit);
  assert.ok(again, 'entering again after leaving counts again');
  assert.equal(tracker.passed, 2);

  tracker.reset();
  assert.equal(tracker.lastEvent, null);
  assert.equal(tracker.update(hit), null, 'landing inside a display is not an entry');
  assert.equal(tracker.passed, 2, 'the landing does not inflate the tally');
  assert.equal(tracker.update(null), null, 'leaving the landing spot clears the hold');
  assert.ok(tracker.update(hit), 'a later honest entry counts');

  assert.equal(tracker.update(undefined), null, 'garbage in, quiet out');
  assert.equal(tracker.update({}), null, 'display-less hit, quiet out');
});

test('aurora: labels read right for both biomes', () => {
  assert.equal(auroraLabel('hills'), 'AURORA');
  assert.equal(auroraLabel('offworld'), 'VEIL LIGHT');
  assert.equal(auroraLabel(undefined), 'AURORA');
  const field = auroraLayout(0, 80000, 7);
  assert.ok(field.length > 5, 'the seeded night sky is properly lit');
});
