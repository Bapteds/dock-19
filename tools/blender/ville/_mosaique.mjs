// node tools/blender/ville/_mosaique.mjs sortie.jpg colonnes côté image1 image2 ... : planche d'aperçus, nom sous chaque image.
import { basename } from 'node:path';
import sharp from 'sharp';
const [out, cols, side, ...files] = process.argv.slice(2), n = Number(cols), s = Number(side), t = 22;
const tiles = await Promise.all(files.map(async (f, i) => ({
  input: await sharp(f).resize(s, s, { fit: 'contain', background: '#c8ccd2' }).flatten({ background: '#c8ccd2' }).extend({ bottom: t, background: '#22262c' })
    .composite([{ input: Buffer.from(`<svg width="${s}" height="${t}"><text x="6" y="16" font-family="Helvetica" font-size="13" fill="#fff">${basename(f).replace(/\.\w+$/, '')}</text></svg>`), top: s, left: 0 }]).png().toBuffer(),
  left: (i % n) * s, top: Math.floor(i / n) * (s + t),
})));
await sharp({ create: { width: n * s, height: Math.ceil(files.length / n) * (s + t), channels: 3, background: '#22262c' } }).composite(tiles).jpeg({ quality: 86 }).toFile(out);
console.log(out);
