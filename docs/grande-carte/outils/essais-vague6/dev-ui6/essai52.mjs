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
 if(process.env.SCENES!=='0'){
 for(let n=1;n<=10;n++){ const r=await go(23); await entre('coffre_banque'); const porte=await pres(); await vise(/E Entrer/); await wait(700); const vivants=n>7;
   if(!vivants) await page.evaluate(()=>calme('coffre_banque')); await wait(200);
   const v=await page.evaluate(()=>{ const c=boites('coffre_fort').find(c=>c.cell.level!==undefined); return c?vers(c):'pas de porte'; }); await wait(500);
   const e0=await etat(), h0=await page.evaluate(()=>hommes()), p0=await vise(/E Ouvrir la salle/); await wait(1200); const p1=await pres(); let seul=[], dit='';
   if(/être deux/.test(p1)) console.log('  PARTI',n,JSON.stringify(h0),'\n   puis',JSON.stringify(await page.evaluate(()=>hommes())));
   if(vivants){ for(let k=0;k<40;k++){ await wait(250); await page.evaluate(()=>{ if(me().order&&R.underThreat(S())) me().order=null; }); const p=await pres(); if(/Repousse/.test(p)){dit=p;break;} } await wait(300); if(n===8) await shot('g-8'); await page.evaluate(()=>calme('coffre_banque')); await wait(700); await page.evaluate(()=>vers(boites('coffre_fort').find(c=>c.cell.level!==undefined))); await wait(400); ok(/Repousse/.test(dit),'gardes au combat : c est dit',dit); }
   // il lâche, puis reprend : le moment où la liste s'était vidée
   await page.evaluate(()=>{ const o=eq().find(u=>u!==me()); if(o){ window.avant={...o.pos}; o.pos={...tour('coffre_banque').door}; const p=W.sheetOf(S(),M).plan.exit.at; o.pos={...p}; o.prevPos={...p}; o.path=[]; } }); 
   for(let k=0;k<8;k++){ await wait(150); const e=await etat(); if(e.lab.filter(l=>!/^Sortir/.test(l)).length===0&&!/Repousse/.test(await pres())) seul.push(e); }
   await page.evaluate(()=>{ const o=eq().find(u=>u!==me()); if(o){ o.pos={...avant}; o.prevPos={...avant}; o.path=[]; } }); await wait(400);
   const p2=await vise(/E Ouvrir la salle/); await wait(600); await page.evaluate(()=>{ const c=boites('coffre_fort').find(c=>c.cell.level!==undefined); if(c) c.progress=.98; });
   for(let k=0;k<30&&!(await page.evaluate(()=>boites('casier_banque',1).length));k++){ await wait(200); const e=await etat(); if(!e.ordre&&e.lab.filter(l=>!/^Sortir/.test(l)).length===0&&!/Repousse/.test(await pres())) seul.push(e); }
   const nb=await page.evaluate(()=>boites('casier_banque',1).length); let pris=0, comptes='';
   for(let q=0;q<4&&nb;q++){ await page.evaluate(()=>{ const c=boites('casier_banque')[0]; vers(c); }); await wait(400); const e=await etat(); const avant=await page.evaluate(()=>boites('casier_banque').length); if(e.lab.filter(l=>!/^Sortir/.test(l)).length===0&&!/Repousse/.test(await pres())) seul.push(e); const p=await vise(/E .*casier/i); await wait(300); await page.evaluate(()=>{ const o=me().order; const c=o?.containerId&&S().mission.containers.find(c=>c.id===o.containerId); if(c) c.progress=.97; }); for(let k=0;k<12;k++){ await wait(150); if(await page.evaluate(()=>boites('casier_banque').length)<avant) break; } if(await page.evaluate(()=>boites('casier_banque').length)<avant) pris++; else comptes+=` [raté : ${p.slice(0,80)}]`; if(q===1) comptes+=await txt('.rebours'); }
   ok(nb===6&&pris===4&&!seul.length,'scène '+n+(vivants?' gardes debout':''),`${r} porte « ${porte.slice(0,60)} » ouvre « ${p1.slice(0,90)} » casiers ${nb} pris ${pris} ${comptes} seul ${seul.length}`);
   if(n===1) console.log('  offres',JSON.stringify(e0),'\n ',p0,'|',p2); if(seul.length) console.log('  SEUL',JSON.stringify(seul[0]),JSON.stringify(seul.at(-1))); await lis('scène'+n);
 } }
 // --- à l'écran, les trois dans une seule sortie
 console.log(await go(23)); const suivi=async t=>{ console.log('--',t,'\n  BLOC',(await bloc()).slice(0,500),'\n  LIEU',(await txt('.sur-place')).slice(0,400),'\n  PRES',(await pres()).slice(0,200),'\n  REBOURS',await txt('.rebours')); await lis(t); };
 const quitte=async()=>{ await page.evaluate(()=>tous(W.sheetOf(S(),M).plan.exit.at)); await wait(500); await vise(/E Sortir/); await wait(900); };

 const vide=async(kind,n)=>{ for(let q=0;q<n;q++){ const a=await page.evaluate(k=>{ for(const u of S().mission.units) if(u.faction==='civil'&&u.ai?.mode==='combat'){u.life='mort';u.hp=0;} const l=boites(k); if(!l.length) return 0; vers(l.at(-1)); return l.length; },kind); if(!a){ console.log('  plus de',kind); return; } await wait(500); const p=await vise(/E .*(wagon|casier|lot)/i); if(!q||!/E .*(wagon|casier|lot)/i.test(p)) console.log('  touche',p.slice(0,120),JSON.stringify(await etat()).slice(0,400)); await wait(400); await page.evaluate(()=>{ const o=me().order, c=o?.containerId&&S().mission.containers.find(c=>c.id===o.containerId); if(c) c.progress=.95; }); for(let k=0;k<30&&await page.evaluate(k=>boites(k).length,kind)>=a;k++) await wait(200); } };
 const vue=async(t,n)=>{ await tap('Space'); await wait(700); await suivi(t); await prend(n); await tap('Space'); await wait(400); };
 const sonne=async(k)=>{ for(let i=0;i<120&&await page.evaluate(k=>typeof S().mission.memo[k],k)!=='number';i++) await wait(250); console.log('  sonne',k,await page.evaluate(k=>S().mission.memo[k]-S().mission.elapsed,k)); };
 const propre=()=>page.evaluate(()=>{ S().mission.units=S().mission.units.filter(u=>u.faction!=='police'); S().police.level=0;S().police.heat=0; delete S().mission.memo.police_a; });
 // train
 await page.evaluate(()=>tous({x:-214,z:60})); await wait(3000); await page.evaluate(()=>tous({x:-248.5,z:111})); await wait(500); await vue('train préparation','p1'); ok(!/Entrer/.test(await txt('.sur-place')),'pas de Entrer au train'); await sonne('alarme_train'); await page.evaluate(()=>calme('train_fret')); await wait(1200);
 await vide('wagon',1); await vue('train en cours','o1'); await vide('wagon',2); await suivi('train fini'); await page.evaluate(()=>tous({x:-214,z:30})); await fin('f1',/Train vidé/); await suivi('train sorti'); await propre();
 // vente
 await entre('vente_encheres'); await vue('vente préparation','p2'); await page.evaluate(()=>tous(tour('vente_encheres').yard)); await wait(800); console.log('  derrière',await vise(/E Entrer/)); await wait(900); await suivi('vente dedans'); await page.evaluate(()=>vers(boites('lot_encheres').at(-1))); await wait(400); await vise(/E .*lot/i); await sonne('alarme_vente'); await page.evaluate(()=>calme('vente_encheres')); await vide('lot_encheres',1); await vue('vente en cours','o2'); await vide('lot_encheres',2); await suivi('vente finie'); await quitte(); await fin('f2',/Adjugé/); await suivi('vente sorti'); await propre();
 // banque
 await entre('coffre_banque'); await vue('banque préparation','p3'); await vise(/E Entrer/); await wait(800); await page.evaluate(()=>{calme('coffre_banque'); vers(boites('coffre_fort').find(c=>c.cell.level!==undefined));}); await wait(500); await vise(/E Ouvrir la salle/); await wait(2500); await suivi('banque porte'); console.log(JSON.stringify(await page.evaluate(()=>hommes()))); for(let k=0;k<4&&!(await page.evaluate(()=>boites('casier_banque').length));k++){ await page.evaluate(()=>{ const c=boites('coffre_fort').find(c=>c.cell.level!==undefined); if(c){ if(!me().order) vers(c); c.progress=.985;} }); await wait(400); if(!(await page.evaluate(()=>me().order))) await vise(/E Ouvrir la salle/); await wait(2500); } await vide('casier_banque',1); await vue('banque en cours','o3'); await vide('casier_banque',3); await suivi('banque finie'); await quitte(); await fin('f3',/Coffre vidé/); await suivi('banque sorti'); await propre();
 // bilan
 await page.evaluate(()=>{ const p=Q.rectCenter?Q.rectCenter(M.hideout.entrance):M.hideout.entrance; S().mission.units=S().mission.units.filter(u=>u.faction!=='police'); S().police.level=0; S().police.heat=0; tous(p); }); await wait(900); console.log('rentrer',await page.evaluate(()=>{ const c={type:'extract'}; const r=chk(c); clan.api.dispatch(c); return r; })); await wait(2500); await page.waitForSelector('.bilan',{timeout:4000}).catch(()=>{}); await wait(6000); console.log('BILAN',await txt('.bilan'),'\nJOURNAL',await page.evaluate(()=>JSON.stringify(S().city.news.slice(-4).map(n=>[n.title,n.body,n.streetId])))); await prend(7);
 { const b=await browser.newPage({viewport:{width:1500,height:1290}}); writeFileSync(join(S,'planche52.html'),'<body style="margin:8px;background:#345;display:grid;grid-template-columns:480px 360px 560px;gap:8px;align-items:start">'+[1,2,3].flatMap(n=>['p','o','f'].map(k=>`<img src="g-${k}${n}.png">`)).join('')+'</body>'); await b.goto('file://'+join(S,'planche52.html')); await wait(500); await b.screenshot({path:join(S,'planche52.png'),fullPage:true}); }
 console.log('fautes',[...new Set(faults)].slice(0,6));
} catch(e){bad++;console.error(e);await shot('echec').catch(()=>{});}
await browser.close(); await server.close(); console.log(bad?bad+' ECHECS':'TOUT PASSE'); process.exit(bad?1:0);
