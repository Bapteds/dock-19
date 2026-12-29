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


 await page.setViewportSize({width:1440,height:900});
 await page.evaluate(async()=>{ await clan.api.newGame(); const s=clan.api.getState(); s.phone.nextIncidentAt=Infinity; s.resources.money=5000; window.rueC=M.districts.find(d=>d.boss==='doyen').bossStreet; for(const x of ['prise_rue',rueC]) if(!s.unlocks.includes(x)) s.unlocks.push(x); clan.api.dispatch({type:'enter_city',streetId:M.hideout.streetId,followerIds:s.men.filter(m=>m.id!==-1).slice(0,5).map(m=>m.id)}); }); await wait(1800);
 await page.evaluate(()=>{ heure(14); clan.api.dispatch({type:'set_paused',paused:false}); setInterval(()=>{ for(const u of S().mission?.units??[]) if(u.faction==='equipe'&&u.life==='actif'){ u.hp=u.stats.maxHp; u.bleeding=0; } S().police.level=0; S().police.heat=0; },50); const z=M.streets[rueC].captureZone; window.C0={x:z.cx+z.w/2,z:z.cz+z.d/2}; S().mission.units.filter(u=>u.faction==='equipe').forEach((u,i)=>{ const p={x:C0.x+(i%3)*1.5,z:C0.z+Math.floor(i/3)*1.5}; u.pos={...p}; u.prevPos={...p}; u.path=[]; u.order=null; }); });
 for(let k=0;k<80;k++){ await wait(250); if(await page.evaluate(()=>S().mission?.units.some(u=>u.faction==='gang'&&u.life==='actif'&&u.visible))) break; }
 // Tient un ennemi sous un panneau, vivant ou mort, les autres loin
 const tient=(sel,vie)=>page.evaluate(([sel,vie])=>{ clearInterval(window.tenu); const R=clan.api.renderer, g=S().mission.units.filter(u=>u.faction==='gang'&&u.life==='actif'); if(!g.length) return 'personne'; const b=g[0]; window.sous=b.id; if(vie==='mort'){ b.life='mort'; b.hp=0; }
   window.tenu=setInterval(()=>{ const el=document.querySelector(sel); if(!el||!me())return; const o=me().pos, r=el.getBoundingClientRect(), p0=R.project(o,0), px=R.project({x:o.x+1,z:o.z},0), pz=R.project({x:o.x,z:o.z+1},0); const tx=r.x+r.width/2-p0.x, ty=r.y+r.height/2-p0.y, a=px.x-p0.x,c=pz.x-p0.x,d=px.y-p0.y,e=pz.y-p0.y,D=a*e-c*d; const q={x:o.x+(tx*e-c*ty)/D,z:o.z+(a*ty-d*tx)/D}; b.pos={...q}; b.prevPos={...q}; b.visible=true; window.loin=Math.hypot(q.x-o.x,q.z-o.z); for(const u of S().mission.units) if(u!==b&&u.faction==='gang'&&u.life==='actif'){ u.pos={x:o.x+90,z:o.z+90}; u.prevPos={...u.pos}; u.visible=false; } },15); return b.name; },[sel,vie]);
 const lis=sel=>page.evaluate(sel=>{ const el=document.querySelector(sel); const c=getComputedStyle(el), v=getComputedStyle(el,'::before'); const t=el.querySelector('.chiffre'); let o=1; for(let e=t;e&&e.id!=='ui';e=e.parentElement) o*=+getComputedStyle(e).opacity; return {perce:el.hasAttribute('data-perce'),op:+c.opacity,voileOp:+v.opacity,fond:v.backgroundColor,texte:+o.toFixed(2),d:Math.round(window.loin),txt:el.innerText.replace(/\s+/g,' ').slice(0,60)}; },sel);
 for(const [nom,sel] of [['buts','.hud-mission .bloc:has(.objectifs)'],['vie','.perso-etat'],['carte','.mini']]){ const q=await tient(sel,'actif'); let v=null; for(let k=0;k<20;k++){ await wait(150); v=await lis(sel); if(v.perce)break; } await wait(350); v=await lis(sel); console.log('  ',nom,q,JSON.stringify(v)); ok(v.perce,nom+' : réagit à un vivant'); ok(nom==='carte'?v.op<.2:v.op===1&&v.texte===1,nom+(nom==='carte'?' : 14 %':' : texte net')); await shot('l-'+nom);
  const m=await tient(sel,'mort'); await wait(1400); v=await lis(sel); console.log('   mort',m,JSON.stringify(v)); ok(!v.perce,nom+' : un mort ne l\'efface pas'); }
 console.log('fautes',[...new Set(faults)].slice(0,6));
} catch(e){bad++;console.error(e);await shot('echec').catch(()=>{});}
await browser.close(); await server.close(); console.log(bad?bad+' ECHECS':'TOUT PASSE'); process.exit(bad?1:0);
