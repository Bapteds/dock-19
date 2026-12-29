/** Traduit les `GameEvent` en sons. Ne modifie jamais l'état. */
import type { Frame, Settings, UiSound } from '../app/api';
import { playerUnit } from '../core/player';
import { isVault } from '../core/player/heist';
import { PHONE_OPEN, V4_OPEN, unitById, vehicleById } from '../core/query';
import {
  RARITY_IDS, TICK_DT,
  type EntityId, type EventOf, type GameEvent, type GameState, type Item, type MapDef, type RarityId, type Unit, type Vec2,
} from '../core/types';
import { WEAPONS } from '../data';
import { AftermathSounds } from './aftermath';
import { Ambience } from './ambience';
import { Bulletin } from './bulletin';
import { CivicSounds } from './civic';
import { rand } from './dsp';
import { CrowdSounds } from './crowd';
import { Engine, type PlayOptions } from './engine';
import type { Bank } from './synth';
import { HomeSounds } from './home';
import { LifeSounds } from './life';
import { Music } from './music';
import { PhoneSounds } from './phone';
import { Pulse } from './pulse';
import { Sirens } from './sirens';
import { LOOT_SOUND, SHOT_SOUND, type SoundId } from './sounds';
import { Space } from './space';
import { Steps } from './steps';
import { TowerSounds } from './tower';
import { VenueSounds } from './venues';
import { VehicleSounds } from './vehicles';

/** Vitesse des balles, en m/s : l'impact arrive juste après le coup. */
const BULLET_SPEED = 330;
const NEAR_MISS = 1.7;
const MAX_IMPACTS = 3;
/** Ce que le chef reçoit perd ses aigus : un coup donné claque, un coup reçu cogne. */
const TAKEN_CUTOFF = 900;
/** Le temps de jeu file tant de fois plus vite que l'horloge : une peine passée en accéléré. */
const RUSH = 4;

/** Son prévu en temps de jeu : il attend pendant la pause et saute si l'homme tombe. */
interface Later { at: number; unitId: EntityId; sound: SoundId; gain: number; while?: (unit: Unit) => boolean }
const reloading = (unit: Unit) => unit.action === 'recharge';
const atTheDoor = (unit: Unit) => unit.vehicleId === null && unit.order?.type === 'monter';

/** Pendant un trajet passé : ce qui n'a pas de lieu, et le taxi lui-même. Dix pas de rue dans une image ne feraient qu'un vacarme. */
function isOfTheRide(e: GameEvent, batch: readonly GameEvent[]): boolean {
  if (e.type === 'taxi_changed') return true;
  if (e.type === 'vehicle_left') return batch.some((o) => o.type === 'taxi_changed' && o.vehicleId === e.vehicleId);
  return !('pos' in e || 'at' in e);
}
/** Répliques d'un gang qui ont un cri : ce que fait le groupe se comprend sans lire. `reach` de `space.place`. */
const CRIES: Partial<Record<EventOf<'bark'>['kind'], { sound: SoundId; reach: number; gain?: number }>> = {
  repere: { sound: 'sifflet', reach: 20, gain: 0.6 }, repli: { sound: 'cri_repli', reach: 28 }, repli_suite: { sound: 'cri_repli_suite', reach: 20 },
  bond: { sound: 'cri_bond', reach: 18 }, desordre: { sound: 'cri_desordre', reach: 24 },
};

export class Director {
  readonly engine: Engine;
  private readonly space = new Space();
  private readonly ambience: Ambience;
  private readonly music: Music;
  private readonly steps: Steps;
  private readonly vehicles: VehicleSounds;
  private readonly crowd: CrowdSounds;
  private readonly home: HomeSounds;
  private skipping = false;
  private readonly tower: TowerSounds;
  private readonly venues: VenueSounds;
  private readonly life: LifeSounds;
  private readonly pulse: Pulse;
  private readonly sirens: Sirens;
  private readonly civic: CivicSounds;
  private readonly aftermath: AftermathSounds;
  private readonly bulletin: Bulletin;
  private readonly phone: PhoneSounds;
  /** Prise de rue déjà annoncée. */
  private holding = false;
  private later: Later[] = [];
  private readonly lastGrunt = new Map<EntityId, number>();
  private state: GameState | null = null;
  private lastTime: number;
  private lastGameTime = 0;
  /** Intensité récente du combat, 0 à 1. */
  private heatOfBattle = 0;
  private bestLoot: { rarity: RarityId; delay: number } | null = null;

