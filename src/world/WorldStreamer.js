import { CHUNK_WORLD_SIZE, CHUNK_SEGMENTS, CHUNK_GRID, WATER_LEVEL } from './ChunkGenerator.js';
import { chunkKey } from './WorldStore.js';

// Streams chunks smoothly around the camera focus point.
// - Checks WorldStore first: if a place was ever formed before, it pulls it
//   straight from permanent memory so it is 100% identical forever.
// - If never visited, procedurally generates it once and commits it to WorldStore.
// - Unloads far GPU meshes cleanly so FPS stays locked at 60–120 FPS while
//   keeping every formed place remembered forever.

export class WorldStreamer {
  constructor(scene, worldStore, chunkGenerator, chunkBuilder) {
    this.scene = scene;
    this.store = worldStore;
    this.generator = chunkGenerator;
    this.builder = chunkBuilder;

    this.activeChunks = new Map(); // key -> builtChunk
    this.viewRadius = 2; // 5x5 chunks = 160x160 world units active simultaneously
    this.currentCenter = { cx: null, cz: null };
    this.pendingQueue = [];
    this.pendingSet = new Set();
    this.lastEvent = null;
    this.onLocationChange = null;
  }

  setViewRadius(r) {
    this.viewRadius = Math.max(1, Math.min(4, r));
    this.currentCenter.cx = null; // trigger refresh
  }

  worldToChunk(x, z) {
    return {
      cx: Math.floor(x / CHUNK_WORLD_SIZE),
      cz: Math.floor(z / CHUNK_WORLD_SIZE),
    };
  }

  update(focusX, focusZ, elapsed, maxBuildsPerFrame = 2) {
    const { cx, cz } = this.worldToChunk(focusX, focusZ);

    if (cx !== this.currentCenter.cx || cz !== this.currentCenter.cz) {
      this.currentCenter.cx = cx;
      this.currentCenter.cz = cz;
      this._reconcileWindow(cx, cz);

      const currentChunk = this.store.get(cx, cz);
      if (currentChunk && this.onLocationChange) {
        this.onLocationChange(currentChunk);
      }
    }

    // Stream in up to maxBuildsPerFrame queued chunks (keeps frame times silky smooth!)
    let built = 0;
    while (this.pendingQueue.length > 0 && built < maxBuildsPerFrame) {
      const target = this.pendingQueue.shift();
      const key = chunkKey(target.cx, target.cz);
      this.pendingSet.delete(key);

      if (this.activeChunks.has(key)) continue;
      // Skip if camera already moved out of range
      if (
        Math.abs(target.cx - this.currentCenter.cx) > this.viewRadius ||
        Math.abs(target.cz - this.currentCenter.cz) > this.viewRadius
      ) {
        continue;
      }

      let chunkData = this.store.get(target.cx, target.cz);
      let freshlyFormed = false;
      if (!chunkData) {
        chunkData = this.generator.generate(target.cx, target.cz);
        this.store.save(chunkData);
        freshlyFormed = true;
      }

      const builtChunk = this.builder.buildChunk(chunkData);
      this.scene.add(builtChunk.group);
      this.activeChunks.set(key, builtChunk);
      built++;

      if (target.cx === this.currentCenter.cx && target.cz === this.currentCenter.cz && this.onLocationChange) {
        this.onLocationChange(chunkData, freshlyFormed);
      }
    }

    // Animate windmills, waterwheels, lighthouse beams, crystals, holograms & chimney smoke!
    for (const chunk of this.activeChunks.values()) {
      for (const a of chunk.animables) {
        if (a.kind === 'holo') {
          a.obj.position.y = a.baseY + Math.sin(elapsed * 2.1 + a.phase) * 0.16;
          a.obj.rotation.y = Math.sin(elapsed * 0.8 + a.phase) * 0.25;
        } else if (a.kind === 'crystal') {
          a.obj.position.y = a.baseY + Math.sin(elapsed * 2.4 + a.phase) * 0.22;
          a.obj.rotation.y = elapsed * 1.15 + a.phase;
        } else if (a.kind === 'spinFloat') {
          a.obj.position.y = a.baseY + Math.sin(elapsed * 1.8 + a.phase) * 0.14;
          a.obj.rotation.z = elapsed * 0.9 + a.phase;
        } else if (a.kind === 'spinZ') {
          a.obj.rotation.z = -elapsed * (a.speed || 0.7) + a.phase;
        } else if (a.kind === 'spinY') {
          a.obj.rotation.y = elapsed * (a.speed || 0.85) + a.phase;
        } else if (a.kind === 'spinX') {
          a.obj.rotation.x = elapsed * (a.speed || 1.0) + a.phase;
        } else if (a.kind === 'smoke') {
          const cycle = (elapsed * 0.42 + a.phase * 0.3) % 1.0;
          a.obj.position.y = a.baseY + cycle * 2.1;
          const sc = 0.45 + cycle * 0.95;
          a.obj.scale.set(sc, sc, sc);
          a.obj.position.x = (a.baseX !== undefined ? a.baseX : 1.15) + Math.sin(elapsed * 1.4 + a.phase) * 0.22 * cycle;
        }
      }
    }
  }

