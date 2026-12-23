import { tiers } from '../engine/PowerBudget.js';
import { BIOMES } from '../world/Biomes.js';
import { CHUNK_WORLD_SIZE } from '../world/ChunkGenerator.js';

function formatClock(hour) {
  const h = Math.floor(hour) % 24;
  const m = Math.floor((hour - Math.floor(hour)) * 60);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
}

export class WorldHUD {
  constructor(rootEl, { lighting, store, streamer, cameraRig, sound, power, onQualityChange, onResetWorld, onViewportResize }) {
    this.root = rootEl;
    this.lighting = lighting;
    this.store = store;
    this.streamer = streamer;
    this.cameraRig = cameraRig;
    this.sound = sound;
    this.onResetWorld = onResetWorld;
    this.onViewportResize = onViewportResize;

    this.optionsOpen = false;
    this.atlasOpen = false;
    this.power = power;
    this.onQualityChange = onQualityChange;
    this.orientationMode = 'auto';
    this._atlasCells = [];
    this._timePresets = [6.3, 9.5, 17.6, 21.0];
    this._presetIdx = 1;

    this._renderDOM();
    this.updateBudget();
    this._bindEvents();
    this._restoreOrientation();
  }

  _renderDOM() {
    this.root.innerHTML = `
      <div id="heat-pause" role="alert" hidden>Game paused due to heat. Close the app and let your phone cool.</div>
      <div class="hud-panel place-card">
        <div class="place-header">
          <span class="biome-dot" id="hud-biome-dot"></span>
          <span class="biome-label" id="hud-biome-name">ABBEY MEADOW</span>
        </div>
        <div class="place-name" id="hud-place-name">Lumenvale Abbey Commons</div>
        <div class="place-meta">
          <span id="hud-coords">Chunk (0, 0)</span>
          <span class="memory-badge" id="hud-mem-badge">IN MEMORY</span>
        </div>
      </div>

      <div class="top-right-stack">
        <div class="hud-panel stats-bar">
          <div class="stat-item">
            <span class="stat-value fps-high" id="hud-fps">--</span>
            <span class="stat-label">FPS</span>
          </div>
          <div class="stat-item">
            <span class="stat-value" id="hud-calls">--</span>
            <span class="stat-label">Draws</span>
          </div>
          <div class="stat-item">
            <span class="stat-value" id="hud-active">0</span>
            <span class="stat-label">Streamed</span>
          </div>
          <div class="stat-item">
            <span class="stat-value" id="hud-remembered">0</span>
            <span class="stat-label">Saved</span>
          </div>
        </div>

        <div class="btn-row">
          <button class="hud-btn" id="btn-atlas" title="Toggle World Atlas (M)">🗺️ Atlas</button>
          <button class="hud-btn" id="btn-options" title="Open Options Menu">⚙️ Options</button>
        </div>

        <div class="hud-panel studio-panel hidden" id="options-panel">
          <div class="studio-title">
            <span>OPTIONS</span>
            <span id="hud-clock">9:30 AM</span>
          </div>

          <div class="control-group">
            <div class="control-row"><span>Graphics</span><span id="power-limit"></span></div>
            ${this.power.mobile ? `<div class="chip-grid-3" id="tier-chips" role="group" aria-label="Phone tier">
              ${Object.entries(tiers).map(([id, tier]) =>
                `<button class="chip" data-tier="${id}">${tier.label}</button>`).join('')}
            </div>` : ''}
            <div id="quality-chips" role="group" aria-label="Graphics preference"></div>
            <div id="power-note"></div>
          </div>
          <div class="options-divider"></div>

          <div class="control-group">
            <div class="control-row"><span>Screen Orientation</span></div>
            <div class="chip-grid-3" id="orientation-chips">
              <button class="chip selected" data-orient="auto">Auto</button>
              <button class="chip" data-orient="landscape">Landscape</button>
              <button class="chip" data-orient="portrait">Portrait</button>
            </div>
          </div>

          <div class="options-divider"></div>

          <label class="toggle-line">
            <span>World Audio & Step Piano</span>
            <input type="checkbox" id="chk-audio" checked />
          </label>

          <div class="control-group">
            <div class="control-row">
              <span>Volume</span>
              <span id="lbl-vol">72%</span>
            </div>
            <input type="range" id="rng-vol" min="0" max="1" step="0.02" value="0.72" />
          </div>

          <div class="options-divider"></div>

          <div class="control-group">
            <div class="control-row"><span>Time of Day</span></div>
            <input type="range" id="rng-time" min="0" max="24" step="0.05" value="9.5" />
            <div class="chip-grid">
              <button class="chip" data-time="6.3">Dawn</button>
              <button class="chip selected" data-time="9.5">Golden</button>
              <button class="chip" data-time="17.6">Sunset</button>
              <button class="chip" data-time="21.0">Lantern</button>
            </div>
          </div>

          <label class="toggle-line">
            <span>Auto Sun Cycle</span>
            <input type="checkbox" id="chk-cycle" />
          </label>

          <div class="control-group">
            <div class="control-row">
              <span id="ray-label">Volumetric God Rays</span>
              <span id="lbl-rays">100%</span>
            </div>
            <input type="range" id="rng-rays" min="0" max="1.6" step="0.05" value="1.0" />
          </div>

          <label class="toggle-line">
            <span>Radiant Bloom</span>
            <input type="checkbox" id="chk-bloom" checked />
          </label>

          <div class="options-divider"></div>

          <div class="control-group">
            <div class="control-row"><span>Stream Radius</span></div>
            <div class="chip-grid-3" id="radius-chips">
              <button class="chip" data-radius="1">3×3</button>
              <button class="chip selected" data-radius="2">5×5</button>
              <button class="chip" data-radius="3">7×7</button>
            </div>
          </div>

          <div class="options-divider"></div>

          <button class="hud-btn options-action-btn" id="btn-home">⛪ Return to Origin Abbey</button>

          <a
            class="hud-btn options-action-btn"
            id="btn-download-apk"
            href="https://github.com/Protoevaneglium/lumenvale-pixelworld/releases/latest/download/lumenvale-debug.apk"
            download="lumenvale-debug.apk"
          >📱 Download Android APK</a>

          <button class="danger-btn" id="btn-reset-world">✨ Forge Fresh World Seed</button>
        </div>
      </div>

      <div class="hud-panel atlas-panel hidden" id="atlas-panel">
        <div class="studio-title">
          <span>WORLD MEMORY ATLAS</span>
          <span id="atlas-seed">Seed #--</span>
        </div>
        <canvas class="atlas-canvas" id="atlas-canvas" width="272" height="220"></canvas>
        <div style="font-size: 11.5px; color: rgba(255,249,236,0.8);">
          Click any formed place to travel there & stream it back from memory.
        </div>
        <div class="atlas-legend">
          <span class="legend-item"><span class="legend-swatch" style="background:#77dc6f"></span>Abbey</span>
          <span class="legend-item"><span class="legend-swatch" style="background:#ff9ec4"></span>Orchard</span>
          <span class="legend-item"><span class="legend-swatch" style="background:#3eb882"></span>Woods</span>
          <span class="legend-item"><span class="legend-swatch" style="background:#b7cee8"></span>Highlands</span>
          <span class="legend-item"><span class="legend-swatch" style="background:#69e8e2"></span>Neon</span>
          <span class="legend-item"><span class="legend-swatch" style="background:#5ad1f5"></span>Springs</span>
        </div>
      </div>

      <div class="hud-panel controls-hint" id="controls-hint">
        <kbd>WASD</kbd> Walk (Step Piano) &nbsp;•&nbsp;
        <kbd>Shift</kbd> Jog &nbsp;•&nbsp;
        Drag / Dbl-Click: Look &nbsp;•&nbsp;
        <kbd>Q</kbd><kbd>E</kbd> Turn &nbsp;•&nbsp;
        <kbd>M</kbd> Atlas
      </div>
    `;

    this.el = {
      biomeDot: this.root.querySelector('#hud-biome-dot'),
      biomeName: this.root.querySelector('#hud-biome-name'),
      placeName: this.root.querySelector('#hud-place-name'),
      coords: this.root.querySelector('#hud-coords'),
      memBadge: this.root.querySelector('#hud-mem-badge'),
      fps: this.root.querySelector('#hud-fps'),
      calls: this.root.querySelector('#hud-calls'),
      active: this.root.querySelector('#hud-active'),
      remembered: this.root.querySelector('#hud-remembered'),
      clock: this.root.querySelector('#hud-clock'),
      rngTime: this.root.querySelector('#rng-time'),
      chkCycle: this.root.querySelector('#chk-cycle'),
      rngRays: this.root.querySelector('#rng-rays'),
      lblRays: this.root.querySelector('#lbl-rays'),
      chkBloom: this.root.querySelector('#chk-bloom'),
      chkAudio: this.root.querySelector('#chk-audio'),
      rngVol: this.root.querySelector('#rng-vol'),
      lblVol: this.root.querySelector('#lbl-vol'),
      optionsPanel: this.root.querySelector('#options-panel'),
      atlasPanel: this.root.querySelector('#atlas-panel'),
      atlasCanvas: this.root.querySelector('#atlas-canvas'),
      atlasSeed: this.root.querySelector('#atlas-seed'),
      btnOptions: this.root.querySelector('#btn-options'),
      btnAtlas: this.root.querySelector('#btn-atlas'),
      btnHome: this.root.querySelector('#btn-home'),
      btnReset: this.root.querySelector('#btn-reset-world'),
      btnDownloadApk: this.root.querySelector('#btn-download-apk'),
      controlsHint: this.root.querySelector('#controls-hint'),
    };

    // Hide APK download link when already running inside the installed Android APK WebView
    const isApk =
      window.location.port === '41739' ||
      Boolean(window.LumenvaleNative && window.LumenvaleNative.isAndroidApp);
    if (isApk && this.el.btnDownloadApk) {
      this.el.btnDownloadApk.style.display = 'none';
    }
  }

