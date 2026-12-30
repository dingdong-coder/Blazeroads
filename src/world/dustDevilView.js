// Blazeroads — dust devil view (three.js): the visible funnel for
// the pure whirlwinds in dustDevils.js. One pooled assembly per live
// devil, posed from the tracker snapshots (road-space s/lat/state):
// a leaning translucent funnel spinning on its snapshot rotation —
// two nested open cones plus a skirt of orbiting debris points and a
// dust disc at the foot — so the push the pure logic applies reads
// as wind you can see coming. Plus the amber DUST DEVIL advance
// board on the approach verge. Assemblies are created as devils
// enter the tracked window and dropped (geometries/materials kept
// where shared) as they leave it, so a long drive allocates nothing
// per frame.
import * as THREE from 'three';

const DEBRIS_PER_DEVIL = 70;

function signTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 176;
  const g = cv.getContext('2d');
  g.fillStyle = '#f2b32c';
  g.fillRect(0, 0, 256, 176);
  g.strokeStyle = '#22262b';
  g.lineWidth = 10;
  g.strokeRect(5, 5, 246, 166);
  g.fillStyle = '#22262b';
  g.textAlign = 'center';
  g.font = 'bold 40px sans-serif';
  g.fillText('DUST', 128, 60);
  g.fillText('DEVIL', 128, 104);
  // A little spiral funnel under the words.
  g.lineWidth = 6;
  g.strokeStyle = '#22262b';
  g.beginPath();
  g.moveTo(96, 126); g.lineTo(160, 126);
  g.lineTo(134, 158); g.lineTo(122, 158);
  g.closePath();
  g.stroke();
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function mulberry32(a) {
  let t = a >>> 0;
  return () => {
    t = (t + 0x6D2B79F5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function createDustDevils(scene) {
  const group = new THREE.Group();
  group.name = 'dust-devils';
  group.frustumCulled = false;
  scene.add(group);

  const steel = new THREE.MeshStandardMaterial({ color: 0x8b939c, roughness: 0.55, metalness: 0.65 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c3, roughness: 0.8, metalness: 0.05 });
  const faceMat = new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.55, metalness: 0 });
  const postGeo = new THREE.CylinderGeometry(0.06, 0.08, 2.6, 10);
  const boardGeo = new THREE.BoxGeometry(1.5, 1.05, 0.06);
  const faceGeo = new THREE.PlaneGeometry(1.44, 0.99);

  // Unit funnel: height 1 from the ground up (translated so the foot
  // sits at local y=0), radius 1 at the wide top narrowing to 0.38 at
  // the foot. Each devil scales it to its own height and skirt.
  const funnelGeo = new THREE.CylinderGeometry(1, 0.38, 1, 24, 5, true);
  funnelGeo.translate(0, 0.5, 0);
  const discGeo = new THREE.CircleGeometry(1, 24);
  discGeo.rotateX(-Math.PI / 2);

  function mesh(geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    return m;
  }

  // Amber advance board on twin posts, face toward approaching
  // traffic (+Z local — the contracts heading convention).
  function createSign() {
    const g = new THREE.Group();
    g.add(mesh(postGeo, steel, -0.5, 1.3, 0), mesh(postGeo, steel, 0.5, 1.3, 0));
    const board = mesh(boardGeo, boardMat, 0, 2.1, 0);
    board.castShadow = true;
    const face = new THREE.Mesh(faceGeo, faceMat);
    face.position.set(0, 2.1, 0.04);
    g.add(board, face);
    return g;
  }

  function createDevilAssembly(snapshot, offworld) {
    const g = new THREE.Group();
    const tilt = new THREE.Group(); // lean into the crossing drift
    tilt.rotation.z = (snapshot.fromSide || 1) * 0.1;
    g.add(tilt);

    const dustColor = offworld ? 0xa79bc4 : 0xcbb489;
    const outerMat = new THREE.MeshStandardMaterial({
      color: dustColor, roughness: 1, metalness: 0,
      transparent: true, opacity: 0.32, depthWrite: false,
      side: THREE.DoubleSide,
    });
    const outer = new THREE.Mesh(funnelGeo, outerMat);
    tilt.add(outer);

    const innerMat = new THREE.MeshBasicMaterial({
      color: dustColor, transparent: true, opacity: 0.2,
      depthWrite: false, side: THREE.DoubleSide,
    });
    const inner = new THREE.Mesh(funnelGeo, innerMat);
    inner.scale.set(0.62, 0.82, 0.62);
    inner.rotation.y = 1.3;
    tilt.add(inner);

    const discMat = new THREE.MeshBasicMaterial({
      color: dustColor, transparent: true, opacity: 0.3,
      depthWrite: false, side: THREE.DoubleSide,
    });
    const disc = new THREE.Mesh(discGeo, discMat);
    disc.position.y = 0.06;
    g.add(disc);

    // Orbiting debris: points spiralling up the funnel; heights and
    // phases are fixed per assembly, the snapshot rotation carries
    // them round.
    const rng = mulberry32(0xd057 ^ (snapshot.id.length * 131));
    const seeds = [];
    for (let i = 0; i < DEBRIS_PER_DEVIL; i++) {
      seeds.push({
        h: rng(),
        phase: rng() * Math.PI * 2,
        wobble: 0.75 + rng() * 0.5,
      });
    }
    const pos = new Float32Array(DEBRIS_PER_DEVIL * 3);
    const geo = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(pos, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', attr);
    const ptsMat = new THREE.PointsMaterial({
      color: dustColor, size: 0.22, sizeAttenuation: true,
      transparent: true, opacity: 0.75, depthWrite: false,
    });
    const points = new THREE.Points(geo, ptsMat);
    points.frustumCulled = false;
    tilt.add(points);

    return {
      group: g, tilt, outer, inner, disc, points, pos, attr, seeds,
      mats: [outerMat, innerMat, discMat, ptsMat],
      geo,
    };
  }

  const placed = new Map(); // devil id -> assembly
  const signs = new Map();  // devil id -> sign group

  function dropDevil(entry) {
    group.remove(entry.group);
    entry.geo.dispose();
    for (const m of entry.mats) m.dispose();
  }

  function update(snapshots, opts = {}) {
    const road = opts.road || null;
    const terrain = opts.terrain || null;
    const offworld = opts.location === 'offworld';
    const opacityScale = Number.isFinite(opts.opacityScale)
      ? Math.max(0, Math.min(1.2, opts.opacityScale)) : 0;
    const list = Array.isArray(snapshots) ? snapshots : [];

    if (!road || typeof road.sampleAt !== 'function' || opacityScale <= 0.01) {
      for (const entry of placed.values()) dropDevil(entry);
      placed.clear();
      for (const s of signs.values()) group.remove(s);
      signs.clear();
      return;
    }

    const wanted = new Set(list.map((d) => d && d.id));
    for (const [id, entry] of [...placed]) {
      if (!wanted.has(id)) { dropDevil(entry); placed.delete(id); }
    }

    for (const d of list) {
      if (!d) continue;
      let entry = placed.get(d.id);
      if (!entry) {
        entry = createDevilAssembly(d, offworld);
        placed.set(d.id, entry);
        group.add(entry.group);
      }
      let smp;
      try { smp = road.sampleAt(d.s); } catch { continue; }
      const x = smp.x + smp.rightX * d.lat;
      const z = smp.z + smp.rightZ * d.lat;
      let hw = 3.6;
      try { hw = road.widthAt(d.s); } catch { /* default */ }
      const y = (Math.abs(d.lat) <= hw + 0.4 || !terrain
        || typeof terrain.heightAt !== 'function')
        ? smp.y : terrain.heightAt(x, z);

      const height = Math.max(2, d.heightM || 8);
      const radius = Math.max(0.6, d.radiusM || 1.6);
      const strength = Math.max(0, Math.min(1, d.strength ?? d.peak ?? 0.6));

      entry.group.position.set(x, y, z);
      entry.group.rotation.y = smp.heading;
      entry.tilt.rotation.y = d.rotation || 0;
      entry.outer.scale.set(radius * 1.7, height, radius * 1.7);
      entry.disc.scale.set(radius * 2.4, 1, radius * 2.4);
      entry.outer.material.opacity = (0.2 + 0.3 * strength) * opacityScale;
      entry.inner.material.opacity = (0.12 + 0.18 * strength) * opacityScale;
      entry.disc.material.opacity = (0.18 + 0.25 * strength) * opacityScale;
      entry.points.material.opacity = (0.45 + 0.45 * strength) * opacityScale;

      // Debris spirals up the funnel: radius grows with height,
      // angle carries the snapshot rotation plus each mote's phase.
      const topR = radius * 1.7;
      const botR = radius * 0.65;
      for (let i = 0; i < DEBRIS_PER_DEVIL; i++) {
        const sd = entry.seeds[i];
        const r = (botR + (topR - botR) * sd.h) * sd.wobble;
        const a = sd.phase + sd.h * 2.2; // the tilt group carries the spin
        entry.pos[i * 3] = Math.cos(a) * r;
        entry.pos[i * 3 + 1] = 0.25 + sd.h * (height - 0.4);
        entry.pos[i * 3 + 2] = Math.sin(a) * r;
      }
      entry.attr.needsUpdate = true;
      entry.group.visible = true;
    }

    // Advance boards for devils in the streamed window.
    const layout = Array.isArray(opts.layout) ? opts.layout : [];
    const wantedSigns = new Set(layout.map((d) => d && d.id));
    for (const [id, sign] of [...signs]) {
      if (!wantedSigns.has(id)) { group.remove(sign); signs.delete(id); }
    }
    for (const d of layout) {
      if (!d || signs.has(d.id)) continue;
      try {
        const signS = Math.max(0, d.sCross - 28);
        const smp = road.sampleAt(signS);
        let hw0 = 3.6;
        try { hw0 = road.widthAt(signS); } catch { /* default */ }
        const lat = d.fromSide * (hw0 + 2.0);
        const sign = createSign();
        sign.position.set(
          smp.x + smp.rightX * lat, smp.y, smp.z + smp.rightZ * lat,
        );
        sign.rotation.y = smp.heading;
        group.add(sign);
        signs.set(d.id, sign);
      } catch { /* the sign is garnish; the funnel is the feature */ }
    }
  }

  function dispose() {
    for (const entry of placed.values()) dropDevil(entry);
    placed.clear();
    for (const s of signs.values()) group.remove(s);
    signs.clear();
    faceMat.map?.dispose();
    faceMat.dispose();
    steel.dispose();
    boardMat.dispose();
    funnelGeo.dispose();
    discGeo.dispose();
    postGeo.dispose();
    boardGeo.dispose();
    faceGeo.dispose();
    scene.remove(group);
  }

  return { group, update, dispose };
}
