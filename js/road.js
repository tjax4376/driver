/* DRIVER — road.js
   Track geometry builder, stage + theme definitions, sprite placement data.
   No DOM access; node-testable. */
(function (global) {
  'use strict';

  const U = global.Util;

  const SEGMENT_LENGTH = 200;
  const RUMBLE_LENGTH = 3;
  const ROAD_WIDTH = 2200; /* road half-width in world units */

  const LENS = { NONE: 0, SHORT: 25, MEDIUM: 50, LONG: 100 };
  const CURVE = { NONE: 0, EASY: 2, MEDIUM: 4, HARD: 6 };
  const HILL = { NONE: 0, LOW: 20, MEDIUM: 40, HIGH: 60 };

  /* World widths of scenery/vehicles (world units; road half-width = 2200).
     hard = solid obstacle: stops the car and resets it to track centre.
     soft = light clutter: costs `soft` damage points, which are deducted
     from the race clock. Objects with neither flag never collide. */
  const SPRITE_META = {
    palm:        { worldW: 950,  hard: true },
    palmTall:    { worldW: 1050, hard: true },
    pine:        { worldW: 800,  hard: true },
    bush:        { worldW: 620,  soft: 4 },
    cactus:      { worldW: 900,  hard: true },
    cactusSmall: { worldW: 600,  soft: 6 },
    rock:        { worldW: 1050, hard: true },
    rockSmall:   { worldW: 560,  soft: 8 },
    streetlight: { worldW: 460,  soft: 10 },
    neonsign:    { worldW: 900,  hard: true },
    cone:        { worldW: 300,  soft: 2 },
    chevronL:    { worldW: 430 },
    chevronR:    { worldW: 430 },
    billboard0:  { worldW: 1700, hard: true },
    billboard1:  { worldW: 1700, hard: true },
    billboard2:  { worldW: 1700, hard: true },
    gantry:      { worldW: 6400 },
    banner:      { worldW: 5800 },
  };

  /* Rival fleet liveries: same car shape as the player, different colours */
  const RIVAL_COLORS = [
    ['#2b6bd9', '#173f86'],
    ['#2ba05a', '#175c34'],
    ['#e0b23a', '#8f6d1d'],
    ['#8a4fd9', '#532a86'],
    ['#e07a2b', '#8f4717'],
    ['#2bb8c9', '#17707c'],
    ['#d94f8a', '#86294f'],
  ];
  const PLAYER_WORLD_W = 1150;
  const LANES_X = [-0.62, 0, 0.62]; /* lane centers in road-half-width units */

  /* Road surface types. grip scales steering authority, cap limits top speed,
     drag bleeds speed continuously (scaled by speed), pull is rut torque. */
  const SURFACES = {
    asphalt: { grip: 1.00, cap: 1.00, drag: 0.00, pull: 0.00, label: '' },
    sand:    { grip: 0.78, cap: 0.84, drag: 0.14, pull: 0.04, label: 'SAND' },
    snow:    { grip: 0.62, cap: 0.78, drag: 0.10, pull: 0.00, label: 'SNOW' },
    mud:     { grip: 0.50, cap: 0.62, drag: 0.30, pull: 0.22, label: 'MUD' },
  };

  /* ---------------------------------------------------------------- themes */
  const THEMES = {
    coast: {
      id: 'coast',
      sky: ['#2f9ede', '#8fd3f4', '#eaf9ff'],
      stars: false,
      sun: { color: '#fff7d6', glow: '#ffe9a8', x: 0.74, y: 0.30, r: 46 },
      clouds: 'rgba(255,255,255,0.92)',
      mtnFar: '#5f9dbb', mtnNear: '#3c7a97', snow: true,
      fog: '#cfeefb',
      colors: {
        light: { road: '#7a7480', grass: '#63c168', rumble: '#f4f6f8', lane: '#f8f8ee' },
        dark:  { road: '#716b77', grass: '#57b25c', rumble: '#e04b3a', lane: null },
      },
      scenery: [['palm', 5], ['palmTall', 3], ['bush', 3], ['billboard', 1]],
      billboards: ['SURF', 'TURBO', 'COAST 1'],
      accent: '#35e0c0',
      music: { bpm: 128, root: 55.00, chords: [[0, 3, 7], [-4, 0, 4], [3, 7, 10], [-2, 2, 5]] }, /* Am F C G-ish */
    },
    canyon: {
      id: 'canyon',
      sky: ['#3b1363', '#a5366b', '#ff9d5c'],
      stars: false,
      sun: { color: '#ffd9a0', glow: '#ff7b4f', x: 0.5, y: 0.40, r: 74 },
      clouds: 'rgba(255,190,150,0.55)',
      mtnFar: '#733563', mtnNear: '#4b2347', snow: false,
      fog: '#f2a06b',
      colors: {
        light: { road: '#7b7078', grass: '#e5b96b', rumble: '#f6f1e7', lane: '#fff6e0' },
        dark:  { road: '#726770', grass: '#d9ac5e', rumble: '#e2543e', lane: null },
      },
      scenery: [['cactus', 4], ['cactusSmall', 3], ['rock', 3], ['rockSmall', 2], ['billboard', 1]],
      billboards: ['CANYON', 'DUST', 'GAS 40'],
      accent: '#ffb347',
      music: { bpm: 138, root: 58.27, chords: [[0, 3, 7], [5, 8, 12], [-4, 0, 4], [3, 7, 10]] }, /* Bb-ish */
    },
    city: {
      id: 'city',
      sky: ['#060312', '#141034', '#2b1a55'],
      stars: true,
      sun: { color: '#f4f6ff', glow: '#9fb4ff', x: 0.28, y: 0.20, r: 38 }, /* moon */
      clouds: null,
      skyline: true,
      fog: '#0b0722',
      colors: {
        light: { road: '#5a5a68', grass: '#3c4257', rumble: '#31e6e6', lane: '#dfe6ff' },
        dark:  { road: '#515160', grass: '#353a4d', rumble: '#f052c0', lane: null },
      },
      scenery: [['streetlight', 6], ['neonsign', 3], ['cone', 2], ['billboard', 1]],
      billboards: ['NEON', 'NIGHT RUN', 'TURBO'],
      accent: '#31e6e6',
      music: { bpm: 146, root: 51.91, chords: [[0, 3, 7], [-4, 0, 4], [-2, 2, 5], [3, 7, 10]] }, /* Db-ish */
    },
    frost: {
      id: 'frost',
      sky: ['#6fa8cc', '#b8d9ee', '#eef8ff'],
      stars: false,
      sun: { color: '#ffffff', glow: '#dfefff', x: 0.70, y: 0.26, r: 40 },
      clouds: 'rgba(255,255,255,0.8)',
      mtnFar: '#8fb4cf', mtnNear: '#6a93b4', snow: true,
      fog: '#dcecf7',
      colors: {
        light: { road: '#8a8f9c', grass: '#e8f1f8', rumble: '#ffffff', lane: '#ffffff' },
        dark:  { road: '#828794', grass: '#dce8f2', rumble: '#3f7fae', lane: null },
      },
      scenery: [['pine', 6], ['rock', 2], ['rockSmall', 2], ['billboard', 1]],
      billboards: ['FROST', 'ICE PASS', 'SUMMIT'],
      accent: '#7fd4ff',
      music: { bpm: 132, root: 53.41, chords: [[0, 3, 7], [5, 8, 12], [-2, 2, 5], [3, 7, 10]] }, /* F-ish */
    },
    inferno: {
      id: 'inferno',
      sky: ['#160404', '#4a0e08', '#a83210'],
      stars: false,
      sun: { color: '#ff8c42', glow: '#ff3d00', x: 0.5, y: 0.42, r: 70 },
      clouds: 'rgba(60,20,15,0.6)',
      mtnFar: '#5a1a12', mtnNear: '#38100c', snow: false,
      fog: '#200806',
      colors: {
        light: { road: '#4a4147', grass: '#57322c', rumble: '#ffb03a', lane: '#ffd9a0' },
        dark:  { road: '#443c42', grass: '#4d2b26', rumble: '#e2543e', lane: null },
      },
      scenery: [['rock', 4], ['rockSmall', 3], ['cone', 2], ['billboard', 1]],
      billboards: ['MAGMA', 'LAVA X', 'DANGER'],
      accent: '#ff6a00',
      music: { bpm: 152, root: 49.00, chords: [[0, 3, 7], [-4, 0, 4], [1, 5, 8], [-2, 2, 5]] }, /* G-ish dark */
    },
  };

  /* ------------------------------------------------------------ circuit series */
  const TRACKS = [
    {
      id: 'brands',
      name: 'BRANDS HATCH',
      sub: 'Short, twisty & flat-out drags',
      difficulty: 1,
      seed: 1926,
      lengthScale: 1.0,
      timeStart: 60,
      timeBonus: 25,
      hazards: { weeds: 6 },
      surfaceZones: [[0.30, 0.38, 'sand'], [0.62, 0.70, 'sand'], [0.86, 0.92, 'sand']],
      theme: THEMES.coast,
      layout(api) {
        const { addStraight, addCurve, addSCurves, addChicane, addLowRollingHills, addDownhillToEnd, CURVE: C } = api;
        addStraight(15);
        addCurve(20, C.HARD, 0);
        addSCurves();
        addCurve(25, -C.HARD, 10);
        addStraight(15);
        addChicane();
        addCurve(30, C.MEDIUM, -10);
        addLowRollingHills(20, 15);
        addCurve(25, -C.HARD, 0);
        addStraight(10);
        addDownhillToEnd(20);
      },
    },
    {
      id: 'silverstone',
      name: 'SILVERSTONE',
      sub: 'Fast flowers & long sweepers',
      difficulty: 2,
      seed: 54321,
      lengthScale: 1.25,
      timeStart: 68,
      timeBonus: 24,
      hazards: { peds: 5 },
      surfaceZones: [[0.22, 0.32, 'sand'], [0.48, 0.57, 'sand'], [0.70, 0.80, 'sand']],
      theme: THEMES.canyon,
      layout(api) {
        const { addStraight, addCurve, addChicane, addLowRollingHills, addDownhillToEnd, CURVE: C } = api;
        addStraight(40);
        addCurve(30, C.MEDIUM, 0);
        addStraight(30);
        addCurve(35, -C.MEDIUM, 10);
        addLowRollingHills(20, 18);
        addCurve(40, C.HARD, 0);
        addStraight(25);
        addChicane();
        addCurve(30, -C.MEDIUM, -10);
        addStraight(20);
        addDownhillToEnd(20);
      },
    },
    {
      id: 'monza',
      name: 'MONZA',
      sub: 'Temple of speed: straights & chicanes',
      difficulty: 3,
      seed: 31415926,
      lengthScale: 1.5,
      timeStart: 76,
      timeBonus: 22,
      hazards: { bots: 6 },
      surfaceZones: [],
      theme: THEMES.city,
      layout(api) {
        const { addStraight, addCurve, addHills, addChicane, addDownhillToEnd, CURVE: C } = api;
        addStraight(60);
        addChicane();
        addStraight(45);
        addCurve(25, C.MEDIUM, 0);
        addChicane();
        addStraight(50);
        addHills(20, 25);
        addCurve(30, -C.MEDIUM, -15);
        addChicane();
        addStraight(35);
        addDownhillToEnd(25);
      },
    },
    {
      id: 'spa',
      name: 'SPA-FRANCORCHAMPS',
      sub: 'Eau Rouge climb & Ardennes sweeps',
      difficulty: 4,
      seed: 2718281,
      lengthScale: 1.75,
      timeStart: 84,
      timeBonus: 20,
      hazards: { weeds: 5, bots: 5 },
      surfaceZones: [[0.16, 0.52, 'snow'], [0.60, 0.84, 'snow']],
      theme: THEMES.frost,
      layout(api) {
        const { addStraight, addCurve, addSCurves, addHills, addChicane, addDownhillToEnd, CURVE: C } = api;
        addStraight(35);
        addHills(30, 55);
        addCurve(30, -C.MEDIUM, -20);
        addSCurves();
        addStraight(40);
        addHills(25, 40);
        addCurve(35, C.HARD, 15);
        addChicane();
        addCurve(30, -C.HARD, -15);
        addStraight(25);
        addDownhillToEnd(25);
      },
    },
    {
      id: 'suzuka',
      name: 'SUZUKA',
      sub: 'Esses, figure-eight & the downhill dash',
      difficulty: 5,
      seed: 1618033,
      lengthScale: 2.0,
      timeStart: 92,
      timeBonus: 18,
      hazards: { weeds: 4, peds: 4, bots: 7 },
      surfaceZones: [[0.25, 0.35, 'mud'], [0.45, 0.52, 'mud'], [0.65, 0.72, 'mud'], [0.80, 0.88, 'mud']],
      theme: THEMES.inferno,
      layout(api) {
        const { addStraight, addCurve, addSCurves, addChicane, addDownhillToEnd, CURVE: C } = api;
        addStraight(25);
        addSCurves();
        addSCurves();
        addCurve(30, C.HARD, 10);
        addStraight(20);
        addSCurves();
        addCurve(25, -C.HARD, -10);
        addChicane();
        addSCurves();
        addStraight(15);
        addDownhillToEnd(20);
      },
    },
    {
      id: 'ring',
      name: 'NÜRBURGRING',
      sub: 'The Green Hell: everything, twice as long',
      difficulty: 6,
      seed: 8675309,
      lengthScale: 2.25,
      timeStart: 100,
      timeBonus: 16,
      hazards: { weeds: 4, peds: 4, bots: 7 },
      surfaceZones: [[0.30, 0.38, 'sand'], [0.62, 0.70, 'sand'], [0.86, 0.92, 'sand']],
      theme: THEMES.coast,
      layout(api) {
        const { addStraight, addCurve, addSCurves, addHills, addChicane, addDownhillToEnd, CURVE: C } = api;
        addStraight(30);
        addCurve(25, -C.HARD, 15);
        addSCurves();
        addHills(30, 50);
        addCurve(30, C.HARD, -20);
        addChicane();
        addStraight(25);
        addCurve(35, -C.MEDIUM, 10);
        addSCurves();
        addHills(25, 35);
        addCurve(30, C.HARD, 0);
        addChicane();
        addStraight(20);
        addDownhillToEnd(25);
      },
    },
  ];

  /* ------------------------------------------------------------- geometry */
  function buildStage(def) {
    const segs = [];

    function lastY() { return segs.length === 0 ? 0 : segs[segs.length - 1].p2.world.y; }

    function addSegment(curve, y) {
      const n = segs.length;
      segs.push({
        index: n,
        p1: { world: { x: 0, y: lastY(), z: n * SEGMENT_LENGTH }, camera: {}, screen: {} },
        p2: { world: { x: 0, y: y, z: (n + 1) * SEGMENT_LENGTH }, camera: {}, screen: {} },
        curve: curve,
        sprites: [],
        cars: [],
        color: null,
        checkpoint: -1,
        tint: null,
      });
    }

    function addRoad(enter, hold, leave, curve, y) {
      const startY = lastY();
      const endY = startY + y * SEGMENT_LENGTH;
      const total = enter + hold + leave;
      let n;
      for (n = 0; n < enter; n++) addSegment(U.easeIn(0, curve, n / enter), U.easeInOut(startY, endY, n / total));
      for (n = 0; n < hold; n++) addSegment(curve, U.easeInOut(startY, endY, (enter + n) / total));
      for (n = 0; n < leave; n++) addSegment(U.easeInOut(curve, 0, n / leave), U.easeInOut(startY, endY, (enter + hold + n) / total));
    }

    /* lengthScale stretches every piece so later circuits run longer */
    const k = def.lengthScale || 1;
    const sN = (v) => Math.max(4, Math.round(v * k));
    const api = {
      LENS, CURVE, HILL,
      addStraight(num) { const m = sN(num); addRoad(m, m, m, 0, 0); },
      addCurve(num, curve, y) { const m = sN(num); addRoad(m, m, m, curve, y); },
      addHills(num, height) {
        const m = sN(num);
        addRoad(m, m, m, 0, height);
        addRoad(m, m, m, 0, -height);
      },
      addLowRollingHills(num, height) {
        const m = sN(num);
        addRoad(m, m, m, 0, height / 2);
        addRoad(m, m, m, 0, -height);
        addRoad(m, m, m, 0, height / 2);
      },
      addSCurves() {
        const a = sN(30);
        addRoad(a, a, a, -CURVE.EASY, 0);
        addRoad(a, a, a, CURVE.MEDIUM, HILL.LOW);
        addRoad(a, a, a, CURVE.EASY, -HILL.LOW);
        addRoad(a, a, a, -CURVE.EASY, 0);
      },
      addChicane() {
        const a = sN(20);
        addRoad(a, a, a, -CURVE.HARD, 0);
        addRoad(a, a, a, CURVE.HARD, 0);
        addRoad(a, a, a, -4, 0);
        addRoad(a, a, a, 4, 0);
      },
      addDownhillToEnd(num) { addRoad(num, num, num, 0, -lastY() / SEGMENT_LENGTH); },
    };

    def.layout(api);

    const n = segs.length;
    const rng = U.seeded(def.seed);

    /* checkpoints at 25 / 50 / 75% */
    const checkpoints = [0.25, 0.5, 0.75].map(f => Math.floor(n * f));
    checkpoints.forEach((idx, i) => {
      segs[idx].checkpoint = i;
      segs[idx].tint = def.theme.accent;
    });

    /* start/finish band + gantry */
    segs[0].tint = '#e8e8f0';
    segs[1].tint = '#e8e8f0';
    segs[2].sprites.push({ key: 'gantry', offset: 0, flip: false });

    /* chevron signs on sharp curves (placed on the outside of the turn) */
    for (let i = 10; i < n - 10; i++) {
      const s = segs[i];
      if (Math.abs(s.curve) >= 4 && i % 5 === 0) {
        s.sprites.push({ key: s.curve > 0 ? 'chevronR' : 'chevronL', offset: (s.curve > 0 ? -1 : 1) * 1.18, flip: false });
      }
    }

    /* scattered scenery (seeded, clustered) */
    const weights = [];
    def.theme.scenery.forEach(pair => { for (let i = 0; i < pair[1]; i++) weights.push(pair[0]); });
    let i = 12;
    while (i < n - 12) {
      i += 4 + Math.floor(rng() * 10);
      if (i >= n - 12) break;
      const s = segs[i];
      if (s.checkpoint >= 0) continue;
      const cluster = 1 + Math.floor(rng() * 3);
      for (let c = 0; c < cluster; c++) {
        let key = weights[Math.floor(rng() * weights.length)];
        if (key === 'billboard') key = 'billboard' + Math.floor(rng() * 3);
        const side = rng() < 0.5 ? -1 : 1;
        const offset = side * (1.3 + rng() * 2.1);
        /* text sprites (billboards, neon signs) must never be mirrored */
        const mirrorable = key.indexOf('billboard') !== 0 && key.indexOf('neonsign') !== 0;
        s.sprites.push({ key, offset, flip: side > 0 && mirrorable });
      }
    }

    /* streetlight rows for the city theme */
    if (def.theme.skyline) {
      let k = 0;
      for (let j = 10; j < n - 10; j += 12) {
        segs[j].sprites.push({ key: 'streetlight', offset: (k % 2 ? 1 : -1) * 1.35, flip: k % 2 === 1 });
        k++;
      }
    }

    /* per-segment alternating colors + surface type */
    const light = def.theme.colors.light;
    const dark = def.theme.colors.dark;
    for (let j = 0; j < n; j++) {
      segs[j].color = (Math.floor(j / RUMBLE_LENGTH) % 2) ? dark : light;
      segs[j].surface = 'asphalt';
    }
    (def.surfaceZones || []).forEach((zone) => {
      const a = Math.max(0, Math.floor(zone[0] * n));
      const b = Math.min(n, Math.ceil(zone[1] * n));
      for (let j = a; j < b; j++) segs[j].surface = zone[2];
    });

    /* true-3D centerline: integrate each segment's curve into heading so the
       road exists as a real 3D polyline for the WebGL renderer. Physics keeps
       using arc-length positions; this is view-only. */
    const center = new Array(n + 1);
    let cx = 0, cz = 0, ch = 0;
    for (let j = 0; j < n; j++) {
      center[j] = { x: cx, y: segs[j].p1.world.y, z: cz, h: ch };
      /* negative: curve+ must bend right on screen, matching the physics'
         centrifugal sign and the player's steer-right = playerX+ */
      ch -= segs[j].curve * 0.0032;
      cx += Math.sin(ch) * SEGMENT_LENGTH;
      cz += Math.cos(ch) * SEGMENT_LENGTH;
    }
    center[n] = { x: cx, y: segs[n - 1].p2.world.y, z: cz, h: ch };

    /* minimap: normalized top-down outline of the centerline (y flipped so
       +z world runs up the map) plus a world→map mapping for the dot markers */
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (let j = 0; j <= n; j += 2) {
      const c = center[j];
      if (c.x < minX) minX = c.x;
      if (c.x > maxX) maxX = c.x;
      if (c.z < minZ) minZ = c.z;
      if (c.z > maxZ) maxZ = c.z;
    }
    const mw = maxX - minX || 1, mh = maxZ - minZ || 1;
    const mpts = [];
    for (let j = 0; j <= n; j += 2) {
      mpts.push([(center[j].x - minX) / mw, 1 - (center[j].z - minZ) / mh]);
    }
    const mini = {
      pts: mpts,
      toMini(x, z) { return [(x - minX) / mw, 1 - (z - minZ) / mh]; },
    };

    return {
      def,
      theme: def.theme,
      segments: segs,
      trackLength: n * SEGMENT_LENGTH,
      segmentCount: n,
      checkpoints,
      center,
      mini,
    };
  }

  function findSegment(segments, z) {
    const n = segments.length;
    return segments[Math.floor(z / SEGMENT_LENGTH) % n];
  }

  const Road = {
    SEGMENT_LENGTH, RUMBLE_LENGTH, ROAD_WIDTH, LENS, CURVE, HILL,
    SPRITE_META, PLAYER_WORLD_W, LANES_X, SURFACES,
    THEMES, TRACKS, RIVAL_COLORS, buildStage, findSegment,
  };

  global.Road = Road;
  if (typeof module !== 'undefined' && module.exports) module.exports = Road;
})(typeof window !== 'undefined' ? window : globalThis);