  _bindEvents() {
    this.el.btnOptions.addEventListener('click', () => this.toggleOptions());
    this.el.btnAtlas.addEventListener('click', () => this.toggleAtlas());

    this.el.btnHome.addEventListener('click', () => {
      this.cameraRig.glideTo(18, 28.5);
    });

    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      if (k === 'm') this.toggleAtlas();
      if (k === 'o') this.toggleOptions();
    });

    // Screen Orientation Switcher (Auto / Landscape / Portrait)
    this.root.querySelectorAll('#orientation-chips .chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setOrientation(btn.dataset.orient);
      });
    });

    // Audio toggle & volume inside Options
    this.el.chkAudio.addEventListener('change', (e) => {
      if (!this.sound) return;
      this.sound.unlock();
      this.sound.setMuted(!e.target.checked);
    });

    this.el.rngVol.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      this.el.lblVol.textContent = `${Math.round(v * 100)}%`;
      if (this.sound) {
        this.sound.unlock();
        this.sound.setVolume(v);
        if (v > 0 && this.sound.muted) this.sound.setMuted(false);
      }
    });

    // Time of Day & Lighting inside Options
    this.el.rngTime.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      this.lighting.autoCycle = false;
      this.el.chkCycle.checked = false;
      this.lighting.applyTimeOfDay(val);
      this.el.clock.textContent = formatClock(val);
      this._clearTimeChipSelection();
    });

    this.root.querySelectorAll('[data-time]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = parseFloat(btn.dataset.time);
        this.lighting.autoCycle = false;
        this.el.chkCycle.checked = false;
        this.lighting.applyTimeOfDay(t);
        this.el.rngTime.value = t;
        this.el.clock.textContent = formatClock(t);
        this._clearTimeChipSelection();
        btn.classList.add('selected');
      });
    });

    this.el.chkCycle.addEventListener('change', (e) => {
      this.lighting.autoCycle = e.target.checked;
    });

    this.el.rngRays.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      this.lighting.godRayStrength = v;
      this.lighting.godRaysEnabled = v > 0.01;
      this.el.lblRays.textContent = `${Math.round(v * 100)}%`;
    });

    this.el.chkBloom.addEventListener('change', (e) => {
      this.lighting.bloomEnabled = e.target.checked;
    });

    this.root.querySelector('#tier-chips')?.addEventListener('click', e => {
      const tier = e.target.closest('button')?.dataset.tier;
      if (tier) this.onQualityChange(null, tier);
    });
    this.root.querySelector('#quality-chips').addEventListener('click', e => {
      const mode = e.target.closest('button')?.dataset.quality;
      if (mode) this.onQualityChange(mode);
    });

    this.root.querySelectorAll('#radius-chips .chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.root.querySelectorAll('#radius-chips .chip').forEach((c) => c.classList.remove('selected'));
        btn.classList.add('selected');
        this.streamer.setViewRadius(parseInt(btn.dataset.radius, 10));
      });
    });

    this.el.btnReset.addEventListener('click', () => {
      const ok = window.confirm(
        'Forge a brand-new procedural world seed? This clears your current remembered places and generates a fresh world.'
      );
      if (ok && this.onResetWorld) {
        this.onResetWorld();
      }
    });

    this.el.atlasCanvas.addEventListener('click', (e) => {
      const rect = this.el.atlasCanvas.getBoundingClientRect();
      const mx = ((e.clientX - rect.left) / rect.width) * this.el.atlasCanvas.width;
      const my = ((e.clientY - rect.top) / rect.height) * this.el.atlasCanvas.height;
      for (const cell of this._atlasCells) {
        if (mx >= cell.x && mx <= cell.x + cell.size && my >= cell.y && my <= cell.y + cell.size) {
          this.cameraRig.glideTo(
            (cell.cx + 0.5) * CHUNK_WORLD_SIZE,
            (cell.cz + 0.5) * CHUNK_WORLD_SIZE
          );
          break;
        }
      }
    });
  }

  _restoreOrientation() {
    try {
      const saved = localStorage.getItem('lumenvale_orientation');
      if (saved === 'landscape' || saved === 'portrait' || saved === 'auto') {
        this.setOrientation(saved, false);
      }
    } catch {
      // Ignore storage restrictions
    }
  }

  async setOrientation(mode, persist = true) {
    this.orientationMode = mode;
    this.root.querySelectorAll('#orientation-chips .chip').forEach((c) => {
      c.classList.toggle('selected', c.dataset.orient === mode);
    });

    if (persist) {
      try {
        localStorage.setItem('lumenvale_orientation', mode);
      } catch {
        // Ignore
      }
    }

    // 1. Native Android APK bridge (instant true hardware screen rotation!)
    if (window.LumenvaleNative && typeof window.LumenvaleNative.setOrientation === 'function') {
      document.body.classList.remove('preview-portrait');
      window.LumenvaleNative.setOrientation(mode);
      setTimeout(() => {
        if (this.onViewportResize) this.onViewportResize();
      }, 150);
      return;
    }

    // 2. Mobile Browser Screen Orientation API
    const isMobileBrowser = /android|iphone|ipad|mobile/i.test(navigator.userAgent);
    if (isMobileBrowser && window.screen && window.screen.orientation) {
      document.body.classList.remove('preview-portrait');
      try {
        if (mode === 'auto') {
          if (window.screen.orientation.unlock) window.screen.orientation.unlock();
        } else {
          // Chrome on Android requires fullscreen before orientation.lock() succeeds
          if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
            await document.documentElement.requestFullscreen().catch(() => {});
          }
          if (window.screen.orientation.lock) {
            await window.screen.orientation.lock(mode);
          }
        }
      } catch {
        // Browser may disallow lock outside user gesture; graceful no-op
      }
      setTimeout(() => {
        if (this.onViewportResize) this.onViewportResize();
      }, 150);
      return;
    }

    // 3. Desktop Browser fallback: Portrait mode switches cleanly to a centered 9:16 portrait preview frame!
    const usePortraitFrame = mode === 'portrait' && window.innerWidth > window.innerHeight;
    document.body.classList.toggle('preview-portrait', usePortraitFrame);
    if (this.onViewportResize) this.onViewportResize();
  }

  _clearTimeChipSelection() {
    this.root.querySelectorAll('[data-time]').forEach((c) => c.classList.remove('selected'));
  }

  toggleOptions() {
    this.optionsOpen = !this.optionsOpen;
    this.el.optionsPanel.classList.toggle('hidden', !this.optionsOpen);
    this.el.btnOptions.classList.toggle('active', this.optionsOpen);
  }

  toggleStudio() {
    this.toggleOptions();
  }

  closeOverlays() {
    let closed = false;
    if (this.optionsOpen) {
      this.toggleOptions();
      closed = true;
    }
    if (this.atlasOpen) {
      this.toggleAtlas();
      closed = true;
    }
    return closed;
  }

  cycleTimePreset() {
    this._presetIdx = (this._presetIdx + 1) % this._timePresets.length;
    const t = this._timePresets[this._presetIdx];
    this.lighting.autoCycle = false;
    this.el.chkCycle.checked = false;
    this.lighting.applyTimeOfDay(t);
    this.el.rngTime.value = t;
    this.el.clock.textContent = formatClock(t);
    this._clearTimeChipSelection();
    const match = this.root.querySelector(`[data-time="${t}"]`);
    if (match) match.classList.add('selected');
  }

  nudgeTime(deltaHours) {
    this.lighting.autoCycle = false;
    this.el.chkCycle.checked = false;
    this.lighting.applyTimeOfDay(this.lighting.timeOfDay + deltaHours);
    this.el.rngTime.value = this.lighting.timeOfDay;
    this.el.clock.textContent = formatClock(this.lighting.timeOfDay);
    this._clearTimeChipSelection();
  }

  nudgeGodRays(delta) {
    const next = Math.max(0, Math.min(1.6, this.lighting.godRayStrength + delta));
    this.lighting.godRayStrength = next;
    this.lighting.godRaysEnabled = next > 0.01;
    this.el.rngRays.value = next;
    this.el.lblRays.textContent = `${Math.round(next * 100)}%`;
  }

  toggleAutoCycle() {
    this.lighting.autoCycle = !this.lighting.autoCycle;
    this.el.chkCycle.checked = this.lighting.autoCycle;
  }

  updateBudget() {
    const { choice, tier, options, profile, paused, limited, thermal, load, mobile } = this.power;
    this.root.querySelector('#heat-pause').hidden = !paused;
    this.root.querySelector('#power-limit').textContent = paused ? 'Paused' : `${profile.fps} FPS target`;
    const note = this.root.querySelector('#power-note');
    if (thermal) note.textContent = 'Heat protection is active.';
    else if (limited) note.textContent = 'Android power saving is on.';
    else if (load) note.textContent = 'Resolution reduced to keep motion smooth.';
    else if (profile.idle < profile.fps) note.textContent = `Drops to ${profile.idle} FPS when still to save power.`;
    else if (profile.post) note.textContent = 'Bloom and sun rays use more power.';
    else note.textContent = 'Adaptive resolution keeps movement smooth.';
    for (const chip of this.root.querySelectorAll('#tier-chips .chip')) {
      const selected = chip.dataset.tier === tier;
      chip.classList.toggle('selected', selected);
      chip.setAttribute('aria-pressed', String(selected));
      chip.disabled = paused;
    }
    const modes = this.root.querySelector('#quality-chips');
    if (this.renderedOptions !== options) {
      modes.innerHTML = Object.entries(options).map(([id, mode]) =>
        `<button class="chip" data-quality="${id}">${mode.label}${mobile ? ' · ' + mode.fps + ' FPS' : ''}</button>`).join('');
      this.renderedOptions = options;
    }
    this.root.querySelector('#ray-label').textContent = profile.post ? 'Volumetric God Rays' : 'Light shafts';
    this.el.chkBloom.disabled = !profile.post;
    this.el.chkBloom.checked = profile.post && this.lighting.bloomEnabled;
    for (const chip of this.root.querySelectorAll('#quality-chips .chip')) {
      chip.classList.toggle('selected', chip.dataset.quality === choice);
      chip.setAttribute('aria-pressed', String(chip.dataset.quality === choice));
      chip.disabled = paused;
    }
    for (const chip of this.root.querySelectorAll('#radius-chips .chip')) {
      chip.classList.toggle('selected', Number(chip.dataset.radius) === this.streamer.viewRadius);
      chip.disabled = limited || load > 0;
    }
  }

  updateSoundStatus(muted) {
    if (this.el.chkAudio) {
      this.el.chkAudio.checked = !muted;
    }
  }

  setGamepadStatus(connected, label) {
    this.el.controlsHint.classList.toggle('show-gamepad', connected);
    if (connected) {
      this.el.controlsHint.innerHTML = `
        <span class="xbox-pill">🎮 ${label || 'XBOX PAD'}</span>
        <span class="xb xb-n">LS</span> Walk &nbsp;•&nbsp;
        <span class="xb xb-n">RS</span> Look &nbsp;•&nbsp;
        <span class="xb xb-n">LB</span> Jog &nbsp;•&nbsp;
        <span class="xb xb-n">RB</span>/<span class="xb xb-n">D-Pad</span> Sky & Rays &nbsp;•&nbsp;
        <span class="xb xb-n">View</span> Atlas &nbsp;•&nbsp;
        <span class="xb xb-n">Menu</span> Options
      `;
    } else {
      this.el.controlsHint.innerHTML = `
        <kbd>WASD</kbd> Walk (Step Piano) &nbsp;•&nbsp;
        <kbd>Shift</kbd> Jog &nbsp;•&nbsp;
        Drag / Dbl-Click: Look &nbsp;•&nbsp;
        <kbd>Q</kbd><kbd>E</kbd> Turn &nbsp;•&nbsp;
        <kbd>M</kbd> Atlas
      `;
    }
  }

  toggleAtlas() {
    this.atlasOpen = !this.atlasOpen;
    this.el.atlasPanel.classList.toggle('hidden', !this.atlasOpen);
    this.el.btnAtlas.classList.toggle('active', this.atlasOpen);
    if (this.atlasOpen) this.drawAtlas();
  }

  updateLocation(chunkData, freshlyFormed = false) {
    if (!chunkData) return;
    const biome = BIOMES[chunkData.biomeId] || BIOMES.ABBEY_MEADOW;
    this.el.biomeDot.style.background = biome.mapColor;
    this.el.biomeDot.style.color = biome.mapColor;
    this.el.biomeName.textContent = biome.name;
    this.el.placeName.textContent = chunkData.placeName;
    this.el.coords.textContent = `Chunk (${chunkData.cx}, ${chunkData.cz})`;

    if (freshlyFormed) {
      this.el.memBadge.textContent = 'NEWLY FORMED & SAVED';
      this.el.memBadge.classList.add('fresh');
      clearTimeout(this._freshTimer);
      this._freshTimer = setTimeout(() => {
        this.el.memBadge.textContent = 'PERSISTED IN MEMORY';
        this.el.memBadge.classList.remove('fresh');
      }, 2400);
    } else {
      this.el.memBadge.textContent = 'STREAMED FROM MEMORY';
      this.el.memBadge.classList.remove('fresh');
    }
  }

  updateTelemetry(fps, drawCalls) {
    const rFps = Math.round(fps);
    this.el.fps.textContent = String(rFps);
    this.el.fps.className =
      'stat-value ' + (rFps >= 95 ? 'fps-high' : rFps >= 52 ? 'fps-good' : 'fps-mid');
    this.el.calls.textContent = String(drawCalls);
    this.el.active.textContent = String(this.streamer.activeChunks.size);
    this.el.remembered.textContent = String(this.store.getRememberedCount());
    this.el.atlasSeed.textContent = `Seed #${this.store.worldSeed}`;

    if (this.lighting.autoCycle) {
      this.el.rngTime.value = this.lighting.timeOfDay;
      this.el.clock.textContent = formatClock(this.lighting.timeOfDay);
    }

    if (this.atlasOpen) {
      this.drawAtlas();
    }
  }

  drawAtlas() {
    const canvas = this.el.atlasCanvas;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const chunks = this.store.getAllChunks();
    if (!chunks.length) return;

    const camChunk = this.streamer.worldToChunk(this.cameraRig.focus.x, this.cameraRig.focus.z);

    let minX = camChunk.cx - 3;
    let maxX = camChunk.cx + 3;
    let minZ = camChunk.cz - 3;
    let maxZ = camChunk.cz + 3;
    for (const c of chunks) {
      if (c.cx < minX) minX = c.cx;
      if (c.cx > maxX) maxX = c.cx;
      if (c.cz < minZ) minZ = c.cz;
      if (c.cz > maxZ) maxZ = c.cz;
    }

    const spanX = Math.max(7, maxX - minX + 3);
    const spanZ = Math.max(7, maxZ - minZ + 3);
    const cellSize = Math.floor(Math.min((w - 20) / spanX, (h - 20) / spanZ));
    const clampedCell = Math.max(10, Math.min(28, cellSize));

    const centerX = (minX + maxX) * 0.5;
    const centerZ = (minZ + maxZ) * 0.5;

    this._atlasCells = [];

    for (const c of chunks) {
      const biome = BIOMES[c.biomeId] || BIOMES.ABBEY_MEADOW;
      const px = Math.round(w * 0.5 + (c.cx - centerX - 0.5) * clampedCell);
      const py = Math.round(h * 0.5 + (c.cz - centerZ - 0.5) * clampedCell);
      const isActive = this.streamer.activeChunks.has(`${c.cx},${c.cz}`);

      ctx.fillStyle = biome.mapColor;
      ctx.globalAlpha = isActive ? 0.95 : 0.48;
      ctx.fillRect(px + 1, py + 1, clampedCell - 2, clampedCell - 2);
      ctx.globalAlpha = 1.0;

      if (isActive) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 1.5, py + 1.5, clampedCell - 3, clampedCell - 3);
      }

      if (c.cx === 0 && c.cz === 0) {
        ctx.fillStyle = '#fff5b8';
        ctx.fillRect(
          px + Math.floor(clampedCell / 2) - 2,
          py + Math.floor(clampedCell / 2) - 2,
          4,
          4
        );
      }

      this._atlasCells.push({ cx: c.cx, cz: c.cz, x: px, y: py, size: clampedCell });
    }

    const camPx = w * 0.5 + (this.cameraRig.focus.x / CHUNK_WORLD_SIZE - centerX - 0.5) * clampedCell;
    const camPy = h * 0.5 + (this.cameraRig.focus.z / CHUNK_WORLD_SIZE - centerZ - 0.5) * clampedCell;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(camPx, camPy, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ff6b9c';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}
