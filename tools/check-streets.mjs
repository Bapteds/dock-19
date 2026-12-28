#!/usr/bin/env node
/**
 * Contrôle des rues de « Clan » : fait passer le gabarit de chaque véhicule dans chaque voie, virage, carrefour et rue.
 * Ne modifie rien dans le projet. Aucune dépendance : `rolldown` du projet assemble `src/core` et `src/data` en mémoire.
 *
 * --quartier=<id> : seulement les rues, les croisements, les adresses et les objets de ce quartier. `--coeur=<fichier>` : ville déjà assemblée, par `check-ville.mjs`.
 *
 *   node tools/check-streets.mjs [--projet <dossier>] [--json <fichier>] [--vehicules bus,camion] [--sans-garees] [--rapide] [--strict]
 *
 * --sans-garees : retire les voitures garées de la carte (il ne reste que ce qui est fixe).
 * --rapide      : sans les recherches de trajectoire (parties C et D), quelques secondes au lieu de quelques minutes.
 * --strict      : pour `npm run check`, moins d'une minute sur la ville entière, partagé entre plusieurs processus. `--tout` : tous les défauts, pas seulement 40. Comme `--rapide`, n'écrit que ce qui ne va pas, et code de sortie 1 si un véhicule,
 *                 bus compris, touche quelque chose dans une voie, un virage ou un croisement, s'il manque une voie, si quoi que ce
 *                 soit est posé sur la chaussée, ou si une adresse est coupée de la rue (la place du Marché est piétonne).
 *
 * Ce qu'il lit : `map.roads.lanes` (des suites de points, donc n'importe quel angle), `map.ways`, `map.cells`, `map.ground`,
 * `map.objects`, `map.buildings`, `ASSETS`, `VEHICLES`. Si l'un change de forme avec la grande carte, tout est dans ADAPTATEUR.
 *
 *  A  voies et virages existants : la carrosserie suit la voie comme dans `flow.ts` (`advance`), l'arrière traîne derrière.
 *  B  voies absentes : ce qui manque aujourd'hui (rue de la Gare, Banlieue à l'est de l'avenue de l'Ouest), aux places de `ROADS`.
 *  C  traversée au volant, d'un bout à l'autre de chaque rue, rayon de braquage réel, sans marche arrière.
 *  D  virages au volant, de voie à voie, rayon de braquage réel, sans marche arrière.
 *  E  largeurs, coupe par coupe.   F  objets sur la chaussée.   G  adresses.   H  abris autour des zones à prendre.
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const arg = (name, value) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? value : process.argv[i + 1]; };
const has = (name) => process.argv.includes(`--${name}`);
const ICI = dirname(fileURLToPath(import.meta.url)), PROJET = resolve(arg('projet', join(ICI, '..'))), TMP = join(tmpdir(), 'clan-rues');

/** Une autre ville que celle du jeu : `--quartiers=<fichier.json>`, une liste de quartiers. `--essai` : la petite ville de `tools/quartiers/essai.json`. */
const AUTRE = has('essai') ? join(ICI, 'quartiers/essai.json') : (process.argv.find((a) => a.startsWith('--quartiers=')) ?? '').slice(12);
if (AUTRE) globalThis.CLAN_QUARTIERS = JSON.parse(readFileSync(resolve(AUTRE), 'utf8'));

// ------------------------------------------------------------------ Chargement
async function charge() {
  const need = createRequire(join(PROJET, 'package.json'));
  const { rolldown } = await import(pathToFileURL(need.resolve('rolldown')).href);
  const entree = 'virtual:rues';
  const src = (p) => JSON.stringify(join(PROJET, 'src', p));
  const code = `
    export * as MONDE from ${src('core/world/index.ts')};
    export { CELL_KINDS, GROUND_KINDS } from ${src('core/types.ts')};
    export * as PONT from ${src('core/world/deck.ts')};
    export { cellsOf } from ${src('core/query.ts')};
    export { ASSETS, QUARTERS, VEHICLES } from ${src('data/index.ts')};
    export { shapeOf, movePose } from ${src('core/traffic/common.ts')};`;
  const build = await rolldown({
    input: entree, platform: 'node', cwd: PROJET, logLevel: 'silent',
    plugins: [{ name: 'entree', resolveId: (id) => (id === entree ? id : null), load: (id) => (id === entree ? { code, moduleType: 'ts' } : null) }],
  });
  mkdirSync(TMP, { recursive: true });
  const file = join(TMP, `coeur-${process.pid}.mjs`);
  await build.write({ file, format: 'esm', codeSplitting: false });
  const mod = await import(pathToFileURL(file).href);
  const { rmSync } = await import('node:fs');
  rmSync(file, { force: true });
  return mod;
}
const valeur = (nom) => (process.argv.find((a) => a.startsWith(`--${nom}=`)) ?? '').slice(nom.length + 3) || null, COEUR = valeur('coeur'), SEUL = valeur('quartier');
const { MONDE, PONT, CELL_KINDS, GROUND_KINDS, ASSETS, QUARTERS = [], VEHICLES, shapeOf, movePose, cellsOf } = COEUR ? await import(pathToFileURL(resolve(COEUR)).href) : await charge();
/** Un seul quartier : ses rues, celles qui les croisent, et tout ce qui y est posé. Sans `--quartier`, tout. */
const LUI = SEUL ? QUARTERS.find((q) => q.id === SEUL) : null;
if (SEUL && !LUI) { console.error(`Quartier inconnu : ${SEUL}`); process.exit(1); }
const SES_CHOSES = LUI && new Set([...LUI.buildings ?? [], ...LUI.objects ?? []].map((b) => b.id));
const a_lui = (id) => !SES_CHOSES || SES_CHOSES.has(id.split(':')[0]);
/** Formes des rues et virages des longs véhicules : absents d'une carte d'avant la grande ville. */
/** Rues droites promises par le plan : plus aucune, toutes les rues sont en ligne. */
const ROADS = [];
const { ROAD_SHAPES = [], WIDE_TURNS = new Map() } = MONDE, STRICT = has('strict');
/** La carte, avec des noms à la place des octets. L'index d'une case est celui de `case_`. */
const carte = MONDE.getMap(), map = { ...carte, cells: Array.from(carte.cells, (c) => CELL_KINDS[c]), ground: Array.from(carte.ground, (g) => GROUND_KINDS[g]) };
const { x0: X0, z0: Z0, width: W, depth: D } = map;
const case_ = (cx, cz) => (cx < X0 || cz < Z0 || cx >= X0 + W || cz >= Z0 + D ? -1 : (cz - Z0) * W + cx - X0);

// ------------------------------------------------------------------ ADAPTATEUR
const SANS_GAREES = has('sans-garees');
const estVehicule = (asset) => ASSETS[asset]?.category === 'vehicule' || asset in VEHICLES;
/** Grillages et portails : pleins, même si leur modèle ne couvre personne. */
const ARRETE = new Set(QUARTERS.flatMap((q) => (q.objects ?? []).filter((o) => o.stops).map((o) => o.id)));
/** Qui remplit chaque case pleine. */
const plein = new Uint8Array(W * D), qui = new Array(W * D).fill(null);
for (let i = 0; i < plein.length; i++) if (map.cells[i] !== 'libre') plein[i] = 1;
const pose = (o, genre) => {
  const lui = { id: o.id, asset: o.asset, genre, rect: o.rect };
  cellsOf(o, (x, z) => {
    const i = case_(x, z);
    if (i < 0 || !plein[i]) return;
    if (SANS_GAREES && genre === 'garee') { plein[i] = 0; return; }
    qui[i] = lui;
    if (o.angle) biais[i] = 1;
  });
  // En biais : la carrosserie se mesure à son vrai rectangle, comme dans `touch` (traffic/common.ts), pas à ses cases.
  if (o.angle && (ASSETS[o.asset].cover !== 'aucune' || ARRETE.has(o.id)) && !(SANS_GAREES && genre === 'garee')) BIAIS.push({ ...lui, x: o.rect.cx + o.rect.w / 2, z: o.rect.cz + o.rect.d / 2, h: o.angle, w: o.rect.w, l: o.rect.d });
};
const biais = new Uint8Array(W * D), BIAIS = [];
for (const b of map.buildings) pose(b, 'batiment');
for (const o of map.objects) pose(o, estVehicule(o.asset) ? 'garee' : 'objet');
const sol = (x, z) => map.ground[case_(Math.floor(x), Math.floor(z))] ?? null;
/** Hors de la carte la rue continue (décor) : on n'y compte rien. */
const dur = (cx, cz) => { const i = case_(cx, cz); return i >= 0 && plein[i] === 1; };
const chaussee = (cx, cz) => { const i = case_(cx, cz); return i < 0 || map.ground[i] === 'route'; };

