// Blazeroads — low-sun glare (PURE: no three.js, no DOM).
//
// Until now the sun was only ever scenery: a sunrise or sunset drive
// looked glorious from the start screen, but once the wheels turned
// toward the sun the road ahead washed out exactly as much as the
// road behind — the driver squinting into the light read the same
// clear picture as the driver with the sun at their back. Now the
// sun is a thing you drive into: when the car heads toward a low,
// bright sun (sunrise and sunset above all), a warm wash floods the
// windscreen from the sun's side of the view, a HUD chip names it
// (`SUN GLARE · EASE OFF`), and every assist holds a gentler pace
// while the glare lasts so the blind bends are arrived at slowly.
// Turning away — or a bend that swings the nose off the sun —
// clears it within moments, and inside a tunnel bore there is no
// sun at all. Midday sun sits too high to blind anyone, night has
// no sun to speak of, and cloud dims what reaches the windscreen
// through the scene's own sun intensity. Still zen rules — nothing
// to fail, no visors to flip, just light that asks for a slower
// pace when you are the one driving into it.
//
//   computeSunGlare({ heading, sunDir, sunIntensity?, inTunnel? })
//     → snapshot { strength, level, mild, strong, ahead, side,
//                  elevation } — strength 0..1, level 'none' |
//                  'mild' | 'strong', ahead the 0..1 alignment of
//                  the car's nose with the sun, side −1..1 (negative
//                  sun to the left of the view, positive right).
//   glareAssistCap(strength, cruiseMps)
//     → the cruise pace an assist holds through the wash: untouched
//                  while the glare is faint, easing off by up to 20%
//                  at full wash (never below 10 m/s).
//   createSunGlareTracker() → { update(input), reset(), state }
//     Smooths the raw strength so sweeping through a bend into (and
//     out of) the sun blooms and fades instead of strobing.
//
// Heading convention matches the rest of the game: the car's forward
// is (-sinθ, -cosθ) in the XZ plane and its right is (cosθ, -sinθ);
// sunDir points TOWARD the sun (environment.js), normalised.

export const SUN_GLARE = {
  aheadStart: 0.5,     // nose-to-sun alignment where the wash begins
  aheadFull: 0.94,     // alignment where the wash is at its strongest
  elevLow: 0.3,        // sun elevation (dir.y) below which glare lives
  elevHigh: 0.55,      // elevation where the wash is gone (midday)
  mildLevel: 0.18,     // strength from which the HUD names the glare
  strongLevel: 0.5,    // strength from which it is a full wash-out
  fullIntensity: 2.1,  // sun intensity that counts as a bright sun
  smoothRate: 3.2,     // tracker bloom/fade rate (1/s)
};

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function snapshot(strength, ahead, side, elevation) {
  const s = clamp(finiteOr(strength, 0), 0, 1);
  const level = s >= SUN_GLARE.strongLevel ? 'strong'
    : s >= SUN_GLARE.mildLevel ? 'mild' : 'none';
  return {
    strength: s,
    level,
    mild: level === 'mild',
    strong: level === 'strong',
    ahead: clamp(finiteOr(ahead, 0), -1, 1),
    side: clamp(finiteOr(side, 0), -1, 1),
    elevation: clamp(finiteOr(elevation, 0), -1, 1),
  };
}

/**
 * The glare picture right now. Three things must coincide: the sun
 * low (elevation under the midday band), the sun bright (intensity
 * at a clear dawn/dusk), and the car's nose pointing into it. Any
 * one missing — high noon sun, a moonlit night, sun astern, inside
 * a tunnel — and the wash is gone. Invalid inputs never throw and
 * read as no glare.
 */
