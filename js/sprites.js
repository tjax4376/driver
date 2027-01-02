/* DRIVER — sprites.js
   Procedural texture factory: signs, billboards and sky backdrops as canvas
   textures consumed by the WebGL renderer; vehicles and scenery are 3D meshes. */
(function (global) {
  'use strict';

  const U = global.Util;
  const CAR_COLORS = [
    ['#e23b3b', '#9c2222'], // red
    ['#3b7ce2', '#24519c'], // blue
    ['#e2a53b', '#9c7222'], // amber
    ['#3bd06a', '#228f47'], // green
    ['#b04de0', '#75309a'], // purple
    ['#dfe3ea', '#9aa0aa'], // silver
    ['#2ee6d6', '#199e93'], // teal
    ['#f2f2f4', '#b9bcc4'], // white
  ];

  function makeCanvas(w, h) {
    const c = global.document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function rr(g, x, y, w, h, r) { /* rounded-rect path */
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
  }

  function shadowEllipse(g, cx, y, rx, ry, alpha) {
    g.fillStyle = 'rgba(0,0,0,' + (alpha === undefined ? 0.35 : alpha) + ')';
    g.beginPath();
    g.ellipse(cx, y, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
  }

  function neonsignCanvas(variant) {
    const key = 'neon' + variant;
    const cache = neonsignCanvas._cache || (neonsignCanvas._cache = {});
    if (cache[key]) return cache[key];
    const w = 300, h = 400;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    const accent = variant ? '#f052c0' : '#31e6e6';
    shadowEllipse(g, w / 2, h * 0.97, w * 0.30, h * 0.025, 0.3);
    g.fillStyle = '#20242e';
    g.fillRect(w / 2 - 9, h * 0.55, 18, h * 0.42);
    g.fillStyle = '#10141f';
    rr(g, 30, 24, w - 60, h * 0.56, 14); g.fill();
    g.save();
    g.shadowColor = accent; g.shadowBlur = 20;
    g.strokeStyle = accent; g.lineWidth = 6;
    rr(g, 42, 36, w - 84, h * 0.56 - 24, 10); g.stroke();
    if (variant) {
      g.beginPath(); g.arc(w / 2, 24 + h * 0.28, 52, 0, Math.PI * 2); g.stroke();
      g.fillStyle = accent;
      g.font = '900 44px system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('24H', w / 2, 24 + h * 0.28 + 2);
    } else {
      /* bolt */
      g.fillStyle = accent;
      g.beginPath();
      g.moveTo(w / 2 + 16, 52);
      g.lineTo(w / 2 - 34, 24 + h * 0.30);
      g.lineTo(w / 2 - 2, 24 + h * 0.30);
      g.lineTo(w / 2 - 18, 24 + h * 0.52);
      g.lineTo(w / 2 + 36, 24 + h * 0.24);
      g.lineTo(w / 2 + 4, 24 + h * 0.24);
      g.closePath(); g.fill();
    }
    g.restore();
    cache[key] = c;
    return c;
  }

  function coneCanvas() {
    const cache = coneCanvas._cache || (coneCanvas._cache = {});
    if (cache.cone) return cache.cone;
    const w = 130, h = 170;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    const cx = w / 2;
    shadowEllipse(g, cx, h * 0.95, w * 0.40, h * 0.045, 0.3);
    g.fillStyle = '#c9581e';
    rr(g, cx - w * 0.36, h * 0.86, w * 0.72, h * 0.09, 4); g.fill();
    g.fillStyle = vGrad(g, 0, h * 0.16, h * 0.88, '#ff8a3d', '#e56a24');
    g.beginPath();
    g.moveTo(cx - w * 0.09, h * 0.16);
    g.lineTo(cx + w * 0.09, h * 0.16);
    g.lineTo(cx + w * 0.27, h * 0.88);
    g.lineTo(cx - w * 0.27, h * 0.88);
    g.closePath(); g.fill();
    g.fillStyle = '#f6f1e7';
    g.beginPath();
    g.moveTo(cx - w * 0.155, h * 0.44);
    g.lineTo(cx + w * 0.155, h * 0.44);
    g.lineTo(cx + w * 0.195, h * 0.60);
    g.lineTo(cx - w * 0.195, h * 0.60);
    g.closePath(); g.fill();
    cache.cone = c;
    return c;
  }

  function chevronCanvas(right) {
    const key = 'chev' + (right ? 'R' : 'L');
    const cache = chevronCanvas._cache || (chevronCanvas._cache = {});
    if (cache[key]) return cache[key];
    const w = 210, h = 240;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    g.fillStyle = '#2a2e3a';
    g.fillRect(w / 2 - 8, h * 0.55, 16, h * 0.42);
    g.fillStyle = '#ffcf3f';
    rr(g, 18, 16, w - 36, h * 0.56, 12); g.fill();
    g.strokeStyle = '#1a1a1a'; g.lineWidth = 8;
    rr(g, 18, 16, w - 36, h * 0.56, 12); g.stroke();
    g.strokeStyle = '#1a1a1a'; g.lineWidth = 15; g.lineCap = 'round'; g.lineJoin = 'round';
    const dir = right ? 1 : -1;
    for (let i = 0; i < 3; i++) {
      const x0 = w / 2 + dir * (-34 + i * 30);
      g.beginPath();
      g.moveTo(x0 - dir * 12, h * 0.14);
      g.lineTo(x0 + dir * 12, h * 0.30);
      g.lineTo(x0 - dir * 12, h * 0.46);
      g.stroke();
    }
    cache[key] = c;
    return c;
  }

  function billboardCanvas(idx, words) {
    const key = 'bb' + idx + ':' + (words && words[0] ? words[0] : '');
    const cache = billboardCanvas._cache || (billboardCanvas._cache = {});
    if (cache[key]) return cache[key];
    const w = 440, h = 330;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    const styles = [
      { bg: '#f4f4f0', fg: '#d23b2e', border: '#22242e' },
      { bg: '#123a34', fg: '#35e0c0', border: '#0a211d' },
      { bg: '#22242e', fg: '#ffd23e', border: '#0c0d12' },
    ];
    const st = styles[idx % 3];
    g.fillStyle = '#3a3d48';
    g.fillRect(w * 0.22, h * 0.55, 18, h * 0.43);
    g.fillRect(w * 0.78 - 18, h * 0.55, 18, h * 0.43);
    g.fillStyle = st.border;
    rr(g, 16, 14, w - 32, h * 0.60, 10); g.fill();
    g.fillStyle = st.bg;
    rr(g, 28, 26, w - 56, h * 0.60 - 24, 8); g.fill();
    g.fillStyle = st.fg;
    g.font = '900 64px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(words[idx % words.length], w / 2, 26 + (h * 0.60 - 24) / 2 - 14);
    g.font = '700 26px system-ui, sans-serif';
    g.globalAlpha = 0.75;
    g.fillText('DRIVER FM 10.4', w / 2, 26 + (h * 0.60 - 24) / 2 + 34);
    g.globalAlpha = 1;
    cache[key] = c;
    return c;
  }

  function gantryCanvas() {
    const cache = gantryCanvas._cache || (gantryCanvas._cache = {});
    if (cache.gantry) return cache.gantry;
    const w = 1300, h = 460;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    /* posts */
    g.fillStyle = '#232733';
    g.fillRect(64, 70, 54, h - 70);
    g.fillRect(w - 118, 70, 54, h - 70);
    g.fillStyle = 'rgba(255,255,255,0.10)';
    g.fillRect(64, 70, 10, h - 70);
    g.fillRect(w - 118, 70, 10, h - 70);
    /* beam */
    g.fillStyle = '#232733';
    rr(g, 40, 36, w - 80, 118, 10); g.fill();
    /* checker strip */
    const sq = 29;
    for (let x = 52; x < w - 52; x += sq) {
      g.fillStyle = (Math.floor(x / sq) % 2) ? '#f2f2f4' : '#14151b';
      g.fillRect(x, 122, Math.min(sq, w - 52 - x), 26);
    }
    /* text */
    g.fillStyle = '#f2f2f4';
    g.font = '900 62px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('START · FINISH', w / 2, 82);
    /* corner lights */
    g.fillStyle = '#ff4433';
    g.beginPath(); g.arc(70, 46, 9, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(w - 70, 46, 9, 0, Math.PI * 2); g.fill();
    cache.gantry = c;
    return c;
  }

  function bannerCanvas(accent) {
    const key = 'banner' + accent;
    const cache = bannerCanvas._cache || (bannerCanvas._cache = {});
    if (cache[key]) return cache[key];
    const w = 1200, h = 400;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    g.fillStyle = '#232733';
    g.fillRect(70, 60, 38, h - 60);
    g.fillRect(w - 108, 60, 38, h - 60);
    g.fillStyle = '#181c28';
    rr(g, 52, 46, w - 104, 128, 12); g.fill();
    g.save();
    g.shadowColor = accent; g.shadowBlur = 18;
    g.strokeStyle = accent; g.lineWidth = 7;
    rr(g, 64, 58, w - 128, 104, 9); g.stroke();
    g.fillStyle = accent;
    g.font = '900 66px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('CHECKPOINT', w / 2, 112);
    g.restore();
    cache[key] = c;
    return c;
  }

  /* ----------------------------------------------------------- backdrops */
  function cloudCanvas(color) {
    const cache = cloudCanvas._cache || (cloudCanvas._cache = {});
    const key = 'cloud:' + color;
    if (cache[key]) return cache[key];
    const w = 340, h = 150;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    if ('filter' in g) g.filter = 'blur(7px)';
    g.fillStyle = color;
    [[0.28, 0.62, 0.20], [0.46, 0.44, 0.26], [0.66, 0.58, 0.20], [0.52, 0.68, 0.22], [0.8, 0.68, 0.14]].forEach(b => {
      g.beginPath(); g.ellipse(b[0] * w, b[1] * h, b[2] * w, b[2] * w * 0.72, 0, 0, Math.PI * 2); g.fill();
    });
    if ('filter' in g) g.filter = 'none';
    cache[key] = c;
    return c;
  }

  function mountainsCanvas(color, seed, jag, snow) {
    const key = 'mtn' + color + seed + snow;
    const cache = mountainsCanvas._cache || (mountainsCanvas._cache = {});
    if (cache[key]) return cache[key];
    const W = 2400, H = 460;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    const rng = U.seeded(seed);
    const base = H * 0.86;
    const peaks = [];
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, H);
    g.lineTo(0, base);
    let x = 0;
    while (x < W) {
      x += 70 + rng() * 130;
      const y = base - Math.pow(rng(), 1.3) * jag;
      peaks.push([Math.min(x, W), y]);
      g.lineTo(Math.min(x, W), y);
      if (x >= W) break;
    }
    g.lineTo(W, base);
    g.lineTo(W, H);
    g.closePath(); g.fill();
    if (snow) {
      g.fillStyle = 'rgba(255,255,255,0.82)';
      peaks.forEach(p => {
        if (p[1] < base - jag * 0.62) {
          g.beginPath();
          g.moveTo(p[0] - 15, p[1] + 20);
          g.lineTo(p[0], p[1]);
          g.lineTo(p[0] + 15, p[1] + 20);
          g.closePath(); g.fill();
        }
      });
    }
    cache[key] = c;
    return c;
  }

  function skylineCanvas(color, seed, litChance, dim) {
    const key = 'sky' + color + seed;
    const cache = skylineCanvas._cache || (skylineCanvas._cache = {});
    if (cache[key]) return cache[key];
    const W = 2400, H = 560;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    const rng = U.seeded(seed);
    let x = 0;
    const warm = ['rgba(255,217,122,', 'rgba(255,180,90,'];
    const cool = ['rgba(143,232,255,'];
    while (x < W) {
      const bw = 60 + rng() * 130;
      const bh = 120 + rng() * (H * 0.6);
      const by = H - bh;
      g.fillStyle = color;
      g.fillRect(x, by, bw - 8, bh);
      if (rng() < 0.35) {
        g.fillRect(x + bw / 2 - 3, by - 26 - rng() * 46, 6, 60);
        if (rng() < 0.5) {
          g.fillStyle = 'rgba(255,68,51,0.9)';
          g.fillRect(x + bw / 2 - 4, by - 30 - rng() * 40, 8, 8);
          g.fillStyle = color;
        }
      }
      /* windows */
      const cols = Math.floor((bw - 24) / 18);
      const rows = Math.floor((bh - 20) / 24);
      for (let r = 0; r < rows; r++) {
        for (let cIdx = 0; cIdx < cols; cIdx++) {
          if (rng() < litChance) {
            const pal = rng() < 0.7 ? warm : cool;
            g.fillStyle = pal[0] + (dim ? (0.25 + rng() * 0.3) : (0.5 + rng() * 0.5)) + ')';
            g.fillRect(x + 10 + cIdx * 18, by + 12 + r * 24, 9, 13);
          }
        }
      }
      x += bw;
    }
    cache[key] = c;
    return c;
  }

  function starsCanvas() {
    const cache = starsCanvas._cache || (starsCanvas._cache = {});
    if (cache.stars) return cache.stars;
    const W = 1600, H = 800;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    const rng = U.seeded(424242);
    for (let i = 0; i < 260; i++) {
      const x = rng() * W, y = rng() * H * 0.8;
      const r = 0.6 + rng() * 1.8;
      g.fillStyle = 'rgba(255,255,255,' + (0.25 + rng() * 0.7) + ')';
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 7; i++) {
      const x = rng() * W, y = rng() * H * 0.6;
      g.save();
      g.shadowColor = '#cfe0ff'; g.shadowBlur = 12;
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(x, y, 2.4, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    cache.stars = c;
    return c;
  }

  /* ------------------------------------------------------------- facade */
  const themeCache = {};

  /* ------------------------------------------------- hazards: weed + ped */

  const Sprites = {
    CAR_COLORS,
    neonsignCanvas, chevronCanvas, billboardCanvas,
    gantryCanvas, bannerCanvas,
    cloudCanvas, mountainsCanvas, skylineCanvas, starsCanvas,
  };

  global.Sprites = Sprites;
  if (typeof module !== 'undefined' && module.exports) module.exports = Sprites;
})(typeof window !== 'undefined' ? window : globalThis);
