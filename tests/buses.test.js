// Buses (buses.js): a same-direction roster slot works a timetable —
// cruising, braking gently into its next verge stop, dwelling there,
// then pulling away — and traffic behind it follows and bunches
// exactly as it would behind any slow leader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUS_MIN_CRUISE_MPS, BUS_MAX_CRUISE_MPS, BUS_LENGTH_M, BUS_WIDTH_M,
  BUS_STOP_SPACING_M, BUS_BRAKE_MPS2,
  isBusIndex, busCruiseMps, busHornCruiseMps,
  busStopS, busStopIndexAt, dwellForStop,
  isBusStopS, nextBusStopS, busStopLayout, busSpeedCapMps,
  resetBusSchedule, stepBusSchedule, busStopping, busDwelling,
  nearestBusAhead, busLabel,
} from '../src/vehicle/buses.js';
import { stepTrafficAgents, effectiveCruiseMps } from '../src/vehicle/trafficFollow.js';
import { isTractorIndex } from '../src/vehicle/tractors.js';
import { isCyclistIndex } from '../src/vehicle/cyclists.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';
import { villageLayout } from '../src/world/villages.js';

test('isBusIndex: slot 3 only — no clash with tractors, cyclists or oncoming slots', () => {
  assert.equal(isBusIndex(3), true);
  for (const i of [0, 1, 2, 4, 5, 6, 7, 8, -1, 1.5, NaN, '3']) {
    assert.equal(isBusIndex(i), false, `slot ${i} is not the bus`);
  }
  for (let i = 0; i < 9; i++) {
    assert.ok(!(isBusIndex(i) && (isTractorIndex(i) || isCyclistIndex(i) || i % 3 === 2)),
      `slot ${i} is never both the bus and another special/oncoming slot`);
  }
  assert.ok(busCruiseMps(0) >= BUS_MIN_CRUISE_MPS && busCruiseMps(1) <= BUS_MAX_CRUISE_MPS);
  assert.ok(BUS_LENGTH_M > 4.6 && BUS_WIDTH_M > 1.8, 'the bus is the long, wide one');
  assert.equal(busLabel('hills'), 'BUS');
  assert.equal(busLabel('offworld'), 'SHUTTLE');
});

test('stop grid: regular spacing, deterministic dwell per stop', () => {
  assert.equal(busStopS(1) - busStopS(0), BUS_STOP_SPACING_M);
  assert.equal(busStopIndexAt(busStopS(5) + 10), 5);
  const dwells = new Set();
  for (let k = 0; k < 50; k++) {
    const d = dwellForStop(k);
    assert.ok(d >= 4 && d <= 8, `dwell ${d} in the 4–8 s band`);
    dwells.add(d);
  }
  assert.ok(dwells.size > 10, 'dwells vary from stop to stop');
  assert.equal(dwellForStop(7), dwellForStop(7), '…deterministically');
});

test('busStopLayout: grid stops in window, none in the opening stretch', () => {
  const stops = busStopLayout(0, 5000, 12345);
  assert.ok(stops.length >= 4, `expected several stops, saw ${stops.length}`);
  for (const st of stops) {
    assert.ok(st.s >= 180, 'no stop in the opening stretch');
    assert.ok(Math.abs((st.s - busStopS(0)) % BUS_STOP_SPACING_M) < 1e-9, 'on the shared grid');
    assert.ok(isBusStopS(st.s, 12345), 'layout stop is a usable stop');
  }
  assert.deepEqual(busStopLayout(100, 100, 1), [], 'empty window → empty layout');
  assert.deepEqual(busStopLayout(NaN, 100, 1), [], 'garbage window → empty layout');
});

test('no bus stop ever lands in a tunnel bore, on a bridge deck or in a village', () => {
  for (const seed of [0, 1, 42, 1337, 987654]) {
    const stops = busStopLayout(0, 30000, seed);
    assert.ok(stops.length > 20, `seed ${seed}: a full timetable of stops`);
    const own = [
      ...tunnelLayout(0, 30000, seed),
      ...bridgeLayout(0, 30000, seed),
      ...villageLayout(0, 30000, seed),
    ];
    for (const st of stops) {
      for (const f of own) {
        assert.ok(!(st.s >= f.s0 - 20 && st.s <= f.s1 + 20),
          `seed ${seed}: stop at ${Math.round(st.s)}m clear of ${f.id}`);
      }
    }
    // nextBusStopS always lands on a usable stop.
    for (const s of [0, 500, 5000, 12345, 29999]) {
      const nx = nextBusStopS(s, seed);
      assert.ok(nx > s, `seed ${seed}: next stop beyond ${s}`);
      assert.ok(isBusStopS(nx, seed), `seed ${seed}: next stop at ${nx} is usable`);
    }
  }
});

