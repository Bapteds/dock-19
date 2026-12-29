/**
 * Graphe Web Audio fixe : bus, réverbération, sortie, et un nombre fini de voix permanentes.
 * Jouer un son ne crée qu'une source éphémère, libérée par le navigateur à la fin.
 *
 * météo, quartier, foule, moteurs -> fond (s'efface sous les tirs et les alertes) -> murs (selon le lieu) -> monde
 * voix du monde + sirènes, feux, alarmes -> monde -> étouffoir -> volume effets --+
 * interface ----------------------------------> volume effets -----+-> compresseur -> écrêteur doux -> général
 * notes -> musique -> étouffoir -> volume musique -----------------+
 */
import { PHONE_OPEN } from '../core/query';
import { midi, rand } from './dsp';
import type { SoundDef } from './kit';
import { PHONE_LOOPS, PHONE_SOUNDS } from './phone-sounds';
import {
  LOOPS, LOOP_IDS, NOTES, NOTE_IDS, SOUNDS, SOUND_IDS, hallImpulse, roomImpulse, streetImpulse,
  type LoopId, type NoteId, type SoundId,
} from './sounds';
import { Bank, type Job } from './synth';
import { isTower } from './tower-sounds';
import { isHeistSound } from './heist-sounds';
import { isTurfSound } from './turf-sounds';
import { isVenueSound } from './venue-sounds';

/** Jamais entendu dès l'ouverture du jeu : calculé en dernier. */
const isLate = (id: string) => isTower(id) || isVenueSound(id) || isTurfSound(id) || isHeistSound(id);

/** Tout ce qu'il faut calculer, le plus urgent d'abord, les immeubles et les lieux en dernier. Téléphone fermé : ses sons ne sont même pas calculés. */
export function soundJobs(): Job[] {
  const useful = (id: string) => PHONE_OPEN || !(id in PHONE_SOUNDS || id in PHONE_LOOPS), soon = (id: string) => useful(id) && !isLate(id);
  const each = (ids: readonly SoundId[]) => ids.flatMap((id) => Array.from({ length: SOUNDS[id].variants }, (_, variant): Job => ({ kind: 'son', id, variant })));
  const loop = (id: LoopId): Job => ({ kind: 'boucle', id });
  const sounds = SOUND_IDS.filter(soon).sort((a, b) => Number(b === 'clic') - Number(a === 'clic') || SOUNDS[b].priority - SOUNDS[a].priority);
  const loops = LOOP_IDS.filter(soon).map(loop);
  return [
    { kind: 'son', id: 'clic', variant: 0 }, ...loops.slice(0, 3), ...NOTE_IDS.map((id): Job => ({ kind: 'note', id })), ...each(sounds).slice(1), ...loops.slice(3),
    ...each(SOUND_IDS.filter(isLate)), ...LOOP_IDS.filter(isLate).map(loop),
  ];
}
/** Un son demandé avant d'être prêt attend au plus ce temps, en secondes. Plus tard, il ne voudrait plus rien dire. */
const PATIENCE = 0.35;

const WORLD_VOICES = 28;
const UI_VOICES = 8;
const MUSIC_VOICES = 24;
/** Le compresseur de Web Audio remonte le niveau tout seul : on le compense ici. */
const OUTPUT_TRIM = 0.8;
const STEAL_FADE = 0.006;

/** Paramètre qui glisse vers une valeur sans empiler d'automations. */
export class Glide {
  private target: number;
  constructor(private readonly param: AudioParam, private readonly ctx: BaseAudioContext, value: number) {
    this.target = value;
    param.value = value;
  }
  to(value: number, tau = 0.08): void {
    // Une valeur non finie ferait lever une erreur au navigateur : on garde la précédente.
    if (!Number.isFinite(value)) return;
    if (Math.abs(value - this.target) <= Math.abs(this.target) * 0.01 + 1e-5) return;
    this.target = value;
    const t = this.ctx.currentTime;
    this.param.cancelScheduledValues(t);
    this.param.setTargetAtTime(value, t, tau);
  }
  /** Sans glissement : seulement quand rien ne sonne. */
  jump(value: number): void {
    if (!Number.isFinite(value)) return;
    this.target = value;
    const t = this.ctx.currentTime;
    this.param.cancelScheduledValues(t);
    this.param.setValueAtTime(value, t);
  }
}