  constructor(private readonly ctx: BaseAudioContext, bank?: Bank) {
    this.engine = new Engine(ctx, bank);
    this.ambience = new Ambience(this.engine, this.space);
    this.music = new Music(this.engine);
    this.steps = new Steps(this.engine, this.space);
    this.vehicles = new VehicleSounds(this.engine, this.space);
    this.crowd = new CrowdSounds(this.engine, this.space);
    this.home = new HomeSounds(this.engine, this.space);
    this.tower = new TowerSounds(this.engine, this.space);
    this.venues = new VenueSounds(this.engine, this.space);
    this.life = new LifeSounds(this.engine, this.space, this.crowd);
    this.pulse = new Pulse(this.engine);
    this.sirens = new Sirens(this.engine, this.space);
    this.civic = new CivicSounds(this.engine);
    this.aftermath = new AftermathSounds(this.engine, this.space, this.crowd);
    this.bulletin = new Bulletin(this.engine, this.space, this.home);
    this.phone = new PhoneSounds(this.engine);
    this.lastTime = ctx.currentTime;
  }

  playUi(sound: UiSound): void {
    if (PHONE_OPEN && this.phone.press(sound, this.state)) return;
    this.engine.play(sound);
  }

  update(frame: Frame | null, listener: Vec2, settings: Settings): void {
    const { engine } = this;
    engine.prepare(3);
    const now = this.ctx.currentTime;
    const dt = Math.min(0.25, Math.max(0, now - this.lastTime));
    this.lastTime = now;

    const state = frame?.state ?? null;
    const gameTime = frame ? frame.state.time.now + frame.alpha * TICK_DT : 0;
    if (state !== this.state) {
      this.state = state;
      this.forgetCity(state);
      this.lastGameTime = gameTime;
    }
    const paused = state?.time.paused ?? false;
    const taxi = state?.phase === 'mission' && state.nav.taxi?.stage === 'roule' ? state.nav.taxi : null;
    // Peine passée en accéléré : le temps file, les bruits d'une heure ne doivent pas s'empiler.
    // « Passer le trajet » : `sim` joue autant de pas qu'il peut, parfois peu. La dernière image porte encore les bruits du chemin.
    const skipping = this.skipping || !!taxi?.skipping, rush = skipping || gameTime - this.lastGameTime > Math.max(0.5, dt * RUSH);
    this.skipping = !!taxi?.skipping;
    const gameDt = state?.phase === 'mission' ? Math.max(0, Math.min(skipping ? dt : 0.25, gameTime - this.lastGameTime)) : dt;
    this.lastGameTime = gameTime;

    this.civic.locate(frame);
    const ear = this.civic.ear ?? listener;
    this.space.update(ear);
    // Dans une maison, c'est sa place qui compte : la caméra, elle, déborde des murs.
    const me = (state && playerUnit(state)?.pos) ?? null;
    this.tower.locate(frame, me);
    this.home.locate(frame, me ?? ear);
    engine.setting(this.tower.setting ?? (this.space.inside ? 'maison' : taxi && playerUnit(state!)?.vehicleId === taxi.vehicleId ? 'taxi' : this.civic.setting));
    const after = state?.phase === 'bilan';
    engine.mix(
      { master: settings.masterVolume, sfx: settings.sfxVolume, music: settings.musicVolume },
      paused ? { gain: 0.5, cutoff: 420 } : after ? { gain: 0.6, cutoff: 1800 } : { gain: 1, cutoff: 20000 },
      paused ? { gain: 0.65, cutoff: 700 } : { gain: 0.85 * (1 - 0.75 * Math.max(this.home.radio, this.bulletin.speaking, this.venues.music)), cutoff: 20000 },
    );

    if (frame) {
      this.bestLoot = null;
      const events = skipping ? frame.events.filter((e) => isOfTheRide(e, frame.events)) : frame.events;
      for (const event of events) if (!this.tower.onEvent(event, frame.state, frame.map, frame.events) && !this.venues.onEvent(event, frame.state, frame.map)) this.onEvent(event, frame.state, frame.map, frame.events);
      if (PHONE_OPEN) for (const event of frame.events) this.phone.onEvent(event, frame.state);
      this.playLoot();
      this.playLater(frame.state, gameTime);
      // Avant la V4, la ville est toujours mouillée ; dans un lieu public, on marche au sec.
      const wet = !V4_OPEN ? 1 : this.civic.setting === 'salle' ? 0 : frame.state.city.weather.wet;
      this.steps.update(paused ? 0 : gameDt, frame, this.heatOfBattle, wet);
    }
    if (!paused) this.heatOfBattle *= Math.exp(-dt / 7);
    const live = state?.phase === 'mission' && !paused ? state : null;
    const outside = this.civic.place ? null : live;
    const still = skipping ? null : outside;
    this.vehicles.update(dt, outside, frame?.map ?? null, this.skipping);
    this.sirens.update(dt, still, frame?.map ?? null);
    this.aftermath.update(paused ? 0 : gameDt, still, frame?.map ?? null, ear);
    this.crowd.update(dt, still, this.heatOfBattle);
    this.home.listening = this.tower.alert;
    this.home.update(paused ? 0 : gameDt, frame, live);
    this.tower.update(paused ? 0 : gameDt, frame, live);
    this.venues.update(paused ? 0 : gameDt, frame, outside);
    this.bulletin.update(paused ? 0 : dt, frame, rush);
    this.civic.update(paused ? 0 : dt, frame, rush);
    if (PHONE_OPEN) this.phone.update(dt, state, this.heatOfBattle);
    // Une serrure s'écoute : la ville recule d'un pas.
    engine.bed((1 - 0.4 * this.heatOfBattle) * (this.tower.picking || skipping ? 0.6 : 1));
    this.ambience.update(dt, paused ? 0 : gameDt, frame, ear, this.music.tension, {
      sirens: this.sirens.police, density: this.vehicles.density, walled: this.civic.place !== null, rush,
    });
    this.pulse.update(paused ? 0 : gameDt, state);
    this.announceHold(state);
    this.music.hush = this.pulse.beating;
    this.music.update(dt, this.tensionOf(state));
  }

