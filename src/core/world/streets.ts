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
    spawn: rect(121, -4, 4, 6), exit: rect(120, -10, 5, 18),
    enemies: [[168, -9], [174, 6], [146, -9], [158, -9], [142, 6], [170, 6], [137, -16], [167, -15], [178, -9], [151, 12]],
    reinforcements: [[180, -9], [180, 6], [165, 15], [137, -23]],
    police: [[196, -21], [196, -19], [196, 22], [196, 20]],
    cars: [{ rect: rect(187, -6, 5, 2), rot: 3 }, { rect: rect(191, 2, 5, 2), rot: 1 }],
    blocks: [{ rect: rect(182, -7, 1, 3), rot: 3 }, { rect: rect(182, 2, 1, 3), rot: 3 }],
    civilians: [[132, -9], [145, 6], [164, -9], [176, 6], [158, -9], [126, 6]],
    patrol: [[144, -9], [166, 6], [154, 6], [137, -19]],
    containers: [[137, -21], [167, -15], [164, 14], [150, 11]],
  },
  rue_casino: {
    spawn: rect(189, 51, 4, 6), exit: rect(188, 47, 5, 14),
    enemies: [[219, 48], [210, 59], [226, 59], [214, 48], [232, 48], [213, 43], [240, 59], [213, 63], [224, 48], [236, 59]],
    reinforcements: [[250, 48], [250, 59], [213, 77], [213, 36]],
    police: [[187, 30], [187, 83], [200, 83], [252, 82]],
    cars: [{ rect: rect(192, 44, 2, 5), rot: 0 }, { rect: rect(197, 60, 2, 5), rot: 2 }],
    blocks: [{ rect: rect(202, 50, 1, 3), rot: 3 }, { rect: rect(202, 55, 1, 3), rot: 3 }],
    civilians: [[207, 48], [228, 48], [216, 59], [243, 48], [234, 59]],
    patrol: [[210, 48], [234, 59], [218, 59], [216, 88]],
    containers: [[217, 46], [213, 72], [249, 78], [239, 41]],
  },
  place_marche: {
    spawn: rect(124, 99, 4, 6), exit: rect(123, 93, 5, 22),
    enemies: [[159, 74], [152, 83], [167, 82], [161, 91], [149, 75], [170, 75], [146, 85], [156, 69], [173, 85], [142, 75]],
    reinforcements: [[132, 68], [161, 54], [186, 82], [185, 89]],
    police: [[124, 53], [124, 114], [127, 114], [185, 114]],
    cars: [{ rect: rect(133, 100, 5, 2), rot: 3 }, { rect: rect(140, 106, 5, 2), rot: 1 }],
    blocks: [{ rect: rect(144, 97, 1, 3), rot: 3 }, { rect: rect(144, 106, 1, 3), rot: 3 }],
    civilians: [[146, 69], [168, 69], [150, 91], [172, 94], [142, 82], [163, 69]],
    patrol: [[151, 76], [167, 86], [159, 70], [147, 91]],
    containers: [[132, 85], [185, 67], [142, 88], [176, 80]],
  },
  rue_docks: {
    spawn: rect(241, 134, 4, 6), exit: rect(241, 130, 5, 14),
    enemies: [[167, 130], [170, 125], [179, 130], [172, 131], [176, 131], [168, 121], [180, 128], [171, 142], [175, 142], [164, 131]],
    reinforcements: [[179, 131], [177, 142], [173, 115], [173, 153]],
    police: [[194, 118], [194, 120], [194, 159], [194, 157]],
    cars: [{ rect: rect(185, 134, 5, 2), rot: 3 }, { rect: rect(189, 138, 5, 2), rot: 1 }],
    blocks: [{ rect: rect(196, 133, 1, 3), rot: 3 }, { rect: rect(196, 138, 1, 3), rot: 3 }],
    civilians: [[131, 131], [137, 142], [156, 131], [170, 142], [178, 131]],
    patrol: [[143, 131], [166, 142], [167, 121], [141, 143]],
    containers: [[144, 118], [168, 124], [152, 154], [179, 153]],
  },
  rue_conteneurs: {
    spawn: rect(0, 123, 4, 6), exit: rect(-1, 118, 5, 14),
    enemies: [[72, 129], [65, 140], [79, 140], [73, 125], [73, 148], [63, 129], [86, 129], [63, 149], [82, 120], [63, 120]],
    reinforcements: [[90, 128], [89, 140], [68, 113], [73, 159]],
    police: [[38, 114], [38, 115], [38, 157], [38, 155]],
    cars: [{ rect: rect(41, 132, 5, 2), rot: 3 }, { rect: rect(45, 136, 5, 2), rot: 1 }],
    blocks: [{ rect: rect(36, 129, 1, 3), rot: 3 }, { rect: rect(36, 134, 1, 3), rot: 3 }],
    civilians: [[8, 122], [22, 137], [34, 125], [55, 140], [88, 129]],
    patrol: [[62, 129], [84, 140], [73, 120], [65, 151]],
    containers: [[57, 119], [80, 119], [64, 151], [86, 152]],
  },
  quai_brumes: {
    spawn: rect(95, 166, 4, 6), exit: rect(94, 162, 5, 15),
    enemies: [[139, 155], [154, 160], [154, 155], [140, 153], [124, 153], [148, 153], [151, 154], [135, 150], [132, 174], [168, 174]],
    reinforcements: [[173, 163], [174, 174], [147, 152], [112, 150]],
    police: [[188, 148], [188, 150], [95, 148], [110, 148]],
    cars: [{ rect: rect(179, 166, 5, 2), rot: 3 }, { rect: rect(183, 170, 5, 2), rot: 1 }],
    blocks: [{ rect: rect(174, 165, 1, 3), rot: 3 }, { rect: rect(174, 170, 1, 3), rot: 3 }],
    civilians: [[120, 163], [131, 174], [150, 163], [170, 163], [174, 174]],
    patrol: [[136, 163], [160, 174], [148, 163], [153, 153]],
    containers: [[139, 154], [153, 153], [125, 155], [165, 162]],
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
