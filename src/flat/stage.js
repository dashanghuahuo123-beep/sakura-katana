// The 2D stage: the studio of studio.js seen straight on, a flat grey wall with hairline tiles.
import { STUDIO } from '../studio.js';

const TILE = 46;     // art pixels
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

// look: what one scene wants otherwise than the studio, for example { floor, far, line, lineStrength }
export function paintBackdrop(w, h, look = {}) {
  const S = { ...STUDIO, ...look };
  const cv = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = cv.getContext('2d');
  const img = g.createImageData(w, h), d = img.data, near = rgb(S.floor), far = rgb(S.far), line = rgb(S.line);
  const cx = Math.floor(w / 2), cy = Math.floor(h / 2), half = TILE >> 1;
  for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k += 4) {
    const dx = (x - cx) / (w / 2), dy = (y - cy) / (h / 2), r = Math.hypot(dx * 0.82, dy * 0.9);
    const away = Math.exp(-r * r * 1.5), vig = 1 + (S.vignette - 1) * smooth(0.7, 1.5, r);
    const on = (((x - cx + half) % TILE) + TILE) % TILE === 0 || (((y - cy + half) % TILE) + TILE) % TILE === 0;
    const l = on ? S.lineStrength * (0.35 + 0.65 * away) : 0, grain = ((x * 7 + y * 13 + ((x * y) % 5)) % 16) / 16; // hides the steps in the dark gradient
    for (let c = 0; c < 3; c++) { let v = far[c] + (near[c] - far[c]) * away; v += (line[c] - v) * l; d[k + c] = Math.floor(v * vig + grain); }
    d[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return cv;
}
