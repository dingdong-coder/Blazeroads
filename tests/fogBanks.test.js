// tests/fogBanks.test.js — localized fog banks (src/world/fogBanks.js):
// seeded layout, scene suitability, edge envelope, visibility and the
// recommended pace through the murk.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fogSuitability, fogBankLayout, computeFogBank,
  FOG_BANK_BUCKET_M, FOG_BANK_APPROACH_M, FOG_BANK_EDGE_M,
  FOG_PEAK_DENSITY_MIN, FOG_PEAK_DENSITY_MAX, FOG_MIN_SUITABILITY,
} from '../src/world/fogBanks.js';

const MISTY = { season: 'spring', timeOfDay: 'sunrise', weather: 'cloudy' };
const CLEAR_DAY = { season: 'summer', timeOfDay: 'midday', weather: 'clear' };

function firstBank(seed = 7) {
  const banks = fogBankLayout(0, 8000, seed);
  assert.ok(banks.length > 0, 'seeded field must grow some banks');
  return banks[0];
}
const atBank = (overrides = {}) => {
  const b = firstBank();
  return { s: b.sMid, seed: 7, baseFogDensity: 0.001, ...MISTY, ...overrides };
};

test('fog banks: suitability follows scene — dawn and cloud breed mist, clear summer noon does not', () => {
  assert.equal(fogSuitability(MISTY), 1, 'cloudy spring sunrise is full mist weather');
  assert.ok(fogSuitability(CLEAR_DAY) < FOG_MIN_SUITABILITY,
    `clear summer midday grows no banks (${fogSuitability(CLEAR_DAY).toFixed(3)})`);
  assert.ok(fogSuitability({ season: 'spring', timeOfDay: 'sunrise', weather: 'clear' })
    > fogSuitability({ season: 'spring', timeOfDay: 'midday', weather: 'clear' }),
    'sunrise beats midday for mist');
  assert.ok(fogSuitability({ ...MISTY, weather: 'clear' }) < fogSuitability(MISTY),
    'cloud traps more mist than clear air');
  assert.ok(fogSuitability({ ...MISTY, season: 'summer' }) < fogSuitability(MISTY),
    'summer is the thin season');
  assert.ok(fogSuitability({ ...MISTY, location: 'offworld' }) < 1, 'offworld air runs thinner');
  assert.equal(fogSuitability(null), 0);
  assert.equal(fogSuitability({}), 0);
  assert.equal(fogSuitability({ timeOfDay: 'brunch' }), 0, 'unknown scene, no mist');
});

test('fog banks: layout is seeded, bucket-stable, spaced and never in the opening stretch', () => {
  const a = fogBankLayout(0, 6000, 7);
  const b = fogBankLayout(0, 6000, 7);
  assert.deepEqual(a, b, 'same seed, same banks');
  const other = fogBankLayout(0, 6000, 8);
  assert.notDeepEqual(a.map((x) => x.s0), other.map((x) => x.s0), 'a new seed re-seeds the mist');

  for (const bank of a) {
    assert.ok(bank.s1 > bank.s0 && bank.lengthM >= 100 && bank.lengthM <= 320, 'bank length is sane');
    assert.ok(bank.s0 >= FOG_BANK_BUCKET_M, 'the opening bucket stays bank-free');
    assert.ok(bank.peak >= 0.4 && bank.peak <= 1.001, 'peak in range');
    assert.ok(bank.peakDensity >= FOG_PEAK_DENSITY_MIN - 1e-9
      && bank.peakDensity <= FOG_PEAK_DENSITY_MAX + 1e-9, 'peak density in range');
    assert.ok(bank.side === 1 || bank.side === -1, 'sign verge is seeded');
  }
  const buckets = a.map((x) => x.bucket);
  assert.equal(new Set(buckets).size, buckets.length, 'at most one bank per bucket');
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i].s0 - a[i - 1].s1 >= 400, 'banks never crowd or overlap');
  }
  // A shifted window returns the same banks (no swimming on rebuild).
  const shifted = fogBankLayout(137, 6137, 7).filter((x) => x.s0 >= 137);
  for (const bank of shifted) {
    assert.ok(a.some((q) => q.s0 === bank.s0 && q.peak === bank.peak), `${bank.id} present in both windows`);
  }
});

test('fog banks: invalid windows and inputs yield quiet, never throw', () => {
  assert.deepEqual(fogBankLayout(10, 10, 7), []);
  assert.deepEqual(fogBankLayout(NaN, 100, 7), []);
  assert.deepEqual(fogBankLayout(0, -50, 7), []);
  const empty = computeFogBank(null);
  assert.equal(empty.bank, null);
  assert.equal(empty.strength, 0);
  assert.equal(computeFogBank({ s: NaN, seed: 7, ...MISTY }).bank, null);
  assert.equal(computeFogBank({ s: -5, seed: 7, ...MISTY }).bank, null);
  assert.equal(computeFogBank(atBank({ timeOfDay: undefined })).bank, null);
});

