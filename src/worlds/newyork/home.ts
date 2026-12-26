import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { breathe } from '../../core/slices';
import { type N, Discard, Fn, abs, attribute, float, floor, fract, hash, instanceIndex, length, mix, positionLocal, sin, smoothstep, step, texture, uv, vec2, vec3, vec4 } from '../../core/tsl';
import { type AssetScope, pbr, type TextureSet } from '../../materials/assets';
import { GLOW } from '../../materials/glow';
import { noise } from '../../materials/noise';
import { metricBox, shadowed } from '../room/props';

interface Room { depth: number; half: number; height: number; deskX: number; deskTop: number }

/**
 * What makes the room somebody's: a bookcase, a small tree, a paper banner, pictures, and a bottle
 * with two glasses. Everything stands where the camera looks on its way from the window to the desk.
 * Seen from the window, +z is on the left.
 */
export async function furnish(scope: AssetScope, wood: TextureSet, room: Room, time: N, year: number): Promise<THREE.Group> {
  const g = new THREE.Group();
  for (const make of [async () => [await bookcase(wood, room)], () => [tree(room, time)], () => [banner(scope, room, year)], () => pictures(wood, room), () => [toast(room), scraps(room)]]) {
    g.add(...(await make()));
    await breathe();
  }
  return g;
}

async function bookcase(wood: TextureSet, r: Room): Promise<THREE.Group> {
  const g = new THREE.Group();
  const random = rng(12);
  const board = pbr(wood, { size: 0.7, tint: 0x7a5a41, roughness: 0.8, coat: 0.2 });
  const [W, H, D, T] = [0.98, 2.02, 0.27, 0.024];
  const part = (sx: number, sy: number, sz: number, x: number, y: number, z: number): void => {
    const m = new THREE.Mesh(metricBox(sx, sy, sz, 0.002), board);
    m.position.set(x, y, z);
    g.add(shadowed(m));
  };
  for (const z of [-W / 2, W / 2]) part(D, H, T, 0, H / 2, z);
  part(0.012, H, W, -D / 2 + 0.006, H / 2, 0);
  const shelves = [0.09, 0.47, 0.82, 1.17, 1.52, H - T / 2];
  for (const y of shelves) part(D, T, W, 0, y, 0);

  await breathe();
  // books: upright, some leaning, some lying on their side, and gaps where one was taken out
  const spots: THREE.Matrix4[] = [];
  const e = new THREE.Euler();
  const put = (w: number, h: number, d: number, y: number, z: number, lean: number): void => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(D / 2 - 0.02 - d / 2 - random() * 0.03, y + h / 2, z), new THREE.Quaternion().setFromEuler(e.set(lean, 0, 0)), new THREE.Vector3(d, h, w));
    spots.push(m);
  };
  shelves.slice(0, -1).forEach((y0, k) => {
    const y = y0 + T / 2;
    const room = shelves[k + 1]! - T / 2 - y;
    let z = -W / 2 + T + 0.01;
    while (z < W / 2 - 0.08) {
      if (random() < 0.07) {
        // a small pile
        const n = 2 + Math.floor(random() * 3);
        let up = y;
        for (let i = 0; i < n; i++) {
          const t = 0.018 + random() * 0.022;
          put(0.19 - i * 0.012, t, 0.15, up, z + 0.11, 0);
          up += t;
        }
        z += 0.24;
        continue;
      }
      if (random() < 0.06) {
        z += 0.05 + random() * 0.09;
        continue;
      }
      const w = 0.014 + random() ** 2 * 0.034;
      const h = Math.min(room - 0.03, 0.17 + random() * 0.12);
      put(w, h, 0.11 + random() * 0.07, y, z + w / 2, random() < 0.05 ? -0.13 : 0);
      z += w + 0.0012 + (random() < 0.04 ? 0.03 : 0);
    }
  });
  const cloth = new THREE.MeshStandardNodeMaterial({ roughness: 0.72 });
  const id = float(instanceIndex);
  const pick = (k: number): N => hash(id.add(k));
  const q = uv();
  const tone = mix(mix(vec3(0.2, 0.035, 0.03), vec3(0.04, 0.09, 0.075), step(0.3, pick(1))), mix(vec3(0.05, 0.07, 0.13), vec3(0.42, 0.34, 0.22), step(0.78, pick(1))), step(0.55, pick(1)));
  const bands = step(abs(abs(q.y.sub(0.5)).sub(pick(5).mul(0.12).add(0.3))), 0.008).add(step(abs(q.y.sub(0.66)), 0.05).mul(step(abs(q.x.sub(0.5)), 0.3)).mul(step(0.45, pick(9))));
  cloth.colorNode = mix(tone.mul(pick(3).mul(0.7).add(0.65)), vec3(0.62, 0.46, 0.2), bands.min(1).mul(0.8)).mul(noise(q.mul(vec2(0.3, 1.2)).add(pick(7))).r.mul(0.5).add(0.72));
  const books = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), cloth, spots.length);
  spots.forEach((m, i) => books.setMatrixAt(i, m));
  g.add(shadowed(books));
  g.position.set(-r.depth + D / 2 + 0.02, 0, r.half - W / 2 - 0.16);
  return g;
}

