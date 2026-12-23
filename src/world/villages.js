// Blazeroads — roadside villages (PURE: no three.js, no DOM).
//
// An endless rural road used to pass houses one at a time without ever
// being a place. Now seeded villages settle on stretches of it every
// few kilometres: a named stretch (280–430 m) with a signed 30 km/h
// pace, houses lining both verges, a bus shelter and street lamps, and
// a zebra crossing at its heart with flashing beacons. Two pedestrians
// wait at the kerb there; as you draw up to the crossing they step out
// and cross in front of you — ease off for the signed pace, let them
// clear the road, and roll on through the village. The HUD names the
// village ahead and its pace while approaching, and calls
// PEDESTRIANS CROSSING while they are on the tarmac; full Autodrive,
// Autosteer and cruise hold 30 km/h through the village on their own
// and settle at the crossing line while anyone is on the road. Still
// zen rules: nothing to fail, no score — a fast driver simply finds
// the pedestrians politely waiting at the kerb again until the road
// ahead of the crossing is calm enough to step out into.
//
//   villageLayout(s0, s1, seed) →
//     [{ id, bucket, s0, s1, sMid, lengthM, crossingS, name,
//        offworldName, limitKmh, limitMps, pedFromSide, pedOffsetsS,
//        houses: [{ dsM, side, latM, tone, roofTone, scale }] }]
//     Per 2600 m bucket (fork of the drive seed, stable per drive and
//     scene-independent), at most one village, never in the first
//     bucket, never over a tunnel bore, bridge deck or level crossing.
//   computeVillage({ s, seed, halfWidthM?, pedestrians? }) →
//     { village, phase: 'approach'|'inside'|null, inside, approaching,
//       distanceM, crossingDistanceM, exitDistanceM, progress,
//       recommendedMps, assistActive, pedestrians, pedOnRoad,
//       pedCrossing, mustWait, stopSpeedMps }
//     Stateless per-frame query. `pedestrians` (from the tracker) are
//     [{ latM, crossing, moving }]; without them, the picture assumes
//     both pedestrians waiting at the kerb they start from.
//   villageName(village, location) → display name for the biome.
//   createVillageTracker() →
//     { update({ s, seed, dt, halfWidthM, speedMps }) → result…,
//       villagesEntered, reset() }
//     Stateful pedestrian-crossing choreography: the pair step out
//     once per approach (when the car draws within
//     VILLAGE_CROSSING_TRIGGER_M of the zebra), hold at the kerb while
//     the car is well over the signed pace close in, hurry a little
//     once committed, and reset for the next visit once the car has
//     backed away or a teleport/ reset lands it elsewhere. `reset()`
//     re-arms silently: landing by the crossing must not make anyone
//     step out into you.

import { createRNG } from './rng.js';
import { placeNameFor } from './journey.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { crossingLayout } from './railCrossings.js';

export const VILLAGE_BUCKET_M = 2600;
export const VILLAGE_CHANCE = 0.55;           // per-bucket chance of a village
export const VILLAGE_MIN_LEN_M = 280;
export const VILLAGE_MAX_LEN_M = 430;
export const VILLAGE_APPROACH_M = 500;        // HUD warning horizon
export const VILLAGE_ASSIST_M = 280;          // assists ease to the pace here
export const VILLAGE_LIMIT_KMH = 30;
export const VILLAGE_LIMIT_MPS = VILLAGE_LIMIT_KMH / 3.6;
export const VILLAGE_CROSSING_TRIGGER_M = 95; // pedestrians step out inside this
export const VILLAGE_STOP_LINE_M = 7;         // stop this far before the zebra
export const VILLAGE_PED_KERB_M = 2.0;        // waiting spot past the edge line
export const VILLAGE_PED_WALK_MPS = 1.45;
export const VILLAGE_PED_COUNT = 2;
export const VILLAGE_HOUSE_MIN_LAT_M = 9.5;
export const VILLAGE_HOUSE_MAX_LAT_M = 14;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

