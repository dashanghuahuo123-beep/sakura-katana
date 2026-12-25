// The katana once more, as a low poly model of blocks with painted textures: few flat faces, square texels that stick to the surface and all have one size, no outlines, colours that drift from tone to tone.
// Same space as model.js: x across with the edge at -x, y along with the guard at 0, z thickness; built straight, then bent. It moves with what index.js works out for the other look.
import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, clamp, dot, float, floor, fwidth, int, max, mix, normalWorld, normalize, positionLocal, select, shadow, smoothstep, step, texture, uv, vec2, vec3 } from 'three/tsl';
import { LIGHT, RAMPS } from './look.js';
import { END, TIP, bend } from './model.js';
import { clamp as hold, hash, smooth } from '../forge.js';

export const TEXEL = 20; // texels in one unit
const TAU = Math.PI * 2, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), lerp = (a, b, k) => a + (b - a) * k, SIDE = 512;
// tone 0..1 -> colour, in fine steps between the seven of the ramp
const shade = (ramp, t) => { const k = hold(Math.round(t * 15) / 15, 0, 1) * 6, i = Math.min(5, Math.floor(k)), f = k - i, r = RAMPS[ramp]; return r[i].map((v, c) => v + (r[i + 1][c] - v) * f); };
// patches of one to three texels, as a brush leaves them
const patch = (i, j, seed) => (hash((i >> 1) + seed * 31, (j >> 1) + seed * 17) - 0.5) * 0.6 + (hash(i + seed * 57, j - seed * 23) - 0.5) * 0.4;

// ---- painters: (texel i, j from the top left, width, height, face number) -> [ramp, tone, gloss]
const plain = (ramp, tone, { gloss = 0, rough = 0.16, rim = 0.16, fall = 0.12, seed = 1 } = {}) => (i, j, w, h, f) => {
  let t = tone + patch(i + f * 13, j, seed) * rough - (j / Math.max(1, h - 1) - 0.4) * fall;
  if (w > 3 && h > 2) { if (j === 0 || i === 0) t += rim; else if (j === h - 1 || i === w - 1) t -= rim * 0.8; }
  return [ramp, t, gloss];
};

