/**
 * Où un crime a eu lieu : une rue, une maison, un appartement, le palier d'un immeuble. Pur.
 * Un appartement garde `buildingId` = son immeuble et `homeId` = lui ; un palier ou un hall n'a que l'immeuble. Toute place à un étage garde son `level` :
 * deux étages l'un sur l'autre ne sont pas au même endroit, et la rue n'est à aucun des deux.
 * Une maison des quartiers neufs (`<bâtiment>/0/maison`) se range pareil, mais elle est au ras de la rue : ni hall, ni palier, ni ascenseur.
 */
import { distance, inRect, isUpstairs, placeAt, wayAt } from '../query';
import type { CaseFile, GameState, HomeDef, MapDef, TowerDef, Unit, Vec2 } from '../types';
import { isAsleep, mailboxes, presentAt } from '../npc';
import { flatsOf, floorName, floorOf, getMap, homeById, housesOf, inHome, isHouse, ontoPlan } from '../world';

type Placed = Pick<CaseFile, 'buildingId' | 'homeId' | 'pos'>;

/** Dans une maison des quartiers neufs : sur sa nappe, mais au niveau de la rue. */
const inHouse = (p: Vec2): boolean => floorOf(p) === 0 && towerAt(getMap(), p)?.house === true;
/** Dans un immeuble ou un lieu : il y a un hall à passer, un étage où monter. */
export const inBlock = (p: Vec2): boolean => isUpstairs(p) && !inHouse(p);
/** Distance entre deux places ; infinie d'un étage à l'autre, ou d'un étage à la rue. */
export const gap = (a: Vec2, b: Vec2): number => (a.level !== b.level && (inBlock(a) || inBlock(b)) ? Infinity : distance(a, b));

/** Le logement de cette affaire, maison ou appartement ; sinon son bâtiment. */
export const lodgingOf = (file: Pick<CaseFile, 'buildingId' | 'homeId'>): string | null => file.homeId ?? file.buildingId;
/** Range l'affaire ou la trace dans ce logement ou ce bâtiment. */
export function setLodging(map: MapDef, file: Pick<CaseFile, 'buildingId' | 'homeId'>, id: string | null): void {
  const tower = homeById(map, id)?.towerId;
  file.buildingId = tower ?? id;
  if (tower !== undefined && id !== null) file.homeId = id; else delete file.homeId;
}
/** Un appartement ou une boutique d'un lieu, pas une maison : il a un palier, des voisins derrière le mur. */
export const isFlat = (map: MapDef, file: Pick<CaseFile, 'homeId'>): boolean => { const home = file.homeId === undefined ? null : homeById(map, file.homeId); return file.homeId !== undefined && !(home && isHouse(home)); };
/** Entre les murs de quelqu'un. Un palier et un hall sont à tout le monde. */
export const isIndoors = (file: Placed): boolean => file.homeId !== undefined || (file.buildingId !== null && !isUpstairs(file.pos));

/** L'immeuble dont ce point est un étage. */
export const towerAt = (map: MapDef, p: Vec2): TowerDef | null => (isUpstairs(p) ? map.towers.find((t) => inRect(ontoPlan(t, p), t.rect)) ?? null : null);
/** Le logement où se trouve ce point. */
export function homeAt(map: MapDef, p: Vec2): string | null {
  if (!isUpstairs(p)) return map.homes.find((h) => inRect(p, h.interior))?.id ?? null;
  return (floorOf(p) === 0 ? housesOf(map) : flatsOf(map)).find((h) => inHome(map, h, p))?.id ?? null;
}
/** Le même, ou l'immeuble pour un palier. */
export const placeIdAt = (map: MapDef, p: Vec2): string | null => homeAt(map, p) ?? towerAt(map, p)?.id ?? null;
/** Où les secours se garent : devant la porte de l'immeuble. Une place de la rue ne change pas. */
export const streetSide = (map: MapDef, p: Vec2): Vec2 => towerAt(map, p)?.door ?? p;

