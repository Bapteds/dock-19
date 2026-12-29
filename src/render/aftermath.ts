/**
 * Les suites d'un crime dans la rue : traces, ruban, corps couvert, brancard, indices, scellé, fleurs. Lecture seule.
 * Tous les objets sont un seul maillage par lots, rempli seulement quand la scène change ; taches et impacts passent par `marks.ts`.
 * Les modèles sont demandés à la première affaire. Rien n'est montré qui ne se voie de la rue.
 */
import { BatchedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3, type BufferGeometry } from 'three';
import { isTaped, signsOf } from '../core/crime';
import { cellAt, cellCenter, distance, inMap, isUpstairs, rectCenter, tilt, untilt } from '../core/query';
import type { CellKind, AssetId, CellRect, EmergencyCall, EntityId, GameState, MapDef, Trace, Vec2 } from '../core/types';
import { PLAYER_ID } from '../core/types';
import { apart, homeById, isHouse, ontoMap, towerById } from '../core/world';
import { ASSETS, CRIME } from '../data';
import type { Library } from './assets';
import { Merger } from './city';
import type { Fx } from './fx';
import { SHAPE, type Marks, type Rgb } from './marks';
import { patchMaterial, REFLECT_LAYER, U } from './shared';
import type { Skyline } from './skyline';
import { crosses, tapeAround, within, type Block, type TapeLine } from './tape';

/** Au-delà du bord de l'image, rien n'est posé. La vue avance de `STEP` mètres avant qu'on ne refasse le tri. */
const REACH = 52, STEP = 12;
const MAX_ITEMS = 320;
/** Ruban : longueur du modèle. Le personnage écarte le piquet qu'il touche. */
const TAPE = 2, ELBOW = 0.6;
/** Un corps à cette distance des secours est couvert ; il passe sur le brancard dans les dernières secondes. */
const COVER_REACH = 7, LOADED = 14;
const PROPS = [
  'ruban_police', 'piquet_ruban', 'brancard', 'corps_couvert', 'fleurs', 'scelle_porte', 'repere_indice', 'mallette_technique', 'douille', 'verre_brise', 'boite_lettres', 'avis_recherche',
] as const satisfies readonly AssetId[];
const PEOPLE = ['secouriste_1', 'pompier_1', 'technicien_1', 'inspecteur_1'];
const BLOOD: Rgb = [0.16, 0.008, 0.012], SOOT: Rgb = [0.012, 0.011, 0.012], HOLE: Rgb = [0.006, 0.007, 0.010];
/** Modèle, ou modèle suivi de `+` : variante. */
type Key = string;
const UP = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);

/** Tirage fixe d'un identifiant : une trace ne bouge pas d'une image à l'autre. */
const roll = (id: number, k: number) => { const s = Math.sin(id * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s); };
const place = (x: number, y: number, z: number, turn: number, sx = 1, size = 1) =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, turn), new Vector3(sx * size, size, size));

interface Wall { x: number; z: number; turn: number }

/** Ce qui est ouvert à l'image : `Home`. `level` : étage montré, comme `Vec2.level`, 0 dans une maison. */
type Inside = { level: number; holds(id: string): boolean } | null;

export class Aftermath {
  /** Corps et unités remplacés par une forme couverte. */
  readonly covered = new Set<EntityId>();
  mesh: BatchedMesh | null = null;
  private ids = new Map<Key, number>();
  private slots: number[] = [];
  private used = 0;
  private key = '';
  private material: MeshLambertMaterial;
  private candles: Vec2[] = [];
  /** Tracé de chaque ruban, fait une fois à l'arrivée de la police. */
  private tapes = new Map<string, TapeLine>();