function bucketVillage(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch stays uninterrupted
  const rng = createRNG(seed).fork(`village:${bucket}`);
  if (rng.next() >= VILLAGE_CHANCE) return null;
  const lengthM = VILLAGE_MIN_LEN_M
    + rng.next() * (VILLAGE_MAX_LEN_M - VILLAGE_MIN_LEN_M);
  // Offset keeps the village inside its bucket with ≥400 m clear of both
  // neighbours, so villages in adjacent buckets can never overlap.
  const maxOff = VILLAGE_BUCKET_M - 800 - lengthM;
  const s0 = bucket * VILLAGE_BUCKET_M + 400 + rng.next() * Math.max(0, maxOff);
  const s1 = s0 + lengthM;
  // A village needs solid ground and a road of its own: never in a
  // tunnel bore, on a bridge deck, or across a level crossing.
  const clash = tunnelLayout(s0 - 140, s1 + 140, seed)
      .some((t) => t.s1 >= s0 - 40 && t.s0 <= s1 + 40)
    || bridgeLayout(s0 - 140, s1 + 140, seed)
      .some((b) => b.s1 >= s0 - 40 && b.s0 <= s1 + 40)
    || crossingLayout(s0 - 140, s1 + 140, seed)
      .some((c) => c.s >= s0 - 60 && c.s <= s1 + 60);
  if (clash) return null;
  const crossingS = s0 + lengthM / 2 + (rng.next() * 2 - 1) * 40;
  // Houses line both verges along the stretch, spaced so no two crowd
  // the zebra or each other on the same side.
  const houses = [];
  const count = 7 + rng.int(5); // 7–11 houses
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const dsM = 24 + (i / count) * (lengthM - 48) + (rng.next() * 2 - 1) * 7;
    houses.push({
      dsM: clamp(dsM, 16, lengthM - 16),
      side,
      latM: VILLAGE_HOUSE_MIN_LAT_M
        + rng.next() * (VILLAGE_HOUSE_MAX_LAT_M - VILLAGE_HOUSE_MIN_LAT_M),
      tone: rng.next(),
      roofTone: rng.next(),
      scale: 0.85 + rng.next() * 0.4,
    });
  }
  houses.sort((a, b) => a.dsM - b.dsM);
  return {
    id: `vil-${bucket}`,
    bucket,
    s0, s1, sMid: s0 + lengthM / 2, lengthM,
    crossingS,
    name: placeNameFor(bucket, seed, 'hills'),
    offworldName: placeNameFor(bucket, seed, 'offworld'),
    limitKmh: VILLAGE_LIMIT_KMH,
    limitMps: VILLAGE_LIMIT_MPS,
    pedFromSide: rng.next() < 0.5 ? -1 : 1, // kerb the pair starts from
    pedOffsetsS: [0, 1.1 + rng.next() * 0.9],
    houses,
  };
}

/**
 * Villages intersecting [s0, s1]. Returns [] for empty/invalid windows,
 * never throws. The layout is scene-independent.
 */
export function villageLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / VILLAGE_BUCKET_M));
  const last = Math.floor(s1 / VILLAGE_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const v = bucketVillage(b, sd);
    if (v && v.s1 >= s0 && v.s0 <= s1) out.push(v);
  }
  return out;
}

// The village holding s, if any (layout window of ±1 m around the car).
export function villageAt(s, seed = 0) {
  if (!Number.isFinite(s)) return null;
  return villageLayout(Math.max(0, s - 1), s + 1, seed)[0] || null;
}

// Pedestrians waiting at their start kerb (the stateless default).
export function waitingPedestrians(village, halfWidthM) {
  const hw = finiteOr(halfWidthM, 3.6);
  const lat = (village?.pedFromSide ?? 1) * (hw + VILLAGE_PED_KERB_M);
  return Array.from({ length: VILLAGE_PED_COUNT }, () => ({
    latM: lat, crossing: false, moving: false,
  }));
}

const EMPTY = {
  village: null, phase: null, inside: false, approaching: false,
  distanceM: Infinity, crossingDistanceM: Infinity, exitDistanceM: Infinity,
  progress: 0, recommendedMps: null, assistActive: false,
  pedestrians: [], pedOnRoad: false, pedCrossing: false,
  mustWait: false, stopSpeedMps: null,
};

/**
 * The village picture at road position `s` on this seed. Pure and
 * stateless: safe to call per sim step, garbage in → quiet out.
 * `recommendedMps` is the signed pace, already known while
 * approaching inside VILLAGE_ASSIST_M so an assist can ease toward it
 * before the entry board. Pedestrian state comes from the caller
 * (createVillageTracker); without it, both wait at the kerb.
 */
