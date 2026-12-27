import * as THREE from 'three/webgpu';
import {
  type N, Fn, If, abs, attribute, cameraPosition, cos, dot, exp, float, floor, fract, hash, instanceIndex, length, max, mix, normalize, positionWorld, pow, sin, smoothstep, step, uniform, uv, varying, vec2, vec3, vec4,
} from '../../core/tsl';
import { GLOW } from '../../materials/glow';
import { noise } from '../../materials/noise';
import { DOME, HOUSE } from './plan';
import type { HomeSpace } from './space';

/** Low snow cloud over a small town; and, once you know, the room the globe stands in. */
export function sky(space: HomeSpace): THREE.Mesh {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
  m.fog = false;
  m.colorNode = Fn(() => {
    const d = normalize(positionWorld.sub(cameraPosition)).toVar();
    const flat = d.xz.div(max(d.y, 0.05).add(0.25));
    const cloud = noise(flat.mul(0.11).add(vec2(space.time.mul(0.0009), 0))).r;
    const out = space.haze(d).mul(cloud.mul(0.9).add(0.55)).toVar();
    // More of the town behind the last gardens, on three low hills that melt into the snow: roofs of all
    // sizes with gaps between them, firs where nobody built, two church towers, and a window lit here and there.
    const turn = d.z.atan(d.x);
    If(d.y.greaterThan(-0.05).and(d.y.lessThan(0.17)), () => {
      for (let k = 0; k < 3; k++) {
        const far = 1 - k / 2; // the first row is the furthest
        const hill = noise(vec2(turn.mul(0.21 + k * 0.07).add(k * 0.37), 0.13 + k * 0.29)).r.sub(0.5).mul(0.075).add(noise(vec2(turn.mul(0.9).add(k * 0.7), 0.6)).g.sub(0.5).mul(0.016)).add(0.012 + far * 0.022).toVar();
        const y = d.y.sub(hill).toVar();
        const soft = 0.0012 + far * 0.0012;
        const under = (top: N): N => smoothstep(soft, -soft, y.sub(top));
        const body = under(float(0)).toVar();
        const snowy = smoothstep(-0.02, 0, y).mul(0.5).add(0.5).mul(body).toVar();
        const lit = float(0).toVar();
        for (let j = 0; j < 2; j++) {
          // two rows of houses out of step, so that they stand close, apart, or half behind each other
          const cell = turn.mul(17.3 + k * 5.1 + j * 6.7).add(j * 0.37 + k * 0.61);
          const id = floor(cell).add(700 + k * 97 + j * 331);
          const [a, b, c] = [hash(id), hash(id.add(1009)), hash(id.add(2003))];
          const wide = a.mul(0.2).add(0.13), x = fract(cell).sub(0.5).sub(b.sub(0.5).mul(0.42));
          const here = step(0.42, noise(vec2(turn.mul(0.55).add(k * 0.31 + j * 0.17), 0.8)).r.mul(0.7).add(c.mul(0.5)));
          const wall = b.mul(0.007).add(0.006), roof = a.mul(0.009).add(0.005);
          const inWide = smoothstep(wide.add(0.02), wide, abs(x)).mul(here);
          const top = wall.add(roof.mul(max(abs(x).div(wide).oneMinus(), 0)));
          const house = under(top).mul(inWide).mul(smoothstep(-0.006, -0.003, y)).toVar();
          snowy.assign(mix(snowy, smoothstep(wall.sub(0.0005), wall.add(0.001), y), house));
          body.assign(max(body, house));
          // most people are asleep: one window in every third house, seldom two
          const at = vec2(x.sub(wide.mul(c.sub(0.5))), y.sub(wall.mul(0.52)));
          const pane = smoothstep(0.045, 0.02, abs(at.x)).mul(smoothstep(0.0024, 0.0012, abs(at.y)));
          lit.assign(mix(lit, pane.mul(step(0.62, hash(id.add(3001)))).mul(b.mul(0.8).add(0.25)), house));
        }
        // firs: narrow, in woods
        const cell = turn.mul(88 + k * 17);
        const id = floor(cell).add(9000 + k * 500);
        const wood = smoothstep(0.5, 0.62, noise(vec2(turn.mul(0.63).add(k * 0.43), 0.35)).g);
        const x = abs(fract(cell).sub(0.5).add(hash(id.add(77)).sub(0.5).mul(0.3)));
        const fir = under(hash(id).mul(0.013).add(0.006).mul(max(float(1).sub(x.mul(2.3)), 0)).mul(wood)).mul(step(0, y)).mul(wood);
        snowy.assign(mix(snowy, float(0.12), fir.mul(body.oneMinus())));
        body.assign(max(body, fir));
        if (k === 1) for (const [where, size] of [[-0.21, 1], [-1.33, 0.9], [2.6, 1]] as const) {
          // a church: a tower with a pointed roof, and one lamp under the bells
          const cx = abs(turn.sub(where));
          const tower = smoothstep(0.0072, 0.0064, cx).mul(under(float(0.034 * size))), spire = under(max(float(0.062 * size).sub(cx.mul(3.6)), 0)).mul(step(0.034 * size, y));
          const nave = smoothstep(0.0008, -0.0008, abs(turn.sub(where + 0.019)).sub(0.017)).mul(under(float(0.0165)));
          const church = max(max(tower, spire), nave).mul(step(-0.004, y));
          snowy.assign(mix(snowy, smoothstep(0.012, 0.016, y).mul(nave).mul(0.7).add(0.1), church));
          lit.assign(mix(lit, smoothstep(0.0026, 0.0014, cx).mul(smoothstep(0.0034, 0.002, abs(y.sub(0.027 * size)))).mul(0.8), church));
          body.assign(max(body, church));
        }
        const near = mix(vec3(0.022, 0.023, 0.031), vec3(0.075, 0.083, 0.108), snowy.mul(0.75));
        const air = 0.28 + far * 0.36;
        out.assign(mix(out, mix(near, space.haze(d).mul(0.95), air).add(vec3(1, 0.52, 0.2).mul(lit).mul(0.62 - far * 0.3)), body));
      }
    });
    // fields and gardens under it, in the haze of the falling snow
    out.assign(mix(out, vec3(0.05, 0.054, 0.072).mul(cloud.mul(0.4).add(0.8)), smoothstep(0, -0.035, d.y)));
    // single farms and street lamps out there, fewer the nearer they come
    const far = vec2(turn.mul(34), max(d.y.negate(), 0.001).add(0.02).log().mul(5));
    const spot = hash(floor(far.x).add(4000).add(floor(far.y).add(60).mul(613)));
    const inCell = fract(far).sub(0.5).add(vec2(hash(floor(far.x).add(900)), spot.mul(7.7).fract()).sub(0.5).mul(0.8));
    out.addAssign(vec3(1, 0.52, 0.2).mul(exp(length(inCell).mul(-11))).mul(step(0.87, spot)).mul(smoothstep(-0.006, -0.02, d.y)).mul(smoothstep(-0.24, -0.03, d.y)).mul(0.5));
    out.assign(mix(out, deskRoom(d), space.reveal));
    return vec4(out, 1);
  })();
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), m);
  mesh.renderOrder = 4; // after all solid things, so that only the sky you see is worked out
  mesh.frustumCulled = false;
  mesh.name = 'sky';
  return mesh;
}

