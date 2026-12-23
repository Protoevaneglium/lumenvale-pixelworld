import * as THREE from 'three';
import { createRng, hashCoords } from './Noise.js';
import { model, mint, rose, honey } from './Relics.js';
import { CHUNK_WORLD_SIZE } from './SitePlan.js';

const steel = '#22294b', pearl = '#becddd', gold = '#d48b46', glass = '#23597a';
const radius = 26;

// A district occupies the sky over several chunks. Choose at most one anchor
// per 4x4 region and leave a clear buffer around the Commons.
export function planDistrict({ cx, cz, biomeId, structures, heights }, generator) {
  const { seed } = generator;
  const commons = cx === 0 && cz === -1;
  const roll = hashCoords(cx, cz, seed ^ 0x82a4);
  if (!commons) {
    if (Math.abs(cx) < 4 && Math.abs(cz) < 4) return null;
    if (cx % 4 || cz % 4) return null;
    if (biomeId !== 'NEON_SANCTUM' && (structures.length < 2 || roll % 3)) return null;
  }
  const rng = createRng(roll);
  const towers = [];
  const phase = commons ? 0 : rng() * Math.PI * 2;
  // Sample under the entire ring, including neighbouring chunks that may
  // never have been visited. No extra chunks are generated or saved.
  const ground = (angle, distance) => generator.sampleWorldHeight(
    CHUNK_WORLD_SIZE * (cx + 0.5) + Math.sin(angle) * distance,
    CHUNK_WORLD_SIZE * cz + Math.cos(angle) * distance
  );
  let altitude = Math.max(commons ? 22 : 27, Math.max(...heights) + 13);
  for (let i = 0; i < 32; i++) altitude = Math.max(altitude, ground(i * Math.PI / 16, radius) + 13);
  for (let i = 0; i < 8; i++) {
    if (i === 0 || (i % 2 && rng() < 0.45)) continue;
    const a = phase + i * Math.PI / 4;
    const r = radius + 7;
    const variant = Math.floor(rng() * 3);
    const height = 0.65 + rng() * 0.74;
    altitude = Math.max(altitude, ground(a, r) + 9 + 6.1 * height);
    towers.push({
      x: Math.sin(a) * r, z: Math.cos(a) * r, yaw: a, height, variant,
    });
  }
  return { towers, altitude };
}

export function planIsland({ cx, cz, biomeId, heights }, seed) {
  if (Math.max(Math.abs(cx), Math.abs(cz)) <= 2) return null;
  if (hashCoords(cx, cz, seed + 861) % (biomeId === 'NEON_SANCTUM' ? 9 : 27)) return null;
  // Leave a buffer around every possible rail loop, even at negative indices.
  const dx = cx - 4 * Math.round(cx / 4);
  const dz = cz + 0.5 - 4 * Math.round((cz + 0.5) / 4);
  if (Math.hypot(dx, dz) * CHUNK_WORLD_SIZE < radius + 21) return null;
  return Math.max(34 + hashCoords(cx, cz, seed) % 11, Math.max(...heights) + 19);
}

function viaduct({ ring, round, box }) {
  ring(steel, 0, 0, 0, radius, 0.64, Math.PI / 2);
  ring(pearl, 0, 0.24, 0, radius, 0.69, Math.PI / 2);
  ring(mint, 0, 0.1, 0, radius + 0.7, 0.09, Math.PI / 2);
  ring(rose, 0, -0.49, 0, radius + 0.39, 0.055, Math.PI / 2);
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    const x = radius * Math.sin(a), z = radius * Math.cos(a);
    box(steel, x, -0.22, z, 0.41, 1.15, 1.83, 0, a);
    if (i % 2) continue;
    round(steel, x, -1.15, z, 1.48, 0.58, 1.16);
    round(mint, x, -1.76, z, 0.69, 0.63, 0.16);
    round(gold, x, -1.99, z, 0.56, 0.09, 0.38);
  }
}

function carriage({ box, round }) {
  box(steel, 0, 1.12, 0, 4.3, 0.42, 1.64);
  box(pearl, 0, 1.56, 0, 4.78, 0.64, 1.93);
  box(steel, 0, 2.13, 0, 4.65, 0.73, 1.84);
  box(pearl, 0, 2.59, 0, 4.6, 0.22, 1.93);
  box(steel, 0, 2.79, 0, 2.42, 0.2, 1.4);
  for (const side of [-1, 1]) {
    box(rose, 0, 1.5, side * 0.98, 4.75, 0.13, 0.04);
    box(pearl, side * 2.25, 2.15, 0, 0.13, 0.82, 1.95);
    for (let i = -2; i <= 2; i++) {
      box(i === 0 ? honey : mint, i * 0.86, 2.12, side * 0.94, 0.65, 0.44, 0.03);
    }
    round(honey, 2.41, 1.57, side * 0.63, 0.14, 0.14, 0.09, 8, 0, 0, Math.PI / 2);
  }
}

