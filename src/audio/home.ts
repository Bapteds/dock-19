/**
 * Cambriolage à l'oreille : serrure, porte, fouille, perceuse, alarme, radio, appels. Suit `state.homes.active`.
 * Lit trois clés de `active.memo`, décrites dans `world/home/active.ts` : `entree`, `coffre`, `alarme_a`. Absentes, il se rabat
 * sur ce qu'il voit.
 */
import type { Frame } from '../app/api';
import { cellCenter, rectCenter, unitById } from '../core/query';
import {
  TICK_DT,
  type ActiveHome, type Cell, type EntityId, type EventOf, type FurnitureLoot, type GameEvent, type GameState, type GoodFamily, type HomeDef,
  type InteriorLayout, type MapDef, type Vec2,
} from '../core/types';
import { fromHome, homeById, inHome, interiorOf, needleAt } from '../core/world';
import { GOODS, HOMES } from '../data';
import { Alarm } from './alarm';
import { rand } from './dsp';
import { LoopVoice, type Engine, type PlayOptions } from './engine';
import type { SoundId } from './sounds';
import type { Space } from './space';

/** Ce qu'on entend tant qu'une main cherche, puis quand le meuble s'ouvre. */
const SEARCH: Record<FurnitureLoot, { hands: SoundId; open: SoundId }> = {
  rangement: { hands: 'fouille_mains', open: 'tiroir' },
  vetements: { hands: 'fouille_tissu', open: 'penderie' },
  electronique: { hands: 'fouille_mains', open: 'appareils' },
  bureau: { hands: 'fouille_mains', open: 'papiers' },
  cuisine: { hands: 'fouille_mains', open: 'placard' },
  vitrine: { hands: 'fouille_mains', open: 'ouvre_vitrine_bijoux' },
  caisse: { hands: 'fouille_mains', open: 'ouvre_caisse_enregistreuse' },
  coffre: { hands: 'fouille_mains', open: 'ouvre_coffre_fort' },
};
const TAKE: Record<GoodFamily, SoundId> = { bijoux: 'prend_bijou', electronique: 'prend_appareil', maison: 'prend_objet', art: 'prend_art' };
/** L'alarme sonne encore un peu après l'arrivée de la police. */
const ALARM_TAIL = 20;
const CALL_RANGE = 30;

const isTeam = (state: GameState, id: EntityId | null) => unitById(state, id)?.faction === 'equipe';

/** `<lieu>/0/<boutique>` : au rez-de-chaussée, il n'y a que des boutiques. */
const isShop = (homeId: string): boolean => homeId.includes('/0/');

export class HomeSounds {
  /** 0 à 1 : la radio s'entend, la musique du jeu lui laisse la place. */
  radio = 0;
  /** Quelqu'un arrive à l'étage (`tower.ts`) : les mains qui fouillent laissent entendre. */
  listening = false;
  /** V4. 0 à 1 : le journal parlé couvre la musique du poste (`bulletin.ts`). */
  bulletin = 0;
  private readonly tone: LoopVoice;
  private readonly radioLoop: LoopVoice;
  private readonly drill: LoopVoice;
  private readonly alarm: Alarm;
  private map: MapDef | null = null;
  private home: HomeDef | null = null;
  private layout: InteriorLayout | null = null;
  radioAt: Vec2 = { x: 0, z: 0 };
  /** Dernier état vu : ces changements n'ont pas d'événement. */
  private seen: { alarm: ActiveHome['alarm']; radio: boolean } | null = null;
  private enteredFor = 0;
  private inZone = false;
  private effortIn = 0;
  private handsIn = 0;
  private beepIn = 0;
  private readonly talkIn = new Map<EntityId, number>();

  constructor(private readonly engine: Engine, private readonly space: Space) {
    this.tone = new LoopVoice(engine, 'maison', engine.world, 0.4);
    this.radioLoop = new LoopVoice(engine, 'radio', engine.world, 0.1);
    this.drill = new LoopVoice(engine, 'perceuse', engine.world, 0.05);
    this.alarm = new Alarm(new LoopVoice(engine, 'alarme_maison', engine.world, 0.04), 0.8, 20);
  }

