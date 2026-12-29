/**
 * Intérieur ouvert, maison ou lieu public : le bâtiment s'efface, le plan de `world.interiorOf` ou de `civicLayout` est dessiné à sa place. Murs et sols sont un seul
 * maillage, tous les meubles un autre : un appel de dessin chacun, plus leur ombre et les écrans. Rien n'existe tant
 * qu'aucune maison n'est ouverte, et tout est rendu à la sortie.
 */
import {
  BatchedMesh, BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  Quaternion, Vector3, type IUniform,
} from 'three';
import type { Frame } from '../app/api';
import { INSIDE, V4_OPEN, angleDelta, cellCenter, civicOf, inRect, rectCenter } from '../core/query';
import { CIVIC_IDS } from '../core/types';
import type { Fountain } from './fountain';
import { venueOpen } from './hours';
import type { ActiveHome, AssetId, Cell, CellRect, CivicId, CivicRoomId, EntryWay, FloorWay, Furniture, GameState, HomeDef, HomeLevel, InteriorLayout, MapDef, ModuleId, TowerDef, Unit, Vec2, VenueKind, VenueShop } from '../core/types';
import { hasHomeKey } from '../core/property';
import { isVault } from '../core/player/heist';
import { doorState, floorOf, homeById, interiorOf, ontoMap, ontoPlan, sheetLayout, sheetOf, towerById, towerDoor } from '../core/world';
import { mayEnter } from '../core/world/venue/facts';
import { civicLayout } from '../core/world/civics';
import { ASSETS, VENUES } from '../data';
import { BANDS, CLUB, clubTint, DAYLIGHT, decorOf, NIGHT_LAMP, POOL } from './decor';
import type { Library } from './assets';
import { Merger, VAULT, type City, type Placed, type Tone } from './city';
import type { Fx } from './fx';
import { GOLD, SHAPE, type Marks, type Rgb } from './marks';
import { patchMaterial, U } from './shared';

/** Mur entier au fond, coupé du côté de la caméra et entre les pièces. */
const TALL = 2.5, LOW = 1;
/** Épaisseurs dessinées. La grille donne une case à chaque mur : les meubles reculent d'autant pour le toucher. */
const OUTER = 0.35, INNER = 0.5, WALL_OUT = 0.9;
const SILL = 0.9, LINTEL = 2.05;
/** Durée de l'ouverture et de la fermeture, en secondes. */
const OPEN_TIME = 0.65;
/** La pièce où quelqu'un se tient reste la plus claire ce temps après son départ. */
const LIT_HOLD = 2.5;
/** Lumière des autres pièces quand quelqu'un est debout : pour la simulation, toute la maison est éclairée. */
const LIT_REST = 0.6;
/** Rang de côté des cloisons, puis de ce qui n'est jamais coupé. Avant : les quatre façades, dans l'ordre de `FACE`. */
const PARTITION = 4, WHOLE = 5;
const FACE = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }] as const;

const MURAL: Partial<Record<AssetId, number>> = { tableau_mural: 1.35, boitier_alarme: 1.4, imm_applique: 1.5, imm_tableau_affichage: 1.1, imm_oeuvre: 0.9, imm_compteur: 0.8, imm_velo_mur: 0.4 };
/** Contre un mur coupé, ceux-ci restent accrochés, juste sous la coupe : une applique posée par terre se lirait comme un objet tombé. */
const CLINGS = new Set<AssetId>(['imm_applique', 'imm_compteur', 'imm_tableau_affichage']);
/** Posés à plat, au milieu de leur emprise. */
const FLAT = new Set<AssetId>(['tapis', 'imm_tapis_hall', 'imm_paillasson_a', 'imm_paillasson_b']);
/** Déjà entrouverts dans leur modèle : seule la teinte dit qu'ils sont fouillés. */
const AJAR = new Set<AssetId>(['armoire_a', 'commode_a']);
/** Ce qui garde sa lumière dans une pièce éteinte. */
const ALWAYS_ON = new Set<AssetId>(['vitrine_art', 'frigo', 'vitrine_bijoux']);

/** Porte de la salle des coffres, et secondes qu'elle met à s'ouvrir : elle est lourde. */
const ROUND: AssetId = 'lieu_porte_coffre', VAULT_TIME = 2.2;

const KIND = { wall: 0, wood: 1, tile: 2, carpet: 3, marble: 4, concrete: 5, top: 6 } as const;
type Floor = keyof typeof KIND;
const tint = (hex: string) => new Color(hex);
const TOP = tint('#b9b3a4'), SLAB = tint('#4c5058'), STEP = tint('#91694a'), GLASS = tint('#6f93ad'), WIRE = tint('#2b2f36'), METAL = tint('#8d98a3'), CEILING = tint('#a59d8c');
/** Hauteur du plafond d'un logement fermé : juste sous la coupe des cloisons. */
export const LID = 0.94;
/** Porte d'appartement de chaque standing. */
const FLAT_DOOR: Record<HomeLevel, AssetId> = { modeste: 'imm_porte_modeste', moyen: 'imm_porte_ancienne', aise: 'imm_porte_ancienne', luxe: 'imm_porte_luxe' };
/** Battant fermé, entrouvert de 25 degrés, ouvert en grand. */
const SHUT = 0, CRACKED = 1, WIDE = 2;
type Leaf = typeof SHUT | typeof CRACKED | typeof WIDE;
const SWING: Record<Leaf, number> = { [SHUT]: 0, [CRACKED]: -0.2272, [WIDE]: -0.88 };
/** À cette distance d'une porte du hall ou de l'ascenseur, elle s'ouvre devant lui. */
const OPENS_AT = 1.5;
/**
 * D'un étage à l'autre, la simulation est immédiate et l'image prend le temps du son (`src/audio/tower.ts`) : les portes de la cabine, puis tant par étage.
 * Une menace à l'arrivée ne reste jamais cachée plus de `HOP`.
 */
const LIFT_SHUT = 0.35, LIFT_BASE = 0.5, LIFT_FLOOR = 0.3, LIFT_MAX = 2.5, HOP = 0.3;
/** Le noir tombe, puis se lève, quand le trajet est court. */
const DIM = 0.12, CLEAR = 0.18;
/** Il s'est éloigné de la cabine de tant de mètres : l'image revient tout de suite. */
const WALKED = 1.2;
interface Style { wall: Color; wood: Color; tile: Color; carpet: Color; marble: Color; concrete: Color }
const style = (wall: string, wood: string, tile: string, carpet: string, marble: string): Style => (
  { wall: tint(wall), wood: tint(wood), tile: tint(tile), carpet: tint(carpet), marble: tint(marble), concrete: tint('#5d6065') });
const STYLES: Record<InteriorLayout['level'], Style> = {
  modeste: style('#71766a', '#6b4d37', '#68736f', '#5f5a49', '#8a8577'),
  moyen: style('#76808a', '#7d5a3f', '#7b878a', '#4b5a68', '#938c7d'),
  aise: style('#8b7f6b', '#744a31', '#9a968b', '#64343a', '#a39c8d'),
  luxe: style('#46566c', '#57361f', '#a39c8d', '#35415a', '#aaa292'),
};
const FLOORS: Record<ModuleId, readonly [plain: Floor, rich: Floor]> = {
  entree: ['wood', 'marble'], salon: ['wood', 'wood'], cuisine: ['tile', 'tile'], chambre: ['wood', 'carpet'], chambre_double: ['carpet', 'carpet'],
  salle_de_bain: ['tile', 'marble'], bureau: ['wood', 'wood'], buanderie: ['concrete', 'tile'], dressing: ['carpet', 'carpet'],
  salle_a_manger: ['wood', 'marble'], bibliotheque: ['carpet', 'carpet'], galerie: ['marble', 'marble'], boutique: ['tile', 'marble'], reserve: ['concrete', 'concrete'],
};
const WARM: Rgb = [1.02, 0.70, 0.41], WHITE: Rgb = [0.92, 0.86, 0.74], SHOP: Rgb = [0.80, 0.90, 0.98];
const COLD = new Set<ModuleId>(['cuisine', 'salle_de_bain', 'buanderie']);

/** Ce que la maison et le lieu public ont en commun pour être dessinés. */
interface Site { id: string; civic: CivicId | null; /** Bâtiment à effacer. */ building: string; storey?: Storey; /** Étage : son plan tourne avec l'immeuble. Absent : le plan est à sa place sur la carte. */ tower?: TowerDef; /** Porte qui reste fermée. */ shut?: boolean; rect: CellRect; interior: CellRect; door: Cell | null; window: Cell | null; /** Du bâtiment fermé. */ height: number; /** Murs du fond. */ tall: number }
/** Ce qu'un étage d'immeuble a de plus qu'une maison. */
interface Storey {
  floor: number; top: boolean; lift: CellRect; stairs: CellRect;
  /** Logements où l'on ne voit rien : leur plafond. */
  lids: CellRect[];
  /** Portes du palier, `out` vers le palier. */
  leaves: { cell: Cell; out: Vec2; leaf: Leaf }[];
  /** Portes du hall, vers la rue et vers la cour. */
  gates: Cell[];
  flats: HomeDef[];
  /** Maison d'un quartier neuf : une porte et une fenêtre sur la rue, ni hall ni palier. */
  house?: true;
  /** Lieu : rideaux baissés, `turn` pour les mettre dans l'axe de leur mur. Absent dans un immeuble. */
  venue?: { shutters: { cell: Cell; turn: number }[]; open: boolean };
}
interface Space { rect: CellRect; floor: Floor; light: Rgb; /** Sans toit : la cour. */ sky: boolean; /** Derrière des barreaux. */ barred: boolean; /** Teintes propres : sol et murs. */ tone?: Color; wall?: Color; /** Sous la verrière. */ glazed?: boolean; /** Salle d'une boîte de nuit. */ club?: boolean }
interface Layout { rooms: Space[]; walls: Cell[]; doors: InteriorLayout['doors']; furniture: Furniture[]; look: Style; /** Seuils des boutiques, sous leur rideau. */ sills?: { cell: Cell; room: Space }[] }

