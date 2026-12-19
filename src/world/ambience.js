// Blazeroads — natural soundscape (PURE: no three.js, no DOM).
//
// Outside the car the world used to be silent: engine, wind and tyres
// carried every scene, so parking at dawn or rolling to a stop at night
// felt like driving through a vacuum. Now the place you are in is
// audible — a dawn chorus at sunrise, sparse birdsong by day that
// thins to winter quiet, crickets after dark, rain pattering on the
// roof in wet weather, and — offworld, where nothing sings — soft
// mineral chimes carried on the wind. Speed masks it all (wind and
// road noise cover birdsong long before they cover rain), so the
// soundscape rewards slowing down instead of fighting the engine.
//
//   computeAmbience({ timeOfDay, season, weather, location,
//                     precipitation?, speedMps? }) →
//     { birdLevel, cricketLevel, rainLevel, chimeLevel, kind }
//     levels are 0..1; kind names the loudest voice ('dawn-chorus' |
//     'birds' | 'crickets' | 'rain' | 'chimes' | 'quiet').
//   Pass null / garbage and every level reads 0 (quiet) — audio.js
//   follows the levels per frame and stays silent when they are 0.

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// Birdsong by time of day (before the seasonal scale below): the dawn
// chorus is the loudest voice of the day, midday birds are sparse, and
// after dark the birds are silent — the crickets take over.
const BIRD_BY_TIME = { sunrise: 1, midday: 0.55, sunset: 0.4, night: 0 };
// Crickets by time of day (before the seasonal scale).
const CRICKET_BY_TIME = { sunrise: 0, midday: 0, sunset: 0.5, night: 1 };
// How much life each season holds: spring loudest, winter nearly quiet.
const SEASON_LIFE = { spring: 1, summer: 0.9, autumn: 0.6, winter: 0.2 };

export const AMBIENCE = {
  maskFromMps: 3,   // below this speed the soundscape is fully audible
  maskToMps: 14,   // birds/crickets are covered by wind noise by here
  quietBelow: 0.06, // a level under this reads as silent
};

export function computeAmbience(input = {}) {
  const quiet = { birdLevel: 0, cricketLevel: 0, rainLevel: 0, chimeLevel: 0, kind: 'quiet' };
  if (!input || typeof input !== 'object') return quiet;
  if (BIRD_BY_TIME[input.timeOfDay] === undefined) return quiet; // no scene, no soundscape

  const timeOfDay = input.timeOfDay;
  const season = SEASON_LIFE[input.season] !== undefined ? input.season : 'summer';
  const life = SEASON_LIFE[season];
  const offworld = input.location === 'offworld';
  const cloudy = input.weather === 'cloudy';
  const precipitation = typeof input.precipitation === 'string' ? input.precipitation : 'none';

  // Speed masking: birds and crickets vanish under wind/road noise,
  // rain on the roof stays partly audible, and the offworld chimes
  // ride the wind so they fade only partly with speed.
  const speed = Math.abs(finiteOr(input.speedMps, 0));
  const birdMask = 1 - smoothstep(AMBIENCE.maskFromMps, AMBIENCE.maskToMps, speed);
  const rainMask = 0.35 + 0.65 * birdMask;
  const chimeMask = 0.5 + 0.5 * birdMask;

  // Falling snow muffles the world (and the birds with it).
  const muffle = precipitation === 'snow' ? 0.5 : 1;

  let birdLevel = 0;
  let cricketLevel = 0;
  let chimeLevel = 0;
  if (offworld) {
    // Nothing sings offworld: mineral chimes on the wind instead,
    // louder in cloud and a touch stronger at night.
    chimeLevel = (1 - BIRD_BY_TIME[timeOfDay] * 0.4)
      * (cloudy ? 1 : 0.65)
      * (timeOfDay === 'night' ? 1.1 : 1)
      * chimeMask * muffle;
  } else {
    birdLevel = BIRD_BY_TIME[timeOfDay] * life * birdMask * muffle;
    if (cloudy && precipitation === 'snow') birdLevel *= 0.6;
    cricketLevel = CRICKET_BY_TIME[timeOfDay] * life * birdMask * muffle;
  }

  // Rain patter: explicit rain, or the cloudy spring/autumn fronts that
  // bring it (mirrors environment.precipMode). Snow is not rain.
  let rainLevel = 0;
  if (precipitation === 'rain' || (cloudy && (season === 'spring' || season === 'autumn'))) {
    rainLevel = 0.9 * rainMask;
  }

  birdLevel = clamp(birdLevel, 0, 1);
  cricketLevel = clamp(cricketLevel, 0, 1);
  rainLevel = clamp(rainLevel, 0, 1);
  chimeLevel = clamp(chimeLevel, 0, 1);

  // The loudest voice names the scene; dawn gets its own label when the
  // chorus is really singing.
  const voices = [
    ['rain', rainLevel],
    ['birds', birdLevel],
    ['crickets', cricketLevel],
    ['chimes', chimeLevel],
  ];
  let kind = 'quiet';
  let best = AMBIENCE.quietBelow;
  for (const [name, level] of voices) {
    if (level > best) { best = level; kind = name; }
  }
  if (kind === 'birds' && timeOfDay === 'sunrise' && birdLevel >= 0.6) kind = 'dawn-chorus';

  return { birdLevel, cricketLevel, rainLevel, chimeLevel, kind };
}
