'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const Engine = require(path.join(ROOT, 'engine.js'));
const Sound = require(path.join(ROOT, 'sound.js'));

test('JavaScript syntax check for engine.js, sound.js, sw.js, and index.html inline script', () => {
  for (const file of ['engine.js', 'sound.js', 'sw.js']) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.doesNotThrow(() => new Function(src), `${file} should parse without syntax errors`);
  }

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const scriptMatches = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map((m) => m[1].trim())
    .filter((code) => code.length > 0);
  assert.ok(scriptMatches.length >= 1, 'index.html should contain main inline script');
  for (const code of scriptMatches) {
    assert.doesNotThrow(() => new Function(code), 'inline script in index.html should parse cleanly');
  }
});

test('Fruit hierarchy and drop pool integrity', () => {
  assert.equal(Engine.FRUITS.length, 11, 'Should have 11 authentic Suika fruits');
  for (let i = 0; i < Engine.FRUITS.length; i++) {
    const f = Engine.FRUITS[i];
    assert.equal(f.tier, i);
    if (i > 0) {
      assert.ok(f.radius > Engine.FRUITS[i - 1].radius, `Fruit ${f.id} radius should exceed previous`);
      assert.ok(f.score > Engine.FRUITS[i - 1].score, `Fruit ${f.id} score should exceed previous`);
    }
  }
  const weightSum = Engine.DROP_WEIGHTS.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(weightSum - 1.0) < 1e-6, 'Drop weights should sum to 1.0');

  for (let i = 0; i < 100; i++) {
    const tier = Engine.pickDropTier(() => i / 100);
    assert.ok(tier >= 0 && tier <= Engine.MAX_DROP_TIER, 'Picked drop tier must be 0..4');
  }
});

test('Physics drop settles on floor inside walls without tunneling', () => {
  const game = new Engine.SuikaGame({ rng: () => 0.1 });
  const dropped = game.drop();
  assert.ok(dropped, 'Should drop fruit');
  for (let i = 0; i < 180; i++) {
    game.step(1 / 60);
  }
  assert.equal(game.fruits.length, 1);
  const f = game.fruits[0];
  assert.ok(f.x - f.r >= Engine.WALL_LEFT - 0.5, 'Fruit stays right of left wall');
  assert.ok(f.x + f.r <= Engine.WALL_RIGHT + 0.5, 'Fruit stays left of right wall');
  assert.ok(Math.abs((f.y + f.r) - Engine.FLOOR_Y) < 1.5, 'Fruit rests cleanly on floor');
  assert.ok(Math.abs(f.vy) < 5, 'Resting fruit should not jitter vertically');
});

test('Identical fruits merge into next tier and award authentic score', () => {
  let mergedEvent = null;
  const game = new Engine.SuikaGame({
    rng: () => 0.0,
    onMerge: (ev) => { mergedEvent = ev; }
  });
  game.fruits.push(game._createFruit(0, 200, 500));
  game.fruits.push(game._createFruit(0, 210, 500));
  game.step(1 / 60);

  assert.ok(mergedEvent, 'onMerge callback should fire');
  assert.equal(mergedEvent.tier, 1, 'Two cherries should merge into strawberry (tier 1)');
  assert.equal(game.fruits.length, 1);
  assert.equal(game.fruits[0].tier, 1);
  assert.equal(game.score, Engine.FRUITS[1].score);
});

test('Three identical touching fruits do not duplicate-merge', () => {
  let mergeCount = 0;
  const game = new Engine.SuikaGame({
    rng: () => 0.0,
    onMerge: () => { mergeCount++; }
  });
  game.fruits.push(game._createFruit(0, 200, 500));
  game.fruits.push(game._createFruit(0, 208, 500));
  game.fruits.push(game._createFruit(0, 216, 500));
  game.step(1 / 60);

  assert.equal(mergeCount, 1, 'Only one pair should merge in a single step');
  assert.equal(game.fruits.length, 2, 'Should leave 1 upgraded fruit and 1 remaining fruit');
});

test('Double watermelon merge pops cleanly and awards +100 bonus', () => {
  let doublePop = null;
  const game = new Engine.SuikaGame({
    rng: () => 0.0,
    onDoubleWatermelon: (ev) => { doublePop = ev; }
  });
  game.fruits.push(game._createFruit(10, 180, 460));
  game.fruits.push(game._createFruit(10, 260, 460));
  game.step(1 / 60);

  assert.ok(doublePop, 'Double watermelon callback should fire');
  assert.equal(game.fruits.length, 0, 'Both watermelons should vanish on double pop');
  assert.equal(game.score, Engine.DOUBLE_WATERMELON_BONUS);
  assert.equal(game.watermelonCount, 1);
});

