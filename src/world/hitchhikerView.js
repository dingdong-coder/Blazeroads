// Blazeroads — hitchhiker view (three.js): the visible traveller for
// the pure riders in hitchhikers.js — a pooled low-poly figure with a
// pack, standing on the right verge with a thumb out (a glowing
// wrist-band offworld), swaying idly and waving harder as the car
// closes in — plus a destination board on the approach verge naming
// the place the current passenger is bound for. Assemblies are
// created as riders enter the streamed window and dropped (shared
// geometry/materials kept) as they leave it, so a long drive allocates
// nothing per frame beyond the window's own figures.
import * as THREE from 'three';
import { destinationName } from './hitchhikers.js';

const POOL = 4;
const COAT_COLOURS = [0xb3392e, 0x2b6cb0, 0x3d9970, 0xd98e1f, 0x6b4fa1, 0x4a6b8a, 0xa85d7d, 0x707880];
const SKIN_COLOURS = [0xe8b88a, 0x8a5c3e, 0xc98a5e, 0x6e4530];

function std(color, roughness = 0.95) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
}
function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

// One traveller: legs, a coat torso on a slight lean, a head with a
// cap, a pack on the back, and two arm pivots — the road-side arm
// raised with a thumb out (waved gently when a car draws near), the
// other hanging by the pack strap.
function createTraveller() {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  const coat = std(0xb3392e, 0.9);
  const skin = std(0xe8b88a, 0.75);
  const trousers = std(0x333a44, 0.95);
  const packMat = std(0x5c4a2f, 0.95);
  const bandMat = new THREE.MeshStandardMaterial({
    color: 0x7de8ff, emissive: 0x38b6d8, emissiveIntensity: 1.2, roughness: 0.4,
  });

  const legGeo = new THREE.BoxGeometry(0.16, 0.8, 0.19);
  const limbGeo = new THREE.BoxGeometry(0.12, 0.62, 0.15);
  legGeo.translate(0, -0.4, 0);
  limbGeo.translate(0, -0.26, 0);
  const legs = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.11, 0.82, 0);
    pivot.add(mesh(legGeo, trousers));
    group.add(pivot);
    legs.push(pivot);
  }
  const torso = new THREE.Group();
  torso.position.set(0, 0.82, 0);
  const coatMesh = mesh(new THREE.BoxGeometry(0.46, 0.68, 0.27), coat, 0, 0.34, 0);
  torso.add(coatMesh);
  const hips = mesh(new THREE.BoxGeometry(0.4, 0.2, 0.24), trousers, 0, 0.05, 0);
  torso.add(hips);
  torso.add(mesh(new THREE.BoxGeometry(0.42, 0.55, 0.2), packMat, 0, 0.36, 0.24)); // pack on the back (+Z local)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.72, 0);
  headPivot.add(mesh(new THREE.SphereGeometry(0.17, 12, 10), skin, 0, 0.16, 0));
  const cap = mesh(new THREE.CylinderGeometry(0.18, 0.19, 0.1, 12), coat, 0, 0.3, 0);
  headPivot.add(cap);
  headPivot.add(mesh(new THREE.BoxGeometry(0.24, 0.04, 0.18), coat, 0, 0.26, -0.2)); // cap brim toward road (-Z)
  torso.add(headPivot);
  group.add(torso);

  const arms = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.29, 0.62, 0);
    pivot.add(mesh(limbGeo, coat));
    const hand = mesh(new THREE.BoxGeometry(0.11, 0.14, 0.11), skin, 0, -0.58, 0);
    pivot.add(hand);
    const thumb = mesh(new THREE.BoxGeometry(0.05, 0.14, 0.05), skin, 0, -0.68, -0.05);
    pivot.add(thumb);
    const band = mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.08, 10), bandMat, 0, -0.5, 0);
    band.visible = false;
    pivot.add(band);
    torso.add(pivot);
    arms.push(pivot);
    pivot.userData.band = band;
  }
  return { group, coat, skin, torso, legs, arms, bandMats: [bandMat] };
}

