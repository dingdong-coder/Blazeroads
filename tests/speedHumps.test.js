// tests/speedHumps.test.js — village speed humps
// (src/world/speedHumps.js): seeded ridges straddling each village's
// zebra, the raised-cosine rise and crest bite, the ahead warning
// and assist pace, the once-per-hump tracker, and a real dynamics
// check that the crest loosens and slows the car.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  speedHumpLayout, computeSpeedHump, nextSpeedHump,
  speedHumpAssistCap, createSpeedHumpTracker,
  SPEED_HUMP_MIN_LEN_M, SPEED_HUMP_MAX_LEN_M,
  SPEED_HUMP_MIN_HEIGHT_M, SPEED_HUMP_MAX_HEIGHT_M,
  SPEED_HUMP_GRIP_CUT, SPEED_HUMP_DRAG, SPEED_HUMP_HORIZON_M,
  SPEED_HUMP_ASSIST_M, SPEED_HUMP_PER_VILLAGE,
} from '../src/world/speedHumps.js';
import { villageLayout } from '../src/world/villages.js';
import { createVehicleState, stepVehicle } from '../src/vehicle/dynamics.js';

function allHumps(seed = 7, s1 = 120000) {
  const list = speedHumpLayout(0, s1, seed);
  assert.ok(list.length > 0, 'seeded drive must grow some speed humps');
  return list;
}
const onHump = (overrides = {}) => {
  const h = allHumps()[0];
  return { s: h.sMid, seed: 7, lat: 0, halfWidth: 3.6, speed: 6, ...overrides };
};

test('speed humps: two per village, straddling the zebra, seeded and spaced', () => {
  const humps = allHumps();
  const villages = villageLayout(0, 120000, 7);
  assert.ok(villages.length > 5, 'a 120 km drive has villages to calm');
  assert.equal(humps.length, villages.length * SPEED_HUMP_PER_VILLAGE,
    'every village gets exactly its pair of humps');
  for (const v of villages) {
    const own = humps.filter((h) => h.villageId === v.id);
    assert.equal(own.length, SPEED_HUMP_PER_VILLAGE, `${v.id} carries its pair`);
    assert.ok(own[0].sMid < v.crossingS && own[1].sMid > v.crossingS,
      `${v.id}: one hump each way of the zebra`);
    for (const h of own) {
      assert.ok(h.s0 >= v.s0 && h.s1 <= v.s1, `${h.id} stays inside its village`);
      assert.ok(Math.min(Math.abs(h.s0 - v.crossingS), Math.abs(h.s1 - v.crossingS)) > 30,
        `${h.id} keeps clear of the zebra paint`);
      assert.ok(h.lengthM >= SPEED_HUMP_MIN_LEN_M - 1e-9 && h.lengthM <= SPEED_HUMP_MAX_LEN_M + 1e-9,
        'hump length sane');
      assert.ok(h.heightM >= SPEED_HUMP_MIN_HEIGHT_M - 1e-9 && h.heightM <= SPEED_HUMP_MAX_HEIGHT_M + 1e-9,
        'crest height sane');
      assert.ok(h.recommendedMps >= 4.2 && h.recommendedMps <= 6,
        'signed pace sane (15–22 km/h)');
    }
  }
  for (let i = 1; i < humps.length; i++) {
    assert.ok(humps[i].s0 >= humps[i - 1].s1, 'humps never overlap');
  }
  assert.deepEqual(allHumps(), humps, 'same seed, same humps, every window');
  const shifted = speedHumpLayout(137, 120137, 7);
  assert.equal(shifted[0].id, humps[0].id, 'window shifts never move a hump');
  const other = speedHumpLayout(0, 120000, 99);
  assert.notDeepEqual(
    other.map((h) => h.id), humps.map((h) => h.id).slice(0, other.length),
    'a different seed calms different villages');
});

