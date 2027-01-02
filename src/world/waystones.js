// Blazeroads — roadside waystones (PURE: no three.js, no DOM).
//
// Off-road used to be only somewhere the grip gave out: the verge,
// the field, the long way back to the tarmac with R. Now seeded
// waystones stand just off the shoulder every kilometre or so — a
// small stacked cairn with a glowing heart-stone in the hills (a
// lone crystal shard offworld) — close enough that finding one is
// a short, deliberate excursion off the road rather than a hike.
// The HUD names the next one ahead with its side and its distance
// down the road (`WAYSTONE AHEAD · RIGHT · IN 210m`), then steers
// you in as you close (`WAYSTONE · LEFT · 12m`); rolling within
// touching distance lights it, counts it once (`WAYSTONE FOUND ·
// 7` tallied on the tracker), and leaves it dimmed behind you.
// Still zen rules — nothing to fail, no pace demanded, and a stone
// driven straight past simply waits on its verge for the next
// drive-by. Waystones never stand over a tunnel bore, a bridge
// deck, a village or the rails, where the verge is not the car's
// to wander, and random corridor props keep clear of the stones.
//
//   waystoneLayout(s0, s1, seed) →
//     [{ id, bucket, sAt, latM, side, kind, offworldKind, heightM,
//        offworldHeightM, phase }]
//     One possible waystone per 1600 m bucket (fork of the drive
//     seed, stable per drive), never in the opening bucket, 10–19 m
//     off the centreline so the excursion stays short, rejected
//     whole where it would stand on kept ground.
//   computeWaystone({ s, lat, seed, horizonM? }) → null beyond the
//     horizon, else { waystone, distanceM, alongM, lateralM,
//     touching, collected, sideToGo } — the nearest uncollected
//     waystone ahead of (or just abeam) the car, by true distance
//     in the (s, lat) plane. `lat` is the car's lateral offset in
//     metres (+ right), the same channel the dust devils read.
//   waystoneSideLabel(waystone, lat?) → 'LEFT' | 'RIGHT' | 'HERE'
//     Which verge the stone stands on (and, given the car's lat,
//     which way to veer from the car).
//   createWaystoneTracker() → { update(hit) → event | null,
//     found, collectedIds(), has(id), reset() }
//     Fires once per waystone as the car comes within touching
//     distance; a found stone stays found (and dim in the view)
//     for the rest of the drive. After a reset — a teleport
//     landing on a stone — that stone's touch is held until the
//     car has left its neighbourhood again.
//   waystoneLabel(location) → 'WAYSTONE' | 'STAR SHARD' (offworld).

import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { villageLayout } from './villages.js';
import { crossingLayout } from './railCrossings.js';

export const WAYSTONE_BUCKET_M = 1600;
export const WAYSTONE_CHANCE = 0.8;            // per-bucket chance of a stone
export const WAYSTONE_HORIZON_M = 500;         // HUD "ahead" naming horizon
export const WAYSTONE_TOUCH_M = 5;             // rolling this close finds it
export const WAYSTONE_MIN_LAT_M = 10;          // closest a stone stands to centreline
export const WAYSTONE_MAX_LAT_M = 19;          // …and the farthest (a short excursion)
export const WAYSTONE_BEHIND_M = 40;           // just-passed window still named
export const HILLS_KINDS = ['cairn', 'marker', 'shrine'];
export const OFFWORLD_KINDS = ['shard', 'spirelet', 'shard'];
export const KIND_LABELS = {
  cairn: 'Cairn', marker: 'Marker Stone', shrine: 'Shrine Stone',
  shard: 'Star Shard', spirelet: 'Spirelet',
};

const KIND_HEIGHT = {
  cairn: [1.6, 2.6], marker: [1.8, 2.8], shrine: [2.2, 3.4],
  shard: [2.0, 3.2], spirelet: [2.4, 3.6],
};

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

function bucketWaystone(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch runs stone-free
  const rng = createRNG(seed).fork(`waystone:${bucket}`);
  if (rng.next() >= WAYSTONE_CHANCE) return null;
  const sAt = bucket * WAYSTONE_BUCKET_M + 250
    + rng.next() * (WAYSTONE_BUCKET_M - 500);
  if (crossesKeptGround(sAt - 25, sAt + 25, seed)) return null;
  const kind = HILLS_KINDS[rng.int(HILLS_KINDS.length)];
  const offworldKind = OFFWORLD_KINDS[rng.int(OFFWORLD_KINDS.length)];
  const side = rng.next() < 0.5 ? -1 : 1;
  const [hMin, hMax] = KIND_HEIGHT[kind];
  const [ohMin, ohMax] = KIND_HEIGHT[offworldKind];
  return {
    id: `waystone-${bucket}`,
    bucket,
    sAt,
    side, // +1 right verge, -1 left verge
    latM: side * (WAYSTONE_MIN_LAT_M
      + rng.next() * (WAYSTONE_MAX_LAT_M - WAYSTONE_MIN_LAT_M)),
    kind,
    offworldKind,
    heightM: hMin + rng.next() * (hMax - hMin),
    offworldHeightM: ohMin + rng.next() * (ohMax - ohMin),
    phase: rng.next() * Math.PI * 2,
  };
}

