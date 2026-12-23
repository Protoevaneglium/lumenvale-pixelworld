// All phone modes keep the HUD at native resolution. Only the 3D buffer scales.
const phone = { radius: 1, shadow: 0, post: false };
const smooth = { ...phone, label: 'Smooth', fps: 60, idle: 60, scale: 0.7, pixels: 144000 };
const battery = { ...phone, label: 'Battery', fps: 30, idle: 10, scale: 0.75, pixels: 160000 };

export const tiers = {
  budget: {
    label: 'Budget', preferred: 'battery',
    modes: {
      cool: { ...phone, label: 'Cool', fps: 20, idle: 6, scale: 0.58, pixels: 100000 },
      battery: { ...battery, scale: 0.66, pixels: 129600 },
    },
  },
  mid: {
    label: 'Mid-range', preferred: 'smooth',
    modes: { battery, smooth: { ...smooth, scale: 0.66, pixels: 129600 } },
  },
  flagship: {
    label: 'Flagship', preferred: 'smooth',
    modes: {
      smooth,
      detail: { ...smooth, label: 'Detail', scale: 1, pixels: 320000, shadow: 512, post: true },
    },
  },
};

const desktop = {
  ultra: { label: 'Ultra', fps: 120, idle: 120, scale: 2, radius: 2, shadow: 2048, post: true },
  balanced: { label: 'Balanced', fps: 60, idle: 60, scale: 1.5, radius: 2, shadow: 1024, post: true },
  lite: { ...smooth, label: 'Lite', scale: 1, pixels: 360000, shadow: 512 },
};

export function pixelRatio(profile, width, height, density) {
  const cap = profile.pixels ? Math.sqrt(profile.pixels / Math.max(1, width * height)) : Infinity;
  return Math.min(density, profile.scale, cap);
}

// Android PowerManager thermal statuses are severity levels, not degrees.
// Back off immediately. Require a sustained recovery before raising the load.
export class PowerBudget {
  constructor(isMobile, preference, detected = 'mid') {
    this.mobile = isMobile;
    this.detected = Object.hasOwn(tiers, detected) ? detected : 'mid';
    this.thermal = 0;
    this.recoverAt = null;
    this.saver = false;
    this.savedModes = {};
    if (isMobile) {
      // Ignore old graphics keys. A previous 20 FPS preference shouldn't
      // override the new default for a capable phone.
      let saved;
      try { saved = JSON.parse(preference); } catch { /* Start on the detected tier */ }
      for (const [id, tier] of Object.entries(tiers)) {
        const mode = saved?.modes?.[id];
        this.savedModes[id] = Object.hasOwn(tier.modes, mode) ? mode : tier.preferred;
      }
      this.selectTier(saved?.tier);
    } else {
      this.options = desktop;
      this.selectMode(Object.hasOwn(desktop, preference) ? preference : 'ultra');
    }
  }

  selectTier(id) {
    this.tier = Object.hasOwn(tiers, id) ? id : this.detected;
    this.options = tiers[this.tier].modes;
    this.selectMode(this.savedModes[this.tier]);
  }

  selectMode(choice) {
    if (!Object.hasOwn(this.options, choice)) return;
    this.choice = choice;
    if (this.mobile) this.savedModes[this.tier] = choice;
    this.load = 0;
    this.resetWindow();
  }

  serialize() {
    return this.mobile ? JSON.stringify({ tier: this.tier, modes: this.savedModes }) : this.choice;
  }

  resetWindow() {
    this.frames = this.seconds = this.stable = 0;
  }

  // Measure render intervals, including work between callbacks.
  // One long frame should not change quality. Step back up much more slowly.
  observeFrame(dt) {
    if (!this.mobile || this.limited || this.options[this.choice].fps !== 60 || dt <= 0) return false;
    this.frames++;
    this.seconds += Math.min(dt, 0.1);
    if (this.seconds < 1.5) return false;
    const fps = this.frames / this.seconds;
    this.frames = this.seconds = 0;
    this.stable = fps >= 59 ? this.stable + 1 : 0;
    if (fps < 57 && this.load < 2) {
      this.load++;
      return true;
    }
    if (this.stable >= 10 && this.load > 0) {
      this.load--;
      this.stable = 0;
      return true;
    }
    return false;
  }

  sample(status, saver, now) {
    const before = this.thermal;
    const level = Math.max(0, Math.min(4, Math.trunc(status) || 0));
    if (level >= before || level >= 3) {
      this.thermal = level;
      this.recoverAt = null;
    } else {
      this.recoverAt ??= now + 15000;
      if (now >= this.recoverAt) {
        this.thermal = level;
        this.recoverAt = null;
      }
    }
    const changed = before !== this.thermal || this.saver !== saver;
    this.saver = saver;
    if (changed) this.resetWindow();
    return changed;
  }

  get limited() { return this.saver || this.thermal > 0; }
  get paused() { return this.thermal >= 3; }

  get profile() {
    const base = this.options[this.choice];
    const pressure = Math.max(this.load, this.thermal, this.saver ? 1 : 0);
    if (!pressure) return base;
    // Keep each chosen frame target. Shed effects and pixels first.
    const scale = pressure >= 2 ? 0.50 : 0.62;
    const pixels = pressure >= 2 ? 76000 : 112000;
    return {
      ...base, ...phone,
      scale: Math.min(base.scale, scale),
      pixels: Math.min(base.pixels, pixels),
    };
  }
}

// Carry fractional display intervals forward (e.g. 90 Hz to 20 FPS), but
// never try to render a backlog after a stall or a trip to the home screen.
export class FramePacer {
  reset() {
    this.last = null;
    this.next = null;
  }

  tick(now, fps) {
    const interval = 1000 / fps;
    if (this.next == null || this.fps !== fps) {
      this.fps = fps;
      this.next = this.last == null ? now : this.last + interval;
    }
    if (now + 0.75 < this.next) return null;
    const delta = this.last == null ? 0 : (now - this.last) / 1000;
    this.last = now;
    if (now - this.next >= interval) this.next = now;
    this.next += interval;
    return delta;
  }
}