/** Lampes du hall : le lieu le plus chaud de l'immeuble. */
const LOBBY: Rgb = [1.04, 0.70, 0.37];
/** Ambiance d'un lieu, d'après son genre. Absent : les tubes blancs d'un magasin. */
const VENUE_LIGHT: Partial<Record<VenueKind, Rgb>> = { restaurant: [1.0, 0.76, 0.48], hotel: [1.0, 0.80, 0.55], boite: [0.17, 0.09, 0.27], hopital: [0.84, 0.94, 0.98], sport: [0.90, 0.90, 0.88] };
const TUBE: Rgb = [0.84, 0.94, 0.98], LAMP: Rgb = [1.0, 0.80, 0.55], FLOOD: Rgb = [0.62, 0.66, 0.70];
const CIVIC_ROOMS: Record<CivicRoomId, readonly [Floor, Rgb]> = {
  accueil: ['tile', TUBE], bureaux: ['wood', WHITE], interrogatoire: ['concrete', WHITE], garde_a_vue: ['concrete', TUBE], attente: ['marble', LAMP], salle_audience: ['wood', LAMP],
  cellules: ['concrete', TUBE], refectoire: ['tile', WHITE], cour: ['concrete', FLOOD], parloir: ['tile', TUBE], atelier_prison: ['concrete', WHITE], infirmerie_prison: ['tile', TUBE], poste_garde: ['tile', WHITE],
};
const BARRED = new Set<CivicRoomId>(['cellules', 'garde_a_vue']);
const CIVIC_LOOK: Record<CivicId, Style> = {
  commissariat: style('#6d7f88', '#6f5642', '#7f8a8c', '#4b5a68', '#938c7d'),
  tribunal: style('#7d6a53', '#6a4229', '#9a968b', '#64343a', '#a39c8d'),
  prison: style('#737a70', '#6b4d37', '#7b8a84', '#5f5a49', '#8a8577'),
};
/** Hauteur du bâtiment fermé de la prison, et de son mur d'enceinte vu de l'intérieur. */
const PRISON_HIGH = 9, PRISON_WALL = 3.4;
/** Posés au milieu de leur case, jamais poussés contre un mur : des barreaux se raccordent au pas de 1 m. */
const CENTRED = new Set<AssetId>(['grille_cellule', 'porte_grille', 'vitre_parloir', 'banc_muscu', 'table_interrogatoire', 'barre_temoin']);
/** Meubles de lieux : le client en fait le tour, sauf ceux-ci, dos au mur. */
const BACKED = new Set<AssetId>(['lieu_frais', 'lieu_mur_chaussures', 'lieu_casiers', 'lieu_fourneau', 'lieu_porte_coffre']);
const centred = (id: AssetId) => CENTRED.has(id) || (id.startsWith('lieu_') && !BACKED.has(id)) || id === 'vendeur_plateau';
/** Une grille ouverte reste contre les barreaux : elle tourne plus qu'une porte. */
const GATE_OPEN = 1.5;
/** Personnages propres aux lieux publics, demandés avec les meubles. */
const CIVIC_PEOPLE = ['gardien_1', 'detenu_1', 'detenu_2', 'avocat_1'];

// --- Murs et sols ---------------------------------------------------------------------------------

class Shell {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private kind: number[] = [];
  private side: number[] = []; private index: number[] = [];

  private quad(p: readonly (readonly [number, number, number])[], n: readonly [number, number, number], c: Color, kind: number, side: number, base: number): void {
    const o = this.pos.length / 3;
    for (const v of p) { this.pos.push(...v); this.nor.push(...n); this.col.push(c.r, c.g, c.b); this.kind.push(kind); this.side.push(side, base); }
    this.index.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  floor(x0: number, z0: number, x1: number, z1: number, y: number, c: Color, kind: number): void {
    this.quad([[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]], [0, 1, 0], c, kind, WHOLE, 0);
  }
  /** Bande de sol en anneau. */
  ring(x: number, z: number, r0: number, r1: number, y: number, c: Color, kind: number): void {
    const p = (i: number, r: number) => { const a = (i * Math.PI) / 32; return [x + Math.sin(a) * r, y, z + Math.cos(a) * r] as const; };
    for (let i = 0; i < 64; i++) this.quad([p(i, r0), p(i, r1), p(i + 1, r1), p(i + 1, r0)], [0, 1, 0], c, kind, WHOLE, 0);
  }
  /** `side` décide de la hauteur où la boîte est coupée. `paint` : teinte d'une face d'après ce qu'elle regarde. */
  box(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, side: number, paint: Color | ((x: number, z: number) => Color), kind: number = KIND.wall, top: Color = TOP): void {
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    const q = (p: [number, number, number][], n: [number, number, number]) => this.quad(p, n,
      paint instanceof Color ? paint : paint(mx + n[0] * ((x1 - x0) / 2 + AHEAD), mz + n[2] * ((z1 - z0) / 2 + AHEAD)), kind, side, y0);
    q([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
    q([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1]);
    q([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0]);
    q([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]);
    this.quad([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [0, 1, 0], top, KIND.top, side, y0);
  }
  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    for (const [name, list, size] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 3], ['aObj', this.kind, 1], ['aSide', this.side, 2]] as const) {
      g.setAttribute(name, new BufferAttribute(new Float32Array(list), size));
    }
    g.setIndex(this.index);
    return g;
  }
}

/** D'une face de mur au milieu de la pièce d'à côté. */
const AHEAD = 0.6;
const cellKey = (x: number, z: number) => z * 4096 + x;

/** Emprise extérieure, cloisons et sols. Les ouvertures de la porte et de la fenêtre traversent le mur. */
function shellOf(site: Site, plan: Layout, byWindow: boolean): BufferGeometry {
  const s = new Shell(), { look } = plan, { interior: r, rect: outer, tall } = site;
  // Étage : le mur va jusqu'au bord de l'immeuble, et la dalle s'arrête sous lui. Rien ne dépasse.
  const OUT = site.storey ? WALL_OUT : OUTER, rim = site.storey ? 1 - WALL_OUT + 0.02 : 0.1;
  s.floor(outer.cx + rim, outer.cz + rim, outer.cx + outer.w - rim, outer.cz + outer.d - rim, 0.02, SLAB, KIND.concrete);
  s.floor(r.cx, r.cz, r.cx + r.w, r.cz + r.d, 0.026, look.concrete, KIND.concrete);
  for (const { floor, rect, tone } of plan.rooms) {
    s.floor(rect.cx, rect.cz, rect.cx + rect.w, rect.cz + rect.d, 0.032, tone ?? look[floor as keyof Style], KIND[floor]);
  }
  for (const { cell: { cx, cz }, room: { floor, tone } } of plan.sills ?? []) s.floor(cx, cz, cx + 1, cz + 1, 0.032, tone ?? look[floor as keyof Style], KIND[floor]);
  if (plan.rooms.some((q) => q.glazed)) for (const f of plan.furniture) {
    if (f.asset !== 'fontaine') continue;
    const c = rectCenter(f.rect);
    for (const [a, b] of BANDS.radii) s.ring(c.x, c.z, a, b, 0.036, BANDS.tone, KIND.marble);
  }
  // Chaque face prend la teinte de la pièce qu'elle regarde.
  const own = plan.rooms.some((q) => q.wall), paint = (x: number, z: number): Color => (own && plan.rooms.find((q) => inRect({ x, z }, q.rect))?.wall) || look.wall;
  const walls = new Set(plan.walls.map((c) => cellKey(c.cx, c.cz)));
  for (const { cell: { cx, cz }, axis } of plan.doors) {
    // Seuil clair, en travers du mur percé : la porte se lit même battant caché.
    const h = INNER / 2 + 0.06, x = cx + 0.5, z = cz + 0.5;
    s.floor(cx, cz, cx + 1, cz + 1, 0.034, look.wood, KIND.wood);
    if (axis === 'x') s.floor(x - h, cz, x + h, cz + 1, 0.038, STEP, KIND.wood); else s.floor(cx, z - h, cx + 1, z + h, 0.038, STEP, KIND.wood);
  }
  // Cloisons : un poteau par case, un bras vers chaque voisin plein.
  const t = INNER / 2, door = new Map(plan.doors.map((d) => [cellKey(d.cell.cx, d.cell.cz), d.axis]));
  const inside = (x: number, z: number) => x >= r.cx && z >= r.cz && x < r.cx + r.w && z < r.cz + r.d;
  for (const { cx, cz } of plan.walls) {
    const x = cx + 0.5, z = cz + 0.5;
    s.box(x - t, z - t, x + t, z + t, 0, TALL, PARTITION, paint);
    for (const f of FACE) {
      const nx = cx + f.x, nz = cz + f.z;
      if (inside(nx, nz) && !walls.has(cellKey(nx, nz)) && !door.has(cellKey(nx, nz))) continue;
      if (f.x) s.box(f.x > 0 ? x + t : cx, z - t, f.x > 0 ? cx + 1 : x - t, z + t, 0, TALL, PARTITION, paint);
      else s.box(x - t, f.z > 0 ? z + t : cz, x + t, f.z > 0 ? cz + 1 : z - t, 0, TALL, PARTITION, paint);
    }
  }
  // Façades : la face intérieure est au bord des pièces.
  for (let side = 0; side < 4; side++) {
    const f = FACE[side], along = f.x ? r.cz : r.cx, length = f.x ? r.d : r.w;
    const line = f.x > 0 ? r.cx + r.w : f.x < 0 ? r.cx : f.z > 0 ? r.cz + r.d : r.cz, sign = f.x || f.z;
    const wall = (a: number, b: number, y0: number, y1: number, c?: Color, thick = OUT, back = 0): void => {
      if (b - a < 0.01) return;
      // Une façade longe plusieurs pièces : un tronçon par teinte.
      if (!c && own) {
        const tone = (n: number) => (f.x ? paint(line - sign * AHEAD, n + 0.5) : paint(n + 0.5, line - sign * AHEAD));
        for (let n = Math.floor(a) + 1; n < b - 0.01; n++) if (tone(n) !== tone(n - 1)) { wall(a, n, y0, y1); wall(n, b, y0, y1); return; }
      }
      const p = line + sign * back, q = line + sign * (back + thick), lo = Math.min(p, q), hi = Math.max(p, q);
      if (f.x) s.box(lo, a, hi, b, y0, y1, side, c ?? paint); else s.box(a, lo, b, hi, y0, y1, side, c ?? paint);
    };
    const gaps = [...(site.storey?.gates ?? (site.door ? [site.door] : [])).map((cell) => ({ cell, door: true })), ...(site.window ? [{ cell: site.window, door: false }] : [])].filter(({ cell }) => (
      f.x ? cell.cx === (f.x > 0 ? r.cx + r.w : r.cx - 1) : cell.cz === (f.z > 0 ? r.cz + r.d : r.cz - 1)))
      .map(({ cell, door: d }) => ({ at: f.x ? cell.cz : cell.cx, door: d })).sort((a, b) => a.at - b.at);
    let from = along - OUT;
    for (const g of gaps) {
      wall(from, g.at, 0, tall);
      wall(g.at, g.at + 1, LINTEL, tall);
      if (!g.door) {
        wall(g.at, g.at + 1, 0, byWindow ? 0.3 : SILL);
        if (!byWindow) wall(g.at + 0.04, g.at + 0.96, SILL, LINTEL, GLASS, 0.05, OUTER / 2);
      } else {
        const a = line, b = line + sign, lo = Math.min(a, b), hi = Math.max(a, b);
        if (f.x) s.floor(lo, g.at, hi, g.at + 1, 0.036, STEP, KIND.wood); else s.floor(g.at, lo, g.at + 1, hi, 0.036, STEP, KIND.wood);
      }
      from = g.at + 1;
    }
    wall(from, along + length + OUT, 0, tall);
    // Barbelés : trois fils au-dessus du mur d'enceinte.
    if (site.civic === 'prison') for (const y of [0.14, 0.3, 0.46]) wall(along - OUTER, along + length + OUTER, tall + y, tall + y + 0.04, WIRE, 0.04, OUTER / 2);
  }
  // Chez les voisins, on ne voit rien : leur plafond, sous le bord des murs.
  for (const b of site.storey?.lids ?? []) s.floor(b.cx - 0.3, b.cz - 0.3, b.cx + b.w + 0.3, b.cz + b.d + 0.3, LID, CEILING, KIND.marble);
  return s.geometry();
}

// --- Meubles ----------------------------------------------------------------------------------------

/** Meuble à l'écran : ses morceaux dans le lot commun, -1 s'il n'en a pas. */
interface Piece {
  f: Furniture; x: number; z: number; rotY: number; room: number;
  body: number; neon: number; object: number; ajar: number; /** Écran ou abat-jour éteint, sous la partie qui brille. */ off: number;
  /** Accroché : hauteur entière, et façade qui le porte (-1 = cloison). */
  mural: { y: number; side: number } | null;
  state: string;
}

const PLAIN = new Color(0.86, 0.86, 0.88), LOOT = new Color(1.5, 1.34, 1.1), EMPTY = new Color(0.42, 0.45, 0.52), OFF = new Color(0.2, 0.21, 0.24);
const TINT = new Color();
const ONE = new Vector3(1, 1, 1), Y = new Vector3(0, 1, 0);
const at = (x: number, y: number, z: number, rotY: number, size = ONE) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(Y, rotY), size);