test('busSpeedCapMps: cruise far out, sqrt profile in, 0 at the stop and while dwelling', () => {
  const base = { kind: 'bus', cruise: 12, speed: 12, s: 0, nextStopS: 1000, busState: 'running' };
  assert.equal(busSpeedCapMps(base), 12, 'full cruise far from the stop');
  const near = { ...base, nextStopS: 40 };
  const cap40 = busSpeedCapMps(near);
  assert.ok(cap40 < 12 && cap40 > 0, 'easing off inside braking distance');
  assert.ok(Math.abs(cap40 - Math.sqrt(2 * BUS_BRAKE_MPS2 * 40)) < 0.5, '…on the gentle profile');
  assert.ok(busSpeedCapMps({ ...base, nextStopS: 10 }) < cap40, 'slower still, closer in');
  assert.equal(busSpeedCapMps({ ...base, nextStopS: 0 }), 0, 'stopped at the shelter');
  assert.equal(busSpeedCapMps({ ...base, busState: 'dwell', busDwelling: true }), 0, 'dwelling = 0');
  // A horn lifts a rolling bus far from its stop, never one braking in.
  const honked = busSpeedCapMps({ ...base, hornT: 3 });
  assert.ok(honked > 12 && honked <= busHornCruiseMps(12) + 1e-9, 'honked lift while rolling clear');
  assert.equal(busSpeedCapMps({ ...base, hornT: 3, nextStopS: 40 }), cap40, 'no lift while braking in');
  assert.equal(busSpeedCapMps({ ...base, hornT: 3, busDwelling: true }), 0, 'no lift while dwelling');
  assert.equal(busSpeedCapMps(null), 0, 'garbage never throws');
  assert.equal(effectiveCruiseMps({ ...base, kind: 'bus' }), 12, 'trafficFollow folds the cap in');
  assert.equal(busStopping({ ...base, nextStopS: 50 }), true, 'inside the stopping band');
  assert.equal(busStopping({ ...base, nextStopS: 500 }), false, '…but not from far out');
  assert.equal(busDwelling({ busDwelling: true }), true);
});

test('timetable: the bus brakes in, dwells at the shelter, then pulls away to the next stop', () => {
  const seed = 4242;
  const start = nextBusStopS(1000, seed) - 260; // timetable stop ~260 m ahead
  const bus = {
    kind: 'bus', dir: 1, lane: 1.75, s: start, speed: 12, cruise: 12,
    length: BUS_LENGTH_M, width: BUS_WIDTH_M, braking: false,
    hornT: 0, edgeT: 0, busState: 'running', busDwelling: false, dwellT: 0, nextStopS: 0,
  };
  resetBusSchedule(bus, seed);
  const stopS = bus.nextStopS;
  assert.ok(Math.abs(bus.s - (stopS - 260)) < 1 || bus.nextStopS >= start,
    'timetable armed toward the upcoming stop');
  let dwelledAt = null;
  let dwellSpeedMax = 0;
  let departed = false;
  for (let t = 0; t < 60 && !departed; t += 1 / 60) {
    stepBusSchedule(bus, 1 / 60, seed);
    if (bus.busDwelling) {
      if (dwelledAt === null) dwelledAt = bus.s;
      dwellSpeedMax = Math.max(dwellSpeedMax, bus.speed);
    }
    stepTrafficAgents([bus], 1 / 60);
    if (dwelledAt !== null && !bus.busDwelling && bus.nextStopS > stopS) departed = true;
  }
  assert.ok(dwelledAt !== null, 'the bus reached its stop and dwelled');
  assert.ok(Math.abs(dwelledAt - stopS) < 6, `dwells at the shelter (at ${dwelledAt}, stop ${stopS})`);
  assert.ok(dwellSpeedMax < 1.5, '…arriving at a crawl, then stopped');
  assert.ok(departed, '…then pulled away toward the next stop');
  assert.ok(bus.nextStopS > stopS, 'timetable advanced to the following stop');
  assert.ok(bus.speed > 0, 'and is rolling again');
});