class Kit {
  constructor() { this.cv = Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE }); this.g = this.cv.getContext('2d'); this.img = this.g.createImageData(SIDE, SIDE); this.x = this.y = this.row = 0; }
  // a piece of the texture, with a border of one texel so that nothing bleeds in
  paint(w, h, f, face = 0) {
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); if (this.x + w + 2 > SIDE) { this.x = 0; this.y += this.row; this.row = 0; } if (this.y + h + 2 > SIDE) throw new Error('the texture is full');
    for (let j = -1; j <= h; j++) for (let i = -1; i <= w; i++) { const [ramp, tone, gloss = 0] = f(hold(i, 0, w - 1), hold(j, 0, h - 1), w, h, face), c = shade(ramp, tone); this.img.data.set([...c, 128 + gloss * 127], ((this.y + j + 1) * SIDE + this.x + i + 1) * 4); }
    const r = { x: this.x + 1, y: this.y + 1, w, h }; this.x += w + 2; this.row = Math.max(this.row, h + 2); return r;
  }
  finish() { this.g.putImageData(this.img, 0, 0); const t = new THREE.DataTexture(new Uint8Array(this.img.data.buffer), SIDE, SIDE); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }
}
class Mesh {
  constructor(kit, curved = true) { this.kit = kit; this.curved = curved; this.p = []; this.t = []; this.r = []; this.f = []; }
  // corners against the clock seen from outside; at: their places on the piece, in texels from its top left
  poly(pts, region, at, flex = null) {
    for (let k = 1; k < pts.length - 1; k++) for (const n of [0, k, k + 1]) { const v = pts[n].clone(); this.r.push(v.x, v.y, v.z); if (this.curved) bend(v); this.p.push(v.x, v.y, v.z); this.t.push(region.x + at[n][0], region.y + at[n][1]); this.f.push(...(flex ? flex[n] : [0, 0])); }
  }
  quad(a, b, c, d, painter, face = 0, flex = null) { // a lower left, b lower right, c upper right, d upper left
    const r = this.kit.paint(Math.max(a.distanceTo(b), d.distanceTo(c)) * TEXEL, Math.max(a.distanceTo(d), b.distanceTo(c)) * TEXEL, painter, face); this.poly([a, b, c, d], r, [[0, r.h], [r.w, r.h], [r.w, 0], [0, 0]], flex);
  }
  box(w, h, d, painter, put = null, flex = null) { // flex(v): how far this corner goes along with a twig
    const c = [-1, 1].flatMap((z) => [-1, 1].flatMap((y) => [-1, 1].map((x) => V((x * w) / 2, (y * h) / 2, (z * d) / 2)))), loose = c.map((v) => (flex ? flex(v) : [0, 0])); if (put) c.forEach((v) => v.applyMatrix4(put));
    [[4, 5, 7, 6], [1, 0, 2, 3], [5, 1, 3, 7], [0, 4, 6, 2], [6, 7, 3, 2], [0, 1, 5, 4]].forEach((q, f) => this.quad(...q.map((n) => c[n]), painter, f, flex && q.map((n) => loose[n])));
  }
  // rings of the same corners (x, z), one above the other: [y, half width, half depth]; cut: how much of a corner is taken off
  tower(levels, cut, painter, caps = true) {
    const ring = ([y, a, b]) => { const c = Math.min(cut, a * 0.6, b * 0.6); return [[-a + c, b], [a - c, b], [a, b - c], [a, -b + c], [a - c, -b], [-a + c, -b], [-a, -b + c], [-a, b - c]].map(([x, z]) => V(x, y, z)); }, rows = levels.map(ring);
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < 8; i++) { const n = (i + 1) % 8; this.quad(rows[j][i], rows[j][n], rows[j + 1][n], rows[j + 1][i], painter, i); }
    if (caps) for (const [r, up] of [[rows[0], false], [rows.at(-1), true]]) { const y = up ? levels.at(-1) : levels[0], q = this.kit.paint(y[1] * 2 * TEXEL, y[2] * 2 * TEXEL, painter, 9), at = (v) => [(v.x / y[1] / 2 + 0.5) * q.w, (v.z / y[2] / 2 + 0.5) * q.h], l = up ? r : [...r].reverse(); this.poly(l, q, l.map(at)); }
  }
  limb(a, b, ra, rb, painter, flex = null, roll = 0) { // a stick with a square section from a to b
    const y = b.clone().sub(a).normalize(), x = V().crossVectors(y, Math.abs(y.z) > 0.9 ? V(1) : V(0, 0, 1)).normalize(), z = V().crossVectors(x, y); x.applyAxisAngle(y, roll); z.applyAxisAngle(y, roll);
    const ring = (o, r) => [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([i, k]) => o.clone().addScaledVector(x, i * r).addScaledVector(z, k * r)), A = ring(a, ra), B = ring(b, rb), fl = flex && [[flex[0], flex[1]], [flex[0], flex[1]], [flex[0], flex[2]], [flex[0], flex[2]]];
    for (let i = 0; i < 4; i++) { const n = (i + 1) % 4; this.quad(A[i], A[n], B[n], B[i], painter, i, fl); }
    this.quad(B[0], B[1], B[2], B[3], painter, 4, fl && [fl[2], fl[2], fl[2], fl[2]]); this.quad(A[3], A[2], A[1], A[0], painter, 5, fl && [fl[0], fl[0], fl[0], fl[0]]);
  }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2)); g.setAttribute('rest', new THREE.Float32BufferAttribute(this.r, 3)); g.setAttribute('flex', new THREE.Float32BufferAttribute(this.f, 2)); g.computeVertexNormals(); return g; }
}
const put = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1));