/** A small fir in a corner: branches of needle cards, warm lamps between them, a folded paper star. */
function tree(r: Room, time: N): THREE.Group {
  const g = new THREE.Group();
  const random = rng(24);
  const H = 1.62;
  const reach = (y: number): number => 0.5 * (1 - (y - 0.32) / (H - 0.28)) ** 0.85;
  const card = new THREE.BufferGeometry();
  // two crossed blades, starting at the trunk side and pointing along +x
  const p: number[] = [];
  const t: number[] = [];
  for (const [dy, dz] of [[1, 0], [0, 1], [0.7, -0.7]] as const)
    for (const [x, s] of [[0, -1], [1, -1], [1, 1], [0, -1], [1, 1], [0, 1]] as const) {
      p.push(x, s * dy * 0.26, s * dz * 0.26);
      t.push(x, s * 0.5 + 0.5);
    }
  card.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
  card.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(t), 2));
  card.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(p.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
  const spots: THREE.Matrix4[] = [];
  const lamps: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const x = new THREE.Vector3(1, 0, 0);
  for (let i = 0; i < 760; i++) {
    const y = 0.3 + (H - 0.32) * (1 - Math.sqrt(random()) * 0.999);
    const a = random() * Math.PI * 2;
    const out = reach(y);
    const from = out * random() ** 0.6 * 0.72;
    const dir = new THREE.Vector3(1, -0.22 + random() * 0.3 + (y / H) * 0.45, 0).normalize().applyAxisAngle(up, a + (random() - 0.5) * 0.9);
    const size = 0.11 + out * 0.2 * (0.6 + random() * 0.6);
    const at = new THREE.Vector3(Math.cos(a) * from, y, -Math.sin(a) * from);
    spots.push(new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromUnitVectors(x, dir), new THREE.Vector3(size, size * 0.8, size * 0.8)));
    if (i % 11 === 0) lamps.push(...at.addScaledVector(dir, size * (0.55 + random() * 0.4)).toArray());
  }
  const needles = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.75 });
  const q = uv();
  const side = abs(q.y.sub(0.5)).mul(2);
  needles.colorNode = Fn(() => {
    const comb = abs(fract(q.x.mul(15).sub(side.mul(2.6))).sub(0.5));
    const inside = step(comb, float(0.24).sub(side.mul(0.1))).mul(step(side, smoothstep(1.02, 0.55, q.x).mul(0.92)));
    Discard(inside.max(step(side, 0.05)).lessThan(0.5));
    return vec4(mix(vec3(0.018, 0.05, 0.026), vec3(0.06, 0.125, 0.055), q.x.mul(hash(float(instanceIndex)).mul(0.6).add(0.5))), 1);
  })();
  const fir = new THREE.InstancedMesh(card, needles, spots.length);
  spots.forEach((m, i) => fir.setMatrixAt(i, m));
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.032, H, 8).translate(0, H / 2 + 0.05, 0), new THREE.MeshStandardNodeMaterial({ color: 0x3a271a, roughness: 0.9 }));
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.27, 28).translate(0, 0.135, 0), new THREE.MeshStandardNodeMaterial({ color: 0x8a4a30, roughness: 0.85 }));
  g.add(shadowed(fir), trunk, shadowed(pot));

  // the lamps: a filament dot and the glow around it
  const count = lamps.length / 3;
  const spot = attribute('spot', 'vec3');
  const beat = sin(time.mul(1.1).add(float(instanceIndex).mul(2.4))).mul(0.16).add(0.92);
  const shine = (geo: THREE.BufferGeometry, m: THREE.NodeMaterial, order: number): THREE.Mesh => {
    geo.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(lamps), 3));
    const mesh = new THREE.Mesh(geo, m);
    (mesh as unknown as { count: number }).count = count;
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    return mesh;
  };
  const dot = new THREE.MeshBasicNodeMaterial();
  dot.positionNode = positionLocal.add(spot);
  dot.colorNode = vec3(1, 0.6, 0.24).mul(beat).mul(7);
  const halo = new THREE.SpriteNodeMaterial(GLOW);
  halo.positionNode = spot;
  halo.scaleNode = vec2(0.15);
  halo.colorNode = vec4(vec3(1, 0.52, 0.2).mul(smoothstep(0.5, 0, length(uv().sub(0.5))).pow(3)).mul(beat).mul(0.42), 1);
  g.add(shine(new THREE.IcosahedronGeometry(0.0075, 1), dot, 0), shine(new THREE.PlaneGeometry(1, 1), halo, 5));

  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const k = i % 2 ? 0.036 : 0.088;
    star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * k, Math.sin(a) * k);
  }
  const paper = new THREE.MeshStandardNodeMaterial({ color: 0xd9a94e, roughness: 0.45, metalness: 0.35, side: THREE.DoubleSide });
  paper.emissiveNode = vec3(1, 0.6, 0.25).mul(0.16);
  const top = new THREE.Mesh(new THREE.ExtrudeGeometry(star, { depth: 0.008, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.014, bevelSegments: 1 }), paper);
  top.rotation.y = Math.PI / 2;
  top.position.y = H + 0.1;
  g.add(top);

  const glow = new THREE.PointLight(new THREE.Color(1, 0.58, 0.26), 0.85, 3.4, 2);
  glow.position.set(0.35, 1.0, 0.12);
  g.add(glow);
  g.position.set(-r.depth + 0.62, 0, -r.half + 0.62);
  return g;
}

