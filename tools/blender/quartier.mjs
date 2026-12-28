// node tools/blender/quartier.mjs <quartier> [identifiants] [--sans-apercu]   fabrique, compresse, écrit le fragment du quartier
// node tools/blender/quartier.mjs --fusion [--essai]                           réunit tous les fragments dans assets.json et manifest.json
// node tools/blender/quartier.mjs --retire <quartier> <identifiants>           retire des modèles du fragment, et leurs fichiers
// node tools/blender/quartier.mjs --pose <quartier>                             quel modèle pour chaque volume gris : { batiment: modèle }
// Huit agents peuvent s'en servir ensemble : chacun n'écrit que `ville/quartiers/fragments/<quartier>.json` et ses .glb. Quatre Blender au plus :
// les suivants attendent leur tour. La fusion se fait à la fin, par une seule personne ; la refaire donne le même résultat.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Logger, NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { teintes } from './lib/teintes.mjs';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url))), RECETTES = join(ROOT, 'tools/blender/ville/quartiers'), FRAGMENTS = join(RECETTES, 'fragments');
const MODELS = join(ROOT, 'public/models'), MANIFEST = join(MODELS, 'manifest.json'), ASSETS = join(ROOT, 'src/data/assets.json');
const BLENDER = process.env.BLENDER ?? '/Applications/Blender.app/Contents/MacOS/Blender', PLACES = 4;
/** Fragments dont les identifiants ne portent pas le nom du quartier. */
const LIBRES = ['commun', 'lieux'];
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), json = (p, or) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : or);
const write = (p, text) => { const t = `${p}.${process.pid}.tmp`; writeFileSync(t, text); renameSync(t, p); };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** Prend un verrou parmi `n`, fait le travail, le rend. Un verrou dont le propriétaire est mort est repris. */
async function locked(name, n, work) {
  for (let said = false; ; await wait(400)) {
    for (let i = 0; i < n; i++) {
      const dir = join(ROOT, 'assets-raw', `.${name}-${i}`), owner = join(dir, 'pid');
      try { mkdirSync(dir); } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        try { if (existsSync(owner) ? !alive(Number(readFileSync(owner, 'utf8'))) : Date.now() - statSync(dir).mtimeMs > 5000) rmSync(dir, { recursive: true, force: true }); } catch { /* repris par un autre */ }
        continue;
      }
      writeFileSync(owner, String(process.pid));
      try { return await work(); } finally { rmSync(dir, { recursive: true, force: true }); }
    }
    if (!said) { console.log(`${name} : ${n} déjà en cours, j'attends`); said = true; }
  }
}

const blender = (script, args) => new Promise((ok, fail) => {
  const child = spawn(BLENDER, ['-b', '--factory-startup', '--python-exit-code', '1', '-P', script, '--', ...args], { cwd: ROOT });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));
  child.on('error', fail);
  child.on('close', (code) => {
    for (const l of log.split('\n')) if (l.startsWith('[clan]') && !/aperçu/.test(l)) console.log(l);
    const specs = [...log.matchAll(/^@@SPEC (.+)$/gm)].map((m) => JSON.parse(m[1]));
    // Une recette refusée est dite plus haut ; les autres sont gardées, et la commande sort en échec.
    if (/^\[clan\] .* refusé/m.test(log)) process.exitCode = 1;
    if (code !== 0 || /^Traceback/m.test(log)) fail(new Error(`Échec de ${script} (code ${code})\n${log.slice(Math.max(0, log.lastIndexOf('Traceback'))).split('\n').slice(0, 30).join('\n')}`));
    else ok(specs);
  });
});

