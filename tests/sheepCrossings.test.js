// tests/sheepCrossings.test.js — sheep crossings
// (src/world/sheepCrossings.js): seeded flocks kept clear of
// bores/decks/villages/rails, the verge-wait then file-crossing
// choreography, the must-wait/stop pace for the assists, the startup
// scatter for a car that closes fast, honk hurry, re-arming and reset.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sheepCrossingLayout, createSheepTracker, sheepLabel,
  SHEEP_BUCKET_M, SHEEP_TRIGGER_M, SHEEP_RECOMMENDED_MPS, SHEEP_HONK_TRIGGER_M,
} from '../src/world/sheepCrossings.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';
import { villageLayout } from '../src/world/villages.js';
import { crossingLayout } from '../src/world/railCrossings.js';

function allCrossings(seed = 7, s1 = 120000) {
  const list = sheepCrossingLayout(0, s1, seed);
  assert.ok(list.length > 0, 'seeded drive must grow some crossings');
  return list;
}
const HW = 3.6;
function stepTo(tracker, s, opts = {}) {
  return tracker.update({
    s, seed: 7, dt: 0.1, speedMps: 8, halfWidthM: HW, ...opts,
  });
}

test('sheep crossings: layout is seeded, bucket-stable, spaced, and never in the opening stretch', () => {
  const a = allCrossings();
  assert.deepEqual(a, allCrossings(), 'same seed, same crossings, every window');
  assert.ok(a.length >= 20, `a 120 km seeded drive grows a proper set of flocks (got ${a.length})`);
  for (let i = 0; i < a.length; i++) {
    const c = a[i];
    assert.ok(c.bucket >= 1, 'the opening bucket is always clear');
    assert.ok(c.sCross > i * SHEEP_BUCKET_M, 'crossing sits in its bucket');
    assert.ok(c.fromSide === -1 || c.fromSide === 1, 'flock starts on a verge');
    assert.equal(c.sheep.length, c.count, 'count matches the file');
    assert.ok(c.count >= 6 && c.count <= 11, 'file size sane');
    for (const sh of c.sheep) {
      assert.ok(Math.abs(sh.dsM) <= 5.5 + 1e-9, 'file strung along the road');
      assert.ok(sh.speedMps >= 0.85 && sh.speedMps <= 1.15 + 1e-9, 'amble sane');
      assert.ok(sh.delayS >= 0 && sh.scale > 0.5 && sh.scale < 1.2, 'sheep sane');
    }
    if (i > 0) assert.ok(c.sCross - a[i - 1].sCross >= 300, 'crossings never crowd each other');
  }
  const shifted = sheepCrossingLayout(137, 120137, 7);
  assert.equal(shifted[0].id, a[0].id, 'window shifts never move a crossing');
  const other = sheepCrossingLayout(0, 120000, 99);
  assert.notDeepEqual(
    other.map((p) => p.id + Math.round(p.sCross)), a.map((p) => p.id + Math.round(p.sCross)),
    'a different seed lays different crossings',
  );
});

test('sheep crossings: no crossing ever lands in a bore, on a deck, in a village or on the rails', () => {
  for (const seed of [7, 42, 1234]) {
    const list = sheepCrossingLayout(0, 120000, seed);
    assert.ok(list.length > 0);
    for (const c of list) {
      const kept = [
        ...tunnelLayout(c.sCross - 25, c.sCross + 25, seed),
        ...bridgeLayout(c.sCross - 25, c.sCross + 25, seed),
        ...villageLayout(c.sCross - 25, c.sCross + 25, seed),
      ];
      assert.ok(!kept.some((r) => r.s0 < c.sCross + 25 && r.s1 > c.sCross - 25),
        `${c.id} must keep clear of kept ground`);
      assert.ok(!crossingLayout(c.sCross - 25, c.sCross + 25, seed)
        .some((r) => r.s >= c.sCross - 45 && r.s <= c.sCross + 45),
        `${c.id} must keep clear of the rails`);
    }
  }
});