// ---- blade
const HW = 0.3, SLIM = 7.2, BEND = 9, OUT = [[0, -HW], [SLIM, -HW], [BEND, -0.215], [9.85, -0.145], [10.45, -0.03], [10.85, 0.115], [TIP + 0.32, HW - 0.015]]; // the cutting edge: straight, from SLIM on the blade narrows, from BEND on it curves up to a long fine point
const edgeAt = (s) => { let i = 0; while (i < OUT.length - 2 && s > OUT[i + 1][0]) i++; const [a, b] = [OUT[i], OUT[i + 1]]; return lerp(a[1], b[1], hold((s - a[0]) / (b[0] - a[0]))); };
const FLOWER = ['.#.#.', '##o##', '.ooo.', '##o##', '.#.#.'];
function steel(i, j, w, h) {
  const x = -HW + (i + 0.5) / TEXEL, s = (h - j - 0.5) / TEXEL, tip = smooth(8.4, TIP, s); let near = 9; for (let k = -6; k <= 6; k++) near = Math.min(near, Math.hypot(x - edgeAt(s + k / TEXEL), k / TEXEL)); const d = x < edgeAt(s) ? 0 : near * TEXEL;
  // Calm planes, as wide strokes along the blade; a few odd texels only.
  const odd = hash(i * 7 + 3, (j + i * 11) >> 3), long = odd > 0.86 ? 0.09 : odd < 0.12 ? -0.08 : patch(i, j, 3) * 0.035, base = lerp(-0.08, 0.05, hold(s / 5)) + tip * 0.06, wave = (3.7 + Math.sin(s * 2.3) * 0.8 + Math.sin(s * 5.1 + 1) * 0.5) * (1 - tip * 0.42);
  // At rest the steel stays in the middle tones, only the edge is bright: the light that runs over it needs somewhere to go.
  if (d < 1.05) return ['steel', hash(j >> 2, 5) > 0.72 ? 1 : 0.9, 1]; if (d < 2.05) return ['steel', 0.68 + base + long * 0.4, 1];
  if (s > 2.1 && s < 8.1) { // gold inlay: a twig with three blossoms and a few leaves on it
    const way = (q) => 7 + Math.round(Math.sin(q * 1.9) * 0.9), c = way(s), was = way(s - 1 / TEXEL); for (const q of [3.2, 5.3, 7.2]) { const a = i - way(q) + 2, b = Math.round((q - s) * TEXEL) + 2, on = (x, y) => (FLOWER[y]?.[x] || '.') !== '.'; if (on(a, b)) return ['gold', FLOWER[b][a] === 'o' ? 0.95 : 0.66, 0.6]; if (i < 9 && (on(a - 1, b) || on(a + 1, b) || on(a, b - 1) || on(a, b + 1))) return ['steel', 0.2, 0.4]; }
    if (i === c || i === was) return ['gold', 0.56 + long, 0.6]; const leaf = Math.floor(s * TEXEL) % 26; if ((leaf === 5 || leaf === 6) && i === c - 1) return ['gold', 0.7, 0.6]; if (leaf === 6 && i === c - 2) return ['gold', 0.7, 0.6];
  }
  if (Math.abs(d - wave) < 0.62) return ['petal', 0.32 + long * 0.6, 0.6]; if (d < wave) return ['steel', 0.56 + base + long * 0.6, 1]; if (d < wave + 1.3) return ['steel', 0.43 + base + long * 0.5, 0.9];
  if (s > 0.8 && s < 8.7) { if (i === 9) return ['steel', 0.08, 0.2]; if (i === 10) return ['steel', 0.6 + base, 1]; }
  if (i >= w - 1) return ['steel', 0.22, 0.6]; return ['steel', (i > 9 ? 0.32 : 0.36) + base + long, 0.9];
}
function blade(m) {
  const region = m.kit.paint(HW * 2 * TEXEL, (TIP + 0.34) * TEXEL, steel), top = (TIP + 0.34), at = (v) => [((v.x + HW) / (HW * 2)) * region.w, ((top - v.y) / top) * region.h], rows = [];
  for (let k = 0; k < 7; k++) rows.push(lerp(0, SLIM, k / 7)); rows.push(SLIM, (SLIM + BEND) / 2, ...OUT.slice(2).map((o) => o[0]));
  const cut = (s) => { const e = edgeAt(s), k = smooth(BEND, TIP + 0.3, s), last = s > TIP + 0.1, b = HW - 0.01 * k; return { e, r: lerp(e, b, 0.52), b, t: last ? 0.006 : lerp(0.1, 0.05, k), bt: last ? 0.006 : lerp(0.078, 0.035, k), et: 0.006 }; };
  for (let k = 0; k < rows.length - 1; k++) {
    const [s, u] = [rows[k], rows[k + 1]], [a, b] = [cut(s), cut(u)];
    for (const z of [1, -1]) for (const [p, q, tp, tq] of [['e', 'r', 'et', 't'], ['r', 'b', 't', 'bt']]) { const l = [V(a[p], s, a[tp] * z), V(a[q], s, a[tq] * z), V(b[q], u, b[tq] * z), V(b[p], u, b[tp] * z)]; if (z < 0) l.reverse(); m.poly(l, region, l.map(at)); }
    m.quad(V(a.b, s, a.bt), V(a.b, s, -a.bt), V(b.b, u, -b.bt), V(b.b, u, b.bt), plain('steel', 0.34, { gloss: 0.6, rim: 0.1 })); m.quad(V(a.e, s, -a.et), V(a.e, s, a.et), V(b.e, u, b.et), V(b.e, u, -b.et), () => ['steel', 1, 1]);
  }
}

