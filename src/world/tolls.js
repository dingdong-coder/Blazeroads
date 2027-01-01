// Blazeroads — toll plazas & offworld transit gates (PURE: no
// three.js, no DOM).
//
// An endless road eventually has to be paid for. Now seeded toll
// plazas punctuate it every few kilometres: a booth on the right
// verge, a stop line at its window and a red-and-white barrier arm
// across the full width of the tarmac (a scanning transit gate
// offworld) — so a long drive gains places where the road pauses,
// you settle at the window, pay, and the arm rises to let you
// through instead of running uninterrupted for kilometres. Still
// zen rules: no coin to run out of, nothing to fail, just somewhere
// the drive breathes. Roll up, stop at the line, sit a moment while
// the toll is taken (`payTimeS`, seeded per plaza); the arm lifts,
// rolls back down behind you once you are clear, and every assist
// eases to the stop line, pays and rolls on in its own. Plazas are
// never built in a tunnel bore, on a bridge deck, through a village
// or across the rails, where the interesting thing is down the road.
//
//   tollLayout(s0, s1, seed) →
//     [{ id, bucket, s, stopS, s0, s1, payTimeS }]
//     One possible plaza per 3400 m bucket (fork of the drive seed,
//     stable per drive), never in the opening bucket, rejected
//     whole where it would clash with kept ground. `s` is the
//     barrier line; `stopS` is where the car's centre stops at the
//     booth window; [s0, s1] is the ground the plaza owns.
//   createTollTracker() → { update({ s, seed, dt, speedMps, ... }) →
//     picture, paidCount, passedCount, lastEvent, reset() }
//     The interactive picture at the car: `phase` is
//     'idle'|'paying'|'opening'|'open'|'passed', `barrier` is 1
//     while the arm is down and 0 while it is fully raised,
//     `progress` is the paying share, and `event` fires
//     ({ kind: 'paid' } / { kind: 'passed' }) on the step it
//     happens. `mustWait`/`stopSpeedMps` tell assists to settle at
//     the stop line until the arm is up. Payment only accrues
//     while stopped in the pay zone at the window; driving away
//     before it completes abandons it.
//   resolveTollBarrier({ prevS, s, plaza, barrier, speedMps,
//     vehicleLengthM }) → { targetS, targetSpeedMps, strength } | null
//     A lowered arm is solid: a car that was before the barrier
//     line last step and is past it now is eased back to just
//     clear of the arm and stopped; a car already past the line
//     is left to clear (it is already through).
//   tollLabel(location) → 'TOLL PLAZA' | 'TRANSIT GATE' (offworld).

import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { villageLayout } from './villages.js';
import { crossingLayout } from './railCrossings.js';

export const TOLL_BUCKET_M = 3400;
export const TOLL_CHANCE = 0.6;              // per-bucket chance of a plaza
export const TOLL_HORIZON_M = 500;           // HUD "ahead" warning horizon
export const TOLL_STOP_BEFORE_M = 5.5;       // car centre stops this far before the arm
export const TOLL_PAY_MAX_SPEED_MPS = 0.9;   // payment accrues only below this pace
export const TOLL_OPEN_S = 1.2;              // arm raising duration
export const TOLL_CLOSE_S = 1.0;             // arm lowering duration behind you
export const TOLL_CLEAR_M = 14;              // past the arm this far counts as through

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

function crossesKeptGround(s0, s1, seed) {
  const clash = (list) => list.some((r) => r.s0 !== undefined
    ? (r.s0 < s1 && r.s1 > s0)
    : (r.s >= s0 - 20 && r.s <= s1 + 20));
  return clash(tunnelLayout(s0, s1, seed))
    || clash(bridgeLayout(s0, s1, seed))
    || clash(villageLayout(s0, s1, seed))
    || clash(crossingLayout(s0, s1, seed));
}

function bucketToll(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch runs toll-free
  const rng = createRNG(seed).fork(`toll:${bucket}`);
  if (rng.next() >= TOLL_CHANCE) return null;
  const s = bucket * TOLL_BUCKET_M + 420
    + rng.next() * (TOLL_BUCKET_M - 840);
  if (crossesKeptGround(s - 60, s + 40, seed)) return null;
  return {
    id: `toll-${bucket}`,
    bucket,
    s,
    stopS: s - TOLL_STOP_BEFORE_M,
    s0: s - 16,
    s1: s + 10,
    payTimeS: 1.4 + rng.next() * 1.2, // a moment at the window, never a queue
  };
}