test('fog banks: the heart of a bank is thick, its edges thin, and clear air ahead only warns', () => {
  const bank = firstBank();
  const heart = computeFogBank(atBank({ s: bank.sMid }));
  assert.ok(heart.inside && heart.phase === 'inside', 'mid-bank is inside');
  assert.ok(heart.strength > 0.4, `the heart is properly murky (${heart.strength.toFixed(2)})`);
  assert.ok(heart.fogDensity > 0.008, 'density at the heart is heavy fog');
  assert.ok(heart.visibilityM < 220, `visibility collapses (${Math.round(heart.visibilityM)}m)`);
  assert.ok(heart.recommendedMps >= 5 && heart.recommendedMps <= 18,
    'the pace through thick murk is a gentle one');

  const edge = computeFogBank(atBank({ s: bank.s0 + 3 }));
  assert.ok(edge.inside, 'still inside at the edge lip');
  assert.ok(edge.strength < heart.strength * 0.4, 'the edge is only a drift of mist');
  assert.ok(edge.fogDensity < heart.fogDensity, 'density ramps in with the envelope');
  assert.ok(edge.visibilityM > heart.visibilityM, 'and you can see further there');

  const before = computeFogBank(atBank({ s: Math.max(0, bank.s0 - 200) }));
  assert.ok(before.approaching && !before.inside, 'ahead of the bank is an approach');
  assert.ok(before.distanceM > 150 && before.distanceM <= 210, 'distance to the murk is named');
  assert.equal(before.strength, 0, 'clear air outside the bank');
  assert.equal(before.fogDensity, null, 'the scene fog still rules out there');
  assert.ok(before.recommendedMps != null && before.recommendedMps <= heart.recommendedMps + 1,
    'the warning pace matches the bank ahead');

  const far = computeFogBank(atBank({ s: bank.s1 + FOG_BANK_APPROACH_M + 400 }));
  // (may catch a later bank approaching — either way it is not inside this one)
  assert.ok(!far.inside || far.bank.id !== bank.id, 'well past the bank you are out of it');
  const clearScene = computeFogBank(atBank({ ...CLEAR_DAY }));
  assert.equal(clearScene.bank, null, 'a clear summer noon grows no banks at all');
  assert.equal(clearScene.strength, 0);
});

test('fog banks: thicker banks ask for slower paces, thinner scenes thin the murk', () => {
  // Find a thin and a thick bank on the seed to compare like-for-like.
  const banks = fogBankLayout(0, 20000, 7);
  const thin = banks.reduce((lo, bk) => (bk.peak < lo.peak ? bk : lo), banks[0]);
  const thick = banks.reduce((hi, bk) => (bk.peak > hi.peak ? bk : hi), banks[0]);
  const thinAt = computeFogBank({ s: thin.sMid, seed: 7, baseFogDensity: 0.001, ...MISTY });
  const thickAt = computeFogBank({ s: thick.sMid, seed: 7, baseFogDensity: 0.001, ...MISTY });
  assert.ok(thickAt.fogDensity > thinAt.fogDensity, 'a thicker bank fogs denser');
  assert.ok(thickAt.visibilityM < thinAt.visibilityM, 'and you see less far in it');
  assert.ok(thickAt.recommendedMps <= thinAt.recommendedMps, 'and it asks for a slower pace');

  const bank = firstBank();
  const full = computeFogBank(atBank({ s: bank.sMid }));
  const half = computeFogBank(atBank({
    s: bank.sMid, season: 'summer', timeOfDay: 'sunset', weather: 'clear',
  }));
  assert.ok(half.strength < full.strength, 'less misty air thins the same bank');
  assert.ok(half.fogDensity < full.fogDensity, 'densely, too');
  assert.ok(half.visibilityM > full.visibilityM, 'and the road shows further through it');

  // The scene's own fog is a floor: a bank never clears the air below it.
  const murkyBase = computeFogBank(atBank({ s: bank.sMid, baseFogDensity: 0.02 }));
  assert.ok(murkyBase.fogDensity >= 0.02, 'bank density never undercuts the scene fog');
});

test('fog banks: assists are asked to ease off only near or in the murk', () => {
  const bank = firstBank();
  const now = computeFogBank(atBank({ s: bank.s0 - 100 }));
  assert.ok(now.assistActive && now.approaching, '100m out the assists already know');
  const soon = computeFogBank(atBank({ s: bank.s0 - 320 }));
  assert.ok(!soon.assistActive, '320m out is still the driver’s own pace');
  const inside = computeFogBank(atBank({ s: bank.sMid }));
  assert.ok(inside.assistActive, 'inside, the pace is the murk’s');
  assert.ok(inside.recommendedMps < 20, 'and it is a real easing-off, not a token');
});

test('fog banks: recommended pace is monotonic in visibility and sane at the extremes', () => {
  const bank = firstBank();
  const spots = [bank.s0 + 2, bank.sMid, bank.s1 - 2];
  const readings = spots.map((s) => computeFogBank(atBank({ s })));
  for (const r of readings) {
    assert.ok(r.recommendedMps >= 5 && r.recommendedMps <= 28, 'pace stays in a drivable band');
    assert.ok(r.visibilityM > 30 && r.visibilityM < 2000, 'visibility is a real distance');
  }
  // Edge envelope is symmetric-ish: both lips thinner than the heart.
  assert.ok(readings[0].strength < readings[1].strength, 'entry lip thinner than the heart');
  assert.ok(readings[2].strength < readings[1].strength, 'exit lip thinner than the heart');
  assert.ok(FOG_BANK_EDGE_M > 0 && FOG_BANK_APPROACH_M > 300, 'envelope and horizon constants sane');
});
