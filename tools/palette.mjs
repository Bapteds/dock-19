// Écrit public/models/palette.png (8 × 8 couleurs, 4 px par couleur) depuis tools/blender/lib/palette.json,
// puis les teintes de tools/blender/lib/teintes.json : un seul pixel, le coin haut gauche de la case de leur voisine. Les anciens
// modèles lisent le milieu des cases, ils ne changent pas. Même règle dans `lib/teintes.mjs` et `uv_de` de `ville/_boite.py`.
import { readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const root = new URL('..', import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(`tools/blender/lib/${name}.json`, root), 'utf8'));
const palette = read('palette'), names = Object.keys(palette), colors = Object.values(palette);
const GRID = 8, PX = 4, SIZE = GRID * PX;
if (colors.length > GRID * GRID) throw new Error('Palette pleine : 64 couleurs maximum.');
const raw = Buffer.alloc(SIZE * (SIZE * 3 + 1));
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const hex = colors[Math.floor(y / PX) * GRID + Math.floor(x / PX)] ?? '#ff00ff';
    raw.writeUIntBE(parseInt(hex.slice(1), 16), y * (SIZE * 3 + 1) + 1 + x * 3, 3);
  }
}
const taken = new Map();
for (const [name, [hex, near]] of Object.entries(read('teintes'))) {
  const i = names.indexOf(near);
  if (i < 0) throw new Error(`${name} : couleur voisine inconnue, ${near}`);
  if (taken.has(near)) throw new Error(`${name} et ${taken.get(near)} : même case voisine, ${near}`);
  taken.set(near, name);
  raw.writeUIntBE(parseInt(hex.slice(1), 16), Math.floor(i / GRID) * PX * (SIZE * 3 + 1) + 1 + (i % GRID) * PX * 3, 3);
}
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};
const head = Buffer.alloc(13);
head.writeUInt32BE(SIZE, 0);
head.writeUInt32BE(SIZE, 4);
head.set([8, 2, 0, 0, 0], 8);
writeFileSync(new URL('public/models/palette.png', root), Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
]));
