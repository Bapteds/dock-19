import { startGame } from './app/game';
import { openV4 } from './core/query';

// Vague 3 : essayer les systèmes de la V4 avant leur ouverture, `npm run dev` puis `/?v4`.
if (import.meta.env.DEV && new URLSearchParams(location.search).has('v4')) openV4();

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const uiRoot = document.querySelector<HTMLElement>('#ui')!;

startGame(canvas, uiRoot).catch((error) => {
  console.error(error);
  uiRoot.textContent = 'Le jeu ne peut pas démarrer. WebGL est-il activé dans ce navigateur ?';
});
