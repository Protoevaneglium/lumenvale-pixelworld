// Clean Android & Mobile Touch Controls:
// - Floating Left Virtual Thumbstick (360° walking + auto-jog at outer rim)
// - Right-side finger drag for non-inverted eye-level FPS look
// (All switches & toggles live cleanly inside the Options menu!)

export function isTouchDevice() {
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(pointer: coarse)').matches
  );
}

export class TouchControls {
  constructor(hudRoot, canvas) {
    this.hudRoot = hudRoot;
    this.canvas = canvas;
    this.enabled = isTouchDevice();
    this.hiddenForGamepad = false;

    this.moveX = 0;
    this.moveY = 0;
    this.boost = false;
    this.orbitDeltaX = 0;
    this.orbitDeltaY = 0;

    this._stickTouchId = null;
    this._stickOrigin = { x: 0, y: 0 };
    this._stickMaxR = 46;

    this._canvasTouches = new Map();

    this._buildUI();
    this._bindCanvasGestures();
    this._syncVisibility();
  }

  _buildUI() {
    this.layer = document.createElement('div');
    this.layer.className = 'touch-layer';
    this.layer.innerHTML = `
      <div class="touch-stick-zone" id="touch-stick-zone">
        <div class="touch-stick-base" id="touch-stick-base">
          <div class="touch-stick-knob" id="touch-stick-knob"></div>
        </div>
      </div>
    `;
    this.hudRoot.appendChild(this.layer);

    this.stickZone = this.layer.querySelector('#touch-stick-zone');
    this.stickKnob = this.layer.querySelector('#touch-stick-knob');

    this.stickZone.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this._stickTouchId !== null) return;
        const t = e.changedTouches[0];
        this._stickTouchId = t.identifier;
        const rect = this.stickZone.getBoundingClientRect();
        this._stickOrigin.x = rect.left + rect.width * 0.5;
        this._stickOrigin.y = rect.top + rect.height * 0.5;
        this._updateStick(t.clientX, t.clientY);
      },
      { passive: false }
    );

    window.addEventListener(
      'touchmove',
      (e) => {
        if (this._stickTouchId === null) return;
        for (const t of e.changedTouches) {
          if (t.identifier === this._stickTouchId) {
            this._updateStick(t.clientX, t.clientY);
            break;
          }
        }
      },
      { passive: true }
    );

    const endStick = (e) => {
      if (this._stickTouchId === null) return;
      for (const t of e.changedTouches) {
        if (t.identifier === this._stickTouchId) {
          this._stickTouchId = null;
          this.moveX = 0;
          this.moveY = 0;
          this.boost = false;
          this.stickKnob.style.transform = 'translate(0px, 0px)';
          break;
        }
      }
    };
    window.addEventListener('touchend', endStick, { passive: true });
    window.addEventListener('touchcancel', endStick, { passive: true });
  }

  _updateStick(clientX, clientY) {
    const dx = clientX - this._stickOrigin.x;
    const dy = clientY - this._stickOrigin.y;
    const dist = Math.hypot(dx, dy);
    const maxR = this._stickMaxR;
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;

    this.stickKnob.style.transform = `translate(${kx}px, ${ky}px)`;

    const norm = clamped / maxR;
    if (norm < 0.14) {
      this.moveX = 0;
      this.moveY = 0;
      this.boost = false;
    } else {
      const scaled = (norm - 0.14) / 0.86;
      const curved = Math.pow(scaled, 1.35);
      this.moveX = Math.cos(angle) * curved;
      this.moveY = Math.sin(angle) * curved;
      this.boost = norm > 0.92;
    }
  }

  _bindCanvasGestures() {
    this.canvas.addEventListener(
      'touchstart',
      (e) => {
        if (!this.enabled) {
          this.enabled = true;
          this._syncVisibility();
        }
        for (const t of e.changedTouches) {
          if (t.identifier === this._stickTouchId) continue;
          this._canvasTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
        }
      },
      { passive: true }
    );

    this.canvas.addEventListener(
      'touchmove',
      (e) => {
        if (this._canvasTouches.size > 0) {
          e.preventDefault();
        }
        for (const t of e.changedTouches) {
          const prev = this._canvasTouches.get(t.identifier);
          if (!prev) continue;
          this.orbitDeltaX += t.clientX - prev.x;
          this.orbitDeltaY += t.clientY - prev.y;
          prev.x = t.clientX;
          prev.y = t.clientY;
        }
      },
      { passive: false }
    );

    const endCanvasTouch = (e) => {
      for (const t of e.changedTouches) {
        this._canvasTouches.delete(t.identifier);
      }
    };
    this.canvas.addEventListener('touchend', endCanvasTouch, { passive: true });
    this.canvas.addEventListener('touchcancel', endCanvasTouch, { passive: true });
  }

  setHiddenForGamepad(hidden) {
    this.hiddenForGamepad = hidden;
    this._syncVisibility();
  }

  reset() {
    this._stickTouchId = null;
    this._canvasTouches.clear();
    this.moveX = this.moveY = this.orbitDeltaX = this.orbitDeltaY = 0;
    this.boost = false;
    this.stickKnob.style.transform = 'translate(0px, 0px)';
  }

  _syncVisibility() {
    this.layer.classList.toggle('visible', this.enabled && !this.hiddenForGamepad);
  }

  consumeDeltas() {
    const out = {
      orbitX: this.orbitDeltaX,
      orbitY: this.orbitDeltaY,
    };
    this.orbitDeltaX = 0;
    this.orbitDeltaY = 0;
    return out;
  }
}
