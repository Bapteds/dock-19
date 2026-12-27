/** Les six rues neuves : postes, entrées, patrouilles, caisses. Propriétaire : dev-monde. Emprises dans `plan.ts`. */
import { QUARTERS } from '../../data';
import type { CellRect, QuarterTurn, StreetDef, StreetId, Vec2 } from '../types';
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

/** Personne ne se poste sur la chaussée : trottoirs, cours, passages. Exporté pour les essais de `tools/check-stability.mjs`. */
export const POSTS: Record<NewStreetId, Posts> = {
  boulevard_lumiere: {
    spawn: rect(113, 20, 4, 6), exit: rect(112, 14, 5, 18),
    enemies: [[160, 15], [166, 30], [138, 15], [150, 15], [134, 30], [155, 30], [129, 8], [159, 9], [170, 15], [143, 36]],
    reinforcements: [[172, 15], [172, 30], [157, 39], [129, 1]],
    police: [[188, 3], [188, 5], [188, 46], [188, 44]],
    cars: [{ rect: rect(179, 18, 5, 2), rot: 3 }, { rect: rect(183, 26, 5, 2), rot: 1 }],
    blocks: [{ rect: rect(174, 17, 1, 3), rot: 3 }, { rect: rect(174, 26, 1, 3), rot: 3 }],
    civilians: [[124, 15], [137, 30], [156, 15], [168, 30], [150, 15], [118, 30]],
    patrol: [[136, 15], [158, 30], [146, 30], [129, 5]],
    containers: [[129, 3], [159, 9], [156, 38], [142, 35]],
  },
  rue_casino: {
    spawn: rect(177, 54, 4, 6), exit: rect(176, 50, 5, 14),
    enemies: [[207, 51], [198, 62], [214, 62], [202, 51], [220, 51], [201, 46], [228, 62], [201, 66], [212, 51], [224, 62]],
    reinforcements: [[238, 51], [238, 62], [201, 80], [201, 39]],
    police: [[175, 33], [175, 86], [188, 86], [238, 88]],
    cars: [{ rect: rect(180, 47, 2, 5), rot: 0 }, { rect: rect(185, 63, 2, 5), rot: 2 }],
    blocks: [{ rect: rect(190, 53, 1, 3), rot: 3 }, { rect: rect(190, 58, 1, 3), rot: 3 }],
    civilians: [[195, 51], [216, 51], [204, 62], [231, 51], [222, 62]],
    patrol: [[198, 51], [222, 62], [206, 62], [204, 81]],
    containers: [[205, 49], [201, 75], [237, 81], [227, 44]],
  },
  place_marche: {
    spawn: rect(113, 96, 4, 6), exit: rect(112, 90, 5, 22),
    enemies: [[148, 71], [141, 80], [156, 79], [150, 88], [138, 72], [159, 72], [135, 82], [145, 66], [162, 82], [131, 72]],
    reinforcements: [[121, 65], [150, 51], [175, 79], [174, 86]],
    police: [[113, 50], [113, 111], [116, 111], [174, 111]],
    cars: [{ rect: rect(122, 97, 5, 2), rot: 3 }, { rect: rect(129, 103, 5, 2), rot: 1 }],
    blocks: [{ rect: rect(133, 94, 1, 3), rot: 3 }, { rect: rect(133, 103, 1, 3), rot: 3 }],
    civilians: [[135, 66], [157, 66], [139, 88], [161, 91], [131, 79], [152, 66]],
    patrol: [[140, 73], [156, 83], [148, 67], [136, 88]],
    containers: [[121, 82], [174, 64], [131, 85], [165, 77]],
  },
  rue_docks: {
    spawn: rect(235, 130, 4, 6), exit: rect(235, 126, 5, 14),
    enemies: [[161, 126], [164, 121], [173, 126], [166, 127], [170, 127], [162, 117], [174, 124], [165, 138], [169, 138], [158, 127]],
    reinforcements: [[173, 127], [171, 138], [167, 111], [167, 149]],
    police: [[188, 114], [188, 116], [188, 155], [188, 153]],
    cars: [{ rect: rect(179, 130, 5, 2), rot: 3 }, { rect: rect(183, 134, 5, 2), rot: 1 }],
    blocks: [{ rect: rect(190, 129, 1, 3), rot: 3 }, { rect: rect(190, 134, 1, 3), rot: 3 }],
    civilians: [[125, 127], [131, 138], [150, 127], [164, 138], [172, 127]],
    patrol: [[137, 127], [160, 138], [161, 117], [135, 139]],
    containers: [[138, 114], [162, 120], [146, 150], [173, 149]],
  },
  rue_conteneurs: {
    spawn: rect(1, 130, 4, 6), exit: rect(0, 126, 5, 14),
    enemies: [[74, 127], [67, 138], [81, 138], [75, 123], [73, 145], [65, 127], [88, 127], [65, 147], [84, 118], [65, 118]],
    reinforcements: [[92, 126], [91, 138], [70, 111], [75, 157]],
    police: [[40, 112], [40, 113], [40, 155], [40, 153]],
    cars: [{ rect: rect(43, 130, 5, 2), rot: 3 }, { rect: rect(47, 134, 5, 2), rot: 1 }],
    blocks: [{ rect: rect(38, 129, 1, 3), rot: 3 }, { rect: rect(38, 134, 1, 3), rot: 3 }],
    civilians: [[10, 127], [24, 138], [36, 127], [57, 138], [90, 127]],
    patrol: [[64, 127], [86, 138], [75, 118], [67, 149]],
    containers: [[59, 117], [82, 117], [66, 149], [88, 150]],
  },
  quai_brumes: {
    spawn: rect(95, 162, 4, 6), exit: rect(94, 158, 5, 15),
    enemies: [[139, 151], [154, 156], [154, 151], [140, 149], [124, 149], [148, 149], [151, 150], [135, 147], [132, 170], [168, 170]],
    reinforcements: [[173, 159], [174, 170], [147, 148], [112, 146]],
    police: [[188, 144], [188, 146], [95, 144], [110, 144]],
    cars: [{ rect: rect(179, 162, 5, 2), rot: 3 }, { rect: rect(183, 166, 5, 2), rot: 1 }],
    blocks: [{ rect: rect(174, 161, 1, 3), rot: 3 }, { rect: rect(174, 166, 1, 3), rot: 3 }],
    civilians: [[120, 159], [131, 170], [150, 159], [170, 159], [174, 170]],
    patrol: [[136, 159], [160, 170], [148, 159], [153, 149]],
    containers: [[139, 150], [153, 149], [125, 151], [165, 158]],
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

/** Une rue à prendre d'un quartier neuf : ses postes sont dans `src/data/quartiers/<id>.json`, `fronts`. */
export function frontStreet(id: StreetId): StreetDef {
  const quarter = QUARTERS.find((q) => q.fronts?.[id]), p = quarter!.fronts![id], at = ([x, z]: Spot): Vec2 => ({ x, z });
  return {
    id, districtId: quarter!.id, band: { ...p.capture }, area: p.area, captureZone: p.capture, playerSpawn: p.spawn, exitZone: p.exit,
    enemySpawns: p.enemies.map(at), reinforcementSpawns: p.reinforcements.map(at), policeSpawns: p.police.map(at),
    policeCarSlots: [...p.cars], roadblockSlots: [...p.blocks], civilianSpawns: p.civilians.map(at), patrol: p.patrol.map(at),
    containerSpots: p.containers.map(([cx, cz]) => ({ cx, cz })),
  };
}
