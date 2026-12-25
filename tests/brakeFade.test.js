// Brake fade (brakeFade.js): discs that heat under braking power,
// cool in airflow, and give progressively less pedal as they cook.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BRAKE_FADE,
  brakeFadeFactor,
  brakeFadeLevel,
  brakeHeatingRate,
  brakeFadeAssistCap,
  createBrakeFadeTracker,
} from '../src/vehicle/brakeFade.js';

test('brakeFadeFactor: full bite while cold, fading to the floor when cooked', () => {
  assert.equal(brakeFadeFactor(0), 1);
  assert.equal(brakeFadeFactor(0.3), 1, 'no fade below the start heat');
  assert.equal(brakeFadeFactor(1), BRAKE_FADE.minFactor);
  const mid = brakeFadeFactor(0.7);
  assert.ok(mid < 1 && mid > BRAKE_FADE.minFactor, 'partial fade mid-range');
  assert.ok(brakeFadeFactor(0.9) < brakeFadeFactor(0.6), 'monotonically weaker');
  assert.equal(brakeFadeFactor(5), BRAKE_FADE.minFactor, 'heat clamps at 1');
  assert.equal(brakeFadeFactor(-2), 1, 'negative heat clamps at 0');
  assert.equal(brakeFadeFactor(NaN), 1, 'garbage heat reads as cold');
});

test('brakeFadeLevel: cold → warm → hot bands', () => {
  assert.equal(brakeFadeLevel(0), 'cold');
  assert.equal(brakeFadeLevel(BRAKE_FADE.warmHeat - 0.01), 'cold');
  assert.equal(brakeFadeLevel(BRAKE_FADE.warmHeat), 'warm');
  assert.equal(brakeFadeLevel(BRAKE_FADE.hotHeat - 0.01), 'warm');
  assert.equal(brakeFadeLevel(BRAKE_FADE.hotHeat), 'hot');
  assert.equal(brakeFadeLevel('warm'), 'cold', 'garbage reads cold');
});

test('brakeHeatingRate: power is pedal × speed, downhill works harder', () => {
  assert.equal(brakeHeatingRate({ brake: 0, speedMps: 30 }), 0, 'off the pedal, no heat');
  assert.equal(brakeHeatingRate({ brake: 1, speedMps: 0 }), 0, 'holding at a standstill makes none');
  const cruise = brakeHeatingRate({ brake: 0.5, speedMps: 20 });
  const flatOut = brakeHeatingRate({ brake: 1, speedMps: 20, speed: 0 });
  assert.ok(flatOut > cruise, 'full pedal heats faster than half');
  assert.ok(brakeHeatingRate({ brake: 1, speedMps: 30 })
    > brakeHeatingRate({ brake: 1, speedMps: 10 }), 'faster stops pour in more power');
  assert.ok(brakeHeatingRate({ brake: 0.5, speedMps: 20, slope: -0.12 })
    > brakeHeatingRate({ brake: 0.5, speedMps: 20, slope: 0.1 }),
  'braking downhill heats faster than uphill');
  assert.ok(brakeHeatingRate({ brake: 0.5, speedMps: 20, vehicle: 'coach' })
    > brakeHeatingRate({ brake: 0.5, speedMps: 20, vehicle: 'coupe' })
    > brakeHeatingRate({ brake: 0.5, speedMps: 20, vehicle: 'bike' }),
  'a coach pours more energy through its discs than a bike');
  assert.equal(brakeHeatingRate(null), 0, 'null input never throws');
  assert.equal(brakeHeatingRate({}), 0, 'empty input never throws');
});

test('tracker: repeated hard braking cooks the brakes and fades the pedal', () => {
  const tracker = createBrakeFadeTracker();
  let snap = tracker.state;
  assert.equal(snap.heat, 0);
  assert.equal(snap.factor, 1);
  assert.equal(snap.level, 'cold');
  // Ten seconds of full braking from 28 m/s, in frame-sized steps.
  for (let t = 0; t < 10; t += 1 / 60) {
    snap = tracker.update({ dt: 1 / 60, brake: 1, speedMps: 28, slope: -0.08 });
  }
  assert.ok(snap.heat > BRAKE_FADE.hotHeat, `heat ${snap.heat} should be hot`);
  assert.equal(snap.level, 'hot');
  assert.ok(snap.factor < 0.8, 'a cooked pedal delivers well under what is asked');
  assert.ok(snap.factor >= BRAKE_FADE.minFactor, '…but never to nothing');
});

