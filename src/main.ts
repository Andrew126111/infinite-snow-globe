import { Story } from './story';
import './ui/style.css';
import { GlobeAudio } from './audio/audio';
import type { QualityLevel } from './config';
import { Gpu } from './core/gpu';
import { Input } from './core/input';
import { Engine, type WorldSpec } from './engine';
import { cardFromHash } from './share/link';
import { Guide } from './ui/guide';
import { JourneyUi } from './ui/journey';
import { loadSettings, Ui } from './ui/ui';
import { CITY_SECONDS, CityWorld } from './worlds/city';
import { ChongqingWorld } from './worlds/chongqing';
import { PLACES } from './places';
import { DeskWorld } from './worlds/desk';
import { DrownedWorld } from './worlds/drowned';
import { EgyptWorld } from './worlds/egypt';
import { HomeWorld } from './worlds/home';
import { KingstonWorld } from './worlds/kingston/kingston';
import { RioWorld } from './worlds/rio';
import { TokyoWorld } from './worlds/tokyo';
import { HoiAnWorld } from './worlds/hoian';

const params = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const root = document.querySelector<HTMLElement>('#ui')!;
const settings = loadSettings();

function pickQuality(): QualityLevel {
  const asked = params.get('quality') ?? settings.quality;
  if (asked === 'low' || asked === 'medium' || asked === 'high') return asked;
  const phone = matchMedia('(pointer: coarse)').matches;
  if (phone || !('gpu' in navigator)) return 'low';
  return 'medium';
}

/** The order of worlds. A globe someone made puts its own world first. */
function route(first: string | undefined): WorldSpec[] {
  const desk: WorldSpec = { id: 'desk', make: () => new DeskWorld(), seconds: 4, engraving: 'The desk where it began' };
  const city: WorldSpec = { id: 'city', make: () => new CityWorld(), seconds: CITY_SECONDS, engraving: 'New York, one second to midnight' };
  const drowned: WorldSpec = { id: 'drowned', make: () => new DrownedWorld(), seconds: 36, engraving: 'What the tide kept' };
  const kingston: WorldSpec = { id: 'kingston', make: () => new KingstonWorld(), seconds: 56, engraving: 'The minute that would not pass' };
  const chongqing: WorldSpec = { id: 'chongqing', make: () => new ChongqingWorld(), seconds: 52, engraving: 'The night the river rose' };
  const egypt: WorldSpec = { id: 'egypt', make: () => new EgyptWorld(), seconds: 50, engraving: 'Where the sand remembers' };
  const home: WorldSpec = { id: 'home', make: () => new HomeWorld(), seconds: 64, engraving: 'The light left on for you' };
  const tokyo: WorldSpec = { id: 'tokyo', make: () => new TokyoWorld(), seconds: 70, engraving: 'Where paper learns to fly' };
  const hoian: WorldSpec = { id: 'hoian', make: () => new HoiAnWorld(), seconds: 66, engraving: 'What the river remembers' };
  const rio: WorldSpec = { id: 'rio', make: () => new RioWorld(), seconds: 72, engraving: 'The seventh wave' };
  const places = [city, tokyo, kingston, rio, chongqing, hoian, egypt, home];
  // no longer on the way, but globes that were shared with it still open it
  const chosen = [...places, drowned].find((w) => w.id === first);
  return [desk, ...(chosen ? [chosen] : []), ...places.filter((w) => w !== chosen)].map((w) => ({ ...w, title: PLACES[w.id]?.name }));
}

