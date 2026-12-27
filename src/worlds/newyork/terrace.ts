import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { abs, float, mix, normalView, positionLocal, smoothstep, texture, uv, vec3 } from '../../core/tsl';
import type { AssetScope } from '../../materials/assets';
import { noise } from '../../materials/noise';
import { deskTop, metricBox, shadowed } from '../room/props';
import type { WorldContext } from '../types';
import type { SquareSpace } from './space';
import { frontAt, GLOBE, ROOF, TABLE } from './plan';

/**
 * A bar on a roof over the square: deck, glass railing, a table with a candle and two glasses, bulbs
 * on a frame of steel. The globe stands on the table and the whole square glows behind it.
 */
export async function terrace(ctx: WorldContext, scope: AssetScope, space: SquareSpace): Promise<{ group: THREE.Group; lamp: THREE.PointLight }> {
  const g = new THREE.Group();
  const { time } = space;
  const [wood, boards] = await Promise.all([scope.textures('wood_table_worn'), scope.textures('wood_floor_worn')]);
  await ctx.breathe();
  const Y = ROOF.y;
  const [z1, z0] = [ROOF.z1 - 0.4, ROOF.z0 + 0.2];
  const edge = (z: number): number => -(frontAt(z) + 0.35);
  const back = edge(z1) - ROOF.depth + 1;
  const mid = (z0 + z1) / 2;

  // wet boards that catch the light of the square
  const at0 = new THREE.PlaneGeometry(ROOF.depth, z1 - z0, 6, 10).rotateX(-Math.PI / 2).translate((edge(mid) + back) / 2 - 0.2, Y + 0.03, mid);
  const plank = texture(boards.map, space.flat.xz.div(1.7)).rgb;
  const damp = smoothstep(0.4, 0.62, noise(space.flat.xz.mul(0.11)).r);
  const deckMaterial = space.finish(new THREE.MeshStandardNodeMaterial(), { albedo: plank.mul(vec3(0.42, 0.42, 0.4)).mul(damp.mul(-0.35).add(1)), rough: mix(float(0.5), float(0.12), damp), reflectivity: float(0.06) });
  const deck = new THREE.Mesh(at0, deckMaterial);
  deck.receiveShadow = true;
  g.add(deck);

  const steel = new THREE.MeshStandardNodeMaterial({ color: 0x54585c, roughness: 0.45, metalness: 0.5 });
  const chrome = new THREE.MeshStandardNodeMaterial({ color: 0xb9bec4, roughness: 0.18, metalness: 1 });
  const snow = new THREE.MeshStandardNodeMaterial({ color: 0xb8c2cf, roughness: 0.9 });
  const pane = new THREE.MeshStandardNodeMaterial({ color: 0x0e1418, roughness: 0.04, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  pane.opacityNode = mix(float(0.1), float(0.3), smoothstep(0.55, 0.8, noise(uv().mul(0.9)).r).mul(smoothstep(0.4, 0, uv().y)));
  const bar = (m: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, r: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 8), m);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    g.add(mesh);
    return mesh;
  };
  /** glass railing between two points of the plan */
  const railing = (a: readonly [number, number], b: readonly [number, number]): void => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(long, 1.02), pane);
    glass.position.set((a[0] + b[0]) / 2, Y + 0.56, (a[1] + b[1]) / 2);
    glass.rotation.y = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    glass.renderOrder = 4;
    g.add(glass);
    bar(chrome, new THREE.Vector3(a[0], Y + 1.1, a[1]), new THREE.Vector3(b[0], Y + 1.1, b[1]), 0.022);
    const n = Math.round(long / 1.6);
    for (let i = 0; i <= n; i++) {
      const [x, z] = [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n];
      bar(chrome, new THREE.Vector3(x, Y, z), new THREE.Vector3(x, Y + 1.08, z), 0.014);
    }
    const lying = new THREE.Mesh(new THREE.BoxGeometry(long, 0.05, 0.14), snow);
    lying.position.set((a[0] + b[0]) / 2, Y + 0.05, (a[1] + b[1]) / 2);
    lying.rotation.y = glass.rotation.y;
    g.add(lying);
  };
  railing([edge(z0), z0], [edge(z1), z1]);
  await ctx.breathe();
  // on the way in there is a gap for you
  railing([back, z1], [edge(z1) - 7, z1]);
  railing([edge(z0), z0], [back, z0]);
  await ctx.breathe();

  // table
  const table = new THREE.Group();
  const turn = Math.atan2(GLOBE.x, GLOBE.z + 212); // across your line of sight to the tower
  table.position.set(GLOBE.x + 0.08, Y + TABLE.y, GLOBE.z);
  table.rotation.y = turn;
  table.add(deskTop(wood, TABLE.w, TABLE.d));
  for (const x of [-0.72, 0.72]) for (const z of [-0.3, 0.3]) {
    const leg = new THREE.Mesh(metricBox(0.04, TABLE.y - 0.03, 0.04, 0.004), steel);
    leg.position.set(x, -TABLE.y / 2 - 0.015, z);
    table.add(leg);
  }
  // two glasses, half drunk, at the far end
  const crystal = new THREE.MeshStandardNodeMaterial({ color: 0x1a2024, roughness: 0.04, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  // clear in the middle, bright at the rim
  crystal.opacityNode = mix(float(0.05), float(0.75), abs(normalView.z).oneMinus().pow(2.5));
  crystal.emissiveNode = vec3(0.5, 0.42, 0.34).mul(abs(normalView.z).oneMinus().pow(3));
  const wine = new THREE.MeshStandardNodeMaterial({ color: 0xd59a32, roughness: 0.1, transparent: true, opacity: 0.6 });
  wine.emissiveNode = vec3(0.42, 0.22, 0.05).mul(0.5);
  const lathe = (p: readonly (readonly [number, number])[], seg = 28): THREE.LatheGeometry => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), seg);
  for (const [x, z] of [[-0.27, -0.3], [-0.36, -0.22]] as const) {
    const cup = new THREE.Mesh(lathe([[0.032, 0], [0.03, 0.003], [0.004, 0.008], [0.004, 0.08], [0.018, 0.1], [0.026, 0.14], [0.025, 0.215]]), crystal);
    const drink = new THREE.Mesh(lathe([[0, 0.092], [0.016, 0.1], [0.0245, 0.14], [0.0245, 0.165], [0, 0.165]]), wine);
    cup.position.set(x, 0, z);
    drink.position.copy(cup.position);
    table.add(drink, cup);
  }
  // the candle that lights the table
  const wax = new THREE.MeshStandardNodeMaterial({ color: 0xe9ddc4, roughness: 0.6 });
  wax.emissiveNode = vec3(1, 0.42, 0.12).mul(smoothstep(0.01, 0.075, positionLocal.y)).mul(0.9);
  const candle = new THREE.Mesh(lathe([[0, 0.075], [0.028, 0.075], [0.031, 0.07], [0.031, 0]]), wax);
  const jar = new THREE.Mesh(lathe([[0.042, 0.13], [0.045, 0.06], [0.042, 0], [0, 0]]), crystal);
  const flame = new THREE.MeshBasicNodeMaterial();
  flame.colorNode = mix(vec3(9, 3.6, 0.9), vec3(12, 8, 3.4), smoothstep(0.03, 0, positionLocal.y));
  flame.positionNode = positionLocal.add(vec3(noise(vec3(time.mul(0.21), 0.3, 0).xy).r.sub(0.5).mul(positionLocal.y).mul(0.5), 0, 0));
  const fire = new THREE.Mesh(lathe([[0, 0], [0.006, 0.006], [0.0065, 0.014], [0.003, 0.028], [0, 0.036]], 12), flame);
  const at = new THREE.Vector3(-0.19, 0, -0.13);
  candle.position.copy(at);
  jar.position.copy(at);
  fire.position.copy(at).add(new THREE.Vector3(0, 0.08, 0));
  table.add(shadowed(candle), jar, fire);
  g.add(table);
  await ctx.breathe();

  // chairs pushed back, one with a blanket, and snow on whatever nobody sits on
  const cloth = new THREE.MeshPhysicalNodeMaterial({ color: 0x6d1a1c, roughness: 1, sheen: 0.4 });
  for (const [x, z, r, blanket] of [[-1.45, -0.7, 0.9, true], [-1.5, 0.9, 1.9, false], [1.55, 0.5, -1.7, false]] as const) {
    const chair = new THREE.Group();
    const part = (m: THREE.Material, w: number, h: number, d: number, X: number, y: number, Z: number): void => {
      const mesh = new THREE.Mesh(metricBox(w, h, d, 0.008), m);
      mesh.position.set(X, y, Z);
      chair.add(shadowed(mesh));
    };
    part(steel, 0.46, 0.03, 0.44, 0, 0.45, 0);
    part(steel, 0.46, 0.34, 0.025, 0, 0.72, -0.22);
    for (const a of [-0.21, 0.21]) for (const b of [-0.2, 0.2]) part(steel, 0.024, 0.45, 0.024, a, 0.22, b);
    part(blanket ? cloth : snow, 0.42, blanket ? 0.05 : 0.03, 0.4, 0, 0.485, 0);
    chair.position.set(GLOBE.x + x, Y + 0.02, GLOBE.z + z);
    chair.rotation.y = r;
    g.add(chair);
  }
  await ctx.breathe();
  // a frame of steel over the table with strings of bulbs
  const [L, F, B] = [GLOBE.x - 5.4, -148.2, -166.6];
  for (const [x, z] of [[L, F], [L, B], [edge(B) - 0.3, B], [L, (F + B) / 2]] as const) bar(steel, new THREE.Vector3(x, Y, z), new THREE.Vector3(x, Y + 3.1, z), 0.045);
  bar(steel, new THREE.Vector3(L, Y + 3.1, F), new THREE.Vector3(L, Y + 3.1, B), 0.04);
  bar(steel, new THREE.Vector3(L, Y + 3.1, B), new THREE.Vector3(edge(B) - 0.3, Y + 3.1, B), 0.04);
  const bulbs: THREE.Matrix4[] = [];
  const cable: THREE.Vector3[] = [];
  const line = (a: THREE.Vector3, b: THREE.Vector3): void => {
    for (let i = 0; i <= 16; i++) {
      const p = a.clone().lerp(b, i / 16);
      p.y -= Math.sin((i / 16) * Math.PI) * 0.5;
      if (i && i < 16) bulbs.push(new THREE.Matrix4().setPosition(p.x, p.y - 0.06, p.z));
      if (i) cable.push(a.clone().lerp(b, (i - 1) / 16).setY(a.y + ((b.y - a.y) * (i - 1)) / 16 - Math.sin(((i - 1) / 16) * Math.PI) * 0.5), p);
    }
  };
  for (const z of [-157.5, -161, B]) line(new THREE.Vector3(L, Y + 3.05, z), new THREE.Vector3(edge(z) - 0.3, Y + (z === B ? 3.05 : 2.6), z));
  line(new THREE.Vector3(L, Y + 3.05, F), new THREE.Vector3(L, Y + 3.05, B));
  for (const z of [-157.5, -161]) bar(steel, new THREE.Vector3(edge(z) - 0.3, Y, z), new THREE.Vector3(edge(z) - 0.3, Y + 2.65, z), 0.02);
  const bulb = new THREE.MeshBasicNodeMaterial();
  bulb.colorNode = vec3(4.6, 2.5, 1.05);
  const lights = new THREE.InstancedMesh(new THREE.SphereGeometry(0.032, 10, 8), bulb, bulbs.length);
  bulbs.forEach((m, i) => lights.setMatrixAt(i, m));
  g.add(lights, new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(cable), new THREE.LineBasicNodeMaterial({ color: 0x050505 })));
  await ctx.breathe();
  // firs in tubs along the back, with a little snow
  const random = rng(12);
  const needles = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, side: THREE.DoubleSide });
  needles.colorNode = mix(vec3(0.012, 0.035, 0.018), vec3(0.4, 0.46, 0.52), smoothstep(0.62, 0.8, noise(positionLocal.xz.mul(1.3).add(positionLocal.y)).g));
  for (let i = 0; i < 6; i++) {
    const [x, z] = [L - 0.9 + random() * 0.3, F - 1 - i * 3.1];
    const tub = new THREE.Mesh(metricBox(0.55, 0.5, 0.55, 0.01), steel);
    tub.position.set(x, Y + 0.25, z);
    g.add(tub);
    for (let k = 0; k < 4; k++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.5 - k * 0.11, 0.62, 13, 3, true), needles);
      const p = cone.geometry.attributes.position!;
      for (let v = 0; v < p.count; v++) p.setXYZ(v, p.getX(v) * (0.75 + random() * 0.5), p.getY(v) + (random() - 0.5) * 0.1, p.getZ(v) * (0.75 + random() * 0.5));
      cone.geometry.computeVertexNormals();
      cone.position.set(x, Y + 0.72 + k * 0.34, z);
      g.add(cone);
    }
  }
  const lamp = new THREE.PointLight(new THREE.Color(1, 0.62, 0.34), 2.6, 12, 2);
  lamp.position.copy(at).add(new THREE.Vector3(0, 0.62, 0.35)).applyEuler(table.rotation).add(table.position);
  lamp.castShadow = true;
  lamp.shadow.mapSize.setScalar(512);
  lamp.shadow.camera.near = 0.05;
  lamp.shadow.camera.far = 5;
  lamp.shadow.bias = -0.002;
  lamp.shadow.radius = 4;
  lamp.shadow.autoUpdate = false;
  lamp.shadow.needsUpdate = true;
  g.add(lamp);
  return { group: g, lamp };
}
