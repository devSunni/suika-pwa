/* Suika Game 2D Physics & Game Engine (Zero-dependency, Browser + Node compatible) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SuikaEngine = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Logical coordinate system for the playfield
  const CANVAS_WIDTH = 440;
  const CANVAS_HEIGHT = 640;
  const WALL_THICKNESS = 20;
  const WALL_LEFT = WALL_THICKNESS;
  const WALL_RIGHT = CANVAS_WIDTH - WALL_THICKNESS;
  const BOX_WIDTH = WALL_RIGHT - WALL_LEFT; // 400
  const FLOOR_Y = 620;
  const TOP_RIM_Y = 112;
  const DANGER_LINE_Y = 138;
  const CLOUD_Y = 42;
  const DROP_Y = 74;

  // Authentic Nintendo Suika Game 11-fruit evolution hierarchy
  const FRUITS = [
    {
      tier: 0,
      id: 'cherry',
      name: '체리',
      en: 'Cherry',
      radius: 16,
      score: 1,
      color: '#EF3340',
      highlight: '#FF8590',
      shadow: '#B51724',
      cheek: '#FF9EAA',
      faceStyle: 'cute'
    },
    {
      tier: 1,
      id: 'strawberry',
      name: '딸기',
      en: 'Strawberry',
      radius: 22,
      score: 3,
      color: '#FF5C72',
      highlight: '#FF9CAA',
      shadow: '#CC2F48',
      cheek: '#FFC0CB',
      faceStyle: 'happy'
    },
    {
      tier: 2,
      id: 'grape',
      name: '포도',
      en: 'Grape',
      radius: 29,
      score: 6,
      color: '#9B5DE5',
      highlight: '#C79BFF',
      shadow: '#6B2FB5',
      cheek: '#F5A3D8',
      faceStyle: 'wink'
    },
    {
      tier: 3,
      id: 'dekopon',
      name: '한라봉',
      en: 'Dekopon',
      radius: 35,
      score: 10,
      color: '#FFA51E',
      highlight: '#FFD27A',
      shadow: '#D97706',
      cheek: '#FF7E6B',
      faceStyle: 'cheerful'
    },
    {
      tier: 4,
      id: 'persimmon',
      name: '감',
      en: 'Persimmon',
      radius: 43,
      score: 15,
      color: '#FF7A2F',
      highlight: '#FFB482',
      shadow: '#C84B11',
      cheek: '#FFAD99',
      faceStyle: 'smile'
    },
    {
      tier: 5,
      id: 'apple',
      name: '사과',
      en: 'Apple',
      radius: 52,
      score: 21,
      color: '#E63946',
      highlight: '#FF8892',
      shadow: '#A31621',
      cheek: '#FFA6B0',
      faceStyle: 'bright'
    },
    {
      tier: 6,
      id: 'pear',
      name: '배',
      en: 'Pear',
      radius: 61,
      score: 28,
      color: '#E9DF6B',
      highlight: '#FAF5B2',
      shadow: '#B9AE35',
      cheek: '#FF9E8D',
      faceStyle: 'gentle'
    },
    {
      tier: 7,
      id: 'peach',
      name: '복숭아',
      en: 'Peach',
      radius: 71,
      score: 36,
      color: '#FF9EB5',
      highlight: '#FFD6E0',
      shadow: '#DF6583',
      cheek: '#FF6F91',
      faceStyle: 'serene'
    },
    {
      tier: 8,
      id: 'pineapple',
      name: '파인애플',
      en: 'Pineapple',
      radius: 82,
      score: 45,
      color: '#F7CE2B',
      highlight: '#FFF08A',
      shadow: '#C7960C',
      cheek: '#FF8E6E',
      faceStyle: 'lively'
    },
    {
      tier: 9,
      id: 'melon',
      name: '멜론',
      en: 'Melon',
      radius: 95,
      score: 55,
      color: '#9BE063',
      highlight: '#C9F5A3',
      shadow: '#68AC35',
      cheek: '#FF9494',
      faceStyle: 'proud'
    },
    {
      tier: 10,
      id: 'watermelon',
      name: '수박',
      en: 'Watermelon',
      radius: 112,
      score: 66,
      color: '#2E9E47',
      highlight: '#68CF7E',
      shadow: '#1A6B2C',
      cheek: '#FF8796',
      faceStyle: 'joyful'
    }
  ];

  // Only tiers 0..4 can be dropped from the cloud (authentic Nintendo Suika rule)
  const DROP_WEIGHTS = [0.28, 0.25, 0.21, 0.16, 0.10];
  const MAX_DROP_TIER = 4;
  const DOUBLE_WATERMELON_BONUS = 100;

  // Physics constants
  const GRAVITY = 1580;
  const SUBSTEPS = 8;
  const RESTITUTION = 0.20;
  const WALL_RESTITUTION = 0.18;
  const FRICTION = 0.22;
  const LINEAR_DAMPING = 0.996;
  const ANGULAR_DAMPING = 0.982;
  const POS_SLOP = 0.18;
  const POS_PERCENT = 0.84;
  const DROP_COOLDOWN = 0.45;
  const DANGER_GRACE_AGE = 1.25;
  const DANGER_LIMIT_SEC = 2.5;
  const COMBO_WINDOW_SEC = 1.15;
  const MAX_SPEED = 1400;

  function pickDropTier(rng) {
    const r = (rng || Math.random)();
    let acc = 0;
    for (let i = 0; i < DROP_WEIGHTS.length; i++) {
      acc += DROP_WEIGHTS[i];
      if (r <= acc) return i;
    }
    return MAX_DROP_TIER;
  }

  function clamp(val, min, max) {
    return val < min ? min : (val > max ? max : val);
  }

  class SuikaGame {
    constructor(options) {
      const opts = options || {};
      this.rng = opts.rng || Math.random;
      this.onMerge = opts.onMerge || null;
      this.onDrop = opts.onDrop || null;
      this.onBounce = opts.onBounce || null;
      this.onGameOver = opts.onGameOver || null;
      this.onDoubleWatermelon = opts.onDoubleWatermelon || null;
      this.reset();
    }

    reset() {
      this.nextFruitId = 1;
      this.fruits = [];
      this.score = 0;
      this.watermelonCount = 0;
      this.maxTierReached = 0;
      this.cloudX = CANVAS_WIDTH / 2;
      this.targetCloudX = CANVAS_WIDTH / 2;
      this.currentTier = pickDropTier(this.rng);
      this.nextTier = pickDropTier(this.rng);
      this.dropCooldown = 0;
      this.dangerTimer = 0;
      this.isDanger = false;
      this.gameOver = false;
      this.comboCount = 0;
      this.comboTimer = 0;
      this.elapsed = 0;
      this.dropCount = 0;
    }

    getMinCloudX(tier) {
      const r = FRUITS[tier != null ? tier : this.currentTier].radius;
      return WALL_LEFT + r + 2;
    }

    getMaxCloudX(tier) {
      const r = FRUITS[tier != null ? tier : this.currentTier].radius;
      return WALL_RIGHT - r - 2;
    }

    setCloudX(x, immediate) {
      if (this.gameOver) return;
      const clamped = clamp(x, this.getMinCloudX(), this.getMaxCloudX());
      this.targetCloudX = clamped;
      if (immediate) {
        this.cloudX = clamped;
      }
    }

    moveCloudBy(dx) {
      if (this.gameOver) return;
      this.setCloudX(this.targetCloudX + dx, false);
    }

    canDrop() {
      return !this.gameOver && this.dropCooldown <= 0;
    }

    drop() {
      if (!this.canDrop()) return null;
      const tier = this.currentTier;
      const def = FRUITS[tier];
      const x = clamp(this.cloudX, this.getMinCloudX(tier), this.getMaxCloudX(tier));
      const fruit = this._createFruit(tier, x, DROP_Y);
      // Tiny random initial angular velocity for lively natural rolling
      fruit.omega = (this.rng() - 0.5) * 0.4;
      this.fruits.push(fruit);
      this.dropCount += 1;
      if (tier > this.maxTierReached) this.maxTierReached = tier;

      this.currentTier = this.nextTier;
      this.nextTier = pickDropTier(this.rng);
      this.dropCooldown = DROP_COOLDOWN;
      // Re-clamp cloud for the newly held fruit radius
      this.cloudX = clamp(this.cloudX, this.getMinCloudX(), this.getMaxCloudX());
      this.targetCloudX = clamp(this.targetCloudX, this.getMinCloudX(), this.getMaxCloudX());

      if (this.onDrop) this.onDrop(fruit);
      return fruit;
    }

    _createFruit(tier, x, y, opts) {
      const def = FRUITS[tier];
      const o = opts || {};
      const mass = Math.PI * def.radius * def.radius * 0.01;
      return {
        id: this.nextFruitId++,
        tier,
        r: def.radius,
        x,
        y,
        vx: o.vx || 0,
        vy: o.vy || 0,
        angle: o.angle || 0,
        omega: o.omega || 0,
        mass,
        invMass: 1 / mass,
        age: o.age || 0,
        merged: false,
        scale: o.scale != null ? o.scale : 1,
        scaleVel: o.scaleVel || 0,
        blinkTimer: 1.5 + this.rng() * 3.5,
        blinkDuration: 0,
        inDanger: false
      };
    }

    step(dt) {
      if (dt <= 0) return;
      const clampedDt = Math.min(dt, 0.05);
      this.elapsed += clampedDt;

      // Smooth cloud tracking
      const cloudLerp = Math.min(1, clampedDt * 24);
      this.cloudX += (this.targetCloudX - this.cloudX) * cloudLerp;
      this.cloudX = clamp(this.cloudX, this.getMinCloudX(), this.getMaxCloudX());

      if (this.gameOver) return;

      if (this.dropCooldown > 0) {
        this.dropCooldown = Math.max(0, this.dropCooldown - clampedDt);
      }

      if (this.comboTimer > 0) {
        this.comboTimer = Math.max(0, this.comboTimer - clampedDt);
        if (this.comboTimer === 0) this.comboCount = 0;
      }

      // Animate squash/stretch and blinking
      for (let i = 0; i < this.fruits.length; i++) {
        const f = this.fruits[i];
        f.age += clampedDt;
        if (Math.abs(1 - f.scale) > 0.001 || Math.abs(f.scaleVel) > 0.001) {
          const springK = 260;
          const damping = 18;
          const acc = (1 - f.scale) * springK - f.scaleVel * damping;
          f.scaleVel += acc * clampedDt;
          f.scale += f.scaleVel * clampedDt;
        } else {
          f.scale = 1;
          f.scaleVel = 0;
        }

        if (f.blinkDuration > 0) {
          f.blinkDuration = Math.max(0, f.blinkDuration - clampedDt);
        } else {
          f.blinkTimer -= clampedDt;
          if (f.blinkTimer <= 0) {
            f.blinkDuration = 0.14;
            f.blinkTimer = 2.2 + this.rng() * 4.2;
          }
        }
      }

      const subDt = clampedDt / SUBSTEPS;
      const pendingMerges = [];
      let loudestImpact = 0;

      for (let s = 0; s < SUBSTEPS; s++) {
        // 1. Integrate forces & positions
        for (let i = 0; i < this.fruits.length; i++) {
          const f = this.fruits[i];
          if (f.merged) continue;
          f.vy += GRAVITY * subDt;
          f.vx = clamp(f.vx * Math.pow(LINEAR_DAMPING, subDt * 60), -MAX_SPEED, MAX_SPEED);
          f.vy = clamp(f.vy * Math.pow(LINEAR_DAMPING, subDt * 60), -MAX_SPEED, MAX_SPEED);
          f.omega = clamp(f.omega * Math.pow(ANGULAR_DAMPING, subDt * 60), -18, 18);
          f.x += f.vx * subDt;
          f.y = Math.max(-80, f.y + f.vy * subDt);
          f.angle += f.omega * subDt;
        }

        // 2. Pairwise circle-circle collisions & merge detection
        const n = this.fruits.length;
        for (let i = 0; i < n; i++) {
          const a = this.fruits[i];
          if (a.merged) continue;
          for (let j = i + 1; j < n; j++) {
            const b = this.fruits[j];
            if (b.merged) continue;

            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const minDist = a.r + b.r;
            const distSq = dx * dx + dy * dy;

            if (distSq < (minDist + 1.2) * (minDist + 1.2) && a.tier === b.tier) {
              a.merged = true;
              b.merged = true;
              pendingMerges.push([a, b]);
              break;
            }

            if (distSq >= minDist * minDist) continue;

            let dist = Math.sqrt(distSq);
            let nx, ny;
            if (dist < 0.0001) {
              nx = 0;
              ny = -1;
              dist = 0.0001;
            } else {
              nx = dx / dist;
              ny = dy / dist;
            }

            const overlap = minDist - dist;
            const invMassSum = a.invMass + b.invMass;

            // Positional correction
            const corrMag = (Math.max(overlap - POS_SLOP, 0) / invMassSum) * POS_PERCENT;
            a.x -= nx * corrMag * a.invMass;
            a.y -= ny * corrMag * a.invMass;
            b.x += nx * corrMag * b.invMass;
            b.y += ny * corrMag * b.invMass;

            // Relative velocity along normal
            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const velAlongNormal = rvx * nx + rvy * ny;
            if (velAlongNormal > 0) continue;

            const impactSpeed = -velAlongNormal;
            if (impactSpeed > loudestImpact) loudestImpact = impactSpeed;

            const e = impactSpeed < 35 ? 0 : RESTITUTION;
            const impulseScalar = -(1 + e) * velAlongNormal / invMassSum;
            const ix = impulseScalar * nx;
            const iy = impulseScalar * ny;

            a.vx -= ix * a.invMass;
            a.vy -= iy * a.invMass;
            b.vx += ix * b.invMass;
            b.vy += iy * b.invMass;

            // Tangential friction & rolling spin
            const tx = -ny;
            const ty = nx;
            const velAlongTangent = rvx * tx + rvy * ty - (a.omega * a.r + b.omega * b.r) * 0.35;
            let jt = -velAlongTangent / invMassSum;
            const maxFriction = impulseScalar * FRICTION;
            jt = clamp(jt, -maxFriction, maxFriction);

            a.vx -= jt * tx * a.invMass;
            a.vy -= jt * ty * a.invMass;
            b.vx += jt * tx * b.invMass;
            b.vy += jt * ty * b.invMass;

            // Spin from tangential impulse (moment of inertia of disk = 0.5 * m * r^2)
            a.omega -= (jt / (0.5 * a.mass * a.r)) * 0.45;
            b.omega -= (jt / (0.5 * b.mass * b.r)) * 0.45;
          }
        }

        // 3. Container walls & floor
        for (let i = 0; i < this.fruits.length; i++) {
          const f = this.fruits[i];
          if (f.merged) continue;

          if (f.x - f.r < WALL_LEFT) {
            f.x = WALL_LEFT + f.r;
            if (f.vx < 0) {
              if (-f.vx > loudestImpact) loudestImpact = -f.vx;
              f.vx = -f.vx < 20 ? 0 : -f.vx * WALL_RESTITUTION;
              f.omega += (f.vy / f.r) * 0.08;
            }
          } else if (f.x + f.r > WALL_RIGHT) {
            f.x = WALL_RIGHT - f.r;
            if (f.vx > 0) {
              if (f.vx > loudestImpact) loudestImpact = f.vx;
              f.vx = f.vx < 20 ? 0 : -f.vx * WALL_RESTITUTION;
              f.omega -= (f.vy / f.r) * 0.08;
            }
          }

          if (f.y + f.r > FLOOR_Y) {
            f.y = FLOOR_Y - f.r;
            if (f.vy > 0) {
              if (f.vy > loudestImpact) loudestImpact = f.vy;
              f.vy = f.vy < 28 ? 0 : -f.vy * WALL_RESTITUTION;
              // Rolling coupling with floor
              f.vx *= (1 - FRICTION * 0.25);
              if (Math.abs(f.vx) < 2) f.vx = 0;
              f.omega = (f.omega * 0.7) + (f.vx / f.r) * 0.3;
            }
          }
        }
      }

      if (loudestImpact > 175 && this.onBounce) {
        this.onBounce(Math.min(1, (loudestImpact - 175) / 550));
      }

      // Process merges after substeps
      if (pendingMerges.length > 0) {
        this._processMerges(pendingMerges);
      }

      // Check danger line overflow
      this._updateDangerState(clampedDt);
    }

    _processMerges(pairs) {
      this.fruits = this.fruits.filter((f) => !f.merged);

      for (let i = 0; i < pairs.length; i++) {
        const a = pairs[i][0];
        const b = pairs[i][1];
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5;
        const avgVx = (a.vx + b.vx) * 0.5;
        const avgVy = (a.vy + b.vy) * 0.5;

        this.comboCount += 1;
        this.comboTimer = COMBO_WINDOW_SEC;

        if (a.tier >= FRUITS.length - 1) {
          // Double Watermelon Pop!
          this.score += DOUBLE_WATERMELON_BONUS;
          this.watermelonCount += 1;
          if (this.onDoubleWatermelon) {
            this.onDoubleWatermelon({
              x: mx,
              y: my,
              points: DOUBLE_WATERMELON_BONUS,
              combo: this.comboCount
            });
          }
          continue;
        }

        const newTier = a.tier + 1;
        const def = FRUITS[newTier];
        const cx = clamp(mx, WALL_LEFT + def.radius, WALL_RIGHT - def.radius);
        const cy = clamp(my, DROP_Y, FLOOR_Y - def.radius);

        const mergedFruit = this._createFruit(newTier, cx, cy, {
          vx: avgVx * 0.6,
          vy: Math.min(avgVy * 0.5, -55),
          angle: (a.angle + b.angle) * 0.5,
          omega: (a.omega + b.omega) * 0.4,
          age: 0.35,
          scale: 0.58,
          scaleVel: 6.2
        });

        this.fruits.push(mergedFruit);
        this.score += def.score;
        if (newTier > this.maxTierReached) this.maxTierReached = newTier;
        if (newTier === FRUITS.length - 1) {
          this.watermelonCount += 1;
        }

        // Gentle outward nudge to neighboring fruits (authentic Suika pop-out!)
        for (let k = 0; k < this.fruits.length; k++) {
          const other = this.fruits[k];
          if (other.id === mergedFruit.id) continue;
          const dx = other.x - cx;
          const dy = other.y - cy;
          const dist = Math.hypot(dx, dy);
          const reach = def.radius + other.r + 18;
          if (dist > 0.01 && dist < reach) {
            const push = (1 - dist / reach) * 95;
            other.vx += (dx / dist) * push;
            other.vy += (dy / dist) * push - 20;
          }
        }

        if (this.onMerge) {
          this.onMerge({
            fruit: mergedFruit,
            tier: newTier,
            x: cx,
            y: cy,
            points: def.score,
            combo: this.comboCount
          });
        }
      }
    }

    _updateDangerState(dt) {
      let anyOverflow = false;
      for (let i = 0; i < this.fruits.length; i++) {
        const f = this.fruits[i];
        const over = f.age >= DANGER_GRACE_AGE && (f.y - f.r) < DANGER_LINE_Y;
        f.inDanger = over;
        if (over) anyOverflow = true;
      }

      this.isDanger = anyOverflow;
      if (anyOverflow) {
        this.dangerTimer += dt;
        if (this.dangerTimer >= DANGER_LIMIT_SEC) {
          this.dangerTimer = DANGER_LIMIT_SEC;
          this.gameOver = true;
          if (this.onGameOver) {
            this.onGameOver({
              score: this.score,
              watermelonCount: this.watermelonCount,
              maxTierReached: this.maxTierReached
            });
          }
        }
      } else {
        this.dangerTimer = Math.max(0, this.dangerTimer - dt * 2.2);
      }
    }

    serializeState() {
      return {
        version: 1,
        score: this.score,
        watermelonCount: this.watermelonCount,
        maxTierReached: this.maxTierReached,
        cloudX: Math.round(this.cloudX * 10) / 10,
        currentTier: this.currentTier,
        nextTier: this.nextTier,
        gameOver: this.gameOver,
        dropCount: this.dropCount,
        fruits: this.fruits.map((f) => ({
          tier: f.tier,
          x: Math.round(f.x * 10) / 10,
          y: Math.round(f.y * 10) / 10,
          vx: Math.round(f.vx * 10) / 10,
          vy: Math.round(f.vy * 10) / 10,
          angle: Math.round(f.angle * 1000) / 1000,
          age: Math.round(f.age * 100) / 100
        }))
      };
    }

    restoreState(data) {
      if (!data || typeof data !== 'object' || !Array.isArray(data.fruits)) return false;
      this.reset();
      this.score = Number.isFinite(Number(data.score)) ? Math.max(0, Math.floor(Number(data.score))) : 0;
      this.watermelonCount = Number.isFinite(Number(data.watermelonCount)) ? Math.max(0, Math.floor(Number(data.watermelonCount))) : 0;
      const rawMax = Number(data.maxTierReached);
      this.maxTierReached = Number.isFinite(rawMax) ? clamp(Math.floor(rawMax), 0, FRUITS.length - 1) : 0;
      const rawCur = Number(data.currentTier);
      this.currentTier = Number.isFinite(rawCur) ? clamp(Math.floor(rawCur), 0, MAX_DROP_TIER) : 0;
      const rawNext = Number(data.nextTier);
      this.nextTier = Number.isFinite(rawNext) ? clamp(Math.floor(rawNext), 0, MAX_DROP_TIER) : 0;
      const rawCloudX = Number(data.cloudX);
      this.cloudX = Number.isFinite(rawCloudX)
        ? clamp(rawCloudX, this.getMinCloudX(), this.getMaxCloudX())
        : CANVAS_WIDTH / 2;
      this.targetCloudX = this.cloudX;
      this.gameOver = Boolean(data.gameOver);
      this.dropCount = Number.isFinite(Number(data.dropCount)) ? Math.max(0, Math.floor(Number(data.dropCount))) : 0;

      for (let i = 0; i < data.fruits.length; i++) {
        const item = data.fruits[i];
        if (!item || !Number.isFinite(item.tier)) continue;
        const tier = clamp(Math.floor(item.tier), 0, FRUITS.length - 1);
        const def = FRUITS[tier];
        const rawX = Number(item.x);
        const rawY = Number(item.y);
        const x = Number.isFinite(rawX) ? clamp(rawX, WALL_LEFT + def.radius, WALL_RIGHT - def.radius) : CANVAS_WIDTH / 2;
        const y = Number.isFinite(rawY) ? clamp(rawY, DROP_Y, FLOOR_Y - def.radius) : FLOOR_Y - def.radius;
        const parsedAge = Number(item.age);
        const age = Number.isFinite(parsedAge) && parsedAge >= 0 ? parsedAge : 1.5;
        this.fruits.push(this._createFruit(tier, x, y, {
          vx: Number.isFinite(Number(item.vx)) ? clamp(Number(item.vx), -MAX_SPEED, MAX_SPEED) : 0,
          vy: Number.isFinite(Number(item.vy)) ? clamp(Number(item.vy), -MAX_SPEED, MAX_SPEED) : 0,
          angle: Number.isFinite(Number(item.angle)) ? Number(item.angle) : 0,
          age
        }));
      }
      return true;
    }
  }

  return {
    CANVAS_WIDTH,
    CANVAS_HEIGHT,
    WALL_THICKNESS,
    WALL_LEFT,
    WALL_RIGHT,
    BOX_WIDTH,
    FLOOR_Y,
    TOP_RIM_Y,
    DANGER_LINE_Y,
    CLOUD_Y,
    DROP_Y,
    DANGER_LIMIT_SEC,
    MAX_DROP_TIER,
    DOUBLE_WATERMELON_BONUS,
    FRUITS,
    DROP_WEIGHTS,
    pickDropTier,
    SuikaGame
  };
}));

