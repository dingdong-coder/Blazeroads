// Blazeroads — railway level crossings (PURE: no three.js, no DOM).
//
// An endless rural road eventually meets a railway. Now seeded level
// crossings cut across it every couple of kilometres: twin rails on a
// ballast bed, flashing-light signals with crossbucks on both
// approaches, striped barrier arms over the right-hand lane, and — on
// the crossing's own timetable — a freight train that announces itself
// with a horn, drops the barriers, and rumbles through before the road
// is handed back. Cross quickly in clear air, or ease to the stop line,
// sit behind the lowered arm listening to the bell, and watch it pass:
// still zen rules, nothing to fail, just somewhere the drive pauses.
//
//   crossingLayout(s0, s1, seed) →
//     [{ id, bucket, s, s0, s1, trackDir, trainSpeedMps, trainCars,
//        trainLengthM, periodS, phaseS }]
//     One possible crossing per 2200 m bucket (fork of the drive seed,
//     so the same crossing sits in the picture, the HUD and the
//     assists), never in the first bucket. `s` is the track centreline
//     on the road; `trackDir` is the direction the train travels along
//     the track (perpendicular to the road, ±1 in right-vector terms).
//   trainStateAt(crossing, timeS) →
//     { phase: 'clear'|'warning'|'passing'|'clearing', relativeS,
//       barrier: 0..1, lights, lampA, trainHeadOffsetM,
//       trainVisible, timeToArrivalS, tailClearS, horn, bell }
//     The crossing's timetable at a moment: barriers begin lowering
//     WARN_LEAD_S before the locomotive reaches the road, are fully
//     down well before it arrives, and rise once the tail has cleared.
//   computeRailCrossing({ s, seed, timeS }) →
//     { crossing, phase, inside, approaching, distanceM, barrier,
//       closed, mustWait, stopSpeedMps, train..., lights, bell, horn,
//       trainLevel }
//     Stateless per-frame query for the nearest crossing at/ahead of
//     the car. `stopSpeedMps` is the pace an assist should ease to so
//     it settles at the stop line while the crossing is closed.
//   resolveCrossingBarrier({ prevS, s, crossing, barrier, speedMps,
//     vehicleLengthM }) → { targetS, targetSpeedMps, strength } | null
//     A lowered arm is solid: a car that was outside the track band
//     and drove into it is eased back to just clear of the rails,
//     while a car already on the tracks is let through to clear them.
//
// `timeS` is the drive clock (seconds spent driving; pauses freeze it),
// so a train never teleports mid-pause and two reads of the same moment
// always agree.

import { createRNG } from './rng.js';

export const CROSSING_BUCKET_M = 2200;
export const CROSSING_CHANCE = 0.6;          // per-bucket chance of a crossing
export const CROSSING_APPROACH_M = 450;      // HUD warning horizon
export const CROSSING_BAND_HALF_M = 3.2;     // rails occupy ±this along the road
export const CROSSING_WARN_LEAD_S = 11;      // lights start this long before the train
export const CROSSING_LOWER_S = 3.5;         // barrier lowering duration
export const CROSSING_RAISE_S = 3;           // barrier raising duration
export const CROSSING_TRAIN_MIN_MPS = 20;    // 72 km/h …
export const CROSSING_TRAIN_MAX_MPS = 28;    // …100 km/h freight pace
export const CROSSING_CAR_LEN_M = 14;        // per wagon (locomotive included)
export const CROSSING_CAR_GAP_M = 1.4;
export const CROSSING_STOP_LINE_M = 9;       // stop this far before the centreline
export const CROSSING_TRAIN_VISIBLE_M = 190; // train appears this far down the track

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function bucketCrossing(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch stays uninterrupted
  const rng = createRNG(seed).fork(`railcrossing:${bucket}`);
  if (rng.next() >= CROSSING_CHANCE) return null;
  const trainCars = 3 + rng.int(3); // 3..5 vehicles incl. the locomotive
  const trainLengthM = trainCars * CROSSING_CAR_LEN_M + (trainCars - 1) * CROSSING_CAR_GAP_M;
  const periodS = 58 + rng.next() * 26; // a train every ~58–84 s of driving
  // Offset keeps the crossing well inside its bucket, clear of its neighbours.
  const s = bucket * CROSSING_BUCKET_M + 320 + rng.next() * (CROSSING_BUCKET_M - 640);
  return {
    id: `rail-${bucket}`,
    bucket,
    s,
    s0: s - CROSSING_BAND_HALF_M,
    s1: s + CROSSING_BAND_HALF_M,
    trackDir: rng.next() < 0.5 ? -1 : 1,
    trainSpeedMps: CROSSING_TRAIN_MIN_MPS
      + rng.next() * (CROSSING_TRAIN_MAX_MPS - CROSSING_TRAIN_MIN_MPS),
    trainCars,
    trainLengthM,
    periodS,
    phaseS: rng.next() * periodS, // drive-clock moment the head is at the road
  };
}

