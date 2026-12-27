// Blazeroads — wet brakes (PURE: no three.js, no DOM).
//
// Water used to pass through the braking system untouched: wade a
// ford, plough through a lake or splash a deep puddle at speed and
// the very next stop bit exactly as if the discs had stayed bone
// dry. Now the discs keep a wetness tally: standing water soaks
// them — a lake crossing most of all, a ford next, a deep puddle
// briefly, and rain spray at speed slowly — while light braking
// at rolling speed heats the water off and airflow finishes the
// job. While soaked only a fraction of the pedal the driver (or
// an assist) asks for actually arrives — down to
// WET_BRAKES.minFactor of it — and the wettest pedal is the first
// one, so feathering the brake at pace is exactly how they dry.
// The handbrake is a separate rear mechanism and is deliberately
// never dulled by water, just as it is never faded by heat. Still
// zen rules — nothing to fail, just a pedal that asks for a
// gentle first stop after water.
//
//   wetBrakeFactor(wetness) → minFactor..1 pedal multiplier
//   wetBrakeLevel(wetness)  → 'dry' | 'damp' | 'soaked'
//   wettingRate(input)      → wetness gained per second right now
//     input: { inWater?, fordStrength?, puddleStrength?,
//              puddleSlush?, precipitation?, speedMps? }
//   brakeDryingRate(input)  → drying rate (1/s) right now
//     input: { brake?, speedMps?, vehicle? } — braking at speed
//     dries fastest; airflow alone dries slowly; a standstill
//     dries nothing. Exposed bike discs dry quicker than a
//     sheltered coach's.
//   wetBrakeAssistCap(wetness, cruiseMps) → the cruise pace the
//     assists hold while the discs drip: untouched while dry,
//     easing off by up to 18% while soaked.
//   createWetBrakeTracker() → { update(input), reset(), state }
//     update({ dt, brake, speedMps, vehicle?, inWater?,
//              fordStrength?, puddleStrength?, puddleSlush?,
//              precipitation? }) advances the tally and returns
//     { wetness, factor, level, damp, soaked }.

export const WET_BRAKES = {
  minFactor: 0.68,      // pedal fraction that still arrives fully soaked
  wetStart: 0.2,        // below this wetness the pedal bites at full strength
  dampLevel: 0.25,      // HUD "BRAKES DAMP" from here
  soakedLevel: 0.6,     // HUD "BRAKES WET" from here
  lakeRate: 0.9,        // wetness/s wading a lake (inWater)
  fordRateK: 0.65,      // wetness/s at full ford strength
  puddleRateK: 0.4,     // wetness/s at full puddle strength
  rainSprayRate: 0.02,  // wetness/s of spray at full road speed in rain
  stillDryK: 0.01,      // baseline drying (1/s) — slow even parked in sun
  airflowDryK: 0.02,    // extra drying (1/s) once airflow builds at pace
  brakeDryK: 0.25,      // extra drying (1/s) at full brake pedal and pace
};

const VEHICLE_DRY_FACTOR = { coupe: 1, bike: 1.25, coach: 0.8 };

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Pedal multiplier for a given wetness tally (wetness clamped to 0..1). */
export function wetBrakeFactor(wetness) {
  const w = clamp(finiteOr(wetness, 0), 0, 1);
  const t = smoothstep(WET_BRAKES.wetStart, 1, w);
  return 1 - (1 - WET_BRAKES.minFactor) * t;
}

/** Named wetness band for the HUD: dry, damp or soaked brakes. */
export function wetBrakeLevel(wetness) {
  const w = clamp(finiteOr(wetness, 0), 0, 1);
  if (w >= WET_BRAKES.soakedLevel) return 'soaked';
  if (w >= WET_BRAKES.dampLevel) return 'damp';
  return 'dry';
}

/**
 * Wetness gained per second right now. Deep water soaks fastest:
 * wading a lake, then a ford at full strength, then one deep
 * puddle (slush only half as thorough). Rain itself only wets by
 * spray, and spray needs road speed to throw — a parked car in
 * rain gains nothing here.
 */
export function wettingRate(input = {}) {
  if (!input || typeof input !== 'object') return 0;
  const speed = Math.abs(finiteOr(input.speedMps, finiteOr(input.speed, 0)));
  let rate = 0;
  if (input.inWater) rate += WET_BRAKES.lakeRate;
  rate += WET_BRAKES.fordRateK * clamp(finiteOr(input.fordStrength, 0), 0, 1);
  const puddle = clamp(finiteOr(input.puddleStrength, 0), 0, 1);
  rate += WET_BRAKES.puddleRateK * puddle * (input.puddleSlush ? 0.5 : 1);
  if (input.precipitation === 'rain') {
    rate += WET_BRAKES.rainSprayRate * smoothstep(3, 20, speed);
  }
  return rate;
}

/**
 * Drying rate (1/s) right now. Light braking at rolling speed is
 * the great dryer — the pads heat the water off — airflow at
 * pace helps, and a standstill dries almost nothing. Proportionally
 * applied (wetness decays exponentially), so the last dampness
 * lingers a little longer than the first.
 */
export function brakeDryingRate(input = {}) {
  if (!input || typeof input !== 'object') return 0;
  const speed = Math.abs(finiteOr(input.speedMps, finiteOr(input.speed, 0)));
  const brake = clamp(finiteOr(input.brake, 0), 0, 1);
  const pace = smoothstep(0, 20, speed);
  const rolling = smoothstep(2, 15, speed);
  const dryFactor = VEHICLE_DRY_FACTOR[input.vehicle] ?? 1;
  return (WET_BRAKES.stillDryK
    + WET_BRAKES.airflowDryK * pace
    + WET_BRAKES.brakeDryK * brake * rolling) * dryFactor;
}

/**
 * The cruise pace an assist holds so the first stops stay gentle
 * while the discs drip: full pace while dry, easing off by up to
 * 18% fully soaked (never below 10 m/s — the drive stays flowing).
 */
export function wetBrakeAssistCap(wetness, cruiseMps) {
  const cruise = finiteOr(cruiseMps, NaN);
  if (!Number.isFinite(cruise) || cruise <= 0) return cruiseMps;
  const t = smoothstep(WET_BRAKES.dampLevel, 1, clamp(finiteOr(wetness, 0), 0, 1));
  if (t <= 0) return cruise;
  return Math.max(10, cruise * (1 - 0.18 * t));
}

export function createWetBrakeTracker() {
  let wetness = 0;

  function snapshot() {
    const level = wetBrakeLevel(wetness);
    return {
      wetness,
      factor: wetBrakeFactor(wetness),
      level,
      damp: level !== 'dry',
      soaked: level === 'soaked',
    };
  }

  return {
    // Advance the tally by one step and return the fresh snapshot.
    // Wetting saturates toward fully soaked (a long wade cannot
    // over-soak); drying decays exponentially. Invalid inputs
    // never throw and never move the tally.
    update(input = {}) {
      if (!input || typeof input !== 'object') return snapshot();
      const dt = finiteOr(input.dt, 0);
      if (!(dt > 0)) return snapshot();
      const step = Math.min(dt, 0.25); // a hiccup must not soak or dry them
      wetness = clamp(
        wetness + wettingRate(input) * (1 - wetness) * step, 0, 1);
      wetness = clamp(wetness * Math.exp(-brakeDryingRate(input) * step), 0, 1);
      return snapshot();
    },
    // Fresh dry discs: back on the road (R), in a swapped vehicle,
    // or a new drive — never carry one road's soaking into another.
    reset() {
      wetness = 0;
      return snapshot();
    },
    get state() { return snapshot(); },
  };
}
