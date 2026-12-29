/**
 * La ville vivante : passe de l'état de la simulation (passants, véhicules, météo, feux) aux listes que dessinent
 * `crowd.ts` et `traffic.ts`. Lecture seule, rien n'est gardé sauf les portières qui se referment.
 */
import type { OrthographicCamera, Vector3 } from 'three';
import type { Frame } from '../app/api';
import { rectCenter, unitById, vehicleById } from '../core/query';
import type { EntityId, Faction, GameEvent, GameState, MapDef, MapObject, MissionState, Unit, Vec2, Vehicle, Walker } from '../core/types';
import { PLAYER_ID } from '../core/types';
import { lightAt } from '../core/traffic';
import { displayCars } from '../core/property';
import { parkedCars } from '../core/world';
import { ASSETS, TRAFFIC, VEHICLES } from '../data';
import type { Library } from './assets';
import { spin } from './home';
import { motionOf, shown } from './motion';
import type { Signal } from './city';
import type { CrowdAnim, CrowdPerson } from './crowd';
import type { Fx } from './fx';
import { RIVAL, SHAPE, TEAM, type Marks, type Rgb } from './marks';
import { tintHex } from './paint';
import { U } from './shared';
import { Skids } from './skids';
import type { TrafficVehicle } from './traffic';
import { heightOf } from '../core/world/deck';

const ANIM: Record<Walker['action'], CrowdAnim> = {
  marche: 'marche', attend: 'attente', assis: 'assis', discute: 'discute', fume: 'fume', salue: 'salue', regarde: 'attente',
  filme: 'filme', mains_levees: 'mains_levees', telephone: 'telephone', fuit: 'panique', cache: 'accroupi',
};
/** Glissade : m/s de côté où la gomme commence à marquer, puis marque à fond ; freinage qui marque aussi, en m/s². */
const SLIDE_FROM = 1, SLIDE_FULL = 4.5, LOCKED = 9.5;
/** Portière ouverte quand quelqu'un monte ou descend, en secondes. */
const DOOR_TIME = 0.9;
const WHITE: Rgb = [0.95, 0.97, 1];
/** Vert de l'équipe, adouci : un filet de 1 px sur toute une carrosserie. */
const CAR: Rgb = [0.10, 0.62, 0.24];
/** Au-delà de cette hauteur de vue, un téléphone ne se voit plus. */
const SMALL_VIEW = 34;

const LAMPS: Record<'rouge' | 'orange' | 'vert', Rgb> = { rouge: [5, 0.3, 0.16], orange: [4.6, 1.7, 0.12], vert: [0.35, 4.2, 1.5] };
/** Camp qui tient le volant ou, à défaut, une place. */
function campOf(state: GameState, v: Vehicle): Faction | null {
  for (const id of v.seats) { const u = unitById(state, id); if (u) return u.faction; }
  return null;
}
/** Identifiants des voitures exposées, loin des autres ; secondes entre deux relevés ; hauteur de `lieu_podium_auto`. */
const ON_SHOW = -3e6, STOCK_EVERY = 0.5, PODIUM = 0.15, PLATE = 0.124;
/** Voitures sans toit : on voit qui est dedans. */
const OPEN_TOP = new Set<Vehicle['model']>(['voiture_luxe_cabriolet']);
/** À l'arrière d'un taxi qui le conduit. Devant, le toit reste fermé : comme dans toute voiture fermée, assis il dépasserait, on ne le dessine pas. */
const riding = (v: Vehicle, id: EntityId): boolean => v.model === 'taxi' && v.mode !== 'epave' && v.seats.indexOf(id) > 1;
/** Le clip `sit` est assis à cette hauteur au-dessus de son origine. */
const SEAT = 0.48;
/** Penché dehors : ses pieds debout, sous son siège. Mesuré sur tous les véhicules : ni la tête ni le buste ne touchent le toit. */
const LEANT = 0.64;
/** Où montrer quelqu'un à bord : penché à la fenêtre, ou assis dans une voiture ouverte. */
type Shown = { x: number; z: number; heading: number; leaning?: { side: 1 | -1; heading: number }; aboard?: number; legs?: 'sans' | 'courtes' } | null;

