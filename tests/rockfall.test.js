// tests/rockfall.test.js — falling-rock zones (src/world/rockfall.js):
// scene suitability, seeded scree zones kept clear of bores, decks and
// villages, the approach/inside picture with its assist pace and lane,
// the scheduled falls (progress, height, landed) and the once-per-stone
// tracker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  rockfallSuitability, rockfallLayout, rockfallAt, computeRockfall,
  rockFallProgress, createRockfallTracker,
  ROCKFALL_APPROACH_M, ROCKFALL_ASSIST_M, ROCKFALL_LANE_ACTIVE_M,
  ROCKFALL_FALL_TRIGGER_M, ROCKFALL_DROP_M,
} from '../src/world/rockfall.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';
import { villageLayout } from '../src/world/villages.js';

function allZones(seed = 7, s1 = 80000) {
  const list = rockfallLayout(0, s1, seed);
  assert.ok(list.length > 0, 'seeded drive must grow some rockfall zones');
  return list;
}
const inZone = (overrides = {}) => {
  const z = allZones()[0];
  return { s: z.sMid, seed: 7, suitability: 1, ...overrides };
};

test('rockfall: suitability — freeze–thaw winter hottest, wet shoulders next, dry summer quietest', () => {
  assert.equal(rockfallSuitability({ season: 'winter', precipitation: 'none' }), 1);
  assert.equal(rockfallSuitability({ season: 'spring', precipitation: 'rain' }), 0.8);
  assert.equal(rockfallSuitability({ season: 'autumn', precipitation: 'rain' }), 0.8);
  assert.equal(rockfallSuitability({ season: 'spring', precipitation: 'none' }), 0.65);
  assert.equal(rockfallSuitability({ season: 'summer', precipitation: 'none' }), 0.5);
  assert.equal(rockfallSuitability({ season: 'summer', location: 'offworld', precipitation: 'none' }), 0.9,
    'offworld scree is restless at the best of times');
  assert.ok(rockfallSuitability(null) >= 0 && rockfallSuitability(null) <= 1);
});

test('rockfall: layout is seeded, bucket-stable, spaced, and never in the opening stretch', () => {
  const a = allZones();
  assert.deepEqual(a, allZones(), 'same seed, same hills, every window');
  assert.ok(a.length >= 8, `an 80 km seeded drive grows a proper field of zones (got ${a.length})`);
  for (let i = 0; i < a.length; i++) {
    const z = a[i];
    assert.ok(z.s1 > z.s0 && z.lengthM >= 130 && z.lengthM <= 280, 'zone length sane');
    assert.ok(z.side === 1 || z.side === -1, 'hill side sane');
    assert.ok(z.severity >= 0.5 && z.severity <= 1, 'severity sane');
    assert.ok(z.recommendedMps >= 11 && z.recommendedMps <= 14, 'pace sane');
    assert.ok(z.bucket >= 1, 'the opening bucket runs below no hill');
    assert.ok(z.rocks.length >= 5 && z.rocks.length <= 12, 'fallen stones sane');
    assert.ok(z.falls.length === 1 || z.falls.length === 2, 'scheduled falls sane');
    for (const r of z.rocks) {
      assert.ok(r.s >= z.s0 && r.s <= z.s1, 'stone inside its zone');
      assert.ok(r.edgeM >= -0.7 && r.edgeM <= 2.7, 'stone near the foot of the slope');
      assert.ok(r.radiusM >= 0.35 && r.radiusM <= 1.1, 'stone size sane');
    }
    for (const f of z.falls) {
      assert.ok(f.s >= z.s0 && f.s <= z.s1, 'fall spot inside its zone');
      assert.ok(f.edgeM >= -0.4 && f.edgeM <= 0.8, 'falls land at the shoulder edge');
    }
    if (i > 0) assert.ok(z.s0 >= a[i - 1].s1, 'zones never overlap');
  }
  const shifted = rockfallLayout(137, 80137, 7);
  assert.equal(shifted[0].id, a[0].id, 'window shifts never move a zone');
  const other = rockfallLayout(0, 80000, 99);
  assert.notDeepEqual(
    other.map((z) => z.id), a.map((z) => z.id).slice(0, other.length),
    'a different seed plants different hills',
  );
});

