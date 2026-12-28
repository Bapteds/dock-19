/**
 * Immeubles à l'oreille : ascenseur, escalier, échelle, porte de la rue, gardien, voisins derrière leur mur.
 * Tout ce qui dure se lit dans `homes.trips` à chaque image : rien ne peut rester bloqué. Pendant un crochetage, le décor se tait.
 */
import type { Frame } from '../app/api';
import { clockOf } from '../core/city/clock';
import { cellCenter } from '../core/query';
import type { EntityId, EventOf, FloorTrip, FloorWay, GameEvent, GameState, MapDef, Vec2 } from '../core/types';
import { floorOf, fromHome, needleAt, sheetOf, towerById } from '../core/world';
import { HOMES } from '../data';
import { rand } from './dsp';
import { LoopVoice, type Engine, type Placement, type PlayOptions, type Setting } from './engine';
import type { LoopId, SoundId } from './sounds';
import type { Space } from './space';

/** Ce qui reste du décor pendant qu'il crochète : la serrure passe devant tout. */
const HUSH = 0.3;
/** Le personnage change d'étage en un instant : son trajet à lui est resserré. Secondes, puis secondes par étage. */
const OWN_RIDE = { base: 0.5, perFloor: 0.3 };
const CLIMBERS_HEARD = 3;
/**
 * Quelqu'un vient à cet étage : c'est l'alerte du joueur, elle passe les murs, la fouille et la télévision. `hush` : ce qu'il en reste pendant un
 * crochetage, plus que du décor. `bell` : la cloche de l'arrivée.
 */
const COMING = { wall: 0.85, cutoff: 1500, motor: 1.8, steps: 2, bell: 1.5, hush: 0.7 };
/** Un bruit d'ascenseur ou d'échelle déjà joué par son événement ne sonne pas une seconde fois. */
const TOLD_FOR = 3;
const SCAN_EVERY = 0.5;

/** `go` : la cabine s'ébranle, ou le premier pas sur les marches. */
interface Trip { /** Vers l'étage du personnage, et pas un de ses hommes. */ coming: boolean; by: FloorWay; from: number; to: number; go: number; end: number; mine: boolean; every: number; stepIn: number }
interface Neighbour { key: string; pos: Vec2; loop: 'tele_mur' | 'voix_mur' }
interface Wall { loop: LoopVoice; id: LoopId; level: number; cutoff: number; key: string | null; pos: Vec2 }

/** 0 à 1, toujours le même pour un nom. */
function chance(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
}
/** Ce que la cage laisse passer d'un étage à l'autre. */
const shaft = (gap: number, coming = false) => ({ gain: 1 / (1 + (coming ? 0.45 : 0.9) * gap), cutoff: gap < 0.4 ? 9000 : 3200 * Math.exp(-0.42 * gap) });

export class TowerSounds {
  /** Une serrure est en cours, ici ou à la porte d'une maison. */
  picking = false;
  /** Quelqu'un arrive à cet étage : la fouille et les voisins lui laissent la place. */
  alert = false;
  private open: ReturnType<typeof sheetOf> = null;
  private readonly bed: LoopVoice;
  private readonly motor: LoopVoice;
  private readonly walls: Wall[];
  private readonly trips = new Map<EntityId, Trip>();
  /** Le personnage : une clé qu'aucune unité ne porte. */
  private static readonly ME = -1;
  private readonly told = new Map<FloorWay, number>();
  private scanIn = 0;
  private inZone = false;

  constructor(private readonly engine: Engine, private readonly space: Space) {
    this.bed = new LoopVoice(engine, 'hall', engine.world, 0.3);
    this.motor = new LoopVoice(engine, 'ascenseur_moteur', engine.world, 0.07, true);
    const wall = (id: 'tele_mur' | 'voix_mur', level: number, cutoff: number): Wall => ({ loop: new LoopVoice(engine, id, engine.world, 0.25), id, level, cutoff, key: null, pos: { x: 0, z: 0 } });
    this.walls = [wall('tele_mur', 0.17, 620), wall('voix_mur', 0.2, 560)];
  }
  reset(): void {
    this.trips.clear();
    this.told.clear();
    this.inZone = false;
    this.scanIn = 0;
  }

