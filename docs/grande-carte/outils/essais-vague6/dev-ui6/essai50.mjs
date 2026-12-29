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




 const va=async(id,use,h)=>{ await page.evaluate(([id,h])=>{ if(h!=null)heure(h); if(S().homes.sheet){const p=W.sheetOf(S(),M).plan; pose(p.exit.at);} },[id,h]); await pause(500); if(await page.evaluate(()=>!!S().homes.sheet)) { for(let k=0;k<4&&!/^\S* ?E Sortir|E Sortir/.test(await txt('.pres'));k++) await tap('KeyT'); await tap('KeyE'); await pause(700); }
   await page.evaluate(id=>pose(M.towers.find(t=>t.id===id).door),id); await pause(800); console.log('== porte',id,'|',await txt('.pres')); for(let k=0;k<4&&!/E Entrer/.test(await txt('.pres'));k++) await tap('KeyT'); await tap('KeyE'); await pause(900); console.log('   dedans',await page.evaluate(()=>S().homes.sheet?.towerId),await page.evaluate(()=>JSON.stringify(W.sheetOf(S(),M)?.plan.venue?.counters.map(c=>c.id+':'+c.use)))); };
 await page.evaluate(()=>{ S().phone.nextIncidentAt=Infinity; }); await va('zone_bloc_commerce_1',null,12);
 const r=await page.evaluate(async()=>{ const Q=await import('/src/core/query.ts'), O=await import('/src/ui/offers.ts'); window.O=O; window.Q=Q; const u=me(), s=S(); if(!s.homes.sheet) return 'dehors'; const site={...M.sites[0],id:'coffre_banque',towerId:s.homes.sheet.towerId}; M.sites.push(site); const p={...u.pos}; const c=Q.toCell(p); s.mission.containers.push({id:77001,kind:'coffre_fort',cell:{...c,cx:c.cx+1},unitId:null,opened:false,openTime:90,progress:0}); return JSON.stringify(p); }); console.log('salle',r); await wait(700);
 const pres=()=>txt('.pres'); const list=()=>page.evaluate(()=>O.offers(S(),me()).map(o=>[o.label,o.reason,o.price,o.note,O.isCrime(S(),o)].join(' / '))); console.log((await list()).join('\n')); console.log('E',await pres()); ok((await list()).some(l=>/salle des coffres \/ equipe_invalide .*Il faut être deux devant la porte/.test(l)),'seul : refus en clair');
 // un second homme
 await page.evaluate(()=>{ const s=S(), u=me(), m=structuredClone(u); m.id=77002; m.manId=s.men[0].id; m.name=s.men[0].name; m.pos={...u.pos,x:u.pos.x+.3,z:u.pos.z+1}; m.prevPos={...m.pos}; m.memo={}; s.mission.units.push(m); }); await wait(500); console.log((await list()).filter(l=>/coffres/.test(l)).join()); for(let k=0;k<6&&!/E Ouvrir la salle/.test(await pres());k++) await tap('KeyT'); console.log('à deux',await pres()); await tap('KeyE'); await wait(2500); const t1=await pres(); ok(/Ouvrir la salle des coffres encore \d+ s/.test(t1),'temps restant',t1); await shot('t-coffre'); await wait(3000); console.log('plus tard',await pres());
 await page.evaluate(()=>{ S().mission.units.find(u=>u.id===77002).pos.x+=30; }); let v=''; for(let k=0;k<12;k++){ await wait(100); v+=await txt('.replique')+';'; } ok(/deux devant la porte/.test(v),'il lâche la porte',v.slice(0,80)); console.log('ensuite',await pres(), (await list()).filter(l=>/coffres/.test(l)).join());
 await page.evaluate(()=>{ S().mission.units=S().mission.units.filter(u=>u.id!==77002); const c=S().mission.containers.find(c=>c.id===77001); c.kind='casier_banque'; c.openTime=14; c.progress=0; }); await wait(500); for(const k of ['casier_banque','wagon','lot_encheres']){ console.log(await page.evaluate(k=>{ const c=S().mission.containers.find(c=>c.id===77001); c.kind=k; return JSON.stringify({c,p:me().pos,order:me().order?.type,life:me().life,sheet:!!S().homes.sheet}); },k)); await wait(300); const l=(await list()).join(' ; '); ok(/(casier|wagon|lot) \/ .*true/.test(l),k,l.slice(0,120)); } console.log(await pres());
 for(const known of [false,true]){ await page.evaluate(known=>{ (window.extra??=[]).push({type:'gift_given',unitId:me().id+(known?1:0),good:'fleurs',known,pos:{...me().pos}}); },known); let g=''; for(let k=0;k<5;k++){ await wait(120); g+=await txt('.replique')+';'; } console.log(known?'froid':'chaud',g.slice(0,80)); ok(g.replace(/;/g,'').length>4,'réaction'); if(!known) await shot('t-cadeau'); await wait(4000); }
 console.log('rideau',await page.evaluate(async()=>{ const V=await import('/src/ui/venues.tsx'); return V.shutterLabel.toString().match(/Écouter[^"']*/)?.[0]; }));
 console.log('fautes',[...new Set(faults)].slice(0,6));
} catch(e){bad++;console.error(e);await shot('echec').catch(()=>{});}
await browser.close(); await server.close(); console.log(bad?bad+' ECHECS':'TOUT PASSE'); process.exit(bad?1:0);
