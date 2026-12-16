// Blazeroads — camera rig (src/camera.js)
//
// Contract: src/contracts.js. Heading convention:
//   forward(x,z) = (-sin θ, -cos θ), right(x,z) = (cos θ, -sin θ),
//   steering right (+steer) decreases θ.
//
// Modes cycle: chase → hood → cockpit → cine.
// Smoothing is frame-rate independent: alpha = 1 - exp(-rate * dt).
// No allocations in update(): all scratch vectors are module-scope temps;
// the smoothed position/look targets live in the rig closure.

import * as THREE from 'three';

const MODES = ['chase', 'hood', 'cockpit', 'cine'];
const BASE_FOV = { chase: 62, hood: 66, cockpit: 68, cine: 54 };
const CHASE_POS_RATE = 6;
const CHASE_LOOK_RATE = 8;
const NEAR_DIRECT_POS_RATE = 40; // hood / cockpit position (see hood note)
const NEAR_DIRECT_LOOK_RATE = 30;
const CINE_RATE = 2.5;
const DIST_MIN = 4.5;
const DIST_MAX = 20;
const DIST_DEFAULT = 9;

// Module-scope scratch vectors (shared; update() is synchronous).
const _carPos = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _effForward = new THREE.Vector3();
const _effRight = new THREE.Vector3();
const _offset = new THREE.Vector3();
const _lookDir = new THREE.Vector3();
const _desiredPos = new THREE.Vector3();
const _desiredLook = new THREE.Vector3();
const _shake = new THREE.Vector3();

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function finiteOr(v, fallback) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function createCameraRig(camera, options = {}) {
  const groundAt =
    options && typeof options.groundAt === 'function' ? options.groundAt : null;

  const smoothedPos = new THREE.Vector3();
  const smoothedLook = new THREE.Vector3();

  let mode = 'chase';
  let chaseDist = DIST_DEFAULT;
  let yawOffset = 0;
  let pitchOffset = 0;
  let trauma = 0;
  let projectedFov = null; // fov value last sent to updateProjectionMatrix()
  let reduceShake = false;
  let elapsed = 0;
  let cineAngle = 0;
  // Snap on the first update and after reset()/mode changes, so the rig
  // never sweeps in from the origin or through the car on a mode switch.
  let needsSnap = true;

  // --- free-look drag state -------------------------------------------------
  let attachedCanvas = null;
  let dragging = false;
  let activePointerId = null;
  let lastX = 0;
  let lastY = 0;

  function clearOffsets() {
    yawOffset = 0;
    pitchOffset = 0;
  }

  function setMode(next) {
    if (!MODES.includes(next)) return mode;
    clearOffsets(); // offsets persist only until setMode/cycleMode/reset
    if (next !== mode) {
      mode = next;
      needsSnap = true;
    }
    return mode;
  }

  function cycleMode() {
    const i = MODES.indexOf(mode);
    return setMode(MODES[(i + 1) % MODES.length]);
  }

  function reset() {
    needsSnap = true; // snap smoothed pos/look to the car on next update
    clearOffsets();
  }

  function addTrauma(amount) {
    const a = finiteOr(amount, 0);
    trauma = clamp(trauma + a, 0, 1);
    return trauma;
  }

  function setReduceShake(on) {
    reduceShake = !!on;
  }

  // Driving-tab feel settings (1.0.1): chase distance, speed-FOV kick, shake gain.
  let fovKick = 1;
  let shakeGain = 1;
  function setChaseDistance(d) {
    chaseDist = clamp(finiteOr(d, DIST_DEFAULT), DIST_MIN, DIST_MAX);
  }
  function setFovKick(x) { fovKick = clamp(finiteOr(x, 1), 0, 2); }
  function setShakeGain(x) { shakeGain = clamp(finiteOr(x, 1), 0, 2); }

  function groundClampY(x, z) {
    if (!groundAt) return null;
    const g = groundAt(x, z);
    return typeof g === 'number' && Number.isFinite(g) ? g + 1.5 : null;
  }

  function update(dtRaw, state, extras) {
    if (!camera || !camera.position || !state) return;
    const dt = Math.max(0, finiteOr(dtRaw, 0));
    const ex = extras || {};
    const speedFrac = clamp(finiteOr(ex.speedFrac, 0), 0, 1);
    const boosting = !!ex.boosting;
    const steer = clamp(finiteOr(ex.steer, 0), -1, 1);
    // Contract mention: extras.cinematic requests the cine orbit for this
    // frame without changing the rig's own mode.
    const effectiveMode = ex.cinematic ? 'cine' : mode;

    const theta = finiteOr(state.heading, 0);
    const carX = finiteOr(state.x, 0);
    const carY = finiteOr(state.y, 0);
    const carZ = finiteOr(state.z, 0);

    _carPos.set(carX, carY, carZ);
    _forward.set(-Math.sin(theta), 0, -Math.cos(theta));

    let posRate = CHASE_POS_RATE;
    let lookRate = CHASE_LOOK_RATE;
    let minPosAlpha = 0;

    if (effectiveMode === 'chase') {
      // Free-look: yaw rotates the orbit around the car (via the effective
      // heading), pitch rotates the whole offset vector around the
      // effective right axis. Drag right → yawOffset < 0 → effective
      // heading decreases → view yaws right (FPS-style), and likewise
      // drag up pitches the view up. Matches yawOffset -= dx*0.005.
      const effTheta = theta + yawOffset;
      _effForward.set(-Math.sin(effTheta), 0, -Math.cos(effTheta));
      _effRight.set(Math.cos(effTheta), 0, -Math.sin(effTheta));

      _offset.copy(_effForward).multiplyScalar(-chaseDist);
      _offset.y = chaseDist * 0.34 + 1.2;
      if (pitchOffset !== 0) _offset.applyAxisAngle(_effRight, pitchOffset);
      _desiredPos.copy(_carPos).add(_offset);

      _lookDir.copy(_effForward).multiplyScalar(6);
      _lookDir.y = 1.1;
      if (pitchOffset !== 0) _lookDir.applyAxisAngle(_effRight, pitchOffset);
      _desiredLook.copy(_carPos).add(_lookDir);
    } else if (effectiveMode === 'hood') {
      // Just above the hood centre. Near-direct (no visible lag) with a
      // 0.05 minimum blend per spec to soften vibration; the
      // frame-independent term dominates at normal frame times.
      // Over the front hood (lead fix): at +0.3 the old point sat inside the
      // cabin and the bodywork filled the lower half of the frame.
      _desiredPos.copy(_carPos).addScaledVector(_forward, 1.1);
      _desiredPos.y = carY + 1.28;
      _desiredLook.copy(_desiredPos).addScaledVector(_forward, 40);
      _desiredLook.y = _desiredPos.y - 0.9;
      posRate = NEAR_DIRECT_POS_RATE;
      lookRate = NEAR_DIRECT_LOOK_RATE;
      minPosAlpha = 0.05;
    } else if (effectiveMode === 'cockpit') {
      _desiredPos.copy(_carPos).addScaledVector(_forward, 0.5);
      _desiredPos.y = carY + 1.26;
      // Slight yaw toward the steer input: steering right (+1) must turn
      // the look direction right, and right turns decrease heading.
      const lookTheta = theta - steer * 0.35;
      _lookDir.set(-Math.sin(lookTheta), 0, -Math.cos(lookTheta));
      _desiredLook.copy(_desiredPos).addScaledVector(_lookDir, 45);
      posRate = NEAR_DIRECT_POS_RATE;
      lookRate = NEAR_DIRECT_LOOK_RATE;
    } else {
      // cine: slow orbit around the car.
      cineAngle += dt * 0.07;
      _desiredPos.set(
        carX + Math.sin(cineAngle) * 10,
        carY + 2.6,
        carZ + Math.cos(cineAngle) * 10,
      );
      _desiredLook.set(carX, carY + 0.8, carZ);
      posRate = CINE_RATE;
      lookRate = CINE_RATE;
    }

    // Ground clamp for chase/cine: applied to the desired point (keeps the
    // smoothed trajectory legal) and again to the smoothed point below
    // (guarantees the emitted position even mid-transition).
    if (effectiveMode === 'chase' || effectiveMode === 'cine') {
      const minY = groundClampY(_desiredPos.x, _desiredPos.z);
      if (minY !== null && _desiredPos.y < minY) _desiredPos.y = minY;
    }

    // --- follow (smoothing) -------------------------------------------------
    if (needsSnap) {
      smoothedPos.copy(_desiredPos);
      smoothedLook.copy(_desiredLook);
      needsSnap = false;
    } else {
      let posAlpha = 1 - Math.exp(-posRate * dt);
      if (posAlpha < minPosAlpha) posAlpha = minPosAlpha;
      const lookAlpha = 1 - Math.exp(-lookRate * dt);
      smoothedPos.lerp(_desiredPos, posAlpha);
      smoothedLook.lerp(_desiredLook, lookAlpha);
    }

    if (effectiveMode === 'chase' || effectiveMode === 'cine') {
      const minY = groundClampY(smoothedPos.x, smoothedPos.z);
      if (minY !== null && smoothedPos.y < minY) smoothedPos.y = minY;
    }

    // --- speed FOV ------------------------------------------------------------
    // Speed term applies in every mode; the boost bonus only in chase/hood.
    // camera.fov always takes the lerped value (so it converges to the
    // target), but updateProjectionMatrix() is only called once the value
    // last projected has moved by >0.01, avoiding redundant matrix rebuilds
    // on the tail of the lerp.
    if (typeof camera.fov === 'number' && Number.isFinite(camera.fov)) {
      if (projectedFov === null) projectedFov = camera.fov;
      const base = BASE_FOV[effectiveMode];
      const boostBonus =
        boosting && (effectiveMode === 'chase' || effectiveMode === 'hood') ? 4 : 0;
      const targetFov = base + speedFrac * 9 * fovKick + boostBonus * fovKick;
      const fovAlpha = 1 - Math.exp(-3 * dt);
      let newFov = camera.fov + (targetFov - camera.fov) * fovAlpha;
      if (Math.abs(targetFov - newFov) <= 0.01) newFov = targetFov;
      if (newFov !== camera.fov) {
        camera.fov = newFov;
        if (
          Math.abs(newFov - projectedFov) > 0.01 &&
          typeof camera.updateProjectionMatrix === 'function'
        ) {
          camera.updateProjectionMatrix();
          projectedFov = newFov;
        }
      }
    }

    // --- emit position, then trauma shake last (additive) -------------------
    elapsed += dt;
    trauma = Math.max(0, trauma - 1.4 * dt);
    const shakeScale = trauma * trauma * 0.5 * shakeGain * (reduceShake ? 0.15 : 1);

    if (typeof camera.position.copy === 'function') {
      camera.position.copy(smoothedPos);
    } else {
      camera.position.x = smoothedPos.x;
      camera.position.y = smoothedPos.y;
      camera.position.z = smoothedPos.z;
    }
    if (typeof camera.lookAt === 'function') {
      camera.lookAt(smoothedLook);
    }
    if (shakeScale !== 0) {
      _shake.set(
        Math.sin(elapsed * 31),
        Math.sin(elapsed * 47) * 0.7,
        Math.sin(elapsed * 53),
      ).multiplyScalar(shakeScale);
      camera.position.x += _shake.x;
      camera.position.y += _shake.y;
      camera.position.z += _shake.z;
      if (camera.rotation) {
        camera.rotation.z +=
          trauma * trauma * 0.05 * shakeGain * (reduceShake ? 0.15 : 1) * Math.sin(elapsed * 39);
      }
    }
  }

  // --- pointer free-look + wheel zoom (attach to a canvas) ------------------
  function eventCoord(e, axis) {
    const primary = axis === 'x' ? e.clientX : e.clientY;
    if (typeof primary === 'number' && Number.isFinite(primary)) return primary;
    const off = axis === 'x' ? e.offsetX : e.offsetY;
    if (typeof off === 'number' && Number.isFinite(off)) return off;
    return null;
  }

  function onPointerDown(e) {
    if (!attachedCanvas || !e || e.button !== 0) return; // primary button only
    if (e.target && e.target !== attachedCanvas) return;
    if (dragging) return;
    dragging = true;
    activePointerId = e.pointerId != null ? e.pointerId : null;
    const x = eventCoord(e, 'x');
    const y = eventCoord(e, 'y');
    if (x !== null) lastX = x;
    if (y !== null) lastY = y;
    try {
      if (typeof attachedCanvas.setPointerCapture === 'function' && activePointerId !== null) {
        attachedCanvas.setPointerCapture(activePointerId);
      }
    } catch {
      /* capture unsupported / synthetic event — drag still works on-canvas */
    }
  }

  function onPointerMove(e) {
    if (!dragging || !e) return;
    if (activePointerId !== null && e.pointerId != null && e.pointerId !== activePointerId) return;
    if (e.target && attachedCanvas && e.target !== attachedCanvas) return;
    let x = eventCoord(e, 'x');
    let y = eventCoord(e, 'y');
    let dx;
    let dy;
    if (x !== null) {
      dx = x - lastX;
      lastX = x;
    } else if (typeof e.movementX === 'number' && Number.isFinite(e.movementX)) {
      dx = e.movementX;
    } else {
      return;
    }
    if (y !== null) {
      dy = y - lastY;
      lastY = y;
    } else if (typeof e.movementY === 'number' && Number.isFinite(e.movementY)) {
      dy = e.movementY;
    } else {
      dy = 0;
    }
    yawOffset = clamp(yawOffset - dx * 0.005, -1.4, 1.4);
    pitchOffset = clamp(pitchOffset - dy * 0.004, -0.5, 0.9);
  }

  function endDrag(e) {
    if (!dragging) return;
    if (e && activePointerId !== null && e.pointerId != null && e.pointerId !== activePointerId) {
      return;
    }
    dragging = false;
    activePointerId = null;
  }

  function onWheel(e) {
    if (!attachedCanvas || !e) return;
    if (e.target && e.target !== attachedCanvas) return;
    if (typeof e.preventDefault === 'function') e.preventDefault();
    const dy = finiteOr(e.deltaY, 0);
    if (dy === 0) return;
    const steps = e.deltaMode === 1 ? dy * 16 : dy; // line-mode → px-ish
    chaseDist = clamp(chaseDist + steps * 0.01, DIST_MIN, DIST_MAX);
  }

  function onContextMenu(e) {
    // Lets the right-button mouse-steering drag in input.js work without
    // the browser context menu interrupting it.
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
  }

  function attach(canvas) {
    if (!canvas || typeof canvas.addEventListener !== 'function') return detach;
    if (attachedCanvas) detach();
    attachedCanvas = canvas;
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', onContextMenu);
    return detach;
  }

  function detach() {
    if (!attachedCanvas || typeof attachedCanvas.removeEventListener !== 'function') {
      attachedCanvas = null;
      dragging = false;
      activePointerId = null;
      return;
    }
    const c = attachedCanvas;
    attachedCanvas = null;
    dragging = false;
    activePointerId = null;
    c.removeEventListener('pointerdown', onPointerDown);
    c.removeEventListener('pointermove', onPointerMove);
    c.removeEventListener('pointerup', endDrag);
    c.removeEventListener('pointercancel', endDrag);
    c.removeEventListener('wheel', onWheel);
    c.removeEventListener('contextmenu', onContextMenu);
  }

  return {
    get mode() {
      return mode;
    },
    get yawOffset() {
      return yawOffset;
    },
    get pitchOffset() {
      return pitchOffset;
    },
    get dist() {
      return chaseDist;
    },
    get chaseDist() {
      return chaseDist;
    },
    get trauma() {
      return trauma;
    },
    cycleMode,
    setMode,
    update,
    reset,
    addTrauma,
    setReduceShake,
    setChaseDistance,
    setFovKick,
    setShakeGain,
    attach,
    detach,
    // Additive aliases (not in the contract; attach() is the canonical API).
    attachCanvas: attach,
    dispose: detach,
  };
}
