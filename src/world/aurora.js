// Blazeroads — aurora displays & offworld veil lights (PURE: no
// three.js, no DOM).
//
// A clear night used to be the empty sky: stars, road, headlights,
// and nothing overhead worth slowing for. Now seeded aurora
// displays own whole stretches of night road — curtains of green
// light rippling above one verge (pale violet veil lights
// offworld) — so a winter night drive gains a destination to look
// up for instead of only bends lit by the dipped beam. Each
// display hangs over a seeded stretch of road a few hundred
// metres long; the HUD names the next one from 1200 m out
// (`AURORA AHEAD · IN 210m`), the curtains swell as you draw into
// the stretch, and entering it chimes softly once per display
// (`AURORA OVERHEAD`, with the metres still to clear) — sky
// company, not an obstacle. Still zen rules — nothing to fail, no
// pace demanded. Displays need darkness and clear air: hills
// nights only (winter strongest, summer faintest, cloud and
// falling precipitation killing the show), while offworld veil
// lights also shimmer at dusk. Displays never hang over a tunnel
// bore, a bridge deck, a village or the rails, where the
// interesting thing is down on the road.
//
//   auroraSuitability({ season, timeOfDay, weather, location,
//                       precipitation? }) → 0..1
//     How readily the current scene lights the sky: clear hills
//     nights score full marks (winter best), daytime and falling
//     rain or snow draw nothing; offworld veils also glow at dusk.
//   auroraLayout(s0, s1, seed) →
//     [{ id, bucket, s0, s1, sAt, lengthM, intensity, side,
//        widthM, heightM, baseAltM, hueShift, curtains, phase }]
//     One possible display per 3600 m bucket (fork of the drive
//     seed, stable per drive), never in the opening bucket,
//     rejected whole where it would hang over kept ground. `s0`-
//     `s1` is the stretch of road the display owns; `sAt` its
//     centre, where the view anchors the curtains.
//   auroraStrength(display, s, suitability) → 0..1
//     How solidly a display draws at road position s: it swells
//     over the long approach, holds through the stretch, and
//     settles away behind you.
//   computeAurora({ s, seed, season, timeOfDay, weather, location,
//                   precipitation?, horizonM? }) →
//     null outside display weather or beyond the horizon, else
//     { display, distanceM, remainingM, inside, ahead, strength,
//       suitability } — the display the car is inside, or the
//     nearest one ahead.
//   auroraCurtainWave(display, timeS, across01, curtainIndex?) →
//     -1..1 — the deterministic ripple the view hangs on each
//     curtain, so the picture and the logic always agree.
//   createAuroraTracker() → { update(hit) → event | null,
//     passed, lastEvent, reset() }
//     Fires once per display as the car enters its stretch; a
//     reset (a teleport landing inside one) holds fire until the
//     car has left that display behind.
//   auroraLabel(location) → 'AURORA' | 'VEIL LIGHT' (offworld).

import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { villageLayout } from './villages.js';
import { crossingLayout } from './railCrossings.js';

export const AURORA_BUCKET_M = 3600;
export const AURORA_CHANCE = 0.75;             // per-bucket chance of a display
export const AURORA_HORIZON_M = 1200;          // HUD "ahead" naming horizon
export const AURORA_MIN_SUITABILITY = 0.3;     // below this the sky stays dark
export const AURORA_APPROACH_M = 1000;         // approach swell, metres ahead of s0
export const AURORA_EXIT_M = 250;              // settle-away tail past s1
export const AURORA_EDGE_M = 120;              // soft edge inside the stretch
export const AURORA_MIN_LENGTH_M = 500;
export const AURORA_MAX_LENGTH_M = 900;

const TIME_LIFT = { sunrise: 0.12, midday: 0, sunset: 0.18, night: 1 };
const TIME_LIFT_OFFWORLD = { sunrise: 0.4, midday: 0.15, sunset: 0.65, night: 1 };
const WEATHER_LIFT = { clear: 1, cloudy: 0.15 };
const WEATHER_LIFT_OFFWORLD = { clear: 1, cloudy: 0.35 };
const SEASON_LIFT = { spring: 0.7, summer: 0.35, autumn: 0.85, winter: 1 };

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

/**
 * How readily the current scene lights the sky, 0..1. Darkness and
 * clear air are the medium: a clear winter night is prime display
 * weather, daytime and falling precipitation draw nothing. Hills
 * displays are a night spectacle only; offworld veil lights also
 * shimmer at dusk. Garbage in → quiet out (no scene, no display).
 */
