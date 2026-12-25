import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import {
  type N, Fn, abs, attribute, cameraPosition, cos, cross, dot, float, floor, fract, hash, instanceIndex, length, max, mix, normalLocal, normalize, positionLocal, pow, sin, smoothstep, step, uniform,
  uv, varyingProperty, vec2, vec3, vec4,
} from '../../core/tsl';
import { noise } from '../../materials/noise';
import { CROSSING } from '../street/buildings';
import type { StreetSpace } from '../street/space';

/** Direction to the moon above the water. Shafts, caustics and shadows all use it. */
export const MOON = new THREE.Vector3(0.3, 0.9, -0.32).normalize();

/** Beams of moonlight that swing slowly as the waves above focus them. */
export function shafts(space: StreetSpace, count: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(1, 1, 1, 8);
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  m.fog = false;
  const i = instanceIndex;
  const r1 = hash(i.add(11));
  const r2 = hash(i.add(501));
  const r3 = hash(i.add(907));
  const st = uv();
  const axis = vec3(MOON.x, MOON.y, MOON.z);
  const seen = varyingProperty('float', 'vShaft');
  m.positionNode = Fn(() => {
    // beams stand in a box that follows you along the street and wraps round
    const span = 150;
    const z = fract(r1.sub(cameraPosition.z.sub(20).div(span))).sub(1).mul(span).add(cameraPosition.z).add(18);
    const x = r2.sub(0.5).mul(24);
    const foot = vec3(x, -1, z).toVar();
    const along = positionLocal.y.add(0.5).mul(52);
    const p = foot.add(axis.mul(along)).toVar();
    const side = normalize(cross(axis, cameraPosition.sub(p)));
    seen.assign(smoothstep(2.5, 14, length(cross(cameraPosition.sub(foot), axis))).mul(smoothstep(85, 40, length(foot.sub(cameraPosition)))));
    return p.add(side.mul(positionLocal.x).mul(r3.mul(r3).mul(6).add(1.1)));
  })();
  m.colorNode = Fn(() => {
    const t = space.time;
    const across = st.x.sub(0.5).mul(2);
    const soft = pow(smoothstep(1, 0, abs(across)), 1.6);
    const streaks = noise(vec2(st.x.mul(0.32).add(r1.mul(7)), t.mul(0.012).add(r2))).r.mul(noise(vec2(st.x.mul(0.9).sub(t.mul(0.009)), r3)).g).mul(3.4);
    const dust = noise(vec2(st.x.mul(0.8), st.y.mul(2.2).sub(t.mul(0.01))).add(r2)).g.mul(0.7).add(0.5);
    const depth = smoothstep(0.0, 0.25, st.y).mul(0.55).add(st.y.mul(0.75));
    const pulse = sin(t.mul(r3.mul(0.4).add(0.18)).add(r1.mul(40))).mul(0.35).add(0.65);
    return vec4(vec3(0.2, 0.62, 0.6).mul(soft).mul(pow(streaks, 1.5)).mul(dust).mul(depth).mul(pulse).mul(seen).mul(space.presence).mul(0.115), 1);
  })();
  const mesh = new THREE.Mesh(geo, m);
  (mesh as unknown as { count: number }).count = count;
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return mesh;
}

/** The underside of the waves: a bright round window straight up, darkness towards the horizon. */
export function surfaceFromBelow(d: N, time: N, fogColor: N): N {
  const up = max(d.y, 0.001);
  const q = vec2(d.x, d.z).div(up.add(0.05)).toVar();
  // three trains of waves crossing; only their slopes matter, they decide where light gets through
  const ripple = noise(q.mul(vec2(0.2, 0.34)).add(time.mul(0.009))).r.sub(0.5)
    .add(noise(q.mul(vec2(0.62, 0.41)).sub(time.mul(0.016))).g.sub(0.5).mul(0.6))
    .add(noise(q.mul(1.35).add(vec2(time.mul(-0.03), time.mul(0.021)))).g.sub(0.5).mul(0.3)).toVar();
  const window = smoothstep(0.5, 0.86, up.add(ripple.mul(0.3)));
  const line = abs(noise(q.mul(0.52).add(vec2(time.mul(0.014), ripple.mul(0.12)))).r.mul(2).sub(1)).oneMinus();
  const glints = pow(line, 9).add(smoothstep(0.08, 0.3, ripple).mul(0.35));
  const moon = pow(max(dot(normalize(d.add(vec3(ripple.mul(0.24), 0, ripple.mul(0.2)))), vec3(MOON.x, MOON.y, MOON.z)), 0), 42);
  return mix(fogColor, vec3(0.045, 0.2, 0.215), smoothstep(0.05, 0.8, up).mul(0.8)).add(vec3(0.09, 0.33, 0.33).mul(window).mul(glints.mul(1.5).add(0.5))).add(vec3(0.55, 1, 0.94).mul(moon).mul(1.5));
}