/**
 * Crossings intersecting [s0, s1]. Returns [] for empty/invalid windows
 * and never throws. The layout is scene-independent: the same tracks
 * cross in every season (only the timetable's phase is seeded).
 */
export function crossingLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / CROSSING_BUCKET_M));
  const last = Math.floor(s1 / CROSSING_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const c = bucketCrossing(b, sd);
    if (c && c.s1 >= s0 && c.s0 <= s1) out.push(c);
  }
  return out;
}

// The crossing whose track band holds s, if any (layout window of ±1 m).
export function crossingAt(s, seed = 0) {
  if (!Number.isFinite(s)) return null;
  return crossingLayout(Math.max(0, s - 1), s + 1, seed)[0] || null;
}

const CLEAR_STATE = {
  phase: 'clear', relativeS: Infinity, barrier: 0, lights: false,
  lampA: false, trainHeadOffsetM: null, trainVisible: false,
  timeToArrivalS: null, tailClearS: null, horn: false, bell: false,
};

/**
 * One crossing's timetable at drive-clock `timeS`. `relativeS` is
 * seconds from the locomotive reaching the road centreline (negative
 * before it arrives, wrapping at the period). Garbage in → clear out.
 */
export function trainStateAt(crossing, timeS) {
  if (!crossing || typeof crossing !== 'object') return { ...CLEAR_STATE };
  const period = finiteOr(crossing.periodS, NaN);
  const speed = finiteOr(crossing.trainSpeedMps, NaN);
  const trainLength = finiteOr(crossing.trainLengthM, NaN);
  const t = finiteOr(timeS, NaN);
  if (!(period > 0) || !(speed > 0) || !(trainLength >= 0) || !Number.isFinite(t)) {
    return { ...CLEAR_STATE };
  }
  let cycle = (t - finiteOr(crossing.phaseS, 0)) % period;
  if (cycle < 0) cycle += period;
  const relativeS = cycle <= period / 2 ? cycle : cycle - period;

  const tailClearS = trainLength / speed + 0.6; // tail past the road + a breath
  const lowerStart = -CROSSING_WARN_LEAD_S;
  const lowerEnd = lowerStart + CROSSING_LOWER_S;
  const riseStart = tailClearS + 0.8;
  const riseEnd = riseStart + CROSSING_RAISE_S;

  let barrier = 0;
  if (relativeS > lowerStart && relativeS < lowerEnd) {
    barrier = smoothstep(lowerStart, lowerEnd, relativeS);
  } else if (relativeS >= lowerEnd && relativeS <= riseStart) {
    barrier = 1;
  } else if (relativeS > riseStart && relativeS < riseEnd) {
    barrier = 1 - smoothstep(riseStart, riseEnd, relativeS);
  }
  const lights = relativeS >= lowerStart && relativeS <= riseEnd;
  let phase = 'clear';
  if (lights) {
    if (relativeS < -0.3) phase = 'warning';
    else if (relativeS <= tailClearS) phase = 'passing';
    else phase = 'clearing';
  }
  const headOffset = speed * relativeS; // metres travelled past the centreline
  const tailOffset = headOffset - trainLength;
  const trainVisible = headOffset > -CROSSING_TRAIN_VISIBLE_M
    && tailOffset < CROSSING_TRAIN_VISIBLE_M;
  // The classic two-long-blasts horn as the train closes in.
  const horn = relativeS > -16 && relativeS < -5;
  return {
    phase,
    relativeS,
    barrier,
    lights,
    lampA: lights && Math.floor(t * 1.5) % 2 === 0,
    trainHeadOffsetM: trainVisible ? headOffset : null,
    trainVisible,
    timeToArrivalS: relativeS < 0 ? -relativeS : null,
    tailClearS,
    horn,
    bell: lights,
  };
}

