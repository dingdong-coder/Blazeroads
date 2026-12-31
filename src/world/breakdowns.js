// Blazeroads — broken-down cars (PURE: no three.js, no DOM).
//
// Most of the road's trouble used to be weather on the tarmac; now
// and then the trouble is another driver, stopped on the right-hand
// verge with the bonnet up, hazards blinking and a warning triangle
// set out behind them. Seeded stranded cars appear every couple of
// kilometres — a flat tyre, a dead battery, an overheated engine, an
// empty tank (a drained cell, a cracked manifold offworld) — each
// signed by an amber BROKEN DOWN board on the approach. Ease off to
// the pace the HUD names while you draw level (the triangle is out
// precisely so the stop reads early), and pull to a stop beside them
// in your own lane and sit a moment: jump leads found, a bottle of
// water handed over, a spare fitted — the tracker fires once with a
// grateful wave and the bonnet comes down. Drive straight past and
// they simply watch you go and get on with waiting; there is no
// failing, no score, and still no penalty for rolling past slowly.
// Every assist eases to the passing pace on approach and settles to
// the stop beside the stranded car on its own. Stranded cars never
// sit in a tunnel bore, on a bridge deck, through a village, across
// the rails or on a viewpoint pad.
//
//   breakdownLayout(s0, s1, seed) →
//     [{ id, bucket, sAt, side, recommendedMps, causeIdx, colourIdx,
//        spin }]
//     One possible stranded car per 2300 m bucket (fork of the drive
//     seed, stable per drive), never in the opening bucket, rejected
//     whole where it would sit on kept ground. `side` is always +1:
//     the verge of the lane you drive in.
//   createBreakdownTracker() → {
//     update({ s, lat, seed, dt, halfWidthM, speedMps }) →
//       { breakdown, phase, distanceM, assistActive, recommendedMps,
//         mustWait, stopSpeedMps, event, helpedCount },
//     reset() }
//     Stateful stop choreography: the helped event fires once when
//     the car sits stopped beside the stranded car in the right lane
//     for the dwell; a car driven well past is missed for good.
//     Teleports re-arm the dwell clock without crediting a stop
//     nobody drove to.
//   breakdownLabel(location) → 'BROKEN-DOWN CAR' | 'STRANDED HAULER'
//   breakdownCauseLabel(item, location) → e.g. 'FLAT TYRE'
//   breakdownColourIdx — paint palette index range for the view.

import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { villageLayout } from './villages.js';
import { crossingLayout } from './railCrossings.js';
import { viewpointLayout } from './viewpoints.js';

export const BREAKDOWN_BUCKET_M = 2300;
export const BREAKDOWN_CHANCE = 0.6;               // per-bucket chance of a stranded car
export const BREAKDOWN_HORIZON_M = 420;            // HUD warning horizon
export const BREAKDOWN_ASSIST_M = 170;             // assists ease/settle inside this
export const BREAKDOWN_STOP_WINDOW_M = 11;         // stop within this of the stranded car
export const BREAKDOWN_STOP_MPS = 1.2;             // "stopped" beside them
export const BREAKDOWN_DWELL_S = 0.8;              // must sit still this long to help
export const BREAKDOWN_COLOUR_COUNT = 6;           // paint choices for the view
const MISSED_M = 45;                               // this far past, driven by for good
const BEHIND_M = MISSED_M + 75;                    // …catch a car flashed past at speed

const PACES_MPS = [8.3, 11.1];                     // 30 / 40 km/h passing paces
const CAUSES = ['FLAT TYRE', 'DEAD BATTERY', 'OVERHEATED', 'OUT OF FUEL'];
const OFFWORLD_CAUSES = ['DEAD CELL', 'CRACKED MANIFOLD', 'LOST COOLANT', 'EMPTY TANK'];

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

function crossesKeptGround(s0, s1, seed) {
  const clash = (list) => list.some((r) => r.s0 !== undefined
    ? (r.s0 < s1 && r.s1 > s0)
    : (r.s >= s0 - 20 && r.s <= s1 + 20));
  return clash(tunnelLayout(s0, s1, seed))
    || clash(bridgeLayout(s0, s1, seed))
    || clash(villageLayout(s0, s1, seed))
    || clash(crossingLayout(s0, s1, seed))
    || clash(viewpointLayout(s0, s1, seed));
}

function bucketBreakdown(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch runs under its own steam
  const rng = createRNG(seed).fork(`breakdown:${bucket}`);
  if (rng.next() >= BREAKDOWN_CHANCE) return null;
  const sAt = bucket * BREAKDOWN_BUCKET_M + 300
    + rng.next() * (BREAKDOWN_BUCKET_M - 600);
  if (crossesKeptGround(sAt - 25, sAt + 25, seed)) return null;
  return {
    id: `breakdown-${bucket}`,
    bucket,
    sAt,
    side: 1, // always the right-hand verge: the lane you drive in
    recommendedMps: PACES_MPS[Math.floor(rng.next() * PACES_MPS.length)],
    causeIdx: Math.floor(rng.next() * CAUSES.length),
    colourIdx: Math.floor(rng.next() * BREAKDOWN_COLOUR_COUNT),
    spin: rng.next() * Math.PI * 2, // dressing seed (driver hi-vis tone)
  };
}

/**
 * Stranded cars intersecting [s0, s1]. Returns [] for empty/invalid
 * windows and never throws. Scene-independent.
 */
