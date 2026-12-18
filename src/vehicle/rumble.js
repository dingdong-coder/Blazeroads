// Blazeroads — shoulder rumble (PURE: no three.js, no DOM).
//
// Drifting wide used to cross the edge line in silence: the car slid from
// smooth asphalt onto the gravel shoulder (and eventually voted itself
// "off-road") with no tactile warning that it had left the tarmac. Now,
// while exactly one side of the car rides the shoulder strip — outer
// tyres past the edge line, inner tyres still on asphalt — the car
// buzzes: main feeds the strength to a synthesised rumble channel
// (audio.js), a light camera shake, and a mild grip/drag penalty.
// Fully off the shoulder the effect fades: that is plain off-road
// driving, which already has its own dust, noise and shake.
//
//   input: { lat, halfWidth, speed, vehicleHalfWidth? }
//     lat            centre lateral offset from the centreline (m,
//                    road.lat convention; sign picks the side)
//     halfWidth      road half-width at the car's s (m)
//     speed          signed forward speed (m/s; direction-agnostic)
//     vehicleHalfWidth  half the vehicle width (m) — the outer tyre
//                    sits roughly this far from the centreline
// → null when both sides are on asphalt (or both off it), else
//   { strength: 0..1, side: -1|1, wheelOffM, fullyOff }
//
// Stage widths: the wide coach meets the edge long before the narrow
// bike, exactly as their tyres do in the world.

export const RUMBLE = {
  minSpeedMps: 5,      // below this the shoulder is felt, not heard — stay quiet
  fullSpeedMps: 20,    // speed at which the buzz reaches full strength
  fullDepthM: 0.22,    // outer-tyre penetration of the edge where it peaks
  innerFadeFromM: -0.05, // inner-tyre margin where the fade-out begins…
  innerFadeToM: 0.3,   // …and where it completes (whole car off the strip)
};
export const RUMBLE_GRIP_CUT = 0.1; // fraction of grip shed at strength 1
export const RUMBLE_DRAG = 0.18;    // extra surface drag at strength 1
const DEFAULT_VEHICLE_HALF_WIDTH = 0.95; // coupe outer-tyre offset

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function computeRumble(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const lat = finiteOr(input.lat, NaN);
  const halfWidth = finiteOr(input.halfWidth, NaN);
  if (!Number.isFinite(lat) || !Number.isFinite(halfWidth) || halfWidth <= 0) return null;
  const speed = Math.abs(finiteOr(input.speed, 0));
  const speedK = smoothstep(RUMBLE.minSpeedMps, RUMBLE.fullSpeedMps, speed);
  if (speedK <= 0) return null;

  const vehHalf = clamp(
    finiteOr(input.vehicleHalfWidth, DEFAULT_VEHICLE_HALF_WIDTH), 0.1, 2,
  );
  const absLat = Math.abs(lat);
  const wheelOffM = absLat + vehHalf - halfWidth; // outer tyre past the edge?
  if (wheelOffM <= 0) return null; // both sides still on the asphalt
  // Inner tyre's distance past the edge: as it crosses onto the shoulder
  // too, the one-wheel rumble gives way to ordinary off-road driving.
  const innerOffM = absLat - vehHalf - halfWidth;
  const fadeK = 1 - smoothstep(RUMBLE.innerFadeFromM, RUMBLE.innerFadeToM, innerOffM);
  if (fadeK <= 0) return null;

  const depthK = smoothstep(0, RUMBLE.fullDepthM, wheelOffM);
  const strength = clamp(speedK * depthK * fadeK, 0, 1);
  if (strength <= 0.01) return null;
  return {
    strength,
    side: lat < 0 ? -1 : 1,
    wheelOffM,
    fullyOff: innerOffM > 0,
  };
}