/** Hand-cut flags on a string: HAPPY and the year. */
function banner(scope: AssetScope, r: Room, year: number): THREE.Group {
  const g = new THREE.Group();
  const text = `HAPPY ${year}`;
  const c = document.createElement('canvas');
  c.width = text.length * 96;
  c.height = 112;
  const pen = c.getContext('2d')!;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.font = '700 66px Georgia, serif';
  const paint = ['#cdbd9c', '#8f2f28', '#b98a3a', '#2c4a5a'];
  [...text].forEach((letter, i) => {
    pen.fillStyle = paint[i % 4]!;
    pen.fillRect(i * 96, 0, 96, 112);
    pen.fillStyle = i % 4 === 0 ? '#5a2a20' : '#eadfc6';
    pen.fillText(letter, i * 96 + 48, 46);
  });
  const map = scope.own(new THREE.CanvasTexture(c));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const random = rng(7);
  const wide = r.half * 2 - 0.5;
  const x = -r.depth + 0.05;
  const hang = (k: number): THREE.Vector3 => new THREE.Vector3(x + 0.02, 2.62 - 0.27 * (1 - (2 * k - 1) ** 2), (0.5 - k) * wide);
  const pos: number[] = [];
  const st: number[] = [];
  [...text].forEach((_, i) => {
    const a = hang((i + 0.12) / text.length);
    const b = hang((i + 0.88) / text.length);
    const swing = (random() - 0.3) * 0.05;
    const down = new THREE.Vector3(swing, -0.4, (random() - 0.5) * 0.04).add(a).add(b.clone().sub(a).multiplyScalar(0.5));
    const at = [a, b, down] as const;
    const uvs = [[i, 1], [i + 1, 1], [i + 0.5, 0]] as const;
    at.forEach((p, k) => {
      pos.push(p.x, p.y, p.z);
      st.push(uvs[k]![0] / text.length, uvs[k]![1]);
    });
  });
  const flags = new THREE.BufferGeometry();
  flags.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  flags.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(st), 2));
  flags.computeVertexNormals();
  const paper = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, side: THREE.DoubleSide });
  paper.colorNode = texture(map, uv()).rgb.mul(noise(uv().mul(vec2(5, 0.8))).r.mul(0.35).add(0.8));
  const string = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => hang(i / 12))), 40, 0.0022, 5), new THREE.MeshStandardNodeMaterial({ color: 0xa89a80, roughness: 1 }));
  g.add(shadowed(new THREE.Mesh(flags, paper)), string);
  return g;
}

