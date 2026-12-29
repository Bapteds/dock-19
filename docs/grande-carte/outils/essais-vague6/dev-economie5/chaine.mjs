// Une partie du début à la fin : les 27 rues prises pour de bon, chaque ouverture par un jalon touché. Rien n'est débloqué à la main.
import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs'; const src=(p)=>JSON.stringify(`${ROOT}src/${p}`);
const { ville:V, file }=await charge({plus:`export * as JEU from ${src('core/sim.ts')}; export * as TYPES from ${src('core/types.ts')}; export * as Q from ${src('core/query.ts')}; export * as LIEU from ${src('core/world/geometry.ts')}; export * as MIG from ${src('save/migrations.ts')}; export { MILESTONES, STREETS, ENEMIES } from ${src('data/index.ts')};`});
const {JEU,TYPES,Q,LIEU,MIG,MILESTONES,STREETS,MONDE:W}=V,map=W.getMap(); const N=map.streetIds;
let f=0; const dit=(ok,t,p='')=>{if(!ok)f++;console.log(ok?'ok   ':'ECHEC',t,p);};
const entre=(r)=>({x:r.cx+r.w/2,z:r.cz+r.d/2}),loin=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
let S=JEU.createNewGame(+(process.argv[2]??31)),sim=JEU.createSim(S); sim.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:[]}); sim.update(0.06); S.phone.nextIncidentAt=1e9; S.city.nextClashAt=1e9;
const moi=()=>S.mission.units.find((u)=>u.manId===TYPES.PLAYER_ID);
const pres=(p)=>{for(let n=0;n<12;n++)for(let a=0;a<12;a++){const q={x:Math.floor(p.x+Math.cos(a/2)*n)+0.5,z:Math.floor(p.z+Math.sin(a/2)*n)+0.5};if(LIEU.isWalkable(S,map,Q.toCell(q)))return q;}return p;};
const calme=()=>{S.city.nextClashAt=1e9;for(const r of N)if(S.streets[r].attack)S.streets[r].attack=null;};
const tient=(la)=>{const u=moi();Object.assign(u,{hp:u.stats.maxHp,bleeding:0,life:'actif'});Object.assign(S.police,{heat:0,level:0});if(loin(u.pos,la)>5)Object.assign(u,{pos:{...la},prevPos:{...la},path:[],order:null});};
const tombe=(but)=>{const l=S.mission.units.filter((x)=>x.faction==='gang'&&x.life==='actif'&&loin(x.pos,but)<90);const o=l.find((x)=>!V.ENEMIES?.[x.enemy]?.boss)??l[0];if(o)Object.assign(o,{hp:0,life:'mort'});};
const joue=(la,fini,max,defense)=>{for(let i=0;i<max*20;i++){tient(la);if(!defense)calme();if(i%20===19)tombe(la);const ev=sim.update(0.05+1e-9);if(fini(ev))return true;}return false;};
const prend=(rue)=>{const but=entre(map.streets[rue].captureZone),de=entre(map.streets[rue].playerSpawn),t=Math.min(1,60/loin(de,but));const bord=pres({x:but.x+(de.x-but.x)*t,z:but.z+(de.z-but.z)*t});joue(bord,()=>false,15);return joue(pres(but),(e)=>e.some((x)=>x.type==='street_captured'&&x.streetId===rue),500);};
const defend=(rue)=>{const la=pres(entre(map.streets[rue].captureZone));for(const r of N)if(r!==rue)S.streets[r].attack=null;S.streets[rue].attack={at:S.time.now+1,warned:true};return joue(la,(e)=>e.some((x)=>x.type==='street_defended'&&x.streetId===rue),500,true);};
const ouvertes=()=>N.filter((r)=>S.unlocks.includes(r)),tenues=()=>N.filter((r)=>S.streets[r].owner==='joueur'),chefs=()=>map.districts.filter((d)=>S.districts[d.id].bossBeaten).map((d)=>d.id);
const journal=[]; const rentre=()=>{const z=entre(S.mission.exitZone),q=pres(z);S.mission.sortie&&calme();const u=moi();Object.assign(u,{pos:{...q},prevPos:{...q},path:[],order:null,vehicleId:null});for(const m of S.mission.units)if(m.faction==='equipe'&&m!==u)Object.assign(m,{pos:{...q},prevPos:{...q}});sim.dispatch({type:'extract'});let ev=sim.update(0.05+1e-9);if(S.phase==='mission')dit(false,'retour',JSON.stringify(ev.filter((e)=>e.type==='command_rejected')));if(S.phase==='bilan'){sim.dispatch({type:'close_report'});sim.update(0.05+1e-9);}Object.assign(S.police,{heat:0,level:0});};
const sort=()=>{sim.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:[]});const ev=sim.update(0.05+1e-9);if(S.phase!=='mission')dit(false,'sortie',JSON.stringify(ev.filter((e)=>e.type==='command_rejected')));};
const touche=()=>{if(!TYPES.MILESTONE_IDS.some((id)=>S.milestones[id].status==='atteint'))return;rentre();touche2();sort();};
const touche2=()=>{for(const id of TYPES.MILESTONE_IDS){if(S.milestones[id].status!=='atteint')continue;const avant=new Set(ouvertes());sim.dispatch({type:'claim_milestone',milestoneId:id});const ev=sim.update(0.05+1e-9),non=ev.find((e)=>e.type==='command_rejected');if(non)dit(false,id,non.reason);const n=ouvertes().filter((r)=>!avant.has(r));if(n.length){journal.push([id,n]);console.log(`      « ${MILESTONES[id].name} » (${tenues().length} rues, ${chefs().length} chefs battus) ouvre ${n.join(', ')}`);}}};
dit(ouvertes().join()==='rue_acacias','au départ, une seule rue ouverte',ouvertes().join());
// Une ancienne partie : le premier chef battu avant que le compte existe.
const ancienne=()=>{const V7=JSON.parse(MIG.encode(S));V7.state;const D=MIG.decode(JSON.stringify(V7)),R=D.state??D.file.state;delete R.stats.quartiers_tenus;for(const id of ['premier_quartier','trois_quartiers'])if(S.milestones[id].status!=='recu')R.milestones[id]={status:'en_cours'};const L=MIG.decode(MIG.encode(R)),T=L.state??L.file.state,s=JEU.createSim(T);return {T,s};};
let vieux=false,modele=null;
for(let tour=0;tour<60&&tenues().length<27;tour++){
  if(tenues().length>=2&&S.milestones.tenir_bon.status==='en_cours'){dit(defend('rue_acacias'),'contre-attaque repoussée pour de bon');sim.update(0.05+1e-9);touche();continue;}
  // Les deux coups ne se jouent pas ici : on rend leur action réussie, comme `world` le fait.
  if(S.unlocks.includes('entrepot_port')&&!S.stats.entrepots_pilles){gagne('entrepot');touche();continue;}
  if(S.unlocks.includes('bijouterie')&&!S.stats.bijouteries_braquees){gagne('bijouterie');touche();continue;}
  const libre=ouvertes().filter((r)=>S.streets[r].owner!=='joueur').sort((a,b)=>STREETS[a].difficulty-STREETS[b].difficulty);
  if(libre.length){const r=libre[0],t0=S.time.now;if(!prend(r)){dit(false,`prise de ${r}`,S.mission.memo.texte_tenir_zone);break;}console.log(`   ${String(tenues().length).padStart(2)}. ${r} (difficulté ${STREETS[r].difficulty}, ${Math.round(S.time.now-t0)} s)`);sim.update(0.05+1e-9);modele=S.mission.sortie.actions.at(-1)??modele;
    if(!vieux&&S.stats.quartiers_tenus>=1){rentre();vieux=true;const {T,s}=ancienne();for(let i=0;i<3;i++)s.update(0.05+1e-9);const av=T.milestones.premier_quartier.status;s.dispatch({type:'claim_milestone',milestoneId:'premier_quartier'});s.update(0.05+1e-9);dit(av==='atteint'&&T.milestones.premier_quartier.status==='recu'&&['cedres_prise_ifs','affaires_prise_notaires'].every((x)=>T.unlocks.includes(x)),'ancienne partie, un chef déjà battu : jalon atteint au premier pas, rues ouvertes à la récompense');sort();}
    touche();continue;}
  dit(false,'bloqué',`ouvertes ${ouvertes().length}, tenues ${tenues().length}`);break;}
