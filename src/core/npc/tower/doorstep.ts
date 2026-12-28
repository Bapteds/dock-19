/** Celui qui rentre trouve sa porte : fermée, ouverte ou enfoncée. Il s'attarde sur le seuil, et la porte s'entend : le joueur a le temps de finir, de se cacher ou de sortir. */
import { NPC } from '../../../data';
import { cellCenter, rectCenter } from '../../query';
import type { Mind, Unit } from '../../types';
import { doorState } from '../../world';
import { onMap, setMode, type Scene } from '../common';

export function reachDoor(s: Scene, mind: Mind, u: Unit): void {
  const { ctx, home, def, now } = s, { memo } = mind;
  if (!home || !def) return;
  const inside = onMap(s, rectCenter(def.interior));
  memo.rentre = true;
  memo.seuilA = now + NPC.homecoming.linger;
  ctx.emit({ type: 'noise_made', pos: onMap(s, cellCenter(def.door)), radius: NPC.homecoming.doorNoise, unitId: u.id, cause: 'porte' });
  if ((home.enteredBy === 'cle' || home.enteredBy === 'crochetage') && doorState(ctx.state, def.id) !== 'forcee') return;
  memo.porte = true;
  mind.suspicion = NPC.suspicion.mefiantAt;
  memo.percuA = now;
  mind.look = inside;
  setMode(s, mind, u, 'mefiant', null, 'porte_ouverte');
}
