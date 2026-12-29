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
 await wait(900);await page.keyboard.press('KeyM');await wait(1200);
 for(let i=0;i<4;i++){await page.mouse.move(720,450);await page.mouse.wheel(0,-240);await wait(250);}
 await wait(900);await shot('maisons');await page.keyboard.press('KeyM');await wait(500);
 console.log(await page.evaluate(async()=>{const s=clan.sim().state,h=HS[HS.length-1];clan.sim().dispatch({type:'enter_home',homeId:h.id,way:'porte'});O.avance(.5);s.homes.active&&(s.homes.active.lock=null);const P=await import('/src/ui/map/plan.ts');
  // Entrée forcée : la porte est posée ouverte, puis il passe le seuil.
  const W=await import('/src/core/world/index.ts');const a=s.homes.active;return JSON.stringify({a:a&&{homeId:a.homeId,enteredBy:a.enteredBy,task:a.task},sheet:s.homes.sheet,pos:O.moi().pos}).slice(0,600);}));
};