test('timetable: a car behind the bus bunches up behind the dwell instead of passing through', () => {
  const seed = 777;
  const bus = {
    kind: 'bus', dir: 1, lane: 1.75, s: 0, speed: 12, cruise: 12,
    length: BUS_LENGTH_M, width: BUS_WIDTH_M, braking: false,
    hornT: 0, edgeT: 0, busState: 'running', busDwelling: false, dwellT: 0, nextStopS: 0,
  };
  resetBusSchedule(bus, seed);
  bus.s = bus.nextStopS - 120; // stop coming up soon
  const car = {
    kind: 'car', dir: 1, lane: 1.75, s: bus.s - 40, speed: 15, cruise: 19,
    length: 4.6, braking: false, hornT: 0, edgeT: 0,
  };
  const agents = [bus, car];
  let minGapDuringDwell = Infinity;
  let sawDwell = false;
  for (let t = 0; t < 45; t += 1 / 60) {
    stepBusSchedule(bus, 1 / 60, seed);
    stepTrafficAgents(agents, 1 / 60);
    const gap = (bus.s - car.s) - (bus.length + car.length) / 2;
    assert.ok(gap > 0, `never through the bus (t=${t.toFixed(1)}, gap ${gap.toFixed(2)})`);
    if (bus.busDwelling) {
      sawDwell = true;
      minGapDuringDwell = Math.min(minGapDuringDwell, gap);
    }
  }
  assert.ok(sawDwell, 'precondition: the bus dwelled');
  assert.ok(minGapDuringDwell > 1, 'the follower kept a bumper gap at the stop');
  assert.ok(car.s < bus.s, 'the follower is still behind the departed bus');
});

test('nearestBusAhead: names the timetable bus and its state; ignores everything else', () => {
  const agents = [
    { kind: 'car', dir: 1, s: 100, speed: 15 },
    { kind: 'bus', dir: 1, s: 180, speed: 12, busState: 'running', nextStopS: 420 },
    { kind: 'bus', dir: -1, s: 150, speed: 12 },
    { kind: 'tractor', dir: 1, s: 380, speed: 8 },
  ];
  const ahead = nearestBusAhead({ s: 0, agents });
  assert.ok(ahead && Math.abs(ahead.distanceM - 180) < 1e-9, 'finds the same-direction bus');
  assert.equal(ahead.dwelling, false);
  assert.equal(ahead.stopping, false, '120 m out is not yet stopping');
  const stopping = nearestBusAhead({ s: 0, agents: [{ kind: 'bus', dir: 1, s: 200, speed: 5, busState: 'running', nextStopS: 240 }] });
  assert.equal(stopping.stopping, true, '40 m from its stop: stopping');
  const dwelling = nearestBusAhead({ s: 0, agents: [{ kind: 'bus', dir: 1, s: 60, speed: 0, busState: 'dwell', busDwelling: true, nextStopS: 60 }] });
  assert.equal(dwelling.dwelling, true, 'dwelling at the shelter');
  assert.equal(nearestBusAhead({ s: 0, agents: agents.slice(0, 1) }), null, 'no bus → null');
  assert.equal(nearestBusAhead({ s: 0, agents, horizonM: 100 }), null, 'beyond the horizon → null');
  assert.equal(nearestBusAhead(null), null, 'garbage never throws');
});

test('resetBusSchedule re-arms a stale dwell; garbage input changes nothing', () => {
  const bus = { kind: 'bus', s: 5000, speed: 0, cruise: 12, busState: 'dwell', busDwelling: true, dwellT: 3, nextStopS: 100 };
  resetBusSchedule(bus, 99);
  assert.equal(bus.busDwelling, false);
  assert.equal(bus.busState, 'running');
  assert.ok(bus.nextStopS > 5000, 'next stop is ahead of the recycled bus');
  const before = bus.nextStopS;
  for (const bad of [null, undefined, 42, {}, { dt: 'x' }]) {
    assert.doesNotThrow(() => stepBusSchedule(bad, 1 / 60, 1));
  }
  stepBusSchedule(bus, NaN, 99);
  assert.equal(bus.nextStopS, before, 'a NaN step changes nothing');
});