  /** `added` : le maillage n'entre dans la scène qu'à la première affaire. */
  constructor(private map: MapDef, private lib: Library, private skyline: Skyline, private added: (mesh: BatchedMesh) => void) {
    this.material = patchMaterial(new MeshLambertMaterial({ map: lib.palette }), 'prop');
    // Un mur lu sur la forme de secours n'est pas au bon endroit : tout se relit quand le vrai modèle arrive.
    lib.onArrive(() => { this.walls.clear(); this.key = ''; });
  }

  clear(): void {
    this.covered.clear();
    this.candles = [];
    this.tapes.clear();
    this.key = '';
    this.empty(0);
  }
  private empty(from: number): void {
    for (let i = from; i < this.used; i++) this.mesh?.setVisibleAt(this.slots[i], false);
    this.used = from;
    if (this.mesh) this.mesh.visible = from > 0;
  }

  private ready(): boolean {
    if (this.mesh) return true;
    this.lib.fetch(PROPS);
    this.lib.fetch(PEOPLE);
    if (!this.lib.ready(PROPS)) return false;
    const shapes = new Map<Key, BufferGeometry>();
    const learn = (key: Key, asset: AssetId, without?: string) => {
      const m = new Merger(this.lib);
      m.add({ asset, x: 0, z: 0, rotY: 0, without });
      const g = Merger.geometry(m.palette);
      if (g) shapes.set(key, g);
    };
    for (const id of PROPS) learn(id, id);
    learn('porte_interieure', 'porte_interieure');
    let v = 0, n = 0;
    for (const g of shapes.values()) { v += g.attributes.position.count; n += g.index!.count; }
    const mesh = this.mesh = new BatchedMesh(MAX_ITEMS, v, n, this.material);
    for (const [key, g] of shapes) { this.ids.set(key, mesh.addGeometry(g)); g.dispose(); }
    for (let i = 0; i < MAX_ITEMS; i++) { this.slots.push(mesh.addInstance(0)); mesh.setVisibleAt(this.slots[i], false); }
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = mesh.perObjectFrustumCulled = mesh.sortObjects = false;
    mesh.layers.enable(REFLECT_LAYER);
    mesh.visible = false;
    this.added(mesh);
    return true;
  }
  private put(key: Key, m: Matrix4): void {
    const id = this.ids.get(key), slot = this.slots[this.used];
    if (id === undefined || slot === undefined) return;
    this.mesh!.setGeometryIdAt(slot, id);
    this.mesh!.setMatrixAt(slot, m);
    this.mesh!.setVisibleAt(slot, true);
    this.used++;
  }

  /** `inside` : maison ouverte à l'image, seule à montrer ce qui est entre ses murs. */
  update(state: GameState, focus: Vec2, inside: Inside): void {
    this.inside = inside;
    const { crime, time: { now } } = state;
    if (!crime.traces.length && !crime.calls.length && !crime.cases.length) { if (this.key) this.clear(); this.light(focus, []); return; }
    const signs = signsOf(state);
    this.light(focus, signs);
    if (!this.ready()) return;
    const near = (p: Vec2) => Math.abs(p.x - focus.x) < REACH + STEP && Math.abs(p.z - focus.z) < REACH + STEP;
    const traces = crime.traces.filter((t) => near(t.pos) && this.open(t, inside)), calls = crime.calls.filter((c) => c.status === 'sur_place' && near(c.pos) && this.level(c.pos));
    const cases = crime.cases.filter((c) => near(c.pos) && (this.shows(c) || c.discovery.missing) && (c.aftermath.sealedUntil > now || c.aftermath.flowersUntil > now || c.discovery.missing));
    const mail = signs.filter((s) => s.sign === 'courrier' && near(s.pos));
    const lying = this.lying(state, calls, inside);
    this.covered.clear();
    for (const b of lying) for (const id of b.ids) this.covered.add(id);

    const tapes = this.tapesOf(state, calls);
    const key = [
      tapes.map((t) => `${t.posts.map(Number).join('')}${t.pieces.map(Number).join('')}`).join(),
      Math.round(focus.x / STEP), Math.round(focus.z / STEP), traces.map((t) => t.id).join(), calls.map((c) => `${c.id}${c.leavesAt - now < LOADED ? 'x' : ''}`).join(),
      cases.map((c) => `${c.id}${c.aftermath.sealedUntil > now}${c.aftermath.flowersUntil > now}${c.discovery.missing}`).join(), mail.map((s) => s.buildingId).join(),
      inside?.level ?? '',
      lying.map((b) => `${b.ids[0]}:${b.pos.x.toFixed(1)}:${b.pos.z.toFixed(1)}${b.call.leavesAt - now < LOADED ? 'x' : ''}`).join(),
    ].join('|');
    if (key === this.key) return;
    this.key = key;
    this.empty(0);
    this.candles = [];
    // Les scènes gardées d'abord : si la place manque, ce sont les douilles qui sautent.
    for (const t of tapes) this.tape(t);
    for (const c of calls) this.scene(c, traces, lying, now);
    for (const { aftermath: a, buildingId, homeId, pos, discovery } of cases) { const here = this.shows({ pos, homeId }); this.door(homeId ?? buildingId, pos, here && a.sealedUntil > now, here && a.flowersUntil > now, discovery.missing); }
    for (const s of mail) this.mailbox(s.buildingId);
    for (const t of traces) this.debris(t);
    this.mesh!.visible = this.used > 0;
  }

