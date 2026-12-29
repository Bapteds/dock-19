/**
 * Lieux de tous les jours à l'oreille : foule, musique du LAGON, caisses, rideaux, port. Tout se relit à chaque image.
 * Tant que la carte n'a pas de lieu où entrer (`TowerDef.venue`), seuls le LAGON vu de la rue et le port s'entendent.
 */
import type { Frame } from '../app/api';
import { rectCenter } from '../core/query';
import type { EventOf, GameEvent, GameState, MapDef, Vec2, VenueKind } from '../core/types';
import { portGate } from '../core/traffic';
import { floorOf, isVenueOpen, sheetOf } from '../core/world';
import { VEHICLES, VENUES } from '../data';
import { rand } from './dsp';
import { LoopVoice, type Engine, type Placement } from './engine';
import type { SoundId } from './sounds';
import type { Space } from './space';

const GALERIE = 'terrasses_grande_galerie', LAGON = 'corniche_club_lagon', PORT = 'fonderies_capitainerie';
/** Mètres. */
const RANGE = { club: 70, galerie: 45, port: 120, shutter: 60 };
/** Foule de chaque lieu, et le bruit qui y revient : secondes entre deux. */
const INSIDE: Partial<Record<VenueKind, { loop: 'foule' | 'murmure'; level: number; sound?: SoundId; every: [number, number]; gain: number }>> = {
  galerie: { loop: 'foule', level: 0.24, sound: 'caisse_bip', every: [2.5, 6], gain: 0.7 },
  supermarche: { loop: 'murmure', level: 0.2, sound: 'caisse_bip', every: [0.7, 2.6], gain: 1 },
  restaurant: { loop: 'foule', level: 0.24, sound: 'terrasse', every: [2, 6], gain: 0.9 },
  boite: { loop: 'foule', level: 0.16, every: [9, 9], gain: 0 },
  sport: { loop: 'murmure', level: 0.18, every: [9, 9], gain: 0 },
  hotel: { loop: 'murmure', level: 0.16, every: [9, 9], gain: 0 },
  station: { loop: 'murmure', level: 0.1, sound: 'caisse_bip', every: [6, 16], gain: 0.8 },
  banque: { loop: 'murmure', level: 0.18, every: [9, 9], gain: 0 },
  hopital: { loop: 'murmure', level: 0.2, every: [9, 9], gain: 0 },
  salon_auto: { loop: 'murmure', level: 0.12, every: [9, 9], gain: 0 },
};
/** La salle des ventes : on parle bas, quelqu'un relance, et une fois sur quatre le maillet tombe. */
const AUCTION: NonNullable<(typeof INSIDE)['galerie']> = { loop: 'murmure', level: 0.26, sound: 'vente_relance', every: [4, 9], gain: 1 };
/** Le gros coup est sur la carte, dans ce lieu. */
const isAuction = (map: MapDef, id: string): boolean => map.sites.some((s) => s.towerId === id && s.spots.some((p) => p.kind === 'lot_encheres'));
/** Part de la foule entendue quand personne n'est encore là : le lieu respire. Trois quarts des clients suffisent à le remplir. */
const EMPTY = 0.2, FULL = 0.75;
/** Rideaux qui bougent ensemble : les plus proches seulement, l'un après l'autre. Les autres se fondent dans ceux-là. Secondes. */
const SHUTTERS = { heard: 4, apart: 0.34, reach: 14, forced: 42 };
/** Le quai au travail, autour de la capitainerie. */
const QUAY: readonly (readonly [SoundId, number])[] = [['conteneur', 4], ['treuil', 4], ['grincement', 2]];
/** Barrière et camion qui recule : `reach` de `space.place`, puis fondu jusqu'à `range` mètres. Un bip toutes les `every` secondes. */
const GATE = { reach: 9, range: 38 }, REVERSE = { reach: 9, range: 38, every: 0.78, speed: -0.25, mass: 3.5 };

export class VenueSounds {
  /** 0 à 1 : la musique du lieu remplace celle du jeu. */
  music = 0;
  private readonly club: LoopVoice;
  private readonly people: LoopVoice;
  private readonly water: LoopVoice;
  /** Rideaux annoncés à cette image : triés et joués ensemble. */
  private moving: { pos: Vec2; up: boolean }[] = [];
  private readonly gateMotor: LoopVoice;
  private gateMoved: 'monte' | 'descend' | null = null;
  private beepIn = 0;
  private map: MapDef | null = null;
  private doors = new Map<string, Vec2 | null>();
  private soundIn = 2;
  private quayIn = 3;
  private crowdId: 'foule' | 'murmure' = 'foule';

