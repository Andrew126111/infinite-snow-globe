import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { lerp, rng } from '../../core/math';
import { breathe } from '../../core/slices';
import { pbr, type AssetScope, type TextureSet } from '../../materials/assets';
import { noise } from '../../materials/noise';
import {
  type N, Fn, abs, dot, float, fract, hash, instanceIndex, length, mix, normalWorld, positionLocal, positionWorld, sin, smoothstep, texture, uniform,
  uv, vec2, vec3, vec4,
} from '../../core/tsl';
import { GLOW } from '../../materials/glow';

/** Small things on and around a desk. Shared by the first room and the apartment in Snow city. Units: metres. */

export const shadowed = <T extends THREE.Object3D>(o: T): T => {
  o.traverse((c) => {
    c.castShadow = c.receiveShadow = true;
  });
  return o;
};

/** Sets UVs in metres on a box so scanned textures keep their real scale. */
export function metricBox(w: number, h: number, d: number, bevel = 0): THREE.BufferGeometry {
  const g = bevel > 0 ? new RoundedBoxGeometry(w, h, d, 3, bevel) : new THREE.BoxGeometry(w, h, d);
  metricUv(g);
  return g;
}

/** Projects UVs along the dominant axis of each normal, in metres. */
export function metricUv(g: THREE.BufferGeometry, offset = 0): THREE.BufferGeometry {
  const p = g.attributes.position!;
  const n = g.attributes.normal!;
  const st = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    const [u, v] = ax > ay && ax > az ? [p.getZ(i), p.getY(i)] : ay > az ? [p.getX(i), p.getZ(i)] : [p.getX(i), p.getY(i)];
    st[i * 2] = u + offset;
    st[i * 2 + 1] = v + offset * 0.37;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(st, 2));
  return g;
}

/** Desk top with worn front edge, ring stains, dust and fine scratches. */
export function deskTop(wood: TextureSet, w: number, d: number): THREE.Mesh {
  const g = metricBox(w, 0.036, d, 0.006);
  const m = pbr(wood, { size: 0.75, tint: 0x82715a, roughness: 0.68, normal: 0.55, coat: 0.18 });
  const p = positionLocal;
  const st = p.xz;
  const edge = smoothstep(d / 2 - 0.022, d / 2 - 0.002, p.z).mul(noise(st.mul(3.1)).g.mul(1.7)).clamp(0, 1);
  const ring = (x: number, z: number, r: number): N => {
    const q = st.sub(vec2(x, z));
    const wob = noise(q.mul(4)).r.sub(0.5).mul(0.003);
    return smoothstep(0.0022, 0.0002, abs(length(q).sub(r).add(wob))).mul(smoothstep(0.34, 0.62, noise(q.mul(3).add(0.3)).r));
  };
  const stains = ring(0.2, 0.19, 0.041).add(ring(0.235, 0.2, 0.041).mul(0.6)).clamp(0, 1);
  const scratch = smoothstep(0.76, 0.84, noise(vec2(st.x.add(st.y.mul(0.35)).mul(26), st.y.mul(1.1))).g);
  const dust = smoothstep(0.45, 0.8, noise(st.mul(1.7)).r).mul(0.05);
  const base = m.colorNode as N;
  m.colorNode = mix(mix(base, vec3(0.3, 0.17, 0.09), edge.mul(0.6)), vec3(0.5, 0.42, 0.34), dust.add(scratch.mul(0.12))).mul(float(1).sub(stains.mul(0.35)));
  m.roughnessNode = (m.roughnessNode as N).add(edge.mul(0.15)).add(stains.mul(0.2)).add(scratch.mul(0.2)).sub(smoothstep(0.35, 0.7, noise(st.mul(2.3).add(0.7)).r).mul(0.16)).clamp(0.16, 1);
  const mesh = new THREE.Mesh(g, m);
  mesh.position.y = -0.018;
  mesh.receiveShadow = mesh.castShadow = true;
  return mesh;
}