  _reconcileWindow(centerX, centerZ) {
    const needed = [];
    for (let dz = -this.viewRadius; dz <= this.viewRadius; dz++) {
      for (let dx = -this.viewRadius; dx <= this.viewRadius; dx++) {
        const cx = centerX + dx;
        const cz = centerZ + dz;
        const key = chunkKey(cx, cz);
        if (!this.activeChunks.has(key) && !this.pendingSet.has(key)) {
          needed.push({ cx, cz, distSq: dx * dx + dz * dz });
        }
      }
    }
    // Load closest chunks first!
    needed.sort((a, b) => a.distSq - b.distSq);
    for (const item of needed) {
      this.pendingQueue.push(item);
      this.pendingSet.add(chunkKey(item.cx, item.cz));
    }

    // Unload distant GPU chunks (keep 1 chunk hysteresis buffer to avoid thrashing)
    const unloadDist = this.viewRadius + 1;
    for (const [key, chunk] of this.activeChunks.entries()) {
      if (
        Math.abs(chunk.cx - centerX) > unloadDist ||
        Math.abs(chunk.cz - centerZ) > unloadDist
      ) {
        this.scene.remove(chunk.group);
        chunk.dispose();
        this.activeChunks.delete(key);
      }
    }
  }

  getAllActiveLightAnchors() {
    const out = [];
    for (const chunk of this.activeChunks.values()) {
      for (const a of chunk.lightAnchors) out.push(a);
    }
    return out;
  }

  getAllActiveShafts() {
    const out = [];
    for (const chunk of this.activeChunks.values()) {
      for (const s of chunk.shaftMeshes) out.push(s);
    }
    return out;
  }

  // Bilinearly sample smooth sculpted terrain elevation at any world (x, z)
  _sampleRawHeightAndPath(worldX, worldZ) {
    const { cx, cz } = this.worldToChunk(worldX, worldZ);
    const chunk = this.store.get(cx, cz);
    if (!chunk || !chunk.heights) {
      return { h: 1.8, pathW: 0, slope: 0, biomeId: 'ABBEY_MEADOW' };
    }
    const lx = worldX - cx * CHUNK_WORLD_SIZE;
    const lz = worldZ - cz * CHUNK_WORLD_SIZE;
    const fx = Math.max(0, Math.min(CHUNK_SEGMENTS - 0.001, (lx / CHUNK_WORLD_SIZE) * CHUNK_SEGMENTS));
    const fz = Math.max(0, Math.min(CHUNK_SEGMENTS - 0.001, (lz / CHUNK_WORLD_SIZE) * CHUNK_SEGMENTS));
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const tx = fx - x0;
    const tz = fz - z0;

    const i00 = z0 * CHUNK_GRID + x0;
    const i10 = i00 + 1;
    const i01 = (z0 + 1) * CHUNK_GRID + x0;
    const i11 = i01 + 1;

    const h00 = chunk.heights[i00];
    const h10 = chunk.heights[i10];
    const h01 = chunk.heights[i01];
    const h11 = chunk.heights[i11];
    const h = (h00 + (h10 - h00) * tx) * (1 - tz) + (h01 + (h11 - h01) * tx) * tz;

    const p00 = chunk.pathMask ? chunk.pathMask[i00] : 0;
    const p10 = chunk.pathMask ? chunk.pathMask[i10] : 0;
    const p01 = chunk.pathMask ? chunk.pathMask[i01] : 0;
    const p11 = chunk.pathMask ? chunk.pathMask[i11] : 0;
    const pathW = (p00 + (p10 - p00) * tx) * (1 - tz) + (p01 + (p11 - p01) * tx) * tz;

    const cellStep = CHUNK_WORLD_SIZE / CHUNK_SEGMENTS;
    const slope = Math.hypot((h10 - h00) / cellStep, (h01 - h00) / cellStep);

    return { h, pathW, slope, biomeId: chunk.biomeId || 'ABBEY_MEADOW' };
  }

  sampleElevationAt(worldX, worldZ) {
    const { h } = this._sampleRawHeightAndPath(worldX, worldZ);
    // Let player wade ankle-deep in sparkling water without submerging eye level
    return Math.max(WATER_LEVEL + 0.1, h);
  }

  // Classify surface underfoot for distinct footstep SFX: 'water' | 'dirt' | 'grass'
  sampleSurfaceAt(worldX, worldZ) {
    const { h, pathW, slope, biomeId } = this._sampleRawHeightAndPath(worldX, worldZ);
    if (h <= WATER_LEVEL + 0.16) return { surface: 'water', h, biomeId };
    if (pathW >= 0.32 || h <= WATER_LEVEL + 0.56 || slope >= 0.34) {
      return { surface: 'dirt', h, biomeId };
    }
    return { surface: 'grass', h, biomeId };
  }

  clearAllMeshes() {
    for (const chunk of this.activeChunks.values()) {
      this.scene.remove(chunk.group);
      chunk.dispose();
    }
    this.activeChunks.clear();
    this.pendingQueue.length = 0;
    this.pendingSet.clear();
    this.currentCenter = { cx: null, cz: null };
  }
}
