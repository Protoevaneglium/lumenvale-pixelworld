// Standard Xbox Controller Mapping (W3C Gamepad API 'standard' layout)
// Compatible with Xbox One, Xbox Series X|S, Xbox 360, and XInput controllers
export const XBOX = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  VIEW: 8, // Back / Select
  MENU: 9, // Start
  L3: 10, // Left Stick Click
  R3: 11, // Right Stick Click
  DPAD_UP: 12,
  DPAD_DOWN: 13,
  DPAD_LEFT: 14,
  DPAD_RIGHT: 15,
};

function applyRadialDeadzone(x, y, deadzone = 0.14) {
  const mag = Math.hypot(x, y);
  if (mag < deadzone) return { x: 0, y: 0 };
  const scaled = Math.min(1, (mag - deadzone) / (1 - deadzone));
  // Smooth response curve: gentle micro-panning near center, fast cruise at full tilt
  const curved = Math.pow(scaled, 1.45);
  const ratio = curved / mag;
  return { x: x * ratio, y: y * ratio };
}

export class GamepadManager {
  constructor() {
    this.connected = false;
    this.activeIndex = null;
    this.id = '';
    this.prevButtons = new Array(17).fill(false);
    this.currButtons = new Array(17).fill(false);
    this.buttonValues = new Array(17).fill(0);

    this.leftStick = { x: 0, y: 0 };
    this.rightStick = { x: 0, y: 0 };
    this.lt = 0;
    this.rt = 0;

    this.onConnectionChange = null;

    window.addEventListener('gamepadconnected', (e) => {
      this._setConnected(e.gamepad);
    });

    window.addEventListener('gamepaddisconnected', (e) => {
      if (this.activeIndex === e.gamepad.index) {
        this._clearConnection();
      }
    });
  }

  _setConnected(gp) {
    if (!gp) return;
    const changed = !this.connected || this.activeIndex !== gp.index;
    this.connected = true;
    this.activeIndex = gp.index;
    this.id = gp.id || 'Xbox Controller';
    if (changed && this.onConnectionChange) {
      this.onConnectionChange(true, this.getShortLabel());
    }
  }

  _clearConnection() {
    const wasConnected = this.connected;
    this.connected = false;
    this.activeIndex = null;
    this.id = '';
    this.leftStick.x = 0;
    this.leftStick.y = 0;
    this.rightStick.x = 0;
    this.rightStick.y = 0;
    this.lt = 0;
    this.rt = 0;
    this.currButtons.fill(false);
    this.prevButtons.fill(false);
    this.buttonValues.fill(0);
    if (wasConnected && this.onConnectionChange) {
      this.onConnectionChange(false, '');
    }
  }

  getShortLabel() {
    const lower = this.id.toLowerCase();
    if (lower.includes('xbox')) return 'XBOX PAD';
    if (lower.includes('xinput')) return 'XBOX / XINPUT';
    return 'GAMEPAD';
  }

  _getActiveGamepad() {
    if (!navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    if (!pads) return null;

    if (this.activeIndex !== null && pads[this.activeIndex]) {
      return pads[this.activeIndex];
    }

    // Prefer a standard-mapped or Xbox-labeled controller if multiple are attached
    let fallback = null;
    for (let i = 0; i < pads.length; i++) {
      const gp = pads[i];
      if (!gp || !gp.connected) continue;
      if (gp.mapping === 'standard' || gp.id.toLowerCase().includes('xbox')) {
        this._setConnected(gp);
        return gp;
      }
      if (!fallback) fallback = gp;
    }

    if (fallback) {
      this._setConnected(fallback);
      return fallback;
    }

    if (this.connected) {
      this._clearConnection();
    }
    return null;
  }

  poll() {
    const gp = this._getActiveGamepad();
    if (!gp) return false;

    for (let i = 0; i < this.currButtons.length; i++) {
      this.prevButtons[i] = this.currButtons[i];
      const btn = gp.buttons[i];
      this.currButtons[i] = Boolean(btn && (btn.pressed || btn.value > 0.5));
      this.buttonValues[i] = btn ? btn.value : 0;
    }

    const ax = gp.axes || [];
    const ls = applyRadialDeadzone(ax[0] || 0, ax[1] || 0, 0.14);
    const rs = applyRadialDeadzone(ax[2] || 0, ax[3] || 0, 0.15);

    this.leftStick.x = ls.x;
    this.leftStick.y = ls.y;
    this.rightStick.x = rs.x;
    this.rightStick.y = rs.y;

    // Analog triggers (with tiny deadzone so worn triggers don't drift zoom)
    const rawLT = this.buttonValues[XBOX.LT] || 0;
    const rawRT = this.buttonValues[XBOX.RT] || 0;
    this.lt = rawLT > 0.06 ? (rawLT - 0.06) / 0.94 : 0;
    this.rt = rawRT > 0.06 ? (rawRT - 0.06) / 0.94 : 0;

    return true;
  }

  isHeld(btnIndex) {
    return this.connected && Boolean(this.currButtons[btnIndex]);
  }

  justPressed(btnIndex) {
    return this.connected && Boolean(this.currButtons[btnIndex] && !this.prevButtons[btnIndex]);
  }

  rumble(durationMs = 80, weakMagnitude = 0.25, strongMagnitude = 0.08) {
    const gp = this._getActiveGamepad();
    const actuator = gp && (gp.vibrationActuator || (gp.hapticActuators && gp.hapticActuators[0]));
    if (!actuator || typeof actuator.playEffect !== 'function') return;
    try {
      actuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: durationMs,
        weakMagnitude,
        strongMagnitude,
      });
    } catch {
      // Ignore unsupported vibration implementations
    }
  }
}
