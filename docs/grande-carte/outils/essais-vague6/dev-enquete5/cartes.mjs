import { ROOT, charge } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V } = await charge({ plus: `export * as Q from ${src('query.ts')};` }); const map = V.MONDE.getMap();
console.log(map.x0, map.z0, map.width, map.depth, 'voies', map.roads.lanes.length); for (const d of map.districts) console.log(d.id, JSON.stringify(d.rect ?? d).slice(0, 200));
console.log(Object.keys(map)); const st = {}; for (const l of map.roads.lanes) if (l.street) { const p = l.points[0]; (st[l.street] ??= [Math.round(p.x), Math.round(p.z), V.Q.districtAt(map, p)]); } console.log(Object.entries(st).map(([k, v]) => k + ':' + v.join(',')).join('  '));
console.log((map.zones ?? map.places ?? map.landmarks ?? []).map?.((z) => JSON.stringify(z).slice(0, 160)).join('\n'));
console.log(map.streetIds.length, map.streetIds.map((i) => i + '/' + map.streets[i].districtId).join(' ')); process.exit(0);
