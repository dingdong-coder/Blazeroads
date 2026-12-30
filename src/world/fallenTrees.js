// Blazeroads — fallen trees (PURE: no three.js, no DOM).
//
// A long-undisturbed road was always clear; now the weather leaves
// work in it. Seeded storm-felled trees lie across one lane every
// couple of kilometres in the right scene — a trunk rooted in the
// verge on one side and reaching most of the way across the tarmac,
// its branches and crown sprawled over the far side, signed by an
// amber FALLEN TREE board on the approach. The trunk is a real
// obstacle you can read from a distance: swing wide around the tip
// (or squeeze past the root verge off-road), brake to the pace the
// HUD names, and only clip it if you meant to. At speed a clip is
// felt at once — a thud, a jolt, a shove away from the trunk and a
// scrub of speed through the shared bump feedback — while crawling
// over the verge past the root is a non-event. Still zen rules —
// no damage, no failing, `R` puts you back on the road, and if the
// tree spans the whole width the verge past its root is always
// there. Trees never lie in a tunnel bore, on a bridge deck,
// through a village or across the rails.
//
//   fallenTreeSuitability({ season, timeOfDay, weather, location,
//                           precipitation? }) → 0..1
//     How readily the current scene fells trees: cloudy wet
//     autumn/winter days run hottest, a clear summer midday
//     barely stirs the woods, offworld trunks fall steadily.
//   fallenTreeLayout(s0, s1, seed) →
//     [{ id, bucket, sCross, side, lengthM, angleRad, radiusM,
//        severity, spin }]
//     One possible tree per 2400 m bucket (fork of the drive
//     seed, stable per drive), never in the opening bucket,
//     rejected whole where it would cross a bore, a deck, a
//     village or the rails. `side` is the root verge (+1 right,
//     -1 left); the trunk lies mostly across the road from there,
//     tilted by `angleRad` along the road. Scene-independent —
//     suitability decides whether today's wind brings it down.
//   fallenTreeEndpoints(tree, halfWidthM) →
//     { root: {s, lat}, tip: {s, lat}, latMin, latMax }
//     The trunk's two ends in road space for a road of the given
//     half-width: the root stands just off the root-side verge
//     line, the tip reaches across toward the far verge.
//   computeFallenTree({ s, lat, halfWidth, speed, seed,
//                       vehicleHalfWidth?, suitability? }) →
//     null off the trunk, else { strength, severity, gripCut,
//     dragAdd, pushSide, tree, distanceM } — strength is the
//     falloff from the trunk segment, severity scales it by the
//     tree's bulk and impact speed, pushSide points away from
//     the trunk (the way a clip shoves the car).
//   nextFallenTree({ s, lat, halfWidth, seed, vehicleHalfWidth?,
//                    suitability?, horizonM? }) →
//     { tree, distanceM, recommendedMps, assistActive } | null
//     The nearest tree ahead whose trunk meets the car's band.
//   fallenTreeAvoidance({ s, lat, halfWidth, speed, seed,
//                         vehicleHalfWidth?, suitability? }) →
//     { laneOffsetM, tree, distanceM } | null — the lane that
//     clears the tip (for the steering assists), null when the
//     trunk spans the whole road and there is no line to step to.
//   createFallenTreeTracker() → { update(hit, speedMps) →
//     event | null, reset(), hits, lastHit }
//     Fires once per tree as the car meets the trunk at pace,
//     re-arming when the car leaves it (or the tracker resets,
//     as on a teleport — landing on a trunk is not hitting it).
//   fallenTreeLabel(location) → 'FALLEN TREE' | 'FALLEN TRUNK'
//     (offworld).

import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { villageLayout } from './villages.js';
import { crossingLayout } from './railCrossings.js';

export const FALLEN_TREE_BUCKET_M = 2400;
export const FALLEN_TREE_CHANCE = 0.62;          // per-bucket chance of a tree
export const FALLEN_TREE_MIN_LEN_M = 5.5;
export const FALLEN_TREE_MAX_LEN_M = 8.6;        // tip may near the far verge…
export const FALLEN_TREE_ROOT_PAST_M = 1.4;      // …from a root past this verge
export const FALLEN_TREE_HORIZON_M = 420;        // HUD warning horizon
export const FALLEN_TREE_ASSIST_M = 260;         // assists ease to the pace here
export const FALLEN_TREE_MIN_SUITABILITY = 0.22; // below this the woods stand
export const FALLEN_TREE_GRIP_CUT = 0.12;        // grip shed while scraping bark
export const FALLEN_TREE_DRAG = 0.45;            // drag at a clip's heart
export const FALLEN_TREE_HIT_STRENGTH = 0.2;     // tracker fires at/above this

