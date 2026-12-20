// Blazeroads — localized fog banks (PURE: no three.js, no DOM).
//
// Fog used to be a property of the whole scene: one global density from
// the palette, the same on every straight and inside every valley. Now
// seeded banks of mist settle on stretches of the road — thickest at
// sunrise, sunset and under cloud in spring, autumn and winter — and
// the driver meets them as places: an advance FOG board, a wall of
// pale murk swallowing the road ahead, visibility collapsing to a
// hundred metres or so at the bank's heart, then clearing as suddenly
// as it came. Ease off to the pace the murk allows (the HUD names the
// visibility and that pace while you are in it), and the road opens up
// again on the far side.
//
//   fogSuitability({ season, timeOfDay, weather, location? }) → 0..1
//     How misty the current scene runs: dawn/sunset and cloud breed
//     fog, a clear summer midday grows essentially none.
//   fogBankLayout(s0, s1, seed) →
//     [{ id, bucket, s0, s1, sMid, lengthM, side, peak, peakDensity }]
//     One possible bank per 1500 m bucket (fork of the drive seed, so
//     the same bank sits in the picture, the fog and the HUD), never in
//     the first bucket, and spaced so banks never overlap.
//   computeFogBank({ s, seed, season, timeOfDay, weather, location?,
//                    baseFogDensity? }) →
//     { bank, phase: 'approach'|'inside'|null, inside, approaching,
//       distanceM, strength, suitability, fogDensity, visibilityM,
//       recommendedMps, assistActive }
//     Stateless per-frame query. Inside a bank, `strength` (0..1) and
//     the absolute `fogDensity` ramp smoothly in over the bank's edges
//     so driving into the murk thickens it gradually instead of
//     snapping; `recommendedMps` is the pace the bank's worst visibility
//     allows, ready for the HUD and the assists. Garbage in → quiet out.

import { createRNG } from './rng.js';

export const FOG_BANK_BUCKET_M = 1500;
export const FOG_BANK_CHANCE = 0.6;         // per-bucket chance of a bank
export const FOG_BANK_MIN_LEN_M = 140;
export const FOG_BANK_MAX_LEN_M = 280;
export const FOG_BANK_APPROACH_M = 450;     // HUD warning horizon
export const FOG_BANK_ASSIST_M = 300;       // assists start easing off here
export const FOG_BANK_EDGE_M = 32;          // murk thickens/clears over this
export const FOG_MIN_SUITABILITY = 0.12;    // below this the scene grows no banks
export const FOG_PEAK_DENSITY_MIN = 0.0095; // FogExp2 density at a bank's heart…
export const FOG_PEAK_DENSITY_MAX = 0.015;  // …for its thinnest..thickest banks

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// How readily each hour breeds ground mist (before the other scales).
const TIME_MIST = { sunrise: 1, sunset: 0.8, night: 0.55, midday: 0.25 };
// Cloud traps the moisture near the ground; clear air stays thin.
const WEATHER_MIST = { cloudy: 1, clear: 0.55 };
// Mist belongs to the damp seasons; high summer rarely grows it.
const SEASON_MIST = { spring: 1, autumn: 0.92, winter: 0.85, summer: 0.35 };

/**
 * How misty the current scene runs, 0..1. A clear summer midday scores
 * ~0.05 (no banks), a cloudy spring sunrise a full 1.
 */
export function fogSuitability(input = {}) {
  if (!input || typeof input !== 'object') return 0;
  const time = TIME_MIST[input.timeOfDay];
  if (time === undefined) return 0; // no scene, no mist
  const weather = WEATHER_MIST[input.weather] !== undefined ? WEATHER_MIST[input.weather] : 0.55;
  const season = SEASON_MIST[input.season] !== undefined ? SEASON_MIST[input.season] : 0.6;
  const offworld = input.location === 'offworld' ? 0.8 : 1;
  return clamp(time * weather * season * offworld, 0, 1);
}

function bucketBank(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch is always bank-free
  const rng = createRNG(seed).fork(`fogbank:${bucket}`);
  if (rng.next() >= FOG_BANK_CHANCE) return null;
  const lengthM = FOG_BANK_MIN_LEN_M
    + rng.next() * (FOG_BANK_MAX_LEN_M - FOG_BANK_MIN_LEN_M);
  // Offset keeps the bank inside its bucket with ≥250 m clear of both
  // neighbours, so banks in adjacent buckets can never overlap.
  const maxOff = FOG_BANK_BUCKET_M - 500 - lengthM;
  const s0 = bucket * FOG_BANK_BUCKET_M + 250 + rng.next() * Math.max(0, maxOff);
  const peak = 0.45 + rng.next() * 0.55; // 0.45..1, how thick this bank sits
  return {
    id: `fog-${bucket}`,
    bucket,
    s0, s1: s0 + lengthM, sMid: s0 + lengthM / 2, lengthM,
    side: rng.next() < 0.5 ? -1 : 1, // verge the advance board stands on
    peak,
    peakDensity: FOG_PEAK_DENSITY_MIN + peak * (FOG_PEAK_DENSITY_MAX - FOG_PEAK_DENSITY_MIN),
  };
}

