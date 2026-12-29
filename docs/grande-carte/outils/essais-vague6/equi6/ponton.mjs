#!/usr/bin/env node
/**
 * La ville vue de dessus, et ses chiffres par quartier. Lit la vraie carte du jeu, ne modifie rien.
 *
 *   node tools/plan.mjs [--sortie=docs/art/grande-carte/vague3/plan.png] [--largeur=3400] [--cadre=x0,z0,x1,z1] [--noms] [--voies] [--chiffres] [--strict]
 *                       [--quartiers=<fichier.json : liste de quartiers à la place de ceux du jeu>]
 *
 * --chiffres : seulement le tableau (quelques secondes, sans navigateur). --strict : code de sortie 1 si une limite de docs/GDD-GRANDE-CARTE.md,
 * partie 0, est dépassée. Colonnes : part de sol bâti, plus longue rangée collée, plus grande distance d'une porte à un espace ouvert, plus
 * longue ligne droite, part des rues bordées d'un seul côté.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rolldown } from '/Users/baptiste/Desktop/game-solo/node_modules/rolldown/dist/index.mjs';

const ROOT = '/Users/baptiste/Desktop/game-solo', o = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.join('=') || true]; }));
if (o.quartiers) globalThis.CLAN_QUARTIERS = JSON.parse(readFileSync(resolve(o.quartiers), 'utf8'));
const src = (p) => JSON.stringify(join(ROOT, 'src', p));
const code = `export { getMap, SHORES, TERRAINS } from ${src('core/world/index.ts')}; export { cellsOf } from ${src('core/query.ts')}; export { ASSETS, QUARTERS } from ${src('data/index.ts')}; export { GROUND_KINDS } from ${src('core/types.ts')};`;
const build = await rolldown({ input: 'v', platform: 'node', cwd: ROOT, logLevel: 'silent', plugins: [{ name: 'v', resolveId: (id) => (id === 'v' ? id : null), load: (id) => (id === 'v' ? { code, moduleType: 'ts' } : null) }] });
const file = join(tmpdir(), `clan-plan-${process.pid}.mjs`);
await build.write({ file, format: 'esm', codeSplitting: false });
const { getMap, SHORES, TERRAINS, cellsOf, ASSETS, QUARTERS, GROUND_KINDS } = await import(pathToFileURL(file).href);
rmSync(file, { force: true });
const map = getMap(), { x0: X0, z0: Z0, width: W, depth: D } = map;
const q = QUARTERS.find((x) => x.id === 'corniche'), P = q.objects.filter((x) => x.asset === 'corniche_ponton');
const g = (x, z) => GROUND_KINDS[map.ground[(Math.floor(z) - Z0) * W + Math.floor(x) - X0]];
for (let i = 0; i < P.length; i += 2) {
  const [a, b] = P[i].at[0] > P[i + 1].at[0] ? [P[i], P[i + 1]] : [P[i + 1], P[i]], L = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]), d = [(a.at[0] - b.at[0]) / L, (a.at[1] - b.at[1]) / L];
  let l = '', prev = null; for (let t = -20; t <= 60; t++) { const k = g(a.at[0] + d[0] * t, a.at[1] + d[1] * t); if (k !== prev) { l += ` ${t}:${k}`; prev = k; } }
  console.log(a.id, 'ecart', L.toFixed(2), 'dir', d.map((v) => v.toFixed(3)).join(), '| m depuis son centre (bout a +5) :', l);
}
