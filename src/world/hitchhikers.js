// Blazeroads — hitchhikers (PURE: no three.js, no DOM).
//
// An endless road used to be only yours. Now a seeded traveller waits
// on the right-hand verge every couple of kilometres — pack on their
// back, thumb out (a glowing wrist-band offworld) — heading for the
// next village, viewpoint or landmark down the road. Ease to a stop
// beside them, in your own lane, and they climb in: the HUD then
// carries their destination and the kilometres still to ride, and
// pulling to a stop there lets them out with a wave. Pass them by and
// they simply watch you go and wait for the next car; nothing to fail,
// no score — just a passenger to carry a stretch of the drive, and a
// reason to stop somewhere beyond the next bend rather than only
// driving through. Motorbikes carry nobody, so no rider ever waits
// for one. Every assist eases to their crawl pace on approach and
// settles to a stop beside them (and again at the destination) on its
// own, exactly as it waits at a zebra.
//
//   hitchhikerLayout(s0, s1, seed) →
//     [{ id, bucket, s, sMid, side, latM, name, offworldName,
//        destS, destName, destOffworldName, destKind, rideM,
//        coatTone, skinTone, scale }]
//     One possible traveller per 2400 m bucket (fork of the drive
//     seed, stable per drive), never in the opening bucket, never in
//     a tunnel bore, on a bridge deck, through a village, across the
//     rails, or on a viewpoint pad. `side` is always +1: the verge of
//     the lane you drive in. The destination is the earliest village,
//     viewpoint or landmark at least HITCHHIKER_MIN_RIDE_M ahead,
//     falling back to a named roadside stretch a ride-length on.
//   createHitchhikerTracker() → {
//     update({ s, lat, seed, dt, halfWidthM, speedMps, biome?,
//              allowPickup? }) → { rider, phase, distanceM,
//       destinationDistanceM, aboard, assistActive, recommendedMps,
//       mustWait, stopSpeedMps, event, ridesCompleted },
//     reset() }
//     Stateful ride choreography: a waiting rider's pickup fires once
//     when the car sits stopped beside them in the right lane; a
//     passed rider is missed (and never picked up backwards); while
//     aboard, the drop-off fires once when the car stops in the
//     destination window. Teleports re-arm the dwell clocks without
//     crediting a pickup or a drop-off nobody drove to.
//   hitchhikerLabel(location) → 'HITCHHIKER' | 'STRANDED TRAVELLER'

import { createRNG } from './rng.js';
import { placeNameFor } from './journey.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { villageLayout, villageName } from './villages.js';
import { crossingLayout } from './railCrossings.js';
import { viewpointLayout } from './viewpoints.js';
import { landmarkLayout, landmarkName } from './landmarks.js';

export const HITCHHIKER_BUCKET_M = 2400;
export const HITCHHIKER_CHANCE = 0.7;            // per-bucket chance of a traveller
export const HITCHHIKER_HORIZON_M = 420;         // HUD "ahead" warning horizon
export const HITCHHIKER_ASSIST_M = 170;          // assists ease/settle inside this
export const HITCHHIKER_RECOMMENDED_MPS = 5.8;   // ≈21 km/h crawl past a waiting thumb
export const HITCHHIKER_MIN_RIDE_M = 1300;       // shortest carry to a destination
export const HITCHHIKER_SEARCH_M = 3400;         // …look this far for a named place
export const HITCHHIKER_PICKUP_WINDOW_M = 11;    // stop within this of their thumb
export const HITCHHIKER_STOP_MPS = 1.2;          // "stopped" beside them
export const HITCHHIKER_DWELL_S = 0.6;           // must sit still this long to board/alight
export const HITCHHIKER_VERGE_M = 1.8;           // where they stand past the edge line
const DROP_BEFORE_M = 25;                        // drop-off window opens this early
const DROP_AFTER_M = 120;                        // …and stays open this far past
const MISSED_M = 45;                             // this far past the thumb, passed by

