/** Propriétaire : dev-rendu. Assemble la ville, les personnages, les effets et l'image finale. */
import {
  BatchedMesh, DataTexture, Group, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  OrthographicCamera, PCFShadowMap, PlaneGeometry, RGBAFormat, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { driveSettings, type Frame, type Renderer } from '../app/api';
import { angleDelta, INSIDE, PHONE_OPEN, V4_OPEN, areHostile, cellAt, cellCenter, cellIndex, civicOf, districtAt, distance, inMap, inRect, itemById, openRelays, rectCenter, turnOf, rectDistance, unitById, vehicleById, isUpstairs } from '../core/query';
import type { AssetId, Cell, CellKind, CellRect, CharacterModelId, EntityId, GameEvent, GangId, LootContainer, Man, MapDef, Mind, PropertyDef, PropertyUse, Unit, Vec2, WeaponId } from '../core/types';
import { moodOf } from '../core/npc';
import { isPhoneOut } from '../core/phone/read';
import { getMap, interiorOf } from '../core/world';
import { ASSETS, ENEMIES, GANGS, GEAR, HIDEOUT, MISSIONS, PLAYER, WEAPONS } from '../data';
import { GROUND_KINDS, PLAYER_ID, TICK_DT } from '../core/types';
import { Aftermath } from './aftermath';
import { Aim, onBody } from './aim';
import { loadLibrary, type Library } from './assets';
import { Hero, type HeroPose } from './avatar';
import { CITY_ZOOM_MAX, IsoCamera } from './camera';
import { Characters, clipFor, type ActorInput } from './characters';
import { City, Merger, startModels, type Placed } from './city';
import { Crowd, type CrowdPerson } from './crowd';
import { zonesOf } from './district';
import { Beams } from './beam';
import { Fx, PLUME } from './fx';
import { Guide } from './guide';
import { playFountains, type Fountain } from './fountain';
import { Home } from './home';
import { Heists, isHeistBox } from './heist';
import { Hurt } from './hurt';
import { isInvader, Live } from './live';
import { Knocked } from './knocked';
import { Lookout } from './lookout';
import { Lowering, type Driver } from './lower';
import { CIVIL, FOE, GOLD, HERO, Marks, POLICE, RIVAL, SHAPE, TEAM, type Rgb } from './marks';
import { follow, motionOf, shown } from './motion';
import { dashOf, HeldPhone } from './phone';
import { Post } from './post';
import { Minds } from './minds';
import { makeNoise, patchMaterial, REFLECT_LAYER, U } from './shared';
import { Sky } from './sky';
import { Traffic, type TrafficVehicle } from './traffic';
import { Weather } from './weather';
import { DECK, heightOf } from '../core/world/deck';
import { PortArm } from './gate';
import { gangColor, Turf } from './turf';
import { Bridges } from './bridge';

export interface RenderStats { calls: number; triangles: number; ms: number; scale: number; lights: number; geometries: number; textures: number }

/** Recul de la vue quand le joueur tire, par arme, de 0 à 1. */
/** Gestes d'un danseur, à la suite. */
const DANCE = ['Wave', 'talk', 'hands_up', 'talk', 'Wave', 'Idle_Neutral'];
/** Ce qui dépasse d'une façade, en mètres : appliques et enseignes. */
const EAVES = 1.1;
const PRICE_TAG = ['panneau_prix_auto'] as const;
const KICK: Record<WeaponId, number> = { pistolet: 0.25, revolver: 0.55, pm: 0.08, fusil_assaut: 0.16, fusil_pompe: 1, precision: 0.9, batte: 0, couteau: 0 };
/** Les gangs neufs ont leur tenue, dessinée à leurs couleurs : jamais teinte. Demandée à cette distance d'une de leurs rues, en mètres. */
const OUTFIT: Partial<Record<GangId, CharacterModelId>> = { ferrailleurs: 'ferrailleur_1', marquis: 'marquis_1', cercle: 'cercle_1' };
const DRESS_REACH = 260, DRESS_EVERY = 0.4;
/**
 * Tenue d'un gang qui a sa couleur. `worn` : son modèle à lui. Tant qu'il n'est pas là, ses hommes portent des étoffes teintes, chacun un peu plus
 * claire ou plus usée. Leur chef a sa propre silhouette, en manteau clair au milieu d'eux. Les trois premiers gangs ont déjà leurs personnages.
 */
const dyes = new Map<string, Rgb>();
function gangLook(u: Unit): { model: string; dye?: Rgb; worn?: CharacterModelId } | null {
  if (u.faction !== 'gang' || !u.gang || !GANGS[u.gang]?.color) return null;
  if (u.enemy && ENEMIES[u.enemy].boss) return { model: CHIEF.model, dye: CHIEF.dye, worn: u.enemy === 'doyen' ? 'doyen_1' : undefined };
  const shade = u.id % 4, key = `${u.gang}${shade}`;
  let dye = dyes.get(key);
  if (!dye) { const c = gangColor(u.gang), k = 0.5 + shade * 0.13; dyes.set(key, (dye = [c[0] * k, c[1] * k * 0.88, c[2] * k])); }
  return { model: u.model, dye, worn: OUTFIT[u.gang] };
}
const CHIEF: { model: string; dye: Rgb } = { model: 'docker_chef', dye: [0.26, 0.185, 0.11] };
/** Gestes de tout le corps : pas de jambes à part. */
const WHOLE = new Set<Unit['action']>(['porte', 'lance', 'panique']);
const RING: Record<Unit['faction'], Rgb> = { equipe: TEAM, gang: RIVAL, police: POLICE, civil: CIVIL };
const MENU_SPOT: Vec2 = { x: 52, z: 24 };
/** Bâtiments chargés avant de jouer : à cette distance du menu et de la planque, en mètres. */
const START_REACH = 100;
/** Un ordre de suivre un point à moins de cette distance d'un homme désigne cet homme. */
const FOCUS_REACH = 1.6;
/** Avance de la caméra sur un homme qui marche, en secondes. */
const LEAD = 0.7;
/** L'ouverture reste sur un mort pendant ce temps, puis tant qu'il est à fouiller près de l'équipe. */
const DEATH_OPEN = 3.5;
/** Secondes de route préparées d'avance, en plus de ce que l'image montre. */
const STREAM_LEAD = 2.6;
/** Temps donné aux morceaux de ville à chaque image, au menu et à la planque : la simulation y laisse de la place. En millisecondes. */
const CALM_BUDGET = 7;
/** Voiture suivie : recul par m/s, et recul maximal. */
const SPEED_VIEW = 0.75, SPEED_VIEW_MAX = 12;
const BODY_REACH = 14;
/** Ouverture d'un toit : durée, attente avant de refermer (en secondes), largeur du bord qui balaie la pièce (part du trajet). */
const ROOF_TIME = 0.6;
const ROOF_HOLD = 0.3;
const ROOF_SOFT = 0.35;
/** Zone d'une rue du gang en balade : pleine à cette distance de l'équipe, éteinte à `MISSIONS.sortie.actionRange`. */
const ZONE_NEAR = 28;

/** Personnage du joueur. Avance de la vue vers le curseur : part de l'écart et maximum, en mètres. */
const HERO_LEAD = 0.15, HERO_LEAD_MAX = 3;
/** Hauteur de vue autour de lui, en mètres : au calme, puis en visée, en combat ou au volant. Dans une maison, les murs bornent déjà le regard. */
const HERO_VIEW = 19.5, WIDE_VIEW = 26, INDOOR_VIEW = 18, INDOOR_WIDE = 21;
/** Un ennemi qui l'a repéré compte jusqu'à cette distance ; la vue reste large ce temps après le dernier danger, en secondes. */
const FIGHT_REACH = 24, FIGHT_HOLD = 4;
/** Repères de la ville : de quelle distance ils se voient. */
const SIGN_REACH = 26;
/** Objet posé devant un bien au joueur, selon son usage. Les autres usages n'ont que la lanterne. */
const USE_PROP: Partial<Record<PropertyUse, AssetId>> = { atelier: 'bien_atelier', garage: 'bien_garage', logement: 'bien_logement' };
/** Du pied de la lanterne à sa cage, vers sa droite. */
const LANTERN_ARM = 0.12;
/** Passage gardé libre de chaque côté du milieu d'une porte, en mètres. */
const DOOR_FREE = 1.1;
/** De la lanterne à cet objet, le long de la façade, en mètres. */
const LANTERN_GAP = 1.4;
/** Humeur d'un quartier sous laquelle les volets se ferment, et part fermée quand elle est au plus bas. */
const SHUT_FROM = -0.35, SHUT_MOST = 0.85;
/** Ouverture dans le bâtiment qui le cache, lui, puis sa voiture ; dans celui qui cache quelqu'un d'autre ou un objet utile. En mètres. */
const HERO_OPEN = 2.3, CAR_OPEN = 3.8, OTHER_OPEN = 3.2, THING_OPEN = 2;
/** Durée pour ouvrir puis refermer, et temps d'attente avant de refermer, en secondes. */
const BREACH_IN = 0.22, BREACH_OUT = 0.35, BREACH_HOLD = 0.25;
/** Force d'un choc sous laquelle l'image ne bouge pas : frotter un mur ne la secoue pas. */
const SCRAPE = 0.12;
/** Cheminées qui fument : hauteur de la bouche, en mètres. */
const CHIMNEYS: Partial<Record<string, number>> = { fonderies_cheminee_a: 46.2 };
/** Rayon où lampadaires et feux s'effacent devant sa voiture, en mètres. */
const VEIL = 4;
/** Part d'ombre ôtée au volant. */
const SHADE = 0.4;
/** Un objet utile n'ouvre un mur que s'il est à cette distance du personnage. */
const THING_REACH = 5;

/** Ce que le rendu sait faire en plus du contrat commun. Listes relues à chaque image : les mêmes tableaux peuvent servir. */
export interface CityRenderer extends Renderer {
  stats(): RenderStats;
  /** Morceaux de ville : place prise, temps de fabrication. */
  usage(reset?: boolean): Record<string, unknown>;
  /** Photo de la carte : vue plongeante au-dessus de ce point, nord en haut, sans pluie ni brume. `view` : 200 m au plus. Null : retour au jeu. */
  aerial(spot: { x: number; z: number; view: number; lift: number } | null): void;
  /** Passants en plus de ceux de la partie : pour la démo. */
  setCrowd(people: readonly CrowdPerson[]): void;
  /** Véhicules en plus de ceux de la partie : pour la démo. */
  setTraffic(vehicles: readonly TrafficVehicle[]): void;
}

export function createRenderer(canvas: HTMLCanvasElement, map: MapDef = getMap()): CityRenderer {
  const gl = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = PCFShadowMap;
  gl.info.autoReset = false;

  const scene = new Scene();
  const iso = new IsoCamera(map);
  const post = new Post();
  const marks = new Marks(), over = new Marks(true);
  const hero = new Hero(), aim = new Aim(), phone = new HeldPhone();
  const fx = new Fx();
  const minds = new Minds(map);
  const hurt = new Hurt();
  const guide = new Guide(map);
  let lookout: Lookout | null = null;
  /** Biens au joueur, là où brille leur lanterne. */
  let lanterns: { x: number; y: number; z: number }[] = [];
  /** Temps qui reste avant que la vue ne se resserre après un danger. */
  let danger = 0;
  U.uNoise.value = makeNoise();

  // Soleil ou lune : seule lumière avec ombres.
  const sky = new Sky();
  scene.add(sky.light, sky.light.target, marks.mesh, over.mesh, fx.group, minds.group, phone.group);

  // Reflet : la scène vue par une caméra passée sous le sol.
  const mirrorCamera = new OrthographicCamera();
  mirrorCamera.layers.set(REFLECT_LAYER);
  const ground = {
    uMirror: { value: post.mirror.texture }, uMirrorDepth: { value: post.mirror.depthTexture }, uMirrorMat: { value: new Matrix4() },
    uMirrorUp: { value: new Vector2() }, uMirrorRight: { value: new Vector2() }, uMirrorOn: { value: 1 },
  };

  // Masque des zones à révéler, une valeur par case, dans un cadre qui suit la caméra. Les cases y sont comptées depuis son coin.
  const VIEW = 320, RECENTER = 48;
  const cadre = { x: 0, z: 0 };
  const maskData = new Uint8Array(VIEW * VIEW * 4);
  let mask = new Float32Array(VIEW * VIEW);
  const maskGoal = new Float32Array(VIEW * VIEW);
  let maskTemp = new Float32Array(VIEW * VIEW);
  /** Seule la partie du masque qui bouge est recalculée : cases x0, z0, x1, z1 (comprises), vide si x1 < x0. */
  type Box = [number, number, number, number];
  const NOWHERE: Box = [VIEW, VIEW, -1, -1];
  let maskGoalBox: Box = [...NOWHERE];
  let maskBox: Box = [...NOWHERE];
  const widen = (b: Box, x0: number, z0: number, x1: number, z1: number) => {
    b[0] = Math.min(b[0], x0); b[1] = Math.min(b[1], z0); b[2] = Math.max(b[2], x1); b[3] = Math.max(b[3], z1);
  };
  /** Instant de chaque mort, à l'horloge de l'animation : la pause ne le fait pas avancer. */
  const deaths = new Map<EntityId, number>();
  let animClock = 0;
  const maskTexture = new DataTexture(maskData, VIEW, VIEW, RGBAFormat);
  maskTexture.magFilter = maskTexture.minFilter = LinearFilter;
  const zones = zonesOf(map);
  const INTERIEUR = GROUND_KINDS.indexOf('interieur');
  /** Recentre le cadre quand la caméra s'en éloigne : ce qui était ouvert le reste. */
  function centerMask(at: Vec2, force = false): void {
    if (!force && Math.abs(at.x - cadre.x - VIEW / 2) < RECENTER && Math.abs(at.z - cadre.z - VIEW / 2) < RECENTER) return;
    const x0 = Math.round(at.x) - VIEW / 2, z0 = Math.round(at.z) - VIEW / 2, dx = x0 - cadre.x, dz = z0 - cadre.z;
    maskTemp.fill(0);
    if (!force) for (let j = Math.max(0, maskBox[1] - dz); j <= Math.min(VIEW - 1, maskBox[3] - dz); j++) for (let i = Math.max(0, maskBox[0] - dx); i <= Math.min(VIEW - 1, maskBox[2] - dx); i++) maskTemp[j * VIEW + i] = mask[(j + dz) * VIEW + i + dx];
    [mask, maskTemp] = [maskTemp, mask];
    if (maskBox[2] >= maskBox[0]) {
      maskBox = [Math.max(0, maskBox[0] - dx), Math.max(0, maskBox[1] - dz), Math.min(VIEW - 1, maskBox[2] - dx), Math.min(VIEW - 1, maskBox[3] - dz)];
      if (maskBox[2] < maskBox[0] || maskBox[3] < maskBox[1]) maskBox = [...NOWHERE];
    }
    maskGoal.fill(0);
    cadre.x = x0; cadre.z = z0;
    for (let j = 0; j < VIEW; j++) for (let i = 0; i < VIEW; i++) {
      const x = x0 + i, z = z0 + j, o = (j * VIEW + i) * 4;
      maskData[o] = mask[o / 4] * 255;
      maskData[o + 1] = inMap(map, x, z) && map.ground[cellIndex(map, x, z)] === INTERIEUR ? 255 : 0;
      // Les quartiers changent lentement : une lecture toutes les quatre cases.
      if ((i & 3) === 0 && (j & 3) === 0) { const q = zones.at(x + 2, z + 2); maskData[o + 2] = q.port * 255; maskData[o + 3] = q.centre * 255; }
      else { const from = ((j & ~3) * VIEW + (i & ~3)) * 4; maskData[o + 2] = maskData[from + 2]; maskData[o + 3] = maskData[from + 3]; }
    }
    U.uMapRect.value.set(x0, z0, 1 / VIEW, 1 / VIEW);
    dry.was = dryIn();
    maskTexture.needsUpdate = true;
  }
  U.uReveal.value = maskTexture;
  const clinic = map.hideout.rooms.infirmerie;
  U.uClinic.value.set(clinic.cx + 0.06, clinic.cz - 0.7, clinic.cx + clinic.w + 0.7, clinic.cz + clinic.d + 0.7);

  let lib: Library | null = null;
  let city: City | null = null;
  let bridges: Bridges | null = null;
  let portArm: PortArm | null = null;
  let turf: Turf | null = null;
  let weather: Weather | null = null;
  let people: Characters | null = null;
  let crowd: Crowd | null = null;
  let traffic: Traffic | null = null;
  let fountains: Fountain[] = [];
  let live: Live | null = null;
  let lowering: Lowering | null = null;
  let knocked: Knocked | null = null;
  let home: Home | null = null;
  let aftermath: Aftermath | null = null;
  let crowdList: readonly CrowdPerson[] = [];
  let trafficList: readonly TrafficVehicle[] = [];
  let cityVersion = 0;
  let last: Frame | null = null;
  let phase = '';
  let missionId: EntityId | null = null;
  /** Dernier appel de `groundAt` : le réticule reste collé au curseur de l'image affichée. */
  let pointer: { x: number; y: number; age: number } | null = null;
  let hitStop = 0;
  let size = { w: 1, h: 1, ratio: 1 };
  let scale = 1;
  let slow = 0;
  let quality: 'basse' | 'haute' = 'haute';
  let frameMs = 16;
  /**
   * Une partie du dessin qui échoue est sautée pour cette image, les autres se dessinent : sans cela, une seule erreur figeait tout l'écran.
   * Elle est écrite une fois dans la console, puis réessayée à l'image suivante.
   */
  const told = new Set<string>();
  const safely = (part: string, draw: () => void): void => {
    try { draw(); } catch (error) {
      if (told.has(part)) return;
      told.add(part);
      console.error(`Dessin sauté, le reste continue (${part})`, error);
    }
  };
  let stats: RenderStats = { calls: 0, triangles: 0, ms: 0, scale: 1, lights: 6, geometries: 0, textures: 0 };

  // Décor qui change en cours de partie : mobilier de la planque, voitures de police, conteneurs.
  const dynamic = new Group();
  scene.add(dynamic);
  let dynamicKey = '';
  /** Ouverture affichée de chaque conteneur, de 0 à 1. */
  const openness = new Map<EntityId, number>();
  const heists = new Heists(map);
  let propMaterial: MeshLambertMaterial | null = null;
  let propNeon: MeshBasicMaterial | null = null;
  let beacons: { x: number; y: number; z: number; blue: boolean }[] = [];
  let thrown: { from: Vector3; to: Vector3; t: number; time: number; accessory: string }[] = [];
  const bottles = new Map<string, Mesh[]>();
  /** Véhicule suivi à l'image précédente. */
  let ridden: EntityId | null = null;
  /** `libre` : le joueur tient la caméra. `suivi` : elle accompagne les hommes choisis. */
  let watch: 'libre' | 'suivi' = 'libre';
  /** Homme demandé par `focusOn`, jusqu'à la prochaine sélection. */
  let watchId: EntityId | null = null;
  /** Derniers hommes suivis : tout désélectionner ne déplace pas la vue. */
  let watchIds: EntityId[] = [];
  let watchKey = '';
  const lastBlast = new Map<EntityId, { dx: number; dz: number; at: number; shotgun: boolean }>();

  function applySize(): void {
    const cap = quality === 'haute' ? 1.4 : 1;
    const ratio = Math.min(size.ratio, cap) * scale;
    gl.setPixelRatio(ratio);
    gl.setSize(size.w, size.h, false);
    post.resize(Math.max(1, Math.floor(size.w * ratio)), Math.max(1, Math.floor(size.h * ratio)));
    iso.resize(size.w, size.h);
  }

  // --- Personnage du joueur --------------------------------------------------------------

  /** Place affichée d'une unité : prédite pour le personnage, entre deux pas pour les autres. */
  function placeOf(u: Unit, alpha: number): { x: number; z: number; heading: number; speed: number } {
    const h = hero.pose;
    return h && h.unit === u ? { x: h.x, z: h.z, heading: h.heading, speed: h.speed } : shown(u, alpha);
  }
  /** Le personnage est affiché par la prédiction et tenu au centre : à pied, contrôle direct. */
  const conducted = (frame: Frame): HeroPose | null => (frame.view.control === 'direct' && hero.pose && hero.pose.unit.vehicleId === null ? hero.pose : null);
  /** Sol sous le curseur dans l'image en cours, ou point visé si personne ne suit la souris. */
  function cursorPoint(frame: Frame): Vec2 | null {
    const { aim: asked } = frame.state.player.intent;
    if (isPhoneOut(frame.state)) return null;
    if (!asked || !pointer || pointer.age > 3) return asked;
    const n = toNdc(pointer.x, pointer.y);
    return iso.ground(n.x, n.z);
  }

  // --- Habitants --------------------------------------------------------------------------

  /** Dans une maison ou un lieu public. */
  const insideOf = ({ state }: Frame): boolean => !!state.homes.active?.enteredBy || !!state.homes.sheet || civicOf(state) !== null;
  /** À un autre étage que le personnage : on ne le voit pas. */
  const elsewhere = (u: Unit): boolean => isUpstairs(u.pos) && u.pos.level !== hero.pose?.unit.pos.level;
  /** À son étage, quelqu'un lui en veut ou a donné l'alerte : le changement d'étage ne le cache pas. */
  function threatened(frame: Frame): boolean {
    const own = hero.pose?.unit, mission = frame.state.mission;
    if (!own || !mission || !frame.state.homes.sheet) return false;
    return mission.units.some((u) => u !== own && u.visible && u.life === 'actif' && u.pos.level === own.pos.level && (areHostile(own, u) || isFoe(frame, u) || mindOf(frame, u)?.mode === 'alerte'));
  }
  /** Dans la rue, ou à l'étage du personnage. Le reste n'est pas à l'image. */
  const onFloor = (p: Vec2 | Cell): boolean => ((p.level ?? 0) >= INSIDE ? p.level : 0) === (hero.pose && isUpstairs(hero.pose.unit.pos) ? hero.pose.unit.pos.level : 0);
  /** Unité du corps qu'il porte. */
  const carriedUnit = ({ state }: Frame): EntityId | null => state.npc.bodies.find((b) => b.id === state.player.bodyId)?.unitId ?? null;
  const mindOf = (frame: Frame, u: Unit): Mind | null => frame.state.npc.minds[u.id] ?? null;
  /** Habitant ou passant qui se bat : son camp ne le dit pas, son choix si. */
  function isFoe(frame: Frame, u: Unit): boolean {
    if (u.faction !== 'civil' || u.life !== 'actif') return false;
    const mind = mindOf(frame, u);
    return mind?.mode === 'alerte' && mind.reaction === 'se_battre';
  }
  /** Dans un lieu ouvert au public, tout le monde se voit : seule une fouille ou une fusillade se joue à la ligne de vue. */
  const inSight = (u: Unit): boolean => u.visible || (!!home?.busy && u.faction === 'civil' && u.pos.level === INSIDE && u.life === 'actif');
  /** Place d'un habitant : couché, il est sur son lit et non à côté. */
  function restOf(frame: Frame, u: Unit): { x: number; z: number; heading: number; speed: number; lying?: ActorInput['lying']; seated?: boolean } {
    const p = placeOf(u, frame.alpha), mind = mindOf(frame, u);
    if (!mind || u.life !== 'actif' || u.carriedBy !== null || p.speed > 0.05) return p;
    const spot = mind.asleep || mind.mode === 'calme' ? home?.seat(u, mind.asleep, mind.memo.pose === 'assis' && typeof mind.memo.place === 'number' ? mind.memo.place : null) : null;
    return spot ? { ...spot, speed: 0, seated: !mind.asleep } : p;
  }
  /** Geste d'un habitant, sans parler : ce qu'il a compris se lit au corps. Null : son action habituelle. */
  function mindClip(mind: Mind, moving: boolean): string | null {
    if (mind.asleep) return 'Idle_Neutral';
    if (moving) return null;
    if (mind.call) return 'phone';
    if (mind.mode === 'alerte') switch (mind.reaction) {
      case 'obeir': case 'faire_semblant': return 'hands_up';
      case 'se_cacher': return 'crouch';
      default: return null;
    }
    // Client d'un lieu : à table, ou sur la piste. Chacun change de geste à son heure.
    if (mind.memo.pose === 'danse') return DANCE[Math.floor(U.uTime.value / 2.4 + mind.unitId * 0.37) % DANCE.length];
    return mind.mode === 'mefiant' && mind.demand ? 'talk' : null;
  }
  /** Ce que le personnage a sur lui. L'outil ne se montre que pendant le geste. */
  function gearOf({ state }: Frame): ActorInput['gear'] {
    const { supplies, bag, masked } = state.player, active = state.homes.active, task = active?.task ?? null;
    const big = supplies.includes('grand_sac'), any = big || supplies.includes('sac');
    const own = active && task && task.unitId === hero.pose?.unit.id;
    const tool = active?.lock ? 'trousse_crochets' : !own ? null
      : task.kind === 'entree' ? (active.memo.entree === 'force' && supplies.includes('pied_de_biche') ? 'outil_pied_de_biche' : null)
      : active.memo.coffre !== true && interiorOf(map, active.homeId)?.furniture[task.index]?.loot === 'coffre' ? 'outil_perceuse' : null;
    return { bag: big ? 'sac_dos' : any ? 'sac_butin' : null, fill: Math.min(1, bag.length / (big ? PLAYER.bag.grand_sac : PLAYER.bag.sac)), masked, tool };
  }

  // --- Caméra --------------------------------------------------------------------------

  const objectiveSpot = (mission: NonNullable<Frame['state']['mission']>): Vec2 =>
    rectCenter(mission.kind === 'braquage' ? map.heist.interior : mission.captureZone ?? map.streets[mission.streetId].captureZone);

  function startMissionView(mission: NonNullable<Frame['state']['mission']>, fromHideout: boolean): void {
    const team = mission.units.filter((u) => u.faction === 'equipe' && u.life !== 'parti' && u.life !== 'mort');
    const view = mission.sortie?.player ? HERO_VIEW : mission.sortie ? 27 : 24;
    // Équipe dispersée (partie reprise) : le milieu serait vide, on vise le groupe le plus nombreux.
    const group = team.map((a) => team.filter((u) => distance(u.pos, a.pos) < view * 0.55))
      .reduce<Unit[]>((best, g) => (g.length > best.length ? g : best), []);
    const c = group.length
      ? { x: group.reduce((s, u) => s + u.pos.x, 0) / group.length, z: group.reduce((s, u) => s + u.pos.z, 0) / group.length }
      : rectCenter(mission.area);
    // Sortie en ville : la vue glisse de la planque à la rue, sans coupure ni visite guidée.
    const own = team.find((u) => u.manId === PLAYER_ID);
    iso.focus(own ? own.pos : c, !(mission.sortie && fromHideout));
    iso.reset();
    iso.setView(view);
    danger = 0;
    watch = 'suivi';
    watchId = null;
    watchIds = team.map((u) => u.id);
    watchKey = '';
    if (mission.sortie) return;
    const goal = objectiveSpot(mission);
    // Une mission reprise en cours de route garde la vue sur l'équipe.
    if (mission.elapsed < 1 && distance(c, goal) > 12) iso.startTour(c, goal);
  }

  /** Point à suivre : le centre des hommes choisis, ou du groupe le plus proche s'ils sont trop dispersés. */
  function watchPoint(frame: Frame): Vec2 | null {
    const mission = frame.state.mission!;
    const here = (u: Unit) => u.faction === 'equipe' && u.life !== 'mort' && u.life !== 'parti';
    const car = vehicleById(frame.state, ridden);
    if (car) {
      const p = shown(car, frame.alpha), ahead = Math.min(8, Math.max(-5, car.speed * LEAD * 0.8));
      // En haut d'un pont, on la voit plus loin que sa place au sol.
      const high = heightOf(map, { ...p, level: car.pos.level }), shift = U.uShift.value;
      return { x: p.x + Math.sin(p.heading) * ahead + shift.x * high, z: p.z + Math.cos(p.heading) * ahead + shift.y * high };
    }
    const one = watchId === null ? null : unitById(frame.state, watchId);
    if (one && here(one)) return placeOf(one, frame.alpha);
    const active = mission.units.filter((u) => here(u) && u.life === 'actif');
    const chosen = active.filter((u) => watchIds.includes(u.id));
    // Un peu d'avance dans le sens de la marche : compense le retard du ressort.
    const spots = (chosen.length ? chosen : active).map((u) => {
      const p = placeOf(u, frame.alpha);
      return { x: p.x + Math.sin(p.heading) * p.speed * LEAD, z: p.z + Math.cos(p.heading) * p.speed * LEAD };
    });
    if (!spots.length) return null;
    const near = spots.reduce((a, b) => (distance(b, iso.target) < distance(a, iso.target) ? b : a));
    const group = spots.filter((p) => distance(p, near) < iso.view * 0.55);
    return { x: group.reduce((s, p) => s + p.x, 0) / group.length, z: group.reduce((s, p) => s + p.z, 0) / group.length };
  }

  /** La vue s'élargit quand il a besoin de voir loin, et revient près de lui au calme. En pause, elle ne bouge pas. */
  function updateView(frame: Frame | null, realDt: number): void {
    const own = hero.pose, mission = frame?.state.mission;
    if (!frame || !own || !mission?.sortie?.player || frame.state.time.paused) return;
    const { unit } = own, { aiming } = frame.state.player.intent;
    const threat = mission.units.some((u) => u.visible && u.life === 'actif' && distance(u.pos, own) < FIGHT_REACH
      && ((areHostile(unit, u) && (u.ai?.mode === 'combat' || u.targetId === unit.id)) || isFoe(frame, u)));
    danger = threat || own.ready || aiming ? FIGHT_HOLD : Math.max(0, danger - realDt);
    // L'arme levée le temps d'un geste compte comme un danger ; la visée tenue aussi, mais elle se relâche plus vite.
    if (aiming && !threat) danger = Math.min(danger, 1);
    const inside = home?.shown && insideOf(frame), wide = danger > 0 || unit.vehicleId !== null;
    iso.suit(inside ? (wide ? INDOOR_WIDE : INDOOR_VIEW) : wide ? WIDE_VIEW : HERO_VIEW, realDt);
  }

  function updateWatch(frame: Frame | null, realDt: number): void {
    const mission = frame?.state.mission;
    if (!frame || !mission) return;
    const { view } = frame;
    const key = view.selectedUnitIds.join();
    const changed = key !== watchKey;
    if (changed) {
      watchKey = key;
      if (view.selectedUnitIds.length) watchIds = [...view.selectedUnitIds];
      if (key !== String(watchId)) watchId = null;
    }
    const frozen = frame.state.time.paused || frame.state.phase !== 'mission';
    iso.ride(!!hero.pose && hero.pose.unit.vehicleId !== null && frame.state.phase === 'mission');
    // Le personnage tient la vue ; au volant ou en passager, c'est sa voiture. En pause active, elle redevient libre.
    const own = view.control === 'direct' && !frozen ? hero.pose : null;
    if (own && own.unit.vehicleId === null) {
      ridden = null;
      watch = 'suivi';
      watchId = own.unit.id;
      const at = own.direct && !isPhoneOut(frame.state) ? frame.state.player.intent.aim : null;
      const dx = at ? (at.x - own.x) * HERO_LEAD : 0, dz = at ? (at.z - own.z) * HERO_LEAD : 0;
      const k = Math.min(1, HERO_LEAD_MAX / Math.max(1e-6, Math.hypot(dx, dz)));
      iso.track(own, { x: dx * k, z: dz * k }, realDt);
      return;
    }
    const riding = own?.unit.vehicleId ?? view.followVehicleId ?? null;
    if (riding !== ridden) { ridden = riding; if (riding !== null) watch = 'suivi'; }
    if (iso.touring) {
      // L'interface choisit l'équipe toute seule à la première image : ce n'est pas un geste du joueur.
      const acted = frame.events.some((e) => (e.type === 'order_given' && e.byPlayer) || e.type === 'pause_changed' || e.type === 'command_rejected');
      if (acted || frozen || view.pendingOrder || view.selectionBox || (changed && mission.elapsed > 0.3)) cutTour();
      return;
    }
    // La carte ne glisse pas sous un cadre de sélection.
    if (watch !== 'suivi' || frozen || view.selectionBox) { iso.hold(); return; }
    const p = watchPoint(frame);
    const car = vehicleById(frame.state, riding);
    if (own && car) {
      const at = shown(car, frame.alpha), v = motionOf(car, frame.alpha), { steering, camera } = driveSettings(frame.settings);
      // Façon « Direction » : tant qu'une touche montre un côté de l'écran, tourner la vue changerait ce côté, et la voiture tournerait en rond.
      const asked = steering === 'direction' && (car.input.throttle !== 0 || car.input.steer !== 0);
      const back = v.vx * Math.sin(at.heading) + v.vz * Math.cos(at.heading) < 0;
      iso.drive(at, { x: v.vx, z: v.vz }, realDt, { on: camera === 'suit', still: asked || back, heading: at.heading });
      return;
    }
    if (p) iso.follow(p, realDt, car ? Math.min(SPEED_VIEW_MAX, Math.abs(car.speed) * SPEED_VIEW) : 0); else iso.hold();
  }
  /** Le joueur agit pendant la présentation : retour direct sur l'équipe. */
  function cutTour(): void {
    if (!iso.touring) return;
    iso.endTour();
    const p = last?.state.mission ? watchPoint(last) : null;
    if (p) iso.focus(p);
  }

  /** Où va la vue : à cette distance devant elle, la ville se prépare déjà. Lissé, pour ne pas refaire le même morceau à chaque virage. */
  const drift = { x: 0, z: 0, ax: 0, az: 0, turn: 0, facing: 0 };
  /** Rayon au sol de ce que montre la caméra, ombres et débords compris, en mètres. */
  const sight = (): number => Math.max(iso.view * iso.aspect, iso.view / iso.dir.y) / 2 + 12;
  function heading(dt: number): { x: number; z: number } {
    const { target } = iso, vx = (target.x - drift.x) / Math.max(dt, 0.004), vz = (target.z - drift.z) / Math.max(dt, 0.004), jump = Math.hypot(vx, vz) > 90;
    drift.x = target.x; drift.z = target.z;
    // En voiture, la route tourne avec le volant : on prépare ce qui vient après le virage, pas ce qui est tout droit.
    const car = last && ridden !== null ? vehicleById(last.state, ridden) : null;
    let gx = vx * STREAM_LEAD, gz = vz * STREAM_LEAD, k = 1 - Math.exp(-dt * 1.4);
    // Tant que la vue rejoint une voiture lointaine, c'est le chemin de la vue qui compte.
    if (car && Math.abs(car.speed) > 6 && Math.hypot(car.pos.x - target.x, car.pos.z - target.z) < 60) {
      const rate = angleDelta(drift.facing, car.heading) / Math.max(dt, 0.004), t = Math.min(1, dt * 5);
      drift.turn += (Math.max(-2.5, Math.min(2.5, rate)) - drift.turn) * t;
      const bend = Math.max(-1.2, Math.min(1.2, drift.turn * 0.6 + car.steer * Math.sign(car.speed) * 0.4)), h = car.heading + bend, far = car.speed * STREAM_LEAD;
      gx = Math.sin(h) * far; gz = Math.cos(h) * far; k = 1 - Math.exp(-dt * 3);
    } else drift.turn = 0;
    drift.facing = car?.heading ?? 0;
    drift.ax += ((jump ? 0 : gx) - drift.ax) * k;
    drift.az += ((jump ? 0 : gz) - drift.az) * k;
    return { x: drift.ax, z: drift.az };
  }

  // --- Décor changeant -------------------------------------------------------------

  function containerPlace(c: LootContainer, state: Frame['state']): Placed | null {
    if (isHeistBox(c) || c.kind === 'coffre_fort' && c.cell.level) return heists.place(state, lib!, c, openness.get(c.id) ?? 0);
    const p = cellCenter(c.cell);
    const asset = c.kind === 'caisse' ? 'caisse_butin' : c.kind === 'corps' ? 'sac_butin' : c.kind as AssetId;
    if (c.kind === 'corps') {
      const u = unitById(state, c.unitId);
      if (c.opened) return null;
      return u ? { asset, x: u.pos.x + 0.55, z: u.pos.z + 0.35, rotY: 0.6 } : { asset, x: p.x, z: p.z, rotY: 0.6 };
    }
    const y = c.kind === 'caisse_enregistreuse' ? 1.05 : 0;
    // La caisse tourne le dos au client : clavier côté vendeur.
    return { asset, x: p.x, y, z: p.z, rotY: c.kind === 'caisse_enregistreuse' ? Math.PI : 0, open: openness.get(c.id) ?? 0 };
  }

  function furniture(frame: Frame): Placed[] {
    const out: Placed[] = [];
    const { rooms } = map.hideout;
    const level = (id: keyof typeof rooms) => frame.state.rooms[id].level;
    const beds = level('dortoir') > 0 ? HIDEOUT.rooms.dortoir.maxMenByLevel[level('dortoir')] : 0;
    const d = rooms.dortoir;
    for (let i = 0; i < Math.min(beds, 8); i++) {
      out.push({ asset: 'lit', x: d.cx + 0.6 + (i % 2) * (d.w - 1.2), z: d.cz + 1.1 + Math.floor(i / 2) * 2.5, rotY: 0 });
    }
    // Atelier : tout contre le mur du fond, le cadre jaune est aux voitures (`hideout.garageSlots`).
    const a = rooms.atelier, al = level('atelier');
    if (al >= 1) out.push({ asset: 'etabli', x: a.cx + 0.1, z: a.cz + 0.5, rotY: 0 });
    if (al >= 2) out.push({ asset: 'caisse_butin', x: a.cx + a.w + 0.75, z: a.cz + 1.5, rotY: -0.15 });
    if (al >= 3) out.push({ asset: 'armoire_outils', x: a.cx + 1.65, z: a.cz + 0.4, rotY: 0 });
    if (al >= 4) out.push({ asset: 'etabli', x: a.cx + 4.15, z: a.cz + 0.5, rotY: 0 });
    if (al >= 5) out.push({ asset: 'armoire_outils', x: a.cx + 2.65, z: a.cz + 0.4, rotY: 0 });
    // Armurerie et bureau : contre les cloisons, l'allée de la porte reste libre.
    const w = rooms.armurerie, wl = level('armurerie');
    if (wl >= 1) out.push({ asset: 'ratelier_armes', x: w.cx + 0.27, z: w.cz + 1.3, rotY: Math.PI / 2 });
    if (wl >= 3) out.push({ asset: 'caisse_munitions', x: w.cx + 0.36, z: w.cz + 2.8, rotY: Math.PI / 2 });
    if (wl >= 5) out.push({ asset: 'caisse_munitions', x: w.cx + 0.36, z: w.cz + 2.8, y: 0.8, rotY: Math.PI / 2 + 0.2 });
    const o = rooms.bureau, ol = level('bureau');
    if (ol >= 1) out.push({ asset: 'bureau_chef', x: o.cx + o.w - 0.5, z: o.cz + 1.5, rotY: -Math.PI / 2 });
    if (ol >= 3) out.push({ asset: 'classeur', x: o.cx + o.w - 0.35, z: o.cz + 2.95, rotY: -Math.PI / 2 });
    const f = rooms.infirmerie, fl = level('infirmerie');
    if (fl >= 1) out.push({ asset: 'lit_medical', x: f.cx + f.w - 0.6, z: f.cz + 1.2, rotY: 0 });
    if (fl >= 2) out.push({ asset: 'lit_medical', x: f.cx + f.w - 0.6, z: f.cz + 4, rotY: 0 });
    if (fl >= 3) out.push({ asset: 'armoire_medicale', x: f.cx + 0.7, z: f.cz + 0.35, rotY: 0 });
    if (fl >= 4) out.push({ asset: 'lit_medical', x: f.cx + f.w - 0.6, z: f.cz + 6.8, rotY: 0 });
    if (fl >= 5) out.push({ asset: 'armoire_medicale', x: f.cx + 1.8, z: f.cz + 0.35, rotY: 0 });
    return out;
  }

  /** Homme affiché dans la planque : debout à un poste, ou couché. */
  interface Resident { man: Man; x: number; z: number; heading: number; clip: string; armed: boolean; lying?: { y: number; bend: number } }
  let residents: Resident[] = [];
  /** Poste de chaque homme valide, gardé d'une image à l'autre. */
  const posts = new Map<EntityId, string>();

  /** Postes debout, du plus parlant au plus banal, loin des meubles. */
  function standing(placed: Placed[]): { id: string; x: number; z: number; heading: number; clip: string }[] {
    const { dortoir: d, atelier: a, infirmerie: f, armurerie: w, bureau: o } = map.hideout.rooms;
    const has = (asset: string) => placed.some((p) => p.asset === asset);
    const bench = placed.find((p) => p.asset === 'etabli');
    const spots = [
      ...(bench ? [{ id: 'etabli', x: bench.x - 0.7, z: bench.z + 0.78, heading: Math.PI, clip: 'Interact' }] : []),
      ...(has('ratelier_armes') ? [{ id: 'ratelier', x: w.cx + 1.05, z: w.cz + 1.35, heading: -Math.PI / 2, clip: 'arme' }] : []),
      ...(has('bureau_chef') ? [{ id: 'bureau', x: o.cx + 0.6, z: o.cz + 1.5, heading: Math.PI / 2, clip: 'talk' }] : []),
      { id: 'lits', x: d.cx + d.w / 2, z: d.cz + 4.2, heading: 0.5, clip: 'Idle_Neutral' },
      { id: 'porte', x: a.cx + 0.8, z: a.cz + 8.6, heading: 0.5, clip: 'arme' },
      { id: 'garage', x: a.cx + a.w + 0.75, z: a.cz + 5, heading: -1.3, clip: 'Idle' },
      { id: 'soins', x: f.cx + 1.3, z: f.cz + 7.4, heading: 0.2, clip: 'Idle_Neutral' },
      { id: 'rideau', x: a.cx + a.w - 0.1, z: a.cz + 9, heading: -0.4, clip: 'arme' },
      { id: 'cloison', x: a.cx - 0.6, z: a.cz + 5, heading: 1.2, clip: 'Idle' },
      { id: 'visite', x: f.cx + 1.6, z: f.cz + 3.4, heading: 1.3, clip: 'Idle' },
      { id: 'fond', x: a.cx + a.w + 0.75, z: a.cz + 2.9, heading: -1.1, clip: 'Idle_Neutral' },
      { id: 'dortoir', x: d.cx + d.w / 2, z: d.cz + 9.4, heading: 0.9, clip: 'Idle' },
      { id: 'coin', x: f.cx + 2.7, z: f.cz + 9.3, heading: -0.6, clip: 'arme' },
      { id: 'milieu', x: d.cx + d.w / 2, z: d.cz + 6.8, heading: 1.1, clip: 'Idle_Neutral' },
    ];
    return spots.filter((s) => ['etabli', 'ratelier', 'bureau'].includes(s.id) || placed.every((p) => {
      const [w, , depth] = ASSETS[p.asset].size;
      const turned = Math.abs(Math.sin(p.rotY)) > 0.7;
      return Math.abs(p.x - s.x) > (turned ? depth : w) / 2 + 0.35 || Math.abs(p.z - s.z) > (turned ? w : depth) / 2 + 0.35;
    }));
  }

  /** `away` : hommes dehors, leur poste reste libre. */
  function settle(frame: Frame, away: ReadonlySet<EntityId | null> = new Set()): Resident[] {
    const placed = furniture(frame);
    const beds = [
      ...placed.filter((p) => p.asset === 'lit_medical').map((p) => ({ x: p.x, z: p.z, y: 0.84, bend: 0.36 })),
      ...placed.filter((p) => p.asset === 'lit').map((p) => ({ x: p.x, z: p.z, y: 0.56, bend: 0 })),
    ];
    const men = frame.state.men.filter((m) => !away.has(m.id)).slice(0, 12);
    const out: Resident[] = [];
    const valid: Man[] = [];
    for (const man of men) {
      const bed = man.injury?.severity === 'grave' ? beds.shift() : undefined;
      if (!bed) { valid.push(man); continue; }
      posts.delete(man.id);
      // L'origine du personnage est à ses pieds, au bout du lit.
      out.push({ man, x: bed.x, z: bed.z + 0.9, heading: 0, clip: 'Idle_Neutral', armed: false, lying: { y: bed.y, bend: bed.bend } });
    }
    const spots = standing(placed);
    for (const [id, post] of posts) if (!valid.some((m) => m.id === id) || !spots.some((s) => s.id === post)) posts.delete(id);
    const taken = new Set(posts.values());
    // L'établi ne reste pas vide : le premier homme y va.
    if (spots[0]?.id === 'etabli' && !taken.has('etabli') && valid.length) {
      const first = valid[0].id;
      taken.delete(posts.get(first) ?? '');
      posts.set(first, 'etabli');
      taken.add('etabli');
    }
    for (const man of valid) {
      if (!posts.has(man.id)) {
        const free = spots.find((s) => !taken.has(s.id));
        if (!free) continue;
        posts.set(man.id, free.id);
        taken.add(free.id);
      }
      const s = spots.find((q) => q.id === posts.get(man.id))!;
      out.push({ man, x: s.x, z: s.z, heading: s.heading, clip: s.clip, armed: s.clip === 'arme' });
    }
    return out;
  }

  function updateDynamic(frame: Frame | null, dt: number): void {
    if (!lib) return;
    const boxes = frame?.state.mission?.containers ?? [];
    for (const id of openness.keys()) if (!boxes.some((c) => c.id === id)) openness.delete(id);
    const arrived = heists.fetch(lib, boxes);
    // Avance par crans de 1/12 : quelques reconstructions courtes, puis plus rien.
    for (const c of boxes) if (c.opened) openness.set(c.id, Math.min(1, (openness.get(c.id) ?? 0) + dt * 2.2));
    let key = '';
    const signs = frame?.state.mission?.sortie?.player ? map.properties.filter((p) => frame.state.estate.list[p.id]?.tenure === 'aucune') : [];
    // Une balade sans lui montre aussi ce qu'il possède ; une mission du menu garde la rue de la V1.
    const owned = frame?.state.mission?.sortie ? map.properties.filter((p) => (frame.state.estate.list[p.id]?.tenure ?? 'aucune') !== 'aucune') : [];
    if (frame) {
      const { rooms, mission } = frame.state;
      key = Object.values(rooms).map((r) => r.level).join('/');
      if (mission) key += `|${arrived}|${hero.pose && isUpstairs(hero.pose.unit.pos) ? hero.pose.unit.pos.level : 0}|${mission.id}|${mission.props.map((p) => p.id).join()}|${mission.containers.map((c) => `${c.id}${c.opened ? 'o' + Math.round((openness.get(c.id) ?? 0) * 12) : ''}`).join()}|${signs.map((p) => p.id).join()}|${owned.map((p) => `${p.id}${frame.state.estate.list[p.id].use}`).join()}`;
    }
    if (live?.tags.length && !lib.ready(PRICE_TAG)) lib.fetch(PRICE_TAG);
    const tags = frame && live && lib.ready(PRICE_TAG) ? live.tags : [];
    if (tags.length) key += `|${live!.tagKey}`;
    if (key === dynamicKey) return;
    dynamicKey = key;
    for (const m of [...dynamic.children] as Mesh[]) { dynamic.remove(m); m.geometry.dispose(); }
    beacons = [];
    lanterns = [];
    if (!frame) return;
    const list = furniture(frame);
    for (const t of tags) list.push({ asset: PRICE_TAG[0], ...t });
    for (const { sign } of signs) list.push({ asset: 'panneau_a_vendre', x: sign.pos.x, z: sign.pos.z, rotY: sign.heading });
    // Un modèle qui manque n'affiche rien : ni boîte, ni lueur.
    const ready = (id: AssetId) => id in ASSETS && lib!.model(id).loaded;
    for (const p of owned) {
      const { heading } = p.sign, prop = USE_PROP[frame.state.estate.list[p.id].use ?? 'planque'];
      const { prop: at, lantern: { x, z } } = doorstep(p), ax = Math.cos(heading), az = -Math.sin(heading);
      if (prop && ready(prop)) list.push({ asset: prop, x: at.x, z: at.z, rotY: heading });
      if (!ready('bien_lanterne')) continue;
      list.push({ asset: 'bien_lanterne', x, z, rotY: heading });
      lanterns.push({ x: x + ax * LANTERN_ARM, y: 1.45, z: z + az * LANTERN_ARM });
    }
    const mission = frame.state.mission;
    if (mission) {
      for (const c of mission.containers) if (onFloor(c.cell)) { const p = containerPlace(c, frame.state); if (p) list.push(p); }
      for (const p of mission.props) {
        const c = rectCenter(p.rect);
        const placed: Placed = { asset: p.asset, x: c.x, z: c.z, rotY: (p.rot * Math.PI) / 2 };
        list.push(placed);
        const m = new Matrix4().makeRotationY(placed.rotY).setPosition(c.x, 0, c.z);
        for (const name of ['gyro_bleu', 'gyro_rouge']) {
          const node = lib.model(p.asset).nodes.get(name);
          if (!node) continue;
          const v = new Vector3().setFromMatrixPosition(node).applyMatrix4(m);
          beacons.push({ x: v.x, y: v.y, z: v.z, blue: name === 'gyro_bleu' });
        }
      }
    }
    const merger = new Merger(lib);
    for (const p of list) merger.add(p);
    for (const c of mission?.containers ?? []) if (onFloor(c.cell)) heists.slide(merger, c, openness.get(c.id) ?? 0);
    propMaterial ??= patchMaterial(new MeshLambertMaterial({ map: lib.palette }), 'prop');
    propNeon ??= patchMaterial(new MeshBasicMaterial({ map: lib.palette }), 'propNeon');
    for (const [bucket, material] of [[merger.palette, propMaterial], [merger.neon, propNeon]] as const) {
      const g = Merger.geometry(bucket);
      if (!g) continue;
      const mesh = new Mesh(g, material);
      mesh.castShadow = mesh.receiveShadow = material === propMaterial;
      mesh.layers.enable(REFLECT_LAYER);
      dynamic.add(mesh);
    }
  }

  // --- Murs découpés ----------------------------------------------------------------

  function reveal(x: number, z: number, radius: number): void {
    x -= cadre.x; z -= cadre.z;
    const x0 = Math.max(0, Math.floor(x - radius)), x1 = Math.min(VIEW - 1, Math.ceil(x + radius));
    const z0 = Math.max(0, Math.floor(z - radius)), z1 = Math.min(VIEW - 1, Math.ceil(z + radius));
    if (x1 < x0 || z1 < z0) return;
    widen(maskGoalBox, x0, z0, x1, z1);
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
      const d = Math.hypot(i + 0.5 - x, j + 0.5 - z);
      const o = j * VIEW + i;
      // Union douce : deux ouvertures voisines se rejoignent sans à-coup.
      maskGoal[o] = 1 - (1 - maskGoal[o]) * (1 - Math.min(1, Math.max(0, (radius - d) / 2 + 0.5)));
    }
  }
  /** Maximum puis minimum glissants sur 5 cases : comble les petits trous, sans seuil donc sans vibration. */
  function closeGaps([x0, z0, x1, z1]: Box): void {
    const W = VIEW;
    const slide = (from: Float32Array, to: Float32Array, step: number, max: boolean) => {
      const [a, b, first, end, jump] = step === 1 ? [x0, x1, z0, z1, W] : [z0, z1, x0, x1, 1];
      for (let l = first; l <= end; l++) for (let i = a; i <= b; i++) {
        let v = from[l * jump + i * step];
        for (let k = Math.max(a, i - 2); k <= Math.min(b, i + 2); k++) {
          const q = from[l * jump + k * step];
          if (max ? q > v : q < v) v = q;
        }
        to[l * jump + i * step] = v;
      }
    };
    slide(maskGoal, maskTemp, 1, true); slide(maskTemp, maskGoal, W, true);
    slide(maskGoal, maskTemp, 1, false); slide(maskTemp, maskGoal, W, false);
    // Léger flou : bords ronds.
    for (const step of [1, W]) {
      for (let j = z0; j <= z1; j++) maskTemp.set(maskGoal.subarray(j * W + x0, j * W + x1 + 1), j * W + x0);
      const inX = step === 1 ? 1 : 0, inZ = 1 - inX;
      for (let j = z0 + inZ; j <= z1 - inZ; j++) for (let i = x0 + inX; i <= x1 - inX; i++) {
        const o = j * W + i;
        maskGoal[o] = maskTemp[o] * 0.5 + (maskTemp[o - step] + maskTemp[o + step]) * 0.25;
      }
    }
  }

  /** Bâtiment dont le toit s'ouvre : `t` va de 0 (fermé) à 1 (ouvert), `hold` retarde la fermeture. */
  interface Roof { id: string; rect: CellRect; /** De biais : ce point est-il dessous ? */ holds?: (x: number, z: number) => boolean; door: Vec2; reach: number; t: number; hold: number }
  function roofOf(id: string, door: Vec2, rect = map.buildings.find((b) => b.id === id)!.rect): Roof {
    const reach = Math.max(...[rect.cx, rect.cx + rect.w].flatMap((x) => [rect.cz, rect.cz + rect.d].map((z) => distance({ x, z }, door))));
    return { id, rect, door, reach, t: 0, hold: 0 };
  }
  const hideoutRoof = roofOf(map.hideout.buildingId, { x: rectCenter(map.hideout.entrance).x, z: map.hideout.entrance.cz });
  const shopRoof = roofOf(map.heist.buildingId, cellCenter(map.heist.doors[0]));
  // Un coup dehors n'a pas de toit ; dans un étage, c'est la nappe qui s'ouvre, et sa porte est dans le repère du plan.
  const roofs = [hideoutRoof, shopRoof, ...map.sites.filter((s) => !s.outdoor && !s.towerId && s.doors.length).map((s) => roofOf(s.buildingId, cellCenter(s.doors[0])))];

  /** Les murs s'effacent depuis la porte, et se referment vers elle. */
  function moveRoof(roof: Roof, open: boolean, dt: number): void {
    roof.hold = open ? ROOF_HOLD : Math.max(0, roof.hold - dt);
    roof.t = Math.min(1, Math.max(0, roof.t + (roof.hold > 0 ? dt : -dt) / ROOF_TIME));
    const s = roof.t * roof.t * (3 - 2 * roof.t);
    const fade = city?.roofFade[roof.id];
    if (fade) fade.value = 1 - s;
    if (s <= 0) return;
    const { rect: r, door } = roof;
    const x0 = Math.max(0, r.cx - cadre.x), z0 = Math.max(0, r.cz - cadre.z), x1 = Math.min(VIEW, r.cx + r.w - cadre.x) - 1, z1 = Math.min(VIEW, r.cz + r.d - cadre.z) - 1;
    if (x1 < x0 || z1 < z0) return;
    widen(maskGoalBox, x0, z0, x1, z1);
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
      if (roof.holds && !roof.holds(i + 0.5 + cadre.x, j + 0.5 + cadre.z)) continue;
      const far = Math.hypot(i + 0.5 + cadre.x - door.x, j + 0.5 + cadre.z - door.z) / roof.reach;
      const v = Math.min(1, Math.max(0, (s * (1 + ROOF_SOFT) - far) / ROOF_SOFT));
      const o = j * VIEW + i;
      if (v > maskGoal[o]) maskGoal[o] = v;
    }
  }

  /** Maison ouverte : elle s'efface comme un toit, et la pluie s'arrête à ses murs. */
  let indoor: Roof | null = null;
  const dry: { rect: CellRect; holds?: (x: number, z: number) => boolean; sky: readonly CellRect[]; was: Uint8Array } = { rect: { cx: 0, cz: 0, w: 0, d: 0 }, sky: [], was: new Uint8Array(0) };
  const eachDry = (put: (o: number, x: number, z: number, n: number) => void) => {
    const { rect } = dry;
    let n = 0;
    for (let z = rect.cz; z < rect.cz + rect.d; z++) for (let x = rect.cx; x < rect.cx + rect.w; x++, n++) {
      const i = x - cadre.x, j = z - cadre.z;
      if (dry.holds && !dry.holds(x + 0.5, z + 0.5)) continue;
      if (i >= 0 && j >= 0 && i < VIEW && j < VIEW) put((j * VIEW + i) * 4 + 1, x, z, n);
    }
  };
  /** Pose l'intérieur ouvert dans le masque. Rend ce qui y était. */
  function dryIn(): Uint8Array {
    const was = new Uint8Array(dry.rect.w * dry.rect.d);
    eachDry((o, x, z, n) => { was[n] = maskData[o]; if (!dry.sky.some((r) => inRect({ x: x + 0.5, z: z + 0.5 }, r))) maskData[o] = 255; });
    return was;
  }
  function openHome(): void {
    const s = home?.shown ?? null;
    if (s?.id === indoor?.id) return;
    eachDry((o, _x, _z, n) => { maskData[o] = dry.was[n]; });
    if (indoor && !s) moveRoof(indoor, false, 99);
    indoor = s && { ...roofOf(s.id, s.door ?? rectCenter(s.rect), s.rect), holds: s.holds };
    dry.rect = s ? s.rect : { cx: 0, cz: 0, w: 0, d: 0 };
    dry.sky = s?.sky ?? [];
    dry.holds = s?.holds;
    U.uBare.value = s?.holds ? 1 : 0;
    // Une cour laisse entrer la pluie : là, seul le masque dit ce qui est couvert.
    const closed = !!s && !s.sky.length && !s.holds;
    U.uDry.value.set(dry.rect.cx, dry.rect.cz, dry.rect.cx + (s ? dry.rect.w : -1), dry.rect.cz + (s ? dry.rect.d : -1));
    const b = home?.box ?? null;
    U.uOpenAt.value.set(b?.x ?? 0, b?.z ?? 0, Math.cos(b?.angle ?? 0), Math.sin(b?.angle ?? 0));
    U.uOpenHalf.value.set(b ? b.w / 2 + EAVES : 0, b ? b.d / 2 + EAVES : 0);
    U.uInside.value.set(dry.rect.cx, dry.rect.cz, dry.rect.cx + (closed ? dry.rect.w : -1), dry.rect.cz + (closed ? dry.rect.d : -1));
    dry.was = dryIn();
    maskTexture.needsUpdate = true;
  }

  /** Caché : le torse ou la tête derrière un bâtiment, vu de la caméra. */
  const hidden = (p: Vec2, ...heights: number[]): boolean => heights.some((y) => city!.skyline.hides(p.x, p.z, y, U.uShift.value));
  /** Encore caché il y a un instant : au ras d'un toit, l'ouverture ne bat pas. */
  const concealed = new Map<EntityId, number>();
  function covers(id: EntityId, p: Vec2, ...heights: number[]): boolean {
    if (distance(p, iso.target) > iso.view * Math.max(1, iso.aspect)) return false;
    if (hidden(p, ...heights)) { concealed.set(id, U.uTime.value); return true; }
    const since = U.uTime.value - (concealed.get(id) ?? -9);
    if (since >= 0 && since < BREACH_HOLD) return true;
    concealed.delete(id);
    return false;
  }

  /** Ouverture qui suit le personnage à pied, seulement tant qu'un bâtiment le cache. En voiture : `lower.ts`. */
  let breach = 0;
  function updateBreach(frame: Frame | null, dt: number): void {
    const hole = U.uBreach.value, own = frame && hero.pose;
    let on = false;
    if (own && own.unit.vehicleId === null && !insideOf(frame)) {
      hole.x = own.x; hole.y = own.z;
      // Sous un toit déjà ouvert, tout le bâtiment est effacé.
      on = !roofs.some((r) => inRect(own, r.rect)) && covers(own.unit.id, own, 1, 1.65);
    }
    breach = Math.min(1, Math.max(0, breach + (on ? dt / BREACH_IN : -dt / BREACH_OUT)));
    hole.z = HERO_OPEN * breach * breach * (3 - 2 * breach);
  }

  /** Au volant : gens et voitures qui auraient ouvert un trou. Le bâtiment qui les cache s'abaisse comme les autres. */
  let spots: Vec2[] = [];
  function updateLowering(frame: Frame | null, dt: number): void {
    if (!lowering) return;
    const car = frame && hero.pose ? vehicleById(frame.state, hero.pose.unit.vehicleId) : null;
    let driver: Driver | null = null;
    if (car && iso.driving) {
      const p = shown(car, frame!.alpha), v = motionOf(car, frame!.alpha);
      driver = { x: p.x, z: p.z, heading: p.heading, vx: v.vx, vz: v.vz, spin: v.spin };
    }
    // Au volant, l'ombre d'un immeuble laisse lire la chaussée.
    sky.light.shadow.intensity = 1 - SHADE * iso.dive;
    U.uRide.value.set(driver?.x ?? 0, driver?.z ?? 0, driver ? VEIL : 0);
    const w = (iso.view / 2) * iso.aspect, h = iso.view / 2 / iso.dir.y, s = Math.sin(iso.angle), c = Math.cos(iso.angle), { target } = iso;
    lowering.knock(frame?.state.traffic.knocked?.map((k) => k.id) ?? []);
    // Dans un étage : ce qui passe devant s'abaisse aussi. Lui-même est déjà effacé.
    const floor = home?.shown;
    lowering.uncover(floor?.holds && frame && insideOf(frame) ? { id: floor.id, rect: floor.rect, holds: floor.holds } : null, iso.angle, iso.dir.y / Math.hypot(iso.dir.x, iso.dir.z));
    lowering.update(driver, spots, iso.angle, (x, z) => ({ x: ((x - target.x) * c - (z - target.z) * s) / w, z: ((x - target.x) * s + (z - target.z) * c) / h }), dt);
  }

  function updateMask(frame: Frame | null, dt: number): void {
    centerMask(iso.target);
    openHome();
    spots = [];
    const show = (x: number, z: number, radius: number) => { if (iso.driving) spots.push({ x, z }); else reveal(x, z, radius); };
    const own = frame && hero.pose?.unit.vehicleId === null ? hero.pose : null, hole = U.uHero.value;
    if (own) { hole.x = own.x; hole.y = own.z; }
    hole.z += ((own ? 1 : 0) - hole.z) * (1 - Math.exp(-dt * 9));
    updateBreach(frame, dt);
    const clean = (b: Box, a: Float32Array) => { for (let j = b[1]; j <= b[3]; j++) a.fill(0, j * VIEW + b[0], j * VIEW + b[2] + 1); };
    clean(maskBox, maskGoal);
    maskGoalBox = [...NOWHERE];
    const open = new Set<Roof>();
    const enter = (p: Vec2) => { for (const r of roofs) if (inRect(p, r.rect)) open.add(r); };
    if (frame) {
      const mission = frame.state.mission;
      if (!mission) open.add(hideoutRoof);
      else {
        // En ville, seules l'équipe et la souris ouvrent un toit.
        if (mission.kind === 'braquage' && !mission.sortie) open.add(shopRoof);
        for (const notes of [deaths, lastBlast]) for (const id of notes.keys()) if (!unitById(frame.state, id)) notes.delete(id);
        const own = conducted(frame), me = hero.pose;
        for (const u of mission.units) {
          if (!u.visible || u.life === 'parti') continue;
          const p = placeOf(u, frame.alpha);
          if (u.life === 'mort') {
            if (!deaths.has(u.id)) deaths.set(u.id, animClock);
            const loot = mission.containers.some((c) => c.kind === 'corps' && c.unitId === u.id && !c.opened);
            const close = loot && mission.units.some((o) => o.faction === 'equipe' && o.life === 'actif' && distance(o.pos, u.pos) < BODY_REACH);
            if (!close && animClock - deaths.get(u.id)! > DEATH_OPEN) continue;
            if (!mission.sortie) enter(p);
          } else deaths.delete(u.id);
          // Le personnage a son ouverture à lui, sans retard : `updateBreach`.
          // Un habitant ordinaire ne fait fondre aucun mur : seulement celui qui a compris, ou qui se bat.
          const plain = u.faction === 'civil' && u.life === 'actif' && !!mission.sortie && (mindOf(frame, u)?.mode ?? 'calme') === 'calme';
          if (me?.unit !== u && !plain && !(me && u.vehicleId !== null && u.vehicleId === me.unit.vehicleId) && covers(u.id, p, ...(u.life === 'actif' ? [1, 1.65] : [0.3]))) show(p.x, p.z, u.vehicleId !== null ? CAR_OPEN : u.faction === 'equipe' ? HERO_OPEN : OTHER_OPEN);
          if (u.faction !== 'equipe' || (mission.sortie && u.life === 'mort')) continue;
          enter(p);
        }
        // Ce qu'il peut prendre ou utiliser, à deux pas de lui.
        if (me && !insideOf(frame)) {
          const useful = (p: Vec2) => { if (distance(p, me) < THING_REACH && !roofs.some((r) => inRect(p, r.rect)) && hidden(p, 0.5)) show(p.x, p.z, THING_OPEN); };
          for (const c of mission.containers) if (!c.opened && c.kind !== 'corps') useful(cellCenter(c.cell));
          for (const b of frame.state.npc.bodies) if (b.homeId === null && b.vehicleId === null && b.id !== frame.state.player.bodyId) useful(b.pos);
        }
        // En ville, rien ne s'ouvre sans quelqu'un derrière. Ailleurs, le milieu de l'image reste dégagé.
        if (!mission.sortie && !own && !iso.touring) reveal(iso.target.x, iso.target.z, 6.5);
        // Un ordre qui attend son clic : la case visée se voit derrière un mur.
        const h = own || (mission.sortie && frame.view.pendingOrder === null) ? null : frame.view.hoveredCell;
        if (h) {
          reveal(h.cx + 0.5, h.cz + 0.5, 3.4);
          enter(cellCenter(h));
        }
      }
    }
    for (const r of roofs) moveRoof(r, open.has(r), dt);
    if (indoor && home?.shown) moveRoof(indoor, !!frame && insideOf(frame), dt);
    // Sans cela, des morceaux de toit flottent entre deux ouvertures.
    if (maskGoalBox[2] >= maskGoalBox[0]) {
      // Marge du comblement et du flou.
      const [x0, z0, x1, z1] = maskGoalBox;
      widen(maskBox, Math.max(0, x0 - 5), Math.max(0, z0 - 5), Math.min(VIEW - 1, x1 + 5), Math.min(VIEW - 1, z1 + 5));
    }
    if (maskBox[2] < maskBox[0]) return;
    closeGaps(maskBox);
    const k = 1 - Math.exp(-dt * 7);
    const alive: Box = [...NOWHERE];
    const [x0, z0, x1, z1] = maskBox;
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
      const o = j * VIEW + i;
      mask[o] += (maskGoal[o] - mask[o]) * k;
      // Refermée : la case sort de la zone suivie.
      if (mask[o] < 0.002 && maskGoal[o] === 0) mask[o] = 0;
      else widen(alive, i, j, i, j);
      maskData[o * 4] = mask[o] * 255;
    }
    clean(maskBox, maskGoal);
    maskBox = alive;
    maskTexture.needsUpdate = true;
  }

  // --- Marqueurs ----------------------------------------------------------------------

  function kindAt(frame: Frame, x: number, z: number): CellKind {
    if (!inMap(map, x, z)) return 'libre';
    const p = { x: x + 0.5, z: z + 0.5 };
    const mission = frame.state.mission;
    for (const prop of mission?.props ?? []) if (inRect(p, prop.rect)) return prop.kind;
    for (const c of mission?.containers ?? []) if (c.kind !== 'corps' && c.cell.cx === x && c.cell.cz === z) return 'basse';
    return cellAt(map, x, z);
  }

  function coverMarks(frame: Frame, cell: Cell): void {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const kind = kindAt(frame, cell.cx + dx, cell.cz + dz);
      if (kind === 'libre') continue;
      const full = kind !== 'basse';
      marks.add(SHAPE.shield, cell.cx + 0.5 + dx * 0.44, full ? 0.75 : 0.5, cell.cz + 0.5 + dz * 0.44, 0.6, full ? 0.95 : 0.6,
        dx ? Math.PI / 2 : 0, full ? [0.35, 0.85, 1] : [1, 0.82, 0.35], 0.9, full ? 1 : 0);
    }
  }

  function throwMark(accessory: Unit['accessory'], x: number, z: number, a: number): void {
    const smoke = accessory === 'fumigene', r = GEAR.accessories[smoke ? 'fumigene' : 'molotov'].radius * 2;
    marks.add(SHAPE.area, x, 0.07, z, r, r, 0, smoke ? [0.75, 0.85, 1] : [1, 0.33, 0.06], a);
  }

  /** Reçoit les ordres. Personne de choisi en pause : ils vont au personnage. */
  function chosen({ view, state }: Frame, u: Unit): boolean {
    const ids = view.selectedUnitIds;
    if (ids.includes(u.id)) return true;
    return view.control === 'ordres' && hero.pose?.unit === u && u.life === 'actif'
      && !state.mission!.units.some((o) => o.faction === 'equipe' && o.life === 'actif' && ids.includes(o.id));
  }

  /** Sa vie en anneau, du vert au rouge, et une pointe ivoire vers son regard. */
  function heroMark(p: { x: number; z: number; heading: number }, selected: boolean): void {
    hurt.draw(marks, p, iso.angle, selected);
    marks.add(SHAPE.wedge, p.x + Math.sin(p.heading) * 0.79, 0.079, p.z + Math.cos(p.heading) * 0.79, 0.28, 0.22, p.heading, HERO, 0.95);
  }

  function drawMarks(frame: Frame): void {
    const { state, view, alpha } = frame;
    const mission = state.mission;
    if (!mission) return;
    const pulse = 0.5 + 0.5 * Math.sin(U.uTime.value * 4);
    if (mission.stage !== 'terminee') {
      // En ville, la zone de retour couvre toute la planque : seul le devant de la porte se dessine.
      const leaving = mission.stage === 'fuite';
      for (const e of mission.sortie ? [map.hideout.entrance, ...openRelays(state, map).map((r) => r.entrance)] : [mission.exitZone]) {
        const c = rectCenter(e);
        marks.add(SHAPE.zone, c.x, 0.065, c.z, e.w, e.d, 0, [0.2, 1, 0.55], leaving ? 0.7 + 0.25 * pulse : 0.3);
      }
      const drop = mission.sortie?.dropoff;
      if (drop) { const c = rectCenter(drop); marks.add(SHAPE.zone, c.x, 0.066, c.z, drop.w, drop.d, 0, GOLD, 0.7 + 0.2 * pulse); }
      if (mission.captureZone) {
        const z = rectCenter(mission.captureZone);
        marks.add(SHAPE.zone, z.x, 0.065, z.z, mission.captureZone.w, mission.captureZone.d, 0, GOLD, 0.6);
      } else if (mission.kind === 'sortie') {
        const team = mission.units.filter((u) => u.faction === 'equipe' && u.life === 'actif');
        for (const id of map.streetIds) {
          if (state.streets[id].owner !== 'gang') continue;
          const r = map.streets[id].captureZone, z = rectCenter(r);
          const d = Math.min(...team.map((u) => distance(shown(u, alpha), z)));
          const near = Math.min(1, (MISSIONS.sortie.actionRange - d) / (MISSIONS.sortie.actionRange - ZONE_NEAR));
          if (near > 0) marks.add(SHAPE.zone, z.x, 0.065, z.z, r.w, r.d, 0, GOLD, 0.26 * near);
        }
      }
    }
    for (const c of mission.containers) {
      if (c.opened || c.progress <= 0 || !onFloor(c.cell)) continue;
      const body = c.kind === 'corps' ? unitById(state, c.unitId) : null;
      const p = body ? body.pos : cellCenter(c.cell);
      marks.add(SHAPE.arc, p.x, 0.08, p.z, 1.3, 1.3, 0, GOLD, 1, c.progress);
    }
    const armed = mission.units.some((u) => chosen(frame, u)), carried = carriedUnit(frame);
    for (const u of mission.units) {
      if (!inSight(u) || u.life === 'parti' || u.carriedBy !== null || u.vehicleId !== null || elsewhere(u)) continue;
      if (u.id === carried) continue;
      const p = restOf(frame, u), mine = hero.pose?.unit === u;
      if (p.lying) continue;
      const selected = chosen(frame, u), hovered = view.hoveredUnitId === u.id;
      if (u.life === 'mort') continue;
      marks.add(SHAPE.shadow, p.x, 0.05, p.z, 1.25, 1.25, 0, [0, 0, 0.01], 0.6);
      if (u.life === 'a_terre') {
        if (u.faction === 'equipe') {
          marks.add(SHAPE.ring, p.x, 0.08, p.z, 1.6 + pulse * 0.2, 1.6 + pulse * 0.2, 0, u.stabilized ? TEAM : [1, 0.1, 0.08], 0.95, 0.06);
          if (u.downTimeLeft !== null) marks.add(SHAPE.arc, p.x, 0.085, p.z, 1.3, 1.3, 0, [1, 0.25, 0.15], 1, Math.min(1, u.downTimeLeft / 60));
        }
        continue;
      }
      const foe = isFoe(frame, u);
      if (u.faction === 'civil' && !hovered && !foe) continue;
      const w = selected ? 0.98 : foe ? 0.92 : 0.8;
      const c = foe ? FOE : RING[u.faction];
      // Sans la couleur : quatre crans pour un chef, deux anneaux pour l'intervention, pointillés pour le camp qui attaque.
      const chief = !!u.enemy && ENEMIES[u.enemy].boss, squad = u.model === 'intervention_1';
      const shape = chief ? SHAPE.notched : isInvader(state, mission, u) ? SHAPE.dotted : SHAPE.ring, size = chief ? w * 1.5 : w;
      if (mine) heroMark(p, selected);
      else marks.add(shape, p.x, 0.075, p.z, size, size, 0, c, selected ? 1 : hovered || foe ? 0.95 : chief || squad ? 0.9 : 0.55, selected ? 0.3 : foe ? 0.2 : 0.1);
      if (squad) marks.add(SHAPE.ring, p.x, 0.074, p.z, w + 0.3, w + 0.3, 0, [0.12, 0.36, 1], 0.95);
      if (!mine) marks.add(SHAPE.wedge, p.x + Math.sin(p.heading) * 0.58, 0.076, p.z + Math.cos(p.heading) * 0.58, 0.22, 0.18, p.heading, c, selected || foe ? 1 : 0.6);
      if (hovered) marks.add(SHAPE.ring, p.x, 0.074, p.z, w + 0.25, w + 0.25, 0, [1, 1, 1], 0.7);
      if (u.actionTotal > 0 && u.actionLeft > 0 && ['recharge', 'soigne', 'fouille'].includes(u.action)) {
        marks.add(SHAPE.arc, p.x, 0.08, p.z, w + 0.3, w + 0.3, 0, [0.9, 0.95, 1], 0.9, 1 - u.actionLeft / u.actionTotal);
      }
      // Dirigé à la main, ses hommes le suivent d'eux-mêmes : leurs chemins ne servent qu'en pause, pour donner des ordres.
      if (u.faction !== 'equipe' || view.control === 'direct') continue;
      const strength = selected ? 0.95 : 0.35;
      let from: Vec2 = p;
      for (const q of u.path) { marks.path(from.x, from.z, q.x, q.z, selected ? 0.1 : 0.07, TEAM, strength); from = q; }
      if (u.path.length) marks.add(SHAPE.target, from.x, 0.08, from.z, selected ? 0.7 : 0.55, selected ? 0.7 : 0.55, 0, TEAM, strength);
      const o = u.order;
      if (o && selected) {
        if (o.type === 'tirer') {
          const t = unitById(state, o.targetId);
          if (t?.visible) {
            const q = shown(t, alpha);
            marks.path(p.x, p.z, q.x, q.z, 0.06, [1, 0.2, 0.12], 0.75);
            marks.add(SHAPE.target, q.x, 0.085, q.z, 1.15, 1.15, 0, [1, 0.2, 0.12], 0.95);
          }
        } else if (o.type === 'supprimer') marks.add(SHAPE.area, o.at.x, 0.07, o.at.z, 3, 3, 0, [1, 0.45, 0.12], 0.8);
        else if (o.type === 'lancer') throwMark(u.accessory, o.at.x, o.at.z, 0.9);
      }
    }
    const h = view.hoveredCell;
    if (h && (armed || view.pendingOrder)) {
      const x = h.cx + 0.5, z = h.cz + 0.5;
      const free = kindAt(frame, h.cx, h.cz) === 'libre';
      const order = view.pendingOrder;
      if (order === 'lancer') throwMark(mission.units.find((u) => view.selectedUnitIds.includes(u.id) && (u.accessory === 'fumigene' || u.accessory === 'molotov'))?.accessory ?? null, x, z, 1);
      else if (order === 'supprimer') marks.add(SHAPE.area, x, 0.07, z, 3, 3, 0, [1, 0.55, 0.15], 1);
      else {
        marks.add(SHAPE.cell, x, 0.07, z, 1, 1, 0, free ? [0.8, 0.95, 1] : [1, 0.2, 0.15], 0.85);
        if (free) coverMarks(frame, h);
      }
    }
  }

  // --- Événements -> effets ---------------------------------------------------------------

  /** Le personnage encaisse : éclat rouge, arc du côté de l'attaquant, courte secousse. */
  function ache(frame: Frame, u: Unit, attackerId: EntityId | null, damage: number): void {
    const by = unitById(frame.state, attackerId), blast = lastBlast.get(u.id), at = placeOf(u, frame.alpha);
    const from = by && by !== u ? { x: by.pos.x - at.x, z: by.pos.z - at.z } : blast && U.uTime.value - blast.at < 0.1 ? { x: -blast.dx, z: -blast.dz } : null;
    const power = Math.min(1, 0.35 + damage / 40);
    danger = FIGHT_HOLD;
    hurt.hit(from, power);
    if (u.vehicleId === null) fx.hurt(at.x, u.crouched ? 0.8 : 1.2, at.z, power);
    if (!frame.settings.screenShake) return;
    iso.shake(0.16 + 0.2 * power);
    const l = from && Math.hypot(from.x, from.z);
    if (l) iso.kick(from.x / l, from.z / l, 0.08 + 0.12 * power);
  }

  const a3 = new Vector3(), b3 = new Vector3(), d3 = new Vector3(), side = new Vector3();
  function react(frame: Frame, event: GameEvent): void {
    const { state, settings } = frame;
    const shake = (amount: number, at: Vec2) => {
      if (settings.screenShake) iso.shake(amount / (1 + distance(at, iso.target) * 0.05));
    };
    const seen = (id: EntityId) => unitById(state, id)?.visible ?? true;
    // Ce qui se passe à un autre étage, ou dans la rue pendant qu'il est à l'étage : ni éclat, ni tache, ni secousse.
    const place = 'from' in event && typeof event.from === 'object' && event.from ? event.from : 'pos' in event ? event.pos : null;
    if (place && !onFloor(place)) return;
    switch (event.type) {
      case 'shot': {
        d3.set(event.aim.x - event.from.x, 0, event.aim.z - event.from.z);
        if (d3.lengthSq() < 1e-6) d3.set(0, 0, 1);
        d3.normalize();
        const shotgun = event.weapon === 'fusil_pompe' || event.weapon === 'precision';
        if (!people?.weaponPoint(event.shooterId, event.weapon, 'muzzle', a3) || Math.hypot(a3.x - event.from.x, a3.z - event.from.z) > 1.8) {
          a3.set(event.from.x + d3.x * 0.7, 1.35, event.from.z + d3.z * 0.7);
        }
        const mine = hero.pose?.unit.id === event.shooterId, heavy = mine ? KICK[event.weapon] : 0;
        fx.muzzle(a3, d3, shotgun, mine);
        if (mine) {
          hero.fired(WEAPONS[event.weapon].twoHanded ? null : 'Idle_Gun_Shoot');
          people?.recoil(event.shooterId, Math.min(1, 0.45 + heavy));
          if (settings.screenShake) iso.kick(d3.x, d3.z, 0.1 + 0.2 * heavy);
        } else if (WEAPONS[event.weapon].twoHanded) people?.recoil(event.shooterId, shotgun ? 1 : 0.4);
        for (const hit of event.impacts) {
          const target = unitById(state, hit.unitId);
          const y = hit.surface === 'corps' ? (target?.crouched ? 0.75 : 1.2) : hit.surface === 'sol' ? 0.04 : hit.surface === 'couverture' ? 0.75 : hit.surface === 'vehicule' ? 0.95 : hit.surface === 'bouclier' ? 1.05 : hit.surface === 'mur' ? 1.35 : 1.25;
          b3.set(hit.to.x, y, hit.to.z);
          fx.tracer(a3, b3, mine);
          if (hit.surface === 'corps') {
            fx.blood(b3.x, b3.y, b3.z, d3.x, d3.z, shotgun ? 4 : 8);
            if (hit.unitId !== null) lastBlast.set(hit.unitId, { dx: d3.x, dz: d3.z, at: U.uTime.value, shotgun });
            // Le coup au but du joueur se sent : un souffle d'arrêt, un éclat sur la cible.
            if (mine) { fx.impact(b3.x, b3.y, b3.z, true); hitStop = Math.max(hitStop, 0.035); }
          } else if (hit.surface !== 'rien') {
            fx.sparks(b3.x, b3.y, b3.z, d3.x, d3.z, shotgun ? 3 : mine ? 11 : 7);
            if (mine) fx.impact(b3.x, b3.y, b3.z, false);
            if (hit.surface === 'vehicule') fx.glass(b3.x, b3.y + 0.2, b3.z, 3); else fx.dust(b3.x, b3.y, b3.z, shotgun ? 1 : 3);
          }
        }
        if (people?.weaponPoint(event.shooterId, event.weapon, 'ejection', a3)) fx.casing(a3, side.set(-d3.z, 0, d3.x));
        shake((shotgun ? 0.36 : 0.17) * (mine ? 0.7 : 1), event.from);
        break;
      }
      case 'melee':
        if (hero.pose?.unit.id === event.attackerId) hero.struck(event.weapon !== 'poings', WEAPONS[event.weapon].fireInterval);
        if (event.hit) {
          const l = Math.max(0.01, distance(event.pos, event.targetPos));
          const dx = (event.targetPos.x - event.pos.x) / l, dz = (event.targetPos.z - event.pos.z) / l;
          fx.blood(event.targetPos.x, 1.3, event.targetPos.z, dx, dz, 4);
          fx.dust(event.targetPos.x, 1.2, event.targetPos.z, 2);
          if (event.targetId !== null) lastBlast.set(event.targetId, { dx, dz, at: U.uTime.value, shotgun: false });
          shake(0.24, event.pos);
          hitStop = Math.max(hitStop, 0.04);
        }
        break;
      case 'unit_hit': {
        const u = unitById(state, event.unitId);
        const own = !!u && hero.pose?.unit === u;
        people?.hit(event.unitId, !!u && distance(u.pos, u.prevPos) > 0.02, own);
        if (own) ache(frame, u, event.attackerId, event.damage);
        break;
      }
      case 'unit_down':
      case 'unit_died': {
        const blast = lastBlast.get(event.unitId);
        const fresh = blast && U.uTime.value - blast.at < 0.4;
        if (fresh) people?.throwBack(event.unitId, blast.dx, blast.dz, blast.shotgun ? 1 : 0.3);
        if (seen(event.unitId) && (event.type === 'unit_down' || fresh)) {
          fx.decal(SHAPE.blood, event.pos.x + (fresh ? blast.dx * 0.5 : 0), event.pos.z + (fresh ? blast.dz * 0.5 : 0), 1.7, [0.16, 0.008, 0.012], 0.8, true);
          hitStop = Math.max(hitStop, 0.07);
          shake(0.26, event.pos);
        }
        lastBlast.delete(event.unitId);
        break;
      }
      case 'thrown':
        thrown.push({
          from: new Vector3(event.from.x, 1.6, event.from.z), to: new Vector3(event.to.x, 0.1, event.to.z),
          t: 0, time: Math.max(0.1, event.flightTime), accessory: event.accessory,
        });
        break;
      case 'fire_started':
        fx.explode(event.pos.x, event.pos.z, event.radius);
        shake(0.55, event.pos);
        break;
      case 'unit_healed': case 'unit_stabilized': case 'unit_revived':
        fx.heal(event.pos.x, event.pos.z);
        break;
      case 'container_opened':
        fx.sparks(event.pos.x, 0.9, event.pos.z, 0, 0, 10);
        break;
      case 'unit_run_over': {
        const v = vehicleById(state, event.vehicleId), h = v?.heading ?? 0, s = v && v.speed < 0 ? -1 : 1;
        const dx = Math.sin(h) * s, dz = Math.cos(h) * s;
        // Le corps part dans le sens de la voiture ; la chute, elle, vient de `unit_down`.
        people?.throwBack(event.unitId, dx, dz, Math.min(1.6, event.speed * 0.14));
        lastBlast.set(event.unitId, { dx, dz, at: U.uTime.value, shotgun: true });
        fx.blood(event.pos.x, 0.8, event.pos.z, dx, dz, 6);
        fx.spray(event.pos.x, event.pos.z, 5);
        shake(0.34, event.pos);
        hitStop = Math.max(hitStop, 0.05);
        break;
      }
      case 'vehicle_crashed':
        fx.sparks(event.pos.x, 0.6, event.pos.z, 0, 0, 6 + 14 * event.force);
        if (event.force > 0.25) fx.glass(event.pos.x, 1, event.pos.z, 8 + 20 * event.force);
        fx.spray(event.pos.x, event.pos.z, 4);
        if (event.force > SCRAPE) shake(0.08 + 0.5 * event.force, event.pos);
        break;
      case 'object_knocked':
        fx.dust(event.at.x, 0.4, event.at.z, 4);
        fx.sparks(event.at.x, 0.5, event.at.z, -Math.sin(event.dir), -Math.cos(event.dir), 4);
        break;
      case 'vehicle_hit':
        if (event.damage > 14) fx.glass(event.pos.x, 1.05, event.pos.z, 6);
        break;
      case 'skid':
        fx.spray(event.pos.x, event.pos.z, 4 + 8 * event.force);
        break;
      case 'vehicle_exploded':
        fx.blast(event.pos.x, event.pos.z, event.radius);
        shake(0.95, event.pos);
        hitStop = Math.max(hitStop, 0.06);
        break;
      case 'city_left':
        forget();
        break;
      case 'smoke_started':
        fx.dust(event.pos.x, 0.4, event.pos.z, 14);
        break;
      case 'prop_added':
        fx.dust(event.pos.x, 0.3, event.pos.z, 8);
        break;
    }
  }

  /** Une autre ville, une autre vie : rien de l'ancienne ne reste à l'image. */
  function forget(): void {
    people?.clear();
    live?.clear();
    aftermath?.clear();
    lookout?.clear();
    minds.clear();
    hero.clear();
    hurt.clear();
    guide.clear();
    fx.clear();
    thrown = [];
    residents = [];
    deaths.clear();
    lastBlast.clear();
    openness.clear();
    lanterns = [];
    beacons = [];
    dynamicKey = '-';
    ridden = watchId = null;
    watchIds = [];
    watchKey = '';
    danger = 0;
  }

  /** Volets : aucun tant qu'on l'aime ou l'ignore, presque tous quand un quartier a peur de lui. */
  let shutAt = -1;
  function shutters(state: Frame['state']): void {
    if (Math.floor(state.time.now) === shutAt) return;
    shutAt = Math.floor(state.time.now);
    const [port, centre, banlieue] = (['port', 'centre', 'banlieue'] as const).map((id) => Math.min(1, Math.max(0, (SHUT_FROM - moodOf(state, id)) / (SHUT_FROM + 1))) * SHUT_MOST);
    U.uShut.value.set(banlieue, port, centre);
  }

  function flying(dt: number): void {
    thrown = thrown.filter((o) => (o.t += dt) < o.time);
    const used = new Map<string, number>();
    thrown.forEach((o) => {
      if (!lib) return;
      const asset = o.accessory === 'fumigene' ? 'fumigene' : 'molotov', i = used.get(asset) ?? 0;
      used.set(asset, i + 1);
      let pool = bottles.get(asset);
      if (!pool) bottles.set(asset, (pool = []));
      let mesh = pool[i];
      if (!mesh) {
        const merger = new Merger(lib);
        merger.add({ asset, x: 0, z: 0, rotY: 0 });
        propMaterial ??= patchMaterial(new MeshLambertMaterial({ map: lib.palette }), 'prop');
        mesh = new Mesh(Merger.geometry(merger.palette)!, propMaterial);
        scene.add(mesh);
        pool.push(mesh);
      }
      const k = o.t / o.time;
      mesh.position.lerpVectors(o.from, o.to, k);
      mesh.position.y += Math.sin(k * Math.PI) * (1.2 + o.from.distanceTo(o.to) * 0.14);
      mesh.rotation.set(o.t * 11, 0, o.t * 4);
      if (o.accessory === 'molotov') {
        fx.trail(mesh.position);
        fx.light({ x: mesh.position.x, y: mesh.position.y, z: mesh.position.z, c: [1, 0.5, 0.15], power: 7, range: 6 });
      }
    });
    for (const [asset, pool] of bottles) pool.forEach((m, i) => { m.visible = i < (used.get(asset) ?? 0); });
  }

  // --- Personnages ---------------------------------------------------------------------------

  /** Un de ses hommes au bout du fil. */
  function manOnLine({ state }: Frame): EntityId | null {
    const { call, contacts } = state.phone, ref = PHONE_OPEN && call?.stage === 'parle' ? contacts.find((c) => c.id === call.contactId)?.ref : null;
    return ref?.type === 'homme' ? ref.manId : null;
  }
  const dashes = new Map<string, Matrix4>(), dashAt = new Matrix4();
  /** À bord : où le téléphone est posé dans la voiture, à cette image. */
  function dashboard(frame: Frame): Matrix4 | null {
    const car = hero.pose?.phone ? vehicleById(frame.state, hero.pose.unit.vehicleId) : null;
    if (!car || !lib) return null;
    let rest = dashes.get(car.model);
    if (!rest) dashes.set(car.model, (rest = dashOf(lib.model(car.model), ASSETS[car.model].size[2])));
    const p = shown(car, frame.alpha);
    return dashAt.makeRotationY(p.heading).setPosition(p.x, 0, p.z).multiply(rest);
  }

  /** Vus dans l'ancienne tenue, le temps que la leur arrive : ils la gardent tant qu'ils sont à l'image. */
  const plain = new Set<EntityId>();
  let dressIn = 0;
  /** Les tenues d'un gang arrivent avant ses hommes : dès qu'on approche d'une rue à lui, ou qu'un des siens est en route. */
  function dressAhead({ state }: Frame, dt: number): void {
    if (!lib || (dressIn -= dt) > 0) return;
    dressIn = DRESS_EVERY;
    const ids = new Set<CharacterModelId>(), { target } = iso;
    for (const id of map.streetIds) {
      const { owner, gang } = state.streets[id], c = rectCenter(map.streets[id].captureZone), worn = OUTFIT[gang];
      if (owner !== 'gang' || Math.hypot(c.x - target.x, c.z - target.z) > DRESS_REACH) continue;
      if (worn) ids.add(worn);
      if (map.districts.some((d) => d.bossStreet === id && d.boss === 'doyen')) ids.add('doyen_1');
    }
    for (const u of state.mission?.units ?? []) { const worn = u.life !== 'parti' && gangLook(u)?.worn; if (worn) ids.add(worn); }
    lib.fetch(ids);
  }
  /** Le modèle de sa tenue, s'il peut la porter sans se changer sous nos yeux. */
  function wornBy(u: Unit, worn: CharacterModelId | undefined, x: number, z: number): CharacterModelId | null {
    if (!worn) return null;
    if (!lib!.characters.has(worn)) { plain.add(u.id); return null; }
    if (plain.has(u.id) && inSight(u) && Math.hypot(x - iso.target.x, z - iso.target.z) < sight()) return null;
    plain.delete(u.id);
    return worn;
  }

  function updatePeople(frame: Frame | null, dt: number, realDt: number): void {
    if (!people) return;
    people.begin();
    residents = [];
    const mission = frame?.state.mission;
    if (!mission) plain.clear();
    if (frame && mission) {
      const { state } = frame;
      // Corps sans unité : resté là depuis une autre sortie, porté, ou dans un coffre (alors invisible).
      const present = new Set(mission.units.filter((u) => u.life !== 'parti').map((u) => u.id)), carried = carriedUnit(frame);
      for (const b of state.npc.bodies) {
        if (b.vehicleId !== null || aftermath?.covered.has(b.id) || (b.unitId !== null && present.has(b.unitId)) || (b.homeId !== null && !home?.holds(b.homeId))) continue;
        const mine = b.id === state.player.bodyId;
        people.set({
          id: b.id, model: b.model, faction: 'civil', x: b.pos.x, z: b.pos.z, heading: (b.id * 2.4) % 6.28, clip: mine ? 'carried' : 'Death', speed: 0, weapon: 'poings',
          visible: true, carriedBy: mine ? hero.pose?.unit.id ?? null : null, down: true, duration: 0, emphasis: 0,
        });
      }
      const caller = manOnLine(frame);
      for (const u of mission.units) {
        // Couvert par les secours : `aftermath` le montre.
        if (u.life === 'parti' || aftermath?.covered.has(u.id) || elsewhere(u)) continue;
        const inside = u.vehicleId !== null, at = inside ? live?.window(frame.state, u, frame.alpha) : null;
        // À bord, vitres fermées : seul le liseré de la voiture dit qui est dedans.
        if (inside && !at) continue;
        const own = hero.pose?.unit === u ? hero.pose : null;
        const p = at ? { ...at, speed: 0, lying: undefined, seated: false } : restOf(frame, u);
        const down = u.life !== 'actif', mind = mindOf(frame, u), loaded = !!own && state.player.bodyId !== null;
        const reads = !at && !!own?.phone;
        // Au bout du fil et arrêté : il répond, l'appareil à l'oreille. Un seul point lumineux, comme pour les passants.
        const answers = caller !== null && !own && u.manId === caller && !down && !p.lying && p.speed <= 0.15 && !u.crouched && u.action === 'repos';
        if (answers) { const c = Math.cos(p.heading), s = Math.sin(p.heading); fx.dot(p.x - c * 0.14 + s * 0.05, u.crouched ? 1.08 : 1.56, p.z + s * 0.14 + c * 0.05, 0.12, [0.8, 1.1, 1.5]); }
        const tool = own && !at ? gearOf(frame) : undefined, busy = !!own && (!!state.homes.active?.lock || state.homes.active?.task?.unitId === u.id);
        const look = own ? null : gangLook(u), outfit = own ? PLAYER.outfits[state.player.outfit].model : look?.model ?? u.model, worn = wornBy(u, look?.worn, p.x, p.z);
        people.set({
          id: u.id, model: worn ?? (lib!.characters.has(outfit) ? outfit : u.model), faction: u.faction, x: p.x, z: p.z, heading: p.heading,
          clip: u.id === carried ? 'carried' : at && !at.leaning ? 'sit' : at ? (WEAPONS[u.weapon.id].twoHanded ? 'long_aim' : 'Idle_Gun_Shoot') : (!down && (loaded ? 'carry' : p.seated ? 'sit' : mind && mindClip(mind, p.speed > 0.15))) || (answers ? 'phone' : clipFor(u, p.speed > 0.15)), speed: p.speed,
          lying: p.lying, gear: tool && reads ? { ...tool, tool: null } : tool,
          leaning: at?.leaning, aboard: at?.aboard, legs: at?.legs, shield: u.accessory === 'bouclier' && !reads && (!at || !!at.leaning), weapon: (at && !at.leaning) || down || p.lying || loaded || busy || reads || answers || mind?.call ? 'poings' : u.weapon.id, visible: inSight(u),
          hero: !!own, dye: worn ? undefined : look?.dye, foe: isFoe(frame, u), puppet: own && !at && !down && u.carriedBy === null && !WHOLE.has(u.action) && u.carrying === null && !loaded && (reads || u.accessory !== 'bouclier') ? busy ? { ...own, upper: 'Interact', ready: false } : own : undefined,
          carriedBy: u.id === carried ? hero.pose?.unit.id ?? null : u.carriedBy, down, duration: u.action === 'recharge' ? u.actionTotal : 0,
          emphasis: chosen(frame, u) || frame.view.hoveredUnitId === u.id ? 1 : 0,
        });
      }
    }
    // En ville, ceux qui sont restés, ou rentrés, se voient par le toit ouvert.
    if (frame && (!mission || (mission.sortie && hideoutRoof.t > 0))) {
      const away = new Set(mission?.units.filter((u) => u.life !== 'parti').map((u) => u.manId));
      residents = settle(frame, away);
      for (const r of residents) {
        const { man, x, z } = r;
        const weapon = itemById(frame.state, man.equipment.arme)?.base;
        const held = r.armed && weapon && weapon in WEAPONS ? weapon as keyof typeof WEAPONS : 'poings';
        people!.set({
          id: man.id, model: man.model, faction: 'equipe', x, z, heading: r.heading, lying: r.lying,
          clip: r.clip !== 'arme' ? r.clip : held === 'batte' || held === 'couteau' ? 'Idle_Sword' : held === 'poings' ? 'Idle_Neutral' : 'Idle_Gun', speed: 0, weapon: held, visible: true, carriedBy: null, down: false, duration: 0, emphasis: 0,
        });
        if (r.lying) continue;
        marks.add(SHAPE.shadow, x, 0.05, z, 1.25, 1.25, 0, [0, 0, 0.01], 0.55);
        if (!mission) marks.add(SHAPE.ring, x, 0.07, z, 1, 1, 0, TEAM, 0.45, 0.15);
      }
    }
    people.end(dt, realDt, iso.target, iso.view * Math.max(1, iso.aspect) * 0.62 + 3, iso.view);
  }

  // --- Lumières, ombres, reflet ----------------------------------------------------------------

  function updateBeacons(): void {
    const t = U.uTime.value;
    beacons.forEach((b, i) => {
      // Double éclat alterné entre le bleu et le rouge.
      const cycle = (t * 1.7 + (b.blue ? 0 : 0.5) + Math.floor(i / 2) * 0.17) % 1;
      const on = (cycle < 0.12 || (cycle > 0.2 && cycle < 0.34)) ? 1 : 0.05;
      const c: Rgb = b.blue ? [0.14, 0.34, 1] : [1, 0.09, 0.07];
      fx.glow(b.x, b.y, b.z, 1.4, [c[0] * 5, c[1] * 5, c[2] * 5], on);
      fx.glow(b.x, b.y + 0.2, b.z, 9, c, on * 0.22);
      fx.light({ x: b.x, y: b.y + 0.9, z: b.z, c, power: 9 * on, range: 14 });
    });
  }

  /** Biens à vendre et services : un point discret, seulement près du personnage et en liberté. */
  function cityMarks(frame: Frame): void {
    const at = hero.pose, { mission, estate } = frame.state;
    if (!mission?.sortie?.player || !at || home?.shown) return;
    const near = (p: Vec2) => Math.min(1, Math.max(0, (SIGN_REACH - distance(at, p)) / 6));
    for (const p of map.properties) {
      const k = near(p.sign.pos);
      if (k > 0 && estate.list[p.id]?.tenure === 'aucune') minds.icon('maison', p.sign.pos.x, 1.7, p.sign.pos.z, 19, GOLD, 0.9 * k);
    }
    for (const s of map.services) {
      const k = near(s.pos);
      if (k <= 0) continue;
      marks.add(SHAPE.ring, s.pos.x, 0.072, s.pos.z, 0.95, 0.95, 0, SERVICE, 0.6 * k, 0.12);
      fx.glow(s.pos.x, 0.5, s.pos.z, 1.5, SERVICE, 0.16 * k);
    }
  }
  /** Où poser l'objet et la lanterne d'un bien : le long de la façade, au plus près de la porte, sans boucher le seuil ni toucher au mobilier. */
  const doorsteps = new Map<string, { prop: Vec2; lantern: Vec2 }>();
  function doorstep(p: PropertyDef): { prop: Vec2; lantern: Vec2 } {
    const known = doorsteps.get(p.id);
    if (known) return known;
    const { pos, heading } = p.sign, ax = Math.cos(heading), az = -Math.sin(heading), door = (p.door.x - pos.x) * ax + (p.door.z - pos.z) * az;
    const at = (s: number): Vec2 => ({ x: pos.x + ax * s, z: pos.z + az * s });
    // Mobilier de la rue, et places de ses voitures s'il devient un garage.
    const solid = [...map.objects.map((o) => o.rect), ...p.garageSlots.map(({ pos: at, heading: h }): CellRect => {
      const w = Math.abs(Math.sin(h)) > 0.7 ? 5 : 2, d = 7 - w;
      return { cx: at.x - w / 2, cz: at.z - d / 2, w, d };
    })];
    const blocked = (q: Vec2, r: number) => solid.some((o) => q.x > o.cx - r && q.x < o.cx + o.w + r && q.z > o.cz - r && q.z < o.cz + o.d + r);
    let best = { prop: at(0), lantern: at(door < 0 ? -LANTERN_GAP : LANTERN_GAP) }, cost = Infinity;
    // Un arbre ou une benne entre eux et la caméra les cacherait.
    const flat = Math.hypot(iso.dir.x, iso.dir.z) || 1;
    const hidden = (q: Vec2) => [0.7, 1.4, 2.1].some((k) => blocked({ x: q.x + (iso.dir.x / flat) * k, z: q.z + (iso.dir.z / flat) * k }, 0.35));
    // Sans sortir de la façade.
    const wall = map.buildings.find((b) => b.id === p.buildingId)?.rect;
    const inFront = (q: Vec2) => !wall || (Math.abs(ax) > 0.5 ? q.x > wall.cx + 0.4 && q.x < wall.cx + wall.w - 0.4 : q.z > wall.cz + 0.4 && q.z < wall.cz + wall.d - 0.4);
    for (let s = Math.round(door) - 6; s <= door + 6; s += 0.25) for (const way of [-1, 1]) {
      const l = s + way * LANTERN_GAP, prop = at(s), lantern = at(l);
      if (Math.abs(s - door) < DOOR_FREE + 0.4 || Math.abs(l - door) < DOOR_FREE || (s - door) * (l - door) < 0 || !inFront(prop) || !inFront(lantern)) continue;
      const c = Math.abs(l - door) + 0.5 * Math.abs(s) + (blocked(prop, 0.5) ? 20 : 0) + (blocked(lantern, 0.25) ? 20 : 0) + (hidden(lantern) ? 5 : 0) + (hidden(prop) ? 4 : 0);
      if (c < cost) { cost = c; best = { prop, lantern }; }
    }
    doorsteps.set(p.id, best);
    return best;
  }
  /** Lueur des lanternes : un halo et une nappe au sol, sans lumière dynamique. */
  function drawLanterns(): void {
    const reach = iso.view * Math.max(1, iso.aspect) * 0.62 + 4, dim = 1 - 0.45 * U.uDay.value;
    for (const l of lanterns) {
      if (distance(l, iso.target) > reach) continue;
      marks.add(SHAPE.shadow, l.x, 0.056, l.z, 4.6, 4.6, 0, TEAM, 0.13 * dim);
      fx.glow(l.x, l.y, l.z, 1.6, TEAM, 0.2 * dim);
    }
  }
  const SERVICE: Rgb = [0.95, 0.82, 0.55];

  /** Un bassin est-il assez près pour que son reflet se voie ? */
  function waterNear(): boolean {
    const reach = iso.view * Math.max(1, iso.aspect) * 0.75 + 4;
    return !!city?.land.waterNear(iso.target.x, iso.target.z, reach);
  }
  const beams = new Beams(map, fx.uView);
  scene.add(beams.group);
  /** Bouches des cheminées d'usine, et leur hauteur. */
  const chimneys = map.buildings.filter((b) => CHIMNEYS[b.asset]).map((b, id) => ({ id, ...rectCenter(b.rect), y: CHIMNEYS[b.asset]! }));
  /** Panaches en vue : si haut, on les voit loin derrière leur pied (`uShift`). */
  function stacks(): void {
    const { x, y: z } = U.uShift.value, reach = sight() + PLUME.drift;
    for (const c of chimneys) if (Math.hypot(c.x + x * c.y - iso.target.x, c.z + z * c.y - iso.target.z) < reach) fx.plume(c.id, c.x, c.y, c.z);
  }
  function drawMirror(): void {
    const cam = iso.camera;
    mirrorCamera.copy(cam, false);
    mirrorCamera.layers.set(REFLECT_LAYER);
    // Un tablier se reflète plus bas dans l'image que le sol : deux fois sa hauteur.
    if (bridges?.near) { mirrorCamera.bottom -= 2 * (DECK + 0.2) * iso.up.y; mirrorCamera.updateProjectionMatrix(); }
    mirrorCamera.position.set(cam.position.x, -cam.position.y, cam.position.z);
    // Même cadrage, vu sous le sol : l'image est l'exact symétrique de la vue.
    const up = iso.up.clone(); up.y *= -1;
    mirrorCamera.up.copy(up).negate();
    const look = mirrorCamera.position.clone().add(new Vector3(-iso.dir.x, iso.dir.y, -iso.dir.z));
    mirrorCamera.lookAt(look);
    mirrorCamera.updateMatrixWorld(true);
    const m = ground.uMirrorMat.value;
    m.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    m.multiply(mirrorCamera.projectionMatrix).multiply(mirrorCamera.matrixWorldInverse);
    const e = m.elements;
    ground.uMirrorUp.value.set(e[4], e[5]);
    ground.uMirrorRight.value.set(iso.right.x * e[0] + iso.right.z * e[8], iso.right.x * e[1] + iso.right.z * e[9]);
    const r = new Vector3().setFromMatrixColumn(mirrorCamera.matrixWorld, 0), u = new Vector3().setFromMatrixColumn(mirrorCamera.matrixWorld, 1);
    const toward = new Vector3(iso.dir.x, -iso.dir.y, iso.dir.z);
    weather?.setBasis(r, u, toward);
    fx.uRight.value.copy(r); fx.uUp.value.copy(u); fx.uView.value.copy(toward);
    U.uCut.value = 0;
    const auto = gl.shadowMap.autoUpdate;
    gl.shadowMap.autoUpdate = false;
    sky.clear(gl, true);
    gl.setRenderTarget(post.mirror);
    gl.render(scene, mirrorCamera);
    gl.shadowMap.autoUpdate = auto;
    U.uCut.value = 1;
  }

  /** Baisse la définition si la machine peine, la remonte quand elle respire. */
  function adapt(realDt: number): void {
    if (document.hidden || realDt > 0.2) return;
    frameMs += (realDt * 1000 - frameMs) * 0.05;
    slow = frameMs > 20 ? slow + realDt : frameMs < 17.2 ? slow - realDt * 0.4 : slow * 0.98;
    if (slow > 1.5 && scale > 0.62) { scale -= 0.12; slow = 0; applySize(); }
    else if (slow < -8 && scale < 1) { scale = Math.min(1, scale + 0.12); slow = 0; applySize(); }
  }

  function toNdc(clientX: number, clientY: number): Vec2 {
    const r = canvas.getBoundingClientRect();
    return { x: ((clientX - r.left) / Math.max(1, r.width)) * 2 - 1, z: 1 - ((clientY - r.top) / Math.max(1, r.height)) * 2 };
  }
  function toPage(x: number, y: number, z: number): Vec2 {
    const r = canvas.getBoundingClientRect();
    const p = new Vector3(x, y, z).project(iso.camera);
    return { x: r.left + ((p.x + 1) / 2) * r.width, z: r.top + ((1 - p.y) / 2) * r.height };
  }
  /** Distance en pixels d'un point au segment pieds-tête. */
  function capsuleDistance(px: number, py: number, x: number, z: number, h: number): number {
    return segmentDistance(px, py, toPage(x, 0.1, z), toPage(x, h, z));
  }
  function segmentDistance(px: number, py: number, a: Vec2, b: Vec2): number {
    const dx = b.x - a.x, dy = b.z - a.z;
    const t = Math.min(1, Math.max(0, ((px - a.x) * dx + (py - a.z) * dy) / Math.max(1e-6, dx * dx + dy * dy)));
    return Math.hypot(px - a.x - dx * t, py - a.z - dy * t);
  }

  return {
    async load(onProgress) {
      lib = await loadLibrary(onProgress, startModels(map, [MENU_SPOT, rectCenter(map.hideout.interior)], START_REACH));
      centerMask(MENU_SPOT, true);
      city = new City(map, lib, zones, ground);
      city.update(null);
      // Seulement ce que montre le menu : le reste arrive pendant qu'on le lit, avec plus de temps par image (`CALM_BUDGET`).
      iso.focus(MENU_SPOT, true);
      iso.setView(40);
      iso.update(1);
      // Les matières de la ville se préparent dans la carte graphique pendant qu'on bâtit : on ne les attend plus au premier rendu.
      gl.setRenderTarget(post.target);
      scene.add(city.group);
      gl.compile(scene, iso.camera);
      city.stream(MENU_SPOT, sight(), 0);
      weather = new Weather(map);
      weather.setHalos(city.halos);
      cityVersion = city.version;
      people = new Characters(lib);
      crowd = new Crowd(lib);
      traffic = new Traffic(lib);
      live = new Live(map, lib, city.signals);
      fountains = map.objects.filter((o) => o.asset === 'fontaine').map((o) => ({ ...rectCenter(o.rect), turn: turnOf(o) }));
      lowering = new Lowering(map, lib, city, IsoCamera.driveSlope);
      scene.add(lowering.group, live.skids.mesh);
      home = new Home(map, lib, city);
      lookout = new Lookout(map, lib);
      aftermath = new Aftermath(map, lib, city.skyline, (mesh) => scene.add(mesh));
      bridges = new Bridges(map, lib, ground);
      scene.add(bridges.group, lookout.mesh, city.group, home.group, weather.group, people.group, crowd.group, traffic.group);
      gl.setRenderTarget(post.target);
      home.warm(() => gl.compile(scene, iso.camera));
      // Matières qui n'arrivent qu'en cours de route (premier néon posé, premier crime) : une image cachée les prépare, ombre
      // comprise. Sinon c'est une image du jeu qui se fige.
      propMaterial = patchMaterial(new MeshLambertMaterial({ map: lib.palette }), 'prop');
      propNeon = patchMaterial(new MeshBasicMaterial({ map: lib.palette }), 'propNeon');
      turf = new Turf(map);
      scene.add(turf.mesh);
      portArm = new PortArm(map, lib, { solid: propMaterial, neon: (propNeon ??= patchMaterial(new MeshBasicMaterial({ map: lib.palette }), 'propNeon')) });
      scene.add(portArm.group);
      const shape = new PlaneGeometry(0.01, 0.01), batch = new BatchedMesh(1, 4, 6, propMaterial);
      batch.addInstance(batch.addGeometry(shape));
      const rare = [batch, new Mesh(shape, propMaterial), new Mesh(shape, propNeon)];
      for (const m of rare) { m.frustumCulled = false; m.castShadow = m.receiveShadow = m.material === propMaterial; }
      batch.perObjectFrustumCulled = false;
      knocked = new Knocked(map, lib, propMaterial);
      scene.add(...rare, knocked.ready());
      const late = [...lowering.group.children, live.skids.mesh, knocked.mesh!], was = late.map((m) => m.visible);
      for (const m of late) m.visible = true;
      gl.render(scene, iso.camera);
      late.forEach((m, i) => { m.visible = was[i]; });
      scene.remove(...rare);
      batch.dispose();
      shape.dispose();
      onProgress(1);
    },

    render(frame, realDt) {
      const start = performance.now();
      if (!lib || !city || !weather) { gl.setRenderTarget(null); gl.clear(); return; }
      const town = city, rain = weather;
      const wanted = frame?.settings.quality ?? quality;
      if (wanted !== quality) { quality = wanted; applySize(); }
      const high = quality === 'haute';
      adapt(realDt);
      last = frame;

      const nextPhase = frame ? frame.state.phase : 'menu';
      const fromHideout = phase === 'planque';
      if (nextPhase !== phase) {
        if (nextPhase === 'planque') { iso.focus({ x: 9, z: 8.5 }, phase === '' || phase === 'menu'); iso.setView(23); fx.clear(); }
        if (nextPhase === 'menu') { iso.focus(MENU_SPOT); iso.setView(40); fx.clear(); }
        phase = nextPhase;
      }
      const mission = frame?.state.mission ?? null;
      if ((mission?.id ?? null) !== missionId) {
        iso.setCity(!!mission?.sortie);
        iso.reset();
        if (mission) startMissionView(mission, fromHideout);
        fx.clear();
        thrown = [];
        lastBlast.clear();
        deaths.clear();
        concealed.clear();
        hero.clear();
        phone.clear();
        hurt.clear();
        lookout?.clear();
        guide.clear();
        live?.clear();
        minds.clear();
        aftermath?.clear();
      }
      missionId = mission?.id ?? null;
      if (!frame) iso.drift(Math.sin(U.uTime.value * 0.05) * realDt * 0.7, Math.cos(U.uTime.value * 0.037) * realDt * 0.35);

      U.uTime.value = (U.uTime.value + realDt) % 3600;
      const paused = frame?.state.time.paused ?? false;
      hitStop = Math.max(0, hitStop - realDt);
      const dt = paused ? 0 : hitStop > 0 ? realDt * 0.08 : realDt;

      safely('suivi', () => { follow(frame?.state ?? null); });
      safely('ciel', () => { sky.update(frame?.state ?? null, realDt); });
      safely('personnage', () => { hero.update(frame, map, realDt, dt); });
      safely('intérieur', () => { home?.update(frame, iso.dir, realDt, iso.target, hero.pose, !!frame && threatened(frame)); });
      safely('blessure', () => { if (hero.pose) hurt.update(hero.pose.unit.life === 'actif' ? hero.pose.unit.hp / hero.pose.unit.stats.maxHp : 0, dt); });
      safely('vue', () => { updateView(frame, realDt); });
      safely('maison observée', () => { lookout?.update(frame, realDt); });
      safely('guet', () => { updateWatch(frame, realDt); });
      animClock += dt;
      iso.update(realDt);
      if (pointer) pointer.age++;
      U.uPx.value = iso.view / Math.max(1, post.target.height);
      safely('ville', () => { town.update(frame?.state ?? null); });
      // Ce que voit la caméra, ombres et débords compris ; le reste se prépare pendant ce que laisse l'image.
      safely('ville, morceaux', () => { town.stream(iso.target, sight(), !mission ? CALM_BUDGET : scale < 1 ? 2 : 3, heading(realDt)); });
      safely('foule, préparation', () => { if (!mission) crowd?.warm(3); });
      if (iso.air) U.uHaze.value = 0;
      safely('halos', () => { if (town.version !== cityVersion) { cityVersion = town.version; rain.setHalos(town.halos); } });
      safely('ponts', () => { bridges?.update(iso.target, Math.max(iso.view * iso.aspect, iso.view / iso.dir.y) / 2, hero.pose ? { x: hero.pose.x, z: hero.pose.z, level: hero.pose.unit.vehicleId !== null || isUpstairs(hero.pose.unit.pos) ? hero.pose.unit.pos.level : 0 } : null, realDt); });
      safely('objets', () => { updateDynamic(frame, realDt); });
      safely('étendards', () => { turf?.update(frame?.state ?? null, iso.target, iso.angle, iso.dir.y / Math.hypot(iso.dir.x, iso.dir.z), realDt); });
      safely('barrière', () => { portArm?.update(frame?.state ?? null, map, iso.target); });
      safely('masque', () => { updateMask(frame, realDt); });
      safely('murs baissés', () => { updateLowering(frame, paused ? 0 : realDt); });
      safely('objets renversés', () => { if (frame) knocked?.update(frame.state.traffic.knocked ?? [], iso.target, frame.state.time.now - (1 - frame.alpha) * TICK_DT, (x, z, force) => fx.dust(x, 0.1, z, 2 + Math.round(force))); });

      marks.begin();
      if (V4_OPEN && frame) {
        const inside = home?.shown ? home : null;
        safely('traces', () => { aftermath?.update(frame.state, iso.target, inside);
        aftermath?.draw(frame.state, marks, fx, inside, iso.target); });
        safely('rideaux', () => { shutters(frame.state); });
      }
      safely('tenues', () => { if (frame) dressAhead(frame, realDt); });
      safely('gens', () => { updatePeople(frame, dt, realDt); });
      safely('téléphone', () => { if (PHONE_OPEN) phone.update(frame, hero.pose, realDt, hero.pose && people ? people.handOf(hero.pose.unit.id) : null, frame && dashboard(frame), fx); });
      if (frame) {
        safely('événements', () => { for (const e of frame.events) { react(frame, e); live?.react(e, frame.state.time.now); minds.react(e, frame); } });
        safely('feux', () => {
          fx.setLevel(hero.pose && isUpstairs(hero.pose.unit.pos) ? hero.pose.unit.pos.level! : 0);
          for (const f of mission?.fires ?? []) if (!onFloor(f.pos)) continue; else if (!paused) fx.fire(f.pos.x, f.pos.z, f.radius, Math.min(1, f.timeLeft / 1.5), dt);
          else fx.fire(f.pos.x, f.pos.z, f.radius, 1, 0);
          for (const s of mission?.smokes ?? []) if (onFloor(s.pos)) fx.cloud(s.id, s.pos.x, s.pos.z, s.radius, Math.min(1, s.timeLeft / 2.5));
        });
      }
      safely('cheminées', () => { stacks(); });
      safely('faisceaux', () => { beams.update(iso.target, sight(), fx, iso.dir); });
      safely('objets lancés', () => { flying(dt); });
      let walkers = crowdList, cars = trafficList;
      if (frame && live) {
        const streets = live;
        safely('circulation', () => { streets.update(frame, dt, iso.view, marks, fx, home?.turners ?? []); });
        walkers = crowdList.length ? [...live.people, ...crowdList] : live.people;
        cars = trafficList.length ? [...live.vehicles, ...trafficList] : live.vehicles;
      }
      safely('traces de pneus', () => { live?.skids.update(dt); });
      safely('feux de circulation', () => { live?.lights(frame?.state.time.now ?? U.uTime.value, iso.dir, iso.camera, fx); });
      safely('foule', () => { crowd?.update(walkers, dt, iso.camera, iso.view, marks); });
      safely('voitures', () => { traffic?.update(cars, dt, iso.camera, fx); });
      safely('balises', () => { updateBeacons(); });
      over.begin();
      safely('fontaines', () => { playFountains(home?.fountains ?? fountains, iso.target, iso.view, fx); });
      if (frame) {
        safely('intérieur, repères', () => { home?.mark(frame, marks, over, fx); });
        safely('ville, repères', () => { cityMarks(frame); });
        safely('maison observée, dessin', () => { lookout?.draw(marks, over, fx, minds, iso.right, iso.dir); });
      }
      safely('guide', () => { guide.update(frame, mission?.sortie?.player && frame && !insideOf(frame) ? hero.pose : null, danger > 0, iso.dir, realDt);
      guide.draw(marks, over); });
      safely('lanternes', () => { drawLanterns(); });
      safely('effets', () => { fx.update(dt, marks, iso.target); });
      if (frame) {
        safely('anneaux', () => { drawMarks(frame); });
        safely('visée', () => {
          const cursor = cursorPoint(frame);
          if (hero.pose && hero.pose.unit.vehicleId === null && hero.pose.unit.life === 'actif') hurt.blow(marks, hero.pose);
          aim.update(frame, map, conducted(frame), cursor && onBody(frame, cursor), cursor, iso.angle, realDt, marks, over);
        });
      }
      safely('regards', () => { minds.update(frame, dt, iso.right, iso.up, hero.pose && { ...hero.pose, level: hero.pose.unit.pos.level }, (u) => restOf(frame!, u), marks, over, home?.busy); });
      marks.end();
      over.end();
      sky.frame(iso.target, Math.min(CITY_ZOOM_MAX, iso.view * Math.max(1, iso.aspect) * 0.62));

      gl.info.reset();
      weather.update(iso.target, iso.view, iso.aspect, iso.right, iso.up, iso.dir, high);
      // Sol sec ou plein jour, et pas d'eau en vue : rien à refléter, la passe est économisée.
      const mirror = high && ((U.uWet.value > 0.01 && U.uDay.value < 0.98) || waterNear());
      ground.uMirrorOn.value = mirror ? 1 : 0;
      if (mirror) drawMirror();
      sky.clear(gl, false);
      weather.setBasis(iso.right, iso.up, iso.dir);
      fx.uRight.value.copy(iso.right); fx.uUp.value.copy(iso.up); fx.uView.value.copy(iso.dir);
      gl.setRenderTarget(post.target);
      gl.render(scene, iso.camera);
      post.present(gl, high, home?.veil);
      stats = { calls: gl.info.render.calls, triangles: gl.info.render.triangles, ms: performance.now() - start, scale, lights: 6, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures };
    },

    resize(width, height, pixelRatio) {
      size = { w: Math.max(1, width), h: Math.max(1, height), ratio: pixelRatio };
      applySize();
    },
    groundAt(clientX, clientY) {
      const n = toNdc(clientX, clientY), g = iso.ground(n.x, n.z);
      pointer = { x: clientX, y: clientY, age: 0 };
      return last?.view.control === 'direct' ? onBody(last, g) : g;
    },
    cameraYaw: () => iso.angle,
    pick(clientX, clientY) {
      const n = toNdc(clientX, clientY);
      const g = iso.ground(n.x, n.z);
      const inside = inMap(map, g.x, g.z);
      let unitId: EntityId | null = null, containerId: EntityId | null = null;
      const mission = last?.state.mission;
      if (mission && last) {
        const perMetre = canvas.getBoundingClientRect().height / iso.view;
        let best = Math.max(13, perMetre * 0.42);
        for (const u of mission.units) {
          if (!u.visible || u.life === 'parti' || u.life === 'mort' || u.vehicleId !== null || elsewhere(u)) continue;
          const p = placeOf(u, last.alpha);
          const d = capsuleDistance(clientX, clientY, p.x, p.z, u.life === 'a_terre' ? 0.3 : u.crouched ? 1.1 : 1.75);
          if (d < best) { best = d; unitId = u.id; }
        }
        best = Math.max(14, perMetre * 0.55);
        for (const c of mission.containers) {
          if (c.opened || !onFloor(c.cell)) continue;
          const p = (c.kind === 'corps' ? unitById(last.state, c.unitId)?.pos : null) ?? cellCenter(c.cell);
          const d = capsuleDistance(clientX, clientY, p.x, p.z, c.kind === 'corps' ? 0.4 : 1.3);
          if (d < best) { best = d; containerId = c.id; }
        }
      }
      // En planque, `unitId` est l'identifiant de l'homme : on le désigne là où on le voit.
      if (!mission && residents.length) {
        const perMetre = canvas.getBoundingClientRect().height / iso.view;
        let best = Math.max(13, perMetre * 0.42);
        for (const r of residents) {
          const a = r.lying ? toPage(r.x, r.lying.y, r.z) : toPage(r.x, 0.1, r.z);
          const b = r.lying ? toPage(r.x, r.lying.y + 0.2, r.z - 1.75) : toPage(r.x, 1.75, r.z);
          const d = segmentDistance(clientX, clientY, a, b);
          if (d < best) { best = d; unitId = r.man.id; }
        }
      }
      // Un homme devant une voiture passe avant elle.
      const vehicle = mission?.sortie && last && live && unitId === null ? live.pick(last.state, g, iso.dir, last.alpha) : null;
      return { unitId, containerId, vehicle, ground: inside ? (hero.pose && isUpstairs(hero.pose.unit.pos) ? { ...g, level: hero.pose.unit.pos.level } : g) : null };
    },
    pickBox(x, y, w, h) {
      const mission = last?.state.mission;
      if (!mission || !last) return [];
      const x0 = Math.min(x, x + w), x1 = Math.max(x, x + w), y0 = Math.min(y, y + h), y1 = Math.max(y, y + h);
      return mission.units.filter((u) => {
        if (u.faction !== 'equipe' || u.life !== 'actif') return false;
        const p = placeOf(u, last!.alpha);
        const s = toPage(p.x, 0.9, p.z);
        return s.x >= x0 && s.x <= x1 && s.z >= y0 && s.z <= y1;
      }).map((u) => u.id);
    },
    project(pos, height) {
      // Hors champ aussi : la vue est orthographique, le point reste fini et dans la bonne direction.
      const s = toPage(pos.x, height, pos.z);
      return { x: s.x, y: s.z };
    },
    rotateCamera(direction) { cutTour(); iso.rotate(direction); },
    zoomCamera(delta) { cutTour(); iso.zoom(delta); },
    panCamera(dx, dy) { if (last && (conducted(last) || (iso.driving && last.view.control === 'direct'))) return; watch = 'libre'; iso.pan(dx, dy); },
    focusOn(pos) {
      if (last && (conducted(last) || (iso.driving && last.view.control === 'direct'))) return;
      // Un homme : la vue l'accompagne. Un lieu : elle y reste jusqu'au prochain `focusOn` sur un homme.
      const man = last?.state.mission?.units
        .filter((u) => u.faction === 'equipe' && u.life !== 'mort' && u.life !== 'parti' && distance(u.pos, pos) < FOCUS_REACH)
        .sort((a, b) => distance(a.pos, pos) - distance(b.pos, pos))[0];
      watch = man ? 'suivi' : 'libre';
      watchId = man?.id ?? null;
      iso.focus(pos);
    },
    setCrowd(list) { crowdList = list; },
    setTraffic(list) { trafficList = list; },
    cameraTarget: () => ({ x: iso.target.x, z: iso.target.z }),
    recover() {
      if (!iso.recover()) return false;
      // Ce qui a été lissé avec une valeur invalide le resterait.
      forget();
      hero.renew();
      return true;
    },
    stats: () => stats,
    usage: (reset) => city?.usage(reset) ?? {},
    aerial(spot) { iso.air = spot; if (city?.signs) city.signs.visible = !spot; if (weather) weather.group.visible = !spot; },
    dispose() {
      city?.dispose();
      weather?.dispose();
      people?.dispose();
      crowd?.dispose();
      traffic?.dispose();
      home?.dispose();
      aftermath?.dispose();
      lookout?.dispose();
      lowering?.dispose();
      knocked?.dispose();
      live?.skids.dispose();
      minds.dispose();
      fx.dispose();
      marks.dispose();
      over.dispose();
      post.dispose();
      lib?.dispose();
      for (const m of [...dynamic.children, ...[...bottles.values()].flat()] as Mesh[]) m.geometry.dispose();
      turf?.dispose();
      portArm?.dispose();
      propMaterial?.dispose();
      propNeon?.dispose();
      maskTexture.dispose();
      U.uNoise.value.dispose();
      sky.dispose();
      gl.dispose();
    },
  };
}