/** The room of the first desk, far out of focus: lamp, window with city lights, books, plaster, a door left ajar. */
export function deskRoom(d: N): N {
  const ahead = max(abs(d.x), 0.12);
  const q = vec2(d.z.div(ahead), d.y.div(ahead)).toVar();
  const front = smoothstep(-0.15, 0.25, d.x);
  const soft = (v: N, a: number, b: number, w = 0.12): N => smoothstep(a - w, a + w, v).mul(smoothstep(b + w, b - w, v));
  const plaster = vec3(0.085, 0.08, 0.066).mul(noise(q.mul(0.1)).r.mul(0.7).add(0.6)).toVar();
  // light of the lamp on the wall
  const lampAt = q.sub(vec2(-1.02, 0.86));
  plaster.addAssign(vec3(0.62, 0.34, 0.15).mul(exp(length(lampAt.mul(vec2(0.9, 1.1))).mul(-1.9))).mul(front));
  // window on the right: blue night with soft discs of light
  const win = soft(q.x, 0.62, 2.2).mul(soft(q.y, 0.12, 1.9)).mul(front);
  const cell = q.mul(3.6);
  const id = floor(cell);
  const c = fract(cell).sub(0.5);
  const own = hash(id.x.mul(31).add(id.y.mul(7)).add(4000));
  const disc = smoothstep(0.42, 0.3, length(c.sub(vec2(own.sub(0.5), hash(id.y.add(id.x.mul(13)).add(3000)).sub(0.5)).mul(0.3)))).mul(step(0.45, own));
  const outside = vec3(0.035, 0.055, 0.105).add(mix(vec3(1, 0.5, 0.2), vec3(1, 0.75, 0.5), own).mul(disc).mul(0.36));
  const bars = soft(q.x, 1.36, 1.44, 0.05).add(soft(q.y, 0.98, 1.04, 0.05)).min(1);
  plaster.assign(mix(plaster, mix(outside, vec3(0.1, 0.085, 0.07), bars), win));
  // a row of old books, brown and red, leaning
  const shelf = soft(q.x, -0.55, 0.45, 0.05).mul(smoothstep(0.42, 0.3, q.y.add(noise(vec2(q.x.mul(0.5), 0.3)).g.mul(0.14)))).mul(front);
  const spine = hash(floor(q.x.mul(12)).add(700));
  plaster.assign(mix(plaster, mix(vec3(0.13, 0.045, 0.028), vec3(0.1, 0.075, 0.035), spine).mul(1.3), shelf.mul(0.8)));
  // the desk: its edge lies a little below our horizon
  const wood = vec3(0.3, 0.16, 0.075).mul(noise(vec2(q.x.mul(0.2), q.y.mul(1.2))).g.mul(0.8).add(0.5)).mul(exp(length(q.sub(vec2(-0.5, -0.1)).mul(vec2(0.7, 0.5))).mul(-0.9)).mul(1.5).add(0.14));
  plaster.assign(mix(plaster, wood, smoothstep(0.05, -0.05, d.y)));
  // the lamp itself: a dark green shade and the hot opening under it
  const l = lampAt.add(vec2(0, 0));
  const shade = smoothstep(0.42, 0.32, length(l.mul(vec2(1, 1.25))));
  plaster.assign(mix(plaster, vec3(0.05, 0.085, 0.06), shade.mul(smoothstep(-0.12, 0.02, l.y)).mul(front)));
  plaster.addAssign(vec3(1, 0.66, 0.34).mul(smoothstep(0.32, 0.06, length(l.add(vec2(0, 0.14)).mul(vec2(1, 2.1))))).mul(front).mul(3.4));
  // the door behind, ajar
  plaster.addAssign(vec3(1, 0.6, 0.3).mul(soft(d.z, 0.28, 0.36, 0.05)).mul(step(d.x, -0.2)).mul(soft(d.y, -0.02, 0.6)).mul(0.5));
  return plaster;
}

