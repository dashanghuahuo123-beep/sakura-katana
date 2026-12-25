// The katana a third time, cel shaded: light in two steps with a brushed edge, shade tinted violet, a warm rim, and ink lines round every part.
// It takes over shapes and movement of the pixel look; only surfaces and lines are new.
import * as THREE from 'three/webgpu';
import { Fn, abs, acos, atan, attribute, cameraPosition, clamp, dot, float, fract, fwidth, int, length, max, min, mix, modelWorldMatrix, mx_noise_float, normalLocal, normalWorld, normalize, positionLocal, positionWorld, reflect, select, shadow, sin, smoothstep, step, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { ID, LIGHT } from './look.js';
import { TIP } from './model.js';

const col = (c) => vec3(...new THREE.Color(c).toArray()), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const STYLE = { ink: '#061626', tint: '#326b8e', key: '#ddfaff', fill: '#203f61', rim: '#49ecf4', edge: 0.14, soft: 0.035, high: 0.8, paint: 0.2 };
const PAINT = { steel: '#427f9e', rose: '#38e9f2', petal: '#d36af3', gold: '#4bdfeb', silk: '#543b94', skin: '#3d546e', bark: '#166881', iron: '#1a304d', leaf: '#3eaccb', cord: '#a845ca' };

// A petal with two sides that meet in its rim, so that a line can be drawn round it. Grows along +x, its face up.
function petal() {
  const N = 9, M = 8, pos = [], aux = [], hull = [], idx = [], half = (t) => 0.5 * Math.sin(Math.min(1, t * 0.86 + 0.1) * Math.PI * 0.93) ** 0.72 * (0.32 + 0.68 * Math.min(1, t * 1.7)), at = (t, u, up) => { const lens = (1 - u * u) * Math.sin(Math.min(1, t + 0.02) * Math.PI) * 0.045; return V(t - 0.17 * Math.max(0, 1 - Math.abs(u) * 1.7) * t ** 7, 0.3 * (u * u * 0.4 * Math.sin(t * 2.6) + t * t * 0.55) + lens * up, u * half(t)); };
  for (const up of [1, -1]) for (let j = 0; j <= N; j++) for (let i = 0; i <= M; i++) { const t = j / N, u = (i / M) * 2 - 1, p = at(t, u, up), rim = i === 0 || i === M || j === N; pos.push(p.x, p.y, p.z); aux.push(t, u, up); const h = rim ? V(j === N ? 1 : 0.15, 0, j === N ? u * 0.6 : Math.sign(u)) : V(0, up, 0); h.normalize(); hull.push(h.x, h.y, h.z); }
  const n = (N + 1) * (M + 1); for (let s = 0; s < 2; s++) for (let j = 0; j < N; j++) for (let i = 0; i < M; i++) { const a = s * n + j * (M + 1) + i, b = a + 1, c = a + M + 1, d = c + 1; if (s) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aux', new THREE.Float32BufferAttribute(aux, 3)); g.setAttribute('tone', new THREE.Float32BufferAttribute(Array.from({ length: n * 2 }, () => [ID.petal, 0, 0]).flat(), 3)); g.setIndex(idx); g.computeVertexNormals();
  const o = new THREE.BufferGeometry(); o.setAttribute('position', g.attributes.position); o.setAttribute('normal', new THREE.Float32BufferAttribute(hull, 3)); o.setIndex(idx); return { g, o };
}
// The shape of the ink: the same surface, but at every place all faces that meet there push it one way, so that the line has no gaps at sharp edges
function hullOf(g) {
  const p = g.attributes.position, n = g.attributes.normal, tone = g.attributes.tone, sum = new Map(), key = (i) => `${Math.round(p.getX(i) * 2e3)},${Math.round(p.getY(i) * 2e3)},${Math.round(p.getZ(i) * 2e3)}`, keep = [], names = [];
  const at = (i) => names[i] ||= key(i); for (let i = 0; i < p.count; i++) { const s = sum.get(at(i)) || sum.set(at(i), Object.assign(V(), { known: [] })).get(at(i)), v = V(n.getX(i), n.getY(i), n.getZ(i)); if (!s.known.some((k) => k.dot(v) > 0.97)) { s.known.push(v); s.add(v); } } // every direction counts once, or a sharp edge leans to one side and its line covers the blade
  for (let i = 0; i < p.count; i++) if (tone.getX(i) !== ID.skin) keep.push(i); // the grain of the ray skin is too fine for lines
  const A = V(), B = V(), C = V(), F = V(); for (let k = 0; k < keep.length; k += 3) { const [a, b, c] = keep.slice(k, k + 3); A.fromBufferAttribute(p, a); B.fromBufferAttribute(p, b).sub(A); C.fromBufferAttribute(p, c).sub(A); F.fromBufferAttribute(n, a); if (B.cross(C).dot(F) < 0) { keep[k + 1] = c; keep[k + 2] = b; } } // only faces seen from behind are drawn, so all have to be wound the same way
  const o = new THREE.BufferGeometry(), pos = new Float32Array(keep.length * 3), nn = new Float32Array(keep.length * 3), f = g.attributes.flex, fl = f && new Float32Array(keep.length * 2);
  keep.forEach((i, k) => { const s = sum.get(at(i)), l = s.length() || 1; pos.set([p.getX(i), p.getY(i), p.getZ(i)], k * 3); nn.set(l > 1e-3 ? [s.x / l, s.y / l, s.z / l] : [n.getX(i), n.getY(i), n.getZ(i)], k * 3); if (fl) fl.set([f.getX(i), f.getY(i)], k * 2); });
  o.setAttribute('position', new THREE.BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); if (fl) o.setAttribute('flex', new THREE.BufferAttribute(fl, 2)); return o;
}

export function createCel(look, softly, { body: fromBody, dangle: fromDangle, rings, most }) {
  const U = look.U, ink = uniform(0.016), scene = new THREE.Scene(), sun = new THREE.DirectionalLight('#fff', 1); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -8.1, right: 8.1, top: 8.1, bottom: -8.1, near: 1, far: 30 }); sun.shadow.bias = -0.0013; sun.shadow.normalBias = 0.022; sun.shadow.filterNode = softly; sun.position.copy(LIGHT).multiplyScalar(14); scene.add(sun, sun.target);
  const data = new Uint8Array(16 * 4); for (const [k, i] of Object.entries(ID)) { const c = new THREE.Color(PAINT[k] || '#ffffff').getRGB(new THREE.Color(), THREE.SRGBColorSpace); data.set([c.r * 255, c.g * 255, c.b * 255, 255].map(Math.round), i * 4); } const pots = new THREE.DataTexture(data, 16, 1); pots.colorSpace = THREE.SRGBColorSpace; pots.needsUpdate = true;
  const tone = attribute('tone', 'vec3'), aux = attribute('aux', 'vec3'), L = vec3(...LIGHT.toArray()), lit = shadow(sun), paint = (k) => col(PAINT[k]), base = () => texture(pots, vec2(tone.x.add(0.5).div(16), 0.5)).rgb.mul(tone.y.clamp(-0.2, 0.2).mul(1.1).add(1));
  const line = (x, wide) => { const w = fwidth(x).max(1e-5); return smoothstep(w, 0, abs(x).sub(max(float(wide), w.mul(0.45)))); }, over = (x) => { const w = fwidth(x).max(1e-5); return smoothstep(w.mul(-0.7), w.mul(0.7), x); }; // a drawn line, and a hard edge at 0, both smooth by one pixel
  const again = (v, at, half) => { const w = fwidth(v).max(1e-5); return smoothstep(w.mul(-0.7), w.mul(0.7), max(float(half), w.mul(0.5)).sub(abs(fract(v).sub(at)))); }; // a stripe in every unit of v; measured on v itself, because fract jumps and would leave a dotted seam
  // two steps of light, a third one where it hits full on, and a rim against the dark
  const N0 = normalize(normalWorld), eye = normalize(cameraPosition.sub(positionWorld));
  const light = (b, { gloss = 0.16, seed = 0, tint = col(STYLE.tint), paint: brush = STYLE.paint } = {}) => {
    const n = dot(N0, L).add(mx_noise_float(positionLocal.mul(vec3(3.1, 2.3, 3.1)).add(seed)).mul(brush)), sh = smoothstep(0.3, 0.7, lit), t = smoothstep(STYLE.edge - STYLE.soft, STYLE.edge + STYLE.soft, n).mul(sh), h = smoothstep(STYLE.high - STYLE.soft, STYLE.high + STYLE.soft, n).mul(sh), f = dot(N0, eye).max(0).oneMinus();
    return mix(b.mul(tint), b.mul(col(STYLE.key)), t).add(b.mul(h).mul(gloss)).add(b.mul(col(STYLE.fill)).mul(t.oneMinus()).mul(0.45)).add(col(STYLE.rim).mul(smoothstep(0.68, 0.74, f)).mul(N0.y.mul(0.5).add(0.5)).mul(b.add(0.12)).mul(0.4));
  };
  const make = (fn, { flex = false, side = THREE.DoubleSide } = {}) => { const m = new THREE.MeshBasicNodeMaterial({ side }); if (flex) { const f = attribute('flex', 'vec2'); m.positionNode = positionLocal.add(U.twigs.element(int(f.x.add(0.5))).mul(f.y)); } m.colorNode = Fn(fn)(); return m; };
  const lines = (flex) => { const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide }), out = normalize(normalLocal).mul(ink); if (flex) { const f = attribute('flex', 'vec2'); m.positionNode = positionLocal.add(U.twigs.element(int(f.x.add(0.5))).mul(f.y)).add(out); } else m.positionNode = positionLocal.add(out); m.colorNode = col(STYLE.ink); return m; };
  // polished metal: one hard dark band and one hard light band that slide over it as it turns
  const metal = (b, brush = STYLE.paint, wavy = 1) => { const warm = step(abs(tone.x.sub(ID.gold)), 0.5); const R = reflect(eye.negate(), N0).toVar(), q = R.y.add(R.x.mul(0.45)).add(sin(positionLocal.y.mul(5).add(R.x.mul(4))).mul(0.05 ).mul(wavy)).toVar(), c = light(b, { gloss: 0.1, paint: brush, tint: mix(col(STYLE.tint), col('#b9785a'), warm) }).toVar(); c.assign(mix(c, c.mul(vec3(0.8, 0.6, 0.5)), smoothstep(-0.18, -0.22, q).mul(smoothstep(-0.62, -0.58, q)))); const hit = dot(R, L).add(sin(positionLocal.y.mul(9).add(positionLocal.x.mul(7)).add(R.x.mul(6))).mul(0.1)).toVar(), on = smoothstep(0.3, 0.7, lit); c.assign(mix(c, mix(b, vec3(1, 0.92, 0.7), 0.42), smoothstep(0.74, 0.77, hit).mul(on))); c.assign(mix(c, vec3(1, 0.98, 0.9), smoothstep(0.93, 0.95, hit).mul(on).mul(0.85))); return c; };
  const pass = (c, s, g, k = 1) => { const q = look.run(s, g); return mix(mix(c, c.mul(1.18).add(vec3(0.2, 0.13, 0.16)), smoothstep(0.42, 0.47, q.glow.mul(k)).mul(0.75)), vec3(1, 0.98, 0.96), clamp(q.core.add(q.lead), 0, 1).mul(k)); };

  const solid = () => light(base()), kinds = {
    matte: make(solid), petal: null,
    metal: make(() => { const p = positionLocal, x = p.x.add(0.12), far = length(vec2(x, p.z)), guard = step(abs(p.y), 0.13).mul(step(0.5, far)), a = acos(clamp(x.mul(-0.8).add(p.z.mul(0.6)).div(max(far, 0.01)), -1, 1)), inside = guard.mul(step(far, 0.7)), b = base().mul(mix(float(1), select(tone.x.sub(ID.iron).abs().lessThan(0.5), float(0.32), float(0.8)), inside)), c = metal(b).toVar(); return mix(pass(c, p.y.add(p.x.mul(0.45)).add(p.z.mul(0.3)), U.sweep, 0.9), pass(c, a, U.ring, 0.9), guard); }),
    filed: make(() => { const p = positionLocal, c = metal(base(), 0, 0).toVar(); c.assign(mix(c, c.mul(vec3(0.8, 0.62, 0.45)), again(p.y.add(p.x.mul(0.8)).mul(10), 0.5, 0.03).mul(0.55))); return pass(c, p.y.add(p.x.mul(0.45)), U.sweep, 0.9); }),
    charm: make(() => pass(metal(base()), positionLocal.y.negate().add(positionLocal.x.mul(0.5)), U.charm, 0.9)),
    // silk band: aux.x across it (-1 to 1), aux.y along it
    weave: make(() => { const b = base().toVar(), x = aux.x; b.assign(mix(b, b.mul(1.45).add(vec3(0.05, 0.01, 0.04)), over(float(0.34).sub(abs(x.add(0.28)))))); const c = light(b).toVar(); return mix(c, col(STYLE.ink), max(line(abs(x).sub(0.78), 0.02), line(x.sub(0.16), 0.012).mul(0.55)).mul(0.6)); }),
    rope: make(() => { const b = base(), k = over(fract(aux.y.mul(9).add(aux.x)).sub(0.55)); return light(mix(b, b.mul(0.68), k)); }), strand: make(() => light(mix(base(), base().mul(0.72), over(aux.y.sub(0.78).add(aux.x.mul(0.1)))))),
    blade: make(() => {
      const d = aux.x, s = aux.y, R = reflect(eye.negate(), N0).toVar(), face = step(aux.z, 0.5), tip = smoothstep(TIP - 1.5, TIP - 0.05, s).oneMinus().toVar(), wave = sin(s.mul(2.9)).mul(0.017).add(sin(s.mul(6.7).add(1)).mul(0.008)).add(0.13).mul(tip).toVar(), sh = smoothstep(0.3, 0.7, lit), day = smoothstep(-0.02, 0.05, dot(N0, L).add(mx_noise_float(vec2(s.mul(1.1), d.mul(6))).mul(0.1))).mul(sh).toVar();
      // the body in two calm tones that change along a brushed line, over it slanting gloss that slides as the sword turns
      const body = mix(col('#183f61'), col('#3c7592'), over(sin(s.mul(0.8).add(R.x.mul(3))).mul(0.05).add(0.235).sub(d))), lie = modelWorldMatrix.mul(vec4(0, 0, 1, 0)).xyz.toVar(), slide = s.add(d.mul(1.9)).add(lie.x.mul(6)).add(lie.y.mul(3)).toVar() /* the same for the whole blade, or the facets break the glint to pieces */, q = slide.mul(0.19).toVar(), gloss = max(again(q, 0.4, 0.05), max(again(q, 0.49, 0.012), again(q, 0.86, 0.022)));
      const b = mix(select(aux.z.greaterThan(1.5), col('#142d4e'), col('#225272')), body, face).toVar(); b.assign(mix(b, col('#a6f8ff'), gloss.mul(0.72)));
      b.assign(mix(b, mix(col('#68d7e9'), col('#c9ffff'), over(wave.mul(0.42).add(sin(s.mul(1.7)).mul(0.012)).sub(d))), over(wave.sub(d)).mul(face)));
      const c = mix(b.mul(col('#a48cc0')), b, day).toVar(); const ridge = s.sub(d.mul(0.42)).sub(TIP - 1.36).toVar(); c.assign(mix(c, c.mul(1.16).add(0.03), over(ridge).mul(step(aux.z, 1.5)))); c.assign(mix(c, col('#24f0ee'), line(d.sub(wave), 0.0075).mul(face).mul(smoothstep(0.02, 0.3, tip)))); c.assign(mix(c, col('#f1ecff'), line(ridge, 0.007).mul(step(aux.z, 1.5)).mul(0.9)));
      const deep = step(0.5, aux.z).mul(step(aux.z, 1.5)).mul(step(0.55, s)).mul(step(s, 8.6)); c.assign(mix(c, col('#081a35'), line(d.sub(0.378), 0.011).mul(deep).mul(smoothstep(8.6, 8, s)))); c.assign(mix(c, col('#79e5eb'), line(d.sub(0.345), 0.006).mul(0.85).mul(smoothstep(TIP - 1.4, TIP - 1.9, s))));
      // gold inlay, the same drawing as in the pixel look, with a thin line of ink round it
      const inlay = look.inlay(s, d, (w) => float(w)).toVar(), w = fwidth(inlay).max(1e-5), gold = smoothstep(w, 0, inlay).mul(face), bed = smoothstep(w, 0, inlay.sub(max(0.011, w))).mul(face); c.assign(mix(c, col('#103952'), bed.mul(0.8))); c.assign(mix(c, mix(col('#27afcf'), col('#9bffff'), day), gold));
      // lights: a slanted band with a hard edge and a bright head, and a comet along the cutting edge
      const slant = s.add(d.mul(1.15)).sub(aux.z.mul(0.12)), p = look.run(slant, U.sweep), cx = s.sub(U.edge.x), comet = select(cx.greaterThan(0), smoothstep(1.3, 0, cx).pow(2.4), smoothstep(1, 0, cx.negate().div(U.edge.y)).pow(1.6)).mul(U.edge.z);
      c.assign(mix(c, c.mul(1.1).add(vec3(0.17, 0.13, 0.17)), smoothstep(0.4, 0.44, p.glow).mul(0.8))); c.assign(mix(c, vec3(1), clamp(p.core.add(p.lead.mul(0.9)).add(p.streaks.mul(0.55)), 0, 1)));
      c.assign(mix(c, vec3(1), max(over(float(0.016).sub(d)), over(comet.mul(0.13).sub(d).sub(0.002)).mul(step(0.02, comet))).mul(face))); return c;
    }),
  };
  const petals = make(() => { // aux: along (0..1), across (-1..1), which side
    const t = aux.x, u = abs(aux.y), b = mix(col('#e9a8ff'), col('#7e59db'), over(t.negate().add(0.7).add(u.mul(0.14)))).toVar(); b.assign(mix(b, col('#6b2cc3'), over(float(0.33).sub(t).sub(u.mul(0.12)).add(sin(aux.y.mul(9)).mul(0.035))))); b.assign(mix(b, col('#cd7fff'), max(line(aux.y, 0.012), line(u.sub(t.mul(0.42)), 0.012)).mul(step(t, 0.72)).mul(0.65))); return light(mix(b, b.mul(0.86), step(aux.z, 0)), { gloss: 0.06 });
  });
  const gives = { bark: make(() => { const b = base(), n = mx_noise_float(vec3(aux.x.mul(2), aux.y.mul(3), 2)); return mix(light(b), light(b).mul(0.6), again(aux.y.mul(2.6).add(n.mul(0.4)), 0.5, 0.02).mul(step(0, n.add(0.15))).mul(0.8)); }, { flex: true }), leaf: make(() => { const b = base(); return mix(light(b), light(b).mul(0.72), line(aux.y, 0.03)); }, { flex: true }), matte: make(solid, { flex: true }) };

  const sword = new THREE.Group(), body = new THREE.Group(), dangle = new THREE.Group(), air = new THREE.Group(), stiff = lines(false), soft = lines(true), follow = []; sword.add(body); scene.add(sword, dangle, air);
  const put = (home, geo, mat, inkGeo, inkMat, from = null, n = 0) => { for (const [g, m, shade] of [[geo, mat, true], [inkGeo, inkMat, false]]) { if (!g) continue; const q = from?.isInstancedMesh || n ? new THREE.InstancedMesh(g, m, n || from.count) : new THREE.Mesh(g, m); if (from?.isInstancedMesh) q.instanceMatrix = from.instanceMatrix; else if (from) follow.push([from, q]); else if (n) q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); q.castShadow = q.receiveShadow = shade; q.frustumCulled = false; home.add(q); if (n) leaves.push(q); } }, leaves = [];
  const kind = new Map([...Object.keys(kinds).map((k) => [look[k], [kinds[k], stiff]]), ...Object.keys(look.growing).map((k) => [look.growing[k], [gives[k], soft]])]), leaf = petal();
  for (const [from, home] of [[fromBody, body], [fromDangle, dangle]]) from.traverse((o) => { if (!o.isMesh) return; if (rings.includes(o)) return put(home, leaf.g, petals, leaf.o, stiff, o); const [m, l] = kind.get(o.material) || []; const moving = o.geometry.attributes.position.usage === THREE.DynamicDrawUsage; put(home, o.geometry, m || (o.material === look.petal ? petals : kinds.matte), moving || o.isInstancedMesh ? o.geometry : hullOf(o.geometry), l || stiff, o); });
  put(air, leaf.g, petals, leaf.o, stiff, null, most);
  const M = new THREE.Matrix4(), P = V(), S = V();
  return { scene, sword, body, dangle, air, ink, hang() { for (const [a, b] of follow) { b.position.copy(a.position); b.quaternion.copy(a.quaternion); } }, begin() { for (const q of leaves) q.count = 0; }, petal(p, q, size) { P.set(-0.5, 0, 0).applyQuaternion(q).multiplyScalar(size).add(p); M.compose(P, q, S.setScalar(size)); for (const l of leaves) if (l.count < most) l.setMatrixAt(l.count++, M); }, end() { for (const q of leaves) q.instanceMatrix.needsUpdate = true; } };
}
