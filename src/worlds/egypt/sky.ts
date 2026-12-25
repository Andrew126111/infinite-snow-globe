import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import {
  type N, Fn, abs, attribute, cameraPosition, clamp, dot, exp, float, floor, fract, hash, instanceIndex, length, max, mix, normalGeometry, normalLocal, normalize, positionGeometry,
  pow, sin, smoothstep, step, uv, varying, vec2, vec3, vec4,
} from '../../core/tsl';
import { GLOW } from '../../materials/glow';
import { noise } from '../../materials/noise';
import { MOON } from './plan';
import type { EgyptSpace } from './space';

/** Radius of the sky: beyond the farthest house, but nearer than the camera can see. */
export const SKY = 1440;
/** The small camera that photographs the surroundings sees less far. */
export const SKY_NEAR = 860;

/**
 * The brightest stars: right ascension in hours, declination in degrees, brightness (magnitude).
 * Over Giza at midnight on New Year's Eve the sky is turned to 6 h 46 min.
 */
const STARS: readonly (readonly [number, number, number])[] = [
  // Orion
  [5.92, 7.4, 0.5], [5.24, -8.2, 0.1], [5.42, 6.35, 1.6], [5.6, -1.2, 1.7], [5.68, -1.94, 1.8], [5.53, -0.3, 2.2], [5.8, -9.67, 2.1], [5.59, 9.9, 3.4],
  // Sirius, Procyon, Canopus and neighbours
  [6.75, -16.7, -1.5], [7.65, 5.2, 0.3], [6.4, -52.7, -0.7], [6.98, -28.97, 1.5], [7.14, -26.4, 1.8], [6.38, -17.96, 2], [7.4, -29.3, 2.4], [7.45, 8.3, 2.9],
  // Taurus, the Pleiades, Auriga, Gemini
  [4.6, 16.5, 0.9], [5.44, 28.6, 1.7], [3.79, 24.1, 2.9], [3.76, 24.4, 3.6], [3.82, 24.05, 3.6], [3.75, 24.1, 3.7], [5.28, 46, 0.1], [5.99, 44.9, 1.9], [5.99, 37.2, 2.6], [4.95, 33.2, 2.7],
  [7.58, 31.9, 1.6], [7.76, 28, 1.1], [6.63, 16.4, 1.9], [6.38, 22.5, 2.9], [6.73, 25.1, 3],
  // Leo, Hydra
  [10.14, 11.97, 1.4], [10.33, 19.8, 2], [11.82, 14.6, 2.1], [11.24, 20.5, 2.6], [9.46, -8.7, 2],
  // the north: Polaris, the Plough, Cassiopeia, Perseus
  [2.53, 89.26, 2], [14.85, 74.2, 2.1], [15.35, 71.8, 3], [11.06, 61.75, 1.8], [11.03, 56.4, 2.4], [11.9, 53.7, 2.4], [12.26, 57, 3.3], [12.9, 55.96, 1.8], [13.4, 54.9, 2.2], [13.79, 49.3, 1.9],
  [0.68, 56.5, 2.2], [0.15, 59.15, 2.3], [0.95, 60.7, 2.5], [1.43, 60.2, 2.7], [1.9, 63.7, 3.4], [3.4, 49.9, 1.8], [3.14, 40.96, 2.1], [2.12, 23.5, 2], [1.16, 35.6, 2.1], [2.06, 42.3, 2.1],
];

/** Where a star stands: x east, y up, -z north. */
export function starDirection(hours: number, declination: number, siderealHours = 6.77, latitude = 29.97): THREE.Vector3 {
  const rad = Math.PI / 180;
  const turn = (siderealHours - hours) * 15 * rad;
  const d = declination * rad;
  const l = latitude * rad;
  const up = Math.sin(l) * Math.sin(d) + Math.cos(l) * Math.cos(d) * Math.cos(turn);
  const north = Math.cos(l) * Math.sin(d) - Math.sin(l) * Math.cos(d) * Math.cos(turn);
  return new THREE.Vector3(-Math.cos(d) * Math.sin(turn), up, -north);
}

/** Night sky over a big city: deep blue above, brown haze with orange light low in the north-east, the moon. */
export class Sky {
  readonly group = new THREE.Group();
  private readonly dome: THREE.Mesh;