test('speed humps: invalid windows and inputs yield nothing, never throw', () => {
  assert.deepEqual(speedHumpLayout(10, 10, 7), []);
  assert.deepEqual(speedHumpLayout(NaN, 100, 7), []);
  assert.deepEqual(speedHumpLayout(0, -5, 7), []);
  assert.equal(computeSpeedHump(null), null);
  assert.equal(computeSpeedHump({ s: NaN, lat: 0, halfWidth: 3.6, seed: 7 }), null);
  assert.equal(nextSpeedHump({ s: NaN, seed: 7 }), null);
  assert.equal(speedHumpAssistCap(null), null);
  assert.equal(computeSpeedHump(onHump({ halfWidth: 3.6, lat: 30 })), null,
    'off the road altogether there is no ridge');
  // The opening stretch before the first village is hump-free.
  assert.deepEqual(speedHumpLayout(0, 2000, 7).filter((h) => h.s0 < 2000 && h.bucket < 1), []);
});

test('speed humps: the crest lifts, bites and scrubs; the foot only ticks', () => {
  const h = allHumps()[0];
  const crest = computeSpeedHump(onHump());
  assert.ok(crest, 'the middle of the hump must bite to test with');
  assert.equal(crest.hump.id, h.id);
  assert.ok(crest.strength > 0.95, 'the raised cosine peaks at the crest');
  assert.ok(crest.riseM > 0.04 && crest.riseM <= h.heightM + 1e-9,
    '…lifting the car by (a share of) the crest height');
  assert.ok(crest.gripCut > 0.1 && crest.gripCut <= SPEED_HUMP_GRIP_CUT + 1e-9,
    '…shedding grip at the crest, capped');
  assert.ok(crest.dragAdd > 0.1 && crest.dragAdd <= SPEED_HUMP_DRAG + 1e-9,
    '…and scrubbing a little speed');
  assert.ok(Math.abs(crest.recommendedMps - h.recommendedMps) < 1e-9, 'pace named honestly');

  // The profile rises smoothly foot → crest → foot.
  let prev = -1; let monotoneUp = true;
  for (let ds = 0; ds <= h.lengthM / 2; ds += 0.2) {
    const hit = computeSpeedHump(onHump({ s: h.s0 + ds }));
    const st = hit ? hit.strength : 0;
    if (st < prev - 1e-9) monotoneUp = false;
    prev = st;
  }
  assert.ok(monotoneUp, 'the climb is smooth, never a step');

  const foot = computeSpeedHump(onHump({ s: h.s0 }));
  assert.ok(!foot || foot.strength < crest.strength * 0.2, 'the first touch only ticks');
  const eitherVerge = computeSpeedHump(onHump({ lat: -3.4 }));
  assert.ok(eitherVerge && eitherVerge.hump.id === h.id,
    '…and the full width rises — no verge to dodge to');
  const far = computeSpeedHump(onHump({ s: h.s1 + SPEED_HUMP_HORIZON_M + 500 }));
  assert.equal(far, null, 'road beyond every horizon stays quiet');

  // Vehicles ride the same ridge differently: a bike faithfully, a
  // coach bridging it flatter.
  const bike = computeSpeedHump(onHump({ vehicle: 'bike' }));
  const coupe = computeSpeedHump(onHump({ vehicle: 'coupe' }));
  const coach = computeSpeedHump(onHump({ vehicle: 'coach' }));
  assert.ok(bike.riseM > coupe.riseM && coupe.riseM > coach.riseM,
    `rise follows the wheelbase (bike ${bike.riseM.toFixed(3)} > coupe ${coupe.riseM.toFixed(3)} > coach ${coach.riseM.toFixed(3)})`);
});

