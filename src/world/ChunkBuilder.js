import * as THREE from 'three';
import { planDistrict, planIsland, SkyDistrict } from './SkyDistrict.js';
import { buildLandscape } from './Landscape.js';
import { MobileFoliage } from './MobileFoliage.js';
import { villageArt, kioskMap } from '../engine/VillageArt.js';
import { createRelics } from './Relics.js';
import { INHABITANTS_ENABLED } from './Inhabitants.js';
import { Population } from './Population.js';
import { radiusOf } from './SitePlan.js';
import {
  CHUNK_SEGMENTS,
  CHUNK_GRID,
  CHUNK_WORLD_SIZE,
  WATER_LEVEL,
} from './ChunkGenerator.js';

// A tree is a single painted silhouette. Turn it around its vertical
// axis in both the colour and depth passes so the light sees a full canopy.
function treeCard(width, height) {
  const g = new THREE.PlaneGeometry(width, height).translate(0, height * 0.5, 0);
  for (let i = 0; i < 4; i++) g.attributes.normal.setXYZ(i, 0, 1, 0);
  return g;
}

const faceViewer = `
  vec2 right = normalize(vec2(viewMatrix[0].x, viewMatrix[2].x));
  transformed.xz = right * transformed.x;`;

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

// Altitude & Slope Aware Octopath x Mario Terrain Splat Shader (v3):
// Smoothly blends grass, village cobblestones, sandy riverbanks, sculpted mountain cliffs,
// and sunlit alpine snow-capped mountain peaks — in ONE single draw call per chunk!
function terrainMaterial(topPair, cliffPair, pathPair, circuit, time, isCyber, mobile) {
  const mat = mobile ? new THREE.MeshLambertMaterial({ map: topPair.map, vertexColors: true }) : new THREE.MeshStandardMaterial({
    map: topPair.map,
    bumpMap: topPair.bumpMap,
    bumpScale: 0.033,
    vertexColors: true,
    roughness: isCyber ? 0.5 : 0.88,
    metalness: isCyber ? 0.12 : 0.02,
  });

  mat.customProgramCacheKey = () => 'vale-terrain';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCircuit = { value: circuit };
    shader.uniforms.uEnergyTime = time;
    shader.uniforms.uPower = { value: isCyber ? 1.6 : 0.95 };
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
        uniform sampler2D uCircuit;
        uniform float uEnergyTime;
        uniform float uPower;
        uniform sampler2D uCliffMap;
        uniform sampler2D uPathMap;
        varying vec2 vBlend;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;`
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          vec2 tUv = vWorldPos.xz * 0.29;
          vec2 cUv = vec2((vWorldPos.x + vWorldPos.z) * 0.22, vWorldPos.y * 0.34);
          vec4 grassCol = texture2D(map, tUv);
          vec4 cliffCol = texture2D(uCliffMap, cUv);
          vec4 pathCol  = texture2D(uPathMap, tUv * 0.92);

          float slope = 1.0 - clamp(vWorldNormal.y, 0.0, 1.0);
          float cliffW = smoothstep(0.11, 0.34, slope);

          // Warm sandy riverbanks near water
          float shoreW = clamp(vBlend.y, 0.0, 1.0);
          vec3 warmSand = mix(vec3(0.17,0.3,0.29), vec3(0.91,0.64,0.35), smoothstep(-0.2,0.36,vWorldPos.y))
            * (0.65 + 0.55 * pathCol.r);

          // Pixel-sized chips break up the road edge. Broad patches of
          // sun and shade cut across tile repeats.
          vec3 patchColor = texture2D(map, tUv * 0.18).rgb;
          float verge = smoothstep(0.24, 0.63, vBlend.x + (pathCol.r - 0.42) * 0.46);
          vec3 meadow = grassCol.rgb * (0.73 + 0.48 * patchColor.g);
          vec3 col = mix(meadow, pathCol.rgb, verge);
          col = mix(col, warmSand, shoreW * (1.0 - cliffW * 0.55));
          col = mix(col, cliffCol.rgb, cliffW);

          // Dramatic Alpine Mountain Rock & Sunlit Snow Caps at high elevations!
          float alpineRockW = smoothstep(10.5, 14.5, vWorldPos.y) * smoothstep(0.08, 0.28, slope);
          vec3 alpineSlate = vec3(0.58, 0.64, 0.72) * (0.82 + 0.18 * cliffCol.r);
          col = mix(col, alpineSlate, alpineRockW * 0.72);

          float snowW = smoothstep(13.5, 18.0, vWorldPos.y) * (1.0 - smoothstep(0.28, 0.52, slope));
          vec3 warmSnow = vec3(0.97, 0.98, 1.0) * (0.94 + 0.06 * grassCol.g);
          col = mix(col, warmSnow, snowW);

          // The same conduit can cross a chunk seam. Use the rendered
          // road weight to keep it off snow, cliffs, riverbeds and fields.
          vec3 traces = texture2D(uCircuit, vWorldPos.xz / 8.0).rgb;
          float grid = verge * (1.0 - cliffW) * (1.0 - shoreW) * (1.0 - snowW);
          grid *= 1.0 - smoothstep(18.0, 42.0, length(vViewPosition));
          col = mix(col, vec3(0.023,0.028,0.061), traces.b * grid * 0.78);
          float phase = dot(vWorldPos.xz, vec2(0.31, 0.8)) + uEnergyTime * 1.7;
          float pulse = smoothstep(0.75, 1.0, sin(phase));
          totalEmissiveRadiance += grid * uPower * (0.76 + 1.9 * pulse) *
            (vec3(0.01, 1.08, 1.28) * traces.r + vec3(1.25,0.04,0.42) * traces.g);
          float elevTint = clamp(0.88 + vWorldPos.y * 0.014, 0.82, 1.08);
          diffuseColor *= vec4(col * elevTint, 1.0);
        #endif`
      );
  };
  return mat;
}

export class ChunkBuilder {
  constructor(textures, mobile = false) {
    this.mobile = mobile;
    this.tex = textures;
    this.wind = { value: 0 };
    this._initSharedAssets();
    this.population = INHABITANTS_ENABLED ? new Population(textures.softGlow) : null;
  }

  _initSharedAssets() {
    const t = this.tex;
    const art = villageArt();
    this.models = createRelics(this.mobile);
    this.skyDistrict = new SkyDistrict(this.mobile);
    const terrain = (top, cliff, path, cyber = false) =>
      terrainMaterial(top, cliff, path, art.circuit, this.wind, cyber, this.mobile);

    // 6 Biome Terrain Materials
    this.terrainMats = {
      ABBEY_MEADOW: terrain(t.grassMeadow, t.cliffMeadow, t.cobblePath, false),
      BLOSSOM_ORCHARD: terrain(t.grassOrchard, t.cliffMeadow, t.cobblePath, false),
      LANTERN_WOODS: terrain(t.grassWoods, t.cliffWoods, t.cobblePath, false),
      HIGHLAND_PEAKS: terrain(t.grassHighland, t.cliffHighland, t.cobblePath, false),
      NEON_SANCTUM: terrain(t.grassSanctum, t.cliffCyber, t.cyberPlaza, true),
      CRYSTAL_HARBOR: terrain(t.grassHarbor, t.cliffMeadow, t.cobblePath, false),
    };

    this.waterMat = new THREE.MeshStandardMaterial({
      map: t.water.map,
      bumpMap: t.water.bumpMap,
      bumpScale: 0.018,
      roughness: 0.51,
      metalness: 0.0,
      transparent: true,
      opacity: 0.87,
      emissive: new THREE.Color('#27b3e0'),
      emissiveIntensity: 0.09,
    });
    if (this.mobile) {
      this.waterMat = new THREE.MeshLambertMaterial({
        map: t.water.map, transparent: true, opacity: 0.87, emissive: '#27b3e0', emissiveIntensity: 0.09,
      });
    }
    this.waterMat.onBeforeCompile = shader => {
      shader.vertexShader = 'attribute float depthBelow; varying float vDepth;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vDepth = depthBelow;');
      shader.fragmentShader = 'varying float vDepth;\n' + shader.fragmentShader.replace(
        '#include <map_fragment>', `#include <map_fragment>
          float d = vDepth + 0.13 * (diffuseColor.g - 0.38);
          float foam = 1.0 - smoothstep(0.02, 0.08, d);
          vec3 shallow = vec3(0.08, 0.83, 0.60) * (0.68 + diffuseColor.g * 0.54);
          diffuseColor.rgb = mix(shallow, diffuseColor.rgb, smoothstep(0.04, 0.77, d));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82,1.0,0.9), foam);`);
    };
    t.water.map.repeat.set(6, 6);
    t.water.bumpMap.repeat.set(6, 6);

    const stdPair = (pair, roughness = 0.75, metalness = 0.04, bumpScale = 0.16) =>
      new THREE.MeshStandardMaterial({
        map: pair.map,
        bumpMap: pair.bumpMap,
        bumpScale: bumpScale * 0.22,
        roughness,
        metalness,
      });