/** Où et comment on entend un point du monde. */
export interface Placement { gain: number; pan: number; cutoff: number; wet: number }
const HERE: Placement = { gain: 1, pan: 0, cutoff: 20000, wet: 1 };

interface Voice {
  filter: BiquadFilterNode | null;
  gain: GainNode;
  pan: StereoPannerNode;
  send: GainNode;
  source: AudioBufferSourceNode | null;
  until: number;
  priority: number;
}

/**
 * Où est l'oreille : ce qui passe de la ville, et l'écho du lieu. salle : tribunal, coursive. cour : à ciel ouvert entre de hauts murs.
 * hall, palier, appartement : dans un immeuble. Le palier n'a pas de fenêtre, l'appartement si : la rue y revient un peu.
 */
export type Setting = 'rue' | 'maison' | 'salle' | 'cour' | 'hall' | 'palier' | 'appartement' | 'lieu' | 'taxi';
const SETTINGS: Record<Setting, { gain: number; cutoff: number; street: number; room: number; hall: number }> = {
  rue: { gain: 1, cutoff: 20000, street: 1, room: 0, hall: 0 },
  maison: { gain: 0.5, cutoff: 850, street: 0.12, room: 1, hall: 0 },
  salle: { gain: 0.3, cutoff: 480, street: 0, room: 0, hall: 1 },
  cour: { gain: 0.8, cutoff: 5200, street: 0.5, room: 0, hall: 0.4 },
  hall: { gain: 0.42, cutoff: 900, street: 0.05, room: 0.25, hall: 0.4 },
  palier: { gain: 0.24, cutoff: 520, street: 0, room: 0.3, hall: 0.32 },
  appartement: { gain: 0.34, cutoff: 640, street: 0.04, room: 1, hall: 0 },
  taxi: { gain: 0.72, cutoff: 1500, street: 0.15, room: 0.12, hall: 0 },
  lieu: { gain: 0.36, cutoff: 780, street: 0.03, room: 0.15, hall: 0.35 },
};

export interface PlayOptions { at?: Placement; delay?: number; gain?: number; pitch?: number; cutoff?: number; priority?: number }

/** Boucle placée dans l'espace. La source n'existe que tant qu'on l'entend. */
export class LoopVoice {
  private readonly filter: BiquadFilterNode;
  private readonly pan: StereoPannerNode;
  private readonly gain: GainNode;
  private readonly glides: { gain: Glide; pan: Glide; cutoff: Glide };
  private source: AudioBufferSourceNode | null = null;
  private silentSince = 0;
  private readonly send: Glide | null = null;

  constructor(private readonly engine: Engine, private id: LoopId, out: AudioNode, private readonly tau = 0.12, echoes = false) {
    const { ctx } = engine;
    this.filter = ctx.createBiquadFilter();
    this.gain = ctx.createGain();
    this.pan = ctx.createStereoPanner();
    this.filter.connect(this.gain).connect(this.pan).connect(out);
    if (echoes) {
      const send = ctx.createGain();
      this.pan.connect(send).connect(engine.send);
      this.send = new Glide(send.gain, ctx, 0);
    }
    this.glides = {
      gain: new Glide(this.gain.gain, ctx, 0),
      pan: new Glide(this.pan.pan, ctx, 0),
      cutoff: new Glide(this.filter.frequency, ctx, 20000),
    };
  }

