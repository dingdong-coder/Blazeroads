// tests/emergency.test.js — emergency vehicle approaching from behind
// (src/vehicle/emergency.js + trafficFollow.js): urgency cruise band,
// passing-lane decisions (clear vs blocked by oncoming traffic, the
// player as a blocker), the encounter phases and yield logic, the
// assist pull-over lane and pace cap, the light-bar strobe, and that
// a horn never makes the unit pull away.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  emergencyCruiseMps, emergencyLabel, emergencyLaneTarget,
  computeEmergencyEncounter, emergencyAssistCap, emergencyYieldLaneM,
  emergencyFlash, EMERGENCY_MIN_CRUISE_MPS, EMERGENCY_MAX_CRUISE_MPS,
  EMERGENCY_RIGHT_LANE_M, EMERGENCY_PASS_LANE_M, EMERGENCY_LENGTH_M,
  EMERGENCY_WIDTH_M, EMERGENCY_HORIZON_M, EMERGENCY_YIELD_ASSIST_M,
} from '../src/vehicle/emergency.js';
import { applyHornReaction, stepTrafficAgents } from '../src/vehicle/trafficFollow.js';

const unit = (overrides = {}) => ({
  s: 0, lane: EMERGENCY_RIGHT_LANE_M, dir: 1, speed: 31, cruise: 31,
  length: EMERGENCY_LENGTH_M, width: EMERGENCY_WIDTH_M, kind: 'emergency',
  ...overrides,
});
const carAhead = (overrides = {}) => ({
  s: 60, lane: EMERGENCY_RIGHT_LANE_M, dir: 1, speed: 20, cruise: 20,
  length: 4.6, width: 1.8, kind: 'car', ...overrides,
});
const oncoming = (overrides = {}) => ({
  s: 120, lane: EMERGENCY_PASS_LANE_M, dir: -1, speed: 22, cruise: 22,
  length: 4.6, width: 1.8, kind: 'car', ...overrides,
});

test('emergency: the cruise band is urgency pace — far above traffic, below reckless', () => {
  assert.equal(emergencyCruiseMps(0), EMERGENCY_MIN_CRUISE_MPS);
  assert.equal(emergencyCruiseMps(1), EMERGENCY_MAX_CRUISE_MPS);
  const mid = emergencyCruiseMps(0.5);
  assert.ok(mid > 30 && mid < 32, `mid draw gives a mid urgency (${mid})`);
  assert.ok(EMERGENCY_MIN_CRUISE_MPS > 25, 'even the slowest unit outruns ordinary traffic cruise (15–25 m/s)');
  assert.ok(EMERGENCY_MAX_CRUISE_MPS <= 34, '…but stays a road pace, not a missile');
  assert.equal(emergencyCruiseMps(-3), EMERGENCY_MIN_CRUISE_MPS, 'draws clamp at the ends');
  assert.equal(emergencyCruiseMps(7), EMERGENCY_MAX_CRUISE_MPS);
  assert.ok(Number.isFinite(emergencyCruiseMps(NaN)), 'a bad draw still yields a pace');
  assert.ok(EMERGENCY_LENGTH_M > 4.8 && EMERGENCY_WIDTH_M > 1.7, 'a tall van, car-sized footprint rules intact');
});

test('emergency: lane target swings around a slower leader when the passing lane is clear', () => {
  const leader = carAhead();
  const out = emergencyLaneTarget({ s: 0, cruiseMps: 31, agents: [leader] });
  assert.equal(out.lane, EMERGENCY_PASS_LANE_M, 'out into the overtaking lane around the leader');
  assert.equal(out.passing, true);
  assert.equal(out.blocker, leader);

  // The player counts as a blocker exactly like traffic.
  const player = { s: 70, lane: 1.75, speed: 21 };
  const aroundPlayer = emergencyLaneTarget({ s: 0, cruiseMps: 31, agents: [], player });
  assert.equal(aroundPlayer.lane, EMERGENCY_PASS_LANE_M, '…and around the player when they are passed in');
  assert.equal(aroundPlayer.passing, true);

  // A leader already in the left lane is passed on the right side.
  const leftLeader = carAhead({ lane: EMERGENCY_PASS_LANE_M });
  const outRight = emergencyLaneTarget({ s: 0, cruiseMps: 31, agents: [leftLeader] });
  assert.equal(outRight.lane, EMERGENCY_RIGHT_LANE_M, 'the pass goes to the lane away from the blocker');
});

