// Blazeroads — rainbows & offworld spectral arcs (PURE: no
// three.js, no DOM).
//
// A rain shower used to be only weather to get through: grey sky,
// wet tarmac, spray. Now seeded sun-showers put a bow over the
// road — a banded arc footed on both verges with its crown a
// hundred metres up (pale prism fans offworld) — so a wet drive
// gains the one bright thing the rain was hiding, and somewhere
// worth driving toward instead of only bends to get through. Each
// bow stands across the tarmac at its seeded stretch of road; the
// HUD names the next one from 900 m out (`RAINBOW AHEAD · IN
// 210m`, a prism fan offworld), and driving through the plane of
// the arc chimes softly once per bow (`RAINBOW OVERHEAD`). Still
// zen rules — nothing to fail, no pace demanded, the bow is
// company, not an obstacle. Bows need rain to refract and low sun
// to shine: spring and autumn showers at sunrise or sunset bow
// brightest, a midday shower bows paler, hills nights bow never,
// and offworld prism fans glow after dark besides. Bows never
// stand over a tunnel bore, a bridge deck, a village or the
// rails, where the interesting thing is down on the road.
//
//   rainbowSuitability({ season, timeOfDay, weather, location,
//                        precipitation? }) → 0..1
//     How readily the current scene bows: rain is required (no
//     shower, no bow), low sun beats midday, cloud alone never
//     bows, snow never bows. Offworld fans also shimmer at night.
//   rainbowLayout(s0, s1, seed) →
//     [{ id, bucket, sAt, radiusM, bandM, intensity, doubleBow,
//        phase }]
//     One possible bow per 2800 m bucket (fork of the drive seed,
//     stable per drive), never in the opening bucket, rejected
//     whole where it would stand over kept ground. `sAt` is the
//     plane of the arc; `radiusM` its radius to the outer band.
//   computeRainbow({ s, seed, season, timeOfDay, weather,
//                    location, precipitation?, horizonM? }) →
//     null outside shower weather or beyond the horizon, else
//     { rainbow, distanceM, overhead, suitability } — the nearest
//     bow whose plane is ahead of (or just abeam) the car.
//   rainbowOpacity({ distanceM, suitability, intensity? }) → 0..1
//     How solidly a bow draws at a given distance: transparent at
//     the horizon and again as the car reaches the plane itself
//     (so driving through the bow never clips a hard edge), full
//     strength on the approach between.
//   createRainbowTracker() → { update(hit) → event | null,
//     passed, lastEvent, reset() }
//     Fires once per bow as the car passes through its plane; a
//     reset (a teleport landing in a bow) holds fire until the
//     car has left that bow's neighbourhood again.
//   rainbowLabel(location) → 'RAINBOW' | 'PRISM FAN' (offworld).

import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { villageLayout } from './villages.js';
import { crossingLayout } from './railCrossings.js';

export const RAINBOW_BUCKET_M = 2800;
export const RAINBOW_CHANCE = 0.65;            // per-bucket chance of a bow
export const RAINBOW_HORIZON_M = 900;          // HUD "ahead" warning horizon
export const RAINBOW_PASS_M = 12;              // abeam window that counts as through
export const RAINBOW_MIN_SUITABILITY = 0.25;   // below this the sky stays bowless
export const RAINBOW_BANDS = 6;                // colour bands (see rainbowView)

const TIME_LIFT = { sunrise: 1, midday: 0.55, sunset: 0.95, night: 0 };
const TIME_LIFT_OFFWORLD = { sunrise: 0.9, midday: 0.5, sunset: 0.95, night: 0.8 };
const SEASON_LIFT = { spring: 1, summer: 0.7, autumn: 1, winter: 0.35 };

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

/**
 * How readily the current scene throws a bow, 0..1. Rain is the
 * refracting medium: without falling rain there is nothing to bow
 * in, however low the sun. With rain, a low sun (sunrise, sunset)
 * bows brightest and midday palest; snow and dry air bow never.
 * Offworld prism fans shimmer after dark as well as by day.
 * Garbage in → quiet out (no scene, no bow).
 */
export function rainbowSuitability(input = {}) {
  if (!input || typeof input !== 'object') return 0;
  const offworld = input.location === 'offworld';
  const time = (offworld ? TIME_LIFT_OFFWORLD : TIME_LIFT)[input.timeOfDay];
  if (time === undefined) return 0; // no scene, no bow
  if (input.precipitation !== 'rain') return 0; // no shower, no bow
  const season = SEASON_LIFT[input.season] !== undefined ? SEASON_LIFT[input.season] : 0.7;
  return clamp(time * season, 0, 1);
}

