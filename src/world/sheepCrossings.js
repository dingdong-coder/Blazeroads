// Blazeroads — sheep crossings (PURE: no three.js, no DOM).
//
// The verge used to be scenery that only emptied when you approached
// it. Now seeded flocks own whole stretches of it: every couple of
// kilometres a flock gathers on one verge, signed by a SHEEP
// CROSSING board, and as you draw up it ambles across the tarmac in
// a loose file — leader first, lambs strung out behind — taking its
// time the way flocks do. Unlike the deer, which scatter before you
// arrive, sheep are in no hurry: ease off for the pace the HUD names,
// let the file clear the road, and roll on through. A car that comes
// up fast and close still startles the nearest sheep into hurrying
// clear ahead of it (the old wildlife reflex), and a held horn hurries
// the whole file a little — but nobody is ever hit, and still zen
// rules: nothing to fail, `R` still puts the car back on the road.
// Offworld the flock are pale, violet-coated flockbeasts — same
// patience, stranger wool.
//
//   sheepCrossingLayout(s0, s1, seed) →
//     [{ id, bucket, sCross, sMid, fromSide, count,
//        sheep: [{ id, index, dsM, delayS, speedMps, scale, phase,
//                  latOffsetM }] }]
//     One possible crossing per 2300 m bucket (fork of the drive
//     seed, stable per drive), never in the opening bucket, rejected
//     whole where it would cross a bore, a deck, a village or rails.
//     `fromSide` is the verge the flock starts from (-1 left, +1 right).
//   createSheepTracker() → {
//     update({ s, lat?, seed, dt, speedMps, honking?, road?, halfWidthM? })
//       → { crossing, distanceM, crossingDistanceM, mode, sheep,
//           onRoad, crossingActive, mustWait, stopSpeedMps,
//           recommendedMps, assistActive, event },
//     crossingsCompleted, reset() }
//     Stateful choreography: the flock waits on its verge until the
//     car draws inside the trigger band (further out with a horn
//     held), crosses sheep by sheep at each animal's own amble,
//     hurries clear of a car that closes fast, and re-arms if the
//     car backs away. Snapshots are road space: { id, s, lat, heading,
//     state: 'waiting'|'crossing'|'scatter'|'done', scale, phase,
//     moving } with heading from road-forward toward road-right.
//   sheepLabel(location) → 'SHEEP' | 'FLOCKBEASTS'

import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { villageLayout } from './villages.js';
import { crossingLayout } from './railCrossings.js';

export const SHEEP_BUCKET_M = 2300;
export const SHEEP_CHANCE = 0.62;            // per-bucket chance of a crossing
export const SHEEP_MIN_COUNT = 6;
export const SHEEP_MAX_COUNT = 11;
export const SHEEP_TRIGGER_M = 165;          // flock steps out inside this
export const SHEEP_HONK_TRIGGER_M = 260;     // …further out when honked at
export const SHEEP_ASSIST_M = 190;           // assists ease to the pace here
export const SHEEP_RECOMMENDED_MPS = 6.9;    // ≈25 km/h while a file is about
export const SHEEP_STOP_LINE_M = 9;          // assists settle this far short
export const SHEEP_HORIZON_M = 320;          // HUD "ahead" warning horizon
export const SHEEP_CROSS_SPEED_MPS = [0.85, 1.15]; // per-sheep amble band
const SCATTER_RADIUS_M = 42;                 // car this close startles sheep
const SCATTER_FWD_MPS = 3.4;
const SCATTER_LAT_MPS = 3.2;
const HONK_HURRY = 1.35;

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

function bucketCrossing(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch runs through no flocks
  const rng = createRNG(seed).fork(`sheep:${bucket}`);
  if (rng.next() >= SHEEP_CHANCE) return null;
  const sCross = bucket * SHEEP_BUCKET_M + 170 + rng.next() * (SHEEP_BUCKET_M - 340);
  if (crossesKeptGround(sCross - 25, sCross + 25, seed)) return null;
  const fromSide = rng.next() < 0.5 ? -1 : 1;
  const count = SHEEP_MIN_COUNT
    + Math.floor(rng.next() * (SHEEP_MAX_COUNT - SHEEP_MIN_COUNT + 1));
  const sheep = [];
  for (let i = 0; i < count; i++) {
    sheep.push({
      id: `${bucket}:${i}`,
      index: i,
      // A loose file strung along the road around the crossing line.
      dsM: (rng.next() - 0.5) * 11,
      // The leader steps out first; the file straggles after it.
      delayS: i * 0.55 + rng.next() * 0.5,
      speedMps: SHEEP_CROSS_SPEED_MPS[0]
        + rng.next() * (SHEEP_CROSS_SPEED_MPS[1] - SHEEP_CROSS_SPEED_MPS[0]),
      scale: i === count - 1 && rng.next() < 0.4 ? 0.62 + rng.next() * 0.18 : 0.85 + rng.next() * 0.3,
      phase: rng.next() * Math.PI * 2,
      latOffsetM: (i % 3) * 1.3 + rng.next() * 0.7,
    });
  }
  return {
    id: `sheep-${bucket}`,
    bucket,
    sCross, sMid: sCross,
    fromSide,
    count,
    sheep,
  };
}