function destBoardTexture(text) {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 192;
  const g = cv.getContext('2d');
  g.fillStyle = '#274436';
  g.fillRect(0, 0, 512, 192);
  g.strokeStyle = '#f2ead8';
  g.lineWidth = 8;
  g.strokeRect(8, 8, 496, 176);
  g.fillStyle = '#f2ead8';
  g.textAlign = 'center';
  g.font = 'bold 30px sans-serif';
  g.fillText('TAKING A PASSENGER TO', 256, 58);
  let fontPx = 58;
  const label = String(text || 'PLACE').toUpperCase();
  g.font = `bold ${fontPx}px sans-serif`;
  while (g.measureText(label).width > 440 && fontPx > 24) {
    fontPx -= 4;
    g.font = `bold ${fontPx}px sans-serif`;
  }
  g.fillText(label, 256, 132);
  g.font = '24px sans-serif';
  g.fillText('STOP HERE TO LET THEM OUT', 256, 168);
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createHitchhikers(scene) {
  const group = new THREE.Group();
  group.name = 'hitchhikers';
  group.frustumCulled = false;
  scene.add(group);

  const pool = [];
  for (let i = 0; i < POOL; i++) {
    const t = createTraveller();
    t.group.visible = false;
    group.add(t.group);
    pool.push({ ...t, riderId: null });
  }

  // Destination board for the passenger aboard (one at a time).
  const steel = std(0x9aa3ab, 0.5);
  steel.metalness = 0.7;
  const boardMat = std(0x274436, 0.8);
  const postGeo = new THREE.CylinderGeometry(0.06, 0.08, 2.7, 10);
  const boardGeo = new THREE.BoxGeometry(2.6, 1.0, 0.06);
  const faceGeo = new THREE.PlaneGeometry(2.52, 0.95);
  let destBoard = null;
  let destBoardKey = '';

  function groundY(road, terrain, s, lat) {
    let hw = 3.6;
    try { hw = road.widthAt(s); } catch { /* default */ }
    const smp = road.sampleAt(s);
    const x = smp.x + smp.rightX * lat;
    const z = smp.z + smp.rightZ * lat;
    const y = (Math.abs(lat) <= hw + 0.4 || !terrain || typeof terrain.heightAt !== 'function')
      ? smp.y : terrain.heightAt(x, z);
    return { smp, x, y, z, hw };
  }

  function update(opts = {}) {
    const road = opts.road || null;
    const terrain = opts.terrain || null;
    const time = Number.isFinite(opts.time) ? opts.time : 0;
    const carS = Number.isFinite(opts.carS) ? opts.carS : 0;
    const offworld = opts.location === 'offworld';
    const riders = Array.isArray(opts.riders) ? opts.riders : [];
    const aboardRider = opts.aboardRider || null;

    // Figures from the layout window (the aboard rider is in the car).
    const visible = riders.filter((r) => r && (!aboardRider || r.id !== aboardRider.id));
    for (let i = 0; i < pool.length; i++) {
      const slot = pool[i];
      const r = visible[i];
      if (!r || !road || typeof road.sampleAt !== 'function') {
        slot.group.visible = false;
        slot.riderId = null;
        continue;
      }
      try {
        const lat = (groundY(road, terrain, r.s, 0).hw) + (r.latM ?? 1.8);
        const { smp, x, y, z } = groundY(road, terrain, r.s, lat);
        const coatHex = COAT_COLOURS[Math.floor((r.coatTone ?? 0) * COAT_COLOURS.length) % COAT_COLOURS.length];
        const skinHex = SKIN_COLOURS[Math.floor((r.skinTone ?? 0) * SKIN_COLOURS.length) % SKIN_COLOURS.length];
        slot.coat.color.setHex(offworld ? new THREE.Color(coatHex).offsetHSL(0.08, 0.1, 0.06).getHex() : coatHex);
        slot.skin.color.setHex(skinHex);
        for (const arm of slot.arms) arm.userData.band.visible = offworld;

        const distM = Math.abs(r.s - carS);
        const near = distM < 90;
        // Face the road (toward -right): local -Z is forward, so yaw
        // the figure a quarter-turn from road heading toward the lane.
        slot.group.position.set(x, y, z);
        slot.group.rotation.y = smp.heading - Math.PI / 2;
        slot.group.rotation.z = 0;
        const bob = Math.sin(time * 1.1 + (r.coatTone || 0) * 9) * 0.012;
        slot.torso.position.y = 0.82 + bob;
        slot.torso.rotation.z = Math.sin(time * 0.6 + (r.coatTone || 0) * 7) * 0.03;
        // Road-side arm (local -X after the yaw faces the tarmac):
        // raised out with the thumb up, waving gently as the car nears.
        const wave = near ? Math.sin(time * 3.2) * 0.22 : Math.sin(time * 0.9) * 0.05;
        slot.arms[0].rotation.z = -2.25 + wave;      // raised sideways-up
        slot.arms[0].rotation.x = near ? Math.sin(time * 3.2) * 0.3 : 0;
        slot.arms[1].rotation.z = 0.12;              // hanging by the pack
        slot.arms[1].rotation.x = 0.15;
        slot.legs[0].rotation.x = 0.04;
        slot.legs[1].rotation.x = -0.04;
        const sc = r.scale || 1;
        slot.group.scale.set(sc, sc, sc);
        slot.group.visible = true;
        slot.riderId = r.id;
      } catch { slot.group.visible = false; }
    }

    // Destination board naming where the passenger is bound.
    const wantKey = aboardRider ? `${aboardRider.id}:${opts.location || 'hills'}` : '';
    if (destBoard && wantKey !== destBoardKey) {
      group.remove(destBoard);
      destBoard = null;
      destBoardKey = '';
    }
    if (aboardRider && road && typeof road.sampleAt === 'function') {
      try {
        if (!destBoard) {
          destBoard = new THREE.Group();
          const key = `${aboardRider.id}:${destinationName(aboardRider, opts.location)}`;
          const faceMat = new THREE.MeshStandardMaterial({
            map: destBoardTexture(destinationName(aboardRider, opts.location)), roughness: 0.55, metalness: 0,
          });
          const p1 = mesh(postGeo, steel, -1.0, 1.35, 0);
          const p2 = mesh(postGeo, steel, 1.0, 1.35, 0);
          const board = mesh(boardGeo, boardMat, 0, 2.3, 0);
          const face = new THREE.Mesh(faceGeo, faceMat);
          face.position.set(0, 2.3, 0.04);
          destBoard.add(p1, p2, board, face);
          destBoard.userData.faceMat = faceMat;
          destBoardKey = wantKey;
          destBoard.userData.key = key;
          group.add(destBoard);
        }
        const lat = groundY(road, terrain, aboardRider.destS, 0).hw + 2.0;
        const { smp, x, y, z } = groundY(road, terrain, aboardRider.destS, lat);
        // Board stands a little short of the destination so the stop
        // point (destS) reads as "here".
        destBoard.position.set(
          smp.x - smp.dirX * 4 + smp.rightX * lat,
          y,
          smp.z - smp.dirZ * 4 + smp.rightZ * lat,
        );
        destBoard.rotation.y = smp.heading;
        destBoard.visible = true;
      } catch { if (destBoard) destBoard.visible = false; }
    }
  }

  function dispose() {
    if (destBoard) { group.remove(destBoard); destBoard = null; }
    group.traverse((o) => {
      o.geometry?.dispose?.();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose?.());
    });
    scene.remove(group);
  }

  return { group, update, dispose };
}
