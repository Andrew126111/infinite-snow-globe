import './ui/style.css';
import type { QualityLevel } from './config';
import { Gpu } from './core/gpu';
import { Input } from './core/input';
import { Engine } from './engine';
import { CityWorld } from './worlds/city';
import { DeskWorld } from './worlds/desk';
import { StubWorld } from './worlds/stub';

const params = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;

function pickQuality(): QualityLevel {
  const asked = params.get('quality');
  if (asked === 'low' || asked === 'medium' || asked === 'high') return asked;
  const phone = matchMedia('(pointer: coarse)').matches;
  if (phone || !('gpu' in navigator)) return 'low';
  return 'medium';
}

async function boot(): Promise<void> {
  const gpu = await Gpu.create(canvas, pickQuality(), params.has('gl'));
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const engine = new Engine(gpu, {
    worlds: [
      { id: 'desk', make: () => new DeskWorld(), seconds: 4 },
      { id: 'city', make: () => new CityWorld(), seconds: 34 },
      { id: 'drowned', make: () => new StubWorld('drowned'), seconds: 30 },
    ],
    card: null,
    reducedMotion,
  });
  const resize = (): void => engine.resize(window.innerWidth, window.innerHeight);
  window.addEventListener('resize', resize);
  resize();
  await engine.start();

  const input = new Input(canvas, {
    grab: (x, y) => {
      if (!engine.overGlobe(x, y)) return false;
      engine.globe?.grab();
      return true;
    },
    drag: (dx, dy) => engine.dragGlobe(dx, dy),
    drop: () => engine.globe?.release(),
    look: (dx, dy) => engine.look(dx, dy),
    tap: (x, y) => void engine.tap(x, y),
    wake: () => {},
    key: (k) => {
      if (k === ' ') engine.globe?.jolt();
      if (k === 'Enter') engine.journey.push(2.5);
    },
  });

  let last = performance.now();
  let average = 16;
  const loop = (now: number): void => {
    const raw = now - last;
    last = now;
    const dt = Math.min(raw / 1000, 0.05);
    average += (raw - average) * 0.05;
    engine.stats.frameMs = average;
    if (raw < 250 && !params.has('debug') && gpu.adapt(average, dt)) resize();
    engine.journey.push(input.takeThrust(dt));
    engine.frame(dt);
  };
  gpu.renderer.setAnimationLoop(loop);

  if (params.has('debug')) {
    const ids = ['desk', 'city', 'drowned'];
    Object.assign(window, {
      __globe: {
        ready: true,
        engine,
        seek: async (where: string, t: number) => {
          const [name, dive] = where.split('-');
          const loop = /\d$/.test(name!) ? Number(name!.slice(-1)) : 0;
          const step = ids.indexOf(name!.replace(/\d$/, '')) + loop * 3;
          await engine.seek({ step, phase: dive ? 'dive' : 'world', t });
        },
        stats: () => ({ ...engine.stats, frameMs: +engine.stats.frameMs.toFixed(1), loaded: engine.loaded, webgpu: gpu.isWebGPU, textures: gpu.renderer.info.memory.textures, geometries: gpu.renderer.info.memory.geometries }),
      },
    });
  }
}

boot().catch((e: unknown) => {
  console.error(e);
  document.querySelector('#ui')!.textContent = 'This browser could not start the 3D view. A recent Chrome, Edge, Safari or Firefox should work.';
});
