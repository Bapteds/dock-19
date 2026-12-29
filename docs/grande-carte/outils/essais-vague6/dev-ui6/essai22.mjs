// Copie figée de src servie sur un port à moi, profil jetable.
import { writeFileSync, readFileSync, cpSync, mkdirSync, existsSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
const ROOT='/Users/baptiste/Desktop/game-solo', S=import.meta.dirname, C=join(S,'copie');
rmSync(C,{recursive:true,force:true}); mkdirSync(C); for (const f of ['src','index.html','vite.config.ts','tsconfig.json','package.json']) cpSync(join(ROOT,f),join(C,f),{recursive:true}); for (const f of ['public','node_modules']) symlinkSync(join(ROOT,f),join(C,f));
{ const f=join(C,'src/core/traffic/taxi.ts'), x=readFileSync(f,'utf8'); globalThis.DOUBLURE=x.includes('à venir'); if(DOUBLURE) writeFileSync(f,`
import { spawnVehicle } from './index';
import { distance, vehicleById } from '../query';
let st: any=null; let to: any=null; let born=0;
export type TaxiStage='vient'|'attend'|'roule'|'arrive';
export function callTaxi(ctx: any, at: any){ const c=spawnVehicle(ctx,{model:'taxi',pos:{x:at.x+3,z:at.z+1},heading:0,role:'trafic',mode:'gare'} as any); if(!c) return null; st='vient'; born=ctx.state.time.now; return c.id; }
export function hailTaxi(){ return false; }
export function freeTaxiNear(){ return null; }
export function taxiStage(s: any,id: any){ const c=vehicleById(s,id); if(!c) return null; if(st==='vient'&&s.time.now-born>2) st='attend'; if(st==='roule'){ const d=distance(c.pos,to),k=Math.min(1,.3/Math.max(.3,d)); c.pos={x:c.pos.x+(to.x-c.pos.x)*k,z:c.pos.z+(to.z-c.pos.z)*k}; for(const u of s.mission.units) if(u.vehicleId===id) u.pos={...c.pos}; if(d<2) st='arrive'; } return st; }
export function rideTaxi(ctx: any,id: any,ids: any,t: any){ const c: any=vehicleById(ctx.state,id); ids.forEach((u: any,k: number)=>{ const m=ctx.state.mission.units.find((x: any)=>x.id===u); m.vehicleId=id; c.seats[k+1]=u; }); st='roule'; to={...t}; return true; }
export function endTaxi(ctx: any,id: any){ const c: any=vehicleById(ctx.state,id); for(const u of ctx.state.mission.units) if(u.vehicleId===id){ u.vehicleId=null; u.pos={x:c.pos.x+2,z:c.pos.z}; } c.seats=c.seats.map(()=>null); }
`); console.log('taxi',DOUBLURE?'DOUBLURE':'vrai code'); const h=join(C,'src/ui/index.tsx'), y=readFileSync(h,'utf8'), a="const { state } = frame;\n"; if(y.split(a).length!==2) console.log('crochet NON posé'); writeFileSync(h,y.replace(a,"(frame.events as any).push(...((window as any).extra??=[]).splice(0));\n      "+a)); }
{ const f=join(C,'src/ui/map/blips.ts'), x=readFileSync(f,'utf8'); if(!/engrenage/.test(x)){ console.log('blips : noms ajoutés dans la copie'); writeFileSync(f,x.replace("chapeau: 'chapeau' };","chapeau: 'chapeau', engrenage: 'engrenage', losange: 'losange', anneau: 'anneau' };")); } else console.log('blips : vrai'); }
const { chromium } = createRequire(ROOT+'/package.json')('playwright-core'); const { createServer } = await import(pathToFileURL(ROOT+'/node_modules/vite/dist/node/index.js'));
const server=await createServer({root:C,cacheDir:join(S,'vite'),server:{port:5258,strictPort:true,hmr:false,watch:null,fs:{strict:false}},logLevel:'error'}); await server.listen(); const url=server.resolvedUrls.local[0];
const only=process.argv[2]?.split(','); let bad=0; const ok=(g,t,m='')=>{ if(!g)bad++; console.log(g?'ok   ':'ECHEC',t,m); };
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist','--use-angle=metal','--mute-audio']}); const page=await (await browser.newContext({viewport:{width:1440,height:900}})).newPage(), faults=[];
page.on('pageerror',e=>faults.push('page '+e.message)); page.on('console',m=>{ if(m.type()==='error')faults.push(m.text().slice(0,300)); });
const wait=ms=>page.waitForTimeout(ms), shot=n=>page.screenshot({path:join(S,n+'.png')}), txt=s=>page.evaluate(s=>[...document.querySelectorAll(s)].map(e=>e.innerText.replace(/\s+/g,' ')).join(' | '),s), tap=async c=>{await page.keyboard.down(c);await wait(60);await page.keyboard.up(c);await wait(120);};

const vus=new Set(), lis=async t=>{ for(const x of (await txt('.annonce, .message')).split(' | ')) if(x&&!vus.has(x)){vus.add(x); console.log('  MESSAGE',t,':',x);} };
const pause=async(ms,t='')=>{ for(let k=0;k<ms;k+=200){ await wait(200); await lis(t);} };
try {
 await page.addInitScript(()=>localStorage.setItem('clan.reglages','{"masterVolume":0}')); await page.goto(url,{timeout:120000,waitUntil:'commit'}); await page.waitForSelector('html[data-ready="1"]',{state:'attached',timeout:180000}); await wait(500);
 await page.evaluate(async()=>{ await clan.api.newGame(); const s=clan.api.getState(); s.phone.nextIncidentAt=Infinity; clan.api.dispatch({type:'enter_city',streetId:clan.api.map.hideout.streetId,followerIds:[]}); }); await wait(1500);
 await page.evaluate(async()=>{ window.W=await import('/src/core/world/index.ts'); window.P=await import('/src/core/property/index.ts'); window.D=await import('/src/core/property/dealers.ts'); window.CK=await import('/src/core/city/clock.ts'); const sim=await import('/src/core/sim.ts'); window.chk=c=>sim.checkCommand(S(),c); window.M=clan.api.map; window.S=()=>clan.api.getState(); window.me=()=>S().mission.units.find(u=>u.manId===-1);
   window.pose=(p)=>{const u=me();u.pos={...p};u.prevPos={...p};u.path=[];u.order=null;}; window.heure=h=>{let k=0; while(Math.abs(CK.clockOf(S().time.now).hour-h)>.06&&k++<30000)S().time.now+=.5; return CK.clockOf(S().time.now).hour.toFixed(2);}; clan.api.dispatch({type:'set_paused',paused:false});
   const d=clan.api.dispatch.bind(clan.api); window.envois=[]; clan.api.dispatch=c=>{ if(!['player_intent','drive'].includes(c.type)) envois.push(JSON.stringify(c)+' => '+chk(c)); return d(c); }; });
 const envois=async()=>{ const l=await page.evaluate(()=>envois.splice(0)); for(const x of l) console.log('  COMMANDE',x); };
 console.log('heure',await page.evaluate(()=>heure(12)),'lieux',await page.evaluate(()=>JSON.stringify(M.venues?.map(v=>[v.id,v.indoor,v.outside.length]))),'argent',await page.evaluate(()=>JSON.stringify([S().resources.money,S().finance])));
 console.log('bâtiments',await page.evaluate(()=>['zone_auto_lilas','corniche_salon_auto','fonderies_casse_bureau','zone_bloc_commerce_1'].map(i=>i+' '+!!M.buildings.find(b=>b.id===i)+' '+!!M.towers.find(t=>t.id===i&&t.venue)).join(' ; ')));
 for (let k=0;k<6&&await page.evaluate(()=>me().weapon.id)!=='poings';k++) { await tap('Digit4'); await wait(500); } console.log('arme',await page.evaluate(()=>me().weapon.id));
 // PRIMO

 const va=async(id,use,h)=>{ await page.evaluate(([id,h])=>{ if(h!=null)heure(h); if(S().homes.sheet){const p=W.sheetOf(S(),M).plan; pose(p.exit.at);} },[id,h]); await pause(500); if(await page.evaluate(()=>!!S().homes.sheet)) { for(let k=0;k<4&&!/^\S* ?E Sortir|E Sortir/.test(await txt('.pres'));k++) await tap('KeyT'); await tap('KeyE'); await pause(700); }
   await page.evaluate(id=>pose(M.towers.find(t=>t.id===id).door),id); await pause(800); console.log('== porte',id,'|',await txt('.pres')); for(let k=0;k<4&&!/E Entrer/.test(await txt('.pres'));k++) await tap('KeyT'); await tap('KeyE'); await pause(900); console.log('   dedans',await page.evaluate(()=>S().homes.sheet?.towerId),await page.evaluate(()=>JSON.stringify(W.sheetOf(S(),M)?.plan.venue?.counters.map(c=>c.id+':'+c.use)))); };
 const au=async use=>{ const r=await page.evaluate(u=>{const c=W.sheetOf(S(),M)?.plan.venue?.counters.find(c=>c.use===u); if(!c)return false; pose(c.pos); return true;},use); await pause(1100); for(let k=0;k<5&&!new RegExp('E '+NOMS[use]).test(await txt('.pres'));k++){ await tap('KeyT'); await wait(200); } console.log('   ',use,r,'|',await txt('.pres')); };
 const NOMS={manger:'Manger',danser:'Danser',entrainer:"S'entraîner",laver:'Se laver',soigner:'Soigner',chambre:'Prendre une chambre',blanchir:'Blanchir'};
 await page.evaluate(()=>{ S().resources.money+=20000; });
 const ev=e=>page.evaluate(e=>{(window.extra??=[]).push(e);},e);
 await page.evaluate(async()=>{ await clan.api.newGame(); const s=clan.api.getState(); s.phone.nextIncidentAt=Infinity; clan.api.dispatch({type:'enter_city',streetId:clan.api.map.hideout.streetId,followerIds:[]}); }); await wait(1500); await page.evaluate(()=>{clan.api.dispatch({type:'set_paused',paused:false}); heure(12);}); await pause(1500); vus.clear(); await page.evaluate(()=>{ S().nav.allKnown=true; S().resources.money=500; });
 const etat=()=>page.evaluate(()=>{const t=S().nav.taxi,v=t&&S().traffic.vehicles.find(v=>v.id===t.vehicleId),u=me(); return JSON.stringify(t&&[t.stage,t.price,t.skipping,v&&[Math.round(v.pos.x),Math.round(v.pos.z),+v.speed.toFixed(1)],v&&Math.round(Math.hypot(v.pos.x-u.pos.x,v.pos.z-u.pos.z)),u.vehicleId]);});
 const course=async(nom,choix)=>{ console.log('== '+nom); await page.evaluate(()=>clan.api.dispatch({type:'phone_call',contactId:'metier:taxi'})); for(let k=0;k<40&&!await page.evaluate(()=>S().phone.call?.stage==='parle'&&S().phone.call.choices.length>0);k++) await pause(300,'appel'); await page.evaluate(()=>clan.api.dispatch({type:'phone_choice',choiceId:'taxi'})); await pause(1500,'appel'); console.log('   demandé',await etat());
  for(let k=0;k<200&&!/attend/.test(await etat());k++) await pause(500,'vient'); console.log('   garé',await etat()); await pause(500,'garé'); if(await page.$('.tel:not(.range)')) await tap('KeyP');
  await page.evaluate(()=>{const v=S().traffic.vehicles.find(v=>v.id===S().nav.taxi.vehicleId); pose({x:v.pos.x+2.4*Math.cos(v.heading),z:v.pos.z-2.4*Math.sin(v.heading)});}); await pause(900,'devant'); console.log('   devant',await txt('.pres')); if(!await page.$('.petite-fiche.taxi')){ for(let k=0;k<5&&!/E Donner/.test(await txt('.pres'));k++){await tap('KeyT');await wait(200);} await tap('KeyE'); await wait(300);} console.log('   fiche',await txt('.petite-fiche')); ok(!!await page.$('.petite-fiche.taxi'),nom+' : fiche'); await choix(); };

 // La maison des Lilas, puis un immeuble et un lieu.
 for (let k=0;k<6&&await page.evaluate(()=>me().weapon.id)!=='poings';k++) { await tap('Digit4'); await wait(500); }
 const titre=()=>page.evaluate(()=>[document.querySelector('.etage-ici')?.innerText,document.body.innerText.match(/(^|\n)Hall(\n|$)/)?1:0].join(' / '));

 console.log('chez soi',await page.evaluate(async()=>{ const g=await import('/src/ui/guest.ts'), out=[]; const all=[...W.streetHomesOf(M),...W.flatsOf(M)]; for(const p of M.properties){ const e=S().estate.list[p.id]; e.tenure='proprietaire'; } const mine=all.filter(h=>W.homeFacts(S(),h.id)?.owned), other=all.find(h=>!W.homeFacts(S(),h.id)?.owned); const t=(h,by)=>g.isBurglar({...S(),homes:{...S().homes,active:{homeId:h.id,enteredBy:by}}}); const shop=W.venueShops(M)[0]; const r=[mine.length,mine[0]&&t(mine[0],'cle'),mine[0]&&t(mine[0],'fenetre'),'autre',t(other,'crochetage'),'boutique ouverte',t(shop,'cle'),'forcée',t(shop,'force')]; for(const p of M.properties) S().estate.list[p.id].tenure='aucune'; return JSON.stringify(r); }));
 const APPS=['contacts','messages','appels','carte','equipe','banque','photo','marche','annonces','garage','actus','radio','contrats','agenda','reglages'];
 // Espaces insécables : ce qui reste coupable, et ce qui déborde à cause d'elles.
 await page.evaluate(async()=>{ window.ST=(await import('/src/ui/store.ts')).store; window.mesure=()=>{ const root=document.body, w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT), nodes=[]; for(let n;(n=w.nextNode());) if(n.parentElement?.closest('style,script')==null&&n.data.trim()) nodes.push(n);
   const loose=nodes.filter(n=>/ [:;!?%$»]|« /.test(n.data)).map(n=>n.data.slice(0,60)), avec=nodes.filter(n=>/\u00a0[:;!?%$»]|«\u00a0/.test(n.data));
   const over=()=>{ const o=new Map(); for(const n of avec) for(let e=n.parentElement,d=0;e&&e!==root&&d<6;e=e.parentElement,d++){ const st=getComputedStyle(e); if(st.display==='inline')continue; const x=e.scrollWidth-e.clientWidth, h=Math.round(e.getBoundingClientRect().height); o.set(e,[x,h]); } return o; };
   const a=over(), old=avec.map(n=>n.data); avec.forEach(n=>{n.data=n.data.replace(/\u00a0(?=[:;!?%$»])/g,' ').replace(/«\u00a0/g,'« ');}); const b=over(); avec.forEach((n,i)=>{n.data=old[i];});
   const pire=[],haut=[]; for(const [e,[x,h]] of a){ const q=b.get(e); if(x>1&&x>q[0]) pire.push([e.className||e.tagName,x,q[0],e.innerText.slice(0,60)]); else if(h>q[1]+2) haut.push([e.className||e.tagName,h,q[1],e.innerText.replace(/\s+/g,' ').slice(0,70)]); }
   return {textes:avec.length,loose:[...new Set(loose)],pire,haut:haut.slice(0,4)}; }; });
 const relev=async n=>{ const m=await page.evaluate(()=>mesure()); console.log('TYPO',n,JSON.stringify(m)); ok(!m.loose.length&&!m.pire.length,'typo '+n); };
 for (const [w,h] of [[1440,900],[1180,720]]) { await page.setViewportSize({width:w,height:h}); await page.evaluate(async()=>{ await clan.api.newGame(); }); await wait(2500); await page.evaluate(()=>{ S().resources.money=9000; S().phone.nextIncidentAt=Infinity; });
  await page.evaluate(()=>ST.set({panel:null}));
  const lance=await page.evaluate(()=>{ for(const id of M.streetIds){ const c={type:'start_mission',kind:'prise',streetId:id,manIds:S().men.map(m=>m.id)}; if(!chk(c)){ clan.api.dispatch(c); return id; } } return M.streetIds.slice(0,3).map(id=>chk({type:'start_mission',kind:'prise',streetId:id,manIds:S().men.map(m=>m.id)})); }); await wait(3500); console.log('prise',lance);
  await page.evaluate(()=>{ const m=S().mission; m.memo=new Proxy(m.memo,{get:(t,k)=>k==='chef'?'Gros Marcel':k==='dispute'?undefined:t[k]}); }); await wait(2500); await relev(w+' prise'); console.log('Marcel',await page.evaluate(()=>[...document.querySelectorAll('*')].filter(e=>!e.children.length&&/Gros Marcel/.test(e.textContent)).map(e=>{const r=document.createRange(),t=e.firstChild; const at=t.data.indexOf('rue')+2; r.setStart(t,at); r.setEnd(t,at+1); const y1=r.getBoundingClientRect().top; const c=t.data.indexOf(':'); r.setStart(t,c); r.setEnd(t,c+1); return e.className+'/'+e.tagName+' même ligne '+(Math.abs(y1-r.getBoundingClientRect().top)<2);}).join(' ; '))); await shot('r-marcel-'+w);
  await page.evaluate(async()=>{ await clan.api.newGame(); clan.api.dispatch({type:'enter_city',streetId:M.hideout.streetId,followerIds:[]}); }); await wait(1500); await page.evaluate(()=>{ S().nav.allKnown=true; clan.api.dispatch({type:'set_paused',paused:false}); }); await wait(2000); await tap('KeyP'); await wait(1200);
  await page.evaluate(async()=>{ window.NV=await import('/src/ui/phone/nav.ts'); }); await relev(w+' tel accueil'); for(const id of APPS){ await page.evaluate(id=>NV.open({id}),id).catch(e=>console.log(id,e.message.slice(0,90))); await wait(500); await relev(w+' tel '+id); } 
 }
 console.log('fautes',[...new Set(faults)].slice(0,6));
} catch(e){bad++;console.error(e);await shot('echec').catch(()=>{});}
await browser.close(); await server.close(); console.log(bad?bad+' ECHECS':'TOUT PASSE'); process.exit(bad?1:0);