test('emergency: oncoming traffic in the passing lane holds the unit behind its blocker', () => {
  const leader = carAhead();
  const blocked = emergencyLaneTarget({ s: 0, cruiseMps: 31, agents: [leader, oncoming()] });
  assert.equal(blocked.passing, false, 'no swinging out into a meeting');
  assert.equal(blocked.lane, EMERGENCY_RIGHT_LANE_M, 'it holds its home lane behind the leader');

  const clear = emergencyLaneTarget({
    s: 0, cruiseMps: 31,
    agents: [leader, oncoming({ s: 400 })],
  });
  assert.equal(clear.passing, true, 'oncoming traffic beyond the window does not hold it');

  // A blocker pulled to the verge is followed from the home lane, not
  // chased out to the edge behind them.
  const vergePlayer = { s: 60, lane: 2.9, speed: 18 };
  const held = emergencyLaneTarget({
    s: 0, cruiseMps: 31, agents: [oncoming()], player: vergePlayer,
  });
  assert.equal(held.passing, false);
  assert.equal(held.lane, EMERGENCY_RIGHT_LANE_M, 'home lane, while the player already gives room');
});

test('emergency: nothing ahead (or nothing slower) means the home lane at cruise', () => {
  const open = emergencyLaneTarget({ s: 0, cruiseMps: 31, agents: [] });
  assert.deepEqual(open, { lane: EMERGENCY_RIGHT_LANE_M, passing: false, blocker: null });

  const fastLeader = carAhead({ speed: 33, cruise: 33 });
  const following = emergencyLaneTarget({ s: 0, cruiseMps: 31, agents: [fastLeader] });
  assert.equal(following.blocker, null, 'a leader at unit pace is not worth passing');
  assert.equal(following.lane, EMERGENCY_RIGHT_LANE_M);

  const farLeader = carAhead({ s: 500 });
  assert.equal(emergencyLaneTarget({ s: 0, cruiseMps: 31, agents: [farLeader] }).blocker, null,
    'a leader beyond the pass window is not yet its business');

  assert.deepEqual(emergencyLaneTarget(null), { lane: EMERGENCY_RIGHT_LANE_M, passing: false, blocker: null });
  assert.deepEqual(emergencyLaneTarget({ s: NaN }), { lane: EMERGENCY_RIGHT_LANE_M, passing: false, blocker: null });
});

test('emergency: the encounter phases run approaching → abeam → ahead, then fade', () => {
  const far = computeEmergencyEncounter({ s: 0, lat: 1.75, agents: [unit({ s: -200 })] });
  assert.equal(far.present, true);
  assert.equal(far.phase, 'approaching');
  assert.equal(far.distanceM, 200);
  assert.equal(far.yieldNeeded, true, 'in the home lane astern: the plea is due');
  assert.ok(far.urgency > 0.4 && far.urgency < 0.7, `urgency grows as it closes (${far.urgency})`);

  const close = computeEmergencyEncounter({ s: 0, lat: 1.75, agents: [unit({ s: -40 })] });
  assert.ok(close.urgency > far.urgency, '…much louder at 40 m than at 200 m');

  const abeam = computeEmergencyEncounter({ s: 0, lat: 1.75, agents: [unit({ s: 2, lane: EMERGENCY_PASS_LANE_M })] });
  assert.equal(abeam.phase, 'abeam');
  assert.equal(abeam.yieldNeeded, false, 'passing in the far lane needs no yielding');

  const gone = computeEmergencyEncounter({ s: 0, lat: 1.75, agents: [unit({ s: 60, lane: EMERGENCY_PASS_LANE_M })] });
  assert.equal(gone.phase, 'ahead');
  assert.equal(gone.yieldNeeded, false);

  const beyond = computeEmergencyEncounter({ s: 0, lat: 1.75, agents: [unit({ s: -EMERGENCY_HORIZON_M - 50 })] });
  assert.equal(beyond.present, false, 'outside the horizon astern there is no encounter to name');
  const longGone = computeEmergencyEncounter({ s: 0, lat: 1.75, agents: [unit({ s: 300 })] });
  assert.equal(longGone.present, false, '…nor well ahead once it has pulled clear');

  assert.equal(computeEmergencyEncounter({ s: 0, agents: [] }).present, false);
  assert.equal(computeEmergencyEncounter(null).present, false);
  assert.equal(computeEmergencyEncounter({ s: NaN, agents: [unit()] }).present, false);
});

