// Blazeroads — a bus that stops (PURE: no three.js, no DOM).
//
// Traffic until now either kept rolling (cars, the emergency unit),
// puttered (tractors, cyclists) or followed whatever was ahead of it —
// nothing ever stopped for a reason of its own. One same-direction
// roster slot is now a bus (a shuttle offworld) working a timetable:
// it cruises at bus pace, brakes gently for the next bus stop on its
// verge, dwells there a few seconds with its door open and hazards
// flashing, then pulls away to the stop after. Everything behind it —
// the traffic queue and the player — reads its brake lamps, follows at
// timetable pace, bunches up while it dwells, and passes wide when it
// can, exactly as it would a tractor that had stopped dead. Honking
// at a moving bus earns the same small lift it earns from a tractor;
// honking at a dwelling bus earns nothing — the doors are open, the
// passengers are getting off, the timetable is the timetable.
//
//   BUS_MIN/MAX_CRUISE_MPS — 11..14 m/s (40..50 km/h).
//   BUS_LENGTH_M / BUS_WIDTH_M — 9.2 m long, 2.5 m wide: the longest,
//     widest thing in the same-direction roster, and every follower,
//     slipstream and bump reads the full length.
//   isBusIndex(i) — the traffic roster slot that becomes the bus.
//   busCruiseMps(u) — cruise pace for a unit draw u in [0,1].
//   busHornCruiseMps(cruise) — the modest pace-up a honked moving bus
//     manages (trafficFollow uses it instead of the car boost).
//   busStopS(k) / busStopIndexAt(s) — the regular stop grid the
//     timetable and the shelter view share (every 850 m of road).
//   isBusStopS(s, seed) / nextBusStopS(s, seed) / busStopLayout(s0,s1,seed)
//     — grid stops that are real places to stop: never in the opening
//     stretch, never inside a tunnel bore, on a bridge deck or through
//     a village (those features own their stretches).
//   dwellForStop(k) — how long the bus sits at stop k (4–8 s,
//     deterministic per stop).
//   busSpeedCapMps(agent) — the timetable's pace cap for one bus right
//     now: cruise far out, a gentle sqrt-braking profile into the next
//     stop, 0 while dwelling. trafficFollow folds it into
//     effectiveCruiseMps for kind 'bus'.
//   stepBusSchedule(agent, dt, seed) — advances one bus's timetable
//     state in place (running → dwell at its stop → running to the
//     next) and returns the agent. Callers run it before the follow
//     step so the cap above already knows about a fresh dwell.
//   resetBusSchedule(agent, seed) — timetable re-armed from the agent's
//     current arclength (spawn/recycle), always running.
//   nearestBusAhead({ s, agents, horizonM? }) →
//     { distanceM, speedMps, dwelling, stopping, stopped } | null —
//     for the HUD chip naming the bus ahead and what it is doing.
//   busLabel(location) — BUS in the hills, SHUTTLE offworld.

import { tunnelLayout } from '../world/tunnels.js';
import { bridgeLayout } from '../world/bridges.js';
import { villageLayout } from '../world/villages.js';

export const BUS_MIN_CRUISE_MPS = 11;
export const BUS_MAX_CRUISE_MPS = 14;
export const BUS_LENGTH_M = 9.2;
export const BUS_WIDTH_M = 2.5;
export const BUS_HORIZON_M = 220;          // HUD "ahead" warning horizon
export const BUS_STOP_SPACING_M = 850;     // one stop every 850 m of road
export const BUS_STOP_OFFSET_M = 425;      // first stop just past the opening
export const BUS_STOP_FIRST_S = 180;       // the opening stretch stays stop-free
export const BUS_BRAKE_MPS2 = 1.6;         // gentle service-brake approach rate
export const BUS_STOPPING_M = 90;          // "stopping for its stop" band
export const BUS_LANE_M = 1.75;            // timetable lane between stops
export const BUS_STOP_LANE_M = 2.35;       // edged toward the shelter at a stop
const BUS_HORN_ADD_MPS = 0.8;
const BUS_HORN_MUL = 1.06;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

/**
 * Roster slot (by traffic agent index) that becomes the bus: 3 in the
 * default nine-agent roster. It is a same-direction slot (every third
 * agent is oncoming), not a tractor (1/6) or cyclist (4/7) slot, so a
 * drive fields one bus, two tractors, two cyclists, two same-direction
 * cars and three oncoming cars from the same nine agents traffic.js
 * already recycles. Callers still guard with their own direction test.
 */
export function isBusIndex(i) {
  return Number.isInteger(i) && i === 3;
}

