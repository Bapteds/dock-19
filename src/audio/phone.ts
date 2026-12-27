/**
 * Sons du téléphone : sonneries, vibreur, appels, messages, écran. Propriétaire : dev-son. Appelé seulement si `PHONE_OPEN`.
 * Ce qui dure (sonnerie, attente) se lit dans `state.phone.call` à chaque image : rien à arrêter à la main.
 */
import type { UiSound } from '../app/api';
import { rainOf } from '../core/city/rhythm';
import { isPhoneOut } from '../core/phone/read';
import { V4_OPEN } from '../core/query';
import type { EntityId, GameEvent, GameState, PhoneCall } from '../core/types';
import { rand } from './dsp';
import { Glide, type Engine } from './engine';
import type { PhoneLoopId } from './phone-sounds';
import type { SoundId } from './sounds';

/** Dans l'ordre de `settings.ringtone`. */
const RINGTONES: readonly PhoneLoopId[] = ['tel_sonnerie_pouls', 'tel_sonnerie_verre', 'tel_sonnerie_bois', 'tel_sonnerie_souffle'];
/** Niveau de chaque boucle : réglé pour qu'elles s'entendent autant l'une que l'autre. */
const LEVEL: Record<PhoneLoopId, number> = {
  tel_sonnerie_pouls: 0.105, tel_sonnerie_verre: 0.155, tel_sonnerie_bois: 0.26, tel_sonnerie_souffle: 0.08, tel_vibreur: 0.14, tel_attente: 0.08,
};
/** Une averse demande un peu plus de sonnerie qu'une nuit sèche. */
const RAIN_BOOST = 0.5;
/** Dans la poche : le tissu prend un peu d'aigu et de niveau. */
const POCKET = { gain: 0.85, cutoff: 5200 };
/** Part retirée au plus fort d'un combat. */
const BATTLE_CUT = 0.6;
/** Coupure nette, sans claquement : inaudible en 25 ms. */
const CUT = 0.004;
const CRACKLE = { first: [0.6, 1.4], every: [3, 7] } as const;
/** L'écouteur est à une oreille. */
const EAR = { gain: 1, pan: 0.25, cutoff: 20000, wet: 0 };

/** Boucle qui part de son début et s'arrête net. Rien n'existe tant que rien ne sonne. */
class Ringer {
  id: PhoneLoopId | null = null;
  private bus: { input: BiquadFilterNode; cutoff: Glide; level: Glide } | null = null;
  private now: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  constructor(private readonly engine: Engine) {}

  /** `once` : un seul tour, pour essayer. */
  play(id: PhoneLoopId, level: number, cutoff: number, once = false): void {
    const { ctx } = this.engine, bus = (this.bus ??= this.build());
    // Rien ne sonne encore : le niveau se pose d'un coup, il ne glisse pas depuis l'appel d'avant.
    if (this.id === null) { bus.level.jump(level); bus.cutoff.jump(cutoff); } else { bus.level.to(level, 0.15); bus.cutoff.to(cutoff, 0.1); }
    if (id === this.id) return;
    this.stop();
    const buffer = this.engine.loopBuffer(id);
    if (!buffer) return;
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = !once;
    source.connect(gain).connect(bus.input);
    source.onended = () => { gain.disconnect(); if (this.now?.source === source) { this.now = null; this.id = null; } };
    source.start();
    this.now = { source, gain };
    this.id = id;
  }
  stop(): void {
    this.id = null;
    if (!this.now) return;
    const { source, gain } = this.now, t = this.engine.ctx.currentTime;
    gain.gain.setTargetAtTime(0, t, CUT);
    source.stop(t + CUT * 8);
    this.now = null;
  }
  private build() {
    const { ctx, close, yielding } = this.engine;
    const input = ctx.createBiquadFilter(), level = ctx.createGain(), aside = ctx.createGain();
    input.Q.value = 0.5;
    input.connect(level).connect(aside).connect(close);
    // Un tir ou une alerte passe devant.
    yielding.push(aside.gain);
    return { input, cutoff: new Glide(input.frequency, ctx, 20000), level: new Glide(level.gain, ctx, 0) };
  }
}

export class PhoneSounds {
  private readonly ringer: Ringer;
  private battle = 0;
  private stage: { id: EntityId; is: PhoneCall['stage'] } | null = null;
  /** Dernier appel dont on a déjà entendu qu'il reste sans réponse. */
  private unanswered: EntityId | null = null;
  private crackleIn = 0;
  /** Réglages au passage d'avant. null : autre partie, rien à faire essayer. */
  private tried: { ringtone: number; silent: boolean } | null = null;
  private previewing = false;

  constructor(private readonly engine: Engine) {
    this.ringer = new Ringer(engine);
  }

  /** Autre partie, autre ville, retour au menu. */
  reset(): void {
    this.ringer.stop();
    this.stage = this.unanswered = this.tried = null;
    this.previewing = false;
    this.battle = 0;
  }

  /** Appui sur l'écran : tant qu'il est en main, un geste du joueur sonne comme un doigt sur le verre. Vrai si c'est fait. */
  press(sound: UiSound, state: GameState | null): boolean {
    if (sound === 'refus' || sound === 'survol' || sound === 'argent' || !state || !isPhoneOut(state)) return false;
    // Hors d'un geste, c'est une annonce du jeu : elle garde son son.
    if (typeof window === 'undefined' || !window.event) return false;
    this.play('tel_touche');
    return true;
  }

