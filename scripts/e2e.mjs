/**
 * Drives the site like a visitor: grabs and shakes the globe, scrolls through the glass, and so on.
 * Fails on wrong behaviour or on anything printed to the console.   npm run e2e [-- --gl] [-- --phone]
 * Five parts that do not depend on each other; name one to run only that:   npm run e2e -- --part=hands | loop | year | story | card
 */
import { mkdirSync } from 'node:fs';
import { cardHash, launch, openSite, SIZES, startServer } from './browser.mjs';

const gl = process.argv.includes('--gl');
const size = process.argv.includes('--phone') ? 'phone' : 'desktop';
const only = process.argv.find((a) => a.startsWith('--part='))?.slice(7);
const part = (name) => !only || only === name;
if (only && !['hands', 'loop', 'year', 'story', 'card'].includes(only)) throw new Error(`no part called ${only}`);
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

if (part('hands')) {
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

  // --- sound: running after the first gesture, neither silent nor clipping, and quiet when muted
  const loudest = async (ms) => {
    let top = 0;
    for (let i = 0; i < ms / 60; i++) {
      top = Math.max(top, await read(() => window.__globe.audio.peak()));
      await page.waitForTimeout(60);
    }
    return top;
  };
  await page.waitForTimeout(1500);
  const loud = await loudest(4000);
  check('sound plays without clipping', loud > 0.01 && loud < 0.99, `peak ${loud.toFixed(3)}`);
  await page.keyboard.press('m');
  await page.waitForTimeout(900);
  const quiet = await loudest(400);
  check('M mutes', quiet < 0.002, `peak ${quiet.toFixed(4)}`);
  await page.keyboard.press('m');

  // --- a shake carries into the world
  await read(() => window.__globe.seek('desk', 1));
  await page.waitForTimeout(300);
  for (let i = 0; i < 3; i++) await page.keyboard.press(' ');
  await page.waitForTimeout(200);
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 120);
  await until(() => window.__globe.engine.place.step === 1 && window.__globe.engine.place.phase === 'world');
  const storm = await read(() => window.__globe.engine.storm);
  check('a hard shake is a storm inside', storm > 0.5, `storm ${storm.toFixed(2)}`);

  // --- the giant hand
  await read(() => window.__globe.seek('city', 0.12));
  await page.waitForTimeout(300);
  await read(() => (window.__globe.engine.storm = 0.12));
  await page.keyboard.press(' ');
  await page.waitForTimeout(2300);
  const grip = await read(() => window.__globe.engine.world.giant.grip);
  await page.waitForTimeout(4200);
  const after = await read(() => ({ storm: window.__globe.engine.storm, grip: window.__globe.engine.world.giant.grip }));
  check('space calls the giant hand, which starts a storm and lets go', grip > 0.9 && after.storm > 0.6 && after.grip < 0.05, JSON.stringify({ grip, ...after }));

}

if (part('loop')) {
  // --- all the way round, by scrolling only, twice; nothing may pile up
  const names = await read(() => window.__globe.engine.o.worlds.map((w) => w.id));
  const round = [...names.slice(1), names[0]]; // the order a visitor meets them, starting from the desk
  const memory = [];
  const ids = [];
  await read(() => window.__globe.seek('desk', 0.5));
  for (let lap = 0; lap < 2; lap++) {
    for (const where of round) {
      const step = await read(() => window.__globe.engine.place.step);
      await read(() => {
        const e = window.__globe.engine; // skip most of the walk; the last part and the dive are travelled for real
        return window.__globe.engine.seek({ step: e.place.step, phase: 'world', t: 0.93 });
      });
      const arrived = page.waitForFunction((s) => window.__globe.engine.place.step === s + 1 && window.__globe.engine.place.phase === 'world', step, { timeout: 40000 }).then(() => true, () => false);
      for (let i = 0; i < 60 && (await read(() => window.__globe.engine.place.phase)) === 'world'; i++) {
        await page.mouse.wheel(0, 160);
        await page.waitForTimeout(100);
      }
      ids.push((await arrived) ? await read(() => window.__globe.engine.world.id) : `stuck before ${where}`);
    }
    memory.push(await read(() => ({ t: window.__globe.stats().textures, g: window.__globe.stats().geometries, worlds: window.__globe.engine.loaded.length })));
  }
  check('scrolling goes round the whole loop twice', ids.join() === [...round, ...round].join(), ids.join(' > '));
  check('memory stays level between laps', memory[1].t <= memory[0].t + 6 && memory[1].g <= memory[0].g + 6 && memory[1].worlds <= 2, JSON.stringify(memory));

}

