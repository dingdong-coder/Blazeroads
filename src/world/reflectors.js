// Blazeroads — road-stud reflectors (PURE: no three.js, no DOM).
//
// At night, sunset and in cloudy murk the painted edge lines fade into
// the dark asphalt and the road's course has to be guessed from the
// headlight pool alone. Rows of small reflective studs ("cat's eyes")
// along both edge lines — red on the left, white on the right, amber
// down the centre, the usual convention — carry the corridor visually
// for hundreds of metres, so the player can read a bend coming long
// before the headlights reach it.
//
//   reflectorLayout(s0, s1, halfWidthAt) →
//     [{ s, lat, kind: 'left' | 'right' | 'centre' }]
//     Studs sit on a GLOBAL spacing grid (multiples of the spacing from
//     s = 0), so rebuilding the visible window never makes them swim;
//     edge studs every REFLECTOR_SPACING_M, centre studs every other
//     slot. lat follows the road's half-width at that s.
//   reflectorGlow({ timeOfDay, weather, headlightsOn, beamMode }) → 0..1
//     How brightly the studs should shine: full after dark, a murk
//     lift under cloud or headlights, barely-there in clear daylight
//     (where they read as plain pale studs in the asphalt). An effective
//     main beam (headlightBeam.js) flares them harder still.

export const REFLECTOR_SPACING_M = 12;
export const CENTRE_STUD_EVERY = 2; // centre studs on every 2nd grid slot
export const EDGE_INSET_FRACTION = 0.92; // of the half-width (on the paint line)

const TIME_GLOW = { sunrise: 0.45, midday: 0.1, sunset: 0.8, night: 1 };

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * How strongly the studs glow for the current scene. Unknown scenes
 * fall back to a modest daylight level rather than blazing or vanishing.
 */
export function reflectorGlow(opts = {}) {
  if (!opts || typeof opts !== 'object') return TIME_GLOW.midday;
  let glow = TIME_GLOW[opts.timeOfDay];
  if (glow === undefined) glow = TIME_GLOW.midday;
  if (opts.weather === 'cloudy') glow += 0.15; // murk: the paint dims, studs must not
  if (opts.headlightsOn) glow += 0.25; // lit studs flare in your own beam
  if (opts.beamMode === 'main') glow += 0.2; // main beam throws further down the corridor
  return clamp01(glow);
}

/**
 * Stud placements for the road stretch [s0, s1]. `halfWidthAt(s)` must
 * return the road half-width in metres at s. Returns [] for empty or
 * invalid windows and never throws on a bad width callback.
 */
export function reflectorLayout(s0, s1, halfWidthAt) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  if (typeof halfWidthAt !== 'function') return [];
  const spacing = REFLECTOR_SPACING_M;
  const firstSlot = Math.ceil(s0 / spacing);
  const lastSlot = Math.floor(s1 / spacing);
  const studs = [];
  for (let slot = firstSlot; slot <= lastSlot; slot++) {
    const s = slot * spacing;
    let hw;
    try { hw = halfWidthAt(s); } catch { return []; }
    if (!Number.isFinite(hw) || hw <= 0.2) continue;
    const edgeLat = Math.max(0.4, hw * EDGE_INSET_FRACTION);
    studs.push({ s, lat: -edgeLat, kind: 'left' });
    studs.push({ s, lat: edgeLat, kind: 'right' });
    if (slot % CENTRE_STUD_EVERY === 0) studs.push({ s, lat: 0, kind: 'centre' });
  }
  return studs;
}