  /** Dedans, une trace ne se voit que si la maison est ouverte. */
  private open(t: Trace, inside: Inside): boolean { return this.level(t.pos) && (isUpstairs(t.pos) || t.outside || (t.buildingId !== null && !!inside?.holds(t.buildingId))); }
  /** Maison d'un quartier neuf : sa pièce est sur une nappe, mais sa porte donne sur la rue, comme celles d'avant. */
  private house(id: string | null | undefined): boolean { const home = homeById(this.map, id ?? null); return home !== null && isHouse(home); }
  /** La porte de ce dossier se voit d'ici. */
  private shows({ pos, homeId }: { pos: Vec2; homeId?: string | null }): boolean { return this.level(pos) || this.house(homeId); }
  /** Dans la rue, ou à l'étage montré. */
  private level(p: Vec2): boolean { return !isUpstairs(p) || p.level === this.inside?.level; }
  private inside: Inside = null;

  /** Morts que les secours ont couverts : le corps lui-même et son unité ne se dessinent plus. */
  private lying(state: GameState, calls: readonly EmergencyCall[], inside: Inside): { ids: EntityId[]; pos: Vec2; turn: number; call: EmergencyCall }[] {
    if (!calls.length) return [];
    const out: { ids: EntityId[]; pos: Vec2; turn: number; call: EmergencyCall }[] = [], seen = new Set<EntityId>();
    const at = (p: Vec2, bodyId: EntityId | null) => {
      const file = bodyId === null ? null : state.crime.cases.find((c) => c.bodyId === bodyId);
      const here = calls.filter((c) => (!apart(c.pos, p) && Math.hypot(c.pos.x - p.x, c.pos.z - p.z) < COVER_REACH) || (file && c.caseId === file.id));
      return here.find((c) => c.kind === 'ambulance') ?? here[0];
    };
    for (const b of state.npc.bodies) {
      if (b.vehicleId !== null || b.id === state.player.bodyId || (b.homeId !== null && !inside?.holds(b.homeId))) continue;
      const call = at(b.pos, b.id);
      if (!call) continue;
      if (b.unitId !== null) seen.add(b.unitId);
      out.push({ ids: b.unitId === null ? [b.id] : [b.id, b.unitId], pos: b.pos, turn: (b.id * 2.4) % 6.28, call });
    }
    for (const u of state.mission?.units ?? []) {
      if (u.life !== 'mort' || seen.has(u.id) || u.carriedBy !== null || u.vehicleId !== null || !this.level(u.pos)) continue;
      const call = at(u.pos, null);
      if (call) out.push({ ids: [u.id], pos: u.pos, turn: u.heading, call });
    }
    return out;
  }

