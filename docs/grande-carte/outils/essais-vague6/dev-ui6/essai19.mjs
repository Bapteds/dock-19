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
 await page.evaluate(()=>{ window.depart={...me().pos}; });
 for (const id of ['lilas_maison_1','terrasses_grande_galerie',null]) { await page.evaluate(id=>{ const t=id?M.towers.find(t=>t.id===id):M.towers.find(t=>!t.house&&!t.venue), p=W.sheetLayout(t,0); S().homes.sheet={towerId:t.id,floor:0,revision:0}; pose({...p.exit.at,level:10}); },id).catch(e=>console.log('pose',e.message.slice(0,200)));
  await pause(1500); console.log('dedans',id,'|',await titre(),'| pres',await txt('.pres'),'| sheet',await page.evaluate(()=>S().homes.sheet?.towerId)); if(id==='lilas_maison_1'){ await shot('n-maison'); ok(/^Maison/.test(await titre())&&/ 0$/.test(await titre()),'Maison, jamais Hall'); } }
 await page.evaluate(()=>{ S().homes.sheet=null; pose(depart); }); await pause(1500);
 // La course, puis « Descendre » dans une rue de gang.
 await course('gang',async()=>{ for(let k=0;k<5;k++) await tap('ArrowDown'); await tap('KeyE'); for(let k=0;k<60&&!/roule/.test(await etat());k++) await pause(200,'départ'); await pause(4000,'roule');
  const r=await page.evaluate(()=>{ const v=S().traffic.vehicles.find(v=>v.id===S().nav.taxi.vehicleId); const g=z=>Math.hypot((z.cx+z.w/2)-0,0); const Q=M.streetIds.map(id=>{const z=M.streets[id].captureZone; return [id,z];}); window.V=v; return JSON.stringify([v.pos,Q[0],W.cellCenter?1:0]); }); console.log(r);
  // Attend d'être vraiment dans une zone : on guette avec la règle du jeu elle-même.
  await page.evaluate(async()=>{ window.CU=await import('/src/core/nav/curb.ts'); for(const id of M.streetIds) S().streets[id].owner='gang'; });
  let vu=false; for(let k=0;k<300;k++){ vu=await page.evaluate(()=>{const t=S().nav.taxi; return !t?null:CU.isWatched(S(),M,S().traffic.vehicles.find(v=>v.id===t.vehicleId).pos,0);}); if(vu||vu===null)break; await pause(200,'roule'); }
  console.log('surveillé',vu,await etat()); await tap('KeyT'); await wait(150); const m=await txt('.message'); console.log('   aussitôt :',m,'| invite',await txt('.invite'),'| attend',await page.evaluate(()=>S().nav.memo.taxiQuitte)); await shot('n-taxi-plus-loin'); ok(/plus loin/.test(m),'dit aussitôt'); ok(/chez l/.test(m),'dit la raison');
  await envois(); const t0=await page.evaluate(()=>S().time.now); await wait(4500); if(await page.evaluate(()=>!!S().nav.taxi)){ await tap('KeyT'); await wait(100); console.log('   deuxième appui :',await txt('.message')); await envois(); }
  for(let k=0;k<200&&await page.evaluate(()=>!!S().nav.taxi);k++) await pause(300,'après'); console.log('descendu',await page.evaluate(()=>me().vehicleId),'après',await page.evaluate(t=>S().time.now-t,t0)); });
 for(let k=0;k<20;k++){ await wait(500); if(k%3===0) console.log('après descente',await page.evaluate(()=>{const u=me(),v=S().traffic.vehicles.find(v=>v.id===u.vehicleId); return JSON.stringify([u.vehicleId,v?.speed,v?.pos]);}),await txt('.pres')); }
 await page.evaluate(()=>{ for(const id of M.streetIds) S().streets[id].owner='joueur'; S().resources.money=500; pose(depart); }); await pause(1500);
 await course('calme',async()=>{ await tap('KeyE'); for(let k=0;k<60&&!/roule/.test(await etat());k++) await pause(200,'départ'); await pause(5000,'roule'); await tap('KeyT'); await wait(150); const m=await txt('.message'); console.log('   aussitôt :',m,await page.evaluate(()=>me().vehicleId)); ok(/se gare/.test(m),'calme : dit aussitôt'); let n=0; for(;n<80&&await page.evaluate(()=>me().vehicleId!==null);n++) await wait(250); console.log('à pied après',n/4,'s'); ok(n<80,'descendu'); });
 console.log('fautes',[...new Set(faults)].slice(0,6));
} catch(e){bad++;console.error(e);await shot('echec').catch(()=>{});}
await browser.close(); await server.close(); console.log(bad?bad+' ECHECS':'TOUT PASSE'); process.exit(bad?1:0);
