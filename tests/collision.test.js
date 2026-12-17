// tests/collision.test.js — solid traffic (src/vehicle/collision.js):
// gentle bump resolution in road s/lat space.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTrafficCollision, COLLISION } from '../src/vehicle/collision.js';
import { createAudio } from '../src/audio.js';

const player = (overrides = {}) => ({ s: 100, lat: 1.75, speed: 25, length: 4.6, width: 1.85, ...overrides });
const agent = (overrides = {}) => ({ s: 110, lane: 1.75, dir: 1, speed: 18, length: 4.6, ...overrides });

// After applying a hit, the boxes should be exactly touching (plus the
// configured gap) — never still overlapping.
function assertResolved(p, a, hit) {
  const halfLong = ((p.length ?? 4.6) + (a.length ?? 4.6)) / 2 + COLLISION.gapM;
  const halfLat = ((p.width ?? COLLISION.playerWidthM) + (a.width ?? COLLISION.agentWidthM)) / 2 + COLLISION.gapM;
  const dS = Math.abs(a.s - hit.targetS);
  const dLat = Math.abs(a.lane - hit.targetLat);
  assert.ok(dS >= halfLong - 1e-9 || dLat >= halfLat - 1e-9,
    `still overlapping after resolve: dS ${dS} dLat ${dLat}`);
}

test('collision: rear-ending a slower car stops at its bumper, at its speed', () => {
  const p = player({ speed: 30 });
  const a = agent({ s: 103, speed: 18 }); // centres 3 m apart: boxes overlap by ~1.7 m
  const hit = resolveTrafficCollision(p, [a]);
  assert.ok(hit, 'expected a rear-end contact');
  assert.equal(hit.kind, 'rearEnd');
  assert.equal(hit.axis, 'longitudinal');
  assert.equal(hit.targetSpeedMps, 18, 'capped at the leader pace, not through it');
  assert.ok(hit.targetS < p.s, 'player eased back behind the leader');
  assertResolved(p, a, hit);
  // Applying the resolution must fully clear the overlap.
  const moved = { ...p, s: hit.targetS, lat: hit.targetLat, speed: hit.targetSpeedMps };
  assert.equal(resolveTrafficCollision(moved, [a]), null);
});

test('collision: a head-on meeting knocks the player speed right down', () => {
  const p = player({ speed: 24, lat: -1.75 });
  const a = agent({ s: 102.5, lane: -1.75, dir: -1, speed: 20 });
  const hit = resolveTrafficCollision(p, [a]);
  assert.ok(hit, 'expected a head-on contact');
  assert.equal(hit.kind, 'headOn');
  assert.equal(hit.relSpeedMps, 44);
  assert.ok(hit.targetSpeedMps < 24 * 0.4, `speed bled off, got ${hit.targetSpeedMps}`);
  assert.ok(hit.strength > 0.9, 'a 44 m/s meeting is a full-strength impact');
  assertResolved(p, a, hit);
});

test('collision: a side scrape shoves the player out sideways, gentle when slow', () => {
  const p = player({ speed: 26, lat: 2.6 });
  const a = agent({ s: 100.5, lane: 1.75, speed: 20 }); // abeam, fenders overlapping
  const hit = resolveTrafficCollision(p, [a]);
  assert.ok(hit, 'expected a side contact');
  assert.equal(hit.kind, 'side');
  assert.equal(hit.axis, 'lateral');
  assert.ok(hit.targetLat > a.lane, 'player pushed out to their own side');
  assert.ok(hit.targetSpeedMps <= 26 && hit.targetSpeedMps >= 20, 'overtake bleed, not a stop');
  assertResolved(p, a, hit);
});

test('collision: normal driving never triggers — lanes stay clear, gaps hold', () => {
  // Oncoming car a full lane away (3.5 m centre-to-centre).
  assert.equal(resolveTrafficCollision(player({ lat: 1.75 }), [agent({ dir: -1, lane: -1.75, s: 100 })]), null);
  // Comfortable follow gap behind a leader.
  assert.equal(resolveTrafficCollision(player(), [agent({ s: 112, speed: 18 })]), null);
  // Clean overtake in the next lane, abeam.
  assert.equal(resolveTrafficCollision(player({ lat: -1.75 }), [agent({ s: 100 })]), null);
  // Just touching (within the deadband) is left alone.
  const touching = 100 + (4.6 + 4.6) / 2 + COLLISION.gapM;
  assert.equal(resolveTrafficCollision(player(), [agent({ s: touching, speed: 25 })]), null);
});

test('collision: a faster car behind shunts the player forward, not through', () => {
  const p = player({ speed: 12 });
  const a = agent({ s: 97, speed: 22 }); // behind, and quicker
  const hit = resolveTrafficCollision(p, [a]);
  assert.ok(hit, 'expected a rear-shunt contact');
  assert.equal(hit.kind, 'rearShunt');
  assert.ok(hit.targetS > p.s, 'player nudged forward clear of the other car');
  assert.equal(hit.targetSpeedMps, 22);
  assertResolved(p, a, hit);
});

test('collision: a motorbike fits where a coupe scrapes', () => {
  const a = agent({ s: 100.5, lane: 1.75, speed: 20 });
  const bike = player({ speed: 26, lat: 2.6, length: 2.2, width: 0.7 });
  // 0.85 m lateral offset vs (0.7+1.8)/2 = 1.25 m: boxes still overlap by
  // length, so use a clear bike pass 1.3 m over instead.
  assert.equal(resolveTrafficCollision({ ...bike, lat: 3.4 }, [a]), null);
  // The same squeeze in a wide coupe does scrape.
  assert.equal(resolveTrafficCollision(player({ speed: 26, lat: 3.4 }), [a])?.kind, 'side');
});

test('collision: guards reject junk input', () => {
  assert.equal(resolveTrafficCollision(null, [agent()]), null);
  assert.equal(resolveTrafficCollision(player(), null), null);
  assert.equal(resolveTrafficCollision(player(), []), null);
  assert.equal(resolveTrafficCollision(player({ s: NaN }), [agent()]), null);
  assert.equal(resolveTrafficCollision(player(), [null, { s: NaN }, { s: 101 }]), null);
  assert.ok(COLLISION.agentWidthM > 0 && COLLISION.gapM >= 0);
});

test('audio: bump thud is a safe no-op before unlock and when muted', () => {
  const audio = createAudio();
  assert.doesNotThrow(() => audio.bump(1));
  assert.doesNotThrow(() => audio.bump(NaN));
  audio.setMuted(true);
  assert.doesNotThrow(() => audio.bump(0.8));
  audio.dispose();
  assert.doesNotThrow(() => audio.bump(0.8));
});
