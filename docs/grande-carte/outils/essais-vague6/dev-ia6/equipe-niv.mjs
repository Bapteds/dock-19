// Deux agents descendus d'une voiture, l'un tout près, l'autre à LOIN mètres ; plus personne de recherché. Repartent-ils ensemble ?
const [,, C, N='30', LOIN='60', VU='0'] = process.argv;
const { charge, oublie, ROOT } = await import(C+'/tools/check-ville.mjs');
const src=(p)=>JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({ plus:`export * as JEU from ${src('sim.ts')};export * as Q from ${src('query.ts')};export * as LIEU from ${src('world/geometry.ts')};export * as SEC from ${src('world/sector.ts')};export * as SPAWN from ${src('world/spawn.ts')};export * as RNG from ${src('rng.ts')};export * as TYPES from ${src('types.ts')};export * as TRAFIC from ${src('traffic/index.ts')};` });
oublie(file);
const map=V.MONDE.getMap(), d=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const pts=[];for(const l of map.roads.lanes)if(l.junction===null)for(let i=0;i<l.points.length-1;i++){const p=l.points[i],q=l.points[i+1];pts.push({x:(p.x+q.x)/2,z:(p.z+q.z)/2,h:Math.atan2(q.x-p.x,q.z-p.z)});}
const la0=(S,v)=>S.traffic.vehicles.includes(v)?'roulait':'disparue';
const r={ensemble:0,seul:0,personne:0,reste:0,manque:0},temps=[];
for(let i=0;i<+N;i++){
  const p=pts[Math.floor((i+0.5)*pts.length/+N)];
  const S=V.JEU.createNewGame(300+i), sim=V.JEU.createSim(S);
  sim.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:[]});for(let k=0;k<3;k++)sim.update(0.05+1e-9);
  S.phone.nextIncidentAt=Infinity;
  const me=S.mission.units.find(u=>u.manId===V.TYPES.PLAYER_ID);me.weapon.id='poings';me.hp=me.stats.maxHp=1e5;
  const put=(u,q)=>{const c=V.LIEU.freeSpot(S,map,q,q);u.pos={...c};u.prevPos={...c};u.path=[];u.order=null;};
  // Le joueur : assez loin pour ne rien voir (VU=0), ou à côté de la voiture (VU=1).
  const g=+VU?16:75;put(me,{x:p.x-g*Math.sin(p.h)+6*Math.cos(p.h),z:p.z-g*Math.cos(p.h)-6*Math.sin(p.h)});for(let k=0;k<40;k++)sim.update(0.05+1e-9);
  const ctx={state:S,map,rng:V.RNG.createRng(()=>S.rng),emit(){},events:[],lastEvents:[],dt:0.05};
  const crew=[0,1].map(()=>V.SPAWN.spawnEnemy(ctx,S.mission,'agent','police',V.LIEU.freeSpot(S,map,{x:p.x+9*Math.cos(p.h),z:p.z-9*Math.sin(p.h)},p),p,p));
  const v=V.TRAFIC.spawnVehicle(ctx,{model:'voiture_police',pos:{x:p.x,z:p.z},heading:p.h,role:'police',mode:'conduit',crew});
  if(!v){r.manque++;continue;}
  for(const u of crew){sim.dispatch;u.vehicleId=null;u.ai.memo.voiture=v.id;u.ai.mode='calme';}
  v.seats=v.seats.map(()=>null);v.speed=0;
  put(crew[0],{x:p.x+2.5*Math.cos(p.h),z:p.z-2.5*Math.sin(p.h)});
  put(crew[1],{x:p.x+ +LOIN*Math.sin(p.h),z:p.z+ +LOIN*Math.cos(p.h)});
  let fin='reste',t=0,fuit=0;
  const dehors=(u)=>u.life==='actif'&&S.mission.units.includes(u)&&u.vehicleId===null;
  for(;t<180*20;t++){
    const niv=process.env.NIV==='1'||(process.env.NIV==='2'&&t>200)?1:0;S.police.level=niv;S.police.heat=niv?30:0;sim.update(0.05+1e-9);
    if(process.env.TRACE&&i===+process.env.TRACE&&t%40===0)console.log(t/20,'v',v.pos.x.toFixed(0),v.pos.z.toFixed(0),v.speed.toFixed(1),v.mode,v.role,JSON.stringify(v.seats),crew.map(u=>`${u.life} ${u.vehicleId} ${d(u.pos,v.pos).toFixed(0)} ${u.order?.type}`).join(' | '),me.vehicleId,d(me.pos,v.pos).toFixed(0));
    if(dehors(crew[1])&&crew[1].order?.type==='fuir'&&v.speed<0.1&&d(crew[1].pos,v.pos)<=130)fuit++;
    const la=S.traffic.vehicles.includes(v);
    if(!la||(d(v.pos,p)>40&&v.speed>2)){ const n=crew.filter(dehors).length;
      const avant=crew.filter(u=>u.life!=='actif'||u.vehicleId===v.id||!S.mission.units.includes(u)).length;
      fin=n===0?'ensemble':n===1?'seul':'personne';break;}
  }
  (globalThis.L??=[]).push(fin+' '+t+' '+crew.map(u=>d(u.pos,p).toFixed(2)));r[fin]++;r[la0(S,v)]=(r[la0(S,v)]??0)+1;r.fuitPendantAttente=(r.fuitPendantAttente??0)+(fuit>20?1:0);temps.push(t/20);if(process.env.DIT)console.log(i,fin,t/20,S.traffic.vehicles.includes(v)?'roule':'disparue',crew.map(u=>`${u.life} ${d(u.pos,v.pos).toFixed(0)}`).join(' | '));
}
temps.sort((a,b)=>a-b);
console.log(`${C.split('/').pop()} agent à ${LOIN} m, joueur ${+VU?'à côté':'loin'} :`,JSON.stringify(r),'durée médiane',temps[temps.length>>1],'max',temps.at(-1));
if(process.env.LISTE)(await import('node:fs')).writeFileSync(process.env.LISTE,L.join('\n'));