  private kindAt(x: number, z: number): CellKind | null {
    const cx = Math.floor(x), cz = Math.floor(z);
    return inMap(this.map, cx, cz) ? cellAt(this.map, cx, cz) : null;
  }
  /** Façade la plus proche d'un point, avec le cap de celui qui la regarde de dos : ce qui y est accroché tourne le dos au mur. */
  private wallNear(p: Vec2, reach: number): Wall | null {
    const known = this.walls.get(`${p.x},${p.z},${reach}`);
    if (known !== undefined) return known;
    let best: { x: number; z: number; turn: number; of: MapDef['buildings'][number] } | null = null, gap = reach;
    for (const of of this.map.buildings) {
      // Bâtiment de biais : tout se cherche comme s'il était droit, `onFront` rend la vraie place.
      const r = of.rect, q = untilt(of, p), test = (x: number, z: number, turn: number) => { const d = Math.hypot(x - q.x, z - q.z); if (d < gap) { gap = d; best = { x, z, turn, of }; } };
      if (q.x < r.cx - reach || q.z < r.cz - reach || q.x > r.cx + r.w + reach || q.z > r.cz + r.d + reach) continue;
      const x = Math.min(r.cx + r.w, Math.max(r.cx, q.x)), z = Math.min(r.cz + r.d, Math.max(r.cz, q.z));
      test(x, r.cz + r.d, 0); test(r.cx + r.w, z, Math.PI / 2); test(x, r.cz, Math.PI); test(r.cx, z, -Math.PI / 2);
    }
    const found = best && this.onFront(best);
    if (this.walls.size > 400) this.walls.clear();
    this.walls.set(`${p.x},${p.z},${reach}`, found);
    return found;
  }
  private walls = new Map<string, Wall | null>();
  /** Un pavillon est en retrait de son terrain : on recule jusqu'au vrai mur du modèle, à hauteur d'yeux. */
  private onFront({ x, z, turn, of }: Wall & { of: MapDef['buildings'][number] }): Wall {
    const c = rectCenter(of.rect), nx = Math.sin(turn), nz = Math.cos(turn), rot = (of.rot * Math.PI) / 2, cos = Math.cos(rot), sin = Math.sin(rot);
    // Repère du modèle : origine au bord du terrain, rayon vers l'intérieur.
    const local = (a: number, b: number) => [a * cos - b * sin, a * sin + b * cos] as const;
    const [ox, oz] = local(x - c.x, z - c.z), [dx, dz] = local(-nx, -nz);
    // Un massif ou un auvent n'est pas un mur : des deux hauteurs, la plus profonde.
    let deep = -1;
    for (const y of [1.35, 1.8]) {
      let back = Infinity;
      for (const part of this.lib.model(of.asset).parts) {
        const v = part.pos, e = part.pivot.elements;
        for (let i = 0; i < part.index.length; i += 3) {
          const [a, b, q] = [part.index[i] * 3, part.index[i + 1] * 3, part.index[i + 2] * 3];
          // Coupe du triangle par le plan horizontal, puis du segment par le rayon.
          const cut: [number, number][] = [];
          for (const [m, n] of [[a, b], [b, q], [q, a]]) {
            const ym = v[m + 1] + e[13] - y, yn = v[n + 1] + e[13] - y;
            if (ym * yn >= 0) continue;
            const k = ym / (ym - yn);
            cut.push([v[m] + (v[n] - v[m]) * k + e[12] - ox, v[m + 2] + (v[n + 2] - v[m + 2]) * k + e[14] - oz]);
          }
          if (cut.length < 2) continue;
          const side = cut.map(([u, w]) => u * dz - w * dx), depth = cut.map(([u, w]) => u * dx + w * dz);
          if (side[0] * side[1] > 0) continue;
          const k = Math.abs(side[0] - side[1]) < 1e-9 ? 0 : side[0] / (side[0] - side[1]), d = depth[0] + (depth[1] - depth[0]) * k;
          if (d > -0.6 && d < back) back = d;
        }
      }
      if (back < 5) deep = Math.max(deep, back);
    }
    const back = deep < -0.6 ? 0 : deep;
    return { ...tilt(of, { x: x - nx * back, z: z - nz * back }), turn: turn + (of.angle ?? 0) };
  }
  /** Porte principale d'un bâtiment, sur le plan de la façade. */
  private doorOf(buildingId: string): Wall | null {
    const home = homeById(this.map, buildingId), door = this.map.entrances.find((e) => e.buildingId === buildingId && e.kind === 'principale');
    if (home?.floor !== undefined && !isHouse(home)) {
      // Appartement : sa porte est sur le palier, et ne se voit que de là.
      const tower = towerById(this.map, home.towerId), c = tower && this.inside?.holds(buildingId) ? ontoMap(tower, cellCenter(home.door)) : null;
      if (!c) return null;
      const dx = home.doorOutside.x - c.x, dz = home.doorOutside.z - c.z, far = Math.hypot(dx, dz);
      return { x: c.x + (dx / far) * 0.28, z: c.z + (dz / far) * 0.28, turn: Math.atan2(dx, dz) };
    }
    const p = home ? { x: home.doorOutside.x, z: home.doorOutside.z } : door?.pos;
    return p ? this.wallNear(p, 4) : null;
  }

