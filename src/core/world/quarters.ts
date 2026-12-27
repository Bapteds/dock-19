/**
 * Bâtiments et objets des quartiers de la grande ville (`src/data/quartiers/`), à n'importe quel angle. Propriétaire : architecte.
 * La vieille ville reste dans `town.ts`. Mode d'emploi : docs/grande-carte/ETAT-FONDATIONS.md, « Fait à la vague 2 ».
 */
import { ASSETS, QUARTERS } from '../../data';
import { frontPoint } from '../query';
import type { AssetId, BuildingPlacement, MapObject, QuarterBuilding, QuarterTurn, TowerDef } from '../types';

/**
 * Centre et angle écrits, en emprise : le quart de tour le plus proche, puis le biais qui reste. Sans biais, l'emprise se
 * cale sur les cases ; en biais, le centre écrit est gardé tel quel, et `rect` n'est donc pas forcément entier : la lire par `cellsOf`. 0° : la façade regarde le sud ; 90° : l'est.
 */
export function placeAt(asset: AssetId, [x, z]: readonly [number, number], degrees = 0): Pick<MapObject, 'rect' | 'rot' | 'angle'> {
  const turn = ((degrees % 360) + 360) % 360, quarter = Math.round(turn / 90), tilt = turn - quarter * 90, rot = (quarter % 4) as QuarterTurn;
  const [a, b] = ASSETS[asset].cells, w = rot % 2 ? b : a, d = rot % 2 ? a : b;
  if (Math.abs(tilt) < 0.01) return { rect: { cx: Math.round(x - w / 2), cz: Math.round(z - d / 2), w, d }, rot };
  return { rect: { cx: x - w / 2, cz: z - d / 2, w, d }, rot, angle: (tilt * Math.PI) / 180 };
}

const written = new Map<string, QuarterBuilding>();
/** Ce qui est écrit d'un bâtiment de quartier, ou undefined s'il est de la vieille ville. */
export const quarterPlanOf = (id: string): QuarterBuilding | undefined => written.get(id);

export const QUARTER_BUILDINGS: BuildingPlacement[] = QUARTERS.flatMap((q) => (q.buildings ?? []).map((b): BuildingPlacement => {
  if (!ASSETS[b.asset]) throw new Error(`Quartier mal écrit : ${b.id}, modèle inconnu ${b.asset}`);
  if (!q.streets.some((s) => s.id === b.street) && !QUARTERS.some((o) => o.streets.some((s) => s.id === b.street))) throw new Error(`Quartier mal écrit : ${b.id}, rue inconnue ${b.street}`);
  written.set(b.id, b);
  const front = Object.entries(q.fronts ?? {}).find(([, f]) => f.street === b.street);
  return {
    id: b.id, asset: b.asset, ...placeAt(b.asset, b.at, b.angle), businessLot: null, enterable: false,
    streetId: front?.[0] ?? null, districtId: q.district ? q.id : null, wayId: b.street, origin: false,
  };
}));
export const QUARTER_OBJECTS: MapObject[] = QUARTERS.flatMap((q) => (q.objects ?? []).map((o): MapObject => {
  if (!ASSETS[o.asset]) throw new Error(`Quartier mal écrit : ${o.id}, modèle inconnu ${o.asset}`);
  return { id: o.id, asset: o.asset, ...placeAt(o.asset, o.at, o.angle) };
}));

/** Immeubles à étages : la nappe a les dimensions, le milieu et le biais du bâtiment. */
export const buildTowers = (buildings: readonly BuildingPlacement[]): TowerDef[] => buildings.flatMap((b) => {
  const plan = written.get(b.id)?.tower;
  if (!plan) return [];
  const { cx, cz, w, d } = b.rect, { floors, flats, open = '', level = 'modeste' } = plan;
  if (floors < 1 || flats < 1 || flats > 4 || Math.min(w, d) < 12) throw new Error(`Quartier mal écrit : ${b.id}, un immeuble à étages a 1 à 4 portes par palier et 12 m de côté au moins`);
  return [{ id: b.id, floors, flats, open, level, rect: { cx: Math.round(cx), cz: Math.round(cz), w, d }, center: { x: cx + w / 2, z: cz + d / 2 }, angle: b.angle ?? 0, side: b.rot, door: frontPoint(b, 0.8) }];
});
