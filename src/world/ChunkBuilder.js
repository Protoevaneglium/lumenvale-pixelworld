import * as THREE from 'three';
import { BIOMES } from './Biomes.js';
import {
  CHUNK_SEGMENTS,
  CHUNK_GRID,
  CHUNK_WORLD_SIZE,
  WATER_LEVEL,
} from './ChunkGenerator.js';

function createCrossedSpriteGeometry(width = 1.0, height = 1.0) {
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];

  const pushCard = (angle) => {
    const base = pos.length / 3;
    const hw = width * 0.5;
    const c = Math.cos(angle) * hw;
    const s = Math.sin(angle) * hw;
    pos.push(-c, 0, -s, c, 0, s, c, height, s, -c, height, -s);
    // Upward-biased soft normals so HD-2D sprites catch warm golden sun beautifully without harsh dark backsides!
    for (let i = 0; i < 4; i++) norm.push(0, 0.88, 0.45);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  // Three softly crossed cards (0°, 60°, 120°) make trees & bushes look lush and full from every orbit angle!
  pushCard(0);
  pushCard(Math.PI / 3);
  pushCard((Math.PI * 2) / 3);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

function createCrossedTwoCardGeometry(width = 1.0, height = 1.0) {
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  const c = Math.SQRT1_2 * width * 0.5;
  const push = (x0, z0, x1, z1) => {
    const base = pos.length / 3;
    pos.push(x0, 0, z0, x1, 0, z1, x1, height, z1, x0, height, z0);
    for (let i = 0; i < 4; i++) norm.push(0, 0.92, 0.38);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  push(-c, -c, c, c);
  push(-c, c, c, -c);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

// Smooth slope + path + shoreline splat shader on top of MeshStandardMaterial
// Gives full Three.js PBR shadows, bump maps, point lights & fog with ZERO blocky seams!
function createOctopathTerrainMaterial(topPair, cliffPair, pathPair, isCyber = false) {
  const mat = new THREE.MeshStandardMaterial({
    map: topPair.map,
    bumpMap: topPair.bumpMap,
    bumpScale: 0.14,
    roughness: isCyber ? 0.52 : 0.88,
    metalness: isCyber ? 0.12 : 0.02,
  });

  mat.customProgramCacheKey = () => 'octopath-mario-terrain-v2';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCliffMap = { value: cliffPair.map };
    shader.uniforms.uPathMap = { value: pathPair.map };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aBlend;
        varying vec2 vBlend;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBlend = aBlend;
        vec4 oWorldPos = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = oWorldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uCliffMap;
        uniform sampler2D uPathMap;
        varying vec2 vBlend;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;`
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          vec2 tUv = vWorldPos.xz * 0.24;
          vec2 cUv = vec2((vWorldPos.x + vWorldPos.z) * 0.22, vWorldPos.y * 0.34);
          vec4 grassCol = texture2D(map, tUv);
          vec4 cliffCol = texture2D(uCliffMap, cUv);
          vec4 pathCol  = texture2D(uPathMap, tUv * 1.15);

          float slope = 1.0 - clamp(vWorldNormal.y, 0.0, 1.0);
          float cliffW = smoothstep(0.11, 0.34, slope);

          // Warm sandy storybook riverbed & shore transition
          float shoreW = clamp(vBlend.y, 0.0, 1.0);
          vec3 warmSand = vec3(0.95, 0.86, 0.64) * (0.88 + 0.12 * pathCol.r);

          vec3 col = mix(grassCol.rgb, pathCol.rgb, clamp(vBlend.x, 0.0, 1.0));
          col = mix(col, warmSand, shoreW * (1.0 - cliffW * 0.55));
          col = mix(col, cliffCol.rgb, cliffW);

          // Soft painterly elevation tint (subtle sunlit crests & cool valley depth)
          float elevTint = clamp(0.88 + vWorldPos.y * 0.032, 0.80, 1.09);
          diffuseColor *= vec4(col * elevTint, 1.0);
        #endif`
      );
  };
  return mat;
}

export class ChunkBuilder {
  constructor(textures) {
    this.tex = textures;
    this._initSharedAssets();
  }

  _initSharedAssets() {
    const t = this.tex;

    // 4 Biome Terrain Splatted PBR Materials
    this.terrainMats = {
      ABBEY_MEADOW: createOctopathTerrainMaterial(t.grassMeadow, t.cliffMeadow, t.cobblePath, false),
      LANTERN_WOODS: createOctopathTerrainMaterial(t.grassWoods, t.cliffWoods, t.cobblePath, false),
      NEON_SANCTUM: createOctopathTerrainMaterial(t.cyberPlaza, t.cliffCyber, t.cyberPlaza, true),
      CRYSTAL_HARBOR: createOctopathTerrainMaterial(t.grassHarbor, t.cliffMeadow, t.cobblePath, false),
    };

    // Shimmering HD-2D Crystal Water Material (UVs animated every frame!)
    this.waterMat = new THREE.MeshStandardMaterial({
      map: t.water.map,
      bumpMap: t.water.bumpMap,
      bumpScale: 0.08,
      roughness: 0.12,
      metalness: 0.18,
      transparent: true,
      opacity: 0.82,
      emissive: new THREE.Color('#27b3e0'),
      emissiveIntensity: 0.22,
    });
    t.water.map.repeat.set(6, 6);
    t.water.bumpMap.repeat.set(6, 6);

    // Rich Bump-Mapped Architecture Materials
    this.mats = {
      abbeyStone: new THREE.MeshStandardMaterial({
        map: t.abbeyStone.map,
        bumpMap: t.abbeyStone.bumpMap,
        bumpScale: 0.16,
        roughness: 0.78,
        metalness: 0.04,
      }),
      stainedGlass: new THREE.MeshStandardMaterial({
        map: t.stainedGlass,
        emissiveMap: t.stainedGlass,
        emissive: new THREE.Color('#fff3cc'),
        emissiveIntensity: 1.65,
        roughness: 0.18,
      }),
      cottageWall: new THREE.MeshStandardMaterial({
        map: t.cottageWall.map,
        bumpMap: t.cottageWall.bumpMap,
        bumpScale: 0.14,
        roughness: 0.82,
      }),
      roofPink: new THREE.MeshStandardMaterial({
        map: t.roofPink.map,
        bumpMap: t.roofPink.bumpMap,
        bumpScale: 0.18,
        roughness: 0.62,
      }),
      roofBlue: new THREE.MeshStandardMaterial({
        map: t.roofBlue.map,
        bumpMap: t.roofBlue.bumpMap,
        bumpScale: 0.18,
        roughness: 0.62,
      }),
      roofGold: new THREE.MeshStandardMaterial({
        map: t.roofGold.map,
        bumpMap: t.roofGold.bumpMap,
        bumpScale: 0.18,
        roughness: 0.52,
        metalness: 0.15,
      }),
      roofMint: new THREE.MeshStandardMaterial({
        map: t.roofMint.map,
        bumpMap: t.roofMint.bumpMap,
        bumpScale: 0.18,
        roughness: 0.62,
      }),
      cyberTower: new THREE.MeshStandardMaterial({
        map: t.cyberTower.map,
        bumpMap: t.cyberTower.bumpMap,
        bumpScale: 0.15,
        roughness: 0.34,
        metalness: 0.22,
        emissive: new THREE.Color('#6af5ee'),
        emissiveIntensity: 0.14,
      }),
      timber: new THREE.MeshStandardMaterial({
        map: t.bark,
        color: '#b8845a',
        roughness: 0.84,
      }),
      creamTrim: new THREE.MeshStandardMaterial({
        color: '#fff6e3',
        roughness: 0.75,
      }),
      awningCoral: new THREE.MeshStandardMaterial({
        color: '#ff7096',
        roughness: 0.7,
      }),
      goldMetal: new THREE.MeshStandardMaterial({
        color: '#ffd966',
        roughness: 0.24,
        metalness: 0.78,
        emissive: '#ffbe3d',
        emissiveIntensity: 0.34,
      }),
      darkIron: new THREE.MeshStandardMaterial({
        color: '#2c3445',
        roughness: 0.45,
        metalness: 0.62,
      }),
      warmDoor: new THREE.MeshStandardMaterial({
        color: '#8f522e',
        roughness: 0.78,
      }),
      neonCyan: new THREE.MeshStandardMaterial({
        color: '#8cfcf5',
        emissive: '#3ef5e8',
        emissiveIntensity: 2.1,
        roughness: 0.2,
      }),
      neonGold: new THREE.MeshStandardMaterial({
        color: '#fff2b0',
        emissive: '#ffd257',
        emissiveIntensity: 2.2,
        roughness: 0.2,
      }),
      neonPink: new THREE.MeshStandardMaterial({
        color: '#ffb5d9',
        emissive: '#ff69b4',
        emissiveIntensity: 1.9,
        roughness: 0.2,
      }),
      lanternGlow: new THREE.MeshStandardMaterial({
        color: '#fff9db',
        emissive: '#ffcf66',
        emissiveIntensity: 2.8,
        roughness: 0.1,
      }),
      crystalMat: new THREE.MeshStandardMaterial({
        color: '#9efff9',
        emissive: '#47f0e6',
        emissiveIntensity: 1.95,
        roughness: 0.12,
        metalness: 0.2,
      }),
      smokePuff: new THREE.MeshStandardMaterial({
        color: '#fffdf7',
        roughness: 1.0,
        transparent: true,
        opacity: 0.74,
      }),
      lilyPad: new THREE.MeshStandardMaterial({
        color: '#52cc69',
        roughness: 0.72,
      }),
      lotusPink: new THREE.MeshStandardMaterial({
        color: '#ff9ec2',
        emissive: '#ff70a6',
        emissiveIntensity: 0.48,
        roughness: 0.45,
      }),

      // HD-2D Painterly Tree Sprite Materials (with matching alphaTest depth materials for leafy shadows!)
      treeOak: this._makeSpriteMat(t.treeOak),
      treeSakura: this._makeSpriteMat(t.treeSakura),
      treeGold: this._makeSpriteMat(t.treeGold, '#ffbe3d', 0.1),
      treeTeal: this._makeSpriteMat(t.treeTeal),

      // Cute Mario-style rounded bushes
      bushMeadow: this._makeSpriteMat(t.bushMeadow),
      bushSakura: this._makeSpriteMat(t.bushSakura),

      // 2.5D Pixel Flowers & Grass Tufts
      flowerRed: this._makeSpriteMat(t.flowerRed),
      flowerGold: this._makeSpriteMat(t.flowerGold, '#ffd54f', 0.22),
      flowerCyan: this._makeSpriteMat(t.flowerCyan, '#53f3e6', 0.42),
      flowerPink: this._makeSpriteMat(t.flowerPink),
      grassTuft: this._makeSpriteMat(t.grassTuft),

      // Holographic pixel emblems
      holoCross: this._makeHoloMat(t.holoCross),
      holoSun: this._makeHoloMat(t.holoSun),
      holoHeart: this._makeHoloMat(t.holoHeart),
      holoStar: this._makeHoloMat(t.holoStar),

      // 3D Spatial Volumetric Light Shafts
      lightShaftWarm: new THREE.MeshBasicMaterial({
        map: t.godRayBeam,
        color: '#ffe8a8',
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      lightShaftCyan: new THREE.MeshBasicMaterial({
        map: t.godRayBeam,
        color: '#7efcf5',
        transparent: true,
        opacity: 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    };

    // Custom depth materials so HD-2D painterly trees cast authentic leafy silhouettes!
    this.treeDepthMats = {
      oak: new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: t.treeOak, alphaTest: 0.45 }),
      sakura: new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: t.treeSakura, alphaTest: 0.45 }),
      gold: new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: t.treeGold, alphaTest: 0.45 }),
      teal: new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: t.treeTeal, alphaTest: 0.45 }),
    };

    // Shared curved/storybook geometries (zero boxy Minecraft aesthetic!)
    this.geoms = {
      unitBox: new THREE.BoxGeometry(1, 1, 1),
      treeCard: createCrossedSpriteGeometry(4.6, 5.1),
      bushCard: createCrossedTwoCardGeometry(1.85, 1.55),
      flowerCard: createCrossedTwoCardGeometry(0.95, 0.95),
      waterPlane: new THREE.PlaneGeometry(CHUNK_WORLD_SIZE, CHUNK_WORLD_SIZE, 1, 1),
      crystal: new THREE.OctahedronGeometry(0.68, 0),
      octPillar: new THREE.CylinderGeometry(0.24, 0.28, 3.0, 10),
      towerBody: new THREE.CylinderGeometry(1.15, 1.55, 5.2, 8),
      towerTop: new THREE.CylinderGeometry(0.85, 1.15, 3.2, 8),
      spireRoof: new THREE.ConeGeometry(1.65, 2.7, 8),
      cottageDome: new THREE.ConeGeometry(2.55, 2.35, 4),
      gazeboDome: new THREE.SphereGeometry(2.2, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
      daisCylinder: new THREE.CylinderGeometry(2.3, 2.6, 0.55, 12),
      archTorus: new THREE.TorusGeometry(2.35, 0.36, 10, 24, Math.PI),
      archNeonRing: new THREE.TorusGeometry(2.05, 0.09, 8, 24, Math.PI),
      haloRing: new THREE.TorusGeometry(1.7, 0.1, 8, 28),
      lampPole: new THREE.CylinderGeometry(0.08, 0.14, 3.3, 8),
      lanternBulb: new THREE.OctahedronGeometry(0.32, 1),
      holoPlane: new THREE.PlaneGeometry(1.9, 1.9),
      smallSphere: new THREE.SphereGeometry(0.34, 8, 8),
      lilyDisc: new THREE.CylinderGeometry(0.58, 0.58, 0.07, 10),
      shaftPlane: new THREE.PlaneGeometry(3.4, 10.0),
    };
    this.geoms.waterPlane.rotateX(-Math.PI / 2);

    this.glowWarmMat = new THREE.SpriteMaterial({
      map: t.softGlow,
      color: '#ffd97d',
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.glowCyanMat = new THREE.SpriteMaterial({
      map: t.softGlow,
      color: '#6af7ee',
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
  }

  _makeSpriteMat(tex, emissiveHex = null, emissiveInt = 0) {
    const opts = {
      map: tex,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      roughness: 0.85,
    };
    if (emissiveHex) {
      opts.emissive = new THREE.Color(emissiveHex);
      opts.emissiveIntensity = emissiveInt;
    }
    return new THREE.MeshStandardMaterial(opts);
  }

  _makeHoloMat(tex) {
    return new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
  }

  updateAnimatedTextures(dt) {
    // Gentle shimmering Octopath HD-2D water flow!
    this.tex.water.map.offset.x = (this.tex.water.map.offset.x + dt * 0.045) % 1;
    this.tex.water.map.offset.y = (this.tex.water.map.offset.y + dt * 0.025) % 1;
    this.tex.water.bumpMap.offset.copy(this.tex.water.map.offset);
  }

  buildChunk(chunkData) {
    const group = new THREE.Group();
    group.name = `chunk_${chunkData.cx}_${chunkData.cz}`;
    const originX = chunkData.cx * CHUNK_WORLD_SIZE;
    const originZ = chunkData.cz * CHUNK_WORLD_SIZE;
    group.position.set(originX, 0, originZ);

    const disposableGeometries = [];
    const animables = [];
    const lightAnchors = [];
    const shaftMeshes = [];

    // 1. Smooth Sculpted Octopath x Mario Heightfield Terrain (1 draw call + optional water plane!)
    this._buildSculptedTerrain(chunkData, group, disposableGeometries);

    // 2. HD-2D Painterly Trees (Octopath Traveler x Super Mario!)
    this._buildPainterlyTrees(chunkData, group);

    // 3. Cute Super Mario Rounded Flowering Bushes
    this._buildBushes(chunkData, group);

    // 4. Swaying 2.5D Wildflowers & Meadow Grass Tufts
    this._buildFlowers(chunkData, group);

    // 5. Redesigned Storybook Architecture & Landmarks
    for (const st of chunkData.structures) {
      this._buildStructure(
        st,
        st.lx,
        st.y,
        st.lz,
        originX + st.lx,
        originZ + st.lz,
        group,
        animables,
        lightAnchors,
        shaftMeshes
      );
    }

    // 6. Props (Narnia Lampposts, Cheerful Holo-Signs, Lily Pads)
    for (const pr of chunkData.props) {
      this._buildProp(
        pr,
        pr.lx,
        pr.y,
        pr.lz,
        originX + pr.lx,
        originZ + pr.lz,
        group,
        animables,
        lightAnchors
      );
    }

    return {
      key: `${chunkData.cx},${chunkData.cz}`,
      cx: chunkData.cx,
      cz: chunkData.cz,
      data: chunkData,
      group,
      disposableGeometries,
      animables,
      lightAnchors,
      shaftMeshes,
      dispose() {
        for (const g of disposableGeometries) g.dispose();
        group.clear();
      },
    };
  }

  _buildSculptedTerrain(chunkData, group, disposableGeometries) {
    const { heights, pathMask, biomeId } = chunkData;
    const vertCount = CHUNK_GRID * CHUNK_GRID;
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const blends = new Float32Array(vertCount * 2); // x = pathWeight, y = shoreSandWeight

    const step = CHUNK_WORLD_SIZE / CHUNK_SEGMENTS;
    let hasWater = false;

    for (let gz = 0; gz < CHUNK_GRID; gz++) {
      for (let gx = 0; gx < CHUNK_GRID; gx++) {
        const idx = gz * CHUNK_GRID + gx;
        const x = gx * step;
        const z = gz * step;
        const y = heights[idx];
        if (y < WATER_LEVEL + 0.02) hasWater = true;

        positions[idx * 3] = x;
        positions[idx * 3 + 1] = y;
        positions[idx * 3 + 2] = z;

        uvs[idx * 2] = x * 0.24;
        uvs[idx * 2 + 1] = z * 0.24;

        // Smooth warm sandy shore mask right near water level
        const shore = y < WATER_LEVEL + 0.55 ? 1.0 - Math.max(0, (y - WATER_LEVEL) / 0.55) : 0.0;
        blends[idx * 2] = pathMask[idx] || 0;
        blends[idx * 2 + 1] = shore;
      }
    }

    const indices = [];
    for (let gz = 0; gz < CHUNK_SEGMENTS; gz++) {
      for (let gx = 0; gx < CHUNK_SEGMENTS; gx++) {
        const a = gz * CHUNK_GRID + gx;
        const b = a + 1;
        const c = (gz + 1) * CHUNK_GRID + gx;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geom.setAttribute('aBlend', new THREE.BufferAttribute(blends, 2));
    geom.setIndex(indices);
    geom.computeVertexNormals();
    geom.computeBoundingSphere();
    disposableGeometries.push(geom);

    const mat = this.terrainMats[biomeId] || this.terrainMats.ABBEY_MEADOW;
    const terrainMesh = new THREE.Mesh(geom, mat);
    terrainMesh.castShadow = true;
    terrainMesh.receiveShadow = true;
    group.add(terrainMesh);

    // Add shimmering HD-2D crystal water plane only in chunks that actually have water!
    if (hasWater) {
      const waterMesh = new THREE.Mesh(this.geoms.waterPlane, this.waterMat);
      waterMesh.position.set(CHUNK_WORLD_SIZE * 0.5, WATER_LEVEL, CHUNK_WORLD_SIZE * 0.5);
      waterMesh.receiveShadow = true;
      group.add(waterMesh);
    }
  }

  _buildPainterlyTrees(chunkData, group) {
    const trees = chunkData.trees;
    if (!trees || !trees.length) return;

    const byKind = { oak: [], sakura: [], gold: [], teal: [] };
    for (const tr of trees) {
      if (byKind[tr.kind]) byKind[tr.kind].push(tr);
    }

    const kindMat = {
      oak: this.mats.treeOak,
      sakura: this.mats.treeSakura,
      gold: this.mats.treeGold,
      teal: this.mats.treeTeal,
    };

    const dummy = new THREE.Object3D();
    for (const [kind, list] of Object.entries(byKind)) {
      if (!list.length) continue;
      const inst = new THREE.InstancedMesh(this.geoms.treeCard, kindMat[kind], list.length);
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.customDepthMaterial = this.treeDepthMats[kind];

      list.forEach((tr, i) => {
        dummy.position.set(tr.lx, tr.y - 0.14, tr.lz);
        dummy.rotation.set(0, tr.rot || 0, 0);
        dummy.scale.set(tr.scale, tr.scale, tr.scale);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      group.add(inst);
    }
  }

  _buildBushes(chunkData, group) {
    const bushes = chunkData.bushes;
    if (!bushes || !bushes.length) return;

    const byKind = { bushMeadow: [], bushSakura: [] };
    for (const b of bushes) {
      if (byKind[b.kind]) byKind[b.kind].push(b);
    }
    const dummy = new THREE.Object3D();
    for (const [kind, list] of Object.entries(byKind)) {
      if (!list.length) continue;
      const inst = new THREE.InstancedMesh(this.geoms.bushCard, this.mats[kind], list.length);
      inst.castShadow = false;
      inst.receiveShadow = true;
      list.forEach((b, i) => {
        dummy.position.set(b.lx, b.y - 0.08, b.lz);
        dummy.rotation.set(0, (b.lx + b.lz) * 0.7, 0);
        dummy.scale.set(b.scale, b.scale, b.scale);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      group.add(inst);
    }
  }

  _buildFlowers(chunkData, group) {
    const flowers = chunkData.flowers;
    if (!flowers || !flowers.length) return;

    const groups = {};
    for (const fl of flowers) {
      if (!groups[fl.kind]) groups[fl.kind] = [];
      groups[fl.kind].push(fl);
    }

    const dummy = new THREE.Object3D();
    for (const [kind, list] of Object.entries(groups)) {
      const mat = this.mats[kind];
      if (!mat) continue;
      const inst = new THREE.InstancedMesh(this.geoms.flowerCard, mat, list.length);
      inst.castShadow = false;
      inst.receiveShadow = true;

      list.forEach((fl, i) => {
        dummy.position.set(fl.lx, fl.y - 0.05, fl.lz);
        dummy.rotation.set(0, (fl.lx * 0.9 + fl.lz * 1.3) % Math.PI, 0);
        dummy.scale.set(fl.scale, fl.scale, fl.scale);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      group.add(inst);
    }
  }

  _addBox(parent, w, h, d, x, y, z, mat, cast = true, receive = true) {
    const m = new THREE.Mesh(this.geoms.unitBox, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = receive;
    parent.add(m);
    return m;
  }

  _addGlowSprite(parent, x, y, z, scale, cyan = false) {
    const sp = new THREE.Sprite(cyan ? this.glowCyanMat : this.glowWarmMat);
    sp.position.set(x, y, z);
    sp.scale.set(scale, scale, 1);
    parent.add(sp);
    return sp;
  }

  _addLightShaft(parent, x, y, z, scaleX, scaleY, cyan, shaftMeshes) {
    const mat = cyan ? this.mats.lightShaftCyan : this.mats.lightShaftWarm;
    const holder = new THREE.Group();
    holder.position.set(x, y, z);
    const p1 = new THREE.Mesh(this.geoms.shaftPlane, mat);
    p1.scale.set(scaleX, scaleY, 1);
    const p2 = new THREE.Mesh(this.geoms.shaftPlane, mat);
    p2.scale.set(scaleX, scaleY, 1);
    p2.rotation.y = Math.PI / 2;
    holder.add(p1, p2);
    holder.rotation.z = -0.26;
    holder.rotation.x = 0.14;
    parent.add(holder);
    shaftMeshes.push(holder);
    return holder;
  }

  _buildStructure(st, wx, wy, wz, worldX, worldZ, parent, animables, lightAnchors, shaftMeshes) {
    const g = new THREE.Group();
    // Sink foundation slightly (-0.18) so buildings sit flush into sculpted hills with zero floating gaps!
    g.position.set(wx, wy - 0.18, wz);
    g.rotation.y = st.rot || 0;
    parent.add(g);

    if (st.type === 'abbey') {
      // Grand Octopath x Christendom Rose-Window Abbey Cathedral!
      // Deep stepped limestone foundation & welcoming front stairs
      this._addBox(g, 7.2, 1.0, 7.6, 0, 0.35, 0, this.mats.abbeyStone);
      this._addBox(g, 3.2, 0.55, 1.2, 0, 0.45, 4.1, this.mats.abbeyStone);
      this._addBox(g, 2.8, 0.3, 1.2, 0, 0.25, 4.65, this.mats.abbeyStone);

      // Cathedral nave with recessed eaves & carved corner columns
      this._addBox(g, 5.8, 4.1, 6.0, 0, 2.85, 0, this.mats.abbeyStone);
      for (const sx of [-3.0, 3.0]) {
        for (const sz of [-2.8, 0, 2.8]) {
          const col = new THREE.Mesh(this.geoms.octPillar, this.mats.abbeyStone);
          col.position.set(sx, 2.75, sz);
          col.scale.set(1.3, 1.35, 1.3);
          col.castShadow = true;
          g.add(col);
        }
      }

      // Overhanging Steep Octopath Gable Roof + Exposed Timber Rafter Trim!
      const roofMat = this.mats[st.roof] || this.mats.roofGold;
      const rLeft = this._addBox(g, 4.3, 0.36, 7.0, -1.68, 5.85, 0, roofMat);
      rLeft.rotation.z = 0.64;
      const rRight = this._addBox(g, 4.3, 0.36, 7.0, 1.68, 5.85, 0, roofMat);
      rRight.rotation.z = -0.64;
      // Timber gable fascia + golden ridge crest
      this._addBox(g, 0.45, 0.45, 7.2, 0, 7.15, 0, this.mats.goldMetal);

      // Graceful Octagonal Bell Tower & Conical Spire
      const belfry = new THREE.Mesh(this.geoms.towerBody, this.mats.abbeyStone);
      belfry.position.set(0, 6.8, -1.8);
      belfry.scale.set(1.05, 1.0, 1.05);
      belfry.castShadow = true;
      g.add(belfry);

      const spire = new THREE.Mesh(this.geoms.spireRoof, roofMat);
      spire.position.set(0, 10.65, -1.8);
      spire.scale.set(1.05, 1.25, 1.05);
      spire.castShadow = true;
      g.add(spire);

      // Radiant Golden Cross finial
      this._addBox(g, 0.2, 1.6, 0.2, 0, 12.7, -1.8, this.mats.goldMetal);
      this._addBox(g, 0.95, 0.2, 0.2, 0, 12.95, -1.8, this.mats.goldMetal);

      // Luminous Gothic Rose Stained-Glass Windows
      this._addBox(g, 2.4, 2.6, 0.2, 0, 3.55, 3.04, this.mats.stainedGlass, false, false);
      this._addBox(g, 0.2, 2.2, 2.1, 2.94, 3.1, 0, this.mats.stainedGlass, false, false);
      this._addBox(g, 0.2, 2.2, 2.1, -2.94, 3.1, 0, this.mats.stainedGlass, false, false);

      // Arched Entrance Portico with twin warm sanctuary lanterns
      this._addBox(g, 1.5, 2.0, 0.24, 0, 1.85, 3.0, this.mats.warmDoor);
      for (const sx of [-1.25, 1.25]) {
        this._addBox(g, 0.28, 0.38, 0.28, sx, 2.45, 3.35, this.mats.lanternGlow, false, false);
        this._addGlowSprite(g, sx, 2.45, 3.45, 1.8, false);
      }

      this._addGlowSprite(g, 0, 3.7, 3.35, 4.8, false);
      this._addGlowSprite(g, 0, 12.8, -1.8, 2.9, false);
      this._addLightShaft(g, 0.7, 5.4, 3.6, 1.2, 1.1, false, shaftMeshes);

      lightAnchors.push({
        x: worldX,
        y: wy + 3.8,
        z: worldZ + 2.4,
        color: 0xffd57a,
        intensity: 7.2,
        distance: 20,
      });
    } else if (st.type === 'cottage') {
      // Octopath Traveler Tudor Timber Cottage x Super Mario Cozy Storybook Charm!
      // Rounded stone foundation skirt
      this._addBox(g, 4.3, 0.65, 3.9, 0, 0.32, 0, this.mats.abbeyStone);
      // Warm Tudor plastered timber house
      this._addBox(g, 3.9, 2.7, 3.5, 0, 1.85, 0, this.mats.cottageWall);

      // Steep overhanging scalloped Mario-storybook pitched roof!
      const roofMat = this.mats[st.roof] || this.mats.roofPink;
      const rL = this._addBox(g, 3.2, 0.3, 4.35, -1.2, 4.15, 0, roofMat);
      rL.rotation.z = 0.68;
      const rR = this._addBox(g, 3.2, 0.3, 4.35, 1.2, 4.15, 0, roofMat);
      rR.rotation.z = -0.68;
      // Timber gable end boards + golden ridge cap
      this._addBox(g, 0.32, 0.32, 4.48, 0, 5.15, 0, this.mats.timber);

      // Cute arched doorway + striped Mario awning + stone stoop!
      this._addBox(g, 1.1, 1.7, 0.2, 0, 1.45, 1.76, this.mats.warmDoor);
      this._addBox(g, 0.14, 0.14, 0.28, 0.3, 1.4, 1.82, this.mats.goldMetal);
      const awning = this._addBox(g, 1.65, 0.16, 0.85, 0, 2.45, 2.1, this.mats.awningCoral);
      awning.rotation.x = 0.35;
      this._addBox(g, 1.65, 0.32, 0.9, 0, 0.35, 2.15, this.mats.abbeyStone);

      // Cozy glowing porch lantern
      this._addBox(g, 0.26, 0.34, 0.26, 1.0, 2.25, 1.95, this.mats.lanternGlow, false, false);
      this._addGlowSprite(g, 1.0, 2.25, 2.02, 1.9, false);

      // Storybook stone chimney + rising cartoon cloud puffs!
      this._addBox(g, 0.78, 2.1, 0.78, 1.15, 4.3, -0.65, this.mats.abbeyStone);
      this._addBox(g, 0.96, 0.22, 0.96, 1.15, 5.4, -0.65, this.mats.timber);
      const puff = new THREE.Mesh(this.geoms.smallSphere, this.mats.smokePuff);
      puff.position.set(1.15, 5.8, -0.65);
      g.add(puff);
      animables.push({ kind: 'smoke', obj: puff, baseY: 5.5, phase: wx + wz });

      lightAnchors.push({
        x: worldX,
        y: wy + 2.3,
        z: worldZ,
        color: 0xffcf70,
        intensity: 4.5,
        distance: 13,
      });
    } else if (st.type === 'cyberArch') {
      // Graceful Curved Celestial Solarpunk Arch (Mario Galaxy Observatory x Redeemed Cyberpunk!)
      // Twin fluted octagonal marble columns
      for (const sx of [-2.35, 2.35]) {
        this._addBox(g, 1.3, 0.7, 1.3, sx, 0.35, 0, this.mats.abbeyStone);
        const col = new THREE.Mesh(this.geoms.octPillar, this.mats.cyberTower);
        col.position.set(sx, 2.05, 0);
        col.scale.set(1.75, 1.05, 1.75);
        col.castShadow = true;
        g.add(col);
      }

      // Curved sculpted celestial arch ring + glowing cyan inner halo!
      const arch = new THREE.Mesh(this.geoms.archTorus, this.mats.cyberTower);
      arch.position.set(0, 3.45, 0);
      arch.castShadow = true;
      g.add(arch);

      const neonArch = new THREE.Mesh(this.geoms.archNeonRing, this.mats.neonCyan);
      neonArch.position.set(0, 3.45, 0);
      g.add(neonArch);

      // Golden keystone sunburst at apex of the curve
      const apex = new THREE.Mesh(this.geoms.lanternBulb, this.mats.neonGold);
      apex.position.set(0, 5.85, 0);
      apex.scale.set(1.2, 1.2, 1.2);
      g.add(apex);

      // Bobbing luminous pixel-art Hologram suspended inside the graceful arch!
      const holoMat = this.mats[st.holo] || this.mats.holoCross;
      const holo = new THREE.Mesh(this.geoms.holoPlane, holoMat);
      holo.position.set(0, 3.15, 0);
      g.add(holo);
      animables.push({ kind: 'holo', obj: holo, baseY: 3.15, phase: wx * 0.7 + wz });

      this._addGlowSprite(g, 0, 3.15, 0, 3.8, true);
      this._addLightShaft(g, 0, 4.6, 0, 0.95, 0.9, true, shaftMeshes);

      lightAnchors.push({
        x: worldX,
        y: wy + 3.5,
        z: worldZ,
        color: 0x66fff3,
        intensity: 6.0,
        distance: 16,
      });
    } else if (st.type === 'cyberSpire') {
      // Mario Galaxy Comet Observatory x Bright Solarpunk Sanctum Spire!
      const baseDais = new THREE.Mesh(this.geoms.daisCylinder, this.mats.abbeyStone);
      baseDais.position.set(0, 0.35, 0);
      baseDais.scale.set(1.25, 1.4, 1.25);
      baseDais.castShadow = true;
      baseDais.receiveShadow = true;
      g.add(baseDais);

      const lower = new THREE.Mesh(this.geoms.towerBody, this.mats.cyberTower);
      lower.position.set(0, 3.2, 0);
      lower.scale.set(1.3, 1.1, 1.3);
      lower.castShadow = true;
      g.add(lower);

      const upper = new THREE.Mesh(this.geoms.towerTop, this.mats.cyberTower);
      upper.position.set(0, 7.3, 0);
      upper.scale.set(1.15, 1.1, 1.15);
      upper.castShadow = true;
      g.add(upper);

      // Glowing celestial rings around the spire waist
      const r1 = new THREE.Mesh(this.geoms.haloRing, this.mats.neonCyan);
      r1.position.set(0, 5.7, 0);
      r1.rotation.x = Math.PI / 2;
      r1.scale.set(1.05, 1.05, 1.05);
      g.add(r1);

      // Rotating twin golden armillary halo rings at crown!
      const halo = new THREE.Mesh(this.geoms.haloRing, this.mats.neonGold);
      halo.position.set(0, 10.6, 0);
      halo.rotation.x = Math.PI / 2.6;
      g.add(halo);
      animables.push({ kind: 'spinFloat', obj: halo, baseY: 10.6, phase: wx });

      const beacon = new THREE.Mesh(this.geoms.crystal, this.mats.crystalMat);
      beacon.position.set(0, 10.7, 0);
      beacon.scale.set(1.05, 1.55, 1.05);
      g.add(beacon);
      animables.push({ kind: 'crystal', obj: beacon, baseY: 10.7, phase: wz });

      const holo = new THREE.Mesh(this.geoms.holoPlane, this.mats[st.holo] || this.mats.holoStar);
      holo.position.set(0, 3.5, 2.25);
      g.add(holo);
      animables.push({ kind: 'holo', obj: holo, baseY: 3.5, phase: wx + 1.4 });

      this._addGlowSprite(g, 0, 10.7, 0, 5.4, true);
      this._addLightShaft(g, 0, 8.2, 0, 1.35, 1.4, true, shaftMeshes);

      lightAnchors.push({
        x: worldX,
        y: wy + 5.8,
        z: worldZ,
        color: 0x73f7ef,
        intensity: 7.5,
        distance: 22,
      });
    } else if (st.type === 'crystalShrine') {
      // Circular Zelda x Narnia Ancient Sanctuary Dais!
      const dais = new THREE.Mesh(this.geoms.daisCylinder, this.mats.abbeyStone);
      dais.position.set(0, 0.32, 0);
      dais.castShadow = true;
      dais.receiveShadow = true;
      g.add(dais);

      // Ring of 6 carved sacred standing stones tipped with warm golden light
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const px = Math.cos(ang) * 1.95;
        const pz = Math.sin(ang) * 1.95;
        const p = new THREE.Mesh(this.geoms.octPillar, this.mats.abbeyStone);
        p.position.set(px, 1.1, pz);
        p.scale.set(0.85, 0.52, 0.85);
        p.castShadow = true;
        g.add(p);

        const cap = new THREE.Mesh(this.geoms.lanternBulb, this.mats.neonGold);
        cap.position.set(px, 1.95, pz);
        cap.scale.set(0.5, 0.5, 0.5);
        g.add(cap);
      }

      const cry = new THREE.Mesh(this.geoms.crystal, this.mats.crystalMat);
      cry.position.set(0, 2.75, 0);
      cry.scale.set(1.0, 1.65, 1.0);
      g.add(cry);
      animables.push({ kind: 'crystal', obj: cry, baseY: 2.75, phase: wx * 1.1 + wz });

      this._addGlowSprite(g, 0, 2.75, 0, 3.8, true);
      this._addLightShaft(g, 0, 4.6, 0, 0.8, 1.0, true, shaftMeshes);

      lightAnchors.push({
        x: worldX,
        y: wy + 2.8,
        z: worldZ,
        color: 0x5ff7ec,
        intensity: 6.0,
        distance: 16,
      });
    } else if (st.type === 'stoneArch') {
      // Curved Ancient Narnia / Zelda Forest Sanctuary Arch!
      for (const sx of [-2.1, 2.1]) {
        const col = new THREE.Mesh(this.geoms.octPillar, this.mats.abbeyStone);
        col.position.set(sx, 1.6, 0);
        col.scale.set(1.8, 1.1, 1.8);
        col.castShadow = true;
        g.add(col);
      }
      const arch = new THREE.Mesh(this.geoms.archTorus, this.mats.abbeyStone);
      arch.position.set(0, 3.1, 0);
      arch.scale.set(0.9, 0.9, 1.05);
      arch.castShadow = true;
      g.add(arch);

      const keystone = new THREE.Mesh(this.geoms.lanternBulb, this.mats.neonGold);
      keystone.position.set(0, 5.25, 0);
      keystone.scale.set(1.1, 1.1, 1.1);
      g.add(keystone);
      this._addGlowSprite(g, 0, 5.25, 0, 2.8, false);
    } else if (st.type === 'bellPavilion') {
      // Storybook Circular Bell Gazebo (Super Mario Peach's Gardens x Christendom!)
      const dais = new THREE.Mesh(this.geoms.daisCylinder, this.mats.abbeyStone);
      dais.position.set(0, 0.35, 0);
      dais.scale.set(1.1, 1.1, 1.1);
      dais.castShadow = true;
      dais.receiveShadow = true;
      g.add(dais);

      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const p = new THREE.Mesh(this.geoms.octPillar, this.mats.creamTrim);
        p.position.set(Math.cos(ang) * 1.9, 1.95, Math.sin(ang) * 1.9);
        p.scale.set(0.75, 1.05, 0.75);
        p.castShadow = true;
        g.add(p);
      }

      // Rounded scalloped parasol dome roof!
      const dome = new THREE.Mesh(this.geoms.gazeboDome, this.mats[st.roof] || this.mats.roofMint);
      dome.position.set(0, 3.35, 0);
      dome.scale.set(1.22, 1.15, 1.22);
      dome.castShadow = true;
      g.add(dome);

      // Gleaming golden hanging bell + cross finial
      const bell = new THREE.Mesh(this.geoms.spireRoof, this.mats.goldMetal);
      bell.position.set(0, 2.45, 0);
      bell.scale.set(0.28, 0.28, 0.28);
      g.add(bell);
      this._addBox(g, 0.14, 0.9, 0.14, 0, 6.2, 0, this.mats.goldMetal);
      this._addBox(g, 0.52, 0.14, 0.14, 0, 6.38, 0, this.mats.goldMetal);
      this._addGlowSprite(g, 0, 2.55, 0, 2.9, false);

      lightAnchors.push({
        x: worldX,
        y: wy + 2.7,
        z: worldZ,
        color: 0xffe082,
        intensity: 5.0,
        distance: 15,
      });
    }
  }

  _buildProp(pr, wx, wy, wz, worldX, worldZ, parent, animables, lightAnchors) {
    if (pr.type === 'lamppost') {
      // Iconic C.S. Lewis Narnia Lamppost (ornate iron + warm glowing lantern crystal!)
      const g = new THREE.Group();
      g.position.set(wx, wy - 0.12, wz);
      parent.add(g);

      const base = new THREE.Mesh(this.geoms.daisCylinder, this.mats.darkIron);
      base.position.set(0, 0.18, 0);
      base.scale.set(0.16, 0.7, 0.16);
      g.add(base);

      const pole = new THREE.Mesh(this.geoms.lampPole, this.mats.darkIron);
      pole.position.set(0, 1.85, 0);
      pole.castShadow = true;
      g.add(pole);

      this._addBox(g, 0.78, 0.1, 0.1, 0, 3.0, 0, this.mats.darkIron);
      const bulb = new THREE.Mesh(this.geoms.lanternBulb, this.mats.lanternGlow);
      bulb.position.set(0, 3.65, 0);
      bulb.scale.set(1.05, 1.25, 1.05);
      g.add(bulb);

      const cap = new THREE.Mesh(this.geoms.spireRoof, this.mats.darkIron);
      cap.position.set(0, 4.18, 0);
      cap.scale.set(0.24, 0.16, 0.24);
      g.add(cap);

      this._addGlowSprite(g, 0, 3.65, 0, 3.1, false);

      lightAnchors.push({
        x: worldX,
        y: wy + 3.7,
        z: worldZ,
        color: 0xffcb66,
        intensity: 6.2,
        distance: 16,
      });
    } else if (pr.type === 'holoSign') {
      const g = new THREE.Group();
      g.position.set(wx, wy - 0.1, wz);
      parent.add(g);

      const ped = new THREE.Mesh(this.geoms.daisCylinder, this.mats.cyberTower);
      ped.position.set(0, 0.3, 0);
      ped.scale.set(0.24, 1.0, 0.24);
      g.add(ped);

      const ring = new THREE.Mesh(this.geoms.haloRing, this.mats.neonCyan);
      ring.position.set(0, 0.65, 0);
      ring.rotation.x = Math.PI / 2;
      ring.scale.set(0.28, 0.28, 0.28);
      g.add(ring);

      const holo = new THREE.Mesh(this.geoms.holoPlane, this.mats[pr.holo] || this.mats.holoSun);
      holo.position.set(0, 2.05, 0);
      holo.scale.set(0.88, 0.88, 1);
      g.add(holo);
      animables.push({ kind: 'holo', obj: holo, baseY: 2.05, phase: wx + wz * 1.5 });
      this._addGlowSprite(g, 0, 2.05, 0, 2.5, true);

      lightAnchors.push({
        x: worldX,
        y: wy + 2.1,
        z: worldZ,
        color: 0x73f7ef,
        intensity: 4.2,
        distance: 12,
      });
    } else if (pr.type === 'lilyPad') {
      const g = new THREE.Group();
      g.position.set(wx, wy, wz);
      g.rotation.y = pr.rot || 0;
      const pad = new THREE.Mesh(this.geoms.lilyDisc, this.mats.lilyPad);
      g.add(pad);
      const lotus = new THREE.Mesh(this.geoms.smallSphere, this.mats.lotusPink);
      lotus.position.set(0.08, 0.14, 0.04);
      lotus.scale.set(0.55, 0.42, 0.55);
      g.add(lotus);
      parent.add(g);
    }
  }
}
