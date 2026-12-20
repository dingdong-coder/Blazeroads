// Blazeroads — roadside wildlife herds (PURE: no three.js, no DOM).
//
// The verge used to be scenery you could drive through without anything
// living in it. Now seeded herds graze beside the road — deer in the hills,
// tall pale grazers offworld — and they mind the traffic: a herd ahead
// raises a HUD watch while it still grazes, heads come up as you close in,
// and the animals scatter away from the road (and along it, if you are
// coming up behind them) well before you reach them. Sound the horn near a
// herd and they bolt early. They are never on the tarmac to begin with and
// always clear the verge, so the drive stays zen: no collisions, just the
// pleasure of not being the thing they fear.
//
//   wildlifeLayout(s0, s1, halfWidthAt, seed, biome?, season?) →
//     [{ id, sMid, side, species, animals: [{ id, s, lat, scale, phase,
//        heading, fleeSpeed }] }]
//     One herd per 420 m bucket (never in winter's thin chances), placed
//     just off the verge on one seeded side, stable per drive.
//   createWildlifeTracker(seed, { biome?, season? }) → {
//     update({ s, lat?, speedMps?, dt?, honking?, road? })
//       → { animals: [snapshot…], nearest, fleeing, count },
//     reset() }
//     Snapshots are road-space: { id, species, s, lat, scale, phase,
//     state: 'graze'|'alert'|'flee', heading } where heading is measured
//     from road-forward toward road-right (0 = ahead along the road,
//     +π/2 = straight right). `nearest` is the closest herd ahead inside
//     the watch horizon: { herdId, species, distanceM, side, count,
//     animalsOnVerge, level: 'watch'|'crossing' } or null.
import { createRNG } from './rng.js';

export const WILDLIFE_BUCKET_M = 420;
export const WILDLIFE_CHANCE = 0.55;       // per-bucket herd chance (thin in winter)
export const WILDLIFE_MIN_HEAD = 3;
export const WILDLIFE_MAX_HEAD = 7;
export const FLEE_LAT_MPS = 9;             // how fast they clear the verge sideways
export const FLEE_FORWARD_MPS = 5;         // …and run along the road from a car behind

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

export function speciesFor(biome) {
  return biome === 'offworld' ? 'grazer' : 'deer';
}

function herdChance(season) {
  return season === 'winter' ? WILDLIFE_CHANCE * 0.55 : WILDLIFE_CHANCE;
}

// The (at most one) herd defined by a bucket, or null when it rolls empty.
function bucketHerd(bucket, seed, biome, season, halfWidthAt) {
  const species = speciesFor(biome);
  const rng = createRNG(seed).fork(`wildlife:${bucket}:${species}`);
  if (rng.next() >= herdChance(season)) return null;
  const side = rng.next() < 0.5 ? -1 : 1;
  const sMid = bucket * WILDLIFE_BUCKET_M + 60 + rng.next() * (WILDLIFE_BUCKET_M - 120);
  const head = WILDLIFE_MIN_HEAD + Math.floor(rng.next() * (WILDLIFE_MAX_HEAD - WILDLIFE_MIN_HEAD + 1));
  let hw;
  try { hw = halfWidthAt(sMid); } catch { return null; }
  if (!Number.isFinite(hw) || hw <= 0.5) return null;
  const animals = [];
  for (let i = 0; i < head; i++) {
    const s = sMid + (rng.next() - 0.5) * 36;
    // One stray grazes closest to the verge; the rest hang back a few metres.
    const off = (i === 0 ? 2 + rng.next() * 2 : 4 + rng.next() * 9);
    animals.push({
      id: `${bucket}:${i}`,
      s,
      lat: side * (hw + off),
      scale: 0.82 + rng.next() * 0.36,
      phase: rng.next() * Math.PI * 2,
      // Home heading in road space: mostly along the road, some across it.
      heading: (rng.next() - 0.5) * 2.2 + (rng.next() < 0.5 ? 0 : Math.PI),
      fleeSpeed: 0.85 + rng.next() * 0.4,
    });
  }
  return { id: `herd:${bucket}`, sMid, side, species, animals };
}

/**
 * Herds intersecting [s0, s1]. Empty/invalid windows and bad callbacks
 * yield [] — never throws.
 */
export function wildlifeLayout(s0, s1, halfWidthAt, seed = 0, biome = 'hills', season = null) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  if (typeof halfWidthAt !== 'function') return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.floor(s0 / WILDLIFE_BUCKET_M);
  const last = Math.floor(s1 / WILDLIFE_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const h = bucketHerd(b, sd, biome, season, halfWidthAt);
    if (h && h.sMid >= s0 - 60 && h.sMid <= s1 + 60) out.push(h);
  }
  return out;
}

// Watch/alert radii scale with pace: at motorway speed a herd is "close"
// from much further out, which is also what gives it time to clear the verge.
function alertRadius(speedMps) { return clamp(45 + speedMps * 3, 60, 170); }
function fleeRadius(speedMps) { return clamp(35 + speedMps * 2.2, 45, 130); }
function watchHorizon(speedMps) { return clamp(70 + speedMps * 4.5, 110, 260); }

