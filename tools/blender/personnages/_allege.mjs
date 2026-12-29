// node _allege.mjs entrée.glb sortie.glb triangles : moins de triangles, mêmes os, mêmes couleurs.
// Le même outil que `src/render/slim.ts`. Les doigts et les mèches partent d'abord : à la distance du jeu, on ne les voit pas.
import { NodeIO } from '@gltf-transform/core';
import { compactPrimitive, dedup, prune, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const [from, to, tris] = process.argv.slice(2);
await MeshoptSimplifier.ready;
const io = new NodeIO(), doc = await io.read(from);
await doc.transform(dedup(), weld());
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  const get = (name) => Float32Array.from(prim.getAttribute(name).getArray());
  const nor = get('NORMAL'), color = get('COLOR_0'), n = nor.length / 3, attrs = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { attrs[i * 6 + k] = nor[i * 3 + k]; attrs[i * 6 + 3 + k] = Math.sqrt(color[i * 3 + k]); }
  const index = Uint32Array.from(prim.getIndices().getArray());
  const [less, error] = MeshoptSimplifier.simplifyWithAttributes(index, get('POSITION'), 3, attrs, 6, [0.12, 0.12, 0.12, 1, 1, 1], null, tris * 3, 0.05, ['Permissive']);
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(less).setBuffer(doc.getRoot().listBuffers()[0]));
  compactPrimitive(prim);
  console.log(`[clan] ${index.length / 3} -> ${less.length / 3} triangles, écart ${(error * 1000).toFixed(1)} pour mille`);
}
await doc.transform(prune({ keepLeaves: true, keepAttributes: true }));
await io.write(to, doc);