export function auroraSuitability(input = {}) {
  if (!input || typeof input !== 'object') return 0;
  const offworld = input.location === 'offworld';
  const time = (offworld ? TIME_LIFT_OFFWORLD : TIME_LIFT)[input.timeOfDay];
  if (time === undefined) return 0; // no scene, no display
  if (input.precipitation === 'rain' || input.precipitation === 'snow') return 0;
  if (offworld) {
    const weather = WEATHER_LIFT_OFFWORLD[input.weather] !== undefined
      ? WEATHER_LIFT_OFFWORLD[input.weather] : 1;
    return clamp(time * weather * 0.95, 0, 1);
  }
  const weather = WEATHER_LIFT[input.weather] !== undefined ? WEATHER_LIFT[input.weather] : 1;
  const season = SEASON_LIFT[input.season] !== undefined ? SEASON_LIFT[input.season] : 0.7;
  return clamp(time * weather * season, 0, 1);
}

/** Display name for the light show under the current biome. */
export function auroraLabel(location) {
  return location === 'offworld' ? 'VEIL LIGHT' : 'AURORA';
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

function bucketDisplay(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch runs under a plain sky
  const rng = createRNG(seed).fork(`aurora:${bucket}`);
  if (rng.next() >= AURORA_CHANCE) return null;
  const lengthM = AURORA_MIN_LENGTH_M
    + rng.next() * (AURORA_MAX_LENGTH_M - AURORA_MIN_LENGTH_M);
  const s0 = bucket * AURORA_BUCKET_M + 350
    + rng.next() * (AURORA_BUCKET_M - 700 - lengthM);
  const s1 = s0 + lengthM;
  if (crossesKeptGround(s0, s1, seed)) return null;
  return {
    id: `aurora-${bucket}`,
    bucket,
    s0,
    s1,
    sAt: s0 + lengthM / 2,
    lengthM,
    intensity: 0.75 + rng.next() * 0.25,       // how boldly this display draws
    side: rng.next() < 0.5 ? -1 : 1,           // which verge the curtains hang over
    widthM: 600 + rng.next() * 500,            // span across the sky
    heightM: 120 + rng.next() * 130,           // curtain height
    baseAltM: 90 + rng.next() * 90,            // altitude of the curtain foot
    hueShift: rng.next(),                      // 0..1 colour drift for the view
    curtains: 2 + Math.floor(rng.next() * 2),  // 2–3 draped curtains
    phase: rng.next() * Math.PI * 2,
  };
}

/**
 * Displays intersecting [s0, s1]. Returns [] for empty/invalid
 * windows and never throws. The layout is scene-independent (the
 * same display in every scene — auroraSuitability decides whether
 * tonight's sky puts one up).
 */
export function auroraLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / AURORA_BUCKET_M));
  const last = Math.floor(s1 / AURORA_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const d = bucketDisplay(b, sd);
    if (d && d.s1 >= s0 - 40 && d.s0 <= s1 + 40) out.push(d);
  }
  out.sort((a, b) => a.s0 - b.s0);
  return out;
}

/**
 * How solidly a display draws at road position s: nothing at the
 * far end of the approach, swelling to full as the stretch nears,
 * holding (with soft edges) through the stretch, then settling
 * away over the tail behind s1. Scaled by the scene's suitability
 * and the display's own seeded intensity.
 */
export function auroraStrength(display, s, suitability) {
  if (!display || typeof display !== 'object') return 0;
  const s0 = finiteOr(display.s0, NaN);
  const s1 = finiteOr(display.s1, NaN);
  const pos = finiteOr(s, NaN);
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0 || !Number.isFinite(pos)) return 0;
  const peak = clamp(finiteOr(suitability, 0), 0, 1)
    * clamp(finiteOr(display.intensity, 1), 0, 1);
  if (peak <= 0) return 0;
  let envelope;
  if (pos < s0) {
    envelope = clamp(1 - (s0 - pos) / AURORA_APPROACH_M, 0, 1);
  } else if (pos > s1) {
    envelope = clamp(1 - (pos - s1) / AURORA_EXIT_M, 0, 1);
  } else {
    const edge = Math.max(1, Math.min(AURORA_EDGE_M, (s1 - s0) / 2));
    envelope = clamp(Math.min((pos - s0) / edge, (s1 - pos) / edge), 0, 1);
  }
  return peak * envelope;
}

/**
 * The display the car is inside, or the nearest one ahead inside
 * the horizon, if the current scene is display weather.
 * `distanceM` reads metres to the stretch's near edge (0 while
 * inside); `remainingM` reads the metres of display still to
 * cross while inside. Null when the sky is dark tonight.
 */