test('Danger line grace period and game over trigger', () => {
  let gameOverFired = false;
  const game = new Engine.SuikaGame({
    rng: () => 0.0,
    onGameOver: () => { gameOverFired = true; }
  });

  // Freshly dropped fruit above danger line should NOT immediately trigger danger
  const fresh = game._createFruit(4, 220, Engine.DANGER_LINE_Y, { age: 0.1 });
  game.fruits.push(fresh);
  game._updateDangerState(0.5);
  assert.equal(game.isDanger, false, 'Fresh fruit within grace period should not trigger danger');

  // Settled fruit overflowing danger line for DANGER_LIMIT_SEC triggers game over
  fresh.age = 2.0;
  game._updateDangerState(1.0);
  assert.equal(game.isDanger, true);
  assert.equal(game.gameOver, false);

  game._updateDangerState(Engine.DANGER_LIMIT_SEC);
  assert.equal(game.gameOver, true);
  assert.equal(gameOverFired, true);
});

test('State serialization round-trip and corrupted restore resilience', () => {
  const game = new Engine.SuikaGame({ rng: () => 0.2 });
  game.score = 1234;
  game.watermelonCount = 2;
  game.fruits.push(game._createFruit(5, 220, 480, { age: 3.2 }));
  const snap = game.serializeState();

  const restored = new Engine.SuikaGame();
  assert.equal(restored.restoreState(snap), true);
  assert.equal(restored.score, 1234);
  assert.equal(restored.watermelonCount, 2);
  assert.equal(restored.fruits.length, 1);
  assert.equal(restored.fruits[0].tier, 5);

  // Corrupted NaN payload should not throw
  assert.doesNotThrow(() => {
    restored.restoreState({
      score: NaN,
      currentTier: 999,
      nextTier: -5,
      fruits: [{ tier: NaN, x: NaN, y: NaN }, { tier: 2.9, x: 220, y: 500, age: 0.2 }]
    });
  });
  assert.equal(restored.fruits.length, 1);
  assert.equal(restored.fruits[0].tier, 2);
  assert.equal(restored.fruits[0].age, 0.2);
});

test('Audio module exports valid SuikaAudio class', () => {
  assert.equal(typeof Sound.SuikaAudio, 'function');
  const audio = new Sound.SuikaAudio();
  assert.doesNotThrow(() => {
    audio.setSfxEnabled(true);
    audio.setBgmEnabled(false);
    audio.playDrop();
    audio.playMerge(3, 2);
    audio.playWatermelonFanfare();
    audio.playGameOver();
  });
});

test('PWA manifest, PNG icons, SW assets, and long-press/touch guards', () => {
  const manifestPath = path.join(ROOT, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  assert.equal(manifest.id, './');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.orientation, 'any');

  const purposes = manifest.icons.map((i) => i.purpose);
  assert.ok(purposes.includes('any'), 'Manifest must have any icon');
  assert.ok(purposes.includes('maskable'), 'Manifest must have maskable icon');
  assert.ok(!purposes.some((p) => p.includes('any maskable')), 'Never combine any maskable');

  for (const icon of manifest.icons) {
    const iconFile = path.join(ROOT, icon.src.replace(/^\.\//, ''));
    assert.ok(fs.existsSync(iconFile), `Icon file ${icon.src} must exist on disk`);
    const buf = fs.readFileSync(iconFile);
    assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${icon.src} must be valid PNG`);
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    const [expW, expH] = icon.sizes.split('x').map(Number);
    assert.equal(width, expW, `${icon.src} width must match ${expW}`);
    assert.equal(height, expH, `${icon.src} height must match ${expH}`);
  }

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const manifestLinks = html.match(/<link[^>]*rel=["']manifest["'][^>]*>/gi) || [];
  assert.equal(manifestLinks.length, 1, 'Must have exactly one static manifest link');
  assert.ok(!html.includes('data:application/manifest+json'), 'Must not inject data: URI manifest');
  assert.ok(html.includes('-webkit-touch-callout: none'), 'Must block iOS touch callout');
  assert.ok(html.includes('user-select: none'), 'Must block user-select');
  assert.ok(html.includes('touch-action: none'), 'Must set touch-action: none on playfield');
  assert.ok(html.includes("'contextmenu'"), 'Must block contextmenu');
  assert.ok(html.includes("'dragstart'"), 'Must block dragstart');
  assert.ok(html.includes("'beforeinstallprompt'"), 'Must hook beforeinstallprompt');
  assert.ok(html.includes("'appinstalled'"), 'Must hook appinstalled');
  assert.ok(html.includes('127.0.0.1'), 'SW registration must allow 127.0.0.1');

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  for (const asset of ['./index.html', './engine.js', './sound.js', './manifest.json', './icon-192.png', './icon-512.png']) {
    assert.ok(sw.includes(`'${asset}'`), `sw.js should cache ${asset}`);
    assert.ok(fs.existsSync(path.join(ROOT, asset.replace(/^\.\//, ''))), `Cached asset ${asset} must exist`);
  }
});

