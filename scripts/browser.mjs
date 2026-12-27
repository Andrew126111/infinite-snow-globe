/** Shared helpers: starts the dev server if needed and opens the site in the installed Chrome with the real GPU. */
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

export const SIZES = {
  desktop: { width: 1440, height: 810, deviceScaleFactor: 1 },
  phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};

export async function startServer() {
  const server = await createServer({ server: { port: 0 }, logLevel: 'silent' });
  await server.listen();
  return { url: server.resolvedUrls.local[0], close: () => server.close() };
}

// --disable-audio-output: sound is worked out as usual but goes to a stand-in for the speakers, so tests do not depend on them
export const launch = () =>
  chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-audio-output', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : ['--enable-unsafe-webgpu'])],
  });

/** Opens a page and collects everything that goes wrong on it. */
export async function openSite(browser, base, { size = 'desktop', gl = false, query = '', hash = '' } = {}) {
  const { width, height, ...rest } = SIZES[size];
  const context = await browser.newContext({ viewport: { width, height }, ...rest });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text().slice(0, 1200)}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.stack?.slice(0, 1200)}`));
  await page.goto(`${base}?debug${gl ? '&gl' : ''}${query}${hash}`);
  await page.waitForFunction(() => window.__globe?.engine.globe, null, { timeout: 60000 }).catch(() => problems.push('timeout: the globe never became ready'));
  return { page, context, problems };
}

/** Link part for a made-up globe, the same format as src/share/link.ts: "Mia|Some words|city" */
export function cardHash(text) {
  const [name, message, world = 'city'] = text.split('|');
  return '#g=' + Buffer.from(JSON.stringify([1, name, message, ['city', 'drowned', 'egypt', 'chongqing', 'kingston', 'tokyo', 'hoian', 'home', 'rio'].indexOf(world)])).toString('base64url');
}