  reset(): void {
    this.alarm.stop();
    this.talkIn.clear();
    this.focus(null, null);
  }
  private focus(map: MapDef | null, id: string | null): void {
    if ((this.home?.id ?? null) === id) return;
    this.home = map ? homeById(map, id) : null;
    this.layout = map && this.home ? interiorOf(map, this.home.id) : null;
    this.seen = null;
    this.enteredFor = this.effortIn = this.handsIn = this.beepIn = 0;
    this.inZone = false;
    const shelf = this.layout?.furniture.find((f) => f.asset.startsWith('meuble_tv')) ?? this.layout?.furniture.find((f) => f.cover === 'basse');
    if (map && this.home) this.radioAt = fromHome(map, this.home, rectCenter(shelf?.rect ?? this.home.interior));
  }

  /** À appeler avant tout son placé : dit à `space` où sont les murs. `ear` : le personnage, sinon la caméra. */
  locate(frame: Frame | null, ear: Vec2): void {
    this.map = frame?.map ?? null;
    const active = frame?.state.phase === 'mission' ? frame.state.homes.active : null;
    this.focus(this.map, active?.homeId ?? null);
    const home = active?.enteredBy ? this.home : null;
    this.space.setRoom(this.map, home, home !== null && inHome(this.map!, home, ear));
  }

  private homeOf(id: string): HomeDef | null {
    return this.map ? homeById(this.map, id) : null;
  }
  /** Porte ou fenêtre à sa vraie place : un appartement est décrit dans le repère de son étage. */
  private spot(home: HomeDef, cell: Cell): Vec2 {
    return fromHome(this.map!, home, cellCenter(cell));
  }
  private at(sound: SoundId, pos: Vec2, options: PlayOptions = {}, reach?: number): void {
    this.engine.play(sound, { ...options, at: this.space.place(pos, reach) });
  }

  /** `gameDt` nul en pause. `live` null : pause, planque ou bilan. */
  update(gameDt: number, frame: Frame | null, live: GameState | null): void {
    const { space } = this;
    const active = live?.homes.active ?? null;
    this.tone.set(live && !space.venue && (space.inside || space.flatAtEar) ? 0.09 : 0);
    this.alarm.update(gameDt, space, live !== null);
    this.updateRadio(active);
    this.updateCalls(gameDt, live);
    if (!active || !frame || !live || !this.home) return this.drill.set(0);
    if (active.enteredBy) this.enteredFor += gameDt;
    this.updateLock(active, live.time.now + frame.alpha * TICK_DT);
    this.updateTask(gameDt, active, live);
    this.updateAlarm(gameDt, active, live.time.now);
  }

  private updateRadio(active: ActiveHome | null): void {
    const on = active?.radio === true && active.enteredBy !== null;
    if (active && this.seen && this.seen.radio !== active.radio) this.at('bouton_radio', this.radioAt);
    const place = this.space.place(this.radioAt, 9);
    this.radioLoop.set(on ? 0.6 * place.gain * (1 - 0.94 * this.bulletin) : 0, place.pan, Math.min(6000, place.cutoff));
    this.radio = on ? Math.min(1, place.gain * 1.3) : 0;
  }

  /** L'aiguille qui entre dans la zone fait un cran : on peut crocheter à l'oreille. */
  private updateLock({ lock, enteredBy }: ActiveHome, now: number): void {
    const inZone = lock !== null && enteredBy === null && Math.abs(needleAt(lock, now) - lock.center) <= lock.width / 2;
    if (inZone && !this.inZone) this.at('cran_serrure', this.spot(this.home!, this.home!.door));
    this.inZone = inZone;
  }

  private updateTask(gameDt: number, active: ActiveHome, state: GameState): void {
    const { task } = active;
    const unit = task && unitById(state, task.unitId);
    // Un index hors du plan : la main est dans le boîtier de l'alarme.
    const wires = task?.kind === 'fouille' && task.index < 0;
    const loot = task?.kind === 'fouille' ? (this.layout?.furniture[task.index]?.loot ?? 'rangement') : null;
    const drilling = unit != null && loot === 'coffre' && active.memo.coffre !== true && state.player.supplies.includes('perceuse');
    if (drilling) {
      const place = this.space.place(unit.pos, 14);
      // Le foret force, puis le métal cède.
      this.drill.set(0.5 * place.gain, place.pan, Math.min(8000, place.cutoff), 1 - 0.12 * Math.sin(task!.progress * Math.PI));
    } else this.drill.set(0);
    if (!task || !unit || gameDt <= 0) return;

    if (task.kind === 'entree') {
      this.effortIn -= gameDt;
      if (this.effortIn > 0 || active.lock) return;
      this.effortIn = rand(0.95, 1.4);
      const { door, window } = this.home!, way = active.memo.entree;
      if (way === 'cle') { this.effortIn = task.duration + 1; return this.at('cle', this.spot(this.home!, door)); }
      const byWindow = way === 'fenetre';
      this.at(byWindow ? 'force_fenetre' : 'coup_porte', this.spot(this.home!, byWindow ? window : door), { gain: 0.6 + 0.4 * task.progress });
    } else if (loot && !drilling) {
      this.handsIn -= gameDt;
      if (this.handsIn > 0) return;
      this.handsIn = rand(0.5, 1);
      this.at(wires ? 'crochetage' : SEARCH[loot].hands, unit.pos, { gain: rand(0.7, 1) * (this.listening ? 0.6 : 1) });
    }
  }