/** Lot d'objets : chaque modèle une fois en mémoire, un seul appel de dessin. */
class Lot {
  readonly mesh: BatchedMesh;
  private ids = new Map<string, number>();
  constructor(models: Map<string, BufferGeometry>, material: MeshLambertMaterial | MeshBasicMaterial, count: number) {
    let v = 0, n = 0;
    for (const g of models.values()) { v += g.attributes.position.count; n += g.index!.count; }
    this.mesh = new BatchedMesh(count, v, n, material);
    this.mesh.frustumCulled = this.mesh.perObjectFrustumCulled = this.mesh.sortObjects = false;
    for (const [key, g] of models) { this.ids.set(key, this.mesh.addGeometry(g)); g.dispose(); }
  }
  has(key: string): boolean { return this.ids.has(key); }
  add(key: string, m: Matrix4, color?: Color): number {
    const id = this.ids.get(key);
    if (id === undefined) return -1;
    const i = this.mesh.addInstance(id);
    this.mesh.setMatrixAt(i, m);
    if (color) this.mesh.setColorAt(i, color);
    return i;
  }
  become(i: number, key: string): void { const id = this.ids.get(key); if (i >= 0 && id !== undefined) this.mesh.setGeometryIdAt(i, id); }
  show(i: number, on: boolean): void { if (i >= 0) this.mesh.setVisibleAt(i, on); }
}

function box(swatch: number): BufferGeometry {
  const g = new BoxGeometry(1, 1, 1), n = g.attributes.position.count;
  g.setAttribute('uv', new BufferAttribute(new Float32Array(n * 2).map((_, i) => ((i % 2 ? Math.floor(swatch / 8) : swatch % 8) + 0.5) / 8), 2));
  g.setAttribute('aObj', new BufferAttribute(new Float32Array(n), 1));
  g.clearGroups();
  return g;
}

/** Porte ou cabine à plusieurs états, tous dans les lots : un seul se montre. */
interface Switch { x: number; z: number; rest: number; near: number; now: number; parts: { solid: number; neon: number }[] }
/** Le logement qu'on fouille, dans le plan ouvert : ses meubles y commencent à `first`. */
interface Flat { id: string; interior: CellRect; door: Cell; first: number; count: number }

interface Open {
  /** Lieu, et ce qui oblige à le redessiner : portes et logements ouverts. */
  key: string;
  site: Site; plan: Layout; switches: Switch[]; flat: Flat | null;
  /** Porte de la salle des coffres, de 0 à 1. */
  vault?: number;
  shell: Mesh; goods: Lot; screens: Lot | null; pieces: Piece[];
  radio: { x: number; z: number; body: number; neon: number } | null;
  /** Dernier instant où quelqu'un d'éveillé était dans la pièce. */
  awake: number[]; /** Lumière de chaque pièce, 0 à 1. */ lit: number[]; litKey: string; /** Part du jour sous la verrière, 0 à 1. */ day?: number; /** Couleurs de la boîte : instant montré. */ beat?: number; /** Cadre de la lumière au sol, gardé : le changer oblige à recalculer la rue autour. */ frame?: CellRect;
  t: number;
}

/** Du milieu de `lieu_table_resto` à celui d'une chaise, en mètres. */
const CHAIR = 0.785;
const NONE: readonly Vec2[] = [];
/** Angle d'un plateau d'exposition : un tour en 40 secondes. */
export const spin = (): number => (U.uTime.value * Math.PI) / 20;

export class Home {
  readonly group = new Group();
  private open: Open | null = null;
  private floorShown: ReturnType<typeof floorShown> | null = null;
  private state: GameState | null = null;
  /** Trajet entre deux étages, tel qu'on le montre : temps passé, durée, fin de la descente du noir. */
  private ride: { t: number; total: number; dark: number; from: Vec2 | null } | null = null;
  /** 0 : l'image. 1 : le noir léger d'un changement d'étage, la cabine restant au milieu. */
  veil = 0;
  private tops: IUniform<number[]> = { value: [TALL, TALL, TALL, TALL, LOW, 9] };
  private walls: MeshLambertMaterial;
  private wood: MeshLambertMaterial;
  private glow: MeshBasicMaterial;

