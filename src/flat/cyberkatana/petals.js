// Loose petals in the air, as pixel art worked out in the shader: every petal has a grid of art pixels of its own that travels and is blended at its seams only.
// A petal is flat here: its two axes are projected, and the tone comes from how it is turned to the light.
import * as THREE from 'three/webgpu';
import { Fn, If, abs, attribute, clamp, exp, float, floor, max, min, positionGeometry, smoothstep, step, texture, varying, vec2, vec4 } from 'three/tsl';
import { ID, LIGHT } from './look.js';

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), P = new THREE.Vector3();

export function createPetals(most) {
  const geo = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(2, 2); geo.index = plane.index; geo.setAttribute('position', plane.attributes.position); geo.instanceCount = 0;
  const [seat, axes, tone] = ['seat', 'axes', 'shade'].map((n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, a); return a; });
  // seat: middle in art pixels (y down), reach in art pixels, distance to the eye. axes: along and across the petal in art pixels. shade: tone, change of tone across it
  const scene = (U, { ramps, hidden, sword }) => {
    const s = attribute('seat', 'vec4'), x = attribute('axes', 'vec4'), k = attribute('shade', 'vec4'), room = new THREE.Scene();
    const card = (reach, shift, paint, order) => {
      const m = new THREE.NodeMaterial(); Object.assign(m, { transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
      const off = positionGeometry.xy.mul(reach), art = s.xy.add(shift).add(off); m.vertexNode = vec4(art.x.div(U.size.x).mul(2).sub(1), art.y.div(U.size.y).mul(2).oneMinus(), 0, 1);
      m.fragmentNode = Fn(() => paint(varying(off), varying(art).div(U.size)))(); const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.renderOrder = order; room.add(mesh);
    };
    const soft = s.z.mul(0.62).add(U.soft.mul(4)); // its shadow on the wall
    card(soft.mul(2.2), U.drop, (l, at) => { const r = l.div(soft); return vec4(0.0006, 0.0003, 0.0005, 1).mul(exp(r.dot(r).mul(-1.4)).mul(0.3).mul(k.z).mul(U.show).mul(U.cut.oneMinus()).mul(sword(at).oneMinus())); }, 0);
    const u = x.xy, v = x.zw, det = u.x.mul(v.y).sub(u.y.mul(v.x));
    const where = (q) => vec2(q.x.mul(v.y).sub(q.y.mul(v.x)), u.x.mul(q.y).sub(u.y.mul(q.x))).div(det).add(vec2(0.45, 0)); // art pixels -> along (0..1) and across the petal
    const inside = (p) => { const wide = smoothstep(0, 0.66, p.x).mul(0.4).add(0.07).sub(smoothstep(0.66, 1.06, p.x).mul(0.3)), a = abs(p.y).div(max(wide, 0.01)); return step(0, p.x).mul(step(a, 1)).mul(step(p.x, float(1).sub(max(a.oneMinus(), 0).pow(1.5).mul(0.17)))); };
    const pixel = (c) => { // one art pixel of the petal: colour and cover
      const q = c.add(0.5), p = where(q).toVar(), on = inside(p).toVar(), rim = max(max(inside(where(q.add(vec2(1, 0)))), inside(where(q.sub(vec2(1, 0))))), max(inside(where(q.add(vec2(0, 1)))), inside(where(q.sub(vec2(0, 1))))));
      const t = k.x.add(p.x.sub(0.5).mul(0.3)).add(p.y.mul(k.y)).sub(step(p.x, 0.24).mul(0.1)).sub(step(abs(p.y), 0.05).mul(step(p.x, 0.62)).mul(0.1)), i = clamp(floor(t.mul(7)), 0, 6);
      return vec4(texture(ramps, vec2(on.mul(i).add(on.oneMinus().mul(7)).add(0.5).div(8), (ID.petal + 0.5) / 16)).rgb, 1).mul(max(on, rim));
    };
    card(s.z.add(2), vec2(0), (l, at) => {
      const seam = floor(l.add(0.5)).toVar(), f = clamp(l.sub(seam).mul(U.fine), -0.5, 0.5).add(0.5).toVar(), c = vec4(0).toVar();
      for (const a of [0, 1]) for (const b of [0, 1]) c.addAssign(pixel(seam.add(vec2(a - 1, b - 1))).mul((a ? f.x : f.x.oneMinus()).mul(b ? f.y : f.y.oneMinus())));
      return c.mul(step(s.w, hidden(at)));
    }, 1);
    return room;
  };
  let n = 0;
  return {
    scene, begin() { n = 0; },
    // p: place, q: how it is turned, size, all in the world; view: { camera, w, h, dx, dy } with what the picture is shifted by, in art pixels
    add(p, q, size, { camera, w, h, dx, dy }) {
      if (n >= most || size < 0.004) return; const far = camera.position.z - p.z, k = ((h * camera.projectionMatrix.elements[5]) / 2 / far) * size; P.copy(p).project(camera);
      X.set(1, 0, 0).applyQuaternion(q); Y.set(0, 1, 0).applyQuaternion(q); Z.set(0, 0, 1).applyQuaternion(q); if (Y.z < 0) Y.negate();
      let ux = X.x * k, uy = -X.y * k, vx = Z.x * k, vy = -Z.y * k; const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy), det = ux * vy - uy * vx, sign = det < 0 ? -1 : 1, least = 1.5; // seen from the side it stays a thin line and does not vanish
      if (lu >= lv) { const lack = least - Math.abs(det) / lu; if (lack > 0) { vx += (-uy / lu) * lack * sign; vy += (ux / lu) * lack * sign; } } else { const lack = least - Math.abs(det) / lv; if (lack > 0) { ux += (vy / lv) * lack * sign; uy += (-vx / lv) * lack * sign; } }
      const lit = Math.max(Y.dot(LIGHT), 0) * 0.6 + 0.26 + Y.y * 0.07 + Y.z * 0.08, small = Math.min(1, k / 5);
      seat.setXYZW(n, (P.x * 0.5 + 0.5) * w + dx, (0.5 - P.y * 0.5) * h + dy, Math.hypot(ux, uy) * 0.6 + Math.hypot(vx, vy) * 0.5 + 1, far); axes.setXYZW(n, ux, uy, vx, vy); tone.setXYZW(n, lit, Z.dot(LIGHT) * 0.3, small, 0); n++;
    },
    end() { geo.instanceCount = n; for (const a of [seat, axes, tone]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; } },
  };
}
