/**
 * L'écriture courte des quartiers : parcelles, clôtures, allées, sols et emplacements réservés, changés en bâtiments, objets et terrains
 * ordinaires avant que quiconque les lise. Rien d'autre dans le jeu ne connaît ces champs : ce qui se voit et ce qui bloque viennent donc
 * de la même liste. Propriétaire : dev-monde. Mode d'emploi : docs/grande-carte/QUARTIERS.md. Contrôle : `node tools/check-quarter.mjs <quartier>`.
 *
 * Repère d'une parcelle : `u` vers la droite et `v` vers la rue, en mètres depuis son centre, vus par quelqu'un qui est dans la rue et regarde la façade.
 */
import type { AssetId, QuarterBuilding, QuarterData, QuarterObject } from '../../core/types';
import assets from '../assets.json';

type Dot = [x: number, z: number];
/** Ce qu'on a sous les pieds, et le genre de terrain qui le dessine. */
const SOLS = { herbe: 'jardin', paves: 'place', gravier: 'sport', beton: 'quai', bitume: 'parking', terre: 'friche' } as const;
export type Sol = keyof typeof SOLS;
/**
 * Clôtures : le modèle, celui qui le remplace tant qu'il n'est pas dans `assets.json`, et ce qui arrête la marche quand le modèle ne couvre
 * personne. Un grillage laisse voir et tirer, personne ne le traverse.
 */
const CLOTURES = {
  haie_basse: { secours: 'muret' }, haie_haute: { secours: 'muret' }, cloture_bois: { secours: 'cloture' }, cloture: { secours: 'cloture' },
  palissade: { secours: 'muret' }, muret_pierre: { secours: 'muret' }, muret: { secours: 'muret' }, grillage: { secours: 'cloture' },
} as const;
export type Cloture = keyof typeof CLOTURES;

/** Passage : où (`x`, `z`), largeur, et `portail` s'il est fermé d'une grille que personne ne passe. */
type Porte = [x: number, z: number, largeur: number, fermeture?: 'portail'];
interface Ligne { id: string; modele: Cloture; points: Dot[]; ferme?: boolean; portes?: Porte[] }
/** Ponton sur l'eau, où l'on marche : morceaux de 10 m bout à bout, du quai vers le large. */
interface Ponton { id: string; points: Dot[] }
interface Allee { id: string; sol: Sol; largeur: number; points: Dot[] }
type Cote = 'rue' | 'fond' | 'gauche' | 'droite';
interface Parcelle {
  id: string; street: string; at: Dot; angle: number; taille: [largeur: number, profondeur: number]; sol?: Sol;
  /** Le premier est le principal : le passage de la rue s'ouvre devant sa porte. `place` : [u, v] ; `tourne` : degrés de plus que la parcelle. */
  batiments?: (Omit<QuarterBuilding, 'at' | 'angle' | 'street'> & { place: Dot; tourne?: number; street?: string })[];
  cloture?: Partial<Record<Cote | 'tour' | 'cotes', Cloture | null>>;
  /** Largeur du passage devant la porte principale, 2 m d'office ; 0 : aucun. */
  entree?: number;
  passages?: [cote: Cote, ou: number, largeur: number, fermeture?: 'portail'][];
  /** Allée pour voiture : de la rue jusqu'à `v`, sur `largeur` mètres (3 d'office) autour de `u`. La clôture s'ouvre pour elle. */
  allee?: { u: number; v: number; largeur?: number; sol?: Sol };
  /** Terrasses, cours, plates-bandes : [sol, u, v, largeur, profondeur]. */
  sols?: [sol: Sol, u: number, v: number, largeur: number, profondeur: number][];
  /** [modèle, u, v, degrés de plus que la parcelle]. Ajouter à la fin : leur rang fait leur nom. */
  objets?: [asset: string, u: number, v: number, tourne?: number][];
}
export interface Reserve { id: string; kind: 'rue' | 'cachette' | 'fourriere'; name: string; at: Dot; taille: [largeur: number, profondeur: number]; angle?: number; street?: string }
/** Champs de plus que `QuarterData`, écrits dans les mêmes fichiers. */
export interface Ecrit {
  /** Sol de tout le quartier, sous ses terrains : des pavés à la place de l'herbe. */
  fond?: Sol;
  sols?: { id: string; sol: Sol; points: Dot[] }[];
  allees?: Allee[]; clotures?: Ligne[]; pontons?: Ponton[]; parcelles?: Parcelle[]; reserves?: Reserve[];
  /** Lampadaires de rue à avancer ou à reculer le long de leur rue, en mètres : { "lampe:<rue>:<côté>:<rang>": 7 }. */
  lampes?: Record<string, number>;
  /** Identifiants de bâtiments retirés : ils ne resservent jamais. */
  retired?: string[];
  terrains?: { id: string; name: string; kind: string; points: Dot[] }[];
}
/** Un morceau de clôture : `piece` remplace l'emprise du modèle, `stops` arrête la marche même si le modèle ne couvre pas. */
export interface Pose extends Omit<QuarterObject, 'asset'> { asset: string; piece?: [long: number, large: number]; stops?: boolean; /** On marche dessus, même sur l'eau. */ deck?: boolean; /** Plus bas que le quai : un bateau à flot, tout entier dans l'eau. */ y?: number }

