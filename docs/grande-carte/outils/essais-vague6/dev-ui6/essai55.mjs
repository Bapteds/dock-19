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





 const pres=()=>txt('.pres');
 await page.evaluate(async()=>{ window.O=await import('/src/ui/offers.ts'); window.Q=await import('/src/core/query.ts'); window.R=await import('/src/core/player/rank.ts'); window.ST=await import('/src/core/world/stages.ts'); window.UI=(await import('/src/ui/store.ts')).store;
   window.eq=()=>S().mission.units.filter(u=>u.faction==='equipe'&&u.life==='actif'); window.site=id=>M.sites.find(s=>s.id===id); window.tour=id=>M.towers.find(t=>t.id===site(id).towerId);
   window.tous=p=>{ eq().forEach((u,k)=>{ u.pos={...p,x:p.x+(k?.5:0)}; u.prevPos={...u.pos}; u.path=[]; u.order=null; }); };
   window.gardes=id=>String(S().mission.memo['gardes_'+id]??'').split(',').filter(Boolean).map(n=>S().mission.units.find(u=>u.id===Number(n))).filter(u=>u&&u.life==='actif');
   window.calme=id=>{ const g=gardes(id); S().mission.memo['gardes_battus_'+id]=g.length; for(const u of g){u.life='mort';u.hp=0;} };
   window.boites=(k,o)=>S().mission.containers.filter(c=>c.kind===k&&(o||!c.opened));
   window.vers=(c)=>{ const at=Q.cellCenter(c.cell), n=W.neighbours?W.neighbours(S(),M,c.cell).filter(k=>W.isWalkable(S(),M,W.gridCell(S(),M,k))):[]; const cs=n.length?n.map(Q.cellCenter):[at]; const p=cs[0]; tous(p); for(const u of eq()) u.heading=Math.atan2(at.x-u.pos.x,at.z-u.pos.z); return n.length; };
   window.solide=()=>{ for(const u of eq()){u.hp=1e5;} }; 
   window.partie=async(h)=>{ await clan.api.newGame(); const s=S(); s.phone.nextIncidentAt=Infinity; for(const k of ['train_fret','coffre_banque','vente_encheres']) if(!s.unlocks.includes(k)) s.unlocks.push(k); const o=s.men.filter(m=>m.id!==-1); if(!o.length) return 'pas d homme'; heure(h); s.player.supplies.push('grand_sac'); clan.api.dispatch({type:'enter_city',streetId:M.hideout.streetId,followerIds:[o[0].id]}); return 'ok '+s.men.length; };
   window.hommes=()=>{ const c=boites('coffre_fort').find(c=>c.cell.level!==undefined); return S().mission.units.filter(u=>u.faction==='equipe').map(u=>[u.id,u.life,u.order?.type??'-',u.carrying,u.targetId,c?Q.distance(u.pos,Q.cellCenter(c.cell)).toFixed(1):'?',JSON.stringify(u.pos)].join(' ')); };
   window.etat=()=>{ const s=S(), l=O.offers(s,me()); return {lab:l.map(o=>o.label+(o.reason?'('+o.reason+')':'')), menace:R.underThreat(s), qui:s.mission.units.filter(u=>u.life==='actif'&&u.faction!=='equipe'&&(u.ai?.mode==='combat'||u.faction==='police')&&Q.distance(u.pos,me().pos)<30).map(u=>[u.id,u.faction,u.ai?.mode,Math.round(Q.distance(u.pos,me().pos))].join('/')), pos:me().pos, ordre:me().order?.type??null, pol:s.police.level, kind:s.mission.kind}; };
 });
 const etat=()=>page.evaluate(()=>etat()), go=async h=>{ const r=await page.evaluate(h=>partie(h),h); await wait(1200); await page.evaluate(()=>{clan.api.dispatch({type:'set_paused',paused:false}); S().phone.nextIncidentAt=Infinity; solide(); UI.closeModal(true);}); for(let k=0;k<6&&await page.evaluate(()=>me().weapon.id)!=='poings';k++){ await tap('Digit4'); await wait(300);} return r; };
 const vise=async re=>{ for(let k=0;k<8&&!re.test(await pres());k++) await tap('KeyT'); const p=await pres(); if(re.test(p)) await tap('KeyE'); return p; };
 const cadre={x:0,y:0,width:1440,height:900}, bloc=()=>txt('.bloc'), ZONE={p:{x:480,y:760,width:480,height:120},o:{x:1080,y:0,width:360,height:330},f:{x:440,y:0,width:560,height:120}}, prend=n=>page.screenshot({path:join(S,'g-'+n+'.png'),clip:ZONE[n[0]]??cadre}), fin=async(n,re)=>{ for(let k=0;k<40&&!re.test(await txt('.annonce'));k++) await wait(150); ok(re.test(await txt('.annonce')),'bilan '+n,await txt('.annonce')); await prend(n); };
 const entre=async id=>{ await page.evaluate(id=>{ const t=tour(id); (S().homes.towers??={})[t.id]={brokenUntil:S().time.now+1e4}; tous(t.door); },id); await wait(900); };
 console.log(await go(23)); const suivi=async t=>{ console.log('--',t,'\n  BLOC',(await bloc()).slice(0,500),'\n  LIEU',(await txt('.sur-place')).slice(0,400),'\n  PRES',(await pres()).slice(0,200),'\n  REBOURS',await txt('.rebours')); await lis(t); };
 const quitte=async()=>{ await page.evaluate(()=>tous(W.sheetOf(S(),M).plan.exit.at)); await wait(500); await vise(/E Sortir/); await wait(900); };


 const vider=async(kind,n)=>{ for(let q=0;q<n;q++){ const a=await page.evaluate(k=>{ for(const u of S().mission.units) if(u.faction==='civil'&&u.ai?.mode==='combat'){u.life='mort';u.hp=0;} const l=boites(k); if(!l.length) return 0; const c=l.at(-1); vers(c); clan.api.dispatch({type:'order',unitIds:[me().id],order:{type:'ramasser',containerId:c.id}}); return l.length; },kind); if(!a) return console.log('  plus de',kind); await wait(500); await page.evaluate(()=>{ const o=me().order, c=o?.containerId&&S().mission.containers.find(c=>c.id===o.containerId); if(c) c.progress=.95; }); for(let k=0;k<25&&await page.evaluate(k=>boites(k).length,kind)>=a;k++) await wait(200); } };
 const propre=()=>page.evaluate(()=>{ S().mission.units=S().mission.units.filter(u=>u.faction!=='police'); S().police.level=0;S().police.heat=0; delete S().mission.memo.police_a; });
 const PZ={v:{x:420,y:200,width:640,height:420},b:{x:0,y:600,width:640,height:300},f:{x:440,y:0,width:560,height:120},h:{x:360,y:680,width:760,height:220}}, photo=(n,z)=>page.screenshot({path:join(S,'h-'+n+'.png'),clip:PZ[z]});
 const attend=async(re,sel='.annonce, .message')=>{ let t=''; for(let k=0;k<60;k++){ t=await txt(sel); if(re.test(t)) return t; await wait(120); } return t; };

 // 1. la consigne de zone et les flèches
 await page.evaluate(()=>{ heure(12); const z=M.streets.rue_acacias.captureZone; window.CZ={x:z.cx+z.w/2,z:z.cz+z.d/2}; tous(CZ); window.UI.set({guide:null}); setInterval(()=>{ const m=S()?.mission; if(m?.kind==='prise'){ m.memo.tenue=2; const u=me(); if(u){u.hp=1e5;u.life='actif';u.bleeding=0;} m.units=m.units.filter(u=>u.faction!=='police'); S().police.heat=0; S().police.level=0; } },50); }); await wait(3500); console.log('prise',await page.evaluate(()=>JSON.stringify([S().mission.kind,CZ])), await txt('.tag-lieu.zone'));
 const heurts=()=>page.evaluate(()=>{ const z=document.querySelector('.tag-lieu.zone > div')?.getBoundingClientRect(); if(!z) return null; const l=[...document.querySelectorAll('.repere')].map(e=>[e.className,e.getBoundingClientRect(),(e.querySelector('span')??e).getBoundingClientRect(),e.innerText]); return {z:[z.left,z.top,z.right,z.bottom].map(Math.round),n:l.length,sur:l.filter(([c,b,r])=>r.left<z.right&&r.right>z.left&&r.top<z.bottom&&r.bottom>z.top).map(([c,b,r,t])=>c+' '+t)}; });

 let sur=0, vues=0, exemple='', pres2=0; await page.evaluate(()=>{ const z=M.streets.rue_acacias.captureZone; tous({x:z.cx+z.w-1,z:z.cz+z.d-1}); }); await wait(2500); console.log('consigne',JSON.stringify(await heurts()));
 // un homme à terre au nord de l'écran, balayé de gauche à droite : sa flèche passe là où est la consigne
 for(let k=-9;k<=9;k++){ await page.evaluate(k=>{ if(!S().mission) return; const m=me(), o=S().mission.units.find(u=>u.faction==='equipe'&&u!==m); const p={x:m.pos.x-32+k*1.6,z:m.pos.z-32-k*1.6}; o.pos={...p}; o.prevPos={...p}; o.path=[]; o.order={type:'attendre'}; o.life='a_terre'; o.hp=0; o.downTimeLeft=80; },k); await wait(500); const h=await heurts(); if(h){ vues++; if(h.sur.length){sur++; exemple=JSON.stringify(h);} const g=await page.evaluate(()=>{ const z=document.querySelector('.tag-lieu.zone > div').getBoundingClientRect(); return Math.min(...[...document.querySelectorAll('.repere span')].map(e=>{const r=e.getBoundingClientRect(); return Math.max(r.left-z.right,z.left-r.right,r.top-z.bottom,z.top-r.bottom);})); }); if(g<25){ pres2++; if(pres2===2){ await shot('z-contre'); console.log('tout près',k,g,JSON.stringify(h)); } } } }
 ok(vues>10&&pres2>0&&!sur,'flèches contre consigne',`${vues} relevés, ${pres2} tout contre, ${sur} recouvrements ${exemple}`);
 // 2. le conseil
 console.log(await go(23)); await page.evaluate(()=>{ window.gu=()=>UI.local.guide; });
 const boite=await page.evaluate(()=>{ const t=M.towers.find(t=>t.id==='corniche_club_lagon'); tous(t.door); UI.set({guide:null}); return !!t; }); for(let k=0;k<12;k++){ await wait(600); const g=await page.evaluate(()=>gu()); if(g==='maison') console.log('  devant LAGON : maison'); if(g&&g!=='maison') await page.evaluate(()=>UI.set({guide:null})); } 
 await page.evaluate(()=>UI.set({guide:'maison'})); await vise(/E Entrer/); await wait(1500); console.log('dans',await page.evaluate(()=>S().homes.sheet?.towerId),'conseil',await page.evaluate(()=>gu()),await txt('.guide')); ok(await page.evaluate(()=>!!S().homes.sheet&&gu()!=='maison'),'pas de conseil maison au LAGON'); await wait(3000); ok(!/se cambriole/.test(await txt('.guide')),'toujours pas',await txt('.guide')); await shot('z-lagon');
 // devant un vrai logement
 await go(12); await page.evaluate(()=>{ const h=M.homes.find(h=>h.kind==='logement'); tous(h.doorOutside); }); let vu=''; for(let k=0;k<30&&!/se cambriole/.test(vu);k++){ await wait(400); vu=await txt('.guide'); if(vu&&!/se cambriole/.test(vu)){ const b=await page.$('.guide button'); if(b) await b.click({timeout:800}).catch(()=>{}); else await tap('Escape'); } } ok(/se cambriole/.test(vu),'logement : conseil',vu);
 console.log('logement :',vu); await shot('z-maison');
 console.log('fautes',[...new Set(faults)].slice(0,6));
} catch(e){bad++;console.error(e);await shot('echec').catch(()=>{});}
await browser.close(); await server.close(); console.log(bad?bad+' ECHECS':'TOUT PASSE'); process.exit(bad?1:0);
