import { startGame } from './app/game';
import { openPhone } from './core/query';

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const uiRoot = document.querySelector<HTMLElement>('#ui')!;

// Téléphone en travaux : `/?tel` l'ouvre pour l'essayer.
if (new URLSearchParams(location.search).has('tel')) openPhone();

startGame(canvas, uiRoot).catch((error) => {
  console.error(error);
  uiRoot.textContent = 'Le jeu ne peut pas démarrer. WebGL est-il activé dans ce navigateur ?';
});
