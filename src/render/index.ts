/** Propriétaire : dev-rendu. Assemble la ville, les personnages, les effets et l'image finale. */
import {
  DataTexture, DirectionalLight, Group, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  OrthographicCamera, PCFShadowMap, RGBAFormat, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three';
import type { Frame, Renderer } from '../app/api';
import { cellCenter, distance, inRect, itemById, rectCenter, unitById } from '../core/query';
import { STREET_IDS } from '../core/types';
import type { Cell, CellKind, CellRect, EntityId, GameEvent, LootContainer, Man, MapDef, Unit, Vec2 } from '../core/types';
import { getMap } from '../core/world';
import { ASSETS, GEAR, HIDEOUT, MISSIONS, WEAPONS } from '../data';
import { loadLibrary, type Library } from './assets';
import { CITY_ZOOM_MAX, IsoCamera } from './camera';
import { Characters, clipFor, shown } from './characters';
import { City, Merger, type Placed } from './city';
import { Fx } from './fx';
import { CIVIL, GOLD, Marks, POLICE, RIVAL, SHAPE, TEAM, type Rgb } from './marks';
import { Post } from './post';
import { makeNoise, patchMaterial, REFLECT_LAYER, U } from './shared';
import { Weather } from './weather';

export interface RenderStats { calls: number; triangles: number; ms: number; scale: number; lights: number }

const RING: Record<Unit['faction'], Rgb> = { equipe: TEAM, gang: RIVAL, police: POLICE, civil: CIVIL };
const MENU_SPOT: Vec2 = { x: 52, z: 24 };
/** Un ordre de suivre un point à moins de cette distance d'un homme désigne cet homme. */
const FOCUS_REACH = 1.6;
/** Avance de la caméra sur un homme qui marche, en secondes. */
const LEAD = 0.7;
/** L'ouverture reste sur un mort pendant ce temps, puis tant qu'il est à fouiller près de l'équipe. */
const DEATH_OPEN = 3.5;
const BODY_REACH = 14;
/** Ouverture d'un toit : durée, attente avant de refermer (en secondes), largeur du bord qui balaie la pièce (part du trajet). */
const ROOF_TIME = 0.6;
const ROOF_HOLD = 0.3;
const ROOF_SOFT = 0.35;
/** Zone d'une rue du gang en balade : pleine à cette distance de l'équipe, éteinte à `MISSIONS.sortie.actionRange`. */
const ZONE_NEAR = 28;

export function createRenderer(canvas: HTMLCanvasElement): Renderer & { stats(): RenderStats } {
  const gl = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = PCFShadowMap;
  gl.info.autoReset = false;
  gl.setClearColor(U.uFog.value, 1);

  const map: MapDef = getMap();
  const scene = new Scene();
  const iso = new IsoCamera(map);
  const post = new Post();
  const marks = new Marks();
  const fx = new Fx();
  U.uNoise.value = makeNoise();

  // Lune : seule lumière avec ombres.
  const moon = new DirectionalLight('#8fb2ff', 0.95);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.bias = -0.0006;
  moon.shadow.normalBias = 0.05;
  moon.layers.enable(REFLECT_LAYER);
  scene.add(moon, moon.target, marks.mesh, fx.group);

  // Reflet : la scène vue par une caméra passée sous le sol.
  const mirrorCamera = new OrthographicCamera();
  mirrorCamera.layers.set(REFLECT_LAYER);
  const ground = {
    uMirror: { value: post.mirror.texture }, uMirrorMat: { value: new Matrix4() },
    uMirrorUp: { value: new Vector2() }, uMirrorRight: { value: new Vector2() }, uMirrorOn: { value: 1 },
  };

  // Masque des zones à révéler, une valeur par case.
  const maskData = new Uint8Array(map.width * map.depth * 4);
  const mask = new Float32Array(map.width * map.depth);
  const maskGoal = new Float32Array(map.width * map.depth);
  const maskTemp = new Float32Array(map.width * map.depth);
  /** Instant de chaque mort, à l'horloge de l'animation : la pause ne le fait pas avancer. */
  const deaths = new Map<EntityId, number>();
  let animClock = 0;
  const maskTexture = new DataTexture(maskData, map.width, map.depth, RGBAFormat);
  maskTexture.magFilter = maskTexture.minFilter = LinearFilter;
  map.ground.forEach((g, i) => { maskData[i * 4 + 1] = g === 'interieur' ? 255 : 0; });
  U.uReveal.value = maskTexture;
  const clinic = map.hideout.rooms.infirmerie;
  U.uClinic.value.set(clinic.cx + 0.06, clinic.cz - 0.7, clinic.cx + clinic.w + 0.7, clinic.cz + clinic.d + 0.7);
  U.uMapRect.value.set(0, 0, 1 / map.width, 1 / map.depth);

  let lib: Library | null = null;
  let city: City | null = null;
  let weather: Weather | null = null;
  let people: Characters | null = null;
  let cityVersion = 0;
  let last: Frame | null = null;
  let phase = '';
  let missionId: EntityId | null = null;
  let hitStop = 0;
  let size = { w: 1, h: 1, ratio: 1 };
  let scale = 1;
  let slow = 0;
  let quality: 'basse' | 'haute' = 'haute';
  let frameMs = 16;
  let stats: RenderStats = { calls: 0, triangles: 0, ms: 0, scale: 1, lights: 6 };

  // Décor qui change en cours de partie : mobilier de la planque, voitures de police, conteneurs.
  const dynamic = new Group();
  scene.add(dynamic);
  let dynamicKey = '';
  /** Ouverture affichée de chaque conteneur, de 0 à 1. */
  const openness = new Map<EntityId, number>();
  let propMaterial: MeshLambertMaterial | null = null;
  let propNeon: MeshBasicMaterial | null = null;
  let beacons: { x: number; y: number; z: number; blue: boolean }[] = [];
  let thrown: { from: Vector3; to: Vector3; t: number; time: number; accessory: string }[] = [];
  let bottles: Mesh[] = [];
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

  // --- Caméra --------------------------------------------------------------------------

  const objectiveSpot = (mission: NonNullable<Frame['state']['mission']>): Vec2 =>
    rectCenter(mission.kind === 'braquage' ? map.heist.interior : mission.captureZone ?? map.streets[mission.streetId].captureZone);

  function startMissionView(mission: NonNullable<Frame['state']['mission']>, fromHideout: boolean): void {
    const team = mission.units.filter((u) => u.faction === 'equipe' && u.life !== 'parti' && u.life !== 'mort');
    const c = team.length
      ? { x: team.reduce((s, u) => s + u.pos.x, 0) / team.length, z: team.reduce((s, u) => s + u.pos.z, 0) / team.length }
      : rectCenter(mission.area);
    // Sortie en ville : la vue glisse de la planque à la rue, sans coupure ni visite guidée.
    iso.focus(c, !(mission.sortie && fromHideout));
    iso.setView(mission.sortie ? 27 : 24);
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
    const one = watchId === null ? null : unitById(frame.state, watchId);
    if (one && here(one)) return shown(one, frame.alpha);
    const active = mission.units.filter((u) => here(u) && u.life === 'actif');
    const chosen = active.filter((u) => watchIds.includes(u.id));
    // Un peu d'avance dans le sens de la marche : compense le retard du ressort.
    const spots = (chosen.length ? chosen : active).map((u) => {
      const p = shown(u, frame.alpha);
      return { x: p.x + Math.sin(p.heading) * p.speed * LEAD, z: p.z + Math.cos(p.heading) * p.speed * LEAD };
    });
    if (!spots.length) return null;
    const near = spots.reduce((a, b) => (distance(b, iso.target) < distance(a, iso.target) ? b : a));
    const group = spots.filter((p) => distance(p, near) < iso.view * 0.55);
    return { x: group.reduce((s, p) => s + p.x, 0) / group.length, z: group.reduce((s, p) => s + p.z, 0) / group.length };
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
    if (iso.touring) {
      // L'interface choisit l'équipe toute seule à la première image : ce n'est pas un geste du joueur.
      const acted = frame.events.some((e) => (e.type === 'order_given' && e.byPlayer) || e.type === 'pause_changed' || e.type === 'command_rejected');
      if (acted || frozen || view.pendingOrder || view.selectionBox || (changed && mission.elapsed > 0.3)) cutTour();
      return;
    }
    // La carte ne glisse pas sous un cadre de sélection.
    if (watch !== 'suivi' || frozen || view.selectionBox) { iso.hold(); return; }
    const p = watchPoint(frame);
    if (p) iso.follow(p, realDt); else iso.hold();
  }
  /** Le joueur agit pendant la présentation : retour direct sur l'équipe. */
  function cutTour(): void {
    if (!iso.touring) return;
    iso.endTour();
    const p = last?.state.mission ? watchPoint(last) : null;
    if (p) iso.focus(p);
  }

  // --- Décor changeant -------------------------------------------------------------

  function containerPlace(c: LootContainer, mission: NonNullable<Frame['state']['mission']>): Placed | null {
    const p = cellCenter(c.cell);
    const asset = c.kind === 'caisse' ? 'caisse_butin' : c.kind === 'corps' ? 'sac_butin' : c.kind;
    if (c.kind === 'corps') {
      const u = unitById({ mission } as Frame['state'], c.unitId);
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
    const a = rooms.atelier, al = level('atelier');
    if (al >= 1) out.push({ asset: 'etabli', x: a.cx + 1.1, z: a.cz + 0.5, rotY: 0 });
    if (al >= 2) out.push({ asset: 'caisse_butin', x: a.cx + a.w - 0.6, z: a.cz + 2.2, rotY: -0.4 });
    if (al >= 3) out.push({ asset: 'armoire_outils', x: a.cx + 2.7, z: a.cz + 0.4, rotY: 0 });
    if (al >= 4) out.push({ asset: 'etabli', x: a.cx + 0.5, z: a.cz + 3, rotY: Math.PI / 2 });
    if (al >= 5) out.push({ asset: 'armoire_outils', x: a.cx + 3.6, z: a.cz + 0.4, rotY: 0 });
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
    const { dortoir: d, atelier: a, infirmerie: f } = map.hideout.rooms;
    const bench = placed.find((p) => p.asset === 'etabli');
    const spots = [
      ...(bench ? [{ id: 'etabli', x: bench.x, z: bench.z + 0.78, heading: Math.PI, clip: 'Interact' }] : []),
      { id: 'lits', x: d.cx + d.w / 2, z: d.cz + 4.2, heading: 0.5, clip: 'Idle_Neutral' },
      { id: 'porte', x: a.cx + 0.8, z: a.cz + 8.6, heading: 0.5, clip: 'arme' },
      { id: 'garage', x: a.cx + a.w - 0.6, z: a.cz + 5, heading: -0.7, clip: 'Idle' },
      { id: 'soins', x: f.cx + 1.3, z: f.cz + 7.4, heading: 0.2, clip: 'Idle_Neutral' },
      { id: 'rideau', x: a.cx + a.w - 0.1, z: a.cz + 9, heading: -0.4, clip: 'arme' },
      { id: 'cloison', x: a.cx + 0.4, z: a.cz + 5.7, heading: 1.2, clip: 'Idle' },
      { id: 'visite', x: f.cx + 1.6, z: f.cz + 3.4, heading: 1.3, clip: 'Idle' },
      { id: 'fond', x: a.cx + a.w - 0.4, z: a.cz + 2.9, heading: -0.4, clip: 'Idle_Neutral' },
      { id: 'dortoir', x: d.cx + d.w / 2, z: d.cz + 9.4, heading: 0.9, clip: 'Idle' },
      { id: 'coin', x: f.cx + 2.7, z: f.cz + 9.3, heading: -0.6, clip: 'arme' },
      { id: 'milieu', x: a.cx + 2, z: a.cz + 7.2, heading: 0.1, clip: 'Idle_Neutral' },
    ];
    return spots.filter((s) => s.id === 'etabli' || placed.every((p) => {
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
    // Avance par crans de 1/12 : quelques reconstructions courtes, puis plus rien.
    for (const c of boxes) if (c.opened) openness.set(c.id, Math.min(1, (openness.get(c.id) ?? 0) + dt * 2.2));
    let key = '';
    if (frame) {
      const { rooms, mission } = frame.state;
      key = `${rooms.dortoir.level}/${rooms.atelier.level}/${rooms.infirmerie.level}`;
      if (mission) key += `|${mission.id}|${mission.props.map((p) => p.id).join()}|${mission.containers.map((c) => `${c.id}${c.opened ? 'o' + Math.round((openness.get(c.id) ?? 0) * 12) : ''}`).join()}`;
    }
    if (key === dynamicKey) return;
    dynamicKey = key;
    for (const m of [...dynamic.children] as Mesh[]) { dynamic.remove(m); m.geometry.dispose(); }
    beacons = [];
    if (!frame) return;
    const list = furniture(frame);
    const mission = frame.state.mission;
    if (mission) {
      for (const c of mission.containers) { const p = containerPlace(c, mission); if (p) list.push(p); }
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
    const x0 = Math.max(0, Math.floor(x - radius)), x1 = Math.min(map.width - 1, Math.ceil(x + radius));
    const z0 = Math.max(0, Math.floor(z - radius)), z1 = Math.min(map.depth - 1, Math.ceil(z + radius));
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
      const d = Math.hypot(i + 0.5 - x, j + 0.5 - z);
      const o = j * map.width + i;
      // Union douce : deux ouvertures voisines se rejoignent sans à-coup.
      maskGoal[o] = 1 - (1 - maskGoal[o]) * (1 - Math.min(1, Math.max(0, (radius - d) / 2 + 0.5)));
    }
  }
  /** Maximum puis minimum glissants sur 5 cases : comble les petits trous, sans seuil donc sans vibration. */
  function closeGaps(): void {
    const W = map.width, D = map.depth;
    const slide = (from: Float32Array, to: Float32Array, step: number, max: boolean) => {
      const length = step === 1 ? W : D, lines = step === 1 ? D : W, jump = step === 1 ? W : 1;
      for (let l = 0; l < lines; l++) for (let i = 0; i < length; i++) {
        let v = from[l * jump + i * step];
        for (let k = Math.max(0, i - 2); k <= Math.min(length - 1, i + 2); k++) {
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
      maskTemp.set(maskGoal);
      for (let i = step; i < maskGoal.length - step; i++) maskGoal[i] = maskTemp[i] * 0.5 + (maskTemp[i - step] + maskTemp[i + step]) * 0.25;
    }
  }

  /** Bâtiment dont le toit s'ouvre : `t` va de 0 (fermé) à 1 (ouvert), `hold` retarde la fermeture. */
  interface Roof { id: string; rect: CellRect; door: Vec2; reach: number; t: number; hold: number }
  function roofOf(id: string, door: Vec2): Roof {
    const { rect } = map.buildings.find((b) => b.id === id)!;
    const reach = Math.max(...[rect.cx, rect.cx + rect.w].flatMap((x) => [rect.cz, rect.cz + rect.d].map((z) => distance({ x, z }, door))));
    return { id, rect, door, reach, t: 0, hold: 0 };
  }
  const hideoutRoof = roofOf(map.hideout.buildingId, { x: rectCenter(map.hideout.entrance).x, z: map.hideout.entrance.cz });
  const shopRoof = roofOf(map.heist.buildingId, cellCenter(map.heist.doors[0]));

  /** Les murs s'effacent depuis la porte, et se referment vers elle. */
  function moveRoof(roof: Roof, open: boolean, dt: number): void {
    roof.hold = open ? ROOF_HOLD : Math.max(0, roof.hold - dt);
    roof.t = Math.min(1, Math.max(0, roof.t + (roof.hold > 0 ? dt : -dt) / ROOF_TIME));
    const s = roof.t * roof.t * (3 - 2 * roof.t);
    const fade = city?.roofFade[roof.id];
    if (fade) fade.value = 1 - s;
    if (s <= 0) return;
    const { rect: r, door } = roof;
    for (let j = r.cz; j < r.cz + r.d; j++) for (let i = r.cx; i < r.cx + r.w; i++) {
      const far = Math.hypot(i + 0.5 - door.x, j + 0.5 - door.z) / roof.reach;
      const v = Math.min(1, Math.max(0, (s * (1 + ROOF_SOFT) - far) / ROOF_SOFT));
      const o = j * map.width + i;
      if (v > maskGoal[o]) maskGoal[o] = v;
    }
  }

  function updateMask(frame: Frame | null, dt: number): void {
    maskGoal.fill(0);
    const hideout = hideoutRoof, shop = shopRoof;
    let openHideout = false, openShop = false;
    if (frame) {
      const mission = frame.state.mission;
      if (!mission) openHideout = true;
      else {
        // En ville, seules l'équipe et la souris ouvrent un toit.
        openShop = mission.kind === 'braquage' && !mission.sortie;
        for (const notes of [deaths, lastBlast]) for (const id of notes.keys()) if (!unitById(frame.state, id)) notes.delete(id);
        for (const u of mission.units) {
          if (!u.visible || u.life === 'parti') continue;
          const p = shown(u, frame.alpha);
          if (u.life === 'mort') {
            if (!deaths.has(u.id)) deaths.set(u.id, animClock);
            const loot = mission.containers.some((c) => c.kind === 'corps' && c.unitId === u.id && !c.opened);
            const close = loot && mission.units.some((o) => o.faction === 'equipe' && o.life === 'actif' && distance(o.pos, u.pos) < BODY_REACH);
            if (!close && animClock - deaths.get(u.id)! > DEATH_OPEN) continue;
            if (!mission.sortie) {
              openHideout ||= inRect(p, hideout.rect);
              openShop ||= inRect(p, shop.rect);
            }
          } else deaths.delete(u.id);
          reveal(p.x, p.z, u.faction === 'equipe' ? 5.5 : 3.2);
          if (u.faction !== 'equipe' || (mission.sortie && u.life === 'mort')) continue;
          openHideout ||= inRect(p, hideout.rect);
          openShop ||= inRect(p, shop.rect);
        }
        if (!iso.touring) reveal(iso.target.x, iso.target.z, 6.5);
        const h = frame.view.hoveredCell;
        if (h) {
          reveal(h.cx + 0.5, h.cz + 0.5, 3.4);
          openHideout ||= inRect(cellCenter(h), hideout.rect);
          openShop ||= inRect(cellCenter(h), shop.rect);
        }
      }
    }
    moveRoof(hideoutRoof, openHideout, dt);
    moveRoof(shopRoof, openShop, dt);
    // Sans cela, des morceaux de toit flottent entre deux ouvertures.
    closeGaps();
    const k = 1 - Math.exp(-dt * 7);
    for (let i = 0; i < mask.length; i++) {
      mask[i] += (maskGoal[i] - mask[i]) * k;
      maskData[i * 4] = mask[i] * 255;
    }
    maskTexture.needsUpdate = true;
  }

  // --- Marqueurs ----------------------------------------------------------------------

  function kindAt(frame: Frame, x: number, z: number): CellKind {
    if (x < 0 || z < 0 || x >= map.width || z >= map.depth) return 'libre';
    const p = { x: x + 0.5, z: z + 0.5 };
    const mission = frame.state.mission;
    for (const prop of mission?.props ?? []) if (inRect(p, prop.rect)) return prop.kind;
    for (const c of mission?.containers ?? []) if (c.kind !== 'corps' && c.cell.cx === x && c.cell.cz === z) return 'basse';
    return map.cells[z * map.width + x];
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

  function drawMarks(frame: Frame): void {
    const { state, view, alpha } = frame;
    const mission = state.mission;
    if (!mission) return;
    const pulse = 0.5 + 0.5 * Math.sin(U.uTime.value * 4);
    if (mission.stage !== 'terminee') {
      // En ville, la zone de retour couvre toute la planque : seul le devant de la porte se dessine.
      const e = mission.sortie ? map.hideout.entrance : mission.exitZone, c = rectCenter(e);
      const leaving = mission.stage === 'fuite';
      marks.add(SHAPE.zone, c.x, 0.065, c.z, e.w, e.d, 0, [0.2, 1, 0.55], leaving ? 0.75 + 0.25 * pulse : 0.36);
      if (mission.captureZone) {
        const z = rectCenter(mission.captureZone);
        marks.add(SHAPE.zone, z.x, 0.065, z.z, mission.captureZone.w, mission.captureZone.d, 0, GOLD, 0.6);
      } else if (mission.kind === 'sortie') {
        const team = mission.units.filter((u) => u.faction === 'equipe' && u.life === 'actif');
        for (const id of STREET_IDS) {
          if (state.streets[id].owner !== 'gang') continue;
          const r = map.streets[id].captureZone, z = rectCenter(r);
          const d = Math.min(...team.map((u) => distance(shown(u, alpha), z)));
          const near = Math.min(1, (MISSIONS.sortie.actionRange - d) / (MISSIONS.sortie.actionRange - ZONE_NEAR));
          if (near > 0) marks.add(SHAPE.zone, z.x, 0.065, z.z, r.w, r.d, 0, GOLD, 0.26 * near);
        }
      }
    }
    for (const c of mission.containers) {
      if (c.opened || c.progress <= 0) continue;
      const body = c.kind === 'corps' ? unitById(state, c.unitId) : null;
      const p = body ? body.pos : cellCenter(c.cell);
      marks.add(SHAPE.arc, p.x, 0.08, p.z, 1.7, 1.7, 0, GOLD, 1, c.progress);
    }
    const armed = view.selectedUnitIds.length > 0;
    for (const u of mission.units) {
      if (!u.visible || u.life === 'parti' || u.carriedBy !== null) continue;
      const p = shown(u, alpha);
      const c = RING[u.faction];
      const selected = view.selectedUnitIds.includes(u.id), hovered = view.hoveredUnitId === u.id;
      if (u.life === 'mort') continue;
      marks.add(SHAPE.shadow, p.x, 0.05, p.z, 1.25, 1.25, 0, [0, 0, 0.01], 0.6);
      if (u.life === 'a_terre') {
        if (u.faction === 'equipe') {
          marks.add(SHAPE.ring, p.x, 0.08, p.z, 2 + pulse * 0.25, 2 + pulse * 0.25, 0, u.stabilized ? TEAM : [1, 0.1, 0.08], 0.95, 0.1);
          if (u.downTimeLeft !== null) marks.add(SHAPE.arc, p.x, 0.085, p.z, 1.6, 1.6, 0, [1, 0.25, 0.15], 1, Math.min(1, u.downTimeLeft / 60));
        }
        continue;
      }
      if (u.faction === 'civil' && !hovered) continue;
      const w = selected ? 1.3 : 1.02;
      marks.add(SHAPE.ring, p.x, 0.075, p.z, w, w, 0, c, selected ? 1 : hovered ? 0.95 : 0.6, selected ? 0.42 : 0.2);
      marks.add(SHAPE.wedge, p.x + Math.sin(p.heading) * 0.78, 0.076, p.z + Math.cos(p.heading) * 0.78, 0.34, 0.3, p.heading, c, selected ? 1 : 0.65);
      if (hovered) marks.add(SHAPE.ring, p.x, 0.074, p.z, w + 0.35, w + 0.35, 0, [1, 1, 1], 0.7);
      if (u.actionTotal > 0 && u.actionLeft > 0 && ['recharge', 'soigne', 'fouille'].includes(u.action)) {
        marks.add(SHAPE.arc, p.x, 0.08, p.z, w + 0.3, w + 0.3, 0, [0.9, 0.95, 1], 0.9, 1 - u.actionLeft / u.actionTotal);
      }
      if (u.faction !== 'equipe') continue;
      const strength = selected ? 0.95 : 0.35;
      let from: Vec2 = p;
      for (const q of u.path) { marks.path(from.x, from.z, q.x, q.z, selected ? 0.17 : 0.11, TEAM, strength); from = q; }
      if (u.path.length) marks.add(SHAPE.target, from.x, 0.08, from.z, selected ? 0.95 : 0.7, selected ? 0.95 : 0.7, 0, TEAM, strength);
      const o = u.order;
      if (o && selected) {
        if (o.type === 'tirer') {
          const t = unitById(state, o.targetId);
          if (t?.visible) {
            const q = shown(t, alpha);
            marks.path(p.x, p.z, q.x, q.z, 0.09, [1, 0.2, 0.12], 0.75);
            marks.add(SHAPE.target, q.x, 0.085, q.z, 1.5, 1.5, 0, [1, 0.2, 0.12], 0.95);
          }
        } else if (o.type === 'supprimer') marks.add(SHAPE.area, o.at.x, 0.07, o.at.z, 3, 3, 0, [1, 0.45, 0.12], 0.8);
        else if (o.type === 'lancer') marks.add(SHAPE.area, o.at.x, 0.07, o.at.z, GEAR.accessories.molotov.radius * 2, GEAR.accessories.molotov.radius * 2, 0, [1, 0.3, 0.05], 0.9);
      }
    }
    const h = view.hoveredCell;
    if (h && (armed || view.pendingOrder)) {
      const x = h.cx + 0.5, z = h.cz + 0.5;
      const free = kindAt(frame, h.cx, h.cz) === 'libre';
      const order = view.pendingOrder;
      if (order === 'lancer') marks.add(SHAPE.area, x, 0.07, z, GEAR.accessories.molotov.radius * 2, GEAR.accessories.molotov.radius * 2, 0, [1, 0.35, 0.06], 1);
      else if (order === 'supprimer') marks.add(SHAPE.area, x, 0.07, z, 3, 3, 0, [1, 0.55, 0.15], 1);
      else {
        marks.add(SHAPE.cell, x, 0.07, z, 1, 1, 0, free ? [0.8, 0.95, 1] : [1, 0.2, 0.15], 0.85);
        if (free) coverMarks(frame, h);
      }
    }
  }

  // --- Événements -> effets ---------------------------------------------------------------

  const a3 = new Vector3(), b3 = new Vector3(), d3 = new Vector3(), side = new Vector3();
  function react(frame: Frame, event: GameEvent): void {
    const { state, settings } = frame;
    const shake = (amount: number, at: Vec2) => {
      if (settings.screenShake) iso.shake(amount / (1 + distance(at, iso.target) * 0.05));
    };
    const seen = (id: EntityId) => unitById(state, id)?.visible ?? true;
    switch (event.type) {
      case 'shot': {
        d3.set(event.aim.x - event.from.x, 0, event.aim.z - event.from.z);
        if (d3.lengthSq() < 1e-6) d3.set(0, 0, 1);
        d3.normalize();
        const shotgun = event.weapon === 'fusil_pompe';
        if (!people?.weaponPoint(event.shooterId, event.weapon, 'muzzle', a3) || Math.hypot(a3.x - event.from.x, a3.z - event.from.z) > 1.8) {
          a3.set(event.from.x + d3.x * 0.7, 1.35, event.from.z + d3.z * 0.7);
        }
        fx.muzzle(a3, d3, shotgun);
        if (event.weapon !== 'pistolet') people?.recoil(event.shooterId, shotgun ? 1 : 0.4);
        for (const hit of event.impacts) {
          const target = unitById(state, hit.unitId);
          const y = hit.surface === 'corps' ? (target?.crouched ? 0.75 : 1.2) : hit.surface === 'sol' ? 0.04 : hit.surface === 'couverture' ? 0.75 : hit.surface === 'mur' ? 1.35 : 1.25;
          b3.set(hit.to.x, y, hit.to.z);
          fx.tracer(a3, b3);
          if (hit.surface === 'corps') {
            fx.blood(b3.x, b3.y, b3.z, d3.x, d3.z, shotgun ? 4 : 8);
            if (hit.unitId !== null) lastBlast.set(hit.unitId, { dx: d3.x, dz: d3.z, at: U.uTime.value, shotgun });
          } else if (hit.surface !== 'rien') {
            fx.sparks(b3.x, b3.y, b3.z, d3.x, d3.z, shotgun ? 3 : 7);
            fx.dust(b3.x, b3.y, b3.z, shotgun ? 1 : 3);
          }
        }
        if (people?.weaponPoint(event.shooterId, event.weapon, 'ejection', a3)) fx.casing(a3, side.set(-d3.z, 0, d3.x));
        shake(shotgun ? 0.36 : 0.17, event.from);
        break;
      }
      case 'melee':
        if (event.hit) {
          const l = Math.max(0.01, distance(event.pos, event.targetPos));
          const dx = (event.targetPos.x - event.pos.x) / l, dz = (event.targetPos.z - event.pos.z) / l;
          fx.blood(event.targetPos.x, 1.3, event.targetPos.z, dx, dz, 4);
          fx.dust(event.targetPos.x, 1.2, event.targetPos.z, 2);
          lastBlast.set(event.targetId, { dx, dz, at: U.uTime.value, shotgun: false });
          shake(0.24, event.pos);
          hitStop = Math.max(hitStop, 0.04);
        }
        break;
      case 'unit_hit': {
        const u = unitById(state, event.unitId);
        people?.hit(event.unitId, !!u && distance(u.pos, u.prevPos) > 0.02);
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
      case 'prop_added':
        fx.dust(event.pos.x, 0.3, event.pos.z, 8);
        break;
    }
  }

  function flying(dt: number): void {
    thrown = thrown.filter((o) => (o.t += dt) < o.time);
    thrown.forEach((o, i) => {
      if (!lib) return;
      let mesh = bottles[i];
      if (!mesh) {
        const merger = new Merger(lib);
        merger.add({ asset: 'molotov', x: 0, z: 0, rotY: 0 });
        propMaterial ??= patchMaterial(new MeshLambertMaterial({ map: lib.palette }), 'prop');
        mesh = new Mesh(Merger.geometry(merger.palette)!, propMaterial);
        scene.add(mesh);
        bottles.push(mesh);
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
    bottles.forEach((m, i) => { m.visible = i < thrown.length; });
  }

  // --- Personnages ---------------------------------------------------------------------------

  function updatePeople(frame: Frame | null, dt: number, realDt: number): void {
    if (!people) return;
    people.begin();
    residents = [];
    const mission = frame?.state.mission;
    if (frame && mission) {
      for (const u of mission.units) {
        if (u.life === 'parti') continue;
        const p = shown(u, frame.alpha);
        const down = u.life !== 'actif';
        people.set({
          id: u.id, model: u.model, faction: u.faction, x: p.x, z: p.z, heading: p.heading,
          clip: clipFor(u, p.speed > 0.15), speed: p.speed, weapon: down ? 'poings' : u.weapon.id, visible: u.visible,
          carriedBy: u.carriedBy, down, duration: u.action === 'recharge' ? u.actionTotal : 0,
          emphasis: frame.view.selectedUnitIds.includes(u.id) || frame.view.hoveredUnitId === u.id ? 1 : 0,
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
          clip: r.clip !== 'arme' ? r.clip : held === 'batte' ? 'Idle_Sword' : held === 'poings' ? 'Idle_Neutral' : 'Idle_Gun', speed: 0, weapon: held, visible: true, carriedBy: null, down: false, duration: 0, emphasis: 0,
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

  function updateMoon(): void {
    const reach = Math.min(CITY_ZOOM_MAX, iso.view * Math.max(1, iso.aspect) * 0.62);
    const cam = moon.shadow.camera;
    if (Math.abs(cam.right - reach) > 0.5) {
      cam.left = -reach; cam.right = reach; cam.top = reach; cam.bottom = -reach; cam.near = 1; cam.far = 150;
      cam.updateProjectionMatrix();
    }
    // Calé sur la grille de l'ombre pour éviter le scintillement en déplacement.
    const texel = (reach * 2) / 1024;
    const x = Math.round(iso.target.x / texel) * texel, z = Math.round(iso.target.z / texel) * texel;
    moon.target.position.set(x, 0, z);
    moon.position.set(x - 34, 62, z + 26);
  }

  function drawMirror(): void {
    const cam = iso.camera;
    mirrorCamera.copy(cam, false);
    mirrorCamera.layers.set(REFLECT_LAYER);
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
      lib = await loadLibrary(onProgress);
      city = new City(map, lib, ground);
      city.update(null);
      weather = new Weather(map);
      weather.setHalos(city.halos);
      cityVersion = city.version;
      people = new Characters(lib);
      scene.add(city.group, weather.group, people.group);
      iso.focus(MENU_SPOT, true);
      iso.setView(40);
      iso.update(1);
      onProgress(1);
    },

    render(frame, realDt) {
      const start = performance.now();
      if (!lib || !city || !weather) { gl.setRenderTarget(null); gl.clear(); return; }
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
        if (mission) startMissionView(mission, fromHideout);
        fx.clear();
        thrown = [];
        lastBlast.clear();
        deaths.clear();
      }
      missionId = mission?.id ?? null;
      if (!frame) iso.drift(Math.sin(U.uTime.value * 0.05) * realDt * 0.7, Math.cos(U.uTime.value * 0.037) * realDt * 0.35);

      U.uTime.value = (U.uTime.value + realDt) % 3600;
      const paused = frame?.state.time.paused ?? false;
      hitStop = Math.max(0, hitStop - realDt);
      const dt = paused ? 0 : hitStop > 0 ? realDt * 0.08 : realDt;

      updateWatch(frame, realDt);
      animClock += dt;
      iso.update(realDt);
      U.uPx.value = iso.view / Math.max(1, post.target.height);
      city.update(frame?.state ?? null);
      if (city.version !== cityVersion) { cityVersion = city.version; weather.setHalos(city.halos); }
      updateDynamic(frame, realDt);
      updateMask(frame, realDt);

      marks.begin();
      updatePeople(frame, dt, realDt);
      if (frame) {
        for (const e of frame.events) react(frame, e);
        for (const f of mission?.fires ?? []) if (!paused) fx.fire(f.pos.x, f.pos.z, f.radius, Math.min(1, f.timeLeft / 1.5), dt);
        else fx.fire(f.pos.x, f.pos.z, f.radius, 1, 0);
      }
      flying(dt);
      updateBeacons();
      fx.update(dt, marks, iso.target);
      if (frame) drawMarks(frame);
      marks.end();
      updateMoon();

      gl.info.reset();
      weather.update(iso.target, iso.view, iso.aspect, iso.right, iso.up, iso.dir, high);
      ground.uMirrorOn.value = high ? 1 : 0;
      if (high) drawMirror();
      weather.setBasis(iso.right, iso.up, iso.dir);
      fx.uRight.value.copy(iso.right); fx.uUp.value.copy(iso.up); fx.uView.value.copy(iso.dir);
      gl.setRenderTarget(post.target);
      gl.render(scene, iso.camera);
      post.present(gl, high);
      stats = { calls: gl.info.render.calls, triangles: gl.info.render.triangles, ms: performance.now() - start, scale, lights: 6 };
    },

    resize(width, height, pixelRatio) {
      size = { w: Math.max(1, width), h: Math.max(1, height), ratio: pixelRatio };
      applySize();
    },
    pick(clientX, clientY) {
      const n = toNdc(clientX, clientY);
      const g = iso.ground(n.x, n.z);
      const inside = g.x >= 0 && g.z >= 0 && g.x < map.width && g.z < map.depth;
      let unitId: EntityId | null = null, containerId: EntityId | null = null;
      const mission = last?.state.mission;
      if (mission && last) {
        const perMetre = canvas.getBoundingClientRect().height / iso.view;
        let best = Math.max(13, perMetre * 0.42);
        for (const u of mission.units) {
          if (!u.visible || u.life === 'parti' || u.life === 'mort') continue;
          const p = shown(u, last.alpha);
          const d = capsuleDistance(clientX, clientY, p.x, p.z, u.life === 'a_terre' ? 0.3 : u.crouched ? 1.1 : 1.75);
          if (d < best) { best = d; unitId = u.id; }
        }
        best = Math.max(14, perMetre * 0.55);
        for (const c of mission.containers) {
          if (c.opened) continue;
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
      return { unitId, containerId, ground: inside ? g : null };
    },
    pickBox(x, y, w, h) {
      const mission = last?.state.mission;
      if (!mission || !last) return [];
      const x0 = Math.min(x, x + w), x1 = Math.max(x, x + w), y0 = Math.min(y, y + h), y1 = Math.max(y, y + h);
      return mission.units.filter((u) => {
        if (u.faction !== 'equipe' || u.life !== 'actif') return false;
        const p = shown(u, last!.alpha);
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
    panCamera(dx, dy) { watch = 'libre'; iso.pan(dx, dy); },
    focusOn(pos) {
      // Un homme : la vue l'accompagne. Un lieu : elle y reste jusqu'au prochain `focusOn` sur un homme.
      const man = last?.state.mission?.units
        .filter((u) => u.faction === 'equipe' && u.life !== 'mort' && u.life !== 'parti' && distance(u.pos, pos) < FOCUS_REACH)
        .sort((a, b) => distance(a.pos, pos) - distance(b.pos, pos))[0];
      watch = man ? 'suivi' : 'libre';
      watchId = man?.id ?? null;
      iso.focus(pos);
    },
    cameraTarget: () => ({ x: iso.target.x, z: iso.target.z }),
    stats: () => stats,
    dispose() {
      city?.dispose();
      weather?.dispose();
      people?.dispose();
      fx.dispose();
      marks.dispose();
      post.dispose();
      lib?.dispose();
      for (const m of [...dynamic.children, ...bottles] as Mesh[]) m.geometry.dispose();
      propMaterial?.dispose();
      propNeon?.dispose();
      maskTexture.dispose();
      U.uNoise.value.dispose();
      moon.shadow.dispose();
      gl.dispose();
    },
  };
}
