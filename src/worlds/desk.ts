import * as THREE from 'three/webgpu';
import { Rail, rng } from '../core/math';
import { AssetScope, disposeTree, pbr } from '../materials/assets';
import { noise } from '../materials/noise';
import {
  type N, Fn, abs, dot, float, floor, fract, hash, instanceIndex, length, max, mix, normalize, positionLocal, positionWorld, sin, smoothstep, step, uniform, uv, vec2,
  vec3, vec4,
} from '../core/tsl';
import { anglepoise, curtain, deskTop, dust, leftNote, metricBox, metricUv, mug, notebook, pencil, plaster, shadowed, steam } from './room/props';
import type { FrameInfo, World, WorldContext } from './types';

const LAMP_HEAD = new THREE.Vector3(-0.2, 0.47, -0.02);
const LAMP_AIM = new THREE.Vector3(0.03, 0.03, 0.03);
const WINDOW = { x: 0.16, y: 0.72, w: 1.24, h: 1.2, z: -0.66 };

/**
 * World 0: a writing desk at night, snow falling behind the window.
 *
 * What a photo of this would show: a hot pool of lamp light that falls off fast; window lights far
 * away melted into soft discs; rubbed edges and a ring stain on the wood; fingerprints that only
 * show where light grazes the glass; dust hanging in the beam.
 */
export class DeskWorld implements World {
  readonly id = 'desk' as const;
  readonly scene = new THREE.Scene();
  readonly dome = { centre: new THREE.Vector3(0, 0.55, 0.1), radius: 1.6 };
  readonly hums = [{ kind: 'clock' as const, point: new THREE.Vector3(0.42, 0.1, -0.2), loud: 1 }];
  readonly look = { exposure: 1.15, aperture: 1, saturation: 1.04, tint: [1, 1, 1] as const };
  readonly gate = { kind: 'globe' as const, stand: new THREE.Vector3(0, 0, 0), radius: 0.08 };
  readonly probe = new THREE.Vector3(0, 0.11, 0);
  readonly rail = new Rail([
    { t: 0, pos: [0.44, 0.4, 1.02], look: [-0.02, 0.2, -0.05], fov: 37 },
    { t: 0.5, pos: [0.21, 0.25, 0.62], look: [-0.01, 0.122, 0], fov: 33 },
    { t: 1, pos: [0.02, 0.175, 0.41], look: [0, 0.112, 0], fov: 34 },
  ]);

  private readonly scope = new AssetScope();
  private readonly time = uniform(0);
  private readonly flicker = uniform(1);
  private lamp!: THREE.SpotLight;
  private steamMesh!: THREE.Mesh;