/** Display name for the bow under the current biome. */
export function rainbowLabel(location) {
  return location === 'offworld' ? 'PRISM FAN' : 'RAINBOW';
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

function bucketRainbow(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch runs under a plain sky
  const rng = createRNG(seed).fork(`rainbow:${bucket}`);
  if (rng.next() >= RAINBOW_CHANCE) return null;
  const sAt = bucket * RAINBOW_BUCKET_M + 350
    + rng.next() * (RAINBOW_BUCKET_M - 700);
  if (crossesKeptGround(sAt - 25, sAt + 25, seed)) return null;
  return {
    id: `rainbow-${bucket}`,
    bucket,
    sAt,
    radiusM: 95 + rng.next() * 80,             // crown height to the outer band
    bandM: 3.5 + rng.next() * 3.5,             // one colour band's width
    intensity: 0.75 + rng.next() * 0.25,       // how boldly this bow draws
    doubleBow: rng.next() < 0.3,               // a fainter reversed mate outside
    phase: rng.next() * Math.PI * 2,
  };
}

/**
 * Bows intersecting [s0, s1]. Returns [] for empty/invalid windows
 * and never throws. The layout is scene-independent (the same bow
 * in every scene — rainbowSuitability decides whether today's
 * shower puts one up).
 */
export function rainbowLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / RAINBOW_BUCKET_M));
  const last = Math.floor(s1 / RAINBOW_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const rb = bucketRainbow(b, sd);
    if (rb && rb.sAt >= s0 - 40 && rb.sAt <= s1 + 40) out.push(rb);
  }
  out.sort((a, b) => a.sAt - b.sAt);
  return out;
}

/**
 * How solidly a bow draws when its plane is `distanceM` ahead (or
 * just abeam): nothing at the horizon, full strength through the
 * long approach, and nothing again in the last metres before the
 * plane — the car drives *through* the bow, so the arc must let go
 * before it can clip. Behind the plane (distanceM < 0 beyond the
 * pass window) it stays gone.
 */
export function rainbowOpacity(input = {}) {
  if (!input || typeof input !== 'object') return 0;
  const distance = finiteOr(input.distanceM, NaN);
  if (!Number.isFinite(distance)) return 0;
  const peak = clamp(finiteOr(input.suitability, 0)
    * clamp(finiteOr(input.intensity, 1), 0, 1), 0, 1);
  if (peak <= 0) return 0;
  const horizon = RAINBOW_HORIZON_M;
  if (distance < -RAINBOW_PASS_M || distance > horizon) return 0;
  const fadeIn = clamp((horizon - distance) / 400, 0, 1);        // 0 at horizon → 1 by 500 m out
  const fadeOut = clamp(distance / 26, 0, 1);                    // 1 beyond 26 m out → 0 at the plane
  return peak * Math.min(fadeIn, fadeOut);
}

/**
 * The nearest bow ahead of (or just abeam) the car inside the
 * horizon, if the current scene is shower weather. `distanceM`
 * reads metres to the plane of the arc; `overhead` is true while
 * the car is within RAINBOW_PASS_M of that plane. Null when the
 * sky carries no bow today.
 */
export function computeRainbow(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s) || s < 0) return null;
  const suitability = rainbowSuitability(input);
  if (suitability < RAINBOW_MIN_SUITABILITY) return null;
  const horizon = clamp(finiteOr(input.horizonM, RAINBOW_HORIZON_M), 0, 1500);
  const seed = finiteOr(input.seed, 0) >>> 0;
  const bows = rainbowLayout(Math.max(0, s - 60), s + horizon + 60, seed);
  let best = null;
  for (const rainbow of bows) {
    const ds = rainbow.sAt - s;
    if (ds < -RAINBOW_PASS_M || ds > horizon) continue;
    const candidate = {
      rainbow,
      bow: rainbow,
      distanceM: Math.max(0, ds),
      overhead: Math.abs(ds) <= RAINBOW_PASS_M,
      suitability,
    };
    if (!best || candidate.distanceM < best.distanceM) best = candidate;
  }
  return best;
}

/**
 * Once-per-bow through-pass detection. Feed it the computeRainbow
 * result (or null) each step; it returns an event the first step
 * the car is in a bow's plane, and stays quiet for that bow until
 * the car has left its neighbourhood (a null hit or a different
 * bow). After a reset — a teleport landing in a bow — fire is held
 * until the car has left that bow behind, so landing inside one
 * is not a sighting either.
 */
export function createRainbowTracker() {
  let countedId = null;
  let heldId = null; // bow under a post-reset hold-off
  let holdPending = false; // the next overhead bow is a landing
  const tracker = {
    passed: 0,
    lastEvent: null,
    update(hit) {
      if (!hit || !(hit.rainbow || hit.bow)) {
        countedId = null;
        heldId = null;
        holdPending = false;
        return null;
      }
      const bow = hit.rainbow || hit.bow;
      const id = bow.id;
      if (heldId !== null) {
        if (id !== heldId) heldId = null; // left the held bow behind
        else if (!hit.overhead) heldId = null; // …or it left the plane behind
        else return null; // still sitting in the landing bow: no sighting
      } else if (holdPending && hit.overhead) {
        heldId = id;
        holdPending = false;
        return null;
      }
      if (id === countedId || !hit.overhead) return null;
      countedId = id;
      tracker.passed += 1;
      const event = { kind: 'rainbow-overhead', rainbow: bow, bow };
      tracker.lastEvent = event;
      return event;
    },
    reset() {
      countedId = null;
      heldId = null;
      holdPending = true; // the next overhead bow is a landing, not a sighting
      tracker.lastEvent = null;
    },
  };
  return tracker;
}
