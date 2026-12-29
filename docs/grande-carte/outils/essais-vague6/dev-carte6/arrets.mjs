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
{let pire=0;for(let i=0;i<60;i++){const a=performance.now();sim.update(.05+1e-9);pire=Math.max(pire,performance.now()-a);}console.log('pire pas',pire.toFixed(1)+' ms');}let t=performance.now();const list=NAV.taxiPlaces(S,map),ms1=performance.now()-t;t=performance.now();NAV.taxiPlaces(S,map);console.log(list.length,'adresses',ms1.toFixed(1)+' ms puis',(performance.now()-t).toFixed(1)+' ms');

const h=[];for(const p of list){const r=NAV.targetPos?.(S,map,p.target);const q=p.target.pos??map.entrances.find(e=>e.buildingId===p.target.buildingId)?.pos;if(q){const k=car(),st=CURB.safeStop(S,map,k.pos,k.heading,q);h.push(st?st.x.toFixed(1)+','+st.z.toFixed(1):'-');}}
console.log(h.length,'arrêts',h.join(' '));
// Le taxi suivant, ailleurs : la liste à froid pour un nouveau départ.
const k=car();for(let n=0;n<4;n++){k.pos.x+=.3;t=performance.now();NAV.taxiPlaces(S,map);console.log('nouveau départ',(performance.now()-t).toFixed(1)+' ms');}
oublie?.(file);process.exit(0);
