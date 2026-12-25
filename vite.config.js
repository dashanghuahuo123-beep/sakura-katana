import { build, defineConfig } from 'vite';
import { writeFileSync } from 'node:fs';

// Written after everything else: tells an open desktop app that a complete new build is there.
const stamp = { name: 'stamp', apply: 'build', closeBundle: () => writeFileSync('dist/katana.json', JSON.stringify({ built: Date.now() })) };

// While the dev server runs, every saved change is also built into dist, and an open desktop app reloads by itself.
const live = {
  name: 'live', apply: 'serve',
  configureServer(server) {
    let timer = 0, busy = false, again = false;
    const run = async () => {
      if (busy) { again = true; return; }
      busy = true;
      const t = performance.now();
      try { await build({ logLevel: 'error', build: { minify: false } }); server.config.logger.info(`desktop app updated in ${Math.round(performance.now() - t)} ms`, { timestamp: true }); }
      catch (e) { server.config.logger.error(`desktop app keeps the last good build: ${e.message}`); }
      busy = false;
      if (again) { again = false; run(); }
    };
    server.watcher.on('all', (_, file) => { if (/[\\/](src[\\/].*\.(js|css)|public[\\/].*|index\.html)$/.test(file)) { clearTimeout(timer); timer = setTimeout(run, 120); } });
  },
};

export default defineConfig({
  base: './', plugins: [stamp, live],
  server: { watch: { ignored: ['**/src-tauri/**', '**/shots/**', '**/dist/**', '**/tools/**', '**/notes/**'] } },
  build: { target: 'esnext', chunkSizeWarningLimit: 2000 },
});