/**
 * Toll plazas intersecting [s0, s1]. Returns [] for empty/invalid
 * windows and never throws. The layout is scene-independent: the
 * same plaza stands in every season (only the signs change).
 */
export function tollLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / TOLL_BUCKET_M));
  const last = Math.floor(s1 / TOLL_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const t = bucketToll(b, sd);
    if (t && t.s1 >= s0 && t.s0 <= s1) out.push(t);
  }
  out.sort((a, b) => a.s - b.s);
  return out;
}

/** Display name for the plaza under the current biome. */
export function tollLabel(location) {
  return location === 'offworld' ? 'TRANSIT GATE' : 'TOLL PLAZA';
}

const EMPTY = {
  plaza: null, phase: null, barrier: 1, progress: 0,
  distanceM: Infinity, distToStopM: Infinity, inside: false,
  approaching: false, mustWait: false, stopSpeedMps: null,
  atWindow: false, event: null,
};

/**
 * The toll tracker: fed the car's road position, pace and the step
 * duration each sim step, it returns the picture at the nearest
 * plaza (the one being paid at, or the next one ahead inside the
 * horizon) and runs the pay → open → through → close choreography.
 * Payment accrues only while stopped in the pay zone at the booth
 * window and resets if the car drives away first; `reset()` (after
 * an `R` teleport) forgets any half-paid plaza.
 */