const HIT_MIN_MPS = 2.5; // slower than this is just brushing past

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// How readily each hour's wind finds a rotten root: storms keep
// office hours only loosely, nights a little less than days.
const TIME_WIND = { midday: 1, sunset: 0.9, sunrise: 0.85, night: 0.75 };
// A tree comes down in moving air; dead-calm clear days rarely fell one.
const WEATHER_WIND = { cloudy: 1, clear: 0.35 };
// Wet, bare, winter woods and sodden autumn ground give way first.
const SEASON_WIND = { winter: 1, autumn: 0.85, spring: 0.7, summer: 0.35 };

/**
 * How readily the current scene fells trees, 0..1. A cloudy wet
 * autumn/winter day scores at the top; a clear summer midday stays
 * under the tree threshold; falling snow loads bare branches in
 * winter. Offworld trunks fall at a steady, modest rate under cloud.
 * Garbage in → quiet out.
 */
export function fallenTreeSuitability(input = {}) {
  if (!input || typeof input !== 'object') return 0;
  const time = TIME_WIND[input.timeOfDay];
  if (time === undefined) return 0; // no scene, no storm
  const weather = WEATHER_WIND[input.weather] !== undefined
    ? WEATHER_WIND[input.weather] : 0.35;
  if (input.location === 'offworld') {
    if (input.precipitation === 'snow') return 0.35;
    return clamp(0.65 * time * (weather > 0.5 ? 1 : 0.55), 0, 1);
  }
  const season = SEASON_WIND[input.season] !== undefined
    ? SEASON_WIND[input.season] : 0.5;
  let suit = time * weather * season;
  if (input.precipitation === 'rain') suit *= 1.25;
  else if (input.precipitation === 'snow') suit *= 1.1;
  return clamp(suit, 0, 1);
}

/** Pace to aim for past a tree of the given severity (≈31 → ≈22 km/h). */
export function fallenTreeRecommendedMps(severity) {
  const k = clamp(finiteOr(severity, 0.5), 0, 1);
  return 8.6 - k * 2.6;
}

/** Display name for the obstacle under the current biome. */
export function fallenTreeLabel(location) {
  return location === 'offworld' ? 'FALLEN TRUNK' : 'FALLEN TREE';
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

function bucketTree(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch runs through no timber
  const rng = createRNG(seed).fork(`fallentree:${bucket}`);
  if (rng.next() >= FALLEN_TREE_CHANCE) return null;
  const sCross = bucket * FALLEN_TREE_BUCKET_M + 300
    + rng.next() * (FALLEN_TREE_BUCKET_M - 600);
  if (crossesKeptGround(sCross - 20, sCross + 20, seed)) return null;
  return {
    id: `fallentree-${bucket}`,
    bucket,
    sCross,
    side: rng.next() < 0.5 ? -1 : 1, // verge the root stands on
    lengthM: FALLEN_TREE_MIN_LEN_M
      + rng.next() * (FALLEN_TREE_MAX_LEN_M - FALLEN_TREE_MIN_LEN_M),
    // Tilt along the road from purely lateral: -0.4..0.4 rad.
    angleRad: (rng.next() * 2 - 1) * 0.4,
    radiusM: 0.32 + rng.next() * 0.26,   // 0.32..0.58 m trunk radius
    severity: 0.55 + rng.next() * 0.45,  // 0.55..1, bulk of the timber
    spin: rng.next() * Math.PI * 2,      // branch/crown dressing seed
  };
}

/**
 * Trees intersecting [s0, s1]. Returns [] for empty/invalid windows
 * and never throws. The layout is scene-independent (the same tree
 * in every scene — fallenTreeSuitability decides whether today's
 * wind brings it down, exactly like the hail cells).
 */
export function fallenTreeLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / FALLEN_TREE_BUCKET_M));
  const last = Math.floor(s1 / FALLEN_TREE_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const t = bucketTree(b, sd);
    if (t && t.sCross >= s0 - 30 && t.sCross <= s1 + 30) out.push(t);
  }
  return out;
}

/**
 * The trunk's ends in road space for a road of half-width `hw`:
 * the root just past the root-side verge line, the tip reaching
 * across the tarmac (tilted along the road by the tree's angle).
 * The midpoint sits at sCross. Garbage in → a centred null-ish
 * segment at the origin is avoided by returning null.
 */
