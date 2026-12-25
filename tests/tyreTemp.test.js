// Tyre temperature (tyreTemp.js): cold rubber sheds grip, rolling
// work wakes it, standing still lets it cool back to the air.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TYRE_TEMP,
  ambientTyreTemp,
  tyreGripFactor,
  tyreTempLevel,
  tyreWarmingRate,
  tyreAssistCap,
  createTyreTempTracker,
} from '../src/vehicle/tyreTemp.js';

test('tyreGripFactor: wooden at stone-cold, whole once warm', () => {
  assert.equal(tyreGripFactor(1), 1);
  assert.equal(tyreGripFactor(TYRE_TEMP.warmTemp), 1, 'full grip from the warm band up');
  assert.equal(tyreGripFactor(0), TYRE_TEMP.minFactor);
  const mid = tyreGripFactor(0.4);
  assert.ok(mid > TYRE_TEMP.minFactor && mid < 1, 'partial grip mid-warmup');
  assert.ok(tyreGripFactor(0.6) > tyreGripFactor(0.2), 'monotonically grippier as it warms');
  assert.equal(tyreGripFactor(5), 1, 'temp clamps at 1');
  assert.equal(tyreGripFactor(-2), TYRE_TEMP.minFactor, 'negative clamps at 0');
  assert.equal(tyreGripFactor(NaN), TYRE_TEMP.minFactor, 'garbage reads stone-cold');
});

test('tyreTempLevel: cold → warming → warm bands', () => {
  assert.equal(tyreTempLevel(0), 'cold');
  assert.equal(tyreTempLevel(TYRE_TEMP.coldLevel - 0.01), 'cold');
  assert.equal(tyreTempLevel(TYRE_TEMP.coldLevel), 'warming');
  assert.equal(tyreTempLevel(TYRE_TEMP.warmLevel - 0.01), 'warming');
  assert.equal(tyreTempLevel(TYRE_TEMP.warmLevel), 'warm');
  assert.equal(tyreTempLevel('warm'), 'cold', 'garbage reads cold');
});

test('ambientTyreTemp: a summer midday verge is mild, a winter night is wooden', () => {
  const summerNoon = ambientTyreTemp({ season: 'summer', timeOfDay: 'midday', weather: 'clear' });
  const winterNight = ambientTyreTemp({ season: 'winter', timeOfDay: 'night', weather: 'cloudy' });
  assert.ok(summerNoon > 0.4, `summer noon mild (${summerNoon})`);
  assert.equal(winterNight, 0, 'winter night bottoms out at stone-cold');
  assert.ok(ambientTyreTemp({ season: 'winter', timeOfDay: 'midday', weather: 'clear' })
    < summerNoon, 'winter noon is colder than summer noon');
  assert.ok(ambientTyreTemp({ season: 'spring', timeOfDay: 'midday', precipitation: 'rain' })
    < ambientTyreTemp({ season: 'spring', timeOfDay: 'midday', weather: 'clear' }),
  'falling rain chills the air');
  assert.equal(ambientTyreTemp({ location: 'offworld', season: 'summer', timeOfDay: 'midday' }), 0.3,
    'offworld air sits at one settled mildness');
  assert.equal(ambientTyreTemp(null), 0.3, 'garbage scene reads mild, never throws');
  assert.equal(ambientTyreTemp({}), ambientTyreTemp({ season: 'spring' }),
    'unknown scene reads as a plain spring day');
});

test('tyreWarmingRate: rolling flex warms, steering and pedals work harder, still gains nothing', () => {
  assert.equal(tyreWarmingRate({ speedMps: 0, throttle: 1 }), 0, 'standing still warms nothing');
  const cruise = tyreWarmingRate({ speedMps: 25 });
  assert.ok(cruise > 0, 'plain rolling flexes warmth in');
  assert.ok(tyreWarmingRate({ speedMps: 25, steer: 1 }) > cruise, 'steering at pace works the shoulders');
  assert.ok(tyreWarmingRate({ speedMps: 25, throttle: 1 }) > cruise, 'throttle work adds heat');
  assert.ok(tyreWarmingRate({ speedMps: 25, brake: 1 }) > cruise, 'braking work adds heat');
  assert.ok(tyreWarmingRate({ speedMps: 40 }) <= tyreWarmingRate({ speedMps: 30 }) * 1.01,
    'flex saturates flat-out instead of cooking instantly');
  assert.ok(tyreWarmingRate({ speedMps: 25, vehicle: 'bike' })
    > tyreWarmingRate({ speedMps: 25, vehicle: 'coupe' })
    > tyreWarmingRate({ speedMps: 25, vehicle: 'coach' }),
  'a bike wakes fastest, a coach slowest');
  assert.equal(tyreWarmingRate(null), 0, 'null input never throws');
  assert.equal(tyreWarmingRate({}), 0, 'empty input never throws');
});

