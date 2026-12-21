// Blazeroads — scenic viewpoints (PURE: no three.js, no DOM).
//
// An endless drive needs places worth stopping for, not just places to
// get through. Now seeded pull-outs open off one verge every couple of
// kilometres: a gravel pad widening the shoulder, a brown VIEWPOINT
// sign naming the stretch, a bench and picnic table on the far edge,
// and a coin telescope aimed at whatever the road was keeping to
// itself. The HUD names the next one ahead and invites you in; pull
// onto the pad on the signed side, roll to a stop, and the viewpoint
// is yours — a soft chime, the place named, and the soundscape of
// wherever you stopped suddenly loud in the quiet. Still zen rules:
// no score, no timer, nothing to fail, just somewhere the road
// suggests you look back from.
//
//   viewpointLayout(s0, s1, seed, biome?) →
//     [{ id, bucket, s0, s1, sMid, lengthM, side, name, kind,
//        padWidthM, padInnerM }]
//     One possible viewpoint per 1800 m bucket (fork of the drive
//     seed, so the same pull-out appears in the picture, the HUD and
//     the tracker), never in the first bucket, and spaced so the
//     pads never overlap. `side` is the verge the pad opens on
//     (+1 right, -1 left); `padInnerM` is how far past the edge line
//     the pad's near edge sits (it overlaps the shoulder a touch).
//   computeViewpoint({ s, lat, halfWidthM, seed, biome?, speedMps? }) →
//     { viewpoint, phase: 'approach'|'alongside'|'pulled-in'|null,
//       inside, pulledIn, stopped, distanceM, approaching }
//     Stateless per-frame query. `alongside` means on the road beside
//     the pad; `pulled-in` means the car's centre is on the pad.
//   createViewpointTracker(seed) →
//     { update({ s, lat, halfWidthM, speedMps, dt }) →
//         { current, approaching, inside, pulledIn, parked, dwellS,
//           event: { viewpoint, kind: 'arrived', dwellS } | null,
//           visited }, reset(seed?), rearm() }
//     `event` fires once per viewpoint, the first time the car sits
//     pulled-in and (nearly) stopped on its pad. Teleports re-arm the
//     dwell clock instead of firing stale arrivals.

import { createRNG } from './rng.js';
import { placeNameFor } from './journey.js';

export const VIEWPOINT_BUCKET_M = 1800;
export const VIEWPOINT_CHANCE = 0.75;       // per-bucket chance of a pull-out
export const VIEWPOINT_MIN_LEN_M = 34;      // pad length along the road…
export const VIEWPOINT_MAX_LEN_M = 52;      // …34–52 m of gravel shoulder
export const VIEWPOINT_PAD_WIDTH_M = 5.6;   // pad depth out from the edge line
export const VIEWPOINT_APPROACH_M = 500;    // HUD warning horizon
export const VIEWPOINT_STOP_MPS = 1.2;      // "stopped" for arrival purposes
export const VIEWPOINT_DWELL_S = 0.8;       // must sit still this long to arrive

const VIEWPOINT_KINDS = ['Overlook', 'Lookout', 'Vista', 'Viewpoint', 'Rest Point'];

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

function bucketViewpoint(bucket, seed, biome) {
  if (bucket < 1) return null; // the opening stretch stays uninterrupted
  const rng = createRNG(seed).fork(`viewpoint:${bucket}`);
  if (rng.next() >= VIEWPOINT_CHANCE) return null;
  const lengthM = VIEWPOINT_MIN_LEN_M
    + rng.next() * (VIEWPOINT_MAX_LEN_M - VIEWPOINT_MIN_LEN_M);
  // Offset keeps the pad inside its bucket with ≥280 m clear of both
  // neighbours, so pads in adjacent buckets can never overlap.
  const maxOff = VIEWPOINT_BUCKET_M - 560 - lengthM;
  const s0 = bucket * VIEWPOINT_BUCKET_M + 280 + rng.next() * Math.max(0, maxOff);
  const kind = VIEWPOINT_KINDS[rng.int(VIEWPOINT_KINDS.length)];
  return {
    id: `vp-${bucket}`,
    bucket,
    s0, s1: s0 + lengthM, sMid: s0 + lengthM / 2, lengthM,
    side: rng.next() < 0.5 ? -1 : 1, // verge the pad opens on
    kind,
    name: `${placeNameFor(bucket, seed, biome)} ${kind}`,
    padWidthM: VIEWPOINT_PAD_WIDTH_M,
    padInnerM: -0.6, // pad starts a touch inside the edge line (no lip)
  };
}

/**
 * Viewpoints intersecting [s0, s1]. Returns [] for empty/invalid
 * windows and never throws. The layout is scene-independent (the
 * same pull-outs in every season — only their signs and stones care
 * what day it is); `biome` only colours the names.
 */
export function viewpointLayout(s0, s1, seed = 0, biome) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / VIEWPOINT_BUCKET_M));
  const last = Math.floor(s1 / VIEWPOINT_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const vp = bucketViewpoint(b, sd, biome);
    if (vp && vp.s1 >= s0 && vp.s0 <= s1) out.push(vp);
  }
  return out;
}

// The viewpoint whose pad holds s, if any (layout window of ±1 m).
export function viewpointAt(s, seed = 0, biome) {
  if (!Number.isFinite(s)) return null;
  return viewpointLayout(Math.max(0, s - 1), s + 1, seed, biome)[0] || null;
}

