// First-class Android & Mobile Touch Controls:
// - Floating Left Virtual Thumbstick (360° planar glide + auto-boost at outer rim)
// - Right-side touch drag to smoothly orbit & tilt the 2.5D camera
// - Two-finger pinch anywhere on the canvas to zoom smoothly
// - Compact quick-action touch buttons (Bird's-Eye, Cycle Sky, Origin)

export function isTouchDevice() {
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(pointer: coarse)').matches
  );
}

export class TouchControls {
  constructor(hudRoot, canvas, { onToggleSound, onCycleSky, onGoHome }) {
    this.hudRoot = hudRoot;
    this.canvas = canvas;
    this.enabled = isTouchDevice();
    this.hiddenForGamepad = false;

    this.moveX = 0;
    this.moveY = 0;
    this.boost = false;
    this.orbitDeltaX = 0;
    this.orbitDeltaY = 0;
    this.pinchDelta = 0;

    this._stickTouchId = null;
    this._stickOrigin = { x: 0, y: 0 };
    this._stickMaxR = 46;

    this._canvasTouches = new Map();
    this._lastPinchDist = null;

    this._buildUI({ onToggleSound, onCycleSky, onGoHome });
    this._bindCanvasGestures();
    this._syncVisibility();
  }

  _buildUI({ onToggleSound, onCycleSky, onGoHome }) {
    this.layer = document.createElement('div');
    this.layer.className = 'touch-layer';
    this.layer.innerHTML = `
      <div class="touch-stick-zone" id="touch-stick-zone">
        <div class="touch-stick-base" id="touch-stick-base">
          <div class="touch-stick-knob" id="touch-stick-knob"></div>
        </div>
      </div>
      <div class="touch-actions">
        <button class="touch-fab" id="touch-sound" aria-label="Toggle Sound">🔊</button>
        <button class="touch-fab" id="touch-sky" aria-label="Cycle Sky">🌅</button>
        <button class="touch-fab" id="touch-home" aria-label="Origin">⛪</button>
      </div>
    `;
    this.hudRoot.appendChild(this.layer);

    this.stickZone = this.layer.querySelector('#touch-stick-zone');
    this.stickKnob = this.layer.querySelector('#touch-stick-knob');
    this.soundBtn = this.layer.querySelector('#touch-sound');

    this.soundBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (onToggleSound) onToggleSound();
    });
    this.layer.querySelector('#touch-sky').addEventListener('click', (e) => {
      e.stopPropagation();
      if (onCycleSky) onCycleSky();
    });
    this.layer.querySelector('#touch-home').addEventListener('click', (e) => {
      e.stopPropagation();
      if (onGoHome) onGoHome();
    });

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
        // Reveal touch layer automatically on first touch (helpful on hybrid touchscreens)
        if (!this.enabled) {
          this.enabled = true;
          this._syncVisibility();
        }
        for (const t of e.changedTouches) {
          if (t.identifier === this._stickTouchId) continue;
          this._canvasTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
        }
        if (this._canvasTouches.size === 2) {
          const pts = Array.from(this._canvasTouches.values());
          this._lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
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
        if (this._canvasTouches.size === 1) {
          for (const t of e.changedTouches) {
            const prev = this._canvasTouches.get(t.identifier);
            if (!prev) continue;
            this.orbitDeltaX += t.clientX - prev.x;
            this.orbitDeltaY += t.clientY - prev.y;
            prev.x = t.clientX;
            prev.y = t.clientY;
          }
        } else if (this._canvasTouches.size >= 2) {
          for (const t of e.changedTouches) {
            const prev = this._canvasTouches.get(t.identifier);
            if (prev) {
              prev.x = t.clientX;
              prev.y = t.clientY;
            }
          }
          const pts = Array.from(this._canvasTouches.values());
          const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (this._lastPinchDist !== null) {
            this.pinchDelta += this._lastPinchDist - dist;
          }
          this._lastPinchDist = dist;
        }
      },
      { passive: false }
    );

    const endCanvasTouch = (e) => {
      for (const t of e.changedTouches) {
        this._canvasTouches.delete(t.identifier);
      }
      if (this._canvasTouches.size < 2) {
        this._lastPinchDist = null;
      }
    };
    this.canvas.addEventListener('touchend', endCanvasTouch, { passive: true });
    this.canvas.addEventListener('touchcancel', endCanvasTouch, { passive: true });
  }

  setSoundMuted(muted) {
    if (this.soundBtn) {
      this.soundBtn.textContent = muted ? '🔇' : '🔊';
    }
  }

  setHiddenForGamepad(hidden) {
    this.hiddenForGamepad = hidden;
    this._syncVisibility();
  }

  _syncVisibility() {
    this.layer.classList.toggle('visible', this.enabled && !this.hiddenForGamepad);
  }

  consumeDeltas() {
    const out = {
      orbitX: this.orbitDeltaX,
      orbitY: this.orbitDeltaY,
      pinch: this.pinchDelta,
    };
    this.orbitDeltaX = 0;
    this.orbitDeltaY = 0;
    this.pinchDelta = 0;
    return out;
  }
}