/**
 * Waystones intersecting [s0, s1]. Returns [] for empty/invalid
 * windows and never throws. The layout is scene-independent.
 */
export function waystoneLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / WAYSTONE_BUCKET_M));
  const last = Math.floor(s1 / WAYSTONE_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const ws = bucketWaystone(b, sd);
    if (ws && ws.sAt >= s0 - 40 && ws.sAt <= s1 + 40) out.push(ws);
  }
  out.sort((a, b) => a.sAt - b.sAt);
  return out;
}

/** Display name for a waystone under the current biome. */
export function waystoneLabel(location) {
  return location === 'offworld' ? 'STAR SHARD' : 'WAYSTONE';
}

/** Kind name for a waystone under the current biome. */
export function waystoneKindName(waystone, location) {
  if (!waystone) return waystoneLabel(location);
  const kind = location === 'offworld' ? waystone.offworldKind : waystone.kind;
  return KIND_LABELS[kind] || waystoneLabel(location);
}

/**
 * Which way to veer to reach a stone: from the car's lateral
 * offset when given (the stone is to the LEFT/RIGHT of the car),
 * else simply the verge the stone stands on.
 */
export function waystoneSideLabel(waystone, lat) {
  if (!waystone || !Number.isFinite(waystone.latM)) return 'HERE';
  const carLat = finiteOr(lat, NaN);
  const dLat = Number.isFinite(carLat) ? waystone.latM - carLat : waystone.latM;
  if (Math.abs(dLat) < 1.5) return 'HERE';
  return dLat > 0 ? 'RIGHT' : 'LEFT';
}

/**
 * The nearest waystone ahead of (or just abeam) the car inside the
 * horizon, by true distance in the (s, lat) plane. `touching` is
 * true inside WAYSTONE_TOUCH_M; `sideToGo` names the veer. Stones
 * the tracker has already found are the caller's to skip via the
 * returned `collected` flag only when `collectedIds` is passed in;
 * otherwise every stone reports `collected: false`.
 */
export function computeWaystone(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s) || s < 0) return null;
  const lat = finiteOr(input.lat, 0);
  const horizon = clamp(finiteOr(input.horizonM, WAYSTONE_HORIZON_M), 0, 1500);
  const seed = finiteOr(input.seed, 0) >>> 0;
  const collected = input.collectedIds && typeof input.collectedIds.has === 'function'
    ? input.collectedIds
    : (input.collectedIds instanceof Set ? input.collectedIds : null);
  const stones = waystoneLayout(Math.max(0, s - WAYSTONE_BEHIND_M - 60), s + horizon + 60, seed);
  let best = null;
  for (const waystone of stones) {
    if (collected && collected.has(waystone.id)) continue;
    const alongM = waystone.sAt - s;
    if (alongM < -WAYSTONE_BEHIND_M || alongM > horizon) continue;
    const lateralM = waystone.latM - lat;
    const distanceM = Math.hypot(alongM, lateralM);
    const candidate = {
      waystone,
      distanceM,
      alongM: Math.max(0, alongM),
      lateralM,
      touching: distanceM <= WAYSTONE_TOUCH_M,
      collected: false,
      sideToGo: waystoneSideLabel(waystone, lat),
    };
    if (!best || candidate.distanceM < best.distanceM) best = candidate;
  }
  return best;
}

/**
 * Once-per-waystone finding. Feed it the computeWaystone result
 * (or null) each step — with the tracker's own collected set
 * passed back into computeWaystone, so a found stone drops out of
 * the HUD's aim. Fires the first step the car is within touching
 * distance and stays quiet for that stone thereafter. After a
 * reset — a teleport landing on a stone — that touch is held
 * (not counted, not collected) until the car has left the stone's
 * neighbourhood, so landing on one is not finding one.
 */
export function createWaystoneTracker() {
  const foundSet = new Set();
  let heldId = null; // stone under a post-reset hold-off
  let holdPending = false; // the next touch is a landing
  const tracker = {
    found: 0,
    lastEvent: null,
    collectedIds() { return foundSet; },
    has(id) { return foundSet.has(id); },
    update(hit) {
      if (!hit || !hit.waystone) {
        heldId = null;
        holdPending = false;
        return null;
      }
      const stone = hit.waystone;
      const id = stone.id;
      if (heldId !== null) {
        if (id !== heldId) heldId = null; // left the held stone behind
        else if (!hit.touching) heldId = null; // …or rolled off it
        else return null; // still sitting on the landing stone: not found
      } else if (holdPending && hit.touching) {
        heldId = id;
        holdPending = false;
        return null;
      }
      if (foundSet.has(id) || !hit.touching) return null;
      foundSet.add(id);
      tracker.found += 1;
      const event = { kind: 'waystone-found', waystone: stone };
      tracker.lastEvent = event;
      return event;
    },
    reset() {
      heldId = null;
      holdPending = true; // the next touch is a landing, not a find
      tracker.lastEvent = null;
    },
  };
  return tracker;
}
