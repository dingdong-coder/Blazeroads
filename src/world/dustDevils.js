// Blazeroads — dust devils (PURE: no three.js, no DOM).
//
// Clear, hot days used to be the empty ones: sun overhead, road bare,
// nothing between you and the horizon but bends. Now seeded whirlwinds
// own stretches of verge in that weather: a spinning funnel of dust
// (a pale dust spiral offworld) gathers on one verge, signed by an
// amber DUST DEVIL board, and as you draw up it wanders out across
// the tarmac, leaning into its own spin. Drive through its skirt and
// the vortex shoves the car sideways — a real lateral push through
// the same channel as the crosswind gusts and the ford current — so
// easing to the pace the HUD names and holding your line is a skill,
// not a sign you can ignore. It is weather with an address instead of
// a blanket: it forms in clear summer heat and offworld dust, never
// in rain or snow, never inside a tunnel bore or across a village,
// and still zen rules — nothing to fail, `R` puts you back on the road.
//
//   dustDevilSuitability({ season, timeOfDay, weather, location,
//                          precipitation? }) → 0..1
//     How readily the current scene spins devils up: clear summer
//     middays score a full 1, a cloudy wet scene stays under the
//     threshold, nights barely stir, offworld dust runs steady.
//   dustDevilLayout(s0, s1, seed) →
//     [{ id, bucket, sCross, fromSide, peak, heightM, radiusM,
//        crossSpeedMps, spinDir, spinRateRad, driftMps, phase }]
//     One possible devil per 2100 m bucket (fork of the drive seed),
//     never in the opening bucket, rejected whole where it would
//     cross a bore, a deck, a village or the rails. The layout is
//     scene-independent — suitability decides whether today's air
//     spins one up.
//   createDustDevilTracker() → {
//     update({ s, lat?, seed, dt, season, timeOfDay, weather,
//              location, precipitation?, road?, halfWidthM?,
//              vehicle? })
//       → { devil, devils, distanceM, phase, mode, onRoad,
//           pushStrength, pushAccelMps2, recommendedMps,
//           assistActive, suitability, event },
//     devilsCrossed, reset() }
//     Stateful choreography: the funnel spins on its verge until the
//     car draws inside the trigger band, then crosses the road at its
//     own pace, drifting slowly forward as it goes. Snapshots and the
//     push are road space: the push peaks when the car is inside the
//     skirt and falls off with distance in both axes.
//   devilRecommendedMps(strength) → pace through a devil's neighbourhood.
//   dustDevilLabel(location) → 'DUST DEVIL' | 'DUST SPIRAL' (offworld)

import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { villageLayout } from './villages.js';
import { crossingLayout } from './railCrossings.js';

export const DUST_DEVIL_BUCKET_M = 2100;
export const DUST_DEVIL_CHANCE = 0.62;        // per-bucket chance of a devil
export const DUST_DEVIL_TRIGGER_M = 200;      // funnel steps out inside this
export const DUST_DEVIL_ASSIST_M = 230;       // assists ease to the pace here
export const DUST_DEVIL_HORIZON_M = 420;      // HUD "ahead" warning horizon
export const DUST_DEVIL_MIN_SUITABILITY = 0.15; // below this the air spins none
export const DUST_DEVIL_MAX_PUSH_MPS2 = 1.7;  // sideways shove at the skirt's heart
export const DUST_DEVIL_MIN_HEIGHT_M = 7;
export const DUST_DEVIL_MAX_HEIGHT_M = 12.5;

// How readily each hour spins funnels up: midday heat columns rise
// straight, dawn and dusk lean, night air barely stirs.
const TIME_SPIN = { midday: 1, sunset: 0.75, sunrise: 0.5, night: 0.12 };
// A devil is clear-air weather: cloud caps the column that feeds it.
const WEATHER_SPIN = { clear: 1, cloudy: 0.25 };
// Dry seasons spin; winter's wet, cold air collapses what little forms.
const SEASON_SPIN = { summer: 1, spring: 0.55, autumn: 0.5, winter: 0.15 };
// A bike is blown about by a skirt a coach barely notices.
const VEHICLE_PUSH = { bike: 1.35, coach: 0.8, coupe: 1 };

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

/**
 * How readily the current scene spins dust devils up, 0..1. A clear
 * summer midday scores a full 1; cloud, rain and snow collapse the
 * column; night keeps only a whisper. Offworld dust spirals run at a
 * steady rate in clear air whatever the season painted on the sky.
 * Garbage in → quiet out.
 */