  constructor(private readonly engine: Engine, private readonly space: Space) {
    this.club = new LoopVoice(engine, 'lagon', engine.world, 0.2);
    this.people = new LoopVoice(engine, 'foule', engine.world, 0.5, true);
    this.gateMotor = new LoopVoice(engine, 'barriere_moteur', engine.world, 0.05);
    this.water = new LoopVoice(engine, 'fontaine', engine.world, 0.3, true);
  }
  reset(): void {
    this.soundIn = 2;
    this.quayIn = 3;
    this.moving = [];
    this.gateMoved = null;
    this.beepIn = 0;
  }

  /** Sa porte, ou le milieu du bâtiment s'il n'en a pas. null : pas sur cette carte. */
  private doorOf(map: MapDef, id: string): Vec2 | null {
    if (map !== this.map) { this.map = map; this.doors.clear(); }
    let door = this.doors.get(id);
    if (door === undefined) {
      const building = map.buildings.find((b) => b.id === id);
      door = map.towers.find((t) => t.id === id && t.venue)?.door ?? (building ? rectCenter(building.rect) : null);
      this.doors.set(id, door);
    }
    return door;
  }

  /** `live` null : pause, planque ou bilan. */
  update(gameDt: number, frame: Frame | null, live: GameState | null): void {
    const map = frame?.map ?? null, here = live ? this.space.venue : null;
    this.updateClub(live, map, here);
    this.updatePeople(gameDt, live, map, here);
    if (live && map) this.updateQuay(gameDt, live, map);
    this.updateGate(live, map);
    if (live) this.updateReverse(gameDt, live);
    this.playShutters();
  }

  /** Dans la rue : les basses seulement, à travers le mur. Dedans : tout. */
  private updateClub(live: GameState | null, map: MapDef | null, here: string | null): void {
    this.music = 0;
    const door = live && map && isVenueOpen(live, LAGON) ? this.doorOf(map, LAGON) : null;
    if (!door) return this.club.set(0);
    if (here === LAGON) {
      this.music = 1;
      return this.club.set(0.62, 0, 15000);
    }
    const gap = this.space.distance(door);
    if (gap > RANGE.club) return this.club.set(0);
    const wall = this.space.wall(door);
    this.club.set(0.34 * wall.gain * (16 / (16 + gap)) * Math.min(1, (RANGE.club - gap) / 25), this.space.pan(door) * 0.8, Math.min(wall.cutoff, 200 + 420 * Math.exp(-gap / 18)));
  }