export async function anglepoise(scope: AssetScope): Promise<{ group: THREE.Group; bulb: THREE.MeshStandardMaterial[] }> {
  const model = await scope.model('desk_lamp_arm_01');
  const bulb: THREE.MeshStandardMaterial[] = [];
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const old = mesh.material as THREE.MeshStandardMaterial;
    if (old.name.endsWith('_light')) {
      old.emissive.set(1, 0.58, 0.24);
      old.emissiveIntensity = 38;
      bulb.push(old);
      mesh.castShadow = false;
    } else {
      // the scanned lamp is bright orange; repaint the enamel deep green and keep the metal parts
      const m = new THREE.MeshPhysicalNodeMaterial();
      const c = texture(old.map!).rgb;
      const paint = smoothstep(0.12, 0.4, c.r.sub(c.b));
      const grey = dot(c, vec3(0.5, 0.35, 0.15));
      m.colorNode = mix(c, vec3(0.07, 0.17, 0.12).mul(grey.mul(2.1).add(0.15)), paint);
      const arm = texture(old.roughnessMap!);
      m.roughnessNode = arm.g;
      m.metalnessNode = arm.b;
      m.normalMap = old.normalMap;
      m.clearcoat = 0.3;
      mesh.material = m;
      mesh.castShadow = mesh.receiveShadow = true;
    }
  });
  return { group: model, bulb };
}

/** Stoneware mug, half full of coffee. */
export function mug(): THREE.Group {
  const g = new THREE.Group();
  const R = 0.041;
  const H = 0.092;
  const outline = [[0, 0.002], [0.8, 0.0], [0.93, 0.02], [0.985, 0.1], [1, 0.3], [0.99, 0.9], [1.0, 0.985], [0.975, 1.0], [0.94, 0.985], [0.92, 0.9], [0.92, 0.3], [0.88, 0.12], [0, 0.09]];
  const curve = new THREE.CatmullRomCurve3(outline.map(([x, y]) => new THREE.Vector3(x! * R, y! * H, 0)), false, 'catmullrom', 0.3);
  const body = new THREE.LatheGeometry(curve.getPoints(72).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), 72);
  const m = new THREE.MeshPhysicalNodeMaterial({ clearcoat: 0.5, clearcoatRoughness: 0.2 });
  const st = uv();
  const speck = smoothstep(0.86, 0.95, noise(st.mul(vec2(3, 2.2))).b.mul(noise(st.mul(vec2(9, 7))).g.add(0.45)));
  const line = positionLocal.y.div(H);
  const dip = smoothstep(0.34, 0.31, line.add(noise(vec2(st.x.mul(1.5), 0.2)).r.sub(0.5).mul(0.12)));
  const drip = smoothstep(0.55, 0.62, noise(vec2(st.x.mul(5), line.mul(0.1))).g).mul(smoothstep(0.7, 1, line)).mul(0.5);
  m.colorNode = mix(mix(vec3(0.55, 0.52, 0.46), vec3(0.16, 0.12, 0.09), speck.mul(0.8)), vec3(0.24, 0.145, 0.09), dip).mul(float(1).sub(drip.mul(0.65)));
  m.roughnessNode = mix(float(0.32), float(0.85), dip).add(noise(st.mul(6)).g.sub(0.5).mul(0.2));
  const cup = new THREE.Mesh(body, m);
  const handlePath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(R * 0.96, H * 0.8, 0), new THREE.Vector3(R * 1.38, H * 0.84, 0), new THREE.Vector3(R * 1.68, H * 0.6, 0),
    new THREE.Vector3(R * 1.52, H * 0.32, 0), new THREE.Vector3(R * 0.95, H * 0.2, 0),
  ]);
  const handle = new THREE.TubeGeometry(handlePath, 36, 0.0052, 14);
  // flatten the tube so it looks pulled by hand, not extruded
  const hp = handle.attributes.position!;
  for (let i = 0; i < hp.count; i++) hp.setZ(i, hp.getZ(i) * 1.55);
  handle.computeVertexNormals();
  const liquid = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.06 });
  const edge = length(positionLocal.xy).div(R * 0.92);
  liquid.colorNode = mix(vec3(0.018, 0.008, 0.004), vec3(0.13, 0.06, 0.025), smoothstep(0.86, 1, edge));
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(R * 0.925, 48), liquid);
  coffee.rotation.x = -Math.PI / 2;
  coffee.position.y = H * 0.74;
  g.add(cup, new THREE.Mesh(handle, m), coffee);
  return shadowed(g);
}

