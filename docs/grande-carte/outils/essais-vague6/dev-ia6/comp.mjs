const { charge, oublie, ROOT } = await import(process.argv[2]+'/tools/check-ville.mjs');
const src=(p)=>JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({ plus:`export * as JEU from ${src('sim.ts')};export * as Q from ${src('query.ts')};export * as LIEU from ${src('world/geometry.ts')};export * as SEC from ${src('world/sector.ts')};` });
oublie(file);
const map=V.MONDE.getMap(),d=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),{nodes,links}=map.walk;
const c=new Int32Array(nodes.length).fill(-1);let k=0;const tailles=[];
for(let i=0;i<nodes.length;i++){if(c[i]>=0)continue;let n=0;const q=[i];c[i]=k;while(q.length){const a=q.pop();n++;for(const {to} of links[a])if(c[to]<0){c[to]=k;q.push(to)}}tailles[k]=n;k++}
console.log('composantes',k,[...tailles].sort((a,b)=>b-a).slice(0,20).join(' '));
const near=(p)=>nodes.map((n,i)=>[d(n,p),i]).sort((a,b)=>a[0]-b[0])[0];
for(const p of [{x:-662,z:87},{x:-577,z:-493},{x:-383,z:-756},{x:121,z:-951},{x:-191,z:-822}]){const [g,i]=near(p),b=V.SEC.nearestBase(map,'commissariat',p);const [g2,j]=near(b.pos);const m=nodes.filter((_,x)=>c[x]===c[i]);
 let best=null;for(const n of m)if(!best||d(n,b.pos)<d(best,b.pos))best=n;
 console.log(JSON.stringify(p),'comp',c[i],'taille',tailles[c[i]],'ecart',g.toFixed(0),'| base',b.pos.x.toFixed(0),b.pos.z.toFixed(0),'comp',c[j],tailles[c[j]],'| au plus près de la base',best.x.toFixed(0),best.z.toFixed(0),d(best,b.pos).toFixed(0),'m')}
