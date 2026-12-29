import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/${p}`);
const { ville: V, file } = await charge({ plus: `export * as W from ${src('core/world/index.ts')}; export { PHONE_TEXTS } from ${src('data/index.ts')};` }); oublie(file);
const map = V.W.getMap();
for (const [id, f] of Object.entries(V.PHONE_TEXTS.friends)) { const h = V.W.homeById(map, f.buildingId); console.log(id, f.name, f.buildingId, h?.kind, h && JSON.stringify(h.interior)); const l = h && f.buildingId.includes('/') && V.W.interiorOf(map, h.id); if (l) { console.log(l.rooms.map((r) => `${r.module} ${JSON.stringify(r.rect)}`).join('\n')); console.log(l.spots.map((s) => JSON.stringify(s)).join('\n')); console.log(l.furniture.map((x) => `${x.asset} ${JSON.stringify(x.rect)} ${x.cover} ${x.rot}`).join('\n')); console.log('porte', JSON.stringify(h.door)); } }
process.exit(0);
