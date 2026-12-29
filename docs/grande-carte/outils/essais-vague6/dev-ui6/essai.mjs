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

 const pres=async(id,k=0)=>{ await page.evaluate(([id,k])=>{ const c=P.displayCars(S(),M).filter(c=>c.dealerId===id)[k]; pose({x:c.at.pos.x+1.6*Math.cos(c.at.heading),z:c.at.pos.z-1.6*Math.sin(c.at.heading)}); me().heading=c.at.heading-Math.PI/2; },[id,k]); await pause(900); };
 const armes=()=>page.evaluate(()=>JSON.stringify({portee:me().weapon.id,rangees:S().player.loadout??S().player.slots??Object.keys(S().player)}));
 console.log('armes',await armes()); await page.evaluate(()=>{heure(11); const c=D.counterOf(S(),M,'auto_lilas'); pose({x:c.x,z:c.z});}); await pause(1800);
 // essai avec un choc
 await pres('auto_lilas',1); await tap('KeyE'); await wait(200); await tap('KeyE'); await pause(1000,'essai'); await page.evaluate(()=>{ window.tr=[]; let k0=''; setInterval(()=>{ const s=S(),t=s?.estate.testDrive,v=t&&s.traffic.vehicles.find(v=>v.id===t.vehicleId),u=t&&s.mission.units.find(u=>u.id===t.sellerId); const k=t?JSON.stringify([Math.round(v.hp),Math.round(u.hp),u.vehicleId,u.memo.menace,u.order?.type]):'sans essai'; if(k!==k0){k0=k;tr.push(s.time.now.toFixed(2)+' '+k+' '+(v?.speed.toFixed(1)??''));} },10); });
 await page.keyboard.down('KeyW'); await pause(6000,'fonce'); await page.keyboard.up('KeyW'); await pause(1500,'fonce'); console.log('choc : véhicule, vendeur, siège, menacé\n  ',await page.evaluate(()=>tr.join('\n   '))); console.log('ligne',await txt('.essai-auto'),'armes',await armes()); await shot('5-essai');
 if(await page.evaluate(()=>!!S().estate.testDrive)){ await page.evaluate(()=>{const t=S().estate.testDrive,v=S().traffic.vehicles.find(v=>v.id===t.vehicleId); v.pos={...t.back}; v.speed=0;}); await pause(1000); await tap('KeyE'); await pause(1500,'rendre'); }
 await envois();
 // achat complet : argent et garage donnés à la partie d'essai
 await page.evaluate(()=>{ S().resources.money+=20000; if(!S().unlocks.includes('concessionnaire'))S().unlocks.push('concessionnaire'); S().hideout.level=Math.max(S().hideout.level??0,3); if(S().hideout.rooms)for(const k in S().hideout.rooms) if(/garage/.test(k)) S().hideout.rooms[k]=2; }); console.log('places',await page.evaluate(async()=>JSON.stringify([P.garagePlaces(S()),S().hideout])));
 await pres('auto_lilas',0); await tap('KeyE'); await wait(200); await tap('ArrowDown'); await wait(150); await tap('KeyE'); await wait(200); console.log('confirmer',await txt('.petite-fiche')); await shot('8-achat'); await tap('KeyE'); await pause(1000,'achat'); await envois(); console.log('garage',await page.evaluate(()=>JSON.stringify(S().garage).slice(0,300)+' '+S().resources.money)); if(await page.$('.petite-fiche')) await tap('Escape');
 // nuit : voler
 await page.evaluate(()=>heure(23)); await pres('auto_lilas',0); console.log('nuit',await txt('.pres')); await shot('6-lilas-nuit'); await tap('KeyE'); await pause(2500,'vol'); await envois(); console.log('volant',await page.evaluate(()=>me().vehicleId));
 // casse : vendre cette voiture
 await page.evaluate(()=>{ heure(12); S().police.level=0; S().police.heat=0; const v=S().traffic.vehicles.find(v=>v.id===me().vehicleId),c=D.counterOf(S(),M,'casse'); if(v){v.pos={x:c.x+4,z:c.z+4};v.speed=0;} }); await pause(1200,'casse'); console.log('casse au volant',await txt('.pres')); await tap('KeyE'); await pause(1500,'casse'); console.log('casse à pied',await txt('.pres'),await page.evaluate(()=>JSON.stringify(S().traffic.vehicles.filter(v=>Math.hypot(v.pos.x-me().pos.x,v.pos.z-me().pos.z)<8).map(v=>[v.id,v.model,chk({type:'sell_wreck',vehicleId:v.id})]))));
 for(let k=0;k<6&&!/^\S+ (Clic droit \S+ \S+ )?.*E Vendre/.test('x '+await txt('.pres'));k++) { await tap('KeyT'); await wait(250); } console.log('après T',await txt('.pres')); if(/E Vendre/.test(await txt('.pres'))){ await tap('KeyE'); await wait(250); console.log('fiche casse',await txt('.petite-fiche')); await shot('9-casse'); await tap('KeyE'); await wait(200); console.log('confirmer',await txt('.petite-fiche')); await tap('KeyE'); await pause(1000,'vente'); } await envois();
 console.log('fautes',[...new Set(faults)].slice(0,6));
} catch(e){bad++;console.error(e);await shot('echec').catch(()=>{});}
await browser.close(); await server.close(); console.log(bad?bad+' ECHECS':'TOUT PASSE'); process.exit(bad?1:0);
