// tests/horses.test.js — a horse and rider sharing the road
// (src/vehicle/horses.js + trafficFollow.js + drafting.js +
// collision.js + autodrive.js): extra-roster slot, walking pace
// below pedalling pace, the four-beat gait and startled head-raise,
// queueing behind the walk, the trot-a-little horn reaction, no tow
// behind a horse, the honest wide pass, Autodrive following/passing,
// and the HUD's nearest-horse lookup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isHorseIndex, horseCruiseMps, horseHornCruiseMps, horseGait,
  nearestHorseAhead, horseLabel,
  HORSE_MIN_CRUISE_MPS, HORSE_MAX_CRUISE_MPS, HORSE_LENGTH_M,
  HORSE_WIDTH_M, HORSE_LANE_M, HORSE_HORN_MAX_MPS, HORSE_HORIZON_M,
} from '../src/vehicle/horses.js';
import {
  stepTrafficAgents, effectiveCruiseMps, applyHornReaction, TRAFFIC_FOLLOW,
} from '../src/vehicle/trafficFollow.js';
import { computeDraft } from '../src/vehicle/drafting.js';
import { resolveTrafficCollision } from '../src/vehicle/collision.js';
import { computeAutodrive } from '../src/vehicle/autodrive.js';
import { isCyclistIndex, CYCLIST_MIN_CRUISE_MPS } from '../src/vehicle/cyclists.js';
import { isTractorIndex } from '../src/vehicle/tractors.js';

const horse = (overrides = {}) => ({
  s: 90, dir: 1, lane: HORSE_LANE_M, speed: 3, cruise: 3,
  length: HORSE_LENGTH_M, width: HORSE_WIDTH_M, kind: 'horse',
  braking: false, hornT: 0, edgeT: 0, ...overrides,
});
const car = (overrides = {}) => ({
  s: 0, dir: 1, lane: HORSE_LANE_M, speed: 20, cruise: 20, length: 4.6,
  width: 1.8, braking: false, ...overrides,
});
const gapOf = (follower, leader) =>
  (leader.s - follower.s) * follower.dir - (follower.length + leader.length) / 2;

test('horses: the horse rides beyond the nine-slot roster, past the emergency unit', () => {
  assert.equal(isHorseIndex(10), true, 'default roster: index 9 is the emergency unit, 10 the horse');
  assert.equal(isHorseIndex(9), false, '…so the appended slot after the emergency unit is the horse');
  for (let i = 0; i < 9; i++) {
    assert.equal(isHorseIndex(i), false, `roster slot ${i} fields no horse`);
    assert.equal(isCyclistIndex(i) && isHorseIndex(i), false);
    assert.equal(isTractorIndex(i) && isHorseIndex(i), false);
  }
  assert.equal(isHorseIndex(10, 9), true);
  assert.equal(isHorseIndex(7, 6), true, 'a smaller roster still appends emergency, then horse');
  assert.equal(isHorseIndex(-1), false);
  assert.equal(isHorseIndex(10.5), false);
  assert.equal(isHorseIndex(NaN), false);
});

test('horses: the cruise band is a walking pace — below pedalling pace, above a standstill', () => {
  assert.equal(horseCruiseMps(0), HORSE_MIN_CRUISE_MPS);
  assert.equal(horseCruiseMps(1), HORSE_MAX_CRUISE_MPS);
  const mid = horseCruiseMps(0.5);
  assert.ok(mid >= 2.9 && mid <= 3.1, `mid draw gives a mid walk (${mid})`);
  assert.ok(HORSE_MAX_CRUISE_MPS < CYCLIST_MIN_CRUISE_MPS,
    'even the fastest walk is slower than the slowest cyclist (3.8 m/s)');
  assert.ok(HORSE_MIN_CRUISE_MPS > 2, '…but keeps walking with the road, not parked');
  assert.equal(horseCruiseMps(-2), HORSE_MIN_CRUISE_MPS, 'draws clamp at the ends');
  assert.equal(horseCruiseMps(9), HORSE_MAX_CRUISE_MPS);
  assert.ok(horseCruiseMps(NaN) >= HORSE_MIN_CRUISE_MPS
    && horseCruiseMps(NaN) <= HORSE_MAX_CRUISE_MPS, 'a bad draw still yields a pace');
  assert.ok(HORSE_LENGTH_M > 2.2 && HORSE_LENGTH_M < 3.2, 'a horse is horse-length');
  assert.ok(HORSE_WIDTH_M > 0.6 && HORSE_WIDTH_M < 1.0, '…and animal-width, not car-width');
  assert.ok(HORSE_LANE_M < 1.75, 'the horse walks in the driving lane, not out on the verge');
});

