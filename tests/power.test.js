import assert from 'node:assert/strict';
import test from 'node:test';
import { Group } from 'three';
import { FramePacer, PowerBudget, pixelRatio } from '../src/engine/PowerBudget.js';
import { SoundSystem } from '../src/engine/SoundSystem.js';
import { WorldStreamer } from '../src/world/WorldStreamer.js';
import { CHUNK_WORLD_SIZE } from '../src/world/ChunkGenerator.js';

test('flagship starts at 60 even after a v0.4.1 upgrade and every tier bounds its surface', () => {
  for (const old of ['cool', 'lite', 'balanced', null, '{}', 'not json']) {
    const power = new PowerBudget(true, old, 'flagship');
    assert.equal(power.tier, 'flagship');
    assert.equal(power.choice, 'smooth');
    assert.equal(power.profile.fps, 60);
    assert.equal(power.profile.idle, 60);
    assert.equal(power.profile.shadow, 0);
    assert.equal(power.profile.post, false);
  }
  assert.equal(new PowerBudget(false).profile.post, true);
  for (const id of ['budget', 'mid', 'flagship']) {
    const power = new PowerBudget(true, null, id);
    for (const option of Object.values(power.options)) {
      for (const [width, height] of [[780,360], [390,844], [1920,1080]]) {
        const ratio = pixelRatio(option, width, height, 3);
        assert.ok(Math.floor(width * ratio) * Math.floor(height * ratio) <= option.pixels);
      }
    }
  }
});

test('all three tiers retain independent preferences across launches and thermal limits', () => {
  const phone = new PowerBudget(true, null, 'budget');
  assert.equal(phone.profile.fps, 30);
  phone.selectMode('cool');
  assert.equal(phone.profile.fps, 20);
  assert.equal(phone.profile.idle, 6);
  phone.selectTier('mid');
  assert.equal(phone.profile.fps, 60);
  phone.selectMode('battery');
  phone.selectTier('flagship');
  phone.selectMode('detail');
  phone.sample(2, true, 2000);
  const next = new PowerBudget(true, phone.serialize(), 'mid');
  assert.equal(next.tier, 'flagship');
  assert.equal(next.choice, 'detail');
  assert.equal(next.profile.fps, 60);
  next.selectTier('mid');
  assert.equal(next.profile.fps, 30);
  next.selectTier('budget');
  assert.equal(next.profile.fps, 20);
  next.selectMode('detail');
  assert.equal(next.choice, 'cool');
});

test('sustained missed frames reduce visual work while a single stutter does not', () => {
  const phone = new PowerBudget(true, null, 'flagship');
  const simulate = (fps, seconds) => {
    for (let i = 0; i < fps * seconds; i++) phone.observeFrame(1 / fps);
  };
  phone.observeFrame(0.05);
  simulate(60, 2);
  assert.equal(phone.load, 0);
  const full = phone.profile.pixels;
  simulate(48, 4);
  assert.equal(phone.load, 2);
  assert.ok(phone.profile.pixels < full);
  assert.equal(phone.profile.fps, 60);
  assert.equal(phone.profile.idle, 60);
  simulate(60, 10);
  assert.equal(phone.load, 2);
  simulate(60, 23);
  assert.equal(phone.load, 0);
  phone.selectTier('budget');
  simulate(20, 6);
  assert.equal(phone.load, 0);
});

test('a minute of refresh callbacks respects active and idle caps on 60, 90 and 120 Hz screens', () => {
  for (const hz of [60, 90, 120]) {
    for (const fps of [60,30,20,10,6]) {
      const pacer = new FramePacer();
      let renders = 0;
      for (let i = 0; i < hz * 60; i++) {
        if (pacer.tick(i * 1000 / hz, fps) !== null) renders++;
      }
      assert.equal(renders, fps * 60, hz + ' Hz at ' + fps + ' FPS');
    }
  }
});

test('wake, long stalls and resume do not trigger catch-up renders or large time jumps', () => {
  const pacer = new FramePacer();
  assert.equal(pacer.tick(0, 10), 0);
  assert.equal(pacer.tick(12, 10), null);
  assert.equal(pacer.tick(34, 30), 0.034);
  assert.ok(pacer.tick(333, 30) > 0);
  assert.equal(pacer.tick(342, 30), null);
  pacer.reset();
  assert.equal(pacer.tick(300000, 30), 0);
  assert.equal(pacer.tick(300010, 30), null);
});

test('Android saver, thermal backoff, severe pause and delayed recovery preserve the chosen mode', () => {
  const power = new PowerBudget(true, null, 'flagship');
  power.selectMode('detail');
  assert.equal(power.profile.post, true);
  assert.ok(power.sample(0, true, 0));
  assert.equal(power.profile.fps, 60);
  assert.equal(power.profile.post, false);
  assert.equal(power.sample(0, true, 1000), false);
  for (const level of [1,2]) {
    assert.ok(power.sample(level, false, level * 5000));
    assert.equal(power.profile.fps, 60);
    assert.equal(power.profile.idle, 60);
    assert.equal(power.paused, false);
    assert.equal(power.profile.post, false);
    assert.equal(power.profile.radius, 1);
  }
  power.sample(3, false, 15000);
  assert.equal(power.paused, true);
  power.sample(4, false, 20000);
  assert.equal(power.paused, true);
  power.sample(2, false, 25000);
  power.sample(5, false, 30000);
  power.sample(0, false, 35000);
  assert.equal(power.sample(0, false, 45000), false);
  assert.equal(power.paused, true);
  assert.ok(power.sample(0, false, 50000));
  assert.equal(power.paused, false);
  assert.equal(power.profile.label, 'Detail');
});

test('shrinking and crossing chunk boundaries limit scene, light and shaft lists to 3x3', () => {
  const scene = new Group();
  const streamer = new WorldStreamer(scene, { get: (cx, cz) => ({ cx, cz }) }, {}, {
    buildChunk(data) {
      return { ...data, group: new Group(), animables: [], lightAnchors: [data], shaftMeshes: [data], dispose() {} };
    },
  });
  streamer.update(0,0,0,25);
  assert.equal(streamer.activeChunks.size,25);
  streamer.setViewRadius(1);
  for (const x of [0,1,2,1,-1,-3]) {
    streamer.update(x * CHUNK_WORLD_SIZE,0,0,9);
    assert.equal(streamer.activeChunks.size,9);
    assert.equal(scene.children.length,9);
    assert.equal(streamer.getAllActiveLightAnchors().length,9);
    assert.equal(streamer.getAllActiveShafts().length,9);
    assert.ok(streamer.getAllActiveLightAnchors().every(a => Math.abs(a.cx - x) <= 1));
  }
  streamer.clearAllMeshes();
  assert.equal(streamer.getAllActiveLightAnchors().length,0);
  assert.equal(streamer.getAllActiveShafts().length,0);
});

test('background, mute and zero volume suspend audio without unmuting on resume', () => {
  const sound = new SoundSystem(true);
  sound.ctx = {
    state: 'running',
    async suspend() { this.state = 'suspended'; },
    async resume() { this.state = 'running'; },
  };
  sound.setPaused(true);
  assert.equal(sound.ctx.state, 'suspended');
  sound.setMuted(true);
  sound.setPaused(false);
  assert.equal(sound.ctx.state, 'suspended');
  sound.setMuted(false);
  assert.equal(sound.ctx.state, 'running');
  sound.setVolume(0);
  assert.equal(sound.ctx.state, 'suspended');
  sound.setVolume(0.5);
  assert.equal(sound.ctx.state, 'running');
});
