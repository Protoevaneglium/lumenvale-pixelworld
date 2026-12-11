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
  constructor(rootEl, { lighting, store, streamer, cameraRig, sound, onResetWorld }) {
    this.root = rootEl;
    this.lighting = lighting;
    this.store = store;
    this.streamer = streamer;
    this.cameraRig = cameraRig;
    this.sound = sound;
    this.onResetWorld = onResetWorld;

    this.studioOpen = false;
    this.atlasOpen = false;
    this.quality = 'ultra';
    this._atlasCells = [];
    this._timePresets = [6.3, 9.5, 17.6, 21.0];
    this._presetIdx = 1;

    this._renderDOM();
    this._bindEvents();
  }

  _renderDOM() {
    this.root.innerHTML = `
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
          <button class="hud-btn" id="btn-sound" title="Toggle World Sounds & Step Piano">🔊 Sound</button>
          <button class="hud-btn" id="btn-atlas" title="Toggle World Atlas (M)">🗺️ Atlas</button>
          <button class="hud-btn" id="btn-studio" title="Toggle Lighting & Performance Studio">☀️ Studio</button>
          <button class="hud-btn" id="btn-home" title="Return to Origin Abbey Commons">⛪ Origin</button>
        </div>

        <div class="hud-panel studio-panel hidden" id="studio-panel">
          <div class="studio-title">
            <span>LIGHTING & WORLD STUDIO</span>
            <span id="hud-clock">9:30 AM</span>
          </div>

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
              <span>Volumetric God Rays</span>
              <span id="lbl-rays">100%</span>
            </div>
            <input type="range" id="rng-rays" min="0" max="1.6" step="0.05" value="1.0" />
          </div>

          <label class="toggle-line">
            <span>Radiant Bloom</span>
            <input type="checkbox" id="chk-bloom" checked />
          </label>

          <div class="control-group">
            <div class="control-row">
              <span>World & Step Piano Volume</span>
              <span id="lbl-vol">72%</span>
            </div>
            <input type="range" id="rng-vol" min="0" max="1" step="0.02" value="0.72" />
          </div>

          <div class="control-group">
            <div class="control-row"><span>Performance Preset</span></div>
            <div class="chip-grid-3" id="quality-chips">
              <button class="chip selected" data-quality="ultra">Ultra</button>
              <button class="chip" data-quality="balanced">120Hz</button>
              <button class="chip" data-quality="lite">Cozy</button>
            </div>
          </div>

          <div class="control-group">
            <div class="control-row"><span>Stream Radius</span></div>
            <div class="chip-grid-3" id="radius-chips">
              <button class="chip" data-radius="1">3×3</button>
              <button class="chip selected" data-radius="2">5×5</button>
              <button class="chip" data-radius="3">7×7</button>
            </div>
          </div>

          <a
            class="hud-btn"
            id="btn-download-apk"
            href="https://github.com/Protoevaneglium/lumenvale-pixelworld/releases/latest/download/lumenvale-debug.apk"
            download="lumenvale-debug.apk"
            style="justify-content:center; text-decoration:none; margin-top:2px;"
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
          Click any formed place to glide there & stream it back from memory.
        </div>
        <div class="atlas-legend">
          <span class="legend-item"><span class="legend-swatch" style="background:#77dc6f"></span>Abbey</span>
          <span class="legend-item"><span class="legend-swatch" style="background:#4ac28a"></span>Lantern Woods</span>
          <span class="legend-item"><span class="legend-swatch" style="background:#69e8e2"></span>Neon Sanctum</span>
          <span class="legend-item"><span class="legend-swatch" style="background:#5ad1f5"></span>Crystal Springs</span>
        </div>
      </div>

      <div class="hud-panel controls-hint" id="controls-hint">
        <kbd>WASD</kbd> Walk (Step Piano) &nbsp;•&nbsp;
        <kbd>Shift</kbd> Jog &nbsp;•&nbsp;
        Drag / Dbl-Click: Look &nbsp;•&nbsp;
        <kbd>Q</kbd><kbd>E</kbd> Turn &nbsp;•&nbsp;
        <kbd>M</kbd> World Atlas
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
      rngVol: this.root.querySelector('#rng-vol'),
      lblVol: this.root.querySelector('#lbl-vol'),
      studioPanel: this.root.querySelector('#studio-panel'),
      atlasPanel: this.root.querySelector('#atlas-panel'),
      atlasCanvas: this.root.querySelector('#atlas-canvas'),
      atlasSeed: this.root.querySelector('#atlas-seed'),
      btnSound: this.root.querySelector('#btn-sound'),
      btnStudio: this.root.querySelector('#btn-studio'),
      btnAtlas: this.root.querySelector('#btn-atlas'),
      btnHome: this.root.querySelector('#btn-home'),
      btnReset: this.root.querySelector('#btn-reset-world'),
      btnDownloadApk: this.root.querySelector('#btn-download-apk'),
      controlsHint: this.root.querySelector('#controls-hint'),
    };

    // Hide APK download button when already running inside the installed Android APK WebView
    if (window.location.port === '41739' && this.el.btnDownloadApk) {
      this.el.btnDownloadApk.style.display = 'none';
    }
  }

  _bindEvents() {
    this.el.btnSound.addEventListener('click', () => {
      if (this.sound) this.sound.toggleMute();
    });

    this.el.btnStudio.addEventListener('click', () => this.toggleStudio());

    this.el.btnAtlas.addEventListener('click', () => this.toggleAtlas());

    this.el.btnHome.addEventListener('click', () => {
      this.cameraRig.glideTo(18, 23.5);
    });

    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key.toLowerCase() === 'm') {
        this.toggleAtlas();
      }
    });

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

    this.el.rngVol.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      this.el.lblVol.textContent = `${Math.round(v * 100)}%`;
      if (this.sound) {
        this.sound.unlock();
        this.sound.setVolume(v);
        if (v > 0 && this.sound.muted) this.sound.setMuted(false);
      }
    });

    this.root.querySelectorAll('#quality-chips .chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.root.querySelectorAll('#quality-chips .chip').forEach((c) => c.classList.remove('selected'));
        btn.classList.add('selected');
        this.lighting.setQuality(btn.dataset.quality);
      });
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

    // Click any remembered chunk on the Atlas canvas to glide right back to it!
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

  _clearTimeChipSelection() {
    this.root.querySelectorAll('[data-time]').forEach((c) => c.classList.remove('selected'));
  }

  toggleStudio() {
    this.studioOpen = !this.studioOpen;
    this.el.studioPanel.classList.toggle('hidden', !this.studioOpen);
    this.el.btnStudio.classList.toggle('active', this.studioOpen);
  }

  closeOverlays() {
    let closed = false;
    if (this.studioOpen) {
      this.toggleStudio();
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

  updateSoundStatus(muted) {
    if (!this.el.btnSound) return;
    this.el.btnSound.textContent = muted ? '🔇 Muted' : '🔊 Sound';
    this.el.btnSound.classList.toggle('active', !muted);
  }

  setGamepadStatus(connected, label) {
    this.el.controlsHint.classList.toggle('show-gamepad', connected);
    if (connected) {
      this.el.controlsHint.innerHTML = `
        <span class="xbox-pill">🎮 ${label || 'XBOX PAD'}</span>
        <span class="xb xb-n">LS</span> Walk &nbsp;•&nbsp;
        <span class="xb xb-n">RS</span> Look &nbsp;•&nbsp;
        <span class="xb xb-n">LB</span> Jog &nbsp;•&nbsp;
        <span class="xb xb-a">A</span> Sound &nbsp;•&nbsp;
        <span class="xb xb-n">RB</span>/<span class="xb xb-n">D-Pad</span> Sky & Rays &nbsp;•&nbsp;
        <span class="xb xb-x">X</span> Sun Cycle &nbsp;•&nbsp;
        <span class="xb xb-y">Y</span> Origin &nbsp;•&nbsp;
        <span class="xb xb-n">View</span> Atlas &nbsp;•&nbsp;
        <span class="xb xb-n">Menu</span> Studio
      `;
    } else {
      this.el.controlsHint.innerHTML = `
        <kbd>WASD</kbd> Walk (Step Piano) &nbsp;•&nbsp;
        <kbd>Shift</kbd> Jog &nbsp;•&nbsp;
        Drag / Dbl-Click: Look &nbsp;•&nbsp;
        <kbd>Q</kbd><kbd>E</kbd> Turn &nbsp;•&nbsp;
        <kbd>M</kbd> World Atlas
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

    // Subtle pixel grid backdrop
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

    // Auto-fit bounds nicely around discovered chunks & camera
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

      // Tiny gold marker for Origin Abbey (0,0)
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

    // Draw live Camera Focus Star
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
