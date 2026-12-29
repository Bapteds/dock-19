import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src=(p)=>JSON.stringify(`${ROOT}src/${p}`);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('core/sim.ts')}; export * as TYPES from ${src('core/types.ts')}; export * as Q from ${src('core/query.ts')}; export * as LIEU from ${src('core/world/geometry.ts')}; export * as NAV from ${src('core/nav/index.ts')};export * as SAVE from ${src('save/migrations.ts')};` });
const {JEU,TYPES,Q,NAV,LIEU,SAVE,MONDE:W}=V,map=W.getMap();
const mid=(r)=>({x:r.cx+r.w/2,z:r.cz+r.d/2}),loin=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const h=mid(map.hideout.interior);for(const d of map.districts){const e=map.entrances.find(e=>NAV.districtOf(map,e.pos)===d.id);if(e){const t=performance.now(),v=NAV.driveTime(map,h,e.pos);console.log('driveTime',d.id,v.toFixed(0)+' s',(performance.now()-t).toFixed(1)+' ms');}}
const lis=(t)=>{const r=SAVE.decode(t);return r.file.state;};let S,sim;const joue=(s)=>{const a=[];for(let i=0;i<Math.ceil(s*20);i++)a.push(...sim.update(.05+1e-9));return a;},refus=(c)=>{sim.dispatch(c);return sim.update(0).find(e=>e.type==='command_rejected')?.reason??null;};
const moi=()=>S.mission.units.find(u=>u.manId===TYPES.PLAYER_ID);
const neuve=(hommes=0)=>{S=JEU.createNewGame(31);sim=JEU.createSim(S);sim.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:S.men.filter(m=>m.id!==TYPES.PLAYER_ID).slice(0,hommes).map(m=>m.id)});joue(.1);S.phone.nextIncidentAt=Infinity;};
neuve(2);console.log('equipe',S.mission.units.filter(u=>u.faction==='equipe').length,'lieux',NAV.taxiPlaces(S,map).slice(0,8).map(p=>`${p.name} ${p.price}$ ${p.reason}`).join(' | '));
S.police.level=1;console.log('recherché',refus({type:'call_taxi'}));S.police.level=0;S.mission.stage='action';console.log('combat',refus({type:'call_taxi'}));S.mission.stage='approche';
console.log('sans taxi: prendre',refus({type:'take_taxi',to:{type:'batiment',buildingId:map.hideout.buildingId,entranceId:null}}),'passer',refus({type:'skip_ride'}),'renvoyer',refus({type:'leave_taxi'}));
console.log('appel',refus({type:'call_taxi'}),JSON.stringify(S.nav.taxi));
if(S.nav.taxi){
 console.log('deux fois',refus({type:'call_taxi'}));
 let ev=[];for(let i=0;i<90&&S.nav.taxi?.stage==='vient';i++)ev.push(...joue(1));console.log(ev.filter(e=>e.type==='taxi_changed').map(e=>e.stage),(S.time.now-S.nav.taxi?.startedAt).toFixed(0)+' s');
 const car=()=>S.traffic.vehicles.find(v=>v.id===S.nav.taxi?.vehicleId);
 const near=()=>{const{x,z}=car().pos;for(let r=2;r<7;r+=.5)for(let a=0;a<16;a++){const p={x:x+Math.cos(a*Math.PI/8)*r,z:z+Math.sin(a*Math.PI/8)*r};if(LIEU.isWalkable(S,map,Q.toCell(p)))return p;}};
 const loinDe=moi().pos;const p0=near();for(const u of S.mission.units.filter(u=>u.faction==='equipe')){u.pos={...p0};u.prevPos={...p0};u.path=[];u.order=null;}joue(.5);
 const but=map.entrances.filter(e=>e.kind==='principale').map(e=>({e,d:loin(e.pos,p0)})).filter(x=>x.d>500&&x.d<900).sort((a,b)=>a.d-b.d)[0].e,to={type:'batiment',buildingId:but.buildingId,entranceId:null};
 console.log('jamais vu',refus({type:'take_taxi',to}));S.nav.places.push(but.buildingId);
 S.player.cash=5;const m0=S.resources.money;S.resources.money=0;S.finance.dirty=0;console.log('sans argent',refus({type:'take_taxi',to}));S.player.cash=30;S.resources.money=500;
 console.log('monte',refus({type:'take_taxi',to}),'reste',S.player.cash,S.resources.money,'à bord',S.mission.units.filter(u=>u.vehicleId===S.nav.taxi?.vehicleId).length,JSON.stringify(S.nav.taxi));
 joue(8);
 const texte=SAVE.encode(S),avant=[S.player.cash,S.resources.money];
 S=lis(texte);sim=JEU.createSim(S);console.log('rechargé: étape',S.nav.taxi?.stage,'à bord',moi().vehicleId===S.nav.taxi?.vehicleId,'itinéraire',S.nav.route?.mode);
 console.log('passer',refus({type:'skip_ride'}),'reste',NAV.rideTimeLeft(S).toFixed(0)+' s');ev=[];const t0=S.time.now;for(let i=0;i<240&&S.nav.taxi;i++)ev.push(...joue(1));
 console.log(ev.filter(e=>e.type==='taxi_changed').map(e=>e.stage),(S.time.now-t0).toFixed(0)+' s');joue(3);console.log('à pied',moi().vehicleId===null,'à',loin(moi().pos,but.pos).toFixed(0)+' m','argent inchangé',S.player.cash===avant[0]&&S.resources.money===avant[1]);
 // Rechargé alors que le trajet défile déjà.
 S=lis(texte);sim=JEU.createSim(S);refus({type:'skip_ride'});joue(.05);const t2=SAVE.encode(S);S=lis(t2);sim=JEU.createSim(S);console.log('rechargé en accéléré',S.nav.taxi?.stage,S.nav.taxi?.skipping,'reste',NAV.rideTimeLeft(S).toFixed(0));
 for(let i=0;i<240&&S.nav.taxi;i++)joue(1);joue(2);console.log('fini',S.nav.taxi,'à pied',moi().vehicleId===null,'à',loin(moi().pos,but.pos).toFixed(0)+' m','argent inchangé',S.player.cash===avant[0]&&S.resources.money===avant[1]);
 // Descendre en route.
 S=lis(texte);sim=JEU.createSim(S);ev=[];console.log('quitter',refus({type:'leave_taxi'}));for(let i=0;i<40&&moi().vehicleId!==null;i++)ev.push(...joue(1));console.log('descendu',moi().vehicleId===null,'suivi',S.nav.taxi,'tous à pied',S.mission.units.filter(u=>u.faction==='equipe').every(u=>u.vehicleId===null),'sol libre',LIEU.isWalkable(S,map,Q.toCell(moi().pos)),'argent inchangé',S.player.cash===avant[0]&&S.resources.money===avant[1]);
 // Appelé puis rechargé avant la montée ; taxi qui attend trop longtemps.
 neuve(0);refus({type:'call_taxi'});joue(5);S=lis(SAVE.encode(S));sim=JEU.createSim(S);ev=[];for(let i=0;i<200&&S.nav.taxi;i++)ev.push(...joue(1));console.log('rechargé en approche',ev.filter(e=>e.type==='taxi_changed').map(e=>e.stage));
 // Taxi arrêté dans la rue.
 neuve(0);let pris=null;for(let i=0;i<600&&!pris;i++){joue(1);const v=S.traffic.vehicles.find(v=>v.model==='taxi'&&v.role==='ambiant'&&v.lane!==null);if(!v)continue;for(let r=3;r<6&&!pris;r+=.5)for(let a=0;a<16&&!pris;a++){const p={x:v.pos.x+Math.cos(a*Math.PI/8)*r,z:v.pos.z+Math.sin(a*Math.PI/8)*r};if(LIEU.isWalkable(S,map,Q.toCell(p))&&NAV.checkNavCommand){const u=moi(),o={...u.pos};u.pos={...p};u.prevPos={...p};if(NAV.checkNavCommand(S,{type:'call_taxi',vehicleId:v.id})===null)pris=v.id;else{u.pos=o;u.prevPos={...o};}}}}
 console.log('taxi de rue',pris,pris&&refus({type:'call_taxi',vehicleId:pris}),S.nav.taxi?.stage);if(pris){joue(1);S=lis(SAVE.encode(S));sim=JEU.createSim(S);console.log('rechargé, voiture là',S.traffic.vehicles.some(v=>v.id===pris),S.nav.taxi?.stage);ev=[];for(let i=0;i<60&&S.nav.taxi?.stage==='vient';i++)ev.push(...joue(1));console.log(ev.filter(e=>e.type==='taxi_changed').map(e=>e.stage));}
}
oublie?.(file);process.exit(0);