  async preload(ctx: WorldContext): Promise<void> {
    const { scope, scene } = this;
    const [wood, wall, floorTex, lamp, books, clock] = await Promise.all([
      scope.textures('wood_table_worn'),
      scope.textures('painted_plaster_wall'),
      scope.textures('dark_wood'),
      anglepoise(scope),
      scope.model('book_encyclopedia_set_01'),
      scope.model('mantel_clock_01'),
    ]);

    scene.add(deskTop(wood, 1.9, 0.86).translateZ(-0.16));

    // the lamp stands back left and leans over the globe
    lamp.group.scale.setScalar(0.62);
    lamp.group.position.set(-0.3, 0.055, -0.13);
    lamp.group.rotation.y = -2.21;
    scene.add(lamp.group);

    const spot = new THREE.SpotLight(new THREE.Color(1, 0.66, 0.36), 5.2, 3.5, 0.98, 0.75, 2);
    spot.position.copy(LAMP_HEAD);
    spot.target.position.copy(LAMP_AIM);
    spot.castShadow = true;
    spot.shadow.mapSize.setScalar(ctx.gpu.quality.shadowMap);
    spot.shadow.camera.near = 0.03;
    spot.shadow.camera.far = 2.5;
    spot.shadow.bias = -0.0006;
    spot.shadow.normalBias = 0.002;
    spot.shadow.radius = 5;
    scene.add(spot, spot.target);
    this.lamp = spot;
    // light bounced off the desk and leaking through the shade
    const bounce = new THREE.PointLight(new THREE.Color(1, 0.6, 0.32), 0.09, 2.4, 2);
    bounce.position.set(-0.12, 0.22, 0.16);
    const moon = new THREE.DirectionalLight(new THREE.Color(0.36, 0.55, 1), 0.7);
    moon.position.set(0.7, 1.4, -2.2);
    moon.target.position.set(0, 0, 0.1);
    scene.add(bounce, moon, moon.target);
    await ctx.breathe();

    // things on the desk
    const pad = await notebook(scope);
    pad.position.set(-0.29, 0, 0.13);
    pad.rotation.y = 0.32;
    const pen = pencil();
    pen.position.set(-0.17, 0.0085, 0.29);
    pen.rotation.y = 0.9;
    const cup = mug();
    cup.position.set(0.235, 0, 0.055);
    cup.rotation.y = -0.6;
    this.steamMesh = steam(0.2, 0.1, 0.16, this.time);
    this.steamMesh.position.set(0.235, 0.068, 0.055);
    const note = leftNote(scope);
    note.position.set(-0.1, 0, 0.2);
    note.rotation.y = 0.16;
    scene.add(pad, pen, cup, this.steamMesh, note);

    // a run of old encyclopedias, one tipped over
    const row = new THREE.Group();
    const all = [...books.children];
    all.slice(0, 9).forEach((b) => row.add(b));
    row.scale.setScalar(0.92);
    row.position.set(0.43, 0, -0.42);
    row.rotation.y = -0.16;
    shadowed(row);
    clock.position.set(0.42, 0, -0.2);
    clock.rotation.y = -0.5;
    clock.scale.setScalar(0.82);
    clock.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && o.name.endsWith('glass')) mesh.visible = false;
    });
    shadowed(clock);
    scene.add(row, clock);
    await ctx.breathe();

    this.buildRoom(plaster(wall, 0x6f7f78), pbr(floorTex, { size: 1.2, tint: 0x6b4a36, roughness: 0.8 }));
    this.buildWindow();
    scene.add(
      dust(ctx.gpu.level === 'low' ? 160 : 420, new THREE.Vector3(0.9, 0.5, 0.7), new THREE.Vector3(-0.05, 0.24, 0.12), (p) => this.lampOnDust(p), this.time),
    );
    this.buildCaustic();
    scene.environment = this.scope.own(ambience(ctx.gpu.renderer)).texture;
    scene.environmentIntensity = 0.42;
  }

  /** Brightness of a speck in the lamp's beam. */
  private lampOnDust(p: N): N {
    const from = vec3(LAMP_HEAD.x, LAMP_HEAD.y, LAMP_HEAD.z);
    const axis = LAMP_AIM.clone().sub(LAMP_HEAD).normalize();
    const d = p.sub(from).toVar();
    const dist = length(d);
    const cone = smoothstep(0.55, 0.86, dot(normalize(d), vec3(axis.x, axis.y, axis.z)));
    return vec3(1, 0.62, 0.32).mul(cone.mul(0.045).div(max(dist.mul(dist), 0.015))).mul(this.flicker);
  }

  private buildRoom(wallMat: THREE.Material, floorMat: THREE.Material): void {
    const { scene } = this;
    const W = WINDOW;
    const wallZ = W.z;
    const wall = (w: number, h: number, x: number, y: number, z: number, ry = 0): void => {
      if (w <= 0 || h <= 0) return;
      const m = new THREE.Mesh(metricUv(new THREE.PlaneGeometry(w, h), x * 0.7 + y), wallMat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      m.receiveShadow = true;
      scene.add(m);
    };
    // the window wall is built around its opening
    const L = -2.2, R = 2.4, B = -0.76, T = 1.9;
    const x0 = W.x - W.w / 2, x1 = W.x + W.w / 2, y0 = W.y - W.h / 2, y1 = W.y + W.h / 2;
    wall(x0 - L, T - B, (x0 + L) / 2, (T + B) / 2, wallZ);
    wall(R - x1, T - B, (x1 + R) / 2, (T + B) / 2, wallZ);
    wall(W.w, y0 - B, W.x, (y0 + B) / 2, wallZ);
    wall(W.w, T - y1, W.x, (T + y1) / 2, wallZ);
    wall(4.2, T - B, L, (T + B) / 2, 1.4, Math.PI / 2);
    wall(4.2, T - B, R, (T + B) / 2, 1.4, -Math.PI / 2);
    wall(R - L, T - B, (L + R) / 2, (T + B) / 2, 3.4, Math.PI);
    const ground = new THREE.Mesh(metricUv(new THREE.PlaneGeometry(R - L, 4.2).rotateX(-Math.PI / 2) as THREE.BufferGeometry), floorMat);
    ground.position.set((L + R) / 2, B, 1.4);
    ground.receiveShadow = true;
    const ceiling = new THREE.Mesh(metricUv(new THREE.PlaneGeometry(R - L, 4.2).rotateX(Math.PI / 2) as THREE.BufferGeometry), wallMat);
    ceiling.position.set((L + R) / 2, T, 1.4);
    scene.add(ground, ceiling);
    // a door left ajar with the hall light on: something for the glass to reflect behind you
    const hall = new THREE.MeshBasicNodeMaterial();
    hall.colorNode = vec3(1, 0.6, 0.3).mul(mix(0.35, 1.3, uv().y)).mul(1.2);
    const gap = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 1.95), hall);
    gap.position.set(1.05, 0.22, 3.39);
    gap.rotation.y = Math.PI;
    scene.add(gap);
  }

  private buildWindow(): void {
    const W = WINDOW;
    const g = new THREE.Group();
    const paint = new THREE.MeshPhysicalNodeMaterial();
    const st = positionLocal;
    const chips = smoothstep(0.68, 0.74, noise(st.xy.add(st.zz).mul(2.3)).g);
    paint.colorNode = mix(vec3(0.52, 0.5, 0.45).mul(noise(st.xy.mul(1.2)).r.mul(0.4).add(0.75)), vec3(0.2, 0.13, 0.08), chips);
    paint.roughnessNode = float(0.5).add(chips.mul(0.4));
    const bar = (w: number, h: number, d: number, x: number, y: number, z = 0): void => {
      const m = new THREE.Mesh(metricBox(w, h, d, 0.004), paint);
      m.position.set(x, y, z);
      g.add(m);
    };
    const { w, h } = W;
    bar(0.06, h + 0.12, 0.09, -w / 2 - 0.03, 0);
    bar(0.06, h + 0.12, 0.09, w / 2 + 0.03, 0);
    bar(w + 0.12, 0.06, 0.09, 0, h / 2 + 0.03);
    bar(w + 0.2, 0.035, 0.2, 0, -h / 2 - 0.018, 0.05);
    // the reveal: the wall is thick
    bar(0.05, h, 0.16, -w / 2 + 0.025, 0, -0.1);
    bar(0.05, h, 0.16, w / 2 - 0.025, 0, -0.1);
    bar(0.05, h, 0.05, 0, 0, -0.11);
    for (const y of [-h / 2 + 0.03, 0.12, h / 2 - 0.03]) bar(w, y === 0.12 ? 0.03 : 0.055, 0.045, 0, y, -0.11);
    for (const x of [-w / 4, w / 4]) bar(0.02, h, 0.03, x, 0, -0.11);

    // panes: frost creeping in from the corners, a faint reflection of the lamp
    const pane = new THREE.MeshPhysicalNodeMaterial({ transparent: true, roughness: 0.05, depthWrite: false });
    const cell = vec2(fract(uv().x.mul(4)), uv().y);
    const corner = max(abs(cell.x.sub(0.5)).mul(2), abs(cell.y.sub(0.5)).mul(2));
    const frond = noise(uv().mul(vec2(2.6, 2.6))).g.mul(0.5).add(noise(uv().mul(7)).a.mul(0.35));
    const frost = smoothstep(0.78, 1.25, corner.add(frond.mul(0.62)).sub(uv().y.mul(0.22)));
    pane.colorNode = vec3(0.55, 0.68, 0.85);
    pane.opacityNode = frost.mul(0.55).add(0.03);
    pane.emissiveNode = vec3(0.1, 0.16, 0.28).mul(frost).mul(0.12);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), pane);
    glass.position.z = -0.115;
    g.add(glass);

    // snow resting on the bars outside
    const snow = new THREE.MeshStandardNodeMaterial({ roughness: 0.9 });
    snow.colorNode = vec3(0.8, 0.86, 0.95);
    snow.emissiveNode = vec3(0.05, 0.075, 0.13).mul(0.6);
    const random = rng(4);
    for (const [y, height] of [[-h / 2 + 0.055, 0.05], [0.135, 0.016]] as const) {
      const geo = new THREE.PlaneGeometry(w - 0.1, height, 160, 4);
      const p = geo.attributes.position!;
      const bumps = Array.from({ length: 6 }, () => random() * 6.28);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const up = (p.getY(i) + height / 2) / height;
        const wave = 0.65 + 0.2 * Math.sin(x * 7 + bumps[0]!) + 0.12 * Math.sin(x * 17 + bumps[1]!) + 0.06 * Math.sin(x * 41 + bumps[2]!);
        const bar4 = Math.abs(((x / w + 0.5) * 4) % 1 - 0.5) * 2;
        p.setY(i, up * height * (wave + Math.pow(bar4, 6) * 0.7));
        p.setZ(i, Math.sin(up * 1.5) * 0.012);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, snow);
      m.position.set(0, y, -0.145);
      g.add(m);
    }
    shadowed(g);
    glass.castShadow = false;
    g.position.set(W.x, W.y, W.z);
    this.scene.add(g);

    for (const [side, seed] of [[-1, 3], [1, 8]] as const) {
      const c = curtain(0.42, 1.62, seed, this.time, 0x5a3a30, float(0.006));
      c.position.set(W.x + side * (w / 2 + 0.12), W.y - 0.06, W.z + 0.11);
      this.scene.add(c);
    }
    this.scene.add(this.nightOutside());
    this.scene.add(this.fallingSnow());
  }

  /** The city across the street. Small sharp lights here; the lens turns them into bokeh. */
  private nightOutside(): THREE.Mesh {
    const m = new THREE.MeshBasicNodeMaterial();
    m.fog = false;
    m.colorNode = Fn(() => {
      const p = positionLocal.xy.toVar();
      const sky = mix(vec3(0.03, 0.045, 0.085), vec3(0.006, 0.012, 0.034), smoothstep(-1, 5, p.y)).toVar();
      // four rows of buildings, the far ones paler with smaller windows
      for (let k = 0; k < 4; k++) {
        const width = 2.3 - k * 0.36;
        const col = floor(p.x.div(width).add(k * 0.37));
        const top = hash(col.add(100 + k * 57)).mul(2.3).add(3.4 - k * 1.25);
        const inside = step(p.y, top);
        const wall = mix(vec3(0.016, 0.022, 0.042), vec3(0.004, 0.005, 0.01), k / 3);
        const cell = vec2(p.x.div(0.17 + k * 0.05), p.y.div(0.27 + k * 0.075)).toVar();
        const id = floor(cell);
        const f = fract(cell);
        const seed = hash(id.x.mul(17.3).add(id.y.mul(131.7)).add(col.mul(7.1)).add(k * 1000).add(5000)).toVar();
        const lit = step(0.66 + k * 0.02, seed);
        const pane = step(0.32, f.x).mul(step(f.x, 0.68)).mul(step(0.3, f.y)).mul(step(f.y, 0.7));
        const mood = hash(id.x.add(id.y.mul(37)).add(900 + k)).toVar();
        const warm = mix(mix(vec3(1, 0.42, 0.13), vec3(1, 0.68, 0.38), mood), vec3(0.55, 0.75, 1), step(0.9, mood));
        const level = hash(id.y.mul(91).add(id.x.mul(3.3)).add(77)).toVar();
        sky.assign(mix(sky, wall.add(warm.mul(level.mul(level).mul(level).mul(16).add(0.35)).mul(lit).mul(pane)), inside));
      }
      // street lamps low in the frame
      const lampCell = fract(p.x.div(2.3)).sub(0.5).mul(2.3);
      const lamp = smoothstep(0.05, 0.02, length(vec2(lampCell, p.y.add(1.55))));
      return vec4(sky.add(vec3(1, 0.45, 0.13).mul(lamp.mul(40))), 1);
    })();
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(26, 14), m);
    mesh.position.set(WINDOW.x, 1.6, -9);
    return mesh;
  }

  private fallingSnow(): THREE.Sprite {
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    const i = instanceIndex;
    const seed = vec3(hash(i.add(11)), hash(i.add(471)), hash(i.add(8111)));
    const fall = this.time.mul(seed.z.mul(0.08).add(0.11));
    const sway = sin(this.time.mul(seed.x.add(0.5)).add(seed.y.mul(40))).mul(0.02);
    const p = fract(seed.add(vec3(sway.add(this.time.mul(0.012)), fall.negate(), 0))).sub(0.5).mul(vec3(4.6, 3.2, 2.6)).add(vec3(WINDOW.x, WINDOW.y, -2.3));
    m.positionNode = p;
    m.scaleNode = vec2(seed.x.mul(0.007).add(0.007));
    m.colorNode = Fn(() => vec4(vec3(0.5, 0.55, 0.68).mul(0.55), smoothstep(1, 0.3, length(uv().sub(0.5)).mul(2)).mul(0.85)))();
    const s = new THREE.Sprite(m);
    s.count = 900;
    s.frustumCulled = false;
    return s;
  }

  /** Light focused through the ball of water onto the desk: a bright curved streak inside a soft shadow. */
  private buildCaustic(): void {
    const dir = this.probe.clone().sub(LAMP_HEAD);
    const hit = this.probe.clone().addScaledVector(dir, this.probe.y / -dir.y);
    const angle = Math.atan2(dir.x, dir.z);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending });
    // result = light added + desk * (1 - shadow)
    m.blendSrc = THREE.OneFactor;
    m.blendDst = THREE.OneMinusSrcAlphaFactor;
    m.premultipliedAlpha = true;
    m.colorNode = Fn(() => {
      const q = uv().sub(0.5).mul(2).toVar();
      const wob = noise(q.mul(0.18).add(0.4)).rg.sub(0.5).mul(0.22);
      const r = length(q.mul(vec2(1.15, 0.86))).toVar();
      const shade = smoothstep(0.86, 0.42, r).mul(0.42);
      const c = q.add(wob).toVar();
      const cusp = abs(length(c.sub(vec2(0, 0.34))).sub(0.34));
      const arc = smoothstep(0.075, 0.0, cusp).mul(smoothstep(0.18, -0.22, c.y));
      const core = smoothstep(0.34, 0, length(c.mul(vec2(1.3, 0.75)).add(vec2(0, 0.06))));
      const veins = smoothstep(0.42, 0.75, noise(c.mul(0.42)).g).mul(smoothstep(0.7, 0.1, r)).mul(0.3);
      const light = vec3(1, 0.66, 0.34).mul(arc.mul(0.42).add(core.mul(0.5)).add(veins.mul(0.4))).mul(this.flicker);
      return vec4(light, shade);
    })();
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.24).rotateX(-Math.PI / 2), m);
    mesh.position.set(hit.x, 0.0006, hit.z);
    mesh.rotation.y = angle;
    mesh.renderOrder = 1;
    this.scene.add(mesh);
  }

  heightAt(): number {
    return -0.01;
  }
  flakeLight(): N {
    return vec3(1, 0.7, 0.45).mul(0.5).mul(positionWorld.y.mul(0).add(1));
  }
  enter(): void {}
  exit(): void {}

  update(f: FrameInfo): void {
    this.time.value = f.time;
    // an old bulb: mostly steady, with the odd dip
    const dip = f.calm ? 0 : Math.max(0, Math.sin(f.time * 0.61) * Math.sin(f.time * 7.7) - 0.93) * 2.2;
    this.flicker.value = 1 - dip;
    this.lamp.intensity = 5.2 * (1 - dip);
    this.steamMesh.lookAt(f.pose.pos.x, this.steamMesh.position.y, f.pose.pos.z);
  }

  dispose(): void {
    disposeTree(this.scene);
    this.scope.dispose();
  }
}

/** A soft, mostly dark room to light materials from all sides: warm from the lamp corner, cool from the window. */
export function ambience(renderer: THREE.WebGPURenderer, warm = 1, cool = 1): THREE.RenderTarget {
  const s = new THREE.Scene();
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
  m.colorNode = Fn(() => {
    const d = normalize(positionLocal);
    const lamp = smoothstep(0.8, 1, dot(d, normalize(vec3(-0.55, 0.75, 0.15))));
    const window = smoothstep(0.55, 0.9, d.z.negate()).mul(smoothstep(-0.1, 0.4, d.y)).mul(smoothstep(0.75, 0.2, abs(d.x)));
    const desk = smoothstep(-0.1, -0.7, d.y);
    return vec4(
      vec3(0.05, 0.045, 0.045)
        .add(vec3(1, 0.6, 0.3).mul(lamp.mul(5).add(desk.mul(0.22))).mul(warm))
        .add(vec3(0.3, 0.45, 0.8).mul(window.mul(0.5)).mul(cool)),
      1,
    );
  })();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(5, 48, 32), m));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(s, 0.02);
  pmrem.dispose();
  disposeTree(s);
  return rt;
}