async function boot(): Promise<void> {
  const title = root.querySelector('.title');
  const gpu = await Gpu.create(canvas, pickQuality(), params.has('gl'));
  const calm = settings.calm ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
  const card = cardFromHash(location.hash);
  const audio = new GlobeAudio();
  audio.setMuted(settings.muted);
  const worlds = route(card?.world);
  const engine = new Engine(gpu, { worlds, card, reducedMotion: calm, audio });
  const resize = (): void => engine.resize(window.innerWidth, window.innerHeight);
  window.addEventListener('resize', resize);
  resize();
  await engine.start();

  const story = new Story(root, engine, audio, worlds, settings.story, settings.muted);
  const ui = new Ui(root, settings, calm, {
    mute: (m) => {
      audio.setMuted(m);
      audio.wake();
      story.setMuted(m);
    },
    calm: (on) => (engine.reducedMotion = on),
    story: (on) => {
      audio.wake();
      story.setOn(on);
    },
    restart: () => location.reload(),
  });
  const journey = new JourneyUi(root, worlds.map((w) => w.id), {
    jump: (id) => {
      ui.say(`On the way to ${PLACES[id]?.name ?? 'your desk'}`, 30);
      void engine.jump(id).finally(() => ui.hush());
    },
    send: (id, words) => ui.make(id, words),
  });
  engine.onPostcard = (id) => journey.read(id);
  const guide = new Guide(engine, ui, journey, card, () => story.walks);

  const input = new Input(canvas, {
    grab: (x, y) => {
      if (!engine.overGlobe(x, y)) return false;
      engine.globe?.grab();
      return true;
    },
    drag: (dx, dy) => engine.dragGlobe(dx, dy),
    drop: () => engine.globe?.release(),
    look: (dx, dy) => engine.look(dx, dy),
    tap: (x, y) => {
      if (engine.tap(x, y)) guide.touched();
    },
    wake: () => audio.wake(),
    key: (k) => {
      if (k === ' ') engine.shake();
      if (k === 'm') ui.setMuted(!audio.muted);
      if (k === 'n') ui.setStory(!settings.story);
      if (k === 'Enter') engine.journey.push(2.5);
    },
  });
  canvas.addEventListener('pointermove', (e) => {
    engine.point(e.clientX, e.clientY);
    if (e.pointerType !== 'mouse' || e.buttons) return;
    const over = engine.hover(e.clientX, e.clientY);
    canvas.classList.toggle('globe', over === 'globe');
    canvas.classList.toggle('touch', over === 'touch');
  });
  window.addEventListener('hashchange', () => location.reload()); // someone pasted another globe

  let last = performance.now();
  let average = 16;
  gpu.renderer.setAnimationLoop((now: number) => {
    const raw = now - last;
    last = now;
    const dt = Math.min(raw / 1000, 0.05);
    average += (raw - average) * 0.05;
    engine.stats.frameMs = average;
    if (raw < 250 && !params.has('debug') && gpu.adapt(average, dt, engine.place.phase === 'dive')) resize();
    const thrust = input.takeThrust(dt);
    if (thrust) story.touched();
    engine.journey.push(thrust);
    story.update(dt);
    engine.frame(dt);
    guide.update(dt);
  });
  canvas.classList.add('ready');
  // a fast line should still get to read the title
  setTimeout(() => title?.classList.add('gone'), 4200);
  setTimeout(() => title?.remove(), 6500);

  if (params.has('debug')) {
    Object.assign(window, {
      __globe: {
        ready: true,
        engine,
        audio,
        story,
        seek: async (where: string, t: number) => {
          const [name, dive] = where.split('-');
          const loop = /\d$/.test(name!) ? Number(name!.slice(-1)) : 0;
          const step = worlds.findIndex((w) => w.id === name!.replace(/\d$/, '')) + loop * worlds.length;
          await engine.seek({ step, phase: dive ? 'dive' : 'world', t });
        },
        stats: () => ({ ...engine.stats, frameMs: +engine.stats.frameMs.toFixed(1), loaded: engine.loaded, webgpu: gpu.isWebGPU, textures: gpu.renderer.info.memory.textures, geometries: gpu.renderer.info.memory.geometries }),
      },
    });
  }
}

boot().catch((e: unknown) => {
  console.error(e);
  Ui.fail(root, 'This browser could not start the 3D view. A recent Chrome, Edge, Safari or Firefox should work.');
});