const MODELES = Object.keys(VEHICLES).filter((m) => !arg('vehicules') || arg('vehicules').split(',').includes(m));
const gabarit = (m) => { const [w, h, l] = ASSETS[m].size; return { m, w, h, l, rayon: VEHICLES[m].turnRadius, lourd: VEHICLES[m].heavy }; };
const GABARITS = MODELES.map(gabarit);
const voies = map.roads.lanes;
/** Une voie est contrôlée si quelque chose du quartier est à moins de 30 m d'elle : une rue du réseau qui le longe en est. */
const SES_VOIES = LUI && (() => {
  const T = 30, tuiles = new Set(), rues = new Set(LUI.streets.map((s) => s.id));
  const marque = (x, z) => { for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) tuiles.add(`${Math.floor(x / T) + i},${Math.floor(z / T) + k}`); };
  for (const o of [...map.buildings, ...map.objects]) if (SES_CHOSES.has(o.id)) marque(o.rect.cx + o.rect.w / 2, o.rect.cz + o.rect.d / 2);
  return new Set(voies.filter((l) => rues.has(l.street) || l.points.some((p) => tuiles.has(`${Math.floor(p.x / T)},${Math.floor(p.z / T)}`))).map((l) => l.id));
})();
const nomVoie = (l) => {
  if (l.street) return l.street;
  const mid = l.points[Math.floor(l.points.length / 2)], a = l.points[0], b = l.points.at(-1);
  if (l.junction !== null && l.junction !== undefined && l.junction >= 0) return `croisement ${l.junction}`;
  const p = l.points.length > 2 ? mid : { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  return map.ways.find((w) => p.x >= w.band.cx && p.x <= w.band.cx + w.band.w && p.z >= w.band.cz && p.z <= w.band.cz + w.band.d)?.id ?? '?';
};
/** Milieu et direction de chaque rue, mètre par mètre. Une rue courbe n'aura qu'à donner ses points ici (`way.points`). */
function axeDe(way, pas = 0.5) {
  const pts = way.points ?? (way.axis === 'x'
    ? [{ x: way.band.cx, z: way.band.cz + way.band.d / 2 }, { x: way.band.cx + way.band.w, z: way.band.cz + way.band.d / 2 }]
    : [{ x: way.band.cx + way.band.w / 2, z: way.band.cz }, { x: way.band.cx + way.band.w / 2, z: way.band.cz + way.band.d }]);
  const out = [];
  let at = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], len = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / len, uz = (b.z - a.z) / len;
    for (let s = pas / 2; s < len; s += pas) out.push({ at: at + s, x: a.x + ux * s, z: a.z + uz * s, ux, uz });
    at += len;
  }
  return out;
}

// ------------------------------------------------------------------ Géométrie
/** Enfoncement d'un rectangle tourné dans un autre, 0 si séparés. h : angle, avant = (sin h, cos h). */
function enfonce(a, b) {
  let least = Infinity;
  for (const r of [a, b]) for (const [ux, uz] of [[Math.sin(r.h), Math.cos(r.h)], [Math.cos(r.h), -Math.sin(r.h)]]) {
    const half = (q) => Math.abs(Math.sin(q.h) * ux + Math.cos(q.h) * uz) * q.l / 2 + Math.abs(Math.cos(q.h) * ux - Math.sin(q.h) * uz) * q.w / 2;
    const gap = half(a) + half(b) - Math.abs((b.x - a.x) * ux + (b.z - a.z) * uz);
    if (gap <= 0) return 0;
    least = Math.min(least, gap);
  }
  return least;
}
const TOLERANCE = 0.03; // SKIN de `traffic/common.ts`
/** Cases touchées par la carrosserie, avec `test(cx, cz)`. */
function touche(corps, test, visite) {
  const r = Math.hypot(corps.w, corps.l) / 2;
  for (let cz = Math.floor(corps.z - r); cz <= corps.z + r; cz++) for (let cx = Math.floor(corps.x - r); cx <= corps.x + r; cx++) {
    if (!test(cx, cz)) continue;
    const e = enfonce(corps, { x: cx + 0.5, z: cz + 0.5, h: 0, w: 1, l: 1 });
    if (e > TOLERANCE) visite(cx, cz, e);
  }
}
function lit(points, at) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], len = Math.hypot(b.x - a.x, b.z - a.z);
    if (at <= len || i === points.length - 1) return { x: a.x + ((b.x - a.x) * at) / len, z: a.z + ((b.z - a.z) * at) / len, h: Math.atan2(b.x - a.x, b.z - a.z) };
    at -= len;
  }
}
const longueur = (p) => p.reduce((s, q, i) => (i ? s + Math.hypot(q.x - p[i - 1].x, q.z - p[i - 1].z) : 0), 0);
function rayonMin(p) {
  let r = Infinity;
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]], ab = Math.hypot(b.x - a.x, b.z - a.z), bc = Math.hypot(c.x - b.x, c.z - b.z), ca = Math.hypot(a.x - c.x, a.z - c.z);
    const s = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x));
    if (s > 1e-6) r = Math.min(r, (ab * bc * ca) / (2 * s));
  }
  return r;
}
/** Suit une ligne comme `advance` (flow.ts) : le pare-chocs avant sur la voie, l'arrière traîné à 80 % de la longueur. */
function suit(points, g, visite, garde = [0, Infinity]) {
  const total = longueur(points), base = g.l * 0.8, back = base - g.l / 2, s0 = lit(points, 0);
  const v = { x: s0.x - Math.sin(s0.h) * g.l / 2, z: s0.z - Math.cos(s0.h) * g.l / 2, h: s0.h, w: g.w, l: g.l };
  for (let at = 0; at <= total + 1e-6; at += 0.2) {
    const p = lit(points, Math.min(at, total));
    const rx = v.x - Math.sin(v.h) * back, rz = v.z - Math.cos(v.h) * back;
    v.h = Math.atan2(p.x - rx, p.z - rz);
    v.x = p.x - Math.sin(v.h) * g.l / 2; v.z = p.z - Math.cos(v.h) * g.l / 2;
    if (at >= garde[0] && at <= garde[1]) visite(v, at);
  }
}
const f1 = (n) => (n === Infinity ? '-' : (Math.round(n * 10) / 10).toString());
const f2 = (n) => (Math.round(n * 100) / 100).toString();