  constructor(private readonly space: EgyptSpace, low: boolean) {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false });
    m.fog = false;
    const d = normalize(varying(positionGeometry));
    m.colorNode = vec4(this.colour(d), space.presence.mul(2).min(1));
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), m);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    const stars = this.stars();
    this.group.add(this.dome, stars, this.carpet(low));
  }

  private colour(d: N): N {
    const { space } = this;
    const up = max(d.y, 0);
    const base = mix(vec3(0.021, 0.029, 0.048), vec3(0.0062, 0.0115, 0.028), pow(up, 0.45));
    const m = vec3(MOON.x, MOON.y, MOON.z);
    const near = max(dot(d, m), 0);
    // the moon: half a degree wide, 95 % full, with its dark seas
    const disc = smoothstep(0.99999, 0.999993, near.mul(1));
    const seas = noise(d.xy.sub(vec2(MOON.x, MOON.y)).mul(34).add(0.4)).r;
    const halo = pow(near, 1500).mul(0.35).add(pow(near, 80).mul(0.03)).add(pow(near, 7).mul(0.016));
    // a few thin high clouds catch the moon
    const q = vec2(d.x, d.z).div(up.add(0.22)).mul(vec2(0.1, 0.19)).add(space.time.mul(0.0004));
    const wisps = smoothstep(0.5, 0.78, noise(q).r.mul(0.7).add(noise(q.mul(3.1)).g.mul(0.3))).mul(smoothstep(0.05, 0.3, d.y));
    const dusk = space.cityGlow(d);
    const sand = vec3(0.075, 0.056, 0.038).mul(space.dust.add(space.storm.mul(space.storm).mul(0.35))).mul(exp(up.mul(-2.2)));
    // Below the horizon lies the valley of the Nile: dark ground that melts into the haze with distance.
    const edge = base.add(dusk).add(sand);
    const reach = cameraPosition.y.add(57).div(max(d.y.negate(), 0.0004));
    const valley = mix(vec3(0.012, 0.0105, 0.011), edge, float(1).sub(exp(reach.div(-4200))));
    const open = base.add(dusk).add(vec3(0.72, 0.82, 1).mul(halo.add(wisps.mul(near.mul(0.012).add(0.004))))).add(disc.mul(seas.mul(1.7).add(1.5)).mul(vec3(1, 0.96, 0.88))).add(sand);
    return mix(open, valley, smoothstep(0.0005, -0.0015, d.y));
  }

  private stars(): THREE.Sprite {
    const random = rng(4);
    const at: number[] = [];
    const add = (v: THREE.Vector3, size: number, bright: number): void => void (v.y > 0.02 && at.push(v.x, v.y, v.z, size * 10 + bright));
    for (const [h, dec, mag] of STARS) add(starDirection(h, dec), 1, Math.min(0.99, 0.75 * 10 ** (-0.22 * (mag - 0.4))));
    // moon and city hide the faint ones; these are the few hundred that are left
    for (let i = 0; i < 520; i++) {
      const y = random() * 0.94 + 0.05;
      const a = random() * 6.283;
      const r = Math.sqrt(1 - y * y);
      add(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), 0.6, 0.03 + 0.1 * random() ** 4);
    }
    const star = new THREE.InstancedBufferAttribute(new Float32Array(at), 4);
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('star', star);
    const m = new THREE.SpriteNodeMaterial({ ...GLOW });
    m.fog = false;
    const s = attribute('star', 'vec4');
    const size = floor(s.w).div(10);
    const bright = fract(s.w);
    m.positionNode = s.xyz.mul(0.985);
    m.scaleNode = vec2(size.mul(0.0021));
    const low = smoothstep(0.03, 0.42, s.y); // drowned in haze near the horizon
    const washed = smoothstep(0.995, 0.86, dot(s.xyz, vec3(MOON.x, MOON.y, MOON.z)));
    const twinkle = sin(this.space.time.mul(hash(instanceIndex).mul(3).add(2)).add(hash(instanceIndex.add(7)).mul(40))).mul(0.14).add(0.86);
    const tint = mix(vec3(1, 0.86, 0.7), vec3(0.78, 0.88, 1), hash(instanceIndex.add(99)));
    m.colorNode = vec4(tint.mul(bright).mul(2.4).mul(low).mul(washed).mul(twinkle), smoothstep(1, 0.1, length(uv().sub(0.5)).mul(2)).mul(this.space.presence));
    const sprite = new THREE.Sprite(m);
    sprite.geometry = geo;
    sprite.count = at.length / 4;
    sprite.frustumCulled = false;
    sprite.renderOrder = -9.5;
    return sprite;
  }

  /** The lights of Greater Cairo, from the foot of the plateau to the horizon ten kilometres off. */
  private carpet(low: boolean): THREE.Sprite {
    const random = rng(9);
    const list: number[] = [];
    for (let i = 0; i < (low ? 1400 : 3200); i++) {
      const a = -2.35 + random() * 2.95; // from the north-west over north to the south-east
      if (random() > Math.max(0.1, Math.cos((a + 0.64) * 0.85)) ) continue;
      const far = 1450 + 9000 * random() ** 1.5;
      // lamps stand along streets, so many share a direction
      const street = random() < 0.5 ? Math.round(a * 90) / 90 : a;
      list.push(Math.cos(street), Math.sin(street), far, random());
    }
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('town', new THREE.InstancedBufferAttribute(new Float32Array(list), 4));
    const m = new THREE.SpriteNodeMaterial({ ...GLOW });
    m.fog = false;
    const l = attribute('town', 'vec4');
    const tall = pow(l.w, 9).mul(70).add(8); // a few lamps shine from towers
    const drop = cameraPosition.y.add(57).sub(tall).div(l.z);
    m.positionNode = vec3(l.x, drop.negate(), l.y).mul(0.975);
    const kind = hash(instanceIndex.add(5));
    m.scaleNode = vec2(kind.mul(0.0011).add(0.0013));
    const colour = mix(vec3(1, 0.5, 0.17), mix(vec3(1, 0.84, 0.6), vec3(0.75, 0.95, 1), step(0.9, kind)), step(0.55, kind));
    const shimmer = sin(this.space.time.mul(hash(instanceIndex).mul(2).add(1)).add(hash(instanceIndex.add(3)).mul(30))).mul(0.16).add(0.84);
    m.colorNode = vec4(colour.mul(fract(l.w.mul(37)).mul(1.7).add(0.5)).mul(exp(l.z.div(-7000))).mul(shimmer), pow(clamp(length(uv().sub(0.5)).mul(2).oneMinus(), 0, 1), 1.6).mul(smoothstep(0.4, 1, this.space.presence)).mul(this.space.dust.mul(0.8).oneMinus()));
    const s = new THREE.Sprite(m);
    s.geometry = geo;
    s.count = list.length / 4;
    s.frustumCulled = false;
    s.renderOrder = -9.4;
    return s;
  }

  /** The sky travels with you: it is infinitely far away. */
  follow(eye: THREE.Vector3, radius: number): void {
    this.group.position.copy(eye);
    this.group.scale.setScalar(radius);
  }
}

