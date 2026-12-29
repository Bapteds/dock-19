/** Formes, mémoire et collisions des véhicules. Tout le reste du dossier s'appuie dessus. Propriétaire : dev-combat. */
import { ASSETS, TRAFFIC, VEHICLES, type VehicleData } from '../../data';
import { placeBody } from '../npc';
import {
  DRIVE_STYLES, PLAYER_ID, type DriveInput, type DriveStyle, type EntityId, type GameState, type MapDef, type MapObject, type MissionState, type SimContext, type Unit, type Vec2, type Vehicle, type VehicleId,
} from '../types';
import { isWalkable, WIDE_TURNS } from '../world';
import { cellAt, cellIndex, cellsOf, groundAt, turnOf, inMap, onPlacement } from '../query';
import { apart, levelAt, RAILING } from '../world/deck';
import { displayCars, type DisplayCar } from '../property/dealers';
import { inGate, isGateUp } from './gate';

/** Une forme = des cercles alignés d'un pare-chocs à l'autre, et pour les chocs au volant, un petit cercle à chaque coin. */
export interface Shape { w: number; l: number; r: number; offsets: number[]; corners?: { at: number; side: number }[]; /** Face à une autre voiture, un peu plus courte et sans coins : part de la longueur gardée. */ short?: number; /** Du centre au point qui suit les roues arrière. */ pivot: number }
const shapes = new Map<VehicleId, Shape>();
export function shapeOf(model: VehicleId): Shape {
  let s = shapes.get(model);
  if (!s) {
    const [w, , l] = ASSETS[model].size;
    const r = w / 2 - 0.05, span = l - 2 * r;
    const n = Math.max(2, Math.ceil(span / (r * 1.5)) + 1);
    s = { w, l, r, pivot: l * 0.25, offsets: Array.from({ length: n }, (_, i) => -span / 2 + (span * i) / (n - 1)) };
    shapes.set(model, s);
  }
  return s;
}
/** Un véhicule de plus de 7 m prend ses virages à droite plus large : sa voie à la place de celle des voitures. */
const LONG = 7;
export const isLong = (model: VehicleId): boolean => shapeOf(model).l > LONG;
export const turnFor = (model: VehicleId, lane: number): number => (isLong(model) ? WIDE_TURNS.get(lane) ?? lane : lane);
let plain: Map<number, number> | null = null;
/** L'inverse : la voie des voitures, celle qui figure dans `next`. */
export const plainTurn = (lane: number): number => (plain ??= new Map([...WIDE_TURNS].map(([a, b]) => [b, a]))).get(lane) ?? lane;

const slim = new Map<VehicleId, Shape>(), auto = new Map<VehicleId, Shape>();
/** Rayon d'un coin de carrosserie, en mètres, et écart entre deux cercles, en part de leur rayon. */
const { cornerRadius: CORNER, circleGap: GAP, rampRailTo: RAIL_TO } = TRAFFIC.car.contact;
/** Forme de choc au volant, un peu plus étroite que la voiture dessinée : si je crois passer, je passe. Sa longueur est la vraie : le nez ne rentre pas dans le mur. Tirs et portières gardent la vraie. */
export function driveShape(model: VehicleId): Shape {
  let s = slim.get(model);
  if (!s) {
    const full = shapeOf(model), k = TRAFFIC.driving.bodyScale;
    const r = full.r * k, far = full.l / 2 - r, n = Math.ceil((2 * far) / (r * GAP)) + 1;
    slim.set(model, (s = { ...full, r, offsets: Array.from({ length: n }, (_, i) => far * ((2 * i) / (n - 1) - 1)), corners: [far + r - CORNER, CORNER - far - r].flatMap((at) => [r - CORNER, CORNER - r].map((side) => ({ at, side }))) }));
  }
  return s;
}
/** La même pour le pilote automatique : il se faufile entre les voitures comme avant, un peu plus court face à elles seules. */
export function autoShape(model: VehicleId): Shape {
  let s = auto.get(model);
  if (!s) {
    const form = driveShape(model);
    auto.set(model, (s = { ...form, short: (shapeOf(model).offsets.at(-1)! * TRAFFIC.driving.bodyScale) / form.offsets.at(-1)! }));
  }
  return s;
}
export const specOf = (v: Vehicle): VehicleData => VEHICLES[v.model];

/** Réglage de conduite du joueur. Une valeur inconnue reprend celle de départ. */
export const driveStyleOf = (state: GameState): DriveStyle => DRIVE_STYLES.find((s) => s === state.traffic.driveStyle) ?? TRAFFIC.driving.default;
/**
 * `drive` avec l'aide à rester dans sa voie. `aide: false` la coupe ; absent, elle suit `TRAFFIC.car.laneHelp.on`. Elle n'agit que si
 * `steer` vaut 0, et jamais en façon « Direction ». Se passe dans `input` de la commande `drive`, sans autre commande.
 */