/** Small framed pictures on both sides of the big one. */
function pictures(wood: TextureSet, r: Room): THREE.Object3D[] {
  const frame = pbr(wood, { size: 0.4, tint: 0x4a3527, coat: 0.3 });
  const q = uv();
  const far = (y: number, k: number): N => smoothstep(0.012, 0, q.y.sub(y).sub(noise(vec2(q.x.mul(0.35).add(k), k)).r.sub(0.5).mul(0.4)));
  // harbour at dusk, mountains, a figure with a red umbrella in the snow, the moon, an old letter
  const dusk = mix(mix(vec3(0.5, 0.26, 0.14), vec3(0.12, 0.16, 0.24), q.y), vec3(0.03, 0.035, 0.05), far(0.34, 0.2));
  const peaks = mix(mix(vec3(0.42, 0.45, 0.46), vec3(0.2, 0.27, 0.32), far(0.62, 0.7)), vec3(0.07, 0.1, 0.11), far(0.36, 1.4));
  const body = step(abs(q.x.sub(0.5)), 0.022).mul(step(0.24, q.y)).mul(step(q.y, 0.47));
  const roof = step(length(q.sub(vec2(0.5, 0.46)).mul(vec2(1, 1.35))), 0.13).mul(step(0.47, q.y));
  const walker = mix(mix(vec3(0.55, 0.57, 0.6).mul(q.y.mul(0.3).add(0.72)), vec3(0.03), body), vec3(0.5, 0.025, 0.02), roof);
  const night = mix(vec3(0.02, 0.03, 0.055), vec3(0.72, 0.69, 0.58), smoothstep(0.2, 0.19, length(q.sub(vec2(0.58, 0.6)))).mul(noise(q.mul(0.9)).r.mul(0.6).add(0.6)));
  const row = floor(q.y.mul(15));
  const ink = step(0.42, noise(vec2(q.x.mul(4.2), row.mul(0.137))).g).mul(step(abs(fract(q.y.mul(15)).sub(0.5)), 0.13)).mul(step(abs(q.x.sub(0.5)), hash(row).mul(0.12).add(0.27))).mul(step(abs(q.y.sub(0.5)), 0.38));
  const letter = mix(vec3(0.56, 0.49, 0.36), vec3(0.09, 0.07, 0.08), ink.mul(0.75));
  const back = -r.depth + 0.03;
  // z, y, width, height, picture
  const list: [number, number, number, number, N][] = [[0.86, 1.86, 0.3, 0.38, walker], [0.86, 1.4, 0.3, 0.24, peaks], [-0.62, 1.92, 0.36, 0.28, dusk], [-0.55, 1.52, 0.22, 0.28, letter], [-0.88, 1.5, 0.24, 0.24, night]];
  return list.flatMap(([z, y, w, h, art], i) => {
    const f = new THREE.Mesh(metricBox(0.022, h + 0.05, w + 0.05, 0.003), frame);
    f.position.set(back, y, z);
    f.rotation.x = (i % 2 ? 1 : -1) * 0.008; // nobody owns a spirit level
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.5 });
    m.colorNode = art;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    p.rotation.y = Math.PI / 2;
    p.position.set(back + 0.0125, y, z);
    return [shadowed(f), p];
  });
}