const wrong = (text: string): never => { throw new Error(`Quartier mal écrit : ${text}`); };
const cent = (n: number) => Math.round(n * 100) / 100, has = (id: string): id is AssetId => id in assets;
/** Modèles écrits mais pas encore fabriqués : le jeu tourne avec un autre à la place, `check-quarter` les nomme. */
export const MANQUANTS = new Map<string, string>();
function known(asset: string, instead: AssetId | null): AssetId | null {
  if (has(asset)) return asset;
  MANQUANTS.set(asset, instead ?? 'rien');
  return instead;
}
const PIECE = 2, GATE = 4.4, DOCK = { asset: 'corniche_ponton', long: 10, wide: 2.4, under: -0.95 };

/** Morceaux de 2 m bout à bout, sans jour où se glisser : chacun couvre une bande assez large pour que ses cases se touchent par un côté. */
function fence({ id, modele, points, ferme, portes = [] }: Ligne): Pose[] {
  const kind = CLOTURES[modele] ?? wrong(`${id}, clôture inconnue ${modele}. Il y a : ${Object.keys(CLOTURES).join(', ')}`), asset = known(modele, kind.secours)!, stops = modele === 'grillage';
  if (points.length < 2) wrong(`${id}, une clôture a deux points au moins`);
  const line = ferme ? [...points, points[0]] : points, at = [0], out: Pose[] = [];
  for (let i = 1; i < line.length; i++) at.push(at[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  /** Où ce point tombe sur la ligne. */
  const holes = portes.map(([x, z, wide, shut]) => {
    let gap = Infinity, where = 0, turn = 0;
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], dx = line[i][0] - ax, dz = line[i][1] - az, len2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2)), d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (d < gap) { gap = d; where = at[i - 1] + t * Math.sqrt(len2); turn = (Math.atan2(-dz, dx) * 180) / Math.PI; }
    }
    if (gap > 1.5) wrong(`${id}, le passage ${x},${z} est à ${cent(gap)} m de la clôture`);
    return { from: where - wide / 2, to: where + wide / 2, x, z, turn, shut };
  });
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], len = at[i] - at[i - 1], ux = (line[i][0] - ax) / len, uz = (line[i][1] - az) / len, turn = (Math.atan2(-uz, ux) * 180) / Math.PI, flat = Math.abs(turn / 90 - Math.round(turn / 90)) < 1e-4;
    // Droite, elle se cale sur les cases : une case de plus au bout le plus à l'est ou au sud ferme le coin.
    const more = flat && ux + uz < 0 ? 1 : 0, last = flat && ux + uz > 0 ? 1 : 0;
    // Ce qui reste entre les passages. Un morceau porte le numéro de son mètre sur la ligne, pas un rang dans la carte.
    let left: [number, number][] = [[-more, len + last]];
    for (const h of holes) left = left.flatMap(([a, b]): [number, number][] => { const x = h.from - at[i - 1], y = h.to - at[i - 1]; return y <= a || x >= b ? [[a, b]] : ([[a, x], [y, b]] as [number, number][]).filter(([p, q]) => q - p > 0.5); });
    for (const [a, b] of left) {
      const n = Math.max(1, Math.ceil((b - a) / PIECE - (flat ? 0.001 : 0.05))), step = (b - a) / n, long = b - a < 1.5 ? 1 : PIECE;
      for (let k = 0; k < n; k++) {
        const mid = a + (k + 0.5) * step, x = ax + ux * mid, z = az + uz * mid, name = `${id}_${i}_${Math.round(at[i - 1] + mid + 1)}`;
        out.push(flat ? { id: name, asset, at: square(x, z, turn, long), angle: turn, stops, piece: [long, 1] }
          : { id: name, asset, at: [cent(x), cent(z)], angle: cent(turn), stops, piece: [cent(step + 0.3), cent(Math.abs(ux) + Math.abs(uz))] });
      }
    }
  }
  holes.forEach((h, n) => { if (h.shut) { const gate = known('portail', 'muret')!; out.push({ id: `${id}_portail_${n}`, asset: gate, at: [h.x, h.z], angle: cent(h.turn), stops: true, piece: [Math.max(GATE, h.to - h.from), 1.42] }); } });
  // Deux morceaux d'un petit bout peuvent tomber au même mètre : le second prend une lettre.
  const seen = new Set<string>();
  for (const p of out) { while (seen.has(p.id)) p.id += 'b'; seen.add(p.id); }
  return out;
}
/** Un ponton : ses planches, et sous elles le même morceau plus bas, dont les pieux descendent dans l'eau. */
function dock({ id, points }: Ponton): Pose[] {
  if (points.length < 2) wrong(`${id}, un ponton a deux points au moins`);
  return points.slice(1).flatMap(([x, z], i) => {
    const [ax, az] = points[i], len = Math.hypot(x - ax, z - az), n = Math.max(1, Math.round(len / DOCK.long)), step = len / n, turn = cent((Math.atan2(x - ax, z - az) * 180) / Math.PI);
    return Array.from({ length: n }, (_, k) => k).flatMap((k): Pose[] => {
      const at: Dot = [cent(ax + ((x - ax) * (k + 0.5)) / n), cent(az + ((z - az) * (k + 0.5)) / n)], name = `${id}_${i + 1}_${k + 1}`;
      return [{ id: name, asset: DOCK.asset, at, angle: turn, deck: true, piece: [DOCK.wide, cent(step + 0.6)] }, { id: `${name}_pieux`, asset: DOCK.asset, at, angle: turn, y: DOCK.under, deck: true, piece: [DOCK.wide, cent(step)] }];
    });
  });
}
/** Milieu d'un morceau droit de `long` cases, calé sur elles. */
function square(x: number, z: number, turn: number, long: number): Dot {
  const across = Math.round(turn / 90) % 2 !== 0, w = across ? 1 : long, d = across ? long : 1;
  return [Math.floor(x - w / 2 + (w === 1 ? 0.5 : 0) + 1e-6) + w / 2, Math.floor(z - d / 2 + (d === 1 ? 0.5 : 0) + 1e-6) + d / 2];
}

