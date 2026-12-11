// Permanent World Memory: In-Memory Map + IndexedDB Persistence (Schema v2: Octopath x Mario Sculpted World)
// Once any chunk/place is procedurally formed, it is stored here forever
// and streamed back identically whenever the player returns.

const DB_NAME = 'LumenvalePixelWorldDB';
const DB_VERSION = 3; // Upgraded cleanly for v3 dramatic mountains/valleys/rivers & expanded asset variety
const STORE_CHUNKS = 'chunks';
const STORE_META = 'meta';
export const CHUNK_SCHEMA_VERSION = 3;

export function chunkKey(cx, cz) {
  return `${cx},${cz}`;
}

export class WorldStore {
  constructor() {
    this.db = null;
    this.memory = new Map(); // key -> ChunkData
    this.worldSeed = 7772026;
    this.listeners = new Set();
    this._idbAvailable = typeof indexedDB !== 'undefined';
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _notify() {
    for (const fn of this.listeners) fn(this);
  }

  async init() {
    if (!this._idbAvailable) return;

    try {
      this.db = await new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          // Recreate chunks store cleanly when schema upgrades from v1 voxel to v2 sculpted HD-2D
          if (db.objectStoreNames.contains(STORE_CHUNKS)) {
            db.deleteObjectStore(STORE_CHUNKS);
          }
          db.createObjectStore(STORE_CHUNKS, { keyPath: 'key' });
          if (!db.objectStoreNames.contains(STORE_META)) {
            db.createObjectStore(STORE_META, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });

      const meta = await this._idbGet(STORE_META, 'world');
      if (meta && typeof meta.seed === 'number') {
        this.worldSeed = meta.seed;
      } else {
        await this._idbPut(STORE_META, {
          id: 'world',
          seed: this.worldSeed,
          createdAt: Date.now(),
        });
      }

      const allChunks = await this._idbGetAll(STORE_CHUNKS);
      for (const chunk of allChunks) {
        if (chunk.v === CHUNK_SCHEMA_VERSION) {
          this.memory.set(chunk.key, chunk);
        }
      }
      this._notify();
    } catch (err) {
      console.warn('[WorldStore] IndexedDB unavailable, using in-memory persistence only:', err);
      this.db = null;
    }
  }

  has(cx, cz) {
    return this.memory.has(chunkKey(cx, cz));
  }

  get(cx, cz) {
    return this.memory.get(chunkKey(cx, cz)) || null;
  }

  save(chunkData) {
    const key = chunkKey(chunkData.cx, chunkData.cz);
    chunkData.key = key;
    chunkData.v = CHUNK_SCHEMA_VERSION;
    this.memory.set(key, chunkData);

    if (this.db) {
      this._idbPut(STORE_CHUNKS, chunkData).catch((err) => {
        console.warn('[WorldStore] Failed persisting chunk', key, err);
      });
    }
    this._notify();
    return chunkData;
  }

  getRememberedCount() {
    return this.memory.size;
  }

  getAllChunks() {
    return Array.from(this.memory.values());
  }

  async resetWorld(newSeed = Math.floor(Math.random() * 8999999) + 1000000) {
    this.memory.clear();
    this.worldSeed = newSeed;

    if (this.db) {
      await new Promise((resolve, reject) => {
        const tx = this.db.transaction([STORE_CHUNKS, STORE_META], 'readwrite');
        tx.objectStore(STORE_CHUNKS).clear();
        tx.objectStore(STORE_META).put({
          id: 'world',
          seed: this.worldSeed,
          createdAt: Date.now(),
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
    this._notify();
  }

  _idbGet(storeName, key) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  _idbGetAll(storeName) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  _idbPut(storeName, value) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}
