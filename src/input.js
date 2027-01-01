// Blazeroads — input (src/input.js)
//
// Contract: src/contracts.js. Named actions are delivered via the
// assignable `onAction` callback; held/live state via getState(), which
// merges keyboard + gamepad + touch + mouse steering and polls the
// gamepad (including edge-triggered pad actions).
//
// getState() REUSES one result object (no per-frame allocation). Callers
// must read its fields immediately and not retain the reference across
// frames. Gamepad edge actions fire from getState(), so call it once
// per frame.
//
// Physical KeyboardEvent.code values are used throughout (AZERTY-safe);
// e.key is only a fallback when e.code is absent.

const DISCRETE_ACTIONS = {
  KeyR: 'reset',
  KeyC: 'camera',
  KeyE: 'sceneNext',
  KeyQ: 'scenePrev',
  KeyF: 'autodrive',
  KeyG: 'autodriveCycle',
  KeyH: 'headlights',
  KeyT: 'cine',
  KeyU: 'hideUI',
  KeyP: 'pause',
  Escape: 'pause',
  KeyM: 'mute',
  KeyJ: 'cruise',
  KeyI: 'cruiseUp',
  KeyK: 'cruiseDown',
  KeyV: 'lockSteering',
  KeyL: 'gearbox', // manual gearbox on/off (manualGearbox.js)
  KeyZ: 'gearDown', // sequential downshift (left of X, like a shifter flick)
  KeyX: 'gearUp',
};

const HELD_CODES = new Set([
  'KeyW', 'ArrowUp', // throttle
  'KeyS', 'ArrowDown', // brake
  'KeyA', 'ArrowLeft', // steer -
  'KeyD', 'ArrowRight', // steer +
  'ShiftLeft', 'ShiftRight', // boost
  'Space', // handbrake
  'KeyN', // horn (held)
  'KeyB', // windscreen washer (held)
]);

const PREVENT_DEFAULT_CODES = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
]);

