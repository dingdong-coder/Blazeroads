// tests/tunnels.test.js — road tunnels (src/world/tunnels.js):
// seeded layout, portal edge envelope, darkness by hour, signed pace
// for the assists, and the entered/exited tracker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  tunnelLayout, computeTunnel, tunnelName, createTunnelTracker,
  TUNNEL_BUCKET_M, TUNNEL_APPROACH_M, TUNNEL_ASSIST_M, TUNNEL_LIMITS_MPS,
} from '../src/world/tunnels.js';

function firstTunnel(seed = 7) {
  const list = tunnelLayout(0, 12000, seed);
  assert.ok(list.length > 0, 'seeded field must bore some tunnels');
  return list[0];
}
const at = (overrides = {}) => {
  const t = firstTunnel();
  return { s: t.sMid, seed: 7, ...overrides };
};

test('tunnels: layout is seeded, bucket-stable, spaced and never in the opening stretch', () => {
  const a = tunnelLayout(0, 12000, 7);
  const b = tunnelLayout(0, 12000, 7);
  assert.deepEqual(a, b, 'same seed, same bores');
  const other = tunnelLayout(0, 12000, 8);
  assert.notDeepEqual(a.map((x) => x.s0), other.map((x) => x.s0), 'a new seed re-bores the hills');

  for (const t of a) {
    assert.ok(t.s1 > t.s0 && t.lengthM >= 150 && t.lengthM <= 360, 'tunnel length is sane');
    assert.ok(t.s0 >= TUNNEL_BUCKET_M, 'the opening bucket runs under open sky');
    assert.ok(TUNNEL_LIMITS_MPS.includes(t.limitMps), 'the signed pace is 60 or 80 km/h');
    assert.ok(t.name && t.offworldName, 'both biomes’ names are carried');
    assert.ok(t.side === 1 || t.side === -1, 'sign verge is seeded');
  }
  const buckets = a.map((x) => x.bucket);
  assert.equal(new Set(buckets).size, buckets.length, 'at most one tunnel per bucket');
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i].s0 - a[i - 1].s1 >= 800, 'tunnels never crowd or overlap');
  }
  const shifted = tunnelLayout(137, 12137, 7).filter((x) => x.s0 >= 137);
  for (const t of shifted) {
    assert.ok(a.some((q) => q.s0 === t.s0 && q.name === t.name), `${t.id} present in both windows`);
  }
});

test('tunnels: invalid windows and inputs yield quiet, never throw', () => {
  assert.deepEqual(tunnelLayout(10, 10, 7), []);
  assert.deepEqual(tunnelLayout(NaN, 100, 7), []);
  assert.deepEqual(tunnelLayout(0, -50, 7), []);
  const empty = computeTunnel(null);
  assert.equal(empty.tunnel, null);
  assert.equal(empty.depth, 0);
  assert.equal(empty.darkness, 0);
  assert.equal(computeTunnel({ s: NaN, seed: 7 }).tunnel, null);
  assert.equal(computeTunnel({ s: -5, seed: 7 }).tunnel, null);
  assert.equal(computeTunnel(at({ s: undefined })).tunnel, null);
});

test('tunnels: the heart is fully dark, the portal lips are half-lit, and the exit is named', () => {
  const t = firstTunnel();
  const heart = computeTunnel(at({ s: t.sMid, timeOfDay: 'midday' }));
  assert.ok(heart.inside && heart.phase === 'inside', 'mid-bore is inside');
  assert.equal(heart.depth, 1, 'the heart of the bore takes all the sky');
  assert.equal(heart.darkness, 1, 'at noon a tunnel is full darkness');
  assert.ok(heart.progress > 0.4 && heart.progress < 0.6, 'progress runs 0..1 through the bore');
  assert.ok(Math.abs(heart.exitDistanceM - (t.s1 - t.sMid)) < 1, 'metres to the exit are named');

  const lip = computeTunnel(at({ s: t.s0 + 2, timeOfDay: 'midday' }));
  assert.ok(lip.inside, 'still inside at the portal lip');
  assert.ok(lip.depth < 0.25, 'the lip is only a drift into shadow');
  assert.ok(lip.darkness < heart.darkness, 'and far less dark than the heart');

  const exitLip = computeTunnel(at({ s: t.s1 - 2, timeOfDay: 'midday' }));
  assert.ok(exitLip.depth < 0.25, 'daylight returns before the exit portal');

  const before = computeTunnel(at({ s: Math.max(0, t.s0 - 200) }));
  assert.ok(before.approaching && !before.inside, 'ahead of the portal is an approach');
  assert.ok(before.distanceM > 150 && before.distanceM <= 210, 'distance to the portal is named');
  assert.equal(before.depth, 0, 'full daylight outside the bore');
  assert.equal(before.recommendedMps, t.limitMps, 'the signed pace is known before entering');
});

