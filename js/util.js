/* DRIVER — util.js
   Pure math + projection helpers. No DOM access; node-testable. */
(function (global) {
  'use strict';

  const Util = {
    clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); },
    lerp(a, b, p) { return a + (b - a) * p; },

    /* Road-building easings (a -> b over p in [0,1]) */
    easeIn(a, b, p) { return a + (b - a) * p * p; },
    easeOut(a, b, p) { return a + (b - a) * (1 - (1 - p) * (1 - p)); },
    easeInOut(a, b, p) { return a + (b - a) * ((-Math.cos(p * Math.PI) / 2) + 0.5); },

    randRange(lo, hi) { return lo + Math.random() * (hi - lo); },
    randInt(lo, hi) { return Math.floor(lo + Math.random() * (hi - lo + 1)); },
    randChoice(arr) { return arr[(Math.random() * arr.length) | 0]; },

    /* Exponential fog factor: 1 = clear, 0 = fully fogged */
    expFog(distance, density) { return 1 / Math.pow(Math.E, distance * distance * density); },

    /* Wrap-around increase on [0, max) */
    increase(start, amount, max) {
      let result = start + amount;
      while (result >= max) result -= max;
      while (result < 0) result += max;
      return result;
    },

    /* Signed shortest delta a-b on a ring of size max, result in (-max/2, max/2] */
    ringDelta(a, b, max) {
      let d = a - b;
      if (d > max / 2) d -= max;
      if (d < -max / 2) d += max;
      return d;
    },

    /* Interval overlap test with shrink percent (1 = no shrink) */
    overlap(x1, w1, x2, w2, percent) {
      const half = (percent === undefined ? 1 : percent) / 2;
      const min1 = x1 - w1 * half, max1 = x1 + w1 * half;
      const min2 = x2 - w2 * half, max2 = x2 + w2 * half;
      return !((max1 < min2) || (min1 > max2));
    },

    /* mulberry32 seeded RNG — stable backgrounds/sprites across loads */
    seeded(seed) {
      let a = seed >>> 0;
      return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },

    formatTime(t) { /* m:ss.d */
      if (!isFinite(t) || t < 0) t = 0;
      const m = Math.floor(t / 60);
      const s = t - m * 60;
      return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
    },

    formatClock(t) { /* countdown seconds, e.g. 58.3 */
      return Math.max(0, t).toFixed(1);
    },

    /* Classic pseudo-3D projection of a world point to screen space */
    project(p, cameraX, cameraY, cameraZ, cameraDepth, width, height, roadWidth) {
      p.camera.x = (p.world.x || 0) - cameraX;
      p.camera.y = (p.world.y || 0) - cameraY;
      p.camera.z = (p.world.z || 0) - cameraZ;
      p.screen.scale = cameraDepth / p.camera.z;
      p.screen.x = Math.round(width / 2 + p.screen.scale * p.camera.x * width / 2);
      p.screen.y = Math.round(height / 2 - p.screen.scale * p.camera.y * height / 2);
      p.screen.w = Math.round(p.screen.scale * roadWidth * width / 2);
    },
  };

  global.Util = Util;
  if (typeof module !== 'undefined' && module.exports) module.exports = Util;
})(typeof window !== 'undefined' ? window : globalThis);