/* DRIVER — gl3d.js
   WebGL world renderer (three.js). Owns the 3D scene: road ribbon with
   per-surface textures, instanced scenery, vehicles, pedestrians, clankers,
   tumbleweeds, weather particles, lights and shadows, plus the cockpit
   interior attached to the camera. Pure drawing — all simulation state is
   read from the game object each frame. */
(function (global) {
  'use strict';

  const U = global.Util, Road = global.Road, Sprites = global.Sprites;
  const T = global.THREE, TU = global.THREEUtils;
  const SEG = Road.SEGMENT_LENGTH, RW = Road.ROAD_WIDTH;
  const MAX_SPEED = SEG * 60;
  const CAR_Z = 2600;          /* player car sits this far ahead of the camera arc */
  const CHASE_H = 1350, COCKPIT_H = 1250;
  const DARK = { city: 1, inferno: 1 };
  const FOG_DENSITY = 0.000055;

  let renderer, scene, camera, hemi, sun, skyPivot, worldGroup;
  let cockpit, cockpitAccent, cockpitWheel, cockpitArms = [];
  let playerCar, playerTailMat, headlightPool;
  /* sprung-mass suspension state: heave/pitch/roll spring-dampers + wheel spin */
  const susp = { y: 0, vy: 0, pitch: 0, vp: 0, roll: 0, vr: 0, spin: 0, patches: new Float64Array(4), wheels: [] };
  let trafficPool = [], weedPool = [], pedPool = [], botPool = [];
  let weather = null, spray = null;
  let theme = null, dark = false;

  const tmpV = new T.Vector3(), tmpV2 = new T.Vector3(), tmpQ = new T.Quaternion();
  const tmpM = new T.Matrix4(), tmpS = new T.Vector3(1, 1, 1);
  const UP = new T.Vector3(0, 1, 0);

  /* ------------------------------------------------------------- geometry */
  function worldAt(track, arcZ, lateral) {
    const TL = track.trackLength, C = track.center;
    const z = ((arcZ % TL) + TL) % TL;
    const i = Math.min(track.segmentCount - 1, Math.floor(z / SEG));
    const f = z / SEG - i;
    const a = C[i], b = C[i + 1];
    const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f, zz = a.z + (b.z - a.z) * f;
    const h = a.h + (b.h - a.h) * f;
    /* lateral+ maps to screen-right: the camera looks down +z, where world
       +x is screen-left, so the right-hand offset is (-cos h, +sin h) */
    return { x: x - Math.cos(h) * lateral, y, z: zz + Math.sin(h) * lateral, h };
  }

  function lambert(color, opts) {
    const m = new T.MeshLambertMaterial(Object.assign({ color }, opts || {}));
    return m;
  }

  function vertexPart(geo, hex, mtx) {
    if (mtx) geo.applyMatrix4(mtx);
    const n = geo.attributes.position.count;
    const col = new Float32Array(n * 3);
    const c = new T.Color(hex);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new T.BufferAttribute(col, 3));
    return geo;
  }

  function box(w, h, d, x, y, z, hex, rx) {
    const g = new T.BoxGeometry(w, h, d);
    if (rx) g.rotateX(rx);
    g.translate(x, y, z);
    return vertexPart(g, hex);
  }

  function cyl(rt, rb, h, x, y, z, hex, seg) {
    const g = new T.CylinderGeometry(rt, rb, h, seg || 7);
    g.translate(x, y, z);
    return vertexPart(g, hex);
  }

  /* mergeGeometries refuses mixed indexed/non-indexed input (icosahedron
     coconuts are non-indexed, cones/cylinders indexed) — flatten first */
  function merge(parts) {
    return TU.mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)), false);
  }

  /* ------------------------------------------------------------ textures */
  const texCache = {};
  function canvasTex(key, draw) {
    if (texCache[key]) return texCache[key];
    const c = global.document.createElement('canvas');
    c.width = c.height = 256;
    draw(c.getContext('2d'));
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.colorSpace = T.SRGBColorSpace;
    texCache[key] = t;
    return t;
  }

  function speckle(g, n, colors) {
    for (let i = 0; i < n; i++) {
      g.fillStyle = colors[i % colors.length];
      g.globalAlpha = 0.05 + Math.random() * 0.1;
      const r = 1 + Math.random() * 2.5;
      g.fillRect(Math.random() * 256, Math.random() * 256, r, r);
    }
    g.globalAlpha = 1;
  }

  function surfaceTexture(type) {
    return canvasTex('surf:' + type, (g) => {
      if (type === 'snow') {
        g.fillStyle = '#dfe9f2'; g.fillRect(0, 0, 256, 256);
        speckle(g, 900, ['#ffffff', '#c8d8e6']);
        g.globalAlpha = 0.16; g.fillStyle = '#9fb4c8';
        g.fillRect(40, 0, 26, 256); g.fillRect(78, 0, 26, 256);
        g.fillRect(152, 0, 26, 256); g.fillRect(190, 0, 26, 256);
        g.globalAlpha = 1;
      } else if (type === 'sand') {
        g.fillStyle = '#c2a06a'; g.fillRect(0, 0, 256, 256);
        speckle(g, 2200, ['#d2b482', '#b2905a', '#dcc094', '#a8895a']);
        g.globalAlpha = 0.12; g.fillStyle = '#8f7448';
        g.fillRect(30, 0, 18, 256); g.fillRect(96, 0, 14, 256);
        g.fillRect(170, 0, 20, 256); g.fillRect(224, 0, 12, 256);
        g.globalAlpha = 1;
      } else if (type === 'mud') {
        g.fillStyle = '#54402d'; g.fillRect(0, 0, 256, 256);
        speckle(g, 1400, ['#63503a', '#42311f', '#6d5a41']);
        g.globalAlpha = 0.3; g.fillStyle = '#33241563';
        g.fillStyle = '#332415';
        g.fillRect(44, 0, 30, 256); g.fillRect(86, 0, 24, 256);
        g.fillRect(150, 0, 30, 256); g.fillRect(192, 0, 24, 256);
        g.globalAlpha = 1;
      } else {
        g.fillStyle = '#3b3e45'; g.fillRect(0, 0, 256, 256);
        speckle(g, 1600, ['#464a52', '#2f3238', '#51555e']);
        g.strokeStyle = '#2b2e34'; g.globalAlpha = 0.5; g.lineWidth = 1.5;
        for (let i = 0; i < 5; i++) {
          g.beginPath();
          let x = Math.random() * 256, y = 0;
          g.moveTo(x, y);
          while (y < 256) { y += 20 + Math.random() * 30; x += (Math.random() - 0.5) * 40; g.lineTo(x, y); }
          g.stroke();
        }
        g.globalAlpha = 1;
      }
    });
  }

  function softDot() {
    return canvasTex('dot', (g) => {
      const gr = g.createRadialGradient(128, 128, 8, 128, 128, 124);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    });
  }

  function glowTex(hex) {
    const key = 'glow:' + hex;
    if (texCache[key]) return texCache[key];
    const c = global.document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const col = new T.Color(hex);
    const gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)');
    gr.addColorStop(0.25, 'rgba(' + (col.r * 255 | 0) + ',' + (col.g * 255 | 0) + ',' + (col.b * 255 | 0) + ',0.8)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    texCache[key] = t;
    return t;
  }

  function skyTexture(th) {
    const c = global.document.createElement('canvas');
    c.width = 2; c.height = 512;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 512);
    gr.addColorStop(0, th.sky[0]);
    gr.addColorStop(0.55, th.sky[1]);
    gr.addColorStop(1, th.sky[2]);
    g.fillStyle = gr; g.fillRect(0, 0, 2, 512);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    return t;
  }

  function signMaterial(canvas, emissive) {
    const t = new T.CanvasTexture(canvas);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    const m = new T.MeshLambertMaterial({
      map: t, transparent: true, side: T.DoubleSide, alphaTest: 0.05,
    });
    if (emissive) { m.emissive = new T.Color(0x888888); m.emissiveMap = t; }
    return m;
  }

  /* --------------------------------------------------------- scenery protos */
  function sceneryProto(key) {
    switch (key) {
      case 'palm': case 'palmTall': {
        const tall = key === 'palmTall', H = tall ? 3400 : 2600;
        const parts = [cyl(70, 110, H, 0, H / 2, 0, '#8a6a48', 6)];
        for (let i = 0; i < 6; i++) {
          const g = new T.ConeGeometry(190, 1300, 4);
          g.scale(1, 1, 0.35);
          g.rotateZ(1.15);
          g.rotateY(i * Math.PI / 3);
          g.translate(0, H + 60, 0);
          parts.push(vertexPart(g, '#3f9e4d'));
        }
        parts.push(vertexPart(new T.IcosahedronGeometry(140, 0).translate(0, H, 0), '#6b4e2f'));
        return { geo: merge(parts), mat: lambert(0xffffff, { vertexColors: true, flatShading: true }) };
      }
      case 'pine': {
        const parts = [cyl(70, 100, 800, 0, 400, 0, '#6b4e2f', 6)];
        parts.push(vertexPart(new T.ConeGeometry(760, 1500, 7).translate(0, 1350, 0), '#2c5a34'));
        parts.push(vertexPart(new T.ConeGeometry(600, 1300, 7).translate(0, 2150, 0), '#31653a'));
        parts.push(vertexPart(new T.ConeGeometry(430, 1100, 7).translate(0, 2900, 0), '#377041'));
        if (theme && theme.id === 'frost') {
          parts.push(vertexPart(new T.ConeGeometry(240, 520, 7).translate(0, 3450, 0), '#eef6ff'));
          parts.push(vertexPart(new T.ConeGeometry(430, 260, 7).translate(0, 3250, 0), '#dfeaf5'));
        }
        return { geo: merge(parts), mat: lambert(0xffffff, { vertexColors: true, flatShading: true }) };
      }
      case 'bush': {
        const g = new T.IcosahedronGeometry(320, 0);
        g.scale(1.15, 0.72, 1.15); g.translate(0, 240, 0);
        return { geo: vertexPart(g, theme && theme.id === 'frost' ? '#7ba36a' : '#3f8f45'), mat: lambert(0xffffff, { vertexColors: true, flatShading: true }) };
      }
      case 'cactus': case 'cactusSmall': {
        const s = key === 'cactusSmall' ? 0.62 : 1;
        const parts = [cyl(150 * s, 170 * s, 1500 * s, 0, 750 * s, 0, '#4d8f4a', 7)];
        parts.push(cyl(85 * s, 85 * s, 420 * s, 250 * s, 820 * s, 0, '#4d8f4a', 6));
        parts.push(cyl(85 * s, 85 * s, 520 * s, 420 * s, 1200 * s, 0, '#57994f', 6));
        parts.push(cyl(85 * s, 85 * s, 360 * s, -250 * s, 980 * s, 0, '#4d8f4a', 6));
        parts.push(cyl(85 * s, 85 * s, 420 * s, -400 * s, 1300 * s, 0, '#57994f', 6));
        return { geo: merge(parts), mat: lambert(0xffffff, { vertexColors: true, flatShading: true }) };
      }
      case 'rock': case 'rockSmall': {
        const s = key === 'rockSmall' ? 0.55 : 1;
        const g = new T.IcosahedronGeometry(520 * s, 1);
        g.scale(1.25, 0.72, 1.05); g.translate(0, 260 * s, 0);
        return { geo: vertexPart(g, '#8b8578'), mat: lambert(0xffffff, { vertexColors: true, flatShading: true }) };
      }
      case 'cone': {
        const parts = [
          box(360, 30, 360, 0, 15, 0, '#c2571b'),
          cyl(30, 130, 260, 0, 160, 0, '#e06a22', 8),
          cyl(78, 96, 90, 0, 250, 0, '#f2f2f4', 8),
          cyl(96, 112, 110, 0, 340, 0, '#e06a22', 8),
        ];
        return { geo: merge(parts), mat: lambert(0xffffff, { vertexColors: true, flatShading: true }) };
      }
      case 'streetlight+': case 'streetlight-': {
        const side = key === 'streetlight+' ? 1 : -1;
        const parts = [
          cyl(55, 80, 3400, 0, 1700, 0, '#3a3f4c', 6),
          box(680, 55, 55, side * 340, 3360, 0, '#3a3f4c'),
        ];
        const head = box(330, 80, 160, side * 640, 3300, 0, '#20242e');
        return {
          geo: merge(parts), mat: lambert(0xffffff, { vertexColors: true }),
          headGeo: head, headMat: lambert(0x2a2d36, { emissive: 0xffd9a0, emissiveIntensity: 1.4 }),
        };
      }
      default: return null;
    }
  }

  function signProto(key) {
    let canvas = null, worldW = Road.SPRITE_META[key].worldW, faceRoad = false;
    if (key.indexOf('billboard') === 0) {
      canvas = Sprites.billboardCanvas(+key.slice(9), theme.billboards);
    } else if (key === 'chevronL' || key === 'chevronR') {
      canvas = Sprites.chevronCanvas(key === 'chevronR');
      faceRoad = true;
    } else if (key === 'neonsign') {
      canvas = Sprites.neonsignCanvas(0);
      faceRoad = true;
    } else if (key === 'gantry') {
      canvas = Sprites.gantryCanvas();
    }
    if (!canvas) return null;
    const h = worldW * canvas.height / canvas.width;
    const geo = new T.PlaneGeometry(worldW, h);
    geo.translate(0, h / 2, 0);
    const mat = key === 'neonsign'
      ? new T.MeshBasicMaterial({ map: new T.CanvasTexture(canvas), transparent: true, side: T.DoubleSide, fog: false })
      : signMaterial(canvas, key !== 'gantry');
    if (mat.map) mat.map.colorSpace = T.SRGBColorSpace;
    return { geo, mat, faceRoad: true };
  }

  /* ------------------------------------------------------------- models */
  function wheelPair(g, w, z1, z2, r) {
    const geo = new T.CylinderGeometry(r, r, 150, 10);
    geo.rotateZ(Math.PI / 2);
    const mat = lambert(0x14151a);
    const spots = [[-w, z1], [w, z1], [-w, z2], [w, z2]];
    for (const [x, z] of spots) {
      const m = new T.Mesh(geo, mat);
      m.position.set(x, r, z);
      m.castShadow = true;
      g.add(m);
    }
  }

  function lights(g, w, z, y, tailMat) {
    const hl = new T.Mesh(new T.BoxGeometry(200, 90, 30), lambert(0x888888, { emissive: 0xfff3c0, emissiveIntensity: 1.2 }));
    hl.position.set(-w * 0.62, y, z); g.add(hl);
    const hl2 = hl.clone(); hl2.position.x = w * 0.62; g.add(hl2);
    const tl = new T.Mesh(new T.BoxGeometry(220, 80, 30), tailMat);
    tl.position.set(-w * 0.6, y + 10, -z); g.add(tl);
    const tl2 = tl.clone(); tl2.position.x = w * 0.6; g.add(tl2);
  }

  function carModel(type, colors) {
    const g = new T.Group();
    const body = lambert(new T.Color(colors[0]).getHex());
    const trim = lambert(new T.Color(colors[1]).getHex());
    const tail = lambert(0x551111, { emissive: 0xff2d2d, emissiveIntensity: 1.1 });
    let w = 520;
    if (type === 'van') {
      const b = new T.Mesh(new T.BoxGeometry(1100, 430, 2500), body);
      b.position.y = 430; b.castShadow = true; g.add(b);
      const ws = new T.Mesh(new T.BoxGeometry(1000, 170, 40), lambert(0x18202c));
      ws.position.set(0, 560, 1240); g.add(ws);
      wheelPair(g, 540, 800, -800, 190);
      w = 540;
    } else if (type === 'truck') {
      const cab = new T.Mesh(new T.BoxGeometry(1100, 400, 950), body);
      cab.position.set(0, 420, 850); cab.castShadow = true; g.add(cab);
      const trailer = new T.Mesh(new T.BoxGeometry(1160, 540, 2300), lambert(0xb9bcc4));
      trailer.position.set(0, 500, -550); trailer.castShadow = true; g.add(trailer);
      wheelPair(g, 560, 900, -300, 210);
      const w2 = new T.Mesh(new T.CylinderGeometry(210, 210, 150, 10).rotateZ(Math.PI / 2), lambert(0x14151a));
      w2.position.set(-560, 210, -900); g.add(w2);
      const w3 = w2.clone(); w3.position.x = 560; g.add(w3);
      w = 560;
    } else if (type === 'sport') {
      const b = new T.Mesh(new T.BoxGeometry(1050, 200, 2250), body);
      b.position.y = 250; b.castShadow = true; g.add(b);
      const cab = new T.Mesh(new T.BoxGeometry(820, 190, 950), lambert(0x101318));
      cab.position.set(0, 440, -150); g.add(cab);
      const sp = new T.Mesh(new T.BoxGeometry(1000, 36, 220), trim);
      sp.position.set(0, 470, -1050); g.add(sp);
      wheelPair(g, 520, 750, -750, 195);
    } else {
      const b = new T.Mesh(new T.BoxGeometry(1050, 250, 2300), body);
      b.position.y = 290; b.castShadow = true; g.add(b);
      const cab = new T.Mesh(new T.BoxGeometry(900, 230, 1150), lambert(0x101318));
      cab.position.set(0, 520, -100); g.add(cab);
      wheelPair(g, 520, 780, -780, 200);
    }
    lights(g, w, type === 'truck' ? 1330 : 1160, type === 'van' ? 300 : 320, tail);
    return g;
  }

  function pedModel(ci) {
    const g = new T.Group();
    const shirt = lambert(new T.Color(Sprites.CAR_COLORS[ci % Sprites.CAR_COLORS.length][0]).getHex());
    const pants = lambert(0x2a2e3a);
    const skin = lambert(0xd8a07a);
    const legs = [];
    for (const side of [-1, 1]) {
      const lg = new T.Group();
      lg.position.set(side * 90, 430, 0);
      const m = new T.Mesh(new T.CylinderGeometry(48, 42, 430, 6), pants);
      m.position.y = -215; m.castShadow = true;
      lg.add(m);
      g.add(lg); legs.push(lg);
    }
    const torso = new T.Mesh(new T.CapsuleGeometry(115, 250, 3, 8), shirt);
    torso.position.y = 720; torso.castShadow = true; g.add(torso);
    const head = new T.Mesh(new T.SphereGeometry(95, 10, 8), skin);
    head.position.y = 1060; head.castShadow = true; g.add(head);
    const arms = [];
    for (const side of [-1, 1]) {
      const ag = new T.Group();
      ag.position.set(side * 155, 900, 0);
      const m = new T.Mesh(new T.CylinderGeometry(40, 34, 380, 6), shirt);
      m.position.y = -190;
      ag.add(m);
      g.add(ag); arms.push(ag);
    }
    g.userData = { legs, arms };
    return g;
  }

  function botModel() {
    const g = new T.Group();
    const metal = lambert(0x97a2b8);
    const darkM = lambert(0x3a3f4c);
    const eyeMat = lambert(0x0a2a2a, { emissive: 0x31e6e6, emissiveIntensity: 2.2 });
    const legs = [];
    for (const side of [-1, 1]) {
      const lg = new T.Group();
      lg.position.set(side * 100, 500, 0);
      const m = new T.Mesh(new T.CylinderGeometry(55, 48, 500, 6), darkM);
      m.position.y = -250; m.castShadow = true;
      lg.add(m);
      g.add(lg); legs.push(lg);
    }
    const torso = new T.Mesh(new T.BoxGeometry(380, 430, 280), metal);
    torso.position.y = 850; torso.castShadow = true; g.add(torso);
    const core = new T.Mesh(new T.CircleGeometry(70, 12), eyeMat);
    core.position.set(0, 880, 141); g.add(core);
    const head = new T.Mesh(new T.BoxGeometry(280, 240, 260), metal);
    head.position.y = 1200; head.castShadow = true; g.add(head);
    const visor = new T.Mesh(new T.BoxGeometry(200, 60, 20), eyeMat);
    visor.position.set(0, 1220, 132); g.add(visor);
    const ant = new T.Mesh(new T.CylinderGeometry(8, 8, 260, 5), darkM);
    ant.position.y = 1450; g.add(ant);
    const arms = [];
    for (const side of [-1, 1]) {
      const ag = new T.Group();
      ag.position.set(side * 220, 1020, 0);
      const m = new T.Mesh(new T.CylinderGeometry(45, 38, 420, 6), metal);
      m.position.y = -210;
      ag.add(m);
      g.add(ag); arms.push(ag);
    }
    g.userData = { legs, arms, eyeMat };
    return g;
  }

  function weedModel() {
    const g = new T.Group();
    const core = new T.Mesh(new T.IcosahedronGeometry(260, 1), lambert(0xa8895c, { flatShading: true }));
    core.position.y = 260; core.castShadow = true;
    const wire = new T.Mesh(new T.IcosahedronGeometry(268, 1),
      new T.MeshBasicMaterial({ color: 0x7a6038, wireframe: true }));
    wire.position.y = 260;
    g.add(core, wire);
    g.userData = { spin: core };
    return g;
  }

  function playerModel() {
    const g = new T.Group();
    const body = lambert(0xd92b2b);
    const b = new T.Mesh(new T.BoxGeometry(1150, 260, 2500), body);
    b.position.y = 300; b.castShadow = true; g.add(b);
    const cab = new T.Mesh(new T.BoxGeometry(920, 240, 1150), lambert(0x101318));
    cab.position.set(0, 540, -150); g.add(cab);
    const sp = new T.Mesh(new T.BoxGeometry(1150, 36, 240), lambert(0x8f1d1d));
    sp.position.set(0, 640, -1150); g.add(sp);
    for (const sx of [-420, 420]) {
      const strut = new T.Mesh(new T.BoxGeometry(60, 120, 60), lambert(0x8f1d1d));
      strut.position.set(sx, 560, -1150); g.add(strut);
    }
    /* wheels hang in groups so each can travel over its own road patch */
    const wheelGeo = new T.CylinderGeometry(200, 200, 150, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = lambert(0x14151a);
    for (const [x, z, front] of [[-575, 800, 1], [575, 800, 1], [-575, -800, 0], [575, -800, 0]]) {
      const wg = new T.Group();
      const wm = new T.Mesh(wheelGeo, wheelMat);
      wm.castShadow = true;
      wg.add(wm);
      wg.position.set(x, 200, z);
      wg.userData = { x, z, front };
      g.add(wg);
      susp.wheels.push(wg);
    }
    playerTailMat = lambert(0x661111, { emissive: 0xff2d2d, emissiveIntensity: 1.2 });
    lights(g, 575, 1250, 330, playerTailMat);
    headlightPool = new T.Mesh(new T.PlaneGeometry(2400, 8000),
      new T.MeshBasicMaterial({
        map: glowTex('#fff3c0'), transparent: true, opacity: 0.3,
        blending: T.AdditiveBlending, depthWrite: false,
      }));
    headlightPool.rotation.x = -Math.PI / 2;
    headlightPool.position.set(0, 10, 5600);
    g.add(headlightPool);
    return g;
  }

  /* -------------------------------------------------------------- cockpit */
  function limbMesh(r) {
    const m = new T.Mesh(new T.CylinderGeometry(r, r * 0.85, 1, 6), lambert(0x262b36));
    return m;
  }

  function setLimb(m, ax, ay, az, bx, by, bz) {
    tmpV.set(bx - ax, by - ay, bz - az);
    const len = tmpV.length();
    m.scale.set(1, len, 1);
    m.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    tmpQ.setFromUnitVectors(UP, tmpV.normalize());
    m.quaternion.copy(tmpQ);
  }

  function buildCockpit() {
    cockpit = new T.Group();
    const dashM = lambert(0x1a1d26);
    const dash = new T.Mesh(new T.BoxGeometry(2900, 300, 520), dashM);
    dash.position.set(0, -560, -1050); cockpit.add(dash);
    const dashTop = new T.Mesh(new T.BoxGeometry(2900, 70, 640), lambert(0x222633));
    dashTop.position.set(0, -400, -1000); dashTop.rotation.x = -0.18; cockpit.add(dashTop);
    cockpitAccent = new T.MeshBasicMaterial({ color: 0x35e0c0 });
    const strip = new T.Mesh(new T.BoxGeometry(2500, 22, 18), cockpitAccent);
    strip.position.set(0, -430, -720); cockpit.add(strip);
    for (const sx of [-170, 170]) {
      const gauge = new T.Mesh(new T.CircleGeometry(80, 16),
        new T.MeshBasicMaterial({ color: 0x0d1016 }));
      gauge.position.set(sx, -350, -760); cockpit.add(gauge);
      const ring = new T.Mesh(new T.RingGeometry(78, 88, 16), cockpitAccent);
      ring.position.set(sx, -350, -758); cockpit.add(ring);
    }
    /* steering wheel */
    cockpitWheel = new T.Group();
    cockpitWheel.position.set(0, -430, -800);
    cockpitWheel.rotation.x = -0.42;
    const wheelInner = new T.Group();
    const rim = new T.Mesh(new T.TorusGeometry(300, 32, 8, 22), lambert(0x22242e));
    wheelInner.add(rim);
    for (let i = 0; i < 3; i++) {
      const spoke = new T.Mesh(new T.BoxGeometry(290, 42, 30), lambert(0x2c303c));
      spoke.position.set(Math.cos(i * 2.094 + 1.57) * 145, Math.sin(i * 2.094 + 1.57) * 145, 0);
      spoke.rotation.z = i * 2.094 + 1.57;
      wheelInner.add(spoke);
    }
    const hub = new T.Mesh(new T.CylinderGeometry(70, 70, 60, 10), cockpitAccent);
    hub.rotation.x = Math.PI / 2;
    wheelInner.add(hub);
    cockpitWheel.add(wheelInner);
    cockpit.add(cockpitWheel);
    /* arms: upper + fore per side, hands */
    const glove = lambert(0xcfd4dd);
    for (const side of [-1, 1]) {
      const upper = limbMesh(58), fore = limbMesh(48);
      const hand = new T.Mesh(new T.SphereGeometry(72, 8, 6), glove);
      cockpit.add(upper, fore, hand);
      cockpitArms.push({ side, upper, fore, hand });
    }
    /* pillars, roof, mirror */
    const frameM = lambert(0x14161d);
    for (const side of [-1, 1]) {
      const pil = new T.Mesh(new T.BoxGeometry(95, 1000, 95), frameM);
      pil.position.set(side * 1080, 120, -820);
      pil.rotation.z = side * -0.32; pil.rotation.x = 0.22;
      cockpit.add(pil);
    }
    const roof = new T.Mesh(new T.BoxGeometry(2900, 80, 1200), frameM);
    roof.position.set(0, 660, -760); cockpit.add(roof);
    const mirror = new T.Mesh(new T.BoxGeometry(460, 120, 36), frameM);
    mirror.position.set(0, 470, -980); cockpit.add(mirror);
    const face = new T.Mesh(new T.PlaneGeometry(400, 80), new T.MeshBasicMaterial({ color: 0x0a0c12 }));
    face.position.set(0, 470, -960); cockpit.add(face);
    cockpit.visible = false;
    camera.add(cockpit);
  }

  function updateCockpit(steer, bounceY) {
    const rot = -steer * 1.15;
    cockpitWheel.rotation.z = rot;
    cockpit.position.y = bounceY * 0.35;
    for (const arm of cockpitArms) {
      const a = (arm.side < 0 ? 2.55 : 0.6) + rot * 0.9;
      const hx = Math.cos(a) * 265, hy = Math.sin(a) * 240;
      /* wheel local -> cockpit space (wheel tilted -0.42 rad about x) */
      const tilt = -0.42;
      const px = hx;
      const py = cockpitWheel.position.y + hy * Math.cos(tilt);
      const pz = cockpitWheel.position.z + hy * Math.sin(tilt) * -1 + 40;
      const sx = arm.side * 520, sy = -820, sz = -330;
      const ex = (sx + px) / 2 + arm.side * 150, ey = (sy + py) / 2 - 170, ez = (sz + pz) / 2 + 60;
      setLimb(arm.upper, sx, sy, sz, ex, ey, ez);
      setLimb(arm.fore, ex, ey, ez, px, py, pz);
      arm.hand.position.set(px, py, pz);
    }
  }

  /* ---------------------------------------------------------- world build */
  function disposeGroup(g) {
    g.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) m.dispose();
      }
    });
  }

  function buildWorld(game) {
    theme = game.theme;
    dark = !!DARK[theme.id];
    const track = game.track;
    worldReady = true;
    builtFor = track;

    scene.background = skyTexture(theme);
    scene.fog = new T.FogExp2(theme.fog, FOG_DENSITY);

    /* lights */
    const s = theme.sun;
    if (dark) {
      hemi.color.set(theme.sky[1]); hemi.groundColor.set('#10131c');
      hemi.intensity = theme.id === 'city' ? 0.55 : 0.6;
      sun.color.set(s.color); sun.intensity = theme.id === 'city' ? 0.4 : 0.85;
    } else {
      hemi.color.set(theme.sky[1]); hemi.groundColor.set(theme.colors.light.grass);
      hemi.intensity = 1.0;
      sun.color.set(s.color); sun.intensity = 1.15;
    }

    /* clear previous world (player car lives outside worldGroup) */
    if (scene.background && scene.background.dispose) scene.background.dispose();
    while (worldGroup.children.length) {
      const c = worldGroup.children.pop();
      disposeGroup(c);
    }
    trafficPool = []; weedPool = []; pedPool = []; botPool = [];
    weather = null;

    buildSky();
    buildRoad(track);
    buildScenery(track);
    buildEntities(game);
    buildWeather();
    buildSpray();

    cockpitAccent.color.set(theme.accent);
    headlightPool.visible = dark;
    headlightPool.material.opacity = 0.32;
  }

  function buildSky() {
    while (skyPivot.children.length) {
      const c = skyPivot.children.pop();
      disposeGroup(c);
    }
    const add = (mesh) => { mesh.material.fog = false; skyPivot.add(mesh); return mesh; };

    const texOf = (canvas) => {
      const t = new T.CanvasTexture(canvas);
      t.colorSpace = T.SRGBColorSpace;
      return t;
    };
    const far = new T.Mesh(new T.PlaneGeometry(360000, 69000),
      new T.MeshBasicMaterial({ map: texOf(Sprites.mountainsCanvas(theme.mtnFar, theme.mtnNear, 11, theme.snow)), transparent: true, depthWrite: false }));
    far.position.set(0, 20000, -150000);
    add(far);
    const near = new T.Mesh(new T.PlaneGeometry(280000, 50000),
      new T.MeshBasicMaterial({ map: texOf(Sprites.mountainsCanvas(theme.mtnNear, theme.mtnFar, 7, false)), transparent: true, depthWrite: false }));
    near.position.set(0, 13000, -105000);
    add(near);
    if (theme.skyline) {
      const sky = new T.Mesh(new T.PlaneGeometry(320000, 56000),
        new T.MeshBasicMaterial({ map: texOf(Sprites.skylineCanvas(theme)), transparent: true, depthWrite: false }));
      sky.position.set(0, 15000, -92000);
      add(sky);
    }
    if (theme.stars) {
      const n = 700, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, e = Math.random() * 0.9 + 0.08;
        pos[i * 3] = Math.cos(a) * Math.cos(e) * 160000;
        pos[i * 3 + 1] = Math.sin(e) * 160000;
        pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * 160000;
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(pos, 3));
      const stars = new T.Points(geo, new T.PointsMaterial({
        color: 0xdfe8ff, size: 2.4, sizeAttenuation: false, fog: false,
        transparent: true, opacity: 0.9, depthWrite: false,
      }));
      skyPivot.add(stars);
    }
    const sunSpr = new T.Sprite(new T.SpriteMaterial({
      map: glowTex(theme.sun.glow), color: 0xffffff,
      blending: T.AdditiveBlending, depthWrite: false, fog: false,
    }));
    sunSpr.scale.set(26000, 26000, 1);
    sunSpr.position.set((theme.sun.x - 0.5) * 240000, (0.5 - theme.sun.y) * 130000 + 26000, -140000);
    add(sunSpr);
    if (theme.clouds) {
      const ct = new T.CanvasTexture(Sprites.cloudCanvas(theme.clouds));
      ct.colorSpace = T.SRGBColorSpace;
      for (let i = 0; i < 5; i++) {
        const cl = new T.Sprite(new T.SpriteMaterial({ map: ct, transparent: true, depthWrite: false, fog: false }));
        const sc = 24000 + (i % 3) * 9000;
        cl.scale.set(sc, sc * 0.34, 1);
        cl.position.set((i - 2) * 42000 + 9000, 34000 + (i % 2) * 12000, -85000 - i * 6000);
        cl.userData.baseX = cl.position.x;
        add(cl);
      }
    }
  }

  function buildRoad(track) {
    const n = track.segmentCount, C = track.center;
    const runs = [];
    let cur = null;
    for (let i = 0; i < n; i++) {
      const s = track.segments[i].surface;
      if (!cur || cur.surface !== s) { cur = { surface: s, start: i, end: i + 1 }; runs.push(cur); }
      else cur.end = i + 1;
    }
    for (const run of runs) {
      const pos = [], uv = [], col = [], idx = [];
      const c = new T.Color();
      for (let i = run.start; i < run.end; i++) {
        const a = C[i], b = C[i + 1];
        const ra = { x: Math.cos(a.h) * RW, z: -Math.sin(a.h) * RW };
        const rb = { x: Math.cos(b.h) * RW, z: -Math.sin(b.h) * RW };
        const v = i * 0.35;
        const x1 = a.x - ra.x, z1 = a.z - ra.z, x2 = a.x + ra.x, z2 = a.z + ra.z;
        const x3 = b.x - rb.x, z3 = b.z - rb.z, x4 = b.x + rb.x, z4 = b.z + rb.z;
        pos.push(x1, a.y, z1, x2, a.y, z2, x3, b.y, z3, x4, b.y, z4);
        uv.push(0, v, 1, v, 0, v + 0.35, 1, v + 0.35);
        const seg = track.segments[i];
        /* patch surfaces carry their own texture color; the theme road tint
           multiplied over it greys snow/sand/mud out */
        const base = run.surface === 'asphalt'
          ? (seg.tint || seg.color.road)
          : (seg.tint || '#ffffff');
        c.set(base);
        for (let k = 0; k < 4; k++) col.push(c.r, c.g, c.b);
        const o = (i - run.start) * 4;
        idx.push(o, o + 3, o + 1, o, o + 2, o + 3);
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const mat = new T.MeshLambertMaterial({ map: surfaceTexture(run.surface), vertexColors: true });
      const mesh = new T.Mesh(geo, mat);
      mesh.receiveShadow = true;
      worldGroup.add(mesh);
    }

    /* rumble strips + lane dashes + terrain skirt, one mesh each */
    const rp = [], rc = [], ri = [];
    const lp = [], lc = [], li = [];
    const tp = [], tc = [], ti = [];
    const c = new T.Color();
    const quad = (P, Cc, I, verts, base) => {
      c.set(base);
      const o = P.length / 3;
      for (const v of verts) P.push(v[0], v[1], v[2]);
      for (let k = 0; k < 4; k++) Cc.push(c.r, c.g, c.b);
      I.push(o, o + 3, o + 1, o, o + 2, o + 3);
    };
    for (let i = 0; i < n; i++) {
      const a = C[i], b = C[i + 1], seg = track.segments[i];
      const ha = { x: Math.cos(a.h), z: -Math.sin(a.h) }, hb = { x: Math.cos(b.h), z: -Math.sin(b.h) };
      const y0 = a.y + 3, y1 = b.y + 3;
      if (seg.color.rumble) {
        for (const sgn of [-1, 1]) {
          quad(rp, rc, ri, [
            [a.x + ha.x * RW * sgn, y0, a.z + ha.z * RW * sgn],
            [a.x + ha.x * RW * 1.1 * sgn, y0, a.z + ha.z * RW * 1.1 * sgn],
            [b.x + hb.x * RW * 1.1 * sgn, y1, b.z + hb.z * RW * 1.1 * sgn],
            [b.x + hb.x * RW * sgn, y1, b.z + hb.z * RW * sgn],
          ], seg.color.rumble);
        }
      }
      if (seg.color.lane && (i % 3) !== 2) {
        for (const off of [-0.31, 0.31]) {
          const w = RW * 0.014;
          quad(lp, lc, li, [
            [a.x + ha.x * (off * RW - w), y0 + 1, a.z + ha.z * (off * RW - w)],
            [a.x + ha.x * (off * RW + w), y0 + 1, a.z + ha.z * (off * RW + w)],
            [b.x + hb.x * (off * RW + w), y1 + 1, b.z + hb.z * (off * RW + w)],
            [b.x + hb.x * (off * RW - w), y1 + 1, b.z + hb.z * (off * RW - w)],
          ], seg.color.lane);
        }
      }
      const gy = a.y - 6, gy2 = b.y - 6;
      for (const sgn of [-1, 1]) {
        /* uniform grass: the per-segment light/dark checker aliases into
           bright moire lines at grazing angles on this near-flat skirt */
        quad(tp, tc, ti, [
          [a.x + ha.x * RW * 1.09 * sgn, gy, a.z + ha.z * RW * 1.09 * sgn],
          [a.x + ha.x * RW * 10 * sgn, gy - 40, a.z + ha.z * RW * 10 * sgn],
          [b.x + hb.x * RW * 10 * sgn, gy2 - 40, b.z + hb.z * RW * 10 * sgn],
          [b.x + hb.x * RW * 1.09 * sgn, gy2, b.z + hb.z * RW * 1.09 * sgn],
        ], theme.colors.light.grass);
      }
    }
    const mk = (P, Cc, I, matOpts) => {
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(P, 3));
      geo.setAttribute('color', new T.Float32BufferAttribute(Cc, 3));
      geo.setIndex(I);
      geo.computeVertexNormals();
      /* the near-flat terrain skirt stripes badly under the shadow map at this
         world scale; unlit vertex colors + fog look identical and stay clean */
      const basic = matOpts && matOpts.basic;
      const mesh = new T.Mesh(geo, basic
        ? new T.MeshBasicMaterial({ vertexColors: true, dithering: true })
        : new T.MeshLambertMaterial(Object.assign({ vertexColors: true }, matOpts)));
      mesh.receiveShadow = !basic;
      worldGroup.add(mesh);
    };
    mk(rp, rc, ri);
    mk(lp, lc, li, { emissive: 0x222222 });
    mk(tp, tc, ti, { basic: true });
  }

  function buildScenery(track) {
    const buckets = new Map();
    for (let i = 0; i < track.segmentCount; i++) {
      for (const sp of track.segments[i].sprites) {
        const key = sp.key;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push([i, sp]);
      }
    }
    for (const [key, list] of buckets) {
      if (key === 'streetlight') {
        const plus = [], minus = [];
        for (const [i, sp] of list) (sp.offset < 0 ? plus : minus).push([i, sp]);
        if (plus.length) instanceScenery('streetlight+', plus, track);
        if (minus.length) instanceScenery('streetlight-', minus, track);
        continue;
      }
      instanceScenery(key, list, track);
    }
    /* checkpoint banners */
    const bCan = Sprites.bannerCanvas(theme.accent);
    const bh = 5800 * bCan.height / bCan.width;
    const bGeo = new T.PlaneGeometry(5800, bh);
    bGeo.translate(0, bh / 2, 0);
    const bMat = signMaterial(bCan, true);
    for (const cp of track.checkpoints) {
      const p = worldAt(track, cp * SEG, 0);
      const m = new T.Mesh(bGeo, bMat);
      m.position.set(p.x, p.y, p.z);
      m.rotation.y = p.h + Math.PI;
      worldGroup.add(m);
    }
  }

  function instanceScenery(key, list, track) {
    const proto = sceneryProto(key) || signProto(key);
    /* a failed geometry merge yields null — skip rather than poison the render loop */
    if (!proto || !proto.geo) return;
    const mesh = new T.InstancedMesh(proto.geo, proto.mat, list.length);
    const headMesh = proto.headGeo
      ? new T.InstancedMesh(proto.headGeo, proto.headMat, list.length) : null;
    mesh.castShadow = key.indexOf('billboard') !== 0 && key !== 'neonsign' && key !== 'gantry';
    mesh.receiveShadow = false;
    list.forEach(([i, sp], k) => {
      const p = worldAt(track, i * SEG + SEG / 2, sp.offset * RW);
      const s = 0.85 + ((i * 7919 + k * 104729) % 40) / 100;
      tmpV.set(p.x, p.y, p.z);
      tmpQ.setFromAxisAngle(UP, p.h + (proto.faceRoad ? Math.PI : 0) + (sp.flip ? 0.25 : -0.25) * (proto.faceRoad ? 0 : 1));
      tmpS.set(s, s, s);
      tmpM.compose(tmpV, tmpQ, tmpS);
      mesh.setMatrixAt(k, tmpM);
      if (headMesh) headMesh.setMatrixAt(k, tmpM);
      if (key === 'streetlight+' || key === 'streetlight-') {
        if (dark) {
          const side = key === 'streetlight+' ? 1 : -1;
          const g = new T.Sprite(new T.SpriteMaterial({
            map: glowTex('#ffd9a0'), blending: T.AdditiveBlending,
            depthWrite: false, transparent: true, opacity: 0.8, fog: false,
          }));
          g.scale.set(1500, 1500, 1);
          g.position.set(p.x + Math.cos(p.h) * 640 * side * s, p.y + 3300 * s, p.z - Math.sin(p.h) * 640 * side * s);
          worldGroup.add(g);
        }
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
    worldGroup.add(mesh);
    if (headMesh) { headMesh.instanceMatrix.needsUpdate = true; worldGroup.add(headMesh); }
  }

  let worldReady = false;
  let builtFor = null;

  function buildEntities(game) {
    for (const car of game.cars) {
      const g = carModel(car.type, Sprites.CAR_COLORS[car.colorIdx]);
      worldGroup.add(g);
      trafficPool.push(g);
    }
    for (let i = 0; i < game.weeds.length; i++) {
      const g = weedModel();
      worldGroup.add(g);
      weedPool.push(g);
    }
    for (let i = 0; i < game.peds.length; i++) {
      const g = pedModel(i);
      worldGroup.add(g);
      pedPool.push(g);
    }
    for (let i = 0; i < game.bots.length; i++) {
      const g = botModel();
      worldGroup.add(g);
      botPool.push(g);
    }
  }

  /* ----------------------------------------------------------- particles */
  function buildWeather() {
    const id = theme.id;
    if (id !== 'frost' && id !== 'inferno') return;
    const snow = id === 'frost';
    const n = snow ? 1500 : 500;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const c = new T.Color(snow ? '#eaf6ff' : '#ff8c42');
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 30000;
      pos[i * 3 + 1] = Math.random() * 16000;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 30000;
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('color', new T.BufferAttribute(col, 3));
    const mat = new T.PointsMaterial({
      size: snow ? 130 : 90, map: softDot(), vertexColors: true,
      transparent: true, depthWrite: false,
      blending: snow ? T.NormalBlending : T.AdditiveBlending,
    });
    const pts = new T.Points(geo, mat);
    pts.frustumCulled = false;
    worldGroup.add(pts);
    weather = { pts, snow, n };
  }

  function buildSpray() {
    const n = 260;
    const pos = new Float32Array(n * 3).fill(-99999);
    const col = new Float32Array(n * 3);
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('color', new T.BufferAttribute(col, 3));
    const mat = new T.PointsMaterial({
      size: 150, map: softDot(), vertexColors: true,
      transparent: true, depthWrite: false, opacity: 0.85,
    });
    const pts = new T.Points(geo, mat);
    pts.frustumCulled = false;
    worldGroup.add(pts);
    spray = {
      pts, n, cursor: 0, acc: 0,
      vel: new Float32Array(n * 3), life: new Float32Array(n),
    };
  }

  function spawnSpray(game, dt) {
    const offroad = Math.abs(game.playerX) > 1.02;
    const speedPct = game.speed / MAX_SPEED;
    /* on-surface kick-up is the 2D per-material wheel spray in game.js;
       this 3D point cloud is off-road dust only */
    if (game.speed < 900 || !offroad) return;
    const rate = 70 * speedPct;
    spray.acc += rate * dt;
    const hex = '#8a7458';
    const c = new T.Color(hex);
    const colAttr = spray.pts.geometry.attributes.color;
    const posAttr = spray.pts.geometry.attributes.position;
    const carP = worldAt(game.track, game.position + CAR_Z, game.playerX * RW);
    const fwd = { x: Math.sin(carP.h), z: Math.cos(carP.h) };
    const right = { x: Math.cos(carP.h), z: -Math.sin(carP.h) };
    while (spray.acc >= 1) {
      spray.acc -= 1;
      const i = spray.cursor; spray.cursor = (spray.cursor + 1) % spray.n;
      const side = Math.random() < 0.5 ? -1 : 1;
      const lat = side * 520;
      posAttr.setXYZ(i,
        carP.x - fwd.x * 1100 + right.x * lat,
        carP.y + 60,
        carP.z - fwd.z * 1100 + right.z * lat);
      spray.vel[i * 3] = -fwd.x * game.speed * 0.22 + (Math.random() - 0.5) * 500;
      spray.vel[i * 3 + 1] = 700 + Math.random() * 900;
      spray.vel[i * 3 + 2] = -fwd.z * game.speed * 0.22 + (Math.random() - 0.5) * 500;
      spray.life[i] = 0.5;
      colAttr.setXYZ(i, c.r, c.g, c.b);
    }
    posAttr.needsUpdate = true; colAttr.needsUpdate = true;
  }

  function updateParticles(game, dt) {
    if (weather) {
      const posAttr = weather.pts.geometry.attributes.position;
      const arr = posAttr.array;
      const cx = camera.position.x, cz = camera.position.z;
      for (let i = 0; i < weather.n; i++) {
        const ix = i * 3;
        if (weather.snow) {
          arr[ix + 1] -= (900 + (i % 5) * 140) * dt;
          arr[ix] += Math.sin(game.time * 1.3 + i) * 260 * dt;
          if (arr[ix + 1] < -1000) arr[ix + 1] += 16000;
        } else {
          arr[ix + 1] += (500 + (i % 7) * 130) * dt;
          arr[ix] += Math.sin(game.time * 2 + i * 1.7) * 320 * dt;
          if (arr[ix + 1] > 15000) arr[ix + 1] -= 15000;
        }
        let dx = arr[ix] - cx, dz = arr[ix + 2] - cz;
        if (dx > 15000) arr[ix] -= 30000; else if (dx < -15000) arr[ix] += 30000;
        if (dz > 15000) arr[ix + 2] -= 30000; else if (dz < -15000) arr[ix + 2] += 30000;
      }
      posAttr.needsUpdate = true;
    }
    if (spray) {
      const posAttr = spray.pts.geometry.attributes.position;
      const arr = posAttr.array;
      let alive = false;
      for (let i = 0; i < spray.n; i++) {
        if (spray.life[i] <= 0) continue;
        alive = true;
        spray.life[i] -= dt;
        spray.vel[i * 3 + 1] -= 3200 * dt;
        arr[i * 3] += spray.vel[i * 3] * dt;
        arr[i * 3 + 1] += spray.vel[i * 3 + 1] * dt;
        arr[i * 3 + 2] += spray.vel[i * 3 + 2] * dt;
        if (spray.life[i] <= 0 || arr[i * 3 + 1] < -500) {
          spray.life[i] = 0;
          arr[i * 3 + 1] = -99999;
        }
      }
      if (alive) posAttr.needsUpdate = true;
      spawnSpray(game, dt);
    }
  }

  /* --------------------------------------------------------------- frame */
  function init(canvas) {
    renderer = new T.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(74, 1, 40, 320000);
    scene.add(camera);
    hemi = new T.HemisphereLight(0xbfd8ff, 0x63c168, 1);
    scene.add(hemi);
    sun = new T.DirectionalLight(0xffffff, 1.1);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -9000; sun.shadow.camera.right = 9000;
    sun.shadow.camera.top = 9000; sun.shadow.camera.bottom = -9000;
    sun.shadow.camera.near = 500; sun.shadow.camera.far = 42000;
    sun.shadow.bias = -0.0006;
    /* ~18 world units per texel on an 18k-unit frustum: offset samples along
       the normal or the near-flat terrain skirt stripes with acne */
    sun.shadow.normalBias = 60;
    scene.add(sun, sun.target);
    skyPivot = new T.Object3D();
    scene.add(skyPivot);
    worldGroup = new T.Group();
    scene.add(worldGroup);
    buildCockpit();
    playerCar = playerModel();
    scene.add(playerCar);
  }

  function resize(w, h) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function frame(game, dt) {
    const track = game.track;
    if (!track) return;
    /* entities spawn in startRun, after ensureTrack — build the world
       on the first frame once cars/weeds/peds/bots exist */
    if (!worldReady || builtFor !== track) buildWorld(game);

    const cockpitView = game.view === 'cockpit';
    const speedPct = game.speed / MAX_SPEED;
    const surf = game.surf || Road.SURFACES.asphalt;

    /* --- camera --- */
    const carArc = game.position + CAR_Z;
    const bounce = Math.sin(game.time * 26) * speedPct * 2.2;
    let camP, lookP, camH;
    if (cockpitView) {
      camP = worldAt(track, carArc, game.playerX * RW);
      camH = COCKPIT_H;
      lookP = worldAt(track, carArc + 9000, game.playerX * RW);
    } else {
      camP = worldAt(track, game.position, game.playerX * RW * 0.8);
      camH = CHASE_H;
      lookP = worldAt(track, game.position + 10000, game.playerX * RW * 0.5);
    }
    camera.position.set(camP.x, camP.y + camH + bounce * 4, camP.z);
    tmpV.set(lookP.x, lookP.y + camH * 0.55, lookP.z);
    camera.lookAt(tmpV);

    /* spin + tumbleweed wobble roll, impacts shake */
    const spinP = game.spinT > 0 ? 1 - game.spinT / 0.9 : 0;
    const spinRot = game.spinT > 0 ? game.spinDir * Math.sin(spinP * Math.PI) * 0.65 : 0;
    let roll = spinRot * (cockpitView ? 0.55 : 1);
    if (game.wobbleT > 0) roll += Math.sin(game.time * 22) * 0.05 * (game.wobbleT / 0.9);
    const jitter = game.shakeT > 0 ? game.shakeMag * (game.shakeT / game.shakeDur) : 0;
    if (jitter > 0) {
      camera.position.x += U.randRange(-jitter, jitter) * 3;
      camera.position.y += U.randRange(-jitter, jitter) * 2;
      roll += U.randRange(-jitter, jitter) * 0.0016;
    }
    if (roll) camera.rotateZ(roll);

    /* --- player car / cockpit --- */
    playerCar.visible = !cockpitView;
    cockpit.visible = cockpitView;
    /* 4-wheel spring-damper suspension: each wheel rides its own road patch;
       the sprung body integrates heave/pitch/roll toward the patch averages,
       with dive under braking, squat on power and lean in corners on top */
    const p = worldAt(track, carArc, game.playerX * RW);
    for (let i = 0; i < 4; i++) {
      const w = susp.wheels[i];
      susp.patches[i] = worldAt(track, carArc + w.userData.z, game.playerX * RW + w.userData.x).y;
    }
    const frontAvg = (susp.patches[0] + susp.patches[1]) / 2;
    const rearAvg = (susp.patches[2] + susp.patches[3]) / 2;
    const leftAvg = (susp.patches[0] + susp.patches[2]) / 2;
    const rightAvg = (susp.patches[1] + susp.patches[3]) / 2;
    const spdPct = game.speed / MAX_SPEED;
    const yT = (frontAvg + rearAvg) / 2 - p.y;
    const pitchT = Math.atan2(frontAvg - rearAvg, 1600) +
      (game.in.brake && game.speed > 200 ? 0.05 : 0) - (game.in.gas && spdPct > 0.1 ? 0.018 : 0);
    const rollT = Math.atan2(leftAvg - rightAvg, 1150) + game.steerSmooth * spdPct * 0.04;
    susp.vy += ((yT - susp.y) * 160 - susp.vy * 22) * dt;
    susp.vp += ((pitchT - susp.pitch) * 120 - susp.vp * 20) * dt;
    susp.vr += ((rollT - susp.roll) * 140 - susp.vr * 21) * dt;
    susp.y += susp.vy * dt;
    susp.pitch += susp.vp * dt;
    susp.roll += susp.vr * dt;
    susp.spin += (game.speed / 200) * dt;
    const sinP = Math.sin(-susp.pitch), cosP = Math.cos(-susp.pitch);
    const sinR = Math.sin(-susp.roll), cosR = Math.cos(-susp.roll);
    for (let i = 0; i < 4; i++) {
      const w = susp.wheels[i], u = w.userData;
      /* exact wheel placement: invert the body rotation so the wheel bottom
         lands on its own road patch (small-angle travel sinks on steep slopes) */
      const dyw = susp.patches[i] - p.y - susp.y + 200;
      const ly = ((dyw - u.x * sinR) / cosR + u.z * sinP) / cosP;
      w.position.y = U.clamp(ly, 60, 460);
      w.children[0].rotation.x = susp.spin;
      w.rotation.y = u.front ? game.steerSmooth * 0.32 : 0;
    }
    playerCar.position.set(p.x, p.y + susp.y, p.z);
    /* negative signs: +pitch means nose-up slope, +roll means left-high,
       but three.js rotation.x/.z positive tips the opposite way */
    playerCar.rotation.order = 'YXZ';
    playerCar.rotation.set(-susp.pitch, p.h + spinRot, -susp.roll);
    playerTailMat.emissiveIntensity = game.braking ? 2.6 : 1.2;
    /* driver feels the suspension: cockpit tilts with body heave/pitch/roll */
    cockpit.rotation.set(-susp.pitch * 0.7, 0, -susp.roll * 0.7);
    if (cockpitView) updateCockpit(game.steerSmooth, bounce);

    /* --- traffic --- */
    for (let i = 0; i < trafficPool.length; i++) {
      const car = game.cars[i];
      const g = trafficPool[i];
      if (!car) { g.visible = false; continue; }
      const p = worldAt(track, car.z, car.offset * RW);
      g.position.set(p.x, p.y, p.z);
      g.rotation.y = p.h;
    }

    /* --- hazards --- */
    for (let i = 0; i < weedPool.length; i++) {
      const weed = game.weeds[i], g = weedPool[i];
      if (!weed) { g.visible = false; continue; }
      const p = worldAt(track, weed.z, weed.offset * RW);
      g.position.set(p.x, p.y, p.z);
      g.userData.spin.rotation.x = weed.rot;
      g.userData.spin.rotation.y = weed.rot * 0.7;
    }
    for (let i = 0; i < pedPool.length; i++) {
      const ped = game.peds[i], g = pedPool[i];
      if (!ped) { g.visible = false; continue; }
      const p = worldAt(track, ped.z, ped.offset * RW);
      g.position.set(p.x, p.y, p.z);
      g.rotation.y = p.h + (ped.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
      const ud = g.userData;
      if (ped.hit) {
        const k = 1 - Math.max(0, ped.down) / 1.1;
        g.rotation.x = -k * 1.45;
        g.position.y = p.y - k * 120;
      } else {
        const sw = Math.sin(ped.phase * 2) * 0.55;
        ud.legs[0].rotation.x = sw; ud.legs[1].rotation.x = -sw;
        ud.arms[0].rotation.x = -sw * 0.8; ud.arms[1].rotation.x = sw * 0.8;
      }
    }
    for (let i = 0; i < botPool.length; i++) {
      const bot = game.bots[i], g = botPool[i];
      if (!bot) { g.visible = false; continue; }
      const p = worldAt(track, bot.z, bot.offset * RW);
      g.position.set(p.x, p.y, p.z);
      g.rotation.y = p.h + (bot.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
      const ud = g.userData;
      if (bot.hit) {
        const k = 1 - Math.max(0, bot.down) / 1.2;
        g.rotation.z = k * 1.5;
        g.position.y = p.y - k * 150;
        ud.eyeMat.emissiveIntensity = Math.max(0.05, 2.2 * (1 - k));
      } else {
        const sw = Math.sin(bot.phase * 2) * 0.45;
        ud.legs[0].rotation.x = sw; ud.legs[1].rotation.x = -sw;
        ud.arms[0].rotation.x = -sw * 0.7; ud.arms[1].rotation.x = sw * 0.7;
      }
    }

    /* --- sun & shadow follow the player --- */
    const pl = worldAt(track, carArc, 0);
    const az = (theme.sun.x - 0.5) * 2;
    tmpV.set(pl.x + az * 9000, pl.y + 14000, pl.z - 7000);
    sun.position.copy(tmpV);
    sun.target.position.set(pl.x, pl.y, pl.z);

    /* --- sky follows camera --- */
    skyPivot.position.copy(camera.position);
    for (const ch of skyPivot.children) {
      if (ch.userData.baseX !== undefined) {
        const span = 210000;
        let x = ch.userData.baseX + game.bgOffset * 55;
        x = ((x + span / 2) % span + span) % span - span / 2;
        ch.position.x = x;
      }
    }

    updateParticles(game, dt);
    renderer.render(scene, camera);
  }

  const Render3D = { init, buildWorld, frame, resize, worldAt };
  Render3D._state = () => ({ worldReady, builtFor: builtFor && builtFor.def.id });
  Render3D._debug = () => ({ scene, worldGroup, camera });

  global.Render3D = Render3D;
  if (typeof module !== 'undefined' && module.exports) module.exports = Render3D;
})(typeof window !== 'undefined' ? window : globalThis);