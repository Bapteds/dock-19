/** Propriétaire : dev-son. Tout est synthétisé avec Web Audio, sans fichier externe. */
import type { AudioSystem } from '../app/api';
import { Director } from './director';

export { connectCamera } from './space';

export function createAudio(): AudioSystem {
  let ctx: AudioContext | null = null;
  let director: Director | null = null;
  let broken = false;
  let hideTimer = 0;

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

  const unlock = () => {
    if (broken) return;
    if (!ctx) {
      // Créer le contexte avant un vrai geste écrit un avertissement dans la console.
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
      try {
        ctx = new AudioContext({ latencyHint: 'interactive' });
        director = new Director(ctx);
      } catch (error) {
        broken = true;
        console.warn('Son indisponible', error);
        void ctx?.close().catch(() => {});
        ctx = director = null;
        return;
      }
    }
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
      document.removeEventListener('visibilitychange', onVisibility);
      if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {});
      ctx = director = null;
      broken = true;
    },
  };
}
