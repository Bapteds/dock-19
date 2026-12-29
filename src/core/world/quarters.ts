/**
 * Bâtiments et objets des quartiers de la grande ville (`src/data/quartiers/`), à n'importe quel angle. Propriétaire : architecte.
 * La vieille ville reste dans `town.ts`. Mode d'emploi : docs/grande-carte/ETAT-FONDATIONS.md, « Fait à la vague 2 ».
 */
import { ASSETS, HOMES, QUARTERS } from '../../data';
import type { Ecrit, Pose, Reserve } from '../../data/quartiers/parcelles';
import { frontPoint } from '../query';
import type { AssetId, BuildingPlacement, MapObject, QuarterBuilding, QuarterTurn, TowerDef } from '../types';
import { yardOf } from './sheet';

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
/**
 * La ville d'un outil (`tools/quartiers/essai.json`), posée avant le chargement : elle n'a pas tous les quartiers, et ce qui est rattaché à un
 * bâtiment ou à une rue qu'elle n'a pas (base, bien, receleur) y est laissé de côté. Toujours faux dans le jeu : là, un absent est une faute.
 */
export const TRIAL = (globalThis as { CLAN_QUARTIERS?: unknown }).CLAN_QUARTIERS !== undefined;

/** Grillages et portails : ils arrêtent la marche et les voitures même si leur modèle ne couvre personne. */
export const STOPS = new Set<string>();
/** Pontons : on marche dessus. */
export const DECKS = new Set<string>();
export const QUARTER_OBJECTS: MapObject[] = QUARTERS.flatMap((q) => (q.objects ?? []).map((o): MapObject => {
  if (!ASSETS[o.asset]) throw new Error(`Quartier mal écrit : ${o.id}, modèle inconnu ${o.asset}`);
  const placed = placeAt(o.asset, o.at, o.angle), { piece, stops, deck, y: low } = o as Pose, lift = low === undefined ? {} : { y: low };
  if (stops) STOPS.add(o.id);
  if (deck) DECKS.add(o.id);
  if (!piece) return { id: o.id, asset: o.asset, ...placed, ...lift };
  if (deck) return { id: o.id, asset: o.asset, ...placed, rect: { cx: o.at[0] - piece[0] / 2, cz: o.at[1] - piece[1] / 2, w: piece[0], d: piece[1] }, rot: 0, angle: ((o.angle ?? 0) * Math.PI) / 180 || 1e-9, ...lift };
  // Morceau de clôture : sa bande, assez large pour que deux morceaux voisins se touchent par un côté de case, quel que soit le biais.
  const across = placed.rot % 2 === 1, tilted = placed.angle !== undefined, long = tilted ? piece[0] : Math.ceil(piece[0] - 0.01), large = tilted ? piece[1] : 1, w = across ? large : long, d = across ? long : large, x = o.at[0] - w / 2, z = o.at[1] - d / 2;
  return { id: o.id, asset: o.asset, ...placed, rect: { cx: tilted ? x : Math.round(x), cz: tilted ? z : Math.round(z), w, d } };
}));
/** Lampadaires de rue qui tombaient devant une entrée. */
export const LAMPS_MOVED: Readonly<Record<string, number>> = Object.assign({}, ...QUARTERS.map((q) => (q as unknown as Ecrit).lampes));
/** Emplacements nommés pour plus tard : rues à prendre, cachettes, fourrière. Rien ne s'y passe encore ; `check-quarter` les garde libres. */
export const RESERVES: readonly (Reserve & { quarter: string })[] = QUARTERS.flatMap((q) => ((q as unknown as Ecrit).reserves ?? []).map((r) => ({ ...r, quarter: q.id })));

/** Immeubles à étages : la nappe a les dimensions, le milieu et le biais du bâtiment. */
export const buildTowers = (buildings: readonly BuildingPlacement[]): TowerDef[] => buildings.flatMap((b) => {
  const plan = written.get(b.id)?.tower;
  if (!plan) return [];
  const { cx, cz, w, d } = b.rect, { floors, flats, open = '', level = 'modeste', doors, guard, grand, ladder } = plan;
  if (floors < 1 || flats < 1 || flats > 4 || Math.min(w, d) < 12) throw new Error(`Quartier mal écrit : ${b.id}, un immeuble à étages a 1 à 4 portes par palier et 12 m de côté au moins`);
  for (const door of doors ?? []) {
    const [floor, letter] = door.split('/'), n = Number(floor);
    if (!(n >= 1 && n <= floors) || !letter || !'abcd'.slice(0, grand && n === floors ? 1 : flats).includes(letter)) throw new Error(`Quartier mal écrit : ${b.id}, logement inconnu ${door}`);
  }
  const tower: TowerDef = { id: b.id, floors, flats, open, level, rect: { cx: Math.round(cx), cz: Math.round(cz), w, d }, center: { x: cx + w / 2, z: cz + d / 2 }, angle: b.angle ?? 0, side: b.rot, door: frontPoint(b, 0.8) };
  if (doors) tower.doors = [...doors];
  if (guard) tower.guard = true;
  if (grand) tower.grand = true;
  if (ladder) tower.yard = yardOf(tower);
  return [tower];
});
/** Plus petit côté d'une maison où l'on entre, murs compris. */
const LEAST_SIDE = 8;
/** Maisons à cambrioler des quartiers neufs (`homes.json`, `houses`), dans leur ordre : une nappe sans étage. À ranger après les immeubles et les lieux. */
export const buildHouses = (buildings: readonly BuildingPlacement[]): TowerDef[] => HOMES.houses.map(({ id, level }) => {
  const b = buildings.find((o) => o.id === id), plan = written.get(id);
  if (!b || !HOMES.levels[level]) throw new Error(`Maison mal écrite dans homes.json : ${id}, bâtiment ou niveau inconnu`);
  const { cx, cz, w, d } = b.rect;
  if (plan?.tower || Math.min(w, d) < LEAST_SIDE) throw new Error(`Maison mal écrite dans homes.json : ${id}, trop petite ou déjà un immeuble`);
  return { id, floors: 0, flats: 1, open: '', level, rect: { cx: Math.round(cx), cz: Math.round(cz), w, d }, center: { x: cx + w / 2, z: cz + d / 2 }, angle: b.angle ?? 0, side: b.rot, door: frontPoint(b, 0.8), house: true };
});
