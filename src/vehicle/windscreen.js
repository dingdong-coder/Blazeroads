// Blazeroads — windscreen rain & snow (PURE: no three.js, no DOM).
//
// Rain and snow have always fallen around the car — puddles grow,
// audio patter plays, spray boils off the tyres — but the glass the
// driver actually looks through stayed spotless: a cloudburst drive
// in cockpit view was as clear as a summer noon. Now the windscreen
// itself collects the weather. Droplets (or snowflakes settling) bead
// up over seconds at a standstill, the automatic wipers sweep them
// clear on a schedule that hurries as coverage builds, airflow at
// pace helps dry the glass, and a tunnel bore shelters it while the
// warm cab finishes the job. The motorbike has no windscreen to
// speak of, so its rider simply gets wet instead.
//
//   createWindscreenTracker() → { update(input), reset(), state }
//     input: { dt, precipitation: 'rain' | 'snow' | 'none',
//              speedMps, inTunnel?, hasWindscreen? }
//     → snapshot { coverage 0..1, level 'none'|'mild'|'strong',
//                  mild, strong, kind 'rain'|'snow'|null,
//                  mode 'off'|'intermittent'|'low'|'high',
//                  wiping, wiperAngleDeg (park −55 … swept +55),
//                  sweptAngleDeg (furthest reach of the last sweep) }
//   windscreenAssistCap(coverage, cruiseMps, grime = 0)
//     → the cruise pace an assist holds through a covered glass:
//                  untouched while the wipers keep up, easing off by
//                  up to 15% once the glass is buried (never < 10 m/s).
//
// Road grime (added later): dust off-road, gravel, drifts, fords and
// the spray thrown up by a leader in the rain also coat the glass —
// and dried dirt neither dries in airflow nor wipes off clean (a
// rain sweep only spreads it clearer). Holding the washer (`washer`
// in the input, `B` / D-pad / touch Wash) sprays the glass, calls a
// wiper sweep, and washes the grime away, draining a slowly
// refilling tank (genuinely empty only while the tank catches up).
//   → snapshot also carries { grime 0..1, grimeLevel, grimy, washing,
//                  washerFluid 0..1, washerEmpty, obscured }
//
// Still zen rules — nothing to fail, no manual wiper switch to fumble,
// just weather you can watch the glass gather and clear.

export const WINDSCREEN = {
  rainRate: 0.11,        // coverage built per second standing in rain
  snowRate: 0.055,       // snow settles slower than rain beads
  mildLevel: 0.18,       // coverage from which the HUD names the glass
  strongLevel: 0.55,     // coverage from which the view is buried
  triggerRain: 0.35,     // coverage that calls for a sweep (rain)
  triggerSnow: 0.3,      // …and for snow, which smears if left
  parkAngleDeg: -55,     // wiper rest position, low on the glass
  sweepAngleDeg: 55,     // furthest reach of a sweep
  rainSweepS: 0.85,      // duration of one rain sweep (up and back)
  snowSweepS: 1.35,      // snow sweeps slower and heavier
  rainResidual: 0.16,    // coverage a rain sweep leaves behind
  snowResidual: 0.34,    // snow smears: a sweep leaves more behind
  dryFullSpeedMps: 30,   // pace at which airflow drying is at its best
  dryRate: 0.45,         // glass-clearing rate (1/s) at full airflow
  // Road grime: spray/dust thrown onto the glass while rolling.
  grimeMildLevel: 0.18,  // grime from which the HUD names the film
  grimeStrongLevel: 0.55, // …and from which the view reads as buried
  grimeRate: 0.055,      // grime built per second at source strength 1
  washerGrimeRate: 0.6,  // grime washed away per second while spraying
  washerCoverageRate: 0.9, // rain/snow coverage cleared per second spraying
  washerDrainRate: 0.16, // tank fraction spent per second spraying
  washerRefillRate: 1 / 240, // tank fraction regained per second (4 min)
  rainWipeGrimeFactor: 0.9, // a rain sweep leaves this share of the grime
  snowWipeGrimeFactor: 0.97, // a snow sweep mostly smears it around
};

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function snapshot(coverage, kind, mode, wiping, wiperAngleDeg, sweptAngleDeg, extra = {}) {
  const c = clamp(finiteOr(coverage, 0), 0, 1);
  const level = c >= WINDSCREEN.strongLevel ? 'strong'
    : c >= WINDSCREEN.mildLevel ? 'mild' : 'none';
  const grime = clamp(finiteOr(extra.grime, 0), 0, 1);
  const grimeLevel = grime >= WINDSCREEN.grimeStrongLevel ? 'strong'
    : grime >= WINDSCREEN.grimeMildLevel ? 'mild' : 'none';
  const washerFluid = clamp(finiteOr(extra.washerFluid, 1), 0, 1);
  return {
    coverage: c,
    level,
    mild: level === 'mild',
    strong: level === 'strong',
    kind: kind === 'rain' || kind === 'snow' ? kind : null,
    mode,
    wiping: !!wiping,
    wiperAngleDeg: clamp(finiteOr(wiperAngleDeg, WINDSCREEN.parkAngleDeg),
      WINDSCREEN.parkAngleDeg, WINDSCREEN.sweepAngleDeg),
    sweptAngleDeg: clamp(finiteOr(sweptAngleDeg, WINDSCREEN.parkAngleDeg),
      WINDSCREEN.parkAngleDeg, WINDSCREEN.sweepAngleDeg),
    // Road film on the glass: unlike rain it does not dry off, and
    // the washer is the honest way back to a clear view.
    grime,
    grimeLevel,
    grimy: grimeLevel !== 'none',
    grimeMild: grimeLevel === 'mild',
    grimeStrong: grimeLevel === 'strong',
    washing: !!extra.washing,
    washerFluid,
    washerEmpty: washerFluid <= 0.005,
    // Whichever film — weather or grime — is covering the glass more.
    obscured: Math.max(c, grime),
  };
}

