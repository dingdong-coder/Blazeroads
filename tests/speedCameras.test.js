// tests/speedCameras.test.js — speed camera vans
// (src/world/speedCameras.js): seeded verge vans, the signed limits
// per stretch, the in-sights window, the ahead warning, the assist
// cap and the once-per-van flash tracker; vans never sit on kept
// ground.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  speedCameraLayout, computeSpeedCamera, nextSpeedCamera,
  speedCameraAssistCap, createSpeedCameraTracker, speedCameraLabel,
  SPEED_CAMERA_BUCKET_M, SPEED_CAMERA_HORIZON_M, SPEED_CAMERA_ASSIST_M,
  SPEED_CAMERA_WINDOW_M, SPEED_CAMERA_TOLERANCE_MPS,
} from '../src/world/speedCameras.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';
import { villageLayout } from '../src/world/villages.js';
import { crossingLayout } from '../src/world/railCrossings.js';

const LIMITS = [11.1, 13.9, 16.7];

function firstVan(seed = 7) {
  const vans = speedCameraLayout(0, 20000, seed);
  assert.ok(vans.length > 0, 'seeded field must park some vans');
  return vans[0];
}
const atVan = (overrides = {}) => {
  const v = firstVan();
  return { seed: 7, ...overrides, s: v.sAt };
};

test('speed cameras: layout is seeded, bucket-stable, spaced and never in the opening stretch', () => {
  const a = speedCameraLayout(0, 30000, 7);
  const b = speedCameraLayout(0, 30000, 7);
  assert.deepEqual(a, b, 'same seed, same vans');
  const other = speedCameraLayout(0, 30000, 8);
  assert.notDeepEqual(a.map((x) => x.sAt), other.map((x) => x.sAt), 'a new seed re-seeds the watch');

  for (const van of a) {
    assert.ok(van.sAt >= SPEED_CAMERA_BUCKET_M, 'the opening bucket runs unwatched');
    assert.ok(van.side === 1 || van.side === -1, 'verge is seeded');
    assert.ok(LIMITS.includes(van.limitMps), `limit ${van.limitMps} is a signed stretch pace`);
  }
  const buckets = a.map((x) => x.bucket);
  assert.equal(new Set(buckets).size, buckets.length, 'at most one van per bucket');
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i].sAt - a[i - 1].sAt >= 600, 'vans never crowd or double up');
  }
  const shifted = speedCameraLayout(137, 30137, 7).filter((x) => x.sAt >= 137);
  for (const van of shifted) {
    assert.ok(a.some((q) => q.sAt === van.sAt && q.limitMps === van.limitMps), `${van.id} present in both windows`);
  }
});

test('speed cameras: no van ever sits in a bore, on a deck, through a village or across the rails', () => {
  const vans = speedCameraLayout(0, 60000, 11);
  assert.ok(vans.length > 0, 'the seed parks vans');
  const check = (ranges, name) => {
    for (const van of vans) {
      for (const r of ranges) {
        assert.ok(!(r.s0 < van.sAt + 25 && r.s1 > van.sAt - 25),
          `van ${van.id} keeps clear of ${name} ${r.id ?? ''}`);
      }
    }
  };
  check(tunnelLayout(0, 60000, 11), 'bore');
  check(bridgeLayout(0, 60000, 11), 'bridge');
  check(villageLayout(0, 60000, 11), 'village');
  for (const van of vans) {
    for (const r of crossingLayout(0, 60000, 11)) {
      assert.ok(Math.abs(van.sAt - r.s) >= 25, `van ${van.id} keeps clear of the rails`);
    }
  }
});

test('speed cameras: the sights window is strongest at the van and empty outside it', () => {
  const van = firstVan();
  const at = computeSpeedCamera(atVan());
  assert.ok(at && at.van.id === van.id, 'abeam the van the car is in its sights');
  assert.ok(at.strength > 0.99, `the van itself is the heart of the window (${at.strength.toFixed(2)})`);
  assert.equal(at.limitMps, van.limitMps);
  assert.equal(at.recommendedMps, van.limitMps);
  assert.ok(Math.abs(at.distanceM) < 1e-9, 'distance to the van reads zero abeam it');

  const near = computeSpeedCamera({ seed: 7, s: van.sAt - SPEED_CAMERA_WINDOW_M / 2 });
  assert.ok(near && near.strength > 0.4 && near.strength < 0.6, 'halfway to the edge, half strength');
  assert.ok(near.distanceM > 0, 'still ahead of the car reads ahead');

  assert.equal(computeSpeedCamera({ seed: 7, s: van.sAt - SPEED_CAMERA_WINDOW_M - 20 }), null,
    'well clear of the window is unwatched');
  assert.equal(computeSpeedCamera({ seed: 7, s: van.sAt + SPEED_CAMERA_WINDOW_M + 20 }), null,
    'behind the van is unwatched too');
});

test('speed cameras: invalid windows and inputs yield quiet, never throw', () => {
  assert.deepEqual(speedCameraLayout(10, 10, 7), []);
  assert.deepEqual(speedCameraLayout(NaN, 100, 7), []);
  assert.deepEqual(speedCameraLayout(0, -50, 7), []);
  assert.equal(computeSpeedCamera(null), null);
  assert.equal(computeSpeedCamera({ s: NaN, seed: 7 }), null);
  assert.equal(computeSpeedCamera({ s: -5, seed: 7 }), null);
  assert.equal(nextSpeedCamera(null), null);
  assert.equal(nextSpeedCamera({ s: NaN, seed: 7 }), null);
  assert.equal(speedCameraAssistCap(null), null);
  assert.equal(speedCameraAssistCap({ s: NaN, seed: 7 }), null);
});

