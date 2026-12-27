// Wet brakes (wetBrakes.js): discs soaked by lakes, fords, puddles
// and rain spray give back only part of the pedal until light
// braking at speed and airflow dry them out again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WET_BRAKES,
  wetBrakeFactor,
  wetBrakeLevel,
  wettingRate,
  brakeDryingRate,
  wetBrakeAssistCap,
  createWetBrakeTracker,
} from '../src/vehicle/wetBrakes.js';
import { createVehicleState, stepVehicle } from '../src/vehicle/dynamics.js';

test('wetBrakeFactor: full bite while dry, fading to the floor when soaked', () => {
  assert.equal(wetBrakeFactor(0), 1);
  assert.equal(wetBrakeFactor(WET_BRAKES.wetStart), 1, 'no loss below the start wetness');
  assert.equal(wetBrakeFactor(1), WET_BRAKES.minFactor);
  const mid = wetBrakeFactor(0.7);
  assert.ok(mid < 1 && mid > WET_BRAKES.minFactor, 'partial loss mid-range');
  assert.ok(wetBrakeFactor(0.9) < wetBrakeFactor(0.6), 'monotonically weaker');
  assert.equal(wetBrakeFactor(5), WET_BRAKES.minFactor, 'wetness clamps at 1');
  assert.equal(wetBrakeFactor(-2), 1, 'negative wetness clamps at 0');
  assert.equal(wetBrakeFactor(NaN), 1, 'garbage wetness reads as dry');
});

test('wetBrakeLevel: dry → damp → soaked bands', () => {
  assert.equal(wetBrakeLevel(0), 'dry');
  assert.equal(wetBrakeLevel(WET_BRAKES.dampLevel - 0.01), 'dry');
  assert.equal(wetBrakeLevel(WET_BRAKES.dampLevel), 'damp');
  assert.equal(wetBrakeLevel(WET_BRAKES.soakedLevel - 0.01), 'damp');
  assert.equal(wetBrakeLevel(WET_BRAKES.soakedLevel), 'soaked');
  assert.equal(wetBrakeLevel('soaked'), 'dry', 'garbage reads dry');
});

test('wettingRate: lakes soak hardest, then fords, puddles and rain spray', () => {
  const lake = wettingRate({ inWater: true, speedMps: 10 });
  const ford = wettingRate({ fordStrength: 1, speedMps: 10 });
  const puddle = wettingRate({ puddleStrength: 1, speedMps: 10 });
  const slush = wettingRate({ puddleStrength: 1, puddleSlush: true, speedMps: 10 });
  assert.ok(lake > ford, 'wading a lake soaks faster than a ford');
  assert.ok(ford > puddle, 'a ford soaks faster than one puddle');
  assert.ok(puddle > slush, 'open water soaks harder than slush');
  assert.ok(slush > 0, 'slush still wets the discs');
  assert.equal(wettingRate({ speedMps: 20 }), 0, 'a dry road wets nothing');
  // Rain wets only through spray, and spray needs road speed.
  assert.equal(wettingRate({ precipitation: 'rain', speedMps: 0 }), 0,
    'parked in rain throws no spray at the discs');
  assert.ok(wettingRate({ precipitation: 'rain', speedMps: 25 })
    > wettingRate({ precipitation: 'rain', speedMps: 8 }),
  'faster rolling throws more spray');
  assert.equal(wettingRate({ precipitation: 'snow', speedMps: 25 }), 0,
    'falling snow alone does not soak the discs');
  assert.equal(wettingRate(null), 0, 'null input never throws');
  assert.equal(wettingRate({}), 0, 'empty input never throws');
});

test('brakeDryingRate: braking at speed dries fastest, a standstill nothing', () => {
  const still = brakeDryingRate({ brake: 1, speedMps: 0 });
  const airflow = brakeDryingRate({ brake: 0, speedMps: 25 });
  const feathered = brakeDryingRate({ brake: 0.4, speedMps: 20 });
  const hard = brakeDryingRate({ brake: 1, speedMps: 25 });
  assert.ok(still < airflow, '…airflow alone beats standing on the pedal parked');
  assert.ok(airflow < feathered, 'a light rolling pedal already helps');
  assert.ok(feathered < hard, '…and a firm one dries faster still');
  assert.ok(brakeDryingRate({ brake: 1, speedMps: 25, vehicle: 'bike' })
    > brakeDryingRate({ brake: 1, speedMps: 25, vehicle: 'coupe' })
    > brakeDryingRate({ brake: 1, speedMps: 25, vehicle: 'coach' }),
  'exposed bike discs dry quicker than a sheltered coach’s');
  assert.equal(brakeDryingRate(null), 0, 'null input never throws');
  assert.equal(brakeDryingRate({}), WET_BRAKES.stillDryK, 'garbage reads as still air');
});

test('tracker: a ford crossing soaks the discs and the pedal goes long', () => {
  const tracker = createWetBrakeTracker();
  let snap = tracker.state;
  assert.equal(snap.wetness, 0);
  assert.equal(snap.factor, 1);
  assert.equal(snap.level, 'dry');
  // Wading a ford for ~3 s at full strength, in frame-sized steps.
  for (let t = 0; t < 3; t += 1 / 60) {
    snap = tracker.update({ dt: 1 / 60, brake: 0, speedMps: 8, fordStrength: 1 });
  }
  assert.ok(snap.wetness > WET_BRAKES.soakedLevel, `wetness ${snap.wetness} should be soaked`);
  assert.equal(snap.level, 'soaked');
  assert.ok(snap.factor < 0.85, 'a soaked pedal delivers well under what is asked');
  assert.ok(snap.factor >= WET_BRAKES.minFactor, '…but never to nothing');
});