  // --- Scène gardée ----------------------------------------------------------------------

  private scene(c: EmergencyCall, traces: readonly Trace[], lying: ReturnType<Aftermath['lying']>, now: number): void {
    const { x, z } = c.pos, turn = roll(c.id, 1) * 6.28;
    if (c.kind === 'ambulance') {
      const body = lying.find((b) => b.call === c), at = body?.pos ?? c.pos, loaded = c.leavesAt - now < LOADED;
      // Brancard à côté de lui ; à la fin, le corps est dessus.
      const side = this.beside(at, body?.turn ?? turn);
      this.put('brancard', place(side.x, 0.04, side.z, side.turn));
      if (body && loaded) {
        const node = this.lib.model('brancard').nodes.get('corps');
        this.put('corps_couvert', place(side.x, 0.04, side.z, side.turn).multiply(node ?? new Matrix4().makeTranslation(0, 0.7, 0)));
      }
    }
    if (c.kind === 'technique') {
      this.put('mallette_technique', place(x + Math.sin(turn) * 1.7, 0.05, z + Math.cos(turn) * 1.7, turn + 0.5));
      const marked = traces.filter((t) => t.outside && (t.caseId === c.caseId || Math.hypot(t.pos.x - x, t.pos.z - z) < CRIME.emergency.tapeRadius)).slice(0, 8);
      for (const t of marked) this.put('repere_indice', place(t.pos.x + 0.35, 0.05, t.pos.z + 0.3, roll(t.id, 4) * 1.4 - 0.7, 1, 1.5));
      if (!marked.length) for (let i = 0; i < 3; i++) { const a = turn + 1.4 + i * 1.9, r = 1.2 + roll(c.id, i) * 1.6; this.put('repere_indice', place(x + Math.sin(a) * r, 0.05, z + Math.cos(a) * r, a, 1, 1.5)); }
    }
    for (const b of lying) if (b.call === c && !(c.kind === 'ambulance' && c.leavesAt - now < LOADED)) this.put('corps_couvert', place(b.pos.x, 0.05, b.pos.z, b.turn));
  }
  /** Place libre à 1,2 m de lui, dans la même direction. */
  private beside(p: Vec2, turn: number): Wall {
    for (const side of [1, -1]) {
      const x = p.x + Math.cos(turn) * 1.2 * side, z = p.z - Math.sin(turn) * 1.2 * side;
      if (this.kindAt(x, z) === 'libre') return { x, z, turn };
    }
    return { x: p.x + 0.6, z: p.z + 0.6, turn };
  }
  /** Rubans à montrer, un par affaire. Une voiture ou le personnage sur le tracé y ouvre un passage, que son corps referme. */
  private tapesOf(state: GameState, calls: readonly EmergencyCall[]): { line: TapeLine; posts: boolean[]; pieces: boolean[] }[] {
    const police = calls.filter((c, i) => isTaped(state, c) && calls.findIndex((o) => o.kind === 'police' && (o.caseId ?? o.id) === (c.caseId ?? c.id)) === i);
    if (!police.length) return [];
    const own = state.mission?.units.find((u) => u.manId === PLAYER_ID && u.vehicleId === null);
    return police.map((c) => {
      const reach = CRIME.emergency.tapeRadius * 2, id = `${c.caseId ?? c.id}:${c.pos.x.toFixed(1)}:${c.pos.z.toFixed(1)}`;
      const cars = state.traffic.vehicles.filter((v) => distance(v.pos, c.pos) < reach + 4);
      const block = (v: (typeof cars)[number]): Block => { const [w, , d] = ASSETS[v.model].size; return { x: v.pos.x, z: v.pos.z, w, d, turn: v.heading, car: true }; };
      let line = this.tapes.get(id);
      if (!line) {
        const fixed = this.map.objects.filter((o) => distance(rectCenter(o.rect), c.pos) < reach && !state.traffic.takenObjects.includes(o.id))
          .map((o): Block => ({ ...rectCenter(o.rect), w: o.rect.w, d: o.rect.d, turn: 0, car: ASSETS[o.asset].category === 'vehicule' }));
        line = tapeAround(c.pos, CRIME.emergency.tapeRadius, this.skyline, [...fixed, ...cars.filter((v) => Math.abs(v.speed) < 0.3).map(block)], this.map);
        if (this.tapes.size > 24) this.tapes.clear();
        this.tapes.set(id, line);
      }
      const now = cars.map(block);
      return {
        line, posts: line.posts.map((p) => !(own && distance(own.pos, p) < ELBOW) && !now.some((b) => within(b, p.x, p.z, 0.15))),
        pieces: line.pieces.map(({ a, b }) => !now.some((v) => crosses(v, a, b))),
      };
    });
  }
  private tape({ line, posts, pieces }: { line: TapeLine; posts: boolean[]; pieces: boolean[] }): void {
    line.posts.forEach((p, i) => { if (posts[i]) this.put('piquet_ruban', place(p.x, 0.03, p.z, 0)); });
    line.pieces.forEach(({ a, b }, i) => {
      const dx = b.x - a.x, dz = b.z - a.z;
      if (pieces[i]) this.put('ruban_police', place((a.x + b.x) / 2, 0.03, (a.z + b.z) / 2, Math.atan2(-dz, dx), Math.hypot(dx, dz) / TAPE));
    });
  }