export function computeVillage(input = {}) {
  if (!input || typeof input !== 'object') return { ...EMPTY };
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s) || s < 0) return { ...EMPTY };
  const seed = finiteOr(input.seed, 0) >>> 0;
  const hw = finiteOr(input.halfWidthM, 3.6);

  const current = villageAt(s, seed);
  let village = current;
  let distanceM = 0;
  if (!current) {
    const ahead = villageLayout(s, s + VILLAGE_APPROACH_M, seed)
      .find((v) => v.s0 > s);
    if (!ahead) return { ...EMPTY };
    village = ahead;
    distanceM = ahead.s0 - s;
  }
  const inside = Boolean(current);

  const peds = Array.isArray(input.pedestrians) && input.pedestrians.length
    ? input.pedestrians.map((p) => ({
      latM: finiteOr(p?.latM, NaN),
      crossing: Boolean(p?.crossing),
      moving: Boolean(p?.moving),
    })).filter((p) => Number.isFinite(p.latM))
    : waitingPedestrians(village, hw);
  const pedOnRoad = peds.some((p) => Math.abs(p.latM) <= hw + 0.4);
  const pedCrossing = peds.some((p) => p.crossing);
  const crossingDistanceM = village.crossingS - s;
  const aheadOfCrossing = crossingDistanceM > 0;
  const mustWait = Boolean(aheadOfCrossing && pedCrossing);
  // Same settle-at-the-line pace as a closed level crossing: full
  // signed pace far out, easing to a standstill at the stop line.
  const stopSpeedMps = mustWait
    ? clamp((crossingDistanceM - VILLAGE_STOP_LINE_M) * 0.14, 0, village.limitMps)
    : null;

  const progress = inside && village.lengthM > 0
    ? clamp((s - village.s0) / village.lengthM, 0, 1) : 0;

  return {
    village,
    phase: inside ? 'inside' : 'approach',
    inside,
    approaching: !inside,
    distanceM,
    crossingDistanceM,
    exitDistanceM: inside ? Math.max(0, village.s1 - s) : Infinity,
    progress,
    recommendedMps: village.limitMps,
    assistActive: inside || distanceM <= VILLAGE_ASSIST_M,
    pedestrians: peds,
    pedOnRoad,
    pedCrossing,
    mustWait,
    stopSpeedMps,
  };
}

/** Display name for a village under the current biome. */
export function villageName(village, location) {
  if (!village) return 'VILLAGE';
  if (location === 'offworld' && village.offworldName) return village.offworldName;
  return village.name || 'VILLAGE';
}

// Lateral positions for the crossing pair at elapsed crossing time.
function pedLatsAt(village, halfWidthM, elapsedS) {
  const hw = finiteOr(halfWidthM, 3.6);
  const from = (village.pedFromSide ?? 1) * (hw + VILLAGE_PED_KERB_M);
  const to = -from;
  const duration = Math.abs(to - from) / VILLAGE_PED_WALK_MPS;
  const offsets = Array.isArray(village.pedOffsetsS) && village.pedOffsetsS.length >= VILLAGE_PED_COUNT
    ? village.pedOffsetsS : [0, 1.4];
  return offsets.slice(0, VILLAGE_PED_COUNT).map((delay) => {
    const p = duration > 0 ? clamp((elapsedS - delay) / duration, 0, 1) : 1;
    return {
      latM: from + (to - from) * p,
      crossing: elapsedS >= 0 && p < 1,
      moving: p > 0 && p < 1,
      progress: p,
    };
  });
}

/**
 * Pedestrian-crossing choreography, fed each sim step. The pair step
 * out once per approach, when the car first draws within the trigger
 * distance of the zebra; a car barrelling in well over the signed
 * pace holds them at the kerb until it has eased (or gone), and once
 * committed they hurry a little. Backing away down the road, passing
 * well beyond the crossing, or a teleport re-arms the pair for the
 * next approach. `reset()` re-arms silently after a reset.
 */