export function createTollTracker() {
  // Per-plaza interaction state, keyed by plaza id.
  const states = new Map();

  function stateFor(plaza) {
    let st = states.get(plaza.id);
    if (!st) {
      st = { phase: 'idle', progress: 0, openT: 0 };
      states.set(plaza.id, st);
    }
    return st;
  }

  const tracker = {
    paidCount: 0,
    passedCount: 0,
    lastEvent: null,
    update(input = {}) {
      if (!input || typeof input !== 'object') return { ...EMPTY };
      const s = finiteOr(input.s, NaN);
      if (!Number.isFinite(s) || s < 0) return { ...EMPTY };
      const seed = finiteOr(input.seed, 0) >>> 0;
      const dt = clamp(finiteOr(input.dt, 0), 0, 0.5);
      const speed = Math.abs(finiteOr(input.speedMps, 0));
      const horizon = clamp(finiteOr(input.horizonM, TOLL_HORIZON_M), 0, 1500);

      // The plaza the car is wrestling with, or the next one ahead.
      // A plaza stays relevant until the car is well past it, so the
      // arm can close behind a car that has just rolled through.
      const window = tollLayout(Math.max(0, s - 80), s + horizon, seed);
      let plaza = null;
      for (const t of window) {
        if (s <= t.s + TOLL_CLEAR_M + 26) { plaza = t; break; }
      }
      if (!plaza) {
        // Forget finished business far behind so the map stays small.
        for (const [id, st] of [...states]) {
          if (st.phase !== 'idle' && st.phase !== 'paying') states.delete(id);
        }
        return { ...EMPTY };
      }

      const st = stateFor(plaza);
      const stopS = finiteOr(plaza.stopS, plaza.s - TOLL_STOP_BEFORE_M);
      const payTime = Math.max(0.4, finiteOr(plaza.payTimeS, 2));
      const distToStopM = stopS - s;
      const distanceM = Math.max(0, plaza.s - s);
      const inside = s >= stopS - 4.5 && s <= plaza.s + TOLL_CLEAR_M;
      const atWindow = s >= stopS - 4.5 && s <= plaza.s - 1.2;
      let event = null;

      if (st.phase === 'idle' || st.phase === 'paying') {
        if (atWindow && speed <= TOLL_PAY_MAX_SPEED_MPS && dt > 0) {
          st.phase = 'paying';
          st.progress = clamp(st.progress + dt / payTime, 0, 1);
        } else if (!atWindow) {
          // Drove away (or never arrived): the half-paid toll is
          // abandoned quietly rather than remembered forever.
          st.phase = 'idle';
          st.progress = 0;
        }
        // Rolling through the zone without stopping simply pauses
        // the payment where it is.
        if (st.progress >= 1) {
          st.phase = 'opening';
          st.openT = 0;
          tracker.paidCount += 1;
          event = { kind: 'paid', plaza };
        }
      }
      if (st.phase === 'opening') {
        st.openT = clamp(st.openT + dt / TOLL_OPEN_S, 0, 1);
        if (st.openT >= 1) st.phase = 'open';
      } else if (st.phase === 'open') {
        if (s >= plaza.s + TOLL_CLEAR_M) {
          st.phase = 'passed';
          st.openT = 1;
          tracker.passedCount += 1;
          event = event || { kind: 'passed', plaza };
        }
      } else if (st.phase === 'passed') {
        st.openT = clamp(st.openT - dt / TOLL_CLOSE_S, 0, 1);
        if (st.openT <= 0 && s > plaza.s + TOLL_CLEAR_M) {
          states.delete(plaza.id); // closed behind you; next approach starts fresh
          st.phase = 'idle';
          st.progress = 0;
          st.openT = 0;
        }
      }
      if (event) tracker.lastEvent = event;

      const barrier = st.phase === 'opening' || st.phase === 'open' || st.phase === 'passed'
        ? 1 - st.openT
        : 1;
      const approaching = s < plaza.s;
      const mustWait = Boolean(approaching && (
        st.phase === 'idle' || st.phase === 'paying'
        || (st.phase === 'opening' && barrier > 0.4)));
      // Pace that settles at the stop line: full cruise far out,
      // easing to a standstill at the window (the rail-crossing
      // pattern), so an assist pays its toll and rolls on.
      const stopSpeedMps = mustWait
        ? clamp(Math.max(0, distToStopM) * 0.14, 0, 18)
        : null;

      return {
        plaza,
        phase: st.phase,
        barrier,
        progress: st.progress,
        distanceM,
        distToStopM,
        inside,
        approaching,
        mustWait,
        stopSpeedMps,
        atWindow,
        event,
      };
    },
    /** Barrier fraction (1 = down) for a plaza id; 1 for strangers. */
    barrierFor(id) {
      const st = states.get(id);
      if (!st) return 1;
      return st.phase === 'opening' || st.phase === 'open' || st.phase === 'passed'
        ? 1 - st.openT
        : 1;
    },
    /** Phase for a plaza id, or 'idle' for strangers. */
    phaseFor(id) {
      const st = states.get(id);
      return st ? st.phase : 'idle';
    },
    reset() {
      states.clear();
      tracker.lastEvent = null;
    },
  };
  return tracker;
}

/**
 * A lowered arm is solid. If the car was before the barrier line
 * last step and is past it now, ease it back to just clear of the
 * arm and stop it there; a car already past the line (rolling
 * through as the arm rose, say) is left to clear. Returns null
 * when no resolution applies.
 */
export function resolveTollBarrier(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const plaza = input.plaza;
  if (!plaza || !Number.isFinite(plaza.s)) return null;
  if (finiteOr(input.barrier, 1) <= 0.55) return null; // arm well up: roll on
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s)) return null;
  const halfBand = 1.2 + Math.max(1, finiteOr(input.vehicleLengthM, 4.6)) / 2;
  const lo = plaza.s - halfBand;
  const hi = plaza.s + halfBand;
  if (s <= lo || s >= hi) return null; // clear of the arm already
  const prevS = finiteOr(input.prevS, NaN);
  let targetS;
  if (Number.isFinite(prevS) && prevS <= lo) targetS = lo;
  else if (Number.isFinite(prevS) && prevS >= hi) return null; // already through
  else if (Number.isFinite(prevS) && prevS > lo && prevS < hi) return null; // let it clear
  else targetS = (s - lo <= hi - s) ? lo : hi; // teleported in: nearer edge out
  const speed = Math.abs(finiteOr(input.speedMps, 0));
  return {
    targetS,
    targetSpeedMps: 0,
    strength: clamp(speed / 25, 0.15, 1),
    plaza,
  };
}