export const isParkedId = (id: EntityId | string | null | undefined): id is string => typeof id === 'string';

export class Live {
  readonly people: CrowdPerson[] = [];
  readonly vehicles: TrafficVehicle[] = [];
  readonly skids = new Skids();
  private persons = new Map<EntityId, CrowdPerson>();
  private doors = new Map<EntityId, number>();
  private parked: MapObject[];
  /** Panneau de prix à côté de chaque voiture exposée : `index.ts` les pose avec le petit décor qui change. */
  tags: { x: number; z: number; rotY: number }[] = []; tagKey = '';
  private stock: TrafficVehicle[] = []; private stockAt = -Infinity; private stockIn = '';

  constructor(private map: MapDef, private lib: Library, private signals: readonly Signal[]) {
    this.parked = map.objects.filter((o) => ASSETS[o.asset].category === 'vehicule');
  }

  clear(): void { this.skids.clear(); this.doors.clear(); this.persons.clear(); }
  /** Ambulance au travail : arrière ouvert. */
  private caring(state: GameState, id: EntityId): boolean { return state.crime.calls.some((c) => c.kind === 'ambulance' && c.vehicleId === id && c.status === 'sur_place'); }

  /** Portières qui s'ouvrent pour laisser monter ou descendre. */
  react(event: GameEvent, now: number): void {
    if (event.type === 'vehicle_boarded' || event.type === 'vehicle_left' || event.type === 'driver_fled') this.doors.set(event.vehicleId, now + DOOR_TIME);
    else if (event.type === 'lock_forced') return;
  }

  update(frame: Frame, dt: number, view: number, marks: Marks, fx: Fx, turners: readonly Vec2[]): void {
    const { state, alpha } = frame, { now } = state.time;
    this.people.length = this.vehicles.length = 0;
    this.walk(state, alpha, view, fx);
    for (const [id, until] of this.doors) if (until < now) this.doors.delete(id);
    const hovered = frame.view.hoveredVehicle ?? null;
    for (const v of state.traffic.vehicles) this.drive(frame, v, hovered === v.id, dt, marks, fx);
    // Voitures rangées, à la planque et dans ses autres garages.
    for (const { car: g, at: { pos, heading } } of parkedCars(state, this.map)) {
      const { hp } = VEHICLES[g.model], [, h, d] = ASSETS[g.model].size, part = g.hp / hp, hood = d / 2 - (h > 2 ? 0.4 : 0.9);
      this.vehicles.push({ id: g.id, model: g.model, x: pos.x, z: pos.z, heading, speed: 0, lights: false, tint: tintHex(g.model, g.tint), wear: 1 - part });
      if (dt > 0 && part < TRAFFIC.damage.smokeAt) fx.smoke(pos.x + Math.sin(heading) * hood, h > 2 ? 1.5 : 1, pos.z + Math.cos(heading) * hood, 1 - part / TRAFFIC.damage.smokeAt, dt * 0.35);
    }
    // Voitures exposées chez les vendeurs. Dedans, elles sont sur un podium, et ne se voient que quand on y est.
    const sheet = state.homes.sheet ? `${state.homes.sheet.towerId}/${state.homes.sheet.floor}` : '';
    if (Math.abs(now - this.stockAt) > STOCK_EVERY || sheet !== this.stockIn) {
      this.stockAt = now; this.stockIn = sheet;
      const cars = displayCars(state, this.map);
      this.tags = cars.map(({ model, at: { pos, heading } }) => {
        const [w, , d] = ASSETS[model].size, side = w / 2 + 0.62, ahead = d / 2 - 0.5, s = Math.sin(heading), c = Math.cos(heading);
        return { x: pos.x + side * c + ahead * s, z: pos.z - side * s + ahead * c, rotY: heading };
      });
      this.tagKey = this.tags.map((t) => `${t.x.toFixed(1)},${t.z.toFixed(1)}`).join();
      this.stock = cars.map(({ model, tint, index, dealerId, at: { pos, heading } }, i): TrafficVehicle => ({
        id: ON_SHOW - i, model, x: pos.x, z: pos.z, y: pos.level ? PODIUM : 0, heading, speed: 0, lights: false, tint: tintHex(model, tint), wear: 1 - (state.estate.dealers?.[dealerId]?.forSale[index]?.wear ?? 1),
      }));
    }
    for (const car of this.stock) {
      const plate = turners.some((t) => Math.hypot(t.x - car.x, t.z - car.z) < 1);
      this.vehicles.push(plate ? { ...car, heading: car.heading + spin(), y: PLATE } : car);
    }
    if (isParkedId(hovered) && !state.traffic.takenObjects.includes(hovered)) {
      const o = this.parked.find((p) => p.id === hovered);
      if (o) {
        const c = rectCenter(o.rect);
        this.vehicles.push({ id: -1, model: o.asset, x: c.x, z: c.z, heading: (o.rot * Math.PI) / 2, speed: 0, lights: false, rim: WHITE, ink: 1.7, outlineOnly: true });
      }
    }
  }