  /** Ceux qui sont là et tranquilles, de 0 à 1. Un coup de feu : la rumeur tombe d'un coup. */
  private presence(live: GameState, id: string): number {
    const civils = (live.mission?.units ?? []).filter((u) => u.faction === 'civil' && u.life === 'actif' && floorOf(u.pos) === 0);
    if (!civils.length) return EMPTY;
    const calm = civils.filter((u) => (live.npc.minds[u.id]?.mode ?? 'calme') === 'calme').length;
    if (calm < civils.length / 2) return 0;
    return Math.max(EMPTY, Math.min(1, Math.sqrt(calm / Math.max(1, VENUES[id]!.clients * FULL))));
  }
  private updatePeople(gameDt: number, live: GameState | null, map: MapDef | null, here: string | null): void {
    const data = here ? VENUES[here] : undefined, sale = !!here && !!map && isAuction(map, here), look = sale ? AUCTION : data && INSIDE[data.kind];
    if (!live || !map || (here && !isVenueOpen(live, here))) { this.people.set(0); return this.water.set(0); }
    if (!here || !look) {
      this.water.set(0);
      // Devant la Galerie : une rumeur sort des portes.
      const door = isVenueOpen(live, GALERIE) ? this.doorOf(map, GALERIE) : null;
      if (!door || this.space.sheltered || this.space.distance(door) > RANGE.galerie) return this.people.set(0);
      const at = this.space.place(door, 7);
      this.hum('foule', 0.13 * at.gain * Math.min(1, (RANGE.galerie - this.space.distance(door)) / 15), at.pan, Math.min(1100, at.cutoff));
      return;
    }
    const share = this.presence(live, here);
    this.people.echo(0.3);
    this.hum(look.loop, look.level * share, 0, 7000);
    if (here === GALERIE) {
      const at = this.space.place(sheetOf(live, map)?.tower.center ?? this.doorOf(map, here)!, 7);
      this.water.echo(0.2);
      this.water.set(0.12 * at.gain, at.pan, at.cutoff);
    } else this.water.set(0);

    this.soundIn -= gameDt;
    if (this.soundIn > 0 || !look.sound) return;
    this.soundIn = rand(...look.every);
    if (share <= EMPTY / 2) return;
    // Celui qui mène la vente ne change pas de place.
    const hall = sale ? sheetOf(live, map) : null, till = hall ? hall.plan.venue?.counters[0]?.pos ?? hall.tower.center : this.till(live, map, look.sound === 'caisse_bip');
    if (!till) return;
    const at = this.space.place(till, sale ? 16 : 10), sold = sale && Math.random() < 0.25;
    this.engine.play(look.sound, { at, gain: look.gain * rand(0.6, 1), priority: 0 });
    if (sold) this.engine.play('vente_maillet', { at, delay: rand(2, 2.8), priority: 0 });
  }
  /** Une autre foule : l'ancienne s'éteint d'abord. */
  private hum(id: 'foule' | 'murmure', level: number, pan: number, cutoff: number): void {
    if (this.crowdId !== id) {
      this.people.set(0);
      if (!this.people.idle) return;
      this.crowdId = id;
      this.people.use(id, pan, cutoff);
    }
    this.people.set(level, pan, cutoff);
  }
  /** Une caisse au hasard, ou à défaut un comptoir. `busy` : seulement là où un client est servi ; personne, pas de bip. */
  private till(live: GameState, map: MapDef, busy: boolean): Vec2 | null {
    const open = sheetOf(live, map)!, counters = open.plan.venue?.counters ?? [], tills = counters.filter((c) => c.id.startsWith('caisse'));
    const served = busy ? new Set(Object.values(live.npc.minds).filter((m) => m.memo.sertA !== undefined).map((m) => m.memo.comptoir)) : null;
    const from = (tills.length ? tills : counters).filter((c) => !served || served.has(c.id));
    if (served && !from.length) return null;
    return from[Math.floor(Math.random() * from.length)]?.pos ?? open.tower.center;
  }

  /** Jamais deux charges à la suite trop vite, et rien la nuit : le quai fermé se reconnaît. */
  private updateQuay(gameDt: number, live: GameState, map: MapDef): void {
    const at = this.doorOf(map, PORT);
    if (!at || !isVenueOpen(live, PORT) || this.space.distance(at) > RANGE.port) return;
    this.quayIn -= gameDt;
    if (this.quayIn > 0) return;
    this.quayIn = rand(5, 13);
    let roll = rand(0, QUAY.reduce((sum, [, w]) => sum + w, 0));
    const [sound] = QUAY.find(([, w]) => (roll -= w) <= 0) ?? QUAY[0]!, turn = rand(0, Math.PI * 2), away = rand(12, 34);
    this.engine.play(sound, { at: this.space.place({ x: at.x + Math.cos(turn) * away, z: at.z + Math.sin(turn) * away }, 24), gain: rand(0.7, 1), priority: 0 });
  }