/**
 * Crossings intersecting [s0, s1]. Returns [] for empty/invalid
 * windows and never throws. The layout is scene-independent.
 */
export function sheepCrossingLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / SHEEP_BUCKET_M));
  const last = Math.floor(s1 / SHEEP_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const c = bucketCrossing(b, sd);
    if (c && c.sCross >= s0 - 30 && c.sCross <= s1 + 30) out.push(c);
  }
  return out;
}

/** Display name for the flock under the current biome. */
export function sheepLabel(location) {
  return location === 'offworld' ? 'FLOCKBEASTS' : 'SHEEP';
}

const EMPTY = {
  crossing: null, distanceM: Infinity, crossingDistanceM: Infinity,
  mode: null, sheep: [], onRoad: 0, crossingActive: false,
  mustWait: false, stopSpeedMps: null, recommendedMps: null,
  assistActive: false, event: null,
};

export function createSheepTracker() {
  const live = new Map(); // id -> runtime crossing
  let lastS = null;
  let holdTrigger = false; // after reset/teleport: wait for real room first
  const tracker = {
    crossingsCompleted: 0,
    lastEvent: null,
    update(input = {}) {
      if (!input || typeof input !== 'object') return { ...EMPTY };
      const s = finiteOr(input.s, NaN);
      if (!Number.isFinite(s) || s < 0) return { ...EMPTY };
      const seed = finiteOr(input.seed, 0) >>> 0;
      const dt = clamp(finiteOr(input.dt, 0), 0, 0.25);
      const speed = Math.abs(finiteOr(input.speedMps, 0));
      const honking = Boolean(input.honking);
      const road = input.road && typeof input.road.widthAt === 'function' ? input.road : null;
      const hwFallback = finiteOr(input.halfWidthM, 3.6);
      const halfWidthAt = (v) => {
        if (road) {
          try {
            const hw = road.widthAt(v);
            if (Number.isFinite(hw) && hw > 0.5) return hw;
          } catch { /* fall through */ }
        }
        return hwFallback > 0.5 ? hwFallback : 3.6;
      };

      // A teleport/reset jumps the car; stale flocks must not follow it,
      // and the flock we land beside must not step out into us.
      if (lastS !== null && Math.abs(s - lastS) > 250) {
        live.clear();
        holdTrigger = true;
      }
      lastS = s;

      for (const c of sheepCrossingLayout(s - 90, s + 420, seed)) {
        if (!live.has(c.id)) {
          const hw = halfWidthAt(c.sCross);
          live.set(c.id, {
            ...c,
            mode: 'waiting',
            elapsedS: 0,
            sheep: c.sheep.map((sh) => ({
              ...sh,
              s: c.sCross + sh.dsM,
              lat: c.fromSide * (hw + 5.5 + sh.latOffsetM),
              homeLat: c.fromSide * (hw + 5.5 + sh.latOffsetM),
              state: 'waiting',
              heading: Math.atan2(-c.fromSide, 0.25),
              latVel: 0, fwdVel: 0,
            })),
          });
        }
      }
      for (const id of [...live.keys()]) {
        if (live.get(id).sCross < s - 140) live.delete(id);
      }

      let event = null;
      const snapshots = [];
      let relevant = null; // { entry, dist, onRoad, ... } nearest inside the horizon
      let anyFarRoom = false;

      for (const entry of live.values()) {
        const dist = entry.sCross - s;
        const hw = halfWidthAt(entry.sCross);
        const targetLat = -entry.fromSide * (hw + 6.5);
        const triggerM = honking ? SHEEP_HONK_TRIGGER_M : SHEEP_TRIGGER_M;
        if (dist > triggerM + 120) anyFarRoom = true;

        if (entry.mode === 'waiting') {
          if (dist < -25) {
            entry.mode = 'done'; // drove past a still-waiting flock
          } else if (!holdTrigger && dist > 0 && dist <= triggerM) {
            entry.mode = 'crossing';
            entry.elapsedS = 0;
            if (!event) event = { kind: 'started', crossing: entry };
          }
        } else if (entry.mode === 'crossing') {
          entry.elapsedS += dt;
          const hurry = honking ? HONK_HURRY : 1;
          let allDone = true;
          for (const sh of entry.sheep) {
            const ds = sh.s - s;
            // Startled: on the tarmac, car closing fast and near —
            // hurry for the nearest edge, running ahead along the road.
            const onTarmac = Math.abs(sh.lat) <= hw + 0.6;
            if (sh.state !== 'scatter' && onTarmac && speed > 4
              && ds > -2 && ds < SCATTER_RADIUS_M) {
              sh.state = 'scatter';
            }
            if (sh.state === 'scatter') {
              const exitSide = sh.lat !== 0 ? Math.sign(sh.lat) : -entry.fromSide;
              sh.latVel = exitSide * SCATTER_LAT_MPS;
              sh.fwdVel = SCATTER_FWD_MPS;
              sh.lat += sh.latVel * dt;
              sh.s += sh.fwdVel * dt;
              sh.heading = Math.atan2(sh.latVel, sh.fwdVel);
              if (Math.abs(sh.lat) > hw + 1.8) {
                const reachedFarSide = Math.sign(sh.lat) === -entry.fromSide;
                sh.state = reachedFarSide ? 'done' : 'waiting';
                sh.latVel = 0; sh.fwdVel = 0;
                if (sh.state === 'waiting') sh.lat = sh.homeLat;
              }
              if (sh.state !== 'done') allDone = false;
            } else if (sh.state === 'crossing' || sh.state === 'waiting') {
              if (entry.elapsedS >= sh.delayS) {
                sh.state = 'crossing';
                sh.latVel = -entry.fromSide * sh.speedMps * hurry;
                sh.fwdVel = 0.12 * sh.speedMps;
                sh.lat += sh.latVel * dt;
                sh.s += sh.fwdVel * dt;
                sh.heading = Math.atan2(sh.latVel, sh.fwdVel);
                const reached = entry.fromSide > 0
                  ? sh.lat <= targetLat : sh.lat >= targetLat;
                if (reached) {
                  sh.lat = targetLat;
                  sh.state = 'done';
                  sh.latVel = 0; sh.fwdVel = 0;
                } else {
                  allDone = false;
                }
              } else {
                sh.state = 'waiting';
                allDone = false;
              }
            }
          }
          if (allDone) {
            entry.mode = 'done';
            tracker.crossingsCompleted += 1;
            if (!event) event = { kind: 'cleared', crossing: entry };
          }
          // Backing away down the road re-arms the flock at its verge.
          if (entry.mode === 'crossing' && dist > triggerM + 160) {
            entry.mode = 'waiting';
            entry.elapsedS = 0;
            for (const sh of entry.sheep) {
              sh.s = entry.sCross + sh.dsM;
              sh.lat = sh.homeLat;
              sh.state = 'waiting';
              sh.latVel = 0; sh.fwdVel = 0;
            }
          }
        }

        let onRoad = 0;
        for (const sh of entry.sheep) {
          if (Math.abs(sh.lat) <= hw + 0.4) onRoad++;
          snapshots.push({
            id: sh.id, crossingId: entry.id, s: sh.s, lat: sh.lat,
            heading: sh.heading, state: sh.state, scale: sh.scale,
            phase: sh.phase, moving: sh.state === 'crossing' || sh.state === 'scatter',
            latVel: sh.latVel, fwdVel: sh.fwdVel,
          });
        }
        if (dist >= -40 && dist <= SHEEP_HORIZON_M) {
          const cand = { entry, dist, onRoad };
          if (!relevant || cand.dist < relevant.dist) relevant = cand;
        }
      }

      if (anyFarRoom) holdTrigger = false;
      if (event) tracker.lastEvent = event;

      if (!relevant) {
        return {
          ...EMPTY, sheep: snapshots, event,
        };
      }
      const { entry, dist, onRoad } = relevant;
      const hw = halfWidthAt(entry.sCross);
      void hw;
      const crossingActive = entry.mode === 'crossing' && onRoad > 0;
      const mustWait = dist > 0 && entry.mode === 'crossing' && onRoad > 0;
      const targetSideDone = entry.mode === 'done';
      return {
        crossing: entry,
        distanceM: Math.max(0, dist),
        crossingDistanceM: dist,
        mode: targetSideDone ? 'done' : entry.mode,
        sheep: snapshots,
        onRoad,
        crossingActive,
        mustWait,
        stopSpeedMps: mustWait
          ? clamp((dist - SHEEP_STOP_LINE_M) * 0.12, 0, SHEEP_RECOMMENDED_MPS)
          : null,
        recommendedMps: dist > 0 && dist <= SHEEP_ASSIST_M && entry.mode !== 'done'
          ? SHEEP_RECOMMENDED_MPS : null,
        assistActive: dist > 0 && dist <= SHEEP_ASSIST_M && entry.mode !== 'done',
        event,
      };
    },
    reset() {
      live.clear();
      lastS = null;
      holdTrigger = true;
      tracker.lastEvent = null;
    },
  };
  return tracker;
}