// ------------------------------------------------------------------ A et B : voies
/** Un trajet = des points à suivre, et ce qui l'entoure. `face` : voies d'en face, qu'on ne doit pas mordre. */
function trajetsExistants() {
  const list = [];
  const larges = new Set(WIDE_TURNS.values()), avant = new Map();
  for (const o of voies) for (const n of o.next) { if (!avant.has(n)) avant.set(n, []); avant.get(n).push(o); }
  for (const l of voies) {
    if (larges.has(l.id) || (SES_VOIES && !SES_VOIES.has(l.id))) continue;
    if (l.junction === null) { list.push({ genre: 'voie', id: `voie ${l.id}`, rue: nomVoie(l), points: ouvert(l), lourd: l.heavy, face: l.opposite === null ? [] : [voies[l.opposite].points], garde: [0, Infinity], voie: l }); continue; }
    for (const from of avant.get(l.id) ?? []) for (const to of l.next.map((n) => voies[n])) {
      const large = WIDE_TURNS.has(l.id) ? tourne({ from: from.points, turn: voies[WIDE_TURNS.get(l.id)].points, to: to.points }).points : null;
      list.push(tourne({ large, from: from.points, turn: l.points, to: to.points, lourd: l.heavy, id: `virage ${l.id}`, rue: `${nomVoie(from)} > ${nomVoie(to)}`,
        face: [from.opposite, to.opposite].filter((n) => n !== null).map((n) => voies[n].points), voie: l }));
    }
  }
  return list;
}
/** Un péage est fermé : ses cabines et ses barrières tiennent les 17 derniers mètres, et personne n'y roule. */
const PEAGES = new Set((MONDE.ROAD_ENDS ?? []).filter((e) => e.kind === 'peage').map((e) => e.street));
const ouvert = (l) => (!PEAGES.has(l.street) || (l.next.length && !l.entry) ? l.points : bout(l.points, Math.max(4, longueur(l.points) - 25), l.entry));
function bout(points, dist, fin) {
  const n = longueur(points), a = fin ? Math.max(0, n - dist) : 0, b = fin ? n : Math.min(n, dist), out = [lit(points, a)];
  let s = 0;
  for (let i = 1; i < points.length - 1; i++) { s += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z); if (s > a && s < b) out.push(points[i]); }
  out.push(lit(points, b));
  return out.map(({ x, z }) => ({ x, z }));
}
function tourne({ from, turn, to, ...reste }) {
  const avant = bout(from, 14, true), apres = bout(to, 14, false);
  const n = longueur(avant), points = [...avant, ...turn.slice(1), ...apres.slice(1)];
  const angle = Math.abs(((lit(apres, 0).h - lit(avant, n).h + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
  return { genre: angle > 0.3 ? 'virage' : 'tout droit', points, garde: [n, Infinity], rayon: rayonMin(turn), depart: lit(avant, 0), arrivee: lit(apres, longueur(apres)), ...reste };
}

/** Voies que le plan promet (`ROADS`) mais que la carte ne trace pas, et virages qui manquent avec elles. */
function trajetsAbsents() {
  const list = [], proche = (p, h) => voies.some((l) => l.junction === null && l.points.some((_, i) => {
    if (!i) return false;
    const a = l.points[i - 1], b = l.points[i], len = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / len, uz = (b.z - a.z) / len;
    const t = (p.x - a.x) * ux + (p.z - a.z) * uz;
    return t >= -0.1 && t <= len + 0.1 && Math.abs((p.x - a.x) * uz - (p.z - a.z) * ux) < 0.6 && ux * Math.sin(h) + uz * Math.cos(h) > 0.9;
  })) || map.roads.junctions.some((j) => p.x >= j.rect.cx && p.x <= j.rect.cx + j.rect.w && p.z >= j.rect.cz && p.z <= j.rect.cz + j.rect.d);
  const ligne = (r, lane) => {
    const x = r.axis === 'x', from = x ? r.band.cx : r.band.cz, to = from + (x ? r.band.w : r.band.d), side = (x ? r.band.cz : r.band.cx) + lane.at;
    const p = (v) => (x ? { x: v, z: side } : { x: side, z: v });
    return { p, from, to, h: x ? (lane.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (lane.dir > 0 ? 0 : Math.PI) };
  };
  const manquantes = [];
  for (const r of ROADS) for (const lane of r.lanes) {
    const { p, from, to, h } = ligne(r, lane), face = r.lanes.find((o) => o.dir !== lane.dir);
    let debut = null;
    for (let v = from; v <= to; v++) {
      const manque = v < to && !proche(p(v + 0.5), h);
      if (manque && debut === null) debut = v;
      if (!manque && debut !== null) {
        const a = p(debut), b = p(v), q = ligne(r, face);
        if (v - debut > 3) {
          manquantes.push(r.id);
          list.push({ genre: 'voie', id: `voie absente ${r.id} ${debut}-${v} (${lane.dir > 0 ? '+' : '-'})`, rue: r.id, points: lane.dir > 0 ? [a, b] : [b, a], lourd: r.heavy, face: [[q.p(debut), q.p(v)]], garde: [0, Infinity] });
        }
        debut = null;
      }
    }
  }
  // Virages : une rue absente avec chaque rue qu'elle croise, sauf s'ils existent déjà.
  const dans = (r, p) => p.x >= r.band.cx && p.x <= r.band.cx + r.band.w && p.z >= r.band.cz && p.z <= r.band.cz + r.band.d;
  for (const r of ROADS.filter((o) => manquantes.includes(o.id))) for (const s of ROADS) {
    if (s.axis === r.axis) continue;
    const X = r.axis === 'x' ? r : s, Z = r.axis === 'x' ? s : r;
    if (Z.band.cx > X.band.cx + X.band.w || Z.band.cx + Z.band.w < X.band.cx || X.band.cz > Z.band.cz + Z.band.d || X.band.cz + X.band.d < Z.band.cz) continue;
    if (voies.some((l) => l.junction !== null && l.next.length && dans(X, l.points[0]) && dans(Z, l.points[0]) && Math.abs(Math.sin(lit(l.points, 0).h) - Math.sin(lit(l.points, longueur(l.points)).h)) > 0.5
      && l.points[0].z >= X.band.cz - 0.1 && l.points[0].z <= X.band.cz + X.band.d + 0.1)) continue;
    const x0 = Z.band.cx, x1 = x0 + Z.band.w, z0 = X.band.cz, z1 = z0 + X.band.d, L = 16;
    for (const a of X.lanes) for (const b of Z.lanes) for (const versZ of [true, false]) {
      const az = X.band.cz + a.at, bx = Z.band.cx + b.at;
      // Depuis X vers Z, ou l'inverse : [point d'entrée du carrefour, point de sortie].
      const inX = { x: a.dir > 0 ? x0 : x1, z: az }, outX = { x: a.dir > 0 ? x1 : x0, z: az }, inZ = { x: bx, z: b.dir > 0 ? z0 : z1 }, outZ = { x: bx, z: b.dir > 0 ? z1 : z0 };
      const [e, k, o] = versZ ? [inX, { x: outZ.x, z: inX.z }, outZ] : [inZ, { x: inZ.x, z: outX.z }, outX];
      const arcs = [0, 0.25, 0.5, 0.75, 1].map((t) => ({ x: (1 - t) ** 2 * e.x + 2 * (1 - t) * t * k.x + t * t * o.x, z: (1 - t) ** 2 * e.z + 2 * (1 - t) * t * k.z + t * t * o.z }));
      const avant = versZ ? [{ x: e.x - a.dir * L, z: e.z }, e] : [{ x: e.x, z: e.z - b.dir * L }, e], apres = versZ ? [o, { x: o.x, z: o.z + b.dir * L }] : [o, { x: o.x + a.dir * L, z: o.z }];
      // La rue doit exister de ce côté.
      if (!dans(versZ ? X : Z, avant[0]) || !dans(versZ ? Z : X, apres[1])) continue;
      const fx = X.lanes.find((l) => l.dir !== a.dir), fz = Z.lanes.find((l) => l.dir !== b.dir), ax = X.band.cz + fx.at, bz = Z.band.cx + fz.at;
      const faceX = versZ ? [{ x: avant[0].x, z: ax }, { x: e.x, z: ax }] : [{ x: o.x, z: ax }, { x: apres[1].x, z: ax }];
      const faceZ = versZ ? [{ x: bz, z: o.z }, { x: bz, z: apres[1].z }] : [{ x: bz, z: avant[0].z }, { x: bz, z: e.z }];
      list.push(tourne({ from: avant, turn: arcs, to: apres, lourd: X.heavy && Z.heavy, id: `virage absent ${versZ ? X.id : Z.id} > ${versZ ? Z.id : X.id}`, rue: `${versZ ? X.id : Z.id} > ${versZ ? Z.id : X.id}`, face: [faceX, faceZ] }));
    }
  }
  return list;
}

function passe(t, g) {
  const chocs = new Map();
  let trottoir = 0, enFace = 0;
  const bandes = t.face.flatMap((p) => p.slice(1).map((b, i) => {
    const a = p[i], len = Math.hypot(b.x - a.x, b.z - a.z);
    return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, h: Math.atan2(b.x - a.x, b.z - a.z), w: 1.9, l: len };
  }));
  // Plus de 7 m : il se déporte avant de tourner à droite.
  // Sur un pont, seules ses barrières comptent ; dessous, seules ses rampes. Même règle que le jeu : on monte par le pied.
  const xs = t.points.map((p) => p.x), zs = t.points.map((p) => p.z), x0 = Math.min(...xs) - 45, x1 = Math.max(...xs) + 45, z0 = Math.min(...zs) - 45, z1 = Math.max(...zs) + 45, pres = BIAIS.filter((o) => o.x > x0 && o.x < x1 && o.z > z0 && o.z < z1);
  let niveau = t.voie?.level === 1 ? PONT.levelAt(carte, t.points[0], 1) : 0;
  suit(t.large && g.l > 7 ? t.large : t.points, g, (v, at) => {
    niveau = PONT.levelAt(carte, v, niveau);
    for (const o of pres) {
      if (Math.abs(o.x - v.x) + Math.abs(o.z - v.z) > 40) continue;
      const e = enfonce(v, o), old = chocs.get(o.id);
      if (e > TOLERANCE && (!old || e > old.e)) chocs.set(o.id, { ...o, e, x: v.x, z: v.z, at });
    }
    touche(v, (cx, cz) => { const h = niveau ? carte.deck.get(case_(cx, cz)) : undefined; return h === undefined ? dur(cx, cz) && !biais[case_(cx, cz)] : h === PONT.RAILING; }, (cx, cz, e) => {
      const o = qui[case_(cx, cz)] ?? { id: `case ${cx},${cz}`, asset: map.cells[case_(cx, cz)], genre: 'case' };
      const old = chocs.get(o.id);
      if (!old || e > old.e) chocs.set(o.id, { ...o, e, x: v.x, z: v.z, at });
    });
    if (!niveau) touche(v, (cx, cz) => sol(cx, cz) === 'trottoir', (cx, cz, e) => { trottoir = Math.max(trottoir, e); });
    for (const b of bandes) enFace = Math.max(enFace, enfonce(v, b));
  }, t.garde);
  return { chocs: [...chocs.values()], trottoir, enFace };
}
function partieAB(trajets) {
  return trajets.map((t) => ({ ...t, resultats: GABARITS.map((g) => ({ g, ...passe(t, g), serre: t.rayon !== undefined && t.rayon < g.rayon })) }));
}

// ------------------------------------------------------------------ C et D : au volant
/** Recherche en (x, z, cap) avec le vrai modèle de voiture (`movePose`, cercles de `shapeOf`). Marche avant seulement. */
const PAS = 0.8, CAPS = 60, FIN = 0.4;
const TOUR = 2 * Math.PI;
function conduit(g, departs, but, libre, limites, max = 900000) {
  const s = shapeOf(g.m), k0 = 1 / g.rayon, [x0, z0, x1, z1] = limites;
  const nx = Math.ceil((x1 - x0) / FIN) + 1, nz = Math.ceil((z1 - z0) / FIN) + 1;
  const vu = new Uint8Array(nx * nz * CAPS), px = [], pz = [], ph = [], cout = [], pere = [], tas = [];
  const tient = (x, z, h) => {
    const sin = Math.sin(h), cos = Math.cos(h), r = s.r - TOLERANCE;
    for (const o of s.offsets) {
      const X = x + sin * o, Z = z + cos * o;
      for (let cz = Math.floor(Z - r); cz <= Z + r; cz++) for (let cx = Math.floor(X - r); cx <= X + r; cx++) {
        if (libre(cx, cz)) continue;
        const dx = X - Math.max(cx, Math.min(cx + 1, X)), dz = Z - Math.max(cz, Math.min(cz + 1, Z));
        if (dx * dx + dz * dz < r * r) return false;
      }
    }
    return true;
  };
  const monte = (f, n) => { let i = tas.push([f, n]) - 1; while (i) { const u = (i - 1) >> 1; if (tas[u][0] <= tas[i][0]) break; [tas[u], tas[i]] = [tas[i], tas[u]]; i = u; } };
  const sort = () => { const t = tas[0], b = tas.pop(); if (tas.length) { tas[0] = b; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= tas.length) break; if (c + 1 < tas.length && tas[c + 1][0] < tas[c][0]) c++; if (tas[i][0] <= tas[c][0]) break; [tas[i], tas[c]] = [tas[c], tas[i]]; i = c; } } return t; };
  const ajoute = (x, z, h, c, from) => {
    if (x < x0 || z < z0 || x > x1 || z > z1) return;
    const key = (Math.round((z - z0) / FIN) * nx + Math.round((x - x0) / FIN)) * CAPS + (Math.round((((h % TOUR) + TOUR) % TOUR) / TOUR * CAPS) % CAPS);
    if (vu[key] || !tient(x, z, h)) return;
    vu[key] = 1;
    const n = px.push(x) - 1; pz.push(z); ph.push(h); cout.push(c); pere.push(from);
    monte(c + but.reste(x, z, h) * 1.1, n);
  };
  for (const d of departs) ajoute(d.x, d.z, d.h, 0, -1);
  let loin = Infinity, ici = null, essais = 0;
  while (tas.length && essais++ < max) {
    const n = sort()[1], x = px[n], z = pz[n], h = ph[n], reste = but.reste(x, z, h);
    if (reste < loin) { loin = reste; ici = { x, z }; }
    if (but.fini(x, z, h)) return { ok: true };
    for (const b of [0, 0.5, -0.5, 1, -1]) {
      const p = { x, z, h };
      let bon = true;
      for (let i = 0; i < 2 && bon; i++) { movePose(p, PAS / 2, b * k0, s.pivot); bon = i === 1 || tient(p.x, p.z, p.h); }
      if (bon) ajoute(p.x, p.z, p.h, cout[n] + PAS * (1 + Math.abs(b) * 0.1), n);
    }
  }
  return { ok: false, loin, ici, fini: essais < max };
}
function partieC() {
  const lignes = [];
  for (const way of map.ways.filter((w) => w.kind !== 'place')) {
    // Du premier au dernier mètre de chaussée : l'avenue finit au trottoir du quai.
    const tout = axeDe(way), surRoute = (c) => chaussee(Math.floor(c.x), Math.floor(c.z)), axe = tout.slice(tout.findIndex(surRoute), tout.findLastIndex(surRoute) + 1);
    const total = axe.at(-1).at - axe[0].at, { band: b } = way;
    const dedans = (cx, cz) => case_(cx, cz) < 0 || (cx >= b.cx && cx < b.cx + b.w && cz >= b.cz && cz < b.cz + b.d);
    // Sur la chaussée seule, puis trottoirs permis. Jamais par les cours.
    const regles = { chaussee: (cx, cz) => dedans(cx, cz) && chaussee(cx, cz) && !dur(cx, cz), trottoirs: (cx, cz) => dedans(cx, cz) && !dur(cx, cz) };
    for (const g of GABARITS) {
      const row = { rue: way.id, m: g.m };
      for (const sens of [1, -1]) for (const [nom, libre] of Object.entries(regles)) {
        if (nom === 'trottoirs' && row[`chaussee${sens}`]?.ok) { row[`trottoirs${sens}`] = { ok: true }; continue; }
        const o = sens > 0 ? axe[0] : axe.at(-1), h = Math.atan2(o.ux * sens, o.uz * sens), departs = [], recul = g.l / 2 + 0.3;
        // Tout entier dans la rue au départ comme à l'arrivée.
        const a = { ...o, x: o.x + o.ux * sens * recul, z: o.z + o.uz * sens * recul };
        for (let c = -9; c <= 9; c += 0.35) departs.push({ x: a.x + a.uz * c, z: a.z - a.ux * c, h });
        const avance = (x, z) => ((x - axe[0].x) * a.ux + (z - axe[0].z) * a.uz);
        const reste = (x, z) => (sens > 0 ? total - avance(x, z) : avance(x, z));
        const r = conduit(g, departs, { reste, fini: (x, z) => reste(x, z) <= g.l / 2 + 0.8 }, libre, [b.cx - 1, b.cz - 1, b.cx + b.w + 1, b.cz + b.d + 1]);
        row[`${nom}${sens}`] = r;
      }
      lignes.push(row);
    }
  }
  return lignes;
}
function partieD(trajets) {
  const list = [];
  for (const t of trajets.filter((o) => o.genre === 'virage')) for (const g of GABARITS) {
    if (process.env.SUIVI && g === GABARITS[0]) process.stderr.write(`${list.length} `);
    const xs = t.points.map((p) => p.x), zs = t.points.map((p) => p.z), m = 5;
    const lim = [Math.min(...xs) - m, Math.min(...zs) - m, Math.max(...xs) + m, Math.max(...zs) + m];
    const b = t.arrivee, reste = (x, z) => Math.hypot(b.x - x, b.z - z);
    // À moins de 70 cm de l'axe de la voie d'arrivée, droit à 10° près : il finit dans sa file.
    const fini = (x, z, h) => {
      const dx = x - b.x, dz = z - b.z, long = dx * Math.sin(b.h) + dz * Math.cos(b.h), cote = Math.abs(dx * Math.cos(b.h) - dz * Math.sin(b.h));
      return Math.abs(long) < 3 && cote < 0.7 && Math.cos(h - b.h) > Math.cos(Math.PI / 18);
    };
    // Départ : arrière du véhicule encore dans la voie de départ.
    const d = { x: t.depart.x, z: t.depart.z, h: t.depart.h };
    const r = {};
    for (const [nom, libre] of [['chaussee', (cx, cz) => chaussee(cx, cz) && !dur(cx, cz)], ['trottoirs', (cx, cz) => (chaussee(cx, cz) || sol(cx, cz) === 'trottoir') && !dur(cx, cz)]]) {
      r[nom] = conduit(g, [d], { reste, fini }, libre, lim).ok;
      if (r[nom]) { r.trottoirs = true; break; }
    }
    list.push({ rue: t.rue, id: t.id, m: g.m, rayonVoie: t.rayon, rayonBraquage: g.rayon, absent: t.id.startsWith('virage absent'), ...r });
  }
  return list;
}

// ------------------------------------------------------------------ E : largeurs
function partieE() {
  const list = [];
  for (const way of map.ways) {
    const q = 0.25, sols = { chaussee: [], trottoirG: [], trottoirD: [], facade: [], libreChaussee: [], libreBande: [] }, serre = { v: Infinity };
    for (const c of axeDe(way)) {
      const at = (s) => ({ x: c.x + c.uz * s, z: c.z - c.ux * s });
      const lit_ = (s) => { const p = at(s), i = case_(Math.floor(p.x), Math.floor(p.z)); return i < 0 ? null : { sol: map.ground[i], plein: plein[i], mur: map.cells[i] === 'mur', o: qui[i] }; };
      const c0 = lit_(q / 2);
      if (!c0) continue;
      const croise = map.ways.some((o) => o !== way && o.kind !== 'place' && at(0).x >= o.band.cx && at(0).x < o.band.cx + o.band.w && at(0).z >= o.band.cz && at(0).z < o.band.cz + o.band.d);
      if (croise) continue;
      // Bords de la chaussée, puis des trottoirs, puis premier mur de chaque côté.
      const tp = ROAD_SHAPES.find((r) => r.id === way.id)?.median, demi = tp ? (tp.to - tp.from) / 2 : 0;
      const cote = (sens) => {
        let route = 0, trot = 0, mur = null, sorti = false;
        for (let s = q / 2; s < 60; s += q) {
          const v = lit_(s * sens);
          if (!v) { mur ??= Infinity; break; }
          if (s < demi) { route += q; continue; }
          if (!sorti && v.sol === 'route') route += q; else { sorti = true; if (v.sol === 'trottoir' && trot + route + q / 2 >= s - 1e-6) trot += q; }
          if (v.mur && v.o?.genre === 'batiment' && s > route + trot - 0.5) { mur = s - q / 2; break; }
        }
        return { route, trot, mur: mur ?? Infinity };
      };
      const g = cote(1), d = cote(-1);
      sols.chaussee.push(g.route + d.route); sols.trottoirG.push(g.trot); sols.trottoirD.push(d.trot); sols.facade.push(g.mur + d.mur);
      const libre = (test, half) => { let best = 0, run = 0; for (let s = -half + q / 2; s < half; s += q) { const v = lit_(s); run = v && test(v) ? run + q : 0; best = Math.max(best, run); } return best; };
      const lc = libre((v) => v.sol === 'route' && !v.plein, 12);
      sols.libreChaussee.push(lc);
      if (lc < serre.v) Object.assign(serre, { v: lc, x: c.x, z: c.z });
      sols.libreBande.push(libre((v) => (v.sol === 'route' || v.sol === 'trottoir') && !v.plein, 12));
    }
    const mode = (a) => { const n = new Map(); for (const v of a) n.set(v, (n.get(v) ?? 0) + 1); return [...n].sort((p, r) => r[1] - p[1])[0]?.[0]; };
    const min = (a) => Math.min(...a);
    list.push({ rue: way.id, nom: way.name, chaussee: mode(sols.chaussee), trottoirs: [mode(sols.trottoirG), mode(sols.trottoirD)], facadeMin: min(sols.facade), libreChausseeMin: serre, libreBandeMin: min(sols.libreBande) });
  }
  return list;
}

// ------------------------------------------------------------------ F : objets sur la chaussée
function partieF() {
  const list = [];
  for (const o of [...map.objects, ...map.buildings]) {
    const { cx, cz, w, d } = o.rect;
    let route = 0;
    cellsOf(o, (x, z) => { if (map.ground[case_(x, z)] === 'route') route++; });
    if (!route || (!STRICT && ASSETS[o.asset].cover === 'aucune')) continue;
    const way = map.ways.filter((r) => cx < r.band.cx + r.band.w && cx + w > r.band.cx && cz < r.band.cz + r.band.d && cz + d > r.band.cz)
      .sort((a, b) => Number(!!b.streetId) - Number(!!a.streetId))[0];
    if (!way || way.lines) { list.push({ id: o.id, asset: o.asset, genre: 'objet', rue: way?.id ?? '?', rect: o.rect, cover: ASSETS[o.asset].cover, bord: 0, large: w, reste: 0, trous: [], resteSansGarees: 0, mordVoie: true }); continue; }
    // Travers restant de chaque côté, sur sa longueur, tous obstacles compris, puis sans les voitures garées.
    const along = way.axis === 'x', b = way.band, from = along ? cx : cz, to = from + (along ? w : d);
    const trou = (sansGarees) => {
      let least = { v: Infinity };
      for (let v = from; v < to; v++) {
        const parts = [];
        let run = 0, start = 0;
        const n = along ? b.d : b.w;
        for (let s = 0; s <= n; s++) {
          const i = s === n ? -1 : along ? case_(v, b.cz + s) : case_(b.cx + s, v);
          const ok = i >= 0 && map.ground[i] === 'route' && (!plein[i] || (sansGarees && qui[i]?.genre === 'garee'));
          if (ok) { if (!run) start = s; run++; } else if (run) { parts.push([start, run]); run = 0; }
        }
        const best = Math.max(0, ...parts.map((p) => p[1]));
        if (best < least.v) least = { v: best, parts };
      }
      return least;
    };
    const reste = trou(false), nu = trou(true), side = (along ? cz : cx) - (along ? b.cz : b.cx), wide = along ? d : w;
    const mord = (way.id && ROADS.find((r) => r.id === way.id)?.lanes.some((l) => l.at - 1.5 < side + wide && l.at + 1.5 > side)) ?? false;
    list.push({ id: o.id, asset: o.asset, genre: estVehicule(o.asset) ? 'garee' : map.buildings.includes(o) ? 'batiment' : 'objet', rue: way.id, rect: o.rect, bord: side, large: wide, cover: ASSETS[o.asset].cover,
      reste: reste.v, trous: reste.parts, resteSansGarees: nu.v, mordVoie: mord });
  }
  return list;
}

// ------------------------------------------------------------------ Q : ce que les quartiers posent, à n'importe quel angle
/** Bâtiment ou objet de quartier dans un autre, sur un trottoir, dans l'eau, ou hors de la carte. Un seul mur commun est permis : TOLERANCE_MUR. */
const TOLERANCE_MUR = 0.3;
function partieQ() {
  const mal = [], corps = (o) => ({ o, x: o.rect.cx + o.rect.w / 2, z: o.rect.cz + o.rect.d / 2, h: o.angle ?? 0, w: o.rect.w, l: o.rect.d });
  const neufs = SES_CHOSES ?? new Set(QUARTERS.flatMap((q) => [...q.buildings ?? [], ...q.objects ?? []].map((b) => b.id))), maisons = new Set(map.buildings), tous = [...map.buildings, ...map.objects].map(corps);
  // Rangés par carrés de 60 m : des milliers de morceaux de clôture ne se comparent qu'à leurs voisins.
  const COTE = 60, carres = new Map(), clef = (x, z) => `${Math.floor(x / COTE)},${Math.floor(z / COTE)}`;
  for (const c of tous) { const k = clef(c.x, c.z); if (carres.has(k)) carres.get(k).push(c); else carres.set(k, [c]); }
  const autour = (a) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((k) => carres.get(clef(a.x + i * COTE, a.z + k * COTE)) ?? []));
  // Deux clôtures se rejoignent et se croisent : normal. Avec un mur, une haie peut finir dedans.
  const barriere = new Set(QUARTERS.flatMap((q) => (q.objects ?? []).filter((o) => o.piece).map((o) => o.id)));
  const pontons = new Set(QUARTERS.flatMap((q) => (q.objects ?? []).filter((o) => o.deck).map((o) => o.id)));
  for (const a of tous.filter((c) => neufs.has(c.o.id))) {
    const plein_ = ASSETS[a.o.asset].cover !== 'aucune', cl = barriere.has(a.o.id);
    for (const b of autour(a)) {
      if (cl && (barriere.has(b.o.id) || (maisons.has(b.o) && enfonce(a, b) < 1.5))) continue;
      if (barriere.has(b.o.id) && maisons.has(a.o) && enfonce(a, b) < 1.5) continue;
      if (b === a || (neufs.has(b.o.id) && b.o.id < a.o.id) || Math.abs(a.x - b.x) + Math.abs(a.z - b.z) > 60 || (!plein_ && ASSETS[b.o.asset].cover === 'aucune')) continue;
      if (enfonce(a, b) > TOLERANCE_MUR) mal.push(`${a.o.id} rentre dans ${b.o.id}, vers ${Math.round(a.x)},${Math.round(a.z)}`);
    }
    const sols = new Set();
    let dehors = false;
    cellsOf(a.o, (x, z) => { if (case_(x, z) < 0) dehors = true; else sols.add(map.ground[case_(x, z)]); });
    if (dehors) mal.push(`${a.o.id} sort de la carte`);
    // Un bateau à flot (`y` plus bas que le quai) est tout entier dans l'eau ; un ponton la couvre ; le reste n'y touche pas.
    if (pontons.has(a.o.id)) continue;
    if (a.o.y < -1 && (sols.size !== 1 || !sols.has('eau'))) mal.push(`${a.o.id} est à flot et touche un quai, un ponton ou le sable, vers ${Math.round(a.x)},${Math.round(a.z)}`);
    if (!(a.o.y < -1) && sols.has('eau')) mal.push(`${a.o.id} est dans l'eau : \`y\` s'il est à flot`);
    if ((maisons.has(a.o) || cl) && sols.has('trottoir')) mal.push(`${a.o.id} mord sur un trottoir, vers ${Math.round(a.x)},${Math.round(a.z)}`);
  }
  return mal;
}

