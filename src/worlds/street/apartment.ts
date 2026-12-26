import * as THREE from 'three/webgpu';
import type { Pose } from '../../core/math';
import { type AssetScope, pbr } from '../../materials/assets';
import { noise } from '../../materials/noise';
import { type N, float, mix, positionLocal, smoothstep, uv, vec2, vec3, abs } from '../../core/tsl';
import { curtain, deskTop, metricBox, metricUv, mug, notebook, shadowed } from '../room/props';
import type { WorldContext } from '../types';
import { furnish } from '../newyork/home';
import { HERO } from './buildings';
import { STREET } from './space';

/** The room behind the open window: x runs away from the street (negative), origin on the floor under the window. */
export const ROOM = { depth: 4.7, half: 2.45, height: 2.85, deskX: -3.35, deskTop: 0.75, wall: 0.3 };

export const roomOrigin = (): THREE.Vector3 => new THREE.Vector3(-STREET.front - ROOM.wall, HERO.floor, HERO.z);
/** where the globe stands, in street metres */
export const roomGlobe = (): THREE.Vector3 => roomOrigin().add(new THREE.Vector3(ROOM.deskX, ROOM.deskTop, 0.05));

const SILL = 0.62;

/** Can someone in the room see any of the street? From outside the answer is always yes. */
export function windowInView(p: Pose): boolean {
  const at = p.pos.clone().sub(roomOrigin());
  // closer to the wall than this, the opening can fill the view from any angle
  if (at.x > -0.6 || at.x < -ROOM.depth || Math.abs(at.z) > ROOM.half || at.y < 0 || at.y > ROOM.height) return true;
  const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(p.quat);
  // half the diagonal of a wide picture, with room for tall ones, which get a wider lens
  const half = Math.atan(Math.tan((Math.min(p.fov, 110) * Math.PI) / 360) * 2.3) + 0.12;
  for (const y of [0, 0.5, 1])
    for (const z of [-0.5, 0, 0.5]) {
      const to = new THREE.Vector3(ROOM.wall, SILL + y * HERO.h, z * HERO.w).sub(at);
      if (ahead.angleTo(to) < half) return true;
    }
  return false;
}

/**
 * Someone's room at midnight: lamp on, book open, window up despite the snow, and a globe on the desk.
 * Real geometry, because the camera flies through it.
 */
