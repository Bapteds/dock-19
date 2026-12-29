// Copie figée de src servie sur un port à moi, profil jetable.
import { writeFileSync, readFileSync, cpSync, mkdirSync, existsSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
const ROOT='/Users/baptiste/Desktop/game-solo', S=import.meta.dirname, C=join(S,'copie');
rmSync(C,{recursive:true,force:true}); mkdirSync(C); for (const f of ['src','index.html','vite.config.ts','tsconfig.json','package.json']) cpSync(join(ROOT,f),join(C,f),{recursive:true}); for (const f of ['public','node_modules']) symlinkSync(join(ROOT,f),join(C,f));
{ const h=join(C,'src/ui/map/plan.ts'), x=readFileSync(h,'utf8'), a='export function insideOf(s: GameState, p: Vec2): Inside | null {'; if(!x.includes(a)) console.log('panne NON posée'); writeFileSync(h,x.replace(a,a+"\n  if ((window as unknown as { panne?: boolean }).panne) throw new Error('panne voulue');")); }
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
 await va('corniche_club_lagon','manger',23); console.log('comptoir',await page.evaluate(()=>{const c=W.sheetOf(S(),M)?.plan.venue?.counters.find(c=>c.use==='manger'); if(!c)return false; pose({...c.pos}); return c.id;})); await pause(1200); for(let k=0;k<5&&!/E Boire/.test(await txt('.pres'));k++){ await tap('KeyT'); await wait(200);} const p=await txt('.pres'); ok(/E Boire un verre/.test(p)&&!/Manger/.test(p),'bar du LAGON',p); await tap('KeyE'); await wait(300); console.log('   fiche',await txt('.petite-fiche')); await tap('KeyE'); await pause(900,'bar'); await envois(); console.log('   encore',await txt('.pres'));
 console.log('fautes',[...new Set(faults)].slice(0,6));
} catch(e){bad++;console.error(e);await shot('echec').catch(()=>{});}
await browser.close(); await server.close(); console.log(bad?bad+' ECHECS':'TOUT PASSE'); process.exit(bad?1:0);