test('tracker: one deep puddle only dampens; a lake soaks through', () => {
  const puddleTracker = createWetBrakeTracker();
  let snap;
  for (let t = 0; t < 1.2; t += 1 / 60) {
    snap = puddleTracker.update({ dt: 1 / 60, brake: 0, speedMps: 15, puddleStrength: 1 });
  }
  assert.ok(snap.wetness > WET_BRAKES.dampLevel, 'precondition: the puddle dampened the discs');
  assert.ok(snap.wetness < WET_BRAKES.soakedLevel, '…but one puddle does not soak them');

  const lakeTracker = createWetBrakeTracker();
  for (let t = 0; t < 8; t += 1 / 60) {
    snap = lakeTracker.update({ dt: 1 / 60, brake: 0, speedMps: 6, inWater: true });
  }
  assert.ok(snap.wetness > 0.95, `eight seconds wading nearly saturates, saw ${snap.wetness}`);
  assert.ok(Math.abs(snap.factor - WET_BRAKES.minFactor) < 0.005,
    'the pedal is down at its soaked floor');
});

test('tracker: feathering the brake at speed dries the discs back out', () => {
  const tracker = createWetBrakeTracker();
  let snap;
  for (let t = 0; t < 3; t += 1 / 60) {
    snap = tracker.update({ dt: 1 / 60, brake: 0, speedMps: 8, fordStrength: 1 });
  }
  const soaked = snap.wetness;
  assert.ok(snap.soaked, 'precondition: soaked');
  // Twenty seconds of light braking at a rolling pace.
  for (let t = 0; t < 20; t += 1 / 60) {
    snap = tracker.update({ dt: 1 / 60, brake: 0.35, speedMps: 18 });
  }
  assert.ok(snap.wetness < soaked * 0.3, `feathered braking dries most of it, saw ${snap.wetness}`);
  assert.equal(snap.level, 'dry', '…right back to a dry pedal');
  assert.equal(snap.factor, 1);
});

test('tracker: rain spray alone settles at damp, never soaked', () => {
  const tracker = createWetBrakeTracker();
  let snap;
  for (let t = 0; t < 90; t += 1 / 60) {
    snap = tracker.update({ dt: 1 / 60, brake: 0, speedMps: 22, precipitation: 'rain' });
  }
  assert.ok(snap.damp, 'ninety seconds of spray leaves the discs damp');
  assert.ok(!snap.soaked, '…but spray alone never soaks them through');
  assert.ok(snap.factor > 0.85, 'the rain-only loss stays gentle');
});

test('tracker: the lost pedal really lengthens a stop through the tyre model', () => {
  const stop = (brakeScale, seconds = 2.5) => {
    const state = createVehicleState({ speed: 25, vehicle: 'coupe' });
    const surface = { grip: 1, drag: 0, slope: 0, offroad: false, vehicle: 'coupe' };
    const steps = Math.round(seconds * 60);
    for (let i = 0; i < steps; i++) {
      stepVehicle(state, { brake: 0.8 * brakeScale }, 1 / 60, surface);
    }
    return state;
  };
  const dry = stop(1);
  const wet = stop(wetBrakeFactor(1));
  assert.ok(dry.speed < wet.speed,
    `soaked discs keep more speed after the same pedal (${wet.speed} vs ${dry.speed} m/s)`);
  assert.ok(dry.z > wet.z,
    `…and travel further to slow (dry z=${dry.z}, wet z=${wet.z}; forward is −z)`);
});

test('wetBrakeAssistCap: pace untouched while dry, eased off while soaked', () => {
  assert.equal(wetBrakeAssistCap(0, 30), 30);
  assert.equal(wetBrakeAssistCap(WET_BRAKES.dampLevel, 30), 30, 'still full pace at first damp');
  const capped = wetBrakeAssistCap(1, 30);
  assert.ok(capped < 30, 'soaked brakes cost the assist pace');
  assert.ok(capped >= 10, '…but the drive keeps flowing');
  assert.ok(wetBrakeAssistCap(0.9, 30) < wetBrakeAssistCap(0.7, 30), 'progressively slower');
  assert.equal(wetBrakeAssistCap(1, 12), 10, 'the 10 m/s floor holds');
  assert.equal(wetBrakeAssistCap(1, NaN), NaN, 'garbage cruise passes through untouched');
});

test('tracker: reset dries the discs and garbage input never throws', () => {
  const tracker = createWetBrakeTracker();
  for (let t = 0; t < 3; t += 1 / 60) {
    tracker.update({ dt: 1 / 60, brake: 0, speedMps: 8, fordStrength: 1 });
  }
  assert.ok(tracker.state.wetness > 0.3, 'precondition: soaked');
  const fresh = tracker.reset();
  assert.equal(fresh.wetness, 0);
  assert.equal(fresh.factor, 1);
  assert.equal(fresh.level, 'dry');
  for (const bad of [null, undefined, 42, {}, { dt: 'x' }, { dt: -1 }, { dt: NaN }]) {
    const snap = tracker.update(bad);
    assert.equal(snap.wetness, 0, `input ${JSON.stringify(bad)} leaves the tally alone`);
  }
});
