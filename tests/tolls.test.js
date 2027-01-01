// tests/tolls.test.js — toll plazas & offworld transit gates
// (src/world/tolls.js): seeded plaza layout, the stop-and-pay
// choreography, the assist stop pace, the solid-arm resolution,
// and kept-ground clearance.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  tollLayout, createTollTracker, resolveTollBarrier, tollLabel,
  TOLL_BUCKET_M, TOLL_HORIZON_M, TOLL_STOP_BEFORE_M, TOLL_OPEN_S,
} from '../src/world/tolls.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';
import { villageLayout } from '../src/world/villages.js';
import { crossingLayout } from '../src/world/railCrossings.js';

function firstPlaza(seed = 7) {
  const plazas = tollLayout(0, 40000, seed);
  assert.ok(plazas.length > 0, 'seeded field must raise some plazas');
  return plazas[0];
}

// Feed the tracker enough stopped steps at the window to pay.
function payAt(tracker, plaza, seed = 7) {
  let pic = null;
  for (let t = 0; t < plaza.payTimeS + 1; t += 0.1) {
    pic = tracker.update({ s: plaza.stopS, seed, dt: 0.1, speedMps: 0 });
  }
  return pic;
}

test('tolls: layout is seeded, bucket-stable, spaced and never in the opening stretch', () => {
  const a = tollLayout(0, 80000, 7);
  const b = tollLayout(0, 80000, 7);
  assert.deepEqual(a, b, 'same seed, same plaza');
  const other = tollLayout(0, 80000, 8);
  assert.notDeepEqual(a.map((x) => x.s), other.map((x) => x.s), 'a new seed re-seeds the booths');

  for (const t of a) {
    assert.ok(t.s >= TOLL_BUCKET_M, 'the opening bucket runs toll-free');
    assert.ok(Math.abs((t.s - t.stopS) - TOLL_STOP_BEFORE_M) < 1e-9,
      'the stop line sits the seeded distance before the arm');
    assert.ok(t.payTimeS >= 1.2 && t.payTimeS <= 2.8, `pay time ${t.payTimeS.toFixed(2)}s is a moment, not a queue`);
    assert.ok(t.s0 < t.s && t.s1 > t.s, 'the plaza owns ground either side of the arm');
  }
  const buckets = a.map((x) => x.bucket);
  assert.equal(new Set(buckets).size, buckets.length, 'at most one plaza per bucket');
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i].s - a[i - 1].s >= 1200, 'plazas never crowd or double up');
  }
  const shifted = tollLayout(137, 80137, 7).filter((x) => x.s >= 137);
  for (const t of shifted) {
    assert.ok(a.some((q) => q.s === t.s && q.payTimeS === t.payTimeS),
      `${t.id} present in both windows`);
  }
  assert.ok(a.length > 5, 'a long drive meets a proper toll or two');
});

test('tolls: no plaza ever stands in a bore, on a deck, through a village or across the rails', () => {
  const plazas = tollLayout(0, 80000, 11);
  assert.ok(plazas.length > 0, 'the seed raises plazas');
  const ranges = [
    ...tunnelLayout(0, 80000, 11).map((r) => [r.s0, r.s1, 'bore']),
    ...bridgeLayout(0, 80000, 11).map((r) => [r.s0, r.s1, 'deck']),
    ...villageLayout(0, 80000, 11).map((r) => [r.s0, r.s1, 'village']),
  ];
  for (const t of plazas) {
    for (const [s0, s1, name] of ranges) {
      assert.ok(!(s0 < t.s + 40 && s1 > t.s - 60), `plaza ${t.id} keeps clear of ${name}`);
    }
    for (const r of crossingLayout(0, 80000, 11)) {
      assert.ok(Math.abs(t.s - r.s) >= 40, `plaza ${t.id} keeps clear of the rails`);
    }
  }
});