  private tensionOf(state: GameState | null): number {
    if (!state) return 0;
    const m = state.mission;
    if (state.phase !== 'mission' || !m) {
      const threatened = Object.values(state.streets).some((s) => s.attack?.warned);
      if (state.justice.trial) return 0.2;
      return state.phase === 'bilan' ? 0.05 : threatened ? 0.3 : state.police.heat > 45 ? 0.12 : 0;
    }
    const down = m.units.some((u) => u.faction === 'equipe' && u.life === 'a_terre') ? 0.1 : 0;
    const danger = this.heatOfBattle * 0.36 + state.police.level * 0.1 + state.police.heat * 0.001 + down;
    if (m.kind === 'sortie') {
      const threatened = Object.values(state.streets).some((s) => s.attack?.warned);
      // Chez quelqu'un : l'attente, puis l'urgence dès que la police est en route.
      const { active } = state.homes;
      const home = !active?.enteredBy ? 0 : active.policeAt !== null ? 0.42 : 0.16;
      const team = state.remote.missions.some((r) => r.alert) ? 0.12 : 0;
      return Math.min(1, (m.stage === 'approche' ? 0.08 : 0.3) + (threatened ? 0.2 : 0) + home + team + danger);
    }
    const stage = m.stage === 'approche' ? 0.24 : m.stage === 'fuite' ? 0.52 : 0.42;
    return Math.min(1, stage + danger);
  }