export function computeAurora(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s) || s < 0) return null;
  const suitability = auroraSuitability(input);
  if (suitability < AURORA_MIN_SUITABILITY) return null;
  const horizon = clamp(finiteOr(input.horizonM, AURORA_HORIZON_M), 0, 2500);
  const seed = finiteOr(input.seed, 0) >>> 0;
  const displays = auroraLayout(
    Math.max(0, s - AURORA_EXIT_M - 60), s + horizon + AURORA_MAX_LENGTH_M + 60, seed);
  let best = null;
  for (const display of displays) {
    const inside = s >= display.s0 && s <= display.s1;
    const ahead = s < display.s0;
    const distanceM = ahead ? display.s0 - s : 0;
    if (!inside && !ahead) continue; // already past this display's tail edge
    if (!inside && distanceM > horizon) continue;
    const strength = auroraStrength(display, s, suitability);
    if (strength <= 0 && !inside) continue;
    const candidate = {
      display,
      aurora: display,
      distanceM,
      remainingM: inside ? Math.max(0, display.s1 - s) : display.lengthM,
      inside,
      overhead: inside,
      ahead,
      strength,
      suitability,
    };
    if (!best
      || (candidate.inside && !best.inside)
      || (candidate.inside === best.inside && candidate.distanceM < best.distanceM)) {
      best = candidate;
    }
  }
  return best;
}

/**
 * The deterministic ripple hung on a curtain: a slow broad sway
 * plus a quicker spoken shimmer, offset per curtain so the drapes
 * never move as one flat sheet. `across01` runs 0..1 along the
 * curtain's span. Pure — the view samples the same wave the
 * tests pin down.
 */
export function auroraCurtainWave(display, timeS, across01, curtainIndex = 0) {
  const t = finiteOr(timeS, 0);
  const across = clamp(finiteOr(across01, 0.5), 0, 1);
  const phase = display && Number.isFinite(display.phase) ? display.phase : 0;
  const curtain = finiteOr(curtainIndex, 0);
  const sway = Math.sin(across * Math.PI * 2.2 + t * 0.11 + phase + curtain * 1.7);
  const shimmer = Math.sin(across * 13.0 - t * 0.23 + phase * 2.0 + curtain * 0.9);
  return clamp(sway * 0.62 + shimmer * 0.38, -1, 1);
}

/**
 * Fine ray striping across a curtain, 0.55..1: the bright
 * filaments that run down an aurora drape, drifting slowly with
 * time. Pure, like the wave.
 */
export function auroraRayShade(display, timeS, across01) {
  const t = finiteOr(timeS, 0);
  const across = clamp(finiteOr(across01, 0.5), 0, 1);
  const phase = display && Number.isFinite(display.phase) ? display.phase : 0;
  return 0.775 + 0.225 * Math.sin(across * 90 + Math.sin(t * 0.3 + phase) * 2.0 + phase);
}

/**
 * Once-per-display entry detection. Feed it the computeAurora
 * result (or null) each step; it returns an event the first step
 * the car is inside a display, and stays quiet for that display
 * until the car has left it (a null hit or a different display).
 * After a reset — a teleport landing inside a display — fire is
 * held until the car has left that display behind, so landing
 * under one is not entering one.
 */
export function createAuroraTracker() {
  let countedId = null;
  let heldId = null; // display under a post-reset hold-off
  let holdPending = false; // the next entry is a landing
  const tracker = {
    passed: 0,
    lastEvent: null,
    update(hit) {
      if (!hit || !(hit.display || hit.aurora)) {
        countedId = null;
        heldId = null;
        holdPending = false;
        return null;
      }
      const display = hit.display || hit.aurora;
      const id = display.id;
      if (heldId !== null) {
        if (id !== heldId) heldId = null; // left the held display behind
        else if (!hit.inside) heldId = null; // …or it left the stretch behind
        else return null; // still sitting in the landing display: no entry
      } else if (holdPending && hit.inside) {
        heldId = id;
        holdPending = false;
        return null;
      }
      if (id === countedId || !hit.inside) return null;
      countedId = id;
      tracker.passed += 1;
      const event = { kind: 'aurora-entered', display, aurora: display };
      tracker.lastEvent = event;
      return event;
    },
    reset() {
      countedId = null;
      heldId = null;
      holdPending = true; // the next entry is a landing, not a sighting
      tracker.lastEvent = null;
    },
  };
  return tracker;
}
