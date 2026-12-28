// Voir ses modèles DANS le jeu avant la fusion, sans toucher aux données : les fragments et les poses sont glissés dans la page.
//   node tools/blender/planche-jeu.mjs --quartier=lilas --sortie=captures/lilas "nom=rue x=-150 z=-300 vue=60 h=13"
//   --quartier=a,b   : les volumes gris de ces quartiers prennent les modèles qui les remplacent (même choix que `quartier.mjs --pose`)
//   --essai=f.json   : { "quartier": "ancienne", "vide": [[x0, z0, x1, z1]], "buildings": [...], "objects": [...], "remplace": { "id": "modèle" } } posé en plus
//   Lieux et autres options : ceux de `tools/shots.mjs`, qui fait les captures. Attend son tour : une seule séance à la fois sur la machine.
import { execSync, spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fragments, pose } from './quartier.mjs';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url))), args = process.argv.slice(2), opt = (n) => args.find((a) => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=');
const read = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8')), files = {}, all = fragments();
files['/src/data/assets.json'] = { ...read('src/data/assets.json'), ...Object.assign({}, ...Object.values(all).map((f) => f.assets)) };
const manifest = read('public/models/manifest.json');
manifest.assets = { ...manifest.assets, ...Object.assign({}, ...Object.values(all).map((f) => f.manifest)) };
for (const q of (opt('quartier') ?? '').split(',').filter(Boolean)) {
  const d = read(`src/data/quartiers/${q}.json`), choix = pose(q);
  for (const b of d.buildings) if (choix[b.id]) b.asset = choix[b.id];
  files[`/src/data/quartiers/${q}.json`] = d;
}
if (opt('essai')) {
  const e = JSON.parse(readFileSync(resolve(opt('essai')), 'utf8')), inside = ([x, z]) => (e.vide ?? []).some(([x0, z0, x1, z1]) => x >= x0 && z >= z0 && x <= x1 && z <= z1);
  for (const id of e.loin ?? []) (manifest.assets ?? manifest)[id] = (manifest.assets ?? manifest)[`${id}_loin`];   // contrôle des versions de loin
  for (const q of ['ancienne', 'reseau', 'lilas', 'cedres', 'vieille', 'affaires', 'terrasses', 'corniche', 'zone', 'fonderies', 'peripherie', 'cote_ouest', 'campagne', 'bois', 'cote_est']) {
    const key = `/src/data/quartiers/${q}.json`, d = files[key] ?? read(key.slice(1));
    d.buildings = (d.buildings ?? []).filter((b) => !inside(b.at));
    d.objects = (d.objects ?? []).filter((o) => !inside(o.at));
    for (const b of d.buildings) if (e.remplace?.[b.id]) b.asset = e.remplace[b.id];
    if (q === e.quartier) { d.buildings.push(...(e.buildings ?? [])); d.objects.push(...(e.objects ?? [])); }
    files[key] = d;
  }
}
// La séance de `shots.mjs`, avec ces fichiers à la place des vrais. Son nom contient « shots.mjs » : qui surveille `pgrep` la voit.
const data = join(ROOT, 'assets-raw', `.planche-${process.pid}.json`), script = join(ROOT, 'assets-raw', `.planche-${process.pid}-shots.mjs`);
let code = readFileSync(join(ROOT, 'tools/shots.mjs'), 'utf8');
const swap = (from, to) => { if (!code.includes(from)) throw new Error(`tools/shots.mjs a changé, introuvable : ${from}`); code = code.replace(from, () => to); };
swap("const ROOT = fileURLToPath(new URL('..', import.meta.url))", `const ROOT = ${JSON.stringify(`${ROOT}/`)}`);
swap('plugins: [door]', `plugins: [door, { name: 'planche', enforce: 'pre', transform(code, id) { const f = PLANCHE.files[id.split('?')[0].slice(ROOT.length - 1)]; return f ? JSON.stringify(f) : null; } }]`);
swap('const t0 = Date.now();', `await page.route('**/models/manifest.json', (r) => r.fulfill({ json: PLANCHE.manifest }));\n  const t0 = Date.now();`);
swap('const door = {', `const PLANCHE = JSON.parse(readFileSync(${JSON.stringify(data)}, 'utf8'));\nconst door = {`);
const busy = () => { try { return execSync("pgrep -fl 'shots\\.mjs|tools/measure\\.mjs|scripts/smoke\\.mjs' || true").toString().split('\n').filter((l) => /^\d+ \S*node /.test(l) && !l.includes('tour.py')).length > 0; } catch { return false; } };
for (let said = false; busy(); await new Promise((r) => setTimeout(r, 3000))) if (!said) { console.log('une autre séance de captures tourne, j’attends'); said = true; }
writeFileSync(data, JSON.stringify({ files, manifest }));
writeFileSync(script, code);
try { process.exitCode = spawnSync(process.execPath, [script, ...args.filter((a) => !/^--(quartier|essai)=/.test(a))], { cwd: ROOT, stdio: 'inherit' }).status ?? 1; } finally { rmSync(data, { force: true }); rmSync(script, { force: true }); }
