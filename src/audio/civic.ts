/** Lieux publics de la V4 : tribunal, commissariat, prison. Une ambiance par pièce, et les bruits qui n'arrivent que là. */
import type { Frame } from '../app/api';
import { civicOf, inRect, rectCenter } from '../core/query';
import { playerUnit } from '../core/player';
import type { CivicId, CivicRoomId, GameEvent, GameState, MapDef, Vec2 } from '../core/types';
import { civicLayout } from '../core/world';
import { rand } from './dsp';
import { LoopVoice, type Engine, type PlayOptions, type Setting } from './engine';
import type { SoundId } from './sounds';

/** `bed` : ton du lieu. `voices` : gens qui parlent au loin. `low` : gens qui chuchotent. */
interface Room { bed: number; voices: number; low: number; every: [number, number]; sounds: readonly (readonly [SoundId, number, number])[] }
const COURT: Room = { bed: 1, voices: 0, low: 0.22, every: [4, 10], sounds: [['toux', 4, 1], ['banc', 3, 1], ['papiers', 3, 0.7], ['ronde', 1, 0.4]] };
const STATION: Room = { bed: 0.8, voices: 0.2, low: 0, every: [4, 10], sounds: [['talkie', 4, 0.8], ['papiers', 3, 0.8], ['banc', 2, 0.6], ['ronde', 2, 0.6], ['porte_refermee', 2, 0.7]] };
const CELLS: Room = { bed: 1, voices: 0.2, low: 0, every: [5, 13], sounds: [['grille', 4, 0.42], ['trousseau', 4, 0.8], ['ronde', 4, 1], ['toux', 3, 0.7], ['interpellation', 2, 0.9]] };
const PRISON: Partial<Record<CivicRoomId, Room>> = {
  refectoire: { bed: 0.7, voices: 0.75, low: 0, every: [2, 6], sounds: [['terrasse', 6, 1], ['banc', 3, 0.9], ['interpellation', 3, 1], ['toux', 1, 0.8]] },
  cour: { bed: 0, voices: 0.5, low: 0, every: [4, 10], sounds: [['mouette', 6, 1], ['interpellation', 4, 1], ['grille', 1, 0.3], ['corne_brume', 1, 0.5]] },
  parloir: { bed: 0.7, voices: 0, low: 0.6, every: [6, 14], sounds: [['banc', 3, 0.8], ['toux', 2, 0.8], ['vibreur', 1, 0.35], ['trousseau', 2, 0.8]] },
  atelier_prison: { bed: 0.8, voices: 0.12, low: 0, every: [1.6, 4.5], sounds: [['outil', 4, 0.7], ['marteau', 4, 1.6], ['lime', 4, 1]] },
  infirmerie_prison: { bed: 0.6, voices: 0, low: 0.12, every: [6, 14], sounds: [['toux', 4, 0.8], ['trousseau', 2, 0.6], ['grille', 1, 0.25]] },
  poste_garde: { bed: 0.8, voices: 0.1, low: 0, every: [4, 10], sounds: [['talkie', 5, 1], ['trousseau', 4, 1], ['vibreur', 1, 0.4]] },
};

export class CivicSounds {
  /** Où l'on est, null en ville. */
  place: CivicId | null = null;
  /** Point d'écoute quand la caméra regarde ailleurs : procès, attente en cellule. */
  ear: Vec2 | null = null;
  setting: Setting = 'rue';
  private readonly court: LoopVoice;
  private readonly jail: LoopVoice;
  private readonly voices: LoopVoice;
  private readonly low: LoopVoice;
  private room: Room = COURT;
  /** Au-dessus de 0 : la salle murmure encore. */
  private stir = 0;
  private nextIn = 4;
  private answers = 0;

  constructor(private readonly engine: Engine) {
    this.court = new LoopVoice(engine, 'tribunal', engine.world, 0.8);
    this.jail = new LoopVoice(engine, 'prison', engine.world, 0.8);
    this.voices = new LoopVoice(engine, 'foule', engine.world, 0.8, true);
    this.low = new LoopVoice(engine, 'murmure', engine.world, 0.7, true);
  }
  reset(): void {
    this.answers = 0;
    this.stir = 0;
  }

  /** À appeler avant tout son placé : dit au reste où est l'oreille. */
  locate(frame: Frame | null): void {
    const state = frame?.state ?? null, inside = state && civicOf(state);
    this.ear = null;
    this.setting = 'rue';
    this.place = inside;
    if (!frame || !state) return;
    if (!inside) {
      const { kind } = state.player.status;
      // Procès : tout se joue par choix, sans scène. Cellule : il attend, ou laisse filer sa peine.
      this.place = kind === 'arrete' && state.justice.trial ? 'tribunal' : kind === 'prison' && state.justice.prison ? 'prison' : null;
      const def = frame.map.civics.find((c) => c.id === this.place);
      if (def) this.ear = rectCenter(def.interior);
    }
    if (!this.place) return;
    const id = inside && this.place === 'prison' ? this.roomOf(state, frame.map) : null;
    this.room = this.place === 'tribunal' ? COURT : this.place === 'commissariat' ? STATION : (id && PRISON[id]) || CELLS;
    this.setting = id === 'cour' ? 'cour' : 'salle';
  }
  private roomOf(state: GameState, map: MapDef): CivicRoomId | null {
    const me = playerUnit(state);
    if (!me || !map.civics.length) return null;
    return civicLayout('prison').rooms.find((r) => inRect(me.pos, r.rect))?.room ?? null;
  }