const NAMES = ['Mara', 'Jonah', 'Priya', 'Tomas', 'Wren', 'Ellis', 'Sana', 'Bram', 'Odette', 'Femi'];
const OFFWORLD_NAMES = ['Vex', 'Ilia', 'Nox', 'Quel', 'Sarn', 'Tiva', 'Orr', 'Ysol'];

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

// The earliest named place at least HITCHHIKER_MIN_RIDE_M past `s`
// (village, viewpoint pad or landmark), or null when the road ahead
// offers none inside the search window.
function pickDestination(s, seed, rng) {
  const lo = s + HITCHHIKER_MIN_RIDE_M;
  const hi = s + HITCHHIKER_SEARCH_M;
  const places = [];
  for (const v of villageLayout(lo, hi, seed)) {
    places.push({
      sMid: v.sMid, kind: 'village',
      name: villageName(v, 'hills'), offworldName: villageName(v, 'offworld'),
    });
  }
  const offworldViewpoints = new Map(
    viewpointLayout(lo, hi, seed, 'offworld').map((v) => [v.id, v.name]));
  for (const vp of viewpointLayout(lo, hi, seed, 'hills')) {
    places.push({
      sMid: vp.sMid, kind: 'viewpoint',
      name: vp.name, offworldName: offworldViewpoints.get(vp.id) || vp.name,
    });
  }
  for (const lm of landmarkLayout(lo, hi, seed)) {
    places.push({
      sMid: lm.sMid, kind: 'landmark',
      name: landmarkName(lm, 'hills'), offworldName: landmarkName(lm, 'offworld'),
    });
  }
  places.sort((a, b) => a.sMid - b.sMid);
  const first = places.find((p) => p.sMid >= lo);
  if (first) return first;
  const rideM = 1600 + rng.next() * 1000; // 1.6–2.6 km to a roadside stretch
  const destS = s + rideM;
  const idx = Math.floor(destS / 1000);
  return {
    sMid: destS, kind: 'roadside',
    name: placeNameFor(idx, seed, 'hills'),
    offworldName: placeNameFor(idx, seed, 'offworld'),
  };
}

function bucketRider(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch runs through no thumbs
  const rng = createRNG(seed).fork(`hitchhiker:${bucket}`);
  if (rng.next() >= HITCHHIKER_CHANCE) return null;
  const s = bucket * HITCHHIKER_BUCKET_M + 300
    + rng.next() * (HITCHHIKER_BUCKET_M - 600);
  if (crossesKeptGround(s - 25, s + 25, seed)) return null;
  const dest = pickDestination(s, seed, rng);
  return {
    id: `hitch-${bucket}`,
    bucket,
    s, sMid: s,
    side: 1, // always the right-hand verge: the lane you drive in
    latM: HITCHHIKER_VERGE_M, // past the edge line (added to half-width in view/tracker)
    name: NAMES[rng.int(NAMES.length)],
    offworldName: OFFWORLD_NAMES[rng.int(OFFWORLD_NAMES.length)],
    destS: dest.sMid,
    destName: dest.name,
    destOffworldName: dest.offworldName,
    destKind: dest.kind,
    rideM: dest.sMid - s,
    coatTone: rng.next(),
    skinTone: rng.next(),
    scale: 0.94 + rng.next() * 0.12,
  };
}

/**
 * Travellers waiting inside [s0, s1]. Returns [] for empty/invalid
 * windows and never throws. Scene-independent.
 */
export function hitchhikerLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / HITCHHIKER_BUCKET_M));
  const last = Math.floor(s1 / HITCHHIKER_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const r = bucketRider(b, sd);
    if (r && r.s >= s0 - 30 && r.s <= s1 + 30) out.push(r);
  }
  return out;
}

/** Display name for the thumb on the verge under the current biome. */
export function hitchhikerLabel(location) {
  return location === 'offworld' ? 'STRANDED TRAVELLER' : 'HITCHHIKER';
}

