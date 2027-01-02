// Blazeroads — firefly view (three.js): the living verge light for
// the pure fireflies in fireflies.js. One pooled THREE.Points cloud
// (three swarms' worth) with per-point colours, posed each frame
// from the deterministic fireflyPose()/fireflyBlink() pair so the
// picture and the HUD always agree. Additive sprites only — no
// shadows, no collision, just low warm light over the grass
// (cyan-violet glow motes offworld).
import * as THREE from 'three';
import { fireflyPose, fireflyBlink, fireflyStrength, FIREFLY_MAX_COUNT } from './fireflies.js';

const MAX_SWARMS = 3;
const MAX_POINTS = MAX_SWARMS * FIREFLY_MAX_COUNT;

// Per-biome glow colour (linear-ish RGB multipliers on the blink).
const HILLS_RGB = [1.0, 0.82, 0.32];
const OFFWORLD_RGB = [0.55, 0.92, 1.0];

function glowTexture() {
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 64;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.25)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFireflies(scene) {
  const group = new THREE.Group();
  group.name = 'fireflies';
  group.frustumCulled = false;
  scene.add(group);

  const positions = new Float32Array(MAX_POINTS * 3);
  const colors = new Float32Array(MAX_POINTS * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setDrawRange(0, 0);

  const tex = glowTexture();
  const mat = new THREE.PointsMaterial({
    size: 0.42,
    map: tex,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  group.add(points);

  function update(swarms, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(swarms) ? swarms : [];
    const time = Number.isFinite(opts.time) ? opts.time : 0;
    const carS = Number.isFinite(opts.carS) ? opts.carS : 0;
    const suitability = Number.isFinite(opts.suitability) ? opts.suitability : 0;
    const rgb = opts.location === 'offworld' ? OFFWORLD_RGB : HILLS_RGB;
    let used = 0;
    if (road && typeof road.sampleAt === 'function' && suitability > 0 && list.length > 0) {
      outer:
      for (const swarm of list) {
        if (!swarm || !Array.isArray(swarm.members)) continue;
        const strength = fireflyStrength(swarm, carS, suitability);
        if (strength <= 0.01) continue;
        // Swell over the approach too: the HUD horizon (450 m) is well
        // inside the view window, so a swarm ahead already faintly
        // glows on the verge before the strength peak.
        for (const member of swarm.members) {
          if (used >= MAX_POINTS) break outer;
          const pose = fireflyPose(swarm, member, time);
          if (pose.s < 0) continue;
          let smp;
          try { smp = road.sampleAt(pose.s); } catch { continue; }
          const glow = fireflyBlink(member, time) * strength;
          const o = used * 3;
          positions[o] = smp.x + smp.rightX * pose.latM;
          positions[o + 1] = smp.y + pose.heightM;
          positions[o + 2] = smp.z + smp.rightZ * pose.latM;
          colors[o] = rgb[0] * glow;
          colors[o + 1] = rgb[1] * glow;
          colors[o + 2] = rgb[2] * glow;
          used++;
        }
      }
    }
    geo.setDrawRange(0, used);
    if (used > 0) {
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    }
    group.visible = used > 0;
  }

  function dispose() {
    tex.dispose();
    mat.dispose();
    geo.dispose();
    scene.remove(group);
  }

  return { group, update, dispose };
}
