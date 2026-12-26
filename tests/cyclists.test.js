// tests/cyclists.test.js — cyclists sharing the road
// (src/vehicle/cyclists.js + trafficFollow.js + drafting.js +
// collision.js + autodrive.js): roster slots, pedalling pace, the
// weave/startle pose, queueing and horn behaviour, the narrow-width
// pass, no tow behind a bicycle, Autodrive following/passing, and the
// HUD's nearest-rider lookup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isCyclistIndex, cyclistCruiseMps, cyclistHornCruiseMps, cyclistPose,
  nearestCyclistAhead, cyclistLabel,
  CYCLIST_MIN_CRUISE_MPS, CYCLIST_MAX_CRUISE_MPS, CYCLIST_LENGTH_M,
  CYCLIST_WIDTH_M, CYCLIST_LANE_M, CYCLIST_HORIZON_M,
} from '../src/vehicle/cyclists.js';
import {
  stepTrafficAgents, effectiveCruiseMps, applyHornReaction, TRAFFIC_FOLLOW,
} from '../src/vehicle/trafficFollow.js';
import { computeDraft } from '../src/vehicle/drafting.js';
import { resolveTrafficCollision } from '../src/vehicle/collision.js';
import { computeAutodrive } from '../src/vehicle/autodrive.js';
import { isTractorIndex, TRACTOR_MIN_CRUISE_MPS } from '../src/vehicle/tractors.js';

const cyclist = (overrides = {}) => ({
  s: 90, dir: 1, lane: CYCLIST_LANE_M, speed: 5, cruise: 5,
  length: CYCLIST_LENGTH_M, width: CYCLIST_WIDTH_M, kind: 'cyclist',
  braking: false, hornT: 0, edgeT: 0, ...overrides,
});
const car = (overrides = {}) => ({
  s: 0, dir: 1, lane: 1.75, speed: 20, cruise: 20, length: 4.6,
  width: 1.8, braking: false, ...overrides,
});
const gapOf = (follower, leader) =>
  (leader.s - follower.s) * follower.dir - (follower.length + leader.length) / 2;

test('cyclists: roster slots put exactly two riders in the default nine, all same-direction', () => {
  const slots = [];
  for (let i = 0; i < 9; i++) if (isCyclistIndex(i)) slots.push(i);
  assert.deepEqual(slots, [4, 7]);
  for (const i of slots) {
    assert.notEqual(i % 3, 2, `slot ${i} must not be an oncoming slot`);
    assert.equal(isTractorIndex(i), false, `slot ${i} must not also be a tractor`);
  }
  assert.equal(isCyclistIndex(0), false);
  assert.equal(isCyclistIndex(1), false);
  assert.equal(isCyclistIndex(-1), false);
  assert.equal(isCyclistIndex(4.5), false);
  assert.equal(isCyclistIndex(NaN), false);
});

test('cyclists: the cruise band is pedalling pace — below farm pace, above a crawl', () => {
  assert.equal(cyclistCruiseMps(0), CYCLIST_MIN_CRUISE_MPS);
  assert.equal(cyclistCruiseMps(1), CYCLIST_MAX_CRUISE_MPS);
  const mid = cyclistCruiseMps(0.5);
  assert.ok(mid > 4.7 && mid < 5.3, `mid draw gives a mid pace (${mid})`);
  assert.ok(CYCLIST_MAX_CRUISE_MPS < TRACTOR_MIN_CRUISE_MPS,
    'even the fastest rider is slower than the slowest tractor (6.5 m/s)');
  assert.ok(CYCLIST_MIN_CRUISE_MPS > 3, '…but keeps rolling with the road, not parked');
  assert.equal(cyclistCruiseMps(-2), CYCLIST_MIN_CRUISE_MPS, 'draws clamp at the ends');
  assert.equal(cyclistCruiseMps(9), CYCLIST_MAX_CRUISE_MPS);
  assert.ok(cyclistCruiseMps(NaN) >= CYCLIST_MIN_CRUISE_MPS
    && cyclistCruiseMps(NaN) <= CYCLIST_MAX_CRUISE_MPS, 'a bad draw still yields a pace');
  assert.ok(CYCLIST_LENGTH_M > 1.5 && CYCLIST_LENGTH_M < 2.2, 'a bike is bike-length');
  assert.ok(CYCLIST_WIDTH_M > 0.4 && CYCLIST_WIDTH_M < 0.9, '…and shoulder-width, not car-width');
  assert.ok(CYCLIST_LANE_M > 1.75, 'riders line up out by the verge, beyond the car lane');
});