export function dustDevilSuitability(input = {}) {
  if (!input || typeof input !== 'object') return 0;
  const time = TIME_SPIN[input.timeOfDay];
  if (time === undefined) return 0; // no scene, no spin
  const weather = WEATHER_SPIN[input.weather] !== undefined
    ? WEATHER_SPIN[input.weather] : 1;
  if (input.location === 'offworld') {
    if (input.precipitation === 'snow') return 0.05;
    if (input.precipitation === 'rain') return 0.1;
    return clamp(0.75 * time * (weather > 0.5 ? 1 : 0.45), 0, 1);
  }
  const season = SEASON_SPIN[input.season] !== undefined
    ? SEASON_SPIN[input.season] : 0.5;
  let suit = time * weather * season;
  if (input.precipitation === 'rain') suit *= 0.15;
  else if (input.precipitation === 'snow') suit *= 0.05;
  return clamp(suit, 0, 1);
}

/** Pace to aim for near a devil of the given strength (≈49 → ≈32 km/h). */
export function devilRecommendedMps(strength) {
  const k = clamp(finiteOr(strength, 0), 0, 1);
  return 13.5 - k * 4.5;
}

/** Display name for the funnel under the current biome. */
export function dustDevilLabel(location) {
  return location === 'offworld' ? 'DUST SPIRAL' : 'DUST DEVIL';
}

function crossesKeptGround(s0, s1, seed) {
  const clash = (list) => list.some((r) => r.s0 !== undefined
    ? (r.s0 < s1 && r.s1 > s0)
    : (r.s >= s0 - 20 && r.s <= s1 + 20));
  return clash(tunnelLayout(s0, s1, seed))
    || clash(bridgeLayout(s0, s1, seed))
    || clash(villageLayout(s0, s1, seed))
    || clash(crossingLayout(s0, s1, seed));
}

function bucketDevil(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch runs through no funnels
  const rng = createRNG(seed).fork(`dustdevil:${bucket}`);
  if (rng.next() >= DUST_DEVIL_CHANCE) return null;
  const sCross = bucket * DUST_DEVIL_BUCKET_M + 170
    + rng.next() * (DUST_DEVIL_BUCKET_M - 340);
  if (crossesKeptGround(sCross - 25, sCross + 25, seed)) return null;
  return {
    id: `dustdevil-${bucket}`,
    bucket,
    sCross,
    fromSide: rng.next() < 0.5 ? -1 : 1, // verge the funnel starts from
    peak: 0.5 + rng.next() * 0.5,        // 0.5..1, how hard it spins
    heightM: DUST_DEVIL_MIN_HEIGHT_M
      + rng.next() * (DUST_DEVIL_MAX_HEIGHT_M - DUST_DEVIL_MIN_HEIGHT_M),
    radiusM: 1.3 + rng.next() * 1.0,     // skirt radius at the ground
    crossSpeedMps: 1.7 + rng.next() * 1.0,
    spinDir: rng.next() < 0.5 ? -1 : 1,
    spinRateRad: 2.6 + rng.next() * 1.6,
    driftMps: 0.3 + rng.next() * 0.5,    // slow wander along the road
    phase: rng.next() * Math.PI * 2,
  };
}

/**
 * Devils intersecting [s0, s1]. Returns [] for empty/invalid windows and
 * never throws. The layout is scene-independent (the same funnel in
 * every scene — dustDevilSuitability decides whether today's air
 * spins one up, exactly like the hail cells).
 */
export function dustDevilLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / DUST_DEVIL_BUCKET_M));
  const last = Math.floor(s1 / DUST_DEVIL_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const d = bucketDevil(b, sd);
    if (d && d.sCross >= s0 - 30 && d.sCross <= s1 + 30) out.push(d);
  }
  return out;
}

const EMPTY = {
  devil: null, devils: [], distanceM: Infinity, phase: null, mode: null,
  onRoad: false, pushStrength: 0, pushAccelMps2: 0,
  recommendedMps: null, assistActive: false, suitability: 0, event: null,
};

