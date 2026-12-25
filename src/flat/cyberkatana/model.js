// The katana itself. x across the blade (the edge at -x), y along it with the guard at 0, z its thickness. Built straight, then bent.
import * as THREE from 'three/webgpu';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { ID } from './look.js';
import { clamp, smooth } from '../forge.js';

export const TIP = 10.8, END = -3.12;
const CURVE = 0.0098, W = 0.262, T = 0.062, YOKOTE = TIP - 1.4; // from YOKOTE on the edge curves up to the point
export const seeded = (r) => () => (r = (r * 16807) % 2147483647) / 2147483647;
export function bend(v) { const s = v.y, a = Math.atan(2 * CURVE * s), x = v.x; v.x = CURVE * s * s - 0.12 + Math.cos(a) * x; v.y = s - Math.sin(a) * x; return v; }
const lerp = (a, b, k) => a + (b - a) * k, TAU = Math.PI * 2, V = (x, y, z) => new THREE.Vector3(x, y, z);

export class Parts {
  constructor(flex = false) { this.kinds = {}; this.part = flex ? 60 : 0; this.flex = flex; } // flex: parts that give way when the sword is swung
  next() { this.part++; return this; }
  add(kind, geo, ramp, { bias = 0, aux = null, crease = 0.6, curved = true, keep = false, give = null } = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone(); const p = g.attributes.position, uv = g.attributes.uv, n = p.count, A = new Float32Array(n * 3), O = new Float32Array(n * 3), F = this.flex && new Float32Array(n * 2), v = V();
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(p, i); O.set([ID[ramp], bias, this.part % 97], i * 3); A.set(aux ? aux(v, uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0, i) : [v.x, v.y, 0], i * 3);
      if (F && give) F.set(give(uv ? uv.getY(i) : 0), i * 2); // which twig, and how far it goes along with it (0..1)
      if (curved) { bend(v); p.setXYZ(i, v.x, v.y, v.z); }
    }
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && !(keep && k === 'normal')) g.deleteAttribute(k);
    if (!keep) g = toCreasedNormals(g, crease);
    g.setAttribute('aux', new THREE.BufferAttribute(A, 3)); g.setAttribute('tone', new THREE.BufferAttribute(O, 3)); if (F) g.setAttribute('flex', new THREE.BufferAttribute(F, 2)); (this.kinds[kind] ||= []).push(g); return this;
  }
  build(look) { const all = new THREE.Group(); for (const [k, list] of Object.entries(this.kinds)) { const m = new THREE.Mesh(mergeGeometries(list), look[k]); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; all.add(m); } return all; }
}

// a skin over rings of points: rows of [x, y, z]
function skin(rows, closed = true) {
  const m = rows[0].length, pos = [], uv = [], idx = [];
  rows.forEach((r, j) => r.forEach((p, i) => { pos.push(...p); uv.push(i / (closed ? m : m - 1), j / (rows.length - 1)); }));
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < (closed ? m : m - 1); i++) { const a = j * m + i, b = j * m + ((i + 1) % m), c = a + m, d = b + m; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
// oval bodies: [height, half width, half thickness] from the bottom up
const oval = (list, n = 36, e = 2.3) => skin(list.map(([y, a, b]) => Array.from({ length: n }, (_, i) => { const t = (i / n) * TAU, c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.abs(c) ** (2 / e) * a, y, Math.sign(s) * Math.abs(s) ** (2 / e) * b]; })));
export function tube(pts, radius, n = 7) {
  const rows = [], t = V(), side = V(), up = V(0, 0, 1);
  pts.forEach((p, i) => {
    t.copy(pts[Math.min(i + 1, pts.length - 1)]).sub(pts[Math.max(i - 1, 0)]).normalize(); side.crossVectors(t, up); if (side.lengthSq() < 0.01) side.set(1, 0, 0); side.normalize(); up.crossVectors(side, t).normalize();
    const r = radius(i / (pts.length - 1)); rows.push(Array.from({ length: n }, (_, k) => { const a = (k / n) * TAU, c = Math.cos(a) * r, s = Math.sin(a) * r; return [p.x + side.x * c + up.x * s, p.y + side.y * c + up.y * s, p.z + side.z * c + up.z * s]; }));
  });
  return skin(rows);
}
// One petal with a notch: grows along +x, its face up (+y)
const HALF = [[0, 0.07], [0.16, 0.17], [0.4, 0.36], [0.66, 0.47], [0.86, 0.4], [1, 0.2]];
const half = (t) => { let i = 0; while (i < HALF.length - 2 && t > HALF[i + 1][0]) i++; const [a, b] = [HALF[i], HALF[i + 1]]; return lerp(a[1], b[1], smooth(0, 1, (t - a[0]) / (b[0] - a[0])) * 0.5 + ((t - a[0]) / (b[0] - a[0])) * 0.5); };
export function petal(cup = 0.24, n = 7, m = 6) {
  const rows = []; for (let j = 0; j <= n; j++) { const t = j / n; rows.push(Array.from({ length: m + 1 }, (_, i) => { const u = (i / m) * 2 - 1; return [t - 0.15 * (1 - Math.abs(u)) ** 1.5 * t ** 5, cup * (u * u * 0.4 * Math.sin(t * 2.6) + t * t * 0.55), u * half(t)]; })); }
  return skin(rows, false);
}
const petalAux = (v, u, t) => [t, u * 2 - 1, 0];

