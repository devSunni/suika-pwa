/* Suika Game Web Audio SFX & Cozy Orchard BGM Engine (Zero external assets, 100% offline) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SuikaSound = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Cheerful C-major pentatonic / diatonic frequencies for ascending fruit merges
  const MERGE_NOTES = [
    523.25, // C5 (Strawberry)
    587.33, // D5 (Grape)
    659.25, // E5 (Dekopon)
    739.99, // F#5/G5 feel -> let's use G5 for pure sunny feel
    783.99, // G5
    880.00, // A5
    987.77, // B5
    1046.50, // C6
    1174.66, // D6
    1318.51, // E6 (Watermelon!)
    1567.98  // G6 (Double Watermelon!)
  ];

  // Cozy orchard marimba melody (16-bar playful loop, [freq, durationBeats])
  const BGM_MELODY = [
    [523.25, 1], [659.25, 1], [783.99, 1], [659.25, 1],
    [880.00, 1.5], [783.99, 0.5], [659.25, 2],
    [587.33, 1], [659.25, 1], [523.25, 1], [440.00, 1],
    [523.25, 2], [0, 2],
    [659.25, 1], [783.99, 1], [880.00, 1], [1046.50, 1],
    [880.00, 1.5], [783.99, 0.5], [659.25, 2],
    [587.33, 1], [783.99, 1], [659.25, 1], [587.33, 1],
    [523.25, 2.5], [0, 1.5]
  ];

  const BGM_BASS = [
    [261.63, 2], [196.00, 2],
    [220.00, 2], [196.00, 2],
    [174.61, 2], [196.00, 2],
    [261.63, 2], [196.00, 2],
    [261.63, 2], [220.00, 2],
    [174.61, 2], [196.00, 2],
    [174.61, 2], [196.00, 2],
    [261.63, 4]
  ];

  class SuikaAudio {
    constructor() {
      this.ctx = null;
      this.masterOut = null;
      this.sfxEnabled = true;
      this.bgmEnabled = false;
      this.lastBounceAt = 0;
      this.lastDangerAt = 0;
      this._bgmTimer = null;
      this._bgmStep = 0;
      this._bassStep = 0;
      this._nextMelodyTime = 0;
      this._nextBassTime = 0;
      this._isPageHidden = false;
      this._unlocked = false;

      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          this._isPageHidden = document.hidden;
          if (document.hidden) {
            this._pauseBgmLoop();
          } else if (this.bgmEnabled) {
            this._startBgmLoop();
          }
        });
      }
    }

    _ensureContext() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
          this.ctx.resume().catch(() => {});
        }
        return this.ctx;
      }
      const AudioCtx = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
        if (typeof this.ctx.createDynamicsCompressor === 'function') {
          const comp = this.ctx.createDynamicsCompressor();
          comp.threshold.setValueAtTime(-12, this.ctx.currentTime);
          comp.ratio.setValueAtTime(6, this.ctx.currentTime);
          comp.connect(this.ctx.destination);
          this.masterOut = comp;
        } else {
          this.masterOut = this.ctx.destination;
        }
      } catch (_) {
        return null;
      }
      return this.ctx;
    }

    _getOutput() {
      return this.masterOut || (this.ctx ? this.ctx.destination : null);
    }

    unlock() {
      const ctx = this._ensureContext();
      if (!ctx) return;
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        ctx.resume().catch(() => {});
      }
      if (!this._unlocked && typeof ctx.createBuffer === 'function') {
        this._unlocked = true;
        try {
          const buf = ctx.createBuffer(1, 1, 22050);
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.connect(ctx.destination);
          src.start(0);
        } catch (_) {}
      }
      if (this.bgmEnabled && !this._bgmTimer && !this._isPageHidden) {
        this._startBgmLoop();
      }
    }

    setSfxEnabled(enabled) {
      this.sfxEnabled = Boolean(enabled);
    }

    setBgmEnabled(enabled) {
      this.bgmEnabled = Boolean(enabled);
      if (this.bgmEnabled) {
        this.unlock();
        if (!this._isPageHidden) this._startBgmLoop();
      } else {
        this._pauseBgmLoop();
      }
    }

    playDrop() {
      if (!this.sfxEnabled) return;
      const ctx = this._ensureContext();
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(260, now + 0.085);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

      osc.connect(gain);
      gain.connect(this._getOutput());
      osc.start(now);
      osc.stop(now + 0.1);
    }

    playBounce(intensity) {
      if (!this.sfxEnabled) return;
      const nowMs = Date.now();
      if (nowMs - this.lastBounceAt < 85) return;
      this.lastBounceAt = nowMs;

      const ctx = this._ensureContext();
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const vol = Math.max(0.02, Math.min(0.11, (intensity || 0.3) * 0.11));

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(165 + (intensity || 0.3) * 65, now);
      osc.frequency.exponentialRampToValueAtTime(82, now + 0.055);

      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

      osc.connect(gain);
      gain.connect(this._getOutput());
      osc.start(now);
      osc.stop(now + 0.065);
    }

    playMerge(tier, combo) {
      if (!this.sfxEnabled) return;
      const ctx = this._ensureContext();
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const out = this._getOutput();

      const idx = Math.max(0, Math.min(MERGE_NOTES.length - 1, (tier || 1) - 1));
      const comboBoost = Math.pow(1.06, Math.min(5, Math.max(0, (combo || 1) - 1)));
      const baseFreq = MERGE_NOTES[idx] * comboBoost;

      // 1. Juicy bubble "pop" transient
      const popOsc = ctx.createOscillator();
      const popGain = ctx.createGain();
      popOsc.type = 'sine';
      popOsc.frequency.setValueAtTime(baseFreq * 0.52, now);
      popOsc.frequency.exponentialRampToValueAtTime(baseFreq * 1.15, now + 0.055);
      popGain.gain.setValueAtTime(0.001, now);
      popGain.gain.linearRampToValueAtTime(0.18, now + 0.01);
      popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      popOsc.connect(popGain);
      popGain.connect(out);
      popOsc.start(now);
      popOsc.stop(now + 0.095);

      // 2. Warm marimba chime
      const chimeOsc = ctx.createOscillator();
      const chimeGain = ctx.createGain();
      chimeOsc.type = 'triangle';
      chimeOsc.frequency.setValueAtTime(baseFreq, now + 0.02);
      chimeGain.gain.setValueAtTime(0.001, now + 0.02);
      chimeGain.gain.linearRampToValueAtTime(0.15, now + 0.032);
      chimeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      chimeOsc.connect(chimeGain);
      chimeGain.connect(out);
      chimeOsc.start(now + 0.02);
      chimeOsc.stop(now + 0.30);

      // 3. Sparkle overtone for large fruits (Pear+) or combos
      if ((tier || 0) >= 6 || (combo || 1) >= 2) {
        const sparkOsc = ctx.createOscillator();
        const sparkGain = ctx.createGain();
        sparkOsc.type = 'sine';
        sparkOsc.frequency.setValueAtTime(baseFreq * 1.5, now + 0.055);
        sparkGain.gain.setValueAtTime(0.001, now + 0.055);
        sparkGain.gain.linearRampToValueAtTime(0.09, now + 0.07);
        sparkGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        sparkOsc.connect(sparkGain);
        sparkGain.connect(out);
        sparkOsc.start(now + 0.055);
        sparkOsc.stop(now + 0.36);
      }
    }

    playWatermelonFanfare() {
      if (!this.sfxEnabled) return;
      const ctx = this._ensureContext();
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const out = this._getOutput();
      const notes = [523.25, 659.25, 783.99, 1046.50, 1318.51, 1567.98];
      notes.forEach((freq, i) => {
        const t = now + i * 0.065;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = i % 2 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.15, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
        osc.connect(gain);
        gain.connect(out);
        osc.start(t);
        osc.stop(t + 0.45);
      });
    }

    playDangerTick() {
      if (!this.sfxEnabled) return;
      const nowMs = Date.now();
      if (nowMs - this.lastDangerAt < 450) return;
      this.lastDangerAt = nowMs;

      const ctx = this._ensureContext();
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.06, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain);
      gain.connect(this._getOutput());
      osc.start(now);
      osc.stop(now + 0.09);
    }

    playGameOver() {
      if (!this.sfxEnabled) return;
      const ctx = this._ensureContext();
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const out = this._getOutput();
      const notes = [523.25, 493.88, 440.00, 392.00];
      notes.forEach((freq, i) => {
        const t = now + i * 0.14;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.12, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
        osc.connect(gain);
        gain.connect(out);
        osc.start(t);
        osc.stop(t + 0.36);
      });
    }

    _scheduleBgmNote(freq, startTime, durationSec, volume, wave) {
      if (!freq || !this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = wave || 'triangle';
      osc.frequency.setValueAtTime(freq, startTime);
      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(volume, startTime + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.max(0.06, durationSec * 0.85));
      osc.connect(gain);
      gain.connect(this._getOutput());
      osc.start(startTime);
      osc.stop(startTime + durationSec);
    }

    _startBgmLoop() {
      if (this._bgmTimer) return;
      const ctx = this._ensureContext();
      if (!ctx) return;

      const beatSec = 0.28; // ~107 BPM cheerful orchard tempo
      this._nextMelodyTime = ctx.currentTime + 0.08;
      this._nextBassTime = ctx.currentTime + 0.08;

      this._bgmTimer = setInterval(() => {
        if (!this.bgmEnabled || this._isPageHidden || !this.ctx || this.ctx.state !== 'running') return;
        const now = this.ctx.currentTime;
        if (this._nextMelodyTime < now - 0.1) this._nextMelodyTime = now + 0.05;
        if (this._nextBassTime < now - 0.1) this._nextBassTime = now + 0.05;
        const lookAhead = now + 0.25;

        while (this._nextMelodyTime < lookAhead) {
          const [freq, beats] = BGM_MELODY[this._bgmStep % BGM_MELODY.length];
          const dur = beats * beatSec;
          this._scheduleBgmNote(freq, this._nextMelodyTime, dur, 0.042, 'triangle');
          this._nextMelodyTime += dur;
          this._bgmStep = (this._bgmStep + 1) % BGM_MELODY.length;
        }

        while (this._nextBassTime < lookAhead) {
          const [freq, beats] = BGM_BASS[this._bassStep % BGM_BASS.length];
          const dur = beats * beatSec;
          this._scheduleBgmNote(freq, this._nextBassTime, dur, 0.028, 'sine');
          this._nextBassTime += dur;
          this._bassStep = (this._bassStep + 1) % BGM_BASS.length;
        }
      }, 90);
    }

    _pauseBgmLoop() {
      if (this._bgmTimer) {
        clearInterval(this._bgmTimer);
        this._bgmTimer = null;
      }
    }
  }

  return {
    MERGE_NOTES,
    SuikaAudio
  };
}));