test('rockfall: no zone ever crosses a bore, a deck or a village', () => {
  for (const seed of [7, 42, 1234]) {
    const list = rockfallLayout(0, 80000, seed);
    assert.ok(list.length > 0);
    for (const z of list) {
      const paved = [
        ...tunnelLayout(z.s0, z.s1, seed),
        ...bridgeLayout(z.s0, z.s1, seed),
        ...villageLayout(z.s0, z.s1, seed),
      ];
      assert.ok(!paved.some((r) => r.s0 < z.s1 && r.s1 > z.s0),
        `${z.id} (${z.s0.toFixed(0)}..${z.s1.toFixed(0)}) must keep clear of bores, decks and villages`);
    }
  }
});

test('rockfall: invalid windows and inputs yield nothing, never throw', () => {
  assert.deepEqual(rockfallLayout(10, 10, 7), []);
  assert.deepEqual(rockfallLayout(NaN, 100, 7), []);
  assert.deepEqual(rockfallLayout(0, -5, 7), []);
  assert.equal(computeRockfall(null).phase, null);
  assert.equal(computeRockfall({ s: NaN, seed: 7 }).phase, null);
  assert.equal(computeRockfall({ s: -10, seed: 7 }).phase, null);
  assert.equal(computeRockfall(inZone({ suitability: 0 })).phase, null,
    'a settled hillside reports no zone');
  assert.equal(rockfallAt(NaN, 7), null);
  assert.equal(rockFallProgress(null, 100), 0);
  assert.equal(rockFallProgress({ s: 100 }, NaN), 0);
});

test('rockfall: inside names the pace, the exit and the lane clear of the hill', () => {
  const z = allZones()[0];
  const c = computeRockfall(inZone());
  assert.ok(c.inside && c.phase === 'inside');
  assert.equal(c.side, z.side);
  assert.ok(Math.abs(c.exitDistanceM - (z.s1 - z.sMid)) < 1e-9, 'exit distance honest');
  assert.equal(c.recommendedMps, z.recommendedMps);
  assert.ok(c.laneActive && c.assistActive, 'assists are on the zone pace inside');
  const nominal = 1.75;
  assert.ok(Math.abs(c.laneOffsetM - (nominal - z.side * 0.95)) < 1e-9,
    'the lane steps away from the hill side');
  assert.ok(Math.sign(c.laneOffsetM - nominal) === -z.side, '…toward the open verge');
  // A narrow road caps the shifted lane inside the edge lines.
  const narrow = computeRockfall(inZone({ halfWidthM: 2.6 }));
  assert.ok(Math.abs(narrow.laneOffsetM) <= 1.0 + 1e-9, 'lane never asks off the tarmac');
  const far = computeRockfall({ s: z.s1 + ROCKFALL_APPROACH_M + 500, seed: 7, suitability: 1 });
  assert.equal(far.phase, null, 'quiet tarmac beyond every horizon stays quiet');
});

test('rockfall: approach names the zone and arms the assist inside its window', () => {
  const z = allZones().find((x) => x.s0 > 1000);
  assert.ok(z);
  const near = computeRockfall({ s: z.s0 - Math.min(100, ROCKFALL_ASSIST_M - 10), seed: 7, suitability: 1 });
  assert.equal(near.phase, 'approach');
  assert.equal(near.approaching, true);
  assert.ok(near.assistActive, 'the assist starts easing off inside the window');
  assert.ok(near.recommendedMps != null, 'the zone pace is named while approaching');
  const laneSoon = computeRockfall({ s: z.s0 - Math.min(60, ROCKFALL_LANE_ACTIVE_M - 10), seed: 7, suitability: 1 });
  assert.ok(laneSoon.laneActive, 'the lane steps clear as the face nears');
  const beyond = computeRockfall({ s: Math.max(0, z.s0 - ROCKFALL_APPROACH_M - 30), seed: 7, suitability: 1 });
  assert.ok(beyond.phase === null || beyond.zone.id !== z.id,
    'beyond the warning horizon the zone is not named');
});