/**
 * Banks intersecting [s0, s1]. Returns [] for empty/invalid windows and
 * never throws. The layout is scene-independent (the same bank in every
 * scene — fogSuitability decides whether today's air grows it).
 */
export function fogBankLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / FOG_BANK_BUCKET_M));
  const last = Math.floor(s1 / FOG_BANK_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const bank = bucketBank(b, sd);
    if (bank && bank.s1 >= s0 && bank.s0 <= s1) out.push(bank);
  }
  return out;
}

// The bank holding s, if any (layout window of ±1 m around the car).
export function fogBankAt(s, seed = 0) {
  if (!Number.isFinite(s)) return null;
  return fogBankLayout(Math.max(0, s - 1), s + 1, seed)[0] || null;
}

// FogExp2 transmittance e^(-(d·density)²) hits 5% at d ≈ 1.73/density:
// a practical "you can just make it out" visibility for the murk.
function visibilityForDensity(density) {
  if (!Number.isFinite(density) || density <= 0) return Infinity;
  return 1.73 / density;
}

// A pace that keeps stopping sight inside the visibility the bank's
// heart allows, bounded so thin banks barely ask and thick ones ask a lot.
function recommendedForVisibility(visibilityM) {
  if (!Number.isFinite(visibilityM)) return 28;
  return clamp(visibilityM * 0.11, 5, 28);
}

const EMPTY = {
  bank: null, phase: null, inside: false, approaching: false,
  distanceM: Infinity, strength: 0, suitability: 0,
  fogDensity: null, visibilityM: Infinity, recommendedMps: null,
  assistActive: false,
};

/**
 * The fog picture at road position `s` on this seed in this scene.
 * Pure and stateless: safe to call per sim step, garbage in → quiet out.
 * `fogDensity` is null when no bank is active (the scene's own fog
 * rules); while inside it is the absolute FogExp2 density the murk
 * asks for, already ramped by the bank's edge envelope.
 */
export function computeFogBank(input = {}) {
  if (!input || typeof input !== 'object') return { ...EMPTY };
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s) || s < 0) return { ...EMPTY };
  const seed = finiteOr(input.seed, 0) >>> 0;
  const suitability = fogSuitability(input);
  if (suitability < FOG_MIN_SUITABILITY) return { ...EMPTY, suitability };

  const current = fogBankAt(s, seed);
  let bank = current;
  let distanceM = 0;
  if (!current) {
    const ahead = fogBankLayout(s, s + FOG_BANK_APPROACH_M, seed)
      .find((b) => b.s0 > s);
    if (!ahead) return { ...EMPTY, suitability };
    bank = ahead;
    distanceM = ahead.s0 - s;
  }
  const inside = Boolean(current);

  const baseRaw = finiteOr(input.baseFogDensity, NaN);
  const base = Number.isFinite(baseRaw) && baseRaw > 0 ? baseRaw : 0.0012;

  // The bank at its thickest under today's suitability: what lies ahead
  // (and what an assist should already be easing toward), even while
  // the car is still in clear air outside the murk.
  const peakFogDensity = Math.max(base, base + (bank.peakDensity - base) * suitability);
  const peakVisibilityM = visibilityForDensity(peakFogDensity);
  const recommendedMps = recommendedForVisibility(peakVisibilityM);

  // Edge envelope: the murk thickens over FOG_BANK_EDGE_M at both ends
  // so entering/leaving reads as drifting into fog, not flipping a switch.
  let envelope = 0;
  let fogDensity = base;
  if (inside) {
    const fromStart = smoothstep(bank.s0, bank.s0 + FOG_BANK_EDGE_M, s);
    const toEnd = smoothstep(bank.s1, bank.s1 - FOG_BANK_EDGE_M, s);
    envelope = Math.min(fromStart, toEnd);
    fogDensity = base + (bank.peakDensity - base) * suitability * envelope;
    fogDensity = Math.max(base, fogDensity);
  }

  return {
    bank,
    phase: inside ? 'inside' : 'approach',
    inside,
    approaching: !inside,
    distanceM,
    strength: bank.peak * suitability * envelope,
    suitability,
    // Outside the murk the scene's own fog rules (null); inside, the
    // absolute density the bank asks for right here.
    fogDensity: inside ? fogDensity : null,
    visibilityM: inside ? visibilityForDensity(fogDensity) : peakVisibilityM,
    recommendedMps,
    assistActive: inside || distanceM <= FOG_BANK_ASSIST_M,
  };
}
