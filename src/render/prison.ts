/**
 * La prison vue du quai : trois ailes autour d'une cour à ciel ouvert, posées sur le bassin. Aucun modèle, tout en boîtes de la palette.
 * Fondue dans le maillage de la ville : aucun appel de dessin en plus. Son rang (`aObj`) la fait s'effacer quand on y joue.
 */
import type { CivicDef } from '../core/types';
import type { LightSpot, Merger } from './city';
import { WATER_Y } from './water';

/** Rangs de la palette. */
const C = { sombre: 3, gris: 4, beton: 8, clair: 10, ardoise: 19, metal: 25, vitre: 28, fenetre: 54, blanc: 56 } as const;
type Swatch = (typeof C)[keyof typeof C];
/** Ailes, en mètres depuis le coin nord-ouest : ouest (cellules), est, nord (poste et entrée). La cour est entre elles. */
const WEST = 13, EAST = 24, NORTH = 6, HIGH = 6.2, LOW = 5, WALL = 4.4;

export function prisonOf({ rect, door }: CivicDef, rank: number, out: Merger): Merger {
  const { cx: X, cz: Z, w: W, d: D } = rect;
  const box = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, c: Swatch, neon = false, obj = rank) => {
    const b = neon ? out.neon : out.palette, u = ((c % 8) + 0.5) / 8, v = (Math.floor(c / 8) + 0.5) / 8;
    const quad = (n: readonly [number, number, number], p: readonly (readonly [number, number, number])[]) => {
      const o = b.pos.length / 3;
      for (const [x, y, z] of p) { b.pos.push(X + x, y, Z + z); b.nor.push(...n); b.uv.push(u, v); b.obj.push(obj); }
      b.index.push(o, o + 1, o + 2, o, o + 2, o + 3);
    };
    quad([0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
    quad([0, 0, -1], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]);
    quad([1, 0, 0], [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]);
    quad([-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]);
    quad([0, 1, 0], [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]]);
  };
  // Socle dans l'eau : jamais effacé, il porte aussi l'intérieur.
  box(-0.4, 0, W + 0.4, D + 0.5, WATER_Y - 0.3, 0.012, C.beton, false, -1);
  /** Une aile : murs, rebord clair, toit sombre en retrait. */
  const wing = (x0: number, z0: number, x1: number, z1: number, h: number) => {
    box(x0, z0, x1, z1, 0, h - 0.25, C.beton);
    box(x0, z0, x1, z1, h - 0.25, h, C.clair);
    box(x0 + 0.35, z0 + 0.35, x1 - 0.35, z1 - 0.35, h, h + 0.02, C.ardoise);
  };
  wing(0, 0, WEST, D, HIGH);
  wing(EAST, 0, W, D, LOW);
  wing(WEST, 0, EAST, NORTH, LOW);
  // Mur de la cour, côté large, et ses fils.
  box(WEST, D - 1, EAST, D, 0, WALL, C.beton);
  for (const y of [0.15, 0.32, 0.49]) box(WEST, D - 0.53, EAST, D - 0.47, WALL + y, WALL + y + 0.05, C.sombre);
  box(WEST, NORTH, EAST, D - 1, 0.012, 0.03, C.gris);

  // Fenêtres étroites à barreaux : une sur quatre allumée.
  const slit = (x: number, z: number, y: number, alongX: boolean, sign: number) => {
    const lit = (Math.round(x * 3 + z * 5 + y * 7) & 3) === 0, t = 0.05 * sign, w = 0.26;
    const [x0, x1] = alongX ? [x - w, x + w] : [Math.min(x, x + t), Math.max(x, x + t)], [z0, z1] = alongX ? [Math.min(z, z + t), Math.max(z, z + t)] : [z - w, z + w];
    box(x0, z0, x1, z1, y, y + 1.05, lit ? C.fenetre : C.vitre, lit);
    const bar = 0.03, s = t * 1.6;
    if (alongX) box(x - bar, Math.min(z, z + s), x + bar, Math.max(z, z + s), y, y + 1.05, C.sombre);
    else box(Math.min(x, x + s), z - bar, Math.max(x, x + s), z + bar, y, y + 1.05, C.sombre);
  };
  const gate = door.cx - X + 0.5;
  for (const [y, h] of [[1.7, LOW], [4.2, HIGH]]) {
    for (let x = 1.6; x < W - 1; x += 2.2) {
      if ((x < WEST ? HIGH : LOW) < h + 0.1) continue;
      if (Math.abs(x - gate) > 2) slit(x, 0, y, true, -1);
      if (x < WEST - 1 || x > EAST + 1) slit(x, D, y, true, 1);
    }
    for (let z = 1.8; z < D - 1; z += 2.2) { slit(0, z, y, false, -1); if (h <= LOW) slit(W, z, y, false, 1); }
  }
  // Entrée : portail de métal sous une lampe.
  box(gate - 1.5, -0.12, gate + 1.5, 0, 0, 3, C.gris);
  box(gate - 1.1, -0.18, gate + 1.1, 0, 0, 2.6, C.metal);
  box(gate - 0.03, -0.22, gate + 0.03, 0, 0, 2.6, C.sombre);
  box(gate - 0.6, -0.4, gate + 0.6, -0.1, 3.05, 3.2, C.blanc, true);
  // Deux miradors sur le large, vitrés et allumés.
  for (const x of [1.4, W - 1.4]) {
    box(x - 0.9, D - 2.3, x + 0.9, D - 0.5, 0, 6.8, C.beton);
    box(x - 1.15, D - 2.55, x + 1.15, D - 0.25, 6.8, 7, C.sombre);
    box(x - 1, D - 2.4, x + 1, D - 0.4, 7, 7.8, C.fenetre, true);
    box(x - 1.3, D - 2.7, x + 1.3, D - 0.1, 7.8, 8, C.ardoise);
  }
  // Sur les toits : gaines et trappes.
  for (const [x, z, h] of [[4, 5, HIGH], [8.5, 11, HIGH], [28, 4, LOW], [31.5, 12, LOW], [17, 2.6, LOW]]) {
    box(x, z, x + 1.7, z + 1.2, h, h + 0.75, C.gris);
    box(x + 0.15, z + 0.15, x + 1.55, z + 1.05, h + 0.75, h + 0.8, C.metal);
  }
  return out;
}

/** Lumière peinte : la lampe de l'entrée, et deux projecteurs dans la cour. */
export function prisonLamps({ rect, door }: CivicDef): LightSpot[] {
  const cold = { r: 0.8, g: 0.92, b: 1 };
  return [
    { ...cold, x: door.cx + 0.5, y: 3.1, z: rect.cz - 0.6, power: 1.1, radius: 9 },
    { ...cold, x: rect.cx + WEST + 3, y: 5, z: rect.cz + 11, power: 1, radius: 9 }, { ...cold, x: rect.cx + EAST - 3, y: 5, z: rect.cz + 11, power: 1, radius: 9 },
  ];
}
