/**
 * Fabrique des sons : tout est dessiné hors de l'image, dans un Worker, dès le chargement. La page ne fait que recopier le
 * résultat dans un tampon au premier usage. Sans Worker, le calcul revient dans la page, un petit morceau par image.
 */
import { Sketch } from './dsp';
import type { SoundDef } from './kit';
import { LOOPS, NOTES, SOUNDS, type LoopId, type NoteId, type SoundId } from './sounds';

/** Un morceau de travail : une version d'un son, une boucle ou une note. */
export type Job = { kind: 'son'; id: SoundId; variant: number } | { kind: 'boucle'; id: LoopId } | { kind: 'note'; id: NoteId };
export type Channels = Float32Array<ArrayBuffer>[];
export interface Done { job: Job; channels: Channels }

const sketch = (def: Pick<SoundDef, 'seconds' | 'rate' | 'draw'>): Channels => {
  const s = new Sketch(def.seconds, def.rate);
  def.draw(s);
  return [s.finish(0.9).data];
};
export function render(job: Job): Channels {
  if (job.kind === 'son') return sketch(SOUNDS[job.id]);
  if (job.kind === 'note') return sketch(NOTES[job.id]);
  const def = LOOPS[job.id], first = def.draw();
  if (def.channels === 1) return [first];
  // Le second canal est la même matière lue une demi-boucle plus loin : large, sans second calcul.
  const half = first.length >> 1, other = new Float32Array(first.length);
  other.set(first.subarray(half));
  other.set(first.subarray(0, half), first.length - half);
  return [first, other];
}

export const nameOf = (job: Job): string => `${job.kind}:${job.id}`;

export class Bank {
  private readonly ready = new Map<string, Channels[]>();
  private readonly todo: Job[];
  private worker: Worker | null = null;
  /** Appelé à chaque morceau reçu. */
  onReady: ((job: Job) => void) | null = null;

  /** `jobs` : du plus urgent au moins urgent. */
  constructor(jobs: readonly Job[]) {
    this.todo = [...jobs];
    try {
      const worker = this.worker = new Worker(new URL('./synth-worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<Done>) => {
        this.receive(e.data);
        if (!this.todo.length) this.close();
      };
      // Worker refusé ou en panne : ce qui manque se calcule ici.
      worker.onerror = (e) => { e.preventDefault(); this.close(); };
      worker.postMessage(this.todo);
    } catch {
      this.worker = null;
    }
  }

  private receive({ job, channels }: Done): void {
    const i = this.todo.findIndex((j) => j.id === job.id && j.kind === job.kind && (j.kind !== 'son' || job.kind !== 'son' || j.variant === job.variant));
    // Déjà calculé ici entre-temps.
    if (i < 0) return;
    this.todo.splice(i, 1);
    const name = nameOf(job), list = this.ready.get(name);
    if (list) list.push(channels);
    else this.ready.set(name, [channels]);
    this.onReady?.(job);
  }
  /** Rend ce qui est prêt sous ce nom, une seule fois : la mémoire passe aux tampons. */
  take(name: string): Channels[] {
    const list = this.ready.get(name);
    if (!list) return [];
    this.ready.delete(name);
    return list;
  }
  /** À chaque image. Ne fait rien tant que le Worker travaille. */
  step(budgetMs: number): void {
    if (this.worker || !this.todo.length) return;
    const end = performance.now() + budgetMs;
    do {
      const job = this.todo[0]!;
      this.receive({ job, channels: render(job) });
    } while (this.todo.length && performance.now() < end);
  }
  close(): void {
    this.worker?.terminate();
    this.worker = null;
  }
}
