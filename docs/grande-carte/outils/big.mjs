import { createServer } from '/Users/baptiste/Desktop/game-solo/node_modules/vite/dist/node/index.js';
const [,,S]=process.argv;
const vite=await createServer({root:'/Users/baptiste/Desktop/game-solo',configFile:false,cacheDir:S+'/vc',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom',logLevel:'error',optimizeDeps:{noDiscovery:true}});
const L=p=>vite.ssrLoadModule(p);
const sim=await L('/src/core/sim.ts');const q=await L('/src/core/query.ts');q.openV4();
const map=(await L('/src/core/world/index.ts')).getMap(),g=await L('/src/core/world/geometry.ts');
const mem=()=>{global.gc?.();const m=process.memoryUsage();return Math.round((m.heapUsed+m.arrayBuffers)/1e6)};
const ms=(t,f)=>{const a=performance.now();const r=f();console.log(t,(performance.now()-a).toFixed(1)+' ms',Array.isArray(r)?'points '+r.length:r===null?'null':'');return r;};
const W=1200,D=1000,cells=[],ground=[];
// 5 x 5 copies de la ville actuelle : meme densite d'obstacles.
for(let z=0;z<D;z++)for(let x=0;x<W;x++){const i=(z%190)*240+(x%240);cells.push(map.cells[i]);ground.push(map.ground[i]);}
const big={...map,width:W,depth:D,cells,ground};
const s=sim.createNewGame(5);
console.log('memoire avant',mem());
ms('grille geante, premiere fois',()=>g.isWalkable(s,big,{cx:50,cz:50}));
ms('zones + chemin 100 m',()=>g.findPath(s,big,{x:46,z:20},{x:120,z:100}));
console.log('memoire apres',mem());
for(let k=0;k<4;k++){ms('chemin 250 m',()=>g.findPath(s,big,{x:46,z:20},{x:200,z:165}));}
ms('chemin 900 m',()=>g.findPath(s,big,{x:46,z:20},{x:46+720,z:20+570}));
ms('chemin 900 m bis',()=>g.findPath(s,big,{x:46,z:20},{x:46+720,z:20+570}));
for(let k=0;k<4;k++){s.traffic.gridVersion++;s.mission=null;ms('changement (version)',()=>g.isWalkable(s,big,{cx:50,cz:50}));ms(' chemin apres',()=>g.findPath(s,big,{x:46,z:20},{x:120,z:100}));}

console.log('--- suite');
for(let k=0;k<3;k++)ms('grille refaite entiere (sortie, scene, maison)',()=>g.isWalkable(s,{...big},{cx:50,cz:50}));
for(const m of [map,map,map]){ms('  la meme, ville actuelle',()=>g.isWalkable(s,{...m},{cx:50,cz:50}));}
g.isWalkable(s,big,{cx:50,cz:50});
for(const [x,z] of [[286,20],[526,20],[766,20],[1006,20],[1006,60],[46,210],[46,590]]) if(g.isWalkable(s,big,{cx:x,cz:z}))ms(`chemin vers ${x},${z}`,()=>g.findPath(s,big,{x:46,z:20},{x:x+.5,z:z+.5}));
const flow=await L('/src/core/traffic/flow.ts'),rd=map.roads.lanes;console.log(Object.keys(flow).join());
await vite.close();process.exit(0);