// Staggered glass blocks, planted terraces and a luminous transmitter mast.
function tower({ box, round, ring, gem, pane }, variant, mobile) {
  const accent = [mint, rose, honey][variant];
  const rng = createRng(123 + variant);
  round(steel, 0, -3, 0, 4.55, 1.68, 3.5);
  round(accent, 0, -4.83, 0, 1.8, 1.63, 0.2);
  round(steel, 0, -5.48, 0, 1.6, 0.5, 1.19);
  round(pearl, 0, -1.02, 0, 4.46, 4.72, 0.57);
  ring(mint, 0, -1.31, 0, 4.61, 0.1, Math.PI / 2);
  // Each platform has a short illuminated concourse to the outer rail.
  box(steel, 0, -0.44, -4.98, 2.55, 0.77, 3.68);
  box(pearl, 0, -0.05, -4.98, 2.74, 0.22, 3.68);
  for (const s of [-1, 1]) box(accent, s * 1.35, 0, -4.98, 0.13, 0.13, 3.68);
  for (const [x, z, w, h] of [[0,0,3.74,15],[-2.18,-1.16,2.14,8],[2.05,0.95,1.93,11]]) {
    box(steel, x, h / 2 - 0.9, z, w, h, w);
    const edge = w / 2;
    for (const s of [-1, 1]) {
      box(glass, x, h / 2 - 0.9, z + s * edge, w * 0.82, h - 0.4, 0.05);
      box(glass, x + s * edge, h / 2 - 0.9, z, 0.05, h - 0.4, w * 0.82);
      box(accent, x + s * edge, h * 0.57, z + s * edge, 0.15, h * 0.72, 0.15);
      for (let j = 0; j < h - 1; j++) {
        const tint = rng() < 0.37 ? (j % 3 ? honey : mint) : '#6283a5';
        const length = w * (0.22 + rng() * 0.45);
        const wx = x + (rng() - 0.5) * (w * 0.79 - length);
        const side = j % 3 ? '#719bba' : accent;
        // Distant window strips only need the outward face.
        if (mobile) {
          pane(tint, wx, j, z + s * (edge + 0.08), length, 0.24, s > 0 ? 0 : Math.PI);
          pane(side, x + s * (edge + 0.08), j, z, w * 0.72, 0.14, s * Math.PI / 2);
        } else {
          box(tint, wx, j, z + s * (edge + 0.06), length, 0.24, 0.045);
          box(side, x + s * (edge + 0.06), j, z, 0.045, 0.14, w * 0.72);
        }
      }
    }
    box(pearl, x, h - 0.87, z, w + 0.26, 0.4, w + 0.26);
    box(accent, x, h - 1.25, z, w + 0.29, 0.17, w + 0.29);
    for (let j = 0; j < 4; j++) {
      const dy = 0.6 + rng();
      round(j % 2 ? '#298878' : '#81bd51', x + (rng() - 0.5) * w, h - 0.7 + dy * 0.5,
        z + (rng() - 0.5) * w, 0.08, 0.46, dy, 6);
    }
  }
  box(steel, 0, 15.2, 0, 1.9, 2.4, 1.88);
  round(pearl, 0, 17.9, 0, 0.055, 0.19, 4.1);
  gem(rose, 0, 20.1, 0, 0.22, 0.49, 0.22);
  if (variant === 0) {
    ring(accent, 0, 15.6, 0, 2.8, 0.13, Math.PI / 2);
    ring(gold, 0, 16.1, 0, 2.2, 0.09, Math.PI / 2);
  }
}

export class SkyDistrict {
  constructor(mobile = false) {
    this.mobile = mobile;
    this.track = model('Skyrail', viaduct, mobile);
    this.car = model('Carriage', carriage);
    this.towers = [0,1,2].map(i => model('Sky garden', parts => tower(parts, i, mobile), mobile));
    for (const asset of [this.track, this.car, ...this.towers]) {
      for (const mesh of asset.children) {
        // Keep the high skyline visible through the low valley mist.
        mesh.castShadow = mesh.receiveShadow = false;
        mesh.material.onBeforeCompile = shader => {
          shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>',
            '#include <fog_vertex>\n#ifdef USE_FOG\n vFogDepth *= mix(0.57, 1.0, smoothstep(65., 102., vFogDepth));\n#endif');
        };
      }
    }
  }

  build(plan, group, animables) {
    const district = new THREE.Group();
    district.position.set(CHUNK_WORLD_SIZE / 2, plan.altitude, 0);
    group.add(district);
    district.add(this.track.clone());
    for (const t of plan.towers) {
      const spire = this.towers[t.variant].clone();
      spire.position.set(t.x, 0, t.z);
      spire.scale.y = t.height;
      spire.rotation.y = t.yaw;
      district.add(spire);
    }
    for (let train = 0; train < 2; train++) {
      const pivot = new THREE.Group();
      district.add(pivot);
      if (this.mobile) {
        // All cars share one pivot. Submit the three copies together for
        // each material and leave the pivot free to orbit.
        for (const part of this.car.children) {
          const cars = new THREE.InstancedMesh(part.geometry, part.material, 3);
          for (let i = 0; i < 3; i++) {
            const a = -i * 5.14 / radius;
            const matrix = new THREE.Matrix4().makeRotationY(a);
            matrix.setPosition(Math.sin(a) * radius, 0, Math.cos(a) * radius);
            cars.setMatrixAt(i, matrix);
          }
          pivot.add(cars);
        }
      } else {
        for (let i = 0; i < 3; i++) {
          const car = this.car.clone();
          const a = -i * 5.14 / radius;
          car.position.set(Math.sin(a) * radius, 0, Math.cos(a) * radius);
          car.rotation.y = a;
          pivot.add(car);
        }
      }
      animables.push({ kind: 'spinY', obj: pivot, phase: train * Math.PI - 0.8, speed: 0.19 });
    }
  }
}
