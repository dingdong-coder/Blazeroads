// Blazeroads — road bridges (PURE: no three.js, no DOM).
//
// The road used to hug the ground for its whole length; now seeded
// bridges carry it out over gorges every couple of kilometres. Terrain
// (terrain.js) carves the gorge from the same layout, so the deck
// floats on stone parapets and piers above a river while the road
// itself stays exactly where the road generator put it. Each bridge
// carries a signed pace (60 or 80 km/h — a narrow deck over a drop
// earns some care): the HUD names the bridge and its distance while
// approaching and the pace and metres to solid ground while on it,
// the assists hold the signed pace on their own, and the deck's
// exposure amplifies crosswind gusts (main.js scales the gust accel
// by 1 + exposure·BRIDGE_WIND_GAIN) because there is nothing out
// there to shelter behind. Still zen rules — drive off the end of
// the deck and you simply roll down into the gorge; R puts you back.
//
//   bridgeLayout(s0, s1, seed) →
//     [{ id, bucket, s0, s1, sMid, lengthM, name, offworldName,
//        limitMps, side, depthM }]
//     Per 2200 m bucket (fork of the drive seed, stable per drive and
//     scene-independent), at most one bridge, never in the first
//     bucket, never overlapping a tunnel bore (tunnels.js), offset so
//     bridges in neighbouring buckets never meet.
//   computeBridge({ s, seed }) →
//     { bridge, phase: 'approach'|'on'|null, inside, approaching,
//       distanceM, exitDistanceM, progress, depthNowM, exposure,
//       recommendedMps, assistActive }
//     Stateless per-frame query. `depthNowM` is the gorge depth under
//       the car right now (0 at the abutments, depthM at midspan);
//       `exposure` (0..1) is that depth normalised, for wind gain.
//   bridgeDepthAt(s, seed) → instantaneous gorge depth at s (0 outside
//     every span); terrain.js uses it to carve the gorge.
//   createBridgeTracker() → { update(result) → event | null, reset() }
//     Fires once per bridge crossed ({kind:'crossed-on'|'crossed-off',
//     bridge}) and reset() re-arms silently after a teleport.

import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';

export const BRIDGE_BUCKET_M = 2200;
export const BRIDGE_CHANCE = 0.5;            // per-bucket chance of a bridge
export const BRIDGE_MIN_LEN_M = 90;
export const BRIDGE_MAX_LEN_M = 180;
export const BRIDGE_APPROACH_M = 450;        // HUD warning horizon
export const BRIDGE_ASSIST_M = 300;          // assists start easing off here
export const BRIDGE_MIN_DEPTH_M = 10;
export const BRIDGE_MAX_DEPTH_M = 18;
export const BRIDGE_LIMITS_MPS = [16.7, 22.2]; // signed 60 / 80 km/h paces
// Extra gust strength at midspan: accel × (1 + exposure·gain).
export const BRIDGE_WIND_GAIN = 1.4;

const HILLS_NAMES = [
  'KETTLE CREEK', 'GREYBARROW VIADUCT', 'OTTER SPAN', 'FERNHOLT BRIDGE',
  'STONYFORD CROSSING', 'THE LONG CAUSEWAY', 'BADGER BEEK', 'MILLSTONE SPAN',
  'ELDERWICK VIADUCT', 'HOLLOW CLOUGH BRIDGE', 'WREN WATER', 'ASHFORD SPAN',
];
const OFFWORLD_NAMES = [
  'KHARUN SPAN', 'VESPER CROSSING', 'ORIN VIADUCT', 'SAEL BRIDGE',
  'THOL CAUSEWAY', 'IXION SPAN', 'MERU CROSSING', 'VASK VIADUCT',
  'UMBRA SPAN', 'PYRE CROSSING', 'THE QUIET CAUSEWAY', 'QARA SPAN',
];

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
// Gorge profile along a span: 0 at both abutments, 1 at midspan.
function spanProfile(progress) {
  return Math.pow(Math.sin(clamp(progress, 0, 1) * Math.PI), 1.3);
}

function bucketBridge(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch runs on solid ground
  const rng = createRNG(seed).fork(`bridge:${bucket}`);
  if (rng.next() >= BRIDGE_CHANCE) return null;
  const lengthM = BRIDGE_MIN_LEN_M
    + rng.next() * (BRIDGE_MAX_LEN_M - BRIDGE_MIN_LEN_M);
  // Offset keeps the bridge inside its bucket with ≥500 m clear of both
  // neighbours, so bridges in adjacent buckets can never overlap.
  const maxOff = BRIDGE_BUCKET_M - 1000 - lengthM;
  const s0 = bucket * BRIDGE_BUCKET_M + 500 + rng.next() * Math.max(0, maxOff);
  const s1 = s0 + lengthM;
  // A bridge and a tunnel bore can never share deck: the bore would
  // tube over the gorge. Skip this bucket if a tunnel is anywhere near.
  const clash = tunnelLayout(s0 - 160, s1 + 160, seed)
    .some((t) => t.s1 >= s0 - 40 && t.s0 <= s1 + 40);
  if (clash) return null;
  return {
    id: `brg-${bucket}`,
    bucket,
    s0, s1, sMid: s0 + lengthM / 2, lengthM,
    name: HILLS_NAMES[Math.floor(rng.next() * HILLS_NAMES.length)],
    offworldName: OFFWORLD_NAMES[Math.floor(rng.next() * OFFWORLD_NAMES.length)],
    limitMps: BRIDGE_LIMITS_MPS[Math.floor(rng.next() * BRIDGE_LIMITS_MPS.length)],
    side: rng.next() < 0.5 ? -1 : 1, // verge the advance board stands on
    depthM: BRIDGE_MIN_DEPTH_M
      + rng.next() * (BRIDGE_MAX_DEPTH_M - BRIDGE_MIN_DEPTH_M),
  };
}