// ------------------------------------------------------------------ G : adresses
/** Mètres à pied de la chaussée à chaque case, par les cases libres. La rue est le départ : ce qui n'est pas atteint en est coupé. */
function aPied() {
  const loin = new Float64Array(W * D).fill(Infinity), file = [];
  for (let i = 0; i < W * D; i++) if (map.ground[i] === 'route' && !plein[i]) { loin[i] = 0; file.push(i); }
  // Un chemin de terre n'a pas de voies, mais on y roule.
  for (const l of map.laid?.streets ?? []) if (l.kind === 'chemin') for (let s = l.length; s >= 0; s -= 0.5) {
    const p = lit(l.path, s), i = case_(Math.floor(p.x), Math.floor(p.z));
    if (i >= 0 && loin[i] && !plein[i]) { loin[i] = 0; file.push(i); }
  }
  for (let n = 0; n < file.length; n++) {
    const i = file[n], x = i % W;
    for (const j of [i - W, i + W, x ? i - 1 : -1, x < W - 1 ? i + 1 : -1]) if (j >= 0 && j < W * D && !plein[j] && loin[j] === Infinity) { loin[j] = loin[i] + 1; file.push(j); }
  }
  return loin;
}
function partieG() {
  const loin = aPied();
  return map.entrances.filter((e) => e.kind === 'principale').map((e) => {
    let gap = Infinity;
    for (const l of voies) if (l.junction === null) for (let i = 1; i < l.points.length; i++) {
      const a = l.points[i - 1], b = l.points[i], len2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2, t = Math.max(0, Math.min(1, ((e.pos.x - a.x) * (b.x - a.x) + (e.pos.z - a.z) * (b.z - a.z)) / len2));
      gap = Math.min(gap, Math.hypot(a.x + (b.x - a.x) * t - e.pos.x, a.z + (b.z - a.z) * t - e.pos.z));
    }
    return { id: e.id, rue: e.wayId, voie: gap, pied: loin[case_(Math.floor(e.pos.x), Math.floor(e.pos.z))] ?? Infinity };
  });
}

