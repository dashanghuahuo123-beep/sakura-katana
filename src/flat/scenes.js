// The menu in the upper left corner: one button that opens a list of all things with a scene of their own, each with its picture. It is made from the list in index.js, so a new folder shows up by itself (`menu: false` in its meta.js keeps it out). An entry is a link to #id; main.js follows it. The menu itself stays while the scenes change.
import { FLAT } from './index.js';

export const SCENES = FLAT.filter((w) => w.menu !== false);
const ICON = ['#############', '#############', '.............', '.............', '#############', '#############', '.............', '.............', '#############', '#############'];

export function createScenes() {
  const box = document.createElement('nav'); box.className = 'bar scenes'; box.setAttribute('aria-label', 'Scenes'); box.style.setProperty('--n', 1); box.hidden = true;
  box.innerHTML = `<button type="button" title="Scenes" aria-label="Scenes" aria-haspopup="true" aria-expanded="false"><svg viewBox="0 0 13 10" width="26" height="20" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="${ICON.map((r, y) => (r[0] === '#' ? `M0 ${y}h13v1h-13z` : '')).join('')}"/></svg></button><div class="veil"></div><div class="list"></div>`;
  const [button, veil, list] = box.children, base = import.meta.env.BASE_URL;
  const links = SCENES.map((w) => {
    const a = document.createElement('a'); a.href = `#${w.id}`; a.style.setProperty('--tint', w.tint); a.innerHTML = '<i></i><span></span>'; a.querySelector('span').textContent = w.name; a.querySelector('i').style.backgroundImage = `url("${base}covers/${w.id}-s.webp")`;
    a.addEventListener('click', () => open(false)); a.addEventListener('pointerenter', () => w.load().catch(() => {})); list.append(a); return a; // its code is fetched while the hand is on the way
  });
  let wide = false, watch = 0;
  const open = (to, back = false) => { wide = to; box.classList.toggle('open', to); button.setAttribute('aria-expanded', to); button.setAttribute('aria-pressed', to); if (to) (links.find((a) => a.hasAttribute('aria-current')) || links[0]).focus({ focusVisible: false }); else if (back) button.focus(); else document.activeElement?.blur(); };
  button.addEventListener('click', () => open(!wide)); veil.addEventListener('pointerdown', (e) => { e.preventDefault(); open(false); });
  box.addEventListener('keydown', (e) => { // nothing pressed in here reaches the scene
    if (e.key === 'F11') return; if (!wide && !['Enter', ' ', 'ArrowDown'].includes(e.key)) return; e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); return open(false, true); } const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); if (!wide) return open(true); links[(links.indexOf(document.activeElement) + d + links.length) % links.length].focus();
  });
  document.body.append(box);
  return {
    // which one is shown, or null for none of them
    show(id) {
      clearInterval(watch); const w = SCENES.find((s) => s.id === id); box.hidden = !w; if (!w) return box.classList.remove('open', 'busy');
      box.className = `bar scenes ${w.skin || ''}`; wide = false; links.forEach((a, i) => { if (SCENES[i] === w) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
      const since = performance.now(); watch = setInterval(() => { const there = document.querySelector('canvas.flat.ready'); box.classList.toggle('busy', !there && performance.now() - since > 500); if (there) clearInterval(watch); }, 80); // three small squares while its shaders are prepared
    },
  };
}
