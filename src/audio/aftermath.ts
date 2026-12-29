/**
 * Suites d'un crime (V4) : le téléphone qui sonne dans le vide, le chien, les visiteurs à la porte, les secours au travail, les
 * curieux, l'enterrement. Rien ne s'entend de loin : le son n'apprend au joueur que ce qu'un passant entendrait.
 */
import { signsOf } from '../core/crime';
import { moodOf, personOf } from '../core/npc';
import { districtAt, inRect, rectCenter } from '../core/query';
import type { CaseFile, DiscoveryStage, EmergencyCall, EmergencyKind, EntityId, EventOf, GameEvent, GameState, MapDef, Vec2 } from '../core/types';
import { fromHome, homeById, streetHomesOf } from '../core/world';
import type { CrowdSounds } from './crowd';
import { rand } from './dsp';
import type { Engine, Placement, PlayOptions } from './engine';
import type { SoundId } from './sounds';
import type { Space } from './space';

const HEAR = 55;
const PHONE_RANGE = 42;
const DOG_RANGE = 60;
/** Une sonnerie toutes les 4,4 s tant que `signsOf` donne le signe : c'est lui qui raccroche et rappelle. */
const RING_EVERY = 4.4;
/** Il sonne et frappe avant de parler, d'entrer ou de crier. */
const AT_THE_DOOR = 3.4;
/** Ce que le mur d'une maison fermée retire à un téléphone. */
const SHUT = { gain: 0.6, cutoff: 1900 };
const FUNERAL_RANGE = 170;
/** Les coups de fil et la météo des visages n'ont pas besoin de chaque image. */
const SCAN_EVERY = 0.5;

type Sign = ReturnType<typeof signsOf>[number];

export class AftermathSounds {
  private signs: Sign[] = [];
  /** Secondes avant le prochain son de chaque signe. */
  private readonly timers = new Map<string, number>();
  private readonly stages = new Map<EntityId, DiscoveryStage>();
  private readonly working = new Map<EntityId, EmergencyCall>();
  /** Dernier visiteur à avoir sonné, et quand. */
  private rang = { id: '', clock: -99 };
  private clock = 0;
  private scanIn = 0;
  private radioIn = rand(4, 9);
  private funeral: { pos: Vec2; until: number; nextIn: number } | null = null;
  private known = new Set<EntityId>();

  constructor(private readonly engine: Engine, private readonly space: Space, private readonly crowd: CrowdSounds) {}

  reset(): void {
    this.signs = [];
    this.timers.clear();
    this.stages.clear();
    this.working.clear();
    this.scanIn = 0;
    this.funeral = null;
    this.known.clear();
    this.crowd.scenes = [];
    this.crowd.mood = 0;
  }
  private near(pos: Vec2, range = HEAR): boolean {
    return this.space.distance(pos) < range;
  }
  private at(sound: SoundId, pos: Vec2, options: PlayOptions = {}, reach?: number): void {
    if (this.near(pos)) this.engine.play(sound, { ...options, at: this.space.place(pos, reach) });
  }

  /** `state` null : pause, planque ou bilan. `ear` : là où l'on écoute. */
  update(gameDt: number, state: GameState | null, map: MapDef | null, ear: Vec2): void {
    if (!state || !map) {
      this.crowd.scenes = [];
      return;
    }
    if (gameDt <= 0) return;
    this.clock += gameDt;
    this.watchCrews(state);
    this.scanIn -= gameDt;
    if (this.scanIn <= 0) {
      this.scanIn = SCAN_EVERY;
      this.scan(state, map, ear);
    }
    for (const sign of this.signs) this.updateSign(sign, gameDt, map);

    // Radio des agents, tant qu'ils tiennent les lieux.
    const post = state.crime.calls.find((c) => c.status === 'sur_place' && TALK.includes(c.kind) && this.near(c.pos));
    this.radioIn -= gameDt;
    if (post && this.radioIn <= 0) {
      this.radioIn = rand(6, 15);
      this.at('talkie', post.pos, { gain: rand(0.6, 1) }, 11);
    }
    if (this.funeral) {
      this.funeral.nextIn -= gameDt;
      if (state.time.now > this.funeral.until) this.funeral = null;
      else if (this.funeral.nextIn <= 0) {
        this.funeral.nextIn = 14;
        if (this.near(this.funeral.pos, FUNERAL_RANGE)) this.engine.play('glas', { at: this.space.place(this.funeral.pos, 45) });
      }
    }
  }

