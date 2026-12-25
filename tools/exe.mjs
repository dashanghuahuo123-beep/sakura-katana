// A desktop app for Windows that opens one object.   node tools/exe.mjs katana          needs the dev server for the icon
//   --to=<folder>   puts the exe there instead of on the desktop. Needs Rust (cargo)
//   --icon   only draws the icon -> src-tauri/icons/<id>.ico and shots/icon.png
// All of them share the shell in src-tauri; name, icon and first page are laid over tauri.conf.json for this one build.
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, URL } from './browser.mjs';

const id = process.argv.slice(2).find((a) => !a.startsWith('--')), meta = id && (await import(pathToFileURL(`src/flat/${id}/meta.js`))).default;
if (!meta) { console.error('usage: node tools/exe.mjs <object, for example katana> [--to=<folder>]'); process.exit(1); }

// ---- icon: the menu picture on a dark tile; small sizes show only its best part
const browser = await launch(), page = await browser.newPage({ viewport: { width: 900, height: 700 } });
await page.goto(`${URL}index.html#${id}`); await page.waitForFunction(() => window.__flat, null, { timeout: 60000 }); await page.waitForTimeout(500);
const sizes = [256, 128, 64, 48, 32, 24, 16];
const pictures = await page.evaluate(async ([list, part, tint, dark]) => {
  const img = new Image(); img.src = await window.__flat.cover(720); await img.decode();
  return list.map((n) => {
    const c = Object.assign(document.createElement('canvas'), { width: n, height: n }), g = c.getContext('2d'), small = n <= 64, [x, y, s] = small && part ? part : [40, 20, 660];
    g.beginPath(); g.roundRect(0, 0, n, n, n * 0.2); g.clip(); const f = g.createRadialGradient(n * 0.35, n * 0.3, 0, n * 0.5, n * 0.5, n * 0.8); f.addColorStop(0, '#4a3a46'); f.addColorStop(1, dark); g.fillStyle = f; g.fillRect(0, 0, n, n);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; const m = small ? 0 : n * 0.03; g.drawImage(img, x, y, s, s, m, m, n - 2 * m, n - 2 * m);
    if (n >= 32) { g.strokeStyle = tint; g.globalAlpha = 0.35; g.lineWidth = Math.max(1, n / 64); g.beginPath(); g.roundRect(g.lineWidth / 2, g.lineWidth / 2, n - g.lineWidth, n - g.lineWidth, n * 0.19); g.stroke(); }
    return c.toDataURL('image/png').split(',')[1];
  });
}, [sizes, meta.icon, meta.tint, meta.page || '#17181a']);
await browser.close();
const png = pictures.map((p) => Buffer.from(p, 'base64')), head = Buffer.alloc(6 + 16 * png.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(png.length, 4); let at = head.length;
png.forEach((p, i) => { const o = 6 + i * 16; head[o] = head[o + 1] = sizes[i] % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(p.length, o + 8); head.writeUInt32LE(at, o + 12); at += p.length; });
writeFileSync(`src-tauri/icons/${id}.ico`, Buffer.concat([head, ...png])); mkdirSync('shots', { recursive: true }); writeFileSync('shots/icon.png', png[0]); writeFileSync('shots/icon-small.png', png[4]);
if (process.argv.includes('--icon')) process.exit(0);

// ---- app
const main = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')), window = { ...main.app.windows[0], title: meta.name, url: `index.html#${id}`, backgroundColor: meta.page || main.app.windows[0].backgroundColor };
const over = { productName: meta.name, identifier: `app.pixel${id}.desktop`, app: { windows: [window] }, bundle: { icon: [`icons/${id}.ico`] } };
const touch = () => utimesSync('src-tauri/src/main.rs', new Date(), new Date()), cargo = readFileSync('src-tauri/Cargo.toml', 'utf8').match(/name = "(.+?)"/)[1];
execSync('npx vite build', { stdio: 'inherit' }); touch();
execSync('cargo build --release --manifest-path src-tauri/Cargo.toml', { stdio: 'inherit', env: { ...process.env, TAURI_CONFIG: JSON.stringify(over) } });
const desk = process.argv.find((a) => a.startsWith('--to='))?.slice(5) || [join(homedir(), 'Desktop'), process.env.OneDrive && join(process.env.OneDrive, 'Desktop')].find((d) => d && existsSync(d)) || '.'; mkdirSync(desk, { recursive: true });
const from = `src-tauri/target/release/${cargo}.exe`, to = join(desk, `${meta.name}.exe`), old = join(desk, `${meta.name} (old).exe`);
try { rmSync(old, { force: true }); } catch { /* still running */ }
try { copyFileSync(from, to); } catch { if (existsSync(to)) renameSync(to, old); copyFileSync(from, to); console.log('The old window stays open until you close it.'); } // a running copy cannot be overwritten, only renamed
touch(); // so that the next build does not take this one's name and icon
console.log('Installed:', to);
