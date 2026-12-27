/** Propriétaire : dev-son. Tout est synthétisé avec Web Audio, sans fichier externe. */
import type { AudioSystem } from '../app/api';
import { Director } from './director';
import { soundJobs } from './engine';
import { Bank } from './synth';

export { connectCamera } from './space';

export function createAudio(): AudioSystem {
  let ctx: AudioContext | null = null;
  let director: Director | null = null;
  let broken = false;
  let hideTimer = 0;
  const bank = new Bank(soundJobs());

  const resume = () => {
    // Refus possible tant que le navigateur n'a pas vu de geste : on réessaiera au suivant.
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed' && !document.hidden) ctx.resume().catch(() => {});
  };
  const onVisibility = () => {
    clearTimeout(hideTimer);
    if (!document.hidden) return resume();
    // Court fondu, puis arrêt complet du calcul. `update` rétablit le volume au retour.
    director?.engine.silence();
    hideTimer = window.setTimeout(() => {
      if (document.hidden && ctx?.state === 'running') ctx.suspend().catch(() => {});
    }, 80);
  };
  document.addEventListener('visibilitychange', onVisibility);

  const fail = (error: unknown) => {
    broken = true;
    console.warn('Son indisponible', error);
    void ctx?.close().catch(() => {});
    bank.close();
    ctx = director = null;
  };
  /**
   * Le contexte (il interroge la sortie audio, plus de 100 ms) puis le graphe, chacun à son tour. Créer n'écrit rien dans la
   * console : seuls un départ de son ou une reprise avant le premier geste le font, et `update` attend que le contexte tourne.
   */
  const build = () => {
    if (broken || director) return;
    try {
      if (!ctx) ctx = new AudioContext({ latencyHint: 'interactive' });
      else director = new Director(ctx, bank);
    } catch (error) {
      fail(error);
    }
  };
  // Pendant le chargement, et non au premier geste.
  const steps = [0, 1].map((i) => window.setTimeout(build, 30 + i * 60));

  const unlock = () => {
    // Geste pendant le chargement : le contexte naît ici, le graphe suit à son tour.
    if (!ctx) build();
    resume();
  };

  return {
    unlock,
    update(frame, listener, settings) {
      if (director && ctx?.state === 'running' && !document.hidden) director.update(frame, listener, settings);
    },
    playUi(sound) {
      unlock();
      if (ctx?.state !== 'closed') director?.playUi(sound);
    },
    dispose() {
      clearTimeout(hideTimer);
      steps.forEach(clearTimeout);
      bank.close();
      document.removeEventListener('visibilitychange', onVisibility);
      if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {});
      ctx = director = null;
      broken = true;
    },
  };
}
