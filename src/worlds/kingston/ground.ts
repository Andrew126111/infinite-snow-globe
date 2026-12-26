import * as THREE from 'three/webgpu';
import type { AssetScope } from '../../materials/assets';
import { noise } from '../../materials/noise';
import {
  type N, abs, attribute, float, floor, fract, fwidth, hash, length, max, min, mix, normalMap, normalize, pow, smoothstep, sin, step, texture, vec2, vec3, vec4,
} from '../../core/tsl';
import { AVENUE, groundAt, LAKE, terrain, UNION } from './plan';
import type { CampusSpace } from './space';

/** Values from a to b with the wanted spacing. */
const steps = (a: number, b: number, gap: number): number[] => Array.from({ length: Math.round((b - a) / gap) }, (_, i) => a + i * gap);
/** Rows across the street: fine where you walk, coarse on the lawns behind the halls. */
const ROWS = [...steps(-200, -72, 4), ...steps(-72, -14, 1.6), ...steps(-14, -2, 0.6), ...steps(-2, 26, 0.33), ...steps(26, 38, 0.6), ...steps(38, 72, 1.7), ...steps(72, 121, 5)];
const FROM = -350;
/** where the detailed street ends, at King Street */
const END = -590;
const TO = 100;
/** The part that is there while you look in from outside. */
const CORE = 50;

/** Snow, paving and road of the whole campus, cut in strips so what is behind you is not drawn. */
export async function buildGround(scope: AssetScope, space: CampusSpace, breathe: () => Promise<void>): Promise<{ core: THREE.Group; far: THREE.Group; reach: { o: THREE.Object3D; from: number }[] }> {
  const [asphalt, snow] = await Promise.all([scope.textures('asphalt_02'), scope.textures('snow_02')]);
  const material = groundMaterial(space, asphalt, snow);
  const core = new THREE.Group();
  const far = new THREE.Group();
  const reach: { o: THREE.Object3D; from: number }[] = [];
  const strip = async (x0: number, x1: number, gap: number, rows: readonly number[]): Promise<THREE.Mesh> => {
    const xs = [...steps(x0, x1, gap), x1];
    const n = xs.length * rows.length;
    const pos = new Float32Array(n * 3);
    const nor = new Float32Array(n * 3);
    const st = new Float32Array(n * 2);
    const kind = new Float32Array(n * 2);
    const idx = new Uint32Array((xs.length - 1) * (rows.length - 1) * 6);
    const g = { y: 0, road: 0, walk: 0 };
    let k = 0;
    for (let i = 0; i < xs.length; i++) {
      for (let j = 0; j < rows.length; j++) {
        const v = i * rows.length + j;
        const [x, z] = [xs[i]!, rows[j]!];
        const e = 0.18;
        const dx = groundAt(x + e, z, g).y - groundAt(x - e, z, g).y;
        const dz = groundAt(x, z + e, g).y - groundAt(x, z - e, g).y;
        groundAt(x, z, g);
        const l = Math.hypot(dx, 2 * e, dz);
        pos.set([x, g.y, z], v * 3);
        nor.set([-dx / l, (2 * e) / l, -dz / l], v * 3);
        st.set([x, -z], v * 2);
        kind.set([g.road, g.walk], v * 2);
        if (i < xs.length - 1 && j < rows.length - 1) {
          const b = v + rows.length;
          idx.set([v, v + 1, b + 1, v, b + 1, b], k);
          k += 6;
        }
      }
      if (i % 6 === 5) await breathe();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(st, 2));
    geo.setAttribute('kind', new THREE.BufferAttribute(kind, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = true;
    mesh.renderOrder = 1; // the dearest pixels of the picture, so after whatever stands in front of them
    // its nearest point to the middle of the globe; the ground reaches 8 m further out than houses do
    const away = (a: number, b: number): number => (a > 0 ? a : b < 0 ? -b : 0);
    reach.push({ o: mesh, from: Math.hypot(away(x0, x1), away(rows[0]!, rows[rows.length - 1]!)) - 8 });
    return mesh;
  };
  const inside = ROWS.filter((z) => Math.abs(z) < CORE + 2);
  const before = ROWS.filter((z) => z <= inside[0]!);
  const after = ROWS.filter((z) => z >= inside[inside.length - 1]!);
  core.add(await strip(-CORE, CORE, 0.5, inside));
  far.add(await strip(-CORE, CORE, 1.25, before), await strip(-CORE, CORE, 1.25, after), await strip(CORE, TO, 1.5, ROWS));
  for (let x = -CORE; x > FROM; x -= 60) far.add(await strip(x - 60, x, 0.6, ROWS));

  const south = ROWS.filter((z, i) => (Math.abs(z - 12) < 14 ? i % 2 === 0 : Math.abs(z) < 122 && i % 2 === 0));
  for (let x = FROM; x > END; x -= 80) far.add(await strip(x - 80, x, 1.6, south));

  // the town beyond, down to the water: a coarse sheet a little lower than the detailed one
  const sheet = new THREE.PlaneGeometry(1300, 1000, 60, 24).rotateX(-Math.PI / 2);
  sheet.translate(-270, 0, 0);
  const p = sheet.attributes.position!;
  for (let i = 0; i < p.count; i++) p.setY(i, Math.abs(p.getX(i) - LAKE.shore) < 30 || p.getX(i) < LAKE.shore ? LAKE.y - 1.4 : terrain(p.getX(i)) + (p.getX(i) > END - 15 && p.getX(i) < TO + 20 && Math.abs(p.getZ(i)) < 220 ? -0.9 : 0.12));
  sheet.computeVertexNormals();
  sheet.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(p.count * 2), 2));
  far.add(new THREE.Mesh(sheet, material), lake(space));
  for (const o of far.children) o.renderOrder = 1;
  return { core, far, reach };
}

