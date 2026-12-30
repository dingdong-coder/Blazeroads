// tests/dustDevils.test.js — dust devils (src/world/dustDevils.js):
// seeded funnels, clear-air suitability, the crossing choreography,
// the skirt push (strength, sign, falloff) and the assist window;
// devils never cross a bore, a deck, a village or the rails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dustDevilSuitability, dustDevilLayout, createDustDevilTracker,
  devilRecommendedMps, dustDevilLabel,
  DUST_DEVIL_BUCKET_M, DUST_DEVIL_TRIGGER_M, DUST_DEVIL_MIN_SUITABILITY,
  DUST_DEVIL_MAX_PUSH_MPS2, DUST_DEVIL_MIN_HEIGHT_M, DUST_DEVIL_MAX_HEIGHT_M,
} from '../src/world/dustDevils.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';
import { villageLayout } from '../src/world/villages.js';
import { crossingLayout } from '../src/world/railCrossings.js';

const HOT = { season: 'summer', timeOfDay: 'midday', weather: 'clear' };
const WET = { season: 'spring', timeOfDay: 'midday', weather: 'cloudy', precipitation: 'rain' };

function firstDevil(seed = 7) {
  const devils = dustDevilLayout(0, 12000, seed);
  assert.ok(devils.length > 0, 'seeded field must grow some devils');
  return devils[0];
}
const nearDevil = (overrides = {}) => {
  const d = firstDevil();
  return { s: d.sCross - 120, lat: 0, seed: 7, dt: 0.016, ...HOT, ...overrides };
};

test('dust devils: suitability follows clear-air heat — hot clear middays spin, wet scenes do not', () => {
  assert.equal(dustDevilSuitability(HOT), 1, 'clear summer midday is full spin weather');
  assert.ok(dustDevilSuitability(WET) < DUST_DEVIL_MIN_SUITABILITY,
    `cloudy rain grows no funnels (${dustDevilSuitability(WET).toFixed(3)})`);
  assert.ok(dustDevilSuitability({ ...HOT, weather: 'cloudy' }) < dustDevilSuitability(HOT),
    'cloud caps the column');
  assert.ok(dustDevilSuitability({ ...HOT, timeOfDay: 'night' }) < dustDevilSuitability(HOT),
    'night air barely stirs');
  assert.ok(dustDevilSuitability({ ...HOT, season: 'winter' }) < dustDevilSuitability(HOT),
    'winter trades spinners for still cold');
  assert.ok(dustDevilSuitability({ ...HOT, precipitation: 'snow' }) < DUST_DEVIL_MIN_SUITABILITY,
    'falling snow collapses the column');
  assert.ok(dustDevilSuitability({ ...HOT, precipitation: 'rain' }) < dustDevilSuitability(HOT),
    'rain wets the dust flat');
  const off = dustDevilSuitability({ location: 'offworld', timeOfDay: 'midday', weather: 'clear', season: 'winter' });
  assert.ok(off > 0.4, `offworld dust runs steady (${off.toFixed(2)})`);
  assert.equal(dustDevilSuitability(null), 0);
  assert.equal(dustDevilSuitability({}), 0);
  assert.equal(dustDevilSuitability({ timeOfDay: 'brunch' }), 0, 'unknown scene, no spin');
});

test('dust devils: layout is seeded, bucket-stable and never in the opening stretch', () => {
  const a = dustDevilLayout(0, 10000, 7);
  const b = dustDevilLayout(0, 10000, 7);
  assert.deepEqual(a, b, 'same seed, same funnels');
  const other = dustDevilLayout(0, 10000, 8);
  assert.notDeepEqual(a.map((x) => x.sCross), other.map((x) => x.sCross), 'a new seed re-seeds the wind');

  for (const d of a) {
    assert.ok(d.sCross >= DUST_DEVIL_BUCKET_M, 'the opening bucket stays funnel-free');
    assert.ok(d.peak >= 0.5 && d.peak <= 1, 'peak in range');
    assert.ok(d.heightM >= DUST_DEVIL_MIN_HEIGHT_M && d.heightM <= DUST_DEVIL_MAX_HEIGHT_M,
      'height in range');
    assert.ok(d.radiusM >= 1.3 && d.radiusM <= 2.3, 'skirt radius sensible');
    assert.ok(d.crossSpeedMps >= 1.7 && d.crossSpeedMps <= 2.7, 'crossing pace sensible');
    assert.ok(d.fromSide === 1 || d.fromSide === -1, 'home verge is seeded');
    assert.ok(d.spinDir === 1 || d.spinDir === -1, 'spin direction is seeded');
  }
  const buckets = a.map((x) => x.bucket);
  assert.equal(new Set(buckets).size, buckets.length, 'at most one devil per bucket');
  // A shifted window returns the same devils (no swimming on rebuild).
  const shifted = dustDevilLayout(137, 10137, 7).filter((x) => x.sCross >= 137);
  for (const d of shifted) {
    assert.ok(a.some((q) => q.sCross === d.sCross && q.peak === d.peak), `${d.id} present in both windows`);
  }
});

