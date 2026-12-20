// Blazeroads — average-speed check view (three.js): the roadside picture
// for the pure zones in speedZones.js. Each check gets a signed board and
// a camera cabinet at its start and the finish camera at its end, on the
// driver's verge — the lens aimed back at approaching traffic, which is
// the -forward direction, so with the contracts convention a unit built
// facing +Z sits correctly under rotation.y = roadHeading. Assemblies
// are created as zones enter the streamed window and dropped (shared
// geometry/materials kept) as they leave it, so a long drive allocates
// nothing per frame.
import * as THREE from 'three';

function signTexture(limitKmh) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 176;
  const g = cv.getContext('2d');
  g.fillStyle = '#f5f2e8';
  g.fillRect(0, 0, 256, 176);
  g.strokeStyle = '#b3392e';
  g.lineWidth = 10;
  g.strokeRect(5, 5, 246, 166);
  g.fillStyle = '#22262b';
  g.font = 'bold 30px sans-serif';
  g.textAlign = 'center';
  g.fillText('SPEED', 128, 44);
  g.fillText('CHECK', 128, 78);
  // Limit roundel.
  g.beginPath();
  g.arc(196, 116, 40, 0, Math.PI * 2);
  g.fillStyle = '#ffffff';
  g.fill();
  g.lineWidth = 11;
  g.strokeStyle = '#c1271b';
  g.stroke();
  g.fillStyle = '#22262b';
  g.font = 'bold 44px sans-serif';
  g.fillText(String(limitKmh), 196, 132);
  // Camera glyph.
  g.fillStyle = '#22262b';
  g.fillRect(38, 96, 84, 52);
  g.beginPath();
  g.moveTo(122, 106); g.lineTo(160, 88); g.lineTo(160, 156); g.lineTo(122, 140);
  g.closePath(); g.fill();
  g.fillStyle = '#f5f2e8';
  g.beginPath();
  g.arc(72, 122, 15, 0, Math.PI * 2);
  g.fill();
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSpeedZones(scene) {
  const group = new THREE.Group();
  group.name = 'speed-zones';
  group.frustumCulled = false;
  scene.add(group);

  const steel = new THREE.MeshStandardMaterial({ color: 0x8b939c, roughness: 0.55, metalness: 0.65 });
  const cabinetMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c3, roughness: 0.8, metalness: 0.05 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.6, metalness: 0.3 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xf2b32c, roughness: 0.5, metalness: 0.1, emissive: 0x553a00 });
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x10151c, roughness: 0.15, metalness: 0.4, emissive: 0x1c2f4a, emissiveIntensity: 0.7 });
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.08, 3.1, 10);
  const postGeo = new THREE.BoxGeometry(0.09, 2.4, 0.09);
  const boardGeo = new THREE.BoxGeometry(2.1, 1.45, 0.07);
  const headGeo = new THREE.BoxGeometry(0.62, 0.34, 0.78);
  const lensGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.16, 14);
  const cabinetGeo = new THREE.BoxGeometry(0.62, 1.05, 0.42);
  const bandGeo = new THREE.BoxGeometry(0.64, 0.12, 0.8);
  const signTextures = new Map();

  function signFace(limitKmh) {
    if (!signTextures.has(limitKmh)) {
      signTextures.set(limitKmh, new THREE.MeshStandardMaterial({
        map: signTexture(limitKmh), roughness: 0.55, metalness: 0,
      }));
    }
    return signTextures.get(limitKmh);
  }

  function mesh(geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    return m;
  }

  // Signed board on twin posts, face toward approaching traffic (+Z local).
  function createSign(limitKmh) {
    const g = new THREE.Group();
    g.add(mesh(postGeo, steel, -0.8, 1.2, 0), mesh(postGeo, steel, 0.8, 1.2, 0));
    const board = mesh(boardGeo, cabinetMat, 0, 2.05, 0);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(2.02, 1.37), signFace(limitKmh));
    face.position.set(0, 2.05, 0.045);
    g.add(board, face);
    return g;
  }

  // Camera cabinet + pole + head with lens, aimed at +Z (approaching cars).
  function createCameraUnit(withCabinet) {
    const g = new THREE.Group();
    g.add(mesh(poleGeo, steel, 0, 1.55, 0));
    const head = mesh(headGeo, darkMat, 0, 2.95, 0.1);
    head.rotation.x = 0.12;
    const lens = mesh(lensGeo, lensMat, 0, 2.93, 0.52);
    lens.rotation.x = Math.PI / 2 + 0.12;
    const band = mesh(bandGeo, yellowMat, 0, 3.16, 0.1);
    band.rotation.x = 0.12;
    g.add(head, lens, band);
    if (withCabinet) g.add(mesh(cabinetGeo, cabinetMat, 0.55, 0.53, 0));
    return g;
  }

  const placed = new Map(); // zone id -> assembly group

  function placeAssembly(zone, road, terrain) {
    const g = new THREE.Group();
    const at = (s, lat) => {
      const smp = road.sampleAt(s);
      const x = smp.x + smp.rightX * lat;
      const z = smp.z + smp.rightZ * lat;
      let y = smp.y;
      let hw = 3.6;
      try { hw = road.widthAt(s); } catch { /* default */ }
      if (Math.abs(lat) > hw + 0.4 && terrain && typeof terrain.heightAt === 'function') {
        try { y = terrain.heightAt(x, z); } catch { /* road height */ }
      }
      return { x, y, z, heading: smp.heading, hw };
    };
    const put = (unit, s, lat) => {
      const p = at(s, lat);
      unit.position.set(p.x, p.y, p.z);
      unit.rotation.y = p.heading;
      g.add(unit);
    };
    const hw0 = (() => { try { return road.widthAt(zone.s0); } catch { return 3.6; } })();
    const verge = hw0 + 2.1;
    // Start: the board first, then its camera a few metres in. Finish:
    // the closing camera, on the same verge, as the stretch ends.
    put(createSign(zone.limitKmh), zone.s0 - 6, verge);
    put(createCameraUnit(true), zone.s0 + 4, verge);
    put(createCameraUnit(false), Math.max(zone.s0 + 10, zone.s1 - 4), verge);
    return g;
  }

  function drop(assembly) {
    group.remove(assembly);
    assembly.traverse((o) => {
      // Sign faces carry their own plane geometry; everything else is
      // shared and must survive for the next zone.
      if (o.isMesh && o.geometry && o.geometry.type === 'PlaneGeometry') o.geometry.dispose();
    });
  }

  function update(zones, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(zones) ? zones : [];
    if (!road || typeof road.sampleAt !== 'function') {
      for (const [id, a] of placed) { drop(a); placed.delete(id); }
      return;
    }
    const wanted = new Set(list.map((z) => z.id));
    for (const [id, a] of [...placed]) {
      if (!wanted.has(id)) { drop(a); placed.delete(id); }
    }
    for (const zone of list) {
      if (!zone || placed.has(zone.id)) continue;
      const assembly = placeAssembly(zone, road, opts.terrain || null);
      group.add(assembly);
      placed.set(zone.id, assembly);
    }
  }

  function dispose() {
    for (const a of placed.values()) drop(a);
    placed.clear();
    for (const tex of signTextures.values()) { tex.map?.dispose(); tex.dispose(); }
    signTextures.clear();
    for (const m of [steel, cabinetMat, darkMat, yellowMat, lensMat]) m.dispose();
    for (const geo of [poleGeo, postGeo, boardGeo, headGeo, lensGeo, cabinetGeo, bandGeo]) geo.dispose();
    scene.remove(group);
  }

  return { group, update, dispose };
}