  /** Vrai quand la voix est éteinte et sa source rendue. */
  get idle(): boolean {
    return this.source === null;
  }
  /** Part renvoyée par le lieu, pour une voix créée avec `echoes`. */
  echo(level: number): void {
    this.send?.to(level, this.tau);
  }
  /** Autre matière au même endroit, sans attendre la fin de l'ancienne : la coupure se perd dans le bruit. */
  change(id: LoopId): void {
    if (id === this.id) return;
    this.id = id;
    this.drop();
  }
  private drop(): void {
    this.source?.stop();
    this.source?.disconnect();
    this.source = null;
  }
  /** Autre objet, une fois la voix éteinte ou presque. Place aussi les réglages d'un coup : rien ne glisse depuis l'ancien. */
  use(id: LoopId, pan: number, cutoff: number): void {
    this.id = id;
    this.drop();
    this.glides.gain.jump(0);
    this.glides.pan.jump(pan);
    this.glides.cutoff.jump(Math.min(cutoff, 20000));
  }

  set(level: number, pan = 0, cutoff = 20000, rate = 1): void {
    if (!Number.isFinite(level + pan + cutoff + rate)) level = pan = 0, cutoff = 1000, rate = 1;
    const now = this.engine.ctx.currentTime;
    const audible = level > 0.0008;
    if (audible) this.silentSince = now;
    if (audible && !this.source) {
      const buffer = this.engine.loopBuffer(this.id);
      if (!buffer) return;
      this.source = this.engine.ctx.createBufferSource();
      this.source.buffer = buffer;
      this.source.loop = true;
      this.source.connect(this.filter);
      this.source.start(now, rand(0, buffer.duration));
    } else if (!audible && this.source && now - this.silentSince > Math.max(0.8, this.tau * 8)) {
      this.drop();
    }
    this.glides.gain.to(audible ? level : 0, this.tau);
    this.glides.pan.to(pan, this.tau);
    this.glides.cutoff.to(Math.min(cutoff, 20000), this.tau);
    if (this.source && Math.abs(this.source.playbackRate.value - rate) > 0.002) this.source.playbackRate.value = rate;
  }
}

export class Engine {
  /** Sons placés dans la rue. */
  readonly world: GainNode;
  /** Tout le fond : météo, quartier, foule, moteurs. S'efface un instant sous les tirs et les alertes. */
  readonly ambience: GainNode;
  /** Sur le joueur lui-même, comme l'interface : ni mur, ni écho, ni étouffoir. */
  readonly close: GainNode;
  /** Niveaux qui s'effacent sous un tir ou une alerte. */
  readonly yielding: AudioParam[] = [];
  private readonly bedLevel: Glide;
  private readonly walls: { gain: Glide; cutoff: Glide; street: Glide; room: Glide; hall: Glide };
  /** Entrée des réverbérations. */
  readonly send: GainNode;
  private readonly master: Glide;
  private readonly sfxVolume: Glide;
  private readonly uiVolume: Glide;
  private readonly musicVolume: Glide;
  private readonly worldMuffle: Glide;
  private readonly musicMuffle: Glide;

  private readonly worldVoices: Voice[] = [];
  private readonly uiVoices: Voice[] = [];
  private readonly musicVoices: Voice[] = [];
  private readonly sounds = new Map<SoundId, AudioBuffer[]>();
  private readonly loops = new Map<LoopId, AudioBuffer>();
  private readonly notes = new Map<NoteId, AudioBuffer>();
  private readonly lastStart = new Map<SoundId, number>();
  private readonly lastVariant = new Map<SoundId, number>();
  private waiting: { id: SoundId; options: PlayOptions; until: number }[] = [];
  private place: Setting = 'rue';
  private duckUntil = 0;
  private duckDepth = 0;

