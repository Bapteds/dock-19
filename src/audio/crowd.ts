/** Foule : rumeur selon le nombre de passants proches, voix basses près d'un drame, course et cris quand elle panique. */
import type { GameEvent, GameState, Vec2, Walker } from '../core/types';
import { rand } from './dsp';
import { LoopVoice, Quota, type Engine } from './engine';
import type { Space } from './space';

const RANGE = 38;
/** Tour complet des passants dix fois par seconde : assez pour un niveau qui glisse. */
const SCAN_EVERY = 0.1;
/** Équivalent en passants tout proches au-delà duquel la rumeur ne monte plus. */
const FULL_TALK = 14;
const FULL_PANIC = 9;
const CRY_RANGE = 60;
/** V4. Curieux : à portée de voix d'un lieu où il s'est passé quelque chose. */
const ONLOOKER_RANGE = 15;
const FULL_WHISPER = 7;
const IDLE: readonly Walker['action'][] = ['attend', 'discute', 'fume', 'regarde', 'filme', 'telephone', 'assis'];

export class CrowdSounds {
  private readonly murmur: LoopVoice;
  private readonly panic: LoopVoice;
  private readonly whispers: LoopVoice;
  /** V4. Lieux d'un drame, tenus à jour par `aftermath.ts`. */
  scenes: readonly Vec2[] = [];
  /** V4. Humeur du quartier, -1 à 1 : là où l'on a peur, on parle peu. */
  mood = 0;
  private readonly cries = new Quota(4, 0.8);
  private scanIn = 0;
  private talk = { level: 0, pan: 0 };
  private fear = { level: 0, pan: 0 };
  private hush = { level: 0, pan: 0 };
  private barkIn = rand(6, 15);
  private hailIn = rand(5, 12);

  constructor(private readonly engine: Engine, private readonly space: Space) {
    this.murmur = new LoopVoice(engine, 'foule', engine.ambience, 0.5);
    this.panic = new LoopVoice(engine, 'panique', engine.ambience, 0.35);
    this.whispers = new LoopVoice(engine, 'murmure', engine.world, 0.6);
  }

  /** `state` null : pause, planque ou bilan. */
  update(dt: number, state: GameState | null, battle: number): void {
    if (!state) {
      this.talk.level = this.fear.level = this.hush.level = this.scanIn = 0;
      this.murmur.set(0);
      this.panic.set(0);
      this.whispers.set(0);
      return;
    }
    this.scanIn -= dt;
    this.barkIn -= dt;
    this.hailIn -= dt;
    if (this.scanIn <= 0) {
      this.scanIn = SCAN_EVERY;
      this.scan(state.crowd.walkers, battle);
    }
    this.murmur.set(0.2 * this.talk.level * (1 + 0.5 * Math.min(0, this.mood)), this.talk.pan, 5200);
    this.whispers.set(0.5 * this.hush.level * (1 - 0.6 * battle), this.hush.pan, this.space.sheltered ? 700 : 6000);
    this.panic.set(0.26 * this.fear.level, this.fear.pan, 7000);
  }

  private scan(walkers: readonly Walker[], battle: number): void {
    let talk = 0, talkPan = 0, fear = 0, fearPan = 0, hush = 0, hushPan = 0;
    let dog: Walker | null = null, runner: Walker | null = null, talker: Walker | null = null;
    for (const w of walkers) {
      const d = this.space.distance(w.pos);
      if (d > RANGE) continue;
      const near = (1 - d / RANGE) ** 1.5;
      const pan = this.space.pan(w.pos);
      if (w.dog && !dog) dog = w;
      if (w.action === 'fuit') {
        fear += near;
        fearPan += near * pan;
        if (Math.random() < 0.3) runner = w;
      } else if (this.onlooker(w)) {
        hush += near;
        hushPan += near * pan;
      } else if (w.fear < 0.3) {
        // Un passant seul se tait ; un groupe ou une terrasse parle.
        const chatty = w.action === 'discute' || w.action === 'telephone' || w.action === 'salue' ? 1.6 : w.action === 'assis' ? 1.1 : w.groupId !== null ? 1 : 0.35;
        talk += near * chatty;
        talkPan += near * chatty * pan;
        if (chatty > 1.2 && Math.random() < 0.3) talker = w;
      }
    }
    // Racine : dix personnes ne font pas dix fois plus de bruit qu'une.
    this.talk = { level: Math.sqrt(Math.min(1, talk / FULL_TALK)), pan: talk ? (talkPan / talk) * 0.6 : 0 };
    this.fear = { level: Math.sqrt(Math.min(1, fear / FULL_PANIC)), pan: fear ? (fearPan / fear) * 0.6 : 0 };
    this.hush = { level: Math.sqrt(Math.min(1, hush / FULL_WHISPER)), pan: hush ? (hushPan / hush) * 0.8 : 0 };
    if (dog && this.barkIn <= 0) {
      this.barkIn = rand(9, 26);
      this.engine.play('aboiement', { at: this.space.place(dog.pos), gain: 0.8 });
    }
    if (talker && this.hailIn <= 0 && battle < 0.2) {
      this.hailIn = rand(6, 16);
      this.engine.play('interpellation', { at: this.space.place(talker.pos, 9), pitch: talker.look.startsWith('passante') ? 1.6 : 1 });
    }
    if (runner && Math.random() < 0.05) this.cry(runner.pos, runner.look.startsWith('passante'), battle);
  }

  /** Arrêté près d'un drame : il parle bas. Seul, il se tait, d'où le niveau qui suit le nombre. */
  private onlooker(w: Walker): boolean {
    return this.scenes.length > 0 && IDLE.includes(w.action) && this.scenes.some((s) => Math.hypot(s.x - w.pos.x, s.z - w.pos.z) < ONLOOKER_RANGE);
  }

  cry(pos: Vec2, woman: boolean, battle: number, delay = 0): void {
    if (this.space.distance(pos) > CRY_RANGE || !this.cries.take(this.engine.ctx.currentTime)) return;
    this.engine.play(woman ? 'cri_femme' : 'cri_homme', { at: this.space.place(pos), delay, gain: rand(0.65, 1) * (1 - 0.45 * battle) });
  }

  onEvent(e: GameEvent, battle: number): boolean {
    if (e.type !== 'crowd_scared') return false;
    const voices = Math.min(4, 1 + Math.floor(e.count / 3));
    for (let i = 0; i < voices; i++) {
      this.cry({ x: e.pos.x + rand(-5, 5), z: e.pos.z + rand(-5, 5) }, Math.random() < 0.55, battle, 0.12 + i * rand(0.12, 0.3));
    }
    return true;
  }
}