/** Kelp rooted in the pavement and on ledges, bending together in the swell. */
export function kelp(space: StreetSpace, far: boolean, count: number): THREE.InstancedMesh {
  const random = rng(far ? 9 : 8);
  const geo = new THREE.PlaneGeometry(0.2, 1, 2, 22).translate(0, 0.5, 0);
  // a real blade: narrow at the root, frilled along the edges, twisting, thin at the tip
  const pos = geo.attributes.position!;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const x = pos.getX(i) * (0.25 + 1.5 * Math.sin(Math.min(1, y * 1.9) * 1.57)) * Math.pow(1 - y * 0.985, 0.55) * (1 + 0.22 * Math.sin(y * 61));
    const turn = y * 4.4;
    pos.setXYZ(i, x * Math.cos(turn), y, x * Math.sin(turn) + Math.sin(y * 9) * 0.02);
  }
  geo.computeVertexNormals();
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  const height = attribute('tall', 'float');
  const st = uv();
  const leaf = floor(st.y.mul(height).mul(5));
  const fresh = noise(vec2(st.x.mul(0.6), st.y.mul(height).mul(0.35))).g;
  const color = mix(vec3(0.028, 0.04, 0.014), vec3(0.11, 0.115, 0.03), fresh.mul(st.y.mul(0.6).add(0.5)));
  space.finish(m, {
    albedo: color.mul(hash(leaf.add(instanceIndex.mul(3))).mul(0.4).add(0.8)),
    rough: float(0.5), far,
    // thin leaves let light through
    extra: color.mul(vec3(0.5, 1.1, 0.8)).mul(st.y.mul(0.6).add(0.1)).mul(0.5),
    move: (p) => {
      const h = uv().y;
      const bend = pow(h, 1.4).mul(height);
      const swell = sin(space.time.mul(0.55).add(p.x.mul(0.21)).add(p.z.mul(0.13)).sub(h.mul(1.9)));
      const second = sin(space.time.mul(0.83).add(p.z.mul(0.4)).sub(h.mul(3.4)));
      return p.add(vec3(swell.mul(0.24).add(second.mul(0.08)).add(sin(p.x.mul(7).add(p.z.mul(3))).mul(0.12)).mul(bend), swell.abs().mul(bend).mul(-0.03), second.mul(0.16).add(swell.mul(0.1)).add(0.16).mul(bend)));
    },
  });
  const mesh = new THREE.InstancedMesh(geo, m, count);
  const tall = new Float32Array(count);
  const mat = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  let clumpX = 0;
  let clumpZ = 0;
  for (let i = 0; i < count; i++) {
    if (i % 9 === 0) {
      const side = random() < 0.5 ? -1 : 1;
      clumpX = side * (random() < 0.62 ? 7.4 + random() * 0.9 : 5.2 + random() * 0.5);
      clumpZ = far ? -34 - random() * 200 : -30 + random() * 60;
      if (Math.abs(clumpZ - CROSSING.z) < 8) clumpX = side * (random() * 6);
    }
    const h = 1.2 + random() * random() * 9.5;
    tall[i] = h;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), random() * 6.28);
    mat.compose(new THREE.Vector3(clumpX + (random() - 0.5) * 0.9, 0.05, clumpZ + (random() - 0.5) * 1.6), q, new THREE.Vector3(0.7 + random() * 0.8, h, 1));
    mesh.setMatrixAt(i, mat);
  }
  geo.setAttribute('tall', new THREE.InstancedBufferAttribute(tall, 1));
  mesh.frustumCulled = false;
  return mesh;
}

/** A shoal of small silver fish that turns as one, and bursts apart when touched. */
export class Shoal {
  readonly mesh: THREE.Mesh;
  readonly centre = uniform(new THREE.Vector3(0, 6, -30));
  private readonly scare = uniform(0);
  private readonly turn = uniform(0);
  private readonly heading = uniform(new THREE.Vector3(0, 0, 1));
  private readonly last = new THREE.Vector3();
  private time = 0;