/** The inside of the glass. Hardly there at first; when the room outside is seen, so is this. */
export function glassDome(space: HomeSpace): THREE.Mesh {
  const m = new THREE.MeshBasicNodeMaterial({ ...GLOW, side: THREE.BackSide });
  m.fog = false;
  m.colorNode = Fn(() => {
    const d = normalize(positionWorld.sub(vec3(DOME.centre.x, DOME.centre.y, DOME.centre.z))).toVar();
    const v = normalize(positionWorld.sub(cameraPosition));
    const facing = abs(dot(v, d));
    const rim = pow(facing.oneMinus().clamp(0, 1), 3);
    const lamp = normalize(vec3(0.7, 0.5, -0.5));
    const near = dot(d, lamp);
    // long reflections bent by the curve, and old hairline scratches around them
    const arc = smoothstep(0.035, 0, abs(near.sub(0.9))).mul(smoothstep(0.15, 0.5, d.y)).add(smoothstep(0.012, 0, abs(near.sub(0.955))).mul(0.7));
    const turn = d.z.atan(d.x);
    const scratch = pow(noise(vec2(turn.mul(1.9).add(d.y.mul(2.3)), d.y.mul(0.35).sub(turn.mul(0.2)))).g, 7).mul(16).mul(smoothstep(0.6, 0.97, near));
    // frost where the snow lies against it
    const frost = smoothstep(0.32, -0.02, d.y.add(noise(vec2(turn.mul(4), d.y.mul(1.4))).g.sub(0.5).mul(0.4))).mul(noise(vec2(turn.mul(3), d.y.mul(1.6))).g).mul(smoothstep(0.2, -0.08, d.y));
    const hint = vec3(0.35, 0.45, 0.65).mul(frost.mul(0.045).add(rim.mul(0.02)));
    const seen = vec3(1, 0.72, 0.42).mul(arc.mul(0.2).add(scratch.mul(0.06)).add(rim.mul(0.12))).add(vec3(0.5, 0.65, 0.9).mul(frost).mul(0.09));
    return vec4(mix(hint, seen, space.reveal).mul(space.presence).mul(step(0, positionWorld.y)), 1);
  })();
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(DOME.radius - 0.4, 72, 36, 0, Math.PI * 2, 0, Math.PI * 0.6), m);
  mesh.position.copy(DOME.centre);
  mesh.renderOrder = 6;
  mesh.frustumCulled = false;
  mesh.name = 'glass sky';
  return mesh;
}

/** Falling snow around the camera. It never falls through the roof of our house, and it can whirl all at once. */
export class Snowfall {
  readonly mesh: THREE.Mesh;
  private readonly offset = uniform(new THREE.Vector3());
  private readonly centre = uniform(new THREE.Vector3());
  /** the whirl: how far everything has turned, and how far it is lifted */
  readonly whirl = uniform(new THREE.Vector2());
  private readonly fall = new THREE.Vector3();