/** Display name for a traveller (or their destination) in this biome. */
export function riderName(rider, location) {
  if (!rider) return 'TRAVELLER';
  if (location === 'offworld') return rider.offworldName || rider.name || 'TRAVELLER';
  return rider.name || 'TRAVELLER';
}

/** Destination display name for a traveller in this biome. */
export function destinationName(rider, location) {
  if (!rider) return 'PLACE';
  if (location === 'offworld') return rider.destOffworldName || rider.destName || 'PLACE';
  return rider.destName || 'PLACE';
}

const EMPTY = {
  rider: null, phase: null, distanceM: Infinity,
  destinationDistanceM: Infinity, aboard: false,
  assistActive: false, recommendedMps: null,
  mustWait: false, stopSpeedMps: null, event: null,
  ridesCompleted: 0,
};

/**
 * Ride choreography, fed each sim step. One traveller at a time: the
 * next waiting rider ahead (or beside the car), then that same rider
 * aboard until the destination stop. A rider driven past without a
 * stop is missed for good; backing away re-arms nothing — thumbs are
 * patient, but a car that has passed has passed. `allowPickup: false`
 * (a motorbike) means nobody ever waits for the car.
 */
export function createHitchhikerTracker() {
  let aboard = null;        // rider object currently in the car
  let aboardSeed = null;
  let missed = new Set();   // rider ids driven past this drive
  let done = new Set();     // rider ids already carried
  let dwellS = 0;
  let dwellKind = null;     // 'pickup' | 'dropoff'
  let lastS = null;
  let suppressS = null; // s where a teleport landed: no boarding there until the car drives off
  let suppressPending = false; // reset(): the next sighting latches suppressS

  const tracker = {
    ridesCompleted: 0,
    update(input = {}) {
      const base = { ...EMPTY, ridesCompleted: tracker.ridesCompleted };
      if (!input || typeof input !== 'object') return base;
      const s = finiteOr(input.s, NaN);
      if (!Number.isFinite(s) || s < 0) return base;
      const seed = finiteOr(input.seed, 0) >>> 0;
      const hw = finiteOr(input.halfWidthM, 3.6);
      const lat = finiteOr(input.lat, 0);
      const dt = clamp(finiteOr(input.dt, 0), 0, 0.5);
      const speed = Math.abs(finiteOr(input.speedMps, 0));
      const stopped = speed <= HITCHHIKER_STOP_MPS;
      const allowPickup = input.allowPickup !== false;

      // Teleport / reset-to-road: re-arm the dwell clock instead of
      // crediting a pickup or drop-off landed on from elsewhere.
      let teleported = false;
      if (lastS !== null && Math.abs(s - lastS) > 120) {
        teleported = true;
        dwellS = 0;
        dwellKind = null;
        suppressS = s;
      }
      lastS = s;
      if (suppressPending) { suppressS = s; suppressPending = false; }
      if (suppressS !== null && Math.abs(s - suppressS) > 8) suppressS = null;
      const suppressed = suppressS !== null;
      if (aboard && aboardSeed !== null && aboardSeed !== seed) {
        aboard = null;
        dwellS = 0;
        dwellKind = null;
      }

      let event = null;

      // --- riding: watch for the destination stop -------------------
      if (aboard) {
        aboardSeed = seed;
        const destDist = aboard.destS - s;
        const inWindow = destDist <= DROP_BEFORE_M && destDist >= -DROP_AFTER_M;
        const parked = inWindow && stopped && !suppressed;
        if (parked) {
          if (dwellKind !== 'dropoff') { dwellKind = 'dropoff'; dwellS = 0; }
          dwellS += dt;
          if (dwellS >= HITCHHIKER_DWELL_S) {
            const rider = aboard;
            done.add(rider.id);
            aboard = null;
            dwellS = 0;
            dwellKind = null;
            tracker.ridesCompleted += 1;
            event = { kind: 'dropped-off', rider, rideM: rider.rideM };
          }
        } else {
          dwellS = 0;
          dwellKind = null;
        }
        if (aboard) {
          const nearDest = destDist > 0 && destDist <= HITCHHIKER_ASSIST_M;
          return {
            rider: aboard,
            phase: inWindow ? 'dropoff-window' : 'aboard',
            distanceM: aboard.s - s,
            destinationDistanceM: destDist,
            aboard: true,
            assistActive: nearDest,
            recommendedMps: nearDest ? HITCHHIKER_RECOMMENDED_MPS : null,
            mustWait: nearDest,
            stopSpeedMps: nearDest
              ? clamp((destDist - 6) * 0.12, 0, HITCHHIKER_RECOMMENDED_MPS)
              : null,
            event,
            ridesCompleted: tracker.ridesCompleted,
          };
        }
        // just dropped off — fall through and report the next thumb
      }

      // --- waiting: the next traveller ahead or beside --------------
      const behindM = MISSED_M + 75; // wide enough to catch a thumb flashed past at speed
      const waiting = allowPickup
        ? hitchhikerLayout(s - behindM, s + HITCHHIKER_HORIZON_M, seed)
          .find((r) => !missed.has(r.id) && !done.has(r.id) && r.s >= s - behindM)
        : null;
      if (!waiting) {
        dwellS = 0;
        dwellKind = null;
        return { ...base, event, ridesCompleted: tracker.ridesCompleted };
      }
      const dist = waiting.s - s;
      // Driven past the thumb without stopping: passed for good.
      if (dist < -MISSED_M) {
        missed.add(waiting.id);
        return { ...base, event, ridesCompleted: tracker.ridesCompleted };
      }
      const beside = Math.abs(dist) <= HITCHHIKER_PICKUP_WINDOW_M;
      const inOwnLane = lat >= hw * 0.35; // right lane or the verge shoulder
      const parkedBeside = beside && inOwnLane && stopped && !suppressed && !teleported;
      if (parkedBeside) {
        if (dwellKind !== 'pickup') { dwellKind = 'pickup'; dwellS = 0; }
        dwellS += dt;
        if (dwellS >= HITCHHIKER_DWELL_S) {
          aboard = waiting;
          aboardSeed = seed;
          dwellS = 0;
          dwellKind = null;
          event = { kind: 'picked-up', rider: waiting, rideM: waiting.rideM };
          return {
            rider: waiting,
            phase: 'aboard',
            distanceM: dist,
            destinationDistanceM: waiting.destS - s,
            aboard: true,
            assistActive: false,
            recommendedMps: null,
            mustWait: false,
            stopSpeedMps: null,
            event,
            ridesCompleted: tracker.ridesCompleted,
          };
        }
      } else {
        dwellS = 0;
        dwellKind = null;
      }
      const approaching = dist > 0 && dist <= HITCHHIKER_ASSIST_M;
      return {
        rider: waiting,
        phase: beside ? 'beside' : 'approach',
        distanceM: dist,
        destinationDistanceM: waiting.destS - s,
        aboard: false,
        assistActive: approaching,
        recommendedMps: approaching ? HITCHHIKER_RECOMMENDED_MPS : null,
        mustWait: approaching,
        // Settle to a stop beside the thumb, like a zebra wait.
        stopSpeedMps: approaching
          ? clamp((dist - 6) * 0.12, 0, HITCHHIKER_RECOMMENDED_MPS)
          : null,
        event,
        ridesCompleted: tracker.ridesCompleted,
      };
    },
    reset() {
      aboard = null;
      aboardSeed = null;
      missed = new Set();
      done = new Set();
      dwellS = 0;
      dwellKind = null;
      lastS = null;
      suppressS = null;
      suppressPending = true; // first sighting after a reset is a landing, not an arrival
      tracker.ridesCompleted = 0;
    },
  };
  return tracker;
}