  constructor(space: StreetSpace, count: number) {
    // body: a lens shape with a forked tail, nose towards +z
    const g = new THREE.BufferGeometry();
    const P: number[] = [];
    const ring = [[0.5, 0, 0], [0.26, 0.085, 0.032], [0.02, 0.11, 0.042], [-0.26, 0.05, 0.02], [-0.36, 0.022, 0.008]] as const;
    for (let i = 0; i < ring.length - 1; i++) {
      const [z0, h0, w0] = ring[i]!;
      const [z1, h1, w1] = ring[i + 1]!;
      const a = [[0, h0], [w0, 0], [0, -h0], [-w0, 0]] as const;
      const b = [[0, h1], [w1, 0], [0, -h1], [-w1, 0]] as const;
      for (let k = 0; k < 4; k++) {
        const n = (k + 1) % 4;
        P.push(a[k]![0], a[k]![1], z0, b[k]![0], b[k]![1], z1, a[n]![0], a[n]![1], z0, a[n]![0], a[n]![1], z0, b[k]![0], b[k]![1], z1, b[n]![0], b[n]![1], z1);
      }
    }
    P.push(0, 0, -0.33, 0, 0.12, -0.52, 0, 0.0, -0.42, 0, 0, -0.33, 0, 0.0, -0.42, 0, -0.12, -0.52);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
    g.computeVertexNormals();

    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    const i = instanceIndex;
    const seed = vec3(hash(i.add(3)), hash(i.add(7001)), hash(i.add(14003)));
    const speed = hash(i.add(21001)).mul(0.5).add(0.75);
    const normal = varyingProperty('vec3', 'vFish');
    const at = varyingProperty('vec3', 'vFishAt');
    const t = space.time;
    m.positionNode = Fn(() => {
      // every fish circles inside a slowly rolling ball, denser towards the middle
      const angle = seed.x.mul(6.283).add(t.mul(speed).mul(0.55)).add(this.turn);
      const r = pow(seed.y, 0.6).mul(2.3).add(0.35);
      const y = seed.z.sub(0.5).mul(2.4).add(sin(t.mul(0.7).add(seed.x.mul(9))).mul(0.22));
      const flat = vec3(cos(angle).mul(r), y.mul(float(1).sub(r.mul(0.2))), sin(angle).mul(r)).toVar();
      const away = normalize(seed.sub(0.5).add(vec3(0.001)));
      const burst = this.scare.mul(away.mul(vec3(3.6, 2.2, 5)));
      const forward = normalize(vec3(sin(angle).negate(), sin(t.mul(0.7).add(seed.x.mul(9))).mul(0.15), cos(angle)).add(this.heading.mul(1.1)).add(away.mul(this.scare).mul(2.5))).toVar();
      const right = normalize(cross(vec3(0, 1, 0), forward)).toVar();
      const up = cross(forward, right);
      const wag = sin(t.mul(speed).mul(13).add(seed.z.mul(60)).add(positionLocal.z.mul(5))).mul(float(0.5).sub(positionLocal.z)).mul(0.055);
      const size = seed.z.mul(0.09).add(0.15);
      const q = positionLocal;
      normal.assign(right.mul(normalLocal.x).add(up.mul(normalLocal.y)).add(forward.mul(normalLocal.z)));
      const p = this.centre.add(flat).add(burst).add(right.mul(q.x.add(wag)).add(up.mul(q.y)).add(forward.mul(q.z)).mul(size)).toVar();
      at.assign(p);
      return p;
    })();
    m.colorNode = Fn(() => {
      const n = normalize(normal);
      const v = normalize(cameraPosition.sub(at));
      const flash = pow(max(dot(normalize(vec3(MOON.x, MOON.y, MOON.z).add(v)), n.mul(dot(n, v).sign())), 0), 24);
      const lit = n.y.mul(0.5).add(0.5);
      return vec4(mix(vec3(0.01, 0.035, 0.04), vec3(0.06, 0.17, 0.17), lit).add(vec3(0.7, 1, 0.94).mul(flash).mul(0.42)), 1);
    })();
    this.mesh = new THREE.Mesh(g, m);
    (this.mesh as unknown as { count: number }).count = count;
    this.mesh.frustumCulled = false;
  }

