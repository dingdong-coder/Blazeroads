// Blazeroads — manual gearbox choice (PURE: no three.js, no DOM).
//
// The gearbox in dynamics.js always shifted itself: it picked the gear
// from the locked rpm and the driver never had a say. This module is
// the driver's side of that decision — an optional manual mode in
// which the requested gear is held until the driver shifts it:
//
//   'auto'    → dynamics picks the gear exactly as it always has.
//   'manual'  → the requested gear is held (first gear included, so a
//               crawl or a gravel climb can be done without the box
//               hunting), and Z/X (D-pad) or the touch Gear buttons
//               step it up or down one gear at a time.
//
// Two guards keep the freedom honest without any failing attached:
// a downshift that would spin the engine past its redline is denied
// (the car simply stays in the gear it is in), and while a driving
// assist (Autodrive / Autosteer / Autospeed) is commanding the
// pedals the box stays automatic underneath — the manual choice is
// preserved and resumes the moment the assist is switched off.
//
//   clampGear(gear, gearCount) → 1..gearCount (junk → 1)
//   rpmInGear({ speedMps, gear, gears, wheelRadius })
//   createManualGearboxTracker() → {
//     toggle(currentGear, gearCount), setMode(mode, currentGear, gearCount),
//     shift(delta, ctx) → { gear, shifted, reason },
//     resolve(ctx) → { mode, effectiveMode, requestedGear,
//                      assistOccluded, deniedDownshift },
//     reset(), mode, requestedGear }
//     ctx: { currentGear, gearCount, speedMps, gears, wheelRadius,
//            redline, assistActive }

export const GEAR_MODES = ['auto', 'manual'];

// A downshift whose locked rpm would land above this share of the
// redline is denied: the engine would be buzzed past its limit for
// nothing, and the gear the car is in is always the kinder answer.
export const DOWNSHIFT_MAX_RED_FRAC = 0.97;

function normaliseMode(mode) {
  return GEAR_MODES.includes(mode) ? mode : 'auto';
}

function saneGearCount(gearCount) {
  const n = Math.floor(Number(gearCount));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 12) : 1;
}

/** Clamp any gear-ish value into 1..gearCount; junk counts as first. */
export function clampGear(gear, gearCount) {
  const n = saneGearCount(gearCount);
  const g = Math.floor(Number(gear));
  if (!Number.isFinite(g) || g < 1) return 1;
  return Math.min(g, n);
}

/**
 * Locked rpm at a road speed in a given gear (the same arithmetic
 * dynamics.js uses for its shift logic): wheel rpm from the road
 * speed times the gear ratio. Junk in → 0.
 */
export function rpmInGear(opts = {}) {
  const speed = Number(opts?.speedMps);
  const radius = Number(opts?.wheelRadius);
  const gears = Array.isArray(opts?.gears) ? opts.gears : null;
  if (!Number.isFinite(speed) || !Number.isFinite(radius) || radius <= 0 || !gears) return 0;
  const ratio = Number(gears[clampGear(opts.gear, gears.length) - 1]);
  if (!Number.isFinite(ratio) || ratio <= 0) return 0;
  return Math.abs((speed / (2 * Math.PI * radius)) * 60) * ratio;
}

export function createManualGearboxTracker() {
  let mode = 'auto';
  let requestedGear = 1;

  function reset() {
    mode = 'auto';
    requestedGear = 1;
  }

  function setMode(next, currentGear, gearCount) {
    mode = normaliseMode(next);
    // Entering manual (or re-seeding it) starts from the gear the car
    // is actually in, so the first held gear never jumps.
    if (mode === 'manual') requestedGear = clampGear(currentGear, gearCount);
    return mode;
  }

  function toggle(currentGear, gearCount) {
    return setMode(mode === 'manual' ? 'auto' : 'manual', currentGear, gearCount);
  }

  // Step the requested gear by delta (+1 up / −1 down). Denied shifts
  // leave the request untouched and say why: 'top' / 'bottom' at the
  // ends of the box, 'over-rev' for a downshift past the redline
  // share, 'auto' when manual mode is not selected at all.
  function shift(delta, ctx = {}) {
    if (mode !== 'manual') return { gear: requestedGear, shifted: false, reason: 'auto' };
    const gearCount = saneGearCount(ctx?.gearCount ?? ctx?.gears?.length);
    const step = Math.sign(Number(delta) || 0);
    if (step === 0) return { gear: requestedGear, shifted: false, reason: null };
    const target = clampGear(requestedGear + step, gearCount);
    if (target === requestedGear) {
      return { gear: requestedGear, shifted: false, reason: step > 0 ? 'top' : 'bottom' };
    }
    if (step < 0) {
      const redline = Number(ctx?.redline);
      const locked = rpmInGear({ speedMps: ctx?.speedMps, gear: target, gears: ctx?.gears, wheelRadius: ctx?.wheelRadius });
      if (Number.isFinite(redline) && redline > 0 && locked > redline * DOWNSHIFT_MAX_RED_FRAC) {
        return { gear: requestedGear, shifted: false, reason: 'over-rev' };
      }
    }
    requestedGear = target;
    return { gear: requestedGear, shifted: true, reason: null };
  }

  // Per-step resolution fed to dynamics: which mode really applies
  // this step, and the gear to hold. An active assist occludes the
  // manual choice (effectiveMode 'auto') without discarding it; a
  // downshift request that the road speed now forbids is held at the
  // gear the car is in instead of buzzing the engine.
  function resolve(ctx = {}) {
    const gearCount = saneGearCount(ctx?.gearCount ?? ctx?.gears?.length);
    const currentGear = Math.floor(Number(ctx?.currentGear));
    if (mode !== 'manual') {
      return {
        mode, effectiveMode: 'auto', requestedGear,
        assistOccluded: false, deniedDownshift: false,
      };
    }
    requestedGear = clampGear(requestedGear, gearCount);
    let deniedDownshift = false;
    if (Number.isFinite(currentGear) && currentGear >= 1 && requestedGear < currentGear) {
      const redline = Number(ctx?.redline);
      const locked = rpmInGear({ speedMps: ctx?.speedMps, gear: requestedGear, gears: ctx?.gears, wheelRadius: ctx?.wheelRadius });
      if (Number.isFinite(redline) && redline > 0 && locked > redline * DOWNSHIFT_MAX_RED_FRAC) {
        deniedDownshift = true;
      }
    }
    const assistOccluded = !!ctx?.assistActive;
    return {
      mode,
      effectiveMode: assistOccluded ? 'auto' : 'manual',
      requestedGear: deniedDownshift && Number.isFinite(currentGear) ? clampGear(currentGear, gearCount) : requestedGear,
      assistOccluded,
      deniedDownshift,
    };
  }

  return {
    toggle,
    setMode,
    shift,
    resolve,
    reset,
    get mode() { return mode; },
    get requestedGear() { return requestedGear; },
  };
}