    this.mats = {
      // 5 Wall Materials
      abbeyStone: stdPair(t.abbeyStone, 0.78, 0.04, 0.16),
      slateStone: stdPair(t.slateStone, 0.8, 0.05, 0.16),
      cottageWall: stdPair(t.cottageWall, 0.82, 0.0, 0.14),
      cottagePeach: stdPair(t.cottagePeach, 0.82, 0.0, 0.14),
      alpineTimber: stdPair(t.alpineTimber, 0.84, 0.0, 0.16),
      cyberTower: new THREE.MeshStandardMaterial({
        map: t.cyberTower.map,
        bumpMap: t.cyberTower.bumpMap,
        bumpScale: 0.15,
        roughness: 0.34,
        metalness: 0.22,
        emissive: new THREE.Color('#6af5ee'),
        emissiveIntensity: 0.14,
      }),

      // 7 Roof Materials
      roofPink: stdPair(t.roofPink, 0.62, 0.04, 0.18),
      roofBlue: stdPair(t.roofBlue, 0.62, 0.04, 0.18),
      roofGold: stdPair(t.roofGold, 0.52, 0.15, 0.18),
      roofMint: stdPair(t.roofMint, 0.62, 0.04, 0.18),
      roofLavender: stdPair(t.roofLavender, 0.62, 0.04, 0.18),
      roofTerracotta: stdPair(t.roofTerracotta, 0.68, 0.02, 0.18),
      roofSlate: stdPair(t.roofSlate, 0.68, 0.08, 0.18),

      // 4 Striped Awnings
      awningCoral: new THREE.MeshStandardMaterial({ map: t.awningCoral, roughness: 0.72 }),
      awningBlue: new THREE.MeshStandardMaterial({ map: t.awningBlue, roughness: 0.72 }),
      awningMint: new THREE.MeshStandardMaterial({ map: t.awningMint, roughness: 0.72 }),
      awningGold: new THREE.MeshStandardMaterial({ map: t.awningGold, roughness: 0.72 }),

      // Specialty Architectural Materials
      stainedGlass: new THREE.MeshStandardMaterial({
        map: t.stainedGlass,
        emissiveMap: t.stainedGlass,
        emissive: new THREE.Color('#fff3cc'),
        emissiveIntensity: 0.68,
        roughness: 0.18,
      }),
      clockFace: new THREE.MeshStandardMaterial({
        map: t.clockFace,
        emissiveMap: t.clockFace,
        emissive: new THREE.Color('#fff0bd'),
        emissiveIntensity: 0.85,
        roughness: 0.25,
      }),
      glassDome: new THREE.MeshStandardMaterial({
        color: '#b8f8ff',
        emissive: '#4de8e8',
        emissiveIntensity: 0.28,
        roughness: 0.12,
        metalness: 0.15,
        transparent: true,
        opacity: 0.55,
      }),
      timber: new THREE.MeshStandardMaterial({ map: t.bark, color: '#b8845a', roughness: 0.84 }),
      creamTrim: new THREE.MeshStandardMaterial({ color: '#fff6e3', roughness: 0.75 }),
      whitePicket: new THREE.MeshStandardMaterial({ color: '#fdfaf0', roughness: 0.7 }),
      hayGold: new THREE.MeshStandardMaterial({ color: '#f0c954', roughness: 0.92 }),
      mossRock: new THREE.MeshStandardMaterial({ color: '#8f9c92', roughness: 0.92 }),
      mossCap: new THREE.MeshStandardMaterial({ color: '#63bf62', roughness: 0.9 }),
      sailCanvas: new THREE.MeshStandardMaterial({ map: art.sail, emissiveMap: art.sailLights, emissive: '#ffffff', emissiveIntensity: 2.5, roughness: 0.85, side: THREE.DoubleSide }),
      bannerRose: new THREE.MeshStandardMaterial({ color: '#ff6b96', roughness: 0.7, side: THREE.DoubleSide }),
      bannerSky: new THREE.MeshStandardMaterial({ color: '#4cb5ff', roughness: 0.7, side: THREE.DoubleSide }),
      goldMetal: new THREE.MeshStandardMaterial({
        color: '#ffd966',
        roughness: 0.24,
        metalness: 0.78,
        emissive: '#ffbe3d',
        emissiveIntensity: 0.34,
      }),
      darkIron: new THREE.MeshStandardMaterial({ color: '#2c3445', roughness: 0.45, metalness: 0.62 }),
      warmDoor: new THREE.MeshStandardMaterial({ map: art.door, roughness: 0.78 }),
      rose: new THREE.MeshStandardMaterial({ map: art.rose, emissiveMap: art.rose, emissive: '#ffffff', emissiveIntensity: 0.82, alphaTest: 0.5 }),
      pennant: new THREE.MeshLambertMaterial({ map: art.banner, alphaTest: 0.45, side: THREE.DoubleSide }),
      signRight: new THREE.MeshLambertMaterial({ map: art.right, emissiveMap: art.right, emissive: 0xffffff, emissiveIntensity: 1.4 }),
      signLeft: new THREE.MeshLambertMaterial({ map: art.left, emissiveMap: art.left, emissive: 0xffffff, emissiveIntensity: 1.4 }),
      bakerySign: new THREE.MeshBasicMaterial({ map: art.bakery, color: new THREE.Color(2, 2, 2) }),
      marketSign: new THREE.MeshBasicMaterial({ map: art.market, color: new THREE.Color(2, 2, 2) }),
      neonPink: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.7, 0.022, 0.58) }),
      neonCyan: new THREE.MeshStandardMaterial({ color: '#8cfcf5', emissive: '#3ef5e8', emissiveIntensity: 2.1, roughness: 0.2 }),
      neonGold: new THREE.MeshStandardMaterial({ color: '#fff2b0', emissive: '#ffd257', emissiveIntensity: 2.2, roughness: 0.2 }),
      lanternGlow: new THREE.MeshStandardMaterial({ color: '#fff9db', emissive: '#ffcf66', emissiveIntensity: 1.65, roughness: 0.1 }),
      crystalMat: new THREE.MeshStandardMaterial({ color: '#9efff9', emissive: '#47f0e6', emissiveIntensity: 1.95, roughness: 0.12, metalness: 0.2 }),
      smokePuff: new THREE.MeshStandardMaterial({ color: '#fffdf7', roughness: 1.0, transparent: true, opacity: 0.74 }),
      lilyPad: new THREE.MeshStandardMaterial({ color: '#52cc69', roughness: 0.72 }),
      lotusPink: new THREE.MeshStandardMaterial({ color: '#ff9ec2', emissive: '#ff70a6', emissiveIntensity: 0.48, roughness: 0.45 }),

      // 12 Distinct Tree Species!
      treeOak: this._makeSpriteMat(t.treeOak),
      treeSakura: this._makeSpriteMat(t.treeSakura),
      treeGold: this._makeSpriteMat(t.treeGold, '#ffbe3d', 0.1),
      treeTeal: this._makeSpriteMat(t.treeTeal),
      treeOrange: this._makeSpriteMat(t.treeOrange),
      treeAutumnRed: this._makeSpriteMat(t.treeAutumnRed, '#ff7733', 0.08),
      treeBirch: this._makeSpriteMat(t.treeBirch),
      treePine: this._makeSpriteMat(t.treePine),
      treePineGreen: this._makeSpriteMat(t.treePineGreen),
      treeCypress: this._makeSpriteMat(t.treeCypress),
      treeWillow: this._makeSpriteMat(t.treeWillow),
      treeHoloPalm: this._makeSpriteMat(t.treeHoloPalm, '#5ef5eb', 0.24),

      // 8 Distinct Bushes, Ferns, Mushrooms & Reeds!
      bushMeadow: this._makeSpriteMat(t.bushMeadow),
      bushBerry: this._makeSpriteMat(t.bushBerry),
      bushSakura: this._makeSpriteMat(t.bushSakura),
      bushFern: this._makeSpriteMat(t.bushFern),
      bushLavender: this._makeSpriteMat(t.bushLavender),
      bushCattail: this._makeSpriteMat(t.bushCattail),
      bushMushroom: this._makeSpriteMat(t.bushMushroom),
      bushGlowMoss: this._makeSpriteMat(t.bushGlowMoss, '#53f3e6', 0.32),

      // 8 Distinct Wildflowers & Grasses!
      flowerRed: this._makeSpriteMat(t.flowerRed),
      flowerGold: this._makeSpriteMat(t.flowerGold, '#ffd54f', 0.22),
      flowerCyan: this._makeSpriteMat(t.flowerCyan, '#53f3e6', 0.42),
      flowerPink: this._makeSpriteMat(t.flowerPink),
      flowerLavender: this._makeSpriteMat(t.flowerLavender),
      flowerWhite: this._makeSpriteMat(t.flowerWhite),
      grassTuft: this._makeSpriteMat(t.grassTuft),
      grassTall: this._makeSpriteMat(t.grassTall),

      // Holograms & Volumetric Shafts
      holoCross: this._makeHoloMat(t.holoCross),
      holoSun: this._makeHoloMat(t.holoSun),
      holoHeart: this._makeHoloMat(t.holoHeart),
      holoStar: this._makeHoloMat(t.holoStar),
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

    if (this.mobile) {
      this.foliage = new MobileFoliage(this.mats, this.wind);
      for (const [name, mat] of Object.entries(this.mats)) {
        if (mat.transparent && mat.side === THREE.DoubleSide) mat.forceSinglePass = true;
        if (!mat.isMeshStandardMaterial) continue;
        // Keep emissive glass and neon. Avoid per-pixel specular and bump
        // calculations on the phone's small 3D surface.
        const { map, color, side, emissive, emissiveIntensity, emissiveMap, alphaTest, transparent, opacity } = mat;
        this.mats[name] = new THREE.MeshLambertMaterial({
          map, color, side, emissive, emissiveIntensity, emissiveMap, alphaTest, transparent, opacity,
        });
      }
    }

    // Matching alphaTest shadow depth materials for all 12 tree species!
    const treeTexMap = {
      oak: t.treeOak,
      sakura: t.treeSakura,
      gold: t.treeGold,
      teal: t.treeTeal,
      orange: t.treeOrange,
      autumnRed: t.treeAutumnRed,
      birch: t.treeBirch,
      pine: t.treePine,
      pineGreen: t.treePineGreen,
      cypress: t.treeCypress,
      willow: t.treeWillow,
      holoPalm: t.treeHoloPalm,
    };
    this.treeDepthMats = {};
    for (const [k, tex] of Object.entries(treeTexMap)) {
      const treeMat = this.mats['tree' + k[0].toUpperCase() + k.slice(1)];
      treeMat.userData.tree = true;
      this.treeDepthMats[k] = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map: tex,
        alphaTest: 0.45,
        side: THREE.DoubleSide,
      });
      this.treeDepthMats[k].onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + faceViewer);
      };
    }

    this.geoms = {
      panel: new THREE.PlaneGeometry(),
      roseRim: new THREE.TorusGeometry(1.02, 0.09, 8, 32),
      unitBox: new THREE.BoxGeometry(1, 1, 1),
      treeCard: treeCard(4.8, 5.4),
      cypressCard: treeCard(3.2, 6.2),
      bushCard: createCrossedTwoCardGeometry(1.9, 1.65),
      flowerCard: createCrossedTwoCardGeometry(0.98, 0.98),
      waterPlane: new THREE.PlaneGeometry(CHUNK_WORLD_SIZE, CHUNK_WORLD_SIZE, CHUNK_SEGMENTS, CHUNK_SEGMENTS),
      crystal: new THREE.OctahedronGeometry(0.68, 0),
      boulder: new THREE.DodecahedronGeometry(0.85, 0),
      octPillar: new THREE.CylinderGeometry(0.24, 0.28, 3.0, 10),
      towerBody: new THREE.CylinderGeometry(1.15, 1.55, 5.2, 8),
      towerTop: new THREE.CylinderGeometry(0.85, 1.15, 3.2, 8),
      spireRoof: new THREE.ConeGeometry(1.65, 2.7, 8),
      gazeboDome: new THREE.SphereGeometry(2.2, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
      daisCylinder: new THREE.CylinderGeometry(2.3, 2.6, 0.55, 12),
      archTorus: new THREE.TorusGeometry(2.35, 0.36, 10, 24, Math.PI),
      archNeonRing: new THREE.TorusGeometry(2.05, 0.09, 8, 24, Math.PI),
      haloRing: new THREE.TorusGeometry(1.7, 0.1, 8, 28),
      wheelRing: new THREE.TorusGeometry(1.35, 0.14, 8, 18),
      logCyl: new THREE.CylinderGeometry(0.32, 0.36, 2.6, 8),
      hayCyl: new THREE.CylinderGeometry(0.62, 0.62, 1.05, 10),
      barrelCyl: new THREE.CylinderGeometry(0.32, 0.36, 0.78, 8),
      lanternBulb: new THREE.OctahedronGeometry(0.32, 1),
      holoPlane: new THREE.PlaneGeometry(1.9, 1.9),
      smallSphere: new THREE.SphereGeometry(0.34, 8, 8),
      lilyDisc: new THREE.CylinderGeometry(0.58, 0.58, 0.07, 10),
      shaftPlane: new THREE.PlaneGeometry(3.4, 10.0),
    };
    const end = new THREE.Shape();
    end.moveTo(-0.5, 0);
    end.lineTo(0, 1);
    end.lineTo(0.5, 0);
    end.closePath();
    this.geoms.gable = new THREE.ExtrudeGeometry(end, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5);
    this.geoms.waterPlane.rotateX(-Math.PI / 2);

    this.glowWarmMat = new THREE.SpriteMaterial({
      map: t.softGlow,
      color: '#ffd97d',
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.glowCyanMat = new THREE.SpriteMaterial({
      map: t.softGlow,
      color: '#6af7ee',
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
  }

  _makeSpriteMat(tex, emissiveHex = null, emissiveInt = 0) {
    const opts = { map: tex, alphaTest: 0.42, side: THREE.DoubleSide };
    if (emissiveHex) {
      opts.emissive = new THREE.Color(emissiveHex);
      opts.emissiveIntensity = emissiveInt;
    }
    // Both faces of a crossed card represent the same leaf canopy. Keep
    // lighting consistent as the player walks around it.
    const mat = new THREE.MeshLambertMaterial(opts);
    mat.customProgramCacheKey = () => mat.userData.tree ? 'tree' : 'groundcover';
    mat.onBeforeCompile = shader => {
      shader.uniforms.uWind = this.wind;
      shader.vertexShader = 'uniform float uWind;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', `#include <begin_vertex>
          ${mat.userData.tree ? faceViewer : ''}
          vec3 base = (modelMatrix * instanceMatrix[3]).xyz;
          float gust = sin(uWind * 1.8 + 0.72 * base.x + 0.43 * base.z);
          transformed.x += (0.05 * gust + 0.025 * sin(uWind * 3.5 + base.z)) * uv.y * uv.y;`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
        normal *= faceDirection;`);
    };
    return mat;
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
    this.wind.value += dt;
    this.tex.water.map.offset.x = (this.tex.water.map.offset.x + dt * 0.045) % 1;
    this.tex.water.map.offset.y = (this.tex.water.map.offset.y + dt * 0.025) % 1;
    this.tex.water.bumpMap.offset.copy(this.tex.water.map.offset);
  }

  buildChunk(chunkData, generator) {
    const { seed } = generator;
    const group = new THREE.Group();
    group.name = `chunk_${chunkData.cx}_${chunkData.cz}`;
    const originX = chunkData.cx * CHUNK_WORLD_SIZE;
    const originZ = chunkData.cz * CHUNK_WORLD_SIZE;
    group.position.set(originX, 0, originZ);

    const disposables = [];
    const animables = [];
    const lightAnchors = [];
    const shaftMeshes = [];
    const details = [];

    const scenery = buildLandscape(chunkData, seed);
    this._buildSculptedTerrain(scenery, group, disposables);
    if (this.mobile) this.foliage.build(scenery, group, disposables);
    else {
      this._buildPainterlyTrees(scenery, group);
      this._buildBushes(scenery, group);
      this._buildFlowers(scenery, group);
    }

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

    for (const pr of scenery.props) {
      const prop = this._buildProp(pr, pr.lx, pr.y, pr.lz, originX + pr.lx, originZ + pr.lz, group, animables, lightAnchors);
      if (this.mobile && !['lamppost', 'solarTree', 'relay', 'kiosk', 'lanternPost'].includes(pr.type)) {
        details.push(prop);
      }
      if (pr.type === 'kiosk') {
        const map = kioskMap(scenery, pr);
        const glass = new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.5, 1.5, 1.5) });
        const screen = new THREE.Mesh(this.geoms.panel, glass);
        screen.position.set(0, 1.86, 0.4);
        screen.scale.set(1.35, 1.35, 1);
        prop.add(screen);
        disposables.push(map, glass);
      }
    }

    const plan = planDistrict(chunkData, generator);
    const islandHeight = planIsland(chunkData, seed);
    if (plan) {
      this.skyDistrict.build(plan, group, animables);
    } else if (islandHeight !== null) {
      const island = this.models.island.clone();
      island.position.set(CHUNK_WORLD_SIZE / 2, islandHeight, CHUNK_WORLD_SIZE / 2);
      island.scale.setScalar(1.64);
      group.add(island);
      animables.push({ kind: 'island', obj: island, baseY: islandHeight, phase: originX });
    }

    const moving = new Set([...animables.map(a => a.obj), ...shaftMeshes]);
    // Keep small props independently cullable. Landmarks and street lights
    // retain their silhouettes across the entire loaded area.
    this._batchArchitecture(group, new Set([...moving, ...details]));
    if (this.mobile) {
      // Chunk roots never move. Freeze static branches only, so carriages,
      // sails and shafts still inherit their animated parents' transforms.
      group.updateMatrixWorld(true);
      const freeze = obj => {
        if (moving.has(obj)) return;
        obj.matrixAutoUpdate = obj.matrixWorldAutoUpdate = false;
        for (const child of obj.children) freeze(child);
      };
      freeze(group);
      group.traverse(obj => {
        if (obj.isSprite || obj.name === 'dial') details.push(obj);
      });
    }
    return {
      key: `${chunkData.cx},${chunkData.cz}`,
      cx: chunkData.cx,
      cz: chunkData.cz,
      data: chunkData,
      pathMask: scenery.pathMask,
      details,
      animatePopulation: this.population?.build(scenery, seed, group, disposables),
      group,
      disposables,
      animables,
      lightAnchors,
      shaftMeshes,
      dispose() {
        for (const g of disposables) g.dispose();
        group.traverse(obj => { if (obj.isInstancedMesh) obj.dispose(); });
        group.clear();
      },
    };
  }

  // Reuse one instance buffer per repeated static part. Never fold a
  // moving child (sails, smoke, etc.) into its building's transform.
  _batchArchitecture(group, moving) {
    const buckets = new Map();
    const gather = parent => {
      for (const child of parent.children) {
        if (moving.has(child)) continue;
        if (child.isGroup) gather(child);
        if (!child.isMesh || child.isInstancedMesh || child.material.transparent) continue;
        if (!this.mobile && child.geometry !== this.geoms.unitBox) continue;
        const key = [child.geometry.id, child.material.id, child.castShadow, child.receiveShadow].join(':');
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(child);
      }
    };
    gather(group);
    group.updateMatrixWorld(true);
    const local = new THREE.Matrix4().copy(group.matrixWorld).invert();
    for (const list of buckets.values()) {
      if (list.length < 2) continue;
      const first = list[0];
      const batch = new THREE.InstancedMesh(first.geometry, first.material, list.length);
      batch.castShadow = first.castShadow;
      batch.receiveShadow = first.receiveShadow;
      list.forEach((part, index) => {
        batch.setMatrixAt(index, part.matrixWorld.premultiply(local));
        part.removeFromParent();
      });
      group.add(batch);
    }
  }

  _buildSculptedTerrain(chunkData, group, disposables) {
    const { heights, pathMask, biomeId } = chunkData;
    const vertCount = CHUNK_GRID * CHUNK_GRID;
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const shades = new Float32Array(vertCount * 3).fill(1);
    const blends = new Float32Array(vertCount * 2);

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

        const shore = y < WATER_LEVEL + 0.58 ? 1.0 - Math.max(0, (y - WATER_LEVEL) / 0.58) : 0.0;
        blends[idx * 2] = pathMask[idx] || 0;
        blends[idx * 2 + 1] = shore;
      }
    }

    // Soft contact shadows follow the ground, including on slopes.
    for (const obj of [...chunkData.trees, ...chunkData.structures, ...chunkData.bushes, ...chunkData.props]) {
      const radius = obj.dna ? radiusOf(obj) + 2 : obj.kind ? obj.scale * (obj.kind.startsWith('bush') ? 1.25 : 2.75) : 1.55;
      for (let j = Math.max(1, Math.ceil((obj.lz - radius) / step)); j <= Math.min(CHUNK_SEGMENTS - 1, (obj.lz + radius) / step); j++) {
        for (let i = Math.max(1, Math.ceil((obj.lx - radius) / step)); i <= Math.min(CHUNK_SEGMENTS - 1, (obj.lx + radius) / step); i++) {
          const d = Math.hypot(i * step - obj.lx, j * step - obj.lz) / radius;
          const k = 3 * (j * CHUNK_GRID + i);
          const w = Math.max(0, 1 - d * d);
          shades[k] *= 1 - w * 0.59;
          shades[k + 1] *= 1 - w * 0.47;
          shades[k + 2] *= 1 - w * 0.26;
        }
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
    geom.setAttribute('color', new THREE.BufferAttribute(shades, 3));
    geom.setAttribute('aBlend', new THREE.BufferAttribute(blends, 2));
    geom.setIndex(indices);
    geom.computeVertexNormals();
    geom.computeBoundingSphere();
    disposables.push(geom);

    const mat = this.terrainMats[biomeId] || this.terrainMats.ABBEY_MEADOW;
    const terrainMesh = new THREE.Mesh(geom, mat);
    terrainMesh.castShadow = true;
    terrainMesh.receiveShadow = true;
    group.add(terrainMesh);

    if (hasWater) {
      // Use the same grid and diagonal as the land, so foam hugs the bank.
      const water = this.geoms.waterPlane.clone();
      if (this.mobile) {
        // Entirely dry triangles are hidden by land, even along shorelines.
        const wet = [];
        for (let i = 0; i < indices.length; i += 3) {
          const a = indices[i], b = indices[i + 1], c = indices[i + 2];
          if (Math.min(heights[a], heights[b], heights[c]) < WATER_LEVEL) wet.push(a, b, c);
        }
        water.setIndex(wet);
      }
      water.setAttribute('depthBelow', new THREE.Float32BufferAttribute(heights.map(y => WATER_LEVEL - y), 1));
      disposables.push(water);
      const waterMesh = new THREE.Mesh(water, this.waterMat);
      waterMesh.position.set(CHUNK_WORLD_SIZE * 0.5, WATER_LEVEL, CHUNK_WORLD_SIZE * 0.5);
      waterMesh.receiveShadow = true;
      group.add(waterMesh);
    }
  }

  _buildPainterlyTrees(chunkData, group) {
    const trees = chunkData.trees;
    if (!trees || !trees.length) return;

    const byKind = {};
    for (const tr of trees) {
      if (!byKind[tr.kind]) byKind[tr.kind] = [];
      byKind[tr.kind].push(tr);
    }

    const dummy = new THREE.Object3D();
    for (const [kind, list] of Object.entries(byKind)) {
      const mat = this.mats['tree' + kind[0].toUpperCase() + kind.slice(1)];
      if (!mat) continue;
      const geom = kind === 'cypress' ? this.geoms.cypressCard : this.geoms.treeCard;
      const inst = new THREE.InstancedMesh(geom, mat, list.length);
      inst.castShadow = true;
      // Trees already have painted shade. Avoid a hard self-shadow seam
      // between the sun-facing depth card and camera-facing colour card.
      inst.receiveShadow = false;
      if (this.treeDepthMats[kind]) inst.customDepthMaterial = this.treeDepthMats[kind];

      list.forEach((tr, i) => {
        dummy.position.set(tr.lx, tr.y - 0.21, tr.lz);
        dummy.rotation.set(0, 0, 0);
        const aspect = 0.98 + 0.13 * Math.sin(tr.rot || 0);
        dummy.scale.set(tr.scale * aspect, tr.scale, tr.scale * aspect);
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
    const groups = {};
    for (const b of bushes) {
      if (!groups[b.kind]) groups[b.kind] = [];
      groups[b.kind].push(b);
    }
    const dummy = new THREE.Object3D();
    for (const [kind, list] of Object.entries(groups)) {
      const mat = this.mats[kind];
      if (!mat) continue;
      const inst = new THREE.InstancedMesh(this.geoms.bushCard, mat, list.length);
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
        dummy.scale.setScalar(fl.scale * 0.76);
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
    const dna = st.dna || {};
    const roofMat = this.mats[dna.roof || st.roof] || this.mats.roofGold;
    const wallMat = this.mats[dna.wall] || this.mats.cottageWall;
    const awningMat = this.mats[dna.awning] || this.mats.awningCoral;
    const sc = dna.scale || 1.0;

    const g = new THREE.Group();
    g.position.set(wx, wy - 0.22, wz);
    g.rotation.y = st.rot || 0;
    g.scale.set(sc, sc, sc);
    parent.add(g);

    // Close the open triangular ends under pitched roofs.
    const gable = (width, wallTop, rise, depth, mat) => {
      const fill = new THREE.Mesh(this.geoms.gable, mat);
      fill.scale.set(width, rise, depth);
      fill.position.y = wallTop - 0.03;
      fill.castShadow = fill.receiveShadow = true;
      g.add(fill);
    };

    const dial = (x, y, z, scale, speed, tilt = 0) => {
      const face = this.models.dial.clone();
      face.position.set(x, y, z);
      face.scale.setScalar(scale);
      face.rotation.x = tilt;
      g.add(face);
      animables.push({ kind: 'spinZ', obj: face, speed, phase: wx + wz });
    };
    const strip = (x, y, z, w, h, d, pink = false) =>
      this._addBox(g, w, h, d, x, y, z, pink ? this.mats.neonPink : this.mats.neonCyan, false, false);

    if (st.type === 'windmill') {
      // Octopath x Super Mario Hillside Windmill with Spinning Timber Sails!
      const base = new THREE.Mesh(this.geoms.daisCylinder, this.mats.abbeyStone);
      base.position.set(0, 0.35, 0);
      base.scale.set(1.15, 1.4, 1.15);
      base.castShadow = true;
      base.receiveShadow = true;
      g.add(base);

      const body = new THREE.Mesh(this.geoms.towerBody, wallMat === this.mats.alpineTimber ? this.mats.alpineTimber : this.mats.abbeyStone);
      body.position.set(0, 3.6, 0);
      body.scale.set(1.32, 1.35, 1.32);
      body.castShadow = true;
      g.add(body);

      const cap = new THREE.Mesh(this.geoms.spireRoof, roofMat);
      cap.position.set(0, 8.15, 0);
      cap.scale.set(1.2, 1.05, 1.2);
      cap.castShadow = true;
      g.add(cap);

      // Cozy wooden door & warm glowing loft window
      this._addBox(g, 1.15, 1.85, 0.3, 0, 1.5, 1.9, this.mats.warmDoor);
      this._addBox(g, 0.85, 0.95, 0.25, 0, 4.4, 1.65, this.mats.lanternGlow, false, false);

      // Rotating 4-blade Windmill Hub!
      const hub = new THREE.Group();
      hub.position.set(0, 6.1, 1.85);
      dial(0, 6.1, 2.14, 0.73, -0.27);
      dial(0, 6.95, 0, 1.81, 0.09, Math.PI / 2);
      const axle = new THREE.Mesh(this.geoms.smallSphere, this.mats.neonPink);
      hub.add(axle);
      for (let i = 0; i < 4; i++) {
        const arm = new THREE.Group();
        arm.rotation.z = (i * Math.PI) / 2;
        this._addBox(arm, 0.18, 3.8, 0.14, 0, 1.9, 0, this.mats.timber);
        this._addBox(arm, 0.95, 2.85, 0.06, 0.52, 2.25, 0.05, this.mats.sailCanvas);
        hub.add(arm);
      }
      g.add(hub);
      animables.push({ kind: 'spinZ', obj: hub, speed: 0.72, phase: wx });

      this._addGlowSprite(g, 0, 4.4, 2.0, 2.2, false);
      lightAnchors.push({ x: worldX, y: wy + 3.5, z: worldZ + 1.5, color: 0xffd57a, intensity: 4.6, distance: 14 });
    } else if (st.type === 'bakery') {
      // Cozy Animal Crossing Village Bakery & Cafe!
      this._addBox(g, 4.8, 0.6, 4.2, 0, 0.3, 0, this.mats.abbeyStone);
      this._addBox(g, 4.4, 2.8, 3.8, 0, 1.95, 0, this.mats.cottagePeach);
      const rL = this._addBox(g, 3.5, 0.32, 4.6, -1.35, 4.35, 0, roofMat);
      rL.rotation.z = 0.62;
      const rR = this._addBox(g, 3.5, 0.32, 4.6, 1.35, 4.35, 0, roofMat);
      rR.rotation.z = -0.62;
      this._addBox(g, 0.32, 0.32, 4.7, 0, 5.4, 0, this.mats.timber);

      gable(4.5, 3.35, 1.91, 3.78, this.mats.creamTrim);
      this._addBox(g, 0.15, 1.85, 0.18, 0, 4.22, 1.92, this.mats.timber);
      // Wide striped cafe awning + outdoor pastry display counter!
      const awn = this._addBox(g, 3.8, 0.16, 1.35, 0, 2.75, 2.45, awningMat);
      awn.rotation.x = 0.3;
      strip(0, 2.53, 3.11, 3.82, 0.075, 0.07, true);
      this._addBox(g, 1.04, 1.37, 0.14, 0, 4.05, 2.04, this.mats.bakerySign, false);
      strip(0, 5.44, 0, 0.35, 0.08, 4.72);
      this._addBox(g, 2.6, 0.85, 0.72, -0.75, 0.95, 2.35, this.mats.timber);
      // Warm little golden pastries & loaves on counter!
      this._addBox(g, 0.45, 0.25, 0.35, -1.45, 1.5, 2.35, this.mats.hayGold);
      this._addBox(g, 0.45, 0.25, 0.35, -0.8, 1.5, 2.35, this.mats.roofPink);
      this._addBox(g, 0.45, 0.25, 0.35, -0.15, 1.5, 2.35, this.mats.hayGold);
      // Door + warm oven chimney smoke!
      this._addBox(g, 1.05, 1.75, 0.2, 1.2, 1.45, 1.92, this.mats.warmDoor);
      this._addBox(g, 0.88, 2.5, 0.88, -1.35, 4.65, -0.75, this.mats.abbeyStone);
      const puff = new THREE.Mesh(this.geoms.smallSphere, this.mats.smokePuff);
      puff.position.set(-1.35, 6.1, -0.75);
      g.add(puff);
      animables.push({ kind: 'smoke', obj: puff, baseY: 5.9, baseX: -1.35, phase: wx + wz });

      this._addGlowSprite(g, 0.2, 2.35, 2.55, 2.4, false);
      lightAnchors.push({ x: worldX, y: wy + 2.4, z: worldZ + 1.5, color: 0xffcc70, intensity: 5.0, distance: 14 });
    } else if (st.type === 'marketStall') {
      // Lively Two-Stall Storybook Market Bazaar!
      for (const offset of [-1.75, 1.75]) {
        const stG = new THREE.Group();
        stG.position.set(offset, 0, offset > 0 ? 0.35 : -0.2);
        stG.rotation.y = offset > 0 ? -0.18 : 0.16;
        g.add(stG);

        // Wooden counter & 4 corner posts
        this._addBox(stG, 2.5, 0.95, 1.35, 0, 0.55, 0, this.mats.timber);
        for (const px of [-1.15, 1.15]) {
          for (const pz of [-0.58, 0.58]) {
            this._addBox(stG, 0.14, 2.5, 0.14, px, 1.35, pz, this.mats.timber);
          }
        }
        const canopy = this._addBox(
          stG,
          2.85,
          0.16,
          1.95,
          0,
          2.68,
          0,
          offset > 0 ? this.mats.awningGold : awningMat
        );
        canopy.rotation.x = 0.22;
        this._addBox(stG, 2.45, 0.058, 0.035, 0, 0.98, 0.7, this.mats.neonCyan, false, false);
        this._addBox(stG, 2.88, 0.075, 0.065, 0, 2.46, 0.98,
          offset > 0 ? this.mats.neonPink : this.mats.neonCyan, false, false);
        this._addBox(stG, 0.83, 1.1, 0.075, 0.88, 1.88, 0.71,
          offset > 0 ? this.mats.marketSign : this.mats.bakerySign, false, false);

        const stock = offset < 0 ? 'bread' : dna.variant % 2 ? 'crystals' : 'fruit';
        const trays = this.models[stock].clone();
        trays.position.y = 1.03;
        stG.add(trays);
        // Hanging glowing stall lantern
        this._addBox(stG, 0.24, 0.3, 0.24, 0, 2.35, 0.65, this.mats.lanternGlow, false, false);
        this._addGlowSprite(stG, 0, 2.35, 0.72, 1.8, false);
      }
      lightAnchors.push({ x: worldX, y: wy + 2.4, z: worldZ, color: 0xffd778, intensity: 4.8, distance: 13 });
    } else if (st.type === 'lighthouse') {
      // Towering Coastal / Hilltop Storybook Lighthouse with Rotating Beacon!
      const dais = new THREE.Mesh(this.geoms.daisCylinder, this.mats.abbeyStone);
      dais.position.set(0, 0.4, 0);
      dais.scale.set(1.1, 1.5, 1.1);
      dais.castShadow = true;
      g.add(dais);

      // Striped cylindrical tower tiers
      const lower = new THREE.Mesh(this.geoms.towerBody, this.mats.creamTrim);
      lower.position.set(0, 3.4, 0);
      lower.scale.set(1.15, 1.15, 1.15);
      lower.castShadow = true;
      g.add(lower);

      const stripe = new THREE.Mesh(this.geoms.towerTop, roofMat);
      stripe.position.set(0, 7.2, 0);
      stripe.scale.set(1.08, 0.85, 1.08);
      stripe.castShadow = true;
      g.add(stripe);

      const upper = new THREE.Mesh(this.geoms.towerTop, this.mats.creamTrim);
      upper.position.set(0, 9.6, 0);
      upper.scale.set(0.95, 0.75, 0.95);
      upper.castShadow = true;
      g.add(upper);

      // Glass lantern gallery + glowing beacon + rotating volumetric beam!
      const gallery = new THREE.Mesh(this.geoms.daisCylinder, this.mats.darkIron);
      gallery.position.set(0, 10.85, 0);
      gallery.scale.set(0.65, 0.5, 0.65);
      g.add(gallery);

      const lamp = new THREE.Mesh(this.geoms.lanternBulb, this.mats.lanternGlow);
      lamp.position.set(0, 11.75, 0);
      lamp.scale.set(2.4, 2.6, 2.4);
      g.add(lamp);

      const dome = new THREE.Mesh(this.geoms.spireRoof, roofMat);
      dome.position.set(0, 13.4, 0);
      dome.scale.set(0.85, 0.72, 0.85);
      g.add(dome);

      const beamPivot = new THREE.Group();
      beamPivot.position.set(0, 11.75, 0);
      const beam = new THREE.Mesh(this.geoms.shaftPlane, this.mats.lightShaftWarm);
      beam.rotation.z = Math.PI / 2;
      beam.position.set(5.5, 0, 0);
      beam.scale.set(0.65, 1.1, 1);
      beamPivot.add(beam);
      g.add(beamPivot);
      animables.push({ kind: 'spinY', obj: beamPivot, speed: 0.85, phase: wx });

      this._addGlowSprite(g, 0, 11.75, 0, 5.5, false);
      lightAnchors.push({ x: worldX, y: wy + 11.5, z: worldZ, color: 0xffe48c, intensity: 8.5, distance: 26 });
    } else if (st.type === 'observatory') {
      // Mario Galaxy x Solarpunk Domed Celestial Observatory!
      const base = new THREE.Mesh(this.geoms.daisCylinder, this.mats.abbeyStone);
      base.position.set(0, 0.4, 0);
      base.scale.set(1.45, 1.5, 1.45);
      base.castShadow = true;
      g.add(base);

      const drum = new THREE.Mesh(this.geoms.towerBody, this.mats.cyberTower);
      drum.position.set(0, 3.0, 0);
      drum.scale.set(1.9, 0.9, 1.9);
      drum.castShadow = true;
      g.add(drum);

      const dome = new THREE.Mesh(this.geoms.gazeboDome, roofMat);
      dome.position.set(0, 5.1, 0);
      dome.scale.set(1.38, 1.25, 1.38);
      dome.castShadow = true;
      g.add(dome);

      // Gleaming Brass Telescope angled toward the sky!
      const scope = new THREE.Mesh(this.geoms.logCyl, this.mats.goldMetal);
      scope.position.set(0, 7.1, 1.8);
      scope.rotation.x = 0.88;
      scope.scale.set(1.2, 1.5, 1.2);
      g.add(scope);

      // Rotating golden celestial armillary ring around dome
      const ring = new THREE.Mesh(this.geoms.haloRing, this.mats.neonGold);
      ring.position.set(0, 8.6, 0);
      ring.rotation.x = 1.1;
      g.add(ring);
      animables.push({ kind: 'spinFloat', obj: ring, baseY: 8.6, phase: wx + wz });

      this._addGlowSprite(g, 0, 8.6, 0, 4.2, true);
      this._addLightShaft(g, 0, 6.8, 0, 1.1, 1.2, true, shaftMeshes);
      lightAnchors.push({ x: worldX, y: wy + 5.0, z: worldZ, color: 0x78f7ef, intensity: 6.8, distance: 20 });
    } else if (st.type === 'waterwheelMill') {
      // Riverbank Timber Millhouse with Spinning Waterwheel!
      this._addBox(g, 4.6, 0.8, 4.2, 0, 0.4, 0, this.mats.slateStone);
      this._addBox(g, 4.2, 2.8, 3.6, 0, 2.15, 0, this.mats.alpineTimber);
      const rL = this._addBox(g, 3.4, 0.32, 4.5, -1.3, 4.4, 0, roofMat);
      rL.rotation.z = 0.65;
      const rR = this._addBox(g, 3.4, 0.32, 4.5, 1.3, 4.4, 0, roofMat);
      rR.rotation.z = -0.65;
      this._addBox(g, 1.05, 1.75, 0.2, 0, 1.65, 1.85, this.mats.warmDoor);

      gable(4.2, 3.55, 1.82, 3.58, this.mats.alpineTimber);
      // Spinning Wooden Waterwheel mounted on side wall!
      const wheel = new THREE.Group();
      const axleY = st.wheelOffset ? 1.36 + (0.22 - wy) / sc : 1.65;
      wheel.position.set(st.wheelOffset || 2.35, axleY, 0);
      if (st.wheelOffset) this._addBox(g, 1.6, 0.23, 0.23, 2.65, axleY, 0, this.mats.timber);
      const rim = new THREE.Mesh(this.geoms.wheelRing, this.mats.timber);
      rim.rotation.y = Math.PI / 2;
      wheel.add(rim);
      for (let i = 0; i < 6; i++) {
        const spoke = this._addBox(wheel, 0.25, 2.65, 0.14, 0, 0, 0, this.mats.timber);
        spoke.rotation.x = (i * Math.PI) / 6;
      }
      g.add(wheel);
      animables.push({ kind: 'spinX', obj: wheel, speed: 1.1, phase: wz });

      this._addGlowSprite(g, 0, 2.5, 2.1, 2.2, false);
      lightAnchors.push({ x: worldX, y: wy + 2.5, z: worldZ, color: 0xffd275, intensity: 4.6, distance: 14 });
    } else if (st.type === 'watchtower') {
      // Octopath Medieval Stone & Timber Frontier Lookout Tower!
      this._addBox(g, 3.4, 4.6, 3.4, 0, 2.3, 0, this.mats.slateStone);
      this._addBox(g, 4.3, 0.45, 4.3, 0, 4.75, 0, this.mats.timber);
      // 4 lookout corner posts + pitched watch roof
      for (const px of [-1.75, 1.75]) {
        for (const pz of [-1.75, 1.75]) {
          this._addBox(g, 0.28, 2.4, 0.28, px, 6.1, pz, this.mats.timber);
        }
      }
      const roof = new THREE.Mesh(this.geoms.spireRoof, roofMat);
      roof.position.set(0, 8.5, 0);
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(1.75, 0.95, 1.75);
      roof.castShadow = true;
      g.add(roof);

      // Fluttering pennant banner + warm lookout brazier lantern!
      this._addBox(g, 0.12, 2.1, 0.12, 0, 10.6, 0, this.mats.timber);
      this._addBox(g, 1.3, 0.55, 0.06, 0.7, 11.2, 0, dna.variant % 2 === 0 ? this.mats.bannerRose : this.mats.bannerSky);
      this._addBox(g, 0.45, 0.52, 0.45, 0, 5.5, 0, this.mats.lanternGlow, false, false);
      this._addGlowSprite(g, 0, 5.6, 0, 3.2, false);
      lightAnchors.push({ x: worldX, y: wy + 5.8, z: worldZ, color: 0xffc864, intensity: 5.8, distance: 17 });
    } else if (st.type === 'clocktower') {
      // Storybook Christendom Town-Square Clocktower!
      this._addBox(g, 4.0, 1.2, 4.0, 0, 0.6, 0, this.mats.abbeyStone);
      this._addBox(g, 3.2, 7.6, 3.2, 0, 4.8, 0, this.mats.abbeyStone);
      // 4 Glowing Golden Clock Faces!
      this._addBox(g, 2.25, 2.25, 0.18, 0, 7.2, 1.62, this.mats.clockFace, false, false);
      this._addBox(g, 2.25, 2.25, 0.18, 0, 7.2, -1.62, this.mats.clockFace, false, false);
      this._addBox(g, 0.18, 2.25, 2.25, 1.62, 7.2, 0, this.mats.clockFace, false, false);
      this._addBox(g, 0.18, 2.25, 2.25, -1.62, 7.2, 0, this.mats.clockFace, false, false);

      const spire = new THREE.Mesh(this.geoms.spireRoof, roofMat);
      spire.position.set(0, 10.6, 0);
      spire.rotation.y = Math.PI / 4;
      spire.scale.set(1.45, 1.5, 1.45);
      spire.castShadow = true;
      g.add(spire);
      this._addBox(g, 0.18, 1.35, 0.18, 0, 13.0, 0, this.mats.goldMetal);
      this._addBox(g, 0.78, 0.18, 0.18, 0, 13.25, 0, this.mats.goldMetal);
      this._addGlowSprite(g, 0, 7.3, 1.8, 3.2, false);
      lightAnchors.push({ x: worldX, y: wy + 7.4, z: worldZ, color: 0xffe082, intensity: 6.2, distance: 18 });
    } else if (st.type === 'greenhouse') {
      // Bright Solarpunk x Animal Crossing Botanical Glass Conservatory!
      const base = new THREE.Mesh(this.geoms.daisCylinder, this.mats.creamTrim);
      base.position.set(0, 0.55, 0);
      base.scale.set(1.28, 1.8, 1.28);
      base.castShadow = true;
      g.add(base);

      const glass = new THREE.Mesh(this.geoms.gazeboDome, this.mats.glassDome);
      glass.position.set(0, 0.95, 0);
      glass.scale.set(1.3, 1.45, 1.3);
      g.add(glass);

      // Decorative mint ribs & glowing flowers thriving inside the glass dome!
      for (let i = 0; i < 4; i++) {
        const rib = new THREE.Mesh(this.geoms.archNeonRing, this.mats.roofMint);
        rib.position.set(0, 1.0, 0);
        rib.rotation.y = (i * Math.PI) / 4;
        rib.scale.set(1.4, 1.5, 1.4);
        g.add(rib);
      }
      const innerBloom = new THREE.Mesh(this.geoms.smallSphere, this.mats.lotusPink);
      innerBloom.position.set(0, 2.0, 0);
      innerBloom.scale.set(2.4, 2.1, 2.4);
      g.add(innerBloom);
      this._addGlowSprite(g, 0, 2.6, 0, 3.6, true);
      lightAnchors.push({ x: worldX, y: wy + 2.6, z: worldZ, color: 0x7effe6, intensity: 5.2, distance: 15 });
    } else if (st.type === 'library') {
      // Warm Scholarly Christendom / Narnia Scriptorium Library!
      this._addBox(g, 5.6, 0.7, 4.6, 0, 0.35, 0, this.mats.abbeyStone);
      this._addBox(g, 5.1, 3.4, 4.1, 0, 2.3, 0, this.mats.abbeyStone);
      const rL = this._addBox(g, 3.8, 0.35, 5.0, -1.45, 4.9, 0, roofMat);
      rL.rotation.z = 0.62;
      const rR = this._addBox(g, 3.8, 0.35, 5.0, 1.45, 4.9, 0, roofMat);
      rR.rotation.z = -0.62;
      gable(5.1, 4, 1.9, 4.08, this.mats.abbeyStone);
      // Twin tall glowing stained-glass library windows + grand oak door
      this._addBox(g, 1.2, 2.2, 0.2, -1.45, 2.5, 2.1, this.mats.stainedGlass, false, false);
      this._addBox(g, 1.2, 2.2, 0.2, 1.45, 2.5, 2.1, this.mats.stainedGlass, false, false);
      this._addBox(g, 1.25, 2.0, 0.22, 0, 1.65, 2.08, this.mats.warmDoor);
      this._addGlowSprite(g, 0, 2.7, 2.3, 3.5, false);
      lightAnchors.push({ x: worldX, y: wy + 2.8, z: worldZ + 1.5, color: 0xffd780, intensity: 5.5, distance: 16 });
    } else if (st.type === 'wellPlaza') {
      // Cozy Storybook Wishing-Well & Village Gathering Spot!
      const curb = new THREE.Mesh(this.geoms.daisCylinder, this.mats.abbeyStone);
      curb.position.set(0, 0.55, 0);
      curb.scale.set(0.5, 1.8, 0.5);
      curb.castShadow = true;
      g.add(curb, this.models.spring.clone());
      const core = new THREE.Mesh(this.geoms.crystal, this.mats.crystalMat);
      core.position.set(0, 1.86, 0);
      core.scale.set(0.28, 0.48, 0.28);
      g.add(core);
      animables.push({ kind: 'crystal', obj: core, baseY: 1.86, phase: wz });
      dial(0, 1.86, 0, 0.5, 0.42, 0.94);
      strip(0, 3.88, 0, 0.1, 0.1, 2.61, true);
      this._addBox(g, 0.22, 2.4, 0.22, -1.05, 1.8, 0, this.mats.timber);
      this._addBox(g, 0.22, 2.4, 0.22, 1.05, 1.8, 0, this.mats.timber);
      const rL = this._addBox(g, 1.65, 0.2, 2.55, -0.62, 3.35, 0, roofMat);
      rL.rotation.z = 0.6;
      const rR = this._addBox(g, 1.65, 0.2, 2.55, 0.62, 3.35, 0, roofMat);
      rR.rotation.z = -0.6;
      this._addBox(g, 0.26, 0.34, 0.26, 0, 2.8, 0, this.mats.lanternGlow, false, false);
      this._addGlowSprite(g, 0, 2.8, 0, 2.1, false);
      lightAnchors.push({ x: worldX, y: wy + 2.8, z: worldZ, color: 0xffd578, intensity: 4.0, distance: 12 });
    } else if (st.type === 'solarGardenPod') {
      // Positive Cyberpunk Hover-Ring Bio-Pod & Sky-Garden!
      const pod = new THREE.Mesh(this.geoms.daisCylinder, this.mats.cyberTower);
      pod.position.set(0, 0.85, 0);
      pod.scale.set(0.85, 2.6, 0.85);
      pod.castShadow = true;
      g.add(pod);

      const ring = new THREE.Mesh(this.geoms.haloRing, this.mats.neonCyan);
      ring.position.set(0, 2.4, 0);
      ring.rotation.x = Math.PI / 2;
      g.add(ring);
      animables.push({ kind: 'spinFloat', obj: ring, baseY: 2.4, phase: wx });

      const holo = new THREE.Mesh(this.geoms.holoPlane, this.mats[dna.holo] || this.mats.holoSun);
      holo.position.set(0, 3.6, 0);
      g.add(holo);
      animables.push({ kind: 'holo', obj: holo, baseY: 3.6, phase: wz });

      this._addGlowSprite(g, 0, 3.4, 0, 3.4, true);
      lightAnchors.push({ x: worldX, y: wy + 3.2, z: worldZ, color: 0x6ef7ee, intensity: 5.2, distance: 15 });
    } else if (st.type === 'abbey') {
      dial(0, 4.94, 3.32, 1.04, 0.12);
      dial(0, 9.17, -1.8, 2.85, 0.11, Math.PI / 2);
      // The rose window sits above the portal, framed by two copper spires.
      gable(5.87, 4.9, 2.17, 5.98, this.mats.abbeyStone);
      this._addBox(g, 7.2, 1.0, 7.6, 0, 0.35, 0, this.mats.abbeyStone);

      this._addBox(g, 5.8, 4.1, 6.0, 0, 2.85, 0, this.mats.abbeyStone);
      const rLeft = this._addBox(g, 4.3, 0.36, 7.0, -1.68, 5.85, 0, this.mats.roofMint);
      rLeft.rotation.z = 0.64;
      const rRight = this._addBox(g, 4.3, 0.36, 7.0, 1.68, 5.85, 0, this.mats.roofMint);
      rRight.rotation.z = -0.64;
      this._addBox(g, 0.45, 0.45, 7.2, 0, 7.15, 0, this.mats.goldMetal);

      const belfry = new THREE.Mesh(this.geoms.towerBody, this.mats.abbeyStone);
      belfry.position.set(0, 6.8, -1.8);
      belfry.castShadow = true;
      g.add(belfry);
      const spire = new THREE.Mesh(this.geoms.spireRoof, roofMat);
      spire.position.set(0, 10.65, -1.8);
      spire.scale.set(1.05, 1.25, 1.05);
      spire.castShadow = true;
      g.add(spire);

      this._addBox(g, 0.2, 1.6, 0.2, 0, 12.7, -1.8, this.mats.goldMetal);
      this._addBox(g, 0.95, 0.2, 0.2, 0, 12.95, -1.8, this.mats.goldMetal);
      for (const side of [-1, 1]) {
        const x = side * 2.82;
        strip(x + 0.52 * side, 2.94, 3.48, 0.06, 3.32, 0.05, true);
        strip(side * 1.68, 5.85, 3.52, 4.29, 0.086, 0.05).rotation.z = -side * 0.64;
        strip(side * 0.86, 1.87, 3.38, 0.055, 2.10, 0.05);
        strip(side * 1.62, 3.72, 3.12, 0.062, 1.06, 0.05, true);
        this._addBox(g, 1.24, 5.76, 1.37, x, 3.44, 2.76, this.mats.abbeyStone);
        for (const y of [1, 4.82, 6.25]) {
          this._addBox(g, 1.44, 0.16, 1.54, x, y, 2.76, this.mats.creamTrim);
        }
        this._addBox(g, 1.34, 0.08, 1.52, x, 4.66, 2.76, this.mats.neonCyan, false);
        this._addBox(g, 0.54, 0.98, 0.11, x, 5.55, 3.47, this.mats.stainedGlass, false);
        const pennant = new THREE.Mesh(this.geoms.panel, this.mats.pennant);
        pennant.position.set(x, 3.14, 3.49);
        pennant.scale.set(1, 2.82, 1);
        g.add(pennant);
        const cap = new THREE.Mesh(this.geoms.spireRoof, this.mats.roofMint);
        cap.position.set(x, 7.65, 2.76);
        cap.scale.set(0.66, 1, 0.66);
        cap.castShadow = true;
        g.add(cap);
        this._addBox(g, 0.1, 0.7, 0.1, x, 9.14, 2.76, this.mats.goldMetal);
        this._addBox(g, 0.14, 3.4, 0.2, side * 1.61, 2.45, 3, this.mats.creamTrim);
        this._addBox(g, 0.47, 1.63, 0.18, side * 1.98, 2.42, 3.03, this.mats.stainedGlass, false);
        this._addBox(g, 0.25, 2.43, 0.44, side * 0.96, 2, 3.16, this.mats.creamTrim);
        this._addBox(g, 1.58, 0.17, 0.37, side * 0.62, 3.48, 3.21, this.mats.goldMetal).rotation.z = -side * 0.55;
      }
      const rose = new THREE.Mesh(this.geoms.panel, this.mats.rose);
      rose.position.set(0, 4.94, 3.16);
      rose.scale.set(2.28, 2.28, 1);
      const rim = new THREE.Mesh(this.geoms.roseRim, this.mats.goldMetal);
      rim.position.copy(rose.position);
      rim.position.z += 0.02;
      g.add(rose, rim);
      for (let i = 0; i < 3; i++) {
        strip(0, 0.47 + 0.17 * i, 4.79 - 0.38 * i, 2.72 - 0.28 * i, 0.041, 0.02, i === 1);
        this._addBox(g, 3.2 - 0.28 * i, 0.2, 0.4, 0, 0.43 + 0.17 * i, 4.58 - 0.38 * i, this.mats.creamTrim);
      }
      this._addBox(g, 0.2, 2.2, 2.1, 2.94, 3.1, 0, this.mats.stainedGlass, false, false);
      this._addBox(g, 0.2, 2.2, 2.1, -2.94, 3.1, 0, this.mats.stainedGlass, false, false);
      this._addBox(g, 1.8, 2.36, 0.24, 0, 2.0, 3.0, this.mats.warmDoor);
      this._addGlowSprite(g, 0, 4.94, 3.35, 3.4, false);
      this._addLightShaft(g, 0.7, 5.4, 3.6, 1.2, 1.1, false, shaftMeshes);
      lightAnchors.push({ x: worldX, y: wy + 3.8, z: worldZ + 2.4, color: 0xffd57a, intensity: 7.2, distance: 20 });
    } else if (st.type === 'cottage') {
      // Multi-Variant Octopath x Mario Cottage / Chalet / Turret Manor!
      const isTall = dna.variant === 2;
      const bodyH = isTall ? 3.8 : 2.7;
      this._addBox(g, 4.3, 0.65, 3.9, 0, 0.32, 0, this.mats.abbeyStone);
      this._addBox(g, 3.9, bodyH, 3.5, 0, 0.5 + bodyH * 0.5, 0, wallMat);

      const roofY = bodyH + 1.45;
      const rL = this._addBox(g, 3.2, 0.3, 4.35, -1.2, roofY, 0, roofMat);
      rL.rotation.z = 0.68;
      const rR = this._addBox(g, 3.2, 0.3, 4.35, 1.2, roofY, 0, roofMat);
      rR.rotation.z = -0.68;
      this._addBox(g, 0.32, 0.32, 4.48, 0, roofY + 1.0, 0, this.mats.timber);

      gable(3.9, bodyH + 0.5, 1.86, 3.49, this.mats.creamTrim);
      // Variant 1: Side garden wing!
      if (dna.variant === 1) {
        this._addBox(g, 2.1, 2.1, 2.4, 2.6, 1.35, -0.3, wallMat);
        const wRoof = this._addBox(g, 2.5, 0.26, 2.8, 2.6, 2.7, -0.3, roofMat);
        wRoof.rotation.z = -0.35;
      }
      // Variant 3: Cute corner storybook turret!
      if (dna.variant === 3) {
        const tur = new THREE.Mesh(this.geoms.towerTop, wallMat);
        tur.position.set(-2.1, 2.3, 1.2);
        tur.scale.set(0.95, 1.15, 0.95);
        tur.castShadow = true;
        g.add(tur);
        const tCap = new THREE.Mesh(this.geoms.spireRoof, roofMat);
        tCap.position.set(-2.1, 5.0, 1.2);
        tCap.scale.set(0.75, 0.85, 0.75);
        g.add(tCap);
      }

      this._addBox(g, 1.1, 1.7, 0.2, 0, 1.45, 1.76, this.mats.warmDoor);
      const awning = this._addBox(g, 1.65, 0.16, 0.85, 0, 2.45, 2.1, awningMat);
      awning.rotation.x = 0.35;
      strip(0, 2.31, 2.51, 1.68, 0.052, 0.055, dna.variant % 2 === 0);
      dial(0, roofY, 1.82, 0.43, 0.19);
      strip(0, 0.56, 1.96, 3.98, 0.045, 0.05);
      this._addBox(g, 0.26, 0.34, 0.26, 1.0, 2.25, 1.95, this.mats.lanternGlow, false, false);
      this._addGlowSprite(g, 1.0, 2.25, 2.02, 1.9, false);

      if (dna.hasChimney !== false) {
        this._addBox(g, 0.78, 2.1, 0.78, 1.15, roofY + 0.15, -0.65, this.mats.abbeyStone);
        const puff = new THREE.Mesh(this.geoms.smallSphere, this.mats.smokePuff);
        puff.position.set(1.15, roofY + 1.6, -0.65);
        g.add(puff);
        animables.push({ kind: 'smoke', obj: puff, baseY: roofY + 1.35, baseX: 1.15, phase: wx + wz });
      }
      lightAnchors.push({ x: worldX, y: wy + 2.3, z: worldZ, color: 0xffcf70, intensity: 4.5, distance: 13 });
    } else if (st.type === 'cyberArch') {
      for (const sx of [-2.35, 2.35]) {
        const col = new THREE.Mesh(this.geoms.octPillar, this.mats.cyberTower);
        col.position.set(sx, 2.05, 0);
        col.scale.set(1.75, 1.05, 1.75);
        col.castShadow = true;
        g.add(col);
      }
      const arch = new THREE.Mesh(this.geoms.archTorus, this.mats.cyberTower);
      arch.position.set(0, 3.45, 0);
      g.add(arch);
      const neonArch = new THREE.Mesh(this.geoms.archNeonRing, this.mats.neonCyan);
      neonArch.position.set(0, 3.45, 0);
      g.add(neonArch);
      const holo = new THREE.Mesh(this.geoms.holoPlane, this.mats[dna.holo] || this.mats.holoCross);
      holo.position.set(0, 3.15, 0);
      g.add(holo);
      animables.push({ kind: 'holo', obj: holo, baseY: 3.15, phase: wx });
      this._addGlowSprite(g, 0, 3.15, 0, 3.8, true);
      lightAnchors.push({ x: worldX, y: wy + 3.5, z: worldZ, color: 0x66fff3, intensity: 6.0, distance: 16 });
    } else if (st.type === 'cyberSpire') {
      const baseDais = new THREE.Mesh(this.geoms.daisCylinder, this.mats.abbeyStone);
      baseDais.position.set(0, 0.35, 0);
      baseDais.scale.set(1.25, 1.4, 1.25);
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
      this._addGlowSprite(g, 0, 10.7, 0, 5.4, true);
      this._addLightShaft(g, 0, 8.2, 0, 1.35, 1.4, true, shaftMeshes);
      lightAnchors.push({ x: worldX, y: wy + 5.8, z: worldZ, color: 0x73f7ef, intensity: 7.5, distance: 22 });
    } else if (st.type === 'crystalShrine') {
      const dais = new THREE.Mesh(this.geoms.daisCylinder, this.mats.abbeyStone);
      dais.position.set(0, 0.32, 0);
      g.add(dais);
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const p = new THREE.Mesh(this.geoms.octPillar, this.mats.abbeyStone);
        p.position.set(Math.cos(ang) * 1.95, 1.1, Math.sin(ang) * 1.95);
        p.scale.set(0.85, 0.52, 0.85);
        g.add(p);
      }
      const cry = new THREE.Mesh(this.geoms.crystal, this.mats.crystalMat);
      cry.position.set(0, 2.75, 0);
      cry.scale.set(1.0, 1.65, 1.0);
      g.add(cry);
      animables.push({ kind: 'crystal', obj: cry, baseY: 2.75, phase: wx });
      this._addGlowSprite(g, 0, 2.75, 0, 3.8, true);
      this._addLightShaft(g, 0, 4.6, 0, 0.8, 1.0, true, shaftMeshes);
      lightAnchors.push({ x: worldX, y: wy + 2.8, z: worldZ, color: 0x5ff7ec, intensity: 6.0, distance: 16 });
    } else if (st.type === 'stoneArch') {
      for (const sx of [-2.1, 2.1]) {
        const col = new THREE.Mesh(this.geoms.octPillar, this.mats.abbeyStone);
        col.position.set(sx, 1.6, 0);
        col.scale.set(1.8, 1.1, 1.8);
        g.add(col);
      }
      const arch = new THREE.Mesh(this.geoms.archTorus, this.mats.abbeyStone);
      arch.position.set(0, 3.1, 0);
      arch.scale.set(0.9, 0.9, 1.05);
      g.add(arch);
      this._addGlowSprite(g, 0, 5.25, 0, 2.8, false);
    } else if (st.type === 'bellPavilion') {
      const dais = new THREE.Mesh(this.geoms.daisCylinder, this.mats.abbeyStone);
      dais.position.set(0, 0.35, 0);
      dais.scale.set(1.1, 1.1, 1.1);
      g.add(dais);
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const p = new THREE.Mesh(this.geoms.octPillar, this.mats.creamTrim);
        p.position.set(Math.cos(ang) * 1.9, 1.95, Math.sin(ang) * 1.9);
        p.scale.set(0.75, 1.05, 0.75);
        g.add(p);
      }
      const dome = new THREE.Mesh(this.geoms.gazeboDome, roofMat);
      dome.position.set(0, 3.35, 0);
      dome.scale.set(1.22, 1.15, 1.22);
      dome.castShadow = true;
      g.add(dome);
      const bell = new THREE.Mesh(this.geoms.spireRoof, this.mats.goldMetal);
      bell.position.set(0, 2.45, 0);
      bell.scale.set(0.28, 0.28, 0.28);
      g.add(bell);
      this._addGlowSprite(g, 0, 2.55, 0, 2.9, false);
      lightAnchors.push({ x: worldX, y: wy + 2.7, z: worldZ, color: 0xffe082, intensity: 5.0, distance: 15 });
    }
  }

  _buildProp(pr, wx, wy, wz, worldX, worldZ, parent, animables, lightAnchors) {
    const g = new THREE.Group();
    g.position.set(wx, wy - 0.1, wz);
    g.rotation.y = pr.rot || 0;
    const sc = pr.scale || 1.0;
    parent.add(g);

    if (this.models[pr.type]) {
      g.add(this.models[pr.type].clone());
      if (pr.type === 'relay') {
        this._addGlowSprite(g, 0, 2.2, 0, 2.6, true);
        lightAnchors.push({ x: worldX, y: wy + 2.1, z: worldZ, color: 0x44f5f5, intensity: 4, distance: 9 });
      } else if (pr.type === 'solarTree') {
        g.scale.setScalar(sc);
        this._addGlowSprite(g, 0, 4.18, 0, 3.2);
        animables.push({ kind: 'spinY', obj: g, phase: pr.rot, speed: 0.046 });
        lightAnchors.push({ x: worldX, y: wy + 2.6 * sc, z: worldZ, color: 0x55fddd, intensity: 5, distance: 10 });
      } else if (pr.type === 'kiosk') {
        lightAnchors.push({ x: worldX, y: wy + 2, z: worldZ, color: 0xe43c91, intensity: 3, distance: 6 });
      }
    } else if (pr.type === 'lamppost') {
      g.add(this.models.lantern.clone());
      this._addGlowSprite(g, 0, 3.51, 0, 3.2);
      lightAnchors.push({ x: worldX, y: wy + 3.42, z: worldZ, color: 0xffad46, intensity: 6.8, distance: 16 });
    } else if (pr.type === 'lanternPost') {
      this._addBox(g, 0.18, 2.7, 0.18, 0, 1.35, 0, this.mats.timber);
      this._addBox(g, 0.9, 0.14, 0.14, 0.35, 2.55, 0, this.mats.timber);
      this._addBox(g, 0.32, 0.42, 0.32, 0.65, 2.15, 0, this.mats.lanternGlow, false, false);
      this._addGlowSprite(g, 0.65, 2.15, 0, 2.3, false);
      lightAnchors.push({ x: worldX, y: wy + 2.3, z: worldZ, color: 0xffd272, intensity: 4.5, distance: 13 });
    } else if (pr.type === 'boulder') {
      const rock = new THREE.Mesh(this.geoms.boulder, this.mats.mossRock);
      rock.position.set(0, 0.45 * sc, 0);
      rock.scale.set(sc * 1.25, sc * 0.85, sc * 1.05);
      rock.castShadow = true;
      rock.receiveShadow = true;
      g.add(rock);
      const moss = new THREE.Mesh(this.geoms.boulder, this.mats.mossCap);
      moss.position.set(0.08, 0.72 * sc, 0);
      moss.scale.set(sc * 0.9, sc * 0.45, sc * 0.8);
      g.add(moss);
    } else if (pr.type === 'cairn') {
      // Stacked alpine trail cairn stones!
      for (let i = 0; i < 3; i++) {
        const s = (0.72 - i * 0.18) * sc;
        const st = new THREE.Mesh(this.geoms.boulder, this.mats.mossRock);
        st.position.set(0, 0.28 + i * 0.48 * sc, 0);
        st.scale.set(s * 1.15, s * 0.62, s);
        st.castShadow = true;
        g.add(st);
      }
    } else if (pr.type === 'fallenLog') {
      const log = new THREE.Mesh(this.geoms.logCyl, this.mats.timber);
      log.rotation.z = Math.PI / 2;
      log.position.set(0, 0.32, 0);
      log.scale.set(sc, sc, sc);
      log.castShadow = true;
      g.add(log);
    } else if (pr.type === 'bench') {
      this._addBox(g, 1.9, 0.14, 0.62, 0, 0.62, 0, this.mats.timber);
      this._addBox(g, 1.9, 0.52, 0.12, 0, 1.02, -0.26, this.mats.timber);
      this._addBox(g, 0.14, 0.6, 0.56, -0.78, 0.3, 0, this.mats.darkIron);
      this._addBox(g, 0.14, 0.6, 0.56, 0.78, 0.3, 0, this.mats.darkIron);
    } else if (pr.type === 'signpost') {
      this._addBox(g, 0.16, 2.1, 0.16, 0, 1.05, 0, this.mats.darkIron);
      this._addBox(g, 0.037, 1.14, 0.032, 0, 0.575, 0.085, this.mats.neonCyan, false, false);
      this._addBox(g, 0.18, 0.085, 0.18, 0, 2.09, 0, this.mats.neonPink, false, false);
      this._addBox(g, 1.15, 0.34, 0.1, 0.3, 1.75, 0.11, this.mats.signRight);
      this._addBox(g, 1.05, 0.32, 0.1, -0.25, 1.32, 0.11, this.mats.signLeft);
    } else if (pr.type === 'crates') {
      this._addBox(g, 0.78, 0.78, 0.78, -0.35, 0.42, 0, this.mats.timber);
      const brl = new THREE.Mesh(this.geoms.barrelCyl, this.mats.warmDoor);
      brl.position.set(0.45, 0.42, 0.15);
      brl.castShadow = true;
      g.add(brl);
      this._addBox(g, 0.52, 0.32, 0.52, -0.32, 0.96, 0, this.mats.roofPink);
    } else if (pr.type === 'hayBale') {
      const h1 = new THREE.Mesh(this.geoms.hayCyl, this.mats.hayGold);
      h1.rotation.z = Math.PI / 2;
      h1.position.set(0, 0.6, 0);
      h1.castShadow = true;
      g.add(h1);
      const h2 = new THREE.Mesh(this.geoms.hayCyl, this.mats.hayGold);
      h2.rotation.z = Math.PI / 2;
      h2.position.set(0.35, 0.6, 1.15);
      h2.rotation.y = 0.4;
      g.add(h2);
    } else if (pr.type === 'planter') {
      this._addBox(g, 1.6, 0.58, 0.95, 0, 0.32, 0, this.mats.abbeyStone);
      this._addBox(g, 1.4, 0.32, 0.75, 0, 0.72, 0, this.mats.mossCap);
      this._addBox(g, 0.25, 0.25, 0.25, -0.4, 0.96, 0, this.mats.roofPink);
      this._addBox(g, 0.25, 0.25, 0.25, 0.1, 0.96, 0.1, this.mats.hayGold);
      this._addBox(g, 0.25, 0.25, 0.25, 0.45, 0.96, -0.05, this.mats.roofLavender);
    } else if (pr.type === 'crystalCluster') {
      for (let i = 0; i < 3; i++) {
        const c = new THREE.Mesh(this.geoms.crystal, this.mats.crystalMat);
        c.position.set((i - 1) * 0.42, 0.55 + (i === 1 ? 0.3 : 0), (i % 2) * 0.2);
        c.scale.set(0.42, 0.95 + (i === 1 ? 0.4 : 0), 0.42);
        c.rotation.z = (i - 1) * 0.25;
        g.add(c);
      }
      this._addGlowSprite(g, 0, 1.1, 0, 2.4, true);
    } else if (pr.type === 'holoSign') {
      const ped = new THREE.Mesh(this.geoms.daisCylinder, this.mats.cyberTower);
      ped.position.set(0, 0.3, 0);
      ped.scale.set(0.24, 1.0, 0.24);
      g.add(ped);
      const holo = new THREE.Mesh(this.geoms.holoPlane, this.mats[pr.holo] || this.mats.holoSun);
      holo.position.set(0, 2.05, 0);
      holo.scale.set(0.88, 0.88, 1);
      g.add(holo);
      animables.push({ kind: 'holo', obj: holo, baseY: 2.05, phase: wx + wz * 1.5 });
      this._addGlowSprite(g, 0, 2.05, 0, 2.5, true);
      lightAnchors.push({ x: worldX, y: wy + 2.1, z: worldZ, color: 0x73f7ef, intensity: 4.2, distance: 12 });
    } else if (pr.type === 'lilyPad' || pr.type === 'waterLantern') {
      g.position.y = wy;
      const pad = new THREE.Mesh(this.geoms.lilyDisc, this.mats.lilyPad);
      g.add(pad);
      if (pr.type === 'waterLantern') {
        const bulb = new THREE.Mesh(this.geoms.lanternBulb, this.mats.lanternGlow);
        bulb.position.set(0, 0.28, 0);
        bulb.scale.set(0.75, 0.85, 0.75);
        g.add(bulb);
        this._addGlowSprite(g, 0, 0.35, 0, 1.9, false);
      } else {
        const lotus = new THREE.Mesh(this.geoms.smallSphere, this.mats.lotusPink);
        lotus.position.set(0.08, 0.14, 0.04);
        lotus.scale.set(0.55, 0.42, 0.55);
        g.add(lotus);
      }
    }
    return g;
  }
}