function groundMaterial(space: CampusSpace, asphalt: { map: THREE.Texture; normal: THREE.Texture }, snow: { map: THREE.Texture; normal: THREE.Texture }): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial();
  const p = space.flat;
  const kind = attribute('kind', 'vec2');
  const st = p.xz;
  const road = smoothstep(0.35, 0.65, kind.x);
  const walk = smoothstep(0.3, 0.8, kind.y);
  const lane = p.z.sub(AVENUE.z).toVar();
  const south = smoothstep(UNION.x + 6, UNION.x + 5.8, p.x).mul(smoothstep(UNION.half + 14, UNION.half + 13.8, abs(lane))); // the paved part of the avenue

  // small concrete setts in a running bond, grey, red and brown mixed
  const small = fwidth(st.x).add(fwidth(st.y)).toVar();
  const sett = vec2(p.x.mul(8.4), p.z.mul(4.3)).toVar();
  const cell = vec2(sett.x, sett.y.add(floor(sett.x).mul(0.5))).toVar();
  const id = floor(cell.x).mul(37).add(floor(cell.y).mul(113)).add(90000);
  const joint = smoothstep(0.02, 0.09, fract(cell.x)).mul(smoothstep(0.02, 0.06, fract(cell.y)));
  const pick = hash(id);
  const setts = mix(mix(vec3(0.12, 0.115, 0.11), vec3(0.17, 0.085, 0.062), step(0.45, pick)), vec3(0.1, 0.075, 0.06), step(0.8, pick)).mul(hash(id.add(7)).mul(0.4).add(0.8)).mul(mix(joint.mul(0.65).add(0.35), float(0.85), smoothstep(0.03, 0.12, small)));
  // the pavements are big smooth slabs
  const slab = vec2(p.x.div(0.92), p.z.div(0.62));
  const slabs = vec3(0.17, 0.165, 0.155).mul(hash(floor(slab.x).add(floor(slab.y).mul(61)).add(70000)).mul(0.25).add(0.85)).mul(mix(smoothstep(0.0, 0.02, fract(slab.x)).mul(smoothstep(0, 0.03, fract(slab.y))).mul(0.5).add(0.5), float(0.95), smoothstep(0.03, 0.1, small)));
  const hard = mix(mix(texture(asphalt.map, st.div(2.6)).rgb.mul(0.4), setts, south), slabs, road.oneMinus());

  // wheel tracks: two lanes on the avenue, two on Union Street
  const wander = noise(vec2(p.x.mul(0.006), 0.31)).r.sub(0.5).mul(1.0);
  const wobble = noise(st.mul(0.32)).g.sub(0.5).mul(0.24);
  const wheel = (q: N, at: number): N => smoothstep(0.34, 0.1, abs(abs(abs(q).sub(at)).sub(0.76)).add(wobble));
  const onAve = smoothstep(AVENUE.half + 0.2, AVENUE.half - 0.4, abs(lane));
  const tracks = max(wheel(lane.add(wander), 2.1).mul(onAve), wheel(p.x.sub(UNION.x), 3.6).mul(smoothstep(UNION.half, UNION.half - 0.4, abs(p.x.sub(UNION.x)))));
  // people walk everywhere here; on a winter night the street is more path than road
  const trodden = smoothstep(0.38, 0.62, noise(st.mul(0.035)).r.add(noise(st.mul(0.17)).g.mul(0.35)).sub(0.14));
  let prints: N = float(0);
  for (const [line, dir, phase] of [[-6.9, 1, 0], [-8.3, -1, 0.35], [6.9, -1, 0.6], [8.2, 1, 0.1], [-0.6, 1, 0.45], [0.7, -1, 0.8]] as const) {
    const s = p.x.mul(dir).div(0.74).add(phase);
    const step1 = floor(s);
    const foot = step1.mod(2).mul(2).sub(1);
    const c = vec2(lane.sub(line).add(sin(p.x.mul(0.19).add(phase * 9)).mul(0.5)).sub(foot.mul(0.115)), fract(s).sub(0.5).mul(0.74));
    prints = max(prints, smoothstep(1, 0.7, length(c.div(vec2(0.055, 0.145)))).mul(step(0.15, hash(step1.add(2000 + phase * 1000)))));
  }
  // and across the lawns, in single lines through deep snow
  const u = p.x.add(p.z).mul(0.7071);
  const across = p.x.sub(p.z).mul(0.7071).add(sin(u.mul(0.11)).mul(2.2)).toVar();
  const trail = floor(across.div(19));
  const pace = u.div(0.62).add(hash(trail.add(500)));
  const which = floor(pace).mod(2).mul(2).sub(1);
  const deepPrint = smoothstep(1, 0.6, length(vec2(across.sub(trail.add(0.5).mul(19)).sub(which.mul(0.14)), fract(pace).sub(0.5).mul(0.62)).div(vec2(0.1, 0.2)))).mul(max(road, walk).oneMinus());
  const flatWay = road.add(walk).min(1);
  const bare = max(tracks.mul(road).mul(0.95), trodden.mul(mix(walk.mul(0.75), float(0.6), road)));
  // ladder crossings on all four sides of the junction, worn, showing where feet and wheels cleared them
  const [cx, cz] = [p.x.sub(UNION.x), lane];
  const [ax, az] = [abs(cx), abs(cz)];
  const leg = (along: N, over: N, from: number, half: number): N => smoothstep(from - 0.1, from, along).mul(smoothstep(from + 3.1, from + 3, along)).mul(step(over, half)).toVar();
  const legX = leg(ax, az, UNION.half + 1.2, AVENUE.half);
  const legZ = leg(az, ax, AVENUE.half + 1.2, UNION.half);
  const bars = max(legX.mul(smoothstep(0.02, 0.06, abs(fract(cz.div(1.1)).sub(0.5)).sub(0.22))), legZ.mul(smoothstep(0.02, 0.06, abs(fract(cx.div(1.1)).sub(0.5)).sub(0.22))));
  const paintWorn = bars.mul(smoothstep(0.3, 0.5, noise(st.mul(0.8)).g)).mul(0.8);
  const zebra = max(legX, legZ);
  const cover = float(1).sub(max(bare, zebra.mul(smoothstep(0.25, 0.5, noise(st.mul(0.11).add(0.7)).r)).mul(0.92)).mul(flatWay)).clamp(0, 1).toVar();
  const slush = smoothstep(0.08, 0.5, cover).mul(smoothstep(0.96, 0.55, cover)).toVar();
  const grit = noise(st.mul(2.6)).a.mul(flatWay).mul(0.5);
  const white = texture(snow.map, st.div(3.1)).rgb.mul(vec3(1.75, 1.86, 2.0)).min(0.92);
  const used = mix(white, white.mul(vec3(0.62, 0.6, 0.57)), flatWay.mul(0.75)); // packed and gritted snow is grey
  const tint = mix(used, vec3(0.17, 0.16, 0.15), slush.mul(0.7).add(prints.mul(flatWay).mul(0.35)).add(grit.mul(0.35)).clamp(0, 0.85));
  const albedo = mix(mix(hard, vec3(0.5, 0.5, 0.47), paintWorn), tint, cover);
  const wet = smoothstep(0.36, 0.56, noise(st.mul(0.05).add(0.4)).g.add(bare.mul(0.12))).mul(cover.oneMinus()).toVar();
  const rough = mix(mix(float(0.7), float(0.14), wet), float(0.8), cover).sub(slush.mul(0.25)).clamp(0.08, 1);
  const bump = mix(texture(asphalt.normal, st.div(2.6)), texture(snow.normal, st.div(3.1)), cover);
  m.normalNode = normalMap(mix(bump, vec4(0.5, 0.5, 1, 1), wet.mul(0.9)), vec2(0.75));
  const hollow = float(1).sub(max(tracks.mul(road).mul(0.18), max(prints.mul(0.4), deepPrint.mul(0.55))));

  m.positionNode = space.groundVertex();
  m.lightsNode = space.lightsNode;
  m.colorNode = vec4(albedo.mul(hollow), 1);
  m.roughnessNode = rough;
  const glitter = space.air(p).mul(pow(noise(st.mul(5.7)).b, 60)).mul(cover).mul(2);
  m.emissiveNode = space.lamps(albedo, rough, float(0.04), true).mul(hollow).add(glitter).add(vec3(0.009, 0.013, 0.022).mul(cover));
  return m;
}

