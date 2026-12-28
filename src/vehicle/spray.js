// Blazeroads — wheel spray / dust / smoke (PURE: no three.js, no DOM).
//
// Until now the surface under the tyres only changed sound and grip:
// off-road dust, a rooster tail through a lake, wet-road mist in the
// rain and slush kicked up in winter were all invisible. This module
// decides, from the vehicle state alone, what the wheels should be
// throwing up and how hard:
//
//   in water                → 'water'  (bright rooster tail, all wheels)
//   off-road, winter        → 'snow'   (soft powder plume)
//   off-road, other seasons → 'dust'
//   in a road ford            → 'water' (rooster tail through the stream)
//   on a loose gravel stretch → 'dust' (tarmac gone: stone plume at pace)
//   on a farm-gate mud slick  → 'mud'  (brown earth off every tyre)
//   in a wind-blown drift     → 'snow'/'dust' (the pile boils off the tyres)
//   wet road (rain)         → 'spray'  (fine mist off the rear tyres)
//   wintry road             → 'snow'   (slush, gentler)
//   dry road, wheelspin or a slide (handbrake slides included)
//                             → 'smoke' (burnout / slide haze, rear tyres)
//   dry road, normal driving → null    (clean tarmac stays clean)
//
// Wheelspin and sliding boost whatever plume the surface already
// produces. The three.js view (wheelSpray.js) turns the result into a
// particle pool; everything decided here is unit-testable headless.
//
//   input: { speed, latSpeed?, handbrake?, throttle?,
//            wheels?: [{ slipRatio?, alpha? }], slipRatio?,
//            onRoad?, inWater?, ford?: 0..1 stream strength,
//            gravel?: 0..1 loose-stone strength, mud?: 0..1 slick strength,
//            drift?: 0..1 drift strength, driftKind?: 'snow'|'leaves'|'dust',
//            precipitation?: 'rain'|'snow'|'none', season? }
// → null or { kind, strength (0..1), ratePerSec, sizeM, lifeS,
//             kickMps, riseMps, emitters: 'all'|'rear' }

export const SPRAY = {
  minSpeedMps: 2.5,        // below this the wheels throw nothing up…
  burnoutSlip: 0.35,       // …unless the tyres are spinning on the spot
  wheelspinSlip: 0.22,     // slip ratio where wheelspin clearly starts
  fullWheelspinSlip: 0.6,
  slideLatSpeedMps: 2.2,   // lateral speed where a slide clearly starts
  fullSlideLatSpeedMps: 6,
  slideSlipAngle: 0.18,    // rad of tyre slip angle that counts as sliding
  fullSlideSlipAngle: 0.45,
};

