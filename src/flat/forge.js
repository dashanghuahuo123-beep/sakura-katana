// Small forge for pixel sprites. A model stores for every art pixel its material and which way it faces, and is lit again in every
// frame from a few hand-picked colours. So light can wander over the steel while the pixels stay crisp.
const pack = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const R = (s) => s.split(' ').map((c) => pack('#' + c));
export const RAMP = { // dark to light, the hue shifts on the way
  steel: R('1d1830 3a3154 5f5680 8f86ad bdb4d3 e4dcef fffafd'), rose: R('6b2b52 a8487a e0749f ffa6c0 ffd0dc fff1f4 ffffff'),
  petal: R('8a2c5c c04a7e e87aa4 ff9fbe ffc3d5 ffe2ea ffffff'), gold: R('2e1520 5e2c25 96522a cc8433 f0b84d ffe08a fff8d6'),
  silk: R('140a1c 26102e 401a45 62285c 8a3a73 b3528a d97aa6'), skin: R('4a3548 7d6070 b39a9c dccabd f5ead8 fffaf0 ffffff'), bark: R('1c1019 33191f 532a2a 774239 9c614e c28a6c dcae8c'),
  basalt: R('0d0a11 18141e 27212e 3a313f 534753 74656b 9c8b86'), iron: R('1a1519 30272d 4f4348 77686a a39290 cfc0b5 f7ebdc'), leather: R('16070b 2b0d12 48161a 6d2420 93392a b8583a d98356'),
  magma: R('3a0710 7a1212 c62d12 f55f16 ff9a2a ffd45e fff6c8'),
  silver: R('10182e 222f52 40547f 6b84ad 9fb8d6 d2e4f2 ffffff'), ice: R('0b1f4a 12407f 1a70b5 2fa6d9 6ad6ee b4f3f8 f4ffff'), navy: R('070a1c 0e1433 18224f 263672 3b5299 5a7abf 86a8e0'),
  moon: R('0a3a6b 1273a8 1fb2d6 5fe3ec a9f8f4 e2fffb ffffff'),
};
const LIT = new Set(['magma', 'moon']), SHINY = new Set(['steel', 'rose', 'gold', 'iron', 'silver', 'ice', 'basalt']);
const names = Object.keys(RAMP);

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
export const hash = (x, y = 0) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}

function blur(src, w, h, r) { // three box passes come close to a round blur
  let a = src, b = new Float32Array(w * h);
  for (let n = 0; n < 3; n++) for (const [len, other, s, o] of [[w, h, 1, w], [h, w, w, 1]]) {
    for (let j = 0; j < other; j++) { let sum = 0; const at = (i) => (i < 0 || i >= len ? 0 : a[j * o + i * s]); for (let i = -r; i <= r; i++) sum += at(i); for (let i = 0; i < len; i++) { b[j * o + i * s] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r); } }
    [a, b] = [b, a === src ? new Float32Array(w * h) : a];
  }
  return a;
}
const sheet = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

export class Model {
  // x from -left to right, y from -down to up; the middle of the guard is 0,0 and up is up
  constructor(left, right, up, down) {
    const w = (this.w = left + right + 1), h = (this.h = up + down + 1);
    this.left = left; this.up = up; this.right = right; this.down = down;
    this.mat = new Uint8Array(w * h); this.nx = new Float32Array(w * h); this.ny = new Float32Array(w * h); this.b = new Float32Array(w * h); this.part = new Uint8Array(w * h);
    this.now = 0;
  }
  next() { this.now++; return this; } // a new part gets a dark line against the ones behind it
  set(x, y, m, nx = 0, ny = 0, b = 0) {
    const i = Math.round(x) + this.left, j = this.up - Math.round(y);
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return;
    const k = j * this.w + i;
    this.mat[k] = names.indexOf(m) + 1; this.nx[k] = nx; this.ny[k] = ny; this.b[k] = b; this.part[k] = this.now;
  }
  each(x0, x1, y0, y1, fn) { for (let y = Math.floor(y0); y <= y1; y++) for (let x = Math.floor(x0); x <= x1; x++) { const p = fn(x, y); if (p) this.set(x, y, ...p); } return this; }