test('cyclists: the pose weaves and leans within bounds, wobbles harder startled, and pedals on', () => {
  let calmPeak = 0; let startledPeak = 0; let maxLean = 0;
  for (let t = 0; t < 8; t += 0.05) {
    const calm = cyclistPose({ t, phase: 1.3, speedMps: 5 });
    const startled = cyclistPose({ t, phase: 1.3, speedMps: 5, startled: true });
    calmPeak = Math.max(calmPeak, Math.abs(calm.weaveM));
    startledPeak = Math.max(startledPeak, Math.abs(startled.weaveM));
    maxLean = Math.max(maxLean, Math.abs(startled.leanRad));
    assert.ok(Number.isFinite(calm.weaveM) && Number.isFinite(calm.leanRad));
  }
  assert.ok(calmPeak > 0.08, `a calm rider really sways (peak ${calmPeak.toFixed(2)} m)`);
  assert.ok(startledPeak > calmPeak * 1.5,
    `a honked-at rider wobbles far harder (${startledPeak.toFixed(2)} vs ${calmPeak.toFixed(2)} m)`);
  assert.ok(maxLean <= 0.3 + 1e-9, `the lean stays a lean, never a fall (max ${maxLean.toFixed(2)} rad)`);

  const early = cyclistPose({ t: 0, phase: 0, speedMps: 5 });
  const later = cyclistPose({ t: 2, phase: 0, speedMps: 5 });
  assert.ok(later.pedalPhase > early.pedalPhase + 5, 'the pedals keep turning with time and pace');

  const slowPeak = (() => {
    let p = 0;
    for (let t = 0; t < 8; t += 0.05) p = Math.max(p, Math.abs(cyclistPose({ t, phase: 0, speedMps: 1 }).weaveM));
    return p;
  })();
  const fastPeak = (() => {
    let p = 0;
    for (let t = 0; t < 8; t += 0.05) p = Math.max(p, Math.abs(cyclistPose({ t, phase: 0, speedMps: 6 }).weaveM));
    return p;
  })();
  assert.ok(slowPeak >= fastPeak, 'a slow rider wobbles at least as much as a fast one');

  assert.deepEqual(cyclistPose(null), { weaveM: 0, leanRad: 0, pedalPhase: 0 });
  const still = cyclistPose({ t: NaN, phase: NaN, speedMps: NaN });
  assert.ok(Number.isFinite(still.weaveM) && Number.isFinite(still.leanRad), 'bad inputs never throw');
});

test('cyclists: a car behind one queues at pedalling pace without ever overlapping', () => {
  const ride = cyclist();
  const follower = car({ lane: CYCLIST_LANE_M });
  const agents = [follower, ride];
  let minGap = Infinity;
  for (let t = 0; t < 16; t += 1 / 60) {
    stepTrafficAgents(agents, 1 / 60);
    minGap = Math.min(minGap, gapOf(follower, ride));
  }
  assert.ok(minGap >= TRAFFIC_FOLLOW.hardGapM - 1e-9, `queue overlapped the rider, min gap ${minGap}`);
  assert.ok(Math.abs(follower.speed - ride.speed) < 1.2, 'the car behind matches the pedals');
  assert.equal(ride.speed, ride.cruise, 'the rider itself never hurries');
});

test('cyclists: a horn startles them sideways — wobbling to the verge, legs giving no pace', () => {
  const ride = cyclist({ s: 40 });
  const reacted = applyHornReaction([ride], { s: 0, lat: CYCLIST_LANE_M, length: 4.6 });
  assert.equal(reacted, 1, 'the honk reaches the rider ahead');
  assert.ok(ride.edgeT > 0, '…and they shuffle toward the verge to give room');
  assert.equal(effectiveCruiseMps(ride), ride.cruise,
    '…but their pace does not rise one metre — legs are legs');
  assert.equal(cyclistHornCruiseMps(5), 5);
  assert.equal(cyclistHornCruiseMps(NaN), 0);
  const eager = car({ s: 40, hornT: 3 });
  assert.ok(effectiveCruiseMps(eager) > ride.cruise + 5,
    'a honked car still pulls away far harder than any cyclist');
});