/** Lake Ontario, frozen near the shore: grey ice swept bare by the wind between long drifts. */
function lake(space: CampusSpace): THREE.Mesh {
  const m = new THREE.MeshStandardNodeMaterial();
  const p = space.flat;
  const drift = smoothstep(0.42, 0.62, noise(vec2(p.x.mul(0.004), p.z.mul(0.0012))).r.add(noise(vec2(p.x.mul(0.02), p.z.mul(0.006))).g.mul(0.3)).sub(0.12));
  m.positionNode = space.vertex(undefined, false, true);
  m.lightsNode = space.lightsNode;
  m.colorNode = vec4(mix(vec3(0.05, 0.07, 0.09), vec3(0.55, 0.62, 0.72), drift), 1);
  m.roughnessNode = mix(float(0.3), float(0.85), drift);
  const v = space.view();
  m.emissiveNode = space.fogColor.mul(pow(float(1).sub(min(v.y.max(0), 1)), 4)).mul(0.8).add(vec3(0.01, 0.014, 0.022).mul(normalize(vec3(1, 1, 1)).x).mul(drift));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(800, 2400, 8, 8).rotateX(-Math.PI / 2).translate(LAKE.shore - 400, LAKE.y, 0), m);
  mesh.frustumCulled = false;
  return mesh;
}
