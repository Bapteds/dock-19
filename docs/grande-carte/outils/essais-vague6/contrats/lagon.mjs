import {load} from './harness.mjs';
const PHONE_LINE=process.argv.includes('--sans')?[]:[
 ['src/core/phone/meetings.ts',"import { hostReady } from '../npc';","import { hostReady } from '../npc';\nimport { handoversOf } from '../contracts';"],
 ['src/core/phone/meetings.ts',"  return out;\n}\n/** Celui que `npc` a posé","  for (const h of handoversOf(state)) if (!out.some((a) => a.contactId === h.contactId)) add(contactById(state, h.contactId), placeById(h.venueId), h.until);\n  return out;\n}\n/** Celui que `npc` a posé"]];
const {L,close}=await load(PHONE_LINE);
let bad=0;const ok=(c,t,m='')=>{if(!c)bad++;console.log(`${c?'ok   ':'ECHEC'} ${t}${m===''?'':' : '+m}`);return c;};
try{
const J=await L('/src/core/sim.ts'),W=await L('/src/core/world/index.ts'),T=await L('/src/core/types.ts'),G=await L('/src/core/contracts/generator.ts'),K=await L('/src/core/contracts/index.ts'),TA=await L('/src/core/contracts/target.ts'),{clockOf}=await L('/src/core/city/clock.ts'),{createSaveStore}=await L('/src/save/index.ts'),{interactionsOf}=await L('/src/core/player/interactions.ts'),{CONTRACTS}=await L('/src/data/index.ts'),PH=await L('/src/core/phone/index.ts');
const map=W.getMap(),ID='corniche_club_lagon',tower=W.towerById(map,ID),D=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const mem=new Map();globalThis.localStorage=new Proxy({getItem:k=>mem.get(k)??null,setItem:(k,v)=>{mem.set(k,String(v));},removeItem:k=>{mem.delete(k);}},{ownKeys:()=>[...mem.keys()],getOwnPropertyDescriptor:()=>({enumerable:true,configurable:true})});
const warn=console.warn;console.warn=()=>{};
const play=(g,s)=>{const e=[];for(let i=0;i<s*20;i++)e.push(...g.sim.update(0.05+1e-9));return e;};
const send=(g,c)=>{g.sim.dispatch(c);const e=g.sim.update(0);return e.find(x=>x.type==='command_rejected')?.reason??null;};
const me=g=>g.s.mission.units.find(u=>u.manId===T.PLAYER_ID);const put=(g,p)=>{const u=me(g);u.pos={...p};u.prevPos={...p};u.path=[];u.order=null;};
const hourTo=(s,h)=>{while(true){const x=clockOf(s.time.now).hour;if(Math.abs(x-h)<0.05)break;s.time.now+=0.5;}};
// Un contrat promis au LAGON, accepté par la vraie commande, à `hour` heures ; travail fini par la vraie fonction.
function start(hour,ban=false){
 const s=J.createNewGame(77),sim=J.createSim(s),g={s,sim};sim.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:[]});play(g,0.2);s.phone.nextIncidentAt=Infinity;s.contracts.nextOfferAt=Infinity;me(g).weapon.id='poings';me(g).hp=1e6;
 hourTo(s,hour);const ctx=J.createContext(s),t={...CONTRACTS.templates.find(x=>x.id==='la_bague'),guards:0};
 const c=G.buildContract(ctx,t,true,null);c.memo.lagon=true;s.contracts.list.push(c);g.id=c.id;g.usual={...c.dropoff};
 if(ban)W.venueMarks(s,ID).bannedUntil=s.time.now+5000;
 put(g,c.target.routine[0].pos);g.no=send(g,{type:'accept_contract',contractId:c.id});const u0=c.until-s.time.now;play(g,7);g.gain=Math.round(c.until-s.time.now+7-u0);
 TA.finishJob(J.createContext(s),c);return g;}
const deal=g=>g.s.contracts.list.find(c=>c.id===g.id),seat=g=>g.s.mission.units.find(u=>u.memo.rendezvous&&u.life!=='parti');
const enter=g=>{put(g,tower.door);const no=send(g,{type:'take_floor',towerId:ID,floor:0,by:'porte'});play(g,1);return no;};
const offerIn=g=>interactionsOf(g.s).find(i=>i.command.type==='close_contract');
const join=g=>{const w=seat(g);if(w){const p=w.pos;for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]){const q={...p,x:p.x+dx*1.3,z:p.z+dz*1.3};if(W.isWalkable(g.s,map,{cx:q.x-.5,cz:q.z-.5,level:q.level})){put(g,q);break;}}}play(g,w?1.5:4.5);};
const close_=g=>send(g,{type:'close_contract',contractId:g.id});

