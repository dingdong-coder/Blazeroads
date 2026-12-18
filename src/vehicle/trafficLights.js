// Blazeroads — traffic light beams (PURE: no three.js, no DOM).
//
// Traffic cars always carried glowing headlamp boxes, but at night those
// boxes are all you get: no beam, no pool of light on the road, and an
// oncoming car reads as two floating dots long after its beam should be
// announcing it round the bend. The player's own car has real SpotLights;
// traffic (9 cars) gets a cheap fake instead — an additive cone per car
// whose opacity is decided here, so it can be unit-tested headlessly.
//
//   trafficGlow({ timeOfDay, weather }) → 0..1
//     How "lit" the scene is for lamp purposes: full after dark, a lift
//     under cloud, barely-there at clear midday (lamps off, like yours).
//   beamOpacity({ glow, distanceM, oncoming }) → 0..1
//     Beam strength for one traffic car: fades with distance, carries
//     much further for an oncoming car (whose beam points at you) than
//     for a same-direction car ahead (whose beam points away down the
//     road, mostly seen as spill from behind).
//   lampGlow({ glow, distanceM, oncoming }) → 0..1
//     The lamp lenses themselves: they stay readable further out than
//     the beam cone does, especially oncoming.

export const BEAM_RANGE_ONCOMING_M = 220;
export const BEAM_RANGE_FOLLOWING_M = 90;
export const LAMP_RANGE_ONCOMING_M = 420;
export const LAMP_RANGE_FOLLOWING_M = 160;
// Same-direction beams are seen from behind/side: only spill shows.
export const FOLLOWING_BEAM_STRENGTH = 0.55;

const TIME_GLOW = { sunrise: 0.55, midday: 0.12, sunset: 0.9, night: 1 };

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/**
 * Scene lamp level 0..1 from time of day and weather. Unknown scenes
 * fall back to a modest daylight level; invalid input never throws.
 */
export function trafficGlow(opts = {}) {
  if (!opts || typeof opts !== 'object') return TIME_GLOW.midday;
  let glow = TIME_GLOW[opts.timeOfDay];
  if (glow === undefined) glow = TIME_GLOW.midday;
  if (opts.weather === 'cloudy') glow += 0.1; // murk: lamps come on earlier
  return clamp01(glow);
}

function rangeFactor(glow, distanceM, rangeM) {
  const g = clamp01(Number.isFinite(glow) ? glow : 0);
  const d = Number.isFinite(distanceM) ? Math.abs(distanceM) : NaN;
  if (g <= 0 || !Number.isFinite(d) || rangeM <= 0) return 0;
  // Full strength up close, easing to nothing at the range limit.
  return g * (1 - smoothstep(rangeM * 0.45, rangeM, d));
}

/**
 * Beam-cone strength 0..1 for one traffic car at `distanceM` from the
 * player. Oncoming beams carry far and read at full strength; a
 * same-direction car's beam is spill only, so it is dimmer and shorter.
 */
export function beamOpacity(opts = {}) {
  if (!opts || typeof opts !== 'object') return 0;
  const oncoming = !!opts.oncoming;
  const range = oncoming ? BEAM_RANGE_ONCOMING_M : BEAM_RANGE_FOLLOWING_M;
  const k = rangeFactor(opts.glow, opts.distanceM, range);
  return clamp01(k * (oncoming ? 1 : FOLLOWING_BEAM_STRENGTH));
}

/**
 * Lamp-lens glow 0..1 for one traffic car: readable well beyond where
 * its beam cone has faded, so an oncoming car is announced by its lamps
 * before its beam arrives.
 */
export function lampGlow(opts = {}) {
  if (!opts || typeof opts !== 'object') return 0;
  const oncoming = !!opts.oncoming;
  const range = oncoming ? LAMP_RANGE_ONCOMING_M : LAMP_RANGE_FOLLOWING_M;
  return clamp01(rangeFactor(opts.glow, opts.distanceM, range));
}