  private updateAlarm(gameDt: number, active: ActiveHome, now: number): void {
    const door = this.spot(this.home!, this.home!.door);
    const before = this.seen?.alarm;
    this.seen = { alarm: active.alarm, radio: active.radio };
    if (active.alarm === 'coupee') {
      this.alarm.stop();
      if (before && before !== 'coupee') this.at('alarme_coupee', door);
    } else if (active.alarm === 'sonne' && !this.alarm.ringing && active.policeAt !== null && now < active.policeAt + ALARM_TAIL - 1) {
      // Partie rechargée pendant que ça sonne.
      this.ring(door, active.policeAt, now);
    }
    // La centrale compte à voix haute, plus vite à la fin.
    const due = active.memo.alarme_a;
    const left = typeof due === 'number' ? due - now : HOMES.alarm.delay - this.enteredFor;
    if (active.alarm !== 'armee' || !active.enteredBy || left < -1) return;
    this.beepIn -= gameDt;
    if (this.beepIn > 0) return;
    this.beepIn = left < 4 ? 0.35 : 1;
    this.at('bip_alarme', door);
  }
  private ring(pos: Vec2, policeAt: number, now: number): void {
    this.alarm.ring(pos, Math.max(0, policeAt - now) + ALARM_TAIL);
  }

  /** Tant qu'un appel dure, on entend parler bas : c'est le temps qui reste pour l'arrêter. */
  private updateCalls(gameDt: number, live: GameState | null): void {
    if (!live) return;
    for (const mind of Object.values(live.npc.minds)) {
      if (!mind.call) { this.talkIn.delete(mind.unitId); continue; }
      const left = (this.talkIn.get(mind.unitId) ?? 0.75) - gameDt;
      this.talkIn.set(mind.unitId, left);
      if (left > 0) continue;
      this.talkIn.set(mind.unitId, rand(0.95, 1.4));
      const unit = unitById(live, mind.unitId);
      if (unit && this.space.distance(unit.pos) < CALL_RANGE) this.at('dit_telephone', unit.pos, { pitch: unit.model.startsWith('passante') ? 1.4 : 1 });
    }
  }

  private onOpened(e: EventOf<'furniture_opened'>): void {
    const loot = this.layout?.furniture[e.index]?.loot ?? 'rangement';
    this.at(SEARCH[loot].open, e.pos);
    if (e.money > 0) this.at('billets', e.pos, { delay: 0.35 });
    if (e.goods.some((g) => GOODS[g.kind].rare)) this.engine.play('butin_epique', { delay: 0.5 });
  }