test('tolls: approaching names the plaza, demands a stop, and eases the pace to the line', () => {
  const plaza = firstPlaza();
  const tracker = createTollTracker();

  const far = tracker.update({ s: plaza.s - 200, seed: 7, dt: 0.016, speedMps: 20 });
  assert.ok(far.plaza && far.plaza.id === plaza.id, 'the plaza ahead is named within the horizon');
  assert.ok(Math.abs(far.distanceM - 200) < 1e-9, 'distance reads to the barrier line');
  assert.equal(far.phase, 'idle', 'barrier down, nothing paid yet');
  assert.equal(far.barrier, 1, 'the arm is down');
  assert.equal(far.mustWait, true, 'an unpaid arm ahead must be waited for');
  assert.ok(far.stopSpeedMps > 10, 'far out the assist may still roll at pace');
  assert.ok(far.distToStopM > 190, 'the stop line is measured separately from the arm');

  const near = tracker.update({ s: plaza.stopS - 20, seed: 7, dt: 0.016, speedMps: 3 });
  assert.ok(near.stopSpeedMps < far.stopSpeedMps, 'closing in, the settle pace eases down');
  assert.ok(near.stopSpeedMps >= 0 && near.stopSpeedMps < 4, '20 m out the assist is nearly stopped');

  const atLine = tracker.update({ s: plaza.stopS, seed: 7, dt: 0, speedMps: 0 });
  assert.equal(atLine.stopSpeedMps, 0, 'at the line the assist holds still');
  assert.equal(atLine.atWindow, true, 'stopped at the centre position is at the window');

  const gone = tracker.update({ s: Math.max(0, plaza.s - TOLL_HORIZON_M - 400), seed: 7, dt: 0.016, speedMps: 20 });
  assert.equal(gone.plaza, null, 'beyond the horizon no plaza is named');
  assert.equal(gone.mustWait, false, 'and nothing is waited for');
});

test('tolls: payment accrues only while stopped at the window, then the arm rises once', () => {
  const plaza = firstPlaza();
  const tracker = createTollTracker();

  // Rolling through the zone pays nothing.
  let pic = tracker.update({ s: plaza.stopS, seed: 7, dt: 0.5, speedMps: 8 });
  assert.equal(pic.phase, 'idle', 'rolling past the window pays nothing');
  assert.equal(pic.progress, 0);

  // Stopped at the window, the toll is taken over payTimeS.
  pic = tracker.update({ s: plaza.stopS, seed: 7, dt: 0.1, speedMps: 0 });
  assert.equal(pic.phase, 'paying', 'stopped at the window begins payment');
  assert.ok(pic.progress > 0 && pic.progress < 1, 'payment is part-way');
  assert.equal(pic.mustWait, true, 'still waiting while paying');
  assert.equal(tracker.barrierFor(plaza.id), 1, 'arm stays down until paid');

  // Driving away abandons a half-paid toll.
  pic = tracker.update({ s: plaza.stopS - 40, seed: 7, dt: 0.1, speedMps: 6 });
  assert.equal(pic.phase, 'idle', 'driving away abandons the half-paid toll');
  assert.equal(pic.progress, 0);

  // Pay in full: the paid event fires exactly once and the arm rises.
  let paidEvents = 0;
  for (let t = 0; t < plaza.payTimeS + 0.5; t += 0.1) {
    pic = tracker.update({ s: plaza.stopS, seed: 7, dt: 0.1, speedMps: 0 });
    if (pic.event?.kind === 'paid') paidEvents += 1;
  }
  assert.equal(paidEvents, 1, 'the paid event fires once per toll');
  assert.equal(tracker.paidCount, 1);
  assert.ok(pic.phase === 'opening' || pic.phase === 'open', 'the arm rises once paid');

  // Roll the full open duration out and the arm is fully up, assist released.
  for (let t = 0; t < TOLL_OPEN_S + 0.5; t += 0.1) {
    pic = tracker.update({ s: plaza.stopS + 2, seed: 7, dt: 0.1, speedMps: 1 });
  }
  assert.equal(pic.phase, 'open', 'the arm finishes rising');
  assert.equal(pic.barrier, 0, 'fully raised');
  assert.equal(pic.mustWait, false, 'the assist is released through');
  assert.equal(pic.stopSpeedMps, null);

  // Through and clear: passed fires once, then the arm closes behind.
  let passedEvents = 0;
  for (let t = 0; t < 3; t += 0.1) {
    pic = tracker.update({ s: plaza.s + 30, seed: 7, dt: 0.1, speedMps: 10 });
    if (pic.event?.kind === 'passed') passedEvents += 1;
  }
  assert.equal(passedEvents, 1, 'the passed event fires once per toll');
  assert.equal(tracker.passedCount, 1);
  assert.equal(tracker.barrierFor(plaza.id), 1, 'the arm settles back down behind you');
});