/** Pause between wiper sweeps for the current coverage/kind. */
function sweepPause(coverage, kind) {
  const snow = kind === 'snow';
  let pause;
  if (coverage >= 0.72) pause = 0.12;        // buried: keep sweeping
  else if (coverage >= 0.48) pause = 0.7;    // steady rain: low speed
  else pause = 2.4;                          // a bead here and there: intermittent
  return snow ? pause * 1.7 : pause;
}

export function windscreenMode(coverage, kind, wiping) {
  const c = clamp(finiteOr(coverage, 0), 0, 1);
  if (c < WINDSCREEN.mildLevel && !wiping) return 'off';
  if (wiping) return c >= 0.48 ? 'low' : 'intermittent';
  if (c >= 0.72) return 'high';
  if (c >= 0.48) return 'low';
  return kind ? 'intermittent' : 'off';
}

/**
 * The cruise pace an assist holds through a covered glass: full pace
 * while the wipers are keeping up, easing off by up to 15% once the
 * glass is buried (never below 10 m/s — the drive stays flowing).
 */
export function windscreenAssistCap(coverage, cruiseMps, grime = 0) {
  const cruise = finiteOr(cruiseMps, NaN);
  if (!Number.isFinite(cruise) || cruise <= 0) return cruiseMps;
  const obscured = Math.max(
    clamp(finiteOr(coverage, 0), 0, 1),
    clamp(finiteOr(grime, 0), 0, 1),
  );
  const t = smoothstep(WINDSCREEN.strongLevel, 1, obscured);
  if (t <= 0) return cruise;
  return Math.max(10, cruise * (1 - 0.15 * t));
}