  scatter(): void {
    this.scare.value = Math.max(this.scare.value, 0.05);
    this.panic = 1;
  }
  private panic = 0;

  update(dt: number, camera: THREE.Vector3): void {
    this.time += dt;
    const k = this.time * 0.16;
    this.last.copy(this.centre.value);
    // it keeps a little ahead of you, wandering from side to side
    this.centre.value.lerp(new THREE.Vector3(Math.sin(k * 2.1) * 4.2, camera.y + 1.6 + Math.sin(k * 3.3) * 1.5, camera.z - 13 - Math.sin(k * 1.4) * 4), 1 - Math.exp(-0.7 * dt));
    if (dt > 0) {
      const v = this.last.subVectors(this.centre.value, this.last).divideScalar(dt).clampLength(0, 3).multiplyScalar(0.4);
      this.heading.value.lerp(v, 1 - Math.exp(-2 * dt));
    }
    // out fast, back slowly
    this.panic = Math.max(0, this.panic - dt * 0.24);
    const goal = this.panic > 0.55 ? 1 : this.panic / 0.55;
    this.scare.value += (goal - this.scare.value) * (1 - Math.exp(-(goal > this.scare.value ? 7 : 1.6) * dt));
  }
}

/** Air: thin strings of bubbles from drains, and a burst from wherever you touched. */
export class Bubbles {
  readonly mesh: THREE.Mesh;
  private readonly from = uniform(new THREE.Vector3(0, -50, 0));
  private readonly age = uniform(99);

  constructor(space: StreetSpace, vents: THREE.Vector3[]) {
    const per = 34;
    const burst = 90;
    const total = vents.length * per + burst;
    const data = new Float32Array(total * 4);
    vents.forEach((v, i) => {
      for (let k = 0; k < per; k++) data.set([v.x, v.y, v.z, 1], (i * per + k) * 4);
    });
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('vent', new THREE.InstancedBufferAttribute(data, 4));
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    const i = instanceIndex;
    const vent = attribute('vent', 'vec4');
    const steady = vent.w;
    const r1 = hash(i.add(77));
    const r2 = hash(i.add(3131));
    const r3 = hash(i.add(9191));
    const life = mix(this.age.sub(r1.mul(0.7)).div(6), fract(space.time.mul(0.075).add(r1)), steady).toVar();
    const start = mix(this.from.add(vec3(r1.sub(0.5), r2.sub(0.5), r3.sub(0.5)).mul(0.7)), vent.xyz, steady);
    const rise = life.mul(mix(float(11), float(15), steady)).mul(r2.mul(0.5).add(0.7));
    const spin = rise.mul(1.9).add(r3.mul(40));
    const p = start.add(vec3(sin(spin).mul(0.16).mul(life.mul(3).min(1)).add(r1.sub(0.5).mul(life).mul(1.6)), rise, cos(spin).mul(0.16).mul(life.mul(3).min(1)).add(r3.sub(0.5).mul(life).mul(1.6))));
    m.positionNode = p;
    m.scaleNode = vec2(r3.mul(r3).mul(r3).mul(0.2).add(0.022).mul(life.mul(0.8).add(0.7)).mul(step(0, life)).mul(step(life, 1)));
    m.colorNode = Fn(() => {
      const c = uv().sub(0.5).mul(2);
      const d = length(c);
      const rim = smoothstep(0.55, 0.92, d).mul(smoothstep(1, 0.93, d));
      const glint = smoothstep(0.3, 0.05, length(c.sub(vec2(-0.32, 0.42))));
      const low = smoothstep(0.4, 0, length(c.sub(vec2(0.25, -0.5)))).mul(0.35);
      const light = vec3(0.16, 0.5, 0.5);
      return vec4(light.mul(rim.mul(1.3).add(low)).add(vec3(0.75, 1, 0.98).mul(glint).mul(1.2)), rim.mul(0.8).add(glint).add(low.mul(0.5)).add(0.05).mul(smoothstep(1, 0.96, d)).mul(space.presence));
    })();
    this.mesh = new THREE.Mesh(geo, m);
    (this.mesh as unknown as { count: number }).count = total;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
  }

  burst(at: THREE.Vector3): void {
    this.from.value.copy(at);
    this.age.value = 0;
  }
  update(dt: number): void {
    this.age.value += dt;
  }
}

