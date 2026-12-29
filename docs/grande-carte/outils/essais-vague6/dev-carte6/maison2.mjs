export default async ({page,shot,wait})=>{
 const r=await page.evaluate(async()=>{O.heure(13);O.immortels=true;const W=await import('/src/core/world/index.ts'),N=await import('/src/core/nav/index.ts'),B=await import('/src/ui/map/blips.ts'),F=await import('/src/ui/map/facts.ts');const s=clan.sim().state,m=clan.api.map;s.phone.nextIncidentAt=Infinity;
  const hs=W.streetHomesOf(m).filter(h=>h.id.includes('/')),out=[];window.HS=hs;
  const marks=()=>B.collect?null:null;
  out.push('avant : connues '+hs.map(h=>N.isPlaceKnown(s,h.id.split('/')[0])).join());
  for(const h of hs){const u=O.moi();u.pos={...h.doorOutside};u.prevPos={...u.pos};u.path=[];O.avance(.6);}
  out.push('après : connues '+hs.map(h=>N.isPlaceKnown(s,h.id.split('/')[0])).join());
  const id=hs[0].id.split('/')[0],f=F.describe(s,{kind:'batiment',id},hs[0].doorOutside);out.push([f.title,f.owner,f.also,...f.lines,...f.actions,JSON.stringify(f.team)].join(' | '));
  out.push('fonctions '+Object.keys(B).join());
  return out.join('\n');});
 console.log(r);
 console.log(await page.evaluate(async()=>{const B=await import('/src/ui/map/blips.ts');const s=clan.sim().state;let l;try{l=B.blips(s,1)}catch(e){return String(e)}l=Array.isArray(l)?l:[...(l?.values?.()??[])].flat();return JSON.stringify(l.filter(b=>/^(maison|tour)/.test(b.key)).map(b=>[b.key,b.shape,b.level,b.label,b.subject?.id])).slice(0,1400);}));
 console.log(await page.evaluate(async()=>{const s=clan.sim().state,h=HS[HS.length-1];O.heure(3);const u=O.moi();u.pos={...h.doorOutside};u.prevPos={...u.pos};O.avance(.3);clan.sim().dispatch({type:'enter_home',homeId:h.id,way:'force'});O.avance(9);const a=s.homes.active;return JSON.stringify({homeId:a?.homeId,enteredBy:a?.enteredBy,sheet:s.homes.sheet,pos:O.moi().pos,rooms:s.nav.rooms}).slice(0,500);}));
 await wait(1200);await shot('dedans');
 console.log(await page.evaluate(async()=>{const P=await import('/src/ui/map/plan.ts');const s=clan.sim().state,i=P.insideOf(s,O.moi().pos);return i?JSON.stringify([i.name,i.buildingId,i.exits,i.layout?.rooms.map(r=>r.name),i.ways]):'null';}));
};