export function createVillageTracker() {
  let activeId = null;
  let mode = 'waiting'; // 'waiting' | 'crossing' | 'done'
  let crossElapsedS = 0;
  let enteredId = null;
  let suppressEnter = false; // set by reset(): first sighting is a landing
  let lastS = null;
  const tracker = {
    villagesEntered: 0,
    lastEvent: null,
    update(input = {}) {
      const quiet = { ...EMPTY, pedestrians: [] };
      if (!input || typeof input !== 'object') return quiet;
      const s = finiteOr(input.s, NaN);
      if (!Number.isFinite(s) || s < 0) return quiet;
      const seed = finiteOr(input.seed, 0) >>> 0;
      const hw = finiteOr(input.halfWidthM, 3.6);
      const dt = clamp(finiteOr(input.dt, 0), 0, 0.5);
      const speed = Math.abs(finiteOr(input.speedMps, 0));

      // Teleport / reset-to-road: re-arm the kerb and do not credit an
      // entry for landing inside a village we never drove into.
      if (lastS !== null && Math.abs(s - lastS) > 120) {
        mode = 'waiting';
        crossElapsedS = 0;
        suppressEnter = true;
        enteredId = null;
      }
      lastS = s;

      const base = computeVillage({ s, seed, halfWidthM: hw });
      const village = base.village;
      if (!village) {
        activeId = null;
        enteredId = null;
        mode = 'waiting';
        crossElapsedS = 0;
        return base;
      }
      if (activeId !== village.id) {
        activeId = village.id;
        mode = 'waiting';
        crossElapsedS = 0;
      }

      // Re-arm when the car gives the crossing real room again.
      if (mode !== 'waiting' && base.crossingDistanceM > VILLAGE_CROSSING_TRIGGER_M + 120) {
        mode = 'waiting';
        crossElapsedS = 0;
      }

      let pedestrians;
      if (mode === 'crossing') {
        const now = pedLatsAt(village, hw, crossElapsedS);
        const onRoadNow = now.some((p) => Math.abs(p.latM) <= hw + 0.4);
        const speedingIn = speed > village.limitMps * 1.45
          && base.crossingDistanceM > 0 && base.crossingDistanceM < 32;
        if (speedingIn && !onRoadNow) {
          // Hold at the kerb: nobody steps out in front of a car that
          // is not slowing for the village pace.
        } else {
          crossElapsedS += dt * (onRoadNow ? 1.3 : 1);
        }
        pedestrians = pedLatsAt(village, hw, crossElapsedS);
        if (pedestrians.every((p) => p.progress >= 1)) mode = 'done';
      } else if (mode === 'done') {
        pedestrians = pedLatsAt(village, hw, Infinity);
      } else {
        pedestrians = waitingPedestrians(village, hw);
        // Step out once per approach: inside the trigger band, still
        // ahead of the zebra, and not a suppressed teleport landing.
        if (!suppressEnter && base.crossingDistanceM > 0
          && base.crossingDistanceM <= VILLAGE_CROSSING_TRIGGER_M) {
          mode = 'crossing';
          crossElapsedS = 0;
          pedestrians = pedLatsAt(village, hw, 0)
            .map((p) => ({ latM: p.latM, crossing: true, moving: p.moving }));
        }
      }
      if (base.crossingDistanceM < -30) mode = 'done';

      const result = computeVillage({
        s, seed, halfWidthM: hw,
        pedestrians: pedestrians.map((p) => ({
          latM: p.latM, crossing: p.crossing, moving: p.moving,
        })),
      });

      let event = null;
      if (result.inside) {
        if (enteredId !== village.id) {
          enteredId = village.id;
          if (suppressEnter) {
            suppressEnter = false; // landed here; not an entry
          } else {
            tracker.villagesEntered += 1;
            event = { kind: 'entered', village };
            tracker.lastEvent = event;
          }
        }
      } else if (enteredId === village.id && s > village.s1 + 60) {
        enteredId = null;
      }
      if (base.crossingDistanceM > VILLAGE_CROSSING_TRIGGER_M + 120) suppressEnter = false;
      return { ...result, pedMode: mode, event };
    },
    reset() {
      activeId = null;
      enteredId = null;
      mode = 'waiting';
      crossElapsedS = 0;
      suppressEnter = true;
      lastS = null;
    },
  };
  return tracker;
}