/** Cruise pace for a bus from a unit draw u in [0, 1]. */
export function busCruiseMps(u) {
  const t = clamp(finiteOr(u, 0.5), 0, 1);
  return BUS_MIN_CRUISE_MPS
    + t * (BUS_MAX_CRUISE_MPS - BUS_MIN_CRUISE_MPS);
}

/**
 * The fastest a honked bus is willing to go: a gentle lift while it is
 * rolling far from its stop, never the car's horn boost. While
 * dwelling (or braking in for the stop) the horn buys nothing at all —
 * see busSpeedCapMps.
 */
export function busHornCruiseMps(cruise) {
  const c = Math.max(0, finiteOr(cruise, 0));
  return Math.min(c + BUS_HORN_ADD_MPS, Math.max(c, c * BUS_HORN_MUL));
}

/** Arclength of grid stop k (k >= 0). */
export function busStopS(k) {
  const idx = Math.max(0, Math.floor(finiteOr(k, 0)));
  return BUS_STOP_OFFSET_M + idx * BUS_STOP_SPACING_M;
}

/** Grid index of the first stop strictly beyond arclength s. */
export function busStopIndexAfter(s) {
  const v = finiteOr(s, 0);
  return Math.max(0, Math.floor((v - BUS_STOP_OFFSET_M) / BUS_STOP_SPACING_M) + 1);
}

/** Grid index whose stop sits at/just-before s (the stop just served). */
export function busStopIndexAt(s) {
  return Math.max(0, busStopIndexAfter(finiteOr(s, 0)) - 1);
}

// Deterministic per-stop dwell 4–8 s (a hash of the grid index, so the
// same stop always dwells the same however often it is revisited).
export function dwellForStop(k) {
  const idx = Math.max(0, Math.floor(finiteOr(k, 0)));
  const h = ((idx + 1) * 2654435761) >>> 0;
  return 4 + 4 * ((h % 1000) / 1000);
}

function inOwnStretch(s, seed) {
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const pad = 26;
  const spans = [
    tunnelLayout(s - pad, s + pad, sd),
    bridgeLayout(s - pad, s + pad, sd),
    villageLayout(s - pad, s + pad, sd),
  ];
  return spans.some((list) => list.some((f) => s >= f.s0 - 20 && s <= f.s1 + 20));
}

/** Is arclength s a usable bus stop (on the grid and clear to stop at)? */
export function isBusStopS(s, seed = 0) {
  const v = finiteOr(s, NaN);
  if (!Number.isFinite(v) || v < BUS_STOP_FIRST_S) return false;
  if (busStopIndexAt(v) < 0 || Math.abs(busStopS(busStopIndexAt(v)) - v) > 0.5) return false;
  return !inOwnStretch(v, seed);
}

/** The next usable stop strictly beyond arclength s (bounded scan). */
export function nextBusStopS(s, seed = 0) {
  let k = busStopIndexAfter(finiteOr(s, 0));
  for (let tries = 0; tries < 24; tries++, k++) {
    const stopS = busStopS(k);
    if (stopS >= BUS_STOP_FIRST_S && !inOwnStretch(stopS, seed)) return stopS;
  }
  return busStopS(k);
}

/**
 * Usable bus stops intersecting [s0, s1]: the timetable stops the
 * shelter view (busStopView.js) builds and props.js keeps clear.
 * Returns [] for empty/invalid windows and never throws.
 */
export function busStopLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const out = [];
  let k = Math.max(0, Math.floor((Math.max(0, s0) - BUS_STOP_OFFSET_M) / BUS_STOP_SPACING_M));
  for (; busStopS(k) <= s1; k++) {
    const s = busStopS(k);
    if (s < s0 || s < BUS_STOP_FIRST_S) continue;
    if (inOwnStretch(s, seed)) continue;
    out.push({ id: `bus-stop-${k}`, index: k, s, s0: s - 6, s1: s + 6, dwellS: dwellForStop(k) });
  }
  return out;
}

/** Distance from the agent to its timetabled stop (Infinity if none). */
export function busDistanceToStopM(a) {
  if (!a || typeof a !== 'object') return Infinity;
  const stopS = finiteOr(a.nextStopS, NaN);
  const s = finiteOr(a.s, NaN);
  if (!Number.isFinite(stopS) || !Number.isFinite(s)) return Infinity;
  return stopS - s;
}

/** Is this bus dwelling at a stop right now? */
export function busDwelling(a) {
  return !!a && (a.busState === 'dwell' || a.busDwelling === true);
}

/** Is this bus braking in for its stop (inside the stopping band)? */
export function busStopping(a) {
  if (!a || busDwelling(a)) return false;
  const d = busDistanceToStopM(a);
  return Number.isFinite(d) && d > 0 && d <= BUS_STOPPING_M;
}

