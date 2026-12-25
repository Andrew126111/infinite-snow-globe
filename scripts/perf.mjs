/**
 * Measures what a frame really costs: draws frames as fast as possible and waits for the graphics chip each time.
 * A browser never shows more than 60 (or 120) frames a second, so the normal frame rate hides how close to the edge we are.
 *
 *   npm run perf                      a sharp laptop screen (1440 x 810 at 2x)
 *   npm run perf -- --quality=low     or name places: npm run perf -- city:0.5
 */
import { launch, startServer } from './browser.mjs';

const quality = process.argv.find((a) => a.startsWith('--quality='))?.slice(10) ?? 'medium';
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const server = await startServer();
const browser = await launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 2 });
const page = await context.newPage();
await page.goto(`${server.url}?debug&quality=${quality}`);
await page.waitForFunction(() => window.__globe?.engine.globe, null, { timeout: 60000 });
for (const place of only.length ? only : ['desk:0.5', 'desk-dive:0.2', 'desk-dive:0.4', 'desk-dive:0.47', 'desk-dive:0.6', 'city:0.17', 'city:0.57', 'city-dive:0.42', 'drowned:0.42']) {
  const [where, t] = place.split(':');
  const r = await page.evaluate(async ([w, v]) => {
    const { engine, seek } = window.__globe;
    engine.frozen = true;
    await seek(w, v);
    await new Promise((done) => setTimeout(done, 1500));
    const { renderer } = engine.gpu;
    const loop = renderer.getAnimationLoop?.() ?? renderer._animation?.getAnimationLoop?.();
    renderer.setAnimationLoop(null);
    const queue = renderer.backend.device.queue;
    const all = [];
    const cpu = [];
    for (let i = 0; i < 50; i++) {
      const a = performance.now();
      engine.frame(1 / 60);
      cpu.push(performance.now() - a);
      await queue.onSubmittedWorkDone();
      all.push(performance.now() - a);
    }
    renderer.setAnimationLoop(loop);
    const mid = (x) => x.sort((p, q) => p - q)[Math.floor(x.length / 2)].toFixed(1);
    return { frame: mid(all), cpu: mid(cpu), size: renderer.domElement.width + 'x' + renderer.domElement.height };
  }, [where, Number(t)]);
  console.log(`${place.padEnd(16)} ${r.frame.padStart(5)} ms per frame   (processor ${r.cpu} ms)   ${r.size}`);
}
await browser.close();
await server.close();
process.exit(0);
