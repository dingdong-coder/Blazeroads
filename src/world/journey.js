// Blazeroads — journey milestones & named places (PURE: no three.js, no DOM).
//
// An endless drive can drift past without ever marking how far it has come:
// the odometer ticks up in the corner, but nothing celebrates a long haul
// or gives the road ahead a sense of arrival. Now the drive keeps a gentle
// tally — every kilometre earns a soft chime and a brief HUD chip, and
// every fifth kilometre names the stretch of road you have just reached
// ("ELDERWICK · 5 KM"), a place seeded by the drive so the same seed
// always tells the same journey.
//
//   placeNameFor(index, seed, biome?) → deterministic place name
//   journeyPlaceAt(distanceM, seed, biome?) →
//     { index, s0, s1, name, km } describing the 5 km stretch holding
//     distanceM (index 0 = the first five kilometres out of the start)
//   createJourneyTracker(seed) →
//     { update({ distanceM, elevationM?, biome? }) → event | null,
//       milestones, places, nextInM(distanceM), reset(seed?) }
//     event: { kind: 'milestone'|'place', km, placeName?, index,
//              distanceM, elevationM }
//     The tracker arms on its first update (no event for distance already
//     driven before it existed) and treats a huge one-step jump in the
//     odometer as a teleport to re-arm over, never a burst of milestones.

import { createRNG } from './rng.js';

export const MILESTONE_SPACING_M = 1000;  // a chime + chip every kilometre
export const PLACE_SPACING_M = 5000;      // a named place every five
const TELEPORT_JUMP_M = 250;              // larger one-step jumps re-arm only

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

// Place-name parts. Hills names compound a quiet root with a landform
// suffix ("Elderwick", "Ashcombe"); offworld names lean on harder sounds.
// A root/suffix pair never repeats on consecutive stretches (see below).
const HILLS_ROOTS = [
  'Alder', 'Ash', 'Birn', 'Bracken', 'Bramble', 'Corby', 'Elder', 'Elm',
  'Fern', 'Glen', 'Harrow', 'Hazel', 'Heather', 'Hollow', 'Kirk', 'Linden',
  'Marsh', 'Mill', 'Moss', 'Thorn', 'Wex', 'Willow', 'Win', 'Wren',
];
const HILLS_SUFFIXES = [
  'beck', 'bridge', 'combe', 'dale', 'field', 'ford', 'gate', 'ham',
  'hurst', 'ley', 'mere', 'shaw', 'side', 'stead', 'thorpe', 'wick', 'wood',
];
const OFFWORLD_ROOTS = [
  'Ael', 'Brath', 'Cyth', 'Dorn', 'Esh', 'Kael', 'Morv', 'Narath',
  'Oss', 'Quel', 'Ranth', 'Syr', 'Thal', 'Vor', 'Xan', 'Yth',
];
const OFFWORLD_SUFFIXES = [
  'crater', 'spire', 'reach', 'hollow', 'gate', 'vein', 'deep', 'watch',
  'fall', 'shard', 'plain', 'throne',
];

function seedU32(seed) { return Number.isFinite(seed) ? seed >>> 0 : 0; }

function nameFor(index, seed, biome) {
  const offworld = biome === 'offworld';
  const roots = offworld ? OFFWORLD_ROOTS : HILLS_ROOTS;
  const suffixes = offworld ? OFFWORLD_SUFFIXES : HILLS_SUFFIXES;
  const rng = createRNG(seedU32(seed)).fork(`place:${index}`);
  let root = roots[rng.int(roots.length)];
  let suffix = suffixes[rng.int(suffixes.length)];
  // Never reuse the previous stretch's name: nudge the suffix until the
  // name actually changes (bounded — the lists are long enough that a
  // couple of nudges always suffice).
  if (index > 0) {
    const prev = nameFor(index - 1, seed, biome);
    for (let tries = 0; root + suffix === prev && tries < suffixes.length; tries++) {
      suffix = suffixes[(suffixes.indexOf(suffix) + 1) % suffixes.length];
    }
  }
  return root + suffix;
}

/** Deterministic name of the `index`-th place stretch of a drive. */
export function placeNameFor(index, seed = 0, biome) {
  const i = Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0;
  return nameFor(i, seed, biome);
}

/** The named stretch holding `distanceM` of driving on this seed. */
export function journeyPlaceAt(distanceM, seed = 0, biome) {
  const d = Math.max(0, finiteOr(distanceM, 0));
  const index = Math.floor(d / PLACE_SPACING_M);
  return {
    index,
    s0: index * PLACE_SPACING_M,
    s1: (index + 1) * PLACE_SPACING_M,
    name: placeNameFor(index, seed, biome),
    km: (index + 1) * PLACE_SPACING_M / 1000,
  };
}

export function createJourneyTracker(seed = 0) {
  let driveSeed = seedU32(seed);
  let lastM = null;         // odometer at the last update (null = unarmed)
  let nextM = MILESTONE_SPACING_M;
  let milestones = 0;
  let places = 0;

  function armAt(distanceM) {
    lastM = distanceM;
    nextM = (Math.floor(distanceM / MILESTONE_SPACING_M) + 1) * MILESTONE_SPACING_M;
  }

  function update(input = {}) {
    if (!input || typeof input !== 'object') return null;
    const d = finiteOr(input.distanceM, NaN);
    if (!Number.isFinite(d) || d < 0) return null;
    if (lastM === null) { armAt(d); return null; }
    const jump = d - lastM;
    lastM = d;
    if (jump <= 0) return null;                    // parked, paused or reversing
    if (jump > TELEPORT_JUMP_M) { armAt(d); return null; } // teleport: re-arm, no burst
    if (d < nextM) return null;

    const km = nextM / 1000;
    const isPlace = nextM % PLACE_SPACING_M === 0;
    const placeIndex = nextM / PLACE_SPACING_M - 1;
    nextM += MILESTONE_SPACING_M;
    milestones += 1;
    const ev = {
      kind: isPlace ? 'place' : 'milestone',
      km,
      index: placeIndex,
      distanceM: d,
    };
    if (isPlace) {
      places += 1;
      ev.placeName = placeNameFor(placeIndex, driveSeed, input.biome);
    }
    if (Number.isFinite(input.elevationM)) ev.elevationM = input.elevationM;
    return ev;
  }

  return {
    update,
    get milestones() { return milestones; },
    get places() { return places; },
    /** Metres of driving left to the next milestone (Infinity before arming). */
    nextInM(distanceM) {
      const d = finiteOr(distanceM, NaN);
      if (!Number.isFinite(d)) return Infinity;
      if (lastM === null) return (Math.floor(d / MILESTONE_SPACING_M) + 1) * MILESTONE_SPACING_M - d;
      return Math.max(0, nextM - d);
    },
    reset(newSeed) {
      if (newSeed !== undefined) driveSeed = seedU32(newSeed);
      lastM = null;
      nextM = MILESTONE_SPACING_M;
      milestones = 0;
      places = 0;
    },
  };
}

export const JOURNEY = { MILESTONE_SPACING_M, PLACE_SPACING_M, TELEPORT_JUMP_M };