  /** Autre partie, ou autre ville : rien de l'ancienne ne doit sonner. */
  private forgetCity(state: GameState | null): void {
    this.forgetMission();
    this.ambience.reset();
    this.life.reset(state);
    this.civic.reset();
    this.aftermath.reset();
    this.bulletin.reset();
    this.phone.reset();
  }
  private forgetMission(): void {
    this.later = [];
    this.lastGrunt.clear();
    this.steps.reset();
    this.ambience.stopAlarms();
    this.home.reset();
    this.tower.reset();
    this.venues.reset();
    this.pulse.reset();
    this.holding = false;
    this.heatOfBattle = 0;
  }
  /** Mission lancée de la planque : la prise commence au premier pas dans la zone. En ville, c'est `action_started`. */
  private announceHold(state: GameState | null): void {
    const m = state?.phase === 'mission' ? state.mission : null;
    const held = m?.kind === 'prise' && Number(m.memo.tenue ?? 0) > 0;
    if (held && !this.holding && !m.sortie) this.engine.play('prise_debut', { priority: 5 });
    this.holding ||= held;
  }
  private isPlayer(state: GameState, id: EntityId | null): boolean {
    return id !== null && playerUnit(state)?.id === id;
  }
  private excite(amount: number): void {
    this.heatOfBattle = Math.min(1, this.heatOfBattle + amount);
  }
  private at(sound: SoundId, pos: Vec2, options: PlayOptions = {}, reach?: number): void {
    this.engine.play(sound, { ...options, at: this.space.place(pos, reach) });
  }
  private schedule(state: GameState, delay: number, unitId: EntityId, sound: SoundId, gain = 1, condition?: Later['while']): void {
    this.later.push({ at: state.time.now + delay, unitId, sound, gain, while: condition });
  }
  private playLater(state: GameState, gameTime: number): void {
    if (!this.later.length) return;
    this.later = this.later.filter((item) => {
      if (item.at > gameTime) return true;
      const unit = unitById(state, item.unitId);
      if (unit?.life === 'actif' && (!item.while || item.while(unit))) this.at(item.sound, unit.pos, { gain: item.gain });
      return false;
    });
  }
  private loot(items: readonly Item[], delay: number): void {
    for (const { rarity } of items) {
      if (!this.bestLoot || RARITY_IDS.indexOf(rarity) > RARITY_IDS.indexOf(this.bestLoot.rarity)) this.bestLoot = { rarity, delay };
      else this.bestLoot.delay = Math.max(this.bestLoot.delay, delay);
    }
  }
  /** Un seul son de butin par image : le plus rare. */
  private playLoot(): void {
    if (this.bestLoot) this.engine.play(LOOT_SOUND[this.bestLoot.rarity], { delay: this.bestLoot.delay, priority: 5 });
  }

