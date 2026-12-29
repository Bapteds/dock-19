// 1. Dans la rue, sur le rectangle du plan d'un lieu à l'étage : un homme de la rue s'en prend-il à un passant ? 2. Les gardes des trois coups : voir, appeler, se battre.
const [,, C, N='12'] = process.argv;
const { charge, oublie, ROOT } = await import(C+'/tools/check-ville.mjs');
const src=(p)=>JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({ plus:`export * as JEU from ${src('sim.ts')};export * as Q from ${src('query.ts')};export * as LIEU from ${src('world/geometry.ts')};export * as SPAWN from ${src('world/spawn.ts')};export * as RNG from ${src('rng.ts')};export * as TYPES from ${src('types.ts')};export * as HEURE from ${src('city/clock.ts')};` });
oublie(file);
const map=V.MONDE.getMap(), d=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z), nom=C.split('/').pop();
let S,sim;const joue=(s,f)=>{for(let k=0;k<s*20;k++){const ev=sim.update(0.05+1e-9);if(f?.(ev,k/20))return k/20;}return null;};
const moi=()=>S.mission.units.find(u=>u.manId===V.TYPES.PLAYER_ID),put=(u,q)=>{u.pos={...q};u.prevPos={...q};u.path=[];u.order=null;};
const neuf=(g,id,h,hommes)=>{S=V.JEU.createNewGame(g);do S.time.now+=5;while(Math.abs(V.HEURE.clockOf(S.time.now).hour-h)>0.2);if(id&&!S.unlocks.includes(id))S.unlocks.push(id);
 while(S.men.length<4)S.men.push({...structuredClone(S.men.find(m=>m.id!==V.TYPES.PLAYER_ID)),id:S.nextId++});
 sim=V.JEU.createSim(S);sim.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:S.men.filter(m=>m.id!==V.TYPES.PLAYER_ID).slice(0,hommes).map(m=>m.id)});joue(0.1);S.phone.nextIncidentAt=Infinity;
 for(const u of S.mission.units)if(u.faction==='equipe'){u.hp=u.stats.maxHp=1e5;u.weapon.ammo=999;}};
for(const id of ['coffre_banque','vente_encheres']){
 const s=map.sites.find(x=>x.id===id),r=s.interior,st=V.JEU.createNewGame(1),cases=[];
 for(let x=r.cx;x<r.cx+r.w;x++)for(let z=r.cz;z<r.cz+r.d;z++)if(V.LIEU.isWalkable(st,map,{cx:x,cz:z}))cases.push({x:x+.5,z:z+.5});
 let attaque=0;
 for(let i=0;i<+N;i++){neuf(400+i,null,13,0);const me=moi();me.weapon.id='poings';const p=cases[i%cases.length];put(me,p);joue(1);
  const ctx={state:S,map,rng:V.RNG.createRng(()=>S.rng),emit(){},events:[],lastEvents:[],dt:0.05};
  const z=map.streets[s.streetId].captureZone,vers={x:z.cx+z.w/2-p.x,z:z.cz+z.d/2-p.z},n=Math.hypot(vers.x,vers.z);
  const at=V.LIEU.freeSpot(S,map,{x:p.x+vers.x/n*7,z:p.z+vers.z/n*7},p);
  const g=V.SPAWN.spawnEnemy(ctx,S.mission,'cogneur','garde',at,at,p,s.streetId,'cercle');put(me,p);
  if(joue(25,()=>g.ai.mode==='combat')!==null)attaque++;}
 console.log(`${nom} ${id} : passant sans arme dans la rue, attaqué ${attaque}/${N} (${cases.length} cases)`);
}
const lieux=[['coffre_banque',23],['vente_encheres',21],['train_fret',23]];
for(const [id,h] of lieux){const s=map.sites.find(x=>x.id===id),t=map.towers.find(x=>x.id===s.towerId),vus=[],sonne=[];let tirent=0,bless=0,police=0,m=0;
 for(let i=0;i<6;i++){neuf(500+i,id,h,2);const eq=()=>S.mission.units.filter(u=>u.faction==='equipe');
  if(t){(S.homes.towers??={})[t.id]={brokenUntil:S.time.now+1e4};for(const u of eq())put(u,t.door);joue(.2);sim.dispatch({type:'take_floor',towerId:t.id,floor:0,by:'porte'});joue(.2);}
  else{for(const u of eq())put(u,{x:-214,z:60});joue(3);}
  const g=()=>String(S.mission.memo[`gardes_${id}`]??'').split(',').filter(Boolean).map(n=>S.mission.units.find(u=>u.id===+n)).filter(Boolean);
  if(!g().length){m++;continue;}
  if(id==='vente_encheres')S.player.masked=true;
  const a=g()[0].pos;for(const u of eq())put(u,t?V.LIEU.freeSpot(S,map,{x:a.x+2,z:a.z+2,level:a.level},a):{x:-243.5,z:113.5});
  let son=null,tir=false;const v=joue(40,(ev,k)=>{if(ev.some(e=>e.type==='alarm_started'))son??=k;return g().some(u=>u.ai.mode==='combat');});vus.push(v);
  let pol=false;joue(125,(ev,k)=>{if(ev.some(e=>e.type==='alarm_started'))son??=k+v;if(ev.some(e=>(e.type==='shot')&&e.faction==='gang'))tir=true;if(S.police.level>0)pol=true;return pol&&k>25;});
  if(tir)tirent++;if(eq().some(u=>u.hp<1e5))bless++;if(pol)police++;sonne.push(son);}
 console.log(`${nom} ${id} : vus en ${vus.map(x=>x?.toFixed(1))} s ; sonnerie ${sonne.map(x=>x===null?'non':x.toFixed(1))} ; gardes tirent ${tirent}/6, équipe touchée ${bless}/6, police ${police}/6, sans garde ${m}`);}
