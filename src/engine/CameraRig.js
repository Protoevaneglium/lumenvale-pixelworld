import * as THREE from 'three';

// First-Person Eye-Level Walking Camera Rig (Strictly Non-Inverted!)
// - Fixed at human eye level above the sculpted terrain with smooth vertical follow & gentle walk bob
// - Mouse: Click canvas for FPS Pointer Lock look, OR simply drag anywhere to look around
// - Keyboard: WASD / Arrows to walk, Shift to jog, Q/E to turn left/right
// - Xbox Controller: LS to walk, LB/L3 to jog, RS to look (UP = look up, DOWN = look down), R3 to level gaze
// - Android Touch: Left virtual thumbstick to walk, right-side drag to look (UP = look up, no inversion)

const EYE_HEIGHT = 1.9;
const MIN_PITCH = -1.05; // look down ~60°
const MAX_PITCH = 1.12;  // look up ~64° (great for abbey spires & sun god rays!)

export class CameraRig {
  constructor(camera, domElement) {
    this.camera = camera;
    this.domElement = domElement;

    // Start on the cobblestone village lane facing the elevated Stained-Glass Abbey Cathedral!
    this.position = new THREE.Vector3(18.0, 2.0 + EYE_HEIGHT, 28.5);
    this.targetPos = this.position.clone();
    this.focus = new THREE.Vector3(18.0, 2.0, 28.5); // ground-level anchor for world streaming & lighting

    this.yaw = 0.0;        // 0 = looking north (-Z) directly toward the Abbey!
    this.targetYaw = 0.0;
    this.pitch = 0.115;     // gentle slightly-upward gaze toward the skyline & god rays
    this.targetPitch = 0.115;

    this.sprintToggle = false;
    this.isWalking = false;
    this.walkSpeedNorm = 0; // smooth 0..1 walking intensity (drives soothing piano & footsteps)
    this.walkPhase = 0;
    this.stepTriggerCount = 0;
    this.onFootstep = null;

    this.keys = new Set();
    this._dragging = false;
    this._lastX = 0;
    this._lastY = 0;
    this._pointerLocked = false;

    this._forward = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._euler = new THREE.Euler(0, 0, 0, 'YXZ');

    this._bindEvents();
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      this.keys.add(e.key.toLowerCase());
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });

    this.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

    // Optional Pointer Lock on double-click for full desktop FPS mouselook (ESC exits cleanly)
    this.domElement.addEventListener('dblclick', () => {
      if (document.pointerLockElement !== this.domElement && this.domElement.requestPointerLock) {
        try {
          this.domElement.requestPointerLock();
        } catch {
          // Ignore if unsupported
        }
      }
    });

    document.addEventListener('pointerlockchange', () => {
      this._pointerLocked = document.pointerLockElement === this.domElement;
    });

    // Drag-to-look (non-inverted!) when not in pointer lock
    this.domElement.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      this._dragging = true;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;

      if (this._pointerLocked) {
        // Standard non-inverted FPS mouselook:
        // Mouse RIGHT (+dx) -> turn RIGHT (-yaw)
        // Mouse UP (-dy)    -> look UP (+pitch)
        this.targetYaw -= e.movementX * 0.0024;
        this.targetPitch = THREE.MathUtils.clamp(
          this.targetPitch - e.movementY * 0.0022,
          MIN_PITCH,
          MAX_PITCH
        );
        return;
      }

      if (!this._dragging) return;
      const dx = e.clientX - this._lastX;
      const dy = e.clientY - this._lastY;
      this._lastX = e.clientX;
      this._lastY = e.clientY;

      // Non-inverted drag look: move mouse UP (-dy) -> look UP (+pitch), RIGHT (+dx) -> look RIGHT (-yaw)
      this.targetYaw -= dx * 0.0042;
      this.targetPitch = THREE.MathUtils.clamp(
        this.targetPitch - dy * 0.0036,
        MIN_PITCH,
        MAX_PITCH
      );
    });

    window.addEventListener('pointerup', () => {
      this._dragging = false;
    });
  }

  clearInput() {
    this.keys.clear();
    this._dragging = false;
    this.sprintToggle = false;
  }

  resetView() {
    // Level gaze horizontally (no inversion, fixed at eye level)
    this.targetPitch = 0.06;
  }

  glideTo(x, z) {
    this.targetPos.x = x;
    this.targetPos.z = z;
  }

  _computePlanarAxes() {
    this._forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
    this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).normalize();
  }

  applyGamepad(gp, dt, XBOX) {
    if (!gp || !gp.connected) return;

    // L3 toggles jog; holding LB also jogs smoothly
    if (gp.justPressed(XBOX.L3)) {
      this.sprintToggle = !this.sprintToggle;
    }
    const jogging = gp.isHeld(XBOX.LB) || this.sprintToggle;
    if (this.sprintToggle && Math.hypot(gp.leftStick.x, gp.leftStick.y) < 0.05) {
      this.sprintToggle = false;
    }

    const walkSpeed = (jogging ? 14.5 : 7.8) * dt;
    this._computePlanarAxes();

    // Left Stick: natural FPS walking & strafing
    if (gp.leftStick.x !== 0 || gp.leftStick.y !== 0) {
      this.targetPos.addScaledVector(this._right, gp.leftStick.x * walkSpeed);
      this.targetPos.addScaledVector(this._forward, -gp.leftStick.y * walkSpeed);
    }

    // Right Stick: Strictly NON-INVERTED FPS look!
    // RS Right (+x) -> turn Right (-yaw)
    // RS Up (-y)    -> look Up (+pitch)
    // RS Down (+y)  -> look Down (-pitch)
    if (gp.rightStick.x !== 0) {
      this.targetYaw -= gp.rightStick.x * 2.15 * dt;
    }
    if (gp.rightStick.y !== 0) {
      this.targetPitch = THREE.MathUtils.clamp(
        this.targetPitch - gp.rightStick.y * 1.55 * dt,
        MIN_PITCH,
        MAX_PITCH
      );
    }

    // R3 or A: level horizon view smoothly
    if (gp.justPressed(XBOX.R3)) {
      this.resetView();
      gp.rumble(35, 0.14, 0.04);
    }
  }

  applyTouch(touch, dt) {
    if (!touch || !touch.enabled) return;

    const walkSpeed = (touch.boost ? 13.5 : 7.6) * dt;
    if (touch.moveX !== 0 || touch.moveY !== 0) {
      this._computePlanarAxes();
      this.targetPos.addScaledVector(this._right, touch.moveX * walkSpeed);
      this.targetPos.addScaledVector(this._forward, -touch.moveY * walkSpeed);
    }

    // Right-side finger drag: Strictly NON-INVERTED FPS look!
    // Drag UP (-orbitY) -> look UP (+pitch)
    // Drag RIGHT (+orbitX) -> turn RIGHT (-yaw)
    const deltas = touch.consumeDeltas();
    if (deltas.orbitX !== 0 || deltas.orbitY !== 0) {
      this.targetYaw -= deltas.orbitX * 0.0052;
      this.targetPitch = THREE.MathUtils.clamp(
        this.targetPitch - deltas.orbitY * 0.0044,
        MIN_PITCH,
        MAX_PITCH
      );
    }
  }

  update(dt, sampleElevationFn) {
    const prevX = this.position.x;
    const prevZ = this.position.z;

    const jogging = this.keys.has('shift');
    const speed = (jogging ? 14.5 : 7.8) * dt;
    this._computePlanarAxes();

    if (this.keys.has('w') || this.keys.has('arrowup')) {
      this.targetPos.addScaledVector(this._forward, speed);
    }
    if (this.keys.has('s') || this.keys.has('arrowdown')) {
      this.targetPos.addScaledVector(this._forward, -speed);
    }
    if (this.keys.has('a') || this.keys.has('arrowleft')) {
      this.targetPos.addScaledVector(this._right, -speed);
    }
    if (this.keys.has('d') || this.keys.has('arrowright')) {
      this.targetPos.addScaledVector(this._right, speed);
    }
    if (this.keys.has('q')) {
      this.targetYaw += 1.65 * dt;
    }
    if (this.keys.has('e')) {
      this.targetYaw -= 1.65 * dt;
    }

    // Smooth horizontal & eye-level terrain-hugging motion
    const damp = 1 - Math.exp(-10.5 * dt);
    const groundY = sampleElevationFn ? sampleElevationFn(this.targetPos.x, this.targetPos.z) : 1.8;
    this.targetPos.y = groundY + EYE_HEIGHT;

    this.position.x = THREE.MathUtils.lerp(this.position.x, this.targetPos.x, damp);
    this.position.z = THREE.MathUtils.lerp(this.position.z, this.targetPos.z, damp);
    // Slightly gentler vertical follow so hills feel super silky at eye level
    this.position.y = THREE.MathUtils.lerp(this.position.y, this.targetPos.y, 1 - Math.exp(-8.0 * dt));

    this.yaw = THREE.MathUtils.lerp(this.yaw, this.targetYaw, 1 - Math.exp(-14.0 * dt));
    this.pitch = THREE.MathUtils.lerp(this.pitch, this.targetPitch, 1 - Math.exp(-14.0 * dt));

    // Measure actual walking speed for gentle footstep cadence + ambient walking piano
    const movedDist = Math.hypot(this.position.x - prevX, this.position.z - prevZ);
    const instSpeed = dt > 0.0001 ? movedDist / dt : 0;
    const targetNorm = THREE.MathUtils.clamp(instSpeed / 7.2, 0, 1.4);
    this.walkSpeedNorm = THREE.MathUtils.lerp(this.walkSpeedNorm, targetNorm, 1 - Math.exp(-6.5 * dt));
    this.isWalking = this.walkSpeedNorm > 0.08;

    // Subtle cozy eye-level walking bob + soft footstep rhythm
    let bobY = 0;
    if (this.walkSpeedNorm > 0.05) {
      const prevSin = Math.sin(this.walkPhase);
      this.walkPhase += dt * (6.2 + Math.min(this.walkSpeedNorm, 1.3) * 2.6);
      const currSin = Math.sin(this.walkPhase);
      bobY = currSin * 0.058 * Math.min(1, this.walkSpeedNorm);

      // Fire gentle footstep callback at bottom of each stride
      if (prevSin > -0.85 && currSin <= -0.85 && this.onFootstep) {
        this.stepTriggerCount++;
        this.onFootstep(groundY);
      }
    }

    // Keep ground focus synced for WorldStreamer, Sun Shadows, Clouds & Dust Motes
    this.focus.set(this.position.x, groundY, this.position.z);

    // Apply FPS eye-level transform (YXZ Euler guarantees zero roll & zero gimbal inversion!)
    this.camera.position.set(this.position.x, this.position.y + bobY, this.position.z);
    this._euler.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this._euler);
  }
}