// ------------------------------------------------------------------ H : abris
function partieH() {
  const list = [];
  for (const [id, s] of Object.entries(map.streets)) {
    const z = s.captureZone, gapR = (r) => Math.hypot(Math.max(z.cx - r.cx - r.w, 0, r.cx - z.cx - z.w), Math.max(z.cz - r.cz - r.d, 0, r.cz - z.cz - z.d));
    const compte = (reach) => {
      const n = { basse: 0, haute: 0, route: { basse: 0, haute: 0 }, garees: { basse: 0, haute: 0 }, cases: { basse: 0, haute: 0, mur: 0 }, detail: {} };
      const mur = new Set();
      for (const o of [...map.objects, ...map.buildings.filter((b) => ASSETS[b.asset].cover !== 'mur' || /^conteneur/.test(b.asset))]) {
        const c = ASSETS[o.asset].cover === 'mur' ? 'haute' : ASSETS[o.asset].cover;
        if (c === 'aucune' || gapR(o.rect) > reach) continue;
        // Dans un bâtiment fermé : pas pour la rue.
        if (map.ground[case_(o.rect.cx, o.rect.cz)] === 'interieur') continue;
        n[c]++; n.detail[o.asset] = (n.detail[o.asset] ?? 0) + 1;
        if (estVehicule(o.asset)) n.garees[c]++;
        let r = false;
        for (let y = o.rect.cz; y < o.rect.cz + o.rect.d; y++) for (let x = o.rect.cx; x < o.rect.cx + o.rect.w; x++) r ||= map.ground[case_(x, y)] === 'route';
        if (r) n.route[c]++;
      }
      // Cases libres collées à un abri, comme `coverAt`.
      for (let y = Math.max(Z0, z.cz - reach); y < Math.min(Z0 + D, z.cz + z.d + reach); y++) for (let x = Math.max(X0, z.cx - reach); x < Math.min(X0 + W, z.cx + z.w + reach); x++) {
        if (map.cells[case_(x, y)] !== 'libre' || map.ground[case_(x, y)] === 'interieur' || gapR({ cx: x, cz: y, w: 1, d: 1 }) > reach) continue;
        let best = 0;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const i = case_(x + dx, y + dz); if (i >= 0) best = Math.max(best, { libre: 0, eau: 0, basse: 1, haute: 2, mur: 3 }[map.cells[i]]); }
        if (best) n.cases[['', 'basse', 'haute', 'mur'][best]]++;
      }
      return n;
    };
    list.push({ rue: id, zone: z, dedans: compte(0), a6: compte(6), a12: compte(12) });
  }
  return list;
}

