/**
 * Measures how long a first visit takes on slow lines: the production build, gzipped, empty cache.
 *
 *   npm run build && node scripts/load.mjs
 */
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';
import { launch, SIZES } from './browser.mjs';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  const path = normalize(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html');
  const file = join('dist', path);
  if (path.includes('..') || !existsSync(file)) return void res.writeHead(404).end();
  const type = TYPES[extname(file)] ?? 'application/octet-stream';
  const zip = /text/.test(type);
  res.writeHead(200, { 'content-type': type, ...(zip ? { 'content-encoding': 'gzip' } : {}) });
  res.end(zip ? gzipSync(readFileSync(file)) : readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/?debug`;
const browser = await launch();

for (const [name, mbit, latency] of [['wifi, 25 Mbit/s', 25, 30], ['4G, 9 Mbit/s', 9, 90]]) {
  const context = await browser.newContext({ viewport: SIZES.desktop });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency, downloadThroughput: (mbit * 1e6) / 8, uploadThroughput: 1e6 });
  let bytes = 0;
  cdp.on('Network.loadingFinished', (e) => (bytes += e.encodedDataLength));
  const start = Date.now();
  const report = (what) => console.log(`${name}: ${what} after ${((Date.now() - start) / 1000).toFixed(1)} s, ${(bytes / 1e6).toFixed(1)} MB`);
  await page.goto(url);
  await page.waitForFunction(() => window.__globe?.ready, null, { timeout: 90000 });
  report('desk on screen');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `shots/first-${mbit}.png` });
  await page.waitForFunction(() => window.__globe.engine.globe, null, { timeout: 90000 });
  report('city in the globe');
  await context.close();
}
await browser.close();
server.close();