// Gamepad buttons that emit edge actions (press transition only).
// Button 4 (LB) is held boost and is deliberately NOT an edge action.
const PAD_EDGE_ACTIONS = {
  2: 'reset', // X
  3: 'camera', // Y
  5: 'cruiseUp', // RB
  9: 'pause', // Start
  10: 'headlights', // L3: cycle off → dipped → main (headlightBeam.js)
  12: 'gearUp', // D-pad up (manual gearbox upshift)
  13: 'gearDown', // D-pad down (manual gearbox downshift)
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function finiteOr(v, fallback) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function createInput() {
  const api = {
    onAction: null,
    getState,
    attachTouch,
    dispose,
  };

  let disposed = false;
  const held = new Set();
  const prevPadButtons = new Array(16).fill(false);

  // Reused getState() result (see header note).
  const state = {
    throttle: 0,
    brake: 0,
    steer: 0,
    boost: false,
    handbrake: false,
    horn: false,
    washer: false,
  };

  // Mouse steering (right-drag, or Alt+left-drag, on the canvas).
  let mouseSteerActive = false;
  let mouseSteer = 0;
  let mouseStartX = null;
  let mousePointerId = null;

  // Touch state.
  let touchEls = { steer: null, throttle: null, brake: null, boost: null, handbrake: null, horn: null, washer: null };
  const touchButtons = {
    throttle: false,
    brake: false,
    boost: false,
    handbrake: false,
    horn: false,
    washer: false,
    steerLeft: false,
    steerRight: false,
  };
  let touchListenerRecords = [];

  // Event targets: in a browser window === globalThis; attaching to both
  // (deduped) also works when tests provide only a fake `window`.
  const winTarget = typeof window !== 'undefined' ? window : globalThis;
  const docTarget = typeof document !== 'undefined' ? document : null;
  const eventTargets = [];
  for (const t of [winTarget, globalThis]) {
    if (t && typeof t.addEventListener === 'function' && !eventTargets.includes(t)) {
      eventTargets.push(t);
    }
  }

  function emit(action) {
    if (disposed) return;
    if (typeof api.onAction === 'function') api.onAction(action);
  }

  function normalizeCode(e) {
    if (e && typeof e.code === 'string' && e.code) return e.code;
    const key = e && typeof e.key === 'string' ? e.key : '';
    if (!key) return '';
    if (key === ' ' || key === 'Spacebar') return 'Space';
    if (key === 'Shift') return 'ShiftLeft';
    if (key.length === 1) return 'Key' + key.toUpperCase();
    return key; // ArrowUp / Escape / …
  }

  function clearTransient() {
    held.clear();
    mouseSteerActive = false;
    mouseSteer = 0;
    mouseStartX = null;
    mousePointerId = null;
    for (const k of Object.keys(touchButtons)) touchButtons[k] = false;
  }

  // --- keyboard -------------------------------------------------------------
  function onKeyDown(e) {
    if (!e) return;
    const code = normalizeCode(e);
    if (PREVENT_DEFAULT_CODES.has(code) && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }
    if (e.repeat) return;
    if (HELD_CODES.has(code)) held.add(code);
    const action = DISCRETE_ACTIONS[code];
    if (action) emit(action);
  }

  function onKeyUp(e) {
    if (!e) return;
    held.delete(normalizeCode(e));
  }

  function onBlur() {
    clearTransient();
  }

  function onVisibilityChange() {
    if (!docTarget || docTarget.hidden) clearTransient();
  }

  // --- mouse steering ---------------------------------------------------------
  // createInput() receives no canvas argument (contract), so listeners are
  // global; a pointerdown is accepted when it targets the canvas, or a
  // global/non-interactive target in synthetic events (no <canvas> in the
  // document yet, or the event was dispatched on window/document/body).
  function pointerTargetIsCanvasish(e) {
    const target = e ? e.target : null;
    if (!target) return true;
    if (target === winTarget || target === globalThis) return true;
    if (docTarget) {
      if (target === docTarget || target === docTarget.body) return true;
    }
    const tag = typeof target.tagName === 'string' ? target.tagName.toUpperCase() : '';
    if (tag === 'CANVAS') return true;
    if (docTarget && typeof docTarget.querySelector === 'function') {
      let canvasEl = null;
      try {
        canvasEl = docTarget.querySelector('canvas');
      } catch {
        canvasEl = null;
      }
      if (canvasEl) return target === canvasEl;
    }
    if (tag === 'INPUT' || tag === 'BUTTON' || tag === 'TEXTAREA' || tag === 'SELECT') {
      return false;
    }
    return true;
  }

  function onPointerDown(e) {
    if (!e || mouseSteerActive) return;
    const isRightButton = e.button === 2;
    const isAltDrag = e.button === 0 && !!e.altKey;
    if (!isRightButton && !isAltDrag) return;
    if (!pointerTargetIsCanvasish(e)) return;
    mouseSteerActive = true;
    mousePointerId = e.pointerId != null ? e.pointerId : null;
    mouseStartX = finiteOr(e.clientX, null);
    if (mouseStartX === null) mouseStartX = finiteOr(e.offsetX, null);
    mouseSteer = 0;
    if (isAltDrag && typeof e.preventDefault === 'function') e.preventDefault();
  }

  function onPointerMove(e) {
    if (!mouseSteerActive || !e) return;
    if (mousePointerId !== null && e.pointerId != null && e.pointerId !== mousePointerId) return;
    const x = finiteOr(e.clientX, null);
    if (x !== null && mouseStartX !== null) {
      // Drag displacement from the pointerdown point, scaled by 180px.
      mouseSteer = clamp((x - mouseStartX) / 180, -1, 1);
    } else if (typeof e.movementX === 'number' && Number.isFinite(e.movementX)) {
      mouseSteer = clamp(mouseSteer + e.movementX / 180, -1, 1);
    } else if (finiteOr(e.offsetX, null) !== null) {
      mouseSteer = clamp(e.offsetX / 180, -1, 1);
    }
    if (e.altKey && typeof e.preventDefault === 'function') e.preventDefault();
  }

  function onPointerEnd(e) {
    if (!mouseSteerActive) return;
    if (e && mousePointerId !== null && e.pointerId != null && e.pointerId !== mousePointerId) {
      return;
    }
    mouseSteerActive = false;
    mouseSteer = 0;
    mouseStartX = null;
    mousePointerId = null;
  }

  function onContextMenu(e) {
    // Keep the right-drag steering gesture usable on the canvas.
    if (e && pointerTargetIsCanvasish(e) && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }
  }

  // --- gamepad ----------------------------------------------------------------
  function pollGamepad() {
    let pads = null;
    try {
      const nav = typeof navigator !== 'undefined' ? navigator : globalThis.navigator;
      pads = nav && typeof nav.getGamepads === 'function' ? nav.getGamepads() : null;
    } catch {
      pads = null;
    }
    let pad = null;
    if (pads) {
      for (let i = 0; i < pads.length; i++) {
        if (pads[i]) {
          pad = pads[i];
          break;
        }
      }
    }
    if (!pad) {
      prevPadButtons.fill(false);
      return { steer: 0, throttle: 0, brake: 0, boost: false, handbrake: false, horn: false, washer: false };
    }

    // Stick steer with a radial deadzone of 0.18, rescaled past it.
    const rawAxis = finiteOr(pad.axes && pad.axes[0], 0);
    const absAxis = Math.abs(rawAxis);
    const padSteer =
      absAxis <= 0.18 ? 0 : clamp(Math.sign(rawAxis) * ((absAxis - 0.18) / (1 - 0.18)), -1, 1);

    const btn = (i) => (pad.buttons ? pad.buttons[i] : undefined);
    const btnValue = (i) => {
      const b = btn(i);
      if (!b) return 0;
      if (typeof b.value === 'number' && Number.isFinite(b.value)) return clamp(b.value, 0, 1);
      return b.pressed ? 1 : 0;
    };

    // RT (7) analog throttle, falling back to A (0); LT (6) brake; LB (4)
    // boost held; B (1) handbrake.
    const padThrottle = Math.max(btnValue(7), btn(0) && btn(0).pressed ? 1 : 0);
    const padBrake = btnValue(6);
    const padBoost = !!(btn(4) && btn(4).pressed);
    const padHandbrake = !!(btn(1) && btn(1).pressed);
    const padHorn = !!(btn(8) && btn(8).pressed); // Back/Select (held)
    const padWasher = !!(btn(14) && btn(14).pressed); // D-pad left (held)

    // Edge-triggered actions (checked before prev-state is overwritten).
    for (let i = 0; i < prevPadButtons.length; i++) {
      const pressed = !!(btn(i) && btn(i).pressed);
      const action = PAD_EDGE_ACTIONS[i];
      if (action && pressed && !prevPadButtons[i]) emit(action);
      prevPadButtons[i] = pressed;
    }

    return { steer: padSteer, throttle: padThrottle, brake: padBrake, boost: padBoost, handbrake: padHandbrake, horn: padHorn, washer: padWasher };
  }

  // --- touch --------------------------------------------------------------------
  function asArray(el) {
    if (!el) return [];
    return Array.isArray(el) ? el.filter(Boolean) : [el];
  }

  function isRangeInput(el) {
    if (!el || typeof el.tagName !== 'string' || el.tagName.toUpperCase() !== 'INPUT') return false;
    const type = typeof el.type === 'string' ? el.type.toLowerCase() : '';
    return type === 'range' || type === 'number' || type === '';
  }

  function range01(el, signed) {
    if (!el) return 0;
    const raw = parseFloat(el.value);
    if (!Number.isFinite(raw)) return 0;
    // Spec ranges are -100..100 (steer) and 0..100 (throttle/brake). Accept
    // a  -1..1 / 0..1 slider too when its max says so.
    const max = parseFloat(el.max);
    const scale = Number.isFinite(max) && max <= 1 && max > 0 ? 1 : 100;
    const v = raw / scale;
    return signed ? clamp(v, -1, 1) : clamp(v, 0, 1);
  }

  function checkedFlag(el) {
    if (!el) return false;
    if (Array.isArray(el)) return el.some((c) => !!c && c.checked === true);
    return el.checked === true;
  }

  function addButtonListener(el, type, handler) {
    if (!el || typeof el.addEventListener !== 'function') return;
    el.addEventListener(type, handler);
    touchListenerRecords.push({ el, type, handler });
  }

  function attachButton(el, key) {
    const set = (v) => () => {
      touchButtons[key] = v;
    };
    addButtonListener(el, 'pointerdown', (e) => {
      touchButtons[key] = true;
      if (e && typeof e.preventDefault === 'function') e.preventDefault();
      try {
        if (el && typeof el.setPointerCapture === 'function' && e && e.pointerId != null) {
          el.setPointerCapture(e.pointerId);
        }
      } catch {
        /* unsupported — pointerup/leave still clear the flag */
      }
    });
    addButtonListener(el, 'pointerup', set(false));
    addButtonListener(el, 'pointercancel', set(false));
    addButtonListener(el, 'pointerleave', set(false));
    addButtonListener(el, 'lostpointercapture', set(false));
  }

  function detachTouch() {
    for (const rec of touchListenerRecords) {
      try {
        rec.el.removeEventListener(rec.type, rec.handler);
      } catch {
        /* element gone — nothing to remove */
      }
    }
    touchListenerRecords = [];
    touchEls = { steer: null, throttle: null, brake: null, boost: null, handbrake: null, horn: null, washer: null };
    for (const k of Object.keys(touchButtons)) touchButtons[k] = false;
  }

  function attachTouch(els) {
    detachTouch();
    if (!els) return;
    touchEls = {
      steer: els.steer || null,
      throttle: els.throttle || null,
      brake: els.brake || null, // optional extra; not in the contract shape
      boost: els.boost || null,
      handbrake: els.handbrake || null,
      horn: els.horn || null, // optional extra (touch Horn button)
      washer: els.washer || null, // optional extra (touch Wash button)
      steerLeft: els.steerLeft || null, // optional extras, only if provided
      steerRight: els.steerRight || null,
    };

    // Button-style elements (boost may be one element or an array of them).
    // Range inputs are read live in getState(), so they get no button flags.
    const buttonGroups = [
      ['boost', els.boost],
      ['handbrake', els.handbrake],
      ['horn', els.horn],
      ['washer', els.washer],
      ['steerLeft', els.steerLeft],
      ['steerRight', els.steerRight],
    ];
    if (els.brake && !isRangeInput(els.brake)) buttonGroups.push(['brake', els.brake]);
    if (els.throttle && !isRangeInput(els.throttle) && !asArray(els.throttle).some(isRangeInput)) {
      // A non-range throttle element (button) still drives via its flag.
      buttonGroups.push(['throttle', els.throttle]);
    }
    for (const [key, elOrList] of buttonGroups) {
      for (const el of asArray(elOrList)) {
        if (!isRangeInput(el)) attachButton(el, key);
      }
    }
    // Manual-gearbox buttons (optional extras): each tap is an edge
    // action, like a keyboard press, rather than a held pedal flag.
    const edgeButtons = [
      ['gearbox', els.gearbox],
      ['gearDown', els.gearDown],
      ['gearUp', els.gearUp],
    ];
    for (const [action, elOrList] of edgeButtons) {
      for (const el of asArray(elOrList)) {
        if (!isRangeInput(el)) {
          addButtonListener(el, 'pointerdown', (e) => {
            emit(action);
            if (e && typeof e.preventDefault === 'function') e.preventDefault();
          });
        }
      }
    }
  }

  // --- merged state ---------------------------------------------------------------
  function getState() {
    const kbSteer =
      (held.has('KeyD') || held.has('ArrowRight') ? 1 : 0) -
      (held.has('KeyA') || held.has('ArrowLeft') ? 1 : 0);
    const kbThrottle = held.has('KeyW') || held.has('ArrowUp') ? 1 : 0;
    const kbBrake = held.has('KeyS') || held.has('ArrowDown') ? 1 : 0;
    const kbBoost = held.has('ShiftLeft') || held.has('ShiftRight');
    const kbHandbrake = held.has('Space');
    const kbHorn = held.has('KeyN');
    const kbWasher = held.has('KeyB');

    const pad = pollGamepad();

    let touchSteer = 0;
    if (touchEls.steer && !Array.isArray(touchEls.steer)) {
      touchSteer = isRangeInput(touchEls.steer) || typeof touchEls.steer.value !== 'undefined'
        ? range01(touchEls.steer, true)
        : 0;
    }
    if (touchButtons.steerRight) touchSteer += 1;
    if (touchButtons.steerLeft) touchSteer -= 1;

    let touchThrottle = touchButtons.throttle ? 1 : 0;
    if (touchEls.throttle && !Array.isArray(touchEls.throttle) && isRangeInput(touchEls.throttle)) {
      touchThrottle = Math.max(touchThrottle, range01(touchEls.throttle, false));
    } else if (touchEls.throttle && !Array.isArray(touchEls.throttle) && typeof touchEls.throttle.value !== 'undefined' && !touchButtons.throttle) {
      // A throttle element carrying a numeric value (range-like mock).
      const v = range01(touchEls.throttle, false);
      if (v > 0) touchThrottle = Math.max(touchThrottle, v);
    }

    let touchBrake = touchButtons.brake ? 1 : 0;
    if (touchEls.brake && !Array.isArray(touchEls.brake) && isRangeInput(touchEls.brake)) {
      touchBrake = Math.max(touchBrake, range01(touchEls.brake, false));
    }

    const touchBoost = touchButtons.boost || checkedFlag(touchEls.boost);
    const touchHandbrake = touchButtons.handbrake || checkedFlag(touchEls.handbrake);
    const touchHorn = touchButtons.horn || checkedFlag(touchEls.horn);
    const touchWasher = touchButtons.washer || checkedFlag(touchEls.washer);

    state.throttle = clamp(Math.max(kbThrottle, pad.throttle, touchThrottle), 0, 1);
    state.brake = clamp(Math.max(kbBrake, pad.brake, touchBrake), 0, 1);
    state.steer = clamp(
      kbSteer + pad.steer + touchSteer + (mouseSteerActive ? mouseSteer : 0),
      -1,
      1,
    );
    state.boost = !!(kbBoost || pad.boost || touchBoost);
    state.handbrake = !!(kbHandbrake || pad.handbrake || touchHandbrake);
    state.horn = !!(kbHorn || pad.horn || touchHorn);
    state.washer = !!(kbWasher || pad.washer || touchWasher);
    return state;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const t of eventTargets) {
      try {
        t.removeEventListener('keydown', onKeyDown, true);
        t.removeEventListener('keyup', onKeyUp, true);
        t.removeEventListener('blur', onBlur, true);
        t.removeEventListener('pointerdown', onPointerDown, true);
        t.removeEventListener('pointermove', onPointerMove, true);
        t.removeEventListener('pointerup', onPointerEnd, true);
        t.removeEventListener('pointercancel', onPointerEnd, true);
        t.removeEventListener('contextmenu', onContextMenu, true);
      } catch {
        /* target gone */
      }
    }
    if (docTarget && typeof docTarget.removeEventListener === 'function') {
      try {
        docTarget.removeEventListener('visibilitychange', onVisibilityChange, true);
      } catch {
        /* ignore */
      }
    }
    detachTouch();
    clearTransient();
  }

  // --- register global listeners --------------------------------------------------
  for (const t of eventTargets) {
    t.addEventListener('keydown', onKeyDown, true);
    t.addEventListener('keyup', onKeyUp, true);
    t.addEventListener('blur', onBlur, true);
    t.addEventListener('pointerdown', onPointerDown, true);
    t.addEventListener('pointermove', onPointerMove, true);
    t.addEventListener('pointerup', onPointerEnd, true);
    t.addEventListener('pointercancel', onPointerEnd, true);
    t.addEventListener('contextmenu', onContextMenu, true);
  }
  if (docTarget && typeof docTarget.addEventListener === 'function') {
    docTarget.addEventListener('visibilitychange', onVisibilityChange, true);
  }

  return api;
}
