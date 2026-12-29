// Toutes les adresses de taxiPlaces, tout débloqué, tout connu, avec le vrai taxi. Args : depart=planque|centre|port  seul=nom
import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src=(p)=>JSON.stringify(`${ROOT}src/${p}`),A=Object.fromEntries(process.argv.slice(2).map(a=>a.split('=')));
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('core/sim.ts')}; export * as TYPES from ${src('core/types.ts')}; export * as Q from ${src('core/query.ts')}; export * as LIEU from ${src('core/world/geometry.ts')}; export * as NAV from ${src('core/nav/index.ts')};export * as CURB from ${src('core/nav/curb.ts')};export * as SAVE from ${src('save/migrations.ts')};` });
const {JEU,TYPES,Q,NAV,LIEU,SAVE,CURB,MONDE:W}=V,map=W.getMap();
const rc=(r)=>({x:r.cx+r.w/2,z:r.cz+r.d/2});let S,sim;const refus=(c)=>{sim.dispatch(c);return sim.update(0).find(e=>e.type==='command_rejected')?.reason??null;};
const moi=()=>S.mission.units.find(u=>u.manId===TYPES.PLAYER_ID),loin=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),joue=(s)=>{const a=[];for(let i=0;i<Math.ceil(s*20);i++)a.push(...sim.update(.05+1e-9));return a;};
S=JEU.createNewGame(31);S.unlocks.push(...['prise_rue','racket',...map.streetIds,...map.sites.map(s=>s.id)].filter(x=>!S.unlocks.includes(x)));
S.nav.districts=map.districts.map(d=>d.id);S.nav.places=[...new Set([...map.buildings.map(b=>b.id),...(map.venues??[]).map(v=>v.id),...map.civics.map(c=>c.id),...map.shops.map(s=>s.buildingId)].filter(Boolean))];
sim=JEU.createSim(S);sim.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:S.men.filter(m=>m.id!==TYPES.PLAYER_ID).slice(0,1).map(m=>m.id)});joue(.1);S.phone.nextIncidentAt=Infinity;
if(A.depart&&A.depart!=='planque'){const d=A.depart,e=map.entrances.filter(e=>NAV.districtOf(map,e.pos)===d&&!CURB.isWatched(S,map,e.pos,20))[3]?.pos;for(const u of S.mission.units.filter(u=>u.faction==='equipe')){u.pos={...e};u.prevPos={...e};}joue(1);}
S.player.cash=1e4;NAV.graphOf(map,'pied');console.log('appel',refus({type:'call_taxi'}));for(let i=0;i<90&&S.nav.taxi?.stage==='vient';i++)joue(1);
const car=()=>S.traffic.vehicles.find(v=>v.id===S.nav.taxi?.vehicleId);
{const c=car();let p=null;for(let r=2;r<6&&!p;r+=.5)for(let a=0;a<16&&!p;a++){const q={x:c.pos.x+Math.cos(a*Math.PI/8)*r,z:c.pos.z+Math.sin(a*Math.PI/8)*r};if(LIEU.isWalkable(S,map,Q.toCell(q)))p=q;}for(const u of S.mission.units.filter(u=>u.faction==='equipe')){u.pos={...p};u.prevPos={...p};u.path=[];u.order=null;}}
joue(.3);let t=performance.now();const list=NAV.taxiPlaces(S,map),ms1=performance.now()-t;t=performance.now();NAV.taxiPlaces(S,map);console.log(list.length,'adresses',ms1.toFixed(1)+' ms puis',(performance.now()-t).toFixed(1)+' ms');
const texte=SAVE.encode(S),bilan={};const gangs=map.streetIds.filter(i=>S.streets[i].owner==='gang');
for(const p of A.rues?list.filter(p=>p.target.type==='point'&&map.streetIds.some(i=>loin(p.target.pos,rc(map.streets[i].captureZone))<1)):list){if(A.seul&&!p.name.includes(A.seul))continue;
 if(p.reason){bilan[p.reason]=(bilan[p.reason]??0)+1;console.log('refus',p.name,p.reason);continue;}
 S=SAVE.decode(texte).file.state;sim=JEU.createSim(S);S.phone.nextIncidentAt=Infinity;const r=refus({type:'take_taxi',to:p.target});if(r){bilan[r]=(bilan[r]??0)+1;console.log('REFUS',p.name,r);continue;}
 const ev=[];refus({type:'skip_ride'});let s=0;const t0=S.time.now;for(;s<4000&&S.nav.taxi;s++)ev.push(...sim.update(.05+1e-9));const fin=ev.filter(e=>e.type==='taxi_changed').at(-1)?.stage,m0=moi(),depot=m0&&{...m0.pos},duree=S.time.now-t0;
 ev.push(...joue(12));const m=S.mission,z=gangs.map(i=>{const c=map.streets[i].captureZone,q={x:c.cx+c.w/2,z:c.cz+c.d/2};return [loin(depot,q),i,q];}).sort((a,b)=>a[0]-b[0])[0];
 const g=m.units.filter(u=>u.faction==='gang'&&u.life==='actif'),vus=g.filter(u=>loin(u.pos,depot)<=22&&LIEU.lineOfSight(S,map,u.pos,depot)).length,fache=g.filter(u=>['combat','mefiant'].includes(u.ai?.mode)).length,police=S.police.level;
 const bon=fin==='arrive'&&m.kind==='sortie'&&m.stage==='approche'&&!vus&&!fache&&!police&&z[0]>28&&!ev.some(e=>/mission_started|action_started|unit_hit|shot|alert/.test(e.type));
 if(!bon)for(const u of g)if(loin(u.pos,depot)<40)console.log('   gang',u.id,u.enemy,u.ai.role,u.ai.streetId,u.ai.mode,loin(u.pos,depot).toFixed(0)+' m','poste à',loin(u.ai.home,depot).toFixed(0),'rondes',u.ai.streetId&&map.streets[u.ai.streetId].patrol.map(q=>loin(q,depot).toFixed(0)).join(),JSON.stringify(u.order));
 if(!bon)console.log('  depot',JSON.stringify(depot),'adresse',JSON.stringify(p.target),'heure',S.time.clock??'','lieu',(map.venues??[]).filter(v=>loin(rc(v.rect??v.area??v.zone??{cx:1e6,cz:0,w:0,d:0}),depot)<60).map(v=>JSON.stringify(v).slice(0,700)).join('\n    '));if(!bon)console.log('  evts',JSON.stringify(S.city.events).slice(0,900),'\n  equipe',JSON.stringify(m.units.filter(u=>u.faction==='equipe').map(u=>[u.manId,u.weapon,u.holstered,u.drawn])),'memo',JSON.stringify(m.units.find(u=>u.id===348)?.ai?.memo??null),JSON.stringify(m.memo).slice(0,900));
 if(!bon)console.log('   ',JSON.stringify(ev.filter(e=>/noise|call_started|described|heat|mind|unit_spawned|venue|mission_stage/.test(e.type)).filter(e=>!/spawned|venue/.test(e.type)).slice(0,14)));
 const k=bon?'ok':'MAUVAIS';bilan[k]=(bilan[k]??0)+1;
 if(!bon||/Près/.test(p.name)||A.tout)console.log(k,p.name,p.price+'$',fin,duree.toFixed(0)+' s','kind',m.kind,m.stage,'vus',vus,'fâchés',fache,'police',police,'| rue de gang',z[1],z[0].toFixed(0)+' m','| arrêt demandé à',S.nav.taxi?'?':'',p.target.type==='point'?'centre visé à '+loin(depot,p.target.pos).toFixed(0)+' m':'','surveillé',CURB.isWatched(S,map,depot,-6),bon?'':[...new Set(ev.map(e=>e.type))].join());
}
console.log(bilan);oublie?.(file);process.exit(0);
