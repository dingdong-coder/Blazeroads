// Blazeroads — aurora view (three.js): the sky picture for the
// pure displays in aurora.js. A small pooled set of draped
// curtains (violet veil lights offworld) hangs over one verge at
// each display's seeded stretch, rippling on the deterministic
// auroraCurtainWave so the view and the HUD always agree.
// Displays are scenery, never obstacles: no collision, no
// shadow, and the curtains swell on the approach, hold through
// the stretch and settle away behind (auroraStrength decides).
import * as THREE from 'three';
import { auroraStrength, auroraCurtainWave, auroraRayShade } from './aurora.js';

const POOL_SIZE = 2;
const CURTAINS = 3;
const SEG_X = 56;
const SEG_Y = 10;

// Vertical gradient stops (bottom → top), as linear RGB
// multipliers on additive blending: a bright green foot fringe
// (the aurora's sharp lower border), teal through the body, and
// a violet crown fading into the sky. Offworld veils run the
// same order through a stranger, pink-shifted palette.
const HILLS_STOPS = [
  [0.0, [0.25, 1.0, 0.55]],
  [0.18, [0.2, 0.95, 0.65]],
  [0.5, [0.15, 0.75, 0.8]],
  [0.8, [0.35, 0.45, 1.0]],
  [1.0, [0.55, 0.3, 0.95]],
];
const OFFWORLD_STOPS = [
  [0.0, [0.85, 0.45, 1.0]],
  [0.18, [0.9, 0.55, 0.95]],
  [0.5, [0.45, 0.65, 1.0]],
  [0.8, [0.85, 0.45, 0.9]],
  [1.0, [0.6, 0.4, 1.0]],
];

function gradient(stops, h) {
  for (let i = 1; i < stops.length; i++) {
    if (h <= stops[i][0]) {
      const [h0, c0] = stops[i - 1];
      const [h1, c1] = stops[i];
      const f = h1 > h0 ? (h - h0) / (h1 - h0) : 0;
      return [c0[0] + (c1[0] - c0[0]) * f, c0[1] + (c1[1] - c0[1]) * f, c0[2] + (c1[2] - c0[2]) * f];
    }
  }
  return stops[stops.length - 1][1];
}