export function breakdownLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / BREAKDOWN_BUCKET_M));
  const last = Math.floor(s1 / BREAKDOWN_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const car = bucketBreakdown(b, sd);
    if (car && car.sAt >= s0 - 30 && car.sAt <= s1 + 30) out.push(car);
    // The advance board stands sAt-90: keep it in wide windows.
    else if (car && car.sAt - 90 >= s0 - 30 && car.sAt - 90 <= s1 + 30) out.push(car);
  }
  out.sort((a, b) => a.sAt - b.sAt);
  return out;
}

/** Display name for the stranded car under the current biome. */
export function breakdownLabel(location) {
  return location === 'offworld' ? 'STRANDED HAULER' : 'BROKEN-DOWN CAR';
}

/** Why this car stopped, named for the current biome. */
export function breakdownCauseLabel(item, location) {
  const table = location === 'offworld' ? OFFWORLD_CAUSES : CAUSES;
  const idx = item && Number.isFinite(item.causeIdx) ? item.causeIdx : 0;
  return table[Math.abs(Math.floor(idx)) % table.length];
}

const EMPTY = {
  breakdown: null, phase: null, distanceM: Infinity,
  assistActive: false, recommendedMps: null,
  mustWait: false, stopSpeedMps: null, event: null, helpedCount: 0,
};

/**
 * Stop choreography, fed each sim step. One stranded car at a time:
 * the next one ahead (or beside the car). A stop in the right lane
 * within the window, held for the dwell, fires the helped event
 * once; driving well past without stopping misses it for good.
 * Teleports re-arm the dwell clock instead of crediting a stop
 * landed on from elsewhere.
 */
export function createBreakdownTracker() {
  let missed = new Set();
  let helped = new Set();
  let dwellS = 0;
  let dwellId = null;
  let lastS = null;
  let suppressS = null; // s where a teleport landed: no helping there until the car drives off
  let suppressPending = false; // reset(): the next sighting latches suppressS

  const tracker = {
    helpedCount: 0,
    update(input = {}) {
      const base = { ...EMPTY, helpedCount: tracker.helpedCount };
      if (!input || typeof input !== 'object') return base;
      const s = finiteOr(input.s, NaN);
      if (!Number.isFinite(s) || s < 0) return base;
      const seed = finiteOr(input.seed, 0) >>> 0;
      const hw = finiteOr(input.halfWidthM, 3.6);
      const lat = finiteOr(input.lat, 0);
      const dt = clamp(finiteOr(input.dt, 0), 0, 0.5);
      const speed = Math.abs(finiteOr(input.speedMps, 0));
      const stopped = speed <= BREAKDOWN_STOP_MPS;

      // Teleport / reset-to-road: re-arm the dwell clock instead of
      // crediting a stop beside a car nobody drove to.
      let teleported = false;
      if (lastS !== null && Math.abs(s - lastS) > 120) {
        teleported = true;
        dwellS = 0;
        dwellId = null;
        suppressS = s;
      }
      lastS = s;
      if (suppressPending) { suppressS = s; suppressPending = false; }
      if (suppressS !== null && Math.abs(s - suppressS) > 8) suppressS = null;
      const suppressed = suppressS !== null;

      const waiting = breakdownLayout(s - BEHIND_M, s + BREAKDOWN_HORIZON_M, seed)
        .find((c) => !missed.has(c.id) && !helped.has(c.id) && c.sAt >= s - BEHIND_M);
      if (!waiting) {
        dwellS = 0;
        dwellId = null;
        return base;
      }
      const dist = waiting.sAt - s;
      // Driven past without stopping: passed for good.
      if (dist < -MISSED_M) {
        missed.add(waiting.id);
        dwellS = 0;
        dwellId = null;
        return base;
      }
      const beside = Math.abs(dist) <= BREAKDOWN_STOP_WINDOW_M;
      const inOwnLane = lat >= hw * 0.35; // right lane or the verge shoulder
      const parkedBeside = beside && inOwnLane && stopped && !suppressed && !teleported;
      let event = null;
      if (parkedBeside) {
        if (dwellId !== waiting.id) { dwellId = waiting.id; dwellS = 0; }
        dwellS += dt;
        if (dwellS >= BREAKDOWN_DWELL_S) {
          helped.add(waiting.id);
          tracker.helpedCount += 1;
          dwellS = 0;
          dwellId = null;
          event = { kind: 'helped', breakdown: waiting, causeIdx: waiting.causeIdx };
          return {
            breakdown: waiting,
            phase: 'helped',
            distanceM: dist,
            assistActive: false,
            recommendedMps: null,
            mustWait: false,
            stopSpeedMps: null,
            event,
            helpedCount: tracker.helpedCount,
          };
        }
      } else {
        dwellS = 0;
        dwellId = null;
      }
      const approaching = dist > 0 && dist <= BREAKDOWN_ASSIST_M;
      return {
        breakdown: waiting,
        phase: beside ? 'beside' : 'approach',
        distanceM: dist,
        assistActive: approaching,
        recommendedMps: approaching ? waiting.recommendedMps : null,
        mustWait: approaching,
        // Settle to a stop beside the stranded car, like a zebra wait.
        stopSpeedMps: approaching
          ? clamp((dist - 6) * 0.12, 0, waiting.recommendedMps)
          : null,
        event,
        helpedCount: tracker.helpedCount,
      };
    },
    /** Ids of cars already helped this drive (the view lowers their bonnets). */
    helpedIds() { return [...helped]; },
    reset() {
      missed = new Set();
      helped = new Set();
      dwellS = 0;
      dwellId = null;
      lastS = null;
      suppressS = null;
      suppressPending = true; // first sighting after a reset is a landing, not an arrival
      tracker.helpedCount = 0;
    },
  };
  return tracker;
}