test('rockfall: deeper faces ask for a slower pace', () => {
  for (const z of allZones()) {
    assert.ok(z.recommendedMps <= 16 - z.severity * 5 + 1e-9, 'busier stone, slower driving');
  }
  const severities = allZones().map((z) => z.severity);
  assert.ok(Math.max(...severities) - Math.min(...severities) > 0.2, 'faces vary enough to read');
});

test('rockfall: a scheduled stone falls over the approach and lands ahead of the car', () => {
  const z = allZones().find((x) => x.falls.length > 0);
  const fall = z.falls[0];
  assert.equal(rockFallProgress(fall, fall.s - ROCKFALL_FALL_TRIGGER_M - 50), 0, 'still on the face far out');
  const mid = rockFallProgress(fall, fall.s - ROCKFALL_FALL_TRIGGER_M / 2);
  assert.ok(mid > 0.4 && mid < 0.6, 'halfway down at half the closing distance');
  assert.equal(rockFallProgress(fall, fall.s), 1, 'landed as the car reaches the spot');
  assert.equal(rockFallProgress(fall, fall.s + 30), 1, '…and stays landed behind you');

  const before = computeRockfall({ s: fall.s - ROCKFALL_FALL_TRIGGER_M - 50, seed: 7, suitability: 1 });
  const f0 = before.falls.find((f) => f.id === fall.id);
  assert.ok(f0 && f0.progress === 0 && f0.heightM === ROCKFALL_DROP_M && !f0.falling && !f0.landed,
    'the stone waits at full height on the face');
  const during = computeRockfall({ s: fall.s - 20, seed: 7, suitability: 1 });
  const f1 = during.falls.find((f) => f.id === fall.id);
  assert.ok(f1 && f1.falling && f1.heightM < ROCKFALL_DROP_M * 0.4,
    'gravity has most of it done by the roadside');
  const after = computeRockfall({ s: fall.s + 10, seed: 7, suitability: 1 });
  const f2 = after.falls.find((f) => f.id === fall.id);
  assert.ok(f2 && f2.landed && f2.heightM === 0, 'at rest on the shoulder once past');
});

test('rockfall: tracker stays quiet until the stone lets go, then fires exactly once', () => {
  const z = allZones()[0];
  const fall = z.falls[0];
  const tracker = createRockfallTracker();
  assert.equal(tracker.update(null), null, 'garbage in, quiet out');
  const quiet = computeRockfall({ s: fall.s - ROCKFALL_FALL_TRIGGER_M - 80, seed: 7, suitability: 1 });
  // The approaches above put the car before the fall trigger: quiet.
  assert.equal(tracker.update(quiet), null, 'no event while the stone still sits on the face');
  const dropping = computeRockfall({ s: fall.s - 60, seed: 7, suitability: 1 });
  const ev = tracker.update(dropping);
  assert.ok(ev && ev.kind === 'fall' && ev.fall.id === fall.id, 'letting go fires the event');
  assert.equal(tracker.falls, 1);
  assert.equal(tracker.update(dropping), null, '…once, not every step spent watching');
  const landed = computeRockfall({ s: fall.s + 5, seed: 7, suitability: 1 });
  const later = tracker.update(landed);
  assert.ok(!later || later.fall.id !== fall.id, 'the landed stone itself does not re-fire');
  tracker.reset();
  const again = tracker.update(dropping);
  assert.ok(again && again.fall.id === fall.id, 'a reset (teleport) re-arms the stone');
  const teleported = createRockfallTracker().update(
    computeRockfall({ s: fall.s + 5, seed: 7, suitability: 1 }));
  assert.ok(!teleported || teleported.fall.id !== fall.id,
    'teleporting past a landed stone never counts as watching it fall');
});
