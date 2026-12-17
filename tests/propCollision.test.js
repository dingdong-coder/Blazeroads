// tests/propCollision.test.js — solid roadside props
// (src/vehicle/propCollision.js + props.getObstacles() snapshot):
// trees, boulders and houses resolve instead of being ghosted through.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolvePropCollision, PROP_COLLISION } from '../src/vehicle/propCollision.js';
import { createProps } from '../src/world/props.js';
import { resolveTrafficCollision } from '../src/vehicle/collision.js';

// Heading 0 faces -z (contracts.js): forward = (0,-1), right = (1,0).
const player = (overrides = {}) => ({
  x: 0, z: 0, heading: 0, speed: 20, length: 4.6, width: 1.85, ...overrides,
});
const tree = (overrides = {}) => ({ x: 0, z: -3, kind: 'tree', radius: 0.5, ...overrides });

test('propCollision: driving into a tree trunk stops the car at the trunk', () => {
  const p = player({ speed: 25 });
  const t = tree({ z: -2.6 }); // bonnet (2.3m ahead) inside the trunk circle
  const hit = resolvePropCollision(p, [t]);
  assert.ok(hit, 'expected a tree contact');
  assert.equal(hit.kind, 'tree');
  assert.ok(hit.targetZ > p.z, 'eased back away from the trunk ahead (-z)');
  assert.ok(hit.targetSpeedMps < 25 * 0.3, `dead-centre hit bleeds most speed, got ${hit.targetSpeedMps}`);
  assert.ok(hit.strength > 0.8, 'a 25 m/s trunk hit is near full strength');
  const moved = { ...p, x: hit.targetX, z: hit.targetZ, speed: hit.targetSpeedMps };
  assert.equal(resolvePropCollision(moved, [t]), null, 'resolved position just touches');
});

test('propCollision: a glancing brush scrubs far less speed than a head-on', () => {
  const headOn = resolvePropCollision(player({ speed: 20 }), [tree({ x: 0, z: -2.6 })]);
  // Trunk alongside the front-right corner: moving parallel to it.
  const glance = resolvePropCollision(player({ speed: 20 }), [tree({ x: 1.3, z: -1.8 })]);
  assert.ok(glance, 'expected a glancing contact');
  assert.ok(glance.targetSpeedMps > headOn.targetSpeedMps,
    'glancing hit keeps more speed than dead-centre');
  assert.ok(glance.targetSpeedMps < 20, 'still scrubs some speed');
  assert.ok(glance.relSpeedMps < headOn.relSpeedMps);
});

test('propCollision: clean passes never trigger', () => {
  // Tree a clear metre beyond the car's flank (half-width 0.925 + r 0.5).
  assert.equal(resolvePropCollision(player(), [tree({ x: 2.6, z: 0 })]), null);
  // Tree well ahead, not yet reached.
  assert.equal(resolvePropCollision(player(), [tree({ z: -30 })]), null);
  // Tree behind a car driving away from it.
  assert.equal(resolvePropCollision(player(), [tree({ z: 30 })]), null);
  assert.equal(resolvePropCollision(player(), []), null);
});

test('propCollision: a house wall is solid where a tree would be missed', () => {
  const house = { x: 0, z: -4.5, kind: 'house', radius: 2.7 };
  const hit = resolvePropCollision(player({ speed: 18 }), [house]);
  assert.ok(hit, 'expected a house contact');
  assert.equal(hit.kind, 'house');
  // The same centre with a trunk-sized radius would still be clear.
  assert.equal(resolvePropCollision(player({ speed: 18 }), [{ ...house, radius: 0.5 }]), null);
  assert.ok(hit.targetSpeedMps < 18, 'house hit bleeds speed');
});

test('propCollision: a motorbike slips past a trunk a coupe scrapes', () => {
  const t = tree({ x: 1.35, z: 0 });
  const bike = player({ length: 2.2, width: 0.7 });
  assert.equal(resolvePropCollision(bike, [t]), null, 'bike threads the gap');
  assert.ok(resolvePropCollision(player(), [t]), 'coupe flank catches the trunk');
});

test('propCollision: reversing into a boulder bleeds reverse speed too', () => {
  const p = player({ speed: -12 }); // velocity flips with heading when vx omitted
  const rock = { x: 0, z: 2.6, kind: 'rock', radius: 0.9 };
  const hit = resolvePropCollision(p, [rock]);
  assert.ok(hit, 'expected a rock contact behind');
  assert.equal(hit.kind, 'rock');
  assert.ok(hit.targetZ < p.z, 'eased forward away from the boulder');
  assert.ok(hit.targetSpeedMps < 0 && Math.abs(hit.targetSpeedMps) < 12,
    'reverse speed bled, sign kept');
});

test('propCollision: deepest contact wins and junk input is rejected', () => {
  const shallow = tree({ x: 1.3, z: -1.8 });
  const deep = tree({ x: 0, z: -2.4 });
  const hit = resolvePropCollision(player(), [shallow, deep]);
  assert.ok(hit.penetrationM >= resolvePropCollision(player(), [shallow]).penetrationM);
  assert.equal(resolvePropCollision(null, [tree()]), null);
  assert.equal(resolvePropCollision(player(), null), null);
  assert.equal(resolvePropCollision(player({ x: NaN }), [tree()]), null);
  assert.equal(resolvePropCollision(player(), [null, { x: NaN, z: 0 }, { z: -2 }]), null);
  assert.ok(PROP_COLLISION.gapM >= 0 && PROP_COLLISION.bleed.tree > PROP_COLLISION.bleed.rock);
});

test('propCollision: traffic resolution is unaffected (separate module)', () => {
  // Guard against the two resolvers drifting into each other.
  assert.equal(typeof resolveTrafficCollision, 'function');
});

test('props: getObstacles() snapshots trees, boulders and houses near the focus', () => {
  // Stub road/terrain: a straight featureless world where every tile
  // attempt lands — enough to exercise the snapshot wiring.
  const road = {
    seed: 12345,
    sampleAt: (s) => ({
      s, x: 0, y: 0, z: -s, heading: 0, curv: 0, slope: 0,
      rightX: 1, rightZ: 0, dirX: 0, dirZ: -1,
    }),
    widthAt: () => 3.5,
    nearest: (x, z) => ({ s: Math.max(0, -z), x: 0, y: 0, z, heading: 0, lat: x, dist: 99 }),
  };
  const terrain = { heightAt: () => 0, waterLevel: -10 };
  const props = createProps({ road, terrain, seed: 12345, biome: 'hills', season: 'summer', detailTrees: 'off' });
  props.update({ x: 0, z: 0, y: 0, s: 0, heading: 0 });
  const obstacles = props.getObstacles();
  assert.ok(Array.isArray(obstacles) && obstacles.length > 0, 'snapshot populated');
  const kinds = new Set(obstacles.map((o) => o.kind));
  assert.ok(kinds.has('tree'), 'trees are solid');
  assert.ok(kinds.has('rock'), 'sizeable boulders are solid');
  for (const o of obstacles) {
    assert.ok(Number.isFinite(o.x) && Number.isFinite(o.z), 'finite plan position');
    assert.ok(o.radius > 0, 'positive radius');
    assert.notEqual(o.kind, 'fence', 'continuous fences stay pass-through by design');
  }
  // Same array identity between rebuilds — the sim loop reads it per step.
  assert.equal(props.getObstacles(), obstacles);
  props.dispose();
  assert.deepEqual(props.getObstacles(), []);
});
