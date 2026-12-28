/** Bras de la barrière du port : à part du décor pour se lever, la simulation dit de combien (`portGate`). La borne reste dans le décor. */
import { Group, Matrix4, Mesh, Vector3, type Material } from 'three';
import { rectCenter, turnOf } from '../core/query';
import { portGate } from '../core/traffic';
import type { AssetId, GameState, MapDef, MapObject, Vec2 } from '../core/types';
import type { Library } from './assets';
import { Merger } from './city';
import { REFLECT_LAYER } from './shared';

export const GATE: AssetId = 'barriere_levante';
/** Bras levé : 80 degrés sur Z. */
const RAISED = (80 * Math.PI) / 180;
/** Au-delà, il n'est pas dessiné. */
const FAR = 110;

export class PortArm {
  readonly group = new Group();
  private object: MapObject | null;
  private hinge = new Vector3();
  private built = false;

  constructor(map: MapDef, private lib: Library, private materials: { solid: Material; neon: Material }) {
    this.object = map.objects.find((o) => o.asset === GATE) ?? null;
    this.group.matrixAutoUpdate = this.group.visible = false;
  }

  update(state: GameState | null, map: MapDef, focus: Vec2): void {
    const { object, lib, group } = this;
    if (!object) return;
    const c = rectCenter(object.rect);
    group.visible = Math.hypot(c.x - focus.x, c.z - focus.z) < FAR && lib.model(GATE).loaded;
    if (!group.visible) return;
    if (!this.built) this.build();
    const open = state ? portGate(state, map)?.open ?? 0 : 0, h = this.hinge;
    group.matrix.makeRotationY(turnOf(object)).setPosition(c.x, object.y ?? 0, c.z)
      .multiply(new Matrix4().makeTranslation(h.x, h.y, h.z)).multiply(new Matrix4().makeRotationZ(RAISED * open)).multiply(new Matrix4().makeTranslation(-h.x, -h.y, -h.z));
    group.matrixWorldNeedsUpdate = true;
  }

  private build(): void {
    this.built = true;
    const merger = new Merger(this.lib), node = this.lib.model(GATE).nodes.get('bras');
    if (node) this.hinge.setFromMatrixPosition(node);
    merger.add({ asset: GATE, x: 0, z: 0, rotY: 0, only: 'bras' });
    for (const [bucket, material] of [[merger.palette, this.materials.solid], [merger.neon, this.materials.neon]] as const) {
      const g = Merger.geometry(bucket);
      if (!g) continue;
      const mesh = new Mesh(g, material);
      mesh.castShadow = mesh.receiveShadow = material === this.materials.solid;
      mesh.layers.enable(REFLECT_LAYER);
      this.group.add(mesh);
    }
  }
  dispose(): void { for (const m of this.group.children as Mesh[]) m.geometry.dispose(); }
}
