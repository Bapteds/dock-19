/** Battement discret du chef blessé. S'arrête dès qu'il se soigne, tombe ou quitte la ville ; il faut un nouveau coup pour le ramener. */
import type { GameEvent, GameState } from '../core/types';
import { playerUnit } from '../core/player';
import type { Engine } from './engine';

const LOW = 1 / 3;
/** Secondes entre deux battements, au seuil puis au plus bas. */
const SLOW = 1.05;
const FAST = 0.74;
/** Averti, le joueur n'a plus besoin d'autant de niveau. */
const SETTLE_AFTER = 8;
const SETTLED = 0.6;

export class Pulse {
  /** Vrai tant qu'il bat : la musique retire le sien. */
  beating = false;
  private nextIn = 0;
  private since = 0;
  /** Vie juste après un soin : tant qu'il ne reperd rien, silence. */
  private treatedAt: number | null = null;

  constructor(private readonly engine: Engine) {}

  reset(): void {
    this.beating = false;
    this.treatedAt = null;
  }

  onEvent(e: GameEvent, state: GameState): void {
    if (e.type !== 'unit_healed' && e.type !== 'unit_revived' && e.type !== 'unit_stabilized') return;
    const me = playerUnit(state);
    if (me && me.id === e.unitId) this.treatedAt = me.hp;
  }

  /** `gameDt` nul en pause : il attend, sans finir. */
  update(gameDt: number, state: GameState | null): void {
    const me = state?.phase === 'mission' && state.player.status.kind === 'libre' ? playerUnit(state) : null;
    if (me && this.treatedAt !== null && me.hp < this.treatedAt - 0.5) this.treatedAt = null;
    const share = me && me.life === 'actif' ? me.hp / me.stats.maxHp : 1;
    if (!me || share <= 0 || share >= LOW || this.treatedAt !== null || me.action === 'soigne') {
      this.beating = false;
      return;
    }
    if (!this.beating) {
      this.beating = true;
      this.since = 0;
      // Après le coup qui l'a mis là, pas dessus.
      this.nextIn = 0.45;
    }
    this.since += gameDt;
    this.nextIn -= gameDt;
    if (this.nextIn > 0 || gameDt <= 0) return;
    const depth = 1 - share / LOW;
    this.nextIn = SLOW + (FAST - SLOW) * depth;
    this.engine.play('battement', { gain: (0.8 + 0.2 * depth) * (this.since > SETTLE_AFTER ? SETTLED : 1) });
  }
}