  /** À appeler avant tout son placé : dit à `space` à quel étage est l'oreille. */
  locate(frame: Frame | null, me: Vec2 | null): void {
    const before = this.open;
    this.open = frame?.state.phase === 'mission' ? sheetOf(frame.state, frame.map) : null;
    if (before?.sheet.floor !== this.open?.sheet.floor || before?.tower !== this.open?.tower) this.scanIn = 0;
    this.space.setFloor(this.open, me);
  }
  /** null hors d'un immeuble. */
  get setting(): Setting | null {
    return !this.open ? null : this.space.venue ? 'lieu' : this.space.flatAtEar ? 'appartement' : this.open.sheet.floor === 0 ? 'hall' : 'palier';
  }

  /** `gameDt` nul en pause. `live` null : pause, planque ou bilan. */
  update(gameDt: number, frame: Frame | null, live: GameState | null): void {
    const map = frame?.map ?? null;
    this.updateLock(live, map);
    const { open } = this, hush = this.picking ? HUSH : 1;
    this.bed.set(!live || !open || this.space.flatAtEar || this.space.venue ? 0 : (open.sheet.floor ? 0.2 : 0.32) * hush, 0, open?.sheet.floor ? 1500 : 3200);
    this.updateTrips(gameDt, live, hush);
    this.updateWalls(gameDt, live, map, hush);
  }

  /** Porte de la rue : le même cran que chez les maisons, l'aiguille s'entend. */
  private updateLock(live: GameState | null, map: MapDef | null): void {
    const hall = live?.homes.hall, active = live?.homes.active;
    this.picking = !!hall?.lock || (!!active?.lock && active.enteredBy === null);
    const inZone = !!hall?.lock && Math.abs(needleAt(hall.lock, live!.time.now) - hall.lock.center) <= hall.lock.width / 2;
    const tower = inZone && !this.inZone && map ? towerById(map, hall!.towerId) : null;
    if (tower) this.engine.play('cran_serrure', { at: this.space.place(tower.door) });
    this.inZone = inZone;
  }

  // --- Trajets ---------------------------------------------------------------------