// Lateral band of the pad for a viewpoint, given the road half-width:
// from just inside the edge line out to the pad's outer edge.
export function viewpointLatBand(viewpoint, halfWidthM) {
  if (!viewpoint) return null;
  const hw = finiteOr(halfWidthM, 3.6);
  const inner = hw + (viewpoint.padInnerM ?? -0.6);
  const outer = hw + (viewpoint.padWidthM ?? VIEWPOINT_PAD_WIDTH_M);
  return viewpoint.side > 0
    ? { inner, outer }
    : { inner: -outer, outer: -inner };
}

// Is lateral position `lat` on this viewpoint's pad (or its verge lip)?
export function isPulledIn(viewpoint, lat, halfWidthM) {
  if (!viewpoint || !Number.isFinite(lat)) return false;
  const band = viewpointLatBand(viewpoint, halfWidthM);
  // The car's centre counts as pulled in once most of it is off the
  // tarmac: a margin inside the band's near edge covers a wide coach
  // nosing onto the gravel.
  const margin = 1.0;
  return lat >= band.inner - margin && lat <= band.outer + margin;
}

const EMPTY = {
  viewpoint: null, phase: null, inside: false, pulledIn: false,
  stopped: false, approaching: false, distanceM: Infinity,
};

/**
 * The viewpoint picture at (s, lat): the pad the car is in/beside, or
 * the next one coming. Pure and stateless; garbage in → quiet out.
 * A missing/invalid lat simply never counts as pulled in, so a
 * straight drive-by still reports `alongside`.
 */
export function computeViewpoint(input = {}) {
  if (!input || typeof input !== 'object') return { ...EMPTY };
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s) || s < 0) return { ...EMPTY };
  const seed = finiteOr(input.seed, 0) >>> 0;
  const halfWidthM = finiteOr(input.halfWidthM, 3.6);
  const lat = finiteOr(input.lat, NaN);
  const speedMps = Math.abs(finiteOr(input.speedMps, Infinity));
  const stopped = speedMps <= VIEWPOINT_STOP_MPS;

  const current = viewpointAt(s, seed, input.biome);
  if (current) {
    const pulledIn = isPulledIn(current, lat, halfWidthM);
    return {
      viewpoint: current,
      phase: pulledIn ? 'pulled-in' : 'alongside',
      inside: true,
      pulledIn,
      stopped,
      approaching: false,
      distanceM: 0,
    };
  }
  const ahead = viewpointLayout(s, s + VIEWPOINT_APPROACH_M, seed, input.biome)
    .find((v) => v.s0 > s);
  if (!ahead) return { ...EMPTY, stopped };
  return {
    viewpoint: ahead,
    phase: 'approach',
    inside: false,
    pulledIn: false,
    stopped,
    approaching: true,
    distanceM: ahead.s0 - s,
  };
}

export function createViewpointTracker(seed = 0) {
  let sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  let lastS = null;
  let dwellS = 0;
  let dwellId = null;
  const visited = new Set();

  function rearm() {
    lastS = null;
    dwellS = 0;
    dwellId = null;
  }

  return {
    update(input = {}) {
      const base = {
        current: null, approaching: null, inside: false,
        pulledIn: false, parked: false, dwellS: 0, event: null,
        visited: visited.size,
      };
      if (!input || typeof input !== 'object') return base;
      const s = finiteOr(input.s, NaN);
      if (!Number.isFinite(s) || s < 0) return base;
      const dt = clamp(finiteOr(input.dt, 0), 0, 1);

      // Teleport / reset: a large one-step jump in s re-arms the
      // dwell clock instead of crediting a viewpoint we never drove to.
      if (lastS !== null && Math.abs(s - lastS) > 120) { dwellS = 0; dwellId = null; }
      lastS = s;

      const pic = computeViewpoint({
        s, lat: input.lat, halfWidthM: input.halfWidthM,
        speedMps: input.speedMps, seed: sd, biome: input.biome,
      });

      let event = null;
      const parked = Boolean(pic.pulledIn && pic.stopped);
      if (parked && pic.viewpoint) {
        if (dwellId !== pic.viewpoint.id) { dwellId = pic.viewpoint.id; dwellS = 0; }
        dwellS += dt;
        if (dwellS >= VIEWPOINT_DWELL_S && !visited.has(pic.viewpoint.id)) {
          visited.add(pic.viewpoint.id);
          event = { viewpoint: pic.viewpoint, kind: 'arrived', dwellS };
        }
      } else {
        dwellS = 0;
        dwellId = null;
      }

      return {
        current: pic.inside ? pic.viewpoint : null,
        approaching: pic.approaching
          ? { viewpoint: pic.viewpoint, distanceM: pic.distanceM }
          : null,
        inside: pic.inside,
        pulledIn: pic.pulledIn,
        parked,
        dwellS: parked ? dwellS : 0,
        event,
        visited: visited.size,
      };
    },
    reset(newSeed) {
      if (Number.isFinite(newSeed)) sd = newSeed >>> 0;
      visited.clear();
      rearm();
    },
    rearm,
    /** Has this viewpoint been arrived at on this drive? */
    hasVisited(id) { return visited.has(id); },
    get visited() { return visited.size; },
  };
}