export type DriveInputAide = DriveInput & { aide?: boolean };

/** Forme de `Vehicle.memo` : JSON plat. Tout est facultatif, une vieille sauvegarde n'a rien. */
export interface VehicleMemo {
  /** `MapObject.id` de la voiture garée qu'il remplace. */
  objet?: string;
  /** Achetée, et place de garage à retrouver au retour (`takeVehicle`, `storeVehicle`). */
  achetee?: boolean; place?: string;
  /** Serrure ouverte : on monte sans la forcer. */
  ouvert?: boolean;
  /** Chargée : heure du chargement, ou du dernier départ de son équipage. */
  butinA?: number;
  // Circulation
  /** Vitesse visée, revue à chaque réflexion. */
  vise?: number;
  /** Police : revenue de `beyond.ts` à cet instant. */
  revenueA?: number;
  /** Secondes d'arrêt qui ne viennent pas d'un feu. */
  attente?: number;
  /** Ce qui l'arrête. */
  cause?: Cause;
  /** Arrivé à la ligne d'arrêt à cet instant : le plus ancien passe d'abord. */
  ligne?: number;
  /** Voie de croisement d'où il sort : son arrière y est encore. */
  depuis?: number;
  /** Voie de croisement réservée, pas encore atteinte. */
  accord?: number;
  /** Écart latéral à la voie, vers la gauche, et écart voulu. */
  ecart?: number; ecartVoulu?: number;
  /** Dépassement d'un obstacle : fin, en mètres sur la voie. */
  depasse?: number;
  /** Véhicule lent qu'il double par la voie d'en face. */
  double?: number;
  /** Autoroute : pas de nouveau changement de voie avant cet instant. */
  file?: number;
  peur?: number;
  /** Trop longtemps retenu par quelqu'un : il avance au pas jusqu'à cet instant, on s'écarte devant lui. */
  pousse?: number;
  /** Police : à l'arrêt sans raison depuis cet instant. */
  arret?: number;
  /** Il s'arrête puis abandonne la voiture. */
  abandon?: boolean;
  klaxon?: number;
  /** Voie à rejoindre au bout de la manœuvre. */
  rejoint?: number;
  // Conduite au clic
  /** Point demandé par l'ordre. */
  butX?: number; butZ?: number;
  chemin?: string;
  /** Point du chemin déjà atteint. */
  rang?: number;
  /** Manœuvre lente au mètre près : petits arcs `sens,braquage`, celui en cours, distance faite dedans. */
  manoeuvre?: string; arc?: number; fait?: number;
  /** Il faut manœuvrer avant de suivre le chemin. */
  tourne?: boolean;
  /** Décalage choisi pour éviter, et distance libre devant. */
  evite?: number; libre?: number;
  /** Secondes sans avancer malgré l'envie, puis essais ratés. */
  coince?: number; essais?: number;
  prochainPlan?: number;
  /** Endroits où la voiture ne passe pas, `x,z;x,z` : le tracé suivant les évite. */
  bouches?: string;
  /** Point du chemin jusqu'où on a vérifié que la voiture passe. Absent : tout est vu. */
  verif?: number;
  /** Dernier endroit où il a vraiment avancé, à cet instant ; et heure limite de l'ordre. */
  repere?: number; repereZ?: number; repereA?: number; finA?: number;
  /** L'heure limite tient compte du trajet tracé. */
  trajet?: boolean;
  /** Chemin tracé ce pas-ci. */
  neuf?: boolean;
  /** Se dégage en frottant : signe = sens, valeur = braquage, jusqu'à `degageA`. */
  degage?: number; degageA?: number;
  /** Clavier : secondes passées à forcer au même endroit (`caleX`, `caleZ`), dont `bloque` d'affilée sans bouger. */
  cale?: number; caleX?: number; caleZ?: number; bloque?: number;
  /** Clavier : se dégage au pas. Sens dans lequel elle pivote, choisi pour cette marche (avant 1, arrière -1). */
  glisse?: boolean; caleSens?: number; caleDir?: number; caleTour?: number;
  /** Voiture du joueur : ses dernières places, `x,z,cap;…`. Calée, elle les refait à l'envers (`refait` : mètres refaits) ; sens demandé, d'où et depuis quand elle n'avance plus. */
  trace?: string; refait?: number; retourDir?: number; retourX?: number; retourZ?: number; retourA?: number;
  /** Pas passés à préparer la carte des coûts, avant de calculer le trajet. */
  pret?: number;
  /** Conduite au clavier : touches relâchées, elle continue sur son élan. */
  clavier?: boolean;
  /** Dernier choc reçu. Présent : poussée, elle glisse sans conducteur, ou attend de reprendre sa voie. */
  heurt?: number;
  /** Contact appuyé : ce qu'elle touche, vitesse déjà donnée, dernier instant. Au-delà d'un seuil, l'autre bouge. */
  appui?: string; appuiV?: number; appuiA?: number;
  /** Écart pris pour laisser passer le joueur, en mètres, négatif = à droite. */
  serre?: number;
  /** Voiture de la piste d'essai. */
  essai?: boolean;
  /** Le volant vise un cap au lieu de suivre des touches : pas d'aide à la voie. */
  cap?: boolean;
  /** Voie suivie par l'aide au volant. */
  aideVoie?: number;
  /** Prochain bruit de choc ou de dérapage permis. */
  choc?: number; crisse?: number;
  // V4. Véhicule appelé, voir `calls.ts`
  appel?: CallStage;
  /** Lieu demandé, voie et point de l'arrêt, écart de l'arrêt (vers la gauche, donc négatif au bord). */
  versX?: number; versZ?: number; voie?: number; halte?: number; cote?: number;
  /** Appelé sirène allumée. */
  sirene?: boolean;
  /** Son équipage, `id,id` : ce n'est pas un vol s'il remonte. */
  equipage?: string;
  /** Heures : arrivée au plus tard, arrivée, renvoi, prêt à partir. */
  limite?: number; butoir?: number; arriveA?: number; departA?: number; pretA?: number;
  /** V6. Patrouille au calme : départs manqués de suite au même endroit. */
  rates?: number;
  /** V5. Camion du port de commerce : où il en est, voir `port.ts`. */
  port?: 'vient' | 'entre' | 'quai' | 'sort';
  /** V6. Taxi : où il en est, voir `taxi.ts`. `arretTaxi` : voie, point et écart de l'arrêt choisi. `course` : trajet tracé en montant, en attendant de déboîter. */
  taxi?: 'vient' | 'attend' | 'roule' | 'arrive' | 'depose' | 'perdu'; arretTaxi?: string; course?: string; geneA?: number;
  /** V6. Renfort en voiture, voir `backup.ts` : garé après, garé avant (heures), distance gardée avec l'équipe. `freineA` : il s'arrête là depuis. */
  renfortDe?: number; renfortA?: number; tenu?: number; freineA?: number;
  /** Il pousse les voitures abandonnées devant lui, au pas, jusqu'à cet instant. */
  bouscule?: number;
  /** Il force le passage jusqu'à cet instant : on lui cède comme à une sirène. */
  fonce?: number;
  /** D'où il est reparti. */
  partX?: number; partZ?: number;
  /** Jusqu'à cet instant : franchit un passage occupé, contourne aussi les gens. */
  franchit?: number; contourne?: number;
  /** Jusqu'à cet instant : ceux de devant roulent au lieu de se ranger. */
  ouvreA?: number;
  /** Il attend à l'écart qu'on lui dise d'avancer : ce n'est pas un bouchon. */
  patiente?: boolean;
  /** Fois où un bouchon hors de vue a été sauté. */
  sauts?: number;
  /** Renfort bloqué : prochain essai d'une autre rue. */
  essaiA?: number;
  /** Filature : unité suivie, prochaine vérification, allure permise. */
  suit?: EntityId; filA?: number; allure?: number;
  /** Cherche à faire demi-tour jusqu'à cet instant. */
  demiA?: number;
  /** Prochain essai de demi-tour d'un véhicule appelé coincé. */
  demiTour?: number;
  /** Bloqué sous les yeux du joueur : manœuvres déjà essayées. Remis à zéro dès qu'il a repris de la vitesse. */
  degagements?: number;
  /** Dépanneuse : épave emportée, déjà chargée, longueur qui dépasse du plateau. Sur l'épave : le camion, et sa hauteur en mètres. `remorque` vaut `PUSHED` sur une voiture arrêtée qu'on pousse : hors de la grille, elle aussi. */
  tire?: EntityId; charge?: boolean; traine?: number; remorque?: EntityId; hauteur?: number;
  /** Circulation : se range, ou dégage le croisement, devant une sirène jusqu'à cet instant. */
  range?: number; presse?: number;
}
/** route : il arrive. sur_place : garé. repart : renvoyé, l'équipage remonte puis il s'en va. */
export type CallStage = 'route' | 'sur_place' | 'repart';
export type Cause = 'feu' | 'croisement' | 'pieton' | 'obstacle' | 'file' | null;
export const vm = (v: Vehicle): VehicleMemo => v.memo as unknown as VehicleMemo;

