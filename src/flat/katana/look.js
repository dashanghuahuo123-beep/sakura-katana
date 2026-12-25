// Pixel art out of real geometry. Materials do not write colours: they write a tone (0..1), the ramp it belongs to and the part it is,
// and post.js looks the colour up in the hand-picked ramps. Seven tones a ramp, hard steps, no blending.
import * as THREE from 'three/webgpu';
import { Fn, abs, acos, atan, attribute, cameraPosition, clamp, cos, dot, float, fract, fwidth, int, length, max, min, mix, mx_noise_float, normalWorld, normalize, positionLocal, positionWorld, reflect, select, shadow, sin, smoothstep, step, uniform, uniformArray, vec2, vec3 } from 'three/tsl';
import { RAMP } from '../forge.js';

const more = (s) => s.split(' ').map((c) => [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16)));
export const RAMPS = { ...Object.fromEntries(['steel', 'rose', 'petal', 'gold', 'silk', 'skin', 'bark'].map((k) => [k, RAMP[k]])),
  iron: more('120d18 1e1726 2f2538 463a50 67576f 92809a c9b8cc'), leaf: more('1b2a24 2c4430 4a6a38 789345 a8bb5c d2dc8a f4f8cc'), cord: more('3a0f2c 641c44 98305f c84c7c e87aa4 ffaac6 ffe2ea') };
export const ID = Object.fromEntries(Object.keys(RAMPS).map((k, i) => [k, i]));
const POINT = 10.8, BEND = POINT - 1.4; // the point of the blade and where the edge begins to curve up to it, as in model.js
export const LIGHT = new THREE.Vector3(-0.5, 0.74, 0.62).normalize();

