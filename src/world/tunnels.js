// Blazeroads — road tunnels (PURE: no three.js, no DOM).
//
// The road used to run open to the sky for its whole length; now seeded
// tunnels bore through the hills every couple of kilometres. A named
// portal announces itself with an advance board, the daylight falls
// away over the portal lip as the tube swallows the road — ceiling
// lights strobing past, the world outside gone quiet and muffled —
// and the exit opens as a bright arch at the far end long before you
// reach it. Each tunnel carries a signed pace (60 or 80 km/h): the
// HUD names the tunnel and its distance while approaching and the
// pace and remaining metres while inside, headlights are urged on,
// and the assists hold the signed pace through on their own. Still
// zen rules — no failing, just a stretch of road where the sky
// briefly runs out.
//
//   tunnelLayout(s0, s1, seed) →
//     [{ id, bucket, s0, s1, sMid, lengthM, name, limitMps, side }]
//     Per 2400 m bucket (fork of the drive seed, stable per drive and
//     scene-independent), at most one tunnel, never in the first
//     bucket, offset so tunnels in neighbouring buckets never meet.
//   computeTunnel({ s, seed, timeOfDay? }) →
//     { tunnel, phase: 'approach'|'inside'|null, inside, approaching,
//       distanceM, exitDistanceM, progress, depth, darkness,
//       recommendedMps, assistActive }
//     Stateless per-frame query. `depth` (0..1) ramps in over the
//       portal lip and back out at the exit so the light falls and
//       returns gradually; `darkness` scales it by the hour (a tunnel
//       at noon swallows more light than one at midnight). Null/garbage
//       input → quiet out, never throws.
//   createTunnelTracker() → { update(result) → event | null, reset() }
//     Fires once per tunnel entered ({kind:'entered', tunnel}) and
//     once left ({kind:'exited', tunnel}); reset() re-arms silently so
//     a teleport landing inside a tunnel never counts as entering it.

import { createRNG } from './rng.js';

export const TUNNEL_BUCKET_M = 2400;
export const TUNNEL_CHANCE = 0.55;          // per-bucket chance of a tunnel
export const TUNNEL_MIN_LEN_M = 170;
export const TUNNEL_MAX_LEN_M = 340;
export const TUNNEL_APPROACH_M = 450;       // HUD warning horizon
export const TUNNEL_ASSIST_M = 300;         // assists start easing off here
export const TUNNEL_EDGE_M = 22;            // light falls/returns over this
export const TUNNEL_LIMITS_MPS = [16.7, 22.2]; // signed 60 / 80 km/h paces

const HILLS_NAMES = [
  'GREAT STONE', 'KETTLE RIDGE', 'HOLLOW HILL', 'BADGER BORE', 'LONG CLOUGH',
  'FERNHOLT', 'GREYBARROW', 'MILLSTONE', 'OTTER HOLE', 'THE UNDERHILL',
  'STONYFORD', 'WREN NEST',
];
const OFFWORLD_NAMES = [
  'KHARUN VEIL', 'VESPER DEEP', 'THE HOLLOW SPIRE', 'ORIN GAP', 'SAEL TUNNEL',
  'UMBRA CUT', 'THOL RIFT', 'PYRE HOLLOW', 'IXION DEEP', 'THE QUIET BORE',
  'MERU PASSAGE', 'VASK CUT',
];

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// How much sky a tunnel takes away at each hour: full noon darkness in
// a bore, barely any contrast change at midnight (already dark out).
const TIME_DARK = { sunrise: 0.85, midday: 1, sunset: 0.9, night: 0.55 };

function bucketTunnel(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch runs under open sky
  const rng = createRNG(seed).fork(`tunnel:${bucket}`);
  if (rng.next() >= TUNNEL_CHANCE) return null;
  const lengthM = TUNNEL_MIN_LEN_M
    + rng.next() * (TUNNEL_MAX_LEN_M - TUNNEL_MIN_LEN_M);
  // Offset keeps the tunnel inside its bucket with ≥500 m clear of both
  // neighbours, so tunnels in adjacent buckets can never overlap.
  const maxOff = TUNNEL_BUCKET_M - 1000 - lengthM;
  const s0 = bucket * TUNNEL_BUCKET_M + 500 + rng.next() * Math.max(0, maxOff);
  const limitMps = TUNNEL_LIMITS_MPS[Math.floor(rng.next() * TUNNEL_LIMITS_MPS.length)];
  // Both biomes' names ride along (seeded independently); tunnelName
  // picks by the drive's location so the HUD and portal boards agree.
  return {
    id: `tun-${bucket}`,
    bucket,
    s0, s1: s0 + lengthM, sMid: s0 + lengthM / 2, lengthM,
    name: HILLS_NAMES[Math.floor(rng.next() * HILLS_NAMES.length)],
    offworldName: OFFWORLD_NAMES[Math.floor(rng.next() * OFFWORLD_NAMES.length)],
    limitMps,
    side: rng.next() < 0.5 ? -1 : 1, // verge the advance board stands on
  };
}

/**
 * Tunnels intersecting [s0, s1]. Returns [] for empty/invalid windows,
 * never throws. The layout is scene-independent (the same bore in
 * every season the drive visits).
 */
