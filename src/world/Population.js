import * as THREE from 'three';
import { characterRow, characterMaterial } from '../engine/CharacterAtlas.js';
import { planInhabitants } from './Inhabitants.js';
import { siteQueries, WATER_LEVEL, CHUNK_WORLD_SIZE } from './SitePlan.js';

const speeds = { duck: 0.44, hare: 1.1, fox: 1.25, butterfly: 0.54, drone: 0.92 };

// One atlas draw and one soft footprint draw per populated chunk.
export class Population {
  constructor(glow) {
    this.firefly = characterRow('firefly').index;
    this.dummy = new THREE.Object3D();
    this.up = new THREE.Vector3(0, 1, 0);
    this.normal = new THREE.Vector3();
    this.material = characterMaterial();
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: glow, transparent: true, opacity: 0.82, color: '#190e30',
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
    });
    this.shadowGeom = new THREE.PlaneGeometry().rotateX(-Math.PI / 2);
  }

  updateLighting(lighting) {
    this.hour = lighting.timeOfDay;
    this.material.color.copy(lighting.hemiLight.color).lerp(lighting.sunLight.color, 0.5)
      .multiplyScalar(0.58 + lighting.sunLight.intensity * 0.22);
  }

  build(chunk, seed, group, disposable) {
    const actors = planInhabitants(chunk, seed);
    if (!actors.length) return null;
    const { firefly, dummy, up, normal } = this;
    const { height } = siteQueries(chunk);
    const geom = new THREE.PlaneGeometry();
    disposable.push(geom);
    const pose = new THREE.InstancedBufferAttribute(new Float32Array(3 * actors.length), 3);
    geom.setAttribute('pose', pose);
    const figures = new THREE.InstancedMesh(geom, this.material, actors.length);
    const shadows = new THREE.InstancedMesh(this.shadowGeom, this.shadowMat, actors.length);
    figures.name = 'Residents and wildlife';
    group.add(figures, shadows);
    for (const p of actors) {
      const row = characterRow(p.kind, p.phase < 0.48 && (chunk.cx !== 0 || chunk.cz !== 0));
      p.size = row.height * p.scale;
      p.row = row.index;
      p.facing = p.phase * Math.PI * 2;
      p.travel = p.distance / (speeds[p.kind] || 0.83);
      p.pause = p.kind === 'butterfly' ? 0.15 : 1.3 + p.phase * 2.2;
    }
    // A moving group needs bounds covering its entire route.
    figures.boundingSphere = new THREE.Sphere(new THREE.Vector3(CHUNK_WORLD_SIZE / 2, 10, CHUNK_WORLD_SIZE / 2), 35);
    shadows.boundingSphere = figures.boundingSphere;
    return (elapsed, yaw) => {
      for (let i = 0; i < actors.length; i++) {
        const p = actors[i], { a, b, kind, size } = p;
        const half = p.travel + p.pause;
        const cycle = (elapsed + p.phase * 2 * half) % (2 * half);
        const moving = (cycle % half) < p.travel;
        const t = Math.min(1, (cycle % half) / (p.travel || 1));
        const progress = cycle < half ? t : 1 - t;
        const x = a.lx + (b.lx - a.lx) * progress, z = a.lz + (b.lz - a.lz) * progress;
        const ground = kind === 'duck' ? WATER_LEVEL + 0.025 : height(x, z);
        const beat = elapsed * (kind === 'butterfly' ? 16 : 7) + p.phase * 30;
        const step = Math.floor(beat) % 4;
        const stride = moving || kind === 'butterfly';
        const frame = stride ? (kind === 'butterfly' ? step : [0, 1, 0, 2][step]) : beat % 24 < 1.2 ? 3 : 0;
        let lift = 0;
        if (kind === 'drone') lift = 1.05 + Math.sin(beat * 0.35) * 0.13;
        if (kind === 'butterfly') lift = 0.65 + Math.sin(beat * 0.18) * 0.33;
        if (kind === 'hare' && moving) lift = 0.22 * Math.abs(Math.sin(beat * 0.65));
        const dx = (b.lx - a.lx) * Math.cos(yaw) - (b.lz - a.lz) * Math.sin(yaw);
        const right = p.distance ? (dx >= 0) === (cycle < half) : Math.sin(elapsed * 0.42 + p.facing) > 0;
        const night = this.hour >= 18 + p.phase || this.hour < 5 + p.phase;
        pose.setXYZ(i, frame, night && kind === 'butterfly' ? firefly : p.row, right ? 1 : -1);
        dummy.position.set(x, ground + size * 0.5 + lift, z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.setScalar(size);
        dummy.updateMatrix();
        figures.setMatrixAt(i, dummy.matrix);
        dummy.position.y = ground + 0.022;
        normal.set(height(x - 0.3, z) - height(x + 0.3, z), 0.6,
          height(x, z - 0.3) - height(x, z + 0.3)).normalize();
        dummy.quaternion.setFromUnitVectors(up, normal);
        dummy.scale.set(size * 0.94, 1, size * 0.72);
        if (kind === 'duck') dummy.scale.setScalar(0);
        dummy.updateMatrix();
        shadows.setMatrixAt(i, dummy.matrix);
      }
      pose.needsUpdate = figures.instanceMatrix.needsUpdate = shadows.instanceMatrix.needsUpdate = true;
    };
  }
}
