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
if(process.env.AVANT==='1'){ const x=readFileSync(join(C,'src/ui/index.tsx'),'utf8'); rmSync(join(C,'src/ui'),{recursive:true}); cpSync(join(S,'avant-ui'),join(C,'src/ui'),{recursive:true}); const h=join(C,'src/ui/index.tsx'), y=readFileSync(h,'utf8'), a='const { state } = frame;\n'; writeFileSync(h,y.replace(a,'(frame.events as any).push(...((window as any).extra??=[]).splice(0));\n      '+a)); }
{ const f=join(C,'src/ui/map/big.tsx'); let x=readFileSync(f,'utf8'); const a="'surveiller'); show(null); refresh(); }}>Faire surveiller</Button>}\n"; if(x.split(a).length!==2) throw new Error('big'); x=x.replace(a,a+"          {x.kind === 'voiture' && <BringCar s={s} vehicleId={x.id} then={close} />}\n").replace("import { Reputation } from '../reputation';","import { BringCar } from '../phone/bring';\nimport { Reputation } from '../reputation';"); writeFileSync(f,x); }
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




 await page.setViewportSize({width:1440,height:900});
 const telTxt=()=>txt('.tel');
 await page.evaluate(async()=>{ window.N=await import('/src/ui/phone/nav.ts'); });
 // 3 : un ami loin
 const pl=await page.evaluate(()=>{ const s=S(); s.phone.nextIncidentAt=Infinity; return JSON.stringify({unlocks:s.unlocks.length,contacts:s.phone.contacts.map(c=>[c.id,c.kind,c.hasNumber]).slice(0,30),friends:s.phone.friends.map(f=>f.id)}); }); console.log(pl);
 const r3=await page.evaluate(async()=>{ const F=await import('/src/core/phone/index.ts'); const N=await import('/src/ui/phone/nav.ts'); window.F=F; window.N=N; const s=S(); window.ID='ami:chauffeur'; F.addContact(s,{type:'ami',friendId:'chauffeur'},true); const c=F.contactById(s,ID); c.relation=80; s.phone.friends.push({id:'chauffeur',step:0,nextStepAt:1e9,favorAt:0,memo:{}});
   s.phone.trips.push({id:99001,contactId:ID,purpose:'chercher',mode:'voiture',manId:null,unitIds:[],carId:null,from:{x:0,z:0},to:{...me().pos},stage:'route',startedAt:s.time.now,arrivesAt:s.time.now+150,delay:0,delayCause:null,dealId:null,incidentId:null,memo:{ordreA:0,arretA:s.time.now,x:0,z:0,echecs:0,trajet:150,entreA:s.time.now+120}}); return 'posé '+CK.clockOf(s.time.now+150).hour.toFixed(2); });
 console.log('ami loin',r3);
 await page.evaluate(()=>clan.api.dispatch({type:'phone_out',out:true})); await wait(900); await page.evaluate(()=>N.goHome(true)); await wait(600); await shot('t-accueil'); console.log('accueil',await txt('.tel-avis')); ok(/arrive vers \d\d:\d\d/.test(await txt('.tel-avis')),'heure sur l\'accueil');
 await page.evaluate(()=>N.open({id:'fiche',contactId:ID})); await wait(500); const f3=await txt('.tel-fiche dl'); ok(/Encore loin, là vers \d\d:\d\d/.test(f3),'heure sur la fiche',f3); await shot('t-loin');
 await page.evaluate(()=>N.open({id:'contacts'})); await wait(500); ok(/Encore loin/.test(await telTxt()),'heure dans les contacts');
 await page.evaluate(()=>{ S().phone.trips=[]; });
 // 1 : la voiture laissée
 const car=await page.evaluate(async()=>{ const s=S(), u=me(), V=await import('/src/core/traffic/index.ts'), CX=await import('/src/core/sim.ts'); const ctx={...CX.createContext(s,0)}; let v=null; for(const st of Object.values(M.streets)){ for(const l of [st.center,st.captureZone&&{x:st.captureZone.cx,z:st.captureZone.cz}]) { if(!l||v) continue; const d=Math.hypot(l.x-u.pos.x,l.z-u.pos.z); if(d>60&&d<160) v=V.spawnVehicle(ctx,{model:'voiture_a',pos:{x:l.x,z:l.z},heading:0,role:'equipe',mode:'gare'}); } }
  if(!v){ for(let r=70;r<120&&!v;r+=6) for(let a=0;a<24&&!v;a++) { const p={x:u.pos.x+Math.cos(a/3.82)*r,z:u.pos.z+Math.sin(a/3.82)*r}; if(W.isWalkable(s,M,{cx:Math.floor(p.x),cz:Math.floor(p.z)})) v=V.spawnVehicle(ctx,{model:'voiture_a',pos:p,heading:0,role:'equipe',mode:'gare'}); } }
  if(!v) return null; s.traffic.lastCar={vehicleId:v.id,at:s.time.now}; return {id:v.id,d:Math.hypot(v.pos.x-u.pos.x,v.pos.z-u.pos.z),mode:v.mode,men:s.men.map(m=>m.name)}; }); console.log('voiture',JSON.stringify(car));
 await page.evaluate(()=>N.open({id:'garage'})); await wait(600); console.log('garage',await telTxt()); ok(/Fais-la-moi amener/.test(await telTxt()),'bouton au garage'); await shot('t-garage');
 await page.evaluate(()=>{ clan.api.dispatch({type:'phone_out',out:false}); }); await wait(600);
 const fiche=async()=>{ await page.evaluate(async id=>{ const {store}=await import('/src/ui/store.ts'); window.store=store; const v=S().traffic.vehicles.find(v=>v.id===id); if(!store.local.mapOpen){ const I=await import('/src/ui/input.ts'); I.toggleMap(); } },car.id); await wait(900);
   const p=await page.evaluate(async id=>{ const B=await import('/src/ui/map/big.tsx'); return Object.keys(B).join(); },car.id); return p; };
 console.log(await fiche());
 // on touche la voiture sur la grande carte : centre = joueur, on cherche l'icône par balayage
 const hit=async()=>{ for(let y=60;y<850;y+=12) for(let x=60;x<1120;x+=12){ await page.mouse.move(x,y); const t=await page.evaluate(()=>[...document.querySelectorAll('.bulle-carte,.carte-bulle,[role=tooltip],.infobulle')].map(e=>e.innerText).join('|')); if(/Ta voiture/.test(t)) return [x,y]; } return null; };
 for(let k=0;k<1;k++){ await page.locator('button[aria-label="Dézoomer"]').first().click(); await wait(500); } await shot('t-carte');
 const h=await hit(); console.log('touché',h); if(h){ await page.mouse.click(...h); await wait(500); console.log('fiche',await txt('.fiche-carte')); ok(/Fais-la-moi amener/.test(await txt('.fiche-carte')),'bouton sur la grande carte'); await shot('t-fiche');
  await page.evaluate(()=>{ S().phone.on=false; store.notify(); store.rev++; store.notify(); }); await page.locator('.fiche-carte .rond').click(); await wait(300); await page.mouse.click(...h); await wait(500); const e=await txt('.fiche-carte'); ok(/éteint/.test(e),'refus en clair',e); await page.evaluate(()=>{ S().phone.on=true; }); await page.locator('.fiche-carte .rond').click(); await wait(300); await page.mouse.click(...h); await wait(500);
  await envois(); const b=page.locator('.fiche-carte button',{hasText:'amener'}); await b.click(); await wait(700); await envois(); console.log('annonces',await txt('.annonce, .message, .toast'),'venues',await page.evaluate(()=>JSON.stringify(S().phone.trips.map(t=>[t.contactId,t.purpose,t.memo.auto])))); const t=await page.evaluate(()=>S().phone.trips.length); ok(t===1,'il est parti',t);
  await page.evaluate(()=>{ clan.api.dispatch({type:'phone_out',out:true}); }); await wait(500); await page.evaluate(()=>N.open({id:'garage'})); await wait(600); ok(/On te l'amène déjà/.test(await telTxt()),'déjà en route',(await telTxt()).slice(0,260)); await page.evaluate(()=>clan.api.dispatch({type:'phone_out',out:false})); }
 if(await page.evaluate(()=>store.local.mapOpen)) await page.evaluate(async()=>{ const I=await import('/src/ui/input.ts'); I.toggleMap(); }); await wait(800);
 // le plan du téléphone : sa voiture touchée
 await page.evaluate(id=>{ S().phone.trips=[]; const v=S().traffic.vehicles.find(v=>v.id===id); if(v){ S().traffic.lastCar={vehicleId:id,at:0}; v.seats=v.seats.map(()=>null); clan.api.dispatch({type:'set_target',target:{type:'point',pos:{...v.pos}}}); } clan.api.dispatch({type:'phone_out',out:true}); },car.id); await wait(700); await page.evaluate(()=>N.open({id:'carte'})); await wait(900); console.log('plan',await txt('.tel-pied'),await page.evaluate(()=>[S().player.status.kind,S().phase].join())); await shot('t-plan'); await page.evaluate(()=>clan.api.dispatch({type:'phone_out',out:false})); await wait(300);
 // absence de lastCar
 await page.evaluate(()=>{ delete S().traffic.lastCar; clan.api.dispatch({type:'phone_out',out:true}); }); await wait(400); await page.evaluate(()=>N.open({id:'garage'})); await wait(500); ok(!/moi amener/.test(await telTxt()),'sans lastCar, rien'); await page.evaluate(()=>clan.api.dispatch({type:'phone_out',out:false}));
 // 2 : le rendez-vous, au bar des marins puis dans un lieu
 const r2=await page.evaluate(async()=>{ S().phone.trips=[]; const m=S().phone.friends.find(f=>f.id==='chauffeur'); const G=await import('/src/core/phone/meetings.ts'); const pl=G.friendPlace(undefined); m.memo.bar=S().time.now+400; delete m.memo.ou; heure(14); m.memo.bar=S().time.now+400; window.BAR=pl.door; return JSON.stringify(pl); }); console.log('lieu',r2);
 const go=d=>page.evaluate(d=>{ const w=S().mission.units.find(u=>u.memo.rendezvous); const c=w?w.pos:BAR; let best=null; for(let a=0;a<64;a++) for(const e of [0,.7,-.7]) { const p={x:Math.floor(c.x+Math.cos(a/64*6.283)*(d+e))+.5,z:Math.floor(c.z+Math.sin(a/64*6.283)*(d+e))+.5}; if(W.isWalkable(S(),M,{cx:Math.floor(p.x),cz:Math.floor(p.z)})&&(!w||W.lineOfSight(S(),M,p,c))) best??=p; } if(best) pose(best); return JSON.stringify({w:w&&[w.name,w.memo.rendezvous,w.visible],best,d:best&&Math.hypot(best.x-c.x,best.z-c.z)}); },d);
 const nom=()=>txt('.tag-homme.attend'); const vivant=()=>page.evaluate(()=>{ me().hp=me().stats.maxHp; });
 console.log(await go(45)); for(let k=0;k<20;k++){ await wait(400); await vivant(); if(await page.evaluate(()=>S().mission.units.some(u=>u.memo.rendezvous))) break; } await wait(6000);
 console.log('à 40',await go(38)); await wait(900); ok(!(await nom()),'pas de nom de loin',await nom());
 console.log('à 15',await go(14)); await wait(1200); ok(await nom(),'nom à 15 m',await nom());
 console.log('à 6',await go(6)); await wait(1500); ok(await nom(),'nom à 6 m',await nom()); await shot('t-rdv');
 console.log('fautes',[...new Set(faults)].slice(0,6));
} catch(e){bad++;console.error(e);await shot('echec').catch(()=>{});}
await browser.close(); await server.close(); console.log(bad?bad+' ECHECS':'TOUT PASSE'); process.exit(bad?1:0);
