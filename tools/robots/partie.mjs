// Harnais des robots : fait avancer la simulation, note les commandes, sauvegarde, recharge, compare, contrôle. Aucune triche : seulement `dispatch`.
import fs from 'node:fs';
const C = await import(process.env.ROBOT_CORE);
const { Sim, Q, World, Player, Phone, Npc, Mig, T, City, Eco, Spawn } = C;
export const DT = 0.05 + 1e-9, DAY = 1440;
export class Out extends Error {}
export class Crash extends Error {}
export function prng(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}

export class Run {
  constructor(seed, dir, opts={}) {
    this.seed=seed; this.dir=dir; this.opts=opts; fs.mkdirSync(dir,{recursive:true});
    this.rnd=prng(seed*7919+1); this.seg=0; this.upd=0; this.log=[]; this.lastEv=[];
    this.act={}; this.anom=new Map(); this.evc={}; this.flow={}; this.day=-1; this.ms={p:[],c:[]}; this.track=new Map(); this.hooks=[]; this.refus={};
    this.crashes=0; this.part={}; this.pertes={};
  }
  start(){ const s=Sim.createNewGame(this.seed); Npc.warmPeople(s); this.attach(s); this.save(false); }
  resume(){ const segs=fs.readdirSync(this.dir).filter(f=>/^seg\d+\.save\.json$/.test(f)).sort(); if(!segs.length) return this.start();
    const r=JSON.parse(fs.readFileSync(this.dir+'/resume.json')); this.act=r.act; this.evc=r.evc; this.part=r.part??{}; this.pertes=r.pertes??{}; for(const a of r.anom) this.anom.set(a.key,{...a}); this.seg=+segs.at(-1).slice(3,6);
    const st=Mig.decode(fs.readFileSync(`${this.dir}/${segs.at(-1)}`,'utf8')).file.state; Eco.applyOffline(st,0); Npc.warmPeople(st); this.attach(st); this.rnd=prng(this.seed*7919+this.seg*31+5); this.day=Math.floor(this.d); this.nextSave=this.now+DAY*(0.3+this.rnd()*0.5); this.doing='reprise'; fs.appendFileSync(this.dir+'/reprises.txt',this.d+' '+new Date()+'\n'); }
  attach(s){ this.state=s; this.sim=Sim.createSim(s); this.upd=0; this.log=[]; this.lastEv=[]; this.track.clear(); }
  get s(){return this.state;} get now(){return this.state.time.now;} get d(){return this.now/DAY;}
  hour(){ return City.clockOf(this.now).hour; }
  where(){ const s=this.state,c=City.clockOf(s.time.now); return {seed:this.seed,seg:this.seg,upd:this.upd,tick:s.time.tick,jour:+(s.time.now/DAY).toFixed(3),h:+c.hour.toFixed(2),phase:s.phase,doing:this.doing}; }
  flag(key,info){ let a=this.anom.get(key); if(!a){a={key,n:0,first:null};this.anom.set(key,a);} a.n++; if(a.n<=3){ const o={key,n:a.n,...this.where(),info}; a.first??=o; fs.appendFileSync(this.dir+'/anomalies.jsonl',JSON.stringify(o)+'\n'); } }
  count(k,n=1){ this.act[k]=(this.act[k]??0)+n; }
  can(c){ return Sim.checkCommand(this.state,c); }
  /** Commande, seulement si l'écran la proposerait (contrôle nul). */
  cmd(c){ let r; try{ r=this.can(c);}catch(e){ this.flag('exception/check/'+c.type+'/'+e.message,{stack:e.stack.split('\n').slice(0,6),c}); return 'exception'; }
    if(r){ this.refus[c.type+':'+r]=(this.refus[c.type+':'+r]??0)+1; return r; }
    if(this.log.length&&this.log.at(-1)[0]===this.upd) this.multi=this.upd; const copy=JSON.parse(JSON.stringify(c)); this.log.push([this.upd,copy]); this.sim.dispatch(copy); this.count('cmd/'+c.type); return null; }
  tick(){
    const s=this.state,t0=s.time.tick,a=performance.now(); let ev;
    try{ ev=this.sim.update(DT);}catch(e){ this.flag('exception/step/'+e.message,{stack:e.stack.split('\n').slice(0,8)}); this.flushLog('crash'); throw new Crash(e.message); }
    const ms=performance.now()-a,n=s.time.tick-t0; this.upd++; if(ms>250&&n<=1) fs.appendFileSync(this.dir+'/lents.jsonl',JSON.stringify({ms:Math.round(ms),...this.where(),units:s.mission?.units.length,ordre:Player.playerUnit(s)?.order,ev:ev.map(e=>e.type).filter(t=>!/noise|speech|foot/.test(t)).slice(0,8)})+'\n');
    if(n>0){ this.lastEv=ev; (s.phase==='planque'?this.ms.p:this.ms.c).push(ms/n); }
    for(const e of ev){ this.evc[e.type]=(this.evc[e.type]??0)+1; this.money(e);
      if(e.type==='command_rejected'&&!(this.multi===this.upd-1)) this.flag('refus_inattendu/'+e.command.type+'/'+e.reason,e.command); }
    this.fast(s);
    if(n>0 && (n>1||s.time.tick%20===0)) this.slow(s,ev);
    this.evs=ev;
    if(n>0){ const day=Math.floor(s.time.now/DAY); if(day!==this.day){ this.dayEnd(day); }
      if(s.time.tick%7200<n) this.sizes(); }
    if(this.nextSave!==undefined && s.time.now>=this.nextSave && !this.nosave) this.save(true);
    for(const h of this.hooks) h(ev);
    return ev;
  }
  money(e){ const f=this.flow; const add=(k,v)=>{f[k]=(f[k]??0)+v};
    if(e.type==='resources_changed'&&e.delta.money) add('propre/'+(e.delta.money>0?'+':'-')+e.cause,e.delta.money);
    if(e.type==='dirty_changed') add('sale/'+(e.delta>0?'+':'-')+e.cause,e.delta); }
  dayEnd(day){
    const s=this.state,q=(a,p)=>{if(!a.length)return 0;const b=Float64Array.from(a).sort();return +b[Math.min(b.length-1,Math.floor(p*b.length))].toFixed(3)},mean=a=>a.length?+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(3):0;
    globalThis.gc?.();
    const raw=JSON.stringify(Mig.toSaved(s));
    const line={jour:day,propre:Math.round(s.resources.money),sale:Math.round(s.finance.dirty),poche:Math.round(s.player.cash),hommes:s.men.length,rues:Object.values(s.streets).filter(x=>x.owner==='joueur').length,biens:Object.values(s.estate.list).filter(x=>x.tenure!=='aucune').length,busi:Object.values(s.businesses).map(b=>b.level).join('/'),items:Object.keys(s.items).length,goods:s.finance.goods.length,garage:s.garage.length,
      ko:+(raw.length/1024).toFixed(1),planque:{n:this.ms.p.length,moy:mean(this.ms.p),p99:q(this.ms.p,.99),max:q(this.ms.p,1)},ville:{n:this.ms.c.length,moy:mean(this.ms.c),p50:q(this.ms.c,.5),p99:q(this.ms.c,.99),max:q(this.ms.c,1)},
      heapMo:+(process.memoryUsage().heapUsed/1048576).toFixed(1),flow:Object.fromEntries(Object.entries(this.flow).map(([k,v])=>[k,Math.round(v)]))};
    fs.appendFileSync(this.dir+'/jours.jsonl',JSON.stringify(line)+'\n'); this.flow={}; this.ms={p:[],c:[]}; this.day=day; this.summary();
  }
  summary(){ fs.writeFileSync(this.dir+'/resume.json',JSON.stringify({jour:this.d,act:this.act,evc:this.evc,stats:this.state.stats,anom:[...this.anom.values()].map(a=>({key:a.key,n:a.n,first:a.first})),refus:this.refus,part:this.part,pertes:this.pertes},null,1)); }
  sizes(){ const out={}; const walk=(v,p)=>{ if(!v||typeof v!=='object')return; const arr=Array.isArray(v),n=arr?v.length:Object.keys(v).length; if(!(out[p]>=n)) out[p]=n;
      for(const k of Object.keys(v)){ const kk=arr||/\d|:|\//.test(k)?'*':k; walk(v[k],p+'.'+kk);} }; walk(this.state,'');
    fs.appendFileSync(this.dir+'/tailles.jsonl',JSON.stringify({j:+this.d.toFixed(2),out})+'\n'); }
  flushLog(tag=''){ fs.writeFileSync(`${this.dir}/seg${String(this.seg).padStart(3,'0')}${tag}.log.jsonl`,this.log.map(x=>JSON.stringify(x)).join('\n')); }
  /** Sauvegarde réelle, relecture réelle ; l'état complet est gardé pour comparer. */
  save(reload=true){
    const s=this.state; if(this.seg) this.flushLog(); this.seg++;
    const id=this.dir+'/seg'+String(this.seg).padStart(3,'0');
    const full=JSON.stringify(s); this.strict(s,'');
    const raw=JSON.stringify({version:T.SAVE_VERSION,savedAt:Date.now(),state:Mig.toSaved(s)});
    fs.writeFileSync(id+'.full.json',full); fs.writeFileSync(id+'.save.json',raw); fs.writeFileSync(id+'.ev.json',JSON.stringify(this.lastEv));
    fs.appendFileSync(this.dir+'/saves.jsonl',JSON.stringify({...this.where(),ko:Math.round(raw.length/1024),mission:s.mission?.kind??null,trips:s.phone.trips.length,remote:s.remote.missions.length,home:s.homes.active?.homeId??null,veh:Q.unitById(s,s.mission?.units.find(u=>u.manId===-1)?.id??null)?.vehicleId??null})+'\n');
    let st; try{ st=Mig.decode(raw).file.state; }catch(e){ this.flag('exception/decode/'+e.message,{}); throw new Crash('decode'); }
    Eco.applyOffline(st,0); this.compare(JSON.parse(full),JSON.parse(JSON.stringify(st))); Npc.warmPeople(st);
    this.count('sauvegarde'); if(s.phase==='mission') this.count('sauvegarde_en_sortie'); if(s.mission&&!s.mission.sortie) this.count('sauvegarde_en_mission');
    this.attach(st); this.nextSave=this.now+DAY*(0.3+this.rnd()*0.55);
  }
  /** Ce que la sauvegarde change. Perte grave : argent, hommes, objets, rues, biens, voitures, affaires, équipe en ville. Le reste est compté par champ. */
  compare(a,b){
    const key=(s)=>({phase:s.phase,propre:s.resources.money,sale:s.finance.dirty,poche:s.player.cash,statut:s.player.status.kind,hommes:s.men.map(m=>m.id).join(),objets:Object.keys(s.items).sort().join(),reserve:s.finance.goods.map(g=>g.id).join(),sac:s.player.bag.map(g=>g.id).join(),garage:s.garage.map(g=>g.id).join(),rues:Object.values(s.streets).map(x=>x.owner[0]).join(''),attaques:Object.values(s.streets).map(x=>x.attack?.at??'').join(),biens:Object.entries(s.estate.list).filter(([,x])=>x.tenure!=='aucune').map(([k,x])=>k+x.use+x.level).join(),debloque:s.unlocks.join(),
      equipe:(s.mission?.units??[]).filter(u=>u.faction==='equipe'&&u.life!=='parti').map(u=>u.manId+':'+u.life+':'+Math.round(u.hp)+':'+(u.vehicleId??'-')).join(' '),voitures:s.traffic.vehicles.filter(v=>v.role==='equipe').map(v=>v.id+':'+Math.round(v.hp)+':'+JSON.stringify(v.trunk)).join(' '),butin:JSON.stringify(s.mission?.loot??null),dossiers:s.crime.cases.map(c=>c.id+c.status+c.progress).join(),contrats:s.contracts.list.map(c=>c.id+c.status).join(),equipes:s.remote.missions.map(r=>r.id+r.phase).join(),messages:Object.values(s.phone.messages).reduce((n,m)=>n+m.length,0),jalons:JSON.stringify(s.milestones),coups:JSON.stringify(s.sites),stats:JSON.stringify(s.stats)});
    const ka=key(a),kb=key(b); for(const k in ka) if(ka[k]!==kb[k]) this.flag('sauvegarde/perte/'+k,{avant:String(ka[k]).slice(0,300),apres:String(kb[k]).slice(0,300)});
    const out=[]; const diff=(x,y,p)=>{ if(out.length>300)return; if(typeof x!==typeof y||(x===null)!==(y===null)){out.push(p);return;} if(x&&typeof x==='object'){ if(Array.isArray(x)&&x.length!==y.length){out.push(p+'.length');return;} for(const k of new Set([...Object.keys(x),...Object.keys(y)])) diff(x[k],y[k],p+'.'+(/\d|:|\//.test(k)?'*':k)); } else if(x!==y&&!(typeof x==='number'&&Math.abs(x-y)<2e-2)) out.push(p); };
    diff(a,b,''); for(const p of new Set(out)) this.pertes[p]=(this.pertes[p]??0)+1; }
  reloadLast(){ // après un plantage
    const id=this.dir+'/seg'+String(this.seg).padStart(3,'0'); const st=Mig.decode(fs.readFileSync(id+'.save.json','utf8')).file.state; Npc.warmPeople(st); this.seg++; const id2=this.dir+'/seg'+String(this.seg).padStart(3,'0');
    for(const x of ['.save.json','.full.json','.ev.json']) fs.copyFileSync(id+x,id2+x); this.attach(st); this.nextSave=this.now+DAY*0.3; }
  strict(v,p,seen=0){ if(v===undefined){this.flag('sauvegarde/undefined/'+p.replace(/\d+/g,'*'),p);return;} if(typeof v==='number'){ if(!Number.isFinite(v)) this.flag('nombre/non_fini/'+p.replace(/\d+/g,'*'),p+'='+v); return;}
    if(typeof v==='function'){this.flag('sauvegarde/fonction/'+p,p);return;} if(!v||typeof v!=='object')return; if(!Array.isArray(v)&&Object.getPrototypeOf(v)!==Object.prototype){this.flag('sauvegarde/classe/'+p.replace(/\d+/g,'*'),p);return;} for(const k of Object.keys(v)) this.strict(v[k],p+'.'+k); }

  // ---------- contrôles ----------
  fast(s){
    const r=s.resources; for(const k of ['money','materials','influence','parts']) if(!(r[k]>=-1e-6)||!Number.isFinite(r[k])) this.flag('argent/'+k,r[k]);
    if(!(s.finance.dirty>=-1e-6)||!Number.isFinite(s.finance.dirty)) this.flag('argent/sale',s.finance.dirty); if(!(s.player.cash>=-1e-6)||!Number.isFinite(s.player.cash)) this.flag('argent/poche',s.player.cash);
    if(!s.mission) return;
    for(const u of s.mission.units){ if(!Number.isFinite(u.pos.x+u.pos.z+u.heading+u.hp+u.stress)) this.flag('position/unite_invalide',{id:u.id,f:u.faction,e:u.enemy,pos:u.pos,h:u.heading,hp:u.hp}); }
    for(const v of s.traffic.vehicles) if(!Number.isFinite(v.pos.x+v.pos.z+v.heading+v.speed)) this.flag('position/vehicule_invalide',{id:v.id,pos:v.pos,speed:v.speed});
  }
  hold(key,cond,secs,info){ // cond vraie sans interruption pendant secs
    const t=this.now; if(!cond){this.track.delete(key);return false;} let a=this.track.get(key); if(!a){this.track.set(key,a={t,done:false,seen:t});} a.seen=t; if(!a.done&&t-a.t>=secs){a.done=true;return true;} return false; }
  still(key,pos,secs){ let a=this.track.get(key); const t=this.now; if(!a||Math.hypot(a.x-pos.x,a.z-pos.z)>0.3){this.track.set(key,{x:pos.x,z:pos.z,t,seen:t});return false;} a.seen=t; if(!a.done&&t-a.t>=secs){a.done=true;return true;} return false; }
  slow(s,ev){
    const {map}=this.sim,now=s.time.now,R=(k,v,lo,hi)=>{ if(!(v>=lo-1e-6&&v<=hi+1e-6)) this.flag('jauge/'+k,v); };
    R('recherche',s.police.heat,0,100);R('soupcon',s.finance.suspicion,0,100);R('batterie',s.phone.battery,0,100);R('sol',s.city.weather.wet,0,1);
    for(const m of s.men){R('loyaute',m.loyalty,0,100);for(const k in m.skills)R('niveau',m.skills[k].level,1,20);
      for(const k in m.equipment) if(m.equipment[k]!==null&&!s.items[m.equipment[k]]) this.flag('ref/equipement_absent',{man:m.id,k,id:m.equipment[k]});
      if(m.injury&&now>m.injury.healsAt+30&&!(s.mission?.units.some(u=>u.manId===m.id))) this.flag('fin/blessure_jamais_guerie',{man:m.id,i:m.injury}); }
    const worn=new Map(); for(const m of [...s.men,s.player.man]) for(const k in m.equipment){const id=m.equipment[k]; if(id===null)continue; if(worn.has(id)) this.flag('ref/objet_porte_deux_fois',{id,a:worn.get(id),b:m.id}); worn.set(id,m.id);}
    for(const w of s.player.weapons) if(w!==null){ if(!s.items[w]) this.flag('ref/arme_joueur_absente',w); if(worn.has(w)&&worn.get(w)!==-1) this.flag('ref/arme_joueur_et_homme',{w,by:worn.get(w)}); }
    for(const c of s.phone.contacts) R('relation',c.relation,0,100); for(const id in s.districts) R('reputation',s.districts[id].reputation,-100,100);
    for(const id in s.shops){R('richesse',s.shops[id].wealth,0,100);} for(const id in s.contracts.clients) R('client',s.contracts.clients[id].relation,-100,100);
    for(const id in s.estate.list){const p=s.estate.list[id];R('expulsion',p.eviction,0,100);if(p.tenant){R('humeur',p.tenant.mood,0,100);R('remarque',p.tenant.noticed,0,100);}}
    for(const id in s.people.list){const p=s.people.list[id];R('opinion',p.opinion,-100,100); if(p.memories.length>8) this.flag('liste/souvenirs',p.memories.length); if(p.until!==null&&now>p.until+300) this.flag('fin/habitant_'+p.fate,{id,...p,memories:0,retard:now-p.until}); }
    for(const c of s.crime.cases){R('dossier',c.progress,0,100); const busy=s.player.status.kind!=='libre';
      const late=(k,t,m)=>{ if(t!=null&&this.hold('case'+k+c.id,now>t+m&&!busy,1)) this.flag('fin/dossier_'+k+'/'+c.kind+'/'+c.status,{id:c.id,at:c.at,t,retard:Math.round(now-t),stage:c.discovery.stage,memo:c.memo,warrant:c.warrant}); };
      if(c.status!=='juge'&&c.status!=='classe'){ if(c.status==='cache')late('decouverte',c.discovery.nextAt,300); if(c.status==='enquete')late('enquete',c.nextAt,300); if(c.warrant&&!c.warrant.done)late('mandat',c.warrant.at,900); if(this.hold('caseage'+c.id,now-c.at>DAY*6,1)) this.flag('fin/dossier_vieux/'+c.kind+'/'+c.status,{id:c.id,at:c.at,progress:c.progress,nextAt:c.nextAt,disc:c.discovery,memo:c.memo}); } }
    for(const e of s.crime.calls){ if(this.hold('call'+e.id,now-Math.max(e.arrivesAt,e.leavesAt||0)>240,1)) this.flag('fin/secours/'+e.kind+'/'+e.status,{...e,now}); }
    if(s.crime.traces.length>60) this.flag('liste/traces',s.crime.traces.length);
    for(const t of s.crime.traces) R('trace',t.strength,0,1);
    for(const x of s.phone.trips){ const age=now-x.startedAt; if(this.hold('trip'+x.id,age>720,1)) this.flag('fin/venue/'+x.purpose+'/'+x.stage,{...x,age}); if(s.mission&&!x.unitIds.some(id=>Q.unitById(s,id))&&this.hold('tripu'+x.id,true,5)) this.flag('ref/venue_sans_unite',x); }
    if(s.phone.trips.filter(t=>t.memo.croise!==true).length>3) this.flag('places/venues',s.phone.trips.length); if(!s.mission&&s.phone.trips.length) this.flag('places/venue_a_la_planque',s.phone.trips);
    for(const x of s.phone.deals) if(this.hold('deal'+x.id,now>x.until+180,1)) this.flag('fin/rendezvous/'+x.terms.type+'/'+x.stage,{...x,now});
    for(const x of s.phone.incidents) if(this.hold('inc'+x.id,now>x.until+90,1)) this.flag('fin/evenement/'+x.kind+'/'+x.stage,{...x,now});
    for(const x of s.phone.callbacks) if(this.hold('cb'+x.contactId+x.at,now>x.at+1440&&!!s.phone.main,1500)) this.flag('fin/rappel',{...x,retard:now-x.at});
    for(const x of s.phone.pacts) if(now>x.until+60) this.flag('fin/pacte',x);
    if(s.phone.call&&this.hold('pcall'+s.phone.call.id,now-s.phone.call.startedAt>300,1)) this.flag('fin/appel/'+s.phone.call.stage,s.phone.call);
    if(s.remote.missions.length>3) this.flag('places/equipes',s.remote.missions.length);
    const away=new Set(); for(const r of s.remote.missions){ if(this.hold('rem'+r.id,now>r.phaseEndsAt+180,1)) this.flag('fin/equipe/'+r.kind+'/'+r.phase+(r.live?'/live':''),{...r,now}); for(const id of r.manIds){ if(away.has(id)) this.flag('ref/homme_deux_equipes',id); away.add(id); if(!s.men.some(m=>m.id===id)&&this.hold('remm'+r.id+id,true,20)) this.flag('ref/equipe_homme_absent',{r:r.id,id}); } R('chance',r.progress,0,1); }
    for(const c of s.contracts.list){ if((c.status==='propose'||c.status==='accepte')&&now>c.until+60) this.flag('fin/contrat/'+c.status,{id:c.id,until:c.until}); }
    if(s.contracts.vengeances.length>2) this.flag('places/vengeances',s.contracts.vengeances.length);
    for(const v of s.contracts.vengeances) if(this.hold('ven'+v.id,now>v.nextAt+1440&&s.player.status.kind==='libre',1)) this.flag('fin/vengeance/'+v.kind+'/'+v.stage,{...v,retard:now-v.nextAt});
    for(const e of s.city.events) if(this.hold('sev'+e.id,now>e.endsAt+300,1)) this.flag('fin/evenement_rue/'+e.kind+'/'+e.status,{...e,now});
    if(s.city.clash&&this.hold('clash'+s.city.clash.startedAt,now>s.city.clash.endsAt+300,1)) this.flag('fin/guerre',s.city.clash);
    for(const id in s.streets){const a=s.streets[id].attack; if(a&&this.hold('atk'+id,now>a.at+120&&s.phase==='planque',1)) this.flag('fin/attaque_rue',{id,a});}
    if(s.garage.length){ const plates=new Set(); for(const g of s.garage){ if(plates.has(g.plate)) this.flag('double/plaque',g.plate); plates.add(g.plate); } }
    // identifiants
    const uniq=(list,k)=>{const set=new Set(); for(const id of list){ if(set.has(id)) this.flag('double/'+k,id); set.add(id); if(typeof id==='number'&&id>=s.nextId) this.flag('double/id_trop_grand/'+k,id);} return set;};
    const men=uniq(s.men.map(m=>m.id),'homme'); uniq([...s.finance.goods,...s.player.bag].map(g=>g.id),'objet_vole'); uniq(s.phone.contacts.map(c=>c.id),'contact');
    const cars=uniq([...s.garage.map(g=>g.id),...s.traffic.vehicles.map(v=>v.id)],'voiture');
    if(!s.mission){ this.prune(); return; }
    const M=s.mission; uniq([...M.units.map(u=>u.id),...s.crowd.walkers.map(w=>w.id)],'personnage'); uniq(M.units.filter(u=>u.manId!==null&&u.life!=='parti'&&u.life!=='mort').map(u=>u.manId),'homme_en_ville');
    const pers=new Set(); for(const w of s.crowd.walkers) if(w.personId){ if(pers.has(w.personId)) this.flag('double/habitant_en_rue',w.personId); pers.add(w.personId);}
    for(const m of Object.values(s.npc.minds)) if(!M.units.some(u=>u.id===m.unitId)&&this.hold('mind'+m.unitId,true,30)) this.flag('ref/tete_sans_corps',{u:m.unitId,r:m.residentId});
    for(const u of M.units){
      R('stress',u.stress,0,100); if(u.life==='actif') R('vie',u.hp,0,u.stats.maxHp); if(u.weapon.ammo<0||u.weapon.reserve<0) this.flag('jauge/munitions',u.weapon);
      const who=u.faction+'/'+(u.enemy??(u.manId===-1?'joueur':u.manId===null?'ami':'homme'))+(u.ai?'/'+u.ai.role:'');
      if(u.life==='parti'||u.life==='mort') continue;
      if(u.pos.x<map.x0||u.pos.z<map.z0||u.pos.x>map.x0+map.width||u.pos.z>map.z0+map.depth) { if(this.hold('hors'+u.id,true,20)) this.flag('position/hors_carte/'+who,{id:u.id,pos:u.pos}); }
      if(u.vehicleId!==null){ const v=s.traffic.vehicles.find(v=>v.id===u.vehicleId); if(!v) this.flag('ref/unite_voiture_absente/'+who,{id:u.id,v:u.vehicleId}); else if(!v.seats.includes(u.id)) this.flag('ref/unite_pas_assise/'+who,{id:u.id,v:v.id}); }
      else if(u.life==='actif'){ const cell=Q.toCell(u.pos); const inside=!World.isWalkable(s,map,cell); if(this.hold('mur'+u.id,inside,5)) this.flag('position/dans_un_mur/'+who,{id:u.id,pos:{...u.pos},cell:Q.cellAt?.(map,cell),order:u.order,action:u.action}); }
      if(u.carrying!==null&&!M.units.some(o=>o.id===u.carrying)) this.flag('ref/porte_absent',u.id);
      const going=u.life==='actif'&&u.vehicleId===null&&u.order&&['aller','fuir','monter','couvrir','ramasser','porter'].includes(u.order.type)&&u.path.length>0;
      if(going){ if(this.still('fig'+u.id,u.pos,60)) this.flag('fige/unite/'+who+'/'+u.order.type,{id:u.id,pos:{...u.pos},order:u.order,action:u.action,path:u.path.slice(0,3),panic:u.memo.panic}); } else this.track.delete('fig'+u.id);
      if(u.memo.venue===true&&!s.phone.trips.some(t=>t.unitIds.includes(u.id))&&this.hold('ven_'+u.id,true,30)) this.flag('places/homme_en_venue_oublie/'+who,{id:u.id,man:u.manId,memo:u.memo});
      if(Spawn.isGuest(u)&&this.hold('guest'+u.id,true,900)) this.flag('fin/visiteur_reste/'+(u.name),{id:u.id,memo:u.memo,pos:u.pos,life:u.life,order:u.order});
      if(u.life==='a_terre'&&u.stabilized&&this.hold('stab'+u.id,true,1800)) this.flag('fin/a_terre_stabilise/'+who,{id:u.id,pos:u.pos});
    }
    for(const v of s.traffic.vehicles){
      R('carrosserie',v.hp,0,1e4); if(v.pos.x<map.x0-60||v.pos.z<map.z0-60||v.pos.x>map.x0+map.width+60||v.pos.z>map.z0+map.depth+60) this.flag('position/voiture_hors_carte/'+v.role,{id:v.id,pos:v.pos});
      for(const id of v.seats) if(id!==null&&!M.units.some(u=>u.id===id&&u.vehicleId===v.id)) { if(this.hold('siege'+v.id+id,true,3)) this.flag('ref/siege_fantome/'+v.role,{v:v.id,id,mode:v.mode}); }
      const rolls=v.mode==='circule'||v.mode==='fuite'||(v.mode==='conduit'&&v.role!=='equipe');
      if(rolls){ if(this.still('car'+v.id,v.pos,60)) this.flag('fige/voiture/'+v.role+'/'+v.mode,{id:v.id,model:v.model,pos:{...v.pos},lane:v.lane,memo:v.memo,goal:v.goal,siren:v.siren}); if(this.still('carL'+v.id,v.pos,240)) this.flag('fige/voiture_4min/'+v.role+'/'+v.mode,{id:v.id,model:v.model,pos:{...v.pos},lane:v.lane,memo:v.memo,goal:v.goal}); } else {this.track.delete('car'+v.id);this.track.delete('carL'+v.id);}
    }
    for(const w of s.crowd.walkers){ R('peur',w.fear,0,1); if(!Number.isFinite(w.pos.x+w.pos.z)) this.flag('position/passant',w.id); if((w.action==='marche'||w.action==='fuit')){ if(this.still('w'+w.id,w.pos,60)) this.flag('fige/passant/'+w.action,{id:w.id,pos:{...w.pos},to:w.to,until:w.until,person:w.personId,memo:w.memo}); } else this.track.delete('w'+w.id); }
    if(!M.sortie&&this.hold('mis'+M.id,M.elapsed>1500,1)) this.flag('fin/mission_menu/'+M.kind,{elapsed:M.elapsed,obj:M.objectives});
    if(M.sortie&&M.kind!=='sortie'&&this.hold('action'+M.id+M.kind+M.sortie.actionStartedAt,M.elapsed-(M.sortie.actionStartedAt??0)>1200,1)) this.flag('fin/action/'+M.kind,{since:M.elapsed-M.sortie.actionStartedAt,obj:M.objectives,street:M.streetId});
    if(M.sortie&&M.stage==='action'&&this.hold('alerte'+M.id,true,900)) this.flag('fin/alerte_sans_fin',{kind:M.kind,memo:M.memo,combat:M.units.filter(u=>u.ai?.mode==='combat'&&u.life==='actif').map(u=>({id:u.id,f:u.faction,e:u.enemy,pos:u.pos,order:u.order?.type}))}); else if(M.stage!=='action') this.track.delete('alerte'+M.id);
    if(typeof M.memo.police_a==='number'&&M.elapsed>M.memo.police_a+240&&this.hold('pol'+M.id+M.memo.police_a,true,1)) this.flag('fin/patrouille_attendue',{police_a:M.memo.police_a,elapsed:M.elapsed});
    this.prune();
  }
  prune(){ if(this.track.size>4000) for(const [k,v] of this.track) if(this.now-v.seen>1500) this.track.delete(k); }
}
export { C };
