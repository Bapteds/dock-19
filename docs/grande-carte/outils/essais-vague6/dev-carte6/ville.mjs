export default async ({page,shot,wait})=>{
 const [w,h]=(process.env.TAILLE??'1440x900').split('x').map(Number);
 await page.setViewportSize({width:w,height:h});await wait(500);
 const info=await page.evaluate(()=>{O.heure(13);O.immortels=true;const s=clan.sim().state,m=clan.api.map;s.phone.nextIncidentAt=Infinity;
  s.nav.allKnown=true;s.nav.districts=m.districts.map(d=>d.id);
  const mine=['terrasses_prise_stade','terrasses_prise_genets','corniche_prise_mouettes','vieille_prise_chapelle','affaires_prise_change'];
  for(const id of mine)s.streets[id].owner='joueur';
  const f=m.districts.find(d=>d.id==='fonderies');for(const id of f.streetIds)s.streets[id].owner='joueur';s.districts.fonderies.controlled=true;s.districts.fonderies.bossBeaten=true;
  s.streets.terrasses_prise_genets.attack={at:s.time.now+200,warned:true};s.districts.terrasses.bossBeaten=false;
  s.districts.corniche.bossBeaten=true;
  const v=s.traffic.vehicles.find(v=>v.mode!=='epave'&&v.seats.every(x=>x===null));
  
  const k=structuredClone(s.traffic.vehicles[0]),u=O.moi();Object.assign(k,{id:99991,role:'equipe',model:'voiture_a',mode:'gare',speed:0,lane:null,route:[],goal:null,stolen:true,seats:[null,null,null,null]});k.pos={x:u.pos.x+18,z:u.pos.z+22};k.prevPos={...k.pos};s.traffic.vehicles.push(k);s.traffic.lastCar={vehicleId:99991,at:s.time.now};
  for(const p of m.properties.slice(0,20))if(s.estate.list[p.id])s.estate.list[p.id].tenure='achat';

  return {districts:m.districts.map(d=>[d.id,d.gang,d.boss,d.streetIds.length]),services:m.services.map(x=>[x.id,x.kind,x.fenceId]),props:m.properties.length,vehicles:s.traffic.vehicles.map(v=>[v.id,v.role,v.model,v.mode]).slice(0,40),sites:m.sites.map(x=>x.id)};});
 console.log(JSON.stringify(info));
 await wait(6000);await shot(`m-mini-${w}`);
 if(process.env.TOUT)await page.evaluate(()=>{const s=clan.sim().state,m=clan.api.map;for(const id of m.streetIds)s.streets[id].owner='joueur';for(const p of m.properties)if(s.estate.list[p.id])s.estate.list[p.id].tenure='achete';for(const d of m.districts){s.districts[d.id].bossBeaten=true;s.districts[d.id].controlled=true;}});
await page.keyboard.press('KeyM');await wait(1500);await shot(`a-quartier-${w}`);
 console.log(await page.evaluate(async()=>{const M=await import('/src/ui/map/index.ts');return 'COUT '+JSON.stringify(M.cost)}));await page.keyboard.press('KeyV');await wait(1800);await shot(`b-ville-${w}`);
 await page.evaluate(()=>{const s=clan.sim().state,m=clan.api.map;console.log(1);});
 const goal=await page.evaluate(async()=>{const B=await import('/src/ui/map/blips.ts'),F=await import('/src/ui/map/facts.ts'),A=await import('/src/ui/map/act.ts'),s=clan.sim().state;const x={kind:'voiture',id:99991};const ok=A.goToSubject(s,x,{x:0,z:0});await new Promise(r=>setTimeout(r,900));return {ok,fiche:F.describe(s,x,{x:0,z:0}),but:F.goalOf(s,O.moi().pos),route:s.nav.route?.points.length,find:F.find(s,'voiture',O.moi().pos).map(f=>f.name+'|'+f.note)};});console.log(JSON.stringify(goal));
 await page.mouse.move(w*.35,h*.5);for(let i=0;i<3;i++){await page.mouse.wheel(0,-120);await wait(200);}await wait(1200);await shot(`c-mi-${w}`);
 for(let i=0;i<3;i++){await page.mouse.wheel(0,-120);await wait(200);}await wait(1200);await shot(`d-pres-${w}`);

 await page.keyboard.press('KeyM');await wait(500);await page.keyboard.press('KeyM');await wait(900);console.log(await page.evaluate(async()=>{const M=await import('/src/ui/map/index.ts');return 'COUT2 '+JSON.stringify(M.cost)}));await page.keyboard.press('KeyM');await wait(400);await page.keyboard.press('KeyP');await wait(900);
 await page.evaluate(async()=>{const N=await import('/src/ui/phone/nav.ts');N.open({id:'carte'});});
 await wait(1500);await shot(`t-tel-${w}`);
 console.log(await page.evaluate(async()=>{const M=await import('/src/ui/map/index.ts');const L=[];for(let i=0;i<60;i++){await new Promise(r=>requestAnimationFrame(r));L.push(M.cost.mini)}L.sort((a,b)=>a-b);return 'MINI mediane '+L[30].toFixed(2)+' max '+L[59].toFixed(2)}));

 console.log(await page.evaluate(async()=>{const m=clan.api.map,s=clan.sim().state,B=await import('/src/ui/map/blips.ts'),F=await import('/src/ui/map/facts.ts');
  const recel=m.services.filter(x=>x.kind==='receleur').map(x=>x.fenceId),houses=m.properties.filter(p=>['maison','villa'].includes(p.kind)).slice(-3);
  const L=B.blips(s),out=['RECEL '+recel.join()+' sur la carte '+L.filter(b=>recel.length&&m.services.some(x=>x.id===b.key&&x.kind==='receleur')).map(b=>b.label).join(),'BIENS '+m.properties.length+' affiches '+L.filter(b=>m.properties.some(p=>p.id===b.key)).length];
  for(const p of houses){const f=F.describe(s,{kind:'batiment',id:p.buildingId},p.door);const before=L.filter(b=>b.key===`maison${p.buildingId}/0/maison`||b.key==='maison'+p.buildingId).length;const old=s.estate.list[p.id].tenure;s.estate.list[p.id].tenure='achete';const M=B.blips(s),after=M.filter(b=>b.key===`maison${p.buildingId}/0/maison`||b.key==='maison'+p.buildingId).length;out.push([p.name,f.title,f.lines.join('/'),old,'losange',before,'->',after,M.find(b=>b.key===p.id)?.label,F.describe(s,{kind:'batiment',id:p.buildingId},p.door).owner].join(' | '))}
  return out.join('\n')}));
};