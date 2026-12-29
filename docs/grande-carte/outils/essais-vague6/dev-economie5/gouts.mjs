import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs'; const src=(p)=>JSON.stringify(`${ROOT}src/${p}`);
const { ville:V, file }=await charge({plus:`export * as JEU from ${src('core/sim.ts')}; export * as ECO from ${src('core/economy/index.ts')}; export * as MIG from ${src('save/migrations.ts')}; export { FENCE_IDS } from ${src('core/lists.ts')}; export { FINANCE, GOODS } from ${src('data/index.ts')};`});
const {JEU,ECO,MIG,FENCE_IDS,FINANCE,GOODS}=V, F=FINANCE.fences, NEUFS=['bricoleur','antiquaire','garagiste'], AIME={bricoleur:'electronique',antiquaire:'art',garagiste:'maison'};
let f=0; const dit=(ok,t,p='')=>{if(!ok)f++;console.log(ok?'ok   ':'ECHEC',t,p);};
const avance=(sim,s=0.3)=>{for(let i=0;i<s*20;i++)sim.update(0.05+1e-9);};
const garde=Object.fromEntries(NEUFS.map((n)=>[n,F[n].loves]));
const loves=(on)=>NEUFS.forEach((n)=>{if(on)F[n].loves=garde[n];else delete F[n].loves;});
const suite=(g,on)=>{loves(on);const S=JEU.createNewGame(g),sim=JEU.createSim(S),L=[];S.phone.nextIncidentAt=1e9;for(let d=0;d<20;d++){avance(sim);L.push(structuredClone(S.finance.fences));S.time.now+=FINANCE.changeEvery;}
  const c=JSON.parse(JSON.stringify(S));NEUFS.forEach((n)=>delete c.finance.fences[n].taste);loves(true);return {L,etat:JSON.stringify(c)};};
let same=true, tout=true, fixe=true, best={}; const fam=[...new Set(Object.values(GOODS).map((g)=>g.family))], gagne={}, moy={};let jours=0;
for(let g=1;g<=15;g++){const a=suite(g,false),b=suite(g,true);if(a.etat!==b.etat)tout=false;
 b.L.forEach((x,d)=>{for(const id of FENCE_IDS){const n=NEUFS.includes(id);if(!n&&JSON.stringify(x[id])!==JSON.stringify(a.L[d][id]))same=false;if(n&&(x[id].rate!==a.L[d][id].rate||x[id].changesAt!==a.L[d][id].changesAt))same=false;if(n&&x[id].taste!==AIME[id])fixe=false;}
  jours++;for(const m of fam){const p=Object.fromEntries(FENCE_IDS.map((id)=>[id,F[id].refuses.includes(m)?0:x[id].rate+(x[id].taste===m?F[id].tasteBonus:0)]));const max=Math.max(...Object.values(p));for(const id of FENCE_IDS){((moy[id]??={})[m]=(moy[id][m]??0)+p[id]);if(p[id]===max)((gagne[id]??={})[m]=(gagne[id][m]??0)+1);}}});}
dit(same,'15 parties x 20 jours : anciens identiques, prix des nouveaux identiques');dit(tout,'tout le reste de la partie identique');dit(fixe,'goût fixe chaque jour');
const T=(o,k)=>console.table(Object.fromEntries(FENCE_IDS.map((id)=>[id,Object.fromEntries(fam.map((m)=>[m,+(100*(o[id]?.[m]??0)/k).toFixed(0)]))])));
console.log('prix moyen, % de la valeur');T(moy,jours);console.log('% des jours où il paie le mieux');T(gagne,jours);
// Partie ancienne sans les nouveaux, et partie qui avait tiré un autre goût.
for(const cas of ['absents','autre goût']){const S=JEU.createNewGame(3),sim=JEU.createSim(S);avance(sim);S.time.now+=300;avance(sim);
 const vieux=JSON.stringify(['brocanteur','marin','galeriste'].map((i)=>S.finance.fences[i]));
 for(const n of NEUFS)if(cas==='absents')delete S.finance.fences[n];else S.finance.fences[n].taste='bijoux';
 const lu=MIG.decode(MIG.encode(S)),R=lu.state??lu.file?.state;const s2=JEU.createSim(R);avance(s2,0.05);
 dit(NEUFS.every((n)=>R.finance.fences[n].taste===AIME[n]&&R.finance.fences[n].changesAt>R.time.now)&&JSON.stringify(['brocanteur','marin','galeriste'].map((i)=>R.finance.fences[i]))===vieux,`ancienne partie, nouveaux ${cas}`,JSON.stringify(NEUFS.map((n)=>R.finance.fences[n])));}
oublie(file);console.log(f?'FAUTES '+f:'TOUT PASSE');process.exit();
