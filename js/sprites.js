/* DRIVER — sprites.js
   Procedural sprite factory: vehicles, scenery, billboards, backgrounds.
   Everything is drawn to offscreen canvases once, then blitted per frame. */
(function (global) {
  'use strict';

  const U = global.Util;

  const CAR_TYPES = ['sedan', 'sport', 'van', 'truck'];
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

  function vGrad(g, x, y0, y1, c0, c1) {
    const gr = g.createLinearGradient(x, y0, x, y1);
    gr.addColorStop(0, c0); gr.addColorStop(1, c1);
    return gr;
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

  function taillight(g, x, y, w, h, bright) {
    g.save();
    g.shadowColor = '#ff2d20';
    g.shadowBlur = bright ? 16 : 8;
    g.fillStyle = bright ? '#ff5a48' : '#e03428';
    rr(g, x - w / 2, y - h / 2, w, h, 3);
    g.fill();
    g.restore();
  }

  /* ------------------------------------------------------------- vehicles */
  function drawSedan(g, w, h, body, bodyDark) {
    const cx = w / 2;
    shadowEllipse(g, cx, h * 0.93, w * 0.44, h * 0.05);
    /* wheels */
    g.fillStyle = '#15161c';
    rr(g, cx - w * 0.45, h * 0.76, w * 0.11, h * 0.16, 4); g.fill();
    rr(g, cx + w * 0.34, h * 0.76, w * 0.11, h * 0.16, 4); g.fill();
    /* cabin */
    g.fillStyle = bodyDark;
    rr(g, cx - w * 0.28, h * 0.26, w * 0.56, h * 0.28, 10); g.fill();
    g.fillStyle = vGrad(g, 0, h * 0.30, 0, '#31405c', '#141c2e');
    rr(g, cx - w * 0.23, h * 0.30, w * 0.46, h * 0.19, 6); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(cx - w * 0.16, h * 0.46); g.lineTo(cx - w * 0.02, h * 0.33); g.stroke();
    /* body */
    g.fillStyle = vGrad(g, 0, h * 0.44, h * 0.88, body, bodyDark);
    g.beginPath();
    g.moveTo(cx - w * 0.36, h * 0.46);
    g.quadraticCurveTo(cx - w * 0.42, h * 0.46, cx - w * 0.42, h * 0.54);
    g.lineTo(cx - w * 0.42, h * 0.80);
    g.quadraticCurveTo(cx - w * 0.42, h * 0.86, cx - w * 0.36, h * 0.86);
    g.lineTo(cx + w * 0.36, h * 0.86);
    g.quadraticCurveTo(cx + w * 0.42, h * 0.86, cx + w * 0.42, h * 0.80);
    g.lineTo(cx + w * 0.42, h * 0.54);
    g.quadraticCurveTo(cx + w * 0.42, h * 0.46, cx + w * 0.36, h * 0.46);
    g.closePath(); g.fill();
    /* bumper + plate */
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.fillRect(cx - w * 0.40, h * 0.74, w * 0.80, h * 0.07);
    g.fillStyle = '#d8d8de';
    g.fillRect(cx - w * 0.07, h * 0.75, w * 0.14, h * 0.05);
    /* lights */
    taillight(g, cx - w * 0.30, h * 0.56, w * 0.13, h * 0.09);
    taillight(g, cx + w * 0.30, h * 0.56, w * 0.13, h * 0.09);
  }

  function drawSport(g, w, h, body, bodyDark) {
    const cx = w / 2;
    shadowEllipse(g, cx, h * 0.93, w * 0.46, h * 0.05);
    g.fillStyle = '#15161c';
    rr(g, cx - w * 0.47, h * 0.74, w * 0.12, h * 0.18, 4); g.fill();
    rr(g, cx + w * 0.35, h * 0.74, w * 0.12, h * 0.18, 4); g.fill();
    /* spoiler */
    g.fillStyle = bodyDark;
    g.fillRect(cx - w * 0.30, h * 0.34, w * 0.06, h * 0.16);
    g.fillRect(cx + w * 0.24, h * 0.34, w * 0.06, h * 0.16);
    g.fillStyle = '#1c1e26';
    rr(g, cx - w * 0.40, h * 0.28, w * 0.80, h * 0.08, 4); g.fill();
    /* cabin */
    g.fillStyle = bodyDark;
    rr(g, cx - w * 0.24, h * 0.40, w * 0.48, h * 0.20, 8); g.fill();
    g.fillStyle = vGrad(g, 0, h * 0.42, 0, '#2c3a55', '#10182a');
    rr(g, cx - w * 0.19, h * 0.43, w * 0.38, h * 0.13, 5); g.fill();
    /* body */
    g.fillStyle = vGrad(g, 0, h * 0.52, h * 0.88, body, bodyDark);
    g.beginPath();
    g.moveTo(cx - w * 0.34, h * 0.54);
    g.quadraticCurveTo(cx - w * 0.46, h * 0.58, cx - w * 0.46, h * 0.70);
    g.lineTo(cx - w * 0.44, h * 0.84);
    g.quadraticCurveTo(cx - w * 0.44, h * 0.88, cx - w * 0.38, h * 0.88);
    g.lineTo(cx + w * 0.38, h * 0.88);
    g.quadraticCurveTo(cx + w * 0.44, h * 0.88, cx + w * 0.44, h * 0.84);
    g.lineTo(cx + w * 0.46, h * 0.70);
    g.quadraticCurveTo(cx + w * 0.46, h * 0.58, cx + w * 0.34, h * 0.54);
    g.closePath(); g.fill();
    /* light bar */
    g.save();
    g.shadowColor = '#ff2d20'; g.shadowBlur = 10;
    g.fillStyle = '#e03428';
    rr(g, cx - w * 0.32, h * 0.62, w * 0.64, h * 0.05, 3); g.fill();
    g.restore();
    /* exhausts */
    g.fillStyle = '#0c0d12';
    g.beginPath(); g.arc(cx - w * 0.12, h * 0.86, w * 0.03, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(cx + w * 0.12, h * 0.86, w * 0.03, 0, Math.PI * 2); g.fill();
  }

  function drawVan(g, w, h, body, bodyDark) {
    const cx = w / 2;
    shadowEllipse(g, cx, h * 0.93, w * 0.44, h * 0.05);
    g.fillStyle = '#15161c';
    rr(g, cx - w * 0.44, h * 0.78, w * 0.11, h * 0.14, 4); g.fill();
    rr(g, cx + w * 0.33, h * 0.78, w * 0.11, h * 0.14, 4); g.fill();
    /* box */
    g.fillStyle = vGrad(g, 0, h * 0.16, h * 0.88, body, bodyDark);
    rr(g, cx - w * 0.40, h * 0.16, w * 0.80, h * 0.72, 10); g.fill();
    /* window */
    g.fillStyle = vGrad(g, 0, h * 0.22, 0, '#31405c', '#141c2e');
    rr(g, cx - w * 0.30, h * 0.22, w * 0.60, h * 0.24, 6); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(cx - w * 0.20, h * 0.42); g.lineTo(cx - w * 0.04, h * 0.26); g.stroke();
    /* door split + handle */
    g.strokeStyle = 'rgba(0,0,0,0.30)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(cx, h * 0.48); g.lineTo(cx, h * 0.86); g.stroke();
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.fillRect(cx - w * 0.38, h * 0.78, w * 0.76, h * 0.06);
    /* lights */
    taillight(g, cx - w * 0.32, h * 0.66, w * 0.09, h * 0.14);
    taillight(g, cx + w * 0.32, h * 0.66, w * 0.09, h * 0.14);
  }

  function drawTruck(g, w, h, body, bodyDark) {
    const cx = w / 2;
    shadowEllipse(g, cx, h * 0.94, w * 0.47, h * 0.05);
    g.fillStyle = '#15161c';
    rr(g, cx - w * 0.46, h * 0.80, w * 0.13, h * 0.14, 4); g.fill();
    rr(g, cx + w * 0.33, h * 0.80, w * 0.13, h * 0.14, 4); g.fill();
    /* cargo box */
    g.fillStyle = vGrad(g, 0, h * 0.10, h * 0.82, body, bodyDark);
    rr(g, cx - w * 0.44, h * 0.10, w * 0.88, h * 0.72, 6); g.fill();
    /* ribs */
    g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 4;
    for (let i = 1; i <= 3; i++) {
      const y = h * (0.10 + 0.18 * i);
      g.beginPath(); g.moveTo(cx - w * 0.42, y); g.lineTo(cx + w * 0.42, y); g.stroke();
    }
    /* door split + hinges */
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(cx, h * 0.12); g.lineTo(cx, h * 0.80); g.stroke();
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (let i = 0; i < 3; i++) {
      g.fillRect(cx - w * 0.03, h * (0.22 + 0.22 * i), w * 0.06, h * 0.03);
      g.fillRect(cx - w * 0.03 + (i % 2 ? -w * 0.40 : w * 0.34), h * (0.22 + 0.22 * i), w * 0.06, h * 0.03);
    }
    /* marker lights */
    g.fillStyle = '#ffb02e';
    for (let i = -1; i <= 1; i++) {
      g.beginPath(); g.arc(cx + i * w * 0.22, h * 0.13, 4, 0, Math.PI * 2); g.fill();
    }
    /* bumper + mudflaps */
    g.fillStyle = '#22242e';
    g.fillRect(cx - w * 0.46, h * 0.82, w * 0.92, h * 0.07);
    g.fillStyle = '#101116';
    g.fillRect(cx - w * 0.44, h * 0.88, w * 0.12, h * 0.06);
    g.fillRect(cx + w * 0.32, h * 0.88, w * 0.12, h * 0.06);
    taillight(g, cx - w * 0.36, h * 0.76, w * 0.08, h * 0.08);
    taillight(g, cx + w * 0.36, h * 0.76, w * 0.08, h * 0.08);
  }

  const CAR_DRAW = { sedan: drawSedan, sport: drawSport, van: drawVan, truck: drawTruck };

  function carCanvas(type, colorIdx) {
    const key = type + colorIdx;
    const cache = carCanvas._cache || (carCanvas._cache = {});
    if (cache[key]) return cache[key];
    const w = 240, h = 170;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    const cols = CAR_COLORS[colorIdx % CAR_COLORS.length];
    CAR_DRAW[type](g, w, h, cols[0], cols[1]);
    cache[key] = c;
    return c;
  }

  /* ----------------------------------------------------------- player car */
  function drawPlayer(g, w, h, braking) {
    const cx = w / 2;
    const body = '#ff5a30', bodyDark = '#b52a10';
    shadowEllipse(g, cx, h * 0.93, w * 0.47, h * 0.055, 0.4);
    /* wheels */
    g.fillStyle = '#121319';
    rr(g, cx - w * 0.48, h * 0.70, w * 0.14, h * 0.22, 5); g.fill();
    rr(g, cx + w * 0.34, h * 0.70, w * 0.14, h * 0.22, 5); g.fill();
    g.fillStyle = '#3a3d4a';
    g.beginPath(); g.arc(cx - w * 0.41, h * 0.81, w * 0.035, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(cx + w * 0.41, h * 0.81, w * 0.035, 0, Math.PI * 2); g.fill();
    /* big spoiler */
    g.fillStyle = '#1c1e26';
    g.fillRect(cx - w * 0.30, h * 0.30, w * 0.07, h * 0.20);
    g.fillRect(cx + w * 0.23, h * 0.30, w * 0.07, h * 0.20);
    rr(g, cx - w * 0.44, h * 0.22, w * 0.88, h * 0.10, 5); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.14)';
    g.fillRect(cx - w * 0.44, h * 0.22, w * 0.88, h * 0.025);
    /* cabin + helmet */
    g.fillStyle = bodyDark;
    rr(g, cx - w * 0.26, h * 0.40, w * 0.52, h * 0.22, 9); g.fill();
    g.fillStyle = vGrad(g, 0, h * 0.43, 0, '#2c3a55', '#10182a');
    rr(g, cx - w * 0.21, h * 0.43, w * 0.42, h * 0.15, 6); g.fill();
    g.fillStyle = '#f2f2f4';
    g.beginPath(); g.arc(cx, h * 0.505, w * 0.055, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#20242e';
    g.fillRect(cx - w * 0.05, h * 0.49, w * 0.10, h * 0.025);
    /* body */
    g.fillStyle = vGrad(g, 0, h * 0.52, h * 0.90, body, bodyDark);
    g.beginPath();
    g.moveTo(cx - w * 0.36, h * 0.54);
    g.quadraticCurveTo(cx - w * 0.48, h * 0.58, cx - w * 0.48, h * 0.70);
    g.lineTo(cx - w * 0.46, h * 0.86);
    g.quadraticCurveTo(cx - w * 0.46, h * 0.90, cx - w * 0.40, h * 0.90);
    g.lineTo(cx + w * 0.40, h * 0.90);
    g.quadraticCurveTo(cx + w * 0.46, h * 0.90, cx + w * 0.46, h * 0.86);
    g.lineTo(cx + w * 0.48, h * 0.70);
    g.quadraticCurveTo(cx + w * 0.48, h * 0.58, cx + w * 0.36, h * 0.54);
    g.closePath(); g.fill();
    /* racing stripe */
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(cx - w * 0.045, h * 0.54, w * 0.09, h * 0.36);
    /* diffuser */
    g.fillStyle = '#14151b';
    g.fillRect(cx - w * 0.40, h * 0.845, w * 0.80, h * 0.055);
    g.fillStyle = '#2c2f3a';
    for (let i = -2; i <= 2; i++) g.fillRect(cx + i * w * 0.14 - 2, h * 0.845, 4, h * 0.055);
    /* taillights */
    if (braking) {
      g.save();
      g.shadowColor = '#ff2d20'; g.shadowBlur = 22;
      g.fillStyle = '#ff4433';
      rr(g, cx - w * 0.36, h * 0.60, w * 0.24, h * 0.06, 3); g.fill();
      rr(g, cx + w * 0.12, h * 0.60, w * 0.24, h * 0.06, 3); g.fill();
      g.restore();
    } else {
      g.save();
      g.shadowColor = '#ff2d20'; g.shadowBlur = 8;
      g.fillStyle = '#d92c20';
      rr(g, cx - w * 0.36, h * 0.60, w * 0.24, h * 0.055, 3); g.fill();
      rr(g, cx + w * 0.12, h * 0.60, w * 0.24, h * 0.055, 3); g.fill();
      g.restore();
    }
  }

  function playerCanvas(braking) {
    const cache = playerCanvas._cache || (playerCanvas._cache = {});
    if (cache[braking]) return cache[braking];
    const w = 280, h = 190;
    const c = makeCanvas(w, h);
    drawPlayer(c.getContext('2d'), w, h, !!braking);
    cache[braking] = c;
    return c;
  }

  /* --------------------------------------------------------------- nature */
  function palmCanvas(tall) {
    const key = 'palm' + (tall ? 'T' : '');
    const cache = palmCanvas._cache || (palmCanvas._cache = {});
    if (cache[key]) return cache[key];
    const w = 240, h = tall ? 520 : 460;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    const cx = w / 2, topY = h * (tall ? 0.22 : 0.26);
    shadowEllipse(g, cx, h * 0.97, w * 0.20, h * 0.025, 0.3);
    /* trunk */
    g.fillStyle = vGrad(g, 0, topY, h, '#96754e', '#6e5238');
    g.beginPath();
    g.moveTo(cx - 16, h);
    g.bezierCurveTo(cx - 10, h * 0.6, cx - 2, h * 0.4, cx + 6, topY);
    g.lineTo(cx + 22, topY);
    g.bezierCurveTo(cx + 16, h * 0.4, cx + 12, h * 0.6, cx + 16, h);
    g.closePath(); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 3;
    for (let i = 1; i < 6; i++) {
      const y = topY + (h - topY) * (i / 6);
      g.beginPath(); g.moveTo(cx - 12 + i, y); g.quadraticCurveTo(cx, y + 6, cx + 13 - i, y); g.stroke();
    }
    /* fronds */
    const tx = cx + 14, ty = topY + 4;
    const fronds = 7;
    for (let i = 0; i < fronds; i++) {
      const a = -Math.PI * 0.95 + (Math.PI * 0.9) * (i / (fronds - 1));
      const len = w * (0.42 + 0.10 * ((i * 37) % 3) / 2);
      const ex = tx + Math.cos(a) * len;
      const ey = ty + Math.sin(a) * len * 0.55 + len * 0.28;
      const mx = tx + Math.cos(a) * len * 0.55;
      const my = ty + Math.sin(a) * len * 0.4 - 14;
      g.fillStyle = i % 2 ? '#2f9e4f' : '#268443';
      g.beginPath();
      g.moveTo(tx, ty);
      g.quadraticCurveTo(mx, my, ex, ey);
      g.quadraticCurveTo(mx, my + 16, tx, ty + 8);
      g.closePath(); g.fill();
    }
    /* coconuts */
    g.fillStyle = '#5d4327';
    g.beginPath(); g.arc(tx - 8, ty + 10, 7, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(tx + 6, ty + 12, 7, 0, Math.PI * 2); g.fill();
    cache[key] = c;
    return c;
  }

  function pineCanvas() {
    const cache = pineCanvas._cache || (pineCanvas._cache = {});
    if (cache.pine) return cache.pine;
    const w = 180, h = 400;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    const cx = w / 2;
    shadowEllipse(g, cx, h * 0.97, w * 0.22, h * 0.025, 0.3);
    g.fillStyle = '#6e5238';
    g.fillRect(cx - 9, h * 0.78, 18, h * 0.2);
    const layers = 4;
    for (let i = 0; i < layers; i++) {
      const yTop = h * (0.06 + 0.18 * i);
      const yBot = h * (0.34 + 0.16 * i);
      const half = w * (0.20 + 0.09 * i);
      g.fillStyle = i % 2 ? '#2c6e49' : '#245c3d';
      g.beginPath();
      g.moveTo(cx, yTop);
      g.lineTo(cx + half, yBot);
      g.lineTo(cx - half, yBot);
      g.closePath(); g.fill();
    }
    cache.pine = c;
    return c;
  }

  function bushCanvas() {
    const cache = bushCanvas._cache || (bushCanvas._cache = {});
    if (cache.bush) return cache.bush;
    const w = 220, h = 150;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    shadowEllipse(g, w / 2, h * 0.94, w * 0.40, h * 0.05, 0.28);
    const blobs = [[0.28, 0.62, 0.24], [0.5, 0.46, 0.30], [0.72, 0.64, 0.22], [0.4, 0.7, 0.2], [0.62, 0.72, 0.18]];
    g.fillStyle = '#2f7a3d';
    blobs.forEach(b => { g.beginPath(); g.arc(b[0] * w, b[1] * h, b[2] * w, 0, Math.PI * 2); g.fill(); });
    g.fillStyle = '#3f9a4e';
    [[0.44, 0.42, 0.14], [0.6, 0.5, 0.12], [0.34, 0.56, 0.10]].forEach(b => {
      g.beginPath(); g.arc(b[0] * w, b[1] * h, b[2] * w, 0, Math.PI * 2); g.fill();
    });
    cache.bush = c;
    return c;
  }

  function cactusCanvas(small) {
    const key = 'cactus' + (small ? 'S' : '');
    const cache = cactusCanvas._cache || (cactusCanvas._cache = {});
    if (cache[key]) return cache[key];
    const w = small ? 150 : 200, h = small ? 300 : 440;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    const cx = w / 2;
    shadowEllipse(g, cx, h * 0.97, w * 0.24, h * 0.025, 0.3);
    const green = vGrad(g, 0, 0, h, '#48b058', '#2c7a38');
    g.fillStyle = green;
    /* trunk */
    rr(g, cx - w * 0.13, h * 0.10, w * 0.26, h * 0.88, w * 0.13); g.fill();
    if (!small) {
      /* left arm */
      rr(g, cx - w * 0.42, h * 0.42, w * 0.32, w * 0.20, w * 0.10); g.fill();
      rr(g, cx - w * 0.42, h * 0.24, w * 0.20, h * 0.30, w * 0.10); g.fill();
      /* right arm */
      rr(g, cx + w * 0.10, h * 0.30, w * 0.32, w * 0.20, w * 0.10); g.fill();
      rr(g, cx + w * 0.22, h * 0.14, w * 0.20, h * 0.30, w * 0.10); g.fill();
      /* flower */
      g.fillStyle = '#ff7eb0';
      g.beginPath(); g.arc(cx, h * 0.09, w * 0.07, 0, Math.PI * 2); g.fill();
    } else {
      rr(g, cx + w * 0.10, h * 0.34, w * 0.28, w * 0.18, w * 0.09); g.fill();
      rr(g, cx + w * 0.20, h * 0.20, w * 0.18, h * 0.26, w * 0.09); g.fill();
    }
    /* highlight */
    g.fillStyle = 'rgba(255,255,255,0.16)';
    rr(g, cx - w * 0.08, h * 0.14, w * 0.05, h * 0.80, w * 0.025); g.fill();
    cache[key] = c;
    return c;
  }

  function rockCanvas(small, seed) {
    const key = 'rock' + (small ? 'S' : '') + seed;
    const cache = rockCanvas._cache || (rockCanvas._cache = {});
    if (cache[key]) return cache[key];
    const w = small ? 180 : 280, h = small ? 130 : 200;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    const rng = U.seeded(seed || 7);
    shadowEllipse(g, w / 2, h * 0.94, w * 0.42, h * 0.05, 0.3);
    const pts = [];
    const n = 9;
    for (let i = 0; i <= n; i++) {
      const a = Math.PI + (Math.PI * i) / n;
      const r = 0.42 + rng() * 0.10;
      pts.push([w / 2 + Math.cos(a) * w * r, h * 0.92 + Math.sin(a) * h * r * 1.7]);
    }
    g.fillStyle = '#9a8f85';
    g.beginPath();
    g.moveTo(0, h * 0.92);
    pts.forEach(p => g.lineTo(p[0], p[1]));
    g.lineTo(w, h * 0.92);
    g.closePath(); g.fill();
    /* shadow facet */
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.beginPath();
    g.moveTo(w / 2, h * 0.92);
    for (let i = Math.floor(n / 2); i <= n; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath(); g.fill();
    /* highlight edge */
    g.strokeStyle = 'rgba(255,255,255,0.30)'; g.lineWidth = 4;
    g.beginPath();
    for (let i = 1; i <= Math.floor(n / 2); i++) {
      if (i === 1) g.moveTo(pts[i][0], pts[i][1]); else g.lineTo(pts[i][0], pts[i][1]);
    }
    g.stroke();
    cache[key] = c;
    return c;
  }

  /* ---------------------------------------------------------------- city */
  function streetlightCanvas() {
    const cache = streetlightCanvas._cache || (streetlightCanvas._cache = {});
    if (cache.light) return cache.light;
    const w = 170, h = 540;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    shadowEllipse(g, 40, h * 0.98, 26, 7, 0.3);
    /* pole */
    g.fillStyle = '#2a2e3a';
    g.fillRect(32, h * 0.08, 15, h * 0.90);
    /* arm */
    g.strokeStyle = '#2a2e3a'; g.lineWidth = 13; g.lineCap = 'round';
    g.beginPath();
    g.moveTo(40, h * 0.10);
    g.quadraticCurveTo(60, h * 0.045, 118, h * 0.075);
    g.stroke();
    /* lamp + glow */
    const lx = 118, ly = h * 0.085;
    const glow = g.createRadialGradient(lx, ly + 8, 4, lx, ly + 8, 74);
    glow.addColorStop(0, 'rgba(255,224,150,0.55)');
    glow.addColorStop(1, 'rgba(255,224,150,0)');
    g.fillStyle = glow;
    g.beginPath(); g.arc(lx, ly + 8, 74, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1c1f29';
    rr(g, lx - 26, ly - 8, 52, 16, 7); g.fill();
    g.fillStyle = '#ffe9b0';
    rr(g, lx - 18, ly + 2, 36, 8, 4); g.fill();
    cache.light = c;
    return c;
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
  function weedCanvas() {
    if (weedCanvas._cache) return weedCanvas._cache;
    const c = makeCanvas(96, 96);
    const g = c.getContext('2d');
    g.translate(48, 48);
    const grad = g.createRadialGradient(-8, -10, 4, 0, 0, 44);
    grad.addColorStop(0, '#c9a06a');
    grad.addColorStop(0.6, '#a67c48');
    grad.addColorStop(1, '#6e4a26');
    g.fillStyle = grad;
    g.beginPath(); g.arc(0, 0, 42, 0, Math.PI * 2); g.fill();
    /* tangled strands */
    for (let i = 0; i < 16; i++) {
      g.strokeStyle = i % 3 ? '#5d3d1e' : '#7a5427';
      g.lineWidth = 2 + (i % 3);
      g.globalAlpha = 0.55 + (i % 4) * 0.12;
      const a0 = i * 2.39996; /* golden-angle spread */
      const r0 = 10 + (i * 7.3) % 30;
      g.beginPath();
      g.arc(0, 0, r0, a0, a0 + 1.2 + (i % 5) * 0.5);
      g.stroke();
    }
    /* protruding twigs */
    g.globalAlpha = 1;
    g.strokeStyle = '#4a2f16';
    g.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + 0.4;
      g.beginPath();
      g.moveTo(Math.cos(a) * 30, Math.sin(a) * 30);
      g.lineTo(Math.cos(a + 0.35) * 46, Math.sin(a + 0.35) * 46);
      g.stroke();
    }
    weedCanvas._cache = c;
    return c;
  }

  const PED_SHIRTS = ['#e4572e', '#2e86ab', '#f2a541', '#7fb069', '#b56576'];
  function pedCanvas(frame, colorIdx) {
    const key = frame + ':' + colorIdx;
    const cache = pedCanvas._cache || (pedCanvas._cache = {});
    if (cache[key]) return cache[key];
    const c = makeCanvas(56, 128);
    const g = c.getContext('2d');
    const shirt = PED_SHIRTS[colorIdx % PED_SHIRTS.length];
    const skin = '#e8b48c', pants = '#2b3a55';
    if (frame === 2) {
      /* knocked down: sprawled flat, low on the canvas = on the ground */
      g.fillStyle = shirt;
      rr(g, 12, 96, 30, 16, 7); g.fill();
      g.strokeStyle = pants; g.lineWidth = 8; g.lineCap = 'round';
      g.beginPath(); g.moveTo(40, 100); g.lineTo(52, 90); g.stroke();
      g.beginPath(); g.moveTo(40, 106); g.lineTo(53, 110); g.stroke();
      g.fillStyle = skin;
      g.beginPath(); g.arc(11, 102, 9, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#3d2b1f';
      g.beginPath(); g.arc(11, 99, 9, Math.PI, 0); g.fill();
    } else {
      const step = frame === 0 ? 1 : -1; /* legs apart / crossed */
      g.strokeStyle = pants; g.lineWidth = 9; g.lineCap = 'round';
      g.beginPath(); g.moveTo(28, 78); g.lineTo(28 - 10 * step, 114); g.stroke();
      g.beginPath(); g.moveTo(28, 78); g.lineTo(28 + 10 * step, 114); g.stroke();
      g.fillStyle = '#191919';
      g.fillRect(28 - 10 * step - 6, 111, 12, 7);
      g.fillRect(28 + 10 * step - 6, 111, 12, 7);
      /* torso */
      g.fillStyle = shirt;
      rr(g, 16, 40, 24, 42, 8); g.fill();
      /* arms swing opposite the legs */
      g.strokeStyle = shirt; g.lineWidth = 7; g.lineCap = 'round';
      g.beginPath(); g.moveTo(20, 46); g.lineTo(20 + 8 * step, 74); g.stroke();
      g.beginPath(); g.moveTo(36, 46); g.lineTo(36 - 8 * step, 74); g.stroke();
      /* head + hair */
      g.fillStyle = skin;
      g.beginPath(); g.arc(28, 28, 12, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#3d2b1f';
      g.beginPath(); g.arc(28, 25, 12, Math.PI, 0); g.fill();
    }
    cache[key] = c;
    return c;
  }

  /* ------------------------------------------------------- hazard: clanker bot */
  function botCanvas(frame) {
    const cache = botCanvas._cache || (botCanvas._cache = {});
    if (cache[frame]) return cache[frame];
    const c = makeCanvas(64, 128);
    const g = c.getContext('2d');
    const hull = '#8b96ad', hullDark = '#5d6678', joint = '#39404f';
    const eye = '#35e6e6';
    if (frame === 2) {
      /* wrecked: sprawled on its side, eyes dark, last sparks fading */
      g.fillStyle = hullDark;
      rr(g, 10, 92, 44, 22, 6); g.fill();
      g.fillStyle = hull;
      rr(g, 14, 84, 30, 20, 5); g.fill();
      g.fillStyle = joint;
      rr(g, 40, 96, 16, 8, 3); g.fill();
      g.fillStyle = '#20242c';
      rr(g, 16, 88, 12, 6, 2); g.fill();
      g.strokeStyle = '#ffd23f'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(46, 82); g.lineTo(52, 74); g.stroke();
      g.beginPath(); g.moveTo(50, 88); g.lineTo(58, 84); g.stroke();
    } else {
      const step = frame === 0 ? 1 : -1;
      /* legs + feet */
      g.strokeStyle = joint; g.lineWidth = 8; g.lineCap = 'round';
      g.beginPath(); g.moveTo(26, 84); g.lineTo(26 - 9 * step, 116); g.stroke();
      g.beginPath(); g.moveTo(38, 84); g.lineTo(38 + 9 * step, 116); g.stroke();
      g.fillStyle = hullDark;
      g.fillRect(26 - 9 * step - 6, 112, 13, 7);
      g.fillRect(38 + 9 * step - 6, 112, 13, 7);
      /* torso + chest core */
      g.fillStyle = hull;
      rr(g, 18, 42, 28, 44, 7); g.fill();
      g.fillStyle = hullDark;
      rr(g, 22, 48, 20, 12, 4); g.fill();
      g.fillStyle = eye;
      g.beginPath(); g.arc(32, 66, 5, 0, Math.PI * 2); g.fill();
      /* arms swing opposite the legs */
      g.strokeStyle = hullDark; g.lineWidth = 6; g.lineCap = 'round';
      g.beginPath(); g.moveTo(20, 48); g.lineTo(20 + 7 * step, 78); g.stroke();
      g.beginPath(); g.moveTo(44, 48); g.lineTo(44 - 7 * step, 78); g.stroke();
      /* head + visor + antenna */
      g.fillStyle = hull;
      rr(g, 20, 14, 24, 24, 6); g.fill();
      g.fillStyle = '#20242c';
      rr(g, 24, 22, 16, 8, 3); g.fill();
      g.fillStyle = eye;
      g.fillRect(26, 24, 5, 4);
      g.fillRect(33, 24, 5, 4);
      g.strokeStyle = joint; g.lineWidth = 3;
      g.beginPath(); g.moveTo(32, 14); g.lineTo(32, 6); g.stroke();
      g.fillStyle = '#ff5a48';
      g.beginPath(); g.arc(32, 5, 3, 0, Math.PI * 2); g.fill();
    }
    cache[frame] = c;
    return c;
  }

  function buildTheme(theme) {
    if (themeCache[theme.id]) return themeCache[theme.id];
    const sprites = {
      palm: palmCanvas(false),
      palmTall: palmCanvas(true),
      pine: pineCanvas(),
      bush: bushCanvas(),
      cactus: cactusCanvas(false),
      cactusSmall: cactusCanvas(true),
      rock: rockCanvas(false, 11),
      rockSmall: rockCanvas(true, 23),
      streetlight: streetlightCanvas(),
      neonsign: neonsignCanvas(0),
      cone: coneCanvas(),
      chevronL: chevronCanvas(false),
      chevronR: chevronCanvas(true),
      billboard0: billboardCanvas(0, theme.billboards),
      billboard1: billboardCanvas(1, theme.billboards),
      billboard2: billboardCanvas(2, theme.billboards),
      gantry: gantryCanvas(),
      banner: bannerCanvas(theme.accent),
    };
    if (theme.id === 'coast') { sprites.pine = pineCanvas(); }
    const bg = {
      far: mountainsCanvas(theme.mtnFar, theme.id.length * 977 + 13, 300, !!theme.snow),
      near: mountainsCanvas(theme.mtnNear, theme.id.length * 613 + 29, 220, false),
      skylineFar: theme.skyline ? skylineCanvas('#131a33', 777, 0.16, true) : null,
      skylineNear: theme.skyline ? skylineCanvas('#0c1024', 555, 0.30, false) : null,
      stars: theme.stars ? starsCanvas() : null,
      cloud: theme.clouds ? cloudCanvas(theme.clouds) : null,
    };
    const built = { sprites, bg };
    themeCache[theme.id] = built;
    return built;
  }

  const Sprites = {
    CAR_TYPES, CAR_COLORS,
    carCanvas, playerCanvas, weedCanvas, pedCanvas, botCanvas, buildTheme,
  };

  global.Sprites = Sprites;
  if (typeof module !== 'undefined' && module.exports) module.exports = Sprites;
})(typeof window !== 'undefined' ? window : globalThis);