export async function apartment(ctx: WorldContext, scope: AssetScope, time: N, year: number): Promise<{ group: THREE.Group; lamp: THREE.PointLight; blow: { value: number } }> {
  const g = new THREE.Group();
  g.position.copy(roomOrigin());
  const [wood, plasterSet, boards, books, chair, clock] = await Promise.all([
    scope.textures('wood_table_worn'),
    scope.textures('painted_plaster_wall'),
    scope.textures('wood_floor_worn'),
    scope.model('book_encyclopedia_set_01'),
    scope.model('modern_arm_chair_01'),
    scope.model('mantel_clock_01'),
  ]);
  await ctx.breathe();

  // walls with faded striped paper above a painted dado
  const wall = pbr(plasterSet, { size: 1.8, normal: 0.35 });
  const st = uv();
  const stripe = smoothstep(0.42, 0.5, abs(st.x.mul(5.5).fract().sub(0.5)));
  const paper = mix(vec3(0.25, 0.3, 0.25), vec3(0.32, 0.35, 0.27), stripe).mul(noise(st.mul(0.35)).r.mul(0.5).add(0.72));
  const dado = smoothstep(0.92, 0.9, st.y);
  const rail = smoothstep(0.035, 0.03, abs(st.y.sub(0.93)));
  wall.colorNode = mix(mix(paper, vec3(0.4, 0.35, 0.27), dado), vec3(0.24, 0.15, 0.09), rail);
  wall.side = THREE.DoubleSide;
  const { depth: D, half: Z, height: H } = ROOM;
  const plane = (w: number, h: number, pos: [number, number, number], ry: number): void => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wall);
    const t = m.geometry.attributes.uv!;
    for (let i = 0; i < t.count; i++) t.setXY(i, t.getX(i) * w, t.getY(i) * h + pos[1] - h / 2);
    m.position.set(...pos);
    m.rotation.y = ry;
    m.receiveShadow = true;
    g.add(m);
  };
  plane(Z * 2, H, [-D, H / 2, 0], Math.PI / 2);
  plane(D, H, [-D / 2, H / 2, -Z], 0);
  plane(D, H, [-D / 2, H / 2, Z], Math.PI);
  // the street wall, around the opening
  const sill = SILL;
  const w = HERO.w / 2;
  plane(Z - w, H, [0, H / 2, (Z + w) / 2], -Math.PI / 2);
  plane(Z - w, H, [0, H / 2, -(Z + w) / 2], -Math.PI / 2);
  plane(HERO.w, sill, [0, sill / 2, 0], -Math.PI / 2);
  plane(HERO.w, H - sill - HERO.h, [0, (H + sill + HERO.h) / 2, 0], -Math.PI / 2);
  const floor = new THREE.Mesh(metricUv(new THREE.PlaneGeometry(D, Z * 2).rotateX(-Math.PI / 2) as THREE.BufferGeometry), pbr(boards, { size: 1.5, tint: 0x9b7a5c, roughness: 0.85, coat: 0.15 }));
  floor.position.x = -D / 2;
  floor.receiveShadow = true;
  const ceiling = new THREE.Mesh(metricUv(new THREE.PlaneGeometry(D, Z * 2).rotateX(Math.PI / 2) as THREE.BufferGeometry), pbr(plasterSet, { size: 2, tint: 0xbdb3a2 }));
  ceiling.position.set(-D / 2, H, 0);
  g.add(floor, ceiling);

  await ctx.breathe();
  // white-painted window casing, sash pushed up
  const paint = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.45 });
  paint.colorNode = vec3(0.56, 0.53, 0.46).mul(noise(positionLocal.zy.mul(0.9)).r.mul(0.4).add(0.75));
  const bar = (sx: number, sy: number, sz: number, x: number, y: number, z: number): void => {
    const m = new THREE.Mesh(metricBox(sx, sy, sz, 0.006), paint);
    m.position.set(x, y, z);
    g.add(shadowed(m));
  };
  bar(0.05, HERO.h + 0.24, 0.12, -0.02, sill + HERO.h / 2, -w - 0.06);
  bar(0.05, HERO.h + 0.24, 0.12, -0.02, sill + HERO.h / 2, w + 0.06);
  await ctx.breathe();
  bar(0.05, 0.13, HERO.w + 0.24, -0.02, sill + HERO.h + 0.065, 0);
  bar(0.22, 0.04, HERO.w + 0.34, -0.06, sill - 0.02, 0);
  bar(0.05, 0.06, HERO.w, 0.14, sill + HERO.h - 0.16, 0);
  for (const z of [-w + 0.03, w - 0.03]) bar(0.05, HERO.h, 0.05, 0.14, sill + HERO.h / 2, z);

  await ctx.breathe();
  // curtains sucked in and out by the wind
  const blow = { value: 1 };
  for (const [side, seed] of [[-1, 12], [1, 21]] as const) {
    const c = curtain(0.62, 2.28, seed, time.mul(1.7), 0xa89a80, float(0.13));
    c.rotation.y = Math.PI / 2;
    c.position.set(-0.13, 1.52, side * (w + 0.22));
    g.add(c);
    await ctx.breathe();
  }

  // desk against the far part of the room, facing the window
  const desk = new THREE.Group();
  const top = deskTop(wood, 1.5, 0.78);
  desk.add(top);
  const leg = pbr(wood, { size: 0.5, tint: 0x6f5846 });
  for (const x of [-0.68, 0.68]) for (const z of [-0.32, 0.32]) {
    const m = new THREE.Mesh(metricBox(0.06, 0.72, 0.06, 0.004), leg);
    m.position.set(x, -0.036 - 0.355, z);
    desk.add(shadowed(m));
  }
  const apron = new THREE.Mesh(metricBox(1.36, 0.1, 0.03), leg);
  apron.position.set(0, -0.09, 0.32);
  desk.add(shadowed(apron));
  desk.rotation.y = Math.PI / 2;
  desk.position.set(ROOM.deskX - 0.05, ROOM.deskTop, 0);
  g.add(desk);

  await ctx.breathe();
  // table lamp: turned wood, linen shade
  const lampAt = new THREE.Vector3(ROOM.deskX - 0.2, ROOM.deskTop, -0.42);
  const shade = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, roughness: 1 });
  shade.colorNode = vec3(0.75, 0.62, 0.45);
  const weave = noise(uv().mul(vec2(5, 1.4))).g.mul(0.3).add(0.8);
  shade.emissiveNode = vec3(1, 0.5, 0.2).mul(smoothstep(-0.13, 0.06, positionLocal.y).mul(smoothstep(0.14, 0.0, positionLocal.y)).mul(1.5).add(0.75)).mul(weave);
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.145, 0.2, 48, 6, true), shade);
  cone.position.copy(lampAt).add(new THREE.Vector3(0, 0.42, 0));
  const turned = new THREE.LatheGeometry(new THREE.SplineCurve([[0.0, 0.32], [0.012, 0.32], [0.013, 0.24], [0.03, 0.2], [0.042, 0.14], [0.03, 0.08], [0.02, 0.055], [0.065, 0.03], [0.072, 0.0]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(48), 40);
  const foot = new THREE.Mesh(turned, pbr(wood, { size: 0.3, tint: 0x8a5a3a, roughness: 0.6, coat: 0.5 }));
  foot.position.copy(lampAt);
  g.add(cone, shadowed(foot));
  const lamp = new THREE.PointLight(new THREE.Color(1, 0.6, 0.3), 2.1, 9, 2);
  lamp.position.copy(cone.position).add(new THREE.Vector3(0.0, -0.02, 0));
  lamp.castShadow = true;
  lamp.shadow.mapSize.setScalar(512);
  lamp.shadow.camera.near = 0.05;
  lamp.shadow.camera.far = 6;
  lamp.shadow.bias = -0.002;
  lamp.shadow.radius = 4;
  // nothing in here moves, so the shadow is drawn once
  lamp.shadow.autoUpdate = false;
  lamp.shadow.needsUpdate = true;
  g.add(lamp);

  await ctx.breathe();
  // what this person was doing
  const cup = mug();
  cup.position.set(ROOM.deskX + 0.12, ROOM.deskTop, 0.42);
  cup.rotation.y = 2;
  await ctx.breathe();
  const pad = await notebook(scope);
  await ctx.breathe();
  pad.position.set(ROOM.deskX + 0.16, ROOM.deskTop, -0.32);
  pad.rotation.y = Math.PI / 2 - 0.2;
  pad.scale.setScalar(0.86);
  g.add(cup, pad);
  const row = new THREE.Group();
  [...books.children].slice(4, 15).forEach((b) => row.add(b));
  shadowed(row);
  row.position.set(ROOM.deskX - 0.22, ROOM.deskTop, 0.56);
  row.rotation.y = Math.PI / 2;
  clock.position.set(ROOM.deskX - 0.24, ROOM.deskTop, -0.08);
  clock.rotation.y = Math.PI / 2;
  clock.scale.setScalar(0.6);
  shadowed(clock);
  chair.position.set(-2.75, 0, 1.62);
  chair.rotation.y = 2.35;
  shadowed(chair);
  g.add(row, chair);

  await ctx.breathe();
  // a framed print and a rug
  const frame = new THREE.Mesh(metricBox(0.03, 0.62, 0.82, 0.005), pbr(wood, { size: 0.4, tint: 0x5a4030, coat: 0.3 }));
  frame.position.set(-D + 0.03, 1.72, 0.12);
  const art = new THREE.MeshStandardNodeMaterial({ roughness: 0.6 });
  const q = uv();
  const waves = smoothstep(0.02, 0, abs(q.y.sub(0.42).sub(noise(vec2(q.x.mul(0.5), q.y.mul(0.8))).r.sub(0.5).mul(0.5))));
  art.colorNode = mix(mix(vec3(0.05, 0.13, 0.16), vec3(0.2, 0.36, 0.36), q.y.add(noise(q.mul(0.6)).g.sub(0.5).mul(0.4))), vec3(0.7, 0.68, 0.55), waves);
  const print = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.52), art);
  print.rotation.y = Math.PI / 2;
  print.position.set(-D + 0.047, 1.72, 0.12);
  const rug = new THREE.MeshPhysicalNodeMaterial({ roughness: 1, sheen: 0.4 });
  const r = uv();
  const border = smoothstep(0.44, 0.45, abs(r.x.sub(0.5))).max(smoothstep(0.42, 0.435, abs(r.y.sub(0.5))));
  const diamonds = smoothstep(0.28, 0.32, abs(r.x.mul(7).fract().sub(0.5)).add(abs(r.y.mul(4).fract().sub(0.5))).mul(0.8));
  rug.colorNode = mix(mix(vec3(0.26, 0.05, 0.035), vec3(0.09, 0.06, 0.06), diamonds), vec3(0.42, 0.33, 0.2), border).mul(noise(r.mul(8)).g.mul(0.7).add(0.55));
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.5).rotateX(-Math.PI / 2), rug);
  mat.position.set(-1.7, 0.008, -0.1);
  mat.receiveShadow = true;
  g.add(shadowed(frame), print, mat);
  await ctx.breathe();
  g.add(await furnish(scope, wood, ROOM, time, year));

  g.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardNodeMaterial | undefined;
    if (m) m.envMapIntensity = 1;
  });
  return { group: g, lamp, blow };
}
