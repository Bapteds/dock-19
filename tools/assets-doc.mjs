// node tools/assets-doc.mjs : réécrit la liste des modèles de docs/ASSETS.md depuis src/data/assets.json.
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const doc = new URL('docs/ASSETS.md', root);
const assets = Object.entries(JSON.parse(readFileSync(new URL('src/data/assets.json', root), 'utf8')));
const TITLES = {
  batiment: 'Bâtiments et gros décors', dalle: 'Dalles de sol', accessoire: 'Accessoires', arme: 'Armes',
  vehicule: 'Véhicules', personnage: 'Personnages', animation: 'Animations',
};
const MARK = '## Liste des modèles';
const fr = (v) => String(v).replace('.', ',');
let out = `${MARK}\nÉcrite par \`node tools/assets-doc.mjs\`, ne pas modifier à la main.\n`;
for (const folder of ['ville', 'objets', 'personnages', 'interieurs']) {
  out += `\n### ${folder} (\`blender-${folder}\`)\n`;
  for (const [category, title] of Object.entries(TITLES)) {
    const rows = assets.filter(([, a]) => a.folder === folder && a.category === category);
    if (!rows.length) continue;
    out += `\n**${title}** (fichiers \`${folder}/<identifiant>.glb\`)\n\n`
      + '| Identifiant | Cases x × z | Taille x × y × z (m) | Triangles max | Couverture | Nœuds obligatoires | Notes |\n|---|---|---|---|---|---|---|\n';
    for (const [id, a] of rows) {
      out += `| \`${id}\` | ${a.cells.join(' × ')} | ${a.size.map(fr).join(' × ')} | ${a.tris} | ${a.cover} | ${
        a.attach.map((n) => `\`${n}\``).join(', ') || '-'} | ${a.note} |\n`;
    }
  }
}
const text = readFileSync(doc, 'utf8');
writeFileSync(doc, text.slice(0, text.indexOf(MARK)) + out);