  // --- Après ---------------------------------------------------------------------------------

  private door(buildingId: string | null, pos: Vec2, sealed: boolean, flowers: boolean, missing: boolean): void {
    const door = buildingId === null ? null : this.doorOf(buildingId);
    const nx = door ? Math.sin(door.turn) : 0, nz = door ? Math.cos(door.turn) : 0;
    if (door && sealed) for (const tilt of [0.5, -0.5]) {
      this.put('scelle_porte', place(door.x + nx * (tilt > 0 ? 0.05 : 0.08), 1.1, door.z + nz * (tilt > 0 ? 0.05 : 0.08), door.turn, 1.25).multiply(new Matrix4().makeRotationAxis(Z, tilt)));
      // Un palier se regarde du sud : la porte d'en bas montre son dos, le scellé s'y voit aussi, au-dessus du logement fermé.
      if (homeById(this.map, buildingId!)?.floor === undefined || this.house(buildingId)) continue;
      const back = tilt > 0 ? 0.61 : 0.64;
      this.put('scelle_porte', place(door.x - nx * back, 1.72, door.z - nz * back, door.turn + Math.PI, 0.95).multiply(new Matrix4().makeRotationAxis(Z, tilt * 0.7)));
    }
    if (flowers) {
      // Au pied du mur, à côté du passage ; dehors, là où il est tombé.
      const spot = door ? { x: door.x + nx * 0.35 + nz * 1.05, z: door.z + nz * 0.35 - nx * 1.05, turn: door.turn } : { x: pos.x, z: pos.z, turn: 0.4 };
      this.put('fleurs', place(spot.x, 0.05, spot.z, spot.turn));
      const s = Math.sin(spot.turn), c = Math.cos(spot.turn);
      this.candles.push({ x: spot.x + s * 0.19, z: spot.z + c * 0.19 });
    }
    if (missing) {
      if (door) this.put('avis_recherche', place(door.x + nx * 0.03 - nz * 1.1, 1.45, door.z + nz * 0.03 + nx * 1.1, door.turn, 1, 1.4));
      // Et sur les lampadaires du coin, à hauteur d'yeux.
      const posts = this.map.objects.filter((o) => o.asset === 'lampadaire').map((o) => rectCenter(o.rect)).filter((p) => Math.hypot(p.x - pos.x, p.z - pos.z) < 30).sort((a, b) => Math.hypot(a.x - pos.x, a.z - pos.z) - Math.hypot(b.x - pos.x, b.z - pos.z));
      for (const p of posts.slice(0, 3)) this.put('avis_recherche', place(p.x + 0.075, 1.45, p.z + 0.075, Math.PI / 4, 1, 1.4));
    }
  }
  private mailbox(buildingId: string): void {
    const d = this.doorOf(buildingId);
    if (d) this.put('boite_lettres', place(d.x + Math.sin(d.turn) * 0.3 - Math.cos(d.turn) * 1.3, 0.05, d.z + Math.cos(d.turn) * 0.3 + Math.sin(d.turn) * 1.3, d.turn));
  }