/** Soft wisps of steam: a few camera-facing sheets with drifting noise. */
export function steam(height: number, width: number, strength = 0.12, time: N = uniform(0)): THREE.Mesh {
  const m = new THREE.MeshBasicNodeMaterial({ ...GLOW, side: THREE.DoubleSide });
  m.colorNode = Fn(() => {
    const st = uv();
    const rise = st.y.mul(0.55).sub(time.mul(0.11));
    const sway = noise(vec2(rise.mul(0.5), 0.3)).r.sub(0.5).mul(st.y.mul(0.9));
    const x = st.x.sub(0.5).add(sway).mul(2);
    const body = smoothstep(mix(float(0.35), float(0.95), st.y), 0, abs(x));
    const wisps = smoothstep(0.42, 0.78, noise(vec2(x.mul(0.32).add(0.5), rise)).g.mul(0.6).add(noise(vec2(x.mul(0.7), rise.mul(1.6).add(0.4))).r.mul(0.45)));
    const fadeOut = smoothstep(0, 0.08, st.y).mul(smoothstep(1, 0.35, st.y));
    return vec4(vec3(1, 0.86, 0.72).mul(body.mul(wisps).mul(fadeOut).mul(strength)), 1);
  })();
  const g = new THREE.PlaneGeometry(width, height, 1, 1);
  g.translate(0, height / 2, 0);
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = 8;
  return mesh;
}

/** Open notebook: two curved stacks of pages with handwriting and a little drawing of a globe. */
export async function notebook(scope: AssetScope): Promise<THREE.Group> {
  const g = new THREE.Group();
  const W = 0.138;
  const D = 0.2;
  const page = (side: 1 | -1): THREE.BufferGeometry => {
    const geo = new THREE.PlaneGeometry(W, D, 40, 24);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const x = (p.getX(i) + W / 2) / W; // 0 at the spine
      const z = p.getZ(i) / D;
      const y = 0.0085 * (Math.pow(Math.sin(Math.min(1, x * 1.25) * Math.PI * 0.5), 0.6) * (1 - x * 0.42)) + 0.0025 + (side > 0 ? 0.0035 * x * x * Math.max(0, z + 0.2) : 0);
      p.setXYZ(i, side * x * W * 0.985, y, p.getZ(i));
    }
    if (side < 0) {
      const st = geo.attributes.uv!;
      for (let i = 0; i < st.count; i++) st.setX(i, 1 - st.getX(i));
      const idx = geo.index!;
      for (let i = 0; i < idx.count; i += 3) {
        const a = idx.getX(i);
        idx.setX(i, idx.getX(i + 1));
        idx.setX(i + 1, a);
      }
    }
    geo.computeVertexNormals();
    return geo;
  };
  for (const side of [-1, 1] as const) {
    const t = scope.own(pageTexture(side));
    const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, roughness: 0.92, sheen: 0.2 });
    const fibre = noise(uv().mul(vec2(5, 8))).g.sub(0.5).mul(0.07);
    m.colorNode = texture(t, uv()).rgb.mul(fibre.add(0.98));
    const sheet = new THREE.Mesh(page(side), m);
    g.add(sheet);
    // the block of pages under the top sheet
    const block = new THREE.Mesh(metricBox(W * 0.97, 0.005, D * 0.985, 0.001), new THREE.MeshStandardNodeMaterial({ roughness: 0.95 }));
    (block.material as THREE.MeshStandardNodeMaterial).colorNode = vec3(0.62, 0.55, 0.43).mul(noise(vec2(positionLocal.x.mul(0.5), positionLocal.y.mul(260))).g.mul(0.5).add(0.62));
    block.position.set((side * W) / 2, 0.0022, 0);
    g.add(block);
    await breathe();
  }
  const cover = new THREE.MeshStandardNodeMaterial();
  const grain = noise(uv().mul(14)).a;
  cover.colorNode = vec3(0.1, 0.045, 0.028).mul(grain.mul(0.7).add(0.55));
  cover.roughnessNode = grain.mul(0.3).add(0.5);
  const back = new THREE.Mesh(metricBox(W * 2.06, 0.0028, D * 1.045, 0.0012), cover);
  back.position.y = 0.0006;
  g.add(back);
  return shadowed(g);
}

