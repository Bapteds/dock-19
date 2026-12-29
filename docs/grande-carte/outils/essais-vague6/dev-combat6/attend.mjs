// node attend.mjs m-<copie>.mjs : la patrouille à l'arrêt attend-elle son collègue à pied ?
const { W, JEU, TYPES, CR, F, Q, T } = await import(new URL(process.argv[2], import.meta.url)); const map=W.getMap(), B=await import(new URL(process.argv[2], import.meta.url)); const loin=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
for (const cas of ['revient','ne revient jamais','rates, revient']) for (const [n,rue] of map.streetIds.filter((_,i)=>i%9===0).entries()) {
  const S=JEU.createNewGame(60+n), sim=JEU.createSim(S); sim.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:[]}); S.phone.nextIncidentAt=Infinity; const pas=()=>sim.update(0.05+1e-9); for(let i=0;i<20;i++)pas();
  const moi=S.mission.units.find((u)=>u.manId===TYPES.PLAYER_ID), c=Q.rectCenter(map.streets[rue].captureZone), l=W.nearestLane(map,c,(q)=>q.lane.length>30).lane, p=F.pointAt(l,15), h=F.headingAt(l,15);
  let ici=null; for(let r=75;r<140&&!ici;r+=3)for(let a=0;a<6.28;a+=.3){const q={x:p.x+Math.sin(a)*r,z:p.z+Math.cos(a)*r}; if(W.isWalkable(S,map,Q.toCell(q))){ici=q;break;}} if(!ici)continue; moi.pos={...ici}; moi.prevPos={...ici}; moi.path=[]; pas();
  const x=JEU.createContext(S,.05), v=B.makeVehicle(x,'voiture_police',{x:p.x,z:p.z},h,'police','gare'); S.traffic.vehicles.push(v); S.traffic.gridVersion++;
  let q=null; for(let r=22;r<40&&!q;r+=2)for(let a=0;a<6.28;a+=.4){const k={x:p.x+Math.sin(a)*r,z:p.z+Math.cos(a)*r}; if(W.isWalkable(S,map,Q.toCell(k))&&loin(k,moi.pos)>45){q=k;break;}}
  const un=B.spawnEnemy(x,S.mission,'agent','patrouille',q??p,null,p), deux=B.spawnEnemy(x,S.mission,'agent','patrouille',q??p,null,p); un.vehicleId=v.id; v.seats[0]=un.id; un.pos={...p}; un.prevPos={...p}; deux.ai.memo.voiture=v.id; if(q){deux.pos={...q};deux.prevPos={...q};}
  let t=0, remonte=null, partie=null, seul=null; for(let i=0;i<20*90&&partie===null;i++){ S.police.heat=0;S.police.level=0; un.order=null; if(remonte===null){v.speed=0; v.mode='gare'; if(cas.startsWith('rates'))v.memo.rates=2;} if(cas==='ne revient jamais'){deux.pos={...(q??p)};deux.path=[];deux.order=null;}
    S.mission.units=S.mission.units.filter((u)=>u.faction!=='gang'); moi.hp=moi.stats.maxHp; pas(); t+=.05; if(deux.vehicleId===v.id&&remonte===null){remonte=t; break;} if(!S.traffic.vehicles.includes(v)||v.role!=='police'){partie=t; seul=deux.vehicleId===null;} }
  console.log(cas,rue,'remonté',remonte?.toFixed(0)??'non','| repartie',partie===null?'non':`${partie.toFixed(0)} s${seul?' SANS LUI':''}`); }
process.exit(0);