// Per-kind particle character: how many per second at full strength,
// how big a particle starts, how long it lives, how hard the tyre
// kicks it backward and how strongly it rises vs settles.
const KINDS = {
  water: { rate: 130, sizeM: 0.15, lifeS: 0.55, kickMps: 3.6, riseMps: 1.3, emitters: 'all' },
  dust: { rate: 95, sizeM: 0.38, lifeS: 1.5, kickMps: 2.2, riseMps: 0.7, emitters: 'all' },
  spray: { rate: 85, sizeM: 0.18, lifeS: 0.7, kickMps: 3.1, riseMps: 0.6, emitters: 'rear' },
  snow: { rate: 95, sizeM: 0.24, lifeS: 0.9, kickMps: 2.4, riseMps: 0.9, emitters: 'all' },
  smoke: { rate: 75, sizeM: 0.42, lifeS: 1.7, kickMps: 1.2, riseMps: 1.5, emitters: 'rear' },
  mud: { rate: 110, sizeM: 0.2, lifeS: 0.8, kickMps: 2.6, riseMps: 0.9, emitters: 'all' },
};

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function computeSpray(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const speed = finiteOr(Math.abs(input.speed), 0);
  const latSpeed = Math.abs(finiteOr(input.latSpeed, 0));

  // Worst tyre on the car: driven-wheel slip ratio (spinning up or
  // locked) and slip angle (signed sideways slide) drive the boosts.
  let slip = Math.abs(finiteOr(input.slipRatio, 0));
  let slipAngle = 0;
  if (Array.isArray(input.wheels)) {
    for (const w of input.wheels) {
      if (!w) continue;
      slip = Math.max(slip, Math.abs(finiteOr(w.slipRatio, 0)));
      slipAngle = Math.max(slipAngle, Math.abs(finiteOr(w.alpha, 0)));
    }
  }
  const wheelspin = smoothstep(SPRAY.wheelspinSlip, SPRAY.fullWheelspinSlip, slip);
  const sliding = Math.max(
    smoothstep(SPRAY.slideLatSpeedMps, SPRAY.fullSlideLatSpeedMps, latSpeed),
    smoothstep(SPRAY.slideSlipAngle, SPRAY.fullSlideSlipAngle, slipAngle),
    input.handbrake && speed > 5 ? 0.7 : 0,
  );

  // The one exception to the crawl-speed floor: a burnout from a
  // standstill still hazes the rear tyres.
  const burnout = slip >= SPRAY.burnoutSlip && (finiteOr(input.throttle, 0) > 0.1 || speed > 1);
  if (speed < SPRAY.minSpeedMps && !burnout) return null;

  const onRoad = input.onRoad !== false;
  const winter = input.season === 'winter';
  const precip = input.precipitation;
  let kind;
  let strength;
  if (input.inWater) {
    kind = 'water';
    strength = 0.35 + 0.65 * smoothstep(SPRAY.minSpeedMps, 16, speed);
  } else if (!onRoad) {
    kind = winter ? 'snow' : 'dust';
    strength = 0.2 + 0.8 * smoothstep(3, 18, speed);
  } else if (finiteOr(input.ford, 0) > 0.05) {
    // Wading the paved stream: every tyre is in open water, so the
    // rooster tail builds with pace exactly as it does in a lake —
    // scaled by how swollen the ford runs today.
    kind = 'water';
    strength = clamp(finiteOr(input.ford, 0), 0, 1)
      * (0.3 + 0.7 * smoothstep(SPRAY.minSpeedMps, 14, speed));
  } else if (finiteOr(input.gravel, 0) > 0.05) {
    // On the road but off the tarmac: loose stone boils up behind the
    // tyres exactly as it does across a field — a tan dust plume that
    // builds with pace and with how deep-loose the stretch sits.
    kind = 'dust';
    strength = clamp(finiteOr(input.gravel, 0), 0, 1)
      * (0.3 + 0.7 * smoothstep(3, 18, speed));
  } else if (finiteOr(input.mud, 0) > 0.05) {
    // Tractors dragged wet earth down this lane: every tyre in the
    // slick throws brown earth, building with pace and thickness.
    kind = 'mud';
    strength = clamp(finiteOr(input.mud, 0), 0, 1)
      * (0.3 + 0.7 * smoothstep(3, 18, speed));
  } else if (finiteOr(input.drift, 0) > 0.05) {
    // Sinking through a banked pile: snow drifts throw powder, leaf
    // drifts and offworld dust throw litter — the pile boils off
    // every tyre that is in it, harder the deeper the car sits.
    kind = input.driftKind === 'snow' || winter ? 'snow' : 'dust';
    strength = clamp(finiteOr(input.drift, 0), 0, 1)
      * (0.3 + 0.7 * smoothstep(3, 18, speed));
  } else if (precip === 'rain') {
    kind = 'spray';
    strength = 0.75 * smoothstep(7, 26, speed);
  } else if (precip === 'snow' || winter) {
    kind = 'snow';
    strength = 0.15 + 0.5 * smoothstep(5, 20, speed);
  } else if (wheelspin > 0.2 || sliding > 0.2) {
    kind = 'smoke';
    strength = Math.max(wheelspin, sliding) * (0.45 + 0.55 * smoothstep(1, 9, speed));
  } else {
    return null; // clean dry tarmac, driven normally: nothing to throw up
  }

  // Spinning or sliding tyres throw the surface harder than cruising.
  if (kind !== 'smoke') {
    strength *= 1 + 0.4 * wheelspin + 0.35 * sliding;
  }
  strength = clamp(strength, 0, 1);
  if (strength <= 0.02) return null;

  const k = KINDS[kind];
  return {
    kind,
    strength,
    ratePerSec: Math.round(k.rate * (0.25 + 0.75 * strength)),
    sizeM: k.sizeM * (0.7 + 0.6 * strength),
    lifeS: k.lifeS * (0.75 + 0.5 * strength),
    kickMps: k.kickMps * (0.5 + strength),
    riseMps: k.riseMps * (0.5 + strength),
    emitters: k.emitters,
    wheelspin,
    sliding,
  };
}
