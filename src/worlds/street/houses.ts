import * as THREE from 'three/webgpu';
import type { AssetScope } from '../../materials/assets';
import type { WorldContext } from '../types';
import { type Part, planStreet, type StreetPlan, WALLS } from './buildings';
import { streetMaterials } from './materials';
import type { StreetSpace } from './space';

/** Plans both rows of houses and adds their meshes to the right groups, pausing often so frames keep coming. */
export async function buildHouses(ctx: WorldContext, scope: AssetScope, space: StreetSpace, o: { seed: number; lit: number }, groups: Record<Part, THREE.Object3D>): Promise<StreetPlan> {
  const make = await streetMaterials(scope, space, { kind: space.sea ? 'drowned' : 'snow' });
  await ctx.breathe();
  const plan = await planStreet(space, o.seed, o.lit, !space.sea, ctx.breathe);
  const mats = { core: await make(false), far: await make(true) };
  const casts = new Set<string>([...WALLS, 'trim', 'slate', 'iron', 'cloth', 'snow']);
  for (const { part, chunk } of plan.chunks) {
    for (const [key, mesher] of Object.entries(chunk)) {
      if (mesher.empty) continue;
      const mesh = new THREE.Mesh(await mesher.build(), mats[part === 'far' ? 'far' : 'core'][key as keyof typeof mats.core]);
      mesh.castShadow = casts.has(key);
      mesh.receiveShadow = true;
      groups[part].add(mesh);
      await ctx.breathe();
    }
  }
  return plan;
}