  /** Où passe ce chemin à l'étage ouvert. */
  private wayAt(by: FloorWay): Vec2 {
    const { plan } = this.open!;
    return by === 'ascenseur' ? plan.lift.at : by === 'echelle' ? (plan.ladder ?? plan.back)?.at ?? plan.stairs.at : plan.stairs.at;
  }
  private hear(by: FloorWay, coming: boolean): Placement {
    const pos = this.wayAt(by), at = this.space.place(pos, 9), wall = this.space.wall(pos);
    return coming && wall.gain < COMING.wall ? { ...at, gain: (at.gain / wall.gain) * COMING.wall, cutoff: COMING.cutoff } : at;
  }
  private play(sound: SoundId, by: FloorWay, floor: number, options: PlayOptions = {}, coming = false): void {
    if (!this.open) return;
    const at = this.hear(by, coming), { gain, cutoff } = shaft(Math.abs(floor - this.open.sheet.floor), coming);
    this.engine.play(sound, { ...options, at: { ...at, gain: at.gain * gain, cutoff: Math.min(at.cutoff, cutoff), wet: at.wet * (this.picking ? 0.5 : 1) } });
  }
  /** `ours` : un de ses hommes, d'un pas tranquille. Tous les autres ont le même pas, policier ou habitant : l'oreille ne doit pas savoir qui vient. */
  private follow(id: EntityId, t: Pick<FloorTrip, 'from' | 'to' | 'by' | 'arrivesAt'>, now: number, ours: boolean): void {
    const from = t.from ?? 0, to = t.to ?? 0, known = this.trips.get(id);
    if (from === to || t.arrivesAt <= now || (known?.end === t.arrivesAt && known.to === to)) return;
    const { perFloor } = HOMES.tower[t.by === 'ascenseur' ? 'lift' : t.by === 'echelle' ? 'ladder' : 'stairs'];
    this.trips.set(id, { coming: false, by: t.by, from, to, go: Math.max(now, t.arrivesAt - perFloor * Math.abs(to - from)), end: t.arrivesAt, mine: false, every: t.by === 'echelle' || ours ? 0.42 : 0.29, stepIn: rand(0, 0.25) });
    if (t.by !== 'ascenseur' || !this.open) return;
    this.play('ascenseur_appel', 'ascenseur', from);
    this.play('ascenseur_portes', 'ascenseur', from, { delay: Math.max(0.35, Math.min(1.3, t.arrivesAt - now - perFloor * Math.abs(to - from) - 0.7)) });
  }
  private updateTrips(gameDt: number, live: GameState | null, hush: number): void {
    const { open } = this;
    this.alert = false;
    if (!open || !live) {
      if (!open) this.trips.clear();
      return this.motor.set(0);
    }
    const now = live.time.now, inTower = (live.homes.trips ?? []).filter((t) => t.towerId === open.tower.id);
    for (const t of inTower) this.follow(t.unit.id, t, now, t.why === 'equipe');
    const me = open.sheet.floor;
    let loudest: { gain: number; cutoff: number; coming: boolean; rate: number } | null = null;
    const climbers: { trip: Trip; floor: number }[] = [];
    for (const [id, t] of this.trips) {
      const why = inTower.find((o) => o.unit.id === id)?.why;
      if (why) t.coming = t.to === me && why !== 'equipe';
      this.alert ||= t.coming;
      if (now >= t.end) {
        this.trips.delete(id);
        if (t.by !== 'ascenseur') continue;
        this.play('ascenseur_sonnette', 'ascenseur', t.to, t.coming ? { gain: COMING.bell, priority: 5 } : {}, t.coming);
        this.play('ascenseur_portes', 'ascenseur', t.to, { delay: 0.3 }, t.coming);
        continue;
      }
      // Tombé, rappelé ou arrivé avant l'heure.
      if (!t.mine && !why) { this.trips.delete(id); continue; }
      if (now < t.go) continue;
      const share = (now - t.go) / Math.max(0.1, t.end - t.go), floor = t.from + (t.to - t.from) * share;
      if (t.by !== 'ascenseur') { climbers.push({ trip: t, floor }); continue; }
      const { gain, cutoff } = t.mine ? { gain: 0.9, cutoff: 1500 } : shaft(Math.abs(floor - me), t.coming), heard = { gain: gain * (t.coming ? COMING.motor : 1), cutoff, coming: t.coming };
      // Il s'élance, tient son régime, puis ralentit avant l'étage.
      const rate = 0.72 + 0.28 * Math.min(1, (now - t.go) / 0.5, (t.end - now) / 0.6 + 0.2);
      if (!loudest || heard.gain > loudest.gain) loudest = { ...heard, rate };
    }
    if (loudest) {
      const at = this.hear('ascenseur', loudest.coming);
      this.motor.echo(0.25);
      this.motor.set(0.5 * at.gain * loudest.gain * (loudest.coming ? Math.max(hush, COMING.hush) : hush), at.pan, Math.min(at.cutoff, loudest.cutoff), loudest.rate);
    } else this.motor.set(0);

    climbers.sort((a, b) => Math.abs(a.floor - me) - Math.abs(b.floor - me));
    climbers.forEach(({ trip, floor }, rank) => {
      trip.stepIn -= gameDt;
      if (trip.stepIn > 0) return;
      trip.stepIn = trip.every * rand(0.92, 1.08);
      if (rank < CLIMBERS_HEARD) this.play(trip.by === 'echelle' ? 'echelon' : 'pas_escalier', trip.by, floor, { gain: rand(0.8, 1) * (trip.coming ? COMING.steps : 1) * (this.picking ? 0.6 : 1), priority: trip.coming ? 4 : 2 }, trip.coming);
    });
  }

