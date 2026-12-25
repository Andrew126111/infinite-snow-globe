/**
 * Takes screenshots along the track.
 *
 *   npm run shots -- desk:0.2 desk-dive:0.45 city:0.5       places as world:t or world-dive:t
 *   desk:1@0.5,0.4,0.6>0,0.3,0,40              ...or from a fixed camera: @position>target,fov
 *   desk:1!0.5,0.4                             ...and click there first (fractions of the screen)
 *   options: --phone  --gl (WebGL2 fallback)  --name=prefix  --settle=1.5 (seconds)  --query=&quality=low
 */
import { mkdirSync } from 'node:fs';
import { cardHash, launch, openSite, startServer } from './browser.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const places = args.filter((a) => !a.startsWith('--'));
const size = args.includes('--phone') ? 'phone' : 'desktop';
const gl = args.includes('--gl');
const name = opt('name', '');
const settle = Number(opt('settle', '1.5'));

mkdirSync('shots', { recursive: true });
const server = await startServer();
const browser = await launch();
const { page, problems } = await openSite(browser, server.url, { size, gl, query: opt('query', ''), hash: opt('card') ? cardHash(opt('card')) : '' });
if (!args.includes('--ui')) await page.addStyleTag({ content: '#ui{display:none}' });
let views = 0;
for (const place of places.length ? places : ['desk:0.2']) {
  const [main, click] = place.split('!');
  const [spot, view] = main.split('@');
  const [where, t] = spot.split(':');
  await page.evaluate(([w, v]) => ((window.__globe.engine.frozen = true), window.__globe.seek(w, v)), [where, Number(t)]).catch((e) => problems.push(e.message));
  await page.evaluate((v) => {
    if (!v) return void (window.__globe.engine.inspect = null);
    const [pos, rest] = v.split('>');
    const r = rest.split(',').map(Number);
    window.__globe.engine.inspect = { pos: pos.split(',').map(Number), look: r.slice(0, 3), fov: r[3] ?? 45 };
  }, view);
  await page.evaluate(() => (window.__globe.engine.frozen = true)); // hold still, dives would run on
  await page.waitForTimeout(settle * 1000);
  if (click) {
    const { width, height } = page.viewportSize();
    const [x, y] = click.split(',').map(Number);
    await page.mouse.click(x * width, y * height);
    await page.waitForTimeout(900);
  }
  const file = `shots/${name}${where}-${t}${view ? '-view' + ++views : ''}${click ? '-tap' + ++views : ''}${size === 'phone' ? '-phone' : ''}${gl ? '-gl' : ''}.png`;
  await page.screenshot({ path: file });
  console.log(file, JSON.stringify(await page.evaluate(() => window.__globe.stats())));
}
if (problems.length) console.log([...new Set(problems)].slice(0, 12).join('\n'));
await browser.close();
await server.close();
process.exit(0);
