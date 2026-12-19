// Blazeroads — crosswind gusts (PURE: no three.js, no DOM).
//
// Until now the weather only changed how the road looked and gripped:
// cloudy skies never actually pushed the car. Now a seeded field of
// gust cells along the road shoves the car sideways — the field is a
// function of road distance s (plus the drive seed), so gusts are
// places you drive through rather than noise that changes while you
// sit still, and the same drive always meets the same weather.
//
//   input: { s, weather, season, location, vehicle, seed, speed }
//     s          road distance of the car (m)
//     weather    'cloudy' brings real gusts; 'clear' only a faint breeze
//     season     winter/autumn blow harder than summer
//     location   'offworld' winds are stronger and meaner
//     vehicle    'bike' | 'coach' | 'coupe' (side area vs mass)
//     seed       drive seed (phases the gust field; stable per drive)
//     speed      signed forward speed (m/s) — exposure grows with it
// → null in the calm stretches between gusts, else
//   { strength: 0..1, signedStrength, windMps, accelMps2, side, gusting }
//
// accelMps2 is a body-frame lateral acceleration (+ pushes toward the
// car's right) that dynamics.js applies as a real side force on top of
// the tyre forces, so the tyres scrub and the car drifts a lane-width
// over a few seconds unless the driver (or Autodrive) steers against it.

export const GUST_PEAK_WIND_MPS = 16; // peak gust wind speed, cloudy hills
export const GUST_THRESHOLD = 0.45;   // |field| above this counts as "gusting" (HUD/audio)
// Lateral acceleration per m/s of crosswind, by vehicle: a light tall
// bike is shoved hardest, a low coupe shrugs it off best, and a coach's
// slab side catches a lot of wind despite its mass.
export const VEHICLE_WIND_SENSITIVITY = { coupe: 0.038, bike: 0.072, coach: 0.056 };
export const CROSSWIND_MAX_ACCEL_MPS2 = 1.6;

const WEATHER_FACTOR = { cloudy: 1, clear: 0.16 };
const SEASON_FACTOR = { winter: 1.2, autumn: 1.1, spring: 0.9, summer: 0.7 };
const LOCATION_FACTOR = { offworld: 1.35, hills: 1 };
const DEFAULT_SENSITIVITY = VEHICLE_WIND_SENSITIVITY.coupe;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
// Stable 0..2π phase per (seed, salt) so each drive gets its own field.
function phaseFor(seed, salt) {
  let h = Math.imul((seed >>> 0) ^ Math.imul(salt + 1, 0x9e3779b1), 2654435761) >>> 0;
  h ^= h >>> 15;
  return (h % 10000) / 10000 * Math.PI * 2;
}

/**
 * Signed gust strength in -1..1 at road distance `s` for a drive seed:
 * three sine bands (long swell, medium cells, short chop) normalised,
 * with the calm stretched between cells by the engagement smoothstep.
 */
export function gustField(s, seed = 0) {
  if (!Number.isFinite(s)) return 0;
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const raw =
    0.62 * Math.sin(s * (Math.PI * 2 / 620) + phaseFor(sd, 1)) +
    0.38 * Math.sin(s * (Math.PI * 2 / 230) + phaseFor(sd, 2)) +
    0.22 * Math.sin(s * (Math.PI * 2 / 97) + phaseFor(sd, 3));
  const norm = clamp(raw / 1.22, -1, 1);
  const engaged = smoothstep(0.3, 0.92, Math.abs(norm));
  return Math.sign(norm) * engaged;
}

export function computeWindGust(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s)) return null;

  const signed = gustField(s, input.seed);
  if (Math.abs(signed) <= 0.03) return null; // calm stretch between cells

  const weatherK = WEATHER_FACTOR[input.weather] ?? WEATHER_FACTOR.clear;
  const seasonK = SEASON_FACTOR[input.season] ?? 1;
  const locationK = LOCATION_FACTOR[input.location] ?? 1;
  const windMps = signed * GUST_PEAK_WIND_MPS * weatherK * seasonK * locationK;
  if (Math.abs(windMps) < 0.4) return null; // clear-day breeze nobody feels

  const sensitivity = VEHICLE_WIND_SENSITIVITY[input.vehicle] ?? DEFAULT_SENSITIVITY;
  // Exposure grows with speed: at a crawl the tyres scrub the push out,
  // at cruise the side force bites exactly as it would on a real road.
  const speed = Math.abs(finiteOr(input.speed, 10));
  const exposure = 0.35 + 0.65 * smoothstep(2, 14, speed);
  const accelMps2 = clamp(windMps * sensitivity * exposure, -CROSSWIND_MAX_ACCEL_MPS2, CROSSWIND_MAX_ACCEL_MPS2);
  const strength = clamp(Math.abs(signed), 0, 1);
  return {
    strength,
    signedStrength: signed,
    windMps,
    accelMps2,
    side: windMps < 0 ? -1 : 1, // +1 pushes the car toward its right
    gusting: strength >= GUST_THRESHOLD,
  };
}