  private onShot(e: EventOf<'shot'>, state: GameState): void {
    if (e.weapon === 'batte' || e.weapon === 'couteau') return;
    const place = this.space.place(e.from, 20);
    // Une arme au bonus « bruit » négatif sonne plus sourde.
    const loud = Math.min(1.1, Math.max(0.3, e.noise / WEAPONS[e.weapon].noise));
    const cutoff = loud < 0.95 ? 1200 + 9000 * loud * loud : 20000;
    this.engine.play(SHOT_SOUND[e.weapon], { at: place, gain: 0.45 + 0.55 * loud, cutoff });
    this.engine.duck(0.35 + 0.35 * place.gain);
    this.excite((e.weapon === 'fusil_pompe' || e.weapon === 'precision' ? 0.12 : 0.05) * Math.min(1, place.gain * 2.5));

    const shell: SoundId = e.weapon === 'fusil_pompe' ? 'douille_cartouche' : 'douille';
    if (e.weapon === 'fusil_pompe') {
      const ammo = unitById(state, e.shooterId)?.weapon.ammo ?? 1;
      if (ammo > 0) this.schedule(state, 0.42, e.shooterId, 'pompe');
    }
    if (e.weapon === 'precision') this.schedule(state, 0.75, e.shooterId, 'verrou');
    // Le revolver garde ses douilles ; le fusil de précision les rend au verrou.
    if (place.gain > 0.45 && e.weapon !== 'revolver') {
      const delay = e.weapon === 'fusil_pompe' ? 0.85 : e.weapon === 'precision' ? 1.25 : rand(0.32, 0.45);
      this.at(shell, e.from, { delay, pitch: e.weapon === 'fusil_assaut' ? 0.82 : e.weapon === 'precision' ? 0.72 : 1 });
    }

    // Gerbe de plombs : trois impacts suffisent, un par surface d'abord.
    const seen = new Set<string>();
    const impacts = [...e.impacts].sort((a, b) => Number(b.surface === 'corps') - Number(a.surface === 'corps'));
    let count = 0;
    for (const hit of impacts) {
      if (hit.surface === 'rien' || count >= MAX_IMPACTS) continue;
      const repeat = seen.has(hit.surface);
      if (repeat && hit.surface === 'corps') continue;
      seen.add(hit.surface);
      count++;
      const mine = hit.surface === 'corps' && this.isPlayer(state, hit.unitId);
      const delay = Math.hypot(hit.to.x - e.from.x, hit.to.z - e.from.z) / BULLET_SPEED + 0.004 + (repeat ? rand(0.006, 0.02) : 0);
      this.at(`impact_${hit.surface}`, hit.to, { delay, gain: repeat || mine ? 0.5 : 1, cutoff: mine ? TAKEN_CUTOFF : 20000 });
      if ((hit.surface === 'mur' || hit.surface === 'sol') && Math.random() < 0.1) this.at('ricochet', hit.to, { delay: delay + 0.005 });
    }

    // Balle ennemie qui frôle un des nôtres sans le toucher.
    if (e.faction === 'equipe') return;
    const team = state.mission?.units ?? [];
    for (const hit of e.impacts) {
      const target = team.find((u) => u.faction === 'equipe' && u.life === 'actif' && u.id !== hit.unitId && passes(e.from, hit.to, u.pos));
      if (!target) continue;
      this.at('balle_passe', target.pos, { delay: Math.hypot(target.pos.x - e.from.x, target.pos.z - e.from.z) / BULLET_SPEED });
      break;
    }
  }

  private grunt(unit: Unit | null, pos: Vec2, team: boolean): void {
    const now = this.ctx.currentTime;
    if (!unit || now - (this.lastGrunt.get(unit.id) ?? -9) < 0.8) return;
    this.lastGrunt.set(unit.id, now);
    const pitch = unit.model.startsWith('passante') ? 1.55 : 1 + ((unit.id * 7) % 5 - 2) * 0.04;
    this.at(team ? 'touche_equipe' : 'touche_autre', pos, { delay: 0.04, pitch });
  }

  private onReload(e: EventOf<'reload_started'>, state: GameState): void {
    if (e.weapon === 'fusil_pompe') {
      const unit = unitById(state, e.unitId);
      const shells = Math.max(1, Math.min(8, unit ? Math.min(unit.weapon.magSize - unit.weapon.ammo, unit.weapon.reserve || 8) : 5));
      for (let i = 0; i < shells; i++) this.schedule(state, e.duration * (0.1 + (0.8 * i) / shells), e.unitId, 'cartouche', 1, reloading);
    } else if (e.weapon === 'revolver') {
      this.schedule(state, e.duration * 0.08, e.unitId, 'chargeur_sort', 0.8, reloading);
      for (let i = 0; i < 4; i++) this.schedule(state, e.duration * (0.25 + 0.13 * i), e.unitId, 'cartouche', 0.8, reloading);
    } else {
      this.schedule(state, e.duration * 0.12, e.unitId, 'chargeur_sort', 1, reloading);
      this.schedule(state, e.duration * 0.62, e.unitId, 'chargeur_entre', 1, reloading);
    }
  }

