/**
 * Pièces de bâtiment qui tournent : la grande roue de la Corniche. Retirée des blocs fondus (`Merger`), elle a son propre maillage,
 * recalculé à chaque image seulement quand elle est en vue. Les nacelles tournent autour de l'axe mais restent droites.
 */
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, Material, Mesh, Sphere, Vector3 } from 'three';
import { rectCenter, turnOf } from '../core/query';
import type { AssetId, BuildingPlacement } from '../core/types';
import type { Library, Part } from './assets';
import { islandsOf } from './islands';
import { U } from './shared';

/** Nœud qui tourne sur son axe Z, par modèle. */
export const TURNING: Partial<Record<string, string>> = { corniche_grande_roue: 'roue' };
/** Cette pièce tourne-t-elle ? Un nœud à deux matières arrive en deux maillages, `roue_1` et `roue_2`. */
export const turns = (asset: string, node: string | null): boolean => { const t = TURNING[asset]; return !!t && !!node && (node === t || node.startsWith(`${t}_`)); };
/** Durée d'un tour, en secondes. */
const LAP = 75;

/** `rest` : place au repos autour de l'axe. `hub` : centre de l'essieu de la nacelle, ou l'axe lui-même. `stiff` : 1 si la pièce reste droite. */
interface Turning { mesh: Mesh<BufferGeometry, Material>; rest: Float32Array; nor: Float32Array; hub: Float32Array; stiff: Uint8Array }

export class Wheel {
  readonly group = new Group();
  private readonly center = new Vector3();
  private turning: Turning[] | null = null;

  constructor(readonly building: BuildingPlacement, private readonly lib: Library, private readonly looks: { solid: Mesh; neon: Mesh; obj: number }) {
    this.group.visible = false;
  }

  /** `real` : le vrai modèle est posé. `sight` : ce que voit la caméra autour de `at`, en mètres. */
  update(real: boolean, at: { x: number; z: number }, sight: number): void {
    const c = rectCenter(this.building.rect);
    this.group.visible = real && Math.hypot(c.x - at.x, c.z - at.z) < sight + 45;
    if (!this.group.visible) return;
    this.turning ??= this.build();
    const a = (U.uTime.value / LAP) * Math.PI * 2, cos = Math.cos(a), sin = Math.sin(a);
    for (const { mesh, rest, nor, hub, stiff } of this.turning) {
      const p = mesh.geometry.attributes.position as BufferAttribute, n = mesh.geometry.attributes.normal as BufferAttribute, to = p.array, up = n.array;
      for (let i = 0; i < stiff.length; i++) {
        const o = i * 3, hx = hub[i * 2], hy = hub[i * 2 + 1], x = rest[o], y = rest[o + 1];
        if (stiff[i]) { to[o] = hx * cos - hy * sin + x - hx; to[o + 1] = hx * sin + hy * cos + y - hy; continue; }
        to[o] = x * cos - y * sin; to[o + 1] = x * sin + y * cos;
        up[o] = nor[o] * cos - nor[o + 1] * sin; up[o + 1] = nor[o] * sin + nor[o + 1] * cos;
      }
      p.needsUpdate = n.needsUpdate = true;
    }
  }

  private build(): Turning[] {
    const parts = this.lib.model(this.building.asset as AssetId).parts.filter((p) => turns(this.building.asset, p.node)), c = rectCenter(this.building.rect);
    // Forme de secours, ou modèle refait sans sa pièce : rien à tourner.
    if (!parts.length) return [];
    this.center.setFromMatrixPosition(parts[0].pivot);
    this.group.position.set(c.x, this.center.y, c.z);
    this.group.rotation.y = turnOf(this.building);
    const placed = parts.map((p) => ({ part: p, rest: this.around(p) })), islands = placed.map(({ part, rest }) => islandsOf(part.index, rest));
    // Un essieu : mince, en travers, loin de l'axe.
    const axles = islands.flat().filter((i) => i.w < 0.25 && i.h < 0.25 && i.d > 1.5 && Math.hypot(i.x, i.y) > 5);
    return placed.map(({ part, rest }, k) => {
      const count = rest.length / 3, hub = new Float32Array(count * 2), stiff = new Uint8Array(count), g = new BufferGeometry();
      for (const i of islands[k]) {
        if (i.w > 2.4 || i.h > 1.8 || i.d < 0.8) continue;
        const axle = axles.reduce<(typeof axles)[0] | null>((best, q) => (!best || Math.hypot(q.x - i.x, q.y - i.y) < Math.hypot(best.x - i.x, best.y - i.y) ? q : best), null);
        if (!axle || Math.hypot(axle.x - i.x, axle.y - i.y) > 2.4) continue;
        for (const v of i.vertices) { hub[v * 2] = axle.x; hub[v * 2 + 1] = axle.y; stiff[v] = 1; }
      }
      g.setAttribute('position', new BufferAttribute(rest.slice(), 3).setUsage(DynamicDrawUsage));
      g.setAttribute('normal', new BufferAttribute(new Float32Array(part.nor), 3).setUsage(DynamicDrawUsage));
      g.setAttribute('uv', new BufferAttribute(new Float32Array(part.uv), 2));
      g.setAttribute('aObj', new BufferAttribute(new Float32Array(count).fill(this.looks.obj), 1));
      g.setIndex(new BufferAttribute(new Uint32Array(part.index), 1));
      g.boundingSphere = new Sphere(new Vector3(), 18);
      const like = part.neon ? this.looks.neon : this.looks.solid, mesh = new Mesh(g, like.material as Material);
      mesh.castShadow = like.castShadow; mesh.receiveShadow = like.receiveShadow;
      mesh.customDepthMaterial = like.customDepthMaterial;
      mesh.layers.mask = like.layers.mask;
      this.group.add(mesh);
      return { mesh, rest, nor: new Float32Array(part.nor), hub, stiff };
    });
  }
  /** Sommets d'une pièce autour de l'axe. */
  private around(p: Part): Float32Array {
    const out = new Float32Array(p.pos.length), v = new Vector3();
    for (let i = 0; i < out.length; i += 3) v.fromArray(p.pos, i).applyMatrix4(p.pivot).sub(this.center).toArray(out, i);
    return out;
  }
}