function pageTexture(side: 1 | -1): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1484;
  const g = c.getContext('2d')!;
  const random = rng(side + 9);
  g.fillStyle = '#d9ccb0';
  g.fillRect(0, 0, c.width, c.height);
  const vignette = g.createLinearGradient(side > 0 ? 0 : c.width, 0, side > 0 ? 260 : c.width - 260, 0);
  vignette.addColorStop(0, 'rgba(80,55,25,0.5)');
  vignette.addColorStop(1, 'rgba(80,55,25,0)');
  g.fillStyle = vignette;
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = 'rgba(70,95,130,0.2)';
  g.lineWidth = 2;
  for (let y = 190; y < 1430; y += 58) {
    g.beginPath();
    g.moveTo(40, y);
    g.lineTo(c.width - 40, y + 1);
    g.stroke();
  }
  g.fillStyle = 'rgba(28,30,52,0.88)';
  const write = (lines: string[], x: number, y0: number, size = 46): void => {
    g.font = `${size}px "Bradley Hand", "Segoe Script", "Snell Roundhand", "Comic Sans MS", cursive`;
    lines.forEach((line, i) => {
      g.save();
      g.translate(x + random() * 10, y0 + i * 58 + random() * 5);
      g.rotate((random() - 0.5) * 0.012);
      g.fillText(line, 0, 0);
      g.restore();
    });
  };
  if (side < 0) {
    write(['December 25', '', 'It is snowing in there again.', 'I did not shake it.', '', 'Third floor, the window with', 'the lamp. Someone is awake.', '', 'There is a globe on their', 'desk too.', '', 'I looked closer and'], 90, 176);
  } else {
    // a pencil sketch of worlds inside worlds
    g.strokeStyle = 'rgba(45,42,48,0.75)';
    const globe = (x: number, y: number, r: number): void => {
      for (let k = 0; k < 3; k++) {
        g.lineWidth = Math.max(1, r * 0.012);
        g.beginPath();
        for (let a = 0; a < 6.5; a += 0.12) {
          const rr = r + (random() - 0.5) * r * 0.022;
          const px = x + Math.cos(a + k) * rr;
          const py = y + Math.sin(a + k) * rr;
          if (a === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.stroke();
      }
      g.beginPath();
      g.moveTo(x - r * 0.72, y + r * 0.72);
      g.lineTo(x - r * 0.95, y + r * 1.35);
      g.lineTo(x + r * 0.95, y + r * 1.35);
      g.lineTo(x + r * 0.72, y + r * 0.72);
      g.stroke();
      if (r > 14) globe(x + r * 0.12, y + r * 0.22, r * 0.42);
    };
    globe(500, 470, 270);
    g.lineWidth = 2;
    for (let i = 0; i < 26; i++) {
      g.beginPath();
      g.moveTo(330 + i * 13, 905 + random() * 14);
      g.lineTo(300 + i * 13, 960 + random() * 24);
      g.stroke();
    }
    write(['how many are there?', '', 'it does not stop'], 210, 1106);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The note the traveller left: a sheet torn from the notebook, with a small red umbrella drawn on it. */
export function leftNote(scope: AssetScope): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 860;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e4d9c0';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = 'rgba(28,30,58,0.92)';
  ['I’ve gone to see how', 'everyone else does', 'midnight.', 'Save me a chair.'].forEach((line, i) => {
    g.font = '62px "Bradley Hand", "Segoe Print", "Ink Free", "Noteworthy", "Comic Sans MS", cursive';
    g.fillText(line, 58 + (i % 2) * 6, 150 + i * 92 + (i === 3 ? 26 : 0));
  });
  g.lineCap = 'round';
  g.fillStyle = '#b3201a';
  g.beginPath();
  g.moveTo(330, 700);
  g.quadraticCurveTo(345, 575, 455, 560);
  g.quadraticCurveTo(570, 570, 585, 700);
  for (const x of [540, 497, 457, 415, 372]) g.quadraticCurveTo(x + 22, 668, x, 700);
  g.quadraticCurveTo(350, 668, 330, 700);
  g.fill();
  g.strokeStyle = 'rgba(28,30,58,0.92)';
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(457, 545);
  g.lineTo(457, 790);
  g.quadraticCurveTo(455, 822, 425, 815);
  g.stroke();
  const t = scope.own(new THREE.CanvasTexture(c));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, roughness: 0.92, sheen: 0.2 });
  m.colorNode = texture(t, uv()).rgb.mul(noise(uv().mul(vec2(5, 8))).g.sub(0.5).mul(0.07).add(0.98));
  const geo = new THREE.PlaneGeometry(0.1, 0.134, 14, 18).rotateX(-Math.PI / 2);
  const p = geo.attributes.position!;
  // it has been folded once, and one corner stands up
  for (let i = 0; i < p.count; i++) p.setY(i, 0.0012 + 0.004 * Math.exp(-(((p.getZ(i) + 0.004) / 0.012) ** 2)) + 0.009 * Math.max(0, p.getX(i) / 0.05 + p.getZ(i) / 0.067 - 1.1) ** 2);
  geo.computeVertexNormals();
  return shadowed(new THREE.Mesh(geo, m));
}

