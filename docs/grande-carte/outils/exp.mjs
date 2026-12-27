import { createServer } from '/Users/baptiste/Desktop/game-solo/node_modules/vite/dist/node/index.js';
import {writeFileSync,readFileSync} from 'node:fs';
const [,,S,variant]=process.argv;
const vite=await createServer({root:'/Users/baptiste/Desktop/game-solo',configFile:false,cacheDir:S+'/vc',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom',logLevel:'error',optimizeDeps:{noDiscovery:true}});
const L=p=>vite.ssrLoadModule(p);
await L('/src/core/sim.ts');
const q=await L('/src/core/query.ts'); q.openV4();
const w=await L('/src/core/world/index.ts'); const map=w.getMap();
const est=await L('/src/core/world/estate.ts'), ros=await L('/src/core/npc/people/roster.ts'), int=await L('/src/core/world/home/interior.ts');
const ms=(t,f)=>{const a=performance.now();const r=f();const d=performance.now()-a;if(variant==='base')console.log(t,d.toFixed(1)+' ms');return r;};
const clear=(re)=>{let n=0;for(const o of map.objects)if(re.test(o.asset)){n++;const r=o.rect;for(let z=Math.floor(r.cz);z<Math.ceil(r.cz+r.d);z++)for(let x=Math.floor(r.cx);x<Math.ceil(r.cx+r.w);x++)map.cells[z*map.width+x]='libre';}return n;};
if(variant==='immeuble')map.buildings.push({...map.buildings.find(b=>b.asset.startsWith('immeuble')),id:'lilas_barre_1',rect:{cx:20,cz:40,w:10,d:8}});
if(variant==='boutique'){map.buildings.push({...map.buildings[0],asset:'boutique_a',id:'lilas_boutique_1'});(await L('/src/data/people.json')).default.places.commerce.push('lilas_boutique_1');}
if(variant==='poubelles')console.log('objets retires',clear(/poubelle|banc|benne/));
if(variant==='arbres')console.log('objets retires',clear(/arbre|lampadaire|platane/));
if(variant==='voitures')console.log('objets retires',clear(/voiture|camion|fourgon/));
if(variant==='rejeu'||variant==='poubelles'||variant==='arbres'||variant==='voitures')map.homes=est.buildEstate(map).homes;
if(variant==='base'){const kinds={};for(const o of map.objects)kinds[o.asset]=(kinds[o.asset]??0)+1;console.log('objets',map.objects.length,JSON.stringify(kinds));console.log('voies',map.roads.lanes.length,'carrefours',map.roads.junctions.length,'batiments',map.buildings.length,'dalles',map.tiles.length,'walkSpots',map.walkSpots.length,'entrees',map.entrances.length);}
const r=ms('roster',()=>ros.rosterOf());
const people=Object.fromEntries(r.seats.map(s=>{const p=ros.personAt(s,0);return[s.key,{nom:p.name,modele:p.model,metier:s.job,travail:s.workplaceId,habitude:s.hauntId,logement:s.dwelling,liens:s.links.map(l=>r.seats[l.to].key+l.kind).sort().join()}];}));
const homes=Object.fromEntries(map.homes.map(h=>{const l=int.layoutOf(h);return[h.id,{porte:h.door,fenetre:h.window,plan:l}];}));
const file=S+'/base.json';
if(variant==='base'){
 writeFileSync(file,JSON.stringify({people,homes}));
 const g=await L('/src/core/world/geometry.ts'),net=await L('/src/core/crowd/net.ts'),rd=await L('/src/core/world/roads.ts'),pe=await L('/src/core/npc/people/index.ts'),flow=await L('/src/core/traffic/flow.ts'),sim=await L('/src/core/sim.ts'),route=await L('/src/core/nav/route.ts'),nav=await L('/src/core/nav/index.ts');
 ms('graphe de marche',()=>rd.buildWalkGraph());
 const n=ms('reseau pietons',()=>net.netOf(map)); console.log('noeuds',n.nodes.length,'aretes',n.edges.length,'echantillons',n.samples.length);
 ms('une route complete',()=>net.routeTo(n,0));
 if(flow.netOf)ms('reseau voies',()=>flow.netOf(map));
 const s=sim.createNewGame(5); ms('warmPeople',()=>pe.warmPeople(s)); console.log('routes gardees',n.routes.size,'Mo',(n.routes.size*n.nodes.length*12/1e6).toFixed(1));
 ms('grille premiere fois',()=>g.isWalkable(s,map,{cx:50,cz:50}));
 for(let k=0;k<4;k++){s.traffic.gridVersion++; ms('grille refaite',()=>g.isWalkable(s,map,{cx:50,cz:50}));ms('  zones/premier chemin',()=>g.findPath(s,map,{x:46,z:20},{x:120,z:100}));ms('  chemin suivant',()=>g.findPath(s,map,{x:46,z:20},{x:200,z:165}));}
}else{
 const b=JSON.parse(readFileSync(file));const c={};let same=0;const ex=[];
 for(const[k,p]of Object.entries(b.people)){const o=people[k];if(!o){c.disparu=(c.disparu??0)+1;continue;}let d=0;for(const f in p)if(p[f]!==o[f]){c[f]=(c[f]??0)+1;d=1;if(f==='nom'&&ex.length<3)ex.push(p.nom+' -> '+o.nom);}if(!d)same++;}
 const J=JSON.stringify;const h=Object.keys(b.homes);const diff=f=>h.filter(k=>J(b.homes[k][f])!==J(homes[k][f]));
 console.log(variant,'| habitants inchanges',same,'/',Object.keys(b.people).length,J(c),ex.join('; '),'| nouveaux',Object.keys(people).filter(k=>!b.people[k]).length,'| portes',diff('porte').length,'fenetres',diff('fenetre').join(),'plans',diff('plan').join());
}
await vite.close();process.exit(0);