  /** Le personnage vient de changer d'étage : tout est déjà fait, le son raconte le trajet pendant que l'image revient. */
  private onFloor(e: EventOf<'floor_changed'>, state: GameState, map: MapDef): void {
    const now = state.time.now, from = e.from ?? 0, to = e.to ?? 0, floors = Math.abs(to - from), tower = towerById(map, e.towerId);
    this.told.set(e.by, now);
    this.trips.delete(TowerSounds.ME);
    switch (e.by) {
      case 'porte': case 'cour':
        this.engine.play(tower?.venue && tower.id !== 'corniche_club_lagon' ? 'porte_vitree' : 'porte_immeuble', { at: { gain: 0.9, pan: 0, cutoff: 20000, wet: 1 }, pitch: e.by === 'cour' ? 0.9 : 1 });
        return;
      case 'ascenseur': {
        const ride = OWN_RIDE.base + OWN_RIDE.perFloor * floors;
        this.play('ascenseur_portes', 'ascenseur', to, { gain: 0.8, pitch: 1.15 });
        this.trips.set(TowerSounds.ME, { coming: false, by: 'ascenseur', from, to, go: now + 0.35, end: now + 0.35 + ride, mine: true, every: 1, stepIn: 0 });
        return;
      }
      case 'escalier':
        // Une volée : on monte d'un pas lourd, on descend plus vite.
        for (let i = 0, t = 0, up = to > from; i < 7; i++, t += up ? 0.2 : 0.155) this.play('pas_escalier', 'escalier', to, { delay: t, gain: 0.8 - 0.04 * i, pitch: up ? 0.94 + 0.018 * i : 1.04 - 0.018 * i });
        return;
      case 'echelle': {
        // Déjà dans la cour : l'échelle est au-dessus de lui, puis ses pieds touchent le sol.
        const count = Math.min(9, 3 + 2 * floors), at = tower?.yard ? this.space.place(tower.yard, 12) : undefined;
        for (let i = 0; i < count; i++) this.engine.play('echelon', { at, delay: i * 0.17, gain: 0.75 + (0.25 * i) / count, pitch: 1.06 - (0.12 * i) / count });
        this.engine.play('chute', { at, delay: count * 0.17 + 0.05, gain: 0.4 });
      }
    }
  }

  // --- Voisins ------------------------------------------------------------------------

  /** Qui l'on entend derrière sa porte. Un logement qu'on peut cambrioler ne ment jamais : pas un bruit s'il n'y a personne d'éveillé. */
  private neighbours(live: GameState, map: MapDef): Neighbour[] {
    const { plan } = this.open!, { hour } = clockOf(live.time.now), day = Math.floor(live.time.now / 1200), found: Neighbour[] = [];
    const evening = hour >= 18 || hour < 0.5, waking = hour >= 7.5 && hour < 23;
    for (const { id, home, open } of plan.flats) {
      if (id === this.space.flatAtEar || live.homes.active?.homeId === id && live.homes.active.enteredBy) continue;
      let telly: boolean, talk: boolean;
      if (open) {
        const awake = (live.mission?.units ?? []).filter((u) => u.faction === 'civil' && u.life === 'actif' && floorOf(u.pos) === plan.floor && this.space.flatAt(u.pos) === id)
          .filter((u) => { const mind = live.npc.minds[u.id]; return !!mind && !mind.asleep && mind.mode === 'calme'; }).length;
        talk = awake > 1;
        telly = awake > 0 && evening;
      } else {
        const mood = chance(`${id}:${day}`);
        telly = evening && mood < 0.55;
        talk = waking && mood > 0.6;
      }
      const pos = fromHome(map, home, cellCenter(home.door));
      if (telly) found.push({ key: id, pos, loop: 'tele_mur' });
      if (talk) found.push({ key: id, pos, loop: 'voix_mur' });
    }
    return found;
  }
  private updateWalls(gameDt: number, live: GameState | null, map: MapDef | null, hush: number): void {
    const { space } = this;
    this.scanIn -= gameDt;
    if (!live || !map || !this.open || !this.open.sheet.floor) {
      for (const w of this.walls) { w.key = null; w.loop.set(0); }
      this.scanIn = 0;
      return;
    }
    if (this.scanIn <= 0) {
      this.scanIn = SCAN_EVERY;
      const all = this.neighbours(live, map);
      for (const w of this.walls) {
        const near = all.filter((n) => n.loop === w.id).sort((a, b) => space.distance(a.pos) - space.distance(b.pos))[0];
        // Une autre porte : l'ancienne voix s'éteint d'abord.
        if (w.key && w.key !== near?.key) { w.key = null; continue; }
        if (near && !w.key && w.loop.idle) { w.key = near.key; w.pos = near.pos; }
      }
    }
    for (const w of this.walls) {
      if (!w.key) { w.loop.set(0); continue; }
      const at = space.place(w.pos, 3.5);
      w.loop.set(w.level * at.gain * hush * (this.alert ? 0.5 : 1), at.pan, Math.min(w.cutoff, at.cutoff));
    }
  }