// ---- guard: five lobes cut from straight lines, a thick gold rim round dark iron with a blossom on it
function guard(m) {
  const lobes = (k) => Array.from({ length: 15 }, (_, i) => { const a = (Math.floor(i / 3) / 5) * TAU + [-0.33, 0.33, TAU / 10][i % 3], r = (i % 3 === 2 ? 0.8 : 1.02) - k; return [Math.cos(a) * r, Math.sin(a) * r]; }), outer = lobes(0), inner = lobes(0.17), R = 1.06, size = R * 2 * TEXEL;
  const face = (i, j) => { // five petals on plain dark iron
    const x = (i + 0.5) / TEXEL - R, z = (j + 0.5) / TEXEL - R, a = Math.atan2(z, x), r = Math.hypot(x, z), b = a - (Math.round((a / TAU) * 5) / 5) * TAU, u = r * Math.cos(b), v = Math.abs(r * Math.sin(b)), wide = 0.2 * smooth(0.3, 0.6, u);
    return u > 0.42 && u < 0.76 - (v < 0.04 ? 0.07 : 0) && v < wide ? ['petal', u > 0.66 ? 0.62 : u > 0.54 ? 0.48 : 0.34, 0.2] : ['iron', 0.2 + patch(i, j, 7) * 0.05, 0.3];
  };
  const band = (i, j, w, h) => ['gold', [0.84, 0.64, 0.6, 0.42][Math.min(3, Math.floor((j / Math.max(1, h - 1)) * 3.01))] + (hash(i >> 1, j + 40) > 0.85 ? 0.08 : 0), 1];
  const map = m.kit.paint(size, size, face), at = (v) => [((v.x + R) / (2 * R)) * map.w, ((v.z + R) / (2 * R)) * map.h];
  for (const f of [1, -1]) {
    const o = outer.map(([x, z]) => V(x, -0.02 + f * 0.12, z)), i = inner.map(([x, z]) => V(x, -0.02 + f * 0.12, z)), low = inner.map(([x, z]) => V(x, -0.02 + f * 0.05, z)), add = (l) => { if (f > 0) l.reverse(); m.poly(l, map, l.map(at)); };
    for (let k = 0; k < 15; k++) { const n = (k + 1) % 15; { const q = f > 0 ? [i[k], i[n], o[n], o[k]] : [i[n], i[k], o[k], o[n]]; m.quad(...q, band); } add([V(0, -0.02 + f * 0.05, 0), low[k], low[n]]); const w = [low[k], low[n], i[n], i[k]]; if (f < 0) w.reverse(); m.quad(...w, () => ['gold', 0.3, 0.3]); }
  }
  for (let k = 0; k < 15; k++) { const n = (k + 1) % 15, [a, b] = [outer[k], outer[n]]; m.quad(V(b[0], -0.14, b[1]), V(a[0], -0.14, a[1]), V(a[0], 0.1, a[1]), V(b[0], 0.1, b[1]), plain('gold', 0.6, { gloss: 1, rim: 0.22, seed: 9 + (k % 3), fall: 0.2 })); }
}