  private scan(state: GameState, map: MapDef, ear: Vec2): void {
    const { crime, time } = state;
    this.signs = signsOf(state).filter((s) => (s.sign === 'telephone' && this.near(s.pos, PHONE_RANGE)) || (s.sign === 'chien' && this.near(s.pos, DOG_RANGE)))
      .sort((a, b) => this.space.distance(a.pos) - this.space.distance(b.pos)).slice(0, 3);
    const live = new Set(this.signs.map(keyOf));
    for (const key of this.timers.keys()) if (!live.has(key)) this.timers.delete(key);
    for (const c of crime.cases) if (c.known) this.known.add(c.id);
    // Un lieu où l'on s'attroupe : secours sur place, puis porte scellée ou fleurs.
    const mourned = (c: CaseFile) => c.status !== 'cache' && (c.aftermath.sealedUntil > time.now || c.aftermath.flowersUntil > time.now);
    this.crowd.scenes = [...crime.calls.filter((c) => c.status === 'sur_place'), ...crime.cases.filter(mourned)].map((c) => c.pos).filter((p) => this.near(p));
    this.crowd.mood = moodOf(state, districtAt(map, ear));
  }

  private updateSign(sign: Sign, dt: number, map: MapDef): void {
    const key = keyOf(sign), phone = sign.sign === 'telephone';
    const left = (this.timers.get(key) ?? rand(0.2, phone ? 0.8 : 5)) - dt;
    this.timers.set(key, left > 0 ? left : phone ? RING_EVERY : rand(4.5, 11));
    if (left > 0) return;
    if (!phone) {
      return this.engine.play('chien_inquiet', { at: this.indoorsOf(sign, map, 13), gain: rand(0.75, 1), pitch: 1 + ((sign.caseId * 7) % 5 - 2) * 0.05 });
    }
    this.engine.play('sonnerie_maison', { at: this.indoorsOf(sign, map, 13) });
  }
  /** Au milieu du logement : net quand on y est, derrière un mur depuis la rue. */
  private indoorsOf(sign: Sign, map: MapDef, reach: number): Placement {
    // `CaseFile.buildingId` est le nom du logement, ou celui de l'immeuble quand il n'y a pas de logement à visiter.
    const building = map.buildings.find((b) => b.id === sign.buildingId);
    const home = homeById(map, sign.buildingId) ?? streetHomesOf(map).find((h) => building && inRect(rectCenter(h.interior), building.rect));
    const pos = home ? fromHome(map, home, rectCenter(home.interior)) : sign.pos;
    const at = this.space.place(pos, reach);
    // La maison ouverte en ce moment : `space` connaît déjà ses murs.
    if (this.space.indoors(pos)) return at;
    return { ...at, gain: at.gain * SHUT.gain, cutoff: Math.min(at.cutoff, SHUT.cutoff) };
  }

