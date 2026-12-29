import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/${p}`);
const { ville: V, file } = await charge({ plus: `export * as W from ${src('core/world/index.ts')};` }); oublie(file);
const map = V.W.getMap(); for (const id of (process.argv[2] ?? 'terrasses_tour_place/2/b').split(',')) { const h = V.W.homeById(map, id), l = V.W.interiorOf(map, id), r = h.interior; console.log(id, JSON.stringify(r), 'porte', JSON.stringify(h.door));
for (let z = r.cz - 1; z <= r.cz + r.d; z++) { let s = ''; for (let x = r.cx - 1; x <= r.cx + r.w; x++) { const f = l.furniture.find((f) => x >= f.rect.cx && x < f.rect.cx + f.rect.w && z >= f.rect.cz && z < f.rect.cz + f.rect.d && f.cover !== 'aucune'); s += (h.door.cx === x && h.door.cz === z) ? 'P' : l.walls.some((w) => w.cx === x && w.cz === z) ? '#' : l.doors.some((d) => d.cell.cx === x && d.cell.cz === z) ? '/' : f ? f.asset[0] : l.spots.some((q) => Math.floor(q.pos.x) === x && Math.floor(q.pos.z) === z) ? '*' : (x < r.cx || z < r.cz || x >= r.cx + r.w || z >= r.cz + r.d) ? '#' : '.'; } console.log(s); } }
process.exit(0);
