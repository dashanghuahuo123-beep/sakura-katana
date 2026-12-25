// Pictures of one object. Needs the dev server (npm run dev).
//   node tools/flat.mjs katana                 one moment at 1080p -> shots/katana.png
//   node tools/flat.mjs katana 6,11,16 --size=960x800     other moments and sizes -> shots/katana-6.png ...
//   node tools/flat.mjs katana 4 --pose=0.5,0,1.2,3,0,0,name     from another side: turn, tilt, roll, zoom, shift x, y, the clock of the lights (0 to 13, may be left out), and a name -> shots/katana-name.png. Several: --pose=...:...
//   node tools/flat.mjs katana --cover         the menu picture -> public/covers/katana-l.webp and -s.webp
import { mkdirSync, writeFileSync } from 'node:fs';
import { COVER } from '../src/covers.js';
import { launch, URL } from './browser.mjs';

//   --style=1       the second look of a thing that has a switch
const args = process.argv.slice(2), id = args.find((a) => /^[a-z]/.test(a)) || 'katana', times = args.find((a) => /^[\d.,]+$/.test(a))?.split(',');
const [width, height] = (args.find((a) => a.startsWith('--size='))?.slice(7) || '1920x1080').split('x').map(Number);
const browser = await launch(), page = await browser.newPage({ viewport: { width, height } }), errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text())); page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`${URL}#${id}`);
await page.waitForFunction(() => window.__flat, null, { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(600);
const style = args.find((a) => a.startsWith('--style='))?.slice(8); if (style) await page.evaluate((n) => window.__flat.style(+n), style);
if (errors.length) console.log('errors:\n' + errors.slice(0, 5).join('\n'));
mkdirSync('shots', { recursive: true });
if (args.includes('--cover')) {
  for (const [name, { w }] of Object.entries(COVER.drawn)) { const buf = Buffer.from((await page.evaluate((n) => window.__flat.cover(n), w)).split(',')[1], 'base64'); writeFileSync(`public/covers/${id}-${name}.webp`, buf); console.log(`${id}-${name}.webp  ${(buf.length / 1024).toFixed(0)} kB`); }
} else if (args.some((a) => a.startsWith('--pose='))) { for (const p of args.find((a) => a.startsWith('--pose=')).slice(7).split(':')) { const v = p.split(','), name = isNaN(+v.at(-1)) ? v.pop() : 'pose'; await page.evaluate(([n, q]) => window.__flat.at(+n, q.map(Number)), [times?.[0] || 4, v]); await page.screenshot({ path: `shots/${id}-${name}.png` }); }
} else for (const t of times || [4]) { await page.evaluate((n) => window.__flat.at(+n), t); await page.screenshot({ path: `shots/${id}${times ? `-${t}` : ''}.png` }); }
if (!args.includes('--cover')) console.log(`${(await page.evaluate(() => window.__flat.time())).toFixed(1)} ms a frame`);
await browser.close();