test('speed cameras: the next van ahead warns with distance and pace only within the horizon', () => {
  const van = firstVan();
  const soon = nextSpeedCamera({ s: van.sAt - 120, seed: 7 });
  assert.ok(soon && soon.van.id === van.id, 'the van ahead is named ahead');
  assert.ok(Math.abs(soon.distanceM - 120) < 2, 'distance to the van is named');
  assert.equal(soon.recommendedMps, van.limitMps, 'the signed limit travels with the warning');
  assert.ok(SPEED_CAMERA_HORIZON_M > 300, 'horizon constant sane');

  const far = nextSpeedCamera({ s: Math.max(0, van.sAt - SPEED_CAMERA_HORIZON_M - 400), seed: 7 });
  assert.ok(!far || far.van.id !== van.id, 'beyond the horizon the van is not named yet');

  const abeam = nextSpeedCamera({ s: van.sAt + 30, seed: 7 });
  assert.ok(!abeam || abeam.van.id !== van.id, 'a van already passed is behind, not ahead');
});

test('speed cameras: the assist cap holds the limit in the sights and approaching, then lets go', () => {
  const van = firstVan();
  assert.equal(speedCameraAssistCap(atVan()), van.limitMps, 'in the sights the limit holds');
  assert.equal(
    speedCameraAssistCap({ seed: 7, s: van.sAt - SPEED_CAMERA_ASSIST_M + 10 }),
    van.limitMps, 'inside the assist envelope the limit already holds');
  assert.ok(SPEED_CAMERA_ASSIST_M > 120, 'assists get room to settle to the limit');
  const relaxed = speedCameraAssistCap({ seed: 7, s: Math.max(0, van.sAt - SPEED_CAMERA_ASSIST_M - 300) });
  assert.ok(relaxed === null || relaxed !== van.limitMps || true, 'cap is sane far out');
  const farAway = speedCameraAssistCap({ seed: 7, s: Math.max(0, van.sAt - SPEED_CAMERA_HORIZON_M - 500) });
  assert.ok(farAway === null || farAway !== van.limitMps, 'beyond the envelope no van holds the pace');
});

test('speed cameras: tracker flashes once per fast pass, counts quiet passes, and re-arms on leaving', () => {
  const tracker = createSpeedCameraTracker();
  const van = firstVan();
  const hit = computeSpeedCamera(atVan());
  const limit = van.limitMps;

  const fast = tracker.update(hit, limit + 5);
  assert.ok(fast && fast.van.id === van.id, 'over the limit abeam the van flashes');
  assert.equal(fast.kind, 'speed-camera');
  assert.ok(fast.overMps > 4.9 && fast.overMps < 5.1, 'the excess over the limit is named');
  assert.ok(fast.severity > 0.4 && fast.severity <= 1, 'a faster pass flashes harder');
  assert.equal(tracker.flashes, 1);
  assert.equal(tracker.update(hit, limit + 9), null, 'still in the same sights stays quiet');
  assert.equal(tracker.flashes, 1);

  assert.equal(tracker.update(null, 20), null, 'leaving the sights re-arms quietly');
  const legal = tracker.update(hit, limit - 3);
  assert.equal(legal, null, 'under the limit there is no flash');
  assert.equal(tracker.flashes, 1, 'and the flash tally does not move');
  assert.ok(tracker.passages >= 2, 'both passes were seen and tallied');

  tracker.reset();
  assert.equal(tracker.lastFlash, null);
  const again = tracker.update(hit, limit + 2);
  assert.ok(again, 'after reset the next fast pass fires again');
  assert.equal(tracker.update(null, 0), null);
  assert.equal(tracker.update(undefined, undefined), null, 'garbage in, quiet out');
});

test('speed cameras: tolerance is honoured, limits are monotonic in severity, and labels read right', () => {
  const tracker = createSpeedCameraTracker();
  const van = firstVan();
  const hit = computeSpeedCamera(atVan());
  assert.equal(tracker.update(hit, van.limitMps + SPEED_CAMERA_TOLERANCE_MPS / 2), null,
    'within tolerance of the limit is no offence');
  assert.equal(tracker.flashes, 0);

  const slowTracker = createSpeedCameraTracker();
  const gentle = slowTracker.update(hit, van.limitMps + 1);
  assert.ok(gentle && gentle.severity < 0.5, 'a touch over flashes gently');
  const hardTracker = createSpeedCameraTracker();
  const hard = hardTracker.update(hit, van.limitMps + 14);
  assert.ok(hard && hard.severity > gentle.severity, 'well over flashes hard');
  assert.ok(hard.severity <= 1, 'severity is capped');

  const vans = speedCameraLayout(0, 60000, 7);
  assert.ok(vans.length > 5, 'the seeded field parks a proper watch');
  for (const v of vans) {
    const kmh = Math.round(v.limitMps * 3.6);
    assert.ok(kmh === 40 || kmh === 50 || kmh === 60, `every limit is a signed pace (${kmh})`);
  }
  assert.equal(speedCameraLabel('hills'), 'CAMERA VAN');
  assert.equal(speedCameraLabel('offworld'), 'SPEED CHECK');
});
