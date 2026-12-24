// tests/tractors.test.js — slow farm vehicles (src/vehicle/tractors.js
// + trafficFollow.js): roster slots, the farm-pace band, a queue
// bunching behind a tractor without overlap, and the horn reaction
// (a tractor edges to the verge instead of speeding away).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isTractorIndex, tractorCruiseMps, tractorHornCruiseMps, slowVehicleLabel,
  TRACTOR_MIN_CRUISE_MPS, TRACTOR_MAX_CRUISE_MPS, TRACTOR_LENGTH_M,
} from '../src/vehicle/tractors.js';
import {
  stepTrafficAgents, effectiveCruiseMps, applyHornReaction, TRAFFIC_FOLLOW,
} from '../src/vehicle/trafficFollow.js';
import { computeAutodrive } from '../src/vehicle/autodrive.js';

const tractor = (overrides = {}) => ({
  s: 90, dir: 1, lane: 1.75, speed: 8, cruise: 8, length: TRACTOR_LENGTH_M,
  kind: 'tractor', braking: false, ...overrides,
});
const car = (overrides = {}) => ({
  s: 0, dir: 1, lane: 1.75, speed: 20, cruise: 20, length: 4.6, braking: false, ...overrides,
});
const gapOf = (follower, leader) =>
  (leader.s - follower.s) * follower.dir - (follower.length + leader.length) / 2;

test('tractors: roster slots put exactly two slow vehicles in the default nine, both same-direction', () => {
  const slots = [];
  for (let i = 0; i < 9; i++) if (isTractorIndex(i)) slots.push(i);
  assert.deepEqual(slots, [1, 6]);
  for (const i of slots) assert.notEqual(i % 3, 2, `slot ${i} must not be an oncoming slot`);
  assert.equal(isTractorIndex(0), false);
  assert.equal(isTractorIndex(2), false);
  assert.equal(isTractorIndex(-1), false);
  assert.equal(isTractorIndex(1.5), false);
  assert.equal(isTractorIndex(NaN), false);
});

test('tractors: the cruise band is farm pace — well under car cruise, sane at the ends and on bad draws', () => {
  assert.equal(tractorCruiseMps(0), TRACTOR_MIN_CRUISE_MPS);
  assert.equal(tractorCruiseMps(1), TRACTOR_MAX_CRUISE_MPS);
  const mid = tractorCruiseMps(0.5);
  assert.ok(mid > 7.5 && mid < 8.5, `mid draw gives a mid pace (${mid})`);
  assert.ok(TRACTOR_MAX_CRUISE_MPS < 12, 'even the fastest tractor is far below car cruise (15–25 m/s)');
  assert.ok(TRACTOR_MIN_CRUISE_MPS > 5, '…but it keeps rolling with the road, not parked on it');
  assert.equal(tractorCruiseMps(-3), TRACTOR_MIN_CRUISE_MPS, 'draws clamp at the ends');
  assert.equal(tractorCruiseMps(7), TRACTOR_MAX_CRUISE_MPS);
  assert.ok(Number.isFinite(tractorCruiseMps(NaN)), 'a bad draw still yields a pace');
  assert.ok(tractorCruiseMps(NaN) >= TRACTOR_MIN_CRUISE_MPS
    && tractorCruiseMps(NaN) <= TRACTOR_MAX_CRUISE_MPS);
  assert.ok(TRACTOR_LENGTH_M > 4.6, 'tractor plus trailer really is longer than a car');
});

test('tractors: a car behind one settles into the queue at tractor pace without ever overlapping', () => {
  const lead = tractor();
  const follower = car();
  const agents = [follower, lead];
  let minGap = Infinity;
  for (let t = 0; t < 16; t += 1 / 60) {
    stepTrafficAgents(agents, 1 / 60);
    minGap = Math.min(minGap, gapOf(follower, lead));
  }
  assert.ok(minGap >= TRAFFIC_FOLLOW.hardGapM - 1e-9, `queue overlapped the trailer, min gap ${minGap}`);
  assert.ok(Math.abs(follower.speed - lead.speed) < 1.2, 'the car behind matches the tractor');
  assert.equal(lead.speed, lead.cruise, 'the tractor itself never hurries');
  assert.ok(gapOf(follower, lead) > TRAFFIC_FOLLOW.minGapM, '…at a real following gap');
});

test('tractors: a horn makes a tractor edge to the verge, not flee — and lifts barely at all', () => {
  const t = tractor({ s: 40, hornT: 0, edgeT: 0 });
  const reacted = applyHornReaction([t], { s: 0, lat: 1.75, length: 4.6 });
  assert.equal(reacted, 1, 'the honk reaches the tractor ahead');
  assert.ok(t.edgeT > 0, '…and it starts shuffling toward the verge');
  assert.ok(effectiveCruiseMps(t) <= t.cruise + 1.0 + 1e-9,
    `honked tractor pace-up stays modest (eff ${effectiveCruiseMps(t)} vs cruise ${t.cruise})`);
  assert.ok(effectiveCruiseMps(t) > t.cruise, '…but it does ease up a touch');
  const c = car({ s: 40, hornT: 3 });
  assert.ok(effectiveCruiseMps(c) > tractorHornCruiseMps(8) + 3,
    'a honked car still pulls away far harder than any tractor');
});

test('tractors: the horn pace-up is bounded and honest for every cruise', () => {
  for (const cruise of [0, 6.5, 8, 9.5, 20]) {
    const eff = tractorHornCruiseMps(cruise);
    assert.ok(eff >= cruise, `never below cruise (${cruise} -> ${eff})`);
    assert.ok(eff <= cruise + 1.0 + 1e-9, `never more than +1 m/s (${cruise} -> ${eff})`);
  }
  assert.equal(tractorHornCruiseMps(NaN), 0);
});

test('tractors: labels follow the biome', () => {
  assert.equal(slowVehicleLabel('hills'), 'TRACTOR');
  assert.equal(slowVehicleLabel('offworld'), 'HAULER');
  assert.equal(slowVehicleLabel(undefined), 'TRACTOR');
});

test('tractors: full Autodrive treats one as a slow leader worth overtaking', () => {
  // A long straight road (the autodrive test rig's road shape).
  const road = {
    widthAt: () => 3.6,
    sampleAt: (s) => ({ s, x: 0, z: -s, y: 0, heading: 0, rightX: 1, rightZ: 0, curv: 0, slope: 0 }),
  };
  const vehicle = {
    s: 0, x: 0, z: 0, heading: 0, speed: 22, _lat: 1.75,
  };
  const lead = tractor({ s: 55, speed: 8, cruise: 8 });
  const traffic = [{
    s: lead.s, lane: 1.75, dir: 1, speed: 8, length: TRACTOR_LENGTH_M,
    braking: false, horned: false, beam: 0, kind: 'tractor',
  }];
  const auto = computeAutodrive(vehicle, road, {
    cruiseSpeed: 25, traffic, playerLength: 4.6, allowOvertake: true,
  });
  assert.ok(auto.following || auto.overtaking,
    'Autodrive notices the slow leader ahead instead of cruising through it');
  assert.ok(auto.targetSpeed < 22 || auto.overtaking,
    '…and either slows for it or commits to the pass');
});
