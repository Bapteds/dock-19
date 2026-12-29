// Arêtes horizontales des vitres (faces verticales) par hauteur, pour lire les étages.
import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
const req=createRequire('/Users/baptiste/Desktop/game-solo/package.json');
const { NodeIO } = await import(pathToFileURL(req.resolve('@gltf-transform/core'))); const { ALL_EXTENSIONS } = await import(pathToFileURL(req.resolve('@gltf-transform/extensions'))); const { MeshoptDecoder } = await import(pathToFileURL(req.resolve('meshoptimizer')));
await MeshoptDecoder.ready; const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
for (const id of process.argv.slice(2)) { const doc=await io.read(`/Users/baptiste/Desktop/game-solo/public/models/ville/${id}.glb`), bas=new Map();
 for (const node of doc.getRoot().listNodes()) { const mesh=node.getMesh(); if(!mesh) continue; const m=node.getWorldMatrix();
  for (const p of mesh.listPrimitives()) { const pos=p.getAttribute('POSITION'), ix=p.getIndices(), n=ix?ix.getCount():pos.getCount(), v=(i)=>{const e=pos.getElement(ix?ix.getScalar(i):i,[]); return [m[0]*e[0]+m[4]*e[1]+m[8]*e[2]+m[12], m[1]*e[0]+m[5]*e[1]+m[9]*e[2]+m[13], m[2]*e[0]+m[6]*e[1]+m[10]*e[2]+m[14]];};
   for (let i=0;i<n;i+=3){ const t=[v(i),v(i+1),v(i+2)], ys=t.map(q=>q[1]), lo=Math.min(...ys), hi=Math.max(...ys), a=[0,1,2].map(k=>t[1][k]-t[0][k]), b=[0,1,2].map(k=>t[2][k]-t[0][k]); const c=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]], L=Math.hypot(...c); if(!L||Math.abs(c[1]/L)>0.1) continue; const h=hi-lo; if(h<0.7||h>2.9) continue; const k=`${lo.toFixed(2)}-${hi.toFixed(2)}`; bas.set(k,(bas.get(k)??0)+L/2); } } }
 console.log(id, [...bas].filter(([,s])=>s>1.5).sort((a,b)=>parseFloat(a[0])-parseFloat(b[0])).map(([k,s])=>`${k}(${s.toFixed(0)})`).join(' ')); }