  // --- Traces ---------------------------------------------------------------------------------

  private debris(t: Trace): void {
    const { x, z } = t.pos;
    if (t.kind === 'douille') {
      for (let i = 0; i < 4; i++) this.put('douille', place(x + (roll(t.id, i) - 0.5) * 1.3, 0.055, z + (roll(t.id, i + 9) - 0.5) * 1.3, roll(t.id, i + 20) * 6.28, 1, 1.7));
    } else if (t.kind === 'vitre' || t.kind === 'epave') {
      const wall = t.kind === 'vitre' ? this.wallNear(t.pos, 2.5) : null, n = t.kind === 'epave' ? 4 : 2;
      const px = wall ? wall.x + Math.sin(wall.turn) * 0.55 : x, pz = wall ? wall.z + Math.cos(wall.turn) * 0.55 : z, wide = t.kind === 'epave' ? 2.4 : 0.7;
      for (let i = 0; i < n; i++) this.put('verre_brise', place(px + (roll(t.id, i) - 0.5) * wide, 0.05, pz + (roll(t.id, i + 7) - 0.5) * wide, roll(t.id, i + 14) * 6.28));
    } else if (t.kind === 'porte' && !isUpstairs(t.pos)) {
      const door = (t.buildingId !== null && this.doorOf(t.buildingId)) || this.wallNear(t.pos, 2.5);
      // Battant forcé, resté entrouvert vers la rue.
      if (door) this.put('porte_interieure', place(door.x + Math.sin(door.turn) * 0.04 - Math.cos(door.turn) * 0.47, 0.04, door.z + Math.cos(door.turn) * 0.04 + Math.sin(door.turn) * 0.47, door.turn - 0.75));
    }
  }