export function createAuroras(scene) {
  const group = new THREE.Group();
  group.name = 'auroras';
  group.frustumCulled = false;
  scene.add(group);

  // One curtain: a segmented sheet whose vertices the wave
  // re-poses each frame (base positions kept for the rest pose)
  // and whose colours carry the gradient, the ray striping and
  // the across-span edge falloff. Additive blending makes the
  // dark ends of the gradient read as transparent sky.
  function createCurtain() {
    const geo = new THREE.PlaneGeometry(1, 1, SEG_X, SEG_Y);
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
      side: THREE.DoubleSide, fog: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 6;
    mesh.frustumCulled = false;
    const pos = geo.attributes.position;
    const base = new Float32Array(pos.array);
    const across = new Float32Array(pos.count);
    const height01 = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      across[i] = base[i * 3] + 0.5;
      height01[i] = base[i * 3 + 1] + 0.5;
    }
    const colours = new Float32Array(pos.count * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    return { mesh, geo, mat, base, across, height01, colours };
  }

  function createDisplayAssembly() {
    const g = new THREE.Group();
    const curtains = [];
    for (let i = 0; i < CURTAINS; i++) {
      const c = createCurtain();
      c.mesh.position.z = (i - (CURTAINS - 1) / 2) * 0.16;
      g.add(c.mesh);
      curtains.push(c);
    }
    g.visible = false;
    group.add(g);
    return { group: g, curtains, displayId: null };
  }

  const pool = [];
  for (let i = 0; i < POOL_SIZE; i++) pool.push(createDisplayAssembly());

  function paintCurtain(curtain, display, time, curtainIndex, stops, strength) {
    const pos = curtain.geo.attributes.position;
    const arr = pos.array;
    const base = curtain.base;
    for (let i = 0; i < pos.count; i++) {
      const a = curtain.across[i];
      const wave = auroraCurtainWave(display, time, a, curtainIndex);
      const wave2 = auroraCurtainWave(display, time * 0.63 + 4.1, a, curtainIndex + 5);
      // The foot of the curtain stays the steadiest; the sway
      // grows toward the crown, as a drape's top drifts free.
      const sway = 0.35 + 0.65 * curtain.height01[i];
      arr[i * 3] = base[i * 3] + wave2 * 0.02 * sway;
      arr[i * 3 + 1] = base[i * 3 + 1] + wave * 0.09 * sway;
      arr[i * 3 + 2] = base[i * 3 + 2] + wave2 * 0.05 * sway;
      const [r, gg, b] = gradient(stops, curtain.height01[i]);
      const edge = Math.pow(Math.max(0, Math.sin(Math.PI * a)), 0.65);
      const crown = 1 - curtain.height01[i] * 0.55;
      const shade = auroraRayShade(display, time, a) * edge * crown * strength;
      curtain.colours[i * 3] = r * shade;
      curtain.colours[i * 3 + 1] = gg * shade;
      curtain.colours[i * 3 + 2] = b * shade;
    }
    pos.needsUpdate = true;
    curtain.geo.attributes.color.needsUpdate = true;
  }

  // opts: { road, location, time, carS, suitability }
  // list entries are auroraLayout() displays. Strength comes from
  // auroraStrength against the car's position, so a display
  // swells over the approach and settles away behind s1.
  function update(displays, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(displays) ? displays : [];
    const time = Number.isFinite(opts.time) ? opts.time : 0;
    const carS = Number.isFinite(opts.carS) ? opts.carS : NaN;
    const suitability = Number.isFinite(opts.suitability) ? opts.suitability : 0;
    const offworld = opts.location === 'offworld';
    const stops = offworld ? OFFWORLD_STOPS : HILLS_STOPS;
    let used = 0;
    if (road && typeof road.sampleAt === 'function' && suitability > 0 && Number.isFinite(carS)) {
      for (const display of list) {
        if (!display || used >= POOL_SIZE) break;
        const strength = auroraStrength(display, carS, suitability)
          * (0.92 + 0.08 * Math.sin(time * 0.4 + (display.phase || 0)));
        if (strength <= 0.004) continue;
        const sAt = Number.isFinite(display.sAt) ? display.sAt : NaN;
        if (!Number.isFinite(sAt)) continue;
        let smp;
        try { smp = road.sampleAt(sAt); } catch { continue; }
        const entry = pool[used++];
        entry.displayId = display.id;
        const side = display.side === -1 ? -1 : 1;
        const widthM = Math.max(200, Number.isFinite(display.widthM) ? display.widthM : 800);
        const heightM = Math.max(40, Number.isFinite(display.heightM) ? display.heightM : 180);
        const baseAltM = Math.max(30, Number.isFinite(display.baseAltM) ? display.baseAltM : 130);
        // Hang the index curtain off the chosen verge, clear of
        // the road the car drives under, and face it back toward
        // the tarmac so the drape reads across the sky.
        const anchorX = smp.x + smp.rightX * side * 420;
        const anchorZ = smp.z + smp.rightZ * side * 420;
        entry.group.position.set(anchorX, smp.y + baseAltM + heightM / 2, anchorZ);
        entry.group.lookAt(smp.x, smp.y + baseAltM + heightM / 2, smp.z);
        entry.group.scale.set(widthM, heightM, 1);
        const curtainCount = Math.max(1, Math.min(
          CURTAINS, Math.floor(Number.isFinite(display.curtains) ? display.curtains : 3)));
        for (let i = 0; i < CURTAINS; i++) {
          const curtain = entry.curtains[i];
          curtain.mesh.visible = i < curtainCount;
          curtain.mat.opacity = strength * (i === 0 ? 0.85 : 0.55);
          if (i < curtainCount) {
            paintCurtain(curtain, display, time, i, stops, strength);
          }
        }
        entry.group.visible = true;
      }
    }
    for (let i = used; i < POOL_SIZE; i++) {
      pool[i].group.visible = false;
      pool[i].displayId = null;
    }
  }

  function dispose() {
    for (const entry of pool) {
      for (const curtain of entry.curtains) {
        curtain.geo.dispose();
        curtain.mat.dispose();
      }
    }
    scene.remove(group);
  }

  return { group, update, dispose };
}