test('dust devils: no funnel ever crosses a bore, a deck, a village or the rails', () => {
  const devils = dustDevilLayout(0, 60000, 11);
  assert.ok(devils.length > 0, 'the seed grows devils to check');
  const kept = [
    ...tunnelLayout(0, 60000, 11).map((r) => [r.s0, r.s1]),
    ...bridgeLayout(0, 60000, 11).map((r) => [r.s0, r.s1]),
    ...villageLayout(0, 60000, 11).map((r) => [r.s0, r.s1]),
    ...crossingLayout(0, 60000, 11).map((r) => [r.s - 20, r.s + 20]),
  ];
  assert.ok(kept.length > 0, 'the seed has kept ground to clash with');
  for (const d of devils) {
    for (const [s0, s1] of kept) {
      assert.ok(!(s0 < d.sCross + 25 && s1 > d.sCross - 25),
        `devil ${d.id} keeps clear of kept ground`);
    }
  }
});

test('dust devils: invalid windows and inputs yield quiet, never throw', () => {
  assert.deepEqual(dustDevilLayout(10, 10, 7), []);
  assert.deepEqual(dustDevilLayout(NaN, 100, 7), []);
  assert.deepEqual(dustDevilLayout(0, -50, 7), []);
  const tracker = createDustDevilTracker();
  assert.equal(tracker.update(null).devil, null);
  assert.equal(tracker.update({ s: NaN, seed: 7, ...HOT }).devil, null);
  assert.equal(tracker.update({ s: -5, seed: 7, ...HOT }).devil, null);
  assert.equal(tracker.update(nearDevil({ timeOfDay: undefined })).devils.length, 0,
    'no scene, no spin');
});

test('dust devils: a funnel waits spinning on its verge, then crosses when the car draws up', () => {
  const d = firstDevil();
  const tracker = createDustDevilTracker();
  // Far out: waiting on its home verge, slowly turning.
  const far = tracker.update(nearDevil({ s: d.sCross - 400, dt: 0.1 }));
  assert.ok(far.devil && far.mode === 'waiting', 'far out the funnel waits');
  const homeLat = far.devils.find((v) => v.id === d.id).lat;
  assert.equal(Math.sign(homeLat), d.fromSide, 'on its seeded verge');
  assert.ok(Math.abs(homeLat) > 8, 'clear of the tarmac while waiting');

  // Draw up in steps (no teleport jump), then inside the trigger band
  // it steps out and crosses to the far verge.
  tracker.update(nearDevil({ s: d.sCross - 260, dt: 0.016 }));
  let snap = tracker.update(nearDevil({ s: d.sCross - 120, dt: 0.016 }));
  assert.equal(snap.event?.kind, 'started', 'the funnel steps out as the car draws up');
  assert.equal(snap.mode, 'crossing');
  let lastLat = snap.devils.find((v) => v.id === d.id).lat;
  const startLat = lastLat;
  for (let i = 0; i < 900 && snap.mode === 'crossing'; i++) {
    snap = tracker.update(nearDevil({ s: d.sCross - 120, dt: 0.05 }));
    lastLat = snap.devils.find((v) => v.id === d.id)?.lat ?? lastLat;
  }
  assert.equal(snap.mode, 'done', 'the funnel completes its crossing');
  assert.equal(snap.event?.kind, 'crossed');
  assert.equal(tracker.devilsCrossed, 1, 'the completed crossing is tallied');
  assert.ok(Math.abs(lastLat - startLat) > 15, 'it truly crossed the road');
  assert.equal(Math.sign(lastLat), -d.fromSide, 'and gathered on the far verge');
});

// Drive a tracker with the car held abeam the funnel (its snapshot s),
// so the meeting happens at the skirt's heart whenever its lat crosses 0.
function heartMeeting(d, overrides = {}) {
  const tracker = createDustDevilTracker();
  let snap = tracker.update(nearDevil({ s: d.sCross - 120, dt: 0.016, ...overrides }));
  for (let i = 0; i < 900; i++) {
    const v = snap.devils.find((q) => q.id === d.id);
    if (!v || snap.mode === 'done') break;
    snap = tracker.update(nearDevil({ s: v.s, dt: 0.05, ...overrides }));
    const now = snap.devils.find((q) => q.id === d.id);
    if (now && Math.abs(now.lat) < 0.6) return snap;
  }
  return null;
}