/** P. Ponts : pente, place sous le tablier, et rampes hors des croisements. */
const PENTE = 0.11;
function partieP() {
  const mal = [];
  for (const s of map.laid.streets) {
    if (!s.pont) continue;
    const [monte, tablier, fin, bas] = s.pont;
    if (!(monte < tablier && tablier <= fin && fin < bas)) { mal.push(`${s.id} : pont mal ordonné`); continue; }
    let pente = 0;
    for (let d = monte; d < bas; d++) pente = Math.max(pente, Math.abs(PONT.profileOf(s.pont, d + 1) - PONT.profileOf(s.pont, d)));
    if (pente > PENTE) mal.push(`${s.id} : pente de ${(pente * 100).toFixed(1)} %, ${PENTE * 100} % au plus`);
    if (monte < s.mouth[0] || bas > s.mouth[1]) mal.push(`${s.id} : la rampe commence dans un croisement`);
  }
  return mal;
}

// ------------------------------------------------------------------ Sortie
const T0 = Date.now(), dit = console.log;
const rang = (rows) => { const w = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i]).length))); for (const r of rows) dit('  ' + r.map((c, i) => String(c).padEnd(w[i])).join('  ')); };
const titre = (t) => dit(`\n=== ${t}`);
/** `--strict` partage les trajets entre plusieurs processus : `--part=2/6` est la part d'un seul. */
const PART = (process.argv.find((a) => a.startsWith('--part=')) ?? '').slice(7).split('/').map(Number), chocsDe = (list) => list.flatMap((t) => t.resultats.flatMap((r) => r.chocs.map((c) => `${r.g.m} ${t.genre === 'voie' ? 'sur' : `(${t.genre})`} ${t.rue} : touche ${c.id} de ${f2(c.e)} m vers ${Math.round(c.x)},${Math.round(c.z)}`)));
if (PART.length === 2) {
  const list = [...trajetsExistants(), ...trajetsAbsents()].filter((_, i) => i % PART[1] === PART[0]);
  process.stdout.write(JSON.stringify(chocsDe(partieAB(list))), () => process.exit(0));
  await new Promise(() => {});
}
// Un seul quartier : trois au plus, ils sont huit à le demander en même temps.
const COEURS = STRICT ? Math.max(1, Math.min(SEUL ? 3 : 6, availableParallelism() - 1)) : 1;
const aides = COEURS > 1 ? Promise.all(Array.from({ length: COEURS }, (_, i) => new Promise((fin, rate) => {
  const p = spawn(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2), `--part=${i}/${COEURS}`], { stdio: ['ignore', 'pipe', 'inherit'] });
  let texte = '';
  p.stdout.on('data', (d) => { texte += d; });
  p.on('close', (code) => { if (code) rate(new Error(`part ${i} : code ${code}`)); else fin(JSON.parse(texte)); });
}))) : null;
const seul = (trajets) => (COEURS > 1 ? trajets : partieAB(trajets)), existants = seul(trajetsExistants()), absents = seul(trajetsAbsents());

