// Un agent à pied, plus personne de recherché, l'équipe le regarde de loin : s'en va-t-il ?
const [,, C, N='24', DIST='22', SUIT='0'] = process.argv;
const { charge, oublie, ROOT } = await import(C+'/tools/check-ville.mjs');
const src=(p)=>JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({ plus:`export * as JEU from ${src('sim.ts')};export * as Q from ${src('query.ts')};export * as LIEU from ${src('world/geometry.ts')};export * as SEC from ${src('world/sector.ts')};export * as SPAWN from ${src('world/spawn.ts')};export * as RNG from ${src('rng.ts')};export * as TYPES from ${src('types.ts')};` });
oublie(file);
const map=V.MONDE.getMap(), d=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const pts=[];for(const l of map.roads.lanes)if(l.junction===null)for(const p of l.points)if(V.SEC.isCountry(map,p))pts.push(p);
let partis=0;const temps=[],marche=[];let pire=0;const mal=[];
for(let i=0;i<+N;i++){
  const p=pts[Math.floor((i+0.5)*pts.length/+N)];
  const S=V.JEU.createNewGame(100+i), sim=V.JEU.createSim(S);
  sim.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:[]});for(let k=0;k<3;k++)sim.update(0.05+1e-9);
  S.phone.nextIncidentAt=Infinity;
  const me=S.mission.units.find(u=>u.manId===V.TYPES.PLAYER_ID);me.weapon.id='poings';me.hp=me.stats.maxHp=1e5;
  const put=(u,q)=>{const c=V.LIEU.freeSpot(S,map,q,q);u.pos={...c};u.prevPos={...c};u.path=[];u.order=null;};
  put(me,p);for(let k=0;k<60;k++)sim.update(0.05+1e-9);
  const ctx={state:S,map,rng:V.RNG.createRng(()=>S.rng),emit(){},events:[],lastEvents:[],dt:0.05};
  const at=V.LIEU.freeSpot(S,map,{x:p.x+ +DIST*Math.cos(i),z:p.z+ +DIST*Math.sin(i)},p);
  const a=V.SPAWN.spawnEnemy(ctx,S.mission,'agent','police',at,p,p);
  const from={...a.pos};let t=0,fin=null,chemin=0,last={...a.pos},immobile=0;
  for(;t<240*20;t++){
    S.police.level=0;S.police.heat=0;
    if(+SUIT&&a.life==='actif'&&d(me.pos,a.pos)>+SUIT){const q={x:a.pos.x+(me.pos.x-a.pos.x)*0.9,z:a.pos.z+(me.pos.z-a.pos.z)*0.9};if(t%20===0)put(me,q);}
    const t0=performance.now();sim.update(0.05+1e-9);pire=Math.max(pire,performance.now()-t0);
    const s=d(last,a.pos);chemin+=s;if(s<0.01)immobile++;last={...a.pos};
    if(process.env.TRACE&&i===+process.env.TRACE&&t%40===0)console.log(t/20,a.pos.x.toFixed(0),a.pos.z.toFixed(0),'joueur',d(me.pos,a.pos).toFixed(0),'niveau',S.police.level,JSON.stringify(a.order),a.ai.mode,JSON.stringify(a.ai.memo).slice(0,330));
    if(a.life!=='actif'||!S.mission.units.includes(a)){fin=t/20;break;}
  }
  if(fin!==null){partis++;temps.push(fin);}else mal.push(`${p.x.toFixed(0)},${p.z.toFixed(0)} : ${chemin.toFixed(0)} m, immobile ${(immobile/20).toFixed(0)} s, ordre ${JSON.stringify(a.order)} mode ${a.ai.mode}`);
  marche.push(chemin);
}
temps.sort((a,b)=>a-b);
console.log(`${C.split('/').pop()} : partis ${partis}/${N}, médiane ${temps[temps.length>>1]} s, max ${temps.at(-1)} s, chemin moyen ${(marche.reduce((a,b)=>a+b,0)/marche.length).toFixed(0)} m, pas le plus long ${pire.toFixed(1)} ms`);
for(const m of mal)console.log('  reste',m);