test('tracker: honest driving warms cold tyres within half a minute', () => {
  const tracker = createTyreTempTracker(0);
  let snap = tracker.state;
  assert.equal(snap.temp, 0);
  assert.equal(snap.factor, TYRE_TEMP.minFactor);
  assert.equal(snap.level, 'cold');
  const ambient = ambientTyreTemp({ season: 'winter', timeOfDay: 'night', weather: 'cloudy' });
  for (let t = 0; t < 30; t += 1 / 60) {
    snap = tracker.update({
      dt: 1 / 60, speedMps: 25, steer: 0.4, throttle: 0.6,
      vehicle: 'coupe', ambientTemp: ambient,
    });
  }
  assert.ok(snap.temp >= TYRE_TEMP.warmLevel, `temp ${snap.temp} should be warm after 30 s`);
  assert.equal(snap.level, 'warm');
  assert.equal(snap.factor, 1, 'warm tyres give the whole road back');
});

test('tracker: gentle rolling warms slower than working the car', () => {
  const gentle = createTyreTempTracker(0);
  const worked = createTyreTempTracker(0);
  let g; let w;
  for (let t = 0; t < 10; t += 1 / 60) {
    g = gentle.update({ dt: 1 / 60, speedMps: 12 });
    w = worked.update({ dt: 1 / 60, speedMps: 28, steer: 0.8, throttle: 0.7, brake: 0.3 });
  }
  assert.ok(g.temp > 0, 'even a gentle roll starts to wake them');
  assert.ok(w.temp > g.temp * 2, '…but working the car wakes them far faster');
});

test('tracker: sitting still cools back toward the air, never below it', () => {
  const tracker = createTyreTempTracker(1);
  let snap;
  for (let t = 0; t < 60; t += 1 / 60) {
    snap = tracker.update({ dt: 1 / 60, speedMps: 0, ambientTemp: 0.1 });
  }
  assert.ok(snap.temp < 0.4, `a minute parked sheds most of the warmth (${snap.temp})`);
  assert.ok(snap.temp > 0.1, '…but never below the air itself');
  assert.equal(snap.ambientTemp, 0.1);
  for (let t = 0; t < 120; t += 1 / 60) {
    snap = tracker.update({ dt: 1 / 60, speedMps: 0, ambientTemp: 0.1 });
  }
  assert.ok(Math.abs(snap.temp - 0.1) < 0.02, 'parked long enough, tyres live at ambient');
});

test('tracker: rolling in cold air settles below summer warmth but still comes in', () => {
  const cold = createTyreTempTracker(0);
  const warm = createTyreTempTracker(0);
  let c; let w;
  for (let t = 0; t < 60; t += 1 / 60) {
    c = cold.update({ dt: 1 / 60, speedMps: 25, throttle: 0.5, ambientTemp: 0 });
    w = warm.update({ dt: 1 / 60, speedMps: 25, throttle: 0.5, ambientTemp: 0.55 });
  }
  assert.equal(c.level, 'warm', 'a working drive warms tyres even in freezing air');
  assert.ok(w.temp > c.temp, '…and a mild evening leaves them warmer still');
});

test('tyreAssistCap: full pace once warming, eased off on stone-cold rubber', () => {
  assert.equal(tyreAssistCap(1, 30), 30);
  assert.equal(tyreAssistCap(TYRE_TEMP.coldLevel, 30), 30, 'warming tyres ask for nothing');
  const capped = tyreAssistCap(0, 30);
  assert.ok(capped < 30, 'stone-cold tyres cost the assist pace');
  assert.ok(capped >= 10, '…but the drive keeps flowing');
  assert.ok(tyreAssistCap(0.1, 30) < tyreAssistCap(0.3, 30), 'colder is slower');
  assert.equal(tyreAssistCap(0, 11), 10, 'the 10 m/s floor holds');
  assert.equal(tyreAssistCap(0, -5), -5, 'garbage cruise passes through untouched');
});

test('tracker: reset puts fresh tyres at the new air and garbage never throws', () => {
  const tracker = createTyreTempTracker(0.9);
  assert.equal(tracker.state.level, 'warm');
  const fresh = tracker.reset(ambientTyreTemp({ season: 'winter', timeOfDay: 'night', weather: 'cloudy' }));
  assert.equal(fresh.temp, 0, 'fresh tyres on a winter night start stone-cold');
  assert.equal(fresh.level, 'cold');
  assert.equal(fresh.factor, TYRE_TEMP.minFactor);
  for (const bad of [null, undefined, 42, {}, { dt: 'x' }, { dt: -1 }, { dt: NaN }]) {
    const snap = tracker.update(bad);
    assert.equal(snap.temp, 0, `input ${JSON.stringify(bad)} leaves the tally alone`);
  }
  tracker.update({ dt: 1 / 60, speedMps: 20, ambientTemp: 'cold' });
  assert.equal(tracker.state.ambientTemp, 0, 'garbage ambient is ignored, not adopted');
});