test('tolls: a stopped car too far back is not at the window; reset forgets the toll', () => {
  const plaza = firstPlaza();
  const tracker = createTollTracker();

  const early = tracker.update({ s: plaza.stopS - 12, seed: 7, dt: 0.5, speedMps: 0 });
  assert.equal(early.atWindow, false, '12 m back is not the window');
  assert.equal(early.progress, 0, 'and pays nothing there');
  assert.equal(early.mustWait, true, 'but the arm still waits ahead');

  payAt(tracker, plaza);
  assert.equal(tracker.paidCount, 1, 'setup: the toll was paid');
  tracker.reset();
  assert.equal(tracker.barrierFor(plaza.id), 1, 'after a reset every arm is down again');
  assert.equal(tracker.phaseFor(plaza.id), 'idle');
  const pic = tracker.update({ s: plaza.s - 100, seed: 7, dt: 0.016, speedMps: 15 });
  assert.equal(pic.phase, 'idle', 'the fresh approach starts unpaid');
});

test('tolls: the lowered arm is solid, a raised arm is not, and the already-through clear', () => {
  const plaza = firstPlaza();
  const before = plaza.stopS - 6; // clear of the arm band
  const into = plaza.s; // dead on the line

  const hit = resolveTollBarrier({
    prevS: before, s: into, plaza, barrier: 1, speedMps: 12, vehicleLengthM: 4.6,
  });
  assert.ok(hit, 'driving into a lowered arm is resolved');
  assert.ok(hit.targetS < plaza.s, 'eased back to the near side');
  assert.equal(hit.targetSpeedMps, 0, 'and stopped there');
  assert.ok(hit.strength > 0 && hit.strength <= 1, 'the thud scales with pace');

  assert.equal(resolveTollBarrier({
    prevS: before, s: into, plaza, barrier: 0.2, speedMps: 12, vehicleLengthM: 4.6,
  }), null, 'a raised arm is rolled under freely');

  assert.equal(resolveTollBarrier({
    prevS: plaza.s - 1, s: plaza.s + 1, plaza, barrier: 1, speedMps: 3, vehicleLengthM: 4.6,
  }), null, 'a car already under the arm is let through to clear');

  assert.equal(resolveTollBarrier({
    prevS: plaza.s + 10, s: plaza.s + 3, plaza, barrier: 1, speedMps: 5, vehicleLengthM: 4.6,
  }), null, 'coming back from beyond the arm is left alone');

  assert.equal(resolveTollBarrier(null), null, 'garbage in, quiet out');
  assert.equal(resolveTollBarrier({ plaza: null, s: 10 }), null);
  assert.equal(resolveTollBarrier({ plaza, s: NaN }), null);
});

test('tolls: garbage in, quiet out — and the labels read right for both biomes', () => {
  const tracker = createTollTracker();
  assert.equal(tracker.update(null).plaza, null);
  assert.equal(tracker.update({}).plaza, null);
  assert.equal(tracker.update({ s: NaN, seed: 7 }).plaza, null);
  assert.equal(tracker.update({ s: -5, seed: 7 }).plaza, null);
  assert.deepEqual(tollLayout(10, 10, 7), [], 'empty window, empty road');
  assert.deepEqual(tollLayout(NaN, 100, 7), [], 'garbage window, empty road');
  assert.ok(TOLL_HORIZON_M >= 400, 'the warning horizon gives room to settle');

  assert.equal(tollLabel('hills'), 'TOLL PLAZA');
  assert.equal(tollLabel('offworld'), 'TRANSIT GATE');
  assert.equal(tollLabel(undefined), 'TOLL PLAZA');
});