  /** Placé, et éteint en douceur au bord de sa portée. null : trop loin. */
  private near(pos: Vec2, { reach, range }: { reach: number; range: number }): Placement | null {
    const gap = this.space.distance(pos);
    if (gap >= range) return null;
    const at = this.space.place(pos, reach);
    return { ...at, gain: at.gain * Math.min(1, (range - gap) / 12) };
  }
  /** Le bras du port : son moteur tant qu'il bouge, puis la butée. */
  private updateGate(live: GameState | null, map: MapDef | null): void {
    // En pause, le mouvement reprendra : on n'oublie rien.
    if (!live || !map) return this.gateMotor.set(0);
    const gate = portGate(live, map), was = this.gateMoved, rect = gate && (gate.moving || was) ? map.objects.find((o) => o.id === gate.objectId)?.rect : undefined;
    this.gateMoved = gate?.moving ?? null;
    const at = rect ? this.near(rectCenter(rect), GATE) : null;
    if (!gate || !at) return this.gateMotor.set(0);
    // Il monte en forçant, il descend retenu.
    this.gateMotor.set(gate.moving ? 0.6 * at.gain : 0, at.pan, Math.min(3200, at.cutoff), gate.moving === 'descend' ? 0.86 : 1);
    if (was && !gate.moving) this.engine.play(gate.open >= 1 ? 'barriere_haut' : 'barriere_bas', { at });
  }
  /** Un poids lourd recule sans le joueur au volant : le plus proche bipe, un seul à la fois. */
  private updateReverse(gameDt: number, live: GameState): void {
    this.beepIn -= gameDt;
    if (this.beepIn > 0) return;
    let best: Placement | null = null;
    for (const v of live.traffic.vehicles) {
      if (v.mode !== 'circule' || !(v.speed < REVERSE.speed) || VEHICLES[v.model].mass < REVERSE.mass) continue;
      const at = this.near(v.pos, REVERSE);
      if (at && (!best || at.gain > best.gain)) best = at;
    }
    if (!best) return;
    this.beepIn = REVERSE.every;
    this.engine.play('recul_bip', { at: best });
  }

  /** Vrai si l'événement est traité ici. */
  onEvent(e: GameEvent, state: GameState, map: MapDef): boolean {
    switch (e.type) {
      case 'venue_changed': this.onChanged(e, state, map); return true;
      case 'shutter_moved':
        if (e.change !== 'force') { this.moving.push({ pos: e.pos, up: e.change === 'leve' }); return true; }
        // Toute la galerie l'entend, les vigiles aussi.
        this.engine.duck(0.4, 0.4);
        this.engine.play('rideau_force', { at: this.space.place(e.pos, SHUTTERS.forced) });
        return true;
      case 'venue_used': {
        if (!e.money) return true;
        this.engine.play(VENUES[e.venueId]?.kind === 'boite' ? 'billets' : 'caisse_paie', { at: this.space.place(e.pos, 16) });
        return true;
      }
      case 'display_car_taken':
        this.engine.duck(0.4, 0.5);
        this.engine.play('ouvre_vitrine_bijoux', { at: this.space.place(e.pos, 24), pitch: 0.72 });
        this.engine.play('rideau_baisse', { at: this.space.place(e.pos, 20), delay: 0.12, gain: 0.7, pitch: 1.2 });
        return true;
      case 'wreck_sold':
        this.engine.play('conteneur', { at: this.space.place(e.pos, 22), pitch: 1.15, gain: 1.4 });
        this.engine.play('argent', { delay: 0.7 });
        return true;
      default: return false;
    }
  }
  private onChanged(e: EventOf<'venue_changed'>, state: GameState, map: MapDef): void {
    const door = this.doorOf(map, e.venueId), inside = this.space.venue === e.venueId;
    if (!door || e.change === 'banni') return;
    if (e.change === 'ferme_bientot') {
      if (inside) this.engine.play('annonce_lieu', { at: { gain: 1, pan: 0, cutoff: 5000, wet: 1 } });
      return;
    }
    if (e.venueId === PORT) {
      if (this.space.distance(door) < RANGE.port) this.engine.play('sirene_port', { at: this.space.place(door, 40) });
      return;
    }
    const sound = e.change === 'ouvre' ? 'rideau_leve' : 'rideau_baisse';
    // Dedans, chaque boutique annonce le sien (`shutter_moved`). Ici, celui de la façade, ou du lieu sans rideau de boutique.
    if (inside && sheetOf(state, map)?.plan.venue?.shops.some((s) => s.shutter.length)) return;
    if (this.space.distance(door) < RANGE.shutter) this.engine.play(sound, { at: this.space.place(door, SHUTTERS.reach) });
  }
  private playShutters(): void {
    if (!this.moving.length) return;
    const near = this.moving.map((m) => ({ ...m, gap: this.space.distance(m.pos) })).filter((m) => m.gap < RANGE.shutter).sort((a, b) => a.gap - b.gap).slice(0, SHUTTERS.heard);
    near.forEach(({ pos, up }, i) => this.engine.play(up ? 'rideau_leve' : 'rideau_baisse', { at: this.space.place(pos, SHUTTERS.reach), delay: i * SHUTTERS.apart * rand(0.85, 1.15), pitch: 1 - 0.04 * i }));
    this.moving = [];
  }
}