test('sheep crossings: invalid inputs yield empty pictures, never throw', () => {
  assert.deepEqual(sheepCrossingLayout(10, 10, 7), []);
  assert.deepEqual(sheepCrossingLayout(NaN, 100, 7), []);
  assert.deepEqual(sheepCrossingLayout(0, -5, 7), []);
  const tracker = createSheepTracker();
  assert.equal(tracker.update(null).crossing, null);
  assert.equal(tracker.update({ s: NaN }).crossing, null);
  assert.equal(tracker.update({ s: -3 }).crossing, null);
  assert.equal(sheepLabel('hills'), 'SHEEP');
  assert.equal(sheepLabel('offworld'), 'FLOCKBEASTS');
  assert.equal(sheepLabel(undefined), 'SHEEP');
});

test('sheep crossings: the flock waits on its verge, then ambles across in a file', () => {
  const c = allCrossings().find((x) => x.sCross > 1000);
  assert.ok(c);
  const tracker = createSheepTracker();
  // Far out: flock gathered on the start verge, nobody on the tarmac.
  const far = stepTo(tracker, c.sCross - SHEEP_TRIGGER_M - 120);
  assert.ok(far.sheep.length >= c.count, 'the waiting file is posed');
  assert.equal(far.onRoad, 0, '…all off the tarmac');
  assert.ok(far.sheep.every((sh) => Math.sign(sh.lat) === c.fromSide), '…on the start verge');
  assert.ok(far.sheep.every((sh) => sh.state === 'waiting'), '…nibbling');
  assert.equal(far.mustWait, false, '…and nobody to wait for yet');

  // Draw inside the trigger: the crossing starts and the file moves.
  const started = stepTo(tracker, c.sCross - SHEEP_TRIGGER_M + 5);
  assert.ok(started.crossing && started.crossing.id === c.id, 'this crossing owns the picture');
  assert.equal(started.event?.kind, 'started', 'stepping out fires once');
  let last = started;
  for (let i = 0; i < 400 && last.mode !== 'done'; i++) {
    last = stepTo(tracker, c.sCross - SHEEP_TRIGGER_M + 5);
  }
  assert.equal(last.mode, 'done', 'the whole file gets across eventually');
  assert.ok(last.sheep.every((sh) => sh.state === 'done'), '…every sheep across');
  assert.ok(last.sheep.every((sh) => Math.sign(sh.lat) === -c.fromSide), '…on the far verge');
  assert.ok(tracker.crossingsCompleted >= 1, 'the crossing is tallied');
});

test('sheep crossings: while the file is on the road the assists settle at the line', () => {
  const c = allCrossings().find((x) => x.sCross > 1000);
  const tracker = createSheepTracker();
  const s = c.sCross - 60;
  let r = stepTo(tracker, s);
  for (let i = 0; i < 60 && !r.mustWait; i++) r = stepTo(tracker, s);
  assert.ok(r.mustWait, 'sheep on the tarmac ahead means wait');
  assert.ok(r.onRoad > 0, '…the file really is on the road');
  assert.ok(r.stopSpeedMps !== null && r.stopSpeedMps >= 0 && r.stopSpeedMps <= SHEEP_RECOMMENDED_MPS,
    '…an honest stop-line pace');
  assert.ok(r.stopSpeedMps <= (60 - 9) * 0.12 + 1e-9, '…easing in toward the line');
  assert.equal(r.recommendedMps, SHEEP_RECOMMENDED_MPS, '…within the assist band');
  assert.equal(r.assistActive, true, '…so the assists hold the crossing pace');

  // Once past the crossing the wait is over whatever is still behind.
  const past = stepTo(tracker, c.sCross + 30);
  assert.equal(past.mustWait, false, 'behind us is behind us');
});

test('sheep crossings: a car barrelling in close startles sheep clear ahead of it', () => {
  const c = allCrossings().find((x) => x.sCross > 1000);
  const tracker = createSheepTracker();
  const s0 = c.sCross - 40;
  let r = stepTo(tracker, s0, { speedMps: 20 });
  let sawScatter = false;
  for (let i = 0; i < 120; i++) {
    r = stepTo(tracker, s0 + i * 0.35, { speedMps: 20 });
    if (r.sheep.some((sh) => sh.state === 'scatter')) sawScatter = true;
  }
  assert.ok(sawScatter, 'sheep on the tarmac hurry clear as the car closes');
  const onLineAhead = r.sheep.filter((sh) => Math.abs(sh.lat) <= HW + 0.4
    && sh.s > s0 + 120 * 0.35 - 1 && sh.s < s0 + 120 * 0.35 + 30);
  assert.equal(onLineAhead.length, 0,
    'no sheep is left standing in the car\u2019s path — still a zen drive');
});

