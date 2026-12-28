/**
 * Position à afficher pour le personnage, sans attendre le pas de 20 Hz. Pour le rendu (corps, caméra, visée).
 * Repart à chaque image du dernier état simulé : aucune erreur ne s'accumule. Une petite correction amortie efface les
 * sauts d'une image à l'autre, quand une touche change en milieu de pas ou quand quelqu'un le pousse.
 */
import { TICK_DT, type GameState, type MapDef, type PlayerIntent, type Pose, type Vec2 } from '../types';
import { angleDelta } from '../query';
import { footing } from '../world';
import { carsAround, intentOf, isDirect, movePlayerOn, playerSpeed, playerUnit, type PlayerBody } from './move';

/** Temps d'effacement d'une correction, en secondes, et saut au-delà duquel on affiche tout de suite la vraie place. */
const SETTLE = 0.05;
const JUMP = 1.5;

export interface Predictor {
  /** À appeler une fois par image, après `sim.update`. null : pas de personnage en ville. `alpha` : celui de la `Frame`. */
  update(state: GameState, map: MapDef, alpha: number, realDt: number): (Pose & { velocity: Vec2 }) | null;
}

export function createPredictor(): Predictor {
  /** `level` : un autre étage est un autre sol, rien à lisser entre les deux. */
  let last: { unitId: number; level: number | undefined; tick: number; body: PlayerBody; intent: PlayerIntent; speed: number; direct: boolean } | null = null;
  const offset: Vec2 = { x: 0, z: 0 };
  return {
    update(state, map, alpha, realDt) {
      const unit = playerUnit(state);
      if (!unit) { last = null; return null; }
      const ground = footing(state, map, unit.pos);
      const { player, time } = state;
      const cars = carsAround(state, unit.pos);
      const run = (from: PlayerBody, intent: PlayerIntent, speed: number, dt: number): PlayerBody => {
        const body = { pos: { ...from.pos }, velocity: { ...from.velocity }, heading: from.heading };
        movePlayerOn(ground, body, intent, speed, dt, cars);
        return body;
      };
      const direct = isDirect(state, unit);
      const intent = intentOf(state);
      const speed = playerSpeed(state, unit, intent);
      const base: PlayerBody = { pos: unit.pos, velocity: player.velocity, heading: unit.heading };
      const lead = alpha * TICK_DT;
      const shown = direct ? run(base, intent, speed, lead) : {
        // Ordre ou véhicule : comme les autres unités.
        pos: { x: unit.prevPos.x + (unit.pos.x - unit.prevPos.x) * alpha, z: unit.prevPos.z + (unit.pos.z - unit.prevPos.z) * alpha },
        heading: unit.prevHeading + angleDelta(unit.prevHeading, unit.heading) * alpha, velocity: { ...player.velocity },
      };

      if (last && last.unitId === unit.id && last.level === unit.pos.level) {
        // Où l'affichage serait si rien n'avait changé, contre où il est vraiment.
        let was: Vec2 | null = null, now: Vec2 = shown.pos;
        if (last.tick !== time.tick) {
          if (last.direct && direct) { was = run(last.body, last.intent, last.speed, TICK_DT).pos; now = unit.pos; }
          // Plusieurs pas d'un coup : image longue, rien à lisser.
          if (time.tick - last.tick > 1) was = null;
        } else if (last.direct && direct) was = run(base, last.intent, last.speed, lead).pos;
        if (last.direct !== direct && time.tick - last.tick <= 1) {
          was = last.direct ? run(last.body, last.intent, last.speed, TICK_DT).pos : unit.prevPos;
          now = shown.pos;
        }
        if (was) { offset.x += was.x - now.x; offset.z += was.z - now.z; }
        if (Math.hypot(offset.x, offset.z) > JUMP) offset.x = offset.z = 0;
      } else offset.x = offset.z = 0;
      const keep = Math.exp(-realDt / SETTLE);
      offset.x *= keep;
      offset.z *= keep;

      last = {
        unitId: unit.id, level: unit.pos.level, tick: time.tick, speed, direct, intent,
        body: { pos: { ...unit.pos }, velocity: { ...player.velocity }, heading: unit.heading },
      };
      return { pos: { x: shown.pos.x + offset.x, z: shown.pos.z + offset.z }, heading: shown.heading, velocity: shown.velocity };
    },
  };
}
