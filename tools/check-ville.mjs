/**
 * Le cœur du jeu assemblé pour les contrôles, sans dépendre de ce que les autres sont en train d'écrire. Pas une commande : lu par
 * `check-quarter.mjs` et `check-streets.mjs`.
 *
 * Huit personnes écrivent dans `src/data/quartiers/` en même temps. Le quartier demandé est lu tel qu'il est (ou dans un brouillon). Un autre
 * fichier au JSON cassé est lu dans le dernier commit ; si la ville ne se construit pas à cause d'un voisin, tous les voisins le sont.
 * Les modèles déjà fabriqués par `tools/blender/quartier.mjs` mais pas encore fusionnés dans `assets.json` sont connus aussi.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';

export const ROOT = fileURLToPath(new URL('..', import.meta.url)), DOSSIER = 'src/data/quartiers', FRAGMENTS = join(ROOT, 'tools/blender/ville/quartiers/fragments');
const src = (p) => JSON.stringify(join(ROOT, 'src', p));
const CODE = `
  export * as MONDE from ${src('core/world/index.ts')};
  export { CELL_KINDS, GROUND_KINDS } from ${src('core/types.ts')};
  export * as PONT from ${src('core/world/deck.ts')};
  export { cellsOf, frontPoint, facing, turnOf } from ${src('core/query.ts')};
  export { ASSETS, QUARTERS, VEHICLES } from ${src('data/index.ts')};
  export { shapeOf, movePose } from ${src('core/traffic/common.ts')};
  export { placeAt } from ${src('core/world/quarters.ts')};
  export { MANQUANTS } from ${src('data/quartiers/parcelles.ts')};`;

/** Le dernier commit d'un fichier du projet, ou null. */
export function commit(path) {
  try { return execFileSync('git', ['show', `HEAD:${path}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; }
}
/** Modèles fabriqués, fusionnés ou non. */
function modeles() {
  const all = JSON.parse(readFileSync(join(ROOT, 'src/data/assets.json'), 'utf8'));
  if (existsSync(FRAGMENTS)) for (const f of readdirSync(FRAGMENTS).filter((n) => n.endsWith('.json'))) {
    // En cours d'écriture par `blender-ville` : ignoré, il sera là au prochain passage.
    try { for (const [id, spec] of Object.entries(JSON.parse(readFileSync(join(FRAGMENTS, f), 'utf8')).assets ?? {})) if (!id.endsWith('_loin')) all[id] ??= spec; } catch { /* suivant */ }
  }
  return JSON.stringify(all);
}
const lisible = (text) => { try { JSON.parse(text); return true; } catch { return false; } };

/**
 * `quartier` : celui qu'on contrôle. `brouillon` : le fichier à lire à sa place. `plus` : d'autres exports du jeu. Rend le module, le fichier assemblé (à effacer par `oublie`) et
 * la liste des voisins lus dans le dernier commit.
 */
export async function charge({ quartier = null, brouillon = null, plus = '' } = {}) {
  const dir = join(tmpdir(), 'clan-ville'), assets = modeles();
  mkdirSync(dir, { recursive: true });
  const essai = async (figer) => {
    const anciens = [];
    const build = await rolldown({
      input: 'virtual:ville', platform: 'node', cwd: ROOT, logLevel: 'silent',
      plugins: [{
        name: 'ville', resolveId: (id) => (id === 'virtual:ville' ? id : null),
        load(id) {
          if (id === 'virtual:ville') return { code: `${CODE}\n${plus}`, moduleType: 'ts' };
          if (id.endsWith('/src/data/assets.json')) return { code: assets, moduleType: 'json' };
          if (!id.includes(`/${DOSSIER}/`) || !id.endsWith('.json')) return null;
          const nom = basename(id, '.json');
          if (nom === quartier) return brouillon ? { code: readFileSync(brouillon, 'utf8'), moduleType: 'json' } : null;
          const now = readFileSync(id, 'utf8');
          if (!figer && lisible(now)) return null;
          const old = commit(`${DOSSIER}/${nom}.json`);
          if (old === null || old === now) return null;
          anciens.push(nom);
          return { code: old, moduleType: 'json' };
        },
      }],
    });
    const file = join(dir, `coeur-${process.pid}-${figer ? 1 : 0}.mjs`);
    await build.write({ file, format: 'esm', codeSplitting: false });
    try { return { ville: await import(pathToFileURL(file).href), file, anciens }; } catch (e) { rmSync(file, { force: true }); throw e; }
  };
  try { return await essai(false); } catch (e) {
    if (!quartier) throw e;
    // La faute vient-elle d'un voisin ? Sans eux, elle disparaît ; sinon elle est à nous, et c'est elle qu'il faut lire.
    try { return { ...(await essai(true)), faute: e.message.split('\n')[0] }; } catch (own) { throw new Error(own.message, { cause: own }); }
  }
}
export const oublie = (file) => rmSync(file, { force: true });