/** A sharpened pencil, lying down along x. */
export function pencil(): THREE.Group {
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalNodeMaterial({ color: 0x7c1f16, roughness: 0.35, clearcoat: 0.6 });
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0036, 0.0036, 0.14, 6), paint);
  const cone = new THREE.MeshStandardNodeMaterial({ roughness: 0.8 });
  cone.colorNode = mix(vec3(0.03), vec3(0.62, 0.42, 0.24), smoothstep(0.0072, 0.0064, positionLocal.y));
  const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.0003, 0.0036, 0.018, 24, 8), cone);
  tip.position.y = 0.079;
  const metal = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.012, 20), new THREE.MeshStandardNodeMaterial({ color: 0xb8a070, metalness: 1, roughness: 0.35 }));
  metal.position.y = -0.075;
  g.add(rod, tip, metal);
  g.rotation.z = Math.PI / 2;
  const wrap = new THREE.Group();
  wrap.add(g);
  g.position.y = 0.0036;
  return shadowed(wrap);
}

/** Heavy linen curtain hanging in folds; sways a little. */
export function curtain(width: number, height: number, seed: number, time: N, colour: THREE.ColorRepresentation, sway: N = float(0.012)): THREE.Mesh {
  const g = new THREE.PlaneGeometry(width, height, 110, 24);
  const p = g.attributes.position!;
  const random = rng(seed);
  const phases = Array.from({ length: 5 }, () => random() * 6);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / width + 0.5;
    const y = p.getY(i) / height + 0.5; // 1 at the rod
    const open = lerp(1, 0.6, y);
    const fold =
      Math.sin(x * 44 + phases[0]!) * 0.02 * open + Math.sin(x * 71 + phases[1]! + y * 1.5) * 0.009 + Math.sin(x * 17 + phases[2]! - y * 1.2) * 0.013 * (1.2 - y);
    p.setZ(i, fold);
    p.setX(i, p.getX(i) + Math.sin(x * 44 + phases[3]!) * 0.006);
  }
  g.computeVertexNormals();
  const st = g.attributes.uv!;
  for (let i = 0; i < st.count; i++) st.setXY(i, st.getX(i) * width * 1.6, st.getY(i) * height);
  const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, sheen: 0.5, sheenRoughness: 0.7 });
  const weave = sin(uv().x.mul(2400)).mul(sin(uv().y.mul(2400))).mul(0.06);
  const c = new THREE.Color(colour);
  m.colorNode = vec3(c.r, c.g, c.b).mul(noise(uv().mul(1.3)).r.mul(0.35).add(0.8).add(weave));
  m.roughness = 0.95;
  const free = float(1).sub(positionLocal.y.div(height).add(0.5));
  m.positionNode = positionLocal.add(vec3(0, 0, sin(time.mul(0.7).add(positionLocal.x.mul(6))).mul(free.mul(free)).mul(sway)));
  return shadowed(new THREE.Mesh(g, m));
}

/** Dust caught in lamp light. Positions are worked out in the shader, so it costs almost nothing. */
export function dust(count: number, box: THREE.Vector3, centre: THREE.Vector3, light: (p: N) => N, time: N): THREE.Sprite {
  const m = new THREE.SpriteNodeMaterial(GLOW);
  const i = instanceIndex;
  const seed = vec3(hash(i), hash(i.add(1931)), hash(i.add(7717)));
  const drift = vec3(sin(time.mul(0.11).add(seed.y.mul(40))).mul(0.05), time.mul(0.0035).mul(seed.x.add(0.4)), sin(time.mul(0.09).add(seed.x.mul(50))).mul(0.05));
  const p = fract(seed.add(drift)).sub(0.5).mul(vec3(box.x, box.y, box.z)).add(vec3(centre.x, centre.y, centre.z));
  m.positionNode = p;
  m.scaleNode = vec2(hash(i.add(99)).mul(0.0007).add(0.0004));
  m.colorNode = Fn(() => {
    const twinkle = sin(time.mul(seed.z.mul(1.4).add(0.4)).add(seed.x.mul(60))).mul(0.5).add(0.6);
    return vec4(light(p).mul(twinkle).mul(smoothstep(1, 0.2, length(uv().sub(0.5)).mul(2))), 1);
  })();
  const s = new THREE.Sprite(m);
  s.count = count;
  s.frustumCulled = false;
  s.renderOrder = 9;
  return s;
}

/** Plastered wall with stains, for large flat interior surfaces. */
export function plaster(set: TextureSet, tint: THREE.ColorRepresentation): THREE.MeshPhysicalNodeMaterial {
  const m = pbr(set, { size: 1.6, tint, roughness: 1, normal: 0.5 });
  const cloudy = noise(positionWorld.xy.add(positionWorld.zz).mul(0.23)).r;
  m.colorNode = (m.colorNode as N).mul(cloudy.mul(0.5).add(0.72));
  return m;
}

export const upness = (): N => smoothstep(0.55, 0.85, normalWorld.y);