export function computeSunGlare(input = {}) {
  if (!input || typeof input !== 'object') return snapshot(0, 0, 0, 0);
  const sun = input.sunDir;
  if (!sun || typeof sun !== 'object') return snapshot(0, 0, 0, 0);
  const sx = finiteOr(sun.x, NaN);
  const sy = finiteOr(sun.y, NaN);
  const sz = finiteOr(sun.z, NaN);
  if (!Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(sz)) {
    return snapshot(0, 0, 0, 0);
  }
  const len = Math.hypot(sx, sy, sz);
  if (!(len > 1e-6)) return snapshot(0, 0, 0, 0);
  const elevation = sy / len;
  const heading = finiteOr(input.heading, NaN);
  if (!Number.isFinite(heading)) return snapshot(0, 0, 0, elevation);
  const horiz = Math.hypot(sx, sz);
  if (horiz < 1e-6) return snapshot(0, 0, 0, elevation); // sun overhead: no direction to face
  const ux = sx / horiz;
  const uz = sz / horiz;
  // Forward (-sinθ, -cosθ); right (cosθ, -sinθ) — see groundInfo in main.
  const fx = -Math.sin(heading);
  const fz = -Math.cos(heading);
  const rx = Math.cos(heading);
  const rz = -Math.sin(heading);
  const ahead = fx * ux + fz * uz;
  const side = rx * ux + rz * uz;
  if (input.inTunnel || input.insideTunnel) return snapshot(0, ahead, side, elevation);
  const intensity = clamp(finiteOr(input.sunIntensity, SUN_GLARE.fullIntensity), 0, 6);
  const aheadK = smoothstep(SUN_GLARE.aheadStart, SUN_GLARE.aheadFull, ahead);
  if (aheadK <= 0) return snapshot(0, ahead, side, elevation);
  const elevK = smoothstep(-0.06, 0.1, elevation)
    * (1 - smoothstep(SUN_GLARE.elevLow, SUN_GLARE.elevHigh, elevation));
  if (elevK <= 0) return snapshot(0, ahead, side, elevation);
  const brightK = smoothstep(0.2, SUN_GLARE.fullIntensity, intensity);
  const strength = aheadK * elevK * brightK;
  return snapshot(strength, ahead, side, elevation);
}

/**
 * The cruise pace an assist holds through the wash: full pace while
 * the glare is only a brightening at the edge of the view, easing
 * off by up to 20% once the windscreen is washed out (never below
 * 10 m/s — the drive stays flowing, not parked).
 */
export function glareAssistCap(strength, cruiseMps) {
  const cruise = finiteOr(cruiseMps, NaN);
  if (!Number.isFinite(cruise) || cruise <= 0) return cruiseMps;
  const t = smoothstep(SUN_GLARE.mildLevel, 1, clamp(finiteOr(strength, 0), 0, 1));
  if (t <= 0) return cruise;
  return Math.max(10, cruise * (1 - 0.2 * t));
}

export function createSunGlareTracker() {
  let current = snapshot(0, 0, 0, 0);

  return {
    // Advance the smoothed tally by one step and return the fresh
    // snapshot. `dt` is clamped so a hitch cannot snap the wash on
    // or off; invalid inputs never throw and never move the tally.
    update(input = {}) {
      if (!input || typeof input !== 'object') return current;
      const raw = computeSunGlare(input);
      const dt = finiteOr(input.dt, 0);
      if (!(dt > 0)) {
        // No time passed: report the raw picture without adopting it,
        // so a caller probing with dt-less inputs still reads sensibly.
      } else {
        const step = Math.min(dt, 0.25);
        const k = 1 - Math.exp(-SUN_GLARE.smoothRate * step);
        const strength = current.strength + (raw.strength - current.strength) * k;
        current = snapshot(strength, raw.ahead, raw.side, raw.elevation);
      }
      return current;
    },
    // Back to a sun-free windscreen: a reset onto the road, a vehicle
    // swap or leaving the dawn behind for midday all start clean.
    reset() {
      current = snapshot(0, 0, 0, 0);
      return current;
    },
    get state() { return current; },
  };
}
