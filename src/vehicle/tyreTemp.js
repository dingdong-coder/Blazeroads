// Blazeroads — tyre temperature (PURE: no three.js, no DOM).
//
// Until now the tyres gripped at their best from the moment the drive
// began: a car parked all night on a frosty verge launched and turned
// exactly like one that had been rolling for half an hour, so the
// first corner of every drive asked more of cold rubber than cold
// rubber could give. Now the tyres keep a warmth tally: they start
// at whatever warmth the scene's air holds (a summer midday verge
// leaves them mild, a winter night leaves them wooden), rolling
// flexes them warm — faster with steering load, throttle and brake
// work, slowest in the heavy coach — and standing still lets them
// cool back toward the air while you sit at a viewpoint. While cold
// they hand back only part of the road's grip, the steering assists
// hold a gentler pace until they come in, and the HUD says so. Warm
// within half a minute of honest driving and the tally is forgotten
// again, so the first bends of a drive are things to roll into
// rather than attack. Still zen rules — nothing to fail, no pressure
// gauges to mind, just rubber that needs a moment to wake up.

export const TYRE_TEMP = {
  minFactor: 0.86,     // grip fraction at stone-cold (temp 0)
  warmTemp: 0.8,       // at/above this the tyres give their full grip
  coldLevel: 0.35,     // below: HUD "TYRES COLD"
  warmLevel: 0.75,     // at/above: HUD silent again
  flexRateK: 0.0016,   // warmth/s per m/s of rolling flex at load 1
  steerRateK: 0.03,    // extra warmth/s at full lock and pace
  pedalRateK: 0.015,   // extra warmth/s per unit of throttle+brake
  coolStillK: 0.03,    // cooling toward ambient (1/s) standing still
  coolRollK: 0.012,    // cooling toward ambient (1/s) once rolling
};

const VEHICLE_TYRE_LOAD = { coupe: 1, bike: 1.2, coach: 0.85 };

const SEASON_WARMTH = { spring: 0.3, summer: 0.45, autumn: 0.25, winter: 0.05 };
const TIME_WARMTH = { sunrise: -0.1, midday: 0.1, sunset: -0.05, night: -0.15 };

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * How warm the air leaves a parked tyre, 0..1, from the scene alone:
 * summer midday is mild, a winter night is wooden, cloud and falling
 * precipitation chill things further, and the offworld air never
 * quite settles. Unknown scenes read as a mild spring morning.
 */
export function ambientTyreTemp(scene = {}) {
  if (!scene || typeof scene !== 'object') return 0.3;
  if (scene.location === 'offworld') return 0.3;
  let v = SEASON_WARMTH[scene.season] ?? 0.3;
  v += TIME_WARMTH[scene.timeOfDay] ?? 0;
  if (scene.weather === 'cloudy') v -= 0.05;
  if (scene.precipitation === 'rain' || scene.precipitation === 'snow') v -= 0.1;
  return clamp(v, 0, 1);
}

/** Grip multiplier for a given warmth tally (temp clamped to 0..1). */
export function tyreGripFactor(temp) {
  const t = clamp(finiteOr(temp, 0), 0, 1);
  const warm = smoothstep(0, TYRE_TEMP.warmTemp, t);
  return TYRE_TEMP.minFactor + (1 - TYRE_TEMP.minFactor) * warm;
}

/** Named warmth band for the HUD: cold, warming or warm. */
export function tyreTempLevel(temp) {
  const t = clamp(finiteOr(temp, 0), 0, 1);
  if (t >= TYRE_TEMP.warmLevel) return 'warm';
  if (t < TYRE_TEMP.coldLevel) return 'cold';
  return 'warming';
}

/**
 * Warmth gained per second right now. Rolling flex is the base load
 * (proportional to speed, capped so flat-out does not cook tyres in
 * seconds), steering at pace works the shoulders hardest, and
 * throttle/brake effort adds a little through the contact patch.
 * A bike's lighter tyres wake fastest; a coach's take longest.
 * Standing still gains nothing, however hard the pedal is pressed.
 */