export function fallenTreeEndpoints(tree, halfWidthM) {
  if (!tree || !Number.isFinite(tree.sCross)) return null;
  const hw = finiteOr(halfWidthM, NaN);
  if (!Number.isFinite(hw) || hw <= 0.5) return null;
  const side = tree.side === -1 ? -1 : 1;
  const len = clamp(finiteOr(tree.lengthM, 6), 1, 20);
  const ang = clamp(finiteOr(tree.angleRad, 0), -1.2, 1.2);
  const rootLat = side * (hw + FALLEN_TREE_ROOT_PAST_M);
  const dLat = -side * Math.cos(ang) * len;
  const dS = Math.sin(ang) * len;
  const root = { s: tree.sCross - dS / 2, lat: rootLat };
  const tip = { s: tree.sCross + dS / 2, lat: rootLat + dLat };
  return {
    root, tip,
    latMin: Math.min(root.lat, tip.lat),
    latMax: Math.max(root.lat, tip.lat),
  };
}

// Distance from point (s, lat) to the trunk segment, plus the
// nearest point on it. The trunk is a segment in road space; the
// crown sprawl is dressing the collision circles cover visually.
function segmentDistance(tree, hw, s, lat) {
  const ends = fallenTreeEndpoints(tree, hw);
  if (!ends) return null;
  const { root, tip } = ends;
  const ds = tip.s - root.s;
  const dl = tip.lat - root.lat;
  const len2 = ds * ds + dl * dl;
  let t = 0;
  if (len2 > 1e-9) {
    t = clamp(((s - root.s) * ds + (lat - root.lat) * dl) / len2, 0, 1);
  }
  const nearS = root.s + ds * t;
  const nearLat = root.lat + dl * t;
  const dist = Math.hypot(s - nearS, lat - nearLat);
  return { dist, nearS, nearLat, ends };
}

function suitabilityOf(input) {
  if (input && Number.isFinite(input.suitability)) {
    return clamp(input.suitability, 0, 1);
  }
  return fallenTreeSuitability(input || {});
}

function treesNear(s, seed, spanM) {
  return fallenTreeLayout(Math.max(0, s - spanM), s + spanM, seed);
}

/**
 * What the car at (s, lat) is meeting, if anything. Null off the
 * trunk; on it, strength falls off from touching the bark to the
 * edge of the car's reach, and severity scales that by the tree's
 * bulk and the impact speed (what the thud/jolt/scrub read).
 */
export function computeFallenTree(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  const lat = finiteOr(input.lat, NaN);
  const hw = finiteOr(input.halfWidth, NaN);
  if (!Number.isFinite(s) || s < 0 || !Number.isFinite(lat)
    || !Number.isFinite(hw) || hw <= 0.5) return null;
  const suitability = suitabilityOf(input);
  if (suitability < FALLEN_TREE_MIN_SUITABILITY) return null;
  const seed = finiteOr(input.seed, 0) >>> 0;
  const speed = Math.abs(finiteOr(input.speed, 0));
  const vehHalf = clamp(finiteOr(input.vehicleHalfWidth, 0), 0, 2);
  const speedK = 0.3 + 0.7 * smoothstep(HIT_MIN_MPS, 25, speed);
  let best = null;
  for (const tree of treesNear(s, seed, 12)) {
    const seg = segmentDistance(tree, hw, s, lat);
    if (!seg) continue;
    const range = (tree.radiusM || 0.4) + vehHalf;
    if (seg.dist >= range) continue;
    const strength = clamp(1 - seg.dist / Math.max(0.05, range), 0, 1);
    if (strength <= 0.02) continue;
    const severity = clamp(
      strength * (tree.severity || 0.5) * speedK * (0.6 + 0.4 * suitability), 0, 1);
    // Shove away from the trunk: toward the car's own side of the
    // bark; dead-centre on the segment falls back to the tip side.
    const pushSide = lat >= seg.nearLat ? 1 : -1;
    const hit = {
      strength,
      severity,
      gripCut: clamp(strength * FALLEN_TREE_GRIP_CUT * (tree.severity || 0.5), 0, FALLEN_TREE_GRIP_CUT),
      dragAdd: strength * (tree.severity || 0.5) * FALLEN_TREE_DRAG,
      pushSide,
      distanceM: seg.dist,
      tree,
      suitability,
    };
    if (!best || hit.severity > best.severity) best = hit;
  }
  return best;
}

// Does a trunk's blocked span meet a car band centred at `lat`
// with the given half-width growing (plus a small margin)?
function bandMeetsTree(tree, hw, lat, vehHalf, margin = 0.3) {
  const ends = fallenTreeEndpoints(tree, hw);
  if (!ends) return false;
  const lo = ends.latMin - (tree.radiusM || 0.4) - margin;
  const hi = ends.latMax + (tree.radiusM || 0.4) + margin;
  return lat + vehHalf >= lo && lat - vehHalf <= hi;
}