export function createWildlifeTracker(seed = 0, opts = {}) {
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const biome = opts && opts.biome === 'offworld' ? 'offworld' : 'hills';
  const season = opts && typeof opts.season === 'string' ? opts.season : null;
  // Runtime copies per herd id; dropped once they fall far behind so a herd
  // re-crossed later in the drive starts fresh from its seeded layout.
  const live = new Map();
  let lastS = null;

  function reset() {
    live.clear();
    lastS = null;
  }

  function update(input = {}) {
    if (!input || typeof input !== 'object') return { animals: [], nearest: null, fleeing: 0, count: 0 };
    const s = finiteOr(input.s, NaN);
    if (!Number.isFinite(s)) return { animals: [], nearest: null, fleeing: 0, count: 0 };
    const lat = finiteOr(input.lat, 0);
    const speed = Math.abs(finiteOr(input.speedMps, 0));
    const dt = clamp(finiteOr(input.dt, 0), 0, 0.25);
    const honking = Boolean(input.honking);
    const road = input.road && typeof input.widthAt === 'function' ? input.road
      : (input.road && input.road.widthAt ? input.road : null);
    const halfWidthAt = road ? (v) => road.widthAt(v) : () => 3.6;

    // A teleport/reset jumps the car; stale fled herds must not follow it.
    if (lastS !== null && Math.abs(s - lastS) > 250) live.clear();
    lastS = s;

    // Sync the window of herds around the car (behind a little, ahead a lot).
    for (const h of wildlifeLayout(s - 90, s + 380, halfWidthAt, sd, biome, season)) {
      if (!live.has(h.id)) {
        live.set(h.id, {
          ...h,
          animals: h.animals.map((a) => ({ ...a, homeS: a.s, homeLat: a.lat, state: 'graze', latVel: 0, fwdVel: 0 })),
        });
      }
    }
    for (const id of [...live.keys()]) {
      if (live.get(id).sMid < s - 140) live.delete(id);
    }

    const fleeR = fleeRadius(speed);
    const alertR = alertRadius(speed);
    const horizon = watchHorizon(speed);
    const snapshots = [];
    let fleeing = 0;
    let nearest = null;

    for (const herd of live.values()) {
      let herdNearestDist = Infinity;
      let onVerge = 0;
      for (const a of herd.animals) {
        const ds = a.s - s;
        const dl = a.lat - lat;
        const dist = Math.hypot(ds, dl);
        if (dist < fleeR || (honking && ds > -10 && ds < 230 && dist < 230)) {
          if (a.state !== 'flee') a.state = 'flee';
        } else if (a.state !== 'flee' && dist < alertR) {
          a.state = 'alert';
        } else if (a.state === 'alert') {
          a.state = 'graze';
        }

        if (a.state === 'flee') {
          fleeing++;
          const side = a.lat >= 0 ? 1 : -1;
          a.latVel = side * FLEE_LAT_MPS * a.fleeSpeed;
          // Run ahead of a car coming up behind; drift back if already passed.
          a.fwdVel = ds > 0 ? FLEE_FORWARD_MPS * a.fleeSpeed : -1.5 * a.fleeSpeed;
          a.s += a.fwdVel * dt;
          a.lat += a.latVel * dt;
          a.heading = Math.atan2(a.latVel, a.fwdVel);
        } else {
          a.latVel = 0;
          a.fwdVel = 0;
          // Alert animals face back toward the road they are watching.
          if (a.state === 'alert') a.heading = Math.atan2(-Math.sign(a.lat || 1), 0.3);
        }

        // "On the verge" = close enough that the driver should care.
        let hw;
        try { hw = halfWidthAt(a.s); } catch { hw = 3.6; }
        if (!Number.isFinite(hw)) hw = 3.6;
        if (Math.abs(a.lat) <= hw + 6) onVerge++;

        snapshots.push({
          id: a.id, herdId: herd.id, species: herd.species,
          s: a.s, lat: a.lat, scale: a.scale, phase: a.phase,
          heading: a.heading, state: a.state,
          latVel: a.latVel, fwdVel: a.fwdVel,
        });

        if (ds >= -5 && ds < herdNearestDist) herdNearestDist = ds;
      }
      if (herdNearestDist <= horizon) {
        // A herd already scattering (or still on the verge inside flee
        // range) is a crossing; a grazing herd further out is a watch.
        const anyFlee = snapshots.some((x) => x.herdId === herd.id && x.state === 'flee');
        const level = anyFlee || (onVerge > 0 && herdNearestDist < fleeR) ? 'crossing' : 'watch';
        const cand = {
          herdId: herd.id, species: herd.species,
          distanceM: Math.max(0, herdNearestDist), side: herd.side,
          count: herd.animals.length, animalsOnVerge: onVerge, level,
        };
        if (!nearest || cand.distanceM < nearest.distanceM) nearest = cand;
      }
    }

    return { animals: snapshots, nearest, fleeing, count: snapshots.length };
  }

  return { update, reset };
}