test('dust devils: the skirt shoves sideways — strongest at the heart, sign follows the crossing, falls off with distance', () => {
  const d = firstDevil();
  const heart = heartMeeting(d);
  assert.ok(heart, 'the funnel crossed the car’s lane');
  assert.ok(heart.pushStrength > 0.3,
    `inside the skirt the shove is real (${heart.pushStrength.toFixed(2)})`);
  assert.ok(Math.abs(heart.pushAccelMps2) <= DUST_DEVIL_MAX_PUSH_MPS2 + 1e-9,
    'the shove stays in its band');
  assert.equal(Math.sign(heart.pushAccelMps2), -d.fromSide,
    'the push blows the way the funnel is crossing');

  // Same geometry, car well off to the side: no shove at all — the
  // falloff is what makes the skirt a place, not a blanket.
  const farSide = heartMeeting(d, { lat: 30 });
  assert.ok(farSide, 'second funnel crossed too');
  assert.equal(farSide.pushAccelMps2, 0, 'thirty metres off the lane, the air is still');

  // A bike is shoved harder than a coupe through the same skirt.
  const bikeHeart = heartMeeting(d, { vehicle: 'bike' });
  assert.ok(bikeHeart && Math.abs(bikeHeart.pushAccelMps2) > Math.abs(heart.pushAccelMps2),
    'the same skirt shoves a bike harder than a coupe');
});

test('dust devils: the HUD picture names the funnel ahead and while crossing, and assists ease off only near', () => {
  const d = firstDevil();
  const tracker = createDustDevilTracker();
  const ahead = tracker.update(nearDevil({ s: d.sCross - 300 }));
  assert.ok(ahead.devil && ahead.phase === 'approach', '300m out is an approach');
  assert.ok(ahead.distanceM > 280 && ahead.distanceM <= 310, 'distance to the funnel is named');
  assert.ok(!ahead.assistActive, '300m out is still the driver’s own pace');

  const near = tracker.update(nearDevil({ s: d.sCross - 150 }));
  assert.ok(near.assistActive, 'inside the assist band the pace is the funnel’s');
  assert.ok(near.recommendedMps != null && near.recommendedMps < 13.5,
    'and it is a real easing-off, not a token');
  assert.equal(near.phase, 'crossing', 'the funnel is stepping out by then');

  const wet = createDustDevilTracker().update(nearDevil({ ...WET }));
  assert.equal(wet.devil, null, 'a wet grey scene spins nothing');
  assert.equal(wet.devils.length, 0);
});

test('dust devils: a teleport never strands a funnel mid-crossing, and backing away re-gathers it', () => {
  const d = firstDevil();
  const tracker = createDustDevilTracker();
  tracker.update(nearDevil({ s: d.sCross - 120, dt: 0.016 }));
  // Jump far down the road: stale funnels must not follow.
  const jumped = tracker.update(nearDevil({ s: d.sCross + 3000, dt: 0.016 }));
  assert.ok(!jumped.devils.some((v) => v.id === d.id), 'the old funnel is left behind');
  // Landing beside a funnel must not send it stepping out at us at once.
  const tracker2 = createDustDevilTracker();
  tracker2.update(nearDevil({ s: Math.max(0, d.sCross - 400), dt: 0.016 }));
  const landed = tracker2.update(nearDevil({ s: d.sCross - 40, dt: 0.016 }));
  assert.notEqual(landed.mode, 'crossing', 'a teleport landing never triggers a crossing');

  const tracker3 = createDustDevilTracker();
  tracker3.update(nearDevil({ s: d.sCross - 120, dt: 0.05 }));
  tracker3.update(nearDevil({ s: d.sCross - 290, dt: 0.05 }));
  const backed = tracker3.update(nearDevil({ s: d.sCross - 450, dt: 0.05 }));
  const v = backed.devils.find((q) => q.id === d.id);
  assert.ok(v && v.state === 'waiting', 'backing away re-gathers the funnel on its verge');
});

test('dust devils: recommended pace is monotonic in strength and sane at the extremes', () => {
  assert.ok(devilRecommendedMps(0) > devilRecommendedMps(0.5), 'stronger funnel, slower pace');
  assert.ok(devilRecommendedMps(0.5) > devilRecommendedMps(1), 'monotonic across the band');
  assert.equal(devilRecommendedMps(NaN), devilRecommendedMps(0), 'garbage reads as calm');
  assert.ok(devilRecommendedMps(1) >= 8 && devilRecommendedMps(1) <= 13.5,
    'the slowest pace asked for stays drivable');
  assert.equal(dustDevilLabel('hills'), 'DUST DEVIL');
  assert.equal(dustDevilLabel('offworld'), 'DUST SPIRAL');
  assert.ok(DUST_DEVIL_TRIGGER_M > 150 && DUST_DEVIL_BUCKET_M > 1500,
    'trigger and bucket constants sane');
});
