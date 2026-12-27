/** Les six rues neuves : postes, entrées, patrouilles, caisses. Propriétaire : dev-monde. Emprises dans `plan.ts`. */
import type { CellRect, QuarterTurn, StreetDef, Vec2 } from '../types';
import { DISTRICT_PLAN, STREET_PLAN, type NewStreetId } from './plan';

type Spot = readonly [x: number, z: number];
interface Posts {
  /** Mission lancée du menu : départ et sortie, à l'opposé de la zone à tenir. */
  spawn: CellRect;
  exit: CellRect;
  /** Le premier poste est celui du chef, sinon du garde principal. */
  enemies: readonly Spot[];
  reinforcements: readonly Spot[];
  /** À plus de 30 m de la zone à tenir, sur une avenue. */
  police: readonly Spot[];
  cars: readonly { rect: CellRect; rot: QuarterTurn }[];
  blocks: readonly { rect: CellRect; rot: QuarterTurn }[];
  civilians: readonly Spot[];
  patrol: readonly Spot[];
  containers: readonly Spot[];
}
const rect = (cx: number, cz: number, w: number, d: number): CellRect => ({ cx, cz, w, d });

/** Exporté pour les essais de `tools/check-stability.mjs`. */
export const POSTS: Record<NewStreetId, Posts> = {
  boulevard_lumiere: {
    spawn: rect(113, 20, 4, 6), exit: rect(112, 14, 5, 18),
    enemies: [[147, 20], [155, 24], [138, 15], [160, 19], [134, 29], [151, 30], [129, 8], [159, 6], [166, 30], [143, 38]],
    reinforcements: [[174, 20], [174, 25], [157, 39], [129, 1]],
    police: [[186, 3], [188, 3], [186, 46], [188, 46]],
    cars: [{ rect: rect(177, 20, 5, 2), rot: 3 }, { rect: rect(183, 24, 5, 2), rot: 1 }],
    blocks: [{ rect: rect(174, 19, 1, 3), rot: 3 }, { rect: rect(174, 24, 1, 3), rot: 3 }],
    civilians: [[124, 15], [137, 30], [156, 15], [168, 30], [150, 15], [118, 30]],
    patrol: [[136, 22], [158, 22], [146, 30], [129, 5]],
    containers: [[129, 3], [159, 3], [156, 38], [142, 35]],
  },
  rue_casino: {
    spawn: rect(177, 54, 4, 6), exit: rect(176, 50, 5, 14),
    enemies: [[207, 56], [198, 62], [214, 62], [202, 51], [220, 56], [201, 46], [228, 62], [201, 66], [212, 51], [224, 58]],
    reinforcements: [[238, 56], [238, 59], [201, 80], [201, 35]],
    police: [[176, 32], [176, 88], [181, 88], [238, 88]],
    cars: [{ rect: rect(183, 47, 2, 5), rot: 0 }, { rect: rect(186, 63, 2, 5), rot: 2 }],
    blocks: [{ rect: rect(190, 55, 1, 3), rot: 3 }, { rect: rect(190, 58, 1, 3), rot: 3 }],
    civilians: [[195, 51], [216, 51], [204, 62], [231, 51], [222, 62]],
    patrol: [[198, 57], [222, 59], [206, 62], [204, 81]],
    containers: [[205, 49], [201, 75], [237, 81], [227, 44]],
  },
  place_marche: {
    spawn: rect(113, 96, 4, 6), exit: rect(112, 90, 5, 18),
    enemies: [[148, 71], [141, 80], [156, 79], [150, 88], [138, 72], [159, 72], [135, 82], [145, 66], [162, 82], [131, 72]],
    reinforcements: [[121, 65], [150, 51], [175, 79], [173, 89]],
    police: [[112, 51], [112, 106], [115, 106], [175, 107]],
    cars: [{ rect: rect(122, 97, 5, 2), rot: 3 }, { rect: rect(129, 100, 5, 2), rot: 1 }],
    blocks: [{ rect: rect(133, 95, 1, 3), rot: 3 }, { rect: rect(133, 99, 1, 3), rot: 3 }],
    civilians: [[135, 66], [157, 66], [139, 88], [161, 90], [131, 79], [152, 66]],
    patrol: [[140, 73], [156, 83], [148, 67], [136, 88]],
    containers: [[121, 82], [174, 64], [131, 87], [165, 77]],
  },
  rue_docks: {
    spawn: rect(235, 130, 4, 6), exit: rect(235, 126, 5, 14),
    enemies: [[145, 131], [138, 136], [157, 137], [162, 125], [146, 145], [159, 130], [138, 119], [151, 142], [161, 114], [166, 134]],
    reinforcements: [[173, 131], [173, 136], [167, 110], [167, 149]],
    police: [[184, 110], [187, 110], [184, 155], [187, 155]],
    cars: [{ rect: rect(177, 131, 5, 2), rot: 3 }, { rect: rect(183, 134, 5, 2), rot: 1 }],
    blocks: [{ rect: rect(190, 131, 1, 3), rot: 3 }, { rect: rect(190, 134, 1, 3), rot: 3 }],
    civilians: [[125, 127], [131, 138], [150, 127], [164, 137], [172, 127]],
    patrol: [[137, 133], [160, 133], [161, 117], [141, 144]],
    containers: [[138, 113], [167, 116], [146, 150], [173, 146]],
  },
  rue_conteneurs: {
    spawn: rect(1, 130, 4, 6), exit: rect(0, 126, 5, 14),
    enemies: [[74, 133], [67, 137], [81, 138], [75, 124], [79, 145], [66, 126], [88, 132], [61, 145], [84, 118], [62, 118]],
    reinforcements: [[92, 131], [92, 135], [70, 109], [79, 156]],
    police: [[41, 109], [44, 109], [41, 156], [44, 156]],
    cars: [{ rect: rect(41, 131, 5, 2), rot: 3 }, { rect: rect(48, 134, 5, 2), rot: 1 }],
    blocks: [{ rect: rect(38, 131, 1, 3), rot: 3 }, { rect: rect(38, 134, 1, 3), rot: 3 }],
    civilians: [[10, 127], [24, 138], [36, 127], [57, 138], [90, 127]],
    patrol: [[64, 134], [86, 134], [73, 119], [67, 150]],
    containers: [[59, 112], [82, 113], [64, 149], [88, 150]],
  },
  quai_brumes: {
    spawn: rect(95, 162, 4, 6), exit: rect(94, 158, 5, 14),
    enemies: [[146, 164], [138, 165], [160, 169], [152, 157], [163, 164], [139, 154], [168, 169], [153, 151], [132, 170], [125, 147]],
    reinforcements: [[174, 164], [174, 168], [153, 142], [113, 145]],
    police: [[184, 141], [187, 141], [97, 141], [106, 141]],
    cars: [{ rect: rect(177, 163, 5, 2), rot: 3 }, { rect: rect(183, 166, 5, 2), rot: 1 }],
    blocks: [{ rect: rect(174, 163, 1, 3), rot: 3 }, { rect: rect(174, 166, 1, 3), rot: 3 }],
    civilians: [[120, 159], [131, 169], [150, 159], [170, 159], [174, 170]],
    patrol: [[136, 166], [160, 166], [148, 159], [152, 148]],
    containers: [[139, 156], [153, 145], [125, 151], [165, 159]],
  },
};

export function newStreet(id: NewStreetId): StreetDef {
  const { band, area, capture } = STREET_PLAN[id];
  const p = POSTS[id];
  const at = ([x, z]: Spot): Vec2 => ({ x: x + 0.5, z: z + 0.5 });
  return {
    id, districtId: DISTRICT_PLAN.port.streets.includes(id) ? 'port' : 'centre',
    band: { ...band }, area: { ...area }, captureZone: { ...capture }, playerSpawn: p.spawn, exitZone: p.exit,
    enemySpawns: p.enemies.map(at), reinforcementSpawns: p.reinforcements.map(at), policeSpawns: p.police.map(at),
    policeCarSlots: [...p.cars], roadblockSlots: [...p.blocks], civilianSpawns: p.civilians.map(at), patrol: p.patrol.map(at),
    containerSpots: p.containers.map(([cx, cz]) => ({ cx, cz })),
  };
}