/** V4. Secours, voiture de contrat ou renfort d'un gang, encore en service : ni volé, ni détruit, ni abandonné. */
export const isCalled = (v: Vehicle): boolean => (v.role === 'secours' || v.role === 'contrat' || v.role === 'gang') && v.mode !== 'epave' && vm(v).appel !== undefined;

/** Sirène, ou voiture de gang qui force le passage : les autres se rangent et lui laissent le croisement. */
export const hasWay = (v: Vehicle, now: number): boolean => isCalled(v) && (v.siren || (vm(v).fonce ?? 0) > now);

/** V6. Taxi avec un client : personne d'autre n'y monte, et le chauffeur garde le volant. */
export const isHired = (v: Vehicle): boolean => { const { taxi } = vm(v); return isCalled(v) && (taxi === 'roule' || taxi === 'arrive' || taxi === 'depose') && v.seats.some((id) => id !== null); };

export const isParked = (v: Vehicle): boolean => v.mode === 'gare' || v.mode === 'abandonne' || v.mode === 'epave';
/** Valeur de `memo.remorque` d'une voiture arrêtée qui glisse après un choc : `world` ne la compte plus dans la grille. */
export const PUSHED = -1;
/** Garée, vide ou brûlée, et en train de glisser. */
export const isPushed = (v: Vehicle): boolean => vm(v).remorque === PUSHED;
export const outOfOrder = (v: Vehicle): boolean => v.mode === 'epave' || v.burnLeft !== null || v.hp <= 0;