  /** Taches, impacts et bougies : à chaque image, sans rien retenir. */
  draw(state: GameState, marks: Marks, fx: Fx, inside: Inside, focus: Vec2): void {
    for (const c of this.candles) {
      const flicker = 0.8 + 0.2 * Math.sin(U.uTime.value * 9 + c.x);
      fx.dot(c.x, 0.19, c.z, 0.09, [3, 1.5, 0.4], flicker);
      fx.glow(c.x, 0.25, c.z, 1.5, [1, 0.55, 0.2], 0.2 * flicker * (1 - 0.8 * U.uDay.value));
    }
    for (const t of state.crime.traces) {
      if (Math.abs(t.pos.x - focus.x) > REACH || Math.abs(t.pos.z - focus.z) > REACH || !this.open(t, inside)) continue;
      const a = Math.min(1, t.strength * 1.4), { x, z } = t.pos, turn = roll(t.id, 2) * 6.28, seed = roll(t.id, 3);
      if (t.kind === 'sang') marks.add(SHAPE.blood, x, 0.057, z, 1.5, 1.2, turn, BLOOD, 0.78 * a, seed);
      else if (t.kind === 'feu') marks.add(SHAPE.scorch, x, 0.056, z, 3.4, 3.4, turn, SOOT, 0.85 * a, seed);
      else if (t.kind === 'epave') marks.add(SHAPE.scorch, x, 0.056, z, 3, 5.4, t.heading, SOOT, 0.8 * a, seed);
      else if (t.kind === 'impact') {
        // Une couverture touchée n'a pas de façade derrière elle : rien de plus que l'éclat déjà vu.
        const w = this.wallNear(t.pos, 0.8);
        if (w) for (let i = 0; i < 3; i++) this.upright(marks, SHAPE.hole, w, (roll(t.id, i) - 0.5) * 0.7, 1.35 + (roll(t.id, i + 5) - 0.5) * 0.5, 0.26, 0.26, a, roll(t.id, i + 10));
      } else if (t.kind === 'vitre') { const w = this.wallNear(t.pos, 2.5); if (w) this.upright(marks, SHAPE.shatter, w, 0, 1.5, 1.05, 1.05, a, seed); }
      else if (t.kind === 'porte' && !isUpstairs(t.pos)) { const w = (t.buildingId !== null && this.doorOf(t.buildingId)) || this.wallNear(t.pos, 2.5); if (w) this.upright(marks, SHAPE.gap, w, 0, 1.02, 0.94, 2, a, 0); }
    }
  }
  /** Collé à la façade, à `along` mètres de son point, un cheveu devant. */
  private upright(marks: Marks, shape: number, w: Wall, along: number, y: number, width: number, height: number, a: number, param: number): void {
    const nx = Math.sin(w.turn), nz = Math.cos(w.turn);
    marks.add(shape, w.x + nx * 0.03 + nz * along, y, w.z + nz * 0.03 - nx * along, width, height, w.turn, HOLE, a, param);
  }

  /** Lumière restée allumée chez celui qui ne répond plus. */
  private light(focus: Vec2, signs: ReturnType<typeof signsOf>): void {
    const lit = signs.filter((s) => s.sign === 'lumiere').sort((a, b) => Math.hypot(a.pos.x - focus.x, a.pos.z - focus.z) - Math.hypot(b.pos.x - focus.x, b.pos.z - focus.z));
    U.uLit.value.forEach((v, i) => {
      const r: CellRect | undefined = lit[i] && this.map.buildings.find((b) => b.id === (this.house(lit[i].buildingId) ? lit[i].buildingId.split('/')[0] : lit[i].buildingId))?.rect;
      if (r) v.set(r.cx - 0.4, r.cz - 0.4, r.cx + r.w + 0.4, r.cz + r.d + 0.4); else v.set(0, 0, -1, -1);
    });
  }

  dispose(): void { this.mesh?.dispose(); this.material.dispose(); }
}
