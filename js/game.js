/* DRIVER — game.js
   State machine, physics, rival AI, collisions, scoring, HUD, input.
   Boots on load; renders to #game canvas. */
(function (global) {
  'use strict';

  const U = global.Util;
  const Road = global.Road;
  const Render = global.Render;

  /* ------------------------------------------------------------ constants */
  const SEG = Road.SEGMENT_LENGTH;
  const ROAD_WIDTH = Road.ROAD_WIDTH;
  const FOV = 100;
  const CAMERA_HEIGHT = 1150;
  const CAMERA_DEPTH = 1 / Math.tan((FOV / 2) * Math.PI / 180);
  const PLAYER_Z = CAMERA_HEIGHT * CAMERA_DEPTH;

  const MAX_SPEED = SEG * 60;            /* 12000 u/s ≈ 296 km/h */
  const ACCEL = MAX_SPEED / 3.6;
  const BRAKE = -MAX_SPEED / 1.1;
  const DECEL = -MAX_SPEED / 6;
  const CENTRIFUGAL = 0.26;
  const STEER_RATE = 2.6;

  const PLAYER_W = Road.PLAYER_WORLD_W / ROAD_WIDTH;
  const NEAR_MISS_DIST = 0.55;
  const COMBO_WINDOW = 6;
   const SPIN_TIME = 0.9;
   const GRID_GAP = 14 * SEG;      /* arc distance between grid rows */
   const MAX_CARS = 8;             /* player + 7 rivals */

  const STATE = { TITLE: 0, COUNTDOWN: 1, RACING: 2, PAUSED: 3, FINISHED: 4, GAMEOVER: 5 };

  const $ = (id) => document.getElementById(id);
  const fmtScore = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  /* --------------------------------------------------------------- store */
  const Store = {
    KEY: 'driver.v1',
    _data: null,
    load() {
      if (this._data) return this._data;
      try { this._data = JSON.parse(global.localStorage.getItem(this.KEY)) || {}; }
      catch (e) { this._data = {}; }
      if (!this._data.records) this._data.records = {};
      if (!this._data.settings) this._data.settings = {};
      return this._data;
    },
    save() { try { global.localStorage.setItem(this.KEY, JSON.stringify(this._data)); } catch (e) {} },
    records() { return this.load().records; },
    settings() { return this.load().settings; },
    career() {
      const d = this.load();
      if (!d.career) d.career = { on: false, idx: 0, slot: MAX_CARS - 1 };
      return d.career;
    },
    best(stageId) { return this.records()[stageId] || null; },
    submit(stageId, res) {
      const rec = this.records();
      const cur = rec[stageId] || { bestScore: 0, bestTime: null, clears: 0 };
      const out = { score: false, time: false };
      if (res.score > (cur.bestScore || 0)) { cur.bestScore = res.score; out.score = true; }
      if (res.cleared && (cur.bestTime === null || res.time < cur.bestTime)) { cur.bestTime = res.time; out.time = true; }
      if (res.cleared) cur.clears = (cur.clears || 0) + 1;
      rec[stageId] = cur;
      this.save();
      return out;
    },
  };

  /* ---------------------------------------------------------------- game */
  const Game = {
    STATE,
    state: STATE.TITLE,
    stageIdx: 0,
    gridSlot: MAX_CARS - 1,
    place: MAX_CARS,
    time: 0,
    lastT: 0,
    W: 0, H: 0, dpr: 1,

    keys: { left: false, right: false, gas: false, brake: false },
    touch: { left: false, right: false, gas: false, brake: false },
    in: { left: false, right: false, gas: false, brake: false },
    _prevPadStart: false,
    _audioReady: false,

    /* ------------------------------------------------------------- setup */
    init() {
      this.canvas = $('game');
      this.overlay = $('overlay');
      this.ctx = this.overlay.getContext('2d');
      Render3D.init(this.canvas);

      const settings = Store.settings();
      global.AudioSys.musicOn = settings.music !== false;
      global.AudioSys.muted = settings.muted === true;
      this._syncToggleLabels();

      this.resize();
      global.addEventListener('resize', () => this.resize());

      this.buildStageCards();
      this.bindButtons();
      this.bindKeys();
      this.bindTouch();

      document.addEventListener('visibilitychange', () => {
        if (document.hidden && this.state === STATE.RACING) this.pause(true);
      });
      global.addEventListener('blur', () => {
        if (this.state === STATE.RACING) this.pause(true);
      });

      /* first-gesture audio unlock */
      const unlock = () => {
        if (this._audioReady) return;
        this._audioReady = true;
        global.AudioSys.init();
        global.AudioSys.resume();
        global.AudioSys.setStageMusic(this.theme && this.theme.music);
      };
      global.addEventListener('keydown', unlock);
      global.addEventListener('pointerdown', unlock);

      this.ensureTrack(this.stageIdx);
      this.startRun(true); /* demo attract mode behind the title */
      this.state = STATE.TITLE;
      this.showScreen('title');

      this.lastT = performance.now();
      requestAnimationFrame((t) => this.frame(t));
    },

    resize() {
      this.dpr = Math.min(global.devicePixelRatio || 1, 2);
      this.W = global.innerWidth;
      this.H = global.innerHeight;
      this.canvas.width = Math.round(this.W * this.dpr);
      this.canvas.height = Math.round(this.H * this.dpr);
      this.overlay.width = this.canvas.width;
      this.overlay.height = this.canvas.height;
      Render3D.resize(this.W, this.H);
    },

    ensureTrack(stageIdx) {
      const def = Road.TRACKS[stageIdx];
      if (this.track && this.track.def.id === def.id) return;
      this.stageIdx = stageIdx;
      this.track = Road.buildStage(def);
      this.theme = this.track.theme;
      global.AudioSys.setStageMusic(this.theme.music);
    },

    /* ------------------------------------------------------------- track */
    startRun(demo) {
      const def = this.track.def;
      this.position = 0;
      this.playerX = 0;
      this.speed = 0;
      this.surface = 'asphalt';
      this.surf = Road.SURFACES.asphalt;
      this.braking = false;
      /* grid start: rows of two behind the line, our slot from career place */
      const TL0 = this.track.trackLength;
      this.gridOff = Math.floor(this.gridSlot / 2) * GRID_GAP;
      this.startZ = U.increase(-this.gridOff, 0, TL0);
      this.position = this.startZ;
      this.raceDist = 0;
      this.finishDist = TL0 + this.gridOff;
      this.place = this.gridSlot + 1;
      this.timeLeft = def.timeStart;
      this.raceTime = 0;
      this.score = 0;
      this.combo = 0;
      this.comboTimer = 0;
      this.nearMisses = 0;
      this.damage = 0;
      this.topSpeed = 0;
      this.spinT = 0;
      this.spinDir = 1;
      this.invulnT = 0;
      this.shakeT = 0;
      this.shakeMag = 0;
      this.shakeDur = 1;
      this.steerSmooth = 0;
      this.checkpointsTaken = new Set();
      this.particles = [];
      this.texts = [];
      this.bgOffset = 0;
      this.lastPlayerSegIdx = -1;
      this._justHit = false;
      this.result = null;
      this.newRecords = null;
      this._resultsShown = false;
      this.demo = !!demo;
      this.weeds = [];
      this.peds = [];
      this.bots = [];
      this.splats = [];
      this.wobbleT = 0;
      this.weedCd = 0;
      this.pedHits = 0;
      this.view = this.view || 'cockpit';
      this.spawnRivals();
      this.spawnHazards();
      this.buildProgressMarks();
    },

    /* stage hazards from the stage def: weeds roll, peds and clankers cross */
    spawnHazards() {
      const hz = this.track.def.hazards || {};
      const TL = this.track.trackLength;
      for (let i = 0; i < (hz.weeds || 0); i++) {
        this.weeds.push({
          z: U.randRange(0.08, 0.95) * TL,
          worldW: 600,
          amp: U.randRange(1.5, 2.2),
          spd: U.randRange(0.5, 0.95),
          phase: U.randRange(0, Math.PI * 2),
          zSpeed: MAX_SPEED * 0.1,
          rot: 0,
          rotSpd: U.randRange(3, 7) * (Math.random() < 0.5 ? -1 : 1),
          offset: 0,
        });
      }
      for (let i = 0; i < (hz.peds || 0); i++) {
        this.peds.push(this._newPed(U.randRange(0.1, 0.9) * TL));
      }
      for (let i = 0; i < (hz.bots || 0); i++) {
        this.bots.push(this._newBot(U.randRange(0.1, 0.9) * TL));
      }
    },

    _newBot(z) {
      const dir = Math.random() < 0.5 ? 1 : -1;
      return {
        z: z, worldW: 520,
        offset: -dir * 1.8, dir: dir,
        spd: U.randRange(0.3, 0.5),
        phase: 0, frame: 0,
        hit: false, down: 0,
      };
    },

    _recycleBot(bot, pz, TL) {
      const nb = this._newBot(U.increase(pz + U.randRange(250, 500) * SEG, 0, TL));
      bot.z = nb.z; bot.offset = nb.offset; bot.dir = nb.dir; bot.spd = nb.spd;
      bot.hit = false; bot.down = 0; bot.phase = 0; bot.frame = 0;
    },

    _newPed(z) {
      const dir = Math.random() < 0.5 ? 1 : -1;
      return {
        z: z, worldW: 420,
        offset: -dir * 1.7, dir: dir,
        spd: U.randRange(0.45, 0.7),
        phase: 0, frame: 0,
        colorIdx: U.randInt(0, 4),
        hit: false, down: 0,
      };
    },

    _recyclePed(ped, pz, TL) {
      const np = this._newPed(U.increase(pz + U.randRange(250, 500) * SEG, 0, TL));
      ped.z = np.z; ped.offset = np.offset; ped.dir = np.dir; ped.spd = np.spd;
      ped.colorIdx = np.colorIdx; ped.hit = false; ped.down = 0;
      ped.phase = 0; ped.frame = 0;
    },

    updateHazards(dt) {
      const TL = this.track.trackLength;
      const pz = this.playerZ();
      for (let i = 0; i < this.weeds.length; i++) {
        const weed = this.weeds[i];
        weed.z = (weed.z + weed.zSpeed * dt) % TL;
        weed.phase += weed.spd * dt;
        weed.offset = Math.sin(weed.phase) * weed.amp;
        weed.rot += weed.rotSpd * dt;
        const ahead = U.ringDelta(weed.z, pz, TL);
        if (ahead < -20 * SEG || ahead > 500 * SEG) {
          weed.z = U.increase(pz + U.randRange(250, 480) * SEG, 0, TL);
          weed.phase = U.randRange(0, Math.PI * 2);
        }
      }
      for (let i = 0; i < this.peds.length; i++) {
        const ped = this.peds[i];
        if (ped.hit) {
          ped.down -= dt;
          if (ped.down <= 0) this._recyclePed(ped, pz, TL);
          continue;
        }
        ped.offset += ped.dir * ped.spd * dt;
        ped.phase += dt * 5;
        ped.frame = Math.floor(ped.phase) % 2;
        const ahead = U.ringDelta(ped.z, pz, TL);
        if (ahead < -15 * SEG || ahead > 500 * SEG || Math.abs(ped.offset) > 1.75) {
          this._recyclePed(ped, pz, TL);
        }
      }
      for (let i = 0; i < this.bots.length; i++) {
        const bot = this.bots[i];
        if (bot.hit) {
          bot.down -= dt;
          if (bot.down <= 0) this._recycleBot(bot, pz, TL);
          continue;
        }
        bot.offset += bot.dir * bot.spd * dt;
        bot.phase += dt * 4;
        bot.frame = Math.floor(bot.phase) % 2;
        const ahead = U.ringDelta(bot.z, pz, TL);
        if (ahead < -15 * SEG || ahead > 500 * SEG || Math.abs(bot.offset) > 1.85) {
          this._recycleBot(bot, pz, TL);
        }
      }
      if (this.wobbleT > 0) this.wobbleT -= dt;
      if (this.weedCd > 0) this.weedCd -= dt;
      for (let i = this.splats.length - 1; i >= 0; i--) {
        this.splats[i].age += dt;
        if (this.splats[i].age > this.splats[i].life) this.splats.splice(i, 1);
      }
    },

    hitPed(ped) {
      ped.hit = true;
      ped.down = 1.1;
      this.pedHits++;
      this.speed *= 0.35;
      this.invulnT = 0.8;
      this._justHit = true;
      this.combo = 0;
      this.spawnSplat();
      global.AudioSys.crash(1);
      this.shake(0.55, 16);
      this.spawnDust(10);
      if (this.pedHits >= 3) {
        this.popup('STRIKE 3/3', '#ff2d2d', this.W / 2, this.H * 0.36, 40);
        this.restartAtCheckpoint();
      } else {
        this.popup('STRIKE ' + this.pedHits + '/3', '#ff2d2d', this.W / 2, this.H * 0.36, 36);
      }
    },

    hitBot(bot) {
      bot.hit = true;
      bot.down = 1.2;
      this.speed *= 0.4;
      this.timeLeft -= 2;
      this.damage += 25;
      this.invulnT = 0.8;
      this._justHit = true;
      this.combo = 0;
      this.spawnSparks(this.playerX >= bot.offset ? 1 : -1);
      global.AudioSys.crash(0.7);
      this.shake(0.45, 14);
      this.popup('CLANK!  −2s', '#9fd8ff', this.W / 2, this.H * 0.38, 34);
    },

    spawnSplat() {
      const blobs = [];
      const n = 7 + Math.floor(Math.random() * 5);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = i === 0 ? 0 : 12 + Math.random() * 62;
        blobs.push({
          dx: Math.cos(a) * d,
          dy: Math.sin(a) * d * 0.8,
          r: i === 0 ? 26 + Math.random() * 12 : 5 + Math.random() * 16,
        });
      }
      const drips = [];
      for (let i = 0; i < 3; i++) {
        drips.push({
          dx: U.randRange(-34, 34),
          dy: 12 + Math.random() * 22,
          len: 22 + Math.random() * 55,
          w: 3 + Math.random() * 4,
        });
      }
      this.splats.push({
        x: this.W * U.randRange(0.3, 0.7),
        y: this.H * U.randRange(0.3, 0.7),
        scale: U.randRange(0.8, 1.5) * (Math.min(this.W, this.H) / 720),
        blobs: blobs, drips: drips,
        age: 0, life: 5,
      });
    },

    /* third strike: rewind to the last checkpoint taken */
    restartAtCheckpoint() {
      let last = 0;
      this.checkpointsTaken.forEach((idx) => { if (idx > last) last = idx; });
      this.position = (last * SEG) % this.track.trackLength;
      this.raceDist = (this.position - this.startZ + this.track.trackLength) % this.track.trackLength;
      this.playerX = 0;
      this.speed = 0;
      this.spinT = 0;
      this.invulnT = 1.5;
      this.pedHits = 0;
      this.splats.length = 0;
      this.lastPlayerSegIdx = last;
      const TL = this.track.trackLength;
      const pz = this.playerZ();
      for (let i = 0; i < this.peds.length; i++) this._recyclePed(this.peds[i], pz, TL);
      this.popup('BACK TO CHECKPOINT', this.theme.accent, this.W / 2, this.H * 0.3, 34);
    },

    /* rival fleet: same car shape as the player, different liveries.
       They line up on the grid and race for real once GO! drops. */
    spawnRivals() {
      this.cars = [];
      const TL = this.track.trackLength;
      const free = [];
      for (let i = 0; i < MAX_CARS; i++) if (i !== this.gridSlot) free.push(i);
      const rivals = [];
      for (let i = 0; i < MAX_CARS - 1; i++) {
        rivals.push({
          skill: U.clamp(0.80 + 0.028 * this.track.def.difficulty + U.randRange(-0.03, 0.06), 0.75, 0.99),
          colors: Road.RIVAL_COLORS[i % Road.RIVAL_COLORS.length],
        });
      }
      rivals.sort((a, b) => b.skill - a.skill);
      for (let i = 0; i < rivals.length; i++) {
        const slot = free[i];
        const off = Math.floor(slot / 2) * GRID_GAP;
        const r = rivals[i];
        r.slot = slot;
        r.startZ = U.increase(-off, 0, TL);
        r.z = r.startZ;
        r.off = off;
        r.offset = slot % 2 ? 0.33 : -0.33;
        r.dist = 0;
        r.v = 0;
        r.worldW = Road.PLAYER_WORLD_W;
        r.phase = U.randRange(0, Math.PI * 2);
        r.finished = false;
        r.finishTime = null;
        r.wasAhead = true;
        this.cars.push(r);
      }
    },

    buildProgressMarks() {
      const marks = $('progress-marks');
      marks.innerHTML = '';
      this.track.checkpoints.forEach((idx, i) => {
        const m = document.createElement('span');
        m.className = 'p-mark';
        m.id = 'pmark-' + i;
        m.style.left = (idx / this.track.segmentCount * 100) + '%';
        marks.appendChild(m);
      });
    },

    playerZ() { return (this.position + PLAYER_Z) % this.track.trackLength; },

    /* world x/z of an arc position + lateral offset (minimap dots);
       lateral sign matches Render3D.worldAt */
    worldPos(z, offset) {
      const TL = this.track.trackLength;
      const c = this.track.center;
      const n = this.track.segmentCount;
      const f = (((z % TL) + TL) % TL) / SEG;
      const i0 = Math.floor(f) % n, i1 = (i0 + 1) % n;
      const t = f - Math.floor(f);
      const a = c[i0], b = c[i1];
      const x = a.x + (b.x - a.x) * t, zz = a.z + (b.z - a.z) * t;
      const h = a.h + (b.h - a.h) * t;
      const lat = offset * ROAD_WIDTH;
      return [x - Math.cos(h) * lat, zz + Math.sin(h) * lat];
    },

    /* --------------------------------------------------------- UI wiring */
    buildStageCards() {
      const wrap = $('stage-select');
      wrap.innerHTML = '';
      Road.TRACKS.forEach((st, i) => {
        const card = document.createElement('button');
        card.className = 'stage-card';
        card.type = 'button';
        card.dataset.idx = String(i);
        const stars = '★'.repeat(Math.min(st.difficulty, 5)) + '☆'.repeat(Math.max(0, 5 - st.difficulty));
        card.innerHTML =
          '<span class="swatch" style="background:linear-gradient(135deg,' + st.theme.sky[1] + ',' + st.theme.accent + ')"></span>' +
          '<span class="stage-name">' + st.name + '</span>' +
          '<span class="stage-sub">' + st.sub + '</span>' +
          '<span class="stage-diff">' + stars + '</span>' +
          '<span class="stage-record" id="record-' + st.id + '"></span>';
        card.addEventListener('click', () => {
          global.AudioSys.click();
          this.selectStage(i);
        });
        wrap.appendChild(card);
      });
      this.selectStage(0);
      this.refreshRecords();
    },

    refreshRecords() {
      Road.TRACKS.forEach((st) => {
        const elRec = $('record-' + st.id);
        if (!elRec) return;
        const b = Store.best(st.id);
        elRec.textContent = (b && (b.bestScore > 0 || b.bestTime !== null))
          ? 'BEST ' + fmtScore(b.bestScore || 0) + (b.bestTime !== null ? ' · ' + U.formatTime(b.bestTime) : '')
          : 'NO RECORD YET';
      });
    },

    selectStage(i) {
      this.stageIdx = i;
      document.querySelectorAll('.stage-card').forEach((c) => {
        c.classList.toggle('selected', Number(c.dataset.idx) === i);
      });
    },

    bindButtons() {
      $('btn-start').addEventListener('click', () => { global.AudioSys.click(); this.startFromTitle(); });
      $('btn-resume').addEventListener('click', () => { global.AudioSys.click(); this.pause(false); });
      $('btn-restart-p').addEventListener('click', () => { global.AudioSys.click(); this.restart(); });
      $('btn-quit-p').addEventListener('click', () => { global.AudioSys.click(); this.toTitle(); });
      $('btn-next').addEventListener('click', () => { global.AudioSys.click(); this.nextTrack(); });
      $('btn-career').addEventListener('click', () => this.toggleCareer());
      this.refreshCareerLabel();
      $('btn-retry').addEventListener('click', () => { global.AudioSys.click(); this.restart(); });
      $('btn-quit').addEventListener('click', () => { global.AudioSys.click(); this.toTitle(); });
      $('btn-music').addEventListener('click', () => this.toggleMusic());
      $('btn-sound').addEventListener('click', () => this.toggleMute());
    },

    bindKeys() {
      global.addEventListener('keydown', (e) => this.onKey(e, true));
      global.addEventListener('keyup', (e) => this.onKey(e, false));
    },

    onKey(e, down) {
      const k = e.key;
      let used = true;
      switch (k) {
        case 'ArrowLeft': case 'a': case 'A': this.keys.left = down; break;
        case 'ArrowRight': case 'd': case 'D': this.keys.right = down; break;
        case 'ArrowUp': case 'w': case 'W': this.keys.gas = down; break;
        case 'ArrowDown': case 's': case 'S': this.keys.brake = down; break;
        case 'Enter': case ' ':
          if (down) this.confirm();
          break;
        case 'p': case 'P': case 'Escape':
          if (down) {
            if (this.state === STATE.RACING) this.pause(true);
            else if (this.state === STATE.PAUSED) this.pause(false);
          }
          break;
        case 'm': case 'M':
          if (down) this.toggleMute();
          break;
        case 'c': case 'C':
          if (down && this.state !== STATE.PAUSED) {
            this.view = this.view === 'cockpit' ? 'chase' : 'cockpit';
            this.popup(this.view === 'cockpit' ? 'COCKPIT VIEW' : 'CHASE VIEW',
              '#9fd8ff', this.W / 2, this.H * 0.26, 24);
          }
          break;
        case 'r': case 'R':
          if (down && this.state !== STATE.TITLE) this.restart();
          break;
        case '1': case '2': case '3': case '4': case '5': case '6':
          if (down && this.state === STATE.TITLE) this.selectStage(Number(k) - 1);
          break;
        default: used = false;
      }
      if (used && (k === ' ' || k.indexOf('Arrow') === 0)) e.preventDefault();
    },

    confirm() {
      switch (this.state) {
        case STATE.TITLE: this.startFromTitle(); break;
        case STATE.PAUSED: this.pause(false); break;
        case STATE.FINISHED:
          if (this._resultsShown) {
            if (this.stageIdx < Road.TRACKS.length - 1) this.nextTrack();
            else this.toTitle();
          }
          break;
        case STATE.GAMEOVER:
          if (this._resultsShown) this.restart();
          break;
      }
    },

    bindTouch() {
      const isTouch = ('ontouchstart' in global) || navigator.maxTouchPoints > 0;
      if (!isTouch) return;
      document.body.classList.add('touch-device');
      const bind = (id, prop) => {
        const elBtn = $(id);
        const on = (e) => { e.preventDefault(); this.touch[prop] = true; elBtn.classList.add('active'); };
        const off = (e) => { e.preventDefault(); this.touch[prop] = false; elBtn.classList.remove('active'); };
        elBtn.addEventListener('pointerdown', on);
        elBtn.addEventListener('pointerup', off);
        elBtn.addEventListener('pointercancel', off);
        elBtn.addEventListener('pointerleave', off);
        elBtn.addEventListener('contextmenu', (e) => e.preventDefault());
      };
      bind('t-left', 'left');
      bind('t-right', 'right');
      bind('t-gas', 'gas');
      bind('t-brake', 'brake');
    },

    toggleMusic() {
      const on = !(global.AudioSys.musicOn);
      global.AudioSys.setMusic(on);
      Store.load().settings.music = on;
      Store.save();
      this._syncToggleLabels();
      global.AudioSys.click();
    },

    toggleMute() {
      const m = !(global.AudioSys.muted);
      global.AudioSys.setMuted(m);
      Store.load().settings.muted = m;
      Store.save();
      this._syncToggleLabels();
    },

    _syncToggleLabels() {
      const bm = $('btn-music'), bs = $('btn-sound');
      if (bm) bm.textContent = 'MUSIC: ' + (global.AudioSys.musicOn ? 'ON' : 'OFF');
      if (bs) bs.textContent = 'SOUND: ' + (global.AudioSys.muted ? 'OFF' : 'ON');
    },

    showScreen(name) {
      ['title', 'count', 'pause', 'results'].forEach((s) => {
        $('screen-' + s).classList.toggle('hidden', s !== name);
      });
    },

    /* -------------------------------------------------------- state flow */
    startFromTitle() {
      const c = Store.career();
      if (c.on) {
        if (c.idx >= Road.TRACKS.length) { c.idx = 0; c.slot = MAX_CARS - 1; Store.save(); }
        this.stageIdx = c.idx;
        this.gridSlot = c.slot;
        this.selectStage(c.idx);
      } else {
        this.gridSlot = MAX_CARS - 1;
      }
      this.ensureTrack(this.stageIdx);
      this.startRun(false);
      this.beginCountdown();
    },

    /* next circuit: starting from the grid slot we earned last time */
    nextTrack() {
      const nxt = this.stageIdx + 1;
      if (nxt >= Road.TRACKS.length) { this.toTitle(); return; }
      const c = Store.career();
      this.gridSlot = c.on ? U.clamp(c.slot, 0, MAX_CARS - 1) : MAX_CARS - 1;
      this.ensureTrack(nxt);
      this.startRun(false);
      this.beginCountdown();
    },

    toggleCareer() {
      const c = Store.career();
      c.on = !c.on;
      Store.save();
      this.refreshCareerLabel();
      global.AudioSys.click();
      if (c.on) this.selectStage(Math.min(c.idx, Road.TRACKS.length - 1));
    },

    refreshCareerLabel() {
      const el = $('btn-career');
      if (!el) return;
      const c = Store.career();
      el.textContent = !c.on ? 'CAREER: OFF'
        : c.idx >= Road.TRACKS.length ? 'CAREER: COMPLETE'
          : 'CAREER: TRACK ' + (c.idx + 1) + ' · P' + (c.slot + 1);
      el.classList.toggle('primary', c.on);
    },

    beginCountdown() {
      this.state = STATE.COUNTDOWN;
      this.cdT = 3.4;
      this._lastCd = 4;
      this.showScreen('count');
      global.AudioSys.duckMusic(false);
    },

    restart() {
      this.startRun(false);
      this.beginCountdown();
    },

    toTitle() {
      this.state = STATE.TITLE;
      this.startRun(true);
      this.showScreen('title');
      this.refreshRecords();
      this.refreshCareerLabel();
      const c = Store.career();
      if (c.on) this.selectStage(Math.min(c.idx, Road.TRACKS.length - 1));
      global.AudioSys.duckMusic(false);
    },

    pause(on) {
      if (on && this.state === STATE.RACING) {
        this.state = STATE.PAUSED;
        this.showScreen('pause');
        global.AudioSys.duckMusic(true);
      } else if (!on && this.state === STATE.PAUSED) {
        this.state = STATE.RACING;
        this.showScreen(null);
        global.AudioSys.duckMusic(false);
      }
    },

    finishRun() {
      this.state = STATE.FINISHED;
      this._finishDelay = 1.1;
      const timeBonus = Math.round(this.timeLeft * 100);
      this.score += 5000 + timeBonus;
      this.result = {
        time: this.raceTime,
        score: Math.round(this.score),
        nearMisses: this.nearMisses,
        damage: this.damage,
        topSpeed: this.topSpeed / MAX_SPEED * 296,
        timeBonus,
        cleared: true,
      };
      this.newRecords = Store.submit(this.track.def.id, this.result);
      /* career: the next circuit starts from our grid slot */
      const c = Store.career();
      if (c.on) {
        c.slot = Math.min(this.place - 1, MAX_CARS - 1);
        c.idx = this.stageIdx + 1;
        Store.save();
      }
      global.AudioSys.finish();
      global.AudioSys.duckMusic(true);
    },

    gameOver() {
      this.state = STATE.GAMEOVER;
      this._overDelay = 0.9;
      this.result = {
        time: this.raceTime,
        score: Math.round(this.score),
        nearMisses: this.nearMisses,
        damage: this.damage,
        topSpeed: this.topSpeed / MAX_SPEED * 296,
        timeBonus: 0,
        cleared: false,
      };
      this.newRecords = Store.submit(this.track.def.id, this.result);
      global.AudioSys.gameover();
      global.AudioSys.duckMusic(true);
    },

    showResults() {
      this._resultsShown = true;
      const r = this.result;
      $('result-title').textContent = r.cleared ? 'STAGE CLEAR!' : 'TIME UP';
      $('result-title').classList.toggle('fail', !r.cleared);
      const badge = $('result-badge');
      const recs = [];
      if (this.newRecords && this.newRecords.score) recs.push('NEW SCORE RECORD');
      if (this.newRecords && this.newRecords.time) recs.push('NEW LAP RECORD');
      badge.textContent = recs.join(' · ');
      badge.classList.toggle('hidden', recs.length === 0);

      const best = Store.best(this.track.def.id);
      const rows = [
        ['TIME', U.formatTime(r.time)],
        ['BEST TIME', best && best.bestTime !== null ? U.formatTime(best.bestTime) : '—'],
        ['SCORE', fmtScore(r.score)],
        ['BEST SCORE', best ? fmtScore(best.bestScore || 0) : '—'],
        ['NEAR MISSES', String(r.nearMisses)],
        ['DAMAGE', String(r.damage || 0) + ' pts'],
        ['TOP SPEED', Math.round(r.topSpeed) + ' km/h'],
      ];
      if (r.cleared) {
        rows.splice(2, 0, ['TIME BONUS', '+' + fmtScore(r.timeBonus)]);
        rows.push(['FINISH', 'P' + this.place + ' / ' + MAX_CARS]);
      }
      $('result-stats').innerHTML = rows.map((row) =>
        '<div class="stat-row"><span>' + row[0] + '</span><b>' + row[1] + '</b></div>').join('');

      const c = Store.career();
      const nextEl = $('result-next');
      if (c.on && r.cleared) {
        nextEl.textContent = c.idx >= Road.TRACKS.length
          ? 'CAREER COMPLETE · FINAL GRID P' + (c.slot + 1)
          : 'NEXT: ' + Road.TRACKS[c.idx].name + ' · STARTING P' + (c.slot + 1);
        nextEl.classList.remove('hidden');
      } else {
        nextEl.classList.add('hidden');
      }
      $('btn-next').classList.toggle('hidden', !(r.cleared && this.stageIdx < Road.TRACKS.length - 1));
      this.showScreen('results');
    },

    /* -------------------------------------------------------------- input */
    pollInput() {
      const gp = this._gamepadState();
      this.in.left = this.keys.left || this.touch.left || gp.left;
      this.in.right = this.keys.right || this.touch.right || gp.right;
      this.in.gas = this.keys.gas || this.touch.gas || gp.gas;
      this.in.brake = this.keys.brake || this.touch.brake || gp.brake;
      if (gp.start && !this._prevPadStart) {
        if (this.state === STATE.TITLE) this.startFromTitle();
        else if (this.state === STATE.RACING) this.pause(true);
        else if (this.state === STATE.PAUSED) this.pause(false);
        else this.confirm();
      }
      this._prevPadStart = gp.start;
    },

    _gamepadState() {
      const s = { left: false, right: false, gas: false, brake: false, start: false };
      const pads = (navigator.getGamepads && navigator.getGamepads()) || [];
      for (let i = 0; i < pads.length; i++) {
        const gp = pads[i];
        if (!gp || !gp.connected) continue;
        const ax = gp.axes[0] || 0;
        if (ax < -0.2) s.left = true;
        if (ax > 0.2) s.right = true;
        const b = gp.buttons;
        if ((b[0] && b[0].pressed) || (b[7] && b[7].value > 0.25)) s.gas = true;
        if ((b[2] && b[2].pressed) || (b[6] && b[6].value > 0.25)) s.brake = true;
        if (b[9] && b[9].pressed) s.start = true;
      }
      return s;
    },

    /* ------------------------------------------------------------- update */
    frame(now) {
      requestAnimationFrame((t) => this.frame(t));
      let dt = (now - this.lastT) / 1000;
      this.lastT = now;
      if (!(dt > 0)) dt = 0.0001;
      if (dt > 0.05) dt = 0.05;
      this._dt = dt;
      this.time += dt;
      this.pollInput();
      this.update(dt);
      this.render();
      this.syncHud();
    },

    update(dt) {
      switch (this.state) {
        case STATE.TITLE: this.updateDemo(dt); break;
        case STATE.COUNTDOWN: this.updateCountdown(dt); break;
        case STATE.RACING: this.updateRacing(dt); break;
        case STATE.PAUSED:
          global.AudioSys.setEngine(0, 0, 0, false, false);
          break;
        case STATE.FINISHED: case STATE.GAMEOVER: this.updateCoast(dt); break;
      }
      this.updateFx(dt);
    },

    updateDemo(dt) {
      this.position = U.increase(this.position, MAX_SPEED * 0.42 * dt, this.track.trackLength);
      this.playerX = Math.sin(this.time * 0.4) * 0.22;
      const seg = Road.findSegment(this.track.segments, this.playerZ());
      this.bgOffset += seg.curve * 0.42 * dt * 60;
      this.updateRivals(dt);
      this.updateHazards(dt);
      global.AudioSys.setEngine(0.1, 0, 0.3, false, false);
    },

    updateCountdown(dt) {
      this.cdT -= dt;
      const n = Math.ceil(this.cdT);
      if (n !== this._lastCd && n >= 0) {
        this._lastCd = n;
        const elNum = $('count-num');
        elNum.textContent = n > 0 ? String(n) : 'GO!';
        elNum.classList.toggle('go', n === 0);
        elNum.classList.remove('pop');
        void elNum.offsetWidth; /* restart CSS animation */
        elNum.classList.add('pop');
        global.AudioSys.beep(n === 0);
      }
      this.updateRivals(dt);
      this.updateHazards(dt);
      const rev = this.in.gas ? 0.55 + 0.3 * Math.sin(this.time * 28) : 0.08;
      global.AudioSys.setEngine(rev, this.in.gas ? 1 : 0, 0, false, true);
      if (this.cdT <= 0) {
        this.state = STATE.RACING;
        this.showScreen(null);
        this.popup('GO!', '#7dff8a', this.W / 2, this.H * 0.4, 54);
      }
    },

    updateRacing(dt) {
      const trackLength = this.track.trackLength;
      const seg = Road.findSegment(this.track.segments, this.playerZ());
      const speedPct = this.speed / MAX_SPEED;
      const offroad = Math.abs(this.playerX) > 1;

      if (this.spinT > 0) this.spinT -= dt;
      this._justHit = false;

      /* longitudinal */
      if (this.spinT <= 0) {
        if (this.in.gas) this.speed += ACCEL * dt;
        else if (this.in.brake) this.speed += BRAKE * dt;
        else this.speed += DECEL * dt;
      } else {
        this.speed += DECEL * 2.5 * dt;
      }
      /* off-road: drag and a speed ceiling that scale with how deep past
         the rumble strip you are — clipping the edge barely costs speed */
      const off = Math.abs(this.playerX) - 1;
      if (off > 0) {
        const depth = Math.min(1, off / 1.2);
        /* drag must stay under throttle accel (0.20) or the car stalls dead
           deep off-track and the clock runs out while it cannot move */
        this.speed -= MAX_SPEED * (0.07 + 0.11 * depth) * dt;
        const cap = MAX_SPEED * U.clamp(0.92 - off * 0.48, 0.28, 0.92);
        if (this.speed > cap) this.speed += (cap - this.speed) * Math.min(1, dt * 3);
      }
      this.speed = U.clamp(this.speed, 0, MAX_SPEED);

      /* surface physics: grip scales steering, cap limits top speed,
         drag bleeds speed, mud pulls the wheel, rough surfaces rattle */
      const surf = Road.SURFACES[seg.surface] || Road.SURFACES.asphalt;
      this.surf = surf;
      this.braking = this.in.brake && this.speed > 100 && this.spinT <= 0;
      const surfCap = MAX_SPEED * surf.cap;
      if (this.speed > surfCap) this.speed += (surfCap - this.speed) * Math.min(1, dt * 2.5);
      /* drag scales with speed: a constant force bigger than throttle accel
         (mud 0.30 vs 0.20) pushed the car into reverse and pinned it stuck
         on mud patches (e.g. the canyon crown) while the clock ran out */
      this.speed -= MAX_SPEED * surf.drag * dt * U.clamp(this.speed / (MAX_SPEED * 0.3), 0, 1);
      this.speed = U.clamp(this.speed, 0, MAX_SPEED);
      this.spawnSurfaceFx(dt, seg.surface);

      /* lateral */
      if (this.spinT <= 0) {
        const steer = (this.in.right ? 1 : 0) - (this.in.left ? 1 : 0);
        this.steerSmooth = U.lerp(this.steerSmooth, steer, Math.min(1, dt * 9));
        /* some steering authority even at low speed, full authority at pace */
        const authority = (0.55 + 0.45 * Math.min(1, speedPct * 1.5)) * (0.45 + 0.55 * surf.grip);
        const dx = dt * STEER_RATE * authority;
        this.playerX += this.steerSmooth * dx;
        this.playerX -= dx * speedPct * seg.curve * CENTRIFUGAL * (1 + (1 - surf.grip) * 0.9);
        if (surf.pull) this.playerX += Math.sin(this.position * 0.004 + this.time * 1.7) * surf.pull * dt * speedPct;
      } else {
        this.steerSmooth = U.lerp(this.steerSmooth, 0, Math.min(1, dt * 4));
      }
      this.playerX = U.clamp(this.playerX, -2.2, 2.2);

      /* move: race distance is measured from the grid, position wraps the ring */
      this.raceDist += this.speed * dt;
      this.position = (this.startZ + this.raceDist) % trackLength;
      this.bgOffset += seg.curve * speedPct * dt * 60;

      /* checkpoints */
      this.checkCheckpoints();

      /* finish line */
      if (this.raceDist >= this.finishDist) { this.finishRun(); return; }

      /* timer */
      this.timeLeft -= dt;
      this.raceTime += dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.gameOver();
        return;
      }

      /* world */
      this.updateRivals(dt);
      this.updateHazards(dt);
      this.checkCollisions();
      this.checkNearMisses();

      /* scoring */
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
      const mult = 1 + Math.min(this.combo, 8) * 0.25;
      this.score += speedPct * dt * 100 * mult;
      if (this.speed > this.topSpeed) this.topSpeed = this.speed;

      /* fx + audio */
      if (offroad && this.speed > MAX_SPEED * 0.08 && Math.random() < dt * 45) this.spawnDust();
      if (this.shakeT > 0) this.shakeT -= dt;
      if (this.invulnT > 0) this.invulnT -= dt;
      global.AudioSys.setEngine(speedPct, this.in.gas ? 1 : 0, speedPct, offroad, true);
    },

    updateCoast(dt) {
      /* car rolls to a stop behind the results overlay */
      this.speed = Math.max(0, this.speed + DECEL * 3 * dt);
      this.position = U.increase(this.position, this.speed * dt, this.track.trackLength);
      this.updateRivals(dt);
      if (this.shakeT > 0) this.shakeT -= dt;
      global.AudioSys.setEngine(this.speed / MAX_SPEED, 0, this.speed / MAX_SPEED, false, this.speed > 100);

      const delayKey = this.state === STATE.FINISHED ? '_finishDelay' : '_overDelay';
      if (this[delayKey] > 0) {
        this[delayKey] -= dt;
        if (this[delayKey] <= 0 && !this._resultsShown) this.showResults();
      }
    },

    checkCheckpoints() {
      const n = this.track.segmentCount;
      const trackLength = this.track.trackLength;
      const newIdx = Math.floor((this.playerZ() % trackLength) / SEG) % n;
      if (this.lastPlayerSegIdx >= 0 && this.lastPlayerSegIdx !== newIdx) {
        let idx = (this.lastPlayerSegIdx + 1) % n;
        let guard = 0;
        while (idx !== newIdx && guard++ <= n) {
          this.hitSegment(idx);
          idx = (idx + 1) % n;
        }
        this.hitSegment(newIdx);
      }
      this.lastPlayerSegIdx = newIdx;
    },

    hitSegment(idx) {
      const segment = this.track.segments[idx];
      if (segment.checkpoint < 0 || this.checkpointsTaken.has(idx)) return;
      this.checkpointsTaken.add(idx);
      this.timeLeft += this.track.def.timeBonus;
      this.score += 1000;
      global.AudioSys.checkpoint();
      this.popup('CHECKPOINT  +' + this.track.def.timeBonus + 's', this.theme.accent, this.W / 2, this.H * 0.30, 34);
      const mark = $('pmark-' + segment.checkpoint);
      if (mark) mark.classList.add('taken');
    },

    updateRivals(dt) {
      const trackLength = this.track.trackLength;
      const n = this.track.segmentCount;
      const carsBySeg = this._carsBySeg || (this._carsBySeg = new Map());
      carsBySeg.clear();
      const racing = this.state === STATE.RACING;
      for (let i = 0; i < this.cars.length; i++) {
        const car = this.cars[i];
        if (racing && !car.finished) {
          const seg = Road.findSegment(this.track.segments, car.z);
          const surf = Road.SURFACES[seg.surface] || Road.SURFACES.asphalt;
          let target = MAX_SPEED * car.skill * surf.cap;
          /* ease off behind anyone slower directly ahead in our lane */
          let aheadD = 1e9, aheadV = 0, hasHead = false;
          for (let j = 0; j < this.cars.length; j++) {
            const o = this.cars[j];
            if (o === car || o.finished) continue;
            const d = U.ringDelta(o.z, car.z, trackLength);
            if (d > 0 && d < 10 * SEG && Math.abs(o.offset - car.offset) < 0.42 && d < aheadD) {
              aheadD = d; aheadV = o.v; hasHead = true;
            }
          }
          const pd = U.ringDelta(this.playerZ(), car.z, trackLength);
          if (pd > 0 && pd < 10 * SEG && Math.abs(this.playerX - car.offset) < 0.42 && pd < aheadD) {
            aheadD = pd; aheadV = this.speed; hasHead = true;
          }
          if (hasHead && aheadV < target) target = aheadV * 0.9;
          car.v += U.clamp(target - car.v, -5200 * dt, 2600 * dt);
          car.dist += car.v * dt;
          /* rivals start behind the line: they must cover their grid gap too */
          if (car.dist >= trackLength + car.off) {
            car.finished = true;
            car.finishTime = this.raceTime;
          }
          /* racing line: hug our grid column with a slow wander */
          car.phase += dt * 0.7;
          const line = (car.slot % 2 ? 0.33 : -0.33) + Math.sin(car.phase) * 0.06;
          car.offset += U.clamp(line - car.offset, -1.4, 1.4) * dt * 1.6;
          car.offset = U.clamp(car.offset, -0.45, 0.45);
        }
        car.z = U.increase(car.startZ + car.dist, 0, trackLength);
        const idx = Math.floor(car.z / SEG) % n;
        let arr = carsBySeg.get(idx);
        if (!arr) { arr = []; carsBySeg.set(idx, arr); }
        arr.push(car);
      }
      this.carsBySeg = carsBySeg;

      /* live position: progress measured from the start line, so the grid
         order holds during the countdown and overtakes count once racing */
      const myProg = this.raceDist - this.gridOff;
      let ahead = 0;
      for (let i = 0; i < this.cars.length; i++) {
        const r = this.cars[i];
        if (r.finished || r.dist - r.off > myProg) ahead++;
      }
      this.place = 1 + ahead;
    },

    checkCollisions() {
      if (this.invulnT > 0 || this.spinT > 0) return;
      const trackLength = this.track.trackLength;
      const n = this.track.segmentCount;
      const pz = this.playerZ();
      const idx = Math.floor((pz % trackLength) / SEG) % n;

      /* traffic */
      for (let k = 0; k <= 3; k++) {
        const arr = this._carsBySeg.get((idx + k) % n);
        if (!arr) continue;
        for (let ci = 0; ci < arr.length; ci++) {
          const car = arr[ci];
          const dz = U.ringDelta(car.z, pz, trackLength);
          if (dz > -SEG * 0.8 && dz < SEG * 2.2) {
            const carW = car.worldW / ROAD_WIDTH;
            if (U.overlap(this.playerX, PLAYER_W, car.offset, carW, 0.82)) {
              this.hitCar(car);
              return;
            }
          }
        }
      }

      /* tumbleweeds — distraction: minor slow + camera wobble */
      for (let i = 0; i < this.weeds.length; i++) {
        const weed = this.weeds[i];
        const dz = U.ringDelta(weed.z, pz, trackLength);
        if (dz > -SEG * 0.6 && dz < SEG * 1.2 && this.weedCd <= 0) {
          const ww = weed.worldW / ROAD_WIDTH;
          if (U.overlap(this.playerX, PLAYER_W * 0.8, weed.offset, ww, 0.8)) {
            this.weedCd = 1.2;
            this.speed *= 0.8;
            this.wobbleT = 0.9;
            this.combo = 0;
            global.AudioSys.crash(0.2);
            this.shake(0.25, 10);
            this.spawnDust(6);
            this.popup('TUMBLEWEED!', '#d8b06a', this.W / 2, this.H * 0.4, 26);
          }
        }
      }

      /* pedestrians — splat + strike counter */
      for (let i = 0; i < this.peds.length; i++) {
        const ped = this.peds[i];
        if (ped.hit) continue;
        const dz = U.ringDelta(ped.z, pz, trackLength);
        if (dz > -SEG * 0.5 && dz < SEG * 1.0) {
          const pw = ped.worldW / ROAD_WIDTH;
          if (U.overlap(this.playerX, PLAYER_W, ped.offset, pw, 0.75)) {
            this.hitPed(ped);
            return;
          }
        }
      }

      /* clankers — heavy slow + clock penalty + spark shower */
      for (let i = 0; i < this.bots.length; i++) {
        const bot = this.bots[i];
        if (bot.hit) continue;
        const dz = U.ringDelta(bot.z, pz, trackLength);
        if (dz > -SEG * 0.5 && dz < SEG * 1.0) {
          const bw = bot.worldW / ROAD_WIDTH;
          if (U.overlap(this.playerX, PLAYER_W, bot.offset, bw, 0.75)) {
            this.hitBot(bot);
            return;
          }
        }
      }

      /* scenery */
      for (let k = 0; k <= 2; k++) {
        const segment = this.track.segments[(idx + k) % n];
        for (let si = 0; si < segment.sprites.length; si++) {
          const sprite = segment.sprites[si];
          const meta = Road.SPRITE_META[sprite.key];
          if (!meta || (!meta.hard && meta.soft === undefined)) continue;
          const dz = U.ringDelta(segment.index * SEG, pz, trackLength);
          if (dz > -SEG * 1.2 && dz < SEG * 1.8) {
            const sw = meta.worldW / ROAD_WIDTH;
            if (U.overlap(this.playerX, PLAYER_W, sprite.offset, sw, 0.9)) {
              if (meta.hard) this.hitTree(sprite);
              else this.hitSoft(sprite, meta);
              return;
            }
          }
        }
      }
    },

    hitCar(car) {
      /* racing contact: a bump, not a spin — the race keeps flowing */
      this.speed *= 0.55;
      const dir = this.playerX >= car.offset ? 1 : -1;
      this.playerX = U.clamp(this.playerX + dir * 0.18, -2.2, 2.2);
      this.invulnT = 0.6;
      this._justHit = true;
      this.combo = 0;
      car.v *= 0.72;
      car.offset = U.clamp(car.offset - dir * 0.12, -0.45, 0.45);
      global.AudioSys.crash(0.7);
      this.shake(0.4, 12);
      this.spawnSparks(dir);
      this.popup('CONTACT!', '#ffb14e', this.W / 2, this.H * 0.34, 34);
    },

    /* solid obstacle: stop dead and reset to the middle of the track */
    hitTree(sprite) {
      this.speed = 0;
      this.playerX = 0;
      this.invulnT = 1.2;
      this._justHit = true;
      this.combo = 0;
      global.AudioSys.crash(1);
      this.shake(0.6, 18);
      this.spawnDust(18);
      this.popup('CRASH!', '#ff5a48', this.W / 2, this.H * 0.36, 40);
    },

    /* light clutter: damage points, deducted from the race clock */
    hitSoft(sprite, meta) {
      const pts = meta.soft;
      this.damage += pts;
      this.timeLeft -= pts;
      this.invulnT = 0.5;
      this._justHit = true;
      this.combo = 0;
      global.AudioSys.crash(0.25);
      this.shake(0.22, 8);
      this.spawnDust(8);
      this.popup('+' + pts + ' DMG  −' + pts + 's', '#ffb14e', this.W / 2, this.H * 0.4, 30);
    },

    startSpin(dir) {
      this.spinT = SPIN_TIME;
      this.spinDir = dir;
    },

    checkNearMisses() {
      if (this._justHit) return;
      const trackLength = this.track.trackLength;
      const pz = this.playerZ();
      for (let i = 0; i < this.cars.length; i++) {
        const car = this.cars[i];
        const dz = U.ringDelta(car.z, pz, trackLength);
        const ahead = dz > 0;
        if (car.wasAhead && !ahead && Math.abs(dz) < SEG * 4) {
          const lat = Math.abs(this.playerX - car.offset);
          const carW = car.worldW / ROAD_WIDTH;
          const hitDist = (PLAYER_W + carW) * 0.41;
          if (lat > hitDist && lat < NEAR_MISS_DIST + carW * 0.5) this.nearMiss();
        }
        car.wasAhead = ahead;
      }
    },

    nearMiss() {
      this.combo = Math.min(this.combo + 1, 12);
      this.comboTimer = COMBO_WINDOW;
      this.nearMisses++;
      const mult = 1 + Math.min(this.combo, 8) * 0.25;
      const pts = Math.round(250 * mult);
      this.score += pts;
      global.AudioSys.nearMiss();
      this.popup('NEAR MISS +' + pts + (this.combo > 1 ? '  ×' + this.combo : ''),
        '#35e0c0', this.W / 2 + U.randRange(-80, 80), this.H * 0.42, 26);
    },

    /* ---------------------------------------------------------------- fx */
    shake(t, mag) {
      this.shakeT = Math.max(this.shakeT, t);
      this.shakeDur = Math.max(this.shakeT, 0.001);
      this.shakeMag = mag;
    },

    popup(text, color, x, y, size) {
      this.texts.push({
        text, color,
        x: x === undefined ? this.W / 2 : x,
        y: y === undefined ? this.H * 0.33 : y,
        vy: -55, life: 1.5, size: size || 26,
      });
    },

    /* wheel kick-up per patch material: sand dust cloud, snow spray, mud chunks */
    spawnSurfaceFx(dt, surfKey) {
      const rate = { sand: 26, snow: 34, mud: 22 }[surfKey];
      if (!rate || this.speed < 800 || this.spinT > 0) return;
      this._fxAcc = (this._fxAcc || 0) + dt * rate * (0.35 + 0.65 * Math.min(1, this.speed / MAX_SPEED));
      while (this._fxAcc >= 1) {
        this._fxAcc -= 1;
        const side = Math.random() < 0.5 ? -1 : 1;
        /* cockpit: the car rear is behind the camera, so kick-up whips past
           the screen edges; chase: it trails the rear wheels */
        const cock = this.view === 'cockpit';
        const x = cock
          ? this.W * (side < 0 ? 0.16 : 0.84) + U.randRange(-10, 10)
          : this.W / 2 + side * this.W * 0.10 + U.randRange(-6, 6);
        const y = (cock ? this.H * 0.97 : this.H * 0.93) + U.randRange(-4, 4);
        if (surfKey === 'sand') {
          const life = U.randRange(0.5, 0.9);
          this.particles.push({
            kind: 'dust', color: '#c8a870', x, y,
            vx: U.randRange(-60, 60) + side * 30, vy: U.randRange(-80, -20), g: -30,
            life, maxLife: life, size: U.randRange(4, 8),
          });
        } else if (surfKey === 'snow') {
          const life = U.randRange(0.3, 0.55);
          this.particles.push({
            kind: 'dot', color: '#eef6ff', x, y,
            vx: U.randRange(-300, 300), vy: U.randRange(120, 420), g: 600,
            life, maxLife: life, size: U.randRange(2, 4),
          });
        } else {
          const life = U.randRange(0.5, 0.8);
          this.particles.push({
            kind: 'chunk', color: U.randChoice(['#6a4a32', '#54402d', '#7a5a3e']), x, y,
            vx: U.randRange(-220, 220), vy: U.randRange(-320, -80), g: 980,
            vr: U.randRange(-9, 9), life, maxLife: life, size: U.randRange(2.5, 5),
          });
        }
      }
    },

    spawnDust(count) {
      const n = count || 2;
      const dirt = this.theme.id === 'city' ? '#8a8fa3' : '#b09a6a';
      for (let i = 0; i < n; i++) {
        this.particles.push({
          kind: 'dot', color: dirt,
          x: this.W / 2 + U.randRange(-1, 1) * this.W * 0.09,
          y: this.H - this.H * 0.05 + U.randRange(-6, 6),
          vx: U.randRange(-90, 90), vy: U.randRange(120, 320),
          g: 60, life: U.randRange(0.3, 0.55), maxLife: 0.55,
          size: U.randRange(2.5, 6),
        });
      }
    },

    spawnSparks(dir) {
      for (let i = 0; i < 16; i++) {
        this.particles.push({
          kind: 'spark', color: i % 2 ? '#ffcf3f' : '#ff8a3d',
          x: this.W / 2 + dir * this.W * 0.08,
          y: this.H * 0.82,
          vx: U.randRange(-420, 420) - dir * 160, vy: U.randRange(-520, 60),
          g: 980, life: U.randRange(0.25, 0.5), maxLife: 0.5,
          size: U.randRange(1.5, 3),
        });
      }
    },

    updateFx(dt) {
      let w = 0;
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) continue;
        p.vy += (p.g || 0) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.vr) p.rot = (p.rot || 0) + p.vr * dt;
        this.particles[w++] = p;
      }
      this.particles.length = w;

      w = 0;
      for (let i = 0; i < this.texts.length; i++) {
        const t = this.texts[i];
        t.life -= dt;
        if (t.life <= 0) continue;
        t.y += t.vy * dt;
        this.texts[w++] = t;
      }
      this.texts.length = w;
    },

    /* ------------------------------------------------------------- render */
    render() {
      Render3D.frame(this, this._dt);

      /* 2D overlay: particles, speed lines, vignette, popups, splats, gauge */
      const ctx = this.ctx, W = this.W, H = this.H;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const speedPct = this.speed / MAX_SPEED;
      Render.particles(ctx, this.particles);
      Render.speedLines(ctx, W, H, speedPct > 0.72 ? (speedPct - 0.72) / 0.28 : 0, this.time);
      Render.vignette(ctx, W, H);
      Render.texts(ctx, this.texts);

      /* ketchup on the windshield — above the cockpit, unaffected by roll */
      Render.splats(ctx, this.splats, W, H);

      if (this.state !== STATE.TITLE) {
        if (this.track.mini) Render.minimap(ctx, W, H, this);
        const pad = document.body.classList.contains('touch-device') ? 96 : 0;
        Render.gauge(ctx, W, H, speedPct, this.theme.accent, pad);
      }
    },

    _hazardsBySeg(list, cacheKey) {
      let map = this[cacheKey];
      if (!map) map = this[cacheKey] = new Map();
      map.clear();
      if (!list || !list.length) return map;
      const n = this.track.segmentCount;
      const TL = this.track.trackLength;
      for (let i = 0; i < list.length; i++) {
        const h = list[i];
        const idx = Math.floor((((h.z % TL) + TL) % TL) / SEG) % n;
        let arr = map.get(idx);
        if (!arr) { arr = []; map.set(idx, arr); }
        arr.push(h);
      }
      return map;
    },

    /* ------------------------------------------------------------- HUD */
    syncHud() {
      const racing = this.state !== STATE.TITLE;
      $('hud').classList.toggle('hidden', !racing);
      $('touch').classList.toggle('hidden', !(racing && document.body.classList.contains('touch-device') &&
        (this.state === STATE.RACING || this.state === STATE.COUNTDOWN)));

      if (!racing) return;

      const timeVal = $('time-val');
      timeVal.textContent = U.formatClock(this.timeLeft);
      timeVal.classList.toggle('low', this.timeLeft < 10.5 && this.state === STATE.RACING);

      $('score-val').textContent = fmtScore(Math.round(this.score));
      $('hud-stage').textContent = this.track.def.name;

      const chip = $('combo-chip');
      if (this.combo > 1) {
        chip.classList.remove('hidden');
        chip.textContent = '×' + this.combo + ' COMBO';
      } else {
        chip.classList.add('hidden');
      }

      const surfChip = $('surface-chip');
      if (this.surf && this.surf.label && this.state === STATE.RACING) {
        surfChip.classList.remove('hidden');
        surfChip.textContent = this.surf.label;
      } else {
        surfChip.classList.add('hidden');
      }

      $('hud-place').textContent = 'P' + this.place + '/' + MAX_CARS;

      const pct = (this.raceDist / this.finishDist) * 100;
      $('progress-fill').style.width = pct + '%';
      $('progress-car').style.left = pct + '%';
    },
  };

  global.Game = Game;

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => Game.init());
    } else {
      Game.init();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);