  private walk(state: GameState, alpha: number, view: number, fx: Fx): void {
    const { walkers } = state.crowd;
    if (this.persons.size > walkers.length * 2 + 40) this.persons.clear();
    for (const w of walkers) {
      const p = shown(w, alpha), moving = w.speed > 0.1;
      let anim = ANIM[w.action];
      // Arrêté en pleine marche : il attend un feu ou une voiture.
      if (anim === 'marche' && !moving) anim = 'attente';
      else if (anim === 'panique' && !moving) anim = 'accroupi';
      let q = this.persons.get(w.id);
      if (!q) this.persons.set(w.id, (q = { id: w.id, model: w.look, x: 0, z: 0, heading: 0, anim, speed: 0 }));
      q.model = w.look; q.x = p.x; q.z = p.z; q.heading = p.heading; q.anim = anim; q.speed = moving ? w.speed : 0;
      this.people.push(q);
      if (w.dog) {
        // Au pied, à droite et un peu devant.
        const s = Math.sin(p.heading), c = Math.cos(p.heading);
        this.vehicles.push({ id: -1000 - w.id, model: 'chien', x: p.x - c * 0.6 + s * 0.35, z: p.z + s * 0.6 + c * 0.35, heading: p.heading, speed: q.speed, lights: false, braking: false });
      }
      if (view > SMALL_VIEW) continue;
      const s = Math.sin(p.heading), c = Math.cos(p.heading);
      if (anim === 'filme') fx.dot(p.x + s * 0.5, 1.46, p.z + c * 0.5, 0.13, [1.1, 1.5, 2]);
      else if (anim === 'telephone') fx.dot(p.x - c * 0.14 + s * 0.05, 1.56, p.z + s * 0.14 + c * 0.05, 0.09, [0.8, 1.1, 1.5]);
      else if (anim === 'fume') fx.dot(p.x - c * 0.1 + s * 0.24, 1.38, p.z + s * 0.1 + c * 0.24, 0.07, [3, 0.7, 0.1], 0.6 + 0.4 * Math.sin(U.uTime.value * 1.3 + w.id));
    }
  }