test('sheep crossings: a held horn starts the file earlier and hurries it across', () => {
  const c = allCrossings().find((x) => x.sCross > 1000);
  const calm = createSheepTracker();
  const honked = createSheepTracker();
  const s = c.sCross - (SHEEP_TRIGGER_M + 60);
  const calmFirst = stepTo(calm, s);
  const honkFirst = stepTo(honked, s, { honking: true });
  assert.equal(calmFirst.mode, 'waiting', 'beyond the trigger the flock waits');
  assert.equal(honkFirst.mode, 'crossing', '…but inside the honk band it steps out');

  let fast = stepTo(honked, s, { honking: false });
  const stepsFast = 1;
  let slow = stepTo(calm, c.sCross - SHEEP_TRIGGER_M + 5);
  let guard = 0;
  while (slow.mode !== 'done' && guard++ < 600) slow = stepTo(calm, c.sCross - SHEEP_TRIGGER_M + 5);
  const slowSteps = guard;
  guard = 0;
  while (fast.mode !== 'done' && guard++ < 600) fast = stepTo(honked, s, { honking: true });
  assert.ok(guard < slowSteps * 0.9 + stepsFast, `honked file clears faster (${guard} vs ${slowSteps} steps)`);
});

test('sheep crossings: backing away re-arms the flock, and reset makes it wait politely', () => {
  const c = allCrossings().find((x) => x.sCross > 1000);
  const tracker = createSheepTracker();
  const s = c.sCross - 80;
  let r = stepTo(tracker, s);
  for (let i = 0; i < 40 && r.mode !== 'crossing'; i++) r = stepTo(tracker, s);
  assert.equal(r.mode, 'crossing', 'the file steps out as we draw up');
  assert.ok(r.sheep.some((sh) => Math.abs(sh.lat) > HW), '…some sheep still near a verge');

  // Back away far down the road (gradually, as a driver would):
  // the flock re-gathers on its verge.
  for (let d = 88; d <= SHEEP_HONK_TRIGGER_M + 220; d += 8) {
    stepTo(tracker, c.sCross - d);
  }
  const back = stepTo(tracker, c.sCross - SHEEP_TRIGGER_M - 140);
  assert.equal(back.mode, 'waiting', 'a retreat re-arms the crossing');
  assert.ok(back.sheep.every((sh) => Math.sign(sh.lat) === c.fromSide || sh.state === 'done'),
    '…gathered home');

  // Reset beside the crossing: the flock must not step out at the car.
  tracker.reset();
  const landed = stepTo(tracker, s);
  assert.notEqual(landed.mode, 'crossing', 'a teleport landing starts nothing');
  assert.equal(landed.onRoad, 0, '…and the road is clear');
  // …until the car gives it room and draws up again.
  stepTo(tracker, c.sCross - (SHEEP_TRIGGER_M + 160));
  let again = stepTo(tracker, s);
  for (let i = 0; i < 40 && again.mode !== 'crossing'; i++) again = stepTo(tracker, s);
  assert.equal(again.mode, 'crossing', '…then a fresh approach sends it across again');
});

test('sheep crossings: fast road past a waiting flock marks it done without freezing sheep mid-road', () => {
  const c = allCrossings().find((x) => x.sCross > 5000);
  const tracker = createSheepTracker();
  // Blast past the line before the flock ever steps out.
  let r = stepTo(tracker, c.sCross + 10, { speedMps: 25 });
  assert.equal(r.mustWait, false, 'nothing stepped out in front of us');
  r = stepTo(tracker, c.sCross + 60, { speedMps: 25 });
  assert.ok(r.sheep.every((sh) => Math.abs(sh.lat) > HW + 0.4),
    'the flock we blew past is still on its verge, off the tarmac');
});