const X = new THREE.Matrix4(), Q = new THREE.Quaternion(), move = (g, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => g.applyMatrix4(X.compose(V(x, y, z), Q.setFromEuler(new THREE.Euler(rx, ry, rz)), V(s, s, s)));
// a small blossom in relief, for the fittings. Faces +y
const relief = (P, r, put, ramp = 'gold') => {
  for (let k = 0; k < 5; k++) P.next().add(ramp === 'gold' ? 'metal' : 'petal', put(move(petal(0.3), 0, 0, 0, 0, (k / 5) * TAU, 0, r)), ramp, { aux: petalAux, bias: ramp === 'gold' ? 0.04 : 0 });
  P.next().add('metal', put(new THREE.SphereGeometry(r * 0.2, 10, 6).translate(0, r * 0.1, 0)), 'gold', { bias: 0.12 });
};

export function forge(P) {
  // ---- blade: seven points from the edge over the ridge and the groove to the back, the same on both sides
  const heights = []; for (let s = 0.02; s < YOKOTE; s += 0.09) heights.push(s); for (let i = 0; i <= 22; i++) heights.push(lerp(YOKOTE, TIP, i / 22));
  const outline = (s) => { const k = clamp((s - YOKOTE) / (TIP - YOKOTE)); return { edge: -W + 2 * W * k ** 1.75 * 0.985, back: W - 0.02 * k, thick: T * (1 - 0.18 * (s / TIP)) * (1 - k ** 2.2) }; };
  const cross = (s) => {
    const { edge, back, thick } = outline(s), g = smooth(0.42, 0.62, s) * (1 - smooth(TIP - 3.2, TIP - 1.3, s)), at = (q) => lerp(edge, back, q);
    return [[edge, 0, 0], [at(0.655), thick, 0], [at(0.7), thick * 0.97, 1], [at(0.735), thick * (1 - 0.62 * g), 1], [at(0.86), thick * (1 - 0.66 * g), 1], [at(0.895), thick * 0.9, 1], [at(0.94), thick * 0.84, 2], [back, 0, 2]].map(([x, z, r]) => [x, z, r, x - edge]);
  };
  for (const side of [1, -1]) for (let q = 0; q < 7; q++) {
    const rows = heights.map((s) => { const c = cross(s); return [c[q], c[q + 1]].map(([x, z]) => [x, s, z * side]); }); if (side < 0) rows.forEach((r) => r.reverse());
    const g = skin(rows, false), zone = q === 0 ? 0 : q < 5 ? 1 : 2; if (q === 0) P.next();
    P.add('blade', g, 'steel', { crease: 0.2, bias: zone === 1 ? [0, 0.12, -0.16, -0.06, 0.1][q] : zone === 2 ? -0.08 : 0, aux: (v) => [v.x - outline(v.y).edge, v.y, zone] });
  }
  // Raised conductive rails and alternating access nodes are separate pieces from the blade.
  for (const side of [1, -1]) {
    P.next().add('metal', tube(Array.from({ length: 76 }, (_, i) => {
      const y = 0.72 + i * 0.108;
      return V(0.07 + 0.016 * Math.sin(y * 2.4), y, side * 0.077);
    }), () => 0.012, 5), 'gold', { bias: 0.21 });
    for (let i = 0; i < 11; i++) {
      const y = 1.1 + i * 0.73, x = i % 2 ? 0.16 : 0.02;
      P.next().add('metal', new THREE.BoxGeometry(0.092, 0.065, 0.017).translate(x, y, side * 0.083), 'rose', { bias: 0.2 });
    }
  }
  // ---- collar in two steps, and the washers round the guard
  const collar = (y0, y1, k) => { const ring = (y, f) => [[-W - 0.03 * k, 0], [-W * 0.6, T * 0.62], [W * 0.31, T + 0.02], [W * 0.9, T * 0.9 + 0.02], [W + 0.03, 0.012], [W + 0.03, -0.012], [W * 0.9, -T * 0.9 - 0.02], [W * 0.31, -T - 0.02], [-W * 0.6, -T * 0.62]].map(([x, z]) => [x * f, y, z * (1 + 0.38 * k) * f + 0]); return skin([ring(y0, 1), ring(y1 - 0.02, 1), ring(y1, 0.95), ring(y1, 0.4)]); };
  P.next().add('filed', collar(0.06, 0.62, 0.7), 'gold', { crease: 0.4 }); P.next().add('filed', collar(0.06, 0.3, 1.7), 'gold', { crease: 0.4, bias: -0.05 });
  for (const [y, a, b, ramp] of [[0.075, 0.43, 0.27, 'gold'], [0.11, 0.39, 0.23, 'iron'], [-0.125, 0.43, 0.27, 'gold'], [-0.16, 0.4, 0.245, 'iron']]) { P.next().add('metal', oval([[y, 0.1, 0.05], [y, a - 0.012, b - 0.012], [y + 0.012, a, b], [y + 0.026, a, b], [y + 0.038, a - 0.012, b - 0.012], [y + 0.038, 0.1, 0.05]], 44, 2), ramp, { bias: 0.05 }); }
  for (let i = 0; i < 30; i++) { const a = (i / 30) * TAU; for (const y of [0.094, -0.106]) P.add('metal', new THREE.SphereGeometry(0.02, 5, 4).translate(Math.cos(a) * 0.43, y, Math.sin(a) * 0.27), 'gold', { bias: 0.1 }); }

  // ---- guard: a gold rim in five lobes, dark iron cut through between the petals, a blossom on both faces
  const lobe = (a, r) => r * (0.83 + 0.17 * Math.abs(Math.cos(a * 2.5)) ** 0.75), R = 0.92, ring = (r, n = 120) => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, q = lobe(a, r); return new THREE.Vector2(Math.cos(a) * q, Math.sin(a) * q); });
  const flat = (shape, depth, b = 0.012) => new THREE.ExtrudeGeometry(shape, { depth: depth - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, curveSegments: 10 }).translate(0, 0, -(depth / 2 - b)).rotateX(-Math.PI / 2).translate(0, -0.02, 0);
  const rim = new THREE.Shape(ring(R)); rim.holes.push(new THREE.Path(ring(R - 0.1).reverse())); P.next().add('metal', flat(rim, 0.17, 0.028), 'gold', { crease: 0.5 });
  const plate = new THREE.Shape(ring(R - 0.08)); // drops cut out where two petals meet, and a crescent behind every petal
  for (let k = 0; k < 5; k++) { const a = ((k + 0.5) / 5) * TAU, c = Math.cos(a), s = Math.sin(a), q = []; for (let i = 0; i < 22; i++) { const t = (i / 22) * TAU, l = 0.105 * Math.cos(t), w = 0.062 * Math.sin(t) * (1 + 0.55 * Math.cos(t)); q.push(new THREE.Vector2(c * (0.6 + l) - s * w, s * (0.6 + l) + c * w)); } plate.holes.push(new THREE.Path(q)); }
  P.next().add('metal', flat(plate, 0.08, 0.008), 'iron', { bias: -0.04 });
  for (const f of [1, -1]) {
    const up = (g) => { if (f < 0) g.rotateX(Math.PI); return g.translate(0, -0.02 + f * 0.044, 0); };
    for (let k = 0; k < 5; k++) {
      const a = -(k / 5) * TAU; P.next().add('petal', up(move(petal(0.16, 9, 8), Math.cos(a) * 0.24, 0, -Math.sin(a) * 0.24, 0, a, 0, 0.55)), 'petal', { aux: petalAux, bias: -0.06 });
      P.next().add('metal', up(tube(Array.from({ length: 6 }, (_, i) => V(Math.cos(a) * (0.3 + i * 0.06), 0.012 + 0.048 * (0.11 + i * 0.109) ** 2, -Math.sin(a) * (0.3 + i * 0.06))), (t) => 0.014 * (1 - t * 0.5), 5)), 'gold', { bias: 0.1 }); // vein
      for (const d of [-0.2, 0.2]) { const b = a + d; P.next().add('metal', up(new THREE.SphereGeometry(0.026, 8, 5).translate(Math.cos(b) * 0.55, 0.045, -Math.sin(b) * 0.55)), 'gold', { bias: 0.16 }); }
    }
  }

  // ---- grip: ray skin under a braided band that crosses itself on both faces
  const top = -0.44, foot = -2.78, body = (s) => { const k = (s - foot) / (top - foot), waist = 1 - 0.11 * Math.sin(k * Math.PI); return [0.238 * waist, 0.165 * waist]; };
  P.next().add('metal', oval([[top - 0.02, 0.24, 0.17], [top, 0.285, 0.21], [top + 0.05, 0.29, 0.215], [top + 0.06, 0.27, 0.197], [-0.24, 0.268, 0.195], [-0.23, 0.29, 0.215], [-0.17, 0.29, 0.215], [-0.16, 0.2, 0.1]]), 'iron', { bias: 0.02 });
  for (const y of [top + 0.025, -0.2]) P.next().add('metal', oval([[y - 0.03, 0.28, 0.2], [y - 0.024, 0.302, 0.226], [y + 0.024, 0.302, 0.226], [y + 0.03, 0.28, 0.2]]), 'gold');
  P.next().add('matte', oval(Array.from({ length: 24 }, (_, i) => { const s = lerp(foot, top, i / 23); return [s, ...body(s)]; })), 'skin', { bias: -0.16 });
  const grain = new THREE.IcosahedronGeometry(0.0235, 1); P.next();
  for (let j = 0, s = foot + 0.03; s < top; s += 0.041, j++) for (let i = 0; i < 13; i++) for (const f of [1, -1]) { // only the faces show it
    const x = (i - 6 + (j % 2) * 0.5) * 0.046, [a, b] = body(s), z = b * Math.sqrt(Math.max(0, 1 - (x / a) ** 2)); if (Math.abs(x) < a * 0.8) P.add('matte', grain.clone().scale(1, 1, 0.8).translate(x, s, z * f), 'skin', { bias: 0.02, keep: true });
  }
  const STEP = 0.195, n = Math.round((top - foot) / STEP), bandEnds = (top - foot) / n;
  const band = (from, to, face, over, seedling) => {
    const rows = []; for (let i = 0; i <= 26; i++) {
      const u = i / 26, a = u * Math.PI, c = Math.cos(a), s = lerp(from, to, smooth(0.12, 0.88, u)), mid = Math.exp(-(((u - 0.5) / 0.13) ** 2)), wide = bandEnds * 0.5 * (1 - 0.36 * Math.exp(-(((u - 0.5) / 0.2) ** 2))), [A, B] = body(clamp(s, foot, top));
      rows.push([-1, -0.72, 0, 0.72, 1].map((w, k) => { const lift = [0, 0.03, 0.036, 0.03, 0][k] + 0.012 + mid * (over ? 0.05 : 0.018) * (k % 4 ? 1 : 0.7), q = Math.sin(a); return [c * (A + lift), s + w * wide, (Math.abs(q) ** 0.87 * B + lift * q ** 0.5) * face]; }));
    }
    if (face > 0) rows.forEach((r) => r.reverse());
    P.next().add('weave', skin(rows, false), 'silk', { crease: 1.2, bias: over ? 0.09 : 0.03, aux: (v, x, y) => [(x * 2 - 1) * (face > 0 ? -1 : 1), y * 0.75 + seedling * 0.13, 0] });
  };
  for (const face of [1, -1]) { const shift = face > 0 ? 0 : 1; const at = (j) => foot + (j + 0.5) * bandEnds; if (shift) { band(at(0), at(0), face, false, 0); if ((n - shift) % 2) band(at(n - 1), at(n - 1), face, false, 1); } else if (n % 2) band(at(n - 1), at(n - 1), face, false, 1); for (let j = shift; j + 1 < n; j += 2) { band(at(j), at(j + 1), face, (j >> 1) % 2 === 0, j); band(at(j + 1), at(j), face, (j >> 1) % 2 === 1, j + 1); } }
  // ornaments under the band
  for (const [s, f] of [[foot + bandEnds * 8, 1], [foot + bandEnds * 5, -1]]) relief(P, 0.115, (g) => { g.rotateX((Math.PI / 2) * f).translate(0, s, (body(s)[1] + 0.022) * f); return g; });
  // blossoms on the collar of the grip
  for (const f of [1, -1]) for (const x of [-0.11, 0.1]) relief(P, x < 0 ? 0.075 : 0.06, (g) => g.rotateX((Math.PI / 2) * f).rotateY(x * 1.7 * f).translate(x, -0.3 + (x > 0 ? 0.03 : 0), 0.203 * f));

  // Small inset power cells sit proud of the grip on either face.
  for (const side of [1, -1]) for (let i = 0; i < 7; i++) {
    P.next().add('metal', new THREE.BoxGeometry(0.12, 0.042, 0.025).translate(0, -0.65 - i * 0.29, side * 0.225), 'gold', { bias: 0.25 });
  }
  // ---- cap, with the eyes the cord runs through
  P.next().add('metal', oval([[END, 0.02, 0.01], [END + 0.012, 0.15, 0.09], [END + 0.05, 0.235, 0.16], [END + 0.13, 0.272, 0.198], [foot - 0.03, 0.28, 0.206], [foot, 0.24, 0.17]]), 'iron', { bias: 0.03 });
  P.next().add('metal', oval([[foot - 0.045, 0.27, 0.196], [foot - 0.04, 0.298, 0.224], [foot + 0.005, 0.298, 0.224], [foot + 0.01, 0.27, 0.196]]), 'gold');
  for (const f of [1, -1]) { relief(P, 0.09, (g) => g.rotateX((Math.PI / 2) * f).translate(0, END + 0.18, 0.212 * f)); }
  P.next().add('metal', new THREE.TorusGeometry(0.075, 0.024, 8, 18).rotateY(0.2).translate(0, END - 0.055, 0), 'gold', { bias: 0.08, crease: 2 });
}