/**
 * Bridges intersecting [s0, s1]. Returns [] for empty/invalid windows,
 * never throws. The layout is scene-independent.
 */
export function bridgeLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / BRIDGE_BUCKET_M));
  const last = Math.floor(s1 / BRIDGE_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const br = bucketBridge(b, sd);
    if (br && br.s1 >= s0 && br.s0 <= s1) out.push(br);
  }
  return out;
}

// The bridge holding s, if any (layout window of ±1 m around the car).
export function bridgeAt(s, seed = 0) {
  if (!Number.isFinite(s)) return null;
  return bridgeLayout(Math.max(0, s - 1), s + 1, seed)[0] || null;
}

/**
 * Instantaneous gorge depth at road position s on this seed: 0 outside
 * every span, rising to the bridge's depthM at midspan. terrain.js
 * carves to this depth beside the deck, so the picture and the ground
 * always agree.
 */
export function bridgeDepthAt(s, seed = 0) {
  const br = bridgeAt(s, seed);
  if (!br || br.lengthM <= 0) return 0;
  return br.depthM * spanProfile((s - br.s0) / br.lengthM);
}

const EMPTY = {
  bridge: null, phase: null, inside: false, approaching: false,
  distanceM: Infinity, exitDistanceM: Infinity, progress: 0,
  depthNowM: 0, exposure: 0, recommendedMps: null, assistActive: false,
};

/**
 * The bridge picture at road position `s` on this seed. Pure and
 * stateless: safe to call per sim step, garbage in → quiet out.
 * `recommendedMps` is the signed pace, already known while
 * approaching so an assist can ease toward it before the abutment.
 */
export function computeBridge(input = {}) {
  if (!input || typeof input !== 'object') return { ...EMPTY };
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s) || s < 0) return { ...EMPTY };
  const seed = finiteOr(input.seed, 0) >>> 0;

  const current = bridgeAt(s, seed);
  let bridge = current;
  let distanceM = 0;
  if (!current) {
    const ahead = bridgeLayout(s, s + BRIDGE_APPROACH_M, seed)
      .find((b) => b.s0 > s);
    if (!ahead) return { ...EMPTY };
    bridge = ahead;
    distanceM = ahead.s0 - s;
  }
  const inside = Boolean(current);

  let progress = 0;
  let depthNowM = 0;
  let exitDistanceM = Infinity;
  if (inside) {
    progress = bridge.lengthM > 0
      ? clamp((s - bridge.s0) / bridge.lengthM, 0, 1) : 0;
    depthNowM = bridge.depthM * spanProfile(progress);
    exitDistanceM = Math.max(0, bridge.s1 - s);
  }

  return {
    bridge,
    phase: inside ? 'on' : 'approach',
    inside,
    approaching: !inside,
    distanceM,
    exitDistanceM,
    progress,
    depthNowM,
    exposure: bridge.depthM > 0 ? clamp(depthNowM / bridge.depthM, 0, 1) : 0,
    recommendedMps: bridge.limitMps,
    assistActive: inside || distanceM <= BRIDGE_ASSIST_M,
  };
}

/**
 * Display name for a bridge under the current biome (pure helper so
 * the HUD and the deck boards always agree on the name).
 */
export function bridgeName(bridge, location) {
  if (!bridge) return 'BRIDGE';
  if (location === 'offworld' && bridge.offworldName) return bridge.offworldName;
  return bridge.name || 'BRIDGE';
}

/**
 * Once-per-bridge crossed-on/crossed-off events. Feed it the
 * computeBridge result each step; it returns an event on the step the
 * car rolls onto or off the deck and stays quiet until the next
 * crossing. reset() re-arms silently: landing on a deck by teleport
 * or reset-to-road must not fire a stale "crossed-on".
 */
export function createBridgeTracker() {
  let activeId = null;
  let activeBr = null;
  let suppressEnter = false; // set by reset(): first on-deck sighting is a landing, not a crossing
  const tracker = {
    bridgesCrossed: 0,
    lastEvent: null,
    update(result) {
      const br = result && result.bridge;
      const inside = Boolean(result && result.inside);
      if (inside) {
        if (activeId === br.id) return null;
        const wasInside = activeId !== null;
        activeId = br.id;
        activeBr = br;
        if (suppressEnter) { suppressEnter = false; return null; } // landed here; not a crossing
        if (wasInside) return null; // hopped straight from one deck to another
        const event = { kind: 'crossed-on', bridge: br };
        tracker.bridgesCrossed += 1;
        tracker.lastEvent = event;
        return event;
      }
      suppressEnter = false; // first sighting after a reset is off-deck: re-armed
      if (activeId !== null) {
        const gone = activeBr;
        activeId = null;
        activeBr = null;
        const event = { kind: 'crossed-off', bridge: gone };
        tracker.lastEvent = event;
        return event;
      }
      return null;
    },
    reset() {
      activeId = null;
      activeBr = null;
      suppressEnter = true;
      tracker.lastEvent = null;
    },
  };
  return tracker;
}