  constructor(space: HomeSpace, count: number) {
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    m.fog = false;
    const i = instanceIndex;
    const seed = vec3(hash(i.add(3)), hash(i.add(40009)), hash(i.add(80021)));
    const own = hash(i.add(120011));
    // three quarters fall close by, the rest fill the street
    const close = step(own, 0.72);
    const box = mix(vec3(46, 20, 46), vec3(17, 11, 17), close);
    const raw = seed.mul(box).add(this.offset.mul(own.mul(0.5).add(0.75)));
    const t = space.time;
    const sway = vec3(sin(t.mul(own.add(0.5)).add(seed.x.mul(50))), 0, cos(t.mul(own.mul(0.8).add(0.4)).add(seed.z.mul(60)))).mul(0.16);
    const home = fract(raw.sub(this.centre).div(box).add(0.5)).sub(0.5).mul(box).add(this.centre).add(sway);
    // the whirl turns around a point over the green
    const hub = vec3(9, 0, 1.5);
    const o = home.sub(hub);
    const far = length(o.xz).mul(0.045).add(0.55).max(0.6);
    const a = this.whirl.x.div(far);
    const spun = vec3(o.x.mul(cos(a)).sub(o.z.mul(sin(a))), o.y.add(sin(a.mul(1.3).add(seed.x.mul(6))).mul(this.whirl.y)), o.x.mul(sin(a)).add(o.z.mul(cos(a)))).add(hub);
    const p = mix(home, spun, step(0.0001, abs(this.whirl.x)));
    // none inside our house
    const roof = float(HOUSE.eaves).add(max(float(3.3).sub(abs(p.x.sub(-14.2)).mul(0.7)), 0));
    const inHouse = step(p.x, HOUSE.front + 0.05).mul(step(HOUSE.back - 0.1, p.x)).mul(step(abs(p.z), 4.3)).mul(step(p.y, roof));
    const away = length(p.sub(cameraPosition));
    m.positionNode = p;
    m.scaleNode = vec2(own.mul(0.012).add(0.011).mul(this.whirl.y.mul(1.5).add(1)).mul(mix(float(1.7), float(1), close)).mul(inHouse.oneMinus()).mul(smoothstep(0.35, 0.9, away)));
    const look = varying(vec4(p, own));
    m.colorNode = Fn(() => {
      const light = space.outdoor(look.xyz, vec3(0, 0.6, 0), vec3(0.95)).mul(1.5).add(0.02);
      const soft = smoothstep(1, 0.25, length(uv().sub(0.5)).mul(2));
      const fade = smoothstep(42, 14, length(look.xyz.sub(cameraPosition)));
      return vec4(light, soft.mul(fade.mul(0.65).add(0.3)));
    })();
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
    (mesh as unknown as { count: number }).count = count;
    mesh.frustumCulled = false;
    mesh.renderOrder = 8;
    mesh.name = 'snowfall';
    this.mesh = mesh;
  }
  update(dt: number, camera: THREE.Vector3, storm: number, still: number): void {
    const wind = 0.3 + storm * 3.2;
    this.fall.add(new THREE.Vector3(-0.5 * wind, -(0.85 + storm * 0.7), 0.42 * wind).multiplyScalar(dt * still));
    this.offset.value.copy(this.fall);
    // indoors it falls in front of the windows, not round your head
    this.centre.value.copy(camera).setX(camera.x < HOUSE.front ? HOUSE.front + 8.4 : camera.x);
  }
}

/** Glow around lamps and candles: one sprite for each point. `spots` are x, y, z, size; colours r, g, b, strength. */
export function halos(spots: Float32Array, colours: Float32Array, power: N, mist = 0): THREE.Mesh {
  const g = new THREE.PlaneGeometry(1, 1);
  g.setAttribute('spot', new THREE.InstancedBufferAttribute(spots, 4));
  g.setAttribute('hue', new THREE.InstancedBufferAttribute(colours, 4));
  const m = new THREE.SpriteNodeMaterial(GLOW);
  m.fog = false;
  const spot = attribute('spot', 'vec4');
  const hue = varying(attribute('hue', 'vec4'));
  m.positionNode = spot.xyz;
  m.scaleNode = vec2(spot.w);
  m.colorNode = Fn(() => {
    const r = length(uv().sub(0.5)).mul(2);
    const wide = pow(smoothstep(1, 0, r), 3).mul(0.55 + mist);
    const core = smoothstep(0.12, 0.02, r).mul(1.6);
    return vec4(hue.rgb.mul(wide.add(core)).mul(hue.w).mul(power), 1);
  })();
  const mesh = new THREE.Mesh(g, m);
  (mesh as unknown as { count: number }).count = spots.length / 4;
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  mesh.name = 'halos';
  return mesh;
}