// the branch that has grown round the blade, and where its blossoms sit
// Returns the seats of the blossoms and the twigs, which bend by themselves: a twig is held at its root, the further out the more it gives.
export function branch(P) {
  const r = seeded(77), at = (s) => { const p = s * 1.85 + 0.9, k = 1 - 0.1 * s; return V(Math.cos(p) * (0.47 * k + 0.05), s, Math.sin(p) * (0.3 * k + 0.05)); }, seats = [], from = 0.24, to = 4.25, main = [], paths = { whole: null, twigs: [] }; // paths: the same branch as bare lines, for blocks.js
  for (let i = 0; i <= 100; i++) { const v = at(lerp(from, to, i / 100)); main.push(v.add(V(Math.sin(i * 0.9) * 0.012, 0, Math.cos(i * 1.3) * 0.012))); }
  const bark = (pts, a, b, twig) => P.next().add('bark', tube(pts, (t) => lerp(a, b, t) * (1 + 0.22 * Math.max(0, Math.sin(t * pts.length * 0.62)) ** 6), 8), 'bark', { aux: (v, x, y) => [Math.sin(x * TAU), y * pts.length * 0.1, 0], crease: 1.3, bias: 0.04, give: (y) => [twig, y * y] });
  // one piece from the root to the last twig: it comes up through an opening of the guard and spreads its foot there
  const foot = V(0.52, -0.1, 0.36), stem = new THREE.CatmullRomCurve3([foot, V(0.5, 0.06, 0.37), V(0.42, 0.18, 0.36), main[3], main[6]]).getPoints(14), whole = [...stem, ...main.slice(7)], thick = (t) => lerp(0.062, 0.022, t) * (1 + 0.5 * Math.max(0, 1 - t * 14));
  paths.whole = whole; P.next().add('bark', tube(whole, (t) => thick(t) * (1 + 0.2 * Math.max(0, Math.sin(t * 60)) ** 6), 9), 'bark', { aux: (v, x, y) => [Math.sin(x * TAU), y * whole.length * 0.1, 0], crease: 1.3, bias: 0.04 });
  const leaves = [];
  const out = (s) => { const v = at(s); return V(v.x, 0.12, v.z * 1.5).normalize(); };
  const twigs = [[0.66, 0.36, 0.3], [1.12, 0.26, -0.2], [1.62, 0.44, 0.42], [2.12, 0.26, 0.1], [2.56, 0.42, 0.35], [3.06, 0.3, -0.1], [3.5, 0.38, 0.4], [3.9, 0.24, 0.2]], ends = [];
  twigs.forEach(([s, len, rise], i) => {
    const a = at(s), o = out(s), side = V(-o.z, 0, o.x).multiplyScalar((i % 2 ? 1 : -1) * 0.5), end = a.clone().addScaledVector(o, len).addScaledVector(side, len).add(V(0, rise * len * 2, 0)), mid = a.clone().lerp(end, 0.5).add(V(0, -0.04, 0)).addScaledVector(o, 0.04), c = new THREE.QuadraticBezierCurve3(a, mid, end), pts = c.getPoints(12);
    paths.twigs.push(pts); bark(pts, 0.028, 0.013, i); ends.push(bend(end.clone())); const face = o.clone().multiplyScalar(0.8).add(V(side.x, 0.25 + r() * 0.4, side.z));
    seats.push({ twig: i, share: 1, at: end, face, size: 0.235 + r() * 0.07 }); if (i % 3 !== 1) seats.push({ twig: i, share: 0.25, at: pts[6].clone().addScaledVector(side, -0.16).addScaledVector(o, 0.05), face: o.clone().sub(side).add(V(0, r() - 0.3, 0)), size: 0.14 + r() * 0.035 });
    for (let k = 0; k < 2; k++) leaves.push(() => { // young leaves and buds, wherever no blossom is in the way
      const w = ((4 + k * 5) / 12) ** 2, give = () => [i, w], q = pts[4 + k * 5].clone(), turn = r() * TAU; if (seats.some((e) => e.at.distanceTo(q) < e.size * 0.9)) return; const g = petal(0.35, 5, 4).scale(0.19, 0.19, 0.1); move(g, 0, 0, 0, r() - 0.5, turn, 0.5 + r() * 0.5); g.translate(q.x, q.y, q.z); if ((i + k) % 2) P.next().add('leaf', g, 'leaf', { aux: petalAux, bias: -0.02, give });
      else { const b = q.clone().add(V((r() - 0.5) * 0.12, 0.13, (r() - 0.5) * 0.12)); P.next().add('bark', tube([q, q.clone().lerp(b, 0.5).add(V(0.01, 0, 0)), b], () => 0.009, 5), 'bark', { give }); P.next().add('matte', new THREE.SphereGeometry(0.042, 8, 7).scale(0.85, 1.25, 0.85).translate(b.x, b.y + 0.03, b.z), 'petal', { bias: 0.04, give }); }
    });
  });
  for (const s of [0.42, 0.9, 1.38, 1.88, 2.34, 2.8, 3.28, 3.7]) { const o = out(s); seats.push({ at: at(s).addScaledVector(o, thick((s - from) / (to - from)) + 0.045), face: o.add(V(0, r() * 0.3 - 0.08, 0)), size: 0.17 + r() * 0.07 }); }
  { const e = main.at(-1), u = V(0.1, 1, 0.1); seats.push({ at: e.clone().add(V(0, 0.03, 0)), face: u, size: 0.15 }); }
  leaves.forEach((f) => f());
  for (const q of seats) { const a = bend(q.at.clone()), b = bend(q.at.clone().addScaledVector(q.face.normalize(), 0.01)); q.at = a; q.face = b.sub(a).normalize(); }
  return { ends, paths, seats: seats.sort((a, b) => a.at.y - b.at.y) };
}