// headless tabs never sleep, so the first one would fight the next ones for the graphics chip
await page.context().close();
if (part('year')) {
  // --- every place says its name, counts down, wishes a happy new year, and leaves a postcard you can pick up
  const { page: p3, problems: more } = await openSite(browser, server.url, { size, gl });
  const ask = (fn, arg) => p3.evaluate(fn, arg);
  const settled = () => p3.waitForFunction(() => !window.__globe.engine.busy && !window.__globe.engine.jumping, null, { timeout: 40000 });
  const trip = await ask(() => window.__globe.engine.o.worlds.map((w) => w.id));
  await ask(() => {
    window.__globe.engine.frozen = true;
    window.said = [];
    const watch = (sel) => new window.MutationObserver(() => window.said.push(document.querySelector(sel).textContent)).observe(document.querySelector(sel), { childList: true, characterData: true, subtree: true });
    ['.arrival', '.count-down', '.greeting'].forEach(watch);
  });
  for (const id of trip.slice(1)) {
    await settled();
    await ask((w) => ((window.said.length = 0), window.__globe.seek(w, 0.01)), id);
    await settled();
    await p3.waitForTimeout(300);
    for (let t = 0.1; t < 0.9; t += 0.004) {
      await ask(([w, at]) => window.__globe.seek(w, at), [id, t]);
      await p3.waitForTimeout(16);
    }
    await p3.waitForTimeout(700);
    const said = await ask(() => window.said.slice());
    const numbers = said.filter((x) => /^\d+$/.test(x)).map(Number);
    if (id !== 'home') check(`${id} counts down to midnight`, numbers.length >= 5 && numbers.at(-1) === 1 && numbers.every((n, i) => !i || n < numbers[i - 1]), numbers.join(' '));
    check(`${id} says where you are and wishes a happy new year`, said.length - numbers.length >= 2, said.filter((x) => !/^\d+$/.test(x)).join(' | '));
  }
  for (const id of trip) {
    await ask((w) => window.__globe.seek(w, 0.985), id);
    await settled();
    await p3.waitForTimeout(500);
    const spot = await ask(([w, h]) => {
      const hits = [];
      for (let y = 8; y < h; y += 12) for (let x = 8; x < w; x += 12) if (window.__globe.engine.postcardAt(x, y)) hits.push([x, y]);
      return { n: hits.length, at: hits.length ? [0, 1].map((k) => hits.reduce((a, q) => a + q[k], 0) / hits.length) : null };
    }, [width, height]);
    let opened = false;
    if (spot.at) {
      await p3.mouse.click(...spot.at);
      opened = await p3.waitForSelector('dialog.postcard[open]', { timeout: 3000 }).then(() => true, () => false);
      if (opened) await p3.keyboard.press('Escape');
    }
    if (!opened && (await p3.locator('.offered.on').count())) {
      await p3.click('.offered'); // out of sight on a narrow screen: the small picture in the corner
      opened = await p3.waitForSelector('dialog.postcard[open]', { timeout: 3000 }).then(() => true, () => false);
      await p3.keyboard.press('Escape');
    }
    check(`the postcard beside the globe in ${id} can be picked up`, opened || trip[(trip.indexOf(id) + 1) % trip.length] === 'desk', `${spot.n} spots`);
  }
  // --- the list of places: jump to one, see the cards that were picked up, send one
  await ask(() => (window.__globe.engine.frozen = false));
  await p3.mouse.move(width / 2, height / 3);
  await p3.click('.here');
  check('picked up postcards are kept in the list', (await p3.locator('.places .mini').count()) === trip.length - 1, 'kept');
  await p3.locator('.places .go').nth(1).click();
  check('the list jumps to a place', await p3.waitForFunction((w) => window.__globe.engine.world?.id === w && !window.__globe.engine.jumping, trip[2], { timeout: 40000 }).then(() => true, () => false));
  await p3.click('.here');
  await p3.locator('.places .mini').first().click();
  await p3.locator('dialog.postcard .main').click();
  check('a postcard can be sent with a globe of that place', (await p3.locator('input[name="world"]:checked').getAttribute('value')) === trip[1]);
  check('no console errors in the new year part', more.length === 0, [...new Set(more)].slice(0, 4).join());
  await p3.context().close();
}

