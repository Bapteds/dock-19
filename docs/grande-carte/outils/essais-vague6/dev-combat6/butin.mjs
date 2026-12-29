// node butin.mjs m-<copie>.mjs : que devient le chargement
const M=await import(new URL(process.argv[2],import.meta.url)); const { W, JEU, TYPES, Q, T, PRIZES, DATA } = M, map=W.getMap(); let f=0; const dit=(ok,t)=>{if(!ok)f++;console.log(ok?'ok   ':'ECHEC',t);};
const jour=DATA.CLOCK.dayLength, item=(S)=>({id:S.nextId++,base:'pistolet',rarity:'commun',bonuses:[],bonus:[]});
function cas(nom,{achetee,loin,joue=()=>{},attente=0,derniere=false}){
  const S=JEU.createNewGame(7), sim=JEU.createSim(S), ev=[]; const pas=(n=1)=>{for(let i=0;i<n;i++)ev.push(...sim.update(.05+1e-9));}; const va=()=>{sim.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:[]});pas(3);S.phone.nextIncidentAt=Infinity;}; va();
  const h=Q.rectCenter(map.hideout.entrance), lanes=map.roads.lanes.filter((l)=>l.junction===null&&l.length>25), d=(l)=>Math.hypot(l.points[0].x-h.x,l.points[0].z-h.z), l=lanes.filter((l)=>loin?d(l)>350:d(l)>90&&d(l)<150);
  let v=null; for(const x of l){v=T.spawnVehicle(JEU.createContext(S,.05),{model:'voiture_b',pos:M.F.pointAt(x,12),heading:M.F.headingAt(x,12),role:'equipe',mode:'gare'});if(v)break;} if(!v){dit(false,nom+' : pas de place');return;}
  if(achetee)v.memo.achetee=true; else v.stolen=true; v.memo.butin=JSON.stringify([{kind:'console'},{kind:'telephone'}]); v.trunk={money:0,materials:12,items:[item(S)]}; if(derniere)S.traffic.lastCar={vehicleId:v.id,at:S.time.now};
  const g0=S.finance.goods.length,m0=S.resources.materials,i0=Object.keys(S.items).length; pas(25); joue(S,v,JEU.createContext(S,.05),pas); 
  const rentre=()=>{const u=S.mission?.units.find((x)=>x.manId===TYPES.PLAYER_ID); if(u){u.pos={...h};u.prevPos={...h};u.path=[];} sim.dispatch({type:'extract'}); for(let i=0;i<400&&S.mission;i++){pas(); if(S.phase==='bilan')sim.dispatch({type:'close_report'});} }; rentre(); const mi=S.mission; if(attente)S.time.now+=attente; va();
  const perdu=ev.filter((e)=>e.type==='cargo_lost').map((e)=>`${e.cause} ${e.goods.length} biens ${e.materials} mat ${e.items} obj`), la=S.traffic.vehicles.some((x)=>x.id===v.id), garage=S.garage.some((x)=>x.id===v.id), sauve=S.finance.goods.length-g0;
  return {nom,rentree:mi===null||mi===undefined,la,garage,sauve,mat:S.resources.materials-m0,obj:Object.keys(S.items).length-i0,perdu}; }
const R=[['achetée, loin',{achetee:true,loin:true},(r)=>r.garage&&r.sauve===2&&r.obj===1&&!r.perdu.length],
['volée, loin, tout de suite',{loin:true},(r)=>r.la&&!r.perdu.length],
['volée, loin, un jour après',{loin:true,attente:jour+5},(r)=>!r.la&&r.perdu.length===1&&r.perdu[0].startsWith('laissee 2')],
['volée, à 120 m, un jour après',{attente:jour+5},(r)=>r.la&&!r.perdu.length],
['volée, dernière, loin, un jour après',{loin:true,attente:jour+5,derniere:true},(r)=>r.la&&!r.perdu.length],
['explose',{loin:true,joue:(S,v,x,pas)=>{v.hp=0;v.burnLeft=.01;pas(3);}},(r)=>r.perdu.length===1&&r.perdu[0].startsWith('detruite 2')],
['achetée, brûle encore au retour',{achetee:true,loin:true,joue:(S,v)=>{v.burnLeft=999;}},(r)=>r.perdu.length===1&&r.perdu[0].startsWith('detruite')]];
for(const [n,o,ok] of R){const r=cas(n,o); if(r)dit(ok(r),JSON.stringify(r));} console.log(f?f+' ECHEC':'TOUT PASSE'); process.exit(0);