  private onEvent(e: GameEvent, state: GameState, map: MapDef, batch: readonly GameEvent[]): void {
    const { engine } = this;
    switch (e.type) {
      // --- Combat
      case 'shot': return this.onShot(e, state);
      case 'dry_fire': return this.at('arme_vide', e.pos);
      case 'reload_started': return this.onReload(e, state);
      case 'reload_finished': return this.at(e.weapon === 'fusil_pompe' ? 'pompe' : e.weapon === 'revolver' ? 'barillet' : e.weapon === 'precision' ? 'verrou' : 'culasse', e.pos);
      case 'melee': {
        if (e.targetId !== null) this.excite(0.08);
        // Reçu par le chef : `unit_hit` donne le choc sourd, l'arme ne fait que l'accompagner.
        if (e.hit && this.isPlayer(state, e.targetId)) {
          if (e.weapon !== 'poings') this.at(e.weapon === 'couteau' ? 'coup_couteau' : 'coup_batte', e.targetPos, { gain: 0.4, cutoff: TAKEN_CUTOFF });
          return;
        }
        if (e.weapon === 'couteau') return e.hit ? this.at('coup_couteau', e.targetPos) : this.at('souffle_lame', e.pos);
        if (!e.hit) return this.at('souffle_batte', e.pos);
        if (e.weapon === 'batte') this.at('souffle_batte', e.pos, { gain: 0.6 });
        return this.at(e.weapon === 'poings' ? 'coup_poing' : 'coup_batte', e.targetPos, { delay: 0.01 });
      }
      case 'thrown': return this.at('lancer', e.from);
      case 'fire_started':
        this.excite(0.2);
        this.at('bris_verre', e.pos);
        engine.duck(0.35);
        return this.at('embrasement', e.pos, { delay: 0.05 });
      case 'unit_hit': {
        const team = e.faction === 'equipe';
        if (team) this.excite(0.1);
        if (this.isPlayer(state, e.unitId)) engine.play('coup_recu', { gain: 0.75 + 0.25 * Math.min(1, e.damage / 30) });
        if (team || Math.random() < 0.6) this.grunt(unitById(state, e.unitId), e.pos, team);
        return;
      }
      case 'unit_down':
        this.at('chute', e.pos, { delay: 0.12 });
        if (e.faction === 'equipe') engine.alert('alerte_chute', { delay: 0.1 });
        return;
      case 'unit_died':
        if (e.faction === 'equipe') engine.alert('mort_equipe');
        return;
      case 'unit_panicked': {
        const unit = unitById(state, e.unitId);
        if (unit?.faction === 'civil') return this.crowd.cry(e.pos, unit.model.startsWith('passante'), this.heatOfBattle);
        return this.grunt(unit, e.pos, false);
      }
      case 'smoke_started': return this.at('fumigene', e.pos);
      case 'heal_started': return this.at('soin', e.pos);
      case 'unit_stabilized': case 'unit_healed': case 'unit_revived':
        this.pulse.onEvent(e, state);
        // Les ennemis ne se soignent pas sous les oreilles du joueur.
        return unitById(state, e.unitId)?.faction === 'equipe' ? this.at('soigne', e.pos) : undefined;
      case 'unit_picked_up': case 'unit_dropped': return this.at('tissu', e.pos);
      case 'search_started': return this.at('fouille', e.pos);
      case 'order_given': return e.byPlayer ? engine.play('ordre') : undefined;
      case 'order_failed': return unitById(state, e.unitId)?.faction === 'equipe' ? engine.play('refus', { gain: 0.7 }) : undefined;

      // --- IA
      case 'enemy_spotted':
        if (unitById(state, e.unitId)?.faction === 'equipe') { this.excite(0.1); engine.alert('repere'); }
        return;
      case 'bark': {
        const cry = CRIES[e.kind];
        return cry && this.at(cry.sound, e.pos, { gain: cry.gain ?? 1 }, cry.reach);
      }
      case 'reinforcements_called': return this.at('sifflet', e.pos, {}, 25);
      case 'witness_reported': case 'crowd_reported': return engine.play('telephone', { at: { ...this.space.place(e.pos, 25), wet: 0 } });
      case 'gang_broken': return engine.play('progres');
      case 'boss_engaged': return engine.alert('chef', { delay: 0.2 });

      // --- Monde
      case 'mission_started':
        this.forgetMission();
        return engine.play(e.kind === 'sortie' ? 'porte' : 'mission');
      case 'action_started':
        this.holding = e.kind === 'prise';
        return e.kind === 'prise' ? engine.play('prise_debut', { priority: 5 }) : engine.play('mission');
      case 'action_ended':
        // Un son plus parlant part déjà dans la même image : rue prise ou défendue, action suivante, fin de sortie.
        if (batch.some((o) => o.type === 'street_captured' || o.type === 'street_defended' || o.type === 'action_started' || o.type === 'mission_ended')) return;
        return engine.play(e.outcome === 'victoire' ? 'progres' : 'depart');
      case 'objective_updated':
        // La rue prise a son propre signal, dans la même image.
        if (e.done && batch.some((o) => o.type === 'street_captured')) return;
        return e.done ? engine.play('progres') : undefined;
      case 'reinforcements_arrived':
        this.excite(0.15);
        if (e.faction === 'police') this.ambience.policeArrived(e.pos);
        else if (state.mission?.kind === 'prise' && this.holding) {
          engine.duck(0.3, 0.6);
          engine.play('renforts', { priority: 5, delay: 0.1 });
        }
        return this.at('portieres', e.pos, { delay: e.faction === 'police' ? 0.7 : 0 }, 25);
      case 'prop_added': return e.asset === 'voiture_police' ? this.at('freinage', e.pos, {}, 25) : undefined;
      case 'container_opened': {
        const box = state.mission?.containers.find((c) => c.id === e.containerId), kind = box?.kind ?? 'caisse';
        // Les portes bougent à l'écran dès que la fouille est finie : `render/heist.ts`, et `render/home.ts` pour la salle des coffres.
        if (kind === 'wagon') this.at('porte_wagon', e.pos, {}, 16);
        else if (kind === 'lot_encheres') this.at('ouvre_lot', e.pos);
        else if (kind === 'casier_banque') this.at('ouvre_coffre_fort', e.pos, { pitch: 1.4, gain: 0.6 });
        else if (box && isVault(state, map, box)) this.at('porte_coffre', e.pos, {}, 20);
        else this.at(kind === 'corps' ? 'tissu' : `ouvre_${kind}`, e.pos);
        if (e.loot.money > 0) engine.play('argent', { delay: 0.3, gain: 0.8 });
        return this.loot(e.loot.items, kind === 'coffre_fort' || kind === 'caisse_contrebande' || kind === 'caisse_fonds' ? 0.65 : 0.4);
      }
      case 'police_level_changed':
        if (e.to <= e.from) return engine.play('police_baisse');
        // Un appel abouti sonne déjà dans la même image : l'un explique l'autre, à la suite.
        return engine.alert('police_monte', { delay: batch.some((o) => o.type === 'call_stopped' && o.done) ? 1 : 0 });
      case 'mission_ended':
        this.later = [];
        this.ambience.stopAlarms();
        this.home.reset();
        return e.quiet ? engine.play('porte') : engine.play(e.outcome, { priority: 5 });
      case 'street_captured':
        // Prise sous les yeux du joueur : un signal léger. Au bilan ou à distance, la fanfare habituelle.
        if (batch.some((o) => o.type === 'action_ended' && o.kind === 'prise' && o.streetId === e.streetId)) return engine.play('prise_fin', { priority: 5 });
        return engine.play('jalon', { delay: state.phase === 'bilan' ? 1.6 : 0 });
      case 'street_defended': return engine.play('jalon', { delay: state.phase === 'bilan' ? 1.6 : 0 });
      case 'street_lost': return engine.play('depart');
      case 'street_attack_warning': return engine.alert('alarme');
      case 'bribe_paid': return engine.play('argent');
      case 'alarm_started':
        this.excite(0.15);
        engine.duck(0.5, 1.2);
        return this.ambience.alarmStarted(e.pos, e.duration);
      // Une rue prise sonne déjà dans la même image.
      case 'relay_opened': return engine.play('relais', { delay: batch.some((o) => o.type === 'street_captured') ? 1.5 : 0 });
      case 'district_controlled': return engine.play('victoire', { delay: batch.some((o) => o.type === 'street_captured') ? 2 : 0, priority: 5 });
      case 'district_lost': case 'shop_lost': return engine.play('depart');
      case 'shop_deal': return engine.play(e.accepted ? 'argent' : 'refus');
      case 'shop_called': return engine.alert('appel');

      // --- Ville
      case 'street_event_started': return engine.play('evenement');
      case 'clash_started': return engine.play('evenement', { pitch: 0.75 });
      case 'street_event_ended': return e.success ? engine.play('progres') : undefined;

      // --- Véhicules
      case 'lock_forced':
        for (let t = 0.15; t < e.duration - 0.2; t += rand(0.55, 0.95)) this.schedule(state, t, e.unitId, 'crochetage', rand(0.7, 1), atTheDoor);
        return;
      case 'vehicle_boarded':
        if (e.stolen && e.seat === 0 && vehicleById(state, e.vehicleId)?.model.startsWith('voiture_luxe')) this.ambience.carAlarmStarted(e.vehicleId, e.pos);
        return void this.vehicles.onEvent(e, state, this.heatOfBattle);
      case 'vehicle_exploded':
        this.excite(0.35 * this.space.place(e.pos, 30).gain);
        return void this.vehicles.onEvent(e, state, this.heatOfBattle);

      // --- Gestion
      case 'resources_changed':
        if (e.cause === 'recolte') return engine.play('recolte');
        return e.cause === 'mission' && e.delta.money > 0 ? engine.play('argent', { delay: 1.1 }) : undefined;
      case 'business_collected': return engine.play('recolte');
      case 'man_recruited': return engine.play('recrue');
      case 'man_left': return engine.play('depart', { delay: state.phase === 'bilan' ? 1.8 : 0 });
      case 'man_recovered': return engine.play('soigne');
      case 'skill_up': return engine.play('progres', { delay: state.phase === 'bilan' ? 2 : 0 });
      case 'loyalty_low': return engine.play('depart', { gain: 0.5, pitch: 0.89 });
      case 'payday': return engine.play(e.paid ? 'argent' : 'depart');
      case 'item_gained': return this.loot([e.item], state.phase === 'bilan' ? 1.5 : 0.05);
      case 'item_equipped': return engine.play('equipe');
      case 'item_dismantled': return engine.play('demonte');
      case 'bonus_rerolled': return engine.play('relance');
      case 'room_upgraded': case 'business_built': case 'business_upgraded': return engine.play('amelioration');
      case 'milestone_reached': return engine.play('jalon', { delay: state.phase === 'bilan' ? 2.6 : batch.some((o) => o.type === 'street_captured') ? 1.6 : 0.1, priority: 5 });
      case 'milestone_claimed': return engine.play('jalon_recu');

      // --- Simulation
      case 'pause_changed': return engine.play(e.paused ? 'pause' : 'reprise');
      case 'command_rejected': return engine.play('refus');
      case 'noise_made': {
        const unit = unitById(state, e.unitId);
        if (e.cause === 'pas' && unit && unit.faction !== 'equipe') return this.steps.onNoise(e, unit, this.heatOfBattle);
        return void (this.home.onEvent(e, state, batch) || this.life.onEvent(e, state, batch, this.heatOfBattle));
      }
      // V4. L'état garde la même adresse, mais c'est une autre ville.
      case 'city_left':
        this.forgetCity(state);
        engine.play('train', { gain: 0.9, priority: 4 });
        return engine.play('depart', { delay: 0.4 });
      default:
        if (e.type === 'home_alarm') this.excite(0.15);
        if (this.aftermath.onEvent(e, state) || this.civic.onEvent(e) || this.bulletin.onEvent(e)) return;
        if (this.home.onEvent(e, state, batch) || this.life.onEvent(e, state, batch, this.heatOfBattle)) return;
        if (!this.vehicles.onEvent(e, state, this.heatOfBattle)) this.crowd.onEvent(e, this.heatOfBattle);
    }
  }
}

/** Vrai si la trajectoire passe près de `p`, hors de ses deux extrémités. */
function passes(from: Vec2, to: Vec2, p: Vec2): boolean {
  const dx = to.x - from.x, dz = to.z - from.z;
  const length2 = dx * dx + dz * dz;
  if (length2 < 1) return false;
  const t = ((p.x - from.x) * dx + (p.z - from.z) * dz) / length2;
  // Un tir manqué peut s'arrêter juste devant l'homme.
  if (t < 0.15 || t > 1.15) return false;
  return Math.hypot(from.x + dx * t - p.x, from.z + dz * t - p.z) < NEAR_MISS;
}