  onEvent(e: GameEvent, state: GameState): void {
    switch (e.type) {
      case 'phone_moved':
        // La sortie se termine ou on l'arrête : la scène a déjà ses sons.
        if (e.cause === 'fin' || e.cause === 'arret') return;
        return this.play(e.out ? 'tel_sort' : 'tel_range', e.cause === 'joueur' ? 1 : 0.6);
      case 'phone_power_changed': return this.play(e.on ? 'tel_allume' : 'tel_eteint');
      case 'phone_battery': return e.level === 'faible' ? this.play('tel_batterie') : undefined;
      case 'phone_call_started': return this.ear('tel_decroche');
      case 'phone_call_ended':
        if (e.outcome === 'fini') return this.ear('tel_fin');
        if (e.outcome === 'refuse') return this.play('tel_refuse');
        // Manqué : la sonnerie qui s'arrête suffit.
        return e.outcome === 'sans_reponse' ? this.noAnswer(e.callId) : undefined;
      case 'phone_message':
        if (e.from === 'moi') return this.play('tel_envoye');
        return this.play(e.silent || state.phone.settings.silent ? 'tel_recu_vibre' : 'tel_recu', e.calm ? 0.7 : 1);
      case 'phone_line_watched': return e.sign === 'gresillement' ? this.ear('tel_gresille', 1.3) : undefined;
      case 'phone_photo_taken': return this.play('tel_photo');
      default:
    }
  }

  /** À chaque image. `battle` : intensité récente du combat, 0 à 1. */
  update(dt: number, state: GameState | null, battle: number): void {
    this.battle = battle;
    if (!state || state.phase === 'bilan') return this.ringer.stop();
    const { phone } = state, { call, settings } = phone, { paused } = state.time;

    if (!call) this.stage = null;
    else {
      if (this.stage?.id !== call.id || this.stage.is !== call.stage) {
        if (call.stage === 'sans_reponse') this.noAnswer(call.id);
        if (call.stage === 'sonne' && call.direction === 'sortant') this.ear('tel_compose');
        this.stage = { id: call.id, is: call.stage };
        this.crackleIn = rand(...CRACKLE.first);
      }
    }
    const { tried } = this, ringtone = this.ringtone(settings.ringtone);
    const wants = tried !== null && !call && (tried.ringtone !== settings.ringtone || tried.silent !== settings.silent);
    if (!tried || tried.ringtone !== settings.ringtone || tried.silent !== settings.silent) this.tried = { ringtone: settings.ringtone, silent: settings.silent };

    // Rangé pendant qu'il sonnait (`memo.tu`), il se tait jusqu'au bout, même après un rechargement.
    if (call?.stage === 'sonne' && phone.memo.tu !== call.id) {
      if (paused) return this.ringer.stop();
      if (this.previewing) { this.previewing = false; this.ringer.stop(); }
      const id = call.direction === 'sortant' ? 'tel_attente' : settings.silent ? 'tel_vibreur' : ringtone;
      return this.ring(id, state, id !== 'tel_attente');
    }
    // Un réglage qu'on change se fait entendre une fois, même en pause.
    if (wants) {
      this.ringer.stop();
      this.ring(settings.silent ? 'tel_vibreur' : ringtone, state, true, true);
      this.previewing = true;
      return;
    }
    if (this.previewing && !call && phone.out) return;
    this.previewing = false;
    this.ringer.stop();
    if (call?.stage === 'parle' && !paused) this.crackle(dt, state, call);
  }

  private ringtone(index: number): PhoneLoopId {
    return RINGTONES[index % RINGTONES.length] ?? RINGTONES[0]!;
  }
  private ring(id: PhoneLoopId, state: GameState, around: boolean, once = false): void {
    const pocket = around && !state.phone.out ? POCKET : { gain: 1, cutoff: 20000 };
    const rain = V4_OPEN && state.phase === 'mission' && around ? 1 + RAIN_BOOST * Math.min(1, rainOf(state)) : 1;
    this.ringer.play(id, LEVEL[id] * pocket.gain * rain * this.calm, pocket.cutoff, once);
  }
  /** Le signe a été montré : la ligne craque de temps en temps pendant qu'on parle. */
  private crackle(dt: number, { phone }: GameState, call: PhoneCall): void {
    const device = call.model === 'jetable' ? phone.burner : phone.main;
    if (!device?.signs.includes('gresillement')) return;
    this.crackleIn -= dt;
    if (this.crackleIn > 0) return;
    this.crackleIn = rand(...CRACKLE.every);
    this.ear('tel_gresille', rand(0.7, 1));
  }
  private noAnswer(callId: EntityId): void {
    if (this.unanswered === callId) return;
    this.unanswered = callId;
    this.ear('tel_sans_reponse');
  }

  /** Un combat passe devant tout ce que fait le téléphone. */
  private get calm(): number {
    return 1 - BATTLE_CUT * this.battle;
  }
  private play(id: SoundId, gain = 1): void {
    this.engine.play(id, { gain: gain * this.calm });
  }
  private ear(id: SoundId, gain = 1): void {
    this.engine.play(id, { gain: gain * this.calm, at: EAR });
  }
}