export function createLook(sun, shift = 0, more = 0) { // shift, more: added to the numbers of the ramps and of the parts, where it is drawn together with something else
  const U = { sweep: uniform(new THREE.Vector3(-99, 1, 0)), edge: uniform(new THREE.Vector3(-99, 1, 0)), ring: uniform(new THREE.Vector3(-99, 1, 0)), charm: uniform(new THREE.Vector3(-99, 1, 0)), close: uniform(0), twigs: uniformArray(Array.from({ length: 8 }, () => new THREE.Vector3()), 'vec3') }, L = vec3(...LIGHT.toArray()), sh = smoothstep(0.08, 0.92, shadow(sun));
  const tone = attribute('tone', 'vec3'), aux = attribute('aux', 'vec3'); // tone: ramp, bias, part. aux: where on the part, see model.js
  const N = normalize(normalWorld), V = normalize(cameraPosition.sub(positionWorld));
  const day = max(dot(N, L), 0).mul(mix(float(0.22), float(1), sh)).toVar();
  const matte = () => day.mul(0.56).add(0.24).add(N.y.mul(0.07)).add(max(dot(N, V), 0).mul(0.07));
  // what polished metal sees of the room: light from above, one large lamp and a narrow strip
  const metal = () => {
    const R = reflect(V.negate(), N).toVar(), lamp = smoothstep(0.5, 0.86, dot(R, L)), strip = smoothstep(0.16, 0.05, abs(R.x.add(R.y.mul(0.35)).sub(0.42)));
    return R.y.mul(0.2).add(0.3).add(lamp.mul(0.42)).add(strip.mul(0.2)).add(sin(R.x.mul(7).add(R.y.mul(3))).mul(0.07)).mul(mix(float(0.68), float(1), sh)).add(day.mul(0.16));
  };
  // Light that runs over the metal. Each is (where it is, how long its tail is, how strong): `sweep` along the whole sword, `edge` along the cutting edge only, `ring` round the guard, `charm` over the fittings of the cord.
  // A short glow ahead, a hard bright head, a long tail that thins out, and a fine second streak in the tail.
  // A fine glint runs ahead, then a narrow bright core in a soft glow, then a long tail with thinner streaks in it.
  const run = (s, g) => {
    const x = s.sub(g.x).toVar(), back = x.negate().div(g.y).toVar(), line = (at, wide) => smoothstep(wide, wide * 0.6, abs(x.sub(at)));
    return { glow: select(x.greaterThan(0), smoothstep(0.3, 0, x), smoothstep(1, 0, back)).mul(g.z), core: line(-0.04, 0.085).mul(g.z), lead: line(0.3, 0.026).mul(g.z), streaks: max(smoothstep(0.045, 0.025, abs(back.sub(0.3).mul(g.y))), smoothstep(0.03, 0.016, abs(back.sub(0.55).mul(g.y)))).mul(g.z) };
  };
  // on fittings: a narrow light that follows their form, dark gold stays beside it
  const shine = (s, g, form, k = 1) => { const q = run(s, g); return q.glow.mul(q.glow).mul(0.24 * k).mul(form.mul(1.3).add(0.15)).add(q.core.mul(0.38 * k).mul(form.mul(0.9).add(0.35))).add(q.lead.mul(0.16 * k)); };
  // How far a place on the blade is from the gold let into it (below 0: gold)
  const inlayAt = (s, d, thin) => {
    const line2 = (x) => sin(x.mul(4.1).add(0.6)).mul(0.034).add(0.268), inlay = float(9).toVar(), clear = float(9).toVar(); // distances to the gold, and to a blossom
    for (const [x, R] of [[5.76, 0.088], [7.04, 0.08], [8.25, 0.07]]) { const p = vec2(s.sub(x), d.sub(line2(float(x)))).toVar(), r = length(p).toVar(), a = atan(p.y, p.x).add(x), lobe = abs(cos(a.mul(2.5))), out = r.sub(lobe.pow(0.6).mul(0.36).add(0.64).mul(R)); clear.assign(min(clear, r.sub(R + 0.012))); inlay.assign(min(inlay, min(max(max(out, float(R * 0.4).sub(r)), float(0.3).sub(lobe).mul(r)), r.sub(R * 0.24)))); }
    const stem = max(max(abs(d.sub(line2(s))).sub(thin(0.0125)), float(5.15).sub(s)), max(s.sub(8.56), clear.negate())); inlay.assign(min(inlay, stem));
    for (const [x, y, w, h] of [[6.29, 0.07, 0.045, 0.02], [6.51, -0.066, 0.045, 0.02], [7.56, 0.062, 0.042, 0.019], [7.73, -0.06, 0.04, 0.018], [8.79, 0.03, 0.036, 0.017], [9.07, -0.035, 0.032, 0.016], [9.41, 0.02, 0.028, 0.014]]) { const p = vec2(s.sub(x), d.sub(line2(float(x)).add(y))), q = vec2(p.x.add(p.y.mul(0.6)).div(w), p.y.sub(p.x.mul(0.5)).div(h)); inlay.assign(min(inlay, length(q).sub(1).mul(h))); }
    return inlay;
  };
  const make = (fn, opts = {}) => { const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); if (opts.gives) { const f = attribute('flex', 'vec2'); m.positionNode = positionLocal.add(U.twigs.element(int(f.x.add(0.5))).mul(f.y)); } m.colorNode = Fn(() => { const r = fn(); return vec3(r[0].add(r[2] ? 0 : tone.y), (r[1] ?? tone.x).add(shift), tone.z.add(more)); })(); return m; };
  const is = (k) => float(ID[k]);

  // what grows: the same again, but it bends with its twig
  const bark = () => { const n = mx_noise_float(vec3(aux.x.mul(5), aux.y.mul(7), 2)), ring = step(fract(aux.y.mul(3.4).add(n.mul(0.4))), 0.09); return [matte().add(n.mul(0.13)).add(ring.mul(0.17))]; }, leaf = () => [matte().add(step(abs(aux.y), 0.12).mul(0.16))], gives = { gives: true };
  return { U, run, inlay: inlayAt, growing: { bark: make(bark, gives), leaf: make(leaf, gives), matte: make(() => [matte()], gives) },
    matte: make(() => [matte()]),
    // every fitting of the hilt takes the sweep as it comes by; round the guard two lights run from one side and meet on the other
    metal: make(() => {
      const p = positionLocal, x = p.x.add(0.12), far = length(vec2(x, p.z)), guard = step(abs(p.y), 0.13).mul(step(0.5, far)), a = acos(clamp(x.mul(-0.8).add(p.z.mul(0.6)).div(max(far, 0.01)), -1, 1));
      const m = metal().toVar(); return [m.add(shine(p.y.add(p.x.mul(0.45)).add(p.z.mul(0.3)), U.sweep, m, 1.15).mul(guard.oneMinus())).add(shine(a, U.ring, m, 1.2).mul(guard))];
    }),
    charm: make(() => { const m = metal().toVar(); return [m.add(shine(positionLocal.y.negate().add(positionLocal.x.mul(0.5)), U.charm, m, 1.1))]; }),
    // aux: distance from the edge, height, region (0 the ground face, 1 ridge and groove, 2 back)
    blade: make(() => {
      const d = aux.x, s = aux.y, m = metal().toVar(), wave = sin(s.mul(4.3)).mul(0.022).add(sin(s.mul(9.7).add(1)).mul(0.017)).add(mx_noise_float(vec2(s.mul(5), 3)).mul(0.035)).add(0.135).toVar();
      const pixel = fwidth(d).min(0.034).toVar(), thin = (w) => max(float(w), pixel.mul(0.56)); // half the width of a line that never gets thinner than one pixel, so it does not break into dashes from afar
      const face = step(aux.z, 0.5), hard = step(d, wave).mul(face), line = step(abs(d.sub(wave)), thin(0.012)).mul(face), past = d.sub(wave), mist = step(0, past).mul(step(past, mx_noise_float(vec2(s.mul(38), 9)).mul(0.05).add(0.035))).mul(step(0.12, mx_noise_float(vec2(s.mul(46), d.mul(60))))).mul(face).mul(U.close); // sparks of hard steel below the line, seen from near only
      const grain = mx_noise_float(vec3(d.mul(19), s.mul(2.1), mx_noise_float(vec2(s.mul(1.5), d.mul(5))).mul(1.6))); // the folded steel
      // the ground stays a middle grey-violet whatever it reflects, so that the hard white edge, the pink line and the gold always stand out
      const calm = m.div(m.mul(0.75).add(0.62)).toVar(), body = calm.mul(0.8).sub(0.02).add(step(0.12, grain).mul(0.075)).sub(step(grain, -0.2).mul(0.075)), ridge = m.mul(0.78).sub(0.03).min(0.8);
      const v = mix(mix(ridge, body, face), calm.mul(0.4).add(0.36).add(step(0.1, mx_noise_float(vec2(s.mul(1.3), d.mul(4).add(7)))).mul(0.07)).min(0.71), hard).add(mist.mul(0.15)).toVar();
      // towards the point the ground face is polished brighter and brighter, and the edge itself is a hair of pure light, never thinner than one pixel
      const near = smoothstep(BEND - 2.6, POINT, s).mul(face).toVar(); v.addAssign(near.mul(smoothstep(0.13, 0, d)).mul(0.36)); v.subAssign(near.mul(smoothstep(0.1, 0.26, d)).mul(0.13)); const hair = max(float(0.014), fwidth(d).mul(1.05).min(0.05));
      // the groove: a dark line with a light one along the ridge beside it
      const inside = step(0.55, s).mul(step(s, POINT - 2.1)).mul(step(0.5, aux.z)).mul(step(aux.z, 1.5)), deep = step(abs(d.sub(0.376)), thin(0.0095)).mul(inside), crest = step(abs(d.sub(float(0.376).sub(max(float(0.0215), pixel.mul(1.12))))), thin(0.011)).mul(inside).mul(deep.oneMinus());
      v.assign(mix(mix(v, max(v, calm.mul(0.4).add(0.44)), crest), float(0.1), deep));
      v.assign(mix(v, float(1), step(d, hair).mul(face)));
      // the light that runs along the edge: a comet that swells at its head and thins out to nothing behind
      const cx = s.sub(U.edge.x).toVar(), comet = select(cx.greaterThan(0), smoothstep(1.3, 0, cx).pow(2.4), smoothstep(1, 0, cx.negate().div(U.edge.y)).pow(1.6)).mul(U.edge.z), wide = comet.mul(0.13).toVar(); v.assign(mix(v, float(1), step(d, wide).mul(face))); v.addAssign(step(d, wide.mul(1.7)).mul(face).mul(0.14));
      // the sweep over the flats lies aslant and is a little late on the back; folded steel and the sparks of the hard line catch it unevenly
      const slant = s.add(d.mul(1.15)).sub(aux.z.mul(0.12)).toVar(), pass = run(slant, U.sweep), fire = step(0.3, mx_noise_float(vec2(s.mul(31), d.mul(44)))).mul(step(abs(past.sub(0.02)), 0.06)).mul(face).mul(pass.glow);
      const rough = step(0.02, grain).mul(0.4).add(0.7), broken = step(-0.12, mx_noise_float(vec2(s.mul(3), d.mul(30))));
      const lift = pass.glow.pow(1.4).mul(0.34).mul(rough).add(pass.streaks.mul(broken).mul(0.2)).add(pass.lead.mul(0.2)).add(fire.mul(0.22)).toVar();
      // gold let into the steel: a stem with three blossoms, buds and drifting petals. Worked out per pixel, so its edges are crisp at every zoom
      const inlay = inlayAt(s, d, thin).toVar();
      const gold = step(inlay, 0).mul(face), bed = step(inlay, 0.013).mul(face).mul(gold.oneMinus());
      const ramp = select(gold.greaterThan(0.5), is('gold'), select(line.greaterThan(0.5), is('rose'), is('steel')));
      const w = select(gold.greaterThan(0.5), calm.mul(0.42).add(0.42), select(line.greaterThan(0.5), calm.mul(0.3).add(0.2), v.sub(bed.mul(0.3))));
      // the glow stops one tone below white, only the core is white; the pink line only warms up, the gold flares
      const lit = select(line.greaterThan(0.5).and(gold.lessThan(0.5)), w.add(pass.glow.mul(0.22)), max(w, min(w.add(lift), 0.84)).add(pass.core.mul(rough).mul(0.32)).add(gold.mul(pass.glow).mul(0.3)));
      return [lit, ramp];
    }),
    // aux: across, height. File marks on the collar
    filed: make(() => { const m = metal().toVar(); return [max(m, 0.27).add(step(fract(aux.y.add(aux.x.mul(0.7)).mul(17)), 0.3).mul(-0.17)).add(shine(aux.y.add(aux.x.mul(0.5)), U.sweep, m, 0.9))]; }),
    // aux: across the band (-1..1), along it. A flat braid
    weave: make(() => { const a = aux.x, k = fract(aux.y.mul(15).add(abs(a).mul(1.1))); return [matte().add(step(k, 0.34).mul(-0.13)).add(step(0.7, k).mul(0.06)).sub(step(0.82, abs(a)).mul(0.16)).sub(step(abs(a), 0.07).mul(0.1))]; }),
    // aux: round the cord (0..1), along it
    rope: make(() => { const k = fract(aux.x.mul(2).add(aux.y.mul(9))); return [matte().add(step(k, 0.2).mul(-0.26)).add(step(0.55, k).mul(0.1)), select(fract(aux.x.add(aux.y.mul(4.5))).greaterThan(0.5), is('cord'), is('gold'))]; }),
    strand: make(() => [matte().add(aux.x.sub(0.5).mul(0.26)).add(aux.y.mul(-0.1))]),
    // aux: from the middle outwards (0..1), across (-1..1)
    petal: make(() => { const r = aux.x, a = aux.y; return [matte().add(0.06).add(r.sub(0.5).mul(0.3)).sub(step(r, 0.24).mul(0.12)).sub(step(abs(fract(a.mul(1.5).add(0.5)).sub(0.5)), 0.07).mul(step(r, 0.68)).mul(0.1))]; }),
  };
}