  private isWoman(state: GameState, personId: string | null): boolean {
    return personId !== null && (personOf(state, personId)?.model.startsWith('passante') ?? false);
  }
  /** La simulation compte la visite en un instant : la suite attend qu'il ait fini de frapper. */
  private afterRing(personId: string | null): number {
    return personId === this.rang.id ? Math.max(0, AT_THE_DOOR - (this.clock - this.rang.clock)) : 0;
  }
  /** `emergency_left` arrive quand le véhicule est déjà loin : on écoute l'équipage remonter. */
  private watchCrews(state: GameState): void {
    for (const call of state.crime.calls) {
      if (call.status === 'sur_place') this.working.set(call.id, call);
      else if (call.status === 'repart' && this.working.delete(call.id)) {
        if (call.kind === 'ambulance') this.at('brancard', call.pos, { gain: 0.8 });
        this.at('portieres', call.pos, { delay: call.kind === 'ambulance' ? 1.8 : 0.6, gain: 0.8 }, 20);
      }
    }
    if (this.working.size > state.crime.calls.length) this.working.clear();
  }
  private onStep(e: EventOf<'case_step'>, state: GameState): void {
    const before = this.stages.get(e.caseId);
    this.stages.set(e.caseId, e.stage);
    if (e.stage !== 'trouve' || state.phase !== 'mission') return;
    // Appelée par un voisin inquiet, la police force la porte. Sinon, celui qui trouve crie.
    if (before === 'signalement') { this.at('toc_porte', e.pos); this.at('porte_forcee', e.pos, { delay: 1.6 }, 18); }
    else if (e.personId !== null) this.crowd.cry(e.pos, this.isWoman(state, e.personId), 0, 0.3 + this.afterRing(e.personId));
  }
  private onVisitor(e: EventOf<'person_acts'>, state: GameState): void {
    const pitch = this.isWoman(state, e.personId) ? 1.42 : 1, delay = this.afterRing(e.personId);
    switch (e.act) {
      case 'sonne': this.rang = { id: e.personId, clock: this.clock }; this.at('sonnette_porte', e.pos); return this.at('toc_porte', e.pos, { delay: 1.7 });
      case 'interroge': return this.at('dit_doute', e.pos, { pitch, delay }, 12);
      case 'appelle': return this.at('dit_telephone', e.pos, { pitch, delay: delay ? delay + 1.5 : 0 }, 12);
      case 'pleure': return this.at('sanglot', e.pos, { pitch: pitch > 1 ? 1.1 : 0.72 }, 10);
      case 'offre': this.at('dit_soulage', e.pos, { pitch }, 12); return this.at('terrasse', e.pos, { delay: 0.5, gain: 0.8 });
      case 'ferme': return this.at('volet', e.pos, { priority: 2 }, 16);
      case 'regarde': case 'evite': return;
    }
  }
  private onArrival({ kind, pos }: EventOf<'emergency_arrived'>): void {
    this.at('portieres', pos, { gain: 0.8 }, 20);
    if (kind === 'ambulance') this.at('brancard', pos, { delay: 1.3 });
    else if (kind === 'pompiers') this.at('lance_eau', pos, { delay: 2.2 }, 18);
    else if (kind === 'depanneuse') this.at('recul', pos, { delay: 1, priority: 2 }, 16);
    else this.at('talkie', pos, { delay: 1.2 });
  }

  /** Vrai si l'événement est traité ici. Les positions ne sonnent que pendant une sortie. */
  onEvent(e: GameEvent, state: GameState): boolean {
    const { engine } = this, out = state.phase === 'mission';
    switch (e.type) {
      case 'person_acts': if (out) this.onVisitor(e, state); return true;
      case 'case_step': this.onStep(e, state); return true;
      case 'emergency_arrived': if (out) this.onArrival(e); return true;
      case 'emergency_attacked': engine.alert('repere'); return true;
      case 'funeral_started': this.funeral = { pos: e.pos, until: e.until, nextIn: 0 }; return true;

      // --- Dossiers : seulement ceux que le joueur connaît
      case 'case_known': this.known.add(e.caseId); engine.play('note_carnet'); return true;
      case 'warrant_issued': if (this.known.has(e.caseId)) engine.alert('soupcon'); return true;
      case 'property_searched': engine.alert('soupcon'); engine.play(e.found ? 'depart' : 'police_baisse', { delay: 1.8 }); return true;
      case 'case_action_done': engine.play(e.success ? 'progres' : 'depart'); return true;
      case 'case_closed':
        if (this.known.delete(e.summary.id) && e.summary.byPlayer && (e.summary.outcome === 'classe' || e.summary.outcome === 'autre_coupable')) engine.play('police_baisse');
        return true;
      case 'stain_changed': if (!e.stained) engine.play('vetement'); return true;
      case 'case_opened': case 'case_reported': case 'case_progress': case 'trace_added': case 'trace_removed': case 'emergency_called': case 'emergency_left': return true;
      default: return false;
    }
  }
}

const TALK: readonly EmergencyKind[] = ['police', 'inspecteur', 'technique'];
const keyOf = (s: Sign) => `${s.caseId}:${s.sign}`;