  // --- Événements ------------------------------------------------------------------------

  /** Vrai si l'événement est traité ici. */
  onEvent(e: GameEvent, state: GameState, map: MapDef, batch: readonly GameEvent[]): boolean {
    const { engine, space } = this, now = state.time.now;
    switch (e.type) {
      case 'floor_changed': this.onFloor(e, state, map); return true;
      case 'floor_trip':
        this.told.set(e.by, now);
        if (this.open?.tower.id === e.towerId && !e.done) this.follow(e.unitId, e, now, state.homes.trips?.find((t) => t.unit.id === e.unitId)?.why === 'equipe');
        return true;
      case 'tower_door':
        if (e.change === 'reparee') return true;
        if (e.change === 'forcee') { engine.duck(0.4, 0.3); engine.play('porte_forcee', { at: space.place(e.pos, 18), pitch: 0.86 }); }
        // Quelqu'un entre ou sort : le joueur doit l'entendre, il n'a que huit secondes pour suivre.
        engine.play('porte_immeuble', { at: space.place(e.pos, 14), delay: e.change === 'suivie' ? 0 : 0.4, gain: e.change === 'forcee' ? 0.6 : 1 });
        return true;
      case 'guard_reacted': {
        const at = space.place(e.pos, 14);
        if (e.what === 'laisse') engine.play('dit_bonjour', { at });
        else if (e.what === 'refuse') engine.play('dit_colere', { at, pitch: 0.86, gain: 0.85 });
        // Son appel peut avoir déjà sonné dans la même image.
        else if (!batch.some((o) => o.type === 'call_started' && o.unitId === e.unitId)) engine.play('telephone', { at: { ...at, wet: 0 }, priority: 5 });
        return true;
      }
      case 'neighbour_heard': {
        const at = space.whereabouts(e.pos, 9), through = { ...at, gain: Math.max(0.35, at.gain), cutoff: Math.min(900, at.cutoff) };
        if (e.cause === 'porte') engine.play('porte_appartement', { at });
        else engine.play('toc_mur', { at: through });
        engine.play('voix_mur_plainte', { at: through, delay: e.cause === 'porte' ? 0.9 : 0.65 });
        // Il décroche : même sonorité que tous les témoins, à travers le mur mais sans doute possible.
        if (e.calls) engine.play('telephone', { at: { ...through, cutoff: 2600, wet: 0 }, delay: 1.5, priority: 5 });
        return true;
      }
      case 'noise_made': {
        if (e.cause !== 'ascenseur' && e.cause !== 'echelle') return false;
        const by = e.cause;
        if (now - (this.told.get(by) ?? -99) < TOLD_FOR || batch.some((o) => (o.type === 'floor_changed' || o.type === 'floor_trip') && o.by === by)) return true;
        engine.play(by === 'ascenseur' ? 'ascenseur_sonnette' : 'echelon', { at: space.place(e.pos), gain: Math.min(1, 0.4 + e.radius / 14) });
        return true;
      }
      default: return false;
    }
  }
}
