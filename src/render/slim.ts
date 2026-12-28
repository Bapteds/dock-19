/** Allège le corps des passants à côté du jeu, dans son propre fil : 15 à 20 ms par modèle qui ne figent ni le chargement ni une image. */
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';

export interface SlimAsk { id: string; index: Uint32Array; pos: Float32Array; attrs: Float32Array; tris: number }
/** `remap` : nouveau numéro de chaque sommet gardé. `index` : déjà écrit avec ces numéros. */
export interface SlimBack { id: string; index: Uint32Array; remap: Uint32Array; count: number }

const post = (globalThis as unknown as { postMessage(m: SlimBack, transfer: ArrayBuffer[]): void }).postMessage.bind(globalThis);
globalThis.addEventListener('message', (e) => {
  const { id, index, pos, attrs, tris } = (e as MessageEvent<SlimAsk>).data;
  void MeshoptSimplifier.ready.then(() => {
    const [less] = MeshoptSimplifier.simplifyWithAttributes(index, pos, 3, attrs, 6, [0.15, 0.15, 0.15, 1, 1, 1], null, tris * 3, 0.03, ['Permissive', 'Prune']);
    const [remap, count] = MeshoptSimplifier.compactMesh(less);
    const out = { id, index: Uint32Array.from(less), remap: Uint32Array.from(remap), count };
    post(out, [out.index.buffer, out.remap.buffer]);
  });
});
