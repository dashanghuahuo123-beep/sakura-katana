// One katana in three dimensions, drawn as pixel art, in front of the flat studio wall. Drag turns it, the wheel zooms, a double click puts it back.
import * as THREE from 'three/webgpu';
import { Fn, float, texture, vec2 } from 'three/tsl';
import { paintBackdrop } from '../stage.js';
import { STUDIO } from '../../studio.js';
import { clamp, smooth } from '../forge.js';
import { createLook, ID, LIGHT } from './look.js';
import { createPost } from './post.js';
import { createPetals } from './petals.js';
import { createBlocks } from './blocks.js';
import { createCel } from './cel.js';
import { createSwitch, createViews } from '../switch.js';
import { END, Parts, TIP, bend, branch, forge, petal, seeded } from './model.js';

const PIXEL = 2, LENS = 17, VIEW = 8.9, TURN = 0.24, ROUND = Math.PI / TURN, START = -0.95; // art pixel in CSS pixels; field of view; world units in the height of the window; how fast it turns by itself; seconds from one great moment to the next: always when a broad face comes round
const WALL = { floor: '#131c34', far: '#070b1b', line: '#11102b', lineStrength: 0.76 }; // a dark grey with a breath of the plum and pink of the sword; the lines are darker than the wall
// the edge of a shadow on the sword itself: sixteen fixed looks round the place, so it is wide and even and never sparkles
const softly = Fn(({ depthTexture, shadowCoord, shadow }) => { let sum = float(0); for (let i = 0; i < 16; i++) { const a = i * 2.39996, r = (Math.sqrt((i + 0.5) / 16) * 6) / 2048; sum = sum.add(texture(depthTexture, shadowCoord.xy.add(vec2(Math.cos(a) * r, Math.sin(a) * r))).compare(shadowCoord.z)); } return sum.div(16); });
const TAU = Math.PI * 2, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rand = (a, b) => a + Math.random() * (b - a), MIDDLE = (TIP + END) / 2;
const spring = (t) => (t <= 0 ? 0 : 1 - Math.exp(-4.2 * t) * Math.cos(5.5 * t));