  private drive(frame: Frame, v: Vehicle, hovered: boolean, dt: number, marks: Marks, fx: Fx): void {
    const { state, alpha } = frame, p = shown(v, alpha), [w, h, d] = ASSETS[v.model].size;
    const spec = VEHICLES[v.model], camp = campOf(state, v), wreck = v.mode === 'epave', idle = v.mode === 'gare' || v.mode === 'abandonne';
    const ours = camp === 'equipe' || (camp === null && v.role === 'equipe'), rivals = camp === 'gang';
    const lift = heightOf(this.map, { ...p, level: v.pos.level });
    let rim: Rgb | undefined, ink = 1.1;
    if (!wreck) {
      if (camp && ours) { rim = CAR; ink = hovered ? 1.8 : 1.1; }
      else if (rivals) rim = RIVAL;
      // Au survol, une voiture que l'on peut prendre.
      else if (hovered) { rim = WHITE; ink = 1.7; }
      // Au sol, un filet : une rivale occupée, ou la sienne laissée vide, pour la retrouver. Rien autour de celle qu'il conduit.
      if (rivals || (ours && !camp)) marks.add(SHAPE.box, p.x, 0.074 + lift, p.z, w + 0.5, d + 0.5, p.heading, ours ? TEAM : RIVAL, ours ? 0.4 : 0.6, 0);
    }
    const rear = v.role === 'fourgon_blinde' && state.mission?.containers.some((c) => c.kind === 'caisse_fonds' && Math.hypot(c.cell.cx + 0.5 - p.x, c.cell.cz + 0.5 - p.z) < d / 2 + 3);
    const ride = motionOf(v, alpha), mine = !wreck && !!state.mission?.units.some((u) => u.manId === PLAYER_ID && u.vehicleId === v.id), dark = 1 - U.uDay.value;
    // La sienne se repère d'un coup d'œil, la nuit surtout : contour plus épais et plus clair, carrosserie un peu éclairée.
    if (mine) { rim = [CAR[0] * (1 + dark), CAR[1] * (1 + 0.7 * dark), CAR[2] * (1 + 1.2 * dark)]; ink = 1.6 + 1.2 * dark; }
    this.vehicles.push({
      push: ride.push, side: ride.side, open: v.seats.some((id, i) => i > 1 && id !== null && riding(v, id) && !!state.mission?.units.some((u) => u.id === id && u.faction === 'equipe')), lit: mine ? 0.75 * dark : 0,
      id: v.id, model: v.model, x: p.x, z: p.z, y: lift + Number(v.memo.hauteur ?? 0), slope: lift ? slopeAt(this.map, v, p) : 0, beam: lift ? beamAt(this.map, v, p, lift) : 0, heading: p.heading, speed: v.speed,
      // `steer` va de -1 à 1 : l'angle maximal se déduit du rayon de braquage.
      steer: v.steer * Math.min(0.62, Math.atan((d * 0.6) / spec.turnRadius)),
      // En plein soleil, on roule feux éteints. Avant la V4, `uSun` vaut 0.
      braking: v.braking && !idle && !wreck, lights: !idle && !wreck && U.uSun.value < 0.3, siren: v.siren || (v.model === 'depanneuse' && !idle), burnt: wreck, rim, ink,
      door: v.mode === 'abandonne' || this.doors.has(v.id) ? 1 : 0, rear: rear || this.caring(state, v.id) ? 1 : 0,
      tint: tintHex(v.model, v.tint), wear: 1 - v.hp / spec.hp,
    });
    const s = Math.sin(p.heading), c = Math.cos(p.heading), hood = d / 2 - (h > 2 ? 0.4 : 0.9), top = h > 2 ? 1.5 : 1;
    if (dt > 0 && !wreck && !idle && !lift) this.slide(v, p, ride, w, d, dt, fx);
    const x = p.x + s * hood, z = p.z + c * hood, part = v.hp / spec.hp;
    if (v.burnLeft !== null && !wreck) {
      fx.fire(x, z, 0.75 + 0.5 * (1 - Math.min(1, v.burnLeft / TRAFFIC.damage.burnTime)), 1, dt, lift + top - 0.35);
      if (dt > 0) fx.smoke(x, lift + top + 0.8, z, 1, dt);
    } else if (dt > 0 && (wreck || part < TRAFFIC.damage.smokeAt)) fx.smoke(x, lift + top, z, wreck ? 0.45 : 1 - part / TRAFFIC.damage.smokeAt, wreck ? dt * 0.35 : dt);
  }

