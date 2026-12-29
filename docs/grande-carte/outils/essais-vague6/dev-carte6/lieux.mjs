import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src=(p)=>JSON.stringify(`${ROOT}src/${p}`);
const { ville: V, file } = await charge({ plus: `export * as NAV from ${src('core/nav/index.ts')};` });const map=V.MONDE.getMap(),N=V.NAV;
const rc=(r)=>({x:r.cx+r.w/2,z:r.cz+r.d/2}),h=rc(map.hideout.interior),d=(p)=>Math.hypot(p.x-h.x,p.z-h.z).toFixed(0);
for(const v of map.venues){const e=map.entrances.find(e=>e.buildingId===v.id)?.pos;console.log('lieu',v.id,v.kind,v.name,v.hours.join('-'),e&&N.districtOf(map,e),e&&d(e)+' m',v.indoor?'dedans':'dehors');}
for(const c of map.civics)console.log('civique',c.id,c.name,c.buildingId,N.districtOf(map,c.doorOutside),d(c.doorOutside));
for(const c of map.services)console.log('service',c.id,c.kind,JSON.stringify(c).slice(0,160));
for(const c of map.shops)console.log('commerce',c.id,c.streetId,d(c.door));
console.log(map.districts.map(x=>x.id).join());console.log('terrains',(V.MONDE.TERRAINS??[]).filter(t=>t.name).map(t=>t.kind+':'+t.name).join(' | '));
console.log('batiments',[...new Set(map.buildings.map(b=>b.asset))].filter(a=>/gare|stade|mairie|marche|port|hopital|ecole|eglise|musee|parc|poste|halle|theatre|cine/.test(a)).join());
console.log('voies',map.ways.filter(w=>/gare|march|mairie|stade|place|port|h[oô]pital/i.test(w.name)).map(w=>w.name).join(' | '));
oublie?.(file);process.exit(0);
