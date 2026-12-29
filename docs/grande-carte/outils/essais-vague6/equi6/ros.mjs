import { writeFileSync } from 'node:fs'; import { createServer } from '/Users/baptiste/Desktop/game-solo/node_modules/vite/dist/node/index.js';
const sans=process.argv[2]==='sans';
const v=await createServer({root:'/Users/baptiste/Desktop/game-solo',configFile:false,cacheDir:'/private/tmp/claude-501/s/305275674002/scratchpad/equi5/c'+process.argv[2],appType:'custom',logLevel:'error',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,ws:false,watch:null}});
const L=p=>v.ssrLoadModule(p);
{const P=(await L('/src/data/people.json')).default,B=(await L('/src/data/ville/batiments.json')).default,add=(id,asset,at)=>B.list.unshift({id,asset,at,rot:0,street:'rue_moulin',district:'banlieue',way:'rue_moulin'});
for(let i=0;i<10;i++)add(`essai_barre_${i}`,'immeuble_a',[2+(i%3)*13,30+i*4]);add('essai_boutique','boutique_a',[20,40]);P.places.commerce.unshift('essai_boutique');P.second.count=300;}
if(sans) for(const q of ['terrasses','vieille','ancienne','corniche','affaires']){const m=(await L(`/src/data/quartiers/${q}.json`)).default; for(const b of [...(m.buildings??[]),...(m.parcelles??[]).flatMap(p=>p.batiments??[])]) delete b.tower;}
await L('/src/core/sim.ts'); const {getMap}=await L('/src/core/world/index.ts'); const R=await L('/src/core/npc/people/roster.ts'),D=await L('/src/core/npc/people/day.ts'); const r=R.rosterOf();
const {createNewGame}=await L('/src/core/sim.ts');
console.log(process.argv[2],'immeubles',getMap().towers.length,'habitants',r.seats.length,'biens',getMap().properties.length,'exports',Object.keys(D).join());
writeFileSync(process.argv[3],JSON.stringify(r.seats)); 
const full=r.seats.slice(0,700).filter(s=>s.links.some(l=>l.to>=700)).length; console.log('des 700, liés à un nouveau',full);
await v.close();
