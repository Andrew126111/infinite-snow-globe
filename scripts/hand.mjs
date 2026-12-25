/** Calls the giant hand and photographs the sequence: node scripts/hand.mjs city:0.12 [--gl] */
import { launch, openSite, startServer } from './browser.mjs';
const [where, t] = process.argv[2].split(':');
const gl = process.argv.includes('--gl');
const server = await startServer();
const browser = await launch();
const { page, problems } = await openSite(browser, server.url, { gl });
// travel through the glass for real, so the room outside is in the sky
await page.evaluate(([w]) => ((window.__globe.engine.frozen = true), window.__globe.seek({ city: 'desk', drowned: 'city' }[w] + '-dive', 0.9)), [where]);
await page.evaluate(([w, v]) => window.__globe.seek(w, v), [where, Number(t)]);
await page.mouse.move(700, 300);
await page.waitForTimeout(1500);
await page.evaluate(() => (window.__globe.engine.pitch.target = window.__globe.engine.pitch.value = 0.62));
await page.waitForTimeout(500);
await page.screenshot({ path: `shots/hand-${where}-0.png` });
await page.keyboard.press(' ');
for (let i = 1; i < 8; i++) {
  await page.waitForTimeout(650);
  await page.screenshot({ path: `shots/hand-${where}-${i}.png` });
}
await page.waitForTimeout(3000);
await page.screenshot({ path: `shots/hand-${where}-8.png` });
console.log(await page.evaluate(() => ({ storm: window.__globe.engine.storm, ...window.__globe.stats() })), [...new Set(problems)].slice(0, 5).join('\n'));
await browser.close();
await server.close();
process.exit(0);