/** Le contrôle de `npm run check` : une ligne si tout va, sinon ce qui bloque. */
if (STRICT) {
  const mal = [], A = [...existants, ...absents];
  for (const t of absents) mal.push(`voie ou virage absent : ${t.id}`);
  for (const o of partieF().filter((f) => a_lui(f.id))) mal.push(`${o.id} sur la chaussée, ${o.rue}, ${o.rect.cx},${o.rect.cz}`);
  for (const l of partieQ()) mal.push(l);
  for (const l of partieP()) mal.push(l);
  const pietonnes = new Set(map.ways.filter((w) => w.kind === 'place').map((w) => w.id)), adresses = partieG().filter((a) => a_lui(a.id));
  // Une villa au bout de son allée est loin de la chaussée : ce qu'on cherche, c'est une porte coupée de la rue.
  const neuves = new Set(QUARTERS.flatMap((q) => (q.buildings ?? []).map((b) => b.id)));
  for (const a of adresses) if (a.pied > (pietonnes.has(a.rue) || neuves.has(a.id.split(':')[0]) ? 60 : 25)) mal.push(`${a.id} : ${a.pied === Infinity ? 'aucun chemin' : `${a.pied} m à pied`} jusqu'à la chaussée`);
  mal.unshift(...(aides ? (await aides).flat() : chocsDe(A)));
  const montre = has('tout') ? Infinity : 40;
  for (const l of [...new Set(mal)].slice(0, montre)) dit(`  ${l}`);
  dit(`${mal.length ? 'RUES BLOQUÉES' : 'RUES LIBRES'} : ${A.length} trajets x ${GABARITS.length} véhicules, ${adresses.length} adresses, ${mal.length} défauts, ${((Date.now() - T0) / 1000).toFixed(1)} s`);
  process.exit(mal.length ? 1 : 0);
}

