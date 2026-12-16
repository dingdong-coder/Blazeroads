// Blazeroads — deterministic RNG (pure JS, no imports).
//
// Generator: SplitMix32. State advances by the golden-gamma constant
// 0x9E3779B9 each step and the output is the Murmur3-style fmix32
// finalizer of the new state. The increment is odd, so the period is
// the full 2^32, and Math.imul makes the 32-bit arithmetic identical
// across engines/machines/processes.
//
// fork(label): the child is seeded with hashSeed(label) XOR the
// parent's CURRENT state (at the moment of the fork), then passed
// through the usual finalizer by createRNG. Forking does NOT advance
// the parent. Consequences, by design:
//   - Replaying the same parent calls up to the fork point and
//     forking the same label yields an identical child stream, and
//     the parent's subsequent sequence is unaffected by the fork.
//   - Forking the same label at a different parent state (i.e. after
//     different numbers of next() calls) yields a different child.
// Code that needs label-only streams should fork immediately after
// construction (state still = hashSeed(seed)), as road.js does.

function mix32(x) {
  x >>>= 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return x >>> 0;
}

export function hashSeed(seed) {
  // Integer numbers hash directly through the finalizer.
  if (typeof seed === 'number' && Number.isFinite(seed) && Number.isInteger(seed)) {
    return mix32(seed >>> 0);
  }
  // Canonical integer strings (e.g. seed codes) hash the same as the
  // corresponding integer number, so "1234" and 1234 round-trip.
  if (typeof seed === 'string' && /^-?\d+$/.test(seed)) {
    const n = Number(seed);
    if (Number.isSafeInteger(n)) return mix32(n >>> 0);
  }
  // Everything else (non-integer numbers, non-numeric strings, other
  // types coerced via String): FNV-1a 32-bit over UTF-16 code units
  // (low byte then high byte), finished with the strong finalizer.
  const str = String(seed);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    h ^= code & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (code >>> 8) & 0xff;
    h = Math.imul(h, 0x01000193);
  }
  return mix32(h >>> 0);
}

export function createRNG(seed) {
  let state = hashSeed(seed) >>> 0;

  function next() {
    state = (state + 0x9e3779b9) >>> 0;
    return mix32(state) / 4294967296; // [0, 1)
  }

  function int(n) {
    const count = Math.floor(n);
    if (!(count > 0)) return 0;
    return Math.floor(next() * count);
  }

  function range(min, max) {
    return min + next() * (max - min);
  }

  function sign() {
    return next() < 0.5 ? -1 : 1;
  }

  function pick(arr) {
    if (!arr || arr.length === 0) return undefined;
    return arr[Math.floor(next() * arr.length)];
  }

  function fork(label) {
    const childSeed = (hashSeed(label) ^ (state >>> 0)) >>> 0;
    return createRNG(childSeed);
  }

  return {
    next,
    int,
    range,
    sign,
    pick,
    fork,
    get state() {
      return state >>> 0;
    },
  };
}
