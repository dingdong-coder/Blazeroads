// Blazeroads — brake fade (PURE: no three.js, no DOM).
//
// Until now the brake pedal was infinitely durable: the hundredth stop
// from highway speed bit exactly like the first, so a long winding
// descent could be ridden on the middle pedal from crest to valley
// with no thought at all. Now the discs keep a heat tally: every
// braking application pours energy into them in proportion to pedal
// pressure × road speed (the power being dissipated), a downhill
// grade makes the same pedal work harder, and airflow at speed
// cools them back down. Past a warm threshold the bite fades — up
// to BRAKE_FADE.minFactor of the pedal the driver (or the assist)
// is asking for actually arrives — a synthesised squeal under the
// tyres names the heat while braking, and the HUD warns before,
// and while, the pedal goes long. Easing off at pace cools the
// brakes within seconds; the handbrake is a separate rear mechanism
// and is deliberately never faded. Still zen rules — nothing to
// fail, just a pedal that asks for a rest on a long way down.
//
//   brakeFadeFactor(heat) → 0.62..1 pedal multiplier for a heat 0..1
//   brakeFadeLevel(heat)  → 'cold' | 'warm' | 'hot'
//   brakeHeatingRate({ brake, speedMps, slope?, vehicle? }) → heat/s
//     The temperature rise per second at that instant: zero off the
//     pedal or at a standstill (holding the car on the brake at 0
//     km/h makes no heat), hardest for a heavy vehicle braked hard
//     and fast downhill.
//   brakeFadeAssistCap(heat, cruiseMps) → the cruise pace the
//     assists hold while the brakes cool: untouched while cold,
//     easing off by up to 30% as the discs approach their limit.
//   createBrakeFadeTracker() → { update(input), reset(), state }
//     update({ dt, brake, speedMps, slope?, vehicle? }) advances the
//     heat tally and returns the snapshot main feeds to the pedal,
//     the HUD and the screech channel:
//     { heat, factor, level, warm, hot, squeal } — squeal 0..1 is
//     the hot-brake squeal strength while actually braking.

export const BRAKE_FADE = {
  fadeStartHeat: 0.4,  // below this the pedal bites at full strength
  minFactor: 0.62,     // pedal fraction that still arrives at heat 1
  warmHeat: 0.6,       // HUD "BRAKES WARM" from here
  hotHeat: 0.82,       // HUD "BRAKES HOT" from here
  heatRateK: 0.004,    // heat per second per (pedal × m/s) at load 1
  coolStillK: 0.015,   // cooling rate (1/s) standing still — heat soaks
  coolMovingK: 0.05,   // extra cooling (1/s) once airflow builds at pace
};

const VEHICLE_BRAKE_LOAD = { coupe: 1, bike: 0.5, coach: 1.15 };

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Pedal multiplier for a given heat tally (heat clamped to 0..1). */
export function brakeFadeFactor(heat) {
  const h = clamp(finiteOr(heat, 0), 0, 1);
  const t = smoothstep(BRAKE_FADE.fadeStartHeat, 1, h);
  return 1 - (1 - BRAKE_FADE.minFactor) * t;
}

/** Named heat band for the HUD: cold, warm or hot brakes. */
export function brakeFadeLevel(heat) {
  const h = clamp(finiteOr(heat, 0), 0, 1);
  if (h >= BRAKE_FADE.hotHeat) return 'hot';
  if (h >= BRAKE_FADE.warmHeat) return 'warm';
  return 'cold';
}

/**
 * Heat gained per second right now. Braking power is pedal × speed;
 * a downhill slope (negative, road.slope convention) asks the same
 * pedal to hold back gravity too, so it heats up to 30% faster,
 * while uphill braking runs a little cooler. A heavy coach pours
 * more energy through its discs than a bike at the same pace.
 */
export function brakeHeatingRate(input = {}) {
  if (!input || typeof input !== 'object') return 0;
  const brake = clamp(finiteOr(input.brake, 0), 0, 1);
  const speed = Math.abs(finiteOr(input.speedMps, finiteOr(input.speed, 0)));
  if (brake <= 0 || speed <= 0) return 0;
  const slope = clamp(finiteOr(input.slope, 0), -0.2, 0.2);
  const slopeK = 1 + clamp(-slope, -0.1, 0.15) * 2;
  const load = VEHICLE_BRAKE_LOAD[input.vehicle] ?? 1;
  return BRAKE_FADE.heatRateK * brake * speed * slopeK * load;
}

/**
 * The cruise pace an assist holds so the brakes get a rest: full
 * pace while cold, easing off by up to 30% as heat approaches the
 * limit (never below 10 m/s — the drive stays flowing, not parked).
 */
export function brakeFadeAssistCap(heat, cruiseMps) {
  const cruise = finiteOr(cruiseMps, NaN);
  if (!Number.isFinite(cruise) || cruise <= 0) return cruiseMps;
  const t = smoothstep(BRAKE_FADE.warmHeat, 1, clamp(finiteOr(heat, 0), 0, 1));
  if (t <= 0) return cruise;
  return Math.max(10, cruise * (1 - 0.3 * t));
}

export function createBrakeFadeTracker() {
  let heat = 0;

  function snapshot(brake = 0, speedMps = 0) {
    const level = brakeFadeLevel(heat);
    const speed = Math.abs(finiteOr(speedMps, 0));
    // A hot disc squeals as the pad drags across it at rolling
    // speed; at a standstill or flat-out it is silent again.
    const squealBand = smoothstep(0.5, 3, speed) * (1 - smoothstep(14, 20, speed));
    const squeal = level === 'cold' ? 0
      : clamp(smoothstep(BRAKE_FADE.warmHeat, 1, heat) * squealBand
        * clamp(finiteOr(brake, 0), 0, 1) * 1.6, 0, 1);
    return {
      heat,
      factor: brakeFadeFactor(heat),
      level,
      warm: level !== 'cold',
      hot: level === 'hot',
      squeal,
    };
  }

  return {
    // Advance the tally by one step and return the fresh snapshot.
    // Invalid inputs never throw and never move the tally.
    update(input = {}) {
      if (!input || typeof input !== 'object') return snapshot();
      const dt = finiteOr(input.dt, 0);
      if (!(dt > 0)) return snapshot(input.brake, input.speedMps ?? input.speed);
      const step = Math.min(dt, 0.25); // a hiccup must not cook the discs
      const speed = Math.abs(finiteOr(input.speedMps, finiteOr(input.speed, 0)));
      heat = clamp(heat + brakeHeatingRate(input) * step, 0, 1);
      const coolK = BRAKE_FADE.coolStillK
        + BRAKE_FADE.coolMovingK * smoothstep(0, 20, speed);
      heat = clamp(heat * Math.exp(-coolK * step), 0, 1);
      return snapshot(input.brake, speed);
    },
    // Fresh discs: back on the road (R), in a swapped vehicle, or a
    // new drive — never carry another road's heat into this one.
    reset() {
      heat = 0;
      return snapshot();
    },
    get state() { return snapshot(); },
  };
}
