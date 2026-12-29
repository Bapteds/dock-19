// Copie figée de src servie sur un port à moi, profil jetable.
import { writeFileSync, readFileSync, cpSync, mkdirSync, existsSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
const ROOT='/Users/baptiste/Desktop/game-solo', S=import.meta.dirname, C=join(S,'copie');
rmSync(C,{recursive:true,force:true}); mkdirSync(C); for (const f of ['src','index.html','vite.config.ts','tsconfig.json','package.json']) cpSync(join(ROOT,f),join(C,f),{recursive:true}); for (const f of ['public','node_modules']) symlinkSync(join(ROOT,f),join(C,f));
const { chromium } = createRequire(ROOT+'/package.json')('playwright-core'); const { createServer } = await import(pathToFileURL(ROOT+'/node_modules/vite/dist/node/index.js'));
const server=await createServer({root:C,cacheDir:join(S,'vite'),server:{port:5258,strictPort:true,hmr:false,watch:null,fs:{strict:false}},logLevel:'error'}); await server.listen(); const url=server.resolvedUrls.local[0];
const only=process.argv[2]?.split(','); let bad=0; const ok=(g,t,m='')=>{ if(!g)bad++; console.log(g?'ok   ':'ECHEC',t,m); };

// Rien n'agit que par le clavier et la souris. `lire` regarde, sans jamais écrire.
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist','--use-angle=metal','--mute-audio']});
for (const mode of ['souris','clavier']) {
 const ctx=await browser.newContext({viewport:{width:1440,height:900}}), page=await ctx.newPage(), faults=[]; page.on('pageerror',e=>faults.push(e.message)); page.on('console',m=>{ if(m.type()==='error')faults.push(m.text().slice(0,300)); });
 const wait=ms=>page.waitForTimeout(ms), shot=n=>page.screenshot({path:join(S,`t-${mode}-${n}.png`)}), txt=s=>page.evaluate(s=>[...document.querySelectorAll(s)].map(e=>e.innerText.replace(/\s+/g,' ')).join(' | '),s), tap=async c=>{await page.keyboard.down(c);await wait(70);await page.keyboard.up(c);await wait(250);};
 const clic=async(sel,re)=>{ const b=await page.evaluate(([sel,re])=>{ const e=[...document.querySelectorAll(sel)].find(e=>new RegExp(re).test(e.innerText+' '+(e.getAttribute('aria-label')??''))&&e.offsetParent); if(!e)return null; const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2,t:e.innerText.replace(/\s+/g,' ')}; },[sel,re]); if(!b){ console.log('  introuvable',sel,re); return false; } await page.mouse.move(b.x,b.y,{steps:4}); await wait(80); await page.mouse.down(); await wait(60); await page.mouse.up(); await wait(500); console.log('  clic',b.t); return true; };
 const vise=()=>page.evaluate(()=>{ const e=document.querySelector('.tel-ecran [data-vise]'); return e?(e.innerText+' '+(e.getAttribute('aria-label')??'')).replace(/\s+/g,' '):''; });
 const fleche=async(re,keys)=>{ for(let k=0;k<60&&!re.test(await vise());k++) await tap(keys[k%keys.length]); const v=await vise(); console.log('  visé',v); return re.test(v); };
 const lire=()=>page.evaluate(()=>{ const s=clan.api.getState(), u=s.mission?.units.find(u=>u.manId===-1), t=s.nav.taxi, v=t&&s.traffic.vehicles.find(v=>v.id===t.vehicleId); return {me:u&&{...u.pos},dans:u?.vehicleId??null,taxi:t?.stage??null,v:v&&{...v.pos},now:s.time.now,appel:s.phone.call?.stage??null,sorti:s.phone.out}; });
 console.log('=====',mode);
 try {
  await page.goto(url,{timeout:120000,waitUntil:'commit'}); await page.waitForSelector('html[data-ready="1"]',{state:'attached',timeout:180000}); await page.waitForSelector('.menu',{timeout:60000}); await wait(1500);
  if(mode==='souris'){ await clic('.menu button','Nouvelle partie'); await wait(4000); await clic('.sortir','Sortir en ville'); await wait(1500); console.log('  boutons',await txt('.prepa button, .panneau-pied button, .preparation button')); await clic('button','^(Sortir|Partir|Y aller)'); }
  else { for(let k=0;k<8&&!/Nouvelle/.test(await page.evaluate(()=>document.activeElement.innerText??''));k++) await tap('Tab'); await tap('Enter'); await wait(4000); await tap('Enter'); await wait(1500); await tap('Enter'); }
  await wait(3500); let e=await lire(); console.log('  dehors',JSON.stringify(e)); ok(!!e.me,mode+' : sorti en ville');
  await tap('KeyP'); await wait(1200); ok((await lire()).sorti,mode+' : téléphone sorti'); await shot('1-accueil');
  if(mode==='souris') ok(await clic('.tel-ecran button','Contacts'),mode+' : Contacts'); else { ok(await fleche(/Contacts/,['ArrowDown']),mode+' : Contacts visé'); await tap('Enter'); }
  await wait(600); console.log('  page',await txt('.tel-page h3, .tel-ligne b'));
  if(mode==='souris'){ const z=await page.evaluate(()=>{const r=document.querySelector('.tel-page').getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2};}); await page.mouse.move(z.x,z.y); for(let k=0;k<4;k++){ await page.mouse.wheel(0,120); await wait(150); } await wait(400); await shot('2-contacts'); ok(await clic('.tel-ligne','Taxis de la ville'),mode+' : Taxis dans la liste'); }
  else { ok(await fleche(/Taxis de la ville/,['ArrowDown']),mode+' : Taxis dans la liste'); await shot('2-contacts'); if(/Appeler/.test(await vise())) await tap('ArrowLeft'); await tap('Enter'); }
  await wait(700); console.log('  fiche',await txt('.tel-fiche')); await shot('3-fiche');
  if(mode==='souris') await clic('.tel-gestes button','Appeler'); else { await fleche(/Appeler/,['ArrowDown','ArrowUp']); await tap('Enter'); }
  for(let k=0;k<60&&!await page.evaluate(()=>!!document.querySelector('.tel-choix button'));k++) await wait(300); await wait(500); console.log('  appel',await txt('.tel-appel')); await shot('4-appel');
  if(mode==='souris') await clic('.tel-choix button','.'); else { await fleche(/./,['ArrowDown']); await tap('Enter'); }
  await wait(1200); console.log('  après',await txt('.tel-appel, .message'),JSON.stringify(await lire())); ok((await lire()).taxi==='vient',mode+' : le taxi vient');
  for(let k=0;k<20&&(await lire()).appel;k++) await wait(500);
  if((await lire()).sorti) await tap('KeyP');
  const t0=(await lire()).now; for(let k=0;k<240&&(await lire()).taxi==='vient';k++) await wait(500); e=await lire(); console.log('  arrivé après',(e.now-t0).toFixed(1),'s',JSON.stringify(e),await txt('.message')); ok(e.taxi==='attend',mode+' : le taxi est là'); await wait(500); console.log('  tout de suite :',await txt('.petite-fiche'),'|',await txt('.pres')); await shot('5-la'); const deja=!!await page.$('.petite-fiche.taxi');
  // À pied, aux touches : chaque direction se mesure, puis il marche vers la voiture.
  if(!deja){
  const pas=async(keys,ms)=>{ const a=(await lire()).me; for(const c of keys) await page.keyboard.down(c); await wait(ms); for(const c of keys) await page.keyboard.up(c); await wait(60); const b=(await lire()).me; return {x:b.x-a.x,z:b.z-a.z}; };
  const DIR=[['KeyW'],['KeyW','KeyD'],['KeyD'],['KeyD','KeyS'],['KeyS'],['KeyS','KeyA'],['KeyA'],['KeyA','KeyW']]; let w=null; for(const c of DIR){ const d=await pas(c,300), l=Math.hypot(d.x,d.z); if(l>.4){ w={a:Math.atan2(d.z,d.x),i:DIR.indexOf(c)}; break; } }
  const w2=await (async()=>{ const c=DIR[(w.i+2)%8], d=await pas(c,300); return Math.hypot(d.x,d.z)>.4?Math.sign(Math.sin(Math.atan2(d.z,d.x)-w.a)):1; })();
  for(let k=0;k<120&&!await page.$('.petite-fiche.taxi');k++){ const q=await lire(); if(q.taxi!=='attend'||!q.v)break; const want=Math.atan2(q.v.z-q.me.z,q.v.x-q.me.x), n=Math.round((want-w.a)*w2/(Math.PI/4)); let c=DIR[(((w.i+n)%8)+8)%8]; const d=await pas(c,350); if(Math.hypot(d.x,d.z)<.25) await pas(DIR[(((w.i+n+(k%2?2:-2))%8)+8)%8],700); }
  if(!await page.$('.petite-fiche.taxi')) await tap('KeyE'); }
  await wait(400); console.log('  devant',await txt('.petite-fiche')); ok(!!await page.$('.petite-fiche.taxi'),mode+' : la fiche des adresses'); await shot('6-adresses');
  if(/Montrer un endroit/.test(await txt('.petite-fiche'))){ console.log('  aucune adresse : par la carte');
   if(mode==='souris') await clic('.petite-fiche.taxi button','Montrer un endroit'); else await tap('KeyE'); await wait(1500);
   if(mode==='souris') await clic('.carte-recherche','.*'); else await tap('KeyF'); await wait(300); await page.keyboard.type('moulin',{delay:60}); await wait(500); console.log('  trouvé',await txt('.carte-recherche li'));
   if(mode==='souris') await clic('.carte-recherche li button','.'); else await page.keyboard.press('Enter'); await wait(900); console.log('  fiche carte',await txt('.fiche-carte')); await shot('6b-carte');
   if(mode==='souris') await clic('.fiche-carte button','Y aller'); else { for(let k=0;k<60&&!/Y aller/.test(await page.evaluate(()=>document.activeElement.innerText??''));k++) await tap('Tab'); console.log('  au clavier sur',await page.evaluate(()=>document.activeElement.innerText)); await tap('Enter'); } await wait(500);
   await tap('KeyM'); await wait(1500); console.log('  carte fermée, fiche',await txt('.petite-fiche')); ok(/Ta destination|Moulin/.test(await txt('.petite-fiche')),mode+' : la destination est proposée'); await shot('6c-fiche'); }
  if(mode==='souris') await clic('.petite-fiche.taxi button:not(.renvoyer)','.'); else await tap('KeyE');
  await wait(1500); e=await lire(); console.log('  départ',JSON.stringify(e),await txt('.message')); ok(e.taxi==='roule'&&e.dans!==null,mode+' : en route');
  await wait(3000); await tap('KeyE'); let last=''; for(let k=0;k<300&&(await lire()).taxi;k++){ const m=await txt('.message, .annonce'); if(m&&m!==last){ console.log('  message',m); last=m; } await wait(500); } await wait(500); console.log('  fin',await txt('.message, .annonce')); for(let k=0;k<40&&(await lire()).dans!==null;k++) await wait(500); e=await lire(); console.log('  ',JSON.stringify(e)); ok(!e.taxi&&e.dans===null,mode+' : déposé'); await shot('7-depose');
 } catch(x){ bad++; console.error(x); await shot('echec').catch(()=>{}); }
 console.log('fautes',[...new Set(faults)].slice(0,4)); await ctx.close();
}
await browser.close(); await server.close(); console.log(bad?bad+' ECHECS':'TOUT PASSE'); process.exit(bad?1:0);
