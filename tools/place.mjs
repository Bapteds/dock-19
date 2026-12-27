#!/usr/bin/env node
/**
 * Propose des bâtiments ou des objets le long d'une rue de quartier, façade vers la chaussée, là où rien ne gêne. N'écrit rien : le JSON
 * sort à l'écran, à coller dans `buildings` ou `objects` de `src/data/quartiers/<quartier>.json`.
 *
 *   node tools/place.mjs rue=essai_courbe cote=droite modele=maison_a,maison_b de=10 a=80 recul=4 ecart=3
 *   node tools/place.mjs rue=essai_nord cote=gauche modele=arbre objets=1 recul=1 ecart=9 nom=arbre
 *
 *   cote   : droite ou gauche, en suivant les points de la rue          recul : mètres entre le bord du trottoir et la façade
 *   modele : un ou plusieurs, pris à tour de rôle                        ecart : mètres libres entre deux
 *   de, a  : début et fin le long de la rue, en mètres (partout si absents)
 *   tourne : degrés de plus que le parallèle à la rue                    nom   : milieu de l'identifiant (`<quartier>_<nom>_<n>`)
 */
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';

const o = Object.fromEntries(process.argv.slice(2).map((a) => a.split('='))), ROOT = fileURLToPath(new URL('..', import.meta.url)), src = (p) => JSON.stringify(join(ROOT, 'src', p));
const code = `export { getMap } from ${src('core/world/index.ts')}; export { placeAt } from ${src('core/world/quarters.ts')}; export { cellAt, cellsOf, groundAt, boundsOf } from ${src('core/query.ts')}; export { ASSETS, QUARTERS } from ${src('data/index.ts')};`;
const build = await rolldown({ input: 'v', platform: 'node', cwd: ROOT, logLevel: 'silent', plugins: [{ name: 'v', resolveId: (id) => (id === 'v' ? id : null), load: (id) => (id === 'v' ? { code, moduleType: 'ts' } : null) }] });
const file = join(tmpdir(), `clan-place-${process.pid}.mjs`);
await build.write({ file, format: 'esm', codeSplitting: false });
const { getMap, placeAt, cellAt, cellsOf, groundAt, ASSETS, QUARTERS } = await import(pathToFileURL(file).href);
rmSync(file, { force: true });

const map = getMap(), street = map.laid.streets.find((s) => s.id === o.rue), quarter = QUARTERS.find((q) => q.streets.some((s) => s.id === o.rue));
if (!street) { console.error(`Rue inconnue. Il y a : ${map.laid.streets.map((s) => s.id).join(', ')}`); process.exit(1); }
const models = (o.modele ?? 'maison_a').split(','), side = o.cote === 'gauche' ? -1 : 1, objects = !!o.objets, back = Number(o.recul ?? 3), gap = Number(o.ecart ?? 2);
for (const m of models) if (!ASSETS[m]) { console.error(`Modèle inconnu : ${m}`); process.exit(1); }
const at = (s) => {
  for (let i = 1; i < street.path.length; i++) {
    const a = street.path[i - 1], b = street.path[i], n = Math.hypot(b.x - a.x, b.z - a.z);
    if (s <= n || i === street.path.length - 1) return { x: a.x + ((b.x - a.x) * s) / n, z: a.z + ((b.z - a.z) * s) / n, dx: (b.x - a.x) / n, dz: (b.z - a.z) / n };
    s -= n;
  }
};
// À droite de qui avance : (-dz, dx).
const edge = side > 0 ? street.curb[1] + street.walk[1] + street.verge[1] : -street.curb[0] + street.walk[0] + street.verge[0], taken = new Set(), ids = new Set([...quarter.buildings ?? [], ...quarter.objects ?? []].map((b) => b.id));
const free = (p) => {
  let ok = true;
  cellsOf({ ...p, rect: { cx: p.rect.cx - 1, cz: p.rect.cz - 1, w: p.rect.w + 2, d: p.rect.d + 2 } }, (x, z) => { if (taken.has(`${x},${z}`) || cellAt(map, x, z) !== 'libre') ok = false; });
  cellsOf(p, (x, z) => { const g = groundAt(map, x, z); if (g === 'route' || g === 'eau' || g === 'interieur' || (!objects && g === 'trottoir')) ok = false; });
  return ok;
};
const out = [], from = Number(o.de ?? 2), to = Number(o.a ?? street.length - 2), name = o.nom ?? models[0].replace(/_.*/, '');
let n = 1, k = 0;
for (let s = from; s <= to;) {
  const asset = models[k % models.length], [w, , d] = ASSETS[asset].size, p = at(s + w / 2);
  if (s + w > to) break;
  const nx = -p.dz * side, nz = p.dx * side, far = edge + back + d / 2, deg = Math.round((Math.atan2(-nx, -nz) * 180) / Math.PI + Number(o.tourne ?? 0)), centre = [p.x + nx * far, p.z + nz * far].map((v) => Math.round(v * 10) / 10), placed = placeAt(asset, centre, deg);
  if (!free(placed)) { s += 1; continue; }
  cellsOf(placed, (x, z) => taken.add(`${x},${z}`));
  let id; do id = `${quarter.id}_${name}_${n++}`; while (ids.has(id));
  out.push(objects ? { id, asset, at: centre, angle: (deg + 360) % 360 } : { id, asset, at: centre, angle: (deg + 360) % 360, street: street.id });
  s += w + gap; k++;
}
console.log(out.map((b) => `    ${JSON.stringify(b)}`).join(',\n'));
console.error(`${out.length} posés le long de ${street.name} (${Math.round(street.length)} m)`);
process.exit(0);