export default function create({ still = false, solo = false } = {}) {
  const renderer = new THREE.WebGPURenderer({ antialias: false, alpha: true, forceWebGL: new URLSearchParams(location.search).has('webgl'), powerPreference: 'high-performance' });
  const cv = renderer.domElement; cv.className = 'flat turn'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'A cyberpunk katana with cyan circuitry, holographic blossoms and a neon edge, in 3D. Drag to turn it, scroll to zoom, double click to put it back.' + (solo ? '' : ' Escape for the menu.'));
  renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; document.body.append(cv);

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(LENS, 1, 14, 74), sun = new THREE.DirectionalLight('#fff', 1);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -8.1, right: 8.1, top: 8.1, bottom: -8.1, near: 1, far: 30 }); sun.shadow.bias = -0.0013; sun.shadow.normalBias = 0.018; sun.shadow.filterNode = softly; sun.position.copy(LIGHT).multiplyScalar(14); scene.add(sun, sun.target);
  const look = createLook(sun), sword = new THREE.Group(), body = new THREE.Group(), P = new Parts(), G = new Parts(true), dangle = new THREE.Group(); body.position.y = -MIDDLE; sword.add(body); scene.add(sword, dangle); // dangle: cord and tassel
  forge(P); const { seats, ends, paths } = branch(G); body.add(P.build(look), G.build(look.growing));

  // ---- blossoms: five loose petals each, so that they can close and open
  const tint = (g, ramp, bias, part, aux) => { const n = g.attributes.position.count, t = new Float32Array(n * 3), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { t.set([ID[ramp], bias, part], i * 3); a.set(aux(i, g), i * 3); } g.setAttribute('tone', new THREE.BufferAttribute(t, 3)); g.setAttribute('aux', new THREE.BufferAttribute(a, 3)); return g; };
  const petalGeo = (cup, part) => { const g = petal(cup, 5, 4); g.computeVertexNormals(); return tint(g, 'petal', 0, part, (i, q) => [q.attributes.uv.getY(i), q.attributes.uv.getX(i) * 2 - 1, 0]); };
  const herd = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); return m; };
  // neighbouring petals are different parts, which draws the line between them
  const rings = [0, 1, 2, 3, 4].map((k) => { const m = herd(petalGeo(0.3, 100 + k), look.petal, seats.length); body.add(m); return m; });
  const hearts = herd(tint(new THREE.SphereGeometry(0.15, 8, 6), 'gold', 0.1, 106, () => [0, 0, 0]), look.matte, seats.length * 6); body.add(hearts);
  const r = seeded(5), blooms = seats.map((s, i) => ({ ...s, i, q: new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), s.face).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), r() * TAU)), phase: r() * TAU }));
  const M = new THREE.Matrix4(), B = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = V(), A = V(), C = V();
  // ---- what gives way when the sword is swung. Every twig and every blossom is a small weight on a spring: it stays behind, swings past and comes to rest.
  // Worked out in small equal steps between the last pose and this one, so that it feels the same at every frame rate.
  const weight = (at, stiff, most) => ({ at, stiff, most, p: V(), v: V(), was: V(), now: V(), lag: V(), pull: 0 }), QI = new THREE.Quaternion(), D1 = V(), D2 = V();
  const twigs = ends.map((e, i) => weight(e, 70 + i * 6, 0.24)), heads = blooms.map((b) => weight(b.at.clone().addScaledVector(b.face, 0.35), 48 + r() * 34, 0.3)), springs = [...twigs, ...heads];
  function give(dt, t, fresh) {
    QI.copy(sword.quaternion).invert(); const n = Math.max(1, Math.ceil(dt / 0.005)), h = dt / n;
    springs.forEach((w, i) => {
      w.was.copy(w.now); w.now.copy(w.at); w.now.y -= MIDDLE; w.now.applyQuaternion(sword.quaternion); if (fresh || !dt) { if (fresh) { w.p.copy(w.now); w.v.set(0, 0, 0); w.was.copy(w.now); } } else {
        D2.copy(w.now).sub(w.was).divideScalar(dt); // speed of the place it is fixed to
        for (let k = 1; k <= n; k++) { D1.copy(w.was).lerp(w.now, k / n).sub(w.p).multiplyScalar(w.stiff).addScaledVector(w.v, -4.2).addScaledVector(D2, 3.4); w.v.addScaledVector(D1, h); w.p.addScaledVector(w.v, h); }
      }
      w.lag.copy(w.p).sub(w.now); w.pull = w.lag.length(); w.lag.multiplyScalar(w.most / (w.most + w.pull)).applyQuaternion(QI); // the further, the harder it holds against
      if (!still) { w.lag.x += Math.sin(t * 1.1 + i * 1.7) * 0.012; w.lag.z += Math.cos(t * 0.9 + i * 2.3) * 0.012; } // a breath of wind
    });
    twigs.forEach((w, i) => look.U.twigs.array[i].copy(w.lag));
  }
  const TILT = new THREE.Quaternion(), F0 = V(), P0 = V();
  function flowers(t, beat) {
    for (const b of blooms) {
      const wait = beat < 0 ? 9 : beat - 0.55 - b.i * 0.055, open = beat < 0 ? 1 : wait < 0 ? 1 - smooth(0, 0.35, beat - b.i * 0.012) : clamp(spring(wait * 1.6), 0, 1.25);
      const nod = still ? 0 : 1, size = b.size * (0.62 + 0.38 * open), w = heads[b.i], shake = Math.min(w.pull, 0.5);
      P0.copy(b.at); if (b.twig !== undefined) P0.addScaledVector(twigs[b.twig].lag, b.share);
      TILT.setFromUnitVectors(b.face, F0.copy(b.face).addScaledVector(w.lag, 2.3).normalize());
      E.set(Math.sin(t * 1.7 + b.phase) * 0.07 * nod, 0, Math.cos(t * 1.3 + b.phase * 2) * 0.07 * nod); B.compose(P0, Q.copy(TILT).multiply(b.q).multiply(QI.setFromEuler(E)), S.setScalar(size));
      for (let k = 0; k < 5; k++) { E.set(0, (k / 5) * TAU, 1.28 - 1.12 * open + Math.sin(t * 2.3 + b.phase + k * 1.9) * 0.05 * nod + Math.sin(t * 11 + b.phase + k * 2.4) * 0.3 * shake + shake * 0.35, 'YZX'); rings[k].setMatrixAt(b.i, M.compose(A.set(0, k * 0.012, 0), Q.setFromEuler(E), S.setScalar(1)).premultiply(B)); }
      for (let k = 0; k < 6; k++) { const a = (k / 5) * TAU + 0.6; if (k === 5) M.compose(A.set(0, 0.06, 0), Q.identity(), S.setScalar(1)); else M.compose(A.set(Math.cos(a) * 0.27, 0.2, Math.sin(a) * 0.27), Q.identity(), S.setScalar(0.42)); hearts.setMatrixAt(b.i * 6 + k, M.premultiply(B)); }
    }
    for (const m of [...rings, hearts]) m.instanceMatrix.needsUpdate = true;
  }

  // ---- petals in the air
  const MOST = 90, blocks = createBlocks(look.U, softly, { paths, rings, hearts, most: MOST }), air = createPetals(MOST), fly = [], rest3 = V(); let due = 0, loose = 0; // rest3: what the sword stands beside the grid of the art pixels, in the world
  function drift(dt, t, beat) {
    due += dt * (still ? 0 : 1.5); if (due > 1) { due--; if (fly.length < 22) { const b = blooms[Math.floor(Math.random() * blooms.length)]; fly.push({ p: body.localToWorld(b.at.clone()), v: V(rand(-0.3, 0.1), -0.1, rand(-0.2, 0.2)), a: rand(0, TAU), age: 0, life: rand(6, 10), s: rand(0.1, 0.16) }); } }
    // a hard swing shakes petals loose
    loose = Math.max(0, loose - dt); if (dt && !loose && fly.length < 38) { const i = Math.floor(Math.random() * heads.length), w = heads[i]; if (w.pull > 0.34) { loose = 0.08; fly.push({ p: body.localToWorld(blooms[i].at.clone()), v: w.v.clone().multiplyScalar(0.22).clampLength(0, 2.2), a: rand(0, TAU), age: 0, life: rand(4, 7), s: rand(0.1, 0.17) }); } }
    if (beat > 0.35 && beat < 1.9 && fly.length < MOST - 2) for (let k = 0; k < (dt > 0 ? 1 : 0); k++) fly.push({ swirl: rand(0, TAU), up: rand(-0.6, 1.6), reach: rand(0.75, 1.25), speed: rand(2.6, 4), a: rand(0, TAU), age: 0, life: rand(1.9, 2.7), s: rand(0.12, 0.2), p: V(), v: V() });
    for (let i = fly.length - 1; i >= 0; i--) {
      const f = fly[i]; f.age += dt; if (f.age > f.life) { fly.splice(i, 1); continue; }
      if (f.swirl !== undefined) { // winds up round the blade, then goes its own way
        const k = f.age, an = f.swirl + k * 4.6, s = f.up + k * f.speed, w = f.reach * (0.8 + k * 0.22); C.copy(f.p); bend(A.set(Math.cos(an) * w, s, Math.sin(an) * w)); body.localToWorld(A).add(rest3); f.p.copy(A); if (dt) f.v.copy(A).sub(C).divideScalar(dt).multiplyScalar(0.35);
        if (s > TIP - 0.4 || f.age > f.life - 0.3) { delete f.swirl; f.age = 0; f.life = rand(2, 4); }
      } else { f.v.x += (-0.42 + Math.sin(t * 0.9 + f.a) * 0.5 - f.v.x) * dt * 1.2; f.v.y += (-0.5 + Math.cos(t * 1.9 + f.a * 2) * 0.3 - f.v.y) * dt * 1.2; f.v.z += (Math.cos(t * 1.1 + f.a) * 0.4 - f.v.z) * dt * 1.2; f.p.addScaledVector(f.v, dt); }
    }
    air.begin(); for (const o of more()) { o.begin(); o.air.position.set(camera.position.x + pan.x, camera.position.y + pan.y, 0); } const view = { camera, w, h, dx: (pan.x + camera.position.x) / unit, dy: -(pan.y + camera.position.y) / unit };
    for (const f of fly) { const turning = f.swirl !== undefined; E.set(t * 1.9 + f.a, t * 1.2 + f.a * 2, Math.sin(t * 2.4 + f.a) * 1.1); const size = f.s * smooth(0, 0.25, f.age + (turning ? 0 : 1)) * smooth(0, 0.6, f.life - f.age + (turning ? 1 : 0)); air.add(f.p, Q.setFromEuler(E), size, view); for (const o of more()) o.petal(f.p, Q, size); }
    air.end(); for (const o of more()) o.end();
  }

  let cel = null; const more = () => [blocks, cel]; // the other looks; each has the same handles

  // ---- cord and tassel: a chain that hangs from the cap, whichever way the sword is held
  const LINKS = 13, FRINGE = 7, ALL = LINKS + FRINGE, REST = 0.062, chain = Array.from({ length: ALL }, () => ({ p: V() })), hook = V(), axisA = V(), axisB = V();
  const strip = (rows, ring, ramp, mat, part, aux) => { // a tube whose points are set anew in every frame
    const n = rows * ring, g = new THREE.BufferGeometry(), idx = [], t = new Float32Array(n * 3), a = new Float32Array(n * 3); for (let j = 0; j < rows; j++) for (let i = 0; i < ring; i++) { t.set([ID[ramp], 0, part], (j * ring + i) * 3); a.set(aux(i / (ring - 1), j), (j * ring + i) * 3); if (j < rows - 1 && i < ring - 1) { const b = j * ring + i; idx.push(b, b + ring, b + 1, b + 1, b + ring, b + ring + 1); } }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('tone', new THREE.BufferAttribute(t, 3)); g.setAttribute('aux', new THREE.BufferAttribute(a, 3)); g.setIndex(idx);
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; dangle.add(m); return { g, rows, ring };
  };
  const cord = strip(LINKS + 1, 9, 'cord', look.rope, 120, (u, j) => [u, j * REST * 1.6, 0]), threads = Array.from({ length: 24 }, (_, i) => ({ s: strip(FRINGE + 1, 5, 'cord', look.strand, 121 + i, (u, j) => [(i * 0.37) % 1, j / FRINGE, 0]), a: i * 2.39996, r: Math.sqrt((i + 0.5) / 24), l: 0.86 + ((i * 0.617) % 1) * 0.2 }));
  const fit = (geo, ramp, mat, part) => { const m = new THREE.Mesh(tint(geo, ramp, 0.06, part, (i, g) => [0, g.attributes.position.getY(i), 0]), mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; dangle.add(m); return m; };
  const bead = fit(new THREE.SphereGeometry(0.088, 16, 12), 'petal', look.charm, 150), collar = [fit(new THREE.CylinderGeometry(0.075, 0.1, 0.13, 16, 1), 'gold', look.charm, 151), fit(new THREE.TorusGeometry(0.098, 0.022, 8, 18).rotateX(Math.PI / 2), 'gold', look.charm, 152)], knot = fit(new THREE.SphereGeometry(0.062, 12, 9), 'cord', look.matte, 153);
  // Three heavy pendulums, one below the other; the links lie on the curve through them. Nothing is pushed apart or pulled together, so the cord cannot stretch, fold, whip or tremble.
  // Measured from the middle of the sword, so its floating does not tug at the cord.
  const KNEES = 3, PART = ALL * REST / KNEES, FALL = 13, knees = Array.from({ length: KNEES }, () => ({ d: V(0, -1, 0), v: V(), p: V() })), hookWas = V(), haste = V(), hasteWas = V(), tug = V();
  const spot = (out, y) => { bend(out.set(0, y, 0)); out.y -= MIDDLE; return out.applyQuaternion(sword.quaternion); };
  const clear = (p, room) => { const u = D1.copy(p).sub(axisA).dot(axisB); if (u < 0 || u > 3) return false; D1.addScaledVector(axisB, -u); if (D1.lengthSq() < 4e-4) D1.z += 0.03; const d = D1.length(), min = room * smooth(0, 0.25, u); if (d >= min) return false; p.addScaledVector(D1, (min - d) / d); return true; }; // out of the grip, towards the viewer when in doubt
  function hang(dt, t, fresh) {
    hookWas.copy(hook); spot(hook, END - 0.12); spot(axisA, END); spot(axisB, 0.2).sub(axisA).normalize();
    if (fresh) { hookWas.copy(hook); haste.set(0, 0, 0); for (const k of knees) { k.d.set(0, -1, 0); k.v.set(0, 0, 0); } }
    if (dt) {
      hasteWas.copy(haste); haste.lerp(D2.copy(hook).sub(hookWas).divideScalar(dt), 1 - Math.exp(-dt * 22)); tug.copy(haste).sub(hasteWas).divideScalar(dt).multiplyScalar(-0.55).clampLength(0, 20).addScaledVector(haste, -1.3); // the jerk of the hand, softened, and the air it is dragged through
      const n = Math.ceil(dt / 0.004), h = dt / n;
      for (let m = 0; m < n; m++) {
        C.copy(hook);
        knees.forEach((k, i) => {
          D2.copy(tug).multiplyScalar(1 - i * 0.12); D2.y -= FALL; if (!still) { D2.x += Math.sin(t * 1.3 + i * 0.7) * 0.5; D2.z += Math.cos(t * 0.9 + i * 0.6) * 0.4; }
          if (i) D2.addScaledVector(knees[i - 1].d, 16); if (i < KNEES - 1) D2.addScaledVector(knees[i + 1].d, 9); // silk is stiff: each part keeps to its neighbours
          D2.addScaledVector(k.d, -D2.dot(k.d)); k.v.addScaledVector(D2, h).multiplyScalar(1 / (1 + 3.4 * h)).clampLength(0, 7);
          D2.copy(k.d); k.d.addScaledVector(k.v, h).normalize(); k.p.copy(C).addScaledVector(k.d, PART);
          if (clear(k.p, 0.36 + i * 0.04)) { k.d.copy(k.p).sub(C).normalize(); const into = k.v.dot(D1) / D1.lengthSq(); if (into < 0) k.v.addScaledVector(D1, -into); }
          k.v.addScaledVector(k.d, -k.v.dot(k.d)); C.addScaledVector(k.d, PART);
        });
      }
    }
    chain[0].p.copy(hook);
    for (let i = 1; i < ALL; i++) { const x = clamp(((i - 0.5) / ALL) * KNEES - 0.5, 0, KNEES - 1.001), k = Math.floor(x); D2.copy(knees[k].d).lerp(knees[k + 1].d, smooth(0, 1, x - k)).setLength(REST); chain[i].p.copy(chain[i - 1].p).add(D2); }
    for (let i = 3; i < ALL; i++) clear(chain[i].p, 0.32 + 0.1 * smooth(LINKS - 3, LINKS + 1, i));
    dangle.position.copy(sword.position);
    const F = V(), U1 = V(), W1 = V(0, 0, 1), frames = chain.map((c, i) => { F.copy(chain[Math.min(i + 1, ALL - 1)].p).sub(chain[Math.max(i - 1, 0)].p).normalize(); U1.crossVectors(F, W1).normalize(); W1.crossVectors(U1, F).normalize(); return { p: c.p, f: F.clone(), u: U1.clone(), w: W1.clone() }; });
    const write = ({ g, rows, ring }, at, radius) => { const p = g.attributes.position, nn = g.attributes.normal; for (let j = 0; j < rows; j++) { const f = at(j, A), rr = radius(j); for (let i = 0; i < ring; i++) { const a = (i / (ring - 1)) * TAU, c = Math.cos(a), s = Math.sin(a), x = f.u.x * c + f.w.x * s, y = f.u.y * c + f.w.y * s, z = f.u.z * c + f.w.z * s; p.setXYZ(j * ring + i, A.x + x * rr, A.y + y * rr, A.z + z * rr); nn.setXYZ(j * ring + i, x, y, z); } } p.needsUpdate = nn.needsUpdate = true; };
    write(cord, (j, out) => { out.copy(frames[j].p); return frames[j]; }, () => 0.031);
    for (const th of threads) write(th.s, (j, out) => { const k = (j / FRINGE) * th.l * (FRINGE - 0.01), i = Math.floor(k), f = frames[LINKS + Math.min(i, FRINGE - 1)], g2 = frames[LINKS + Math.min(i + 1, FRINGE - 1)], e = th.r * (0.075 + 0.075 * smooth(0, 5, k)) * (1 + 0.1 * Math.sin(t * 2 + th.a)); out.copy(f.p).lerp(g2.p, k - i).addScaledVector(f.u, Math.cos(th.a) * e).addScaledVector(f.w, Math.sin(th.a) * e); return f; }, (j) => (j === FRINGE ? 0.008 : 0.024));
    const sit = (m, i, off = 0) => { const f = frames[i]; m.position.copy(f.p).addScaledVector(f.f, off); m.quaternion.setFromUnitVectors(A.set(0, -1, 0), f.f); }; sit(bead, 7); sit(knot, 10, 0.02); sit(collar[0], LINKS, -0.02); sit(collar[1], LINKS, 0.05);
    for (const o of more()) { o.dangle.position.copy(o.sword.position); o.hang(frames, LINKS, FRINGE); }
  }

  cel = createCel(look, softly, { body, dangle, rings, most: MOST }); for (const o of more()) o.body.position.y = -MIDDLE;

  // ---- hand
  const rest = new THREE.Quaternion(), pose = new THREE.Quaternion(), goal = new THREE.Quaternion(), aim = new THREE.Quaternion(), turn = V(), pan = new THREE.Vector2(), tPan = new THREE.Vector2(), fingers = new Map(), X = V(1), Y = V(0, 1), Z = V(0, 0, 1);
  let zoom = 1, tZoom = 1, free = !still, roll = START, clock = 9, lift = 0, room = 1, hold = 'home', view = -1, trip = null, pinch = null, w = 1, h = 1, unit = 0.01, fitH = VIEW;
  const lay = () => { const a = innerWidth / innerHeight, lean = a > 1 ? 1.08 : a > 0.75 ? 0.6 : 0.2; rest.setFromAxisAngle(Y, -0.38).multiply(Q.setFromAxisAngle(X, -0.16)).multiply(new THREE.Quaternion().setFromAxisAngle(Z, -lean)); fitH = Math.max(a > 1 ? VIEW : a > 0.75 ? 14 : 16.2, (a > 1 ? 13.4 : a > 0.75 ? 11.1 : 6.3) / a); };
  const push = (dx, dy) => { goal.premultiply(Q.setFromAxisAngle(Y, dx)).premultiply(Q.setFromAxisAngle(X, dy)).normalize(); }; // turns freely, the way the hand goes
  const point = (x, y) => [((x / innerWidth) * 2 - 1) * (fitH / 2) * (innerWidth / innerHeight), (1 - (y / innerHeight) * 2) * (fitH / 2)];
  const zoomBy = (k, x, y) => { settle(); const was = tZoom; tZoom = clamp(tZoom * k, 0.7, 7 / room); const [a, b] = point(x, y), e = (1 / tZoom - 1 / was) / room; if (tZoom > 1) { tPan.x += a * e; tPan.y += b * e; } if (tZoom <= 1) tPan.set(0, 0); else if (k < 1) tPan.multiplyScalar(clamp((tZoom - 1) / Math.max(was - 1, 1e-3))); tPan.clampScalar(-6, 6); };
  // The flourish of the reset: two turns round its own length, off with a swing and slowly to rest, while it rises a little and leans into it
  const SPIN = 2.3, flair = { left: 0, t: SPIN, angle: 0, speed: 0 }, LEAN = V(0, 0, 1);
  const swing = (dt) => { if (flair.t >= SPIN) { flair.angle = flair.speed = 0; return 0; } flair.t = Math.min(SPIN, flair.t + dt); const u = flair.t / SPIN, was = flair.angle; flair.angle = flair.left * (1 - u ** 1.5) ** 3; flair.speed = dt ? (was - flair.angle) / dt : 0; return Math.sin(Math.PI * u ** 0.7) ** 2; }; // gives how high it is, 0 to 1
  const calm = () => { if (flair.t < SPIN) { pose.multiply(Q.setFromAxisAngle(Y, -flair.angle)); flair.t = SPIN; } }; // what is left of the flourish becomes part of how it lies
  // A trip to another view: turn, size and place set off and arrive together, softly, and a long way leads a little further out
  const leave = (time) => { trip = still ? null : { u: 0, time, pose: pose.clone(), far: 1 / zoom, pan: pan.clone(), speed: 0 }; turn.set(0, 0, 0); };
  const travel = (dt, target) => { const o = trip; o.u = Math.min(1, o.u + dt / o.time); const u = o.u, k = u * u * u * (u * (u * 6 - 15) + 10); o.speed = 16 * u * u * (1 - u) ** 2; pose.slerpQuaternions(o.pose, target, k); zoom = 1 / (o.far + (1 / tZoom - o.far) * k + Math.sin(Math.PI * k) * Math.min(0.3, (o.pan.distanceTo(tPan) * room * 0.3) / fitH)); pan.lerpVectors(o.pan, tPan, k); if (u === 1) trip = null; };
  const settle = () => { view = -1; undo?.mark(-1); if (!trip) return; trip = null; tZoom = zoom; tPan.copy(pan); if (!free) goal.copy(pose); }; // a hand on the sword ends it where it is
  const grab = () => { settle(); calm(); free = false; goal.copy(pose); };
  // The sword has weight: a spring without overshoot pulls it after the hand, and when let go it keeps the speed it had, slowly runs out and stops softly.
  const PULL = { hand: 10, step: 6, home: 3.4 }, AX = V(), DQ = new THREE.Quaternion();
  const steer = (dt, target) => {
    const n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n, k = PULL[hold];
    for (let i = 0; i < n; i++) {
      if (k) { DQ.copy(pose).invert().premultiply(target); if (DQ.w < 0) DQ.set(-DQ.x, -DQ.y, -DQ.z, -DQ.w); AX.set(DQ.x, DQ.y, DQ.z); const l = AX.length(), an = 2 * Math.atan2(l, DQ.w); if (l > 1e-7) AX.multiplyScalar(an / l); turn.addScaledVector(AX, k * k * h).multiplyScalar(1 / (1 + 2 * k * h)); }
      else turn.multiplyScalar(Math.exp(-h * 2.2));
      const v = turn.length(); if (v > 1e-5) pose.premultiply(DQ.setFromAxisAngle(AX.copy(turn).divideScalar(v), v * h)).normalize();
    }
  };
  const down = (e) => { if (e.button > 2) return; cv.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button }); if (fingers.size === 1) grab(); hold = 'hand'; pinch = null; cv.classList.add('dragging'); };
  const moveTo = (e) => {
    const f = fingers.get(e.pointerId); if (!f) return; const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY; const u = fitH / innerHeight / tZoom / room;
    if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; if (pinch) { zoomBy(d / pinch.d, mx, my); if (tZoom > 1) { tPan.x += (mx - pinch.x) * u; tPan.y -= (my - pinch.y) * u; } } pinch = { d, x: mx, y: my }; return; }
    if (f.b) { settle(); tPan.x += dx * u; tPan.y -= dy * u; tPan.clampScalar(-6, 6); return; } // right or middle button shifts it
    // The same share of the window turns it equally far both ways. A window is wider than high and a hand moves less up and down, so there it has to answer more easily
    const k = 2.4 / Math.min(innerWidth, innerHeight) / Math.max(1, tZoom ** 0.5), wide = clamp(innerWidth / innerHeight, 1, 1.8); push(dx * k, dy * k * wide);
  };
  const up = (e) => { if (!fingers.delete(e.pointerId)) return; pinch = null; if (!fingers.size) { hold = 'glide'; turn.clampLength(0, 2.6); cv.classList.remove('dragging'); } };
  const home = () => { settle(); undo?.mark(0); hold = 'home'; tZoom = 1; tPan.set(0, 0); roll = 0.6; free = !still; goal.copy(rest); };
  const again = () => { calm(); home(); leave(1.7); roll = START; view = -1; undo?.mark(0); if (!still) { flair.left = Math.PI * 4; flair.t = 0; } }; // like opening it anew: place, turn and size glide back, and the great light comes soon after
  // Views chosen beforehand. turn: how it lies (leaning, turned to the side, tipped, rolled round its own length); at: the place on the sword that comes to the middle; span: how many units are seen round it
  const SHOTS = [
    { name: 'Point', icon: 'point', turn: [1.2, -0.85, 0.12, 0.25], at: TIP - 1.5, span: 3.9 },
    { name: 'Blossom', icon: 'blossom', turn: [0.75, 0.3, 0.22, 0.35], at: 1.75, span: 3.9 },
    { name: 'Guard', icon: 'guard', turn: [0.95, -1.05, 0.25, 0.15], at: -0.3, span: 3.3 },
    { name: 'Hilt', icon: 'tassel', turn: [0.62, 0.55, -0.1, -0.25], at: END + 0.15, span: 6 },
  ];
  const frameShot = ({ turn: [lean, side, tip, own], at, span }) => {
    free = false; hold = 'home'; goal.setFromAxisAngle(Y, side).multiply(Q.setFromAxisAngle(X, tip)).multiply(Q.setFromAxisAngle(Z, -lean)).multiply(Q.setFromAxisAngle(Y, own));
    tZoom = clamp(Math.min(fitH, fitH * (innerWidth / innerHeight)) / room / span, 0.7, 7 / room); bend(A.set(0, at, 0)); A.y -= MIDDLE; A.applyQuaternion(goal); tPan.set(-A.x, -A.y - lift);
  };
  const go = (n) => { calm(); leave(1.5); view = n; undo?.mark(n + 1); frameShot(SHOTS[n]); if (!still) clock = ROUND - 1.1; }; // the great light runs as it arrives
  cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', moveTo); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('dblclick', home); cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('wheel', (e) => { e.preventDefault(); zoomBy(Math.exp(-e.deltaY * (e.deltaMode ? 0.036 : 0.0013)), e.clientX, e.clientY); }, { passive: false });
  const key = (e) => { if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) return again(); if (SHOTS[+e.key - 1] && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) return go(+e.key - 1); const s = { ArrowLeft: [-0.22, 0], ArrowRight: [0.22, 0], ArrowUp: [0, -0.22], ArrowDown: [0, 0.22] }[e.key]; if (s) { e.preventDefault(); if (hold !== 'step') grab(); hold = 'step'; push(...s); } };

  // ---- lights on the metal. They start slowly and shoot away; the faster one is, the longer its tail.
  const dash = (u, c, from, time, a, b, power, tail = 0.09) => { const x = (c - from) / time; if (x < 0 || x > 1) return u.value.set(-99, 1, 0); const speed = ((b - a) * power * x ** (power - 1)) / time; return u.value.set(a + (b - a) * x ** power, 0.35 + speed * tail, smooth(0, 0.1, x)); };
  const EDGE = 1.05, LONE = 6.9; // when the light sets off along the edge: after the great sweep, and once by itself while the edge is turned to the viewer
  const lights = (c) => {
    dash(look.U.sweep, c, 0, 1.75, END - 0.4, TIP + 3.2, 2.1);
    if (c < 4) dash(look.U.ring, c, 0.5, 0.95, -0.3, Math.PI + 1.4, 1.7, 0.16); else dash(look.U.ring, c, 6.2, 1.2, -0.3, Math.PI + 1.4, 1.8, 0.16);
    if (c < 4) dash(look.U.edge, c, EDGE, 1, 0.5, TIP + 1.6, 1.9, 0.1); else dash(look.U.edge, c, LONE, 1.35, 0.5, TIP + 1.6, 2.2, 0.1);
    if (c < 4) dash(look.U.charm, c, 0, 0.7, -0.4, 0.9, 1.4, 0.12); else dash(look.U.charm, c, 9.6, 0.9, -0.4, 0.9, 1.4, 0.12);
  };
  const flare = (c, from, time) => { const x = (c - from) / time; return x < 0 || x > 1 ? 0 : x < 0.22 ? smooth(0, 0.22, x) : (1 - (x - 0.22) / 0.78) ** 1.6; }; // bursts out, dies away
  const star = (i, p, size) => { if (size < 0.5) return post.U.stars.array[i].set(-99, -99, 0, 0); bend(p); body.localToWorld(p).project(camera); post.U.stars.array[i].set((p.x * 0.5 + 0.5) * w, (0.5 - p.y * 0.5) * h, Math.round(size), 30 + size * 3); };
  const stars = (c) => {
    const e = look.U.edge.value, k = clamp((e.x - (TIP - 1.4)) / 1.4), big = clamp(zoom * room, 1, 2.2) * (h / 540);
    star(0, A.set(0.25, TIP - 0.02, 0), (flare(c, EDGE + 0.9, 0.95) * 17 + flare(c, LONE + 1.22, 0.8) * 11) * big);
    star(1, A.set(-0.262 + 0.516 * k ** 1.75, e.x, 0), e.x > 0.8 && e.x < TIP - 0.3 ? (4.6 + Math.sin(e.x * 5) * 1.8) * big : 0);
    star(2, A.set(-0.8, 0.02, 0.45), (flare(c, 0.5, 0.75) * 8 + flare(c, 6.2, 0.9) * 7) * big);
    star(3, A.set(0, END + 0.1, 0.2), (flare(c, 0.02, 0.6) * 6 + flare(c, 9.6, 0.8) * 5) * big);
  };

  // ---- picture
  let firm = 0, place = [0, 0], post = null, stopped = false, time = still ? 3 : 0, last = 0, fresh = true, held = false;
  function resize(fixed = null) {
    const dpr = fixed ? 1 : window.devicePixelRatio || 1, W = fixed || Math.max(1, Math.round(innerWidth * dpr)), H = fixed || Math.max(1, Math.round(innerHeight * dpr)), px = fixed ? 1 : Math.max(1, Math.min(Math.round(PIXEL * dpr), Math.floor(Math.min(W * 1.15, H) / 300)));
    w = Math.ceil(W / px); h = Math.ceil(H / px); renderer.setPixelRatio(1); renderer.setSize(w * px, h * px, false); cv.style.width = `${(w * px) / dpr}px`; cv.style.height = `${(h * px) / dpr}px`; const was = rest.clone(); lay(); if (free || goal.angleTo(was) < 1e-4) goal.copy(rest); if (fixed) fitH = 10.2; else if (view >= 0) frameShot(SHOTS[view]);
    camera.aspect = w / h; camera.userData.far = fitH / 2 / Math.tan((LENS * Math.PI) / 360); post.size(w, h, px); post.backdrop(paintBackdrop(w, h, WALL));
  }
  // ---- the two looks. A line of light runs from the cap to the point and leaves the other one behind it.
  const CHANGE = 1.1; let since = CHANGE;
  const style = (to, now = false) => { const L = post.U.look.value; if (to === L.y && !now) return; L.x = now ? to : L.y; L.y = to; since = now || still ? CHANGE : 0; };
  function change(dt) {
    since = Math.min(CHANGE, since + dt); const k = since / CHANGE, L = post.U.look.value, at = (y, x) => { A.set(0, y, 0); body.localToWorld(bend(A)).project(camera); return [(A.x * 0.5 + 0.5) * w, (0.5 - A.y * 0.5) * h]; }, [x0, y0] = at(END - 1.4), [x1, y1] = at(TIP);
    if (k >= 1) L.x = L.y; L.z = k >= 1 ? 9 : -0.12 + 1.3 * k * k * (3 - 2 * k); post.U.axis.value.set(x0, y0, x1 - x0, y1 - y0); post.seen.forEach((_, n) => { post.seen[n] = L.x === n || L.y === n; });
  }
  let knob = null, undo = null;
  function draw(dt) {
    const age = time - 0.15, on = clock < 4.2 ? clock : -1;
    if (free) { roll += dt * TURN; clock = (((roll + 1.9 * TURN) % Math.PI) + Math.PI) % Math.PI / TURN; } else clock = (clock + (still ? 0 : dt)) % ROUND; // turns slowly round its own length, lingering on both faces, until somebody takes hold of it
    const target = aim.copy(goal).multiply(Q.setFromAxisAngle(Y, free ? roll - Math.sin(roll * 2) * 0.43 : 0)); if (fresh || held) { pose.copy(target); turn.set(0, 0, 0); } else if (trip) travel(dt, target); else steer(dt, target);
    const e = held ? 1 : trip ? 0 : 1 - Math.exp(-dt * 7.5); zoom = 1 / (1 / zoom + (1 / tZoom - 1 / zoom) * e); pan.lerp(tPan, e); // both on the same curve: what lies under the pointer stays there all the way
    unit = fitH / h / (zoom * room); const come = still || held ? 1 : spring(age), beatOf = (time / STUDIO.hover.period) * TAU, sway = still ? 0 : (Math.sin(beatOf) * 0.15 + Math.sin(beatOf * 0.5 + 1) * 0.05) / Math.sqrt(Math.max(1, zoom)), aside = still ? 0 : (Math.sin(beatOf * 0.5) * 0.06) / Math.sqrt(Math.max(1, zoom)), snap = (v) => Math.round(v / unit) * unit;
    const hop = swing(dt); sword.quaternion.copy(pose); if (hop) sword.quaternion.premultiply(Q.setFromAxisAngle(LEAN, hop * 0.13)); if (flair.angle) sword.quaternion.multiply(Q.setFromAxisAngle(Y, -flair.angle)); if (come < 0.999) sword.quaternion.multiply(Q.setFromAxisAngle(Y, (1 - come) * 2.4)); const high = sway + lift + hop * 0.3 - (1 - come) * 2.2;
    // The sword is drawn on the grid of the art pixels; what is left over goes to post.js, which moves the finished picture of it. So it floats without a step.
    const x = (aside + pan.x) / unit, y = (high + pan.y) / unit, gx = Math.round(x), gy = Math.round(y), px = Math.round(pan.x / unit), py = Math.round(pan.y / unit);
    sword.position.set((gx - px) * unit, (gy - py) * unit, 0); rest3.set(aside - sword.position.x, high - sword.position.y, 0);
    // At rest it glides between the screen pixels. While the hand turns, zooms or moves it (not while it turns by itself), it keeps to whole ones, so that every pixel stays sharp in motion.
    const busy = smooth(0.03, 0.16, (free ? 0 : turn.length() * Math.max(1, zoom)) + Math.max(0, Math.abs(flair.speed) - 0.4) * 0.1 + (trip ? Math.max(0, trip.speed - 0.1) : Math.abs(Math.log(tZoom / zoom)) * 8 + (tPan.distanceTo(pan) / unit) * 0.2)), whole = (v) => v + (Math.round(v * fine) / fine - v) * firm, fine = post.U.fine.value; firm = held ? 0 : firm + (busy - firm) * (1 - Math.exp(-dt * (busy > firm ? 90 : 5)));
    for (const o of more()) { o.sword.position.set(sword.position.x + (x - gx) * unit, sword.position.y + (y - gy) * unit, 0); o.sword.quaternion.copy(sword.quaternion); } cel.ink.value = unit * 0.85 * Math.max(1, zoom) ** 0.45; // these have smooth edges and need no grid
    post.U.off.value.set(whole(x - gx), whole(gy - y)); place = [(gx + post.U.off.value.x) * fine, (gy - post.U.off.value.y) * fine];
    camera.zoom = zoom * room; camera.position.set(-snap(pan.x), -snap(pan.y), camera.userData.far); camera.near = 14; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); sword.updateMatrixWorld(true); for (const o of more()) o.sword.updateMatrixWorld(true);
    lights(clock); give(dt, time, fresh); flowers(time, on); drift(dt, time, on); hang(dt, time, fresh);
    // whichever way it is held, point and tassel together stay in the middle of the window
    A.set(0, TIP, 0); body.localToWorld(bend(A)); A.y *= 1 + A.z / 48; body.localToWorld(bend(C.set(0, END, 0))); const end = hook.y + sword.position.y - ALL * REST, /* where the tassel comes to rest; its real place would feed back into the swing */ off = -(Math.min(A.y, C.y, end) + Math.max(A.y, C.y, end)) / 2 + sword.position.y; if (tZoom < 1.3) { const slow = fresh || held ? 0.5 : 1 - Math.exp(-dt * 2.6), tall = Math.max(A.y, C.y, end) - Math.min(A.y, C.y, end) + 0.7; const spare = post.U.cut.value ? 0 : (78 / innerHeight) * fitH, want = Math.min(1, (fitH * 0.95 - spare) / tall), up = clamp((spare - (fitH - tall * room) / 2) / room, 0, spare / 2 / room); /* room for the switch below a sword that stands upright */ lift += (off + up - lift) * (fresh || held ? 0.5 : 1 - Math.exp(-dt * 3)); room += (want - room) * (want < room ? (fresh || held ? 0.5 : 1 - Math.exp(-dt * 9)) : slow); } // held upright, the view steps back until all of it is seen
    fresh = false;
    look.U.close.value = zoom * room > 1.8 ? 1 : 0;
    change(dt); stars(clock); post.U.time.value = still ? 20 : time;
    const near = clamp(zoom * room, 0.6, 4); post.U.drop.value.set(10 * near, 17 * near).multiplyScalar(h / 540).multiplyScalar(1 + sway * 0.6); post.U.soft.value = near * (h / 540); post.U.show.value = clamp(age);
    post.render();
  }
  function frame(now) { const dt = Math.min((now - (last || now)) / 1000, 0.05); last = now; time += dt; draw(dt); }
  const wake = () => { if (post) resize(); };
  (async () => {
    await renderer.init(); if (stopped) return renderer.dispose(); post = createPost(renderer, scene, camera, air.scene, more().map((o) => o.scene)); resize();
    knob = createSwitch('cyberkatana-look', ['Pixel', 'Blocks', 'Cel'], style, 'cyber'); style(knob.value, true); undo = createViews(again, SHOTS, go, 'cyber'); pose.copy(goal);
    draw(0); draw(0); addEventListener('resize', wake); addEventListener('keydown', key); renderer.setAnimationLoop(frame); requestAnimationFrame(() => cv.classList.add('ready'));
    if (import.meta.env.DEV) window.__flat = {
      style: (n, now = true) => { style(n, now); knob.show(n); },
      shot(n, when = 5) { this.at(4, [0, 0, 0]); frameShot(SHOTS[n]); clock = when; pan.copy(tPan); for (let i = 0; i < 3; i++) { renderer._nodes.nodeFrame.update(); draw(0.0001); } },
      state: () => ({ t: performance.now(), place, turn: turn.length(), pose: pose.toArray(), zoom, tassel: chain[ALL - 1].p.toArray(), hook: hook.toArray(), twig: twigs[4].lag.length(), head: Math.max(...heads.map((w) => w.pull)), petals: fly.length, stretch: Math.max(...chain.slice(1).map((c, i) => c.p.distanceTo(chain[i].p) / REST)) }),
      // stops at one moment. pose: turn right, turn up, roll round its own length, zoom, shift x, shift y, and the clock of the lights (0 to 13; 5 is quiet)
      at(t, p = null) { renderer.setAnimationLoop(null); held = true; if (p) { const [a = 0, b = 0, c = 0, z = 1, x = 0, y = 0, when = 5] = p; free = false; clock = (when - t + Math.max(0, t - 3) + ROUND) % ROUND; goal.copy(rest); push(a, b); goal.multiply(Q.setFromAxisAngle(Y, c)); tZoom = z; tPan.set(x, y); } else { free = true; goal.copy(rest); } roll = START + t * TURN; fly.length = 0; fresh = true; time = Math.max(0, t - 3); const n = Math.round((t - time) / 0.033); if (free) roll -= (t - time) * TURN; for (let i = 0; i < n; i++) { renderer._nodes.nodeFrame.update(); time += (t - (time)) / (n - i); draw(i === n - 1 ? 0.0001 : 0.033); } },
      async time(n = 120) { renderer.setAnimationLoop(null); const q = renderer.backend.device?.queue, a = performance.now(); for (let i = 0; i < n; i++) { renderer._nodes.nodeFrame.update(); time += 1 / 60; draw(1 / 60); if (i % 10 === 9) await q?.onSubmittedWorkDone(); } return (performance.now() - a) / n; },
      async cover(size) { renderer.setAnimationLoop(null); removeEventListener('resize', wake); resize(360); rest.setFromAxisAngle(Y, -0.3).multiply(new THREE.Quaternion().setFromAxisAngle(Z, -0.72)); fitH = 12.2; camera.userData.far = fitH / 2 / Math.tan((LENS * Math.PI) / 360); post.U.cut.value = 1; style(0, true); this.at(4, [0, 0, 0.25]); const out = Object.assign(document.createElement('canvas'), { width: size, height: size }), g = out.getContext('2d'); g.imageSmoothingEnabled = false; renderer._nodes.nodeFrame.update(); draw(0); g.drawImage(cv, 0, 0, size, size); return out.toDataURL('image/webp', 0.94); },
    };
  })();
  return { stop() { stopped = true; knob?.remove(); undo?.remove(); removeEventListener('resize', wake); removeEventListener('keydown', key); renderer.setAnimationLoop(null); cv.classList.remove('ready'); setTimeout(() => { cv.remove(); for (const s of [scene, ...more().map((o) => o.scene)]) s.traverse((o) => o.geometry?.dispose()); if (post) renderer.dispose(); }, 400); } };
}