test('horses: the gait is a bounded four-beat walk that quickens and raises its head when startled', () => {
  let calmPeak = 0; let startledPeak = 0; let maxBob = 0; let maxSway = 0;
  const swingSeen = { frontLeft: new Set(), frontRight: 0, hindLeft: 0, hindRight: 0 };
  for (let t = 0; t < 8; t += 0.02) {
    const calm = horseGait({ t, phase: 1.3, speedMps: 3 });
    const startled = horseGait({ t, phase: 1.3, speedMps: 3, startled: true });
    calmPeak = Math.max(calmPeak, Math.abs(calm.legs.frontLeft));
    startledPeak = Math.max(startledPeak, Math.abs(startled.legs.frontLeft));
    maxBob = Math.max(maxBob, Math.abs(calm.bobM));
    maxSway = Math.max(maxSway, Math.abs(calm.swayRad));
    assert.ok(Number.isFinite(calm.bobM) && Number.isFinite(calm.swayRad)
      && Number.isFinite(calm.tailSwish), 'every gait value stays finite');
    assert.ok(calm.legs.frontLeft <= 0.5 && calm.legs.hindRight >= -0.5, 'swings stay walk-sized');
    void swingSeen;
  }
  assert.ok(calmPeak > 0.25, `the walk really strides (peak ${calmPeak.toFixed(2)} rad)`);
  assert.ok(startledPeak > calmPeak, 'a startled horse strides harder as it hurries');
  assert.ok(maxBob > 0.01 && maxBob <= 0.04, `the body bobs gently (${maxBob.toFixed(3)} m)`);
  assert.ok(maxSway > 0.01 && maxSway <= 0.05, `…and sways with the stride (${maxSway.toFixed(3)} rad)`);

  const calm = horseGait({ t: 1, phase: 0, speedMps: 3 });
  const startled = horseGait({ t: 1, phase: 0, speedMps: 3, startled: true });
  assert.equal(calm.headRaise, 0, 'a calm horse carries its head low');
  assert.equal(startled.headRaise, 1, 'a startled horse raises its head high');
  assert.ok(startled.stridePhase > calm.stridePhase, '…and its stride quickens');

  // Four-beat: the four legs are not in phase with each other — at
  // some instant in the stride they take clearly different swings.
  let spreadSeen = 0;
  for (let t = 0; t < 2; t += 0.02) {
    const g = horseGait({ t, phase: 0, speedMps: 3 });
    const vals = [g.legs.frontLeft, g.legs.frontRight, g.legs.hindLeft, g.legs.hindRight];
    spreadSeen = Math.max(spreadSeen, Math.max(...vals) - Math.min(...vals));
  }
  assert.ok(spreadSeen > 0.4, `the legs walk in sequence, not in unison (spread ${spreadSeen.toFixed(2)})`);

  const still = horseGait({ t: 5, phase: 0, speedMps: 0 });
  assert.ok(Math.abs(still.legs.frontLeft) < 0.15, 'a halted horse barely swings a leg');
  assert.deepEqual(horseGait(null).legs, { frontLeft: 0, frontRight: 0, hindLeft: 0, hindRight: 0 });
  const bad = horseGait({ t: NaN, phase: NaN, speedMps: NaN });
  assert.ok(Number.isFinite(bad.bobM) && Number.isFinite(bad.legs.hindLeft), 'bad inputs never throw');
});

test('horses: a car behind one queues at walking pace without ever overlapping', () => {
  const walk = horse();
  const follower = car();
  const agents = [follower, walk];
  let minGap = Infinity;
  for (let t = 0; t < 16; t += 1 / 60) {
    stepTrafficAgents(agents, 1 / 60);
    minGap = Math.min(minGap, gapOf(follower, walk));
  }
  assert.ok(minGap >= TRAFFIC_FOLLOW.hardGapM - 1e-9, `queue overlapped the horse, min gap ${minGap}`);
  assert.ok(Math.abs(follower.speed - walk.speed) < 1.2, 'the car behind matches the walk');
  assert.equal(walk.speed, walk.cruise, 'the horse itself never hurries on its own');
});

test('horses: a horn hurries them into a brief trot toward the verge — never a gallop', () => {
  const walk = horse({ s: 40 });
  const reacted = applyHornReaction([walk], { s: 0, lat: HORSE_LANE_M, length: 4.6 });
  assert.equal(reacted, 1, 'the honk reaches the horse ahead');
  assert.ok(walk.edgeT > 0, '…and the horse steps toward the verge to give room');
  const trot = effectiveCruiseMps(walk);
  assert.ok(trot > walk.cruise, `…and breaks into a trot (${trot.toFixed(2)} m/s)`);
  assert.ok(trot <= HORSE_HORN_MAX_MPS, '…but a trot is not a gallop');
  assert.equal(horseHornCruiseMps(3), 3 * 1.55);
  assert.equal(horseHornCruiseMps(HORSE_MAX_CRUISE_MPS), HORSE_HORN_MAX_MPS, 'even the fastest walker caps at the trot');
  assert.equal(horseHornCruiseMps(NaN), 0);
  const eager = car({ s: 40, hornT: 3 });
  assert.ok(effectiveCruiseMps(eager) > trot + 5,
    'a honked car still pulls away far harder than any horse trots');
});