/**
 * The timetable pace cap for one bus right now. Far from the stop (or
 * with no stop timetabled) it is simply its cruise — lifted a notch by
 * a horn while rolling clear. Inside braking distance the cap follows
 * the gentle service-brake profile sqrt(2·a·d) so the bus rolls up to
 * the shelter and stops on it instead of arriving at speed. While
 * dwelling the cap is 0 however loud the horn.
 */
export function busSpeedCapMps(a) {
  if (!a || typeof a !== 'object') return 0;
  const cruise = Math.max(0, finiteOr(a.cruise, finiteOr(a.speed, 0)));
  if (busDwelling(a)) return 0;
  const dist = busDistanceToStopM(a);
  let cap = cruise;
  if (finiteOr(a.hornT, 0) > 0 && !(Number.isFinite(dist) && dist <= BUS_STOPPING_M)) {
    cap = busHornCruiseMps(cruise);
  }
  if (!Number.isFinite(dist)) return cap;
  if (dist <= 0.25) return 0;
  const brakingDist = (cap * cap) / (2 * BUS_BRAKE_MPS2);
  if (dist >= brakingDist + 15) return cap;
  return Math.min(cap, Math.sqrt(2 * BUS_BRAKE_MPS2 * Math.max(0, dist)));
}

// Re-arm the timetable from the agent's current arclength: running
// toward the next usable stop. Used at spawn and on recycle (a bus
// teleported ahead of the player must not dwell at a stale stop).
export function resetBusSchedule(a, seed = 0) {
  if (!a || typeof a !== 'object') return a;
  a.busState = 'running';
  a.busDwelling = false;
  a.dwellT = 0;
  a.nextStopS = nextBusStopS(finiteOr(a.s, 0) + 1, seed);
  return a;
}

/**
 * Advance one bus's timetable by dt seconds (mutates the agent):
 * running → dwell when the bus reaches its timetabled stop (dwell =
 * dwellForStop of that stop) → running again toward the next usable
 * stop. A stop somehow missed by more than 30 m (a queue shove, a
 * recycle the caller forgot) is skipped rather than reversed for.
 * Garbage input never throws and changes nothing.
 */
export function stepBusSchedule(a, dt, seed = 0) {
  if (!a || typeof a !== 'object') return a;
  const step = finiteOr(dt, 0);
  if (!(step > 0)) return a;
  if (!Number.isFinite(a.nextStopS)) resetBusSchedule(a, seed);
  if (busDwelling(a)) {
    a.dwellT = Math.max(0, finiteOr(a.dwellT, 0) - Math.min(step, 0.25));
    if (a.dwellT <= 0) {
      a.busState = 'running';
      a.busDwelling = false;
      a.nextStopS = nextBusStopS(finiteOr(a.nextStopS, finiteOr(a.s, 0)) + 1, seed);
    }
    return a;
  }
  const stopS = finiteOr(a.nextStopS, NaN);
  const s = finiteOr(a.s, NaN);
  if (Number.isFinite(stopS) && Number.isFinite(s)) {
    if (s >= stopS - 0.3) {
      a.busState = 'dwell';
      a.busDwelling = true;
      a.dwellT = dwellForStop(busStopIndexAt(stopS));
    } else if (s > stopS + 30) {
      a.nextStopS = nextBusStopS(stopS + 1, seed);
    }
  }
  return a;
}

/**
 * The bus ahead of `s` inside the horizon (traffic snapshot shape:
 * { s, dir, kind, speed, busState?, busDwelling?, nextStopS? }) — what
 * the HUD names while approaching. A bus just abeam (within 12 m
 * behind the nose) still counts while it dwells, so the chip can name
 * the stop being passed. Oncoming agents and other kinds never count.
 */
export function nearestBusAhead(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s)) return null;
  const horizon = clamp(finiteOr(input.horizonM, BUS_HORIZON_M), 0, 600);
  const agents = Array.isArray(input.agents) ? input.agents : [];
  let best = null;
  for (const a of agents) {
    if (!a || a.kind !== 'bus') continue;
    if (!(finiteOr(a.dir, 1) > 0)) continue;
    const distanceM = finiteOr(a.s, NaN) - s;
    if (!Number.isFinite(distanceM) || distanceM < -12 || distanceM > horizon) continue;
    if (!best || distanceM < best.distanceM) {
      best = {
        distanceM,
        speedMps: Math.max(0, finiteOr(a.speed, 0)),
        dwelling: busDwelling(a),
        stopping: busStopping(a),
        stopped: Math.max(0, finiteOr(a.speed, 0)) < 0.3,
      };
    }
  }
  return best;
}

/** What a bus is called in this biome. */
export function busLabel(location) {
  return location === 'offworld' ? 'SHUTTLE' : 'BUS';
}