test('cyclists: the narrow width lets an honest wide pass through where a car would clip', () => {
  const player = { s: 50, lat: 0.4, speed: 18, length: 4.6, width: 1.85 };
  // Abeam (tiny longitudinal overlap potential) and 1.55 m apart laterally:
  // clear of a 0.6 m-wide rider, sunk into a 1.8 m-wide car.
  const rider = { s: 51, lane: 1.95, dir: 1, speed: 5, length: CYCLIST_LENGTH_M, width: CYCLIST_WIDTH_M, kind: 'cyclist' };
  assert.equal(resolveTrafficCollision(player, [rider]), null,
    'giving a rider room abeam must never register a bump');
  const carAgent = { ...rider, length: 4.6, width: 1.8, kind: 'car' };
  const hit = resolveTrafficCollision(player, [carAgent]);
  assert.ok(hit, '…while the same gap against a car really is a scrape');
});

test('cyclists: no slipstream hides behind a bicycle', () => {
  const player = { s: 0, lat: CYCLIST_LANE_M, speed: 16, length: 4.6 };
  const riderAhead = { s: 14, lane: CYCLIST_LANE_M, dir: 1, speed: 9, length: CYCLIST_LENGTH_M, width: CYCLIST_WIDTH_M, kind: 'cyclist' };
  const out = { strength: 0, gapM: Infinity, lateralM: Infinity };
  computeDraft(player, [riderAhead], out);
  assert.equal(out.strength, 0, 'tucked behind a rider at speed still sheds no drag');
  const carAhead = { ...riderAhead, length: 4.6, width: 1.8, kind: 'car' };
  computeDraft(player, [carAhead], out);
  assert.ok(out.strength > 0.5, '…while the same tuck behind a car tows properly');
});

test('cyclists: full Autodrive treats one as a slow leader worth following and passing', () => {
  const road = {
    widthAt: () => 3.6,
    sampleAt: (s) => ({ s, x: 0, z: -s, y: 0, heading: 0, rightX: 1, rightZ: 0, curv: 0, slope: 0 }),
  };
  const vehicle = { s: 0, x: 0, z: 0, heading: 0, speed: 22, _lat: 1.75 };
  const traffic = [{
    s: 55, lane: 1.95, dir: 1, speed: 5, length: CYCLIST_LENGTH_M,
    width: CYCLIST_WIDTH_M, braking: false, horned: false, beam: 0, kind: 'cyclist',
  }];
  const auto = computeAutodrive(vehicle, road, {
    cruiseSpeed: 25, traffic, playerLength: 4.6, allowOvertake: true,
  });
  assert.ok(auto.following || auto.overtaking,
    'Autodrive notices the rider ahead instead of cruising through them');
  assert.ok(auto.targetSpeed < 22 || auto.overtaking,
    '…and either slows for them or commits to the pass');
});

test("cyclists: the HUD lookup names the nearest rider ahead and ignores everything else", () => {
  const agents = [
    { s: 300, lane: CYCLIST_LANE_M, dir: 1, speed: 5, kind: 'cyclist' },
    { s: 120, lane: CYCLIST_LANE_M, dir: 1, speed: 4.2, kind: 'cyclist' },
    { s: 60, lane: 1.75, dir: 1, speed: 20, kind: 'car' },
    { s: 40, lane: CYCLIST_LANE_M, dir: -1, speed: 5, kind: 'cyclist' },
    { s: -30, lane: CYCLIST_LANE_M, dir: 1, speed: 5, kind: 'cyclist' },
  ];
  const ahead = nearestCyclistAhead({ s: 0, agents });
  assert.ok(ahead, 'a rider ahead inside the horizon is named');
  assert.equal(ahead.distanceM, 120, '…the nearest one, at its honest distance');
  assert.ok(Math.abs(ahead.speedMps - 4.2) < 1e-9, '…at its honest pace');

  assert.equal(nearestCyclistAhead({ s: 0, agents: [] }), null);
  assert.equal(nearestCyclistAhead({ s: NaN, agents }), null);
  assert.equal(nearestCyclistAhead({ s: 0, agents, horizonM: 100 }), null,
    '…but not from beyond the warning horizon');
  assert.ok(Math.abs(nearestCyclistAhead({ s: 0, agents, horizonM: CYCLIST_HORIZON_M }).distanceM - 120) < 1e-9);
  assert.equal(nearestCyclistAhead(null), null);

  assert.equal(cyclistLabel('hills'), 'CYCLIST');
  assert.equal(cyclistLabel('offworld'), 'SKIMMER');
  assert.equal(cyclistLabel(undefined), 'CYCLIST');
});