/** Achetée neuve : en règle, jamais recherchée, et toujours rendue à son garage. Posé par `takeVehicle`. */
export const isBought = (v: Vehicle): boolean => v.memo.achetee === true;
/** La dernière que le joueur a quittée (`boarding.leave` l'écrit), ou celle qu'un homme va chercher pour lui : elle ne disparaît pas. */
export const isKept = ({ traffic, phone }: GameState, v: Vehicle): boolean => traffic.lastCar?.vehicleId === v.id || phone.trips.some((t) => t.memo.auto === v.id);

/** Cette voiture disparaît : un corps caché dans son coffre reste sur place. */
export function spillTrunk(ctx: SimContext, v: Vehicle): void {
  for (const body of [...ctx.state.npc.bodies]) if (body.vehicleId === v.id) placeBody(ctx, body.id, { ...v.pos }, null);
}

export function unitIn(m: MissionState | null, id: EntityId | null): Unit | null {
  if (id === null || !m) return null;
  for (const u of m.units) if (u.id === id) return u;
  return null;
}
/** Homme debout au volant, ou null. */
export function driverOf(ctx: { state: SimContext['state'] }, v: Vehicle): Unit | null {
  const u = unitIn(ctx.state.mission, v.seats[0]);
  return u && u.life === 'actif' ? u : null;
}
/** Le personnage, mains levées : `player` pose et efface `memo.rendu`. Plus aucune voiture ne lui fait de mal. */
export const gaveUp = (ctx: SimContext, u: Unit): boolean => u.manId === PLAYER_ID && ctx.state.player.memo.rendu === true;
export function hasCrew(v: Vehicle): boolean {
  for (const id of v.seats) if (id !== null) return true;
  return false;
}

