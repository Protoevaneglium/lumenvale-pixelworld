import * as THREE from 'three';

// Silky 2.5D HD-2D Explorer Camera Rig
// - WASD / Arrow keys to glide smoothly across the world
// - Shift to boost glide speed across distant biomes
// - Right-drag or Q/E to smoothly orbit the camera
// - Mouse wheel to zoom between cozy diorama close-up and sweeping vista
// - Space to toggle between classic 2.5D tilt angle and elevated bird's-eye view
// - Double-click anywhere on the ground (or click any chunk on the World Atlas) to glide there!

export class CameraRig {
  constructor(camera, domElement) {
    this.camera = camera;
    this.domElement = domElement;

    // Start centered on the Origin Abbey Commons village square (chunk 0,0 -> world x=18, z=20.5)
    this.focus = new THREE.Vector3(18, 2.0, 20.5);
    this.targetFocus = this.focus.clone();

    this.yaw = 0.0;
    this.targetYaw = 0.0;
    this.pitch = 0.5; // classic Octopath Traveler HD-2D tilt-shift viewing angle
    this.targetPitch = 0.5;
    this.distance = 29;
    this.targetDistance = 29;

    this.birdEye = false;
    this.sprintToggle = false;
    this.keys = new Set();
    this._dragging = false;
    this._dragButton = -1;
    this._lastX = 0;
    this._lastY = 0;

    this._forward = new THREE.Vector3();
    this._right = new THREE.Vector3();

    this._bindEvents();
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      this.keys.add(k);
      if (k === ' ') {
        e.preventDefault();
        this.toggleBirdEye();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });

    this.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