function resumeVoies(nom, trajets) {
  titre(nom);
  const n = trajets.length * GABARITS.length;
  const pb = trajets.flatMap((t) => t.resultats.filter((r) => r.chocs.length).map((r) => ({ t, r })));
  dit(`  ${trajets.length} trajets (${trajets.filter((t) => t.genre === 'voie').length} voies, ${trajets.filter((t) => t.genre === 'tout droit').length} tout droit, ${trajets.filter((t) => t.genre === 'virage').length} virages) x ${GABARITS.length} véhicules = ${n} passages, ${pb.length} bloqués`);
  const admis = pb.filter(({ t, r }) => t.lourd || !r.g.lourd);
  dit(`  dont véhicules admis sur la voie (lourds seulement si \`heavy\`) : ${admis.length}`);
  const rows = [['véhicule', 'larg.', 'long.', 'passages bloqués', 'dont admis', 'virages qui mordent le trottoir', 'pire', 'virages qui mordent la voie d\'en face', 'pire', 'virages plus serrés que son braquage']];
  for (const g of GABARITS) {
    const mine = trajets.map((t) => ({ t, r: t.resultats.find((r) => r.g === g) })), v = mine.filter(({ t }) => t.genre === 'virage');
    const tr = v.filter(({ r }) => r.trottoir > 0.1), fa = v.filter(({ r }) => r.enFace > 0.1);
    rows.push([g.m, g.w, g.l, mine.filter(({ r }) => r.chocs.length).length, mine.filter(({ t, r }) => r.chocs.length && (t.lourd || !g.lourd)).length,
      `${tr.length}/${v.length}`, f2(Math.max(0, ...tr.map(({ r }) => r.trottoir))), `${fa.length}/${v.length}`, f2(Math.max(0, ...fa.map(({ r }) => r.enFace))), `${v.filter(({ r }) => r.serre).length}/${v.length}`]);
  }
  rang(rows);
  if (!pb.length) return pb;
  dit('\n  Ce qui bloque (véhicules concernés, enfoncement maximal en m) :');
  const par = new Map();
  for (const { t, r } of pb) for (const c of r.chocs) {
    const k = `${t.genre === 'voie' ? t.rue : t.rue + ' (' + t.genre + ')'}|${c.id}`, o = par.get(k) ?? { t, c, ms: new Set(), e: 0 };
    o.ms.add(r.g.m); o.e = Math.max(o.e, c.e); par.set(k, o);
  }
  rang([['endroit', 'objet', 'genre', 'x,z', 'enfonc.', 'véhicules'], ...[...par].sort((a, b) => a[0].localeCompare(b[0])).map(([k, o]) => [k.split('|')[0], o.c.id, o.c.genre, o.c.rect ? `${o.c.rect.cx},${o.c.rect.cz}` : '-', f2(o.e), o.ms.size === GABARITS.length ? 'tous' : [...o.ms].join(' ')])]);
  return pb;
}
const pbA = resumeVoies('A. Voies et virages existants', existants);
const pbB = resumeVoies('B. Voies et virages absents aujourd\'hui, s\'ils étaient tracés aux places de ROADS', absents);

let C = null, Dd = null;
if (!has('rapide')) {
  C = partieC();
  titre('C. Traverser chaque rue d\'un bout à l\'autre, au volant, sans marche arrière (chaussée seule / trottoirs permis)');
  const dire = (r) => (r.ok ? 'passe' : `bloqué ${r.ici ? `vers ${Math.round(r.ici.x)},${Math.round(r.ici.z)}` : 'au départ'}${r.fini ? '' : ' ?'}`);
  const pire = (a, b) => (a.ok && b.ok ? 'passe' : dire(a.ok ? b : a));
  rang([['rue', 'véhicule', 'chaussée seule', 'trottoirs permis'], ...C.map((r) => [r.rue, r.m, pire(r.chaussee1, r['chaussee-1']), pire(r.trottoirs1, r['trottoirs-1'])]).filter((r) => r[2] !== 'passe' || r[3] !== 'passe')]);
  const oui = C.filter((r) => r.chaussee1.ok && r['chaussee-1'].ok).length;
  dit(`  ${oui}/${C.length} rue x véhicule passent sur la chaussée ; ${C.filter((r) => r.trottoirs1.ok && r['trottoirs-1'].ok).length}/${C.length} en comptant les trottoirs. Les autres sont ci-dessus.`);
  Dd = partieD([...existants, ...absents]);
  titre('D. Virages au volant, d\'une voie à l\'autre, sans marche arrière et sans sortir de la file d\'arrivée');
  rang([['véhicule', 'braquage', 'existants : chaussée', 'trottoirs permis', 'impossibles', 'absents : chaussée', 'trottoirs permis', 'impossibles'], ...GABARITS.map((g) => {
    const e = Dd.filter((o) => o.m === g.m && !o.absent), a = Dd.filter((o) => o.m === g.m && o.absent), n = (l) => [`${l.filter((o) => o.chaussee).length}/${l.length}`, l.filter((o) => !o.chaussee && o.trottoirs).length, l.filter((o) => !o.trottoirs).length];
    return [g.m, g.rayon, ...n(e), ...n(a)];
  })]);
}
const E = partieE();
titre('E. Largeurs en mètres (hors carrefours)');
rang([['rue', 'chaussée', 'trottoirs', 'façade à façade min.', 'chaussée libre min.', 'où', 'chaussée + trottoirs libres min.'], ...E.map((r) => [r.rue, r.chaussee, r.trottoirs.join(' + '), f1(r.facadeMin), f1(r.libreChausseeMin.v), r.libreChausseeMin.x ? `${Math.floor(r.libreChausseeMin.x)},${Math.floor(r.libreChausseeMin.z)}` : '-', f1(r.libreBandeMin)])]);
const F = partieF();
titre('F. Objets avec collision posés sur la chaussée (hors voitures garées)');
rang([['objet', 'abri', 'rue', 'x,z', 'taille', 'depuis le bord', 'mord une voie', 'passage restant', 'sans voitures garées'], ...F.filter((o) => o.genre !== 'garee').map((o) => [o.id, o.cover, o.rue, `${o.rect.cx},${o.rect.cz}`, `${o.rect.w}x${o.rect.d}`, o.bord, o.mordVoie ? 'oui' : 'non', o.reste, o.resteSansGarees])]);
const garees = F.filter((o) => o.genre === 'garee');
dit(`  Voitures garées sur la chaussée : ${garees.length}, dont ${garees.filter((o) => o.mordVoie).length} à moins de 1,5 m du milieu d'une voie.`);
const G = partieG();
titre('G. Adresses à plus de 15 m d\'une voie');
rang([['adresse', 'rue', 'distance'], ...G.filter((o) => o.voie > 15).map((o) => [o.id, o.rue, f1(o.voie)])]);
const H = partieH();
titre('H. Abris autour des zones à prendre : objets bas / hauts (dont sur la chaussée ; dont voitures garées), puis cases libres à couvert bas / haut / mur');
const cel = (n) => `${n.basse}/${n.haute} (${n.route.basse}/${n.route.haute} ; ${n.garees.basse}/${n.garees.haute}) ${n.cases.basse}/${n.cases.haute}/${n.cases.mur}`;
rang([['rue', 'zone', 'dans la zone', 'à 6 m', 'à 12 m'], ...H.map((h) => [h.rue, `${h.zone.cx},${h.zone.cz} ${h.zone.w}x${h.zone.d}`, cel(h.dedans), cel(h.a6), cel(h.a12)])]);

const fixes = F.filter((o) => o.genre !== 'garee');
dit(`\nBilan : ${pbA.length} passages bloqués sur les voies existantes, ${pbB.length} sur les voies absentes, ${C ? C.filter((r) => !(r.chaussee1.ok && r['chaussee-1'].ok)).length : '?'} traversées impossibles sur la chaussée, ${fixes.length} objets fixes sur la chaussée. ${((Date.now() - T0) / 1000).toFixed(1)} s.`);
if (arg('json')) {
  const net = (l) => l.map((t) => ({ id: t.id, rue: t.rue, genre: t.genre, lourd: t.lourd, rayon: t.rayon, points: t.points, resultats: t.resultats.map((r) => ({ m: r.g.m, chocs: r.chocs, trottoir: r.trottoir, enFace: r.enFace, serre: r.serre })) }));
  writeFileSync(resolve(arg('json')), JSON.stringify({ A: net(existants), B: net(absents), C, D: Dd, E, F, G, H }));
}