/**
 * The nearest tree ahead whose trunk meets the car's band —
 * the HUD's warning and the assists' pace. Null in quiet woods.
 */
export function nextFallenTree(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  const hw = finiteOr(input.halfWidth, NaN);
  if (!Number.isFinite(s) || s < 0 || !Number.isFinite(hw) || hw <= 0.5) return null;
  const suitability = suitabilityOf(input);
  if (suitability < FALLEN_TREE_MIN_SUITABILITY) return null;
  const seed = finiteOr(input.seed, 0) >>> 0;
  const lat = finiteOr(input.lat, 0);
  const vehHalf = clamp(finiteOr(input.vehicleHalfWidth, 0.9), 0, 2);
  const horizon = clamp(finiteOr(input.horizonM, FALLEN_TREE_HORIZON_M), 0, 1200);
  const ahead = fallenTreeLayout(s - 30, s + horizon, seed)
    .filter((t) => t.sCross >= s - 30 && bandMeetsTree(t, hw, lat, vehHalf))
    .sort((a, b) => a.sCross - b.sCross);
  if (!ahead.length) return null;
  const tree = ahead[0];
  const distanceM = Math.max(0, tree.sCross - s);
  return {
    tree,
    distanceM,
    recommendedMps: fallenTreeRecommendedMps(tree.severity),
    assistActive: distanceM <= FALLEN_TREE_ASSIST_M,
    suitability,
  };
}

/**
 * The lane that clears the next tree ahead in the car's band —
 * past its tip, on the road — or null when the trunk spans the
 * whole road (brace at the signed pace; the verge past the root
 * is the manual driver's own escape, as off-road always is).
 */
export function fallenTreeAvoidance(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  const hw = finiteOr(input.halfWidth, NaN);
  if (!Number.isFinite(s) || s < 0 || !Number.isFinite(hw) || hw <= 0.6) return null;
  const suitability = suitabilityOf(input);
  if (suitability < FALLEN_TREE_MIN_SUITABILITY) return null;
  const seed = finiteOr(input.seed, 0) >>> 0;
  const lat = finiteOr(input.lat, 0);
  const speed = Math.abs(finiteOr(input.speed, 0));
  const vehHalf = clamp(finiteOr(input.vehicleHalfWidth, 0.9), 0, 2);
  const horizon = clamp(18 + speed * 1.6, 26, 95);
  const trees = fallenTreeLayout(s, s + horizon, seed)
    .filter((t) => bandMeetsTree(t, hw, lat, vehHalf));
  for (const tree of trees) {
    const ends = fallenTreeEndpoints(tree, hw);
    if (!ends) continue;
    const r = tree.radiusM || 0.4;
    const clear = r + vehHalf + 0.55;
    const limit = hw - vehHalf - 0.3;
    if (limit < -hw) continue;
    // Past the tip (the far-side gap) and, in the rare geometry
    // where the root stands near the shoulder, past the root too.
    const candidates = [ends.latMin - clear, ends.latMax + clear]
      .filter((c) => c >= -limit && c <= limit);
    if (!candidates.length) return null; // spans the road — brace, don't swerve
    candidates.sort((a, b) => Math.abs(a - lat) - Math.abs(b - lat));
    return {
      laneOffsetM: candidates[0],
      tree,
      distanceM: Math.max(0, tree.sCross - s),
    };
  }
  return null;
}

/**
 * Once-per-tree strike detection. Feed it the computeFallenTree
 * result (or null) and the car's speed each step; it returns an
 * event the first step the car is well onto the trunk at pace,
 * and stays quiet until the car has left that tree (or the
 * tracker is reset, as on a teleport — landing on a trunk must
 * not count as hitting it).
 */
export function createFallenTreeTracker() {
  let activeId = null;
  const tracker = {
    hits: 0,
    lastHit: null,
    update(hit, speedMps) {
      if (!hit || !hit.tree) {
        activeId = null;
        return null;
      }
      const id = hit.tree.id;
      if (id === activeId) return null;
      if (hit.strength < FALLEN_TREE_HIT_STRENGTH) return null;
      if (Math.abs(finiteOr(speedMps, 0)) < HIT_MIN_MPS) {
        activeId = id; // brushed past slowly: remember it, no thud
        return null;
      }
      activeId = id;
      const event = {
        kind: 'fallentree',
        tree: hit.tree,
        strength: hit.strength,
        severity: hit.severity,
        pushSide: hit.pushSide,
        relSpeedMps: Math.abs(finiteOr(speedMps, 0)),
      };
      tracker.hits += 1;
      tracker.lastHit = event;
      return event;
    },
    reset() {
      activeId = null;
      tracker.lastHit = null;
    },
  };
  return tracker;
}