  /** `dt` nul en pause. `rush` : le temps file, seuls les fonds restent. */
  update(dt: number, frame: Frame | null, rush: boolean): void {
    const { place, room } = this;
    const waiting = this.ear !== null && place === 'prison' ? 0.6 : 1;
    this.stir *= Math.exp(-dt / 2.5);
    const inCourt = place === 'tribunal' || place === 'commissariat';
    this.court.set(inCourt ? 0.75 * room.bed : 0);
    this.jail.set(place === 'prison' ? 0.8 * room.bed * waiting : 0);
    this.voices.echo(this.setting === 'cour' ? 0.2 : 0.9);
    this.voices.set(place ? 0.24 * room.voices * waiting : 0, 0.15, this.setting === 'cour' ? 4200 : 1700);
    this.low.echo(0.7);
    this.low.set(place ? 0.34 * Math.min(1, room.low + this.stir) * waiting : 0, -0.2, 3600);
    if (!place || !frame || dt <= 0) return;

    const answers = frame.state.justice.trial?.choices.length ?? 0;
    if (answers > this.answers) { this.stir = 0.7; this.say('brouhaha', 0.6); }
    this.answers = answers;

    this.nextIn -= dt;
    if (this.nextIn > 0 || rush) return;
    this.nextIn = rand(...room.every);
    let roll = rand(0, room.sounds.reduce((sum, [, w]) => sum + w, 0));
    const [sound, , gain] = room.sounds.find(([, w]) => (roll -= w) <= 0) ?? room.sounds[0]!;
    this.say(sound, gain * rand(0.65, 1) * waiting, { at: { gain: 1, pan: rand(-0.7, 0.7), cutoff: rand(2200, 6000), wet: 1.3 }, priority: 1 });
  }
  private say(sound: SoundId, gain = 1, options: PlayOptions = {}): void {
    this.engine.play(sound, { gain, ...options });
  }

  /** Vrai si l'événement est traité ici. */
  onEvent(e: GameEvent): boolean {
    switch (e.type) {
      case 'trial_opened':
        this.answers = 0;
        this.say('porte_refermee', 1);
        this.say('brouhaha', 0.8, { delay: 0.5 });
        this.say('maillet', 1, { delay: 3 });
        return true;
      case 'trial_ended':
        this.stir = 1;
        this.say('maillet');
        this.say('brouhaha', 1, { delay: 0.9 });
        this.say(e.verdict === 'relaxe' ? 'prise_fin' : 'depart', e.verdict === 'amende' ? 0.7 : 1, { delay: 2, priority: 5 });
        return true;
      case 'prison_changed':
        switch (e.what) {
          // `player_status` a déjà fermé la cellule dans la même image.
          case 'entree': this.say('trousseau', 1, { delay: 2.4 }); break;
          case 'seance': this.say('vibreur', 0.8); this.say('grille', 1, { delay: 0.9 }); break;
          case 'fin_seance': this.say('grille'); break;
          // Une fin de séance l'a parfois précédée dans la même image : une grille, puis l'autre.
          case 'sortie': this.say('vibreur', 0.8, { delay: 1.6 }); this.say('grille', 1, { delay: 2.5 }); this.say('prise_fin', 0.8, { delay: 4, priority: 5 }); break;
          case 'evasion': case 'evasion_ratee':
            this.engine.duck(0.5, 1.5);
            this.say('sirene_prison');
            if (e.what === 'evasion_ratee') { this.say('sifflet', 1, { delay: 0.5 }); this.say('depart', 1, { delay: 1.6, priority: 5 }); }
            break;
        }
        return true;
      case 'prison_acted': {
        const done: Record<typeof e.act, SoundId | null> = {
          parler: 'dit_soulage', aider: 'dit_soulage', defier: 'dit_colere', travailler: 'outil', telephoner: 'telephone', recruter: 'recrue', preparer_evasion: 'lime', s_evader: null,
        };
        const sound = done[e.act];
        if (sound) this.say(sound, e.act === 'defier' ? 1 : 0.9);
        if (!e.success) this.say(e.act === 'defier' ? 'touche_equipe' : 'dit_colere', 0.8, { delay: 0.6 });
        return true;
      }
      default: return false;
    }
  }
}
