/* DRIVER — audio.js
   WebAudio: procedural engine, SFX, and a small synthwave music loop.
   Context is created lazily on first user gesture. */
(function (global) {
  'use strict';

  const AudioSys = {
    ctx: null,
    muted: false,
    musicOn: true,
    _started: false,

    init() {
      if (this.ctx) return;
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx = new AC();

      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(ctx.destination);

      this.sfx = ctx.createGain(); this.sfx.gain.value = 0.9; this.sfx.connect(this.master);
      this.musicBus = ctx.createGain(); this.musicBus.gain.value = this.musicOn ? 0.5 : 0; this.musicBus.connect(this.master);

      /* noise buffer (2s white noise, looped) */
      const len = ctx.sampleRate * 2;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      this._buildEngine();
      this._startMusicClock();
    },

    resume() {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    },

    /* ------------------------------------------------------------- engine */
    _buildEngine() {
      const ctx = this.ctx;
      this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
      this.engineFilter = ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 500;
      this.engineFilter.Q.value = 1.2;

      this.osc1 = ctx.createOscillator(); this.osc1.type = 'sawtooth'; this.osc1.frequency.value = 55;
      this.osc2 = ctx.createOscillator(); this.osc2.type = 'square'; this.osc2.frequency.value = 27.5;
      const g2 = ctx.createGain(); g2.gain.value = 0.5;

      this.osc1.connect(this.engineFilter);
      this.osc2.connect(g2); g2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.sfx);
      this.osc1.start(); this.osc2.start();

      /* wind */
      this.windSrc = ctx.createBufferSource(); this.windSrc.buffer = this.noiseBuf; this.windSrc.loop = true;
      this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 900; this.windFilter.Q.value = 0.6;
      this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
      this.windSrc.connect(this.windFilter); this.windFilter.connect(this.windGain); this.windGain.connect(this.sfx);
      this.windSrc.start();

      /* offroad rumble */
      this.rumbleSrc = ctx.createBufferSource(); this.rumbleSrc.buffer = this.noiseBuf; this.rumbleSrc.loop = true;
      this.rumbleFilter = ctx.createBiquadFilter(); this.rumbleFilter.type = 'lowpass'; this.rumbleFilter.frequency.value = 220;
      this.rumbleGain = ctx.createGain(); this.rumbleGain.gain.value = 0;
      this.rumbleSrc.connect(this.rumbleFilter); this.rumbleFilter.connect(this.rumbleGain); this.rumbleGain.connect(this.sfx);
      this.rumbleSrc.start();
    },

    /* rpm 0..1, throttle 0..1, speedPct 0..1, offroad bool */
    setEngine(rpm, throttle, speedPct, offroad, active) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const f = 50 + Math.pow(rpm, 1.15) * 175;
      this.osc1.frequency.setTargetAtTime(f, t, 0.05);
      this.osc2.frequency.setTargetAtTime(f * 0.5 + 1.5, t, 0.05);
      this.engineFilter.frequency.setTargetAtTime(320 + rpm * 2600 + throttle * 500, t, 0.06);
      const vol = active ? (0.035 + throttle * 0.05 + rpm * 0.06) : 0;
      this.engineGain.gain.setTargetAtTime(vol, t, 0.08);
      this.windGain.gain.setTargetAtTime(active ? speedPct * speedPct * 0.07 : 0, t, 0.1);
      this.windFilter.frequency.setTargetAtTime(700 + speedPct * 1600, t, 0.1);
      this.rumbleGain.gain.setTargetAtTime(active && offroad ? 0.16 : 0, t, 0.05);
    },

    /* ---------------------------------------------------------------- sfx */
    _env(gainNode, t0, peak, dur) {
      gainNode.gain.setValueAtTime(0.0001, t0);
      gainNode.gain.exponentialRampToValueAtTime(peak, t0 + 0.012);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    },

    _noiseBurst(dur, filterType, f0, f1, peak) {
      if (!this.ctx) return;
      const ctx = this.ctx, t = ctx.currentTime;
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
      const filt = ctx.createBiquadFilter(); filt.type = filterType;
      filt.frequency.setValueAtTime(f0, t);
      filt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
      const g = ctx.createGain();
      this._env(g, t, peak, dur);
      src.connect(filt); filt.connect(g); g.connect(this.sfx);
      src.start(t); src.stop(t + dur + 0.05);
    },

    _tone(type, f0, f1, dur, peak, delay) {
      if (!this.ctx) return;
      const ctx = this.ctx, t = ctx.currentTime + (delay || 0);
      const o = ctx.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
      const g = ctx.createGain();
      this._env(g, t, peak, dur);
      o.connect(g); g.connect(this.sfx);
      o.start(t); o.stop(t + dur + 0.05);
    },

    crash(intensity) {
      const k = Math.min(1, intensity || 1);
      this._noiseBurst(0.45, 'lowpass', 1400, 180, 0.5 * k);
      this._tone('sine', 130, 38, 0.35, 0.5 * k);
    },
    nearMiss() { this._noiseBurst(0.28, 'highpass', 500, 3200, 0.22); },
    checkpoint() {
      this._tone('sine', 880, 880, 0.12, 0.3);
      this._tone('sine', 1318.5, 1318.5, 0.16, 0.3, 0.11);
      this._tone('triangle', 1760, 1760, 0.22, 0.18, 0.22);
    },
    beep(final) {
      if (final) { this._tone('square', 987, 987, 0.3, 0.25); this._tone('square', 1318, 1318, 0.3, 0.12); }
      else this._tone('square', 659, 659, 0.11, 0.22);
    },
    click() { this._tone('sine', 1200, 900, 0.05, 0.15); },
    finish() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => this._tone('triangle', f, f, 0.24, 0.28, i * 0.13));
    },
    gameover() {
      const notes = [392, 329.6, 261.6, 196];
      notes.forEach((f, i) => this._tone('sawtooth', f, f * 0.98, 0.3, 0.16, i * 0.18));
    },

    /* -------------------------------------------------------------- music */
    _startMusicClock() {
      this._musicStep = 0;
      this._nextNoteTime = 0;
      this._stageMusic = null;
      const tick = () => {
        if (!this.ctx) return;
        const ahead = this.ctx.currentTime + 0.15;
        while (this._nextNoteTime < ahead) {
          this._scheduleStep(this._musicStep, this._nextNoteTime);
          this._nextNoteTime += this._stepDur();
          this._musicStep = (this._musicStep + 1) % 64;
        }
      };
      setInterval(tick, 40);
      tick();
    },

    setStageMusic(musicDef) { this._stageMusic = musicDef; },

    _stepDur() {
      const bpm = (this._stageMusic && this._stageMusic.bpm) || 128;
      return 60 / bpm / 4; /* 16th note */
    },

    _scheduleStep(step, when) {
      if (!this.musicOn || !this.ctx) return;
      const m = this._stageMusic;
      if (!m) return;
      const ctx = this.ctx;
      const bar = Math.floor(step / 16) % 4;
      const s16 = step % 16;
      const chord = m.chords[bar];
      const rootHz = m.root;

      /* bass: root on every beat */
      if (s16 % 4 === 0) {
        const o = ctx.createOscillator(); o.type = 'sawtooth';
        o.frequency.value = rootHz * Math.pow(2, chord[0] / 12) / 2;
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 320;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.16, when);
        g.gain.exponentialRampToValueAtTime(0.001, when + this._stepDur() * 3.4);
        o.connect(f); f.connect(g); g.connect(this.musicBus);
        o.start(when); o.stop(when + this._stepDur() * 4);
      }
      /* kick: four on the floor */
      if (s16 % 4 === 0) {
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(110, when);
        o.frequency.exponentialRampToValueAtTime(42, when + 0.11);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.30, when);
        g.gain.exponentialRampToValueAtTime(0.001, when + 0.13);
        o.connect(g); g.connect(this.musicBus);
        o.start(when); o.stop(when + 0.16);
      }
      /* hats on off-beats */
      if (s16 % 4 === 2) {
        const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
        const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 6500;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.05, when);
        g.gain.exponentialRampToValueAtTime(0.001, when + 0.05);
        src.connect(f); f.connect(g); g.connect(this.musicBus);
        src.start(when); src.stop(when + 0.08);
      }
      /* arp pluck on off-beats, through a feedback delay */
      if (s16 % 4 === 2) {
        const note = chord[(step / 2 | 0) % chord.length] + 12;
        const o = ctx.createOscillator(); o.type = 'triangle';
        o.frequency.value = rootHz * Math.pow(2, note / 12) * 2;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.09, when);
        g.gain.exponentialRampToValueAtTime(0.001, when + 0.22);
        if (!this._delayNode) {
          this._delayNode = ctx.createDelay(0.6);
          this._delayNode.delayTime.value = this._stepDur() * 3;
          const fb = ctx.createGain(); fb.gain.value = 0.30;
          this._delayNode.connect(fb); fb.connect(this._delayNode);
          this._delayNode.connect(this.musicBus);
        }
        o.connect(g); g.connect(this.musicBus); g.connect(this._delayNode);
        o.start(when); o.stop(when + 0.3);
      }
    },

    /* ----------------------------------------------------------- controls */
    setMuted(m) {
      this.muted = m;
      if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.02);
    },
    setMusic(on) {
      this.musicOn = on;
      if (this.musicBus) this.musicBus.gain.setTargetAtTime(on ? 0.5 : 0, this.ctx.currentTime, 0.05);
    },
    duckMusic(on) {
      if (this.musicBus) this.musicBus.gain.setTargetAtTime(on ? 0.12 : (this.musicOn ? 0.5 : 0), this.ctx.currentTime, 0.1);
    },
  };

  global.AudioSys = AudioSys;
  if (typeof module !== 'undefined' && module.exports) module.exports = AudioSys;
})(typeof window !== 'undefined' ? window : globalThis);