export function createDustDevilTracker() {
  const live = new Map(); // id -> runtime devil
  let lastS = null;
  let holdTrigger = false; // after reset/teleport: wait for real room first
  const tracker = {
    devilsCrossed: 0,
    lastEvent: null,
    update(input = {}) {
      if (!input || typeof input !== 'object') return { ...EMPTY };
      const s = finiteOr(input.s, NaN);
      if (!Number.isFinite(s) || s < 0) return { ...EMPTY };
      const suitability = dustDevilSuitability(input);
      if (suitability < DUST_DEVIL_MIN_SUITABILITY) {
        return { ...EMPTY, suitability };
      }
      const seed = finiteOr(input.seed, 0) >>> 0;
      const dt = clamp(finiteOr(input.dt, 0), 0, 0.25);
      const carLat = finiteOr(input.lat, 0);
      const vehiclePush = VEHICLE_PUSH[input.vehicle] ?? 1;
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

      // A teleport/reset jumps the car; stale funnels must not follow
      // it, and the funnel we land beside must not step out into us.
      if (lastS !== null && Math.abs(s - lastS) > 250) {
        live.clear();
        holdTrigger = true;
      }
      lastS = s;

      for (const d of dustDevilLayout(s - 90, s + 460, seed)) {
        if (!live.has(d.id)) {
          const hw = halfWidthAt(d.sCross);
          live.set(d.id, {
            ...d,
            mode: 'waiting',
            sPos: d.sCross,
            lat: d.fromSide * (hw + 6.5),
            homeLat: d.fromSide * (hw + 6.5),
            rotation: d.phase,
            hitFired: false,
          });
        }
      }
      for (const id of [...live.keys()]) {
        if (live.get(id).sCross < s - 160) live.delete(id);
      }

      let event = null;
      const snapshots = [];
      let relevant = null; // { entry, dist, onRoad } nearest inside the horizon
      let anyFarRoom = false;
      let pushStrength = 0;
      let pushAccelMps2 = 0;

      for (const entry of live.values()) {
        const dist = entry.sCross - s;
        const hw = halfWidthAt(entry.sCross);
        if (dist > DUST_DEVIL_TRIGGER_M + 120) anyFarRoom = true;

        if (entry.mode === 'waiting') {
          entry.rotation += entry.spinDir * entry.spinRateRad * 0.55 * dt;
          if (dist < -25) {
            entry.mode = 'done'; // drove past a still-waiting funnel
          } else if (!holdTrigger && dist > 0 && dist <= DUST_DEVIL_TRIGGER_M) {
            entry.mode = 'crossing';
            if (!event) event = { kind: 'started', devil: entry };
          }
        } else if (entry.mode === 'crossing') {
          entry.rotation += entry.spinDir * entry.spinRateRad * dt;
          entry.lat += -entry.fromSide * entry.crossSpeedMps * dt;
          entry.sPos += entry.driftMps * dt;
          const targetLat = -entry.fromSide * (hw + 6.5);
          const reached = entry.fromSide > 0
            ? entry.lat <= targetLat : entry.lat >= targetLat;
          if (reached) {
            entry.lat = targetLat;
            entry.mode = 'done';
            tracker.devilsCrossed += 1;
            if (!event) event = { kind: 'crossed', devil: entry };
          }
          // Backing away down the road re-gathers the funnel on its verge.
          if (entry.mode === 'crossing' && dist > DUST_DEVIL_TRIGGER_M + 180) {
            entry.mode = 'waiting';
            entry.sPos = entry.sCross;
            entry.lat = entry.homeLat;
            entry.hitFired = false;
          }
        } else { // done: still spinning lazily on the far verge
          entry.rotation += entry.spinDir * entry.spinRateRad * 0.4 * dt;
        }

        snapshots.push({
          id: entry.id, s: entry.sPos, lat: entry.lat, state: entry.mode,
          heightM: entry.heightM, radiusM: entry.radiusM,
          peak: entry.peak, strength: clamp(entry.peak * suitability, 0, 1),
          rotation: entry.rotation, spinDir: entry.spinDir,
          fromSide: entry.fromSide,
        });

        // The skirt's shove: strongest with the car inside the funnel
        // footprint, falling off quadratically in both axes, blowing
        // in the direction the funnel itself is crossing.
        if (entry.mode === 'crossing') {
          const rangeS = entry.radiusM + 7;
          const rangeLat = entry.radiusM + 4.5;
          const fx = (entry.sPos - s) / rangeS;
          const fy = (entry.lat - carLat) / rangeLat;
          if (Math.abs(fx) < 1 && Math.abs(fy) < 1) {
            const st = clamp(entry.peak * suitability
              * (1 - fx * fx) * (1 - fy * fy), 0, 1);
            if (st > pushStrength) {
              pushStrength = st;
              pushAccelMps2 = -entry.fromSide * st * DUST_DEVIL_MAX_PUSH_MPS2
                * vehiclePush;
            }
            if (st > 0.35 && !entry.hitFired) {
              entry.hitFired = true;
              if (!event) event = { kind: 'hit', devil: entry, strength: st };
            }
          }
        }

        if (dist >= -40 && dist <= DUST_DEVIL_HORIZON_M) {
          const cand = {
            entry, dist, onRoad: Math.abs(entry.lat) <= hw + 0.5,
          };
          if (!relevant || cand.dist < relevant.dist) relevant = cand;
        }
      }

      if (anyFarRoom) holdTrigger = false;
      if (event) tracker.lastEvent = event;

      if (!relevant) {
        return {
          ...EMPTY, suitability, devils: snapshots, event,
          pushStrength, pushAccelMps2,
        };
      }
      const { entry, dist, onRoad } = relevant;
      const strength = clamp(entry.peak * suitability, 0, 1);
      const assistActive = dist > 0 && dist <= DUST_DEVIL_ASSIST_M
        && entry.mode !== 'done';
      return {
        devil: entry,
        devils: snapshots,
        distanceM: Math.max(0, dist),
        phase: entry.mode === 'crossing' ? 'crossing' : 'approach',
        mode: entry.mode,
        onRoad,
        pushStrength,
        pushAccelMps2,
        recommendedMps: assistActive ? devilRecommendedMps(strength) : null,
        assistActive,
        suitability,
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
