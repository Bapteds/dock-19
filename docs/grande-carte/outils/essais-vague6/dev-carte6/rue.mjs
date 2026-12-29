import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src=(p)=>JSON.stringify(`${ROOT}src/${p}`);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('core/sim.ts')}; export * as TYPES from ${src('core/types.ts')}; export * as Q from ${src('core/query.ts')}; export * as LIEU from ${src('core/world/geometry.ts')}; export * as NAV from ${src('core/nav/index.ts')};export * as SAVE from ${src('save/migrations.ts')};` });
const {JEU,TYPES,Q,NAV,LIEU,SAVE,MONDE:W}=V,map=W.getMap();
let S,sim;const joue=(s)=>{const a=[];for(let i=0;i<Math.ceil(s*20);i++)a.push(...sim.update(.05+1e-9));return a;},refus=(c)=>{sim.dispatch(c);return sim.update(0).find(e=>e.type==='command_rejected')?.reason??null;};
const moi=()=>S.mission.units.find(u=>u.manId===TYPES.PLAYER_ID),bilan={};let garde=0;
for(let g=1;g<=6;g++){S=JEU.createNewGame(g);sim=JEU.createSim(S);sim.dispatch({type:'enter_city',streetId:map.streetIds[(g-1)%4],followerIds:[]});joue(.1);S.phone.nextIncidentAt=Infinity;let n=0;
 for(let i=0;i<200&&n<6;i++){joue(1);if(S.phase!=='mission'||!moi())break;
  for(const v of S.traffic.vehicles.filter(v=>v.model==='taxi'&&v.role==='ambiant'&&v.lane)){let mis=false;const u=moi(),o={...u.pos};
   for(let r=2.5;r<6&&!mis;r+=.5)for(let a=0;a<16&&!mis;a++){const p={x:v.pos.x+Math.cos(a*Math.PI/8)*r,z:v.pos.z+Math.sin(a*Math.PI/8)*r};if(!LIEU.isWalkable(S,map,Q.toCell(p)))continue;u.pos={...p};u.prevPos={...p};mis=NAV.checkNavCommand(S,{type:'call_taxi',vehicleId:v.id})===null;}
   if(!mis){u.pos=o;u.prevPos={...o};continue;}
   n++;const t=performance.now(),r=refus({type:'call_taxi',vehicleId:v.id}),ms=performance.now()-t,L=map.roads.lanes[v.lane.id];const k=r??'ok';bilan[k]=(bilan[k]??0)+1;console.log(g,k,ms.toFixed(1)+' ms','vitesse',v.speed.toFixed(1),'carrefour',L.junction!==null,'rapide',!!L.fast,'reste voie',(L.length-v.lane.at).toFixed(0));
   if(!r){if(!garde++){joue(.5);S=SAVE.decode(SAVE.encode(S)).file.state;sim=JEU.createSim(S);console.log('  rechargé, voiture là',S.traffic.vehicles.some(x=>x.id===v.id));}
    const ev=[];let s=0;for(;s<130&&S.nav.taxi?.stage==='vient';s++)ev.push(...joue(1));const c=S.traffic.vehicles.find(x=>x.id===v.id);console.log('  ',ev.filter(e=>e.type==='taxi_changed').map(e=>e.stage).join(),s+' s','à',c&&Math.hypot(c.pos.x-moi().pos.x,c.pos.z-moi().pos.z).toFixed(0)+' m');refus({type:'leave_taxi'});}
   break;}
 }}
console.log(bilan);oublie?.(file);process.exit(0);
