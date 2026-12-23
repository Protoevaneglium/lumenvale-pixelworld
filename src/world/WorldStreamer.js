import { CHUNK_WORLD_SIZE, WATER_LEVEL } from './ChunkGenerator.js';
import { sampleGrid } from './SitePlan.js';
import { chunkKey } from './WorldStore.js';

// Streams chunks smoothly around the camera focus point.
// - Checks WorldStore first: if a place was ever formed before, it pulls it
//   straight from permanent memory so it is 100% identical forever.
// - If never visited, procedurally generates it once and commits it to WorldStore.
// - Drop distant meshes without losing their saved terrain.

export class WorldStreamer {
  constructor(scene, worldStore, chunkGenerator, chunkBuilder) {
    this.scene = scene;
    this.store = worldStore;
    this.generator = chunkGenerator;
    this.builder = chunkBuilder;

    this.activeChunks = new Map(); // key -> builtChunk
    this.viewRadius = 2;
    this.currentCenter = { cx: null, cz: null };
    this.pendingQueue = [];
    this.lightAnchors = [];
    this.shafts = [];
    this.lastEvent = null;
    this.onLocationChange = null;
  }

  setViewRadius(r) {
    const radius = Math.max(1, Math.min(4, r));
    if (radius === this.viewRadius) return;
    this.viewRadius = radius;
    this.currentCenter.cx = null; // trigger refresh
  }

  worldToChunk(x, z) {
    return {
      cx: Math.floor(x / CHUNK_WORLD_SIZE),
      cz: Math.floor(z / CHUNK_WORLD_SIZE),
    };
  }

  update(focusX, focusZ, elapsed, maxBuildsPerFrame = 2, yaw = 0) {
    const { cx, cz } = this.worldToChunk(focusX, focusZ);

    const moved = cx !== this.currentCenter.cx || cz !== this.currentCenter.cz;
    if (moved) {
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

      const builtChunk = this.builder.buildChunk(chunkData, this.generator);
      this.scene.add(builtChunk.group);
      this.activeChunks.set(key, builtChunk);
      built++;

      if (target.cx === this.currentCenter.cx && target.cz === this.currentCenter.cz && this.onLocationChange) {
        this.onLocationChange(chunkData, freshlyFormed);
      }
    }

    // Light and shaft references only change as chunks enter or leave.
    if (moved || built) {
      this.lightAnchors.length = this.shafts.length = 0;
      for (const chunk of this.activeChunks.values()) {
        if (chunk.lightAnchors) this.lightAnchors.push(...chunk.lightAnchors);
        if (chunk.shaftMeshes) this.shafts.push(...chunk.shaftMeshes);
      }
    }
    // Animate windmills, waterwheels, lighthouse beams, crystals, holograms & chimney smoke!
    for (const chunk of this.activeChunks.values()) {
      if (chunk.details?.length && (chunk.lastX !== focusX || chunk.lastZ !== focusZ)) {
        chunk.lastX = focusX;
        chunk.lastZ = focusZ;
        for (const item of chunk.details) {
          const pos = item.matrixWorld.elements;
          const distanceSq = (pos[12] - focusX) ** 2 + (pos[14] - focusZ) ** 2;
          item.visible = distanceSq < 32 * 32;
        }
      }
      chunk.animatePopulation?.(elapsed, yaw);
      for (const a of chunk.animables) {
        if (a.kind === 'island') {
          a.obj.position.y = a.baseY + Math.sin(elapsed * 0.31 + a.phase) * 0.54;
          a.obj.rotation.y = 0.26 * Math.sin(elapsed * 0.12 + a.phase);
        } else if (a.kind === 'holo') {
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
    this.pendingQueue.length = 0;
    const needed = [];
    for (let dz = -this.viewRadius; dz <= this.viewRadius; dz++) {
      for (let dx = -this.viewRadius; dx <= this.viewRadius; dx++) {
        const cx = centerX + dx;
        const cz = centerZ + dz;
        const key = chunkKey(cx, cz);
        if (!this.activeChunks.has(key)) {
          needed.push({ cx, cz, distSq: dx * dx + dz * dz });
        }
      }
    }
    // Load closest chunks first!
    needed.sort((a, b) => a.distSq - b.distSq);
    for (const item of needed) {
      this.pendingQueue.push(item);
    }

    // A 3x3 budget must also hold after moving or reducing the radius.
    const unloadDist = this.viewRadius === 1 ? 1 : this.viewRadius + 1;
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
    return this.lightAnchors;
  }

  getAllActiveShafts() {
    return this.shafts;
  }

  // Match the terrain triangles used for foliage and walkers.
  _sampleRawHeightAndPath(worldX, worldZ) {
    const { cx, cz } = this.worldToChunk(worldX, worldZ);
    const chunk = this.store.get(cx, cz);
    if (!chunk || !chunk.heights) {
      return { h: 1.8, pathW: 0, slope: 0, biomeId: 'ABBEY_MEADOW' };
    }
    const lx = worldX - cx * CHUNK_WORLD_SIZE;
    const lz = worldZ - cz * CHUNK_WORLD_SIZE;
    const h = sampleGrid(chunk.heights, lx, lz);
    const pathMask = this.activeChunks.get(chunkKey(cx, cz))?.pathMask || chunk.pathMask;
    const pathW = pathMask ? sampleGrid(pathMask, lx, lz) : 0;
    const slope = Math.hypot(
      sampleGrid(chunk.heights, lx + 1, lz) - sampleGrid(chunk.heights, lx - 1, lz),
      sampleGrid(chunk.heights, lx, lz + 1) - sampleGrid(chunk.heights, lx, lz - 1)
    ) * 0.5;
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
    this.lightAnchors.length = this.shafts.length = 0;
    this.pendingQueue.length = 0;
    this.currentCenter = { cx: null, cz: null };
  }
}