/** A bottle and two glasses at the end of the desk, one of them already empty. */
function toast(r: Room): THREE.Group {
  const g = new THREE.Group();
  const lathe = (points: [number, number][], m: THREE.Material): THREE.Mesh => new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(48), 36), m);
  const dark = new THREE.MeshPhysicalNodeMaterial({ color: 0x0b1a10, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
  const y = uv().y;
  const label = step(0.2, y).mul(step(y, 0.44));
  dark.colorNode = mix(mix(vec3(0.012, 0.035, 0.018), vec3(0.55, 0.49, 0.36), label), vec3(0.5, 0.33, 0.1), step(0.74, y));
  dark.roughnessNode = mix(mix(float(0.1), float(0.75), label), float(0.35), step(0.74, y));
  const bottle = lathe([[0.001, 0.002], [0.04, 0.002], [0.0425, 0.02], [0.0425, 0.14], [0.041, 0.17], [0.026, 0.215], [0.0155, 0.25], [0.0145, 0.29], [0.0165, 0.3], [0.0165, 0.315], [0.001, 0.318]], dark);
  bottle.position.set(r.deskX - 0.17, r.deskTop, -0.63);
  g.add(shadowed(bottle));
  const clear = new THREE.MeshPhysicalNodeMaterial({ color: 0xffffff, roughness: 0.04, transparent: true, opacity: 0.2, side: THREE.DoubleSide, clearcoat: 1, depthWrite: false });
  const wine = new THREE.MeshPhysicalNodeMaterial({ color: 0xd8a448, roughness: 0.1, transparent: true, opacity: 0.72, clearcoat: 1 });
  wine.emissiveNode = vec3(0.5, 0.28, 0.07).mul(0.12);
  for (const [x, z, full] of [[0.14, -0.56, true], [0.02, -0.67, false]] as const) {
    const glass = lathe([[0.031, 0.0], [0.03, 0.003], [0.005, 0.007], [0.0035, 0.03], [0.0035, 0.085], [0.012, 0.1], [0.022, 0.13], [0.0245, 0.17], [0.0215, 0.215]], clear);
    glass.position.set(r.deskX + x, r.deskTop, z);
    glass.renderOrder = 4;
    g.add(glass);
    if (!full) continue;
    const drink = lathe([[0.001, 0.09], [0.0105, 0.1], [0.0205, 0.13], [0.022, 0.152], [0.001, 0.1525]], wine);
    drink.position.copy(glass.position);
    drink.renderOrder = 3;
    g.add(drink);
  }
  return g;
}

/** Paper that blew in through the open window. */
function scraps(r: Room): THREE.InstancedMesh {
  const random = rng(66);
  const n = 90;
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, side: THREE.DoubleSide });
  const pick = hash(float(instanceIndex).add(11));
  m.colorNode = mix(mix(vec3(0.7, 0.66, 0.58), vec3(0.6, 0.4, 0.13), step(0.45, pick)), mix(vec3(0.42, 0.05, 0.04), vec3(0.08, 0.13, 0.28), step(0.88, pick)), step(0.74, pick));
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.036, 0.022).rotateX(-Math.PI / 2), m, n);
  const e = new THREE.Euler();
  for (let i = 0; i < n; i++) {
    const far = random() ** 1.7 * 3.2;
    const onDesk = i < 9;
    const at = onDesk ? new THREE.Vector3(r.deskX + (random() - 0.35) * 0.6, r.deskTop + 0.002, (random() - 0.5) * 1.35) : new THREE.Vector3(-0.15 - far, 0.012, (random() - 0.5) * (0.9 + far));
    mesh.setMatrixAt(i, new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromEuler(e.set((random() - 0.5) * 0.12, random() * 6.3, (random() - 0.5) * 0.12)), new THREE.Vector3(1, 1, 1)));
  }
  mesh.receiveShadow = true;
  return mesh;
}