const EMPTY = {
  crossing: null, phase: null, inside: false, approaching: false,
  distanceM: Infinity, barrier: 0, lights: false, lampA: false,
  closed: false, mustWait: false, stopSpeedMps: null,
  trainHeadOffsetM: null, trainVisible: false, horn: false, bell: false,
  trainLevel: 0,
};

/**
 * The crossing picture at road position `s` and drive-clock `timeS`:
 * the crossing the car is on, or the next one coming. Pure and
 * stateless; garbage in → quiet out. Ahead of a closed crossing the
 * car must wait (`mustWait`, with `stopSpeedMps` easing an assist to
 * the stop line); already on the tracks it is waved through to clear.
 */
export function computeRailCrossing(input = {}) {
  if (!input || typeof input !== 'object') return { ...EMPTY };
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s) || s < 0) return { ...EMPTY };
  const seed = finiteOr(input.seed, 0) >>> 0;
  const t = finiteOr(input.timeS, 0);

  const current = crossingAt(s, seed);
  let crossing = current;
  let distanceM = 0;
  if (!current) {
    const ahead = crossingLayout(s, s + CROSSING_APPROACH_M, seed)
      .find((c) => c.s > s);
    if (!ahead) return { ...EMPTY };
    crossing = ahead;
    distanceM = ahead.s - s;
  }
  const state = trainStateAt(crossing, t);
  const inside = Boolean(current);
  const aheadOf = !inside && crossing.s > s;
  const closed = state.barrier > 0.55 || state.phase === 'passing';
  const mustWait = Boolean(aheadOf && closed);
  // Pace that settles at the stop line: full cruise far out, easing to
  // a standstill at the line, so an assist rolls up and waits its turn.
  const stopSpeedMps = mustWait
    ? clamp((distanceM - CROSSING_STOP_LINE_M) * 0.14, 0, 20)
    : null;
  // How present the train sounds from the car: louder as it closes on
  // the road and as the car waits nearer the tracks.
  const head = state.trainHeadOffsetM;
  let trainLevel = 0;
  if (state.trainVisible && head != null) {
    const tail = head - crossing.trainLengthM;
    const trainDist = head < 0 ? -head : tail > 0 ? tail : 0;
    const nearFactor = clamp(1 - distanceM / CROSSING_APPROACH_M, 0, 1);
    trainLevel = clamp(1 - trainDist / CROSSING_TRAIN_VISIBLE_M, 0, 1)
      * (current ? 1 : 0.35 + 0.65 * nearFactor);
  }
  return {
    crossing,
    phase: state.phase,
    inside,
    approaching: aheadOf,
    distanceM,
    barrier: state.barrier,
    lights: state.lights,
    lampA: state.lampA,
    closed,
    mustWait,
    stopSpeedMps,
    trainHeadOffsetM: head,
    trainVisible: state.trainVisible,
    horn: state.horn,
    bell: state.bell,
    trainLevel,
    relativeS: state.relativeS,
    timeToArrivalS: state.timeToArrivalS,
  };
}

/**
 * A lowered barrier arm is solid. If the car was outside the track
 * band last step and is inside it now, ease it back out on the side
 * it came from (or the nearer side after a teleport onto the tracks)
 * and bleed its speed; a car already on the tracks when the barriers
 * fell is left to clear them. Returns null when no resolution applies.
 */
export function resolveCrossingBarrier(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const crossing = input.crossing;
  if (!crossing || !Number.isFinite(crossing.s)) return null;
  if (finiteOr(input.barrier, 0) < 0.55) return null;
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s)) return null;
  const halfBand = CROSSING_BAND_HALF_M
    + Math.max(1, finiteOr(input.vehicleLengthM, 4.6)) / 2 + 0.8;
  const lo = crossing.s - halfBand;
  const hi = crossing.s + halfBand;
  if (s <= lo || s >= hi) return null; // clear of the rails already
  const prevS = finiteOr(input.prevS, NaN);
  let targetS;
  if (Number.isFinite(prevS) && prevS <= lo) targetS = lo;
  else if (Number.isFinite(prevS) && prevS >= hi) targetS = hi;
  else if (Number.isFinite(prevS) && prevS > lo && prevS < hi) return null; // let it clear
  else targetS = (s - lo <= hi - s) ? lo : hi; // teleported in: nearer edge out
  const speed = Math.abs(finiteOr(input.speedMps, 0));
  return {
    targetS,
    targetSpeedMps: 0,
    strength: clamp(speed / 25, 0.15, 1),
    crossing,
  };
}