test('speed humps: approach names the next hump and the assists hold its pace', () => {
  const h = allHumps().find((x) => x.s0 > 1000);
  assert.ok(h);
  const s = h.s0 - 80;
  const ahead = nextSpeedHump({ s, seed: 7 });
  assert.ok(ahead && ahead.hump.id === h.id, 'the next hump ahead is named');
  assert.ok(Math.abs(ahead.distanceM - 80) < 1e-9, '…at its honest distance');
  assert.equal(nextSpeedHump({ s: h.s0 - SPEED_HUMP_HORIZON_M - 50, seed: 7 })?.hump.id === h.id, false,
    '…but not from beyond the warning horizon');

  assert.equal(speedHumpAssistCap({ s: h.sMid, lat: 0, halfWidth: 3.6, speed: 6, seed: 7 }),
    h.recommendedMps, 'on the crest the assists hold the hump pace');
  assert.equal(speedHumpAssistCap({ s: h.s0 - SPEED_HUMP_ASSIST_M + 5, lat: 0, halfWidth: 3.6, speed: 6, seed: 7 }),
    h.recommendedMps, '…and settle to it while approaching');
  assert.equal(speedHumpAssistCap({ s: h.s0 - SPEED_HUMP_ASSIST_M - 120, lat: 0, halfWidth: 3.6, speed: 6, seed: 7 }),
    null, '…but leave the cruise alone far out');
});

test('speed humps: the tracker fires once per hump at pace, stays quiet easing over', () => {
  const h = allHumps()[0];
  const hit = computeSpeedHump(onHump());
  assert.ok(hit);
  const tracker = createSpeedHumpTracker();
  const ev = tracker.update(hit, 8.3); // the village limit
  assert.ok(ev && ev.kind === 'speed-hump' && ev.hump.id === h.id, 'crossing at pace fires once');
  assert.ok(ev.severity > 0.3 && ev.severity <= 1, '…sized by pace past the signed one');
  assert.equal(tracker.update(hit, 8.3), null, '…and not again while still on the same rise');
  assert.equal(tracker.crossings, 1);
  assert.equal(tracker.update(null, 8.3), null, 'leaving the hump re-arms quietly');
  assert.ok(tracker.update(hit, 8.3), '…so a second pass over the same hump fires again');

  const gentle = createSpeedHumpTracker();
  assert.equal(gentle.update(hit, 1.2), null, 'nodding over at a crawl is no crossing');
  assert.equal(gentle.crossings, 0);
  assert.equal(gentle.update(hit, 8.3), null, '…nor does hurrying mid-hump retro-fire it');

  const atPace = createSpeedHumpTracker();
  const calm = atPace.update(hit, h.recommendedMps * 0.9);
  assert.ok(calm && calm.severity < ev.severity,
    '…taken at the signed pace it only lifts, never jolts');

  const fast = createSpeedHumpTracker();
  const quick = fast.update(hit, 20);
  assert.ok(quick && quick.severity > ev.severity, 'twice the village limit vaults much harder');

  tracker.reset();
  assert.equal(tracker.lastCrossing, null, 'reset clears the picture (teleports never thud)');
});

test('speed humps: the crest grip cut and drag really loosen and slow the car through the tyre model', () => {
  const hit = computeSpeedHump(onHump());
  assert.ok(hit.gripCut > 0.05 && hit.dragAdd > 0.05, 'the crest must bite to test with');
  const drive = (gripCut, dragAdd) => {
    const state = createVehicleState({ speed: 8, vehicle: 'coupe' });
    const surface = { grip: 1 * (1 - gripCut), drag: dragAdd, slope: 0, offroad: false, vehicle: 'coupe' };
    for (let i = 0; i < 60; i++) stepVehicle(state, { throttle: 0.5, steer: 0.6 }, 1 / 60, surface);
    return state;
  };
  const dry = drive(0, 0);
  const crest = drive(hit.gripCut, hit.dragAdd);
  assert.ok(Math.abs(crest.heading) < Math.abs(dry.heading) - 0.001,
    `less grip turns less: dry |θ|=${Math.abs(dry.heading).toFixed(3)} hump |θ|=${Math.abs(crest.heading).toFixed(3)}`);
  const coast = (dragAdd) => {
    const state = createVehicleState({ speed: 8, vehicle: 'coupe' });
    const surface = { grip: 1, drag: dragAdd, slope: 0, offroad: false, vehicle: 'coupe' };
    for (let i = 0; i < 180; i++) stepVehicle(state, { throttle: 0, steer: 0 }, 1 / 60, surface);
    return state;
  };
  assert.ok(coast(hit.dragAdd).speed < coast(0).speed - 0.03,
    'the rise scrubs speed the brakes never asked for');
});
