import { startGame } from './app/game';

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const uiRoot = document.querySelector<HTMLElement>('#ui')!;

startGame(canvas, uiRoot).catch((error) => {
  console.error(error);
  uiRoot.textContent = 'Le jeu ne peut pas démarrer. WebGL est-il activé dans ce navigateur ?';
});
