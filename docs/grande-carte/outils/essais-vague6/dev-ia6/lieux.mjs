const { charge, oublie, ROOT } = await import(process.argv[2]+'/tools/check-ville.mjs');
const src=(p)=>JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({ plus:`export * as JEU from ${src('sim.ts')};export * as Q from ${src('query.ts')};export * as LIEU from ${src('world/geometry.ts')};export * as SEC from ${src('world/sector.ts')};` });
oublie(file);
const map=V.MONDE.getMap(), st=V.JEU.createNewGame(1);
const d=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
for(const s of map.sites){const r=s.interior;let n=0,ex=null;if(s.towerId){for(let x=r.cx;x<r.cx+r.w;x++)for(let z=r.cz;z<r.cz+r.d;z++)if(V.LIEU.isWalkable(st,map,{cx:x,cz:z})){n++;ex??={x,z}}}
 const t=map.towers.find(t=>t.id===s.towerId);
 console.log(s.id,s.streetId,'gang',st.streets[s.streetId]?.owner,JSON.stringify(r),t?`angle ${t.angle} centre ${JSON.stringify(t.center)} rect ${JSON.stringify(t.rect)}`:'','cases de rue dans le rectangle',n,ex, 'captureZone',JSON.stringify(map.streets[s.streetId].captureZone));}
const ps=map.streetIds.flatMap(id=>map.streets[id].policeSpawns);
const bases=map.roads.gates.filter(g=>g.kind==='commissariat');console.log('commissariats',bases.length,ps.length,'acces',map.walk.nodes.length,'noeuds');
// points de route en campagne
const pts=[];for(const l of map.roads.lanes){if(l.junction!==null)continue;for(let i=0;i<l.points.length;i+=1){const p=l.points[i];if(V.SEC.isCountry(map,p))pts.push(p)}}
const q=(a,f)=>{a=[...a].sort((x,y)=>x-y);return [.0,.1,.5,.9,1].map(k=>Math.round(a[Math.min(a.length-1,Math.floor(k*a.length))])).join(' ')};
console.log('points campagne',pts.length,'| acces le plus proche',q(pts.map(p=>Math.min(...ps.map(x=>d(x,p))))),'| noeud pieton',q(pts.map(p=>Math.min(...map.walk.nodes.map(x=>d(x,p))))));
const b=pts.map(p=>V.SEC.nearestBase(map,'commissariat',p));console.log('sans base',b.filter(x=>!x).length,'| distance base',q(b.filter(Boolean).map((x,i)=>d(x.pos,pts[i]))));
console.log(pts.filter((_,i)=>i%Math.ceil(pts.length/12)===0).map(p=>`${p.x.toFixed(0)},${p.z.toFixed(0)}`).join(' | '));
const c=[];for(const id of map.streetIds){const s=map.streets[id];const p={x:s.captureZone.cx,z:s.captureZone.cz};c.push(Math.min(...ps.map(x=>d(x,p))))}console.log('en ville, acces le plus proche',q(c));