export function createWindscreenTracker() {
  let coverage = 0;
  let kind = null;
  let sweeping = false;
  let sweepT = 0;        // elapsed in the current sweep (s)
  let sweepKind = 'rain';
  let sweptAngle = WINDSCREEN.parkAngleDeg;
  let parkedFor = 0;     // seconds spent parked (un-swept) at this build-up
  let grime = 0;         // dried road film on the glass (0..1)
  let washerFluid = 1;   // washer tank fraction (0..1), slowly refilling
  let washing = false;   // spraying this step (held washer + fluid left)

  function currentAngle() {
    if (!sweeping) return WINDSCREEN.parkAngleDeg;
    const dur = sweepKind === 'snow' ? WINDSCREEN.snowSweepS : WINDSCREEN.rainSweepS;
    const p = clamp(sweepT / dur, 0, 1);
    // Up and back, eased at both ends, like a real arm changing hands.
    const trip = p < 0.5
      ? smoothstep(0, 1, p * 2)
      : 1 - smoothstep(0, 1, (p - 0.5) * 2);
    return WINDSCREEN.parkAngleDeg
      + (WINDSCREEN.sweepAngleDeg - WINDSCREEN.parkAngleDeg) * trip;
  }

  return {
    // Advance the glass by one step and return the fresh snapshot.
    // `dt` is clamped so a hitch cannot dump a minute of weather on
    // the glass at once; invalid inputs never throw and never jam
    // the wipers. A vehicle with no windscreen (the bike) and a
    // tunnel bore (shelter) only ever clear the glass.
    update(input = {}) {
      if (!input || typeof input !== 'object') {
        return snapshot(coverage, kind, windscreenMode(coverage, kind, sweeping),
          sweeping, currentAngle(), sweptAngle, { grime, washing, washerFluid });
      }
      const dtRaw = finiteOr(input.dt, 0);
      const dt = dtRaw > 0 ? Math.min(dtRaw, 0.25) : 0;
      const precip = input.precipitation === 'rain' || input.precipitation === 'snow'
        ? input.precipitation : 'none';
      const speed = Math.abs(finiteOr(input.speedMps, 0));
      const sheltered = !!input.inTunnel || input.hasWindscreen === false;

      if (dt > 0) {
        // --- gather / dry -------------------------------------------------
        if (!sheltered && precip !== 'none') {
          kind = precip;
          const rate = precip === 'snow' ? WINDSCREEN.snowRate : WINDSCREEN.rainRate;
          coverage += rate * dt;
        }
        // Airflow strips droplets at pace; the warm cab helps in a bore.
        const airflow = smoothstep(8, WINDSCREEN.dryFullSpeedMps, speed);
        const dry = coverage * (WINDSCREEN.dryRate * airflow
          + (input.inTunnel ? 0.06 : 0)) * dt;
        coverage = clamp(coverage - dry, 0, 1);
        if (sheltered && input.hasWindscreen === false) coverage = 0;
        if (precip === 'none' && coverage < 0.02) kind = null;

        // --- road grime & the washer ---------------------------------------
        // Spray and dust thrown up by the tyres (off-road, gravel,
        // drifts, fords, standing water, a leader's rooster tail in
        // the rain — the caller folds those into `grime` 0..1) settle
        // on the glass while rolling. Dried film does not dry off in
        // airflow and a plain sweep only smears it clearer, so the
        // washer is the way back: while held (and the tank has spray
        // left) it washes grime and weather off and calls a sweep.
        // The tank refills slowly on its own, so an emptied washer is
        // a pause, never a punishment.
        washing = false;
        if (input.hasWindscreen === false) {
          grime = 0;
        } else {
          const source = clamp(finiteOr(input.grime, 0), 0, 1);
          if (source > 0) {
            const rolling = 0.25 + 0.75 * smoothstep(0, 15, speed);
            grime = clamp(grime + WINDSCREEN.grimeRate * source * rolling * dt, 0, 1);
          }
          if (input.washer === true && washerFluid > 0.005) {
            washing = true;
            washerFluid = clamp(washerFluid - WINDSCREEN.washerDrainRate * dt, 0, 1);
            grime = clamp(grime - WINDSCREEN.washerGrimeRate * dt, 0, 1);
            coverage = clamp(coverage - WINDSCREEN.washerCoverageRate * dt, 0, 1);
            if (!sweeping && !input.inTunnel) {
              sweeping = true;
              sweepT = 0;
              parkedFor = 0;
              sweepKind = 'rain'; // a washer sweep runs at rain pace
              sweptAngle = WINDSCREEN.parkAngleDeg;
            }
          } else {
            washerFluid = clamp(washerFluid + WINDSCREEN.washerRefillRate * dt, 0, 1);
          }
        }

        // --- wiper scheduling --------------------------------------------
        // Parked time accumulates while droplets are on the glass; a
        // sweep is due once both the trigger coverage is reached and
        // the pause that coverage calls for has elapsed. After a sweep
        // the residual coverage must rebuild, which is itself most of
        // the intermittent pause in light rain.
        const trigger = (kind === 'snow' ? WINDSCREEN.triggerSnow : WINDSCREEN.triggerRain);
        if (sweeping) {
          sweepT += dt;
          const dur = sweepKind === 'snow' ? WINDSCREEN.snowSweepS : WINDSCREEN.rainSweepS;
          const angle = currentAngle();
          if (angle > sweptAngle) sweptAngle = angle;
          if (sweepT >= dur) {
            sweeping = false;
            sweepT = 0;
            parkedFor = 0;
            const residual = sweepKind === 'snow'
              ? WINDSCREEN.snowResidual : WINDSCREEN.rainResidual;
            coverage = clamp(coverage * residual, 0, 1);
            // A wet sweep drags some film off; a dry/snowy blade mostly
            // smears it. Only the washer truly washes grime away.
            grime = clamp(grime * (sweepKind === 'snow'
              ? WINDSCREEN.snowWipeGrimeFactor
              : WINDSCREEN.rainWipeGrimeFactor), 0, 1);
          }
        } else if (!sheltered && kind && coverage >= WINDSCREEN.mildLevel) {
          parkedFor += dt;
          if (coverage >= trigger && parkedFor >= sweepPause(coverage, kind)) {
            sweeping = true;
            sweepT = 0;
            parkedFor = 0;
            sweepKind = kind;
            sweptAngle = WINDSCREEN.parkAngleDeg;
          }
        } else {
          parkedFor = 0;
        }
        if (sheltered) { sweeping = false; sweepT = 0; parkedFor = 0; }
      }

      return snapshot(coverage, kind, windscreenMode(coverage, kind, sweeping),
        sweeping, currentAngle(), sweptAngle, { grime, washing, washerFluid });
    },
    // Clean glass: a vehicle swap arrives with a clear windscreen.
    reset() {
      coverage = 0;
      kind = null;
      sweeping = false;
      sweepT = 0;
      sweptAngle = WINDSCREEN.parkAngleDeg;
      parkedFor = 0;
      grime = 0;
      washerFluid = 1;
      washing = false;
      return snapshot(0, null, 'off', false, WINDSCREEN.parkAngleDeg, WINDSCREEN.parkAngleDeg,
        { grime: 0, washing: false, washerFluid: 1 });
    },
    get state() {
      return snapshot(coverage, kind, windscreenMode(coverage, kind, sweeping),
        sweeping, currentAngle(), sweptAngle, { grime, washing, washerFluid });
    },
  };
}