  // a plate with slanted rims, or a cut gem when `bevel` is large: every side of the outline becomes a facet
  plate(pts, bevel, m, { flat = 0, tilt = 0.8, ridge = 0.2, b = null, body = null } = {}) {
    let area = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; });
    const turn = area > 0 ? 1 : -1;
    const sides = pts.map((p, i) => { const q = pts[(i + 1) % pts.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return { p, q, l, tx: (q[0] - p[0]) / l, ty: (q[1] - p[1]) / l, nx: ((q[1] - p[1]) / l) * turn, ny: (-(q[0] - p[0]) / l) * turn }; });
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return this.each(Math.min(...xs) - 1, Math.max(...xs) + 1, Math.min(...ys) - 1, Math.max(...ys) + 1, (x, y) => {
      let inside = false;
      for (const { p, q } of sides) if (p[1] > y !== q[1] > y && x < ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]) + p[0]) inside = !inside;
      if (!inside) return null;
      let d = 1e9, d2 = 1e9, s = null;
      for (const e of sides) { const a = clamp((x - e.p[0]) * e.tx + (y - e.p[1]) * e.ty, 0, e.l), v = Math.hypot(x - e.p[0] - e.tx * a, y - e.p[1] - e.ty * a); if (v < d - 1e-6) { if (!s || s.nx * e.nx + s.ny * e.ny < 0.96) d2 = d; d = v; s = e; } else if (v < d2 && s.nx * e.nx + s.ny * e.ny < 0.96) d2 = v; }
      if (body) return body(x, y, d, s);
      const extra = b ? b(x, y, d) : 0;
      if (d > bevel) return [m, 0, 0, flat + extra];
      return [m, s.nx * tilt, s.ny * tilt, (d2 - d < 0.9 && d > 1.2 ? ridge : 0) + extra];
    });
  }
  ball(cx, cy, r, m, b = 0) { return this.each(cx - r, cx + r, cy - r, cy + r, (x, y) => { const u = (x - cx) / r, v = (y - cy) / r; return u * u + v * v > 1.02 ? null : [m, u * 0.9, v * 0.9, b]; }); }

  // done shaping: outlines, glow, shadow
  finish({ halo = 7, tint = '#ffffff', near: reachOut = 2, power = 0.55 } = {}) {
    const { w, h, mat, part } = this, edge = (this.edge = new Uint8Array(w * h)), lit = new Float32Array(w * h), solid = new Float32Array(w * h);
    this.list = [];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i, near = [i ? k - 1 : -1, i < w - 1 ? k + 1 : -1, j ? k - w : -1, j < h - 1 ? k + w : -1].filter((n) => n >= 0);
      if (!mat[k]) { const n = near.find((q) => mat[q]); if (n !== undefined) { edge[k] = mat[n]; this.list.push(k); solid[k] = 1; } continue; }
      solid[k] = 1; this.list.push(k);
      if (LIT.has(names[mat[k] - 1])) lit[k] = 1;
      else if (near.some((q) => mat[q] && part[q] > part[k])) this.b[k] -= 0.34; // in the shade of the part in front
    }
    this.warm = blur(lit, w, h, reachOut); this.power = power; this.tint = pack(tint);
    this.cv = sheet(w, h); this.g = this.cv.getContext('2d'); this.img = this.g.createImageData(w, h);
    const pad = (this.pad = 34), W = w + pad * 2, H = h + pad * 2;
    const spread = (from, r, colour, power) => {
      const big = new Float32Array(W * H); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) big[(j + pad) * W + i + pad] = from[j * w + i];
      const soft = blur(big, W, H, r), c = sheet(W, H), g = c.getContext('2d'), im = g.createImageData(W, H);
      for (let k = 0; k < W * H; k++) { im.data.set(colour, k * 4); im.data[k * 4 + 3] = Math.min(255, soft[k] * power * 255 + hash(k) * 0.9); }
      g.putImageData(im, 0, 0); return c;
    };
    this.halo = spread(lit, halo, this.tint, 1); this.shadow = spread(solid, 5, [6, 6, 9], 0.8);
    return this;
  }

  // `light` where it comes from, `glint` height of the gleam that runs up the blade, `heat(x, y)` 0..1 for the glowing materials, `show` 0..1 for the entrance
  paint({ light, glint = -999, heat, glow = 1, show = 1 }) {
    const { w, mat, nx, ny, b, edge, img, warm, tint } = this, d = img.data;
    for (const k of this.list) {
      const i = k % w, j = (k / w) | 0, x = i - this.left, y = this.up - j, o = k * 4;
      if (show < 1 && ((BAYER[(j & 3) * 4 + (i & 3)] + 0.5) / 16) * 0.35 + (y + this.down) / (this.h * 1.55) > show) { d[o + 3] = 0; continue; }
      let c;
      if (edge[k]) c = RAMP[names[edge[k] - 1]][0].map((v) => v * 0.62);
      else {
        const name = names[mat[k] - 1];
        if (LIT.has(name)) c = RAMP[name][clamp(Math.floor((heat(x, y) + b[k]) * 7), 0, 6)];
        else {
          let v = 0.44 + (nx[k] * light[0] + ny[k] * light[1]) * 0.52 + b[k];
          if (SHINY.has(name)) { const s = Math.abs(y + x * 0.7 - glint); if (s < 9) v += s < 4 ? 0.36 : 0.16; }
          c = RAMP[name][clamp(Math.floor(v * 7), 0, 6)];
        }
        const q = Math.round(warm[k] * glow * 5) / 5; // the glow colours what is close to it, in clear steps
        if (q > 0 && !LIT.has(name)) c = c.map((v, n) => v + tint[n] * q * this.power);
      }
      d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
    }
    this.g.putImageData(img, 0, 0);
  }
}
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