console.log('--- à l\'heure, 23 h');
{const g=start(23),c=deal(g);ok(g.no===null&&g.gain>0,'accepté, le délai gagne le temps de route',`${g.gain} s de plus`);
 ok(c.memo.lagon==='attend'&&D(c.dropoff,tower.door)<0.1,'l\'adresse est la porte du LAGON');console.log('note  repère :',K.contractMarks(g.s).map(m=>m.what+' '+m.label).join());
 put(g,tower.door);play(g,1);ok(!offerIn(g)&&close_(g)==='hors_de_portee','devant la porte, rien à remettre');
 ok(enter(g)===null&&g.s.homes.sheet?.towerId===ID,'il entre');const w=seat(g);
 if(PHONE_LINE.length)ok(!!w&&w.name===CONTRACTS.clients.veuve.name&&w.pos.level===10,'la commanditaire est là, à sa place',`${w?.name}, ${w?.model}`);
 // sauvegarde au milieu, dedans
 const st=createSaveStore();await st.save('auto',g.s);const r=await st.load('auto');ok(r.status==='ok','sauvée et relue dedans',r.error??'');g.s=r.file.state;g.sim=J.createSim(g.s);play(g,2);
 ok(deal(g)?.memo.lagon==='attend'&&(!PHONE_LINE.length||!!seat(g)),'au rechargement, le contrat et la commanditaire sont là',g.s.homes.sheet?.towerId??'dans la rue');
 join(g);const o=offerIn(g);ok(!!o&&o.reason===null,'touche E proposée à sa table',o?.label);const before=(g.s.finance.dirty+g.s.player.cash);ok(close_(g)===null,'remis');play(g,.2);
 ok(deal(g).status==='reussi'&&(g.s.finance.dirty+g.s.player.cash)>before,'contrat payé',`${(g.s.finance.dirty+g.s.player.cash)-before} $`);
 if(PHONE_LINE.length){play(g,8);const still=!!seat(g);play(g,12);ok(still&&!seat(g),'elle finit son verre, puis n\'attend plus');}}
console.log('--- hors de l\'heure, 15 h');
{const g=start(15),c=deal(g);ok(c.memo.lagon===undefined&&D(c.dropoff,g.usual)<0.1,'adresse habituelle');put(g,g.usual);play(g,.3);ok(close_(g)===null,'remis à l\'adresse habituelle');play(g,.2);ok(deal(g).status==='reussi','contrat payé');}
console.log('--- 4 h 50 : trop tard pour y être');
{const g=start(4.7),c=deal(g);ok(D(c.dropoff,g.usual)<0.1,'adresse habituelle');}
console.log('--- refusé à l\'entrée');
{const g=start(23,true),c=deal(g);ok(c.memo.lagon===undefined&&D(c.dropoff,g.usual)<0.1,'banni avant : adresse habituelle');}
{const g=start(23);enter(g);W.venueMarks(g.s,ID).bannedUntil=g.s.time.now+5000;const c=deal(g);c.until=g.s.time.now+30;play(g,2);ok(c.memo.lagon===undefined&&D(c.dropoff,g.usual)<0.1&&c.until-g.s.time.now>500,'banni pendant : retour à l\'adresse, avec le temps',`${Math.round(c.until-g.s.time.now)} s`);
 send(g,{type:'take_floor',towerId:ID,floor:null,by:'porte'});play(g,.5);g.s.homes.sheet&&(put(g,W.sheetLayout(tower,0).exit.at),send(g,{type:'take_floor',towerId:ID,floor:null,by:'porte'}),play(g,.5));put(g,g.usual);play(g,.5);ok(close_(g)===null,'remis à l\'adresse habituelle');play(g,.2);ok(deal(g).status==='reussi','contrat payé');}
console.log('--- fermeture pendant l\'attente');
{const g=start(23);hourTo(g.s,4.97);deal(g).until=g.s.time.now+900;play(g,12);const c=deal(g);ok(c.memo.lagon===undefined&&D(c.dropoff,g.usual)<0.1,'à 5 h, retour à l\'adresse',clockOf(g.s.time.now).hour.toFixed(2));}
console.log('--- une scène devant elle');
if(PHONE_LINE.length){const g=start(23);enter(g);const w=seat(g);g.s.npc.minds[w.id].mode='alerte';play(g,2);ok(deal(g).memo.lagon===undefined,'elle a peur : adresse habituelle');}
console.log('--- ancienne partie, contrat en cours');
{const {readFileSync}=await import('node:fs');mem.clear();const raw=readFileSync('/Users/baptiste/Desktop/game-solo/tools/saves/v5-contrat.json','utf8');mem.set('clan.sauvegarde.auto',raw);const r=await createSaveStore().load('auto');if(ok(r.status==='ok','relue',r.error??'')){const s=r.file.state,sim=J.createSim(s),c=s.contracts.list.find(x=>x.status==='accepte'),u=c.until,d={...c.dropoff};for(let i=0;i<200;i++)sim.update(.05+1e-9);ok(s.contracts.list.includes(c)&&c.until===u&&D(c.dropoff,d)<.01,'elle continue, délai et adresse inchangés',c.title);}}
console.log('--- vengeance de chaque gang');
{const TU=await L('/src/core/lists.ts');for(const gang of TU.GANG_IDS){const s=J.createNewGame(8),sim=J.createSim(s),g={s,sim};sim.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:[]});play(g,.5);me(g).hp=1e6;s.phone.nextIncidentAt=Infinity;for(const id of map.streetIds)if(s.streets[id].gang!==gang)s.streets[id].owner='joueur';
 s.contracts.vengeances.push({id:s.nextId++,kind:'alliance',personId:null,name:'Essai Barsac',link:'famille',caseId:null,stage:'avertissement',warning:'message',nextAt:s.time.now+1,answers:['payer'],unitIds:[],memo:{}});let hit=null;for(let i=0;i<40&&!hit;i++){hit=play(g,1).find(e=>e.type==='vengeance_struck');}const v=s.contracts.vengeances[0],men=v?.unitIds.map(i=>s.mission.units.find(u=>u.id===i));ok(!!hit&&men?.length>0&&men.every(u=>u.gang===gang),`${gang}`,men?.map(u=>u.enemy).join());}}
console.log(bad?`${bad} ECHEC`:'TOUT PASSE');
}catch(e){console.log(e.stack);}finally{await close();}
