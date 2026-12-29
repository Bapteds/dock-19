import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src=(p)=>JSON.stringify(`${ROOT}src/${p}`);
const { ville: V, file } = await charge({ plus: `export * as NAV from ${src('core/nav/index.ts')};export * as NET from ${src('core/nav/net.ts')};export * as MIS from ${src('core/world/missions.ts')};export * as JEU from ${src('core/sim.ts')};` });
const {NAV,NET,JEU,MIS,MONDE:W}=V,map=W.getMap();const T=(n,f)=>{const t=performance.now(),r=f();console.log(n.padEnd(34),(performance.now()-t).toFixed(1)+' ms');return r;};
const mid=(r)=>({x:r.cx+r.w/2,z:r.cz+r.d/2}),h=mid(map.hideout.interior),R=map.streetIds.map(i=>mid(map.streets[i].captureZone));
if(process.argv[2]==='jeu'){const s=JEU.createNewGame(1);JEU.createSim(s);const w=JEU.createWarmUp();let n=0;const t=performance.now();while(!w())n++;console.log('préchauffage',n,'tranches',(performance.now()-t).toFixed(0)+' ms');T('graphOf pied',()=>NAV.graphOf(map,'pied'));T('graphOf voiture',()=>NAV.graphOf(map,'voiture'));}
if(process.argv[2]==='detail'){T('roadNet',()=>NET.roadNet(map));T('footNet',()=>NET.footNet(map));}
const out=map.streetIds.map(i=>T('alertOf '+i,()=>MIS.alertOf(i)));
console.log('somme',out.map(x=>x.toFixed(4)).join());
oublie?.(file);process.exit(0);