/** Bande de `wide` mètres autour d'une ligne brisée. */
function ribbon(id: string, points: Dot[], wide: number): Dot[] {
  if (points.length < 2) wrong(`${id}, une allée a deux points au moins`);
  const side = (k: number): Dot[] => points.map(([x, z], i) => {
    const [ax, az] = points[Math.max(0, i - 1)], [bx, bz] = points[Math.min(points.length - 1, i + 1)], a = Math.hypot(x - ax, z - az) || 1, b = Math.hypot(bx - x, bz - z) || 1;
    const u = i ? [(x - ax) / a, (z - az) / a] : [(bx - x) / b, (bz - z) / b], v = i < points.length - 1 ? [(bx - x) / b, (bz - z) / b] : u, nx = -(u[1] + v[1]), nz = u[0] + v[0], n = Math.hypot(nx, nz) || 1;
    const far = (k * wide) / 2 / Math.max(0.4, (-u[1] * nx + u[0] * nz) / n);
    return [cent(x + (nx / n) * far), cent(z + (nz / n) * far)];
  });
  return [...side(1), ...side(-1).reverse()];
}

/** Ces champs changés en ce que tout le jeu lit déjà. L'ordre d'écriture est gardé : ce qui existait d'abord. */
export function developper(q: QuarterData): QuarterData {
  const w = q as QuarterData & Ecrit, buildings: QuarterBuilding[] = [...q.buildings ?? []], objects: Pose[] = [...q.objects ?? []], terrains = [...w.terrains ?? []];
  const ground = (id: string, sol: Sol, points: Dot[]) => { terrains.push({ id, name: '', kind: SOLS[sol] ?? wrong(`${id}, sol inconnu ${sol}. Il y a : ${Object.keys(SOLS).join(', ')}`), points }); };
  if (w.fond) ground(`${q.id}_fond`, w.fond, q.district?.contour ?? wrong(`${q.id}, \`fond\` demande un \`district\``));
  for (const s of w.sols ?? []) ground(s.id, s.sol, s.points);
  for (const a of w.allees ?? []) ground(a.id, a.sol, ribbon(a.id, a.points, a.largeur));
  for (const c of w.clotures ?? []) objects.push(...fence(c));
  for (const p of w.pontons ?? []) objects.push(...dock(p));
  for (const p of w.parcelles ?? []) {
    const { id, at: [x, z], angle, taille: [wide, deep] } = p, a = (angle * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a), i = wide / 2, j = deep / 2;
    if (!(wide > 0 && deep > 0) || typeof angle !== 'number') wrong(`${id}, une parcelle a \`at\`, \`angle\` et \`taille\``);
    const put = (u: number, v: number): Dot => [cent(x + u * c + v * s), cent(z - u * s + v * c)], box = (u: number, v: number, w: number, d: number): Dot[] => [put(u - w / 2, v - d / 2), put(u + w / 2, v - d / 2), put(u + w / 2, v + d / 2), put(u - w / 2, v + d / 2)];
    ground(`${id}_sol`, p.sol ?? 'herbe', box(0, 0, wide, deep));
    (p.sols ?? []).forEach(([sol, u, v, w, d], n) => ground(`${id}_sol_${n}`, sol, box(u, v, w, d)));
    const { allee } = p, road = allee && (allee.largeur ?? 3);
    // Jusque sous le trottoir, qui passe dessus.
    if (allee) ground(`${id}_allee`, allee.sol ?? 'gravier', box(allee.u, (allee.v + j + 3) / 2, road!, j + 3 - allee.v));
    const [main] = p.batiments ?? [];
    for (const { place: [u, v], tourne = 0, street = p.street, ...b } of p.batiments ?? []) buildings.push({ ...b, at: put(u, v), angle: (((angle + tourne) % 360) + 360) % 360, street });
    const { tour, cotes, ...own } = p.cloture ?? {}, of = (k: Cote): Cloture | null => (k in own ? own[k] : (k === 'gauche' || k === 'droite') && cotes !== undefined ? cotes : tour) ?? null;
    const doors: NonNullable<Parcelle['passages']> = [...p.passages ?? []], entry = p.entree ?? 2;
    if (allee) doors.push(['rue', allee.u, road! + 1]);
    if (main && !main.blind && entry > 0) doors.push(['rue', main.place[0], entry]);
    const ends: Record<Cote, [Dot, Dot]> = { rue: [[-i, j], [i, j]], droite: [[i, j], [i, -j]], fond: [[i, -j], [-i, -j]], gauche: [[-i, -j], [-i, j]] };
    for (const k of ['rue', 'droite', 'fond', 'gauche'] as const) {
      const modele = of(k), [p0, p1] = ends[k];
      if (!modele) continue;
      objects.push(...fence({
        id: `${id}_${k}`, modele, points: [put(...p0), put(...p1)],
        portes: doors.filter(([o]) => o === k).map(([, where, w, shut]): Porte => { const [u, v] = k === 'rue' ? [where, j] : k === 'fond' ? [where, -j] : [k === 'droite' ? i : -i, where]; return [...put(u, v), w, ...(shut ? [shut] : [])] as Porte; }),
      }));
    }
    const rank = new Map<string, number>();
    for (const [asset, u, v, turn = 0] of p.objets ?? []) { const n = (rank.get(asset) ?? 0) + 1; rank.set(asset, n); objects.push({ id: `${id}_${asset}_${n}`, asset, at: put(u, v), angle: (((angle + turn) % 360) + 360) % 360 }); }
  }
  for (const id of w.retired ?? []) if (buildings.some((b) => b.id === id)) wrong(`${id} est dans \`retired\`, il ne ressert jamais`);
  for (const b of buildings) b.asset = known(b.asset, 'bloc_maison')!;
  return {
    ...q, buildings, terrains,
    objects: objects.flatMap((o) => { const asset = known(o.asset, null); return asset ? [{ ...o, asset }] : []; }),
  } as QuarterData;
}
