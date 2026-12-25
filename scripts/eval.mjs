/** Runs one expression in the live page: node scripts/eval.mjs "window.__globe.stats()" */
import { launch, openSite, startServer } from './browser.mjs';
const server = await startServer();
const browser = await launch();
const { page, problems } = await openSite(browser, server.url, { gl: process.argv.includes('--gl') });
console.log(JSON.stringify(await page.evaluate(process.argv[2]), null, 1));
if (problems.length) console.log(problems.join('\n'));
await browser.close();
await server.close();
process.exit(0);