// --- the keeper tells the story and walks for you, until you turn that off
if (part('story')) {
  const { page: p4, problems: more } = await openSite(browser, server.url, { size, gl });
  const caption = () => p4.evaluate(() => document.querySelector('.caption.on')?.textContent ?? '');
  const where = () => p4.evaluate(() => window.__globe.engine.place.t);
  await p4.waitForSelector('.begin.on', { timeout: 15000 });
  await p4.click('.begin');
  await p4.waitForSelector('.caption.on', { timeout: 5000 });
  check('the button on the desk begins the story', (await caption()).startsWith('Come closer'), await caption());
  await p4.evaluate(() => window.__globe.seek('city', 0.015));
  const heard = new Set();
  const from = await where();
  for (let i = 0; i < 48; i++) {
    heard.add(await caption());
    await p4.waitForTimeout(250);
  }
  const walked = (await where()) - from;
  check('the story explains the place and walks on by itself', walked > 0.03 && [...heard].some((x) => x.includes('Times Square')), `${walked.toFixed(3)} ${[...heard].join(' | ')}`);
  // racing on: one voice at most, no pile of shouts, and what belongs to a place stays there
  await p4.evaluate(() => {
    const { audio } = window.__globe, { speak, shout, leave } = audio, seen = (window.__heard = { now: 0, most: 0, voices: 0, shouts: [], left: 0 });
    audio.speak = (b, from, to, gain) => {
      const v = speak.call(audio, b, from, to, gain);
      let on = true;
      const over = () => on && ((on = false), seen.now--);
      setTimeout(over, (to - from) * 1000);
      seen.voices++;
      seen.most = Math.max(seen.most, ++seen.now);
      return { ...v, stop: (fade) => (over(), v.stop(fade)) };
    };
    audio.shout = (...x) => (seen.shouts.push(performance.now()), shout.apply(audio, x));
    audio.leave = () => (seen.left++, leave.call(audio));
  });
  await p4.evaluate(() => window.__globe.seek('city', 0.2));
  for (let i = 0; i < 26; i++) {
    await p4.evaluate(() => { for (let k = 0; k < 8; k++) document.querySelector('canvas').dispatchEvent(new window.WheelEvent('wheel', { deltaY: 130, cancelable: true, bubbles: true })); });
    await p4.waitForTimeout(700);
  }
  const heardFast = await p4.evaluate(() => window.__heard);
  const gaps = heardFast.shouts.slice(1).map((t, i) => t - heardFast.shouts[i]);
  check('racing through, only one voice speaks at a time', heardFast.voices > 1 && heardFast.most === 1, `${heardFast.voices} recordings, at most ${heardFast.most} at once`);
  check('racing through, the countdown does not shout on top of itself', heardFast.shouts.length > 0 && gaps.every((g) => g > 400), `${heardFast.shouts.length} shouts`);
  check('leaving a place leaves its sounds behind', heardFast.left > 0, `${heardFast.left} times`);
  await p4.keyboard.press('n');
  await p4.waitForTimeout(2500);
  const stopped = await where();
  await p4.waitForTimeout(1500);
  check('N turns the storyteller off, and you stand still', (await caption()) === '' && Math.abs((await where()) - stopped) < 0.003);
  check('no console errors in the story part', more.length === 0, [...new Set(more)].slice(0, 4).join());
  await p4.context().close();
}

// --- a globe somebody made, with text that tries to be code
if (part('card')) {
  const { page: p2, problems: more } = await openSite(browser, server.url, { size, gl, hash: cardHash('<img src=x onerror=alert(1)>|<script>alert(1)</script> hello|drowned') });
  p2.on('dialog', () => more.push('a script in the link ran'));
  await p2.waitForTimeout(1200);
  const made = await p2.evaluate(() => ({ next: window.__globe.engine.loaded[1], markup: document.querySelectorAll('#ui img, #ui script').length }));
  check('a made globe opens its own world and stays plain text', made.next === '1:drowned' && made.markup === 0 && more.length === 0, JSON.stringify(made) + more.join());
}
check('no console errors or warnings', problems.length === 0, [...new Set(problems)].slice(0, 6).join('\n      '));
await browser.close();
await server.close();
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