test('horses: the animal width lets an honest wide pass through where a car would clip', () => {
  const player = { s: 50, lat: -0.3, speed: 18, length: 4.6, width: 1.85 };
  // Abeam, 1.85 m apart laterally: clear of a 0.75 m-wide horse,
  // sunk into a 1.8 m-wide car.
  const walk = { s: 51, lane: 1.55, dir: 1, speed: 3, length: HORSE_LENGTH_M, width: HORSE_WIDTH_M, kind: 'horse' };
  assert.equal(resolveTrafficCollision(player, [walk]), null,
    'giving a horse room abeam must never register a bump');
  const carAgent = { ...walk, length: 4.6, width: 1.8, kind: 'car' };
  const hit = resolveTrafficCollision(player, [carAgent]);
  assert.ok(hit, '…while the same gap against a car really is a scrape');
});

test('horses: no slipstream hides behind a horse', () => {
  const player = { s: 0, lat: HORSE_LANE_M, speed: 16, length: 4.6 };
  const walkAhead = { s: 14, lane: HORSE_LANE_M, dir: 1, speed: 9, length: HORSE_LENGTH_M, width: HORSE_WIDTH_M, kind: 'horse' };
  const out = { strength: 0, gapM: Infinity, lateralM: Infinity };
  computeDraft(player, [walkAhead], out);
  assert.equal(out.strength, 0, 'tucked behind a horse at speed still sheds no drag');
  const carAhead = { ...walkAhead, length: 4.6, width: 1.8, kind: 'car' };
  computeDraft(player, [carAhead], out);
  assert.ok(out.strength > 0.5, '…while the same tuck behind a car tows properly');
});

test('horses: full Autodrive treats one as a slow leader worth following and passing', () => {
  const road = {
    widthAt: () => 3.6,
    sampleAt: (s) => ({ s, x: 0, z: -s, y: 0, heading: 0, rightX: 1, rightZ: 0, curv: 0, slope: 0 }),
  };
  const vehicle = { s: 0, x: 0, z: 0, heading: 0, speed: 22, _lat: 1.75 };
  const traffic = [{
    s: 55, lane: HORSE_LANE_M, dir: 1, speed: 3, length: HORSE_LENGTH_M,
    width: HORSE_WIDTH_M, braking: false, horned: false, beam: 0, kind: 'horse',
  }];
  const auto = computeAutodrive(vehicle, road, {
    cruiseSpeed: 25, traffic, playerLength: 4.6, allowOvertake: true,
  });
  assert.ok(auto.following || auto.overtaking,
    'Autodrive notices the horse ahead instead of cruising through it');
  assert.ok(auto.targetSpeed < 22 || auto.overtaking,
    '…and either slows for it or commits to the pass');
});

test("horses: the HUD lookup names the nearest horse ahead and ignores everything else", () => {
  const agents = [
    { s: 300, lane: HORSE_LANE_M, dir: 1, speed: 3, kind: 'horse' },
    { s: 120, lane: HORSE_LANE_M, dir: 1, speed: 2.6, kind: 'horse' },
    { s: 60, lane: 1.75, dir: 1, speed: 20, kind: 'car' },
    { s: 40, lane: HORSE_LANE_M, dir: -1, speed: 3, kind: 'horse' },
    { s: -30, lane: HORSE_LANE_M, dir: 1, speed: 3, kind: 'horse' },
  ];
  const ahead = nearestHorseAhead({ s: 0, agents });
  assert.ok(ahead, 'a horse ahead inside the horizon is named');
  assert.equal(ahead.distanceM, 120, '…the nearest one, at its honest distance');
  assert.ok(Math.abs(ahead.speedMps - 2.6) < 1e-9, '…at its honest pace');

  assert.equal(nearestHorseAhead({ s: 0, agents: [] }), null);
  assert.equal(nearestHorseAhead({ s: NaN, agents }), null);
  assert.equal(nearestHorseAhead({ s: 0, agents, horizonM: 100 }), null,
    '…but not from beyond the warning horizon');
  assert.ok(Math.abs(nearestHorseAhead({ s: 0, agents, horizonM: HORSE_HORIZON_M }).distanceM - 120) < 1e-9);
  assert.equal(nearestHorseAhead(null), null);

  assert.equal(horseLabel('hills'), 'HORSE & RIDER');
  assert.equal(horseLabel('offworld'), 'STRIDER');
  assert.equal(horseLabel(undefined), 'HORSE & RIDER');
});