  /** Traces et fumée sous les roues qui glissent. */
  private slide(v: Vehicle, p: { x: number; z: number; heading: number }, ride: ReturnType<typeof motionOf>, w: number, d: number, dt: number, fx: Fx): void {
    const speed = Math.hypot(ride.vx, ride.vz), lost = v.hold ?? 0, slip = Math.abs(v.slip ?? 0);
    const rear = speed < 2 ? 0 : Math.min(1, Math.max(0, (slip - SLIDE_FROM) / (SLIDE_FULL - SLIDE_FROM), lost * Math.min(1, speed / 7) * 0.8));
    const front = speed > 5 && v.braking && ride.push < -LOCKED ? 0.3 : 0;
    const s = Math.sin(p.heading), c = Math.cos(p.heading), wide = Math.min(0.3, w * 0.14), drift = { x: ride.vx, z: ride.vz };
    for (const [end, power] of [[-1, Math.max(rear, front)], [1, front]] as const) for (const side of [-1, 1]) {
      const a = side * w * 0.41, b = end * d * 0.3, x = p.x + a * c + b * s, z = p.z - a * s + b * c;
      this.skids.wheel(`${v.id}${end}${side}`, x, z, wide, power <= 0.02 ? 0 : 0.4 + 0.5 * power);
      if (power > 0.12) fx.tyre(x, z, power, U.uWet.value, drift, dt);
    }
  }

  /** Un point brillant par mât, plus fort quand il nous fait face. */
  lights(now: number, dir: Vector3, camera: OrthographicCamera, fx: Fx): void {
    const e = camera.matrixWorldInverse.elements, { junctions } = this.map.roads;
    for (const s of this.signals) {
      const color = lightAt(junctions[s.junction], s.phase, now), at = s.lamps[color];
      const cx = e[0] * at.x + e[4] * at.y + e[8] * at.z + e[12], cy = e[1] * at.x + e[5] * at.y + e[9] * at.z + e[13];
      if (cx < camera.left - 3 || cx > camera.right + 3 || cy < camera.bottom - 3 || cy > camera.top + 3) continue;
      const facing = Math.max(0, s.nx * dir.x + s.nz * dir.z), rgb = LAMPS[color];
      if (facing > 0.05) fx.dot(at.x, at.y, at.z, 0.34, rgb);
      // De dos, il ne reste qu'une lueur sur la brume, du côté des lampes.
      fx.glow(at.x + s.nx * 0.25, at.y, at.z + s.nz * 0.25, 1.35, [rgb[0] * 0.3, rgb[1] * 0.3, rgb[2] * 0.3], 0.35 + 0.65 * facing);
    }
  }

  /** Dans une voiture ouverte, chacun se voit sur son siège. `aboard` : hauteur de ses pieds. */
  private aboard(v: Vehicle, unit: Unit, alpha: number): Shown {
    const seat = this.lib.model(v.model).nodes.get(`siege_${v.seats.indexOf(unit.id) + 1}`);
    if (!seat || unit.life !== 'actif') return null;
    const p = shown(v, alpha), s = Math.sin(p.heading), c = Math.cos(p.heading), [sx, sy, sz] = [seat.elements[12], seat.elements[13], seat.elements[14] ];
    return { x: p.x + sx * c + sz * s, z: p.z - sx * s + sz * c, heading: p.heading, aboard: heightOf(this.map, { ...p, level: v.pos.level }) + Number(v.memo.hauteur ?? 0) + sy - SEAT, legs: OPEN_TOP.has(v.model) ? 'courtes' : 'sans' };
  }
  /** Passager qui tire : où et comment le montrer. Les autres sont cachés par des vitres sombres. */
  window(state: GameState, unit: Unit, alpha: number): Shown {
    const v = vehicleById(state, unit.vehicleId), target = unitById(state, unit.targetId);
    if (v && OPEN_TOP.has(v.model) && (!target || unit.action === 'conduit')) return this.aboard(v, unit, alpha);
    if (v && riding(v, unit.id) && (!target || unit.action === 'conduit' || unit.action === 'repos')) return this.aboard(v, unit, alpha);
    if (!v || !target || unit.action === 'conduit' || unit.life !== 'actif') return null;
    const seat = this.lib.model(v.model).nodes.get(`siege_${v.seats.indexOf(unit.id) + 1}`);
    if (!seat) return null;
    const p = shown(v, alpha), t = shown(target, alpha), [w] = ASSETS[v.model].size;
    const side = seat.elements[12] >= 0 ? 1 : -1, sx = side * (w / 2), sz = seat.elements[14] + 0.15;
    const s = Math.sin(p.heading), c = Math.cos(p.heading), x = p.x + sx * c + sz * s, z = p.z - sx * s + sz * c;
    return { x, z, heading: Math.atan2(t.x - x, t.z - z), leaning: { side, heading: p.heading }, aboard: heightOf(this.map, { ...p, level: v.pos.level }) + Number(v.memo.hauteur ?? 0) + seat.elements[13] - LEANT, legs: 'sans' };
  }