  constructor(private map: MapDef, private lib: Library, private city: City) {
    this.wood = patchMaterial(new MeshLambertMaterial({ map: lib.palette, side: DoubleSide }), 'home');
    this.glow = patchMaterial(new MeshBasicMaterial({ map: lib.palette, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), 'propNeon');
    this.walls = patchMaterial(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), 'shell');
    const patch = this.walls.onBeforeCompile;
    this.walls.onBeforeCompile = (shader, gl) => {
      patch.call(this.walls, shader, gl);
      shader.uniforms.uTops = this.tops;
      // La boîte est coupée à la hauteur de son côté ; ce qui commence plus haut disparaît.
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aSide; uniform float uTops[6]; varying vec2 vPlan;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vPlan = position.xz;
          { float top = uTops[int(aSide.x + .5)]; if (aSide.y > top - .01) transformed = vec3(0., -9., 0.); else transformed.y = min(transformed.y, top); }`);
    };
  }

  /** Bâtiment ouvert et part de l'ouverture, pour effacer ce qui le cache. */
  get shown(): { id: string; civic: boolean; rect: CellRect; door: Vec2 | null; /** Pièces sans toit : il y pleut. */ sky: CellRect[]; t: number; /** Emprise de biais : ce point est-il dedans ? Absent : `rect` suffit. */ holds?: (x: number, z: number) => boolean } | null {
    const o = this.open;
    if (o?.site.tower) return (this.floorShown ??= floorShown(o.site), { ...this.floorShown, t: o.t });
    return o && { id: o.site.building, civic: o.site.civic !== null, rect: o.site.rect, door: o.site.door && cellCenter(o.site.door), sky: o.plan.rooms.filter((r) => r.sky).map((r) => r.rect), t: o.t };
  }

  /** Fontaines du lieu ouvert, à leur vraie place. Null : dehors, celles de la carte. */
  get fountains(): Fountain[] | null {
    const o = this.open, t = o?.site.tower;
    return t ? (this.wet ??= o.pieces.filter((p) => p.f.asset === 'fontaine').map((p) => ({ ...ontoMap(t, { x: p.x, z: p.z }), turn: p.rotY + t.angle }))) : null;
  }
  private wet: Fountain[] | null = null;
  /** Plateaux qui tournent dans le lieu ouvert, à leur vraie place : `live.ts` y tourne la voiture. */
  get turners(): readonly Vec2[] {
    const o = this.open, t = o?.site.tower;
    return t ? (this.spun ??= o.pieces.filter((p) => p.f.asset === 'vendeur_plateau').map((p) => ontoMap(t, { x: p.x, z: p.z }))) : NONE;
  }
  private spun: Vec2[] | null = null;

  /** Emprise du bâtiment ouvert, avec son biais : ses lampes de façade s'effacent avec lui. */
  get box(): { x: number; z: number; angle: number; w: number; d: number } | null {
    const o = this.open;
    if (!o || o.site.civic === 'prison') return null;
    const { rect: r, tower: t } = o.site, c = rectCenter(r), p = t ? ontoMap(t, c) : c;
    return { x: p.x, z: p.z, angle: t?.angle ?? 0, w: r.w, d: r.d };
  }
  /** Un lieu ouvert au public, à ses heures. */
  get busy(): boolean { return this.open?.site.storey?.venue?.open === true; }
  /** Étage montré, comme `Vec2.level`. 0 dans une maison ou un lieu public. */
  get level(): number { const s = this.open?.site.storey; return s ? INSIDE + s.floor : 0; }
  /** Ce lieu est-il à l'image ? Maison, lieu public, ou logement du palier où il se tient. */
  holds(id: string): boolean {
    const s = this.open?.site;
    return !!s && (id === s.building || (!!s.storey && id.startsWith(`${s.id}/`)));
  }

  /** Au chargement : ouvre une maison le temps de `compile`, pour que la première porte ne fige pas l'image. */
  warm(compile: () => void): void {
    const { homes } = this.map;
    // Une maison riche : tous les genres de sol, des écrans et des vitrines.
    const home = homes.find((h) => h.level === 'luxe') ?? homes[0];
    if (!home) return;
    this.build(home.id, home.id, false, false);
    compile();
    this.close();
  }

  /**
   * `dir` : du sol vers la caméra. `focus` : ce que la caméra regarde. `hero` : le personnage. `threat` : quelqu'un lui en veut, à son étage.
   */
  update(frame: Frame | null, dir: Vector3, dt: number, focus: Vec2, hero: Vec2 | null, threat: boolean): void {
    const state = (this.state = frame?.state.mission ? frame.state : null), active = state?.homes.active ?? null;
    const civic = V4_OPEN && state ? civicOf(state) : null;
    // Arrêté ou détenu : il va entrer dans l'un d'eux, ses meubles arrivent d'avance.
    if (V4_OPEN && frame && (civic || frame.state.player.status.kind !== 'libre')) this.lib.fetch(this.needs(civic));
    const upstairs = state && sheetOf(state, this.map);
    const way: EntryWay | null = active?.enteredBy ?? null, wanted = civic ?? (upstairs ? `${upstairs.tower.id}/${upstairs.sheet.floor}` : way ? active!.homeId : null);
    const set = civic || !wanted ? null : upstairs ? this.needsOfTower(upstairs.tower) : this.needsOfHome(wanted);
    if (upstairs) this.lib.fetch(set!); else if (active) this.lib.fetch(this.needsOfHome(active.homeId)); else if (state) this.approach(focus);
    const ready = !wanted || this.lib.ready(civic ? this.needs(civic) : set!);
    const key = upstairs ? `${wanted}|${this.doorsKey(state!, upstairs.tower, upstairs.sheet.floor)}` : wanted, { open: was } = this;
    for (const e of frame?.events ?? []) if (e.type === 'floor_changed') this.board(e.by, Math.abs((e.to ?? 0) - (e.from ?? 0)), hero);
    if (was && was.key !== key) {
      // D'un étage à l'autre, ou d'un étage à la cour : l'ancien reste jusqu'au noir, et jusqu'à ce que le nouveau soit prêt.
      const lifted = was.site.tower && was.site.id !== wanted && (upstairs?.tower.id === was.site.building || (!wanted && was.site.storey!.floor > 0));
      if (lifted) {
        this.ride ??= { t: 0, total: HOP, dark: DIM, from: hero };
        if (this.ride.t >= this.ride.dark && ready) { this.close(); if (wanted) this.show(wanted, key!, false, false); }
      } else if (wanted === was.site.id) {
        // Une porte du palier s'ouvre ou se referme : même étage, même ouverture.
        this.close();
        this.show(wanted, key!, false, false, was.t);
      } else if (wanted) this.close();
    }
    if (!this.open && wanted && ready && !this.ride) this.show(wanted, key!, civic !== null, way === 'fenetre', 0);
    this.travel(dt, hero, threat, this.open?.key === (key ?? undefined) || !wanted);
    const o = this.open;
    if (!o) return;
    if (!state) { this.close(); return; }
    const here = !!wanted && o.key === key, going = !wanted && !this.ride;
    o.t = Math.min(1, Math.max(0, o.t + (going ? -dt : dt) / OPEN_TIME));
    if (o.t <= 0 && going) { this.close(); return; }
    // Le bâtiment est tranché de haut en bas, puis il repousse.
    const s = o.t * o.t * (3 - 2 * o.t);
    U.uHome.value.y = o.t >= 1 ? -1 : (o.site.height + 0.5) * (1 - s);
    const k = 1 - Math.exp(-dt * 8);
    const cut = this.tops.value, a = o.site.tower?.angle ?? 0, dx = dir.x * Math.cos(a) - dir.z * Math.sin(a), dz = dir.x * Math.sin(a) + dir.z * Math.cos(a);
    let turned = false;
    for (let side = 0; side < 4; side++) {
      const goal = FACE[side].x * dx + FACE[side].z * dz > 0.05 ? LOW : o.site.tall + (o.site.civic === 'prison' ? 0.6 : 0), was = cut[side];
      cut[side] = Math.abs(goal - was) < 0.01 || o.t < 0.05 ? goal : was + (goal - was) * k;
      if (cut[side] !== was) turned = true;
    }
    if (turned) this.hang(o);
    if (this.turners.length) for (const p of o.pieces) if (p.f.asset === 'vendeur_plateau' && p.object >= 0) o.goods.mesh.setMatrixAt(p.object, at(p.x, 0, p.z, p.rotY + spin()));
    this.unlock(o, state, dt);
    if (here) { this.dress(o, civic ? null : active, frame!); this.answer(o, state); }
  }

  /** La porte ronde de la banque tourne quand la salle des coffres est ouverte. Lieu rouvert ensuite : elle l'est déjà. */
  private unlock(o: Open, state: GameState, dt: number): void {
    if (!o.site.tower || !o.pieces.some((p) => p.f.asset === ROUND)) return;
    const goal = state.mission!.containers.some((c) => c.opened && isVault(state, this.map, c)) ? 1 : 0, was = o.vault;
    if (was === goal) return;
    o.vault = was === undefined ? goal : Math.min(1, Math.max(0, was + Math.sign(goal - was) * (dt / VAULT_TIME)));
    const s = o.vault * o.vault * (3 - 2 * o.vault), hinge = this.lib.model(ROUND).parts.find((p) => p.node === 'porte')?.pivot;
    if (hinge) for (const p of o.pieces) if (p.f.asset === ROUND && p.object >= 0) o.goods.mesh.setMatrixAt(p.object, at(p.x, 0, p.z, p.rotY).multiply(hinge).multiply(at(0, 0, 0, -VAULT * s)).multiply(hinge.clone().invert()));
  }

  /** Il change d'étage : combien de temps le montrer. */
  private board(by: FloorWay, floors: number, hero: Vec2 | null): void {
    if (by === 'porte' || by === 'cour') return;
    this.ride = by === 'ascenseur' ? { t: 0, total: Math.min(LIFT_MAX, LIFT_SHUT + LIFT_BASE + LIFT_FLOOR * floors), dark: LIFT_SHUT, from: hero } : { t: 0, total: HOP, dark: DIM, from: hero };
  }
  /** `there` : ce qui doit être à l'image y est. */
  private travel(dt: number, hero: Vec2 | null, threat: boolean, there: boolean): void {
    const r = this.ride;
    if (!r) { this.veil = 0; return; }
    r.t += Math.min(dt, 0.05);
    if (threat || (hero && r.from && Math.hypot(hero.x - r.from.x, hero.z - r.from.z) > WALKED)) { r.dark = Math.min(r.dark, DIM); r.total = Math.min(r.total, Math.max(HOP, r.t + CLEAR)); }
    // Le modèle manque encore : le noir léger attend. Il attend rarement, tout l'immeuble est demandé dès qu'on approche.
    if (!there && r.t > r.total - CLEAR) r.total = r.t + CLEAR;
    const k = Math.min(1, r.t / r.dark, (r.total - r.t) / CLEAR);
    this.veil = k <= 0 ? 0 : k * k * (3 - 2 * k);
    if (r.t >= r.total) { this.ride = null; this.veil = 0; }
  }

  /** Il arrive près d'un immeuble : ses modèles viennent un par un, pour qu'aucune image n'en souffre. */
  private approach(focus: Vec2): void {
    const t = this.map.towers.find((o) => Math.abs(o.center.x - focus.x) < NEARBY && Math.abs(o.center.z - focus.z) < NEARBY);
    if (!t) return;
    for (const id of this.needsOfTower(t)) if (!this.lib.ready([id])) { this.lib.fetch([id]); return; }
  }
  private needsOfTower(t: TowerDef): Set<string> {
    let set = this.needed.get(t.id);
    if (!set) this.needed.set(t.id, (set = new Set([...Array.from({ length: t.floors + 1 }, (_, i) => sheetLayout(t, i).furniture.map((f) => f.asset as string)).flat(), ...(t.house ? [] : t.venue && !t.floors ? ['imm_porte_hall'] : [...STOREY_MODELS, FLAT_DOOR[t.level], FLAT_DOOR.luxe]), ...(t.venue ? ['lieu_rideau'] : [])])));
    return set;
  }
  private needsOfHome(id: string): Set<string> {
    let set = this.needed.get(id);
    if (!set) this.needed.set(id, (set = new Set(interiorOf(this.map, id)?.furniture.map((f) => f.asset as string))));
    return set;
  }

  /** On voit chez lui : il y est entré, il en a la clé, ou c'est sa chambre d'hôtel. */
  private seen(state: GameState, id: string): boolean { return (state.homes.active?.homeId === id && state.homes.active.enteredBy !== null) || hasHomeKey(state, id) || mayEnter(state, id); }
  private leafOf(state: GameState, id: string, open: boolean): Leaf { return !open ? SHUT : this.seen(state, id) ? WIDE : doorState(state, id) !== 'fermee' ? CRACKED : SHUT; }
  private doorsKey(state: GameState, tower: TowerDef, floor: number): string {
    const shops = tower.venue ? `${venueOpen(state, tower.id)}${this.shopsShut(state, tower, floor).map((s) => s.id).join()}` : '';
    return `${shops}${sheetLayout(tower, floor).flats.map((f) => this.leafOf(state, f.id, f.open)).join('')}${sheetLayout(tower, floor, state.homes.added).furniture.length}`;
  }
  /** Boutiques d'un lieu dont le rideau est baissé : fermées, et pas encore forcées. */
  private shopsShut(state: GameState, tower: TowerDef, floor: number): VenueShop[] {
    if (venueOpen(state, tower.id)) return [];
    return (sheetLayout(tower, floor).venue?.shops ?? []).filter((s) => s.shutter.length && !this.seen(state, s.home.id) && doorState(state, s.home.id) === 'fermee');
  }
  private show(id: string, key: string, civic: boolean, byWindow: boolean, t = 1): void {
    this.build(id, key, civic, byWindow);
    if (this.open) this.open.t = t;
  }

  /** Portes du hall et cabine : ouvertes devant celui qui s'y tient. */
  private answer(o: Open, state: GameState): void {
    if (!o.switches.length) return;
    const goal = o.switches.map((s) => s.rest), { tower, storey } = o.site;
    for (const u of state.mission!.units) {
      if (floorOf(u.pos) !== storey!.floor || u.life !== 'actif' || !u.visible) continue;
      const p = ontoPlan(tower!, u.pos);
      o.switches.forEach((s, i) => { if (Math.hypot(p.x - s.x, p.z - s.z) < OPENS_AT) goal[i] = s.near; });
    }
    o.switches.forEach((s, i) => { if (s.now !== goal[i]) { s.now = goal[i]; s.parts.forEach((q, k) => { o.goods.show(q.solid, k === goal[i]); o.screens?.show(q.neon, k === goal[i]); }); } });
  }

  private needed = new Map<string, Set<string>>();
  /** Modèles d'un lieu public, ou de tous. */
  private needs(id: CivicId | null): Set<string> {
    let set = this.needed.get(id ?? '');
    if (!set) this.needed.set(id ?? '', (set = new Set([...(id ? [id] : CIVIC_IDS).flatMap((c) => civicLayout(c).furniture.map((f) => f.asset as string)), 'porte_grille', ...CIVIC_PEOPLE])));
    return set;
  }

  /** Un étage d'immeuble : `<immeuble>/<étage>`. */
  private readFloor(id: string): { site: Site; plan: Layout } | null {
    const cut = id.lastIndexOf('/'), tower = cut < 0 ? null : towerById(this.map, id.slice(0, cut)), house = tower && this.map.buildings.find((b) => b.id === tower.id);
    if (!tower || !house) return null;
    const { state } = this, n = Number(id.slice(cut + 1)), plan = sheetLayout(tower, n, state?.homes.added), rich = tower.level === 'aise' || tower.level === 'luxe';
    // Une maison n'a pas de palier : qui est sur sa nappe est chez elle, et la voit.
    const states = plan.flats.map(({ id: flat, home, open }) => ({ home, leaf: tower.house ? WIDE : state ? this.leafOf(state, flat, open) : SHUT }));
    // Un logement où il n'est pas entré : ni ses pièces, ni ses meubles.
    const lids = states.filter((f) => f.leaf !== WIDE).map((f) => f.home.interior), hid = (r: CellRect) => lids.some((l) => inRect(rectCenter(r), l)), cellHid = (c: Cell) => lids.some((l) => inRect(cellCenter(c), l));
    const kind = tower.venue ? VENUES[tower.id].kind : null;
    const own = (module: ModuleId, rect: CellRect): Partial<Space> => {
      if (!kind) return {};
      const shop = plan.venue?.shops.find((s) => inRect(rectCenter(rect), s.home.interior))?.id ?? null, d = decorOf(kind, module, shop);
      return { ...(d.floor && { floor: d.floor }), ...(d.light && { light: d.light }), tone: d.tone, wall: d.wall, glazed: kind === 'galerie' && !shop && module === 'entree', club: kind === 'boite' && !!d.wall };
    };
    const rooms = plan.rooms.filter((r) => !hid(r.rect)).map(({ module, rect }): Space => ({ rect, floor: module !== 'entree' ? FLOORS[module][rich ? 1 : 0] : n === 0 && rich ? 'marble' : 'tile', light: tower.venue ? (module === 'chambre' ? WARM : module === 'reserve' ? SHOP : VENUE_LIGHT[VENUES[tower.id].kind] ?? SHOP) : module === 'entree' ? (n === 0 ? LOBBY : LAMP) : COLD.has(module) ? WHITE : WARM, sky: false, barred: false, ...own(module, rect) }));
    const doors = new Set(states.map((f) => cellKey(f.home.door.cx, f.home.door.cz)));
    // Rideaux : le mur s'ouvre là où ils descendent.
    const shops = tower.venue ? plan.venue?.shops ?? [] : [];
    for (const s of shops) for (const c of s.shutter) doors.add(cellKey(c.cx, c.cz));
    const venue = tower.venue ? {
      open: !state || venueOpen(state, tower.id),
      shutters: (state ? this.shopsShut(state, tower, n) : []).flatMap(({ shutter }) => shutter.map((cell) => ({ cell, turn: shutter.some((c) => c.cz !== cell.cz) ? Math.PI / 2 : 0 }))),
    } : undefined;
    const leaves = (tower.house ? [] : states).map(({ home: { door, interior: r }, leaf }) => ({ cell: door, leaf, out: { x: door.cx < r.cx ? -1 : door.cx >= r.cx + r.w ? 1 : 0, z: door.cz < r.cz ? -1 : door.cz >= r.cz + r.d ? 1 : 0 } }));
    return {
      site: {
        id, civic: null, building: tower.id, tower, rect: tower.rect, interior: plan.interior, door: plan.exit?.cell ?? null, window: tower.house ? states[0].home.window : null, height: ASSETS[house.asset].size[1], tall: TALL, shut: !tower.house,
        storey: { floor: n, top: n === tower.floors, lift: plan.lift.rect, stairs: plan.stairs.rect, lids, leaves, gates: [plan.exit, plan.back].flatMap((g) => (g ? [g.cell] : [])), flats: [...states.filter((f) => f.leaf === WIDE).map((f) => f.home), ...shops.map((s) => s.home)], house: tower.house, venue },
      },
      plan: {
        rooms, sills: shops.flatMap((s) => { const room = rooms.find((q) => inRect(rectCenter(q.rect), s.home.interior)); return room ? s.shutter.map((cell) => ({ cell, room })) : []; }),
        walls: plan.walls.filter((c) => !cellHid(c) && !doors.has(cellKey(c.cx, c.cz))), look: STYLES[tower.level], furniture: plan.furniture.filter((f) => !hid(f.rect)),
        doors: [...plan.doors.filter((d) => !cellHid(d.cell) && !doors.has(cellKey(d.cell.cx, d.cell.cz))), ...leaves.map((l) => ({ cell: l.cell, axis: l.out.x ? ('x' as const) : ('z' as const) }))],
      },
    };
  }

  private read(id: string, civic: boolean): { site: Site; plan: Layout } | null {
    const { map } = this;
    const floor = civic ? null : this.readFloor(id);
    if (floor) return floor;
    if (!civic) {
      const home = homeById(map, id), plan = interiorOf(map, id), house = map.buildings.find((b) => b.id === id);
      if (!home || !plan || !house) return null;
      const rich = plan.level === 'aise' || plan.level === 'luxe';
      const rooms = plan.rooms.map(({ module, rect }): Space => ({ rect, floor: FLOORS[module][rich ? 1 : 0], light: home.kind === 'commerce' ? SHOP : COLD.has(module) ? WHITE : WARM, sky: false, barred: false }));
      return { site: { id, civic: null, building: id, rect: house.rect, interior: home.interior, door: home.door, window: home.window, height: ASSETS[house.asset].size[1], tall: TALL }, plan: { rooms, walls: plan.walls, doors: plan.doors, furniture: plan.furniture, look: STYLES[plan.level] } };
    }
    const def = map.civics.find((c) => c.id === id);
    if (!def) return null;
    const plan = civicLayout(def.id), house = map.buildings.find((b) => b.id === def.buildingId), jail = def.id === 'prison';
    if (!plan.rooms.length) return null;
    const rooms = plan.rooms.map(({ room, rect }): Space => ({ rect, floor: CIVIC_ROOMS[room][0], light: CIVIC_ROOMS[room][1], sky: room === 'cour', barred: BARRED.has(room) }));
    return {
      site: { id, civic: def.id, building: id, shut: true, rect: def.rect, interior: def.interior, door: def.door, window: null, height: house ? ASSETS[house.asset].size[1] : PRISON_HIGH, tall: jail ? PRISON_WALL : TALL },
      plan: { rooms, walls: plan.walls, doors: plan.doors, furniture: plan.furniture.map((f) => ({ ...f, loot: null })), look: CIVIC_LOOK[def.id] },
    };
  }

  private build(id: string, key: string, civic: boolean, byWindow: boolean): void {
    const { lib } = this, found = this.read(id, civic);
    if (!found) return;
    const { site, plan } = found, walls = new Set(plan.walls.map((c) => cellKey(c.cx, c.cz))), { interior: r } = site;
    const beyond = (c: Cell) => c.cx < r.cx || c.cz < r.cz || c.cx >= r.cx + r.w || c.cz >= r.cz + r.d;
    const roomOf = (p: Vec2) => plan.rooms.findIndex((q) => inRect(p, q.rect));

    const solid = new Map<string, BufferGeometry>(), bright = new Map<string, BufferGeometry>();
    const learn = (key: string, p: Partial<Placed> & { asset: AssetId }) => {
      if (solid.has(key) || bright.has(key)) return;
      const m = new Merger(lib);
      m.add({ x: 0, z: 0, rotY: 0, ...p });
      const a = Merger.geometry(m.palette), b = Merger.geometry(m.neon);
      if (a) solid.set(key, a);
      if (b) { bright.set(key, b); solid.set(`${key}-`, b.clone()); }
    };
    const nodes = (id: AssetId) => new Set(lib.model(id).parts.map((p) => p.node));
    for (const { asset } of plan.furniture) {
      // La porte ronde tourne à part, d'un seul mouvement.
      if (asset === ROUND) { learn(asset, { asset, without: 'porte' }); learn(`${asset}*`, { asset, only: 'porte' }); continue; }
      const has = nodes(asset);
      learn(asset, { asset, without: has.has('plateau') ? 'plateau' : 'objet' });
      if (has.has('plateau')) learn(`${asset}*`, { asset, only: 'plateau' });
      if (has.has('porte') || has.has('couvercle') || has.has('rideau')) learn(`${asset}+`, { asset, open: 1, without: 'objet' });
      if (has.has('objet')) learn(`${asset}*`, { asset, only: 'objet' });
    }
    learn('porte_interieure', { asset: 'porte_interieure' });
    const { storey } = site;
    if (storey) {
      if (storey.lift.w) for (const asset of ['imm_ascenseur_ferme', 'imm_ascenseur_ouvert', stairsOf(storey)] as const) learn(asset, { asset });
      // Coupé comme les cloisons : entier, il cacherait l'allée.
      if (storey.venue?.shutters.length) learn('lieu_rideau:', { asset: 'lieu_rideau', tall: LOW / ASSETS.lieu_rideau.size[1] });
      const doors = storey.house ? [] : storey.floor ? new Set(storey.leaves.map((l, i) => this.doorOf(site, i))) : (['imm_porte_hall'] as const);
      for (const asset of doors) for (const leaf of [SHUT, CRACKED, WIDE] as const) learn(`${asset}:${leaf}`, { asset, open: SWING[leaf] });
    }
    if (civic) learn('porte_grille', { asset: 'porte_grille' });
    else learn('radio', { asset: 'radio' });
    // Tiroir tiré et battant entrouvert, pour les meubles sans pièce mobile.
    solid.set('tiroir', box(21));

    const count = plan.furniture.length * 4 + plan.doors.length + 4 + 12 + (storey?.venue?.shutters.length ?? 0);
    const goods = new Lot(solid, this.wood, count), screens = bright.size ? new Lot(bright, this.glow, plan.furniture.length + 2 + 12) : null;
    goods.mesh.castShadow = goods.mesh.receiveShadow = true;

    const pieces = plan.furniture.filter((f) => f.asset !== 'porte_grille').map((f): Piece => {
      const c = rectCenter(f.rect), face = FACE[f.rot], [, , depth] = ASSETS[f.asset].size, mural = MURAL[f.asset];
      const deep = face.x ? f.rect.w : f.rect.d;
      // Cases juste derrière : façade, cloison, ou rien.
      let outside = -1, partition = true;
      for (let z = f.rect.cz; z < f.rect.cz + f.rect.d; z++) for (let x = f.rect.cx; x < f.rect.cx + f.rect.w; x++) {
        const b = { cx: x - face.x, cz: z - face.z };
        if (inRect({ x: b.cx + 0.5, z: b.cz + 0.5 }, f.rect)) continue;
        if (beyond(b)) outside = (f.rot + 2) % 4; else if (!walls.has(cellKey(b.cx, b.cz))) partition = false;
      }
      const back = FLAT.has(f.asset) || centred(f.asset) || (outside < 0 && !partition) ? 0 : deep / 2 - depth / 2 - 0.02 + (outside < 0 ? (1 - INNER) / 2 : 0);
      const x = c.x - face.x * back, z = c.z - face.z * back, rotY = (f.rot * Math.PI) / 2, m = at(x, FLAT.has(f.asset) && f.asset !== 'tapis' ? 0.036 : 0, z, rotY);
      const p: Piece = { f, x, z, rotY, room: roomOf(c), body: -1, neon: -1, object: -1, ajar: -1, off: -1, mural: mural === undefined ? null : { y: mural, side: outside }, state: '' };
      p.body = goods.add(f.asset, m, PLAIN);
      p.neon = screens?.add(f.asset, m) ?? -1;
      p.off = goods.add(`${f.asset}-`, m, OFF);
      p.object = goods.add(`${f.asset}*`, m);
      if (f.loot && !AJAR.has(f.asset) && !goods.has(`${f.asset}+`) && !goods.has(`${f.asset}*`)) {
        const [w, h, d] = ASSETS[f.asset].size;
        // Bas : un tiroir dépasse. Haut : un battant bâille.
        if (h < 1.35) p.ajar = goods.add('tiroir', m.clone().multiply(at(0, h * 0.62, d / 2 + 0.13, 0, new Vector3(Math.min(1, w * 0.72), 0.17, 0.3))));
        else {
          const leaf = Math.min(0.6, w * 0.48);
          p.ajar = goods.add('tiroir', m.clone().multiply(at(-w / 2 + 0.03, h * 0.5, d / 2, 0)).multiply(at(0, 0, 0, -1.15)).multiply(at(leaf / 2, 0, 0, 0, new Vector3(leaf, h * 0.86, 0.04))));
        }
        goods.show(p.ajar, false);
      }
      return p;
    });

    // Battants : charnière au bord de l'ouverture, ouverts dans la pièce qui suit.
    const leaf = lib.model('porte_interieure').parts.flatMap((p) => [...p.pos].filter((_, i) => i % 3 === 0));
    const hand = leaf.reduce((sum, v) => sum + v, 0) >= 0 ? 1 : -1;
    const hinge = (x: number, z: number, wall: number) => goods.add('porte_interieure', at(x, 0.03, z, wall - hand * 1.745), PLAIN);
    // Grille : même charnière qu'une porte, ouverte dans l'axe du passage.
    const gate = (cx: number, cz: number, rot: number) => goods.add('porte_grille', at(rot % 2 ? cx + 0.5 : cx + 0.03, 0.02, rot % 2 ? cz + 0.97 : cz + 0.5, (rot % 2 ? Math.PI / 2 : 0) - GATE_OPEN), PLAIN);
    for (const f of plan.furniture) if (f.asset === 'porte_grille') gate(f.rect.cx, f.rect.cz, f.rot);
    for (const { cell: { cx, cz }, axis } of plan.doors) {
      if (storey?.leaves.some((l) => l.cell.cx === cx && l.cell.cz === cz)) continue;
      // À 0 le battant ferme un mur le long de X, à -90° un mur le long de Z.
      if (plan.rooms.some((q) => q.barred && inRect({ x: cx + 0.5, z: cz + 0.5 }, { cx: q.rect.cx - 1, cz: q.rect.cz - 1, w: q.rect.w + 2, d: q.rect.d + 2 }))) gate(cx, cz, axis === 'z' ? 0 : 1);
      else if (axis === 'z') hinge(hand > 0 ? cx + 0.03 : cx + 0.97, cz + 0.5, 0); else hinge(cx + 0.5, hand > 0 ? cz + 0.03 : cz + 0.97, -Math.PI / 2);
    }
    const switches: Switch[] = [];
    if (storey) {
      const { lift: l, stairs: t } = storey, a = rectCenter(l), b = rectCenter(t), to = Math.atan2(Math.sign(b.x - a.x), Math.sign(b.z - a.z));
      const put = (key: string, m: Matrix4) => ({ solid: goods.add(key, m, PLAIN), neon: screens?.add(key, m) ?? -1 });
      /** Un modèle par état : celui du repos, et celui qui s'ouvre devant quelqu'un. */
      const swap = (x: number, z: number, m: Matrix4, keys: string[], rest: number, near: number) => {
        const parts = keys.map((key) => put(key, m));
        parts.forEach((q, i) => { goods.show(q.solid, i === rest); screens?.show(q.neon, i === rest); });
        switches.push({ x, z, rest, near, now: rest, parts });
      };
      if (l.w) swap(a.x + Math.sin(to) * 1.5, a.z + Math.cos(to) * 1.5, at(a.x, 0.034, a.z, to), ['imm_ascenseur_ferme', 'imm_ascenseur_ouvert'], 0, 1);
      if (t.w) put(stairsOf(storey), at(b.x, 0.034, b.z, to + Math.PI));
      for (const { cell, turn } of storey.venue?.shutters ?? []) put('lieu_rideau:', at(cell.cx + 0.5, 0.036, cell.cz + 0.5, turn));
      storey.leaves.forEach(({ cell, out, leaf }, i) => put(`${this.doorOf(site, i)}:${leaf}`, at(cell.cx + 0.5 + out.x * 0.15, 0.036, cell.cz + 0.5 + out.z * 0.15, Math.atan2(out.x, out.z))));
      if (!storey.house) storey.gates.forEach((cell, i) => {
        const out = { x: cell.cx < r.cx ? -1 : cell.cx >= r.cx + r.w ? 1 : 0, z: cell.cz < r.cz ? -1 : cell.cz >= r.cz + r.d ? 1 : 0 }, c = cellCenter(cell);
        const forced = i === 0 && !!this.state && towerDoor(this.state, site.tower!) === 'forcee';
        swap(c.x - out.x, c.z - out.z, at(c.x - out.x * 0.2, 0.036, c.z - out.z * 0.2, Math.atan2(out.x, out.z)), [SHUT, CRACKED, WIDE].map((leaf) => `imm_porte_hall:${leaf}`), forced ? CRACKED : SHUT, WIDE);
      });
    }
    if (site.door && (!storey || storey.house)) {
    const front = site.door, side = front.cz >= r.cz + r.d ? 0 : front.cx >= r.cx + r.w ? 1 : front.cz < r.cz ? 2 : 3, inward = FACE[(side + 2) % 4];
    const turn = (side * Math.PI) / 2 + Math.PI, edge = { x: front.cx + 0.5 + inward.x * 0.5, z: front.cz + 0.5 + inward.z * 0.5 };
    // Maison : la porte qu'il vient de pousser. Lieu public : elle ferme.
    goods.add('porte_interieure', at(edge.x - Math.cos(turn) * hand * 0.47, 0.03, edge.z + Math.sin(turn) * hand * 0.47, site.shut ? turn : turn - hand * 1.745), PLAIN);
    }

    const shell = new Mesh(shellOf(site, plan, byWindow), this.walls);
    shell.castShadow = false;
    shell.receiveShadow = true;
    shell.frustumCulled = false;
    this.group.add(shell, goods.mesh);
    if (screens) this.group.add(screens.mesh);
    // Tout l'étage tourne d'un bloc avec l'immeuble.
    const { tower } = site, origin = tower ? ontoMap(tower, { x: 0, z: 0 }) : { x: 0, z: 0 };
    this.group.position.set(origin.x, 0, origin.z);
    this.group.rotation.y = tower?.angle ?? 0;

    const flat = civic ? null : this.flatOf(site, plan), own = flat ? pieces.filter((p) => p.f.index >= flat.first && p.f.index < flat.first + flat.count) : pieces;
    // Même meuble que le son (`src/audio/home.ts`) : le premier meuble de télévision, sinon le premier meuble bas.
    const stand = civic || (storey && !flat) ? undefined : own.find((p) => p.f.asset.startsWith('meuble_tv')) ?? own.find((p) => p.f.cover === 'basse');
    const spot = stand && this.shelf(stand.f.asset);
    const radio = stand && spot ? { x: stand.x, z: stand.z, body: -1, neon: -1 } : null;
    if (radio) {
      const m = at(stand!.x, 0, stand!.z, stand!.rotY).multiply(at(spot!.x, spot!.y, 0.02, 0));
      radio.x = m.elements[12]; radio.z = m.elements[14];
      radio.body = goods.add('radio', m, PLAIN);
      radio.neon = screens?.add('radio', m) ?? -1;
    }
    this.open = {
      key, site, plan, switches, flat, shell, goods, screens, pieces, radio,
      awake: plan.rooms.map(() => -Infinity), lit: plan.rooms.map(() => 0), litKey: '-', t: 0,
    };
    this.city.openHome(site.building);
    this.hang(this.open);
  }

  /** Le logement où il est entré. */
  private flatOf({ id, interior, door, storey }: Site, plan: Layout): Flat | null {
    const count = (home: string) => interiorOf(this.map, home)?.furniture.length ?? 0;
    if (!storey) return door && { id, interior, door, first: 0, count: Infinity };
    const home = storey.flats.find((f) => f.id === this.state?.homes.active?.homeId), first = home && plan.furniture.find((f) => inRect(rectCenter(f.rect), home.interior));
    return home ? { id: home.id, interior: home.interior, door: home.door, first: first?.index ?? 0, count: count(home.id) } : null;
  }
  /** Le grand appartement du dernier étage a une porte de luxe. */
  private doorOf({ id, tower }: Site, i: number): AssetId {
    const cut = id.lastIndexOf('/');
    return FLAT_DOOR[sheetLayout(tower!, Number(id.slice(cut + 1))).flats[i].home.level];
  }

  /** Où poser la radio sur ce modèle : la place libre la plus basse du dessus, au milieu ou vers un bout. */
  private shelf(asset: AssetId): { x: number; y: number } {
    const { parts } = this.lib.model(asset), end = ASSETS[asset].size[0] / 2 - 0.2;
    const top = (x: number, z: number) => {
      let y = 0;
      for (const p of parts) for (let i = 0; i < p.index.length; i += 3) {
        const [a, b, c] = [p.index[i] * 3, p.index[i + 1] * 3, p.index[i + 2] * 3], v = p.pos, m = p.pivot.elements;
        const ax = v[a] + m[12] - x, az = v[a + 2] + m[14] - z, bx = v[b] + m[12] - x, bz = v[b + 2] + m[14] - z, cx = v[c] + m[12] - x, cz = v[c + 2] + m[14] - z;
        const u = bx * cz - cx * bz, w = cx * az - ax * cz, q = ax * bz - bx * az;
        if ((u < 0 || w < 0 || q < 0) && (u > 0 || w > 0 || q > 0)) continue;
        const sum = u + w + q;
        if (Math.abs(sum) > 1e-9) y = Math.max(y, (u * v[a + 1] + w * v[b + 1] + q * v[c + 1]) / sum + m[13]);
      }
      return y;
    };
    return [0, -end, end].map((x) => ({ x, y: Math.max(...[-0.16, 0, 0.16].flatMap((dx) => [-0.05, 0.09].map((z) => top(x + dx, z)))) }))
      .reduce((best, s) => (s.y > 0.2 && s.y < best.y - 0.01 ? s : best));
  }

  /** Tableaux : à leur hauteur sur un mur entier, posés contre un mur coupé. */
  private hang(o: Open): void {
    for (const p of o.pieces) {
      if (!p.mural) continue;
      // Vue de dos, elle ne montrerait que deux points de lumière au-dessus du mur coupé.
      const front = p.f.asset === 'imm_applique' && this.tops.value[p.f.rot] > LOW + 0.1;
      o.goods.show(p.body, !front); o.goods.show(p.off, !front); o.screens?.show(p.neon, !front);
      const high = p.mural.side >= 0 && this.tops.value[p.mural.side] > p.mural.y + ASSETS[p.f.asset].size[1];
      const m = at(p.x, high ? p.mural.y : CLINGS.has(p.f.asset) ? Math.max(0.05, LOW - ASSETS[p.f.asset].size[1] - 0.04) : 0.05, p.z, p.rotY);
      o.goods.mesh.setMatrixAt(p.body, m);
      if (p.neon >= 0) o.screens!.mesh.setMatrixAt(p.neon, m);
      if (p.off >= 0) o.goods.mesh.setMatrixAt(p.off, m);
    }
  }

  /** Meubles fouillés, objets pris, pièces éclairées. Ne touche qu'à ce qui a changé. */
  private dress(o: Open, active: ActiveHome | null, frame: Frame): void {
    // Lieu fermé : seules les veilleuses restent.
    const { flat } = o, { tower, storey } = o.site, glazed = o.plan.rooms.some((r) => r.glazed), aside = storey?.venue && !storey.venue.open ? (glazed ? 0.09 : 0.2) : 0.9;
    // Boîte ouverte : les couleurs glissent, cinq fois par seconde, dans la carte de lumière. Aucune lampe de plus.
    o.beat = storey?.venue?.open && o.plan.rooms.some((r) => r.club) ? Math.floor(U.uTime.value * 5) / 5 : undefined;
    if (o.beat !== undefined && o.screens) for (const p of o.pieces) if (p.neon >= 0 && (p.f.asset === 'lieu_piste_danse' || p.f.asset === 'lieu_platines')) o.screens.mesh.setColorAt(p.neon, clubTint(U.uTime.value, TINT));
    // Sous la verrière, la lumière suit le jour, par paliers.
    o.day = glazed ? Math.round(U.uDay.value * 6) / 6 : 0;
    if (!active || !flat || flat.id !== active.homeId) {
      // Lieu public, hall ou palier : tout reste allumé, et rien ne s'y fouille.
      const key = `|${o.day}|${o.beat}`;
      if (o.litKey === key) return;
      o.litKey = key;
      o.lit = o.plan.rooms.map((r) => (r.sky ? 0.75 : aside));
      this.city.lightRoom(roomOf(o));
      return;
    }
    const { state } = frame, { now } = state.time;
    let someone = false;
    for (const u of state.mission!.units) {
      const mind = state.npc.minds[u.id];
      if (!mind || mind.asleep || u.life !== 'actif' || !mind.residentId?.startsWith(`${active.homeId}:`)) continue;
      someone = true;
      const p = tower ? ontoPlan(tower, u.pos) : u.pos, room = o.plan.rooms.findIndex((r) => inRect(p, r.rect));
      if (room >= 0) o.awake[room] = now;
    }
    o.lit = o.awake.map((t, i) => (storey?.venue || !inRect(rectCenter(o.plan.rooms[i].rect), flat.interior) ? aside : !someone ? 0 : now - t < LIT_HOLD ? 1 : LIT_REST));
    const litKey = `${o.lit.join()}|${o.day}|${o.beat}`;
    if (litKey !== o.litKey) {
      o.litKey = litKey;
      this.city.lightRoom(roomOf(o));
    }
    for (const p of o.pieces) {
      const index = p.f.index - flat.first;
      if (index < 0 || index >= flat.count) continue;
      const search = active.searches.find((q) => q.index === index), opened = search?.opened ?? false, gone = opened && !search!.goods.length;
      const on = o.lit[p.room] > 0 || ALWAYS_ON.has(p.f.asset), key = `${opened}${gone}${on}`;
      if (key === p.state) continue;
      p.state = key;
      o.goods.mesh.setColorAt(p.body, opened ? EMPTY : p.f.loot ? LOOT : PLAIN);
      o.goods.become(p.body, opened ? `${p.f.asset}+` : p.f.asset);
      o.goods.show(p.ajar, opened);
      o.goods.show(p.object, !gone);
      o.screens?.show(p.neon, on && !gone);
    }
    if (o.radio) { o.goods.show(o.radio.body, true); o.screens?.show(o.radio.neon, active.radio); }
  }

  /** Ce qui reste à fouiller, la fouille en cours, l'alarme et la radio. */
  mark(frame: Frame, marks: Marks, over: Marks, fx: Fx): void {
    const o = this.open, active = frame.state.homes.active;
    if (active?.task && active.task.kind === 'entree') {
      const door = homeById(this.map, active.homeId);
      const p = door && (active.memo.entree === 'fenetre' ? door.windowOutside : door.doorOutside);
      if (p && active.task.duration > 0) over.add(SHAPE.arc, p.x, 0.08, p.z, 0.8, 0.8, 0, GOLD, 0.95, active.task.progress);
    }
    const flat = o?.flat;
    if (!o || !active || flat?.id !== active.homeId || o.t < 0.6) return;
    const show = (o.t - 0.6) / 0.4, { tower } = o.site, tilt = tower?.angle ?? 0, onMap = (x: number, z: number): Vec2 => (tower ? ontoMap(tower, { x, z }) : { x, z });
    for (const p of o.pieces) {
      const index = p.f.index - flat.first;
      if (!p.f.loot || index < 0 || index >= flat.count) continue;
      const search = active.searches.find((q) => q.index === index);
      if (search?.opened && !search.goods.length) continue;
      const [w, , d] = ASSETS[p.f.asset].size, f = FACE[p.f.rot], foot = onMap(p.x + f.x * 0.09, p.z + f.z * 0.09), ahead = onMap(p.x + f.x * (d / 2 + 0.5), p.z + f.z * (d / 2 + 0.5));
      // Un filet doré au pied du meuble, qui déborde devant. Plus pâle : ouvert, il reste de quoi prendre.
      marks.add(SHAPE.box, foot.x, 0.06, foot.z, w + 0.2, d + 0.34, p.rotY + tilt, GOLD, show * (search?.opened ? 0.5 : 0.95), 0.28);
      const progress = active.task?.kind === 'fouille' && active.task.index === index ? active.task.progress : search?.opened ? 0 : search?.progress ?? 0;
      if (progress > 0) over.add(SHAPE.arc, ahead.x, 0.08, ahead.z, 0.8, 0.8, 0, GOLD, 0.95, Math.min(1, progress));
    }
    const { interior: r, door } = flat, t = U.uTime.value;
    if (active.task?.kind === 'fouille' && active.task.index < 0) {
      // Boîtier de l'alarme, juste derrière la porte.
      const c = onMap(Math.min(r.cx + r.w - 0.5, Math.max(r.cx + 0.5, door.cx + 0.5)), Math.min(r.cz + r.d - 0.5, Math.max(r.cz + 0.5, door.cz + 0.5)));
      over.add(SHAPE.arc, c.x, 0.08, c.z, 0.8, 0.8, 0, GOLD, 0.95, active.task.progress);
    }
    if (active.alarm !== 'absente') {
      // Un voyant au bord de la porte, au-dessus du mur coupé.
      const { x, z } = onMap(Math.min(r.cx + r.w - 0.1, Math.max(r.cx + 0.1, door.cx + 1.25)), Math.min(r.cz + r.d + 0.15, Math.max(r.cz - 0.15, door.cz + 0.5)));
      const ring = active.alarm === 'sonne', on = ring ? (t * 3) % 1 < 0.5 : active.alarm === 'armee' ? (t * 0.8) % 1 < 0.6 : true;
      const c: Rgb = active.alarm === 'coupee' ? [0.3, 1.6, 0.6] : [3.2, 0.25, 0.15];
      if (on) { fx.dot(x, 1.12, z, 0.12, c); fx.glow(x, 1.12, z, ring ? 3.2 : 0.7, [c[0] * 0.3, c[1] * 0.3, c[2] * 0.3], ring ? 0.9 : 0.5); }
      if (ring && on) fx.light({ x, y: 2, z, c: [1, 0.12, 0.08], power: 7, range: 12 });
    }
    if (active.radio && o.radio) {
      const k = (t * 0.7) % 1, c = onMap(o.radio.x, o.radio.z);
      marks.add(SHAPE.ring, c.x, 0.07, c.z, 0.8 + k * 1.6, 0.8 + k * 1.6, 0, [0.5, 0.85, 1], 0.4 * (1 - k), 0);
    }
  }

  /**
   * Siège d'une place assise d'un lieu, dans l'axe du plan. Table de restaurant : quatre chaises, au milieu de ses côtés ; la simulation place les
   * clients deux par deux le long d'un bord, chacun prend la suivante dans le sens du tour, donc jamais la même. Banc : juste derrière la place.
   */
  private chair(o: Open, at: Vec2, heading: number): { x: number; z: number; heading: number } | null {
    const fx = Math.sin(heading), fz = Math.cos(heading);
    for (const p of o.pieces) {
      const table = p.f.asset === 'lieu_table_resto', dx = at.x - p.x, dz = at.z - p.z, ahead = dx * fx + dz * fz;
      if (!table && p.f.asset !== 'banc_public' && p.f.asset !== 'imm_banc_hall') continue;
      if (Math.hypot(dx, dz) > 1.8 || (table ? ahead > -0.5 : ahead < 0.5)) continue;
      if (!table) return { x: at.x - fx * ahead, z: at.z - fz * ahead, heading };
      const a = (Math.floor(Math.atan2(dz, dx) / (Math.PI / 2)) * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a);
      return { x: p.x + c * CHAIR, z: p.z + s * CHAIR, heading: Math.atan2(-c, -s) };
    }
    return null;
  }
  /** Où montrer un habitant couché ou assis : la simulation le place à côté du meuble. */
  seat(u: Unit, asleep: boolean, place: number | null = null): { x: number; z: number; heading: number; lying?: { y: number; bend: number } } | null {
    const o = this.open;
    const tower = o?.site.tower, at = tower ? ontoPlan(tower, u.pos) : u.pos;
    if (!o || (o.site.storey && floorOf(u.pos) !== o.site.storey.floor) || !inRect(at, o.site.interior)) return null;
    const spot = tower && o.site.storey && place !== null ? sheetLayout(tower, o.site.storey.floor).venue?.spots[place] : undefined;
    if (tower && spot) {
      const chair = this.chair(o, ontoPlan(tower, spot.pos), spot.heading - tower.angle);
      return chair && { ...ontoMap(tower, chair), heading: chair.heading + tower.angle };
    }
    let best: { p: Piece; d: number } | null = null;
    for (const p of o.pieces) {
      if (asleep ? !p.f.asset.startsWith('lit') : !(p.f.asset.startsWith('canape') || p.f.asset === 'fauteuil')) continue;
      const d = Math.hypot(Math.max(p.f.rect.cx - at.x, 0, at.x - p.f.rect.cx - p.f.rect.w), Math.max(p.f.rect.cz - at.z, 0, at.z - p.f.rect.cz - p.f.rect.d));
      if (d < (asleep ? 1.6 : 0.8) && d < (best?.d ?? Infinity)) best = { p, d };
    }
    if (!best) return null;
    const tilt = tower?.angle ?? 0;
    if (!asleep && Math.abs(angleDelta(u.heading, best.p.rotY + tilt)) > 0.6) return null;
    const { p } = best, f = FACE[p.f.rot], reach = asleep ? 0.9 : 0.12;
    const on = { x: p.x + f.x * reach, z: p.z + f.z * reach };
    return { ...(tower ? ontoMap(tower, on) : on), heading: p.rotY + tilt, lying: asleep ? { y: p.f.asset === 'lit' ? 0.56 : 0.58, bend: 0 } : undefined };
  }

  private close(): void {
    const o = this.open;
    if (!o) return;
    this.open = this.floorShown = this.wet = this.spun = null;
    this.group.clear();
    o.shell.geometry.dispose();
    o.goods.mesh.dispose();
    o.screens?.mesh.dispose();
    this.city.openHome(null);
    this.city.lightRoom(null);
  }
  dispose(): void {
    this.close();
    for (const m of [this.walls, this.wood, this.glow]) m.dispose();
  }
}

/** Distance d'où les modèles d'un immeuble sont demandés. */
const NEARBY = 60;
const STOREY_MODELS = ['imm_ascenseur_ferme', 'imm_ascenseur_ouvert', 'imm_escalier_monte', 'imm_escalier_palier', 'imm_escalier_descend', 'imm_porte_hall'];
const stairsOf = ({ floor, top }: Storey): AssetId => (floor === 0 ? 'imm_escalier_monte' : top ? 'imm_escalier_descend' : 'imm_escalier_palier');

/** Un étage vu de la rue : le cadre droit qui le contient, et son vrai contour. */
function floorShown({ building, tower, rect, door }: Site) {
  const t = tower!, corners = [[0, 0], [rect.w, 0], [0, rect.d], [rect.w, rect.d]].map(([x, z]) => ontoMap(t, { x: rect.cx + x, z: rect.cz + z }));
  const xs = corners.map((p) => p.x), zs = corners.map((p) => p.z), cx = Math.floor(Math.min(...xs)), cz = Math.floor(Math.min(...zs));
  return {
    id: building, civic: false, rect: { cx, cz, w: Math.ceil(Math.max(...xs)) - cx, d: Math.ceil(Math.max(...zs)) - cz }, door: door && ontoMap(t, cellCenter(door)), sky: [] as CellRect[],
    holds: (x: number, z: number) => inRect(ontoPlan(t, { x, z }), rect),
  };
}
/** Sa lumière au sol, à sa place sur la carte. */
function roomOf(o: Open): { rect: CellRect; tone: Tone } {
  const tone = toneOf(o), { tower, rect } = o.site;
  if (!tower) return { rect, tone };
  return { rect: (o.frame ??= floorShown(o.site).rect), tone: (x, z, out) => { const p = ontoPlan(tower, { x, z }); return inRect(p, rect) ? tone(p.x, p.z, out) : false; } };
}

/** Lumière au sol : une lampe par pièce éclairée, ce qui en passe par les portes, et la rue par la fenêtre. */
function toneOf({ plan, site, lit, day = 0, beat }: Open): Tone {
  // Fermé : une veilleuse devant chaque rideau, et la fontaine.
  const night = plan.rooms.some((r) => r.glazed) && site.storey?.venue?.open === false ? [
    ...(site.storey.flats.map((h) => ({ ...cellCenter(h.door), color: NIGHT_LAMP, spread: 5 }))),
    ...plan.furniture.filter((f) => f.asset === 'fontaine').map((f) => ({ ...rectCenter(f.rect), color: POOL, spread: 26 })),
  ] : [];
  const club = beat === undefined ? [] : plan.furniture.flatMap((f): { x: number; z: number; color: Rgb; spread: number }[] => {
    const c = rectCenter(f.rect);
    if (f.asset === 'lieu_platines') return [{ ...c, color: CLUB.decks, spread: 3 }];
    if (f.asset === 'imm_bar' || f.asset === 'comptoir') return [{ ...c, color: CLUB.amber, spread: 4.5 }];
    return f.asset !== 'lieu_piste_danse' ? [] : CLUB.colors.map((color, i) => {
      const a = beat * CLUB.turn + (i * Math.PI * 2) / 3;
      return { x: c.x + Math.sin(a) * 1.7, z: c.z + Math.cos(a) * 1.7, color, spread: 4 };
    });
  });
  const rooms = plan.rooms.map(({ rect, light, sky, glazed, club: dance }, i) => ({
    rect, sky, glazed, dance: dance && club.length > 0, on: lit[i] > 0, power: lit[i], c: rectCenter(rect), color: light,
    reach: 0.35 / Math.max(3, Math.max(rect.w, rect.d)),
  }));
  const at = (p: Vec2) => rooms.findIndex((r) => inRect(p, r.rect));
  const walls = new Set(plan.walls.map((c) => cellKey(c.cx, c.cz)));
  const { interior: r } = site;
  /** Portes entre une pièce éclairée et une pièce sombre. */
  const spills = plan.doors.flatMap(({ cell: { cx, cz }, axis }) => {
    const p = { x: cx + 0.5, z: cz + 0.5 }, d = axis === 'x' ? { x: 1, z: 0 } : { x: 0, z: 1 };
    const a = at({ x: p.x - d.x, z: p.z - d.z }), b = at({ x: p.x + d.x, z: p.z + d.z });
    if (a < 0 || b < 0 || rooms[a].on === rooms[b].on) return [];
    return [{ p, to: rooms[a].on ? b : a, d: rooms[a].on ? d : { x: -d.x, z: -d.z }, color: rooms[rooms[a].on ? a : b].color }];
  });
  const glass = site.window ? { x: site.window.cx + 0.5, z: site.window.cz + 0.5 } : { x: -1e3, z: -1e3 };
  const full = (x: number, z: number) => { const cx = Math.floor(x), cz = Math.floor(z); return cx < r.cx || cz < r.cz || cx >= r.cx + r.w || cz >= r.cz + r.d || walls.has(cellKey(cx, cz)); };
  return (x, z, out) => {
    const p = { x, z }, i = at(p);
    if (i < 0) {
      // Mur, seuil ou bord du bâtiment : entre deux.
      const door = plan.doors.some(({ cell }) => inRect(p, { cx: cell.cx, cz: cell.cz, w: 1, d: 1 })), near = spills.find((s) => Math.hypot(s.p.x - x, s.p.z - z) < 0.8);
      const k = near ? 0.55 : door ? 0.2 : 0.06, c = near?.color ?? WARM;
      out[0] = c[0] * k; out[1] = c[1] * k; out[2] = c[2] * k; out[3] = night.length ? 0.3 : club.length ? 0.32 : 0.85;
      return;
    }
    const room = rooms[i];
    const dx = x - room.c.x, dz = z - room.c.z, k = room.on ? 1.05 * room.power / (1 + (dx * dx + dz * dz) * room.reach * 1.2) : 0;
    /** Pénombre : 1, tout le jour ; en dessous, le sol et les meubles s'assombrissent. */
    let dusk = night.length ? 0.5 : room.dance ? CLUB.dim : 1;
    let red = room.color[0] * k, green = room.color[1] * k, blue = room.color[2] * k;
    if (!room.on) {
      const d2 = (x - glass.x) ** 2 + (z - glass.z) ** 2, moon = 0.05 + 0.32 * Math.exp(-d2 / 5);
      red = 0.42 * moon; green = 0.58 * moon; blue = moon;
      for (const s of spills) {
        if (s.to !== i) continue;
        const ox = x - s.p.x, oz = z - s.p.z, ahead = ox * s.d.x + oz * s.d.z, off = Math.abs(ox * s.d.z) + Math.abs(oz * s.d.x);
        if (ahead < 0) continue;
        const q = 0.62 * Math.exp(-ahead * 0.55) * Math.max(0, 1 - off / (0.55 + ahead * 0.75));
        red += s.color[0] * q; green += s.color[1] * q; blue += s.color[2] * q;
      }
    }
    if (room.glazed && day > 0) {
      // Carreaux de soleil, en biais, entre les montants de la verrière.
      const u = Math.abs(((x + z * 0.45 + 400) % 4) - 2), v = Math.abs(((z - x * 0.12 + 400) % 6) - 3), pane = Math.min(1, Math.max(0, (1.75 - u) * 2.5)) * Math.min(1, Math.max(0, (2.7 - v) * 2.5));
      dusk = 1 - day * 0.34 * (1 - pane);
      const q = day * (0.3 + 0.7 * pane);
      red = red * (1 - 0.45 * day) + DAYLIGHT[0] * q; green = green * (1 - 0.45 * day) + DAYLIGHT[1] * q; blue = blue * (1 - 0.45 * day) + DAYLIGHT[2] * q;
    }
    if (room.dance) for (const l of club) {
      const q = Math.exp(-((x - l.x) ** 2 + (z - l.z) ** 2) / l.spread);
      red += l.color[0] * q; green += l.color[1] * q; blue += l.color[2] * q; dusk = Math.min(1, dusk + q * 0.4);
    }
    for (const l of night) {
      const q = Math.exp(-((x - l.x) ** 2 + (z - l.z) ** 2) / l.spread) * (1 - day);
      red += l.color[0] * q; green += l.color[1] * q; blue += l.color[2] * q; dusk = Math.min(1, dusk + q * 0.35);
    }
    let shade = 1;
    for (const f of FACE) if (full(x + f.x * 0.4, z + f.z * 0.4)) shade -= 0.14;
    out[0] = red * (0.7 + 0.3 * shade); out[1] = green * (0.7 + 0.3 * shade); out[2] = blue * (0.7 + 0.3 * shade); out[3] = room.sky ? 1 : dusk < 1 ? dusk / 2 : Math.max(0.5, shade);
  };
}
