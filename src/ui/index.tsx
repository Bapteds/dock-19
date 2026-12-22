/**
 * Propriétaire : dev-ui. Écoute souris et clavier sur `api.canvas` et `window`,
 * écrit `api.view`, envoie des commandes, pilote la caméra par `api.renderer`.
 */
import { render } from 'preact';
import type { GameApi, Ui } from '../app/api';

export function createUi(root: HTMLElement, api: GameApi): Ui {
  return {
    setLoading() {},
    showMenu() {
      render(null, root);
    },
    update() {},
    notify(message) {
      console.warn(message);
    },
    dispose() {
      render(null, root);
    },
  };
}