/** Même compression que `tools/asset.mjs`. */
async function compress(id, spec) {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(join(ROOT, 'assets-raw', spec.folder, `${id}.glb`));
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  await doc.transform(dedup(), prune({ keepLeaves: true, keepAttributes: true }), weld(), reorder({ encoder: MeshoptEncoder }), quantize({ pattern: /^(NORMAL|TEXCOORD)(_\d+)?$/, quantizeNormal: 10 }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const root = doc.getRoot();
  let tris = 0, vertices = 0;
  for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) { tris += p.getIndices().getCount() / 3; vertices += p.getAttribute('POSITION').getCount(); }
  const { min, max } = getBounds(root.getDefaultScene() ?? root.listScenes()[0]), file = `${spec.folder}/${id}.glb`, bytes = await io.writeBinary(doc), tmp = join(MODELS, `${file}.${process.pid}.tmp`);
  writeFileSync(tmp, bytes);
  renameSync(tmp, join(MODELS, file));
  if (!id.endsWith('_loin')) console.log(`${id} : ${tris} triangles, ${vertices} sommets, ${(bytes.length / 1024).toFixed(1)} Ko`);
  return { file, category: spec.category, tris, bytes: bytes.length, min: min.map((v) => +v.toFixed(3)), max: max.map((v) => +v.toFixed(3)), animations: [] };
}

const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
const line = (id, spec) => `  ${JSON.stringify(id)}: {${Object.entries(spec).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v).replace(/,(?=[\d"-])/g, k === 'note' ? ',' : ', ')}`).join(', ')}}`;
const fragment = (q) => join(FRAGMENTS, `${q}.json`);
const save = (q, change) => locked(`fragment-${q}`, 1, () => {
  const f = { remplace: {}, ...json(fragment(q), { assets: {}, manifest: {} }) };
  change(f);
  write(fragment(q), `${JSON.stringify({ remplace: sorted(f.remplace), assets: sorted(f.assets), manifest: sorted(f.manifest) }, null, 1)}\n`);
  return f;
});

async function build(q, args) {
  const script = join(RECETTES, `${q}.py`), t0 = Date.now();
  if (!existsSync(script)) throw new Error(`Pas de recettes : ${script}`);
  await locked('palette', 1, teintes);
  const specs = await locked('blender', PLACES, () => blender(script, args)), made = [];
  for (const { id, spec, remplace } of specs) made.push([id, spec, await compress(id, spec), remplace]);
  const f = await save(q, (g) => { for (const [id, spec, entry, remplace] of made) { g.assets[id] = spec; g.manifest[id] = entry; if (remplace) g.remplace[id] = remplace; } });
  const all = Object.values(f.manifest);
  console.log(`${q} : ${specs.length} fichiers en ${((Date.now() - t0) / 1000).toFixed(1)} s. En tout ${all.length} modèles, ${(all.reduce((n, e) => n + e.bytes, 0) / 1024).toFixed(0)} Ko`);
}

function merge(dry) {
  const names = readdirSync(FRAGMENTS).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort(), assets = {}, manifest = {}, from = {};
  for (const q of names) {
    const f = json(fragment(q));
    for (const [id, spec] of Object.entries(f.assets)) {
      if (from[id]) throw new Error(`${id} est dans deux fragments : ${from[id]} et ${q}`);
      if (!LIBRES.includes(q) && !id.startsWith(`${q}_`)) throw new Error(`${id} : un identifiant de ${q} commence par « ${q}_ »`);
      if (!existsSync(join(MODELS, f.manifest[id].file))) throw new Error(`${id} : fichier absent, ${f.manifest[id].file}`);
      from[id] = q; manifest[id] = f.manifest[id];
      if (!id.endsWith('_loin')) assets[id] = spec;   // le rendu lit la fiche du modèle de près
    }
  }
  // Une ligne par modèle : celles des anciens restent telles quelles, celles des fragments passent à la fin.
  const old = readFileSync(ASSETS, 'utf8').split('\n').filter((l) => /^ {2}"/.test(l)).map((l) => l.replace(/,\s*$/, '')), mine = (id) => id in manifest || names.some((q) => !LIBRES.includes(q) && id.startsWith(`${q}_`));
  const kept = old.filter((l) => !mine(l.match(/^ {2}"([^"]+)"/)[1])), out = `{\n${[...kept, ...Object.keys(sorted(assets)).map((id) => line(id, assets[id]))].join(',\n')}\n}\n`;
  const known = Object.keys(JSON.parse(readFileSync(ASSETS, 'utf8'))), next = Object.keys(JSON.parse(out)), lost = known.filter((id) => !next.includes(id));
  if (old.length !== known.length) throw new Error("assets.json n'a plus une ligne par modèle : fusion arrêtée");
  const m = json(MANIFEST), weight = Object.values(manifest).reduce((n, e) => n + e.bytes, 0);
  m.assets = sorted({ ...Object.fromEntries(Object.entries(m.assets).filter(([id]) => !mine(id))), ...manifest });
  console.log(`${names.length} fragment(s), ${Object.keys(assets).length} modèles, ${(weight / 1048576).toFixed(2)} Mo. Retirés : ${lost.join(', ') || 'aucun'}. Tout le jeu : ${(Object.values(m.assets).reduce((n, e) => n + e.bytes, 0) / 1048576).toFixed(2)} Mo`);
  if (dry) return;
  write(ASSETS, out);
  write(MANIFEST, `${JSON.stringify(m, null, 2)}\n`);
}

export const fragments = () => Object.fromEntries((existsSync(FRAGMENTS) ? readdirSync(FRAGMENTS) : []).filter((f) => f.endsWith('.json')).map((f) => [f.slice(0, -5), json(join(FRAGMENTS, f))]));

/** Un modèle par volume gris : jamais le même que son voisin à moins de 35 m tant qu'il y a le choix, le moins servi d'abord. Toujours le même résultat. */
export function pose(q) {
  const { buildings = [] } = json(join(ROOT, `src/data/quartiers/${q}.json`)), pool = {}, used = {}, out = {}, done = [];
  for (const [id, bloc] of Object.entries(fragments()[/^cote_/.test(q) ? 'cote' : q]?.remplace ?? {})) (pool[bloc] ??= []).push(id);
  for (const b of buildings) {
    const list = pool[b.asset];
    if (!list) continue;
    const near = (id) => done.reduce((n, d) => { const far = Math.hypot(d.at[0] - b.at[0], d.at[1] - b.at[1]); return n + (d.asset === id && far < 35 ? 35 - far : 0); }, 0);
    const best = list.map((id) => [near(id) * 10 + (used[id] ?? 0), id]).sort((x, y) => x[0] - y[0] || (x[1] < y[1] ? -1 : 1))[0][1];
    used[best] = (used[best] ?? 0) + 1;
    out[b.id] = best;
    done.push({ at: b.at, asset: best });
  }
  return out;
}

const [first, ...rest] = process.argv.slice(2);
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { try {
  mkdirSync(FRAGMENTS, { recursive: true });
  if (first === '--fusion') await locked('fusion', 1, () => merge(rest.includes('--essai')));
  else if (first === '--pose') console.log(JSON.stringify(pose(rest[0]), null, 1));
  else if (first === '--retire') await save(rest[0], (f) => { for (const id of rest.slice(1).flatMap((i) => [i, `${i}_loin`])) { if (f.manifest[id]) rmSync(join(MODELS, f.manifest[id].file), { force: true }); delete f.assets[id]; delete f.manifest[id]; delete f.remplace[id]; } });
  else if (first) await build(first, rest);
  else { console.error(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(0, 6).join('\n')); process.exit(1); }
} catch (e) { console.error(e.message); process.exit(1); } }