test('tunnels: darkness follows the hour — noon swallows most, midnight least', () => {
  const t = firstTunnel();
  const noon = computeTunnel(at({ s: t.sMid, timeOfDay: 'midday' }));
  const night = computeTunnel(at({ s: t.sMid, timeOfDay: 'night' }));
  const dawn = computeTunnel(at({ s: t.sMid, timeOfDay: 'sunrise' }));
  assert.ok(night.darkness < noon.darkness, 'an already-dark night loses less to the bore');
  assert.ok(dawn.darkness < noon.darkness && dawn.darkness > night.darkness,
    'sunrise sits between noon and night');
  const noHour = computeTunnel(at({ s: t.sMid }));
  assert.equal(noHour.darkness, 1, 'an unstated hour assumes full tunnel darkness');
});

test('tunnels: assists are asked to hold the signed pace only near or in the bore', () => {
  const t = firstTunnel();
  const now = computeTunnel(at({ s: t.s0 - 100 }));
  assert.ok(now.assistActive && now.approaching, '100m out the assists already know');
  const soon = computeTunnel(at({ s: t.s0 - TUNNEL_ASSIST_M - 20 }));
  assert.ok(!soon.assistActive, `${TUNNEL_ASSIST_M + 20}m out is still the driver’s own pace`);
  const inside = computeTunnel(at({ s: t.sMid }));
  assert.ok(inside.assistActive, 'inside, the pace is the tunnel’s');
  assert.ok(inside.recommendedMps === t.limitMps, 'and it is the signed limit, not a token');
  const far = computeTunnel(at({ s: t.s0 - TUNNEL_APPROACH_M - 400 }));
  assert.ok(!far.inside || far.tunnel.id !== t.id, 'well before the portal is open air');
});

test('tunnels: names follow the biome and the tracker fires once per crossing', () => {
  const t = firstTunnel();
  assert.equal(tunnelName(t, 'hills'), t.name);
  assert.equal(tunnelName(t, 'offworld'), t.offworldName);
  assert.equal(tunnelName(null, 'hills'), 'TUNNEL');

  const tracker = createTunnelTracker();
  const outside = computeTunnel(at({ s: Math.max(0, t.s0 - 300) }));
  const inside = computeTunnel(at({ s: t.sMid }));
  const outAgain = computeTunnel(at({ s: t.s1 + 300 }));

  assert.equal(tracker.update(outside), null, 'approaching is not entering');
  const entered = tracker.update(inside);
  assert.equal(entered.kind, 'entered', 'crossing the portal fires once');
  assert.equal(entered.tunnel.id, t.id);
  assert.equal(tracker.update(inside), null, 'staying inside stays quiet');
  const exited = tracker.update(outAgain);
  assert.equal(exited.kind, 'exited', 'emerging into daylight fires once');
  assert.equal(exited.tunnel.id, t.id);
  assert.equal(tracker.tunnelsEntered, 1);
  assert.equal(tracker.update(outAgain), null, 'and quiet thereafter');

  // A reset landing inside the bore is not an entry.
  tracker.reset();
  assert.equal(tracker.update(inside), null, 'teleporting in does not count as entering');
  assert.equal(tracker.update(outAgain).kind, 'exited', 'but driving out still reads as leaving');
  // …and after that clean exit, a fresh entry fires again.
  assert.equal(tracker.update(inside).kind, 'entered');
});
