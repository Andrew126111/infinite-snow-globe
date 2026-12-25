/** Prints size, triangle count and part names of every model, handy when placing them. */
import { readdirSync } from 'node:fs';
import { getBounds, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const dir = 'public/assets/models/';
const f3 = (v) => v.map((x) => x.toFixed(2)).join(' ');
for (const file of readdirSync(dir)) {
  const doc = await io.read(dir + file);
  console.log(file);
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const b = getBounds(node);
    const tris = mesh.listPrimitives().reduce((s, p) => s + (p.getIndices()?.getCount() ?? 0) / 3, 0);
    console.log(`  ${node.getName()}  ${tris} tris  [${f3(b.min)}] to [${f3(b.max)}]  ${mesh.listPrimitives().map((p) => p.getMaterial()?.getName()).join(',')}`);
  }
}