test('tracker: a single stop barely warms the discs', () => {
  const tracker = createBrakeFadeTracker();
  let snap = tracker.update({ dt: 0.016, brake: 0, speedMps: 28 });
  assert.equal(snap.heat, 0, 'no braking yet, no heat');
  // One firm stop: ~2.5 s of full braking from 28 m/s.
  for (let t = 0; t < 2.5; t += 1 / 60) {
    snap = tracker.update({ dt: 1 / 60, brake: 1, speedMps: 28 });
  }
  assert.ok(snap.heat > 0.02, 'the stop left some heat behind');
  assert.equal(snap.factor, 1, '…but the pedal still bites in full');
  assert.equal(snap.level, 'cold');
});

test('tracker: easing off at pace cools the brakes back down', () => {
  const tracker = createBrakeFadeTracker();
  let snap = tracker.state;
  for (let t = 0; t < 12; t += 1 / 60) {
    snap = tracker.update({ dt: 1 / 60, brake: 1, speedMps: 25 });
  }
  const cooked = snap.heat;
  assert.ok(cooked > BRAKE_FADE.warmHeat, 'precondition: brakes cooked');
  for (let t = 0; t < 20; t += 1 / 60) {
    snap = tracker.update({ dt: 1 / 60, brake: 0, speedMps: 25 });
  }
  assert.ok(snap.heat < cooked * 0.4, 'twenty seconds of airflow sheds most of the heat');
  assert.ok(snap.factor > brakeFadeFactor(cooked), 'the pedal comes back as they cool');
});

test('tracker: squeal only while hot, braking, and rolling slowly', () => {
  const tracker = createBrakeFadeTracker();
  let snap = tracker.state;
  for (let t = 0; t < 12; t += 1 / 60) {
    snap = tracker.update({ dt: 1 / 60, brake: 1, speedMps: 25 });
  }
  snap = tracker.update({ dt: 0.016, brake: 0.8, speedMps: 8 });
  assert.ok(snap.squeal > 0, 'hot discs squeal at rolling speed on the pedal');
  snap = tracker.update({ dt: 0.016, brake: 0.8, speedMps: 30 });
  assert.equal(snap.squeal, 0, 'silent again flat-out');
  snap = tracker.update({ dt: 0.016, brake: 0, speedMps: 8 });
  assert.equal(snap.squeal, 0, 'silent off the pedal');
  const fresh = createBrakeFadeTracker();
  const coldSnap = fresh.update({ dt: 0.016, brake: 1, speedMps: 8 });
  assert.equal(coldSnap.squeal, 0, 'cold brakes never squeal');
});

test('brakeFadeAssistCap: pace untouched while cold, eased off as heat climbs', () => {
  assert.equal(brakeFadeAssistCap(0, 30), 30);
  assert.equal(brakeFadeAssistCap(0.5, 30), 30, 'still full pace below the warm band');
  const capped = brakeFadeAssistCap(1, 30);
  assert.ok(capped < 30, 'cooked brakes cost the assist pace');
  assert.ok(capped >= 10, '…but the drive keeps flowing');
  assert.ok(brakeFadeAssistCap(0.9, 30) < brakeFadeAssistCap(0.7, 30), 'progressively slower');
  assert.equal(brakeFadeAssistCap(1, 12), 10, 'the 10 m/s floor holds');
});

test('tracker: reset restores fresh discs and garbage input never throws', () => {
  const tracker = createBrakeFadeTracker();
  for (let t = 0; t < 8; t += 1 / 60) {
    tracker.update({ dt: 1 / 60, brake: 1, speedMps: 25 });
  }
  assert.ok(tracker.state.heat > 0.3, 'precondition: warm');
  const fresh = tracker.reset();
  assert.equal(fresh.heat, 0);
  assert.equal(fresh.factor, 1);
  assert.equal(fresh.level, 'cold');
  for (const bad of [null, undefined, 42, {}, { dt: 'x' }, { dt: -1 }, { dt: NaN }]) {
    const snap = tracker.update(bad);
    assert.equal(snap.heat, 0, `input ${JSON.stringify(bad)} leaves the tally alone`);
  }
});
