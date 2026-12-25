// A real Chrome or Edge with WebGPU, for the other tools.
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
export const URL = `http://localhost:${readFileSync('package.json', 'utf8').match(/--port (\d+)/)[1]}/`; // the port is written in package.json only
export async function launch(extra = []) {
  for (const channel of process.env.CHANNEL ? [process.env.CHANNEL] : ['chrome', 'msedge']) { // CHANNEL=msedge: the engine the desktop app runs on
    try { return await chromium.launch({ channel, args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--ignore-gpu-blocklist', ...extra] }); } catch (e) { if (channel === 'msedge' || process.env.CHANNEL) throw e; }
  }
}
