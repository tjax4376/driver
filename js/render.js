/* DRIVER — render.js
   Canvas renderer: parallax backgrounds, pseudo-3D road, sprites, vehicles,
   player car, HUD gauge, particles, floating text. Pure drawing — all state
   is passed in, so it is smoke-testable with a stub context. */
(function (global) {
  'use strict';

  const U = global.Util;
  const Road = global.Road;

  const LANES = 3;

  function rumbleW(projectedRoadW) { return projectedRoadW / Math.max(6, 2 * LANES); }
  function laneW(projectedRoadW) { return projectedRoadW / Math.max(32, 8 * LANES); }

  function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.lineTo(x4, y4);
    ctx.closePath();
    ctx.fill();
  }

  /* ------------------------------------------------------------- backdrop */
  function background(ctx, W, H, theme, bg, bgOffset) {
    const horizon = H * 0.70;

    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, theme.sky[0]);
    sky.addColorStop(0.55, theme.sky[1]);
    sky.addColorStop(1, theme.sky[2]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, horizon);
    ctx.fillStyle = theme.fog;
    ctx.fillRect(0, horizon - 1, W, H - horizon + 1);

    if (bg.stars) {
      ctx.globalAlpha = 0.95;
      ctx.drawImage(bg.stars, 0, 0, W, H * 0.6);
      ctx.globalAlpha = 1;
    }

    /* sun / moon */
    const sun = theme.sun;
    const scale = Math.min(W, H) / 720;
    const sx = sun.x * W, sy = sun.y * H, sr = Math.max(14, sun.r * scale);
    const glow = ctx.createRadialGradient(sx, sy, sr * 0.4, sx, sy, sr * 4.2);
    glow.addColorStop(0, sun.glow);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(sx, sy, sr * 4.2, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = sun.color;
    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();

    /* clouds */
    if (bg.cloud) {
      const cloudW = W * 0.24;
      const span = W + cloudW;
      const spots = [[0.12, 0.30], [0.42, 0.16], [0.68, 0.42], [0.9, 0.22]];
      ctx.globalAlpha = 0.85;
      for (let i = 0; i < spots.length; i++) {
        let cx = (spots[i][0] * span - bgOffset * 0.35) % span;
        if (cx < 0) cx += span;
        ctx.drawImage(bg.cloud, cx - cloudW, spots[i][1] * H * 0.5, cloudW, cloudW * 0.44);
      }
      ctx.globalAlpha = 1;
    }

    /* mountain / skyline layers */
    const layers = theme.skyline
      ? [[bg.skylineFar, 0.5, 0.68, 0.52], [bg.skylineNear, 0.95, 0.72, 0.46]]
      : [[bg.far, 0.55, 0.66, 0.50], [bg.near, 1.05, 0.70, 0.44]];
    for (let i = 0; i < layers.length; i++) {
      const img = layers[i][0], factor = layers[i][1], anchor = layers[i][2], hFrac = layers[i][3];
      if (!img) continue;
      const lw = Math.max(W, 1200);
      const dh = H * hFrac;
      let off = (bgOffset * factor) % lw;
      if (off < 0) off += lw;
      const y = H * anchor - dh;
      ctx.drawImage(img, -off, y, lw, dh);
      ctx.drawImage(img, -off + lw, y, lw, dh);
    }
  }

  /* ------------------------------------------------------------ road pass */
  function drawBand(ctx, W, x1, y1, w1, x2, y2, w2, color, tint) {
    /* grass */
    ctx.fillStyle = color.grass;
    ctx.fillRect(0, y2, W, y1 - y2);

    /* rumble strips */
    const r1 = rumbleW(w1), r2 = rumbleW(w2);
    ctx.fillStyle = color.rumble;
    polygon(ctx, x1 - w1 - r1, y1, x1 - w1, y1, x2 - w2, y2, x2 - w2 - r2, y2, color.rumble);
    polygon(ctx, x1 + w1 + r1, y1, x1 + w1, y1, x2 + w2, y2, x2 + w2 + r2, y2, color.rumble);

    /* road */
    polygon(ctx, x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2, tint || color.road);

    /* lane markers */
    if (color.lane) {
      const lw1 = laneW(w1), lw2 = laneW(w2);
      const laneSpan1 = (w1 * 2) / LANES, laneSpan2 = (w2 * 2) / LANES;
      let lx1 = x1 - w1 + laneSpan1, lx2 = x2 - w2 + laneSpan2;
      for (let l = 1; l < LANES; l++) {
        polygon(ctx, lx1 - lw1 / 2, y1, lx1 + lw1 / 2, y1, lx2 + lw2 / 2, y2, lx2 - lw2 / 2, y2, color.lane);
        lx1 += laneSpan1; lx2 += laneSpan2;
      }
    }
  }

  function blitSprite(ctx, canvas, scale, anchorX, groundY, worldW, clipY, flip, W, H) {
    const destW = worldW * scale * (W / 2);
    if (destW < 1.5) return;
    const destH = destW * (canvas.height / canvas.width);
    const destX = anchorX - destW / 2;
    const destY = groundY - destH;
    if (destY > H || destX > W || destX + destW < 0) return;
    let clipH = 0;
    if (clipY !== undefined && clipY !== null) clipH = Math.max(0, destY + destH - clipY);
    if (clipH >= destH) return;
    if (flip) {
      ctx.save();
      ctx.translate(anchorX, 0);
      ctx.scale(-1, 1);
      ctx.translate(-anchorX, 0);
    }
    const srcH = canvas.height * (1 - clipH / destH);
    ctx.drawImage(canvas, 0, 0, canvas.width, srcH, destX, destY, destW, destH - clipH);
    if (flip) ctx.restore();
  }

  function road(ctx, W, H, o) {
    /* o: { segments, position, playerX, cameraY, cameraDepth, trackLength,
           theme, spriteSet, carsBySeg, drawDistance, fogDensity } */
    const segments = o.segments;
    const n = segments.length;
    const ROAD_WIDTH = Road.ROAD_WIDTH;
    const SEG = Road.SEGMENT_LENGTH;

    const baseIndex = Math.floor(o.position / SEG) % n;
    const basePercent = (o.position % SEG) / SEG;
    const cameraX = o.playerX * ROAD_WIDTH;

    let x = 0;
    let dx = -(segments[baseIndex].curve * basePercent);
    let maxy = H;

    /* pass 1 — project + paint road bands, near to far */
    for (let nn = 0; nn < o.drawDistance; nn++) {
      const index = (baseIndex + nn) % n;
      const segment = segments[index];
      const looped = index < baseIndex;
      segment.fog = U.expFog(nn / o.drawDistance, o.fogDensity);
      segment.clip = maxy;

      const camZ = o.position - (looped ? o.trackLength : 0);
      U.project(segment.p1, cameraX - x, o.cameraY, camZ, o.cameraDepth, W, H, ROAD_WIDTH);
      U.project(segment.p2, cameraX - x - dx, o.cameraY, camZ, o.cameraDepth, W, H, ROAD_WIDTH);

      x += dx;
      dx += segment.curve;

      if (segment.p1.camera.z <= o.cameraDepth) continue;
      if (segment.p2.screen.y >= segment.p1.screen.y) continue;
      if (segment.p2.screen.y >= maxy) continue;

      drawBand(ctx, W,
        segment.p1.screen.x, segment.p1.screen.y, segment.p1.screen.w,
        segment.p2.screen.x, segment.p2.screen.y, segment.p2.screen.w,
        segment.color, segment.tint);

      if (segment.fog < 1) {
        ctx.globalAlpha = 1 - segment.fog;
        ctx.fillStyle = o.theme.fog;
        ctx.fillRect(0, segment.p2.screen.y, W, segment.p1.screen.y - segment.p2.screen.y);
        ctx.globalAlpha = 1;
      }

      maxy = segment.p2.screen.y;
    }

    /* pass 2 — sprites + traffic, far to near */
    for (let nn = o.drawDistance - 1; nn > 0; nn--) {
      const index = (baseIndex + nn) % n;
      const segment = segments[index];
      if (segment.p1.camera.z <= o.cameraDepth) continue;
      const scale = segment.p1.screen.scale;
      if (scale <= 0) continue;

      const cars = o.carsBySeg.get(index);
      if (cars) {
        for (let ci = 0; ci < cars.length; ci++) {
          const car = cars[ci];
          const meta = Road.CAR_META[car.type];
          const canvas = global.Sprites.carCanvas(car.type, car.colorIdx);
          const percent = (((car.z % SEG) + SEG) % SEG) / SEG;
          const cScale = U.lerp(segment.p1.screen.scale, segment.p2.screen.scale, percent);
          if (cScale <= 0) continue;
          const cx = U.lerp(segment.p1.screen.x, segment.p2.screen.x, percent) +
            cScale * car.offset * ROAD_WIDTH * (W / 2);
          const cy = U.lerp(segment.p1.screen.y, segment.p2.screen.y, percent);
          blitSprite(ctx, canvas, cScale, cx, cy, meta.worldW, segment.clip, false, W, H);
        }
      }

      for (let si = 0; si < segment.sprites.length; si++) {
        const sprite = segment.sprites[si];
        const meta = Road.SPRITE_META[sprite.key];
        const canvas = o.spriteSet.sprites[sprite.key];
        if (!meta || !canvas) continue;
        const sx = segment.p1.screen.x + scale * sprite.offset * ROAD_WIDTH * (W / 2);
        blitSprite(ctx, canvas, scale, sx, segment.p1.screen.y, meta.worldW, segment.clip, sprite.flip, W, H);
      }
    }
  }

  /* ----------------------------------------------------------- player car */
  function player(ctx, W, H, o) {
    /* o: { canvas, lean (-1..1), bounceY, spin (radians) } */
    const destW = Math.min(W * 0.27, H * 0.55);
    const destH = destW * (o.canvas.height / o.canvas.width);
    const cx = W / 2 + o.lean * W * 0.012;
    const bottomY = H - H * 0.045 + o.bounceY;
    ctx.save();
    ctx.translate(cx, bottomY - destH / 2);
    if (o.spin) ctx.rotate(o.spin);
    ctx.drawImage(o.canvas, -destW / 2, -destH / 2, destW, destH);
    ctx.restore();
  }

  /* ----------------------------------------------------------------- HUD */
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
      ctx.globalAlpha = p.kind === 'smoke' ? a * 0.45 : a;
      ctx.fillStyle = p.color;
      if (p.kind === 'spark') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
        ctx.stroke();
      } else {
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

  const Render = {
    background, road, player, gauge, speedLines, vignette, particles, texts,
  };

  global.Render = Render;
  if (typeof module !== 'undefined' && module.exports) module.exports = Render;
})(typeof window !== 'undefined' ? window : globalThis);