/** « au 3e étage », « dans le hall ». */
export const atFloor = (p: Vec2): string => { const n = floorOf(p) ?? 0; return n === 0 ? inHouse(p) ? 'dans la maison' : 'dans le hall' : `au ${floorName(n)}`; };
/** La rue la plus proche, sinon le quartier. */
export const wayName = (map: MapDef, p: Vec2): string => wayAt(map, p)?.name ?? placeAt(map, p);
/** Nom d'un lieu à un étage : la rue, puis l'étage. */
export const upstairsName = (map: MapDef, p: Vec2): string => `${wayName(map, p)}, ${atFloor(p)}`;

// --- Voisins -------------------------------------------------------------------------

/** Quelqu'un de l'immeuble. `id` null : derrière une porte qui ne s'ouvre jamais, il n'a qu'un nom. */
export interface Neighbour { id: string | null; name: string }
/**
 * Celui que la police ne sait pas nommer, pour un fait à `at`. `id` : son identifiant dans `npc`, même hors du recensement (gardien, logement fermé).
 * Dans un immeuble, personne n'est un passant.
 */
export function strangerAt(at: Vec2, id: string | null): string {
  const floor = floorOf(at);
  if (floor === null) return 'Un passant';
  if (id?.endsWith(':gardien')) return 'Le gardien';
  if (inHouse(at)) return 'Un voisin';
  // Rez-de-chaussée d'une banque, d'une galerie, d'un hôtel : clients et employés, personne n'y habite.
  if (floor === 0 && towerAt(getMap(), at)?.venue) return workerName(id) ?? "Quelqu'un sur place";
  return floor > 0 && id !== null && Number(id.split(':')[0].split('/')[1]) === floor ? 'Un voisin de palier' : "Un habitant de l'immeuble";
}
/** Celui qui travaille dans un lieu, d'après son identifiant (`npc/venue/staff.ts`). */
export const workerName = (id: string | null): string | null => (!id ? null : /\/0\/vigile:/.test(id) ? 'Le vigile' : /\/0\/[^/]*:e\d+$/.test(id) ? 'Un employé' : null);
/** Le même, pour une unité : elle sait d'où elle vient même si le recensement l'ignore. */
export const strangerUnit = (state: GameState, at: Vec2, u: Unit | null): string => strangerAt(at, u ? state.npc.minds[u.id]?.residentId ?? null : null);
/** Celui qui vit derrière cette porte, éveillé si possible. `at` : l'endroit dont il parle. */
export function dwellerOf(state: GameState, map: MapDef, homeId: string, at: Vec2): Neighbour {
  const home = homeById(map, homeId) ? presentAt(state, homeId) : [], who = home.find((r) => !isAsleep(r, state.time.now)) ?? home[0];
  if (who) return { id: who.id, name: who.name };
  const tower = map.towers.find((t) => homeId.startsWith(`${t.id}/`)), name = tower && mailboxes(state, map, tower).find((m) => m.homeId === homeId)?.name;
  const label = strangerAt(at, homeId);
  return { id: null, name: name ? `${label} (${name})` : label };
}
/**
 * Qui passe là en ce moment : ceux de l'étage d'abord, puis ceux du dessus par l'escalier ; tout l'immeuble par le hall. `except` : logement qui ne
 * compte pas. Le jour, une porte fermée peut toujours s'ouvrir. Vide : personne de réveillé.
 */
export function passersAt(state: GameState, map: MapDef, at: Vec2, night: boolean, except: string | null = null): Neighbour[] {
  const tower = towerAt(map, at), floor = floorOf(at);
  if (!tower || floor === null) return [];
  const awake = (h: HomeDef): Neighbour[] => (h.id === except ? [] : presentAt(state, h.id).filter((r) => !isAsleep(r, state.time.now)).map((r) => ({ id: r.id, name: r.name })));
  const own = flatsOf(map).filter((h) => h.towerId === tower.id), here = own.filter((h) => h.floor === floor).flatMap(awake);
  if (here.length) return here;
  const above = own.filter((h) => h.floor! > floor).flatMap(awake);
  if (above.length || night || floor === 0) return above;
  return mailboxes(state, map, tower).map((m) => m.homeId).filter((id) => id.startsWith(`${tower.id}/${floor}/`) && !own.some((h) => h.id === id)).map((id) => dwellerOf(state, map, id, at));
}
