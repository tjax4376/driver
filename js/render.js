/* DRIVER — render.js
   HUD overlay drawing: gauge, speed lines, vignette, particles, popups, splats.
   Everything takes the overlay ctx and the game state, which are passed in,
   so it is smoke-testable with a stub context. */
(function (global) {
  const U = global.Util;

  function gauge(ctx, W, H, speedPct, accent, bottomPad) {
    const r = Math.max(44, Math.min(76, W * 0.085, H * 0.15));
    const cx = W - r - 24, cy = H - r - 24 - (bottomPad || 0);
    const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;

    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = '#0b0e18';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, r - 1, 0, Math.PI * 2); ctx.stroke();

    for (let i = 0; i <= 8; i++) {
      const a = a0 + (a1 - a0) * (i / 8);
      const inner = (i % 2) ? r - 11 : r - 15;
      ctx.strokeStyle = (i >= 7) ? '#ff5a48' : 'rgba(255,255,255,0.55)';
      ctx.lineWidth = (i % 2) ? 2 : 3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6));
      ctx.stroke();
    }

    if (speedPct > 0.005) {
      ctx.strokeStyle = speedPct > 0.85 ? '#ff5a48' : (speedPct > 0.6 ? '#ffcf3f' : accent);
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, r - 20, a0, a0 + (a1 - a0) * U.clamp(speedPct, 0, 1));
      ctx.stroke();
    }

    const na = a0 + (a1 - a0) * U.clamp(speedPct, 0, 1);
    ctx.strokeStyle = '#f2f2f4';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(na) * (r - 24), cy + Math.sin(na) * (r - 24));
    ctx.stroke();
    ctx.fillStyle = '#f2f2f4';
    ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();

    const kmh = Math.round(U.clamp(speedPct, 0, 1) * 296);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f2f2f4';
    ctx.font = '900 ' + Math.round(r * 0.36) + 'px system-ui, sans-serif';
    ctx.fillText(String(kmh), cx, cy + r * 0.40);
    ctx.font = '700 ' + Math.round(r * 0.17) + 'px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText('km/h', cx, cy + r * 0.66);
    ctx.restore();
  }

  const _lineAngles = (function () {
    const rng = U.seeded(90210);
    const arr = [];
    for (let i = 0; i < 26; i++) arr.push(rng() * Math.PI * 2);
    return arr;
  })();

  function speedLines(ctx, W, H, intensity, time) {
    if (intensity <= 0.01) return;
    const cx = W / 2, cy = H * 0.52;
    const maxR = Math.hypot(W, H) * 0.55;
    ctx.save();
    ctx.lineWidth = 2;
    for (let i = 0; i < _lineAngles.length; i++) {
      const a = _lineAngles[i];
      const cycle = (i / _lineAngles.length + time * (0.5 + intensity)) % 1;
      const r0 = maxR * (0.35 + cycle * 0.62);
      const len = maxR * 0.16 * intensity;
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.20 * intensity * (1 - Math.abs(cycle - 0.5) * 1.2)) + ')';
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len));
      ctx.stroke();
    }
    ctx.restore();
  }

  let _vigCache = null, _vigW = 0, _vigH = 0;
  function vignette(ctx, W, H) {
    if (!_vigCache || _vigW !== W || _vigH !== H) {
      _vigCache = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.hypot(W, H) * 0.62);
      _vigCache.addColorStop(0, 'rgba(0,0,0,0)');
      _vigCache.addColorStop(1, 'rgba(0,0,0,0.42)');
      _vigW = W; _vigH = H;
    }
    ctx.fillStyle = _vigCache;
    ctx.fillRect(0, 0, W, H);
  }

  function particles(ctx, list) {
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const a = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      if (p.kind === 'spark') {
        ctx.globalAlpha = a;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
        ctx.stroke();
      } else if (p.kind === 'dust') {
        /* soft growing puff that fades out */
        ctx.globalAlpha = a * 0.38;
        const s = p.size * (1 + (1 - a) * 2.0);
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'chunk') {
        ctx.globalAlpha = a;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot || 0);
        ctx.fillRect(-p.size, -p.size * 0.7, p.size * 2, p.size * 1.4);
        ctx.restore();
      } else {
        ctx.globalAlpha = p.kind === 'smoke' ? a * 0.45 : a;
        const s = p.kind === 'smoke' ? p.size * (2.2 - a * 1.2) : p.size;
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function texts(ctx, list) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      ctx.globalAlpha = Math.min(1, t.life * 2.5);
      ctx.font = '900 ' + t.size + 'px system-ui, sans-serif';
      ctx.lineWidth = Math.max(3, t.size * 0.14);
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.restore();
  }

  /* -------------------------------------------------------------- cockpit */
  function splats(ctx, list, W, H) {
    if (!list || !list.length) return;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const fadeStart = s.life * 0.55;
      const a = s.age < fadeStart ? 1 :
        Math.max(0, 1 - (s.age - fadeStart) / (s.life - fadeStart));
      if (a <= 0) continue;
      ctx.save();
      ctx.globalAlpha = 0.85 * a;
      ctx.fillStyle = '#c1121f';
      ctx.beginPath();
      for (let b = 0; b < s.blobs.length; b++) {
        const bl = s.blobs[b];
        const bx = s.x + bl.dx * s.scale, by = s.y + bl.dy * s.scale, br = bl.r * s.scale;
        ctx.moveTo(bx + br, by);
        ctx.arc(bx, by, br, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.strokeStyle = '#c1121f';
      ctx.lineCap = 'round';
      const grow = Math.min(1, s.age * 1.6);
      for (let d = 0; d < s.drips.length; d++) {
        const dr = s.drips[d];
        ctx.lineWidth = dr.w * s.scale;
        ctx.beginPath();
        ctx.moveTo(s.x + dr.dx * s.scale, s.y + dr.dy * s.scale);
        ctx.lineTo(s.x + dr.dx * s.scale, s.y + (dr.dy + dr.len * grow) * s.scale);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /* --- minimap: top-down track outline with live car dots --- */
  function minimap(ctx, W, H, game) {
    const mini = game.track && game.track.mini;
    if (!mini) return;
    const size = Math.round(U.clamp(Math.min(W, H) * 0.24, 108, 176));
    const pad = 12;
    const x0 = 14, y0 = 92;
    const iw = size - pad * 2;
    ctx.save();
    ctx.fillStyle = 'rgba(8, 10, 16, 0.5)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x0, y0, size, size, 10);
    ctx.fill();
    ctx.stroke();
    const pts = mini.pts;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const x = x0 + pad + pts[i][0] * iw;
      const y = y0 + pad + pts[i][1] * iw;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
    /* start/finish tick */
    const s0 = pts[0];
    ctx.strokeStyle = '#f2f2f4';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0 + pad + s0[0] * iw - 5, y0 + pad + s0[1] * iw);
    ctx.lineTo(x0 + pad + s0[0] * iw + 5, y0 + pad + s0[1] * iw);
    ctx.stroke();
    /* rivals, then the player on top */
    for (const car of game.cars) {
      const wp = game.worldPos(car.z, car.offset);
      const uv = mini.toMini(wp[0], wp[1]);
      ctx.fillStyle = car.colors[0];
      ctx.beginPath();
      ctx.arc(x0 + pad + uv[0] * iw, y0 + pad + uv[1] * iw, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    const pw = game.worldPos(game.position, game.playerX);
    const pu = mini.toMini(pw[0], pw[1]);
    ctx.fillStyle = game.theme.accent;
    ctx.beginPath();
    ctx.arc(x0 + pad + pu[0] * iw, y0 + pad + pu[1] * iw, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  const Render = { gauge, speedLines, vignette, particles, texts, splats, minimap };

  global.Render = Render;
  if (typeof module !== 'undefined' && module.exports) module.exports = Render;
})(typeof window !== 'undefined' ? window : globalThis);