/**
 * The near edge of the city, which really does begin right behind the plateau: brick and concrete
 * blocks of flats, some windows lit, and street lamps between them. Further away there are only lights.
 */
export function city(space: EgyptSpace, low: boolean): THREE.Group {
  const g = new THREE.Group();
  const random = rng(31);
  const count = low ? 260 : 620;
  const m = new THREE.MeshStandardNodeMaterial();
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const own = new Float32Array(count * 4);
  const place = new Float32Array(count * 4);
  const lamps: number[] = [];
  for (let i = 0; i < count; i++) {
    // two thirds stand to the east, the rest north of the plateau
    const east = random() < 0.68;
    const depth = random();
    const x = east ? 1060 + depth * 330 : 40 + random() * 1000;
    const z = east ? -1010 + random() * 1230 : -1290 - depth * 110;
    const h = 11 + random() ** 1.6 * 34 + depth * 8;
    place.set([x, -57, z, random() * 0.5 - 0.25], i * 4);
    own.set([11 + random() * 13, h, 11 + random() * 12, random()], i * 4);
    if (random() < 0.55) lamps.push(x + random() * 22 - 11, -50 + random() * 5, z + random() * 22 - 11, 0.4 + random() * 0.6);
  }
  box.setAttribute('own', new THREE.InstancedBufferAttribute(own, 4));
  box.setAttribute('place', new THREE.InstancedBufferAttribute(place, 4));
  const o = attribute('own', 'vec4');
  const at = attribute('place', 'vec4');
  m.positionNode = Fn(() => {
    const p = positionGeometry.mul(o.xyz);
    const c = at.w.cos();
    const s = at.w.sin();
    const w = vec3(p.x.mul(c).sub(p.z.mul(s)), p.y, p.x.mul(s).add(p.z.mul(c))).add(at.xyz).toVar();
    normalLocal.assign(vec3(normalGeometry.x.mul(c).sub(normalGeometry.z.mul(s)), normalGeometry.y, normalGeometry.x.mul(s).add(normalGeometry.z.mul(c))));
    // the houses wait below ground and rise as the glass breaks, the near ones first
    const seen = smoothstep(1490, 1390, length(at.xyz.sub(cameraPosition)));
    return vec3(w.x, w.y.sub(space.grown(at.xyz).mul(seen).oneMinus().mul(75)), w.z);
  })();
  const seed = varying(o.w);
  const local = varying(positionGeometry.mul(o.xyz));
  const side = varying(normalGeometry);
  const across = mix(local.x, local.z, step(0.5, abs(side.x)));
  const cell = vec2(across.div(3.1), local.y.div(3));
  const id = floor(cell).add(seed.mul(57)).add(side.x.mul(13)).add(side.z.mul(29));
  const inCell = fract(cell);
  const pane = step(abs(inCell.x.sub(0.5)), 0.2).mul(step(abs(inCell.y.sub(0.52)), 0.24)).mul(step(side.y, 0.5));
  const roll = noise(id.mul(0.137)).b;
  const lit = step(0.66, roll).mul(pane);
  const tone = fract(roll.mul(17.3));
  const window = mix(vec3(1, 0.62, 0.3), mix(vec3(1, 0.86, 0.66), vec3(0.62, 0.95, 0.88), step(0.86, tone)), step(0.62, tone));
  const wall = mix(vec3(0.075, 0.042, 0.03), vec3(0.085, 0.07, 0.056), step(0.5, seed));
  space.finish(m, { albedo: wall, rough: float(0.95), extra: window.mul(lit).mul(tone.mul(0.6).add(0.45)).add(wall.mul(vec3(1, 0.5, 0.2)).mul(smoothstep(26, 0, local.y)).mul(1.5)) });
  const houses = new THREE.Mesh(box, m);
  (houses as unknown as { count: number }).count = count;
  houses.frustumCulled = false;
  g.add(houses);

  const plane = new THREE.PlaneGeometry(1, 1);
  plane.setAttribute('lamp', new THREE.InstancedBufferAttribute(new Float32Array(lamps), 4));
  const lm = new THREE.SpriteNodeMaterial({ ...GLOW });
  lm.fog = false;
  const l = attribute('lamp', 'vec4');
  lm.positionNode = vec3(l.x, l.y.sub(space.grown(l.xyz).oneMinus().mul(75)), l.z);
  lm.scaleNode = vec2(l.w.mul(3.2).add(1.6));
  const kind = hash(instanceIndex.add(5));
  const colour = mix(vec3(1, 0.5, 0.17), mix(vec3(1, 0.84, 0.6), vec3(0.7, 0.95, 1), step(0.9, kind)), step(0.55, kind));
  const shimmer = sin(space.time.mul(hash(instanceIndex).mul(2).add(1)).add(hash(instanceIndex.add(3)).mul(30))).mul(0.16).add(0.84);
  lm.colorNode = vec4(colour.mul(l.w).mul(shimmer).mul(1.5), pow(clamp(length(uv().sub(0.5)).mul(2).oneMinus(), 0, 1), 2.2).mul(space.grown(l.xyz)).mul(space.dust.mul(0.8).oneMinus()));
  const lights = new THREE.Sprite(lm);
  lights.geometry = plane;
  lights.count = lamps.length / 4;
  lights.frustumCulled = false;
  lights.renderOrder = 1;
  g.add(lights);
  return g;
}