  constructor(readonly ctx: BaseAudioContext, private readonly bank = new Bank(soundJobs())) {
    bank.onReady = (job) => {
      if (job.kind !== 'son' || !this.waiting.length) return;
      const due = this.waiting.filter((w) => w.id === job.id);
      this.waiting = this.waiting.filter((w) => w.id !== job.id);
      for (const w of due) if (ctx.currentTime <= w.until) this.play(w.id, w.options);
    };
    const gain = (value = 1) => {
      const node = ctx.createGain();
      node.gain.value = value;
      return node;
    };
    const lowpass = () => {
      const node = ctx.createBiquadFilter();
      node.frequency.value = 20000;
      node.Q.value = 0.5;
      return node;
    };

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -15;
    compressor.knee.value = 10;
    compressor.ratio.value = 4;
    // Assez lent pour laisser passer l'attaque d'un tir.
    compressor.attack.value = 0.006;
    compressor.release.value = 0.16;
    const clip = ctx.createWaveShaper();
    const curve = new Float32Array(2049);
    // Droit jusqu'à 0,6, puis arrondi : la sortie ne dépasse jamais 0,97.
    for (let i = 0; i < curve.length; i++) {
      const x = ((i / 1024) - 1) * 2;
      const a = Math.abs(x);
      curve[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.37 * Math.tanh((a - 0.6) / 0.37));
    }
    clip.curve = curve;
    const master = gain(0);
    // L'entrée de l'écrêteur couvre -2 à 2, d'où la moitié ici.
    compressor.connect(gain(OUTPUT_TRIM / 2)).connect(clip).connect(master).connect(ctx.destination);

    const sfx = gain(), uiOut = gain(), musicOut = gain();
    const worldFilter = lowpass(), musicFilter = lowpass();
    this.world = gain();
    this.world.connect(worldFilter).connect(sfx).connect(compressor);
    this.ambience = gain();
    const bed = gain();
    const wallFilter = lowpass(), wallGain = gain();
    this.ambience.connect(bed).connect(wallFilter).connect(wallGain).connect(this.world);
    this.bedLevel = new Glide(bed.gain, ctx, 1);
    this.send = gain();
    const reverb = ([left, right]: ReturnType<typeof streetImpulse>, level: number) => {
      const node = ctx.createConvolver();
      const impulse = ctx.createBuffer(2, left.length, ctx.sampleRate);
      impulse.copyToChannel(left, 0);
      impulse.copyToChannel(right, 1);
      node.buffer = impulse;
      const input = gain(level);
      this.send.connect(input).connect(node).connect(this.world);
      return new Glide(input.gain, ctx, level);
    };
    this.walls = {
      gain: new Glide(wallGain.gain, ctx, 1), cutoff: new Glide(wallFilter.frequency, ctx, 20000),
      street: reverb(streetImpulse(ctx.sampleRate), 1), room: reverb(roomImpulse(ctx.sampleRate), 0),
      hall: reverb(hallImpulse(ctx.sampleRate), 0),
    };

    this.yielding.push(this.ambience.gain);

    const uiBus = this.close = gain();
    uiBus.connect(uiOut).connect(compressor);
    const musicBus = gain();
    musicBus.connect(musicFilter).connect(musicOut).connect(compressor);
    // Écho sombre pour la musique.
    const echo = ctx.createDelay(1);
    echo.delayTime.value = 0.43;
    const echoFilter = lowpass();
    echoFilter.frequency.value = 1500;
    const feedback = gain(0.36);
    const echoIn = gain();
    echoIn.connect(echo).connect(echoFilter).connect(feedback).connect(echo);
    echoFilter.connect(musicBus);

    this.master = new Glide(master.gain, ctx, 0);
    this.sfxVolume = new Glide(sfx.gain, ctx, 1);
    this.uiVolume = new Glide(uiOut.gain, ctx, 1);
    this.musicVolume = new Glide(musicOut.gain, ctx, 1);
    this.worldMuffle = new Glide(worldFilter.frequency, ctx, 20000);
    this.musicMuffle = new Glide(musicFilter.frequency, ctx, 20000);

    const voice = (list: Voice[], out: AudioNode, sendTo: AudioNode | null, filtered: boolean) => {
      const filter = filtered ? ctx.createBiquadFilter() : null;
      if (filter) filter.Q.value = 0.5;
      const v: Voice = { filter, gain: gain(0), pan: ctx.createStereoPanner(), send: gain(0), source: null, until: 0, priority: 0 };
      filter?.connect(v.gain);
      v.gain.connect(v.pan).connect(out);
      if (sendTo) v.pan.connect(v.send).connect(sendTo);
      list.push(v);
    };
    for (let i = 0; i < WORLD_VOICES; i++) voice(this.worldVoices, this.world, this.send, true);
    for (let i = 0; i < UI_VOICES; i++) voice(this.uiVoices, uiBus, null, false);
    for (let i = 0; i < MUSIC_VOICES; i++) voice(this.musicVoices, musicBus, echoIn, true);
  }

