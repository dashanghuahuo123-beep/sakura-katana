// One page for all objects: #katana, #pistol, #f35. The menu in the corner changes from one to the other, and a desktop app (tools/exe.mjs) opens one of them.
import './style.css';
import { STUDIO } from './studio.js';
import { FLAT } from './flat/index.js';
import { createScenes } from './flat/scenes.js';

const still = matchMedia('(prefers-reduced-motion: reduce)').matches, scenes = createScenes(), win = window.__TAURI__?.window?.getCurrentWindow();
let id = null, flat = null;
async function route() {
  const meta = FLAT.find((w) => w.id === location.hash.slice(1)) || FLAT[0]; if (meta.id === id) return;
  id = meta.id; flat?.stop(); flat = null; document.documentElement.style.setProperty('--page', meta.page || STUDIO.far); document.title = meta.name; win?.setTitle(meta.name).catch(() => {}); scenes.show(id);
  const make = await meta.load(); if (id === meta.id) flat = make({ still, solo: true }); // unless they changed their mind meanwhile
}
addEventListener('hashchange', route); route();

// The desktop app: F11 for full screen, Escape leaves it, and no browser menu.
if (win) {
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('keydown', async (e) => {
    if (e.key === 'F11') { e.preventDefault(); if (!e.repeat) win.setFullscreen(!(await win.isFullscreen())); }
    else if (e.key === 'Escape' && (await win.isFullscreen())) win.setFullscreen(false);
    else if (e.key === 'F5' || (e.ctrlKey && e.key.toLowerCase() === 'r')) e.preventDefault();
  });
}