function gagne(kind){const gab=modele;S.mission.sortie.actions.push({...structuredClone(gab),id:Q.newId(S),kind,outcome:'victoire',...(('settled' in gab)?{settled:false}:{})});joue(moi().pos,()=>false,1);console.log(`      coup ${kind} réussi (rendu, pas joué) : ${S.stats[kind==='entrepot'?'entrepots_pilles':'bijouteries_braquees']}`);}
dit(tenues().length===27&&ouvertes().length===27,'27 rues ouvertes et tenues',`${ouvertes().length} et ${tenues().length}`);
dit(S.stats.quartiers_tenus===9&&S.stats.quartiers_controles===3,'neuf quartiers tenus',`${S.stats.quartiers_tenus}, d'origine ${S.stats.quartiers_controles}`);
const qui=(r)=>journal.find(([,n])=>n.includes(r))?.[0]; for(const [j,p] of [['premiere_rue','terrasses'],['pied_a_terre','fonderies'],['pied_a_terre','corniche'],['premier_quartier','cedres'],['premier_quartier','affaires'],['trois_quartiers','vieille']]) dit(N.filter((r)=>map.streets[r].districtId===p).every((r)=>qui(r)===j),`${p} ouvert par ${j}`);
for(const k of ['rues_ferrailleurs','rues_marquis','rues_cercle','doyen_battu','trains_braques'])console.log('     ',k,S.stats[k]);
oublie(file);console.log(f?'FAUTES '+f:'TOUT PASSE');process.exit();