function fittings(m) {
  const filed = (i, j, w, h) => ['gold', j === 0 ? 0.88 : j === h - 1 ? 0.42 : (i + j) % 6 === 0 ? 0.5 : 0.62 + patch(i, j, 5) * 0.05, 1]; // a few file marks
  m.tower([[0.08, 0.44, 0.2], [0.42, 0.44, 0.19]], 0.06, filed); m.tower([[0.4, 0.4, 0.155], [0.82, 0.39, 0.145]], 0.05, filed);
  for (const [y, a, b, ramp, t] of [[0.08, 0.53, 0.33, 'gold', 0.68], [0.13, 0.48, 0.27, 'iron', 0.4], [-0.21, 0.53, 0.35, 'gold', 0.68]]) m.tower([[y, a, b], [y + 0.06, a, b]], 0.12, plain(ramp, t, { gloss: 0.8, rim: 0.1 }));
  // ---- grip
  const top = -0.5, foot = -2.72, a = 0.25, b = 0.185, grain = (i, j, w, h, f) => ['skin', 0.6 + ((i + j) % 2 ? 0.1 : -0.12) + patch(i, j, 2) * 0.12, 0]; // ray skin
  m.tower([[foot, a, b], [lerp(foot, top, 0.5), a * 0.93, b * 0.93], [top, a, b]], 0.08, grain, false);
  m.tower([[top - 0.02, 0.31, 0.235], [-0.21, 0.32, 0.245]], 0.09, plain('iron', 0.36, { gloss: 0.6, rim: 0.12, seed: 4 })); for (const y of [top - 0.03, -0.27]) m.tower([[y, 0.335, 0.26], [y + 0.07, 0.335, 0.26]], 0.095, plain('gold', 0.66, { gloss: 1, rim: 0.12 }));
  const n = 6, step2 = (top - foot) / n, lean = Math.atan2(step2, a * 2 + 0.03), weave = (s) => (i, j, w, h, f) => { const n = Math.min(w, h), q = h <= w ? j : i; return ['silk', (f > 1 && f < 4 ? 0.34 : 0.52) + (n > 2 ? (q === 0 ? 0.17 : q === n - 1 ? -0.17 : 0) : 0) + (hash(i + s * 9, j + s * 5) > 0.88 ? 0.08 : 0), 0]; };
  for (const f of [1, -1]) for (let k = 0; k < n; k++) { const y = foot + (k + 0.5) * step2, flip = (k % 2 ? 1 : -1) * f; for (const d of [1, -1]) m.box((a * 2 - 0.02) / Math.cos(lean), 0.17, 0.06, weave(k + 3 + d), put(0, y, (b + (d === flip ? 0.055 : 0.015) + (k % 2) * 0.008) * f, 0, 0, lean * d)); }
  for (const x of [1, -1]) for (let k = 0; k <= n; k++) m.box(0.1, k % n ? 0.25 : 0.15, b * 2 + 0.11, weave(k), put(x * (a + 0.004), foot + k * step2 + (k === 0 ? 0.05 : k === n ? -0.05 : 0), 0));
  for (const [k, f] of [[4, 1], [2, -1]]) { const y = foot + k * step2, z = (b + 0.05) * f; m.box(0.2, 0.09, 0.08, plain('gold', 0.74, { gloss: 1 }), put(0, y, z)); m.box(0.09, 0.2, 0.08, plain('gold', 0.74, { gloss: 1 }), put(0, y, z)); m.box(0.08, 0.08, 0.12, plain('gold', 0.96, { gloss: 1 }), put(0, y, z)); }
  // ---- cap, with a blossom of gold on both faces and the ring for the cord
  m.tower([[END - 0.02, 0.19, 0.13], [END + 0.12, 0.3, 0.23], [foot, 0.32, 0.245]], 0.1, plain('iron', 0.34, { gloss: 0.6, rim: 0.12, seed: 6 })); m.tower([[foot - 0.03, 0.335, 0.26], [foot + 0.05, 0.335, 0.26]], 0.095, plain('gold', 0.66, { gloss: 1, rim: 0.12 }));
  for (const f of [1, -1]) { const y = (END + foot) / 2 + 0.03; for (const [x, q] of [[-0.075, 0], [0.075, 0], [0, 0.075], [0, -0.075]]) m.box(0.085, 0.085, 0.05, plain('gold', 0.7, { gloss: 1 }), put(x, y + q, 0.25 * f)); m.box(0.08, 0.08, 0.075, plain('gold', 0.95, { gloss: 1 }), put(0, y, 0.25 * f)); }
  for (const x of [-0.08, 0.08]) m.box(0.05, 0.16, 0.06, plain('gold', 0.66, { gloss: 1 }), put(x, END - 0.06, 0)); m.box(0.21, 0.05, 0.06, plain('gold', 0.74, { gloss: 1 }), put(0, END - 0.13, 0));
}

