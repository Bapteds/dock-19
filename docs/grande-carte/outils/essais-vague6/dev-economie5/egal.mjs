// Mêmes trajets, au bit près, que l'ancien calcul ? Et combien coûte chacun.
import { pathToFileURL } from 'node:url'; const W=new URL('.',import.meta.url).pathname; const A=await import(pathToFileURL(W+'m-avant.mjs')),B=await import(pathToFileURL(W+'m-apres.mjs'));
const a=A.NET.netOf(A.W.getMap()), b=B.NET.netOf(B.W.getMap()), N=a.nodes.length; let faux=0,vus=0; let x=7; const r=(n)=>(x=(x*48271)%2147483647)%n; const tA=[],tB=[],tP=[];
for(let k=0;k<400;k++){ const g=r(N); if(!a.out[g].length) continue; a.routes.clear(); b.routes.clear(); b.partial.clear();
 let t=performance.now(); const ra=A.NET.routeTo(a,g); tA.push(performance.now()-t);
 const near=A.NET.nearIn(a,'nodes',a.nodes[g],70);
 for(let i=0;i<6;i++){ const f=i<4?near[r(near.length)]:r(N), m=i<4?112:Infinity; t=performance.now(); const p=B.NET.routeFrom(b,g,f,m); if(!i) tP.push(performance.now()-t); vus++;
  if(ra.left[f]<=m? p.left[f]!==ra.left[f]||p.edge[f]!==ra.edge[f] : m===Infinity? p.left[f]!==ra.left[f] : p.left[f]<=m) faux++; }
 const q=B.NET.routeTo(b,g); for(let i=0;i<N;i++) if(q.left[i]!==ra.left[i]||q.edge[i]!==ra.edge[i]) faux++;
 b.routes.clear(); t=performance.now(); B.NET.routeTo(b,g); tB.push(performance.now()-t); }
const s=(l)=>{l.sort((p,q)=>p-q);return `médiane ${l[l.length>>1].toFixed(3)} 95% ${l[Math.floor(l.length*.95)].toFixed(3)}`}; console.log('questions',vus,'différences',faux,'| complet avant',s(tA),'| complet après',s(tB),'| partiel',s(tP));
