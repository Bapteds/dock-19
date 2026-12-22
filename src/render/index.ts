/** Propriétaire : dev-rendu. Assemble la ville, les personnages, les effets et l'image finale. */
import {
  DataTexture, DirectionalLight, Group, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  OrthographicCamera, PCFShadowMap, RGBAFormat, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three';
import type { Frame, Renderer } from '../app/api';
import { cellCenter, distance, inRect, itemById, rectCenter, unitById } from '../core/query';
import type { Cell, CellKind, CellRect, EntityId, GameEvent, LootContainer, MapDef, Unit, Vec2 } from '../core/types';
import { getMap } from '../core/world';
import { GEAR, HIDEOUT, WEAPONS } from '../data';
import { loadLibrary, type Library } from './assets';
import { IsoCamera } from './camera';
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
  const maskTexture = new DataTexture(maskData, map.width, map.depth, RGBAFormat);
  maskTexture.magFilter = maskTexture.minFilter = LinearFilter;
  map.ground.forEach((g, i) => { maskData[i * 4 + 1] = g === 'interieur' ? 255 : 0; });
  U.uReveal.value = maskTexture;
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
  const lastBlast = new Map<EntityId, { dx: number; dz: number; at: number; shotgun: boolean }>();

  function applySize(): void {
    const cap = quality === 'haute' ? 1.4 : 1;
    const ratio = Math.min(size.ratio, cap) * scale;
    gl.setPixelRatio(ratio);
    gl.setSize(size.w, size.h, false);
    post.resize(Math.max(1, Math.floor(size.w * ratio)), Math.max(1, Math.floor(size.h * ratio)));
    iso.resize(size.w, size.h);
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

  function updateDynamic(frame: Frame | null, dt: number): void {
    if (!lib) return;
    const boxes = frame?.state.mission?.containers ?? [];
    if (!boxes.length) openness.clear();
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
      maskGoal[o] = Math.max(maskGoal[o], Math.min(1, (radius - d) / 2 + 0.5));
    }
  }
  function revealRect(r: CellRect): void {
    for (let j = r.cz; j < r.cz + r.d; j++) for (let i = r.cx; i < r.cx + r.w; i++) maskGoal[j * map.width + i] = 1;
  }

  function updateMask(frame: Frame | null, dt: number): void {
    maskGoal.fill(0);
    const roofs = new Map<string, boolean>();
    const hideout = map.buildings.find((b) => b.id === map.hideout.buildingId)!;
    const shop = map.buildings.find((b) => b.id === map.heist.buildingId)!;
    let openHideout = false, openShop = false;
    if (frame) {
      const mission = frame.state.mission;
      if (!mission) openHideout = true;
      else {
        openShop = mission.kind === 'braquage';
        for (const u of mission.units) {
          if (!u.visible || u.life === 'parti' || u.life === 'mort') continue;
          const p = shown(u, frame.alpha);
          reveal(p.x, p.z, u.faction === 'equipe' ? 5.5 : 3.2);
          if (u.faction !== 'equipe') continue;
          openHideout ||= inRect(p, hideout.rect);
          openShop ||= inRect(p, shop.rect);
        }
        reveal(iso.target.x, iso.target.z, 6.5);
        const h = frame.view.hoveredCell;
        if (h) {
          reveal(h.cx + 0.5, h.cz + 0.5, 3.4);
          openHideout ||= inRect(cellCenter(h), hideout.rect);
          openShop ||= inRect(cellCenter(h), shop.rect);
        }
      }
    }
    if (openHideout) revealRect(hideout.rect);
    if (openShop) revealRect(shop.rect);
    roofs.set(hideout.id, openHideout);
    roofs.set(shop.id, openShop);
    // Comble les petits trous entre deux zones, sinon des morceaux de toit flottent.
    const W = map.width;
    for (const step of [1, W]) for (let i = step * 3; i < maskGoal.length - step * 3; i++) {
      if (maskGoal[i] > 0.5) continue;
      const before = Math.max(maskGoal[i - step], maskGoal[i - step * 2], maskGoal[i - step * 3]);
      const after = Math.max(maskGoal[i + step], maskGoal[i + step * 2], maskGoal[i + step * 3]);
      if (before > 0.6 && after > 0.6) maskGoal[i] = 0.61;
    }
    const k = 1 - Math.exp(-dt * 7);
    for (let i = 0; i < mask.length; i++) {
      mask[i] += (maskGoal[i] - mask[i]) * k;
      maskData[i * 4] = mask[i] * 255;
    }
    maskTexture.needsUpdate = true;
    if (city) for (const [id, open] of roofs) {
      const fade = city.roofFade[id];
      if (fade) fade.value += ((open ? 0 : 1) - fade.value) * k;
      if (fade && open && fade.value < 0.02) fade.value = 0;
      if (fade && !open && fade.value > 0.98) fade.value = 1;
    }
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
      const e = mission.exitZone, c = rectCenter(e);
      const leaving = mission.stage === 'fuite';
      marks.add(SHAPE.zone, c.x, 0.065, c.z, e.w, e.d, 0, [0.2, 1, 0.55], leaving ? 0.75 + 0.25 * pulse : 0.36);
      if (mission.captureZone) {
        const z = rectCenter(mission.captureZone);
        marks.add(SHAPE.zone, z.x, 0.065, z.z, mission.captureZone.w, mission.captureZone.d, 0, GOLD, 0.6);
      }
    }
    for (const c of mission.containers) {
      if (c.opened) continue;
      const body = c.kind === 'corps' ? unitById(state, c.unitId) : null;
      const p = body ? body.pos : cellCenter(c.cell);
      const y = c.kind === 'caisse_enregistreuse' ? 2.1 : c.kind === 'coffre_fort' ? 1.6 : 1.25;
      marks.add(SHAPE.diamond, p.x, y + pulse * 0.12, p.z, 0.36, 0.46, 0, GOLD, 0.95);
      if (c.progress > 0) marks.add(SHAPE.arc, p.x, 0.08, p.z, 1.7, 1.7, 0, GOLD, 1, c.progress);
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
    if (frame?.state.mission) {
      for (const u of frame.state.mission.units) {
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
    } else if (frame) {
      const spots = map.hideout.idleSpots;
      frame.state.men.slice(0, 12).forEach((man, i) => {
        const spot = spots[i % spots.length];
        const extra = Math.floor(i / spots.length) * 1.1;
        const weapon = itemById(frame.state, man.equipment.arme)?.base;
        const held = weapon && weapon in WEAPONS ? weapon as keyof typeof WEAPONS : 'poings';
        people!.set({
          id: man.id, model: man.model, faction: 'equipe', x: spot.pos.x + extra, z: spot.pos.z, heading: spot.heading,
          clip: ['Idle_Neutral', held === 'batte' ? 'Idle_Sword' : 'Idle_Gun', 'Idle'][i % 3], speed: 0, weapon: held, visible: true, carriedBy: null, down: false, duration: 0, emphasis: 0,
        });
        marks.add(SHAPE.shadow, spot.pos.x + extra, 0.05, spot.pos.z, 1.25, 1.25, 0, [0, 0, 0.01], 0.55);
        marks.add(SHAPE.ring, spot.pos.x + extra, 0.07, spot.pos.z, 1, 1, 0, TEAM, 0.45, 0.15);
      });
    }
    people.end(dt, realDt, iso.target, iso.view * Math.max(1, iso.aspect) * 0.62 + 3);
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
    const reach = Math.min(48, iso.view * Math.max(1, iso.aspect) * 0.62);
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
    const a = toPage(x, 0.1, z), b = toPage(x, h, z);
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
      if (nextPhase !== phase) {
        if (nextPhase === 'planque') { iso.focus({ x: 9, z: 8.5 }, phase === '' || phase === 'menu'); iso.setView(23); fx.clear(); }
        if (nextPhase === 'menu') { iso.focus(MENU_SPOT); iso.setView(40); fx.clear(); }
        phase = nextPhase;
      }
      const mission = frame?.state.mission ?? null;
      if (mission && mission.id !== missionId) {
        const team = mission.units.filter((u) => u.faction === 'equipe');
        const c = team.length
          ? { x: team.reduce((s, u) => s + u.pos.x, 0) / team.length, z: team.reduce((s, u) => s + u.pos.z, 0) / team.length }
          : rectCenter(mission.area);
        iso.focus({ x: c.x + 5, z: c.z }, true);
        iso.setView(24);
        fx.clear();
        thrown = [];
        lastBlast.clear();
      }
      missionId = mission?.id ?? null;
      if (!frame) iso.drift(Math.sin(U.uTime.value * 0.05) * realDt * 0.7, Math.cos(U.uTime.value * 0.037) * realDt * 0.35);

      U.uTime.value = (U.uTime.value + realDt) % 3600;
      const paused = frame?.state.time.paused ?? false;
      hitStop = Math.max(0, hitStop - realDt);
      const dt = paused ? 0 : hitStop > 0 ? realDt * 0.08 : realDt;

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
      const p = new Vector3(pos.x, height, pos.z).project(iso.camera);
      if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return null;
      const s = toPage(pos.x, height, pos.z);
      return { x: s.x, y: s.z };
    },
    rotateCamera: (direction) => iso.rotate(direction),
    zoomCamera: (delta) => iso.zoom(delta),
    panCamera: (dx, dy) => iso.pan(dx, dy),
    focusOn: (pos) => iso.focus(pos),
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
