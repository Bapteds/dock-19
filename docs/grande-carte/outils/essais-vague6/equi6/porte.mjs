const V=await import('./jeu2.mjs'),map=V.MONDE.getMap(),Q=V.Q;
for(const r of map.relays.filter(r=>/fonderies|corniche/.test(r.streetId))){const e=r.entrance,c={x:e.cx+e.w/2,z:e.cz+e.d/2};console.log(r.streetId,r.buildingId,JSON.stringify(e),Q.cellAt(map,c.x,c.z),V.REMISE.isReached(map,c),JSON.stringify(r.vehicleSpawn));}
const b=map.entrances.find(e=>e.buildingId==='fonderies_entrepot_fret');console.log(JSON.stringify(b));
for(const o of map.objects){const r=o.rect,x=r.cx+r.w/2,z=r.cz+r.d/2;if(Math.hypot(x-b.pos.x,z-b.pos.z)<7)console.log(o.id,o.asset,x,z);}
