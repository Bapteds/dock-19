export default async ({page,shot,wait})=>{
 await page.evaluate(()=>{O.heure(13);O.immortels=true;const s=clan.sim().state,m=clan.api.map;s.phone.nextIncidentAt=Infinity;s.nav.districts.push('terrasses');const z=m.streets.terrasses_prise_cytises.captureZone,u=O.moi();const e=m.entrances.map(e=>e.pos).sort((a,b)=>Math.hypot(a.x-z.cx,a.z-z.cz)-Math.hypot(b.x-z.cx,b.z-z.cz))[3];u.pos={...e};u.prevPos={...e};u.path=[];O.avance(1);});
 await wait(900);await page.keyboard.press('KeyM');await wait(1200);
 for(let i=0;i<3;i++){await page.mouse.move(580,450);await page.mouse.wheel(0,240);await wait(250);}
 await wait(700);
 const at=await page.evaluate(async()=>{const B=await import('/src/ui/map/big.tsx');const F=await import('/src/ui/map/facts.ts');const s=clan.sim().state,m=clan.api.map;
  for(const id of ['terrasses_prise_stade','terrasses_prise_genets','terrasses_prise_cytises']){const w=m.ways.find(w=>w.streetId===id),z=m.streets[id].captureZone;const f=F.describe(s,{kind:'voie',id:w?.id},{x:z.cx+z.w/2,z:z.cz+z.d/2});console.log('FICHE',f.title,'|',f.owner,'|',f.lines.join(' / '),'|',f.actions.join());window.L=(window.L??[]).concat([[f.title,f.owner,...f.lines,...f.actions].join(' | ')]);}
  return L;});
 console.log(at.join('\n'));
 await page.mouse.click(299,548);await wait(600);await shot('fiche');
};
