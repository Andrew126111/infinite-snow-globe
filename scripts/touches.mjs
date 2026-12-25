/** Clicks one thing of every kind and saves a picture before and after: node scripts/touches.mjs city:0.1 lamp,window,car */
import { launch, openSite, startServer } from './browser.mjs';

const [spot, kinds] = process.argv.slice(2);
const [where, t] = spot.split(':');
const server = await startServer();
const browser = await launch();
const { page, problems } = await openSite(browser, server.url, {});
await page.evaluate(([w, v]) => ((window.__globe.engine.frozen = true), window.__globe.seek(w, v)), [where, Number(t)]);
await page.evaluate(() => (window.__globe.engine.frozen = true));
await page.waitForTimeout(1500);
for (const kind of kinds.split(',')) {
  // where on screen is a thing of this kind, big and well inside the frame?
  const at = await page.evaluate((k) => {
    const e = window.__globe.engine;
    const world = [...e.slots.values()].find((s) => s.world.touch && s.world.presence !== 0 && s.world.id === window.__globe.stats().at)?.world ?? [...e.slots.values()].find((s) => s.world.touch).world;
    const cam = e.camera;
    let best = null;
    for (let x = 0.08; x < 0.93; x += 0.02)
      for (let y = 0.08; y < 0.93; y += 0.03) {
        const hit = world.touch.find({ x: x * 2 - 1, y: 1 - y * 2, aspect: cam.aspect, camera: cam });
        if (hit?.kind !== k) continue;
        const d = hit.at.distanceTo(cam.position);
        const score = Math.abs(d - 14);
        if (!best || score < best.score) best = { x, y, d, score };
      }
    return best;
  }, kind);
  if (!at) {
    console.log(kind, 'not on screen');
    continue;
  }
  const { width, height } = page.viewportSize();
  await page.screenshot({ path: `shots/touch-${where}-${kind}-a.png` });
  await page.mouse.click(at.x * width, at.y * height);
  await page.waitForTimeout(2300);
  await page.screenshot({ path: `shots/touch-${where}-${kind}-b.png` });
  console.log(kind, 'at', at.x.toFixed(2), at.y.toFixed(2), `${at.d.toFixed(0)} m away`);
}
if (problems.length) console.log([...new Set(problems)].join('\n'));
await browser.close();
await server.close();
process.exit(0);
