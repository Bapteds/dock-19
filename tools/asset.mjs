// npm run asset -- tools/blender/<dossier>/<script>.py [autres scripts]
// npm run asset -- --remove <id>      retire un modèle du jeu
// Lance Blender, compresse les modèles exportés vers public/models/ et met à jour le manifeste.
// Plusieurs exécutions en parallèle sont sûres : le manifeste est protégé par un verrou.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Logger, NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder, resample, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const BLENDER = process.env.BLENDER ?? '/Applications/Blender.app/Contents/MacOS/Blender';
const MODELS = join(ROOT, 'public/models');
const MANIFEST = join(MODELS, 'manifest.json');
const LOCK = join(MODELS, '.manifest.lock');
const catalogue = JSON.parse(readFileSync(join(ROOT, 'src/data/assets.json'), 'utf8'));

function runBlender(script) {
  return new Promise((ok, fail) => {
    const child = spawn(BLENDER, ['-b', '--factory-startup', '--python-exit-code', '1', '-P', resolve(script)], { cwd: ROOT });
    let log = '';
    child.stdout.on('data', (d) => (log += d));
    child.stderr.on('data', (d) => (log += d));
    child.on('error', fail);
    child.on('close', (code) => {
      for (const line of log.split('\n')) if (line.startsWith('[clan]')) console.log(line);
      const ids = [...log.matchAll(/^@@ASSET (\S+)/gm)].map((m) => m[1]);
      // SystemExit (refus d'un contrôle) : Blender peut rendre 0, le message suffit à détecter l'échec.
      if (code !== 0 || /^\[clan\] .* refusé/m.test(log) || /^Traceback/m.test(log) || !ids.length) {
        fail(new Error(`Échec de ${script} (code ${code})\n${log.split('\n').slice(-30).join('\n')}`));
      } else ok([...new Set(ids)]);
    });
  });
}

async function compress(id) {
  const spec = catalogue[id];
  if (!spec) throw new Error(`Identifiant inconnu : ${id}`);
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(join(ROOT, 'assets-raw', spec.folder, `${id}.glb`));
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  await doc.transform(
    dedup(),
    resample(),
    // Garder les nœuds vides (points d'attache) et les UV (la texture est ajoutée par le jeu).
    prune({ keepLeaves: true, keepAttributes: true }),
    weld(),
    reorder({ encoder: MeshoptEncoder }),
    // Positions en float : un modèle se lit en mètres, sans échelle cachée dans les nœuds.
    quantize({ pattern: /^(NORMAL|TEXCOORD|COLOR|WEIGHTS|JOINTS)(_\d+)?$/, quantizeNormal: 10 }),
  );
  doc.createExtension(EXTMeshoptCompression).setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });

  const root = doc.getRoot();
  let tris = 0;
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      tris += (prim.getIndices() ?? prim.getAttribute('POSITION')).getCount() / 3;
    }
  }
  if (tris > spec.tris) throw new Error(`${id} : ${tris} triangles, budget ${spec.tris}`);
  const nodes = root.listNodes().map((n) => n.getName());
  const missing = spec.attach.filter((n) => !nodes.includes(n));
  if (missing.length) throw new Error(`${id} : nœuds manquants ${missing.join(', ')}`);
  const { min, max } = getBounds(root.getDefaultScene() ?? root.listScenes()[0]);

  const file = `${spec.folder}/${id}.glb`;
  mkdirSync(join(MODELS, spec.folder), { recursive: true });
  const bytes = await io.writeBinary(doc);
  const tmp = join(MODELS, spec.folder, `${id}.${process.pid}.tmp`);
  writeFileSync(tmp, bytes);
  renameSync(tmp, join(MODELS, file));
  const entry = {
    file, category: spec.category, tris, bytes: bytes.length,
    min: min.map((v) => +v.toFixed(3)), max: max.map((v) => +v.toFixed(3)),
    animations: root.listAnimations().map((a) => a.getName()),
  };
  console.log(`${id} : ${tris} triangles, ${(bytes.length / 1024).toFixed(1)} Ko -> public/models/${file}`);
  return [id, entry];
}

async function updateManifest(change) {
  mkdirSync(MODELS, { recursive: true });
  for (let i = 0; ; i++) {
    try { mkdirSync(LOCK); break; } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      // Verrou abandonné par un processus tué : une mise à jour dure quelques millisecondes.
      try { if (Date.now() - statSync(LOCK).mtimeMs > 15000) rmdirSync(LOCK); } catch { /* déjà libéré */ }
      if (i > 600) throw new Error('Manifeste verrouillé depuis 30 s.');
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  try {
    const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : { version: 1, assets: {} };
    change(manifest.assets);
    manifest.assets = Object.fromEntries(Object.entries(manifest.assets).sort(([a], [b]) => (a < b ? -1 : 1)));
    const tmp = `${MANIFEST}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(manifest, null, 2)}\n`);
    renameSync(tmp, MANIFEST);
  } finally {
    rmdirSync(LOCK);
  }
}

export async function buildAsset(script) {
  const entries = [];
  for (const id of await runBlender(script)) entries.push(await compress(id));
  await updateManifest((assets) => Object.assign(assets, Object.fromEntries(entries)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (!args.length) {
    console.error('Usage : npm run asset -- tools/blender/<dossier>/<script>.py | --remove <id>');
    process.exit(1);
  }
  try {
    if (args[0] === '--remove') {
      for (const id of args.slice(1)) {
        if (!catalogue[id]) throw new Error(`Identifiant inconnu : ${id}`);
        rmSync(join(MODELS, catalogue[id].folder, `${id}.glb`), { force: true });
        await updateManifest((assets) => { delete assets[id]; });
      }
    } else for (const script of args) await buildAsset(script);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