    this.domElement.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      this._dragging = true;
      this._dragButton = e.button;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || !this._dragging) return;
      const dx = e.clientX - this._lastX;
      const dy = e.clientY - this._lastY;
      this._lastX = e.clientX;
      this._lastY = e.clientY;

      if (this._dragButton === 2 || e.shiftKey) {
        // Orbit camera
        this.targetYaw -= dx * 0.0055;
        this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + dy * 0.0045, 0.24, 1.18);
      } else if (this._dragButton === 0) {
        // Smooth drag-pan across the diorama!
        const panScale = this.distance * 0.0018;
        this._computePlanarAxes();
        this.targetFocus.addScaledVector(this._right, -dx * panScale);
        this.targetFocus.addScaledVector(this._forward, dy * panScale);
      }
    });

    window.addEventListener('pointerup', () => {
      this._dragging = false;
      this._dragButton = -1;
    });

    this.domElement.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.targetDistance = THREE.MathUtils.clamp(
          this.targetDistance + e.deltaY * 0.025,
          12,
          62
        );
      },
      { passive: false }
    );
  }

  toggleBirdEye() {
    this.birdEye = !this.birdEye;
    if (this.birdEye) {
      this.targetPitch = 0.96;
      this.targetDistance = 42;
    } else {
      this.targetPitch = 0.54;
      this.targetDistance = 26;
    }
  }

  resetView() {
    this.birdEye = false;
    this.targetYaw = 0.0;
    this.targetPitch = 0.54;
    this.targetDistance = 27;
  }

  glideTo(x, z) {
    this.targetFocus.x = x;
    this.targetFocus.z = z;
  }

  applyGamepad(gp, dt, XBOX) {
    if (!gp || !gp.connected) return;

    // L3 toggles cruise boost; holding LB also boosts smoothly
    if (gp.justPressed(XBOX.L3)) {
      this.sprintToggle = !this.sprintToggle;
    }
    const boosting = gp.isHeld(XBOX.LB) || this.sprintToggle;
    // Automatically release L3 sprint toggle when stick returns to neutral
    if (this.sprintToggle && Math.hypot(gp.leftStick.x, gp.leftStick.y) < 0.05) {
      this.sprintToggle = false;
    }

    const moveSpeed = (boosting ? 40 : 19) * dt;
    this._computePlanarAxes();

    // Left Stick: smooth 360-degree planar exploration relative to camera yaw
    if (gp.leftStick.x !== 0 || gp.leftStick.y !== 0) {
      this.targetFocus.addScaledVector(this._right, gp.leftStick.x * moveSpeed);
      this.targetFocus.addScaledVector(this._forward, -gp.leftStick.y * moveSpeed);
    }

    // Right Stick: silky camera orbit (X) & diorama tilt pitch (Y)
    if (gp.rightStick.x !== 0) {
      this.targetYaw -= gp.rightStick.x * 1.95 * dt;
    }
    if (gp.rightStick.y !== 0) {
      this.targetPitch = THREE.MathUtils.clamp(
        this.targetPitch + gp.rightStick.y * 1.25 * dt,
        0.24,
        1.18
      );
    }

    // Analog Triggers: LT zooms out, RT zooms in
    const zoomDelta = gp.lt - gp.rt;
    if (Math.abs(zoomDelta) > 0.001) {
      this.targetDistance = THREE.MathUtils.clamp(
        this.targetDistance + zoomDelta * 26 * dt,
        12,
        62
      );
    }

    // A: toggle Bird's-Eye / 2.5D Diorama camera
    if (gp.justPressed(XBOX.A)) {
      this.toggleBirdEye();
      gp.rumble(45, 0.18, 0.05);
    }

    // R3: snap camera back to crisp default 2.5D angle
    if (gp.justPressed(XBOX.R3)) {
      this.resetView();
      gp.rumble(40, 0.15, 0.05);
    }
  }

  applyTouch(touch, dt) {
    if (!touch || !touch.enabled) return;

    const moveSpeed = (touch.boost ? 34 : 18) * dt;
    if (touch.moveX !== 0 || touch.moveY !== 0) {
      this._computePlanarAxes();
      this.targetFocus.addScaledVector(this._right, touch.moveX * moveSpeed);
      this.targetFocus.addScaledVector(this._forward, -touch.moveY * moveSpeed);
    }

    const deltas = touch.consumeDeltas();
    if (deltas.orbitX !== 0 || deltas.orbitY !== 0) {
      this.targetYaw -= deltas.orbitX * 0.0062;
      this.targetPitch = THREE.MathUtils.clamp(
        this.targetPitch + deltas.orbitY * 0.0048,
        0.24,
        1.18
      );
    }
    if (deltas.pinch !== 0) {
      this.targetDistance = THREE.MathUtils.clamp(
        this.targetDistance + deltas.pinch * 0.095,
        12,
        62
      );
    }
  }

  _computePlanarAxes() {
    this._forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
    this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).normalize();
  }

  update(dt, sampleElevationFn) {
    const speed = (this.keys.has('shift') ? 38 : 18) * dt;
    this._computePlanarAxes();

    if (this.keys.has('w') || this.keys.has('arrowup')) {
      this.targetFocus.addScaledVector(this._forward, speed);
    }
    if (this.keys.has('s') || this.keys.has('arrowdown')) {
      this.targetFocus.addScaledVector(this._forward, -speed);
    }
    if (this.keys.has('a') || this.keys.has('arrowleft')) {
      this.targetFocus.addScaledVector(this._right, -speed);
    }
    if (this.keys.has('d') || this.keys.has('arrowright')) {
      this.targetFocus.addScaledVector(this._right, speed);
    }
    if (this.keys.has('q')) {
      this.targetYaw += 1.4 * dt;
    }
    if (this.keys.has('e')) {
      this.targetYaw -= 1.4 * dt;
    }

    // Track gentle terrain elevation under the camera focus
    if (sampleElevationFn) {
      this.targetFocus.y = sampleElevationFn(this.targetFocus.x, this.targetFocus.z);
    }

    const damp = 1 - Math.exp(-8.5 * dt);
    this.focus.lerp(this.targetFocus, damp);
    this.yaw = THREE.MathUtils.lerp(this.yaw, this.targetYaw, damp);
    this.pitch = THREE.MathUtils.lerp(this.pitch, this.targetPitch, damp);
    this.distance = THREE.MathUtils.lerp(this.distance, this.targetDistance, damp);

    const horiz = Math.cos(this.pitch) * this.distance;
    const vert = Math.sin(this.pitch) * this.distance;

    this.camera.position.set(
      this.focus.x + Math.sin(this.yaw) * horiz,
      this.focus.y + vert,
      this.focus.z + Math.cos(this.yaw) * horiz
    );
    this.camera.lookAt(this.focus.x, this.focus.y + 1.4, this.focus.z);
  }
}