test('emergency: pulling to the verge (or sitting in the far lane) clears the path', () => {
  const inLane = computeEmergencyEncounter({ s: 0, lat: 1.75, agents: [unit({ s: -90 })] });
  assert.equal(inLane.clearSide, false);
  assert.equal(inLane.yieldNeeded, true);

  const onVerge = computeEmergencyEncounter({ s: 0, lat: 2.9, agents: [unit({ s: -90 })] });
  assert.equal(onVerge.clearSide, true, 'out by the verge, the home lane is free for the unit');
  assert.equal(onVerge.yieldNeeded, false);

  const inPassLane = computeEmergencyEncounter({
    s: 0, lat: EMERGENCY_PASS_LANE_M,
    agents: [unit({ s: -90, lane: EMERGENCY_RIGHT_LANE_M })],
  });
  assert.equal(inPassLane.clearSide, true, 'already in the far lane is also clear of its home lane');
});

test('emergency: assists ease their pace only while the way is still being made', () => {
  const due = computeEmergencyEncounter({ s: 0, lat: 1.75, agents: [unit({ s: -80 })] });
  const capped = emergencyAssistCap(due, 24);
  assert.ok(capped < 24, `close astern with the player in its path, assists ease off (${capped})`);
  assert.ok(capped >= 12, '…toward half pace, never a stop');

  const far = computeEmergencyEncounter({ s: 0, lat: 1.75, agents: [unit({ s: -240 })] });
  assert.equal(emergencyAssistCap(far, 24), 24, 'far astern, untouched');

  const clear = computeEmergencyEncounter({ s: 0, lat: 2.9, agents: [unit({ s: -60 })] });
  assert.equal(emergencyAssistCap(clear, 24), 24, 'already pulled over, untouched');

  const passed = computeEmergencyEncounter({ s: 0, lat: 1.75, agents: [unit({ s: 50 })] });
  assert.equal(emergencyAssistCap(passed, 24), 24, 'once it is ahead, untouched');

  assert.equal(emergencyAssistCap(null, 24), 24);
  assert.equal(emergencyAssistCap(due, NaN), NaN, 'a bad cruise passes through untouched');

  // The verge lane an assist steers for sits out by the road edge.
  const verge = emergencyYieldLaneM(3.6);
  assert.ok(verge > EMERGENCY_RIGHT_LANE_M && verge <= 3.6, `yield lane is verge-ward of the home lane (${verge})`);
  assert.ok(emergencyYieldLaneM(NaN) > EMERGENCY_RIGHT_LANE_M, 'bad widths still yield somewhere sensible');
  assert.ok(EMERGENCY_YIELD_ASSIST_M >= 120, 'assists start making way in good time');
});

test('emergency: the light bar strobes red and blue in alternation, never both full', () => {
  let sawRed = false;
  let sawBlue = false;
  for (let t = 0; t < 4; t += 0.02) {
    const f = emergencyFlash(t);
    assert.ok(f.red >= 0 && f.red <= 1 && f.blue >= 0 && f.blue <= 1);
    assert.ok(!(f.red > 0.5 && f.blue > 0.5), `halves never blaze together (t=${t.toFixed(2)})`);
    if (f.red > 0.5) sawRed = true;
    if (f.blue > 0.5) sawBlue = true;
  }
  assert.ok(sawRed && sawBlue, 'both halves strobe within a couple of seconds');
  assert.deepEqual(emergencyFlash(0), emergencyFlash(0), 'pure function of time');
  const bad = emergencyFlash(NaN);
  assert.ok(Number.isFinite(bad.red) && Number.isFinite(bad.blue), 'bad times never throw');
});

test('emergency: a horn never makes the unit pull away, and labels name the biome', () => {
  const u = unit({ s: 30 });
  const reacted = applyHornReaction([u], { s: 0, lat: EMERGENCY_RIGHT_LANE_M, length: 4.6 });
  assert.equal(reacted, 0, 'honking at the unit changes nothing — it is already coming through');
  assert.equal(u.hornT || 0, 0);

  // …while it still follows a slower leader properly in its home lane.
  const follower = unit({ s: 0 });
  const leader = carAhead({ s: 30 });
  const agents = [follower, leader];
  for (let t = 0; t < 8; t += 1 / 60) stepTrafficAgents(agents, 1 / 60);
  const gap = (leader.s - follower.s) - (follower.length + leader.length) / 2;
  assert.ok(gap >= 1.5 - 1e-9, `held behind its leader without overlap, gap ${gap}`);

  assert.equal(emergencyLabel('hills'), 'AMBULANCE');
  assert.equal(emergencyLabel('offworld'), 'RESCUE');
  assert.equal(emergencyLabel(undefined), 'AMBULANCE');
});
