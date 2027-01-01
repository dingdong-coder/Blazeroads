// Blazeroads — hot-air balloon view (three.js): the sky picture
// for the pure balloons in balloons.js. A small pooled fleet of
// striped envelopes (pale glowing lanterns offworld) with wicker
// baskets and flickering burners, posed each frame from the
// deterministic balloonPosition() wander so the view and the HUD
// always agree. Balloons are scenery, never obstacles: no shadow
// casting onto the road at this scale, no collision, just height.
import * as THREE from 'three';
import { balloonPosition, BALLOON_PALETTES } from './balloons.js';

// Envelope colourways: vertical gores alternating a bright and a
// deep tone, with a darker skirt band at the throat.
const HILLS_PALETTES = [
  ['#d64541', '#f2e3c6'], ['#2e6fb0', '#f5f0e1'], ['#e8930c', '#7a3b12'],
  ['#3f9155', '#f2e3c6'], ['#7a4fa3', '#efe6f7'], ['#12919b', '#fdf3d8'],
];
const OFFWORLD_PALETTES = [
  ['#b9a8d9', '#5f4b8b'], ['#7fd4c1', '#1f6f63'], ['#f2b8d8', '#9b4d7a'],
  ['#a8c8f0', '#3d5a99'], ['#ffd9a0', '#9a6a2f'], ['#c8f0b0', '#4d7a3a'],
];

function envelopeTexture(palette, offworld) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 128;
  const g = cv.getContext('2d');
  const gores = 12;
  for (let i = 0; i < gores; i++) {
    g.fillStyle = palette[i % 2];
    g.fillRect(Math.floor((i * 256) / gores), 0, Math.ceil(256 / gores) + 1, 128);
  }
  // Shading toward the throat and a skirt band low on the envelope.
  const shade = g.createLinearGradient(0, 0, 0, 128);
  shade.addColorStop(0, 'rgba(255,255,255,0.16)');
  shade.addColorStop(0.65, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(0,0,0,0.30)');
  g.fillStyle = shade;
  g.fillRect(0, 0, 256, 128);
  g.fillStyle = 'rgba(20,16,12,0.85)';
  g.fillRect(0, 112, 256, 16);
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  if (offworld) { tex.wrapS = THREE.RepeatWrapping; }
  return tex;
}

const POOL_SIZE = 6;

export function createBalloons(scene) {
  const group = new THREE.Group();
  group.name = 'balloons';
  group.frustumCulled = false;
  scene.add(group);

  const envelopeGeo = new THREE.SphereGeometry(1, 28, 20);
  const throatGeo = new THREE.CylinderGeometry(0.22, 0.34, 0.35, 16, 1, true);
  const basketGeo = new THREE.BoxGeometry(0.34, 0.3, 0.34);
  const ropeGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.62, 5);
  const burnerGeo = new THREE.SphereGeometry(0.07, 10, 8);

  const basketMat = new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 0.9, metalness: 0.02 });
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0x2b241c, roughness: 0.95, metalness: 0 });

  const mats = { hills: [], offworld: [] };
  for (let i = 0; i < BALLOON_PALETTES; i++) {
    mats.hills.push(new THREE.MeshStandardMaterial({
      map: envelopeTexture(HILLS_PALETTES[i], false), roughness: 0.75, metalness: 0.02,
    }));
    const offTex = envelopeTexture(OFFWORLD_PALETTES[i], true);
    mats.offworld.push(new THREE.MeshStandardMaterial({
      map: offTex, roughness: 0.6, metalness: 0.05,
      emissive: 0x7766aa, emissiveMap: offTex,
      emissiveIntensity: 0.5,
    }));
  }

  function createBalloonAssembly() {
    const g = new THREE.Group();
    const envelope = new THREE.Mesh(envelopeGeo, mats.hills[0]);
    envelope.scale.set(1, 1.18, 1);
    g.add(envelope);
    const throat = new THREE.Mesh(throatGeo, mats.hills[0]);
    throat.position.y = -1.18;
    g.add(throat);
    const basket = new THREE.Mesh(basketGeo, basketMat);
    basket.position.y = -1.78;
    g.add(basket);
    for (const [rx, rz] of [[-0.15, -0.15], [0.15, -0.15], [-0.15, 0.15], [0.15, 0.15]]) {
      const rope = new THREE.Mesh(ropeGeo, ropeMat);
      rope.position.set(rx * 0.8, -1.45, rz * 0.8);
      g.add(rope);
    }
    const burnerMat = new THREE.MeshStandardMaterial({
      color: 0xffb454, roughness: 0.4, metalness: 0.1,
      emissive: 0xff8c1a, emissiveIntensity: 1.6,
    });
    const burner = new THREE.Mesh(burnerGeo, burnerMat);
    burner.position.y = -1.42;
    g.add(burner);
    g.visible = false;
    group.add(g);
    return { group: g, envelope, throat, burnerMat, balloonId: null };
  }

  const pool = [];
  for (let i = 0; i < POOL_SIZE; i++) pool.push(createBalloonAssembly());

  function update(balloons, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(balloons) ? balloons : [];
    const time = Number.isFinite(opts.time) ? opts.time : 0;
    const offworld = opts.location === 'offworld';
    const flying = road && typeof road.sampleAt === 'function' && list.length > 0;
    let used = 0;
    if (flying) {
      for (const balloon of list) {
        if (!balloon || used >= POOL_SIZE) break;
        const pos = balloonPosition(balloon, time);
        if (pos.s < 0) continue;
        const entry = pool[used++];
        const palette = Math.abs(Math.floor(balloon.palette || 0)) % BALLOON_PALETTES;
        const mat = offworld ? mats.offworld[palette] : mats.hills[palette];
        entry.envelope.material = mat;
        entry.throat.material = mat;
        entry.balloonId = balloon.id;
        entry.group.visible = true;
        const radius = Math.max(2, Number.isFinite(balloon.radiusM) ? balloon.radiusM : 8);
        entry.group.scale.setScalar(radius);
        let smp;
        try { smp = road.sampleAt(pos.s); } catch { entry.group.visible = false; used--; continue; }
        entry.group.position.set(
          smp.x + smp.rightX * pos.lat,
          smp.y + pos.heightM,
          smp.z + smp.rightZ * pos.lat,
        );
        entry.group.rotation.y = pos.rotation;
        // The burner breathes: a soft flare that waxes and wanes.
        const flare = 1.35 + 0.75 * Math.sin(time * 2.4 + (balloon.phase || 0) * 3.1)
          + 0.35 * Math.sin(time * 7.3 + (balloon.phase || 0));
        entry.burnerMat.emissiveIntensity = Math.max(0.4, flare);
      }
    }
    for (let i = used; i < POOL_SIZE; i++) {
      pool[i].group.visible = false;
      pool[i].balloonId = null;
    }
  }

  function dispose() {
    for (const m of [...mats.hills, ...mats.offworld]) {
      if (m.map) m.map.dispose();
      if (m.emissiveMap && m.emissiveMap !== m.map) m.emissiveMap.dispose();
      m.dispose();
    }
    basketMat.dispose(); ropeMat.dispose();
    for (const geo of [envelopeGeo, throatGeo, basketGeo, ropeGeo, burnerGeo]) geo.dispose();
    for (const entry of pool) entry.burnerMat.dispose();
    scene.remove(group);
  }

  return { group, update, dispose };
}