export function tyreWarmingRate(input = {}) {
  if (!input || typeof input !== 'object') return 0;
  const speed = Math.abs(finiteOr(input.speedMps, finiteOr(input.speed, 0)));
  if (speed <= 0) return 0;
  const pace = clamp(speed / 25, 0, 1);
  const steer = clamp(Math.abs(finiteOr(input.steer, 0)), 0, 1);
  const pedal = clamp(finiteOr(input.throttle, 0), 0, 1)
    + clamp(finiteOr(input.brake, 0), 0, 1)
    + (input.handbrake ? 0.5 : 0);
  const load = VEHICLE_TYRE_LOAD[input.vehicle] ?? 1;
  const rough = input.onRoad === false ? 1.3 : 1;
  return (TYRE_TEMP.flexRateK * Math.min(speed, 30)
    + TYRE_TEMP.steerRateK * steer * pace
    + TYRE_TEMP.pedalRateK * clamp(pedal, 0, 1.5) * (0.3 + 0.7 * pace))
    * load * rough;
}

/**
 * The cruise pace an assist holds on cold rubber: full pace once the
 * tyres are warming, easing off by up to 15% at stone-cold (never
 * below 10 m/s — the drive stays flowing, not parked).
 */
export function tyreAssistCap(temp, cruiseMps) {
  const cruise = finiteOr(cruiseMps, NaN);
  if (!Number.isFinite(cruise) || cruise <= 0) return cruiseMps;
  const t = 1 - smoothstep(0, TYRE_TEMP.coldLevel, clamp(finiteOr(temp, 0), 0, 1));
  if (t <= 0) return cruise;
  return Math.max(10, cruise * (1 - 0.15 * t));
}

export function createTyreTempTracker(initialTemp = 0) {
  let temp = clamp(finiteOr(initialTemp, 0), 0, 1);
  let ambient = temp;

  function snapshot() {
    const level = tyreTempLevel(temp);
    const factor = tyreGripFactor(temp);
    return {
      temp,
      factor,
      gripCut: 1 - factor,
      level,
      cold: level === 'cold',
      warming: level === 'warming',
      warm: level === 'warm',
      ambientTemp: ambient,
    };
  }

  return {
    // Advance the tally by one step and return the fresh snapshot.
    // `ambientTemp` (0..1, see ambientTyreTemp) is the air the tyres
    // cool toward; it defaults to wherever they currently sit, so a
    // caller that never passes it only ever warms them up. Invalid
    // inputs never throw and never move the tally.
    update(input = {}) {
      if (!input || typeof input !== 'object') return snapshot();
      const dt = finiteOr(input.dt, 0);
      if (!(dt > 0)) return snapshot();
      const step = Math.min(dt, 0.25); // a hiccup must not cook or freeze them
      if (Number.isFinite(input.ambientTemp)) {
        ambient = clamp(input.ambientTemp, 0, 1);
      }
      const speed = Math.abs(finiteOr(input.speedMps, finiteOr(input.speed, 0)));
      temp = clamp(temp + tyreWarmingRate(input) * step, 0, 1);
      const pace = clamp(speed / 15, 0, 1);
      const coolK = TYRE_TEMP.coolStillK + (TYRE_TEMP.coolRollK - TYRE_TEMP.coolStillK) * pace;
      temp = clamp(ambient + (temp - ambient) * Math.exp(-coolK * step), 0, 1);
      return snapshot();
    },
    // Fresh tyres: a swapped vehicle arrives at the air's warmth
    // (pass ambientTyreTemp(scene), or a plain temp). A reset back
    // onto the road deliberately does NOT call this — same tyres.
    reset(newTemp) {
      temp = clamp(finiteOr(newTemp, 0), 0, 1);
      ambient = temp;
      return snapshot();
    },
    get state() { return snapshot(); },
  };
}