  /** Vrai si l'événement est traité ici. `batch` : tous ceux de l'image. */
  onEvent(e: GameEvent, state: GameState, batch: readonly GameEvent[]): boolean {
    const { engine } = this;
    switch (e.type) {
      case 'lock_result': {
        const at = this.home ? this.space.place(this.spot(this.home, this.home.door)) : undefined;
        if (!e.hit) engine.play('crochet_rate', { at });
        // Chaque réussite monte d'un ton, jusqu'à l'ouverture.
        else engine.play('goupille', { at, pitch: 1 + 0.122 * Math.max(0, e.hits - 1) });
        if (e.open) engine.play('serrure_ouverte', { at, delay: 0.14 });
        return true;
      }
      case 'home_entered': {
        const home = this.homeOf(e.homeId);
        const cell = e.way === 'fenetre' ? home?.window : home?.door;
        const pos = home && cell ? this.spot(home, cell) : unitById(state, e.unitId)?.pos;
        // La porte de l'immeuble a son propre événement.
        if (!pos || (!home && batch.some((o) => o.type === 'tower_door'))) return true;
        // Le rideau d'une boutique a son propre événement.
        if (batch.some((o) => o.type === 'shutter_moved' && e.homeId === `${o.venueId}/0/${o.shopId}`)) return true;
        if (e.way === 'force') { engine.duck(0.4, 0.3); this.at('porte_forcee', pos, {}, 18); }
        else if (e.way === 'fenetre') this.at('fenetre_forcee', pos);
        // Boutique d'un lieu : pas de porte, un rideau, seulement si une serrure vient de céder. Sinon on y entre sans un bruit.
        else if (isShop(e.homeId)) { if (batch.some((o) => o.type === 'lock_result' && o.open)) this.at('rideau_leve', pos, { delay: e.way === 'crochetage' ? 0.35 : 0.1 }); }
        else this.at(home?.towerId ? 'porte_appartement' : 'porte_bois', pos, { delay: e.way === 'crochetage' ? 0.35 : 0.1 });
        return true;
      }
      case 'home_left': {
        // L'intérieur est déjà fermé dans l'état : on relit la carte.
        if (isShop(e.homeId)) return true;
        const home = this.homeOf(e.homeId);
        engine.play('porte_refermee', home ? { at: this.space.place(this.spot(home, home.door)) } : {});
        return true;
      }
      case 'furniture_opened': this.onOpened(e); return true;
      case 'good_taken': this.at(TAKE[GOODS[e.good.kind].family], e.pos); return true;
      case 'home_alarm': {
        const home = this.homeOf(e.homeId);
        engine.duck(0.5, 1.2);
        this.ring(home ? this.spot(home, home.door) : e.pos, e.policeAt, state.time.now);
        return true;
      }
      case 'demand_met':
        if (e.money > 0) this.at('billets', e.pos, { delay: 0.15 });
        return true;
      case 'call_started':
        // Même sonorité que les témoins de la rue : décrocher veut toujours dire la même chose.
        engine.play('telephone', { at: { ...this.space.place(e.pos, 25), wet: 0 }, priority: 5 });
        return true;
      case 'call_stopped':
        this.talkIn.delete(e.unitId);
        if (e.done) engine.alert('appel_abouti');
        else this.at('combine_tombe', e.pos);
        return true;
      case 'noise_made': return this.onNoise(e, state, batch);
      default: return false;
    }
  }

  /** Quelqu'un rentre : net malgré la pluie. Sonne à la porte même, dans le mur, donc sans être étouffé. */
  private residentDoor(pos: Vec2): void {
    const door = this.home && this.spot(this.home, this.home.door);
    this.engine.duck(0.35, 1.1);
    this.engine.play('porte_habitant', { at: this.space.whereabouts(door && Math.hypot(door.x - pos.x, door.z - pos.z) < 3 ? door : pos, 16) });
  }

  /** Bruits sans autre événement. Le rayon, déjà réduit par la nuit, la pluie et la radio, règle le niveau. */
  private onNoise(e: EventOf<'noise_made'>, state: GameState, batch: readonly GameEvent[]): boolean {
    const gain = Math.min(1, 0.35 + e.radius / 18);
    const has = (type: GameEvent['type']) => batch.some((o) => o.type === type);
    switch (e.cause) {
      case 'porte': if (has('tower_door')) return true;
        if (!isTeam(state, e.unitId)) { this.residentDoor(e.pos); return true; }
        if (!has('home_entered') && !has('home_left')) { this.effortIn = 1.2; this.at('coup_porte', e.pos, { gain }); } return true;
      case 'fenetre': if (!has('home_entered')) { this.effortIn = 1.2; this.at('force_fenetre', e.pos, { gain }); } return true;
      case 'outil':
        // Perceuse : déjà en boucle. Crochetage : `lock_result` a sonné, sauf si la serrure casse, bien plus fort.
        if (this.drill.idle && (!has('lock_result') || e.radius > HOMES.entry.crochetage.noise)) this.at('outil', e.pos, { gain });
        return true;
      case 'chute': if (!has('unit_down') && !has('unit_died')) this.at('chute', e.pos, { gain }); return true;
      // `pas` : steps.ts, calé sur la foulée. `fouille` : updateTask. `cri` : people.ts.
      case 'pas': case 'fouille': return true;
      default: return false;
    }
  }
}
