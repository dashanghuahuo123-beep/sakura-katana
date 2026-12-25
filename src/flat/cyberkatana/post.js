// From tones to pixel art: colours out of the ramps, outlines, and the flat backdrop with the shadow of the sword on it.
import * as THREE from 'three/webgpu';
import { Fn, If, abs, atan, clamp, cos, dot, exp, float, floor, fract, length, max, min, mix, mrt, mx_noise_float, normalView, output, pass, rtt, sin, smoothstep, step, texture, uniform, uniformArray, uv, vec2, vec3, vec4 } from 'three/tsl';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';
import { LIGHT, RAMPS } from './look.js';

export function createPost(renderer, scene, camera, air, others) { // others: scenes of the looks that are drawn in screen pixels with smooth edges
  const rows = Object.values(RAMPS), data = new Uint8Array(8 * 16 * 4);
  rows.forEach((r, j) => { for (let i = 0; i < 8; i++) data.set([...(i < 7 ? r[i] : r[0].map((v) => v * 0.6)), 255], (j * 8 + i) * 4); }); // the eighth is the outline
  const ramps = new THREE.DataTexture(data, 8, 16); ramps.colorSpace = THREE.SRGBColorSpace; ramps.needsUpdate = true;
  const U = { size: uniform(new THREE.Vector2(1, 1)), drop: uniform(new THREE.Vector2(10, 16)), soft: uniform(1), stars: uniformArray(Array.from({ length: 4 }, () => new THREE.Vector4(-99, -99, 0, 0)), 'vec4'), time: uniform(0), cut: uniform(0), show: uniform(1), off: uniform(new THREE.Vector2()), fine: uniform(2), look: uniform(new THREE.Vector3(0, 0, 9)), axis: uniform(new THREE.Vector4(0, 0, 1, 0)) }; // off: how far the sword stands beside the grid of the art pixels, in art pixels; fine: screen pixels in one of them
  const wall = texture(new THREE.DataTexture(new Uint8Array([30, 30, 32, 255]), 1, 1));
  const view = pass(scene, camera, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); view.setMRT(mrt({ output, normal: vec4(normalView, 1) }));
  const T = view.getTextureNode('output'), Nn = view.getTextureNode('normal'), D = view.getTextureNode('depth'), near = camera.near, far = camera.far;
  // The other looks (blocks.js, cel.js) in screen pixels with smooth edges. `look`: the look before, the look after (0 pixel art, then the others), and how far the change has come along the sword (0 at its end, 1 at its point); `axis`: end of the sword and the way to its point, in art pixels.
  const solids = others.map((s) => pass(s, camera, { samples: 4 })), pictures = solids.map((p) => p.getTextureNode('output')), seen = [true, ...others.map(() => true)];
  [view, ...solids].forEach((node, k) => { const go = node.updateBefore.bind(node); let ready = 0; node.updateBefore = (f) => { if (seen[k] || ready < 2) { ready++; return go(f); } }; }); // what cannot be seen is not drawn
  const along = (at) => { const p = floor(at.mul(U.size).div(4)).mul(4).add(2).sub(U.axis.xy), n = fract(sin(dot(floor(at.mul(U.size).div(4)), vec2(12.9, 78.2))).mul(4375.5)); return dot(p, U.axis.zw).div(max(dot(U.axis.zw, U.axis.zw), 900)).add(n.sub(0.5).mul(0.035)); };
  const share = (at, k) => { const is = (v) => step(abs(v.sub(k)), 0.5); return mix(is(U.look.x), is(U.look.y), step(along(at), U.look.z)); }; // 1 where look k is seen
  const smooth = (at) => { let c = vec4(0); pictures.forEach((p, k) => { c = c.add(p.sample(at).mul(share(at, k + 1))); }); return c; };
  const shape = new THREE.RenderTarget(4, 4, { depthBuffer: false }), outline = new THREE.NodeMaterial(); outline.fragmentNode = Fn(() => vec4(0, 0, 0, T.sample(uv()).a.mul(share(uv(), 0)).add(smooth(uv()).a)))(); const cast = new THREE.QuadMesh(outline), shade = texture(shape.texture);
  // The shadow on the wall in two parts: a soft one close to the sword, and a very wide, faint one further off. Blurred for the closest view (soft = 4) and narrower from there.
  const close = gaussianBlur(shade, U.soft.div(4), 9, { resolutionScale: 0.5 }).getTextureNode(), wide = gaussianBlur(shade, U.soft.div(4), 16, { resolutionScale: 0.25 }).getTextureNode();
  const dist = (o) => float(near * far).div(float(far).sub(D.sample(o).r.mul(far - near))), colour = (id, i) => texture(ramps, vec2(i.add(0.5).div(8), floor(id.add(0.5)).add(0.5).div(16))).rgb;
  // The picture has two layers, both in art pixels: the sword with its outline, and the wall with light and shadow.
  const drawn = Fn(() => {
    const at = uv(), px = vec2(1).div(U.size), here = T.sample(at).toVar(), solid = step(0.5, here.a), c = vec3(0).toVar(), alpha = solid.toVar(), L = vec3(...LIGHT.toArray());
    const around = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => at.add(vec2(x, y).mul(px)));
    If(solid.greaterThan(0.5), () => {
      const n = Nn.sample(at).xyz.toVar(), z = dist(at).toVar(), v = here.r.toVar(), behind = float(0).toVar(), edge = float(0).toVar(), slope = float(0.035).add(float(0.02).div(max(n.z, 0.15)));
      for (const o of around) {
        const q = T.sample(o).toVar(), m = Nn.sample(o).xyz, dz = z.sub(dist(o)).toVar(), on = step(0.5, q.a), other = step(0.5, abs(q.b.sub(here.b)));
        behind.assign(max(behind, on.mul(max(step(slope.mul(2.4), dz), other.mul(step(0.006, dz))))));
        edge.assign(max(edge, on.mul(step(dot(n, m), 0.86)).mul(step(abs(dz), slope)).mul(step(0.05, dot(n.sub(m), L)))));
      }
      v.subAssign(behind.mul(0.3)); v.addAssign(edge.mul(behind.oneMinus()).mul(0.13));
      c.assign(colour(here.g, clamp(floor(v.mul(7)), 0, 6)));
    }).Else(() => {
      const rim = float(0).toVar(), id = float(0).toVar();
      for (const o of around) { const q = T.sample(o).toVar(), on = step(0.5, q.a); id.assign(mix(id, q.g, on)); rim.assign(max(rim, on)); }
      c.assign(colour(id, float(7))); alpha.assign(rim);
    });
    alpha.mulAssign(share(at.add(U.off.mul(px)), 0));
    // stars: one flashes at the point, one rides on the light along the edge, one on the guard, one on the cap
    for (let i = 0; i < 4; i++) { const star = U.stars.element(i);
    const p = abs(floor(at.mul(U.size)).sub(floor(star.xy))).toVar(), r = star.z, arm = max(step(p.x, 0.5).mul(step(p.y, r)), step(p.y, 0.5).mul(step(p.x, r))), core = step(p.x.add(p.y), r.mul(0.42)), on = max(arm, core).mul(step(0.5, r));
    c.assign(mix(c, mix(vec3(0.22, 0.95, 1), vec3(1), max(core, step(p.x.add(p.y), r.mul(0.7)))), on)); alpha.assign(max(alpha, on)); }
    return vec4(c.mul(alpha), alpha);
  });
  const behind = Fn(() => {
    const at = uv(), px = vec2(1).div(U.size), shift = U.off.mul(px), k = close.sample(at.sub(shift).sub(U.drop.mul(px))).a.mul(0.5).oneMinus().mul(wide.sample(at.sub(shift).sub(U.drop.mul(1.7).mul(px))).a.mul(0.62).oneMinus()).oneMinus().mul(U.show);
    const g = floor(at.mul(U.size)).toVar(), grain = fract(g.x.mul(0.754877).add(g.y.mul(0.569840))).sub(0.5).mul(0.0009); // hides the steps in so soft a gradient
    // Light in the air behind the sword: wide, uneven shafts from far off at the upper left, drifting slowly through thin mist. The sword stands in it and keeps the light from what lies beyond.
    const q = at.sub(0.5).mul(vec2(U.size.x.div(U.size.y), 1)).toVar(), t = U.time, ray = q.sub(vec2(-1.15, -1.3)).toVar(), a = atan(ray.y, ray.x).toVar(), r = length(ray);
    const mist = mx_noise_float(vec3(q.mul(1.5).add(vec2(t.mul(0.085), t.mul(-0.05))), t.mul(0.1))).mul(0.6).add(mx_noise_float(vec3(q.mul(3.7).sub(vec2(t.mul(0.13), t.mul(0.05))), t.mul(0.15))).mul(0.3)).toVar();
    const bend = a.add(mist.mul(0.045)).add(sin(t.mul(0.21)).mul(0.03)), shaft = smoothstep(-0.35, 0.75, mx_noise_float(vec2(bend.mul(6.5), t.mul(0.13))).mul(0.85).add(mx_noise_float(vec2(bend.mul(17).add(9), t.mul(0.21))).mul(0.3)));
    const beam = smoothstep(0.62, 0.05, abs(a.sub(0.85))).mul(exp(r.mul(-0.85))).mul(shaft.mul(0.85).add(0.15)).mul(mist.mul(1.05).add(0.78)).mul(sin(t.mul(0.37)).mul(0.1).add(1)).toVar(); // the shafts sway, open and close, and breathe
    const gap = float(0).toVar(), to = vec2(0.36, 0.5).mul(vec2(U.size.y.div(U.size.x), 1)).mul(0.75); for (let i = 0; i < 9; i++) gap.addAssign(wide.sample(at.sub(shift).sub(to.mul((i + 0.6) / 9))).a.mul(1.25 - i / 9));
    beam.mulAssign(float(1).sub(min(gap.mul(0.2), 0.8).mul(U.show)));
    const glow = vec3(0.12, 0.72, 1).mul(beam);
    // the flashes throw a little light on the wall behind them
    const lit = float(0).toVar(); for (let i = 0; i < 4; i++) { const st = U.stars.element(i), e = length(g.sub(st.xy).sub(U.drop.mul(0.4))).div(st.w.max(1)); lit.addAssign(exp(e.mul(e).mul(-1)).mul(min(st.z.div(14), 1))); }
    return vec4(max(wall.sample(at).rgb.mul(beam.mul(3).add(1)).add(glow.mul(0.055)).mul(mix(vec3(1), vec3(0.06, 0.12, 0.28), k)).add(vec3(0.3, 0.95, 1).mul(lit).mul(0.011)).add(grain), 0), beam);
  });
  const linear = { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }, front = rtt(drawn(), 4, 4, linear), back = rtt(behind(), 4, 4, { ...linear, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  // The finished picture of the sword, kept once a frame for the layers that read it. Nothing of the last picture is mixed in: that showed as motion blur from close by.
  const next = new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, ...linear }), after = texture(next.texture), copy = new THREE.NodeMaterial(); copy.fragmentNode = Fn(() => front.sample(uv()))();
  const quad = new THREE.QuadMesh(copy);
  // Loose petals: each is pixel art on a grid of its own, which travels with it, so that it glides instead of hopping over the grid of the picture. Drawn in screen pixels.
  const petals = air ? pass(air(U, { ramps, hidden: (at) => dist(at.sub(U.off.div(U.size))), sword: (at) => after.sample(at.sub(U.off.div(U.size))).a }), camera).getTextureNode('output') : null;
  // Put together in screen pixels. The sword may stand anywhere between two art pixels, so it floats without a step; only the seams between its pixels are blended, one screen pixel wide.
  const main = Fn(() => {
    const at = uv(), pos = at.mul(U.size).sub(U.off), seam = floor(pos.add(0.5)).toVar(), s = after.sample(seam.add(clamp(pos.sub(seam).mul(U.fine), -0.5, 0.5)).div(U.size)).toVar(), w = back.sample(at).toVar(), t = U.time;
    // dust in the light, a grain the size of one art pixel, floating freely
    const dust = float(0).toVar();
    for (const [size, vx, vy, k] of [[38, 2.6, -3.4, 1], [57, -1.7, -5.2, 0.7]]) {
      const g = at.mul(U.size).add(vec2(t.mul(vx), t.mul(vy)).negate()).toVar(), cell = floor(g.div(size)).toVar(), h1 = fract(sin(dot(cell, vec2(12.9, 78.2)).add(size)).mul(4375.5)).toVar(), h2 = fract(h1.mul(91.7)), h3 = fract(h1.mul(337.3));
      const seat = cell.add(0.2).mul(size).add(vec2(h2, h3).mul(size * 0.6)).add(vec2(sin(t.mul(0.6).add(h1.mul(40))), cos(t.mul(0.47).add(h2.mul(40)))).mul(size * 0.12)), d = abs(g.sub(seat)).mul(U.fine), cover = clamp(U.fine.mul(0.5).add(0.5).sub(d), 0, 1);
      dust.addAssign(cover.x.mul(cover.y).mul(step(0.4, h1)).mul(sin(t.mul(0.9).add(h3.mul(30))).mul(0.5).add(0.5)).mul(k));
    }
    const b = smooth(at).toVar(), c = w.rgb.add(vec3(0.12, 0.72, 1).mul(w.a).mul(dust).mul(0.6)).mul(U.cut.oneMinus()).mul(b.a.oneMinus()).add(b.rgb).mul(s.a.oneMinus()).add(s.rgb).toVar(), alpha = mix(float(1), max(s.a, b.a), U.cut).toVar();
    c.addAssign(vec3(0.3, 0.9, 1).mul(smoothstep(0.03, 0.004, abs(along(at).sub(U.look.z)))).mul(max(s.a, b.a)).mul(0.9)); // the line of light that turns one into the other
    if (petals) { const o = petals.sample(at).mul(share(at, 0)).toVar(); c.assign(c.mul(o.a.oneMinus()).add(o.rgb)); alpha.assign(max(alpha, o.a)); }
    return vec4(c, alpha);
  });
  const pipeline = new THREE.RenderPipeline(renderer, main());
  let last = null;
  return { U, seen, render() { renderer.setRenderTarget(shape); cast.render(renderer); renderer.setRenderTarget(next); quad.render(renderer); renderer.setRenderTarget(null); pipeline.render(); }, size(w, h, fine) { U.size.value.set(w, h); U.fine.value = fine; view.setResolutionScale(1 / fine + 1e-6); front.setSize(w, h); back.setSize(w, h); next.setSize(w, h); shape.setSize(w, h); }, backdrop(cv) { last?.dispose(); last = new THREE.CanvasTexture(cv); last.colorSpace = THREE.SRGBColorSpace; last.minFilter = last.magFilter = THREE.NearestFilter; last.generateMipmaps = false; wall.value = last; } };
}