  /** Véhicule sous le rayon qui touche le sol en `ground` et monte vers la caméra par `dir`. */
  pick(state: GameState, ground: Vec2, dir: Vector3, alpha: number): EntityId | string | null {
    let best: EntityId | string | null = null, high = 0;
    const test = (id: EntityId | string, model: Vehicle['model'] | MapObject['asset'], x: number, z: number, heading: number) => {
      if (Math.abs(x - ground.x) > 10 || Math.abs(z - ground.z) > 10) return;
      const [w, h, d] = ASSETS[model].size, s = Math.sin(heading), c = Math.cos(heading), gx = ground.x - x, gz = ground.z - z;
      let from = 0, to = h / dir.y;
      for (const [o, v, half] of [[gx * c - gz * s, dir.x * c - dir.z * s, w / 2 + 0.15], [gx * s + gz * c, dir.x * s + dir.z * c, d / 2 + 0.15]]) {
        if (Math.abs(v) < 1e-6) { if (Math.abs(o) > half) return; continue; }
        const a = (-half - o) / v, b = (half - o) / v;
        from = Math.max(from, Math.min(a, b)); to = Math.min(to, Math.max(a, b));
      }
      // Le plus haut sur le rayon est le plus près de la caméra.
      if (from <= to && to > high) { high = to; best = id; }
    };
    for (const v of state.traffic.vehicles) { const p = shown(v, alpha), h = heightOf(this.map, { ...p, level: v.pos.level }); test(v.id, v.model, p.x + U.uShift.value.x * h, p.z + U.uShift.value.y * h, p.heading); }
    for (const o of this.parked) {
      if (state.traffic.takenObjects.includes(o.id)) continue;
      const c = rectCenter(o.rect);
      test(o.id, o.asset, c.x, c.z, (o.rot * Math.PI) / 2);
    }
    return best;
  }
}

/** Deux gangs face à face : celui qui n'est pas chez lui a un anneau pointillé. */
export function isInvader(state: GameState, mission: MissionState, unit: Unit): boolean {
  if (unit.faction !== 'gang' || !unit.gang) return false;
  return unit.gang !== state.streets[unit.ai?.streetId ?? mission.streetId].gang;
}

/** Pente des phares : celle de la route sur leur portée, jamais moins que celle des roues. */
function beamAt(map: MapDef, v: Vehicle, p: { x: number; z: number; heading: number }, lift: number): number {
  const s = Math.sin(p.heading), c = Math.cos(p.heading), level = v.pos.level ?? 1;
  let up = lift ? slopeAt(map, v, p) : 0;
  for (const d of [6, 10, 14]) up = Math.max(up, (heightOf(map, { x: p.x + s * d, z: p.z + c * d, level }) - lift) / d);
  return up;
}
/** Pente sous une voiture qui est sur un pont, d'un essieu à l'autre. */
function slopeAt(map: MapDef, v: Vehicle, p: { x: number; z: number; heading: number }): number {
  const base = ASSETS[v.model].size[2] * 0.3, s = Math.sin(p.heading) * base, c = Math.cos(p.heading) * base, { level } = v.pos;
  return (heightOf(map, { x: p.x + s, z: p.z + c, level }) - heightOf(map, { x: p.x - s, z: p.z - c, level })) / (2 * base);
}
