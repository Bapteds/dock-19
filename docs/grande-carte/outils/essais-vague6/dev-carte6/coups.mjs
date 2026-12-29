export default async ({page,shot,wait})=>{
 const j=async f=>console.log(JSON.stringify(await page.evaluate(f)));
 const etat=()=>page.evaluate(async()=>{const B=await import('/src/ui/map/blips.ts'),F=await import('/src/ui/map/facts.ts'),s=clan.sim().state,m=clan.api.map;return m.sites.map(x=>{const b=B.blips(s).find(b=>b.key==='coup'+x.buildingId);if(!b)return x.id+' : rien';const f=F.describe(s,b.subject,b.pos);return [x.id,b.label,b.hollow?'creux':'plein',f.title,f.also,f.owner,f.lines.join(' / '),f.actions.join()].join(' | ')}).join('\n')});
 await j(()=>{O.heure(13);O.immortels=true;const s=clan.sim().state,m=clan.api.map;s.phone.nextIncidentAt=Infinity;s.nav.allKnown=true;s.nav.districts=m.districts.map(d=>d.id);return s.unlocks.filter(u=>m.sites.some(x=>x.id===u))});
 console.log('FERME\n'+await etat());
 await page.evaluate(()=>{const s=clan.sim().state;for(const x of clan.api.map.sites)if(!s.unlocks.includes(x.id))s.unlocks.push(x.id);});
 console.log('13H\n'+await etat());
 await page.evaluate(()=>{O.heure(23);O.avance(1);});
 console.log('23H\n'+await etat());
 for(const id of ['train_fret','coffre_banque','vente_encheres']){
  console.log(id,JSON.stringify(await page.evaluate(async id=>{const B=await import('/src/ui/map/blips.ts'),F=await import('/src/ui/map/facts.ts'),A=await import('/src/ui/map/act.ts'),s=clan.sim().state,m=clan.api.map,x=m.sites.find(o=>o.id===id),b=B.blips(s).find(b=>b.key==='coup'+x.buildingId);const ok=A.goToSubject(s,b.subject,b.pos);await new Promise(r=>setTimeout(r,900));const r=s.nav.route,e=r?.points.at(-1),g=F.goalOf(s,O.moi().pos);return {ok,nom:g?.name,m:Math.round(g?.left??0),points:r?.points.length,ecart:e&&Math.hypot(e.x-b.pos.x,e.z-b.pos.z).toFixed(1)}},id)));}
 // Sur le quai : ni plan de pièce, ni erreur.
 console.log(await page.evaluate(async()=>{const B=await import('/src/ui/map/blips.ts'),A=await import('/src/ui/map/act.ts'),P=await import('/src/ui/map/plan.ts'),s=clan.sim().state,x=clan.api.map.sites.find(o=>o.id==='train_fret');const e=clan.api.map.entrances.map(e=>e.pos).map(p=>({...p,d:Math.hypot(p.x-x.interior.cx-25,p.z-x.interior.cz-9)})).filter(p=>p.d>45).sort((a,b)=>a.d-b.d)[0];O.place(e.x,e.z);O.avance(1);A.goToSubject(s,{kind:'coup',id:'train_fret'},{x:0,z:0});
  return 'QUAI plan '+JSON.stringify(P.insideOf(s,{x:x.interior.cx+25,z:x.interior.cz+9}))}));
 await wait(1500);await page.keyboard.press('KeyM');await wait(1400);
 await page.keyboard.press('KeyF');await page.keyboard.type('train');await wait(400);await page.keyboard.press('Enter');await wait(1300);await shot('train');
 await page.keyboard.press('Escape');await page.keyboard.press('KeyM');await wait(700);await shot('rue');
};
