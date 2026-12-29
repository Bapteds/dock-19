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
{ const f=join(C,'src/render/lookout.ts'), x=readFileSync(f,'utf8'), y=x.replaceAll('(q) => q.id === home.id)','(q) => q.id === home.id || (home.floor === 0 && q.id === home.towerId))'); console.log('lookout corrigé dans la copie',x!==y); writeFileSync(f,y); }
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

 await page.evaluate(async()=>{ window.T=await import('/src/ui/text.ts'); window.T4=await import('/src/ui/text-v4.ts'); window.G=await import('/src/core/crime/index.ts').catch(()=>null); });
 const homes=await page.evaluate(()=>{ const o=M.homes.find(h=>h.kind==='logement'&&W.homeState(S(),h.id).restUntil<=S().time.now); return ['lilas_maison_1/0/maison']; });
 console.log('maisons',homes,'lues',await page.evaluate(()=>[M.homes.length,W.streetHomesOf(M).length].join('/')));
 const vues={};
 for (const id of homes) { const v=vues[id]={}; const court=id.split('/')[0];
  const pres=await page.evaluate(()=>localStorage.getItem('clan.conseils')); 
  await page.evaluate(async()=>{ await clan.api.newGame(); const s=clan.api.getState(); s.phone.nextIncidentAt=Infinity; clan.api.dispatch({type:'enter_city',streetId:clan.api.map.hideout.streetId,followerIds:[]}); }); await wait(1500);
  await page.evaluate(()=>{clan.api.dispatch({type:'set_paused',paused:false}); heure(12); S().nav.allKnown=true;}); await pause(6000); 
  for (let k=0;k<6&&await page.evaluate(()=>me().weapon.id)!=='poings';k++) { await tap('Digit4'); await wait(500); }
  await page.evaluate(id=>{const h=W.homeById(M,id); pose(h.doorOutside);},id); 
  v.conseil=''; for(let k=0;k<60;k++){ const g=await txt('.guide'); if(g){ v.guides=(v.guides??new Set()).add(g.slice(0,110)); if(/cambriole/.test(g)){v.conseil=g;break;} } await pause(500); }
  v.pres=await txt('.pres'); await shot('m-'+court+'-conseil');
  await page.evaluate(id=>clan.api.dispatch({type:'scout_home',homeId:id}),id); await pause(1500); v.encours=await txt('.tag-maison'); v.conseil2=await txt('.guide'); await shot('m-'+court+'-observe');
  await pause(4000); await page.evaluate(()=>clan.api.dispatch({type:'scout_home',homeId:null})); 
  await page.evaluate(id=>{const h=W.homeById(M,id),o=h.doorOutside,b=M.buildings.find(b=>b.id===id.split('/')[0])?.rect??h.interior,cx=b.cx+b.w/2,cz=b.cz+b.d/2; const q=o; const dx=me().facing??0; pose({x:o.x+2.5,z:o.z}); },id); await pause(1500); v.connue=await txt('.tag-maison'); await shot('m-'+court+'-connue');
  v.nom=await page.evaluate(id=>T.homeName(M,id),id); v.dossier=await page.evaluate(id=>T4.caseTitle({kind:'cambriolage',streetId:W.homeById(M,id).streetId,pos:W.homeById(M,id).doorOutside,homeId:id}),id);
  v.etat=await page.evaluate(id=>JSON.stringify(W.homeState(S(),id)),id); v.guides=[...(v.guides??[])];
  console.log(id,JSON.stringify(v,null,1)); await envois();
  ok(/cambriole/.test(v.conseil),court+' : conseil'); ok(/Observer/i.test(v.pres),court+' : invite'); ok(/aison.*%/.test(v.encours),court+' : repère en cours'); ok(/aison/.test(v.connue),court+' : repère connu'); ok(!/ppartement|Hall/.test(JSON.stringify(v)),court+' : jamais appartement');
 }
 console.log('fautes',[...new Set(faults)].slice(0,6));
} catch(e){bad++;console.error(e);await shot('echec').catch(()=>{});}
await browser.close(); await server.close(); console.log(bad?bad+' ECHECS':'TOUT PASSE'); process.exit(bad?1:0);
