// Blazeroads — temporary roadworks (PURE: no three.js, no DOM).
//
// Long straights and quiet stretches used to ask nothing of the driver
// for kilometre after kilometre. Now seeded stretches of road are
// temporarily closed at the shoulder: a taper of cones guides traffic
// away from a signed work area — striped barriers, a parked works van
// and hi-vis crew on the verge — under a temporary limit (30 or 40
// km/h) named on the advance board and in the HUD. The closure stays
// on the shoulder outside the edge line, so both directions keep
// flowing; the ask is to ease off to the signed pace and give the
// works a little room. Full Autodrive and cruise hold the signed limit
// on their own and shift the car's lane away from the closed verge
// while approaching and inside the site (main.js applies both).
//
//   roadworkLayout(s0, s1, seed) →
//     [{ id, bucket, s0, s1, sMid, lengthM, side, limitKmh, limitMps }]
//     One possible site per 2000 m bucket (fork of the drive seed, so
//     the same site appears in the picture, the HUD and the assists),
//     never in the first bucket, and spaced so sites never overlap.
//     `side` is the closed verge: +1 right, -1 left of the centreline.
//   computeRoadwork({ s, seed, halfWidthM? }) →
//     { site, phase: 'approach'|'inside'|null, inside, approaching,
//       distanceM, limitKmh, limitMps, side, laneShiftM,
//       laneOffsetM, laneActive }
//     Stateless per-frame position query: `approach` inside the
//     ROADWORKS_APPROACH_M warning horizon, `inside` between the site's
//     end boards. `laneOffsetM` is the lane centre (road-space lat)
//     that keeps clear of the closure, ready for autodrive.

import { createRNG } from './rng.js';

export const ROADWORK_BUCKET_M = 2000;
export const ROADWORK_CHANCE = 0.5;          // per-bucket chance of a site
export const ROADWORK_MIN_LEN_M = 180;
export const ROADWORK_MAX_LEN_M = 300;
export const ROADWORK_LIMITS_KMH = [30, 40];
export const ROADWORK_APPROACH_M = 350;      // HUD warning horizon
export const ROADWORK_LANE_ACTIVE_M = 140;   // start shifting lane this early
export const ROADWORK_TAPER_M = 45;          // cone taper before the site
export const ROADWORKS_LANE_NOMINAL_M = 1.75; // matches autodrive/traffic lane
export const ROADWORKS_LANE_SHIFT_M = 0.8;    // how far assists step away

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

function bucketSite(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch is always works-free
  const rng = createRNG(seed).fork(`roadwork:${bucket}`);
  if (rng.next() >= ROADWORK_CHANCE) return null;
  const lengthM = ROADWORK_MIN_LEN_M
    + rng.next() * (ROADWORK_MAX_LEN_M - ROADWORK_MIN_LEN_M);
  // Offset keeps the site inside its bucket with ≥250 m clear of both
  // neighbours, so sites in adjacent buckets can never overlap.
  const maxOff = ROADWORK_BUCKET_M - 500 - lengthM;
  const s0 = bucket * ROADWORK_BUCKET_M + 250 + rng.next() * Math.max(0, maxOff);
  const side = rng.next() < 0.5 ? -1 : 1;
  const limitKmh = ROADWORK_LIMITS_KMH[Math.floor(rng.next() * ROADWORK_LIMITS_KMH.length)];
  return {
    id: `rw-${bucket}`,
    bucket,
    s0, s1: s0 + lengthM, sMid: s0 + lengthM / 2, lengthM,
    side, limitKmh, limitMps: limitKmh / 3.6,
  };
}

/**
 * Sites intersecting [s0, s1]. Returns [] for empty/invalid windows and
 * never throws.
 */
export function roadworkLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / ROADWORK_BUCKET_M));
  const last = Math.floor(s1 / ROADWORK_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const site = bucketSite(b, sd);
    if (site && site.s1 >= s0 && site.s0 <= s1) out.push(site);
  }
  return out;
}

// The site holding s, if any (layout window of ±1 m around the car).
export function roadworkAt(s, seed = 0) {
  if (!Number.isFinite(s)) return null;
  return roadworkLayout(Math.max(0, s - 1), s + 1, seed)[0] || null;
}

const EMPTY = {
  site: null, phase: null, inside: false, approaching: false,
  distanceM: Infinity, limitKmh: null, limitMps: null, side: 0,
  laneShiftM: 0, laneOffsetM: null, laneActive: false,
};

/**
 * The roadworks picture at road position `s` on this seed. Pure and
 * stateless: safe to call per sim step, garbage in → quiet out.
 */
export function computeRoadwork(input = {}) {
  if (!input || typeof input !== 'object') return { ...EMPTY };
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s) || s < 0) return { ...EMPTY };
  const seed = finiteOr(input.seed, 0) >>> 0;

  const current = roadworkAt(s, seed);
  let site = current;
  let distanceM = 0;
  if (!current) {
    const ahead = roadworkLayout(s, s + ROADWORK_APPROACH_M, seed)
      .find((w) => w.s0 > s);
    if (!ahead) return { ...EMPTY };
    site = ahead;
    distanceM = ahead.s0 - s;
  }

  const inside = Boolean(current);
  const hw = finiteOr(input.halfWidthM, NaN);
  const laneShiftM = -site.side * ROADWORKS_LANE_SHIFT_M;
  let laneOffsetM = ROADWORKS_LANE_NOMINAL_M + laneShiftM;
  if (Number.isFinite(hw) && hw > 0) {
    // Keep the shifted lane centre at least a car-width inside the edge
    // lines on the narrowest roads.
    const cap = Math.max(0.4, hw - 1.6);
    laneOffsetM = clamp(laneOffsetM, -cap, cap);
  }
  return {
    site,
    phase: inside ? 'inside' : 'approach',
    inside,
    approaching: !inside,
    distanceM,
    limitKmh: site.limitKmh,
    limitMps: site.limitMps,
    side: site.side,
    laneShiftM,
    laneOffsetM,
    laneActive: inside || distanceM <= ROADWORK_LANE_ACTIVE_M,
  };
}