  /** À chaque image. Sans effet tant que les sons se calculent hors de la page. */
  prepare(budgetMs: number): void {
    this.bank.step(budgetMs);
  }

  private toBuffer(rate: number, channels: readonly Float32Array<ArrayBuffer>[]): AudioBuffer {
    const buffer = this.ctx.createBuffer(channels.length, channels[0]!.length, rate);
    channels.forEach((data, i) => buffer.copyToChannel(data, i));
    return buffer;
  }
  /** Versions déjà prêtes, peut-être aucune. */
  private soundBuffers(id: SoundId): AudioBuffer[] {
    const list = this.sounds.get(id) ?? [];
    if (list.length < SOUNDS[id].variants) {
      for (const channels of this.bank.take(`son:${id}`)) list.push(this.toBuffer(SOUNDS[id].rate, channels));
      this.sounds.set(id, list);
    }
    return list;
  }
  /** null : pas encore calculée, à redemander. */
  loopBuffer(id: LoopId): AudioBuffer | null {
    return this.single(this.loops, id, `boucle:${id}`, LOOPS[id].rate);
  }
  private noteBuffer(id: NoteId): AudioBuffer | null {
    return this.single(this.notes, id, `note:${id}`, NOTES[id].rate);
  }
  private single<K>(known: Map<K, AudioBuffer>, id: K, name: string, rate: number): AudioBuffer | null {
    let buffer = known.get(id) ?? null;
    if (!buffer) {
      const [channels] = this.bank.take(name);
      if (channels) known.set(id, buffer = this.toBuffer(rate, channels));
    }
    return buffer;
  }

  private start(
    pool: Voice[], buffer: AudioBuffer, time: number, priority: number,
    level: number, pan: number, cutoff: number, wet: number, rate: number,
  ): boolean {
    const now = this.ctx.currentTime;
    let best: Voice | null = null;
    for (const v of pool) {
      if (v.until <= now) { best = v; break; }
      if (!best || v.priority < best.priority || (v.priority === best.priority && v.until < best.until)) best = v;
    }
    if (!best) return false;
    const { gain } = best.gain;
    let at = Math.max(time, now);
    if (best.until > now) {
      if (best.priority > priority) return false;
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(0, now, STEAL_FADE / 4);
      best.source?.stop(now + STEAL_FADE);
      at = Math.max(at, now + STEAL_FADE);
    } else {
      gain.cancelScheduledValues(now);
    }
    gain.setValueAtTime(level, at);
    best.pan.pan.setValueAtTime(pan, at);
    best.send.gain.setValueAtTime(wet, at);
    best.filter?.frequency.setValueAtTime(Math.min(cutoff, this.ctx.sampleRate * 0.45), at);

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.connect(best.filter ?? best.gain);
    source.onended = () => source.disconnect();
    source.start(at);
    best.source = source;
    best.until = at + buffer.duration / rate + 0.01;
    best.priority = priority;
    return true;
  }

  play(id: SoundId, options: PlayOptions = {}): void {
    const def: SoundDef = SOUNDS[id];
    const place = options.at ?? HERE;
    const level = def.gain * place.gain * (options.gain ?? 1);
    // Position ou niveau non fini : pas de son, jamais d'erreur.
    if (!(level >= 0.004) || !Number.isFinite(level + place.pan + place.cutoff + place.wet + (options.pitch ?? 1) + (options.cutoff ?? 0) + (options.delay ?? 0))) return;
    let time = this.ctx.currentTime + (options.delay ?? 0);
    const free = (this.lastStart.get(id) ?? -Infinity) + def.gap;
    if (time < free) {
      // Plusieurs tirs dans la même image : légèrement décalés. Le reste est ignoré.
      if (def.gap > 0.03 || free - time > 0.06) return;
      time = free;
    }
    const buffers = this.soundBuffers(id);
    if (!buffers.length) {
      if (this.waiting.length < 12) this.waiting.push({ id, options, until: this.ctx.currentTime + PATIENCE });
      return;
    }
    let variant = Math.floor(Math.random() * buffers.length);
    if (buffers.length > 1 && variant === this.lastVariant.get(id)) variant = (variant + 1) % buffers.length;
    const isUi = def.wet === 0;
    const started = this.start(
      isUi ? this.uiVoices : this.worldVoices, buffers[variant]!, time, options.priority ?? def.priority,
      level * (def.jitter ? rand(0.88, 1.06) : 1), place.pan, Math.min(place.cutoff, options.cutoff ?? 20000),
      def.wet * place.wet, (options.pitch ?? 1) * (1 + rand(-def.jitter, def.jitter)),
    );
    if (started) {
      this.lastStart.set(id, time);
      this.lastVariant.set(id, variant);
    }
  }