/** Distance au plus proche homme debout de l'équipe. */
export function teamDistance(m: MissionState, p: Vec2): number {
  let best = Infinity;
  for (const u of m.units) {
    if (u.faction !== 'equipe' || u.life !== 'actif') continue;
    const d = (u.pos.x - p.x) ** 2 + (u.pos.z - p.z) ** 2;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

// --- Poses ------------------------------------------------------------------------

export interface Pose3 { x: number; z: number; h: number; /** Comme `Vec2.level` : `touch` le tient à jour. */ level?: number }
/** Là où est ce véhicule. */
export const poseOf = (v: Vehicle): Pose3 => ({ x: v.pos.x, z: v.pos.z, h: v.heading, level: v.pos.level });
/** La chaussée, d'un pont comprise. */
export const onRoadway = (map: MapDef, p: Vec2): boolean => (p.level ? true : groundAt(map, p.x, p.z) === 'route');
/** Avance de `ds` mètres sur un arc de courbure `k`, les roues arrière dans l'axe. */
export function movePose(p: Pose3, ds: number, k: number, pivot: number): void {
  const x = p.x - Math.sin(p.h) * pivot, z = p.z - Math.cos(p.h) * pivot;
  const h2 = p.h + k * ds;
  if (Math.abs(k) < 1e-6) {
    p.x = x + Math.sin(p.h) * (ds + pivot);
    p.z = z + Math.cos(p.h) * (ds + pivot);
    return;
  }
  p.x = x + (Math.cos(p.h) - Math.cos(h2)) / k + Math.sin(h2) * pivot;
  p.z = z + (Math.sin(h2) - Math.sin(p.h)) / k + Math.cos(h2) * pivot;
  p.h = h2;
}

/** Point dans le repère de la voiture : `along` vers l'avant, `side` vers la gauche. */
export function toLocal(v: { pos: Vec2; heading: number }, p: Vec2): { along: number; side: number } {
  const dx = p.x - v.pos.x, dz = p.z - v.pos.z, s = Math.sin(v.heading), c = Math.cos(v.heading);
  return { along: dx * s + dz * c, side: dx * c - dz * s };
}
export function fromLocal(v: { pos: Vec2; heading: number }, along: number, side: number): Vec2 {
  const s = Math.sin(v.heading), c = Math.cos(v.heading);
  return { x: v.pos.x + s * along + c * side, z: v.pos.z + c * along - s * side };
}
/** Distance d'un point à la carrosserie, 0 dessous. */
export function bodyDistance(v: Pick<Vehicle, 'model' | 'pos' | 'heading'>, p: Vec2): number {
  const { w, l } = shapeOf(v.model), q = toLocal(v, p);
  return Math.hypot(Math.max(0, Math.abs(q.along) - l / 2), Math.max(0, Math.abs(q.side) - w / 2));
}

/** `bodyDistance`, pour monter à bord ou toucher la voiture. Arrêtée sur un pont, on l'atteint du sol à côté : la rampe est large. */
export const reachGap = (v: Vehicle, p: Vec2): number => (v.pos.level && !p.level ? Math.max(0, bodyDistance(v, p) - 9) : bodyDistance(v, p));

// --- Obstacles --------------------------------------------------------------------

/** Cercle à éviter. `vx`, `vz` : sa vitesse. `soft` : quelqu'un, qu'on évite sans s'y arrêter à jamais. */
export interface Disc { x: number; z: number; r: number; vx: number; vz: number; soft: boolean; id: EntityId; /** Comme `Vec2.level`. */ level?: number }

/** Vitesse au sol, glissade comprise. */
export function velocityOf(v: Vehicle): Vec2 {
  const sin = Math.sin(v.heading), cos = Math.cos(v.heading), slip = v.slip ?? 0;
  return { x: sin * v.speed + cos * slip, z: cos * v.speed - sin * slip };
}
export function addDiscs(list: Disc[], v: Vehicle, margin = 0): void {
  const s = shapeOf(v.model), sin = Math.sin(v.heading), cos = Math.cos(v.heading), { x, z } = velocityOf(v);
  for (const o of s.offsets) {
    list.push({ x: v.pos.x + sin * o, z: v.pos.z + cos * o, r: s.r + margin, vx: x, vz: z, soft: false, id: v.id, ...(v.pos.level ? { level: v.pos.level } : {}) });
  }
}
/** Autres véhicules hors de la grille à moins de `reach`. Ceux à l'arrêt et vides sont déjà des cases pleines. */
export function discsAround(ctx: SimContext, v: Vehicle, reach: number): Disc[] {
  const list: Disc[] = [];
  for (const o of ctx.state.traffic.vehicles) {
    // Sur un pont, une voiture arrêtée n'est pas dans la grille du sol.
    if (o === v || (isParked(o) && !isPushed(o) && !o.pos.level) || apart(o.pos, v.pos)) continue;
    const far = reach + shapeOf(o.model).l / 2;
    if (Math.abs(o.pos.x - v.pos.x) > far || Math.abs(o.pos.z - v.pos.z) > far) continue;
    addDiscs(list, o);
  }
  return list;
}

type Full = (ctx: SimContext, cx: number, cz: number, /** Le mur en biais dont c'est le milieu. */ of?: MapObject) => boolean;
/** Les cases pleines vues d'un pont : ses barrières, et le sol une fois sorti de la rampe. */
function aloft(ground: Full): Full {
  return (ctx, cx, cz, of) => {
    const h = ctx.map.deck.get(cellIndex(ctx.map, cx, cz));
    return h === undefined ? ground(ctx, cx, cz, of) : h === RAILING;
  };
}
/** `solid`, pour qui roule à ce niveau. */
export const solidFrom = (level: number | undefined): Full => (level ? aloft(solid) : solid);

const feet = new WeakMap<MapDef, Set<number>>();
/** Le dernier lu : la même carte revient à chaque case. */
let lastFeet: { map: MapDef; set: Set<number> } | null = null;
/**
 * Barrière au pied d'une rampe, vue du sol : pleine. Sans cela, une voiture la traverse, puis elle apparaît sous ses roues et la pousse de
 * côté dès que son milieu monte sur la rampe. Plus haut, rien ne change : on ne monte pas par là.
 */
function rampRail(map: MapDef, i: number): boolean {
  let set = lastFeet?.map === map ? lastFeet.set : feet.get(map);
  if (!set) {
    feet.set(map, (set = new Set()));
    for (const [k, h] of map.deck) {
      if (h !== RAILING) continue;
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        const near = map.deck.get(k + dz * map.width + dx);
        if (near !== undefined && near !== RAILING && near < RAIL_TO) set.add(k);
      }
    }
  }
  if (lastFeet?.map !== map) lastFeet = { map, set };
  return set.has(i);
}

const probe = { cx: 0, cz: 0 };
export function solid(ctx: SimContext, cx: number, cz: number): boolean {
  probe.cx = cx;
  probe.cz = cz;
  if (ctx.map.deck.size && rampRail(ctx.map, cellIndex(ctx.map, cx, cz))) return true;
  // Une barrière de police ne retient pas une voiture : elle l'enfonce (`smash`). Celle du port, levée, la laisse passer.
  return !isWalkable(ctx.state, ctx.map, probe) && !(ctx.state.traffic.memo.barriere === 1 && inGate(ctx.map, cx, cz) && isGateUp(ctx.state)) && !ctx.state.mission?.props.some((p) => p.asset === BARRIER && inBarrier(p.rect, cx, cz));
}
export const BARRIER = 'barrage_police';
const inBarrier = (r: { cx: number; cz: number; w: number; d: number }, x: number, z: number) => x >= r.cx && x < r.cx + r.w && z >= r.cz && z < r.cz + r.d;

export interface Contact { depth: number; nx: number; nz: number; /** Cercle touché, compté depuis le centre, et son écart à gauche. */ at: number; side: number; id: EntityId | null; disc: Disc | null }
const contact: Contact = { depth: 0, nx: 0, nz: 0, at: 0, side: 0, id: null, disc: null };

/** Un mur en biais : son milieu, ses demi-côtés, son angle, et la case qui dit s'il est encore debout. */
interface Slant { of: MapObject; x: number; z: number; w: number; d: number; c: number; s: number; cx: number; cz: number; seen: number; stands: boolean }
/** `near` : case -> tous les murs en biais qui la touchent. `filled` : cases pleines à cause d'eux, leur vrai bord compte à la place. */
interface Slants { near: Map<number, Slant[]>; filled: Set<number> }
const slanted = new WeakMap<MapDef, Slants>();
/** `map.slants` ne retient qu'un mur par case : là où deux clôtures se touchent, l'autre serait invisible, et on entrerait dedans. */
function slantsOf(map: MapDef): Slants {
  let all = slanted.get(map);
  if (all) return all;
  slanted.set(map, (all = { near: new Map(), filled: new Set() }));
  for (const of of new Set(map.slants.values())) {
    // Une voiture garée de travers : sa forme, pas son emplacement (`placedCars`).
    if (of.asset in VEHICLES) continue;
    const { rect: r, angle = 0 } = of, x = r.cx + r.w / 2, z = r.cz + r.d / 2, c = Math.cos(angle), s = Math.sin(angle);
    const wall: Slant = { of, x, z, w: r.w / 2, d: r.d / 2, c, s, cx: Math.floor(x), cz: Math.floor(z), seen: 0, stands: false };
    const w = Math.abs(c) * wall.w + Math.abs(s) * wall.d, d = Math.abs(s) * wall.w + Math.abs(c) * wall.d;
    for (let cz = Math.floor(z - d); cz <= z + d; cz++) for (let cx = Math.floor(x - w); cx <= x + w; cx++) {
      if (!inMap(map, cx, cz) || !onPlacement(of, { x: cx + 0.5, z: cz + 0.5 }, 0.71)) continue;
      const i = cellIndex(map, cx, cz), list = all.near.get(i);
      if (list) list.push(wall); else all.near.set(i, [wall]);
      if (onPlacement(of, { x: cx + 0.5, z: cz + 0.5 })) all.filled.add(i);
    }
  }
  return all;
}
let glance = 0;

/** Une voiture arrêtée, et sa forme. */
interface Still { x: number; z: number; h: number; s: Shape }
type Stills = Map<number, Still[]>;
const lay = (cells: Stills, i: number, car: Still): void => { const list = cells.get(i); if (list) list.push(car); else cells.set(i, [car]); };
const placed = new WeakMap<MapDef, Stills>(), stills = new WeakMap<GameState, { version: number; count: number; shown: readonly DisplayCar[]; cells: Stills }>();
/**
 * Case -> voitures arrêtées qui la remplissent : celles de la carte, puis celles de la partie. Une case fait un mètre, elle dépasse la
 * carrosserie de 40 cm par endroits : face à une voiture, seule sa vraie forme compte, comme pour un choc (`worldAround`).
 */
function placedCars(map: MapDef): Stills {
  let cells = placed.get(map);
  if (!cells) {
    placed.set(map, (cells = new Map()));
    for (const o of map.objects) {
      if (!(o.asset in VEHICLES)) continue;
      const car = { x: o.rect.cx + o.rect.w / 2, z: o.rect.cz + o.rect.d / 2, h: turnOf(o), s: shapeOf(o.asset as VehicleId) };
      cellsOf(o, (cx, cz) => { if (inMap(map, cx, cz)) lay(cells!, cellIndex(map, cx, cz), car); });
    }
  }
  return cells;
}
/** Voitures exposées dehors par les vendeurs. Lu à chaque choc : on compare d'abord ce dont la liste dépend. */
let display: { map: MapDef; test: unknown; stocks: unknown[]; counts: number[]; list: readonly DisplayCar[] } | null = null;
const NO_CARS: readonly DisplayCar[] = [];
function displayed({ state, map }: SimContext): readonly DisplayCar[] {
  const { dealers, testDrive: test } = state.estate;
  if (!dealers) return NO_CARS;
  let same = display !== null && display.map === map && display.test === test, n = 0;
  for (const id in dealers) {
    const { forSale } = dealers[id as keyof typeof dealers]!;
    if (display?.stocks[n] !== forSale || display.counts[n] !== forSale.length) same = false;
    n++;
  }
  if (same && display!.stocks.length === n) return display!.list;
  const all = Object.values(dealers).map((d) => d.forSale), list = displayCars(state, map).filter((c) => c.at.pos.level === undefined);
  display = { map, test, stocks: all, counts: all.map((s) => s.length), list };
  return list;
}
function stillCars(ctx: SimContext): Stills {
  const { state, map } = ctx, { gridVersion: version, vehicles } = state.traffic, known = stills.get(state), shown = displayed(ctx);
  if (known && known.version === version && known.count === vehicles.length && known.shown === shown) return known.cells;
  const cells: Stills = new Map();
  const put = (v: Pick<Vehicle, 'model' | 'pos' | 'heading'>, around = 0) => {
    const s = shapeOf(v.model), reach = s.l / 2 + 1, car = { x: v.pos.x, z: v.pos.z, h: v.heading, s };
    for (let cz = Math.floor(v.pos.z - reach); cz <= v.pos.z + reach; cz++) for (let cx = Math.floor(v.pos.x - reach); cx <= v.pos.x + reach; cx++) {
      if (inMap(map, cx, cz) && cellAt(map, cx, cz) === 'libre' && bodyDistance(v, { x: cx + 0.5, z: cz + 0.5 }) <= around) lay(cells, cellIndex(map, cx, cz), car);
    }
  };
  // La grille leur réserve l'encombrement du modèle, rétroviseurs compris : un peu plus que la carrosserie.
  for (const { model, at } of shown) put({ model, ...at }, 0.3);
  for (const v of vehicles) if (isParked(v) && vm(v).remorque === undefined && !v.pos.level) put(v);
  stills.set(state, { version, count: vehicles.length, shown, cells });
  return cells;
}

/** Contact le plus profond avec la grille et les cercles, ou `depth` 0. L'objet rendu est réutilisé. `full` : cases pleines. */
export function touch(ctx: SimContext, p: Pose3, shape: Shape, discs: readonly Disc[], full: Full = solid): Contact {
  const best = contact, { offsets, corners, short = 1 } = shape, { map } = ctx, n = offsets.length, all = n + (corners?.length ?? 0);
  let { r } = shape;
  const level = map.deck.size ? (p.level = levelAt(map, p, p.level ?? 0)) : 0;
  /** Lecture à bas prix (`onceSolid`) : autant écarter tout de suite une case vide. */
  const cheap = full !== solid;
  if (level) full = aloft(full);
  const slants = !level && map.slants.size ? slantsOf(map) : null;
  const parked = stillCars(ctx), fixed = placedCars(map);
  best.depth = 0;
  best.id = null;
  best.disc = null;
  const sin = Math.sin(p.h), cos = Math.cos(p.h);
  for (let i = 0; i < all; i++) {
    const corner = i < n ? null : corners![i - n], o = corner ? corner.at : offsets[i], side = corner ? corner.side : 0, deepest = best.depth;
    if (corner) r = CORNER;
    const x = p.x + sin * o + cos * side, z = p.z + cos * o - sin * side;
    const x1 = Math.floor(x + r), z1 = Math.floor(z + r), mx = Math.floor(x), mz = Math.floor(z);
    glance++;
    for (let cz = Math.floor(z - r); cz <= z1; cz++) {
      for (let cx = Math.floor(x - r); cx <= x1; cx++) {
        let dx: number, dz: number, depth: number;
        const walls = slants?.near.get(cellIndex(map, cx, cz));
        if (walls) {
          // Un mur en biais : la distance à son vrai rectangle, dans son repère. Un objet déjà renversé n'est plus là.
          let stands = true;
          for (const b of walls) {
            if (b.seen !== glance) {
              b.seen = glance;
              b.stands = full(ctx, b.cx, b.cz, b.of);
              if (b.stands) {
                const { c, s } = b, u = (x - b.x) * c - (z - b.z) * s, v = (x - b.x) * s + (z - b.z) * c;
                let du = u - Math.max(-b.w, Math.min(b.w, u)), dv = v - Math.max(-b.d, Math.min(b.d, v));
                const d = Math.hypot(du, dv);
                if (d > 1e-6) { depth = r - d; du /= d; dv /= d; } else {
                  const gu = b.w - Math.abs(u), gv = b.d - Math.abs(v);
                  depth = r + Math.min(gu, gv);
                  du = gu < gv ? Math.sign(u) || 1 : 0; dv = du ? 0 : Math.sign(v) || 1;
                }
                if (depth > best.depth) { best.depth = depth; best.nx = du * c + dv * s; best.nz = dv * c - du * s; best.at = o; best.id = null; best.disc = null; }
              }
            }
            stands &&= b.stands;
          }
          // Sa case ne compte que si autre chose la remplit, ou si l'intérieur du bâtiment est ouvert.
          if (stands && slants!.filled.has(cellIndex(map, cx, cz))) continue;
        }
        if (cheap && !full(ctx, cx, cz)) continue;
        const cell = cellIndex(map, cx, cz), cars = level ? undefined : fixed.get(cell) ?? parked.get(cell);
        if (cars) {
          if (!full(ctx, cx, cz)) continue;
          for (const { x: vx, z: vz, h, s } of cars) {
            const sv = Math.sin(h), cv = Math.cos(h);
            for (const k of s.offsets) {
              const ex = x - vx - sv * k, ez = z - vz - cv * k, d = Math.hypot(ex, ez), deep = r + s.r - d;
              if (deep <= best.depth) continue;
              best.depth = deep; best.nx = d > 1e-6 ? ex / d : 1; best.nz = d > 1e-6 ? ez / d : 0; best.at = o; best.id = null; best.disc = null;
            }
          }
          continue;
        }
        if (cx === mx && cz === mz) {
          if (!full(ctx, cx, cz)) continue;
          // Le milieu est dans la case : on sort par le bord le plus proche.
          const w = x - cx, n = z - cz, side = Math.min(w, 1 - w, n, 1 - n);
          dx = side === w ? -1 : side === 1 - w ? 1 : 0;
          dz = dx ? 0 : side === n ? -1 : 1;
          depth = r + side;
        } else {
          dx = x - Math.max(cx, Math.min(cx + 1, x));
          dz = z - Math.max(cz, Math.min(cz + 1, z));
          // Hors de portée à coup sûr : inutile de mesurer au plus juste.
          if (dx * dx + dz * dz > r * r * 1.000001) continue;
          const d = Math.hypot(dx, dz);
          depth = r - d;
          if (depth <= best.depth || !full(ctx, cx, cz)) continue;
          if (d > 1e-6) { dx /= d; dz /= d; } else { dx = x > cx + 0.5 ? 1 : -1; dz = 0; }
        }
        if (depth <= best.depth) continue;
        best.depth = depth; best.nx = dx; best.nz = dz; best.at = o; best.id = null; best.disc = null;
      }
    }
    if (corner && short !== 1) { if (best.depth > deepest) best.side = side; continue; }
    const k = o * short, kx = p.x + sin * k + cos * side, kz = p.z + cos * k - sin * side;
    for (const c of discs) {
      if (Math.abs(level - (c.level ?? 0)) === 2) continue;
      const dx = kx - c.x, dz = kz - c.z, reach = r + c.r;
      if (dx >= reach || dx <= -reach || dz >= reach || dz <= -reach) continue;
      const d = Math.hypot(dx, dz), depth = reach - d;
      if (depth <= best.depth) continue;
      best.depth = depth; best.at = k; best.id = c.id; best.disc = c;
      best.nx = d > 1e-6 ? dx / d : 1;
      best.nz = d > 1e-6 ? dz / d : 0;
    }
    if (best.depth > deepest) best.side = side;
  }
  return best;
}
/** Lit une fois tout ce que les chocs savent de la carte, avant de jouer : au premier contact, l'image se figerait. */
export function warmTouch(ctx: SimContext): void {
  slantsOf(ctx.map); placedCars(ctx.map); stillCars(ctx); rampRail(ctx.map, 0);
}
/** Tolérance de contact, en mètres : invisible à l'écran. */
export const SKIN = 0.03;
export const fits = (ctx: SimContext, p: Pose3, shape: Shape, discs: readonly Disc[] = []): boolean => touch(ctx, p, shape, discs).depth <= SKIN;

export { groundAt } from '../query';
