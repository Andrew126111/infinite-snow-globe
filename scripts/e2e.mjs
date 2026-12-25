/**
 * Drives the site like a visitor: grabs and shakes the globe, scrolls through the glass, and so on.
 * Fails on wrong behaviour or on anything printed to the console.   npm run e2e [-- --gl] [-- --phone]
 */
import { mkdirSync } from 'node:fs';
import { launch, openSite, SIZES, startServer } from './browser.mjs';

const gl = process.argv.includes('--gl');
const size = process.argv.includes('--phone') ? 'phone' : 'desktop';
mkdirSync('shots', { recursive: true });
const server = await startServer();
const browser = await launch();
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name} ${detail}`);
};
const { page, problems } = await openSite(browser, server.url, { size, gl });
const { width, height } = SIZES[size];
const read = (fn, arg) => page.evaluate(fn, arg);
const place = () => read(() => ({ ...window.__globe.engine.place, s: window.__globe.engine.journey.position }));
const until = (fn, ms = 20000) => page.waitForFunction(fn, null, { timeout: ms }).then(() => true, () => false);

check('renders with the expected backend', (await read(() => window.__globe.stats().webgpu)) === !gl);

// --- pick up and shake
await read(() => window.__globe.seek('desk', 1));
await page.waitForTimeout(400);
const cx = width / 2;
const cy = height * 0.5;
const calm = await read(() => window.__globe.engine.globe.energy);
await page.mouse.move(cx, cy);
await page.mouse.down();
for (let i = 0; i < 26; i++) {
  await page.mouse.move(cx + Math.sin(i * 1.4) * width * 0.16, cy + Math.cos(i * 1.1) * 40);
  await page.waitForTimeout(16);
}
const held = await read(() => {
  const g = window.__globe.engine.globe;
  return { held: g.held, y: g.group.position.y, energy: g.energy, turned: 1 - Math.abs(g.group.quaternion.w) };
});
await page.screenshot({ path: `shots/e2e-shake-${size}${gl ? '-gl' : ''}.png` });
await page.mouse.up();
check('dragging picks the globe up', held.held && held.y > 0.115, `y=${held.y.toFixed(3)}`);
check('shaking stirs the snow', held.energy > calm + 0.25, `energy ${calm.toFixed(2)} -> ${held.energy.toFixed(2)}`);
await page.waitForTimeout(3500);
const rest = await read(() => {
  const g = window.__globe.engine.globe;
  return { y: g.group.position.y, tilt: 1 - Math.abs(g.group.quaternion.w), energy: g.energy };
});
check('released globe settles upright on the desk', Math.abs(rest.y - 0.1064) < 0.002 && rest.tilt < 0.01, JSON.stringify(rest));

// --- scroll through the glass and back out
await page.mouse.move(width * 0.9, height * 0.9);
for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 120);
check('scrolling dives into the first world', await until(() => window.__globe.engine.place.step === 1 && window.__globe.engine.place.phase === 'world'), JSON.stringify(await place()));
await page.waitForTimeout(500);
for (let i = 0; i < 14; i++) await page.mouse.wheel(0, -120);
check('scrolling back puts the glass together again', await until(() => window.__globe.engine.place.step === 0 && window.__globe.engine.place.phase === 'world'), JSON.stringify(await place()));

if (globalThis.extra) await globalThis.extra();
check('no console errors or warnings', problems.length === 0, [...new Set(problems)].slice(0, 6).join('\n      '));
await browser.close();
await server.close();
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
