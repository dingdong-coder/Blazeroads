// Blazeroads — rainbow view (three.js): the sky picture for the
// pure bows in rainbows.js. A small pooled set of banded arcs
// footed on both verges of the road at their seeded plane (pale
// spectral prism fans offworld), posed each frame from the road
// sample so the view and the HUD always agree. Bows are scenery,
// never obstacles: no collision, no shadow, and the arc fades out
// as the car reaches its plane so driving through it never clips
// a hard edge (rainbowOpacity in rainbows.js decides the strength).
import * as THREE from 'three';
import { rainbowOpacity, RAINBOW_BANDS } from './rainbows.js';

// Colour bands, outermost first (red outside, violet inside);
// offworld fans run the same spectral order through a stranger
// palette, with a second fainter fan drawn in reverse.
const HILLS_BANDS = ['#ff5a4e', '#ff9a3c', '#ffd23c', '#5ec95e', '#4e9af0', '#9a6af0'];
const OFFWORLD_BANDS = ['#ff8ad8', '#ffb36b', '#fff6a3', '#8ef2c8', '#6bc8ff', '#b49aff'];

const POOL_SIZE = 3;
// The primary bow's bands span the outer 22% of its radius; a
// double bow's fainter mate sits just outside it. Band fractions
// are inner→outer, so the colour tables above (outermost first)
// are applied in reverse for the primary bow — red outside,
// violet inside, as a real bow draws — and straight through for
// the secondary, whose colours run the other way.
const PRIMARY_INNER = 0.78;
const PRIMARY_SPAN = 0.22;
const SECONDARY_INNER = 1.04;
const SECONDARY_SPAN = 0.14;

export function createRainbows(scene) {
  const group = new THREE.Group();
  group.name = 'rainbows';
  group.frustumCulled = false;
  scene.add(group);

  // One arc assembly: RAINBOW_BANDS flat ring bands for the bow
  // itself plus a reversed set outside it (shown only for double
  // bows). RingGeometry lies in the XY plane; thetaStart 0 over PI
  // gives the upper half, and the group is turned to face along
  // the road so the band plane stands across the tarmac with its
  // feet on either verge.
  function createBowAssembly() {
    const g = new THREE.Group();
    const mk = (innerFrac, outerFrac) => {
      const geo = new THREE.RingGeometry(innerFrac, outerFrac, 48, 1, 0, Math.PI);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0,
        side: THREE.DoubleSide, depthWrite: false, fog: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 5;
      mesh.frustumCulled = false;
      g.add(mesh);
      return { mesh, geo, mat };
    };
    const primary = [];
    const secondary = [];
    for (let i = 0; i < RAINBOW_BANDS; i++) {
      const p0 = PRIMARY_INNER + (i / RAINBOW_BANDS) * PRIMARY_SPAN;
      const p1 = PRIMARY_INNER + ((i + 1) / RAINBOW_BANDS) * PRIMARY_SPAN;
      primary.push(mk(p0, p1 + 0.001));
      const s0 = SECONDARY_INNER + (i / RAINBOW_BANDS) * SECONDARY_SPAN;
      const s1 = SECONDARY_INNER + ((i + 1) / RAINBOW_BANDS) * SECONDARY_SPAN;
      secondary.push(mk(s0, s1 + 0.001));
    }
    g.visible = false;
    group.add(g);
    return { group: g, primary, secondary, rainbowId: null };
  }

  const pool = [];
  for (let i = 0; i < POOL_SIZE; i++) pool.push(createBowAssembly());

  // opts: { road, location, time, carS, suitability }
  // list entries are rainbowLayout() bows. Strength comes from
  // rainbowOpacity against the car's distance to each plane, so
  // a bow is bold on the approach and gone by the moment the
  // wheels reach it.
  function update(bows, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(bows) ? bows : [];
    const time = Number.isFinite(opts.time) ? opts.time : 0;
    const carS = Number.isFinite(opts.carS) ? opts.carS : NaN;
    const suitability = Number.isFinite(opts.suitability) ? opts.suitability : 0;
    const offworld = opts.location === 'offworld';
    const colors = offworld ? OFFWORLD_BANDS : HILLS_BANDS;
    const shimmer = 0.92 + 0.08 * Math.sin(time * 0.7);
    let used = 0;
    if (road && typeof road.sampleAt === 'function' && suitability > 0 && Number.isFinite(carS)) {
      for (const bow of list) {
        if (!bow || used >= POOL_SIZE) break;
        const distanceM = (Number.isFinite(bow.sAt) ? bow.sAt : NaN) - carS;
        const strength = rainbowOpacity({
          distanceM, suitability, intensity: bow.intensity,
        }) * shimmer;
        if (strength <= 0.004) continue;
        let smp;
        try { smp = road.sampleAt(bow.sAt); } catch { continue; }
        const entry = pool[used++];
        entry.rainbowId = bow.id;
        const radius = Math.max(40, Number.isFinite(bow.radiusM) ? bow.radiusM : 120);
        entry.group.position.set(smp.x, smp.y - 2, smp.z);
        // Face along the road: +Z toward the car's travel direction,
        // so the ring plane stands across the tarmac.
        entry.group.lookAt(smp.x + smp.dirX, smp.y - 2, smp.z + smp.dirZ);
        entry.group.scale.setScalar(radius);
        for (let i = 0; i < RAINBOW_BANDS; i++) {
          const band = entry.primary[i];
          band.mat.color.set(colors[RAINBOW_BANDS - 1 - i]);
          band.mat.opacity = strength * 0.62;
          const mate = entry.secondary[i];
          mate.mat.color.set(colors[i]);
          mate.mat.opacity = strength * (bow.doubleBow ? 0.22 : 0);
          mate.mesh.visible = Boolean(bow.doubleBow);
        }
        entry.group.visible = true;
      }
    }
    for (let i = used; i < POOL_SIZE; i++) {
      pool[i].group.visible = false;
      pool[i].rainbowId = null;
    }
  }

  function dispose() {
    for (const entry of pool) {
      for (const band of [...entry.primary, ...entry.secondary]) {
        band.geo.dispose();
        band.mat.dispose();
      }
    }
    scene.remove(group);
  }

  return { group, update, dispose };
}
