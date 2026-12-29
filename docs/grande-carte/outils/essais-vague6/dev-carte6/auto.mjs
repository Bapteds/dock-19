export default async ({page,shot,wait})=>{
 const j=async f=>console.log(JSON.stringify(await page.evaluate(f)));
 await j(()=>{O.heure(13);O.immortels=true;const s=clan.sim().state,m=clan.api.map;s.phone.nextIncidentAt=Infinity;s.nav.allKnown=true;s.nav.districts=m.districts.map(d=>d.id);
  const h=m.hideout.entrance,cars=m.objects.filter(o=>/^voiture_[abc]$/.test(o.asset)).map(o=>({id:o.id,x:o.rect.cx+o.rect.w/2,z:o.rect.cz+o.rect.d/2,d:Math.hypot(o.rect.cx-h.cx,o.rect.cz-h.cz)})).filter(o=>o.d>40&&o.d<200).sort((a,b)=>a.d-b.d);window.car=cars[0];O.place(car.x+3,car.z+3);O.avance(1);
  clan.api.dispatch({type:'order',unitIds:[O.moi().id],order:{type:'monter',vehicle:car.id}});let n=0;while(O.moi().vehicleId===null&&n++<40)O.avance(1);
  return {car,n,v:O.moi().vehicleId,men:s.men.map(x=>x.name),contacts:s.phone.contacts.map(c=>[c.id,c.kind,c.hasNumber]).slice(0,12)};});
 await wait(500);
 await j(async()=>{const B=await import('/src/ui/map/blips.ts');const s=clan.sim().state;return {auVolant:s.traffic.lastCar??null,icone:!!B.parkedCar(s)};});
 await j(()=>{const s=clan.sim().state;clan.api.dispatch({type:'order',unitIds:[O.moi().id],order:{type:'descendre'}});let n=0;while(O.moi().vehicleId!==null&&n++<20)O.avance(1);const v=s.traffic.vehicles.find(v=>v.id===s.traffic.lastCar?.vehicleId);return {last:s.traffic.lastCar,v:v&&[v.model,v.role,v.mode,v.stolen,v.pos]};});
 await j(()=>{const s=clan.sim().state,v=s.traffic.vehicles.find(v=>v.id===s.traffic.lastCar.vehicleId);const e=clan.api.map.entrances.map(e=>e.pos).filter(p=>{const d=Math.hypot(p.x-v.pos.x,p.z-v.pos.z);return d>60&&d<90})[0];O.place(e.x,e.z);O.avance(3);return {encore:s.traffic.lastCar,moi:O.moi().pos};});
 await wait(1500);await page.keyboard.press('KeyM');await wait(1500);
 const p=await page.evaluate(async()=>{const N=await import('/src/core/nav/index.ts'),s=clan.sim().state,v=s.traffic.vehicles.find(v=>v.id===s.traffic.lastCar.vehicleId);return {v:{...v.pos}}});
 // Le nom dans la recherche mène à la fiche.
 await page.keyboard.press('KeyF');await page.keyboard.type('ta voiture');await wait(300);await page.keyboard.press('Enter');await wait(1200);await shot('fiche');
 const txt=()=>page.evaluate(()=>[...document.querySelectorAll('.fiche-carte')].map(e=>e.innerText.replace(/\n/g,' / ')+' || '+[...e.querySelectorAll('button')].map(b=>b.innerText+(b.disabled||b.getAttribute('aria-disabled')==='true'?'(non)':'')).join(';')).join());
 console.log('FICHE',await txt());
 await page.getByRole('button',{name:'Y aller',exact:true}).click();await wait(900);
 await j(()=>{const s=clan.sim().state;return {cible:s.nav.target,points:s.nav.route?.points.length,mode:s.nav.route?.mode};});
 await page.keyboard.press('KeyF');await page.keyboard.type('ta voiture');await wait(300);await page.keyboard.press('Enter');await wait(1200);await shot('voiture-garee');
 console.log('FICHE2',await txt());
 const b=page.getByRole('button',{name:/Fais-la-moi amener/});console.log('bouton',await b.count());
 if(await b.count())await b.click({force:true});await wait(700);
 await j(()=>({trips:clan.sim().state.phone.trips}));
 await page.keyboard.press('KeyM');await wait(500);
 await j(()=>{const s=clan.sim().state,L=[];for(let i=0;i<12;i++){O.avance(10);const v=s.traffic.vehicles.find(v=>v.id===s.traffic.lastCar?.vehicleId),u=O.moi();L.push(v?[Math.round(Math.hypot(v.pos.x-u.pos.x,v.pos.z-u.pos.z)),v.seats.filter(x=>x!==null).length]:null);}return L;});
 console.log(await page.evaluate(async()=>{const m=clan.api.map,s=clan.sim().state,B=await import('/src/ui/map/blips.ts'),F=await import('/src/ui/map/facts.ts'),L=B.blips(s);
  return ['RECEL '+L.filter(b=>m.services.some(x=>x.id===b.key&&x.kind==='receleur')).map(b=>b.label+' '+b.icon).join(', '),'BIENS '+m.properties.length+' affiches '+L.filter(b=>m.properties.some(p=>p.id===b.key)).length+' '+m.properties.slice(35).map(p=>p.name+' : '+F.describe(s,{kind:'batiment',id:p.buildingId},p.door).title+' / '+F.describe(s,{kind:'batiment',id:p.buildingId},p.door).lines.join(',')).join(' | '),
  'ACHAT '+m.properties.slice(35).map(p=>{const n=x=>x.filter(b=>b.key.startsWith('maison'+p.buildingId)).length,a=n(B.blips(s));s.estate.list[p.id].tenure='achete';const M=B.blips(s);return p.name+' losange '+a+'->'+n(M)+' '+M.find(b=>b.key===p.id)?.label}).join(' | '),
  'VOIES '+m.streetIds.filter(id=>!m.ways.some(w=>w.streetId===id)).join()].join('\n')}));
};
