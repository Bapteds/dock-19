
export default async ({page,shot,wait})=>{
 const vit=async(n)=>console.log(n,await page.evaluate(async()=>{let k=0,pire=0,a=performance.now();const fin=a+1500;await new Promise(r=>{const f=(t)=>{k++;const b=performance.now();pire=Math.max(pire,b-a);a=b;b<fin?requestAnimationFrame(f):r();};requestAnimationFrame(f);});const P=await import('/src/ui/map/plan.ts'),i=P.insideOf(clan.sim().state,O.moi().pos),me=O.moi().pos;return JSON.stringify({images:k,pire:Math.round(pire),dans:i&&[i.name,i.buildingId],etage:me.level??null,titre:document.querySelector('.mini, .minicarte, [class*=mini]')?.innerText?.slice(0,60)});}));
 const va=(i,vieille)=>page.evaluate(async([i,v])=>{const W=await import('/src/core/world/index.ts');O.heure(3);O.immortels=true;const s=clan.sim().state,m=clan.api.map;s.phone.nextIncidentAt=Infinity;const h=v?m.homes[i]:W.streetHomesOf(m).find(h=>h.id==='lilas_maison_1/0/maison'),u=O.moi();u.pos={...h.doorOutside};u.prevPos={...u.pos};u.path=[];O.avance(1);window.H=h;return h.id;},[i,vieille]);
 const entre=()=>page.evaluate(()=>{const s=clan.sim().state;clan.sim().dispatch({type:'enter_home',homeId:H.id,way:'force'});O.avance(9);return s.homes.active?.enteredBy+' '+O.moi().pos.level;});
 const carte=async(n)=>{await page.keyboard.press('KeyM');await wait(900);for(let i=0;i<4;i++){await page.mouse.move(720,450);await page.mouse.wheel(0,-240);await wait(150);}await vit('  grande carte');if(n)await shot(n);await page.keyboard.press('KeyM');await wait(400);};
 console.log('ancienne',await va(0,true));await wait(700);await vit(' devant');console.log(await entre());await wait(500);await vit(' dedans');
 console.log('sort',await page.evaluate(()=>{const u=O.moi();u.pos={...H.doorOutside};u.prevPos={...u.pos};O.avance(1);return 1;}));await vit(' ressorti');
 console.log('neuve',await va(0,false));await wait(900);await vit(' devant');await shot('devant1');await carte('devant1-carte');
 console.log(await entre());await wait(900);await vit(' dedans');await shot('dedans1');await carte('dedans1-carte');
 // Le même instant sans étage : la fiche de repli, celle de la ligne signalée.
 console.log('repli',await page.evaluate(async()=>{const P=await import('/src/ui/map/plan.ts'),s=clan.sim().state,{level,...p}=O.moi().pos,i=P.insideOf(s,p);return JSON.stringify(i&&[i.name,i.buildingId,i.layout.rooms.length]);}));
 console.log('sort',await page.evaluate(()=>{const s=clan.sim().state,h=H;clan.sim().dispatch({type:'take_floor',towerId:'lilas_maison_1',floor:null,by:'porte'});O.avance(4);return JSON.stringify([O.moi().pos,s.homes.active?.homeId]);}));await wait(500);await vit(' ressorti');await carte();
};