  note(id: NoteId, pitch: number, time: number, level: number, pan = 0, cutoff = 6000, echo = 0): void {
    const rate = midi(pitch) / midi(NOTES[id].root);
    const buffer = this.noteBuffer(id);
    if (buffer) this.start(this.musicVoices, buffer, time, 1, level, pan, cutoff, echo, rate);
  }

  /** Son vital de l'interface : le fond s'efface pour le laisser passer. */
  alert(id: SoundId, options: PlayOptions = {}): void {
    this.play(id, { priority: 5, ...options });
    this.duck(0.45, 0.5 + (options.delay ?? 0));
  }

  /** Niveau durable du fond : plus bas pendant un combat. */
  bed(level: number): void {
    this.bedLevel.to(level, 0.6);
  }

  /** Change de lieu en glissant : la ville passe derrière les murs, l'écho devient celui de l'endroit. */
  setting(id: Setting): void {
    if (id === this.place) return;
    const wide = (s: Setting) => s === 'salle' || s === 'cour';
    // Une porte de maison se passe vite ; entrer au tribunal ou en prison est un changement de scène.
    const { gain, cutoff, street, room, hall } = SETTINGS[id], tau = wide(id) || wide(this.place) ? 0.5 : 0.18;
    this.place = id;
    this.walls.gain.to(gain, tau);
    this.walls.cutoff.to(cutoff, tau);
    this.walls.street.to(street, 0.1);
    this.walls.room.to(room, 0.1);
    this.walls.hall.to(hall, 0.3);
  }

  /** Le fond s'efface pendant `hold` secondes : le tir paraît plus fort sans l'être. */
  duck(depth: number, hold = 0.09): void {
    const now = this.ctx.currentTime;
    // Un petit coup ne relève pas le fond qu'une explosion vient d'abaisser.
    if (now < this.duckUntil && depth < this.duckDepth) return;
    this.duckUntil = now + hold;
    this.duckDepth = depth;
    for (const gain of this.yielding) {
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(1 - depth, now, 0.008);
      gain.setTargetAtTime(1, now + hold, 0.22);
    }
  }

  mix(volumes: { master: number; sfx: number; music: number }, world: { gain: number; cutoff: number }, music: { gain: number; cutoff: number }): void {
    // Au carré : la moitié du curseur s'entend comme la moitié du volume.
    const curve = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) ** 2 : 1);
    this.master.to(curve(volumes.master), 0.05);
    this.sfxVolume.to(curve(volumes.sfx) * world.gain, 0.09);
    this.uiVolume.to(curve(volumes.sfx), 0.05);
    this.musicVolume.to(curve(volumes.music) * music.gain, 0.2);
    this.worldMuffle.to(world.cutoff, 0.07);
    this.musicMuffle.to(music.cutoff, 0.15);
  }
  silence(): void {
    this.master.to(0, 0.015);
  }
}

/** Réserve de départs : une rafale, puis un débit. Empêche quarante klaxons de partir ensemble. */
export class Quota {
  private left: number;
  private last = 0;
  constructor(private readonly max: number, private readonly perSecond: number) {
    this.left = max;
  }
  take(now: number): boolean {
    this.left = Math.min(this.max, this.left + Math.max(0, now - this.last) * this.perSecond);
    this.last = now;
    if (this.left < 1) return false;
    this.left--;
    return true;
  }
}