export function tunnelLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / TUNNEL_BUCKET_M));
  const last = Math.floor(s1 / TUNNEL_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const tun = bucketTunnel(b, sd);
    if (tun && tun.s1 >= s0 && tun.s0 <= s1) out.push(tun);
  }
  return out;
}

// The tunnel holding s, if any (layout window of ±1 m around the car).
export function tunnelAt(s, seed = 0) {
  if (!Number.isFinite(s)) return null;
  return tunnelLayout(Math.max(0, s - 1), s + 1, seed)[0] || null;
}

const EMPTY = {
  tunnel: null, phase: null, inside: false, approaching: false,
  distanceM: Infinity, exitDistanceM: Infinity, progress: 0,
  depth: 0, darkness: 0, recommendedMps: null, assistActive: false,
};

/**
 * The tunnel picture at road position `s` on this seed. Pure and
 * stateless: safe to call per sim step, garbage in → quiet out.
 * `recommendedMps` is the tunnel's signed pace, already known while
 * approaching so an assist can ease toward it before the portal.
 */
export function computeTunnel(input = {}) {
  if (!input || typeof input !== 'object') return { ...EMPTY };
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s) || s < 0) return { ...EMPTY };
  const seed = finiteOr(input.seed, 0) >>> 0;
  const timeScale = TIME_DARK[input.timeOfDay] !== undefined
    ? TIME_DARK[input.timeOfDay] : 1;

  const current = tunnelAt(s, seed);
  let tunnel = current;
  let distanceM = 0;
  if (!current) {
    const ahead = tunnelLayout(s, s + TUNNEL_APPROACH_M, seed)
      .find((t) => t.s0 > s);
    if (!ahead) return { ...EMPTY };
    tunnel = ahead;
    distanceM = ahead.s0 - s;
  }
  const inside = Boolean(current);

  // Edge envelope: the light falls over TUNNEL_EDGE_M past the portal
  // lip and returns over the same stretch before the exit, so entering
  // reads as sliding into shadow, not flipping a switch.
  let depth = 0;
  let progress = 0;
  let exitDistanceM = Infinity;
  if (inside) {
    const fromStart = smoothstep(tunnel.s0, tunnel.s0 + TUNNEL_EDGE_M, s);
    const toEnd = smoothstep(tunnel.s1, tunnel.s1 - TUNNEL_EDGE_M, s);
    depth = Math.min(fromStart, toEnd);
    progress = tunnel.lengthM > 0 ? clamp((s - tunnel.s0) / tunnel.lengthM, 0, 1) : 0;
    exitDistanceM = Math.max(0, tunnel.s1 - s);
  }

  return {
    tunnel,
    phase: inside ? 'inside' : 'approach',
    inside,
    approaching: !inside,
    distanceM,
    exitDistanceM,
    progress,
    depth,
    darkness: depth * timeScale,
    recommendedMps: tunnel.limitMps,
    assistActive: inside || distanceM <= TUNNEL_ASSIST_M,
  };
}

/**
 * Display name for a tunnel under the current biome (pure helper so
 * the HUD and the portal boards always agree on the name).
 */
export function tunnelName(tunnel, location) {
  if (!tunnel) return 'TUNNEL';
  if (location === 'offworld' && tunnel.offworldName) return tunnel.offworldName;
  return tunnel.name || 'TUNNEL';
}

/**
 * Once-per-tunnel entered/left events. Feed it the computeTunnel
 * result each step; it returns an event on the step the car crosses
 * a portal (either way) and stays quiet until the next crossing.
 * reset() re-arms silently: landing inside a tunnel by teleport or
 * reset-to-road must not fire a stale "entered".
 */
export function createTunnelTracker() {
  let activeId = null;
  let activeTun = null;
  let suppressEnter = false; // set by reset(): first inside sighting is a landing, not an entry
  const tracker = {
    tunnelsEntered: 0,
    lastEvent: null,
    update(result) {
      const tun = result && result.tunnel;
      const inside = Boolean(result && result.inside);
      if (inside) {
        if (activeId === tun.id) return null;
        const wasInside = activeId !== null;
        activeId = tun.id;
        activeTun = tun;
        if (suppressEnter) { suppressEnter = false; return null; } // landed here; not an entry
        if (wasInside) return null; // hopped straight from one bore to another
        const event = { kind: 'entered', tunnel: tun };
        tracker.tunnelsEntered += 1;
        tracker.lastEvent = event;
        return event;
      }
      suppressEnter = false; // first sighting after a reset is out here: re-armed
      if (activeId !== null) {
        const gone = activeTun;
        activeId = null;
        activeTun = null;
        // Leaving is reported on the first sighting back in open air
        // (`inside` stays true throughout a bore, so an approach-only
        // result for the next tunnel never reaches here early).
        const event = { kind: 'exited', tunnel: gone };
        tracker.lastEvent = event;
        return event;
      }
      return null;
    },
    reset() {
      activeId = null;
      activeTun = null;
      suppressEnter = true;
      tracker.lastEvent = null;
    },
  };
  return tracker;
}