function branch(m, { whole, twigs }) {
  const bark = (s) => (i, j, w, h, f) => ['bark', 0.52 + (hash(i * 5 + s, (j >> 2) + s * 3 + f) - 0.5) * 0.3 + patch(i, j, s) * 0.14 + (i === 0 ? 0.14 : i === w - 1 ? -0.14 : 0), 0];
  const path = new THREE.CatmullRomCurve3(whole), n = 16, pts = path.getSpacedPoints(n); pts[0].y -= 0.05; for (let k = 0; k < n; k++) { const r = (t) => lerp(0.105, 0.045, t) + (t === 0 ? 0.03 : 0), y = pts[k + 1].clone().sub(pts[k]).normalize(); m.limb(pts[k].clone().addScaledVector(y, -0.02), pts[k + 1].clone().addScaledVector(y, 0.03), r(k / n), r((k + 1) / n), bark(k), null, 0.5); }
  twigs.forEach((t, i) => { const [a, b, c] = [t[0], t[6], t.at(-1)]; m.limb(a, b, 0.042, 0.036, bark(i + 20), [i, 0, 0.25], i); m.limb(b, c, 0.036, 0.026, bark(i + 30), [i, 0.25, 1], i);
    const leaf = (i2, j, w, h) => ['leaf', 0.5 + (w > h ? i2 / w : j / h) * 0.2 + patch(i2, j, i) * 0.16, 0], q = t[i % 2 ? 4 : 8], w = i % 2 ? 0.11 : 0.44; m.box(0.24, 0.045, 0.13, leaf, put(q.x, q.y + 0.03, q.z, 0.3, i * 1.9, 0.5).multiply(put(0.12, 0, 0)), () => [i, w]); });
}

// One petal, growing along +x with its face up: a plate, and two smaller ones bent up at its end with the notch between them
function petal(kit) {
  const m = new Mesh(kit, false), paint = (from, to) => (i, j, w, h, f) => { const t = f === 4 || f === 5 ? lerp(from, to, i / Math.max(1, w - 1)) : (from + to) / 2, side = f === 4 && (j === 0 || j === h - 1) ? 0.1 : 0; return ['petal', t + side + patch(i, j, 11) * 0.12 - (f === 5 ? 0.12 : 0), 0]; }, tilt = put(0.06, 0.02, 0, 0, 0, 0.3);
  // petals are scaled down to about a quarter: painted as if they had that size
  const real = kit.paint; kit.paint = (w, h, f, face) => real.call(kit, w * 0.31, h * 0.31, f, face);
  m.box(0.5, 0.14, 0.52, paint(0.14, 0.42), tilt.clone().multiply(put(0.25, 0, 0))); const end = tilt.clone().multiply(put(0.46, 0, 0, 0, 0, 0.2)); m.box(0.46, 0.15, 0.84, paint(0.44, 0.7), end.clone().multiply(put(0.21, 0, 0))); for (const z of [1, -1]) m.box(0.13, 0.15, 0.34, paint(0.74, 0.78), end.clone().multiply(put(0.5, 0, z * 0.25)));
  kit.paint = real; return m.geometry();
}
const cube = (kit, w, h, d, painter) => { const m = new Mesh(kit, false); m.box(w, h, d, painter); return m.geometry(); };

