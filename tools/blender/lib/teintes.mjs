// node tools/blender/lib/teintes.mjs : ajoute les teintes de `teintes.json` à public/models/palette.png, sans toucher aux 64 anciennes.
// Une case de palette fait 4 × 4 pixels, et les anciens modèles lisent son milieu. Une teinte neuve prend le coin haut gauche
// de la case d'une couleur voisine : si `tools/palette.mjs` repasse sans elle, le modèle retombe sur cette voisine.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';

const at = (p) => fileURLToPath(new URL(p, import.meta.url)), PNG = at('../../../public/models/palette.png');
export async function teintes() {
  const names = Object.keys(JSON.parse(readFileSync(at('palette.json'), 'utf8'))), extra = JSON.parse(readFileSync(at('teintes.json'), 'utf8'));
  const { data, info } = await sharp(readFileSync(PNG)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let changed = 0;
  for (const [name, [hex, near]] of Object.entries(extra)) {
    const i = names.indexOf(near);
    if (i < 0) throw new Error(`${name} : couleur voisine inconnue, ${near}`);
    const o = (Math.floor(i / 8) * 4 * info.width + (i % 8) * 4) * info.channels;
    for (let k = 0; k < 3; k++) { const v = parseInt(hex.slice(1 + k * 2, 3 + k * 2), 16); if (data[o + k] !== v) { data[o + k] = v; changed++; } }
  }
  if (!changed) return;
  const tmp = `${PNG}.${process.pid}.tmp`;
  writeFileSync(tmp, await sharp(data, { raw: info }).png().toBuffer());
  renameSync(tmp, PNG);
  console.log('palette.png : teintes ajoutées');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await teintes();
