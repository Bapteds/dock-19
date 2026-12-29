import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src=(p)=>JSON.stringify(`${ROOT}src/core/${p}`);
const {ville:V,file}=await charge({plus:`export * as R from ${src('npc/people/index.ts')}; export {residentsOf} from ${src('npc/residents.ts')}; export {PHONE_TEXTS} from ${src('../data/index.ts')}; export * as M from ${src('phone/meetings.ts')};`});
const map=V.MONDE.getMap(),h=map.hideout.entrance,c={x:h.cx+h.w/2,z:h.cz+h.d/2};console.log('planque',c);
for(const [id,f] of Object.entries(V.PHONE_TEXTS.friends)){const p=V.M.frontOf(f.buildingId),home=V.MONDE.homeById(map,f.buildingId);console.log(id,f.buildingId,p,Math.round(Math.hypot(p.x-c.x,p.z-c.z)),home?.kind,home&&V.residentsOf?.(f.buildingId).map(r=>r.name))}
for(const t of map.towers)if(!t.venue)console.log(t.id,t.level,t.guard,Math.round(Math.hypot(t.door.x-c.x,t.door.z-c.z)),t.doors.map(d=>d+':'+(V.residentsOf?.(t.id+'/'+d)??[]).map(r=>r.name+'/'+r.job).join('+')).join(' | '), map.properties.filter(p=>p.homeId?.startsWith(t.id+'/')).map(p=>p.homeId).join());
{const t="terrasses_tour_place/2/b",h=V.MONDE.homeById(map,t);console.log("RITA",h.kind,h.doorOutside,V.M.frontOf(t),V.M.addressOf(t),V.M.placeById(t))}
oublie(file);