export function createBlocks(U, softly, { paths, rings, hearts, most }) {
  const scene = new THREE.Scene(), sun = new THREE.DirectionalLight('#fff', 1); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -8.1, right: 8.1, top: 8.1, bottom: -8.1, near: 1, far: 30 }); sun.shadow.bias = -0.0013; sun.shadow.normalBias = 0.02; sun.shadow.filterNode = softly; sun.position.copy(LIGHT).multiplyScalar(14); scene.add(sun, sun.target);
  const kit = new Kit(), m = new Mesh(kit), g = new Mesh(kit); blade(m); guard(m); fittings(m); branch(g, paths);
  const parts = { petal: petal(kit), heart: cube(kit, 0.34, 0.26, 0.34, plain('gold', 0.78, { rim: 0.08 })), cord: cube(kit, 0.075, 0.135, 0.075, (i, j) => ['cord', 0.45 + ((i + j) % 2) * 0.16, 0]), bead: cube(kit, 0.19, 0.17, 0.19, plain('petal', 0.6, { gloss: 0.8 })), knot: cube(kit, 0.14, 0.12, 0.14, plain('cord', 0.6)), collar: cube(kit, 0.24, 0.15, 0.24, plain('gold', 0.68, { gloss: 1 })), strand: cube(kit, 0.075, 0.25, 0.075, (i, j, w, h) => ['cord', 0.62 - (j / h) * 0.2 + patch(i, j, 13) * 0.24 + (i === 0 ? 0.08 : 0), 0]) };
  const map = texture(kit.finish()), L = vec3(...LIGHT.toArray());

  // A texel keeps a hard edge of one screen pixel at any size: between two of them the colour changes within that pixel only.
  const paint = Fn(() => { const p = uv(), seam = floor(p.add(0.5)), f = max(fwidth(p), 1e-4); return map.sample(seam.add(clamp(p.sub(seam).div(f), -0.5, 0.5)).div(SIDE)); });
  const make = ({ flex = false, metal = false, side = THREE.FrontSide } = {}) => {
    const mat = new THREE.MeshBasicNodeMaterial({ side }); if (flex) { const f = attribute('flex', 'vec2'); mat.positionNode = positionLocal.add(U.twigs.element(int(f.x.add(0.5))).mul(f.y)); }
    mat.colorNode = Fn(() => {
      const t = paint().toVar(), N = normalize(normalWorld), day = max(dot(N, L), 0).mul(smoothstep(0.08, 0.92, shadow(sun))).toVar(), k = day.mul(0.68).add(0.36).add(N.y.mul(0.09)).add(max(N.z, 0).mul(0.12)).toVar();
      const c = t.rgb.mul(mix(vec3(0.36, 0.25, 0.44), vec3(1.16, 1.1, 1.04), clamp(k, 0, 1))).toVar();
      if (metal) { // the lights run over it texel by texel
        const p = floor(attribute('rest', 'vec3').mul(TEXEL)).add(0.5).div(TEXEL).toVar(), gloss = clamp(t.a.mul(255).sub(128).div(127), 0, 1), glow = float(0).toVar(), core = float(0).toVar();
        const run = (s, q, wide, strong) => { const x = s.sub(q.x).toVar(), tail = select(x.greaterThan(0), smoothstep(0.35, 0, x), smoothstep(1, 0, x.negate().div(q.y))).mul(q.z).mul(strong); glow.addAssign(floor(tail.mul(5).add(0.5)).div(5)); core.addAssign(step(abs(x), wide).mul(q.z).mul(strong)); };
        run(p.y.sub(p.x.mul(0.8)), U.sweep, 0.1, 1); run(p.y, U.edge, 0.3, smoothstep(0.17, 0.1, p.x.add(HW)).mul(step(1, p.y))); run(p.y.add(p.x.abs()), U.ring, 0.1, step(p.y, 0.9).mul(0.6));
        c.assign(mix(c, c.mul(1.5).add(vec3(0.16, 0.1, 0.17)), clamp(glow, 0, 1).mul(gloss))); c.assign(mix(c, vec3(1, 0.96, 0.98), clamp(core, 0, 1).mul(gloss).mul(0.9)));
      }
      return c;
    })(); return mat;
  };
  const stiff = make({ metal: true }), loose = make({ flex: true }), dull = make(), still = (mesh) => { mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; return mesh; };
  const sword = new THREE.Group(), body = new THREE.Group(), dangle = new THREE.Group(), air = new THREE.Group(); sword.add(body); scene.add(sword, dangle, air); body.add(still(new THREE.Mesh(m.geometry(), stiff)), still(new THREE.Mesh(g.geometry(), loose)));
  const same = (geo, from) => { const q = still(new THREE.InstancedMesh(geo, dull, from.count)); q.instanceMatrix = from.instanceMatrix; body.add(q); }; rings.forEach((r) => same(parts.petal, r)); same(parts.heart, hearts); // where the blossoms are is shared with the other look
  const herd = (geo, n, home) => { const q = still(new THREE.InstancedMesh(geo, dull, n)); q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); home.add(q); return q; };
  const cord = herd(parts.cord, 6, dangle), bead = herd(parts.bead, 1, dangle), knot = herd(parts.knot, 1, dangle), collar = herd(parts.collar, 1, dangle), STRANDS = 9, strands = herd(parts.strand, STRANDS * 2, dangle), leaves = herd(parts.petal, most, air);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = V(1, 1, 1), A = V(), B = V(), C = V(), basis = new THREE.Matrix4();
  const sit = (mesh, i, at, f, scale = 1) => { basis.makeBasis(f.u, A.copy(f.f).negate(), B.copy(f.w)); if (basis.determinant() < 0) basis.makeBasis(C.copy(f.u).negate(), A, B); mesh.setMatrixAt(i, M.compose(at, Q.setFromRotationMatrix(basis), S.setScalar(scale))); };
  const P = V();
  return {
    scene, sword, body, dangle, air,
    hang(frames, links, fringe) { // frames: place and directions of every link of the chain
      for (let i = 0; i < 6; i++) sit(cord, i, P.copy(frames[i * 2].p).lerp(frames[i * 2 + 1].p, 0.5), frames[i * 2]); sit(bead, 0, frames[6].p, frames[6]); sit(knot, 0, frames[10].p, frames[10]); sit(collar, 0, frames[links].p, frames[links]);
      for (let s = 0; s < STRANDS; s++) for (let k = 0; k < 2; k++) { const f = frames[links + 2 + k * 3 - (k ? 1 : 0)], x = (s % 3) - 1, z = Math.floor(s / 3) - 1, e = 0.068 + k * 0.022; sit(strands, s * 2 + k, P.copy(f.p).addScaledVector(f.u, x * e).addScaledVector(f.w, z * e).addScaledVector(f.f, 0.02 + (k ? ((s * 5) % 9) * 0.011 : 0)), f); }
      for (const q of [cord, bead, knot, collar, strands]) q.instanceMatrix.needsUpdate = true;
    },
    begin() { leaves.count = 0; }, petal(p, q, size) { if (leaves.count < most) { P.set(-0.5, 0, 0).applyQuaternion(q).multiplyScalar(size * 1.2).add(p); leaves.setMatrixAt(leaves.count++, M.compose(P, q, S.setScalar(size * 1.2))); } }, end() { leaves.instanceMatrix.needsUpdate = true; },
  };
}
